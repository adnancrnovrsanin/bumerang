import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { type QueryCtx, mutation, query } from "./_generated/server";
import { requireAdmin } from "./lib/auth";
import { appError } from "./lib/convexErrors";
import { classifyInspectionQueue, inspectionDecision } from "./lib/equipmentLifecycle";
import { type InspectionState, getInspectionState } from "./lib/equipmentMeta";
import {
  changeEquipmentStatus,
  loadCancellationPreview,
  reservedToCancelValidator,
} from "./lib/equipmentStatus";
import { addCalendarDays, computeInspectionDueAt } from "./lib/time";
import { equipmentStatusValidator, equipmentTypeValidator, inspectionOutcomeValidator } from "./schema";

const QUEUE_LIMIT = 500;
const QUEUE_HORIZON_DAYS = 7;

const inspectionStateValidator = v.union(
  v.object({ kind: v.literal("overdue"), daysOverdue: v.number() }),
  v.object({ kind: v.literal("dueSoon"), daysUntilDue: v.number() }),
  v.object({ kind: v.literal("ok"), daysUntilDue: v.number() }),
  v.object({ kind: v.literal("notApplicable") }),
);

const activeRentalSummaryValidator = v.object({
  _id: v.id("rentals"),
  userName: v.string(),
  reservedEnd: v.number(),
  overdueSince: v.union(v.number(), v.null()),
});

const inspectionQueueItemValidator = v.object({
  _id: v.id("equipment"),
  name: v.string(),
  type: equipmentTypeValidator,
  inspectionPeriodDays: v.number(),
  lastInspectionAt: v.number(),
  inspectionDueAt: v.number(),
  inspectionState: inspectionStateValidator,
  activeRental: v.union(v.null(), activeRentalSummaryValidator),
});

async function resolveActiveRental(
  ctx: QueryCtx,
  equipmentId: Id<"equipment">,
): Promise<{
  _id: Id<"rentals">;
  userName: string;
  reservedEnd: number;
  overdueSince: number | null;
} | null> {
  const rental = await ctx.db
    .query("rentals")
    .withIndex("by_equipment_and_state", (q) =>
      q.eq("equipmentId", equipmentId).eq("state", "active"),
    )
    .first();
  if (rental === null) return null;
  const user = await ctx.db.get("users", rental.userId);
  return {
    _id: rental._id,
    userName: user !== null ? `${user.firstName} ${user.lastName}` : "Nepoznat korisnik",
    reservedEnd: rental.reservedEnd,
    overdueSince: rental.overdueSince ?? null,
  };
}

/** W10 queue: available units due today or sooner, and units due within seven days. */
export const listQueue = query({
  args: { todayStartMs: v.number() },
  returns: v.object({
    overdue: v.array(inspectionQueueItemValidator),
    dueSoon: v.array(inspectionQueueItemValidator),
  }),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);

    const rows = await ctx.db
      .query("equipment")
      .withIndex("by_status_and_inspectionDueAt", (q) =>
        q
          .eq("status", "available")
          .lte("inspectionDueAt", addCalendarDays(args.todayStartMs, QUEUE_HORIZON_DAYS)),
      )
      .take(QUEUE_LIMIT);

    const { overdue, dueSoon } = classifyInspectionQueue(rows, args.todayStartMs);

    const toItem = async (row: (typeof rows)[number], state: InspectionState) => ({
      _id: row._id,
      name: row.name,
      type: row.type,
      inspectionPeriodDays: row.inspectionPeriodDays,
      lastInspectionAt: row.lastInspectionAt,
      inspectionDueAt: row.inspectionDueAt,
      inspectionState: state,
      activeRental: await resolveActiveRental(ctx, row._id),
    });

    return {
      overdue: await Promise.all(overdue.map(({ item, state }) => toItem(item, state))),
      dueSoon: await Promise.all(dueSoon.map(({ item, state }) => toItem(item, state))),
    };
  },
});

/** W10 preview: the unit's inspection state, current holder, and cancellable reservations. */
export const getPreview = query({
  args: { equipmentId: v.string(), todayStartMs: v.number() },
  returns: v.union(
    v.null(),
    v.object({
      equipment: v.object({
        _id: v.id("equipment"),
        name: v.string(),
        status: equipmentStatusValidator,
        inspectionPeriodDays: v.number(),
        lastInspectionAt: v.number(),
        inspectionDueAt: v.number(),
        inspectionState: inspectionStateValidator,
      }),
      activeRental: v.union(v.null(), activeRentalSummaryValidator),
      reservedToCancel: reservedToCancelValidator,
    }),
  ),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);

    const id = ctx.db.normalizeId("equipment", args.equipmentId);
    const equipment = id === null ? null : await ctx.db.get("equipment", id);
    if (equipment === null) return null;

    const [activeRental, reservedToCancel] = await Promise.all([
      resolveActiveRental(ctx, equipment._id),
      loadCancellationPreview(ctx, equipment._id),
    ]);

    return {
      equipment: {
        _id: equipment._id,
        name: equipment.name,
        status: equipment.status,
        inspectionPeriodDays: equipment.inspectionPeriodDays,
        lastInspectionAt: equipment.lastInspectionAt,
        inspectionDueAt: equipment.inspectionDueAt,
        inspectionState: getInspectionState(
          equipment.status,
          equipment.inspectionDueAt,
          args.todayStartMs,
        ),
      },
      activeRental,
      reservedToCancel,
    };
  },
});

/** W10: records a regular inspection and applies its outcome to the unit. */
export const record = mutation({
  args: {
    equipmentId: v.string(),
    outcome: inspectionOutcomeValidator,
    note: v.string(),
  },
  returns: v.object({
    inspectionId: v.id("inspections"),
    nextDueAt: v.number(),
    cancelledCount: v.number(),
  }),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const now = Date.now();

    const id = ctx.db.normalizeId("equipment", args.equipmentId);
    const equipment = id === null ? null : await ctx.db.get("equipment", id);
    if (equipment === null) {
      throw appError("NOT_FOUND", "Oprema nije pronađena.");
    }

    const activeRental = await ctx.db
      .query("rentals")
      .withIndex("by_equipment_and_state", (q) =>
        q.eq("equipmentId", equipment._id).eq("state", "active"),
      )
      .first();

    const decision = inspectionDecision({
      equipmentStatus: equipment.status,
      hasActiveRental: activeRental !== null,
      outcome: args.outcome,
      note: args.note,
    });
    if (!decision.ok) {
      throw appError("CONFLICT", decision.message, {
        reason: decision.reason,
        ...(decision.field !== undefined ? { field: decision.field } : {}),
      });
    }

    const nextDueAt = computeInspectionDueAt(now, equipment.inspectionPeriodDays);
    const inspectionId = await ctx.db.insert("inspections", {
      equipmentId: equipment._id,
      outcome: args.outcome,
      ...(decision.note !== undefined ? { note: decision.note } : {}),
      adminId: admin._id,
    });
    await ctx.db.patch("equipment", equipment._id, {
      lastInspectionAt: now,
      inspectionDueAt: nextDueAt,
    });

    let cancelledCount = 0;
    if (decision.targetStatus !== null) {
      const result = await changeEquipmentStatus(ctx, {
        equipment,
        toStatus: decision.targetStatus,
        reason: decision.note ?? args.note.trim(),
        adminId: admin._id,
        now,
        inspectionId,
      });
      cancelledCount = result.cancelledCount;
    }

    return { inspectionId, nextDueAt, cancelledCount };
  },
});
