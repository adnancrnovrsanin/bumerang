"use client";

import { useEffect, useRef, useState } from "react";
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
  EQUIPMENT_STATUS_LABELS,
  type EquipmentStatus,
} from "@bumerang/backend/convex/lib/equipmentMeta";
import {
  OFFLINE_ERROR_MESSAGE,
  extractAppError,
} from "@bumerang/backend/convex/lib/errors";
import {
  calculateRentalAmount,
  formatDinars,
  formatDuration,
} from "@bumerang/backend/convex/lib/pricing";
import { getRentalOverdueInfo } from "@bumerang/backend/convex/lib/rentalMeta";
import {
  formatBelgradeShortDay,
  formatBelgradeTimeRange,
} from "@bumerang/backend/convex/lib/time";
import { STATUS_REASON_MAX } from "@bumerang/backend/convex/lib/validation";
import { useBelgradeNowMinuteMs } from "@/lib/clock";
import { isOfflineError, useGuardedMutation } from "@/lib/connection-gate";
import {
  formatCancellationPreview,
  formatCancelledToast,
  willCancelReservations,
} from "@/lib/rental-close";
import {
  rentalCloseSchema,
  type RentalCloseValues,
} from "@/lib/validation/rental-close";

const FORM_ID = "rental-close-form";
const MINUTE_MS = 60_000;
const PREVIEW_ITEMS_SHOWN = 5;

const STATUS_OPTIONS = [
  {
    value: "available",
    description: "Oprema je ipak stigla na fakultet.",
  },
  {
    value: "maintenance",
    description: "Oprema nije na fakultetu, a očekuje se da se vrati u upotrebu.",
  },
  {
    value: "excluded",
    description: "Oprema nije na fakultetu i više se ne izdaje.",
  },
] as const satisfies ReadonlyArray<{ value: EquipmentStatus; description: string }>;

/** A message that takes focus when it appears, so keyboard and screen reader users land on it. */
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

