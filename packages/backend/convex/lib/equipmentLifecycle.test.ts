import { describe, expect, test } from "vitest";
import {
  classifyInspectionQueue,
  inspectionDecision,
  reportProcessDecision,
  reportSubmitDecision,
  statusChangeDecision,
} from "./equipmentLifecycle";
import { formatProblemReportSourceDetail } from "./equipmentMeta";
import { addCalendarDays, slotToMs } from "./time";

const MON = { year: 2026, month: 12, day: 7 };
const at = (h: number, m = 0, d = MON) => slotToMs(d, h, m);

describe("statusChangeDecision", () => {
  test("rejects same status and invalid reason, allows all distinct transitions", () => {
    expect(statusChangeDecision({ currentStatus: "available", toStatus: "available", reason: "Popravka kabla" }))
      .toMatchObject({ ok: false, reason: "same_status" });
    expect(statusChangeDecision({ currentStatus: "available", toStatus: "maintenance", reason: "  abc " }))
      .toMatchObject({ ok: false, reason: "invalid_reason", field: "reason", message: "Razlog ima najmanje 5 znakova." });
    expect(statusChangeDecision({ currentStatus: "maintenance", toStatus: "available", reason: "  Popravljeno  " }))
      .toEqual({ ok: true, reason: "Popravljeno" });
    expect(statusChangeDecision({ currentStatus: "maintenance", toStatus: "excluded", reason: "Trajno oštećeno" }))
      .toEqual({ ok: true, reason: "Trajno oštećeno" });
  });
});

describe("inspectionDecision", () => {
  test("rejects unavailable, in-use, and invalid note, maps outcomes to targetStatus", () => {
    expect(inspectionDecision({ equipmentStatus: "maintenance", hasActiveRental: false, outcome: "ok", note: "" }))
      .toMatchObject({ ok: false, reason: "not_available" });
    expect(inspectionDecision({ equipmentStatus: "available", hasActiveRental: true, outcome: "ok", note: "" }))
      .toMatchObject({ ok: false, reason: "equipment_in_use" });
    expect(inspectionDecision({ equipmentStatus: "available", hasActiveRental: false, outcome: "maintenance", note: "krat" }))
      .toMatchObject({ ok: false, reason: "invalid_note", field: "note" });
    expect(inspectionDecision({ equipmentStatus: "available", hasActiveRental: false, outcome: "ok", note: "   " }))
      .toEqual({ ok: true, note: undefined, targetStatus: null });
    expect(inspectionDecision({ equipmentStatus: "available", hasActiveRental: false, outcome: "ok", note: "  OK  " }))
      .toEqual({ ok: true, note: "OK", targetStatus: null });
    expect(inspectionDecision({ equipmentStatus: "available", hasActiveRental: false, outcome: "excluded", note: "  Nije na mestu  " }))
      .toEqual({ ok: true, note: "Nije na mestu", targetStatus: "excluded" });
  });
});

describe("reportSubmitDecision", () => {
  const validDesc = "  Objektiv ima ogrebotinu.  ";
  test("reserved is reportable only inside [pickupWindowStart, reservedEnd) including 08:00 clamp", () => {
    const res10 = { state: "reserved" as const, reservedStart: at(10), reservedEnd: at(13) };
    expect(reportSubmitDecision({ rental: res10, description: validDesc, now: at(8, 59) }))
      .toMatchObject({ ok: false, reason: "outside_pickup_window" });
    expect(reportSubmitDecision({ rental: res10, description: validDesc, now: at(9, 0) }))
      .toEqual({ ok: true, description: "Objektiv ima ogrebotinu.", source: "reservation", linkPreviousRental: true });
    expect(reportSubmitDecision({ rental: res10, description: validDesc, now: at(13, 0) }))
      .toMatchObject({ ok: false, reason: "outside_pickup_window" });

    const res8 = { state: "reserved" as const, reservedStart: at(8), reservedEnd: at(10) };
    expect(reportSubmitDecision({ rental: res8, description: validDesc, now: at(7, 59) }))
      .toMatchObject({ ok: false, reason: "outside_pickup_window" });
    expect(reportSubmitDecision({ rental: res8, description: validDesc, now: at(8, 0) }))
      .toMatchObject({ ok: true, source: "reservation", linkPreviousRental: true });
  });

  test("allows active, completed, closed; rejects cancelled, expired, and bad description", () => {
    for (const state of ["active", "completed", "closed"] as const) {
      expect(
        reportSubmitDecision({
          rental: { state, reservedStart: at(10), reservedEnd: at(12) },
          description: validDesc,
          now: at(18),
        }),
      ).toEqual({ ok: true, description: "Objektiv ima ogrebotinu.", source: state, linkPreviousRental: false });
    }
    for (const state of ["cancelled", "expired"] as const) {
      expect(
        reportSubmitDecision({
          rental: { state, reservedStart: at(10), reservedEnd: at(12) },
          description: validDesc,
          now: at(11),
        }),
      ).toMatchObject({ ok: false, reason: "not_reportable" });
    }
    expect(
      reportSubmitDecision({
        rental: { state: "completed", reservedStart: at(10), reservedEnd: at(12) },
        description: "prekratko",
        now: at(15),
      }),
    ).toMatchObject({ ok: false, reason: "invalid_description", field: "description" });
  });
});

