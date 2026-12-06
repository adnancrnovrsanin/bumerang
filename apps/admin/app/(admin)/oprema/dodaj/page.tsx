import type { Metadata } from "next";
import {
  EquipmentBreadcrumbs,
  EquipmentForm,
} from "@/components/equipment/equipment-form";

// This route sits inside the authenticated admin layout, which reads the
// session on the server (see the Next.js guide "Authentication with Cache
// Components").
export const instant = false;

export const metadata: Metadata = {
  title: "Dodaj opremu — Bumerang administracija",
};

export default function AddEquipmentPage() {
  return (
    <section className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <EquipmentBreadcrumbs
          items={[
            { label: "Pregled opreme", href: "/" },
            { label: "Dodaj opremu" },
          ]}
        />
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Dodaj opremu
          </h1>
          <p className="text-sm text-muted">
            Unesi podatke o opremi kako bi dobila QR kod i postala dostupna za
            iznajmljivanje.
          </p>
        </div>
      </header>
      <EquipmentForm mode="create" />
    </section>
  );
}
