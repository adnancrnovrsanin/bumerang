import { Suspense } from "react";
import type { Metadata } from "next";
import { EquipmentOverview } from "@/components/equipment/equipment-overview";

// This route reads the session and redirects on it, so navigating here blocks
// on the server by design (see the Next.js guide "Authentication with Cache
// Components").
export const instant = false;

export const metadata: Metadata = {
  title: "Pregled opreme — Bumerang administracija",
};

export default function HomePage() {
  return (
    <Suspense>
      <EquipmentOverview />
    </Suspense>
  );
}
