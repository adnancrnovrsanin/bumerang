import { api } from '@bumerang/backend/convex/_generated/api';
import { extractAppError, OFFLINE_ERROR_MESSAGE } from '@bumerang/backend/convex/lib/errors';
import { CLIENT_MESSAGES } from '@bumerang/backend/convex/lib/rentalLifecycle';
import { PROBLEM_DESCRIPTION_MAX } from '@bumerang/backend/convex/lib/validation';
import { zodResolver } from '@hookform/resolvers/zod';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import {
  Alert,
  Button,
  Card,
  Description,
  FieldError,
  Label,
  TextArea,
  TextField,
  Typography,
  useThemeColor,
  useToast,
} from 'heroui-native';
import { useEffect, useId, useRef, useState, type JSX } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Linking, StyleSheet, View } from 'react-native';

import { FormScreen } from '@/components/form/form-screen';
import { SubmitButton } from '@/components/form/submit-button';
import {
  problemReportSchema,
  type ProblemReportValues,
} from '@/features/rentals/problem-report-schema';
import {
  usePhotoCapture,
  type PhotoCaptureResult,
} from '@/features/rentals/use-photo-capture';
import { PhotoUploadError, usePhotoUpload } from '@/features/rentals/use-photo-upload';
import { isOfflineError, useGuardedMutation } from '@/lib/connection-gate';

type WebAriaInputProps = {
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
};

/**
 * M14/M16 problem report screen filed from an active rental, open reservation pickup window,
 * or finished rental in history. Collects a validated problem description (10–300 chars) and
 * one photo, uploads it, and submits `rentals.reportProblem` without changing equipment status.
 */
