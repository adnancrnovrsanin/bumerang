import { getAuthUserId } from "@convex-dev/auth/server";
import type { Doc } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

/**
 * Load the signed-in administrator, or throw. Call it first in every admin
 * query and mutation: the web app accepts only accounts with the admin role
 * (spec, assumption 7), and the UI check alone is not a security boundary.
 */
export async function requireAdmin(ctx: QueryCtx): Promise<Doc<"users">> {
  const userId = await getAuthUserId(ctx);
  if (userId === null) {
    throw new Error("Niste prijavljeni.");
  }
  const user = await ctx.db.get("users", userId);
  if (user === null || user.role !== "admin") {
    throw new Error("Nemate administratorska prava.");
  }
  return user;
}
