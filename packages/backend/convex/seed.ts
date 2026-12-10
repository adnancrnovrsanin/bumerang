import { v } from "convex/values";
import { components, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  type MutationCtx,
  internalAction,
  internalMutation,
  internalQuery,
} from "./_generated/server";
import { createPasswordAccount, setAccountPassword } from "./lib/accounts";
import type { EquipmentStatus, EquipmentType } from "./lib/equipmentMeta";
import { seedEquipmentPngBytes } from "./lib/seedAssets";
import {
  addCalendarDays,
  belgradeDateOf,
  belgradeDayStart,
  computeInspectionDueAt,
  isWorkingDay,
  nextWorkingDayStart,
  previousWorkingDayStart,
  slotToMs,
} from "./lib/time";
import { calculateRentalAmount } from "./lib/pricing";
import { notify } from "./lib/notify";
import { formatReferenceNumber } from "./lib/reference";
import { deleteStorageIfExists } from "./lib/uploads";
import {
  buildUserSearchText,
  emailFormatError,
  normalizeEmail,
  normalizePhone,
  passwordError,
  phoneError,
  requiredError,
  userEmailError,
  usernameError,
} from "./lib/validation";
import {
  cancelReasonValidator,
  equipmentStatusValidator,
  equipmentTypeValidator,
  inspectionOutcomeValidator,
  paymentMethodValidator,
  paymentStatusValidator,
  problemReportDecisionValidator,
  problemReportSourceValidator,
  problemReportStatusValidator,
  rentalStateValidator,
  roleValidator,
} from "./schema";

const RESET_BATCH_SIZE = 100;

const SEED_ADMIN = {
  role: "admin" as const,
  username: "admin",
  password: "admin1234",
  firstName: "Ana",
  lastName: "Petrović",
  email: "admin@etf.bg.ac.rs",
  phone: "+381601112233",
};

const SEED_USERS = [
  {
    role: "user" as const,
    username: "marko_p",
    password: "lozinka123",
    firstName: "Marko",
    lastName: "Petrović",
    email: "mp210101d@student.etf.bg.ac.rs",
    phone: "+381641112201",
  },
  {
    role: "user" as const,
    username: "ivana_i",
    password: "lozinka123",
    firstName: "Ivana",
    lastName: "Ilić",
    email: "ii210202d@student.etf.bg.ac.rs",
    phone: "+381641112202",
  },
  {
    role: "user" as const,
    username: "jelena_j",
    password: "lozinka123",
    firstName: "Jelena",
    lastName: "Jovanović",
    email: "jelena.jovanovic@etf.bg.ac.rs",
    phone: "+381641112203",
  },
] as const;

const SEED_PICKUP_POINT = {
  name: "Mesto za preuzimanje i vraćanje — ETF Lab 1",
  qrCode: "bumerang:place:etf-lab-1",
};

type SeedEquipmentDefinition = {
  qrCode: string;
  name: string;
  type: EquipmentType;
  description: string;
  pricePerHour: number;
  inspectionPeriodDays: number;
  status: EquipmentStatus;
  dueOffsetDays: number;
  statusChangeReason?: string;
};

