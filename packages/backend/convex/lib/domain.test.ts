import { describe, expect, test } from "vitest";
import {
  addCalendarDays,
  belgradeDateOf,
  belgradeDayStart,
  belgradeHourStart,
  belgradeOffsetHours,
  belgradeParts,
  calendarDaysBetween,
  computeInspectionDueAt,
  endOfNextWorkingDay,
  formatBelgradeDate,
  formatBelgradeDateTime,
  formatBelgradeShortDay,
  formatBelgradeTimeRange,
  formatNotificationTime,
  formatBelgradeTime,
  formatIsoBelgradeDate,
  isTodayOrNextWorkingDay,
  isWithinHorizon,
  isWorkingDay,
  isWorkingHours,
  nextReturnPossibleAt,
  nextWorkingDayStart,
  parseIsoBelgradeDayStart,
  pickupWindowStart,
  previousWorkingDayStart,
  slotToMs,
} from "./time";
import {
  calculateAmount,
  calculateRentalAmount,
  formatDinars,
  formatDinarsNumber,
  formatDuration,
  startedMinutes,
} from "./pricing";
import { intervalsOverlap, occupiedInterval, overlapsRental } from "./occupancy";
import {
  computeMod97ControlDigits,
  formatReferenceNumber,
  isValidModel97Reference,
  normalizeReferenceQuery,
  referenceLookupValue,
} from "./reference";

