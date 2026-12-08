// Pure rental metadata: payment labels, overdue detection, and endangered reservations.
// Zero Convex imports so web admin and mobile import this directly.

import { isActiveRentalOverdue } from "./availability";
import type { RentalState } from "./occupancy";
import { endOfNextWorkingDay } from "./time";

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
