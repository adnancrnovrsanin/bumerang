/// <reference types="vite/client" />
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { registerPassword } from "@convex-dev/auth/components/password/test";
import { registerUsername } from "@convex-dev/auth/components/username/test";
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import type { EquipmentType } from "./lib/equipmentMeta";
import type { RentalState } from "./lib/occupancy";
import { formatReferenceNumber } from "./lib/reference";
import { addCalendarDays, belgradeDayStart, computeInspectionDueAt, slotToMs } from "./lib/time";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

async function setupWithRoles() {
  const t = convexTest(schema, modules);
  registerCore(t);
  registerPassword(t);
  registerUsername(t);

  const { userId: adminId } = await t.mutation(internal.seed.createAdmin, {
    username: "admin",
    password: "admin-lozinka",
    firstName: "Ana",
    lastName: "Petrović",
    email: "admin@etf.bg.ac.rs",
    phone: "+381601112233",
  });
  await t.mutation(api.users.register, {
    firstName: "Marko",
    lastName: "Marković",
    phone: "+381641234567",
    email: "mm210123d@student.etf.bg.ac.rs",
    username: "marko_m",
    password: "lozinka123",
  });

  const adminSignIn = await t.mutation(api.auth.signInWithUsernamePassword, {
    username: "admin",
    password: "admin-lozinka",
  });
  const userSignIn = await t.mutation(api.auth.signInWithUsernamePassword, {
    username: "marko_m",
    password: "lozinka123",
  });
  if (adminSignIn.status !== "complete" || userSignIn.status !== "complete") {
    throw new Error("sign-in failed");
  }
  const userId = (await t.withIdentity(sessionIdentity(userSignIn.tokens)).query(api.users.viewer, {}))!.id;
  return {
    t,
    adminId,
    userId,
    asAdmin: t.withIdentity(sessionIdentity(adminSignIn.tokens)),
    asUser: t.withIdentity(sessionIdentity(userSignIn.tokens)),
  };
}

async function storeBlob(
  t: Awaited<ReturnType<typeof setupWithRoles>>["t"],
  type: string,
  bytes = 128,
) {
  return await t.run(async (ctx) => ctx.storage.store(new Blob([new Uint8Array(bytes)], { type })));
}

describe("admin authz boundaries", () => {
  test("rejects signed-out and Korisnik callers on all admin operations", async () => {
    const { t, asUser } = await setupWithRoles();
    const today = belgradeDayStart(Date.now());
    const photoId = await storeBlob(t, "image/png");

    await expect(t.mutation(api.files.generateEquipmentUploadUrl, {})).rejects.toMatchObject({
      data: { code: "UNAUTHENTICATED" },
    });
    await expect(asUser.mutation(api.files.generateEquipmentUploadUrl, {})).rejects.toMatchObject({
      data: { code: "FORBIDDEN" },
    });
    await expect(asUser.query(api.dashboard.counters, { todayStartMs: today })).rejects.toMatchObject({
      data: { code: "FORBIDDEN" },
    });
    await expect(
      asUser.query(api.equipment.list, { todayStartMs: today, paginationOpts: { numItems: 10, cursor: null } }),
    ).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
    await expect(
      asUser.query(api.equipment.getDetail, { equipmentId: "invalid", todayStartMs: today }),
    ).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
    await expect(
      asUser.mutation(api.equipment.create, {
        name: "Kamera",
        type: "camera",
        description: "Opis",
        pricePerHour: 300,
        inspectionPeriodDays: 30,
        photoId,
      }),
    ).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
  });
});

