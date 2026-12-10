"use client";

import { useRef, useState } from "react";
import NextLink from "next/link";
import { useQuery } from "convex/react";
import { ShieldCheck } from "@gravity-ui/icons";
import { Button, Card, Chip, Skeleton, Table } from "@heroui/react";
import { EmptyState } from "@heroui-pro/react";
import { api } from "@bumerang/backend/convex/_generated/api";
import type { FunctionReturnType } from "convex/server";
import { InspectionDialog } from "@/components/inspections/inspection-dialog";
import {
  BelgradeTimestamp,
  InspectionDueIndicator,
} from "@/components/kinds/equipment-kinds";
import { QueryErrorBoundary } from "@/components/query-error-boundary";
import { useBelgradeNowMinuteMs } from "@/lib/clock";
import { formatHolderStatusLabel } from "@/lib/equipment-lifecycle";
import { useBelgradeTodayStartMs } from "@/lib/today";

type QueueData = FunctionReturnType<typeof api.inspections.listQueue>;
type QueueItem = QueueData["overdue"][number];

const FROM_KONTROLA = "?from=%2Fkontrola";

function InspectionsQueueSkeleton() {
  return (
    <div className="flex flex-col gap-8" aria-busy="true">
      {[3, 2].map((rows, sectionIdx) => (
        <div key={sectionIdx} className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <Skeleton className="h-6 w-44 rounded" />
            <Skeleton className="h-5 w-7 rounded-full" />
          </div>
          <Card className="p-4">
            <div className="flex flex-col gap-3">
              <Skeleton className="h-8 w-full rounded" />
              {Array.from({ length: rows }, (_, rowIdx) => (
                <Skeleton key={rowIdx} className="h-11 w-full rounded" />
              ))}
            </div>
          </Card>
        </div>
      ))}
    </div>
  );
}

