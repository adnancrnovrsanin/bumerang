import { describe, expect, test } from "vitest";
import {
  buildDaySlots,
  buildHorizonDays,
  defaultSelectedDayStartMs,
  defaultTermFilter,
  isActiveRentalOverdue,
  isBelgradeDayStartInHorizon,
  isEquipmentFreeForTerm,
  parseDetailTermParams,
  validateTermFilter,
} from "./availability";
import { addCalendarDays, belgradeDayStart, belgradeHourStart, slotToMs } from "./time";

const MON = { year: 2026, month: 12, day: 7 };
const TUE = { year: 2026, month: 12, day: 8 };
const SAT = { year: 2026, month: 12, day: 12 };
const SUN = { year: 2026, month: 12, day: 13 };
const NEXT_MON = { year: 2026, month: 12, day: 14 };

describe("availability", () => {
  test("buildHorizonDays returns 31 calendar days with accurate working-day flags", () => {
    const today = belgradeDayStart(slotToMs(MON, 10));
    const days = buildHorizonDays(today);
    expect(days).toHaveLength(31);
    expect(days[0]).toMatchObject({ dayStartMs: today, isWorkingDay: true, isToday: true });
    expect(days[5]).toMatchObject({ date: SAT, isWorkingDay: false, isToday: false });
    expect(days[6]).toMatchObject({ date: SUN, isWorkingDay: false, isToday: false });
    expect(days[30]?.dayStartMs).toBe(addCalendarDays(today, 30));
  });

  test("isBelgradeDayStartInHorizon rejects unaligned timestamps and days outside 0..30", () => {
    const today = belgradeDayStart(slotToMs(MON, 0));
    expect(isBelgradeDayStartInHorizon(today, today)).toBe(true);
    expect(isBelgradeDayStartInHorizon(addCalendarDays(today, 30), today)).toBe(true);
    expect(isBelgradeDayStartInHorizon(addCalendarDays(today, -1), today)).toBe(false);
    expect(isBelgradeDayStartInHorizon(addCalendarDays(today, 31), today)).toBe(false);
    expect(isBelgradeDayStartInHorizon(slotToMs(MON, 12), today)).toBe(false);
  });

  test("defaultSelectedDayStartMs and defaultTermFilter pick today before 19:00 and next working day otherwise", () => {
    const monStart = belgradeDayStart(slotToMs(MON, 0));
    const tueStart = belgradeDayStart(slotToMs(TUE, 0));
    const satStart = belgradeDayStart(slotToMs(SAT, 0));
    const sunStart = belgradeDayStart(slotToMs(SUN, 0));
    const nextMonStart = belgradeDayStart(slotToMs(NEXT_MON, 0));

    const at1830 = belgradeHourStart(slotToMs(MON, 18, 30));
    expect(defaultSelectedDayStartMs(monStart, at1830)).toBe(monStart);
    const termAt1830 = defaultTermFilter(monStart, at1830);
    expect(termAt1830).toEqual({ dayStartMs: monStart, startHour: 19, endHour: 20 });
    expect(validateTermFilter(termAt1830, monStart, at1830)).toEqual([]);

    const at1900 = belgradeHourStart(slotToMs(MON, 19, 0));
    expect(defaultSelectedDayStartMs(monStart, at1900)).toBe(tueStart);
    const termAt1900 = defaultTermFilter(monStart, at1900);
    expect(termAt1900.dayStartMs).toBe(tueStart);
    expect(validateTermFilter(termAt1900, monStart, at1900)).toEqual([]);

    const satNoon = belgradeHourStart(slotToMs(SAT, 12, 0));
    expect(defaultSelectedDayStartMs(satStart, satNoon)).toBe(nextMonStart);
    expect(validateTermFilter(defaultTermFilter(satStart, satNoon), satStart, satNoon)).toEqual([]);

    const sunNoon = belgradeHourStart(slotToMs(SUN, 12, 0));
    expect(defaultSelectedDayStartMs(sunStart, sunNoon)).toBe(nextMonStart);
  });

  test("validateTermFilter enforces horizon, alignment, working days, future start, and hour bounds", () => {
    const today = belgradeDayStart(slotToMs(MON, 0));
    const hour10 = belgradeHourStart(slotToMs(MON, 10, 20));
    const sat = belgradeDayStart(slotToMs(SAT, 0));
    const day30 = addCalendarDays(today, 30);
    const day31 = addCalendarDays(today, 31);

    expect(
      validateTermFilter({ dayStartMs: today, startHour: 11, endHour: 13 }, today, hour10),
    ).toEqual([]);
    // 2026-12-07 + 30 days = 2027-01-06 (Wednesday)
    expect(
      validateTermFilter({ dayStartMs: day30, startHour: 8, endHour: 20 }, today, hour10),
    ).toEqual([]);

    expect(
      validateTermFilter({ dayStartMs: sat, startHour: 10, endHour: 12 }, today, hour10),
    ).toEqual([{ field: "day", message: "Subota i nedelja su neradni dani. Izaberi radni dan." }]);

    // Weekend today with a past or current hour reports only the weekend day error, not future-start
    const satHour10 = belgradeHourStart(slotToMs(SAT, 10, 0));
    expect(
      validateTermFilter({ dayStartMs: sat, startHour: 9, endHour: 12 }, sat, satHour10),
    ).toEqual([{ field: "day", message: "Subota i nedelja su neradni dani. Izaberi radni dan." }]);
    expect(
      validateTermFilter({ dayStartMs: sat, startHour: 10, endHour: 12 }, sat, satHour10),
    ).toEqual([{ field: "day", message: "Subota i nedelja su neradni dani. Izaberi radni dan." }]);

    expect(
      validateTermFilter({ dayStartMs: addCalendarDays(today, -1), startHour: 10, endHour: 12 }, today, hour10),
    ).toContainEqual({ field: "day", message: "Dan mora biti od danas do najviše 30 dana unapred." });

    expect(
      validateTermFilter({ dayStartMs: day31, startHour: 10, endHour: 12 }, today, hour10),
    ).toContainEqual({ field: "day", message: "Dan mora biti od danas do najviše 30 dana unapred." });

    expect(
      validateTermFilter({ dayStartMs: slotToMs(MON, 12), startHour: 11, endHour: 13 }, today, hour10),
    ).toContainEqual({ field: "day", message: "Dan mora biti od danas do najviše 30 dana unapred." });

    // Current already-started hour (10:00) and past hour (09:00) are rejected
    expect(
      validateTermFilter({ dayStartMs: today, startHour: 10, endHour: 12 }, today, hour10),
    ).toEqual([{ field: "startHour", message: "Početak termina mora biti u budućnosti." }]);
    expect(
      validateTermFilter({ dayStartMs: today, startHour: 9, endHour: 12 }, today, hour10),
    ).toEqual([{ field: "startHour", message: "Početak termina mora biti u budućnosti." }]);

    expect(
      validateTermFilter({ dayStartMs: today, startHour: 14, endHour: 14 }, today, hour10),
    ).toEqual([{ field: "endHour", message: "Krajnji sat mora biti posle početnog sata." }]);

    expect(
      validateTermFilter({ dayStartMs: today, startHour: 7, endHour: 21 }, today, hour10),
    ).toEqual([
      { field: "startHour", message: "Početni sat mora biti ceo sat između 08:00 i 19:00." },
      { field: "endHour", message: "Krajnji sat mora biti ceo sat između 09:00 i 20:00." },
    ]);
  });

  test("buildDaySlots and isEquipmentFreeForTerm handle all 6 states, early return, passed hours, and weekends", () => {
    const monStart = belgradeDayStart(slotToMs(MON, 0));
    const tueStart = belgradeDayStart(slotToMs(TUE, 0));
    const satStart = belgradeDayStart(slotToMs(SAT, 0));

    // Weekend returns empty slots
    expect(buildDaySlots({ dayStartMs: satStart, currentHourStartMs: slotToMs(MON, 10), rentals: [] }))
      .toEqual({ isWorkingDay: false, slots: [] });

    // Empty future working day has 12 free slots labeled "08–09" .. "19–20"
    const emptyFuture = buildDaySlots({
      dayStartMs: tueStart,
      currentHourStartMs: slotToMs(MON, 10),
      rentals: [],
    });
    expect(emptyFuture.isWorkingDay).toBe(true);
    expect(emptyFuture.slots).toHaveLength(12);
    expect(emptyFuture.slots[0]).toEqual({ startHour: 8, endHour: 9, label: "08–09", state: "free" });
    expect(emptyFuture.slots[11]).toEqual({ startHour: 19, endHour: 20, label: "19–20", state: "free" });

    // Mixed rentals on Monday at 10:00 Belgrade (08, 09, 10 are passed)
    const rentals = [
      { state: "reserved" as const, reservedStart: slotToMs(MON, 12), reservedEnd: slotToMs(MON, 14) },
      { state: "active" as const, reservedStart: slotToMs(MON, 14), reservedEnd: slotToMs(MON, 15) },
      // Early return frees 16-18
      {
        state: "completed" as const,
        reservedStart: slotToMs(MON, 15),
        reservedEnd: slotToMs(MON, 18),
        actualEnd: slotToMs(MON, 16),
      },
      { state: "cancelled" as const, reservedStart: slotToMs(MON, 17), reservedEnd: slotToMs(MON, 19) },
      { state: "expired" as const, reservedStart: slotToMs(MON, 18), reservedEnd: slotToMs(MON, 20) },
    ];
    const mixed = buildDaySlots({
      dayStartMs: monStart,
      currentHourStartMs: slotToMs(MON, 10),
      rentals,
    });
    expect(mixed.slots.map((s) => s.state)).toEqual([
      "passed", // 08-09
      "passed", // 09-10
      "passed", // 10-11 (current hour already started)
      "free",   // 11-12
      "busy",   // 12-13 (reserved)
      "busy",   // 13-14 (reserved)
      "busy",   // 14-15 (active)
      "busy",   // 15-16 (completed before early return)
      "free",   // 16-17 (freed by early return)
      "free",   // 17-18 (freed + cancelled)
      "free",   // 18-19 (cancelled + expired)
      "free",   // 19-20 (expired)
    ]);

    expect(isEquipmentFreeForTerm(rentals, { dayStartMs: monStart, startHour: 16, endHour: 19 })).toBe(true);
    expect(isEquipmentFreeForTerm(rentals, { dayStartMs: monStart, startHour: 11, endHour: 13 })).toBe(false);
  });

  test("isActiveRentalOverdue checks exact reservedEnd === currentHourStartMs boundary and overdueSince", () => {
    const end = slotToMs(MON, 14);
    expect(isActiveRentalOverdue({ state: "active", reservedEnd: end }, slotToMs(MON, 13))).toBe(false);
    expect(isActiveRentalOverdue({ state: "active", reservedEnd: end }, end)).toBe(true);
    expect(
      isActiveRentalOverdue({ state: "active", reservedEnd: end, overdueSince: end }, slotToMs(MON, 13)),
    ).toBe(true);
    expect(isActiveRentalOverdue({ state: "reserved", reservedEnd: end }, end)).toBe(false);
    expect(isActiveRentalOverdue({ state: "completed", reservedEnd: end, overdueSince: end }, end)).toBe(false);
  });

  test("parseDetailTermParams accepts valid transferred terms and falls back safely on malformed params", () => {
    const today = belgradeDayStart(slotToMs(MON, 0));
    const tue = belgradeDayStart(slotToMs(TUE, 0));
    const sat = belgradeDayStart(slotToMs(SAT, 0));
    const hour10 = belgradeHourStart(slotToMs(MON, 10));

    expect(
      parseDetailTermParams(
        { day: String(tue), startHour: "10", endHour: "13" },
        today,
        hour10,
      ),
    ).toEqual({
      dayStartMs: tue,
      highlightedTerm: { dayStartMs: tue, startHour: 10, endHour: 13 },
    });

    // Malformed params fall back to defaultSelectedDayStartMs with no highlight
    expect(
      parseDetailTermParams({ day: "abc", startHour: "99", endHour: "5" }, today, hour10),
    ).toEqual({
      dayStartMs: today,
      highlightedTerm: null,
    });

    // Valid weekend day stays selected without highlight
    expect(
      parseDetailTermParams({ day: String(sat), startHour: "10", endHour: "12" }, today, hour10),
    ).toEqual({
      dayStartMs: sat,
      highlightedTerm: null,
    });
  });
});
