import { router } from 'expo-router';
import { Button, Typography } from 'heroui-native';
import { View } from 'react-native';

export default function TermFilterModalScreen() {
  return (
    <View className="flex-1 justify-between bg-background p-6">
      <View>
        <Typography type="h3" accessibilityRole="header">
          Slobodno u terminu
        </Typography>
        <Typography type="body" color="muted" className="mt-2">
          Izbor datuma i satnice uskoro stiže ovde.
        </Typography>
      </View>
      <Button variant="outline" onPress={() => router.back()}>
        <Button.Label>Zatvori</Button.Label>
      </Button>
    </View>
  );
}
