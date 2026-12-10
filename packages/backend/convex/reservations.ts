import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { type QueryCtx, mutation, query } from "./_generated/server";
import { requireUser } from "./lib/auth";
import { isActiveRentalOverdue, validateTermFilter } from "./lib/availability";
import { allocateRentalReference } from "./lib/counters";
import {
  daySlotValidator,
  loadEquipmentDayAvailability,
  termValidationErrorValidator,
} from "./lib/equipmentDayAvailability";
import { overlapsRental } from "./lib/occupancy";
import { calculateAmount } from "./lib/pricing";
import {
  MAX_UPCOMING_RESERVATIONS,
  belgradeDurationHours,
  computeSwapEstimate,
  evaluateBookingEligibility,
  findOverlappingConflict,
  isCandidateFreeNow,
  isUpcomingReservation,
  type BookingEligibilityBlock,
} from "./lib/reservationRules";
import {
  addCalendarDays,
  belgradeDateOf,
  belgradeDayStart,
  belgradeHourStart,
  belgradeParts,
  pickupWindowStart,
  slotToMs,
} from "./lib/time";
import {
  cancelReasonValidator,
  equipmentTypeValidator,
  paymentMethodValidator,
  paymentStatusValidator,
} from "./schema";
import { reevaluateEquipment } from "./timeEngine";

const USER_ACTIVE_RENTALS_LIMIT = 50;
const USER_UNPAID_RENTALS_LIMIT = 100;
const USER_RESERVED_RENTALS_LIMIT = 50;
const EQUIPMENT_ACTIVE_RENTALS_LIMIT = 10;
const EQUIPMENT_DAY_RENTALS_LIMIT = 100;
const SWAP_TYPE_EQUIPMENT_LIMIT = 200;

const DEFAULT_PICKUP_POINT_NAME = "Mesto za preuzimanje i vraćanje";

const bookingEligibilityReasonValidator = v.union(
  v.literal("user_overdue"),
  v.literal("user_unpaid_blocked"),
  v.literal("limit_reached"),
);

const upcomingReservationItemFields = {
  rentalId: v.id("rentals"),
  equipmentId: v.id("equipment"),
  equipmentName: v.string(),
  equipmentType: equipmentTypeValidator,
  equipmentPhotoUrl: v.union(v.string(), v.null()),
  pricePerHour: v.number(),
  reservedStart: v.number(),
  reservedEnd: v.number(),
  durationHours: v.number(),
  estimatedAmount: v.number(),
  pickupWindowStartMs: v.number(),
  isPickupWindowOpen: v.boolean(),
  isPredecessorLate: v.boolean(),
};

const upcomingReservationItemValidator = v.object(upcomingReservationItemFields);

const upcomingReservationDetailValidator = v.object({
  ...upcomingReservationItemFields,
  referenceNumber: v.string(),
  pickupPointName: v.string(),
});

async function loadUserEligibilityBlock(
  ctx: QueryCtx,
  userId: Id<"users">,
  todayStartMs: number,
  referenceMs: number,
): Promise<BookingEligibilityBlock | null> {
  const [activeRentals, unpaidRentals, reservedRentals] = await Promise.all([
    ctx.db
      .query("rentals")
      .withIndex("by_user_and_state_and_reservedStart", (q) =>
        q.eq("userId", userId).eq("state", "active"),
      )
      .take(USER_ACTIVE_RENTALS_LIMIT),
    ctx.db
      .query("rentals")
      .withIndex("by_user_and_paymentStatus_and_actualEnd", (q) =>
        q.eq("userId", userId).eq("paymentStatus", "unpaid").gte("actualEnd", 0),
      )
      .take(USER_UNPAID_RENTALS_LIMIT),
    ctx.db
      .query("rentals")
      .withIndex("by_user_and_state_and_reservedStart", (q) =>
        q.eq("userId", userId).eq("state", "reserved"),
      )
      .order("desc")
      .take(USER_RESERVED_RENTALS_LIMIT),
  ]);

  let oldestOverdue: Doc<"rentals"> | null = null;
  let oldestOverdueAt = Infinity;
  for (const rental of activeRentals) {
    if (!isActiveRentalOverdue(rental, referenceMs)) {
      continue;
    }
    const overdueAt =
      rental.overdueSince !== undefined ? rental.overdueSince : rental.reservedEnd;
    if (oldestOverdue === null || overdueAt < oldestOverdueAt) {
      oldestOverdue = rental;
      oldestOverdueAt = overdueAt;
    }
  }

  let overdueWithEquipment: Array<{
    state: Doc<"rentals">["state"];
    reservedEnd: number;
    overdueSince?: number;
    equipmentName: string;
  }> = [];

  if (oldestOverdue !== null) {
    const equipment = await ctx.db.get("equipment", oldestOverdue.equipmentId);
    overdueWithEquipment = [
      {
        state: oldestOverdue.state,
        reservedEnd: oldestOverdue.reservedEnd,
        overdueSince: oldestOverdue.overdueSince,
        equipmentName: equipment?.name ?? "Oprema",
      },
    ];
  }

  return evaluateBookingEligibility({
    activeRentals: overdueWithEquipment,
    unpaidRentals,
    reservedRentals,
    todayStartMs,
    referenceMs,
  });
}

