// Pure equipment, inspection, problem report, and rental metadata & labels.
// Zero Convex imports so web admin and mobile import this file directly.

import type { RentalState } from "./occupancy";
import { calendarDaysBetween, formatBelgradeTimeRange } from "./time";

export const EQUIPMENT_TYPES = [
  "camera",
  "microphone",
  "laptop",
  "projector",
  "tripod",
  "other",
] as const;

export type EquipmentType = (typeof EQUIPMENT_TYPES)[number];

export const EQUIPMENT_STATUSES = ["available", "maintenance", "excluded"] as const;

export type EquipmentStatus = (typeof EQUIPMENT_STATUSES)[number];

export type InspectionOutcome = "ok" | "maintenance" | "excluded";

export type ProblemReportStatus = "new" | "processed";

export type ProblemReportDecision = "no_action" | "maintenance" | "excluded";

export type ProblemReportSource = "reservation" | "active" | "completed" | "closed";

export type InspectionState =
  | { kind: "overdue"; daysOverdue: number }
  | { kind: "dueSoon"; daysUntilDue: number }
  | { kind: "ok"; daysUntilDue: number }
  | { kind: "notApplicable" };

export const EQUIPMENT_TYPE_LABELS: Record<EquipmentType, string> = {
  camera: "Kamera",
  microphone: "Mikrofon",
  laptop: "Laptop",
  projector: "Projektor",
  tripod: "Stativ",
  other: "Ostalo",
};

export const EQUIPMENT_STATUS_LABELS: Record<EquipmentStatus, string> = {
  available: "Dostupna",
  maintenance: "Na održavanju",
  excluded: "Isključena",
};

export const INSPECTION_OUTCOME_LABELS: Record<InspectionOutcome, string> = {
  ok: "Ispravna",
  maintenance: "Na održavanje",
  excluded: "Isključiti",
};

export const PROBLEM_REPORT_STATUS_LABELS: Record<ProblemReportStatus, string> = {
  new: "Nova",
  processed: "Obrađena",
};

export const PROBLEM_REPORT_DECISION_LABELS: Record<ProblemReportDecision, string> = {
  no_action: "Bez mera",
  maintenance: "Na održavanje",
  excluded: "Isključiti",
};

export const PROBLEM_REPORT_SOURCE_LABELS: Record<ProblemReportSource, string> = {
  reservation: "rezervacije, pre preuzimanja",
  active: "aktivnog iznajmljivanja",
  completed: "završenog iznajmljivanja",
  closed: "zatvorenog iznajmljivanja",
};

export const RENTAL_STATE_LABELS: Record<RentalState, string> = {
  reserved: "Rezervisano",
  active: "Aktivno",
  completed: "Završeno",
  closed: "Zatvoreno",
  cancelled: "Otkazano",
  expired: "Isteklo",
};

const DUE_SOON_DAYS = 7;

function formatSerbianDayUnit(days: number): "dan" | "dana" {
  return days % 10 === 1 && days % 100 !== 11 ? "dan" : "dana";
}

/**
 * Computes the inspection state for an equipment item at todayStartMs (Belgrade midnight).
 * Non-available equipment ("maintenance" or "excluded") is always "notApplicable".
 */
export function getInspectionState(
  status: EquipmentStatus,
  inspectionDueAt: number,
  todayStartMs: number,
): InspectionState {
  if (status !== "available") {
    return { kind: "notApplicable" };
  }

  const daysUntilDue = calendarDaysBetween(todayStartMs, inspectionDueAt);
  if (daysUntilDue <= 0) {
    return {
      kind: "overdue",
      daysOverdue: daysUntilDue === 0 ? 0 : -daysUntilDue,
    };
  }
  if (daysUntilDue <= DUE_SOON_DAYS) {
    return { kind: "dueSoon", daysUntilDue };
  }
  return { kind: "ok", daysUntilDue };
}

/** Formats an inspection badge label for overdue and dueSoon states, or null otherwise. */
export function formatInspectionBadgeLabel(state: InspectionState): string | null {
  switch (state.kind) {
    case "overdue":
      return state.daysOverdue === 0
        ? "Dospela danas"
        : `Kasni ${state.daysOverdue} ${formatSerbianDayUnit(state.daysOverdue)}`;
    case "dueSoon":
      return `Za ${state.daysUntilDue} ${formatSerbianDayUnit(state.daysUntilDue)}`;
    case "ok":
    case "notApplicable":
      return null;
  }
}

/** W14 detail line: "Podneta iz …" source label, with the reserved range when known. */
export function formatProblemReportSourceDetail(
  source: ProblemReportSource,
  reservedStart?: number,
  reservedEnd?: number,
): string {
  if (source === "reservation" && reservedStart !== undefined && reservedEnd !== undefined) {
    return `rezervacije ${formatBelgradeTimeRange(reservedStart, reservedEnd)}, pre preuzimanja`;
  }
  return PROBLEM_REPORT_SOURCE_LABELS[source];
}
