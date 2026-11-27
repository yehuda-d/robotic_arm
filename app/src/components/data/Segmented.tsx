import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, space, type } from '@/theme/tokens';

export interface SegmentedProps<T extends string> {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  /** Greys the control out (selection stays visible). */
  disabled?: boolean;
}

/** Segmented control: track #e2e7ef, white selected pill, radius 12. */
export function Segmented<T extends string>({ options, value, onChange, disabled = false }: SegmentedProps<T>) {
  return (
    <View style={styles.track} accessibilityRole="tablist">
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            disabled={disabled}
            onPress={() => onChange(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected, disabled }}
            style={[styles.seg, selected && styles.selected]}
          >
            <Text style={[styles.label, { color: disabled ? colors.disabledContent : selected ? colors.navy : colors.muted }]}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', backgroundColor: colors.segmentedTrack, borderRadius: radius.card, padding: space.xs },
  seg: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.card - space.xs },
  selected: { backgroundColor: colors.card },
  label: { fontFamily: type.family.semibold, fontSize: type.size.s },
});
