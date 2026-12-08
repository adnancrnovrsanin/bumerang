import { describe, expect, test } from "vitest";
import {
  RENTAL_LIST_CAP,
  filterRentalRows,
  mergeRentalReads,
  type RentalListRow,
} from "./rentalListRead";

function row(overrides: Partial<RentalListRow> & Pick<RentalListRow, "_id">): RentalListRow {
  return {
    userId: "u1",
    equipmentId: "e1",
    state: "reserved",
    reservedStart: 0,
    reservedEnd: 1,
    referenceNumber: "97 79-2026-1043",
    pricePerHour: 100,
    endangeredCount: 0,
    ...overrides,
  };
}

test("merges active first, dedupes by id, and applies every filter", () => {
  const active = row({ _id: "a", state: "active", userId: "u2", equipmentId: "e2" });
  const recent = [
    active,
    row({ _id: "b", state: "completed", paymentStatus: "paid", userId: "u2", equipmentId: "e2" }),
    row({ _id: "c", state: "reserved", userId: "u1", equipmentId: "e1" }),
  ];
  expect(
    mergeRentalReads({
      active: [active],
      activeHitCap: false,
      recent,
      recentHitCap: false,
      filters: {},
    }).rows.map((r) => r._id),
  ).toEqual(["a", "b", "c"]);

  expect(filterRentalRows(recent, { state: "completed" }).map((r) => r._id)).toEqual(["b"]);
  expect(filterRentalRows(recent, { paymentStatus: "paid" }).map((r) => r._id)).toEqual(["b"]);
  expect(filterRentalRows(recent, { equipmentId: "e2" }).map((r) => r._id)).toEqual(["a", "b"]);
  expect(filterRentalRows(recent, { userIds: new Set(["u1"]) }).map((r) => r._id)).toEqual(["c"]);
  expect(filterRentalRows(recent, { referenceNumber: "97 79-2026-1043" }).map((r) => r._id))
    .toEqual(["a", "b", "c"]);
  expect(filterRentalRows(recent, { referenceNumber: "97 79-2026-9999" })).toEqual([]);
});

test("keeps all active rows first at the cap and marks truncation", () => {
  const active = [row({ _id: "a1", state: "active" }), row({ _id: "a2", state: "active" })];
  const recent = [row({ _id: "r1" }), row({ _id: "r2" }), row({ _id: "r3" })];
  const result = mergeRentalReads({
    active,
    activeHitCap: false,
    recent,
    recentHitCap: false,
    filters: {},
    cap: 4,
  });
  expect(result.rows.map((r) => r._id)).toEqual(["a1", "a2", "r1", "r2"]);
  expect(result.truncated).toBe(true);
});

test("reports truncation when a read touched its own cap even under the final cap", () => {
  expect(
    mergeRentalReads({
      active: [row({ _id: "a" })],
      activeHitCap: true,
      recent: [row({ _id: "r" })],
      recentHitCap: false,
      filters: {},
    }).truncated,
  ).toBe(true);
  expect(RENTAL_LIST_CAP).toBe(500);
});
