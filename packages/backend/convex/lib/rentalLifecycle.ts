// Pure rental lifecycle rules for pickup, return, extension, reminders, and active snapshots.
// Zero Convex imports so web admin and mobile import this directly. Stays ES2017 (docs/adr/0001).

import type { EquipmentStatus } from "./equipmentMeta";
import { overlapsRental, type OccupancyInput, type RentalState } from "./occupancy";
import { calculateAmount, startedMinutes } from "./pricing";
import {
  WORKING_END_HOUR,
  addCalendarDays,
  belgradeDateOf,
  belgradeDayStart,
  belgradeParts,
  formatBelgradeTime,
  isWorkingHours,
  nextReturnPossibleAt,
  pickupWindowStart,
  slotToMs,
} from "./time";
import { statusReasonError } from "./validation";

const HOUR_MS = 3_600_000;

const WEEKDAY_GENITIVE = [
  "nedelje",
  "ponedeljka",
  "utorka",
  "srede",
  "četvrtka",
  "petka",
  "subote",
] as const;

export const RETURN_PHOTO_LIMIT = 3;

export const PREDECESSOR_LATE_DESCRIPTION =
  "Prethodni korisnik još nije vratio opremu. Rezervacija važi dok traje tvoj termin.";

export const NOT_ACTIVE_MESSAGE = "Ovo iznajmljivanje više nije aktivno.";

export const EXTENSION_END_UNAVAILABLE_MESSAGE =
  "Izabrani kraj nije moguć. Izaberi kraj sa liste.";

export const CLIENT_MESSAGES = {
  cameraForScan: "Za skeniranje je potrebna dozvola za kameru.",
  cameraForReturn: "Za vraćanje je potrebna dozvola za kameru.",
  cameraForPhoto: "Za fotografiju je potrebna dozvola za kameru.",
  returnNotRecorded: "Vraćanje nije zabeleženo, obračun teče dalje.",
} as const;

export type Rejection<R extends string> = {
  ok: false;
  reason: R;
  message: string;
  at?: number;
};

export type PickupRejectReason =
  | "not_reserved"
  | "too_early"
  | "ended"
  | "equipment_unavailable"
  | "predecessor_late"
  | "busy_until"
  | "wrong_code"
  | "unknown_code";

export type ReturnRejectReason =
  | "not_active"
  | "place_closed"
  | "wrong_place"
  | "unknown_code"
  | "photos_required"
  | "too_many_photos";

export type ExtensionBlockReason =
  | "overdue"
  | "user_overdue_elsewhere"
  | "equipment_unavailable"
  | "at_closing"
  | "next_hour_busy";

export type ExtensionOption = {
  end: number;
  addedHours: number;
  addedEstimate: number;
};

export type ExtensionOptionsResult = {
  options: ExtensionOption[];
  maxEnd: number | null;
  blocked: { reason: ExtensionBlockReason; message: string } | null;
  notice: string | null;
};

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function blockedExtension(
  reason: ExtensionBlockReason,
  message: string,
): ExtensionOptionsResult {
  return {
    options: [],
    maxEnd: null,
    blocked: { reason, message },
    notice: null,
  };
}

/** Formats the earliest pickup opening message for a window start timestamp. */
export function pickupAvailableFromMessage(windowStartMs: number): string {
  return `Preuzimanje je moguće od ${formatBelgradeTime(windowStartMs)}.`;
}

/** Day label for the next Belgrade 08:00 return opening: "danas", "sutra" or the genitive weekday. */
export function returnPossibleDayLabel(now: number): string {
  const next = nextReturnPossibleAt(now);
  const nowDay = belgradeDayStart(now);
  const nextDay = belgradeDayStart(next);

  if (nextDay === nowDay) {
    return "danas";
  }
  if (nextDay === addCalendarDays(nowDay, 1)) {
    return "sutra";
  }
  return WEEKDAY_GENITIVE[belgradeParts(next).weekday];
}

/** Formats the closed pickup-and-return place message with the next Belgrade 08:00 opening day. */
export function placeClosedMessage(now: number): string {
  return `Mesto je zatvoreno. Vraćanje je moguće od ${returnPossibleDayLabel(now)} u 08:00.`;
}

