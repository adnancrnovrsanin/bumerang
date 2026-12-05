import {
  passwordError,
  phoneError,
  requiredError,
  userEmailError,
  usernameError,
} from '@bumerang/backend/convex/lib/validation';
import { z } from 'zod';

/**
 * A zod check from one of the backend's rules, so the form shows the same
 * message the server would return.
 */
function rule(check: (value: string) => string | null) {
  return (value: string, ctx: z.RefinementCtx) => {
    const message = check(value);
    if (message !== null) {
      ctx.addIssue({ code: 'custom', message });
    }
  };
}

export const signInSchema = z.object({
  username: z.string().trim().min(1, 'Unesite korisničko ime.'),
  // Not trimmed: the password is sent exactly as typed.
  password: z.string().min(1, 'Unesite lozinku.'),
});
export type SignInValues = z.infer<typeof signInSchema>;

/**
 * Feature Registracija. Whether the username or the email is taken, and
 * whether the password is too common, only the server knows.
 */
export const registrationSchema = z
  .object({
    firstName: z.string().superRefine(rule((v) => requiredError(v, 'Unesite ime.'))),
    lastName: z.string().superRefine(rule((v) => requiredError(v, 'Unesite prezime.'))),
    phone: z.string().superRefine(rule(phoneError)),
    email: z.string().superRefine(rule(userEmailError)),
    username: z.string().trim().superRefine(rule(usernameError)),
    password: z.string().superRefine(rule(passwordError)),
    passwordConfirmation: z.string(),
  })
  .refine((values) => values.password === values.passwordConfirmation, {
    path: ['passwordConfirmation'],
    message: 'Lozinke se ne poklapaju.',
  });
export type RegistrationValues = z.infer<typeof registrationSchema>;
