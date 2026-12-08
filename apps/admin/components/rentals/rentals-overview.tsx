"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import NextLink from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "convex/react";
import { ArrowRightArrowLeft, CircleInfo, Magnifier, Xmark } from "@gravity-ui/icons";
import { Button, Chip, ListBox, SearchField, Select, Skeleton } from "@heroui/react";
import { buttonVariants } from "@heroui/styles";
import { DataGrid, type DataGridColumn, EmptyState } from "@heroui-pro/react";
import { api } from "@bumerang/backend/convex/_generated/api";
import { EQUIPMENT_TYPE_LABELS } from "@bumerang/backend/convex/lib/equipmentMeta";
import { formatDuration } from "@bumerang/backend/convex/lib/pricing";
import {
  getRentalOverdueInfo,
  type RentalOverdueInfo,
} from "@bumerang/backend/convex/lib/rentalMeta";
import type { FunctionReturnType } from "convex/server";
import {
  BelgradeTimestamp,
  EquipmentPhoto,
  EquipmentTypeLabel,
  MoneyDisplay,
} from "@/components/kinds/equipment-kinds";
import {
  EndangeredIndicator,
  OverdueIndicator,
  RentalPaymentSummary,
  RentalStateChip,
  RentalUserLabel,
} from "@/components/kinds/rental-kinds";
import { QueryErrorBoundary } from "@/components/query-error-boundary";
import { useBelgradeNowMinuteMs } from "@/lib/clock";
import {
  getRentalDisplayAmount,
  getRentalEndDisplay,
  PAYMENT_STATUS_LABELS,
  RENTAL_STATE_LABELS,
  type RentalEndDisplay,
  sortRentalRows,
} from "@/lib/rental-list";
import {
  buildRentalsSearchParams,
  hasActiveRentalsFilters,
  isPaymentStatusFilter,
  isRentalStateFilter,
  PAYMENT_STATUS_FILTERS,
  parseRentalsSearchParams,
  pruneMissingEquipmentFilter,
  RENTAL_STATE_FILTERS,
  RENTALS_TABLE_ACTION_LABEL,
  RENTALS_TABLE_COLUMNS,
  type RentalsListFilters,
} from "@/lib/rentals-table-registry";
import { useBelgradeTodayStartMs } from "@/lib/today";

const RENTALS_PATH = "/iznajmljivanja";
const SEARCH_DEBOUNCE_MS = 250;
const MINUTE_MS = 60_000;
const DAY_MINUTES = 24 * 60;

type RentalListItem = FunctionReturnType<typeof api.adminRentals.list>["items"][number];
type EquipmentOption = FunctionReturnType<typeof api.adminRentals.equipmentOptions>["items"][number];

type RentalRow = RentalListItem & {
  displayAmount: number | null;
  endDisplay: RentalEndDisplay;
  overdue: RentalOverdueInfo | null;
  unpaidAgeMs: number | null;
};

type SkeletonRow = { _id: string };

const EMPTY_ITEMS: RentalListItem[] = [];

const SKELETON_ROWS: SkeletonRow[] = Array.from({ length: 6 }, (_, index) => ({
  _id: `skeleton-${index}`,
}));

function columnHeader(col: (typeof RENTALS_TABLE_COLUMNS)[number]) {
  return col.visuallyHiddenHeader ? <span className="sr-only">{col.label}</span> : col.label;
}

function columnClassName(col: (typeof RENTALS_TABLE_COLUMNS)[number]): string | undefined {
  const numericAlignClass = col.align === "end" ? "tabular-nums" : undefined;
  return [col.mobileClassName, numericAlignClass].filter(Boolean).join(" ") || undefined;
}

