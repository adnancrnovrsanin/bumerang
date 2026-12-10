import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { type Infer, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { type MutationCtx, type QueryCtx, mutation, query } from "./_generated/server";
import { requireAdmin } from "./lib/auth";
import { appError } from "./lib/convexErrors";
import { type EquipmentType, getInspectionState } from "./lib/equipmentMeta";
import { statusChangeDecision } from "./lib/equipmentLifecycle";
import {
  changeEquipmentStatus,
  loadCancellationPreview,
  reservedToCancelValidator,
} from "./lib/equipmentStatus";
import { computeInspectionDueAt } from "./lib/time";
import { deleteStorageIfExists, validatePhotoStorage } from "./lib/uploads";
import {
  equipmentDescriptionError,
  equipmentNameError,
  equipmentPriceError,
  equipmentTypeError,
  inspectionPeriodError,
} from "./lib/validation";
import {
  equipmentStatusValidator,
  equipmentTypeValidator,
  inspectionOutcomeValidator,
  problemReportDecisionValidator,
  problemReportStatusValidator,
} from "./schema";

const DETAIL_HISTORY_LIMIT = 100;
const DETAIL_UPCOMING_LIMIT = 50;
const DETAIL_RETURN_CANDIDATES_LIMIT = 10;
const LIST_REPORTS_COUNT_LIMIT = 500;
const QR_GENERATION_ATTEMPTS = 10;

const inspectionStateValidator = v.union(
  v.object({ kind: v.literal("overdue"), daysOverdue: v.number() }),
  v.object({ kind: v.literal("dueSoon"), daysUntilDue: v.number() }),
  v.object({ kind: v.literal("ok"), daysUntilDue: v.number() }),
  v.object({ kind: v.literal("notApplicable") }),
);

const equipmentListItemValidator = v.object({
  _id: v.id("equipment"),
  name: v.string(),
  type: equipmentTypeValidator,
  pricePerHour: v.number(),
  status: equipmentStatusValidator,
  inspectionPeriodDays: v.number(),
  lastInspectionAt: v.number(),
  inspectionDueAt: v.number(),
  photoUrl: v.union(v.string(), v.null()),
  newReportsCount: v.number(),
  inspectionState: inspectionStateValidator,
});

const equipmentDetailValidator = v.object({
  equipment: v.object({
    _id: v.id("equipment"),
    _creationTime: v.number(),
    name: v.string(),
    type: equipmentTypeValidator,
    description: v.string(),
    pricePerHour: v.number(),
    inspectionPeriodDays: v.number(),
    status: equipmentStatusValidator,
    qrCode: v.string(),
    lastInspectionAt: v.number(),
    inspectionDueAt: v.number(),
    photoUrl: v.union(v.string(), v.null()),
    inspectionState: inspectionStateValidator,
  }),
  rentalSummary: v.object({
    active: v.union(
      v.null(),
      v.object({
        _id: v.id("rentals"),
        userName: v.string(),
        actualStart: v.number(),
        reservedEnd: v.number(),
        overdueSince: v.union(v.number(), v.null()),
      }),
    ),
    upcoming: v.array(
      v.object({
        _id: v.id("rentals"),
        userName: v.string(),
        reservedStart: v.number(),
        reservedEnd: v.number(),
      }),
    ),
    lastReturn: v.union(
      v.null(),
      v.object({
        _id: v.id("rentals"),
        userName: v.string(),
        actualEnd: v.number(),
        state: v.union(v.literal("completed"), v.literal("closed")),
      }),
    ),
  }),
  statusHistory: v.array(
    v.object({
      _id: v.id("equipmentStatusChanges"),
      _creationTime: v.number(),
      fromStatus: v.optional(equipmentStatusValidator),
      toStatus: equipmentStatusValidator,
      reason: v.string(),
      adminName: v.string(),
    }),
  ),
  inspections: v.array(
    v.object({
      _id: v.id("inspections"),
      _creationTime: v.number(),
      outcome: inspectionOutcomeValidator,
      note: v.optional(v.string()),
      adminName: v.string(),
    }),
  ),
  problemReports: v.array(
    v.object({
      _id: v.id("problemReports"),
      _creationTime: v.number(),
      description: v.string(),
      status: problemReportStatusValidator,
      decision: v.optional(problemReportDecisionValidator),
      processedAt: v.optional(v.number()),
      reporterName: v.string(),
      photoUrl: v.union(v.string(), v.null()),
    }),
  ),
});

const equipmentFormErrorValidator = v.object({
  field: v.union(
    v.literal("name"),
    v.literal("type"),
    v.literal("description"),
    v.literal("pricePerHour"),
    v.literal("inspectionPeriodDays"),
    v.literal("photo"),
  ),
  message: v.string(),
});

type EquipmentFormError = Infer<typeof equipmentFormErrorValidator>;
type EquipmentFormField = EquipmentFormError["field"];

async function validateEquipmentInput(
  ctx: MutationCtx,
  input: {
    name: string;
    type: string;
    description: string;
    pricePerHour: number;
    inspectionPeriodDays: number;
    photoId?: Id<"_storage">;
  },
): Promise<EquipmentFormError[]> {
  const errors: EquipmentFormError[] = [];
  const pushIfError = (field: EquipmentFormField, message: string | null) => {
    if (message !== null) {
      errors.push({ field, message });
    }
  };

  pushIfError("name", equipmentNameError(input.name));
  pushIfError("type", equipmentTypeError(input.type));
  pushIfError("description", equipmentDescriptionError(input.description));
  pushIfError("pricePerHour", equipmentPriceError(input.pricePerHour));
  pushIfError("inspectionPeriodDays", inspectionPeriodError(input.inspectionPeriodDays));

  if (input.photoId !== undefined) {
    pushIfError("photo", await validatePhotoStorage(ctx, input.photoId));
  }

  return errors;
}

async function generateUniqueEquipmentQrCode(ctx: MutationCtx): Promise<string> {
  for (let attempt = 0; attempt < QR_GENERATION_ATTEMPTS; attempt++) {
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    const qrCode = `bumerang:eq:${hex}`;
    const existing = await ctx.db
      .query("equipment")
      .withIndex("by_qrCode", (q) => q.eq("qrCode", qrCode))
      .first();
    if (existing === null) {
      return qrCode;
    }
  }
  throw appError("CONFLICT", "Nije uspelo generisanje jedinstvenog QR koda. Pokušaj ponovo.");
}

async function buildUserNameResolver(
  ctx: QueryCtx,
  userIds: ReadonlyArray<Id<"users">>,
): Promise<(userId: Id<"users">) => string> {
  const uniqueIds = [...new Set(userIds)];
  const users = await Promise.all(uniqueIds.map((userId) => ctx.db.get("users", userId)));
  const namesById = new Map<Id<"users">, string>();
  for (let i = 0; i < uniqueIds.length; i++) {
    const user = users[i];
    namesById.set(
      uniqueIds[i],
      user !== null ? `${user.firstName} ${user.lastName}` : "Nepoznat korisnik",
    );
  }
  return (userId: Id<"users">) => namesById.get(userId) ?? "Nepoznat korisnik";
}

function buildEquipmentListQuery(
  ctx: QueryCtx,
  args: {
    search?: string;
    type?: EquipmentType;
    status?: Infer<typeof equipmentStatusValidator>;
  },
) {
  const trimmedSearch = args.search?.trim() ?? "";
  if (trimmedSearch.length > 0) {
    return ctx.db.query("equipment").withSearchIndex("search_name", (q) => {
      const searched = q.search("name", trimmedSearch);
      if (args.type !== undefined && args.status !== undefined) {
        return searched.eq("type", args.type).eq("status", args.status);
      }
      if (args.type !== undefined) {
        return searched.eq("type", args.type);
      }
      if (args.status !== undefined) {
        return searched.eq("status", args.status);
      }
      return searched;
    });
  }

  if (args.type !== undefined && args.status !== undefined) {
    const type = args.type;
    const status = args.status;
    return ctx.db
      .query("equipment")
      .withIndex("by_type_and_status", (q) => q.eq("type", type).eq("status", status));
  }
  if (args.type !== undefined) {
    const type = args.type;
    return ctx.db.query("equipment").withIndex("by_type_and_status", (q) => q.eq("type", type));
  }
  if (args.status !== undefined) {
    const status = args.status;
    return ctx.db.query("equipment").withIndex("by_status", (q) => q.eq("status", status));
  }
  return ctx.db.query("equipment").withIndex("by_name");
}

/** Paginated admin equipment catalog query supporting search, type, and status filters. */
export const list = query({
  args: {
    search: v.optional(v.string()),
    type: v.optional(equipmentTypeValidator),
    status: v.optional(equipmentStatusValidator),
    todayStartMs: v.number(),
    paginationOpts: paginationOptsValidator,
  },
  returns: paginationResultValidator(equipmentListItemValidator),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);

    const result = await buildEquipmentListQuery(ctx, args).paginate(args.paginationOpts);

    const page = await Promise.all(
      result.page.map(async (item) => {
        const [photoUrl, newReports] = await Promise.all([
          ctx.storage.getUrl(item.photoId),
          ctx.db
            .query("problemReports")
            .withIndex("by_equipment_and_status", (q) =>
              q.eq("equipmentId", item._id).eq("status", "new"),
            )
            .take(LIST_REPORTS_COUNT_LIMIT),
        ]);

        return {
          _id: item._id,
          name: item.name,
          type: item.type,
          pricePerHour: item.pricePerHour,
          status: item.status,
          inspectionPeriodDays: item.inspectionPeriodDays,
          lastInspectionAt: item.lastInspectionAt,
          inspectionDueAt: item.inspectionDueAt,
          photoUrl,
          newReportsCount: newReports.length,
          inspectionState: getInspectionState(item.status, item.inspectionDueAt, args.todayStartMs),
        };
      }),
    );

    return {
      ...result,
      page,
    };
  },
});