describe("equipment.create and equipment.update", () => {
  test("creates equipment with QR code, Belgrade due date, and initial status history", async () => {
    const { t, asAdmin } = await setupWithRoles();
    const photoId = await storeBlob(t, "image/jpeg");

    const res = await asAdmin.mutation(api.equipment.create, {
      name: "Sony ZV-E10",
      type: "camera",
      description: "Bezogledalna kamera sa objektivom.",
      pricePerHour: 300,
      inspectionPeriodDays: 30,
      photoId,
    });
    expect(res.status).toBe("complete");
    if (res.status !== "complete") return;

    const detail = await asAdmin.query(api.equipment.getDetail, {
      equipmentId: res.equipmentId,
      todayStartMs: belgradeDayStart(Date.now()),
    });
    expect(detail?.equipment).toMatchObject({
      name: "Sony ZV-E10",
      type: "camera",
      status: "available",
      pricePerHour: 300,
      inspectionPeriodDays: 30,
    });
    expect(detail?.equipment.qrCode).toMatch(/^bumerang:eq:[0-9a-f]{16}$/);
    expect(detail?.statusHistory).toHaveLength(1);
    expect(detail?.statusHistory[0]).toMatchObject({
      toStatus: "available",
      reason: "dodavanje opreme",
      adminName: "Ana Petrović",
    });
    expect(detail?.statusHistory[0].fromStatus).toBeUndefined();
  });

  test("deletes invalid or orphaned uploaded blobs on create failure (review focus #2)", async () => {
    const { t, asAdmin } = await setupWithRoles();
    const badMimeId = await storeBlob(t, "image/webp");
    const badRes = await asAdmin.mutation(api.equipment.create, {
      name: "Mikrofon",
      type: "microphone",
      description: "Opis",
      pricePerHour: 200,
      inspectionPeriodDays: 30,
      photoId: badMimeId,
    });
    expect(badRes).toEqual({
      status: "error",
      errors: [{ field: "photo", message: "Fotografija mora biti JPG ili PNG, najviše 5 MB." }],
    });
    expect(await t.run(async (ctx) => ctx.db.system.get("_storage", badMimeId))).toBeNull();

    const validPhotoId = await storeBlob(t, "image/png");
    const priceFail = await asAdmin.mutation(api.equipment.create, {
      name: "Mikrofon",
      type: "microphone",
      description: "Opis",
      pricePerHour: 0,
      inspectionPeriodDays: 30,
      photoId: validPhotoId,
    });
    expect(priceFail).toEqual({
      status: "error",
      errors: [{ field: "pricePerHour", message: "Cena mora biti ceo broj veći od 0." }],
    });
    expect(await t.run(async (ctx) => ctx.db.system.get("_storage", validPhotoId))).toBeNull();
  });

  test("updates equipment keeping status/QR, recomputing due date from lastInspectionAt, and cleaning up photos", async () => {
    const { t, asAdmin } = await setupWithRoles();
    const firstPhoto = await storeBlob(t, "image/png");
    const created = await asAdmin.mutation(api.equipment.create, {
      name: "Stativ Manfrotto",
      type: "tripod",
      description: "Aluminijumski stativ.",
      pricePerHour: 150,
      inspectionPeriodDays: 30,
      photoId: firstPhoto,
    });
    if (created.status !== "complete") throw new Error("create failed");

    const fixedLastInspection = slotToMs({ year: 2026, month: 10, day: 1 }, 12);
    await t.run(async (ctx) => {
      await ctx.db.patch("equipment", created.equipmentId, {
        status: "maintenance",
        lastInspectionAt: fixedLastInspection,
        inspectionDueAt: computeInspectionDueAt(fixedLastInspection, 30),
      });
    });
    const before = await t.run(async (ctx) => ctx.db.get("equipment", created.equipmentId));

    // Failed update with new photo must delete only the new blob and keep existing photo
    const rejectedNewPhoto = await storeBlob(t, "image/jpeg");
    const failedUpdate = await asAdmin.mutation(api.equipment.update, {
      equipmentId: created.equipmentId,
      name: "Stativ Manfrotto Pro",
      type: "tripod",
      description: "Opis",
      pricePerHour: 150,
      inspectionPeriodDays: 400,
      photoId: rejectedNewPhoto,
    });
    expect(failedUpdate.status).toBe("error");
    expect(await t.run(async (ctx) => ctx.db.system.get("_storage", rejectedNewPhoto))).toBeNull();
    expect(await t.run(async (ctx) => ctx.db.system.get("_storage", firstPhoto))).not.toBeNull();

    // Valid update replacing photo and changing inspectionPeriodDays
    const secondPhoto = await storeBlob(t, "image/jpeg");
    const okUpdate = await asAdmin.mutation(api.equipment.update, {
      equipmentId: created.equipmentId,
      name: "Stativ Manfrotto Pro",
      type: "tripod",
      description: "Poboljšani opis.",
      pricePerHour: 200,
      inspectionPeriodDays: 45,
      photoId: secondPhoto,
    });
    expect(okUpdate).toEqual({ status: "complete" });

    const after = await t.run(async (ctx) => ctx.db.get("equipment", created.equipmentId));
    expect(after?.status).toBe("maintenance");
    expect(after?.qrCode).toBe(before?.qrCode);
    expect(after?.inspectionDueAt).toBe(computeInspectionDueAt(fixedLastInspection, 45));
    expect(await t.run(async (ctx) => ctx.db.system.get("_storage", firstPhoto))).toBeNull();
    expect(await t.run(async (ctx) => ctx.db.system.get("_storage", secondPhoto))).not.toBeNull();
  });
});

