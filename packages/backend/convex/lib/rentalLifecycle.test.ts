import { describe, expect, test } from "vitest";
import {
  activeRentalSnapshot,
  closeDecision,
  endReminderDue,
  extensionOptions,
  findRunningReservation,
  pickupDecision,
  returnDecision,
  returnPossibleDayLabel,
} from "./rentalLifecycle";
import { slotToMs } from "./time";

const MON = { year: 2026, month: 12, day: 7 };
const TUE = { year: 2026, month: 12, day: 8 };
const FRI = { year: 2026, month: 12, day: 11 };
const SAT = { year: 2026, month: 12, day: 12 };
const SUN = { year: 2026, month: 12, day: 13 };
const NEXT_MON = { year: 2026, month: 12, day: 14 };
const at = (h: number, m = 0, d = MON) => slotToMs(d, h, m);

const rental = {
  equipmentId: "sony",
  state: "reserved" as const,
  reservedStart: at(10),
  reservedEnd: at(13),
};
const free = {
  scannedEquipmentId: "sony" as string | null,
  scannedIsPlace: false,
  equipmentStatus: "available" as const,
  activeHolder: null,
  runningReservation: null,
};

describe("pickupDecision", () => {
  test("accepts the unit's own code inside the window, early pickup included", () => {
    expect(pickupDecision({ rental, ...free, now: at(9) })).toEqual({ ok: true });
    expect(pickupDecision({ rental, ...free, now: at(12, 59) })).toEqual({ ok: true });
  });
  test("window is half-open and clamped to 08:00", () => {
    expect(pickupDecision({ rental, ...free, now: at(8, 59) })).toEqual({
      ok: false,
      reason: "too_early",
      message: "Preuzimanje je moguće od 09:00.",
      at: at(9),
    });
    expect(
      pickupDecision({
        rental: { ...rental, reservedStart: at(8), reservedEnd: at(10) },
        ...free,
        now: at(7, 59),
      }),
    ).toMatchObject({ reason: "too_early", message: "Preuzimanje je moguće od 08:00." });
    expect(pickupDecision({ rental, ...free, now: at(13) })).toMatchObject({
      reason: "ended",
      message: "Termin je završen. Preuzimanje više nije moguće.",
    });
  });
  test("time is checked before the code, and the unit before the code", () => {
    expect(pickupDecision({ rental, ...free, scannedEquipmentId: null, now: at(8) })).toMatchObject({
      reason: "too_early",
    });
    expect(
      pickupDecision({
        rental,
        ...free,
        scannedEquipmentId: "canon",
        equipmentStatus: "maintenance",
        now: at(10),
      }),
    ).toMatchObject({
      reason: "equipment_unavailable",
      message: "Oprema trenutno nije dostupna za preuzimanje.",
    });
  });
  test("busy until another term or holder ends, late once the holder passes its end", () => {
    expect(
      pickupDecision({ rental, ...free, runningReservation: { reservedEnd: at(10) }, now: at(9, 40) }),
    ).toEqual({
      ok: false,
      reason: "busy_until",
      message: "Oprema je zauzeta do 10:00.",
      at: at(10),
    });
    expect(
      pickupDecision({ rental, ...free, activeHolder: { reservedEnd: at(10) }, now: at(9, 40) }),
    ).toMatchObject({ reason: "busy_until", at: at(10) });
    expect(
      pickupDecision({ rental, ...free, activeHolder: { reservedEnd: at(10) }, now: at(10) }),
    ).toMatchObject({
      reason: "predecessor_late",
      message: "Oprema kasni sa vraćanjem.",
    });
  });
  test("wrong and unknown codes", () => {
    expect(pickupDecision({ rental, ...free, scannedEquipmentId: "canon", now: at(10) })).toMatchObject({
      reason: "wrong_code",
      message: "Ovaj QR kod ne pripada opremi iz rezervacije.",
    });
    expect(
      pickupDecision({ rental, ...free, scannedEquipmentId: null, scannedIsPlace: true, now: at(10) }),
    ).toMatchObject({ reason: "wrong_code" });
    expect(pickupDecision({ rental, ...free, scannedEquipmentId: null, now: at(10) })).toMatchObject({
      reason: "unknown_code",
      message: "QR kod nije prepoznat.",
    });
  });
  test("a rental that is no longer reserved", () => {
    expect(
      pickupDecision({ rental: { ...rental, state: "active" }, ...free, now: at(10) }),
    ).toMatchObject({
      reason: "not_reserved",
      message: "Ova rezervacija više nije za preuzimanje.",
    });
  });
});

test("findRunningReservation finds another reserved term containing now, never the rental itself", () => {
  const rows = [
    { _id: "r1", state: "reserved" as const, reservedStart: at(10), reservedEnd: at(13) },
    { _id: "r0", state: "reserved" as const, reservedStart: at(8), reservedEnd: at(10) },
    { _id: "rx", state: "cancelled" as const, reservedStart: at(9), reservedEnd: at(11) },
  ];
  expect(findRunningReservation(rows, "r1", at(9, 40))?._id).toBe("r0");
  expect(findRunningReservation(rows, "r1", at(10))).toBeNull();
});

