/**
 * Acceptance tests of the task challenge (docs/challenge/acceptance-tests.md), numbered as in the assignment.
 * They run the real server over real sockets and MQTT, against the simulated arm.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import Database from 'better-sqlite3';
import mqtt from 'mqtt';
import { io as connectClient, type Socket } from 'socket.io-client';
import { startServer } from '../src/index';
import {
  TOPICS,
  type ActivityEntry,
  type ArmCommand,
  type ArmState,
  type ClientToServerEvents,
  type CommandResult,
  type MachineStatus,
  type RunView,
  type ServerToClientEvents,
  type Task,
  type TaskStep,
} from '../../shared/protocol';

jest.setTimeout(20_000);

type Server = Awaited<ReturnType<typeof startServer>>;
interface Client {
  s: Socket<ServerToClientEvents, ClientToServerEvents>;
  m: MachineStatus | null;
  arm: ArmState | null;
  rejected: Array<{ action: string; code: string }>;
  start(taskId: number, requestId?: string): Promise<CommandResult>;
  stop(): Promise<CommandResult>;
  reset(): Promise<CommandResult>;
  mode(mode: 'manual' | 'task'): Promise<CommandResult>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(what: string, cond: () => boolean, ms = 6000): Promise<void> {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error(`timeout: ${what}`);
    await sleep(15);
  }
}

let dir: string;
let server: Server;
let clients: Client[];
let watcher: { cmds: ArmCommand[]; close(): Promise<void> };
let request = 0;

const boot = () =>
  startServer({ httpPort: 0, mqttPort: 0, dbPath: path.join(dir, 'test.db'), uploadsDir: dir, armMode: 'sim', camMode: 'off' });

async function watchCommands(url: string) {
  const cmds: ArmCommand[] = [];
  const c = mqtt.connect(url);
  c.on('message', (_t, p) => cmds.push(JSON.parse(p.toString())));
  await new Promise<void>((r) => c.once('connect', () => r()));
  await c.subscribeAsync(TOPICS.cmd);
  return { cmds, close: () => c.endAsync() };
}

async function client(): Promise<Client> {
  const s: Client['s'] = connectClient(server.httpUrl, { transports: ['websocket'], forceNew: true });
  const c: Client = {
    s,
    m: null,
    arm: null,
    rejected: [],
    start: (taskId, requestId = `request-${++request}`) =>
      new Promise((r) => s.emit('task:start', { taskId, requestId }, r)),
    stop: () => new Promise((r) => s.emit('task:stop', r)),
    reset: () => new Promise((r) => s.emit('machine:reset', r)),
    mode: (mode) => new Promise((r) => s.emit('machine:mode', { mode }, r)),
  };
  s.on('machine:status', (m) => (c.m = m));
  s.on('arm:state', (a) => (c.arm = a));
  s.on('machine:rejected', (r) => c.rejected.push(r));
  clients.push(c);
  await until('client status', () => c.m !== null && c.arm !== null);
  return c;
}

const api = async <T>(p: string, init?: { method: string; body?: unknown }): Promise<{ status: number; body: T }> => {
  const res = await fetch(`${server.httpUrl}/api${p}`, {
    method: init?.method ?? 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : undefined) as T };
};
const simFault = (kind: string) => api('/sim/fault', { method: 'POST', body: { kind } });
const createTask = async (name: string, steps: TaskStep[]): Promise<Task> => {
  const r = await api<Task>('/tasks', { method: 'POST', body: { name, steps } });
  expect(r.status).toBe(201);
  return r.body;
};
const activity = async (q = 'limit=500') => (await api<ActivityEntry[]>(`/activity?${q}`)).body;
const codes = async (q?: string) => (await activity(q)).map((e) => e.code);
const moves = () => watcher.cmds.filter((c) => c.type === 'move');

/** Homes the arm and switches to task mode, as an operator would. */
async function prepare(c: Client): Promise<void> {
  c.s.emit('arm:home');
  await until('homed', () => c.m!.phase === 'ready');
  expect(await c.mode('task')).toEqual({ ok: true });
}
const SHORT: TaskStep[] = [
  { type: 'move', base: 95, speed: 'fast' },
  { type: 'grip', open: false },
  { type: 'wait', ms: 100 },
  { type: 'grip', open: true },
  { type: 'home' },
];
/** Two seconds of travel, long enough to interfere with. */
const LONG: TaskStep[] = [
  { type: 'move', base: 120, speed: 'slow' },
  { type: 'move', base: 60, speed: 'fast' },
  { type: 'home' },
];

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sortarm-acc-'));
  clients = [];
  server = await boot();
  watcher = await watchCommands(server.mqttUrl);
});
afterEach(async () => {
  clients.forEach((c) => c.s.close());
  await watcher.close();
  await server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('acceptance', () => {
  test('1: a full task runs from start to end, step by step', async () => {
    const a = await client();
    await prepare(a);
    const task = await createTask('מלאה', SHORT);
    const seen: number[] = [];
    a.s.on('machine:status', (m) => {
      if (m.phase === 'running' && m.run && seen[seen.length - 1] !== m.run.stepIndex) seen.push(m.run.stepIndex);
    });
    expect(await a.start(task.id)).toMatchObject({ ok: true });
    await until('success', () => a.m!.run?.status === 'succeeded');
    expect(seen).toEqual([0, 1, 2, 3, 4]);
    expect(a.m).toMatchObject({ phase: 'ready', positionKnown: true, fault: null, run: { stepIndex: 5, error: null } });
    expect(moves().map((m) => m.targets)).toEqual([
      { base: 95 },
      { gripper: 60 },
      { gripper: 120 },
      { base: 80, right: 90, left: 90 },
    ]);
    const run = (await api<RunView[]>('/runs')).body[0];
    expect(run).toMatchObject({ taskName: 'מלאה', status: 'succeeded' });
    expect(Date.parse(run.endedAt!)).toBeGreaterThan(Date.parse(run.startedAt));
  });

  test('2: a task is created, edited, reordered, kept after a restart and deleted, all without code', async () => {
    const task = await createTask('חדשה', SHORT);
    const steps = [SHORT[1], SHORT[0], SHORT[4]];
    const put = await api<Task>(`/tasks/${task.id}`, { method: 'PUT', body: { name: 'ערוכה', steps } });
    expect(put.body).toMatchObject({ name: 'ערוכה', steps });

    await watcher.close();
    await server.close();
    server = await boot();
    watcher = await watchCommands(server.mqttUrl);
    expect((await api<Task[]>('/tasks')).body.find((t) => t.id === task.id)).toMatchObject({ name: 'ערוכה', steps });

    const a = await client();
    await prepare(a);
    await a.start(task.id);
    await until('success', () => a.m!.run?.status === 'succeeded');

    expect((await api(`/tasks/${task.id}`, { method: 'DELETE' })).status).toBe(204);
    expect(await a.start(task.id)).toMatchObject({ ok: false, code: 'TASK_NOT_FOUND' });
  });

  test('3: two operators start different tasks at the same moment and exactly one runs', async () => {
    const a = await client();
    const b = await client();
    await prepare(a);
    const t1 = await createTask('ראשונה', LONG);
    const t2 = await createTask('שנייה', SHORT);
    const results = await Promise.all([a.start(t1.id), b.start(t2.id)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({ ok: false });
    await sleep(200);
    expect(moves()).toHaveLength(1);
    expect((await api<RunView[]>('/runs')).body).toHaveLength(1);
    // Same operator, second task: refused as well.
    expect(await a.start(t2.id)).toMatchObject({ ok: false, code: 'TASK_RUNNING' });
  });

  test('4: manual control and mode changes are refused during a task, which finishes undisturbed', async () => {
    const a = await client();
    const b = await client();
    await prepare(a);
    const task = await createTask('ארוכה', LONG);
    await a.start(task.id);
    await until('moving', () => a.arm!.mode === 'moving');
    const before = watcher.cmds.length;
    for (const c of [a, b]) {
      for (let i = 0; i < 5; i++) c.s.emit('arm:jog', { joint: 'base', dir: -1, speed: 'fast' });
      c.s.emit('arm:jogStop');
      c.s.emit('arm:grip', { open: false });
      c.s.emit('arm:home');
      expect(await c.mode('manual')).toMatchObject({ ok: false, code: 'TASK_RUNNING' });
    }
    b.s.emit('control:take');
    await sleep(100);
    expect(watcher.cmds).toHaveLength(before);
    expect(a.rejected.map((r) => [r.action, r.code])).toEqual([
      ['jog', 'TASK_RUNNING'],
      ['grip', 'TASK_RUNNING'],
      ['home', 'TASK_RUNNING'],
    ]);
    expect((await api(`/tasks/${task.id}`, { method: 'DELETE' })).status).toBe(409);
    await until('success', () => a.m!.run?.status === 'succeeded', 10_000);
  });

  test('5: the same start command sent several times runs once, even after the task ended', async () => {
    const a = await client();
    await prepare(a);
    const task = await createTask('כפולה', SHORT);
    const results = await Promise.all([1, 2, 3].map(() => a.start(task.id, 'same-request')));
    const runId = (results[0] as { runId: number }).runId;
    expect(results).toEqual([
      { ok: true, runId },
      { ok: true, runId, duplicate: true },
      { ok: true, runId, duplicate: true },
    ]);
    await until('success', () => a.m!.run?.status === 'succeeded');
    expect(await a.start(task.id, 'same-request')).toMatchObject({ duplicate: true, runId });
    await sleep(200);
    expect((await api<RunView[]>('/runs')).body).toHaveLength(1);
    expect(moves()).toHaveLength(4);
  });

  test('6: the task goes on without the app, which sees the true state when it returns', async () => {
    const a = await client();
    await prepare(a);
    const task = await createTask('ארוכה', LONG);
    await a.start(task.id);
    await until('moving', () => a.arm!.mode === 'moving');
    a.s.close();
    await sleep(300);
    expect(watcher.cmds.some((c) => c.type === 'jogStop' || c.type === 'stop')).toBe(false);
    const back = await client();
    expect(back.m).toMatchObject({ phase: 'running', mode: 'task', run: { taskName: 'ארוכה', status: 'running' } });
    await until('success', () => back.m!.run?.status === 'succeeded', 10_000);
    expect(await codes('kind=comm')).toContain('APP_DISCONNECTED');
  });

  test('7: a stop halts the motion in place, drops the remaining steps and needs a reset', async () => {
    const a = await client();
    const b = await client();
    await prepare(a);
    const task = await createTask('ארוכה', LONG);
    await a.start(task.id);
    await until('under way', () => (a.arm!.base ?? 0) > 85);
    expect(await b.stop()).toMatchObject({ ok: true }); // any operator may stop
    await until('stopped', () => a.m!.phase === 'stopped', 1500);
    const at = a.arm!.base!;
    expect(a.arm!.mode).toBe('ready'); // still holding, not released
    expect(at).toBeLessThan(119);
    await sleep(500);
    expect(a.arm!.base).toBe(at);
    expect(moves()).toHaveLength(1);
    expect(a.m!.run).toMatchObject({ status: 'stopped', stepIndex: 0 });

    expect(await a.start(task.id)).toMatchObject({ ok: false, code: 'MACHINE_FAULT' });
    expect(await a.reset()).toEqual({ ok: true });
    await until('ready', () => a.m!.phase === 'ready');
    const next = await createTask('אחרי עצירה', SHORT);
    expect(await a.start(next.id)).toMatchObject({ ok: true });
    await until('success', () => a.m!.run?.status === 'succeeded');
  });

  test('8: an illegal action is refused on save, and again on start if it got into the database', async () => {
    const a = await client();
    await prepare(a);
    const bad = (steps: unknown) => api<{ error: string }>('/tasks', { method: 'POST', body: { name: 'רעה', steps } });
    const outOfRange = await bad([{ type: 'move', left: 170, speed: 'slow' }]);
    expect(outOfRange).toMatchObject({ status: 400, body: { error: expect.stringContaining('מחוץ לטווח') } });
    expect((await bad([{ type: 'move', speed: 'slow' }])).status).toBe(400);
    expect((await bad([{ type: 'explode' }])).status).toBe(400);
    expect((await bad([{ type: 'wait', ms: 999_999 }])).status).toBe(400);
    expect((await bad([])).status).toBe(400);

    const ok = await createTask('תקינה', SHORT);
    const db = new Database(path.join(dir, 'test.db'));
    db.prepare('UPDATE tasks SET steps = ? WHERE id = ?').run(
      JSON.stringify([{ type: 'home' }, { type: 'move', left: 170, speed: 'slow' }]),
      ok.id,
    );
    db.close();
    expect(await a.start(ok.id)).toMatchObject({ ok: false, code: 'ILLEGAL_STEP' });
    await sleep(150);
    expect(moves()).toHaveLength(0); // not even the legal first step
    expect(a.m!.phase).toBe('ready');
  });

  test('9: losing the controller fails the task, and nothing moves again by itself', async () => {
    const a = await client();
    await prepare(a);
    const task = await createTask('ארוכה', LONG);
    await a.start(task.id);
    await until('moving', () => a.arm!.mode === 'moving');
    await simFault('disconnect');
    await until('fault', () => a.m!.phase === 'fault');
    expect(a.m).toMatchObject({ armOnline: false, positionKnown: false, fault: { code: 'ARM_DISCONNECTED' }, run: { status: 'failed' } });
    expect(await a.reset()).toMatchObject({ ok: false, code: 'ARM_OFFLINE' });

    const sent = watcher.cmds.length;
    await simFault('reconnect');
    await until('back online', () => a.m!.armOnline);
    await sleep(500);
    expect(watcher.cmds).toHaveLength(sent);
    expect(a.m!.phase).toBe('fault');
    expect(a.arm!.mode).toBe('released');

    expect(await a.reset()).toEqual({ ok: true });
    await until('needs home', () => a.m!.phase === 'needsHome');
    expect(await a.start(task.id)).toMatchObject({ ok: false, code: 'NEEDS_HOME' });
    a.s.emit('arm:home');
    await until('ready', () => a.m!.phase === 'ready');
    expect(await a.start(task.id)).toMatchObject({ ok: true });
  });

  test('10: the log alone tells the story of a failure', async () => {
    const a = await client();
    await prepare(a);
    const task = await createTask('לחקירה', LONG);
    const r = (await a.start(task.id)) as { runId: number };
    await until('moving', () => a.arm!.mode === 'moving');
    a.s.emit('arm:jog', { joint: 'base', dir: 1, speed: 'slow' });
    await until('refused', () => a.rejected.length > 0);
    await simFault('disconnect');
    await until('fault', () => a.m!.phase === 'fault');
    const log = (await activity(`runId=${r.runId}`)).reverse();
    expect(log.map((e) => e.code)).toEqual(['TASK_STARTED', 'STEP_STARTED', 'TASK_RUNNING', 'ARM_OFFLINE', 'ARM_DISCONNECTED']);
    const fault = log[4];
    expect(fault).toMatchObject({ level: 'error', kind: 'fault', stepIndex: 0 });
    expect(fault.data).toMatchObject({ arm: { base: expect.any(Number) }, command: { targets: { base: 120 } } });
    const problems = await activity('problems=1');
    expect(problems.every((e) => e.level !== 'info')).toBe(true);
  });
});

describe('additional risks', () => {
  test('no answer: the command is re-sent once with the same id, then the task fails', async () => {
    const a = await client();
    await prepare(a);
    const task = await createTask('ללא תשובה', LONG);
    await simFault('mute');
    await a.start(task.id);
    await until('fault', () => a.m!.phase === 'fault');
    expect(a.m!.fault!.code).toBe('NO_ACK');
    const ids = moves().map((m) => m.id);
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
  });

  test('a silent arm is reported as not up to date even without a task', async () => {
    const a = await client();
    await prepare(a);
    await simFault('mute');
    await until('stale', () => a.m!.phase === 'offline' && !a.m!.armOnline);
    expect(await codes()).toContain('STATE_STALE');
    await simFault('unmute');
    await until('fresh', () => a.m!.armOnline);
    expect(a.m!.phase).toBe('needsHome');
  });

  test('an unconfirmed stop ends in a fault, not in "stopped"', async () => {
    const a = await client();
    await prepare(a);
    const task = await createTask('עצירה ללא אישור', LONG);
    await a.start(task.id);
    await until('moving', () => a.arm!.mode === 'moving');
    await simFault('mute');
    await a.stop();
    await until('fault', () => a.m!.phase === 'fault');
    expect(a.m!.fault!.code).toBe('STOP_UNCONFIRMED');
    expect(watcher.cmds[watcher.cmds.length - 1].type).toBe('stop');
  });

  test('the red button during a task releases the motors and requires homing', async () => {
    const a = await client();
    await prepare(a);
    const task = await createTask('חירום', LONG);
    await a.start(task.id);
    await until('moving', () => a.arm!.mode === 'moving');
    a.s.emit('arm:stop');
    await until('released', () => a.arm!.mode === 'released' && a.m!.phase === 'stopped');
    expect(a.m).toMatchObject({ positionKnown: false, run: { status: 'stopped', error: { code: 'EMERGENCY_STOP' } } });
    await a.reset();
    await until('needs home', () => a.m!.phase === 'needsHome');
  });

  test('a server restart in the middle of a task marks it interrupted and does not resume it', async () => {
    const a = await client();
    await prepare(a);
    const task = await createTask('נקטעה', LONG);
    await a.start(task.id);
    await until('moving', () => a.arm!.mode === 'moving');
    a.s.close();
    await watcher.close();
    // A crash leaves the run open in the database; a clean close must not hide that.
    await server.close();
    server = await boot();
    watcher = await watchCommands(server.mqttUrl);
    const b = await client();
    expect(b.m).toMatchObject({ mode: 'manual', phase: 'fault', fault: { code: 'SERVER_RESTART' }, run: { status: 'interrupted' } });
    await sleep(400);
    expect(watcher.cmds).toHaveLength(0);
  });

  test('tasks are refused in manual mode, and jogging is refused in task mode', async () => {
    const a = await client();
    const task = await createTask('מצבים', SHORT);
    a.s.emit('arm:home');
    await until('ready', () => a.m!.phase === 'ready');
    expect(await a.start(task.id)).toMatchObject({ ok: false, code: 'WRONG_MODE' });
    await a.mode('task');
    a.s.emit('arm:jog', { joint: 'base', dir: 1, speed: 'slow' });
    await until('refused', () => a.rejected.length > 0);
    expect(a.rejected[0].code).toBe('WRONG_MODE');
  });

  test('malformed requests are answered and do not crash the server', async () => {
    const a = await client();
    const raw = a.s as unknown as { emit(e: string, ...x: unknown[]): void };
    raw.emit('task:start');
    raw.emit('task:stop');
    raw.emit('machine:mode', { mode: 'turbo' });
    expect(await a.start(1.5)).toMatchObject({ ok: false, code: 'BAD_REQUEST' });
    expect((await api('/machine')).status).toBe(200);
  });
});
