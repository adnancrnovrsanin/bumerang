import { useLocalSearchParams, type ErrorBoundaryProps } from 'expo-router';
import type { JSX } from 'react';

import { RouteErrorView } from '@/components/kinds/reservation-kinds';
import { PickupScannerScreen } from '@/features/rentals/pickup-scanner-screen';

/** Route entry for the QR pickup scanner modal at `/rezervacije/[id]/preuzimanje`. */
export default function PickupScannerRoute(): JSX.Element {
  const params = useLocalSearchParams<{ id: string }>();

  return <PickupScannerScreen rentalId={params.id ?? ''} />;
}

/** Route-level recovery UI shown when rendering or subscribing fails unexpectedly. */
export function ErrorBoundary({ retry }: ErrorBoundaryProps): JSX.Element {
  return (
    <RouteErrorView
      title="Nije moguće otvoriti skener."
      fallbackLabel="Moje rezervacije"
      fallbackHref="/rezervacije"
      onRetry={() => void retry()}
    />
  );
}
