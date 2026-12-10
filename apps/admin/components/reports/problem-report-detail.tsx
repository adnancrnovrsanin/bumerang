"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import NextLink from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery } from "convex/react";
import { Picture, TriangleExclamation } from "@gravity-ui/icons";
import {
  Breadcrumbs,
  Button,
  Card,
  Description,
  Label,
  Modal,
  Radio,
  RadioGroup,
  Skeleton,
} from "@heroui/react";
import { buttonVariants } from "@heroui/styles";
import { EmptyState } from "@heroui-pro/react";
import { api } from "@bumerang/backend/convex/_generated/api";
import {
  formatProblemReportSourceDetail,
  PROBLEM_REPORT_DECISION_LABELS,
  type ProblemReportDecision,
} from "@bumerang/backend/convex/lib/equipmentMeta";
import {
  BelgradeTimestamp,
  EquipmentStatusChip,
} from "@/components/kinds/equipment-kinds";
import { ProblemReportDecisionDialog } from "@/components/reports/problem-report-decision-dialog";
import {
  ProblemReportDecisionChip,
  ProblemReportStatusChip,
} from "@/components/reports/report-chips";
import { sanitizeReturnPath } from "@/lib/return-path";

const PRIJAVE_PATH = "/prijave";

const DECISION_OPTIONS = [
  { value: "no_action", description: "Status opreme ostaje isti." },
  { value: "maintenance", description: "Status postaje Na održavanju." },
  { value: "excluded", description: "Status postaje Isključena." },
] as const satisfies ReadonlyArray<{ value: ProblemReportDecision; description: string }>;

function backLabel(fromPath: string): string {
  if (fromPath.startsWith("/oprema")) {
    return "Pregled opreme";
  }
  if (fromPath.startsWith("/iznajmljivanja")) {
    return "Iznajmljivanja";
  }
  if (fromPath.startsWith("/kontrola")) {
    return "Kontrola opreme";
  }
  return "Prijave problema";
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[9.5rem_1fr] sm:gap-4">
      <dt className="text-sm font-medium text-muted">{label}</dt>
      <dd className="min-w-0 text-sm text-foreground">{children}</dd>
    </div>
  );
}

export function ProblemReportDetailSkeleton() {
  return (
    <section className="flex flex-col gap-6" aria-busy="true">
      <div className="flex flex-col gap-4">
        <Skeleton className="h-5 w-48 rounded" />
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Skeleton className="h-8 w-64 rounded" />
            <Skeleton className="h-6 w-20 rounded-full" />
          </div>
          <Skeleton className="h-10 w-32 rounded-xl" />
        </div>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-12">
        <Card className="overflow-hidden p-0 lg:col-span-7">
          <Skeleton className="h-64 w-full rounded-none" />
          <div className="flex flex-col gap-3 p-6">
            <Skeleton className="h-4 w-full rounded" />
            <Skeleton className="h-4 w-4/5 rounded" />
            <Skeleton className="h-5 w-1/2 rounded" />
            <Skeleton className="h-5 w-2/3 rounded" />
          </div>
        </Card>
        <div className="flex flex-col gap-6 lg:col-span-5">
          <Card className="p-6">
            <div className="flex flex-col gap-3">
              <Skeleton className="h-6 w-48 rounded" />
              <Skeleton className="h-5 w-40 rounded" />
              <Skeleton className="h-20 w-full rounded-xl" />
            </div>
          </Card>
          <Card className="p-6">
            <div className="flex flex-col gap-3">
              <Skeleton className="h-6 w-28 rounded" />
              <Skeleton className="h-12 w-full rounded" />
              <Skeleton className="h-12 w-full rounded" />
            </div>
          </Card>
        </div>
      </div>
    </section>
  );
}

