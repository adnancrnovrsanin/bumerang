const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/;
const SANITIZE_BASE_ORIGIN = "https://bumerang.local";

/**
 * Accepts only same-origin relative paths starting with `/` (not `//` or `/\`)
 * and without control characters; every other input returns `fallback`.
 */
export function sanitizeReturnPath(raw: string | null, fallback = "/"): string {
  if (raw === null) {
    return fallback;
  }
  const trimmed = raw.trim();
  if (
    trimmed.length === 0 ||
    CONTROL_CHARS_RE.test(trimmed) ||
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\")
  ) {
    return fallback;
  }
  try {
    const parsed = new URL(trimmed, SANITIZE_BASE_ORIGIN);
    if (parsed.origin !== SANITIZE_BASE_ORIGIN) {
      return fallback;
    }
  } catch {
    return fallback;
  }
  return trimmed;
}