describe("time (Europe/Belgrade)", () => {
  test("switches EU DST on the last Sunday of March and October at 01:00 UTC", () => {
    // 2026-03-29 00:59:59 UTC -> CET (+1), 01:00:00 UTC -> CEST (+2)
    expect(belgradeOffsetHours(Date.UTC(2026, 2, 29, 0, 59, 59))).toBe(1);
    expect(belgradeOffsetHours(Date.UTC(2026, 2, 29, 1, 0, 0))).toBe(2);
    // 2026-10-25 00:59:59 UTC -> CEST (+2), 01:00:00 UTC -> CET (+1)
    expect(belgradeOffsetHours(Date.UTC(2026, 9, 25, 0, 59, 59))).toBe(2);
    expect(belgradeOffsetHours(Date.UTC(2026, 9, 25, 1, 0, 0))).toBe(1);

    const afterSpring = belgradeParts(Date.UTC(2026, 2, 29, 1, 0, 0));
    expect(afterSpring).toMatchObject({
      year: 2026,
      month: 3,
      day: 29,
      hour: 3,
      minute: 0,
      offsetHours: 2,
    });
    const afterFall = belgradeParts(Date.UTC(2026, 9, 25, 1, 0, 0));
    expect(afterFall).toMatchObject({
      year: 2026,
      month: 10,
      day: 25,
      hour: 2,
      minute: 0,
      offsetHours: 1,
    });
    expect(belgradeDateOf(Date.UTC(2026, 2, 29, 1, 0, 0))).toEqual({
      year: 2026,
      month: 3,
      day: 29,
    });
  });

  test("preserves calendar day counts across 23h and 25h DST days", () => {
    const mar28 = belgradeDayStart(slotToMs({ year: 2026, month: 3, day: 28 }, 12));
    const mar31 = addCalendarDays(mar28, 3);
    expect(mar31 - mar28).toBe(71 * 3_600_000);
    expect(calendarDaysBetween(mar28, mar31)).toBe(3);

    const oct24 = belgradeDayStart(slotToMs({ year: 2026, month: 10, day: 24 }, 12));
    const oct27 = addCalendarDays(oct24, 3);
    expect(oct27 - oct24).toBe(73 * 3_600_000);
    expect(calendarDaysBetween(oct24, oct27)).toBe(3);

    const due = computeInspectionDueAt(
      slotToMs({ year: 2026, month: 3, day: 28 }, 15, 30),
      7,
    );
    expect(belgradeParts(due)).toMatchObject({
      year: 2026,
      month: 4,
      day: 4,
      hour: 0,
      minute: 0,
    });
  });

  test("enforces half-open working hours [08:00, 20:00) Monday to Friday", () => {
    const fri = { year: 2026, month: 12, day: 4 };
    const sat = { year: 2026, month: 12, day: 5 };
    expect(isWorkingDay(fri)).toBe(true);
    expect(isWorkingDay(sat)).toBe(false);
    expect(isWorkingHours(slotToMs(fri, 7, 59))).toBe(false);
    expect(isWorkingHours(slotToMs(fri, 8, 0))).toBe(true);
    expect(isWorkingHours(slotToMs(fri, 19, 59))).toBe(true);
    expect(isWorkingHours(slotToMs(fri, 20, 0))).toBe(false);
    expect(isWorkingHours(slotToMs(sat, 12, 0))).toBe(false);
  });

  test("clamps pickupWindowStart at 08:00 and respects 30-day calendar horizon", () => {
    const mon = { year: 2026, month: 12, day: 7 };
    expect(pickupWindowStart(slotToMs(mon, 8))).toBe(slotToMs(mon, 8));
    expect(pickupWindowStart(slotToMs(mon, 10))).toBe(slotToMs(mon, 9));

    const today = slotToMs({ year: 2026, month: 12, day: 1 }, 19, 45);
    expect(isWithinHorizon({ year: 2026, month: 11, day: 30 }, today)).toBe(false);
    expect(isWithinHorizon({ year: 2026, month: 12, day: 1 }, today)).toBe(true);
    expect(isWithinHorizon({ year: 2026, month: 12, day: 31 }, today)).toBe(true);
    expect(isWithinHorizon({ year: 2027, month: 1, day: 1 }, today)).toBe(false);
  });

  test("treats Monday as next working day on Friday and finds nextReturnPossibleAt", () => {
    const friMorning = slotToMs({ year: 2026, month: 12, day: 4 }, 9);
    const friAfterClose = slotToMs({ year: 2026, month: 12, day: 4 }, 20);
    const monMorning = slotToMs({ year: 2026, month: 12, day: 7 }, 8);
    const tueMorning = slotToMs({ year: 2026, month: 12, day: 8 }, 8);

    expect(isTodayOrNextWorkingDay(monMorning, friMorning)).toBe(true);
    expect(isTodayOrNextWorkingDay(tueMorning, friMorning)).toBe(false);
    expect(nextReturnPossibleAt(friMorning)).toBe(friMorning);
    expect(nextReturnPossibleAt(friAfterClose)).toBe(monMorning);
    expect(nextReturnPossibleAt(slotToMs({ year: 2026, month: 12, day: 7 }, 6, 30))).toBe(
      monMorning,
    );
  });

  test("formats Belgrade date, datetime, and time", () => {
    const ms = slotToMs({ year: 2026, month: 12, day: 6 }, 9, 5);
    expect(formatBelgradeDate(ms)).toBe("6. 12. 2026.");
    expect(formatBelgradeTime(ms)).toBe("09:05");
    expect(formatBelgradeDateTime(ms)).toBe("6. 12. 2026. 09:05");
  });

  test("computes DST-safe belgradeHourStart, working day neighbors, and ISO date conversion", () => {
    // Spring jump: 2026-03-29 00:45 UTC (01:45 CET) and 01:45 UTC (03:45 CEST)
    expect(belgradeHourStart(Date.UTC(2026, 2, 29, 0, 45, 30))).toBe(Date.UTC(2026, 2, 29, 0, 0, 0));
    expect(belgradeHourStart(Date.UTC(2026, 2, 29, 1, 45, 30))).toBe(Date.UTC(2026, 2, 29, 1, 0, 0));
    // Fall repeated 02:xx hour: 00:45 UTC (02:45 CEST) vs 01:45 UTC (02:45 CET)
    const firstTwo = belgradeHourStart(Date.UTC(2026, 9, 25, 0, 45, 0));
    const secondTwo = belgradeHourStart(Date.UTC(2026, 9, 25, 1, 45, 0));
    expect(firstTwo).toBe(Date.UTC(2026, 9, 25, 0, 0, 0));
    expect(secondTwo).toBe(Date.UTC(2026, 9, 25, 1, 0, 0));
    expect(belgradeParts(firstTwo)).toMatchObject({ hour: 2, minute: 0, offsetHours: 2 });
    expect(belgradeParts(secondTwo)).toMatchObject({ hour: 2, minute: 0, offsetHours: 1 });

    const fri = belgradeDayStart(slotToMs({ year: 2026, month: 12, day: 4 }, 12));
    const mon = belgradeDayStart(slotToMs({ year: 2026, month: 12, day: 7 }, 12));
    expect(nextWorkingDayStart(fri)).toBe(mon);
    expect(previousWorkingDayStart(mon)).toBe(fri);

    expect(formatIsoBelgradeDate(mon)).toBe("2026-12-07");
    expect(parseIsoBelgradeDayStart("2026-12-07")).toBe(mon);
    expect(parseIsoBelgradeDayStart("2026-02-30")).toBeNull();
    expect(parseIsoBelgradeDayStart("bad")).toBeNull();
  });
});

