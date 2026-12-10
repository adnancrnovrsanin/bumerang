"use client";

import { Alert } from "@heroui/react";
import type { EquipmentStatus } from "@bumerang/backend/convex/lib/equipmentMeta";
import {
  formatBelgradeShortDay,
  formatBelgradeTimeRange,
} from "@bumerang/backend/convex/lib/time";
import { formatCancellationPreview, willCancelReservations } from "@/lib/equipment-lifecycle";

const PREVIEW_ITEMS_SHOWN = 5;

export type CancellationPreviewData = {
  total: number;
  items: ReadonlyArray<{
    _id: string;
    userName: string;
    reservedStart: number;
    reservedEnd: number;
  }>;
};

/** Shared preview banner of Rezervisano reservations cancelled by W9, W10, W14, or W15. */
export function CancellationPreviewAlert({
  currentStatus,
  targetStatus,
  reservedToCancel,
}: {
  currentStatus: EquipmentStatus;
  targetStatus: EquipmentStatus | null;
  reservedToCancel: CancellationPreviewData;
}) {
  const cancelling = willCancelReservations(currentStatus, targetStatus);
  const count = cancelling ? reservedToCancel.total : 0;

  return (
    <Alert status={cancelling && reservedToCancel.total > 0 ? "warning" : "default"}>
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Title>{formatCancellationPreview(count)}</Alert.Title>
        {cancelling && reservedToCancel.items.length > 0 ? (
          <Alert.Description>
            <ul className="flex flex-col gap-0.5">
              {reservedToCancel.items.map((item) => (
                <li key={item._id}>
                  {item.userName} · {formatBelgradeShortDay(item.reservedStart)} ·{" "}
                  {formatBelgradeTimeRange(item.reservedStart, item.reservedEnd)}
                </li>
              ))}
              {reservedToCancel.total > PREVIEW_ITEMS_SHOWN ? (
                <li>i još {reservedToCancel.total - reservedToCancel.items.length}</li>
              ) : null}
            </ul>
          </Alert.Description>
        ) : null}
      </Alert.Content>
    </Alert>
  );
}
