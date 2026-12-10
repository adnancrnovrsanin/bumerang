"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import NextLink from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery } from "convex/react";
import {
  Ban,
  Box,
  CircleCheck,
  CircleCheckFill,
  CircleExclamation,
  Clock,
  Pencil,
  Picture,
  Printer,
  QrCode,
  ShieldCheck,
  TriangleExclamation,
  Wrench,
} from "@gravity-ui/icons";
import {
  Alert,
  Breadcrumbs,
  Button,
  Card,
  Chip,
  Skeleton,
  Table,
  Tooltip,
} from "@heroui/react";
import { buttonVariants } from "@heroui/styles";
import { EmptyState } from "@heroui-pro/react";
import { api } from "@bumerang/backend/convex/_generated/api";
import {
  EQUIPMENT_TYPE_LABELS,
  INSPECTION_OUTCOME_LABELS,
  PROBLEM_REPORT_DECISION_LABELS,
  PROBLEM_REPORT_STATUS_LABELS,
  RENTAL_STATE_LABELS,
  type InspectionOutcome,
  type ProblemReportDecision,
  type ProblemReportStatus,
} from "@bumerang/backend/convex/lib/equipmentMeta";
import { QrCodeSvg } from "@/components/equipment/qr-code-svg";
import { StatusChangeDialog } from "@/components/equipment/status-change-dialog";
import { InspectionDialog } from "@/components/inspections/inspection-dialog";
import {
  BelgradeTimestamp,
  CopyableCode,
  EquipmentStatusChip,
  EquipmentTypeLabel,
  InspectionDueIndicator,
  MoneyDisplay,
} from "@/components/kinds/equipment-kinds";
import { sanitizeReturnPath } from "@/lib/return-path";
import { useBelgradeTodayStartMs } from "@/lib/today";

const PREVIEW_LIMIT = 10;
const UPCOMING_PREVIEW_LIMIT = 3;

const INSPECTION_OUTCOME_CHIP = {
  ok: { color: "success", Icon: CircleCheckFill },
  maintenance: { color: "warning", Icon: Wrench },
  excluded: { color: "default", Icon: Ban },
} as const satisfies Record<
  InspectionOutcome,
  { color: "success" | "warning" | "default"; Icon: typeof CircleCheckFill }
>;

const REPORT_STATUS_CHIP = {
  new: { color: "warning", Icon: CircleExclamation },
  processed: { color: "success", Icon: CircleCheckFill },
} as const satisfies Record<
  ProblemReportStatus,
  { color: "warning" | "success"; Icon: typeof CircleCheckFill }
>;

const REPORT_DECISION_CHIP = {
  no_action: { color: "default", Icon: CircleCheck },
  maintenance: { color: "warning", Icon: Wrench },
  excluded: { color: "default", Icon: Ban },
} as const satisfies Record<
  ProblemReportDecision,
  { color: "default" | "warning"; Icon: typeof CircleCheck }
>;