/** Admin equipment detail query; returns null when equipmentId is malformed or missing. */
export const getDetail = query({
  args: {
    equipmentId: v.string(),
    todayStartMs: v.number(),
  },
  returns: v.union(v.null(), equipmentDetailValidator),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);

    const id = ctx.db.normalizeId("equipment", args.equipmentId);
    if (id === null) {
      return null;
    }

    const eq = await ctx.db.get("equipment", id);
    if (eq === null) {
      return null;
    }

    const [
      photoUrl,
      activeRental,
      upcomingRentals,
      completedRentals,
      closedRentals,
      statusChanges,
      inspections,
      problemReports,
    ] = await Promise.all([
      ctx.storage.getUrl(eq.photoId),
      ctx.db
        .query("rentals")
        .withIndex("by_equipment_and_state", (q) =>
          q.eq("equipmentId", id).eq("state", "active"),
        )
        .first(),
      ctx.db
        .query("rentals")
        .withIndex("by_equipment_and_state", (q) =>
          q.eq("equipmentId", id).eq("state", "reserved"),
        )
        .take(DETAIL_UPCOMING_LIMIT),
      ctx.db
        .query("rentals")
        .withIndex("by_equipment_and_state", (q) =>
          q.eq("equipmentId", id).eq("state", "completed"),
        )
        .order("desc")
        .take(DETAIL_RETURN_CANDIDATES_LIMIT),
      ctx.db
        .query("rentals")
        .withIndex("by_equipment_and_state", (q) =>
          q.eq("equipmentId", id).eq("state", "closed"),
        )
        .order("desc")
        .take(DETAIL_RETURN_CANDIDATES_LIMIT),
      ctx.db
        .query("equipmentStatusChanges")
        .withIndex("by_equipment", (q) => q.eq("equipmentId", id))
        .order("desc")
        .take(DETAIL_HISTORY_LIMIT),
      ctx.db
        .query("inspections")
        .withIndex("by_equipment", (q) => q.eq("equipmentId", id))
        .order("desc")
        .take(DETAIL_HISTORY_LIMIT),
      ctx.db
        .query("problemReports")
        .withIndex("by_equipment", (q) => q.eq("equipmentId", id))
        .order("desc")
        .take(DETAIL_HISTORY_LIMIT),
    ]);

    const sortedUpcoming = [...upcomingRentals].sort((a, b) => a.reservedStart - b.reservedStart);

    const returnCandidates = [...completedRentals, ...closedRentals].sort(
      (a, b) => (b.actualEnd ?? b.reservedEnd) - (a.actualEnd ?? a.reservedEnd),
    );
    const lastReturnDoc = returnCandidates[0] ?? null;

    const userIds: Id<"users">[] = [];
    if (activeRental !== null) userIds.push(activeRental.userId);
    for (const r of sortedUpcoming) userIds.push(r.userId);
    if (lastReturnDoc !== null) userIds.push(lastReturnDoc.userId);
    for (const s of statusChanges) userIds.push(s.adminId);
    for (const ins of inspections) userIds.push(ins.adminId);
    for (const rep of problemReports) userIds.push(rep.userId);

    const [resolveUserName, reportPhotoUrls] = await Promise.all([
      buildUserNameResolver(ctx, userIds),
      Promise.all(problemReports.map((rep) => ctx.storage.getUrl(rep.photoId))),
    ]);

    return {
      equipment: {
        _id: eq._id,
        _creationTime: eq._creationTime,
        name: eq.name,
        type: eq.type,
        description: eq.description,
        pricePerHour: eq.pricePerHour,
        inspectionPeriodDays: eq.inspectionPeriodDays,
        status: eq.status,
        qrCode: eq.qrCode,
        lastInspectionAt: eq.lastInspectionAt,
        inspectionDueAt: eq.inspectionDueAt,
        photoUrl,
        inspectionState: getInspectionState(eq.status, eq.inspectionDueAt, args.todayStartMs),
      },
      rentalSummary: {
        active:
          activeRental !== null
            ? {
                _id: activeRental._id,
                userName: resolveUserName(activeRental.userId),
                actualStart: activeRental.actualStart ?? activeRental.reservedStart,
                reservedEnd: activeRental.reservedEnd,
                overdueSince: activeRental.overdueSince ?? null,
              }
            : null,
        upcoming: sortedUpcoming.map((r) => ({
          _id: r._id,
          userName: resolveUserName(r.userId),
          reservedStart: r.reservedStart,
          reservedEnd: r.reservedEnd,
        })),
        lastReturn:
          lastReturnDoc !== null
            ? {
                _id: lastReturnDoc._id,
                userName: resolveUserName(lastReturnDoc.userId),
                actualEnd: lastReturnDoc.actualEnd ?? lastReturnDoc.reservedEnd,
                state: lastReturnDoc.state === "closed" ? ("closed" as const) : ("completed" as const),
              }
            : null,
      },
      statusHistory: statusChanges.map((s) => ({
        _id: s._id,
        _creationTime: s._creationTime,
        ...(s.fromStatus !== undefined ? { fromStatus: s.fromStatus } : {}),
        toStatus: s.toStatus,
        reason: s.reason,
        adminName: resolveUserName(s.adminId),
      })),
      inspections: inspections.map((ins) => ({
        _id: ins._id,
        _creationTime: ins._creationTime,
        outcome: ins.outcome,
        ...(ins.note !== undefined ? { note: ins.note } : {}),
        adminName: resolveUserName(ins.adminId),
      })),
      problemReports: problemReports.map((rep, index) => ({
        _id: rep._id,
        _creationTime: rep._creationTime,
        description: rep.description,
        status: rep.status,
        ...(rep.decision !== undefined ? { decision: rep.decision } : {}),
        ...(rep.processedAt !== undefined ? { processedAt: rep.processedAt } : {}),
        reporterName: resolveUserName(rep.userId),
        photoUrl: reportPhotoUrls[index] ?? null,
      })),
    };
  },
});

