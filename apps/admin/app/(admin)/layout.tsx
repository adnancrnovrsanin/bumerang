import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { BrandLogo } from "@/components/brand-logo";
import { SignOutButton } from "@/components/sign-out-button";
import { getViewer } from "@/lib/convexAuth";

// This route reads the session and redirects on it, so navigating here blocks
// on the server by design (see the Next.js guide "Authentication with Cache
// Components").
export const instant = false;

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const viewer = await getViewer();
  // The proxy already sent signed-out visitors to /prijava. Here the role is
  // checked too: only admins use the web app (spec, assumption 7).
  if (viewer === null || viewer.role !== "admin") {
    redirect("/prijava");
  }

  const displayName =
    [viewer.firstName, viewer.lastName].filter(Boolean).join(" ") ||
    viewer.username;

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex items-center justify-between gap-4 border-b border-separator px-6 py-3">
        <BrandLogo />
        <div className="flex items-center gap-3">
          <span className="text-sm text-muted">{displayName}</span>
          <SignOutButton />
        </div>
      </header>
      <main className="flex flex-1 flex-col px-6 py-8">{children}</main>
    </div>
  );
}
