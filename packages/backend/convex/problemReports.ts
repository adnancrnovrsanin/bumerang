import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { type QueryCtx, mutation, query } from "./_generated/server";
import { requireAdmin } from "./lib/auth";
import { appError } from "./lib/convexErrors";
import { reportProcessDecision } from "./lib/equipmentLifecycle";
import {
  changeEquipmentStatus,
  loadCancellationPreview,
  reservedToCancelValidator,
} from "./lib/equipmentStatus";
import { formatReportStatusReason } from "./lib/validation";
import {
  equipmentStatusValidator,
  equipmentTypeValidator,
  problemReportDecisionValidator,
  problemReportSourceValidator,
  problemReportStatusValidator,
  rentalStateValidator,
} from "./schema";

const LIST_PER_STATUS_LIMIT = 200;

const problemReportListItemValidator = v.object({
  _id: v.id("problemReports"),
  _creationTime: v.number(),
  status: problemReportStatusValidator,
  equipmentId: v.id("equipment"),
  equipmentName: v.string(),
  description: v.string(),
  reporterName: v.string(),
  source: problemReportSourceValidator,
  decision: v.optional(problemReportDecisionValidator),
  processedAt: v.optional(v.number()),
});

const detailRentalValidator = v.object({
  _id: v.id("rentals"),
  state: rentalStateValidator,
  reservedStart: v.number(),
  reservedEnd: v.number(),
  actualStart: v.optional(v.number()),
  actualEnd: v.optional(v.number()),
  userName: v.string(),
  returnPhotoUrls: v.array(v.string()),
});

const problemReportDetailValidator = v.object({
  report: v.object({
    _id: v.id("problemReports"),
    _creationTime: v.number(),
    description: v.string(),
    photoUrl: v.union(v.string(), v.null()),
    status: problemReportStatusValidator,
    source: problemReportSourceValidator,
    decision: v.optional(problemReportDecisionValidator),
    processedAt: v.optional(v.number()),
    processedByName: v.union(v.string(), v.null()),
  }),
  reporter: v.object({
    _id: v.id("users"),
    firstName: v.string(),
    lastName: v.string(),
    username: v.string(),
  }),
  equipment: v.object({
    _id: v.id("equipment"),
    name: v.string(),
    type: equipmentTypeValidator,
    status: equipmentStatusValidator,
  }),
  rental: v.union(v.null(), detailRentalValidator),
  previousRental: v.union(v.null(), detailRentalValidator),
  reservedToCancel: reservedToCancelValidator,
  generatedStatusReason: v.string(),
});

function formatUserName(user: Doc<"users"> | null): string {
  return user !== null ? `${user.firstName} ${user.lastName}` : "Nepoznat korisnik";
}

async function resolveRentalSummary(ctx: QueryCtx, rental: Doc<"rentals"> | null) {
  if (rental === null) {
    return null;
  }

  const returnPhotoIds =
    rental.state !== "active" ? (rental.returnPhotoIds ?? []) : ([] as Id<"_storage">[]);
  const [user, rawPhotoUrls] = await Promise.all([
    ctx.db.get("users", rental.userId),
    Promise.all(returnPhotoIds.map((id) => ctx.storage.getUrl(id))),
  ]);

  return {
    _id: rental._id,
    state: rental.state,
    reservedStart: rental.reservedStart,
    reservedEnd: rental.reservedEnd,
    ...(rental.actualStart !== undefined ? { actualStart: rental.actualStart } : {}),
    ...(rental.actualEnd !== undefined ? { actualEnd: rental.actualEnd } : {}),
    userName: formatUserName(user),
    returnPhotoUrls: rawPhotoUrls.filter((url): url is string => url !== null),
  };
}

/** W14: all problem reports, Nova newest-first followed by Obrađena newest-first. */
export const list = query({
  args: {},
  returns: v.array(problemReportListItemValidator),
  handler: async (ctx) => {
    await requireAdmin(ctx);

    const [newReports, processedReports] = await Promise.all([
      ctx.db
        .query("problemReports")
        .withIndex("by_status", (q) => q.eq("status", "new"))
        .order("desc")
        .take(LIST_PER_STATUS_LIMIT),
      ctx.db
        .query("problemReports")
        .withIndex("by_status", (q) => q.eq("status", "processed"))
        .order("desc")
        .take(LIST_PER_STATUS_LIMIT),
    ]);

    const rows = [...newReports, ...processedReports];
    const uniqueEquipmentIds = [...new Set(rows.map((row) => row.equipmentId))];
    const uniqueUserIds = [...new Set(rows.map((row) => row.userId))];

    const [equipmentDocs, userDocs] = await Promise.all([
      Promise.all(uniqueEquipmentIds.map((id) => ctx.db.get("equipment", id))),
      Promise.all(uniqueUserIds.map((id) => ctx.db.get("users", id))),
    ]);

    const equipmentById = new Map<Id<"equipment">, Doc<"equipment"> | null>();
    uniqueEquipmentIds.forEach((id, index) => {
      equipmentById.set(id, equipmentDocs[index] ?? null);
    });
    const userById = new Map<Id<"users">, Doc<"users"> | null>();
    uniqueUserIds.forEach((id, index) => {
      userById.set(id, userDocs[index] ?? null);
    });

    return rows.map((report) => {
      const equipment = equipmentById.get(report.equipmentId) ?? null;
      const user = userById.get(report.userId) ?? null;
      return {
        _id: report._id,
        _creationTime: report._creationTime,
        status: report.status,
        equipmentId: report.equipmentId,
        equipmentName: equipment?.name ?? "Nepoznata oprema",
        description: report.description,
        reporterName: formatUserName(user),
        source: report.source ?? ("active" as const),
        ...(report.decision !== undefined ? { decision: report.decision } : {}),
        ...(report.processedAt !== undefined ? { processedAt: report.processedAt } : {}),
      };
    });
  },
});

