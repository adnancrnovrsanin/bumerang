import { useLocalSearchParams, type ErrorBoundaryProps } from 'expo-router';
import type { JSX } from 'react';

import { RouteErrorView } from '@/components/kinds/reservation-kinds';
import { ProblemReportScreen } from '@/features/rentals/problem-report-screen';

/** Route entry for filing a pre-pickup camera-only problem report from `/rezervacije/[id]/prijava`. */
export default function ReservationProblemReportRoute(): JSX.Element {
  const params = useLocalSearchParams<{ id: string }>();

  return (
    <ProblemReportScreen
      rentalId={params.id ?? ''}
      cameraOnly
      contextNotice="Prijava pre preuzimanja te štiti od tuđe štete."
      fallbackHref="/rezervacije"
    />
  );
}

/** Route-level recovery UI shown when rendering or navigating fails unexpectedly. */
export function ErrorBoundary({ retry }: ErrorBoundaryProps): JSX.Element {
  return (
    <RouteErrorView
      title="Nije moguće otvoriti prijavu problema."
      fallbackLabel="Moje rezervacije"
      fallbackHref="/rezervacije"
      onRetry={() => void retry()}
    />
  );
}
