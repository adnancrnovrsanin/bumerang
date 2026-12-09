import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { reevaluateEquipment } from "./timeEngine";

const MINUTE_MS = 60_000;

/**
 * Demo helper: moves a reserved or active term relative to now so the team can walk through
 * the pickup, end reminder, and expiry notifications on a device. Term rules are not checked.
 */
export const shiftRental = internalMutation({
  args: {
    number: v.number(),
    startOffsetMinutes: v.number(),
    durationMinutes: v.number(),
  },
  returns: v.object({
    rentalId: v.id("rentals"),
    reservedStart: v.number(),
    reservedEnd: v.number(),
    pickupNotified: v.number(),
  }),
  handler: async (ctx, args) => {
    if (!Number.isInteger(args.durationMinutes) || args.durationMinutes <= 0) {
      throw new Error("Trajanje mora biti pozitivan ceo broj minuta.");
    }
    if (!Number.isInteger(args.startOffsetMinutes)) {
      throw new Error("Pomeraj mora biti ceo broj minuta.");
    }

    const reserved = await ctx.db
      .query("rentals")
      .withIndex("by_state_and_reservedStart", (q) => q.eq("state", "reserved"))
      .take(1000);
    let rental = reserved.find((r) => r.number === args.number);
    if (rental === undefined) {
      const active = await ctx.db
        .query("rentals")
        .withIndex("by_state_and_reservedStart", (q) => q.eq("state", "active"))
        .take(1000);
      rental = active.find((r) => r.number === args.number);
    }
    if (rental === undefined) {
      throw new Error(`Stavka ${args.number} u stanju Rezervisano ili Aktivno nije pronađena.`);
    }

    const now = Date.now();
    const reservedStart = now + args.startOffsetMinutes * MINUTE_MS;
    const reservedEnd = reservedStart + args.durationMinutes * MINUTE_MS;
    if (rental.state === "active") {
      await ctx.db.patch("rentals", rental._id, {
        reservedStart,
        reservedEnd,
        actualStart: reservedStart,
        endReminderSentAt: undefined,
        overdueSince: undefined,
        lastOverdueReminderAt: undefined,
      });
      return { rentalId: rental._id, reservedStart, reservedEnd, pickupNotified: 0 };
    }

    await ctx.db.patch("rentals", rental._id, {
      reservedStart,
      reservedEnd,
      pickupNotifiedAt: undefined,
    });
    const { pickupNotified } = await reevaluateEquipment(ctx, rental.equipmentId, now);
    return { rentalId: rental._id, reservedStart, reservedEnd, pickupNotified };
  },
});
