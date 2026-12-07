import { api } from '@bumerang/backend/convex/_generated/api';
import { useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import {
  Alert,
  Button,
  Card,
  PressableFeedback,
  SkeletonGroup,
  Typography,
  useThemeColor,
} from 'heroui-native';
import { EmptyState } from 'heroui-native-pro';
import { useState, type JSX } from 'react';
import { FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EquipmentPhoto } from '@/components/kinds/equipment-kinds';
import { ReservationStatusChip } from '@/components/kinds/reservation-kinds';
import {
  CancelReservationDialog,
  type CancelReservationTarget,
} from '@/features/reservations/cancel-reservation-dialog';
import { useBelgradeClock } from '@/lib/belgrade-clock';
import { formatPickupWindowStart, formatReservationTermRange } from '@/lib/belgrade-date';

type UpcomingReservationsResult = FunctionReturnType<typeof api.reservations.listUpcoming>;
type UpcomingReservationItem = UpcomingReservationsResult['items'][number];

const SKELETON_CARDS = [0, 1, 2] as const;

function ReservationsSkeletonList(): JSX.Element {
  return (
    <View
      accessible
      accessibilityState={{ busy: true }}
      accessibilityLabel="Učitavanje rezervacija">
      <SkeletonGroup isLoading isSkeletonOnly className="gap-3 pt-1">
        {SKELETON_CARDS.map((index) => (
          <Card key={index}>
            <Card.Body className="gap-3">
              <View className="flex-row items-start gap-3">
                <SkeletonGroup.Item className="h-12 w-12 rounded-xl" />
                <View className="min-w-0 flex-1 gap-2">
                  <SkeletonGroup.Item className="h-4 w-3/4 rounded-md" />
                  <SkeletonGroup.Item className="h-3.5 w-1/2 rounded-md" />
                </View>
                <SkeletonGroup.Item className="h-6 w-24 rounded-full" />
              </View>
              <SkeletonGroup.Item className="h-4 w-2/5 rounded-md" />
            </Card.Body>
          </Card>
        ))}
      </SkeletonGroup>
    </View>
  );
}

function ReservationCard({
  item,
  mutedColor,
  onPressDetail,
  onPressReplace,
  onPressCancel,
}: {
  item: UpcomingReservationItem;
  mutedColor: string;
  onPressDetail: (rentalId: UpcomingReservationItem['rentalId']) => void;
  onPressReplace: (rentalId: UpcomingReservationItem['rentalId']) => void;
  onPressCancel: (target: CancelReservationTarget) => void;
}): JSX.Element {
  const termRange = formatReservationTermRange(item.reservedStart, item.reservedEnd);
  const pickupStart = formatPickupWindowStart(item.pickupWindowStartMs);
  const statusSummary = item.isPredecessorLate
    ? 'Oprema kasni, prethodni korisnik je još nije vratio'
    : item.isPickupWindowOpen
      ? `Preuzimanje je moguće ${pickupStart}`
      : `Preuzimanje ${pickupStart}`;
  const cardAccessibilityLabel = `${item.equipmentName}, ${termRange}, Rezervisano, ${statusSummary}`;

  return (
    <Card>
      <Card.Body className="gap-3">
        <PressableFeedback
          accessible
          accessibilityRole="button"
          accessibilityLabel={cardAccessibilityLabel}
          accessibilityHint="Otvara detalj rezervacije"
          onPress={() => onPressDetail(item.rentalId)}
          className="rounded-xl">
          <View
            className="gap-3"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants">
            <View className="flex-row items-start gap-3">
              <EquipmentPhoto
                photoUrl={item.equipmentPhotoUrl}
                type={item.equipmentType}
                aspectClassName="h-12 w-12 shrink-0"
                accessibilityLabel={item.equipmentName}
                iconSize={20}
              />
              <View className="min-w-0 flex-1 gap-0.5">
                <Typography type="body" weight="semibold" numberOfLines={2}>
                  {item.equipmentName}
                </Typography>
                <Typography type="body-sm" color="muted" className="tabular-nums">
                  {termRange}
                </Typography>
              </View>
              <ReservationStatusChip state="reserved" />
            </View>

            {!item.isPredecessorLate ? (
              item.isPickupWindowOpen ? (
                <Alert status="accent" className="items-center px-3 py-2.5">
                  <Alert.Indicator className="pt-0" />
                  <Alert.Content>
                    <Alert.Title className="tabular-nums">
                      {`Preuzimanje je moguće ${pickupStart}`}
                    </Alert.Title>
                  </Alert.Content>
                </Alert>
              ) : (
                <View className="flex-row items-center gap-1.5">
                  <SymbolView
                    name={{ ios: 'clock', android: 'schedule', web: 'schedule' }}
                    size={14}
                    tintColor={mutedColor}
                  />
                  <Typography type="body-sm" color="muted" className="tabular-nums">
                    {`Preuzimanje ${pickupStart}`}
                  </Typography>
                </View>
              )
            ) : null}
          </View>
        </PressableFeedback>

        {item.isPredecessorLate ? (
          <View className="gap-2.5">
            <Alert status="warning">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Title>Oprema kasni</Alert.Title>
                <Alert.Description>Prethodni korisnik je još nije vratio.</Alert.Description>
              </Alert.Content>
            </Alert>

            <View className="flex-row gap-2.5">
              <Button
                size="sm"
                className="flex-1"
                onPress={() => onPressReplace(item.rentalId)}>
                <Button.Label>Zameni primerak</Button.Label>
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="flex-1"
                onPress={() =>
                  onPressCancel({
                    rentalId: item.rentalId,
                    equipmentName: item.equipmentName,
                    reservedStart: item.reservedStart,
                    reservedEnd: item.reservedEnd,
                  })
                }>
                <Button.Label>Otkaži</Button.Label>
              </Button>
            </View>
          </View>
        ) : null}
      </Card.Body>
    </Card>
  );
}

/**
 * M9 upcoming reservations tab screen: displays chronological upcoming reservations,
 * pickup window indicators, predecessor-late replacement/cancellation actions, and empty/loading states.
 */
export function ReservationsListScreen(): JSX.Element {
  const { todayStartMs, currentHourStartMs } = useBelgradeClock();
  const insets = useSafeAreaInsets();
  const [defaultForeground, mutedColor] = useThemeColor(['default-foreground', 'muted']);
  const [cancelTarget, setCancelTarget] = useState<CancelReservationTarget | null>(null);

  const result = useQuery(api.reservations.listUpcoming, {
    todayStartMs,
    currentHourStartMs,
  });

  const headerElement = (
    <View className="gap-1 pb-1" style={{ paddingTop: insets.top + 12 }}>
      <Typography type="h2" accessibilityRole="header">
        Rezervacije
      </Typography>
      {result !== undefined ? (
        <Typography type="body-sm" color="muted" className="tabular-nums">
          {`${result.upcomingCount} od najviše ${result.maxUpcoming} predstojećih`}
        </Typography>
      ) : null}
    </View>
  );

  let emptyElement: JSX.Element | undefined;
  if (result === undefined) {
    emptyElement = <ReservationsSkeletonList />;
  } else if (result.items.length === 0) {
    emptyElement = (
      <EmptyState className="mt-4">
        <EmptyState.Header>
          <EmptyState.Media variant="icon">
            <SymbolView
              name={{ ios: 'calendar', android: 'calendar_month', web: 'calendar_month' }}
              size={22}
              tintColor={defaultForeground}
            />
          </EmptyState.Media>
          <EmptyState.Title>Nemaš predstojećih rezervacija</EmptyState.Title>
          <EmptyState.Description>
            Izaberi opremu u katalogu i rezerviši slobodan termin.
          </EmptyState.Description>
        </EmptyState.Header>
        <EmptyState.Content>
          <Button onPress={() => router.navigate('/')}>
            <Button.Label>Otvori katalog</Button.Label>
          </Button>
        </EmptyState.Content>
      </EmptyState>
    );
  }

  return (
    <View className="flex-1 bg-background">
      <FlatList
        className="flex-1 bg-background"
        data={result?.items ?? []}
        keyExtractor={(item) => item.rentalId}
        ListHeaderComponent={headerElement}
        ListEmptyComponent={emptyElement}
        contentContainerClassName="gap-3 px-4"
        contentContainerStyle={{ paddingBottom: insets.bottom + 96 }}
        renderItem={({ item }) => (
          <ReservationCard
            item={item}
            mutedColor={mutedColor}
            onPressDetail={(rentalId) =>
              router.push({ pathname: '/rezervacije/[id]', params: { id: rentalId } })
            }
            onPressReplace={(rentalId) =>
              router.push({ pathname: '/rezervacije/[id]/zamena', params: { id: rentalId } })
            }
            onPressCancel={setCancelTarget}
          />
        )}
      />

      <CancelReservationDialog target={cancelTarget} onClose={() => setCancelTarget(null)} />
    </View>
  );
}
