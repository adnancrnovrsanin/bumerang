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

const MON = { year: 2026, month: 12, day: 7 };
const at = (h: number, m = 0, d = MON) => slotToMs(d, h, m);

let syntheticRentalSeq = 7500;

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
  const photoId = await t.run(async (ctx) =>
    ctx.storage.store(new Blob([new Uint8Array(64)], { type: "image/jpeg" })),
  );

  const ids = await t.run(async (ctx) => {
    const insertEquipment = (
      name: string,
      type: EquipmentType,
      status: "available" | "maintenance" | "excluded",
      dueOffsetDays: number,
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
        lastInspectionAt: addCalendarDays(today, dueOffsetDays - 60),
        inspectionDueAt: addCalendarDays(today, dueOffsetDays),
      });

    const sonyId = await insertEquipment(
      "Sony Alpha A7 IV",
      "camera",
      "available",
      -6,
      "bumerang:eq:in0000000001",
    );
    const rodeId = await insertEquipment(
      "Rode Wireless Pro",
      "microphone",
      "available",
      -2,
      "bumerang:eq:in0000000002",
    );
    const macbookId = await insertEquipment(
      "MacBook Pro 14 M3",
      "laptop",
      "available",
      3,
      "bumerang:eq:in0000000003",
    );
    const canonId = await insertEquipment(
      "Canon EOS R6 Mark II",
      "camera",
      "available",
      25,
      "bumerang:eq:in0000000004",
    );
    const shureId = await insertEquipment(
      "Shure SM7B",
      "microphone",
      "maintenance",
      -10,
      "bumerang:eq:in0000000005",
    );
    return { sonyId, rodeId, macbookId, canonId, shureId };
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
    overdueSince?: number;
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

  // Queue fixture: Rode held by Ivana (overdue), MacBook held by Marko (on time).
  const overdueSince = at(8);
  const rodeRentalId = await insertRental({
    userId: ivanaViewer.id,
    equipmentId: ids.rodeId,
    state: "active",
    reservedStart: at(9),
    reservedEnd: at(11),
    actualStart: at(9),
    pricePerHour: 450,
    overdueSince,
  });
  const macbookRentalId = await insertRental({
    userId: markoViewer.id,
    equipmentId: ids.macbookId,
    state: "active",
    reservedStart: at(9),
    reservedEnd: at(18),
    actualStart: at(9),
    pricePerHour: 450,
  });

  return {
    t,
    asAdmin,
    asMarko,
    adminId: adminViewer.id,
    markoId: markoViewer.id,
    ivanaId: ivanaViewer.id,
    today,
    ...ids,
    rodeRentalId,
    macbookRentalId,
    insertRental,
    getEquipment,
    getRental,
    statusChangesOf,
    inspectionsOf,
    notificationsOf,
  };
}

