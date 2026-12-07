import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { type QueryCtx, query } from "./_generated/server";
import { requireUser } from "./lib/auth";
import {
  buildDaySlots,
  isActiveRentalOverdue,
  isBelgradeDayStartInHorizon,
  isEquipmentFreeForTerm,
  validateTermFilter,
} from "./lib/availability";
import type { EquipmentType } from "./lib/equipmentMeta";
import { addCalendarDays, isWorkingDay } from "./lib/time";
import { equipmentTypeValidator } from "./schema";

const CATALOG_EQUIPMENT_LIMIT = 200;
const CATALOG_ACTIVE_RENTALS_LIMIT = 500;
const CATALOG_DAY_RENTALS_LIMIT = 500;
const DETAIL_DAY_RENTALS_LIMIT = 50;

const termFilterValidator = v.object({
  dayStartMs: v.number(),
  startHour: v.number(),
  endHour: v.number(),
});

const termValidationErrorValidator = v.object({
  field: v.union(v.literal("day"), v.literal("startHour"), v.literal("endHour")),
  message: v.string(),
});

const daySlotValidator = v.object({
  startHour: v.number(),
  endHour: v.number(),
  label: v.string(),
  state: v.union(v.literal("free"), v.literal("busy"), v.literal("passed")),
});

const catalogListItemValidator = v.object({
  _id: v.id("equipment"),
  name: v.string(),
  type: equipmentTypeValidator,
  pricePerHour: v.number(),
  photoUrl: v.union(v.string(), v.null()),
  isOverdueWithOtherUser: v.boolean(),
});

async function queryAvailableEquipment(
  ctx: QueryCtx,
  trimmedSearch: string,
  type?: EquipmentType,
): Promise<Doc<"equipment">[]> {
  if (trimmedSearch.length > 0) {
    return await ctx.db
      .query("equipment")
      .withSearchIndex("search_name", (q) => {
        const searched = q.search("name", trimmedSearch).eq("status", "available");
        return type !== undefined ? searched.eq("type", type) : searched;
      })
      .take(CATALOG_EQUIPMENT_LIMIT);
  }

  if (type !== undefined) {
    return await ctx.db
      .query("equipment")
      .withIndex("by_type_and_status", (q) => q.eq("type", type).eq("status", "available"))
      .take(CATALOG_EQUIPMENT_LIMIT);
  }

  return await ctx.db
    .query("equipment")
    .withIndex("by_status", (q) => q.eq("status", "available"))
    .take(CATALOG_EQUIPMENT_LIMIT);
}

/**
 * User-only catalog list query supporting search, equipment type, and Belgrade term filtering.
 * Never returns non-available items or other users' identity fields.
 */
export const list = query({
  args: {
    search: v.optional(v.string()),
    type: v.optional(equipmentTypeValidator),
    term: v.optional(termFilterValidator),
    todayStartMs: v.number(),
    currentHourStartMs: v.number(),
  },
  returns: v.union(
    v.object({
      status: v.literal("ok"),
      items: v.array(catalogListItemValidator),
    }),
    v.object({
      status: v.literal("invalid_term"),
      errors: v.array(termValidationErrorValidator),
    }),
  ),
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);

    if (args.term !== undefined) {
      const errors = validateTermFilter(args.term, args.todayStartMs, args.currentHourStartMs);
      if (errors.length > 0) {
        return { status: "invalid_term" as const, errors };
      }
    }

    const trimmedSearch = args.search?.trim() ?? "";
    const termDayStartMs = args.term?.dayStartMs;

    const [equipmentRows, activeRentals, dayRentals] = await Promise.all([
      queryAvailableEquipment(ctx, trimmedSearch, args.type),
      ctx.db
        .query("rentals")
        .withIndex("by_state_and_reservedEnd", (q) => q.eq("state", "active"))
        .take(CATALOG_ACTIVE_RENTALS_LIMIT),
      termDayStartMs !== undefined
        ? ctx.db
            .query("rentals")
            .withIndex("by_reservedStart", (q) =>
              q
                .gte("reservedStart", termDayStartMs)
                .lt("reservedStart", addCalendarDays(termDayStartMs, 1)),
            )
            .take(CATALOG_DAY_RENTALS_LIMIT)
        : Promise.resolve([] as Doc<"rentals">[]),
    ]);

    const overdueEquipmentIds = new Set<Id<"equipment">>();
    for (const rental of activeRentals) {
      if (
        rental.userId !== user._id &&
        isActiveRentalOverdue(rental, args.currentHourStartMs)
      ) {
        overdueEquipmentIds.add(rental.equipmentId);
      }
    }

    let matchingEquipment = equipmentRows;
    if (args.term !== undefined) {
      const rentalsByEquipment = new Map<Id<"equipment">, Doc<"rentals">[]>();
      for (const rental of dayRentals) {
        const existing = rentalsByEquipment.get(rental.equipmentId);
        if (existing !== undefined) {
          existing.push(rental);
        } else {
          rentalsByEquipment.set(rental.equipmentId, [rental]);
        }
      }
      const term = args.term;
      matchingEquipment = equipmentRows.filter((item) =>
        isEquipmentFreeForTerm(rentalsByEquipment.get(item._id) ?? [], term),
      );
    }

    const orderedEquipment =
      trimmedSearch === ""
        ? [...matchingEquipment].sort((a, b) => a.name.localeCompare(b.name, "sr-Latn-RS"))
        : matchingEquipment;

    const photoUrls = await Promise.all(
      orderedEquipment.map((item) => ctx.storage.getUrl(item.photoId)),
    );

    return {
      status: "ok" as const,
      items: orderedEquipment.map((item, index) => ({
        _id: item._id,
        name: item.name,
        type: item.type,
        pricePerHour: item.pricePerHour,
        photoUrl: photoUrls[index] ?? null,
        isOverdueWithOtherUser: overdueEquipmentIds.has(item._id),
      })),
    };
  },
});

