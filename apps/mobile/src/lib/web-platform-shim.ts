// @ts-expect-error -- internal react-native-web ESM entrypoint has no type declarations
import PlatformEsm from 'react-native-web/dist/exports/Platform/index.js';
// @ts-expect-error -- internal react-native-web CJS entrypoint for Node SSR
import PlatformCjs from 'react-native-web/dist/cjs/exports/Platform/index.js';

/**
 * Ensures `Platform.constants` exists on web (`react-native-web` omits it)
 * so libraries reading `Platform.constants.reactNativeVersion` at import time
 * (such as `heroui-native` ScrollShadow) work in Expo Web browser and SSR.
 */
for (const target of [PlatformEsm, PlatformCjs] as {
  constants?: Record<string, unknown>;
}[]) {
  if (target && target.constants === undefined) {
    target.constants = {};
  }
}

export default PlatformEsm;
