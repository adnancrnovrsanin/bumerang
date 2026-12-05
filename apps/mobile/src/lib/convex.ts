import { ConvexReactClient } from 'convex/react';

const convexUrl = process.env.EXPO_PUBLIC_CONVEX_URL;

if (!convexUrl) {
  throw new Error(
    'EXPO_PUBLIC_CONVEX_URL is not set. Copy apps/mobile/.env.example to apps/mobile/.env.local, fill in the deployment URL, then restart Expo.'
  );
}

export const convex = new ConvexReactClient(convexUrl, {
  // Browser-only "unsaved changes" prompt; meaningless on native.
  unsavedChangesWarning: false,
});
