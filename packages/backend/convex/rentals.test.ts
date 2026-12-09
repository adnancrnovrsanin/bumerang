/// <reference types="vite/client" />
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { registerPassword } from "@convex-dev/auth/components/password/test";
import { registerUsername } from "@convex-dev/auth/components/username/test";
import { convexTest } from "convex-test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import type { EquipmentType } from "./lib/equipmentMeta";
import type { RentalState } from "./lib/occupancy";
import { formatReferenceNumber } from "./lib/reference";
import { addCalendarDays, belgradeDayStart, slotToMs } from "./lib/time";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const MON = { year: 2026, month: 12, day: 7 };
const at = (h: number, m = 0, d = MON) => slotToMs(d, h, m);

const PLACE_QR = "bumerang:place:etf-lab-1";
const SONY_QR = "bumerang:eq:rt0000000001";
const CANON_QR = "bumerang:eq:rt0000000002";
const SHURE_QR = "bumerang:eq:rt0000000003";

let syntheticRentalSeq = 9000;

async function expectAppError(promise: Promise<unknown>, data: Record<string, unknown>) {
  await expect(promise).rejects.toMatchObject({ data });
}

async function setupFixture() {
  const t = convexTest(schema, modules);
  registerCore(t);
  registerPassword(t);
  registerUsername(t);

  await t.mutation(internal.seed.createAdmin, {
    username: "admin",
    password: "admin-lozinka",
    firstName: "Ana",
    lastName: "Petrović",
    email: "admin@etf.bg.ac.rs",
    phone: "+381601112233",
  });

  await t.mutation(api.users.register, {
    firstName: "Marko",
    lastName: "Petrović",
    phone: "+381641234567",
    email: "mp210123d@student.etf.bg.ac.rs",
    username: "marko_p",
    password: "lozinka123",
  });

  await t.mutation(api.users.register, {
    firstName: "Ivana",
    lastName: "Ilić",
    phone: "+381647654321",
    email: "ii210456d@student.etf.bg.ac.rs",
    username: "ivana_i",
    password: "lozinka123",
  });

  const adminSignIn = await t.mutation(api.auth.signInWithUsernamePassword, {
    username: "admin",
    password: "admin-lozinka",
  });
  const markoSignIn = await t.mutation(api.auth.signInWithUsernamePassword, {
    username: "marko_p",
    password: "lozinka123",
  });
  const ivanaSignIn = await t.mutation(api.auth.signInWithUsernamePassword, {
    username: "ivana_i",
    password: "lozinka123",
  });

  if (
    adminSignIn.status !== "complete" ||
    markoSignIn.status !== "complete" ||
    ivanaSignIn.status !== "complete"
  ) {
    throw new Error("sign-in failed");
  }

  const asAdmin = t.withIdentity(sessionIdentity(adminSignIn.tokens));
  const asMarko = t.withIdentity(sessionIdentity(markoSignIn.tokens));
  const asIvana = t.withIdentity(sessionIdentity(ivanaSignIn.tokens));

  const [markoViewer, ivanaViewer] = await Promise.all([
    asMarko.query(api.users.viewer, {}),
    asIvana.query(api.users.viewer, {}),
  ]);
  if (markoViewer === null || ivanaViewer === null) {
    throw new Error("viewer lookup failed");
  }

  const today = belgradeDayStart(slotToMs(MON, 0));

  async function storeBlob(type = "image/jpeg", size = 64) {
    return await t.run(async (ctx) =>
      ctx.storage.store(new Blob([new Uint8Array(size)], { type })),
    );
  }

  const photoIds = await Promise.all([storeBlob(), storeBlob(), storeBlob()]);

  const ids = await t.run(async (ctx) => {
    await ctx.db.insert("pickupPoints", {
      name: "Mesto za preuzimanje i vraćanje — ETF Lab 1",
      qrCode: PLACE_QR,
    });

    const insertEquipment = (
      index: number,
      data: {
        name: string;
        type: EquipmentType;
        description: string;
        pricePerHour: number;
        status: "available" | "maintenance" | "excluded";
        qrCode: string;
      },
    ) =>
      ctx.db.insert("equipment", {
        ...data,
        inspectionPeriodDays: 60,
        photoId: photoIds[index],
        lastInspectionAt: today - 86_400_000,
        inspectionDueAt: addCalendarDays(today, 59),
      });

    const sonyId = await insertEquipment(0, {
      name: "Sony Alpha A7 IV",
      type: "camera",
      description: "Full-frame fotoaparat sa objektivom.",
      pricePerHour: 450,
      status: "available",
      qrCode: SONY_QR,
    });

    const canonId = await insertEquipment(1, {
      name: "Canon EOS R6 Mark II",
      type: "camera",
      description: "Kamera za video produkciju.",
      pricePerHour: 300,
      status: "available",
      qrCode: CANON_QR,
    });

    const shureId = await insertEquipment(2, {
      name: "Shure SM7B",
      type: "microphone",
      description: "Dinamički mikrofon na održavanju.",
      pricePerHour: 150,
      status: "maintenance",
      qrCode: SHURE_QR,
    });

    return { sonyId, canonId, shureId };
  });

  async function insertRental(data: {
    userId: Id<"users">;
    equipmentId: Id<"equipment">;
    state: RentalState;
    reservedStart: number;
    reservedEnd: number;
    pricePerHour: number;
    actualStart?: number;
    actualEnd?: number;
    amount?: number;
    paymentStatus?: "unpaid" | "paid";
    endReminderSentAt?: number;
    pickupNotifiedAt?: number;
  }) {
    const number = ++syntheticRentalSeq;
    const referenceNumber = formatReferenceNumber(2026, number);
    return await t.run(async (ctx) =>
      ctx.db.insert("rentals", {
        ...data,
        number,
        referenceNumber,
      }),
    );
  }

  async function getRental(id: Id<"rentals">) {
    const row = await t.run(async (ctx) => ctx.db.get("rentals", id));
    if (row === null) {
      throw new Error(`Missing rental ${id}`);
    }
    return row;
  }

  async function notificationsOf(userId: Id<"users">) {
    return await t.run(async (ctx) =>
      ctx.db
        .query("notifications")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .collect(),
    );
  }

  return {
    t,
    asAdmin,
    asMarko,
    asIvana,
    markoId: markoViewer.id,
    ivanaId: ivanaViewer.id,
    ...ids,
    insertRental,
    getRental,
    notificationsOf,
    storeBlob,
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("rentals.pickup", () => {
  test("starts the rental at server time with one rental_started notification and keeps the term", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at(7));
    const { asMarko, markoId, sonyId, insertRental, getRental, notificationsOf } =
      await setupFixture();

    const id = await insertRental({
      userId: markoId,
      equipmentId: sonyId,
      state: "reserved",
      reservedStart: at(10),
      reservedEnd: at(13),
      pricePerHour: 450,
    });

    vi.setSystemTime(at(9, 40));
    expect(await asMarko.mutation(api.rentals.pickup, { rentalId: id, qrPayload: SONY_QR })).toEqual(
      {
        rentalId: id,
        actualStart: at(9, 40),
        reservedEnd: at(13),
      },
    );
    expect(await getRental(id)).toMatchObject({
      state: "active",
      actualStart: at(9, 40),
      reservedStart: at(10),
      reservedEnd: at(13),
    });

    const sent = await notificationsOf(markoId);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      type: "rental_started",
      rentalId: id,
      title: "Iznajmljivanje je počelo",
      body: "Sony Alpha A7 IV je kod tebe od 09:40. Rezervisani kraj je 13:00.",
    });
  });

  test("trims the payload and refuses a repeated pickup without a second notification", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at(7));
    const { asMarko, markoId, sonyId, insertRental, notificationsOf } = await setupFixture();

    const id = await insertRental({
      userId: markoId,
      equipmentId: sonyId,
      state: "reserved",
      reservedStart: at(10),
      reservedEnd: at(13),
      pricePerHour: 450,
    });

    vi.setSystemTime(at(10, 5));
    await asMarko.mutation(api.rentals.pickup, { rentalId: id, qrPayload: `  ${SONY_QR}\n` });
    await expectAppError(
      asMarko.mutation(api.rentals.pickup, { rentalId: id, qrPayload: SONY_QR }),
      {
        code: "CONFLICT",
        reason: "not_reserved",
        message: "Ova rezervacija više nije za preuzimanje.",
      },
    );
    expect(await notificationsOf(markoId)).toHaveLength(1);
  });

  test("time and code rejections keep Rezervisano, carry a reason and notify nobody", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at(7));
    const { asMarko, markoId, sonyId, insertRental, getRental, notificationsOf } =
      await setupFixture();

    const id = await insertRental({
      userId: markoId,
      equipmentId: sonyId,
      state: "reserved",
      reservedStart: at(10),
      reservedEnd: at(13),
      pricePerHour: 450,
    });

    const cases: Array<[number, string, string, string]> = [
      [at(8, 59), SONY_QR, "too_early", "Preuzimanje je moguće od 09:00."],
      [at(10), CANON_QR, "wrong_code", "Ovaj QR kod ne pripada opremi iz rezervacije."],
      [at(10), PLACE_QR, "wrong_code", "Ovaj QR kod ne pripada opremi iz rezervacije."],
      [at(10), "bumerang:eq:nepostoji", "unknown_code", "QR kod nije prepoznat."],
      [at(13), SONY_QR, "ended", "Termin je završen. Preuzimanje više nije moguće."],
    ];
    for (const [now, qrPayload, reason, message] of cases) {
      vi.setSystemTime(now);
      await expectAppError(
        asMarko.mutation(api.rentals.pickup, { rentalId: id, qrPayload }),
        { code: "CONFLICT", reason, message },
      );
    }
    expect((await getRental(id)).state).toBe("reserved");
    expect(await notificationsOf(markoId)).toEqual([]);
  });

  test("busy, late and unavailable equipment", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at(7));
    const {
      t,
      asMarko,
      markoId,
      ivanaId,
      sonyId,
      shureId,
      insertRental,
      getRental,
      notificationsOf,
    } = await setupFixture();

    const a = await insertRental({
      userId: markoId,
      equipmentId: sonyId,
      state: "reserved",
      reservedStart: at(10),
      reservedEnd: at(13),
      pricePerHour: 450,
    });
    const b = await insertRental({
      userId: markoId,
      equipmentId: shureId,
      state: "reserved",
      reservedStart: at(10),
      reservedEnd: at(12),
      pricePerHour: 150,
    });
    const ivanaRes = await insertRental({
      userId: ivanaId,
      equipmentId: sonyId,
      state: "reserved",
      reservedStart: at(8),
      reservedEnd: at(10),
      pricePerHour: 450,
    });

    vi.setSystemTime(at(9, 40));
    await expectAppError(
      asMarko.mutation(api.rentals.pickup, { rentalId: a, qrPayload: SONY_QR }),
      { code: "CONFLICT", reason: "busy_until", message: "Oprema je zauzeta do 10:00." },
    );
    await expectAppError(
      asMarko.mutation(api.rentals.pickup, { rentalId: b, qrPayload: SHURE_QR }),
      {
        code: "CONFLICT",
        reason: "equipment_unavailable",
        message: "Oprema trenutno nije dostupna za preuzimanje.",
      },
    );

    await t.run((ctx) => ctx.db.patch("rentals", ivanaRes, { state: "active", actualStart: at(8) }));
    await expectAppError(
      asMarko.mutation(api.rentals.pickup, { rentalId: a, qrPayload: SONY_QR }),
      { reason: "busy_until", message: "Oprema je zauzeta do 10:00." },
    );

    vi.setSystemTime(at(10, 15));
    await expectAppError(
      asMarko.mutation(api.rentals.pickup, { rentalId: a, qrPayload: SONY_QR }),
      { code: "CONFLICT", reason: "predecessor_late", message: "Oprema kasni sa vraćanjem." },
    );
    expect((await getRental(a)).state).toBe("reserved");
    expect(await notificationsOf(markoId)).toEqual([]);
  });

  test("a user who is late with other equipment still picks up an assigned reservation", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at(7));
    const { asMarko, markoId, sonyId, canonId, insertRental, getRental } = await setupFixture();

    await insertRental({
      userId: markoId,
      equipmentId: canonId,
      state: "active",
      reservedStart: at(8),
      reservedEnd: at(9),
      actualStart: at(8),
      pricePerHour: 300,
    });
    const sonyRes = await insertRental({
      userId: markoId,
      equipmentId: sonyId,
      state: "reserved",
      reservedStart: at(10),
      reservedEnd: at(13),
      pricePerHour: 450,
    });

    vi.setSystemTime(at(9, 40));
    await asMarko.mutation(api.rentals.pickup, { rentalId: sonyRes, qrPayload: SONY_QR });
    expect((await getRental(sonyRes)).state).toBe("active");
  });

  test("a foreign, malformed or unauthenticated call is refused", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at(7));
    const { t, asMarko, asIvana, markoId, sonyId, insertRental } = await setupFixture();

    const id = await insertRental({
      userId: markoId,
      equipmentId: sonyId,
      state: "reserved",
      reservedStart: at(10),
      reservedEnd: at(13),
      pricePerHour: 450,
    });

    await expectAppError(
      asIvana.mutation(api.rentals.pickup, { rentalId: id, qrPayload: SONY_QR }),
      { code: "NOT_FOUND", message: "Rezervacija nije pronađena." },
    );
    await expectAppError(
      asMarko.mutation(api.rentals.pickup, { rentalId: "nije-id", qrPayload: SONY_QR }),
      { code: "NOT_FOUND" },
    );
    await expectAppError(
      t.mutation(api.rentals.pickup, { rentalId: id, qrPayload: SONY_QR }),
      { code: "UNAUTHENTICATED" },
    );
  });
});

