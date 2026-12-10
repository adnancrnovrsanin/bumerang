"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import NextLink from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { usePaginatedQuery, useQuery } from "convex/react";
import {
  Box,
  Clock,
  Magnifier,
  Plus,
  QrCode,
  ShieldCheck,
  TriangleExclamation,
  Xmark,
} from "@gravity-ui/icons";
import {
  Button,
  Chip,
  ListBox,
  SearchField,
  Select,
  Skeleton,
} from "@heroui/react";
import { buttonVariants } from "@heroui/styles";
import { DataGrid, type DataGridColumn, EmptyState, KPIGroup } from "@heroui-pro/react";
import { KPI } from "@heroui-pro/react/kpi";
import { api } from "@bumerang/backend/convex/_generated/api";
import type { Id } from "@bumerang/backend/convex/_generated/dataModel";
import {
  EQUIPMENT_STATUS_LABELS,
  EQUIPMENT_TYPE_LABELS,
  type EquipmentStatus,
  type EquipmentType,
  type InspectionState,
} from "@bumerang/backend/convex/lib/equipmentMeta";
import { StatusChangeDialog } from "@/components/equipment/status-change-dialog";
import {
  CountBadge,
  EquipmentPhoto,
  EquipmentStatusChip,
  EquipmentTypeLabel,
  InspectionDueIndicator,
  MoneyDisplay,
} from "@/components/kinds/equipment-kinds";
import { QueryErrorBoundary } from "@/components/query-error-boundary";
import {
  buildEquipmentSearchParams,
  EQUIPMENT_FILTER_STATUSES,
  EQUIPMENT_FILTER_TYPES,
  EQUIPMENT_TABLE_COLUMNS,
  type EquipmentListFilters,
  isEquipmentStatusFilter,
  isEquipmentTypeFilter,
  parseEquipmentSearchParams,
} from "@/lib/equipment-table-registry";
import { useBelgradeTodayStartMs } from "@/lib/today";

const PAGE_SIZE = 25;
const SEARCH_DEBOUNCE_MS = 250;

type EquipmentRow = {
  _id: Id<"equipment">;
  name: string;
  type: EquipmentType;
  pricePerHour: number;
  status: EquipmentStatus;
  inspectionPeriodDays: number;
  lastInspectionAt: number;
  inspectionDueAt: number;
  photoUrl: string | null;
  newReportsCount: number;
  inspectionState: InspectionState;
};

type SkeletonRow = {
  _id: string;
};

const EMPTY_ROWS: EquipmentRow[] = [];

const SKELETON_ROWS: SkeletonRow[] = Array.from({ length: 6 }, (_, index) => ({
  _id: `skeleton-${index}`,
}));

const SKELETON_COLUMNS: DataGridColumn<SkeletonRow>[] = EQUIPMENT_TABLE_COLUMNS.map((col) => ({
  id: col.id,
  align: col.align,
  isRowHeader: col.isRowHeader,
  headerClassName: col.mobileClassName,
  cellClassName: col.mobileClassName,
  header: col.visuallyHiddenHeader ? (
    <span className="sr-only">{col.label}</span>
  ) : (
    col.label
  ),
  cell: () => {
    switch (col.id) {
      case "name":
        return (
          <div className="flex items-center gap-3">
            <Skeleton className="size-10 shrink-0 rounded-lg" />
            <Skeleton className="h-4 w-40 rounded" />
          </div>
        );
      case "type":
        return <Skeleton className="h-4 w-20 rounded" />;
      case "pricePerHour":
        return <Skeleton className="ml-auto h-4 w-16 rounded" />;
      case "status":
        return <Skeleton className="h-6 w-24 rounded-full" />;
      case "inspectionDueAt":
        return <Skeleton className="h-5 w-28 rounded" />;
      case "newReportsCount":
        return <Skeleton className="ml-auto h-5 w-8 rounded-full" />;
      case "actions":
        return <Skeleton className="ml-auto h-7 w-14 rounded-md" />;
    }
  },
}));

