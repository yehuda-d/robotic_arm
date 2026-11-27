import { act, renderHook } from '@testing-library/react-native';
import { AppState } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useConnection } from '../src/lib/connection';
import { useHoldToJog } from '../src/lib/useHoldToJog';

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light' },
}));

const send = jest.fn();
let appStateHandler: (s: string) => void = () => {};

beforeEach(() => {
  jest.useFakeTimers();
  send.mockClear();
  (Haptics.impactAsync as jest.Mock).mockClear();
  useConnection.setState({
    send: send as never,
    armOnline: true,
    control: 'mine',
    arm: { mode: 'ready', base: 0, right: 0, left: 0, gripper: 0 },
  });
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, h: (s: string) => void) => {
    appStateHandler = h;
    return { remove: jest.fn() };
  }) as never);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const jogs = () => send.mock.calls.filter((c) => c[0] === 'arm:jog');
const stops = () => send.mock.calls.filter((c) => c[0] === 'arm:jogStop');

describe('useHoldToJog', () => {
  it('holding sends jog every 100ms', async () => {
    const { result } = await renderHook(() => useHoldToJog('base', 1, 'normal'));
    await act(async () => result.current.onPressIn());
    await act(async () => {
      jest.advanceTimersByTime(350);
    });
    expect(jogs()).toHaveLength(4);
    expect(jogs()[0]).toEqual(['arm:jog', { joint: 'base', dir: 1, speed: 'normal' }]);
    expect(result.current.active).toBe(true);
    expect(Haptics.impactAsync).toHaveBeenCalledWith('light');
  });

  it('release sends one jogStop', async () => {
    const { result } = await renderHook(() => useHoldToJog('base', -1, 'slow'));
    await act(async () => result.current.onPressIn());
    await act(async () => result.current.onPressOut());
    await act(async () => result.current.onPressOut());
    await act(async () => {
      jest.advanceTimersByTime(500);
    });
    expect(stops()).toHaveLength(1);
    expect(jogs()).toHaveLength(1);
    expect(result.current.active).toBe(false);
  });

  it('app going to background while held sends jogStop', async () => {
    const { result } = await renderHook(() => useHoldToJog('right', 1, 'fast'));
    await act(async () => result.current.onPressIn());
    await act(async () => appStateHandler('background'));
    expect(stops()).toHaveLength(1);
    await act(async () => {
      jest.advanceTimersByTime(300);
    });
    expect(jogs()).toHaveLength(1);
  });

  it('app going inactive while held sends jogStop', async () => {
    const { result } = await renderHook(() => useHoldToJog('base', 1, 'normal'));
    await act(async () => result.current.onPressIn());
    await act(async () => appStateHandler('inactive'));
    expect(stops()).toHaveLength(1);
    expect(result.current.active).toBe(false);
    await act(async () => {
      jest.advanceTimersByTime(300);
    });
    expect(jogs()).toHaveLength(1);
  });

  it('changing speed while held takes effect on the next tick', async () => {
    const { result, rerender } = await renderHook(
      ({ speed }: { speed: 'slow' | 'normal' | 'fast' }) => useHoldToJog('base', 1, speed),
      { initialProps: { speed: 'normal' as const } },
    );
    await act(async () => result.current.onPressIn());
    await rerender({ speed: 'fast' });
    await act(async () => {
      jest.advanceTimersByTime(100);
    });
    expect(jogs()).toHaveLength(2);
    expect(jogs()[0]).toEqual(['arm:jog', { joint: 'base', dir: 1, speed: 'normal' }]);
    expect(jogs()[1]).toEqual(['arm:jog', { joint: 'base', dir: 1, speed: 'fast' }]);
    expect(stops()).toHaveLength(0);
  });

  it('unmount while held sends jogStop', async () => {
    const { result, unmount } = await renderHook(() => useHoldToJog('left', 1, 'normal'));
    await act(async () => result.current.onPressIn());
    await unmount();
    expect(stops()).toHaveLength(1);
  });

  it.each([
    ['other has control', { control: 'other' as const }],
    ['arm offline', { armOnline: false }],
    ['arm released', { arm: { mode: 'released' as const, base: 0, right: 0, left: 0, gripper: 0 } }],
  ])('does nothing when %s', async (_n, patch) => {
    useConnection.setState(patch);
    const { result } = await renderHook(() => useHoldToJog('base', 1, 'normal'));
    await act(async () => result.current.onPressIn());
    await act(async () => result.current.onPressOut());
    expect(send).not.toHaveBeenCalled();
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
    expect(result.current.active).toBe(false);
  });
});