/** Evaluates pickup eligibility and QR code match in deterministic rule order. */
export function pickupDecision(p: {
  rental: {
    equipmentId: string;
    state: RentalState;
    reservedStart: number;
    reservedEnd: number;
  };
  scannedEquipmentId: string | null;
  scannedIsPlace: boolean;
  equipmentStatus: EquipmentStatus | null;
  activeHolder: { reservedEnd: number } | null;
  runningReservation: { reservedEnd: number } | null;
  now: number;
}): { ok: true } | Rejection<PickupRejectReason> {
  if (p.rental.state !== "reserved") {
    return {
      ok: false,
      reason: "not_reserved",
      message: "Ova rezervacija više nije za preuzimanje.",
    };
  }

  const windowStart = pickupWindowStart(p.rental.reservedStart);
  if (p.now < windowStart) {
    return {
      ok: false,
      reason: "too_early",
      message: pickupAvailableFromMessage(windowStart),
      at: windowStart,
    };
  }

  if (p.now >= p.rental.reservedEnd) {
    return {
      ok: false,
      reason: "ended",
      message: "Termin je završen. Preuzimanje više nije moguće.",
    };
  }

  if (p.equipmentStatus !== "available") {
    return {
      ok: false,
      reason: "equipment_unavailable",
      message: "Oprema trenutno nije dostupna za preuzimanje.",
    };
  }

  if (p.activeHolder !== null) {
    if (p.now >= p.activeHolder.reservedEnd) {
      return {
        ok: false,
        reason: "predecessor_late",
        message: "Oprema kasni sa vraćanjem.",
      };
    }
    return {
      ok: false,
      reason: "busy_until",
      message: `Oprema je zauzeta do ${formatBelgradeTime(p.activeHolder.reservedEnd)}.`,
      at: p.activeHolder.reservedEnd,
    };
  }

  if (p.runningReservation !== null) {
    return {
      ok: false,
      reason: "busy_until",
      message: `Oprema je zauzeta do ${formatBelgradeTime(p.runningReservation.reservedEnd)}.`,
      at: p.runningReservation.reservedEnd,
    };
  }

  if (
    p.scannedIsPlace ||
    (p.scannedEquipmentId !== null && p.scannedEquipmentId !== p.rental.equipmentId)
  ) {
    return {
      ok: false,
      reason: "wrong_code",
      message: "Ovaj QR kod ne pripada opremi iz rezervacije.",
    };
  }

  if (p.scannedEquipmentId === null) {
    return {
      ok: false,
      reason: "unknown_code",
      message: "QR kod nije prepoznat.",
    };
  }

  return { ok: true };
}

/** Finds another reserved rental whose [reservedStart, reservedEnd) slot contains now. */
export function findRunningReservation<
  T extends { _id: string; state: RentalState; reservedStart: number; reservedEnd: number },
>(rows: ReadonlyArray<T>, forRentalId: string, now: number): T | null {
  for (const row of rows) {
    if (
      row._id !== forRentalId &&
      row.state === "reserved" &&
      row.reservedStart <= now &&
      now < row.reservedEnd
    ) {
      return row;
    }
  }
  return null;
}

/** Evaluates return eligibility, working hours, place QR code, and optional photo count. */
export function returnDecision(p: {
  rental: { state: RentalState };
  scannedIsPlace: boolean;
  scannedKnown: boolean;
  photoCount?: number;
  now: number;
}): { ok: true } | Rejection<ReturnRejectReason> {
  if (p.rental.state !== "active") {
    return {
      ok: false,
      reason: "not_active",
      message: NOT_ACTIVE_MESSAGE,
    };
  }

  if (!isWorkingHours(p.now)) {
    return {
      ok: false,
      reason: "place_closed",
      message: placeClosedMessage(p.now),
      at: nextReturnPossibleAt(p.now),
    };
  }

  if (p.scannedKnown && !p.scannedIsPlace) {
    return {
      ok: false,
      reason: "wrong_place",
      message: "Skeniraj kod mesta za preuzimanje i vraćanje.",
    };
  }

  if (!p.scannedKnown) {
    return {
      ok: false,
      reason: "unknown_code",
      message: "QR kod nije prepoznat.",
    };
  }

  if (p.photoCount !== undefined) {
    if (p.photoCount <= 0) {
      return {
        ok: false,
        reason: "photos_required",
        message: "Fotografija je obavezna.",
      };
    }
    if (p.photoCount > RETURN_PHOTO_LIMIT) {
      return {
        ok: false,
        reason: "too_many_photos",
        message: `Možeš da priložiš najviše ${RETURN_PHOTO_LIMIT} fotografije.`,
      };
    }
  }

  return { ok: true };
}

