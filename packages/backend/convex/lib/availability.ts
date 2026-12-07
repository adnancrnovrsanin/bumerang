// Pure availability, term validation, and Belgrade day-slot helpers.
// Zero Convex imports so web admin and mobile import this directly.

import { overlapsRental, type OccupancyInput, type RentalState } from "./occupancy";
import {
  addCalendarDays,
  belgradeDateOf,
  belgradeDayStart,
  belgradeHourStart,
  belgradeParts,
  calendarDaysBetween,
  isWorkingDay,
  nextWorkingDayStart,
  RESERVATION_HORIZON_DAYS,
  slotToMs,
  WORKING_END_HOUR,
  WORKING_START_HOUR,
  type BelgradeDate,
} from "./time";

export type TermFilterInput = { dayStartMs: number; startHour: number; endHour: number };
export type TermValidationField = "day" | "startHour" | "endHour";
export type TermValidationError = { field: TermValidationField; message: string };
export type DaySlotState = "free" | "busy" | "passed";
export type DaySlot = { startHour: number; endHour: number; label: string; state: DaySlotState };
export type HorizonDay = {
  dayStartMs: number;
  date: BelgradeDate;
  weekday: number;
  isWorkingDay: boolean;
  isToday: boolean;
};
export type ActiveRentalOverdueInput = {
  state: RentalState;
  reservedEnd: number;
  overdueSince?: number;
};