const SKELETON_COLUMNS: DataGridColumn<SkeletonRow>[] = RENTALS_TABLE_COLUMNS.map((col) => ({
  id: col.id,
  align: col.align,
  isRowHeader: col.isRowHeader,
  headerClassName: columnClassName(col),
  cellClassName: columnClassName(col),
  header: columnHeader(col),
  cell: () => {
    switch (col.id) {
      case "user":
        return (
          <div className="flex flex-col gap-1.5">
            <Skeleton className="h-4 w-32 rounded" />
            <Skeleton className="h-3 w-20 rounded" />
          </div>
        );
      case "equipment":
        return (
          <div className="flex items-center gap-3">
            <Skeleton className="size-10 shrink-0 rounded-lg" />
            <Skeleton className="h-4 w-36 rounded" />
          </div>
        );
      case "start":
      case "end":
        return <Skeleton className="h-4 w-28 rounded" />;
      case "amount":
        return <Skeleton className="ml-auto h-4 w-16 rounded" />;
      case "state":
      case "payment":
        return <Skeleton className="h-6 w-24 rounded-full" />;
      case "actions":
        return <Skeleton className="ml-auto h-7 w-16 rounded-md" />;
    }
  },
}));

/** Picks the Serbian plural form: one (1, 21), few (2–4, 22–24), many (0, 5–20, 25). */
function pluralSr(count: number, one: string, few: string, many: string): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) {
    return one;
  }
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return few;
  }
  return many;
}

/** Serbian day count: 1 dan, 2 dana, 5 dana, 21 dan. */
function formatDays(days: number): string {
  return `${days} ${pluralSr(days, "dan", "dana", "dana")}`;
}

/** "Prikazano 1 iznajmljivanje", "Prikazano 2 iznajmljivanja", "Prikazano 21 iznajmljivanje". */
function formatShownRentals(count: number): string {
  return `Prikazano ${count} ${pluralSr(count, "iznajmljivanje", "iznajmljivanja", "iznajmljivanja")}`;
}

/** How long a returned rental has waited for payment: minutes/hours under a day, whole days after. */
function formatUnpaidAge(ageMs: number): string {
  const minutes = Math.floor(Math.max(0, ageMs) / MINUTE_MS);
  if (minutes < DAY_MINUTES) {
    return formatDuration(minutes);
  }
  return formatDays(Math.floor(minutes / DAY_MINUTES));
}

function toRentalRow(item: RentalListItem, nowMs: number): RentalRow {
  const isUnpaidReturned =
    item.paymentStatus === "unpaid" &&
    (item.state === "completed" || item.state === "closed") &&
    item.actualEnd !== undefined;
  return {
    ...item,
    displayAmount: getRentalDisplayAmount(item, nowMs),
    endDisplay: getRentalEndDisplay(item),
    overdue: getRentalOverdueInfo(item, nowMs),
    unpaidAgeMs:
      isUnpaidReturned && item.actualEnd !== undefined ? nowMs - item.actualEnd : null,
  };
}

function RentalEnd({ display }: { display: RentalEndDisplay }) {
  switch (display.kind) {
    case "reservedEnd":
    case "actualEnd":
      return <BelgradeTimestamp ms={display.atMs} className="text-sm" />;
    case "running":
      return <span className="text-sm text-foreground">Traje</span>;
    case "none":
      return <span className="text-sm text-muted">—</span>;
  }
}

function RentalPayment({ row }: { row: RentalRow }) {
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <RentalPaymentSummary
        status={row.paymentStatus}
        method={row.paymentMethod}
        paidAt={row.paidAt}
      />
      {row.unpaidAgeMs !== null ? (
        <span className="text-xs text-muted tabular-nums">
          {formatUnpaidAge(row.unpaidAgeMs)} od vraćanja
        </span>
      ) : null}
    </span>
  );
}

