import { v } from "convex/values";
import { mutation } from "./_generated/server";
import { requireUser } from "./lib/auth";

/** Returns the authoritative server UTC timestamp for a signed-in user without writing anything. */
export const now = mutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    await requireUser(ctx);
    return Date.now();
  },
});
