import { api } from '@bumerang/backend/convex/_generated/api';
import { extractAppError, OFFLINE_ERROR_MESSAGE } from '@bumerang/backend/convex/lib/errors';
import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import { Alert, useToast } from 'heroui-native';
import { useState, type JSX } from 'react';
import { useForm } from 'react-hook-form';
import { View } from 'react-native';

import { FormTextField } from '@/components/form/form-text-field';
import { SubmitButton } from '@/components/form/submit-button';
import { changePasswordSchema, type ChangePasswordValues } from '@/features/profile/schemas';
import { isOfflineError, useGuardedMutation } from '@/lib/connection-gate';

/** M5 password change form rendered on the dedicated `/lozinka` screen. */
export function PasswordForm(): JSX.Element {
  const changePassword = useGuardedMutation(api.users.changePassword);
  const { toast } = useToast();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    setError,
    formState: { isSubmitting },
  } = useForm<ChangePasswordValues>({
    resolver: zodResolver(changePasswordSchema),
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
    },
  });

  const onSubmit = handleSubmit(async ({ currentPassword, newPassword }) => {
    setFormError(null);
    let result;
    try {
      result = await changePassword({ currentPassword, newPassword });
    } catch (error) {
      if (isOfflineError(error)) {
        setFormError(OFFLINE_ERROR_MESSAGE);
      } else {
        setFormError(
          extractAppError(error)?.message ?? 'Promena lozinke nije uspela. Pokušaj ponovo.',
        );
      }
      return;
    }

    if (result.status === 'error') {
      result.errors.forEach((err, index) => {
        setError(err.field, { message: err.message }, { shouldFocus: index === 0 });
      });
      return;
    }

    toast.show({
      variant: 'success',
      label: 'Lozinka je promenjena.',
      description: 'Nova lozinka važi od sledeće prijave.',
    });
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/profil');
    }
  });

  const submitForm = () => {
    if (!isSubmitting) {
      void onSubmit();
    }
  };

  return (
    <View className="gap-5">
      <Alert status="default">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Description>Nova lozinka važi od sledeće prijave.</Alert.Description>
        </Alert.Content>
      </Alert>

      <FormTextField
        control={control}
        name="currentPassword"
        label="Trenutna lozinka"
        isPassword
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="next"
      />
      <FormTextField
        control={control}
        name="newPassword"
        label="Nova lozinka"
        description="Najmanje 8 znakova."
        isPassword
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="next"
      />
      <FormTextField
        control={control}
        name="confirmPassword"
        label="Potvrda nove lozinke"
        isPassword
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={submitForm}
      />

      {formError !== null ? (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{formError}</Alert.Title>
          </Alert.Content>
        </Alert>
      ) : null}

      <SubmitButton label="Promeni lozinku" isPending={isSubmitting} onPress={submitForm} />
    </View>
  );
}
