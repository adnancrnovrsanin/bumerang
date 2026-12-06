import type { Metadata } from "next";
import { ComingSoonPage } from "@/components/coming-soon-page";

export const instant = false;

export const metadata: Metadata = {
  title: "Iznajmljivanja — Bumerang administracija",
};

export default function IznajmljivanjaPage() {
  return (
    <ComingSoonPage
      title="Iznajmljivanja"
      description="Pregled aktivnih i završenih iznajmljivanja, kašnjenja i evidencija uplata po profakturi biće dostupni uskoro."
    />
  );
}
