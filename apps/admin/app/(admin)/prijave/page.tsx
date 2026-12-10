import type { Metadata } from "next";
import { ProblemReportsList } from "@/components/reports/problem-reports-list";

// This route sits inside the authenticated admin layout, which reads the
// session on the server.
export const instant = false;

export const metadata: Metadata = {
  title: "Prijave problema — Bumerang administracija",
};

export default function PrijavePage() {
  return <ProblemReportsList />;
}
