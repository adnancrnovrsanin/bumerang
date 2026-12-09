import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { reevaluateEquipment } from "../timeEngine";
import { notify } from "./notify";
import { calculateRentalAmount } from "./pricing";

export type RentalCompletionSummary = {
  amount: number;
  minutes: number;
  actualStart: number;
  actualEnd: number;
  pricePerHour: number;
  photoCount: number;
  paymentStatus: "unpaid" | "paid";
  releasedRestOfTerm: boolean;
  equipmentName: string;
};

/**
 * Finalizes an Aktivno rental at `endAt`, computes its final amount and payment
 * status, notifies the user, and re-evaluates queued reservations on the unit.
 */
export async function finalizeRental(
  ctx: MutationCtx,
  rental: Doc<"rentals">,
  endAt: number,
  how: { kind: "return"; photoIds: Id<"_storage">[] },
): Promise<RentalCompletionSummary> {
  if (rental.state !== "active" || rental.actualStart === undefined) {
    throw new Error("Iznajmljivanje nije aktivno.");
  }

  const actualStart = rental.actualStart;
  const { minutes, amount } = calculateRentalAmount(rental.pricePerHour, actualStart, endAt);
  const paymentStatus = amount === 0 ? ("paid" as const) : ("unpaid" as const);

  const equipment = await ctx.db.get("equipment", rental.equipmentId);
  const equipmentName = equipment?.name ?? "Oprema";

  await ctx.db.patch("rentals", rental._id, {
    state: "completed",
    actualEnd: endAt,
    amount,
    returnPhotoIds: how.photoIds,
    ...(amount === 0
      ? {
          paymentStatus: "paid" as const,
          paymentMethod: "none" as const,
          paidAt: endAt,
        }
      : {
          paymentStatus: "unpaid" as const,
        }),
  });

  await notify(ctx, {
    userId: rental.userId,
    type: "rental_completed",
    rentalId: rental._id,
    params: {
      equipmentName,
      reservedStart: rental.reservedStart,
      reservedEnd: rental.reservedEnd,
      nowMs: endAt,
      actualStart,
      actualEnd: endAt,
      amount,
    },
  });

  await reevaluateEquipment(ctx, rental.equipmentId, endAt);

  return {
    amount,
    minutes,
    actualStart,
    actualEnd: endAt,
    pricePerHour: rental.pricePerHour,
    photoCount: how.photoIds.length,
    paymentStatus,
    releasedRestOfTerm: endAt < rental.reservedEnd,
    equipmentName,
  };
}
