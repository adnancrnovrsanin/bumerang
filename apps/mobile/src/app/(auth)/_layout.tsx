import { Stack } from 'expo-router';

export const unstable_settings = {
  anchor: 'prijava',
};

export default function AuthLayout() {
  return (
    <Stack
      screenOptions={{
        headerBackButtonDisplayMode: 'minimal',
      }}>
      <Stack.Screen name="prijava" options={{ title: 'Prijava' }} />
      <Stack.Screen name="registracija" options={{ title: 'Registracija' }} />
    </Stack>
  );
}
