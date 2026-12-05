import { v } from "convex/values";
import { components } from "./_generated/api";
import { internalMutation } from "./_generated/server";
import { createPasswordAccount, setAccountPassword } from "./lib/accounts";

/**
 * Create an administrator account, or reset the password of an existing one.
 *
 * Administrators can't register (spec, assumption 40), so their accounts are
 * created here. This is an internal mutation: only the CLI and the dashboard
 * can run it, never a client.
 *
 *   npx convex run seed:createAdmin '{"username":"admin","password":"..."}'
 *
 * The account is made like a self-registered one (`lib/accounts.ts`).
 */
export const createAdmin = internalMutation({
  args: {
    username: v.string(),
    password: v.string(),
    firstName: v.optional(v.string()),
    lastName: v.optional(v.string()),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
  },
  returns: v.object({ userId: v.id("users"), created: v.boolean() }),
  handler: async (ctx, { username, password, ...profile }) => {
    const existing = await ctx.runQuery(
      components.authUsername.public.getUserIdByUsername,
      { username },
    );

    if (existing === null) {
      // Throws when the components refuse the username or the password,
      // which rolls back the whole account.
      const userId = await createPasswordAccount(ctx, {
        role: "admin",
        username,
        password,
        profile,
      });
      return { userId, created: true };
    }

    const id = ctx.db.normalizeId("users", existing);
    const user = id === null ? null : await ctx.db.get("users", id);
    if (user === null) {
      throw new Error(`Username ${username} belongs to an unknown user.`);
    }
    if (user.role !== "admin") {
      throw new Error(`User ${username} exists and is not an administrator.`);
    }
    await ctx.db.patch("users", user._id, profile);
    await setAccountPassword(ctx, user._id, password);
    return { userId: user._id, created: false };
  },
});