describe("rentals.listActive and getActive", () => {
  test("only the user's own Aktivno rentals, earliest reserved end first", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at(7));
    const {
      t,
      asMarko,
      asIvana,
      markoId,
      ivanaId,
      sonyId,
      canonId,
      shureId,
      insertRental,
    } = await setupFixture();

    const canonActive = await insertRental({
      userId: markoId,
      equipmentId: canonId,
      state: "active",
      reservedStart: at(9),
      reservedEnd: at(12),
      actualStart: at(9),
      pricePerHour: 300,
    });
    const sonyActive = await insertRental({
      userId: markoId,
      equipmentId: sonyId,
      state: "active",
      reservedStart: at(10),
      reservedEnd: at(11),
      actualStart: at(9, 50),
      pricePerHour: 450,
    });
    const reservedId = await insertRental({
      userId: markoId,
      equipmentId: sonyId,
      state: "reserved",
      reservedStart: at(14),
      reservedEnd: at(15),
      pricePerHour: 450,
    });
    const ivanaActive = await insertRental({
      userId: ivanaId,
      equipmentId: shureId,
      state: "active",
      reservedStart: at(10),
      reservedEnd: at(12),
      actualStart: at(10),
      pricePerHour: 150,
    });

    const list = await asMarko.query(api.rentals.listActive, {});
    expect(list.map((r) => r.rentalId)).toEqual([sonyActive, canonActive]);
    expect(list[0]).toMatchObject({
      equipmentName: "Sony Alpha A7 IV",
      equipmentType: "camera",
      pricePerHour: 450,
      reservedStart: at(10),
      reservedEnd: at(11),
      actualStart: at(9, 50),
      pickupPointName: "Mesto za preuzimanje i vraćanje — ETF Lab 1",
    });
    expect(await asMarko.query(api.rentals.getActive, { rentalId: sonyActive })).toMatchObject({
      rentalId: sonyActive,
    });
    for (const rentalId of [reservedId, ivanaActive, "nije-id"]) {
      expect(await asMarko.query(api.rentals.getActive, { rentalId })).toBeNull();
    }
    expect((await asIvana.query(api.rentals.listActive, {})).map((r) => r.rentalId)).toEqual([
      ivanaActive,
    ]);
    await expectAppError(t.query(api.rentals.listActive, {}), { code: "UNAUTHENTICATED" });
  });
});

