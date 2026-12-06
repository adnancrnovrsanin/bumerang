import type { Metadata } from "next";
import { EquipmentForm } from "@/components/equipment/equipment-form";

// This route sits inside the authenticated admin layout, which reads the
// session on the server (see the Next.js guide "Authentication with Cache
// Components").
export const instant = false;

export const metadata: Metadata = {
  title: "Izmena opreme — Bumerang administracija",
};

export default async function EditEquipmentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  // inspect-ignore view-page-is-form: Dedicated Serbian edit route (/oprema/[id]/izmena); read-only details live at /oprema/[id].
  return <EquipmentForm mode="edit" equipmentId={id} />;
}
