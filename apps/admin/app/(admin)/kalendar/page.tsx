import type { Metadata } from "next";
import { ComingSoonPage } from "@/components/coming-soon-page";

export const instant = false;

export const metadata: Metadata = {
  title: "Kalendar rezervacija — Bumerang administracija",
};

export default function KalendarPage() {
  return (
    <ComingSoonPage
      title="Kalendar rezervacija"
      description="Kalendarski prikaz rezervacija po datumima i opremi biće dostupan uskoro."
    />
  );
}
