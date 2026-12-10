import { type Infer, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { type QueryCtx, query } from "./_generated/server";
import { requireAdmin } from "./lib/auth";
import type { RentalState } from "./lib/occupancy";
import type { PaymentStatus } from "./lib/rentalMeta";
import { findEndangeredReservations } from "./lib/rentalMeta";
import {
  mergeRentalReads,
  type RentalListFilters,
  type RentalListRow,
} from "./lib/rentalListRead";
import { referenceLookupValue } from "./lib/reference";
import {
  addCalendarDays,
  belgradeDayStart,
  belgradeParts,
  isWorkingDay,
} from "./lib/time";
import {
  cancelReasonValidator,
  equipmentStatusValidator,
  equipmentTypeValidator,
  paymentMethodValidator,
  paymentStatusValidator,
  problemReportStatusValidator,
  rentalStateValidator,
} from "./schema";

// W11 reads at most 500 rows and always includes every active rental. The
// active read is separate so an overdue rental can never fall out of the list.
const ACTIVE_LIMIT = 100;
const RECENT_LIMIT = 500;
const PER_USER_LIMIT = 100;
const USER_SEARCH_LIMIT = 10;
const ENDANGERED_CANDIDATE_LIMIT = 50;
const EQUIPMENT_OPTIONS_LIMIT = 200;
const DETAIL_REPORTS_LIMIT = 50;
const DETAIL_ENDANGERED_LIMIT = 50;
// W13 shows at most 500 rentals per period and always includes every active
// rental, so an overdue rental is never hidden by the range read.
const CALENDAR_RECENT_LIMIT = 500;
const CALENDAR_ACTIVE_LIMIT = 100;

const unknownUserFallback = {
  firstName: "Nepoznat",
  lastName: "korisnik",
  username: "",
} as const;

const unknownEquipmentFallback = {
  name: "Nepoznata oprema",
  type: "other",
  photoUrl: null,
} as const;

const rentalUserValidator = v.object({
  _id: v.id("users"),
  firstName: v.string(),
  lastName: v.string(),
  username: v.string(),
});

const rentalEquipmentValidator = v.object({
  _id: v.id("equipment"),
  name: v.string(),
  type: equipmentTypeValidator,
  photoUrl: v.union(v.string(), v.null()),
});

/** Row shape shared by the rentals list (W11) and the later detail/calendar reads. */
export const AdminRentalListItem = v.object({
  _id: v.id("rentals"),
  number: v.number(),
  referenceNumber: v.string(),
  state: rentalStateValidator,
  reservedStart: v.number(),
  reservedEnd: v.number(),
  actualStart: v.optional(v.number()),
  actualEnd: v.optional(v.number()),
  pricePerHour: v.number(),
  finalAmount: v.optional(v.number()),
  paymentStatus: v.optional(paymentStatusValidator),
  paymentMethod: v.optional(paymentMethodValidator),
  paidAt: v.optional(v.number()),
  overdueSince: v.optional(v.number()),
  endangeredCount: v.number(),
  user: rentalUserValidator,
  equipment: rentalEquipmentValidator,
});

/** Full rental detail (W12): the rental, its korisnik, oprema, reports, and endangered reservations. */
export const AdminRentalDetail = v.object({
  rental: v.object({
    _id: v.id("rentals"),
    number: v.number(),
    referenceNumber: v.string(),
    state: rentalStateValidator,
    reservedStart: v.number(),
    reservedEnd: v.number(),
    actualStart: v.optional(v.number()),
    actualEnd: v.optional(v.number()),
    pricePerHour: v.number(),
    finalAmount: v.optional(v.number()),
    paymentStatus: v.optional(paymentStatusValidator),
    paymentMethod: v.optional(paymentMethodValidator),
    paidAt: v.optional(v.number()),
    overdueSince: v.optional(v.number()),
    cancelReason: v.optional(cancelReasonValidator),
    closeNote: v.optional(v.string()),
  }),
  user: v.object({
    _id: v.id("users"),
    firstName: v.string(),
    lastName: v.string(),
    username: v.string(),
    phone: v.string(),
    email: v.string(),
  }),
  equipment: v.object({
    _id: v.id("equipment"),
    name: v.string(),
    type: equipmentTypeValidator,
    status: equipmentStatusValidator,
    photoUrl: v.union(v.string(), v.null()),
  }),
  returnPhotoUrls: v.array(v.string()),
  closedByName: v.union(v.string(), v.null()),
  endangeredReservations: v.array(
    v.object({
      _id: v.id("rentals"),
      userId: v.id("users"),
      userName: v.string(),
      reservedStart: v.number(),
      reservedEnd: v.number(),
      lateWarnedAt: v.optional(v.number()),
    }),
  ),
  problemReports: v.array(
    v.object({
      _id: v.id("problemReports"),
      _creationTime: v.number(),
      description: v.string(),
      status: problemReportStatusValidator,
      photoUrl: v.union(v.string(), v.null()),
      reporterName: v.string(),
    }),
  ),
});

/** One calendar block (W13): the rental plus the korisnik name shown on it. */
export const CalendarRental = v.object({
  _id: v.id("rentals"),
  userId: v.id("users"),
  userName: v.string(),
  equipmentId: v.id("equipment"),
  state: rentalStateValidator,
  reservedStart: v.number(),
  reservedEnd: v.number(),
  actualStart: v.optional(v.number()),
  actualEnd: v.optional(v.number()),
  overdueSince: v.optional(v.number()),
});

/** Day or week calendar payload (W13). */
export const AdminCalendar = v.object({
  status: v.literal("ok"),
  rangeStartMs: v.number(),
  rangeEndMs: v.number(),
  isWorkingDay: v.boolean(),
  days: v.array(
    v.object({
      dayStartMs: v.number(),
      isWorkingDay: v.boolean(),
    }),
  ),
  equipment: v.array(
    v.object({
      _id: v.id("equipment"),
      name: v.string(),
      type: equipmentTypeValidator,
      status: equipmentStatusValidator,
    }),
  ),
  rentals: v.array(CalendarRental),
  truncated: v.boolean(),
});

const equipmentOptionValidator = v.object({
  _id: v.id("equipment"),
  name: v.string(),
  type: equipmentTypeValidator,
  status: equipmentStatusValidator,
});

type ActiveRead = { rows: Doc<"rentals">[]; hitCap: boolean };

type RecentRead = {
  rows: Doc<"rentals">[];
  hitCap: boolean;
  userIds?: ReadonlySet<string>;
};

async function readActiveRentals(ctx: QueryCtx): Promise<ActiveRead> {
  const rows = await ctx.db
    .query("rentals")
    .withIndex("by_state_and_reservedStart", (q) => q.eq("state", "active"))
    .take(ACTIVE_LIMIT);
  return { rows, hitCap: rows.length === ACTIVE_LIMIT };
}

/**
 * Reads the "recent" half of the list with a single source, in filter
 * precedence order: exact reference, user name, equipment, state,
 * payment status, then the full recent timeline.
 */
async function readRecentRentals(
  ctx: QueryCtx,
  input: {
    referenceNumber: string | null;
    userNameQuery: string;
    equipmentId: string | undefined;
    normalizedEquipmentId: Id<"equipment"> | null;
    state: RentalState | undefined;
    paymentStatus: PaymentStatus | undefined;
  },
): Promise<RecentRead> {
  const { referenceNumber, userNameQuery, normalizedEquipmentId } = input;

  if (referenceNumber !== null) {
    const row = await ctx.db
      .query("rentals")
      .withIndex("by_referenceNumber", (q) => q.eq("referenceNumber", referenceNumber))
      .first();
    return { rows: row === null ? [] : [row], hitCap: false };
  }

  if (userNameQuery.length > 0) {
    const users = await ctx.db
      .query("users")
      .withSearchIndex("search_user", (q) =>
        q.search("searchText", userNameQuery).eq("role", "user"),
      )
      .take(USER_SEARCH_LIMIT);

    const rows: Doc<"rentals">[] = [];
    let hitCap = users.length === USER_SEARCH_LIMIT;
    for (const user of users) {
      const userRows = await ctx.db
        .query("rentals")
        .withIndex("by_user_and_state_and_reservedStart", (q) => q.eq("userId", user._id))
        .order("desc")
        .take(PER_USER_LIMIT);
      if (userRows.length === PER_USER_LIMIT) {
        hitCap = true;
      }
      rows.push(...userRows);
    }
    return {
      rows,
      hitCap,
      userIds: new Set<string>(users.map((user) => user._id)),
    };
  }

  if (input.equipmentId !== undefined) {
    if (normalizedEquipmentId === null) {
      return { rows: [], hitCap: false };
    }
    const rows = await ctx.db
      .query("rentals")
      .withIndex("by_equipment_and_reservedStart", (q) =>
        q.eq("equipmentId", normalizedEquipmentId),
      )
      .order("desc")
      .take(RECENT_LIMIT);
    return { rows, hitCap: rows.length === RECENT_LIMIT };
  }

  if (input.state !== undefined) {
    const state = input.state;
    const rows = await ctx.db
      .query("rentals")
      .withIndex("by_state_and_reservedStart", (q) => q.eq("state", state))
      .order("desc")
      .take(RECENT_LIMIT);
    return { rows, hitCap: rows.length === RECENT_LIMIT };
  }

  if (input.paymentStatus !== undefined) {
    const paymentStatus = input.paymentStatus;
    const rows = await ctx.db
      .query("rentals")
      .withIndex("by_paymentStatus_and_actualEnd", (q) =>
        q.eq("paymentStatus", paymentStatus),
      )
      .order("desc")
      .take(RECENT_LIMIT);
    return { rows, hitCap: rows.length === RECENT_LIMIT };
  }

  const rows = await ctx.db
    .query("rentals")
    .withIndex("by_reservedStart")
    .order("desc")
    .take(RECENT_LIMIT);
  return { rows, hitCap: rows.length === RECENT_LIMIT };
}

function toRentalListRow(doc: Doc<"rentals">): RentalListRow {
  const finalAmount =
    doc.state === "completed" || doc.state === "closed" ? doc.amount : undefined;
  return {
    _id: doc._id,
    userId: doc.userId,
    equipmentId: doc.equipmentId,
    state: doc.state,
    reservedStart: doc.reservedStart,
    reservedEnd: doc.reservedEnd,
    referenceNumber: doc.referenceNumber,
    pricePerHour: doc.pricePerHour,
    ...(doc.paymentStatus !== undefined ? { paymentStatus: doc.paymentStatus } : {}),
    ...(doc.paymentMethod !== undefined ? { paymentMethod: doc.paymentMethod } : {}),
    ...(doc.actualStart !== undefined ? { actualStart: doc.actualStart } : {}),
    ...(doc.actualEnd !== undefined ? { actualEnd: doc.actualEnd } : {}),
    ...(finalAmount !== undefined ? { finalAmount } : {}),
    ...(doc.overdueSince !== undefined ? { overdueSince: doc.overdueSince } : {}),
    endangeredCount: 0,
  };
}

function dedupeById<T extends { _id: string }>(rows: ReadonlyArray<T>): T[] {
  const seen = new Set<string>();
  const unique: T[] = [];
  for (const row of rows) {
    if (seen.has(row._id)) {
      continue;
    }
    seen.add(row._id);
    unique.push(row);
  }
  return unique;
}

async function resolveUserNames(
  ctx: QueryCtx,
  userIds: ReadonlyArray<Id<"users">>,
): Promise<Map<Id<"users">, string>> {
  const uniqueIds = [...new Set(userIds)];
  const users = await Promise.all(uniqueIds.map((userId) => ctx.db.get("users", userId)));
  const names = new Map<Id<"users">, string>();
  for (let i = 0; i < uniqueIds.length; i++) {
    const user = users[i];
    names.set(
      uniqueIds[i],
      user !== null ? `${user.firstName} ${user.lastName}` : "Nepoznat korisnik",
    );
  }
  return names;
}

/** Admin rentals list (W11): active rentals first, then recent rentals, capped at 500. */
export const list = query({
  args: {
    q: v.optional(v.string()),
    state: v.optional(rentalStateValidator),
    paymentStatus: v.optional(paymentStatusValidator),
    equipmentId: v.optional(v.string()),
    userNameQuery: v.optional(v.string()),
    todayStartMs: v.number(),
  },
  returns: v.object({
    items: v.array(AdminRentalListItem),
    truncated: v.boolean(),
  }),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);

    const q = args.q?.trim() ?? "";
    const userNameQuery = args.userNameQuery?.trim() ?? "";
    const referenceNumber = q.length > 0 ? referenceLookupValue(q) : null;
    if (q.length > 0 && referenceNumber === null) {
      return { items: [], truncated: false };
    }

    const normalizedEquipmentId =
      args.equipmentId !== undefined
        ? ctx.db.normalizeId("equipment", args.equipmentId)
        : null;

    const [activeRead, recentRead] = await Promise.all([
      readActiveRentals(ctx),
      readRecentRentals(ctx, {
        referenceNumber,
        userNameQuery,
        equipmentId: args.equipmentId,
        normalizedEquipmentId,
        state: args.state,
        paymentStatus: args.paymentStatus,
      }),
    ]);

    const rawById = new Map<string, Doc<"rentals">>();
    for (const doc of [...activeRead.rows, ...recentRead.rows]) {
      rawById.set(doc._id, doc);
    }

    const filters: RentalListFilters = {
      ...(referenceNumber !== null ? { referenceNumber } : {}),
      ...(args.state !== undefined ? { state: args.state } : {}),
      ...(args.paymentStatus !== undefined ? { paymentStatus: args.paymentStatus } : {}),
      ...(args.equipmentId !== undefined
        ? { equipmentId: normalizedEquipmentId ?? args.equipmentId }
        : {}),
      ...(recentRead.userIds !== undefined ? { userIds: recentRead.userIds } : {}),
    };

    const merged = mergeRentalReads({
      active: activeRead.rows.map(toRentalListRow),
      activeHitCap: activeRead.hitCap,
      recent: recentRead.rows.map(toRentalListRow),
      recentHitCap: recentRead.hitCap,
      filters,
    });

    // One bounded reserved-candidates read per equipment, shared by its active rows.
    const candidatesByEquipment = new Map<Id<"equipment">, Doc<"rentals">[]>();
    const endangeredCountById = new Map<string, number>();
    for (const row of merged.rows) {
      if (row.state !== "active") {
        continue;
      }
      const doc = rawById.get(row._id);
      if (doc === undefined) {
        continue;
      }
      let candidates = candidatesByEquipment.get(doc.equipmentId);
      if (candidates === undefined) {
        candidates = await ctx.db
          .query("rentals")
          .withIndex("by_equipment_and_state", (q) =>
            q.eq("equipmentId", doc.equipmentId).eq("state", "reserved"),
          )
          .take(ENDANGERED_CANDIDATE_LIMIT);
        candidatesByEquipment.set(doc.equipmentId, candidates);
      }
      endangeredCountById.set(
        row._id,
        findEndangeredReservations(row, candidates, args.todayStartMs).length,
      );
    }

    const mergedDocs = merged.rows
      .map((row) => rawById.get(row._id))
      .filter((doc): doc is Doc<"rentals"> => doc !== undefined);

    const userIds = [...new Set(mergedDocs.map((doc) => doc.userId))];
    const equipmentIds = [...new Set(mergedDocs.map((doc) => doc.equipmentId))];

    const [userDocs, equipmentDocs] = await Promise.all([
      Promise.all(userIds.map((id) => ctx.db.get("users", id))),
      Promise.all(equipmentIds.map((id) => ctx.db.get("equipment", id))),
    ]);
    const photoUrls = await Promise.all(
      equipmentDocs.map((equipment) =>
        equipment === null ? Promise.resolve(null) : ctx.storage.getUrl(equipment.photoId),
      ),
    );

    const userById = new Map(userIds.map((id, index) => [id, userDocs[index]] as const));
    const equipmentById = new Map(
      equipmentIds.map(
        (id, index) => [id, { doc: equipmentDocs[index], photoUrl: photoUrls[index] }] as const,
      ),
    );

    const items: Array<Infer<typeof AdminRentalListItem>> = [];
    for (const row of merged.rows) {
      const doc = rawById.get(row._id);
      if (doc === undefined) {
        continue;
      }

      const user = userById.get(doc.userId) ?? null;
      const equipmentEntry = equipmentById.get(doc.equipmentId);
      const equipmentDoc = equipmentEntry?.doc ?? null;
      const finalAmount =
        doc.state === "completed" || doc.state === "closed" ? doc.amount : undefined;

      items.push({
        _id: doc._id,
        number: doc.number,
        referenceNumber: doc.referenceNumber,
        state: doc.state,
        reservedStart: doc.reservedStart,
        reservedEnd: doc.reservedEnd,
        ...(doc.actualStart !== undefined ? { actualStart: doc.actualStart } : {}),
        ...(doc.actualEnd !== undefined ? { actualEnd: doc.actualEnd } : {}),
        pricePerHour: doc.pricePerHour,
        ...(finalAmount !== undefined ? { finalAmount } : {}),
        ...(doc.paymentStatus !== undefined ? { paymentStatus: doc.paymentStatus } : {}),
        ...(doc.paymentMethod !== undefined ? { paymentMethod: doc.paymentMethod } : {}),
        ...(doc.paidAt !== undefined ? { paidAt: doc.paidAt } : {}),
        ...(doc.overdueSince !== undefined ? { overdueSince: doc.overdueSince } : {}),
        endangeredCount: endangeredCountById.get(row._id) ?? 0,
        user:
          user === null
            ? { _id: doc.userId, ...unknownUserFallback }
            : {
                _id: user._id,
                firstName: user.firstName,
                lastName: user.lastName,
                username: user.username,
              },
        equipment:
          equipmentDoc === null
            ? { _id: doc.equipmentId, ...unknownEquipmentFallback }
            : {
                _id: equipmentDoc._id,
                name: equipmentDoc.name,
                type: equipmentDoc.type,
                photoUrl: equipmentEntry?.photoUrl ?? null,
              },
      });
    }

    return { items, truncated: merged.truncated };
  },
});

