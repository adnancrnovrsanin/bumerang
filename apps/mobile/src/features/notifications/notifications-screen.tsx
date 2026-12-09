import { api } from '@bumerang/backend/convex/_generated/api';
import { formatNewNotificationsLabel } from '@bumerang/backend/convex/lib/notificationMessages';
import { formatNotificationTime } from '@bumerang/backend/convex/lib/time';
import { usePaginatedQuery, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import {
  Chip,
  PressableFeedback,
  Separator,
  SkeletonGroup,
  Spinner,
  Typography,
  useThemeColor,
} from 'heroui-native';
import { EmptyState } from 'heroui-native-pro';
import type { JSX } from 'react';
import { FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useMarkNotificationRead } from '@/features/notifications/use-mark-notification-read';
import { useBelgradeClock } from '@/lib/belgrade-clock';

type NotificationItem = FunctionReturnType<typeof api.notifications.list>['page'][number];

const PAGE_SIZE = 20;
const SKELETON_ROWS = [0, 1, 2, 3] as const;

function NotificationsSkeletonList(): JSX.Element {
  return (
    <View
      accessible
      accessibilityState={{ busy: true }}
      accessibilityLabel="Učitavanje obaveštenja">
      <SkeletonGroup isLoading isSkeletonOnly>
        {SKELETON_ROWS.map((index) => (
          <View key={index} className="flex-row items-start gap-3 py-3">
            <SkeletonGroup.Item className="mt-2 h-2 w-2 rounded-full" />
            <View className="min-w-0 flex-1 gap-2">
              <SkeletonGroup.Item className="h-4 w-3/4 rounded-md" />
              <SkeletonGroup.Item className="h-3.5 w-full rounded-md" />
            </View>
          </View>
        ))}
      </SkeletonGroup>
    </View>
  );
}

function NotificationRow({
  item,
  todayStartMs,
  onPress,
}: {
  item: NotificationItem;
  todayStartMs: number;
  onPress: (item: NotificationItem) => void;
}): JSX.Element {
  const timeLabel = formatNotificationTime(item._creationTime, todayStartMs);
  const accessibilityLabel = `${item.isRead ? '' : 'Nepročitano, '}${item.title}, ${item.body}, ${timeLabel}`;

  return (
    <PressableFeedback
      accessible
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={() => onPress(item)}>
      <View
        className="flex-row items-start gap-3 py-3"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants">
        <View
          className={`mt-2 h-2 w-2 rounded-full ${item.isRead ? 'bg-transparent' : 'bg-accent'}`}
        />
        <View className="min-w-0 flex-1 gap-0.5">
          <View className="flex-row items-start gap-2">
            <Typography
              type="body"
              weight={item.isRead ? 'normal' : 'semibold'}
              numberOfLines={2}
              className="flex-1">
              {item.title}
            </Typography>
            <Typography type="body-xs" color="muted" className="tabular-nums">
              {timeLabel}
            </Typography>
          </View>
          <Typography type="body-sm" color="muted" numberOfLines={3}>
            {item.body}
          </Typography>
        </View>
      </View>
    </PressableFeedback>
  );
}

/** M10 notifications tab: paginated list with unread dots, tap-to-open targets and mark-read. */
export function NotificationsScreen(): JSX.Element {
  const { todayStartMs } = useBelgradeClock();
  const insets = useSafeAreaInsets();
  const defaultForeground = useThemeColor('default-foreground');
  const markRead = useMarkNotificationRead();

  const { results, status, loadMore } = usePaginatedQuery(
    api.notifications.list,
    {},
    { initialNumItems: PAGE_SIZE },
  );
  const unreadCount = useQuery(api.notifications.unreadCount, {});
  const newLabel = formatNewNotificationsLabel(unreadCount ?? 0);

  const handlePress = (item: NotificationItem): void => {
    markRead(item._id);
    if (item.target?.kind === 'reservation') {
      router.push({ pathname: '/rezervacije/[id]', params: { id: item.target.rentalId } });
    } else if (item.target?.kind === 'active') {
      router.push({ pathname: '/aktivno/[id]', params: { id: item.target.rentalId } });
    } else if (item.target?.kind === 'history') {
      router.navigate({ pathname: '/rezervacije', params: { segment: 'istorija' } });
    }
  };

  const headerElement = (
    <View className="flex-row items-center gap-2 pb-1" style={{ paddingTop: insets.top + 12 }}>
      <Typography type="h2" accessibilityRole="header">
        Obaveštenja
      </Typography>
      {newLabel !== null ? (
        <Chip size="sm" color="accent" variant="soft">
          <Chip.Label className="tabular-nums">{newLabel}</Chip.Label>
        </Chip>
      ) : null}
    </View>
  );

  let emptyElement: JSX.Element | undefined;
  if (status === 'LoadingFirstPage') {
    emptyElement = <NotificationsSkeletonList />;
  } else if (results.length === 0) {
    emptyElement = (
      <EmptyState className="mt-4">
        <EmptyState.Header>
          <EmptyState.Media variant="icon">
            <SymbolView
              name={{ ios: 'bell', android: 'notifications', web: 'notifications' }}
              size={22}
              tintColor={defaultForeground}
            />
          </EmptyState.Media>
          <EmptyState.Title>Još nemaš obaveštenja.</EmptyState.Title>
        </EmptyState.Header>
      </EmptyState>
    );
  }

  return (
    <View className="flex-1 bg-background">
      <FlatList
        className="flex-1 bg-background"
        data={results}
        keyExtractor={(item) => item._id}
        ListHeaderComponent={headerElement}
        ListEmptyComponent={emptyElement}
        ListFooterComponent={
          status === 'LoadingMore' ? (
            <View className="items-center py-4">
              <Spinner size="sm" />
            </View>
          ) : undefined
        }
        ItemSeparatorComponent={() => <Separator className="ml-5" />}
        contentContainerClassName="px-4"
        contentContainerStyle={{ paddingBottom: insets.bottom + 96 }}
        onEndReachedThreshold={0.5}
        onEndReached={() => {
          if (status === 'CanLoadMore') loadMore(PAGE_SIZE);
        }}
        renderItem={({ item }) => (
          <NotificationRow item={item} todayStartMs={todayStartMs} onPress={handlePress} />
        )}
      />
    </View>
  );
}
