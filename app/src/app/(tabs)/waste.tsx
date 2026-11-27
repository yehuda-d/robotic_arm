import { useRouter, useFocusEffect } from 'expo-router';
import { ChevronLeft, Plus, Search, Trash2 } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Bin, WasteType } from '@shared/protocol';

import { BinIcon } from '@/components/brand/BinIcon';
import { messageOf } from '@/components/data/WasteForm';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { absoluteUrl, api } from '@/lib/api';
import { useConnection } from '@/lib/connection';
import { binColors, colors, radius, space, type } from '@/theme/tokens';

const DEBOUNCE_MS = 250;

export default function WasteScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const bins = useConnection((s) => s.bins);
  const [q, setQ] = useState('');
  const [items, setItems] = useState<WasteType[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);
  const qRef = useRef(q);
  const first = useRef(true);

  const load = useCallback((query: string) => {
    const n = ++latest.current;
    api
      .wasteTypes(query.trim() || undefined)
      .then((list) => {
        if (n !== latest.current) return;
        setItems(list);
        setError(null);
      })
      .catch((e) => {
        if (n === latest.current) setError(messageOf(e));
      });
  }, []);

  // Reload when the screen regains focus (after the editor closes).
  useFocusEffect(useCallback(() => load(qRef.current), [load]));

  useEffect(() => {
    qRef.current = q;
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => load(q), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [q, load]);

  const binOf = (id: number): Bin | undefined => bins.find((b) => b.id === id);

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: insets.top + space.m }]}>
        <Text style={styles.title} accessibilityRole="header">
          פסולת
        </Text>
        <View style={styles.search}>
          <Search size={20} color={colors.muted} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="חיפוש פסולת…"
            placeholderTextColor={colors.muted}
            accessibilityLabel="חיפוש פסולת"
            textAlign="right"
            style={styles.searchInput}
          />
        </View>
      </View>

      {items == null && error == null ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.navy} accessibilityLabel="טוען" />
        </View>
      ) : error != null && items == null ? (
        <EmptyState
          icon={<Trash2 size={40} color={colors.muted} />}
          title="לא ניתן לטעון את הרשימה"
          body={error}
          action={<Button label="נסה שוב" variant="secondary" onPress={() => load(q)} />}
        />
      ) : (
        <FlatList
          data={items ?? []}
          keyExtractor={(w) => String(w.id)}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={Gap}
          ListEmptyComponent={
            <EmptyState
              icon={<Trash2 size={40} color={colors.muted} />}
              title="אין סוגי פסולת"
              body={q.trim() ? 'לא נמצאה פסולת שמתאימה לחיפוש.' : 'הוסיפו סוג פסולת ראשון בלחיצה על הכפתור +.'}
            />
          }
          renderItem={({ item }) => {
            const bin = binOf(item.binId);
            const photo = absoluteUrl(item.photoUrl);
            return (
              <Card onPress={() => router.push(`/editor?kind=waste&id=${item.id}`)} accessibilityLabel={item.name} style={styles.row}>
                <View style={styles.thumb}>
                  {photo ? (
                    <Image source={{ uri: photo }} style={styles.thumbImg} accessibilityIgnoresInvertColors />
                  ) : (
                    <BinIcon size={36} color={bin?.color ?? binColors.grey} />
                  )}
                </View>
                <View style={styles.body}>
                  <Text style={styles.name} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <View style={styles.tag}>
                    <View style={[styles.dot, { backgroundColor: bin?.color ?? binColors.grey }]} />
                    <Text style={styles.tagText} numberOfLines={1}>{`פח: ${bin?.name ?? 'לא ידוע'}`}</Text>
                  </View>
                </View>
                <ChevronLeft size={20} color={colors.muted} />
              </Card>
            );
          }}
        />
      )}

      <Pressable
        onPress={() => router.push('/editor?kind=waste')}
        accessibilityRole="button"
        accessibilityLabel="הוספת פסולת"
        style={({ pressed }) => [styles.fab, pressed && styles.fabPressed]}
      >
        <Plus size={28} color={colors.card} />
      </Pressable>
    </View>
  );
}

const Gap = () => <View style={{ height: space.s }} />;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { paddingHorizontal: space.l, paddingBottom: space.m, gap: space.m },
  title: { fontFamily: type.family.bold, fontSize: type.size.l, color: colors.text, textAlign: 'right' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    minHeight: 44,
    paddingHorizontal: space.m,
    backgroundColor: colors.card,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.line,
  },
  searchInput: { flex: 1, minHeight: 44, fontFamily: type.family.regular, fontSize: type.size.m, color: colors.text },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { paddingHorizontal: space.l, paddingBottom: 96 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  thumb: {
    width: 56,
    height: 56,
    borderRadius: radius.card,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  thumbImg: { width: '100%', height: '100%' },
  body: { flex: 1, gap: space.xs },
  name: { fontFamily: type.family.semibold, fontSize: type.size.m, color: colors.text, textAlign: 'right' },
  tag: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  dot: { width: 12, height: 12, borderRadius: 6 },
  tagText: { fontFamily: type.family.regular, fontSize: type.size.s, color: colors.muted },
  fab: {
    position: 'absolute',
    bottom: space.l,
    left: space.l,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.navy,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#102446',
    shadowOpacity: 0.1,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  fabPressed: { transform: [{ scale: 0.95 }] },
});
