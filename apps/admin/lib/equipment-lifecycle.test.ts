import assert from "node:assert/strict";
import test from "node:test";
import {
  formatCancellationPreview,
  formatCancelledToast,
  willCancelReservations,
} from "./equipment-lifecycle";
import { statusChangeSchema } from "./validation/equipment-lifecycle";

test("cancellation preview and toast follow Serbian plural rules", () => {
  assert.deepEqual([0, 1, 2, 5, 11, 21, 22].map(formatCancellationPreview), [
    "Nijedna rezervacija se ne otkazuje.",
    "Biće otkazana 1 rezervacija",
    "Biće otkazane 2 rezervacije",
    "Biće otkazano 5 rezervacija",
    "Biće otkazano 11 rezervacija",
    "Biće otkazana 21 rezervacija",
    "Biće otkazane 22 rezervacije",
  ]);
  assert.deepEqual([0, 1, 2, 5].map(formatCancelledToast), [
    null,
    "Otkazana 1 rezervacija.",
    "Otkazane 2 rezervacije.",
    "Otkazano 5 rezervacija.",
  ]);
  assert.equal(willCancelReservations("available", "maintenance"), true);
  assert.equal(willCancelReservations("maintenance", "excluded"), false);
});

test("statusChangeSchema validates status selection and razlog length by code points", () => {
  assert.equal(statusChangeSchema.safeParse({ toStatus: null, reason: "Popravka" }).success, false);
  assert.equal(
    statusChangeSchema.safeParse({ toStatus: "maintenance", reason: "  abcd  " }).success,
    false,
  );
  assert.equal(
    statusChangeSchema.safeParse({ toStatus: "maintenance", reason: "č".repeat(201) }).success,
    false,
  );
  assert.equal(
    statusChangeSchema.safeParse({ toStatus: "maintenance", reason: "č".repeat(200) }).success,
    true,
  );
});
