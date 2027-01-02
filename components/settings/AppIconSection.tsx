import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { maglevEngine } from 'maglev-engine';
import { useTheme } from '../../context/ThemeContext';
import { ThemeColors, spacing, touch, type } from '../../constants/theme';
import { APP_ICONS, DEFAULT_APP_ICON } from '../../constants/appIcons';
import { appIconCopy } from '../../constants/copy';
import { APP_ICON_PREVIEWS, APP_ICON_PREVIEW_VIEWBOX } from '../../assets/app-icons/previews';
import { Button, PressableScale } from '../ui';
import { clearCustomLogo, customLogoPath, customLogoUri, pickCustomLogo } from '../../utils/customLogo';
import { Caption } from './SettingsParts';

const PREVIEW = 56;
const RING = 2;
const GAP = 3;
const OUTER = PREVIEW + 2 * (RING + GAP);

/** One icon, drawn the way a round launcher crops it. Its colours are the icon's own. */
function IconPreview({ id }: { id: string }) {
  const layers = APP_ICON_PREVIEWS[id] ?? [];
  return (
    <Svg width={PREVIEW} height={PREVIEW} viewBox={APP_ICON_PREVIEW_VIEWBOX}>
      {layers.map(([fill, d, evenOdd, transform], i) => (
        <Path key={i} d={d} fill={fill} fillRule={evenOdd ? 'evenodd' : undefined} transform={transform} />
      ))}
    </Svg>
  );
}

/**
 * Settings > Appearance > App icon. A grid of the launcher icons; the chosen one has an accent ring.
 * Android only: it renders nothing elsewhere. The change reaches the launcher when the user leaves the app,
 * which the caption says.
 */
export function AppIconSection() {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const [current, setCurrent] = useState(DEFAULT_APP_ICON);
  const [custom, setCustom] = useState<string | null>(() => customLogoUri());
  const [customNote, setCustomNote] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<'all' | '1d' | 'play' | 'letter' | 'number' | 'ordinal'>('all');
  const shownIcons = APP_ICONS.filter((i) => (group === 'all' || i.group === group) && i.name.toLowerCase().includes(query.trim().toLowerCase()));

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let alive = true;
    maglevEngine.getAppIcon().then((id) => alive && setCurrent(id), () => {});
    return () => {
      alive = false;
    };
  }, []);

  const pick = useCallback(
    (id: string) => {
      if (id === current) return;
      const before = current;
      setCurrent(id);
      maglevEngine.setAppIcon(id).then(
        (res) => {
          if (res && res.ok === false) setCurrent(before);
        },
        () => setCurrent(before),
      );
    },
    [current],
  );

  const uploadCustom = useCallback(async () => {
    try {
      const uri = await pickCustomLogo();
      if (!uri) return;
      setCustom(uri);
      const res = await maglevEngine.pinCustomLogoShortcut(customLogoPath(uri));
      setCustomNote(res && res.ok === false ? appIconCopy.customHint : appIconCopy.customPinned);
    } catch (e) {
      setCustomNote(e instanceof Error ? e.message : appIconCopy.customHint);
    }
  }, []);

  const resetCustom = useCallback(async () => {
    await clearCustomLogo();
    setCustom(null);
    setCustomNote(null);
    pick(DEFAULT_APP_ICON);
  }, [pick]);

  if (Platform.OS !== 'android') return null;

  return (
    <View style={s.root}>
      <Text style={s.label}>{appIconCopy.label}</Text>
      <TextInput value={query} onChangeText={setQuery} placeholder="Search logo (A-Z, 1st, 2nd...)" placeholderTextColor={colors.textMuted} style={[s.search, { color: colors.text, borderColor: colors.outline }]} accessibilityLabel="Search logo" />
      <View style={s.chips}>
        {([['all', 'All'], ['1d', '1D'], ['play', 'Play'], ['letter', 'A-Z'], ['number', 'Numbers'], ['ordinal', '1st 2nd 3rd']] as const).map(([g, label]) => (
          <PressableScale key={g} onPress={() => setGroup(g)} accessibilityRole="button" accessibilityLabel={label} style={[s.chip, group === g && { backgroundColor: colors.accent }]}>
            <Text style={[s.chipText, group === g && { color: colors.onAccent }]}>{label}</Text>
          </PressableScale>
        ))}
      </View>
      <View style={s.grid} accessibilityRole="radiogroup" accessibilityLabel={appIconCopy.label}>
        {shownIcons.map(({ id, name }) => {
          const selected = id === current;
          return (
            <PressableScale
              key={id}
              onPress={() => pick(id)}
              accessibilityRole="radio"
              accessibilityLabel={appIconCopy.a11y(name, selected)}
              accessibilityState={{ selected, checked: selected }}
              containerStyle={s.cell}
              style={s.item}
            >
              <View style={[s.ring, selected && { borderColor: colors.accent }]}>
                <View style={s.circle}>
                  <IconPreview id={id} />
                </View>
              </View>
              <Text style={[s.name, selected && { color: colors.text }]} numberOfLines={2}>
                {name}
              </Text>
            </PressableScale>
          );
        })}
      </View>
      <Caption>{appIconCopy.hint}</Caption>
      <Text style={s.label}>{appIconCopy.customLabel}</Text>
      <View style={s.customRow}>
        {custom ? (
          <Image source={{ uri: custom }} style={s.customPreview} accessibilityLabel={appIconCopy.customLabel} />
        ) : null}
        <View style={s.customButtons}>
          <Button
            label={custom ? appIconCopy.customReplace : appIconCopy.customUpload}
            variant="secondary"
            onPress={() => void uploadCustom()}
          />
          {custom ? <Button label={appIconCopy.customReset} variant="secondary" onPress={() => void resetCustom()} /> : null}
        </View>
      </View>
      <Caption>{customNote ?? appIconCopy.customHint}</Caption>
    </View>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    root: { padding: spacing.lg, gap: spacing.sm },
    label: { ...type.bodyStrong, fontSize: type.size.base, color: c.text },
    grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.md },
    search: { borderWidth: 1, borderRadius: 12, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    chip: { borderRadius: 999, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, backgroundColor: c.surface },
    chipText: { ...type.body, fontSize: type.size.xs, color: c.text },
    cell: { width: '25%', minHeight: touch.min },
    item: { alignItems: 'center', gap: spacing.xs },
    ring: {
      width: OUTER,
      height: OUTER,
      borderRadius: OUTER / 2,
      borderWidth: RING,
      borderColor: 'transparent',
      alignItems: 'center',
      justifyContent: 'center',
    },
    // Image outline (10% white on dark, 10% black on light) so dark previews (Mono, All dark) don't melt into the card.
    circle: {
      width: PREVIEW,
      height: PREVIEW,
      borderRadius: PREVIEW / 2,
      overflow: 'hidden',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.outline,
    },
    name: { ...type.body, fontSize: type.size.xs, color: c.textMuted, textAlign: 'center' },
    customRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    customPreview: { width: PREVIEW, height: PREVIEW, borderRadius: PREVIEW / 2 },
    customButtons: { flex: 1, gap: spacing.sm },
  });
