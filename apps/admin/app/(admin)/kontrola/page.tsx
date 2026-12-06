import type { Metadata } from "next";
import { ComingSoonPage } from "@/components/coming-soon-page";

export const instant = false;

export const metadata: Metadata = {
  title: "Kontrola opreme — Bumerang administracija",
};

export default function KontrolaPage() {
  return (
    <ComingSoonPage
      title="Kontrola opreme"
      description="Pregled opreme kojoj je dospela redovna kontrola i evidencija novih kontrola biće dostupni uskoro."
    />
  );
}
