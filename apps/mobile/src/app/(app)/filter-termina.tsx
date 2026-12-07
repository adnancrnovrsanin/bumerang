import type { JSX } from 'react';
import { ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TermFilterForm } from '@/features/catalog/term-filter-form';

/** M6 `formSheet` modal screen for choosing the Belgrade availability term filter. */
export default function TermFilterModalScreen(): JSX.Element {
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="gap-5 p-5 pb-10"
      contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
      keyboardShouldPersistTaps="handled"
      contentInsetAdjustmentBehavior="automatic">
      <TermFilterForm />
    </ScrollView>
  );
}
