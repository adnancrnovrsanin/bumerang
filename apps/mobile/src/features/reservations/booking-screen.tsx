import { api } from '@bumerang/backend/convex/_generated/api';
import {
  buildHorizonDays,
  defaultSelectedDayStartMs,
  formatHour,
  isBelgradeDayStartInHorizon,
  TERM_END_HOURS,
  TERM_START_HOURS,
  type DaySlot,
  type TermValidationField,
} from '@bumerang/backend/convex/lib/availability';
import { extractAppError, OFFLINE_ERROR_MESSAGE } from '@bumerang/backend/convex/lib/errors';
import { calculateAmount, formatDinars } from '@bumerang/backend/convex/lib/pricing';
import {
  computeNextSlotRange,
  defaultBookingSelection,
  formatDurationHours,
  parseBookingRouteParams,
  validateBookingSelection,
  type SlotSelection,
} from '@bumerang/backend/convex/lib/reservationRules';
import { addCalendarDays, RESERVATION_HORIZON_DAYS } from '@bumerang/backend/convex/lib/time';
import { zodResolver } from '@hookform/resolvers/zod';
import type { DateValue } from '@internationalized/date';
import { useQuery } from 'convex/react';
import { router, Stack } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import {
  Alert,
  Button,
  Card,
  Dialog,
  FieldError,
  Label,
  Select,
  Separator,
  SkeletonGroup,
  Typography,
  useThemeColor,
} from 'heroui-native';
import { Calendar, EmptyState } from 'heroui-native-pro';
import { Fragment, useEffect, useMemo, useRef, useState, type JSX } from 'react';
import { Controller, useForm, type Control, type FieldPath } from 'react-hook-form';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SubmitButton } from '@/components/form/submit-button';
import {
  DaySlotTile,
  EquipmentHourlyPrice,
  EquipmentPhoto,
} from '@/components/kinds/equipment-kinds';
import { DetailRow } from '@/components/kinds/reservation-kinds';
import { DayHorizonStrip } from '@/features/catalog/day-horizon-strip';
import { createBookingSchema, type BookingFormValues } from '@/features/reservations/booking-schema';
import { useBelgradeClock } from '@/lib/belgrade-clock';
import {
  calendarDateToDayStartMs,
  dayStartMsToCalendarDate,
  formatSerbianDayLabel,
  formatTermDayAndHours,
} from '@/lib/belgrade-date';
import { isOfflineError, useGuardedMutation } from '@/lib/connection-gate';

const EMPTY_SLOTS: readonly DaySlot[] = [];
const SKELETON_DAY_PILLS = [0, 1, 2, 3, 4, 5] as const;
const SKELETON_SLOT_ROWS = [0, 1, 2, 3] as const;
const SKELETON_SLOT_COLS = [0, 1, 2] as const;
const SLOT_COLUMNS = 3;

const TERM_FIELD_PATH: Record<TermValidationField, keyof BookingFormValues> = {
  day: 'dayStartMs',
  startHour: 'startHour',
  endHour: 'endHour',
};

function chunkSlotRows(slots: readonly DaySlot[]): DaySlot[][] {
  const rows: DaySlot[][] = [];
  for (let index = 0; index < slots.length; index += SLOT_COLUMNS) {
    rows.push(slots.slice(index, index + SLOT_COLUMNS));
  }
  return rows;
}

