// Input rules shared by the backend and the apps, so a form shows the same
// message the server would return. Plain TypeScript with no Convex imports:
// the web admin and mobile apps import this file directly.

import { EQUIPMENT_TYPES, type InspectionOutcome } from "./equipmentMeta";

const FACULTY_EMAIL_DOMAINS = ["etf.bg.ac.rs", "student.etf.bg.ac.rs"];

export const EQUIPMENT_NAME_MAX = 120;
export const EQUIPMENT_DESCRIPTION_MAX = 1000;
export const PROBLEM_DESCRIPTION_MIN = 10;
export const PROBLEM_DESCRIPTION_MAX = 300;
export const STATUS_REASON_MIN = 5;
export const STATUS_REASON_MAX = 200;
export const INSPECTION_PERIOD_MIN = 7;
export const INSPECTION_PERIOD_MAX = 365;
export const EQUIPMENT_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const EQUIPMENT_PHOTO_MIME_TYPES = ["image/jpeg", "image/png"] as const;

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
    return "Unesi ispravan email.";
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

const EQUIPMENT_TYPE_SET: ReadonlySet<string> = new Set(EQUIPMENT_TYPES);
const EQUIPMENT_PHOTO_MIME_SET: ReadonlySet<string> = new Set(EQUIPMENT_PHOTO_MIME_TYPES);

/** Constraint 12: equipment name is required and at most 120 characters. */
export function equipmentNameError(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed === "") {
    return "Unesi naziv opreme.";
  }
  if ([...trimmed].length > EQUIPMENT_NAME_MAX) {
    return `Naziv ima najviše ${EQUIPMENT_NAME_MAX} znakova.`;
  }
  return null;
}

/** Constraint 12: equipment type must be one of the fixed EquipmentType values. */
export function equipmentTypeError(type: string): string | null {
  if (!EQUIPMENT_TYPE_SET.has(type)) {
    return "Izaberi tip opreme.";
  }
  return null;
}

/** Constraint 12: equipment description is required and at most 1000 characters. */
export function equipmentDescriptionError(description: string): string | null {
  const trimmed = description.trim();
  if (trimmed === "") {
    return "Unesi opis opreme.";
  }
  if ([...trimmed].length > EQUIPMENT_DESCRIPTION_MAX) {
    return `Opis ima najviše ${EQUIPMENT_DESCRIPTION_MAX} znakova.`;
  }
  return null;
}

/** Constraint 11 & 12: problem report description is trimmed and between 10 and 300 code points. */
export function problemDescriptionError(description: string): string | null {
  const trimmed = description.trim();
  if (trimmed === "") {
    return "Unesi opis problema.";
  }
  const length = [...trimmed].length;
  if (length < PROBLEM_DESCRIPTION_MIN) {
    return `Opis ima najmanje ${PROBLEM_DESCRIPTION_MIN} znakova.`;
  }
  if (length > PROBLEM_DESCRIPTION_MAX) {
    return `Opis ima najviše ${PROBLEM_DESCRIPTION_MAX} znakova.`;
  }
  return null;
}

/** Parses non-negative integer input strings; returns NaN for empty, decimals, non-digits, or non-safe integers. */
export function parseIntegerInput(raw: string): number {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return Number.NaN;
  }
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) ? parsed : Number.NaN;
}

/** Constraint 12: hourly price in RSD must be a safe integer greater than 0. */
export function equipmentPriceError(pricePerHour: number): string | null {
  if (!Number.isSafeInteger(pricePerHour) || pricePerHour <= 0) {
    return "Cena mora biti ceo broj veći od 0.";
  }
  return null;
}

/** Constraint 12: regular inspection period must be a safe integer between 7 and 365 days. */
export function inspectionPeriodError(days: number): string | null {
  if (
    !Number.isSafeInteger(days) ||
    days < INSPECTION_PERIOD_MIN ||
    days > INSPECTION_PERIOD_MAX
  ) {
    return `Period kontrole mora biti ceo broj od ${INSPECTION_PERIOD_MIN} do ${INSPECTION_PERIOD_MAX} dana.`;
  }
  return null;
}

/** Validates that a photo file is JPG or PNG and within the 5 MB limit. */
export function photoFileError(file: { type?: string | null; size: number }): string | null {
  const mime = (file.type ?? "").toLowerCase();
  if (
    !EQUIPMENT_PHOTO_MIME_SET.has(mime) ||
    !Number.isFinite(file.size) ||
    file.size <= 0 ||
    file.size > EQUIPMENT_PHOTO_MAX_BYTES
  ) {
    return "Fotografija mora biti JPG ili PNG, najviše 5 MB.";
  }
  return null;
}

/** Constraint 12: equipment photo is required (JPG/PNG, max 5 MB). */
export function equipmentPhotoFileError(
  file: { type?: string | null; size: number } | null,
): string | null {
  if (file === null) {
    return "Dodaj fotografiju opreme.";
  }
  return photoFileError(file);
}

/** Builds normalized lowercase search text for user lookup indexes. */
export function buildUserSearchText(fields: {
  firstName: string;
  lastName: string;
  username: string;
  email: string;
}): string {
  return [fields.firstName, fields.lastName, fields.username, fields.email]
    .map((part) => part.trim().toLowerCase())
    .filter((part) => part.length > 0)
    .join(" ");
}

/** Admin status note (close, W9 status-change reason): trimmed and between 5 and 200 code points. */
export function statusReasonError(
  text: string,
  label: "napomena" | "razlog" = "napomena",
): string | null {
  const trimmed = text.trim();
  const word = label === "razlog" ? "Razlog" : "Napomena";
  if (trimmed === "") {
    return label === "razlog" ? "Unesi razlog." : "Unesi napomenu.";
  }
  const length = [...trimmed].length;
  if (length < STATUS_REASON_MIN) {
    return `${word} ima najmanje ${STATUS_REASON_MIN} znakova.`;
  }
  if (length > STATUS_REASON_MAX) {
    return `${word} ima najviše ${STATUS_REASON_MAX} znakova.`;
  }
  return null;
}

/**
 * W10 inspection note: optional for a clean result, required like a status note
 * for maintenance and exclusion.
 */
export function inspectionNoteError(outcome: InspectionOutcome, note: string): string | null {
  if (outcome === "ok") {
    return [...note.trim()].length > STATUS_REASON_MAX
      ? `Napomena ima najviše ${STATUS_REASON_MAX} znakova.`
      : null;
  }
  return statusReasonError(note, "napomena");
}

export const REPORT_STATUS_REASON_PREFIX = "Prijava problema: ";

/** W14 auto-generated status-change reason, truncated by code points to the 200 limit. */
export function formatReportStatusReason(description: string): string {
  const full = REPORT_STATUS_REASON_PREFIX + description.trim();
  if ([...full].length <= STATUS_REASON_MAX) {
    return full;
  }
  return [...full].slice(0, STATUS_REASON_MAX - 1).join("") + "…";
}
