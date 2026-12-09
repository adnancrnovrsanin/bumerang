import { useCameraPermissions } from 'expo-camera';
import { useCallback, useEffect } from 'react';
import { AppState, Linking } from 'react-native';

export type CameraAccessStatus = 'loading' | 'granted' | 'denied';

export type CameraAccess = {
  status: CameraAccessStatus;
  canAskAgain: boolean;
  request: () => Promise<void>;
};

/**
 * Wraps `useCameraPermissions()` with loading/granted/denied status, foreground
 * refresh after returning from system settings, and an automatic `openSettings` fallback.
 */
export function useCameraAccess(): CameraAccess {
  const [permission, requestPermission, getPermission] = useCameraPermissions();

  const status: CameraAccessStatus =
    permission === null ? 'loading' : permission.granted ? 'granted' : 'denied';
  const canAskAgain = permission?.canAskAgain ?? true;

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void getPermission();
      }
    });

    return () => {
      subscription.remove();
    };
  }, [getPermission]);

  const request = useCallback(async () => {
    if (canAskAgain) {
      await requestPermission();
    } else {
      await Linking.openSettings();
    }
  }, [canAskAgain, requestPermission]);

  return {
    status,
    canAskAgain,
    request,
  };
}
