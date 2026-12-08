import { expect, test } from "vitest";
import {
  formatNewNotificationsLabel,
  formatUnreadBadge,
  notificationContent,
} from "./notificationMessages";
import { slotToMs } from "./time";

const MON = { year: 2026, month: 12, day: 7 };
const SUN = { year: 2026, month: 12, day: 6 };
const base = { equipmentName: "Sony Alpha A7 IV", reservedStart: slotToMs(MON, 10), reservedEnd: slotToMs(MON, 13) };

test("pickup_available says danas on the reservation day", () => {
  expect(notificationContent("pickup_available", { ...base, nowMs: slotToMs(MON, 9) })).toEqual({
    title: "Preuzimanje je moguće",
    body: "Sony Alpha A7 IV · danas 10:00–13:00. Oprema te čeka na mestu za preuzimanje.",
  });
});
test("pickup_available names the day otherwise", () => {
  expect(notificationContent("pickup_available", { ...base, nowMs: slotToMs(SUN, 18) }).body).toBe(
    "Sony Alpha A7 IV · Pon, 7. 12. 10:00–13:00. Oprema te čeka na mestu za preuzimanje.");
});
test("reservation_expired", () => {
  expect(notificationContent("reservation_expired", { ...base, nowMs: slotToMs(MON, 13) })).toEqual({
    title: "Rezervacija je istekla",
    body: "Sony Alpha A7 IV · Pon, 7. 12. · 10:00–13:00. Oprema nije preuzeta do kraja termina.",
  });
});
test("reservation_cancelled with not_returned", () => {
  expect(notificationContent("reservation_cancelled", { ...base, nowMs: slotToMs(MON, 13), cancelReason: "not_returned" })).toEqual({
    title: "Rezervacija je otkazana",
    body: "Sony Alpha A7 IV · Pon, 7. 12. · 10:00–13:00. Oprema nije vraćena na vreme, pa termin nije mogao da se iskoristi.",
  });
  expect(() => notificationContent("reservation_cancelled", { ...base, nowMs: 0, cancelReason: "user" })).toThrow();
});
test("formatUnreadBadge", () => {
  expect([0, 1, 99, 100, 250].map(formatUnreadBadge)).toEqual([null, "1", "99", "99+", "99+"]);
});
test("formatNewNotificationsLabel", () => {
  expect([0, 1, 2, 4, 5, 11, 14, 21, 22].map(formatNewNotificationsLabel)).toEqual(
    [null, "1 novo", "2 nova", "4 nova", "5 novih", "11 novih", "14 novih", "21 novo", "22 nova"]);
});
