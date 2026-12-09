import { api } from '@bumerang/backend/convex/_generated/api';
import { extractAppError, OFFLINE_ERROR_MESSAGE } from '@bumerang/backend/convex/lib/errors';
import { formatDinars } from '@bumerang/backend/convex/lib/pricing';
import { formatBelgradeTime } from '@bumerang/backend/convex/lib/time';
import { useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import {
  Alert,
  Button,
  Description,
  Label,
  Radio,
  SkeletonGroup,
  Spinner,
  Typography,
  useThemeColor,
  useToast,
} from 'heroui-native';
import { EmptyState, RadioButtonGroup } from 'heroui-native-pro';
import { useEffect, useId, useRef, useState, type JSX } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useBelgradeClock } from '@/lib/belgrade-clock';
import { isOfflineError, useGuardedMutation } from '@/lib/connection-gate';

const SKELETON_OPTION_ROWS = [0, 1, 2] as const;

type ExtensionOptionsData = NonNullable<FunctionReturnType<typeof api.rentals.getExtensionOptions>>;
type SubmitErrorState = { forEnd: number; message: string };

function closeExtensionSheet(): void {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace('/aktivno');
  }
}

function ExtensionLoadingView({ bottomInset }: { bottomInset: number }): JSX.Element {
  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="gap-4 px-5 pt-6"
      contentContainerStyle={{ paddingBottom: Math.max(bottomInset, 16) + 16 }}
      contentInsetAdjustmentBehavior="automatic">
      <View
        accessible
        accessibilityState={{ busy: true }}
        accessibilityLabel="Učitavanje opcija za produženje">
        <SkeletonGroup isLoading isSkeletonOnly className="gap-4">
          <View className="gap-1.5">
            <SkeletonGroup.Item className="h-7 w-32 rounded-md" />
            <SkeletonGroup.Item className="h-4 w-56 rounded-md" />
          </View>

          <View className="gap-2.5">
            {SKELETON_OPTION_ROWS.map((row) => (
              <View
                key={row}
                className="flex-row items-center justify-between gap-3 rounded-3xl bg-surface-secondary p-4">
                <View className="min-w-0 flex-1 gap-1.5">
                  <SkeletonGroup.Item className="h-4 w-16 rounded-md" />
                  <SkeletonGroup.Item className="h-3.5 w-36 rounded-md" />
                </View>
                <SkeletonGroup.Item className="h-6 w-6 rounded-full" />
              </View>
            ))}
          </View>

          <View className="gap-2.5">
            <SkeletonGroup.Item className="h-11 w-full rounded-xl" />
            <SkeletonGroup.Item className="h-11 w-full rounded-xl" />
          </View>
        </SkeletonGroup>
      </View>
    </ScrollView>
  );
}

/**
 * Form sheet for extending an active rental by whole hours up to 20:00 Belgrade time.
 * Handles loading, inactive/missing rental, blocked reasons, optional conflict notice, and submit.
 */
