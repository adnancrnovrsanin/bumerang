import { useLocalSearchParams, type ErrorBoundaryProps } from 'expo-router';
import type { JSX } from 'react';

import { RouteErrorView } from '@/components/kinds/reservation-kinds';
import { ActiveRentalScreen } from '@/features/rentals/active-rental-screen';

/** Route entry for the active rental detail screen at `/aktivno/[id]`. */
export default function ActiveRentalRoute(): JSX.Element {
  const params = useLocalSearchParams<{ id: string }>();

  return <ActiveRentalScreen rentalId={params.id ?? ''} />;
}

/** Route-level recovery UI shown when rendering or subscribing fails unexpectedly. */
export function ErrorBoundary({ retry }: ErrorBoundaryProps): JSX.Element {
  return (
    <RouteErrorView
      title="Nije moguće učitati iznajmljivanje."
      fallbackLabel="Aktivno"
      fallbackHref="/aktivno"
      onRetry={() => void retry()}
    />
  );
}
