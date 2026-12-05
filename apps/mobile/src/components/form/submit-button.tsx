import { Button, Spinner } from 'heroui-native';

/**
 * The form's submit button. While the request runs the label stays, a
 * spinner shows beside it, and the form's handler ignores repeat presses.
 */
export function SubmitButton({
  label,
  isPending,
  onPress,
}: {
  label: string;
  isPending: boolean;
  onPress: () => void;
}) {
  return (
    <Button
      size="lg"
      onPress={onPress}
      accessibilityState={{ busy: isPending }}>
      {isPending ? <Spinner size="sm" color="white" /> : null}
      <Button.Label>{label}</Button.Label>
    </Button>
  );
}
