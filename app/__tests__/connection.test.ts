import { io } from 'socket.io-client';
import type { ArmState } from '@shared/protocol';
import { api } from '../src/lib/api';
import { useConnection } from '../src/lib/connection';

type Handler = (...a: unknown[]) => void;
const mockSockets: MockSocket[] = [];
class MockSocket {
  handlers: Record<string, Handler> = {};
  emit = jest.fn();
  disconnect = jest.fn();
  on(ev: string, h: Handler) {
    this.handlers[ev] = h;
    return this;
  }
  fire(ev: string, ...a: unknown[]) {
    this.handlers[ev]?.(...a);
  }
}
jest.mock('socket.io-client', () => ({
  io: jest.fn(() => {
    const s = new MockSocket();
    mockSockets.push(s);
    return s;
  }),
}));
jest.mock('../src/lib/api', () => ({
  ...jest.requireActual('../src/lib/api'),
  api: { bins: jest.fn(), sortEvents: jest.fn() },
}));

const initial = useConnection.getState();
const last = () => mockSockets[mockSockets.length - 1];

beforeEach(() => {
  jest.useFakeTimers();
  mockSockets.length = 0;
  (io as jest.Mock).mockClear();
  (api.bins as jest.Mock).mockReset().mockResolvedValue([]);
  (api.sortEvents as jest.Mock).mockReset().mockResolvedValue([]);
  useConnection.setState(initial, true);
});
afterEach(() => {
  useConnection.getState().connect('');
  jest.useRealTimers();
});

describe('connection store', () => {
  it('no url gives no-server', () => {
    expect(useConnection.getState().server).toBe('no-server');
    useConnection.getState().connect('  ');
    expect(useConnection.getState().server).toBe('no-server');
    expect(io).not.toHaveBeenCalled();
  });

  it('normalises host:port to http url', () => {
    useConnection.getState().connect('192.168.1.20:3000');
    expect((io as jest.Mock).mock.calls[0][0]).toBe('http://192.168.1.20:3000');
    expect(useConnection.getState().server).toBe('connecting');
  });

  it('connect failure becomes unreachable after 5s, then connected on success', () => {
    useConnection.getState().connect('192.168.1.20:3000');
    jest.advanceTimersByTime(4999);
    expect(useConnection.getState().server).toBe('connecting');
    jest.advanceTimersByTime(1);
    expect(useConnection.getState().server).toBe('unreachable');
    last().fire('connect');
    expect(useConnection.getState().server).toBe('connected');
  });

  it('keeps only one socket', () => {
    useConnection.getState().connect('a:1');
    const first = last();
    useConnection.getState().connect('b:2');
    expect(first.disconnect).toHaveBeenCalled();
    expect(mockSockets).toHaveLength(2);
  });

  it('arm:state updates store, even while arm offline', () => {
    useConnection.getState().connect('a:1');
    const st: ArmState = { mode: 'ready', base: 90, right: 80, left: 70, gripper: 10 };
    last().fire('arm:state', st);
    expect(useConnection.getState().arm).toEqual(st);
    expect(useConnection.getState().armOnline).toBe(false);
    last().fire('arm:connection', { online: true });
    expect(useConnection.getState().armOnline).toBe(true);
  });

  it('stores control and prepends history', () => {
    useConnection.getState().connect('a:1');
    last().fire('control:status', { status: 'other' });
    expect(useConnection.getState().control).toBe('other');
    const ev = (id: number) => ({ id, wasteTypeName: 'x', binName: 'b', binColor: '#fff', createdAt: '', photoUrl: null });
    last().fire('history:new', ev(1));
    last().fire('history:new', ev(2));
    expect(useConnection.getState().history.map((h) => h.id)).toEqual([2, 1]);
  });

  it('loads bins and last 5 events on connect', async () => {
    const bins = [{ id: 1, name: 'a', color: '#fff', capacity: 5, count: 0, fillPercent: 0, slot: null }];
    (api.bins as jest.Mock).mockResolvedValue(bins);
    useConnection.getState().connect('a:1');
    last().fire('connect');
    await Promise.resolve();
    await Promise.resolve();
    expect(api.sortEvents).toHaveBeenCalledWith(5);
    expect(useConnection.getState().bins).toEqual(bins);
  });

  it('refetches bins and history on every socket connect, not only the first', async () => {
    useConnection.getState().connect('a:1');
    last().fire('connect');
    await Promise.resolve();
    await Promise.resolve();
    expect(api.bins).toHaveBeenCalledTimes(1);
    last().fire('disconnect');
    last().fire('connect');
    await Promise.resolve();
    await Promise.resolve();
    expect(api.bins).toHaveBeenCalledTimes(2);
    expect(api.sortEvents).toHaveBeenCalledTimes(2);
  });

  it('resets control to free on disconnect', () => {
    useConnection.getState().connect('a:1');
    last().fire('connect');
    last().fire('control:status', { status: 'mine' });
    expect(useConnection.getState().control).toBe('mine');
    last().fire('disconnect');
    expect(useConnection.getState().control).toBe('free');
  });

  it('measures latency from net:ping every 2s', () => {
    useConnection.getState().connect('a:1');
    last().fire('connect');
    jest.advanceTimersByTime(2000);
    const [ev, ack] = last().emit.mock.calls[0];
    expect(ev).toBe('net:ping');
    jest.advanceTimersByTime(40);
      ack();
    expect(useConnection.getState().latencyMs).toBe(40);
  });

  it('send emits only when connected', () => {
    useConnection.getState().connect('a:1');
    useConnection.getState().send('arm:stop');
    expect(last().emit).not.toHaveBeenCalled();
    last().fire('connect');
    useConnection.getState().send('arm:stop');
    expect(last().emit).toHaveBeenCalledWith('arm:stop');
  });

  it('camera:status updates camera and disconnect resets it', () => {
    useConnection.getState().connect('192.168.1.20:3000');
    last().fire('connect');
    expect(useConnection.getState().camera).toEqual({ online: false, fps: 0 });
    last().fire('camera:status', { online: true, fps: 12 });
    expect(useConnection.getState().camera).toEqual({ online: true, fps: 12 });
    last().fire('disconnect');
    expect(useConnection.getState().camera).toEqual({ online: false, fps: 0 });
  });
});

