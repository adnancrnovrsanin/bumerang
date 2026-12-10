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
const TUE = { year: 2026, month: 12, day: 8 };
const WED = { year: 2026, month: 12, day: 9 };
const FRI = { year: 2026, month: 12, day: 11 };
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
    overdueSince?: number;
    lastOverdueReminderAt?: number;
    lateWarnedAt?: number;
    predecessorReturnedNotifiedAt?: number;
    cancelReason?: "user" | "equipment_withdrawn" | "not_returned";
    returnPhotoIds?: Id<"_storage">[];
    closeNote?: string;
    closedBy?: Id<"users">;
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

describe("rentals return", () => {
  test("verifyReturnPlace accepts the place code in working hours and writes nothing", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at(7));
    const { asMarko, markoId, canonId, insertRental, getRental } = await setupFixture();
    const id = await insertRental({
      userId: markoId,
      equipmentId: canonId,
      state: "active",
      reservedStart: at(9),
      reservedEnd: at(13),
      actualStart: at(9, 40),
      pricePerHour: 300,
    });

    vi.setSystemTime(at(12, 50));
    expect(
      await asMarko.mutation(api.rentals.verifyReturnPlace, { rentalId: id, qrPayload: PLACE_QR }),
    ).toEqual({ pickupPointName: "Mesto za preuzimanje i vraćanje — ETF Lab 1" });
    await expectAppError(
      asMarko.mutation(api.rentals.verifyReturnPlace, { rentalId: id, qrPayload: CANON_QR }),
      {
        code: "CONFLICT",
        reason: "wrong_place",
        message: "Skeniraj kod mesta za preuzimanje i vraćanje.",
      },
    );
    await expectAppError(
      asMarko.mutation(api.rentals.verifyReturnPlace, {
        rentalId: id,
        qrPayload: "bumerang:place:nepostoji",
      }),
      { reason: "unknown_code", message: "QR kod nije prepoznat." },
    );
    vi.setSystemTime(at(20));
    await expectAppError(
      asMarko.mutation(api.rentals.verifyReturnPlace, { rentalId: id, qrPayload: PLACE_QR }),
      {
        reason: "place_closed",
        message: "Mesto je zatvoreno. Vraćanje je moguće od sutra u 08:00.",
      },
    );
    expect((await getRental(id)).state).toBe("active");
  });

  test("completeReturn ends in Završeno with the final amount, photos and one notification", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at(7));
    const {
      asAdmin,
      asMarko,
      markoId,
      canonId,
      insertRental,
      getRental,
      notificationsOf,
      storeBlob,
    } = await setupFixture();
    const id = await insertRental({
      userId: markoId,
      equipmentId: canonId,
      state: "active",
      reservedStart: at(9),
      reservedEnd: at(13),
      actualStart: at(9, 40),
      pricePerHour: 300,
    });
    const [p1, p2] = [await storeBlob(), await storeBlob()];

    vi.setSystemTime(at(12, 50));
    expect(
      await asMarko.mutation(api.rentals.completeReturn, {
        rentalId: id,
        qrPayload: PLACE_QR,
        photoIds: [p1, p2],
      }),
    ).toEqual({
      status: "ok",
      amount: 950,
      minutes: 190,
      actualStart: at(9, 40),
      actualEnd: at(12, 50),
      pricePerHour: 300,
      photoCount: 2,
      paymentStatus: "unpaid",
      releasedRestOfTerm: true,
      equipmentName: "Canon EOS R6 Mark II",
    });
    const row = await getRental(id);
    expect(row).toMatchObject({
      state: "completed",
      actualEnd: at(12, 50),
      amount: 950,
      returnPhotoIds: [p1, p2],
      paymentStatus: "unpaid",
    });
    expect(row.paymentMethod).toBeUndefined();
    expect((await notificationsOf(markoId)).filter((n) => n.type === "rental_completed")).toEqual([
      expect.objectContaining({
        rentalId: id,
        title: "Iznajmljivanje je završeno",
        body: "Canon EOS R6 Mark II · 09:40–12:50 · 3 h 10 min. Iznos: 950 din.",
      }),
    ]);
    const page = await asMarko.query(api.notifications.list, {
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(page.page.map((n) => n.target)).toEqual([{ kind: "history" }]);
    const w12 = await asAdmin.query(api.adminRentals.getDetail, {
      rentalId: id,
      todayStartMs: belgradeDayStart(at(12)),
    });
    expect(w12?.returnPhotoUrls).toHaveLength(2);
    expect(w12?.rental).toMatchObject({
      state: "completed",
      actualEnd: at(12, 50),
      finalAmount: 950,
    });
  });

  test("a 0 din rental is paid at once", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at(7));
    const { asMarko, markoId, canonId, insertRental, getRental, notificationsOf, storeBlob } =
      await setupFixture();
    const free = await insertRental({
      userId: markoId,
      equipmentId: canonId,
      state: "active",
      reservedStart: at(9),
      reservedEnd: at(13),
      actualStart: at(9),
      pricePerHour: 0,
    });
    const photo = await storeBlob();

    vi.setSystemTime(at(10));
    expect(
      await asMarko.mutation(api.rentals.completeReturn, {
        rentalId: free,
        qrPayload: PLACE_QR,
        photoIds: [photo],
      }),
    ).toMatchObject({ status: "ok", amount: 0, paymentStatus: "paid" });
    expect(await getRental(free)).toMatchObject({
      paymentStatus: "paid",
      paymentMethod: "none",
      paidAt: at(10),
    });
    expect((await notificationsOf(markoId)).at(-1)?.body).toMatch(
      /Iznos: 0 din, nemaš šta da platiš\.$/,
    );
  });

  test("photo count and closing time are checked at confirmation; the rental stays Aktivno", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at(7));
    const { asMarko, asIvana, markoId, canonId, sonyId, insertRental, getRental, storeBlob } =
      await setupFixture();
    const id = await insertRental({
      userId: markoId,
      equipmentId: canonId,
      state: "active",
      reservedStart: at(9),
      reservedEnd: at(13),
      actualStart: at(9, 40),
      pricePerHour: 300,
    });
    const fri = await insertRental({
      userId: markoId,
      equipmentId: sonyId,
      state: "active",
      reservedStart: at(9, 0, FRI),
      reservedEnd: at(13, 0, FRI),
      actualStart: at(9, 0, FRI),
      pricePerHour: 450,
    });
    const friEarly = await insertRental({
      userId: markoId,
      equipmentId: sonyId,
      state: "active",
      reservedStart: at(14, 0, FRI),
      reservedEnd: at(18, 0, FRI),
      actualStart: at(14, 0, FRI),
      pricePerHour: 450,
    });
    const four = await Promise.all([1, 2, 3, 4].map(() => storeBlob()));

    vi.setSystemTime(at(12, 50));
    await expectAppError(
      asMarko.mutation(api.rentals.completeReturn, {
        rentalId: id,
        qrPayload: PLACE_QR,
        photoIds: [],
      }),
      {
        code: "CONFLICT",
        reason: "photos_required",
        message: "Fotografija je obavezna.",
      },
    );
    await expectAppError(
      asMarko.mutation(api.rentals.completeReturn, {
        rentalId: id,
        qrPayload: PLACE_QR,
        photoIds: four,
      }),
      {
        reason: "too_many_photos",
        message: "Možeš da priložiš najviše 3 fotografije.",
      },
    );
    await expectAppError(
      asIvana.mutation(api.rentals.completeReturn, {
        rentalId: id,
        qrPayload: PLACE_QR,
        photoIds: [four[0]],
      }),
      { code: "NOT_FOUND" },
    );

    vi.setSystemTime(at(19, 59, FRI) + 59_000);
    expect(
      (
        await asMarko.mutation(api.rentals.completeReturn, {
          rentalId: friEarly,
          qrPayload: PLACE_QR,
          photoIds: [four[0]],
        })
      ).status,
    ).toBe("ok");

    vi.setSystemTime(at(20, 0, FRI));
    await expectAppError(
      asMarko.mutation(api.rentals.completeReturn, {
        rentalId: fri,
        qrPayload: PLACE_QR,
        photoIds: [four[0]],
      }),
      {
        reason: "place_closed",
        message: "Mesto je zatvoreno. Vraćanje je moguće od ponedeljka u 08:00.",
      },
    );
    expect((await getRental(id)).state).toBe("active");
    expect((await getRental(fri)).state).toBe("active");
  });

  test("an invalid upload is deleted and returned without finishing the rental", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at(7));
    const { t, asMarko, markoId, canonId, insertRental, getRental, storeBlob } =
      await setupFixture();
    const id = await insertRental({
      userId: markoId,
      equipmentId: canonId,
      state: "active",
      reservedStart: at(9),
      reservedEnd: at(13),
      actualStart: at(9, 40),
      pricePerHour: 300,
    });
    const bad = await storeBlob("text/plain");
    const big = await storeBlob("image/jpeg", 5 * 1024 * 1024 + 1);

    vi.setSystemTime(at(12, 50));
    expect(
      await asMarko.mutation(api.rentals.completeReturn, {
        rentalId: id,
        qrPayload: PLACE_QR,
        photoIds: [bad],
      }),
    ).toEqual({
      status: "invalid_upload",
      message: "Fotografija mora biti JPG ili PNG, najviše 5 MB.",
    });
    expect(await t.run((ctx) => ctx.db.system.get("_storage", bad))).toBeNull();
    expect(
      (
        await asMarko.mutation(api.rentals.completeReturn, {
          rentalId: id,
          qrPayload: PLACE_QR,
          photoIds: [big],
        })
      ).status,
    ).toBe("invalid_upload");
    expect((await getRental(id)).state).toBe("active");
  });

  test("the same photo sent twice counts once", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at(7));
    const { asMarko, markoId, canonId, insertRental, getRental, storeBlob } = await setupFixture();
    const id = await insertRental({
      userId: markoId,
      equipmentId: canonId,
      state: "active",
      reservedStart: at(9),
      reservedEnd: at(13),
      actualStart: at(9, 40),
      pricePerHour: 300,
    });
    const p1 = await storeBlob();

    vi.setSystemTime(at(12, 50));
    expect(
      await asMarko.mutation(api.rentals.completeReturn, {
        rentalId: id,
        qrPayload: PLACE_QR,
        photoIds: [p1, p1],
      }),
    ).toMatchObject({ photoCount: 1 });
    expect((await getRental(id)).returnPhotoIds).toEqual([p1]);
  });

  test("an early return frees the unit for the next open pickup window", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at(7));
    const { asMarko, markoId, ivanaId, sonyId, insertRental, getRental, notificationsOf, storeBlob } =
      await setupFixture();
    const mine = await insertRental({
      userId: markoId,
      equipmentId: sonyId,
      state: "active",
      reservedStart: at(10),
      reservedEnd: at(12),
      actualStart: at(10),
      pricePerHour: 450,
    });
    const ivanaRes = await insertRental({
      userId: ivanaId,
      equipmentId: sonyId,
      state: "reserved",
      reservedStart: at(12),
      reservedEnd: at(14),
      pricePerHour: 450,
    });
    const photo = await storeBlob();

    vi.setSystemTime(at(11, 20));
    expect(
      await asMarko.mutation(api.rentals.completeReturn, {
        rentalId: mine,
        qrPayload: PLACE_QR,
        photoIds: [photo],
      }),
    ).toMatchObject({ status: "ok", releasedRestOfTerm: true });
    expect((await notificationsOf(ivanaId)).map((n) => n.type)).toEqual(["pickup_available"]);
    expect((await getRental(ivanaRes)).pickupNotifiedAt).toBe(at(11, 20));
  });

  test("generatePhotoUploadUrl is for users only", async () => {
    const { asAdmin, asMarko } = await setupFixture();
    expect(typeof (await asMarko.mutation(api.rentals.generatePhotoUploadUrl, {}))).toBe("string");
    await expectAppError(asAdmin.mutation(api.rentals.generatePhotoUploadUrl, {}), {
      code: "FORBIDDEN",
    });
  });
});

