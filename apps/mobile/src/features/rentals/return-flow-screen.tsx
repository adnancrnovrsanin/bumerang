import { api } from '@bumerang/backend/convex/_generated/api';
import { extractAppError, OFFLINE_ERROR_MESSAGE } from '@bumerang/backend/convex/lib/errors';
import { formatDinars, formatDuration } from '@bumerang/backend/convex/lib/pricing';
import {
  CLIENT_MESSAGES,
  placeClosedMessage,
  RETURN_PHOTO_LIMIT,
} from '@bumerang/backend/convex/lib/rentalLifecycle';
import { formatBelgradeTimeRange, isWorkingHours } from '@bumerang/backend/convex/lib/time';
import { useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { Image } from 'expo-image';
import { router, Stack, useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import {
  Alert,
  Button,
  Card,
  Chip,
  ListGroup,
  PressableFeedback,
  Separator,
  SkeletonGroup,
  Spinner,
  Typography,
  useThemeColor,
} from 'heroui-native';
import { EmptyState, NumberValue } from 'heroui-native-pro';
import { useCallback, useEffect, useId, useRef, useState, type JSX } from 'react';
import { AccessibilityInfo, Linking, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ReservationStatusChip } from '@/components/kinds/reservation-kinds';
import { CameraPermissionView } from '@/features/rentals/camera-permission-view';
import { QrScanner } from '@/features/rentals/qr-scanner';
import { useCameraAccess } from '@/features/rentals/use-camera-access';
import { usePhotoCapture, type CapturedPhoto } from '@/features/rentals/use-photo-capture';
import { PhotoUploadError, usePhotoUpload } from '@/features/rentals/use-photo-upload';
import { useServerClock } from '@/features/rentals/use-server-clock';
import { isOfflineError, useGuardedMutation } from '@/lib/connection-gate';

type CompleteReturnOk = Extract<
  FunctionReturnType<typeof api.rentals.completeReturn>,
  { status: 'ok' }
>;

type Step2Error =
  | { kind: 'denied' }
  | { kind: 'message'; title: string; description?: string };

type SubmitPhase = 'idle' | 'verifying' | 'uploading' | 'completing';

function ReturnLoadingView({ bottomInset }: { bottomInset: number }): JSX.Element {
  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="gap-4 px-4 pt-4"
      contentContainerStyle={{ paddingBottom: Math.max(bottomInset, 16) + 16 }}
      contentInsetAdjustmentBehavior="automatic">
      <Stack.Screen options={{ title: 'Vraćanje', gestureEnabled: true, headerBackVisible: true }} />
      <View
        accessible
        accessibilityState={{ busy: true }}
        accessibilityLabel="Učitavanje vraćanja">
        <SkeletonGroup isLoading isSkeletonOnly className="gap-4">
          <SkeletonGroup.Item className="h-4 w-24 rounded-md" />
          <View className="gap-2">
            <SkeletonGroup.Item className="h-7 w-56 rounded-md" />
            <SkeletonGroup.Item className="h-4 w-64 rounded-md" />
          </View>
          <SkeletonGroup.Item className="aspect-square w-full rounded-3xl" />
        </SkeletonGroup>
      </View>
    </ScrollView>
  );
}

function ReturnStep3Summary({
  result,
  bottomInset,
}: {
  result: CompleteReturnOk;
  bottomInset: number;
}): JSX.Element {
  const isPaid = result.paymentStatus === 'paid';
  const timeValue = `${formatBelgradeTimeRange(result.actualStart, result.actualEnd)} · ${formatDuration(result.minutes)}`;
  const photoCountText = String(result.photoCount);

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="gap-4 px-4 pt-4"
      contentContainerStyle={{ paddingBottom: Math.max(bottomInset, 16) + 16 }}
      contentInsetAdjustmentBehavior="automatic">
      <Stack.Screen
        options={{
          title: 'Vraćanje',
          gestureEnabled: false,
          headerBackVisible: false,
        }}
      />
      <Typography type="body-sm" color="muted">
        Korak 3 od 3
      </Typography>

      <View className="items-center gap-2 pt-2">
        <View className="flex-row flex-wrap items-center justify-center gap-2">
          <ReservationStatusChip state="completed" />
          <Chip
            variant="soft"
            size="sm"
            color={isPaid ? 'success' : 'warning'}
            animation="disable-all">
            <Chip.Label>{isPaid ? 'Plaćeno' : 'Neplaćeno'}</Chip.Label>
          </Chip>
        </View>

        <Typography type="body-sm" color="muted" className="mt-1">
          Ukupno za plaćanje
        </Typography>

        <NumberValue
          value={result.amount}
          locale="sr-Latn-RS"
          maximumFractionDigits={0}
          classNames={{ value: 'text-4xl font-semibold tabular-nums text-foreground' }}>
          <NumberValue.Value />
          <NumberValue.Suffix className="text-lg font-medium text-muted"> din</NumberValue.Suffix>
        </NumberValue>

        <Typography type="body-sm" color="muted" className="tabular-nums">
          {`${formatDinars(result.pricePerHour)}/h × ${result.minutes} min ÷ 60`}
        </Typography>
      </View>

      <ListGroup>
        <ListGroup.Item accessible accessibilityLabel={`Oprema: ${result.equipmentName}`}>
          <ListGroup.ItemContent className="flex-none shrink-0">
            <ListGroup.ItemTitle>Oprema</ListGroup.ItemTitle>
          </ListGroup.ItemContent>
          <ListGroup.ItemSuffix className="min-w-0 flex-1 items-end">
            <Typography type="body-sm" weight="medium" numberOfLines={1}>
              {result.equipmentName}
            </Typography>
          </ListGroup.ItemSuffix>
        </ListGroup.Item>
        <Separator className="mx-4" />
        <ListGroup.Item accessible accessibilityLabel={`Vreme: ${timeValue}`}>
          <ListGroup.ItemContent className="flex-none shrink-0">
            <ListGroup.ItemTitle>Vreme</ListGroup.ItemTitle>
          </ListGroup.ItemContent>
          <ListGroup.ItemSuffix className="min-w-0 flex-1 items-end">
            <Typography type="body-sm" weight="medium" align="end" className="tabular-nums">
              {timeValue}
            </Typography>
          </ListGroup.ItemSuffix>
        </ListGroup.Item>
        <Separator className="mx-4" />
        <ListGroup.Item accessible accessibilityLabel={`Sačuvane fotografije: ${photoCountText}`}>
          <ListGroup.ItemContent>
            <ListGroup.ItemTitle>Sačuvane fotografije</ListGroup.ItemTitle>
          </ListGroup.ItemContent>
          <ListGroup.ItemSuffix>
            <Typography type="body-sm" weight="medium" className="tabular-nums">
              {photoCountText}
            </Typography>
          </ListGroup.ItemSuffix>
        </ListGroup.Item>
      </ListGroup>

      {result.releasedRestOfTerm ? (
        <Typography type="body-sm" color="muted" align="center">
          Ostatak termina je oslobođen.
        </Typography>
      ) : null}

      {!isPaid ? (
        <Typography type="body-sm" color="muted" align="center">
          Platiti možeš kasnije iz istorije.
        </Typography>
      ) : null}

      <Button variant="primary" onPress={() => router.dismissTo('/aktivno')}>
        <Button.Label>Gotovo</Button.Label>
      </Button>
    </ScrollView>
  );
}

