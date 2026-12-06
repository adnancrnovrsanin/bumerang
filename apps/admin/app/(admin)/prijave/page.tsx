import type { Metadata } from "next";
import { ComingSoonPage } from "@/components/coming-soon-page";

export const instant = false;

export const metadata: Metadata = {
  title: "Prijave problema — Bumerang administracija",
};

export default function PrijavePage() {
  return (
    <ComingSoonPage
      title="Prijave problema"
      description="Obrada pristiglih prijava problema i odluke o statusu opreme biće dostupni uskoro."
    />
  );
}
