"use client";

import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import NextLink from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  CircleInfo,
  TriangleExclamation,
} from "@gravity-ui/icons";
import { Button, ListBox, Select, Tooltip } from "@heroui/react";
import { EmptyState, Segment } from "@heroui-pro/react";
import { api } from "@bumerang/backend/convex/_generated/api";
import { EQUIPMENT_TYPE_LABELS } from "@bumerang/backend/convex/lib/equipmentMeta";
import {
  belgradeDayStart,
  formatBelgradeTime,
  nextWorkingDayStart,
} from "@bumerang/backend/convex/lib/time";
import { getRentalOverdueInfo } from "@bumerang/backend/convex/lib/rentalMeta";
import { QueryErrorBoundary } from "@/components/query-error-boundary";
import { useBelgradeNowMinuteMs } from "@/lib/clock";
import {
  buildCalendarDayBlocks,
  buildRentalCalendarParams,
  type CalendarBlock,
  findCalendarEndangeredIds,
  formatCalendarDayLabel,
  formatCalendarWeekLabel,
  getCalendarDays,
  getDefaultCalendarDayStart,
  parseRentalCalendarParams,
  pruneMissingCalendarEquipmentFilter,
  type RentalCalendarSelection,
  type RentalCalendarView,
  shiftCalendarPeriod,
} from "@/lib/rental-calendar";
import { RENTAL_STATE_LABELS } from "@/lib/rental-list";
import { useBelgradeTodayStartMs } from "@/lib/today";

const CALENDAR_PATH = "/kalendar";
const RENTALS_PATH = "/iznajmljivanja";
const HEADING_ID = "calendar-heading";
const PERIOD_LABEL_ID = "calendar-period-label";

/** Row labels of the 08:00-20:00 day grid, one per working hour. */
const HOUR_LABELS = Array.from(
  { length: 12 },
  (_, index) => `${String(8 + index).padStart(2, "0")}:00`,
);
const HOUR_ROW_REM = 4;
const TIME_COLUMN_REM = 4;
const EQUIPMENT_COLUMN_MIN_REM = 10;

type CalendarResult = FunctionReturnType<typeof api.adminRentals.calendar>;
type CalendarPayload = Extract<CalendarResult, { status: "ok" }>;
type CalendarEquipment = CalendarPayload["equipment"][number];
type CalendarRental = CalendarPayload["rentals"][number];
type EquipmentOption = FunctionReturnType<typeof api.adminRentals.equipmentOptions>["items"][number];

type BlockTone = "reserved" | "active" | "overdue" | "completed" | "closed";

const BLOCK_TONE_CLASSES = {
  reserved: "border-default bg-default-soft text-default-soft-foreground",
  active: "border-accent bg-accent-soft text-accent-soft-foreground",
  overdue: "border-danger bg-danger-soft text-danger-soft-foreground",
  completed: "border-success bg-success-soft text-success-soft-foreground",
  closed: "border-warning bg-warning-soft text-warning-soft-foreground",
} as const satisfies Record<BlockTone, string>;

const LEGEND_ITEMS = [
  { tone: "reserved", label: "Rezervisano", dotClass: "bg-default" },
  { tone: "active", label: "Aktivno", dotClass: "bg-accent" },
  { tone: "overdue", label: "Prekoračenje", dotClass: "bg-danger" },
  { tone: "completed", label: "Završeno", dotClass: "bg-success" },
  { tone: "closed", label: "Zatvoreno", dotClass: "bg-warning" },
] as const satisfies ReadonlyArray<{ tone: BlockTone; label: string; dotClass: string }>;

const PERIOD_LABELS = {
  day: { previous: "Prethodni dan", next: "Sledeći dan" },
  week: { previous: "Prethodna nedelja", next: "Sledeća nedelja" },
} as const satisfies Record<RentalCalendarView, { previous: string; next: string }>;

type DisplayBlock = CalendarBlock & { tone: BlockTone; stateLabel: string };

