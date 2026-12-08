import { describe, expect, test } from "vitest";
import { expiryOutcome, isEquipmentFreeNow, isPickupWindowOpen, pickupNotificationsDue } from "./rentalTimeline";
import { slotToMs } from "./time";

const MON = { year: 2026, month: 12, day: 7 };
const at = (h: number, m = 0) => slotToMs(MON, h, m);
const res = (id: string, startH: number, endH: number, extra: { pickupNotifiedAt?: number } = {}) => ({
  _id: id, state: "reserved" as const, reservedStart: at(startH), reservedEnd: at(endH), ...extra,
});

describe("pickup window", () => {
  test("clamps a Monday 08:00 term to 08:00 and opens one hour before later terms", () => {
    expect(isPickupWindowOpen(res("a", 8, 10), at(7, 59))).toBe(false);
    expect(isPickupWindowOpen(res("a", 8, 10), at(8))).toBe(true);
    expect(isPickupWindowOpen(res("b", 12, 14), at(10, 59))).toBe(false);
    expect(isPickupWindowOpen(res("b", 12, 14), at(11))).toBe(true);
    expect(isPickupWindowOpen(res("b", 12, 14), at(14))).toBe(false);
  });
});

describe("pickupNotificationsDue", () => {
  test("returns an open, unstamped reservation on free equipment", () => {
    expect(pickupNotificationsDue({ reserved: [res("b", 12, 14)], activeRental: null, now: at(11) }).map((r) => r._id)).toEqual(["b"]);
  });
  test("skips a stamped reservation", () => {
    expect(pickupNotificationsDue({ reserved: [res("b", 12, 14, { pickupNotifiedAt: at(11) })], activeRental: null, now: at(11, 30) })).toEqual([]);
  });
  test("skips everything while an active rental holds the unit", () => {
    expect(pickupNotificationsDue({ reserved: [res("b", 12, 14)], activeRental: { _id: "x" }, now: at(11, 30) })).toEqual([]);
  });
  test("holds the next reservation while another one's term is in progress", () => {
    const due = pickupNotificationsDue({ reserved: [res("b", 11, 13), res("a", 10, 11)], activeRental: null, now: at(10, 30) });
    expect(due.map((r) => r._id)).toEqual(["a"]);
    expect(isEquipmentFreeNow({ forRentalId: "b", reserved: [res("a", 10, 11), res("b", 11, 13)], activeRental: null, now: at(10, 30) })).toBe(false);
  });
});

describe("expiryOutcome", () => {
  const slot = { reservedStart: at(10), reservedEnd: at(12) };
  test("expires without a predecessor", () => expect(expiryOutcome(slot, null, at(12))).toBe("expired"));
  test("expires when the predecessor returned before the start", () =>
    expect(expiryOutcome(slot, { actualStart: at(8), actualEnd: at(9, 30) }, at(12))).toBe("expired"));
  test("expires when the predecessor returned exactly at reservedStart", () =>
    expect(expiryOutcome(slot, { actualStart: at(8), actualEnd: at(10) }, at(12))).toBe("expired"));
  test("cancels when the predecessor returned mid-slot", () =>
    expect(expiryOutcome(slot, { actualStart: at(8), actualEnd: at(10, 30) }, at(12))).toBe("cancelled_not_returned"));
  test("cancels when the predecessor is still active", () =>
    expect(expiryOutcome(slot, { actualStart: at(8) }, at(12))).toBe("cancelled_not_returned"));
});
