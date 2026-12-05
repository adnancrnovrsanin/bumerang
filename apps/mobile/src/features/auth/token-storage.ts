import type { TokenStorage } from '@convex-dev/auth/react';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * Where Convex Auth keeps the session tokens. On a phone that is SecureStore,
 * so the user stays signed in after closing the app; the in-memory default
 * would sign them out every time. On web, undefined keeps the default
 * (localStorage).
 */
export const tokenStorage: TokenStorage | undefined =
  Platform.OS === 'web'
    ? undefined
    : {
        getItem: SecureStore.getItemAsync,
        setItem: SecureStore.setItemAsync,
        removeItem: SecureStore.deleteItemAsync,
      };