describe("returnDecision", () => {
  const active = { state: "active" as const };
  const place = { scannedIsPlace: true, scannedKnown: true };
  test("working hours are [08:00, 20:00) Monday to Friday", () => {
    expect(returnDecision({ rental: active, ...place, now: at(19, 59) + 59_000 })).toEqual({
      ok: true,
    });
    expect(returnDecision({ rental: active, ...place, now: at(20) })).toEqual({
      ok: false,
      reason: "place_closed",
      message: "Mesto je zatvoreno. Vraćanje je moguće od sutra u 08:00.",
      at: slotToMs(TUE, 8),
    });
    expect(returnDecision({ rental: active, ...place, now: at(7, 59) })).toMatchObject({
      message: "Mesto je zatvoreno. Vraćanje je moguće od danas u 08:00.",
    });
    expect(returnDecision({ rental: active, ...place, now: at(20, 0, FRI) })).toMatchObject({
      message: "Mesto je zatvoreno. Vraćanje je moguće od ponedeljka u 08:00.",
      at: slotToMs(NEXT_MON, 8),
    });
    expect(returnDecision({ rental: active, ...place, now: at(12, 0, SAT) })).toMatchObject({
      message: "Mesto je zatvoreno. Vraćanje je moguće od ponedeljka u 08:00.",
    });
    expect(returnDecision({ rental: active, ...place, now: at(12, 0, SUN) })).toMatchObject({
      message: "Mesto je zatvoreno. Vraćanje je moguće od sutra u 08:00.",
    });
  });
  test("place, unit and unknown codes", () => {
    expect(
      returnDecision({ rental: active, scannedIsPlace: false, scannedKnown: true, now: at(10) }),
    ).toMatchObject({
      reason: "wrong_place",
      message: "Skeniraj kod mesta za preuzimanje i vraćanje.",
    });
    expect(
      returnDecision({ rental: active, scannedIsPlace: false, scannedKnown: false, now: at(10) }),
    ).toMatchObject({
      reason: "unknown_code",
      message: "QR kod nije prepoznat.",
    });
  });
  test("photos are checked only when counted", () => {
    expect(returnDecision({ rental: active, ...place, photoCount: 0, now: at(10) })).toMatchObject({
      reason: "photos_required",
      message: "Fotografija je obavezna.",
    });
    expect(returnDecision({ rental: active, ...place, photoCount: 4, now: at(10) })).toMatchObject({
      reason: "too_many_photos",
      message: "Možeš da priložiš najviše 3 fotografije.",
    });
    expect(returnDecision({ rental: active, ...place, photoCount: 3, now: at(10) })).toEqual({
      ok: true,
    });
  });
  test("only an Aktivno rental", () => {
    expect(
      returnDecision({ rental: { state: "completed" }, ...place, now: at(10) }),
    ).toMatchObject({
      reason: "not_active",
      message: "Ovo iznajmljivanje više nije aktivno.",
    });
  });
});

describe("extensionOptions", () => {
  const own = { _id: "me", reservedEnd: at(12), pricePerHour: 450 };
  const base = {
    rental: own,
    equipmentStatus: "available" as const,
    otherRentals: [],
    userOverdueElsewhere: false,
    now: at(11),
  };
  const other = (startH: number, endH: number) => ({
    _id: `o${startH}`,
    state: "reserved" as const,
    reservedStart: at(startH),
    reservedEnd: at(endH),
  });
  test("whole hours up to 20:00 with an estimate at the same price", () => {
    const r = extensionOptions(base);
    expect(r.options[0]).toEqual({ end: at(13), addedHours: 1, addedEstimate: 450 });
    expect(r.options.at(-1)).toEqual({ end: at(20), addedHours: 8, addedEstimate: 3600 });
    expect(r).toMatchObject({ maxEnd: at(20), blocked: null, notice: null });
  });
  test("stops before a busy hour in the middle and says why", () => {
    const r = extensionOptions({ ...base, otherRentals: [other(14, 16)] });
    expect(r.options.map((o) => o.end)).toEqual([at(13), at(14)]);
    expect(r.maxEnd).toBe(at(14));
    expect(r.notice).toBe("Sat 14–15 je zauzet, pa je produženje moguće najviše do 14:00.");
  });
  test("an early pickup does not change occupancy; the rental itself is ignored", () => {
    const self = { _id: "me", state: "active" as const, reservedStart: at(10), reservedEnd: at(12) };
    const r = extensionOptions({ ...base, otherRentals: [self, other(13, 15)] });
    expect(r.options.map((o) => o.end)).toEqual([at(13)]);
    expect(r.notice).toBe("Sat 13–14 je zauzet, pa je produženje moguće najviše do 13:00.");
  });
  test("blocks in order", () => {
    expect(extensionOptions({ ...base, now: at(12), userOverdueElsewhere: true })).toEqual({
      options: [],
      maxEnd: null,
      notice: null,
      blocked: {
        reason: "overdue",
        message: "Iznajmljivanje je u prekoračenju, pa produženje nije moguće.",
      },
    });
    expect(extensionOptions({ ...base, userOverdueElsewhere: true }).blocked).toEqual({
      reason: "user_overdue_elsewhere",
      message: "Produženje nije moguće dok ne vratiš opremu sa kojom kasniš.",
    });
    expect(extensionOptions({ ...base, equipmentStatus: "maintenance" }).blocked).toEqual({
      reason: "equipment_unavailable",
      message: "Oprema više nije dostupna, pa produženje nije moguće.",
    });
    expect(
      extensionOptions({ ...base, rental: { ...own, reservedEnd: at(20) }, now: at(19) }).blocked,
    ).toEqual({
      reason: "at_closing",
      message: "Produženje nije moguće posle 20:00.",
    });
    expect(extensionOptions({ ...base, otherRentals: [other(12, 13)] }).blocked).toEqual({
      reason: "next_hour_busy",
      message: "Sledeći sat je zauzet, pa produženje nije moguće.",
    });
  });
});

