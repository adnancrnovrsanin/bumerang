import { api } from '@bumerang/backend/convex/_generated/api';
import { formatUnreadBadge } from '@bumerang/backend/convex/lib/notificationMessages';
import { useConvexAuth, useQuery } from 'convex/react';
import { NativeTabs } from 'expo-router/native-tabs';
import { useThemeColor } from 'heroui-native';
import type { JSX } from 'react';

export default function AppTabs(): JSX.Element {
  const [background, surfaceSecondary, foreground, muted, accent] = useThemeColor([
    'background',
    'surface-secondary',
    'foreground',
    'muted',
    'accent',
  ]);

  const { isAuthenticated } = useConvexAuth();
  const unreadCount = useQuery(api.notifications.unreadCount, isAuthenticated ? {} : 'skip');
  const badge = formatUnreadBadge(unreadCount ?? 0);

  return (
    <NativeTabs
      backgroundColor={background}
      indicatorColor={surfaceSecondary}
      tintColor={accent}
      iconColor={{ default: muted, selected: accent }}
      labelStyle={{
        default: { color: muted },
        selected: { color: foreground },
      }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Katalog</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: 'square.grid.2x2', selected: 'square.grid.2x2.fill' }}
          md="grid_view"
        />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="rezervacije">
        <NativeTabs.Trigger.Label>Rezervacije</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="calendar" md="calendar_month" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="aktivno">
        <NativeTabs.Trigger.Label>Aktivno</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'clock', selected: 'clock.fill' }} md="schedule" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="obavestenja">
        <NativeTabs.Trigger.Label>Obaveštenja</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: 'bell', selected: 'bell.fill' }}
          md="notifications"
        />
        <NativeTabs.Trigger.Badge hidden={badge === null}>{badge ?? ''}</NativeTabs.Trigger.Badge>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="profil">
        <NativeTabs.Trigger.Label>Profil</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'person', selected: 'person.fill' }} md="person" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
