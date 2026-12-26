import { useRouter } from 'expo-router';
import { History, X } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { ActivityEntry } from '@shared/protocol';

import { Segmented } from '@/components/data/Segmented';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { api, messageOf } from '@/lib/api';
import { useConnection } from '@/lib/connection';
import { colors, space, type } from '@/theme/tokens';

type Filter = 'all' | 'problems';
const LEVEL: Record<ActivityEntry['level'], string> = { info: '', warn: 'אזהרה · ', error: 'תקלה · ' };
const RELOAD_MS = 400;

const two = (n: number) => String(n).padStart(2, '0');
function when(iso: string): string {
  const d = new Date(iso);
  return `${two(d.getDate())}/${two(d.getMonth() + 1)} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
}

/** Activity history, newest first. Pressing an entry of a run shows only that run, for investigation. */
export default function ActivityScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const server = useConnection((s) => s.server);
  const lastId = useConnection((s) => s.lastActivity?.id);
  const [filter, setFilter] = useState<Filter>('all');
  const [runId, setRunId] = useState<number | null>(null);
  const [items, setItems] = useState<ActivityEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  const load = useCallback(() => {
    const n = ++latest.current;
    api.activity({ problems: filter === 'problems', runId: runId ?? undefined }).then(
      (list) => {
        if (n !== latest.current) return;
        setItems(list);
        setError(null);
      },
      (e) => {
        if (n === latest.current) setError(messageOf(e));
      },
    );
  }, [filter, runId]);
  useEffect(() => {
    if (server === 'connected') load();
  }, [server, load]);
  // New events come in bursts, so reload once they settle.
  useEffect(() => {
    if (lastId === undefined) return;
    const t = setTimeout(load, RELOAD_MS);
    return () => clearTimeout(t);
  }, [lastId, load]);

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: insets.top + space.m }]}>
        <Text style={styles.title} accessibilityRole="header">
          היסטוריית פעילות
        </Text>
        <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="סגירה" style={styles.close}>
          <X size={24} color={colors.text} />
        </Pressable>
      </View>
      <View style={styles.filters}>
        <Segmented<Filter>
          options={[
            { value: 'all', label: 'הכול' },
            { value: 'problems', label: 'תקלות ודחיות' },
          ]}
          value={filter}
          onChange={setFilter}
        />
        {runId != null && (
          <Button label={`הרצה ${runId} · הצג הכול`} variant="secondary" onPress={() => setRunId(null)} />
        )}
      </View>
      {error != null ? (
        <EmptyState
          icon={<History size={40} color={colors.muted} />}
          title="לא ניתן לטעון את ההיסטוריה"
          body={error}
          action={<Button label="נסה שוב" variant="secondary" onPress={load} />}
        />
      ) : items == null ? (
        server === 'connected' ? (
          <ActivityIndicator color={colors.navy} accessibilityLabel="טוען" />
        ) : (
          <EmptyState icon={<History size={40} color={colors.muted} />} title="אין חיבור לשרת" body="ההיסטוריה תוצג אחרי החיבור." />
        )
      ) : (
        <FlatList
          data={items}
          keyExtractor={(e) => String(e.id)}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <EmptyState icon={<History size={40} color={colors.muted} />} title="אין אירועים" body="אירועים יופיעו כאן כשהמכונה תפעל." />
          }
          renderItem={({ item: e }) => (
            <Card
              onPress={e.runId != null && runId == null ? () => setRunId(e.runId) : undefined}
              accessibilityLabel={`${LEVEL[e.level]}${e.message}, ${when(e.at)}`}
              style={[styles.item, e.level !== 'info' && styles.problem]}
            >
              <Text style={e.level === 'info' ? styles.message : styles.messageStrong}>{`${LEVEL[e.level]}${e.message}`}</Text>
              <Text style={styles.meta}>
                {[
                  when(e.at),
                  e.runId != null ? `הרצה ${e.runId}` : null,
                  e.stepIndex != null ? `פעולה ${e.stepIndex + 1}` : null,
                  e.actor,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
              <Text style={styles.code}>{e.code}</Text>
            </Card>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.l },
  title: { fontFamily: type.family.bold, fontSize: type.size.l, color: colors.text },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  filters: { padding: space.l, gap: space.s },
  list: { paddingHorizontal: space.l, paddingBottom: space.xl, gap: space.s },
  item: { gap: space.xs },
  problem: { borderColor: colors.navy },
  message: { fontFamily: type.family.regular, fontSize: type.size.s, color: colors.text },
  messageStrong: { fontFamily: type.family.bold, fontSize: type.size.s, color: colors.text },
  meta: { fontFamily: type.family.regular, fontSize: type.size.xs, color: colors.muted },
  code: { fontFamily: type.mono, fontSize: type.size.xs, color: colors.muted },
});
