import {
  Button,
  Description,
  FieldError,
  Input,
  InputGroup,
  Label,
  TextField,
  type InputProps,
} from 'heroui-native';
import { useId, useState } from 'react';
import {
  Controller,
  type Control,
  type FieldPath,
  type FieldValues,
} from 'react-hook-form';

type WebAriaInputProps = {
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
};

type FormTextFieldProps<T extends FieldValues> = Omit<
  InputProps,
  'value' | 'onChangeText' | 'onBlur' | 'secureTextEntry'
> & {
  control: Control<T>;
  name: FieldPath<T>;
  label: string;
  description?: string;
  /** A password: hidden, with a show and hide button. */
  isPassword?: boolean;
};

/**
 * A HeroUI Native text field bound to React Hook Form: label, input,
 * description and the field's error, with focus reaching the input on a
 * failed submit.
 */
export function FormTextField<T extends FieldValues>({
  control,
  name,
  label,
  description,
  isPassword = false,
  ...inputProps
}: FormTextFieldProps<T>) {
  const [isRevealed, setIsRevealed] = useState(false);
  const fieldId = useId();
  const labelId = `${fieldId}-label`;
  const descId = `${fieldId}-desc`;
  const errorId = `${fieldId}-error`;

  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => {
        const describedByIds: string[] = [];
        if (description) {
          describedByIds.push(descId);
        }
        if (fieldState.invalid) {
          describedByIds.push(errorId);
        }
        const ariaDescribedBy = describedByIds.length > 0 ? describedByIds.join(' ') : undefined;
        const hintText =
          [fieldState.error?.message, description].filter(Boolean).join(' ') || undefined;
        const webAriaProps: WebAriaInputProps = {
          'aria-describedby': ariaDescribedBy,
          'aria-invalid': fieldState.invalid,
        };

        return (
          <TextField isRequired isInvalid={fieldState.invalid}>
            <Label nativeID={labelId}>{label}</Label>
            {isPassword ? (
              <InputGroup>
                <InputGroup.Input
                  {...inputProps}
                  {...webAriaProps}
                  ref={field.ref}
                  value={field.value}
                  onChangeText={field.onChange}
                  onBlur={field.onBlur}
                  secureTextEntry={!isRevealed}
                  autoCapitalize="none"
                  autoCorrect={false}
                  aria-labelledby={labelId}
                  accessibilityHint={hintText ?? inputProps.accessibilityHint}
                />
                <InputGroup.Suffix>
                  <Button
                    size="sm"
                    variant="ghost"
                    onPress={() => setIsRevealed((revealed) => !revealed)}
                    accessibilityLabel={isRevealed ? `Sakrij: ${label}` : `Prikaži: ${label}`}>
                    <Button.Label>{isRevealed ? 'Sakrij' : 'Prikaži'}</Button.Label>
                  </Button>
                </InputGroup.Suffix>
              </InputGroup>
            ) : (
              <Input
                {...inputProps}
                {...webAriaProps}
                ref={field.ref}
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                aria-labelledby={labelId}
                accessibilityHint={hintText ?? inputProps.accessibilityHint}
              />
            )}
            {description ? <Description nativeID={descId}>{description}</Description> : null}
            <FieldError nativeID={errorId}>{fieldState.error?.message}</FieldError>
          </TextField>
        );
      }}
    />
  );
}
