import fs from 'fs';
import os from 'os';
import path from 'path';
import { io as connectClient, type Socket } from 'socket.io-client';
import { startServer } from '../src/index';
import type {
  ArmState,
  Bin,
  ClientToServerEvents,
  ControlStatus,
  ServerToClientEvents,
  SortEventView,
} from '../../shared/protocol';

type Client = Socket<ServerToClientEvents, ClientToServerEvents> & {
  state: ArmState | null;
  online: boolean | null;
  control: ControlStatus | null;
  bins: Bin[][];
  events: SortEventView[];
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(cond: () => boolean, ms = 4000): Promise<void> {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error('timeout waiting for condition');
    await sleep(20);
  }
}

describe('realtime layer e2e', () => {
  let server: Awaited<ReturnType<typeof startServer>>;
  let uploadsDir: string;
  const clients: Client[] = [];

  function newClient(): Client {
    const c = connectClient(server.httpUrl, { transports: ['websocket'] }) as Client;
    c.state = null;
    c.online = null;
    c.control = null;
    c.bins = [];
    c.events = [];
    c.on('arm:state', (s) => (c.state = s));
    c.on('arm:connection', (m) => (c.online = m.online));
    c.on('control:status', (m) => (c.control = m.status));
    c.on('bins:update', (b) => c.bins.push(b));
    c.on('history:new', (e) => c.events.push(e));
    clients.push(c);
    return c;
  }

  beforeAll(async () => {
    uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sortarm-up-'));
    server = await startServer({ httpPort: 0, mqttPort: 0, dbPath: ':memory:', uploadsDir, armMode: 'sim' });
  });

  afterEach(() => {
    while (clients.length) clients.pop()!.close();
  });

  afterAll(async () => {
    await server.close();
    fs.rmSync(uploadsDir, { recursive: true, force: true });
  });

  test('client receives initial state and connection online', async () => {
    const a = newClient();
    await until(() => a.online === true && a.state !== null && a.control !== null);
    expect(a.state!.mode).toBe('released');
    expect(a.control).toBe('free');
  });

  test('A home then jog moves arm; B jog is ignored and B sees control:status other', async () => {
    const a = newClient();
    const b = newClient();
    await until(() => a.online === true && b.online === true && b.control !== null);
    a.emit('arm:home');
    await until(() => a.state?.mode === 'ready' || a.state?.mode === 'moving');
    await until(() => b.control === 'other' && a.control === 'mine');
    await until(() => a.state?.mode === 'ready');
    const before = a.state!.base!;
    a.emit('arm:jog', { joint: 'base', dir: 1, speed: 'fast' });
    await until(() => a.state!.base! > before + 1);
    const bSees = b.state!.base!;
    b.emit('arm:jog', { joint: 'base', dir: -1, speed: 'fast' });
    await sleep(300);
    expect(b.state!.base!).toBeGreaterThanOrEqual(bSees);
    a.emit('arm:jogStop');
    await sleep(250);
  });

  test('B stop releases the arm even without control', async () => {
    const a = newClient();
    const b = newClient();
    await until(() => a.online === true && b.online === true);
    a.emit('arm:home');
    await until(() => a.state?.mode === 'ready');
    await until(() => b.control === 'other');
    b.emit('arm:stop');
    await until(() => a.state?.mode === 'released');
  });

  test('B take gives B control', async () => {
    const a = newClient();
    const b = newClient();
    await until(() => a.online === true && b.online === true);
    a.emit('arm:home');
    await until(() => a.control === 'mine' && b.control === 'other');
    b.emit('control:take');
    await until(() => b.control === 'mine' && a.control === 'other');
  });

  test('A disconnect while jogging stops the motion within 400ms', async () => {
    const a = newClient();
    const b = newClient();
    await until(() => a.online === true && b.online === true);
    a.emit('arm:home');
    await until(() => a.state?.mode === 'ready');
    a.emit('arm:jog', { joint: 'base', dir: 1, speed: 'fast' });
    await until(() => b.state?.mode === 'moving');
    a.close();
    await until(() => b.state?.mode === 'ready', 400);
    await until(() => b.control === 'free');
    const pos = b.state!.base;
    await sleep(300);
    expect(b.state!.base).toBe(pos);
  });

  test('simulate via REST broadcasts bins:update and history:new', async () => {
    const a = newClient();
    await until(() => a.online === true);
    const res = await fetch(`${server.httpUrl}/api/sort-events/simulate`, { method: 'POST' });
    expect(res.status).toBe(201);
    await until(() => a.bins.length > 0 && a.events.length > 0);
    expect(a.events[0].wasteTypeName).toBeTruthy();
  });

  test('net:ping acks immediately', async () => {
    const a = newClient();
    await until(() => a.connected);
    await new Promise<void>((resolve) => a.emit('net:ping', resolve));
  });
});