async function hasOtherUserOverdueActiveRental(
  ctx: QueryCtx,
  equipmentId: Id<"equipment">,
  viewerUserId: Id<"users">,
  referenceMs: number,
): Promise<boolean> {
  const activeRentals = await ctx.db
    .query("rentals")
    .withIndex("by_equipment_and_state", (q) =>
      q.eq("equipmentId", equipmentId).eq("state", "active"),
    )
    .take(EQUIPMENT_ACTIVE_RENTALS_LIMIT);

  return activeRentals.some(
    (rental) =>
      rental.userId !== viewerUserId && isActiveRentalOverdue(rental, referenceMs),
  );
}

function buildUpcomingReservationItem(params: {
  rental: Doc<"rentals">;
  equipment: Doc<"equipment"> | null;
  equipmentPhotoUrl: string | null;
  isPredecessorLate: boolean;
  hourStartMs: number;
}) {
  const { rental, equipment, equipmentPhotoUrl, isPredecessorLate, hourStartMs } = params;
  const durationHours = belgradeDurationHours(rental.reservedStart, rental.reservedEnd);
  const estimatedAmount = calculateAmount(rental.pricePerHour, durationHours * 60);
  const pickupWindowStartMs = pickupWindowStart(rental.reservedStart);
  const isPickupWindowOpen =
    hourStartMs >= pickupWindowStartMs && hourStartMs < rental.reservedEnd;

  return {
    rentalId: rental._id,
    equipmentId: rental.equipmentId,
    equipmentName: equipment?.name ?? "Nepoznata oprema",
    equipmentType: equipment?.type ?? ("other" as const),
    equipmentPhotoUrl,
    pricePerHour: rental.pricePerHour,
    reservedStart: rental.reservedStart,
    reservedEnd: rental.reservedEnd,
    durationHours,
    estimatedAmount,
    pickupWindowStartMs,
    isPickupWindowOpen,
    isPredecessorLate,
  };
}

async function isSwapCandidateAvailable(
  ctx: QueryCtx,
  params: {
    candidateId: Id<"equipment">;
    reservedStart: number;
    reservedEnd: number;
    isPickupWindowOpen: boolean;
    referenceMs: number;
  },
): Promise<boolean> {
  const resDayStartMs = belgradeDayStart(params.reservedStart);
  const resDayEndMs = addCalendarDays(resDayStartMs, 1);
  const refDayStartMs = belgradeDayStart(params.referenceMs);
  const needsRefDayRead =
    params.isPickupWindowOpen && refDayStartMs !== resDayStartMs;

  const [activeRentals, resDayRentals, refDayRentals] = await Promise.all([
    ctx.db
      .query("rentals")
      .withIndex("by_equipment_and_state", (q) =>
        q.eq("equipmentId", params.candidateId).eq("state", "active"),
      )
      .take(EQUIPMENT_ACTIVE_RENTALS_LIMIT),
    ctx.db
      .query("rentals")
      .withIndex("by_equipment_and_reservedStart", (q) =>
        q
          .eq("equipmentId", params.candidateId)
          .gte("reservedStart", resDayStartMs)
          .lt("reservedStart", resDayEndMs),
      )
      .take(EQUIPMENT_DAY_RENTALS_LIMIT),
    needsRefDayRead
      ? ctx.db
          .query("rentals")
          .withIndex("by_equipment_and_reservedStart", (q) =>
            q
              .eq("equipmentId", params.candidateId)
              .gte("reservedStart", refDayStartMs)
              .lt("reservedStart", addCalendarDays(refDayStartMs, 1)),
          )
          .take(EQUIPMENT_DAY_RENTALS_LIMIT)
      : Promise.resolve([] as Doc<"rentals">[]),
  ]);

  if (
    activeRentals.some(
      (r) =>
        isActiveRentalOverdue(r, params.referenceMs) ||
        overlapsRental(r, params.reservedStart, params.reservedEnd),
    )
  ) {
    return false;
  }

  if (
    resDayRentals.some((r) =>
      overlapsRental(r, params.reservedStart, params.reservedEnd),
    )
  ) {
    return false;
  }

  if (params.isPickupWindowOpen) {
    const nowRentals = needsRefDayRead
      ? [...activeRentals, ...refDayRentals]
      : [...activeRentals, ...resDayRentals];
    if (!isCandidateFreeNow(nowRentals, params.referenceMs)) {
      return false;
    }
  }

  return true;
}

