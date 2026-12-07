import { Typography } from 'heroui-native';
import { View } from 'react-native';

export default function ChangePasswordScreen() {
  return (
    <View className="flex-1 items-center justify-center bg-background px-6">
      <Typography type="h3" accessibilityRole="header">
        Promena lozinke
      </Typography>
      <Typography type="body" color="muted" align="center" className="mt-2">
        Forma za promenu lozinke uskoro stiže ovde.
      </Typography>
    </View>
  );
}
