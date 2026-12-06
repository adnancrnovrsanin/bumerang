"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Skeleton } from "@heroui/react";

type GeneratedSvg = {
  key: string;
  svg: string;
};

/** Renders a crisp, print-safe SVG QR code for an equipment identifier. */
export function QrCodeSvg({
  value,
  size = 180,
  label,
  className,
}: {
  value: string;
  size?: number;
  label: string;
  className?: string;
}) {
  const cacheKey = `${value}::${size}`;
  const [generated, setGenerated] = useState<GeneratedSvg | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    QRCode.toString(value, {
      type: "svg",
      margin: 1,
      width: size,
      errorCorrectionLevel: "M",
      color: {
        dark: "#000000",
        light: "#ffffff",
      },
    })
      .then((svgMarkup) => {
        if (!cancelled) {
          setGenerated({ key: cacheKey, svg: svgMarkup });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFailedKey(cacheKey);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [cacheKey, size, value]);

  const svg = generated?.key === cacheKey ? generated.svg : null;
  const hasFailed = failedKey === cacheKey;

  return (
    <figure
      role="img"
      aria-label={label}
      className={
        className
          ? `inline-flex flex-col items-center ${className}`
          : "inline-flex flex-col items-center"
      }
    >
      {svg !== null ? (
        <div
          aria-hidden="true"
          className="overflow-hidden rounded-xl border border-border/60 bg-white p-2 print:border-zinc-300 [&>svg]:block [&>svg]:h-auto [&>svg]:max-w-full"
          style={{ width: size, maxWidth: "100%" }}
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      ) : hasFailed ? (
        <div
          className="flex items-center justify-center rounded-xl border border-border bg-white p-4 text-center text-xs text-muted"
          style={{ width: size, height: size, maxWidth: "100%" }}
        >
          QR kod nije dostupan
        </div>
      ) : (
        <Skeleton
          aria-hidden="true"
          className="rounded-xl"
          style={{ width: size, height: size, maxWidth: "100%" }}
        />
      )}
    </figure>
  );
}
