import { api } from '@bumerang/backend/convex/_generated/api';
import { extractAppError, OFFLINE_ERROR_MESSAGE } from '@bumerang/backend/convex/lib/errors';
import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, useToast } from 'heroui-native';
import { useState, type JSX } from 'react';
import { useForm } from 'react-hook-form';
import { View } from 'react-native';

import { FormTextField } from '@/components/form/form-text-field';
import { SubmitButton } from '@/components/form/submit-button';
import type { Viewer } from '@/features/auth/session';
import { profileSchema, type ProfileValues } from '@/features/profile/schemas';
import { isOfflineError, useGuardedMutation } from '@/lib/connection-gate';

/** M4 profile editing form for the signed-in Korisnik's mutable fields. */
export function ProfileForm({ viewer }: { viewer: Viewer }): JSX.Element {
  const updateProfile = useGuardedMutation(api.users.updateProfile);
  const { toast } = useToast();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    reset,
    setError,
    formState: { isSubmitting },
  } = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    mode: 'onTouched',
    reValidateMode: 'onChange',
    values: {
      firstName: viewer.firstName,
      lastName: viewer.lastName,
      phone: viewer.phone,
      email: viewer.email,
    },
    resetOptions: { keepDirtyValues: true },
  });

  const onSubmit = handleSubmit(async (submittedValues) => {
    setFormError(null);
    let result;
    try {
      result = await updateProfile(submittedValues);
    } catch (error) {
      if (isOfflineError(error)) {
        setFormError(OFFLINE_ERROR_MESSAGE);
      } else {
        setFormError(
          extractAppError(error)?.message ?? 'Čuvanje izmena nije uspelo. Pokušaj ponovo.',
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

    reset(submittedValues);
    toast.show({
      variant: 'success',
      label: 'Podaci profila su sačuvani.',
    });
  });

  const submitForm = () => {
    if (!isSubmitting) {
      void onSubmit();
    }
  };

  return (
    <View className="gap-5">
      <FormTextField
        control={control}
        name="firstName"
        label="Ime"
        autoComplete="given-name"
        textContentType="givenName"
        autoCapitalize="words"
        returnKeyType="next"
      />
      <FormTextField
        control={control}
        name="lastName"
        label="Prezime"
        autoComplete="family-name"
        textContentType="familyName"
        autoCapitalize="words"
        returnKeyType="next"
      />
      <FormTextField
        control={control}
        name="phone"
        label="Telefon"
        description="Za kontakt u vezi sa iznajmljenom opremom. Od 9 do 15 cifara, npr. +381641234567."
        autoComplete="tel"
        textContentType="telephoneNumber"
        keyboardType="phone-pad"
        returnKeyType="next"
      />
      <FormTextField
        control={control}
        name="email"
        label="Email"
        description="Fakultetski email, na domenu etf.bg.ac.rs ili student.etf.bg.ac.rs."
        autoComplete="email"
        textContentType="emailAddress"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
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

      <SubmitButton label="Sačuvaj izmene" isPending={isSubmitting} onPress={submitForm} />
    </View>
  );
}
