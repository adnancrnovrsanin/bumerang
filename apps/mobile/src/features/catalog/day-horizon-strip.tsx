import type { HorizonDay } from '@bumerang/backend/convex/lib/availability';
import { PressableFeedback, Typography } from 'heroui-native';
import { useCallback, useEffect, useRef, type ComponentRef, type JSX } from 'react';
import { ScrollView, View, type LayoutChangeEvent } from 'react-native';

import {
  formatSerbianDayLabel,
  formatShortMonth,
  formatShortWeekday,
} from '@/lib/belgrade-date';

type PillRect = { x: number; width: number };

/**
 * Horizontal 31-day Belgrade day picker strip for the M7 equipment detail screen.
 * Weekend pills appear visually subdued while remaining tappable to inspect "Neradni dan".
 */
export function DayHorizonStrip({
  days,
  selectedDayStartMs,
  isDisabled = false,
  onSelectDay,
}: {
  days: readonly HorizonDay[];
  selectedDayStartMs: number;
  isDisabled?: boolean;
  onSelectDay: (dayStartMs: number) => void;
}): JSX.Element {
  const scrollViewRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const containerWidthRef = useRef(0);
  const pillRectsRef = useRef<Record<number, PillRect>>({});
  const hasScrolledInitialRef = useRef(false);

  const scrollToDay = useCallback((dayStartMs: number, animated: boolean) => {
    const containerWidth = containerWidthRef.current;
    const rect = pillRectsRef.current[dayStartMs];
    if (containerWidth <= 0 || rect === undefined) {
      return;
    }
    const targetX = Math.max(0, rect.x - (containerWidth - rect.width) / 2);
    scrollViewRef.current?.scrollTo({ x: targetX, animated });
    hasScrolledInitialRef.current = true;
  }, []);

  useEffect(() => {
    scrollToDay(selectedDayStartMs, hasScrolledInitialRef.current);
  }, [selectedDayStartMs, scrollToDay]);

  const handleContainerLayout = useCallback(
    (event: LayoutChangeEvent) => {
      containerWidthRef.current = event.nativeEvent.layout.width;
      if (!hasScrolledInitialRef.current) {
        scrollToDay(selectedDayStartMs, false);
      }
    },
    [selectedDayStartMs, scrollToDay],
  );

  const handlePillLayout = useCallback(
    (dayStartMs: number, event: LayoutChangeEvent) => {
      const { x, width } = event.nativeEvent.layout;
      pillRectsRef.current[dayStartMs] = { x, width };
      if (dayStartMs === selectedDayStartMs && !hasScrolledInitialRef.current) {
        scrollToDay(dayStartMs, false);
      }
    },
    [selectedDayStartMs, scrollToDay],
  );

  return (
    <ScrollView
      ref={scrollViewRef}
      horizontal
      showsHorizontalScrollIndicator={false}
      onLayout={handleContainerLayout}
      className="-mx-4"
      contentContainerClassName="gap-2 px-4 py-0.5">
      {days.map((day) => {
        const selected = day.dayStartMs === selectedDayStartMs;
        const accessibilityLabel = `${day.isToday ? 'Danas, ' : ''}${formatSerbianDayLabel(day.dayStartMs)}${day.isWorkingDay ? '' : ', neradni dan'}`;

        const containerClassName = selected
          ? 'border-accent bg-accent'
          : day.isWorkingDay
            ? 'border-border bg-surface'
            : 'border-border/60 bg-surface-secondary';

        const subLabelClassName = selected ? 'text-accent-foreground opacity-85' : undefined;
        const dayLabelClassName = selected
          ? 'text-accent-foreground'
          : day.isWorkingDay
            ? 'text-foreground'
            : 'text-muted';

        return (
          <View key={day.dayStartMs} onLayout={(event) => handlePillLayout(day.dayStartMs, event)}>
            <PressableFeedback
              accessible
              isDisabled={isDisabled}
              accessibilityRole="button"
              accessibilityState={{ selected, disabled: isDisabled }}
              accessibilityLabel={accessibilityLabel}
              onPress={() => {
                if (!isDisabled) {
                  onSelectDay(day.dayStartMs);
                }
              }}
              className={`min-w-[60px] items-center justify-center gap-0.5 rounded-xl border px-2.5 py-2 ${containerClassName}`}>
              <Typography
                type="body-xs"
                weight="medium"
                color={selected ? 'default' : 'muted'}
                className={subLabelClassName}>
                {formatShortWeekday(day.weekday)}
              </Typography>
              <Typography
                type="body"
                weight="semibold"
                className={`tabular-nums ${dayLabelClassName}`}>
                {`${day.date.day}.`}
              </Typography>
              <Typography
                type="body-xs"
                color={selected ? 'default' : 'muted'}
                className={subLabelClassName}>
                {formatShortMonth(day.date.month)}
              </Typography>
            </PressableFeedback>
          </View>
        );
      })}
    </ScrollView>
  );
}
