"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import NextLink from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery } from "convex/react";
import {
  ArrowUpRightFromSquare,
  CalendarXmark,
  CircleCheckFill,
  CircleExclamation,
  Picture,
  TriangleExclamation,
} from "@gravity-ui/icons";
import { Breadcrumbs, Button, Card, Chip, Modal, Skeleton, Table } from "@heroui/react";
import { buttonVariants } from "@heroui/styles";
import { EmptyState } from "@heroui-pro/react";
import { api } from "@bumerang/backend/convex/_generated/api";
import {
  PROBLEM_REPORT_STATUS_LABELS,
  type ProblemReportStatus,
} from "@bumerang/backend/convex/lib/equipmentMeta";
import { formatDinars, formatDuration } from "@bumerang/backend/convex/lib/pricing";
import { getRentalOverdueInfo } from "@bumerang/backend/convex/lib/rentalMeta";
import {
  BelgradeTimestamp,
  CopyableCode,
  EquipmentPhoto,
  EquipmentStatusChip,
  EquipmentTypeLabel,
  MoneyDisplay,
} from "@/components/kinds/equipment-kinds";
import {
  EndangeredIndicator,
  OverdueIndicator,
  RentalPaymentSummary,
  RentalStateChip,
} from "@/components/kinds/rental-kinds";
import { useBelgradeNowMinuteMs } from "@/lib/clock";
import {
  getRentalDisplayAmount,
  getRentalDurationMs,
  PAYMENT_METHOD_LABELS,
  type RentalState,
} from "@/lib/rental-list";
import { sanitizeReturnPath } from "@/lib/return-path";
import { RentalCloseDialog } from "@/components/rentals/rental-close-dialog";
import { formatLateWarningLabel } from "@/lib/rental-close";
import { useBelgradeTodayStartMs } from "@/lib/today";

const RENTALS_PATH = "/iznajmljivanja";
const CALENDAR_PATH = "/kalendar";
const REPORTS_PREVIEW_LIMIT = 5;
const MINUTE_MS = 60_000;

const REPORT_STATUS_CHIP = {
  new: { color: "warning", Icon: CircleExclamation },
  processed: { color: "success", Icon: CircleCheckFill },
} as const satisfies Record<
  ProblemReportStatus,
  { color: "warning" | "success"; Icon: typeof CircleExclamation }
>;

const RETURN_PHOTOS_EMPTY_TEXT = {
  reserved: "Nema fotografija dok korisnik ne vrati opremu.",
  active: "Nema fotografija dok korisnik ne vrati opremu.",
  completed: "Nema sačuvanih fotografija vraćanja.",
  closed: "Nema sačuvanih fotografija vraćanja.",
  cancelled: "Nema fotografija vraćanja.",
  expired: "Nema fotografija vraćanja.",
} as const satisfies Record<RentalState, string>;

/** Rounds a span up to started minutes, the unit billing and overdue labels use. */
function formatSpan(ms: number): string {
  return formatDuration(Math.ceil(Math.max(0, ms) / MINUTE_MS));
}

function backLabel(fromPath: string): string {
  return fromPath.startsWith(CALENDAR_PATH) ? "Kalendar rezervacija" : "Iznajmljivanja";
}

function EmptyValue({ children = "—" }: { children?: ReactNode }) {
  return <span className="text-muted">{children}</span>;
}

function DetailField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[11rem_1fr] sm:gap-4">
      <dt className="text-sm font-medium text-muted">{label}</dt>
      <dd className="min-w-0 text-sm text-foreground">{children}</dd>
    </div>
  );
}

function SectionEmpty({ icon, title }: { icon: ReactNode; title: string }) {
  return (
    <Card className="p-4">
      <EmptyState size="sm">
        <EmptyState.Header>
          <EmptyState.Media variant="icon">{icon}</EmptyState.Media>
          <EmptyState.Title>{title}</EmptyState.Title>
        </EmptyState.Header>
      </EmptyState>
    </Card>
  );
}

