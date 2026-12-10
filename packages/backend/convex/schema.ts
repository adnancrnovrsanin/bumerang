import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

// Spec references ("assumption N", "constraint N") point to
// docs/Zadatak1_analiza_zahteva.md. Times are Unix milliseconds (UTC); the
// 08:00-20:00 working-day rules use Europe/Belgrade and live in functions.
// Money is whole dinars.

export const roleValidator = v.union(v.literal("admin"), v.literal("user"));

export const equipmentTypeValidator = v.union(
  v.literal("camera"),
  v.literal("microphone"),
  v.literal("laptop"),
  v.literal("projector"),
  v.literal("tripod"),
  v.literal("other"),
);

// Constraint 10. Being rented out is not a status; it is read from rentals.
export const equipmentStatusValidator = v.union(
  v.literal("available"),
  v.literal("maintenance"),
  v.literal("excluded"),
);

// Constraint 9: a reservation and its rental are one item that changes state.
// reserved -> active | cancelled | expired; active -> completed | closed.
export const rentalStateValidator = v.union(
  v.literal("reserved"),
  v.literal("active"),
  v.literal("completed"),
  v.literal("closed"),
  v.literal("cancelled"),
  v.literal("expired"),
);

export const cancelReasonValidator = v.union(
  // The user cancelled it.
  v.literal("user"),
  // The admin sent the equipment to maintenance or excluded it (assumption 30).
  v.literal("equipment_withdrawn"),
  // The predecessor kept the equipment into this slot (assumption 10).
  v.literal("not_returned"),
);

// Constraint 14.
export const paymentStatusValidator = v.union(
  v.literal("unpaid"),
  v.literal("paid"),
);

export const paymentMethodValidator = v.union(
  // Stripe test mode (assumption 24).
  v.literal("card"),
  // Pro forma invoice with NBS IPS QR, recorded by an admin (assumption 26).
  v.literal("invoice"),
  // A 0 din rental is marked paid at once (assumption 23).
  v.literal("none"),
);

export const inspectionOutcomeValidator = v.union(
  v.literal("ok"),
  v.literal("maintenance"),
  v.literal("excluded"),
);

// Constraint 11.
export const problemReportStatusValidator = v.union(
  v.literal("new"),
  v.literal("processed"),
);

export const problemReportSourceValidator = v.union(
  v.literal("reservation"),
  v.literal("active"),
  v.literal("completed"),
  v.literal("closed"),
);

export const problemReportDecisionValidator = v.union(
  v.literal("no_action"),
  v.literal("maintenance"),
  v.literal("excluded"),
);

// The full list is in the Obaveštenja feature description.
export const notificationTypeValidator = v.union(
  v.literal("rental_started"),
  v.literal("rental_completed"),
  v.literal("pickup_available"),
  v.literal("end_reminder"),
  v.literal("overdue"),
  v.literal("predecessor_late"),
  v.literal("predecessor_returned"),
  v.literal("payment_received"),
  v.literal("payment_reminder"),
  v.literal("reservation_expired"),
  v.literal("reservation_cancelled"),
  v.literal("rental_closed"),
);

