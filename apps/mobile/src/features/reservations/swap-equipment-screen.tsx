import { api } from '@bumerang/backend/convex/_generated/api';
import { extractAppError, OFFLINE_ERROR_MESSAGE } from '@bumerang/backend/convex/lib/errors';
import { formatDinars } from '@bumerang/backend/convex/lib/pricing';
import { EQUIPMENT_TYPE_AVAILABLE_HEADINGS } from '@bumerang/backend/convex/lib/reservationRules';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { router, Stack } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import {
  Alert,
  Button,
  Card,
  Description,
  FieldError,
  Label,
  Radio,
  SkeletonGroup,
  Typography,
  useThemeColor,
  useToast,
} from 'heroui-native';
import { EmptyState, RadioButtonGroup } from 'heroui-native-pro';
import { useCallback, useEffect, useId, useMemo, useRef, useState, type JSX, type ReactNode } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { z } from 'zod';

import { SubmitButton } from '@/components/form/submit-button';
import { EquipmentPhoto } from '@/components/kinds/equipment-kinds';
import { PriceDeltaLabel } from '@/components/kinds/reservation-kinds';
import { CancelReservationDialog } from '@/features/reservations/cancel-reservation-dialog';
import { useBelgradeClock } from '@/lib/belgrade-clock';
import { formatReservationTermRange } from '@/lib/belgrade-date';
import { isOfflineError, useGuardedMutation } from '@/lib/connection-gate';

type SwapCandidatesResult = FunctionReturnType<typeof api.reservations.listSwapCandidates>;
type SwapCandidatesOk = Extract<SwapCandidatesResult, { status: 'ok' }>;
type SwapCandidate = SwapCandidatesOk['candidates'][number];
type SwapReservation = SwapCandidatesOk['reservation'];

type SwapFormValues = {
  targetEquipmentId: string;
};

const MISSING_CANDIDATE_MESSAGE = 'Izaberi zamenski primerak.';
const SKELETON_CANDIDATE_ROWS = [0, 1, 2] as const;

function createSwapSchema(
  candidates: readonly SwapCandidate[],
): z.ZodType<SwapFormValues, SwapFormValues> {
  const validIds = new Set<string>(candidates.map((candidate) => candidate.equipmentId));
  return z.object({
    targetEquipmentId: z
      .string()
      .min(1, MISSING_CANDIDATE_MESSAGE)
      .refine((value) => validIds.has(value), MISSING_CANDIDATE_MESSAGE),
  });
}

function formatCandidateAccessibilityLabel(candidate: SwapCandidate): string {
  const base = `${candidate.name}, ${formatDinars(candidate.pricePerHour)} po satu, procena ${formatDinars(candidate.newEstimatedAmount)}`;
  if (candidate.priceDelta > 0) {
    return `${base}, skuplje za ${formatDinars(candidate.priceDelta)}`;
  }
  if (candidate.priceDelta < 0) {
    return `${base}, jeftinije za ${formatDinars(Math.abs(candidate.priceDelta))}`;
  }
  return base;
}

