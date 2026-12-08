import type { RentalState } from "@bumerang/backend/convex/lib/occupancy";
import { calculateRentalAmount, formatDuration } from "@bumerang/backend/convex/lib/pricing";
import { getRentalOverdueInfo } from "@bumerang/backend/convex/lib/rentalMeta";

export type { RentalState } from "@bumerang/backend/convex/lib/occupancy";
export type { PaymentMethod, PaymentStatus } from "@bumerang/backend/convex/lib/rentalMeta";
export {
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
} from "@bumerang/backend/convex/lib/rentalMeta";

const MINUTE_MS = 60_000;

export const RENTAL_STATE_LABELS = {
  reserved: "Rezervisano",
  active: "Aktivno",
  completed: "Završeno",
  closed: "Zatvoreno",
  cancelled: "Otkazano",
  expired: "Isteklo",
} as const satisfies Record<RentalState, string>;

export type RentalListSortable = {
  _id: string;
  state: RentalState;
  reservedStart: number;
  reservedEnd: number;
  actualEnd?: number;
  overdueSince?: number;
};

function sortRank(row: RentalListSortable, nowMs: number): number {
  switch (row.state) {
    case "active":
      return getRentalOverdueInfo(row, nowMs) !== null ? 0 : 1;
    case "reserved":
      return 2;
    case "completed":
    case "closed":
      return 3;
    case "cancelled":
    case "expired":
      return 4;
  }
}

/** Key ascending within a rank; descending ranks use a negated key. */
function sortKey(row: RentalListSortable, rank: number): number {
  switch (rank) {
    case 0:
    case 1:
      return row.reservedEnd;
    case 2:
      return row.reservedStart;
    case 3:
      return -(row.actualEnd ?? row.reservedEnd);
    default:
      return -row.reservedStart;
  }
}

/**
 * Operational order for W11: overdue active, active (by reserved end), reserved (by start),
 * completed/closed (latest end first), cancelled/expired (latest start first); ties by `_id`.
 * Returns a new array.
 */
export function sortRentalRows<T extends RentalListSortable>(rows: readonly T[], nowMs: number): T[] {
  return rows
    .map((row) => {
      const rank = sortRank(row, nowMs);
      return { row, rank, key: sortKey(row, rank) };
    })
    .sort((a, b) => a.rank - b.rank || a.key - b.key || a.row._id.localeCompare(b.row._id))
    .map((entry) => entry.row);
}

/** Current amount for active, final amount (with recomputed fallback) for completed/closed, else null. */
export function getRentalDisplayAmount(
  row: {
    state: RentalState;
    pricePerHour: number;
    actualStart?: number;
    reservedStart?: number;
    actualEnd?: number;
    reservedEnd?: number;
    finalAmount?: number;
  },
  nowMs: number,
): number | null {
  if (row.state === "active") {
    const start = row.actualStart ?? row.reservedStart;
    if (start === undefined) {
      return null;
    }
    return calculateRentalAmount(row.pricePerHour, start, nowMs).amount;
  }
  if (row.state === "completed" || row.state === "closed") {
    if (row.finalAmount !== undefined) {
      return row.finalAmount;
    }
    const start = row.actualStart ?? row.reservedStart;
    const end = row.actualEnd ?? row.reservedEnd;
    if (start === undefined || end === undefined) {
      return null;
    }
    return calculateRentalAmount(row.pricePerHour, start, end).amount;
  }
  return null;
}

/** Elapsed ms for active, actual span for completed/closed, reserved span for reserved, 0 otherwise. */
export function getRentalDurationMs(
  row: {
    state: RentalState;
    actualStart?: number;
    reservedStart?: number;
    actualEnd?: number;
    reservedEnd?: number;
  },
  nowMs: number,
): number {
  const start = row.actualStart ?? row.reservedStart;
  let end: number | undefined;
  switch (row.state) {
    case "active":
      end = nowMs;
      break;
    case "completed":
    case "closed":
      end = row.actualEnd ?? row.reservedEnd;
      break;
    case "reserved":
      end = row.reservedEnd;
      break;
    case "cancelled":
    case "expired":
      return 0;
  }
  if (start === undefined || end === undefined) {
    return 0;
  }
  return Math.max(0, end - start);
}

export type RentalEndDisplay =
  | { kind: "reservedEnd" | "actualEnd"; atMs: number }
  | { kind: "running" }
  | { kind: "none" };

/** What the "Kraj" column shows for a rental in each state. */
export function getRentalEndDisplay(row: {
  state: RentalState;
  reservedEnd: number;
  actualEnd?: number;
}): RentalEndDisplay {
  switch (row.state) {
    case "reserved":
      return { kind: "reservedEnd", atMs: row.reservedEnd };
    case "active":
      return { kind: "running" };
    case "completed":
    case "closed":
      return row.actualEnd !== undefined
        ? { kind: "actualEnd", atMs: row.actualEnd }
        : { kind: "reservedEnd", atMs: row.reservedEnd };
    case "cancelled":
    case "expired":
      return { kind: "none" };
  }
}

/** "Prekoračenje" alone for 0 started minutes, else "Prekoračenje · {formatDuration}". */
export function formatOverdueLabel(overdueMs: number): string {
  const minutes = Math.ceil(Math.max(0, overdueMs) / MINUTE_MS);
  if (minutes === 0) {
    return "Prekoračenje";
  }
  return `Prekoračenje · ${formatDuration(minutes)}`;
}

/** Overdue label for an active or late-returned rental, or null when it is not overdue. */
export function getRentalOverdueLabel(
  row: { state: RentalState; reservedEnd: number; actualEnd?: number; overdueSince?: number },
  nowMs: number,
): string | null {
  const info = getRentalOverdueInfo(row, nowMs);
  return info === null ? null : formatOverdueLabel(info.overdueMs);
}
