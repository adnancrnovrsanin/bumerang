/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import type { Id } from "./_generated/dataModel";
import { formatReferenceNumber } from "./lib/reference";
import { type BelgradeDate, slotToMs } from "./lib/time";
import schema from "./schema";
import { runTick } from "./timeEngine";

const modules = import.meta.glob("./**/*.ts");
const MON = { year: 2026, month: 12, day: 7 };
const TUE = { year: 2026, month: 12, day: 8 };
const FRI = { year: 2026, month: 12, day: 11 };
const SAT = { year: 2026, month: 12, day: 12 };
const NEXT_MON = { year: 2026, month: 12, day: 14 };
const NEXT_TUE = { year: 2026, month: 12, day: 15 };
const at = (h: number, m = 0) => slotToMs(MON, h, m);
const atD = (d: BelgradeDate, h: number, m = 0) => slotToMs(d, h, m);

async function setup() {
  const t = convexTest(schema, modules);
  const photoId = await t.run((ctx) =>
    ctx.storage.store(new Blob([new Uint8Array(64)], { type: "image/png" })),
  );
  const ids = await t.run(async (ctx) => {
    const user = (firstName: string, username: string) =>
      ctx.db.insert("users", {
        role: "user",
        firstName,
        lastName: "Test",
        email: `${username}@example.com`,
        phone: "+381601234567",
        username,
        searchText: `${firstName} test`,
      });
    const equipment = (
      name: string,
      type: "camera" | "microphone",
      status: "available" | "maintenance",
      n: number,
    ) =>
      ctx.db.insert("equipment", {
        name,
        type,
        description: "Opis opreme.",
        pricePerHour: 500,
        inspectionPeriodDays: 30,
        photoId,
        status,
        qrCode: `bumerang:eq:te${n}`,
        lastInspectionAt: 0,
        inspectionDueAt: 30 * 86_400_000,
      });
    return {
      markoId: await user("Marko", "marko"),
      ivanaId: await user("Ivana", "ivana"),
      sonyId: await equipment("Sony Alpha A7 IV", "camera", "available", 1),
      shureId: await equipment("Shure SM7B", "microphone", "maintenance", 2),
    };
  });

  let counter = 0;
  const insertRental = (args: {
    userId: Id<"users">;
    equipmentId: Id<"equipment">;
    state: "reserved" | "completed" | "active" | "cancelled";
    reservedStart: number;
    reservedEnd: number;
    actualStart?: number;
    actualEnd?: number;
  }) => {
    counter += 1;
    return t.run((ctx) =>
      ctx.db.insert("rentals", {
        ...args,
        pricePerHour: 500,
        number: counter,
        referenceNumber: formatReferenceNumber(2026, counter),
      }),
    );
  };
  const tickAt = (now: number) => t.run((ctx) => runTick(ctx, now));
  const getRental = async (id: Id<"rentals">) => {
    const row = await t.run((ctx) => ctx.db.get("rentals", id));
    if (row === null) throw new Error("rental missing");
    return row;
  };
  const allNotifications = () => t.run((ctx) => ctx.db.query("notifications").collect());
  return { t, ...ids, insertRental, tickAt, getRental, allNotifications };
}

test("expires an unpicked reservation on free equipment into Isteklo with one notification", async () => {
  const { markoId, sonyId, insertRental, tickAt, getRental, allNotifications } = await setup();
  const id = await insertRental({
    userId: markoId,
    equipmentId: sonyId,
    state: "reserved",
    reservedStart: at(10),
    reservedEnd: at(12),
  });
  await tickAt(at(11, 59));
  expect((await getRental(id)).state).toBe("reserved");
  expect(await tickAt(at(12))).toMatchObject({ expired: 1, cancelledNotReturned: 0 });
  expect((await getRental(id)).state).toBe("expired");
  const expired = (await allNotifications()).filter((n) => n.type === "reservation_expired");
  expect(expired).toHaveLength(1);
  expect(expired[0]).toMatchObject({
    userId: markoId,
    rentalId: id,
    title: "Rezervacija je istekla",
    body: "Sony Alpha A7 IV · Pon, 7. 12. · 10:00–12:00. Oprema nije preuzeta do kraja termina.",
  });
  expect(expired[0].readAt).toBeUndefined();
});

