import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import type { EquipmentStatus } from "./equipmentMeta";
import { notify } from "./notify";
import { computeInspectionDueAt } from "./time";

const WITHDRAW_CANCEL_LIMIT = 300;

/**
 * Changes the status of a unit and keeps its history. S7 W9 reuses it unchanged.
 *
 * Withdrawing a Dostupna unit (to Na održavanju or Isključena) cancels every
 * Rezervisano reservation of the unit and notifies each user. Returning a unit
 * to Dostupna records an `ok` inspection. The caller re-evaluates the unit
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
  },
): Promise<{ changed: boolean; cancelledCount: number }> {
  const { equipment, toStatus, reason, adminId, now, rentalId } = args;
  const fromStatus = equipment.status;
  if (fromStatus === toStatus) {
    return { changed: false, cancelledCount: 0 };
  }

  await ctx.db.patch("equipment", equipment._id, { status: toStatus });
  await ctx.db.insert("equipmentStatusChanges", {
    equipmentId: equipment._id,
    fromStatus,
    toStatus,
    reason,
    adminId,
    ...(rentalId !== undefined ? { rentalId } : {}),
  });

  let cancelledCount = 0;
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
    await ctx.db.insert("inspections", {
      equipmentId: equipment._id,
      outcome: "ok",
      note: reason,
      adminId,
    });
    await ctx.db.patch("equipment", equipment._id, {
      lastInspectionAt: now,
      inspectionDueAt: computeInspectionDueAt(now, equipment.inspectionPeriodDays),
    });
  }

  return { changed: true, cancelledCount };
}
