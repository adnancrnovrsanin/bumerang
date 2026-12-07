// Pure reservation eligibility, conflict, swap, and slot-selection rules.
// Zero Convex imports so web admin and mobile import this directly.

import {
  defaultSelectedDayStartMs,
  isActiveRentalOverdue,
  isBelgradeDayStartInHorizon,
  validateTermFilter,
  type DaySlot,
  type TermValidationError,
} from "./availability";
import type { EquipmentType } from "./equipmentMeta";
import {
  intervalsOverlap,
  occupiedInterval,
  type OccupiedInterval,
  type OccupancyInput,
  type RentalState,
} from "./occupancy";
import { calculateAmount, formatDinars, formatDinarsNumber } from "./pricing";
import {
  addCalendarDays,
  belgradeDateOf,
  belgradeDayStart,
  belgradeHourStart,
  belgradeParts,
  isWorkingDay,
  slotToMs,
  WORKING_END_HOUR,
  WORKING_START_HOUR,
} from "./time";

const HOUR_MS = 3_600_000;

export const MAX_UPCOMING_RESERVATIONS = 5;
export const UNPAID_BLOCK_DAYS = 7;

export type BookingEligibilityReason = "user_overdue" | "user_unpaid_blocked" | "limit_reached";

export type BookingEligibilityBlock = {
  reason: BookingEligibilityReason;
  message: string;
};

export type ActiveEligibilityRental = {
  state: RentalState;
  reservedEnd: number;
  overdueSince?: number;
  equipmentName: string;
};

export type UnpaidEligibilityRental = {
  state: RentalState;
  paymentStatus?: "unpaid" | "paid";
  actualEnd?: number;
  amount?: number;
};

export type UpcomingCheckRental = {
  state: RentalState;
  reservedEnd: number;
};

export type ConflictCheckRental = OccupancyInput & {
  userId: string;
};

export type OverlappingConflict = {
  conflictRange: string;
  isOwnReservation: boolean;
  message: string;
};

export type CandidateFreeRental = {
  state: RentalState;
  reservedStart: number;
  reservedEnd: number;
};

export type SwapEstimate = {
  currentEstimate: number;
  newEstimate: number;
  priceDelta: number;
};

export type SlotSelection = {
  startHour: number;
  endHour: number;
} | null;

export const EQUIPMENT_TYPE_AVAILABLE_HEADINGS: Record<EquipmentType, string> = {
  camera: "Slobodne kamere",
  microphone: "Slobodni mikrofoni",
  laptop: "Slobodni laptopovi",
  projector: "Slobodni projektori",
  tripod: "Slobodni stativi",
  other: "Ostala slobodna oprema",
};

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

/** Returns true when a rental is an active upcoming reservation strictly ending after referenceMs. */
export function isUpcomingReservation(
  rental: UpcomingCheckRental,
  referenceMs: number,
): boolean {
  return rental.state === "reserved" && rental.reservedEnd > referenceMs;
}

/** Returns whole elapsed hours between reservedStartMs and reservedEndMs, clamped to >= 0. */
export function belgradeDurationHours(
  reservedStartMs: number,
  reservedEndMs: number,
): number {
  if (reservedEndMs <= reservedStartMs) {
    return 0;
  }
  return Math.round((reservedEndMs - reservedStartMs) / HOUR_MS);
}

/**
 * Evaluates booking eligibility in fixed priority:
 * 1. Overdue active rental (oldest by overdueSince ?? reservedEnd)
 * 2. Unpaid completed/closed rental older than 7 Belgrade calendar days (oldest by actualEnd)
 * 3. Upcoming reservation limit (>= 5)
 */