/** Computes available whole-hour extensions up to 20:00 Belgrade time or the blocking reason. */
export function extensionOptions(p: {
  rental: { _id: string; reservedEnd: number; pricePerHour: number };
  equipmentStatus: EquipmentStatus | null;
  otherRentals: ReadonlyArray<OccupancyInput & { _id: string }>;
  userOverdueElsewhere: boolean;
  now: number;
}): ExtensionOptionsResult {
  if (p.now >= p.rental.reservedEnd) {
    return blockedExtension(
      "overdue",
      "Iznajmljivanje je u prekoračenju, pa produženje nije moguće.",
    );
  }

  if (p.userOverdueElsewhere) {
    return blockedExtension(
      "user_overdue_elsewhere",
      "Produženje nije moguće dok ne vratiš opremu sa kojom kasniš.",
    );
  }

  if (p.equipmentStatus !== "available") {
    return blockedExtension(
      "equipment_unavailable",
      "Oprema više nije dostupna, pa produženje nije moguće.",
    );
  }

  const closingMs = slotToMs(belgradeDateOf(p.rental.reservedEnd), WORKING_END_HOUR, 0);
  if (p.rental.reservedEnd + HOUR_MS > closingMs) {
    return blockedExtension("at_closing", "Produženje nije moguće posle 20:00.");
  }

  const options: ExtensionOption[] = [];
  for (let k = 1; ; k += 1) {
    const candidateEnd = p.rental.reservedEnd + k * HOUR_MS;
    if (candidateEnd > closingMs) {
      break;
    }

    const candidateStart = candidateEnd - HOUR_MS;
    const busy = p.otherRentals.some(
      (other) =>
        other._id !== p.rental._id && overlapsRental(other, candidateStart, candidateEnd),
    );

    if (busy) {
      if (options.length === 0) {
        return blockedExtension(
          "next_hour_busy",
          "Sledeći sat je zauzet, pa produženje nije moguće.",
        );
      }

      const maxEnd = options[options.length - 1].end;
      const startHour = pad2(belgradeParts(candidateStart).hour);
      const endHour = pad2(belgradeParts(candidateEnd).hour);
      return {
        options,
        maxEnd,
        blocked: null,
        notice: `Sat ${startHour}–${endHour} je zauzet, pa je produženje moguće najviše do ${formatBelgradeTime(maxEnd)}.`,
      };
    }

    options.push({
      end: candidateEnd,
      addedHours: k,
      addedEstimate: calculateAmount(p.rental.pricePerHour, k * 60),
    });
  }

  const maxEnd = options[options.length - 1].end;
  return {
    options,
    maxEnd,
    blocked: null,
    notice: null,
  };
}

/** Returns true when an active rental is due for its 1-hour-before-end reminder. */
export function endReminderDue(
  r: {
    state: RentalState;
    reservedEnd: number;
    actualStart?: number;
    endReminderSentAt?: number;
  },
  now: number,
): boolean {
  const reminderStart = r.reservedEnd - HOUR_MS;
  return (
    r.state === "active" &&
    r.endReminderSentAt === undefined &&
    r.actualStart !== undefined &&
    r.actualStart < reminderStart &&
    now >= reminderStart &&
    now < r.reservedEnd
  );
}

/** Computes live elapsed minutes, current amount, overdue status, and remaining minutes. */
export function activeRentalSnapshot(
  r: { pricePerHour: number; actualStart: number; reservedEnd: number },
  now: number,
): {
  minutes: number;
  amount: number;
  isOverdue: boolean;
  overdueMinutes: number;
  minutesLeft: number;
} {
  const minutes = startedMinutes(r.actualStart, now);
  const amount = calculateAmount(r.pricePerHour, minutes);
  const isOverdue = now >= r.reservedEnd;
  const overdueMinutes = isOverdue ? Math.max(1, startedMinutes(r.reservedEnd, now)) : 0;
  const minutesLeft = isOverdue ? 0 : startedMinutes(now, r.reservedEnd);

  return {
    minutes,
    amount,
    isOverdue,
    overdueMinutes,
    minutesLeft,
  };
}

export type CloseRejectReason = "not_active" | "not_overdue" | "invalid_note";

/** Evaluates whether an admin may close an overdue rental, and returns the trimmed note. */
export function closeDecision(p: {
  rental: { state: RentalState; reservedEnd: number; overdueSince?: number };
  note: string;
  now: number;
}): { ok: true; note: string } | (Rejection<CloseRejectReason> & { field?: "note" }) {
  if (p.rental.state !== "active") {
    return { ok: false, reason: "not_active", message: NOT_ACTIVE_MESSAGE };
  }
  if (p.rental.overdueSince === undefined && p.now < p.rental.reservedEnd) {
    return {
      ok: false,
      reason: "not_overdue",
      message: "Iznajmljivanje još nije prekoračilo rezervisani kraj.",
    };
  }
  const noteError = statusReasonError(p.note);
  if (noteError !== null) {
    return { ok: false, reason: "invalid_note", message: noteError, field: "note" };
  }
  return { ok: true, note: p.note.trim() };
}
