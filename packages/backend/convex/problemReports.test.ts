/// <reference types="vite/client" />
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { registerPassword } from "@convex-dev/auth/components/password/test";
import { registerUsername } from "@convex-dev/auth/components/username/test";
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import type { EquipmentStatus } from "./lib/equipmentMeta";
import type { RentalState } from "./lib/occupancy";
import { formatReferenceNumber } from "./lib/reference";
import { addCalendarDays, belgradeDayStart, slotToMs } from "./lib/time";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const MON = { year: 2026, month: 12, day: 7 };
const TUE = { year: 2026, month: 12, day: 8 };
const at = (h: number, m = 0, d = MON) => slotToMs(d, h, m);

let syntheticRentalSeq = 8500;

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

  const [adminSignIn, markoSignIn, ivanaSignIn] = await Promise.all([
    t.mutation(api.auth.signInWithUsernamePassword, {
      username: "admin",
      password: "admin-lozinka",
    }),
    t.mutation(api.auth.signInWithUsernamePassword, {
      username: "marko_p",
      password: "lozinka123",
    }),
    t.mutation(api.auth.signInWithUsernamePassword, {
      username: "ivana_i",
      password: "lozinka123",
    }),
  ]);
  if (
    adminSignIn.status !== "complete" ||
    markoSignIn.status !== "complete" ||
    ivanaSignIn.status !== "complete"
  ) {
    throw new Error("sign-in failed");
  }

  const asAdmin = t.withIdentity(sessionIdentity(adminSignIn.tokens));
  const asMarko = t.withIdentity(sessionIdentity(markoSignIn.tokens));

  const [adminViewer, markoViewer, ivanaViewer] = await Promise.all([
    asAdmin.query(api.users.viewer, {}),
    asMarko.query(api.users.viewer, {}),
    t.withIdentity(sessionIdentity(ivanaSignIn.tokens)).query(api.users.viewer, {}),
  ]);
  if (adminViewer === null || markoViewer === null || ivanaViewer === null) {
    throw new Error("viewer lookup failed");
  }

  const today = belgradeDayStart(slotToMs(MON, 0));
  const storePhoto = () =>
    t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(64)], { type: "image/png" })));
  const photoId = await storePhoto();

  const ids = await t.run(async (ctx) => {
    const insertEquipment = (name: string, status: EquipmentStatus, qrCode: string) =>
      ctx.db.insert("equipment", {
        name,
        type: "camera",
        description: `${name} opis.`,
        pricePerHour: 450,
        status,
        qrCode,
        photoId,
        inspectionPeriodDays: 90,
        lastInspectionAt: addCalendarDays(today, -30),
        inspectionDueAt: addCalendarDays(today, 60),
      });

    const sonyId = await insertEquipment("Sony Alpha A7 IV", "available", "bumerang:eq:pr0000000001");
    const canonId = await insertEquipment(
      "Canon EOS R6 Mark II",
      "available",
      "bumerang:eq:pr0000000002",
    );
    const shureId = await insertEquipment("Shure SM7B", "maintenance", "bumerang:eq:pr0000000003");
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
    returnPhotoIds?: Id<"_storage">[];
  }) {
    const number = ++syntheticRentalSeq;
    return await t.run(async (ctx) =>
      ctx.db.insert("rentals", {
        ...data,
        number,
        referenceNumber: formatReferenceNumber(2026, number),
      }),
    );
  }

  return {
    t,
    asAdmin,
    asMarko,
    adminId: adminViewer.id,
    markoId: markoViewer.id,
    ivanaId: ivanaViewer.id,
    today,
    ...ids,
    storePhoto,
    insertRental,
  };
}

