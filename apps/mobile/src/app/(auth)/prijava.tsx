import { api } from '@bumerang/backend/convex/_generated/api';
import { OFFLINE_ERROR_MESSAGE } from '@bumerang/backend/convex/lib/errors';
import { useAuthActions } from '@convex-dev/auth/react';
import {
  useSignInWithUsernamePassword,
  type SignInWithUsernamePasswordResult,
} from '@convex-dev/auth/methods/username-password/react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useConvex } from 'convex/react';
import { Link, useLocalSearchParams } from 'expo-router';
import { Alert, Button, Typography } from 'heroui-native';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';

import { FormScreen } from '@/components/form/form-screen';
import { FormTextField } from '@/components/form/form-text-field';
import { SubmitButton } from '@/components/form/submit-button';
import { signInSchema, type SignInValues } from '@/features/auth/schemas';
import { useSession } from '@/features/auth/session';
import { isClientConnected } from '@/lib/connection-gate';

const WRONG_CREDENTIALS = 'Pogrešno korisničko ime ili lozinka.';
const ADMIN_ACCOUNT =
  'Ovaj nalog je administratorski i koristi se u veb aplikaciji, ne u mobilnoj.';

/**
 * The same message for an unknown username and a wrong password, so the
 * screen never reveals whether an account exists (feature Prijava).
 */
function signInErrorMessage(
  result: Exclude<SignInWithUsernamePasswordResult, { status: 'complete' }>,
): string {
  const { userError } = result;
  switch (userError.error) {
    case 'RATE_LIMITED': {
      const minutes = Math.max(1, Math.ceil(userError.retryAfterMs / 60_000));
      return `Previše neuspelih pokušaja. Pokušaj ponovo za ${minutes} min.`;
    }
    case 'OTHER_ERROR':
      return 'Prijava trenutno nije moguća. Proveri internet vezu i pokušaj ponovo.';
    default:
      return WRONG_CREDENTIALS;
  }
}

export default function SignInScreen() {
  const params = useLocalSearchParams<{ registered?: string; username?: string }>();
  // Registration returns to this screen with new params: a fresh form shows
  // them instead of what the earlier attempt left behind.
  return (
    <SignInForm
      key={`${params.registered ?? ''}:${params.username ?? ''}`}
      justRegistered={params.registered === '1'}
      initialUsername={params.username ?? ''}
    />
  );
}

function SignInForm({
  justRegistered,
  initialUsername,
}: {
  justRegistered: boolean;
  initialUsername: string;
}) {
  const convex = useConvex();
  const { signIn } = useSignInWithUsernamePassword(api.auth);
  const { signOut } = useAuthActions();
  const session = useSession();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm<SignInValues>({
    resolver: zodResolver(signInSchema),
    mode: 'onTouched',
    defaultValues: { username: initialUsername, password: '' },
  });

  // The role is checked only after the credentials were right (constraint 7).
  // The message outlives the session it is about.
  const isWrongRole = session.status === 'wrongRole';
  useEffect(() => {
    if (isWrongRole) {
      void signOut().finally(() => setFormError(ADMIN_ACCOUNT));
    }
  }, [isWrongRole, signOut]);
  const shownError = isWrongRole ? ADMIN_ACCOUNT : formError;

  const onSubmit = handleSubmit(async (values) => {
    if (!isClientConnected(convex)) {
      setFormError(OFFLINE_ERROR_MESSAGE);
      return;
    }
    setFormError(null);
    const result = await signIn(values);
    if (result.status !== 'complete') {
      setFormError(signInErrorMessage(result));
    }
    // On success the session guard opens the app.
  });

  return (
    <FormScreen>
      <Typography type="h2" accessibilityRole="header">
        Bumerang
      </Typography>
      <Typography type="body" className="text-muted">
        Iznajmljivanje opreme fakulteta. Prijavi se korisničkim imenom i lozinkom.
      </Typography>

      {justRegistered && shownError === null ? (
        <Alert status="success">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Nalog je kreiran.</Alert.Title>
            <Alert.Description>Prijavi se da nastaviš.</Alert.Description>
          </Alert.Content>
        </Alert>
      ) : null}

      <FormTextField
        control={control}
        name="username"
        label="Korisničko ime"
        autoComplete="username"
        textContentType="username"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="next"
      />
      <FormTextField
        control={control}
        name="password"
        label="Lozinka"
        isPassword
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={() => void onSubmit()}
      />

      {shownError !== null ? (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{shownError}</Alert.Title>
          </Alert.Content>
        </Alert>
      ) : null}

      <SubmitButton
        label="Prijavi se"
        isPending={isSubmitting}
        onPress={() => {
          if (!isSubmitting) {
            void onSubmit();
          }
        }}
      />

      <Link href="/registracija" asChild>
        <Button variant="ghost">
          <Button.Label>Nemaš nalog? Registruj se</Button.Label>
        </Button>
      </Link>
    </FormScreen>
  );
}
