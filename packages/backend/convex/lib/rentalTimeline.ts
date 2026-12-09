// Pure rental timeline rules: pickup window, free-equipment check, due pickup
// notifications, the expiry outcome of an unclaimed reservation, the notices
// owed to reservations behind an overdue or just-returned holder
// (equipmentNoticesDue) and the overdue reminder cadence (overdueNoticeDue).
// Zero Convex imports so the time engine and web admin import this directly.
// Stays ES2017 (docs/adr/0001).

import type { RentalState } from "./occupancy";
import { findEndangeredReservations } from "./rentalMeta";
import { isWorkingHours, pickupWindowStart } from "./time";

export type PickupCandidate = {
  _id: string;
  state: RentalState;
  reservedStart: number;
  reservedEnd: number;
  pickupNotifiedAt?: number;
};

export type PredecessorHolding = { actualStart: number; actualEnd?: number };

export type ExpiryOutcome = "expired" | "cancelled_not_returned";

/** Pickup window is the half-open [pickupWindowStart(reservedStart), reservedEnd). */
export function isPickupWindowOpen(
  rental: { reservedStart: number; reservedEnd: number },
  now: number,
): boolean {
  return pickupWindowStart(rental.reservedStart) <= now && now < rental.reservedEnd;
}

/**
 * Equipment is free for a reservation unless an active rental holds it or
 * another reserved rental's term [reservedStart, reservedEnd) contains `now`.
 */
export function isEquipmentFreeNow(params: {
  forRentalId: string;
  reserved: ReadonlyArray<PickupCandidate>;
  activeRental: { _id: string } | null;
  now: number;
}): boolean {
  if (params.activeRental !== null) return false;
  return !params.reserved.some(
    (r) =>
      r._id !== params.forRentalId &&
      r.state === "reserved" &&
      r.reservedStart <= params.now &&
      params.now < r.reservedEnd,
  );
}

/** Reservations whose pickup notification should be sent now, earliest start first. */
export function pickupNotificationsDue<T extends PickupCandidate>(params: {
  reserved: ReadonlyArray<T>;
  activeRental: { _id: string } | null;
  now: number;
}): T[] {
  const { reserved, activeRental, now } = params;
  return reserved
    .filter(
      (r) =>
        r.state === "reserved" &&
        r.pickupNotifiedAt === undefined &&
        isPickupWindowOpen(r, now) &&
        isEquipmentFreeNow({ forRentalId: r._id, reserved, activeRental, now }),
    )
    .sort((a, b) => a.reservedStart - b.reservedStart);
}

/** "cancelled_not_returned" when the predecessor held the unit during any part of the slot. */
export function expiryOutcome(
  reservation: { reservedStart: number; reservedEnd: number },
  predecessor: PredecessorHolding | null,
  now: number,
): ExpiryOutcome {
  if (predecessor === null) return "expired";
  const holdEnd = predecessor.actualEnd ?? now;
  const intersects =
    predecessor.actualStart < reservation.reservedEnd && reservation.reservedStart < holdEnd;
  return intersects ? "cancelled_not_returned" : "expired";
}

export type NoticeCandidate = PickupCandidate & {
  equipmentId: string;
  lateWarnedAt?: number;
  predecessorReturnedNotifiedAt?: number;
};

export type EquipmentNoticeKind =
  | "pickup_available"
  | "predecessor_late"
  | "predecessor_returned"
  | "predecessor_returned_pickup";

/**
 * Notices owed to the reservations of one unit, earliest start first.
 * While the holder is overdue, endangered or pickup-open reservations are warned once;
 * after the return, warned reservations learn of it (merged with the pickup notice when
 * their window is open and the unit is free); otherwise only plain pickup notices.
 */
export function equipmentNoticesDue<T extends NoticeCandidate>(p: {
  reserved: ReadonlyArray<T>;
  activeRental: { _id: string; equipmentId: string; reservedEnd: number; overdueSince?: number } | null;
  now: number;
  todayStartMs: number;
}): Array<{ rental: T; kind: EquipmentNoticeKind }> {
  const { reserved, activeRental, now, todayStartMs } = p;
  const rows = reserved.filter((r) => r.state === "reserved");
  const out: Array<{ rental: T; kind: EquipmentNoticeKind }> = [];

  if (activeRental !== null) {
    const overdue = activeRental.overdueSince !== undefined || activeRental.reservedEnd <= now;
    if (overdue) {
      const endangered = new Set(
        findEndangeredReservations(activeRental, rows, todayStartMs).map((r) => r._id),
      );
      for (const r of rows) {
        if (
          r.lateWarnedAt === undefined &&
          r.reservedStart >= activeRental.reservedEnd &&
          (endangered.has(r._id) || isPickupWindowOpen(r, now))
        ) {
          out.push({ rental: r, kind: "predecessor_late" });
        }
      }
      return out.sort((a, b) => a.rental.reservedStart - b.rental.reservedStart);
    }
  } else {
    for (const r of rows) {
      if (
        r.lateWarnedAt !== undefined &&
        r.predecessorReturnedNotifiedAt === undefined &&
        now < r.reservedEnd
      ) {
        const merged =
          isPickupWindowOpen(r, now) &&
          isEquipmentFreeNow({ forRentalId: r._id, reserved: rows, activeRental, now }) &&
          r.pickupNotifiedAt === undefined;
        out.push({ rental: r, kind: merged ? "predecessor_returned_pickup" : "predecessor_returned" });
      }
    }
  }

  // A returned notice stamped while the pickup window was already open carried the pickup
  // notice with it, so those rows get no separate pickup_available.
  const mergedIds = new Set(
    out.filter((n) => n.kind === "predecessor_returned_pickup").map((n) => n.rental._id),
  );
  for (const r of rows) {
    if (
      r.predecessorReturnedNotifiedAt !== undefined &&
      r.predecessorReturnedNotifiedAt >= pickupWindowStart(r.reservedStart)
    ) {
      mergedIds.add(r._id);
    }
  }
  for (const r of pickupNotificationsDue({ reserved: rows, activeRental, now })) {
    if (!mergedIds.has(r._id)) out.push({ rental: r, kind: "pickup_available" });
  }
  return out.sort((a, b) => a.rental.reservedStart - b.rental.reservedStart);
}

const OVERDUE_REMINDER_STEP_MS = 30 * 60_000;

/** "first" at the reserved end of an Aktivno rental, then "reminder" on 30-minute steps in working hours. */
export function overdueNoticeDue(
  rental: { state: RentalState; reservedEnd: number; overdueSince?: number; lastOverdueReminderAt?: number },
  now: number,
): "first" | "reminder" | null {
  if (rental.state !== "active") return null;
  if (rental.overdueSince === undefined) return rental.reservedEnd <= now ? "first" : null;
  if (!isWorkingHours(now)) return null;
  const k = Math.floor((now - rental.overdueSince) / OVERDUE_REMINDER_STEP_MS);
  if (k < 1) return null;
  const step = rental.overdueSince + k * OVERDUE_REMINDER_STEP_MS;
  return step > (rental.lastOverdueReminderAt ?? -Infinity) ? "reminder" : null;
}
