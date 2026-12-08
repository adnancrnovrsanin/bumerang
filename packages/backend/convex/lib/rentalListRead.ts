// Pure rental list read seam: merges the active and recent reads, dedupes,
// applies admin list filters in memory, and enforces the row cap.
// Zero Convex imports so web admin imports this directly.

import type { RentalState } from "./occupancy";
import type { PaymentMethod, PaymentStatus } from "./rentalMeta";

export const RENTAL_LIST_CAP = 500;

export type RentalListFilters = {
  referenceNumber?: string;
  state?: RentalState;
  paymentStatus?: PaymentStatus;
  equipmentId?: string;
  userIds?: ReadonlySet<string>;
};

export type RentalListRow = {
  _id: string;
  userId: string;
  equipmentId: string;
  state: RentalState;
  reservedStart: number;
  reservedEnd: number;
  referenceNumber: string;
  pricePerHour: number;
  paymentStatus?: PaymentStatus;
  paymentMethod?: PaymentMethod;
  actualStart?: number;
  actualEnd?: number;
  finalAmount?: number;
  overdueSince?: number;
  endangeredCount: number;
};

/** Returns true if the row passes every filter that is defined. */
function matchesFilters(row: RentalListRow, filters: RentalListFilters): boolean {
  if (filters.referenceNumber !== undefined && row.referenceNumber !== filters.referenceNumber) {
    return false;
  }
  if (filters.state !== undefined && row.state !== filters.state) {
    return false;
  }
  if (filters.paymentStatus !== undefined && row.paymentStatus !== filters.paymentStatus) {
    return false;
  }
  if (filters.equipmentId !== undefined && row.equipmentId !== filters.equipmentId) {
    return false;
  }
  if (filters.userIds !== undefined && !filters.userIds.has(row.userId)) {
    return false;
  }
  return true;
}

/** Filters rental list rows in memory; only defined filters apply. */
export function filterRentalRows(
  rows: readonly RentalListRow[],
  filters: RentalListFilters,
): RentalListRow[] {
  return rows.filter((row) => matchesFilters(row, filters));
}

/** Concatenates active then recent, dedupes by `_id` keeping the first, filters, caps. */
export function mergeRentalReads(input: {
  active: readonly RentalListRow[];
  activeHitCap: boolean;
  recent: readonly RentalListRow[];
  recentHitCap: boolean;
  filters: RentalListFilters;
  cap?: number;
}): { rows: RentalListRow[]; truncated: boolean } {
  const cap = input.cap ?? RENTAL_LIST_CAP;
  const seen = new Set<string>();
  const deduped: RentalListRow[] = [];
  for (const row of [...input.active, ...input.recent]) {
    if (seen.has(row._id)) {
      continue;
    }
    seen.add(row._id);
    deduped.push(row);
  }

  const filtered = filterRentalRows(deduped, input.filters);
  return {
    rows: filtered.slice(0, cap),
    truncated: input.activeHitCap || input.recentHitCap || filtered.length > cap,
  };
}
