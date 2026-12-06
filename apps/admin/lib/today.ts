"use client";

import { useEffect, useState } from "react";
import { addCalendarDays, belgradeDayStart } from "@bumerang/backend/convex/lib/time";

/**
 * Returns today's Europe/Belgrade midnight in UTC ms and rolls over
 * automatically at the next Belgrade midnight (or when the tab regains focus).
 */
export function useBelgradeTodayStartMs(): number {
  const [todayStartMs, setTodayStartMs] = useState(() => belgradeDayStart(Date.now()));

  useEffect(() => {
    const syncToday = () => {
      const current = belgradeDayStart(Date.now());
      setTodayStartMs((prev) => (prev === current ? prev : current));
    };

    const nextMidnightMs = addCalendarDays(todayStartMs, 1);
    const delayMs = Math.max(0, nextMidnightMs - Date.now() + 50);
    const timer = window.setTimeout(syncToday, delayMs);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        syncToday();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [todayStartMs]);

  return todayStartMs;
}
