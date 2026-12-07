import { router, useLocalSearchParams, type ErrorBoundaryProps } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Button, useThemeColor } from 'heroui-native';
import { EmptyState } from 'heroui-native-pro';
import type { JSX } from 'react';
import { View } from 'react-native';

import { RouteErrorView } from '@/components/kinds/reservation-kinds';

/** Route entry for the reservation confirmation screen at `/rezervacija/potvrda/[id]`. */
export default function ReservationConfirmationRoute(): JSX.Element {
  const params = useLocalSearchParams<{ id: string }>();
  const successColor = useThemeColor('success');

  return (
    <View className="flex-1 items-center justify-center bg-background px-6">
      <EmptyState className="w-full max-w-md">
        <EmptyState.Header>
          <EmptyState.Media variant="icon">
            <SymbolView
              name={{ ios: 'checkmark.circle', android: 'check_circle', web: 'check_circle' }}
              size={22}
              tintColor={successColor}
            />
          </EmptyState.Media>
          <EmptyState.Title>Rezervacija potvrđena</EmptyState.Title>
          <EmptyState.Description>
            {params.id
              ? 'Detalji potvrde rezervacije biće prikazani ovde.'
              : 'Rezervacija nije pronađena.'}
          </EmptyState.Description>
        </EmptyState.Header>
        <EmptyState.Content>
          <Button variant="outline" onPress={() => router.replace('/rezervacije')}>
            <Button.Label>Moje rezervacije</Button.Label>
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
      title="Nije moguće učitati potvrdu rezervacije."
      fallbackLabel="Nazad na rezervacije"
      fallbackHref="/rezervacije"
      onRetry={() => void retry()}
    />
  );
}