/**
 * Three-step equipment return flow (`/aktivno/[id]/vracanje`):
 * 1) verify return place QR code within working hours,
 * 2) capture 1–3 camera photos and confirm return,
 * 3) display the finalized billing summary.
 */
export function ReturnFlowScreen({ rentalId }: { rentalId: string }): JSX.Element {
  const insets = useSafeAreaInsets();
  const [defaultForeground, accentForeground, mutedColor] = useThemeColor([
    'default-foreground',
    'accent-foreground',
    'muted',
  ]);

  const rental = useQuery(api.rentals.getActive, { rentalId });
  const verifyReturnPlace = useGuardedMutation(api.rentals.verifyReturnPlace);
  const completeReturn = useGuardedMutation(api.rentals.completeReturn);
  const uploadPhotos = usePhotoUpload();
  const { takePhoto } = usePhotoCapture();
  const access = useCameraAccess();
  const serverNow = useServerClock();

  const [isFocused, setIsFocused] = useState(false);
  const [verifiedQr, setVerifiedQr] = useState<string | null>(null);
  const [isVerifyingQr, setIsVerifyingQr] = useState(false);
  const [qrError, setQrError] = useState<string | null>(null);
  const [photos, setPhotos] = useState<CapturedPhoto[]>([]);
  const [isCapturing, setIsCapturing] = useState(false);
  const [step2Error, setStep2Error] = useState<Step2Error | null>(null);
  const [submitPhase, setSubmitPhase] = useState<SubmitPhase>('idle');
  const [uploadDone, setUploadDone] = useState(0);
  const [result, setResult] = useState<CompleteReturnOk | null>(null);

  const isMountedRef = useRef(true);
  const isCapturingRef = useRef(false);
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

  const step: 1 | 2 | 3 = result !== null ? 3 : verifiedQr !== null ? 2 : 1;
  const isSubmitting = submitPhase !== 'idle';

  const prevStepRef = useRef<1 | 2 | 3>(step);
  useEffect(() => {
    if (prevStepRef.current !== step) {
      prevStepRef.current = step;
      AccessibilityInfo.announceForAccessibility(`Korak ${step} od 3`);
    }
  }, [step]);

  const errorAlertId = useId();

  const handleScannedPlace = useCallback(
    async (payload: string) => {
      if (isVerifyingQr) {
        return;
      }
      setIsVerifyingQr(true);
      setQrError(null);

      try {
        await verifyReturnPlace({ rentalId, qrPayload: payload });
        if (!isMountedRef.current) {
          return;
        }
        setVerifiedQr(payload);
      } catch (error) {
        if (!isMountedRef.current) {
          return;
        }
        const message = isOfflineError(error)
          ? OFFLINE_ERROR_MESSAGE
          : (extractAppError(error)?.message ?? 'Provera koda nije uspela.');
        setQrError(message);
      } finally {
        if (isMountedRef.current) {
          setIsVerifyingQr(false);
        }
      }
    },
    [isVerifyingQr, rentalId, verifyReturnPlace],
  );

  const handleTakePhoto = useCallback(async () => {
    if (
      isSubmittingRef.current ||
      isCapturingRef.current ||
      isSubmitting ||
      isCapturing ||
      photos.length >= RETURN_PHOTO_LIMIT
    ) {
      return;
    }

    isCapturingRef.current = true;
    setIsCapturing(true);
    setStep2Error(null);

    try {
      const captured = await takePhoto();
      if (!isMountedRef.current) {
        return;
      }

      if (captured.status === 'ok') {
        setPhotos((prev) =>
          prev.length < RETURN_PHOTO_LIMIT ? [...prev, captured.photo] : prev,
        );
      } else if (captured.status === 'denied') {
        setStep2Error({ kind: 'denied' });
      } else if (captured.status === 'invalid') {
        setStep2Error({ kind: 'message', title: captured.message });
      }
    } catch {
      if (isMountedRef.current) {
        setStep2Error({ kind: 'message', title: 'Snimanje fotografije nije uspelo.' });
      }
    } finally {
      isCapturingRef.current = false;
      if (isMountedRef.current) {
        setIsCapturing(false);
      }
    }
  }, [isCapturing, isSubmitting, photos.length, takePhoto]);

  const handleRemovePhoto = useCallback(
    (index: number) => {
      if (isSubmittingRef.current || isCapturingRef.current || isSubmitting || isCapturing) {
        return;
      }
      setPhotos((prev) => prev.filter((_, idx) => idx !== index));
      setStep2Error(null);
    },
    [isCapturing, isSubmitting],
  );

  const handleConfirmReturn = useCallback(async () => {
    if (
      isSubmittingRef.current ||
      isCapturingRef.current ||
      isSubmitting ||
      isCapturing ||
      result !== null ||
      verifiedQr === null
    ) {
      return;
    }

    if (photos.length === 0) {
      setStep2Error({ kind: 'message', title: 'Fotografija je obavezna.' });
      return;
    }

    isSubmittingRef.current = true;
    let succeeded = false;
    setStep2Error(null);
    setUploadDone(0);
    setSubmitPhase('verifying');

    try {
      await verifyReturnPlace({ rentalId, qrPayload: verifiedQr });
      if (!isMountedRef.current) {
        return;
      }

      setSubmitPhase('uploading');
      const photoIds = await uploadPhotos(photos, (done) => {
        if (isMountedRef.current) {
          setUploadDone(done);
        }
      });
      if (!isMountedRef.current) {
        return;
      }

      setSubmitPhase('completing');
      const completion = await completeReturn({
        rentalId,
        qrPayload: verifiedQr,
        photoIds,
      });
      if (!isMountedRef.current) {
        return;
      }

      if (completion.status === 'invalid_upload') {
        setStep2Error({
          kind: 'message',
          title: CLIENT_MESSAGES.returnNotRecorded,
          description: completion.message,
        });
        return;
      }

      succeeded = true;
      setResult(completion);
    } catch (error) {
      if (!isMountedRef.current) {
        return;
      }

      if (isOfflineError(error) || error instanceof PhotoUploadError) {
        setStep2Error({ kind: 'message', title: CLIENT_MESSAGES.returnNotRecorded });
        return;
      }

      const appError = extractAppError(error);
      if (appError !== null) {
        setStep2Error({
          kind: 'message',
          title: CLIENT_MESSAGES.returnNotRecorded,
          description: appError.message,
        });
        return;
      }

      setStep2Error({ kind: 'message', title: CLIENT_MESSAGES.returnNotRecorded });
    } finally {
      if (!succeeded) {
        isSubmittingRef.current = false;
      }
      if (isMountedRef.current) {
        setSubmitPhase('idle');
      }
    }
  }, [
    completeReturn,
    isCapturing,
    isSubmitting,
    photos,
    rentalId,
    result,
    uploadPhotos,
    verifiedQr,
    verifyReturnPlace,
  ]);

  // Step 3 must precede rental loading/null checks because completing return sets getActive to null.
  if (result !== null) {
    return <ReturnStep3Summary result={result} bottomInset={insets.bottom} />;
  }

  if (rental === undefined) {
    return <ReturnLoadingView bottomInset={insets.bottom} />;
  }

  if (rental === null) {
    return (
      <View className="flex-1 items-center justify-center bg-background px-6">
        <Stack.Screen
          options={{
            title: 'Vraćanje',
            gestureEnabled: !isSubmitting,
            headerBackVisible: !isSubmitting,
          }}
        />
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
            <Button variant="outline" onPress={() => router.dismissTo('/aktivno')}>
              <Button.Label>Aktivno</Button.Label>
            </Button>
          </EmptyState.Content>
        </EmptyState>
      </View>
    );
  }

  const workingHoursOpen = isWorkingHours(serverNow);
  const isScannerActive =
    step === 1 &&
    isFocused &&
    workingHoursOpen &&
    access.status === 'granted' &&
    !isVerifyingQr &&
    qrError === null;

  const confirmLabel =
    submitPhase === 'uploading'
      ? `Šaljem fotografije ${uploadDone}/${photos.length}…`
      : 'Potvrdi vraćanje';

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="gap-4 px-4 pt-4"
      contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 16 }}
      contentInsetAdjustmentBehavior="automatic">
      <Stack.Screen
        options={{
          title: 'Vraćanje',
          gestureEnabled: !isSubmitting,
          headerBackVisible: !isSubmitting,
        }}
      />

      <Typography type="body-sm" color="muted">
        {`Korak ${step} od 3`}
      </Typography>

      {step === 1 ? (
        <View className="gap-4">
          <View className="gap-1">
            <Typography type="h3" accessibilityRole="header">
              Skeniraj QR kod mesta
            </Typography>
            <Typography type="body-sm" color="muted">
              {`QR kod je na mestu za preuzimanje i vraćanje (${rental.pickupPointName}).`}
            </Typography>
          </View>

          {!workingHoursOpen ? (
            <Alert status="warning">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Title>{placeClosedMessage(serverNow)}</Alert.Title>
                <Alert.Description>Obračun teče dalje.</Alert.Description>
              </Alert.Content>
            </Alert>
          ) : access.status === 'loading' ? (
            <View className="aspect-square w-full items-center justify-center rounded-3xl bg-surface-secondary">
              <Spinner />
            </View>
          ) : access.status === 'denied' ? (
            <CameraPermissionView message={CLIENT_MESSAGES.cameraForReturn} access={access} />
          ) : (
            <View className="gap-3">
              <QrScanner
                isActive={isScannerActive}
                onScanned={(payload) => void handleScannedPlace(payload)}
                className="aspect-square w-full overflow-hidden rounded-3xl">
                <View pointerEvents="none" className="flex-1 items-center justify-center p-6">
                  <View className="h-56 w-56 rounded-3xl border-2 border-white/90" />
                </View>
              </QrScanner>

              {isVerifyingQr ? (
                <View className="flex-row items-center justify-center gap-2">
                  <Spinner size="sm" />
                  <Typography type="body-sm" color="muted">
                    Proveravam kod mesta…
                  </Typography>
                </View>
              ) : null}

              {qrError !== null ? (
                <View className="gap-2">
                  <Alert status="danger">
                    <Alert.Indicator />
                    <Alert.Content>
                      <Alert.Title>{qrError}</Alert.Title>
                    </Alert.Content>
                  </Alert>
                  <Button variant="ghost" onPress={() => setQrError(null)}>
                    <Button.Label>Skeniraj ponovo</Button.Label>
                  </Button>
                </View>
              ) : null}
            </View>
          )}
        </View>
      ) : (
        <View className="gap-4">
          <View className="gap-1">
            <Typography type="h3" accessibilityRole="header">
              Fotografiši opremu
            </Typography>
            <Typography type="body-sm" color="muted" className="tabular-nums">
              {`${photos.length} od najviše ${RETURN_PHOTO_LIMIT}`}
            </Typography>
          </View>

          <View className="flex-row flex-wrap gap-3">
            {photos.map((photo, index) => (
              <Card
                key={photo.uri}
                className="aspect-[3/4] w-[30%] overflow-hidden rounded-3xl p-0">
                <Image
                  source={{ uri: photo.uri }}
                  contentFit="cover"
                  style={StyleSheet.absoluteFill}
                  accessible
                  accessibilityRole="image"
                  accessibilityLabel={`Fotografija opreme ${index + 1}`}
                />
                <Button
                  isIconOnly
                  size="sm"
                  variant="secondary"
                  isDisabled={isSubmitting || isCapturing}
                  accessibilityLabel={`Ukloni fotografiju ${index + 1}`}
                  className="absolute right-1.5 top-1.5"
                  onPress={() => handleRemovePhoto(index)}>
                  <SymbolView
                    name={{ ios: 'xmark', android: 'close', web: 'close' }}
                    size={14}
                    tintColor={defaultForeground}
                  />
                </Button>
              </Card>
            ))}

            {photos.length < RETURN_PHOTO_LIMIT ? (
              <PressableFeedback
                className="aspect-[3/4] w-[30%] overflow-visible rounded-3xl"
                isDisabled={isSubmitting || isCapturing}
                accessibilityRole="button"
                accessibilityLabel="Snimi fotografiju"
                onPress={() => void handleTakePhoto()}>
                <Card className="flex-1 items-center justify-center gap-2 rounded-3xl p-2">
                  <SymbolView
                    name={{ ios: 'camera', android: 'photo_camera', web: 'photo_camera' }}
                    size={24}
                    tintColor={mutedColor}
                  />
                  <Typography type="body-sm" weight="medium">
                    Snimi
                  </Typography>
                </Card>
              </PressableFeedback>
            ) : null}
          </View>

          <Typography type="body-xs" color="muted">
            Fotografije se snimaju kamerom; galerija nije dostupna.
          </Typography>

          {step2Error?.kind === 'denied' ? (
            <View className="gap-2">
              <Alert status="danger" id={errorAlertId} nativeID={errorAlertId}>
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Title>{CLIENT_MESSAGES.cameraForReturn}</Alert.Title>
                </Alert.Content>
              </Alert>
              <Button
                variant="outline"
                onPress={() => void Linking.openSettings().catch(() => {})}>
                <Button.Label>Otvori podešavanja</Button.Label>
              </Button>
            </View>
          ) : step2Error?.kind === 'message' ? (
            <Alert status="danger" id={errorAlertId} nativeID={errorAlertId}>
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Title>{step2Error.title}</Alert.Title>
                {step2Error.description ? (
                  <Alert.Description>{step2Error.description}</Alert.Description>
                ) : null}
              </Alert.Content>
            </Alert>
          ) : null}

          <Button
            variant="primary"
            isDisabled={isSubmitting || isCapturing}
            aria-describedby={step2Error !== null ? errorAlertId : undefined}
            accessibilityState={{ busy: isSubmitting, disabled: isSubmitting || isCapturing }}
            onPress={() => void handleConfirmReturn()}>
            {isSubmitting ? <Spinner size="sm" color={accentForeground} /> : null}
            <Button.Label>{confirmLabel}</Button.Label>
          </Button>
        </View>
      )}
    </ScrollView>
  );
}
