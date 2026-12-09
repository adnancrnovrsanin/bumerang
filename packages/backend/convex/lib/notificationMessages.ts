// Pure notification copy and display formatters (Serbian Latin, informal "ti").
// Zero Convex imports so the backend time engine and mobile import this directly.

import { formatDinars, formatDuration, startedMinutes } from "./pricing";
import { returnPossibleDayLabel } from "./rentalLifecycle";
import {
  belgradeDayStart,
  formatBelgradeShortDay,
  formatBelgradeTime,
  formatBelgradeTimeRange,
  isWorkingHours,
} from "./time";

export type S4NotificationType =
  | "pickup_available"
  | "reservation_expired"
  | "reservation_cancelled";

export type NotificationTemplateType =
  | S4NotificationType
  | "rental_started"
  | "end_reminder"
  | "rental_completed"
  | "overdue"
  | "predecessor_late"
  | "predecessor_returned"
  | "rental_closed";

export type NotificationContentParams = {
  equipmentName: string;
  reservedStart: number;
  reservedEnd: number;
  nowMs: number;
  cancelReason?: "user" | "equipment_withdrawn" | "not_returned";
  actualStart?: number;
  actualEnd?: number;
  amount?: number;
  extendUntil?: number | null;
  overdueKind?: "first" | "reminder";
  overdueMinutes?: number;
  currentAmount?: number;
  withdrawnTo?: "maintenance" | "excluded";
  note?: string;
  pickupNow?: boolean;
};

function zeroAwareAmount(amount: number): string {
  return amount === 0 ? "Iznos: 0 din, nemaš šta da platiš." : `Iznos: ${formatDinars(amount)}.`;
}

/** Builds the title and body of a notification; only the "user" cancel reason is still unsupported. */
export function notificationContent(
  type: NotificationTemplateType,
  params: NotificationContentParams,
): { title: string; body: string } {
  const {
    equipmentName,
    reservedStart,
    reservedEnd,
    nowMs,
    cancelReason,
    actualStart,
    actualEnd,
    amount,
    extendUntil,
    overdueKind,
    overdueMinutes,
    currentAmount,
    withdrawnTo,
    note,
    pickupNow,
  } = params;
  const day = formatBelgradeShortDay(reservedStart);
  const range = formatBelgradeTimeRange(reservedStart, reservedEnd);
  const when = belgradeDayStart(reservedStart) === belgradeDayStart(nowMs) ? "danas" : day;
  switch (type) {
    case "pickup_available":
      return {
        title: "Preuzimanje je moguće",
        body: `${equipmentName} · ${when} ${range}. Oprema te čeka na mestu za preuzimanje.`,
      };
    case "reservation_expired":
      return {
        title: "Rezervacija je istekla",
        body: `${equipmentName} · ${day} · ${range}. Oprema nije preuzeta do kraja termina.`,
      };
    case "reservation_cancelled":
      if (cancelReason === "equipment_withdrawn") {
        if (withdrawnTo === undefined) {
          throw new Error("Nedostaje novi status opreme");
        }
        const status =
          withdrawnTo === "maintenance"
            ? "poslata na održavanje"
            : "isključena iz upotrebe";
        return {
          title: "Rezervacija je otkazana",
          body: `${equipmentName} · ${day} · ${range}. Oprema je ${status}.`,
        };
      }
      if (cancelReason !== "not_returned") {
        throw new Error("Nepodržan razlog otkazivanja");
      }
      return {
        title: "Rezervacija je otkazana",
        body: `${equipmentName} · ${day} · ${range}. Oprema nije vraćena na vreme, pa termin nije mogao da se iskoristi.`,
      };
    case "rental_started":
      if (actualStart === undefined) {
        throw new Error("Nedostaje vreme preuzimanja");
      }
      return {
        title: "Iznajmljivanje je počelo",
        body: `${equipmentName} je kod tebe od ${formatBelgradeTime(actualStart)}. Rezervisani kraj je ${formatBelgradeTime(reservedEnd)}.`,
      };
    case "end_reminder": {
      const offer =
        typeof extendUntil === "number"
          ? ` Možeš da produžiš do ${formatBelgradeTime(extendUntil)}.`
          : "";
      return {
        title: "Još sat vremena",
        body: `${equipmentName} vraćaš do ${formatBelgradeTime(reservedEnd)} na mesto za preuzimanje i vraćanje.${offer}`,
      };
    }
    case "rental_completed": {
      if (actualStart === undefined || actualEnd === undefined || amount === undefined) {
        throw new Error("Nedostaje obračun završetka");
      }
      const actualRange = formatBelgradeTimeRange(actualStart, actualEnd);
      const duration = formatDuration(startedMinutes(actualStart, actualEnd));
      return {
        title: "Iznajmljivanje je završeno",
        body: `${equipmentName} · ${actualRange} · ${duration}. ${zeroAwareAmount(amount)}`,
      };
    }
    case "overdue": {
      if (overdueKind === undefined) {
        throw new Error("Nedostaje podatak o prekoračenju");
      }
      if (overdueKind === "reminder") {
        if (overdueMinutes === undefined || currentAmount === undefined) {
          throw new Error("Nedostaje podatak o prekoračenju");
        }
        return {
          title: "Kasniš sa vraćanjem",
          body: `${equipmentName} · kasniš ${formatDuration(overdueMinutes)}. Trenutni iznos: ${formatDinars(currentAmount)}. Vrati opremu na mesto za preuzimanje i vraćanje.`,
        };
      }
      const returnSentence = isWorkingHours(nowMs)
        ? ""
        : ` Vraćanje je moguće od ${returnPossibleDayLabel(nowMs)} u 08:00.`;
      return {
        title: "Rezervisani kraj je prošao",
        body: `${equipmentName} je trebalo da vratiš do ${formatBelgradeTime(reservedEnd)}. Obračun teče dok ne vratiš opremu, a do tada nema novih rezervacija ni produženja.${returnSentence}`,
      };
    }
    case "predecessor_late":
      return {
        title: "Oprema kasni sa vraćanjem",
        body: `${equipmentName} · ${when} ${range}: prethodni korisnik još nije vratio opremu. Možeš da zameniš primerak ili otkažeš rezervaciju.`,
      };
    case "predecessor_returned":
      return {
        title: "Oprema je vraćena",
        body: `${equipmentName} je ponovo na mestu za preuzimanje. Tvoja rezervacija ${when} ${range} važi.${pickupNow ? " Preuzimanje je moguće." : ""}`,
      };
    case "rental_closed": {
      if (
        actualStart === undefined ||
        actualEnd === undefined ||
        amount === undefined ||
        note === undefined
      ) {
        throw new Error("Nedostaje obračun zatvaranja");
      }
      const actualRange = formatBelgradeTimeRange(actualStart, actualEnd);
      const duration = formatDuration(startedMinutes(actualStart, actualEnd));
      return {
        title: "Administrator je zatvorio iznajmljivanje",
        body: `${equipmentName} · ${actualRange} · ${duration}. Napomena: „${note}“. ${zeroAwareAmount(amount)}`,
      };
    }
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
