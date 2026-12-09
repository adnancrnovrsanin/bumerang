import { api } from '@bumerang/backend/convex/_generated/api';
import { formatDinars, formatDuration } from '@bumerang/backend/convex/lib/pricing';
import { activeRentalSnapshot } from '@bumerang/backend/convex/lib/rentalLifecycle';
import { useQuery } from 'convex/react';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import {
  Button,
  Card,
  PressableFeedback,
  SkeletonGroup,
  Typography,
  useThemeColor,
} from 'heroui-native';
import { EmptyState } from 'heroui-native-pro';
import type { JSX } from 'react';
import { FlatList, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  ActiveRentalDetail,
  ActiveRentalStatusChip,
  type ActiveRentalItem,
} from '@/features/rentals/active-rental-detail';
import { useServerClock } from '@/features/rentals/use-server-clock';

const SKELETON_CARDS = [0, 1] as const;

function ActiveRentalsSkeletonList(): JSX.Element {
  return (
    <View
      accessible
      accessibilityState={{ busy: true }}
      accessibilityLabel="Učitavanje aktivnih iznajmljivanja">
      <SkeletonGroup isLoading isSkeletonOnly className="gap-3 pt-1">
        {SKELETON_CARDS.map((index) => (
          <Card key={index}>
            <Card.Body>
              <View className="flex-row items-center justify-between gap-3">
                <View className="min-w-0 flex-1 gap-2">
                  <SkeletonGroup.Item className="h-4 w-3/4 rounded-md" />
                  <SkeletonGroup.Item className="h-3.5 w-1/2 rounded-md" />
                </View>
                <SkeletonGroup.Item className="h-6 w-20 rounded-full" />
              </View>
            </Card.Body>
          </Card>
        ))}
      </SkeletonGroup>
    </View>
  );
}

function ActiveRentalCard({
  item,
  serverNow,
}: {
  item: ActiveRentalItem;
  serverNow: number;
}): JSX.Element {
  const snapshot = activeRentalSnapshot(item, serverNow);
  const statusLabel = snapshot.isOverdue ? 'Kasni' : 'U toku';
  const durationText = formatDuration(snapshot.minutes);
  const amountText = formatDinars(snapshot.amount);
  const accessibilityLabel = `${item.equipmentName}, ${statusLabel}, ${durationText}, ${amountText}`;

  return (
    <PressableFeedback
      accessible
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint="Otvara detalje aktivnog iznajmljivanja"
      onPress={() => router.push({ pathname: '/aktivno/[id]', params: { id: item.rentalId } })}
      className="overflow-visible rounded-3xl">
      <Card>
        <Card.Body>
          <View
            className="flex-row items-center justify-between gap-3"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants">
            <View className="min-w-0 flex-1 gap-0.5">
              <Typography type="body" weight="semibold" numberOfLines={2}>
                {item.equipmentName}
              </Typography>
              <Typography type="body-sm" color="muted" className="tabular-nums">
                {`${durationText} · ${amountText}`}
              </Typography>
            </View>
            <ActiveRentalStatusChip isOverdue={snapshot.isOverdue} />
          </View>
        </Card.Body>
      </Card>
    </PressableFeedback>
  );
}

/**
 * M11 Aktivno tab screen: shows 2 skeleton cards while loading, an EmptyState when none,
 * inline active rental detail when exactly one is active, or a list of active cards when 2+.
 */
export function ActiveRentalsTabScreen(): JSX.Element {
  const insets = useSafeAreaInsets();
  const defaultForeground = useThemeColor('default-foreground');
  const rentals = useQuery(api.rentals.listActive, {});
  const serverNow = useServerClock();

  const headerElement = (
    <View className="pb-1" style={{ paddingTop: insets.top + 12 }}>
      <Typography type="h2" accessibilityRole="header">
        Aktivno
      </Typography>
    </View>
  );

  if (rentals !== undefined && rentals.length === 1) {
    return (
      <ScrollView
        className="flex-1 bg-background"
        contentContainerClassName="gap-4 px-4"
        contentContainerStyle={{ paddingBottom: insets.bottom + 96 }}>
        {headerElement}
        <ActiveRentalDetail rental={rentals[0]} serverNow={serverNow} showTitle />
      </ScrollView>
    );
  }

  let emptyElement: JSX.Element | undefined;
  if (rentals === undefined) {
    emptyElement = <ActiveRentalsSkeletonList />;
  } else if (rentals.length === 0) {
    emptyElement = (
      <EmptyState className="mt-4">
        <EmptyState.Header>
          <EmptyState.Media variant="icon">
            <SymbolView
              name={{ ios: 'clock', android: 'schedule', web: 'schedule' }}
              size={22}
              tintColor={defaultForeground}
            />
          </EmptyState.Media>
          <EmptyState.Title>Trenutno nemaš opremu kod sebe.</EmptyState.Title>
        </EmptyState.Header>
        <EmptyState.Content>
          <Button variant="outline" onPress={() => router.navigate('/rezervacije')}>
            <Button.Label>Moje rezervacije</Button.Label>
          </Button>
        </EmptyState.Content>
      </EmptyState>
    );
  }

  return (
    <View className="flex-1 bg-background">
      <FlatList
        className="flex-1 bg-background"
        data={rentals ?? []}
        keyExtractor={(item) => item.rentalId}
        ListHeaderComponent={headerElement}
        ListEmptyComponent={emptyElement}
        contentContainerClassName="gap-3 px-4"
        contentContainerStyle={{ paddingBottom: insets.bottom + 96 }}
        renderItem={({ item }) => <ActiveRentalCard item={item} serverNow={serverNow} />}
      />
    </View>
  );
}
