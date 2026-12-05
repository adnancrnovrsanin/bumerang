import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import { components } from "./_generated/api";
import { internalMutation, query } from "./_generated/server";
import { roleValidator } from "./schema";

/**
 * Called by Convex Auth the first time it sees an account created through a
 * sign-in method. Accounts made that way are regular users; administrators
 * are only created by `internal.seed.createAdmin`.
 */
export const createUser = internalMutation({
  args: {
    method: v.object({
      name: v.literal("usernamePassword"),
      profile: v.object({}),
    }),
  },
  returns: v.id("users"),
  handler: async (ctx) => {
    return await ctx.db.insert("users", { role: "user" });
  },
});

/** The signed-in user, or null when signed out. */
export const viewer = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      id: v.id("users"),
      username: v.union(v.string(), v.null()),
      role: roleValidator,
      firstName: v.optional(v.string()),
      lastName: v.optional(v.string()),
    }),
  ),
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) {
      return null;
    }
    const user = await ctx.db.get("users", userId);
    if (user === null) {
      return null;
    }
    const username = await ctx.runQuery(
      components.authUsername.public.getUsername,
      { userId },
    );
    return {
      id: user._id,
      username,
      role: user.role,
      firstName: user.firstName,
      lastName: user.lastName,
    };
  },
});
