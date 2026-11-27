import { StyleSheet, Text, View } from 'react-native';

import { colors, jointCard, radius, space, type } from '@/theme/tokens';

export type ConnectionState = 'connected' | 'connecting' | 'unreachable' | 'arm-offline' | 'no-server';

export interface ConnectionPillProps {
  state: ConnectionState;
  latencyMs?: number;
}

// Pill fill and border from design-language.md "Connection pill" (teal at 14% / 28%).
const TEAL_FILL = 'rgba(63,208,192,0.14)';
const TEAL_BORDER = 'rgba(63,208,192,0.28)';
const TEAL_HALO = 'rgba(63,208,192,0.25)';

export function connectionLabel(state: ConnectionState, latencyMs?: number): string {
  switch (state) {
    case 'connected':
      return latencyMs == null ? 'מחובר' : `מחובר · ${Math.round(latencyMs)}ms`;
    case 'connecting':
      return 'מתחבר…';
    case 'unreachable':
      return 'השרת לא זמין';
    case 'arm-offline':
      return 'הזרוע לא מחוברת';
    case 'no-server':
      return 'לא הוגדר שרת';
  }
}

/**
 * Connection status pill for the dark hero. The text always names the state; the dot shape backs it up
 * (filled teal = connected, teal ring = connecting, grey = not connected), so color is never the only signal.
 */
export function ConnectionPill({ state, latencyMs }: ConnectionPillProps) {
  const ok = state === 'connected';
  const label = connectionLabel(state, latencyMs);
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={`מצב חיבור: ${label}`}
      accessibilityLiveRegion="polite"
      style={[styles.pill, ok ? styles.okPill : styles.idlePill]}
    >
      <View
        style={[
          styles.dot,
          ok && styles.dotOk,
          state === 'connecting' && styles.dotRing,
          !ok && state !== 'connecting' && styles.dotOff,
        ]}
      />
      <Text style={[styles.text, { color: ok ? colors.tealOnDark : colors.card }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: space.s,
    paddingHorizontal: space.m,
    paddingVertical: space.xs,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  okPill: { backgroundColor: TEAL_FILL, borderColor: TEAL_BORDER },
  idlePill: { backgroundColor: jointCard.fill, borderColor: jointCard.border },
  dot: { width: 8, height: 8, borderRadius: radius.pill },
  dotOk: { backgroundColor: colors.teal, boxShadow: `0 0 0 3px ${TEAL_HALO}` },
  dotRing: { borderWidth: 2, borderColor: colors.teal },
  dotOff: { backgroundColor: colors.disabledContent },
  text: { fontFamily: type.family.semibold, fontSize: type.size.xs },
});
