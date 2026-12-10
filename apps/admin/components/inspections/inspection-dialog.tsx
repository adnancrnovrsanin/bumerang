"use client";

import { useRef, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "convex/react";
import {
  Alert,
  Button,
  Description,
  FieldError,
  Form,
  Label,
  Modal,
  Radio,
  RadioGroup,
  Spinner,
  TextArea,
  TextField,
  toast,
} from "@heroui/react";
import { api } from "@bumerang/backend/convex/_generated/api";
import {
  INSPECTION_OUTCOME_LABELS,
  type InspectionOutcome,
} from "@bumerang/backend/convex/lib/equipmentMeta";
import {
  OFFLINE_ERROR_MESSAGE,
  extractAppError,
} from "@bumerang/backend/convex/lib/errors";
import {
  computeInspectionDueAt,
  formatBelgradeDate,
} from "@bumerang/backend/convex/lib/time";
import { STATUS_REASON_MAX } from "@bumerang/backend/convex/lib/validation";
import { CancellationPreviewAlert } from "@/components/equipment/cancellation-preview-alert";
import { FocusedAlert } from "@/components/focused-alert";
import { useBelgradeNowMinuteMs } from "@/lib/clock";
import { isOfflineError, useGuardedMutation } from "@/lib/connection-gate";
import {
  formatCancelledToast,
  formatInspectionDialogSubtitle,
} from "@/lib/equipment-lifecycle";
import {
  inspectionSchema,
  type InspectionFormValues,
} from "@/lib/validation/equipment-lifecycle";
import { useBelgradeTodayStartMs } from "@/lib/today";

const FORM_ID = "equipment-inspection-form";

const OUTCOME_OPTIONS = [
  {
    value: "ok",
    description: "Na mestu za preuzimanje i vraćanje i ispravna.",
  },
  {
    value: "maintenance",
    description: "Povlači opremu na održavanje i otkazuje predstojeće rezervacije.",
  },
  {
    value: "excluded",
    description: "Trajno isključuje opremu (na primer, oprema nije na mestu).",
  },
] as const satisfies ReadonlyArray<{ value: InspectionOutcome; description: string }>;

/** W10 modal for recording a regular inspection from /kontrola or W6. */
export function InspectionDialog({
  equipmentId,
  isOpen,
  onOpenChange,
  onRecorded,
}: {
  equipmentId: string | null;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onRecorded?: () => void;
}) {
  const todayStartMs = useBelgradeTodayStartMs();
  const nowMs = useBelgradeNowMinuteMs();
  const preview = useQuery(
    api.inspections.getPreview,
    isOpen && equipmentId !== null ? { equipmentId, todayStartMs } : "skip",
  );
  const recordInspection = useGuardedMutation(api.inspections.record);

  const [formError, setFormError] = useState<string | null>(null);
  const [submitSucceeded, setSubmitSucceeded] = useState(false);
  const submittingRef = useRef(false);

  const form = useForm<InspectionFormValues>({
    resolver: zodResolver(inspectionSchema),
    defaultValues: { outcome: "ok", note: "" },
    mode: "onTouched",
    shouldFocusError: true,
  });
  const outcome = useWatch({ control: form.control, name: "outcome" });
  const isPending = form.formState.isSubmitting;

  if (!isOpen && submitSucceeded) {
    setSubmitSucceeded(false);
  }

  function handleOpenChange(open: boolean) {
    if (!open) {
      form.reset({ outcome: "ok", note: "" });
      setFormError(null);
    }
    onOpenChange(open);
  }

  async function onSubmit(values: InspectionFormValues) {
    if (submittingRef.current || equipmentId === null) {
      return;
    }
    submittingRef.current = true;
    setFormError(null);

    try {
      const result = await recordInspection({
        equipmentId,
        outcome: values.outcome,
        note: values.note,
      });
      setSubmitSucceeded(true);
      handleOpenChange(false);
      const cancelled = formatCancelledToast(result.cancelledCount);
      toast.success("Kontrola je sačuvana.", {
        timeout: 5000,
        ...(cancelled !== null ? { description: cancelled } : {}),
      });
      onRecorded?.();
    } catch (error) {
      if (isOfflineError(error)) {
        setFormError(OFFLINE_ERROR_MESSAGE);
        return;
      }
      const appErr = extractAppError(error);
      if (appErr !== null) {
        if (appErr.field === "note") {
          form.setError("note", { type: "server", message: appErr.message }, { shouldFocus: true });
        } else {
          setFormError(appErr.message);
        }
        return;
      }
      setFormError("Čuvanje kontrole nije uspelo. Pokušaj ponovo.");
    } finally {
      submittingRef.current = false;
    }
  }

  const lockMessage = (() => {
    if (preview === null) return "Oprema nije pronađena.";
    if (preview === undefined || isPending || submitSucceeded) {
      return null;
    }
    if (preview.equipment.status !== "available") {
      return "Status opreme je u međuvremenu promenjen.";
    }
    if (preview.activeRental !== null) {
      return "Oprema je u međuvremenu preuzeta i trenutno je kod korisnika.";
    }
    return null;
  })();
  const isLocked = lockMessage !== null;
  const isSubmitDisabled = preview === undefined || isLocked || isPending;

  const headingText = preview ? `Kontrola · ${preview.equipment.name}` : "Kontrola opreme";

  return (
    <Modal.Backdrop isOpen={isOpen} onOpenChange={handleOpenChange}>
      <Modal.Container placement="auto">
        <Modal.Dialog className="sm:max-w-lg" aria-label={headingText}>
          <Modal.CloseTrigger aria-label="Odustani od kontrole" />
          <Modal.Header>
            <Modal.Heading>{headingText}</Modal.Heading>
            {preview ? (
              <p className="mt-1 text-sm text-muted tabular-nums">
                {formatInspectionDialogSubtitle(preview.equipment)}
              </p>
            ) : null}
          </Modal.Header>
          <Modal.Body className="p-6">
            <Form
              id={FORM_ID}
              className="flex flex-col gap-4"
              validationBehavior="aria"
              onSubmit={(event) => {
                void form.handleSubmit(onSubmit)(event);
              }}
            >
              {lockMessage !== null ? <FocusedAlert message={lockMessage} /> : null}
              {formError !== null ? <FocusedAlert message={formError} /> : null}

              <Controller
                name="outcome"
                control={form.control}
                render={({ field, fieldState }) => (
                  <RadioGroup
                    name={field.name}
                    value={field.value}
                    onChange={(value) => field.onChange(value as InspectionOutcome)}
                    onBlur={field.onBlur}
                    isRequired
                    isInvalid={fieldState.invalid}
                    validationBehavior="aria"
                  >
                    <Label>Ishod kontrole</Label>
                    {OUTCOME_OPTIONS.map((option) => (
                      <Radio key={option.value} value={option.value}>
                        <Radio.Content>
                          <Radio.Control>
                            <Radio.Indicator />
                          </Radio.Control>
                          {INSPECTION_OUTCOME_LABELS[option.value]}
                        </Radio.Content>
                        <Description>{option.description}</Description>
                      </Radio>
                    ))}
                    <FieldError>{fieldState.error?.message}</FieldError>
                  </RadioGroup>
                )}
              />

              <Controller
                name="note"
                control={form.control}
                render={({ field, fieldState }) => (
                  <TextField
                    fullWidth
                    name={field.name}
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    autoComplete="off"
                    isRequired={outcome !== "ok"}
                    isInvalid={fieldState.invalid}
                    validationBehavior="aria"
                  >
                    <Label>Napomena</Label>
                    <TextArea ref={field.ref} variant="secondary" rows={3} />
                    <Description className="tabular-nums">
                      {[...field.value].length} / {STATUS_REASON_MAX} · Obavezna za održavanje i
                      isključivanje.
                    </Description>
                    <FieldError>{fieldState.error?.message}</FieldError>
                  </TextField>
                )}
              />

              {preview != null ? (
                outcome === "ok" ? (
                  <Alert status="accent">
                    <Alert.Indicator />
                    <Alert.Content>
                      <Alert.Title className="tabular-nums">
                        Sledeći rok kontrole:{" "}
                        {formatBelgradeDate(
                          computeInspectionDueAt(nowMs, preview.equipment.inspectionPeriodDays),
                        )}
                      </Alert.Title>
                    </Alert.Content>
                  </Alert>
                ) : (
                  <CancellationPreviewAlert
                    currentStatus={preview.equipment.status}
                    targetStatus={outcome}
                    reservedToCancel={preview.reservedToCancel}
                  />
                )
              ) : null}
            </Form>
          </Modal.Body>
          <Modal.Footer>
            <Button slot="close" variant="outline">
              Odustani
            </Button>
            <Button
              form={FORM_ID}
              type="submit"
              variant="primary"
              isDisabled={isSubmitDisabled}
              isPending={isPending}
            >
              {({ isPending: pending }) => (
                <>
                  {pending ? <Spinner color="current" size="sm" /> : null}
                  Sačuvaj kontrolu
                </>
              )}
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