/** W14 detail query: returns null when reportId is malformed or missing. */
export const getDetail = query({
  args: { reportId: v.string() },
  returns: v.union(v.null(), problemReportDetailValidator),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);

    const reportId = ctx.db.normalizeId("problemReports", args.reportId);
    const report = reportId === null ? null : await ctx.db.get("problemReports", reportId);
    if (report === null) {
      return null;
    }

    const [
      equipment,
      reporterDoc,
      processedByDoc,
      photoUrl,
      rentalDoc,
      previousRentalDoc,
      reservedToCancel,
    ] = await Promise.all([
      ctx.db.get("equipment", report.equipmentId),
      ctx.db.get("users", report.userId),
      report.processedBy !== undefined
        ? ctx.db.get("users", report.processedBy)
        : Promise.resolve(null),
      ctx.storage.getUrl(report.photoId),
      ctx.db.get("rentals", report.rentalId),
      report.previousRentalId !== undefined
        ? ctx.db.get("rentals", report.previousRentalId)
        : Promise.resolve(null),
      loadCancellationPreview(ctx, report.equipmentId),
    ]);

    if (equipment === null) {
      return null;
    }

    const [rental, previousRental] = await Promise.all([
      resolveRentalSummary(ctx, rentalDoc),
      resolveRentalSummary(ctx, previousRentalDoc),
    ]);

    return {
      report: {
        _id: report._id,
        _creationTime: report._creationTime,
        description: report.description,
        photoUrl,
        status: report.status,
        source: report.source ?? ("active" as const),
        ...(report.decision !== undefined ? { decision: report.decision } : {}),
        ...(report.processedAt !== undefined ? { processedAt: report.processedAt } : {}),
        processedByName: processedByDoc !== null ? formatUserName(processedByDoc) : null,
      },
      reporter:
        reporterDoc === null
          ? {
              _id: report.userId,
              firstName: "Nepoznat",
              lastName: "korisnik",
              username: "",
            }
          : {
              _id: reporterDoc._id,
              firstName: reporterDoc.firstName,
              lastName: reporterDoc.lastName,
              username: reporterDoc.username,
            },
      equipment: {
        _id: equipment._id,
        name: equipment.name,
        type: equipment.type,
        status: equipment.status,
      },
      rental,
      previousRental,
      reservedToCancel,
      generatedStatusReason: formatReportStatusReason(report.description),
    };
  },
});

/** W14 decision mutation: atomically processes a Nova report and executes Tok 2 withdrawals when needed. */
export const decide = mutation({
  args: {
    reportId: v.string(),
    decision: problemReportDecisionValidator,
  },
  returns: v.object({
    statusChanged: v.boolean(),
    cancelledCount: v.number(),
  }),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const now = Date.now();

    const reportId = ctx.db.normalizeId("problemReports", args.reportId);
    const report = reportId === null ? null : await ctx.db.get("problemReports", reportId);
    if (report === null) {
      throw appError("NOT_FOUND", "Prijava problema nije pronađena.");
    }

    const equipment = await ctx.db.get("equipment", report.equipmentId);
    if (equipment === null) {
      throw appError("NOT_FOUND", "Prijava problema nije pronađena.");
    }

    const decision = reportProcessDecision({
      reportStatus: report.status,
      equipmentStatus: equipment.status,
      decision: args.decision,
      description: report.description,
    });
    if (!decision.ok) {
      throw appError("CONFLICT", decision.message, { reason: decision.reason });
    }

    let cancelledCount = 0;
    if (decision.willChangeStatus && decision.targetStatus !== null && decision.statusReason !== null) {
      const statusResult = await changeEquipmentStatus(ctx, {
        equipment,
        toStatus: decision.targetStatus,
        reason: decision.statusReason,
        adminId: admin._id,
        now,
        problemReportId: report._id,
      });
      cancelledCount = statusResult.cancelledCount;
    }

    await ctx.db.patch("problemReports", report._id, {
      status: "processed",
      decision: args.decision,
      processedBy: admin._id,
      processedAt: now,
    });

    return {
      statusChanged: decision.willChangeStatus,
      cancelledCount,
    };
  },
});
