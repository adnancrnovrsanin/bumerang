import {
  TabList,
  Tabs,
  TabSlot,
  TabTrigger,
  type TabListProps,
  type TabTriggerSlotProps,
} from 'expo-router/ui';
import { SymbolView, type AndroidSymbol, type SFSymbol } from 'expo-symbols';
import { Typography, useThemeColor } from 'heroui-native';
import type { JSX } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type WebTabSymbol = {
  defaultIos: SFSymbol;
  selectedIos?: SFSymbol;
  web: AndroidSymbol;
};

export default function AppTabs(): JSX.Element {
  return (
    <Tabs className="flex-1 bg-background">
      <View className="flex-1">
        <TabSlot style={{ flex: 1 }} />
      </View>
      <TabList asChild>
        <WebTabBar>
          <TabTrigger name="index" href="/" asChild>
            <WebTabButton
              label="Katalog"
              symbol={{
                defaultIos: 'square.grid.2x2',
                selectedIos: 'square.grid.2x2.fill',
                web: 'grid_view',
              }}
            />
          </TabTrigger>
          <TabTrigger name="rezervacije" href="/rezervacije" asChild>
            <WebTabButton
              label="Rezervacije"
              symbol={{ defaultIos: 'calendar', web: 'calendar_month' }}
            />
          </TabTrigger>
          <TabTrigger name="aktivno" href="/aktivno" asChild>
            <WebTabButton
              label="Aktivno"
              symbol={{ defaultIos: 'clock', selectedIos: 'clock.fill', web: 'schedule' }}
            />
          </TabTrigger>
          <TabTrigger name="obavestenja" href="/obavestenja" asChild>
            <WebTabButton
              label="Obaveštenja"
              symbol={{ defaultIos: 'bell', selectedIos: 'bell.fill', web: 'notifications' }}
            />
          </TabTrigger>
          <TabTrigger name="profil" href="/profil" asChild>
            <WebTabButton
              label="Profil"
              symbol={{ defaultIos: 'person', selectedIos: 'person.fill', web: 'person' }}
            />
          </TabTrigger>
        </WebTabBar>
      </TabList>
    </Tabs>
  );
}

function WebTabBar({ children, style, ...props }: TabListProps): JSX.Element {
  const insets = useSafeAreaInsets();

  return (
    <View
      {...props}
      style={[style, { paddingBottom: Math.max(insets.bottom, 8) }]}
      className="border-t border-border bg-surface px-2 pt-2">
      <View className="mx-auto w-full max-w-2xl flex-row items-center justify-around gap-1">
        {children}
      </View>
    </View>
  );
}

type WebTabButtonProps = TabTriggerSlotProps & {
  label: string;
  symbol: WebTabSymbol;
};

function WebTabButton({
  label,
  symbol,
  isFocused,
  ref: _ref,
  ...props
}: WebTabButtonProps): JSX.Element {
  const [accentColor, mutedColor] = useThemeColor(['accent', 'muted']);
  const focused = Boolean(isFocused);
  const iosSymbol = focused && symbol.selectedIos ? symbol.selectedIos : symbol.defaultIos;

  return (
    <Pressable
      {...props}
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={label}
      className={`flex-1 items-center justify-center gap-1 rounded-xl px-2 py-1.5 ${
        focused ? 'bg-surface-secondary' : 'bg-transparent'
      }`}>
      <SymbolView
        name={{ ios: iosSymbol, web: symbol.web }}
        size={20}
        tintColor={focused ? accentColor : mutedColor}
      />
      <Typography
        type="body-xs"
        weight={focused ? 'semibold' : 'normal'}
        color={focused ? 'default' : 'muted'}
        truncate>
        {label}
      </Typography>
    </Pressable>
  );
}