export function EquipmentDetailSkeleton() {
  return (
    <section className="flex flex-col gap-6" aria-busy="true">
      <div className="flex flex-col gap-4">
        <Skeleton className="h-5 w-36 rounded" />
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-col gap-2">
            <Skeleton className="h-4 w-20 rounded" />
            <div className="flex flex-wrap items-center gap-3">
              <Skeleton className="h-8 w-64 rounded" />
              <Skeleton className="h-6 w-24 rounded-full" />
            </div>
            <Skeleton className="h-6 w-48 rounded" />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-10 w-32 rounded-xl" />
            <Skeleton className="h-10 w-24 rounded-xl" />
          </div>
        </div>
        <Card className="p-4">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {Array.from({ length: 4 }, (_, index) => (
              <div key={index} className="flex flex-col gap-1.5">
                <Skeleton className="h-3.5 w-24 rounded" />
                <Skeleton className="h-6 w-28 rounded" />
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <div className="flex flex-col gap-3">
            <Skeleton className="h-6 w-36 rounded" />
            <Card className="overflow-hidden p-0">
              <Skeleton className="h-64 w-full rounded-none" />
              <div className="flex flex-col gap-2 p-6">
                <Skeleton className="h-4 w-20 rounded" />
                <Skeleton className="h-4 w-full rounded" />
                <Skeleton className="h-4 w-4/5 rounded" />
              </div>
            </Card>
          </div>
          <div className="flex flex-col gap-3">
            <Skeleton className="h-6 w-48 rounded" />
            <Card className="p-6">
              <div className="flex flex-col gap-3">
                <Skeleton className="h-8 w-full rounded" />
                <Skeleton className="h-10 w-full rounded" />
                <Skeleton className="h-10 w-full rounded" />
              </div>
            </Card>
          </div>
          <div className="flex flex-col gap-3">
            <Skeleton className="h-6 w-40 rounded" />
            <Card className="p-6">
              <Skeleton className="h-24 w-full rounded-xl" />
            </Card>
          </div>
        </div>

        <div className="flex flex-col gap-6 lg:col-span-1">
          <Card className="p-6">
            <div className="flex flex-col items-center gap-4">
              <Skeleton className="h-5 w-28 self-start rounded" />
              <Skeleton className="size-44 rounded-xl" />
              <Skeleton className="h-6 w-44 rounded" />
              <Skeleton className="h-10 w-full rounded-xl" />
            </div>
          </Card>
          <Card className="p-6">
            <div className="flex flex-col gap-4">
              <Skeleton className="h-5 w-48 rounded" />
              <Skeleton className="h-12 w-full rounded" />
              <Skeleton className="h-12 w-full rounded" />
              <Skeleton className="h-12 w-full rounded" />
            </div>
          </Card>
        </div>
      </div>
    </section>
  );
}

function backBreadcrumbLabel(fromPath: string): string {
  if (fromPath.startsWith("/kontrola")) {
    return "Kontrola opreme";
  }
  if (fromPath.startsWith("/prijave")) {
    return "Prijave problema";
  }
  return "Pregled opreme";
}

export function EquipmentDetailView({ equipmentId }: { equipmentId: string }) {
  const searchParams = useSearchParams();
  const todayStartMs = useBelgradeTodayStartMs();
  // inspect-ignore query-without-error-branch: Convex useQuery throws to the Next.js route error boundary at app/(admin)/oprema/[id]/error.tsx.
  const detail = useQuery(api.equipment.getDetail, {
    equipmentId,
    todayStartMs,
  });

  const fromPath = sanitizeReturnPath(searchParams.get("from"));
  const justCreated = searchParams.get("kreirano") === "1";

  const [showAllStatusHistory, setShowAllStatusHistory] = useState(false);
  const [showAllInspections, setShowAllInspections] = useState(false);
  const [showAllReports, setShowAllReports] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [inspectionOpen, setInspectionOpen] = useState(false);

  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusedIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (detail && focusedIdRef.current !== detail.equipment._id) {
      focusedIdRef.current = detail.equipment._id;
      headingRef.current?.focus({ preventScroll: true });
    }
  }, [detail]);

  if (detail === undefined) {
    return <EquipmentDetailSkeleton />;
  }

  if (detail === null) {
    return (
      <section className="flex flex-col gap-6">
        <title>Oprema nije pronađena — Bumerang administracija</title>
        <Breadcrumbs>
          <Breadcrumbs.Item href={fromPath} className="no-underline">
            {backBreadcrumbLabel(fromPath)}
          </Breadcrumbs.Item>
          <Breadcrumbs.Item>Oprema nije pronađena</Breadcrumbs.Item>
        </Breadcrumbs>

        <Card className="p-6">
          <EmptyState>
            <EmptyState.Header>
              <EmptyState.Media variant="icon">
                <Box aria-hidden="true" />
              </EmptyState.Media>
              <h1 className="empty-state__title text-lg">
                Oprema nije pronađena
              </h1>
              <EmptyState.Description>
                Tražena jedinica opreme ne postoji ili nije dostupna.
              </EmptyState.Description>
            </EmptyState.Header>
            <EmptyState.Content>
              <NextLink
                href="/"
                className={buttonVariants({ variant: "outline" })}
              >
                Nazad na pregled opreme
              </NextLink>
            </EmptyState.Content>
          </EmptyState>
        </Card>
      </section>
    );
  }

  const {
    equipment,
    rentalSummary,
    statusHistory,
    inspections,
    problemReports,
  } = detail;

  const visibleStatusHistory = showAllStatusHistory
    ? statusHistory
    : statusHistory.slice(0, PREVIEW_LIMIT);
  const visibleInspections = showAllInspections
    ? inspections
    : inspections.slice(0, PREVIEW_LIMIT);
  const visibleReports = showAllReports
    ? problemReports
    : problemReports.slice(0, PREVIEW_LIMIT);

  return (
    <section className="flex flex-col gap-6">
      <title>{`${equipment.name} — ${EQUIPMENT_TYPE_LABELS[equipment.type]} — Bumerang administracija`}</title>
      <Breadcrumbs>
        <Breadcrumbs.Item href={fromPath} className="no-underline">
          {backBreadcrumbLabel(fromPath)}
        </Breadcrumbs.Item>
        <Breadcrumbs.Item>{equipment.name}</Breadcrumbs.Item>
      </Breadcrumbs>

      {justCreated ? (
        <Alert status="success">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Oprema je dodata i QR kod je generisan.</Alert.Title>
            <div className="mt-2 sm:hidden">
              <NextLink
                href={`/oprema/${equipment._id}/qr`}
                className={buttonVariants({ size: "sm", variant: "outline" })}
              >
                Štampaj QR nalepnicu
              </NextLink>
            </div>
          </Alert.Content>
          <NextLink
            href={`/oprema/${equipment._id}/qr`}
            className={`${buttonVariants({ size: "sm", variant: "outline" })} hidden shrink-0 sm:inline-flex`}
          >
            Štampaj QR nalepnicu
          </NextLink>
        </Alert>
      ) : null}

      <header className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-2">
            <EquipmentTypeLabel
              type={equipment.type}
              className="text-xs font-medium tracking-wide text-muted"
            />
            <div className="flex flex-wrap items-center gap-3">
              <h1
                ref={headingRef}
                tabIndex={-1}
                className="rounded-md text-2xl font-semibold tracking-tight text-foreground outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                {equipment.name}
              </h1>
              <EquipmentStatusChip status={equipment.status} />
            </div>
            <CopyableCode value={equipment.qrCode} label="QR kod" />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {equipment.status === "available" ? (
              rentalSummary.active !== null ? (
                <Tooltip delay={0}>
                  {/* inspect-ignore tooltip-on-disabled: Disabled button sits inside focusable Tooltip.Trigger (role="group") per plan, so hover and focus show the explanation. */}
                  <Tooltip.Trigger
                    role="group"
                    aria-label="Kontroliši — oprema je trenutno kod korisnika."
                    className="inline-flex"
                  >
                    <Button variant="outline" isDisabled>
                      Kontroliši
                    </Button>
                  </Tooltip.Trigger>
                  <Tooltip.Content>
                    <p>Oprema je trenutno kod korisnika.</p>
                  </Tooltip.Content>
                </Tooltip>
              ) : (
                <Button variant="outline" onPress={() => setInspectionOpen(true)}>
                  Kontroliši
                </Button>
              )
            ) : null}
            <Button variant="outline" onPress={() => setStatusOpen(true)}>
              Promeni status
            </Button>
            <NextLink
              href={`/oprema/${equipment._id}/qr`}
              className={buttonVariants({ variant: "outline" })}
            >
              <QrCode className="size-4" aria-hidden="true" />
              Štampaj QR
            </NextLink>
            <NextLink
              href={`/oprema/${equipment._id}/izmena`}
              className={buttonVariants({ variant: "primary" })}
            >
              <Pencil className="size-4" aria-hidden="true" />
              Izmeni
            </NextLink>
          </div>
        </div>

        <Card className="p-4">
          <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="flex flex-col gap-1">
              <dt className="text-xs font-medium text-muted">Cena po satu</dt>
              <dd className="text-base font-semibold text-foreground tabular-nums">
                <MoneyDisplay amount={equipment.pricePerHour} />
                <span className="text-sm font-normal text-muted">/h</span>
              </dd>
            </div>

            <div className="flex flex-col gap-1">
              <dt className="text-xs font-medium text-muted">Period kontrole</dt>
              <dd className="text-base font-semibold text-foreground tabular-nums">
                {equipment.inspectionPeriodDays} dana
              </dd>
            </div>

            <div className="flex flex-col gap-1">
              <dt className="text-xs font-medium text-muted">
                Poslednja kontrola
              </dt>
              <dd className="text-base font-semibold text-foreground">
                <BelgradeTimestamp
                  ms={equipment.lastInspectionAt}
                  showTime={false}
                />
              </dd>
            </div>

            <div className="flex flex-col gap-1">
              <dt className="text-xs font-medium text-muted">
                Sledeća kontrola
              </dt>
              <dd className="flex min-h-6 items-center">
                <InspectionDueIndicator
                  inspectionDueAt={equipment.inspectionDueAt}
                  inspectionState={equipment.inspectionState}
                  emptyText="Ne primenjuje se"
                />
              </dd>
            </div>
          </dl>
        </Card>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-8 lg:col-span-2">
          <section
            aria-labelledby="podaci-heading"
            className="flex flex-col gap-3"
          >
            <h2
              id="podaci-heading"
              className="text-lg font-semibold text-foreground"
            >
              Podaci o opremi
            </h2>
            <Card className="overflow-hidden p-0">
              {equipment.photoUrl !== null ? (
                <div className="relative aspect-16/9 max-h-80 w-full overflow-hidden border-b border-separator bg-surface-secondary">
                  <Image
                    src={equipment.photoUrl}
                    alt={equipment.name}
                    fill
                    unoptimized
                    className="object-cover"
                  />
                </div>
              ) : (
                <div className="flex h-48 w-full flex-col items-center justify-center gap-2 border-b border-separator bg-surface-secondary text-muted">
                  <Picture className="size-8" aria-hidden="true" />
                  <span className="text-sm">Bez fotografije</span>
                </div>
              )}
              <Card.Content className="p-6">
                <dl className="grid gap-4">
                  <div className="grid gap-1 sm:grid-cols-[11rem_1fr] sm:gap-4">
                    <dt className="text-sm font-medium text-muted">Opis</dt>
                    <dd className="whitespace-pre-line text-sm leading-relaxed text-foreground">
                      {equipment.description}
                    </dd>
                  </div>
                </dl>
              </Card.Content>
            </Card>
          </section>

          <section
            aria-labelledby="status-history-heading"
            className="flex flex-col gap-3"
          >
            <h2
              id="status-history-heading"
              className="text-lg font-semibold text-foreground"
            >
              Istorija promena statusa
            </h2>
            {statusHistory.length === 0 ? (
              <Card className="p-4">
                <EmptyState size="sm">
                  <EmptyState.Header>
                    <EmptyState.Media variant="icon">
                      <Clock aria-hidden="true" />
                    </EmptyState.Media>
                    <EmptyState.Title>
                      Nema zabeleženih promena statusa.
                    </EmptyState.Title>
                  </EmptyState.Header>
                </EmptyState>
              </Card>
            ) : (
              <Table variant="primary">
                <Table.ScrollContainer>
                  <Table.Content
                    aria-labelledby="status-history-heading"
                    className="min-w-[600px]"
                  >
                    <Table.Header>
                      <Table.Column isRowHeader>Vreme</Table.Column>
                      <Table.Column>Promena</Table.Column>
                      <Table.Column>Razlog</Table.Column>
                      <Table.Column>Administrator</Table.Column>
                    </Table.Header>
                    <Table.Body>
                      {visibleStatusHistory.map((entry) => (
                        <Table.Row key={entry._id} id={entry._id}>
                          <Table.Cell className="whitespace-nowrap">
                            <BelgradeTimestamp
                              ms={entry._creationTime}
                              className="text-sm text-foreground"
                            />
                          </Table.Cell>
                          <Table.Cell>
                            {entry.fromStatus !== undefined ? (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <EquipmentStatusChip status={entry.fromStatus} />
                                <span
                                  className="text-xs text-muted"
                                  aria-hidden="true"
                                >
                                  →
                                </span>
                                <span className="sr-only">u</span>
                                <EquipmentStatusChip status={entry.toStatus} />
                              </div>
                            ) : (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs text-muted">
                                  Početni status:
                                </span>
                                <EquipmentStatusChip status={entry.toStatus} />
                              </div>
                            )}
                          </Table.Cell>
                          <Table.Cell>{entry.reason}</Table.Cell>
                          <Table.Cell className="whitespace-nowrap">
                            {entry.adminName}
                          </Table.Cell>
                        </Table.Row>
                      ))}
                    </Table.Body>
                  </Table.Content>
                </Table.ScrollContainer>
                {statusHistory.length > PREVIEW_LIMIT ? (
                  <Table.Footer className="flex items-center justify-between gap-3">
                    <span className="text-xs text-muted tabular-nums">
                      Prikazano {visibleStatusHistory.length} od{" "}
                      {statusHistory.length}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      onPress={() => setShowAllStatusHistory((prev) => !prev)}
                    >
                      {showAllStatusHistory
                        ? "Prikaži manje"
                        : `Prikaži sve (${statusHistory.length})`}
                    </Button>
                  </Table.Footer>
                ) : null}
              </Table>
            )}
          </section>

          <section
            aria-labelledby="inspections-heading"
            className="flex flex-col gap-3"
          >
            <h2
              id="inspections-heading"
              className="text-lg font-semibold text-foreground"
            >
              Istorija kontrola
            </h2>
            {inspections.length === 0 ? (
              <Card className="p-4">
                <EmptyState size="sm">
                  <EmptyState.Header>
                    <EmptyState.Media variant="icon">
                      <ShieldCheck aria-hidden="true" />
                    </EmptyState.Media>
                    <EmptyState.Title>
                      Oprema još nije kontrolisana.
                    </EmptyState.Title>
                    <EmptyState.Description>
                      Redovne kontrole pojaviće se ovde nakon prvog pregleda.
                    </EmptyState.Description>
                  </EmptyState.Header>
                </EmptyState>
              </Card>
            ) : (
              <Table variant="primary">
                <Table.ScrollContainer>
                  <Table.Content
                    aria-labelledby="inspections-heading"
                    className="min-w-[560px]"
                  >
                    <Table.Header>
                      <Table.Column isRowHeader>Vreme</Table.Column>
                      <Table.Column>Ishod</Table.Column>
                      <Table.Column>Napomena</Table.Column>
                      <Table.Column>Administrator</Table.Column>
                    </Table.Header>
                    <Table.Body>
                      {visibleInspections.map((entry) => {
                        const chip = INSPECTION_OUTCOME_CHIP[entry.outcome];
                        const hasNote =
                          entry.note !== undefined &&
                          entry.note.trim().length > 0;
                        return (
                          <Table.Row key={entry._id} id={entry._id}>
                            <Table.Cell className="whitespace-nowrap">
                              <BelgradeTimestamp
                                ms={entry._creationTime}
                                className="text-sm text-foreground"
                              />
                            </Table.Cell>
                            <Table.Cell>
                              <Chip
                                size="sm"
                                color={chip.color}
                                variant="soft"
                              >
                                <chip.Icon
                                  className="size-3 shrink-0"
                                  aria-hidden="true"
                                />
                                <Chip.Label>
                                  {INSPECTION_OUTCOME_LABELS[entry.outcome]}
                                </Chip.Label>
                              </Chip>
                            </Table.Cell>
                            <Table.Cell>
                              {hasNote ? (
                                entry.note
                              ) : (
                                <span className="text-muted">Bez napomene</span>
                              )}
                            </Table.Cell>
                            <Table.Cell className="whitespace-nowrap">
                              {entry.adminName}
                            </Table.Cell>
                          </Table.Row>
                        );
                      })}
                    </Table.Body>
                  </Table.Content>
                </Table.ScrollContainer>
                {inspections.length > PREVIEW_LIMIT ? (
                  <Table.Footer className="flex items-center justify-between gap-3">
                    <span className="text-xs text-muted tabular-nums">
                      Prikazano {visibleInspections.length} od{" "}
                      {inspections.length}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      onPress={() => setShowAllInspections((prev) => !prev)}
                    >
                      {showAllInspections
                        ? "Prikaži manje"
                        : `Prikaži sve (${inspections.length})`}
                    </Button>
                  </Table.Footer>
                ) : null}
              </Table>
            )}
          </section>

          <section
            aria-labelledby="reports-heading"
            className="flex flex-col gap-3"
          >
            <h2
              id="reports-heading"
              className="text-lg font-semibold text-foreground"
            >
              Prijave problema
            </h2>
            {problemReports.length === 0 ? (
              <Card className="p-4">
                <EmptyState size="sm">
                  <EmptyState.Header>
                    <EmptyState.Media variant="icon">
                      <TriangleExclamation aria-hidden="true" />
                    </EmptyState.Media>
                    <EmptyState.Title>
                      Nema prijava problema za ovu opremu.
                    </EmptyState.Title>
                    <EmptyState.Description>
                      Prijave korisnika za ovu opremu pojaviće se ovde.
                    </EmptyState.Description>
                  </EmptyState.Header>
                </EmptyState>
              </Card>
            ) : (
              <Table variant="primary">
                <Table.ScrollContainer>
                  <Table.Content
                    aria-labelledby="reports-heading"
                    className="min-w-[640px]"
                  >
                    <Table.Header>
                      <Table.Column isRowHeader>Vreme</Table.Column>
                      <Table.Column>Korisnik</Table.Column>
                      <Table.Column>Opis</Table.Column>
                      <Table.Column>Status</Table.Column>
                      <Table.Column>Odluka</Table.Column>
                    </Table.Header>
                    <Table.Body>
                      {visibleReports.map((report) => {
                        const statusChip = REPORT_STATUS_CHIP[report.status];
                        const decisionChip =
                          report.decision !== undefined
                            ? REPORT_DECISION_CHIP[report.decision]
                            : null;
                        return (
                          <Table.Row key={report._id} id={report._id}>
                            <Table.Cell className="whitespace-nowrap">
                              <BelgradeTimestamp
                                ms={report._creationTime}
                                className="text-sm text-foreground"
                              />
                            </Table.Cell>
                            <Table.Cell className="whitespace-nowrap">
                              {report.reporterName}
                            </Table.Cell>
                            <Table.Cell>{report.description}</Table.Cell>
                            <Table.Cell>
                              <Chip
                                size="sm"
                                color={statusChip.color}
                                variant="soft"
                              >
                                <statusChip.Icon
                                  className="size-3 shrink-0"
                                  aria-hidden="true"
                                />
                                <Chip.Label>
                                  {PROBLEM_REPORT_STATUS_LABELS[report.status]}
                                </Chip.Label>
                              </Chip>
                            </Table.Cell>
                            <Table.Cell>
                              {report.decision !== undefined &&
                              decisionChip !== null ? (
                                <Chip
                                  size="sm"
                                  color={decisionChip.color}
                                  variant="soft"
                                >
                                  <decisionChip.Icon
                                    className="size-3 shrink-0"
                                    aria-hidden="true"
                                  />
                                  <Chip.Label>
                                    {
                                      PROBLEM_REPORT_DECISION_LABELS[
                                        report.decision
                                      ]
                                    }
                                  </Chip.Label>
                                </Chip>
                              ) : (
                                <span className="text-muted">Čeka odluku</span>
                              )}
                            </Table.Cell>
                          </Table.Row>
                        );
                      })}
                    </Table.Body>
                  </Table.Content>
                </Table.ScrollContainer>
                {problemReports.length > PREVIEW_LIMIT ? (
                  <Table.Footer className="flex items-center justify-between gap-3">
                    <span className="text-xs text-muted tabular-nums">
                      Prikazano {visibleReports.length} od{" "}
                      {problemReports.length}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      onPress={() => setShowAllReports((prev) => !prev)}
                    >
                      {showAllReports
                        ? "Prikaži manje"
                        : `Prikaži sve (${problemReports.length})`}
                    </Button>
                  </Table.Footer>
                ) : null}
              </Table>
            )}
          </section>
        </div>

        <aside className="flex flex-col gap-6 lg:col-span-1">
          <Card aria-labelledby="qr-card-heading" className="gap-4 p-6">
            <Card.Header>
              <h2
                id="qr-card-heading"
                className="text-base font-semibold text-foreground"
              >
                QR nalepnica
              </h2>
            </Card.Header>
            <Card.Content className="flex flex-col items-center gap-4">
              <QrCodeSvg
                value={equipment.qrCode}
                size={180}
                label={`QR kod za opremu ${equipment.name}`}
              />
              <CopyableCode value={equipment.qrCode} label="QR kod" />
            </Card.Content>
            <Card.Footer>
              <NextLink
                href={`/oprema/${equipment._id}/qr`}
                className={buttonVariants({
                  variant: "outline",
                  fullWidth: true,
                })}
              >
                <Printer className="size-4" aria-hidden="true" />
                Otvori stranicu za štampu
              </NextLink>
            </Card.Footer>
          </Card>

          <Card aria-labelledby="rental-state-heading" className="gap-4 p-6">
            <Card.Header>
              <h2
                id="rental-state-heading"
                className="text-base font-semibold text-foreground"
              >
                Kontrola i trenutno stanje
              </h2>
            </Card.Header>
            <Card.Content>
              <dl className="flex flex-col gap-4">
                <div className="flex flex-col gap-1 border-b border-separator pb-3">
                  <dt className="text-xs font-medium text-muted">
                    Aktivno iznajmljivanje
                  </dt>
                  <dd className="text-sm text-foreground">
                    {rentalSummary.active !== null ? (
                      <div className="flex flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">
                            {rentalSummary.active.userName}
                          </span>
                          <Chip
                            size="sm"
                            color={
                              rentalSummary.active.overdueSince !== null
                                ? "danger"
                                : "accent"
                            }
                            variant="soft"
                          >
                            {rentalSummary.active.overdueSince !== null ? (
                              <CircleExclamation
                                className="size-3 shrink-0"
                                aria-hidden="true"
                              />
                            ) : (
                              <Clock
                                className="size-3 shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            <Chip.Label>
                              {rentalSummary.active.overdueSince !== null
                                ? "Kasni"
                                : RENTAL_STATE_LABELS.active}
                            </Chip.Label>
                          </Chip>
                        </div>
                        <span className="text-xs text-muted">
                          <BelgradeTimestamp
                            ms={rentalSummary.active.actualStart}
                          />{" "}
                          –{" "}
                          <BelgradeTimestamp
                            ms={rentalSummary.active.reservedEnd}
                          />
                        </span>
                      </div>
                    ) : (
                      <span className="text-muted">
                        Nema aktivnog iznajmljivanja
                      </span>
                    )}
                  </dd>
                </div>

                <div className="flex flex-col gap-1 border-b border-separator pb-3">
                  <dt className="text-xs font-medium text-muted">
                    Predstojeće rezervacije
                  </dt>
                  <dd className="text-sm text-foreground">
                    {rentalSummary.upcoming.length === 0 ? (
                      <span className="text-muted">
                        Nema predstojećih rezervacija
                      </span>
                    ) : (
                      <div className="flex flex-col gap-2">
                        <div className="flex items-center gap-2">
                          <Chip size="sm" color="default" variant="soft">
                            <Clock
                              className="size-3 shrink-0"
                              aria-hidden="true"
                            />
                            <Chip.Label className="tabular-nums">
                              {RENTAL_STATE_LABELS.reserved} (
                              {rentalSummary.upcoming.length})
                            </Chip.Label>
                          </Chip>
                        </div>
                        <ul className="flex flex-col gap-1.5">
                          {rentalSummary.upcoming
                            .slice(0, UPCOMING_PREVIEW_LIMIT)
                            .map((reservation) => (
                              <li
                                key={reservation._id}
                                className="flex flex-col text-xs"
                              >
                                <span className="font-medium text-foreground">
                                  {reservation.userName}
                                </span>
                                <span className="text-muted">
                                  <BelgradeTimestamp
                                    ms={reservation.reservedStart}
                                  />{" "}
                                  –{" "}
                                  <BelgradeTimestamp
                                    ms={reservation.reservedEnd}
                                  />
                                </span>
                              </li>
                            ))}
                        </ul>
                        {rentalSummary.upcoming.length >
                        UPCOMING_PREVIEW_LIMIT ? (
                          <span className="text-xs text-muted tabular-nums">
                            I još{" "}
                            {rentalSummary.upcoming.length -
                              UPCOMING_PREVIEW_LIMIT}
                          </span>
                        ) : null}
                      </div>
                    )}
                  </dd>
                </div>

                <div className="flex flex-col gap-1">
                  <dt className="text-xs font-medium text-muted">
                    Poslednje vraćanje
                  </dt>
                  <dd className="text-sm text-foreground">
                    {rentalSummary.lastReturn !== null ? (
                      <div className="flex flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">
                            {rentalSummary.lastReturn.userName}
                          </span>
                          <Chip
                            size="sm"
                            color={
                              rentalSummary.lastReturn.state === "closed"
                                ? "warning"
                                : "success"
                            }
                            variant="soft"
                          >
                            {rentalSummary.lastReturn.state === "closed" ? (
                              <CircleExclamation
                                className="size-3 shrink-0"
                                aria-hidden="true"
                              />
                            ) : (
                              <CircleCheckFill
                                className="size-3 shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            <Chip.Label>
                              {
                                RENTAL_STATE_LABELS[
                                  rentalSummary.lastReturn.state
                                ]
                              }
                            </Chip.Label>
                          </Chip>
                        </div>
                        <BelgradeTimestamp
                          ms={rentalSummary.lastReturn.actualEnd}
                          className="text-xs text-muted"
                        />
                      </div>
                    ) : (
                      <span className="text-muted">Još nije iznajmljivana</span>
                    )}
                  </dd>
                </div>
              </dl>
            </Card.Content>
          </Card>
        </aside>
      </div>

      <StatusChangeDialog
        equipmentId={equipment._id}
        isOpen={statusOpen}
        onOpenChange={setStatusOpen}
        onChanged={() => headingRef.current?.focus({ preventScroll: true })}
      />
      <InspectionDialog
        equipmentId={equipment._id}
        isOpen={inspectionOpen}
        onOpenChange={setInspectionOpen}
        onRecorded={() => headingRef.current?.focus({ preventScroll: true })}
      />
    </section>
  );
}
