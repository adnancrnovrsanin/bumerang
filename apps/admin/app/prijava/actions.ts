"use server";

import { getViewer } from "@/lib/convexAuth";

/**
 * The role of the account that just signed in, read from the auth cookies the
 * /auth/signin route set. The login form uses it to refuse non-admin accounts
 * without a navigation round-trip.
 */
export async function getSignedInRole(): Promise<"admin" | "user" | null> {
  const viewer = await getViewer();
  return viewer?.role ?? null;
}