describe("W10 inspections.listQueue, getPreview, and record", () => {
  test("listQueue splits overdue and dueSoon in order, attaches active/overdue holders, excludes unavailable and >7d", async () => {
    const { asAdmin, today } = await setupFixture();

    const queue = await asAdmin.query(api.inspections.listQueue, { todayStartMs: today });
    expect(queue.overdue.map((i) => i.name)).toEqual(["Sony Alpha A7 IV", "Rode Wireless Pro"]);
    expect(queue.overdue[0].activeRental).toBeNull();
    expect(queue.overdue[1].activeRental).toMatchObject({
      userName: "Ivana Ilić",
      overdueSince: expect.any(Number),
    });
    expect(queue.dueSoon.map((i) => i.name)).toEqual(["MacBook Pro 14 M3"]);
    expect(queue.dueSoon[0].activeRental).toMatchObject({
      userName: "Marko Petrović",
      overdueSince: null,
    });
    expect(queue.overdue[0].inspectionState).toEqual({ kind: "overdue", daysOverdue: 6 });
  });

  test("getPreview returns equipment state, holder, and reservedToCancel; null on unknown id", async () => {
    const { asAdmin, sonyId, markoId, ivanaId, today, insertRental } = await setupFixture();

    for (const userId of [markoId, ivanaId]) {
      await insertRental({
        userId,
        equipmentId: sonyId,
        state: "reserved",
        reservedStart: at(9, 0, { year: 2026, month: 12, day: 8 }),
        reservedEnd: at(10, 0, { year: 2026, month: 12, day: 8 }),
        pricePerHour: 450,
      });
    }

    const preview = await asAdmin.query(api.inspections.getPreview, {
      equipmentId: sonyId,
      todayStartMs: today,
    });
    expect(preview).toMatchObject({
      equipment: {
        _id: sonyId,
        status: "available",
        inspectionState: { kind: "overdue", daysOverdue: 6 },
      },
      activeRental: null,
      reservedToCancel: { total: 2 },
    });
    expect(
      await asAdmin.query(api.inspections.getPreview, { equipmentId: "bad", todayStartMs: today }),
    ).toBeNull();
  });

  test("record ok logs inspection with optional note and shifts lastInspectionAt and inspectionDueAt", async () => {
    const { asAdmin, sonyId, adminId, getEquipment, inspectionsOf, statusChangesOf } =
      await setupFixture();

    const before = Date.now();
    const res = await asAdmin.mutation(api.inspections.record, {
      equipmentId: sonyId,
      outcome: "ok",
      note: "  ",
    });
    const after = Date.now();
    expect(res.cancelledCount).toBe(0);

    const equipment = await getEquipment(sonyId);
    expect(equipment.status).toBe("available");
    expect(equipment.lastInspectionAt).toBeGreaterThanOrEqual(before);
    expect(equipment.lastInspectionAt).toBeLessThanOrEqual(after);
    expect(equipment.inspectionDueAt).toBe(res.nextDueAt);
    expect(res.nextDueAt).toBe(
      computeInspectionDueAt(equipment.lastInspectionAt, equipment.inspectionPeriodDays),
    );

    const inspections = await inspectionsOf(sonyId);
    expect(inspections).toHaveLength(1);
    expect(inspections[0]).toMatchObject({ outcome: "ok", adminId });
    expect(inspections[0].note).toBeUndefined();
    expect(await statusChangesOf(sonyId)).toHaveLength(0);
  });

  test("record maintenance/excluded atomically updates dates, changes status with inspectionId, cancels Rezervisano, and notifies", async () => {
    const { asAdmin, sonyId, adminId, markoId, ivanaId, getEquipment, getRental, statusChangesOf, inspectionsOf, notificationsOf, insertRental } =
      await setupFixture();

    const reservations = [];
    for (const userId of [markoId, ivanaId]) {
      reservations.push(
        await insertRental({
          userId,
          equipmentId: sonyId,
          state: "reserved",
          reservedStart: at(10, 0, { year: 2026, month: 12, day: 8 }),
          reservedEnd: at(12, 0, { year: 2026, month: 12, day: 8 }),
          pricePerHour: 450,
        }),
      );
    }

    const res = await asAdmin.mutation(api.inspections.record, {
      equipmentId: sonyId,
      outcome: "maintenance",
      note: "  Ne radi autofokus objektiva.  ",
    });
    expect(res.cancelledCount).toBe(2);

    const equipment = await getEquipment(sonyId);
    expect(equipment.status).toBe("maintenance");
    expect(equipment.inspectionDueAt).toBe(res.nextDueAt);

    const history = await statusChangesOf(sonyId);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      inspectionId: res.inspectionId,
      fromStatus: "available",
      toStatus: "maintenance",
      reason: "Ne radi autofokus objektiva.",
      adminId,
    });

    const inspections = await inspectionsOf(sonyId);
    expect(inspections).toHaveLength(1);
    expect(inspections[0]).toMatchObject({
      _id: res.inspectionId,
      outcome: "maintenance",
      note: "Ne radi autofokus objektiva.",
      adminId,
    });

    for (const id of reservations) {
      expect(await getRental(id)).toMatchObject({
        state: "cancelled",
        cancelReason: "equipment_withdrawn",
      });
    }
    for (const userId of [markoId, ivanaId]) {
      const cancelled = (await notificationsOf(userId)).filter(
        (n) => n.type === "reservation_cancelled",
      );
      expect(cancelled).toHaveLength(1);
    }
  });

  test("record rejects equipment_in_use, not_available, invalid_note, NOT_FOUND, and non-admin", async () => {
    const { asAdmin, asMarko, sonyId, rodeId, shureId } = await setupFixture();

    await expectAppError(
      asAdmin.mutation(api.inspections.record, {
        equipmentId: rodeId,
        outcome: "ok",
        note: "",
      }),
      { code: "CONFLICT", reason: "equipment_in_use" },
    );
    await expectAppError(
      asAdmin.mutation(api.inspections.record, {
        equipmentId: shureId,
        outcome: "ok",
        note: "",
      }),
      { code: "CONFLICT", reason: "not_available" },
    );
    await expectAppError(
      asAdmin.mutation(api.inspections.record, {
        equipmentId: sonyId,
        outcome: "excluded",
        note: "krat",
      }),
      { code: "CONFLICT", reason: "invalid_note", field: "note" },
    );
    await expectAppError(
      asAdmin.mutation(api.inspections.record, {
        equipmentId: "nope",
        outcome: "ok",
        note: "",
      }),
      { code: "NOT_FOUND", message: "Oprema nije pronađena." },
    );
    await expectAppError(
      asMarko.mutation(api.inspections.record, {
        equipmentId: sonyId,
        outcome: "ok",
        note: "",
      }),
      { code: "FORBIDDEN" },
    );
  });
});
