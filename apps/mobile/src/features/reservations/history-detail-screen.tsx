import { api } from '@bumerang/backend/convex/_generated/api';
import { formatDinars, formatDuration, startedMinutes } from '@bumerang/backend/convex/lib/pricing';
import {
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
} from '@bumerang/backend/convex/lib/rentalMeta';
import {
  formatBelgradeDate,
  formatBelgradeDateTime,
  formatBelgradeTimeRange,
} from '@bumerang/backend/convex/lib/time';
import { useQuery } from 'convex/react';
import { Image } from 'expo-image';
import { router, Stack } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import {
  Button,
  Card,
  Chip,
  Dialog,
  PressableFeedback,
  Separator,
  SkeletonGroup,
  Typography,
  useThemeColor,
} from 'heroui-native';
import { EmptyState } from 'heroui-native-pro';
import { useState, type JSX } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EquipmentPhoto, EquipmentTypeChip } from '@/components/kinds/equipment-kinds';
import { DetailRow, ReservationStatusChip } from '@/components/kinds/reservation-kinds';
import { formatReservationTermRange } from '@/lib/belgrade-date';

const SKELETON_DETAIL_ROWS = [0, 1, 2, 3, 4, 5, 6] as const;

function HistoryDetailSkeleton({ bottomInset }: { bottomInset: number }): JSX.Element {
  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: 'Detalj iznajmljivanja' }} />
      <ScrollView
        className="flex-1"
        contentContainerClassName="px-4 pt-4 pb-6"
        contentInsetAdjustmentBehavior="automatic">
        <View
          accessible
          accessibilityState={{ busy: true }}
          accessibilityLabel="Učitavanje detalja iznajmljivanja">
          <SkeletonGroup isLoading isSkeletonOnly className="gap-4">
            <Card>
              <Card.Body className="gap-3.5">
                <View className="flex-row items-start gap-3.5">
                  <SkeletonGroup.Item className="h-16 w-16 rounded-xl" />
                  <View className="min-w-0 flex-1 gap-2">
                    <SkeletonGroup.Item className="h-5 w-4/5 rounded-md" />
                    <View className="flex-row gap-2">
                      <SkeletonGroup.Item className="h-6 w-20 rounded-full" />
                      <SkeletonGroup.Item className="h-6 w-24 rounded-full" />
                      <SkeletonGroup.Item className="h-6 w-20 rounded-full" />
                    </View>
                  </View>
                </View>

                <Separator />

                <View className="gap-1">
                  {SKELETON_DETAIL_ROWS.map((row) => (
                    <View key={row} className="flex-row items-center justify-between gap-4 py-1">
                      <SkeletonGroup.Item className="h-4 w-24 rounded-md" />
                      <SkeletonGroup.Item className="h-4 w-36 rounded-md" />
                    </View>
                  ))}
                </View>
              </Card.Body>
            </Card>
          </SkeletonGroup>
        </View>
      </ScrollView>
      <View
        className="border-t border-border bg-surface px-4 pt-3"
        style={{ paddingBottom: Math.max(bottomInset, 16) }}>
        <SkeletonGroup isLoading isSkeletonOnly>
          <SkeletonGroup.Item className="h-12 w-full rounded-xl" />
        </SkeletonGroup>
      </View>
    </View>
  );
}

/**
 * M14 history detail screen (`/istorija/[id]`) for settled rentals (`completed` and `closed`),
 * showing billing breakdown, return photos or admin close note, and entry to problem reporting.
 */