test("cancels with not_returned when the predecessor held the equipment into the slot", async () => {
  const { markoId, ivanaId, sonyId, insertRental, tickAt, getRental, allNotifications } =
    await setup();
  await insertRental({
    userId: ivanaId,
    equipmentId: sonyId,
    state: "completed",
    reservedStart: at(8),
    reservedEnd: at(10),
    actualStart: at(8),
    actualEnd: at(10, 30),
  });
  const markoRes = await insertRental({
    userId: markoId,
    equipmentId: sonyId,
    state: "reserved",
    reservedStart: at(10),
    reservedEnd: at(12),
  });
  expect(await tickAt(at(12))).toMatchObject({ expired: 0, cancelledNotReturned: 1 });
  expect(await getRental(markoRes)).toMatchObject({
    state: "cancelled",
    cancelReason: "not_returned",
  });
  expect((await allNotifications()).find((n) => n.type === "reservation_cancelled")).toMatchObject(
    {
      userId: markoId,
      title: "Rezervacija je otkazana",
      body: "Sony Alpha A7 IV · Pon, 7. 12. · 10:00–12:00. Oprema nije vraćena na vreme, pa termin nije mogao da se iskoristi.",
    },
  );
});

test("an active rental still holding the unit past 20 later reservations makes the next reservation cancelled not_returned", async () => {
  const { markoId, ivanaId, sonyId, insertRental, tickAt, getRental } = await setup();
  await insertRental({
    userId: ivanaId,
    equipmentId: sonyId,
    state: "active",
    reservedStart: at(8),
    reservedEnd: at(9),
    actualStart: at(8),
  });
  for (let i = 0; i < 21; i += 1) {
    await insertRental({
      userId: ivanaId,
      equipmentId: sonyId,
      state: "cancelled",
      reservedStart: at(9, i),
      reservedEnd: at(9, i + 1),
    });
  }
  const markoRes = await insertRental({
    userId: markoId,
    equipmentId: sonyId,
    state: "reserved",
    reservedStart: at(10),
    reservedEnd: at(12),
  });
  expect(await tickAt(at(12))).toMatchObject({ expired: 0, cancelledNotReturned: 1 });
  expect(await getRental(markoRes)).toMatchObject({
    state: "cancelled",
    cancelReason: "not_returned",
  });
});

test("two consecutive ticks write one notification per event", async () => {
  const { markoId, sonyId, insertRental, tickAt, getRental, allNotifications } = await setup();
  const id = await insertRental({
    userId: markoId,
    equipmentId: sonyId,
    state: "reserved",
    reservedStart: at(10),
    reservedEnd: at(12),
  });
  await tickAt(at(9));
  await tickAt(at(9, 1));
  expect((await allNotifications()).filter((n) => n.type === "pickup_available")).toHaveLength(1);
  expect((await getRental(id)).pickupNotifiedAt).toBe(at(9));
  await tickAt(at(12));
  await tickAt(at(12, 1));
  expect((await allNotifications()).filter((n) => n.type === "reservation_expired")).toHaveLength(
    1,
  );
});

test("sends pickup_available when the window opens and not before", async () => {
  const { markoId, sonyId, insertRental, tickAt, allNotifications } = await setup();
  await insertRental({
    userId: markoId,
    equipmentId: sonyId,
    state: "reserved",
    reservedStart: at(12),
    reservedEnd: at(14),
  });
  await tickAt(at(10, 59));
  expect(await allNotifications()).toHaveLength(0);
  expect(await tickAt(at(11))).toMatchObject({ pickupNotified: 1 });
  expect((await allNotifications())[0]).toMatchObject({
    type: "pickup_available",
    title: "Preuzimanje je moguće",
    body: "Sony Alpha A7 IV · danas 12:00–14:00. Oprema te čeka na mestu za preuzimanje.",
  });
});