/**
 * Loads equipment availability for a Belgrade calendar day together with the signed-in user's
 * booking eligibility block for M8.
 */
export const getBookingContext = query({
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
        pricePerHour: v.number(),
        photoUrl: v.union(v.string(), v.null()),
      }),
      dayStartMs: v.number(),
      isWorkingDay: v.boolean(),
      slots: v.array(daySlotValidator),
      isOverdueWithOtherUser: v.boolean(),
      eligibilityBlock: v.union(
        v.null(),
        v.object({
          reason: bookingEligibilityReasonValidator,
          message: v.string(),
        }),
      ),
    }),
  ),
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);

    const availability = await loadEquipmentDayAvailability(ctx, {
      equipmentId: args.equipmentId,
      viewerUserId: user._id,
      dayStartMs: args.dayStartMs,
      todayStartMs: args.todayStartMs,
      currentHourStartMs: args.currentHourStartMs,
    });
    if (availability.status !== "ok") {
      return availability;
    }

    const hourStartMs = belgradeHourStart(args.currentHourStartMs);
    const eligibilityBlock = await loadUserEligibilityBlock(
      ctx,
      user._id,
      args.todayStartMs,
      hourStartMs,
    );

    return {
      status: "ok" as const,
      equipment: {
        _id: availability.equipment._id,
        name: availability.equipment.name,
        type: availability.equipment.type,
        pricePerHour: availability.equipment.pricePerHour,
        photoUrl: availability.photoUrl,
      },
      dayStartMs: availability.dayStartMs,
      isWorkingDay: availability.isWorkingDay,
      slots: availability.slots,
      isOverdueWithOtherUser: availability.isOverdueWithOtherUser,
      eligibilityBlock,
    };
  },
});

/**
 * Atomically validates equipment availability, term bounds, user booking eligibility, and OCC
 * slot conflicts, then creates a reserved rental with locked price and Model 97 reference number.
 */
export const create = mutation({
  args: {
    equipmentId: v.string(),
    dayStartMs: v.number(),
    startHour: v.number(),
    endHour: v.number(),
  },
  returns: v.union(
    v.object({
      status: v.literal("ok"),
      rentalId: v.id("rentals"),
      referenceNumber: v.string(),
    }),
    v.object({
      status: v.literal("error"),
      reason: v.union(
        v.literal("equipment_unavailable"),
        v.literal("invalid_term"),
        v.literal("user_overdue"),
        v.literal("user_unpaid_blocked"),
        v.literal("limit_reached"),
        v.literal("slot_conflict"),
      ),
      message: v.string(),
      conflictRange: v.optional(v.string()),
      fieldErrors: v.optional(v.array(termValidationErrorValidator)),
    }),
  ),
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const now = Date.now();
    const todayStartMs = belgradeDayStart(now);
    const currentHourStartMs = belgradeHourStart(now);

    const equipmentId = ctx.db.normalizeId("equipment", args.equipmentId);
    const equipment =
      equipmentId === null ? null : await ctx.db.get("equipment", equipmentId);
    if (equipment === null || equipment.status !== "available") {
      return {
        status: "error" as const,
        reason: "equipment_unavailable" as const,
        message: "Oprema je u međuvremenu povučena iz upotrebe.",
      };
    }

    const fieldErrors = validateTermFilter(
      {
        dayStartMs: args.dayStartMs,
        startHour: args.startHour,
        endHour: args.endHour,
      },
      todayStartMs,
      currentHourStartMs,
    );
    if (fieldErrors.length > 0) {
      return {
        status: "error" as const,
        reason: "invalid_term" as const,
        message: fieldErrors[0].message,
        fieldErrors,
      };
    }

    const eligibilityBlock = await loadUserEligibilityBlock(
      ctx,
      user._id,
      todayStartMs,
      now,
    );
    if (eligibilityBlock !== null) {
      return {
        status: "error" as const,
        reason: eligibilityBlock.reason,
        message: eligibilityBlock.message,
      };
    }

    const date = belgradeDateOf(args.dayStartMs);
    const reservedStart = slotToMs(date, args.startHour, 0);
    const reservedEnd = slotToMs(date, args.endHour, 0);
    const dayEndMs = addCalendarDays(args.dayStartMs, 1);

    const dayRentals = await ctx.db
      .query("rentals")
      .withIndex("by_equipment_and_reservedStart", (q) =>
        q
          .eq("equipmentId", equipment._id)
          .gte("reservedStart", args.dayStartMs)
          .lt("reservedStart", dayEndMs),
      )
      .take(EQUIPMENT_DAY_RENTALS_LIMIT);

    const conflict = findOverlappingConflict({
      rentals: dayRentals,
      startMs: reservedStart,
      endMs: reservedEnd,
      viewerUserId: user._id,
    });
    if (conflict !== null) {
      return {
        status: "error" as const,
        reason: "slot_conflict" as const,
        message: conflict.message,
        conflictRange: conflict.conflictRange,
      };
    }

    const { number, referenceNumber } = await allocateRentalReference(
      ctx,
      belgradeParts(now).year,
    );
    const rentalId = await ctx.db.insert("rentals", {
      userId: user._id,
      equipmentId: equipment._id,
      state: "reserved",
      reservedStart,
      reservedEnd,
      pricePerHour: equipment.pricePerHour,
      referenceNumber,
      number,
    });
    await reevaluateEquipment(ctx, equipment._id, now);

    return {
      status: "ok" as const,
      rentalId,
      referenceNumber,
    };
  },
});

