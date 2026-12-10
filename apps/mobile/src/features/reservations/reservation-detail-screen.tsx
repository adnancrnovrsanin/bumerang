import { api } from '@bumerang/backend/convex/_generated/api';
import { formatDinars } from '@bumerang/backend/convex/lib/pricing';
import { pickupAvailableFromMessage } from '@bumerang/backend/convex/lib/rentalLifecycle';
import { formatDurationHours } from '@bumerang/backend/convex/lib/reservationRules';
import { useQuery } from 'convex/react';
import { router, Stack } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import {
  Alert,
  Button,
  Card,
  Separator,
  SkeletonGroup,
  Typography,
  useThemeColor,
} from 'heroui-native';
import { EmptyState } from 'heroui-native-pro';
import { useState, type JSX } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EquipmentPhoto, EquipmentTypeChip } from '@/components/kinds/equipment-kinds';
import { DetailRow, ReservationStatusChip } from '@/components/kinds/reservation-kinds';
import { CancelReservationDialog } from '@/features/reservations/cancel-reservation-dialog';
import { useBelgradeClock } from '@/lib/belgrade-clock';
import { formatPickupWindowRange, formatReservationTermRange } from '@/lib/belgrade-date';

const DEFAULT_PICKUP_POINT_NAME = 'Mesto za preuzimanje i vraćanje';
const SKELETON_DETAIL_ROWS = [0, 1, 2, 3, 4, 5, 6] as const;

type NonUpcomingState = 'active' | 'completed' | 'closed' | 'cancelled' | 'expired';

function getNonUpcomingContent(effectiveState: NonUpcomingState): {
  title: string;
  description: string;
  icon: SymbolViewProps['name'];
  action?: { label: string; href: '/rezervacije' | '/aktivno' };
} {
  if (effectiveState === 'active') {
    return {
      title: 'Iznajmljivanje je u toku',
      description: 'Opremu si preuzeo. Prati je na tabu Aktivno.',
      icon: { ios: 'clock', android: 'schedule', web: 'schedule' },
      action: { label: 'Aktivno', href: '/aktivno' },
    };
  }

  if (effectiveState === 'cancelled') {
    return {
      title: 'Rezervacija je otkazana',
      description: 'Ova rezervacija je otkazana i više nije predstojeća.',
      icon: { ios: 'xmark.circle', android: 'cancel', web: 'cancel' },
    };
  }

  if (effectiveState === 'expired') {
    return {
      title: 'Rezervacija je istekla',
      description: 'Rezervisani termin je prošao bez preuzimanja opreme.',
      icon: { ios: 'clock.badge.exclamationmark', android: 'event_busy', web: 'event_busy' },
    };
  }

  return {
    title: 'Rezervacija više nije predstojeća',
    description: 'Status ovog iznajmljivanja se u međuvremenu promenio.',
    icon: { ios: 'calendar.badge.exclamationmark', android: 'event_busy', web: 'event_busy' },
  };
}

function DetailLoadingView({ bottomInset }: { bottomInset: number }): JSX.Element {
  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: 'Detalj rezervacije' }} />
      <ScrollView
        className="flex-1"
        contentContainerClassName="px-4 pt-4 pb-6"
        contentInsetAdjustmentBehavior="automatic">
        <View
          accessible
          accessibilityState={{ busy: true }}
          accessibilityLabel="Učitavanje detalja rezervacije">
          <SkeletonGroup isLoading isSkeletonOnly className="gap-4">
            <Card>
              <Card.Body className="gap-3.5">
                <View className="flex-row items-start gap-3.5">
                  <SkeletonGroup.Item className="h-16 w-16 rounded-xl" />
                  <View className="min-w-0 flex-1 gap-2">
                    <SkeletonGroup.Item className="h-5 w-4/5 rounded-md" />
                    <View className="flex-row gap-2">
                      <SkeletonGroup.Item className="h-6 w-20 rounded-full" />
                      <SkeletonGroup.Item className="h-6 w-24 rounded-full" />
                    </View>
                  </View>
                </View>

                <Separator />

                <View className="gap-1">
                  {SKELETON_DETAIL_ROWS.map((row) => (
                    <View key={row} className="flex-row items-center justify-between gap-4 py-1">
                      <SkeletonGroup.Item className="h-4 w-24 rounded-md" />
                      <SkeletonGroup.Item className="h-4 w-36 rounded-md" />
                    </View>
                  ))}
                </View>
              </Card.Body>
            </Card>

            <View className="gap-1.5">
              <SkeletonGroup.Item className="h-3.5 w-full rounded-md" />
              <SkeletonGroup.Item className="h-3.5 w-3/4 rounded-md" />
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