export const WORKING_HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19] as const;
export const TERM_START_HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19] as const;
export const TERM_END_HOURS = [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20] as const;

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function parseStrictInt(value?: string): number | null {
  if (typeof value !== "string" || !/^\d+$/.test(value)) {
    return null;
  }
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

/** Formats an integer hour (e.g. 8) as "08:00". */
export function formatHour(hour: number): string {
  return `${pad2(hour)}:00`;
}

/** Formats a one-hour slot starting at startHour as "08–09" using an en-dash. */
export function formatSlotLabel(startHour: number): string {
  return `${pad2(startHour)}–${pad2(startHour + 1)}`;
}

/** Returns true if dayStartMs is an exact Belgrade midnight within [today, today + 30 days]. */
export function isBelgradeDayStartInHorizon(dayStartMs: number, todayStartMs: number): boolean {
  if (!Number.isFinite(dayStartMs) || !Number.isFinite(todayStartMs)) {
    return false;
  }
  if (belgradeDayStart(dayStartMs) !== dayStartMs) {
    return false;
  }
  const diff = calendarDaysBetween(belgradeDayStart(todayStartMs), dayStartMs);
  return diff >= 0 && diff <= RESERVATION_HORIZON_DAYS;
}

/** Builds all 31 calendar days (offsets 0..30) starting from todayStartMs in Belgrade. */
export function buildHorizonDays(todayStartMs: number): HorizonDay[] {
  const todayStart = belgradeDayStart(todayStartMs);
  const days: HorizonDay[] = [];
  for (let offset = 0; offset <= RESERVATION_HORIZON_DAYS; offset++) {
    const dayStartMs = addCalendarDays(todayStart, offset);
    const parts = belgradeParts(dayStartMs);
    days.push({
      dayStartMs,
      date: { year: parts.year, month: parts.month, day: parts.day },
      weekday: parts.weekday,
      isWorkingDay: isWorkingDay(dayStartMs),
      isToday: offset === 0,
    });
  }
  return days;
}

/** Returns today if it is a working day with at least one future hour left, else the next working day. */
export function defaultSelectedDayStartMs(
  todayStartMs: number,
  currentHourStartMs: number,
): number {
  const todayStart = belgradeDayStart(todayStartMs);
  const lastSlotStartToday = slotToMs(belgradeDateOf(todayStart), WORKING_END_HOUR - 1, 0);
  if (isWorkingDay(todayStart) && lastSlotStartToday > belgradeHourStart(currentHourStartMs)) {
    return todayStart;
  }
  return nextWorkingDayStart(todayStart);
}

/** Computes a valid default term filter for the catalog based on Belgrade time. */
export function defaultTermFilter(todayStartMs: number, currentHourStartMs: number): TermFilterInput {
  const todayStart = belgradeDayStart(todayStartMs);
  const dayStartMs = defaultSelectedDayStartMs(todayStart, currentHourStartMs);
  if (dayStartMs === todayStart) {
    const startHour = Math.max(WORKING_START_HOUR, belgradeParts(currentHourStartMs).hour + 1);
    const endHour = Math.min(WORKING_END_HOUR, startHour + 2);
    return { dayStartMs, startHour, endHour };
  }
  return { dayStartMs, startHour: 10, endHour: 12 };
}

/** Validates a term filter against Belgrade working days, 30-day horizon, future start, and hour bounds. */
export function validateTermFilter(
  term: TermFilterInput,
  todayStartMs: number,
  currentHourStartMs: number,
): TermValidationError[] {
  const errors: TermValidationError[] = [];
  const dayInHorizon = isBelgradeDayStartInHorizon(term.dayStartMs, todayStartMs);
  const dayValid = dayInHorizon && isWorkingDay(term.dayStartMs);

  if (!dayInHorizon) {
    errors.push({
      field: "day",
      message: "Dan mora biti od danas do najviše 30 dana unapred.",
    });
  } else if (!dayValid) {
    errors.push({
      field: "day",
      message: "Subota i nedelja su neradni dani. Izaberi radni dan.",
    });
  }

  const startValid =
    Number.isInteger(term.startHour) &&
    term.startHour >= WORKING_START_HOUR &&
    term.startHour < WORKING_END_HOUR;

  if (!startValid) {
    errors.push({
      field: "startHour",
      message: "Početni sat mora biti ceo sat između 08:00 i 19:00.",
    });
  } else if (dayValid) {
    const termStartMs = slotToMs(belgradeDateOf(term.dayStartMs), term.startHour, 0);
    if (termStartMs <= belgradeHourStart(currentHourStartMs)) {
      errors.push({
        field: "startHour",
        message: "Početak termina mora biti u budućnosti.",
      });
    }
  }

  const endValid =
    Number.isInteger(term.endHour) &&
    term.endHour > WORKING_START_HOUR &&
    term.endHour <= WORKING_END_HOUR;

  if (!endValid) {
    errors.push({
      field: "endHour",
      message: "Krajnji sat mora biti ceo sat između 09:00 i 20:00.",
    });
  } else if (startValid && term.endHour <= term.startHour) {
    errors.push({
      field: "endHour",
      message: "Krajnji sat mora biti posle početnog sata.",
    });
  }

  return errors;
}

/** Builds the 12 hourly slots [08–09 .. 19–20] for a working day, or an empty list on weekends. */
export function buildDaySlots(params: {
  dayStartMs: number;
  currentHourStartMs: number;
  rentals: ReadonlyArray<OccupancyInput>;
}): { isWorkingDay: boolean; slots: DaySlot[] } {
  const dayStart = belgradeDayStart(params.dayStartMs);
  if (!isWorkingDay(dayStart)) {
    return { isWorkingDay: false, slots: [] };
  }

  const currentHourStart = belgradeHourStart(params.currentHourStartMs);
  const date = belgradeDateOf(dayStart);
  const slots: DaySlot[] = [];

  for (const startHour of WORKING_HOURS) {
    const endHour = startHour + 1;
    const slotStartMs = slotToMs(date, startHour, 0);
    const slotEndMs = slotToMs(date, endHour, 0);

    let state: DaySlotState;
    if (slotStartMs <= currentHourStart) {
      state = "passed";
    } else if (params.rentals.some((rental) => overlapsRental(rental, slotStartMs, slotEndMs))) {
      state = "busy";
    } else {
      state = "free";
    }

    slots.push({
      startHour,
      endHour,
      label: formatSlotLabel(startHour),
      state,
    });
  }

  return { isWorkingDay: true, slots };
}

/** Returns true if none of the rentals overlap the requested [startHour, endHour) term. */
export function isEquipmentFreeForTerm(
  rentals: ReadonlyArray<OccupancyInput>,
  term: TermFilterInput,
): boolean {
  const date = belgradeDateOf(belgradeDayStart(term.dayStartMs));
  const startMs = slotToMs(date, term.startHour, 0);
  const endMs = slotToMs(date, term.endHour, 0);
  if (endMs <= startMs) {
    return false;
  }
  return !rentals.some((rental) => overlapsRental(rental, startMs, endMs));
}

/** Returns true if an active rental is already marked overdue or has reached reservedEnd. */
export function isActiveRentalOverdue(
  rental: ActiveRentalOverdueInput,
  currentHourStartMs: number,
): boolean {
  if (rental.state !== "active") {
    return false;
  }
  if (rental.overdueSince !== undefined) {
    return true;
  }
  return belgradeHourStart(currentHourStartMs) >= rental.reservedEnd;
}

/** Parses optional route query params for equipment detail day selection and term highlighting. */
export function parseDetailTermParams(
  raw: { day?: string; startHour?: string; endHour?: string },
  todayStartMs: number,
  currentHourStartMs: number,
): { dayStartMs: number; highlightedTerm: TermFilterInput | null } {
  const parsedDay = parseStrictInt(raw.day);
  const hasValidDay = parsedDay !== null && isBelgradeDayStartInHorizon(parsedDay, todayStartMs);
  const dayStartMs = hasValidDay
    ? parsedDay
    : defaultSelectedDayStartMs(todayStartMs, currentHourStartMs);

  if (!hasValidDay || !isWorkingDay(dayStartMs)) {
    return { dayStartMs, highlightedTerm: null };
  }

  const startHour = parseStrictInt(raw.startHour);
  const endHour = parseStrictInt(raw.endHour);
  if (
    startHour === null ||
    endHour === null ||
    startHour < WORKING_START_HOUR ||
    endHour > WORKING_END_HOUR ||
    startHour >= endHour
  ) {
    return { dayStartMs, highlightedTerm: null };
  }

  return {
    dayStartMs,
    highlightedTerm: { dayStartMs, startHour, endHour },
  };
}
