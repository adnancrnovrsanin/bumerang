import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { requireUser } from "./lib/auth";
import { appError } from "./lib/convexErrors";
import { notify } from "./lib/notify";
import { findRunningReservation, pickupDecision } from "./lib/rentalLifecycle";
import { equipmentTypeValidator } from "./schema";

const ACTIVE_RENTALS_LIMIT = 20;
const RUNNING_RESERVATIONS_SCAN_LIMIT = 20;
const DEFAULT_PICKUP_POINT_NAME = "Mesto za preuzimanje i vraćanje";

const activeRentalItemValidator = v.object({
  rentalId: v.id("rentals"),
  number: v.number(),
  equipmentId: v.id("equipment"),
  equipmentName: v.string(),
  equipmentType: equipmentTypeValidator,
  equipmentPhotoUrl: v.union(v.string(), v.null()),
  pricePerHour: v.number(),
  reservedStart: v.number(),
  reservedEnd: v.number(),
  actualStart: v.number(),
  pickupPointName: v.string(),
});

function buildActiveRentalItem(params: {
  rental: Doc<"rentals">;
  equipment: Doc<"equipment"> | null;
  equipmentPhotoUrl: string | null;
  pickupPointName: string;
}) {
  const { rental, equipment, equipmentPhotoUrl, pickupPointName } = params;
  return {
    rentalId: rental._id,
    number: rental.number,
    equipmentId: rental.equipmentId,
    equipmentName: equipment?.name ?? "Nepoznata oprema",
    equipmentType: equipment?.type ?? ("other" as const),
    equipmentPhotoUrl,
    pricePerHour: rental.pricePerHour,
    reservedStart: rental.reservedStart,
    reservedEnd: rental.reservedEnd,
    actualStart: rental.actualStart ?? rental.reservedStart,
    pickupPointName,
  };
}

/** Lists the signed-in user's Aktivno rentals ordered by earliest reserved end, then start. */
export const listActive = query({
  args: {},
  returns: v.array(activeRentalItemValidator),
  handler: async (ctx) => {
    const user = await requireUser(ctx);

    const [rentals, pickupPoint] = await Promise.all([
      ctx.db
        .query("rentals")
        .withIndex("by_user_and_state_and_reservedStart", (q) =>
          q.eq("userId", user._id).eq("state", "active"),
        )
        .take(ACTIVE_RENTALS_LIMIT),
      ctx.db.query("pickupPoints").first(),
    ]);

    if (rentals.length === 0) {
      return [];
    }

    const sorted = [...rentals].sort(
      (a, b) => a.reservedEnd - b.reservedEnd || a.reservedStart - b.reservedStart,
    );

    const uniqueEquipmentIds = Array.from(new Set(sorted.map((r) => r.equipmentId)));
    const equipmentDocs = await Promise.all(
      uniqueEquipmentIds.map((equipmentId) => ctx.db.get("equipment", equipmentId)),
    );
    const photoUrls = await Promise.all(
      equipmentDocs.map((eq) => (eq !== null ? ctx.storage.getUrl(eq.photoId) : Promise.resolve(null))),
    );

    const equipmentById = new Map<Id<"equipment">, Doc<"equipment"> | null>();
    const photoUrlById = new Map<Id<"equipment">, string | null>();
    for (let i = 0; i < uniqueEquipmentIds.length; i += 1) {
      equipmentById.set(uniqueEquipmentIds[i], equipmentDocs[i]);
      photoUrlById.set(uniqueEquipmentIds[i], photoUrls[i]);
    }

    const pickupPointName = pickupPoint?.name ?? DEFAULT_PICKUP_POINT_NAME;
    return sorted.map((rental) =>
      buildActiveRentalItem({
        rental,
        equipment: equipmentById.get(rental.equipmentId) ?? null,
        equipmentPhotoUrl: photoUrlById.get(rental.equipmentId) ?? null,
        pickupPointName,
      }),
    );
  },
});

