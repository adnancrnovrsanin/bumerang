import type { Doc } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { isActiveRentalOverdue } from "./availability";
import type { EquipmentStatus } from "./equipmentMeta";
import { extensionOptions, type ExtensionOptionsResult } from "./rentalLifecycle";
import { addCalendarDays, belgradeDayStart } from "./time";

const DAY_RENTALS_LIMIT = 100;
const USER_ACTIVE_LIMIT = 50;
const FALLBACK_EQUIPMENT_NAME = "Oprema";

/** Loads equipment status/name, same-day unit rentals, and overdue status of the user's other active rentals. */
export async function loadExtensionInputs(
  ctx: QueryCtx,
  rental: Doc<"rentals">,
  now: number,
): Promise<{
  equipmentName: string;
  equipmentStatus: EquipmentStatus | null;
  otherRentals: Doc<"rentals">[];
  userOverdueElsewhere: boolean;
}> {
  const dayStart = belgradeDayStart(rental.reservedEnd);
  const dayEnd = addCalendarDays(dayStart, 1);

  const [equipment, dayRentals, userActive] = await Promise.all([
    ctx.db.get("equipment", rental.equipmentId),
    ctx.db
      .query("rentals")
      .withIndex("by_equipment_and_reservedStart", (q) =>
        q.eq("equipmentId", rental.equipmentId).gte("reservedStart", dayStart).lt("reservedStart", dayEnd),
      )
      .take(DAY_RENTALS_LIMIT),
    ctx.db
      .query("rentals")
      .withIndex("by_user_and_state_and_reservedStart", (q) =>
        q.eq("userId", rental.userId).eq("state", "active"),
      )
      .take(USER_ACTIVE_LIMIT),
  ]);

  const userOverdueElsewhere = userActive.some(
    (row) => row._id !== rental._id && isActiveRentalOverdue(row, now),
  );

  return {
    equipmentName: equipment?.name ?? FALLBACK_EQUIPMENT_NAME,
    equipmentStatus: equipment?.status ?? null,
    otherRentals: dayRentals.filter((row) => row._id !== rental._id),
    userOverdueElsewhere,
  };
}

/** Loads inputs and computes extension options and any blocking reason for an active rental. */
export async function evaluateExtension(
  ctx: QueryCtx,
  rental: Doc<"rentals">,
  now: number,
): Promise<ExtensionOptionsResult & { equipmentName: string }> {
  const inputs = await loadExtensionInputs(ctx, rental, now);
  return {
    equipmentName: inputs.equipmentName,
    ...extensionOptions({
      rental: {
        _id: rental._id,
        reservedEnd: rental.reservedEnd,
        pricePerHour: rental.pricePerHour,
      },
      equipmentStatus: inputs.equipmentStatus,
      otherRentals: inputs.otherRentals,
      userOverdueElsewhere: inputs.userOverdueElsewhere,
      now,
    }),
  };
}
