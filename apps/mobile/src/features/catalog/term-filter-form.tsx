import {
  TERM_END_HOURS,
  TERM_START_HOURS,
  defaultTermFilter,
  formatHour,
  type TermFilterInput,
} from '@bumerang/backend/convex/lib/availability';
import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import {
  Button,
  CloseButton,
  Description,
  FieldError,
  Label,
  Select,
  Separator,
  Typography,
} from 'heroui-native';
import { Calendar, DatePicker } from 'heroui-native-pro';
import { Fragment, useMemo, type JSX } from 'react';
import { Controller, useForm, type Control, type FieldPath } from 'react-hook-form';
import { ScrollView, View } from 'react-native';

import { useCatalogFilter } from '@/features/catalog/filter-context';
import { createTermFilterSchema } from '@/features/catalog/term-filter-schema';
import { useBelgradeClock } from '@/lib/belgrade-clock';
import {
  dayStartMsToIso,
  formatSerbianCalendarDate,
  formatSerbianDayLabel,
  isoToDayStartMs,
} from '@/lib/belgrade-date';

function closeFilterSheet(): void {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace('/');
  }
}

type HourSelectFieldProps = {
  control: Control<TermFilterInput>;
  name: 'startHour' | 'endHour';
  label: string;
  dialogTitle: string;
  placeholder: string;
  hours: readonly number[];
  nativeIdPrefix: string;
  deps?: FieldPath<TermFilterInput>[];
};

function HourSelectField({
  control,
  name,
  label,
  dialogTitle,
  placeholder,
  hours,
  nativeIdPrefix,
  deps,
}: HourSelectFieldProps): JSX.Element {
  const labelId = `${nativeIdPrefix}-label`;
  const errorId = `${nativeIdPrefix}-error`;

  return (
    <Controller
      control={control}
      name={name}
      rules={deps ? { deps } : undefined}
      render={({ field, fieldState }) => (
        <View className="gap-1.5">
          <Label nativeID={labelId} isRequired isInvalid={fieldState.invalid}>
            {label}
          </Label>
          <Select
            presentation="dialog"
            value={{
              value: String(field.value),
              label: formatHour(field.value),
            }}
            onValueChange={(option) => {
              if (!option || Array.isArray(option) || !option.value) {
                return;
              }
              const parsed = Number(option.value);
              if (Number.isInteger(parsed)) {
                field.onChange(parsed);
                field.onBlur();
              }
            }}>
            <Select.Trigger
              ref={field.ref}
              onBlur={field.onBlur}
              className={
                fieldState.invalid
                  ? 'border-[1.5px] border-danger'
                  : 'border-[1.5px] border-transparent'
              }
              aria-labelledby={labelId}
              aria-describedby={fieldState.invalid ? errorId : undefined}>
              <Select.Value className="tabular-nums" placeholder={placeholder} />
              <Select.TriggerIndicator />
            </Select.Trigger>
            <Select.Portal>
              <Select.Overlay />
              <Select.Content presentation="dialog" isSwipeable={false}>
                <View className="mb-2 flex-row items-center justify-between gap-3">
                  <Select.ListLabel className="px-0 py-0">{dialogTitle}</Select.ListLabel>
                  <Select.Close aria-label="Zatvori" />
                </View>
                <ScrollView className="max-h-80" showsVerticalScrollIndicator>
                  {hours.map((hour, index) => {
                    const formatted = formatHour(hour);
                    return (
                      <Fragment key={hour}>
                        <Select.Item value={String(hour)} label={formatted}>
                          <Select.ItemLabel className="tabular-nums" />
                          <Select.ItemIndicator />
                        </Select.Item>
                        {index < hours.length - 1 ? <Separator /> : null}
                      </Fragment>
                    );
                  })}
                </ScrollView>
              </Select.Content>
            </Select.Portal>
          </Select>
          <FieldError nativeID={errorId} isInvalid={fieldState.invalid}>
            {fieldState.error?.message}
          </FieldError>
        </View>
      )}
    />
  );
}

/**
 * M6 "Slobodno u terminu" formSheet filter form for selecting Belgrade working day,
 * start hour (08:00–19:00), and end hour (09:00–20:00).
 */