export function ExtensionSheetScreen({ rentalId }: { rentalId: string }): JSX.Element {
  const { currentHourStartMs } = useBelgradeClock();
  const insets = useSafeAreaInsets();
  const { toast } = useToast();
  const [defaultForeground, accentForeground] = useThemeColor([
    'default-foreground',
    'accent-foreground',
  ]);

  const data = useQuery(api.rentals.getExtensionOptions, {
    rentalId,
    currentHourStartMs,
  });
  const extend = useGuardedMutation(api.rentals.extend);

  const [selectedEnd, setSelectedEnd] = useState<number | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [didSucceed, setDidSucceed] = useState(false);
  const [frozenData, setFrozenData] = useState<ExtensionOptionsData | null>(null);
  const [submitError, setSubmitError] = useState<SubmitErrorState | null>(null);

  const isMountedRef = useRef(true);
  const isSubmittingRef = useRef(false);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const fieldId = useId();
  const headingId = `${fieldId}-heading`;
  const errorId = `${fieldId}-error`;

  const displayData = frozenData ?? data;
  const activeOptions =
    displayData != null && displayData.blocked === null ? displayData.options : null;
  const optionsSignature =
    activeOptions !== null && activeOptions.length > 0
      ? activeOptions.map((option) => option.end).join(',')
      : '';

  const [prevOptionsSignature, setPrevOptionsSignature] = useState(optionsSignature);
  if (prevOptionsSignature !== optionsSignature) {
    setPrevOptionsSignature(optionsSignature);
    if (!isPending && !didSucceed && displayData !== undefined) {
      if (activeOptions === null || activeOptions.length === 0) {
        setSelectedEnd(null);
        setSubmitError(null);
      } else {
        if (selectedEnd !== null && !activeOptions.some((option) => option.end === selectedEnd)) {
          setSelectedEnd(null);
        }
        if (
          submitError !== null &&
          !activeOptions.some((option) => option.end === submitError.forEnd)
        ) {
          setSubmitError(null);
        }
      }
    }
  }

  if (displayData === undefined) {
    return <ExtensionLoadingView bottomInset={insets.bottom} />;
  }

  if (displayData === null) {
    return (
      <View className="flex-1 items-center justify-center bg-background px-5">
        <EmptyState className="w-full max-w-md">
          <EmptyState.Header>
            <EmptyState.Media variant="icon">
              <SymbolView
                name={{ ios: 'clock', android: 'schedule', web: 'schedule' }}
                size={22}
                tintColor={defaultForeground}
              />
            </EmptyState.Media>
            <EmptyState.Title>Iznajmljivanje više nije aktivno</EmptyState.Title>
          </EmptyState.Header>
          <EmptyState.Content>
            <Button variant="ghost" onPress={closeExtensionSheet}>
              <Button.Label>Zatvori</Button.Label>
            </Button>
          </EmptyState.Content>
        </EmptyState>
      </View>
    );
  }

  const options = displayData.options;
  const selectedOption = options.find((o) => o.end === selectedEnd) ?? options[0] ?? null;
  const isSubmitting = isPending || didSucceed;

  const handleSubmit = async () => {
    if (isSubmittingRef.current || isSubmitting || selectedOption === null) {
      return;
    }

    isSubmittingRef.current = true;
    let succeeded = false;
    const snapshot = displayData;
    const chosenEnd = selectedOption.end;
    setFrozenData(snapshot);
    setIsPending(true);
    setSubmitError(null);

    try {
      const result = await extend({ rentalId, newEnd: chosenEnd });
      if (!isMountedRef.current) {
        return;
      }

      succeeded = true;
      setDidSucceed(true);
      toast.show({
        variant: 'success',
        label: `Produženo do ${formatBelgradeTime(result.reservedEnd)}`,
      });
      closeExtensionSheet();
    } catch (error) {
      if (!isMountedRef.current) {
        return;
      }

      setFrozenData(null);
      const message = isOfflineError(error)
        ? OFFLINE_ERROR_MESSAGE
        : (extractAppError(error)?.message ?? 'Produženje nije uspelo. Pokušaj ponovo.');
      setSubmitError({ forEnd: chosenEnd, message });
    } finally {
      if (!succeeded) {
        isSubmittingRef.current = false;
      }
      if (isMountedRef.current) {
        setIsPending(false);
      }
    }
  };

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="gap-4 px-5 pt-6"
      contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 16 }}
      contentInsetAdjustmentBehavior="automatic">
      <View className="gap-1">
        <Typography type="h3" accessibilityRole="header" nativeID={headingId}>
          Produženje
        </Typography>
        <Typography type="body-sm" color="muted" className="tabular-nums">
          {`Sada vraćaš do ${formatBelgradeTime(displayData.reservedEnd)} · ${formatDinars(displayData.pricePerHour)}/h`}
        </Typography>
      </View>

      {displayData.blocked !== null || selectedOption === null ? (
        <>
          <Alert status="warning">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>
                {displayData.blocked?.message ?? 'Produženje trenutno nije moguće.'}
              </Alert.Title>
            </Alert.Content>
          </Alert>
          <Button variant="ghost" onPress={closeExtensionSheet}>
            <Button.Label>Zatvori</Button.Label>
          </Button>
        </>
      ) : (
        <>
          {displayData.notice !== null ? (
            <Alert status="warning">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Title>{displayData.notice}</Alert.Title>
              </Alert.Content>
            </Alert>
          ) : null}

          <RadioButtonGroup
            variant="secondary"
            value={String(selectedOption.end)}
            isDisabled={isSubmitting}
            aria-labelledby={headingId}
            aria-describedby={submitError !== null ? errorId : undefined}
            onValueChange={(nextValue: string) => {
              const parsed = Number(nextValue);
              if (Number.isFinite(parsed)) {
                setSelectedEnd(parsed);
                setSubmitError(null);
              }
            }}>
            {options.map((option) => {
              const endTime = formatBelgradeTime(option.end);
              const descriptionText = `+${option.addedHours} h · +${formatDinars(option.addedEstimate)} procena`;
              return (
                <RadioButtonGroup.Item
                  key={option.end}
                  value={String(option.end)}
                  accessibilityLabel={`${endTime}, ${descriptionText}`}>
                  <RadioButtonGroup.ItemContent className="min-w-0 gap-0.5">
                    <Label className="tabular-nums">{endTime}</Label>
                    <Description className="tabular-nums">{descriptionText}</Description>
                  </RadioButtonGroup.ItemContent>
                  <Radio />
                </RadioButtonGroup.Item>
              );
            })}
          </RadioButtonGroup>

          {submitError !== null ? (
            <Alert status="danger" id={errorId}>
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Title>{submitError.message}</Alert.Title>
              </Alert.Content>
            </Alert>
          ) : null}

          <View className="gap-2.5">
            <Button
              variant="primary"
              isDisabled={isSubmitting}
              accessibilityState={{ busy: isPending, disabled: isSubmitting }}
              onPress={() => void handleSubmit()}>
              {isPending ? <Spinner size="sm" color={accentForeground} /> : null}
              <Button.Label>{`Produži do ${formatBelgradeTime(selectedOption.end)}`}</Button.Label>
            </Button>
            <Button variant="ghost" isDisabled={isSubmitting} onPress={closeExtensionSheet}>
              <Button.Label>Odustani</Button.Label>
            </Button>
          </View>
        </>
      )}
    </ScrollView>
  );
}
