import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors, space, type } from '@/theme/tokens';

export interface EmptyStateProps {
  /** Illustration or icon in a muted color, e.g. a lucide icon or BinIcon. */
  icon: ReactNode;
  title: string;
  body: string;
  /** Optional call to action, usually a Button. */
  action?: ReactNode;
}

/** Designed empty, error or no-data state: icon, title, one line of guidance, optional action. */
export function EmptyState({ icon, title, body, action }: EmptyStateProps) {
  return (
    <View style={styles.wrap}>
      {icon != null && <View style={styles.icon}>{icon}</View>}
      <Text style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      <Text style={styles.body}>{body}</Text>
      {action != null && <View style={styles.action}>{action}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingHorizontal: space.xl, paddingVertical: space.xxl, gap: space.s },
  icon: { marginBottom: space.s },
  title: { fontFamily: type.family.bold, fontSize: type.size.m, color: colors.text, textAlign: 'center' },
  body: { fontFamily: type.family.regular, fontSize: type.size.s, lineHeight: 20, color: colors.muted, textAlign: 'center' },
  action: { marginTop: space.m, alignSelf: 'stretch' },
});
