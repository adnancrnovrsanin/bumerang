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
import { formatReferenceNumber, isValidModel97Reference } from "./lib/reference";
import { addCalendarDays, belgradeDayStart, belgradeHourStart, slotToMs } from "./lib/time";
import schema from "./schema";
import { runTick } from "./timeEngine";

const modules = import.meta.glob("./**/*.ts");

const MON = { year: 2026, month: 12, day: 7 };
const TUE = { year: 2026, month: 12, day: 8 };
const SAT = { year: 2026, month: 12, day: 12 };

let syntheticRentalSeq = 9000;

async function expectAppCode(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toMatchObject({ data: { code } });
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

  await t.mutation(api.users.register, {
    firstName: "Jelena",
    lastName: "Jovanović",
    phone: "+381641112203",
    email: "jelena.jovanovic@etf.bg.ac.rs",
    username: "jelena_j",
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
  const jelenaSignIn = await t.mutation(api.auth.signInWithUsernamePassword, {
    username: "jelena_j",
    password: "lozinka123",
  });

  if (
    adminSignIn.status !== "complete" ||
    markoSignIn.status !== "complete" ||
    ivanaSignIn.status !== "complete" ||
    jelenaSignIn.status !== "complete"
  ) {
    throw new Error("sign-in failed");
  }

  const asAdmin = t.withIdentity(sessionIdentity(adminSignIn.tokens));
  const asMarko = t.withIdentity(sessionIdentity(markoSignIn.tokens));
  const asIvana = t.withIdentity(sessionIdentity(ivanaSignIn.tokens));
  const asJelena = t.withIdentity(sessionIdentity(jelenaSignIn.tokens));

  const [markoViewer, ivanaViewer, jelenaViewer] = await Promise.all([
    asMarko.query(api.users.viewer, {}),
    asIvana.query(api.users.viewer, {}),
    asJelena.query(api.users.viewer, {}),
  ]);
  if (markoViewer === null || ivanaViewer === null || jelenaViewer === null) {
    throw new Error("viewer lookup failed");
  }

  const today = belgradeDayStart(slotToMs(MON, 0));

  async function storePhoto() {
    return await t.run(async (ctx) =>
      ctx.storage.store(new Blob([new Uint8Array(64)], { type: "image/png" })),
    );
  }

  const photoIds = await Promise.all(Array.from({ length: 8 }, () => storePhoto()));

  const ids = await t.run(async (ctx) => {
    await ctx.db.insert("pickupPoints", {
      name: "Mesto za preuzimanje i vraćanje — ETF Lab 1",
      qrCode: "bumerang:place:etf-lab-1",
    });

    const insertEquipment = (
      index: number,
      data: {
        name: string;
        type: EquipmentType;
        description: string;
        pricePerHour: number;
        status: "available" | "maintenance" | "excluded";
      },
    ) =>
      ctx.db.insert("equipment", {
        ...data,
        inspectionPeriodDays: 60,
        photoId: photoIds[index],
        qrCode: `bumerang:eq:res00000000000${index + 1}`,
        lastInspectionAt: today - 86_400_000,
        inspectionDueAt: addCalendarDays(today, 59),
      });

    const sonyId = await insertEquipment(0, {
      name: "Sony Alpha A7 IV",
      type: "camera",
      description: "Full-frame fotoaparat sa objektivom.",
      pricePerHour: 450,
      status: "available",
    });

    const canonId = await insertEquipment(1, {
      name: "Canon EOS R6 Mark II",
      type: "camera",
      description: "Kamera za video produkciju.",
      pricePerHour: 420,
      status: "available",
    });

    const maintId = await insertEquipment(2, {
      name: "Shure SM7B",
      type: "microphone",
      description: "Dinamički mikrofon na održavanju.",
      pricePerHour: 150,
      status: "maintenance",
    });

    const rodeId = await insertEquipment(3, {
      name: "Rode Wireless Pro",
      type: "microphone",
      description: "Dvokanalni bežični komplet mikrofona.",
      pricePerHour: 180,
      status: "available",
    });

    const shureId = await insertEquipment(4, {
      name: "Shure MV7",
      type: "microphone",
      description: "Hibridni USB/XLR dinamički mikrofon.",
      pricePerHour: 240,
      status: "available",
    });

    const zoomId = await insertEquipment(5, {
      name: "Zoom H1n",
      type: "microphone",
      description: "Kompaktni prenosivi stereo snimač zvuka.",
      pricePerHour: 120,
      status: "available",
    });

    const busyMicId = await insertEquipment(6, {
      name: "Audio-Technica AT2020",
      type: "microphone",
      description: "Kondenzatorski studijski mikrofon.",
      pricePerHour: 200,
      status: "available",
    });

    const overdueMicId = await insertEquipment(7, {
      name: "Sennheiser MKE 600",
      type: "microphone",
      description: "Usmereni mikrofon za snimanje.",
      pricePerHour: 200,
      status: "available",
    });

    return {
      sonyId,
      canonId,
      maintId,
      rodeId,
      shureId,
      zoomId,
      busyMicId,
      overdueMicId,
    };
  });

  return {
    t,
    asAdmin,
    asMarko,
    asIvana,
    asJelena,
    markoId: markoViewer.id,
    ivanaId: ivanaViewer.id,
    jelenaId: jelenaViewer.id,
    ...ids,
  };
}

type TestInstance = Awaited<ReturnType<typeof setupFixture>>["t"];

async function insertRental(
  t: TestInstance,
  data: {
    userId: Id<"users">;
    equipmentId: Id<"equipment">;
    state: RentalState;
    reservedStart: number;
    reservedEnd: number;
    pricePerHour: number;
    actualStart?: number;
    actualEnd?: number;
    amount?: number;
    overdueSince?: number;
    paymentStatus?: "unpaid" | "paid";
    paymentMethod?: "card" | "invoice" | "none";
    paidAt?: number;
    cancelReason?: "user" | "equipment_withdrawn" | "not_returned";
    returnPhotoIds?: Id<"_storage">[];
    closeNote?: string;
    closedBy?: Id<"users">;
  },
) {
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

afterEach(() => {
  vi.useRealTimers();
});

describe("reservations auth and privacy isolation", () => {
  test("rejects unauthenticated with UNAUTHENTICATED, admin with FORBIDDEN, and hides other users' rentals as not_found", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(slotToMs(MON, 10, 15));
    const { t, asAdmin, asMarko, asIvana, sonyId } = await setupFixture();
    const today = belgradeDayStart(slotToMs(MON, 0));
    const hour10 = belgradeHourStart(slotToMs(MON, 10, 15));
    const tue = belgradeDayStart(slotToMs(TUE, 0));

    // Unauthenticated & admin rejected on every public function
    await expectAppCode(
      t.query(api.reservations.getBookingContext, {
        equipmentId: sonyId,
        dayStartMs: tue,
        todayStartMs: today,
        currentHourStartMs: hour10,
      }),
      "UNAUTHENTICATED",
    );
    await expectAppCode(
      t.mutation(api.reservations.create, {
        equipmentId: sonyId,
        dayStartMs: tue,
        startHour: 10,
        endHour: 12,
      }),
      "UNAUTHENTICATED",
    );
    await expectAppCode(
      t.query(api.reservations.listUpcoming, {
        todayStartMs: today,
        currentHourStartMs: hour10,
      }),
      "UNAUTHENTICATED",
    );
    await expectAppCode(
      t.query(api.reservations.getDetail, {
        rentalId: "bad",
        todayStartMs: today,
        currentHourStartMs: hour10,
      }),
      "UNAUTHENTICATED",
    );
    await expectAppCode(
      t.mutation(api.reservations.cancel, { rentalId: "bad" }),
      "UNAUTHENTICATED",
    );
    await expectAppCode(
      t.query(api.reservations.listSwapCandidates, {
        rentalId: "bad",
        todayStartMs: today,
        currentHourStartMs: hour10,
      }),
      "UNAUTHENTICATED",
    );
    await expectAppCode(
      t.mutation(api.reservations.swapEquipment, {
        rentalId: "bad",
        targetEquipmentId: sonyId,
      }),
      "UNAUTHENTICATED",
    );

    await expectAppCode(
      asAdmin.query(api.reservations.getBookingContext, {
        equipmentId: sonyId,
        dayStartMs: tue,
        todayStartMs: today,
        currentHourStartMs: hour10,
      }),
      "FORBIDDEN",
    );
    await expectAppCode(
      asAdmin.mutation(api.reservations.create, {
        equipmentId: sonyId,
        dayStartMs: tue,
        startHour: 10,
        endHour: 12,
      }),
      "FORBIDDEN",
    );
    await expectAppCode(
      asAdmin.query(api.reservations.listUpcoming, {
        todayStartMs: today,
        currentHourStartMs: hour10,
      }),
      "FORBIDDEN",
    );
    await expectAppCode(
      asAdmin.query(api.reservations.getDetail, {
        rentalId: "bad",
        todayStartMs: today,
        currentHourStartMs: hour10,
      }),
      "FORBIDDEN",
    );
    await expectAppCode(
      asAdmin.mutation(api.reservations.cancel, { rentalId: "bad" }),
      "FORBIDDEN",
    );
    await expectAppCode(
      asAdmin.query(api.reservations.listSwapCandidates, {
        rentalId: "bad",
        todayStartMs: today,
        currentHourStartMs: hour10,
      }),
      "FORBIDDEN",
    );
    await expectAppCode(
      asAdmin.mutation(api.reservations.swapEquipment, {
        rentalId: "bad",
        targetEquipmentId: sonyId,
      }),
      "FORBIDDEN",
    );

    const created = await asMarko.mutation(api.reservations.create, {
      equipmentId: sonyId,
      dayStartMs: tue,
      startHour: 10,
      endHour: 12,
    });
    if (created.status !== "ok") throw new Error("expected ok");

    expect(
      await asIvana.query(api.reservations.getDetail, {
        rentalId: created.rentalId,
        todayStartMs: today,
        currentHourStartMs: hour10,
      }),
    ).toEqual({ status: "not_found" });
    expect(
      await asIvana.query(api.reservations.listSwapCandidates, {
        rentalId: created.rentalId,
        todayStartMs: today,
        currentHourStartMs: hour10,
      }),
    ).toEqual({ status: "not_found" });
    expect(
      await asIvana.mutation(api.reservations.cancel, { rentalId: created.rentalId }),
    ).toEqual({
      status: "error",
      reason: "not_found",
      message: "Rezervacija nije pronađena.",
    });
    expect(
      await asIvana.mutation(api.reservations.swapEquipment, {
        rentalId: created.rentalId,
        targetEquipmentId: sonyId,
      }),
    ).toEqual({
      status: "error",
      reason: "not_found",
      message: "Rezervacija nije pronađena.",
    });
  });
});

describe("reservations.getBookingContext and reservations.create", () => {
  test("creates reservation, locks pricePerHour after price edit, assigns sequential Model 97 references, allows same-term booking of different equipment, and writes no notifications", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(slotToMs(MON, 10, 15));
    const { t, asMarko, sonyId, canonId } = await setupFixture();
    const today = belgradeDayStart(slotToMs(MON, 0));
    const hour10 = belgradeHourStart(slotToMs(MON, 10, 15));
    const tue = belgradeDayStart(slotToMs(TUE, 0));

    const ctx = await asMarko.query(api.reservations.getBookingContext, {
      equipmentId: sonyId,
      dayStartMs: tue,
      todayStartMs: today,
      currentHourStartMs: hour10,
    });
    expect(ctx).toMatchObject({ status: "ok", isWorkingDay: true, eligibilityBlock: null });

    const first = await asMarko.mutation(api.reservations.create, {
      equipmentId: sonyId,
      dayStartMs: tue,
      startHour: 10,
      endHour: 13,
    });
    expect(first.status).toBe("ok");
    if (first.status !== "ok") throw new Error("expected ok");
    expect(isValidModel97Reference(first.referenceNumber)).toBe(true);

    // Raise equipment price after booking; reservation keeps locked 450 din/h
    await t.run(async (dbCtx) => dbCtx.db.patch("equipment", sonyId, { pricePerHour: 600 }));
    const detail = await asMarko.query(api.reservations.getDetail, {
      rentalId: first.rentalId,
      todayStartMs: today,
      currentHourStartMs: hour10,
    });
    expect(detail).toMatchObject({
      status: "ok",
      reservation: {
        pricePerHour: 450,
        durationHours: 3,
        estimatedAmount: 1350,
        referenceNumber: first.referenceNumber,
      },
    });

    // Same user books different equipment in identical term
    const second = await asMarko.mutation(api.reservations.create, {
      equipmentId: canonId,
      dayStartMs: tue,
      startHour: 10,
      endHour: 13,
    });
    expect(second.status).toBe("ok");
    if (second.status !== "ok") throw new Error("expected ok");
    expect(second.referenceNumber).not.toBe(first.referenceNumber);
    expect(await t.run(async (dbCtx) => dbCtx.db.query("notifications").collect())).toHaveLength(0);
  });

  test("rejects overlapping terms with exact conflictRange for other and self, and frees remainder after early return", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(slotToMs(MON, 10, 15));
    const { t, asMarko, asIvana, markoId, sonyId, canonId } = await setupFixture();
    const tue = belgradeDayStart(slotToMs(TUE, 0));

    expect(
      (
        await asMarko.mutation(api.reservations.create, {
          equipmentId: sonyId,
          dayStartMs: tue,
          startHour: 10,
          endHour: 13,
        })
      ).status,
    ).toBe("ok");
    expect(
      await asIvana.mutation(api.reservations.create, {
        equipmentId: sonyId,
        dayStartMs: tue,
        startHour: 12,
        endHour: 14,
      }),
    ).toEqual({
      status: "error",
      reason: "slot_conflict",
      conflictRange: "12–13",
      message:
        "Termin više nije slobodan. Drugi korisnik je upravo rezervisao 12–13. Izaberi drugi termin.",
    });
    expect(
      await asMarko.mutation(api.reservations.create, {
        equipmentId: sonyId,
        dayStartMs: tue,
        startHour: 11,
        endHour: 14,
      }),
    ).toEqual({
      status: "error",
      reason: "slot_conflict",
      conflictRange: "11–13",
      message: "Već imaš rezervaciju ove opreme u terminu 11–13.",
    });

    // Early return at 09:00 frees [09:00, 12:00)
    await insertRental(t, {
      userId: markoId,
      equipmentId: canonId,
      state: "completed",
      reservedStart: slotToMs(TUE, 8, 0),
      reservedEnd: slotToMs(TUE, 12, 0),
      actualStart: slotToMs(TUE, 8, 0),
      actualEnd: slotToMs(TUE, 9, 0),
      pricePerHour: 420,
      amount: 420,
      paymentStatus: "paid",
    });
    expect(
      (
        await asIvana.mutation(api.reservations.create, {
          equipmentId: canonId,
          dayStartMs: tue,
          startHour: 9,
          endHour: 11,
        })
      ).status,
    ).toBe("ok");
  });

  test("enforces 5-upcoming limit excluding expired rows, active overdue block, 7-day unpaid block, term bounds, and withdrawn equipment", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(slotToMs(MON, 10, 15));
    const {
      t,
      asMarko,
      asIvana,
      asJelena,
      markoId,
      ivanaId,
      jelenaId,
      sonyId,
      canonId,
      maintId,
    } = await setupFixture();
    const today = belgradeDayStart(slotToMs(MON, 0));
    const hour10 = belgradeHourStart(slotToMs(MON, 10, 15));
    const tue = belgradeDayStart(slotToMs(TUE, 0));

    // 4 upcoming + 1 expired reserved row -> 5th succeeds, 6th hits limit_reached
    for (let h = 8; h < 12; h++) {
      await insertRental(t, {
        userId: markoId,
        equipmentId: canonId,
        state: "reserved",
        reservedStart: slotToMs(TUE, h, 0),
        reservedEnd: slotToMs(TUE, h + 1, 0),
        pricePerHour: 420,
      });
    }
    await insertRental(t, {
      userId: markoId,
      equipmentId: canonId,
      state: "reserved",
      reservedStart: slotToMs(MON, 8, 0),
      reservedEnd: slotToMs(MON, 10, 0),
      pricePerHour: 420,
    });
    expect(
      (
        await asMarko.mutation(api.reservations.create, {
          equipmentId: sonyId,
          dayStartMs: tue,
          startHour: 14,
          endHour: 15,
        })
      ).status,
    ).toBe("ok");
    expect(
      await asMarko.mutation(api.reservations.create, {
        equipmentId: sonyId,
        dayStartMs: tue,
        startHour: 15,
        endHour: 16,
      }),
    ).toMatchObject({ status: "error", reason: "limit_reached" });

    // Overdue active rental blocks Ivana
    await insertRental(t, {
      userId: ivanaId,
      equipmentId: sonyId,
      state: "active",
      reservedStart: slotToMs(MON, 8, 0),
      reservedEnd: slotToMs(MON, 10, 0),
      actualStart: slotToMs(MON, 8, 0),
      overdueSince: slotToMs(MON, 10, 0),
      pricePerHour: 450,
    });
    expect(
      await asIvana.query(api.reservations.getBookingContext, {
        equipmentId: canonId,
        dayStartMs: tue,
        todayStartMs: today,
        currentHourStartMs: hour10,
      }),
    ).toMatchObject({ status: "ok", eligibilityBlock: { reason: "user_overdue" } });
    expect(
      await asIvana.mutation(api.reservations.create, {
        equipmentId: canonId,
        dayStartMs: tue,
        startHour: 14,
        endHour: 15,
      }),
    ).toMatchObject({ status: "error", reason: "user_overdue" });

    // 8-day-old unpaid rental blocks Jelena
    const oldEnd = slotToMs({ year: 2026, month: 11, day: 29 }, 12, 0);
    await insertRental(t, {
      userId: jelenaId,
      equipmentId: canonId,
      state: "completed",
      reservedStart: slotToMs({ year: 2026, month: 11, day: 29 }, 10, 0),
      reservedEnd: oldEnd,
      actualStart: slotToMs({ year: 2026, month: 11, day: 29 }, 10, 0),
      actualEnd: oldEnd,
      amount: 240,
      paymentStatus: "unpaid",
      pricePerHour: 120,
    });
    expect(
      await asJelena.mutation(api.reservations.create, {
        equipmentId: sonyId,
        dayStartMs: tue,
        startHour: 16,
        endHour: 17,
      }),
    ).toMatchObject({ status: "error", reason: "user_unpaid_blocked" });

    // Weekend, >30d, past hour, and maintenance equipment rejected
    expect(
      await asMarko.mutation(api.reservations.create, {
        equipmentId: sonyId,
        dayStartMs: belgradeDayStart(slotToMs(SAT, 0)),
        startHour: 10,
        endHour: 12,
      }),
    ).toMatchObject({ status: "error", reason: "invalid_term" });
    expect(
      await asMarko.mutation(api.reservations.create, {
        equipmentId: sonyId,
        dayStartMs: addCalendarDays(today, 31),
        startHour: 10,
        endHour: 12,
      }),
    ).toMatchObject({ status: "error", reason: "invalid_term" });
    expect(
      await asMarko.mutation(api.reservations.create, {
        equipmentId: sonyId,
        dayStartMs: today,
        startHour: 10,
        endHour: 12,
      }),
    ).toMatchObject({ status: "error", reason: "invalid_term" });
    expect(
      await asMarko.mutation(api.reservations.create, {
        equipmentId: maintId,
        dayStartMs: tue,
        startHour: 10,
        endHour: 12,
      }),
    ).toEqual({
      status: "error",
      reason: "equipment_unavailable",
      message: "Oprema je u međuvremenu povučena iz upotrebe.",
    });
  });

  test("getBookingContext preserves privacy and returns not_found, unavailable, invalid_day, and overdue warning without leaking identity", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(slotToMs(MON, 10, 15));
    const { t, asMarko, asIvana, ivanaId, sonyId, maintId } = await setupFixture();
    const today = belgradeDayStart(slotToMs(MON, 0));
    const hour10 = belgradeHourStart(slotToMs(MON, 10, 15));
    const tue = belgradeDayStart(slotToMs(TUE, 0));

    expect(
      await asMarko.query(api.reservations.getBookingContext, {
        equipmentId: "bad-id",
        dayStartMs: tue,
        todayStartMs: today,
        currentHourStartMs: hour10,
      }),
    ).toEqual({ status: "not_found" });

    expect(
      await asMarko.query(api.reservations.getBookingContext, {
        equipmentId: maintId,
        dayStartMs: tue,
        todayStartMs: today,
        currentHourStartMs: hour10,
      }),
    ).toEqual({ status: "unavailable", name: "Shure SM7B", type: "microphone" });

    expect(
      await asMarko.query(api.reservations.getBookingContext, {
        equipmentId: sonyId,
        dayStartMs: addCalendarDays(today, 31),
        todayStartMs: today,
        currentHourStartMs: hour10,
      }),
    ).toEqual({ status: "invalid_day" });

    await insertRental(t, {
      userId: ivanaId,
      equipmentId: sonyId,
      state: "active",
      reservedStart: slotToMs(MON, 8, 0),
      reservedEnd: slotToMs(MON, 10, 0),
      actualStart: slotToMs(MON, 8, 0),
      overdueSince: slotToMs(MON, 10, 0),
      pricePerHour: 450,
    });

    const ctx = await asMarko.query(api.reservations.getBookingContext, {
      equipmentId: sonyId,
      dayStartMs: tue,
      todayStartMs: today,
      currentHourStartMs: hour10,
    });
    expect(ctx).toMatchObject({ status: "ok", isOverdueWithOtherUser: true });
    const serialized = JSON.stringify(ctx);
    expect(serialized).not.toContain("Ivana");
    expect(serialized).not.toContain("ivana_i");
    expect(serialized).not.toContain(ivanaId);

    // Self-owned overdue active rental sets isOverdueWithOtherUser to false, while blocking eligibility
    const selfCtx = await asIvana.query(api.reservations.getBookingContext, {
      equipmentId: sonyId,
      dayStartMs: tue,
      todayStartMs: today,
      currentHourStartMs: hour10,
    });
    expect(selfCtx).toMatchObject({
      status: "ok",
      isOverdueWithOtherUser: false,
      eligibilityBlock: { reason: "user_overdue" },
    });
  });
});

