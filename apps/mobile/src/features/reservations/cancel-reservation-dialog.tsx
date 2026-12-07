import { api } from '@bumerang/backend/convex/_generated/api';
import { extractAppError, OFFLINE_ERROR_MESSAGE } from '@bumerang/backend/convex/lib/errors';
import { Alert, Button, Dialog, Spinner, Typography, useThemeColor, useToast } from 'heroui-native';
import { useState, type JSX } from 'react';
import { View } from 'react-native';

import { formatReservationTermRange } from '@/lib/belgrade-date';
import { isOfflineError, useGuardedMutation } from '@/lib/connection-gate';

export type CancelReservationTarget = {
  rentalId: string;
  equipmentName: string;
  reservedStart: number;
  reservedEnd: number;
};

/**
 * Confirmation dialog for cancelling an upcoming reservation with offline gating,
 * inline error display, and success toast feedback.
 */
export function CancelReservationDialog({
  target,
  onClose,
  onCancelled,
}: {
  target: CancelReservationTarget | null;
  onClose: () => void;
  onCancelled?: () => void;
}): JSX.Element {
  const cancelReservation = useGuardedMutation(api.reservations.cancel);
  const { toast } = useToast();
  const dangerForeground = useThemeColor('danger-foreground');
  const [isPending, setIsPending] = useState(false);
  const [errorState, setErrorState] = useState<{
    rentalId: string;
    message: string;
  } | null>(null);

  const inlineError =
    target !== null && errorState?.rentalId === target.rentalId ? errorState.message : null;

  const handleClose = () => {
    if (isPending) {
      return;
    }
    setErrorState(null);
    onClose();
  };

  const handleConfirm = async () => {
    if (isPending || target === null) {
      return;
    }

    const targetRentalId = target.rentalId;
    setIsPending(true);
    setErrorState(null);

    try {
      const result = await cancelReservation({ rentalId: targetRentalId });
      if (result.status === 'error') {
        setErrorState({ rentalId: targetRentalId, message: result.message });
        return;
      }

      setErrorState(null);
      onClose();
      toast.show({
        variant: 'success',
        label: 'Rezervacija je otkazana.',
      });
      onCancelled?.();
    } catch (error) {
      const message = isOfflineError(error)
        ? OFFLINE_ERROR_MESSAGE
        : (extractAppError(error)?.message ??
          'Otkazivanje rezervacije nije uspelo. Pokušaj ponovo.');
      setErrorState({ rentalId: targetRentalId, message });
    } finally {
      setIsPending(false);
    }
  };

  return (
    <Dialog
      isOpen={target !== null}
      onOpenChange={(open) => {
        if (!open && !isPending) {
          handleClose();
        }
      }}>
      {target !== null ? (
        <Dialog.Portal>
          <Dialog.Overlay isCloseOnPress={!isPending} />
          <Dialog.Content className="w-full max-w-md self-center" isSwipeable={false}>
            <View className="mb-3 flex-row items-center justify-between gap-3">
              <Dialog.Title>Otkaži rezervaciju?</Dialog.Title>
              <Dialog.Close isDisabled={isPending} aria-label="Zatvori dijalog" />
            </View>

            <View className="mb-4 gap-1.5">
              <Typography type="body-sm" weight="semibold">
                {target.equipmentName}
              </Typography>
              <Typography type="body-sm" color="muted" className="tabular-nums">
                {formatReservationTermRange(target.reservedStart, target.reservedEnd)}
              </Typography>
              <Dialog.Description className="pt-1">
                Termin se oslobađa za druge. Otkazana rezervacija ostaje u istoriji, bez iznosa.
              </Dialog.Description>
            </View>

            {inlineError !== null ? (
              <Alert status="danger" className="mb-4">
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Title>{inlineError}</Alert.Title>
                </Alert.Content>
              </Alert>
            ) : null}

            <View className="flex-row justify-end gap-2.5">
              <Button variant="outline" isDisabled={isPending} onPress={handleClose}>
                <Button.Label>Odustani</Button.Label>
              </Button>
              <Button
                variant="danger"
                isDisabled={isPending}
                accessibilityState={{ busy: isPending, disabled: isPending }}
                onPress={() => void handleConfirm()}>
                {isPending ? <Spinner size="sm" color={dangerForeground} /> : null}
                <Button.Label>Otkaži</Button.Label>
              </Button>
            </View>
          </Dialog.Content>
        </Dialog.Portal>
      ) : null}
    </Dialog>
  );
}
