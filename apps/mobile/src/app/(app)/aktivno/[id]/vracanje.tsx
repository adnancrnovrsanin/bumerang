import { useLocalSearchParams, type ErrorBoundaryProps } from 'expo-router';
import type { JSX } from 'react';

import { RouteErrorView } from '@/components/kinds/reservation-kinds';
import { ReturnFlowScreen } from '@/features/rentals/return-flow-screen';

/** Route entry for the three-step return flow at `/aktivno/[id]/vracanje`. */
export default function ReturnFlowRoute(): JSX.Element {
  const params = useLocalSearchParams<{ id: string }>();

  return <ReturnFlowScreen rentalId={params.id ?? ''} />;
}

/** Route-level recovery UI shown when rendering or subscribing fails unexpectedly. */
export function ErrorBoundary({ retry }: ErrorBoundaryProps): JSX.Element {
  return (
    <RouteErrorView
      title="Nije moguće učitati vraćanje."
      fallbackLabel="Aktivno"
      fallbackHref="/aktivno"
      onRetry={() => void retry()}
    />
  );
}