describe("reservations.listUpcoming, getDetail, and cancel", () => {
  test("sorts chronologically, clamps pickup window to 08:00, excludes self-owned overdue from isPredecessorLate, reports expired in getDetail, and frees slot on cancel", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(slotToMs(MON, 10, 15));
    const { t, asMarko, asJelena, markoId, ivanaId, sonyId, rodeId } = await setupFixture();
    const today = belgradeDayStart(slotToMs(MON, 0));
    const hour10 = belgradeHourStart(slotToMs(MON, 10, 15));
    const tue = belgradeDayStart(slotToMs(TUE, 0));

    const rLate = await asMarko.mutation(api.reservations.create, {
      equipmentId: sonyId,
      dayStartMs: tue,
      startHour: 14,
      endHour: 16,
    });
    const rEarly = await asMarko.mutation(api.reservations.create, {
      equipmentId: rodeId,
      dayStartMs: tue,
      startHour: 8,
      endHour: 10,
    });
    if (rLate.status !== "ok" || rEarly.status !== "ok") throw new Error("expected ok");

    // Review focus #3: self-owned overdue active rental on Rode must keep isPredecessorLate: false
    const selfOverdueId = await insertRental(t, {
      userId: markoId,
      equipmentId: rodeId,
      state: "active",
      reservedStart: slotToMs(MON, 8, 0),
      reservedEnd: slotToMs(MON, 10, 0),
      actualStart: slotToMs(MON, 8, 0),
      overdueSince: slotToMs(MON, 10, 0),
      pricePerHour: 180,
    });
    const selfList = await asMarko.query(api.reservations.listUpcoming, {
      todayStartMs: today,
      currentHourStartMs: hour10,
    });
    expect(selfList.upcomingCount).toBe(2);
    expect(selfList.maxUpcoming).toBe(5);
    expect(selfList.items.map((i) => i.rentalId)).toEqual([rEarly.rentalId, rLate.rentalId]);
    expect(selfList.items[0]).toMatchObject({
      pickupWindowStartMs: slotToMs(TUE, 8, 0),
      isPredecessorLate: false,
    });
    expect(selfList.items[1]).toMatchObject({
      pickupWindowStartMs: slotToMs(TUE, 13, 0),
      isPredecessorLate: false,
    });

    // Switch overdue active rental to Ivana -> now isPredecessorLate is true
    await t.run(async (dbCtx) => dbCtx.db.patch("rentals", selfOverdueId, { userId: ivanaId }));
    const detail = await asMarko.query(api.reservations.getDetail, {
      rentalId: rEarly.rentalId,
      todayStartMs: today,
      currentHourStartMs: hour10,
    });
    expect(detail).toMatchObject({
      status: "ok",
      reservation: {
        isPredecessorLate: true,
        pickupPointName: "Mesto za preuzimanje i vraćanje — ETF Lab 1",
      },
    });
    const detailJson = JSON.stringify(detail);
    expect(detailJson).not.toContain("Ivana");
    expect(detailJson).not.toContain("ivana_i");
    expect(detailJson).not.toContain(ivanaId);

    // Expired view when currentHourStartMs >= reservedEnd
    expect(
      await asMarko.query(api.reservations.getDetail, {
        rentalId: rEarly.rentalId,
        todayStartMs: tue,
        currentHourStartMs: slotToMs(TUE, 10, 0),
      }),
    ).toEqual({ status: "not_upcoming", effectiveState: "expired" });

    // Active state reports effectiveState: "active"
    const activeId = await insertRental(t, {
      userId: markoId,
      equipmentId: sonyId,
      state: "active",
      reservedStart: slotToMs(MON, 8, 0),
      reservedEnd: slotToMs(MON, 12, 0),
      actualStart: slotToMs(MON, 8, 0),
      pricePerHour: 450,
    });
    expect(
      await asMarko.query(api.reservations.getDetail, {
        rentalId: activeId,
        todayStartMs: today,
        currentHourStartMs: hour10,
      }),
    ).toEqual({ status: "not_upcoming", effectiveState: "active" });

    // Cancel frees slot immediately and records cancelReason: "user"
    expect(
      await asMarko.mutation(api.reservations.cancel, { rentalId: rLate.rentalId }),
    ).toEqual({ status: "ok" });
    const cancelledRow = await t.run(async (dbCtx) => dbCtx.db.get("rentals", rLate.rentalId));
    expect(cancelledRow).toMatchObject({ state: "cancelled", cancelReason: "user" });
    expect(
      await asMarko.query(api.reservations.getDetail, {
        rentalId: rLate.rentalId,
        todayStartMs: today,
        currentHourStartMs: hour10,
      }),
    ).toEqual({ status: "not_upcoming", effectiveState: "cancelled" });
    expect(
      await asMarko.mutation(api.reservations.cancel, { rentalId: rLate.rentalId }),
    ).toEqual({
      status: "error",
      reason: "not_upcoming",
      message: "Ovu rezervaciju više nije moguće otkazati.",
    });
    expect(
      (
        await asJelena.mutation(api.reservations.create, {
          equipmentId: sonyId,
          dayStartMs: tue,
          startHour: 14,
          endHour: 16,
        })
      ).status,
    ).toBe("ok");

    // Expired reservation cannot be cancelled even if DB state is still "reserved"
    vi.setSystemTime(slotToMs(TUE, 10, 0));
    expect(
      await asMarko.mutation(api.reservations.cancel, { rentalId: rEarly.rentalId }),
    ).toEqual({
      status: "error",
      reason: "not_upcoming",
      message: "Ovu rezervaciju više nije moguće otkazati.",
    });
  });
});

