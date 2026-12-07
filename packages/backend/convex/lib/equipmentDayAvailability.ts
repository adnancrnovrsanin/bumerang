import { v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import {
  buildDaySlots,
  isActiveRentalOverdue,
  isBelgradeDayStartInHorizon,
  type DaySlot,
} from "./availability";
import type { EquipmentType } from "./equipmentMeta";
import { addCalendarDays, isWorkingDay } from "./time";

const DETAIL_DAY_RENTALS_LIMIT = 50;

export const termValidationErrorValidator = v.object({
  field: v.union(v.literal("day"), v.literal("startHour"), v.literal("endHour")),
  message: v.string(),
});

export const daySlotValidator = v.object({
  startHour: v.number(),
  endHour: v.number(),
  label: v.string(),
  state: v.union(v.literal("free"), v.literal("busy"), v.literal("passed")),
});

export type EquipmentDayAvailabilityResult =
  | { status: "not_found" }
  | { status: "unavailable"; name: string; type: EquipmentType }
  | { status: "invalid_day" }
  | {
      status: "ok";
      equipment: Doc<"equipment">;
      photoUrl: string | null;
      dayStartMs: number;
      isWorkingDay: boolean;
      slots: DaySlot[];
      isOverdueWithOtherUser: boolean;
    };

/**
 * Loads equipment metadata, 12-hour Belgrade day slots, and privacy-safe overdue flag
 * without reading wall-clock time or returning any other user's identity fields.
 */
export async function loadEquipmentDayAvailability(
  ctx: QueryCtx,
  params: {
    equipmentId: string;
    viewerUserId: Id<"users">;
    dayStartMs: number;
    todayStartMs: number;
    currentHourStartMs: number;
  },
): Promise<EquipmentDayAvailabilityResult> {
  const id = ctx.db.normalizeId("equipment", params.equipmentId);
  if (id === null) {
    return { status: "not_found" };
  }

  const equipment = await ctx.db.get("equipment", id);
  if (equipment === null) {
    return { status: "not_found" };
  }

  if (equipment.status !== "available") {
    return {
      status: "unavailable",
      name: equipment.name,
      type: equipment.type,
    };
  }

  if (!isBelgradeDayStartInHorizon(params.dayStartMs, params.todayStartMs)) {
    return { status: "invalid_day" };
  }

  const workingDay = isWorkingDay(params.dayStartMs);

  const [photoUrl, activeRental, dayRentals] = await Promise.all([
    ctx.storage.getUrl(equipment.photoId),
    ctx.db
      .query("rentals")
      .withIndex("by_equipment_and_state", (q) =>
        q.eq("equipmentId", id).eq("state", "active"),
      )
      .first(),
    workingDay
      ? ctx.db
          .query("rentals")
          .withIndex("by_equipment_and_reservedStart", (q) =>
            q
              .eq("equipmentId", id)
              .gte("reservedStart", params.dayStartMs)
              .lt("reservedStart", addCalendarDays(params.dayStartMs, 1)),
          )
          .take(DETAIL_DAY_RENTALS_LIMIT)
      : Promise.resolve([] as Doc<"rentals">[]),
  ]);

  const daySchedule = buildDaySlots({
    dayStartMs: params.dayStartMs,
    currentHourStartMs: params.currentHourStartMs,
    rentals: dayRentals,
  });

  const isOverdueWithOtherUser =
    activeRental !== null &&
    activeRental.userId !== params.viewerUserId &&
    isActiveRentalOverdue(activeRental, params.currentHourStartMs);

  return {
    status: "ok",
    equipment,
    photoUrl,
    dayStartMs: params.dayStartMs,
    isWorkingDay: daySchedule.isWorkingDay,
    slots: daySchedule.slots,
    isOverdueWithOtherUser,
  };
}
