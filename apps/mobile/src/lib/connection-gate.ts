import { OFFLINE_ERROR_MESSAGE } from '@bumerang/backend/convex/lib/errors';
import {
  useConvex,
  useConvexConnectionState,
  useMutation,
  type ConvexReactClient,
} from 'convex/react';
import type { FunctionReference, FunctionReturnType, OptionalRestArgs } from 'convex/server';
import { useCallback, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

/**
 * Thrown synchronously before calling Convex when a write is attempted while
 * the client is offline (ADR 0003).
 */
export class OfflineMutationError extends Error {
  constructor() {
    super(OFFLINE_ERROR_MESSAGE);
    this.name = 'OfflineMutationError';
  }
}

export function isOfflineError(error: unknown): boolean {
  return (
    error instanceof OfflineMutationError ||
    (error instanceof Error && error.message === OFFLINE_ERROR_MESSAGE)
  );
}

function subscribeBrowserOnline(callback: () => void): () => void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') {
    return () => {};
  }
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

function getBrowserOnlineSnapshot(): boolean {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined') {
    return true;
  }
  return navigator.onLine;
}

function getBrowserOnlineServerSnapshot(): boolean {
  return true;
}

/**
 * Checks whether the client has network + active Convex WebSocket connectivity.
 * Native relies on the Convex WebSocket state; web also checks `navigator.onLine`.
 */
export function isClientConnected(convex: ConvexReactClient): boolean {
  const isBrowserOffline =
    Platform.OS === 'web' && typeof navigator !== 'undefined' && !navigator.onLine;
  const isSocketConnected = convex.connectionState().isWebSocketConnected;
  return !isBrowserOffline && isSocketConnected;
}

export function useConnectionStatus(): {
  isConnected: boolean;
  showOfflineBanner: boolean;
} {
  const state = useConvexConnectionState();
  const browserOnline = useSyncExternalStore(
    subscribeBrowserOnline,
    getBrowserOnlineSnapshot,
    getBrowserOnlineServerSnapshot,
  );

  const isConnected = browserOnline && state.isWebSocketConnected;
  const showOfflineBanner =
    !browserOnline ||
    (!state.isWebSocketConnected && (state.hasEverConnected || state.connectionRetries > 0));

  return { isConnected, showOfflineBanner };
}

/**
 * Wraps a Convex mutation so writes fail fast with `OfflineMutationError`
 * instead of queuing silently while offline.
 */
export function useGuardedMutation<Mutation extends FunctionReference<'mutation'>>(
  mutation: Mutation,
): (...args: OptionalRestArgs<Mutation>) => Promise<FunctionReturnType<Mutation>> {
  const convex = useConvex();
  const mutate = useMutation(mutation);

  return useCallback(
    async (...args: OptionalRestArgs<Mutation>) => {
      if (!isClientConnected(convex)) {
        throw new OfflineMutationError();
      }
      return await mutate(...args);
    },
    [convex, mutate],
  );
}
