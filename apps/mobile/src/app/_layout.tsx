import { api } from '@bumerang/backend/convex/_generated/api';
import { ConvexAuthProvider } from '@convex-dev/auth/react';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { HeroUINativeProvider, Spinner } from 'heroui-native';
import { useEffect } from 'react';
import { StyleSheet, useColorScheme, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import '@/global.css';

import { OfflineBanner } from '@/components/offline-banner';
import { useSession } from '@/features/auth/session';
import { tokenStorage } from '@/features/auth/token-storage';
import { convex } from '@/lib/convex';

SplashScreen.preventAutoHideAsync();

/**
 * Signed-in Korisnik accounts see the app; everyone else sees sign-in and
 * registration. When the session changes, the guards move the user to the
 * other group.
 */
function RootNavigator() {
  const session = useSession();
  const isSignedIn = session.status === 'signedIn';

  useEffect(() => {
    if (session.status !== 'loading') {
      void SplashScreen.hideAsync();
    }
  }, [session.status]);

  return (
    <View className="flex-1 bg-background">
      <OfflineBanner />
      <View className="relative flex-1">
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Protected guard={isSignedIn}>
            <Stack.Screen name="(app)" />
          </Stack.Protected>
          <Stack.Protected guard={!isSignedIn}>
            <Stack.Screen name="(auth)" />
          </Stack.Protected>
        </Stack>
        {session.status === 'loading' ? (
          <View
            style={StyleSheet.absoluteFill}
            className="items-center justify-center bg-background"
            accessibilityLabel="Učitavanje">
            <Spinner size="lg" />
          </View>
        ) : null}
      </View>
    </View>
  );
}

export default function RootLayout() {
  const colorScheme = useColorScheme();

  return (
    <ConvexAuthProvider
      client={convex}
      storage={tokenStorage}
      api={{
        refreshSession: api.auth.refreshSession,
        signOut: api.auth.signOut,
        isAuthenticated: api.auth.isAuthenticated,
      }}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <HeroUINativeProvider>
          <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
            <RootNavigator />
          </ThemeProvider>
        </HeroUINativeProvider>
      </GestureHandlerRootView>
    </ConvexAuthProvider>
  );
}
