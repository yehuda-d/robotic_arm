import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { colors, space, type } from '@/theme/tokens';

import { FLOAT_SHADOW, type Jog } from './DPad';

const WIDTH = 64;
const HEIGHT = 186;

export interface ReachRockerProps {
  /** "קדימה" → right +1. */
  forward: Jog;
  /** "אחורה" → right −1. */
  back: Jog;
  enabled: boolean;
}

/** The forward/back stadium (64x186) beside the pad: two hold-to-jog halves. */
export function ReachRocker({ forward, back, enabled }: ReachRockerProps) {
  return (
    <View style={[styles.rocker, !enabled && styles.rockerDisabled]}>
      <Half jog={forward} enabled={enabled} label="קדימה" a11y="הושט קדימה" icon="M7 17L17 7M9 7h8v8" iconFirst />
      <View style={styles.rule} />
      <Half jog={back} enabled={enabled} label="אחורה" a11y="משוך אחורה" icon="M17 7L7 17M15 17H7V9" />
    </View>
  );
}

interface HalfProps {
  jog: Jog;
  enabled: boolean;
  label: string;
  a11y: string;
  icon: string;
  iconFirst?: boolean;
}

function Half({ jog, enabled, label, a11y, icon, iconFirst = false }: HalfProps) {
  const on = enabled && jog.active;
  const color = !enabled ? colors.disabledContent : on ? colors.heroTo : colors.navy;
  const glyph = (
    <Svg width={20} height={20} viewBox="0 0 24 24">
      <Path d={icon} stroke={color} strokeWidth={2.4} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
  const text = <Text style={[styles.label, { color: !enabled ? colors.disabledContent : on ? colors.heroTo : colors.muted }]}>{label}</Text>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityState={{ disabled: !enabled }}
      disabled={!enabled}
      onPressIn={jog.onPressIn}
      onPressOut={jog.onPressOut}
      style={[styles.half, iconFirst ? styles.top : styles.bottom, on && styles.halfActive]}
    >
      {iconFirst ? glyph : text}
      {iconFirst ? text : glyph}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  rocker: {
    width: WIDTH,
    height: HEIGHT,
    borderRadius: WIDTH / 2,
    backgroundColor: colors.card,
    boxShadow: `${FLOAT_SHADOW}, inset 0 0 0 1px ${colors.line}`,
    alignItems: 'center',
    overflow: 'hidden',
  },
  rockerDisabled: { backgroundColor: colors.disabledFill, boxShadow: 'none' },
  half: { flex: 1, alignSelf: 'stretch', alignItems: 'center', gap: space.xs },
  top: { justifyContent: 'flex-start', paddingTop: space.l },
  bottom: { justifyContent: 'flex-end', paddingBottom: space.l },
  halfActive: { backgroundColor: colors.teal },
  rule: { width: 28, height: 1, backgroundColor: colors.line },
  label: { fontFamily: type.family.semibold, fontSize: type.size.xs },
});
