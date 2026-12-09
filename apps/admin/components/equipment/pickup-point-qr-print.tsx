"use client";

import type { ReactNode } from "react";
import { Component, useEffect, useRef, useState } from "react";
import Image from "next/image";
import NextLink from "next/link";
import { useQuery } from "convex/react";
import {
  ArrowLeft,
  CircleExclamation,
  MapPin,
  Printer,
} from "@gravity-ui/icons";
import { Button, Card, Skeleton } from "@heroui/react";
import { buttonVariants } from "@heroui/styles";
import { EmptyState } from "@heroui-pro/react";
import { api } from "@bumerang/backend/convex/_generated/api";
import { QrCodeSvg } from "@/components/equipment/qr-code-svg";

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
                Greška pri učitavanju QR koda mesta
              </h1>
              <EmptyState.Description>
                Došlo je do greške prilikom preuzimanja podataka o mestu za preuzimanje i vraćanje.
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
        <Skeleton className="h-4 w-40 rounded" />
      </div>
      <Skeleton className="size-[220px] rounded-xl" />
      <Skeleton className="h-7 w-48 rounded-md" />
    </Card>
  );
}

function PickupPointQrPrintContent({
  onReadyChange,
}: {
  onReadyChange: (ready: boolean) => void;
}) {
  const point = useQuery(api.pickupPoints.get, {});

  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusedIdRef = useRef<string | null>(null);

  useEffect(() => {
    onReadyChange(Boolean(point));
  }, [point, onReadyChange]);

  useEffect(() => {
    if (point && focusedIdRef.current !== point._id) {
      focusedIdRef.current = point._id;
      headingRef.current?.focus({ preventScroll: true });
    }
  }, [point]);

  if (point === undefined) {
    return <QrStickerSkeleton />;
  }

  if (point === null) {
    return (
      <Card className="mx-auto w-full max-w-md p-6">
        <title>Mesto nije podešeno — Bumerang administracija</title>
        <EmptyState>
          <EmptyState.Header>
            <EmptyState.Media variant="icon">
              <MapPin aria-hidden="true" />
            </EmptyState.Media>
            <h1 className="empty-state__title text-lg">
              Mesto nije podešeno
            </h1>
            <EmptyState.Description>
              Mesto za preuzimanje i vraćanje još nema QR kod. Pokreni seed podataka.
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

  return (
    <article className="qr-sticker-sheet mx-auto flex w-full max-w-md flex-col items-center gap-5 rounded-2xl border border-border bg-surface p-8 text-center shadow-surface">
      <title>{`${point.name} — Štampa QR koda mesta — Bumerang administracija`}</title>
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
          {point.name}
        </h1>
        <p className="text-sm text-muted">Skeniraj pri vraćanju opreme</p>
      </div>

      <QrCodeSvg
        value={point.qrCode}
        size={220}
        label={`QR kod mesta ${point.name}`}
      />

      <code className="rounded-md bg-surface-secondary px-3 py-1.5 font-mono text-sm font-medium text-foreground print:bg-transparent print:px-0">
        {point.qrCode}
      </code>
    </article>
  );
}

/** Printable QR sticker view for the single pickup and return point. */
export function PickupPointQrPrint() {
  const [isReady, setIsReady] = useState(false);
  const [retryCounter, setRetryCounter] = useState(0);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-6 py-8 print:max-w-none print:p-0">
      <div className="print:hidden flex flex-wrap items-center justify-between gap-3 border-b border-separator pb-4">
        <NextLink
          href="/"
          className={buttonVariants({ variant: "outline" })}
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Nazad na pregled opreme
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
        resetKey={String(retryCounter)}
        onRetry={() => {
          setIsReady(false);
          setRetryCounter((count) => count + 1);
        }}
      >
        <PickupPointQrPrintContent
          key={retryCounter}
          onReadyChange={setIsReady}
        />
      </PrintErrorBoundary>
    </main>
  );
}
