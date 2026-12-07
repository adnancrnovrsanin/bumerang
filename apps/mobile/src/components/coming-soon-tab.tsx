import { router } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { Button, useThemeColor } from 'heroui-native';
import { EmptyState } from 'heroui-native-pro';
import type { JSX } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Reusable Serbian placeholder view for upcoming bottom-tab sections. */
export function ComingSoonTab({
  title,
  description,
  icon = { ios: 'clock', android: 'schedule', web: 'schedule' },
}: {
  title: string;
  description: string;
  icon?: SymbolViewProps['name'];
}): JSX.Element {
  const defaultForeground = useThemeColor('default-foreground');
  const insets = useSafeAreaInsets();

  return (
    <View
      className="flex-1 items-center justify-center bg-background px-6"
      style={{ paddingTop: insets.top }}>
      <EmptyState className="w-full max-w-md">
        <EmptyState.Header>
          <EmptyState.Media variant="icon">
            <SymbolView name={icon} size={22} tintColor={defaultForeground} />
          </EmptyState.Media>
          <EmptyState.Title>{title}</EmptyState.Title>
          <EmptyState.Description>{description}</EmptyState.Description>
        </EmptyState.Header>
        <EmptyState.Content>
          <Button variant="outline" onPress={() => router.navigate('/')}>
            <Button.Label>Idi na katalog</Button.Label>
          </Button>
        </EmptyState.Content>
      </EmptyState>
    </View>
  );
}