/** W9 preview: current status, active holder, and the reservations a change would cancel. */
export const getStatusChangePreview = query({
  args: { equipmentId: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      equipment: v.object({
        _id: v.id("equipment"),
        name: v.string(),
        status: equipmentStatusValidator,
      }),
      activeRental: v.union(
        v.null(),
        v.object({
          _id: v.id("rentals"),
          userName: v.string(),
          reservedEnd: v.number(),
        }),
      ),
      reservedToCancel: reservedToCancelValidator,
    }),
  ),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);

    const id = ctx.db.normalizeId("equipment", args.equipmentId);
    const equipment = id === null ? null : await ctx.db.get("equipment", id);
    if (equipment === null) return null;

    const [activeRental, reservedToCancel] = await Promise.all([
      ctx.db
        .query("rentals")
        .withIndex("by_equipment_and_state", (q) =>
          q.eq("equipmentId", equipment._id).eq("state", "active"),
        )
        .first(),
      loadCancellationPreview(ctx, equipment._id),
    ]);

    const holder = activeRental === null ? null : await ctx.db.get("users", activeRental.userId);

    return {
      equipment: { _id: equipment._id, name: equipment.name, status: equipment.status },
      activeRental:
        activeRental !== null
          ? {
              _id: activeRental._id,
              userName:
                holder !== null ? `${holder.firstName} ${holder.lastName}` : "Nepoznat korisnik",
              reservedEnd: activeRental.reservedEnd,
            }
          : null,
      reservedToCancel,
    };
  },
});

