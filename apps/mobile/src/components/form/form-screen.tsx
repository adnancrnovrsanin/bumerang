import { useHeaderHeight } from 'expo-router/react-navigation';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, ScrollView } from 'react-native';

/**
 * Scrolling page for a form that keeps the focused field above the keyboard.
 * Android apps are edge-to-edge, so the window no longer resizes for the
 * keyboard: both platforms need `padding`, offset by the screen's header.
 */
export function FormScreen({ children }: { children: ReactNode }) {
  const headerHeight = useHeaderHeight();
  return (
    <KeyboardAvoidingView
      className="flex-1 bg-background"
      behavior="padding"
      keyboardVerticalOffset={headerHeight}>
      <ScrollView
        contentContainerClassName="gap-5 p-5 pb-10"
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic">
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