describe("reservations.listSwapCandidates and swapEquipment", () => {
  test("lists sorted same-type candidates with deltas, enforces free-now during pickup window, swaps atomically under user booking blocks preserving referenceNumber, and rejects races or returned predecessor", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(slotToMs(MON, 10, 15));
    const {
      t,
      asMarko,
      asJelena,
      markoId,
      ivanaId,
      rodeId,
      shureId,
      zoomId,
      busyMicId,
      overdueMicId,
      sonyId,
      canonId,
      maintId,
    } = await setupFixture();
    const today = belgradeDayStart(slotToMs(MON, 0));
    const hour10 = belgradeHourStart(slotToMs(MON, 10, 15));
    const tue = belgradeDayStart(slotToMs(TUE, 0));

    // Ivana is overdue on Rode; Marko has upcoming Tue 09:00-11:00 on Rode (180/h)
    const rodeOverdueId = await insertRental(t, {
      userId: ivanaId,
      equipmentId: rodeId,
      state: "active",
      reservedStart: slotToMs(MON, 8, 0),
      reservedEnd: slotToMs(MON, 10, 0),
      actualStart: slotToMs(MON, 8, 0),
      overdueSince: slotToMs(MON, 10, 0),
      pricePerHour: 180,
    });
    const created = await asMarko.mutation(api.reservations.create, {
      equipmentId: rodeId,
      dayStartMs: tue,
      startHour: 9,
      endHour: 11,
    });
    if (created.status !== "ok") throw new Error("expected ok");

    // Review focus #3: if Marko owns the overdue active rental on Rode, swap is rejected with not_overdue
    await t.run(async (dbCtx) => dbCtx.db.patch("rentals", rodeOverdueId, { userId: markoId }));
    expect(
      await asMarko.query(api.reservations.listSwapCandidates, {
        rentalId: created.rentalId,
        todayStartMs: today,
        currentHourStartMs: hour10,
      }),
    ).toEqual({ status: "not_overdue" });
    expect(
      await asMarko.mutation(api.reservations.swapEquipment, {
        rentalId: created.rentalId,
        targetEquipmentId: shureId,
      }),
    ).toEqual({
      status: "error",
      reason: "not_overdue",
      message: "Oprema je u međuvremenu vraćena. Možeš da zadržiš postojeću rezervaciju.",
    });
    await t.run(async (dbCtx) => dbCtx.db.patch("rentals", rodeOverdueId, { userId: ivanaId }));

    // busyMic overlaps 09-11; overdueMic has an active overdue rental
    await insertRental(t, {
      userId: ivanaId,
      equipmentId: busyMicId,
      state: "reserved",
      reservedStart: slotToMs(TUE, 10, 0),
      reservedEnd: slotToMs(TUE, 12, 0),
      pricePerHour: 200,
    });
    await insertRental(t, {
      userId: ivanaId,
      equipmentId: overdueMicId,
      state: "active",
      reservedStart: slotToMs(MON, 8, 0),
      reservedEnd: slotToMs(MON, 10, 0),
      actualStart: slotToMs(MON, 8, 0),
      overdueSince: slotToMs(MON, 10, 0),
      pricePerHour: 200,
    });

    const list = await asMarko.query(api.reservations.listSwapCandidates, {
      rentalId: created.rentalId,
      todayStartMs: today,
      currentHourStartMs: hour10,
    });
    expect(list).toMatchObject({
      status: "ok",
      candidates: [
        {
          equipmentId: shureId,
          name: "Shure MV7",
          pricePerHour: 240,
          newEstimatedAmount: 480,
          priceDelta: 120,
        },
        {
          equipmentId: zoomId,
          name: "Zoom H1n",
          pricePerHour: 120,
          newEstimatedAmount: 240,
          priceDelta: -120,
        },
      ],
    });

    // Inside open pickup window (Tue 08:00), an active non-overdue rental on Zoom H1n excludes Zoom H1n
    const zoomActiveId = await insertRental(t, {
      userId: ivanaId,
      equipmentId: zoomId,
      state: "active",
      reservedStart: slotToMs(TUE, 8, 0),
      reservedEnd: slotToMs(TUE, 9, 0),
      actualStart: slotToMs(TUE, 8, 0),
      pricePerHour: 120,
    });
    const openWindowList = await asMarko.query(api.reservations.listSwapCandidates, {
      rentalId: created.rentalId,
      todayStartMs: tue,
      currentHourStartMs: slotToMs(TUE, 8, 0),
    });
    expect(openWindowList).toMatchObject({ status: "ok", candidates: [{ equipmentId: shureId }] });
    vi.setSystemTime(slotToMs(TUE, 8, 15));
    expect(
      await asMarko.mutation(api.reservations.swapEquipment, {
        rentalId: created.rentalId,
        targetEquipmentId: zoomId,
      }),
    ).toMatchObject({ status: "error", reason: "candidate_unavailable" });
    vi.setSystemTime(slotToMs(MON, 10, 15));
    await t.run(async (dbCtx) => dbCtx.db.delete("rentals", zoomActiveId));

    // Give Marko an active overdue rental on Sony AND an unpaid >7d rental -> swap STILL succeeds
    await insertRental(t, {
      userId: markoId,
      equipmentId: sonyId,
      state: "active",
      reservedStart: slotToMs(MON, 8, 0),
      reservedEnd: slotToMs(MON, 10, 0),
      actualStart: slotToMs(MON, 8, 0),
      overdueSince: slotToMs(MON, 10, 0),
      pricePerHour: 450,
    });
    const oldEnd = slotToMs({ year: 2026, month: 11, day: 25 }, 12, 0);
    await insertRental(t, {
      userId: markoId,
      equipmentId: sonyId,
      state: "completed",
      reservedStart: slotToMs({ year: 2026, month: 11, day: 25 }, 10, 0),
      reservedEnd: oldEnd,
      actualStart: slotToMs({ year: 2026, month: 11, day: 25 }, 10, 0),
      actualEnd: oldEnd,
      amount: 900,
      paymentStatus: "unpaid",
      pricePerHour: 450,
    });

    // Rejects wrong type, maintenance, or overdue candidate on swapEquipment
    expect(
      await asMarko.mutation(api.reservations.swapEquipment, {
        rentalId: created.rentalId,
        targetEquipmentId: sonyId,
      }),
    ).toMatchObject({ status: "error", reason: "candidate_unavailable" });
    expect(
      await asMarko.mutation(api.reservations.swapEquipment, {
        rentalId: created.rentalId,
        targetEquipmentId: maintId,
      }),
    ).toMatchObject({ status: "error", reason: "candidate_unavailable" });
    expect(
      await asMarko.mutation(api.reservations.swapEquipment, {
        rentalId: created.rentalId,
        targetEquipmentId: overdueMicId,
      }),
    ).toMatchObject({ status: "error", reason: "candidate_unavailable" });

    // Review focus #5: raced candidate booked by Jelena first returns candidate_unavailable
    const raceBook = await asJelena.mutation(api.reservations.create, {
      equipmentId: zoomId,
      dayStartMs: tue,
      startHour: 9,
      endHour: 10,
    });
    expect(raceBook.status).toBe("ok");
    expect(
      await asMarko.mutation(api.reservations.swapEquipment, {
        rentalId: created.rentalId,
        targetEquipmentId: zoomId,
      }),
    ).toEqual({
      status: "error",
      reason: "candidate_unavailable",
      message: "Izabrani primerak više nije slobodan. Izaberi drugi primerak.",
    });

    // Swap to Shure MV7 succeeds, locks 240/h (480 din), preserves referenceNumber, and frees Rode for Jelena
    expect(
      await asMarko.mutation(api.reservations.swapEquipment, {
        rentalId: created.rentalId,
        targetEquipmentId: shureId,
      }),
    ).toEqual({ status: "ok", newPricePerHour: 240, newEstimatedAmount: 480 });
    const swappedRow = await t.run(async (dbCtx) => dbCtx.db.get("rentals", created.rentalId));
    expect(swappedRow).toMatchObject({
      equipmentId: shureId,
      pricePerHour: 240,
      referenceNumber: created.referenceNumber,
    });
    expect(
      (
        await asJelena.mutation(api.reservations.create, {
          equipmentId: rodeId,
          dayStartMs: tue,
          startHour: 9,
          endHour: 11,
        })
      ).status,
    ).toBe("ok");

    // Predecessor returns Rode -> listSwapCandidates returns not_overdue and swap rejects not_overdue
    const secondRodeRes = await asMarko.mutation(api.reservations.create, {
      equipmentId: rodeId,
      dayStartMs: tue,
      startHour: 13,
      endHour: 15,
    });
    // Note: Marko is blocked from creating new reservations above; insert directly to test not_overdue path
    expect(secondRodeRes.status).toBe("error");
    const lateResId = await insertRental(t, {
      userId: markoId,
      equipmentId: rodeId,
      state: "reserved",
      reservedStart: slotToMs(TUE, 13, 0),
      reservedEnd: slotToMs(TUE, 15, 0),
      pricePerHour: 180,
    });
    await t.run(async (dbCtx) =>
      dbCtx.db.patch("rentals", rodeOverdueId, {
        state: "completed",
        actualEnd: slotToMs(MON, 10, 10),
        amount: 360,
        paymentStatus: "paid",
      }),
    );
    expect(
      await asMarko.query(api.reservations.listSwapCandidates, {
        rentalId: lateResId,
        todayStartMs: today,
        currentHourStartMs: hour10,
      }),
    ).toEqual({ status: "not_overdue" });
    expect(
      await asMarko.mutation(api.reservations.swapEquipment, {
        rentalId: lateResId,
        targetEquipmentId: shureId,
      }),
    ).toMatchObject({ status: "error", reason: "not_overdue" });

    // Empty swap candidates when no other unit of same type is free; and not_upcoming on cancelled swap
    const canonResId = await insertRental(t, {
      userId: markoId,
      equipmentId: canonId,
      state: "reserved",
      reservedStart: slotToMs(TUE, 13, 0),
      reservedEnd: slotToMs(TUE, 15, 0),
      pricePerHour: 420,
    });
    await insertRental(t, {
      userId: ivanaId,
      equipmentId: canonId,
      state: "active",
      reservedStart: slotToMs(MON, 8, 0),
      reservedEnd: slotToMs(MON, 10, 0),
      actualStart: slotToMs(MON, 8, 0),
      overdueSince: slotToMs(MON, 10, 0),
      pricePerHour: 420,
    });
    await t.run(async (dbCtx) => {
      await dbCtx.db.patch("equipment", sonyId, { status: "maintenance" });
    });
    expect(
      await asMarko.query(api.reservations.listSwapCandidates, {
        rentalId: canonResId,
        todayStartMs: today,
        currentHourStartMs: hour10,
      }),
    ).toMatchObject({ status: "ok", candidates: [] });
    expect(await asMarko.mutation(api.reservations.cancel, { rentalId: canonResId })).toEqual({
      status: "ok",
    });
    expect(
      await asMarko.mutation(api.reservations.swapEquipment, {
        rentalId: canonResId,
        targetEquipmentId: shureId,
      }),
    ).toEqual({
      status: "error",
      reason: "not_upcoming",
      message: "Ovu rezervaciju više nije moguće zameniti.",
    });
  });
});

