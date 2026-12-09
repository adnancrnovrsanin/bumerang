import type { EquipmentStatus } from "@bumerang/backend/convex/lib/equipmentMeta";
import { belgradeParts, formatBelgradeTime } from "@bumerang/backend/convex/lib/time";

/** W12 line under an endangered reservation: when its user was warned about the late return. */
export function formatLateWarningLabel(lateWarnedAt: number | undefined, todayStartMs: number): string {
  if (lateWarnedAt === undefined) return "Još nije upozoren";
  const time = formatBelgradeTime(lateWarnedAt);
  if (lateWarnedAt >= todayStartMs) return `Upozorenje poslato ${time}`;
  const { day, month } = belgradeParts(lateWarnedAt);
  return `Upozorenje poslato ${day}. ${month}. u ${time}`;
}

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

/** W15 preview line for how many Rezervisano reservations the chosen equipment status cancels. */
export function formatCancellationPreview(count: number): string {
  if (count === 0) return NONE_CANCELLED;
  const form = pluralForm(count);
  if (form === "one") return `Biće otkazana ${count} rezervacija`;
  if (form === "few") return `Biće otkazane ${count} rezervacije`;
  return `Biće otkazano ${count} rezervacija`;
}

/** Toast sentence for the reservations a close cancelled; null when none were. */
export function formatCancelledToast(count: number): string | null {
  if (count === 0) return null;
  const form = pluralForm(count);
  if (form === "one") return `Otkazana ${count} rezervacija.`;
  if (form === "few") return `Otkazane ${count} rezervacije.`;
  return `Otkazano ${count} rezervacija.`;
}

/** Closing cancels Rezervisano reservations only when Dostupna equipment is withdrawn. */
export function willCancelReservations(
  current: EquipmentStatus,
  chosen: EquipmentStatus | null,
): boolean {
  return current === "available" && (chosen === "maintenance" || chosen === "excluded");
}
