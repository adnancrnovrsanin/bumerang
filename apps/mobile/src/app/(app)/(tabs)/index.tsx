import { Typography } from 'heroui-native';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function CatalogTabScreen() {
  const insets = useSafeAreaInsets();

  return (
    <View className="flex-1 bg-background px-5" style={{ paddingTop: insets.top + 20 }}>
      <Typography type="h2" accessibilityRole="header">
        Katalog
      </Typography>
      <Typography type="body" color="muted" className="mt-2">
        Katalog opreme uskoro stiže ovde.
      </Typography>
    </View>
  );
}
