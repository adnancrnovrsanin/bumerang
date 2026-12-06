import { z } from "zod";
import {
  emailFormatError,
  passwordError,
  phoneError,
  requiredError,
} from "@bumerang/backend/convex/lib/validation";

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

/** Profile edit form schema (W3). */
export const profileSchema = z
  .object({
    firstName: z.string(),
    lastName: z.string(),
    phone: z.string(),
    email: z.string(),
  })
  .superRefine((value, ctx) => {
    addFieldError(ctx, "firstName", requiredError(value.firstName, "Unesi ime."));
    addFieldError(ctx, "lastName", requiredError(value.lastName, "Unesi prezime."));
    addFieldError(ctx, "phone", phoneError(value.phone));
    addFieldError(ctx, "email", emailFormatError(value.email));
  });

export type ProfileValues = z.infer<typeof profileSchema>;

/** Password change form schema (W4). */
export const changePasswordSchema = z
  .object({
    currentPassword: z.string(),
    newPassword: z.string(),
    confirmPassword: z.string(),
  })
  .superRefine((value, ctx) => {
    addFieldError(
      ctx,
      "currentPassword",
      requiredError(value.currentPassword, "Unesi trenutnu lozinku."),
    );
    addFieldError(ctx, "newPassword", passwordError(value.newPassword));
    if (value.confirmPassword !== value.newPassword) {
      ctx.addIssue({
        code: "custom",
        path: ["confirmPassword"],
        message: "Lozinke se ne poklapaju.",
      });
    }
  });

export type ChangePasswordValues = z.infer<typeof changePasswordSchema>;
