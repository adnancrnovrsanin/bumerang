/// <reference types="vite/client" />
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { registerPassword } from "@convex-dev/auth/components/password/test";
import { registerUsername } from "@convex-dev/auth/components/username/test";
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { addCalendarDays, belgradeDayStart, belgradeHourStart, slotToMs } from "./lib/time";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

async function expectAppCode(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toMatchObject({ data: { code } });
}

async function setupWithUsers() {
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

  const markoViewer = await asMarko.query(api.users.viewer, {});
  const ivanaViewer = await asIvana.query(api.users.viewer, {});
  if (markoViewer === null || ivanaViewer === null) {
    throw new Error("viewer lookup failed");
  }

  async function storePhoto() {
    return await t.run(async (ctx) =>
      ctx.storage.store(new Blob([new Uint8Array(64)], { type: "image/png" })),
    );
  }

  return {
    t,
    asAdmin,
    asMarko,
    asIvana,
    markoId: markoViewer.id,
    ivanaId: ivanaViewer.id,
    storePhoto,
  };
}

async function seedCatalogFixture(
  t: Awaited<ReturnType<typeof setupWithUsers>>["t"],
  ivanaId: Id<"users">,
  storePhoto: () => Promise<Id<"_storage">>,
) {
  const mon = { year: 2026, month: 12, day: 7 };
  const fri = { year: 2026, month: 12, day: 4 };
  const today = belgradeDayStart(slotToMs(mon, 0));

  const [p1, p2, p3, p4, p5] = await Promise.all([
    storePhoto(),
    storePhoto(),
    storePhoto(),
    storePhoto(),
    storePhoto(),
  ]);

  return await t.run(async (ctx) => {
    const sonyId = await ctx.db.insert("equipment", {
      name: "Sony Alpha A7 IV",
      type: "camera",
      description: "Full-frame kamera sa objektivom.",
      pricePerHour: 500,
      inspectionPeriodDays: 30,
      photoId: p1,
      status: "available",
      qrCode: "bumerang:eq:aaaa000000000001",
      lastInspectionAt: today - 86_400_000,
      inspectionDueAt: addCalendarDays(today, 29),
    });

    const canonId = await ctx.db.insert("equipment", {
      name: "Canon EOS R6",
      type: "camera",
      description: "Kamera za video produkciju.",
      pricePerHour: 450,
      inspectionPeriodDays: 30,
      photoId: p2,
      status: "available",
      qrCode: "bumerang:eq:aaaa000000000002",
      lastInspectionAt: today - 86_400_000,
      inspectionDueAt: addCalendarDays(today, 29),
    });

    const rodeId = await ctx.db.insert("equipment", {
      name: "Rode Wireless Pro",
      type: "microphone",
      description: "Bežični mikrofon sa dva predajnika.",
      pricePerHour: 200,
      inspectionPeriodDays: 30,
      photoId: p3,
      status: "available",
      qrCode: "bumerang:eq:aaaa000000000003",
      lastInspectionAt: today - 86_400_000,
      inspectionDueAt: addCalendarDays(today, 29),
    });

    const shureId = await ctx.db.insert("equipment", {
      name: "Shure SM7B",
      type: "microphone",
      description: "Studijski dinamički mikrofon.",
      pricePerHour: 250,
      inspectionPeriodDays: 30,
      photoId: p4,
      status: "maintenance",
      qrCode: "bumerang:eq:aaaa000000000004",
      lastInspectionAt: today - 86_400_000,
      inspectionDueAt: addCalendarDays(today, 29),
    });

    const jobyId = await ctx.db.insert("equipment", {
      name: "Joby GorillaPod",
      type: "tripod",
      description: "Fleksibilni stativ.",
      pricePerHour: 100,
      inspectionPeriodDays: 30,
      photoId: p5,
      status: "excluded",
      qrCode: "bumerang:eq:aaaa000000000005",
      lastInspectionAt: today - 86_400_000,
      inspectionDueAt: addCalendarDays(today, 29),
    });

    // Sony reserved Mon 10:00-13:00 by ivanaId
    await ctx.db.insert("rentals", {
      userId: ivanaId,
      equipmentId: sonyId,
      state: "reserved",
      reservedStart: slotToMs(mon, 10),
      reservedEnd: slotToMs(mon, 13),
      pricePerHour: 500,
      referenceNumber: "97 48-2026-0001",
      number: 1,
    });

    // Canon completed Mon 09:00-13:00 with early actualEnd 10:00 by ivanaId
    await ctx.db.insert("rentals", {
      userId: ivanaId,
      equipmentId: canonId,
      state: "completed",
      reservedStart: slotToMs(mon, 9),
      reservedEnd: slotToMs(mon, 13),
      actualStart: slotToMs(mon, 9),
      actualEnd: slotToMs(mon, 10),
      pricePerHour: 450,
      referenceNumber: "97 48-2026-0002",
      number: 2,
    });

    // Rode active overdue Fri 10:00-14:00 (overdueSince = Fri 14:00) by ivanaId
    await ctx.db.insert("rentals", {
      userId: ivanaId,
      equipmentId: rodeId,
      state: "active",
      reservedStart: slotToMs(fri, 10),
      reservedEnd: slotToMs(fri, 14),
      actualStart: slotToMs(fri, 10),
      overdueSince: slotToMs(fri, 14),
      pricePerHour: 200,
      referenceNumber: "97 48-2026-0003",
      number: 3,
    });

    return { sonyId, canonId, rodeId, shureId, jobyId };
  });
}

