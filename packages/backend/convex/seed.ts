import { v } from "convex/values";
import { components } from "./_generated/api";
import { internalMutation } from "./_generated/server";
import { createPasswordAccount, setAccountPassword } from "./lib/accounts";
import {
  buildUserSearchText,
  emailFormatError,
  normalizeEmail,
  normalizePhone,
  passwordError,
  phoneError,
  requiredError,
  usernameError,
} from "./lib/validation";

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
    const firstName = args.firstName.trim();
    const lastName = args.lastName.trim();
    const email = normalizeEmail(args.email);
    const phone = normalizePhone(args.phone);

    const validationError =
      usernameError(args.username) ??
      passwordError(args.password) ??
      requiredError(firstName, "Unesi ime.") ??
      requiredError(lastName, "Unesi prezime.") ??
      emailFormatError(email) ??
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
        role: "admin",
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
    if (user.role !== "admin") {
      throw new Error(`User ${args.username} exists and is not an administrator.`);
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
  },
});