function DetailStatusEmptyView({
  screenTitle,
  title,
  description,
  icon,
  action = { label: 'Moje rezervacije', href: '/rezervacije' },
}: {
  screenTitle: string;
  title: string;
  description: string;
  icon: SymbolViewProps['name'];
  action?: { label: string; href: '/rezervacije' | '/aktivno' };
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
          <Button variant="outline" onPress={() => router.dismissTo(action.href)}>
            <Button.Label>{action.label}</Button.Label>
          </Button>
        </EmptyState.Content>
      </EmptyState>
    </View>
  );
}

/**
 * M9 upcoming reservation detail screen displaying locked pricing, pickup window,
 * pickup point, Model 97 reference, contextual notices, and swap/cancel actions.
 */
export function ReservationDetailScreen({ rentalId }: { rentalId: string }): JSX.Element {
  const { todayStartMs, currentHourStartMs } = useBelgradeClock();
  const insets = useSafeAreaInsets();
  const [cancelOpen, setCancelOpen] = useState(false);

  const detail = useQuery(api.reservations.getDetail, {
    rentalId,
    todayStartMs,
    currentHourStartMs,
  });

  if (detail === undefined) {
    return <DetailLoadingView bottomInset={insets.bottom} />;
  }

  if (detail.status === 'not_found') {
    return (
      <DetailStatusEmptyView
        screenTitle="Rezervacija nije pronađena"
        title="Rezervacija nije pronađena"
        description="Tražena rezervacija ne postoji ili joj nemaš pristup."
        icon={{ ios: 'magnifyingglass', android: 'search', web: 'search' }}
      />
    );
  }

  if (detail.status === 'not_upcoming') {
    const emptyContent = getNonUpcomingContent(detail.effectiveState);
    return (
      <DetailStatusEmptyView
        screenTitle="Rezervacija"
        title={emptyContent.title}
        description={emptyContent.description}
        icon={emptyContent.icon}
        action={emptyContent.action}
      />
    );
  }

  const { reservation } = detail;
  const pickupWindowText = formatPickupWindowRange(
    reservation.pickupWindowStartMs,
    reservation.reservedEnd,
  );

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: reservation.equipmentName }} />
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-4 px-4 pt-4 pb-6"
        contentInsetAdjustmentBehavior="automatic">
        <Card>
          <Card.Body className="gap-3.5">
            <View className="flex-row items-start gap-3.5">
              <EquipmentPhoto
                photoUrl={reservation.equipmentPhotoUrl}
                type={reservation.equipmentType}
                aspectClassName="h-16 w-16 shrink-0"
                iconSize={24}
                accessibilityLabel={
                  reservation.equipmentPhotoUrl
                    ? reservation.equipmentName
                    : 'Fotografija nije dostupna'
                }
              />
              <View className="min-w-0 flex-1 gap-2">
                <Typography type="body" weight="semibold" numberOfLines={2}>
                  {reservation.equipmentName}
                </Typography>
                <View className="flex-row flex-wrap items-center gap-2">
                  <EquipmentTypeChip type={reservation.equipmentType} />
                  <ReservationStatusChip state="reserved" />
                </View>
              </View>
            </View>

            <Separator />

            <View className="gap-1">
              <DetailRow
                label="Zaključana cena"
                value={`${formatDinars(reservation.pricePerHour)}/h`}
                valueClassName="tabular-nums"
              />
              <DetailRow
                label="Termin"
                value={formatReservationTermRange(
                  reservation.reservedStart,
                  reservation.reservedEnd,
                )}
                valueClassName="tabular-nums"
              />
              <DetailRow
                label="Trajanje"
                value={formatDurationHours(reservation.durationHours)}
                valueClassName="tabular-nums"
              />
              <DetailRow
                label="Procena"
                value={formatDinars(reservation.estimatedAmount)}
                valueClassName="tabular-nums font-semibold"
              />
              <DetailRow
                label="Preuzimanje"
                value={pickupWindowText}
                valueClassName="tabular-nums"
              />
              <DetailRow
                label="Mesto"
                value={reservation.pickupPointName || DEFAULT_PICKUP_POINT_NAME}
              />
              <DetailRow
                label="Poziv na broj"
                value={reservation.referenceNumber}
                valueClassName="font-mono tabular-nums"
              />
            </View>
          </Card.Body>
        </Card>

        {reservation.isPredecessorLate ? (
          <Alert status="warning">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>Oprema kasni</Alert.Title>
              <Alert.Description>
                Prethodni korisnik je još nije vratio. Možeš da zameniš primerak, sačekaš ili
                otkažeš rezervaciju.
              </Alert.Description>
            </Alert.Content>
          </Alert>
        ) : reservation.isPickupWindowOpen ? (
          <Alert status="accent">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>Prozor za preuzimanje je otvoren</Alert.Title>
              <Alert.Description className="tabular-nums">
                {`Preuzimanje je moguće ${pickupWindowText}.`}
              </Alert.Description>
            </Alert.Content>
          </Alert>
        ) : null}

        <Typography type="body-sm" color="muted">
          Plaća se stvarno vreme korišćenja, posle vraćanja. Cena po satu je zaključana u trenutku
          rezervacije.
        </Typography>

        {reservation.isPickupWindowOpen ? (
          <View className="gap-2">
            <Typography type="body-sm" color="muted">
              Prijava pre preuzimanja te štiti od tuđe štete.
            </Typography>
            <Button
              variant="outline"
              onPress={() =>
                router.push({
                  pathname: '/rezervacije/[id]/prijava',
                  params: { id: reservation.rentalId },
                })
              }>
              <Button.Label>Prijavi problem</Button.Label>
            </Button>
          </View>
        ) : null}
      </ScrollView>

      <View
        className="gap-2.5 border-t border-border bg-surface px-4 pt-3"
        style={{ paddingBottom: Math.max(insets.bottom, 16) }}>
        <View className="gap-1.5">
          <Button
            size="lg"
            variant="primary"
            isDisabled={!reservation.isPickupWindowOpen}
            onPress={() =>
              router.push({
                pathname: '/rezervacije/[id]/preuzimanje',
                params: { id: reservation.rentalId },
              })
            }>
            <Button.Label>Skeniraj QR i preuzmi</Button.Label>
          </Button>
          {!reservation.isPickupWindowOpen ? (
            <Typography type="body-sm" color="muted" align="center" className="tabular-nums">
              {pickupAvailableFromMessage(reservation.pickupWindowStartMs)}
            </Typography>
          ) : null}
        </View>
        {reservation.isPredecessorLate ? (
          <Button
            size="lg"
            variant="outline"
            onPress={() =>
              router.push({
                pathname: '/rezervacije/[id]/zamena',
                params: { id: reservation.rentalId },
              })
            }>
            <Button.Label>Zameni primerak</Button.Label>
          </Button>
        ) : null}
        <Button size="lg" variant="danger-soft" onPress={() => setCancelOpen(true)}>
          <Button.Label>Otkaži rezervaciju</Button.Label>
        </Button>
      </View>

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
