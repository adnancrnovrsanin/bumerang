import { DEFAULT_MIN_PASSWORD_LENGTH } from "@convex-dev/auth/methods/username-password";
import { v } from "convex/values";
import { components } from "./_generated/api";
import { internalMutation } from "./_generated/server";

/**
 * Create an administrator account, or reset the password of an existing one.
 *
 * Administrators can't register (spec, assumption 40), so their accounts are
 * created here. This is an internal mutation: only the CLI and the dashboard
 * can run it, never a client.
 *
 *   npx convex run seed:createAdmin '{"username":"admin","password":"..."}'
 *
 * Convex Auth has no documented API for creating a password account without a
 * sign-up. This writes the same records `signUpWithUsernamePassword` writes:
 * the app's users row, the username, and the password hash. The core records
 * the user id on the first sign-in.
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

    let userId;
    let created;
    if (existing !== null) {
      const id = ctx.db.normalizeId("users", existing);
      const user = id === null ? null : await ctx.db.get("users", id);
      if (user === null) {
        throw new Error(`Username ${username} belongs to an unknown user.`);
      }
      if (user.role !== "admin") {
        throw new Error(`User ${username} exists and is not an administrator.`);
      }
      await ctx.db.patch("users", user._id, profile);
      userId = user._id;
      created = false;
    } else {
      userId = await ctx.db.insert("users", { role: "admin", ...profile });
      const usernameResult = await ctx.runMutation(
        components.authUsername.public.setUsername,
        { userId, username },
      );
      if (!usernameResult.success) {
        throw new Error(
          `Invalid username: ${usernameResult.userError.error}`,
        );
      }
      created = true;
    }

    const passwordResult = await ctx.runMutation(
      components.authPassword.public._internal_dangerous_setPassword,
      { userId, password, minimumLength: DEFAULT_MIN_PASSWORD_LENGTH },
    );
    if (!passwordResult.success) {
      // Throwing rolls back the users row and the username.
      throw new Error(`Invalid password: ${passwordResult.userError.error}`);
    }

    return { userId, created };
  },
});
