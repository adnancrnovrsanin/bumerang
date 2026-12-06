import { Suspense } from "react";
import type { Metadata } from "next";
import {
  EquipmentDetailSkeleton,
  EquipmentDetailView,
} from "@/components/equipment/equipment-detail";

// This route sits inside the authenticated admin layout, which reads the
// session on the server (see the Next.js guide "Authentication with Cache
// Components").
export const instant = false;

export const metadata: Metadata = {
  title: "Detalj opreme — Bumerang administracija",
};

export default async function EquipmentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <Suspense fallback={<EquipmentDetailSkeleton />}>
      <EquipmentDetailView equipmentId={id} />
    </Suspense>
  );
}
