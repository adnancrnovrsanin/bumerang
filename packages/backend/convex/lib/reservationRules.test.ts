import { describe, expect, test } from "vitest";
import { buildDaySlots } from "./availability";
import {
  belgradeDurationHours,
  computeNextSlotRange,
  computeSwapEstimate,
  defaultBookingSelection,
  EQUIPMENT_TYPE_AVAILABLE_HEADINGS,
  evaluateBookingEligibility,
  findOverlappingConflict,
  formatDurationHours,
  formatSignedPriceDelta,
  hasBusySlotInRange,
  isCandidateFreeNow,
  isUpcomingReservation,
  MAX_UPCOMING_RESERVATIONS,
  parseBookingRouteParams,
  UNPAID_BLOCK_DAYS,
  validateBookingSelection,
} from "./reservationRules";
import { addCalendarDays, belgradeDayStart, belgradeHourStart, slotToMs } from "./time";

const MON = { year: 2026, month: 12, day: 7 };
const TUE = { year: 2026, month: 12, day: 8 };
const SAT = { year: 2026, month: 12, day: 12 };

describe("reservationRules", () => {
  test("isUpcomingReservation checks reserved state and reservedEnd strictly after referenceMs", () => {
    expect(MAX_UPCOMING_RESERVATIONS).toBe(5);
    expect(UNPAID_BLOCK_DAYS).toBe(7);
    const end11 = slotToMs(MON, 11, 0);
    expect(isUpcomingReservation({ state: "reserved", reservedEnd: end11 }, slotToMs(MON, 10, 30))).toBe(true);
    expect(isUpcomingReservation({ state: "reserved", reservedEnd: end11 }, slotToMs(MON, 10, 0))).toBe(true);
    expect(isUpcomingReservation({ state: "reserved", reservedEnd: end11 }, end11)).toBe(false);
    expect(isUpcomingReservation({ state: "reserved", reservedEnd: end11 }, slotToMs(MON, 11, 1))).toBe(false);
    expect(isUpcomingReservation({ state: "cancelled", reservedEnd: end11 }, slotToMs(MON, 9, 0))).toBe(false);
    expect(isUpcomingReservation({ state: "active", reservedEnd: end11 }, slotToMs(MON, 9, 0))).toBe(false);
  });

  test("evaluateBookingEligibility enforces 5-limit, excludes expired reserved rows, and respects priority", () => {
    const today = belgradeDayStart(slotToMs(MON, 0));
    const now = slotToMs(MON, 10, 15);
    const futureEnd = slotToMs(TUE, 12, 0);
    const expiredEnd = slotToMs(MON, 10, 0);
    const fiveUpcoming = Array.from({ length: 5 }, () => ({ state: "reserved" as const, reservedEnd: futureEnd }));

    // 4 upcoming + 1 expired reserved row -> allowed
    expect(
      evaluateBookingEligibility({
        activeRentals: [],
        unpaidRentals: [],
        reservedRentals: [...fiveUpcoming.slice(0, 4), { state: "reserved", reservedEnd: expiredEnd }],
        todayStartMs: today,
        referenceMs: now,
      }),
    ).toBeNull();

    // 5 upcoming -> limit_reached
    expect(
      evaluateBookingEligibility({
        activeRentals: [],
        unpaidRentals: [],
        reservedRentals: fiveUpcoming,
        todayStartMs: today,
        referenceMs: now,
      }),
    ).toEqual({
      reason: "limit_reached",
      message: "Već imaš 5 predstojećih rezervacija. Iskoristi ili otkaži neku pre nove rezervacije.",
    });

    // Priority: user_overdue > user_unpaid_blocked > limit_reached, picking oldest overdue
    const unpaidOldEnd = slotToMs({ year: 2026, month: 11, day: 25 }, 12, 0);
    expect(
      evaluateBookingEligibility({
        activeRentals: [
          { state: "active", reservedEnd: slotToMs(MON, 10, 0), equipmentName: "Canon EOS R6" },
          {
            state: "active",
            reservedEnd: slotToMs(MON, 9, 0),
            overdueSince: slotToMs(MON, 9, 0),
            equipmentName: "Rode Wireless Pro",
          },
        ],
        unpaidRentals: [{ state: "completed", paymentStatus: "unpaid", actualEnd: unpaidOldEnd, amount: 1250 }],
        reservedRentals: fiveUpcoming,
        todayStartMs: today,
        referenceMs: now,
      }),
    ).toEqual({
      reason: "user_overdue",
      message: "Ne možeš da rezervišeš dok ne vratiš Rode Wireless Pro.",
    });

    // Unpaid >7 days beats limit_reached and picks oldest unpaid with formatted dinars
    expect(
      evaluateBookingEligibility({
        activeRentals: [],
        unpaidRentals: [
          {
            state: "completed",
            paymentStatus: "unpaid",
            actualEnd: slotToMs({ year: 2026, month: 11, day: 28 }, 15, 0),
            amount: 240,
          },
          { state: "closed", paymentStatus: "unpaid", actualEnd: unpaidOldEnd, amount: 1250 },
        ],
        reservedRentals: fiveUpcoming,
        todayStartMs: today,
        referenceMs: now,
      }),
    ).toEqual({
      reason: "user_unpaid_blocked",
      message: "Imaš neplaćeno iznajmljivanje starije od 7 dana (1.250 din). Plati ga da bi rezervisao.",
    });
  });

  test("evaluateBookingEligibility 7-day unpaid calendar rule holds across Belgrade midnight and spring/fall DST", () => {
    // Spring DST 2026-03-29 (23h): completed Fri 2026-03-27 18:00 -> day +6 Thu 2026-04-02 ok, day +7 Fri 2026-04-03 00:00 blocked
    const springEnd = slotToMs({ year: 2026, month: 3, day: 27 }, 18, 0);
    const springDay6 = slotToMs({ year: 2026, month: 4, day: 2 }, 23, 59);
    const springDay7 = slotToMs({ year: 2026, month: 4, day: 3 }, 0, 0);
    expect(
      evaluateBookingEligibility({
        activeRentals: [],
        unpaidRentals: [{ state: "completed", paymentStatus: "unpaid", actualEnd: springEnd, amount: 375 }],
        reservedRentals: [],
        todayStartMs: belgradeDayStart(springDay6),
        referenceMs: springDay6,
      }),
    ).toBeNull();
    expect(
      evaluateBookingEligibility({
        activeRentals: [],
        unpaidRentals: [{ state: "completed", paymentStatus: "unpaid", actualEnd: springEnd, amount: 375 }],
        reservedRentals: [],
        todayStartMs: belgradeDayStart(springDay7),
        referenceMs: springDay7,
      }),
    ).toEqual({
      reason: "user_unpaid_blocked",
      message: "Imaš neplaćeno iznajmljivanje starije od 7 dana (375 din). Plati ga da bi rezervisao.",
    });

    // Fall DST 2026-10-25 (25h): completed Fri 2026-10-23 18:00 -> day +6 Thu 2026-10-29 ok, day +7 Fri 2026-10-30 00:00 blocked
    const fallEnd = slotToMs({ year: 2026, month: 10, day: 23 }, 18, 0);
    const fallDay6 = slotToMs({ year: 2026, month: 10, day: 29 }, 23, 59);
    const fallDay7 = slotToMs({ year: 2026, month: 10, day: 30 }, 0, 0);
    expect(
      evaluateBookingEligibility({
        activeRentals: [],
        unpaidRentals: [{ state: "completed", paymentStatus: "unpaid", actualEnd: fallEnd, amount: 240 }],
        reservedRentals: [],
        todayStartMs: belgradeDayStart(fallDay6),
        referenceMs: fallDay6,
      }),
    ).toBeNull();
    expect(
      evaluateBookingEligibility({
        activeRentals: [],
        unpaidRentals: [{ state: "completed", paymentStatus: "unpaid", actualEnd: fallEnd, amount: 240 }],
        reservedRentals: [],
        todayStartMs: belgradeDayStart(fallDay7),
        referenceMs: fallDay7,
      }),
    ).toMatchObject({ reason: "user_unpaid_blocked" });
  });

  test("findOverlappingConflict chooses earliest overlap, distinguishes own vs other, and rounds early-return partial hours up", () => {
    const start10 = slotToMs(TUE, 10, 0);
    const end14 = slotToMs(TUE, 14, 0);
    expect(
      findOverlappingConflict({
        rentals: [
          { userId: "u2", state: "reserved", reservedStart: slotToMs(TUE, 13, 0), reservedEnd: slotToMs(TUE, 15, 0) },
          { userId: "u2", state: "reserved", reservedStart: slotToMs(TUE, 12, 0), reservedEnd: slotToMs(TUE, 13, 0) },
        ],
        startMs: start10,
        endMs: end14,
        viewerUserId: "u1",
      }),
    ).toEqual({
      conflictRange: "12–13",
      isOwnReservation: false,
      message: "Termin više nije slobodan. Drugi korisnik je upravo rezervisao 12–13. Izaberi drugi termin.",
    });

    expect(
      findOverlappingConflict({
        rentals: [
          { userId: "u1", state: "reserved", reservedStart: slotToMs(TUE, 9, 0), reservedEnd: slotToMs(TUE, 12, 0) },
        ],
        startMs: start10,
        endMs: end14,
        viewerUserId: "u1",
      }),
    ).toEqual({
      conflictRange: "10–12",
      isOwnReservation: true,
      message: "Već imaš rezervaciju ove opreme u terminu 10–12.",
    });

    // Review focus #1: early return at 09:15 -> conflict range "09–10", never "09–09"; early return at 09:00 -> null
    expect(
      findOverlappingConflict({
        rentals: [
          {
            userId: "u2",
            state: "completed",
            reservedStart: slotToMs(TUE, 8, 0),
            reservedEnd: slotToMs(TUE, 12, 0),
            actualEnd: slotToMs(TUE, 9, 15),
          },
        ],
        startMs: slotToMs(TUE, 9, 0),
        endMs: slotToMs(TUE, 11, 0),
        viewerUserId: "u1",
      })?.conflictRange,
    ).toBe("09–10");
    expect(
      findOverlappingConflict({
        rentals: [
          {
            userId: "u2",
            state: "completed",
            reservedStart: slotToMs(TUE, 8, 0),
            reservedEnd: slotToMs(TUE, 12, 0),
            actualEnd: slotToMs(TUE, 9, 0),
          },
        ],
        startMs: slotToMs(TUE, 9, 0),
        endMs: slotToMs(TUE, 11, 0),
        viewerUserId: "u1",
      }),
    ).toBeNull();
  });

  test("isCandidateFreeNow, computeSwapEstimate, formatting helpers, and headings", () => {
    const now1030 = slotToMs(MON, 10, 30);
    expect(isCandidateFreeNow([], now1030)).toBe(true);
    expect(
      isCandidateFreeNow([{ state: "active", reservedStart: slotToMs(MON, 8, 0), reservedEnd: slotToMs(MON, 10, 0) }], now1030),
    ).toBe(false);
    expect(
      isCandidateFreeNow([{ state: "reserved", reservedStart: slotToMs(MON, 10, 0), reservedEnd: slotToMs(MON, 12, 0) }], now1030),
    ).toBe(false);
    expect(
      isCandidateFreeNow([{ state: "reserved", reservedStart: slotToMs(MON, 11, 0), reservedEnd: slotToMs(MON, 13, 0) }], now1030),
    ).toBe(true);
    expect(
      isCandidateFreeNow([{ state: "cancelled", reservedStart: slotToMs(MON, 10, 0), reservedEnd: slotToMs(MON, 12, 0) }], now1030),
    ).toBe(true);

    expect(computeSwapEstimate(180, 240, 2)).toEqual({ currentEstimate: 360, newEstimate: 480, priceDelta: 120 });
    expect(computeSwapEstimate(180, 120, 2)).toEqual({ currentEstimate: 360, newEstimate: 240, priceDelta: -120 });
    expect(computeSwapEstimate(180, 180, 2)).toEqual({ currentEstimate: 360, newEstimate: 360, priceDelta: 0 });
    expect(formatSignedPriceDelta(120)).toBe("(+120)");
    expect(formatSignedPriceDelta(-120)).toBe("(−120)");
    expect(formatSignedPriceDelta(1200)).toBe("(+1.200)");
    expect(formatSignedPriceDelta(0)).toBe("");

    expect([
      formatDurationHours(1),
      formatDurationHours(2),
      formatDurationHours(4),
      formatDurationHours(5),
      formatDurationHours(12),
    ]).toEqual(["1 sat", "2 sata", "4 sata", "5 sati", "12 sati"]);
    expect(belgradeDurationHours(slotToMs(MON, 9, 0), slotToMs(MON, 11, 0))).toBe(2);
    expect(EQUIPMENT_TYPE_AVAILABLE_HEADINGS).toMatchObject({
      camera: "Slobodne kamere",
      microphone: "Slobodni mikrofoni",
      other: "Ostala slobodna oprema",
    });
  });

  test("defaultBookingSelection, computeNextSlotRange, validateBookingSelection, and parseBookingRouteParams", () => {
    const tueStart = belgradeDayStart(slotToMs(TUE, 0));
    const monStart = belgradeDayStart(slotToMs(MON, 0));
    const hour10 = belgradeHourStart(slotToMs(MON, 10, 0));
    const { slots } = buildDaySlots({
      dayStartMs: tueStart,
      currentHourStartMs: hour10,
      rentals: [{ state: "reserved", reservedStart: slotToMs(TUE, 12, 0), reservedEnd: slotToMs(TUE, 13, 0) }],
    });
    const monSlots = buildDaySlots({ dayStartMs: monStart, currentHourStartMs: hour10, rentals: [] }).slots;

    expect(defaultBookingSelection(slots)).toEqual({ startHour: 8, endHour: 9 });
    expect(defaultBookingSelection([])).toBeNull();
    expect(computeNextSlotRange(null, 12, slots)).toBeNull(); // busy ignored
    expect(computeNextSlotRange(null, 10, monSlots)).toBeNull(); // passed ignored
    expect(computeNextSlotRange(null, 10, slots)).toEqual({ startHour: 10, endHour: 11 });
    expect(computeNextSlotRange({ startHour: 10, endHour: 11 }, 11, slots)).toEqual({ startHour: 10, endHour: 12 }); // extend forward
    expect(computeNextSlotRange({ startHour: 10, endHour: 12 }, 9, slots)).toEqual({ startHour: 9, endHour: 12 }); // extend backward
    expect(computeNextSlotRange({ startHour: 10, endHour: 12 }, 13, slots)).toEqual({ startHour: 13, endHour: 14 }); // skip busy resets
    expect(computeNextSlotRange({ startHour: 9, endHour: 12 }, 10, slots)).toEqual({ startHour: 10, endHour: 11 }); // inside resets
    expect(computeNextSlotRange({ startHour: 10, endHour: 11 }, 10, slots)).toEqual({ startHour: 10, endHour: 11 }); // same 1h unchanged
    // Review focus #4: tapping free slot while selection spans busy resets cleanly
    expect(hasBusySlotInRange(10, 14, slots)).toBe(true);
    expect(computeNextSlotRange({ startHour: 10, endHour: 14 }, 14, slots)).toEqual({ startHour: 14, endHour: 15 });

    // validateBookingSelection catches busy span, busy start, end <= start, weekend, and stale past start
    expect(
      validateBookingSelection({
        dayStartMs: tueStart,
        startHour: 10,
        endHour: 14,
        isWorkingDay: true,
        slots,
        todayStartMs: monStart,
        currentHourStartMs: hour10,
      }),
    ).toEqual([{ field: "endHour", message: "Izabrani opseg zahvata zauzet termin. Izaberi slobodne sate." }]);
    expect(
      validateBookingSelection({
        dayStartMs: tueStart,
        startHour: 12,
        endHour: 13,
        isWorkingDay: true,
        slots,
        todayStartMs: monStart,
        currentHourStartMs: hour10,
      }),
    ).toEqual([{ field: "startHour", message: "Izabrani opseg zahvata zauzet termin. Izaberi slobodne sate." }]);
    expect(
      validateBookingSelection({
        dayStartMs: tueStart,
        startHour: 14,
        endHour: 12,
        isWorkingDay: true,
        slots,
        todayStartMs: monStart,
        currentHourStartMs: hour10,
      }),
    ).toEqual([{ field: "endHour", message: "Krajnji sat mora biti posle početnog sata." }]);
    expect(
      validateBookingSelection({
        dayStartMs: belgradeDayStart(slotToMs(SAT, 0)),
        startHour: null,
        endHour: null,
        isWorkingDay: false,
        slots: [],
        todayStartMs: monStart,
        currentHourStartMs: hour10,
      }),
    ).toEqual([{ field: "day", message: "Subota i nedelja su neradni dani. Izaberi radni dan." }]);
    expect(
      validateBookingSelection({
        dayStartMs: monStart,
        startHour: 10,
        endHour: 12,
        isWorkingDay: true,
        slots: monSlots,
        todayStartMs: monStart,
        currentHourStartMs: hour10,
      }),
    ).toEqual([{ field: "startHour", message: "Početak termina mora biti u budućnosti." }]);

    // PF-2: out-of-horizon day returns only the "day" error even when startHour/endHour are null
    expect(
      validateBookingSelection({
        dayStartMs: addCalendarDays(monStart, 31),
        startHour: null,
        endHour: null,
        isWorkingDay: true,
        slots: [],
        todayStartMs: monStart,
        currentHourStartMs: hour10,
      }),
    ).toEqual([{ field: "day", message: "Dan mora biti od danas do najviše 30 dana unapred." }]);

    // PF-2: non-working day parameter returns only the "day" error even on a weekday calendar day
    expect(
      validateBookingSelection({
        dayStartMs: tueStart,
        startHour: null,
        endHour: null,
        isWorkingDay: false,
        slots: [],
        todayStartMs: monStart,
        currentHourStartMs: hour10,
      }),
    ).toEqual([{ field: "day", message: "Subota i nedelja su neradni dani. Izaberi radni dan." }]);

    // PF-2: valid working day with null startHour / endHour emits startHour / endHour errors without calling validateTermFilter with null
    expect(
      validateBookingSelection({
        dayStartMs: tueStart,
        startHour: null,
        endHour: null,
        isWorkingDay: true,
        slots,
        todayStartMs: monStart,
        currentHourStartMs: hour10,
      }),
    ).toEqual([
      { field: "startHour", message: "Izaberi početni sat." },
      { field: "endHour", message: "Izaberi krajnji sat." },
    ]);

    expect(
      validateBookingSelection({
        dayStartMs: tueStart,
        startHour: 10,
        endHour: null,
        isWorkingDay: true,
        slots,
        todayStartMs: monStart,
        currentHourStartMs: hour10,
      }),
    ).toEqual([{ field: "endHour", message: "Izaberi krajnji sat." }]);

    expect(
      parseBookingRouteParams({ equipmentId: "eq1", day: String(tueStart), startHour: "10", endHour: "12" }, monStart, hour10),
    ).toEqual({ equipmentId: "eq1", dayStartMs: tueStart, initialRange: { startHour: 10, endHour: 12 } });
    expect(
      parseBookingRouteParams({ equipmentId: "eq1", day: "bad", startHour: "99", endHour: "5" }, monStart, hour10),
    ).toEqual({ equipmentId: "eq1", dayStartMs: monStart, initialRange: null });
    expect(
      parseBookingRouteParams({ equipmentId: "eq1", day: String(addCalendarDays(monStart, 35)) }, monStart, hour10),
    ).toEqual({ equipmentId: "eq1", dayStartMs: monStart, initialRange: null });
  });
});
