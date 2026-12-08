import type { ErrorBoundaryProps } from 'expo-router';
import type { JSX } from 'react';

import { RouteErrorView } from '@/components/kinds/reservation-kinds';
import { NotificationsScreen } from '@/features/notifications/notifications-screen';

/** M10 notifications tab screen. */
export default function NotificationsTabScreen(): JSX.Element {
  return <NotificationsScreen />;
}

/** Route-level recovery UI shown when rendering or subscribing fails unexpectedly. */
export function ErrorBoundary({ retry }: ErrorBoundaryProps): JSX.Element {
  return (
    <RouteErrorView
      title="Nije moguće učitati obaveštenja."
      fallbackLabel="Katalog"
      fallbackHref="/"
      onRetry={() => void retry()}
    />
  );
}
