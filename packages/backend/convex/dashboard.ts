import { v } from "convex/values";
import { query } from "./_generated/server";
import { requireAdmin } from "./lib/auth";

const COUNTER_SCAN_LIMIT = 500;

/** Returns admin dashboard badge counts for due inspections, new reports, and overdue rentals. */
export const counters = query({
  args: {
    todayStartMs: v.number(),
  },
  returns: v.object({
    inspectionsDue: v.number(),
    newReports: v.number(),
    overdueRentals: v.number(),
  }),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);

    const [dueEquipment, newReports, overdueRentals] = await Promise.all([
      ctx.db
        .query("equipment")
        .withIndex("by_status_and_inspectionDueAt", (q) =>
          q.eq("status", "available").lte("inspectionDueAt", args.todayStartMs),
        )
        .take(COUNTER_SCAN_LIMIT),
      ctx.db
        .query("problemReports")
        .withIndex("by_status", (q) => q.eq("status", "new"))
        .take(COUNTER_SCAN_LIMIT),
      ctx.db
        .query("rentals")
        .withIndex("by_state_and_overdueSince", (q) =>
          q.eq("state", "active").gt("overdueSince", 0),
        )
        .take(COUNTER_SCAN_LIMIT),
    ]);

    return {
      inspectionsDue: dueEquipment.length,
      newReports: newReports.length,
      overdueRentals: overdueRentals.length,
    };
  },
});
