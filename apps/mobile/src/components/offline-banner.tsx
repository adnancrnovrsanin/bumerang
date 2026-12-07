import { Alert } from 'heroui-native';
import type { JSX } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useConnectionStatus } from '@/lib/connection-gate';

/** Persistent global warning banner shown across all routes when disconnected. */
export function OfflineBanner(): JSX.Element | null {
  const { showOfflineBanner } = useConnectionStatus();
  const insets = useSafeAreaInsets();

  if (!showOfflineBanner) {
    return null;
  }

  return (
    <View className="bg-background px-4 pb-2" style={{ paddingTop: insets.top + 8 }}>
      <Alert status="warning">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>Nema veze sa serverom.</Alert.Title>
          <Alert.Description>Akcije čuvanja su privremeno blokirane.</Alert.Description>
        </Alert.Content>
      </Alert>
    </View>
  );
}
