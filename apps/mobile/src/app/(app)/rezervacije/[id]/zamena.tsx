import { router, useLocalSearchParams, type ErrorBoundaryProps } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Button, useThemeColor } from 'heroui-native';
import { EmptyState } from 'heroui-native-pro';
import type { JSX } from 'react';
import { View } from 'react-native';

import { RouteErrorView } from '@/components/kinds/reservation-kinds';

/** Route entry for the swap equipment unit screen at `/rezervacije/[id]/zamena`. */
export default function SwapEquipmentRoute(): JSX.Element {
  const params = useLocalSearchParams<{ id: string }>();
  const defaultForeground = useThemeColor('default-foreground');

  return (
    <View className="flex-1 items-center justify-center bg-background px-6">
      <EmptyState className="w-full max-w-md">
        <EmptyState.Header>
          <EmptyState.Media variant="icon">
            <SymbolView
              name={{
                ios: 'arrow.triangle.2.circlepath',
                android: 'swap_horiz',
                web: 'swap_horiz',
              }}
              size={22}
              tintColor={defaultForeground}
            />
          </EmptyState.Media>
          <EmptyState.Title>Zamena primerka</EmptyState.Title>
          <EmptyState.Description>
            {params.id
              ? 'Izbor zamenskog primerka biće dostupan u sledećem koraku.'
              : 'Rezervacija nije pronađena.'}
          </EmptyState.Description>
        </EmptyState.Header>
        <EmptyState.Content>
          <Button variant="outline" onPress={() => router.navigate('/rezervacije')}>
            <Button.Label>Nazad na rezervacije</Button.Label>
          </Button>
        </EmptyState.Content>
      </EmptyState>
    </View>
  );
}

/** Route-level recovery UI shown when rendering or subscribing fails unexpectedly. */
export function ErrorBoundary({ retry }: ErrorBoundaryProps): JSX.Element {
  return (
    <RouteErrorView
      title="Nije moguće učitati zamenu primerka."
      fallbackLabel="Nazad na rezervacije"
      fallbackHref="/rezervacije"
      onRetry={() => void retry()}
    />
  );
}
