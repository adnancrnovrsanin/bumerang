import { Suspense } from "react";
import type { Metadata } from "next";
import {
  ProblemReportDetailSkeleton,
  ProblemReportDetailView,
} from "@/components/reports/problem-report-detail";

// This route sits inside the authenticated admin layout, which reads the
// session on the server.
export const instant = false;

export const metadata: Metadata = {
  title: "Detalj prijave problema — Bumerang administracija",
};

export default async function ProblemReportDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <Suspense fallback={<ProblemReportDetailSkeleton />}>
      <ProblemReportDetailView reportId={id} />
    </Suspense>
  );
}
