import { describe, expect, test } from "vitest";
import type { RentalState } from "./occupancy";
import {
  equipmentNoticesDue,
  expiryOutcome,
  isEquipmentFreeNow,
  isPickupWindowOpen,
  overdueNoticeDue,
  pickupNotificationsDue,
} from "./rentalTimeline";
import type { NoticeCandidate } from "./rentalTimeline";
import { belgradeDayStart, slotToMs } from "./time";

const MON = { year: 2026, month: 12, day: 7 };
const TUE = { year: 2026, month: 12, day: 8 };
const WED = { year: 2026, month: 12, day: 9 };
const FRI = { year: 2026, month: 12, day: 11 };
const SAT = { year: 2026, month: 12, day: 12 };
const NEXT_MON = { year: 2026, month: 12, day: 14 };
const NEXT_TUE = { year: 2026, month: 12, day: 15 };
const at = (h: number, m = 0, d = MON) => slotToMs(d, h, m);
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

describe("equipmentNoticesDue", () => {
  const holder = (over: Partial<{ reservedEnd: number; overdueSince: number }> = {}) => ({
    _id: "act", equipmentId: "sony", reservedEnd: at(10), ...over,
  });
  const res = (_id: string, reservedStart: number, reservedEnd: number, extra: Partial<NoticeCandidate> = {}) => ({
    _id, equipmentId: "sony", state: "reserved" as const, reservedStart, reservedEnd, ...extra,
  });
  const due = (reserved: NoticeCandidate[], activeRental: ReturnType<typeof holder> | null, now: number) =>
    equipmentNoticesDue({ reserved, activeRental, now, todayStartMs: belgradeDayStart(now) })
      .map((n) => [n.rental._id, n.kind]);
  test("warns endangered reservations today and on the next working day only", () => {
    const rows = [res("today", at(14), at(16)), res("tue", at(9, 0, TUE), at(11, 0, TUE)), res("wed", at(9, 0, WED), at(11, 0, WED))];
    expect(due(rows, holder(), at(10, 1))).toEqual([["today", "predecessor_late"], ["tue", "predecessor_late"]]);
  });
  test("Friday's horizon reaches Monday and not Tuesday", () => {
    const rows = [res("mon", at(9, 0, NEXT_MON), at(11, 0, NEXT_MON)), res("tue", at(9, 0, NEXT_TUE), at(11, 0, NEXT_TUE))];
    expect(due(rows, holder({ reservedEnd: at(14, 0, FRI) }), at(15, 0, FRI))).toEqual([["mon", "predecessor_late"]]);
  });
  test("a multi-day overdue warns today's reservation and not one past the horizon", () => {
    const rows = [res("wed", at(10, 0, WED), at(12, 0, WED)), res("fri", at(10, 0, FRI), at(12, 0, FRI))];
    expect(due(rows, holder({ overdueSince: at(10) }), at(9, 30, WED))).toEqual([["wed", "predecessor_late"]]);
  });
  test("no second warning, none before the holder's reserved end, none while the holder is on time", () => {
    expect(due([res("a", at(14), at(16), { lateWarnedAt: at(10) })], holder(), at(10, 5))).toEqual([]);
    expect(due([res("early", at(9), at(11))], holder(), at(10, 5))).toEqual([]);
    expect(due([res("a", at(14), at(16))], holder(), at(9, 59))).toEqual([]);
  });
  test("after the return: merged notice with an open window, plain one without, nothing for unwarned", () => {
    const rows = [
      res("open", at(11), at(13), { lateWarnedAt: at(10) }),
      res("later", at(15), at(17), { lateWarnedAt: at(10) }),
      res("unwarned", at(16), at(18)),
    ];
    expect(due(rows, null, at(11, 30))).toEqual([["open", "predecessor_returned_pickup"], ["later", "predecessor_returned"]]);
  });
  test("plain returned notice when another reservation's term holds the unit", () => {
    const rows = [res("running", at(10), at(12)), res("warned", at(12), at(14), { lateWarnedAt: at(9) })];
    expect(due(rows, null, at(11, 30))).toEqual([["running", "pickup_available"], ["warned", "predecessor_returned"]]);
  });
  test("returned notice once, never after the term ends, never while someone holds the unit", () => {
    expect(due([res("a", at(11), at(13), { lateWarnedAt: at(10), predecessorReturnedNotifiedAt: at(11), pickupNotifiedAt: at(11) })], null, at(11, 30))).toEqual([]);
    expect(due([res("a", at(11), at(13), { lateWarnedAt: at(10) })], null, at(13))).toEqual([]);
    expect(due([res("a", at(14), at(16), { lateWarnedAt: at(10) })], holder({ reservedEnd: at(15) }), at(11))).toEqual([]);
  });
  test("a plain returned notice does not suppress the later pickup notice", () => {
    const rows = [res("a", at(11), at(13), { lateWarnedAt: at(10), predecessorReturnedNotifiedAt: at(10, 30) })];
    expect(due(rows, null, at(11, 30))).toEqual([["a", "pickup_available"]]);
  });
  test("plain pickup_available is unchanged without warnings", () => {
    expect(due([res("x", at(12), at(14))], null, at(11, 30))).toEqual([["x", "pickup_available"]]);
  });
});