function SwapLoadingView({ bottomInset }: { bottomInset: number }): JSX.Element {
  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: 'Zamena primerka' }} />
      <ScrollView
        className="flex-1"
        contentContainerClassName="px-4 pt-4 pb-6"
        contentInsetAdjustmentBehavior="automatic">
        <View
          accessible
          accessibilityState={{ busy: true }}
          accessibilityLabel="Učitavanje zamenskih primeraka">
          <SkeletonGroup isLoading isSkeletonOnly className="gap-4">
            <SkeletonGroup.Item className="h-[74px] w-full rounded-2xl" />

            <Card variant="secondary">
              <Card.Body className="gap-2">
                <SkeletonGroup.Item className="h-3.5 w-32 rounded-md" />
                <SkeletonGroup.Item className="h-5 w-48 rounded-md" />
                <SkeletonGroup.Item className="h-3.5 w-56 rounded-md" />
              </Card.Body>
            </Card>

            <View className="gap-3">
              <SkeletonGroup.Item className="h-5 w-44 rounded-md" />
              {SKELETON_CANDIDATE_ROWS.map((row) => (
                <View
                  key={row}
                  className="flex-row items-center gap-3 rounded-3xl bg-surface-secondary p-4">
                  <SkeletonGroup.Item className="h-12 w-12 rounded-xl" />
                  <View className="min-w-0 flex-1 gap-1.5">
                    <SkeletonGroup.Item className="h-4 w-40 rounded-md" />
                    <SkeletonGroup.Item className="h-3.5 w-48 rounded-md" />
                  </View>
                  <SkeletonGroup.Item className="h-6 w-6 rounded-full" />
                </View>
              ))}
            </View>
          </SkeletonGroup>
        </View>
      </ScrollView>

      <View
        className="gap-2.5 border-t border-border bg-surface px-4 pt-3"
        style={{ paddingBottom: Math.max(bottomInset, 16) }}>
        <SkeletonGroup isLoading isSkeletonOnly className="gap-2.5">
          <SkeletonGroup.Item className="h-12 w-full rounded-xl" />
          <SkeletonGroup.Item className="h-12 w-full rounded-xl" />
        </SkeletonGroup>
      </View>
    </View>
  );
}

function SwapStatusEmptyView({
  screenTitle,
  title,
  description,
  icon,
  iconTint,
  actionLabel,
  onAction,
}: {
  screenTitle: string;
  title: string;
  description: string;
  icon: SymbolViewProps['name'];
  iconTint: string;
  actionLabel: string;
  onAction: () => void;
}): JSX.Element {
  return (
    <View className="flex-1 items-center justify-center bg-background px-6">
      <Stack.Screen options={{ title: screenTitle }} />
      <EmptyState className="w-full max-w-md">
        <EmptyState.Header>
          <EmptyState.Media variant="icon">
            <SymbolView name={icon} size={22} tintColor={iconTint} />
          </EmptyState.Media>
          <EmptyState.Title>{title}</EmptyState.Title>
          <EmptyState.Description>{description}</EmptyState.Description>
        </EmptyState.Header>
        <EmptyState.Content>
          <Button variant="outline" onPress={onAction}>
            <Button.Label>{actionLabel}</Button.Label>
          </Button>
        </EmptyState.Content>
      </EmptyState>
    </View>
  );
}

function SwapScreenShell({
  reservation,
  bottomInset,
  primaryFooterAction,
  isKeepDisabled,
  children,
}: {
  reservation: SwapReservation;
  bottomInset: number;
  primaryFooterAction: ReactNode;
  isKeepDisabled: boolean;
  children: ReactNode;
}): JSX.Element {
  return (
    <>
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-4 px-4 pt-4 pb-6"
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic">
        <Alert status="warning">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Oprema kasni sa vraćanjem</Alert.Title>
            <Alert.Description>
              Pređi na slobodan primerak istog tipa u istom terminu ili sačekaj.
            </Alert.Description>
          </Alert.Content>
        </Alert>

        <Card variant="secondary">
          <Card.Body className="gap-1">
            <Typography type="body-sm" color="muted">
              Trenutna rezervacija
            </Typography>
            <Typography type="body" weight="semibold">
              {reservation.equipmentName}
            </Typography>
            <Typography type="body-sm" color="muted" className="tabular-nums">
              {`${formatReservationTermRange(reservation.reservedStart, reservation.reservedEnd)} · procena ${formatDinars(reservation.estimatedAmount)}`}
            </Typography>
          </Card.Body>
        </Card>

        {children}
      </ScrollView>

      <View
        className="gap-2.5 border-t border-border bg-surface px-4 pt-3"
        style={{ paddingBottom: Math.max(bottomInset, 16) }}>
        {primaryFooterAction}
        <Button
          size="lg"
          variant="outline"
          isDisabled={isKeepDisabled}
          onPress={() =>
            router.dismissTo({
              pathname: '/rezervacije/[id]',
              params: { id: reservation.rentalId },
            })
          }>
          <Button.Label>Zadrži postojeću</Button.Label>
        </Button>
      </View>
    </>
  );
}