function joinClasses(...parts: Array<string | false | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

function toDisplayBlock(block: CalendarBlock, rental: CalendarRental, nowMs: number): DisplayBlock {
  const isOverdue =
    block.state === "active" && getRentalOverdueInfo(rental, nowMs)?.kind === "active";
  const tone: BlockTone = isOverdue
    ? "overdue"
    : block.state === "active" ||
        block.state === "completed" ||
        block.state === "closed"
      ? block.state
      : "reserved";
  return {
    ...block,
    tone,
    stateLabel: isOverdue ? "Prekoračenje" : RENTAL_STATE_LABELS[block.state],
  };
}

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

/** "Prikazano 1 iznajmljivanje", "Prikazano 2 iznajmljivanja", "Prikazano 21 iznajmljivanje". */
function formatShownRentals(count: number): string {
  return `Prikazano ${count} ${pluralSr(count, "iznajmljivanje", "iznajmljivanja", "iznajmljivanja")}`;
}

function formatBlockTime(block: CalendarBlock): string {
  return `${formatBelgradeTime(block.startMs)}–${formatBelgradeTime(block.endMs)}`;
}

function blockHref(block: CalendarBlock, fromQuery: string): string {
  return `${RENTALS_PATH}/${block.rentalId}${fromQuery}`;
}

function EndangeredMark() {
  return (
    <>
      <TriangleExclamation className="size-3 shrink-0 text-warning" aria-hidden="true" />
      <span className="sr-only">Ugrožena rezervacija</span>
    </>
  );
}

function CalendarLegend() {
  return (
    <ul aria-label="Legenda" className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
      {LEGEND_ITEMS.map((item) => (
        <li key={item.tone} className="flex items-center gap-1.5 text-xs text-muted">
          <span aria-hidden="true" className={joinClasses("size-2.5 rounded-full", item.dotClass)} />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

function DayBlockLink({
  block,
  equipmentName,
  fromQuery,
}: {
  block: DisplayBlock;
  equipmentName: string;
  fromQuery: string;
}) {
  const widthPercent = 100 / block.laneCount;
  return (
    <div
      className="absolute p-0.5"
      style={{
        top: `${block.topPercent}%`,
        height: `${block.heightPercent}%`,
        left: `${block.lane * widthPercent}%`,
        width: `${widthPercent}%`,
      }}
    >
      <NextLink
        href={blockHref(block, fromQuery)}
        className={joinClasses(
          "flex h-full min-w-0 flex-col gap-0.5 overflow-hidden rounded-lg border-l-4 px-2 py-1 text-xs no-underline transition-shadow",
          "hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
          BLOCK_TONE_CLASSES[block.tone],
          block.isEndangered && "ring-2 ring-warning",
        )}
      >
        <span className="flex min-w-0 items-center gap-1">
          {block.isEndangered ? <EndangeredMark /> : null}
          <span className="truncate font-medium">{block.userName}</span>
        </span>
        <span className="truncate">{block.stateLabel}</span>
        <span className="truncate tabular-nums opacity-80">{formatBlockTime(block)}</span>
        <span className="sr-only">, {equipmentName}</span>
      </NextLink>
    </div>
  );
}

function DayView({
  equipment,
  blocks,
  fromQuery,
}: {
  equipment: readonly CalendarEquipment[];
  blocks: readonly DisplayBlock[];
  fromQuery: string;
}) {
  const blocksByEquipment = useMemo(() => {
    const map = new Map<string, DisplayBlock[]>();
    for (const block of blocks) {
      const list = map.get(block.equipmentId);
      if (list === undefined) {
        map.set(block.equipmentId, [block]);
      } else {
        list.push(block);
      }
    }
    return map;
  }, [blocks]);

  const gridTemplateColumns = `${TIME_COLUMN_REM}rem repeat(${equipment.length}, minmax(${EQUIPMENT_COLUMN_MIN_REM}rem, 1fr))`;
  const minWidth = `${TIME_COLUMN_REM + equipment.length * EQUIPMENT_COLUMN_MIN_REM}rem`;
  const bodyHeight = `${HOUR_LABELS.length * HOUR_ROW_REM}rem`;

  return (
    <div
      role="region"
      aria-labelledby={`${HEADING_ID} ${PERIOD_LABEL_ID}`}
      tabIndex={0}
      className="max-h-[70vh] overflow-auto rounded-2xl border border-border bg-surface focus-visible:outline-2 focus-visible:outline-focus"
    >
      <div className="grid" style={{ gridTemplateColumns, minWidth }}>
        <div className="sticky top-0 left-0 z-30 border-b border-border bg-surface" />
        {equipment.map((item) => (
          <div
            key={item._id}
            className="sticky top-0 z-10 flex min-w-0 flex-col border-b border-l border-border bg-surface px-3 py-2"
          >
            <span className="text-sm font-medium break-words text-foreground">{item.name}</span>
            <span className="text-xs text-muted">{EQUIPMENT_TYPE_LABELS[item.type]}</span>
          </div>
        ))}

        <div className="sticky left-0 z-20 bg-surface" style={{ height: bodyHeight }}>
          {HOUR_LABELS.map((label) => (
            <div
              key={label}
              className="border-b border-border px-2 pt-1 text-xs text-muted tabular-nums"
              style={{ height: `${HOUR_ROW_REM}rem` }}
            >
              {label}
            </div>
          ))}
        </div>
        {equipment.map((item) => (
          <div
            key={item._id}
            className="relative border-l border-border"
            style={{ height: bodyHeight }}
          >
            {HOUR_LABELS.map((label) => (
              <div
                key={label}
                aria-hidden="true"
                className="border-b border-border"
                style={{ height: `${HOUR_ROW_REM}rem` }}
              />
            ))}
            {(blocksByEquipment.get(item._id) ?? []).map((block) => (
              <DayBlockLink
                key={block.rentalId}
                block={block}
                equipmentName={item.name}
                fromQuery={fromQuery}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function WeekView({
  equipment,
  days,
  blocksByDay,
  fromQuery,
}: {
  equipment: readonly CalendarEquipment[];
  days: readonly number[];
  blocksByDay: ReadonlyMap<number, readonly DisplayBlock[]>;
  fromQuery: string;
}) {
  return (
    <div
      role="region"
      aria-labelledby={HEADING_ID}
      tabIndex={0}
      className="overflow-x-auto rounded-2xl border border-border bg-surface focus-visible:outline-2 focus-visible:outline-focus"
    >
      <table aria-labelledby={HEADING_ID} className="w-full min-w-[720px] table-fixed border-collapse">
        <thead>
          <tr>
            <th
              scope="col"
              className="w-44 border-b border-border px-3 py-2 text-left text-xs font-medium text-muted"
            >
              Oprema
            </th>
            {days.map((dayStartMs) => {
              const [weekday, date] = formatCalendarDayLabel(dayStartMs).split(", ");
              return (
                <th
                  key={dayStartMs}
                  scope="col"
                  className="border-b border-l border-border px-3 py-2 text-left text-xs font-medium text-muted"
                >
                  <span className="block text-foreground">{weekday}</span>
                  <span className="block tabular-nums">{date}</span>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {equipment.map((item) => (
            <tr key={item._id} className="align-top">
              <th
                scope="row"
                className="border-b border-border px-3 py-2 text-left align-top font-normal"
              >
                <span className="block text-sm font-medium break-words text-foreground">
                  {item.name}
                </span>
                <span className="block text-xs text-muted">
                  {EQUIPMENT_TYPE_LABELS[item.type]}
                </span>
              </th>
              {days.map((dayStartMs) => {
                const cellBlocks = (blocksByDay.get(dayStartMs) ?? []).filter(
                  (block) => block.equipmentId === item._id,
                );
                return (
                  <td key={dayStartMs} className="border-b border-l border-border p-1.5">
                    {cellBlocks.length === 0 ? (
                      <span className="block px-1 py-0.5 text-xs text-muted">
                        <span aria-hidden="true">—</span>
                        <span className="sr-only">Nema rezervacija</span>
                      </span>
                    ) : (
                      <ul className="flex flex-col gap-1">
                        {cellBlocks.map((block) => (
                          <li key={block.rentalId}>
                            <NextLink
                              href={blockHref(block, fromQuery)}
                              className={joinClasses(
                                "flex min-w-0 flex-col rounded-md border-l-4 px-2 py-1 text-xs no-underline transition-shadow",
                                "hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
                                BLOCK_TONE_CLASSES[block.tone],
                                block.isEndangered && "ring-2 ring-warning",
                              )}
                            >
                              <span className="flex min-w-0 items-center gap-1 tabular-nums">
                                {block.isEndangered ? <EndangeredMark /> : null}
                                {formatBlockTime(block)}
                              </span>
                              <span className="font-medium break-words">{block.userName}</span>
                              <span>{block.stateLabel}</span>
                            </NextLink>
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CalendarLoading() {
  return (
    <div
      aria-hidden="true"
      className="h-96 animate-pulse rounded-2xl border border-border bg-surface-secondary"
    />
  );
}

function CalendarBody({
  selection,
  fromQuery,
  onNavigate,
}: {
  selection: RentalCalendarSelection;
  fromQuery: string;
  onNavigate: (next: RentalCalendarSelection) => void;
}) {
  const nowMs = useBelgradeNowMinuteMs();
  // Derived from nowMs so the block helper and the endangered rule agree on "today".
  const clockTodayStartMs = belgradeDayStart(nowMs);

  // inspect-ignore query-without-error-branch: Convex useQuery throws to the local QueryErrorBoundary around this body in RentalCalendar, which renders the message and retry.
  const result = useQuery(api.adminRentals.calendar, {
    dayStartMs: selection.dayStartMs,
    view: selection.view,
    equipmentId: selection.equipmentId,
  });

  // Identifies the period and filter a result belongs to: view, first day of the range, oprema.
  const selectionKey = `${selection.view}|${getCalendarDays(selection.dayStartMs, selection.view)[0]}|${selection.equipmentId ?? ""}`;

  const [previous, setPrevious] = useState<{
    key: string;
    payload: CalendarPayload;
  } | null>(null);
  if (result?.status === "ok" && previous?.payload !== result) {
    setPrevious({ key: selectionKey, payload: result });
  }

  // Keep the previous result only for a refetch of the same period and filter, and only when it
  // had rentals to keep. A new day, week or equipment filter shows the loading placeholder so the
  // old period's blocks never sit under the new toolbar label.
  const isRefetching =
    result === undefined &&
    previous !== null &&
    previous.key === selectionKey &&
    previous.payload.rentals.length > 0;
  const current: CalendarResult | undefined = isRefetching ? previous.payload : result;

  const payload = current?.status === "ok" ? current : null;
  const rentals = payload?.rentals;

  const endangeredIds = useMemo(
    () =>
      rentals === undefined
        ? new Set<string>()
        : findCalendarEndangeredIds(rentals, nowMs, clockTodayStartMs),
    [rentals, nowMs, clockTodayStartMs],
  );

  const blocksByDay = useMemo(() => {
    const map = new Map<number, DisplayBlock[]>();
    if (payload === null) {
      return map;
    }
    const rentalById = new Map(payload.rentals.map((rental) => [rental._id as string, rental]));
    for (const day of payload.days) {
      const dayBlocks = buildCalendarDayBlocks({
        rentals: payload.rentals,
        dayStartMs: day.dayStartMs,
        nowMs,
        todayStartMs: clockTodayStartMs,
        endangeredIds,
      });
      map.set(
        day.dayStartMs,
        dayBlocks.map((block) => toDisplayBlock(block, rentalById.get(block.rentalId)!, nowMs)),
      );
    }
    return map;
  }, [payload, nowMs, clockTodayStartMs, endangeredIds]);

  const shownRentalIds = new Set<string>();
  for (const dayBlocks of blocksByDay.values()) {
    for (const block of dayBlocks) {
      shownRentalIds.add(block.rentalId);
    }
  }
  const blockCount = shownRentalIds.size;

  const isWeekendDay = payload !== null && selection.view === "day" && !payload.isWorkingDay;
  const isEmptyPeriod = payload !== null && !isWeekendDay && blockCount === 0;
  const showGrid =
    payload !== null &&
    !isWeekendDay &&
    payload.equipment.length > 0 &&
    (blockCount > 0 || selection.equipmentId !== undefined);

  let statusAnnouncement = "";
  if (payload !== null && !isRefetching) {
    if (isWeekendDay) {
      statusAnnouncement = "Subota i nedelja nemaju termine.";
    } else if (isEmptyPeriod) {
      statusAnnouncement = "Nema rezervacija u izabranom periodu.";
    } else {
      statusAnnouncement = `${formatShownRentals(blockCount)}.`;
    }
  }

  let content: ReactNode;
  if (current === undefined) {
    content = <CalendarLoading />;
  } else if (current.status === "invalid_day") {
    content = (
      <div className="rounded-2xl border border-border bg-surface py-6">
        <EmptyState size="sm">
          <EmptyState.Header>
            <EmptyState.Media variant="icon">
              <Calendar aria-hidden="true" />
            </EmptyState.Media>
            <EmptyState.Title>Izabrani dan nije ispravan.</EmptyState.Title>
            <EmptyState.Description>Izaberi drugi dan/nedelju.</EmptyState.Description>
          </EmptyState.Header>
        </EmptyState>
      </div>
    );
  } else if (isWeekendDay) {
    content = (
      <div className="rounded-2xl border border-border bg-surface py-6">
        <EmptyState size="sm">
          <EmptyState.Header>
            <EmptyState.Media variant="icon">
              <Calendar aria-hidden="true" />
            </EmptyState.Media>
            <EmptyState.Title>Subota i nedelja nemaju termine.</EmptyState.Title>
          </EmptyState.Header>
          <EmptyState.Content>
            <Button
              size="sm"
              variant="outline"
              onPress={() =>
                onNavigate({ ...selection, dayStartMs: nextWorkingDayStart(selection.dayStartMs) })
              }
            >
              Sledeći radni dan
            </Button>
          </EmptyState.Content>
        </EmptyState>
      </div>
    );
  } else if (!showGrid) {
    content = (
      <div className="rounded-2xl border border-border bg-surface py-6">
        <EmptyState size="sm">
          <EmptyState.Header>
            <EmptyState.Media variant="icon">
              <Calendar aria-hidden="true" />
            </EmptyState.Media>
            <EmptyState.Title>Nema rezervacija u izabranom periodu.</EmptyState.Title>
            <EmptyState.Description>Izaberi drugi dan/nedelju.</EmptyState.Description>
          </EmptyState.Header>
        </EmptyState>
      </div>
    );
  } else if (payload !== null) {
    const days = payload.days.map((day) => day.dayStartMs);
    content = (
      <>
        {isEmptyPeriod ? (
          <p className="text-sm text-muted">Nema rezervacija u izabranom periodu.</p>
        ) : null}
        {selection.view === "day" ? (
          <DayView
            equipment={payload.equipment}
            blocks={blocksByDay.get(days[0]) ?? []}
            fromQuery={fromQuery}
          />
        ) : (
          <WeekView
            equipment={payload.equipment}
            days={days}
            blocksByDay={blocksByDay}
            fromQuery={fromQuery}
          />
        )}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-3" aria-busy={current === undefined || isRefetching}>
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
      {content}
      {payload?.truncated ? (
        <p className="flex items-start gap-2 text-sm text-muted">
          <CircleInfo className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          Prikazano je najviše 500 iznajmljivanja u periodu, uz sva aktivna. Suzi filter opreme.
        </p>
      ) : null}
    </div>
  );
}

function CalendarEquipmentFilter({
  selection,
  onChange,
  onPrune,
}: {
  selection: RentalCalendarSelection;
  onChange: (equipmentId: string | undefined) => void;
  onPrune: (next: RentalCalendarSelection) => void;
}) {
  const options = useQuery(api.adminRentals.equipmentOptions, {});
  const equipmentItems: EquipmentOption[] | undefined = options?.items;

  useEffect(() => {
    if (equipmentItems === undefined) {
      return;
    }
    const pruned = pruneMissingCalendarEquipmentFilter(
      selection,
      equipmentItems.map((item) => item._id),
    );
    if (pruned !== selection) {
      onPrune(pruned);
    }
  }, [equipmentItems, selection, onPrune]);

  const isKnownSelection =
    selection.equipmentId !== undefined &&
    equipmentItems?.some((item) => item._id === selection.equipmentId) === true;

  return (
    <Select
      aria-label="Oprema"
      className="w-full sm:w-64"
      placeholder={equipmentItems === undefined ? "Učitavanje opreme…" : "Sva oprema"}
      isDisabled={equipmentItems === undefined}
      value={isKnownSelection ? (selection.equipmentId ?? null) : null}
      onChange={(key) => {
        onChange(typeof key === "string" && key.length > 0 ? key : undefined);
      }}
      onClear={() => onChange(undefined)}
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
  );
}

export function RentalCalendar() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const todayStartMs = useBelgradeTodayStartMs();
  const [filterRetryCounter, setFilterRetryCounter] = useState(0);
  const [calendarRetryCounter, setCalendarRetryCounter] = useState(0);

  const selection = useMemo(
    () => parseRentalCalendarParams(searchParams, todayStartMs),
    [searchParams, todayStartMs],
  );

  const navigate = useCallback(
    (next: RentalCalendarSelection, historyMode: "push" | "replace") => {
      const target = `${CALENDAR_PATH}${buildRentalCalendarParams(next)}`;
      if (historyMode === "replace") {
        router.replace(target, { scroll: false });
      } else {
        router.push(target, { scroll: false });
      }
    },
    [router],
  );

  const pushSelection = useCallback(
    (next: RentalCalendarSelection) => navigate(next, "push"),
    [navigate],
  );

  // One-shot guard: replace the URL once per stale `oprema` id, never in a loop.
  const prunedOpremaRef = useRef<string | null>(null);
  const handlePrune = useCallback(
    (next: RentalCalendarSelection) => {
      const dropped = selection.equipmentId ?? null;
      if (dropped === null || prunedOpremaRef.current === dropped) {
        return;
      }
      prunedOpremaRef.current = dropped;
      navigate(next, "replace");
    },
    [navigate, selection.equipmentId],
  );

  useEffect(() => {
    if (selection.equipmentId === undefined) {
      prunedOpremaRef.current = null;
    }
  }, [selection.equipmentId]);

  const days = getCalendarDays(selection.dayStartMs, selection.view);
  const periodLabel =
    selection.view === "day"
      ? formatCalendarDayLabel(selection.dayStartMs)
      : formatCalendarWeekLabel(days);
  const periodNav = PERIOD_LABELS[selection.view];

  const calendarQuery = buildRentalCalendarParams(selection);
  const fromQuery = `?from=${encodeURIComponent(`${CALENDAR_PATH}${calendarQuery}`)}`;

  const shift = (direction: -1 | 1) =>
    pushSelection({
      ...selection,
      dayStartMs: shiftCalendarPeriod(selection.dayStartMs, selection.view, direction),
    });

  return (
    <section className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 id={HEADING_ID} className="text-2xl font-semibold tracking-tight">
          Kalendar rezervacija
        </h1>
        <p className="text-sm text-muted">Zauzetost opreme po danu i nedelji.</p>
      </header>

      <div className="flex flex-col gap-3">
        <div
          role="toolbar"
          aria-label="Izbor perioda"
          className="flex flex-wrap items-center gap-3"
        >
          <Segment
            aria-label="Prikaz"
            size="sm"
            selectedKey={selection.view}
            onSelectionChange={(key) => {
              const view: RentalCalendarView = key === "week" ? "week" : "day";
              if (view !== selection.view) {
                pushSelection({ ...selection, view });
              }
            }}
          >
            <Segment.Item id="day">Dan</Segment.Item>
            <Segment.Item id="week">Nedelja</Segment.Item>
          </Segment>

          <div className="flex items-center gap-1">
            <Tooltip delay={0}>
              <Button
                isIconOnly
                size="sm"
                variant="ghost"
                aria-label={periodNav.previous}
                onPress={() => shift(-1)}
              >
                <ChevronLeft className="size-4" aria-hidden="true" />
              </Button>
              <Tooltip.Content>
                <p>{periodNav.previous}</p>
              </Tooltip.Content>
            </Tooltip>
            <Tooltip delay={0}>
              <Button
                isIconOnly
                size="sm"
                variant="ghost"
                aria-label={periodNav.next}
                onPress={() => shift(1)}
              >
                <ChevronRight className="size-4" aria-hidden="true" />
              </Button>
              <Tooltip.Content>
                <p>{periodNav.next}</p>
              </Tooltip.Content>
            </Tooltip>
          </div>

          <p
            id={PERIOD_LABEL_ID}
            aria-live="polite"
            className="min-w-0 text-sm font-medium text-foreground tabular-nums"
          >
            {periodLabel}
          </p>

          <Button
            size="sm"
            variant="outline"
            onPress={() =>
              pushSelection({ ...selection, dayStartMs: getDefaultCalendarDayStart(todayStartMs) })
            }
          >
            Danas
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <QueryErrorBoundary
            title="Greška pri učitavanju opreme"
            description="Spisak opreme za filter nije mogao da se preuzme sa servera."
            resetKey={`filter-${filterRetryCounter}`}
            onRetry={() => setFilterRetryCounter((n) => n + 1)}
          >
            <CalendarEquipmentFilter
              selection={selection}
              onChange={(equipmentId) => pushSelection({ ...selection, equipmentId })}
              onPrune={handlePrune}
            />
          </QueryErrorBoundary>
          <CalendarLegend />
        </div>
      </div>

      <QueryErrorBoundary
        title="Greška pri učitavanju kalendara"
        description="Došlo je do greške prilikom preuzimanja podataka sa servera."
        resetKey={`${calendarQuery}|${calendarRetryCounter}`}
        onRetry={() => setCalendarRetryCounter((n) => n + 1)}
      >
        <CalendarBody
          key={calendarRetryCounter}
          selection={selection}
          fromQuery={fromQuery}
          onNavigate={pushSelection}
        />
      </QueryErrorBoundary>
    </section>
  );
}