describe("reportProcessDecision", () => {
  test("rejects processed, maps no_action, same-status, and status change", () => {
    expect(reportProcessDecision({ reportStatus: "processed", equipmentStatus: "available", decision: "no_action", description: "Kvar na punjaču" }))
      .toMatchObject({ ok: false, reason: "already_processed" });
    expect(reportProcessDecision({ reportStatus: "new", equipmentStatus: "available", decision: "no_action", description: "Kvar na punjaču" }))
      .toEqual({ ok: true, targetStatus: null, willChangeStatus: false, statusReason: null });
    expect(reportProcessDecision({ reportStatus: "new", equipmentStatus: "maintenance", decision: "maintenance", description: "Kvar na punjaču" }))
      .toEqual({ ok: true, targetStatus: "maintenance", willChangeStatus: false, statusReason: null });
    expect(reportProcessDecision({ reportStatus: "new", equipmentStatus: "available", decision: "maintenance", description: "Kvar na punjaču" }))
      .toEqual({ ok: true, targetStatus: "maintenance", willChangeStatus: true, statusReason: "Prijava problema: Kvar na punjaču" });
  });
});

describe("classifyInspectionQueue", () => {
  test("groups due-today into overdue, sorts both sections, excludes unavailable and >7d", () => {
    const today = at(0);
    const items = [
      { name: "Zoom H1n", status: "available" as const, inspectionDueAt: addCalendarDays(today, -2) },
      { name: "Canon R6", status: "available" as const, inspectionDueAt: addCalendarDays(today, -2) },
      { name: "Sony A7", status: "available" as const, inspectionDueAt: addCalendarDays(today, -6) },
      { name: "Rode Pro", status: "available" as const, inspectionDueAt: today },
      { name: "Shure SM7B", status: "maintenance" as const, inspectionDueAt: addCalendarDays(today, -10) },
      { name: "Joby", status: "excluded" as const, inspectionDueAt: addCalendarDays(today, -5) },
      { name: "MacBook", status: "available" as const, inspectionDueAt: addCalendarDays(today, 3) },
      { name: "Aputure", status: "available" as const, inspectionDueAt: addCalendarDays(today, 3) },
      { name: "Lenovo", status: "available" as const, inspectionDueAt: addCalendarDays(today, 7) },
      { name: "Manfrotto", status: "available" as const, inspectionDueAt: addCalendarDays(today, 8) },
    ];
    const q = classifyInspectionQueue(items, today);
    expect(q.overdue.map((e) => [e.item.name, e.state.daysOverdue])).toEqual([
      ["Sony A7", 6],
      ["Canon R6", 2],
      ["Zoom H1n", 2],
      ["Rode Pro", 0],
    ]);
    expect(q.dueSoon.map((e) => [e.item.name, e.state.daysUntilDue])).toEqual([
      ["Aputure", 3],
      ["MacBook", 3],
      ["Lenovo", 7],
    ]);
  });

  test("formatProblemReportSourceDetail formats reservation range and other labels", () => {
    expect(formatProblemReportSourceDetail("reservation", at(10), at(13))).toBe(
      "rezervacije 10:00–13:00, pre preuzimanja",
    );
    expect(formatProblemReportSourceDetail("active")).toBe("aktivnog iznajmljivanja");
    expect(formatProblemReportSourceDetail("completed")).toBe("završenog iznajmljivanja");
    expect(formatProblemReportSourceDetail("closed")).toBe("zatvorenog iznajmljivanja");
  });
});