async function readNotifications(t: TestInstance) {
  return await t.run((ctx) => ctx.db.query("notifications").collect());
}

describe("reservations re-evaluate pickup inline", () => {
  test("create inside an open pickup window notifies at once", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(slotToMs(MON, 10, 15));
    const { t, asMarko, markoId, sonyId } = await setupFixture();
    const created = await asMarko.mutation(api.reservations.create, {
      equipmentId: sonyId,
      dayStartMs: belgradeDayStart(slotToMs(MON, 0)),
      startHour: 11,
      endHour: 13,
    });
    if (created.status !== "ok") throw new Error("expected ok");

    const notifications = await readNotifications(t);
    expect(notifications).toHaveLength(1);
    expect(notifications[0]).toMatchObject({
      userId: markoId,
      type: "pickup_available",
      rentalId: created.rentalId,
    });
  });

  test("cancelling an in-progress reservation frees the unit for the next open window", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(slotToMs(MON, 10, 15));
    const { t, asIvana, ivanaId, markoId, sonyId } = await setupFixture();
    const ivanaRental = await insertRental(t, {
      userId: ivanaId,
      equipmentId: sonyId,
      state: "reserved",
      reservedStart: slotToMs(MON, 10, 0),
      reservedEnd: slotToMs(MON, 11, 0),
      pricePerHour: 450,
    });
    await insertRental(t, {
      userId: markoId,
      equipmentId: sonyId,
      state: "reserved",
      reservedStart: slotToMs(MON, 11, 0),
      reservedEnd: slotToMs(MON, 13, 0),
      pricePerHour: 450,
    });

    expect(await asIvana.mutation(api.reservations.cancel, { rentalId: ivanaRental })).toEqual({
      status: "ok",
    });

    const notifications = await readNotifications(t);
    expect(notifications.map((n) => [n.userId, n.type])).toEqual([[markoId, "pickup_available"]]);
  });

  test("swap notifies on the replacement unit", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(slotToMs(MON, 10, 15));
    const { t, asMarko, ivanaId, markoId, overdueMicId, rodeId } = await setupFixture();
    await insertRental(t, {
      userId: ivanaId,
      equipmentId: overdueMicId,
      state: "active",
      reservedStart: slotToMs(MON, 8, 0),
      reservedEnd: slotToMs(MON, 10, 0),
      actualStart: slotToMs(MON, 8, 0),
      overdueSince: slotToMs(MON, 10, 0),
      pricePerHour: 200,
    });
    const markoRental = await insertRental(t, {
      userId: markoId,
      equipmentId: overdueMicId,
      state: "reserved",
      reservedStart: slotToMs(MON, 10, 0),
      reservedEnd: slotToMs(MON, 12, 0),
      pricePerHour: 200,
    });

    const result = await asMarko.mutation(api.reservations.swapEquipment, {
      rentalId: markoRental,
      targetEquipmentId: rodeId,
    });
    expect(result.status).toBe("ok");

    const notifications = await readNotifications(t);
    expect(notifications).toHaveLength(1);
    expect(notifications[0]).toMatchObject({ userId: markoId, type: "pickup_available" });
    expect(notifications[0].body).toContain("Rode Wireless Pro");
  });

  test("an expired reservation leaves listUpcoming without new query args", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(slotToMs(MON, 10, 15));
    const { t, asMarko, markoId, sonyId } = await setupFixture();
    await insertRental(t, {
      userId: markoId,
      equipmentId: sonyId,
      state: "reserved",
      reservedStart: slotToMs(MON, 10, 0),
      reservedEnd: slotToMs(MON, 11, 0),
      pricePerHour: 450,
    });
    const args = {
      todayStartMs: belgradeDayStart(slotToMs(MON, 0)),
      currentHourStartMs: belgradeHourStart(slotToMs(MON, 10, 15)),
    };

    expect((await asMarko.query(api.reservations.listUpcoming, args)).upcomingCount).toBe(1);
    await t.run((ctx) => runTick(ctx, slotToMs(MON, 11)));
    expect((await asMarko.query(api.reservations.listUpcoming, args)).upcomingCount).toBe(0);
  });
});

