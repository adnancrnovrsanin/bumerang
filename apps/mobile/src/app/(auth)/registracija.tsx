import { api } from '@bumerang/backend/convex/_generated/api';
import { extractAppError, OFFLINE_ERROR_MESSAGE } from '@bumerang/backend/convex/lib/errors';
import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import { Alert } from 'heroui-native';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { FormScreen } from '@/components/form/form-screen';
import { FormTextField } from '@/components/form/form-text-field';
import { SubmitButton } from '@/components/form/submit-button';
import { registrationSchema, type RegistrationValues } from '@/features/auth/schemas';
import { isOfflineError, useGuardedMutation } from '@/lib/connection-gate';

/** Feature Registracija: a Korisnik account with a faculty email. */
export default function RegistrationScreen() {
  const register = useGuardedMutation(api.users.register);
  const [formError, setFormError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    setError,
    formState: { isSubmitting },
  } = useForm<RegistrationValues>({
    resolver: zodResolver(registrationSchema),
    mode: 'onSubmit',
    reValidateMode: 'onChange',
    defaultValues: {
      firstName: '',
      lastName: '',
      phone: '',
      email: '',
      username: '',
      password: '',
      passwordConfirmation: '',
    },
  });

  const onSubmit = handleSubmit(async ({ passwordConfirmation: _, ...values }) => {
    setFormError(null);
    let result;
    try {
      result = await register(values);
    } catch (error) {
      if (isOfflineError(error)) {
        setFormError(OFFLINE_ERROR_MESSAGE);
      } else {
        setFormError(
          extractAppError(error)?.message ??
            'Registracija trenutno nije moguća. Proveri internet vezu i pokušaj ponovo.',
        );
      }
      return;
    }
    if (result.status === 'error') {
      // The values stay in the form so the user can fix the named fields.
      result.errors.forEach((error, index) => {
        setError(error.field, { message: error.message }, { shouldFocus: index === 0 });
      });
      return;
    }
    // Back to the sign-in screen this one was opened from, not a second copy.
    router.dismissTo({
      pathname: '/prijava',
      params: { registered: '1', username: values.username.trim() },
    });
  });

  return (
    <FormScreen>
      <FormTextField
        control={control}
        name="firstName"
        label="Ime"
        autoComplete="given-name"
        textContentType="givenName"
        autoCapitalize="words"
      />
      <FormTextField
        control={control}
        name="lastName"
        label="Prezime"
        autoComplete="family-name"
        textContentType="familyName"
        autoCapitalize="words"
      />
      <FormTextField
        control={control}
        name="phone"
        label="Telefon"
        description="Za kontakt u vezi sa iznajmljenom opremom. Od 9 do 15 cifara, na primer +381641234567."
        autoComplete="tel"
        textContentType="telephoneNumber"
        keyboardType="phone-pad"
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
      />
      <FormTextField
        control={control}
        name="username"
        label="Korisničko ime"
        description="Od 3 do 20 znakova: slova, cifre i donja crta. Kasnije ne može da se promeni."
        autoComplete="username"
        textContentType="username"
        autoCapitalize="none"
        autoCorrect={false}
      />
      <FormTextField
        control={control}
        name="password"
        label="Lozinka"
        description="Najmanje 8 znakova."
        isPassword
        autoComplete="new-password"
        textContentType="newPassword"
      />
      <FormTextField
        control={control}
        name="passwordConfirmation"
        label="Potvrda lozinke"
        isPassword
        autoComplete="new-password"
        textContentType="newPassword"
      />

      {formError !== null ? (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{formError}</Alert.Title>
          </Alert.Content>
        </Alert>
      ) : null}

      <SubmitButton
        label="Registruj se"
        isPending={isSubmitting}
        onPress={() => {
          if (!isSubmitting) {
            void onSubmit();
          }
        }}
      />
    </FormScreen>
  );
}
