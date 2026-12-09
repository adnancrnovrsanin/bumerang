import assert from "node:assert/strict";
import { test } from "node:test";
import { slotToMs } from "@bumerang/backend/convex/lib/time";
import {
  formatCancellationPreview,
  formatCancelledToast,
  formatLateWarningLabel,
  willCancelReservations,
} from "./rental-close";

const MON = { year: 2026, month: 12, day: 7 };
const today = slotToMs(MON, 0);

test("formatLateWarningLabel", () => {
  assert.equal(formatLateWarningLabel(undefined, today), "Još nije upozoren");
  assert.equal(formatLateWarningLabel(slotToMs(MON, 10, 5), today), "Upozorenje poslato 10:05");
  assert.equal(
    formatLateWarningLabel(slotToMs({ year: 2026, month: 12, day: 4 }, 14, 5), today),
    "Upozorenje poslato 4. 12. u 14:05",
  );
});

test("formatCancellationPreview uses the Serbian plural", () => {
  assert.deepEqual([0, 1, 3, 5, 11, 21, 22].map(formatCancellationPreview), [
    "Nijedna rezervacija se ne otkazuje.", "Biće otkazana 1 rezervacija", "Biće otkazane 3 rezervacije",
    "Biće otkazano 5 rezervacija", "Biće otkazano 11 rezervacija", "Biće otkazana 21 rezervacija", "Biće otkazane 22 rezervacije",
  ]);
});
test("formatCancelledToast", () => {
  assert.deepEqual([0, 1, 2, 5].map(formatCancelledToast), [null, "Otkazana 1 rezervacija.", "Otkazane 2 rezervacije.", "Otkazano 5 rezervacija."]);
});
test("willCancelReservations only for Dostupna to a withdrawn status", () => {
  assert.equal(willCancelReservations("available", "maintenance"), true);
  assert.equal(willCancelReservations("available", "excluded"), true);
  assert.equal(willCancelReservations("available", "available"), false);
  assert.equal(willCancelReservations("maintenance", "excluded"), false);
  assert.equal(willCancelReservations("excluded", "available"), false);
  assert.equal(willCancelReservations("available", null), false);
});
