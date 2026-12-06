import type { Metadata } from "next";
import { PasswordForm } from "@/components/profile/password-form";
import { ProfileForm } from "@/components/profile/profile-form";

// This route sits inside the authenticated admin layout, which reads the
// session on the server (see the Next.js guide "Authentication with Cache
// Components").
export const instant = false;

export const metadata: Metadata = {
  title: "Profil — Bumerang administracija",
};

export default function ProfilePage() {
  return (
    <section className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Moj profil
        </h1>
        <p className="text-sm text-muted">
          Upravljaj podacima naloga i lozinkom za prijavu u administraciju.
        </p>
      </header>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <ProfileForm />
        <PasswordForm />
      </div>
    </section>
  );
}