test("a held unit waits and the next reservation is notified in the tick that expires the holder", async () => {
  const { markoId, ivanaId, sonyId, insertRental, tickAt, getRental, allNotifications } =
    await setup();
  const ivanaRes = await insertRental({
    userId: ivanaId,
    equipmentId: sonyId,
    state: "reserved",
    reservedStart: at(10),
    reservedEnd: at(11),
  });
  const markoRes = await insertRental({
    userId: markoId,
    equipmentId: sonyId,
    state: "reserved",
    reservedStart: at(11),
    reservedEnd: at(13),
  });
  await tickAt(at(10));
  expect((await allNotifications()).map((n) => n.userId)).toEqual([ivanaId]);
  await tickAt(at(11));
  expect((await getRental(ivanaRes)).state).toBe("expired");
  expect((await getRental(markoRes)).pickupNotifiedAt).toBe(at(11));
  expect(
    (await allNotifications()).filter(
      (n) => n.userId === markoId && n.type === "pickup_available",
    ),
  ).toHaveLength(1);
});

test("equipment that is not Dostupna gets no pickup notification until it is available again", async () => {
  const { t, markoId, shureId, insertRental, tickAt, allNotifications } = await setup();
  await insertRental({
    userId: markoId,
    equipmentId: shureId,
    state: "reserved",
    reservedStart: at(10),
    reservedEnd: at(12),
  });
  await tickAt(at(9, 30));
  expect(await allNotifications()).toHaveLength(0);
  await t.run((ctx) => ctx.db.patch("equipment", shureId, { status: "available" }));
  await tickAt(at(9, 31));
  expect(await allNotifications()).toHaveLength(1);
});

test("processes at most 100 expiries per tick and finishes the rest on the next tick", async () => {
  const { markoId, sonyId, insertRental, tickAt } = await setup();
  for (let i = 0; i < 101; i++) {
    const end = at(8) - i * 3_600_000;
    await insertRental({
      userId: markoId,
      equipmentId: sonyId,
      state: "reserved",
      reservedStart: end - 3_600_000,
      reservedEnd: end,
    });
  }
  expect((await tickAt(at(9))).expired).toBe(100);
  expect((await tickAt(at(9, 1))).expired).toBe(1);
});

test("notifies a nearer reservation created after 50 far-future reservations on the same unit", async () => {
  const { markoId, ivanaId, sonyId, insertRental, tickAt, allNotifications } = await setup();
  for (let i = 0; i < 50; i++) {
    const start = at(8) + (i + 2) * 24 * 3_600_000;
    await insertRental({
      userId: ivanaId,
      equipmentId: sonyId,
      state: "reserved",
      reservedStart: start,
      reservedEnd: start + 3_600_000,
    });
  }
  await insertRental({
    userId: markoId,
    equipmentId: sonyId,
    state: "reserved",
    reservedStart: at(10),
    reservedEnd: at(12),
  });
  expect(await tickAt(at(9))).toMatchObject({ pickupNotified: 1 });
  const sent = await allNotifications();
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ userId: markoId, type: "pickup_available" });
});

test("sends one end reminder an hour before the end, offering an extension when possible", async () => {
  const { markoId, sonyId, insertRental, tickAt, getRental, allNotifications } = await setup();
  const id = await insertRental({
    userId: markoId,
    equipmentId: sonyId,
    state: "active",
    reservedStart: at(10),
    reservedEnd: at(12),
    actualStart: at(10),
  });
  expect((await tickAt(at(10, 59))).endReminders).toBe(0);
  expect((await tickAt(at(11))).endReminders).toBe(1);
  await tickAt(at(11, 1));
  const reminders = (await allNotifications()).filter((n) => n.type === "end_reminder");
  expect(reminders).toHaveLength(1);
  expect(reminders[0]).toMatchObject({
    userId: markoId,
    rentalId: id,
    title: "Još sat vremena",
    body: "Sony Alpha A7 IV vraćaš do 12:00 na mesto za preuzimanje i vraćanje. Možeš da produžiš do 20:00.",
  });
  expect((await getRental(id)).endReminderSentAt).toBe(at(11));
});