export function ProblemReportDetailView({ reportId }: { reportId: string }) {
  const searchParams = useSearchParams();
  // inspect-ignore query-without-error-branch: Convex useQuery throws to the Next.js route error boundary at app/(admin)/prijave/[id]/error.tsx.
  const detail = useQuery(api.problemReports.getDetail, { reportId });

  const fromPath = sanitizeReturnPath(searchParams.get("from"), PRIJAVE_PATH);

  const [selectedDecision, setSelectedDecision] = useState<ProblemReportDecision | null>(null);
  const [decisionDialogOpen, setDecisionDialogOpen] = useState(false);
  const [lightboxPhoto, setLightboxPhoto] = useState<{ url: string; alt: string } | null>(null);

  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusedIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (detail && focusedIdRef.current !== detail.report._id) {
      focusedIdRef.current = detail.report._id;
      headingRef.current?.focus({ preventScroll: true });
    }
  }, [detail]);

  if (detail === undefined) {
    return <ProblemReportDetailSkeleton />;
  }

  if (detail === null) {
    return (
      <section className="flex flex-col gap-6">
        <title>Prijava problema nije pronađena — Bumerang administracija</title>
        <Breadcrumbs>
          <Breadcrumbs.Item href={fromPath} className="no-underline">
            {backLabel(fromPath)}
          </Breadcrumbs.Item>
          <Breadcrumbs.Item>Prijava problema nije pronađena</Breadcrumbs.Item>
        </Breadcrumbs>

        <Card className="p-6">
          <EmptyState>
            <EmptyState.Header>
              <EmptyState.Media variant="icon">
                <TriangleExclamation aria-hidden="true" />
              </EmptyState.Media>
              <h1 className="empty-state__title text-lg">Prijava problema nije pronađena</h1>
              <EmptyState.Description>
                Tražena prijava problema ne postoji ili nije dostupna.
              </EmptyState.Description>
            </EmptyState.Header>
            <EmptyState.Content>
              <NextLink href={PRIJAVE_PATH} className={buttonVariants({ variant: "outline" })}>
                Nazad na prijave
              </NextLink>
            </EmptyState.Content>
          </EmptyState>
        </Card>
      </section>
    );
  }

  const { report, reporter, equipment, rental, previousRental } = detail;
  const selfFromQuery = `?from=${encodeURIComponent(`/prijave/${report._id}`)}`;
  const isPrePickup = report.source === "reservation";
  const contextRental = isPrePickup ? previousRental : rental;
  const contextHeading = isPrePickup
    ? "Poslednje prethodno iznajmljivanje"
    : "Povezano iznajmljivanje";
  const reporterDisplay = reporter.username.length > 0
    ? `${reporter.firstName} ${reporter.lastName} (@${reporter.username})`
    : `${reporter.firstName} ${reporter.lastName}`;

  return (
    <section className="flex flex-col gap-6">
      <title>{`Prijava: ${equipment.name} — Bumerang administracija`}</title>

      <Breadcrumbs>
        <Breadcrumbs.Item href={fromPath} className="no-underline">
          {backLabel(fromPath)}
        </Breadcrumbs.Item>
        <Breadcrumbs.Item>{equipment.name}</Breadcrumbs.Item>
      </Breadcrumbs>

      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <h1
            ref={headingRef}
            tabIndex={-1}
            className="min-w-0 rounded-md text-2xl font-semibold tracking-tight text-foreground outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            {equipment.name}
          </h1>
          <ProblemReportStatusChip status={report.status} size="md" />
        </div>

        <NextLink
          href={`/oprema/${equipment._id}${selfFromQuery}`}
          className={buttonVariants({ variant: "outline" })}
        >
          Detalj opreme
        </NextLink>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-12">
        <section aria-labelledby="prijava-heading" className="flex min-w-0 flex-col gap-3 lg:col-span-7">
          <h2 id="prijava-heading" className="text-lg font-semibold text-foreground">
            Prijava
          </h2>
          <Card className="overflow-hidden p-0">
            {report.photoUrl !== null ? (
              <button
                type="button"
                aria-label={`Uvećaj fotografiju prijave za ${equipment.name}`}
                onClick={() =>
                  setLightboxPhoto({
                    url: report.photoUrl!,
                    alt: `Fotografija prijave problema za ${equipment.name}`,
                  })
                }
                className="relative block aspect-16/9 max-h-80 w-full cursor-zoom-in overflow-hidden border-b border-separator bg-surface-secondary outline-none transition-opacity hover:opacity-95 focus-visible:ring-2 focus-visible:ring-focus"
              >
                <Image
                  src={report.photoUrl}
                  alt={`Fotografija prijave problema za ${equipment.name}`}
                  fill
                  unoptimized
                  className="object-cover"
                />
              </button>
            ) : (
              <div className="flex h-48 w-full flex-col items-center justify-center gap-2 border-b border-separator bg-surface-secondary text-muted">
                <Picture className="size-8" aria-hidden="true" />
                <span className="text-sm">Bez fotografije</span>
              </div>
            )}

            <Card.Content className="flex flex-col gap-5 p-6">
              <p className="whitespace-pre-line break-words text-sm leading-relaxed text-foreground">
                {report.description}
              </p>

              <dl className="grid gap-3 border-t border-separator pt-4">
                <DetailRow label="Podneo">{reporterDisplay}</DetailRow>
                <DetailRow label="Vreme">
                  <BelgradeTimestamp ms={report._creationTime} />
                </DetailRow>
                <DetailRow label="Podneta iz">
                  {formatProblemReportSourceDetail(
                    report.source,
                    rental?.reservedStart,
                    rental?.reservedEnd,
                  )}
                </DetailRow>
                <DetailRow label="Status opreme">
                  <EquipmentStatusChip status={equipment.status} />
                </DetailRow>
              </dl>
            </Card.Content>
          </Card>
        </section>

        <div className="flex min-w-0 flex-col gap-6 lg:col-span-5">
          <section aria-labelledby="povezano-iznajmljivanje-heading" className="flex flex-col gap-3">
            <h2
              id="povezano-iznajmljivanje-heading"
              className="text-lg font-semibold text-foreground"
            >
              {contextHeading}
            </h2>

            {contextRental === null ? (
              <Card className="p-6">
                <p className="text-sm text-muted">
                  {isPrePickup
                    ? "Oprema ranije nije iznajmljivana."
                    : "Povezano iznajmljivanje nije dostupno."}
                </p>
              </Card>
            ) : (
              <Card className="gap-4 p-6">
                <Card.Content className="flex flex-col gap-4">
                  <dl className="grid gap-3">
                    <DetailRow label="Korisnik">{contextRental.userName}</DetailRow>
                    <DetailRow label="Vreme">
                      {contextRental.state === "active" ? (
                        <span className="flex flex-col gap-0.5">
                          <BelgradeTimestamp
                            ms={contextRental.actualStart ?? contextRental.reservedStart}
                          />
                          <span className="text-xs text-muted">Iznajmljivanje je još u toku</span>
                        </span>
                      ) : (
                        <>
                          <BelgradeTimestamp
                            ms={contextRental.actualStart ?? contextRental.reservedStart}
                          />{" "}
                          –{" "}
                          <BelgradeTimestamp
                            ms={contextRental.actualEnd ?? contextRental.reservedEnd}
                          />
                        </>
                      )}
                    </DetailRow>
                  </dl>

                  {contextRental.state !== "active" ? (
                    <div className="flex flex-col gap-2 border-t border-separator pt-3">
                      <span className="text-xs font-medium text-muted">Fotografije sa vraćanja</span>
                      {contextRental.returnPhotoUrls.length === 0 ? (
                        <p className="text-sm text-muted">Nema fotografija sa vraćanja.</p>
                      ) : (
                        <ul className="grid grid-cols-3 gap-2">
                          {contextRental.returnPhotoUrls.map((url, index) => (
                            <li key={url}>
                              <button
                                type="button"
                                aria-label={`Otvori fotografiju vraćanja ${index + 1} od ${contextRental.returnPhotoUrls.length}`}
                                onClick={() =>
                                  setLightboxPhoto({
                                    url,
                                    alt: `Fotografija vraćanja ${index + 1} od ${contextRental.returnPhotoUrls.length}`,
                                  })
                                }
                                className="relative block aspect-square w-full cursor-zoom-in overflow-hidden rounded-xl border border-border/60 bg-surface-secondary outline-none transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-focus"
                              >
                                <Image
                                  src={url}
                                  alt=""
                                  fill
                                  unoptimized
                                  sizes="(min-width: 1024px) 120px, 33vw"
                                  className="object-cover"
                                />
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ) : null}
                </Card.Content>
                <Card.Footer>
                  <NextLink
                    href={`/iznajmljivanja/${contextRental._id}${selfFromQuery}`}
                    className={buttonVariants({ variant: "outline", fullWidth: true })}
                  >
                    Otvori iznajmljivanje
                  </NextLink>
                </Card.Footer>
              </Card>
            )}
          </section>

          <section aria-labelledby="odluka-heading" className="flex flex-col gap-3">
            <h2 id="odluka-heading" className="text-lg font-semibold text-foreground">
              Odluka
            </h2>

            {report.status === "new" ? (
              <Card className="gap-4 p-6">
                <Card.Content>
                  <RadioGroup
                    name="report-decision"
                    value={selectedDecision}
                    onChange={(value) => setSelectedDecision(value as ProblemReportDecision)}
                  >
                    <Label className="sr-only">Izaberi odluku</Label>
                    {DECISION_OPTIONS.map((option) => (
                      <Radio key={option.value} value={option.value}>
                        <Radio.Content>
                          <Radio.Control>
                            <Radio.Indicator />
                          </Radio.Control>
                          {PROBLEM_REPORT_DECISION_LABELS[option.value]}
                        </Radio.Content>
                        <Description>{option.description}</Description>
                      </Radio>
                    ))}
                  </RadioGroup>
                </Card.Content>
                <Card.Footer className="flex flex-wrap items-center justify-end gap-2">
                  <NextLink href={fromPath} className={buttonVariants({ variant: "outline" })}>
                    Nazad
                  </NextLink>
                  <Button
                    variant="primary"
                    isDisabled={selectedDecision === null}
                    onPress={() => setDecisionDialogOpen(true)}
                  >
                    Nastavi
                  </Button>
                </Card.Footer>
              </Card>
            ) : (
              <Card className="p-6">
                <dl className="grid gap-3">
                  <DetailRow label="Odluka">
                    {report.decision !== undefined ? (
                      <ProblemReportDecisionChip decision={report.decision} />
                    ) : (
                      "—"
                    )}
                  </DetailRow>
                  <DetailRow label="Obradio">
                    {report.processedByName ?? "Nepoznat administrator"}
                  </DetailRow>
                  <DetailRow label="Vreme obrade">
                    {report.processedAt !== undefined ? (
                      <BelgradeTimestamp ms={report.processedAt} />
                    ) : (
                      "—"
                    )}
                  </DetailRow>
                </dl>
              </Card>
            )}
          </section>
        </div>
      </div>

      {selectedDecision !== null ? (
        <ProblemReportDecisionDialog
          detail={detail}
          decision={selectedDecision}
          isOpen={decisionDialogOpen}
          onOpenChange={setDecisionDialogOpen}
          onDecided={() => {
            setSelectedDecision(null);
            headingRef.current?.focus({ preventScroll: true });
          }}
        />
      ) : null}

      <Modal.Backdrop
        isOpen={lightboxPhoto !== null}
        onOpenChange={(open) => {
          if (!open) setLightboxPhoto(null);
        }}
      >
        <Modal.Container size="full">
          <Modal.Dialog aria-label="Uvećana fotografija" className="p-0">
            {/* z-10: the relative body comes later in the DOM and would paint over it. */}
            <Modal.CloseTrigger aria-label="Zatvori fotografiju" className="z-10" />
            <Modal.Body className="relative flex h-full items-center justify-center p-4">
              {lightboxPhoto !== null ? (
                <div className="relative size-full">
                  <Image
                    src={lightboxPhoto.url}
                    alt={lightboxPhoto.alt}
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