/** W9: changes a unit's status with a reason, cancelling reserved rows on withdrawal. */
export const changeStatus = mutation({
  args: {
    equipmentId: v.string(),
    toStatus: equipmentStatusValidator,
    reason: v.string(),
  },
  returns: v.object({ cancelledCount: v.number() }),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const now = Date.now();

    const id = ctx.db.normalizeId("equipment", args.equipmentId);
    const equipment = id === null ? null : await ctx.db.get("equipment", id);
    if (equipment === null) {
      throw appError("NOT_FOUND", "Oprema nije pronađena.");
    }

    const decision = statusChangeDecision({
      currentStatus: equipment.status,
      toStatus: args.toStatus,
      reason: args.reason,
    });
    if (!decision.ok) {
      throw appError("CONFLICT", decision.message, {
        reason: decision.reason,
        ...(decision.field !== undefined ? { field: decision.field } : {}),
      });
    }

    const { cancelledCount } = await changeEquipmentStatus(ctx, {
      equipment,
      toStatus: args.toStatus,
      reason: decision.reason,
      adminId: admin._id,
      now,
    });
    return { cancelledCount };
  },
});

/** Creates a new equipment unit with a unique QR code and initial status history. */
export const create = mutation({
  args: {
    name: v.string(),
    type: v.string(),
    description: v.string(),
    pricePerHour: v.number(),
    inspectionPeriodDays: v.number(),
    photoId: v.id("_storage"),
  },
  returns: v.union(
    v.object({
      status: v.literal("complete"),
      equipmentId: v.id("equipment"),
    }),
    v.object({
      status: v.literal("error"),
      errors: v.array(equipmentFormErrorValidator),
    }),
  ),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);

    const errors = await validateEquipmentInput(ctx, args);
    if (errors.length > 0) {
      await deleteStorageIfExists(ctx, args.photoId);
      return { status: "error" as const, errors };
    }

    const qrCode = await generateUniqueEquipmentQrCode(ctx);
    const now = Date.now();
    const inspectionDueAt = computeInspectionDueAt(now, args.inspectionPeriodDays);

    const equipmentId = await ctx.db.insert("equipment", {
      name: args.name.trim(),
      type: args.type as EquipmentType,
      description: args.description.trim(),
      pricePerHour: args.pricePerHour,
      inspectionPeriodDays: args.inspectionPeriodDays,
      photoId: args.photoId,
      status: "available",
      qrCode,
      lastInspectionAt: now,
      inspectionDueAt,
    });

    await ctx.db.insert("equipmentStatusChanges", {
      equipmentId,
      toStatus: "available",
      reason: "dodavanje opreme",
      adminId: admin._id,
    });

    return { status: "complete" as const, equipmentId };
  },
});

