import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Speed } from '@shared/protocol';

import { colors, radius, space, type } from '@/theme/tokens';

const OPTIONS: { value: Speed; label: string }[] = [
  { value: 'slow', label: 'איטי' },
  { value: 'normal', label: 'רגיל' },
  { value: 'fast', label: 'מהיר' },
];

const SELECTED_SHADOW = '0 1px 3px rgba(0,0,0,0.08)';

export interface SpeedSegmentProps {
  value: Speed;
  onChange: (s: Speed) => void;
  disabled?: boolean;
}

/** Jog speed: איטי / רגיל / מהיר (first option on the right in RTL, as in the mockup). */
export function SpeedSegment({ value, onChange, disabled = false }: SpeedSegmentProps) {
  return (
    <View style={styles.track} accessibilityRole="radiogroup" accessibilityLabel="מהירות">
      {OPTIONS.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityLabel={`מהירות ${o.label}`}
            accessibilityState={{ selected, disabled }}
            disabled={disabled}
            onPress={() => onChange(o.value)}
            style={[styles.option, selected && styles.selected, selected && disabled && styles.selectedDisabled]}
          >
            <Text
              style={[
                styles.label,
                selected && styles.selectedLabel,
                disabled && { color: colors.disabledContent },
              ]}
            >
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: colors.segmentedTrack,
    borderRadius: radius.card,
    padding: space.xs,
  },
  option: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.card - space.xs },
  selected: { backgroundColor: colors.card, boxShadow: SELECTED_SHADOW },
  selectedDisabled: { boxShadow: 'none' },
  label: { fontFamily: type.family.semibold, fontSize: type.size.xs, color: colors.muted },
  selectedLabel: { color: colors.navy },
});