describe("rentals.reportProblem", () => {
  test("files a Nova report on the rental without touching the equipment status", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at(11));
    const { t, asAdmin, asMarko, markoId, sonyId, insertRental, storeBlob } = await setupFixture();
    const id = await insertRental({
      userId: markoId,
      equipmentId: sonyId,
      state: "active",
      reservedStart: at(10),
      reservedEnd: at(12),
      actualStart: at(10),
      pricePerHour: 450,
    });

    const photoId = await storeBlob();
    expect(
      (
        await asMarko.mutation(api.rentals.reportProblem, {
          rentalId: id,
          description: "  Objektiv se zaglavio pri zumiranju.  ",
          photoId,
        })
      ).status,
    ).toBe("ok");
    const reports = await t.run((ctx) =>
      ctx.db
        .query("problemReports")
        .withIndex("by_rental", (q) => q.eq("rentalId", id))
        .collect(),
    );
    expect(reports).toEqual([
      expect.objectContaining({
        userId: markoId,
        equipmentId: sonyId,
        rentalId: id,
        description: "Objektiv se zaglavio pri zumiranju.",
        photoId,
        status: "new",
      }),
    ]);
    expect(reports[0].previousRentalId).toBeUndefined();
    expect((await t.run((ctx) => ctx.db.get("equipment", sonyId)))?.status).toBe("available");
    const today = belgradeDayStart(at(11));
    expect(
      (await asAdmin.query(api.adminRentals.getDetail, { rentalId: id, todayStartMs: today }))
        ?.problemReports,
    ).toEqual([
      expect.objectContaining({
        description: "Objektiv se zaglavio pri zumiranju.",
        status: "new",
      }),
    ]);
    expect((await asAdmin.query(api.dashboard.counters, { todayStartMs: today })).newReports).toBe(
      1,
    );
  });

  test("rejects a short or long description, a non-Aktivno rental and someone else's rental", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at(11));
    const { t, asMarko, asIvana, markoId, sonyId, insertRental, storeBlob } = await setupFixture();
    const id = await insertRental({
      userId: markoId,
      equipmentId: sonyId,
      state: "active",
      reservedStart: at(10),
      reservedEnd: at(12),
      actualStart: at(10),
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

    const photoId = await storeBlob();
    await expectAppError(
      asMarko.mutation(api.rentals.reportProblem, {
        rentalId: id,
        description: "a".repeat(9),
        photoId,
      }),
      {
        code: "CONFLICT",
        field: "description",
        reason: "invalid_description",
        message: "Opis ima najmanje 10 znakova.",
      },
    );
    await expectAppError(
      asMarko.mutation(api.rentals.reportProblem, {
        rentalId: id,
        description: "a".repeat(301),
        photoId,
      }),
      { field: "description", message: "Opis ima najviše 300 znakova." },
    );
    await expectAppError(
      asMarko.mutation(api.rentals.reportProblem, {
        rentalId: reservedId,
        description: "Ne radi zum objektiva.",
        photoId,
      }),
      {
        code: "CONFLICT",
        reason: "outside_pickup_window",
        message: "Prijava pre preuzimanja je moguća samo dok je otvoren prozor za preuzimanje.",
      },
    );
    await expectAppError(
      asIvana.mutation(api.rentals.reportProblem, {
        rentalId: id,
        description: "Ne radi zum objektiva.",
        photoId,
      }),
      { code: "NOT_FOUND" },
    );
    expect(await t.run((ctx) => ctx.db.query("problemReports").take(10))).toEqual([]);
  });

  test("an invalid photo is deleted and returned", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at(11));
    const { t, asMarko, markoId, sonyId, insertRental, storeBlob } = await setupFixture();
    const id = await insertRental({
      userId: markoId,
      equipmentId: sonyId,
      state: "active",
      reservedStart: at(10),
      reservedEnd: at(12),
      actualStart: at(10),
      pricePerHour: 450,
    });

    const bad = await storeBlob("text/plain");
    expect(
      await asMarko.mutation(api.rentals.reportProblem, {
        rentalId: id,
        description: "Ne radi zum objektiva.",
        photoId: bad,
      }),
    ).toEqual({
      status: "invalid_upload",
      message: "Fotografija mora biti JPG ili PNG, najviše 5 MB.",
    });
    expect(await t.run((ctx) => ctx.db.system.get("_storage", bad))).toBeNull();
  });
});

