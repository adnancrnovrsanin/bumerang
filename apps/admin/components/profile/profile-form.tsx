"use client";

import { useEffect, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "convex/react";
import {
  Alert,
  Button,
  Card,
  Description,
  FieldError,
  Fieldset,
  Form,
  Input,
  Label,
  Spinner,
  TextField,
  toast,
} from "@heroui/react";
import { api } from "@bumerang/backend/convex/_generated/api";
import {
  OFFLINE_ERROR_MESSAGE,
  extractAppError,
} from "@bumerang/backend/convex/lib/errors";
import {
  normalizeEmail,
  normalizePhone,
} from "@bumerang/backend/convex/lib/validation";
import { isOfflineError, useGuardedMutation } from "@/lib/connection-gate";
import { profileSchema, type ProfileValues } from "@/lib/validation/profile";

const EMPTY_VALUES: ProfileValues = {
  firstName: "",
  lastName: "",
  phone: "",
  email: "",
};

export function ProfileForm() {
  const viewer = useQuery(api.users.viewer, {});
  const updateProfile = useGuardedMutation(api.users.updateProfile);

  const [formError, setFormError] = useState<string | null>(null);
  // Bumped on every failed attempt, so focus moves to the message even when
  // the text is the same as last time.
  const [failedAttempts, setFailedAttempts] = useState(0);
  const alertRef = useRef<HTMLDivElement>(null);
  const hasInitializedRef = useRef(Boolean(viewer));
  const submittingRef = useRef(false);

  const form = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: viewer
      ? {
          firstName: viewer.firstName,
          lastName: viewer.lastName,
          phone: viewer.phone,
          email: viewer.email,
        }
      : EMPTY_VALUES,
    mode: "onTouched",
    shouldFocusError: true,
  });

  useEffect(() => {
    if (viewer && !hasInitializedRef.current) {
      hasInitializedRef.current = true;
      form.reset({
        firstName: viewer.firstName,
        lastName: viewer.lastName,
        phone: viewer.phone,
        email: viewer.email,
      });
    }
  }, [viewer, form]);

  useEffect(() => {
    if (failedAttempts > 0) {
      alertRef.current?.focus();
    }
  }, [failedAttempts]);

  const isDirty = form.formState.isDirty;

  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (isDirty) {
        event.preventDefault();
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  function showFormAlert(message: string) {
    setFormError(message);
    setFailedAttempts((count) => count + 1);
  }

  async function onSubmit(values: ProfileValues) {
    if (submittingRef.current) {
      return;
    }
    submittingRef.current = true;
    setFormError(null);

    const savedValues: ProfileValues = {
      firstName: values.firstName.trim(),
      lastName: values.lastName.trim(),
      phone: normalizePhone(values.phone),
      email: normalizeEmail(values.email),
    };

    try {
      const result = await updateProfile(savedValues);
      if (result.status === "error") {
        result.errors.forEach((err, index) => {
          form.setError(
            err.field,
            { type: "server", message: err.message },
            { shouldFocus: index === 0 },
          );
        });
        return;
      }

      form.reset(savedValues);
      toast.success("Podaci profila su sačuvani.", { timeout: 5000 });
    } catch (error) {
      if (isOfflineError(error)) {
        showFormAlert(OFFLINE_ERROR_MESSAGE);
        return;
      }
      const appErr = extractAppError(error);
      if (appErr !== null) {
        showFormAlert(appErr.message);
        return;
      }
      showFormAlert("Čuvanje podataka nije uspelo. Pokušaj ponovo.");
    } finally {
      submittingRef.current = false;
    }
  }

  const isPending = form.formState.isSubmitting;

  return (
    <Card className="gap-5 p-6">
      <Card.Header className="gap-1">
        <Card.Title className="text-base font-semibold">Lični podaci</Card.Title>
        <Card.Description>
          Izmeni osnovne podatke svog administratorskog naloga.
        </Card.Description>
      </Card.Header>
      <Card.Content className="gap-5">
        {viewer === undefined ? (
          <div
            className="flex items-center gap-2 py-4 text-sm text-muted"
            aria-busy="true"
          >
            <Spinner size="sm" color="current" />
            <span>Učitavanje podataka…</span>
          </div>
        ) : viewer === null ? (
          <Alert status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>Podaci profila nisu dostupni.</Alert.Title>
            </Alert.Content>
          </Alert>
        ) : (
          <>
            <dl className="flex flex-col gap-1 border-b border-separator pb-4">
              <dt className="text-sm font-medium text-foreground">
                Korisničko ime
              </dt>
              <dd className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-mono text-sm text-foreground">
                  {viewer.username}
                </span>
                <span className="text-xs text-muted">Ne može se menjati.</span>
              </dd>
            </dl>

            <Form
              className="flex flex-col gap-4"
              validationBehavior="aria"
              onSubmit={(event) => {
                void form.handleSubmit(onSubmit)(event);
              }}
            >
              {formError !== null ? (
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
              ) : null}

              <Fieldset className="w-full">
                <Fieldset.Legend className="sr-only">
                  Lični podaci
                </Fieldset.Legend>
                <Fieldset.Group>
                  <Controller
                    name="firstName"
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <TextField
                        fullWidth
                        name={field.name}
                        value={field.value}
                        onChange={field.onChange}
                        onBlur={field.onBlur}
                        autoComplete="given-name"
                        isRequired
                        isInvalid={fieldState.invalid}
                        validationBehavior="aria"
                      >
                        <Label>Ime</Label>
                        <Input
                          ref={field.ref}
                          variant="secondary"
                          autoComplete="given-name"
                        />
                        <FieldError>{fieldState.error?.message}</FieldError>
                      </TextField>
                    )}
                  />

                  <Controller
                    name="lastName"
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <TextField
                        fullWidth
                        name={field.name}
                        value={field.value}
                        onChange={field.onChange}
                        onBlur={field.onBlur}
                        autoComplete="family-name"
                        isRequired
                        isInvalid={fieldState.invalid}
                        validationBehavior="aria"
                      >
                        <Label>Prezime</Label>
                        <Input
                          ref={field.ref}
                          variant="secondary"
                          autoComplete="family-name"
                        />
                        <FieldError>{fieldState.error?.message}</FieldError>
                      </TextField>
                    )}
                  />

                  <Controller
                    name="phone"
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <TextField
                        fullWidth
                        name={field.name}
                        type="tel"
                        value={field.value}
                        onChange={field.onChange}
                        onBlur={field.onBlur}
                        autoComplete="tel"
                        isRequired
                        isInvalid={fieldState.invalid}
                        validationBehavior="aria"
                      >
                        <Label>Telefon</Label>
                        <Input
                          ref={field.ref}
                          variant="secondary"
                          type="tel"
                          inputMode="tel"
                          autoComplete="tel"
                        />
                        <Description>
                          9 do 15 cifara, sa opcionim + na početku.
                        </Description>
                        <FieldError>{fieldState.error?.message}</FieldError>
                      </TextField>
                    )}
                  />

                  <Controller
                    name="email"
                    control={form.control}
                    render={({ field, fieldState }) => (
                      // inspect-ignore spellcheck-on-identifiers: spellCheck={false} is on the Input below; TextField and Input render one <input>.
                      <TextField
                        fullWidth
                        name={field.name}
                        type="email"
                        value={field.value}
                        onChange={field.onChange}
                        onBlur={field.onBlur}
                        autoComplete="email"
                        isRequired
                        isInvalid={fieldState.invalid}
                        validationBehavior="aria"
                      >
                        <Label>Email</Label>
                        <Input
                          ref={field.ref}
                          variant="secondary"
                          type="email"
                          autoComplete="email"
                          spellCheck={false}
                        />
                        <FieldError>{fieldState.error?.message}</FieldError>
                      </TextField>
                    )}
                  />
                </Fieldset.Group>

                <Fieldset.Actions>
                  <Button type="submit" isPending={isPending}>
                    {({ isPending }) => (
                      <>
                        {isPending ? <Spinner color="current" size="sm" /> : null}
                        Sačuvaj izmene
                      </>
                    )}
                  </Button>
                </Fieldset.Actions>
              </Fieldset>
            </Form>
          </>
        )}
      </Card.Content>
    </Card>
  );
}