/**
 * Lists the signed-in user's upcoming reservations in chronological order without exposing any
 * other user's identity when a predecessor is overdue.
 */
export const listUpcoming = query({
  args: {
    todayStartMs: v.number(),
    currentHourStartMs: v.number(),
  },
  returns: v.object({
    items: v.array(upcomingReservationItemValidator),
    upcomingCount: v.number(),
    maxUpcoming: v.number(),
  }),
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const hourStartMs = belgradeHourStart(args.currentHourStartMs);

    const reservedRentals = await ctx.db
      .query("rentals")
      .withIndex("by_user_and_state_and_reservedStart", (q) =>
        q.eq("userId", user._id).eq("state", "reserved"),
      )
      .order("desc")
      .take(USER_RESERVED_RENTALS_LIMIT);

    const upcoming = reservedRentals
      .filter((rental) => isUpcomingReservation(rental, hourStartMs))
      .sort(
        (a, b) =>
          a.reservedStart - b.reservedStart ||
          a.reservedEnd - b.reservedEnd ||
          a._creationTime - b._creationTime,
      );

    const uniqueEquipmentIds = [...new Set(upcoming.map((r) => r.equipmentId))];
    const [equipmentDocs, predecessorLateFlags] = await Promise.all([
      Promise.all(uniqueEquipmentIds.map((id) => ctx.db.get("equipment", id))),
      Promise.all(
        uniqueEquipmentIds.map((id) =>
          hasOtherUserOverdueActiveRental(ctx, id, user._id, hourStartMs),
        ),
      ),
    ]);
    const photoUrls = await Promise.all(
      equipmentDocs.map((eq) =>
        eq !== null ? ctx.storage.getUrl(eq.photoId) : Promise.resolve(null),
      ),
    );

    const equipmentById = new Map<Id<"equipment">, Doc<"equipment"> | null>();
    const photoUrlById = new Map<Id<"equipment">, string | null>();
    const predecessorLateById = new Map<Id<"equipment">, boolean>();
    for (let i = 0; i < uniqueEquipmentIds.length; i++) {
      const equipmentId = uniqueEquipmentIds[i];
      equipmentById.set(equipmentId, equipmentDocs[i]);
      photoUrlById.set(equipmentId, photoUrls[i]);
      predecessorLateById.set(equipmentId, predecessorLateFlags[i]);
    }

    const items = upcoming.map((rental) =>
      buildUpcomingReservationItem({
        rental,
        equipment: equipmentById.get(rental.equipmentId) ?? null,
        equipmentPhotoUrl: photoUrlById.get(rental.equipmentId) ?? null,
        isPredecessorLate: predecessorLateById.get(rental.equipmentId) ?? false,
        hourStartMs,
      }),
    );

    return {
      items,
      upcomingCount: items.length,
      maxUpcoming: MAX_UPCOMING_RESERVATIONS,
    };
  },
});

/**
 * Loads one upcoming reservation owned by the signed-in user; non-existent or other users'
 * rentals always return `{ status: "not_found" }`.
 */
