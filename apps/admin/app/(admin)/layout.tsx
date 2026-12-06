import type { ReactNode } from "react";
import { AdminShell } from "@/components/admin-shell";
import { requireAdminViewer } from "@/lib/convexAuth";

// This route reads the session and redirects on it, so navigating here blocks
// on the server by design (see the Next.js guide "Authentication with Cache
// Components").
export const instant = false;

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const viewer = await requireAdminViewer();
  return <AdminShell initialViewer={viewer}>{children}</AdminShell>;
}
