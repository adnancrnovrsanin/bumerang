import { ConvexError } from "convex/values";
import type { AppErrorCode, AppErrorData } from "./errors";

/** Creates a structured ConvexError carrying an AppErrorData payload. */
export function appError(
  code: AppErrorCode,
  message: string,
  extra?: string | { field?: string; reason?: string },
): ConvexError<AppErrorData> {
  const payload: AppErrorData = { code, message };
  if (typeof extra === "string") {
    payload.field = extra;
  } else if (extra !== undefined) {
    if (extra.field !== undefined) {
      payload.field = extra.field;
    }
    if (extra.reason !== undefined) {
      payload.reason = extra.reason;
    }
  }
  return new ConvexError<AppErrorData>(payload);
}
