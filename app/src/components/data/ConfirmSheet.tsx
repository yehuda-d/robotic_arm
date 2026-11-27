import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { colors, radius, space, type } from '@/theme/tokens';

export interface ConfirmSheetProps {
  visible: boolean;
  title: string;
  confirmLabel: string;
  cancelLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** In-app destructive confirmation as a bottom sheet (never the system Alert). */
export function ConfirmSheet({ visible, title, confirmLabel, cancelLabel = 'ביטול', busy = false, onConfirm, onCancel }: ConfirmSheetProps) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={busy ? undefined : onCancel}>
      <Pressable style={styles.scrim} onPress={busy ? undefined : onCancel} accessibilityLabel="סגירה" />
      <View style={styles.sheet}>
        <Text style={styles.title} accessibilityRole="header">
          {title}
        </Text>
        <View style={styles.actions}>
          <Button
            label={confirmLabel}
            variant="danger"
            disabled={busy}
            onPress={onConfirm}
            accessibilityLabel={`אישור ${confirmLabel}`}
            style={styles.flex}
          />
          <Button label={cancelLabel} variant="secondary" onPress={onCancel} style={styles.flex} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: colors.scrim },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: radius.control,
    borderTopRightRadius: radius.control,
    padding: space.l,
    paddingBottom: space.xl,
    gap: space.l,
  },
  title: { fontFamily: type.family.bold, fontSize: type.size.l, color: colors.text, textAlign: 'right' },
  actions: { flexDirection: 'row', gap: space.s },
  flex: { flex: 1 },
});
