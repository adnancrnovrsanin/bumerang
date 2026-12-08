import { Suspense } from "react";
import type { Metadata } from "next";
import { RentalCalendar } from "@/components/rentals/rental-calendar";

// This route reads the session and redirects on it, so navigating here blocks
// on the server by design (see the Next.js guide "Authentication with Cache
// Components").
export const instant = false;

export const metadata: Metadata = {
  title: "Kalendar rezervacija — Bumerang administracija",
};

export default function KalendarPage() {
  return (
    <Suspense>
      <RentalCalendar />
    </Suspense>
  );
}