export function evaluateBookingEligibility(params: {
  activeRentals: ReadonlyArray<ActiveEligibilityRental>;
  unpaidRentals: ReadonlyArray<UnpaidEligibilityRental>;
  reservedRentals: ReadonlyArray<UpcomingCheckRental>;
  todayStartMs: number;
  referenceMs: number;
}): BookingEligibilityBlock | null {
  let oldestOverdue: ActiveEligibilityRental | null = null;
  let oldestOverdueAt = Infinity;

  for (const rental of params.activeRentals) {
    if (!isActiveRentalOverdue(rental, params.referenceMs)) {
      continue;
    }
    const overdueAt =
      rental.overdueSince !== undefined ? rental.overdueSince : rental.reservedEnd;
    if (oldestOverdue === null || overdueAt < oldestOverdueAt) {
      oldestOverdue = rental;
      oldestOverdueAt = overdueAt;
    }
  }

  if (oldestOverdue !== null) {
    return {
      reason: "user_overdue",
      message: `Ne možeš da rezervišeš dok ne vratiš ${oldestOverdue.equipmentName}.`,
    };
  }

  const todayStart = belgradeDayStart(params.todayStartMs);
  let oldestUnpaid: UnpaidEligibilityRental | null = null;
  let oldestUnpaidAt = Infinity;

  for (const rental of params.unpaidRentals) {
    if (
      (rental.state !== "completed" && rental.state !== "closed") ||
      rental.paymentStatus !== "unpaid" ||
      rental.actualEnd === undefined
    ) {
      continue;
    }
    const blockStartDay = addCalendarDays(
      belgradeDayStart(rental.actualEnd),
      UNPAID_BLOCK_DAYS,
    );
    if (todayStart < blockStartDay) {
      continue;
    }
    if (oldestUnpaid === null || rental.actualEnd < oldestUnpaidAt) {
      oldestUnpaid = rental;
      oldestUnpaidAt = rental.actualEnd;
    }
  }

  if (oldestUnpaid !== null) {
    const formattedAmount = formatDinars(
      oldestUnpaid.amount !== undefined ? oldestUnpaid.amount : 0,
    );
    return {
      reason: "user_unpaid_blocked",
      message: `Imaš neplaćeno iznajmljivanje starije od 7 dana (${formattedAmount}). Plati ga da bi rezervisao.`,
    };
  }

  let upcomingCount = 0;
  for (const rental of params.reservedRentals) {
    if (isUpcomingReservation(rental, params.referenceMs)) {
      upcomingCount++;
    }
  }

  if (upcomingCount >= MAX_UPCOMING_RESERVATIONS) {
    return {
      reason: "limit_reached",
      message:
        "Već imaš 5 predstojećih rezervacija. Iskoristi ili otkaži neku pre nove rezervacije.",
    };
  }

  return null;
}

/**
 * Finds the earliest rental overlapping [startMs, endMs), formats its Belgrade hour span
 * (rounding partial early-return overlap ends up to the next hour), and distinguishes own vs other.
 */
export function findOverlappingConflict(params: {
  rentals: ReadonlyArray<ConflictCheckRental>;
  startMs: number;
  endMs: number;
  viewerUserId: string;
}): OverlappingConflict | null {
  if (params.endMs <= params.startMs) {
    return null;
  }

  const target: OccupiedInterval = { start: params.startMs, end: params.endMs };
  let earliestRental: ConflictCheckRental | null = null;
  let earliestInterval: OccupiedInterval | null = null;

  for (const rental of params.rentals) {
    const interval = occupiedInterval(rental);
    if (interval === null || !intervalsOverlap(interval, target)) {
      continue;
    }
    if (earliestInterval === null || interval.start < earliestInterval.start) {
      earliestRental = rental;
      earliestInterval = interval;
    }
  }

  if (earliestRental === null || earliestInterval === null) {
    return null;
  }

  const overlapStart = Math.max(params.startMs, earliestInterval.start);
  const rawOverlapEnd = Math.min(params.endMs, earliestInterval.end);
  const roundedOverlapEnd = Math.ceil(rawOverlapEnd / HOUR_MS) * HOUR_MS;

  const startHour = belgradeParts(overlapStart).hour;
  const endHour = belgradeParts(roundedOverlapEnd).hour;
  const conflictRange = `${pad2(startHour)}–${pad2(endHour)}`;
  const isOwnReservation = earliestRental.userId === params.viewerUserId;

  return {
    conflictRange,
    isOwnReservation,
    message: isOwnReservation
      ? `Već imaš rezervaciju ove opreme u terminu ${conflictRange}.`
      : `Termin više nije slobodan. Drugi korisnik je upravo rezervisao ${conflictRange}. Izaberi drugi termin.`,
  };
}

