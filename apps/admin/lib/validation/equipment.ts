import { z } from "zod";
import {
  equipmentDescriptionError,
  equipmentNameError,
  equipmentPhotoFileError,
  equipmentPriceError,
  equipmentTypeError,
  inspectionPeriodError,
  parseIntegerInput,
} from "@bumerang/backend/convex/lib/validation";

export type EquipmentFormMode = "create" | "edit";

function addFieldError(
  ctx: z.RefinementCtx,
  path: string,
  message: string | null,
) {
  if (message !== null) {
    ctx.addIssue({
      code: "custom",
      path: [path],
      message,
    });
  }
}

/** Shared client-side schema for equipment create (W7) and edit (W8) forms. */
export function createEquipmentFormSchema(mode: EquipmentFormMode) {
  return z
    .object({
      name: z.string(),
      type: z.string(),
      description: z.string(),
      pricePerHour: z.string(),
      inspectionPeriodDays: z.string(),
      photo: z.custom<File | null>(
        (value) =>
          value === null ||
          (typeof File !== "undefined" && value instanceof File),
      ),
    })
    .superRefine((value, ctx) => {
      addFieldError(ctx, "name", equipmentNameError(value.name));
      addFieldError(ctx, "type", equipmentTypeError(value.type));
      addFieldError(
        ctx,
        "description",
        equipmentDescriptionError(value.description),
      );
      addFieldError(
        ctx,
        "pricePerHour",
        equipmentPriceError(parseIntegerInput(value.pricePerHour)),
      );
      addFieldError(
        ctx,
        "inspectionPeriodDays",
        inspectionPeriodError(parseIntegerInput(value.inspectionPeriodDays)),
      );

      if (mode === "create" || value.photo !== null) {
        addFieldError(ctx, "photo", equipmentPhotoFileError(value.photo));
      }
    });
}

export type EquipmentFormValues = z.infer<
  ReturnType<typeof createEquipmentFormSchema>
>;
