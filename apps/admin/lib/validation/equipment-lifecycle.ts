import { z } from "zod";
import {
  inspectionNoteError,
  statusReasonError,
} from "@bumerang/backend/convex/lib/validation";

/** Equipment status change form schema (W9). */
export const statusChangeSchema = z
  .object({
    toStatus: z.enum(["available", "maintenance", "excluded"]).nullable(),
    reason: z.string(),
  })
  .superRefine((value, ctx) => {
    if (value.toStatus === null) {
      ctx.addIssue({
        code: "custom",
        path: ["toStatus"],
        message: "Izaberi novi status opreme.",
      });
    }
    const reasonError = statusReasonError(value.reason, "razlog");
    if (reasonError !== null) {
      ctx.addIssue({ code: "custom", path: ["reason"], message: reasonError });
    }
  });

export type StatusChangeValues = z.infer<typeof statusChangeSchema>;

/** Regular inspection form schema (W10): note optional for "ok", 5-200 code points for withdrawals. */
export const inspectionSchema = z
  .object({
    outcome: z.enum(["ok", "maintenance", "excluded"]),
    note: z.string(),
  })
  .superRefine((value, ctx) => {
    const error = inspectionNoteError(value.outcome, value.note);
    if (error !== null) {
      ctx.addIssue({ code: "custom", path: ["note"], message: error });
    }
  });

export type InspectionFormValues = z.infer<typeof inspectionSchema>;
