import { useFocusEffect, useRouter } from 'expo-router';
import { ListChecks, Pencil, Play, Plus } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { MachineMode, Task } from '@shared/protocol';

import { StopButton } from '@/components/control/StopButton';
import { Segmented } from '@/components/data/Segmented';
import { MachineCard } from '@/components/tasks/MachineCard';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConnectionPill, type ConnectionState } from '@/components/ui/ConnectionPill';
import { EmptyState } from '@/components/ui/EmptyState';
import { HeroHeader } from '@/components/ui/HeroHeader';
import { api, messageOf } from '@/lib/api';
import { useConnection, type Reply } from '@/lib/connection';
import { isLatched, isTaskActive } from '@/lib/machine';
import { colors, radius, space, type } from '@/theme/tokens';

/** Why a task cannot start now, or null. The server decides; this only explains the greyed-out buttons. */
function startHint(ready: boolean, mode: MachineMode | undefined): string | null {
  if (mode === 'manual') return 'כדי להפעיל משימה, עברו למצב משימות.';
  if (!ready) return 'אפשר להפעיל משימה כשהמכונה מוכנה לפעולה.';
  return null;
}

export default function TasksScreen() {
  const router = useRouter();
  const { server, armOnline, latencyMs, machine, machineFresh, control, rejection, tasksVersion, send } = useConnection();
  const { startTask, stopTask, resetMachine, setMode } = useConnection();
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    if (server !== 'connected') return;
    api
      .tasks()
      .then((list) => {
        setTasks(list);
        setLoadError(null);
      })
      .catch((e) => setLoadError(messageOf(e)));
  }, [server]);
  useFocusEffect(useCallback(() => load(), [load]));
  useEffect(() => {
    if (tasksVersion > 0) load();
  }, [tasksVersion, load]);

  const ask = async (request: () => Promise<Reply>) => {
    setBusy(true);
    setMessage(null);
    const r = await request();
    if (!r.ok) setMessage(r.message);
    setBusy(false);
  };

  const pill: ConnectionState = server === 'connected' ? (armOnline ? 'connected' : 'arm-offline') : server;
  const active = machine != null && isTaskActive(machine);
  const ready = machineFresh && machine?.phase === 'ready' && control !== 'other';
  const canStart = ready && machine?.mode === 'task' && !busy;
  const canSwitch = machineFresh && machine != null && !active && !isLatched(machine) && machine.phase !== 'moving' && control !== 'other' && !busy;
  const hint = machine && !active ? startHint(ready, machine.mode) : null;

  return (
    <View style={styles.screen}>
      <HeroHeader title="משימות" right={<ConnectionPill state={pill} latencyMs={latencyMs ?? undefined} />} />
      <ScrollView contentContainerStyle={styles.body}>
        <MachineCard
          machine={machine}
          fresh={machineFresh}
          busy={busy}
          // Never gated by `busy`: a stop must go out even while another request waits for its answer.
          onStop={() => void ask(stopTask)}
          onReset={() => void ask(resetMachine)}
          onHome={() => send('arm:home')}
        />

        {control === 'other' && (
          <Card style={styles.row}>
            <Text style={[styles.name, styles.flex]}>בשליטת מכשיר אחר</Text>
            <Button label="קח שליטה" onPress={() => send('control:take')} />
          </Card>
        )}

        <Segmented<MachineMode>
          options={[
            { value: 'manual', label: 'מצב ידני' },
            { value: 'task', label: 'מצב משימות' },
          ]}
          value={machine?.mode ?? 'manual'}
          onChange={(mode) => void ask(() => setMode(mode))}
          disabled={!canSwitch}
        />

        {(message ?? rejection) != null && (
          <Text style={styles.message} accessibilityRole="alert">
            {message ?? rejection}
          </Text>
        )}

        <View style={styles.row}>
          <Text style={[styles.section, styles.flex]} accessibilityRole="header">
            המשימות שלי
          </Text>
          <Button label="היסטוריה" variant="secondary" onPress={() => router.push('/activity')} />
          <Button
            label="חדשה"
            icon={(c) => <Plus size={20} color={c} />}
            disabled={server !== 'connected'}
            accessibilityLabel="משימה חדשה"
            onPress={() => router.push('/task-editor')}
          />
        </View>
        {hint != null && tasks != null && tasks.length > 0 && <Text style={styles.hint}>{hint}</Text>}

        {tasks == null && loadError == null && server === 'connected' ? (
          <ActivityIndicator color={colors.navy} accessibilityLabel="טוען" />
        ) : loadError != null ? (
          <EmptyState
            icon={<ListChecks size={40} color={colors.muted} />}
            title="לא ניתן לטעון את המשימות"
            body={loadError}
            action={<Button label="נסה שוב" variant="secondary" onPress={load} />}
          />
        ) : tasks == null || tasks.length === 0 ? (
          <EmptyState
            icon={<ListChecks size={40} color={colors.muted} />}
            title={tasks == null ? 'אין חיבור לשרת' : 'אין משימות'}
            body={tasks == null ? 'המשימות יוצגו אחרי החיבור.' : 'צרו משימה ראשונה בלחיצה על "חדשה".'}
          />
        ) : (
          tasks.map((t) => (
            <Card key={t.id} style={styles.row}>
              <View style={styles.flex}>
                <Text style={styles.name} numberOfLines={2}>
                  {t.name}
                </Text>
                <Text style={styles.hint}>{t.steps.length === 1 ? 'פעולה אחת' : `${t.steps.length} פעולות`}</Text>
              </View>
              <Pressable
                onPress={() => router.push(`/task-editor?id=${t.id}`)}
                accessibilityRole="button"
                accessibilityLabel={`עריכת ${t.name}`}
                style={({ pressed }) => [styles.icon, pressed && styles.iconPressed]}
              >
                <Pencil size={20} color={colors.navy} />
              </Pressable>
              <Button
                label="הפעל"
                accessibilityLabel={`הפעל ${t.name}`}
                icon={(c) => <Play size={20} color={c} />}
                disabled={!canStart}
                onPress={() => void ask(() => startTask(t.id))}
              />
            </Card>
          ))
        )}
      </ScrollView>
      <View style={styles.foot}>
        <Text style={[styles.hint, styles.flex]}>הכפתור האדום משחרר מיד את כל המנועים. הזרוע והאובייקט עלולים ליפול.</Text>
        <StopButton onPress={() => send('arm:stop')} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  body: { padding: space.l, gap: space.m },
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  section: { fontFamily: type.family.bold, fontSize: type.size.m, color: colors.text },
  name: { fontFamily: type.family.semibold, fontSize: type.size.m, color: colors.text },
  hint: { fontFamily: type.family.regular, fontSize: type.size.s, color: colors.muted },
  message: { fontFamily: type.family.semibold, fontSize: type.size.s, color: colors.text },
  icon: { width: 44, height: 44, borderRadius: radius.card, alignItems: 'center', justifyContent: 'center' },
  iconPressed: { backgroundColor: colors.bg },
  foot: { flexDirection: 'row', alignItems: 'center', gap: space.m, paddingHorizontal: space.l, paddingVertical: space.m },
});
