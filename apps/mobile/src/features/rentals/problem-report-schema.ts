import { problemDescriptionError } from '@bumerang/backend/convex/lib/validation';
import { z } from 'zod';

import type { CapturedPhoto } from '@/features/rentals/use-photo-capture';

export type ProblemReportValues = {
  description: string;
  photo: CapturedPhoto | null;
};

/**
 * Zod schema for the M14 problem report form, sharing `problemDescriptionError`
 * with `rentals.reportProblem` and requiring one captured or selected photo.
 */
export const problemReportSchema: z.ZodType<ProblemReportValues, ProblemReportValues> = z.object({
  description: z.string().superRefine((value, ctx) => {
    const message = problemDescriptionError(value);
    if (message !== null) {
      ctx.addIssue({ code: 'custom', message });
    }
  }),
  photo: z.custom<CapturedPhoto | null>().refine((photo) => photo !== null, {
    message: 'Fotografija je obavezna.',
  }),
});
