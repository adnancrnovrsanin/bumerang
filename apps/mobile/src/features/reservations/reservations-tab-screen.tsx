import { router, useLocalSearchParams } from 'expo-router';
import { Typography } from 'heroui-native';
import { Segment } from 'heroui-native-pro';
import type { JSX } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ReservationHistoryList } from '@/features/reservations/reservation-history-list';
import { ReservationsListScreen } from '@/features/reservations/reservations-list-screen';

/** Rezervacije tab: Predstojeće | Istorija segment over the matching list. */
export function ReservationsTabScreen(): JSX.Element {
  const insets = useSafeAreaInsets();
  const { segment } = useLocalSearchParams<{ segment?: string }>();
  const value = segment === 'istorija' ? 'istorija' : 'predstojece';

  const header = (
    <View className="gap-3" style={{ paddingTop: insets.top + 12 }}>
      <Typography type="h2" accessibilityRole="header">
        Rezervacije
      </Typography>
      <Segment
        value={value}
        onValueChange={(next) =>
          router.setParams({ segment: next === 'istorija' ? 'istorija' : undefined })
        }>
        <Segment.Group>
          <Segment.Indicator />
          <Segment.Item value="predstojece">
            <Segment.Label>Predstojeće</Segment.Label>
          </Segment.Item>
          <Segment.Item value="istorija">
            <Segment.Label>Istorija</Segment.Label>
          </Segment.Item>
        </Segment.Group>
      </Segment>
    </View>
  );

  return value === 'istorija' ? (
    <ReservationHistoryList header={header} />
  ) : (
    <ReservationsListScreen header={header} />
  );
}
