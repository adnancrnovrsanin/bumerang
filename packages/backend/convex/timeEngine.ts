import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { type MutationCtx, internalMutation } from "./_generated/server";
import { evaluateExtension } from "./lib/extensionInputs";
import { notify } from "./lib/notify";
import { endReminderDue } from "./lib/rentalLifecycle";
import { expiryOutcome, pickupNotificationsDue } from "./lib/rentalTimeline";

const HOUR_MS = 3_600_000;
const EXPIRY_BATCH = 100;
const REMINDER_BATCH = 100;
const WINDOW_BATCH = 200;
const FALLBACK_EQUIPMENT_NAME = "Oprema";

/**
 * Sends the pickup notification to every reservation of this unit whose pickup
 * window is open and whose equipment is free. Returns how many were sent.
 */
export async function reevaluateEquipment(
  ctx: MutationCtx,
  equipmentId: Id<"equipment">,
  now: number,
): Promise<number> {
  const equipment = await ctx.db.get("equipment", equipmentId);
  if (equipment === null || equipment.status !== "available") return 0;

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
  const reserved = nearest.filter((r) => r.state === "reserved");
  const activeRental = await ctx.db
    .query("rentals")
    .withIndex("by_equipment_and_state", (q) =>
      q.eq("equipmentId", equipmentId).eq("state", "active"),
    )
    .first();

  const due = pickupNotificationsDue({ reserved, activeRental, now });
  for (const rental of due) {
    await notify(ctx, {
      userId: rental.userId,
      type: "pickup_available",
      rentalId: rental._id,
      params: {
        equipmentName: equipment.name,
        reservedStart: rental.reservedStart,
        reservedEnd: rental.reservedEnd,
        nowMs: now,
      },
    });
    await ctx.db.patch("rentals", rental._id, { pickupNotifiedAt: now });
  }
  return due.length;
}

/** One pass of the time engine at `now`: expire unpicked reservations, open pickup windows, and send end reminders. */
export async function runTick(
  ctx: MutationCtx,
  now: number,
): Promise<{
  expired: number;
  cancelledNotReturned: number;
  pickupNotified: number;
  endReminders: number;
}> {
  let expired = 0;
  let cancelledNotReturned = 0;
  let pickupNotified = 0;
  let endReminders = 0;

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
    pickupNotified += await reevaluateEquipment(ctx, rental.equipmentId, now);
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
    pickupNotified += await reevaluateEquipment(ctx, equipmentId, now);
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

  return { expired, cancelledNotReturned, pickupNotified, endReminders };
}

export const tick = internalMutation({
  args: {},
  returns: v.object({
    expired: v.number(),
    cancelledNotReturned: v.number(),
    pickupNotified: v.number(),
    endReminders: v.number(),
  }),
  handler: (ctx) => runTick(ctx, Date.now()),
});