describe("overdueNoticeDue", () => {
  const r = (over: Partial<{ state: RentalState; reservedEnd: number; overdueSince: number; lastOverdueReminderAt: number }> = {}) =>
    ({ state: "active" as RentalState, reservedEnd: at(10), ...over });
  test("first at the reserved end, including 20:00, and only for Aktivno", () => {
    expect(overdueNoticeDue(r(), at(9, 59))).toBeNull();
    expect(overdueNoticeDue(r(), at(10))).toBe("first");
    expect(overdueNoticeDue(r({ reservedEnd: at(20, 0, FRI) }), at(20, 0, FRI))).toBe("first");
    expect(overdueNoticeDue(r({ state: "reserved" }), at(11))).toBeNull();
    expect(overdueNoticeDue(r({ state: "completed", overdueSince: at(10) }), at(11))).toBeNull();
  });
  test("reminders on fixed 30-minute steps from the reserved end", () => {
    const stamped = r({ overdueSince: at(10), lastOverdueReminderAt: at(10) });
    expect(overdueNoticeDue(stamped, at(10, 29))).toBeNull();
    expect(overdueNoticeDue(stamped, at(10, 30))).toBe("reminder");
    expect(overdueNoticeDue({ ...stamped, lastOverdueReminderAt: at(10, 30) }, at(10, 59))).toBeNull();
    expect(overdueNoticeDue({ ...stamped, lastOverdueReminderAt: at(10, 30) + 15_000 }, at(11))).toBe("reminder");
  });
  test("no reminders at night or on the weekend, exactly one on Monday at 08:00", () => {
    const fri = r({ reservedEnd: at(19, 0, FRI), overdueSince: at(19, 0, FRI), lastOverdueReminderAt: at(19, 30, FRI) });
    expect(overdueNoticeDue(fri, at(20, 0, FRI))).toBeNull();
    expect(overdueNoticeDue(fri, at(10, 0, SAT))).toBeNull();
    expect(overdueNoticeDue(fri, at(7, 59, NEXT_MON))).toBeNull();
    expect(overdueNoticeDue(fri, at(8, 0, NEXT_MON))).toBe("reminder");
    expect(overdueNoticeDue({ ...fri, lastOverdueReminderAt: at(8, 0, NEXT_MON) }, at(8, 1, NEXT_MON))).toBeNull();
  });
  test("DST weekends keep Monday 08:00 on a step", () => {
    const spring = { year: 2027, month: 3, day: 26 }, springMon = { year: 2027, month: 3, day: 29 };
    const autumn = { year: 2027, month: 10, day: 29 }, autumnMon = { year: 2027, month: 11, day: 1 };
    const s = r({ reservedEnd: at(19, 0, spring), overdueSince: at(19, 0, spring), lastOverdueReminderAt: at(19, 30, spring) });
    const a = r({ reservedEnd: at(19, 0, autumn), overdueSince: at(19, 0, autumn), lastOverdueReminderAt: at(19, 30, autumn) });
    expect(overdueNoticeDue(s, at(7, 59, springMon))).toBeNull();
    expect(overdueNoticeDue(s, at(8, 0, springMon))).toBe("reminder");
    expect(overdueNoticeDue(a, at(8, 0, autumnMon))).toBe("reminder");
  });
});
