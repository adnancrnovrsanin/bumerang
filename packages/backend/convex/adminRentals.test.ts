/// <reference types="vite/client" />
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { registerPassword } from "@convex-dev/auth/components/password/test";
import { registerUsername } from "@convex-dev/auth/components/username/test";
import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { belgradeDayStart } from "./lib/time";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");
const TODAY = belgradeDayStart(Date.now());

async function expectAppCode(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toMatchObject({ data: { code } });
}

async function setupSeed() {
  const t = convexTest(schema, modules);
  registerCore(t);
  registerPassword(t);
  registerUsername(t);

  await t.action(internal.seed.seedDev, {});

  const adminSignIn = await t.mutation(api.auth.signInWithUsernamePassword, {
    username: "admin",
    password: "admin1234",
  });
  const markoSignIn = await t.mutation(api.auth.signInWithUsernamePassword, {
    username: "marko_p",
    password: "lozinka123",
  });
  if (adminSignIn.status !== "complete" || markoSignIn.status !== "complete") {
    throw new Error("sign-in failed");
  }

  const canonId = await t.run(async (ctx) => {
    const canon = await ctx.db
      .query("equipment")
      .withIndex("by_qrCode", (q) => q.eq("qrCode", "bumerang:eq:seed000000000002"))
      .unique();
    if (canon === null) {
      throw new Error("seeded Canon equipment is missing");
    }
    return canon._id;
  });

  const { rentalIds, markoId, adminId } = await t.run(async (ctx) => {
    const rentals = await ctx.db.query("rentals").take(50);
    const users = await ctx.db.query("users").take(50);
    const rentalIds: Record<number, Id<"rentals">> = {};
    for (const rental of rentals) {
      rentalIds[rental.number] = rental._id;
    }
    const marko = users.find((user) => user.username === "marko_p");
    const admin = users.find((user) => user.username === "admin");
    if (marko === undefined) {
      throw new Error("seeded Marko is missing");
    }
    if (admin === undefined) {
      throw new Error("seeded admin is missing");
    }
    return { rentalIds, markoId: marko._id, adminId: admin._id };
  });

  return {
    t,
    asAdmin: t.withIdentity(sessionIdentity(adminSignIn.tokens)),
    asMarko: t.withIdentity(sessionIdentity(markoSignIn.tokens)),
    canonId,
    rentalIds,
    markoId,
    adminId,
  };
}

test("rejects anonymous and regular users from both queries", async () => {
  const { t, asAdmin, asMarko } = await setupSeed();
  await expectAppCode(t.query(api.adminRentals.list, { todayStartMs: TODAY }), "UNAUTHENTICATED");
  await expectAppCode(t.query(api.adminRentals.equipmentOptions, {}), "UNAUTHENTICATED");
  await expectAppCode(
    asMarko.query(api.adminRentals.list, { todayStartMs: TODAY }),
    "FORBIDDEN",
  );
  await expectAppCode(asMarko.query(api.adminRentals.equipmentOptions, {}), "FORBIDDEN");
  expect((await asAdmin.query(api.adminRentals.equipmentOptions, {})).items).toHaveLength(12);
});

test("finds the exact reference with or without the 97 prefix", async () => {
  const { asAdmin } = await setupSeed();
  for (const q of ["97 49-2026-9007", "49-2026-9007", " 974920269007 "]) {
    const result = await asAdmin.query(api.adminRentals.list, { q, todayStartMs: TODAY });
    expect(result.items.map((r) => r.number)).toEqual([9007]);
    expect(result.truncated).toBe(false);
  }
  const malformed = await asAdmin.query(api.adminRentals.list, {
    q: "not-a-reference",
    todayStartMs: TODAY,
  });
  expect(malformed).toEqual({ items: [], truncated: false });
});

test("applies state, payment, equipment, and user filters together", async () => {
  const { asAdmin, canonId } = await setupSeed();
  const closedPaid = await asAdmin.query(api.adminRentals.list, {
    state: "closed",
    paymentStatus: "paid",
    equipmentId: canonId,
    userNameQuery: "Ivana",
    todayStartMs: TODAY,
  });
  expect(closedPaid.items.map((r) => r.number)).toEqual([9008]);
});

test("returns every seeded row with the active row first and its endangered count", async () => {
  const { asAdmin } = await setupSeed();
  const all = await asAdmin.query(api.adminRentals.list, { todayStartMs: TODAY });
  expect(all.items).toHaveLength(10);
  expect(all.truncated).toBe(false);
  expect(all.items[0]?.state).toBe("active");
  expect(all.items.find((r) => r.number === 9004)?.endangeredCount).toBe(1);
  expect(all.items.find((r) => r.number === 9007)).toMatchObject({
    state: "completed",
    finalAmount: 975,
    paymentStatus: "paid",
    paymentMethod: "card",
  });
});

