import { Stack } from 'expo-router';

import { CatalogFilterProvider } from '@/features/catalog/filter-context';

export const unstable_settings = {
  anchor: '(tabs)',
};

export default function AppLayout() {
  return (
    <CatalogFilterProvider>
      <Stack
        screenOptions={{
          headerBackButtonDisplayMode: 'minimal',
        }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Nazad' }} />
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
        <Stack.Screen name="rezervacija/nova" options={{ title: 'Rezervacija' }} />
        <Stack.Screen
          name="rezervacija/potvrda/[id]"
          options={{
            title: 'Rezervacija potvrđena',
            headerBackVisible: false,
            gestureEnabled: false,
          }}
        />
        <Stack.Screen name="rezervacije/[id]" options={{ title: 'Detalj rezervacije' }} />
        <Stack.Screen name="rezervacije/[id]/zamena" options={{ title: 'Zamena primerka' }} />
        <Stack.Screen
          name="rezervacije/[id]/preuzimanje"
          options={{ presentation: 'fullScreenModal', headerShown: false }}
        />
        <Stack.Screen name="rezervacije/[id]/prijava" options={{ title: 'Prijava problema' }} />
        <Stack.Screen name="istorija/[id]" options={{ title: 'Detalj iznajmljivanja' }} />
        <Stack.Screen name="istorija/[id]/prijava" options={{ title: 'Prijava problema' }} />
        <Stack.Screen name="aktivno/[id]" options={{ title: 'Aktivno iznajmljivanje' }} />
        <Stack.Screen name="aktivno/[id]/vracanje" options={{ title: 'Vraćanje' }} />
        <Stack.Screen
          name="aktivno/[id]/produzenje"
          options={{
            presentation: 'formSheet',
            sheetAllowedDetents: [0.6, 1.0],
            sheetGrabberVisible: true,
            headerShown: false,
          }}
        />
        <Stack.Screen name="aktivno/[id]/prijava" options={{ title: 'Prijava problema' }} />
      </Stack>
    </CatalogFilterProvider>
  );
}
