import { ConvexError } from "convex/values";
import type { AppErrorCode, AppErrorData } from "./errors";

/** Creates a structured ConvexError carrying an AppErrorData payload. */
export function appError(
  code: AppErrorCode,
  message: string,
  field?: string,
): ConvexError<AppErrorData> {
  return new ConvexError<AppErrorData>(
    field === undefined ? { code, message } : { code, message, field },
  );
}
