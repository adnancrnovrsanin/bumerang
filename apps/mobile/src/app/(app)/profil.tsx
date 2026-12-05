import { useAuthActions } from '@convex-dev/auth/react';
import { Button, Card, Typography } from 'heroui-native';
import { useState } from 'react';
import { ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSession } from '@/features/auth/session';

/**
 * Profile of the signed-in user. Editing the profile and changing the
 * password come later; for now it shows the account and signs out.
 */
export default function ProfileScreen() {
  const session = useSession();
  const { signOut } = useAuthActions();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const insets = useSafeAreaInsets();

  if (session.status !== 'signedIn') {
    return null;
  }
  const { viewer } = session;

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="gap-5 p-5"
      // The tabs have no header, so the page itself clears the status bar.
      contentContainerStyle={{ paddingTop: insets.top + 20 }}>
      <Typography type="h2" accessibilityRole="header">
        {viewer.firstName} {viewer.lastName}
      </Typography>
      <Card>
        <Card.Body className="gap-3">
          <ProfileRow label="Korisničko ime" value={viewer.username} />
          <ProfileRow label="Email" value={viewer.email} />
          <ProfileRow label="Telefon" value={viewer.phone} />
        </Card.Body>
      </Card>
      <Button
        variant="danger-soft"
        accessibilityState={{ busy: isSigningOut }}
        onPress={() => {
          if (isSigningOut) {
            return;
          }
          setIsSigningOut(true);
          // The session guard opens sign-in once the session is gone.
          void signOut().finally(() => setIsSigningOut(false));
        }}>
        <Button.Label>Odjavi se</Button.Label>
      </Button>
    </ScrollView>
  );
}

function ProfileRow({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <>
      <Typography type="body-sm" className="text-muted">
        {label}
      </Typography>
      <Typography type="body">{value ?? '—'}</Typography>
    </>
  );
}
