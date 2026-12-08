import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildCalendarDayBlocks,
  buildRentalCalendarParams,
  findCalendarEndangeredIds,
  formatCalendarDayLabel,
  formatCalendarWeekLabel,
  getCalendarBlockInterval,
  getCalendarDays,
  getDefaultCalendarDayStart,
  layoutCalendarBlocks,
  parseRentalCalendarParams,
  pruneMissingCalendarEquipmentFilter,
  shiftCalendarPeriod,
} from "./rental-calendar";
import { addCalendarDays, belgradeDateOf, slotToMs } from "@bumerang/backend/convex/lib/time";

const MON = { year: 2026, month: 12, day: 7 };
const THU = { year: 2026, month: 12, day: 3 };
const FRI = { year: 2026, month: 12, day: 11 };
const SAT = { year: 2026, month: 12, day: 12 };

test("parses URL state with a working-day default and keeps a chosen weekend", () => {
  const friday = slotToMs(FRI, 0);
  assert.deepEqual(parseRentalCalendarParams(new URLSearchParams(""), friday), {
    view: "day",
    dayStartMs: friday,
    equipmentId: undefined,
  });
  const saturday = slotToMs(SAT, 0);
  assert.equal(getDefaultCalendarDayStart(saturday), slotToMs({ year: 2026, month: 12, day: 14 }, 0));
  assert.equal(parseRentalCalendarParams(new URLSearchParams(""), saturday).dayStartMs, slotToMs({ year: 2026, month: 12, day: 14 }, 0));
  assert.deepEqual(
    parseRentalCalendarParams(new URLSearchParams("prikaz=nedelja&dan=2026-12-12&oprema=e1"), friday),
    { view: "week", dayStartMs: saturday, equipmentId: "e1" },
  );
  assert.equal(
    buildRentalCalendarParams({ view: "week", dayStartMs: saturday, equipmentId: "e1" }),
    "?prikaz=nedelja&dan=2026-12-12&oprema=e1",
  );
  assert.equal(
    buildRentalCalendarParams({ view: "day", dayStartMs: friday }),
    "?dan=2026-12-11",
  );
});

test("builds day and week ranges, shifts, and labels", () => {
  const monday = slotToMs(MON, 0);
  assert.deepEqual(getCalendarDays(monday, "day"), [monday]);
  const week = getCalendarDays(monday, "week");
  assert.equal(week.length, 5);
  assert.equal(week[0], monday);
  assert.equal(week[4], addCalendarDays(monday, 4));
  assert.equal(shiftCalendarPeriod(monday, "day", 1), addCalendarDays(monday, 1));
  assert.equal(shiftCalendarPeriod(monday, "week", 1), addCalendarDays(monday, 7));
  assert.equal(formatCalendarDayLabel(slotToMs(THU, 0)), "Četvrtak, 3. 12. 2026.");
  assert.equal(formatCalendarWeekLabel(week), "7.–11. 12. 2026.");
  assert.equal(
    formatCalendarWeekLabel([slotToMs({ year: 2026, month: 11, day: 30 }, 0), slotToMs({ year: 2026, month: 12, day: 4 }, 0)]),
    "30. 11. – 4. 12. 2026.",
  );
  assert.equal(
    formatCalendarWeekLabel([slotToMs({ year: 2026, month: 12, day: 28 }, 0), slotToMs({ year: 2027, month: 1, day: 1 }, 0)]),
    "28. 12. 2026. – 1. 1. 2027.",
  );
});

test("keeps the 08-20 window 12 hours long across DST", () => {
  const dstMonday = slotToMs({ year: 2027, month: 3, day: 29 }, 0);
  const open = slotToMs(belgradeDateOf(dstMonday), 8, 0);
  const close = slotToMs(belgradeDateOf(dstMonday), 20, 0);
  assert.equal(close - open, 12 * 3_600_000);
  const laid = layoutCalendarBlocks(
    [{
      id: "x",
      startMs: slotToMs(belgradeDateOf(dstMonday), 9, 0),
      endMs: slotToMs(belgradeDateOf(dstMonday), 10, 0),
    }],
    dstMonday,
  );
  assert.equal(laid[0].topPercent, (1 / 12) * 100);
  assert.equal(laid[0].heightPercent, (1 / 12) * 100);
});

test("computes intervals for reserved, active overdue, completed early return, and clamps", () => {
  const monday = slotToMs(MON, 0);
  const now = slotToMs(MON, 15, 20);

  assert.deepEqual(
    getCalendarBlockInterval(
      { state: "reserved", reservedStart: slotToMs(MON, 10, 0), reservedEnd: slotToMs(MON, 12, 0) },
      monday,
      now,
    ),
    { startMs: slotToMs(MON, 10, 0), endMs: slotToMs(MON, 12, 0) },
  );
  assert.deepEqual(
    getCalendarBlockInterval(
      { state: "completed", reservedStart: slotToMs(MON, 9, 0), reservedEnd: slotToMs(MON, 12, 0), actualEnd: slotToMs(MON, 11, 10) },
      monday,
      now,
    ),
    { startMs: slotToMs(MON, 9, 0), endMs: slotToMs(MON, 12, 0) },
  );
  assert.deepEqual(
    getCalendarBlockInterval(
      { state: "active", reservedStart: slotToMs(MON, 10, 0), reservedEnd: slotToMs(MON, 12, 0), overdueSince: slotToMs(MON, 12, 0) },
      monday,
      now,
    ),
    { startMs: slotToMs(MON, 10, 0), endMs: slotToMs(MON, 16, 0) },
  );
  assert.equal(
    getCalendarBlockInterval(
      { state: "active", reservedStart: slotToMs(MON, 10, 0), reservedEnd: slotToMs(MON, 12, 0), overdueSince: slotToMs(MON, 12, 0) },
      addCalendarDays(monday, 1),
      now,
    ),
    null,
  );
  const prior = addCalendarDays(monday, -1);
  // Fixture fix: the block starts at reservedStart (clamped to 08:00), so the expected 08:00
  // start needs a rental that began the day before `prior` (review focus R1, multi-day active).
  const priorStart = slotToMs(belgradeDateOf(addCalendarDays(prior, -1)), 10, 0);
  const priorEnd = slotToMs(belgradeDateOf(prior), 12, 0);
  assert.deepEqual(
    getCalendarBlockInterval(
      { state: "active", reservedStart: priorStart, reservedEnd: priorEnd, overdueSince: priorEnd },
      prior,
      now,
    ),
    {
      startMs: slotToMs(belgradeDateOf(prior), 8, 0),
      endMs: slotToMs(belgradeDateOf(prior), 20, 0),
    },
  );
});

