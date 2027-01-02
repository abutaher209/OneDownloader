/**
 * Launcher icons the user can pick (Settings > Appearance > App icon). Pure data, no imports, so node tests
 * can load it. The same ids, in the same order, live in scripts/build-app-icons.py, plugins/withAppIcons.js,
 * AppIconManager.kt and assets/app-icons/previews.ts; scripts/test-app-icons.js fails when they drift.
 * The owner's red logo in many colours, his purple play logos, A-Z alphabet logos, number logos and
 * ordinal logos (1st, 2nd, 3rd ... 10th).
 */
export type AppIconGroup = '1d' | 'play' | 'letter' | 'number' | 'ordinal';

export interface AppIconInfo {
  id: string;
  name: string;
  group: AppIconGroup;
}

export const DEFAULT_APP_ICON = '1d-red';

export const APP_ICONS: readonly AppIconInfo[] = [
  { id: '1d-red', name: 'Red', group: '1d' },
  { id: '1d-yellow', name: 'Yellow', group: '1d' },
  { id: '1d-orange', name: 'Orange', group: '1d' },
  { id: '1d-green', name: 'Green', group: '1d' },
  { id: '1d-teal', name: 'Teal', group: '1d' },
  { id: '1d-cyan', name: 'Cyan', group: '1d' },
  { id: '1d-blue', name: 'Blue', group: '1d' },
  { id: '1d-purple', name: 'Purple', group: '1d' },
  { id: '1d-pink', name: 'Pink', group: '1d' },
  { id: '1d-black', name: 'Black', group: '1d' },
  { id: '1d-white', name: 'White', group: '1d' },
  { id: '1d-gray', name: 'Gray', group: '1d' },
  { id: 'play-purple', name: 'Play Purple', group: 'play' },
  { id: 'play-1-purple', name: '1 Play Purple', group: 'play' },
  { id: 'letter-a', name: 'A', group: 'letter' },
  { id: 'letter-b', name: 'B', group: 'letter' },
  { id: 'letter-c', name: 'C', group: 'letter' },
  { id: 'letter-d', name: 'D', group: 'letter' },
  { id: 'letter-e', name: 'E', group: 'letter' },
  { id: 'letter-f', name: 'F', group: 'letter' },
  { id: 'letter-g', name: 'G', group: 'letter' },
  { id: 'letter-h', name: 'H', group: 'letter' },
  { id: 'letter-i', name: 'I', group: 'letter' },
  { id: 'letter-j', name: 'J', group: 'letter' },
  { id: 'letter-k', name: 'K', group: 'letter' },
  { id: 'letter-l', name: 'L', group: 'letter' },
  { id: 'letter-m', name: 'M', group: 'letter' },
  { id: 'letter-n', name: 'N', group: 'letter' },
  { id: 'letter-o', name: 'O', group: 'letter' },
  { id: 'letter-p', name: 'P', group: 'letter' },
  { id: 'letter-q', name: 'Q', group: 'letter' },
  { id: 'letter-r', name: 'R', group: 'letter' },
  { id: 'letter-s', name: 'S', group: 'letter' },
  { id: 'letter-t', name: 'T', group: 'letter' },
  { id: 'letter-u', name: 'U', group: 'letter' },
  { id: 'letter-v', name: 'V', group: 'letter' },
  { id: 'letter-w', name: 'W', group: 'letter' },
  { id: 'letter-x', name: 'X', group: 'letter' },
  { id: 'letter-y', name: 'Y', group: 'letter' },
  { id: 'letter-z', name: 'Z', group: 'letter' },
  { id: 'number-0', name: '0', group: 'number' },
  { id: 'number-1', name: '1', group: 'number' },
  { id: 'number-2', name: '2', group: 'number' },
  { id: 'number-3', name: '3', group: 'number' },
  { id: 'number-4', name: '4', group: 'number' },
  { id: 'number-5', name: '5', group: 'number' },
  { id: 'number-6', name: '6', group: 'number' },
  { id: 'number-7', name: '7', group: 'number' },
  { id: 'number-8', name: '8', group: 'number' },
  { id: 'number-9', name: '9', group: 'number' },
  { id: 'ordinal-1st', name: '1st', group: 'ordinal' },
  { id: 'ordinal-2nd', name: '2nd', group: 'ordinal' },
  { id: 'ordinal-3rd', name: '3rd', group: 'ordinal' },
  { id: 'ordinal-4th', name: '4th', group: 'ordinal' },
  { id: 'ordinal-5th', name: '5th', group: 'ordinal' },
  { id: 'ordinal-6th', name: '6th', group: 'ordinal' },
  { id: 'ordinal-7th', name: '7th', group: 'ordinal' },
  { id: 'ordinal-8th', name: '8th', group: 'ordinal' },
  { id: 'ordinal-9th', name: '9th', group: 'ordinal' },
  { id: 'ordinal-10th', name: '10th', group: 'ordinal' },
];
