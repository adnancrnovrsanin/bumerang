"use client";

import { useEffect, useRef, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "convex/react";
import {
  Alert,
  Button,
  Chip,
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
  EQUIPMENT_STATUS_LABELS,
  type EquipmentStatus,
} from "@bumerang/backend/convex/lib/equipmentMeta";
import {
  OFFLINE_ERROR_MESSAGE,
  extractAppError,
} from "@bumerang/backend/convex/lib/errors";
import { STATUS_REASON_MAX } from "@bumerang/backend/convex/lib/validation";
import { CancellationPreviewAlert } from "@/components/equipment/cancellation-preview-alert";
import { isOfflineError, useGuardedMutation } from "@/lib/connection-gate";
import {
  formatCancelledToast,
  willCancelReservations,
} from "@/lib/equipment-lifecycle";
import {
  statusChangeSchema,
  type StatusChangeValues,
} from "@/lib/validation/equipment-lifecycle";

const FORM_ID = "equipment-status-change-form";

const STATUS_OPTIONS = [
  {
    value: "available",
    description: "U katalogu, može se rezervisati.",
  },
  {
    value: "maintenance",
    description: "Privremeno povučena radi održavanja ili popravke.",
  },
  {
    value: "excluded",
    description: "Trajno isključena iz upotrebe.",
  },
] as const satisfies ReadonlyArray<{ value: EquipmentStatus; description: string }>;

/** Focusable alert banner so keyboard and screen reader users land on status locks and errors. */
function FocusedAlert({ message }: { message: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, [message]);
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="alert"
      className="rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-focus"
    >
      <Alert status="danger">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>{message}</Alert.Title>
        </Alert.Content>
      </Alert>
    </div>
  );
}

