import { expect, test } from "vitest";
import { appError } from "./convexErrors";
import { extractAppError, isAppErrorData } from "./errors";

test("AppErrorData carries an optional string reason", () => {
  expect(isAppErrorData({ code: "CONFLICT", message: "x", reason: "too_early" })).toBe(true);
  expect(isAppErrorData({ code: "CONFLICT", message: "x", reason: 1 })).toBe(false);
  expect(
    extractAppError({ data: { code: "CONFLICT", message: "x", reason: "busy_until" } })?.reason,
  ).toBe("busy_until");
  expect(appError("CONFLICT", "m", { reason: "r" }).data).toEqual({
    code: "CONFLICT",
    message: "m",
    reason: "r",
  });
  expect(appError("NOT_FOUND", "m", "field").data).toEqual({
    code: "NOT_FOUND",
    message: "m",
    field: "field",
  });
});