function SwapEmptyCandidatesView({
  reservation,
  bottomInset,
  mutedColor,
  onOpenCancel,
}: {
  reservation: SwapReservation;
  bottomInset: number;
  mutedColor: string;
  onOpenCancel: () => void;
}): JSX.Element {
  return (
    <SwapScreenShell
      reservation={reservation}
      bottomInset={bottomInset}
      isKeepDisabled={false}
      primaryFooterAction={
        <Button size="lg" variant="danger-soft" onPress={onOpenCancel}>
          <Button.Label>Otkaži rezervaciju</Button.Label>
        </Button>
      }>
      <EmptyState className="rounded-2xl border border-dashed border-border py-6">
        <EmptyState.Header>
          <EmptyState.Media variant="icon">
            <SymbolView
              name={{
                ios: 'arrow.triangle.2.circlepath',
                android: 'swap_horiz',
                web: 'swap_horiz',
              }}
              size={20}
              tintColor={mutedColor}
            />
          </EmptyState.Media>
          <EmptyState.Title>Nema slobodnih zamenskih primeraka</EmptyState.Title>
          <EmptyState.Description>
            Trenutno nijedan drugi primerak istog tipa nije slobodan za tvoj termin. Možeš da
            sačekaš ili da otkažeš rezervaciju.
          </EmptyState.Description>
        </EmptyState.Header>
      </EmptyState>
    </SwapScreenShell>
  );
}