export function RentalDetailSkeleton() {
  return (
    <section className="flex flex-col gap-6" aria-busy="true">
      <div className="flex flex-col gap-4">
        <Skeleton className="h-5 w-56 rounded" />
        <div className="flex flex-wrap items-center gap-3">
          <Skeleton className="h-8 w-80 max-w-full rounded" />
          <Skeleton className="h-6 w-24 rounded-full" />
        </div>
        <Card className="p-4">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
            {Array.from({ length: 3 }, (_, index) => (
              <div key={index} className="flex flex-col gap-1.5">
                <Skeleton className="h-3.5 w-24 rounded" />
                <Skeleton className="h-6 w-28 rounded" />
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-8 lg:col-span-2">
          {[4, 7].map((rows, sectionIndex) => (
            <div key={sectionIndex} className="flex flex-col gap-3">
              <Skeleton className="h-6 w-40 rounded" />
              <Card className="p-6">
                <div className="flex flex-col gap-3">
                  {Array.from({ length: rows }, (_, index) => (
                    <Skeleton key={index} className="h-5 w-full rounded" />
                  ))}
                </div>
              </Card>
            </div>
          ))}
          <div className="flex flex-col gap-3">
            <Skeleton className="h-6 w-48 rounded" />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {Array.from({ length: 4 }, (_, index) => (
                <Skeleton key={index} className="aspect-square w-full rounded-xl" />
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-6 lg:col-span-1">
          <Card className="p-6">
            <div className="flex flex-col gap-4">
              <Skeleton className="h-5 w-20 rounded" />
              <Skeleton className="size-28 rounded-2xl" />
              <Skeleton className="h-5 w-44 rounded" />
              <Skeleton className="h-10 w-full rounded-xl" />
            </div>
          </Card>
        </div>
      </div>
    </section>
  );
}

export function RentalDetailView({ rentalId }: { rentalId: string }) {
  const searchParams = useSearchParams();
  const todayStartMs = useBelgradeTodayStartMs();
  const nowMs = useBelgradeNowMinuteMs();
  // inspect-ignore query-without-error-branch: Convex useQuery throws to the Next.js route error boundary at app/(admin)/iznajmljivanja/[id]/error.tsx.
  const detail = useQuery(api.adminRentals.getDetail, { rentalId, todayStartMs });

  const fromPath = sanitizeReturnPath(searchParams.get("from"), RENTALS_PATH);

  const [showAllReports, setShowAllReports] = useState(false);
  const [isPhotoOpen, setIsPhotoOpen] = useState(false);
  const [isCloseOpen, setIsCloseOpen] = useState(false);
  const [photo, setPhoto] = useState<{ url: string; index: number } | null>(null);

  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusedIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (detail && focusedIdRef.current !== detail.rental._id) {
      focusedIdRef.current = detail.rental._id;
      headingRef.current?.focus({ preventScroll: true });
    }
  }, [detail]);

  if (detail === undefined) {
    return <RentalDetailSkeleton />;
  }

  if (detail === null) {
    return (
      <section className="flex flex-col gap-6">
        <title>Iznajmljivanje nije pronađeno — Bumerang administracija</title>
        <Breadcrumbs>
          <Breadcrumbs.Item href={fromPath} className="no-underline">
            {backLabel(fromPath)}
          </Breadcrumbs.Item>
          <Breadcrumbs.Item>Iznajmljivanje nije pronađeno</Breadcrumbs.Item>
        </Breadcrumbs>

        <Card className="p-6">
          <EmptyState>
            <EmptyState.Header>
              <EmptyState.Media variant="icon">
                <CalendarXmark aria-hidden="true" />
              </EmptyState.Media>
              <h1 className="empty-state__title text-lg">Iznajmljivanje nije pronađeno</h1>
              <EmptyState.Description>
                Traženo iznajmljivanje ne postoji ili nije dostupno.
              </EmptyState.Description>
            </EmptyState.Header>
            <EmptyState.Content>
              <NextLink href={fromPath} className={buttonVariants({ variant: "outline" })}>
                Nazad na iznajmljivanja
              </NextLink>
            </EmptyState.Content>
          </EmptyState>
        </Card>
      </section>
    );
  }

  const { rental, user, equipment, returnPhotoUrls, closedByName, endangeredReservations, problemReports } =
    detail;

  const userName = `${user.firstName} ${user.lastName}`;
  const title = `${equipment.name} — ${userName}`;
  const overdue = getRentalOverdueInfo(rental, nowMs);
  const showEndangered = overdue?.kind === "active";
  const displayAmount = getRentalDisplayAmount(rental, nowMs);
  const hasDuration = rental.state !== "cancelled" && rental.state !== "expired";
  const amountLabel =
    rental.state === "active"
      ? "Trenutni iznos"
      : rental.state === "completed" || rental.state === "closed"
        ? "Konačan iznos"
        : "Iznos";
  const isClosed = rental.state === "closed";
  const closeNote = rental.closeNote?.trim() ?? "";
  const visibleReports = showAllReports
    ? problemReports
    : problemReports.slice(0, REPORTS_PREVIEW_LIMIT);
  const endangeredFromQuery = `?from=${encodeURIComponent(fromPath)}`;

  return (
    <section className="flex flex-col gap-6">
      <title>{`${title} — Bumerang administracija`}</title>
      <Breadcrumbs>
        <Breadcrumbs.Item href={fromPath} className="no-underline">
          {backLabel(fromPath)}
        </Breadcrumbs.Item>
        <Breadcrumbs.Item>{title}</Breadcrumbs.Item>
      </Breadcrumbs>

      <header className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1
            ref={headingRef}
            tabIndex={-1}
            className="min-w-0 rounded-md text-2xl font-semibold tracking-tight text-foreground outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            {title}
          </h1>
          <RentalStateChip state={rental.state} />
          {overdue !== null ? <OverdueIndicator overdueMs={overdue.overdueMs} /> : null}
          {showEndangered ? <EndangeredIndicator count={endangeredReservations.length} /> : null}
          {overdue?.kind === "active" ? (
            <Button variant="danger" onPress={() => setIsCloseOpen(true)}>
              Zatvori iznajmljivanje
            </Button>
          ) : null}
        </div>

        <Card className="p-4">
          <dl className="grid grid-cols-2 gap-4 lg:grid-cols-3">
            <div className="flex flex-col gap-1">
              <dt className="text-xs font-medium text-muted">Trajanje</dt>
              <dd className="text-base font-semibold text-foreground tabular-nums">
                {hasDuration ? formatSpan(getRentalDurationMs(rental, nowMs)) : <EmptyValue />}
              </dd>
            </div>

            <div className="flex flex-col gap-1">
              <dt className="text-xs font-medium text-muted">{amountLabel}</dt>
              <dd className="flex flex-col gap-0.5">
                <span className="text-base font-semibold text-foreground">
                  {displayAmount !== null ? <MoneyDisplay amount={displayAmount} /> : <EmptyValue />}
                </span>
                <span className="text-xs text-muted tabular-nums">
                  {formatDinars(rental.pricePerHour)}/h iz trenutka rezervacije
                </span>
              </dd>
            </div>

            {overdue !== null ? (
              <div className="flex flex-col gap-1">
                <dt className="text-xs font-medium text-muted">Prekoračenje</dt>
                <dd className="flex flex-col gap-0.5">
                  <span className="text-base font-semibold text-danger tabular-nums">
                    {formatSpan(overdue.overdueMs)}
                  </span>
                  <span className="text-xs text-muted">
                    {overdue.kind === "active"
                      ? "Oprema još nije vraćena"
                      : "Vraćeno posle rezervisanog kraja"}
                  </span>
                </dd>
              </div>
            ) : null}
          </dl>
        </Card>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-8 lg:col-span-2">
          <section aria-labelledby="korisnik-heading" className="flex flex-col gap-3">
            <h2 id="korisnik-heading" className="text-lg font-semibold text-foreground">
              Korisnik
            </h2>
            <Card className="p-6">
              <dl className="grid gap-4">
                <DetailField label="Ime i prezime">{userName}</DetailField>
                <DetailField label="Korisničko ime">
                  {user.username.length > 0 ? `@${user.username}` : <EmptyValue />}
                </DetailField>
                <DetailField label="Telefon">
                  {user.phone.trim().length > 0 ? (
                    <a
                      href={`tel:${user.phone.replace(/\s+/g, "")}`}
                      className="text-accent underline-offset-2 hover:underline"
                    >
                      {user.phone}
                    </a>
                  ) : (
                    <EmptyValue>Nije unet</EmptyValue>
                  )}
                </DetailField>
                <DetailField label="Email">
                  {user.email.trim().length > 0 ? (
                    <span className="break-all">{user.email}</span>
                  ) : (
                    <EmptyValue>Nije unet</EmptyValue>
                  )}
                </DetailField>
              </dl>
            </Card>
          </section>

          <section aria-labelledby="vreme-heading" className="flex flex-col gap-3">
            <h2 id="vreme-heading" className="text-lg font-semibold text-foreground">
              Vreme i plaćanje
            </h2>
            <Card className="p-6">
              <dl className="grid gap-4">
                <DetailField label="Rezervisani termin">
                  <BelgradeTimestamp ms={rental.reservedStart} /> –{" "}
                  <BelgradeTimestamp ms={rental.reservedEnd} />
                </DetailField>
                <DetailField label="Stvarni početak">
                  {rental.actualStart !== undefined ? (
                    <BelgradeTimestamp ms={rental.actualStart} />
                  ) : (
                    <EmptyValue />
                  )}
                </DetailField>
                <DetailField label="Stvarni kraj">
                  {rental.actualEnd !== undefined ? (
                    <BelgradeTimestamp ms={rental.actualEnd} />
                  ) : (
                    <EmptyValue />
                  )}
                </DetailField>
                <DetailField label="Poziv na broj">
                  <CopyableCode value={rental.referenceNumber} label="poziv na broj" />
                </DetailField>
                <DetailField label="Status plaćanja">
                  <RentalPaymentSummary status={rental.paymentStatus} />
                </DetailField>
                <DetailField label="Način plaćanja">
                  {rental.paymentMethod !== undefined ? (
                    PAYMENT_METHOD_LABELS[rental.paymentMethod]
                  ) : (
                    <EmptyValue />
                  )}
                </DetailField>
                <DetailField label="Datum uplate">
                  {rental.paidAt !== undefined ? (
                    <BelgradeTimestamp ms={rental.paidAt} />
                  ) : (
                    <EmptyValue />
                  )}
                </DetailField>
                {isClosed ? (
                  <>
                    <DetailField label="Napomena zatvaranja">
                      {closeNote.length > 0 ? (
                        <span className="whitespace-pre-line break-words">{closeNote}</span>
                      ) : (
                        <EmptyValue>Bez napomene</EmptyValue>
                      )}
                    </DetailField>
                    <DetailField label="Administrator zatvaranja">
                      {closedByName ?? <EmptyValue>Nepoznat administrator</EmptyValue>}
                    </DetailField>
                  </>
                ) : null}
              </dl>
            </Card>
          </section>

          <section aria-labelledby="fotografije-heading" className="flex flex-col gap-3">
            <h2 id="fotografije-heading" className="text-lg font-semibold text-foreground">
              Fotografije sa vraćanja
            </h2>
            {returnPhotoUrls.length === 0 ? (
              <SectionEmpty
                icon={<Picture aria-hidden="true" />}
                title={RETURN_PHOTOS_EMPTY_TEXT[rental.state]}
              />
            ) : (
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {returnPhotoUrls.map((url, index) => (
                  <li key={url}>
                    <button
                      type="button"
                      aria-label={`Otvori fotografiju vraćanja ${index + 1} od ${returnPhotoUrls.length}`}
                      onClick={() => {
                        setPhoto({ url, index });
                        setIsPhotoOpen(true);
                      }}
                      className="relative block aspect-square w-full cursor-zoom-in overflow-hidden rounded-xl border border-border/60 bg-surface-secondary outline-none transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-focus"
                    >
                      <Image
                        src={url}
                        alt=""
                        fill
                        unoptimized
                        sizes="(min-width: 640px) 25vw, 50vw"
                        className="object-cover"
                      />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="prijave-heading" className="flex flex-col gap-3">
            <h2 id="prijave-heading" className="text-lg font-semibold text-foreground">
              Prijave problema
            </h2>
            {problemReports.length === 0 ? (
              <SectionEmpty
                icon={<TriangleExclamation aria-hidden="true" />}
                title="Nema prijava problema za ovo iznajmljivanje."
              />
            ) : (
              <Table variant="primary">
                <Table.ScrollContainer>
                  <Table.Content aria-labelledby="prijave-heading" className="min-w-[640px]">
                    <Table.Header>
                      <Table.Column isRowHeader>Vreme</Table.Column>
                      <Table.Column>Prijavio</Table.Column>
                      <Table.Column>Status</Table.Column>
                      <Table.Column>Opis</Table.Column>
                      <Table.Column>Fotografija</Table.Column>
                    </Table.Header>
                    <Table.Body>
                      {visibleReports.map((report) => {
                        const statusChip = REPORT_STATUS_CHIP[report.status];
                        return (
                          <Table.Row key={report._id} id={report._id}>
                            <Table.Cell className="whitespace-nowrap">
                              <BelgradeTimestamp
                                ms={report._creationTime}
                                className="text-sm text-foreground"
                              />
                            </Table.Cell>
                            <Table.Cell className="whitespace-nowrap">{report.reporterName}</Table.Cell>
                            <Table.Cell>
                              <Chip size="sm" color={statusChip.color} variant="soft">
                                <statusChip.Icon className="size-3 shrink-0" aria-hidden="true" />
                                <Chip.Label>{PROBLEM_REPORT_STATUS_LABELS[report.status]}</Chip.Label>
                              </Chip>
                            </Table.Cell>
                            <Table.Cell className="whitespace-pre-line break-words">
                              {report.description}
                            </Table.Cell>
                            <Table.Cell className="whitespace-nowrap">
                              {report.photoUrl !== null ? (
                                <a
                                  href={report.photoUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-sm text-accent underline-offset-2 hover:underline"
                                >
                                  Otvori
                                  <ArrowUpRightFromSquare className="size-3.5" aria-hidden="true" />
                                  <span className="sr-only">fotografiju prijave (nova kartica)</span>
                                </a>
                              ) : (
                                <EmptyValue />
                              )}
                            </Table.Cell>
                          </Table.Row>
                        );
                      })}
                    </Table.Body>
                  </Table.Content>
                </Table.ScrollContainer>
                {problemReports.length > REPORTS_PREVIEW_LIMIT ? (
                  <Table.Footer className="flex items-center justify-between gap-3">
                    <span className="text-xs text-muted tabular-nums">
                      Prikazano {visibleReports.length} od {problemReports.length}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      onPress={() => setShowAllReports((prev) => !prev)}
                    >
                      {showAllReports ? "Prikaži manje" : `Prikaži sve (${problemReports.length})`}
                    </Button>
                  </Table.Footer>
                ) : null}
              </Table>
            )}
          </section>
        </div>

        <aside className="flex min-w-0 flex-col gap-6 lg:col-span-1">
          <Card aria-labelledby="oprema-heading" className="gap-4 p-6">
            <Card.Header>
              <h2 id="oprema-heading" className="text-base font-semibold text-foreground">
                Oprema
              </h2>
            </Card.Header>
            <Card.Content className="flex flex-col gap-3">
              <EquipmentPhoto photoUrl={equipment.photoUrl} alt={equipment.name} size="lg" />
              <div className="flex min-w-0 flex-col gap-1">
                <span className="text-sm font-semibold text-foreground">{equipment.name}</span>
                <EquipmentTypeLabel type={equipment.type} className="text-xs text-muted" />
              </div>
              <div>
                <EquipmentStatusChip status={equipment.status} />
              </div>
            </Card.Content>
            <Card.Footer>
              <NextLink
                href={`/oprema/${equipment._id}`}
                className={buttonVariants({ variant: "outline", fullWidth: true })}
              >
                Otvori opremu
              </NextLink>
            </Card.Footer>
          </Card>

          {showEndangered ? (
            <Card aria-labelledby="ugrozene-heading" className="gap-4 p-6">
              <Card.Header>
                <h2 id="ugrozene-heading" className="text-base font-semibold text-foreground">
                  Ugrožene rezervacije
                </h2>
              </Card.Header>
              <Card.Content>
                {endangeredReservations.length === 0 ? (
                  <p className="text-sm text-muted">Nema ugroženih rezervacija.</p>
                ) : (
                  <ul className="flex flex-col divide-y divide-separator">
                    {endangeredReservations.map((reservation) => (
                      <li key={reservation._id} className="py-2 first:pt-0 last:pb-0">
                        <NextLink
                          href={`${RENTALS_PATH}/${reservation._id}${endangeredFromQuery}`}
                          className="flex flex-col gap-0.5 rounded-md outline-none hover:underline focus-visible:ring-2 focus-visible:ring-focus"
                        >
                          <span className="text-sm font-medium text-foreground">
                            {reservation.userName}
                          </span>
                          <span className="text-xs text-muted">
                            <BelgradeTimestamp ms={reservation.reservedStart} /> –{" "}
                            <BelgradeTimestamp ms={reservation.reservedEnd} />
                          </span>
                          <span className="text-xs text-muted">
                            {formatLateWarningLabel(reservation.lateWarnedAt, todayStartMs)}
                          </span>
                        </NextLink>
                      </li>
                    ))}
                  </ul>
                )}
              </Card.Content>
            </Card>
          ) : null}
        </aside>
      </div>

      <RentalCloseDialog
        rentalId={rentalId}
        isOpen={isCloseOpen}
        onOpenChange={setIsCloseOpen}
        onClosed={() => headingRef.current?.focus({ preventScroll: true })}
      />

      <Modal.Backdrop isOpen={isPhotoOpen} onOpenChange={setIsPhotoOpen}>
        <Modal.Container size="full">
          <Modal.Dialog aria-label="Fotografija vraćanja" className="p-0">
            {/* z-10: the relative body comes later in the DOM and would paint over it. */}
            <Modal.CloseTrigger aria-label="Zatvori fotografiju" className="z-10" />
            <Modal.Body className="relative flex h-full items-center justify-center p-4">
              {photo !== null ? (
                <div className="relative size-full">
                  <Image
                    src={photo.url}
                    alt={`Fotografija vraćanja ${photo.index + 1} od ${returnPhotoUrls.length}`}
                    fill
                    unoptimized
                    sizes="100vw"
                    className="object-contain"
                  />
                </div>
              ) : null}
            </Modal.Body>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </section>
  );
}
