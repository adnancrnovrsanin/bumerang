import { describe, expect, test } from "vitest";
import { extractAppError, OFFLINE_ERROR_MESSAGE } from "./errors";
import {
  EQUIPMENT_STATUS_LABELS,
  EQUIPMENT_TYPE_LABELS,
  formatInspectionBadgeLabel,
  getInspectionState,
} from "./equipmentMeta";
import { addCalendarDays, belgradeDayStart, slotToMs } from "./time";
import {
  buildUserSearchText,
  emailFormatError,
  EQUIPMENT_PHOTO_MAX_BYTES,
  equipmentDescriptionError,
  equipmentNameError,
  equipmentPhotoFileError,
  equipmentPriceError,
  equipmentTypeError,
  formatReportStatusReason,
  inspectionNoteError,
  inspectionPeriodError,
  parseIntegerInput,
  photoFileError,
  problemDescriptionError,
  statusReasonError,
  userEmailError,
} from "./validation";

describe("validation (informal ti + ogr. 12 equipment bounds)", () => {
  test("uses informal ti for email errors", () => {
    expect(emailFormatError("lose")).toBe("Unesi ispravan email.");
    expect(userEmailError("lose")).toBe("Unesi ispravan email.");
    expect(userEmailError("a@gmail.com")).toBe(
      "Email mora biti na domenu etf.bg.ac.rs ili student.etf.bg.ac.rs.",
    );
  });

  test("validates equipment name, type, and description bounds", () => {
    expect(equipmentNameError("   ")).toBe("Unesi naziv opreme.");
    expect(equipmentNameError("a".repeat(120))).toBeNull();
    expect(equipmentNameError("a".repeat(121))).toBe("Naziv ima najviše 120 znakova.");

    expect(equipmentTypeError("")).toBe("Izaberi tip opreme.");
    expect(equipmentTypeError("drone")).toBe("Izaberi tip opreme.");
    expect(equipmentTypeError("camera")).toBeNull();

    expect(equipmentDescriptionError("  ")).toBe("Unesi opis opreme.");
    expect(equipmentDescriptionError("x".repeat(1000))).toBeNull();
    expect(equipmentDescriptionError("x".repeat(1001))).toBe("Opis ima najviše 1000 znakova.");
  });

  test("validates price, inspection period, and photo file constraints", () => {
    expect(parseIntegerInput("300")).toBe(300);
    expect(parseIntegerInput("300.5")).toBeNaN();
    expect(parseIntegerInput("")).toBeNaN();

    expect(equipmentPriceError(0)).toBe("Cena mora biti ceo broj veći od 0.");
    expect(equipmentPriceError(-10)).toBe("Cena mora biti ceo broj veći od 0.");
    expect(equipmentPriceError(12.5)).toBe("Cena mora biti ceo broj veći od 0.");
    expect(equipmentPriceError(Number.NaN)).toBe("Cena mora biti ceo broj veći od 0.");
    expect(equipmentPriceError(1)).toBeNull();

    expect(inspectionPeriodError(6)).toBe("Period kontrole mora biti ceo broj od 7 do 365 dana.");
    expect(inspectionPeriodError(366)).toBe("Period kontrole mora biti ceo broj od 7 do 365 dana.");
    expect(inspectionPeriodError(30.5)).toBe("Period kontrole mora biti ceo broj od 7 do 365 dana.");
    expect(inspectionPeriodError(7)).toBeNull();
    expect(inspectionPeriodError(365)).toBeNull();

    expect(equipmentPhotoFileError(null)).toBe("Dodaj fotografiju opreme.");
    expect(equipmentPhotoFileError({ type: "image/webp", size: 1024 })).toBe(
      "Fotografija mora biti JPG ili PNG, najviše 5 MB.",
    );
    expect(equipmentPhotoFileError({ type: "image/png", size: EQUIPMENT_PHOTO_MAX_BYTES + 1 })).toBe(
      "Fotografija mora biti JPG ili PNG, najviše 5 MB.",
    );
    expect(equipmentPhotoFileError({ type: "image/jpeg", size: EQUIPMENT_PHOTO_MAX_BYTES })).toBeNull();
  });

  test("builds lowercase searchText", () => {
    expect(
      buildUserSearchText({
        firstName: " Ana ",
        lastName: "Petrović",
        username: "Admin",
        email: "Admin@ETF.bg.ac.rs",
      }),
    ).toBe("ana petrović admin admin@etf.bg.ac.rs");
  });
});

