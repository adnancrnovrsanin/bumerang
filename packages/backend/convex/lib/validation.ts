// Input rules shared by the backend and the apps, so a form shows the same
// message the server would return. Plain TypeScript with no Convex imports:
// the mobile app imports this file directly.

const FACULTY_EMAIL_DOMAINS = ["etf.bg.ac.rs", "student.etf.bg.ac.rs"];

/** Constraint 12: first and last name are required. */
export function requiredError(value: string, message: string): string | null {
  return value.trim() === "" ? message : null;
}

/** Assumption 41. The backend also rejects very common passwords. */
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 100;

export function passwordError(password: string): string | null {
  if ([...password].length < MIN_PASSWORD_LENGTH) {
    return `Lozinka ima najmanje ${MIN_PASSWORD_LENGTH} znakova.`;
  }
  if ([...password].length > MAX_PASSWORD_LENGTH) {
    return `Lozinka ima najviše ${MAX_PASSWORD_LENGTH} znakova.`;
  }
  if (password.trim() !== password) {
    return "Lozinka ne sme da počinje ni da se završava razmakom.";
  }
  return null;
}

const PHONE_PATTERN = /^\+?[0-9]{9,15}$/;

/**
 * Phones are stored as "+" and digits. Spaces, dashes, dots and parentheses
 * people type for readability are dropped first.
 */
export function normalizePhone(phone: string): string {
  return phone.replace(/[\s\-.()]/g, "");
}

/** Constraint 12. */
export function phoneError(phone: string): string | null {
  if (!PHONE_PATTERN.test(normalizePhone(phone))) {
    return "Telefon ima od 9 do 15 cifara, sa opcionim + na početku.";
  }
  return null;
}

// ASCII letters only: a username with č or š is hard to type on a keyboard
// without the Serbian layout.
const USERNAME_PATTERN = /^[A-Za-z0-9_]{3,20}$/;

/** Constraint 12. Whether it is taken is checked by the backend. */
export function usernameError(username: string): string | null {
  if (!USERNAME_PATTERN.test(username)) {
    return "Korisničko ime ima od 3 do 20 znakova: slova, cifre i donja crta.";
  }
  return null;
}

/** Emails are stored and compared in this form, so uniqueness ignores case. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

// A part before the @ and a domain after it; nothing else is checked
// (constraint 12).
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Any account's email, Administrator included. */
export function emailFormatError(email: string): string | null {
  if (!EMAIL_PATTERN.test(email.trim())) {
    return "Unesite ispravan email.";
  }
  return null;
}

/** Faculty email of a Korisnik account (assumption 38). */
export function userEmailError(email: string): string | null {
  const formatError = emailFormatError(email);
  if (formatError !== null) {
    return formatError;
  }
  const domain = normalizeEmail(email).split("@")[1];
  if (!FACULTY_EMAIL_DOMAINS.includes(domain)) {
    return "Email mora biti na domenu etf.bg.ac.rs ili student.etf.bg.ac.rs.";
  }
  return null;
}
