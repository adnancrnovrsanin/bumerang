import { formatHour, type TermFilterInput } from '@bumerang/backend/convex/lib/availability';
import {
  belgradeDateOf,
  belgradeDayStart,
  belgradeParts,
  formatBelgradeDate,
  formatBelgradeTime,
  formatIsoBelgradeDate,
  parseIsoBelgradeDayStart,
  slotToMs,
} from '@bumerang/backend/convex/lib/time';
import { CalendarDate, type DateValue } from '@internationalized/date';

const SHORT_WEEKDAYS = ['Ned', 'Pon', 'Uto', 'Sre', 'Čet', 'Pet', 'Sub'] as const;
const SHORT_MONTHS = [
  'jan',
  'feb',
  'mar',
  'apr',
  'maj',
  'jun',
  'jul',
  'avg',
  'sep',
  'okt',
  'nov',
  'dec',
] as const;

/** Converts a Belgrade midnight UTC ms timestamp to an `@internationalized/date` CalendarDate. */
export function dayStartMsToCalendarDate(dayStartMs: number): CalendarDate {
  const { year, month, day } = belgradeDateOf(dayStartMs);
  return new CalendarDate(year, month, day);
}

/** Converts a `DateValue` calendar date to Europe/Belgrade midnight UTC ms. */
export function calendarDateToDayStartMs(date: DateValue): number {
  return slotToMs({ year: date.year, month: date.month, day: date.day }, 0, 0);
}

/** Formats a Belgrade midnight UTC ms timestamp as `"YYYY-MM-DD"`. */
export function dayStartMsToIso(dayStartMs: number): string {
  return formatIsoBelgradeDate(dayStartMs);
}

/** Parses `"YYYY-MM-DD"` into Belgrade midnight UTC ms, or `null` if invalid. */
export function isoToDayStartMs(iso: string): number | null {
  return parseIsoBelgradeDayStart(iso);
}

/** Formats a Belgrade midnight timestamp with weekday, e.g. `"pon, 7. 12. 2026."`. */
export function formatSerbianDayLabel(dayStartMs: number): string {
  const { weekday } = belgradeParts(dayStartMs);
  return `${formatShortWeekday(weekday).toLowerCase()}, ${formatBelgradeDate(dayStartMs)}`;
}

/** Formats a `CalendarDate` as a Serbian date string, e.g. `"7. 12. 2026."`. */
export function formatSerbianCalendarDate(date: CalendarDate): string {
  return `${date.day}. ${date.month}. ${date.year}.`;
}

/** Formats a 0–6 Sunday-first weekday index into `"Ned"`..`"Sub"`. */
export function formatShortWeekday(weekday: number): string {
  return SHORT_WEEKDAYS[weekday] ?? '';
}

/** Formats a 1–12 month number into `"jan"`..`"dec"`. */
export function formatShortMonth(month: number): string {
  return SHORT_MONTHS[month - 1] ?? '';
}

/** Formats a term filter into e.g. `"7. 12. 2026. · 10:00–12:00"`. */
export function formatTermSummary(term: TermFilterInput): string {
  return `${formatBelgradeDate(term.dayStartMs)} · ${formatHour(term.startHour)}–${formatHour(term.endHour)}`;
}

/** Formats a reservation timestamp span in Belgrade time, e.g. `"čet, 3. 12. 2026. · 10:00–13:00"`. */
export function formatReservationTermRange(
  reservedStartMs: number,
  reservedEndMs: number,
): string {
  return `${formatSerbianDayLabel(belgradeDayStart(reservedStartMs))} · ${formatBelgradeTime(reservedStartMs)}–${formatBelgradeTime(reservedEndMs)}`;
}

/** Formats a Belgrade day start and integer hours, e.g. `"čet, 3. 12. 2026. · 10:00–13:00"`. */
export function formatTermDayAndHours(
  dayStartMs: number,
  startHour: number,
  endHour: number,
): string {
  return `${formatSerbianDayLabel(belgradeDayStart(dayStartMs))} · ${formatHour(startHour)}–${formatHour(endHour)}`;
}

/** Formats a Belgrade pickup window start time, e.g. `"od 09:00"`. */
export function formatPickupWindowStart(pickupWindowStartMs: number): string {
  return `od ${formatBelgradeTime(pickupWindowStartMs)}`;
}

/** Formats a Belgrade pickup window range, e.g. `"od 09:00 do 13:00"`. */
export function formatPickupWindowRange(
  pickupWindowStartMs: number,
  reservedEndMs: number,
): string {
  return `od ${formatBelgradeTime(pickupWindowStartMs)} do ${formatBelgradeTime(reservedEndMs)}`;
}
