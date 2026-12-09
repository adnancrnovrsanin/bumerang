import { v } from "convex/values";
import { query } from "./_generated/server";
import { requireAdmin } from "./lib/auth";

/** Load the single pickup and return point for the admin QR print page. */
export const get = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      _id: v.id("pickupPoints"),
      name: v.string(),
      qrCode: v.string(),
    }),
  ),
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const point = await ctx.db.query("pickupPoints").first();
    if (point === null) {
      return null;
    }
    return {
      _id: point._id,
      name: point.name,
      qrCode: point.qrCode,
    };
  },
});
