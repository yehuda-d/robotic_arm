import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, space, type } from '@/theme/tokens';

const STOP_SHADOW = '0 4px 12px rgba(217,48,37,0.3)';

export interface StopButtonProps {
  /** Emits arm:stop. */
  onPress: () => void;
}

/** "עצירה": always visible, always enabled, red. Releases the motors (the arm returns to released). */
export function StopButton({ onPress }: StopButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="עצירה"
      accessibilityHint="משחרר את כל המנועים"
      accessibilityState={{ disabled: false }}
      onPress={onPress}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <View style={styles.square} />
      <Text style={styles.label}>עצירה</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    paddingHorizontal: space.l,
    borderRadius: radius.card,
    backgroundColor: colors.stop,
    boxShadow: STOP_SHADOW,
  },
  pressed: { transform: [{ scale: 0.96 }] },
  square: { width: 12, height: 12, borderRadius: 3, backgroundColor: colors.card },
  label: { fontFamily: type.family.extrabold, fontSize: type.size.m, color: colors.card },
});
