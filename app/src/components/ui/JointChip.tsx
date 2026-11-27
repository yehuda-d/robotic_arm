import { StyleSheet, Text, View } from 'react-native';

import { colors, jointCard, radius, space, type } from '@/theme/tokens';

export interface JointChipProps {
  label: string;
  angle: number | null;
  /** The joint that is moving right now. */
  active?: boolean;
  kind?: 'angle' | 'gripper';
  /** Gripper state; when omitted the gripper value shows — rather than guessing. */
  gripperOpen?: boolean;
}

/** Text shown for a joint value: whole degrees, the gripper state (— when unknown), or released. */
export function jointValue(angle: number | null, kind: 'angle' | 'gripper', gripperOpen?: boolean): string {
  if (angle == null) return 'משוחרר';
  if (kind === 'gripper') return gripperOpen == null ? '—' : gripperOpen ? 'פתוחה' : 'סגורה';
  return `${Math.round(angle)}°`;
}

/** Joint card on the dark hero (4 across): small label above a monospace value. */
export function JointChip({ label, angle, active = false, kind = 'angle', gripperOpen }: JointChipProps) {
  const value = jointValue(angle, kind, gripperOpen);
  const numeric = angle != null && kind === 'angle';
  const spoken = numeric ? `${Math.round(angle)} מעלות` : value;
  return (
    <View accessible accessibilityLabel={`${label}: ${spoken}`} style={[styles.chip, active && styles.active]}>
      <Text style={styles.label} numberOfLines={1}>
        {label}
      </Text>
      <Text style={numeric ? styles.number : styles.word} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    paddingVertical: space.s,
    paddingHorizontal: space.xs,
    borderRadius: radius.card,
    borderWidth: 1,
    backgroundColor: jointCard.fill,
    borderColor: jointCard.border,
  },
  active: { backgroundColor: jointCard.activeFill, borderColor: jointCard.activeBorder },
  // White at 72%: the design-language minimum for muted text on the hero.
  label: { fontFamily: type.family.regular, fontSize: type.size.xs, color: colors.card, opacity: 0.72 },
  number: {
    fontFamily: type.mono,
    fontWeight: type.weight.label,
    fontSize: type.size.m,
    lineHeight: 24,
    color: colors.card,
    writingDirection: 'ltr',
    fontVariant: ['tabular-nums'],
  },
  word: { fontFamily: type.family.semibold, fontSize: type.size.s, lineHeight: 24, color: colors.card },
});
