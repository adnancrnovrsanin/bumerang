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
import { useState } from 'react';
import {
  Controller,
  type Control,
  type FieldPath,
  type FieldValues,
} from 'react-hook-form';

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

  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <TextField isRequired isInvalid={fieldState.invalid}>
          <Label>{label}</Label>
          {isPassword ? (
            <InputGroup>
              <InputGroup.Input
                {...inputProps}
                ref={field.ref}
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                secureTextEntry={!isRevealed}
                autoCapitalize="none"
                autoCorrect={false}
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
              ref={field.ref}
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
            />
          )}
          {description ? <Description>{description}</Description> : null}
          <FieldError>{fieldState.error?.message}</FieldError>
        </TextField>
      )}
    />
  );
}
