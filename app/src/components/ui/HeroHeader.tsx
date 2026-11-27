import { useId, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import { colors, space, type } from '@/theme/tokens';

export interface HeroHeaderProps {
  /** Screen title (string) or a node such as the Logo. Sits at the start of the row (visual right in RTL). */
  title: ReactNode;
  /** Optional node before the title, e.g. a back button. */
  leading?: ReactNode;
  /** Trailing slot at the end of the row (visual left in RTL), e.g. the ConnectionPill. */
  right?: ReactNode;
  children?: ReactNode;
}

/**
 * The navy hero block for Home and Manual control. Approximates
 * radial-gradient(120% 90% at 85% 0%, #1d5590 0%, #0f2a4c 55%, #0b1f3a 100%) with an SVG gradient
 * (SVG coordinates are physical, so the light corner stays top-right as in the mockup) and pads
 * below the status bar.
 */
export function HeroHeader({ title, leading, right, children }: HeroHeaderProps) {
  const insets = useSafeAreaInsets();
  // Unique per instance (two heroes may be mounted in a stack); SVG ids must not contain ':'.
  const gradientId = `hero${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <View style={[styles.hero, { paddingTop: insets.top + space.m }]}>
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <RadialGradient id={gradientId} cx="0.85" cy="0" rx="1.2" ry="0.9" fx="0.85" fy="0" gradientUnits="objectBoundingBox">
            <Stop offset="0" stopColor={colors.heroFrom} />
            <Stop offset="0.55" stopColor={colors.heroMid} />
            <Stop offset="1" stopColor={colors.heroTo} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${gradientId})`} />
      </Svg>
      <View style={styles.bar}>
        {leading}
        <View style={styles.title}>
          {typeof title === 'string' ? (
            <Text style={styles.titleText} numberOfLines={1} accessibilityRole="header">
              {title}
            </Text>
          ) : (
            title
          )}
        </View>
        {right}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    backgroundColor: colors.heroTo,
    paddingHorizontal: space.l,
    paddingBottom: space.l,
    overflow: 'hidden',
  },
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 44 },
  title: { flex: 1, minWidth: 0, alignItems: 'flex-start' },
  titleText: { fontFamily: type.family.bold, fontSize: type.size.l, color: colors.card },
});
