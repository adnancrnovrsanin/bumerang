import { useLocalSearchParams, type ErrorBoundaryProps } from 'expo-router';
import type { JSX } from 'react';

import { RouteErrorView } from '@/components/kinds/reservation-kinds';
import { SwapEquipmentScreen } from '@/features/reservations/swap-equipment-screen';

/** Route entry for the M9 equipment swap screen at `/rezervacije/[id]/zamena`. */
export default function SwapEquipmentRoute(): JSX.Element {
  const params = useLocalSearchParams<{ id: string }>();

  return <SwapEquipmentScreen rentalId={params.id ?? ''} />;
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
