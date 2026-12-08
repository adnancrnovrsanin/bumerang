import { Suspense } from "react";
import type { Metadata } from "next";
import { RentalsOverview } from "@/components/rentals/rentals-overview";

// This route reads the session and redirects on it, so navigating here blocks
// on the server by design (see the Next.js guide "Authentication with Cache
// Components").
export const instant = false;

export const metadata: Metadata = {
  title: "Iznajmljivanja — Bumerang administracija",
};

export default function IznajmljivanjaPage() {
  return (
    <Suspense>
      <RentalsOverview />
    </Suspense>
  );
}
