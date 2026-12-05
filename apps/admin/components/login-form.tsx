"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Alert,
  Button,
  FieldError,
  Form,
  Input,
  Label,
  Spinner,
  TextField,
} from "@heroui/react";
import { useAuthActions } from "@convex-dev/auth/react";
import {
  useSignInWithUsernamePassword,
  type SignInWithUsernamePasswordResult,
} from "@convex-dev/auth/methods/username-password/react";
import { api } from "@bumerang/backend/convex/_generated/api";
import { getSignedInRole } from "@/app/prijava/actions";
import { loginSchema, type LoginValues } from "@/lib/validation/auth";

const WRONG_APP_MESSAGE = "Ovaj nalog se koristi u mobilnoj aplikaciji.";

type SignInError = Extract<
  SignInWithUsernamePasswordResult,
  { status: "error" }
>["userError"];

function signInErrorMessage(userError: SignInError): string {
  switch (userError.error) {
    // The same message for an unknown account and a wrong password, so the
    // form never tells which one it was (spec: Prijava, alternative flows).
    case "USER_NOT_FOUND":
    case "INVALID_CREDENTIALS":
    case "PASSWORD_TOO_SHORT":
    case "PASSWORD_TOO_LONG":
    case "PASSWORD_HAS_SURROUNDING_WHITESPACE":
      return "Pogrešno korisničko ime ili lozinka.";
    case "RATE_LIMITED": {
      const minutes = Math.max(1, Math.ceil(userError.retryAfterMs / 60_000));
      return `Previše neuspešnih pokušaja. Pokušaj ponovo za ${minutes} min.`;
    }
    case "OTHER_ERROR":
      return "Nema veze sa serverom. Akcija nije izvršena.";
    default:
      userError satisfies never;
      return "Prijava nije uspela.";
  }
}

export function LoginForm({ wrongApp }: { wrongApp: boolean }) {
  const router = useRouter();
  const { signIn, pending } = useSignInWithUsernamePassword(api.auth);
  const { signOut } = useAuthActions();
  const [formError, setFormError] = useState<string | null>(
    wrongApp ? WRONG_APP_MESSAGE : null,
  );
  // Bumped on every failed attempt, so focus moves to the message even when
  // the text is the same as last time.
  const [failedAttempts, setFailedAttempts] = useState(0);
  const alertRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (failedAttempts > 0) {
      alertRef.current?.focus();
    }
  }, [failedAttempts]);

  // A signed-in account without the admin role can't use the web app
  // (spec, assumption 7): end its session here.
  useEffect(() => {
    if (wrongApp) {
      void signOut();
    }
  }, [wrongApp, signOut]);

  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { username: "", password: "" },
    mode: "onTouched",
  });

  const [isNavigating, startNavigation] = useTransition();

  function showError(message: string) {
    setFormError(message);
    form.resetField("password");
    setFailedAttempts((n) => n + 1);
  }

  async function onSubmit(values: LoginValues) {
    if (pending || isNavigating) {
      return;
    }
    setFormError(null);
    const result = await signIn(values);
    if (result.status !== "complete") {
      showError(signInErrorMessage(result.userError));
      return;
    }

    // Only admins use the web app (spec, assumption 7). The check runs on the
    // server, from the cookies the sign-in just set.
    let role: Awaited<ReturnType<typeof getSignedInRole>>;
    try {
      role = await getSignedInRole();
    } catch {
      role = null;
    }
    if (role !== "admin") {
      await signOut();
      showError(
        role === "user"
          ? WRONG_APP_MESSAGE
          : "Nema veze sa serverom. Akcija nije izvršena.",
      );
      return;
    }

    // Next keeps this page mounted (hidden) after navigating away, so clear
    // the credentials before leaving: they must not be there after sign-out.
    form.reset();
    startNavigation(() => {
      router.replace("/");
    });
  }

  const isPending = pending || form.formState.isSubmitting || isNavigating;

  return (
    <Form
      className="flex flex-col gap-4"
      validationBehavior="aria"
      onSubmit={form.handleSubmit(onSubmit)}
    >
      {formError !== null && (
        <div
          ref={alertRef}
          tabIndex={-1}
          role="alert"
          className="rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <Alert status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>{formError}</Alert.Title>
            </Alert.Content>
          </Alert>
        </div>
      )}

      <Controller
        name="username"
        control={form.control}
        render={({ field, fieldState }) => (
          // inspect-ignore spellcheck-on-identifiers: spellCheck={false} is on the Input below; TextField and Input render one <input> (checked in the DOM).
          <TextField
            name={field.name}
            value={field.value}
            onChange={field.onChange}
            onBlur={field.onBlur}
            isRequired
            autoComplete="username"
            isInvalid={fieldState.invalid}
            validationBehavior="aria"
          >
            <Label>Korisničko ime</Label>
            {/* inspect-ignore missing-autocomplete: TextField above sets autoComplete="username" on this same <input> (checked in the DOM). */}
            <Input ref={field.ref} autoCapitalize="none" spellCheck={false} />
            <FieldError>{fieldState.error?.message}</FieldError>
          </TextField>
        )}
      />

      <Controller
        name="password"
        control={form.control}
        render={({ field, fieldState }) => (
          <TextField
            name={field.name}
            value={field.value}
            onChange={field.onChange}
            onBlur={field.onBlur}
            isRequired
            type="password"
            autoComplete="current-password"
            isInvalid={fieldState.invalid}
            validationBehavior="aria"
          >
            <Label>Lozinka</Label>
            {/* inspect-ignore missing-autocomplete: TextField above sets autoComplete="current-password" on this same <input> (checked in the DOM). */}
            <Input ref={field.ref} />
            <FieldError>{fieldState.error?.message}</FieldError>
          </TextField>
        )}
      />

      <Button type="submit" fullWidth isPending={isPending}>
        {({ isPending }) => (
          <>
            {isPending ? <Spinner color="current" size="sm" /> : null}
            Prijavi se
          </>
        )}
      </Button>
    </Form>
  );
}
