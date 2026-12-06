import { Skeleton } from "@heroui/react";
import { EquipmentFormSkeleton } from "@/components/equipment/equipment-form";

export default function EditEquipmentLoading() {
  return (
    <section className="flex flex-col gap-6" aria-busy="true">
      <header className="flex flex-col gap-2">
        <Skeleton className="h-5 w-48 rounded" />
        <Skeleton className="h-8 w-44 rounded" />
        <Skeleton className="h-4 w-56 rounded" />
      </header>
      <EquipmentFormSkeleton />
    </section>
  );
}
