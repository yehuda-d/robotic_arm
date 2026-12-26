import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { ArmLimits, ArmState, Speed } from '@shared/protocol';

import { CameraView } from '@/components/control/CameraView';
import { DPad, type Jog } from '@/components/control/DPad';
import { GripButtons } from '@/components/control/GripButtons';
import { ReachRocker } from '@/components/control/ReachRocker';
import { SpeedSegment } from '@/components/control/SpeedSegment';
import { StopButton } from '@/components/control/StopButton';
import { Button } from '@/components/ui/Button';
import { ConnectionPill, type ConnectionState } from '@/components/ui/ConnectionPill';
import { HeroHeader } from '@/components/ui/HeroHeader';
import { JointChip } from '@/components/ui/JointChip';
import { useConnection } from '@/lib/connection';
import { isLatched, isTaskActive, phaseText } from '@/lib/machine';
import { useHoldToJog } from '@/lib/useHoldToJog';
import { colors, radius, space, type } from '@/theme/tokens';

type Motion = 'baseRight' | 'baseLeft' | 'up' | 'down' | 'forward' | 'back';

const STATUS: Record<Motion, string> = {
  baseRight: 'מסובב ימינה…',
  baseLeft: 'מסובב שמאלה…',
  up: 'מרים…',
  down: 'מוריד…',
  forward: 'מושיט קדימה…',
  back: 'מושך אחורה…',
};
const JOINT_OF: Record<Motion, 'base' | 'left' | 'right'> = {
  baseRight: 'base',
  baseLeft: 'base',
  up: 'left',
  down: 'left',
  forward: 'right',
  back: 'right',
};
const MOTIONS = Object.keys(STATUS) as Motion[];

/** Gripper is "open" when its angle is nearer the open limit; without limits the angle is shown instead. */
function gripperOpen(arm: ArmState | null, limits: ArmLimits | null): boolean | undefined {
  if (arm?.gripper == null || !limits) return undefined;
  const { open, closed } = limits.gripper;
  return Math.abs(arm.gripper - open) <= Math.abs(arm.gripper - closed);
}