function BookingLoadingView({ bottomInset }: { bottomInset: number }): JSX.Element {
  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: 'Rezervacija' }} />
      <ScrollView
        className="flex-1"
        contentContainerClassName="px-4 pt-4 pb-6"
        contentInsetAdjustmentBehavior="automatic">
        <View
          accessible
          accessibilityState={{ busy: true }}
          accessibilityLabel="Učitavanje rezervacije">
          <SkeletonGroup isLoading isSkeletonOnly className="gap-5">
            <Card>
              <Card.Body className="flex-row items-center gap-3.5">
                <SkeletonGroup.Item className="h-14 w-14 rounded-xl" />
                <View className="flex-1 gap-2">
                  <SkeletonGroup.Item className="h-4 w-3/4 rounded-md" />
                  <SkeletonGroup.Item className="h-4 w-28 rounded-md" />
                </View>
              </Card.Body>
            </Card>

            <View className="gap-3">
              <View className="flex-row items-center justify-between gap-3">
                <SkeletonGroup.Item className="h-5 w-16 rounded-md" />
                <SkeletonGroup.Item className="h-8 w-24 rounded-lg" />
              </View>
              <View className="flex-row gap-2">
                {SKELETON_DAY_PILLS.map((pill) => (
                  <SkeletonGroup.Item key={pill} className="h-[68px] w-[60px] rounded-xl" />
                ))}
              </View>
              <SkeletonGroup.Item className="h-4 w-36 rounded-md" />
            </View>

            <View className="gap-2.5">
              {SKELETON_SLOT_ROWS.map((row) => (
                <View key={row} className="flex-row gap-2.5">
                  {SKELETON_SLOT_COLS.map((col) => (
                    <SkeletonGroup.Item key={col} className="h-[58px] flex-1 rounded-xl" />
                  ))}
                </View>
              ))}
            </View>

            <View className="flex-row gap-3">
              <SkeletonGroup.Item className="h-12 flex-1 rounded-xl" />
              <SkeletonGroup.Item className="h-12 flex-1 rounded-xl" />
            </View>
          </SkeletonGroup>
        </View>
      </ScrollView>
      <View
        className="border-t border-border bg-surface px-4 pt-3"
        style={{ paddingBottom: Math.max(bottomInset, 16) }}>
        <SkeletonGroup isLoading isSkeletonOnly>
          <SkeletonGroup.Item className="h-12 w-full rounded-xl" />
        </SkeletonGroup>
      </View>
    </View>
  );
}

function BookingStatusEmptyView({
  screenTitle,
  title,
  description,
  icon,
}: {
  screenTitle: string;
  title: string;
  description: string;
  icon: SymbolViewProps['name'];
}): JSX.Element {
  const defaultForeground = useThemeColor('default-foreground');

  return (
    <View className="flex-1 items-center justify-center bg-background px-6">
      <Stack.Screen options={{ title: screenTitle }} />
      <EmptyState className="w-full max-w-md">
        <EmptyState.Header>
          <EmptyState.Media variant="icon">
            <SymbolView name={icon} size={22} tintColor={defaultForeground} />
          </EmptyState.Media>
          <EmptyState.Title>{title}</EmptyState.Title>
          <EmptyState.Description>{description}</EmptyState.Description>
        </EmptyState.Header>
        <EmptyState.Content>
          <Button variant="outline" onPress={() => router.navigate('/')}>
            <Button.Label>Nazad na katalog</Button.Label>
          </Button>
        </EmptyState.Content>
      </EmptyState>
    </View>
  );
}

type BookingHourSelectProps = {
  control: Control<BookingFormValues>;
  name: 'startHour' | 'endHour';
  label: string;
  hours: readonly number[];
  nativeIdPrefix: string;
  liveError?: string;
  isDisabled?: boolean;
  deps?: FieldPath<BookingFormValues>[];
  onSelectHour: (hour: number) => void;
};