describe("equipment.list, getDetail, and dashboard.counters", () => {
  test("returns null for malformed equipmentId (review focus #3)", async () => {
    const { asAdmin } = await setupWithRoles();
    expect(
      await asAdmin.query(api.equipment.getDetail, {
        equipmentId: "not-a-convex-id",
        todayStartMs: belgradeDayStart(Date.now()),
      }),
    ).toBeNull();
  });

  test("filters, paginates, counts new reports, and restricts inspectionsDue to available items (review focus #5)", async () => {
    const { t, asAdmin, adminId, userId } = await setupWithRoles();
    const today = belgradeDayStart(slotToMs({ year: 2026, month: 12, day: 6 }, 12));
    const p1 = await storeBlob(t, "image/png");
    const p2 = await storeBlob(t, "image/png");
    const p3 = await storeBlob(t, "image/png");
    const reportPhoto = await storeBlob(t, "image/jpeg");

    const eq1 = await t.run(async (ctx) =>
      ctx.db.insert("equipment", {
        name: "Alpha Kamera",
        type: "camera",
        description: "Kamera A",
        pricePerHour: 300,
        inspectionPeriodDays: 30,
        photoId: p1,
        status: "available",
        qrCode: "bumerang:eq:1111111111111111",
        lastInspectionAt: addCalendarDays(today, -35),
        inspectionDueAt: addCalendarDays(today, -5),
      }),
    );
    const eq2 = await t.run(async (ctx) =>
      ctx.db.insert("equipment", {
        name: "Beta Mikrofon",
        type: "microphone",
        description: "Mikrofon B",
        pricePerHour: 150,
        inspectionPeriodDays: 30,
        photoId: p2,
        status: "maintenance",
        qrCode: "bumerang:eq:2222222222222222",
        lastInspectionAt: addCalendarDays(today, -40),
        inspectionDueAt: addCalendarDays(today, -10),
      }),
    );
    await t.run(async (ctx) => {
      await ctx.db.insert("equipment", {
        name: "Gamma Stativ",
        type: "tripod",
        description: "Stativ G",
        pricePerHour: 100,
        inspectionPeriodDays: 60,
        photoId: p3,
        status: "available",
        qrCode: "bumerang:eq:3333333333333333",
        lastInspectionAt: addCalendarDays(today, -10),
        inspectionDueAt: addCalendarDays(today, 50),
      });
      const rentalId = await ctx.db.insert("rentals", {
        userId,
        equipmentId: eq1,
        state: "active",
        number: 1,
        reservedStart: today - 7_200_000,
        reservedEnd: today - 3_600_000,
        pricePerHour: 300,
        referenceNumber: "97 48-2026-0001",
        actualStart: today - 7_200_000,
        overdueSince: today - 3_600_000,
      });
      await ctx.db.insert("problemReports", {
        userId,
        equipmentId: eq1,
        rentalId,
        description: "Oštećen poklopac objektiva.",
        photoId: reportPhoto,
        status: "new",
      });
      await ctx.db.insert("problemReports", {
        userId,
        equipmentId: eq1,
        rentalId,
        description: "Ranija obrađena prijava.",
        photoId: reportPhoto,
        status: "processed",
        decision: "no_action",
        processedBy: adminId,
        processedAt: today - 1000,
      });
      await ctx.db.insert("inspections", {
        equipmentId: eq1,
        outcome: "ok",
        note: "Sve ispravno.",
        adminId,
      });
    });

    // Pagination & default name order
    const page1 = await asAdmin.query(api.equipment.list, {
      todayStartMs: today,
      paginationOpts: { numItems: 2, cursor: null },
    });
    expect(page1.page.map((r) => r.name)).toEqual(["Alpha Kamera", "Beta Mikrofon"]);
    expect(page1.page[0].newReportsCount).toBe(1);
    expect(page1.page[0].inspectionState).toEqual({ kind: "overdue", daysOverdue: 5 });
    expect(page1.page[1].inspectionState).toEqual({ kind: "notApplicable" });
    expect(page1.isDone).toBe(false);

    const page2 = await asAdmin.query(api.equipment.list, {
      todayStartMs: today,
      paginationOpts: { numItems: 2, cursor: page1.continueCursor },
    });
    expect(page2.page.map((r) => r.name)).toEqual(["Gamma Stativ"]);

    // Filter by type + status
    const filtered = await asAdmin.query(api.equipment.list, {
      type: "microphone",
      status: "maintenance",
      todayStartMs: today,
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(filtered.page.map((r) => r._id)).toEqual([eq2]);

    // Detail includes admin names on inspections and reporter names on problemReports
    const detail = await asAdmin.query(api.equipment.getDetail, {
      equipmentId: eq1,
      todayStartMs: today,
    });
    expect(detail?.inspections[0]).toMatchObject({ outcome: "ok", adminName: "Ana Petrović" });
    expect(detail?.problemReports).toHaveLength(2);
    expect(detail?.problemReports[0].reporterName).toBe("Marko Marković");
    expect(detail?.rentalSummary.active?.userName).toBe("Marko Marković");

    // Counters: eq2 is maintenance so inspectionsDue is 1 (not 2)
    expect(await asAdmin.query(api.dashboard.counters, { todayStartMs: today })).toEqual({
      inspectionsDue: 1,
      newReports: 1,
      overdueRentals: 1,
    });
  });
});

const LIFECYCLE_MON = { year: 2026, month: 12, day: 7 };
const LIFECYCLE_TUE = { year: 2026, month: 12, day: 8 };
const atLifecycle = (h: number, m = 0, d = LIFECYCLE_MON) => slotToMs(d, h, m);

async function expectAppError(promise: Promise<unknown>, data: Record<string, unknown>) {
  await expect(promise).rejects.toMatchObject({ data });
}

let lifecycleRentalSeq = 8000;

async function setupLifecycleFixture() {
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
  const asIvana = t.withIdentity(sessionIdentity(ivanaSignIn.tokens));

  const [adminViewer, markoViewer, ivanaViewer] = await Promise.all([
    asAdmin.query(api.users.viewer, {}),
    asMarko.query(api.users.viewer, {}),
    asIvana.query(api.users.viewer, {}),
  ]);
  if (adminViewer === null || markoViewer === null || ivanaViewer === null) {
    throw new Error("viewer lookup failed");
  }

  const today = belgradeDayStart(slotToMs(LIFECYCLE_MON, 0));
  const photoId = await storeBlob(t, "image/jpeg");

  const ids = await t.run(async (ctx) => {
    const insertEquipment = (
      name: string,
      type: EquipmentType,
      status: "available" | "maintenance" | "excluded",
      qrCode: string,
    ) =>
      ctx.db.insert("equipment", {
        name,
        type,
        description: `${name} opis.`,
        pricePerHour: 450,
        status,
        qrCode,
        photoId,
        inspectionPeriodDays: 60,
        lastInspectionAt: today - 86_400_000,
        inspectionDueAt: addCalendarDays(today, 59),
      });

    const sonyId = await insertEquipment(
      "Sony Alpha A7 IV",
      "camera",
      "available",
      "bumerang:eq:lc0000000001",
    );
    const shureId = await insertEquipment(
      "Shure SM7B",
      "microphone",
      "maintenance",
      "bumerang:eq:lc0000000002",
    );
    return { sonyId, shureId };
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
  }) {
    const number = ++lifecycleRentalSeq;
    return await t.run(async (ctx) =>
      ctx.db.insert("rentals", {
        ...data,
        number,
        referenceNumber: formatReferenceNumber(2026, number),
      }),
    );
  }

  async function getEquipment(id: Id<"equipment">) {
    const row = await t.run(async (ctx) => ctx.db.get("equipment", id));
    if (row === null) {
      throw new Error(`Missing equipment ${id}`);
    }
    return row;
  }

  async function getRental(id: Id<"rentals">) {
    const row = await t.run(async (ctx) => ctx.db.get("rentals", id));
    if (row === null) {
      throw new Error(`Missing rental ${id}`);
    }
    return row;
  }

  const statusChangesOf = (equipmentId: Id<"equipment">) =>
    t.run((ctx) =>
      ctx.db
        .query("equipmentStatusChanges")
        .withIndex("by_equipment", (q) => q.eq("equipmentId", equipmentId))
        .collect(),
    );

  const inspectionsOf = (equipmentId: Id<"equipment">) =>
    t.run((ctx) =>
      ctx.db
        .query("inspections")
        .withIndex("by_equipment", (q) => q.eq("equipmentId", equipmentId))
        .collect(),
    );

  const notificationsOf = (userId: Id<"users">) =>
    t.run((ctx) =>
      ctx.db
        .query("notifications")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .collect(),
    );

  return {
    t,
    asAdmin,
    asMarko,
    asIvana,
    adminId: adminViewer.id,
    markoId: markoViewer.id,
    ivanaId: ivanaViewer.id,
    ...ids,
    insertRental,
    getEquipment,
    getRental,
    statusChangesOf,
    inspectionsOf,
    notificationsOf,
  };
}

describe("W9 equipment.getStatusChangePreview and equipment.changeStatus", () => {
  test("getStatusChangePreview counts reservations, sorts first 5, reports active holder, handles null and auth", async () => {
    const { asAdmin, asMarko, sonyId, ivanaId, markoId, insertRental } =
      await setupLifecycleFixture();

    await insertRental({
      userId: ivanaId,
      equipmentId: sonyId,
      state: "active",
      reservedStart: atLifecycle(8),
      reservedEnd: atLifecycle(12),
      actualStart: atLifecycle(8),
      pricePerHour: 450,
    });
    for (const hour of [18, 16, 14, 12, 10, 8]) {
      await insertRental({
        userId: markoId,
        equipmentId: sonyId,
        state: "reserved",
        reservedStart: atLifecycle(hour, 0, LIFECYCLE_TUE),
        reservedEnd: atLifecycle(hour + 1, 0, LIFECYCLE_TUE),
        pricePerHour: 450,
      });
    }

    const preview = await asAdmin.query(api.equipment.getStatusChangePreview, {
      equipmentId: sonyId,
    });
    expect(preview).toMatchObject({
      equipment: { _id: sonyId, name: "Sony Alpha A7 IV", status: "available" },
      activeRental: { userName: "Ivana Ilić", reservedEnd: atLifecycle(12) },
      reservedToCancel: { total: 6 },
    });
    expect(preview?.reservedToCancel.items.map((i) => i.reservedStart)).toEqual(
      [8, 10, 12, 14, 16].map((h) => atLifecycle(h, 0, LIFECYCLE_TUE)),
    );
    expect(preview?.reservedToCancel.items[0].userName).toBe("Marko Petrović");
    expect(
      await asAdmin.query(api.equipment.getStatusChangePreview, { equipmentId: "bad" }),
    ).toBeNull();
    await expectAppError(
      asMarko.query(api.equipment.getStatusChangePreview, { equipmentId: sonyId }),
      { code: "FORBIDDEN" },
    );
  });

  test("changeStatus withdraws Dostupna (cancels all Rezervisano incl. started term, notifies, keeps active rental untouched)", async () => {
    const { asAdmin, sonyId, ivanaId, markoId, insertRental, getEquipment, getRental, statusChangesOf, notificationsOf, adminId } =
      await setupLifecycleFixture();

    const activeId = await insertRental({
      userId: ivanaId,
      equipmentId: sonyId,
      state: "active",
      reservedStart: atLifecycle(8),
      reservedEnd: atLifecycle(12),
      actualStart: atLifecycle(8),
      pricePerHour: 450,
    });
    const startedId = await insertRental({
      userId: markoId,
      equipmentId: sonyId,
      state: "reserved",
      reservedStart: atLifecycle(7),
      reservedEnd: atLifecycle(9),
      pricePerHour: 450,
    });
    const futureId = await insertRental({
      userId: markoId,
      equipmentId: sonyId,
      state: "reserved",
      reservedStart: atLifecycle(10, 0, LIFECYCLE_TUE),
      reservedEnd: atLifecycle(11, 0, LIFECYCLE_TUE),
      pricePerHour: 450,
    });

    const res = await asAdmin.mutation(api.equipment.changeStatus, {
      equipmentId: sonyId,
      toStatus: "maintenance",
      reason: "  Kvar na stabilizatoru objektiva  ",
    });
    expect(res).toEqual({ cancelledCount: 2 });

    expect((await getEquipment(sonyId)).status).toBe("maintenance");
    expect((await getRental(activeId)).state).toBe("active");
    for (const id of [startedId, futureId]) {
      expect(await getRental(id)).toMatchObject({
        state: "cancelled",
        cancelReason: "equipment_withdrawn",
      });
    }

    const history = await statusChangesOf(sonyId);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      fromStatus: "available",
      toStatus: "maintenance",
      reason: "Kvar na stabilizatoru objektiva",
      adminId,
    });

    for (const userId of [markoId, ivanaId]) {
      const cancelled = (await notificationsOf(userId)).filter(
        (n) => n.type === "reservation_cancelled",
      );
      // Ivana holds an active rental, so only Marko has reserved rows to cancel.
      expect(cancelled).toHaveLength(userId === markoId ? 2 : 0);
    }
  });

  test("changeStatus returning to Dostupna writes ok inspection and updates inspection dates", async () => {
    const { asAdmin, shureId, getEquipment, inspectionsOf, statusChangesOf, adminId } =
      await setupLifecycleFixture();

    const reason = "Zamenjen XLR kabl i testiran zvuk.";
    const before = Date.now();
    const res = await asAdmin.mutation(api.equipment.changeStatus, {
      equipmentId: shureId,
      toStatus: "available",
      reason,
    });
    const after = Date.now();
    expect(res).toEqual({ cancelledCount: 0 });

    const equipment = await getEquipment(shureId);
    expect(equipment.status).toBe("available");
    expect(equipment.lastInspectionAt).toBeGreaterThanOrEqual(before);
    expect(equipment.lastInspectionAt).toBeLessThanOrEqual(after);
    expect(equipment.inspectionDueAt).toBe(
      computeInspectionDueAt(equipment.lastInspectionAt, equipment.inspectionPeriodDays),
    );

    const inspections = await inspectionsOf(shureId);
    expect(inspections).toHaveLength(1);
    expect(inspections[0]).toMatchObject({ outcome: "ok", note: reason, adminId });

    const history = await statusChangesOf(shureId);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      fromStatus: "maintenance",
      toStatus: "available",
      reason,
      adminId,
      inspectionId: inspections[0]._id,
    });
  });

  test("changeStatus maintenance <-> excluded writes history with 0 cancellations, and rejects invalid inputs", async () => {
    const { asAdmin, asMarko, shureId, statusChangesOf } = await setupLifecycleFixture();

    const res = await asAdmin.mutation(api.equipment.changeStatus, {
      equipmentId: shureId,
      toStatus: "excluded",
      reason: "Trajno oštećena kapsula mikrofona.",
    });
    expect(res).toEqual({ cancelledCount: 0 });

    const history = await statusChangesOf(shureId);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ fromStatus: "maintenance", toStatus: "excluded" });

    await expectAppError(
      asAdmin.mutation(api.equipment.changeStatus, {
        equipmentId: shureId,
        toStatus: "excluded",
        reason: "Isti status",
      }),
      { code: "CONFLICT", reason: "same_status" },
    );
    await expectAppError(
      asAdmin.mutation(api.equipment.changeStatus, {
        equipmentId: shureId,
        toStatus: "available",
        reason: "krat",
      }),
      { code: "CONFLICT", reason: "invalid_reason", field: "reason" },
    );
    await expectAppError(
      asAdmin.mutation(api.equipment.changeStatus, {
        equipmentId: "nope",
        toStatus: "available",
        reason: "Validan razlog",
      }),
      { code: "NOT_FOUND", message: "Oprema nije pronađena." },
    );
    await expectAppError(
      asMarko.mutation(api.equipment.changeStatus, {
        equipmentId: shureId,
        toStatus: "available",
        reason: "Validan razlog",
      }),
      { code: "FORBIDDEN" },
    );
  });
});
