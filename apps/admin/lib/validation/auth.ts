import { z } from "zod";

/** Web login form (spec: Veb aplikacija, 1. Prijava). */
export const loginSchema = z.object({
  username: z.string().trim().min(1, "Unesi korisničko ime."),
  password: z.string().min(1, "Unesi lozinku."),
});

export type LoginValues = z.infer<typeof loginSchema>;
