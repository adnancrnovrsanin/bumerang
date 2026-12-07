import { belgradeDayStart, belgradeHourStart } from '@bumerang/backend/convex/lib/time';
import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';

export type BelgradeClock = {
  todayStartMs: number;
  currentHourStartMs: number;
};

const HOUR_MS = 3_600_000;

/** Reads the current Europe/Belgrade day start and hour start from `nowMs`. */
export function readBelgradeClock(nowMs: number = Date.now()): BelgradeClock {
  return {
    todayStartMs: belgradeDayStart(nowMs),
    currentHourStartMs: belgradeHourStart(nowMs),
  };
}

/**
 * Tracks Europe/Belgrade day and hour boundaries, advancing on the next whole
 * Belgrade hour and whenever the app returns to foreground.
 */
export function useBelgradeClock(): BelgradeClock {
  const [clock, setClock] = useState<BelgradeClock>(() => readBelgradeClock());

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;

    const scheduleNext = (hourStartMs: number) => {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
      const nextHourMs = hourStartMs + HOUR_MS;
      const delayMs = Math.max(0, nextHourMs - Date.now() + 50);
      timer = setTimeout(sync, delayMs);
    };

    const sync = () => {
      const next = readBelgradeClock();
      setClock((prev) =>
        prev.todayStartMs === next.todayStartMs &&
        prev.currentHourStartMs === next.currentHourStartMs
          ? prev
          : next,
      );
      scheduleNext(next.currentHourStartMs);
    };

    scheduleNext(clock.currentHourStartMs);

    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        sync();
      }
    });

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        sync();
      }
    };

    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
      subscription.remove();
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [clock.currentHourStartMs]);

  return clock;
}
