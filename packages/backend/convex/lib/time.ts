// Pure Europe/Belgrade calendar, working-hours, and DST helpers.
// Zero Convex imports so web admin and mobile import this directly.

export type BelgradeDate = { year: number; month: number; day: number };

export type BelgradeParts = BelgradeDate & {
  hour: number;
  minute: number;
  second: number;
  weekday: number;
  offsetHours: 1 | 2;
};

export const WORKING_START_HOUR = 8;
export const WORKING_END_HOUR = 20;
export const RESERVATION_HORIZON_DAYS = 30;

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

function lastSundayOfMonthUtcMs(year: number, monthIndex: number): number {
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0, 1, 0, 0));
  return Date.UTC(year, monthIndex, lastDay.getUTCDate() - lastDay.getUTCDay(), 1, 0, 0);
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function calendarDateDiffDays(from: BelgradeDate, to: BelgradeDate): number {
  const fromUtc = Date.UTC(from.year, from.month - 1, from.day);
  const toUtc = Date.UTC(to.year, to.month - 1, to.day);
  return Math.round((toUtc - fromUtc) / DAY_MS);
}

/** Returns Europe/Belgrade UTC offset (+1 CET, +2 CEST) using EU DST rules. */
export function belgradeOffsetHours(utcMs: number): 1 | 2 {
  const year = new Date(utcMs).getUTCFullYear();
  const dstStart = lastSundayOfMonthUtcMs(year, 2); // Last Sunday of March at 01:00 UTC
  const dstEnd = lastSundayOfMonthUtcMs(year, 9); // Last Sunday of October at 01:00 UTC
  return utcMs >= dstStart && utcMs < dstEnd ? 2 : 1;
}

/** Decomposes a UTC millisecond timestamp into Europe/Belgrade wall-clock parts. */
export function belgradeParts(utcMs: number): BelgradeParts {
  const offsetHours = belgradeOffsetHours(utcMs);
  const local = new Date(utcMs + offsetHours * HOUR_MS);
  return {
    year: local.getUTCFullYear(),
    month: local.getUTCMonth() + 1,
    day: local.getUTCDate(),
    hour: local.getUTCHours(),
    minute: local.getUTCMinutes(),
    second: local.getUTCSeconds(),
    weekday: local.getUTCDay(),
    offsetHours,
  };
}

/** Returns the Europe/Belgrade calendar date for a UTC timestamp. */
export function belgradeDateOf(utcMs: number): BelgradeDate {
  const { year, month, day } = belgradeParts(utcMs);
  return { year, month, day };
}

/** Converts a Belgrade wall-clock date and time to UTC milliseconds. */
export function slotToMs(date: BelgradeDate, hour: number, minute = 0): number {
  const base = Date.UTC(date.year, date.month - 1, date.day, hour, minute);
  const summerCandidate = base - 2 * HOUR_MS;
  return belgradeOffsetHours(summerCandidate) === 2 ? summerCandidate : base - HOUR_MS;
}

/** Returns UTC milliseconds for the start of the UTC/Belgrade hour containing utcMs. */
export function belgradeHourStart(utcMs: number): number {
  return Math.floor(utcMs / HOUR_MS) * HOUR_MS;
}

/** Returns UTC milliseconds for 00:00 Belgrade time on the date containing utcMs. */
export function belgradeDayStart(utcMs: number): number {
  return slotToMs(belgradeDateOf(utcMs), 0, 0);
}

/** Adds calendar days in Belgrade time, preserving midnight across DST transitions. */
export function addCalendarDays(belgradeDayStartMs: number, days: number): number {
  const { year, month, day } = belgradeDateOf(belgradeDayStartMs);
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  return slotToMs(
    {
      year: shifted.getUTCFullYear(),
      month: shifted.getUTCMonth() + 1,
      day: shifted.getUTCDate(),
    },
    0,
    0,
  );
}

/** Returns the exact number of Belgrade calendar days from one day start to another. */
export function calendarDaysBetween(fromDayStartMs: number, toDayStartMs: number): number {
  return calendarDateDiffDays(belgradeDateOf(fromDayStartMs), belgradeDateOf(toDayStartMs));
}

/** Returns true for Monday through Friday in Europe/Belgrade. */
export function isWorkingDay(dateOrUtcMs: BelgradeDate | number): boolean {
  const weekday =
    typeof dateOrUtcMs === "number"
      ? belgradeParts(dateOrUtcMs).weekday
      : new Date(Date.UTC(dateOrUtcMs.year, dateOrUtcMs.month - 1, dateOrUtcMs.day)).getUTCDay();
  return weekday >= 1 && weekday <= 5;
}

/** Returns true when utcMs falls inside [08:00, 20:00) Monday-Friday in Belgrade. */
export function isWorkingHours(utcMs: number): boolean {
  const parts = belgradeParts(utcMs);
  return (
    parts.weekday >= 1 &&
    parts.weekday <= 5 &&
    parts.hour >= WORKING_START_HOUR &&
    parts.hour < WORKING_END_HOUR
  );
}

/** Pickup opens 1 hour before reservedStart, clamped to 08:00 on that Belgrade day. */
export function pickupWindowStart(reservedStartMs: number): number {
  const dayOpen = slotToMs(belgradeDateOf(reservedStartMs), WORKING_START_HOUR, 0);
  return Math.max(dayOpen, reservedStartMs - HOUR_MS);
}