describe("equipmentMeta & errors", () => {
  test("computes inspection state and ignores non-available statuses", () => {
    const today = belgradeDayStart(slotToMs({ year: 2026, month: 12, day: 6 }, 12));
    expect(getInspectionState("available", today, today)).toEqual({ kind: "overdue", daysOverdue: 0 });
    expect(formatInspectionBadgeLabel({ kind: "overdue", daysOverdue: 0 })).toBe("Dospela danas");

    expect(getInspectionState("available", addCalendarDays(today, -1), today)).toEqual({
      kind: "overdue",
      daysOverdue: 1,
    });
    expect(formatInspectionBadgeLabel({ kind: "overdue", daysOverdue: 1 })).toBe("Kasni 1 dan");
    expect(formatInspectionBadgeLabel({ kind: "overdue", daysOverdue: 6 })).toBe("Kasni 6 dana");

    expect(getInspectionState("available", addCalendarDays(today, 3), today)).toEqual({
      kind: "dueSoon",
      daysUntilDue: 3,
    });
    expect(formatInspectionBadgeLabel({ kind: "dueSoon", daysUntilDue: 3 })).toBe("Za 3 dana");
    expect(getInspectionState("available", addCalendarDays(today, 8), today)).toEqual({
      kind: "ok",
      daysUntilDue: 8,
    });

    // Review focus #5: non-available items with past due date are notApplicable
    expect(getInspectionState("maintenance", addCalendarDays(today, -10), today)).toEqual({
      kind: "notApplicable",
    });
    expect(getInspectionState("excluded", addCalendarDays(today, -10), today)).toEqual({
      kind: "notApplicable",
    });

    expect(EQUIPMENT_TYPE_LABELS.tripod).toBe("Stativ");
    expect(EQUIPMENT_STATUS_LABELS.excluded).toBe("Isključena");
  });

  test("extracts structured app error payloads", () => {
    expect(OFFLINE_ERROR_MESSAGE).toBe("Nema veze sa serverom. Akcija nije izvršena.");
    expect(extractAppError({ data: { code: "FORBIDDEN", message: "Zabranjeno." } })).toEqual({
      code: "FORBIDDEN",
      message: "Zabranjeno.",
    });
    expect(extractAppError({ data: { code: "UNKNOWN", message: "x" } })).toBeNull();
    expect(extractAppError(new Error("plain"))).toBeNull();
  });
});

describe("photoFileError", () => {
  test("JPG or PNG up to 5 MB, the equipment wording unchanged", () => {
    expect(photoFileError({ type: "image/jpeg", size: 5 * 1024 * 1024 })).toBeNull();
    expect(photoFileError({ type: "image/jpeg", size: 5 * 1024 * 1024 + 1 })).toBe(
      "Fotografija mora biti JPG ili PNG, najviše 5 MB.",
    );
    expect(photoFileError({ type: "image/heic", size: 1000 })).toBe(
      "Fotografija mora biti JPG ili PNG, najviše 5 MB.",
    );
    expect(equipmentPhotoFileError(null)).toBe("Dodaj fotografiju opreme.");
  });
});

describe("problemDescriptionError", () => {
  test("trims and enforces 10 to 300 characters", () => {
    expect(problemDescriptionError("   ")).toBe("Unesi opis problema.");
    expect(problemDescriptionError("a".repeat(9))).toBe("Opis ima najmanje 10 znakova.");
    expect(problemDescriptionError(`  ${"a".repeat(10)}  `)).toBeNull();
    expect(problemDescriptionError("ž".repeat(300))).toBeNull();
    expect(problemDescriptionError("a".repeat(301))).toBe("Opis ima najviše 300 znakova.");
  });
});

describe("statusReasonError", () => {
  test("trims and enforces 5 to 200 characters", () => {
    expect(statusReasonError("   ")).toBe("Unesi napomenu.");
    expect(statusReasonError("abcd")).toBe("Napomena ima najmanje 5 znakova.");
    expect(statusReasonError("  abcd  ")).toBe("Napomena ima najmanje 5 znakova.");
    expect(statusReasonError(`  ${"a".repeat(5)}  `)).toBeNull();
    expect(statusReasonError("ž".repeat(200))).toBeNull();
    expect(statusReasonError("a".repeat(201))).toBe("Napomena ima najviše 200 znakova.");
  });
});

describe("statusReasonError label, inspectionNoteError, and formatReportStatusReason", () => {
  test("statusReasonError supports razlog label while preserving napomena default", () => {
    expect(statusReasonError("   ")).toBe("Unesi napomenu.");
    expect(statusReasonError("   ", "razlog")).toBe("Unesi razlog.");
    expect(statusReasonError("  abcd  ", "razlog")).toBe("Razlog ima najmanje 5 znakova.");
    expect(statusReasonError("č".repeat(201), "razlog")).toBe("Razlog ima najviše 200 znakova.");
    expect(statusReasonError("  čćđšž  ", "razlog")).toBeNull();
  });

  test("inspectionNoteError allows empty or short notes only for ok", () => {
    expect(inspectionNoteError("ok", "")).toBeNull();
    expect(inspectionNoteError("ok", "   ")).toBeNull();
    expect(inspectionNoteError("ok", "OK")).toBeNull();
    expect(inspectionNoteError("ok", "ž".repeat(200))).toBeNull();
    expect(inspectionNoteError("ok", "ž".repeat(201))).toBe("Napomena ima najviše 200 znakova.");
    for (const outcome of ["maintenance", "excluded"] as const) {
      expect(inspectionNoteError(outcome, "   ")).toBe("Unesi napomenu.");
      expect(inspectionNoteError(outcome, " 1234 ")).toBe("Napomena ima najmanje 5 znakova.");
      expect(inspectionNoteError(outcome, " 12345 ")).toBeNull();
      expect(inspectionNoteError(outcome, "š".repeat(200))).toBeNull();
      expect(inspectionNoteError(outcome, "š".repeat(201))).toBe("Napomena ima najviše 200 znakova.");
    }
  });

  test("formatReportStatusReason prefixes and truncates by code points to 200 with ellipsis", () => {
    expect(formatReportStatusReason("  Ogreban objektiv.  ")).toBe(
      "Prijava problema: Ogreban objektiv.",
    );
    const exactBody = "č".repeat(200 - "Prijava problema: ".length);
    const exact = formatReportStatusReason(exactBody);
    expect([...exact].length).toBe(200);
    expect(exact.endsWith("…")).toBe(false);

    const over = formatReportStatusReason("čćđšž".repeat(50));
    expect([...over].length).toBe(200);
    expect(over.startsWith("Prijava problema: ")).toBe(true);
    expect(over.endsWith("…")).toBe(true);
  });
});
