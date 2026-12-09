import { RENTAL_STATE_LABELS } from '@bumerang/backend/convex/lib/equipmentMeta';
import type { RentalState } from '@bumerang/backend/convex/lib/occupancy';
import { formatDinars } from '@bumerang/backend/convex/lib/pricing';
import { formatSignedPriceDelta } from '@bumerang/backend/convex/lib/reservationRules';
import { router } from 'expo-router';
import { SymbolView, type AndroidSymbol, type SFSymbol } from 'expo-symbols';
import { Button, Chip, Typography, useThemeColor } from 'heroui-native';
import { EmptyState } from 'heroui-native-pro';
import type { JSX } from 'react';
import { View } from 'react-native';

const RENTAL_STATE_CONFIG: Record<
  RentalState,
  {
    color: 'accent' | 'default' | 'success' | 'warning' | 'danger';
    symbol: { ios: SFSymbol; android: AndroidSymbol; web: AndroidSymbol };
    iconColorToken:
      | 'accent-soft-foreground'
      | 'success-soft-foreground'
      | 'muted'
      | 'danger-soft-foreground';
  }
> = {
  reserved: {
    color: 'accent',
    symbol: { ios: 'calendar', android: 'calendar_month', web: 'calendar_month' },
    iconColorToken: 'accent-soft-foreground',
  },
  active: {
    color: 'success',
    symbol: { ios: 'clock', android: 'schedule', web: 'schedule' },
    iconColorToken: 'success-soft-foreground',
  },
  completed: {
    color: 'default',
    symbol: { ios: 'checkmark.circle', android: 'check_circle', web: 'check_circle' },
    iconColorToken: 'muted',
  },
  closed: {
    color: 'default',
    symbol: { ios: 'checkmark.circle', android: 'check_circle', web: 'check_circle' },
    iconColorToken: 'muted',
  },
  cancelled: {
    color: 'danger',
    symbol: { ios: 'xmark.circle', android: 'cancel', web: 'cancel' },
    iconColorToken: 'danger-soft-foreground',
  },
  expired: {
    color: 'danger',
    symbol: { ios: 'clock.badge.exclamationmark', android: 'event_busy', web: 'event_busy' },
    iconColorToken: 'danger-soft-foreground',
  },
};

/** Soft status chip showing a reservation/rental icon and its Serbian label. */
export function ReservationStatusChip({
  state = 'reserved',
  size = 'sm',
}: {
  state?: RentalState;
  size?: 'sm' | 'md';
}): JSX.Element {
  const [accentSoftForeground, successSoftForeground, mutedColor, dangerSoftForeground] =
    useThemeColor([
      'accent-soft-foreground',
      'success-soft-foreground',
      'muted',
      'danger-soft-foreground',
    ]);

  const config = RENTAL_STATE_CONFIG[state];
  const tintMap = {
    'accent-soft-foreground': accentSoftForeground,
    'success-soft-foreground': successSoftForeground,
    muted: mutedColor,
    'danger-soft-foreground': dangerSoftForeground,
  } as const;

  return (
    <Chip variant="soft" color={config.color} size={size} animation="disable-all">
      <SymbolView
        name={config.symbol}
        size={size === 'sm' ? 12 : 14}
        tintColor={tintMap[config.iconColorToken]}
      />
      <Chip.Label>{RENTAL_STATE_LABELS[state]}</Chip.Label>
    </Chip>
  );
}

/** Formatted dinar amount using `tabular-nums` alignment. */
export function DinarAmount({
  amount,
  type = 'body',
  weight = 'semibold',
  color = 'default',
}: {
  amount: number;
  type?: 'body' | 'body-sm' | 'h3';
  weight?: 'normal' | 'medium' | 'semibold';
  color?: 'default' | 'muted';
}): JSX.Element {
  return (
    <Typography type={type} weight={weight} color={color} className="tabular-nums">
      {formatDinars(amount)}
    </Typography>
  );
}

/** Signed price difference label (`(+120)` / `(−120)`), hidden when delta is zero. */
export function PriceDeltaLabel({ delta }: { delta: number }): JSX.Element | null {
  const label = formatSignedPriceDelta(delta);
  if (!label) {
    return null;
  }

  return (
    <Typography
      type="body-sm"
      weight="semibold"
      className={`tabular-nums ${delta > 0 ? 'text-warning' : 'text-success'}`}>
      {label}
    </Typography>
  );
}

/** Single-focus-stop read-only key/value row with wrapping support for long values. */
export function DetailRow({
  label,
  value,
  valueClassName,
  accessibilityLabel,
}: {
  label: string;
  value: string;
  valueClassName?: string;
  accessibilityLabel?: string;
}): JSX.Element {
  return (
    <View
      accessible
      accessibilityLabel={accessibilityLabel ?? `${label}: ${value}`}
      className="flex-row items-start justify-between gap-4 py-1">
      <Typography type="body-sm" color="muted" className="shrink-0">
        {label}
      </Typography>
      <Typography
        type="body-sm"
        weight="medium"
        align="end"
        className={valueClassName ? `min-w-0 flex-1 ${valueClassName}` : 'min-w-0 flex-1'}>
        {value}
      </Typography>
    </View>
  );
}

/** Shared route-level ErrorBoundary recovery view with retry and safe fallback navigation. */
export function RouteErrorView({
  title,
  fallbackLabel,
  fallbackHref,
  onRetry,
}: {
  title: string;
  fallbackLabel: string;
  fallbackHref: '/' | '/rezervacije' | '/aktivno';
  onRetry: () => void;
}): JSX.Element {
  const dangerColor = useThemeColor('danger');

  return (
    <View className="flex-1 items-center justify-center bg-background px-6">
      <EmptyState className="w-full max-w-md">
        <EmptyState.Header>
          <EmptyState.Media variant="icon">
            <SymbolView
              name={{ ios: 'exclamationmark.triangle', android: 'warning', web: 'warning' }}
              size={22}
              tintColor={dangerColor}
            />
          </EmptyState.Media>
          <EmptyState.Title>{title}</EmptyState.Title>
          <EmptyState.Description>Proveri internet vezu i pokušaj ponovo.</EmptyState.Description>
        </EmptyState.Header>
        <EmptyState.Content className="w-full gap-2.5">
          <Button className="w-full max-w-xs" onPress={onRetry}>
            <Button.Label>Pokušaj ponovo</Button.Label>
          </Button>
          <Button
            className="w-full max-w-xs"
            variant="outline"
            onPress={() => router.navigate(fallbackHref)}>
            <Button.Label>{fallbackLabel}</Button.Label>
          </Button>
        </EmptyState.Content>
      </EmptyState>
    </View>
  );
}
