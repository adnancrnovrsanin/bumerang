import type { ErrorBoundaryProps } from 'expo-router';
import type { JSX } from 'react';

import { RouteErrorView } from '@/components/kinds/reservation-kinds';
import { ActiveRentalsTabScreen } from '@/features/rentals/active-rentals-tab-screen';

/** Aktivno tab: active rentals list or inline detail when one rental is active. */
export default function ActiveRentalsTabRoute(): JSX.Element {
  return <ActiveRentalsTabScreen />;
}

/** Route-level recovery UI shown when rendering or subscribing fails unexpectedly. */
export function ErrorBoundary({ retry }: ErrorBoundaryProps): JSX.Element {
  return (
    <RouteErrorView
      title="Nije moguće učitati aktivna iznajmljivanja."
      fallbackLabel="Katalog"
      fallbackHref="/"
      onRetry={() => void retry()}
    />
  );
}
