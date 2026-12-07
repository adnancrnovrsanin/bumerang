import { useLocalSearchParams, type ErrorBoundaryProps } from 'expo-router';
import type { JSX } from 'react';

import { RouteErrorView } from '@/components/kinds/reservation-kinds';
import { ReservationDetailScreen } from '@/features/reservations/reservation-detail-screen';

/** Route entry for the upcoming reservation detail screen at `/rezervacije/[id]`. */
export default function ReservationDetailRoute(): JSX.Element {
  const params = useLocalSearchParams<{ id: string }>();

  return <ReservationDetailScreen rentalId={params.id ?? ''} />;
}

/** Route-level recovery UI shown when rendering or subscribing fails unexpectedly. */
export function ErrorBoundary({ retry }: ErrorBoundaryProps): JSX.Element {
  return (
    <RouteErrorView
      title="Nije moguće učitati detalje rezervacije."
      fallbackLabel="Moje rezervacije"
      fallbackHref="/rezervacije"
      onRetry={() => void retry()}
    />
  );
}