/** Updates editable equipment fields, preserving status and QR code and cleaning up replaced photos. */
export const update = mutation({
  args: {
    equipmentId: v.id("equipment"),
    name: v.string(),
    type: v.string(),
    description: v.string(),
    pricePerHour: v.number(),
    inspectionPeriodDays: v.number(),
    photoId: v.optional(v.id("_storage")),
  },
  returns: v.union(
    v.object({ status: v.literal("complete") }),
    v.object({
      status: v.literal("error"),
      errors: v.array(equipmentFormErrorValidator),
    }),
  ),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);

    const existing = await ctx.db.get("equipment", args.equipmentId);
    if (existing === null) {
      if (args.photoId !== undefined) {
        await deleteStorageIfExists(ctx, args.photoId);
      }
      throw appError("NOT_FOUND", "Oprema nije pronađena.");
    }

    const errors = await validateEquipmentInput(ctx, args);
    if (errors.length > 0) {
      if (args.photoId !== undefined && args.photoId !== existing.photoId) {
        await deleteStorageIfExists(ctx, args.photoId);
      }
      return { status: "error" as const, errors };
    }

    const inspectionDueAt =
      args.inspectionPeriodDays !== existing.inspectionPeriodDays
        ? computeInspectionDueAt(existing.lastInspectionAt, args.inspectionPeriodDays)
        : existing.inspectionDueAt;

    await ctx.db.patch("equipment", existing._id, {
      name: args.name.trim(),
      type: args.type as EquipmentType,
      description: args.description.trim(),
      pricePerHour: args.pricePerHour,
      inspectionPeriodDays: args.inspectionPeriodDays,
      ...(args.photoId !== undefined ? { photoId: args.photoId } : {}),
      inspectionDueAt,
    });

    if (args.photoId !== undefined && args.photoId !== existing.photoId) {
      await deleteStorageIfExists(ctx, existing.photoId);
    }

    return { status: "complete" as const };
  },
});
