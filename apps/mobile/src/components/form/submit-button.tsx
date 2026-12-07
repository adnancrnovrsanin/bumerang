import { Button, Spinner } from 'heroui-native';

/**
 * The form's submit button. While the request runs the label stays, a
 * spinner shows beside it, and the form's handler ignores repeat presses.
 */
export function SubmitButton({
  label,
  isPending,
  isDisabled = false,
  onPress,
}: {
  label: string;
  isPending: boolean;
  isDisabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Button
      size="lg"
      isDisabled={isDisabled}
      onPress={() => {
        if (!isDisabled) {
          onPress();
        }
      }}
      accessibilityState={{ busy: isPending, disabled: isDisabled }}>
      {isPending ? <Spinner size="sm" color="white" /> : null}
      <Button.Label>{label}</Button.Label>
    </Button>
  );
}
