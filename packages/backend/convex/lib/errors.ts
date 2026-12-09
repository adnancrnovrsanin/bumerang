// Structured application error contracts shared by Convex functions and clients.
// Zero Convex imports so web admin and mobile import this file directly.

export const APP_ERROR_CODES = [
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  "RATE_LIMITED",
  "INVALID_UPLOAD",
] as const;

export type AppErrorCode = (typeof APP_ERROR_CODES)[number];

export type AppErrorData = {
  code: AppErrorCode;
  message: string;
  field?: string;
  reason?: string;
};

export type FieldValidationError<F extends string = string> = {
  field: F;
  message: string;
};

export const OFFLINE_ERROR_MESSAGE = "Nema veze sa serverom. Akcija nije izvršena.";

const APP_ERROR_CODE_SET: ReadonlySet<string> = new Set(APP_ERROR_CODES);

/** Type guard for structured application error payloads carried by ConvexError.data. */
export function isAppErrorData(value: unknown): value is AppErrorData {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.code !== "string" || !APP_ERROR_CODE_SET.has(candidate.code)) {
    return false;
  }
  if (typeof candidate.message !== "string") {
    return false;
  }
  if (candidate.field !== undefined && typeof candidate.field !== "string") {
    return false;
  }
  if (candidate.reason !== undefined && typeof candidate.reason !== "string") {
    return false;
  }
  return true;
}

/** Extracts an AppErrorData payload from a thrown error object, or returns null. */
export function extractAppError(error: unknown): AppErrorData | null {
  if (
    typeof error === "object" &&
    error !== null &&
    "data" in error &&
    isAppErrorData((error as { data: unknown }).data)
  ) {
    return (error as { data: AppErrorData }).data;
  }
  return null;
}
