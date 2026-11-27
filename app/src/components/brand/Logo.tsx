import { StyleSheet, Text, View } from 'react-native';
import Svg, { G, Rect } from 'react-native-svg';

import { binColors, brand, colors, fonts, space, type } from '@/theme/tokens';

import { ArmColors, ArmGroup } from './ArmMark';
import { BinGroup } from './BinIcon';

export type LogoVariant = 'horizontal-dark' | 'stacked' | 'icon';

/** Mark palettes from logo-v2.html: on dark (lockup B, icon) and on light (lockup C). */
const ON_DARK: ArmColors = { color: brand.white, jointColor: colors.teal, boltColor: colors.navy };
const ON_LIGHT: ArmColors = { color: colors.navy, jointColor: colors.tealDark, boltColor: brand.white };

const BIN_X = [82, 108, 134];
const BINS = [binColors.blue, binColors.yellow, binColors.brown];

/** logo-v2.html `#mark`: arm + three bins on one floor line. Mockup space is 160x100; the
 * viewBox is widened to 164 so the third bin lid (to x 162) is not clipped. */
function MarkGroup(armColors: ArmColors) {
  return (
    <G>
      <ArmGroup {...armColors} />
      {BINS.map((color, i) => (
        <G key={color} transform={`translate(${BIN_X[i]},52) scale(.72)`}>
          <BinGroup color={color} />
        </G>
      ))}
    </G>
  );
}

const MARK_W = 154; // 94 * 164/100, keeps the widened viewBox aspect
const MARK_H = 94;

function Mark({ armColors }: { armColors: ArmColors }) {
  return (
    <Svg width={MARK_W} height={MARK_H} viewBox="0 0 164 100">
      <MarkGroup {...armColors} />
    </Svg>
  );
}

function Wordmark({ base, accent }: { base: string; accent: string }) {
  return (
    <Text style={[styles.word, { color: base }]} accessibilityRole="header">
      Sort<Text style={{ color: accent }}>Arm</Text>
    </Text>
  );
}

export interface LogoProps {
  variant: LogoVariant;
  /** Icon variant only: edge length in points. */
  size?: number;
}

/**
 * SortArm logo lockups from logo-v2.html:
 * - `horizontal-dark` (B): for the dark hero on Home; transparent background.
 * - `stacked` (C): mark above the wordmark, for light backgrounds.
 * - `icon` (C): navy rounded square with the mark, the app icon.
 */
export function Logo({ variant, size = 72 }: LogoProps) {
  if (variant === 'icon') {
    return (
      <Svg width={size} height={size} viewBox="0 0 100 100" accessibilityLabel="SortArm">
        <Rect width={100} height={100} rx={23} fill={colors.navy} />
        <G transform="translate(4,10) scale(.58)">
          <MarkGroup {...ON_DARK} />
        </G>
      </Svg>
    );
  }

  if (variant === 'stacked') {
    return (
      <View style={styles.stacked} accessible accessibilityLabel="SortArm">
        <Mark armColors={ON_LIGHT} />
        <Wordmark base={colors.navy} accent={colors.tealDark} />
      </View>
    );
  }

  return (
    <View style={styles.horizontal} accessible accessibilityLabel="SortArm, מיון פסולת רובוטי">
      <Mark armColors={ON_DARK} />
      <View>
        <Wordmark base={brand.white} accent={colors.teal} />
        <Text style={styles.tag}>מיון פסולת רובוטי</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // The lockup is a fixed graphic: it keeps its left-to-right order in the RTL app.
  horizontal: { direction: 'ltr', flexDirection: 'row', alignItems: 'center', gap: space.m },
  stacked: { alignItems: 'center', gap: space.xs },
  word: {
    fontFamily: fonts.extrabold,
    fontSize: type.size.xl,
    letterSpacing: -0.6,
    writingDirection: 'ltr',
    textAlign: 'left',
    includeFontPadding: false,
  },
  tag: {
    fontFamily: fonts.regular,
    fontSize: type.size.xs,
    color: brand.taglineOnDark,
    marginTop: space.xs,
    textAlign: 'left',
  },
});