describe("catalog queries", () => {
  test("rejects signed-out callers with UNAUTHENTICATED and admins with FORBIDDEN", async () => {
    const { t, asAdmin } = await setupWithUsers();
    const today = belgradeDayStart(slotToMs({ year: 2026, month: 12, day: 7 }, 0));
    const hour9 = belgradeHourStart(slotToMs({ year: 2026, month: 12, day: 7 }, 9));

    await expectAppCode(
      t.query(api.catalog.list, { todayStartMs: today, currentHourStartMs: hour9 }),
      "UNAUTHENTICATED",
    );
    await expectAppCode(
      asAdmin.query(api.catalog.list, { todayStartMs: today, currentHourStartMs: hour9 }),
      "FORBIDDEN",
    );
    await expectAppCode(
      t.query(api.catalog.getDetail, {
        equipmentId: "invalid",
        dayStartMs: today,
        todayStartMs: today,
        currentHourStartMs: hour9,
      }),
      "UNAUTHENTICATED",
    );
    await expectAppCode(
      asAdmin.query(api.catalog.getDetail, {
        equipmentId: "invalid",
        dayStartMs: today,
        todayStartMs: today,
        currentHourStartMs: hour9,
      }),
      "FORBIDDEN",
    );
  });

  test("catalog.list excludes non-available items, combines search/type/term, handles early return and overdue", async () => {
    const { t, asMarko, asIvana, ivanaId, storePhoto } = await setupWithUsers();
    const mon = { year: 2026, month: 12, day: 7 };
    const sat = { year: 2026, month: 12, day: 12 };
    const today = belgradeDayStart(slotToMs(mon, 0));
    const hour9 = belgradeHourStart(slotToMs(mon, 9));

    await seedCatalogFixture(t, ivanaId, storePhoto);

    const allForMarko = await asMarko.query(api.catalog.list, {
      todayStartMs: today,
      currentHourStartMs: hour9,
    });
    expect(allForMarko.status).toBe("ok");
    if (allForMarko.status !== "ok") return;
    expect(allForMarko.items.map((i) => i.name)).toEqual([
      "Canon EOS R6",
      "Rode Wireless Pro",
      "Sony Alpha A7 IV",
    ]);
    expect(
      allForMarko.items.find((i) => i.name === "Rode Wireless Pro")?.isOverdueWithOtherUser,
    ).toBe(true);
    expect(
      allForMarko.items.find((i) => i.name === "Sony Alpha A7 IV")?.isOverdueWithOtherUser,
    ).toBe(false);

    // Self-owned overdue rental is not flagged as "other user"
    const allForIvana = await asIvana.query(api.catalog.list, {
      todayStartMs: today,
      currentHourStartMs: hour9,
    });
    expect(allForIvana.status).toBe("ok");
    if (allForIvana.status === "ok") {
      expect(
        allForIvana.items.find((i) => i.name === "Rode Wireless Pro")?.isOverdueWithOtherUser,
      ).toBe(false);
    }

    // Combined search + type + term
    const searchSony = await asMarko.query(api.catalog.list, {
      search: "Sony",
      type: "camera",
      todayStartMs: today,
      currentHourStartMs: hour9,
    });
    expect(searchSony.status === "ok" && searchSony.items.map((i) => i.name)).toEqual([
      "Sony Alpha A7 IV",
    ]);

    const freeCamera = await asMarko.query(api.catalog.list, {
      type: "camera",
      term: { dayStartMs: today, startHour: 11, endHour: 13 },
      todayStartMs: today,
      currentHourStartMs: hour9,
    });
    expect(freeCamera.status === "ok" && freeCamera.items.map((i) => i.name)).toEqual([
      "Canon EOS R6",
    ]);

    const overdueStillFree = await asMarko.query(api.catalog.list, {
      search: "Rode",
      term: { dayStartMs: today, startHour: 11, endHour: 13 },
      todayStartMs: today,
      currentHourStartMs: hour9,
    });
    expect(overdueStillFree.status === "ok" && overdueStillFree.items).toMatchObject([
      { name: "Rode Wireless Pro", isOverdueWithOtherUser: true },
    ]);

    // Invalid terms: weekend, past hour, unaligned dayStartMs
    const weekendRes = await asMarko.query(api.catalog.list, {
      term: { dayStartMs: belgradeDayStart(slotToMs(sat, 0)), startHour: 10, endHour: 12 },
      todayStartMs: today,
      currentHourStartMs: hour9,
    });
    expect(weekendRes.status).toBe("invalid_term");

    const pastHourRes = await asMarko.query(api.catalog.list, {
      term: { dayStartMs: today, startHour: 9, endHour: 11 },
      todayStartMs: today,
      currentHourStartMs: hour9,
    });
    expect(pastHourRes.status).toBe("invalid_term");

    const unalignedRes = await asMarko.query(api.catalog.list, {
      term: { dayStartMs: slotToMs(mon, 12), startHour: 11, endHour: 13 },
      todayStartMs: today,
      currentHourStartMs: hour9,
    });
    expect(unalignedRes.status).toBe("invalid_term");
  });

  test("catalog.getDetail protects privacy and handles working days, weekends, unavailable, not_found, invalid_day", async () => {
    const { t, asMarko, asIvana, ivanaId, storePhoto } = await setupWithUsers();
    const mon = { year: 2026, month: 12, day: 7 };
    const sat = { year: 2026, month: 12, day: 12 };
    const today = belgradeDayStart(slotToMs(mon, 0));
    const hour9 = belgradeHourStart(slotToMs(mon, 9));

    const { sonyId, rodeId, shureId } = await seedCatalogFixture(t, ivanaId, storePhoto);

    const sonyDetail = await asMarko.query(api.catalog.getDetail, {
      equipmentId: sonyId,
      dayStartMs: today,
      todayStartMs: today,
      currentHourStartMs: hour9,
    });
    expect(sonyDetail.status).toBe("ok");
    if (sonyDetail.status === "ok") {
      expect(sonyDetail.isWorkingDay).toBe(true);
      expect(sonyDetail.slots).toHaveLength(12);
      expect(sonyDetail.slots.slice(0, 6).map((s) => s.state)).toEqual([
        "passed",
        "passed",
        "busy",
        "busy",
        "busy",
        "free",
      ]);
      const serialized = JSON.stringify(sonyDetail);
      expect(serialized).not.toContain("Ivana");
      expect(serialized).not.toContain("ivana_i");
      expect(serialized).not.toContain(ivanaId);
    }

    const rodeForMarko = await asMarko.query(api.catalog.getDetail, {
      equipmentId: rodeId,
      dayStartMs: today,
      todayStartMs: today,
      currentHourStartMs: hour9,
    });
    expect(rodeForMarko.status === "ok" && rodeForMarko.isOverdueWithOtherUser).toBe(true);

    const rodeForIvana = await asIvana.query(api.catalog.getDetail, {
      equipmentId: rodeId,
      dayStartMs: today,
      todayStartMs: today,
      currentHourStartMs: hour9,
    });
    expect(rodeForIvana.status === "ok" && rodeForIvana.isOverdueWithOtherUser).toBe(false);

    const satDetail = await asMarko.query(api.catalog.getDetail, {
      equipmentId: sonyId,
      dayStartMs: belgradeDayStart(slotToMs(sat, 0)),
      todayStartMs: today,
      currentHourStartMs: hour9,
    });
    expect(
      satDetail.status === "ok" && {
        isWorkingDay: satDetail.isWorkingDay,
        slots: satDetail.slots,
      },
    ).toEqual({
      isWorkingDay: false,
      slots: [],
    });

    expect(
      await asMarko.query(api.catalog.getDetail, {
        equipmentId: shureId,
        dayStartMs: today,
        todayStartMs: today,
        currentHourStartMs: hour9,
      }),
    ).toEqual({ status: "unavailable", name: "Shure SM7B", type: "microphone" });

    expect(
      await asMarko.query(api.catalog.getDetail, {
        equipmentId: "not-a-valid-id",
        dayStartMs: today,
        todayStartMs: today,
        currentHourStartMs: hour9,
      }),
    ).toEqual({ status: "not_found" });

    expect(
      await asMarko.query(api.catalog.getDetail, {
        equipmentId: sonyId,
        dayStartMs: addCalendarDays(today, 31),
        todayStartMs: today,
        currentHourStartMs: hour9,
      }),
    ).toEqual({ status: "invalid_day" });

    expect(
      await asMarko.query(api.catalog.getDetail, {
        equipmentId: sonyId,
        dayStartMs: slotToMs(mon, 12),
        todayStartMs: today,
        currentHourStartMs: hour9,
      }),
    ).toEqual({ status: "invalid_day" });
  });
});
