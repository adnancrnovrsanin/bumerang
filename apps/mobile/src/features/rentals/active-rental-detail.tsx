import type { api } from '@bumerang/backend/convex/_generated/api';
import { formatDinars, formatDuration } from '@bumerang/backend/convex/lib/pricing';
import { activeRentalSnapshot } from '@bumerang/backend/convex/lib/rentalLifecycle';
import {
  belgradeDayStart,
  formatBelgradeShortDay,
  formatBelgradeTime,
  formatBelgradeTimeRange,
} from '@bumerang/backend/convex/lib/time';
import type { FunctionReturnType } from 'convex/server';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Alert, Button, Chip, ListGroup, Separator, Typography, useThemeColor } from 'heroui-native';
import { NumberValue } from 'heroui-native-pro';
import type { JSX } from 'react';
import { View } from 'react-native';

export type ActiveRentalItem = FunctionReturnType<typeof api.rentals.listActive>[number];

/** Compact status chip for an active rental (`U toku` or `Kasni`). */
export function ActiveRentalStatusChip({ isOverdue }: { isOverdue: boolean }): JSX.Element {
  const [successSoftForeground, dangerSoftForeground] = useThemeColor([
    'success-soft-foreground',
    'danger-soft-foreground',
  ]);

  return (
    <Chip
      size="sm"
      variant="soft"
      color={isOverdue ? 'danger' : 'success'}
      className="self-start"
      animation="disable-all">
      <SymbolView
        name={
          isOverdue
            ? { ios: 'exclamationmark.triangle', android: 'warning', web: 'warning' }
            : { ios: 'clock', android: 'schedule', web: 'schedule' }
        }
        size={12}
        tintColor={isOverdue ? dangerSoftForeground : successSoftForeground}
      />
      <Chip.Label>{isOverdue ? 'Kasni' : 'U toku'}</Chip.Label>
    </Chip>
  );
}

/**
 * Shared live detail view for an Aktivno rental, rendered both inline in the Aktivno tab
 * (when there is one active rental) and on `/aktivno/[id]`.
 */
export function ActiveRentalDetail({
  rental,
  serverNow,
  showTitle,
}: {
  rental: ActiveRentalItem;
  serverNow: number;
  showTitle: boolean;
}): JSX.Element {
  const snapshot = activeRentalSnapshot(rental, serverNow);
  const durationText = formatDuration(snapshot.minutes);
  const amountAccessibilityText = formatDinars(snapshot.amount);
  const subtitle = `Rezervisano ${formatBelgradeTimeRange(rental.reservedStart, rental.reservedEnd)} · ${formatDinars(rental.pricePerHour)}/h`;

  const pickupTimeText = formatBelgradeTime(rental.actualStart);
  const pickupDisplay =
    belgradeDayStart(rental.actualStart) === belgradeDayStart(serverNow)
      ? pickupTimeText
      : `${formatBelgradeShortDay(rental.actualStart)}, ${pickupTimeText}`;

  const reservedEndTimeText = formatBelgradeTime(rental.reservedEnd);
  const reservedEndDisplay = snapshot.isOverdue
    ? `${reservedEndTimeText} · prošao`
    : `${reservedEndTimeText} · još ${formatDuration(snapshot.minutesLeft)}`;

  return (
    <View className="gap-4">
      <View className="gap-2">
        {showTitle ? (
          <Typography type="h3" accessibilityRole="header">
            {rental.equipmentName}
          </Typography>
        ) : null}
        <Typography type="body-sm" color="muted" className="tabular-nums">
          {subtitle}
        </Typography>
        <ActiveRentalStatusChip isOverdue={snapshot.isOverdue} />
      </View>

      {snapshot.isOverdue ? (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{`Kasniš ${formatDuration(snapshot.overdueMinutes)}.`}</Alert.Title>
            <Alert.Description>Obračun teče dok ne vratiš opremu.</Alert.Description>
          </Alert.Content>
        </Alert>
      ) : null}

      <View className="flex-row gap-3">
        <View
          accessible
          accessibilityLabel={`Trajanje: ${durationText}`}
          className="flex-1 gap-1 rounded-2xl bg-surface-secondary p-3">
          <Typography type="body-sm" color="muted">
            Trajanje
          </Typography>
          <Typography type="body" className="text-xl font-semibold tabular-nums">
            {durationText}
          </Typography>
        </View>

        <View
          accessible
          accessibilityLabel={`Trenutni iznos: ${amountAccessibilityText}`}
          className="flex-1 gap-1 rounded-2xl bg-surface-secondary p-3">
          <Typography type="body-sm" color="muted">
            Trenutni iznos
          </Typography>
          <NumberValue
            value={snapshot.amount}
            locale="sr-Latn-RS"
            maximumFractionDigits={0}
            classNames={{ value: 'text-xl font-semibold text-foreground' }}>
            <NumberValue.Value />
            <NumberValue.Suffix className="text-sm font-medium text-muted"> din</NumberValue.Suffix>
          </NumberValue>
        </View>
      </View>

      <Typography type="body-sm" color="muted">
        Trenutni iznos je onoliko koliko bi platio da opremu vratiš sada.
      </Typography>

      <ListGroup>
        <ListGroup.Item
          disabled
          accessible
          accessibilityLabel={`Preuzeto: ${pickupDisplay}`}>
          <ListGroup.ItemContent>
            <ListGroup.ItemTitle>Preuzeto</ListGroup.ItemTitle>
          </ListGroup.ItemContent>
          <ListGroup.ItemSuffix>
            <Typography type="body-sm" weight="medium" className="tabular-nums">
              {pickupDisplay}
            </Typography>
          </ListGroup.ItemSuffix>
        </ListGroup.Item>
        <Separator className="mx-4" />
        <ListGroup.Item
          disabled
          accessible
          accessibilityLabel={`Rezervisan kraj: ${reservedEndDisplay}`}>
          <ListGroup.ItemContent>
            <ListGroup.ItemTitle>Rezervisan kraj</ListGroup.ItemTitle>
          </ListGroup.ItemContent>
          <ListGroup.ItemSuffix>
            <Typography
              type="body-sm"
              weight="medium"
              className={`tabular-nums ${snapshot.isOverdue ? 'text-danger' : ''}`}>
              {reservedEndDisplay}
            </Typography>
          </ListGroup.ItemSuffix>
        </ListGroup.Item>
      </ListGroup>

      <View className="gap-2.5">
        <Button
          variant="primary"
          onPress={() =>
            router.push({
              pathname: '/aktivno/[id]/vracanje',
              params: { id: rental.rentalId },
            })
          }>
          <Button.Label>Vrati opremu</Button.Label>
        </Button>
        {!snapshot.isOverdue ? (
          <Button
            variant="outline"
            onPress={() =>
              router.push({
                pathname: '/aktivno/[id]/produzenje',
                params: { id: rental.rentalId },
              })
            }>
            <Button.Label>Produži</Button.Label>
          </Button>
        ) : null}
        <Button
          variant="ghost"
          onPress={() =>
            router.push({
              pathname: '/aktivno/[id]/prijava',
              params: { id: rental.rentalId },
            })
          }>
          <Button.Label>Prijavi problem</Button.Label>
        </Button>
      </View>
    </View>
  );
}
