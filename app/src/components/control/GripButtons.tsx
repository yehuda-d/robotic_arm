import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { colors, radius, space, type } from '@/theme/tokens';

export interface GripButtonsProps {
  disabled: boolean;
  /** Emits arm:grip with { open }. */
  onGrip: (open: boolean) => void;
}

/** Two equal buttons: open (teal tint) and close (navy). In RTL "פתח" sits on the right, as in the mockup. */
export function GripButtons({ disabled, onGrip }: GripButtonsProps) {
  return (
    <View style={styles.row}>
      <GripButton
        label="פתח תפסנית"
        icon="M12 3v6M12 9l-6 4v6M12 9l6 4v6"
        fill={colors.tealTint}
        border={colors.tealTintBorder}
        content={colors.tealText}
        disabled={disabled}
        onPress={() => onGrip(true)}
      />
      <GripButton
        label="סגור תפסנית"
        icon="M12 3v6M12 9l-3 4 2 6M12 9l3 4-2 6"
        fill={colors.navy}
        border={colors.navy}
        content={colors.card}
        disabled={disabled}
        onPress={() => onGrip(false)}
      />
    </View>
  );
}

interface GripButtonProps {
  label: string;
  icon: string;
  fill: string;
  border: string;
  content: string;
  disabled: boolean;
  onPress: () => void;
}

function GripButton({ label, icon, fill, border, content, disabled, onPress }: GripButtonProps) {
  const c = disabled ? colors.disabledContent : content;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: disabled ? colors.disabledFill : fill, borderColor: disabled ? colors.disabledFill : border },
        pressed && !disabled && styles.pressed,
      ]}
    >
      <Svg width={22} height={22} viewBox="0 0 24 24">
        <Path d={icon} stroke={c} strokeWidth={2.2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
      <Text style={[styles.label, { color: c }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.m },
  button: {
    flex: 1,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.s,
    paddingHorizontal: space.m,
    borderRadius: radius.control,
    borderWidth: 1,
  },
  pressed: { transform: [{ scale: 0.97 }] },
  label: { fontFamily: type.family.bold, fontSize: type.size.s },
});