/** Returns true when a swap-candidate unit has no active rental and no reservation covering nowMs. */
export function isCandidateFreeNow(
  rentals: ReadonlyArray<CandidateFreeRental>,
  nowMs: number,
): boolean {
  for (const rental of rentals) {
    if (rental.state === "active") {
      return false;
    }
    if (
      rental.state === "reserved" &&
      rental.reservedStart <= nowMs &&
      nowMs < rental.reservedEnd
    ) {
      return false;
    }
  }
  return true;
}

/** Computes current vs candidate price estimates (in whole dinars) and signed price delta. */
export function computeSwapEstimate(
  currentPricePerHour: number,
  candidatePricePerHour: number,
  hours: number,
): SwapEstimate {
  const minutes = hours * 60;
  const currentEstimate = calculateAmount(currentPricePerHour, minutes);
  const newEstimate = calculateAmount(candidatePricePerHour, minutes);
  return {
    currentEstimate,
    newEstimate,
    priceDelta: newEstimate - currentEstimate,
  };
}

/** Formats a non-zero price delta in parentheses using Serbian thousands separators and Unicode minus. */
export function formatSignedPriceDelta(delta: number): string {
  if (delta === 0) {
    return "";
  }
  if (delta > 0) {
    return `(+${formatDinarsNumber(delta)})`;
  }
  return `(\u2212${formatDinarsNumber(Math.abs(delta))})`;
}

/** Formats an integer hour count with Serbian pluralization ("1 sat", "2 sata", "5 sati"). */
export function formatDurationHours(hours: number): string {
  const abs = Math.abs(Math.trunc(hours));
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  let unit = "sati";
  if (mod10 === 1 && mod100 !== 11) {
    unit = "sat";
  } else if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    unit = "sata";
  }
  return `${hours} ${unit}`;
}

/** Returns the first free 1-hour slot in slots, or null when none are free. */
export function defaultBookingSelection(slots: ReadonlyArray<DaySlot>): SlotSelection {
  for (const slot of slots) {
    if (slot.state === "free") {
      return { startHour: slot.startHour, endHour: slot.endHour };
    }
  }
  return null;
}

/** Returns true if any slot in [startHour, endHour) is marked busy. */
export function hasBusySlotInRange(
  startHour: number,
  endHour: number,
  slots: ReadonlyArray<DaySlot>,
): boolean {
  if (endHour <= startHour) {
    return false;
  }
  return slots.some(
    (slot) =>
      slot.startHour >= startHour &&
      slot.startHour < endHour &&
      slot.state === "busy",
  );
}

function isRangeAllFree(
  startHour: number,
  endHour: number,
  slots: ReadonlyArray<DaySlot>,
): boolean {
  if (endHour <= startHour) {
    return false;
  }
  for (let hour = startHour; hour < endHour; hour++) {
    const slot = slots.find((s) => s.startHour === hour);
    if (!slot || slot.state !== "free") {
      return false;
    }
  }
  return true;
}

/**
 * Updates a contiguous [startHour, endHour) booking selection when the user taps a slot.
 * Taps on non-free slots are ignored; contiguous valid selections extend forward/backward;
 * non-adjacent taps, taps inside the selection, or invalid current spans reset to [tappedHour, tappedHour + 1).
 */
export function computeNextSlotRange(
  currentSelection: SlotSelection,
  tappedHour: number,
  slots: ReadonlyArray<DaySlot>,
): SlotSelection {
  const tappedSlot = slots.find((slot) => slot.startHour === tappedHour);
  if (!tappedSlot || tappedSlot.state !== "free") {
    return currentSelection;
  }

  if (
    currentSelection !== null &&
    isRangeAllFree(currentSelection.startHour, currentSelection.endHour, slots)
  ) {
    if (tappedHour === currentSelection.endHour) {
      return { startHour: currentSelection.startHour, endHour: tappedHour + 1 };
    }
    if (tappedHour === currentSelection.startHour - 1) {
      return { startHour: tappedHour, endHour: currentSelection.endHour };
    }
  }

  return { startHour: tappedHour, endHour: tappedHour + 1 };
}

/**
 * Validates booking day and hour range selection against horizon, working day, future-start,
 * hour bounds, and busy-slot constraints.
 */
