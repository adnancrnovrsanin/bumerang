import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError, type Infer, v } from "convex/values";
import { components, internal } from "./_generated/api";
import { internalMutation, mutation, query } from "./_generated/server";
import {
  type AccountErrorData,
  createPasswordAccount,
} from "./lib/accounts";
import {
  normalizeEmail,
  normalizePhone,
  passwordError,
  phoneError,
  requiredError,
  userEmailError,
  usernameError,
} from "./lib/validation";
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

const registrationErrorValidator = v.object({
  field: v.union(
    v.literal("firstName"),
    v.literal("lastName"),
    v.literal("phone"),
    v.literal("email"),
    v.literal("username"),
    v.literal("password"),
  ),
  message: v.string(),
});
type RegistrationError = Infer<typeof registrationErrorValidator>;

/**
 * Self-registration of a Korisnik account from the mobile app (feature
 * Registracija).
 */
export const register = mutation({
  args: {
    firstName: v.string(),
    lastName: v.string(),
    phone: v.string(),
    email: v.string(),
    username: v.string(),
    password: v.string(),
  },
  returns: v.union(
    v.object({ status: v.literal("complete") }),
    v.object({
      status: v.literal("error"),
      errors: v.array(registrationErrorValidator),
    }),
  ),
  handler: async (ctx, args) => {
    const { username, password } = args;
    const profile = {
      firstName: args.firstName.trim(),
      lastName: args.lastName.trim(),
      phone: normalizePhone(args.phone),
      email: normalizeEmail(args.email),
    };
    const { email } = profile;

    const errors: RegistrationError[] = [];
    const check = (field: RegistrationError["field"], message: string | null) => {
      if (message !== null) {
        errors.push({ field, message });
      }
    };
    check("firstName", requiredError(profile.firstName, "Unesite ime."));
    check("lastName", requiredError(profile.lastName, "Unesite prezime."));
    check("phone", phoneError(profile.phone));
    const emailError = userEmailError(email);
    check("email", emailError);
    if (emailError === null) {
      const emailOwner = await ctx.db
        .query("users")
        .withIndex("by_email", (q) => q.eq("email", email))
        .first();
      check(
        "email",
        emailOwner === null ? null : "Ovaj email već koristi drugi nalog.",
      );
    }
    const usernameFormatError = usernameError(username);
    check("username", usernameFormatError);
    if (usernameFormatError === null) {
      const usernameOwner = await ctx.runQuery(
        components.authUsername.public.getUserIdByUsername,
        { username },
      );
      check(
        "username",
        usernameOwner === null ? null : "Korisničko ime je zauzeto.",
      );
    }
    check("password", passwordError(password));
    if (errors.length > 0) {
      return { status: "error" as const, errors };
    }

    try {
      // A nested mutation, so a refused password undoes the users row and
      // the username while this mutation still returns the error.
      await ctx.runMutation(internal.users.createUserAccount, {
        username,
        password,
        profile,
      });
    } catch (error) {
      const data = accountErrorData(error);
      if (data === null) {
        throw error;
      }
      return {
        status: "error" as const,
        errors: [{ field: data.field, message: accountErrorMessage(data) }],
      };
    }
    return { status: "complete" as const };
  },
});

export const createUserAccount = internalMutation({
  args: {
    username: v.string(),
    password: v.string(),
    profile: v.object({
      firstName: v.string(),
      lastName: v.string(),
      phone: v.string(),
      email: v.string(),
    }),
  },
  returns: v.id("users"),
  handler: async (ctx, args) => {
    return await createPasswordAccount(ctx, { role: "user", ...args });
  },
});

function accountErrorData(error: unknown): AccountErrorData | null {
  if (
    error instanceof ConvexError &&
    typeof error.data === "object" &&
    error.data !== null &&
    error.data.kind === "accountRejected"
  ) {
    return error.data as AccountErrorData;
  }
  return null;
}

/** The checks in `register` catch everything else before the components. */
function accountErrorMessage({ field, error }: AccountErrorData): string {
  if (error === "PASSWORD_TOO_COMMON") {
    return "Ova lozinka je previše česta. Izaberite drugu.";
  }
  if (error === "USERNAME_TAKEN") {
    return "Korisničko ime je zauzeto.";
  }
  return field === "password"
    ? "Lozinka nije prihvaćena. Izaberite drugu."
    : "Korisničko ime nije prihvaćeno. Izaberite drugo.";
}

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
      email: v.optional(v.string()),
      phone: v.optional(v.string()),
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
      email: user.email,
      phone: user.phone,
    };
  },
});
