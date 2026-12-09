import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireAdmin } from "./lib/auth";
import { appError } from "./lib/convexErrors";
import { changeEquipmentStatus } from "./lib/equipmentStatus";
import { finalizeRental } from "./lib/finalizeRental";
import { closeDecision } from "./lib/rentalLifecycle";
import {
  equipmentStatusValidator,
  paymentStatusValidator,
  rentalStateValidator,
} from "./schema";

const RESERVED_LIMIT = 300;
const PREVIEW_ITEMS = 5;
const NOT_FOUND_MESSAGE = "Iznajmljivanje nije pronađeno.";

/** W15 preview: what closing an overdue rental would cancel on the unit. */
export const getClosePreview = query({
  args: { rentalId: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      rental: v.object({
        _id: v.id("rentals"),
        state: rentalStateValidator,
        reservedEnd: v.number(),
        actualStart: v.optional(v.number()),
        pricePerHour: v.number(),
        overdueSince: v.optional(v.number()),
      }),
      equipment: v.object({
        _id: v.id("equipment"),
        name: v.string(),
        status: equipmentStatusValidator,
      }),
      user: v.object({ firstName: v.string(), lastName: v.string() }),
      reservedToCancel: v.object({
        total: v.number(),
        items: v.array(
          v.object({
            _id: v.id("rentals"),
            userName: v.string(),
            reservedStart: v.number(),
            reservedEnd: v.number(),
          }),
        ),
      }),
    }),
  ),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const id = ctx.db.normalizeId("rentals", args.rentalId);
    if (id === null) return null;
    const rental = await ctx.db.get("rentals", id);
    if (rental === null) return null;
    const equipment = await ctx.db.get("equipment", rental.equipmentId);
    if (equipment === null) return null;

    const [owner, reserved] = await Promise.all([
      ctx.db.get("users", rental.userId),
      ctx.db
        .query("rentals")
        .withIndex("by_equipment_and_state", (q) =>
          q.eq("equipmentId", equipment._id).eq("state", "reserved"),
        )
        .take(RESERVED_LIMIT),
    ]);

    const first = [...reserved]
      .sort((a, b) => a.reservedStart - b.reservedStart)
      .slice(0, PREVIEW_ITEMS);
    const users = await Promise.all(first.map((row) => ctx.db.get("users", row.userId)));

    return {
      rental: {
        _id: rental._id,
        state: rental.state,
        reservedEnd: rental.reservedEnd,
        ...(rental.actualStart !== undefined ? { actualStart: rental.actualStart } : {}),
        pricePerHour: rental.pricePerHour,
        ...(rental.overdueSince !== undefined ? { overdueSince: rental.overdueSince } : {}),
      },
      equipment: { _id: equipment._id, name: equipment.name, status: equipment.status },
      user: {
        firstName: owner?.firstName ?? "Nepoznat",
        lastName: owner?.lastName ?? "korisnik",
      },
      reservedToCancel: {
        total: reserved.length,
        items: first.map((row, index) => {
          const user = users[index];
          return {
            _id: row._id,
            userName: user ? `${user.firstName} ${user.lastName}` : "Nepoznat korisnik",
            reservedStart: row.reservedStart,
            reservedEnd: row.reservedEnd,
          };
        }),
      },
    };
  },
});

/** W15: closes an overdue rental (Zatvoreno) and sets the unit's new status. */
export const close = mutation({
  args: {
    rentalId: v.string(),
    note: v.string(),
    equipmentStatus: equipmentStatusValidator,
  },
  returns: v.object({
    amount: v.number(),
    cancelledCount: v.number(),
    paymentStatus: paymentStatusValidator,
  }),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const now = Date.now();

    const id = ctx.db.normalizeId("rentals", args.rentalId);
    const rental = id === null ? null : await ctx.db.get("rentals", id);
    const equipment = rental === null ? null : await ctx.db.get("equipment", rental.equipmentId);
    if (rental === null || equipment === null) {
      throw appError("NOT_FOUND", NOT_FOUND_MESSAGE);
    }

    const decision = closeDecision({ rental, note: args.note, now });
    if (!decision.ok) {
      throw appError("CONFLICT", decision.message, {
        reason: decision.reason,
        ...(decision.field !== undefined ? { field: decision.field } : {}),
      });
    }

    const { cancelledCount } = await changeEquipmentStatus(ctx, {
      equipment,
      toStatus: args.equipmentStatus,
      reason: decision.note,
      adminId: admin._id,
      now,
      rentalId: rental._id,
    });
    const summary = await finalizeRental(ctx, rental, now, {
      kind: "close",
      note: decision.note,
      closedBy: admin._id,
    });
    return { amount: summary.amount, cancelledCount, paymentStatus: summary.paymentStatus };
  },
});