/**
 * User-only equipment detail query with 12-hour Belgrade day slots and privacy-safe overdue flag.
 */
export const getDetail = query({
  args: {
    equipmentId: v.string(),
    dayStartMs: v.number(),
    todayStartMs: v.number(),
    currentHourStartMs: v.number(),
  },
  returns: v.union(
    v.object({ status: v.literal("not_found") }),
    v.object({
      status: v.literal("unavailable"),
      name: v.string(),
      type: equipmentTypeValidator,
    }),
    v.object({ status: v.literal("invalid_day") }),
    v.object({
      status: v.literal("ok"),
      equipment: v.object({
        _id: v.id("equipment"),
        name: v.string(),
        type: equipmentTypeValidator,
        description: v.string(),
        pricePerHour: v.number(),
        photoUrl: v.union(v.string(), v.null()),
      }),
      dayStartMs: v.number(),
      isWorkingDay: v.boolean(),
      slots: v.array(daySlotValidator),
      isOverdueWithOtherUser: v.boolean(),
    }),
  ),
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);

    const id = ctx.db.normalizeId("equipment", args.equipmentId);
    if (id === null) {
      return { status: "not_found" as const };
    }

    const eq = await ctx.db.get("equipment", id);
    if (eq === null) {
      return { status: "not_found" as const };
    }

    if (eq.status !== "available") {
      return { status: "unavailable" as const, name: eq.name, type: eq.type };
    }

    if (!isBelgradeDayStartInHorizon(args.dayStartMs, args.todayStartMs)) {
      return { status: "invalid_day" as const };
    }

    const workingDay = isWorkingDay(args.dayStartMs);

    const [photoUrl, activeRental, dayRentals] = await Promise.all([
      ctx.storage.getUrl(eq.photoId),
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
                .gte("reservedStart", args.dayStartMs)
                .lt("reservedStart", addCalendarDays(args.dayStartMs, 1)),
            )
            .take(DETAIL_DAY_RENTALS_LIMIT)
        : Promise.resolve([] as Doc<"rentals">[]),
    ]);

    const daySchedule = buildDaySlots({
      dayStartMs: args.dayStartMs,
      currentHourStartMs: args.currentHourStartMs,
      rentals: dayRentals,
    });

    const isOverdueWithOtherUser =
      activeRental !== null &&
      activeRental.userId !== user._id &&
      isActiveRentalOverdue(activeRental, args.currentHourStartMs);

    return {
      status: "ok" as const,
      equipment: {
        _id: eq._id,
        name: eq.name,
        type: eq.type,
        description: eq.description,
        pricePerHour: eq.pricePerHour,
        photoUrl,
      },
      dayStartMs: args.dayStartMs,
      isWorkingDay: daySchedule.isWorkingDay,
      slots: daySchedule.slots,
      isOverdueWithOtherUser,
    };
  },
});
