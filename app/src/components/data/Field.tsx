import type { ReactNode } from 'react';
import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { colors, radius, space, type } from '@/theme/tokens';

/** A labelled form row. */
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

/** Text input on a white card with a hairline border (RTL, right-aligned). */
export function Input(props: TextInputProps) {
  return <TextInput placeholderTextColor={colors.muted} textAlign="right" {...props} style={[styles.input, props.style]} />;
}

const styles = StyleSheet.create({
  field: { gap: space.s },
  label: { fontFamily: type.family.semibold, fontSize: type.size.s, color: colors.text, textAlign: 'right' },
  input: {
    minHeight: 44,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.card,
    paddingHorizontal: space.m,
    fontFamily: type.family.regular,
    fontSize: type.size.m,
    color: colors.text,
  },
});
