import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { requireUser } from "./lib/auth";
import { appError } from "./lib/convexErrors";
import { notificationTypeValidator } from "./schema";

const UNREAD_COUNT_CAP = 100;

const notificationTargetValidator = v.union(
  v.null(),
  v.object({ kind: v.literal("reservation"), rentalId: v.id("rentals") }),
  v.object({ kind: v.literal("active"), rentalId: v.id("rentals") }),
  v.object({ kind: v.literal("history") }),
);

const notificationItemValidator = v.object({
  _id: v.id("notifications"),
  _creationTime: v.number(),
  type: notificationTypeValidator,
  title: v.string(),
  body: v.string(),
  isRead: v.boolean(),
  target: notificationTargetValidator,
});

function targetFor(rental: Doc<"rentals"> | null) {
  if (rental === null) return null;
  switch (rental.state) {
    case "reserved":
      return { kind: "reservation" as const, rentalId: rental._id };
    case "completed":
    case "closed":
    case "cancelled":
    case "expired":
      return { kind: "history" as const };
    case "active":
      return { kind: "active" as const, rentalId: rental._id };
  }
}

/** The signed-in user's Obaveštenja, newest first, with a tap target from the rental's current state. */
export const list = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(notificationItemValidator),
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const result = await ctx.db
      .query("notifications")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .order("desc")
      .paginate(args.paginationOpts);

    const page = await Promise.all(
      result.page.map(async (n) => {
        const rental = n.rentalId === undefined ? null : await ctx.db.get("rentals", n.rentalId);
        return {
          _id: n._id,
          _creationTime: n._creationTime,
          type: n.type,
          title: n.title,
          body: n.body,
          isRead: n.readAt !== undefined,
          target: targetFor(rental),
        };
      }),
    );
    return { ...result, page };
  },
});

/** Unread count for the tab badge, capped at 100. */
export const unreadCount = query({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const unread = await ctx.db
      .query("notifications")
      .withIndex("by_user_and_readAt", (q) => q.eq("userId", user._id).eq("readAt", undefined))
      .take(UNREAD_COUNT_CAP);
    return unread.length;
  },
});

/** Marks one of the user's notifications read. Idempotent: an already read one keeps its `readAt`. */
export const markRead = mutation({
  args: { notificationId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const id = ctx.db.normalizeId("notifications", args.notificationId);
    const notification = id === null ? null : await ctx.db.get("notifications", id);
    if (notification === null || notification.userId !== user._id) {
      throw appError("NOT_FOUND", "Obaveštenje nije pronađeno.");
    }
    if (notification.readAt === undefined) {
      await ctx.db.patch("notifications", notification._id, { readAt: Date.now() });
    }
    return null;
  },
});