/** Equipment filter options (W11): all units sorted by name for the select. */
export const equipmentOptions = query({
  args: {},
  returns: v.object({
    items: v.array(equipmentOptionValidator),
  }),
  handler: async (ctx) => {
    await requireAdmin(ctx);

    const rows = await ctx.db
      .query("equipment")
      .withIndex("by_name")
      .take(EQUIPMENT_OPTIONS_LIMIT);

    const items = rows
      .map((equipment) => ({
        _id: equipment._id,
        name: equipment.name,
        type: equipment.type,
        status: equipment.status,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "sr-Latn-RS"));

    return { items };
  },
});

/** Admin rental detail (W12); returns null when rentalId is malformed or missing. */
export const getDetail = query({
  args: {
    rentalId: v.string(),
    todayStartMs: v.number(),
  },
  returns: v.union(v.null(), AdminRentalDetail),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);

    const id = ctx.db.normalizeId("rentals", args.rentalId);
    if (id === null) {
      return null;
    }

    const rental = await ctx.db.get("rentals", id);
    if (rental === null) {
      return null;
    }

    const isActive = rental.state === "active";

    const [
      user,
      equipment,
      returnPhotoUrlList,
      reportDocs,
      previousReportDocs,
      closedByUser,
      candidates,
    ] = await Promise.all([
      ctx.db.get("users", rental.userId),
      ctx.db.get("equipment", rental.equipmentId),
      Promise.all(
        (rental.returnPhotoIds ?? []).map((photoId) => ctx.storage.getUrl(photoId)),
      ),
      ctx.db
        .query("problemReports")
        .withIndex("by_rental", (q) => q.eq("rentalId", id))
        .order("desc")
        .take(DETAIL_REPORTS_LIMIT),
      ctx.db
        .query("problemReports")
        .withIndex("by_previousRental", (q) => q.eq("previousRentalId", id))
        .order("desc")
        .take(DETAIL_REPORTS_LIMIT),
      rental.closedBy !== undefined
        ? ctx.db.get("users", rental.closedBy)
        : Promise.resolve(null),
      isActive
        ? ctx.db
            .query("rentals")
            .withIndex("by_equipment_and_state", (q) =>
              q.eq("equipmentId", rental.equipmentId).eq("state", "reserved"),
            )
            .take(DETAIL_ENDANGERED_LIMIT)
        : Promise.resolve([] as Doc<"rentals">[]),
    ]);

    const equipmentPhotoUrl =
      equipment === null ? null : await ctx.storage.getUrl(equipment.photoId);

    const reports = dedupeById([...reportDocs, ...previousReportDocs])
      .sort((a, b) => b._creationTime - a._creationTime)
      .slice(0, DETAIL_REPORTS_LIMIT);
    const endangeredReservations = isActive
      ? findEndangeredReservations(rental, dedupeById(candidates), args.todayStartMs)
      : [];

    // Report photos and every referenced user name are resolved in one pass.
    const [reportPhotoUrls, userNames] = await Promise.all([
      Promise.all(reports.map((report) => ctx.storage.getUrl(report.photoId))),
      resolveUserNames(ctx, [
        ...reports.map((report) => report.userId),
        ...endangeredReservations.map((reservation) => reservation.userId),
      ]),
    ]);

    const finalAmount =
      rental.state === "completed" || rental.state === "closed" ? rental.amount : undefined;

    const userDetail =
      user === null
        ? {
            _id: rental.userId,
            firstName: "Nepoznat",
            lastName: "korisnik",
            username: "",
            phone: "",
            email: "",
          }
        : {
            _id: user._id,
            firstName: user.firstName,
            lastName: user.lastName,
            username: user.username,
            phone: user.phone,
            email: user.email,
          };

    const equipmentDetail =
      equipment === null
        ? {
            _id: rental.equipmentId,
            name: "Nepoznata oprema",
            type: "other" as const,
            status: "excluded" as const,
            photoUrl: null,
          }
        : {
            _id: equipment._id,
            name: equipment.name,
            type: equipment.type,
            status: equipment.status,
            photoUrl: equipmentPhotoUrl,
          };

    return {
      rental: {
        _id: rental._id,
        number: rental.number,
        referenceNumber: rental.referenceNumber,
        state: rental.state,
        reservedStart: rental.reservedStart,
        reservedEnd: rental.reservedEnd,
        ...(rental.actualStart !== undefined ? { actualStart: rental.actualStart } : {}),
        ...(rental.actualEnd !== undefined ? { actualEnd: rental.actualEnd } : {}),
        pricePerHour: rental.pricePerHour,
        ...(finalAmount !== undefined ? { finalAmount } : {}),
        ...(rental.paymentStatus !== undefined ? { paymentStatus: rental.paymentStatus } : {}),
        ...(rental.paymentMethod !== undefined ? { paymentMethod: rental.paymentMethod } : {}),
        ...(rental.paidAt !== undefined ? { paidAt: rental.paidAt } : {}),
        ...(rental.overdueSince !== undefined ? { overdueSince: rental.overdueSince } : {}),
        ...(rental.cancelReason !== undefined ? { cancelReason: rental.cancelReason } : {}),
        ...(rental.closeNote !== undefined ? { closeNote: rental.closeNote } : {}),
      },
      user: userDetail,
      equipment: equipmentDetail,
      returnPhotoUrls: returnPhotoUrlList.filter((url): url is string => url !== null),
      closedByName:
        closedByUser !== null
          ? `${closedByUser.firstName} ${closedByUser.lastName}`
          : null,
      endangeredReservations: endangeredReservations.map((reservation) => ({
        _id: reservation._id,
        userId: reservation.userId,
        userName: userNames.get(reservation.userId) ?? "Nepoznat korisnik",
        reservedStart: reservation.reservedStart,
        reservedEnd: reservation.reservedEnd,
        ...(reservation.lateWarnedAt !== undefined ? { lateWarnedAt: reservation.lateWarnedAt } : {}),
      })),
      problemReports: reports.map((report, index) => ({
        _id: report._id,
        _creationTime: report._creationTime,
        description: report.description,
        status: report.status,
        photoUrl: reportPhotoUrls[index] ?? null,
        reporterName: userNames.get(report.userId) ?? "Nepoznat korisnik",
      })),
    };
  },
});

