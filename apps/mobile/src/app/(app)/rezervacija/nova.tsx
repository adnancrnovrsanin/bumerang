import { useLocalSearchParams, type ErrorBoundaryProps } from 'expo-router';
import type { JSX } from 'react';

import { RouteErrorView } from '@/components/kinds/reservation-kinds';
import { BookingScreen } from '@/features/reservations/booking-screen';

/** Route entry for the M8 create reservation screen at `/rezervacija/nova`. */
export default function NewReservationRoute(): JSX.Element {
  const params = useLocalSearchParams<{
    equipmentId?: string;
    day?: string;
    startHour?: string;
    endHour?: string;
  }>();

  return <BookingScreen rawParams={params} />;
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