export const getDetail = query({
  args: {
    rentalId: v.string(),
    todayStartMs: v.number(),
    currentHourStartMs: v.number(),
  },
  returns: v.union(
    v.object({ status: v.literal("not_found") }),
    v.object({
      status: v.literal("not_upcoming"),
      effectiveState: v.union(
        v.literal("active"),
        v.literal("completed"),
        v.literal("closed"),
        v.literal("cancelled"),
        v.literal("expired"),
      ),
    }),
    v.object({
      status: v.literal("ok"),
      reservation: upcomingReservationDetailValidator,
    }),
  ),
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const hourStartMs = belgradeHourStart(args.currentHourStartMs);

    const rentalId = ctx.db.normalizeId("rentals", args.rentalId);
    if (rentalId === null) {
      return { status: "not_found" as const };
    }

    const rental = await ctx.db.get("rentals", rentalId);
    if (rental === null || rental.userId !== user._id) {
      return { status: "not_found" as const };
    }

    if (rental.state !== "reserved") {
      return {
        status: "not_upcoming" as const,
        effectiveState: rental.state,
      };
    }

    if (!isUpcomingReservation(rental, hourStartMs)) {
      return {
        status: "not_upcoming" as const,
        effectiveState: "expired" as const,
      };
    }

    const [equipment, pickupPoint, isPredecessorLate] = await Promise.all([
      ctx.db.get("equipment", rental.equipmentId),
      ctx.db.query("pickupPoints").first(),
      hasOtherUserOverdueActiveRental(ctx, rental.equipmentId, user._id, hourStartMs),
    ]);

    const equipmentPhotoUrl =
      equipment !== null ? await ctx.storage.getUrl(equipment.photoId) : null;

    const item = buildUpcomingReservationItem({
      rental,
      equipment,
      equipmentPhotoUrl,
      isPredecessorLate,
      hourStartMs,
    });

    return {
      status: "ok" as const,
      reservation: {
        ...item,
        referenceNumber: rental.referenceNumber,
        pickupPointName: pickupPoint?.name ?? DEFAULT_PICKUP_POINT_NAME,
      },
    };
  },
});

/**
 * Cancels an upcoming reservation owned by the signed-in user, recording `cancelReason: "user"`
 * and immediately freeing the booked slot.
 */
export const cancel = mutation({
  args: { rentalId: v.string() },
  returns: v.union(
    v.object({ status: v.literal("ok") }),
    v.object({
      status: v.literal("error"),
      reason: v.union(v.literal("not_found"), v.literal("not_upcoming")),
      message: v.string(),
    }),
  ),
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const now = Date.now();

    const rentalId = ctx.db.normalizeId("rentals", args.rentalId);
    const rental = rentalId === null ? null : await ctx.db.get("rentals", rentalId);
    if (rental === null || rental.userId !== user._id) {
      return {
        status: "error" as const,
        reason: "not_found" as const,
        message: "Rezervacija nije pronađena.",
      };
    }

    if (!isUpcomingReservation(rental, now)) {
      return {
        status: "error" as const,
        reason: "not_upcoming" as const,
        message: "Ovu rezervaciju više nije moguće otkazati.",
      };
    }

    await ctx.db.patch("rentals", rental._id, {
      state: "cancelled",
      cancelReason: "user",
    });
    await reevaluateEquipment(ctx, rental.equipmentId, now);

    return { status: "ok" as const };
  },
});

/**
 * Lists same-type available replacement units for an upcoming reservation whose current unit is
 * overdue with another user, sorted alphabetically in `sr-Latn-RS`.
 */
