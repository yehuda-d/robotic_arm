import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import type { useHoldToJog } from '@/lib/useHoldToJog';
import { colors, radius, type } from '@/theme/tokens';

export type Jog = ReturnType<typeof useHoldToJog>;
type Arrow = 'left' | 'right' | 'up' | 'down';

/** Soft elevation for floating white controls (design-language.md "Shadow"). */
export const FLOAT_SHADOW = '0 6px 18px rgba(16,36,70,0.10)';
const ACTIVE_HALO = '0 0 0 6px rgba(63,208,192,0.18)';
const HOME_SHADOW = '0 4px 10px rgba(18,58,107,0.35)';

const PAD = 186;
const WEDGE = 58;
const HOME = 60;
const INSET = 8;
const MID = (PAD - WEDGE) / 2;

// Physical chevrons (mockup paths): never mirrored in RTL.
const CHEVRON: Record<Arrow, string> = {
  up: 'M6 15l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  left: 'M15 6l-6 6 6 6',
  right: 'M9 6l6 6-6 6',
};
const LABEL: Record<Arrow, string> = { left: 'סובב שמאלה', right: 'סובב ימינה', up: 'הרם', down: 'הורד' };
const POSITION: Record<Arrow, object> = {
  up: { top: INSET, left: MID },
  down: { bottom: INSET, left: MID },
  left: { left: INSET, top: MID },
  right: { right: INSET, top: MID },
};

export interface DPadProps {
  /** One hold-to-jog per arrow: ◂ base −1, ▸ base +1, ▴ left +1, ▾ left −1. */
  jogs: Record<Arrow, Jog>;
  /** Arrows can move the arm (online, not released, control not elsewhere). */
  enabled: boolean;
  /** Centre button: "בית" when ready, "הפעל" when released. Emits arm:home. */
  centreLabel: 'בית' | 'הפעל';
  centreEnabled: boolean;
  onCentre: () => void;
}

/**
 * The 186pt round pad. Laid out left-to-right on purpose: arrows keep their physical meaning in RTL
 * (◂ is always the visual left and rotates the base left).
 */
export function DPad({ jogs, enabled, centreLabel, centreEnabled, onCentre }: DPadProps) {
  return (
    <View style={styles.pad}>
      {(Object.keys(CHEVRON) as Arrow[]).map((a) => {
        const jog = jogs[a];
        const on = enabled && jog.active;
        const stroke = !enabled ? colors.disabledContent : on ? colors.heroTo : colors.navy;
        return (
          <Pressable
            key={a}
            accessibilityRole="button"
            accessibilityLabel={LABEL[a]}
            accessibilityState={{ disabled: !enabled }}
            disabled={!enabled}
            onPressIn={jog.onPressIn}
            onPressOut={jog.onPressOut}
            style={[styles.wedge, POSITION[a], !enabled && styles.wedgeDisabled, on && styles.wedgeActive]}
          >
            <Svg width={22} height={22} viewBox="0 0 24 24">
              <Path
                d={CHEVRON[a]}
                stroke={stroke}
                strokeWidth={on ? 2.8 : 2.6}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
          </Pressable>
        );
      })}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={centreLabel}
        accessibilityState={{ disabled: !centreEnabled }}
        disabled={!centreEnabled}
        onPress={onCentre}
        style={({ pressed }) => [
          styles.home,
          !centreEnabled && styles.homeDisabled,
          pressed && centreEnabled && styles.pressed,
        ]}
      >
        <CentreIcon label={centreLabel} color={centreEnabled ? colors.card : colors.disabledContent} />
        <Text style={[styles.homeText, { color: centreEnabled ? colors.card : colors.disabledContent }]}>{centreLabel}</Text>
      </Pressable>
    </View>
  );
}

function CentreIcon({ label, color }: { label: 'בית' | 'הפעל'; color: string }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24">
      {label === 'בית' ? (
        <Path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" fill={color} />
      ) : (
        <Path d="M12 3v8M7 6.5a7 7 0 1 0 10 0" stroke={color} strokeWidth={2.4} fill="none" strokeLinecap="round" />
      )}
    </Svg>
  );
}

const styles = StyleSheet.create({
  pad: {
    width: PAD,
    height: PAD,
    borderRadius: PAD / 2,
    backgroundColor: colors.card,
    // Hairline as an inset shadow (as in the mockup) so the wedges sit on the 186pt grid exactly.
    boxShadow: `${FLOAT_SHADOW}, inset 0 0 0 1px ${colors.line}`,
    direction: 'ltr',
  },
  wedge: {
    position: 'absolute',
    width: WEDGE,
    height: WEDGE,
    borderRadius: radius.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wedgeDisabled: { backgroundColor: colors.disabledFill },
  wedgeActive: { backgroundColor: colors.teal, boxShadow: ACTIVE_HALO },
  home: {
    position: 'absolute',
    left: (PAD - HOME) / 2,
    top: (PAD - HOME) / 2,
    width: HOME,
    height: HOME,
    borderRadius: HOME / 2,
    backgroundColor: colors.navy,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: HOME_SHADOW,
  },
  homeDisabled: { backgroundColor: colors.disabledFill, boxShadow: 'none' },
  pressed: { transform: [{ scale: 0.95 }] },
  homeText: { fontFamily: type.family.semibold, fontSize: type.size.xs, lineHeight: 16 },
});
