import { useLocalSearchParams, type ErrorBoundaryProps } from 'expo-router';
import type { JSX } from 'react';

import { RouteErrorView } from '@/components/kinds/reservation-kinds';
import { ExtensionSheetScreen } from '@/features/rentals/extension-sheet-screen';

/** Form-sheet route for extending an active rental at `/aktivno/[id]/produzenje`. */
export default function ExtensionSheetRoute(): JSX.Element {
  const params = useLocalSearchParams<{ id: string }>();

  return <ExtensionSheetScreen rentalId={params.id ?? ''} />;
}

/** Route-level recovery UI shown when rendering or subscribing fails unexpectedly. */
export function ErrorBoundary({ retry }: ErrorBoundaryProps): JSX.Element {
  return (
    <RouteErrorView
      title="Nije moguće učitati produženje."
      fallbackLabel="Aktivno"
      fallbackHref="/aktivno"
      onRetry={() => void retry()}
    />
  );
}