test("leaves out the extension offer when the next hour is taken", async () => {
  const { markoId, ivanaId, sonyId, insertRental, tickAt, allNotifications } = await setup();
  await insertRental({
    userId: markoId,
    equipmentId: sonyId,
    state: "active",
    reservedStart: at(10),
    reservedEnd: at(12),
    actualStart: at(10),
  });
  await insertRental({
    userId: ivanaId,
    equipmentId: sonyId,
    state: "reserved",
    reservedStart: at(12),
    reservedEnd: at(14),
  });
  await tickAt(at(11));
  expect((await allNotifications()).find((n) => n.type === "end_reminder")?.body).toBe(
    "Sony Alpha A7 IV vraćaš do 12:00 na mesto za preuzimanje i vraćanje.",
  );
});

test("no reminder for a pickup in the last hour", async () => {
  const { markoId, sonyId, insertRental, tickAt } = await setup();
  await insertRental({
    userId: markoId,
    equipmentId: sonyId,
    state: "active",
    reservedStart: at(10),
    reservedEnd: at(12),
    actualStart: at(11, 10),
  });
  expect((await tickAt(at(11, 30))).endReminders).toBe(0);
});

test("reminds again an hour before the new end after an extension", async () => {
  const { t, markoId, sonyId, insertRental, tickAt, allNotifications } = await setup();
  const id = await insertRental({
    userId: markoId,
    equipmentId: sonyId,
    state: "active",
    reservedStart: at(10),
    reservedEnd: at(12),
    actualStart: at(10),
  });
  await tickAt(at(11));
  await t.run((ctx) =>
    ctx.db.patch("rentals", id, { reservedEnd: at(13), endReminderSentAt: undefined }),
  );
  expect((await tickAt(at(11, 30))).endReminders).toBe(0);
  expect((await tickAt(at(12))).endReminders).toBe(1);
  expect((await allNotifications()).filter((n) => n.type === "end_reminder").at(-1)?.body).toContain(
    "vraćaš do 13:00",
  );
});

test("step 4 stamps the reserved end, notifies once and warns the endangered reservation in the same tick", async () => {
  const { t, markoId, ivanaId, sonyId, insertRental, tickAt, getRental, allNotifications } = await setup();
  const ivana = await insertRental({ userId: ivanaId, equipmentId: sonyId, state: "active", reservedStart: at(8), reservedEnd: at(10), actualStart: at(8) });
  const marko = await insertRental({ userId: markoId, equipmentId: sonyId, state: "reserved", reservedStart: atD(TUE, 9), reservedEnd: atD(TUE, 11) });

  expect(await tickAt(at(10, 1))).toMatchObject({ overdueStamped: 1, lateWarned: 1, overdueReminders: 0 });
  expect(await getRental(ivana)).toMatchObject({ overdueSince: at(10), lastOverdueReminderAt: at(10, 1) });
  expect((await getRental(marko)).lateWarnedAt).toBe(at(10, 1));
  const first = (await allNotifications()).filter((n) => n.type === "overdue");
  expect(first).toHaveLength(1);
  expect(first[0]).toMatchObject({
    userId: ivanaId,
    title: "Rezervisani kraj je prošao",
    body: "Sony Alpha A7 IV je trebalo da vratiš do 10:00. Obračun teče dok ne vratiš opremu, a do tada nema novih rezervacija ni produženja.",
  });
  // The read dashboard.counters makes for W1.
  const counted = await t.run((ctx) => ctx.db.query("rentals")
    .withIndex("by_state_and_overdueSince", (q) => q.eq("state", "active").gt("overdueSince", 0)).take(10));
  expect(counted.map((r) => r._id)).toEqual([ivana]);

  const before = (await allNotifications()).length;
  expect(await tickAt(at(10, 2))).toMatchObject({ overdueStamped: 0, lateWarned: 0, overdueReminders: 0 });
  expect(await allNotifications()).toHaveLength(before);
});

