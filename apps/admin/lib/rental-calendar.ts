import type { RentalState } from "@bumerang/backend/convex/lib/occupancy";
import {
  findEndangeredReservations,
  getRentalOverdueInfo,
} from "@bumerang/backend/convex/lib/rentalMeta";
import {
  addCalendarDays,
  belgradeDateOf,
  belgradeDayStart,
  belgradeHourStart,
  belgradeParts,
  formatIsoBelgradeDate,
  isWorkingDay,
  nextWorkingDayStart,
  parseIsoBelgradeDayStart,
  slotToMs,
  WORKING_END_HOUR,
  WORKING_START_HOUR,
} from "@bumerang/backend/convex/lib/time";

const HOUR_MS = 3_600_000;

const WEEKDAY_NAMES = [
  "Nedelja",
  "Ponedeljak",
  "Utorak",
  "Sreda",
  "Četvrtak",
  "Petak",
  "Subota",
] as const;

export type RentalCalendarView = "day" | "week";

export type RentalCalendarSelection = {
  view: RentalCalendarView;
  dayStartMs: number;
  equipmentId?: string;
};

/** Today when it is Monday-Friday, otherwise the next working day (Belgrade midnight). */
export function getDefaultCalendarDayStart(todayStartMs: number): number {
  return isWorkingDay(todayStartMs) ? todayStartMs : nextWorkingDayStart(todayStartMs);
}

/** Parses `?prikaz=nedelja&dan=YYYY-MM-DD&oprema=` URL state; an explicit weekend `dan` is kept. */
export function parseRentalCalendarParams(
  params: URLSearchParams,
  todayStartMs: number,
): RentalCalendarSelection {
  const rawDan = params.get("dan");
  const parsedDay = rawDan === null ? null : parseIsoBelgradeDayStart(rawDan.trim());
  const oprema = params.get("oprema")?.trim() ?? "";
  return {
    view: params.get("prikaz") === "nedelja" ? "week" : "day",
    dayStartMs: parsedDay ?? getDefaultCalendarDayStart(todayStartMs),
    equipmentId: oprema.length > 0 ? oprema : undefined,
  };
}

/** Serializes calendar state as `?[prikaz=nedelja&]dan=YYYY-MM-DD[&oprema=id]`. */
export function buildRentalCalendarParams(selection: RentalCalendarSelection): string {
  const params = new URLSearchParams();
  if (selection.view === "week") {
    params.set("prikaz", "nedelja");
  }
  params.set("dan", formatIsoBelgradeDate(selection.dayStartMs));
  const oprema = selection.equipmentId?.trim() ?? "";
  if (oprema.length > 0) {
    params.set("oprema", oprema);
  }
  return `?${params.toString()}`;
}

function weekMondayStart(dayStartMs: number): number {
  const day = belgradeDayStart(dayStartMs);
  const { weekday } = belgradeParts(day);
  const offset = weekday === 0 ? 6 : weekday - 1;
  return addCalendarDays(day, -offset);
}

/** One day for the day view; Monday-Friday of the containing week for the week view. */
export function getCalendarDays(dayStartMs: number, view: RentalCalendarView): number[] {
  if (view === "day") {
    return [dayStartMs];
  }
  const monday = weekMondayStart(dayStartMs);
  return [0, 1, 2, 3, 4].map((offset) => addCalendarDays(monday, offset));
}

/** Moves the selected day by one day (day view) or seven days (week view). */
export function shiftCalendarPeriod(
  dayStartMs: number,
  view: RentalCalendarView,
  direction: -1 | 1,
): number {
  return addCalendarDays(dayStartMs, direction * (view === "day" ? 1 : 7));
}

/** Formats a day heading, e.g. "Četvrtak, 3. 12. 2026.". */
export function formatCalendarDayLabel(dayStartMs: number): string {
  const p = belgradeParts(dayStartMs);
  return `${WEEKDAY_NAMES[p.weekday]}, ${p.day}. ${p.month}. ${p.year}.`;
}

