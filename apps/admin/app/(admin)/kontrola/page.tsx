import type { Metadata } from "next";
import { InspectionsQueue } from "@/components/inspections/inspections-queue";

// This route sits inside the authenticated admin layout, which reads the
// session on the server.
export const instant = false;

export const metadata: Metadata = {
  title: "Kontrola opreme — Bumerang administracija",
};

export default function KontrolaPage() {
  return <InspectionsQueue />;
}
