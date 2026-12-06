"use client";

import NextLink from "next/link";
import { Clock } from "@gravity-ui/icons";
import { buttonVariants } from "@heroui/styles";
import { EmptyState } from "@heroui-pro/react";

export function ComingSoonPage({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <section className="flex min-h-[60vh] items-center justify-center">
      <h1 className="sr-only">{title}</h1>
      <EmptyState className="max-w-md">
        <EmptyState.Header>
          <EmptyState.Media variant="icon">
            <Clock aria-hidden="true" />
          </EmptyState.Media>
          <EmptyState.Title>{title}</EmptyState.Title>
          <EmptyState.Description>{description}</EmptyState.Description>
        </EmptyState.Header>
        <EmptyState.Content>
          <NextLink href="/" className={buttonVariants({ variant: "outline" })}>
            Nazad na pregled opreme
          </NextLink>
        </EmptyState.Content>
      </EmptyState>
    </section>
  );
}
