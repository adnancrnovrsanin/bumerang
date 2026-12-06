"use client";

import type { ReactNode } from "react";
import { Component, useEffect, useRef, useState } from "react";
import Image from "next/image";
import NextLink from "next/link";
import { useQuery } from "convex/react";
import {
  ArrowLeft,
  Box,
  CircleExclamation,
  Printer,
} from "@gravity-ui/icons";
import { Button, Card, Skeleton } from "@heroui/react";
import { buttonVariants } from "@heroui/styles";
import { EmptyState } from "@heroui-pro/react";
import { api } from "@bumerang/backend/convex/_generated/api";
import { QrCodeSvg } from "@/components/equipment/qr-code-svg";
import { EquipmentTypeLabel } from "@/components/kinds/equipment-kinds";
import { useBelgradeTodayStartMs } from "@/lib/today";

class PrintErrorBoundary extends Component<
  { children: ReactNode; resetKey: string; onRetry: () => void },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidUpdate(prevProps: { resetKey: string }) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <Card className="mx-auto w-full max-w-md p-6">
          <EmptyState>
            <EmptyState.Header>
              <EmptyState.Media variant="icon">
                <CircleExclamation className="text-danger" aria-hidden="true" />
              </EmptyState.Media>
              <h1 className="empty-state__title text-lg">
                Greška pri učitavanju nalepnice
              </h1>
              <EmptyState.Description>
                Došlo je do greške prilikom preuzimanja podataka o opremi.
              </EmptyState.Description>
            </EmptyState.Header>
            <EmptyState.Content>
              <Button
                variant="outline"
                onPress={() => {
                  this.setState({ hasError: false });
                  this.props.onRetry();
                }}
              >
                Pokušaj ponovo
              </Button>
            </EmptyState.Content>
          </EmptyState>
        </Card>
      );
    }
    return this.props.children;
  }
}

function QrStickerSkeleton() {
  return (
    <Card
      aria-busy="true"
      className="mx-auto flex w-full max-w-md flex-col items-center gap-5 p-8 text-center"
    >
      <Skeleton className="h-7 w-32 rounded" />
      <div className="flex flex-col items-center gap-2">
        <Skeleton className="h-7 w-52 rounded" />
        <Skeleton className="h-4 w-24 rounded" />
      </div>
      <Skeleton className="size-[220px] rounded-xl" />
      <Skeleton className="h-7 w-48 rounded-md" />
    </Card>
  );
}

function EquipmentQrPrintContent({
  equipmentId,
  onReadyChange,
}: {
  equipmentId: string;
  onReadyChange: (ready: boolean) => void;
}) {
  const todayStartMs = useBelgradeTodayStartMs();
  const detail = useQuery(api.equipment.getDetail, {
    equipmentId,
    todayStartMs,
  });

  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusedIdRef = useRef<string | null>(null);

  useEffect(() => {
    onReadyChange(Boolean(detail));
  }, [detail, onReadyChange]);

  useEffect(() => {
    if (detail && focusedIdRef.current !== detail.equipment._id) {
      focusedIdRef.current = detail.equipment._id;
      headingRef.current?.focus({ preventScroll: true });
    }
  }, [detail]);

  if (detail === undefined) {
    return <QrStickerSkeleton />;
  }

  if (detail === null) {
    return (
      <Card className="mx-auto w-full max-w-md p-6">
        <title>Oprema nije pronađena — Bumerang administracija</title>
        <EmptyState>
          <EmptyState.Header>
            <EmptyState.Media variant="icon">
              <Box aria-hidden="true" />
            </EmptyState.Media>
            <h1 className="empty-state__title text-lg">
              Oprema nije pronađena
            </h1>
            <EmptyState.Description>
              Tražena jedinica opreme ne postoji ili nije dostupna za štampu.
            </EmptyState.Description>
          </EmptyState.Header>
          <EmptyState.Content>
            <NextLink href="/" className={buttonVariants({ variant: "outline" })}>
              Nazad na pregled opreme
            </NextLink>
          </EmptyState.Content>
        </EmptyState>
      </Card>
    );
  }

  const { equipment } = detail;

  return (
    <article className="qr-sticker-sheet mx-auto flex w-full max-w-md flex-col items-center gap-5 rounded-2xl border border-border bg-surface p-8 text-center shadow-surface">
      <title>{`${equipment.name} — Štampa QR nalepnice — Bumerang administracija`}</title>
      <Image
        src="/bumerang-logo/bumerang-logo.svg"
        alt="Bumerang"
        width={160}
        height={36}
        className="h-8 w-auto"
        priority
      />

      <div className="flex flex-col items-center gap-1">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="rounded-md text-xl font-semibold tracking-tight text-foreground outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          {equipment.name}
        </h1>
        <EquipmentTypeLabel
          type={equipment.type}
          className="text-sm text-muted"
        />
      </div>

      <QrCodeSvg
        value={equipment.qrCode}
        size={220}
        label={`QR kod za opremu ${equipment.name}`}
      />

      <code className="rounded-md bg-surface-secondary px-3 py-1.5 font-mono text-sm font-medium text-foreground print:bg-transparent print:px-0">
        {equipment.qrCode}
      </code>
    </article>
  );
}

export function EquipmentQrPrint({ equipmentId }: { equipmentId: string }) {
  const [isReady, setIsReady] = useState(false);
  const [retryCounter, setRetryCounter] = useState(0);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-6 py-8 print:max-w-none print:p-0">
      <div className="print:hidden flex flex-wrap items-center justify-between gap-3 border-b border-separator pb-4">
        <NextLink
          href={`/oprema/${equipmentId}`}
          className={buttonVariants({ variant: "outline" })}
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Nazad na detalj
        </NextLink>

        <Button
          variant="primary"
          isDisabled={!isReady}
          onPress={() => window.print()}
        >
          <Printer className="size-4" aria-hidden="true" />
          Štampaj nalepnicu
        </Button>
      </div>

      <PrintErrorBoundary
        resetKey={`${equipmentId}-${retryCounter}`}
        onRetry={() => {
          setIsReady(false);
          setRetryCounter((count) => count + 1);
        }}
      >
        <EquipmentQrPrintContent
          key={`${equipmentId}-${retryCounter}`}
          equipmentId={equipmentId}
          onReadyChange={setIsReady}
        />
      </PrintErrorBoundary>
    </main>
  );
}
