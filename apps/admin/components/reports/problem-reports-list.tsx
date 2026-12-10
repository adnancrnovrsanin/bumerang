"use client";

import { useState } from "react";
import NextLink from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "convex/react";
import { TriangleExclamation } from "@gravity-ui/icons";
import { Card, Skeleton, Table } from "@heroui/react";
import { EmptyState } from "@heroui-pro/react";
import { api } from "@bumerang/backend/convex/_generated/api";
import { PROBLEM_REPORT_SOURCE_LABELS } from "@bumerang/backend/convex/lib/equipmentMeta";
import { BelgradeTimestamp } from "@/components/kinds/equipment-kinds";
import { QueryErrorBoundary } from "@/components/query-error-boundary";
import {
  ProblemReportDecisionChip,
  ProblemReportStatusChip,
} from "@/components/reports/report-chips";

function ProblemReportsSkeleton() {
  return (
    <Card className="p-4" aria-busy="true">
      <div className="flex flex-col gap-3">
        <Skeleton className="h-8 w-full rounded" />
        {Array.from({ length: 5 }, (_, index) => (
          <Skeleton key={index} className="h-12 w-full rounded" />
        ))}
      </div>
    </Card>
  );
}

function ProblemReportsListContent() {
  const router = useRouter();
  // inspect-ignore query-without-error-branch: Convex useQuery throws to the local QueryErrorBoundary in ProblemReportsList, which renders retry.
  const rows = useQuery(api.problemReports.list, {});

  if (rows === undefined) {
    return <ProblemReportsSkeleton />;
  }

  if (rows.length === 0) {
    return (
      <Card className="p-6">
        <EmptyState>
          <EmptyState.Header>
            <EmptyState.Media variant="icon">
              <TriangleExclamation aria-hidden="true" />
            </EmptyState.Media>
            <EmptyState.Title>Trenutno nema prijava problema.</EmptyState.Title>
            <EmptyState.Description>
              Sve prijave korisnika sa terena pojaviće se na ovom mestu.
            </EmptyState.Description>
          </EmptyState.Header>
        </EmptyState>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Table variant="primary">
        <Table.ScrollContainer>
          <Table.Content
            aria-label="Prijave problema"
            className="min-w-[540px] sm:min-w-[740px]"
            onRowAction={(key) => {
              router.push(`/prijave/${String(key)}`);
            }}
          >
            <Table.Header>
              <Table.Column>Status</Table.Column>
              <Table.Column isRowHeader>Oprema</Table.Column>
              <Table.Column>Opis</Table.Column>
              <Table.Column className="hidden sm:table-cell">Korisnik</Table.Column>
              <Table.Column className="hidden lg:table-cell">Izvor</Table.Column>
              <Table.Column className="hidden md:table-cell">Vreme</Table.Column>
              <Table.Column>Odluka</Table.Column>
            </Table.Header>
            <Table.Body>
              {rows.map((row) => (
                <Table.Row key={row._id} id={row._id} className="cursor-pointer">
                  <Table.Cell className="whitespace-nowrap">
                    <ProblemReportStatusChip status={row.status} />
                  </Table.Cell>
                  <Table.Cell className="whitespace-nowrap">
                    <NextLink
                      href={`/prijave/${row._id}`}
                      className="font-medium text-foreground underline-offset-2 hover:underline focus-visible:underline"
                    >
                      {row.equipmentName}
                    </NextLink>
                  </Table.Cell>
                  <Table.Cell>
                    {/* inspect-ignore truncate-without-full-value: Plan truncates to 2 lines in the queue; clicking any row opens /prijave/[id], which displays the full description. */}
                    <span className="line-clamp-2 max-w-md text-sm text-foreground">
                      {row.description}
                    </span>
                  </Table.Cell>
                  <Table.Cell className="hidden sm:table-cell whitespace-nowrap">
                    {row.reporterName}
                  </Table.Cell>
                  <Table.Cell className="hidden lg:table-cell whitespace-nowrap text-muted">
                    {PROBLEM_REPORT_SOURCE_LABELS[row.source]}
                  </Table.Cell>
                  <Table.Cell className="hidden md:table-cell whitespace-nowrap">
                    <BelgradeTimestamp
                      ms={row._creationTime}
                      className="text-sm text-foreground"
                    />
                  </Table.Cell>
                  <Table.Cell className="whitespace-nowrap">
                    {row.decision !== undefined ? (
                      <ProblemReportDecisionChip decision={row.decision} />
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table.Content>
        </Table.ScrollContainer>
      </Table>

      <p className="text-xs text-muted">
        Nove prijave su uvek na vrhu. Obrađena prijava se više ne menja.
      </p>
    </div>
  );
}

/** W14 problem reports queue mounted at /prijave. */
export function ProblemReportsList() {
  const [retryCounter, setRetryCounter] = useState(0);

  return (
    <section className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Prijave problema
        </h1>
        <p className="text-sm text-muted">
          Pregled i obrada prijava problema koje su korisnici poslali za opremu.
        </p>
      </header>

      <QueryErrorBoundary
        title="Greška pri učitavanju prijava problema"
        description="Došlo je do greške prilikom preuzimanja prijava problema."
        resetKey={`prijave-${retryCounter}`}
        onRetry={() => setRetryCounter((n) => n + 1)}
      >
        <ProblemReportsListContent key={retryCounter} />
      </QueryErrorBoundary>
    </section>
  );
}
