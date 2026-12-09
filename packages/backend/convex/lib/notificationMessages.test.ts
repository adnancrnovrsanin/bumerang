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
test("rental_started", () => {
  expect(notificationContent("rental_started", { ...base, nowMs: slotToMs(MON, 9, 40), actualStart: slotToMs(MON, 9, 40) })).toEqual({
    title: "Iznajmljivanje je počelo",
    body: "Sony Alpha A7 IV je kod tebe od 09:40. Rezervisani kraj je 13:00.",
  });
  expect(() => notificationContent("rental_started", { ...base, nowMs: 0 })).toThrow("Nedostaje vreme preuzimanja");
});
test("end_reminder with and without the extension offer", () => {
  expect(notificationContent("end_reminder", { ...base, nowMs: slotToMs(MON, 12), extendUntil: slotToMs(MON, 15) })).toEqual({
    title: "Još sat vremena",
    body: "Sony Alpha A7 IV vraćaš do 13:00 na mesto za preuzimanje i vraćanje. Možeš da produžiš do 15:00.",
  });
  expect(notificationContent("end_reminder", { ...base, nowMs: slotToMs(MON, 12), extendUntil: null }).body)
    .toBe("Sony Alpha A7 IV vraćaš do 13:00 na mesto za preuzimanje i vraćanje.");
});
test("rental_completed with an amount and with 0 din", () => {
  expect(notificationContent("rental_completed", { ...base, nowMs: slotToMs(MON, 12, 50), actualStart: slotToMs(MON, 9, 40), actualEnd: slotToMs(MON, 12, 50), amount: 950 })).toEqual({
    title: "Iznajmljivanje je završeno",
    body: "Sony Alpha A7 IV · 09:40–12:50 · 3 h 10 min. Iznos: 950 din.",
  });
  expect(notificationContent("rental_completed", { ...base, nowMs: slotToMs(MON, 10), actualStart: slotToMs(MON, 10), actualEnd: slotToMs(MON, 10), amount: 0 }).body)
    .toBe("Sony Alpha A7 IV · 10:00–10:00 · 0 min. Iznos: 0 din, nemaš šta da platiš.");
  expect(() => notificationContent("rental_completed", { ...base, nowMs: 0, actualStart: 0 })).toThrow("Nedostaje obračun završetka");
});
