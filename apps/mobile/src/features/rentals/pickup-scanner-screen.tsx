import { api } from '@bumerang/backend/convex/_generated/api';
import { extractAppError, OFFLINE_ERROR_MESSAGE } from '@bumerang/backend/convex/lib/errors';
import {
  CLIENT_MESSAGES,
  PREDECESSOR_LATE_DESCRIPTION,
} from '@bumerang/backend/convex/lib/rentalLifecycle';
import { useQuery } from 'convex/react';
import { router, useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import {
  Alert,
  Button,
  CloseButton,
  Spinner,
  Surface,
  Typography,
  useThemeColor,
  useToast,
} from 'heroui-native';
import { EmptyState } from 'heroui-native-pro';
import { useCallback, useEffect, useRef, useState, type JSX } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CameraPermissionView } from '@/features/rentals/camera-permission-view';
import { QrScanner } from '@/features/rentals/qr-scanner';
import { useCameraAccess } from '@/features/rentals/use-camera-access';
import { CancelReservationDialog } from '@/features/reservations/cancel-reservation-dialog';
import { useBelgradeClock } from '@/lib/belgrade-clock';
import { isOfflineError, useGuardedMutation } from '@/lib/connection-gate';

type PickupErrorState =
  | { kind: 'offline' }
  | { kind: 'predecessor_late'; message: string }
  | { kind: 'other'; message: string };

function closePickupScanner(): void {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace('/rezervacije');
  }
}

/**
 * Full-screen QR pickup scanner modal for an upcoming reservation.
 * States: scanning, recognized (idle/pending), offline, predecessor_late, error, and success.
 */
