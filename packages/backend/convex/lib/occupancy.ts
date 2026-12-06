// Pure rental occupancy and half-open interval overlap helpers.
// Zero Convex imports so web admin and mobile import this directly.

export type RentalState =
  | "reserved"
  | "active"
  | "completed"
  | "closed"
  | "cancelled"
  | "expired";

export type OccupiedInterval = { start: number; end: number };

export type OccupancyInput = {
  state: RentalState;
  reservedStart: number;
  reservedEnd: number;
  actualEnd?: number;
};

/** Returns the half-open [start, end) interval a rental occupies, or null if non-blocking. */
export function occupiedInterval(rental: OccupancyInput): OccupiedInterval | null {
  let end: number;
  switch (rental.state) {
    case "reserved":
    case "active":
      end = rental.reservedEnd;
      break;
    case "completed":
    case "closed":
      end =
        rental.actualEnd !== undefined
          ? Math.min(rental.reservedEnd, rental.actualEnd)
          : rental.reservedEnd;
      break;
    case "cancelled":
    case "expired":
      return null;
  }

  return end > rental.reservedStart ? { start: rental.reservedStart, end } : null;
}

/** Returns true if two half-open intervals [start, end) overlap. */
export function intervalsOverlap(a: OccupiedInterval, b: OccupiedInterval): boolean {
  return a.start < b.end && b.start < a.end;
}

/** Returns true if a rental's occupied interval overlaps [start, end). */
export function overlapsRental(
  rental: OccupancyInput,
  start: number,
  end: number,
): boolean {
  if (end <= start) {
    return false;
  }
  const interval = occupiedInterval(rental);
  return interval !== null && intervalsOverlap(interval, { start, end });
}
