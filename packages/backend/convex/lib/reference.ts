// Pure ISO 7064 MOD 97-10 reference number ("poziv na broj") helpers.
// Zero Convex imports so web admin and mobile import this directly.

const DIGITS_ONLY = /^[0-9]+$/;
const NORMALIZED_REFERENCE = /^[0-9]{10}$/;

/** Computes 2-digit ISO 7064 MOD 97-10 control digits for an ASCII digit base. */
export function computeMod97ControlDigits(numericBase: string): string {
  if (!DIGITS_ONLY.test(numericBase)) {
    throw new RangeError("numericBase must be non-empty ASCII digits");
  }
  const control = BigInt(98) - ((BigInt(numericBase) * BigInt(100)) % BigInt(97));
  return control.toString().padStart(2, "0");
}

/** Formats a rental pro-forma reference number as "97 CC-YYYY-SSSS". */
export function formatReferenceNumber(year: number, sequenceNumber: number): string {
  if (!Number.isInteger(year) || year < 1000 || year > 9999) {
    throw new RangeError("year must be a 4-digit integer");
  }
  if (!Number.isInteger(sequenceNumber) || sequenceNumber < 1) {
    throw new RangeError("sequenceNumber must be a positive integer");
  }
  const paddedSeq = String(sequenceNumber).padStart(4, "0");
  const base = `${year}${paddedSeq}`;
  const control = computeMod97ControlDigits(base);
  return `97 ${control}-${year}-${paddedSeq}`;
}

/** Strips whitespace/hyphens and drops leading "97" model prefix only when length >= 12. */
export function normalizeReferenceQuery(input: string): string {
  const cleaned = input.replace(/[\s-]+/g, "");
  if (cleaned.length >= 12 && cleaned.startsWith("97")) {
    return cleaned.slice(2);
  }
  return cleaned;
}

/** Canonicalizes a pasted reference to the stored "97 CC-YYYY-SSSS" form, else null. */
export function referenceLookupValue(input: string): string | null {
  const normalized = normalizeReferenceQuery(input);
  if (!NORMALIZED_REFERENCE.test(normalized)) {
    return null;
  }
  return `97 ${normalized.slice(0, 2)}-${normalized.slice(2, 6)}-${normalized.slice(6)}`;
}

/** Validates a Model 97 reference string against its leading 2-digit control code. */
export function isValidModel97Reference(input: string): boolean {
  const normalized = normalizeReferenceQuery(input);
  if (!DIGITS_ONLY.test(normalized) || normalized.length < 3) {
    return false;
  }
  const control = normalized.slice(0, 2);
  const base = normalized.slice(2);
  return computeMod97ControlDigits(base) === control;
}