export function validateBookingSelection(params: {
  dayStartMs: number;
  startHour: number | null;
  endHour: number | null;
  isWorkingDay: boolean;
  slots: ReadonlyArray<DaySlot>;
  todayStartMs: number;
  currentHourStartMs: number;
}): TermValidationError[] {
  if (!isBelgradeDayStartInHorizon(params.dayStartMs, params.todayStartMs)) {
    return [
      {
        field: "day",
        message: "Dan mora biti od danas do najviše 30 dana unapred.",
      },
    ];
  }

  if (!params.isWorkingDay || !isWorkingDay(params.dayStartMs)) {
    return [
      {
        field: "day",
        message: "Subota i nedelja su neradni dani. Izaberi radni dan.",
      },
    ];
  }

  if (params.startHour === null || params.endHour === null) {
    const errors: TermValidationError[] = [];

    if (params.startHour === null) {
      errors.push({ field: "startHour", message: "Izaberi početni sat." });
    } else if (
      !Number.isInteger(params.startHour) ||
      params.startHour < WORKING_START_HOUR ||
      params.startHour >= WORKING_END_HOUR
    ) {
      errors.push({
        field: "startHour",
        message: "Početni sat mora biti ceo sat između 08:00 i 19:00.",
      });
    } else {
      const termStartMs = slotToMs(
        belgradeDateOf(params.dayStartMs),
        params.startHour,
        0,
      );
      if (termStartMs <= belgradeHourStart(params.currentHourStartMs)) {
        errors.push({
          field: "startHour",
          message: "Početak termina mora biti u budućnosti.",
        });
      } else if (
        hasBusySlotInRange(params.startHour, params.startHour + 1, params.slots)
      ) {
        errors.push({
          field: "startHour",
          message: "Izabrani opseg zahvata zauzet termin. Izaberi slobodne sate.",
        });
      }
    }

    if (params.endHour === null) {
      errors.push({ field: "endHour", message: "Izaberi krajnji sat." });
    } else if (
      !Number.isInteger(params.endHour) ||
      params.endHour <= WORKING_START_HOUR ||
      params.endHour > WORKING_END_HOUR
    ) {
      errors.push({
        field: "endHour",
        message: "Krajnji sat mora biti ceo sat između 09:00 i 20:00.",
      });
    }

    return errors;
  }

  const termErrors = validateTermFilter(
    {
      dayStartMs: params.dayStartMs,
      startHour: params.startHour,
      endHour: params.endHour,
    },
    params.todayStartMs,
    params.currentHourStartMs,
  );

  if (termErrors.length > 0) {
    return termErrors;
  }

  if (hasBusySlotInRange(params.startHour, params.endHour, params.slots)) {
    const startBusy = params.slots.some(
      (slot) => slot.startHour === params.startHour && slot.state === "busy",
    );
    return [
      {
        field: startBusy ? "startHour" : "endHour",
        message: "Izabrani opseg zahvata zauzet termin. Izaberi slobodne sate.",
      },
    ];
  }

  return [];
}

/** Parses optional booking route query params with safe fallbacks for malformed or out-of-horizon inputs. */
export function parseBookingRouteParams(
  raw: {
    equipmentId?: string;
    day?: string;
    startHour?: string;
    endHour?: string;
  },
  todayStartMs: number,
  currentHourStartMs: number,
): {
  equipmentId: string;
  dayStartMs: number;
  initialRange: SlotSelection;
} {
  const equipmentId = typeof raw.equipmentId === "string" ? raw.equipmentId : "";
  const parsedDay = parseStrictInt(raw.day);
  const hasValidDay =
    parsedDay !== null && isBelgradeDayStartInHorizon(parsedDay, todayStartMs);
  const dayStartMs = hasValidDay
    ? parsedDay
    : defaultSelectedDayStartMs(todayStartMs, currentHourStartMs);

  if (!hasValidDay || !isWorkingDay(dayStartMs)) {
    return { equipmentId, dayStartMs, initialRange: null };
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
    return { equipmentId, dayStartMs, initialRange: null };
  }

  return {
    equipmentId,
    dayStartMs,
    initialRange: { startHour, endHour },
  };
}