export function HistoryDetailScreen({ rentalId }: { rentalId: string }): JSX.Element {
  const insets = useSafeAreaInsets();
  const defaultForeground = useThemeColor('default-foreground');
  const [selectedPhoto, setSelectedPhoto] = useState<{ url: string; index: number } | null>(null);

  const detail = useQuery(api.reservations.getHistoryDetail, { rentalId });

  if (detail === undefined) {
    return <HistoryDetailSkeleton bottomInset={insets.bottom} />;
  }

  if (detail === null) {
    return (
      <View className="flex-1 items-center justify-center bg-background px-6">
        <Stack.Screen options={{ title: 'Iznajmljivanje nije pronađeno' }} />
        <EmptyState className="w-full max-w-md">
          <EmptyState.Header>
            <EmptyState.Media variant="icon">
              <SymbolView
                name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }}
                size={22}
                tintColor={defaultForeground}
              />
            </EmptyState.Media>
            <EmptyState.Title>Iznajmljivanje nije pronađeno</EmptyState.Title>
            <EmptyState.Description>
              Traženo iznajmljivanje ne postoji ili mu nemaš pristup.
            </EmptyState.Description>
          </EmptyState.Header>
          <EmptyState.Content>
            <Button variant="outline" onPress={() => router.dismissTo('/rezervacije')}>
              <Button.Label>Istorija</Button.Label>
            </Button>
          </EmptyState.Content>
        </EmptyState>
      </View>
    );
  }

  const paymentSummary =
    detail.paymentStatus === 'paid' && detail.paymentMethod !== undefined
      ? `${PAYMENT_METHOD_LABELS[detail.paymentMethod]}${
          detail.paidAt !== undefined ? `, ${formatBelgradeDateTime(detail.paidAt)}` : ''
        }`
      : null;

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: detail.equipmentName }} />
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-4 px-4 pt-4 pb-6"
        contentInsetAdjustmentBehavior="automatic">
        <Card>
          <Card.Body className="gap-3.5">
            <View className="flex-row items-start gap-3.5">
              <EquipmentPhoto
                photoUrl={detail.equipmentPhotoUrl}
                type={detail.equipmentType}
                aspectClassName="h-16 w-16 shrink-0"
                iconSize={24}
                accessibilityLabel={
                  detail.equipmentPhotoUrl ? detail.equipmentName : 'Fotografija nije dostupna'
                }
              />
              <View className="min-w-0 flex-1 gap-2">
                <Typography type="body" weight="semibold" numberOfLines={2}>
                  {detail.equipmentName}
                </Typography>
                <View className="flex-row flex-wrap items-center gap-2">
                  <EquipmentTypeChip type={detail.equipmentType} />
                  <ReservationStatusChip state={detail.state} />
                  <Chip
                    size="sm"
                    variant="soft"
                    color={detail.paymentStatus === 'paid' ? 'success' : 'warning'}
                    animation="disable-all">
                    <Chip.Label>{PAYMENT_STATUS_LABELS[detail.paymentStatus]}</Chip.Label>
                  </Chip>
                </View>
              </View>
            </View>

            <Separator />

            <View className="gap-1">
              <DetailRow
                label="Zaključana cena"
                value={`${formatDinars(detail.pricePerHour)}/h`}
                valueClassName="tabular-nums"
              />
              <DetailRow
                label="Rezervisani termin"
                value={formatReservationTermRange(detail.reservedStart, detail.reservedEnd)}
                valueClassName="tabular-nums"
              />
              <DetailRow
                label="Stvarno vreme"
                value={`${formatBelgradeDate(detail.actualStart)} · ${formatBelgradeTimeRange(detail.actualStart, detail.actualEnd)}`}
                valueClassName="tabular-nums"
              />
              <DetailRow
                label="Trajanje"
                value={formatDuration(startedMinutes(detail.actualStart, detail.actualEnd))}
                valueClassName="tabular-nums"
              />
              <DetailRow
                label="Konačan iznos"
                value={formatDinars(detail.amount)}
                valueClassName="tabular-nums font-semibold"
              />
              <DetailRow
                label="Poziv na broj"
                value={detail.referenceNumber}
                valueClassName="font-mono tabular-nums"
              />
              {paymentSummary !== null ? (
                <DetailRow
                  label="Plaćanje"
                  value={paymentSummary}
                  valueClassName="tabular-nums"
                />
              ) : null}
            </View>
          </Card.Body>
        </Card>

        {detail.state === 'completed' ? (
          <View className="gap-2.5">
            <Typography type="h3" accessibilityRole="header">
              Fotografije sa vraćanja
            </Typography>
            {detail.returnPhotoUrls.length === 0 ? (
              <Typography type="body-sm" color="muted">
                Nema fotografija sa vraćanja.
              </Typography>
            ) : (
              <View className="flex-row flex-wrap gap-2.5">
                {detail.returnPhotoUrls.map((url, index) => (
                  <PressableFeedback
                    key={url}
                    accessible
                    accessibilityRole="button"
                    accessibilityLabel={`Fotografija sa vraćanja ${index + 1} od ${detail.returnPhotoUrls.length}`}
                    accessibilityHint="Otvara uvećanu fotografiju"
                    onPress={() => setSelectedPhoto({ url, index })}
                    className="aspect-square w-[31%] rounded-2xl">
                    <View
                      className="flex-1 overflow-hidden rounded-2xl bg-surface-secondary"
                      accessibilityElementsHidden
                      importantForAccessibility="no-hide-descendants">
                      <Image
                        source={{ uri: url }}
                        contentFit="cover"
                        style={StyleSheet.absoluteFill}
                      />
                    </View>
                  </PressableFeedback>
                ))}
              </View>
            )}
          </View>
        ) : (
          <View className="gap-2.5">
            <Typography type="h3" accessibilityRole="header">
              Napomena administratora
            </Typography>
            <Card>
              <Card.Body className="gap-2">
                <Typography type="body">{detail.closeNote?.trim() || 'Bez napomene'}</Typography>
                {detail.closedByName !== null ? (
                  <Typography type="body-sm" color="muted">
                    {`Zatvorio: ${detail.closedByName}`}
                  </Typography>
                ) : null}
              </Card.Body>
            </Card>
          </View>
        )}

        <Typography type="body-sm" color="muted">
          Uočio si problem tek posle vraćanja? I sada možeš da ga prijaviš.
        </Typography>
      </ScrollView>

      <View
        className="border-t border-border bg-surface px-4 pt-3"
        style={{ paddingBottom: Math.max(insets.bottom, 16) }}>
        <Button
          size="lg"
          variant="outline"
          onPress={() =>
            router.push({
              pathname: '/istorija/[id]/prijava',
              params: { id: detail.rentalId },
            })
          }>
          <Button.Label>Prijavi problem</Button.Label>
        </Button>
      </View>

      <Dialog
        isOpen={selectedPhoto !== null}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedPhoto(null);
          }
        }}>
        {selectedPhoto !== null ? (
          <Dialog.Portal>
            <Dialog.Overlay />
            <Dialog.Content className="w-full max-w-lg self-center gap-3">
              <View className="flex-row items-center justify-between gap-3">
                <Dialog.Title>
                  {`Fotografija ${selectedPhoto.index + 1} od ${detail.returnPhotoUrls.length}`}
                </Dialog.Title>
                <Dialog.Close aria-label="Zatvori fotografiju" />
              </View>
              <View className="aspect-[3/4] w-full overflow-hidden rounded-2xl bg-surface-secondary">
                <Image
                  source={{ uri: selectedPhoto.url }}
                  contentFit="contain"
                  style={StyleSheet.absoluteFill}
                  accessible
                  accessibilityRole="image"
                  accessibilityLabel={`Fotografija sa vraćanja ${selectedPhoto.index + 1} od ${detail.returnPhotoUrls.length}`}
                />
              </View>
            </Dialog.Content>
          </Dialog.Portal>
        ) : null}
      </Dialog>
    </View>
  );
}
