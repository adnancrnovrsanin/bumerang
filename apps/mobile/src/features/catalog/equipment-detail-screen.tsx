import { api } from '@bumerang/backend/convex/_generated/api';
import {
  buildHorizonDays,
  defaultSelectedDayStartMs,
  formatHour,
  isBelgradeDayStartInHorizon,
  parseDetailTermParams,
  type DaySlot,
} from '@bumerang/backend/convex/lib/availability';
import { addCalendarDays, RESERVATION_HORIZON_DAYS } from '@bumerang/backend/convex/lib/time';
import { useQuery } from 'convex/react';
import { router, Stack } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import {
  Alert,
  Button,
  Chip,
  Dialog,
  SkeletonGroup,
  Typography,
  useThemeColor,
} from 'heroui-native';
import { Calendar, EmptyState } from 'heroui-native-pro';
import { useMemo, useState, type JSX } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  DaySlotTile,
  EquipmentHourlyPrice,
  EquipmentPhoto,
  EquipmentTypeChip,
} from '@/components/kinds/equipment-kinds';
import { DayHorizonStrip } from '@/features/catalog/day-horizon-strip';
import { useBelgradeClock } from '@/lib/belgrade-clock';
import {
  calendarDateToDayStartMs,
  dayStartMsToCalendarDate,
  formatSerbianDayLabel,
} from '@/lib/belgrade-date';

const SKELETON_DAY_PILLS = [0, 1, 2, 3, 4, 5] as const;
const SKELETON_SLOT_ROWS = [0, 1, 2, 3] as const;
const SKELETON_SLOT_COLS = [0, 1, 2] as const;
const SLOT_COLUMNS = 3;

function chunkSlotRows(slots: readonly DaySlot[]): DaySlot[][] {
  const rows: DaySlot[][] = [];
  for (let index = 0; index < slots.length; index += SLOT_COLUMNS) {
    rows.push(slots.slice(index, index + SLOT_COLUMNS));
  }
  return rows;
}

function DetailLoadingView({ bottomInset }: { bottomInset: number }): JSX.Element {
  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="px-4 pt-4"
      contentContainerStyle={{ paddingBottom: bottomInset + 32 }}
      contentInsetAdjustmentBehavior="automatic">
      <Stack.Screen options={{ title: 'Detalji opreme' }} />
      <View
        accessible
        accessibilityState={{ busy: true }}
        accessibilityLabel="Učitavanje detalja opreme">
        <SkeletonGroup isLoading isSkeletonOnly className="gap-5">
          <SkeletonGroup.Item className="aspect-[16/10] w-full rounded-xl" />

          <View className="flex-row items-center justify-between gap-3">
            <SkeletonGroup.Item className="h-7 w-24 rounded-full" />
            <SkeletonGroup.Item className="h-7 w-28 rounded-md" />
          </View>

          <View className="gap-2">
            <SkeletonGroup.Item className="h-5 w-16 rounded-md" />
            <SkeletonGroup.Item className="h-4 w-full rounded-md" />
            <SkeletonGroup.Item className="h-4 w-4/5 rounded-md" />
          </View>

          <View className="gap-3">
            <View className="flex-row items-center justify-between gap-3">
              <SkeletonGroup.Item className="h-5 w-28 rounded-md" />
              <SkeletonGroup.Item className="h-8 w-24 rounded-lg" />
            </View>
            <View className="flex-row gap-2">
              {SKELETON_DAY_PILLS.map((pill) => (
                <SkeletonGroup.Item key={pill} className="h-[68px] w-[60px] rounded-xl" />
              ))}
            </View>
            <SkeletonGroup.Item className="h-4 w-36 rounded-md" />
            <View className="gap-2.5">
              {SKELETON_SLOT_ROWS.map((row) => (
                <View key={row} className="flex-row gap-2.5">
                  {SKELETON_SLOT_COLS.map((col) => (
                    <SkeletonGroup.Item key={col} className="h-[58px] flex-1 rounded-xl" />
                  ))}
                </View>
              ))}
            </View>
          </View>
        </SkeletonGroup>
      </View>
    </ScrollView>
  );
}

