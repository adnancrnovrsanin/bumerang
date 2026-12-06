import type { MutationCtx } from "../_generated/server";
import { formatReferenceNumber } from "./reference";

/**
 * Atomically allocates the next annual rental sequence number and formats its
 * ISO 7064 MOD 97-10 reference number ("poziv na broj").
 */
export async function allocateRentalReference(
  ctx: MutationCtx,
  year: number,
): Promise<{ number: number; referenceNumber: string }> {
  if (!Number.isInteger(year) || year < 1000 || year > 9999) {
    throw new RangeError("year must be a 4-digit integer");
  }

  const name = `rental_${year}`;
  const existing = await ctx.db
    .query("counters")
    .withIndex("by_name", (q) => q.eq("name", name))
    .unique();

  const number = existing === null ? 1 : existing.value + 1;
  if (existing === null) {
    await ctx.db.insert("counters", { name, value: number });
  } else {
    await ctx.db.patch("counters", existing._id, { value: number });
  }

  return {
    number,
    referenceNumber: formatReferenceNumber(year, number),
  };
}