/**
 * Reservation calendar (W13): one Belgrade day or its Monday-Friday week, with
 * every active rental plus the period's non-cancelled, non-expired rentals.
 */
export const calendar = query({
  args: {
    dayStartMs: v.number(),
    view: v.union(v.literal("day"), v.literal("week")),
    equipmentId: v.optional(v.string()),
  },
  returns: v.union(v.object({ status: v.literal("invalid_day") }), AdminCalendar),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);

    const dayStartMs = args.dayStartMs;
    if (!Number.isFinite(dayStartMs) || belgradeDayStart(dayStartMs) !== dayStartMs) {
      return { status: "invalid_day" as const };
    }

    const weekday = belgradeParts(dayStartMs).weekday;
    const daysInView = args.view === "day" ? 1 : 5;
    const rangeStartMs =
      args.view === "day"
        ? dayStartMs
        : addCalendarDays(dayStartMs, -(weekday === 0 ? 6 : weekday - 1));
    const days = Array.from({ length: daysInView }, (_, index) => {
      const start = addCalendarDays(rangeStartMs, index);
      return { dayStartMs: start, isWorkingDay: isWorkingDay(start) };
    });
    const rangeEndMs = addCalendarDays(rangeStartMs, daysInView);
    const selectedIsWorkingDay = isWorkingDay(dayStartMs);

    // A weekend day has no reservations; the week view still shows Monday-Friday.
    if (args.view === "day" && !selectedIsWorkingDay) {
      return {
        status: "ok" as const,
        rangeStartMs,
        rangeEndMs,
        isWorkingDay: false,
        days,
        equipment: [],
        rentals: [],
        truncated: false,
      };
    }

    const normalizedEquipmentId =
      args.equipmentId !== undefined
        ? ctx.db.normalizeId("equipment", args.equipmentId)
        : null;
    // The client prunes a stale equipment filter once its options load.
    if (args.equipmentId !== undefined && normalizedEquipmentId === null) {
      return {
        status: "ok" as const,
        rangeStartMs,
        rangeEndMs,
        isWorkingDay: selectedIsWorkingDay,
        days,
        equipment: [],
        rentals: [],
        truncated: false,
      };
    }

    const recentRead =
      normalizedEquipmentId !== null
        ? ctx.db
            .query("rentals")
            .withIndex("by_equipment_and_reservedStart", (q) =>
              q
                .eq("equipmentId", normalizedEquipmentId)
                .gte("reservedStart", rangeStartMs)
                .lt("reservedStart", rangeEndMs),
            )
            .take(CALENDAR_RECENT_LIMIT)
        : ctx.db
            .query("rentals")
            .withIndex("by_reservedStart", (q) =>
              q.gte("reservedStart", rangeStartMs).lt("reservedStart", rangeEndMs),
            )
            .take(CALENDAR_RECENT_LIMIT);
    const activeRead = ctx.db
      .query("rentals")
      .withIndex("by_state_and_reservedStart", (q) => q.eq("state", "active"))
      .take(CALENDAR_ACTIVE_LIMIT);

    const [recent, active] = await Promise.all([recentRead, activeRead]);

    const visibleRows = dedupeById([...active, ...recent]).filter(
      (doc) =>
        doc.state !== "cancelled" &&
        doc.state !== "expired" &&
        (normalizedEquipmentId === null || doc.equipmentId === normalizedEquipmentId),
    );

    const equipmentIds = new Set<Id<"equipment">>();
    for (const doc of visibleRows) {
      equipmentIds.add(doc.equipmentId);
    }
    if (normalizedEquipmentId !== null) {
      equipmentIds.add(normalizedEquipmentId);
    }

    const [userNames, equipmentDocs] = await Promise.all([
      resolveUserNames(
        ctx,
        visibleRows.map((doc) => doc.userId),
      ),
      Promise.all([...equipmentIds].map((equipmentId) => ctx.db.get("equipment", equipmentId))),
    ]);

    const equipment = equipmentDocs
      .filter((doc): doc is Doc<"equipment"> => doc !== null)
      .map((doc) => ({ _id: doc._id, name: doc.name, type: doc.type, status: doc.status }))
      .sort((a, b) => a.name.localeCompare(b.name, "sr-Latn-RS"));

    return {
      status: "ok" as const,
      rangeStartMs,
      rangeEndMs,
      isWorkingDay: selectedIsWorkingDay,
      days,
      equipment,
      rentals: visibleRows.map((doc) => ({
        _id: doc._id,
        userId: doc.userId,
        userName: userNames.get(doc.userId) ?? "Nepoznat korisnik",
        equipmentId: doc.equipmentId,
        state: doc.state,
        reservedStart: doc.reservedStart,
        reservedEnd: doc.reservedEnd,
        ...(doc.actualStart !== undefined ? { actualStart: doc.actualStart } : {}),
        ...(doc.actualEnd !== undefined ? { actualEnd: doc.actualEnd } : {}),
        ...(doc.overdueSince !== undefined ? { overdueSince: doc.overdueSince } : {}),
      })),
      truncated:
        recent.length === CALENDAR_RECENT_LIMIT || active.length === CALENDAR_ACTIVE_LIMIT,
    };
  },
});