describe("pricing", () => {
  test("counts started minutes and rounds half-up with integer math", () => {
    expect(startedMinutes(1000, 1000)).toBe(0);
    expect(startedMinutes(1000, 500)).toBe(0);
    expect(startedMinutes(0, 1)).toBe(1);
    expect(startedMinutes(0, 60_000)).toBe(1);
    expect(startedMinutes(0, 60_001)).toBe(2);

    expect(calculateAmount(300, 190)).toBe(950);
    expect(calculateAmount(30, 1)).toBe(1); // 0.5 -> 1 (half-up)
    expect(calculateAmount(10, 1)).toBe(0); // 0.166 -> 0 din allowed
    expect(calculateAmount(100, 110)).toBe(183);
    expect(calculateRentalAmount(300, 0, 190 * 60_000)).toEqual({
      minutes: 190,
      amount: 950,
    });
  });

  test("formats duration and dinars", () => {
    expect(formatDuration(0)).toBe("0 min");
    expect(formatDuration(45)).toBe("45 min");
    expect(formatDuration(120)).toBe("2 h");
    expect(formatDuration(190)).toBe("3 h 10 min");
    expect(formatDinars(0)).toBe("0 din");
    expect(formatDinars(950)).toBe("950 din");
    expect(formatDinars(1020)).toBe("1.020 din");
    expect(formatDinarsNumber(18700)).toBe("18.700");
  });
});

describe("occupancy", () => {
  test("computes occupied interval for all 6 states and half-open boundaries", () => {
    expect(occupiedInterval({ state: "reserved", reservedStart: 10, reservedEnd: 20 })).toEqual({
      start: 10,
      end: 20,
    });
    expect(occupiedInterval({ state: "active", reservedStart: 10, reservedEnd: 20 })).toEqual({
      start: 10,
      end: 20,
    });
    expect(
      occupiedInterval({ state: "completed", reservedStart: 10, reservedEnd: 20, actualEnd: 15 }),
    ).toEqual({ start: 10, end: 15 });
    expect(
      occupiedInterval({ state: "closed", reservedStart: 10, reservedEnd: 20, actualEnd: 25 }),
    ).toEqual({ start: 10, end: 20 });
    expect(
      occupiedInterval({ state: "completed", reservedStart: 10, reservedEnd: 20, actualEnd: 9 }),
    ).toBeNull();
    expect(
      occupiedInterval({ state: "cancelled", reservedStart: 10, reservedEnd: 20 }),
    ).toBeNull();
    expect(occupiedInterval({ state: "expired", reservedStart: 10, reservedEnd: 20 })).toBeNull();

    expect(intervalsOverlap({ start: 10, end: 20 }, { start: 20, end: 30 })).toBe(false);
    expect(intervalsOverlap({ start: 10, end: 20 }, { start: 19, end: 30 })).toBe(true);
    expect(
      overlapsRental({ state: "completed", reservedStart: 10, reservedEnd: 20, actualEnd: 15 }, 15, 18),
    ).toBe(false);
  });
});

describe("reference (ISO 7064 MOD 97-10)", () => {
  test("computes control digits, formats reference, and normalizes search queries", () => {
    expect(computeMod97ControlDigits("20261043")).toBe("79");
    expect(formatReferenceNumber(2026, 1043)).toBe("97 79-2026-1043");
    expect(formatReferenceNumber(2026, 1)).toMatch(/^97 \d{2}-2026-0001$/);
    expect(isValidModel97Reference("97 79-2026-1043")).toBe(true);
    expect(isValidModel97Reference("97 26-2026-1043")).toBe(false);

    expect(normalizeReferenceQuery("97 79-2026-1043")).toBe("7920261043");
    expect(normalizeReferenceQuery("79-2026-1043")).toBe("7920261043");
    expect(normalizeReferenceQuery(" 977920261043 ")).toBe("7920261043");
    // Preserve CC=97 when no leading model prefix is present (10 digits total)
    expect(normalizeReferenceQuery("97-2026-0001")).toBe("9720260001");
  });

  test("throws RangeError on invalid inputs to computeMod97ControlDigits and formatReferenceNumber", () => {
    expect(() => computeMod97ControlDigits("")).toThrow(RangeError);
    expect(() => computeMod97ControlDigits("2026-1043")).toThrow(RangeError);
    expect(() => computeMod97ControlDigits("abc")).toThrow(RangeError);

    expect(() => formatReferenceNumber(999, 1)).toThrow(RangeError);
    expect(() => formatReferenceNumber(10000, 1)).toThrow(RangeError);
    expect(() => formatReferenceNumber(2026.5, 1)).toThrow(RangeError);
    expect(() => formatReferenceNumber(2026, 0)).toThrow(RangeError);
    expect(() => formatReferenceNumber(2026, -1)).toThrow(RangeError);
    expect(() => formatReferenceNumber(2026, 1.5)).toThrow(RangeError);

    expect(isValidModel97Reference("")).toBe(false);
    expect(isValidModel97Reference("97 79-2026-abc")).toBe(false);
  });
});

