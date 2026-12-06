import { getAuthUserId } from "@convex-dev/auth/server";
import type { Doc } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { appError } from "./convexErrors";

/**
 * Load the signed-in user row, or throw UNAUTHENTICATED. Call in every
 * authenticated query and mutation before inspecting data.
 */
export async function requireAuth(ctx: QueryCtx): Promise<Doc<"users">> {
  const userId = await getAuthUserId(ctx);
  if (userId === null) {
    throw appError("UNAUTHENTICATED", "Nisi prijavljen.");
  }
  const user = await ctx.db.get("users", userId);
  if (user === null) {
    throw appError("UNAUTHENTICATED", "Nisi prijavljen.");
  }
  return user;
}

/**
 * Load the signed-in administrator, or throw. Call it first in every admin
 * query and mutation: the web app accepts only accounts with the admin role
 * (spec, assumption 7), and the UI check alone is not a security boundary.
 */
export async function requireAdmin(ctx: QueryCtx): Promise<Doc<"users">> {
  const user = await requireAuth(ctx);
  if (user.role !== "admin") {
    throw appError("FORBIDDEN", "Nemaš administratorska prava.");
  }
  return user;
}

/**
 * Load the signed-in regular user (Korisnik), or throw UNAUTHENTICATED / FORBIDDEN.
 */
export async function requireUser(ctx: QueryCtx): Promise<Doc<"users">> {
  const user = await requireAuth(ctx);
  if (user.role !== "user") {
    throw appError("FORBIDDEN", "Pristup je dozvoljen samo korisnicima.");
  }
  return user;
}