const SEED_EQUIPMENT: readonly SeedEquipmentDefinition[] = [
  {
    qrCode: "bumerang:eq:seed000000000001",
    name: "Sony Alpha A7 IV",
    type: "camera",
    description: "Full-frame fotoaparat sa 24-70mm f/2.8 objektivom za terensko i studijsko snimanje.",
    pricePerHour: 450,
    inspectionPeriodDays: 90,
    status: "available",
    dueOffsetDays: -6,
  },
  {
    qrCode: "bumerang:eq:seed000000000002",
    name: "Canon EOS R6 Mark II",
    type: "camera",
    description: "Bezzrcalna kamera visoke osetljivosti sa dve baterije i brzim SD karticama.",
    pricePerHour: 420,
    inspectionPeriodDays: 90,
    status: "available",
    dueOffsetDays: 25,
  },
  {
    qrCode: "bumerang:eq:seed000000000003",
    name: "Rode Wireless Pro",
    type: "microphone",
    description: "Dvokanalni bežični komplet mikrofona sa lavalier dodacima i kutijom za punjenje.",
    pricePerHour: 180,
    inspectionPeriodDays: 60,
    status: "available",
    dueOffsetDays: -2,
  },
  {
    qrCode: "bumerang:eq:seed000000000004",
    name: "Shure SM7B",
    type: "microphone",
    description: "Dinamički studijski mikrofon za govor i podkast snimanja sa pop filterom.",
    pricePerHour: 150,
    inspectionPeriodDays: 60,
    status: "maintenance",
    dueOffsetDays: 20,
    statusChangeReason: "Potrebna zamena XLR kabla i provera kapsule mikrofona.",
  },
  {
    qrCode: "bumerang:eq:seed000000000005",
    name: "MacBook Pro 14 M3",
    type: "laptop",
    description: "Radna stanica sa 16 GB memorije i paketom alata za montažu videa i zvuka.",
    pricePerHour: 550,
    inspectionPeriodDays: 120,
    status: "available",
    dueOffsetDays: 3,
  },
  {
    qrCode: "bumerang:eq:seed000000000006",
    name: "Lenovo ThinkPad X1 Carbon",
    type: "laptop",
    description: "Prenosivi računar za prezentacije, laboratorijske vežbe i terenska merenja.",
    pricePerHour: 400,
    inspectionPeriodDays: 120,
    status: "available",
    dueOffsetDays: 45,
  },
  {
    qrCode: "bumerang:eq:seed000000000007",
    name: "Epson EB-FH52",
    type: "projector",
    description: "Full HD projektor jačine 4000 lumena sa HDMI kablom i daljinskim upravljačem.",
    pricePerHour: 320,
    inspectionPeriodDays: 90,
    status: "maintenance",
    dueOffsetDays: 30,
    statusChangeReason: "Zakazano čišćenje filtera i provera radnih sati lampe.",
  },
  {
    qrCode: "bumerang:eq:seed000000000008",
    name: "Manfrotto 055XPRO3",
    type: "tripod",
    description: "Aluminijumski tronožac sa fluidnom video glavom i brzospojnom pločicom.",
    pricePerHour: 120,
    inspectionPeriodDays: 180,
    status: "available",
    dueOffsetDays: 14,
  },
  {
    qrCode: "bumerang:eq:seed000000000009",
    name: "Joby GorillaPod 5K",
    type: "tripod",
    description: "Fleksibilni kompaktni stativ za akcione kamere i lakšu foto-opremu.",
    pricePerHour: 90,
    inspectionPeriodDays: 180,
    status: "excluded",
    dueOffsetDays: 15,
    statusChangeReason: "Polomljen zglob glave stativa, oprema je trajno isključena.",
  },
  {
    qrCode: "bumerang:eq:seed000000000010",
    name: "Aputure Amaran 200x S",
    type: "other",
    description: "Bi-color LED studijsko svetlo sa softbox difuzorom i stativom za rasvetu.",
    pricePerHour: 260,
    inspectionPeriodDays: 90,
    status: "available",
    dueOffsetDays: 75,
  },
  {
    qrCode: "bumerang:eq:seed000000000011",
    name: "Shure MV7",
    type: "microphone",
    description: "Hibridni USB/XLR dinamički mikrofon za podkast, predavanja i snimanje glasa.",
    pricePerHour: 240,
    inspectionPeriodDays: 60,
    status: "available",
    dueOffsetDays: 35,
  },
  {
    qrCode: "bumerang:eq:seed000000000012",
    name: "Zoom H1n",
    type: "microphone",
    description: "Kompaktni prenosivi stereo snimač zvuka sa X/Y mikrofonima za terenski rad.",
    pricePerHour: 120,
    inspectionPeriodDays: 60,
    status: "available",
    dueOffsetDays: 40,
  },
];

async function upsertAccount(
  ctx: MutationCtx,
  args: {
    role: "admin" | "user";
    username: string;
    password: string;
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
  },
  options: { strictAdminRoleError: boolean; allowAnyEmailDomain: boolean },
): Promise<{ userId: Id<"users">; created: boolean }> {
  const firstName = args.firstName.trim();
  const lastName = args.lastName.trim();
  const email = normalizeEmail(args.email);
  const phone = normalizePhone(args.phone);

  const emailErr = options.allowAnyEmailDomain
    ? emailFormatError(email)
    : userEmailError(email);

  const validationError =
    usernameError(args.username) ??
    passwordError(args.password) ??
    requiredError(firstName, "Unesi ime.") ??
    requiredError(lastName, "Unesi prezime.") ??
    emailErr ??
    phoneError(phone);
  if (validationError !== null) {
    throw new Error(validationError);
  }

  const profile = { firstName, lastName, email, phone };
  const existing = await ctx.runQuery(
    components.authUsername.public.getUserIdByUsername,
    { username: args.username },
  );

  const emailOwner = await ctx.db
    .query("users")
    .withIndex("by_email", (q) => q.eq("email", email))
    .first();

  if (existing === null) {
    if (emailOwner !== null) {
      throw new Error("Ovaj email već koristi drugi nalog.");
    }
    // Throws when the components refuse the username or the password,
    // which rolls back the whole account.
    const userId = await createPasswordAccount(ctx, {
      role: args.role,
      username: args.username,
      password: args.password,
      profile,
    });
    return { userId, created: true };
  }

  const id = ctx.db.normalizeId("users", existing);
  const user = id === null ? null : await ctx.db.get("users", id);
  if (user === null) {
    throw new Error(`Username ${args.username} belongs to an unknown user.`);
  }
  if (user.role !== args.role) {
    if (options.strictAdminRoleError) {
      throw new Error(`User ${args.username} exists and is not an administrator.`);
    }
    throw new Error(`User ${args.username} exists with unexpected role ${user.role}.`);
  }
  if (emailOwner !== null && emailOwner._id !== user._id) {
    throw new Error("Ovaj email već koristi drugi nalog.");
  }

  await ctx.db.patch("users", user._id, {
    ...profile,
    searchText: buildUserSearchText({
      firstName,
      lastName,
      username: user.username,
      email,
    }),
  });
  await setAccountPassword(ctx, user._id, args.password);
  return { userId: user._id, created: false };
}

/**
 * Create an administrator account, or reset the password and profile of an existing one.
 *
 * Administrators can't register (spec, assumption 40), so their accounts are
 * created here. This is an internal mutation: only the CLI and the dashboard
 * can run it, never a client.
 *
 *   npx convex run seed:createAdmin '{"username":"admin","password":"...","firstName":"...","lastName":"...","email":"...","phone":"..."}'
 *
 * The account is made like a self-registered one (`lib/accounts.ts`).
 */
