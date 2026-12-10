import { type Infer, v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { EquipmentStatus } from "./equipmentMeta";
import { notify } from "./notify";
import { computeInspectionDueAt } from "./time";

const WITHDRAW_CANCEL_LIMIT = 300;
const PREVIEW_ITEMS = 5;

/**
 * The reserved rentals a status change or a close would cancel: total count
 * plus the first five by start time, resolved to user names.
 */
export const reservedToCancelValidator = v.object({
  total: v.number(),
  items: v.array(
    v.object({
      _id: v.id("rentals"),
      userName: v.string(),
      reservedStart: v.number(),
      reservedEnd: v.number(),
    }),
  ),
});

export type ReservedToCancel = Infer<typeof reservedToCancelValidator>;

/** W9/W10/W14/W15 shared preview of the Rezervisano rows a status change cancels. */
export async function loadCancellationPreview(
  ctx: QueryCtx,
  equipmentId: Id<"equipment">,
): Promise<ReservedToCancel> {
  const reserved = await ctx.db
    .query("rentals")
    .withIndex("by_equipment_and_state", (q) =>
      q.eq("equipmentId", equipmentId).eq("state", "reserved"),
    )
    .take(WITHDRAW_CANCEL_LIMIT);

  const first = [...reserved].sort((a, b) => a.reservedStart - b.reservedStart).slice(0, PREVIEW_ITEMS);
  const users = await Promise.all(first.map((row) => ctx.db.get("users", row.userId)));

  return {
    total: reserved.length,
    items: first.map((row, index) => {
      const user = users[index];
      return {
        _id: row._id,
        userName: user !== null ? `${user.firstName} ${user.lastName}` : "Nepoznat korisnik",
        reservedStart: row.reservedStart,
        reservedEnd: row.reservedEnd,
      };
    }),
  };
}

/**
 * Changes the status of a unit and keeps its history. S7 W9 reuses it unchanged.
 *
 * Withdrawing a Dostupna unit (to Na održavanju or Isključena) cancels every
 * Rezervisano reservation of the unit and notifies each user. Returning a unit
 * to Dostupna records an `ok` inspection unless the caller already recorded
 * one and passes its `inspectionId`. The caller re-evaluates the unit
 * (`reevaluateEquipment`) after it has written the rest of its own changes.
 */
export async function changeEquipmentStatus(
  ctx: MutationCtx,
  args: {
    equipment: Doc<"equipment">;
    toStatus: EquipmentStatus;
    reason: string;
    adminId: Id<"users">;
    now: number;
    rentalId?: Id<"rentals">;
    inspectionId?: Id<"inspections">;
    problemReportId?: Id<"problemReports">;
  },
): Promise<{ changed: boolean; cancelledCount: number }> {
  const { equipment, toStatus, reason, adminId, now, rentalId, problemReportId } = args;
  const fromStatus = equipment.status;
  if (fromStatus === toStatus) {
    return { changed: false, cancelledCount: 0 };
  }

  await ctx.db.patch("equipment", equipment._id, { status: toStatus });

  let cancelledCount = 0;
  let inspectionId = args.inspectionId;
  if (fromStatus === "available" && (toStatus === "maintenance" || toStatus === "excluded")) {
    const reserved = await ctx.db
      .query("rentals")
      .withIndex("by_equipment_and_state", (q) =>
        q.eq("equipmentId", equipment._id).eq("state", "reserved"),
      )
      .take(WITHDRAW_CANCEL_LIMIT);
    for (const row of reserved) {
      await ctx.db.patch("rentals", row._id, {
        state: "cancelled",
        cancelReason: "equipment_withdrawn",
      });
      await notify(ctx, {
        userId: row.userId,
        type: "reservation_cancelled",
        rentalId: row._id,
        params: {
          equipmentName: equipment.name,
          reservedStart: row.reservedStart,
          reservedEnd: row.reservedEnd,
          nowMs: now,
          cancelReason: "equipment_withdrawn",
          withdrawnTo: toStatus,
        },
      });
    }
    cancelledCount = reserved.length;
  } else if (toStatus === "available") {
    if (inspectionId === undefined) {
      inspectionId = await ctx.db.insert("inspections", {
        equipmentId: equipment._id,
        outcome: "ok",
        note: reason,
        adminId,
      });
    }
    await ctx.db.patch("equipment", equipment._id, {
      lastInspectionAt: now,
      inspectionDueAt: computeInspectionDueAt(now, equipment.inspectionPeriodDays),
    });
  }

  await ctx.db.insert("equipmentStatusChanges", {
    equipmentId: equipment._id,
    fromStatus,
    toStatus,
    reason,
    adminId,
    ...(rentalId !== undefined ? { rentalId } : {}),
    ...(inspectionId !== undefined ? { inspectionId } : {}),
    ...(problemReportId !== undefined ? { problemReportId } : {}),
  });

  return { changed: true, cancelledCount };
}