/** Formats a week range from its first and last day, collapsing shared month and year. */
export function formatCalendarWeekLabel(days: readonly number[]): string {
  if (days.length === 0) {
    return "";
  }
  const first = belgradeDateOf(days[0]);
  const last = belgradeDateOf(days[days.length - 1]);
  if (first.year !== last.year) {
    return `${first.day}. ${first.month}. ${first.year}. – ${last.day}. ${last.month}. ${last.year}.`;
  }
  if (first.month !== last.month) {
    return `${first.day}. ${first.month}. – ${last.day}. ${last.month}. ${last.year}.`;
  }
  return `${first.day}.–${last.day}. ${last.month}. ${last.year}.`;
}

function dayWindow(dayStartMs: number): { openMs: number; closeMs: number } {
  const date = belgradeDateOf(dayStartMs);
  return {
    openMs: slotToMs(date, WORKING_START_HOUR, 0),
    closeMs: slotToMs(date, WORKING_END_HOUR, 0),
  };
}

export type CalendarIntervalInput = {
  state: RentalState;
  reservedStart: number;
  reservedEnd: number;
  actualEnd?: number;
  overdueSince?: number;
};

/**
 * Occupied interval of a rental on one Belgrade day, clamped to 08:00-20:00, or null.
 * Reserved/active: `[reservedStart, reservedEnd)`. Completed/closed: ends at the next full hour of
 * `min(actualEnd ?? reservedEnd, reservedEnd)`. Active overdue: past day to 20:00, today to the end
 * of the current hour, never on a future day. Cancelled/expired: null.
 */
export function getCalendarBlockInterval(
  rental: CalendarIntervalInput,
  dayStartMs: number,
  nowMs: number,
): { startMs: number; endMs: number } | null {
  const { openMs, closeMs } = dayWindow(dayStartMs);
  let endMs: number;
  switch (rental.state) {
    case "reserved":
      endMs = rental.reservedEnd;
      break;
    case "active": {
      if (getRentalOverdueInfo(rental, nowMs)?.kind !== "active") {
        endMs = rental.reservedEnd;
        break;
      }
      const todayStartMs = belgradeDayStart(nowMs);
      const dayStart = belgradeDayStart(dayStartMs);
      if (dayStart > todayStartMs) {
        return null;
      }
      endMs = dayStart < todayStartMs ? closeMs : belgradeHourStart(nowMs) + HOUR_MS;
      break;
    }
    case "completed":
    case "closed": {
      const end = Math.min(rental.actualEnd ?? rental.reservedEnd, rental.reservedEnd);
      endMs = Math.ceil(end / HOUR_MS) * HOUR_MS;
      break;
    }
    case "cancelled":
    case "expired":
      return null;
  }
  const startMs = Math.max(rental.reservedStart, openMs);
  const clampedEnd = Math.min(endMs, closeMs);
  return clampedEnd > startMs ? { startMs, endMs: clampedEnd } : null;
}

export type CalendarBlockLayout = {
  id: string;
  lane: number;
  laneCount: number;
  topPercent: number;
  heightPercent: number;
};

/**
 * Assigns overlapping blocks to side-by-side lanes. Blocks that only touch share a lane; each
 * overlap cluster reports its lane count. Percentages are over the 08:00-20:00 window.
 */
export function layoutCalendarBlocks(
  blocks: ReadonlyArray<{ id: string; startMs: number; endMs: number }>,
  dayStartMs: number,
): CalendarBlockLayout[] {
  const { openMs, closeMs } = dayWindow(dayStartMs);
  const windowMs = closeMs - openMs;
  const sorted = [...blocks].sort(
    (a, b) => a.startMs - b.startMs || b.endMs - a.endMs || a.id.localeCompare(b.id),
  );

  const result: CalendarBlockLayout[] = [];
  let cluster: CalendarBlockLayout[] = [];
  let laneEnds: number[] = [];
  let clusterEnd = -Infinity;

  const closeCluster = () => {
    const laneCount = laneEnds.length;
    for (const item of cluster) {
      item.laneCount = laneCount;
    }
    result.push(...cluster);
    cluster = [];
    laneEnds = [];
  };

  for (const block of sorted) {
    if (cluster.length > 0 && block.startMs >= clusterEnd) {
      closeCluster();
    }
    let lane = laneEnds.findIndex((end) => end <= block.startMs);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(block.endMs);
    } else {
      laneEnds[lane] = block.endMs;
    }
    clusterEnd = cluster.length === 0 ? block.endMs : Math.max(clusterEnd, block.endMs);
    cluster.push({
      id: block.id,
      lane,
      laneCount: 0,
      topPercent: ((block.startMs - openMs) / windowMs) * 100,
      heightPercent: ((block.endMs - block.startMs) / windowMs) * 100,
    });
  }
  if (cluster.length > 0) {
    closeCluster();
  }
  return result;
}

