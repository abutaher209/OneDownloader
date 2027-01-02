import React from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { haptic } from '../../constants/haptics';
import { useTheme } from '../../context/ThemeContext';

export interface MaglevMarkProps {
  /** Rendered height in dp; the logo is square, so width matches. */
  height?: number;
  /** Kept for call-site compatibility; the logo does not animate. */
  cruising?: boolean;
  /** Tapping gives a haptic tick. */
  tappable?: boolean;
  /** Kept for call-site compatibility. */
  arrive?: boolean;
}

/** Brand colours for the remaining decorative train artwork. */
export function useMarkInk() {
  const { colors, dark } = useTheme();
  return dark ? { body: '#E30613', lines: '#FFFFFF' } : { body: colors.text, lines: colors.textMuted };
}

const ONE = 'M30 44L48 34v42H37V50l-7 5z';
const ARROW = 'M59 34h4v28h5l-7 14-7-14h5z';

/** The owner's logo: white 1 + small down-arrow on its red tile, as uploaded. */
export function MaglevMark({ height = 96, tappable = false }: MaglevMarkProps) {
  const mark = (
    <Svg width={height} height={height} viewBox="0 0 108 108">
      <Rect x={0} y={0} width={108} height={108} rx={24} fill="#E30613" />
      <Path d={ONE} fill="#FFFFFF" transform="translate(4.32 4.32) scale(0.92)" />
      <Path d={ARROW} fill="#FFFFFF" transform="translate(4.32 4.32) scale(0.92)" />
    </Svg>
  );
  if (!tappable) return <View>{mark}</View>;
  return (
    <Pressable onPress={() => haptic('tap')} accessibilityRole="image" accessibilityLabel="One Downloader">
      {mark}
    </Pressable>
  );
}