function buildColumns(
  fromQuery: string,
  onOpenStatusChange: (equipmentId: Id<"equipment">) => void,
): DataGridColumn<EquipmentRow>[] {
  return EQUIPMENT_TABLE_COLUMNS.map((col) => {
    const numericAlignClass = col.align === "end" ? "tabular-nums" : undefined;
    const sharedClassName =
      [col.mobileClassName, numericAlignClass].filter(Boolean).join(" ") || undefined;

    const header = col.visuallyHiddenHeader ? (
      <span className="sr-only">{col.label}</span>
    ) : (
      col.label
    );

    switch (col.id) {
      case "name":
        return {
          id: col.id,
          header,
          isRowHeader: col.isRowHeader,
          align: col.align,
          headerClassName: sharedClassName,
          cellClassName: sharedClassName,
          cell: (item) => (
            <div className="flex min-w-0 items-center gap-3">
              <EquipmentPhoto photoUrl={item.photoUrl} alt={item.name} size="sm" />
              <NextLink
                href={`/oprema/${item._id}${fromQuery}`}
                className="font-medium text-foreground no-underline hover:underline focus-visible:underline"
              >
                {item.name}
              </NextLink>
            </div>
          ),
        };
      case "type":
        return {
          id: col.id,
          header,
          align: col.align,
          headerClassName: sharedClassName,
          cellClassName: sharedClassName,
          cell: (item) => <EquipmentTypeLabel type={item.type} className="text-sm" />,
        };
      case "pricePerHour":
        return {
          id: col.id,
          header,
          align: col.align,
          headerClassName: sharedClassName,
          cellClassName: sharedClassName,
          cell: (item) => <MoneyDisplay amount={item.pricePerHour} showUnit={false} />,
        };
      case "status":
        return {
          id: col.id,
          header,
          align: col.align,
          headerClassName: sharedClassName,
          cellClassName: sharedClassName,
          cell: (item) => <EquipmentStatusChip status={item.status} />,
        };
      case "inspectionDueAt":
        return {
          id: col.id,
          header,
          align: col.align,
          headerClassName: sharedClassName,
          cellClassName: sharedClassName,
          cell: (item) => (
            <InspectionDueIndicator
              inspectionDueAt={item.inspectionDueAt}
              inspectionState={item.inspectionState}
              emptyText=""
            />
          ),
        };
      case "newReportsCount":
        return {
          id: col.id,
          header,
          align: col.align,
          headerClassName: sharedClassName,
          cellClassName: sharedClassName,
          cell: (item) => <CountBadge count={item.newReportsCount} />,
        };
      case "actions":
        return {
          id: col.id,
          header,
          align: col.align,
          headerClassName: sharedClassName,
          cellClassName: sharedClassName,
          cell: (item) => (
            <div className="flex items-center justify-end gap-1">
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Promeni status ${item.name}`}
                onPress={() => onOpenStatusChange(item._id)}
              >
                Status
              </Button>
              <NextLink
                href={`/oprema/${item._id}/izmena`}
                aria-label={`Izmeni ${item.name}`}
                className={buttonVariants({ size: "sm", variant: "ghost" })}
              >
                Izmeni
              </NextLink>
            </div>
          ),
        };
    }
  });
}

function getRowId(item: { _id: string }): string {
  return item._id;
}

function CountersStrip({ todayStartMs }: { todayStartMs: number }) {
  // inspect-ignore query-without-error-branch: Convex useQuery throws to the local QueryErrorBoundary wrapping CountersStrip in EquipmentOverview.
  const counters = useQuery(api.dashboard.counters, { todayStartMs });

  const items = [
    {
      id: "reports",
      title: "Nove prijave problema",
      href: "/prijave",
      linkLabel: "Otvori prijave",
      count: counters?.newReports,
      Icon: TriangleExclamation,
      activeStatus: "danger" as const,
    },
    {
      id: "rentals",
      title: "Zakašnjela iznajmljivanja",
      href: "/iznajmljivanja",
      linkLabel: "Otvori iznajmljivanja",
      count: counters?.overdueRentals,
      Icon: Clock,
      activeStatus: "danger" as const,
    },
    {
      id: "inspections",
      title: "Dospela kontrola",
      href: "/kontrola",
      linkLabel: "Otvori kontrolu",
      count: counters?.inspectionsDue,
      Icon: ShieldCheck,
      activeStatus: "warning" as const,
    },
  ];

  return (
    <KPIGroup className="max-sm:flex-col" aria-label="Operativni pregledi">
      {items.map((item, index) => {
        const iconStatus =
          item.count !== undefined && item.count > 0 ? item.activeStatus : undefined;
        return (
          <Fragment key={item.id}>
            {index > 0 ? (
              <KPIGroup.Separator className="max-sm:mx-4 max-sm:my-0 max-sm:h-px max-sm:w-auto" />
            ) : null}
            <KPI>
              <KPI.Header>
                <KPI.Icon
                  status={iconStatus}
                  className={
                    iconStatus === undefined
                      ? "bg-surface-secondary text-muted"
                      : undefined
                  }
                >
                  <item.Icon aria-hidden="true" />
                </KPI.Icon>
                <KPI.Title>{item.title}</KPI.Title>
              </KPI.Header>
              <KPI.Content>
                {item.count === undefined ? (
                  <Skeleton className="h-8 w-16 rounded-md" />
                ) : (
                  <KPI.Value
                    className="tabular-nums"
                    maximumFractionDigits={0}
                    value={item.count}
                  />
                )}
              </KPI.Content>
              <KPI.Footer>
                <NextLink
                  href={item.href}
                  className="text-sm font-medium text-accent no-underline hover:underline"
                >
                  {item.linkLabel}
                </NextLink>
              </KPI.Footer>
            </KPI>
          </Fragment>
        );
      })}
    </KPIGroup>
  );
}

function EquipmentTableSection({
  filters,
  todayStartMs,
  fromQuery,
  hasActiveFilters,
  onClearFilters,
}: {
  filters: EquipmentListFilters;
  todayStartMs: number;
  fromQuery: string;
  hasActiveFilters: boolean;
  onClearFilters: () => void;
}) {
  const { results, status, loadMore } = usePaginatedQuery(
    api.equipment.list,
    {
      search: filters.q.length > 0 ? filters.q : undefined,
      type: filters.tip,
      status: filters.status,
      todayStartMs,
    },
    { initialNumItems: PAGE_SIZE },
  );

  const [hasLoaded, setHasLoaded] = useState(status !== "LoadingFirstPage");
  const [previousRows, setPreviousRows] = useState<EquipmentRow[]>(EMPTY_ROWS);
  const [statusTargetId, setStatusTargetId] = useState<Id<"equipment"> | null>(null);
  const [isStatusOpen, setIsStatusOpen] = useState(false);

  if (status !== "LoadingFirstPage") {
    if (!hasLoaded) {
      setHasLoaded(true);
    }
    if (previousRows !== results) {
      setPreviousRows(results);
    }
  }

  const isFirstLoad = !hasLoaded && status === "LoadingFirstPage";
  const isRefetching = hasLoaded && status === "LoadingFirstPage";
  const displayedRows = isRefetching ? previousRows : results;

  const handleOpenStatusChange = useCallback((equipmentId: Id<"equipment">) => {
    setStatusTargetId(equipmentId);
    setIsStatusOpen(true);
  }, []);

  const columns = useMemo(
    () => buildColumns(fromQuery, handleOpenStatusChange),
    [fromQuery, handleOpenStatusChange],
  );

  const statusAnnouncement = useMemo(() => {
    if (isFirstLoad || isRefetching) {
      return "";
    }
    if (displayedRows.length === 0) {
      return hasActiveFilters
        ? "Nema rezultata za izabrane filtere."
        : "Nema opreme u katalogu.";
    }
    return `Prikazano ${displayedRows.length} stavki opreme.`;
  }, [displayedRows.length, hasActiveFilters, isFirstLoad, isRefetching]);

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
                Pokušaj sa drugim pojmom pretrage ili poništi aktivne filtere.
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
              <Box aria-hidden="true" />
            </EmptyState.Media>
            <EmptyState.Title>Nema opreme u katalogu</EmptyState.Title>
            <EmptyState.Description>
              Dodaj prvu jedinicu opreme kako bi bila dostupna za iznajmljivanje.
            </EmptyState.Description>
          </EmptyState.Header>
          <EmptyState.Content>
            <NextLink
              href="/oprema/dodaj"
              className={buttonVariants({ size: "sm", variant: "primary" })}
            >
              <Plus className="size-4" aria-hidden="true" />
              Dodaj opremu
            </NextLink>
          </EmptyState.Content>
        </EmptyState>
      </div>
    );
  }, [hasActiveFilters, onClearFilters]);

  const footer =
    !isFirstLoad && displayedRows.length > 0 ? (
      <>
        <span className="text-sm text-muted tabular-nums">
          Učitano {displayedRows.length} stavki
        </span>
        {status === "CanLoadMore" || status === "LoadingMore" ? (
          <Button
            size="sm"
            variant="outline"
            isPending={status === "LoadingMore"}
            isDisabled={status === "LoadingMore"}
            onPress={() => loadMore(PAGE_SIZE)}
          >
            {status === "LoadingMore" ? "Učitavanje…" : "Učitaj još"}
          </Button>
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
          aria-labelledby="equipment-heading"
          columns={SKELETON_COLUMNS}
          data={SKELETON_ROWS}
          getRowId={getRowId}
          variant="primary"
        />
      ) : (
        <DataGrid
          aria-labelledby="equipment-heading"
          columns={columns}
          data={displayedRows}
          footer={footer}
          footerClassName="justify-between flex-wrap gap-3"
          getRowId={getRowId}
          renderEmptyState={renderEmptyState}
          variant="primary"
        />
      )}

      <StatusChangeDialog
        equipmentId={statusTargetId}
        isOpen={isStatusOpen}
        onOpenChange={setIsStatusOpen}
      />
    </div>
  );
}

export function EquipmentOverview() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const todayStartMs = useBelgradeTodayStartMs();

  const filters = useMemo(
    () => parseEquipmentSearchParams(searchParams),
    [searchParams],
  );

  const [searchInput, setSearchInput] = useState(filters.q);
  const [prevUrlQ, setPrevUrlQ] = useState(filters.q);
  const [retryCounter, setRetryCounter] = useState(0);

  if (filters.q !== prevUrlQ) {
    setPrevUrlQ(filters.q);
    setSearchInput(filters.q);
  }

  const debounceTimerRef = useRef<number | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const latestFiltersRef = useRef(filters);
  const latestSearchInputRef = useRef(searchInput);

  useEffect(() => {
    latestFiltersRef.current = filters;
  }, [filters]);

  useEffect(() => {
    latestSearchInputRef.current = searchInput;
  }, [searchInput]);

  const buildTargetUrl = useCallback(
    (nextFilters: EquipmentListFilters) =>
      `${pathname}${buildEquipmentSearchParams(nextFilters)}`,
    [pathname],
  );

  const applyFilters = useCallback(
    (nextFilters: EquipmentListFilters, historyMode: "push" | "replace") => {
      latestFiltersRef.current = nextFilters;
      const target = buildTargetUrl(nextFilters);
      if (historyMode === "replace") {
        router.replace(target, { scroll: false });
      } else {
        router.push(target, { scroll: false });
      }
    },
    [buildTargetUrl, router],
  );

  const updateFacetFilter = useCallback(
    (patch: Partial<Pick<EquipmentListFilters, "tip" | "status">>) => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      const nextFilters: EquipmentListFilters = {
        ...latestFiltersRef.current,
        ...patch,
        q: latestSearchInputRef.current.trim(),
      };
      applyFilters(nextFilters, "push");
    },
    [applyFilters],
  );

  const handleSearchChange = useCallback(
    (nextValue: string) => {
      latestSearchInputRef.current = nextValue;
      setSearchInput(nextValue);
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      const trimmed = nextValue.trim();
      if (trimmed.length === 0) {
        if (latestFiltersRef.current.q.length > 0) {
          applyFilters({ ...latestFiltersRef.current, q: "" }, "replace");
        }
        return;
      }

      debounceTimerRef.current = window.setTimeout(() => {
        debounceTimerRef.current = null;
        applyFilters(
          { ...latestFiltersRef.current, q: latestSearchInputRef.current },
          "replace",
        );
      }, SEARCH_DEBOUNCE_MS);
    },
    [applyFilters],
  );

  const clearAllFilters = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    latestSearchInputRef.current = "";
    setSearchInput("");
    applyFilters({ q: "" }, "push");
  }, [applyFilters]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.key !== "/" ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.shiftKey
      ) {
        return;
      }
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      searchInputRef.current?.focus();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const hasActiveFilters = Boolean(filters.q || filters.tip || filters.status);

  const fromQuery = useMemo(() => {
    if (!hasActiveFilters) {
      return "";
    }
    const currentUrl = buildTargetUrl(filters);
    return `?from=${encodeURIComponent(currentUrl)}`;
  }, [buildTargetUrl, filters, hasActiveFilters]);

  const queryResetKey = `${filters.q}|${filters.tip ?? ""}|${filters.status ?? ""}|${retryCounter}`;

  return (
    <section className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 id="equipment-heading" className="text-2xl font-semibold tracking-tight">
            Pregled opreme
          </h1>
          <p className="text-sm text-muted">
            Katalog opreme, statusi dostupnosti i raspored redovnih kontrola.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <NextLink href="/oprema/mesto/qr" className={buttonVariants({ variant: "outline" })}>
            <QrCode className="size-4" aria-hidden="true" />
            QR kod mesta
          </NextLink>
          <NextLink href="/oprema/dodaj" className={buttonVariants({ variant: "primary" })}>
            <Plus className="size-4" aria-hidden="true" />
            Dodaj opremu
          </NextLink>
        </div>
      </header>

      <QueryErrorBoundary
        title="Greška pri učitavanju opreme"
        description="Došlo je do greške prilikom preuzimanja podataka sa servera."
        resetKey={`counters-${retryCounter}`}
        onRetry={() => setRetryCounter((n) => n + 1)}
      >
        <CountersStrip todayStartMs={todayStartMs} />
      </QueryErrorBoundary>

      <div className="flex flex-col gap-3">
        <div
          role="toolbar"
          aria-label="Filteri opreme"
          className="flex flex-wrap items-center gap-3"
        >
          <SearchField
            aria-label="Pretraga opreme"
            className="w-full sm:w-72"
            name="q"
            value={searchInput}
            onChange={handleSearchChange}
          >
            <SearchField.Group>
              <SearchField.SearchIcon />
              <SearchField.Input
                aria-label="Pretraga opreme"
                ref={searchInputRef}
                placeholder="Pretraži opremu… (/)"
              />
              <SearchField.ClearButton />
            </SearchField.Group>
          </SearchField>

          <Select
            aria-label="Tip opreme"
            className="w-full sm:w-48"
            placeholder="Svi tipovi"
            value={filters.tip ?? null}
            onChange={(key) => {
              const nextTip =
                typeof key === "string" && isEquipmentTypeFilter(key)
                  ? key
                  : undefined;
              updateFacetFilter({ tip: nextTip });
            }}
            onClear={() => updateFacetFilter({ tip: undefined })}
          >
            <Select.Trigger>
              <Select.Value />
              <Select.ClearButton />
              <Select.Indicator />
            </Select.Trigger>
            <Select.Popover>
              <ListBox aria-label="Tipovi opreme">
                {EQUIPMENT_FILTER_TYPES.map((type) => (
                  <ListBox.Item
                    key={type}
                    id={type}
                    textValue={EQUIPMENT_TYPE_LABELS[type]}
                  >
                    {EQUIPMENT_TYPE_LABELS[type]}
                    <ListBox.ItemIndicator />
                  </ListBox.Item>
                ))}
              </ListBox>
            </Select.Popover>
          </Select>

          <Select
            aria-label="Status opreme"
            className="w-full sm:w-48"
            placeholder="Svi statusi"
            value={filters.status ?? null}
            onChange={(key) => {
              const nextStatus =
                typeof key === "string" && isEquipmentStatusFilter(key)
                  ? key
                  : undefined;
              updateFacetFilter({ status: nextStatus });
            }}
            onClear={() => updateFacetFilter({ status: undefined })}
          >
            <Select.Trigger>
              <Select.Value />
              <Select.ClearButton />
              <Select.Indicator />
            </Select.Trigger>
            <Select.Popover>
              <ListBox aria-label="Statusi opreme">
                {EQUIPMENT_FILTER_STATUSES.map((status) => (
                  <ListBox.Item
                    key={status}
                    id={status}
                    textValue={EQUIPMENT_STATUS_LABELS[status]}
                  >
                    {EQUIPMENT_STATUS_LABELS[status]}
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
              <Chip size="sm" variant="soft">
                <Chip.Label>Pretraga: {filters.q}</Chip.Label>
                <Button
                  isIconOnly
                  aria-label="Ukloni filter pretrage"
                  className="size-4 min-w-4 rounded-full p-0"
                  size="sm"
                  variant="ghost"
                  onPress={() => handleSearchChange("")}
                >
                  <Xmark className="size-3" aria-hidden="true" />
                </Button>
              </Chip>
            ) : null}

            {filters.tip ? (
              <Chip size="sm" variant="soft">
                <Chip.Label>Tip: {EQUIPMENT_TYPE_LABELS[filters.tip]}</Chip.Label>
                <Button
                  isIconOnly
                  aria-label="Ukloni filter tipa"
                  className="size-4 min-w-4 rounded-full p-0"
                  size="sm"
                  variant="ghost"
                  onPress={() => updateFacetFilter({ tip: undefined })}
                >
                  <Xmark className="size-3" aria-hidden="true" />
                </Button>
              </Chip>
            ) : null}

            {filters.status ? (
              <Chip size="sm" variant="soft">
                <Chip.Label>
                  Status: {EQUIPMENT_STATUS_LABELS[filters.status]}
                </Chip.Label>
                <Button
                  isIconOnly
                  aria-label="Ukloni filter statusa"
                  className="size-4 min-w-4 rounded-full p-0"
                  size="sm"
                  variant="ghost"
                  onPress={() => updateFacetFilter({ status: undefined })}
                >
                  <Xmark className="size-3" aria-hidden="true" />
                </Button>
              </Chip>
            ) : null}

            <Button size="sm" variant="ghost" onPress={clearAllFilters}>
              Poništi filtere
            </Button>
          </div>
        ) : null}
      </div>

      <QueryErrorBoundary
        title="Greška pri učitavanju opreme"
        description="Došlo je do greške prilikom preuzimanja podataka sa servera."
        resetKey={queryResetKey}
        onRetry={() => setRetryCounter((n) => n + 1)}
      >
        <EquipmentTableSection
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
