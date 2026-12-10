import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { type MutationCtx, mutation, query } from "./_generated/server";
import { requireUser } from "./lib/auth";
import { appError } from "./lib/convexErrors";
import { reportSubmitDecision } from "./lib/equipmentLifecycle";
import { evaluateExtension } from "./lib/extensionInputs";
import { finalizeRental } from "./lib/finalizeRental";
import { notify } from "./lib/notify";
import {
  EXTENSION_END_UNAVAILABLE_MESSAGE,
  NOT_ACTIVE_MESSAGE,
  findRunningReservation,
  pickupDecision,
  returnDecision,
} from "./lib/rentalLifecycle";
import { belgradeHourStart } from "./lib/time";
import { validatePhotoStorage } from "./lib/uploads";
import { equipmentTypeValidator, paymentStatusValidator } from "./schema";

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

const extensionBlockReasonValidator = v.union(
  v.literal("overdue"),
  v.literal("user_overdue_elsewhere"),
  v.literal("equipment_unavailable"),
  v.literal("at_closing"),
  v.literal("next_hour_busy"),
);

/** Loads extension options and any blocking reason for one of the user's Aktivno rentals. */
export const getExtensionOptions = query({
  args: { rentalId: v.string(), currentHourStartMs: v.number() },
  returns: v.union(
    v.null(),
    v.object({
      rentalId: v.id("rentals"),
      equipmentName: v.string(),
      reservedEnd: v.number(),
      pricePerHour: v.number(),
      options: v.array(
        v.object({
          end: v.number(),
          addedHours: v.number(),
          addedEstimate: v.number(),
        }),
      ),
      maxEnd: v.union(v.number(), v.null()),
      blocked: v.union(
        v.null(),
        v.object({
          reason: extensionBlockReasonValidator,
          message: v.string(),
        }),
      ),
      notice: v.union(v.string(), v.null()),
    }),
  ),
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

    const now = belgradeHourStart(args.currentHourStartMs);
    const { equipmentName, ...result } = await evaluateExtension(ctx, rental, now);

    return {
      rentalId: rental._id,
      equipmentName,
      reservedEnd: rental.reservedEnd,
      pricePerHour: rental.pricePerHour,
      ...result,
    };
  },
});

/** Extends an Aktivno rental to a whole-hour slot at the locked hourly rate. */
export const extend = mutation({
  args: { rentalId: v.string(), newEnd: v.number() },
  returns: v.object({ reservedEnd: v.number() }),
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const now = Date.now();

    const rentalId = ctx.db.normalizeId("rentals", args.rentalId);
    const rental = rentalId === null ? null : await ctx.db.get("rentals", rentalId);
    if (rental === null || rental.userId !== user._id) {
      throw appError("NOT_FOUND", "Iznajmljivanje nije pronađeno.");
    }
    if (rental.state !== "active") {
      throw appError("CONFLICT", NOT_ACTIVE_MESSAGE, { reason: "not_active" });
    }

    const result = await evaluateExtension(ctx, rental, now);

    if (result.blocked !== null) {
      throw appError("CONFLICT", result.blocked.message, { reason: result.blocked.reason });
    }
    if (!result.options.some((opt) => opt.end === args.newEnd)) {
      throw appError("CONFLICT", result.notice ?? EXTENSION_END_UNAVAILABLE_MESSAGE, {
        reason: "end_unavailable",
      });
    }

    await ctx.db.patch("rentals", rental._id, {
      reservedEnd: args.newEnd,
      endReminderSentAt: undefined,
    });

    return { reservedEnd: args.newEnd };
  },
});

function deduplicateStorageIds(ids: ReadonlyArray<Id<"_storage">>): Id<"_storage">[] {
  const unique: Id<"_storage">[] = [];
  const seen = new Set<Id<"_storage">>();
  for (const id of ids) {
    if (!seen.has(id)) {
      seen.add(id);
      unique.push(id);
    }
  }
  return unique;
}

async function verifyReturnRequest(
  ctx: MutationCtx,
  userId: Id<"users">,
  rawRentalId: string,
  qrPayload: string,
  now: number,
  photoCount?: number,
): Promise<{ rental: Doc<"rentals">; pickupPointName: string }> {
  const rentalId = ctx.db.normalizeId("rentals", rawRentalId);
  const rental = rentalId === null ? null : await ctx.db.get("rentals", rentalId);
  if (rental === null || rental.userId !== userId) {
    throw appError("NOT_FOUND", "Iznajmljivanje nije pronađeno.");
  }

  const qr = qrPayload.trim();
  const [scannedPlace, scannedEquipment] = await Promise.all([
    qr === ""
      ? Promise.resolve(null)
      : ctx.db
          .query("pickupPoints")
          .withIndex("by_qrCode", (q) => q.eq("qrCode", qr))
          .first(),
    qr === ""
      ? Promise.resolve(null)
      : ctx.db
          .query("equipment")
          .withIndex("by_qrCode", (q) => q.eq("qrCode", qr))
          .first(),
  ]);

  const decision = returnDecision({
    rental: { state: rental.state },
    scannedIsPlace: scannedPlace !== null,
    scannedKnown: scannedPlace !== null || scannedEquipment !== null,
    ...(photoCount !== undefined ? { photoCount } : {}),
    now,
  });

  if (!decision.ok) {
    throw appError("CONFLICT", decision.message, { reason: decision.reason });
  }

  return {
    rental,
    pickupPointName: scannedPlace?.name ?? DEFAULT_PICKUP_POINT_NAME,
  };
}

