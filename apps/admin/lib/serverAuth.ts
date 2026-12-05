import { setupConvexAuthServer } from "@convex-dev/auth/ssr";
import { api } from "@bumerang/backend/convex/_generated/api";

export const auth = setupConvexAuthServer({
  convexUrl: process.env.NEXT_PUBLIC_CONVEX_URL!,
  refreshSession: api.auth.refreshSession,
  signOut: api.auth.signOut,
  // Every function that creates a session must be listed here; the sign-in
  // route refuses anything else. There is no sign-up: admins can't register.
  signIn: [api.auth.signInWithUsernamePassword],
  cookieOptions: { secure: process.env.NODE_ENV === "production" },
});