export function StatusChangeDialog({
  equipmentId,
  isOpen,
  onOpenChange,
  onChanged,
}: {
  equipmentId: string | null;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged?: () => void;
}) {
  const preview = useQuery(
    api.equipment.getStatusChangePreview,
    isOpen && equipmentId !== null ? { equipmentId } : "skip",
  );
  const changeStatus = useGuardedMutation(api.equipment.changeStatus);

  const [formError, setFormError] = useState<string | null>(null);
  const [submitSucceeded, setSubmitSucceeded] = useState(false);
  const submittingRef = useRef(false);

  const form = useForm<StatusChangeValues>({
    resolver: zodResolver(statusChangeSchema),
    defaultValues: { toStatus: null, reason: "" },
    mode: "onTouched",
    shouldFocusError: true,
  });
  const chosenStatus = useWatch({ control: form.control, name: "toStatus" });
  const isPending = form.formState.isSubmitting;

  if (!isOpen && submitSucceeded) {
    setSubmitSucceeded(false);
  }

  function handleOpenChange(open: boolean) {
    if (!open) {
      form.reset();
      setFormError(null);
    }
    onOpenChange(open);
  }

  async function onSubmit(values: StatusChangeValues) {
    if (submittingRef.current || values.toStatus === null || equipmentId === null) {
      return;
    }
    submittingRef.current = true;
    setFormError(null);

    try {
      const result = await changeStatus({
        equipmentId,
        toStatus: values.toStatus,
        reason: values.reason,
      });
      setSubmitSucceeded(true);
      handleOpenChange(false);
      const cancelled = formatCancelledToast(result.cancelledCount);
      toast.success("Status opreme je promenjen.", {
        timeout: 5000,
        ...(cancelled !== null ? { description: cancelled } : {}),
      });
      onChanged?.();
    } catch (error) {
      if (isOfflineError(error)) {
        setFormError(OFFLINE_ERROR_MESSAGE);
        return;
      }
      const appErr = extractAppError(error);
      if (appErr !== null) {
        if (appErr.field === "reason") {
          form.setError("reason", { type: "server", message: appErr.message }, { shouldFocus: true });
        } else {
          setFormError(appErr.message);
        }
        return;
      }
      setFormError("Promena statusa nije uspela. Pokušaj ponovo.");
    } finally {
      submittingRef.current = false;
    }
  }

  const lockMessage = (() => {
    if (preview === null) return "Oprema nije pronađena.";
    if (preview === undefined || isPending || submitSucceeded) {
      return null;
    }
    if (chosenStatus !== null && preview.equipment.status === chosenStatus) {
      return "Status opreme je u međuvremenu promenjen.";
    }
    return null;
  })();
  const isLocked = lockMessage !== null;
  const isSubmitDisabled =
    preview === undefined || isLocked || chosenStatus === null || isPending;

  const cancelling =
    preview != null && willCancelReservations(preview.equipment.status, chosenStatus);
  const returningToAvailable =
    preview != null && preview.equipment.status !== "available" && chosenStatus === "available";

  return (
    <Modal.Backdrop isOpen={isOpen} onOpenChange={handleOpenChange}>
      <Modal.Container placement="auto">
        <Modal.Dialog className="sm:max-w-lg" aria-label="Promena statusa">
          <Modal.CloseTrigger aria-label="Odustani od promene statusa" />
          <Modal.Header>
            <Modal.Heading>Promena statusa</Modal.Heading>
            {preview ? (
              <p className="mt-1 text-sm text-muted">
                {preview.equipment.name} · sada {EQUIPMENT_STATUS_LABELS[preview.equipment.status]}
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
                name="toStatus"
                control={form.control}
                render={({ field, fieldState }) => (
                  <RadioGroup
                    name={field.name}
                    value={field.value}
                    onChange={(value) => field.onChange(value as EquipmentStatus)}
                    onBlur={field.onBlur}
                    isRequired
                    isInvalid={fieldState.invalid}
                    validationBehavior="aria"
                  >
                    <Label>Novi status opreme</Label>
                    {STATUS_OPTIONS.map((option) => {
                      const isCurrent = preview?.equipment.status === option.value;
                      return (
                        <Radio key={option.value} value={option.value} isDisabled={isCurrent}>
                          <Radio.Content>
                            <Radio.Control>
                              <Radio.Indicator />
                            </Radio.Control>
                            <span className="inline-flex flex-wrap items-center gap-2">
                              {EQUIPMENT_STATUS_LABELS[option.value]}
                              {isCurrent ? (
                                <Chip size="sm" variant="soft" color="default">
                                  <Chip.Label>Trenutni status</Chip.Label>
                                </Chip>
                              ) : null}
                            </span>
                          </Radio.Content>
                          <Description>{option.description}</Description>
                        </Radio>
                      );
                    })}
                    <FieldError>{fieldState.error?.message}</FieldError>
                  </RadioGroup>
                )}
              />

              <Controller
                name="reason"
                control={form.control}
                render={({ field, fieldState }) => (
                  <TextField
                    fullWidth
                    name={field.name}
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    autoComplete="off"
                    isRequired
                    isInvalid={fieldState.invalid}
                    validationBehavior="aria"
                  >
                    <Label>Razlog promene</Label>
                    <TextArea ref={field.ref} variant="secondary" rows={3} />
                    <Description className="tabular-nums">
                      {[...field.value].length} / {STATUS_REASON_MAX}
                    </Description>
                    <FieldError>{fieldState.error?.message}</FieldError>
                  </TextField>
                )}
              />

              {preview != null && chosenStatus !== null ? (
                <>
                  {cancelling ? (
                    <>
                      <CancellationPreviewAlert
                        currentStatus={preview.equipment.status}
                        targetStatus={chosenStatus}
                        reservedToCancel={preview.reservedToCancel}
                      />
                      {preview.activeRental !== null ? (
                        <Alert status="default">
                          <Alert.Indicator />
                          <Alert.Content>
                            <Alert.Title>
                              Aktivno iznajmljivanje ({preview.activeRental.userName}) završava se
                              normalno, bez mogućnosti produženja.
                            </Alert.Title>
                          </Alert.Content>
                        </Alert>
                      ) : null}
                    </>
                  ) : null}

                  {returningToAvailable ? (
                    <Alert status="accent">
                      <Alert.Indicator />
                      <Alert.Content>
                        <Alert.Title>
                          Povratak u status Dostupna automatski beleži i redovnu kontrolu sa
                          ishodom ispravna.
                        </Alert.Title>
                      </Alert.Content>
                    </Alert>
                  ) : null}
                </>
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
                  Potvrdi promenu
                </>
              )}
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
