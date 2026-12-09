import { SymbolView } from 'expo-symbols';
import { Button, useThemeColor } from 'heroui-native';
import { EmptyState } from 'heroui-native-pro';
import type { JSX } from 'react';
import { View } from 'react-native';

import type { CameraAccess } from '@/features/rentals/use-camera-access';

/**
 * Shared empty-state prompt for camera permission recovery, routing either to the
 * OS permission prompt or system settings when `canAskAgain` is false.
 */
export function CameraPermissionView({
  message,
  access,
  onClose,
}: {
  message: string;
  access: CameraAccess;
  onClose?: () => void;
}): JSX.Element {
  const defaultForeground = useThemeColor('default-foreground');

  return (
    <View className="flex-1 items-center justify-center bg-background px-6">
      <EmptyState className="w-full max-w-md">
        <EmptyState.Header>
          <EmptyState.Media variant="icon">
            <SymbolView
              name={{ ios: 'camera', android: 'photo_camera', web: 'photo_camera' }}
              size={22}
              tintColor={defaultForeground}
            />
          </EmptyState.Media>
          <EmptyState.Title>{message}</EmptyState.Title>
        </EmptyState.Header>
        <EmptyState.Content className="w-full gap-2.5">
          <Button
            className="w-full max-w-xs"
            variant="primary"
            onPress={() => void access.request()}>
            <Button.Label>
              {access.canAskAgain ? 'Dozvoli pristup kameri' : 'Otvori podešavanja'}
            </Button.Label>
          </Button>
          {onClose ? (
            <Button className="w-full max-w-xs" variant="ghost" onPress={onClose}>
              <Button.Label>Zatvori</Button.Label>
            </Button>
          ) : null}
        </EmptyState.Content>
      </EmptyState>
    </View>
  );
}
