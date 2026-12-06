import { ConvexError } from "convex/values";
import { components } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { MIN_PASSWORD_LENGTH, buildUserSearchText } from "./validation";

export type AccountProfile = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
};

/**
 * Data of the ConvexError thrown when the auth components refuse the username
 * or the password. Run this in a nested mutation and catch the error to undo
 * the partly created account.
 */
export type AccountErrorData = {
  kind: "accountRejected";
  field: "username" | "password";
  error: string;
};

/**
 * Create a username and password account.
 *
 * Convex Auth has no documented API for creating a password account outside
 * its own sign-up. This writes the same records `signUpWithUsernamePassword`
 * writes: the app's users row, the username, and the password hash. The core
 * records the user id on the first sign-in.
 */
export async function createPasswordAccount(
  ctx: MutationCtx,
  {
    role,
    username,
    password,
    profile,
  }: {
    role: "admin" | "user";
    username: string;
    password: string;
    profile: AccountProfile;
  },
): Promise<Id<"users">> {
  const searchText = buildUserSearchText({
    firstName: profile.firstName,
    lastName: profile.lastName,
    username,
    email: profile.email,
  });
  const userId = await ctx.db.insert("users", {
    role,
    ...profile,
    username,
    searchText,
  });
  const usernameResult = await ctx.runMutation(
    components.authUsername.public.setUsername,
    { userId, username },
  );
  if (!usernameResult.success) {
    throw new ConvexError<AccountErrorData>({
      kind: "accountRejected",
      field: "username",
      error: usernameResult.userError.error,
    });
  }
  await setAccountPassword(ctx, userId, password);
  return userId;
}

/** Set or replace the password of an account. */
export async function setAccountPassword(
  ctx: MutationCtx,
  userId: Id<"users">,
  password: string,
): Promise<void> {
  const passwordResult = await ctx.runMutation(
    components.authPassword.public._internal_dangerous_setPassword,
    { userId, password, minimumLength: MIN_PASSWORD_LENGTH },
  );
  if (!passwordResult.success) {
    throw new ConvexError<AccountErrorData>({
      kind: "accountRejected",
      field: "password",
      error: passwordResult.userError.error,
    });
  }
}
