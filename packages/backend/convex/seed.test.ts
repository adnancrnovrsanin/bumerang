/// <reference types="vite/client" />
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { registerPassword } from "@convex-dev/auth/components/password/test";
import { registerUsername } from "@convex-dev/auth/components/username/test";
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import { EQUIPMENT_TYPES } from "./lib/equipmentMeta";
import { isValidModel97Reference } from "./lib/reference";
import { belgradeDurationHours, evaluateBookingEligibility } from "./lib/reservationRules";
import { seedEquipmentPngBytes } from "./lib/seedAssets";
import { belgradeDayStart } from "./lib/time";
import schema from "./schema";
import { runTick } from "./timeEngine";

const modules = import.meta.glob("./**/*.ts");

function setup() {
  const t = convexTest(schema, modules);
  registerCore(t);
  registerPassword(t);
  registerUsername(t);
  return t;
}

describe("counters.nextReferenceNumber", () => {
  test("increments atomically per year and returns valid MOD 97 references", async () => {
    const t = setup();
    const first = await t.mutation(internal.counters.nextReferenceNumber, { year: 2026 });
    const second = await t.mutation(internal.counters.nextReferenceNumber, { year: 2026 });
    const nextYear = await t.mutation(internal.counters.nextReferenceNumber, { year: 2027 });

    expect(first.number).toBe(1);
    expect(second.number).toBe(2);
    expect(nextYear.number).toBe(1);
    expect(first.referenceNumber).toMatch(/^97 \d{2}-2026-0001$/);
    expect(second.referenceNumber).toMatch(/^97 \d{2}-2026-0002$/);
    expect(isValidModel97Reference(first.referenceNumber)).toBe(true);
    expect(isValidModel97Reference(second.referenceNumber)).toBe(true);
  });
});

