import { Stack } from 'expo-router';

import { CatalogFilterProvider } from '@/features/catalog/filter-context';

export const unstable_settings = {
  anchor: '(tabs)',
};

export default function AppLayout() {
  return (
    <CatalogFilterProvider>
      <Stack>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="oprema/[id]" options={{ title: 'Detalji opreme' }} />
        <Stack.Screen
          name="filter-termina"
          options={{
            presentation: 'formSheet',
            sheetAllowedDetents: [0.75, 1.0],
            sheetGrabberVisible: true,
            headerShown: false,
          }}
        />
        <Stack.Screen name="lozinka" options={{ title: 'Promena lozinke' }} />
      </Stack>
    </CatalogFilterProvider>
  );
}