function buildColumns(fromQuery: string): DataGridColumn<RentalRow>[] {
  return RENTALS_TABLE_COLUMNS.map((col): DataGridColumn<RentalRow> => {
    const base = {
      id: col.id,
      header: columnHeader(col),
      isRowHeader: col.isRowHeader,
      align: col.align,
      headerClassName: columnClassName(col),
      cellClassName: columnClassName(col),
    };
    const detailHref = (item: RentalRow) => `${RENTALS_PATH}/${item._id}${fromQuery}`;

    switch (col.id) {
      case "user":
        return {
          ...base,
          cell: (item) => (
            <NextLink
              href={detailHref(item)}
              className="block min-w-0 max-w-56 no-underline hover:underline focus-visible:underline"
            >
              <RentalUserLabel user={item.user} />
            </NextLink>
          ),
        };
      case "equipment":
        return {
          ...base,
          cell: (item) => (
            <div className="flex min-w-0 items-center gap-3">
              <EquipmentPhoto photoUrl={item.equipment.photoUrl} alt={item.equipment.name} size="sm" />
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-medium text-foreground">
                  {item.equipment.name}
                </span>
                <EquipmentTypeLabel type={item.equipment.type} className="text-xs text-muted" />
              </span>
            </div>
          ),
        };
      case "start":
        return {
          ...base,
          cell: (item) => (
            <span className="flex flex-col gap-0.5">
              <BelgradeTimestamp ms={item.reservedStart} className="text-sm" />
              <span className="text-xs text-muted md:hidden">
                Kraj: <RentalEnd display={item.endDisplay} />
              </span>
            </span>
          ),
        };
      case "end":
        return { ...base, cell: (item) => <RentalEnd display={item.endDisplay} /> };
      case "amount":
        return {
          ...base,
          cell: (item) =>
            item.displayAmount === null ? (
              <span className="text-sm text-muted">—</span>
            ) : (
              <MoneyDisplay amount={item.displayAmount} className="text-sm" />
            ),
        };
      case "state":
        return {
          ...base,
          cell: (item) => (
            <span className="flex flex-col items-start gap-1">
              <RentalStateChip state={item.state} />
              {item.overdue !== null ? <OverdueIndicator overdueMs={item.overdue.overdueMs} /> : null}
              {item.overdue?.kind === "active" ? (
                <EndangeredIndicator count={item.endangeredCount} />
              ) : null}
              {item.paymentStatus !== undefined ? (
                <span className="lg:hidden">
                  <RentalPayment row={item} />
                </span>
              ) : null}
            </span>
          ),
        };
      case "payment":
        return { ...base, cell: (item) => <RentalPayment row={item} /> };
      case "actions":
        return {
          ...base,
          cell: (item) => (
            <NextLink
              href={detailHref(item)}
              aria-label={`${RENTALS_TABLE_ACTION_LABEL}: ${item.equipment.name}, ${item.user.firstName} ${item.user.lastName}`}
              className={buttonVariants({ size: "sm", variant: "ghost" })}
            >
              {RENTALS_TABLE_ACTION_LABEL}
            </NextLink>
          ),
        };
    }
  });
}

function getRowId(item: { _id: string }): string {
  return item._id;
}

