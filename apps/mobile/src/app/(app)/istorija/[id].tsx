import { useLocalSearchParams, type ErrorBoundaryProps } from 'expo-router';
import type { JSX } from 'react';

import { RouteErrorView } from '@/components/kinds/reservation-kinds';
import { HistoryDetailScreen } from '@/features/reservations/history-detail-screen';

/** Route entry for the M14 settled rental history detail screen at `/istorija/[id]`. */
export default function HistoryDetailRoute(): JSX.Element {
  const params = useLocalSearchParams<{ id: string }>();

  return <HistoryDetailScreen rentalId={params.id ?? ''} />;
}

/** Route-level recovery UI shown when rendering or subscribing fails unexpectedly. */
export function ErrorBoundary({ retry }: ErrorBoundaryProps): JSX.Element {
  return (
    <RouteErrorView
      title="Nije moguće učitati detalje iznajmljivanja."
      fallbackLabel="Istorija"
      fallbackHref="/rezervacije"
      onRetry={() => void retry()}
    />
  );
}