describe("endReminderDue", () => {
  const a = { state: "active" as const, reservedEnd: at(12), actualStart: at(10) };
  test("inside [end − 1 h, end) and only once", () => {
    expect([at(10, 59), at(11), at(11, 59), at(12)].map((now) => endReminderDue(a, now))).toEqual([
      false,
      true,
      true,
      false,
    ]);
    expect(endReminderDue({ ...a, endReminderSentAt: at(11) }, at(11, 30))).toBe(false);
  });
  test("not for a pickup in the last hour of the term", () => {
    expect(endReminderDue({ ...a, actualStart: at(11) }, at(11, 30))).toBe(false);
    expect(endReminderDue({ ...a, actualStart: at(10, 59) }, at(11, 30))).toBe(true);
  });
  test("only for Aktivno", () =>
    expect(endReminderDue({ ...a, state: "reserved" }, at(11))).toBe(false));
});

describe("activeRentalSnapshot", () => {
  const r = { pricePerHour: 300, actualStart: at(9, 40), reservedEnd: at(13) };
  test("duration and amount by started minutes", () => {
    expect(activeRentalSnapshot(r, at(12, 50))).toEqual({
      minutes: 190,
      amount: 950,
      isOverdue: false,
      overdueMinutes: 0,
      minutesLeft: 10,
    });
    expect(activeRentalSnapshot(r, at(9, 40) + 1)).toMatchObject({ minutes: 1, amount: 5 });
  });
  test("overdue from the reserved end", () => {
    expect(activeRentalSnapshot(r, at(13))).toMatchObject({
      isOverdue: true,
      overdueMinutes: 1,
      minutesLeft: 0,
    });
    expect(activeRentalSnapshot(r, at(13, 25))).toMatchObject({
      isOverdue: true,
      overdueMinutes: 25,
    });
  });
});

describe("closeDecision", () => {
  const active = { state: "active" as const, reservedEnd: at(10) };
  test("rejects a rental that is not Aktivno before checking anything else", () => {
    expect(closeDecision({ rental: { ...active, state: "completed" }, note: "x", now: at(11) })).toEqual({
      ok: false, reason: "not_active", message: "Ovo iznajmljivanje više nije aktivno.",
    });
  });
  test("rejects before the reserved end and accepts exactly at it", () => {
    expect(closeDecision({ rental: active, note: "Oprema nije vraćena.", now: at(9, 59) })).toEqual({
      ok: false, reason: "not_overdue", message: "Iznajmljivanje još nije prekoračilo rezervisani kraj.",
    });
    expect(closeDecision({ rental: active, note: "Oprema nije vraćena.", now: at(10) })).toEqual({ ok: true, note: "Oprema nije vraćena." });
  });
  test("rejects a short note on the note field and returns the trimmed note", () => {
    expect(closeDecision({ rental: active, note: " abcd ", now: at(11) })).toEqual({
      ok: false, reason: "invalid_note", message: "Napomena ima najmanje 5 znakova.", field: "note",
    });
    expect(closeDecision({ rental: active, note: "  Oprema nije vraćena.  ", now: at(11) })).toEqual({ ok: true, note: "Oprema nije vraćena." });
  });
});

test("returnPossibleDayLabel", () => {
  expect(returnPossibleDayLabel(at(7))).toBe("danas");
  expect(returnPossibleDayLabel(at(20))).toBe("sutra");
  expect(returnPossibleDayLabel(at(20, 0, FRI))).toBe("ponedeljka");
});