/** Returns true if date is between today and today + 30 calendar days in Belgrade. */
export function isWithinHorizon(date: BelgradeDate, todayUtcMs: number): boolean {
  const diff = calendarDateDiffDays(belgradeDateOf(todayUtcMs), date);
  return diff >= 0 && diff <= RESERVATION_HORIZON_DAYS;
}

/** Returns the first Monday-Friday Belgrade midnight strictly after dayStartMs. */
export function nextWorkingDayStart(dayStartMs: number): number {
  let candidate = addCalendarDays(belgradeDayStart(dayStartMs), 1);
  while (!isWorkingDay(candidate)) {
    candidate = addCalendarDays(candidate, 1);
  }
  return candidate;
}

/** Returns the last Monday-Friday Belgrade midnight strictly before dayStartMs. */
export function previousWorkingDayStart(dayStartMs: number): number {
  let candidate = addCalendarDays(belgradeDayStart(dayStartMs), -1);
  while (!isWorkingDay(candidate)) {
    candidate = addCalendarDays(candidate, -1);
  }
  return candidate;
}

/** Returns 20:00 Belgrade on the next Monday-Friday day strictly after the day containing todayStartMs. */
export function endOfNextWorkingDay(todayStartMs: number): number {
  const nextDay = nextWorkingDayStart(belgradeDayStart(todayStartMs));
  return slotToMs(belgradeDateOf(nextDay), WORKING_END_HOUR, 0);
}

/** Returns true if targetUtcMs falls on today's Belgrade date or the next working day. */
export function isTodayOrNextWorkingDay(targetUtcMs: number, nowUtcMs: number): boolean {
  const todayStart = belgradeDayStart(nowUtcMs);
  const targetDayStart = belgradeDayStart(targetUtcMs);
  return targetDayStart === todayStart || targetDayStart === nextWorkingDayStart(todayStart);
}

/** Returns the earliest instant at or after nowUtcMs within working hours. */
export function nextReturnPossibleAt(nowUtcMs: number): number {
  if (isWorkingHours(nowUtcMs)) {
    return nowUtcMs;
  }
  const parts = belgradeParts(nowUtcMs);
  if (parts.weekday >= 1 && parts.weekday <= 5 && parts.hour < WORKING_START_HOUR) {
    return slotToMs({ year: parts.year, month: parts.month, day: parts.day }, WORKING_START_HOUR, 0);
  }
  const nextStart = nextWorkingDayStart(belgradeDayStart(nowUtcMs));
  return slotToMs(belgradeDateOf(nextStart), WORKING_START_HOUR, 0);
}

/** Computes Belgrade midnight when the next regular inspection becomes due. */
export function computeInspectionDueAt(
  lastInspectionAtMs: number,
  inspectionPeriodDays: number,
): number {
  return addCalendarDays(belgradeDayStart(lastInspectionAtMs), inspectionPeriodDays);
}

/** Formats a UTC timestamp as a Serbian Belgrade date, e.g. "6. 12. 2026.". */
export function formatBelgradeDate(utcMs: number): string {
  const p = belgradeParts(utcMs);
  return `${p.day}. ${p.month}. ${p.year}.`;
}

/** Formats a UTC timestamp as a 24-hour Belgrade time, e.g. "09:40". */
export function formatBelgradeTime(utcMs: number): string {
  const p = belgradeParts(utcMs);
  return `${pad2(p.hour)}:${pad2(p.minute)}`;
}

/** Formats a UTC timestamp as a Serbian Belgrade date and time, e.g. "6. 12. 2026. 14:05". */
export function formatBelgradeDateTime(utcMs: number): string {
  return `${formatBelgradeDate(utcMs)} ${formatBelgradeTime(utcMs)}`;
}

/** Formats a UTC timestamp as an ISO Belgrade calendar date, e.g. "2026-12-07". */
export function formatIsoBelgradeDate(dayStartMs: number): string {
  const { year, month, day } = belgradeDateOf(dayStartMs);
  return `${String(year).padStart(4, "0")}-${pad2(month)}-${pad2(day)}`;
}

/** Parses a strict "YYYY-MM-DD" calendar date into Belgrade midnight UTC ms, or null if invalid. */
export function parseIsoBelgradeDayStart(iso: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    return null;
  }
  const [yearStr, monthStr, dayStr] = iso.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return slotToMs({ year, month, day }, 0, 0);
}

const SHORT_WEEKDAYS = ["Ned", "Pon", "Uto", "Sre", "Čet", "Pet", "Sub"] as const;

/** Formats a UTC timestamp as a short Belgrade day, e.g. "Čet, 3. 12.". */
export function formatBelgradeShortDay(utcMs: number): string {
  const p = belgradeParts(utcMs);
  return `${SHORT_WEEKDAYS[p.weekday]}, ${p.day}. ${p.month}.`;
}

/** Formats a Belgrade time range with an en dash, e.g. "10:00–13:00". */
export function formatBelgradeTimeRange(startMs: number, endMs: number): string {
  return `${formatBelgradeTime(startMs)}–${formatBelgradeTime(endMs)}`;
}

/** Formats a notification timestamp as "Danas, HH:MM", "Juče, HH:MM" or "D. M.". */
export function formatNotificationTime(createdMs: number, todayStartMs: number): string {
  if (createdMs >= todayStartMs) {
    return `Danas, ${formatBelgradeTime(createdMs)}`;
  }
  if (createdMs >= addCalendarDays(todayStartMs, -1)) {
    return `Juče, ${formatBelgradeTime(createdMs)}`;
  }
  const p = belgradeParts(createdMs);
  return `${p.day}. ${p.month}.`;
}