describe("W14 problemReports.list, getDetail, and decide", () => {
  test("list returns Nova newest-first followed by Obrađena newest-first and defaults missing source to active", async () => {
    const { t, asAdmin, asMarko, adminId, markoId, ivanaId, sonyId, canonId, storePhoto, insertRental } =
      await setupFixture();

    const rentalA = await insertRental({
      userId: markoId,
      equipmentId: sonyId,
      state: "active",
      reservedStart: at(8),
      reservedEnd: at(10),
      actualStart: at(8),
      pricePerHour: 450,
    });
    const rentalB = await insertRental({
      userId: ivanaId,
      equipmentId: canonId,
      state: "reserved",
      reservedStart: at(10, 0, TUE),
      reservedEnd: at(12, 0, TUE),
      pricePerHour: 450,
    });

    const p1 = await storePhoto();
    const p2 = await storePhoto();
    const p3 = await storePhoto();
    const p4 = await storePhoto();

    // Insert in chronological order: proc1, new1 (legacy without source), proc2, new2
    const proc1 = await t.run((ctx) =>
      ctx.db.insert("problemReports", {
        userId: markoId,
        equipmentId: sonyId,
        rentalId: rentalA,
        description: "Starija obrađena prijava bez source polja.",
        photoId: p1,
        status: "processed",
        decision: "no_action",
        processedBy: adminId,
        processedAt: at(12),
      }),
    );
    const new1 = await t.run((ctx) =>
      ctx.db.insert("problemReports", {
        userId: markoId,
        equipmentId: sonyId,
        rentalId: rentalA,
        description: "Starija nova prijava bez source polja (S5).",
        photoId: p2,
        status: "new",
      }),
    );
    const proc2 = await t.run((ctx) =>
      ctx.db.insert("problemReports", {
        userId: ivanaId,
        equipmentId: canonId,
        rentalId: rentalB,
        description: "Novija obrađena prijava sa completed source.",
        photoId: p3,
        source: "completed",
        status: "processed",
        decision: "maintenance",
        processedBy: adminId,
        processedAt: at(13),
      }),
    );
    const new2 = await t.run((ctx) =>
      ctx.db.insert("problemReports", {
        userId: ivanaId,
        equipmentId: canonId,
        rentalId: rentalB,
        description: "Novija nova prijava iz rezervacije pre preuzimanja.",
        photoId: p4,
        source: "reservation",
        status: "new",
      }),
    );

    const rows = await asAdmin.query(api.problemReports.list, {});
    expect(rows.map((r) => [r._id, r.status, r.source])).toEqual([
      [new2, "new", "reservation"],
      [new1, "new", "active"],
      [proc2, "processed", "completed"],
      [proc1, "processed", "active"],
    ]);
    expect(rows[0]).toMatchObject({
      equipmentId: canonId,
      equipmentName: "Canon EOS R6 Mark II",
      reporterName: "Ivana Ilić",
    });
    expect(rows[2]).toMatchObject({
      decision: "maintenance",
      processedAt: at(13),
    });

    await expectAppError(asMarko.query(api.problemReports.list, {}), { code: "FORBIDDEN" });
    await expectAppError(t.query(api.problemReports.list, {}), { code: "UNAUTHENTICATED" });
  });

  test("getDetail resolves photo, previousRental with return photos, active predecessor without return photos, reservedToCancel, generatedStatusReason, and null", async () => {
    const {
      t,
      asAdmin,
      asMarko,
      markoId,
      ivanaId,
      sonyId,
      canonId,
      storePhoto,
      insertRental,
    } = await setupFixture();

    const [retPhoto1, retPhoto2, reportPhotoA, reportPhotoB, reportPhotoC] = await Promise.all([
      storePhoto(),
      storePhoto(),
      storePhoto(),
      storePhoto(),
      storePhoto(),
    ]);

    const prevCompletedId = await insertRental({
      userId: markoId,
      equipmentId: sonyId,
      state: "completed",
      reservedStart: at(8),
      reservedEnd: at(10),
      actualStart: at(8),
      actualEnd: at(10),
      pricePerHour: 450,
      amount: 900,
      paymentStatus: "paid",
      returnPhotoIds: [retPhoto1, retPhoto2],
    });
    const res9001 = await insertRental({
      userId: markoId,
      equipmentId: sonyId,
      state: "reserved",
      reservedStart: at(10, 0, TUE),
      reservedEnd: at(13, 0, TUE),
      pricePerHour: 450,
    });
    await insertRental({
      userId: ivanaId,
      equipmentId: sonyId,
      state: "reserved",
      reservedStart: at(15, 0, TUE),
      reservedEnd: at(17, 0, TUE),
      pricePerHour: 450,
    });

    const prePickupId = await t.run((ctx) =>
      ctx.db.insert("problemReports", {
        userId: markoId,
        equipmentId: sonyId,
        rentalId: res9001,
        previousRentalId: prevCompletedId,
        description: "Poklopac baterije se klima pre preuzimanja.",
        photoId: reportPhotoA,
        source: "reservation",
        status: "new",
      }),
    );

    const detail = await asAdmin.query(api.problemReports.getDetail, { reportId: prePickupId });
    expect(detail).not.toBeNull();
    expect(detail?.report).toMatchObject({
      _id: prePickupId,
      description: "Poklopac baterije se klima pre preuzimanja.",
      status: "new",
      source: "reservation",
      processedByName: null,
    });
    expect(detail?.report.photoUrl).toEqual(expect.any(String));
    expect(detail?.reporter).toMatchObject({
      _id: markoId,
      firstName: "Marko",
      lastName: "Petrović",
      username: "marko_p",
    });
    expect(detail?.equipment).toMatchObject({
      _id: sonyId,
      name: "Sony Alpha A7 IV",
      type: "camera",
      status: "available",
    });
    expect(detail?.rental).toMatchObject({
      _id: res9001,
      state: "reserved",
      userName: "Marko Petrović",
      returnPhotoUrls: [],
    });
    expect(detail?.previousRental).toMatchObject({
      _id: prevCompletedId,
      state: "completed",
      userName: "Marko Petrović",
    });
    expect(detail?.previousRental?.returnPhotoUrls).toHaveLength(2);
    expect(detail?.reservedToCancel.total).toBe(2);
    expect(detail?.generatedStatusReason).toBe(
      "Prijava problema: Poklopac baterije se klima pre preuzimanja.",
    );

    // Pre-pickup report with an active predecessor (no return photos yet)
    const activePrevId = await insertRental({
      userId: ivanaId,
      equipmentId: canonId,
      state: "active",
      reservedStart: at(8),
      reservedEnd: at(10),
      actualStart: at(8),
      pricePerHour: 450,
    });
    const canonReservedId = await insertRental({
      userId: markoId,
      equipmentId: canonId,
      state: "reserved",
      reservedStart: at(12),
      reservedEnd: at(14),
      pricePerHour: 450,
    });
    const activePrevReportId = await t.run((ctx) =>
      ctx.db.insert("problemReports", {
        userId: markoId,
        equipmentId: canonId,
        rentalId: canonReservedId,
        previousRentalId: activePrevId,
        description: "Oprema još nije na mestu za preuzimanje.",
        photoId: reportPhotoB,
        source: "reservation",
        status: "new",
      }),
    );
    const activePrevDetail = await asAdmin.query(api.problemReports.getDetail, {
      reportId: activePrevReportId,
    });
    expect(activePrevDetail?.previousRental).toMatchObject({
      _id: activePrevId,
      state: "active",
      actualStart: at(8),
      userName: "Ivana Ilić",
      returnPhotoUrls: [],
    });

    // Legacy S5 report without source field defaults to "active" and has previousRental: null
    const legacyId = await t.run((ctx) =>
      ctx.db.insert("problemReports", {
        userId: ivanaId,
        equipmentId: canonId,
        rentalId: activePrevId,
        description: "Legacy prijava iz S5 bez source polja.",
        photoId: reportPhotoC,
        status: "new",
      }),
    );
    const legacyDetail = await asAdmin.query(api.problemReports.getDetail, { reportId: legacyId });
    expect(legacyDetail?.report.source).toBe("active");
    expect(legacyDetail?.previousRental).toBeNull();

    expect(await asAdmin.query(api.problemReports.getDetail, { reportId: "bad" })).toBeNull();
    await expectAppError(asMarko.query(api.problemReports.getDetail, { reportId: prePickupId }), {
      code: "FORBIDDEN",
    });
    await expectAppError(t.query(api.problemReports.getDetail, { reportId: prePickupId }), {
      code: "UNAUTHENTICATED",
    });
  });

  test("decide Tok 2 (maintenance on available Sony) atomically changes status, records problemReportId, cancels 2 reservations, updates newReports counter, leaves sibling new report untouched", async () => {
    const {
      t,
      asAdmin,
      adminId,
      markoId,
      ivanaId,
      sonyId,
      today,
      storePhoto,
      insertRental,
    } = await setupFixture();

    const r1 = await insertRental({
      userId: markoId,
      equipmentId: sonyId,
      state: "reserved",
      reservedStart: at(10, 0, TUE),
      reservedEnd: at(13, 0, TUE),
      pricePerHour: 450,
    });
    const r2 = await insertRental({
      userId: ivanaId,
      equipmentId: sonyId,
      state: "reserved",
      reservedStart: at(15, 0, TUE),
      reservedEnd: at(17, 0, TUE),
      pricePerHour: 450,
    });

    const p1 = await storePhoto();
    const p2 = await storePhoto();
    const longDesc = "  " + "Oštećen bajonet objektiva. ".repeat(10); // > 200 chars -> truncated with …
    const report1 = await t.run((ctx) =>
      ctx.db.insert("problemReports", {
        userId: markoId,
        equipmentId: sonyId,
        rentalId: r1,
        description: longDesc.trim(),
        photoId: p1,
        source: "reservation",
        status: "new",
      }),
    );
    const report2 = await t.run((ctx) =>
      ctx.db.insert("problemReports", {
        userId: ivanaId,
        equipmentId: sonyId,
        rentalId: r2,
        description: "Druga nova prijava za isti Sony.",
        photoId: p2,
        source: "reservation",
        status: "new",
      }),
    );

    const before = await asAdmin.query(api.dashboard.counters, { todayStartMs: today });
    const res = await asAdmin.mutation(api.problemReports.decide, {
      reportId: report1,
      decision: "maintenance",
    });
    expect(res).toEqual({ statusChanged: true, cancelledCount: 2 });

    const after = await asAdmin.query(api.dashboard.counters, { todayStartMs: today });
    expect(after.newReports).toBe(before.newReports - 1);

    const eq = await t.run((ctx) => ctx.db.get("equipment", sonyId));
    expect(eq?.status).toBe("maintenance");

    const statusChanges = await t.run((ctx) =>
      ctx.db
        .query("equipmentStatusChanges")
        .withIndex("by_equipment", (q) => q.eq("equipmentId", sonyId))
        .collect(),
    );
    expect(statusChanges).toHaveLength(1);
    expect(statusChanges[0]).toMatchObject({
      fromStatus: "available",
      toStatus: "maintenance",
      problemReportId: report1,
      adminId,
    });
    expect([...statusChanges[0].reason].length).toBe(200);
    expect(statusChanges[0].reason.startsWith("Prijava problema: ")).toBe(true);
    expect(statusChanges[0].reason.endsWith("…")).toBe(true);

    const [row1, row2] = await Promise.all([
      t.run((ctx) => ctx.db.get("rentals", r1)),
      t.run((ctx) => ctx.db.get("rentals", r2)),
    ]);
    expect(row1).toMatchObject({ state: "cancelled", cancelReason: "equipment_withdrawn" });
    expect(row2).toMatchObject({ state: "cancelled", cancelReason: "equipment_withdrawn" });

    const [markoNotifs, ivanaNotifs] = await Promise.all([
      t.run((ctx) =>
        ctx.db.query("notifications").withIndex("by_user", (q) => q.eq("userId", markoId)).collect(),
      ),
      t.run((ctx) =>
        ctx.db.query("notifications").withIndex("by_user", (q) => q.eq("userId", ivanaId)).collect(),
      ),
    ]);
    expect(markoNotifs.some((n) => n.type === "reservation_cancelled" && n.rentalId === r1)).toBe(
      true,
    );
    expect(ivanaNotifs.some((n) => n.type === "reservation_cancelled" && n.rentalId === r2)).toBe(
      true,
    );

    const [rep1, rep2] = await Promise.all([
      t.run((ctx) => ctx.db.get("problemReports", report1)),
      t.run((ctx) => ctx.db.get("problemReports", report2)),
    ]);
    expect(rep1).toMatchObject({
      status: "processed",
      decision: "maintenance",
      processedBy: adminId,
      processedAt: expect.any(Number),
    });
    expect(rep2?.status).toBe("new");
  });

  test("decide handles no_action, same-status without duplicate history, maintenance <-> excluded with 0 cancellations, already_processed, and auth", async () => {
    const { t, asAdmin, asMarko, markoId, sonyId, shureId, storePhoto, insertRental } =
      await setupFixture();

    const sonyRental = await insertRental({
      userId: markoId,
      equipmentId: sonyId,
      state: "completed",
      reservedStart: at(8),
      reservedEnd: at(10),
      actualStart: at(8),
      actualEnd: at(10),
      pricePerHour: 450,
      amount: 900,
      paymentStatus: "paid",
    });
    const shureRental = await insertRental({
      userId: markoId,
      equipmentId: shureId,
      state: "completed",
      reservedStart: at(8),
      reservedEnd: at(10),
      actualStart: at(8),
      actualEnd: at(10),
      pricePerHour: 150,
      amount: 300,
      paymentStatus: "paid",
    });

    const [p1, p2, p3] = await Promise.all([storePhoto(), storePhoto(), storePhoto()]);
    const noActionRep = await t.run((ctx) =>
      ctx.db.insert("problemReports", {
        userId: markoId,
        equipmentId: sonyId,
        rentalId: sonyRental,
        description: "Manja ogrebotina na kućištu, bez uticaja na rad.",
        photoId: p1,
        source: "completed",
        status: "new",
      }),
    );
    const sameStatusRep = await t.run((ctx) =>
      ctx.db.insert("problemReports", {
        userId: markoId,
        equipmentId: shureId,
        rentalId: shureRental,
        description: "XLR konektor prekida signal na mikrofonu.",
        photoId: p2,
        source: "completed",
        status: "new",
      }),
    );
    const excludeRep = await t.run((ctx) =>
      ctx.db.insert("problemReports", {
        userId: markoId,
        equipmentId: shureId,
        rentalId: shureRental,
        description: "Kapsula mikrofona potpuno uništena.",
        photoId: p3,
        source: "completed",
        status: "new",
      }),
    );

    expect(
      await asAdmin.mutation(api.problemReports.decide, {
        reportId: noActionRep,
        decision: "no_action",
      }),
    ).toEqual({ statusChanged: false, cancelledCount: 0 });
    expect((await t.run((ctx) => ctx.db.get("equipment", sonyId)))?.status).toBe("available");
    expect(
      await t.run((ctx) =>
        ctx.db
          .query("equipmentStatusChanges")
          .withIndex("by_equipment", (q) => q.eq("equipmentId", sonyId))
          .collect(),
      ),
    ).toHaveLength(0);

    // Same status: shureId is already "maintenance"
    expect(
      await asAdmin.mutation(api.problemReports.decide, {
        reportId: sameStatusRep,
        decision: "maintenance",
      }),
    ).toEqual({ statusChanged: false, cancelledCount: 0 });
    expect((await t.run((ctx) => ctx.db.get("problemReports", sameStatusRep)))?.status).toBe(
      "processed",
    );
    expect(
      await t.run((ctx) =>
        ctx.db
          .query("equipmentStatusChanges")
          .withIndex("by_equipment", (q) => q.eq("equipmentId", shureId))
          .collect(),
      ),
    ).toHaveLength(0);

    // maintenance -> excluded: status changes, 1 history row with problemReportId, 0 cancellations
    expect(
      await asAdmin.mutation(api.problemReports.decide, {
        reportId: excludeRep,
        decision: "excluded",
      }),
    ).toEqual({ statusChanged: true, cancelledCount: 0 });
    expect((await t.run((ctx) => ctx.db.get("equipment", shureId)))?.status).toBe("excluded");
    const shureHistory = await t.run((ctx) =>
      ctx.db
        .query("equipmentStatusChanges")
        .withIndex("by_equipment", (q) => q.eq("equipmentId", shureId))
        .collect(),
    );
    expect(shureHistory).toHaveLength(1);
    expect(shureHistory[0]).toMatchObject({
      fromStatus: "maintenance",
      toStatus: "excluded",
      problemReportId: excludeRep,
      reason: "Prijava problema: Kapsula mikrofona potpuno uništena.",
    });

    await expectAppError(
      asAdmin.mutation(api.problemReports.decide, { reportId: noActionRep, decision: "excluded" }),
      { code: "CONFLICT", reason: "already_processed" },
    );
    await expectAppError(
      asMarko.mutation(api.problemReports.decide, { reportId: excludeRep, decision: "no_action" }),
      { code: "FORBIDDEN" },
    );
    await expectAppError(
      asAdmin.mutation(api.problemReports.decide, { reportId: "bad", decision: "no_action" }),
      { code: "NOT_FOUND", message: "Prijava problema nije pronađena." },
    );
  });
});
