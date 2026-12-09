/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { internal } from "./_generated/api";
import { formatReferenceNumber } from "./lib/reference";
import { slotToMs } from "./lib/time";
import schema from "./schema";
import { runTick } from "./timeEngine";

const modules = import.meta.glob("./**/*.ts");
const MON = { year: 2026, month: 12, day: 7 };
const TUE = { year: 2026, month: 12, day: 8 };

beforeEach(() => {
  vi.useFakeTimers();
  // Seed rows an hour before the pinned now, so convex-test commit timestamps stay behind it.
  vi.setSystemTime(slotToMs(MON, 9));
});
afterEach(() => {
  vi.useRealTimers();
});

async function setup() {
  const t = convexTest(schema, modules);
  const photoId = await t.run((ctx) =>
    ctx.storage.store(new Blob([new Uint8Array(64)], { type: "image/png" })),
  );
  const { markoId, sonyId } = await t.run(async (ctx) => ({
    markoId: await ctx.db.insert("users", {
      role: "user",
      firstName: "Marko",
      lastName: "Test",
      email: "marko@example.com",
      phone: "+381601234567",
      username: "marko",
      searchText: "marko test",
    }),
    sonyId: await ctx.db.insert("equipment", {
      name: "Sony Alpha A7 IV",
      type: "camera",
      description: "Opis opreme.",
      pricePerHour: 500,
      inspectionPeriodDays: 30,
      photoId,
      status: "available",
      qrCode: "bumerang:eq:te1",
      lastInspectionAt: 0,
      inspectionDueAt: 30 * 86_400_000,
    }),
  }));
  // Marko reserved Sony TUE 10-12, number 9101, pickup already notified.
  await t.run((ctx) =>
    ctx.db.insert("rentals", {
      userId: markoId,
      equipmentId: sonyId,
      state: "reserved",
      reservedStart: slotToMs(TUE, 10),
      reservedEnd: slotToMs(TUE, 12),
      pricePerHour: 500,
      number: 9101,
      referenceNumber: formatReferenceNumber(2026, 9101),
      pickupNotifiedAt: slotToMs(MON, 9),
    }),
  );
  // convex-test never runs a mutation before the last commit time; move the clock past seeding.
  vi.setSystemTime(slotToMs(MON, 10));
  return { t, markoId, sonyId };
}

test("shiftRental moves a reserved term relative to now and re-sends the pickup notification", async () => {
  const { t } = await setup();
  const result = await t.mutation(internal.dev.shiftRental, {
    number: 9101,
    startOffsetMinutes: 30,
    durationMinutes: 60,
  });
  expect(result).toMatchObject({
    reservedStart: slotToMs(MON, 10, 30),
    reservedEnd: slotToMs(MON, 11, 30),
    pickupNotified: 1,
  });
  expect((await t.run((ctx) => ctx.db.get("rentals", result.rentalId)))?.pickupNotifiedAt).toBe(
    slotToMs(MON, 10),
  );
});

test("shiftRental rejects a missing or non-reserved number and a non-positive duration", async () => {
  const { t } = await setup();
  await expect(
    t.mutation(internal.dev.shiftRental, { number: 9999, startOffsetMinutes: 0, durationMinutes: 60 }),
  ).rejects.toThrow("u stanju Rezervisano ili Aktivno nije pronađena");
  await expect(
    t.mutation(internal.dev.shiftRental, { number: 9101, startOffsetMinutes: 0, durationMinutes: 0 }),
  ).rejects.toThrow("pozitivan ceo broj minuta");
  await expect(
    t.mutation(internal.dev.shiftRental, { number: 9101, startOffsetMinutes: 1.5, durationMinutes: 60 }),
  ).rejects.toThrow("Pomeraj mora biti ceo broj minuta");
});

test("shiftRental moves an Aktivno rental relative to now and clears its reminder stamp", async () => {
  const { t, markoId, sonyId } = await setup();
  vi.setSystemTime(slotToMs(MON, 9));
  await t.run((ctx) =>
    ctx.db.insert("rentals", {
      userId: markoId,
      equipmentId: sonyId,
      state: "active",
      reservedStart: slotToMs(MON, 8),
      reservedEnd: slotToMs(MON, 10),
      actualStart: slotToMs(MON, 8),
      endReminderSentAt: slotToMs(MON, 9),
      overdueSince: slotToMs(MON, 10),
      lastOverdueReminderAt: slotToMs(MON, 10),
      pricePerHour: 500,
      number: 9102,
      referenceNumber: formatReferenceNumber(2026, 9102),
    }),
  );
  vi.setSystemTime(slotToMs(MON, 10));
  const result = await t.mutation(internal.dev.shiftRental, {
    number: 9102,
    startOffsetMinutes: -70,
    durationMinutes: 120,
  });
  expect(result).toMatchObject({
    reservedStart: slotToMs(MON, 8, 50),
    reservedEnd: slotToMs(MON, 10, 50),
    pickupNotified: 0,
  });
  const row = await t.run((ctx) => ctx.db.get("rentals", result.rentalId));
  expect(row).toMatchObject({ state: "active", actualStart: slotToMs(MON, 8, 50) });
  expect(row?.endReminderSentAt).toBeUndefined();
  expect(row?.overdueSince).toBeUndefined();
  expect(row?.lastOverdueReminderAt).toBeUndefined();
  expect((await t.run((ctx) => runTick(ctx, slotToMs(MON, 10)))).endReminders).toBe(1);
});
