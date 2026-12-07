import { useLocalSearchParams, type ErrorBoundaryProps } from 'expo-router';
import type { JSX } from 'react';

import { RouteErrorView } from '@/components/kinds/reservation-kinds';
import { BookingConfirmationScreen } from '@/features/reservations/booking-confirmation-screen';

/** Route entry for the reservation confirmation screen at `/rezervacija/potvrda/[id]`. */
export default function ReservationConfirmationRoute(): JSX.Element {
  const params = useLocalSearchParams<{ id?: string }>();

  return <BookingConfirmationScreen rentalId={params.id ?? ''} />;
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
