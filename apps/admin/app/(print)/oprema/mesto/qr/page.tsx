import type { Metadata } from "next";
import { PickupPointQrPrint } from "@/components/equipment/pickup-point-qr-print";

// This route sits inside the authenticated print layout, which reads the
// session on the server (see the Next.js guide "Authentication with Cache
// Components").
export const instant = false;

export const metadata: Metadata = {
  title: "Štampa QR koda mesta — Bumerang administracija",
};

export default function PickupPointQrPrintPage() {
  return <PickupPointQrPrint />;
}
