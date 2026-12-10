import { useLocalSearchParams, type ErrorBoundaryProps } from 'expo-router';
import type { JSX } from 'react';

import { RouteErrorView } from '@/components/kinds/reservation-kinds';
import { ProblemReportScreen } from '@/features/rentals/problem-report-screen';

/** Route entry for filing a problem report from a settled rental at `/istorija/[id]/prijava`. */
export default function HistoryProblemReportRoute(): JSX.Element {
  const params = useLocalSearchParams<{ id: string }>();

  return (
    <ProblemReportScreen
      rentalId={params.id ?? ''}
      cameraOnly={false}
      fallbackHref="/rezervacije"
    />
  );
}

/** Route-level recovery UI shown when rendering or navigating fails unexpectedly. */
export function ErrorBoundary({ retry }: ErrorBoundaryProps): JSX.Element {
  return (
    <RouteErrorView
      title="Nije moguće otvoriti prijavu problema."
      fallbackLabel="Istorija"
      fallbackHref="/rezervacije"
      onRetry={() => void retry()}
    />
  );
}