export type CalendarRentalInput = {
  _id: string;
  userId: string;
  userName: string;
  equipmentId: string;
  state: RentalState;
  reservedStart: number;
  reservedEnd: number;
  actualEnd?: number;
  overdueSince?: number;
};

export type CalendarBlock = {
  rentalId: string;
  equipmentId: string;
  userId: string;
  userName: string;
  state: RentalState;
  dayStartMs: number;
  startMs: number;
  endMs: number;
  isEndangered: boolean;
  lane: number;
  laneCount: number;
  topPercent: number;
  heightPercent: number;
};

/** Positioned blocks for one day, sorted by start then rental id. */
export function buildCalendarDayBlocks(params: {
  rentals: readonly CalendarRentalInput[];
  dayStartMs: number;
  nowMs: number;
  todayStartMs: number;
  endangeredIds: ReadonlySet<string>;
}): CalendarBlock[] {
  const { rentals, dayStartMs, nowMs, endangeredIds } = params;
  const placed = rentals.flatMap((rental) => {
    const interval = getCalendarBlockInterval(rental, dayStartMs, nowMs);
    return interval === null ? [] : [{ rental, ...interval }];
  });
  // Each equipment unit is its own column, so lanes are laid out per unit.
  const byEquipment = new Map<string, typeof placed>();
  for (const p of placed) {
    const group = byEquipment.get(p.rental.equipmentId);
    if (group) {
      group.push(p);
    } else {
      byEquipment.set(p.rental.equipmentId, [p]);
    }
  }
  const layout = new Map(
    [...byEquipment.values()].flatMap((group) =>
      layoutCalendarBlocks(
        group.map((p) => ({ id: p.rental._id, startMs: p.startMs, endMs: p.endMs })),
        dayStartMs,
      ).map((item) => [item.id, item] as const),
    ),
  );
  return placed
    .map(({ rental, startMs, endMs }) => {
      const geometry = layout.get(rental._id)!;
      return {
        rentalId: rental._id,
        equipmentId: rental.equipmentId,
        userId: rental.userId,
        userName: rental.userName,
        state: rental.state,
        dayStartMs,
        startMs,
        endMs,
        isEndangered: endangeredIds.has(rental._id),
        lane: geometry.lane,
        laneCount: geometry.laneCount,
        topPercent: geometry.topPercent,
        heightPercent: geometry.heightPercent,
      };
    })
    .sort((a, b) => a.startMs - b.startMs || a.rentalId.localeCompare(b.rentalId));
}

/** Ids of reserved rentals endangered by any active overdue rental in the set. */
export function findCalendarEndangeredIds(
  rentals: readonly CalendarRentalInput[],
  nowMs: number,
  todayStartMs: number,
): Set<string> {
  const ids = new Set<string>();
  for (const rental of rentals) {
    if (getRentalOverdueInfo(rental, nowMs)?.kind !== "active") {
      continue;
    }
    for (const endangered of findEndangeredReservations(rental, rentals, todayStartMs)) {
      ids.add(endangered._id);
    }
  }
  return ids;
}

/** Drops an `oprema` filter whose id is not among the loaded equipment ids. */
export function pruneMissingCalendarEquipmentFilter(
  selection: RentalCalendarSelection,
  equipmentIds: readonly string[],
): RentalCalendarSelection {
  if (selection.equipmentId === undefined || equipmentIds.includes(selection.equipmentId)) {
    return selection;
  }
  return { ...selection, equipmentId: undefined };
}