/** Loads one Aktivno rental owned by the signed-in user, or null if absent, foreign, or inactive. */
export const getActive = query({
  args: { rentalId: v.string() },
  returns: v.union(v.null(), activeRentalItemValidator),
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);

    const rentalId = ctx.db.normalizeId("rentals", args.rentalId);
    if (rentalId === null) {
      return null;
    }

    const rental = await ctx.db.get("rentals", rentalId);
    if (rental === null || rental.userId !== user._id || rental.state !== "active") {
      return null;
    }

    const [equipment, pickupPoint] = await Promise.all([
      ctx.db.get("equipment", rental.equipmentId),
      ctx.db.query("pickupPoints").first(),
    ]);

    const equipmentPhotoUrl =
      equipment !== null ? await ctx.storage.getUrl(equipment.photoId) : null;

    return buildActiveRentalItem({
      rental,
      equipment,
      equipmentPhotoUrl,
      pickupPointName: pickupPoint?.name ?? DEFAULT_PICKUP_POINT_NAME,
    });
  },
});

/** Picks up a reserved rental by scanning the unit's QR sticker within the pickup window. */
export const pickup = mutation({
  args: { rentalId: v.string(), qrPayload: v.string() },
  returns: v.object({
    rentalId: v.id("rentals"),
    actualStart: v.number(),
    reservedEnd: v.number(),
  }),
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const now = Date.now();

    const rentalId = ctx.db.normalizeId("rentals", args.rentalId);
    const rental = rentalId === null ? null : await ctx.db.get("rentals", rentalId);
    if (rental === null || rental.userId !== user._id) {
      throw appError("NOT_FOUND", "Rezervacija nije pronađena.");
    }

    const qr = args.qrPayload.trim();
    const [scannedUnit, scannedPlace, equipment, activeHolder, nearbyRows] = await Promise.all([
      qr === ""
        ? Promise.resolve(null)
        : ctx.db
            .query("equipment")
            .withIndex("by_qrCode", (q) => q.eq("qrCode", qr))
            .first(),
      qr === ""
        ? Promise.resolve(null)
        : ctx.db
            .query("pickupPoints")
            .withIndex("by_qrCode", (q) => q.eq("qrCode", qr))
            .first(),
      ctx.db.get("equipment", rental.equipmentId),
      ctx.db
        .query("rentals")
        .withIndex("by_equipment_and_state", (q) =>
          q.eq("equipmentId", rental.equipmentId).eq("state", "active"),
        )
        .first(),
      ctx.db
        .query("rentals")
        .withIndex("by_equipment_and_reservedStart", (q) =>
          q.eq("equipmentId", rental.equipmentId).lte("reservedStart", now),
        )
        .order("desc")
        .take(RUNNING_RESERVATIONS_SCAN_LIMIT),
    ]);

    const runningReservation = findRunningReservation(nearbyRows, rental._id, now);
    const decision = pickupDecision({
      rental: {
        equipmentId: rental.equipmentId,
        state: rental.state,
        reservedStart: rental.reservedStart,
        reservedEnd: rental.reservedEnd,
      },
      scannedEquipmentId: scannedUnit?._id ?? null,
      scannedIsPlace: scannedPlace !== null,
      equipmentStatus: equipment?.status ?? null,
      activeHolder: activeHolder !== null ? { reservedEnd: activeHolder.reservedEnd } : null,
      runningReservation:
        runningReservation !== null ? { reservedEnd: runningReservation.reservedEnd } : null,
      now,
    });

    if (!decision.ok) {
      throw appError("CONFLICT", decision.message, { reason: decision.reason });
    }

    // Convex OCC serializes two concurrent pickups on the same unit via the reads above.
    await ctx.db.patch("rentals", rental._id, {
      state: "active",
      actualStart: now,
    });

    await notify(ctx, {
      userId: user._id,
      type: "rental_started",
      rentalId: rental._id,
      params: {
        equipmentName: equipment?.name ?? "Nepoznata oprema",
        reservedStart: rental.reservedStart,
        reservedEnd: rental.reservedEnd,
        nowMs: now,
        actualStart: now,
      },
    });

    return {
      rentalId: rental._id,
      actualStart: now,
      reservedEnd: rental.reservedEnd,
    };
  },
});
