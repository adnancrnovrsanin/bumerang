import type { ReactNode } from "react";
import { requireAdminViewer } from "@/lib/convexAuth";

// This route reads the session and redirects on it, so navigating here blocks
// on the server by design (see the Next.js guide "Authentication with Cache
// Components").
export const instant = false;

export default async function PrintLayout({ children }: { children: ReactNode }) {
  await requireAdminViewer();
  return <div className="min-h-screen bg-background">{children}</div>;
}
