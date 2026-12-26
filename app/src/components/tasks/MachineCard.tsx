import { StyleSheet, Text, View } from 'react-native';

import { describeStep, type MachineStatus, type RunStatus } from '@shared/protocol';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { isLatched, isTaskActive, phaseText } from '@/lib/machine';
import { colors, radius, space, type } from '@/theme/tokens';

const RESULT: Record<RunStatus, string> = {
  running: 'מתבצעת',
  stopping: 'נעצרת',
  succeeded: 'הסתיימה בהצלחה',
  failed: 'נכשלה',
  stopped: 'נעצרה לפני הסוף',
  interrupted: 'נקטעה',
};

export interface MachineCardProps {
  machine: MachineStatus | null;
  /** False when the server went quiet: the card then says the information is old. */
  fresh: boolean;
  busy: boolean;
  onStop: () => void;
  onReset: () => void;
  onHome: () => void;
}

/** What the machine is doing now, which task and action, how it ended, and the one next step that helps. */
export function MachineCard({ machine, fresh, busy, onStop, onReset, onHome }: MachineCardProps) {
  if (!machine) {
    return (
      <Card>
        <Text style={styles.phase}>אין מידע על המכונה</Text>
        <Text style={styles.detail}>המצב יוצג אחרי חיבור לשרת.</Text>
      </Card>
    );
  }
  const { run, fault } = machine;
  const active = isTaskActive(machine);
  const latched = isLatched(machine);
  const step = run && active ? run.steps[run.stepIndex] : undefined;
  const done = run ? Math.min(run.stepIndex, run.steps.length) : 0;

  return (
    <Card style={styles.card}>
      {!fresh && (
        <Text style={styles.old} accessibilityRole="alert">
          המידע לא עדכני. זה המצב האחרון שהתקבל, וייתכן שהוא השתנה.
        </Text>
      )}
      <View accessibilityLiveRegion="polite" style={styles.block}>
        <Text style={[styles.phase, !fresh && styles.dim]} accessibilityRole="header">
          {phaseText(machine)}
        </Text>
        {latched && fault != null && <Text style={styles.detail}>{fault.message}</Text>}
        {latched && !machine.armOnline && <Text style={styles.detail}>אפשר לאפס אחרי שהזרוע תתחבר.</Text>}
        {machine.phase === 'needsHome' && (
          <Text style={styles.detail}>ודאו שהאזור פנוי, ואז החזירו את הזרוע לעמידת הבסיס.</Text>
        )}
      </View>

      {run != null && (
        <View style={styles.block}>
          <Text style={styles.run} numberOfLines={1}>
            {active ? run.taskName : `${run.taskName}: ${RESULT[run.status]}`}
          </Text>
          <View
            style={styles.track}
            accessibilityRole="progressbar"
            accessibilityLabel="התקדמות המשימה"
            accessibilityValue={{ min: 0, max: run.steps.length, now: done }}
          >
            <View style={[styles.fill, { width: `${(100 * done) / run.steps.length}%` }]} />
          </View>
          <Text style={styles.detail}>
            {step
              ? `פעולה ${run.stepIndex + 1} מתוך ${run.steps.length}: ${describeStep(step)}`
              : `הושלמו ${done} מתוך ${run.steps.length} פעולות`}
          </Text>
        </View>
      )}

      {active && <Button label="עצור משימה" onPress={onStop} disabled={!fresh || machine.phase === 'stopping'} />}
      {latched && <Button label="אישור ואיפוס" onPress={onReset} disabled={busy || !fresh || !machine.armOnline} />}
      {machine.phase === 'needsHome' && <Button label="חזרה לעמידת הבסיס" onPress={onHome} disabled={!fresh} />}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.m },
  block: { gap: space.xs },
  phase: { fontFamily: type.family.bold, fontSize: type.size.l, color: colors.text },
  dim: { color: colors.muted },
  detail: { fontFamily: type.family.regular, fontSize: type.size.s, color: colors.muted },
  old: { fontFamily: type.family.semibold, fontSize: type.size.s, color: colors.text },
  run: { fontFamily: type.family.semibold, fontSize: type.size.m, color: colors.text },
  track: { height: space.s, borderRadius: radius.pill, backgroundColor: colors.segmentedTrack, overflow: 'hidden', flexDirection: 'row' },
  fill: { height: '100%', backgroundColor: colors.tealDark },
});