export const listSwapCandidates = query({
  args: {
    rentalId: v.string(),
    todayStartMs: v.number(),
    currentHourStartMs: v.number(),
  },
  returns: v.union(
    v.object({ status: v.literal("not_found") }),
    v.object({ status: v.literal("not_upcoming") }),
    v.object({ status: v.literal("not_overdue") }),
    v.object({
      status: v.literal("ok"),
      reservation: v.object({
        rentalId: v.id("rentals"),
        equipmentId: v.id("equipment"),
        equipmentName: v.string(),
        equipmentType: equipmentTypeValidator,
        pricePerHour: v.number(),
        reservedStart: v.number(),
        reservedEnd: v.number(),
        durationHours: v.number(),
        estimatedAmount: v.number(),
        isPickupWindowOpen: v.boolean(),
      }),
      candidates: v.array(
        v.object({
          equipmentId: v.id("equipment"),
          name: v.string(),
          type: equipmentTypeValidator,
          photoUrl: v.union(v.string(), v.null()),
          pricePerHour: v.number(),
          newEstimatedAmount: v.number(),
          priceDelta: v.number(),
        }),
      ),
    }),
  ),
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const hourStartMs = belgradeHourStart(args.currentHourStartMs);

    const rentalId = ctx.db.normalizeId("rentals", args.rentalId);
    if (rentalId === null) {
      return { status: "not_found" as const };
    }

    const rental = await ctx.db.get("rentals", rentalId);
    if (rental === null || rental.userId !== user._id) {
      return { status: "not_found" as const };
    }

    if (!isUpcomingReservation(rental, hourStartMs)) {
      return { status: "not_upcoming" as const };
    }

    const [equipment, isPredecessorLate] = await Promise.all([
      ctx.db.get("equipment", rental.equipmentId),
      hasOtherUserOverdueActiveRental(ctx, rental.equipmentId, user._id, hourStartMs),
    ]);
    if (equipment === null) {
      return { status: "not_found" as const };
    }
    if (!isPredecessorLate) {
      return { status: "not_overdue" as const };
    }

    const durationHours = belgradeDurationHours(rental.reservedStart, rental.reservedEnd);
    const estimatedAmount = calculateAmount(rental.pricePerHour, durationHours * 60);
    const pickupWindowStartMs = pickupWindowStart(rental.reservedStart);
    const isPickupWindowOpen =
      hourStartMs >= pickupWindowStartMs && hourStartMs < rental.reservedEnd;

    const sameTypeAvailable = await ctx.db
      .query("equipment")
      .withIndex("by_type_and_status", (q) =>
        q.eq("type", equipment.type).eq("status", "available"),
      )
      .take(SWAP_TYPE_EQUIPMENT_LIMIT);

    const candidatePool = sameTypeAvailable.filter(
      (item) => item._id !== rental.equipmentId,
    );
    const availabilityFlags = await Promise.all(
      candidatePool.map((candidate) =>
        isSwapCandidateAvailable(ctx, {
          candidateId: candidate._id,
          reservedStart: rental.reservedStart,
          reservedEnd: rental.reservedEnd,
          isPickupWindowOpen,
          referenceMs: hourStartMs,
        }),
      ),
    );

    const eligible = candidatePool
      .filter((_, index) => availabilityFlags[index])
      .sort((a, b) => a.name.localeCompare(b.name, "sr-Latn-RS"));

    const photoUrls = await Promise.all(
      eligible.map((item) => ctx.storage.getUrl(item.photoId)),
    );

    return {
      status: "ok" as const,
      reservation: {
        rentalId: rental._id,
        equipmentId: rental.equipmentId,
        equipmentName: equipment.name,
        equipmentType: equipment.type,
        pricePerHour: rental.pricePerHour,
        reservedStart: rental.reservedStart,
        reservedEnd: rental.reservedEnd,
        durationHours,
        estimatedAmount,
        isPickupWindowOpen,
      },
      candidates: eligible.map((candidate, index) => {
        const { newEstimate, priceDelta } = computeSwapEstimate(
          rental.pricePerHour,
          candidate.pricePerHour,
          durationHours,
        );
        return {
          equipmentId: candidate._id,
          name: candidate.name,
          type: candidate.type,
          photoUrl: photoUrls[index] ?? null,
          pricePerHour: candidate.pricePerHour,
          newEstimatedAmount: newEstimate,
          priceDelta,
        };
      }),
    };
  },
});

/**
 * Atomically moves an upcoming reservation from an overdue unit to an available same-type
 * replacement unit at the replacement unit's current hourly price while preserving the reference
 * number. Intentionally skips new-booking eligibility blocks per spec assumptions 5 and 27.
 */
