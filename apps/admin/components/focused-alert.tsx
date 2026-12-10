"use client";

import { useEffect, useRef } from "react";
import { Alert } from "@heroui/react";

/** Focusable danger alert so keyboard and screen reader users land on locks and submit errors. */
export function FocusedAlert({ message }: { message: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    ref.current?.focus();
  }, [message]);

  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="alert"
      className="rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-focus"
    >
      <Alert status="danger">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>{message}</Alert.Title>
        </Alert.Content>
      </Alert>
    </div>
  );
}
