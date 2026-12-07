import type { ErrorBoundaryProps } from 'expo-router';
import { Button, Typography } from 'heroui-native';
import { View } from 'react-native';

export default function EquipmentDetailScreen() {
  return (
    <View className="flex-1 items-center justify-center bg-background px-6">
      <Typography type="h3" accessibilityRole="header">
        Detalji opreme
      </Typography>
      <Typography type="body" color="muted" align="center" className="mt-2">
        Prikaz dostupnosti i detalja primerka uskoro stiže ovde.
      </Typography>
    </View>
  );
}

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <View className="flex-1 items-center justify-center gap-4 bg-background px-6">
      <Typography type="h3" accessibilityRole="header">
        Greška pri učitavanju
      </Typography>
      <Typography type="body" color="muted" align="center">
        {error.message || 'Došlo je do neočekivane greške pri učitavanju opreme.'}
      </Typography>
      <Button variant="outline" onPress={() => void retry()}>
        <Button.Label>Pokušaj ponovo</Button.Label>
      </Button>
    </View>
  );
}