export function PickupScannerScreen({ rentalId }: { rentalId: string }): JSX.Element {
  const { todayStartMs, currentHourStartMs } = useBelgradeClock();
  const insets = useSafeAreaInsets();
  const { toast } = useToast();
  const accentForeground = useThemeColor('accent-foreground');
  const defaultForeground = useThemeColor('default-foreground');
  const access = useCameraAccess();
  const pickup = useGuardedMutation(api.rentals.pickup);

  const detail = useQuery(api.reservations.getDetail, {
    rentalId,
    todayStartMs,
    currentHourStartMs,
  });

  const [isFocused, setIsFocused] = useState(false);
  const [scanned, setScanned] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [didSucceed, setDidSucceed] = useState(false);
  const [errorState, setErrorState] = useState<PickupErrorState | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);

  const isMountedRef = useRef(true);
  const isSubmittingRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      return () => {
        setIsFocused(false);
      };
    }, []),
  );

  const isBusy = isPending || didSucceed;
  const isActive = isFocused && scanned === null && !didSucceed;

  const handleScanned = useCallback((payload: string) => {
    setScanned(payload);
    setErrorState(null);
  }, []);

  const handleRescan = useCallback(() => {
    if (isSubmittingRef.current || isBusy) {
      return;
    }
    setScanned(null);
    setErrorState(null);
  }, [isBusy]);

  const handleConfirm = async () => {
    if (isSubmittingRef.current || isBusy || scanned === null) {
      return;
    }

    isSubmittingRef.current = true;
    let succeeded = false;
    setIsPending(true);
    setErrorState(null);

    try {
      await pickup({ rentalId, qrPayload: scanned });
      if (!isMountedRef.current) {
        return;
      }
      succeeded = true;
      setDidSucceed(true);
      toast.show({
        variant: 'success',
        label: 'Iznajmljivanje je počelo',
      });
      router.dismissTo('/aktivno');
    } catch (error) {
      if (!isMountedRef.current) {
        return;
      }
      if (isOfflineError(error)) {
        setErrorState({ kind: 'offline' });
        return;
      }

      const appError = extractAppError(error);
      if (appError?.reason === 'predecessor_late') {
        setErrorState({
          kind: 'predecessor_late',
          message: appError.message,
        });
        return;
      }

      setErrorState({
        kind: 'other',
        message: appError?.message ?? 'Preuzimanje nije uspelo. Pokušaj ponovo.',
      });
    } finally {
      if (!succeeded) {
        isSubmittingRef.current = false;
      }
      if (isMountedRef.current) {
        setIsPending(false);
      }
    }
  };

  const handleSwapNavigation = () => {
    if (isSubmittingRef.current || isBusy) {
      return;
    }
    isSubmittingRef.current = true;
    setDidSucceed(true);
    router.replace({
      pathname: '/rezervacije/[id]/zamena',
      params: { id: rentalId },
    });
  };

  const handleOpenCancel = () => {
    if (isSubmittingRef.current || isBusy) {
      return;
    }
    setCancelOpen(true);
  };

  const handleCancelled = () => {
    if (isSubmittingRef.current) {
      return;
    }
    isSubmittingRef.current = true;
    setDidSucceed(true);
    router.dismissTo('/rezervacije');
  };

  if (detail !== undefined && detail.status !== 'ok' && !didSucceed) {
    return (
      <View className="flex-1 items-center justify-center bg-background px-6">
        <EmptyState className="w-full max-w-md">
          <EmptyState.Header>
            <EmptyState.Media variant="icon">
              <SymbolView
                name={{ ios: 'calendar.badge.exclamationmark', android: 'event_busy', web: 'event_busy' }}
                size={22}
                tintColor={defaultForeground}
              />
            </EmptyState.Media>
            <EmptyState.Title>Ova rezervacija više nije za preuzimanje.</EmptyState.Title>
          </EmptyState.Header>
          <EmptyState.Content>
            <Button variant="outline" onPress={closePickupScanner}>
              <Button.Label>Zatvori</Button.Label>
            </Button>
          </EmptyState.Content>
        </EmptyState>
      </View>
    );
  }

  if (detail === undefined || access.status === 'loading') {
    return (
      <View className="flex-1 items-center justify-center bg-black">
        <Spinner color="#ffffff" />
      </View>
    );
  }

  if (access.status === 'denied') {
    return (
      <CameraPermissionView
        message={CLIENT_MESSAGES.cameraForScan}
        access={access}
        onClose={closePickupScanner}
      />
    );
  }

  const equipmentName = detail.status === 'ok' ? detail.reservation.equipmentName : '';
  const cancelTarget =
    detail.status === 'ok' && cancelOpen
      ? {
          rentalId: detail.reservation.rentalId,
          equipmentName: detail.reservation.equipmentName,
          reservedStart: detail.reservation.reservedStart,
          reservedEnd: detail.reservation.reservedEnd,
        }
      : null;

  return (
    <View className="flex-1 bg-black">
      <QrScanner isActive={isActive} onScanned={handleScanned} className="flex-1">
        <View
          pointerEvents="box-none"
          className="absolute left-4 z-10"
          style={{ top: Math.max(insets.top, 16) + 8 }}>
          <CloseButton
            aria-label="Zatvori skener"
            accessibilityLabel="Zatvori skener"
            isDisabled={isBusy}
            className="border border-white/20 bg-black/60"
            iconProps={{ color: '#ffffff' }}
            onPress={() => {
              if (!isSubmittingRef.current && !isBusy) {
                closePickupScanner();
              }
            }}
          />
        </View>

        <View pointerEvents="none" className="flex-1 items-center justify-center px-6">
          <View className="h-64 w-64 rounded-3xl border-2 border-white/90" />
          <Typography type="body" align="center" className="mt-5 text-white">
            Skeniraj QR nalepnicu sa uređaja
          </Typography>
          {equipmentName ? (
            <Typography
              type="body"
              weight="semibold"
              align="center"
              numberOfLines={2}
              className="mt-1 text-white">
              {equipmentName}
            </Typography>
          ) : null}
        </View>

        {scanned !== null ? (
          <View
            pointerEvents="box-none"
            className="absolute inset-x-4 z-20"
            style={{ bottom: insets.bottom + 16 }}>
            <Surface className="gap-3 rounded-3xl p-4">
              <Typography type="body" weight="semibold">
                Kod prepoznat
              </Typography>

              {errorState?.kind === 'offline' ? (
                <Alert status="danger" className="items-center">
                  <Alert.Indicator className="pt-0" />
                  <Alert.Content>
                    <Alert.Title>{OFFLINE_ERROR_MESSAGE}</Alert.Title>
                  </Alert.Content>
                </Alert>
              ) : null}

              {errorState?.kind === 'predecessor_late' ? (
                <>
                  <Alert status="warning">
                    <Alert.Indicator />
                    <Alert.Content>
                      <Alert.Title>{errorState.message}</Alert.Title>
                      <Alert.Description>{PREDECESSOR_LATE_DESCRIPTION}</Alert.Description>
                    </Alert.Content>
                  </Alert>
                  <Button
                    size="lg"
                    variant="primary"
                    isDisabled={isBusy}
                    onPress={handleSwapNavigation}>
                    <Button.Label>Zameni primerak</Button.Label>
                  </Button>
                  <Button
                    size="lg"
                    variant="danger-soft"
                    isDisabled={isBusy}
                    onPress={handleOpenCancel}>
                    <Button.Label>Otkaži rezervaciju</Button.Label>
                  </Button>
                </>
              ) : errorState?.kind === 'other' ? (
                <>
                  <Alert status="danger" className="items-center">
                    <Alert.Indicator className="pt-0" />
                    <Alert.Content>
                      <Alert.Title>{errorState.message}</Alert.Title>
                    </Alert.Content>
                  </Alert>
                  <Button size="lg" variant="ghost" isDisabled={isBusy} onPress={handleRescan}>
                    <Button.Label>Skeniraj ponovo</Button.Label>
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    size="lg"
                    variant="primary"
                    isDisabled={isBusy}
                    accessibilityState={{ busy: isPending, disabled: isBusy }}
                    onPress={() => void handleConfirm()}>
                    {isPending ? <Spinner size="sm" color={accentForeground} /> : null}
                    <Button.Label>Potvrdi preuzimanje</Button.Label>
                  </Button>
                  <Button size="lg" variant="ghost" isDisabled={isBusy} onPress={handleRescan}>
                    <Button.Label>Skeniraj ponovo</Button.Label>
                  </Button>
                </>
              )}
            </Surface>
          </View>
        ) : null}
      </QrScanner>

      <CancelReservationDialog
        target={cancelTarget}
        onClose={() => setCancelOpen(false)}
        onCancelled={handleCancelled}
      />
    </View>
  );
}
