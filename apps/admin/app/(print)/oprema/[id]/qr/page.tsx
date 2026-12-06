import type { Metadata } from "next";
import { EquipmentQrPrint } from "@/components/equipment/equipment-qr-print";

// This route sits inside the authenticated print layout, which reads the
// session on the server (see the Next.js guide "Authentication with Cache
// Components").
export const instant = false;

export const metadata: Metadata = {
  title: "Štampa QR nalepnice — Bumerang administracija",
};

export default async function EquipmentQrPrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return <EquipmentQrPrint equipmentId={id} />;
}
