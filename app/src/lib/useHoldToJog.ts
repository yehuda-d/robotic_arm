import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as Haptics from 'expo-haptics';
import { JOG_REFRESH_MS, type JogJoint, type Speed } from '@shared/protocol';
import { useConnection } from './connection';

export function useHoldToJog(joint: JogJoint, dir: 1 | -1, speed: Speed) {
  const [active, setActive] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  // The repeating interval reads the latest args, so a speed change while holding applies on the next tick.
  const args = useRef({ joint, dir, speed });
  useEffect(() => {
    args.current = { joint, dir, speed };
  });

  const stop = useCallback(() => {
    if (!timer.current) return;
    clearInterval(timer.current);
    timer.current = null;
    setActive(false);
    useConnection.getState().send('arm:jogStop');
  }, []);

  const onPressIn = useCallback(() => {
    if (timer.current) return;
    const { control, armOnline, arm } = useConnection.getState();
    if (control === 'other' || !armOnline || arm?.mode === 'released') return;
    const jog = () => useConnection.getState().send('arm:jog', { ...args.current });
    jog();
    timer.current = setInterval(jog, JOG_REFRESH_MS);
    setActive(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'background' || st === 'inactive') stop();
    });
    return () => {
      sub.remove();
      stop();
    };
  }, [stop]);

  return { onPressIn, onPressOut: stop, active };
}
