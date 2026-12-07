import { router, useLocalSearchParams, type ErrorBoundaryProps } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Button, useThemeColor } from 'heroui-native';
import { EmptyState } from 'heroui-native-pro';
import type { JSX } from 'react';
import { View } from 'react-native';

import { EquipmentDetailScreen } from '@/features/catalog/equipment-detail-screen';

/** Route entry for the M7 equipment detail screen at `/oprema/[id]`. */
export default function EquipmentDetailRoute(): JSX.Element {
  const params = useLocalSearchParams<{
    id: string;
    day?: string;
    startHour?: string;
    endHour?: string;
  }>();

  return <EquipmentDetailScreen equipmentId={params.id ?? ''} rawParams={params} />;
}

/** Route-level recovery UI shown when rendering or subscribing fails unexpectedly. */
export function ErrorBoundary({ retry }: ErrorBoundaryProps): JSX.Element {
  const dangerColor = useThemeColor('danger');

  return (
    <View className="flex-1 items-center justify-center bg-background px-6">
      <EmptyState className="w-full max-w-md">
        <EmptyState.Header>
          <EmptyState.Media variant="icon">
            <SymbolView
              name={{ ios: 'exclamationmark.triangle', android: 'warning', web: 'warning' }}
              size={22}
              tintColor={dangerColor}
            />
          </EmptyState.Media>
          <EmptyState.Title>Nije moguće učitati detalje opreme.</EmptyState.Title>
          <EmptyState.Description>Proveri internet vezu i pokušaj ponovo.</EmptyState.Description>
        </EmptyState.Header>
        <EmptyState.Content className="w-full gap-2.5">
          <Button className="w-full max-w-xs" onPress={() => void retry()}>
            <Button.Label>Pokušaj ponovo</Button.Label>
          </Button>
          <Button
            className="w-full max-w-xs"
            variant="ghost"
            onPress={() => router.navigate('/')}>
            <Button.Label>Nazad na katalog</Button.Label>
          </Button>
        </EmptyState.Content>
      </EmptyState>
    </View>
  );
}
