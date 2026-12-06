"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  Ban,
  Check,
  CircleCheckFill,
  CircleExclamation,
  Clock,
  Copy,
  Picture,
  Wrench,
} from "@gravity-ui/icons";
import { Button, Chip, Tooltip } from "@heroui/react";
import {
  EQUIPMENT_STATUS_LABELS,
  EQUIPMENT_TYPE_LABELS,
  type EquipmentStatus,
  type EquipmentType,
  type InspectionState,
  formatInspectionBadgeLabel,
} from "@bumerang/backend/convex/lib/equipmentMeta";
import {
  formatDinars,
  formatDinarsNumber,
} from "@bumerang/backend/convex/lib/pricing";
import {
  formatBelgradeDate,
  formatBelgradeDateTime,
} from "@bumerang/backend/convex/lib/time";

function joinClasses(...parts: Array<string | undefined>): string | undefined {
  const joined = parts.filter(Boolean).join(" ");
  return joined.length > 0 ? joined : undefined;
}

const STATUS_CHIP_CONFIG = {
  available: {
    color: "success",
    Icon: CircleCheckFill,
  },
  maintenance: {
    color: "warning",
    Icon: Wrench,
  },
  excluded: {
    color: "default",
    Icon: Ban,
  },
} as const satisfies Record<
  EquipmentStatus,
  { color: "success" | "warning" | "default"; Icon: typeof CircleCheckFill }
>;

export function EquipmentStatusChip({
  status,
  className,
}: {
  status: EquipmentStatus;
  className?: string;
}) {
  const { color, Icon } = STATUS_CHIP_CONFIG[status];

  return (
    <Chip className={className} color={color} variant="soft">
      <Icon className="size-3 shrink-0" aria-hidden="true" />
      <Chip.Label>{EQUIPMENT_STATUS_LABELS[status]}</Chip.Label>
    </Chip>
  );
}

export function EquipmentTypeLabel({
  type,
  className,
}: {
  type: EquipmentType;
  className?: string;
}) {
  return <span className={className}>{EQUIPMENT_TYPE_LABELS[type]}</span>;
}

export function InspectionDueIndicator({
  inspectionDueAt,
  inspectionState,
  emptyText = "—",
  className,
}: {
  inspectionDueAt: number;
  inspectionState: InspectionState;
  emptyText?: string;
  className?: string;
}) {
  if (inspectionState.kind === "notApplicable") {
    return (
      <span className={joinClasses("text-sm text-muted", className)}>
        {emptyText}
      </span>
    );
  }

  const formattedDate = formatBelgradeDate(inspectionDueAt);
  const badgeLabel = formatInspectionBadgeLabel(inspectionState);

  if (inspectionState.kind === "overdue" && badgeLabel !== null) {
    return (
      <span
        className={joinClasses(
          "inline-flex flex-wrap items-center gap-2",
          className,
        )}
      >
        <Chip color="danger" size="sm" variant="soft">
          <CircleExclamation className="size-3 shrink-0" aria-hidden="true" />
          <Chip.Label className="tabular-nums">{badgeLabel}</Chip.Label>
        </Chip>
        <span className="text-xs text-muted tabular-nums">{formattedDate}</span>
      </span>
    );
  }

  if (inspectionState.kind === "dueSoon" && badgeLabel !== null) {
    return (
      <span
        className={joinClasses(
          "inline-flex flex-wrap items-center gap-2",
          className,
        )}
      >
        <Chip color="warning" size="sm" variant="soft">
          <Clock className="size-3 shrink-0" aria-hidden="true" />
          <Chip.Label className="tabular-nums">{badgeLabel}</Chip.Label>
        </Chip>
        <span className="text-xs text-muted tabular-nums">{formattedDate}</span>
      </span>
    );
  }

  return (
    <span className={joinClasses("text-sm text-foreground tabular-nums", className)}>
      {formattedDate}
    </span>
  );
}

export function MoneyDisplay({
  amount,
  showUnit = true,
  className,
}: {
  amount: number;
  showUnit?: boolean;
  className?: string;
}) {
  return (
    <span className={joinClasses("tabular-nums", className)}>
      {showUnit ? formatDinars(amount) : formatDinarsNumber(amount)}
    </span>
  );
}

export function CountBadge({
  count,
  className,
}: {
  count: number;
  className?: string;
}) {
  if (count <= 0) {
    return (
      <span className={joinClasses("text-sm text-muted tabular-nums", className)}>
        0
      </span>
    );
  }

  return (
    <Chip className={className} color="warning" size="sm" variant="soft">
      <Chip.Label className="tabular-nums">{count}</Chip.Label>
    </Chip>
  );
}

export function BelgradeTimestamp({
  ms,
  showTime = true,
  className,
}: {
  ms: number;
  showTime?: boolean;
  className?: string;
}) {
  return (
    <time
      dateTime={new Date(ms).toISOString()}
      className={joinClasses("tabular-nums", className)}
    >
      {showTime ? formatBelgradeDateTime(ms) : formatBelgradeDate(ms)}
    </time>
  );
}

export function CopyableCode({
  value,
  label,
  className,
}: {
  value: string;
  label: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const resetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
      resetTimerRef.current = window.setTimeout(() => {
        setCopied(false);
        resetTimerRef.current = null;
      }, 2000);
    } catch {
      // Ignore clipboard failures in restricted browser contexts.
    }
  }

  return (
    <span className={joinClasses("inline-flex items-center gap-1.5", className)}>
      <code className="rounded-md bg-surface-secondary px-2 py-0.5 font-mono text-xs text-foreground">
        {value}
      </code>
      <Tooltip delay={0}>
        <Button
          isIconOnly
          size="sm"
          variant="ghost"
          aria-label={copied ? `${label}: kopirano` : `Kopiraj ${label}`}
          onPress={handleCopy}
        >
          {copied ? (
            <Check className="size-3.5 text-success" aria-hidden="true" />
          ) : (
            <Copy className="size-3.5" aria-hidden="true" />
          )}
        </Button>
        <Tooltip.Content>
          <p>{copied ? "Kopirano." : `Kopiraj ${label}`}</p>
        </Tooltip.Content>
      </Tooltip>
      <span role="status" aria-live="polite" className="sr-only">
        {copied ? "Kopirano." : ""}
      </span>
    </span>
  );
}

const PHOTO_SIZE_CONFIG = {
  sm: { px: 40, boxClass: "size-10 rounded-lg", iconClass: "size-4" },
  md: { px: 64, boxClass: "size-16 rounded-xl", iconClass: "size-5" },
  lg: { px: 112, boxClass: "size-28 rounded-2xl", iconClass: "size-7" },
} as const;

export function EquipmentPhoto({
  photoUrl,
  alt,
  size = "md",
  className,
}: {
  photoUrl: string | null;
  alt: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const config = PHOTO_SIZE_CONFIG[size];

  if (!photoUrl) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={joinClasses(
          "flex shrink-0 items-center justify-center border border-border/60 bg-surface-secondary text-muted",
          config.boxClass,
          className,
        )}
      >
        <Picture className={config.iconClass} aria-hidden="true" />
      </div>
    );
  }

  return (
    <div
      className={joinClasses(
        "relative shrink-0 overflow-hidden border border-border/60 bg-surface-secondary",
        config.boxClass,
        className,
      )}
    >
      <Image
        src={photoUrl}
        alt={alt}
        width={config.px}
        height={config.px}
        unoptimized
        className="size-full object-cover"
      />
    </div>
  );
}
