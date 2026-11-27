import { useLocalSearchParams, useRouter } from 'expo-router';
import { X } from 'lucide-react-native';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { BinForm } from '@/components/data/BinForm';
import { Segmented } from '@/components/data/Segmented';
import { WasteForm } from '@/components/data/WasteForm';
import { colors, space, type } from '@/theme/tokens';

type Kind = 'waste' | 'bin';

/** Modal editor for waste types and bins. Params: `kind` ('waste' | 'bin'), `id` (omit to add). */
export default function Editor() {
  const params = useLocalSearchParams<{ kind?: string; id?: string }>();
  const router = useRouter();
  const [kind, setKind] = useState<Kind>(params.kind === 'bin' ? 'bin' : 'waste');
  const id = params.id ? Number(params.id) : undefined;
  const editing = id != null && Number.isFinite(id);
  const done = () => router.back();

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">
          {editing ? 'ערוך קיים' : 'הוסף חדש'}
        </Text>
        <Pressable onPress={done} accessibilityRole="button" accessibilityLabel="סגירה" hitSlop={space.s} style={styles.close}>
          <X size={24} color={colors.text} />
        </Pressable>
      </View>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Segmented
          options={[
            { value: 'waste', label: 'פסולת' },
            { value: 'bin', label: 'פח' },
          ]}
          value={kind}
          onChange={setKind}
          disabled={editing}
        />
        {kind === 'waste' ? (
          <WasteForm key="waste" id={editing ? id : undefined} onDone={done} />
        ) : (
          <BinForm key="bin" id={editing ? id : undefined} onDone={done} />
        )}
      </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: space.l },
  title: { fontFamily: type.family.bold, fontSize: type.size.l, color: colors.text },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  body: { padding: space.l, paddingTop: 0, gap: space.l },
});