export function RentalCloseDialog({
  rentalId,
  isOpen,
  onOpenChange,
  onClosed,
}: {
  rentalId: string;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onClosed: () => void;
}) {
  const nowMs = useBelgradeNowMinuteMs();
  const preview = useQuery(api.adminRentalClose.getClosePreview, isOpen ? { rentalId } : "skip");
  const closeRental = useGuardedMutation(api.adminRentalClose.close);

  const [formError, setFormError] = useState<string | null>(null);
  const [closeSucceeded, setCloseSucceeded] = useState(false);
  const submittingRef = useRef(false);

  const form = useForm<RentalCloseValues>({
    resolver: zodResolver(rentalCloseSchema),
    defaultValues: { note: "", equipmentStatus: null },
    mode: "onTouched",
    shouldFocusError: true,
  });
  const chosenStatus = useWatch({ control: form.control, name: "equipmentStatus" });
  const isPending = form.formState.isSubmitting;

  // Forget a finished close once the dialog is shut, so the next open starts clean.
  if (!isOpen && closeSucceeded) {
    setCloseSucceeded(false);
  }

  function handleOpenChange(open: boolean) {
    if (!open) {
      form.reset();
      setFormError(null);
    }
    onOpenChange(open);
  }

  async function onSubmit(values: RentalCloseValues) {
    if (submittingRef.current || values.equipmentStatus === null) {
      return;
    }
    submittingRef.current = true;
    setFormError(null);

    try {
      const result = await closeRental({
        rentalId,
        note: values.note,
        equipmentStatus: values.equipmentStatus,
      });
      setCloseSucceeded(true);
      handleOpenChange(false);
      const cancelled = formatCancelledToast(result.cancelledCount);
      toast.success("Iznajmljivanje je zatvoreno.", {
        timeout: 5000,
        ...(cancelled !== null ? { description: cancelled } : {}),
      });
      onClosed();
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
      setFormError("Zatvaranje nije uspelo. Pokušaj ponovo.");
    } finally {
      submittingRef.current = false;
    }
  }

  const overdueInfo = preview ? getRentalOverdueInfo(preview.rental, nowMs) : null;
  const lockMessage = (() => {
    if (preview === null) return "Iznajmljivanje nije pronađeno.";
    // Our own close flips the live preview to "closed" before the dialog is gone; that is not a lock.
    if (preview === undefined || isPending || closeSucceeded || preview.rental.state === "active") {
      return null;
    }
    return preview.rental.state === "completed"
      ? "Korisnik je u međuvremenu vratio opremu."
      : "Iznajmljivanje je već zatvoreno.";
  })();
  const isLocked = lockMessage !== null;
  const isSubmitDisabled =
    preview === undefined || isLocked || chosenStatus === null || isPending;

  const cancelling =
    preview != null && willCancelReservations(preview.equipment.status, chosenStatus);

  return (
    <Modal.Backdrop isOpen={isOpen} onOpenChange={handleOpenChange}>
      <Modal.Container placement="auto">
        <Modal.Dialog className="sm:max-w-lg" aria-label="Zatvori iznajmljivanje">
          <Modal.CloseTrigger aria-label="Odustani od zatvaranja" />
          <Modal.Header>
            <Modal.Heading>Zatvori iznajmljivanje</Modal.Heading>
            {preview ? (
              <p className="mt-1 text-sm text-muted">
                {preview.equipment.name} · {preview.user.firstName} {preview.user.lastName}
                {overdueInfo !== null
                  ? ` · kasni ${formatDuration(Math.ceil(overdueInfo.overdueMs / MINUTE_MS))}`
                  : ""}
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
              <p className="text-sm text-foreground">
                Za opremu koja nije vraćena. Obračun ide do sada, stanje postaje Zatvoreno, a
                plaćanje Neplaćeno.
              </p>

              {lockMessage !== null ? <FocusedAlert message={lockMessage} /> : null}
              {formError !== null ? <FocusedAlert message={formError} /> : null}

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
                    isRequired
                    isInvalid={fieldState.invalid}
                    validationBehavior="aria"
                  >
                    <Label>Napomena (vidi je i korisnik)</Label>
                    <TextArea ref={field.ref} variant="secondary" rows={3} />
                    <Description className="tabular-nums">
                      {[...field.value].length} / {STATUS_REASON_MAX}
                    </Description>
                    <FieldError>{fieldState.error?.message}</FieldError>
                  </TextField>
                )}
              />

              <Controller
                name="equipmentStatus"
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
                    <Label>Status opreme posle zatvaranja</Label>
                    {STATUS_OPTIONS.map((option) => (
                      <Radio key={option.value} value={option.value}>
                        <Radio.Content>
                          <Radio.Control>
                            <Radio.Indicator />
                          </Radio.Control>
                          {EQUIPMENT_STATUS_LABELS[option.value]}
                        </Radio.Content>
                        <Description>{option.description}</Description>
                      </Radio>
                    ))}
                    <FieldError>{fieldState.error?.message}</FieldError>
                  </RadioGroup>
                )}
              />

              {preview != null && chosenStatus !== null ? (
                <Alert
                  status={cancelling && preview.reservedToCancel.total > 0 ? "warning" : "default"}
                >
                  <Alert.Indicator />
                  <Alert.Content>
                    <Alert.Title>
                      {formatCancellationPreview(
                        cancelling ? preview.reservedToCancel.total : 0,
                      )}
                    </Alert.Title>
                    {cancelling ? (
                      <Alert.Description>
                        <ul className="flex flex-col gap-0.5">
                          {preview.reservedToCancel.items.map((item) => (
                            <li key={item._id}>
                              {item.userName} · {formatBelgradeShortDay(item.reservedStart)} ·{" "}
                              {formatBelgradeTimeRange(item.reservedStart, item.reservedEnd)}
                            </li>
                          ))}
                          {preview.reservedToCancel.total > PREVIEW_ITEMS_SHOWN ? (
                            <li>
                              i još{" "}
                              {preview.reservedToCancel.total - preview.reservedToCancel.items.length}
                            </li>
                          ) : null}
                        </ul>
                      </Alert.Description>
                    ) : null}
                  </Alert.Content>
                </Alert>
              ) : null}

              {preview?.rental.actualStart !== undefined ? (
                <p className="text-sm font-medium text-foreground tabular-nums">
                  Konačan iznos:{" "}
                  {formatDinars(
                    calculateRentalAmount(
                      preview.rental.pricePerHour,
                      preview.rental.actualStart,
                      nowMs,
                    ).amount,
                  )}
                </p>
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
              variant="danger"
              isDisabled={isSubmitDisabled}
              isPending={isPending}
            >
              {({ isPending: pending }) => (
                <>
                  {pending ? <Spinner color="current" size="sm" /> : null}
                  Zatvori iznajmljivanje
                </>
              )}
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
