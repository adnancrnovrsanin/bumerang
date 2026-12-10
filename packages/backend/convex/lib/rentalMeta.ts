// Pure rental metadata: payment labels, overdue detection, and endangered reservations.
// Zero Convex imports so web admin and mobile import this directly.

import { isActiveRentalOverdue } from "./availability";
import type { RentalState } from "./occupancy";
import { formatDuration, startedMinutes } from "./pricing";
import { endOfNextWorkingDay, formatBelgradeShortDay, formatBelgradeTimeRange } from "./time";

export type PaymentStatus = "unpaid" | "paid";
export type PaymentMethod = "card" | "invoice" | "none";

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  unpaid: "Neplaćeno",
  paid: "Plaćeno",
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  card: "Kartica",
  invoice: "Predračun",
  none: "Bez naplate",
};

export type RentalOverdueInfo = { kind: "active" | "returned"; overdueMs: number };

/** Describes how long an active or returned rental is overdue, or null when it is not. */
export function getRentalOverdueInfo(
  rental: {
    state: RentalState;
    reservedEnd: number;
    actualEnd?: number;
    overdueSince?: number;
  },
  nowMs: number,
): RentalOverdueInfo | null {
  if (rental.state === "active") {
    if (!isActiveRentalOverdue(rental, nowMs)) {
      return null;
    }
    return { kind: "active", overdueMs: Math.max(0, nowMs - rental.reservedEnd) };
  }
  if (rental.state === "completed" || rental.state === "closed") {
    if (rental.actualEnd === undefined || rental.actualEnd <= rental.reservedEnd) {
      return null;
    }
    return { kind: "returned", overdueMs: rental.actualEnd - rental.reservedEnd };
  }
  return null;
}

export type EndangeredReservationInput = {
  _id: string;
  equipmentId: string;
  state: RentalState;
  reservedStart: number;
  reservedEnd: number;
};

/** Reserved rentals for the same equipment that start before the next working day ends. */
export function findEndangeredReservations<T extends EndangeredReservationInput>(
  overdue: { equipmentId: string; reservedEnd: number },
  reservations: readonly T[],
  todayStartMs: number,
): T[] {
  const limit = endOfNextWorkingDay(todayStartMs);
  return reservations
    .filter(
      (reservation) =>
        reservation.state === "reserved" &&
        reservation.equipmentId === overdue.equipmentId &&
        reservation.reservedStart >= overdue.reservedEnd &&
        reservation.reservedStart < limit,
    )
    .sort(
      (a, b) =>
        a.reservedStart - b.reservedStart || a._id.localeCompare(b._id),
    );
}

/** Formats the endangered-reservation count in Serbian, or null when there is none. */
export function formatEndangeredReservations(count: number): string | null {
  if (count <= 0) {
    return null;
  }
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) {
    return `Ugrožava ${count} rezervaciju`;
  }
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return `Ugrožava ${count} rezervacije`;
  }
  return `Ugrožava ${count} rezervacija`;
}

export type CancelReason = "user" | "equipment_withdrawn" | "not_returned";

export const CANCEL_REASON_LABELS: Record<CancelReason, string> = {
  user: "otkazano na tvoj zahtev",
  equipment_withdrawn: "oprema povučena iz upotrebe",
  not_returned: "oprema nije vraćena na vreme",
};

export type HistorySummaryInput = {
  state: "completed" | "closed" | "cancelled" | "expired";
  reservedStart: number;
  reservedEnd: number;
  actualStart?: number;
  actualEnd?: number;
  cancelReason?: CancelReason;
};

/** One-line history summary: day and duration for returned rentals, day and reserved range otherwise. */
export function formatHistorySummary(item: HistorySummaryInput): string {
  const returned = item.state === "completed" || item.state === "closed";
  if (returned && item.actualStart !== undefined && item.actualEnd !== undefined) {
    const base = `${formatBelgradeShortDay(item.actualStart)} · ${formatDuration(
      startedMinutes(item.actualStart, item.actualEnd),
    )}`;
    return item.state === "closed" ? `${base} · zatvorio administrator` : base;
  }
  const range = `${formatBelgradeShortDay(item.reservedStart)} · ${formatBelgradeTimeRange(
    item.reservedStart,
    item.reservedEnd,
  )}`;
  if (item.state === "cancelled" && item.cancelReason !== undefined) {
    return `${range} · ${CANCEL_REASON_LABELS[item.cancelReason]}`;
  }
  return range;
}
