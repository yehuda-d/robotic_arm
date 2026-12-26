import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowDown, ArrowUp, Trash2, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import {
  findIllegalStep,
  MAX_TASK_STEPS,
  type ArmLimits,
  type ArmState,
  type JogJoint,
  type Speed,
  type Task,
  type TaskStep,
} from '@shared/protocol';

import { ConfirmSheet } from '@/components/data/ConfirmSheet';
import { Field, Input } from '@/components/data/Field';
import { FormLoading, FormNotFound } from '@/components/data/FormStatus';
import { Segmented } from '@/components/data/Segmented';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { api, messageOf } from '@/lib/api';
import { useConnection } from '@/lib/connection';
import { colors, radius, space, type } from '@/theme/tokens';

type StepType = TaskStep['type'];
/** A step while it is being typed: every number is still text. */
interface Draft {
  key: number;
  type: StepType;
  label: string;
  base: string;
  right: string;
  left: string;
  speed: Speed;
  open: boolean;
  seconds: string;
}

const TITLE: Record<StepType, string> = { move: 'תנועה', grip: 'תפסנית', home: 'חזרה לעמידת הבסיס', wait: 'המתנה' };
const JOINTS: { key: JogJoint; label: string }[] = [
  { key: 'base', label: 'בסיס' },
  { key: 'right', label: 'ימני' },
  { key: 'left', label: 'שמאלי' },
];

let nextKey = 1;
const blank = (t: StepType): Draft => ({
  key: nextKey++,
  type: t,
  label: '',
  base: '',
  right: '',
  left: '',
  speed: 'normal',
  open: true,
  seconds: '1',
});
const text = (n: number | undefined): string => (n === undefined ? '' : String(n));
const toDraft = (s: TaskStep): Draft => {
  const d = { ...blank(s.type), label: s.label ?? '' };
  if (s.type === 'move') return { ...d, base: text(s.base), right: text(s.right), left: text(s.left), speed: s.speed };
  if (s.type === 'grip') return { ...d, open: s.open };
  if (s.type === 'wait') return { ...d, seconds: String(s.ms / 1000) };
  return d;
};
/** Unreadable text becomes NaN, which findIllegalStep refuses. */
const angle = (t: string): number | undefined => (t.trim() === '' ? undefined : Number(t));
const toStep = (d: Draft): TaskStep => {
  const label = d.label.trim() ? { label: d.label.trim() } : {};
  switch (d.type) {
    case 'move': {
      const s: TaskStep = { type: 'move', ...label, speed: d.speed };
      for (const { key } of JOINTS) if (angle(d[key]) !== undefined) s[key] = angle(d[key]);
      return s;
    }
    case 'grip':
      return { type: 'grip', ...label, open: d.open };
    case 'wait':
      return { type: 'wait', ...label, ms: Math.round(Number(d.seconds) * 1000) };
    case 'home':
      return { type: 'home', ...label };
  }
};

/** Modal editor for a task: name and an ordered list of actions. Param: `id` (omit to add). */
export default function TaskEditor() {
  const params = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const id = params.id ? Number(params.id) : undefined;
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (id === undefined) return;
    let alive = true;
    api.tasks().then(
      (list) => alive && setTasks(list),
      (e) => alive && setError(messageOf(e)),
    );
    return () => {
      alive = false;
    };
  }, [id]);
  const task = tasks?.find((t) => t.id === id);

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">
          {id === undefined ? 'משימה חדשה' : 'עריכת משימה'}
        </Text>
        <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="סגירה" style={styles.icon}>
          <X size={24} color={colors.text} />
        </Pressable>
      </View>
      {id === undefined || task ? (
        <TaskFields task={task} onDone={() => router.back()} />
      ) : error != null ? (
        <Text style={[styles.error, styles.pad]} accessibilityRole="alert">
          {error}
        </Text>
      ) : tasks == null ? (
        <FormLoading />
      ) : (
        <FormNotFound title="המשימה לא נמצאה" />
      )}
    </View>
  );
}

