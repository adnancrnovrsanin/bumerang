import {
  formatInspectionBadgeLabel,
  type EquipmentStatus,
  type InspectionState,
} from "@bumerang/backend/convex/lib/equipmentMeta";
import {
  belgradeParts,
  formatBelgradeDate,
  formatBelgradeTime,
} from "@bumerang/backend/convex/lib/time";

type PluralForm = "one" | "few" | "many";

/** Serbian plural form of a count: 1, 21 -> one; 2-4, 22-24 -> few; the rest, 11-14 included, -> many. */
function pluralForm(count: number): PluralForm {
  const lastTwo = count % 100;
  const last = count % 10;
  if (last === 1 && lastTwo !== 11) return "one";
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return "few";
  return "many";
}

const NONE_CANCELLED = "Nijedna rezervacija se ne otkazuje.";

/** Shared preview line for how many Rezervisano reservations a status change or close cancels. */
export function formatCancellationPreview(count: number): string {
  if (count === 0) return NONE_CANCELLED;
  const form = pluralForm(count);
  if (form === "one") return `Biće otkazana ${count} rezervacija`;
  if (form === "few") return `Biće otkazane ${count} rezervacije`;
  return `Biće otkazano ${count} rezervacija`;
}

/** Toast sentence for the reservations a status change, inspection, report decision, or close cancelled; null when none were. */
export function formatCancelledToast(count: number): string | null {
  if (count === 0) return null;
  const form = pluralForm(count);
  if (form === "one") return `Otkazana ${count} rezervacija.`;
  if (form === "few") return `Otkazane ${count} rezervacije.`;
  return `Otkazano ${count} rezervacija.`;
}

/** Withdrawing cancels Rezervisano reservations only when Dostupna equipment moves to maintenance or excluded. */
export function willCancelReservations(
  current: EquipmentStatus,
  chosen: EquipmentStatus | null,
): boolean {
  return current === "available" && (chosen === "maintenance" || chosen === "excluded");
}

/** Holder link label on W10 /kontrola rows when equipment is currently checked out to a user. */
export function formatHolderStatusLabel(
  activeRental: { reservedEnd: number; overdueSince: number | null },
  todayStartMs: number,
  nowMs: number,
): string {
  const isOverdue = activeRental.overdueSince !== null || nowMs >= activeRental.reservedEnd;
  if (!isOverdue) {
    return `Kod korisnika do ${formatBelgradeTime(activeRental.reservedEnd)}`;
  }
  if (activeRental.reservedEnd >= todayStartMs) {
    return `Kod korisnika · kasni od ${formatBelgradeTime(activeRental.reservedEnd)}`;
  }
  const p = belgradeParts(activeRental.reservedEnd);
  return `Kod korisnika · kasni od ${p.day}. ${p.month}. ${formatBelgradeTime(activeRental.reservedEnd)}`;
}

/** Subtitle in the W10 InspectionDialog header with last inspection date, due date, and status badge when due/overdue. */
export function formatInspectionDialogSubtitle(eq: {
  lastInspectionAt: number;
  inspectionDueAt: number;
  inspectionState: InspectionState;
}): string {
  const base = `Poslednja ${formatBelgradeDate(eq.lastInspectionAt)} · rok ${formatBelgradeDate(eq.inspectionDueAt)}`;
  const badge = formatInspectionBadgeLabel(eq.inspectionState);
  return badge !== null ? `${base} · ${badge}` : base;
}

/** Control lock & disabled state for W9 StatusChangeDialog so radios stay disabled until preview loads. */
export function getStatusChangeDialogControlState(params: {
  preview: { equipment: { status: EquipmentStatus } } | null | undefined;
  chosenStatus: EquipmentStatus | null;
  isPending: boolean;
  submitSucceeded: boolean;
}): {
  lockMessage: string | null;
  isRadioGroupDisabled: boolean;
  isSubmitDisabled: boolean;
} {
  const { preview, chosenStatus, isPending, submitSucceeded } = params;
  if (preview === null) {
    return {
      lockMessage: "Oprema nije pronađena.",
      isRadioGroupDisabled: true,
      isSubmitDisabled: true,
    };
  }
  if (preview === undefined) {
    return {
      lockMessage: null,
      isRadioGroupDisabled: true,
      isSubmitDisabled: true,
    };
  }
  if (isPending || submitSucceeded) {
    return {
      lockMessage: null,
      isRadioGroupDisabled: isPending,
      isSubmitDisabled: true,
    };
  }
  if (chosenStatus !== null && preview.equipment.status === chosenStatus) {
    return {
      lockMessage: "Status opreme je u međuvremenu promenjen.",
      isRadioGroupDisabled: false,
      isSubmitDisabled: true,
    };
  }
  return {
    lockMessage: null,
    isRadioGroupDisabled: false,
    isSubmitDisabled: chosenStatus === null,
  };
}