function RentalsTableSection({
  filters,
  todayStartMs,
  fromQuery,
  hasActiveFilters,
  onClearFilters,
}: {
  filters: RentalsListFilters;
  todayStartMs: number;
  fromQuery: string;
  hasActiveFilters: boolean;
  onClearFilters: () => void;
}) {
  const nowMs = useBelgradeNowMinuteMs();
  // inspect-ignore query-without-error-branch: Convex useQuery throws to the local QueryErrorBoundary around this section in RentalsOverview, which renders the message and retry.
  const result = useQuery(api.adminRentals.list, {
    q: filters.q || undefined,
    state: filters.stanje,
    paymentStatus: filters.placanje,
    equipmentId: filters.oprema,
    userNameQuery: filters.korisnik || undefined,
    todayStartMs,
  });

  const [previous, setPrevious] = useState(result);
  if (result !== undefined && previous !== result) {
    setPrevious(result);
  }

  // Keep old rows only when there were rows to keep; an empty previous result
  // would otherwise flash the empty state for the new filters while loading.
  const isRefetching =
    result === undefined && previous !== undefined && previous.items.length > 0;
  const isFirstLoad = result === undefined && !isRefetching;
  const current = isRefetching ? previous : result;
  const items = current?.items ?? EMPTY_ITEMS;
  const truncated = current?.truncated ?? false;

  const rows = useMemo(
    () => sortRentalRows(items, nowMs).map((item) => toRentalRow(item, nowMs)),
    [items, nowMs],
  );
  const columns = useMemo(() => buildColumns(fromQuery), [fromQuery]);

  const statusAnnouncement = useMemo(() => {
    if (isFirstLoad || isRefetching) {
      return "";
    }
    if (rows.length === 0) {
      return hasActiveFilters ? "Nema rezultata za izabrane filtere." : "Nema iznajmljivanja.";
    }
    return `${formatShownRentals(rows.length)}.`;
  }, [hasActiveFilters, isFirstLoad, isRefetching, rows.length]);

  const renderEmptyState = useCallback(() => {
    if (hasActiveFilters) {
      return (
        <div className="py-6">
          <EmptyState size="sm">
            <EmptyState.Header>
              <EmptyState.Media variant="icon">
                <Magnifier aria-hidden="true" />
              </EmptyState.Media>
              <EmptyState.Title>Nema rezultata za izabrane filtere</EmptyState.Title>
              <EmptyState.Description>
                Proveri poziv na broj ili ime korisnika, ili poništi aktivne filtere.
              </EmptyState.Description>
            </EmptyState.Header>
            <EmptyState.Content>
              <Button size="sm" variant="outline" onPress={onClearFilters}>
                Poništi filtere
              </Button>
            </EmptyState.Content>
          </EmptyState>
        </div>
      );
    }
    return (
      <div className="py-6">
        <EmptyState size="sm">
          <EmptyState.Header>
            <EmptyState.Media variant="icon">
              <ArrowRightArrowLeft aria-hidden="true" />
            </EmptyState.Media>
            <EmptyState.Title>Nema iznajmljivanja</EmptyState.Title>
            <EmptyState.Description>
              Iznajmljivanja se pojavljuju ovde čim korisnik rezerviše opremu.
            </EmptyState.Description>
          </EmptyState.Header>
          <EmptyState.Content>
            <NextLink href="/" className={buttonVariants({ size: "sm", variant: "outline" })}>
              Pogledaj opremu
            </NextLink>
          </EmptyState.Content>
        </EmptyState>
      </div>
    );
  }, [hasActiveFilters, onClearFilters]);

  const footer =
    !isFirstLoad && rows.length > 0 ? (
      <>
        <span className="text-sm text-muted tabular-nums">
          {formatShownRentals(rows.length)}
        </span>
        {truncated ? (
          <span className="flex items-start gap-2 text-sm text-muted">
            <CircleInfo className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            Prikazano je najviše 500 iznajmljivanja, uključujući sva aktivna. Suzi filtere da bi
            pronašao starija.
          </span>
        ) : null}
      </>
    ) : undefined;

  return (
    <div className="flex flex-col gap-2" aria-busy={isRefetching}>
      <p role="status" aria-live="polite" className="sr-only">
        {statusAnnouncement}
      </p>

      {isRefetching ? (
        <div
          aria-hidden="true"
          className="h-0.5 w-full overflow-hidden rounded-full bg-surface-secondary"
        >
          <div className="h-full w-1/3 animate-pulse rounded-full bg-accent" />
        </div>
      ) : null}

      {isFirstLoad ? (
        <DataGrid
          aria-labelledby="rentals-heading"
          columns={SKELETON_COLUMNS}
          data={SKELETON_ROWS}
          getRowId={getRowId}
          variant="primary"
        />
      ) : (
        <DataGrid
          aria-labelledby="rentals-heading"
          columns={columns}
          data={rows}
          footer={footer}
          footerClassName="justify-between flex-wrap gap-3"
          getRowId={getRowId}
          renderEmptyState={renderEmptyState}
          variant="primary"
        />
      )}
    </div>
  );
}

