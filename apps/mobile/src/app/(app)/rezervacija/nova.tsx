import { router, useLocalSearchParams, type ErrorBoundaryProps } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Button, useThemeColor } from 'heroui-native';
import { EmptyState } from 'heroui-native-pro';
import type { JSX } from 'react';
import { View } from 'react-native';

import { RouteErrorView } from '@/components/kinds/reservation-kinds';

/** Route entry for the M8 create reservation screen at `/rezervacija/nova`. */
export default function NewReservationRoute(): JSX.Element {
  const params = useLocalSearchParams<{
    equipmentId?: string;
    day?: string;
    startHour?: string;
    endHour?: string;
  }>();
  const defaultForeground = useThemeColor('default-foreground');

  return (
    <View className="flex-1 items-center justify-center bg-background px-6">
      <EmptyState className="w-full max-w-md">
        <EmptyState.Header>
          <EmptyState.Media variant="icon">
            <SymbolView
              name={{ ios: 'calendar', android: 'calendar_month', web: 'calendar_month' }}
              size={22}
              tintColor={defaultForeground}
            />
          </EmptyState.Media>
          <EmptyState.Title>Nova rezervacija</EmptyState.Title>
          <EmptyState.Description>
            {params.equipmentId
              ? 'Ekran za izbor termina i potvrdu rezervacije je u pripremi.'
              : 'Izaberi opremu iz kataloga pre kreiranja rezervacije.'}
          </EmptyState.Description>
        </EmptyState.Header>
        <EmptyState.Content>
          <Button variant="outline" onPress={() => router.navigate('/')}>
            <Button.Label>Nazad na katalog</Button.Label>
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
      title="Nije moguće učitati rezervaciju."
      fallbackLabel="Nazad na katalog"
      fallbackHref="/"
      onRetry={() => void retry()}
    />
  );
}
