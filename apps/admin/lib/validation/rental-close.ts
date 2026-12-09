import { z } from "zod";
import { statusReasonError } from "@bumerang/backend/convex/lib/validation";

/** Close overdue rental form schema (W15). */
export const rentalCloseSchema = z
  .object({
    note: z.string(),
    equipmentStatus: z.enum(["available", "maintenance", "excluded"]).nullable(),
  })
  .superRefine((value, ctx) => {
    const noteError = statusReasonError(value.note);
    if (noteError !== null) {
      ctx.addIssue({ code: "custom", path: ["note"], message: noteError });
    }
    if (value.equipmentStatus === null) {
      ctx.addIssue({
        code: "custom",
        path: ["equipmentStatus"],
        message: "Izaberi status opreme.",
      });
    }
  });

export type RentalCloseValues = z.infer<typeof rentalCloseSchema>;