test("drops a missing equipment filter", () => {
  const selection = { view: "day" as const, dayStartMs: slotToMs(MON, 0), equipmentId: "gone" };
  assert.deepEqual(pruneMissingCalendarEquipmentFilter(selection, ["e1"]), {
    ...selection,
    equipmentId: undefined,
  });
  assert.equal(pruneMissingCalendarEquipmentFilter(selection, ["gone"]), selection);
});

test("lays overlapping blocks into lanes and leaves touching blocks full width", () => {
  const day = slotToMs(MON, 0);
  const laid = layoutCalendarBlocks(
    [
      { id: "a", startMs: slotToMs(MON, 9, 0), endMs: slotToMs(MON, 11, 0) },
      { id: "b", startMs: slotToMs(MON, 10, 0), endMs: slotToMs(MON, 12, 0) },
      { id: "c", startMs: slotToMs(MON, 11, 0), endMs: slotToMs(MON, 13, 0) },
    ],
    day,
  );
  assert.deepEqual(laid.map((b) => [b.id, b.lane, b.laneCount]), [
    ["a", 0, 2],
    ["b", 1, 2],
    ["c", 0, 2],
  ]);
  assert.equal(laid[0].topPercent, (1 / 12) * 100);
  assert.equal(laid[0].heightPercent, (2 / 12) * 100);

  const separate = layoutCalendarBlocks(
    [
      { id: "x", startMs: slotToMs(MON, 9, 0), endMs: slotToMs(MON, 10, 0) },
      { id: "y", startMs: slotToMs(MON, 11, 0), endMs: slotToMs(MON, 12, 0) },
    ],
    day,
  );
  assert.deepEqual(separate.map((b) => [b.id, b.lane, b.laneCount]), [
    ["x", 0, 1],
    ["y", 0, 1],
  ]);
});

test("marks reservations endangered by an active overdue rental", () => {
  const today = slotToMs(MON, 0);
  const nextDay = slotToMs({ year: 2026, month: 12, day: 8 }, 0);
  const rows = [
    { _id: "active", userId: "u1", userName: "Marko", equipmentId: "e1", state: "active" as const, reservedStart: slotToMs(MON, 10, 0), reservedEnd: slotToMs(MON, 12, 0), overdueSince: slotToMs(MON, 12, 0) },
    { _id: "risk", userId: "u2", userName: "Ivana", equipmentId: "e1", state: "reserved" as const, reservedStart: slotToMs({ year: 2026, month: 12, day: 8 }, 9, 0), reservedEnd: slotToMs({ year: 2026, month: 12, day: 8 }, 11, 0) },
    { _id: "safe", userId: "u3", userName: "Jelena", equipmentId: "e1", state: "reserved" as const, reservedStart: slotToMs({ year: 2026, month: 12, day: 9 }, 9, 0), reservedEnd: slotToMs({ year: 2026, month: 12, day: 9 }, 11, 0) },
  ];
  const ids = findCalendarEndangeredIds(rows, slotToMs(MON, 15, 20), today);
  assert.deepEqual([...ids], ["risk"]);
  const blocks = buildCalendarDayBlocks({
    rentals: rows,
    dayStartMs: nextDay,
    nowMs: slotToMs(MON, 15, 20),
    todayStartMs: today,
    endangeredIds: ids,
  });
  assert.equal(blocks.find((b) => b.rentalId === "risk")?.isEndangered, true);
  assert.equal(blocks.some((b) => b.rentalId === "active"), false);
});

test("lays out lanes per equipment column, not across the whole day", () => {
  const rows = [
    { _id: "a1", userId: "u1", userName: "Marko", equipmentId: "e1", state: "reserved" as const, reservedStart: slotToMs(MON, 9, 0), reservedEnd: slotToMs(MON, 11, 0) },
    { _id: "a2", userId: "u2", userName: "Ivana", equipmentId: "e1", state: "reserved" as const, reservedStart: slotToMs(MON, 10, 0), reservedEnd: slotToMs(MON, 12, 0) },
    { _id: "b1", userId: "u3", userName: "Jelena", equipmentId: "e2", state: "reserved" as const, reservedStart: slotToMs(MON, 9, 0), reservedEnd: slotToMs(MON, 11, 0) },
  ];
  const blocks = buildCalendarDayBlocks({
    rentals: rows,
    dayStartMs: slotToMs(MON, 0),
    nowMs: slotToMs(MON, 8, 0),
    todayStartMs: slotToMs(MON, 0),
    endangeredIds: new Set(),
  });
  assert.deepEqual(
    blocks.map((b) => [b.rentalId, b.lane, b.laneCount]).sort(),
    [["a1", 0, 2], ["a2", 1, 2], ["b1", 0, 1]],
  );
});
