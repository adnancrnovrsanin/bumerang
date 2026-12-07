import type { DaySlot, DaySlotState } from '@bumerang/backend/convex/lib/availability';
import { EQUIPMENT_TYPE_LABELS, type EquipmentType } from '@bumerang/backend/convex/lib/equipmentMeta';
import { formatDinars } from '@bumerang/backend/convex/lib/pricing';
import { Image } from 'expo-image';
import { SymbolView, type AndroidSymbol, type SFSymbol } from 'expo-symbols';
import { Chip, Typography, useThemeColor } from 'heroui-native';
import { useState, type JSX } from 'react';
import { StyleSheet, View } from 'react-native';

export const EQUIPMENT_TYPE_SYMBOLS: Record<
  EquipmentType,
  { ios: SFSymbol; android: AndroidSymbol; web: AndroidSymbol }
> = {
  camera: { ios: 'camera', android: 'photo_camera', web: 'photo_camera' },
  microphone: { ios: 'mic', android: 'mic', web: 'mic' },
  laptop: { ios: 'laptopcomputer', android: 'laptop', web: 'laptop' },
  projector: { ios: 'videoprojector', android: 'videocam', web: 'videocam' },
  tripod: { ios: 'viewfinder', android: 'center_focus_strong', web: 'center_focus_strong' },
  other: { ios: 'cube', android: 'inventory_2', web: 'inventory_2' },
};

/** Neutral chip showing an equipment type icon and its Serbian label. */
export function EquipmentTypeChip({
  type,
  size = 'sm',
}: {
  type: EquipmentType;
  size?: 'sm' | 'md';
}): JSX.Element {
  const mutedColor = useThemeColor('muted');

  return (
    <Chip variant="soft" color="default" size={size} animation="disable-all">
      <SymbolView
        name={EQUIPMENT_TYPE_SYMBOLS[type]}
        size={size === 'sm' ? 12 : 14}
        tintColor={mutedColor}
      />
      <Chip.Label>{EQUIPMENT_TYPE_LABELS[type]}</Chip.Label>
    </Chip>
  );
}

/** Warning badge indicating an active rental or equipment item is overdue. */
export function OverdueChip(): JSX.Element {
  return (
    <Chip variant="soft" color="warning" size="sm" animation="disable-all">
      <Chip.Label>U prekoračenju</Chip.Label>
    </Chip>
  );
}

/** Formatted hourly price in whole Serbian dinars with `tabular-nums`. */
export function EquipmentHourlyPrice({
  pricePerHour,
  variant = 'compact',
}: {
  pricePerHour: number;
  variant?: 'compact' | 'detailed';
}): JSX.Element {
  return (
    <Typography
      type={variant === 'detailed' ? 'h3' : 'body-sm'}
      weight="semibold"
      className="tabular-nums"
      accessibilityLabel={`${formatDinars(pricePerHour)} po satu`}>
      {formatDinars(pricePerHour)}
      <Typography
        type={variant === 'detailed' ? 'body' : 'body-xs'}
        color="muted"
        weight="normal">
        /h
      </Typography>
    </Typography>
  );
}

/** Equipment photo using `expo-image` with a neutral symbol fallback when missing. */
export function EquipmentPhoto({
  photoUrl,
  type,
  aspectClassName,
  accessibilityLabel,
}: {
  photoUrl: string | null;
  type: EquipmentType;
  aspectClassName: string;
  accessibilityLabel: string;
}): JSX.Element {
  const mutedColor = useThemeColor('muted');
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = photoUrl !== null && failedUrl !== photoUrl;

  return (
    <View
      className={`items-center justify-center overflow-hidden rounded-xl bg-surface-secondary ${aspectClassName}`}
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}>
      {showImage ? (
        <Image
          source={{ uri: photoUrl }}
          contentFit="cover"
          transition={150}
          style={StyleSheet.absoluteFill}
          onError={() => setFailedUrl(photoUrl)}
        />
      ) : (
        <SymbolView name={EQUIPMENT_TYPE_SYMBOLS[type]} size={32} tintColor={mutedColor} />
      )}
    </View>
  );
}

const DAY_SLOT_CONFIG: Record<
  DaySlotState,
  {
    label: string;
    symbol: { ios: SFSymbol; android: AndroidSymbol; web: AndroidSymbol };
    containerClassName: string;
    labelClassName: string;
    stateClassName: string;
    iconColorToken: 'success' | 'muted';
  }
> = {
  free: {
    label: 'Slobodno',
    symbol: { ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' },
    containerClassName: 'border-success/30 bg-success-soft',
    labelClassName: 'text-foreground',
    stateClassName: 'text-success-soft-foreground',
    iconColorToken: 'success',
  },
  busy: {
    label: 'Zauzeto',
    symbol: { ios: 'lock.fill', android: 'lock', web: 'lock' },
    containerClassName: 'border-border bg-surface-secondary',
    labelClassName: 'text-muted',
    stateClassName: 'text-muted',
    iconColorToken: 'muted',
  },
  passed: {
    label: 'Prošao',
    symbol: { ios: 'clock', android: 'schedule', web: 'schedule' },
    containerClassName: 'border-border/50 bg-surface-tertiary opacity-60',
    labelClassName: 'text-muted',
    stateClassName: 'text-muted',
    iconColorToken: 'muted',
  },
};

/** Single hourly availability tile combining hour range, icon, and status text. */
export function DaySlotTile({
  slot,
  isHighlighted = false,
}: {
  slot: DaySlot;
  isHighlighted?: boolean;
}): JSX.Element {
  const [successColor, mutedColor, accentColor] = useThemeColor(['success', 'muted', 'accent']);
  const config = DAY_SLOT_CONFIG[slot.state];
  const highlightedFree = isHighlighted && slot.state === 'free';

  const containerClassName = highlightedFree
    ? 'border-accent bg-accent-soft'
    : config.containerClassName;
  const stateClassName = highlightedFree ? 'text-accent-soft-foreground' : config.stateClassName;
  const iconColor = highlightedFree
    ? accentColor
    : config.iconColorToken === 'success'
      ? successColor
      : mutedColor;

  return (
    <View
      accessible
      accessibilityLabel={`${slot.label}, ${config.label}${highlightedFree ? ', izabrani termin' : ''}`}
      className={`gap-1 rounded-xl border px-3 py-2.5 ${containerClassName}`}>
      <Typography
        type="body-sm"
        weight="semibold"
        className={`tabular-nums ${config.labelClassName}`}>
        {slot.label}
      </Typography>
      <View className="flex-row items-center gap-1">
        <SymbolView name={config.symbol} size={12} tintColor={iconColor} />
        <Typography
          type="body-xs"
          weight={slot.state === 'free' ? 'medium' : 'normal'}
          className={stateClassName}
          truncate>
          {config.label}
        </Typography>
      </View>
    </View>
  );
}
