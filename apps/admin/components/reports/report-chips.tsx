"use client";

import { Ban, CircleCheck, CircleCheckFill, CircleExclamation, Wrench } from "@gravity-ui/icons";
import { Chip } from "@heroui/react";
import {
  PROBLEM_REPORT_DECISION_LABELS,
  PROBLEM_REPORT_STATUS_LABELS,
  type ProblemReportDecision,
  type ProblemReportStatus,
} from "@bumerang/backend/convex/lib/equipmentMeta";

const REPORT_STATUS_CHIP = {
  new: { color: "warning", Icon: CircleExclamation },
  processed: { color: "success", Icon: CircleCheckFill },
} as const satisfies Record<
  ProblemReportStatus,
  { color: "warning" | "success"; Icon: typeof CircleExclamation }
>;

const REPORT_DECISION_CHIP = {
  no_action: { color: "default", Icon: CircleCheck },
  maintenance: { color: "warning", Icon: Wrench },
  excluded: { color: "default", Icon: Ban },
} as const satisfies Record<
  ProblemReportDecision,
  { color: "default" | "warning"; Icon: typeof CircleCheck }
>;

export function ProblemReportStatusChip({
  status,
  size = "sm",
}: {
  status: ProblemReportStatus;
  size?: "sm" | "md";
}) {
  const { color, Icon } = REPORT_STATUS_CHIP[status];
  return (
    <Chip size={size} color={color} variant="soft">
      <Icon className="size-3 shrink-0" aria-hidden="true" />
      <Chip.Label>{PROBLEM_REPORT_STATUS_LABELS[status]}</Chip.Label>
    </Chip>
  );
}

export function ProblemReportDecisionChip({
  decision,
  size = "sm",
}: {
  decision: ProblemReportDecision;
  size?: "sm" | "md";
}) {
  const { color, Icon } = REPORT_DECISION_CHIP[decision];
  return (
    <Chip size={size} color={color} variant="soft">
      <Icon className="size-3 shrink-0" aria-hidden="true" />
      <Chip.Label>{PROBLEM_REPORT_DECISION_LABELS[decision]}</Chip.Label>
    </Chip>
  );
}
