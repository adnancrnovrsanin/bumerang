import { api } from '@bumerang/backend/convex/_generated/api';
import {
  formatHistorySummary,
  PAYMENT_STATUS_LABELS,
  type CancelReason,
  type PaymentStatus,
} from '@bumerang/backend/convex/lib/rentalMeta';
import { useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import {
  Card,
  Chip,
  PressableFeedback,
  SkeletonGroup,
  Typography,
  useThemeColor,
} from 'heroui-native';
import { EmptyState } from 'heroui-native-pro';
import type { JSX } from 'react';
import { FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DinarAmount, ReservationStatusChip } from '@/components/kinds/reservation-kinds';

// The handler's inferred return type is a union whose first member omits the optional
// settlement fields, so declare them explicitly (the `returns` validator guarantees them).
type HistoryItem = FunctionReturnType<typeof api.reservations.listHistory>[number] & {
  amount?: number;
  paymentStatus?: PaymentStatus;
  cancelReason?: CancelReason;
};

const SKELETON_CARDS = [0, 1, 2] as const;

function HistorySkeletonList(): JSX.Element {
  return (
    <View accessible accessibilityState={{ busy: true }} accessibilityLabel="Učitavanje istorije">
      <SkeletonGroup isLoading isSkeletonOnly className="gap-3 pt-1">
        {SKELETON_CARDS.map((index) => (
          <Card key={index}>
            <Card.Body>
              <View className="flex-row items-start gap-3">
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

function HistoryCard({ item }: { item: HistoryItem }): JSX.Element {
  const summary = formatHistorySummary(item);
  const isSettled = item.state === 'completed' || item.state === 'closed';

  const rowContent = (
    <View className="flex-row items-start gap-3">
      <View className="min-w-0 flex-1 gap-0.5">
        <Typography type="body" weight="semibold" numberOfLines={2}>
          {item.equipmentName}
        </Typography>
        <Typography type="body-sm" color="muted" className="tabular-nums">
          {summary}
        </Typography>
      </View>
      <View className="items-end gap-1.5">
        {isSettled ? (
          <>
            {item.amount !== undefined ? <DinarAmount amount={item.amount} /> : null}
            {item.paymentStatus !== undefined ? (
              <Chip
                size="sm"
                variant="soft"
                color={item.paymentStatus === 'paid' ? 'success' : 'warning'}
                animation="disable-all">
                <Chip.Label>{PAYMENT_STATUS_LABELS[item.paymentStatus]}</Chip.Label>
              </Chip>
            ) : null}
          </>
        ) : (
          <ReservationStatusChip state={item.state} />
        )}
      </View>
    </View>
  );

  if (isSettled) {
    const accessibilityLabel = `${item.equipmentName}, ${summary}`;
    return (
      <Card>
        <Card.Body>
          <PressableFeedback
            accessible
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            accessibilityHint="Otvara detalj iznajmljivanja"
            onPress={() =>
              router.push({ pathname: '/istorija/[id]', params: { id: item.rentalId } })
            }
            className="rounded-xl">
            <View
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants">
              {rowContent}
            </View>
          </PressableFeedback>
        </Card.Body>
      </Card>
    );
  }

  return (
    <Card>
      <Card.Body>{rowContent}</Card.Body>
    </Card>
  );
}

/** Istorija segment: finished reservations (completed, closed, cancelled, expired), newest first. */
export function ReservationHistoryList({ header }: { header: JSX.Element }): JSX.Element {
  const insets = useSafeAreaInsets();
  const [defaultForeground] = useThemeColor(['default-foreground']);
  const items = useQuery(api.reservations.listHistory, {});

  let emptyElement: JSX.Element | undefined;
  if (items === undefined) {
    emptyElement = <HistorySkeletonList />;
  } else if (items.length === 0) {
    emptyElement = (
      <EmptyState className="mt-4">
        <EmptyState.Header>
          <EmptyState.Media variant="icon">
            <SymbolView
              name={{ ios: 'clock.arrow.circlepath', android: 'history', web: 'history' }}
              size={22}
              tintColor={defaultForeground}
            />
          </EmptyState.Media>
          <EmptyState.Title>Istorija je prazna.</EmptyState.Title>
        </EmptyState.Header>
      </EmptyState>
    );
  }

  return (
    <View className="flex-1 bg-background">
      <FlatList
        className="flex-1 bg-background"
        data={items ?? []}
        keyExtractor={(item) => item.rentalId}
        ListHeaderComponent={header}
        ListEmptyComponent={emptyElement}
        contentContainerClassName="gap-3 px-4"
        contentContainerStyle={{ paddingBottom: insets.bottom + 96 }}
        renderItem={({ item }) => <HistoryCard item={item} />}
      />
    </View>
  );
}