function SwapCandidatesForm({
  reservation,
  candidates,
  bottomInset,
}: {
  reservation: SwapReservation;
  candidates: readonly SwapCandidate[];
  bottomInset: number;
}): JSX.Element {
  const { toast } = useToast();
  const swapEquipment = useGuardedMutation(api.reservations.swapEquipment);

  const [submitError, setSubmitError] = useState<string | null>(null);
  const isSubmittingRef = useRef(false);
  const isMountedRef = useRef(true);

  const fieldId = useId();
  const headingId = `${fieldId}-heading`;
  const noteId = `${fieldId}-note`;
  const errorId = `${fieldId}-error`;

  const schema = useMemo(() => createSwapSchema(candidates), [candidates]);

  const {
    control,
    getValues,
    handleSubmit,
    setError,
    setValue,
    formState: { isSubmitting },
  } = useForm<SwapFormValues>({
    resolver: zodResolver(schema),
    mode: 'onSubmit',
    reValidateMode: 'onChange',
    defaultValues: {
      targetEquipmentId: '',
    },
  });

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const clearTargetSelection = useCallback(() => {
    setValue('targetEquipmentId', '', {
      shouldDirty: false,
      shouldTouch: false,
      shouldValidate: false,
    });
  }, [setValue]);

  const clearStaleTargetSelection = useCallback(() => {
    const currentTargetId = getValues('targetEquipmentId');
    if (
      currentTargetId !== '' &&
      !candidates.some((candidate) => candidate.equipmentId === currentTargetId)
    ) {
      clearTargetSelection();
    }
  }, [candidates, clearTargetSelection, getValues]);

  useEffect(() => {
    clearStaleTargetSelection();
  }, [clearStaleTargetSelection]);

  const executeSwap = async (submittedValues: SwapFormValues): Promise<boolean> => {
    const targetStillAvailable = candidates.some(
      (candidate) => candidate.equipmentId === submittedValues.targetEquipmentId,
    );
    if (!targetStillAvailable) {
      clearTargetSelection();
      setError('targetEquipmentId', { message: MISSING_CANDIDATE_MESSAGE }, { shouldFocus: true });
      return false;
    }

    try {
      const result = await swapEquipment({
        rentalId: reservation.rentalId,
        targetEquipmentId: submittedValues.targetEquipmentId,
      });

      if (!isMountedRef.current) {
        return false;
      }

      if (result.status === 'error') {
        if (result.reason === 'candidate_unavailable') {
          clearTargetSelection();
        }
        setSubmitError(result.message);
        return false;
      }

      toast.show({
        variant: 'success',
        label: 'Primerak je zamenjen.',
      });
      router.dismissTo({
        pathname: '/rezervacije/[id]',
        params: { id: reservation.rentalId },
      });
      return true;
    } catch (error) {
      if (!isMountedRef.current) {
        return false;
      }
      if (isOfflineError(error)) {
        setSubmitError(OFFLINE_ERROR_MESSAGE);
      } else {
        setSubmitError(
          extractAppError(error)?.message ?? 'Zamena primerka nije uspela. Pokušaj ponovo.',
        );
      }
      return false;
    }
  };

  const runSubmit = async (): Promise<void> => {
    if (isSubmitting || isSubmittingRef.current) {
      return;
    }
    isSubmittingRef.current = true;
    setSubmitError(null);
    clearStaleTargetSelection();

    let didSucceed = false;
    try {
      await handleSubmit(async (submittedValues) => {
        didSucceed = await executeSwap(submittedValues);
      })();
    } finally {
      if (!didSucceed) {
        isSubmittingRef.current = false;
      }
    }
  };

  const submitForm = () => {
    void runSubmit();
  };

  return (
    <SwapScreenShell
      reservation={reservation}
      bottomInset={bottomInset}
      isKeepDisabled={isSubmitting}
      primaryFooterAction={
        <SubmitButton label="Potvrdi zamenu" isPending={isSubmitting} onPress={submitForm} />
      }>
      <View className="gap-3">
        <Typography.Heading type="h4" nativeID={headingId}>
          {EQUIPMENT_TYPE_AVAILABLE_HEADINGS[reservation.equipmentType]}
        </Typography.Heading>

        {submitError !== null ? (
          <Alert status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>{submitError}</Alert.Title>
            </Alert.Content>
          </Alert>
        ) : null}

        <Controller
          control={control}
          name="targetEquipmentId"
          render={({ field, fieldState }) => {
            const hasValidSelection = candidates.some(
              (candidate) => candidate.equipmentId === field.value,
            );
            const effectiveValue = hasValidSelection ? field.value : undefined;
            const ariaDescribedBy = fieldState.invalid ? `${errorId} ${noteId}` : noteId;

            return (
              <View className="gap-2">
                <RadioButtonGroup
                  variant="secondary"
                  value={effectiveValue}
                  isInvalid={fieldState.invalid}
                  isDisabled={isSubmitting}
                  aria-labelledby={headingId}
                  aria-describedby={ariaDescribedBy}
                  onValueChange={(nextValue: string) => {
                    field.onChange(nextValue);
                    field.onBlur();
                    setSubmitError(null);
                  }}>
                  {candidates.map((candidate, index) => (
                    <RadioButtonGroup.Item
                      key={candidate.equipmentId}
                      ref={index === 0 ? field.ref : undefined}
                      value={candidate.equipmentId}
                      onBlur={field.onBlur}
                      accessibilityLabel={formatCandidateAccessibilityLabel(candidate)}>
                      <EquipmentPhoto
                        photoUrl={candidate.photoUrl}
                        type={candidate.type}
                        aspectClassName="h-12 w-12 shrink-0"
                        iconSize={20}
                        accessibilityLabel={
                          candidate.photoUrl ? candidate.name : 'Fotografija nije dostupna'
                        }
                      />
                      <RadioButtonGroup.ItemContent className="min-w-0 gap-0.5">
                        <Label>{candidate.name}</Label>
                        <View className="flex-row flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <Description className="tabular-nums">
                            {`${formatDinars(candidate.pricePerHour)}/h · procena ${formatDinars(candidate.newEstimatedAmount)}`}
                          </Description>
                          <PriceDeltaLabel delta={candidate.priceDelta} />
                        </View>
                      </RadioButtonGroup.ItemContent>
                      <Radio />
                    </RadioButtonGroup.Item>
                  ))}
                </RadioButtonGroup>

                <FieldError nativeID={errorId} isInvalid={fieldState.invalid}>
                  {fieldState.error?.message}
                </FieldError>

                <Typography type="body-sm" color="muted" nativeID={noteId}>
                  Važi cena izabranog primerka u trenutku zamene.
                </Typography>
              </View>
            );
          }}
        />
      </View>
    </SwapScreenShell>
  );
}

