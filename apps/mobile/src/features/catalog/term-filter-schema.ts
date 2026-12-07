import {
  validateTermFilter,
  type TermFilterInput,
  type TermValidationField,
} from '@bumerang/backend/convex/lib/availability';
import { z } from 'zod';

const FIELD_PATH: Record<TermValidationField, keyof TermFilterInput> = {
  day: 'dayStartMs',
  startHour: 'startHour',
  endHour: 'endHour',
};

/**
 * Zod schema for the M6 "Slobodno u terminu" filter form, delegating all
 * validation to shared `validateTermFilter` so client and server error messages match.
 */
export function createTermFilterSchema(
  todayStartMs: number,
  currentHourStartMs: number,
): z.ZodType<TermFilterInput, TermFilterInput> {
  return z
    .object({
      dayStartMs: z.number(),
      startHour: z.number(),
      endHour: z.number(),
    })
    .superRefine((values, ctx) => {
      const errors = validateTermFilter(values, todayStartMs, currentHourStartMs);
      for (const error of errors) {
        ctx.addIssue({
          code: 'custom',
          path: [FIELD_PATH[error.field]],
          message: error.message,
        });
      }
    });
}