export function ProblemReportScreen({
  rentalId,
  cameraOnly = false,
  contextNotice,
  fallbackHref = '/aktivno',
}: {
  rentalId: string;
  cameraOnly?: boolean;
  contextNotice?: string;
  fallbackHref?: '/aktivno' | '/rezervacije';
}): JSX.Element {
  const reportProblem = useGuardedMutation(api.rentals.reportProblem);
  const uploadPhotos = usePhotoUpload();
  const { takePhoto, pickFromLibrary } = usePhotoCapture();
  const { toast } = useToast();
  const defaultForeground = useThemeColor('default-foreground');

  const [cameraDenied, setCameraDenied] = useState(false);
  const [isPickingPhoto, setIsPickingPhoto] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [didSucceed, setDidSucceed] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const isMountedRef = useRef(true);
  const isPickingRef = useRef(false);
  const isSubmittingRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const fieldId = useId();
  const descLabelId = `${fieldId}-desc-label`;
  const descHelpId = `${fieldId}-desc-help`;
  const descErrorId = `${fieldId}-desc-error`;
  const photoLabelId = `${fieldId}-photo-label`;
  const photoHelpId = `${fieldId}-photo-help`;
  const photoErrorId = `${fieldId}-photo-error`;
  const formAlertId = `${fieldId}-form-alert`;

  const {
    control,
    handleSubmit,
    setError,
    clearErrors,
    formState: { isSubmitting },
  } = useForm<ProblemReportValues>({
    resolver: zodResolver(problemReportSchema),
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: {
      description: '',
      photo: null,
    },
  });

  const isBusy = isPending || isSubmitting || didSucceed;

  const handlePhotoAction = async (
    action: () => Promise<PhotoCaptureResult>,
    fallbackErrorMessage: string,
    onSelect: (photo: NonNullable<ProblemReportValues['photo']>) => void,
  ): Promise<void> => {
    if (isPickingRef.current || isSubmittingRef.current || isBusy) {
      return;
    }

    isPickingRef.current = true;
    setIsPickingPhoto(true);
    setFormError(null);

    try {
      const captured = await action();
      if (!isMountedRef.current) {
        return;
      }

      if (captured.status === 'ok') {
        setCameraDenied(false);
        clearErrors('photo');
        onSelect(captured.photo);
      } else if (captured.status === 'denied') {
        setCameraDenied(true);
        setError('photo', { message: CLIENT_MESSAGES.cameraForPhoto });
      } else if (captured.status === 'invalid') {
        setCameraDenied(false);
        setError('photo', { message: captured.message });
      }
    } catch {
      if (isMountedRef.current) {
        setCameraDenied(false);
        setError('photo', { message: fallbackErrorMessage });
      }
    } finally {
      isPickingRef.current = false;
      if (isMountedRef.current) {
        setIsPickingPhoto(false);
      }
    }
  };

  const runSubmit = async (): Promise<void> => {
    if (isSubmittingRef.current || isPickingRef.current || didSucceed) {
      return;
    }

    isSubmittingRef.current = true;
    setCameraDenied(false);
    setFormError(null);
    let succeeded = false;

    try {
      await handleSubmit(async (submittedValues) => {
        if (submittedValues.photo === null) {
          return;
        }

        setIsPending(true);
        try {
          const [photoId] = await uploadPhotos([submittedValues.photo]);
          if (!isMountedRef.current) {
            return;
          }
          if (!photoId) {
            throw new PhotoUploadError();
          }

          const result = await reportProblem({
            rentalId,
            description: submittedValues.description.trim(),
            photoId,
          });
          if (!isMountedRef.current) {
            return;
          }

          if (result.status === 'invalid_upload') {
            setCameraDenied(false);
            setError('photo', { message: result.message });
            return;
          }

          succeeded = true;
          setDidSucceed(true);
          toast.show({
            variant: 'success',
            label: 'Prijava je poslata.',
          });
          if (router.canGoBack()) {
            router.back();
          } else {
            router.replace(fallbackHref);
          }
        } catch (error) {
          if (!isMountedRef.current) {
            return;
          }

          if (isOfflineError(error) || error instanceof PhotoUploadError) {
            setFormError(OFFLINE_ERROR_MESSAGE);
            return;
          }

          const appError = extractAppError(error);
          if (appError !== null) {
            if (appError.code === 'CONFLICT' && appError.field === 'description') {
              setError('description', { message: appError.message }, { shouldFocus: true });
              return;
            }
            if (appError.code === 'CONFLICT' || appError.code === 'NOT_FOUND') {
              setFormError(appError.message);
              return;
            }
            setFormError(appError.message);
            return;
          }

          setFormError(OFFLINE_ERROR_MESSAGE);
        } finally {
          if (isMountedRef.current) {
            setIsPending(false);
          }
        }
      })();
    } finally {
      if (!succeeded) {
        isSubmittingRef.current = false;
      }
    }
  };

  const submitForm = () => {
    void runSubmit();
  };

  return (
    <FormScreen>
      {contextNotice ? (
        <Alert status="default">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{contextNotice}</Alert.Title>
          </Alert.Content>
        </Alert>
      ) : null}
      <Controller
        control={control}
        name="description"
        render={({ field, fieldState }) => {
          const charCount = [...field.value.trim()].length;
          const counterText = `${charCount} / ${PROBLEM_DESCRIPTION_MAX}`;
          const describedByIds = [descHelpId];
          if (fieldState.invalid) {
            describedByIds.push(descErrorId);
          }
          const webAriaProps: WebAriaInputProps = {
            'aria-describedby': describedByIds.join(' '),
            'aria-invalid': fieldState.invalid,
          };
          const hintText = [fieldState.error?.message, counterText].filter(Boolean).join(' ');

          return (
            <TextField isRequired isInvalid={fieldState.invalid}>
              <Label nativeID={descLabelId}>Opis problema</Label>
              <TextArea
                {...webAriaProps}
                ref={field.ref}
                value={field.value}
                onChangeText={(text) => {
                  field.onChange(text);
                  setFormError(null);
                }}
                onBlur={field.onBlur}
                autoComplete="off"
                aria-labelledby={descLabelId}
                accessibilityHint={hintText}
              />
              <Description nativeID={descHelpId} className="tabular-nums">
                {counterText}
              </Description>
              <FieldError nativeID={descErrorId}>{fieldState.error?.message}</FieldError>
            </TextField>
          );
        }}
      />

      <Controller
        control={control}
        name="photo"
        render={({ field, fieldState }) => {
          const errorMessage = fieldState.error?.message;
          const isPhotoInvalid = Boolean(errorMessage);
          const photoDescribedBy = isPhotoInvalid
            ? `${photoHelpId} ${photoErrorId}`
            : photoHelpId;

          return (
            <View className="gap-2">
              <Label nativeID={photoLabelId} isRequired isInvalid={isPhotoInvalid}>
                Fotografija
              </Label>

              <View className="gap-2.5">
                <Button
                  ref={field.ref}
                  variant="outline"
                  isDisabled={isBusy || isPickingPhoto}
                  aria-labelledby={photoLabelId}
                  aria-describedby={photoDescribedBy}
                  onPress={() =>
                    void handlePhotoAction(
                      takePhoto,
                      'Snimanje fotografije nije uspelo.',
                      (photo) => {
                        field.onChange(photo);
                        field.onBlur();
                      },
                    )
                  }>
                  <Button.Label>Snimi kamerom</Button.Label>
                </Button>
                {!cameraOnly ? (
                  <Button
                    variant="outline"
                    isDisabled={isBusy || isPickingPhoto}
                    aria-labelledby={photoLabelId}
                    aria-describedby={photoDescribedBy}
                    onPress={() =>
                      void handlePhotoAction(
                        pickFromLibrary,
                        'Izbor fotografije nije uspeo.',
                        (photo) => {
                          field.onChange(photo);
                          field.onBlur();
                        },
                      )
                    }>
                    <Button.Label>Izaberi iz galerije</Button.Label>
                  </Button>
                ) : null}
              </View>

              {field.value !== null ? (
                <Card className="aspect-[4/3] w-full overflow-hidden rounded-3xl p-0">
                  <Image
                    source={{ uri: field.value.uri }}
                    contentFit="cover"
                    style={StyleSheet.absoluteFill}
                    accessible
                    accessibilityRole="image"
                    accessibilityLabel="Izabrana fotografija problema"
                  />
                  <Button
                    isIconOnly
                    variant="secondary"
                    isDisabled={isBusy || isPickingPhoto}
                    accessibilityLabel="Ukloni fotografiju"
                    className="absolute right-2 top-2"
                    onPress={() => {
                      if (isSubmittingRef.current || isPickingRef.current || isBusy) {
                        return;
                      }
                      setCameraDenied(false);
                      setFormError(null);
                      clearErrors('photo');
                      field.onChange(null);
                      field.onBlur();
                    }}>
                    <SymbolView
                      name={{ ios: 'xmark', android: 'close', web: 'close' }}
                      size={16}
                      tintColor={defaultForeground}
                    />
                  </Button>
                </Card>
              ) : null}

              <Description nativeID={photoHelpId} isInvalid={isPhotoInvalid}>
                {cameraOnly ? 'Fotografiju snimi kamerom · JPG ili PNG, do 5 MB' : 'JPG ili PNG, do 5 MB'}
              </Description>

              <FieldError nativeID={photoErrorId} isInvalid={isPhotoInvalid}>
                {errorMessage}
              </FieldError>

              {cameraDenied ? (
                <Button
                  variant="outline"
                  onPress={() => void Linking.openSettings().catch(() => {})}>
                  <Button.Label>Otvori podešavanja</Button.Label>
                </Button>
              ) : null}
            </View>
          );
        }}
      />

      <Typography type="body-sm" color="muted">
        Prijava ne menja status opreme. Administrator je pregleda.
      </Typography>

      {formError !== null ? (
        <Alert status="danger" id={formAlertId} accessibilityLiveRegion="polite">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{formError}</Alert.Title>
          </Alert.Content>
        </Alert>
      ) : null}

      <View aria-describedby={formError !== null ? formAlertId : undefined}>
        <SubmitButton label="Pošalji prijavu" isPending={isBusy} onPress={submitForm} />
      </View>
    </FormScreen>
  );
}