describe("S7 rentals.reportProblem across reservation, completed, and closed rentals", () => {
  test("files from reserved inside pickup window, stores source: reservation and links latest previous rental (active/completed/closed)", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at(9, 0, WED));
    const { t, asMarko, markoId, sonyId, canonId, insertRental, storeBlob } =
      await setupFixture();

    const olderCompletedId = await insertRental({
      userId: markoId,
      equipmentId: sonyId,
      state: "completed",
      reservedStart: at(8, 0, TUE),
      reservedEnd: at(9, 0, TUE),
      actualStart: at(8, 0, TUE),
      actualEnd: at(9, 0, TUE),
      pricePerHour: 450,
      amount: 450,
      paymentStatus: "paid",
    });
    const newerCompletedId = await insertRental({
      userId: markoId,
      equipmentId: sonyId,
      state: "completed",
      reservedStart: at(10, 0, TUE),
      reservedEnd: at(11, 0, TUE),
      actualStart: at(10, 0, TUE),
      actualEnd: at(11, 0, TUE),
      pricePerHour: 450,
      amount: 450,
      paymentStatus: "paid",
    });
    void olderCompletedId;
    const reservedId = await insertRental({
      userId: markoId,
      equipmentId: sonyId,
      state: "reserved",
      reservedStart: at(10, 0, WED),
      reservedEnd: at(13, 0, WED),
      pricePerHour: 450,
    });

    const photoId = await storeBlob();
    expect(
      (
        await asMarko.mutation(api.rentals.reportProblem, {
          rentalId: reservedId,
          description: "  Objektiv se zaglavio pri zumiranju.  ",
          photoId,
        })
      ).status,
    ).toBe("ok");
    const reports = await t.run((ctx) =>
      ctx.db
        .query("problemReports")
        .withIndex("by_rental", (q) => q.eq("rentalId", reservedId))
        .take(5),
    );
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({
      source: "reservation",
      previousRentalId: newerCompletedId,
      description: "Objektiv se zaglavio pri zumiranju.",
      status: "new",
    });
    expect((await t.run((ctx) => ctx.db.get("equipment", sonyId)))?.status).toBe("available");

    const activeId = await insertRental({
      userId: markoId,
      equipmentId: sonyId,
      state: "active",
      reservedStart: at(8, 0, WED),
      reservedEnd: at(12, 0, WED),
      actualStart: at(8, 0, WED),
      pricePerHour: 450,
    });
    const laterReservedId = await insertRental({
      userId: markoId,
      equipmentId: sonyId,
      state: "reserved",
      reservedStart: at(15, 0, WED),
      reservedEnd: at(17, 0, WED),
      pricePerHour: 450,
    });
    vi.setSystemTime(at(16, 0, WED));
    await asMarko.mutation(api.rentals.reportProblem, {
      rentalId: laterReservedId,
      description: "Mikrofon ne prenosi zvuk na kanalu dva.",
      photoId: await storeBlob(),
    });
    const [laterReport] = await t.run((ctx) =>
      ctx.db
        .query("problemReports")
        .withIndex("by_rental", (q) => q.eq("rentalId", laterReservedId))
        .take(5),
    );
    expect(laterReport).toMatchObject({ source: "reservation", previousRentalId: activeId });

    const freshReservedId = await insertRental({
      userId: markoId,
      equipmentId: canonId,
      state: "reserved",
      reservedStart: at(10, 0, FRI),
      reservedEnd: at(13, 0, FRI),
      pricePerHour: 450,
    });
    vi.setSystemTime(at(9, 30, FRI));
    await asMarko.mutation(api.rentals.reportProblem, {
      rentalId: freshReservedId,
      description: "Baterija se prazni posle pet minuta rada.",
      photoId: await storeBlob(),
    });
    const [freshReport] = await t.run((ctx) =>
      ctx.db
        .query("problemReports")
        .withIndex("by_rental", (q) => q.eq("rentalId", freshReservedId))
        .take(5),
    );
    expect(freshReport.previousRentalId).toBeUndefined();
  });

  test("rejects reserved outside pickup window (before open and at reservedEnd), cancelled, expired, foreign, bad description, and invalid upload", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at(8, 59, WED));
    const { t, asMarko, asIvana, markoId, sonyId, canonId, insertRental, storeBlob } =
      await setupFixture();

    const reservedId = await insertRental({
      userId: markoId,
      equipmentId: sonyId,
      state: "reserved",
      reservedStart: at(10, 0, WED),
      reservedEnd: at(13, 0, WED),
      pricePerHour: 450,
    });
    const photoId = await storeBlob();
    const description = "Ne radi zum objektiva.";

    await expectAppError(
      asMarko.mutation(api.rentals.reportProblem, {
        rentalId: reservedId,
        description,
        photoId,
      }),
      {
        code: "CONFLICT",
        reason: "outside_pickup_window",
        message: "Prijava pre preuzimanja je moguća samo dok je otvoren prozor za preuzimanje.",
      },
    );

    vi.setSystemTime(at(9, 30, WED));
    await expectAppError(
      asMarko.mutation(api.rentals.reportProblem, {
        rentalId: reservedId,
        description: "krat",
        photoId,
      }),
      {
        code: "CONFLICT",
        reason: "invalid_description",
        field: "description",
        message: "Opis ima najmanje 10 znakova.",
      },
    );

    vi.setSystemTime(at(13, 0, WED));
    await expectAppError(
      asMarko.mutation(api.rentals.reportProblem, {
        rentalId: reservedId,
        description,
        photoId,
      }),
      { code: "CONFLICT", reason: "outside_pickup_window" },
    );

    const cancelledId = await insertRental({
      userId: markoId,
      equipmentId: sonyId,
      state: "cancelled",
      cancelReason: "user",
      reservedStart: at(10, 0, WED),
      reservedEnd: at(13, 0, WED),
      pricePerHour: 450,
    });
    const expiredId = await insertRental({
      userId: markoId,
      equipmentId: sonyId,
      state: "expired",
      reservedStart: at(10, 0, WED),
      reservedEnd: at(13, 0, WED),
      pricePerHour: 450,
    });
    for (const rentalId of [cancelledId, expiredId]) {
      await expectAppError(
        asMarko.mutation(api.rentals.reportProblem, { rentalId, description, photoId }),
        {
          code: "CONFLICT",
          reason: "not_reportable",
          message: "Za ovu stavku nije moguće prijaviti problem.",
        },
      );
    }

    await expectAppError(
      asIvana.mutation(api.rentals.reportProblem, {
        rentalId: reservedId,
        description,
        photoId,
      }),
      { code: "NOT_FOUND", message: "Iznajmljivanje nije pronađeno." },
    );

    // An open-window reservation on a different unit for the valid-upload check.
    const canonReservedId = await insertRental({
      userId: markoId,
      equipmentId: canonId,
      state: "reserved",
      reservedStart: at(14, 0, WED),
      reservedEnd: at(17, 0, WED),
      pricePerHour: 450,
    });
    const bad = await storeBlob("text/plain");
    expect(
      await asMarko.mutation(api.rentals.reportProblem, {
        rentalId: canonReservedId,
        description,
        photoId: bad,
      }),
    ).toEqual({
      status: "invalid_upload",
      message: "Fotografija mora biti JPG ili PNG, najviše 5 MB.",
    });
    expect(await t.run((ctx) => ctx.db.system.get("_storage", bad))).toBeNull();
    expect(await t.run((ctx) => ctx.db.query("problemReports").take(10))).toEqual([]);
  });

  test("files from completed and closed rentals with matching source and no previousRentalId", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at(11, 0));
    const { t, asMarko, markoId, sonyId, canonId, insertRental, storeBlob } =
      await setupFixture();

    const completedId = await insertRental({
      userId: markoId,
      equipmentId: sonyId,
      state: "completed",
      reservedStart: at(8, 0, TUE),
      reservedEnd: at(10, 0, TUE),
      actualStart: at(8, 0, TUE),
      actualEnd: at(9, 50, TUE),
      pricePerHour: 450,
      amount: 900,
      paymentStatus: "paid",
    });
    const closedId = await insertRental({
      userId: markoId,
      equipmentId: canonId,
      state: "closed",
      reservedStart: at(8, 0, MON),
      reservedEnd: at(10, 0, MON),
      actualStart: at(8, 0, MON),
      actualEnd: at(11, 0, MON),
      pricePerHour: 420,
      amount: 900,
      paymentStatus: "paid",
      closeNote: "Oprema nije vraćena.",
    });

    const cases = [
      { rentalId: completedId, equipmentId: sonyId, source: "completed" as const },
      { rentalId: closedId, equipmentId: canonId, source: "closed" as const },
    ];
    for (const item of cases) {
      await asMarko.mutation(api.rentals.reportProblem, {
        rentalId: item.rentalId,
        description: "Fokus prsten se blokira između 50 i 70 mm.",
        photoId: await storeBlob(),
      });
      const [report] = await t.run((ctx) =>
        ctx.db
          .query("problemReports")
          .withIndex("by_rental", (q) => q.eq("rentalId", item.rentalId))
          .take(5),
      );
      expect(report).toMatchObject({ source: item.source, status: "new" });
      expect(report.previousRentalId).toBeUndefined();
      expect((await t.run((ctx) => ctx.db.get("equipment", item.equipmentId)))?.status).toBe(
        "available",
      );
    }
  });
});

