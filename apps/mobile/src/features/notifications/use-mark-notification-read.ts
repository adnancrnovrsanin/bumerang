import { api } from '@bumerang/backend/convex/_generated/api';
import type { Id } from '@bumerang/backend/convex/_generated/dataModel';
import { optimisticallyUpdateValueInPaginatedQuery, useMutation } from 'convex/react';

/**
 * Marks one notification read, fire-and-forget. This is the one mutation that
 * bypasses `useGuardedMutation` (ADR 0003 exception): marking read is
 * idempotent and low-stakes, so it stays optimistic and silent when offline or
 * on failure. The optimistic update flips the row and decrements the unread badge.
 */
export function useMarkNotificationRead(): (notificationId: Id<'notifications'>) => void {
  const markRead = useMutation(api.notifications.markRead).withOptimisticUpdate(
    (localStore, args) => {
      let wasUnread = false;
      optimisticallyUpdateValueInPaginatedQuery(localStore, api.notifications.list, {}, (item) => {
        if (item._id !== args.notificationId) return item;
        wasUnread = !item.isRead;
        return { ...item, isRead: true };
      });
      if (!wasUnread) return;
      const count = localStore.getQuery(api.notifications.unreadCount, {});
      if (count !== undefined && count > 0) {
        localStore.setQuery(api.notifications.unreadCount, {}, count - 1);
      }
    },
  );

  return (notificationId) => {
    void markRead({ notificationId }).catch(() => undefined);
  };
}