/** Issues a short-lived Convex storage upload URL for a return photo. */
export const generatePhotoUploadUrl = mutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    await requireUser(ctx);
    return await ctx.storage.generateUploadUrl();
  },
});

/** Verifies the return place QR code and working hours for an Aktivno rental without mutating state. */
export const verifyReturnPlace = mutation({
  args: { rentalId: v.string(), qrPayload: v.string() },
  returns: v.object({ pickupPointName: v.string() }),
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const now = Date.now();
    const { pickupPointName } = await verifyReturnRequest(
      ctx,
      user._id,
      args.rentalId,
      args.qrPayload,
      now,
    );
    return { pickupPointName };
  },
});

/** Completes an Aktivno rental return with place QR verification and 1 to 3 uploaded photos. */
export const completeReturn = mutation({
  args: {
    rentalId: v.string(),
    qrPayload: v.string(),
    photoIds: v.array(v.id("_storage")),
  },
  returns: v.union(
    v.object({
      status: v.literal("ok"),
      amount: v.number(),
      minutes: v.number(),
      actualStart: v.number(),
      actualEnd: v.number(),
      pricePerHour: v.number(),
      photoCount: v.number(),
      paymentStatus: paymentStatusValidator,
      releasedRestOfTerm: v.boolean(),
      equipmentName: v.string(),
    }),
    v.object({
      status: v.literal("invalid_upload"),
      message: v.string(),
    }),
  ),
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const now = Date.now();
    const photoIds = deduplicateStorageIds(args.photoIds);

    const { rental } = await verifyReturnRequest(
      ctx,
      user._id,
      args.rentalId,
      args.qrPayload,
      now,
      photoIds.length,
    );

    for (const photoId of photoIds) {
      const error = await validatePhotoStorage(ctx, photoId);
      if (error !== null) {
        return { status: "invalid_upload" as const, message: error };
      }
    }

    const summary = await finalizeRental(ctx, rental, now, { kind: "return", photoIds });
    return { status: "ok" as const, ...summary };
  },
});

/** Files a Nova problem report from one of the signed-in user's rentals without changing equipment status. */
export const reportProblem = mutation({
  args: {
    rentalId: v.string(),
    description: v.string(),
    photoId: v.id("_storage"),
  },
  returns: v.union(
    v.object({
      status: v.literal("ok"),
      reportId: v.id("problemReports"),
    }),
    v.object({
      status: v.literal("invalid_upload"),
      message: v.string(),
    }),
  ),
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const now = Date.now();

    const rentalId = ctx.db.normalizeId("rentals", args.rentalId);
    const rental = rentalId === null ? null : await ctx.db.get("rentals", rentalId);
    if (rental === null || rental.userId !== user._id) {
      throw appError("NOT_FOUND", "Iznajmljivanje nije pronađeno.");
    }

    const decision = reportSubmitDecision({
      rental,
      description: args.description,
      now,
    });
    if (!decision.ok) {
      throw appError("CONFLICT", decision.message, {
        reason: decision.reason,
        ...(decision.field !== undefined ? { field: decision.field } : {}),
      });
    }

    const photoError = await validatePhotoStorage(ctx, args.photoId);
    if (photoError !== null) {
      return { status: "invalid_upload" as const, message: photoError };
    }

    let previousRentalId: Id<"rentals"> | undefined;
    if (decision.linkPreviousRental) {
      const [active, completed, closed] = await Promise.all(
        (["active", "completed", "closed"] as const).map((state) =>
          ctx.db
            .query("rentals")
            .withIndex("by_equipment_and_state", (q) =>
              q.eq("equipmentId", rental.equipmentId).eq("state", state),
            )
            .order("desc")
            .take(50),
        ),
      );
      const candidates = [...active, ...completed, ...closed]
        .filter((row) => row._id !== rental._id && row.actualStart !== undefined)
        .sort(
          (a, b) => (b.actualStart ?? 0) - (a.actualStart ?? 0) || b._creationTime - a._creationTime,
        );
      previousRentalId = candidates[0]?._id;
    }

    const reportId = await ctx.db.insert("problemReports", {
      userId: user._id,
      equipmentId: rental.equipmentId,
      rentalId: rental._id,
      ...(previousRentalId !== undefined ? { previousRentalId } : {}),
      description: decision.description,
      photoId: args.photoId,
      source: decision.source,
      status: "new",
    });

    return { status: "ok" as const, reportId };
  },
});
