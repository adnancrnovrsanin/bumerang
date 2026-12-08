// Pure rental timeline rules: pickup window, free-equipment check, due pickup
// notifications and the expiry outcome of an unclaimed reservation.
// Zero Convex imports so the time engine and web admin import this directly.
// Stays ES2017 (docs/adr/0001).

import type { RentalState } from "./occupancy";
import { pickupWindowStart } from "./time";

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