function BookingHourSelect({
  control,
  name,
  label,
  hours,
  nativeIdPrefix,
  liveError,
  isDisabled = false,
  deps,
  onSelectHour,
}: BookingHourSelectProps): JSX.Element {
  const labelId = `${nativeIdPrefix}-label`;
  const errorId = `${nativeIdPrefix}-error`;

  return (
    <Controller
      control={control}
      name={name}
      rules={deps ? { deps } : undefined}
      render={({ field, fieldState }) => {
        const errorMessage = liveError ?? fieldState.error?.message;
        const isInvalid = Boolean(errorMessage);

        return (
          <View className="gap-1.5">
            <Label nativeID={labelId} isRequired isInvalid={isInvalid}>
              {label}
            </Label>
            <Select
              presentation="dialog"
              isDisabled={isDisabled}
              value={
                field.value !== null
                  ? { value: String(field.value), label: formatHour(field.value) }
                  : undefined
              }
              onValueChange={(option) => {
                if (!option || Array.isArray(option) || !option.value) {
                  return;
                }
                const parsedHour = Number(option.value);
                if (Number.isInteger(parsedHour)) {
                  field.onChange(parsedHour);
                  field.onBlur();
                  onSelectHour(parsedHour);
                }
              }}>
              <Select.Trigger
                ref={field.ref}
                onBlur={field.onBlur}
                className={
                  isInvalid
                    ? 'border-[1.5px] border-danger'
                    : 'border-[1.5px] border-transparent'
                }
                aria-labelledby={labelId}
                aria-describedby={isInvalid ? errorId : undefined}>
                <Select.Value className="tabular-nums" placeholder="Izaberi" />
                <Select.TriggerIndicator />
              </Select.Trigger>
              <Select.Portal>
                <Select.Overlay />
                <Select.Content presentation="dialog" isSwipeable={false}>
                  <View className="mb-2 flex-row items-center justify-between gap-3">
                    <Select.ListLabel className="px-0 py-0">{label}</Select.ListLabel>
                    <Select.Close aria-label="Zatvori" />
                  </View>
                  <ScrollView className="max-h-80" showsVerticalScrollIndicator>
                    {hours.map((hour, index) => {
                      const formatted = formatHour(hour);
                      return (
                        <Fragment key={hour}>
                          <Select.Item value={String(hour)} label={formatted}>
                            <Select.ItemLabel className="tabular-nums" />
                            <Select.ItemIndicator />
                          </Select.Item>
                          {index < hours.length - 1 ? <Separator /> : null}
                        </Fragment>
                      );
                    })}
                  </ScrollView>
                </Select.Content>
              </Select.Portal>
            </Select>
            <FieldError nativeID={errorId} isInvalid={isInvalid}>
              {errorMessage}
            </FieldError>
          </View>
        );
      }}
    />
  );
}

/**
 * M8 reservation booking screen with Belgrade 30-day picker, interactive 3x4 slot grid
 * synchronized with Početak/Kraj selects, live validation, and offline-gated submission.
 */
