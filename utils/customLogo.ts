import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { kvGet, kvRemove, kvSet } from './prefs/kv';

/**
 * The user's own logo (Settings > Appearance > App icon > Custom logo).
 *
 * Android only lets a launcher icon come from resources compiled into the APK, so a picture the
 * user picks cannot become the launcher icon itself. The closest working route: the picture is
 * kept in the app's documents, shown in the picker, and pinned to the home screen as a shortcut
 * carrying the picture as its icon (AppIconManager.pinCustomShortcut), which opens the app.
 */
const KEY = 'customLogoUri';
const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = ['image/png', 'image/jpeg', 'image/webp'];

export function customLogoUri(): string | null {
  return kvGet(KEY);
}

/** Pick an image, validate it, copy it into the app's documents and remember it. Null = cancelled. */
export async function pickCustomLogo(): Promise<string | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: TYPES, copyToCacheDirectory: true, multiple: false });
  if (res.canceled || !res.assets?.[0]) return null;
  const asset = res.assets[0];
  if (asset.mimeType && !TYPES.includes(asset.mimeType)) throw new Error('Pick a PNG, JPG or WebP image.');
  if (asset.size != null && asset.size > MAX_BYTES) throw new Error('That image is over 5 MB. Pick a smaller one.');
  const ext = asset.mimeType === 'image/png' ? 'png' : asset.mimeType === 'image/webp' ? 'webp' : 'jpg';
  const dest = `${FileSystem.documentDirectory}custom-logo.${ext}`;
  await FileSystem.copyAsync({ from: asset.uri, to: dest });
  kvSet(KEY, dest);
  return dest;
}

export async function clearCustomLogo(): Promise<void> {
  const uri = customLogoUri();
  kvRemove(KEY);
  if (uri) await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
}

/** Plain filesystem path for the native shortcut call. */
export function customLogoPath(uri: string): string {
  return decodeURI(uri.replace(/^file:\/\//, ''));
}
