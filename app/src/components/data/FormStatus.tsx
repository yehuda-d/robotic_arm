import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SearchX } from 'lucide-react-native';

import { EmptyState } from '@/components/ui/EmptyState';
import { colors, space } from '@/theme/tokens';

/** Loading spinner while an existing item's data is on its way. */
export function FormLoading() {
  return (
    <View style={styles.center}>
      <ActivityIndicator color={colors.navy} accessibilityLabel="טוען" />
    </View>
  );
}

/** Shown when the edited id does not exist (anymore). */
export function FormNotFound({ title }: { title: string }) {
  return <EmptyState icon={<SearchX size={40} color={colors.muted} />} title={title} body="ייתכן שהפריט נמחק. אפשר לסגור ולנסות שוב." />;
}

const styles = StyleSheet.create({ center: { paddingVertical: space.xxl, alignItems: 'center' } });
