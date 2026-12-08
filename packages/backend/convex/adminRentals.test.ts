/// <reference types="vite/client" />
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { registerPassword } from "@convex-dev/auth/components/password/test";
import { registerUsername } from "@convex-dev/auth/components/username/test";
import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { api, internal } from "./_generated/api";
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

  return {
    t,
    asAdmin: t.withIdentity(sessionIdentity(adminSignIn.tokens)),
    asMarko: t.withIdentity(sessionIdentity(markoSignIn.tokens)),
    canonId,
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
