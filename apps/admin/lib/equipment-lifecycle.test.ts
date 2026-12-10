import assert from "node:assert/strict";
import test from "node:test";
import { slotToMs } from "@bumerang/backend/convex/lib/time";
import {
  formatCancellationPreview,
  formatCancelledToast,
  formatHolderStatusLabel,
  formatInspectionDialogSubtitle,
  getStatusChangeDialogControlState,
  willCancelReservations,
} from "./equipment-lifecycle";
import { inspectionSchema, statusChangeSchema } from "./validation/equipment-lifecycle";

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


const MON = { year: 2026, month: 12, day: 7 };
const PREV = { year: 2026, month: 12, day: 4 };
const today = slotToMs(MON, 0);

test("formatHolderStatusLabel covers on-time, same-day overdue, and earlier-day overdue", () => {
  assert.equal(
    formatHolderStatusLabel(
      { reservedEnd: slotToMs(MON, 16, 0), overdueSince: null },
      today,
      slotToMs(MON, 14, 0),
    ),
    "Kod korisnika do 16:00",
  );
  assert.equal(
    formatHolderStatusLabel(
      { reservedEnd: slotToMs(MON, 10, 0), overdueSince: slotToMs(MON, 10, 0) },
      today,
      slotToMs(MON, 11, 0),
    ),
    "Kod korisnika · kasni od 10:00",
  );
  assert.equal(
    formatHolderStatusLabel(
      { reservedEnd: slotToMs(PREV, 14, 0), overdueSince: slotToMs(PREV, 14, 0) },
      today,
      slotToMs(MON, 9, 0),
    ),
    "Kod korisnika · kasni od 4. 12. 14:00",
  );
});

test("formatInspectionDialogSubtitle includes badge only when overdue or dueSoon", () => {
  assert.equal(
    formatInspectionDialogSubtitle({
      lastInspectionAt: slotToMs({ year: 2026, month: 10, day: 28 }, 0),
      inspectionDueAt: slotToMs({ year: 2026, month: 11, day: 27 }, 0),
      inspectionState: { kind: "overdue", daysOverdue: 6 },
    }),
    "Poslednja 28. 10. 2026. · rok 27. 11. 2026. · Kasni 6 dana",
  );
  assert.equal(
    formatInspectionDialogSubtitle({
      lastInspectionAt: slotToMs(MON, 0),
      inspectionDueAt: slotToMs({ year: 2027, month: 1, day: 6 }, 0),
      inspectionState: { kind: "ok", daysUntilDue: 30 },
    }),
    "Poslednja 7. 12. 2026. · rok 6. 1. 2027.",
  );
});

test("inspectionSchema requires 5-200 note for withdraw outcomes and allows empty for ok", () => {
  assert.equal(inspectionSchema.safeParse({ outcome: "ok", note: "" }).success, true);
  assert.equal(inspectionSchema.safeParse({ outcome: "ok", note: "OK" }).success, true);
  assert.equal(
    inspectionSchema.safeParse({ outcome: "ok", note: "ž".repeat(201) }).success,
    false,
  );
  assert.equal(
    inspectionSchema.safeParse({ outcome: "maintenance", note: "abcd" }).success,
    false,
  );
  assert.equal(
    inspectionSchema.safeParse({ outcome: "excluded", note: "Nije na mestu" }).success,
    true,
  );
});

test("getStatusChangeDialogControlState disables radios while preview loads and locks on live status match", () => {
  assert.deepEqual(
    getStatusChangeDialogControlState({
      preview: undefined,
      chosenStatus: null,
      isPending: false,
      submitSucceeded: false,
    }),
    { lockMessage: null, isRadioGroupDisabled: true, isSubmitDisabled: true },
  );
  assert.deepEqual(
    getStatusChangeDialogControlState({
      preview: null,
      chosenStatus: null,
      isPending: false,
      submitSucceeded: false,
    }),
    {
      lockMessage: "Oprema nije pronađena.",
      isRadioGroupDisabled: true,
      isSubmitDisabled: true,
    },
  );
  assert.deepEqual(
    getStatusChangeDialogControlState({
      preview: { equipment: { status: "maintenance" } },
      chosenStatus: "maintenance",
      isPending: false,
      submitSucceeded: false,
    }),
    {
      lockMessage: "Status opreme je u međuvremenu promenjen.",
      isRadioGroupDisabled: false,
      isSubmitDisabled: true,
    },
  );
  assert.deepEqual(
    getStatusChangeDialogControlState({
      preview: { equipment: { status: "maintenance" } },
      chosenStatus: "maintenance",
      isPending: true,
      submitSucceeded: false,
    }),
    { lockMessage: null, isRadioGroupDisabled: true, isSubmitDisabled: true },
  );
  assert.deepEqual(
    getStatusChangeDialogControlState({
      preview: { equipment: { status: "maintenance" } },
      chosenStatus: "maintenance",
      isPending: false,
      submitSucceeded: true,
    }),
    { lockMessage: null, isRadioGroupDisabled: false, isSubmitDisabled: true },
  );
  assert.deepEqual(
    getStatusChangeDialogControlState({
      preview: { equipment: { status: "available" } },
      chosenStatus: null,
      isPending: false,
      submitSucceeded: false,
    }),
    { lockMessage: null, isRadioGroupDisabled: false, isSubmitDisabled: true },
  );
  assert.deepEqual(
    getStatusChangeDialogControlState({
      preview: { equipment: { status: "available" } },
      chosenStatus: "maintenance",
      isPending: false,
      submitSucceeded: false,
    }),
    { lockMessage: null, isRadioGroupDisabled: false, isSubmitDisabled: false },
  );
});
