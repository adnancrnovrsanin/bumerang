import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { type MutationCtx, internalMutation } from "./_generated/server";
import { evaluateExtension } from "./lib/extensionInputs";
import { notify } from "./lib/notify";
import { endReminderDue } from "./lib/rentalLifecycle";
import { calculateRentalAmount, startedMinutes } from "./lib/pricing";
import { equipmentNoticesDue, expiryOutcome, overdueNoticeDue } from "./lib/rentalTimeline";
import { belgradeDayStart, endOfNextWorkingDay, isWorkingHours } from "./lib/time";

const HOUR_MS = 3_600_000;
const EXPIRY_BATCH = 100;
const REMINDER_BATCH = 100;
const OVERDUE_BATCH = 100;
const WINDOW_BATCH = 200;
const FALLBACK_EQUIPMENT_NAME = "Oprema";

export type EquipmentNoticeCounts = {
  pickupNotified: number;
  lateWarned: number;
  returnedNotified: number;
};

const NO_NOTICES: EquipmentNoticeCounts = { pickupNotified: 0, lateWarned: 0, returnedNotified: 0 };

/**
 * Sends every per-unit notice owed to the reservations of this unit: pickup
 * available, predecessor late, predecessor returned (merged with pickup when
 * the window is open). Returns how many of each were sent.
 */
export async function reevaluateEquipment(
  ctx: MutationCtx,
  equipmentId: Id<"equipment">,
  now: number,
): Promise<EquipmentNoticeCounts> {
  const equipment = await ctx.db.get("equipment", equipmentId);
  if (equipment === null || equipment.status !== "available") return { ...NO_NOTICES };

  // Read by start time, nearest first: by_equipment_and_state orders by
  // _creationTime, so with 50+ reservations on a unit the ones that matter now
  // (the current holder, the window being opened) could fall outside the take.
  // Rows starting after the window horizon cannot be due or hold the unit now.
  const nearest = await ctx.db
    .query("rentals")
    .withIndex("by_equipment_and_reservedStart", (q) =>
      q.eq("equipmentId", equipmentId).lte("reservedStart", now + HOUR_MS),
    )
    .order("desc")
    .take(50);
  const activeRental = await ctx.db
    .query("rentals")
    .withIndex("by_equipment_and_state", (q) =>
      q.eq("equipmentId", equipmentId).eq("state", "active"),
    )
    .first();

  const todayStartMs = belgradeDayStart(now);
  const merged = new Map(nearest.map((r) => [r._id, r]));
  if (activeRental !== null) {
    if (activeRental.overdueSince !== undefined || activeRental.reservedEnd <= now) {
      // Reservations behind an overdue holder: from its reserved end to the end of the next working day.
      const behind = await ctx.db
        .query("rentals")
        .withIndex("by_equipment_and_reservedStart", (q) =>
          q
            .eq("equipmentId", equipmentId)
            .gte("reservedStart", activeRental.reservedEnd)
            .lt("reservedStart", endOfNextWorkingDay(todayStartMs)),
        )
        .order("asc")
        .take(50);
      for (const r of behind) merged.set(r._id, r);
    }
  } else {
    // Just returned: reservations that started up to 12 h ago may still be owed a notice.
    const recent = await ctx.db
      .query("rentals")
      .withIndex("by_equipment_and_reservedStart", (q) =>
        q.eq("equipmentId", equipmentId).gte("reservedStart", now - 12 * HOUR_MS),
      )
      .order("asc")
      .take(50);
    for (const r of recent) merged.set(r._id, r);
  }
  const reserved = [...merged.values()].filter((r) => r.state === "reserved");

  const counts = { ...NO_NOTICES };
  for (const { rental, kind } of equipmentNoticesDue({ reserved, activeRental, now, todayStartMs })) {
    const params = {
      equipmentName: equipment.name,
      reservedStart: rental.reservedStart,
      reservedEnd: rental.reservedEnd,
      nowMs: now,
    };
    if (kind === "pickup_available") {
      await notify(ctx, { userId: rental.userId, type: "pickup_available", rentalId: rental._id, params });
      await ctx.db.patch("rentals", rental._id, { pickupNotifiedAt: now });
      counts.pickupNotified += 1;
    } else if (kind === "predecessor_late") {
      await notify(ctx, { userId: rental.userId, type: "predecessor_late", rentalId: rental._id, params });
      await ctx.db.patch("rentals", rental._id, { lateWarnedAt: now });
      counts.lateWarned += 1;
    } else if (kind === "predecessor_returned") {
      await notify(ctx, { userId: rental.userId, type: "predecessor_returned", rentalId: rental._id, params });
      await ctx.db.patch("rentals", rental._id, { predecessorReturnedNotifiedAt: now });
      counts.returnedNotified += 1;
    } else {
      await notify(ctx, {
        userId: rental.userId,
        type: "predecessor_returned",
        rentalId: rental._id,
        params: { ...params, pickupNow: true },
      });
      await ctx.db.patch("rentals", rental._id, {
        predecessorReturnedNotifiedAt: now,
        pickupNotifiedAt: now,
      });
      counts.pickupNotified += 1;
      counts.returnedNotified += 1;
    }
  }
  return counts;
}