export function TermFilterForm(): JSX.Element {
  const { term, setTerm } = useCatalogFilter();
  const { todayStartMs, currentHourStartMs } = useBelgradeClock();

  const resolver = useMemo(
    () => zodResolver(createTermFilterSchema(todayStartMs, currentHourStartMs)),
    [todayStartMs, currentHourStartMs],
  );

  const { control, handleSubmit } = useForm<TermFilterInput>({
    resolver,
    mode: 'onSubmit',
    reValidateMode: 'onChange',
    defaultValues: term ?? defaultTermFilter(todayStartMs, currentHourStartMs),
  });

  const handleConfirm = handleSubmit((values) => {
    setTerm(values);
    closeFilterSheet();
  });

  const handleClear = () => {
    setTerm(null);
    closeFilterSheet();
  };

  return (
    <View className="gap-5">
      <View className="flex-row items-center justify-between gap-3">
        <Typography type="h3" accessibilityRole="header">
          Slobodno u terminu
        </Typography>
        <CloseButton aria-label="Zatvori" onPress={closeFilterSheet} />
      </View>

      <Controller
        control={control}
        name="dayStartMs"
        rules={{ deps: ['startHour', 'endHour'] }}
        render={({ field, fieldState }) => (
          <DatePicker
            isRequired
            isInvalid={fieldState.invalid}
            locale="sr-Latn-RS"
            formatDate={formatSerbianCalendarDate}
            value={{
              value: dayStartMsToIso(field.value),
              label: formatSerbianDayLabel(field.value),
            }}
            onValueChange={(option) => {
              if (!option?.value) {
                return;
              }
              const parsed = isoToDayStartMs(option.value);
              if (parsed !== null) {
                field.onChange(parsed);
                field.onBlur();
              }
            }}>
            <Label nativeID="term-day-label">Dan</Label>
            <DatePicker.Select presentation="dialog">
              <DatePicker.Trigger
                ref={field.ref}
                onBlur={field.onBlur}
                aria-labelledby="term-day-label"
                aria-describedby={
                  fieldState.invalid ? 'term-day-desc term-day-error' : 'term-day-desc'
                }>
                <DatePicker.Value placeholder="Izaberi dan" />
                <DatePicker.TriggerIndicator />
              </DatePicker.Trigger>
              <DatePicker.Portal>
                <DatePicker.Overlay />
                <DatePicker.Content presentation="dialog">
                  <DatePicker.Calendar
                    firstDayOfWeek="mon"
                    locale="sr-Latn-RS"
                    accessibilityLabel="Izaberi dan">
                    <Calendar.Header>
                      <Calendar.Heading />
                      <Calendar.NavButton slot="previous" accessibilityLabel="Prethodni mesec" />
                      <Calendar.NavButton slot="next" accessibilityLabel="Sledeći mesec" />
                    </Calendar.Header>
                    <Calendar.Grid>
                      <Calendar.GridHeader>
                        <Calendar.HeaderCell />
                      </Calendar.GridHeader>
                      <Calendar.GridBody>
                        <Calendar.Cell />
                      </Calendar.GridBody>
                    </Calendar.Grid>
                  </DatePicker.Calendar>
                </DatePicker.Content>
              </DatePicker.Portal>
            </DatePicker.Select>
            <Description nativeID="term-day-desc">
              Radni dan, najviše 30 dana unapred.
            </Description>
            <FieldError nativeID="term-day-error">{fieldState.error?.message}</FieldError>
          </DatePicker>
        )}
      />

      <HourSelectField
        control={control}
        name="startHour"
        label="Početni sat"
        dialogTitle="Početni sat"
        placeholder="Izaberi početni sat"
        hours={TERM_START_HOURS}
        nativeIdPrefix="term-start-hour"
        deps={['endHour']}
      />

      <HourSelectField
        control={control}
        name="endHour"
        label="Krajnji sat"
        dialogTitle="Krajnji sat"
        placeholder="Izaberi krajnji sat"
        hours={TERM_END_HOURS}
        nativeIdPrefix="term-end-hour"
      />

      <View className="gap-2.5 pt-2">
        <Button size="lg" onPress={() => void handleConfirm()}>
          <Button.Label>Primeni filter</Button.Label>
        </Button>
        <Button variant="ghost" onPress={handleClear}>
          <Button.Label>Poništi filter</Button.Label>
        </Button>
      </View>
    </View>
  );
}
