import { useAuthActions } from '@convex-dev/auth/react';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Avatar, Button, ListGroup, Spinner, Typography, useThemeColor } from 'heroui-native';
import { useState, type JSX } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSession } from '@/features/auth/session';
import { useCatalogFilter } from '@/features/catalog/filter-context';
import { ProfileForm } from '@/features/profile/profile-form';

function getInitials(firstName: string, lastName: string): string {
  const first = [...firstName.trim()][0] ?? '';
  const last = [...lastName.trim()][0] ?? '';
  return `${first}${last}`.toLocaleUpperCase('sr-Latn');
}

/**
 * Signed-in Korisnik profile screen: identity header, profile edit form (M4),
 * security link to password change (M5), and filter-resetting sign-out (M3).
 */
export default function ProfileScreen(): JSX.Element | null {
  const session = useSession();
  const { signOut } = useAuthActions();
  const catalogFilter = useCatalogFilter();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const insets = useSafeAreaInsets();
  const [mutedColor, dangerSoftForeground] = useThemeColor(['muted', 'danger-soft-foreground']);

  if (session.status !== 'signedIn') {
    return null;
  }
  const { viewer } = session;
  const fullName = `${viewer.firstName} ${viewer.lastName}`.trim();
  const initials = getInitials(viewer.firstName, viewer.lastName);

  return (
    <KeyboardAvoidingView className="flex-1 bg-background" behavior="padding">
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-6 px-5"
        // The tabs have no header, so the page itself clears the status bar and bottom tab bar.
        contentContainerStyle={{
          paddingTop: insets.top + 20,
          paddingBottom: insets.bottom + 32,
        }}
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic">
        <View className="flex-row items-center gap-4">
          <Avatar size="lg" variant="soft" color="accent" alt={fullName || viewer.username}>
            <Avatar.Fallback>{initials || undefined}</Avatar.Fallback>
          </Avatar>
          <View className="flex-1 gap-0.5">
            <Typography type="h2" accessibilityRole="header">
              {viewer.firstName} {viewer.lastName}
            </Typography>
            <Typography type="body-sm" color="muted">
              {viewer.username} · korisničko ime se ne menja
            </Typography>
          </View>
        </View>

        <ProfileForm viewer={viewer} />

        <View className="gap-3">
          <Typography type="h4" accessibilityRole="header">
            Bezbednost
          </Typography>
          <ListGroup>
            <ListGroup.Item accessibilityRole="button" onPress={() => router.push('/lozinka')}>
              <ListGroup.ItemPrefix>
                <SymbolView
                  name={{ ios: 'lock', android: 'lock', web: 'lock' }}
                  size={20}
                  tintColor={mutedColor}
                />
              </ListGroup.ItemPrefix>
              <ListGroup.ItemContent>
                <ListGroup.ItemTitle>Promena lozinke</ListGroup.ItemTitle>
                <ListGroup.ItemDescription>
                  Izmeni lozinku za naredne prijave
                </ListGroup.ItemDescription>
              </ListGroup.ItemContent>
              <ListGroup.ItemSuffix />
            </ListGroup.Item>
          </ListGroup>
        </View>

        <Button
          variant="danger-soft"
          accessibilityState={{ busy: isSigningOut }}
          onPress={() => {
            if (isSigningOut) {
              return;
            }
            setIsSigningOut(true);
            catalogFilter.reset();
            // The session guard opens sign-in once the session is gone.
            void signOut().finally(() => setIsSigningOut(false));
          }}>
          {isSigningOut ? <Spinner size="sm" color={dangerSoftForeground} /> : null}
          <Button.Label>Odjavi se</Button.Label>
        </Button>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
