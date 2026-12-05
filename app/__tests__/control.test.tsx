import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AppState } from 'react-native';

import type { ArmState } from '@shared/protocol';

import ControlScreen from '@/app/(tabs)/control';
import { setApiBase } from '@/lib/api';
import { useConnection } from '@/lib/connection';

// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, []),
}));
jest.mock('react-native-webview', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require('react-native');
  return { WebView: () => <View testID="webview" /> };
});
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light' },
}));

const send = jest.fn();
const READY: ArmState = { mode: 'ready', base: 90, right: 104, left: 82, gripper: 40 };
const RELEASED: ArmState = { mode: 'released', base: null, right: null, left: null, gripper: null };

beforeEach(() => {
  jest.useFakeTimers();
  send.mockClear();
  useConnection.setState({
    send: send as never,
    server: 'connected',
    armOnline: true,
    latencyMs: 18,
    control: 'mine',
    arm: READY,
    limits: null,
  });
});
afterEach(() => {
  jest.useRealTimers();
});

const jogs = () => send.mock.calls.filter((c) => c[0] === 'arm:jog');
const disabled = (label: string) => screen.getByLabelText(label).props.accessibilityState?.disabled === true;

async function renderScreen() {
  await render(<ControlScreen />);
}

describe('ControlScreen', () => {
  it('pressing right arrow jogs base +1 at chosen speed', async () => {
    await renderScreen();
    await fireEvent.press(screen.getByLabelText('מהירות מהיר'));
    await fireEvent(screen.getByLabelText('סובב ימינה'), 'pressIn');
    expect(jogs()[0]).toEqual(['arm:jog', { joint: 'base', dir: 1, speed: 'fast' }]);
    expect(screen.getByText('מסובב ימינה…')).toBeTruthy();
    await fireEvent(screen.getByLabelText('סובב ימינה'), 'pressOut');
    expect(send).toHaveBeenLastCalledWith('arm:jogStop');
  });

  it('left arrow jogs base -1 at the default normal speed', async () => {
    await renderScreen();
    await fireEvent(screen.getByLabelText('סובב שמאלה'), 'pressIn');
    expect(jogs()[0]).toEqual(['arm:jog', { joint: 'base', dir: -1, speed: 'normal' }]);
    expect(screen.getByText('מסובב שמאלה…')).toBeTruthy();
  });

  it('up arrow jogs left +1', async () => {
    await renderScreen();
    await fireEvent(screen.getByLabelText('הרם'), 'pressIn');
    expect(jogs()[0]).toEqual(['arm:jog', { joint: 'left', dir: 1, speed: 'normal' }]);
    expect(screen.getByText('מרים…')).toBeTruthy();
  });

  it('down arrow jogs left -1', async () => {
    await renderScreen();
    await fireEvent(screen.getByLabelText('הורד'), 'pressIn');
    expect(jogs()[0]).toEqual(['arm:jog', { joint: 'left', dir: -1, speed: 'normal' }]);
    expect(screen.getByText('מוריד…')).toBeTruthy();
  });

  it('forward jogs right +1', async () => {
    await renderScreen();
    await fireEvent(screen.getByLabelText('הושט קדימה'), 'pressIn');
    expect(jogs()[0]).toEqual(['arm:jog', { joint: 'right', dir: 1, speed: 'normal' }]);
    expect(screen.getByText('מושיט קדימה…')).toBeTruthy();
  });

  it('back jogs right -1', async () => {
    await renderScreen();
    await fireEvent(screen.getByLabelText('משוך אחורה'), 'pressIn');
    expect(jogs()[0]).toEqual(['arm:jog', { joint: 'right', dir: -1, speed: 'normal' }]);
    expect(screen.getByText('מושך אחורה…')).toBeTruthy();
  });

  it('idle shows the legend', async () => {
    await renderScreen();
    expect(screen.getByText('◂ ▸ סיבוב')).toBeTruthy();
    expect(screen.getByText('▴ ▾ גובה')).toBeTruthy();
    expect(screen.getByText('קדימה / אחורה')).toBeTruthy();
  });

  it('speed change while holding applies on the next tick', async () => {
    await renderScreen();
    await fireEvent(screen.getByLabelText('סובב ימינה'), 'pressIn');
    await fireEvent.press(screen.getByLabelText('מהירות איטי'));
    await act(async () => {
      jest.advanceTimersByTime(100);
    });
    expect(jogs()[1]).toEqual(['arm:jog', { joint: 'base', dir: 1, speed: 'slow' }]);
  });

  it('a second arrow is ignored while one is held', async () => {
    await renderScreen();
    await fireEvent(screen.getByLabelText('סובב ימינה'), 'pressIn');
    await fireEvent(screen.getByLabelText('הרם'), 'pressIn');
    expect(jogs()).toHaveLength(1);
  });

  it('centre shows בית when ready and emits arm:home', async () => {
    await renderScreen();
    expect(screen.getByText('בית')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('בית'));
    expect(send).toHaveBeenCalledWith('arm:home');
  });

  it('centre shows הפעל when released and emits arm:home', async () => {
    useConnection.setState({ arm: RELEASED });
    await renderScreen();
    expect(screen.getByText('הפעל')).toBeTruthy();
    expect(screen.queryByText('בית')).toBeNull();
    await fireEvent.press(screen.getByLabelText('הפעל'));
    expect(send).toHaveBeenCalledWith('arm:home');
  });

  it('arrows disabled when released', async () => {
    useConnection.setState({ arm: RELEASED });
    await renderScreen();
    for (const l of ['סובב ימינה', 'סובב שמאלה', 'הרם', 'הורד', 'הושט קדימה', 'משוך אחורה', 'פתח תפסנית', 'סגור תפסנית']) {
      expect(disabled(l)).toBe(true);
    }
    expect(disabled('הפעל')).toBe(false);
    await fireEvent(screen.getByLabelText('סובב ימינה'), 'pressIn');
    expect(jogs()).toHaveLength(0);
  });

  it('grip buttons emit arm:grip', async () => {
    await renderScreen();
    expect(disabled('פתח תפסנית')).toBe(false);
    await fireEvent.press(screen.getByLabelText('פתח תפסנית'));
    expect(send).toHaveBeenCalledWith('arm:grip', { open: true });
    await fireEvent.press(screen.getByLabelText('סגור תפסנית'));
    expect(send).toHaveBeenCalledWith('arm:grip', { open: false });
  });

  it('stop enabled even when control is other', async () => {
    useConnection.setState({ control: 'other' });
    await renderScreen();
    for (const l of ['סובב ימינה', 'הרם', 'הושט קדימה', 'פתח תפסנית', 'בית']) expect(disabled(l)).toBe(true);
    expect(disabled('עצירה')).toBe(false);
    await fireEvent.press(screen.getByLabelText('עצירה'));
    expect(send).toHaveBeenCalledWith('arm:stop');
  });

  it('stop enabled when the arm is offline', async () => {
    useConnection.setState({ armOnline: false });
    await renderScreen();
    expect(disabled('עצירה')).toBe(false);
  });

  it('other-control banner take button emits control:take', async () => {
    useConnection.setState({ control: 'other' });
    await renderScreen();
    expect(screen.getByText('בשליטת מכשיר אחר')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('קח שליטה'));
    expect(send).toHaveBeenCalledWith('control:take');
  });

  it('no banner when the arm is online and controlled here', async () => {
    await renderScreen();
    expect(screen.queryByText('בשליטת מכשיר אחר')).toBeNull();
    expect(screen.queryByText('הזרוע לא מחוברת')).toBeNull();
  });

  it('offline banner shown when armOnline false', async () => {
    useConnection.setState({ armOnline: false });
    await renderScreen();
    expect(screen.getAllByText('הזרוע לא מחוברת').length).toBeGreaterThan(0);
    for (const l of ['סובב ימינה', 'סובב שמאלה', 'הרם', 'הורד', 'הושט קדימה', 'משוך אחורה', 'פתח תפסנית', 'סגור תפסנית', 'בית']) {
      expect(disabled(l)).toBe(true);
    }
  });

  it('arm going offline while holding stops the jog', async () => {
    await renderScreen();
    await fireEvent(screen.getByLabelText('סובב ימינה'), 'pressIn');
    await act(async () => useConnection.setState({ armOnline: false }));
    expect(send).toHaveBeenLastCalledWith('arm:jogStop');
    await act(async () => {
      jest.advanceTimersByTime(300);
    });
    expect(jogs()).toHaveLength(1);
  });

  it('marks the moving joint chip active', async () => {
    await renderScreen();
    await fireEvent(screen.getByLabelText('סובב ימינה'), 'pressIn');
    expect(screen.getByLabelText('בסיס: 90 מעלות')).toHaveStyle({ borderColor: '#3fd0c0' });
    expect(screen.getByLabelText('ימני: 104 מעלות')).not.toHaveStyle({ borderColor: '#3fd0c0' });
  });

  it('shows the camera as not connected by default', async () => {
    await renderScreen();
    expect(screen.getByText('המצלמה לא מחוברת')).toBeTruthy();
    expect(screen.getByText('CAM · OFF')).toBeTruthy();
  });

  it('closes the camera stream when the app goes to the background and reopens it on return', async () => {
    const handlers: ((s: string) => void)[] = []; // useHoldToJog also listens, so keep every listener
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, h: (s: string) => void) => {
      handlers.push(h);
      return { remove: jest.fn() };
    }) as never);
    setApiBase('http://192.168.1.20:3000');
    Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true, writable: true }); // the RN jest setup mocks it with a function
    useConnection.setState({ camera: { online: true, fps: 12 } });
    await renderScreen();
    expect(screen.getByTestId('webview')).toBeTruthy();
    await act(async () => handlers.forEach((h) => h('background')));
    expect(screen.queryByTestId('webview')).toBeNull();
    await act(async () => handlers.forEach((h) => h('active')));
    expect(screen.getByTestId('webview')).toBeTruthy();
    jest.restoreAllMocks();
  });
});
