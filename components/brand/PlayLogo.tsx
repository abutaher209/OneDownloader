import React from 'react';
import { View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

/**
 * The owner's second logo: glowing pink/purple/gold thread play triangle on a dark purple tile.
 * Shown in Appearance and automatically while a song/video plays in the background
 * (mini-player and now-playing artwork); the chosen logo returns when playback stops.
 */
export function PlayLogo({ height = 48 }: { height?: number }) {
  return (
    <View>
      <Svg width={height} height={height} viewBox="0 0 108 108">
        <Rect x={0} y={0} width={108} height={108} rx={24} fill="#2A065A" />
        <Path d="M38 30L80 54L38 44z" fill="#FF2E9A" transform="translate(4.32 4.32) scale(0.92)" />
        <Path d="M38 40L72 54L38 52z" fill="#FF7AC3" transform="translate(4.32 4.32) scale(0.92)" />
        <Path d="M38 50L64 54L38 62z" fill="#8B3DFF" transform="translate(4.32 4.32) scale(0.92)" />
        <Path d="M38 58L70 56L38 72z" fill="#FFC24D" transform="translate(4.32 4.32) scale(0.92)" />
        <Path d="M38 66L80 54L38 78z" fill="#FF2E9A" transform="translate(4.32 4.32) scale(0.92)" />
      </Svg>
    </View>
  );
}
