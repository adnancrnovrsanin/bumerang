// Pure notification copy and display formatters (Serbian Latin, informal "ti").
// Zero Convex imports so the backend time engine and mobile import this directly.

import { belgradeDayStart, formatBelgradeShortDay, formatBelgradeTimeRange } from "./time";

export type S4NotificationType =
  | "pickup_available"
  | "reservation_expired"
  | "reservation_cancelled";

export type NotificationContentParams = {
  equipmentName: string;
  reservedStart: number;
  reservedEnd: number;
  nowMs: number;
  cancelReason?: "user" | "equipment_withdrawn" | "not_returned";
};

/** Builds the title and body of a notification; S7 adds further cancel reasons. */
export function notificationContent(
  type: S4NotificationType,
  params: NotificationContentParams,
): { title: string; body: string } {
  const { equipmentName, reservedStart, reservedEnd, nowMs, cancelReason } = params;
  const day = formatBelgradeShortDay(reservedStart);
  const range = formatBelgradeTimeRange(reservedStart, reservedEnd);
  switch (type) {
    case "pickup_available": {
      const when =
        belgradeDayStart(reservedStart) === belgradeDayStart(nowMs) ? "danas" : day;
      return {
        title: "Preuzimanje je moguće",
        body: `${equipmentName} · ${when} ${range}. Oprema te čeka na mestu za preuzimanje.`,
      };
    }
    case "reservation_expired":
      return {
        title: "Rezervacija je istekla",
        body: `${equipmentName} · ${day} · ${range}. Oprema nije preuzeta do kraja termina.`,
      };
    case "reservation_cancelled":
      if (cancelReason !== "not_returned") {
        throw new Error("Nepodržan razlog otkazivanja");
      }
      return {
        title: "Rezervacija je otkazana",
        body: `${equipmentName} · ${day} · ${range}. Oprema nije vraćena na vreme, pa termin nije mogao da se iskoristi.`,
      };
  }
}

/** Unread badge text: null for none, the count up to 99, then "99+". */
export function formatUnreadBadge(count: number): string | null {
  if (count <= 0) {
    return null;
  }
  return count > 99 ? "99+" : String(count);
}

/** Serbian plural label for new notifications ("1 novo", "2 nova", "5 novih"), or null for none. */
export function formatNewNotificationsLabel(count: number): string | null {
  if (count <= 0) {
    return null;
  }
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) {
    return `${count} novo`;
  }
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return `${count} nova`;
  }
  return `${count} novih`;
}
