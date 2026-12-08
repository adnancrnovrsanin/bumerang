"use client";

import { useEffect, useState } from "react";

const MINUTE_MS = 60_000;

/**
 * The admin's only wall-clock read for `nowMs` (ADR 0001: queries never call `Date.now()`).
 * Returns the current time in UTC ms, refreshed just after each minute boundary
 * and whenever the tab becomes visible again.
 */
export function useBelgradeNowMinuteMs(): number {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    let timer: number | undefined;

    const tick = () => {
      setNowMs(Date.now());
      schedule();
    };

    const schedule = () => {
      const delayMs = MINUTE_MS - (Date.now() % MINUTE_MS) + 50;
      timer = window.setTimeout(tick, delayMs);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        window.clearTimeout(timer);
        tick();
      }
    };

    schedule();
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  return nowMs;
}
