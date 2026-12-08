import { Suspense } from "react";
import type { Metadata } from "next";
import { RentalDetailSkeleton, RentalDetailView } from "@/components/rentals/rental-detail";

// This route sits inside the authenticated admin layout, which reads the
// session on the server (see the Next.js guide "Authentication with Cache
// Components").
export const instant = false;

export const metadata: Metadata = {
  title: "Detalj iznajmljivanja — Bumerang administracija",
};

export default async function RentalDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <Suspense fallback={<RentalDetailSkeleton />}>
      <RentalDetailView rentalId={id} />
    </Suspense>
  );
}
