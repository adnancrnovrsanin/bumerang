// Pure equipment lifecycle decisions for W9 status changes, W10 inspections,
// W14 problem-report processing, and M16 pre-pickup reporting.
// Zero Convex imports so the admin and mobile apps import this file directly.
// Stays ES2017 (docs/adr/0001).

import {
  type EquipmentStatus,
  type InspectionOutcome,
  type InspectionState,
  type ProblemReportDecision,
  type ProblemReportSource,
  type ProblemReportStatus,
  getInspectionState,
} from "./equipmentMeta";
import type { RentalState } from "./occupancy";
import { isPickupWindowOpen } from "./rentalTimeline";
import {
  formatReportStatusReason,
  inspectionNoteError,
  problemDescriptionError,
  statusReasonError,
} from "./validation";

export type LifecycleRejection<R extends string, F extends string = never> = {
  ok: false;
  reason: R;
  message: string;
  field?: F;
};

export type StatusChangeRejectReason = "same_status" | "invalid_reason";

/** W9: a status change needs a different target status and a 5-200 character reason. */
export function statusChangeDecision(p: {
  currentStatus: EquipmentStatus;
  toStatus: EquipmentStatus;
  reason: string;
}): { ok: true; reason: string } | LifecycleRejection<StatusChangeRejectReason, "reason"> {
  if (p.currentStatus === p.toStatus) {
    return { ok: false, reason: "same_status", message: "Oprema već ima ovaj status." };
  }
  const error = statusReasonError(p.reason, "razlog");
  if (error !== null) {
    return { ok: false, reason: "invalid_reason", message: error, field: "reason" };
  }
  return { ok: true, reason: p.reason.trim() };
}

export type InspectionRejectReason = "not_available" | "equipment_in_use" | "invalid_note";

/**
 * W10: only available equipment not currently with a user can pass a regular
 * inspection; a clean result keeps the status, other outcomes change it.
 */
export function inspectionDecision(p: {
  equipmentStatus: EquipmentStatus;
  hasActiveRental: boolean;
  outcome: InspectionOutcome;
  note: string;
}):
  | { ok: true; note?: string; targetStatus: "maintenance" | "excluded" | null }
  | LifecycleRejection<InspectionRejectReason, "note"> {
  if (p.equipmentStatus !== "available") {
    return {
      ok: false,
      reason: "not_available",
      message: "Redovna kontrola je moguća samo za dostupnu opremu.",
    };
  }
  if (p.hasActiveRental) {
    return {
      ok: false,
      reason: "equipment_in_use",
      message: "Oprema je trenutno kod korisnika i ne može se kontrolisati.",
    };
  }
  const error = inspectionNoteError(p.outcome, p.note);
  if (error !== null) {
    return { ok: false, reason: "invalid_note", message: error, field: "note" };
  }
  const trimmed = p.note.trim();
  return {
    ok: true,
    note: trimmed === "" ? undefined : trimmed,
    targetStatus: p.outcome === "ok" ? null : p.outcome,
  };
}

export type ReportSubmitRejectReason =
  | "not_reportable"
  | "outside_pickup_window"
  | "invalid_description";

/**
 * M14/M16: a problem report is filed from any rental except cancelled/expired
 * ones; a reservation is only reportable while its pickup window is open.
 */
export function reportSubmitDecision(p: {
  rental: { state: RentalState; reservedStart: number; reservedEnd: number };
  description: string;
  now: number;
}):
  | {
      ok: true;
      description: string;
      source: ProblemReportSource;
      linkPreviousRental: boolean;
    }
  | LifecycleRejection<ReportSubmitRejectReason, "description"> {
  const state = p.rental.state;
  if (state === "cancelled" || state === "expired") {
    return {
      ok: false,
      reason: "not_reportable",
      message: "Za ovu stavku nije moguće prijaviti problem.",
    };
  }
  if (state === "reserved" && !isPickupWindowOpen(p.rental, p.now)) {
    return {
      ok: false,
      reason: "outside_pickup_window",
      message: "Prijava pre preuzimanja je moguća samo dok je otvoren prozor za preuzimanje.",
    };
  }
  const error = problemDescriptionError(p.description);
  if (error !== null) {
    return { ok: false, reason: "invalid_description", message: error, field: "description" };
  }
  return {
    ok: true,
    description: p.description.trim(),
    source: state === "reserved" ? "reservation" : state,
    linkPreviousRental: state === "reserved",
  };
}

export type ReportProcessRejectReason = "already_processed";

/** W14: a new report is processed once; the decision maps to a target status. */
export function reportProcessDecision(p: {
  reportStatus: ProblemReportStatus;
  equipmentStatus: EquipmentStatus;
  decision: ProblemReportDecision;
  description: string;
}):
  | {
      ok: true;
      targetStatus: "maintenance" | "excluded" | null;
      willChangeStatus: boolean;
      statusReason: string | null;
    }
  | LifecycleRejection<ReportProcessRejectReason> {
  if (p.reportStatus !== "new") {
    return { ok: false, reason: "already_processed", message: "Ova prijava je već obrađena." };
  }
  const targetStatus = p.decision === "no_action" ? null : p.decision;
  const willChangeStatus = targetStatus !== null && targetStatus !== p.equipmentStatus;
  return {
    ok: true,
    targetStatus,
    willChangeStatus,
    statusReason: willChangeStatus ? formatReportStatusReason(p.description) : null,
  };
}

/**
 * W10 queue: available equipment split into overdue (most overdue first) and
 * due within seven days (soonest first), each section alphabetical on ties.
 */
export function classifyInspectionQueue<
  T extends { name: string; status: EquipmentStatus; inspectionDueAt: number },
>(
  items: ReadonlyArray<T>,
  todayStartMs: number,
): {
  overdue: Array<{ item: T; state: Extract<InspectionState, { kind: "overdue" }> }>;
  dueSoon: Array<{ item: T; state: Extract<InspectionState, { kind: "dueSoon" }> }>;
} {
  const overdue: Array<{ item: T; state: Extract<InspectionState, { kind: "overdue" }> }> = [];
  const dueSoon: Array<{ item: T; state: Extract<InspectionState, { kind: "dueSoon" }> }> = [];

  for (const item of items) {
    const state = getInspectionState(item.status, item.inspectionDueAt, todayStartMs);
    if (state.kind === "overdue") {
      overdue.push({ item, state });
    } else if (state.kind === "dueSoon") {
      dueSoon.push({ item, state });
    }
  }

  const byName = (
    a: { item: T },
    b: { item: T },
  ): number => a.item.name.localeCompare(b.item.name, "sr-Latn-RS");

  overdue.sort((a, b) => b.state.daysOverdue - a.state.daysOverdue || byName(a, b));
  dueSoon.sort((a, b) => a.state.daysUntilDue - b.state.daysUntilDue || byName(a, b));

  return { overdue, dueSoon };
}
