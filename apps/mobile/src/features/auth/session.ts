import { api } from '@bumerang/backend/convex/_generated/api';
import type { FunctionReturnType } from 'convex/server';
import { useConvexAuth, useQuery } from 'convex/react';

export type Viewer = NonNullable<FunctionReturnType<typeof api.users.viewer>>;

export type Session =
  | { status: 'loading' }
  | { status: 'signedOut' }
  /** Signed in with an Administrator account, which the mobile app refuses. */
  | { status: 'wrongRole'; viewer: Viewer }
  | { status: 'signedIn'; viewer: Viewer };

/**
 * The session as the app sees it. Only an account with the Korisnik role
 * counts as signed in (constraint 7); the role is known only after the
 * credentials were right, so a wrong role never reveals that an account
 * exists.
 */
export function useSession(): Session {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const viewer = useQuery(api.users.viewer, isAuthenticated ? {} : 'skip');

  if (isLoading || (isAuthenticated && viewer === undefined)) {
    return { status: 'loading' };
  }
  if (!isAuthenticated || viewer === undefined || viewer === null) {
    return { status: 'signedOut' };
  }
  if (viewer.role !== 'user') {
    return { status: 'wrongRole', viewer };
  }
  return { status: 'signedIn', viewer };
}
