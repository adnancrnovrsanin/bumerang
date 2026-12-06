import { redirect } from "next/navigation";
import { setupConvexAuthNextjs } from "@convex-dev/auth/ssr/nextjs";
import { fetchQuery } from "convex/nextjs";
import { api } from "@bumerang/backend/convex/_generated/api";

export const {
  convexAuthNextjsProxy,
  nextjsProxyRedirect,
  convexAuthNextjsAccessToken,
  isAuthenticatedNextjs,
  ConvexAuthNextjsServerProvider,
} = setupConvexAuthNextjs({
  convexUrl: process.env.NEXT_PUBLIC_CONVEX_URL!,
  refreshSession: api.auth.refreshSession,
  isAuthenticated: api.auth.isAuthenticated,
});

export type Viewer = NonNullable<Awaited<ReturnType<typeof getViewer>>>;

/** The signed-in user for a Server Component, or null when signed out. */
export async function getViewer() {
  const token = await convexAuthNextjsAccessToken();
  if (token === null) {
    return null;
  }
  try {
    return await fetchQuery(api.users.viewer, {}, { token });
  } catch {
    // A token the backend rejects counts as signed out.
    return null;
  }
}

/** Ensures the current request belongs to a signed-in admin, or redirects to /prijava. */
export async function requireAdminViewer(): Promise<Viewer> {
  const viewer = await getViewer();
  if (viewer === null || viewer.role !== "admin") {
    redirect("/prijava");
  }
  return viewer;
}
