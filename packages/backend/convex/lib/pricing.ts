// Pure pricing and currency formatting helpers (whole Serbian dinars).
// Zero Convex imports so web admin and mobile import this directly.

const MINUTE_MS = 60_000;

const DINARS_FORMATTER = new Intl.NumberFormat("sr-Latn-RS", {
  maximumFractionDigits: 0,
});

/** Counts started minutes in [startMs, endMs), returning 0 when endMs <= startMs. */
export function startedMinutes(startMs: number, endMs: number): number {
  if (endMs <= startMs) {
    return 0;
  }
  return Math.ceil((endMs - startMs) / MINUTE_MS);
}

/** Calculates whole dinars using half-up integer rounding: floor((price * min + 30) / 60). */
export function calculateAmount(pricePerHour: number, minutes: number): number {
  if (pricePerHour <= 0 || minutes <= 0) {
    return 0;
  }
  return Math.floor((pricePerHour * minutes + 30) / 60);
}

/** Computes billed started minutes and resulting whole-dinar amount for a rental span. */
export function calculateRentalAmount(
  pricePerHour: number,
  startMs: number,
  endMs: number,
): { minutes: number; amount: number } {
  const minutes = startedMinutes(startMs, endMs);
  return {
    minutes,
    amount: calculateAmount(pricePerHour, minutes),
  };
}

/** Formats a minute count as "0 min", "45 min", "2 h", or "3 h 10 min". */
export function formatDuration(minutes: number): string {
  if (minutes <= 0) {
    return "0 min";
  }
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours === 0) {
    return `${mins} min`;
  }
  if (mins === 0) {
    return `${hours} h`;
  }
  return `${hours} h ${mins} min`;
}

/** Formats whole dinars using Serbian thousand separators, e.g. "18.700". */
export function formatDinarsNumber(amount: number): string {
  return DINARS_FORMATTER.format(amount);
}

/** Formats whole dinars with currency suffix, e.g. "1.020 din". */
export function formatDinars(amount: number): string {
  return `${formatDinarsNumber(amount)} din`;
}
