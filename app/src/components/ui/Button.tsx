import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, radius, space, type } from '@/theme/tokens';

export type ButtonVariant = 'primary' | 'secondary' | 'danger';

export interface ButtonProps {
  label: string;
  variant?: ButtonVariant;
  /** An icon node, or a function that receives the content color (so disabled icons turn grey too). */
  icon?: ReactNode | ((color: string) => ReactNode);
  disabled?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

const VARIANTS: Record<ButtonVariant, { fill: string; content: string; border?: string }> = {
  primary: { fill: colors.navy, content: colors.card },
  secondary: { fill: colors.card, content: colors.navy, border: colors.line },
  danger: { fill: colors.stop, content: colors.card },
};

/** Text button with an optional leading icon. At least 44pt tall; disabled is a grey fill, never opacity. */
export function Button({ label, variant = 'primary', icon, disabled = false, onPress, accessibilityLabel, style }: ButtonProps) {
  const v = VARIANTS[variant];
  const fill = disabled ? colors.disabledFill : v.fill;
  const content = disabled ? colors.disabledContent : v.content;
  const border = disabled ? colors.disabledFill : (v.border ?? v.fill);
  const iconNode = typeof icon === 'function' ? icon(content) : icon;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.base,
        { backgroundColor: fill, borderColor: border },
        pressed && !disabled && styles.pressed,
        style,
      ]}
    >
      {iconNode != null && <View>{iconNode}</View>}
      <Text style={[styles.label, { color: content }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.s,
    paddingHorizontal: space.l,
    paddingVertical: space.m,
    borderRadius: radius.card,
    borderWidth: 1,
  },
  pressed: { transform: [{ scale: 0.97 }] },
  label: { fontFamily: type.family.bold, fontSize: type.size.m },
});
