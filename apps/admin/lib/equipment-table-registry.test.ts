import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { EQUIPMENT_STATUSES, EQUIPMENT_TYPES } from "@bumerang/backend/convex/lib/equipmentMeta";
import {
  buildEquipmentSearchParams,
  EQUIPMENT_FILTER_STATUSES,
  EQUIPMENT_FILTER_TYPES,
  EQUIPMENT_TABLE_COLUMNS,
  parseEquipmentSearchParams,
  sanitizeReturnPath,
} from "./equipment-table-registry";

describe("equipment table registry and URL state", () => {
  test("agrees with backend EQUIPMENT_TYPES and EQUIPMENT_STATUSES", () => {
    assert.deepEqual(EQUIPMENT_FILTER_TYPES, EQUIPMENT_TYPES);
    assert.deepEqual(EQUIPMENT_FILTER_STATUSES, EQUIPMENT_STATUSES);
    assert.equal(EQUIPMENT_TABLE_COLUMNS.find((c) => c.id === "name")?.isRowHeader, true);
    assert.equal(EQUIPMENT_TABLE_COLUMNS.length, 7);
  });

  test("parses valid URL params and drops unknown enum values", () => {
    assert.deepEqual(
      parseEquipmentSearchParams(new URLSearchParams("q=Sony&tip=camera&status=available")),
      { q: "Sony", tip: "camera", status: "available" },
    );
    assert.deepEqual(
      parseEquipmentSearchParams(new URLSearchParams("q=  &tip=drone&status=bogus")),
      { q: "", tip: undefined, status: undefined },
    );
  });

  test("serializes only active filters", () => {
    assert.equal(buildEquipmentSearchParams({ q: "" }), "");
    assert.equal(buildEquipmentSearchParams({ q: "Sony", tip: "camera" }), "?q=Sony&tip=camera");
    assert.equal(
      buildEquipmentSearchParams({ q: "  Sony  ", tip: "camera", status: "maintenance" }),
      "?q=Sony&tip=camera&status=maintenance",
    );
  });

  test("sanitizes ?from= return paths against open redirects (review focus #4)", () => {
    assert.equal(
      sanitizeReturnPath("/?tip=camera&status=available"),
      "/?tip=camera&status=available",
    );
    assert.equal(sanitizeReturnPath("//evil.example/steal"), "/");
    assert.equal(sanitizeReturnPath("/\\evil.example"), "/");
    assert.equal(sanitizeReturnPath("/\t/evil.example"), "/");
    assert.equal(sanitizeReturnPath("/\n/evil.example"), "/");
    assert.equal(sanitizeReturnPath("https://evil.example"), "/");
    assert.equal(sanitizeReturnPath("javascript:alert(1)"), "/");
    assert.equal(sanitizeReturnPath(""), "/");
    assert.equal(sanitizeReturnPath(null), "/");
  });
});
