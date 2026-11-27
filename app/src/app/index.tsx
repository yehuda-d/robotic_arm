import { StyleSheet, View } from 'react-native';

import { Logo } from '@/components/brand/Logo';
import { colors } from '@/theme/tokens';

// Placeholder until the tab navigator lands: the stacked logo, centered.
export default function Index() {
  return (
    <View style={styles.screen}>
      <Logo variant="stacked" />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
});
