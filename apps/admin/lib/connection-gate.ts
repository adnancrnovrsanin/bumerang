"use client";

import { useCallback, useSyncExternalStore } from "react";
import { useConvex, useConvexConnectionState, useMutation } from "convex/react";
import type { FunctionReference, FunctionReturnType, OptionalRestArgs } from "convex/server";
import { OFFLINE_ERROR_MESSAGE } from "@bumerang/backend/convex/lib/errors";

export class OfflineMutationError extends Error {
  constructor() {
    super(OFFLINE_ERROR_MESSAGE);
    this.name = "OfflineMutationError";
  }
}

export function isOfflineError(error: unknown): boolean {
  return (
    error instanceof OfflineMutationError ||
    (error instanceof Error && error.message === OFFLINE_ERROR_MESSAGE)
  );
}

function subscribeBrowserOnline(callback: () => void): () => void {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getBrowserOnlineSnapshot(): boolean {
  return typeof navigator === "undefined" ? true : navigator.onLine;
}

function getBrowserOnlineServerSnapshot(): boolean {
  return true;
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
    (!state.isWebSocketConnected &&
      (state.hasEverConnected || state.connectionRetries > 0));

  return { isConnected, showOfflineBanner };
}

export function useGuardedMutation<Mutation extends FunctionReference<"mutation">>(
  mutation: Mutation,
): (...args: OptionalRestArgs<Mutation>) => Promise<FunctionReturnType<Mutation>> {
  const convex = useConvex();
  const mutate = useMutation(mutation);

  return useCallback(
    async (...args: OptionalRestArgs<Mutation>) => {
      const isBrowserOffline = typeof navigator !== "undefined" && !navigator.onLine;
      const isSocketConnected = convex.connectionState().isWebSocketConnected;
      if (isBrowserOffline || !isSocketConnected) {
        throw new OfflineMutationError();
      }
      return await mutate(...args);
    },
    [convex, mutate],
  );
}