export const createAdmin = internalMutation({
  args: {
    username: v.string(),
    password: v.string(),
    firstName: v.string(),
    lastName: v.string(),
    email: v.string(),
    phone: v.string(),
  },
  returns: v.object({ userId: v.id("users"), created: v.boolean() }),
  handler: async (ctx, args) => {
    return await upsertAccount(
      ctx,
      { role: "admin", ...args },
      { strictAdminRoleError: true, allowAnyEmailDomain: true },
    );
  },
});

/** Deletes dev domain tables and their referenced `_storage` blobs in bounded batches. */
export const resetDevData = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const storageIds = new Set<Id<"_storage">>();

    while (true) {
      const batch = await ctx.db.query("equipment").take(RESET_BATCH_SIZE);
      if (batch.length === 0) break;
      for (const doc of batch) {
        storageIds.add(doc.photoId);
        await ctx.db.delete("equipment", doc._id);
      }
    }

    while (true) {
      const batch = await ctx.db.query("rentals").take(RESET_BATCH_SIZE);
      if (batch.length === 0) break;
      for (const doc of batch) {
        for (const photoId of doc.returnPhotoIds ?? []) {
          storageIds.add(photoId);
        }
        await ctx.db.delete("rentals", doc._id);
      }
    }

    while (true) {
      const batch = await ctx.db.query("problemReports").take(RESET_BATCH_SIZE);
      if (batch.length === 0) break;
      for (const doc of batch) {
        storageIds.add(doc.photoId);
        await ctx.db.delete("problemReports", doc._id);
      }
    }

    const plainTables = [
      "equipmentStatusChanges",
      "inspections",
      "notifications",
      "pushTokens",
      "pickupPoints",
      "counters",
    ] as const;

    for (const table of plainTables) {
      while (true) {
        const batch = await ctx.db.query(table).take(RESET_BATCH_SIZE);
        if (batch.length === 0) break;
        for (const doc of batch) {
          await ctx.db.delete(table, doc._id);
        }
      }
    }

    for (const storageId of storageIds) {
      await deleteStorageIfExists(ctx, storageId);
    }

    return null;
  },
});

/** Creates or restores a seeded user/admin account idempotently. */
export const upsertSeedUser = internalMutation({
  args: {
    role: roleValidator,
    username: v.string(),
    password: v.string(),
    firstName: v.string(),
    lastName: v.string(),
    email: v.string(),
    phone: v.string(),
  },
  returns: v.object({ userId: v.id("users"), created: v.boolean() }),
  handler: async (ctx, args) => {
    return await upsertAccount(ctx, args, {
      strictAdminRoleError: false,
      allowAnyEmailDomain: args.role === "admin",
    });
  },
});