describe("seed.seedDev", () => {
  test("populates all required domain entities idempotently with valid PNGs and signable admin", async () => {
    const t = setup();
    const first = await t.action(internal.seed.seedDev, {});
    expect(first).toEqual({
      adminCreated: true,
      usersCreated: 3,
      equipmentCreated: 12,
      pickupPointCreated: true,
      rentalsCreated: 10,
      notificationsCreated: 1,
      inspectionsCreated: 1,
      problemReportsCreated: 3,
    });

    // Seeded admin signs in and inspects seeded data
    const signIn = await t.mutation(api.auth.signInWithUsernamePassword, {
      username: "admin",
      password: "admin1234",
    });
    if (signIn.status !== "complete") throw new Error("admin sign-in failed");
    const asAdmin = t.withIdentity(sessionIdentity(signIn.tokens));

    const today = belgradeDayStart(Date.now());
    const list = await asAdmin.query(api.equipment.list, {
      todayStartMs: today,
      paginationOpts: { numItems: 25, cursor: null },
    });
    expect(list.page).toHaveLength(12);
    expect(new Set(list.page.map((e) => e.type)).size).toBe(6);
    expect(new Set(list.page.map((e) => e.status)).size).toBe(3);
    expect(list.page.filter((e) => e.inspectionState.kind === "overdue")).toHaveLength(2);
    expect(list.page.filter((e) => e.inspectionState.kind === "dueSoon")).toHaveLength(1);
    expect(list.page.find((e) => e.name === "Shure MV7")).toMatchObject({
      type: "microphone",
      pricePerHour: 240,
      status: "available",
    });
    expect(list.page.find((e) => e.name === "Zoom H1n")).toMatchObject({
      type: "microphone",
      pricePerHour: 120,
      status: "available",
    });
    expect(await asAdmin.query(api.dashboard.counters, { todayStartMs: today })).toMatchObject({
      inspectionsDue: 2,
      newReports: 2,
      overdueRentals: 1,
    });

    const seededRentals = await t.run(async (ctx) => ctx.db.query("rentals").collect());
    expect(seededRentals).toHaveLength(10);
    for (const r of seededRentals) {
      expect(isValidModel97Reference(r.referenceNumber)).toBe(true);
    }
    expect(seededRentals.filter((r) => r.state === "reserved")).toHaveLength(3);
    expect(seededRentals.filter((r) => r.state === "active")).toHaveLength(1);
    expect(seededRentals.filter((r) => r.state === "completed")).toHaveLength(3);
    expect(seededRentals.filter((r) => r.state === "closed")).toHaveLength(1);
    expect(seededRentals.filter((r) => r.state === "cancelled")).toHaveLength(1);
    expect(seededRentals.filter((r) => r.state === "expired")).toHaveLength(1);
    const earlyCompleted = seededRentals.find((r) => r.number === 9003);
    expect(earlyCompleted).toBeDefined();
    expect(earlyCompleted?.state).toBe("completed");
    expect(earlyCompleted?.actualEnd).toBeLessThan(earlyCompleted!.reservedEnd);
    expect(earlyCompleted?.paymentStatus).toBe("unpaid");
    expect(earlyCompleted?.amount).toBeGreaterThan(0);

    const overdueActive = seededRentals.find((r) => r.state === "active");
    expect(overdueActive?.overdueSince).toBe(overdueActive?.reservedEnd);

    const markoRodeRes = seededRentals.find((r) => r.number === 9005);
    expect(markoRodeRes).toMatchObject({ state: "reserved", pricePerHour: 180 });
    expect(belgradeDurationHours(markoRodeRes!.reservedStart, markoRodeRes!.reservedEnd)).toBe(2);

    const jelenaOldUnpaid = seededRentals.find((r) => r.number === 9006);
    expect(jelenaOldUnpaid).toMatchObject({
      state: "completed",
      paymentStatus: "unpaid",
      amount: 240,
      pricePerHour: 120,
    });
    expect(
      evaluateBookingEligibility({
        activeRentals: [],
        unpaidRentals: [jelenaOldUnpaid!],
        reservedRentals: [],
        todayStartMs: today,
        referenceMs: Date.now(),
      }),
    ).toEqual({
      reason: "user_unpaid_blocked",
      message:
        "Imaš neplaćeno iznajmljivanje starije od 7 dana (240 din). Plati ga da bi rezervisao.",
    });

    const returnedPaid = seededRentals.find((r) => r.number === 9007)!;
    expect(returnedPaid).toMatchObject({
      state: "completed",
      paymentStatus: "paid",
      paymentMethod: "card",
      amount: 975,
    });
    expect(returnedPaid.actualEnd! - returnedPaid.reservedEnd).toBe(10 * 60_000);
    expect(returnedPaid.returnPhotoIds).toHaveLength(2);
    expect(returnedPaid.paidAt).toBeGreaterThan(returnedPaid.actualEnd!);

    const closedPaid = seededRentals.find((r) => r.number === 9008)!;
    expect(closedPaid).toMatchObject({
      state: "closed",
      paymentStatus: "paid",
      paymentMethod: "invoice",
      amount: 1470,
    });
    expect(closedPaid.closeNote).toBe(
      "Oprema je vraćena 90 minuta posle rezervisanog termina; uplata je evidentirana po predračunu.",
    );
    expect(closedPaid.closedBy).toBeDefined();
    expect(closedPaid.paidAt).toBeGreaterThan(closedPaid.reservedEnd);

    const cancelled = seededRentals.find((r) => r.number === 9009)!;
    expect(cancelled).toMatchObject({ state: "cancelled", cancelReason: "user" });
    expect(cancelled.reservedStart).toBeGreaterThan(Date.now());

    const expired = seededRentals.find((r) => r.number === 9010)!;
    expect(expired.state).toBe("expired");
    expect(expired.actualStart).toBeUndefined();
    expect(expired.actualEnd).toBeUndefined();

    const seededNotifications = await t.run(async (ctx) => {
      const rows = await ctx.db.query("notifications").collect();
      const users = await ctx.db.query("users").collect();
      return { rows, markoId: users.find((u) => u.username === "marko_p")?._id };
    });
    expect(seededNotifications.rows).toHaveLength(1);
    expect(seededNotifications.rows[0]).toMatchObject({
      type: "reservation_expired",
      title: "Rezervacija je istekla",
      rentalId: expired._id,
      userId: seededNotifications.markoId,
    });

    // Every equipment item has a valid PNG in _storage and at least one status-history row
    const storageCheck = await t.run(async (ctx) => {
      const items = await ctx.db.query("equipment").collect();
      const validPhotos = [];
      for (const item of items) {
        const meta = await ctx.db.system.get("_storage", item.photoId);
        const history = await ctx.db
          .query("equipmentStatusChanges")
          .withIndex("by_equipment", (q) => q.eq("equipmentId", item._id))
          .collect();
        validPhotos.push({ contentType: meta?.contentType, size: meta?.size ?? 0, historyCount: history.length });
      }
      const pickup = await ctx.db
        .query("pickupPoints")
        .withIndex("by_qrCode", (q) => q.eq("qrCode", "bumerang:place:etf-lab-1"))
        .unique();
      const users = await ctx.db.query("users").collect();
      return { validPhotos, pickup, usernames: users.map((u) => u.username).sort() };
    });
    expect(storageCheck.pickup?.qrCode).toBe("bumerang:place:etf-lab-1");
    expect(storageCheck.usernames).toEqual(["admin", "ivana_i", "jelena_j", "marko_p"]);
    for (const p of storageCheck.validPhotos) {
      expect(p.contentType).toBe("image/png");
      expect(p.size).toBeGreaterThan(0);
      expect(p.historyCount).toBeGreaterThanOrEqual(1);
    }

    // S7 seeded inspection and problem reports
    const s7Check = await t.run(async (ctx) => {
      const items = await ctx.db.query("equipment").collect();
      const canon = items.find((e) => e.name === "Canon EOS R6 Mark II")!;
      const sony = items.find((e) => e.name === "Sony Alpha A7 IV")!;
      const manfrotto = items.find((e) => e.name === "Manfrotto 055XPRO3")!;
      const canonInspections = await ctx.db
        .query("inspections")
        .withIndex("by_equipment", (q) => q.eq("equipmentId", canon._id))
        .collect();
      const reports = await ctx.db.query("problemReports").collect();
      return { canon, sony, manfrotto, canonInspections, reports };
    });
    expect(s7Check.canonInspections).toHaveLength(1);
    expect(s7Check.canonInspections[0]).toMatchObject({
      outcome: "ok",
      note: "Oprema je na mestu, ispravna, baterije i SD kartice su u torbi.",
    });
    expect(s7Check.reports).toHaveLength(3);
    const r9001 = seededRentals.find((r) => r.number === 9001)!;
    const r9003 = seededRentals.find((r) => r.number === 9003)!;
    const r9006 = seededRentals.find((r) => r.number === 9006)!;
    expect(s7Check.reports.find((r) => r.equipmentId === s7Check.sony._id)).toMatchObject({
      rentalId: r9001._id,
      previousRentalId: returnedPaid._id,
      source: "reservation",
      status: "new",
    });
    expect(s7Check.reports.find((r) => r.equipmentId === s7Check.canon._id)).toMatchObject({
      rentalId: r9003._id,
      source: "completed",
      status: "new",
    });
    expect(s7Check.reports.find((r) => r.equipmentId === s7Check.manfrotto._id)).toMatchObject({
      rentalId: r9006._id,
      source: "completed",
      status: "processed",
      decision: "no_action",
    });

    // Second run is idempotent with zero duplicates
    const second = await t.action(internal.seed.seedDev, {});
    expect(second).toEqual({
      adminCreated: false,
      usersCreated: 0,
      equipmentCreated: 0,
      pickupPointCreated: false,
      rentalsCreated: 0,
      notificationsCreated: 0,
      inspectionsCreated: 0,
      problemReportsCreated: 0,
    });

    // Reset mode rebuilds cleanly
    const resetRun = await t.action(internal.seed.seedDev, { reset: true });
    expect(resetRun.equipmentCreated).toBe(12);
    expect(resetRun.pickupPointCreated).toBe(true);
    expect(resetRun.rentalsCreated).toBe(10);
    expect(resetRun.inspectionsCreated).toBe(1);
    expect(resetRun.problemReportsCreated).toBe(3);
  });

  test("restores existing admin password and leaves zero orphaned _storage blobs on idempotent or reset runs", async () => {
    const t = setup();
    await t.action(internal.seed.seedDev, {});

    // Change admin password via createAdmin to simulate a modified password
    const updated = await t.mutation(internal.seed.createAdmin, {
      username: "admin",
      password: "changed-pass-99",
      firstName: "Ana",
      lastName: "Petrović",
      email: "admin@etf.bg.ac.rs",
      phone: "+381601112233",
    });
    expect(updated.created).toBe(false);

    // Idempotent seedDev restores admin password to admin1234 and does not create orphaned storage blobs
    const second = await t.action(internal.seed.seedDev, {});
    expect(second.adminCreated).toBe(false);
    expect(second.equipmentCreated).toBe(0);

    const signIn = await t.mutation(api.auth.signInWithUsernamePassword, {
      username: "admin",
      password: "admin1234",
    });
    expect(signIn.status).toBe("complete");

    const storageAfterIdempotent = await t.run(async (ctx) => {
      const files = await ctx.db.system.query("_storage").collect();
      const nonAvailableHistoryCounts = [];
      const items = await ctx.db.query("equipment").collect();
      for (const item of items) {
        if (item.status !== "available") {
          const history = await ctx.db
            .query("equipmentStatusChanges")
            .withIndex("by_equipment", (q) => q.eq("equipmentId", item._id))
            .collect();
          nonAvailableHistoryCounts.push(history.length);
        }
      }
      return { storageCount: files.length, nonAvailableHistoryCounts };
    });
    expect(storageAfterIdempotent.storageCount).toBe(17);
    expect(storageAfterIdempotent.nonAvailableHistoryCounts).toEqual([2, 2, 2]);

    // Reset cleans up old _storage blobs before reseeding 17 new ones
    await t.action(internal.seed.seedDev, { reset: true });
    const storageAfterReset = await t.run(async (ctx) => {
      const files = await ctx.db.system.query("_storage").collect();
      return files.length;
    });
    expect(storageAfterReset).toBe(17);
  });

  test("seeded 9004/9005 tick to Otkazano with not_returned", async () => {
    const t = setup();
    await t.action(internal.seed.seedDev, {});
    const rentals = await t.run((ctx) => ctx.db.query("rentals").collect());
    const r9005 = rentals.find((r) => r.number === 9005)!;
    await t.run((ctx) => runTick(ctx, r9005.reservedEnd));
    expect(await t.run((ctx) => ctx.db.get("rentals", r9005._id))).toMatchObject({
      state: "cancelled",
      cancelReason: "not_returned",
    });
  });

  test("seedEquipmentPngBytes embeds distinct valid PNGs for every EquipmentType", () => {
    const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    const encodedSet = new Set<string>();
    for (const type of EQUIPMENT_TYPES) {
      const bytes = seedEquipmentPngBytes(type);
      expect(Array.from(bytes.slice(0, 8))).toEqual(pngSignature);
      encodedSet.add(Buffer.from(bytes).toString("base64"));
    }
    expect(encodedSet.size).toBe(EQUIPMENT_TYPES.length);
  });
});
