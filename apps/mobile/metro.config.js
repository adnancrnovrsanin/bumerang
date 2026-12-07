const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');
const { withUniwindConfig } = require('uniwind/metro');

const config = getDefaultConfig(__dirname);
const mobilePackageJson = path.join(__dirname, 'package.json');
const webPlatformShimPath = path.join(__dirname, 'src', 'lib', 'web-platform-shim.ts');
const webPlatformTargetSuffixes = [
  `${path.sep}react-native-web${path.sep}dist${path.sep}exports${path.sep}Platform${path.sep}index.js`,
  `${path.sep}react-native-web${path.sep}dist${path.sep}cjs${path.sep}exports${path.sep}Platform${path.sep}index.js`,
];
const originalResolveRequest = config.resolver?.resolveRequest;

config.resolver = {
  ...config.resolver,
  resolveRequest: (context, moduleName, platform) => {
    // heroui-native-pro hoists to the monorepo root where tailwind-variants v4
    // is installed for apps/admin, but heroui-native-pro uses v3's twMergeConfig API.
    const nextContext =
      moduleName === 'tailwind-variants' || moduleName.startsWith('tailwind-variants/')
        ? { ...context, originModulePath: mobilePackageJson }
        : context;
    const resolution = originalResolveRequest
      ? originalResolveRequest(nextContext, moduleName, platform)
      : nextContext.resolveRequest(nextContext, moduleName, platform);
    if (
      platform === 'web' &&
      context.originModulePath !== webPlatformShimPath &&
      resolution.type === 'sourceFile' &&
      webPlatformTargetSuffixes.some((suffix) => resolution.filePath.endsWith(suffix))
    ) {
      return { type: 'sourceFile', filePath: webPlatformShimPath };
    }
    return resolution;
  },
};

module.exports = withUniwindConfig(config, {
  cssEntryFile: './src/global.css',
  dtsFile: './src/uniwind-types.d.ts',
});
