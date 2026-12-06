import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError, type Infer, v } from "convex/values";
import { components, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  type QueryCtx,
  internalMutation,
  mutation,
  query,
} from "./_generated/server";
import {
  type AccountErrorData,
  createPasswordAccount,
} from "./lib/accounts";
import { requireAuth } from "./lib/auth";
import { appError } from "./lib/convexErrors";
import {
  MIN_PASSWORD_LENGTH,
  buildUserSearchText,
  emailFormatError,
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
 * Direct registration through Convex Auth's sign-in callback is disabled.
 * Users self-register through `users.register` and admins are seeded through
 * `internal.seed.createAdmin`.
 */
export const createUser = internalMutation({
  args: {
    method: v.object({
      name: v.literal("usernamePassword"),
      profile: v.object({}),
    }),
  },
  returns: v.id("users"),
  handler: async () => {
    throw appError("FORBIDDEN", "Direktna registracija nije dozvoljena.");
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

const profileErrorValidator = v.object({
  field: v.union(
    v.literal("firstName"),
    v.literal("lastName"),
    v.literal("phone"),
    v.literal("email"),
  ),
  message: v.string(),
});
type ProfileError = Infer<typeof profileErrorValidator>;

const passwordChangeErrorValidator = v.object({
  field: v.union(v.literal("currentPassword"), v.literal("newPassword")),
  message: v.string(),
});
type PasswordChangeError = Infer<typeof passwordChangeErrorValidator>;

type ProfileField = "firstName" | "lastName" | "phone" | "email";

/**
 * Returns a duplicate-email error message if another user owns `email`, or null.
 */
async function findEmailConflictError(
  ctx: QueryCtx,
  email: string,
  excludeUserId?: Id<"users">,
): Promise<string | null> {
  const owner = await ctx.db
    .query("users")
    .withIndex("by_email", (q) => q.eq("email", email))
    .first();
  if (owner === null || owner._id === excludeUserId) {
    return null;
  }
  return "Ovaj email već koristi drugi nalog.";
}

/**
 * Normalizes and validates shared user profile fields (`firstName`, `lastName`,
 * `phone`, `email`) and appends any field errors to `errors`.
 */
async function normalizeAndValidateProfile<F extends string>(
  ctx: QueryCtx,
  input: { firstName: string; lastName: string; phone: string; email: string },
  options: { allowAnyEmailDomain: boolean; excludeUserId?: Id<"users"> },
  errors: Array<{ field: F | ProfileField; message: string }>,
): Promise<{ firstName: string; lastName: string; phone: string; email: string }> {
  const profile = {
    firstName: input.firstName.trim(),
    lastName: input.lastName.trim(),
    phone: normalizePhone(input.phone),
    email: normalizeEmail(input.email),
  };

  const check = (field: ProfileField, message: string | null) => {
    if (message !== null) {
      errors.push({ field, message });
    }
  };

  check("firstName", requiredError(profile.firstName, "Unesi ime."));
  check("lastName", requiredError(profile.lastName, "Unesi prezime."));
  check("phone", phoneError(profile.phone));

  const emailErr = options.allowAnyEmailDomain
    ? emailFormatError(profile.email)
    : userEmailError(profile.email);
  check("email", emailErr);
  if (emailErr === null) {
    check(
      "email",
      await findEmailConflictError(ctx, profile.email, options.excludeUserId),
    );
  }

  return profile;
}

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
    const errors: RegistrationError[] = [];
    const profile = await normalizeAndValidateProfile(
      ctx,
      args,
      { allowAnyEmailDomain: false },
      errors,
    );

    const check = (
      field: RegistrationError["field"],
      message: string | null,
    ) => {
      if (message !== null) {
        errors.push({ field, message });
      }
    };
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

/** Maps password/username component rejection codes to informal "ti" messages. */
function accountErrorMessage({ field, error }: AccountErrorData): string {
  if (error === "PASSWORD_TOO_COMMON") {
    return "Ova lozinka je previše česta. Izaberi drugu.";
  }
  if (error === "USERNAME_TAKEN") {
    return "Korisničko ime je zauzeto.";
  }
  return field === "password"
    ? "Lozinka nije prihvaćena. Izaberi drugu."
    : "Korisničko ime nije prihvaćeno. Izaberi drugo.";
}

/** The signed-in user, or null when signed out. */
export const viewer = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      id: v.id("users"),
      username: v.string(),
      role: roleValidator,
      firstName: v.string(),
      lastName: v.string(),
      email: v.string(),
      phone: v.string(),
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
    return {
      id: user._id,
      username: user.username,
      role: user.role,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      phone: user.phone,
    };
  },
});

/** Updates the signed-in user's profile fields (username remains immutable). */
export const updateProfile = mutation({
  args: {
    firstName: v.string(),
    lastName: v.string(),
    phone: v.string(),
    email: v.string(),
  },
  returns: v.union(
    v.object({ status: v.literal("complete") }),
    v.object({
      status: v.literal("error"),
      errors: v.array(profileErrorValidator),
    }),
  ),
  handler: async (ctx, args) => {
    const user = await requireAuth(ctx);

    const errors: ProfileError[] = [];
    const profile = await normalizeAndValidateProfile(
      ctx,
      args,
      { allowAnyEmailDomain: user.role === "admin", excludeUserId: user._id },
      errors,
    );

    if (errors.length > 0) {
      return { status: "error" as const, errors };
    }

    await ctx.db.patch("users", user._id, {
      ...profile,
      searchText: buildUserSearchText({
        firstName: profile.firstName,
        lastName: profile.lastName,
        username: user.username,
        email: profile.email,
      }),
    });
    return { status: "complete" as const };
  },
});

/**
 * Changes the signed-in user's password after verifying the current password,
 * keeping existing sessions active.
 */
export const changePassword = mutation({
  args: {
    currentPassword: v.string(),
    newPassword: v.string(),
  },
  returns: v.union(
    v.object({ status: v.literal("complete") }),
    v.object({
      status: v.literal("error"),
      errors: v.array(passwordChangeErrorValidator),
    }),
  ),
  handler: async (ctx, args) => {
    const user = await requireAuth(ctx);

    const errors: PasswordChangeError[] = [];
    const currentErr = requiredError(
      args.currentPassword,
      "Unesi trenutnu lozinku.",
    );
    if (currentErr !== null) {
      errors.push({ field: "currentPassword", message: currentErr });
    }
    const newErr = passwordError(args.newPassword);
    if (newErr !== null) {
      errors.push({ field: "newPassword", message: newErr });
    }
    if (errors.length > 0) {
      return { status: "error" as const, errors };
    }

    const verifyResult = await ctx.runMutation(
      components.authPassword.public.verifyPassword,
      { userId: user._id, password: args.currentPassword },
    );
    if (!verifyResult.success) {
      if (verifyResult.userError.error === "RATE_LIMITED") {
        throw appError(
          "RATE_LIMITED",
          "Previše pokušaja. Pokušaj ponovo kasnije.",
        );
      }
      return {
        status: "error" as const,
        errors: [
          {
            field: "currentPassword" as const,
            message: "Trenutna lozinka nije tačna.",
          },
        ],
      };
    }

    const setResult = await ctx.runMutation(
      components.authPassword.public._internal_dangerous_setPassword,
      {
        userId: user._id,
        password: args.newPassword,
        minimumLength: MIN_PASSWORD_LENGTH,
      },
    );
    if (!setResult.success) {
      return {
        status: "error" as const,
        errors: [
          {
            field: "newPassword" as const,
            message: accountErrorMessage({
              kind: "accountRejected",
              field: "password",
              error: setResult.userError.error,
            }),
          },
        ],
      };
    }

    return { status: "complete" as const };
  },
});