test("equipmentOptions returns all 12 units sorted by name", async () => {
  const { asAdmin } = await setupSeed();
  const result = await asAdmin.query(api.adminRentals.equipmentOptions, {});
  expect(result.items).toHaveLength(12);
  const names = result.items.map((e) => e.name);
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "sr-Latn-RS")));
});

test("returns null for malformed and missing rental ids without echoing the id", async () => {
  const { asAdmin } = await setupSeed();
  expect(
    await asAdmin.query(api.adminRentals.getDetail, { rentalId: "bad", todayStartMs: TODAY }),
  ).toBeNull();
  expect(
    await asAdmin.query(api.adminRentals.getDetail, {
      rentalId: "jd7000000000000000000000",
      todayStartMs: TODAY,
    }),
  ).toBeNull();
});

test("returns the completed paid rental with its two return photos", async () => {
  const { asAdmin, rentalIds } = await setupSeed();
  const detail = await asAdmin.query(api.adminRentals.getDetail, {
    rentalId: rentalIds[9007],
    todayStartMs: TODAY,
  });
  expect(detail?.rental).toMatchObject({
    number: 9007,
    state: "completed",
    finalAmount: 975,
    paymentStatus: "paid",
    paymentMethod: "card",
  });
  expect(detail?.returnPhotoUrls).toHaveLength(2);
  expect(detail?.returnPhotoUrls.every((url) => url.startsWith("https://"))).toBe(true);
  expect(detail?.closedByName).toBeNull();
  expect(detail?.user.username).toBe("marko_p");
  expect(detail?.equipment.name).toBe("Sony Alpha A7 IV");
});

test("returns the closed rental with note, closing admin, invoice, and endangered rentals", async () => {
  const { asAdmin, rentalIds } = await setupSeed();
  const closed = await asAdmin.query(api.adminRentals.getDetail, {
    rentalId: rentalIds[9008],
    todayStartMs: TODAY,
  });
  expect(closed?.rental).toMatchObject({ state: "closed", paymentMethod: "invoice" });
  expect(closed?.rental.closeNote).toBe(
    "Oprema je vraćena 90 minuta posle rezervisanog termina; uplata je evidentirana po predračunu.",
  );
  expect(closed?.closedByName).toBe("Ana Petrović");

  const active = await asAdmin.query(api.adminRentals.getDetail, {
    rentalId: rentalIds[9004],
    todayStartMs: TODAY,
  });
  expect(active?.rental.state).toBe("active");
  expect(active?.endangeredReservations).toHaveLength(1);
  expect(active?.endangeredReservations[0]).toMatchObject({
    userName: "Marko Petrović",
  });
});

test("returns cancelled and expired details and attaches reports only to the matching rental", async () => {
  const { t, asAdmin, rentalIds, markoId } = await setupSeed();
  const photoId = await t.run(async (ctx) =>
    ctx.storage.store(new Blob([new Uint8Array(64)], { type: "image/png" })),
  );
  await t.run(async (ctx) =>
    ctx.db.insert("problemReports", {
      userId: markoId,
      equipmentId: (await ctx.db.get("rentals", rentalIds[9004]))!.equipmentId,
      rentalId: rentalIds[9004],
      description: "Mikrofon ne radi na bateriju.",
      photoId,
      status: "new",
    }),
  );
  const active = await asAdmin.query(api.adminRentals.getDetail, {
    rentalId: rentalIds[9004],
    todayStartMs: TODAY,
  });
  expect(active?.problemReports).toHaveLength(1);
  expect(active?.problemReports[0]).toMatchObject({
    description: "Mikrofon ne radi na bateriju.",
    status: "new",
    reporterName: "Marko Petrović",
  });
  expect(active?.problemReports[0].photoUrl).toContain("https://");

  const cancelled = await asAdmin.query(api.adminRentals.getDetail, {
    rentalId: rentalIds[9009],
    todayStartMs: TODAY,
  });
  expect(cancelled?.rental).toMatchObject({ state: "cancelled", cancelReason: "user" });
  expect(cancelled?.returnPhotoUrls).toEqual([]);

  const expired = await asAdmin.query(api.adminRentals.getDetail, {
    rentalId: rentalIds[9010],
    todayStartMs: TODAY,
  });
  expect(expired?.rental.state).toBe("expired");
});
