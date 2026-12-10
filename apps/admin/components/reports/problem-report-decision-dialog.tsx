"use client";

import { useRef, useState } from "react";
import { Button, Modal, Spinner, toast } from "@heroui/react";
import { api } from "@bumerang/backend/convex/_generated/api";
import { reportProcessDecision } from "@bumerang/backend/convex/lib/equipmentLifecycle";
import {
  EQUIPMENT_STATUS_LABELS,
  type ProblemReportDecision,
} from "@bumerang/backend/convex/lib/equipmentMeta";
import {
  OFFLINE_ERROR_MESSAGE,
  extractAppError,
} from "@bumerang/backend/convex/lib/errors";
import { formatBelgradeDate } from "@bumerang/backend/convex/lib/time";
import type { FunctionReturnType } from "convex/server";
import { CancellationPreviewAlert } from "@/components/equipment/cancellation-preview-alert";
import { FocusedAlert } from "@/components/focused-alert";
import { EquipmentStatusChip } from "@/components/kinds/equipment-kinds";
import { isOfflineError, useGuardedMutation } from "@/lib/connection-gate";
import {
  formatCancelledToast,
  willCancelReservations,
} from "@/lib/equipment-lifecycle";

type ProblemReportDetailData = NonNullable<
  FunctionReturnType<typeof api.problemReports.getDetail>
>;

const DECISION_HEADING = {
  no_action: "Obraditi bez mera?",
  maintenance: "Poslati na održavanje?",
  excluded: "Isključiti opremu?",
} as const satisfies Record<ProblemReportDecision, string>;

/** W14 confirmation modal executed before persisting any of the three problem report decisions. */
export function ProblemReportDecisionDialog({
  detail,
  decision,
  isOpen,
  onOpenChange,
  onDecided,
}: {
  detail: ProblemReportDetailData;
  decision: ProblemReportDecision;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onDecided: () => void;
}) {
  const decideReport = useGuardedMutation(api.problemReports.decide);

  const [isPending, setIsPending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitSucceeded, setSubmitSucceeded] = useState(false);
  const submittingRef = useRef(false);

  if (!isOpen && submitSucceeded) {
    setSubmitSucceeded(false);
  }

  function handleOpenChange(open: boolean) {
    if (!open) {
      setFormError(null);
    }
    onOpenChange(open);
  }

  async function handleConfirm() {
    if (submittingRef.current) {
      return;
    }
    submittingRef.current = true;
    setIsPending(true);
    setFormError(null);

    try {
      const result = await decideReport({
        reportId: detail.report._id,
        decision,
      });
      setSubmitSucceeded(true);
      handleOpenChange(false);
      const cancelled = formatCancelledToast(result.cancelledCount);
      toast.success("Prijava je obrađena.", {
        timeout: 5000,
        ...(cancelled !== null ? { description: cancelled } : {}),
      });
      onDecided();
    } catch (error) {
      if (isOfflineError(error)) {
        setFormError(OFFLINE_ERROR_MESSAGE);
        return;
      }
      const appErr = extractAppError(error);
      if (appErr !== null) {
        setFormError(appErr.message);
        return;
      }
      setFormError("Obrada prijave nije uspela. Pokušaj ponovo.");
    } finally {
      submittingRef.current = false;
      setIsPending(false);
    }
  }

  const previewDecision = reportProcessDecision({
    reportStatus: "new",
    equipmentStatus: detail.equipment.status,
    decision,
    description: detail.report.description,
  });
  const willChangeStatus = previewDecision.ok && previewDecision.willChangeStatus;
  const targetStatus = previewDecision.ok ? previewDecision.targetStatus : null;

  const lockMessage =
    !isPending && !submitSucceeded && detail.report.status === "processed"
      ? "Drugi administrator je u međuvremenu obradio ovu prijavu."
      : null;
  const isLocked = lockMessage !== null;
  const heading = DECISION_HEADING[decision];

  return (
    <Modal.Backdrop isOpen={isOpen} onOpenChange={handleOpenChange}>
      <Modal.Container placement="auto">
        <Modal.Dialog className="sm:max-w-lg" aria-label={heading}>
          <Modal.CloseTrigger aria-label="Odustani od obrade prijave" />
          <Modal.Header>
            <Modal.Heading>{heading}</Modal.Heading>
            <p className="mt-1 text-sm text-muted tabular-nums">
              {detail.equipment.name} · prijava od {formatBelgradeDate(detail.report._creationTime)}
            </p>
          </Modal.Header>
          <Modal.Body className="flex flex-col gap-4 p-6">
            {lockMessage !== null ? <FocusedAlert message={lockMessage} /> : null}
            {formError !== null ? <FocusedAlert message={formError} /> : null}

            <dl className="grid gap-3 rounded-xl border border-separator bg-surface-secondary/60 p-4 text-sm">
              <div className="grid gap-1 sm:grid-cols-[8.5rem_1fr] sm:items-center sm:gap-3">
                <dt className="font-medium text-muted">Ishod</dt>
                <dd className="min-w-0 text-foreground">
                  {willChangeStatus && targetStatus !== null ? (
                    <EquipmentStatusChip status={targetStatus} />
                  ) : (
                    <span>
                      Status opreme ostaje isti ({EQUIPMENT_STATUS_LABELS[detail.equipment.status]}).
                      {decision !== "no_action"
                        ? " Bez novog unosa u istoriju statusa."
                        : ""}
                    </span>
                  )}
                </dd>
              </div>

              {willChangeStatus ? (
                <div className="grid gap-1 sm:grid-cols-[8.5rem_1fr] sm:gap-3">
                  <dt className="font-medium text-muted">Razlog u istoriji</dt>
                  <dd className="min-w-0 break-words text-foreground">
                    {detail.generatedStatusReason}
                  </dd>
                </div>
              ) : null}

              <div className="grid gap-1 sm:grid-cols-[8.5rem_1fr] sm:gap-3">
                <dt className="font-medium text-muted">Prijava</dt>
                <dd className="min-w-0 text-foreground">
                  Postaje Obrađena i više se ne može menjati.
                </dd>
              </div>
            </dl>

            {willCancelReservations(detail.equipment.status, targetStatus) ? (
              <CancellationPreviewAlert
                currentStatus={detail.equipment.status}
                targetStatus={targetStatus}
                reservedToCancel={detail.reservedToCancel}
              />
            ) : null}
          </Modal.Body>
          <Modal.Footer>
            <Button slot="close" variant="outline">
              Odustani
            </Button>
            <Button
              variant="primary"
              isDisabled={isLocked || isPending}
              isPending={isPending}
              onPress={() => {
                void handleConfirm();
              }}
            >
              {({ isPending: pending }) => (
                <>
                  {pending ? <Spinner color="current" size="sm" /> : null}
                  Potvrdi odluku
                </>
              )}
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
