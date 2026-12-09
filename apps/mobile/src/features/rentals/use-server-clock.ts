import { api } from '@bumerang/backend/convex/_generated/api';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { useGuardedMutation } from '@/lib/connection-gate';

const MINUTE_MS = 60_000;
const REFRESH_INTERVAL_MS = 15_000;
const BOUNDARY_SLOP_MS = 50;

type ClockState = {
  offset: number;
  now: number;
};

/**
 * Tracks server-synced time as `Date.now() + offset`, syncing on mount, screen focus,
 * and foreground resume, while re-rendering every 15 s and at server-minute boundaries.
 */
export function useServerClock(): number {
  const clockNow = useGuardedMutation(api.clock.now);
  const [state, setState] = useState<ClockState>(() => ({ offset: 0, now: Date.now() }));
  const mountedRef = useRef(true);
  const inFlightRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const sync = useCallback(async () => {
    if (inFlightRef.current) {
      return;
    }
    inFlightRef.current = true;
    try {
      const t0 = Date.now();
      const server = await clockNow({});
      const t1 = Date.now();
      if (!mountedRef.current) {
        return;
      }
      const nextOffset = server - (t0 + t1) / 2;
      setState({ offset: nextOffset, now: Date.now() + nextOffset });
    } catch {
      // Keep the last known offset when offline or when clock sync fails.
      if (mountedRef.current) {
        setState((prev) => ({ offset: prev.offset, now: Date.now() + prev.offset }));
      }
    } finally {
      inFlightRef.current = false;
    }
  }, [clockNow]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void sync();
    }, 0);
    return () => clearTimeout(timer);
  }, [sync]);

  useFocusEffect(
    useCallback(() => {
      void sync();
    }, [sync]),
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void sync();
      }
    });

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void sync();
      }
    };

    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      subscription.remove();
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [sync]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;

    const scheduleNext = () => {
      if (cancelled) {
        return;
      }
      const serverNow = Date.now() + state.offset;
      const msIntoMinute = ((serverNow % MINUTE_MS) + MINUTE_MS) % MINUTE_MS;
      const msToNextMinute = MINUTE_MS - msIntoMinute;
      const delayMs = Math.min(REFRESH_INTERVAL_MS, msToNextMinute) + BOUNDARY_SLOP_MS;

      timer = setTimeout(() => {
        if (!cancelled) {
          setState((prev) => ({ offset: prev.offset, now: Date.now() + prev.offset }));
          scheduleNext();
        }
      }, delayMs);
    };

    scheduleNext();

    return () => {
      cancelled = true;
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    };
  }, [state.offset]);

  return state.now;
}