function QueueSection({
  headingId,
  title,
  count,
  badgeColor,
  emptyText,
  items,
  section,
  todayStartMs,
  nowMs,
  onInspect,
}: {
  headingId: string;
  title: string;
  count: number;
  badgeColor: "danger" | "warning";
  emptyText: string;
  items: ReadonlyArray<QueueItem>;
  section: "overdue" | "dueSoon";
  todayStartMs: number;
  nowMs: number;
  onInspect: (equipmentId: string) => void;
}) {
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <h2 id={headingId} className="text-lg font-semibold text-foreground">
          {title}
        </h2>
        <Chip size="sm" color={count > 0 ? badgeColor : "default"} variant="soft">
          <Chip.Label className="tabular-nums">{count}</Chip.Label>
        </Chip>
      </div>

      {items.length === 0 ? (
        <Card className="p-4">
          <p className="text-sm text-muted">{emptyText}</p>
        </Card>
      ) : (
        <Table variant="primary">
          <Table.ScrollContainer>
            <Table.Content aria-labelledby={headingId} className="min-w-[440px] sm:min-w-[600px]">
              <Table.Header>
                <Table.Column isRowHeader>Oprema</Table.Column>
                <Table.Column className="hidden md:table-cell">Period</Table.Column>
                <Table.Column className="hidden sm:table-cell">Poslednja kontrola</Table.Column>
                <Table.Column>Sledeća kontrola</Table.Column>
                <Table.Column className="text-right">
                  <span className="sr-only">Akcija</span>
                </Table.Column>
              </Table.Header>
              <Table.Body>
                {items.map((item) => {
                  const active = item.activeRental;
                  const holderOverdue =
                    active !== null &&
                    (active.overdueSince !== null || nowMs >= active.reservedEnd);

                  return (
                    <Table.Row key={item._id} id={item._id}>
                      <Table.Cell>
                        <NextLink
                          href={`/oprema/${item._id}${FROM_KONTROLA}`}
                          className="font-medium text-foreground underline-offset-2 hover:underline focus-visible:underline"
                        >
                          {item.name}
                        </NextLink>
                      </Table.Cell>
                      <Table.Cell className="hidden md:table-cell whitespace-nowrap tabular-nums">
                        {item.inspectionPeriodDays} dana
                      </Table.Cell>
                      <Table.Cell className="hidden sm:table-cell whitespace-nowrap">
                        <BelgradeTimestamp
                          ms={item.lastInspectionAt}
                          showTime={false}
                          className="text-sm text-foreground"
                        />
                      </Table.Cell>
                      <Table.Cell>
                        <InspectionDueIndicator
                          inspectionDueAt={item.inspectionDueAt}
                          inspectionState={item.inspectionState}
                        />
                      </Table.Cell>
                      <Table.Cell className="text-right">
                        {active === null ? (
                          <Button
                            size="sm"
                            variant={section === "overdue" ? "primary" : "outline"}
                            aria-label={`Kontroliši ${item.name}`}
                            onPress={() => onInspect(item._id)}
                          >
                            Kontroliši
                          </Button>
                        ) : (
                          <NextLink
                            href={`/iznajmljivanja/${active._id}${FROM_KONTROLA}`}
                            className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap tabular-nums underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-focus ${
                              holderOverdue
                                ? "bg-danger-soft text-danger-soft-foreground"
                                : "bg-accent-soft text-accent-soft-foreground"
                            }`}
                          >
                            {formatHolderStatusLabel(active, todayStartMs, nowMs)}
                          </NextLink>
                        )}
                      </Table.Cell>
                    </Table.Row>
                  );
                })}
              </Table.Body>
            </Table.Content>
          </Table.ScrollContainer>
        </Table>
      )}
    </section>
  );
}

function InspectionsQueueContent({
  todayStartMs,
  onInspect,
}: {
  todayStartMs: number;
  onInspect: (equipmentId: string) => void;
}) {
  const nowMs = useBelgradeNowMinuteMs();
  // inspect-ignore query-without-error-branch: Convex useQuery throws to the local QueryErrorBoundary around this body in InspectionsQueue, which renders the message and retry.
  const queue = useQuery(api.inspections.listQueue, { todayStartMs });

  if (queue === undefined) {
    return <InspectionsQueueSkeleton />;
  }

  const totalCount = queue.overdue.length + queue.dueSoon.length;

  return (
    <div className="flex flex-col gap-8">
      {totalCount === 0 ? (
        <Card className="p-6">
          <EmptyState>
            <EmptyState.Header>
              <EmptyState.Media variant="icon">
                <ShieldCheck aria-hidden="true" />
              </EmptyState.Media>
              <EmptyState.Title>Trenutno nema opreme za kontrolu.</EmptyState.Title>
              <EmptyState.Description>
                Sva dostupna oprema je u roku za redovnu kontrolu.
              </EmptyState.Description>
            </EmptyState.Header>
          </EmptyState>
        </Card>
      ) : (
        <>
          <QueueSection
            headingId="overdue-inspections-heading"
            title="Dospela"
            count={queue.overdue.length}
            badgeColor="danger"
            emptyText="Nema opreme sa dospelom kontrolom."
            items={queue.overdue}
            section="overdue"
            todayStartMs={todayStartMs}
            nowMs={nowMs}
            onInspect={onInspect}
          />
          <QueueSection
            headingId="due-soon-inspections-heading"
            title="Dospeva u narednih 7 dana"
            count={queue.dueSoon.length}
            badgeColor="warning"
            emptyText="Nema opreme koja dospeva u narednih 7 dana."
            items={queue.dueSoon}
            section="dueSoon"
            todayStartMs={todayStartMs}
            nowMs={nowMs}
            onInspect={onInspect}
          />
        </>
      )}

      <p className="text-xs text-muted">
        Oprema na održavanju i isključena oprema nije na spisku. Dospela kontrola ne blokira
        rezervacije.
      </p>
    </div>
  );
}

/** W10 regular inspection queue mounted at /kontrola. */
export function InspectionsQueue() {
  const todayStartMs = useBelgradeTodayStartMs();
  const [selectedEquipmentId, setSelectedEquipmentId] = useState<string | null>(null);
  const [retryCounter, setRetryCounter] = useState(0);
  const headingRef = useRef<HTMLHeadingElement>(null);

  return (
    <section className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="rounded-md text-2xl font-semibold tracking-tight text-foreground outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          Kontrola opreme
        </h1>
        <p className="text-sm text-muted">
          Dostupna oprema kojoj je dospela redovna kontrola ili rok ističe u narednih 7 dana.
        </p>
      </header>

      <QueryErrorBoundary
        title="Greška pri učitavanju kontrole opreme"
        description="Došlo je do greške prilikom preuzimanja spiska opreme za kontrolu."
        resetKey={`kontrola-${retryCounter}`}
        onRetry={() => setRetryCounter((n) => n + 1)}
      >
        <InspectionsQueueContent
          key={retryCounter}
          todayStartMs={todayStartMs}
          onInspect={setSelectedEquipmentId}
        />
      </QueryErrorBoundary>

      <InspectionDialog
        equipmentId={selectedEquipmentId}
        isOpen={selectedEquipmentId !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedEquipmentId(null);
        }}
        onRecorded={() => headingRef.current?.focus({ preventScroll: true })}
      />
    </section>
  );
}
