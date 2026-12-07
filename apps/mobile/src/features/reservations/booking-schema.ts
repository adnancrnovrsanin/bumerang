import type { DaySlot, TermValidationField } from '@bumerang/backend/convex/lib/availability';
import { validateBookingSelection } from '@bumerang/backend/convex/lib/reservationRules';
import { z } from 'zod';

export type BookingFormValues = {
  dayStartMs: number;
  startHour: number | null;
  endHour: number | null;
};

const FIELD_PATH: Record<TermValidationField, keyof BookingFormValues> = {
  day: 'dayStartMs',
  startHour: 'startHour',
  endHour: 'endHour',
};

/**
 * Zod schema for the M8 reservation booking form, delegating all checks to
 * shared `validateBookingSelection` so live client checks and submit match.
 */
export function createBookingSchema(params: {
  todayStartMs: number;
  currentHourStartMs: number;
  isWorkingDay: boolean;
  slots: readonly DaySlot[];
}): z.ZodType<BookingFormValues, BookingFormValues> {
  return z
    .object({
      dayStartMs: z.number(),
      startHour: z.number().nullable(),
      endHour: z.number().nullable(),
    })
    .superRefine((values, ctx) => {
      const errors = validateBookingSelection({
        dayStartMs: values.dayStartMs,
        startHour: values.startHour,
        endHour: values.endHour,
        isWorkingDay: params.isWorkingDay,
        slots: params.slots,
        todayStartMs: params.todayStartMs,
        currentHourStartMs: params.currentHourStartMs,
      });

      for (const error of errors) {
        ctx.addIssue({
          code: 'custom',
          path: [FIELD_PATH[error.field]],
          message: error.message,
        });
      }
    });
}
