import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, radius, space } from '@/theme/tokens';

export interface CardProps {
  children: ReactNode;
  /** Makes the whole card a button. */
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

/** White list card on the light background: radius 12, 1px hairline, no shadow (shadows are for floating controls). */
export function Card({ children, onPress, accessibilityLabel, style }: CardProps) {
  if (!onPress)
    return (
      <View accessible={accessibilityLabel != null} accessibilityLabel={accessibilityLabel} style={[styles.card, style]}>
        {children}
      </View>
    );
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [styles.card, pressed && styles.pressed, style]}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.line,
    padding: space.m,
  },
  pressed: { backgroundColor: colors.bg },
});
