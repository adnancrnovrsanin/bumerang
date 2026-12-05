import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Card } from "@heroui/react";
import { BrandLogo } from "@/components/brand-logo";
import { LoginForm } from "@/components/login-form";
import { getViewer } from "@/lib/convexAuth";

// This route reads the session and redirects on it, so navigating here blocks
// on the server by design (see the Next.js guide "Authentication with Cache
// Components").
export const instant = false;

export const metadata: Metadata = {
  title: "Prijava — Bumerang administracija",
};

export default async function LoginPage() {
  const viewer = await getViewer();
  if (viewer?.role === "admin") {
    redirect("/");
  }

  return (
    <main className="flex flex-1 items-center justify-center px-5 py-12">
      <Card className="w-full max-w-[400px] gap-4 p-8">
        <Card.Header className="gap-2">
          <BrandLogo />
          <h1 className="text-sm text-muted">Administracija opreme</h1>
        </Card.Header>
        <Card.Content>
          {/* The key remounts the form when a sign-in lands back here with a
              non-admin session, so it starts with the wrong-app message. */}
          <LoginForm
            key={viewer === null ? "signed-out" : "wrong-app"}
            wrongApp={viewer !== null}
          />
        </Card.Content>
      </Card>
    </main>
  );
}
