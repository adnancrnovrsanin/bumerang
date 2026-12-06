import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { allocateRentalReference } from "./lib/counters";

/** Allocates the next sequential rental reference number for the given calendar year. */
export const nextReferenceNumber = internalMutation({
  args: { year: v.number() },
  returns: v.object({
    number: v.number(),
    referenceNumber: v.string(),
  }),
  handler: async (ctx, args) => {
    return await allocateRentalReference(ctx, args.year);
  },
});