/** One pass of the time engine at `now`: expire unpicked reservations, open pickup windows, and send end reminders. */
export async function runTick(
  ctx: MutationCtx,
  now: number,
): Promise<{
  expired: number;
  cancelledNotReturned: number;
  pickupNotified: number;
  lateWarned: number;
  returnedNotified: number;
  endReminders: number;
  overdueStamped: number;
  overdueReminders: number;
}> {
  let expired = 0;
  let cancelledNotReturned = 0;
  let pickupNotified = 0;
  let lateWarned = 0;
  let returnedNotified = 0;
  let endReminders = 0;
  let overdueStamped = 0;
  let overdueReminders = 0;

  const ended = await ctx.db
    .query("rentals")
    .withIndex("by_state_and_reservedEnd", (q) =>
      q.eq("state", "reserved").lte("reservedEnd", now),
    )
    .take(EXPIRY_BATCH);

  for (const row of ended) {
    const rental = await ctx.db.get("rentals", row._id);
    if (rental === null || rental.state !== "reserved") continue;

    const activeRental = await ctx.db
      .query("rentals")
      .withIndex("by_equipment_and_state", (q) =>
        q.eq("equipmentId", rental.equipmentId).eq("state", "active"),
      )
      .first();
    let predecessor: { actualStart?: number; actualEnd?: number } | undefined;
    if (
      activeRental !== null &&
      activeRental._id !== rental._id &&
      activeRental.actualStart !== undefined &&
      activeRental.actualStart < rental.reservedEnd
    ) {
      predecessor = activeRental;
    } else {
      const earlier = await ctx.db
        .query("rentals")
        .withIndex("by_equipment_and_reservedStart", (q) =>
          q.eq("equipmentId", rental.equipmentId).lt("reservedStart", rental.reservedStart),
        )
        .order("desc")
        .take(20);
      predecessor = earlier.find((r) => r.actualStart !== undefined);
    }

    const outcome = expiryOutcome(
      rental,
      predecessor?.actualStart === undefined
        ? null
        : { actualStart: predecessor.actualStart, actualEnd: predecessor.actualEnd },
      now,
    );
    const equipment = await ctx.db.get("equipment", rental.equipmentId);
    const params = {
      equipmentName: equipment?.name ?? FALLBACK_EQUIPMENT_NAME,
      reservedStart: rental.reservedStart,
      reservedEnd: rental.reservedEnd,
      nowMs: now,
    };

    if (outcome === "expired") {
      await ctx.db.patch("rentals", rental._id, { state: "expired" });
      await notify(ctx, {
        userId: rental.userId,
        type: "reservation_expired",
        rentalId: rental._id,
        params,
      });
      expired += 1;
    } else {
      await ctx.db.patch("rentals", rental._id, {
        state: "cancelled",
        cancelReason: "not_returned",
      });
      await notify(ctx, {
        userId: rental.userId,
        type: "reservation_cancelled",
        rentalId: rental._id,
        params: { ...params, cancelReason: "not_returned" },
      });
      cancelledNotReturned += 1;
    }
    const counts = await reevaluateEquipment(ctx, rental.equipmentId, now);
    pickupNotified += counts.pickupNotified;
    lateWarned += counts.lateWarned;
    returnedNotified += counts.returnedNotified;
  }

  const opening = await ctx.db
    .query("rentals")
    .withIndex("by_state_and_reservedStart", (q) =>
      q.eq("state", "reserved").lte("reservedStart", now + HOUR_MS),
    )
    .take(WINDOW_BATCH);
  const equipmentIds = new Set<Id<"equipment">>();
  for (const row of opening) equipmentIds.add(row.equipmentId);
  for (const equipmentId of equipmentIds) {
    const counts = await reevaluateEquipment(ctx, equipmentId, now);
    pickupNotified += counts.pickupNotified;
    lateWarned += counts.lateWarned;
    returnedNotified += counts.returnedNotified;
  }

  const reminderCandidates = await ctx.db
    .query("rentals")
    .withIndex("by_state_and_reservedEnd", (q) =>
      q.eq("state", "active").gt("reservedEnd", now).lte("reservedEnd", now + HOUR_MS),
    )
    .take(REMINDER_BATCH);

  for (const row of reminderCandidates) {
    const rental = await ctx.db.get("rentals", row._id);
    if (rental === null || !endReminderDue(rental, now)) continue;

    const { equipmentName, maxEnd } = await evaluateExtension(ctx, rental, now);

    await notify(ctx, {
      userId: rental.userId,
      type: "end_reminder",
      rentalId: rental._id,
      params: {
        equipmentName,
        reservedStart: rental.reservedStart,
        reservedEnd: rental.reservedEnd,
        nowMs: now,
        extendUntil: maxEnd,
      },
    });
    await ctx.db.patch("rentals", rental._id, { endReminderSentAt: now });
    endReminders += 1;
  }

  const overdueNow = await ctx.db
    .query("rentals")
    .withIndex("by_state_and_reservedEnd", (q) =>
      q.eq("state", "active").lte("reservedEnd", now),
    )
    .order("desc")
    .take(OVERDUE_BATCH);

  for (const row of overdueNow) {
    const rental = await ctx.db.get("rentals", row._id);
    if (rental === null || overdueNoticeDue(rental, now) !== "first") continue;

    await ctx.db.patch("rentals", rental._id, {
      overdueSince: rental.reservedEnd,
      lastOverdueReminderAt: now,
    });
    const equipment = await ctx.db.get("equipment", rental.equipmentId);
    await notify(ctx, {
      userId: rental.userId,
      type: "overdue",
      rentalId: rental._id,
      params: {
        equipmentName: equipment?.name ?? FALLBACK_EQUIPMENT_NAME,
        reservedStart: rental.reservedStart,
        reservedEnd: rental.reservedEnd,
        nowMs: now,
        overdueKind: "first",
      },
    });
    overdueStamped += 1;
    const counts = await reevaluateEquipment(ctx, rental.equipmentId, now);
    pickupNotified += counts.pickupNotified;
    lateWarned += counts.lateWarned;
    returnedNotified += counts.returnedNotified;
  }

  if (isWorkingHours(now)) {
    const overdueRows = await ctx.db
      .query("rentals")
      .withIndex("by_state_and_overdueSince", (q) =>
        q.eq("state", "active").gt("overdueSince", 0),
      )
      .take(OVERDUE_BATCH);
    const overdueEquipmentIds = new Set<Id<"equipment">>();

    for (const row of overdueRows) {
      overdueEquipmentIds.add(row.equipmentId);
      const rental = await ctx.db.get("rentals", row._id);
      if (rental === null || rental.overdueSince === undefined) continue;
      if (overdueNoticeDue(rental, now) !== "reminder") continue;

      const equipment = await ctx.db.get("equipment", rental.equipmentId);
      await notify(ctx, {
        userId: rental.userId,
        type: "overdue",
        rentalId: rental._id,
        params: {
          equipmentName: equipment?.name ?? FALLBACK_EQUIPMENT_NAME,
          reservedStart: rental.reservedStart,
          reservedEnd: rental.reservedEnd,
          nowMs: now,
          overdueKind: "reminder",
          overdueMinutes: startedMinutes(rental.overdueSince, now),
          currentAmount: calculateRentalAmount(
            rental.pricePerHour,
            rental.actualStart ?? rental.reservedStart,
            now,
          ).amount,
        },
      });
      await ctx.db.patch("rentals", rental._id, { lastOverdueReminderAt: now });
      overdueReminders += 1;
    }
    for (const equipmentId of overdueEquipmentIds) {
      const counts = await reevaluateEquipment(ctx, equipmentId, now);
      pickupNotified += counts.pickupNotified;
      lateWarned += counts.lateWarned;
      returnedNotified += counts.returnedNotified;
    }
  }

  return {
    expired,
    cancelledNotReturned,
    pickupNotified,
    endReminders,
    overdueStamped,
    overdueReminders,
    lateWarned,
    returnedNotified,
  };
}

export const tick = internalMutation({
  args: {},
  returns: v.object({
    expired: v.number(),
    cancelledNotReturned: v.number(),
    pickupNotified: v.number(),
    lateWarned: v.number(),
    returnedNotified: v.number(),
    endReminders: v.number(),
    overdueStamped: v.number(),
    overdueReminders: v.number(),
  }),
  handler: (ctx) => runTick(ctx, Date.now()),
});