describe("reservations.listHistory", () => {
  test("returns the four history states newest first with amounts only for finished rentals", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(slotToMs(MON, 10, 15));
    const { t, asMarko, asJelena, markoId, ivanaId, sonyId } = await setupFixture();
    const nov = (day: number) => ({ year: 2026, month: 11, day });
    const dec = (day: number) => ({ year: 2026, month: 12, day });
    const base = { userId: markoId, equipmentId: sonyId, pricePerHour: 450 };

    await insertRental(t, {
      ...base,
      state: "completed",
      reservedStart: slotToMs(dec(3), 9, 0),
      reservedEnd: slotToMs(dec(3), 13, 0),
      actualStart: slotToMs(dec(3), 9, 40),
      actualEnd: slotToMs(dec(3), 12, 50),
      amount: 950,
      paymentStatus: "paid",
    });
    await insertRental(t, {
      ...base,
      state: "closed",
      reservedStart: slotToMs(nov(26), 9, 0),
      reservedEnd: slotToMs(nov(26), 11, 0),
      actualStart: slotToMs(nov(26), 9, 0),
      actualEnd: slotToMs(nov(26), 11, 0),
      amount: 900,
      paymentStatus: "paid",
    });
    await insertRental(t, {
      ...base,
      state: "cancelled",
      cancelReason: "user",
      reservedStart: slotToMs(nov(30), 12, 0),
      reservedEnd: slotToMs(nov(30), 14, 0),
    });
    await insertRental(t, {
      ...base,
      state: "expired",
      reservedStart: slotToMs(nov(27), 9, 0),
      reservedEnd: slotToMs(nov(27), 10, 0),
    });
    await insertRental(t, {
      ...base,
      state: "reserved",
      reservedStart: slotToMs(dec(9), 9, 0),
      reservedEnd: slotToMs(dec(9), 10, 0),
    });
    await insertRental(t, {
      ...base,
      state: "active",
      reservedStart: slotToMs(MON, 8, 0),
      reservedEnd: slotToMs(MON, 12, 0),
      actualStart: slotToMs(MON, 8, 0),
    });
    await insertRental(t, {
      ...base,
      userId: ivanaId,
      state: "completed",
      reservedStart: slotToMs(dec(2), 9, 0),
      reservedEnd: slotToMs(dec(2), 10, 0),
      actualStart: slotToMs(dec(2), 9, 0),
      actualEnd: slotToMs(dec(2), 10, 0),
      amount: 450,
      paymentStatus: "paid",
    });

    const history = await asMarko.query(api.reservations.listHistory, {});
    expect(history.map((h) => h.state)).toEqual(["completed", "cancelled", "expired", "closed"]);
    expect(history[0]).toMatchObject({
      equipmentName: "Sony Alpha A7 IV",
      amount: 950,
      paymentStatus: "paid",
    });
    expect(history[1]).not.toHaveProperty("amount");
    expect(history[1]).not.toHaveProperty("actualStart");
    expect(await asJelena.query(api.reservations.listHistory, {})).toEqual([]);
    await expectAppCode(t.query(api.reservations.listHistory, {}), "UNAUTHENTICATED");
  });
});

