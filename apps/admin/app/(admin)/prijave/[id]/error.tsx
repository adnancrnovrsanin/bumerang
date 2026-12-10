"use client";

import NextLink from "next/link";
import { CircleExclamation } from "@gravity-ui/icons";
import { Button, Card } from "@heroui/react";
import { buttonVariants } from "@heroui/styles";
import { EmptyState } from "@heroui-pro/react";
import { extractAppError } from "@bumerang/backend/convex/lib/errors";

function resolveErrorMessage(error: unknown): string {
  const appError = extractAppError(error);
  if (appError !== null) {
    return appError.message;
  }
  if (error instanceof Error && error.name === "AbortError") {
    return "Zahtev je prekinut. Pokušaj ponovo.";
  }
  return "Došlo je do greške prilikom učitavanja prijave problema. Pokušaj ponovo.";
}

export default function ProblemReportDetailError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  const message = resolveErrorMessage(error);

  return (
    <section role="alert" className="flex flex-col gap-6">
      <Card className="p-6">
        <EmptyState>
          <EmptyState.Header>
            <EmptyState.Media variant="icon">
              <CircleExclamation className="text-danger" aria-hidden="true" />
            </EmptyState.Media>
            <h1 className="empty-state__title text-lg">
              Greška pri učitavanju prijave problema
            </h1>
            <EmptyState.Description>{message}</EmptyState.Description>
          </EmptyState.Header>
          <EmptyState.Content className="flex-row flex-wrap justify-center gap-2">
            <Button variant="outline" onPress={() => retry()}>
              Pokušaj ponovo
            </Button>
            <NextLink href="/prijave" className={buttonVariants({ variant: "ghost" })}>
              Nazad na prijave
            </NextLink>
          </EmptyState.Content>
        </EmptyState>
      </Card>
    </section>
  );
}
