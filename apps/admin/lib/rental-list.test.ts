import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatOverdueLabel,
  getRentalDisplayAmount,
  getRentalDurationMs,
  getRentalEndDisplay,
  getRentalOverdueLabel,
  sortRentalRows,
} from "./rental-list";

const MIN = 60_000;

test("computes the live amount for active and the final amount with a fallback", () => {
  const active = { state: "active" as const, pricePerHour: 450, actualStart: 0, reservedStart: 0, reservedEnd: 99 };
  assert.equal(getRentalDisplayAmount(active, 65 * MIN), 488);
  assert.equal(
    getRentalDisplayAmount({ state: "completed", pricePerHour: 450, finalAmount: 975 }, 0),
    975,
  );
  assert.equal(
    getRentalDisplayAmount(
      { state: "closed", pricePerHour: 420, actualStart: 0, actualEnd: 210 * MIN },
      0,
    ),
    1470,
  );
  assert.equal(getRentalDisplayAmount({ state: "reserved", pricePerHour: 450 }, 0), null);
});

test("displays reserved, running, actual, and empty ends", () => {
  assert.deepEqual(getRentalEndDisplay({ state: "reserved", reservedEnd: 10 }), { kind: "reservedEnd", atMs: 10 });
  assert.deepEqual(getRentalEndDisplay({ state: "active", reservedEnd: 10 }), { kind: "running" });
  assert.deepEqual(
    getRentalEndDisplay({ state: "completed", reservedEnd: 10, actualEnd: 9 }),
    { kind: "actualEnd", atMs: 9 },
  );
  assert.deepEqual(getRentalEndDisplay({ state: "expired", reservedEnd: 10 }), { kind: "none" });
});

test("formats overdue labels and sorts in operational order", () => {
  assert.equal(formatOverdueLabel(0), "Prekoračenje");
  assert.equal(formatOverdueLabel(45 * MIN), "Prekoračenje · 45 min");
  assert.equal(formatOverdueLabel(70 * MIN), "Prekoračenje · 1 h 10 min");

  const rows = [
    { _id: "reserved", state: "reserved" as const, reservedStart: 10, reservedEnd: 11 },
    { _id: "active", state: "active" as const, reservedStart: 0, reservedEnd: 50 },
    { _id: "overdue", state: "active" as const, reservedStart: 0, reservedEnd: 10, overdueSince: 10 },
    { _id: "completed", state: "completed" as const, reservedStart: 0, reservedEnd: 2, actualEnd: 2 },
    { _id: "closed", state: "closed" as const, reservedStart: 0, reservedEnd: 3, actualEnd: 3 },
    { _id: "cancelled", state: "cancelled" as const, reservedStart: 20, reservedEnd: 21 },
  ];
  assert.deepEqual(
    sortRentalRows(rows, 60).map((r) => r._id),
    ["overdue", "active", "reserved", "closed", "completed", "cancelled"],
  );
  assert.equal(getRentalDurationMs(rows[1], 30), 30);
  // Brief fixture used raw ms (50 ms overdue); scaled to minutes so "50 min" matches the
  // brief's own Math.ceil(overdueMs / MINUTE_MS) rule.
  assert.equal(
    getRentalOverdueLabel({ ...rows[2], reservedEnd: 10 * MIN, overdueSince: 10 * MIN }, 60 * MIN),
    "Prekoračenje · 50 min",
  );
  assert.equal(getRentalOverdueLabel(rows[2], 60), "Prekoračenje · 1 min");
});
