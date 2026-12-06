/// <reference types="vite/client" />
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { registerPassword } from "@convex-dev/auth/components/password/test";
import { registerUsername } from "@convex-dev/auth/components/username/test";
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { api, internal } from "./_generated/api";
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