describe("pickupPoints.get", () => {
  test("returns the place to an admin only, or null when none exists", async () => {
    const { t, asAdmin, asMarko } = await setupFixture();
    expect(await asAdmin.query(api.pickupPoints.get, {})).toMatchObject({
      name: "Mesto za preuzimanje i vraćanje — ETF Lab 1",
      qrCode: PLACE_QR,
    });
    await expectAppError(asMarko.query(api.pickupPoints.get, {}), { code: "FORBIDDEN" });
    await expectAppError(t.query(api.pickupPoints.get, {}), { code: "UNAUTHENTICATED" });
    await t.run(async (ctx) => {
      for (const point of await ctx.db.query("pickupPoints").take(10)) {
        await ctx.db.delete("pickupPoints", point._id);
      }
    });
    expect(await asAdmin.query(api.pickupPoints.get, {})).toBeNull();
  });
});

describe("predecessor notices", () => {
  async function overdueSony(fx: Awaited<ReturnType<typeof setupFixture>>) {
    return fx.insertRental({ userId: fx.ivanaId, equipmentId: fx.sonyId, state: "active", reservedStart: at(8), reservedEnd: at(10), actualStart: at(8), pricePerHour: 450, overdueSince: at(10) });
  }
  const ofType = <T extends { type: string }>(rows: T[], type: string) =>
    rows.filter((n) => n.type === type);

  test("a new reservation on an overdue unit is warned at once", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at(14));
    const fx = await setupFixture();
    await overdueSony(fx);
    const result = await fx.asMarko.mutation(api.reservations.create, {
      equipmentId: fx.sonyId, dayStartMs: belgradeDayStart(at(0, 0, TUE)), startHour: 9, endHour: 11,
    });
    if (result.status !== "ok") throw new Error(result.status);
    const warned = ofType(await fx.notificationsOf(fx.markoId), "predecessor_late");
    expect(warned).toHaveLength(1);
    expect(warned[0]).toMatchObject({
      rentalId: result.rentalId,
      title: "Oprema kasni sa vraćanjem",
      body: "Sony Alpha A7 IV · Uto, 8. 12. 09:00–11:00: prethodni korisnik još nije vratio opremu. Možeš da zameniš primerak ili otkažeš rezervaciju.",
    });
    // The fake clock advances 1 ms before the mutation reads Date.now().
    const stamp = (await fx.getRental(result.rentalId)).lateWarnedAt;
    expect(stamp).toBeGreaterThanOrEqual(at(14));
    expect(stamp).toBeLessThan(at(14, 1));
  });

  test("swapping clears both stamps and the new unit does not inherit the warning", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at(14));
    const fx = await setupFixture();
    await overdueSony(fx);
    const id = await fx.insertRental({ userId: fx.markoId, equipmentId: fx.sonyId, state: "reserved", reservedStart: at(9, 0, TUE), reservedEnd: at(11, 0, TUE), pricePerHour: 450, lateWarnedAt: at(10), predecessorReturnedNotifiedAt: at(11) });
    expect(await fx.asMarko.mutation(api.reservations.swapEquipment, { rentalId: id, targetEquipmentId: fx.canonId })).toMatchObject({ status: "ok" });
    const row = await fx.getRental(id);
    expect(row.equipmentId).toBe(fx.canonId);
    expect(row.lateWarnedAt).toBeUndefined();
    expect(row.predecessorReturnedNotifiedAt).toBeUndefined();
    const marko = await fx.notificationsOf(fx.markoId);
    expect(ofType(marko, "predecessor_late")).toHaveLength(0);
    expect(ofType(marko, "predecessor_returned")).toHaveLength(0);
  });

  test("a return after an overdue sends one merged notice, one plain notice, and nothing to the unwarned", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at(7));
    const fx = await setupFixture();
    const ivanaRental = await overdueSony(fx);
    const open = await fx.insertRental({ userId: fx.markoId, equipmentId: fx.sonyId, state: "reserved", reservedStart: at(11), reservedEnd: at(13), pricePerHour: 450, lateWarnedAt: at(10) });
    const later = await fx.insertRental({ userId: fx.markoId, equipmentId: fx.sonyId, state: "reserved", reservedStart: at(15), reservedEnd: at(17), pricePerHour: 450, lateWarnedAt: at(10) });
    await fx.insertRental({ userId: fx.markoId, equipmentId: fx.sonyId, state: "reserved", reservedStart: at(9, 0, TUE), reservedEnd: at(11, 0, TUE), pricePerHour: 450 });
    const photoId = await fx.storeBlob();
    vi.setSystemTime(at(11, 30));
    expect(await fx.asIvana.mutation(api.rentals.completeReturn, { rentalId: ivanaRental, qrPayload: PLACE_QR, photoIds: [photoId] })).toMatchObject({ status: "ok" });

    const marko = await fx.notificationsOf(fx.markoId);
    expect(ofType(marko, "pickup_available")).toHaveLength(0);
    const returned = ofType(marko, "predecessor_returned");
    expect(returned.map((n) => [n.rentalId, n.body])).toEqual([
      [open, "Sony Alpha A7 IV je ponovo na mestu za preuzimanje. Tvoja rezervacija danas 11:00–13:00 važi. Preuzimanje je moguće."],
      [later, "Sony Alpha A7 IV je ponovo na mestu za preuzimanje. Tvoja rezervacija danas 15:00–17:00 važi."],
    ]);
    expect(await fx.getRental(open)).toMatchObject({ predecessorReturnedNotifiedAt: at(11, 30), pickupNotifiedAt: at(11, 30) });
    expect(marko).toHaveLength(2);
  });
});
