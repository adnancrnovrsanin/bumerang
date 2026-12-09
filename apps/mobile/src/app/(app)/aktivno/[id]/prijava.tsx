import { useLocalSearchParams, type ErrorBoundaryProps } from 'expo-router';
import type { JSX } from 'react';

import { RouteErrorView } from '@/components/kinds/reservation-kinds';
import { ProblemReportScreen } from '@/features/rentals/problem-report-screen';

/** Route entry for filing a problem report from an active rental at `/aktivno/[id]/prijava`. */
export default function ProblemReportRoute(): JSX.Element {
  const params = useLocalSearchParams<{ id: string }>();

  return <ProblemReportScreen rentalId={params.id ?? ''} />;
}

/** Route-level recovery UI shown when rendering or navigating fails unexpectedly. */
export function ErrorBoundary({ retry }: ErrorBoundaryProps): JSX.Element {
  return (
    <RouteErrorView
      title="Nije moguće otvoriti prijavu problema."
      fallbackLabel="Aktivno"
      fallbackHref="/aktivno"
      onRetry={() => void retry()}
    />
  );
}