function FilterChip({
  label,
  removeLabel,
  onRemove,
}: {
  label: string;
  removeLabel: string;
  onRemove: () => void;
}) {
  return (
    <Chip size="sm" variant="soft">
      <Chip.Label>{label}</Chip.Label>
      <Button
        isIconOnly
        aria-label={removeLabel}
        className="size-4 min-w-4 rounded-full p-0"
        size="sm"
        variant="ghost"
        onPress={onRemove}
      >
        <Xmark className="size-3" aria-hidden="true" />
      </Button>
    </Chip>
  );
}

type FacetPatch = Partial<Pick<RentalsListFilters, "stanje" | "placanje" | "oprema">>;

function RentalsFilterBar({
  filters,
  searchInput,
  userInput,
  onSearchChange,
  onUserChange,
  onSearchFocusChange,
  onUserFocusChange,
  onFacetChange,
  onClearFilters,
  onPruneFilters,
}: {
  filters: RentalsListFilters;
  searchInput: string;
  userInput: string;
  onSearchChange: (value: string) => void;
  onUserChange: (value: string) => void;
  onSearchFocusChange: (isFocused: boolean) => void;
  onUserFocusChange: (isFocused: boolean) => void;
  onFacetChange: (patch: FacetPatch) => void;
  onClearFilters: () => void;
  onPruneFilters: (next: RentalsListFilters) => void;
}) {
  const options = useQuery(api.adminRentals.equipmentOptions, {});
  const equipmentItems: EquipmentOption[] | undefined = options?.items;

  useEffect(() => {
    if (equipmentItems === undefined) {
      return;
    }
    const pruned = pruneMissingEquipmentFilter(
      filters,
      equipmentItems.map((item) => item._id),
    );
    if (pruned !== filters) {
      onPruneFilters(pruned);
    }
  }, [equipmentItems, filters, onPruneFilters]);

  const selectedEquipmentName =
    filters.oprema !== undefined
      ? equipmentItems?.find((item) => item._id === filters.oprema)?.name
      : undefined;

  const hasActiveFilters = hasActiveRentalsFilters(filters);

  return (
    <div className="flex flex-col gap-3">
      <div role="toolbar" aria-label="Filteri iznajmljivanja" className="flex flex-wrap items-center gap-3">
        <SearchField
          aria-label="Poziv na broj"
          className="w-full sm:w-64"
          name="q"
          value={searchInput}
          onChange={onSearchChange}
          onFocusChange={onSearchFocusChange}
        >
          <SearchField.Group>
            <SearchField.SearchIcon />
            <SearchField.Input aria-label="Poziv na broj" placeholder="Poziv na broj…" />
            <SearchField.ClearButton />
          </SearchField.Group>
        </SearchField>

        <SearchField
          aria-label="Korisnik"
          className="w-full sm:w-56"
          name="korisnik"
          value={userInput}
          onChange={onUserChange}
          onFocusChange={onUserFocusChange}
        >
          <SearchField.Group>
            <SearchField.SearchIcon />
            <SearchField.Input aria-label="Korisnik" placeholder="Ime korisnika…" />
            <SearchField.ClearButton />
          </SearchField.Group>
        </SearchField>

        <Select
          aria-label="Stanje iznajmljivanja"
          className="w-full sm:w-44"
          placeholder="Sva stanja"
          value={filters.stanje ?? null}
          onChange={(key) => {
            onFacetChange({
              stanje: typeof key === "string" && isRentalStateFilter(key) ? key : undefined,
            });
          }}
          onClear={() => onFacetChange({ stanje: undefined })}
        >
          <Select.Trigger>
            <Select.Value />
            <Select.ClearButton />
            <Select.Indicator />
          </Select.Trigger>
          <Select.Popover>
            <ListBox aria-label="Stanja iznajmljivanja">
              {RENTAL_STATE_FILTERS.map((state) => (
                <ListBox.Item key={state} id={state} textValue={RENTAL_STATE_LABELS[state]}>
                  {RENTAL_STATE_LABELS[state]}
                  <ListBox.ItemIndicator />
                </ListBox.Item>
              ))}
            </ListBox>
          </Select.Popover>
        </Select>

        <Select
          aria-label="Status plaćanja"
          className="w-full sm:w-44"
          placeholder="Svi statusi plaćanja"
          value={filters.placanje ?? null}
          onChange={(key) => {
            onFacetChange({
              placanje: typeof key === "string" && isPaymentStatusFilter(key) ? key : undefined,
            });
          }}
          onClear={() => onFacetChange({ placanje: undefined })}
        >
          <Select.Trigger>
            <Select.Value />
            <Select.ClearButton />
            <Select.Indicator />
          </Select.Trigger>
          <Select.Popover>
            <ListBox aria-label="Statusi plaćanja">
              {PAYMENT_STATUS_FILTERS.map((status) => (
                <ListBox.Item key={status} id={status} textValue={PAYMENT_STATUS_LABELS[status]}>
                  {PAYMENT_STATUS_LABELS[status]}
                  <ListBox.ItemIndicator />
                </ListBox.Item>
              ))}
            </ListBox>
          </Select.Popover>
        </Select>

        <Select
          aria-label="Oprema"
          className="w-full sm:w-56"
          placeholder={equipmentItems === undefined ? "Učitavanje opreme…" : "Sva oprema"}
          isDisabled={equipmentItems === undefined}
          value={selectedEquipmentName !== undefined ? (filters.oprema ?? null) : null}
          onChange={(key) => {
            onFacetChange({ oprema: typeof key === "string" && key.length > 0 ? key : undefined });
          }}
          onClear={() => onFacetChange({ oprema: undefined })}
        >
          <Select.Trigger>
            <Select.Value />
            <Select.ClearButton />
            <Select.Indicator />
          </Select.Trigger>
          <Select.Popover>
            <ListBox aria-label="Oprema">
              {(equipmentItems ?? []).map((item) => (
                <ListBox.Item key={item._id} id={item._id} textValue={item.name}>
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate">{item.name}</span>
                    <span className="text-xs text-muted">{EQUIPMENT_TYPE_LABELS[item.type]}</span>
                  </span>
                  <ListBox.ItemIndicator />
                </ListBox.Item>
              ))}
            </ListBox>
          </Select.Popover>
        </Select>
      </div>

      {hasActiveFilters ? (
        <div className="flex flex-wrap items-center gap-2">
          {filters.q ? (
            <FilterChip
              label={`Poziv na broj: ${filters.q}`}
              removeLabel="Ukloni filter poziva na broj"
              onRemove={() => onSearchChange("")}
            />
          ) : null}
          {filters.korisnik ? (
            <FilterChip
              label={`Korisnik: ${filters.korisnik}`}
              removeLabel="Ukloni filter korisnika"
              onRemove={() => onUserChange("")}
            />
          ) : null}
          {filters.stanje ? (
            <FilterChip
              label={`Stanje: ${RENTAL_STATE_LABELS[filters.stanje]}`}
              removeLabel="Ukloni filter stanja"
              onRemove={() => onFacetChange({ stanje: undefined })}
            />
          ) : null}
          {filters.placanje ? (
            <FilterChip
              label={`Plaćanje: ${PAYMENT_STATUS_LABELS[filters.placanje]}`}
              removeLabel="Ukloni filter statusa plaćanja"
              onRemove={() => onFacetChange({ placanje: undefined })}
            />
          ) : null}
          {filters.oprema && selectedEquipmentName !== undefined ? (
            <FilterChip
              label={`Oprema: ${selectedEquipmentName}`}
              removeLabel="Ukloni filter opreme"
              onRemove={() => onFacetChange({ oprema: undefined })}
            />
          ) : null}
          <Button size="sm" variant="ghost" onPress={onClearFilters}>
            Poništi filtere
          </Button>
        </div>
      ) : null}
    </div>
  );
}