test("a reserved end at 20:00 on Friday says when return is possible again", async () => {
  const { ivanaId, sonyId, insertRental, tickAt, allNotifications } = await setup();
  await insertRental({ userId: ivanaId, equipmentId: sonyId, state: "active", reservedStart: atD(FRI, 18), reservedEnd: atD(FRI, 20), actualStart: atD(FRI, 18) });
  await tickAt(atD(FRI, 20));
  expect((await allNotifications()).find((n) => n.type === "overdue")?.body).toBe(
    "Sony Alpha A7 IV je trebalo da vratiš do 20:00. Obračun teče dok ne vratiš opremu, a do tada nema novih rezervacija ni produženja. Vraćanje je moguće od ponedeljka u 08:00.");
});

test("reminders every 30 minutes of working time, one on Monday at 08:00, none after the return", async () => {
  const { t, ivanaId, sonyId, insertRental, tickAt, allNotifications } = await setup();
  const id = await insertRental({ userId: ivanaId, equipmentId: sonyId, state: "active", reservedStart: atD(FRI, 17), reservedEnd: atD(FRI, 19), actualStart: atD(FRI, 17) });
  const reminders = async () => (await allNotifications()).filter((n) => n.type === "overdue" && n.title === "Kasniš sa vraćanjem");
  await tickAt(atD(FRI, 19));
  expect((await tickAt(atD(FRI, 19, 29))).overdueReminders).toBe(0);
  expect((await tickAt(atD(FRI, 19, 30))).overdueReminders).toBe(1);
  expect((await reminders())[0].body).toBe(
    "Sony Alpha A7 IV · kasniš 30 min. Trenutni iznos: 1.250 din. Vrati opremu na mesto za preuzimanje i vraćanje.");
  for (const now of [atD(FRI, 19, 59), atD(FRI, 20, 30), atD(SAT, 10), atD(NEXT_MON, 7, 59)]) {
    expect((await tickAt(now)).overdueReminders).toBe(0);
  }
  expect((await tickAt(atD(NEXT_MON, 8))).overdueReminders).toBe(1);
  expect((await reminders())[1].body).toBe(
    "Sony Alpha A7 IV · kasniš 61 h. Trenutni iznos: 31.500 din. Vrati opremu na mesto za preuzimanje i vraćanje.");
  expect((await tickAt(atD(NEXT_MON, 8, 1))).overdueReminders).toBe(0);
  await t.run((ctx) => ctx.db.patch("rentals", id, { state: "completed", actualEnd: atD(NEXT_MON, 8, 10) }));
  expect((await tickAt(atD(NEXT_MON, 8, 30))).overdueReminders).toBe(0);
});

test("a reservation entering the horizon on Monday at 08:00 is warned in that tick", async () => {
  const { markoId, ivanaId, sonyId, insertRental, tickAt, getRental } = await setup();
  await insertRental({ userId: ivanaId, equipmentId: sonyId, state: "active", reservedStart: atD(FRI, 17), reservedEnd: atD(FRI, 19), actualStart: atD(FRI, 17) });
  const tue = await insertRental({ userId: markoId, equipmentId: sonyId, state: "reserved", reservedStart: atD(NEXT_TUE, 10), reservedEnd: atD(NEXT_TUE, 12) });
  expect((await tickAt(atD(FRI, 19))).lateWarned).toBe(0);
  expect((await tickAt(atD(SAT, 10))).lateWarned).toBe(0);
  expect((await tickAt(atD(NEXT_MON, 8))).lateWarned).toBe(1);
  expect((await getRental(tue)).lateWarnedAt).toBe(atD(NEXT_MON, 8));
});