export function BookingScreen({
  rawParams,
}: {
  rawParams: {
    equipmentId?: string;
    day?: string;
    startHour?: string;
    endHour?: string;
  };
}): JSX.Element {
  const { todayStartMs, currentHourStartMs } = useBelgradeClock();
  const insets = useSafeAreaInsets();
  const mutedColor = useThemeColor('muted');
  const createReservation = useGuardedMutation(api.reservations.create);

  const [calendarOpen, setCalendarOpen] = useState(false);
  const [submitErrorState, setSubmitErrorState] = useState<{
    key: string;
    message: string;
  } | null>(null);
  const isSubmittingRef = useRef(false);
  const isMountedRef = useRef(true);

  const { equipmentId, day, startHour, endHour } = rawParams;
  const scopeKey = `${equipmentId ?? ''}|${day ?? ''}:${startHour ?? ''}:${endHour ?? ''}`;

  const [pickedSelection, setPickedSelection] = useState<{
    scopeKey: string;
    dayStartMs: number;
  } | null>(null);

  const [manualSelection, setManualSelection] = useState<{
    key: string;
    startHour: number | null;
    endHour: number | null;
  } | null>(null);

  const parsed = useMemo(
    () =>
      parseBookingRouteParams(
        { equipmentId, day, startHour, endHour },
        todayStartMs,
        currentHourStartMs,
      ),
    [equipmentId, day, startHour, endHour, todayStartMs, currentHourStartMs],
  );

  const pickedDayStartMs =
    pickedSelection?.scopeKey === scopeKey ? pickedSelection.dayStartMs : null;
  const candidateDayStartMs = pickedDayStartMs ?? parsed.dayStartMs;
  const selectedDayStartMs = isBelgradeDayStartInHorizon(candidateDayStartMs, todayStartMs)
    ? candidateDayStartMs
    : defaultSelectedDayStartMs(todayStartMs, currentHourStartMs);

  const horizonDays = useMemo(() => buildHorizonDays(todayStartMs), [todayStartMs]);
  const selectedCalendarDate = useMemo(
    () => dayStartMsToCalendarDate(selectedDayStartMs),
    [selectedDayStartMs],
  );
  const minCalendarDate = useMemo(() => dayStartMsToCalendarDate(todayStartMs), [todayStartMs]);
  const maxCalendarDate = useMemo(
    () => dayStartMsToCalendarDate(addCalendarDays(todayStartMs, RESERVATION_HORIZON_DAYS)),
    [todayStartMs],
  );

  const context = useQuery(api.reservations.getBookingContext, {
    equipmentId: parsed.equipmentId,
    dayStartMs: selectedDayStartMs,
    todayStartMs,
    currentHourStartMs,
  });

  const isContextOk = context?.status === 'ok';
  const isWorkingDay = isContextOk ? context.isWorkingDay : false;
  const slots = isContextOk ? context.slots : EMPTY_SLOTS;

  const dayScopeKey = `${scopeKey}|${selectedDayStartMs}`;
  const submitError =
    submitErrorState !== null && submitErrorState.key === dayScopeKey
      ? submitErrorState.message
      : null;
  const activeDayScopeRef = useRef(dayScopeKey);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    activeDayScopeRef.current = dayScopeKey;
  }, [dayScopeKey]);
  const scopedManual =
    manualSelection !== null && manualSelection.key === dayScopeKey ? manualSelection : null;
  const transferredRange =
    selectedDayStartMs === parsed.dayStartMs && parsed.initialRange !== null
      ? parsed.initialRange
      : null;
  const defaultRange = isContextOk ? defaultBookingSelection(slots) : null;

  const effectiveStartHour =
    scopedManual !== null
      ? scopedManual.startHour
      : transferredRange !== null
        ? transferredRange.startHour
        : (defaultRange?.startHour ?? null);

  const effectiveEndHour =
    scopedManual !== null
      ? scopedManual.endHour
      : transferredRange !== null
        ? transferredRange.endHour
        : (defaultRange?.endHour ?? null);

  const effectiveRange: SlotSelection =
    effectiveStartHour !== null && effectiveEndHour !== null
      ? { startHour: effectiveStartHour, endHour: effectiveEndHour }
      : null;

  const schema = useMemo(
    () =>
      createBookingSchema({
        todayStartMs,
        currentHourStartMs,
        isWorkingDay,
        slots,
      }),
    [todayStartMs, currentHourStartMs, isWorkingDay, slots],
  );

  const formValues = useMemo<BookingFormValues>(
    () => ({
      dayStartMs: selectedDayStartMs,
      startHour: effectiveStartHour,
      endHour: effectiveEndHour,
    }),
    [selectedDayStartMs, effectiveStartHour, effectiveEndHour],
  );

  const {
    control,
    handleSubmit,
    setError,
    clearErrors,
    formState: { isSubmitting },
  } = useForm<BookingFormValues>({
    resolver: zodResolver(schema),
    mode: 'onChange',
    reValidateMode: 'onChange',
    values: formValues,
  });

  if (context === undefined) {
    return <BookingLoadingView bottomInset={insets.bottom} />;
  }

  if (context.status === 'not_found') {
    return (
      <BookingStatusEmptyView
        screenTitle="Oprema nije pronađena"
        title="Oprema nije pronađena"
        description="Traženi primerak ne postoji ili više nije dostupan pod ovom adresom."
        icon={{ ios: 'magnifyingglass', android: 'search', web: 'search' }}
      />
    );
  }

  if (context.status === 'unavailable') {
    return (
      <BookingStatusEmptyView
        screenTitle="Nedostupna oprema"
        title="Oprema trenutno nije dostupna"
        description="Ovaj primerak je povučen na održavanje ili isključen iz upotrebe."
        icon={{ ios: 'wrench.and.screwdriver', android: 'build', web: 'build' }}
      />
    );
  }

  if (context.status === 'invalid_day') {
    return <BookingLoadingView bottomInset={insets.bottom} />;
  }

  const liveErrors = validateBookingSelection({
    dayStartMs: selectedDayStartMs,
    startHour: effectiveStartHour,
    endHour: effectiveEndHour,
    isWorkingDay: context.isWorkingDay,
    slots: context.slots,
    todayStartMs,
    currentHourStartMs,
  });

  const hasSelectedBoundary = effectiveStartHour !== null || effectiveEndHour !== null;
  const liveStartError = hasSelectedBoundary
    ? liveErrors.find((error) => error.field === 'startHour')?.message
    : undefined;
  const liveEndError = hasSelectedBoundary
    ? liveErrors.find((error) => error.field === 'endHour')?.message
    : undefined;

  const hasAnyFreeSlot = context.slots.some((slot) => slot.state === 'free');
  const slotRows = chunkSlotRows(context.slots);
  const canSubmitForm = context.isWorkingDay && context.eligibilityBlock === null && hasAnyFreeSlot;

  const handleSelectDay = (nextDayStartMs: number) => {
    if (isSubmitting || isSubmittingRef.current || nextDayStartMs === selectedDayStartMs) {
      return;
    }
    setPickedSelection({ scopeKey, dayStartMs: nextDayStartMs });
    setManualSelection(null);
    setSubmitErrorState(null);
    clearErrors();
  };

  const handlePressSlot = (tappedHour: number) => {
    if (isSubmitting || isSubmittingRef.current) {
      return;
    }
    const nextRange = computeNextSlotRange(effectiveRange, tappedHour, context.slots);
    setManualSelection({
      key: dayScopeKey,
      startHour: nextRange?.startHour ?? null,
      endHour: nextRange?.endHour ?? null,
    });
    setSubmitErrorState(null);
    clearErrors();
  };

  const handleSelectStartHour = (nextStartHour: number) => {
    if (isSubmitting || isSubmittingRef.current) {
      return;
    }
    setManualSelection({
      key: dayScopeKey,
      startHour: nextStartHour,
      endHour: effectiveEndHour,
    });
    setSubmitErrorState(null);
    clearErrors();
  };

  const handleSelectEndHour = (nextEndHour: number) => {
    if (isSubmitting || isSubmittingRef.current) {
      return;
    }
    setManualSelection({
      key: dayScopeKey,
      startHour: effectiveStartHour,
      endHour: nextEndHour,
    });
    setSubmitErrorState(null);
    clearErrors();
  };

  const handleOpenCalendar = () => {
    if (isSubmitting || isSubmittingRef.current) {
      return;
    }
    setCalendarOpen(true);
  };

  const handleCalendarOpenChange = (open: boolean) => {
    if (isSubmitting || isSubmittingRef.current) {
      return;
    }
    setCalendarOpen(open);
  };

  const handleConfirmCalendarDate = (nextDate: DateValue) => {
    if (isSubmitting || isSubmittingRef.current) {
      return;
    }
    handleSelectDay(calendarDateToDayStartMs(nextDate));
    setCalendarOpen(false);
  };

  const executeBooking = async (submittedValues: BookingFormValues): Promise<boolean> => {
    if (submittedValues.startHour === null || submittedValues.endHour === null) {
      return false;
    }

    const submittedDayScopeKey = dayScopeKey;
    const submittedDayStartMs = selectedDayStartMs;

    let result;
    try {
      result = await createReservation({
        equipmentId: context.equipment._id,
        dayStartMs: submittedDayStartMs,
        startHour: submittedValues.startHour,
        endHour: submittedValues.endHour,
      });
    } catch (error) {
      if (!isMountedRef.current || activeDayScopeRef.current !== submittedDayScopeKey) {
        return false;
      }
      if (isOfflineError(error)) {
        setSubmitErrorState({ key: submittedDayScopeKey, message: OFFLINE_ERROR_MESSAGE });
      } else {
        setSubmitErrorState({
          key: submittedDayScopeKey,
          message: extractAppError(error)?.message ?? 'Rezervacija nije uspela. Pokušaj ponovo.',
        });
      }
      return false;
    }

    if (!isMountedRef.current) {
      return false;
    }

    if (result.status === 'error') {
      if (activeDayScopeRef.current !== submittedDayScopeKey) {
        return false;
      }
      if (result.reason === 'invalid_term' && result.fieldErrors) {
        result.fieldErrors.forEach((err, index) => {
          setError(
            TERM_FIELD_PATH[err.field],
            { message: err.message },
            { shouldFocus: index === 0 },
          );
        });
      }
      setSubmitErrorState({ key: submittedDayScopeKey, message: result.message });
      return false;
    }

    router.replace({
      pathname: '/rezervacija/potvrda/[id]',
      params: { id: result.rentalId },
    });
    return true;
  };

  const runSubmit = async (): Promise<void> => {
    if (isSubmitting || isSubmittingRef.current || !canSubmitForm) {
      return;
    }
    isSubmittingRef.current = true;
    setSubmitErrorState(null);
    let didNavigate = false;
    try {
      await handleSubmit(async (submittedValues) => {
        didNavigate = await executeBooking(submittedValues);
      })();
    } finally {
      if (!didNavigate) {
        isSubmittingRef.current = false;
      }
    }
  };

  const submitForm = () => {
    void runSubmit();
  };

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: 'Rezervacija' }} />
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-5 px-4 pt-4 pb-6"
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic">
        <Card>
          <Card.Body className="flex-row items-center gap-3.5">
            <EquipmentPhoto
              photoUrl={context.equipment.photoUrl}
              type={context.equipment.type}
              aspectClassName="h-14 w-14 shrink-0"
              iconSize={22}
              accessibilityLabel={
                context.equipment.photoUrl ? context.equipment.name : 'Fotografija nije dostupna'
              }
            />
            <View className="min-w-0 flex-1 gap-1">
              <Typography type="body" weight="semibold" numberOfLines={2}>
                {context.equipment.name}
              </Typography>
              <EquipmentHourlyPrice pricePerHour={context.equipment.pricePerHour} />
            </View>
          </Card.Body>
        </Card>

        {context.eligibilityBlock !== null ? (
          <Alert status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>Rezervisanje nije moguće</Alert.Title>
              <Alert.Description>{context.eligibilityBlock.message}</Alert.Description>
            </Alert.Content>
          </Alert>
        ) : null}

        {context.isOverdueWithOtherUser ? (
          <Alert status="warning">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>Primerak je trenutno u prekoračenju</Alert.Title>
              <Alert.Description>
                Prethodni korisnik još nije vratio opremu. I dalje možeš da potvrdiš rezervaciju.
              </Alert.Description>
            </Alert.Content>
          </Alert>
        ) : null}

        <View className="gap-3">
          <View className="flex-row items-center justify-between gap-3">
            <Typography.Heading type="h4">Dan</Typography.Heading>
            <Button
              variant="outline"
              size="sm"
              isDisabled={isSubmitting}
              onPress={handleOpenCalendar}>
              <Button.Label>Kalendar</Button.Label>
            </Button>
          </View>

          <DayHorizonStrip
            days={horizonDays}
            selectedDayStartMs={selectedDayStartMs}
            isDisabled={isSubmitting}
            onSelectDay={handleSelectDay}
          />

          <Typography type="body-sm" weight="medium" color="muted">
            {formatSerbianDayLabel(selectedDayStartMs)}
          </Typography>
        </View>

        {submitError !== null ? (
          <Alert status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>{submitError}</Alert.Title>
            </Alert.Content>
          </Alert>
        ) : null}

        {!context.isWorkingDay ? (
          <EmptyState className="rounded-2xl border border-dashed border-border py-6">
            <EmptyState.Header>
              <EmptyState.Media variant="icon">
                <SymbolView
                  name={{ ios: 'calendar.badge.minus', android: 'event_busy', web: 'event_busy' }}
                  size={20}
                  tintColor={mutedColor}
                />
              </EmptyState.Media>
              <EmptyState.Title>Neradni dan</EmptyState.Title>
              <EmptyState.Description>
                Subotom i nedeljom oprema se ne preuzima i ne vraća.
              </EmptyState.Description>
            </EmptyState.Header>
          </EmptyState>
        ) : (
          <View className="gap-4">
            <View className="gap-2.5">
              {slotRows.map((row, rowIndex) => (
                <View key={rowIndex} className="flex-row gap-2.5">
                  {row.map((slot) => (
                    <View key={slot.startHour} className="flex-1">
                      <DaySlotTile
                        slot={slot}
                        isSelected={
                          effectiveRange !== null &&
                          slot.startHour >= effectiveRange.startHour &&
                          slot.startHour < effectiveRange.endHour
                        }
                        isDisabled={isSubmitting}
                        onPress={handlePressSlot}
                        accessibilityHint="Bira ili proširuje opseg sati za rezervaciju"
                      />
                    </View>
                  ))}
                  {row.length < SLOT_COLUMNS
                    ? Array.from({ length: SLOT_COLUMNS - row.length }, (_, spacerIndex) => (
                        <View key={`spacer-${spacerIndex}`} className="flex-1" />
                      ))
                    : null}
                </View>
              ))}
            </View>

            {!hasAnyFreeSlot ? (
              <Alert status="warning">
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Description>
                    Svi termini za izabrani dan su zauzeti ili prošli. Izaberi drugi radni dan.
                  </Alert.Description>
                </Alert.Content>
              </Alert>
            ) : null}

            <View className="flex-row items-start gap-3">
              <View className="flex-1">
                <BookingHourSelect
                  control={control}
                  name="startHour"
                  label="Početak"
                  hours={TERM_START_HOURS}
                  nativeIdPrefix="booking-start-hour"
                  liveError={liveStartError}
                  isDisabled={isSubmitting}
                  deps={['endHour']}
                  onSelectHour={handleSelectStartHour}
                />
              </View>
              <View className="flex-1">
                <BookingHourSelect
                  control={control}
                  name="endHour"
                  label="Kraj"
                  hours={TERM_END_HOURS}
                  nativeIdPrefix="booking-end-hour"
                  liveError={liveEndError}
                  isDisabled={isSubmitting}
                  deps={['startHour']}
                  onSelectHour={handleSelectEndHour}
                />
              </View>
            </View>

            {effectiveRange !== null && liveErrors.length === 0 ? (
              <Card>
                <Card.Body className="gap-1">
                  <DetailRow
                    label="Termin"
                    value={formatTermDayAndHours(
                      selectedDayStartMs,
                      effectiveRange.startHour,
                      effectiveRange.endHour,
                    )}
                    valueClassName="tabular-nums"
                  />
                  <DetailRow
                    label="Trajanje"
                    value={formatDurationHours(effectiveRange.endHour - effectiveRange.startHour)}
                    valueClassName="tabular-nums"
                  />
                  <DetailRow
                    label="Procena"
                    value={formatDinars(
                      calculateAmount(
                        context.equipment.pricePerHour,
                        (effectiveRange.endHour - effectiveRange.startHour) * 60,
                      ),
                    )}
                    valueClassName="tabular-nums font-semibold"
                  />
                </Card.Body>
              </Card>
            ) : null}

            <Typography type="body-sm" color="muted">
              Plaća se stvarno vreme korišćenja, posle vraćanja. Cena po satu je zaključana u
              trenutku rezervacije.
            </Typography>
          </View>
        )}
      </ScrollView>

      <View
        className="border-t border-border bg-surface px-4 pt-3"
        style={{ paddingBottom: Math.max(insets.bottom, 16) }}>
        <SubmitButton
          label="Potvrdi rezervaciju"
          isPending={isSubmitting}
          isDisabled={!canSubmitForm}
          onPress={submitForm}
        />
      </View>

      <Dialog isOpen={calendarOpen && !isSubmitting} onOpenChange={handleCalendarOpenChange}>
        <Dialog.Portal>
          <Dialog.Overlay isCloseOnPress={!isSubmitting} />
          <Dialog.Content className="w-full max-w-md self-center" isSwipeable={false}>
            <View className="mb-3 flex-row items-center justify-between gap-3">
              <Dialog.Title>Izaberi dan</Dialog.Title>
              <Dialog.Close isDisabled={isSubmitting} aria-label="Zatvori kalendar" />
            </View>
            <Calendar
              value={selectedCalendarDate}
              minValue={minCalendarDate}
              maxValue={maxCalendarDate}
              locale="sr-Latn-RS"
              firstDayOfWeek="mon"
              isDisabled={isSubmitting}
              accessibilityLabel="Kalendar dostupnosti za narednih 30 dana"
              onChange={handleConfirmCalendarDate}>
              <Calendar.Header>
                <Calendar.Heading />
                <Calendar.NavButton slot="previous" accessibilityLabel="Prethodni mesec" />
                <Calendar.NavButton slot="next" accessibilityLabel="Sledeći mesec" />
              </Calendar.Header>
              <Calendar.Grid>
                <Calendar.GridHeader>
                  <Calendar.HeaderCell />
                </Calendar.GridHeader>
                <Calendar.GridBody>
                  <Calendar.Cell />
                </Calendar.GridBody>
              </Calendar.Grid>
            </Calendar>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog>
    </View>
  );
}