export default function ControlScreen() {
  const server = useConnection((s) => s.server);
  const armOnline = useConnection((s) => s.armOnline);
  const latencyMs = useConnection((s) => s.latencyMs);
  const arm = useConnection((s) => s.arm);
  const limits = useConnection((s) => s.limits);
  const control = useConnection((s) => s.control);
  const camera = useConnection((s) => s.camera);
  const send = useConnection((s) => s.send);
  const machine = useConnection((s) => s.machine);
  const rejection = useConnection((s) => s.rejection);
  const [speed, setSpeed] = useState<Speed>('normal');
  const [focused, setFocused] = useState(false);
  // Locking the phone or switching apps does not blur the screen, so track AppState too.
  const [appState, setAppState] = useState<string>(AppState.currentState ?? 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', setAppState);
    return () => sub.remove();
  }, []);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  const raw: Record<Motion, Jog> = {
    baseRight: useHoldToJog('base', 1, speed),
    baseLeft: useHoldToJog('base', -1, speed),
    up: useHoldToJog('left', 1, speed),
    down: useHoldToJog('left', -1, speed),
    forward: useHoldToJog('right', 1, speed),
    back: useHoldToJog('right', -1, speed),
  };

  // The server enforces these rules too; greying the controls out only explains them.
  const machineBusy = machine != null && (isTaskActive(machine) || isLatched(machine));
  const taskMode = machine?.mode === 'task';
  const canJog = armOnline && arm != null && arm.mode !== 'released' && control !== 'other' && !machineBusy && !taskMode;
  const canHome = armOnline && arm != null && control !== 'other' && !machineBusy;
  const released = arm == null || arm.mode === 'released';

  // One motion at a time: a second finger on another control is ignored until the first lets go.
  const holding = useRef<Motion | null>(null);
  const jogs = {} as Record<Motion, Jog>;
  for (const m of MOTIONS) {
    const j = raw[m];
    jogs[m] = {
      active: j.active,
      onPressIn: () => {
        if (holding.current && holding.current !== m) return;
        holding.current = m;
        j.onPressIn();
      },
      onPressOut: () => {
        if (holding.current === m) holding.current = null;
        j.onPressOut();
      },
    };
  }

  // If the arm goes offline, is released or another device takes control mid-hold, stop at once.
  const stopAll = MOTIONS.map((m) => raw[m].onPressOut);
  useEffect(() => {
    if (canJog) return;
    holding.current = null;
    stopAll.forEach((stop) => stop());
    // stopAll entries are stable callbacks from useHoldToJog.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canJog]);

  const moving = MOTIONS.find((m) => raw[m].active) ?? null;
  const movingJoint = moving ? JOINT_OF[moving] : null;
  const pill: ConnectionState = server === 'connected' ? (armOnline ? 'connected' : 'arm-offline') : server;
  const open = gripperOpen(arm, limits);

  return (
    <View style={styles.screen}>
      <HeroHeader title="שליטה ידנית" right={<ConnectionPill state={pill} latencyMs={latencyMs ?? undefined} />}>
        <View style={styles.joints}>
          <JointChip label="בסיס" angle={arm?.base ?? null} active={movingJoint === 'base'} />
          <JointChip label="ימני" angle={arm?.right ?? null} active={movingJoint === 'right'} />
          <JointChip label="שמאלי" angle={arm?.left ?? null} active={movingJoint === 'left'} />
          <JointChip
            label="תפסנית"
            angle={arm?.gripper ?? null}
            kind={open === undefined ? 'angle' : 'gripper'}
            gripperOpen={open}
          />
        </View>
      </HeroHeader>

      <ScrollView contentContainerStyle={styles.body}>
        {!armOnline ? (
          <View style={styles.banner} accessibilityRole="alert">
            <Text style={styles.bannerTitle}>הזרוע לא מחוברת</Text>
            <Text style={styles.bannerHint}>
              {machine != null && isLatched(machine)
                ? 'אחרי שהזרוע תתחבר, יש לאשר ולאפס במסך המשימות'
                : 'הבקרים יחזרו לפעול כשהזרוע תתחבר'}
            </Text>
          </View>
        ) : machine != null && (machineBusy || taskMode) ? (
          <View style={[styles.banner, styles.bannerRow]} accessibilityRole="alert">
            <View style={styles.bannerFlex}>
              <Text style={styles.bannerTitle}>{machineBusy ? phaseText(machine) : 'המכונה במצב משימות'}</Text>
              <Text style={styles.bannerHint}>
                {isTaskActive(machine)
                  ? 'אין שליטה ידנית בזמן משימה'
                  : isLatched(machine)
                    ? 'יש לאשר ולאפס במסך המשימות'
                    : 'לשליטה ידנית עברו למצב ידני'}
              </Text>
            </View>
            <Button label="למשימות" onPress={() => router.navigate('/tasks')} />
          </View>
        ) : control === 'other' ? (
          <View style={[styles.banner, styles.bannerRow]} accessibilityRole="alert">
            <Text style={[styles.bannerTitle, styles.bannerFlex]}>בשליטת מכשיר אחר</Text>
            <Button label="קח שליטה" onPress={() => send('control:take')} />
          </View>
        ) : null}

        {rejection != null && (
          <Text style={styles.rejection} accessibilityRole="alert">
            {rejection}
          </Text>
        )}

        <CameraView status={camera} serverConnected={server === 'connected'} active={focused && appState === 'active'} />

        <View style={styles.ctrl}>
          <DPad
            jogs={{ left: jogs.baseLeft, right: jogs.baseRight, up: jogs.up, down: jogs.down }}
            enabled={canJog}
            centreLabel={released ? 'הפעל' : 'בית'}
            centreEnabled={canHome}
            onCentre={() => send('arm:home')}
          />
          <ReachRocker forward={jogs.forward} back={jogs.back} enabled={canJog} />
        </View>

        <View style={styles.status} accessibilityLiveRegion="polite">
          {moving ? (
            <Text style={styles.statusActive}>{STATUS[moving]}</Text>
          ) : (
            <>
              <Text style={styles.legend}>◂ ▸ סיבוב</Text>
              <Text style={styles.legend}>▴ ▾ גובה</Text>
              <Text style={styles.legend}>קדימה / אחורה</Text>
            </>
          )}
        </View>

        <GripButtons disabled={!canJog} onGrip={(o) => send('arm:grip', { open: o })} />
      </ScrollView>

      <View style={styles.foot}>
        <SpeedSegment value={speed} onChange={setSpeed} disabled={!armOnline} />
        <StopButton onPress={() => send('arm:stop')} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  joints: { flexDirection: 'row', gap: space.s, marginTop: space.m },
  body: { paddingHorizontal: space.l, paddingTop: space.m, paddingBottom: space.m, gap: space.m },

  banner: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.line,
    padding: space.m,
    gap: space.xs,
  },
  bannerRow: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  bannerFlex: { flex: 1 },
  bannerTitle: { fontFamily: type.family.bold, fontSize: type.size.m, color: colors.text, textAlign: 'left' },
  bannerHint: { fontFamily: type.family.regular, fontSize: type.size.s, color: colors.muted, textAlign: 'left' },
  rejection: { fontFamily: type.family.semibold, fontSize: type.size.s, color: colors.text },

  ctrl: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xl, paddingTop: space.xs },
  status: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: space.l, minHeight: 24 },
  legend: { fontFamily: type.family.regular, fontSize: type.size.xs, color: colors.muted },
  statusActive: { fontFamily: type.family.bold, fontSize: type.size.s, color: colors.tealText },

  foot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingHorizontal: space.l,
    paddingTop: space.m,
    paddingBottom: space.l,
    backgroundColor: colors.bg,
  },
});