function SwapReadyView({
  reservation,
  candidates,
}: {
  reservation: SwapReservation;
  candidates: readonly SwapCandidate[];
}): JSX.Element {
  const insets = useSafeAreaInsets();
  const mutedColor = useThemeColor('muted');
  const [cancelOpen, setCancelOpen] = useState(false);

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: 'Zamena primerka' }} />

      {candidates.length > 0 ? (
        <SwapCandidatesForm
          key={reservation.rentalId}
          reservation={reservation}
          candidates={candidates}
          bottomInset={insets.bottom}
        />
      ) : (
        <SwapEmptyCandidatesView
          reservation={reservation}
          bottomInset={insets.bottom}
          mutedColor={mutedColor}
          onOpenCancel={() => setCancelOpen(true)}
        />
      )}

      <CancelReservationDialog
        target={
          cancelOpen
            ? {
                rentalId: reservation.rentalId,
                equipmentName: reservation.equipmentName,
                reservedStart: reservation.reservedStart,
                reservedEnd: reservation.reservedEnd,
              }
            : null
        }
        onClose={() => setCancelOpen(false)}
        onCancelled={() => router.dismissTo('/rezervacije')}
      />
    </View>
  );
}

/**
 * M9 equipment swap screen for an upcoming reservation whose assigned unit is
 * overdue with another user, allowing atomic replacement or cancellation.
 */
export function SwapEquipmentScreen({ rentalId }: { rentalId: string }): JSX.Element {
  const { todayStartMs, currentHourStartMs } = useBelgradeClock();
  const insets = useSafeAreaInsets();
  const [defaultForeground, successColor] = useThemeColor(['default-foreground', 'success']);

  const data = useQuery(api.reservations.listSwapCandidates, {
    rentalId,
    todayStartMs,
    currentHourStartMs,
  });

  if (data === undefined) {
    return <SwapLoadingView bottomInset={insets.bottom} />;
  }

  if (data.status === 'not_found') {
    return (
      <SwapStatusEmptyView
        screenTitle="Rezervacija nije pronađena"
        title="Rezervacija nije pronađena"
        description="Tražena rezervacija ne postoji ili joj nemaš pristup."
        icon={{ ios: 'magnifyingglass', android: 'search', web: 'search' }}
        iconTint={defaultForeground}
        actionLabel="Moje rezervacije"
        onAction={() => router.dismissTo('/rezervacije')}
      />
    );
  }

  if (data.status === 'not_upcoming') {
    return (
      <SwapStatusEmptyView
        screenTitle="Zamena primerka"
        title="Rezervacija više nije predstojeća"
        description="Status ovog iznajmljivanja se u međuvremenu promenio."
        icon={{ ios: 'calendar.badge.exclamationmark', android: 'event_busy', web: 'event_busy' }}
        iconTint={defaultForeground}
        actionLabel="Moje rezervacije"
        onAction={() => router.dismissTo('/rezervacije')}
      />
    );
  }

  if (data.status === 'not_overdue') {
    return (
      <SwapStatusEmptyView
        screenTitle="Zamena primerka"
        title="Oprema je u međuvremenu vraćena"
        description="Prethodni korisnik je vratio opremu, pa zamena primerka više nije potrebna."
        icon={{ ios: 'checkmark.circle', android: 'check_circle', web: 'check_circle' }}
        iconTint={successColor}
        actionLabel="Nazad na rezervaciju"
        onAction={() =>
          router.dismissTo({
            pathname: '/rezervacije/[id]',
            params: { id: rentalId },
          })
        }
      />
    );
  }

  return <SwapReadyView reservation={data.reservation} candidates={data.candidates} />;
}
