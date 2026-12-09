import assert from "node:assert/strict";
import { test } from "node:test";
import { slotToMs } from "@bumerang/backend/convex/lib/time";
import { formatLateWarningLabel } from "./rental-close";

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
