import { belgradeParts, formatBelgradeTime } from "@bumerang/backend/convex/lib/time";

export {
  formatCancellationPreview,
  formatCancelledToast,
  willCancelReservations,
} from "./equipment-lifecycle";

/** W12 line under an endangered reservation: when its user was warned about the late return. */
export function formatLateWarningLabel(lateWarnedAt: number | undefined, todayStartMs: number): string {
  if (lateWarnedAt === undefined) return "Još nije upozoren";
  const time = formatBelgradeTime(lateWarnedAt);
  if (lateWarnedAt >= todayStartMs) return `Upozorenje poslato ${time}`;
  const { day, month } = belgradeParts(lateWarnedAt);
  return `Upozorenje poslato ${day}. ${month}. u ${time}`;
}