describe('machine requests', () => {
  const STATUS = { mode: 'task', phase: 'ready', armOnline: true, positionKnown: true, fault: null, run: null };
  const connected = () => {
    useConnection.getState().connect('host:3000');
    last().fire('connect');
  };

  it('re-asks once with the same request id when no answer comes', async () => {
    connected();
    const reply = useConnection.getState().startTask(3);
    await jest.advanceTimersByTimeAsync(2500);
    const starts = last().emit.mock.calls.filter((c) => c[0] === 'task:start');
    expect(starts).toHaveLength(2);
    expect(starts[0][1]).toEqual(starts[1][1]);
    starts[1][2]({ ok: true, runId: 1, duplicate: true });
    expect(await reply).toMatchObject({ ok: true });
  });

  it('two presses use two request ids', () => {
    connected();
    void useConnection.getState().startTask(3);
    void useConnection.getState().startTask(3);
    const ids = last().emit.mock.calls.filter((c) => c[0] === 'task:start').map((c) => c[1].requestId);
    expect(new Set(ids).size).toBe(2);
  });

  it('refuses locally without a server', async () => {
    expect(await useConnection.getState().startTask(3)).toMatchObject({ ok: false });
  });

  it('marks the machine state as old when updates stop or the server is lost', () => {
    connected();
    last().fire('machine:status', STATUS);
    expect(useConnection.getState().machineFresh).toBe(true);
    jest.advanceTimersByTime(3500);
    expect(useConnection.getState().machineFresh).toBe(false);
    last().fire('machine:status', STATUS);
    last().fire('disconnect');
    expect(useConnection.getState()).toMatchObject({ machineFresh: false, machine: STATUS });
  });
});