/** Creates or updates the permanent pickup/return point idempotently by `qrCode`. */
export const upsertPickupPoint = internalMutation({
  args: {
    name: v.string(),
    qrCode: v.string(),
  },
  returns: v.object({
    pickupPointId: v.id("pickupPoints"),
    created: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("pickupPoints")
      .withIndex("by_qrCode", (q) => q.eq("qrCode", args.qrCode))
      .unique();

    if (existing === null) {
      const pickupPointId = await ctx.db.insert("pickupPoints", {
        name: args.name,
        qrCode: args.qrCode,
      });
      return { pickupPointId, created: true };
    }

    if (existing.name !== args.name) {
      await ctx.db.patch("pickupPoints", existing._id, { name: args.name });
    }
    return { pickupPointId: existing._id, created: false };
  },
});

/** Returns the subset of `qrCodes` already present in `equipment`. */
export const existingEquipmentQrCodes = internalQuery({
  args: { qrCodes: v.array(v.string()) },
  returns: v.array(v.string()),
  handler: async (ctx, args) => {
    const existing: string[] = [];
    for (const qrCode of args.qrCodes) {
      const match = await ctx.db
        .query("equipment")
        .withIndex("by_qrCode", (q) => q.eq("qrCode", qrCode))
        .unique();
      if (match !== null) {
        existing.push(qrCode);
      }
    }
    return existing;
  },
});

/** Inserts a seeded equipment item and its initial status-history rows if `qrCode` is absent. */
export const seedEquipmentItem = internalMutation({
  args: {
    name: v.string(),
    type: equipmentTypeValidator,
    description: v.string(),
    pricePerHour: v.number(),
    inspectionPeriodDays: v.number(),
    photoId: v.id("_storage"),
    status: equipmentStatusValidator,
    qrCode: v.string(),
    lastInspectionAt: v.number(),
    inspectionDueAt: v.number(),
    adminId: v.id("users"),
    statusChangeReason: v.optional(v.string()),
  },
  returns: v.object({
    equipmentId: v.id("equipment"),
    created: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("equipment")
      .withIndex("by_qrCode", (q) => q.eq("qrCode", args.qrCode))
      .unique();

    if (existing !== null) {
      await deleteStorageIfExists(ctx, args.photoId);
      return { equipmentId: existing._id, created: false };
    }

    const equipmentId = await ctx.db.insert("equipment", {
      name: args.name,
      type: args.type,
      description: args.description,
      pricePerHour: args.pricePerHour,
      inspectionPeriodDays: args.inspectionPeriodDays,
      photoId: args.photoId,
      status: args.status,
      qrCode: args.qrCode,
      lastInspectionAt: args.lastInspectionAt,
      inspectionDueAt: args.inspectionDueAt,
    });

    await ctx.db.insert("equipmentStatusChanges", {
      equipmentId,
      toStatus: "available",
      reason: "dodavanje opreme",
      adminId: args.adminId,
    });

    if (args.status !== "available") {
      await ctx.db.insert("equipmentStatusChanges", {
        equipmentId,
        fromStatus: "available",
        toStatus: args.status,
        reason: args.statusChangeReason ?? "Promena statusa tokom inicijalizacije.",
        adminId: args.adminId,
      });
    }

    return { equipmentId, created: true };
  },
});

/** Looks up seeded equipment (by `qrCode`) and users (by `username`) using indexed queries. */
export const lookupSeedEquipmentAndUsers = internalQuery({
  args: {
    qrCodes: v.array(v.string()),
    usernames: v.array(v.string()),
  },
  returns: v.object({
    equipment: v.array(
      v.object({
        qrCode: v.string(),
        equipmentId: v.id("equipment"),
        pricePerHour: v.number(),
      }),
    ),
    users: v.array(
      v.object({
        username: v.string(),
        userId: v.id("users"),
      }),
    ),
  }),
  handler: async (ctx, args) => {
    const equipment: Array<{
      qrCode: string;
      equipmentId: Id<"equipment">;
      pricePerHour: number;
    }> = [];
    for (const qrCode of args.qrCodes) {
      const match = await ctx.db
        .query("equipment")
        .withIndex("by_qrCode", (q) => q.eq("qrCode", qrCode))
        .unique();
      if (match !== null) {
        equipment.push({
          qrCode,
          equipmentId: match._id,
          pricePerHour: match.pricePerHour,
        });
      }
    }

    const users: Array<{ username: string; userId: Id<"users"> }> = [];
    for (const username of args.usernames) {
      const existingId = await ctx.runQuery(
        components.authUsername.public.getUserIdByUsername,
        { username },
      );
      if (existingId !== null) {
        const userId = ctx.db.normalizeId("users", existingId);
        if (userId !== null) {
          const userDoc = await ctx.db.get("users", userId);
          if (userDoc !== null) {
            users.push({ username, userId: userDoc._id });
          }
        }
      }
    }

    return { equipment, users };
  },
});

/** Idempotently inserts a seeded rental by `referenceNumber` after verifying equipment and user exist. */
export const seedRentalItem = internalMutation({
  args: {
    userId: v.id("users"),
    equipmentId: v.id("equipment"),
    state: rentalStateValidator,
    reservedStart: v.number(),
    reservedEnd: v.number(),
    pricePerHour: v.number(),
    referenceNumber: v.string(),
    number: v.number(),
    actualStart: v.optional(v.number()),
    actualEnd: v.optional(v.number()),
    amount: v.optional(v.number()),
    overdueSince: v.optional(v.number()),
    paymentStatus: v.optional(paymentStatusValidator),
    paymentMethod: v.optional(paymentMethodValidator),
    paidAt: v.optional(v.number()),
    returnPhotoIds: v.optional(v.array(v.id("_storage"))),
    closeNote: v.optional(v.string()),
    closedBy: v.optional(v.id("users")),
    cancelReason: v.optional(cancelReasonValidator),
  },
  returns: v.object({
    rentalId: v.id("rentals"),
    created: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("rentals")
      .withIndex("by_referenceNumber", (q) =>
        q.eq("referenceNumber", args.referenceNumber),
      )
      .unique();
    if (existing !== null) {
      for (const photoId of args.returnPhotoIds ?? []) {
        await deleteStorageIfExists(ctx, photoId);
      }
      return { rentalId: existing._id, created: false };
    }

    const [user, equipment] = await Promise.all([
      ctx.db.get("users", args.userId),
      ctx.db.get("equipment", args.equipmentId),
    ]);
    if (user === null) {
      throw new Error(`Seed rental user not found: ${args.userId}`);
    }
    if (equipment === null) {
      throw new Error(`Seed rental equipment not found: ${args.equipmentId}`);
    }

    const rentalId = await ctx.db.insert("rentals", {
      userId: args.userId,
      equipmentId: args.equipmentId,
      state: args.state,
      reservedStart: args.reservedStart,
      reservedEnd: args.reservedEnd,
      pricePerHour: args.pricePerHour,
      referenceNumber: args.referenceNumber,
      number: args.number,
      ...(args.actualStart !== undefined ? { actualStart: args.actualStart } : {}),
      ...(args.actualEnd !== undefined ? { actualEnd: args.actualEnd } : {}),
      ...(args.amount !== undefined ? { amount: args.amount } : {}),
      ...(args.overdueSince !== undefined ? { overdueSince: args.overdueSince } : {}),
      ...(args.paymentStatus !== undefined ? { paymentStatus: args.paymentStatus } : {}),
      ...(args.paymentMethod !== undefined ? { paymentMethod: args.paymentMethod } : {}),
      ...(args.paidAt !== undefined ? { paidAt: args.paidAt } : {}),
      ...(args.returnPhotoIds !== undefined
        ? { returnPhotoIds: args.returnPhotoIds }
        : {}),
      ...(args.closeNote !== undefined ? { closeNote: args.closeNote } : {}),
      ...(args.closedBy !== undefined ? { closedBy: args.closedBy } : {}),
      ...(args.cancelReason !== undefined ? { cancelReason: args.cancelReason } : {}),
    });

    return { rentalId, created: true };
  },
});

/** Seeds one expired-reservation notification for the rental, unless it already has one. */
export const seedNotificationItem = internalMutation({
  args: { referenceNumber: v.string() },
  returns: v.object({ created: v.boolean() }),
  handler: async (ctx, args) => {
    const rental = await ctx.db
      .query("rentals")
      .withIndex("by_referenceNumber", (q) => q.eq("referenceNumber", args.referenceNumber))
      .unique();
    if (rental === null) {
      return { created: false };
    }
    const existing = await ctx.db
      .query("notifications")
      .withIndex("by_user", (q) => q.eq("userId", rental.userId))
      .take(200);
    if (existing.some((n) => n.rentalId === rental._id && n.type === "reservation_expired")) {
      return { created: false };
    }
    const equipment = await ctx.db.get("equipment", rental.equipmentId);
    await notify(ctx, {
      userId: rental.userId,
      type: "reservation_expired",
      rentalId: rental._id,
      params: {
        equipmentName: equipment?.name ?? "Oprema",
        reservedStart: rental.reservedStart,
        reservedEnd: rental.reservedEnd,
        nowMs: Date.now(),
      },
    });
    return { created: true };
  },
});

/** Seeds one inspection row for an equipment item unless a matching outcome and note already exists. */
export const seedInspectionItem = internalMutation({
  args: {
    equipmentId: v.id("equipment"),
    outcome: inspectionOutcomeValidator,
    note: v.optional(v.string()),
    adminId: v.id("users"),
  },
  returns: v.object({ created: v.boolean() }),
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("inspections")
      .withIndex("by_equipment", (q) => q.eq("equipmentId", args.equipmentId))
      .take(50);
    if (existing.some((row) => row.outcome === args.outcome && row.note === args.note)) {
      return { created: false };
    }
    await ctx.db.insert("inspections", {
      equipmentId: args.equipmentId,
      outcome: args.outcome,
      ...(args.note !== undefined ? { note: args.note } : {}),
      adminId: args.adminId,
    });
    return { created: true };
  },
});

/** Idempotently inserts a seeded problem report by rental reference and description. */
export const seedProblemReportItem = internalMutation({
  args: {
    userId: v.id("users"),
    equipmentId: v.id("equipment"),
    rentalReferenceNumber: v.string(),
    previousRentalReferenceNumber: v.optional(v.string()),
    description: v.string(),
    photoId: v.id("_storage"),
    source: problemReportSourceValidator,
    status: problemReportStatusValidator,
    decision: v.optional(problemReportDecisionValidator),
    processedBy: v.optional(v.id("users")),
    processedAt: v.optional(v.number()),
  },
  returns: v.object({ created: v.boolean() }),
  handler: async (ctx, args) => {
    const rental = await ctx.db
      .query("rentals")
      .withIndex("by_referenceNumber", (q) => q.eq("referenceNumber", args.rentalReferenceNumber))
      .unique();
    if (rental === null) {
      await deleteStorageIfExists(ctx, args.photoId);
      throw new Error(`Seed problem report rental not found: ${args.rentalReferenceNumber}`);
    }

    const existing = await ctx.db
      .query("problemReports")
      .withIndex("by_rental", (q) => q.eq("rentalId", rental._id))
      .take(50);
    if (existing.some((row) => row.description === args.description)) {
      await deleteStorageIfExists(ctx, args.photoId);
      return { created: false };
    }

    let previousRentalId: Id<"rentals"> | undefined;
    if (args.previousRentalReferenceNumber !== undefined) {
      const previousRental = await ctx.db
        .query("rentals")
        .withIndex("by_referenceNumber", (q) =>
          q.eq("referenceNumber", args.previousRentalReferenceNumber!),
        )
        .unique();
      if (previousRental === null) {
        await deleteStorageIfExists(ctx, args.photoId);
        throw new Error(
          `Seed previous rental not found: ${args.previousRentalReferenceNumber}`,
        );
      }
      previousRentalId = previousRental._id;
    }

    await ctx.db.insert("problemReports", {
      userId: args.userId,
      equipmentId: args.equipmentId,
      rentalId: rental._id,
      ...(previousRentalId !== undefined ? { previousRentalId } : {}),
      description: args.description,
      photoId: args.photoId,
      source: args.source,
      status: args.status,
      ...(args.decision !== undefined ? { decision: args.decision } : {}),
      ...(args.processedBy !== undefined ? { processedBy: args.processedBy } : {}),
      ...(args.processedAt !== undefined ? { processedAt: args.processedAt } : {}),
    });
    return { created: true };
  },
});

/** Idempotently seeds dev users, pickup point, 12 equipment items, 10 rental scenarios, and S7 lifecycle fixtures. */
export const seedDev = internalAction({
  args: { reset: v.optional(v.boolean()) },
  returns: v.object({
    adminCreated: v.boolean(),
    usersCreated: v.number(),
    equipmentCreated: v.number(),
    pickupPointCreated: v.boolean(),
    rentalsCreated: v.number(),
    notificationsCreated: v.number(),
    inspectionsCreated: v.number(),
    problemReportsCreated: v.number(),
  }),
  handler: async (ctx, args) => {
    if (args.reset) {
      const resetResult: null = await ctx.runMutation(internal.seed.resetDevData, {});
      void resetResult;
    }

    const adminResult: { userId: Id<"users">; created: boolean } = await ctx.runMutation(
      internal.seed.upsertSeedUser,
      SEED_ADMIN,
    );

    let usersCreated = 0;
    for (const user of SEED_USERS) {
      const res: { userId: Id<"users">; created: boolean } = await ctx.runMutation(
        internal.seed.upsertSeedUser,
        user,
      );
      if (res.created) {
        usersCreated++;
      }
    }

    const pickupResult: { pickupPointId: Id<"pickupPoints">; created: boolean } =
      await ctx.runMutation(internal.seed.upsertPickupPoint, SEED_PICKUP_POINT);

    const existingQrCodes: string[] = await ctx.runQuery(
      internal.seed.existingEquipmentQrCodes,
      { qrCodes: SEED_EQUIPMENT.map((item) => item.qrCode) },
    );
    const existingQrSet = new Set(existingQrCodes);

    const now = Date.now();
    const todayStart = belgradeDayStart(now);
    let equipmentCreated = 0;

    for (const item of SEED_EQUIPMENT) {
      if (existingQrSet.has(item.qrCode)) {
        continue;
      }

      const pngBytes = seedEquipmentPngBytes(item.type);
      const photoId = await ctx.storage.store(new Blob([pngBytes], { type: "image/png" }));
      const targetDueAt = addCalendarDays(todayStart, item.dueOffsetDays);
      const lastInspectionAt = addCalendarDays(targetDueAt, -item.inspectionPeriodDays);
      const inspectionDueAt = computeInspectionDueAt(
        lastInspectionAt,
        item.inspectionPeriodDays,
      );

      const eqResult: { equipmentId: Id<"equipment">; created: boolean } =
        await ctx.runMutation(internal.seed.seedEquipmentItem, {
          name: item.name,
          type: item.type,
          description: item.description,
          pricePerHour: item.pricePerHour,
          inspectionPeriodDays: item.inspectionPeriodDays,
          photoId,
          status: item.status,
          qrCode: item.qrCode,
          lastInspectionAt,
          inspectionDueAt,
          adminId: adminResult.userId,
          ...(item.statusChangeReason !== undefined
            ? { statusChangeReason: item.statusChangeReason }
            : {}),
        });
      if (eqResult.created) {
        equipmentCreated++;
      }
    }

    const rentalEquipmentQrs = [
      "bumerang:eq:seed000000000001",
      "bumerang:eq:seed000000000002",
      "bumerang:eq:seed000000000003",
      "bumerang:eq:seed000000000006",
      "bumerang:eq:seed000000000008",
      "bumerang:eq:seed000000000011",
    ];
    const rentalUsernames = ["marko_p", "ivana_i", "jelena_j"];
    const lookup: {
      equipment: Array<{
        qrCode: string;
        equipmentId: Id<"equipment">;
        pricePerHour: number;
      }>;
      users: Array<{ username: string; userId: Id<"users"> }>;
    } = await ctx.runQuery(internal.seed.lookupSeedEquipmentAndUsers, {
      qrCodes: rentalEquipmentQrs,
      usernames: rentalUsernames,
    });

    const equipmentByQr = new Map(lookup.equipment.map((eq) => [eq.qrCode, eq]));
    const userIdByUsername = new Map(lookup.users.map((u) => [u.username, u.userId]));

    const requireEq = (qrCode: string) => {
      const match = equipmentByQr.get(qrCode);
      if (!match) {
        throw new Error(`Missing seeded equipment for rental scenario: ${qrCode}`);
      }
      return match;
    };
    const requireUser = (username: string) => {
      const userId = userIdByUsername.get(username);
      if (!userId) {
        throw new Error(`Missing seeded user for rental scenario: ${username}`);
      }
      return userId;
    };

    const sony = requireEq("bumerang:eq:seed000000000001");
    const canon = requireEq("bumerang:eq:seed000000000002");
    const rode = requireEq("bumerang:eq:seed000000000003");
    const lenovo = requireEq("bumerang:eq:seed000000000006");
    const manfrotto = requireEq("bumerang:eq:seed000000000008");
    const shureMv7 = requireEq("bumerang:eq:seed000000000011");
    const markoId = requireUser("marko_p");
    const ivanaId = requireUser("ivana_i");
    const jelenaId = requireUser("jelena_j");

    const todayDate = belgradeDateOf(now);
    const nextWorkDate = belgradeDateOf(nextWorkingDayStart(todayStart));
    const prevWorkDate = belgradeDateOf(previousWorkingDayStart(todayStart));

    const twoWorkDaysAgo = previousWorkingDayStart(previousWorkingDayStart(todayStart));
    const fourWorkDaysAgo = previousWorkingDayStart(
      previousWorkingDayStart(previousWorkingDayStart(previousWorkingDayStart(todayStart))),
    );
    const threeWorkDaysAhead = nextWorkingDayStart(
      nextWorkingDayStart(nextWorkingDayStart(todayStart)),
    );

    const returnedDate = belgradeDateOf(twoWorkDaysAgo);
    const returnedStart = slotToMs(returnedDate, 9, 0);
    const returnedReservedEnd = slotToMs(returnedDate, 11, 0);
    const returnedActualEnd = slotToMs(returnedDate, 11, 10);
    const returnedAmount = calculateRentalAmount(
      sony.pricePerHour,
      returnedStart,
      returnedActualEnd,
    ).amount;
    const returnedPaidAt = slotToMs(returnedDate, 12, 0);

    const closedDate = belgradeDateOf(fourWorkDaysAgo);
    const closedStart = slotToMs(closedDate, 12, 0);
    const closedReservedEnd = slotToMs(closedDate, 14, 0);
    const closedActualEnd = slotToMs(closedDate, 15, 30);
    const closedAmount = calculateRentalAmount(
      canon.pricePerHour,
      closedStart,
      closedActualEnd,
    ).amount;
    const closedPaidAt = slotToMs(belgradeDateOf(addCalendarDays(fourWorkDaysAgo, 1)), 9, 0);

    const cancelledDate = belgradeDateOf(threeWorkDaysAhead);
    const cancelledStart = slotToMs(cancelledDate, 16, 0);
    const cancelledEnd = slotToMs(cancelledDate, 18, 0);

    const expiredStart = slotToMs(returnedDate, 15, 0);
    const expiredEnd = slotToMs(returnedDate, 17, 0);

    const returnPhotoBytes = seedEquipmentPngBytes("camera");
    const returnPhotoIds: Id<"_storage">[] = [
      await ctx.storage.store(new Blob([returnPhotoBytes], { type: "image/png" })),
      await ctx.storage.store(new Blob([returnPhotoBytes], { type: "image/png" })),
    ];

    const earlyToday = isWorkingDay(todayDate) && now > slotToMs(todayDate, 9, 0);
    const earlyDate = earlyToday ? todayDate : prevWorkDate;
    const earlyStart = slotToMs(earlyDate, earlyToday ? 8 : 9, 0);
    const earlyReservedEnd = slotToMs(earlyDate, 12, 0);
    const earlyActualEnd = slotToMs(earlyDate, earlyToday ? 9 : 10, 0);
    const earlyAmount = calculateRentalAmount(
      canon.pricePerHour,
      earlyStart,
      earlyActualEnd,
    ).amount;

    const overdueStart = slotToMs(prevWorkDate, 10, 0);
    const overdueEnd = slotToMs(prevWorkDate, 14, 0);

    const tenDaysAgo = addCalendarDays(todayStart, -10);
    const oldUnpaidDayStart = isWorkingDay(tenDaysAgo)
      ? tenDaysAgo
      : previousWorkingDayStart(tenDaysAgo);
    const oldUnpaidDate = belgradeDateOf(oldUnpaidDayStart);
    const oldUnpaidStart = slotToMs(oldUnpaidDate, 10, 0);
    const oldUnpaidEnd = slotToMs(oldUnpaidDate, 12, 0);
    const oldUnpaidAmount = calculateRentalAmount(
      manfrotto.pricePerHour,
      oldUnpaidStart,
      oldUnpaidEnd,
    ).amount;

    const rentalScenarios = [
      {
        userId: markoId,
        equipmentId: sony.equipmentId,
        state: "reserved" as const,
        reservedStart: slotToMs(nextWorkDate, 10, 0),
        reservedEnd: slotToMs(nextWorkDate, 13, 0),
        pricePerHour: sony.pricePerHour,
        referenceNumber: formatReferenceNumber(2026, 9001),
        number: 9001,
      },
      {
        userId: ivanaId,
        equipmentId: sony.equipmentId,
        state: "reserved" as const,
        reservedStart: slotToMs(nextWorkDate, 15, 0),
        reservedEnd: slotToMs(nextWorkDate, 17, 0),
        pricePerHour: sony.pricePerHour,
        referenceNumber: formatReferenceNumber(2026, 9002),
        number: 9002,
      },
      {
        userId: jelenaId,
        equipmentId: canon.equipmentId,
        state: "completed" as const,
        reservedStart: earlyStart,
        reservedEnd: earlyReservedEnd,
        pricePerHour: canon.pricePerHour,
        referenceNumber: formatReferenceNumber(2026, 9003),
        number: 9003,
        actualStart: earlyStart,
        actualEnd: earlyActualEnd,
        amount: earlyAmount,
        paymentStatus: "unpaid" as const,
      },
      {
        userId: ivanaId,
        equipmentId: rode.equipmentId,
        state: "active" as const,
        reservedStart: overdueStart,
        reservedEnd: overdueEnd,
        pricePerHour: rode.pricePerHour,
        referenceNumber: formatReferenceNumber(2026, 9004),
        number: 9004,
        actualStart: overdueStart,
        overdueSince: overdueEnd,
      },
      {
        userId: markoId,
        equipmentId: rode.equipmentId,
        state: "reserved" as const,
        reservedStart: slotToMs(nextWorkDate, 9, 0),
        reservedEnd: slotToMs(nextWorkDate, 11, 0),
        pricePerHour: rode.pricePerHour,
        referenceNumber: formatReferenceNumber(2026, 9005),
        number: 9005,
      },
      {
        userId: jelenaId,
        equipmentId: manfrotto.equipmentId,
        state: "completed" as const,
        reservedStart: oldUnpaidStart,
        reservedEnd: oldUnpaidEnd,
        pricePerHour: manfrotto.pricePerHour,
        referenceNumber: formatReferenceNumber(2026, 9006),
        number: 9006,
        actualStart: oldUnpaidStart,
        actualEnd: oldUnpaidEnd,
        amount: oldUnpaidAmount,
        paymentStatus: "unpaid" as const,
      },
      {
        userId: markoId,
        equipmentId: sony.equipmentId,
        state: "completed" as const,
        reservedStart: returnedStart,
        reservedEnd: returnedReservedEnd,
        pricePerHour: sony.pricePerHour,
        referenceNumber: formatReferenceNumber(2026, 9007),
        number: 9007,
        actualStart: returnedStart,
        actualEnd: returnedActualEnd,
        amount: returnedAmount,
        paymentStatus: "paid" as const,
        paymentMethod: "card" as const,
        paidAt: returnedPaidAt,
        returnPhotoIds,
      },
      {
        userId: ivanaId,
        equipmentId: canon.equipmentId,
        state: "closed" as const,
        reservedStart: closedStart,
        reservedEnd: closedReservedEnd,
        pricePerHour: canon.pricePerHour,
        referenceNumber: formatReferenceNumber(2026, 9008),
        number: 9008,
        actualStart: closedStart,
        actualEnd: closedActualEnd,
        amount: closedAmount,
        paymentStatus: "paid" as const,
        paymentMethod: "invoice" as const,
        paidAt: closedPaidAt,
        closeNote:
          "Oprema je vraćena 90 minuta posle rezervisanog termina; uplata je evidentirana po predračunu.",
        closedBy: adminResult.userId,
      },
      {
        userId: jelenaId,
        equipmentId: shureMv7.equipmentId,
        state: "cancelled" as const,
        reservedStart: cancelledStart,
        reservedEnd: cancelledEnd,
        pricePerHour: shureMv7.pricePerHour,
        referenceNumber: formatReferenceNumber(2026, 9009),
        number: 9009,
        cancelReason: "user" as const,
      },
      {
        userId: markoId,
        equipmentId: lenovo.equipmentId,
        state: "expired" as const,
        reservedStart: expiredStart,
        reservedEnd: expiredEnd,
        pricePerHour: lenovo.pricePerHour,
        referenceNumber: formatReferenceNumber(2026, 9010),
        number: 9010,
      },
    ];

    let rentalsCreated = 0;
    for (const scenario of rentalScenarios) {
      const res: { rentalId: Id<"rentals">; created: boolean } = await ctx.runMutation(
        internal.seed.seedRentalItem,
        scenario,
      );
      if (res.created) {
        rentalsCreated++;
      }
    }

    const notificationResult: { created: boolean } = await ctx.runMutation(
      internal.seed.seedNotificationItem,
      { referenceNumber: formatReferenceNumber(2026, 9010) },
    );

    const canonInspectionResult: { created: boolean } = await ctx.runMutation(
      internal.seed.seedInspectionItem,
      {
        equipmentId: canon.equipmentId,
        outcome: "ok",
        note: "Oprema je na mestu, ispravna, baterije i SD kartice su u torbi.",
        adminId: adminResult.userId,
      },
    );

    const reportPhotoBytesCamera = seedEquipmentPngBytes("camera");
    const reportPhotoBytesTripod = seedEquipmentPngBytes("tripod");
    const reportScenarios = [
      {
        userId: markoId,
        equipmentId: sony.equipmentId,
        rentalReferenceNumber: formatReferenceNumber(2026, 9001),
        previousRentalReferenceNumber: formatReferenceNumber(2026, 9007),
        description:
          "Poklopac baterije se klima i objektiv ima tragove prašine pre preuzimanja.",
        photoBytes: reportPhotoBytesCamera,
        source: "reservation" as const,
        status: "new" as const,
      },
      {
        userId: jelenaId,
        equipmentId: canon.equipmentId,
        rentalReferenceNumber: formatReferenceNumber(2026, 9003),
        description: "Druga baterija se ispraznila posle dvadeset minuta snimanja.",
        photoBytes: reportPhotoBytesCamera,
        source: "completed" as const,
        status: "new" as const,
      },
      {
        userId: jelenaId,
        equipmentId: manfrotto.equipmentId,
        rentalReferenceNumber: formatReferenceNumber(2026, 9006),
        description: "Mala ogrebotina na nozi stativa, ne utiče na stabilnost pri radu.",
        photoBytes: reportPhotoBytesTripod,
        source: "completed" as const,
        status: "processed" as const,
        decision: "no_action" as const,
        processedBy: adminResult.userId,
        processedAt: slotToMs(oldUnpaidDate, 14, 0),
      },
    ];

    let problemReportsCreated = 0;
    for (const report of reportScenarios) {
      const { photoBytes, ...reportArgs } = report;
      const photoId = await ctx.storage.store(new Blob([photoBytes], { type: "image/png" }));
      const res: { created: boolean } = await ctx.runMutation(
        internal.seed.seedProblemReportItem,
        {
          ...reportArgs,
          photoId,
        },
      );
      if (res.created) {
        problemReportsCreated++;
      }
    }

    return {
      adminCreated: adminResult.created,
      usersCreated,
      equipmentCreated,
      pickupPointCreated: pickupResult.created,
      rentalsCreated,
      notificationsCreated: notificationResult.created ? 1 : 0,
      inspectionsCreated: canonInspectionResult.created ? 1 : 0,
      problemReportsCreated,
    };
  },
});
