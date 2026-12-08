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
  equipmentStatusValidator,
  equipmentTypeValidator,
  paymentMethodValidator,
  paymentStatusValidator,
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
