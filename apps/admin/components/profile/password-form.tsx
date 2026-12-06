"use client";

import { useEffect, useRef, useState } from "react";
import { type Control, Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeSlash } from "@gravity-ui/icons";
import {
  Alert,
  Button,
  Card,
  Description,
  FieldError,
  Fieldset,
  Form,
  InputGroup,
  Label,
  Spinner,
  TextField,
  Tooltip,
  toast,
} from "@heroui/react";
import { api } from "@bumerang/backend/convex/_generated/api";
import {
  OFFLINE_ERROR_MESSAGE,
  extractAppError,
} from "@bumerang/backend/convex/lib/errors";
import { isOfflineError, useGuardedMutation } from "@/lib/connection-gate";
import {
  changePasswordSchema,
  type ChangePasswordValues,
} from "@/lib/validation/profile";

type PasswordFieldName = keyof ChangePasswordValues;

const INITIAL_VISIBILITY: Record<PasswordFieldName, boolean> = {
  currentPassword: false,
  newPassword: false,
  confirmPassword: false,
};

function PasswordField({
  control,
  name,
  label,
  autoComplete,
  description,
  isVisible,
  onToggleVisibility,
  toggleLabelShow,
  toggleLabelHide,
}: {
  control: Control<ChangePasswordValues>;
  name: PasswordFieldName;
  label: string;
  autoComplete: "current-password" | "new-password";
  description?: string;
  isVisible: boolean;
  onToggleVisibility: () => void;
  toggleLabelShow: string;
  toggleLabelHide: string;
}) {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => (
        <TextField
          fullWidth
          name={field.name}
          value={field.value}
          onChange={field.onChange}
          onBlur={field.onBlur}
          isRequired
          isInvalid={fieldState.invalid}
          validationBehavior="aria"
        >
          <Label>{label}</Label>
          <InputGroup fullWidth variant="secondary">
            <InputGroup.Input
              ref={field.ref}
              type={isVisible ? "text" : "password"}
              autoComplete={autoComplete}
            />
            <InputGroup.Suffix className="pe-1">
              <Tooltip delay={0}>
                <Button
                  type="button"
                  isIconOnly
                  size="sm"
                  variant="ghost"
                  aria-label={isVisible ? toggleLabelHide : toggleLabelShow}
                  aria-pressed={isVisible}
                  onPress={onToggleVisibility}
                >
                  {isVisible ? (
                    <EyeSlash className="size-4" aria-hidden="true" />
                  ) : (
                    <Eye className="size-4" aria-hidden="true" />
                  )}
                </Button>
                <Tooltip.Content>
                  <p>{isVisible ? "Sakrij lozinku" : "Prikaži lozinku"}</p>
                </Tooltip.Content>
              </Tooltip>
            </InputGroup.Suffix>
          </InputGroup>
          {description ? <Description>{description}</Description> : null}
          <FieldError>{fieldState.error?.message}</FieldError>
        </TextField>
      )}
    />
  );
}

export function PasswordForm() {
  const changePassword = useGuardedMutation(api.users.changePassword);

  const [visibility, setVisibility] = useState(INITIAL_VISIBILITY);
  const [formError, setFormError] = useState<string | null>(null);
  // Bumped on every failed attempt, so focus moves to the message even when
  // the text is the same as last time.
  const [failedAttempts, setFailedAttempts] = useState(0);
  const alertRef = useRef<HTMLDivElement>(null);
  const submittingRef = useRef(false);

  const form = useForm<ChangePasswordValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: {
      currentPassword: "",
      newPassword: "",
      confirmPassword: "",
    },
    mode: "onTouched",
    shouldFocusError: true,
  });

  useEffect(() => {
    if (failedAttempts > 0) {
      alertRef.current?.focus();
    }
  }, [failedAttempts]);

  function showFormAlert(message: string) {
    setFormError(message);
    setFailedAttempts((count) => count + 1);
  }

  function toggleFieldVisibility(field: PasswordFieldName) {
    setVisibility((prev) => ({ ...prev, [field]: !prev[field] }));
  }

  async function onSubmit(values: ChangePasswordValues) {
    if (submittingRef.current) {
      return;
    }
    submittingRef.current = true;
    setFormError(null);

    try {
      const result = await changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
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

      form.reset();
      setVisibility(INITIAL_VISIBILITY);
      toast.success(
        "Lozinka je promenjena. Nova lozinka važi od sledeće prijave.",
        { timeout: 5000 },
      );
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
      showFormAlert("Promena lozinke nije uspela. Pokušaj ponovo.");
    } finally {
      submittingRef.current = false;
    }
  }

  const isPending = form.formState.isSubmitting;

  return (
    <Card className="gap-5 p-6">
      <Card.Header className="gap-1">
        <Card.Title className="text-base font-semibold">
          Promena lozinke
        </Card.Title>
        <Card.Description>
          Nova lozinka važi od sledeće prijave.
        </Card.Description>
      </Card.Header>
      <Card.Content>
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
              Promena lozinke
            </Fieldset.Legend>
            <Fieldset.Group>
              <PasswordField
                control={form.control}
                name="currentPassword"
                label="Trenutna lozinka"
                autoComplete="current-password"
                isVisible={visibility.currentPassword}
                onToggleVisibility={() =>
                  toggleFieldVisibility("currentPassword")
                }
                toggleLabelShow="Prikaži trenutnu lozinku"
                toggleLabelHide="Sakrij trenutnu lozinku"
              />

              <PasswordField
                control={form.control}
                name="newPassword"
                label="Nova lozinka"
                autoComplete="new-password"
                description="Najmanje 8 znakova."
                isVisible={visibility.newPassword}
                onToggleVisibility={() => toggleFieldVisibility("newPassword")}
                toggleLabelShow="Prikaži novu lozinku"
                toggleLabelHide="Sakrij novu lozinku"
              />

              <PasswordField
                control={form.control}
                name="confirmPassword"
                label="Potvrdi novu lozinku"
                autoComplete="new-password"
                isVisible={visibility.confirmPassword}
                onToggleVisibility={() =>
                  toggleFieldVisibility("confirmPassword")
                }
                toggleLabelShow="Prikaži potvrdu nove lozinke"
                toggleLabelHide="Sakrij potvrdu nove lozinke"
              />
            </Fieldset.Group>

            <Fieldset.Actions>
              <Button type="submit" isPending={isPending}>
                {({ isPending }) => (
                  <>
                    {isPending ? <Spinner color="current" size="sm" /> : null}
                    Promeni lozinku
                  </>
                )}
              </Button>
            </Fieldset.Actions>
          </Fieldset>
        </Form>
      </Card.Content>
    </Card>
  );
}
