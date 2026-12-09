/// <reference types="vite/client" />
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { registerPassword } from "@convex-dev/auth/components/password/test";
import { registerUsername } from "@convex-dev/auth/components/username/test";
import { convexTest } from "convex-test";
import { afterEach, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { formatReferenceNumber } from "./lib/reference";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

async function expectAppCode(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toMatchObject({ data: { code } });
}

async function setup() {
  const t = convexTest(schema, modules);
  registerCore(t);
  registerPassword(t);
  registerUsername(t);

  const people = [
    { firstName: "Marko", lastName: "Petrović", username: "marko_p", phone: "+381641234567" },
    { firstName: "Ivana", lastName: "Ilić", username: "ivana_i", phone: "+381647654321" },
  ];
  for (const p of people) {
    await t.mutation(api.users.register, {
      ...p,
      email: `${p.username}@student.etf.bg.ac.rs`,
      password: "lozinka123",
    });
  }
  const signIn = async (username: string) => {
    const result = await t.mutation(api.auth.signInWithUsernamePassword, {
      username,
      password: "lozinka123",
    });
    if (result.status !== "complete") throw new Error("sign-in failed");
    return t.withIdentity(sessionIdentity(result.tokens));
  };
  const asMarko = await signIn("marko_p");
  const asIvana = await signIn("ivana_i");
  const markoId = (await asMarko.query(api.users.viewer, {}))?.id;
  const ivanaId = (await asIvana.query(api.users.viewer, {}))?.id;
  if (markoId === undefined || ivanaId === undefined) throw new Error("viewer lookup failed");

  const ids = await t.run(async (ctx) => {
    const photoId = await ctx.storage.store(new Blob([new Uint8Array(64)], { type: "image/png" }));
    const equipmentId = await ctx.db.insert("equipment", {
      name: "Sony Alpha A7 IV",
      type: "camera",
      description: "Opis opreme.",
      pricePerHour: 500,
      inspectionPeriodDays: 30,
      photoId,
      status: "available",
      qrCode: "bumerang:eq:nt1",
      lastInspectionAt: 0,
      inspectionDueAt: 30 * 86_400_000,
    });
    let seq = 0;
    const rental = (state: "reserved" | "expired" | "active") => {
      seq += 1;
      return ctx.db.insert("rentals", {
        userId: markoId,
        equipmentId,
        state,
        reservedStart: seq * 3_600_000,
        reservedEnd: (seq + 1) * 3_600_000,
        pricePerHour: 500,
        number: seq,
        referenceNumber: formatReferenceNumber(2026, seq),
      });
    };
    const r1 = await rental("reserved");
    const r2 = await rental("expired");
    const r3 = await rental("active");
    const note = (
      type: "pickup_available" | "reservation_expired" | "rental_started" | "payment_received",
      rentalId?: Id<"rentals">,
    ) =>
      ctx.db.insert("notifications", {
        userId: markoId,
        type,
        title: "Naslov",
        body: "Tekst",
        rentalId,
      });
    const n1 = await note("pickup_available", r1);
    const n2 = await note("reservation_expired", r2);
    const n3 = await note("rental_started", r3);
    const n4 = await note("payment_received");
    return { r1, r3, n1, n2, n3, n4 };
  });

  return { t, asMarko, asIvana, ivanaId, ...ids };
}

afterEach(() => {
  vi.useRealTimers();
});

test("list is newest first with isRead and a target derived from the rental state", async () => {
  const { asMarko, asIvana, r1, r3, n1, n2, n3, n4 } = await setup();
  const page = await asMarko.query(api.notifications.list, {
    paginationOpts: { numItems: 20, cursor: null },
  });
  expect(page.page.map((n) => n._id)).toEqual([n4, n3, n2, n1]);
  expect(page.page.map((n) => n.target)).toEqual([
    null,
    { kind: "active", rentalId: r3 },
    { kind: "history" },
    { kind: "reservation", rentalId: r1 },
  ]);
  expect(page.page.every((n) => n.isRead === false)).toBe(true);
  expect(
    (
      await asIvana.query(api.notifications.list, {
        paginationOpts: { numItems: 20, cursor: null },
      })
    ).page,
  ).toEqual([]);
});

test("markRead is owner-only and idempotent and unreadCount follows it", async () => {
  const { t, asMarko, asIvana, n1, n2 } = await setup();
  expect(await asMarko.query(api.notifications.unreadCount, {})).toBe(4);
  vi.useFakeTimers();
  vi.setSystemTime(1_000_000);
  await asMarko.mutation(api.notifications.markRead, { notificationId: n1 });
  const firstReadAt = (await t.run((ctx) => ctx.db.get("notifications", n1)))?.readAt;
  expect(firstReadAt).toBeTypeOf("number");
  vi.setSystemTime(2_000_000);
  await asMarko.mutation(api.notifications.markRead, { notificationId: n1 });
  vi.useRealTimers();
  expect((await t.run((ctx) => ctx.db.get("notifications", n1)))?.readAt).toBe(firstReadAt);
  expect(await asMarko.query(api.notifications.unreadCount, {})).toBe(3);
  await expectAppCode(
    asIvana.mutation(api.notifications.markRead, { notificationId: n2 }),
    "NOT_FOUND",
  );
  await expectAppCode(
    asMarko.mutation(api.notifications.markRead, { notificationId: "nije-id" }),
    "NOT_FOUND",
  );
  const page = await asMarko.query(api.notifications.list, {
    paginationOpts: { numItems: 20, cursor: null },
  });
  expect(page.page.find((n) => n._id === n1)?.isRead).toBe(true);
});

test("unreadCount stops at 100", async () => {
  const { t, asIvana, ivanaId } = await setup();
  await t.run(async (ctx) => {
    for (let i = 0; i < 105; i++) {
      await ctx.db.insert("notifications", {
        userId: ivanaId,
        type: "payment_received",
        title: "Naslov",
        body: "Tekst",
      });
    }
  });
  expect(await asIvana.query(api.notifications.unreadCount, {})).toBe(100);
});
