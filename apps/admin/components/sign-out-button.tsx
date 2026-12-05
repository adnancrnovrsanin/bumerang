"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Spinner } from "@heroui/react";
import { useAuthActions } from "@convex-dev/auth/react";

export function SignOutButton() {
  const router = useRouter();
  const { signOut } = useAuthActions();
  const [pending, setPending] = useState(false);

  async function handlePress() {
    if (pending) {
      return;
    }
    setPending(true);
    try {
      await signOut();
    } finally {
      // Next keeps this layout mounted (hidden) after navigating away, so the
      // button must not come back still pending after the next sign-in.
      setPending(false);
      router.replace("/prijava");
    }
  }

  return (
    <Button variant="secondary" size="sm" isPending={pending} onPress={handlePress}>
      {({ isPending }) => (
        <>
          {isPending ? <Spinner color="current" size="sm" /> : null}
          Odjavi se
        </>
      )}
    </Button>
  );
}
