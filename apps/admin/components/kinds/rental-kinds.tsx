"use client";

import {
  Ban,
  CircleCheck,
  CircleCheckFill,
  CircleExclamation,
  Clock,
  TriangleExclamation,
} from "@gravity-ui/icons";
import { Chip } from "@heroui/react";
import { formatEndangeredReservations } from "@bumerang/backend/convex/lib/rentalMeta";
import { BelgradeTimestamp } from "@/components/kinds/equipment-kinds";
import {
  formatOverdueLabel,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  type PaymentMethod,
  type PaymentStatus,
  RENTAL_STATE_LABELS,
  type RentalState,
} from "@/lib/rental-list";

function joinClasses(...parts: Array<string | undefined>): string | undefined {
  const joined = parts.filter(Boolean).join(" ");
  return joined.length > 0 ? joined : undefined;
}

type ChipColor = "default" | "accent" | "success" | "warning";

const RENTAL_STATE_CHIP_CONFIG = {
  reserved: { color: "default", Icon: Clock },
  active: { color: "accent", Icon: CircleCheck },
  completed: { color: "success", Icon: CircleCheckFill },
  closed: { color: "warning", Icon: CircleCheck },
  cancelled: { color: "default", Icon: Ban },
  expired: { color: "default", Icon: Ban },
} as const satisfies Record<RentalState, { color: ChipColor; Icon: typeof Clock }>;

const PAYMENT_STATUS_CHIP_CONFIG = {
  unpaid: { color: "warning", Icon: CircleExclamation },
  paid: { color: "success", Icon: CircleCheckFill },
} as const satisfies Record<PaymentStatus, { color: ChipColor; Icon: typeof Clock }>;

export function RentalStateChip({
  state,
  className,
}: {
  state: RentalState;
  className?: string;
}) {
  const { color, Icon } = RENTAL_STATE_CHIP_CONFIG[state];

  return (
    <Chip className={className} color={color} variant="soft">
      <Icon className="size-3 shrink-0" aria-hidden="true" />
      <Chip.Label>{RENTAL_STATE_LABELS[state]}</Chip.Label>
    </Chip>
  );
}

export function PaymentStatusChip({
  status,
  className,
}: {
  status: PaymentStatus;
  className?: string;
}) {
  const { color, Icon } = PAYMENT_STATUS_CHIP_CONFIG[status];

  return (
    <Chip className={className} color={color} variant="soft">
      <Icon className="size-3 shrink-0" aria-hidden="true" />
      <Chip.Label>{PAYMENT_STATUS_LABELS[status]}</Chip.Label>
    </Chip>
  );
}

export function OverdueIndicator({
  overdueMs,
  className,
}: {
  overdueMs: number;
  className?: string;
}) {
  return (
    <Chip className={className} color="danger" size="sm" variant="soft">
      <TriangleExclamation className="size-3 shrink-0" aria-hidden="true" />
      <Chip.Label className="tabular-nums">{formatOverdueLabel(overdueMs)}</Chip.Label>
    </Chip>
  );
}

export function EndangeredIndicator({
  count,
  className,
}: {
  count: number;
  className?: string;
}) {
  const label = formatEndangeredReservations(count);
  if (label === null) {
    return null;
  }

  return (
    <Chip className={className} color="warning" size="sm" variant="soft">
      <TriangleExclamation className="size-3 shrink-0" aria-hidden="true" />
      <Chip.Label className="tabular-nums">{label}</Chip.Label>
    </Chip>
  );
}

export function RentalUserLabel({
  user,
  className,
}: {
  user: { firstName: string; lastName: string; username: string };
  className?: string;
}) {
  return (
    <span className={joinClasses("flex min-w-0 flex-col", className)}>
      <span className="truncate text-sm font-medium text-foreground">
        {user.firstName} {user.lastName}
      </span>
      <span className="truncate text-xs text-muted">@{user.username}</span>
    </span>
  );
}

export function RentalPaymentSummary({
  status,
  method,
  paidAt,
  className,
}: {
  status?: PaymentStatus;
  method?: PaymentMethod;
  paidAt?: number;
  className?: string;
}) {
  if (status === undefined) {
    return <span className={joinClasses("text-sm text-muted", className)}>—</span>;
  }

  return (
    <span className={joinClasses("inline-flex flex-col items-start gap-1", className)}>
      <PaymentStatusChip status={status} />
      {method !== undefined || paidAt !== undefined ? (
        <span className="text-xs text-muted">
          {method !== undefined ? PAYMENT_METHOD_LABELS[method] : null}
          {method !== undefined && paidAt !== undefined ? " · " : null}
          {paidAt !== undefined ? <BelgradeTimestamp ms={paidAt} showTime={false} /> : null}
        </span>
      ) : null}
    </span>
  );
}