test("clock.now returns server time to a signed-in user", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(at(7));
  const { t, asMarko } = await setupFixture();

  vi.setSystemTime(at(10, 15));
  expect(await asMarko.mutation(api.clock.now, {})).toBe(at(10, 15));
  await expectAppError(t.mutation(api.clock.now, {}), { code: "UNAUTHENTICATED" });
});

describe("rentals extension", () => {
  test("options stop before the next busy hour and extend moves the end at the same price", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at(7));
    const { asMarko, markoId, ivanaId, sonyId, insertRental, getRental } = await setupFixture();

    const id = await insertRental({
      userId: markoId,
      equipmentId: sonyId,
      state: "active",
      reservedStart: at(10),
      reservedEnd: at(12),
      actualStart: at(10),
      endReminderSentAt: at(11),
      pricePerHour: 450,
    });
    await insertRental({
      userId: ivanaId,
      equipmentId: sonyId,
      state: "reserved",
      reservedStart: at(14),
      reservedEnd: at(16),
      pricePerHour: 450,
    });

    vi.setSystemTime(at(11, 20));
    const opts = await asMarko.query(api.rentals.getExtensionOptions, {
      rentalId: id,
      currentHourStartMs: at(11),
    });
    expect(opts).toMatchObject({
      reservedEnd: at(12),
      pricePerHour: 450,
      maxEnd: at(14),
      blocked: null,
      notice: "Sat 14–15 je zauzet, pa je produženje moguće najviše do 14:00.",
    });
    expect(opts?.options).toEqual([
      { end: at(13), addedHours: 1, addedEstimate: 450 },
      { end: at(14), addedHours: 2, addedEstimate: 900 },
    ]);
    await expectAppError(asMarko.mutation(api.rentals.extend, { rentalId: id, newEnd: at(15) }), {
      code: "CONFLICT",
      reason: "end_unavailable",
      message: "Sat 14–15 je zauzet, pa je produženje moguće najviše do 14:00.",
    });
    expect(await asMarko.mutation(api.rentals.extend, { rentalId: id, newEnd: at(14) })).toEqual({
      reservedEnd: at(14),
    });
    const after = await getRental(id);
    expect(after).toMatchObject({ reservedEnd: at(14), pricePerHour: 450 });
    expect(after.endReminderSentAt).toBeUndefined();
  });

  test("an overdue rental cannot be extended and someone else's rental is hidden", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at(7));
    const { asMarko, asIvana, markoId, sonyId, insertRental } = await setupFixture();

    const id = await insertRental({
      userId: markoId,
      equipmentId: sonyId,
      state: "active",
      reservedStart: at(10),
      reservedEnd: at(12),
      actualStart: at(10),
      pricePerHour: 450,
    });

    vi.setSystemTime(at(12, 5));
    await expectAppError(asMarko.mutation(api.rentals.extend, { rentalId: id, newEnd: at(13) }), {
      code: "CONFLICT",
      reason: "overdue",
      message: "Iznajmljivanje je u prekoračenju, pa produženje nije moguće.",
    });
    expect(
      await asIvana.query(api.rentals.getExtensionOptions, {
        rentalId: id,
        currentHourStartMs: at(12),
      }),
    ).toBeNull();
    await expectAppError(asIvana.mutation(api.rentals.extend, { rentalId: id, newEnd: at(13) }), {
      code: "NOT_FOUND",
    });
  });
});
