import { api } from '@bumerang/backend/convex/_generated/api';
import {
  EQUIPMENT_TYPES,
  EQUIPMENT_TYPE_LABELS,
  type EquipmentType,
} from '@bumerang/backend/convex/lib/equipmentMeta';
import { formatDinars } from '@bumerang/backend/convex/lib/pricing';
import { useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import {
  Alert,
  Button,
  Card,
  Chip,
  PressableFeedback,
  SearchField,
  SkeletonGroup,
  Typography,
  useThemeColor,
} from 'heroui-native';
import { EmptyState } from 'heroui-native-pro';
import { useEffect, useMemo, useState, type JSX } from 'react';
import { FlatList, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  EquipmentHourlyPrice,
  EquipmentPhoto,
  OverdueChip,
} from '@/components/kinds/equipment-kinds';
import { useCatalogFilter } from '@/features/catalog/filter-context';
import { useBelgradeClock } from '@/lib/belgrade-clock';
import { formatTermSummary } from '@/lib/belgrade-date';

type CatalogListResult = FunctionReturnType<typeof api.catalog.list>;
type CatalogItem = Extract<CatalogListResult, { status: 'ok' }>['items'][number];

type CatalogGridCell =
  | { kind: 'item'; item: CatalogItem }
  | { kind: 'spacer'; key: string };

const SKELETON_ROWS = [0, 1, 2] as const;
const SKELETON_COLS = [0, 1] as const;

function CatalogSkeletonGrid(): JSX.Element {
  return (
    <SkeletonGroup isLoading isSkeletonOnly className="gap-3 pt-1">
      {SKELETON_ROWS.map((row) => (
        <View key={row} className="flex-row gap-3">
          {SKELETON_COLS.map((col) => (
            <Card key={col} className="flex-1 overflow-hidden p-0">
              <SkeletonGroup.Item className="aspect-[4/3] w-full rounded-none" />
              <View className="gap-2 p-3">
                <SkeletonGroup.Item className="h-4 w-4/5 rounded-md" />
                <SkeletonGroup.Item className="h-4 w-3/5 rounded-md" />
                <SkeletonGroup.Item className="mt-1 h-4 w-1/2 rounded-md" />
              </View>
            </Card>
          ))}
        </View>
      ))}
    </SkeletonGroup>
  );
}

/**
 * M6 user-facing equipment catalog screen: search, category chips,
 * Belgrade term availability filter banner/stale warning, and 2-column grid.
 */
export function CatalogScreen(): JSX.Element {
  const { search, setSearch, type, setType, term, setTerm, reset } = useCatalogFilter();
  const { todayStartMs, currentHourStartMs } = useBelgradeClock();
  const [debouncedSearch, setDebouncedSearch] = useState(search);
  const insets = useSafeAreaInsets();
  const [accentColor, accentForeground, defaultForeground] = useThemeColor([
    'accent',
    'accent-foreground',
    'default-foreground',
  ]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  const trimmedSearch = debouncedSearch.trim();
  const result = useQuery(api.catalog.list, {
    search: trimmedSearch.length > 0 ? trimmedSearch : undefined,
    type: type ?? undefined,
    term: term ?? undefined,
    todayStartMs,
    currentHourStartMs,
  });

  const activeTerm = result?.status === 'ok' && term !== null ? term : null;
  const isTermStale = term !== null && result?.status === 'invalid_term';
  const hasActiveFilters = trimmedSearch.length > 0 || type !== null || term !== null;

  const gridData = useMemo<CatalogGridCell[]>(() => {
    if (result?.status !== 'ok' || result.items.length === 0) {
      return [];
    }
    const cells: CatalogGridCell[] = result.items.map((item) => ({ kind: 'item', item }));
    if (cells.length % 2 === 1) {
      cells.push({ kind: 'spacer', key: '__odd_spacer__' });
    }
    return cells;
  }, [result]);

  const openItemDetail = (item: CatalogItem) => {
    router.push(
      activeTerm !== null
        ? {
            pathname: '/oprema/[id]',
            params: {
              id: item._id,
              day: String(activeTerm.dayStartMs),
              startHour: String(activeTerm.startHour),
              endHour: String(activeTerm.endHour),
            },
          }
        : {
            pathname: '/oprema/[id]',
            params: { id: item._id },
          },
    );
  };

  const renderCategoryChip = (
    key: string,
    label: string,
    selected: boolean,
    onPress: () => void,
  ) => (
    <Chip
      key={key}
      size="md"
      variant={selected ? 'primary' : 'secondary'}
      color={selected ? 'accent' : 'default'}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}>
      <Chip.Label>{label}</Chip.Label>
    </Chip>
  );

  // Kept as a React element (not an inline component function) so typing in
  // SearchField never remounts the header or dismisses the keyboard.
  const headerElement = (
    <View className="gap-3 pb-1" style={{ paddingTop: insets.top + 12 }}>
      <View className="flex-row items-center justify-between gap-3">
        <Typography type="h2" accessibilityRole="header">
          Katalog
        </Typography>
        <Button
          variant={term ? 'primary' : 'outline'}
          size="sm"
          onPress={() => router.push('/filter-termina')}>
          <SymbolView
            name={{ ios: 'calendar', android: 'calendar_month', web: 'calendar_month' }}
            size={15}
            tintColor={term ? accentForeground : defaultForeground}
          />
          <Button.Label>Slobodno u terminu</Button.Label>
        </Button>
      </View>

      <SearchField value={search} onChange={setSearch}>
        <SearchField.Group>
          <SearchField.SearchIcon />
          <SearchField.Input
            placeholder="Pretraži opremu…"
            accessibilityLabel="Pretraga opreme"
            autoCorrect={false}
          />
          <SearchField.ClearButton accessibilityLabel="Obriši pretragu" />
        </SearchField.Group>
      </SearchField>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        className="-mx-4"
        contentContainerClassName="gap-2 px-4">
        {renderCategoryChip('all', 'Sve', type === null, () => setType(null))}
        {EQUIPMENT_TYPES.map((equipmentType: EquipmentType) =>
          renderCategoryChip(
            equipmentType,
            EQUIPMENT_TYPE_LABELS[equipmentType],
            type === equipmentType,
            () => setType(type === equipmentType ? null : equipmentType),
          ),
        )}
      </ScrollView>

      {term !== null && !isTermStale ? (
        <View className="flex-row flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-surface-secondary px-3 py-2">
          <View className="max-w-full flex-row items-center gap-2">
            <SymbolView
              name={{ ios: 'calendar', android: 'calendar_month', web: 'calendar_month' }}
              size={15}
              tintColor={accentColor}
            />
            <Typography
              type="body-sm"
              weight="medium"
              numberOfLines={2}
              className="shrink tabular-nums">
              {formatTermSummary(term)}
            </Typography>
          </View>
          <View className="flex-row items-center gap-1">
            <Button size="sm" variant="ghost" onPress={() => router.push('/filter-termina')}>
              <Button.Label>Izmeni</Button.Label>
            </Button>
            <Button size="sm" variant="ghost" onPress={() => setTerm(null)}>
              <Button.Label>Poništi</Button.Label>
            </Button>
          </View>
        </View>
      ) : null}

      {isTermStale ? (
        <Alert status="warning">
          <Alert.Indicator />
          <Alert.Content className="gap-3">
            <View className="gap-1">
              <Alert.Title>Izabrani termin više nije važeći.</Alert.Title>
              <Alert.Description>
                Sat je istekao ili dan više nije dostupan. Izmeni ili poništi filter.
              </Alert.Description>
            </View>
            <View className="flex-row flex-wrap gap-2">
              <Button size="sm" variant="primary" onPress={() => router.push('/filter-termina')}>
                <Button.Label>Izmeni termin</Button.Label>
              </Button>
              <Button size="sm" variant="outline" onPress={() => setTerm(null)}>
                <Button.Label>Poništi filter</Button.Label>
              </Button>
            </View>
          </Alert.Content>
        </Alert>
      ) : null}
    </View>
  );

  let emptyElement: JSX.Element | undefined;
  if (result === undefined) {
    emptyElement = <CatalogSkeletonGrid />;
  } else if (!isTermStale && result.status === 'ok' && result.items.length === 0) {
    const emptyStateProps = hasActiveFilters
      ? {
          icon: { ios: 'magnifyingglass', android: 'search', web: 'search' } as const,
          title: 'Nijedna oprema ne odgovara filterima',
          description: 'Pokušaj sa drugim nazivom, tipom ili terminom.',
          onReset: () => {
            reset();
            setDebouncedSearch('');
          },
        }
      : {
          icon: { ios: 'cube', android: 'inventory_2', web: 'inventory_2' } as const,
          title: 'Nema dostupne opreme',
          description: 'Trenutno nema opreme spremne za iznajmljivanje.',
          onReset: undefined,
        };

    emptyElement = (
      <EmptyState className="mt-4">
        <EmptyState.Header>
          <EmptyState.Media variant="icon">
            <SymbolView
              name={emptyStateProps.icon}
              size={22}
              tintColor={defaultForeground}
            />
          </EmptyState.Media>
          <EmptyState.Title>{emptyStateProps.title}</EmptyState.Title>
          <EmptyState.Description>{emptyStateProps.description}</EmptyState.Description>
        </EmptyState.Header>
        {emptyStateProps.onReset ? (
          <EmptyState.Content>
            <Button variant="outline" onPress={emptyStateProps.onReset}>
              <Button.Label>Poništi filtere</Button.Label>
            </Button>
          </EmptyState.Content>
        ) : null}
      </EmptyState>
    );
  }

  return (
    <FlatList
      className="flex-1 bg-background"
      data={gridData}
      numColumns={2}
      keyExtractor={(cell) => (cell.kind === 'item' ? cell.item._id : cell.key)}
      ListHeaderComponent={headerElement}
      ListEmptyComponent={emptyElement}
      columnWrapperClassName="gap-3"
      contentContainerClassName="gap-3 px-4"
      contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      renderItem={({ item: cell }) => {
        if (cell.kind === 'spacer') {
          return (
            <View
              className="flex-1"
              accessible={false}
              importantForAccessibility="no-hide-descendants"
            />
          );
        }

        const { item } = cell;
        const cardAccessibilityLabel = `${item.name}, ${formatDinars(item.pricePerHour)} po satu${
          item.isOverdueWithOtherUser ? ', u prekoračenju' : ''
        }`;

        return (
          <PressableFeedback
            className="flex-1"
            accessible
            accessibilityRole="button"
            accessibilityLabel={cardAccessibilityLabel}
            onPress={() => openItemDetail(item)}>
            <Card
              className="flex-1 overflow-hidden p-0"
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants">
              <EquipmentPhoto
                photoUrl={item.photoUrl}
                type={item.type}
                aspectClassName="w-full aspect-[4/3] rounded-none"
                accessibilityLabel={item.name}
              />
              <Card.Body className="flex-1 gap-1.5 p-3">
                <Typography
                  type="body"
                  weight="semibold"
                  numberOfLines={2}
                  className="min-h-11 leading-[22px]">
                  {item.name}
                </Typography>
                <EquipmentHourlyPrice pricePerHour={item.pricePerHour} variant="compact" />
                {item.isOverdueWithOtherUser ? (
                  <View className="pt-0.5">
                    <OverdueChip />
                  </View>
                ) : null}
              </Card.Body>
            </Card>
          </PressableFeedback>
        );
      }}
    />
  );
}