type TextFilterKey = "q" | "korisnik";

export function RentalsOverview() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const todayStartMs = useBelgradeTodayStartMs();

  const filters = useMemo(() => parseRentalsSearchParams(searchParams), [searchParams]);

  const [searchInput, setSearchInput] = useState(filters.q);
  const [userInput, setUserInput] = useState(filters.korisnik);
  const [prevUrlQ, setPrevUrlQ] = useState(filters.q);
  const [prevUrlUser, setPrevUrlUser] = useState(filters.korisnik);
  const [focusedField, setFocusedField] = useState<TextFilterKey | null>(null);
  const [retryCounter, setRetryCounter] = useState(0);

  // Sync URL → input only for a field the administrator is not typing in: while
  // a field has focus, a URL update is the late echo of our own debounced write,
  // and resetting would drop the characters typed since. URL values are trimmed,
  // so also skip the reset when the typed text already matches.
  if (filters.q !== prevUrlQ) {
    setPrevUrlQ(filters.q);
    if (focusedField !== "q" && searchInput.trim() !== filters.q) {
      setSearchInput(filters.q);
    }
  }
  if (filters.korisnik !== prevUrlUser) {
    setPrevUrlUser(filters.korisnik);
    if (focusedField !== "korisnik" && userInput.trim() !== filters.korisnik) {
      setUserInput(filters.korisnik);
    }
  }

  const debounceTimerRef = useRef<number | null>(null);
  const latestFiltersRef = useRef(filters);
  const latestTextRef = useRef({ q: searchInput, korisnik: userInput });

  useEffect(() => {
    latestFiltersRef.current = filters;
  }, [filters]);

  useEffect(() => {
    latestTextRef.current = { q: searchInput, korisnik: userInput };
  }, [searchInput, userInput]);

  const clearDebounce = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }, []);

  const applyFilters = useCallback(
    (nextFilters: RentalsListFilters, historyMode: "push" | "replace") => {
      latestFiltersRef.current = nextFilters;
      const target = `${RENTALS_PATH}${buildRentalsSearchParams(nextFilters)}`;
      if (historyMode === "replace") {
        router.replace(target, { scroll: false });
      } else {
        router.push(target, { scroll: false });
      }
    },
    [router],
  );

  const handleTextChange = useCallback(
    (key: TextFilterKey, nextValue: string) => {
      latestTextRef.current = { ...latestTextRef.current, [key]: nextValue };
      if (key === "q") {
        setSearchInput(nextValue);
      } else {
        setUserInput(nextValue);
      }
      const hadPendingWrite = debounceTimerRef.current !== null;
      clearDebounce();

      const trimmed = nextValue.trim();
      if (trimmed.length === 0) {
        // Flush instead of dropping: a pending write may hold the other field's text.
        if (hadPendingWrite || latestFiltersRef.current[key].length > 0) {
          applyFilters(
            {
              ...latestFiltersRef.current,
              q: latestTextRef.current.q.trim(),
              korisnik: latestTextRef.current.korisnik.trim(),
            },
            "replace",
          );
        }
        return;
      }

      debounceTimerRef.current = window.setTimeout(() => {
        debounceTimerRef.current = null;
        applyFilters(
          {
            ...latestFiltersRef.current,
            q: latestTextRef.current.q.trim(),
            korisnik: latestTextRef.current.korisnik.trim(),
          },
          "replace",
        );
      }, SEARCH_DEBOUNCE_MS);
    },
    [applyFilters, clearDebounce],
  );

  const handleTextFocusChange = useCallback(
    (key: TextFilterKey, isFocused: boolean) => {
      if (isFocused) {
        setFocusedField(key);
        return;
      }
      setFocusedField((current) => (current === key ? null : current));
      // Leaving the field with no write pending: show what the URL holds, in case
      // it changed (Back/Forward) while the field had focus.
      if (debounceTimerRef.current === null) {
        const urlValue = latestFiltersRef.current[key];
        const typed = latestTextRef.current[key];
        if (typed.trim() !== urlValue) {
          latestTextRef.current = { ...latestTextRef.current, [key]: urlValue };
          if (key === "q") {
            setSearchInput(urlValue);
          } else {
            setUserInput(urlValue);
          }
        }
      }
    },
    [],
  );
  const handleSearchFocusChange = useCallback(
    (isFocused: boolean) => handleTextFocusChange("q", isFocused),
    [handleTextFocusChange],
  );
  const handleUserFocusChange = useCallback(
    (isFocused: boolean) => handleTextFocusChange("korisnik", isFocused),
    [handleTextFocusChange],
  );

  const handleSearchChange = useCallback(
    (value: string) => handleTextChange("q", value),
    [handleTextChange],
  );
  const handleUserChange = useCallback(
    (value: string) => handleTextChange("korisnik", value),
    [handleTextChange],
  );

  const handleFacetChange = useCallback(
    (patch: FacetPatch) => {
      clearDebounce();
      applyFilters(
        {
          ...latestFiltersRef.current,
          ...patch,
          q: latestTextRef.current.q.trim(),
          korisnik: latestTextRef.current.korisnik.trim(),
        },
        "push",
      );
    },
    [applyFilters, clearDebounce],
  );

  const clearAllFilters = useCallback(() => {
    clearDebounce();
    latestTextRef.current = { q: "", korisnik: "" };
    setSearchInput("");
    setUserInput("");
    applyFilters({ q: "", korisnik: "" }, "push");
  }, [applyFilters, clearDebounce]);

  const prunedOpremaRef = useRef<string | null>(null);
  const handlePruneFilters = useCallback(
    (next: RentalsListFilters) => {
      const dropped = latestFiltersRef.current.oprema ?? null;
      if (dropped === null || prunedOpremaRef.current === dropped) {
        return;
      }
      prunedOpremaRef.current = dropped;
      applyFilters(next, "replace");
    },
    [applyFilters],
  );

  useEffect(() => {
    if (filters.oprema === undefined) {
      prunedOpremaRef.current = null;
    }
  }, [filters.oprema]);

  useEffect(() => clearDebounce, [clearDebounce]);

  const hasActiveFilters = hasActiveRentalsFilters(filters);
  const fromQuery = `?from=${encodeURIComponent(
    `${RENTALS_PATH}${buildRentalsSearchParams(filters)}`,
  )}`;

  const queryResetKey = `${buildRentalsSearchParams(filters)}|${retryCounter}`;

  return (
    <section className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 id="rentals-heading" className="text-2xl font-semibold tracking-tight">
          Iznajmljivanja
        </h1>
        <p className="text-sm text-muted">Sva iznajmljivanja, prekoračenja i statusi plaćanja.</p>
      </header>

      <QueryErrorBoundary
        title="Greška pri učitavanju filtera"
        description="Spisak opreme za filter nije mogao da se preuzme sa servera."
        resetKey={`filters-${retryCounter}`}
        onRetry={() => setRetryCounter((n) => n + 1)}
      >
        <RentalsFilterBar
          filters={filters}
          searchInput={searchInput}
          userInput={userInput}
          onSearchChange={handleSearchChange}
          onUserChange={handleUserChange}
          onSearchFocusChange={handleSearchFocusChange}
          onUserFocusChange={handleUserFocusChange}
          onFacetChange={handleFacetChange}
          onClearFilters={clearAllFilters}
          onPruneFilters={handlePruneFilters}
        />
      </QueryErrorBoundary>

      <QueryErrorBoundary
        title="Greška pri učitavanju iznajmljivanja"
        description="Došlo je do greške prilikom preuzimanja podataka sa servera."
        resetKey={queryResetKey}
        onRetry={() => setRetryCounter((n) => n + 1)}
      >
        <RentalsTableSection
          key={retryCounter}
          filters={filters}
          fromQuery={fromQuery}
          hasActiveFilters={hasActiveFilters}
          todayStartMs={todayStartMs}
          onClearFilters={clearAllFilters}
        />
      </QueryErrorBoundary>
    </section>
  );
}