export default defineSchema({
  // The username lives in the Convex Auth username component and the password
  // hash in the password component. This table keeps only app data.
  users: defineTable({
    // "admin" uses the web app, "user" the mobile app (spec, assumption 7).
    role: roleValidator,
    firstName: v.string(),
    lastName: v.string(),
    email: v.string(),
    phone: v.string(),
    username: v.string(),
    searchText: v.string(),
  })
    // Emails are unique across accounts (assumption 39).
    .index("by_email", ["email"])
    .searchIndex("search_user", {
      searchField: "searchText",
      filterFields: ["role"],
    }),

  // One physical unit per row (assumption 28). Never deleted (assumption 31).
  equipment: defineTable({
    name: v.string(),
    type: equipmentTypeValidator,
    description: v.string(),
    // Current price; rentals keep the price from when they were booked.
    pricePerHour: v.number(),
    // 7 to 365 days (assumption 33).
    inspectionPeriodDays: v.number(),
    photoId: v.id("_storage"),
    status: equipmentStatusValidator,
    // Payload of the QR sticker on the device (assumption 29).
    qrCode: v.string(),
    // Last inspection, or when the equipment was added.
    lastInspectionAt: v.number(),
    // lastInspectionAt + inspectionPeriodDays, kept in sync so the admin's
    // due list is an index range instead of a scan.
    inspectionDueAt: v.number(),
  })
    .index("by_name", ["name"])
    .index("by_status", ["status"])
    .index("by_type_and_status", ["type", "status"])
    .index("by_qrCode", ["qrCode"])
    .index("by_status_and_inspectionDueAt", ["status", "inspectionDueAt"])
    .searchIndex("search_name", {
      searchField: "name",
      filterFields: ["status", "type"],
    }),

  // Status history; the first row is written when the equipment is added
  // (assumption 32).
  equipmentStatusChanges: defineTable({
    equipmentId: v.id("equipment"),
    // Absent on the first row.
    fromStatus: v.optional(equipmentStatusValidator),
    toStatus: equipmentStatusValidator,
    // 5 to 200 characters (constraint 12).
    reason: v.string(),
    adminId: v.id("users"),
    // Set when the change came from a problem report decision.
    problemReportId: v.optional(v.id("problemReports")),
    // Set when the change came from an inspection outcome.
    inspectionId: v.optional(v.id("inspections")),
    // Set when the change came from a rental lifecycle event.
    rentalId: v.optional(v.id("rentals")),
  }).index("by_equipment", ["equipmentId"]),

  // Regular inspections (assumptions 33, 34).
  inspections: defineTable({
    equipmentId: v.id("equipment"),
    outcome: inspectionOutcomeValidator,
    // Up to 200 characters; 5 to 200 when the outcome is not "ok".
    note: v.optional(v.string()),
    adminId: v.id("users"),
  }).index("by_equipment", ["equipmentId"]),

  // A reservation and the rental it becomes (constraint 9).
  rentals: defineTable({
    userId: v.id("users"),
    // Changes when the user swaps to another unit (assumption 7).
    equipmentId: v.id("equipment"),
    state: rentalStateValidator,
    // Booked slot, whole hours. Extension moves reservedEnd (assumption 16).
    reservedStart: v.number(),
    reservedEnd: v.number(),
    // Price at booking or at swap time (assumption 19).
    pricePerHour: v.number(),
    // Pro forma "poziv na broj", model 97, unique per rental (assumption 25).
    referenceNumber: v.string(),
    // Monotonic human-facing rental number allocated via counters.
    number: v.number(),

    // Notification and reminder timestamps.
    pickupNotifiedAt: v.optional(v.number()),
    lateWarnedAt: v.optional(v.number()),
    predecessorReturnedNotifiedAt: v.optional(v.number()),
    endReminderSentAt: v.optional(v.number()),
    overdueSince: v.optional(v.number()),
    lastOverdueReminderAt: v.optional(v.number()),
    paymentReminderSentAt: v.optional(v.number()),

    // Set when cancelled.
    cancelReason: v.optional(cancelReasonValidator),

    // Server time of pickup and of return or admin close (constraint 4).
    actualStart: v.optional(v.number()),
    actualEnd: v.optional(v.number()),
    // Final amount, set on completion or close (assumption 18).
    amount: v.optional(v.number()),
    // 1 to 3 camera photos taken at return (assumption 14).
    returnPhotoIds: v.optional(v.array(v.id("_storage"))),

    // Admin close of an overdue rental (assumption 37).
    closeNote: v.optional(v.string()),
    closedBy: v.optional(v.id("users")),

    // Set once the rental is completed or closed (constraint 14).
    paymentStatus: v.optional(paymentStatusValidator),
    paymentMethod: v.optional(paymentMethodValidator),
    // Card: when Stripe confirmed. Invoice: the payment date the admin entered.
    paidAt: v.optional(v.number()),
    // Admin who recorded an invoice payment.
    paymentRecordedBy: v.optional(v.id("users")),
    stripeCheckoutSessionId: v.optional(v.string()),
  })
    // Overlap checks and per-equipment calendars.
    .index("by_equipment_and_reservedStart", ["equipmentId", "reservedStart"])
    .index("by_equipment_and_state", ["equipmentId", "state"])
    // Admin calendar across all equipment.
    .index("by_reservedStart", ["reservedStart"])
    .index("by_state_and_reservedStart", ["state", "reservedStart"])
    // My reservations, active rentals and history.
    .index("by_user_and_state_and_reservedStart", [
      "userId",
      "state",
      "reservedStart",
    ])
    // Expiring reservations and overdue rentals.
    .index("by_state_and_reservedEnd", ["state", "reservedEnd"])
    .index("by_state_and_overdueSince", ["state", "overdueSince"])
    // Unpaid rentals by age (payment reminder on day 5, block after day 7).
    .index("by_paymentStatus_and_actualEnd", ["paymentStatus", "actualEnd"])
    .index("by_user_and_paymentStatus_and_actualEnd", [
      "userId",
      "paymentStatus",
      "actualEnd",
    ])
    .index("by_referenceNumber", ["referenceNumber"])
    .index("by_stripeCheckoutSessionId", ["stripeCheckoutSessionId"]),

  // Assumptions 17, 35. Reports never change equipment status by themselves.
  problemReports: defineTable({
    userId: v.id("users"),
    equipmentId: v.id("equipment"),
    // The rental or reservation it was filed from.
    rentalId: v.id("rentals"),
    // For a report filed before pickup: the predecessor's rental.
    previousRentalId: v.optional(v.id("rentals")),
    // 10 to 300 characters.
    description: v.string(),
    photoId: v.id("_storage"),
    // Which rental state the report was filed from (S7).
    source: v.optional(problemReportSourceValidator),
    status: problemReportStatusValidator,
    decision: v.optional(problemReportDecisionValidator),
    processedBy: v.optional(v.id("users")),
    processedAt: v.optional(v.number()),
  })
    .index("by_status", ["status"])
    .index("by_equipment", ["equipmentId"])
    .index("by_equipment_and_status", ["equipmentId", "status"])
    .index("by_rental", ["rentalId"])
    .index("by_previousRental", ["previousRentalId"]),

  // In-app notification list; each one is also sent as a push when the user
  // allowed it (assumption 43).
  notifications: defineTable({
    userId: v.id("users"),
    type: notificationTypeValidator,
    title: v.string(),
    body: v.string(),
    rentalId: v.optional(v.id("rentals")),
    // Absent while unread.
    readAt: v.optional(v.number()),
  })
    // Newest first via _creationTime.
    .index("by_user", ["userId"])
    // Unread count.
    .index("by_user_and_readAt", ["userId", "readAt"]),

  // Expo push tokens, one row per device.
  pushTokens: defineTable({
    userId: v.id("users"),
    token: v.string(),
    platform: v.union(v.literal("ios"), v.literal("android")),
    updatedAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_token", ["token"]),

  // Atomic named counters (e.g. rental sequence numbers).
  counters: defineTable({
    name: v.string(),
    value: v.number(),
  }).index("by_name", ["name"]),

  // The single pickup and return point and its permanent QR code
  // (assumptions 12, 29). Part of the seed data.
  pickupPoints: defineTable({
    name: v.string(),
    qrCode: v.string(),
  }).index("by_qrCode", ["qrCode"]),
});