describe("S7 reservations.listHistory cancelReason and reservations.getHistoryDetail", () => {
  test("listHistory includes cancelReason on cancelled items", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(slotToMs(MON, 10, 0));
    const { t, asMarko, markoId, sonyId } = await setupFixture();

    await insertRental(t, {
      userId: markoId,
      equipmentId: sonyId,
      state: "cancelled",
      cancelReason: "equipment_withdrawn",
      reservedStart: slotToMs(MON, 9, 0),
      reservedEnd: slotToMs(MON, 10, 0),
      pricePerHour: 450,
    });
    await insertRental(t, {
      userId: markoId,
      equipmentId: sonyId,
      state: "expired",
      reservedStart: slotToMs(MON, 8, 0),
      reservedEnd: slotToMs(MON, 9, 0),
      pricePerHour: 450,
    });

    const history = await asMarko.query(api.reservations.listHistory, {});
    expect(history).toHaveLength(2);
    expect(history.find((h) => h.state === "cancelled")).toMatchObject({
      cancelReason: "equipment_withdrawn",
    });
    expect(history.find((h) => h.state === "expired")).not.toHaveProperty("cancelReason");
  });

  test("getHistoryDetail returns completed with returnPhotoUrls and closed with closeNote + closedByName; null for other states and foreign rentals", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(slotToMs(MON, 12, 0));
    const { t, asAdmin, asMarko, asIvana, markoId, ivanaId, sonyId, canonId } =
      await setupFixture();
    const adminViewer = await asAdmin.query(api.users.viewer, {});
    if (adminViewer === null) {
      throw new Error("admin viewer lookup failed");
    }
    const [photoA, photoB] = await Promise.all(
      [0, 1].map(() =>
        t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(64)], { type: "image/jpeg" }))),
      ),
    );

    const paidAt = slotToMs(MON, 11, 0);
    const completedId = await insertRental(t, {
      userId: markoId,
      equipmentId: sonyId,
      state: "completed",
      reservedStart: slotToMs(MON, 8, 0),
      reservedEnd: slotToMs(MON, 11, 0),
      actualStart: slotToMs(MON, 8, 10),
      actualEnd: slotToMs(MON, 10, 50),
      pricePerHour: 450,
      amount: 950,
      paymentStatus: "paid",
      paymentMethod: "card",
      paidAt,
      returnPhotoIds: [photoA, photoB],
    });
    const completedRow = await t.run((ctx) => ctx.db.get("rentals", completedId));
    if (completedRow === null) {
      throw new Error("missing completed rental");
    }

    const completed = await asMarko.query(api.reservations.getHistoryDetail, {
      rentalId: completedId,
    });
    expect(completed).toMatchObject({
      rentalId: completedId,
      number: completedRow.number,
      equipmentId: sonyId,
      equipmentName: "Sony Alpha A7 IV",
      equipmentType: "camera",
      state: "completed",
      reservedStart: slotToMs(MON, 8, 0),
      reservedEnd: slotToMs(MON, 11, 0),
      actualStart: slotToMs(MON, 8, 10),
      actualEnd: slotToMs(MON, 10, 50),
      pricePerHour: 450,
      amount: 950,
      referenceNumber: completedRow.referenceNumber,
      paymentStatus: "paid",
      paymentMethod: "card",
      paidAt,
      closedByName: null,
    });
    expect(completed?.equipmentPhotoUrl).toEqual(expect.any(String));
    expect(completed?.returnPhotoUrls).toHaveLength(2);
    expect(completed?.returnPhotoUrls.every((url) => typeof url === "string")).toBe(true);
    expect(completed).not.toHaveProperty("closeNote");

    const closedId = await insertRental(t, {
      userId: ivanaId,
      equipmentId: canonId,
      state: "closed",
      reservedStart: slotToMs(MON, 8, 0),
      reservedEnd: slotToMs(MON, 10, 0),
      actualStart: slotToMs(MON, 8, 0),
      actualEnd: slotToMs(MON, 12, 0),
      pricePerHour: 420,
      amount: 1680,
      paymentStatus: "unpaid",
      closeNote: "Oprema nije vraćena.",
      closedBy: adminViewer.id,
    });

    const closed = await asIvana.query(api.reservations.getHistoryDetail, { rentalId: closedId });
    expect(closed).toMatchObject({
      rentalId: closedId,
      equipmentName: "Canon EOS R6 Mark II",
      state: "closed",
      closeNote: "Oprema nije vraćena.",
      closedByName: "Ana Petrović",
      returnPhotoUrls: [],
    });
    expect(closed?.equipmentPhotoUrl).toEqual(expect.any(String));

    expect(
      await asMarko.query(api.reservations.getHistoryDetail, { rentalId: closedId }),
    ).toBeNull();

    const otherStates: Array<{
      state: "reserved" | "active" | "cancelled" | "expired";
      actualStart?: number;
      cancelReason?: "user" | "equipment_withdrawn" | "not_returned";
    }> = [
      { state: "reserved" },
      { state: "active", actualStart: slotToMs(MON, 8, 0) },
      { state: "cancelled", cancelReason: "user" },
      { state: "expired" },
    ];
    for (const [index, item] of otherStates.entries()) {
      const rentalId = await insertRental(t, {
        userId: markoId,
        equipmentId: sonyId,
        state: item.state,
        reservedStart: slotToMs(MON, 9, 0) - index * 60_000,
        reservedEnd: slotToMs(MON, 10, 0) - index * 60_000,
        pricePerHour: 450,
        ...(item.actualStart !== undefined ? { actualStart: item.actualStart } : {}),
        ...(item.cancelReason !== undefined ? { cancelReason: item.cancelReason } : {}),
      });
      expect(
        await asMarko.query(api.reservations.getHistoryDetail, { rentalId }),
      ).toBeNull();
    }

    expect(
      await asMarko.query(api.reservations.getHistoryDetail, { rentalId: "bad" }),
    ).toBeNull();
    await expectAppCode(
      asAdmin.query(api.reservations.getHistoryDetail, { rentalId: completedId }),
      "FORBIDDEN",
    );
    await expectAppCode(t.query(api.reservations.getHistoryDetail, { rentalId: completedId }), "UNAUTHENTICATED");
  });
});