function DetailStatusEmptyView({
  screenTitle,
  title,
  description,
  icon,
}: {
  screenTitle: string;
  title: string;
  description: string;
  icon: SymbolViewProps['name'];
}): JSX.Element {
  const defaultForeground = useThemeColor('default-foreground');

  return (
    <View className="flex-1 items-center justify-center bg-background px-6">
      <Stack.Screen options={{ title: screenTitle }} />
      <EmptyState className="w-full max-w-md">
        <EmptyState.Header>
          <EmptyState.Media variant="icon">
            <SymbolView name={icon} size={22} tintColor={defaultForeground} />
          </EmptyState.Media>
          <EmptyState.Title>{title}</EmptyState.Title>
          <EmptyState.Description>{description}</EmptyState.Description>
        </EmptyState.Header>
        <EmptyState.Content>
          <Button variant="outline" onPress={() => router.navigate('/')}>
            <Button.Label>Nazad na katalog</Button.Label>
          </Button>
        </EmptyState.Content>
      </EmptyState>
    </View>
  );
}

/**
 * M7 equipment detail screen with read-only metadata, privacy-safe overdue alert,
 * 31-day horizontal picker, monthly Calendar dialog, and 3x4 hourly availability grid.
 */
export function EquipmentDetailScreen({
  equipmentId,
  rawParams,
}: {
  equipmentId: string;
  rawParams: { day?: string; startHour?: string; endHour?: string };
}): JSX.Element {
  const { todayStartMs, currentHourStartMs } = useBelgradeClock();
  const insets = useSafeAreaInsets();
  const mutedColor = useThemeColor('muted');
  const [calendarOpen, setCalendarOpen] = useState(false);

  const { day, startHour, endHour } = rawParams;
  const scopeKey = `${equipmentId}|${day ?? ''}:${startHour ?? ''}:${endHour ?? ''}`;
  const [pickedSelection, setPickedSelection] = useState<{
    scopeKey: string;
    dayStartMs: number;
  } | null>(null);

  const parsed = useMemo(
    () => parseDetailTermParams({ day, startHour, endHour }, todayStartMs, currentHourStartMs),
    [day, startHour, endHour, todayStartMs, currentHourStartMs],
  );

  const pickedDayStartMs =
    pickedSelection?.scopeKey === scopeKey ? pickedSelection.dayStartMs : null;
  const candidateDayStartMs = pickedDayStartMs ?? parsed.dayStartMs;
  const selectedDayStartMs = isBelgradeDayStartInHorizon(candidateDayStartMs, todayStartMs)
    ? candidateDayStartMs
    : defaultSelectedDayStartMs(todayStartMs, currentHourStartMs);

  const horizonDays = useMemo(() => buildHorizonDays(todayStartMs), [todayStartMs]);
  const selectedCalendarDate = useMemo(
    () => dayStartMsToCalendarDate(selectedDayStartMs),
    [selectedDayStartMs],
  );
  const minCalendarDate = useMemo(() => dayStartMsToCalendarDate(todayStartMs), [todayStartMs]);
  const maxCalendarDate = useMemo(
    () => dayStartMsToCalendarDate(addCalendarDays(todayStartMs, RESERVATION_HORIZON_DAYS)),
    [todayStartMs],
  );

  const detail = useQuery(api.catalog.getDetail, {
    equipmentId,
    dayStartMs: selectedDayStartMs,
    todayStartMs,
    currentHourStartMs,
  });

  if (detail === undefined) {
    return <DetailLoadingView bottomInset={insets.bottom} />;
  }

  if (detail.status === 'not_found') {
    return (
      <DetailStatusEmptyView
        screenTitle="Oprema nije pronađena"
        title="Oprema nije pronađena"
        description="Traženi primerak ne postoji ili više nije dostupan pod ovom adresom."
        icon={{ ios: 'magnifyingglass', android: 'search', web: 'search' }}
      />
    );
  }

  if (detail.status === 'unavailable') {
    return (
      <DetailStatusEmptyView
        screenTitle="Nedostupna oprema"
        title="Oprema trenutno nije dostupna"
        description="Ovaj primerak je povučen na održavanje ili isključen iz upotrebe."
        icon={{ ios: 'wrench.and.screwdriver', android: 'build', web: 'build' }}
      />
    );
  }

  if (detail.status === 'invalid_day') {
    return <DetailLoadingView bottomInset={insets.bottom} />;
  }

  const trimmedDescription = detail.equipment.description.trim();
  const activeHighlightedTerm =
    parsed.highlightedTerm !== null && parsed.highlightedTerm.dayStartMs === selectedDayStartMs
      ? parsed.highlightedTerm
      : null;
  const slotRows = chunkSlotRows(detail.slots);

  const handleSelectDay = (nextDayStartMs: number) => {
    setPickedSelection({ scopeKey, dayStartMs: nextDayStartMs });
  };

  const openBooking = (bookingStartHour?: number, bookingEndHour?: number) => {
    router.push(
      bookingStartHour !== undefined && bookingEndHour !== undefined
        ? {
            pathname: '/rezervacija/nova',
            params: {
              equipmentId: detail.equipment._id,
              day: String(selectedDayStartMs),
              startHour: String(bookingStartHour),
              endHour: String(bookingEndHour),
            },
          }
        : {
            pathname: '/rezervacija/nova',
            params: {
              equipmentId: detail.equipment._id,
              day: String(selectedDayStartMs),
            },
          },
    );
  };

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: detail.equipment.name }} />
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-5 px-4 pt-4 pb-6"
        contentInsetAdjustmentBehavior="automatic">
        <EquipmentPhoto
          photoUrl={detail.equipment.photoUrl}
          type={detail.equipment.type}
          aspectClassName="w-full aspect-[16/10]"
          accessibilityLabel={
            detail.equipment.photoUrl ? detail.equipment.name : 'Fotografija nije dostupna'
          }
        />

        <View className="flex-row items-center justify-between gap-3">
          <EquipmentTypeChip type={detail.equipment.type} size="md" />
          <EquipmentHourlyPrice pricePerHour={detail.equipment.pricePerHour} variant="detailed" />
        </View>

        <View className="gap-2">
          <Typography.Heading type="h4">Opis</Typography.Heading>
          <Typography.Paragraph color={trimmedDescription.length > 0 ? 'default' : 'muted'}>
            {trimmedDescription || 'Nema opisa.'}
          </Typography.Paragraph>
        </View>

        {detail.isOverdueWithOtherUser ? (
          <Alert status="warning">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>Primerak je trenutno u prekoračenju</Alert.Title>
              <Alert.Description>
                Oprema još nije vraćena iz prethodnog iznajmljivanja. Proveri dostupnost pre
                rezervacije.
              </Alert.Description>
            </Alert.Content>
          </Alert>
        ) : null}

        <View className="gap-3">
          <View className="flex-row items-center justify-between gap-3">
            <Typography.Heading type="h4">Dostupnost</Typography.Heading>
            <Button variant="outline" size="sm" onPress={() => setCalendarOpen(true)}>
              <Button.Label>Kalendar</Button.Label>
            </Button>
          </View>

          <DayHorizonStrip
            days={horizonDays}
            selectedDayStartMs={selectedDayStartMs}
            onSelectDay={handleSelectDay}
          />

          <View className="flex-row flex-wrap items-center justify-between gap-2">
            <Typography type="body-sm" weight="medium" color="muted">
              {formatSerbianDayLabel(selectedDayStartMs)}
            </Typography>
            {activeHighlightedTerm !== null ? (
              <Chip variant="soft" color="accent" size="sm" animation="disable-all">
                <Chip.Label className="tabular-nums">
                  {`Filter: ${formatHour(activeHighlightedTerm.startHour)}–${formatHour(activeHighlightedTerm.endHour)}`}
                </Chip.Label>
              </Chip>
            ) : null}
          </View>

          {!detail.isWorkingDay ? (
            <EmptyState className="rounded-2xl border border-dashed border-border py-6">
              <EmptyState.Header>
                <EmptyState.Media variant="icon">
                  <SymbolView
                    name={{ ios: 'calendar.badge.minus', android: 'event_busy', web: 'event_busy' }}
                    size={20}
                    tintColor={mutedColor}
                  />
                </EmptyState.Media>
                <EmptyState.Title>Neradni dan</EmptyState.Title>
                <EmptyState.Description>
                  Subotom i nedeljom oprema se ne preuzima i ne vraća.
                </EmptyState.Description>
              </EmptyState.Header>
            </EmptyState>
          ) : (
            <View className="gap-2.5">
              {slotRows.map((row, rowIndex) => (
                <View key={rowIndex} className="flex-row gap-2.5">
                  {row.map((slot) => (
                    <View key={slot.startHour} className="flex-1">
                      <DaySlotTile
                        slot={slot}
                        isHighlighted={
                          activeHighlightedTerm !== null &&
                          slot.startHour >= activeHighlightedTerm.startHour &&
                          slot.startHour < activeHighlightedTerm.endHour
                        }
                        onPress={(slotStartHour) => openBooking(slotStartHour, slotStartHour + 1)}
                        accessibilityHint="Otvara ekran za rezervaciju ovog termina"
                      />
                    </View>
                  ))}
                  {row.length < SLOT_COLUMNS
                    ? Array.from({ length: SLOT_COLUMNS - row.length }, (_, spacerIndex) => (
                        <View key={`spacer-${spacerIndex}`} className="flex-1" />
                      ))
                    : null}
                </View>
              ))}
              <Typography type="body-sm" color="muted" className="pt-0.5">
                Ko je rezervisao se ne prikazuje.
              </Typography>
            </View>
          )}
        </View>
      </ScrollView>

      <View
        className="border-t border-border bg-surface px-4 pt-3"
        style={{ paddingBottom: Math.max(insets.bottom, 16) }}>
        <Button
          size="lg"
          onPress={() =>
            openBooking(activeHighlightedTerm?.startHour, activeHighlightedTerm?.endHour)
          }>
          <Button.Label>
            {activeHighlightedTerm !== null ? 'Rezerviši izabrani termin' : 'Rezerviši termin'}
          </Button.Label>
        </Button>
      </View>

      <Dialog isOpen={calendarOpen} onOpenChange={setCalendarOpen}>
        <Dialog.Portal>
          <Dialog.Overlay />
          <Dialog.Content className="w-full max-w-md self-center" isSwipeable={false}>
            <View className="mb-3 flex-row items-center justify-between gap-3">
              <Dialog.Title>Izaberi dan</Dialog.Title>
              <Dialog.Close aria-label="Zatvori kalendar" />
            </View>
            <Calendar
              value={selectedCalendarDate}
              minValue={minCalendarDate}
              maxValue={maxCalendarDate}
              locale="sr-Latn-RS"
              firstDayOfWeek="mon"
              accessibilityLabel="Kalendar dostupnosti za narednih 30 dana"
              onChange={(nextDate) => {
                handleSelectDay(calendarDateToDayStartMs(nextDate));
                setCalendarOpen(false);
              }}>
              <Calendar.Header>
                <Calendar.Heading />
                <Calendar.NavButton slot="previous" accessibilityLabel="Prethodni mesec" />
                <Calendar.NavButton slot="next" accessibilityLabel="Sledeći mesec" />
              </Calendar.Header>
              <Calendar.Grid>
                <Calendar.GridHeader>
                  <Calendar.HeaderCell />
                </Calendar.GridHeader>
                <Calendar.GridBody>
                  <Calendar.Cell />
                </Calendar.GridBody>
              </Calendar.Grid>
            </Calendar>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog>
    </View>
  );
}
