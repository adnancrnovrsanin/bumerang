import { z } from "zod";
import { statusReasonError } from "@bumerang/backend/convex/lib/validation";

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
