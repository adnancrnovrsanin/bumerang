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
import { addCalendarDays, belgradeDayStart, computeInspectionDueAt, slotToMs } from "./lib/time";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const MON = { year: 2026, month: 12, day: 7 };
const TUE = { year: 2026, month: 12, day: 8 };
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

  const [markoViewer, ivanaViewer, adminViewer] = await Promise.all([
    asMarko.query(api.users.viewer, {}),
    asIvana.query(api.users.viewer, {}),
    asAdmin.query(api.users.viewer, {}),
  ]);
  if (markoViewer === null || ivanaViewer === null || adminViewer === null) {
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
    adminId: adminViewer.id,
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

const NOTE = "Oprema nije vraćena.";

async function setupOverdue(opts: { pricePerHour?: number } = {}) {
  vi.useFakeTimers();
  vi.setSystemTime(at(7));
  const fx = await setupFixture();
  const rid = await fx.insertRental({
    userId: fx.ivanaId,
    equipmentId: fx.sonyId,
    state: "active",
    reservedStart: at(8),
    reservedEnd: at(10),
    actualStart: at(8),
    pricePerHour: opts.pricePerHour ?? 450,
    overdueSince: at(10),
  });
  vi.setSystemTime(at(11, 30));
  const reserveMarko = (equipmentId: Id<"equipment">, start: number, end: number, extra = {}) =>
    fx.insertRental({
      userId: fx.markoId,
      equipmentId,
      state: "reserved",
      reservedStart: start,
      reservedEnd: end,
      pricePerHour: 450,
      ...extra,
    });
  const statusChanges = (equipmentId: Id<"equipment">) =>
    fx.t.run((ctx) =>
      ctx.db
        .query("equipmentStatusChanges")
        .withIndex("by_equipment", (q) => q.eq("equipmentId", equipmentId))
        .collect(),
    );
  return { ...fx, rid, reserveMarko, statusChanges };
}

describe("adminRentalClose.close", () => {
  test("closing with Dostupna: Zatvoreno, final amount, trimmed note, no history row, returned notice", async () => {
    const { asAdmin, asIvana, adminId, ivanaId, markoId, sonyId, rid, reserveMarko, getRental, notificationsOf, statusChanges } =
      await setupOverdue();
    await reserveMarko(sonyId, at(9, 0, TUE), at(11, 0, TUE), { lateWarnedAt: at(10) });

    expect(
      await asAdmin.mutation(api.adminRentalClose.close, {
        rentalId: rid,
        note: "  Oprema je pronađena u laboratoriji.  ",
        equipmentStatus: "available",
      }),
    ).toEqual({ amount: 1575, cancelledCount: 0, paymentStatus: "unpaid" });
    const row = await getRental(rid);
    expect(row).toMatchObject({
      state: "closed",
      actualEnd: at(11, 30),
      amount: 1575,
      closeNote: "Oprema je pronađena u laboratoriji.",
      closedBy: adminId,
      paymentStatus: "unpaid",
    });
    expect(row.returnPhotoIds).toBeUndefined();
    expect(await statusChanges(sonyId)).toHaveLength(0);
    const closed = (await notificationsOf(ivanaId)).filter((n) => n.type === "rental_closed");
    expect(closed.map((n) => [n.title, n.body])).toEqual([
      [
        "Administrator je zatvorio iznajmljivanje",
        "Sony Alpha A7 IV · 08:00–11:30 · 3 h 30 min. Napomena: „Oprema je pronađena u laboratoriji.“. Iznos: 1.575 din.",
      ],
    ]);
    const list = await asIvana.query(api.notifications.list, {
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(list.page.find((n) => n.type === "rental_closed")?.target).toEqual({ kind: "history" });
    expect(
      (await notificationsOf(markoId))
        .filter((n) => n.type === "predecessor_returned")
        .map((n) => n.body),
    ).toEqual([
      "Sony Alpha A7 IV je ponovo na mestu za preuzimanje. Tvoja rezervacija Uto, 8. 12. 09:00–11:00 važi.",
    ]);
  });

  test("closing with Na održavanju cancels every Rezervisano reservation of the unit, a started one included", async () => {
    const { t, asAdmin, adminId, markoId, sonyId, canonId, rid, reserveMarko, getRental, notificationsOf, statusChanges } =
      await setupOverdue();
    const started = await reserveMarko(sonyId, at(11), at(13), { lateWarnedAt: at(10) });
    const tue = await reserveMarko(sonyId, at(9, 0, TUE), at(11, 0, TUE));
    const canon = await reserveMarko(canonId, at(9, 0, TUE), at(11, 0, TUE));

    expect(
      await asAdmin.mutation(api.adminRentalClose.close, {
        rentalId: rid,
        note: "Oprema nije vraćena na fakultet.",
        equipmentStatus: "maintenance",
      }),
    ).toMatchObject({ cancelledCount: 2 });
    for (const id of [started, tue]) {
      expect(await getRental(id)).toMatchObject({
        state: "cancelled",
        cancelReason: "equipment_withdrawn",
      });
    }
    expect((await getRental(canon)).state).toBe("reserved");
    const marko = await notificationsOf(markoId);
    expect(marko.filter((n) => n.type === "reservation_cancelled").map((n) => n.body)).toEqual([
      "Sony Alpha A7 IV · Pon, 7. 12. · 11:00–13:00. Oprema je poslata na održavanje.",
      "Sony Alpha A7 IV · Uto, 8. 12. · 09:00–11:00. Oprema je poslata na održavanje.",
    ]);
    expect(
      marko.filter((n) => n.type === "predecessor_returned" || n.type === "pickup_available"),
    ).toHaveLength(0);
    expect(await t.run((ctx) => ctx.db.get("equipment", sonyId))).toMatchObject({
      status: "maintenance",
    });
    expect(await statusChanges(sonyId)).toMatchObject([
      {
        fromStatus: "available",
        toStatus: "maintenance",
        reason: "Oprema nije vraćena na fakultet.",
        adminId,
        rentalId: rid,
      },
    ]);
  });

  test("Isključena uses the excluded wording", async () => {
    const { asAdmin, markoId, sonyId, rid, reserveMarko, getRental, notificationsOf } =
      await setupOverdue();
    const tue = await reserveMarko(sonyId, at(9, 0, TUE), at(11, 0, TUE));
    await asAdmin.mutation(api.adminRentalClose.close, {
      rentalId: rid,
      note: NOTE,
      equipmentStatus: "excluded",
    });
    expect((await getRental(tue)).state).toBe("cancelled");
    expect(
      (await notificationsOf(markoId))
        .filter((n) => n.type === "reservation_cancelled")
        .map((n) => n.body),
    ).toEqual([
      "Sony Alpha A7 IV · Uto, 8. 12. · 09:00–11:00. Oprema je isključena iz upotrebe.",
    ]);
  });

  test("Na održavanju to Isključena writes only history", async () => {
    const { t, asAdmin, sonyId, rid, reserveMarko, getRental, statusChanges } =
      await setupOverdue();
    await t.run((ctx) => ctx.db.patch("equipment", sonyId, { status: "maintenance" }));
    const tue = await reserveMarko(sonyId, at(9, 0, TUE), at(11, 0, TUE));
    expect(
      await asAdmin.mutation(api.adminRentalClose.close, {
        rentalId: rid,
        note: NOTE,
        equipmentStatus: "excluded",
      }),
    ).toMatchObject({ cancelledCount: 0 });
    expect((await getRental(tue)).state).toBe("reserved");
    expect(await statusChanges(sonyId)).toMatchObject([
      { fromStatus: "maintenance", toStatus: "excluded" },
    ]);
    expect(
      await t.run((ctx) =>
        ctx.db
          .query("inspections")
          .withIndex("by_equipment", (q) => q.eq("equipmentId", sonyId))
          .collect(),
      ),
    ).toHaveLength(0);
  });

  test("returning a Na održavanju unit to Dostupna records an ok inspection", async () => {
    const { t, asAdmin, adminId, sonyId, rid } = await setupOverdue();
    await t.run((ctx) => ctx.db.patch("equipment", sonyId, { status: "maintenance" }));
    await asAdmin.mutation(api.adminRentalClose.close, {
      rentalId: rid,
      note: "Oprema je stigla na fakultet.",
      equipmentStatus: "available",
    });
    expect(await t.run((ctx) => ctx.db.get("equipment", sonyId))).toMatchObject({
      status: "available",
      lastInspectionAt: at(11, 30),
      inspectionDueAt: computeInspectionDueAt(at(11, 30), 60),
    });
    expect(
      await t.run((ctx) =>
        ctx.db
          .query("inspections")
          .withIndex("by_equipment", (q) => q.eq("equipmentId", sonyId))
          .collect(),
      ),
    ).toMatchObject([{ outcome: "ok", note: "Oprema je stigla na fakultet.", adminId }]);
  });

  test("a 0 din close is Plaćeno with no charge", async () => {
    const { asAdmin, ivanaId, rid, getRental, notificationsOf } = await setupOverdue({
      pricePerHour: 0,
    });
    expect(
      await asAdmin.mutation(api.adminRentalClose.close, {
        rentalId: rid,
        note: NOTE,
        equipmentStatus: "available",
      }),
    ).toEqual({ amount: 0, cancelledCount: 0, paymentStatus: "paid" });
    expect(await getRental(rid)).toMatchObject({
      paymentStatus: "paid",
      paymentMethod: "none",
      paidAt: at(11, 30),
    });
    expect((await notificationsOf(ivanaId)).find((n) => n.type === "rental_closed")?.body).toMatch(
      /Iznos: 0 din, nemaš šta da platiš\.$/,
    );
  });

  test("rejections change nothing", async () => {
    const { t, asAdmin, asMarko, ivanaId, canonId, sonyId, rid, insertRental, getRental } =
      await setupOverdue();
    const onTime = await insertRental({
      userId: ivanaId,
      equipmentId: canonId,
      state: "active",
      reservedStart: at(8),
      reservedEnd: at(12),
      actualStart: at(8),
      pricePerHour: 300,
    });
    await expectAppError(
      asAdmin.mutation(api.adminRentalClose.close, {
        rentalId: onTime,
        note: NOTE,
        equipmentStatus: "available",
      }),
      { code: "CONFLICT", reason: "not_overdue" },
    );
    await expectAppError(
      asAdmin.mutation(api.adminRentalClose.close, {
        rentalId: rid,
        note: "abcd",
        equipmentStatus: "maintenance",
      }),
      {
        code: "CONFLICT",
        reason: "invalid_note",
        field: "note",
        message: "Napomena ima najmanje 5 znakova.",
      },
    );
    expect((await getRental(rid)).state).toBe("active");
    expect(await t.run((ctx) => ctx.db.get("equipment", sonyId))).toMatchObject({
      status: "available",
    });
    await expectAppError(
      asAdmin.mutation(api.adminRentalClose.close, {
        rentalId: "nope",
        note: NOTE,
        equipmentStatus: "available",
      }),
      { code: "NOT_FOUND", message: "Iznajmljivanje nije pronađeno." },
    );
    await expectAppError(
      asMarko.mutation(api.adminRentalClose.close, {
        rentalId: rid,
        note: NOTE,
        equipmentStatus: "available",
      }),
      { code: "FORBIDDEN" },
    );
    await expectAppError(
      t.mutation(api.adminRentalClose.close, {
        rentalId: rid,
        note: NOTE,
        equipmentStatus: "available",
      }),
      { code: "UNAUTHENTICATED" },
    );
  });

  test("a second close and a close after the return are not_active", async () => {
    const { asAdmin, asIvana, ivanaId, canonId, rid, insertRental, notificationsOf, storeBlob } =
      await setupOverdue();
    await asAdmin.mutation(api.adminRentalClose.close, {
      rentalId: rid,
      note: NOTE,
      equipmentStatus: "available",
    });
    await expectAppError(
      asAdmin.mutation(api.adminRentalClose.close, {
        rentalId: rid,
        note: NOTE,
        equipmentStatus: "maintenance",
      }),
      { code: "CONFLICT", reason: "not_active" },
    );
    expect(
      (await notificationsOf(ivanaId)).filter((n) => n.type === "rental_closed"),
    ).toHaveLength(1);

    const returned = await insertRental({
      userId: ivanaId,
      equipmentId: canonId,
      state: "active",
      reservedStart: at(8),
      reservedEnd: at(10),
      actualStart: at(8),
      pricePerHour: 300,
      overdueSince: at(10),
    });
    await asIvana.mutation(api.rentals.completeReturn, {
      rentalId: returned,
      qrPayload: PLACE_QR,
      photoIds: [await storeBlob()],
    });
    await expectAppError(
      asAdmin.mutation(api.adminRentalClose.close, {
        rentalId: returned,
        note: NOTE,
        equipmentStatus: "available",
      }),
      { code: "CONFLICT", reason: "not_active" },
    );
  });
});

describe("adminRentalClose.getClosePreview", () => {
  test("counts reservations to cancel and lists the first 5 by start", async () => {
    const { asAdmin, asMarko, sonyId, rid, reserveMarko } = await setupOverdue();
    for (const h of [18, 16, 14, 12, 10, 8]) {
      await reserveMarko(sonyId, at(h, 0, TUE), at(h + 1, 0, TUE));
    }
    const preview = await asAdmin.query(api.adminRentalClose.getClosePreview, { rentalId: rid });
    expect(preview).toMatchObject({
      rental: {
        _id: rid,
        state: "active",
        reservedEnd: at(10),
        actualStart: at(8),
        pricePerHour: 450,
        overdueSince: at(10),
      },
      equipment: { _id: sonyId, name: "Sony Alpha A7 IV", status: "available" },
      user: { firstName: "Ivana", lastName: "Ilić" },
      reservedToCancel: { total: 6 },
    });
    expect(preview?.reservedToCancel.items.map((i) => [i.userName, i.reservedStart])).toEqual(
      [8, 10, 12, 14, 16].map((h) => ["Marko Petrović", at(h, 0, TUE)]),
    );
    expect(
      await asAdmin.query(api.adminRentalClose.getClosePreview, { rentalId: "nope" }),
    ).toBeNull();
    await expectAppError(
      asMarko.query(api.adminRentalClose.getClosePreview, { rentalId: rid }),
      { code: "FORBIDDEN" },
    );
  });
});
