import {
  passwordError,
  phoneError,
  requiredError,
  userEmailError,
} from '@bumerang/backend/convex/lib/validation';
import { z } from 'zod';

/**
 * Wraps a shared backend validator into a Zod refinement so mobile forms show
 * the exact same error messages as the server.
 */
function rule(check: (value: string) => string | null) {
  return (value: string, ctx: z.RefinementCtx) => {
    const message = check(value);
    if (message !== null) {
      ctx.addIssue({ code: 'custom', message });
    }
  };
}

/** M4 profile editing schema matching `users.updateProfile`. */
export const profileSchema = z.object({
  firstName: z.string().superRefine(rule((v) => requiredError(v, 'Unesi ime.'))),
  lastName: z.string().superRefine(rule((v) => requiredError(v, 'Unesi prezime.'))),
  phone: z.string().superRefine(rule(phoneError)),
  email: z.string().superRefine(rule(userEmailError)),
});

export type ProfileValues = z.infer<typeof profileSchema>;

/** M5 password change schema matching `users.changePassword`. */
export const changePasswordSchema = z
  .object({
    currentPassword: z
      .string()
      .superRefine(rule((v) => requiredError(v, 'Unesi trenutnu lozinku.'))),
    newPassword: z.string().superRefine(rule(passwordError)),
    confirmPassword: z.string(),
  })
  .refine((values) => values.newPassword === values.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Lozinke se ne poklapaju.',
  });

export type ChangePasswordValues = z.infer<typeof changePasswordSchema>;
