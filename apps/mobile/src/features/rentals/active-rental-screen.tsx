import { api } from '@bumerang/backend/convex/_generated/api';
import { useQuery } from 'convex/react';
import { router, Stack } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Button, ListGroup, Separator, SkeletonGroup, useThemeColor } from 'heroui-native';
import { EmptyState } from 'heroui-native-pro';
import type { JSX } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActiveRentalDetail } from '@/features/rentals/active-rental-detail';
import { useServerClock } from '@/features/rentals/use-server-clock';

function ActiveRentalLoadingView({ bottomInset }: { bottomInset: number }): JSX.Element {
  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="gap-4 px-4 pt-4"
      contentContainerStyle={{ paddingBottom: Math.max(bottomInset, 16) + 16 }}
      contentInsetAdjustmentBehavior="automatic">
      <Stack.Screen options={{ title: 'Aktivno iznajmljivanje' }} />
      <View
        accessible
        accessibilityState={{ busy: true }}
        accessibilityLabel="Učitavanje aktivnog iznajmljivanja">
        <SkeletonGroup isLoading isSkeletonOnly className="gap-4">
          <View className="gap-2">
            <SkeletonGroup.Item className="h-4 w-2/3 rounded-md" />
            <SkeletonGroup.Item className="h-6 w-20 rounded-full" />
          </View>

          <View className="flex-row gap-3">
            <View className="flex-1 gap-2 rounded-2xl bg-surface-secondary p-3">
              <SkeletonGroup.Item className="h-3.5 w-16 rounded-md" />
              <SkeletonGroup.Item className="h-6 w-20 rounded-md" />
            </View>
            <View className="flex-1 gap-2 rounded-2xl bg-surface-secondary p-3">
              <SkeletonGroup.Item className="h-3.5 w-24 rounded-md" />
              <SkeletonGroup.Item className="h-6 w-24 rounded-md" />
            </View>
          </View>

          <SkeletonGroup.Item className="h-4 w-5/6 rounded-md" />

          <ListGroup>
            <View className="flex-row items-center justify-between px-4 py-3.5">
              <SkeletonGroup.Item className="h-4 w-20 rounded-md" />
              <SkeletonGroup.Item className="h-4 w-14 rounded-md" />
            </View>
            <Separator className="mx-4" />
            <View className="flex-row items-center justify-between px-4 py-3.5">
              <SkeletonGroup.Item className="h-4 w-28 rounded-md" />
              <SkeletonGroup.Item className="h-4 w-24 rounded-md" />
            </View>
          </ListGroup>
        </SkeletonGroup>
      </View>
    </ScrollView>
  );
}

/**
 * M11 active rental detail screen at `/aktivno/[id]`: renders loading skeleton,
 * inactive/not-found empty state, or live active rental details without repeating the title.
 */
export function ActiveRentalScreen({ rentalId }: { rentalId: string }): JSX.Element {
  const insets = useSafeAreaInsets();
  const defaultForeground = useThemeColor('default-foreground');
  const rental = useQuery(api.rentals.getActive, { rentalId });
  const serverNow = useServerClock();

  if (rental === undefined) {
    return <ActiveRentalLoadingView bottomInset={insets.bottom} />;
  }

  if (rental === null) {
    return (
      <View className="flex-1 items-center justify-center bg-background px-6">
        <Stack.Screen options={{ title: 'Aktivno iznajmljivanje' }} />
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
            <EmptyState.Description>
              Oprema je vraćena ili ovo iznajmljivanje nije tvoje.
            </EmptyState.Description>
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

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="gap-4 px-4 pt-4"
      contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 16 }}
      contentInsetAdjustmentBehavior="automatic">
      <Stack.Screen options={{ title: rental.equipmentName }} />
      <ActiveRentalDetail rental={rental} serverNow={serverNow} showTitle={false} />
    </ScrollView>
  );
}