export const swapEquipment = mutation({
  args: {
    rentalId: v.string(),
    targetEquipmentId: v.string(),
  },
  returns: v.union(
    v.object({
      status: v.literal("ok"),
      newPricePerHour: v.number(),
      newEstimatedAmount: v.number(),
    }),
    v.object({
      status: v.literal("error"),
      reason: v.union(
        v.literal("not_found"),
        v.literal("not_upcoming"),
        v.literal("not_overdue"),
        v.literal("candidate_unavailable"),
      ),
      message: v.string(),
    }),
  ),
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const now = Date.now();

    const rentalId = ctx.db.normalizeId("rentals", args.rentalId);
    const rental = rentalId === null ? null : await ctx.db.get("rentals", rentalId);
    if (rental === null || rental.userId !== user._id) {
      return {
        status: "error" as const,
        reason: "not_found" as const,
        message: "Rezervacija nije pronađena.",
      };
    }

    if (!isUpcomingReservation(rental, now)) {
      return {
        status: "error" as const,
        reason: "not_upcoming" as const,
        message: "Ovu rezervaciju više nije moguće zameniti.",
      };
    }

    const [currentEquipment, isPredecessorLate] = await Promise.all([
      ctx.db.get("equipment", rental.equipmentId),
      hasOtherUserOverdueActiveRental(ctx, rental.equipmentId, user._id, now),
    ]);
    if (currentEquipment === null) {
      return {
        status: "error" as const,
        reason: "not_found" as const,
        message: "Rezervacija nije pronađena.",
      };
    }
    if (!isPredecessorLate) {
      return {
        status: "error" as const,
        reason: "not_overdue" as const,
        message:
          "Oprema je u međuvremenu vraćena. Možeš da zadržiš postojeću rezervaciju.",
      };
    }

    const targetId = ctx.db.normalizeId("equipment", args.targetEquipmentId);
    const target = targetId === null ? null : await ctx.db.get("equipment", targetId);
    if (
      target === null ||
      target._id === rental.equipmentId ||
      target.status !== "available" ||
      target.type !== currentEquipment.type
    ) {
      return {
        status: "error" as const,
        reason: "candidate_unavailable" as const,
        message: "Izabrani primerak više nije slobodan. Izaberi drugi primerak.",
      };
    }

    const isPickupWindowOpen =
      now >= pickupWindowStart(rental.reservedStart) && now < rental.reservedEnd;

    const available = await isSwapCandidateAvailable(ctx, {
      candidateId: target._id,
      reservedStart: rental.reservedStart,
      reservedEnd: rental.reservedEnd,
      isPickupWindowOpen,
      referenceMs: now,
    });
    if (!available) {
      return {
        status: "error" as const,
        reason: "candidate_unavailable" as const,
        message: "Izabrani primerak više nije slobodan. Izaberi drugi primerak.",
      };
    }

    await ctx.db.patch("rentals", rental._id, {
      equipmentId: target._id,
      pricePerHour: target.pricePerHour,
      lateWarnedAt: undefined,
      predecessorReturnedNotifiedAt: undefined,
    });
    await reevaluateEquipment(ctx, rental.equipmentId, now);
    await reevaluateEquipment(ctx, target._id, now);

    const durationHours = belgradeDurationHours(rental.reservedStart, rental.reservedEnd);
    const { newEstimate } = computeSwapEstimate(
      rental.pricePerHour,
      target.pricePerHour,
      durationHours,
    );

    return {
      status: "ok" as const,
      newPricePerHour: target.pricePerHour,
      newEstimatedAmount: newEstimate,
    };
  },
});

const HISTORY_STATES = ["completed", "closed", "cancelled", "expired"] as const;
const HISTORY_PER_STATE_LIMIT = 50;
const HISTORY_FALLBACK_EQUIPMENT_NAME = "Nepoznata oprema";

const historyItemValidator = v.object({
  rentalId: v.id("rentals"),
  equipmentName: v.string(),
  state: v.union(
    v.literal("completed"),
    v.literal("closed"),
    v.literal("cancelled"),
    v.literal("expired"),
  ),
  reservedStart: v.number(),
  reservedEnd: v.number(),
  actualStart: v.optional(v.number()),
  actualEnd: v.optional(v.number()),
  amount: v.optional(v.number()),
  paymentStatus: v.optional(paymentStatusValidator),
  cancelReason: v.optional(cancelReasonValidator),
});

/**
 * Lists the signed-in user's completed, closed, cancelled and expired rentals,
 * newest first. Actual times, amount and payment status appear only on
 * completed and closed rentals.
 */