function TaskFields({ task, onDone }: { task?: Task; onDone: () => void }) {
  const limits = useConnection((s) => s.limits);
  const arm = useConnection((s) => s.arm);
  const armOnline = useConnection((s) => s.armOnline);
  const [name, setName] = useState(task?.name ?? '');
  const [steps, setSteps] = useState<Draft[]>(() => task?.steps.map(toDraft) ?? []);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const patch = (key: number, p: Partial<Draft>) => setSteps((all) => all.map((s) => (s.key === key ? { ...s, ...p } : s)));
  const move = (i: number, by: 1 | -1) =>
    setSteps((all) => {
      const next = [...all];
      [next[i], next[i + by]] = [next[i + by], next[i]];
      return next;
    });

  const save = async () => {
    const built = steps.map(toStep);
    if (!name.trim()) return setError('יש להזין שם למשימה');
    if (built.length === 0) return setError('יש להוסיף לפחות פעולה אחת');
    const illegal = limits && findIllegalStep(built, limits);
    if (illegal) return setError(illegal.message);
    setBusy(true);
    setError(null);
    try {
      const body = { name: name.trim(), steps: built };
      if (task) await api.updateTask(task.id, body);
      else await api.createTask(body);
      onDone();
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!task) return;
    setBusy(true);
    try {
      await api.deleteTask(task.id);
      onDone();
    } catch (e) {
      setConfirming(false);
      setError(messageOf(e));
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Field label="שם המשימה">
          <Input value={name} onChangeText={setName} placeholder="לדוגמה: העברת בקבוק" maxLength={60} accessibilityLabel="שם המשימה" />
        </Field>

        {steps.map((s, i) => (
          <StepCard
            key={s.key}
            step={s}
            index={i}
            count={steps.length}
            limits={limits}
            arm={armOnline ? arm : null}
            onChange={(p) => patch(s.key, p)}
            onMove={(by) => move(i, by)}
            onRemove={() => setSteps((all) => all.filter((x) => x.key !== s.key))}
          />
        ))}

        {steps.length < MAX_TASK_STEPS && (
          <Field label="הוספת פעולה">
            <View style={styles.add}>
              {(Object.keys(TITLE) as StepType[]).map((t) => (
                <Button
                  key={t}
                  label={TITLE[t]}
                  variant="secondary"
                  accessibilityLabel={`הוספת ${TITLE[t]}`}
                  onPress={() => setSteps((all) => [...all, blank(t)])}
                />
              ))}
            </View>
          </Field>
        )}

        {error != null && (
          <Text style={styles.error} accessibilityRole="alert">
            {error}
          </Text>
        )}
        <Button label="שמירה" onPress={save} disabled={busy} />
        {task && <Button label="מחיקה" variant="secondary" onPress={() => setConfirming(true)} disabled={busy} />}
        <ConfirmSheet
          visible={confirming}
          title={`למחוק את ${task?.name ?? ''}?`}
          confirmLabel="מחיקה"
          busy={busy}
          onConfirm={remove}
          onCancel={() => setConfirming(false)}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

interface StepCardProps {
  step: Draft;
  index: number;
  count: number;
  limits: ArmLimits | null;
  /** Live arm state, or null when it cannot be used as a position. */
  arm: ArmState | null;
  onChange: (p: Partial<Draft>) => void;
  onMove: (by: 1 | -1) => void;
  onRemove: () => void;
}

function StepCard({ step: s, index, count, limits, arm, onChange, onMove, onRemove }: StepCardProps) {
  const n = index + 1;
  const position = arm && arm.mode === 'ready' && arm.base != null && arm.right != null && arm.left != null ? arm : null;
  const iconButton = (label: string, Icon: typeof X, onPress: () => void, disabled = false) => (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${label} פעולה ${n}`}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.icon, pressed && styles.iconPressed]}
    >
      <Icon size={20} color={disabled ? colors.disabledContent : colors.navy} />
    </Pressable>
  );
  return (
    <Card style={styles.step}>
      <View style={styles.stepHead}>
        <Text style={[styles.stepTitle, styles.flex]}>{`${n}. ${TITLE[s.type]}`}</Text>
        {iconButton('העלאת', ArrowUp, () => onMove(-1), index === 0)}
        {iconButton('הורדת', ArrowDown, () => onMove(1), index === count - 1)}
        {iconButton('הסרת', Trash2, onRemove)}
      </View>
      <Input
        value={s.label}
        onChangeText={(label) => onChange({ label })}
        placeholder="תיאור (לא חובה)"
        maxLength={40}
        accessibilityLabel={`תיאור פעולה ${n}`}
      />
      {s.type === 'move' && (
        <>
          <View style={styles.angles}>
            {JOINTS.map(({ key, label }) => (
              <View key={key} style={styles.flex}>
                <Field label={label}>
                  <Input
                    value={s[key]}
                    onChangeText={(v) => onChange({ [key]: v })}
                    keyboardType="numeric"
                    placeholder={limits ? `${limits[key].min}–${limits[key].max}°` : '°'}
                    accessibilityLabel={`זווית ${label} בפעולה ${n}`}
                    style={styles.number}
                  />
                </Field>
              </View>
            ))}
          </View>
          <Text style={styles.hint}>מפרק שנשאר ריק לא יזוז.</Text>
          <Button
            label="קח את מיקום הזרוע עכשיו"
            variant="secondary"
            disabled={!position}
            onPress={() =>
              position &&
              onChange({
                base: String(Math.round(position.base!)),
                right: String(Math.round(position.right!)),
                left: String(Math.round(position.left!)),
              })
            }
          />
          <Segmented<Speed>
            options={[
              { value: 'slow', label: 'איטי' },
              { value: 'normal', label: 'רגיל' },
              { value: 'fast', label: 'מהיר' },
            ]}
            value={s.speed}
            onChange={(speed) => onChange({ speed })}
          />
        </>
      )}
      {s.type === 'grip' && (
        <Segmented<'open' | 'close'>
          options={[
            { value: 'open', label: 'פתיחה' },
            { value: 'close', label: 'סגירה' },
          ]}
          value={s.open ? 'open' : 'close'}
          onChange={(v) => onChange({ open: v === 'open' })}
        />
      )}
      {s.type === 'wait' && (
        <Field label="שניות">
          <Input
            value={s.seconds}
            onChangeText={(seconds) => onChange({ seconds })}
            keyboardType="numeric"
            accessibilityLabel={`שניות המתנה בפעולה ${n}`}
            style={styles.number}
          />
        </Field>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1, minWidth: 0 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: space.l },
  title: { fontFamily: type.family.bold, fontSize: type.size.l, color: colors.text },
  body: { padding: space.l, paddingTop: 0, gap: space.l },
  pad: { padding: space.l },
  step: { gap: space.m },
  stepHead: { flexDirection: 'row', alignItems: 'center' },
  stepTitle: { fontFamily: type.family.bold, fontSize: type.size.m, color: colors.text },
  angles: { flexDirection: 'row', gap: space.s },
  number: { fontFamily: type.mono },
  add: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  icon: { width: 44, height: 44, borderRadius: radius.card, alignItems: 'center', justifyContent: 'center' },
  iconPressed: { backgroundColor: colors.bg },
  hint: { fontFamily: type.family.regular, fontSize: type.size.s, color: colors.muted },
  error: { fontFamily: type.family.semibold, fontSize: type.size.s, color: colors.stop },
});
