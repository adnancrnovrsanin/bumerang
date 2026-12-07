import { api } from '@bumerang/backend/convex/_generated/api';
import { formatDinars } from '@bumerang/backend/convex/lib/pricing';
import { useQuery } from 'convex/react';
import { router, Stack } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { Button, Card, SkeletonGroup, Typography, useThemeColor } from 'heroui-native';
import { EmptyState } from 'heroui-native-pro';
import type { JSX } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DetailRow, ReservationStatusChip } from '@/components/kinds/reservation-kinds';
import { useBelgradeClock } from '@/lib/belgrade-clock';
import { formatPickupWindowStart, formatReservationTermRange } from '@/lib/belgrade-date';

const SKELETON_SUMMARY_ROWS = [0, 1, 2, 3] as const;

function ConfirmationLoadingView({ bottomInset }: { bottomInset: number }): JSX.Element {
  return (
    <View className="flex-1 bg-background">
      <Stack.Screen
        options={{
          title: 'Rezervacija potvrđena',
          headerBackVisible: false,
          gestureEnabled: false,
        }}
      />
      <ScrollView
        className="flex-1"
        contentContainerClassName="px-4 pt-6 pb-6"
        contentInsetAdjustmentBehavior="automatic">
        <View
          accessible
          accessibilityState={{ busy: true }}
          accessibilityLabel="Učitavanje potvrde rezervacije">
          <SkeletonGroup isLoading isSkeletonOnly className="gap-6">
            <View className="items-center gap-3 pt-2">
              <SkeletonGroup.Item className="h-16 w-16 rounded-full" />
              <SkeletonGroup.Item className="h-7 w-52 rounded-md" />
              <SkeletonGroup.Item className="h-4 w-64 rounded-md" />
              <SkeletonGroup.Item className="h-6 w-28 rounded-full" />
            </View>

            <Card>
              <Card.Body className="gap-3">
                {SKELETON_SUMMARY_ROWS.map((row) => (
                  <View key={row} className="flex-row items-center justify-between gap-4 py-1">
                    <SkeletonGroup.Item className="h-4 w-24 rounded-md" />
                    <SkeletonGroup.Item className="h-4 w-36 rounded-md" />
                  </View>
                ))}
              </Card.Body>
            </Card>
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

function ConfirmationFallbackView({
  title,
  description,
  icon,
}: {
  title: string;
  description: string;
  icon: SymbolViewProps['name'];
}): JSX.Element {
  const defaultForeground = useThemeColor('default-foreground');

  return (
    <View className="flex-1 items-center justify-center bg-background px-6">
      <Stack.Screen
        options={{
          title,
          headerBackVisible: false,
          gestureEnabled: false,
        }}
      />
      <EmptyState className="w-full max-w-md">
        <EmptyState.Header>
          <EmptyState.Media variant="icon">
            <SymbolView name={icon} size={22} tintColor={defaultForeground} />
          </EmptyState.Media>
          <EmptyState.Title>{title}</EmptyState.Title>
          <EmptyState.Description>{description}</EmptyState.Description>
        </EmptyState.Header>
        <EmptyState.Content className="w-full gap-2.5">
          <Button className="w-full max-w-xs" onPress={() => router.dismissTo('/rezervacije')}>
            <Button.Label>Moje rezervacije</Button.Label>
          </Button>
          <Button
            className="w-full max-w-xs"
            variant="outline"
            onPress={() => router.dismissTo('/')}>
            <Button.Label>Nazad u katalog</Button.Label>
          </Button>
        </EmptyState.Content>
      </EmptyState>
    </View>
  );
}

/**
 * M8 reservation confirmation screen shown after creating a reservation via `router.replace`,
 * displaying the locked reservation summary and shortcuts without allowing back navigation to the form.
 */
export function BookingConfirmationScreen({ rentalId }: { rentalId: string }): JSX.Element {
  const { todayStartMs, currentHourStartMs } = useBelgradeClock();
  const insets = useSafeAreaInsets();
  const successColor = useThemeColor('success');

  const detail = useQuery(api.reservations.getDetail, {
    rentalId,
    todayStartMs,
    currentHourStartMs,
  });

  if (detail === undefined) {
    return <ConfirmationLoadingView bottomInset={insets.bottom} />;
  }

  if (detail.status === 'not_found') {
    return (
      <ConfirmationFallbackView
        title="Rezervacija nije pronađena"
        description="Tražena rezervacija ne postoji ili joj ne možeš pristupiti."
        icon={{ ios: 'magnifyingglass', android: 'search', web: 'search' }}
      />
    );
  }

  if (detail.status === 'not_upcoming') {
    return (
      <ConfirmationFallbackView
        title="Rezervacija više nije predstojeća"
        description="Status ove rezervacije se u međuvremenu promenio."
        icon={{ ios: 'calendar.badge.exclamationmark', android: 'event_busy', web: 'event_busy' }}
      />
    );
  }

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen
        options={{
          title: 'Rezervacija potvrđena',
          headerBackVisible: false,
          gestureEnabled: false,
        }}
      />
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-6 px-4 pt-6 pb-6"
        contentInsetAdjustmentBehavior="automatic">
        <View className="items-center gap-3 pt-2">
          <View className="h-16 w-16 items-center justify-center rounded-full bg-success-soft">
            <SymbolView
              name={{ ios: 'checkmark', android: 'check', web: 'check' }}
              size={28}
              tintColor={successColor}
            />
          </View>
          <Typography type="h2" align="center" accessibilityRole="header">
            Termin je rezervisan
          </Typography>
          <Typography type="body-sm" color="muted" align="center">
            Dobićeš obaveštenje kad preuzimanje postane moguće.
          </Typography>
          <ReservationStatusChip state="reserved" />
        </View>

        <Card>
          <Card.Body className="gap-1">
            <DetailRow label="Oprema" value={detail.reservation.equipmentName} />
            <DetailRow
              label="Termin"
              value={formatReservationTermRange(
                detail.reservation.reservedStart,
                detail.reservation.reservedEnd,
              )}
              valueClassName="tabular-nums"
            />
            <DetailRow
              label="Procena"
              value={formatDinars(detail.reservation.estimatedAmount)}
              valueClassName="tabular-nums font-semibold"
            />
            <DetailRow
              label="Preuzimanje"
              value={formatPickupWindowStart(detail.reservation.pickupWindowStartMs)}
              valueClassName="tabular-nums"
            />
          </Card.Body>
        </Card>
      </ScrollView>

      <View
        className="gap-2.5 border-t border-border bg-surface px-4 pt-3"
        style={{ paddingBottom: Math.max(insets.bottom, 16) }}>
        <Button size="lg" onPress={() => router.dismissTo('/rezervacije')}>
          <Button.Label>Moje rezervacije</Button.Label>
        </Button>
        <Button size="lg" variant="outline" onPress={() => router.dismissTo('/')}>
          <Button.Label>Nazad u katalog</Button.Label>
        </Button>
      </View>
    </View>
  );
}