export const listHistory = query({
  args: {},
  returns: v.array(historyItemValidator),
  handler: async (ctx) => {
    const user = await requireUser(ctx);

    const perState = await Promise.all(
      HISTORY_STATES.map((state) =>
        ctx.db
          .query("rentals")
          .withIndex("by_user_and_state_and_reservedStart", (q) =>
            q.eq("userId", user._id).eq("state", state),
          )
          .order("desc")
          .take(HISTORY_PER_STATE_LIMIT),
      ),
    );
    const rentals = perState
      .flat()
      .sort((a, b) => b.reservedStart - a.reservedStart || b._creationTime - a._creationTime);

    const equipmentIds = [...new Set(rentals.map((r) => r.equipmentId))];
    const equipmentDocs = await Promise.all(
      equipmentIds.map((id) => ctx.db.get("equipment", id)),
    );
    const names = new Map(equipmentIds.map((id, i) => [id, equipmentDocs[i]?.name]));

    return rentals.flatMap((rental) => {
      const state = rental.state;
      if (
        state !== "completed" &&
        state !== "closed" &&
        state !== "cancelled" &&
        state !== "expired"
      ) {
        return [];
      }
      const base = {
        rentalId: rental._id,
        equipmentName: names.get(rental.equipmentId) ?? HISTORY_FALLBACK_EQUIPMENT_NAME,
        state,
        reservedStart: rental.reservedStart,
        reservedEnd: rental.reservedEnd,
      };
      if (state === "cancelled" || state === "expired") {
        return [
          {
            ...base,
            ...(state === "cancelled" && rental.cancelReason !== undefined
              ? { cancelReason: rental.cancelReason }
              : {}),
          },
        ];
      }
      return [
        {
          ...base,
          ...(rental.actualStart !== undefined && { actualStart: rental.actualStart }),
          ...(rental.actualEnd !== undefined && { actualEnd: rental.actualEnd }),
          ...(rental.amount !== undefined && { amount: rental.amount }),
          ...(rental.paymentStatus !== undefined && { paymentStatus: rental.paymentStatus }),
        },
      ];
    });
  },
});

const historyDetailValidator = v.object({
  rentalId: v.id("rentals"),
  number: v.number(),
  equipmentId: v.id("equipment"),
  equipmentName: v.string(),
  equipmentType: equipmentTypeValidator,
  equipmentPhotoUrl: v.union(v.string(), v.null()),
  state: v.union(v.literal("completed"), v.literal("closed")),
  reservedStart: v.number(),
  reservedEnd: v.number(),
  actualStart: v.number(),
  actualEnd: v.number(),
  pricePerHour: v.number(),
  amount: v.number(),
  referenceNumber: v.string(),
  paymentStatus: paymentStatusValidator,
  paymentMethod: v.optional(paymentMethodValidator),
  paidAt: v.optional(v.number()),
  returnPhotoUrls: v.array(v.string()),
  closeNote: v.optional(v.string()),
  closedByName: v.union(v.string(), v.null()),
});

/** M14: full detail of one of the signed-in user's finished rentals, or null. */
export const getHistoryDetail = query({
  args: { rentalId: v.string() },
  returns: v.union(v.null(), historyDetailValidator),
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);

    const rentalId = ctx.db.normalizeId("rentals", args.rentalId);
    const rental = rentalId === null ? null : await ctx.db.get("rentals", rentalId);
    if (rental === null || rental.userId !== user._id) return null;
    if (rental.state !== "completed" && rental.state !== "closed") return null;

    const equipment = await ctx.db.get("equipment", rental.equipmentId);
    if (
      equipment === null ||
      rental.actualStart === undefined ||
      rental.actualEnd === undefined ||
      rental.amount === undefined ||
      rental.paymentStatus === undefined
    ) {
      return null;
    }

    const [equipmentPhotoUrl, returnPhotoUrls, closedBy] = await Promise.all([
      ctx.storage.getUrl(equipment.photoId),
      Promise.all((rental.returnPhotoIds ?? []).map((id) => ctx.storage.getUrl(id))),
      rental.closedBy !== undefined ? ctx.db.get("users", rental.closedBy) : Promise.resolve(null),
    ]);

    return {
      rentalId: rental._id,
      number: rental.number,
      equipmentId: rental.equipmentId,
      equipmentName: equipment.name,
      equipmentType: equipment.type,
      equipmentPhotoUrl,
      state: rental.state,
      reservedStart: rental.reservedStart,
      reservedEnd: rental.reservedEnd,
      actualStart: rental.actualStart,
      actualEnd: rental.actualEnd,
      pricePerHour: rental.pricePerHour,
      amount: rental.amount,
      referenceNumber: rental.referenceNumber,
      paymentStatus: rental.paymentStatus,
      ...(rental.paymentMethod !== undefined ? { paymentMethod: rental.paymentMethod } : {}),
      ...(rental.paidAt !== undefined ? { paidAt: rental.paidAt } : {}),
      returnPhotoUrls: returnPhotoUrls.filter((url): url is string => url !== null),
      ...(rental.closeNote !== undefined ? { closeNote: rental.closeNote } : {}),
      closedByName:
        closedBy !== null ? `${closedBy.firstName} ${closedBy.lastName}` : null,
    };
  },
});
