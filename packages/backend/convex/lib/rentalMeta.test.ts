import { describe, expect, test } from "vitest";
import {
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  findEndangeredReservations,
  formatEndangeredReservations,
  getRentalOverdueInfo,
} from "./rentalMeta";
import { addCalendarDays, slotToMs } from "./time";

const MON = { year: 2026, month: 12, day: 7 };
const TUE = { year: 2026, month: 12, day: 8 };
const FRI = { year: 2026, month: 12, day: 11 };

test("labels the payment enums", () => {
  expect(PAYMENT_STATUS_LABELS).toEqual({ unpaid: "Neplaćeno", paid: "Plaćeno" });
  expect(PAYMENT_METHOD_LABELS).toEqual({
    card: "Kartica",
    invoice: "Predračun",
    none: "Bez naplate",
  });
});

test("reports overdue for active and returned rentals only", () => {
  const ten = slotToMs(MON, 10, 0);
  const tenFortyFive = slotToMs(MON, 10, 45);
  expect(
    getRentalOverdueInfo({ state: "active", reservedEnd: ten }, tenFortyFive),
  ).toEqual({ kind: "active", overdueMs: 45 * 60_000 });
  expect(
    getRentalOverdueInfo(
      { state: "active", reservedEnd: ten, overdueSince: ten },
      ten,
    ),
  ).toEqual({ kind: "active", overdueMs: 0 });
  expect(getRentalOverdueInfo({ state: "active", reservedEnd: ten }, slotToMs(MON, 9, 59))).toBeNull();
  expect(
    getRentalOverdueInfo(
      { state: "completed", reservedEnd: ten, actualEnd: slotToMs(MON, 10, 10) },
      slotToMs(MON, 16, 0),
    ),
  ).toEqual({ kind: "returned", overdueMs: 10 * 60_000 });
  expect(
    getRentalOverdueInfo({ state: "closed", reservedEnd: ten, actualEnd: ten }, 0),
  ).toBeNull();
  expect(getRentalOverdueInfo({ state: "reserved", reservedEnd: ten }, tenFortyFive)).toBeNull();
  expect(getRentalOverdueInfo({ state: "cancelled", reservedEnd: ten }, tenFortyFive)).toBeNull();
  expect(getRentalOverdueInfo({ state: "expired", reservedEnd: ten }, tenFortyFive)).toBeNull();
});

test("finds only same-equipment reserved rentals before next working day 20:00", () => {
  const today = slotToMs(MON, 0);
  const overdueEnd = slotToMs(TUE, 12, 0);
  const base = { equipmentId: "eq1", reservedEnd: slotToMs(TUE, 14, 0) };
  const rows = [
    { _id: "a", equipmentId: "eq1", state: "reserved" as const, reservedStart: slotToMs(TUE, 13, 0), reservedEnd: slotToMs(TUE, 14, 0) },
    { _id: "b", equipmentId: "eq1", state: "reserved" as const, reservedStart: slotToMs(TUE, 19, 0), reservedEnd: slotToMs(TUE, 20, 0) },
    { _id: "c", equipmentId: "eq1", state: "reserved" as const, reservedStart: slotToMs(TUE, 20, 0), reservedEnd: slotToMs(TUE, 21, 0) },
    { _id: "d", equipmentId: "eq1", state: "reserved" as const, reservedStart: slotToMs(TUE, 11, 0), reservedEnd: slotToMs(TUE, 12, 0) },
    { _id: "e", equipmentId: "eq1", state: "reserved" as const, reservedStart: slotToMs(TUE, 10, 0), reservedEnd: slotToMs(TUE, 11, 0) },
    { _id: "f", equipmentId: "eq1", state: "cancelled" as const, reservedStart: slotToMs(TUE, 13, 0), reservedEnd: slotToMs(TUE, 14, 0) },
    { _id: "g", equipmentId: "eq2", state: "reserved" as const, reservedStart: slotToMs(TUE, 13, 0), reservedEnd: slotToMs(TUE, 14, 0) },
  ];
  const result = findEndangeredReservations({ ...base, reservedEnd: overdueEnd }, rows, today);
  expect(result.map((r) => r._id)).toEqual(["a", "b"]);
});

test("counts reservations on the next working day across a weekend", () => {
  const today = slotToMs(FRI, 0);
  const overdue = { equipmentId: "eq1", reservedEnd: slotToMs(FRI, 12, 0) };
  const rows = [
    { _id: "mon", equipmentId: "eq1", state: "reserved" as const, reservedStart: slotToMs({ year: 2026, month: 12, day: 14 }, 10, 0), reservedEnd: slotToMs({ year: 2026, month: 12, day: 14 }, 11, 0) },
    { _id: "tue", equipmentId: "eq1", state: "reserved" as const, reservedStart: slotToMs({ year: 2026, month: 12, day: 15 }, 10, 0), reservedEnd: slotToMs({ year: 2026, month: 12, day: 15 }, 11, 0) },
  ];
  expect(findEndangeredReservations(overdue, rows, today).map((r) => r._id)).toEqual(["mon"]);
  expect(addCalendarDays(today, 3)).toBe(slotToMs({ year: 2026, month: 12, day: 14 }, 0));
});

test("formats the Serbian plural and hides zero", () => {
  expect(formatEndangeredReservations(0)).toBeNull();
  expect(formatEndangeredReservations(1)).toBe("Ugrožava 1 rezervaciju");
  expect(formatEndangeredReservations(2)).toBe("Ugrožava 2 rezervacije");
  expect(formatEndangeredReservations(4)).toBe("Ugrožava 4 rezervacije");
  expect(formatEndangeredReservations(5)).toBe("Ugrožava 5 rezervacija");
  expect(formatEndangeredReservations(11)).toBe("Ugrožava 11 rezervacija");
  expect(formatEndangeredReservations(21)).toBe("Ugrožava 21 rezervaciju");
});