describe("endOfNextWorkingDay", () => {
  test("returns 20:00 on the next working day and skips the weekend", () => {
    const mon = slotToMs({ year: 2026, month: 12, day: 7 }, 0);
    expect(endOfNextWorkingDay(mon)).toBe(slotToMs({ year: 2026, month: 12, day: 8 }, 20));

    const fri = slotToMs({ year: 2026, month: 12, day: 11 }, 0);
    expect(endOfNextWorkingDay(fri)).toBe(slotToMs({ year: 2026, month: 12, day: 14 }, 20));

    const sat = slotToMs({ year: 2026, month: 12, day: 12 }, 0);
    expect(endOfNextWorkingDay(sat)).toBe(slotToMs({ year: 2026, month: 12, day: 14 }, 20));
  });

  test("lands on 20:00 local across both DST transitions", () => {
    expect(
      new Date(endOfNextWorkingDay(slotToMs({ year: 2027, month: 3, day: 26 }, 0))).toISOString(),
    ).toBe("2027-03-29T18:00:00.000Z");
    expect(
      new Date(endOfNextWorkingDay(slotToMs({ year: 2027, month: 10, day: 29 }, 0))).toISOString(),
    ).toBe("2027-11-01T19:00:00.000Z");
  });
});

describe("referenceLookupValue", () => {
  test("canonicalizes pasted references to the stored format", () => {
    expect(referenceLookupValue("97 79-2026-1043")).toBe("97 79-2026-1043");
    expect(referenceLookupValue("79-2026-1043")).toBe("97 79-2026-1043");
    expect(referenceLookupValue(" 977920261043 ")).toBe("97 79-2026-1043");
    expect(referenceLookupValue("97-2026-0001")).toBe("97 97-2026-0001");
  });

  test("returns null for anything that is not a 10-digit normalized reference", () => {
    expect(referenceLookupValue("")).toBeNull();
    expect(referenceLookupValue("abc")).toBeNull();
    expect(referenceLookupValue("79-2026")).toBeNull();
    expect(referenceLookupValue("97 79-2026-104")).toBeNull();
  });
});

describe("notification time labels", () => {
  test("formats today, yesterday and older dates", () => {
    const today = belgradeDayStart(slotToMs({ year: 2026, month: 12, day: 7 }, 12));
    expect(formatNotificationTime(slotToMs({ year: 2026, month: 12, day: 7 }, 12, 53), today)).toBe("Danas, 12:53");
    expect(formatNotificationTime(slotToMs({ year: 2026, month: 12, day: 6 }, 16, 30), today)).toBe("Juče, 16:30");
    expect(formatNotificationTime(slotToMs({ year: 2026, month: 11, day: 29 }, 9), today)).toBe("29. 11.");
  });

  test("uses calendar-day boundaries across DST", () => {
    // Spring DST: Sunday 2027-03-28 has 23 hours.
    const springMon = belgradeDayStart(slotToMs({ year: 2027, month: 3, day: 29 }, 12));
    expect(formatNotificationTime(slotToMs({ year: 2027, month: 3, day: 28 }, 0, 30), springMon)).toBe("Juče, 00:30");
    expect(formatNotificationTime(slotToMs({ year: 2027, month: 3, day: 27 }, 23, 30), springMon)).toBe("27. 3.");
    // Autumn DST: Sunday 2026-10-25 has 25 hours.
    const autumnMon = belgradeDayStart(slotToMs({ year: 2026, month: 10, day: 26 }, 12));
    expect(formatNotificationTime(slotToMs({ year: 2026, month: 10, day: 25 }, 0, 30), autumnMon)).toBe("Juče, 00:30");
  });

  test("formats short day and time range", () => {
    expect(formatBelgradeShortDay(slotToMs({ year: 2026, month: 12, day: 3 }, 10))).toBe("Čet, 3. 12.");
    expect(
      formatBelgradeTimeRange(slotToMs({ year: 2026, month: 12, day: 7 }, 9), slotToMs({ year: 2026, month: 12, day: 7 }, 10)),
    ).toBe("09:00–10:00");
  });
});
