import type { Server } from 'socket.io';
import { z } from 'zod';
import type { ArmGateway } from '../arm/armGateway';
import type { CameraHub } from '../camera/cameraHub';
import type { ControlLock } from '../control/controlLock';
import type { Machine } from '../machine/machine';
import type {
  ArmCommand,
  ClientToServerEvents,
  CommandResult,
  RejectCode,
  ServerToClientEvents,
} from '../../../shared/protocol';

const jogSchema = z.object({
  joint: z.enum(['base', 'right', 'left']),
  dir: z.union([z.literal(1), z.literal(-1)]),
  speed: z.enum(['slow', 'normal', 'fast']),
});
const gripSchema = z.object({ open: z.boolean() });
const startSchema = z.object({ taskId: z.number().int(), requestId: z.string().min(8).max(100) });
const modeSchema = z.object({ mode: z.enum(['manual', 'task']) });
const ACTION: Record<'jog' | 'grip' | 'home', string> = { jog: 'תנועה ידנית', grip: 'הפעלת תפסנית', home: 'חזרה לעמידת הבסיס' };
/** A held arrow repeats 10 times a second; report the same refusal at most this often. */
const REJECT_REPEAT_MS = 2000;

type IO = Server<ClientToServerEvents, ServerToClientEvents>;

export function attachSocket(io: IO, gw: ArmGateway, lock: ControlLock, machine: Machine, camera?: CameraHub): void {
  const broadcastControl = (): void => {
    for (const [id, s] of io.sockets.sockets) s.emit('control:status', { status: lock.statusFor(id) });
  };

  /** Never present a retained state as live while the arm is offline. */
  gw.on('state', (state) => {
    if (gw.online) io.emit('arm:state', state);
  });
  gw.on('connection', ({ online }) => {
    io.emit('arm:connection', { online });
    if (online && gw.lastState) io.emit('arm:state', gw.lastState);
  });
  gw.on('limits', (l) => io.emit('arm:limits', l));
  camera?.on('status', (c) => io.emit('camera:status', c));
  machine.on('status', (s) => io.emit('machine:status', s));
  machine.on('activity', (e) => io.emit('activity:new', e));

  io.on('connection', (socket) => {
    const id = socket.id;
    const actor = `מכשיר ${id.slice(0, 6)}`;
    machine.log({ kind: 'comm', code: 'APP_CONNECTED', message: 'אפליקציה התחברה לשרת', actor });

    // Online: state then connection. Offline: connection first so the app greys the last state out.
    if (gw.online) {
      if (gw.lastState) socket.emit('arm:state', gw.lastState);
      socket.emit('arm:connection', { online: true });
    } else {
      socket.emit('arm:connection', { online: false });
      if (gw.lastState) socket.emit('arm:state', gw.lastState);
    }
    if (gw.lastLimits) socket.emit('arm:limits', gw.lastLimits);
    socket.emit('control:status', { status: lock.statusFor(id) });
    if (camera) socket.emit('camera:status', camera.status);
    socket.emit('machine:status', machine.status);

    const claim = (): boolean => {
      const before = lock.holder;
      if (!lock.tryClaim(id)) return false;
      if (lock.holder !== before) broadcastControl();
      return true;
    };

    const lastReject = new Map<string, number>();
    const refuse = (cmd: 'jog' | 'grip' | 'home', code: RejectCode): void => {
      const key = `${cmd}:${code}`;
      if (Date.now() - (lastReject.get(key) ?? 0) < REJECT_REPEAT_MS) return;
      lastReject.set(key, Date.now());
      const { message } = machine.reject(ACTION[cmd], code, actor);
      socket.emit('machine:rejected', { action: cmd, code, message });
    };

    /** Manual motion: gated on the machine state, then on holding the control lock. */
    const motion = (cmd: Extract<ArmCommand, { type: 'jog' | 'grip' | 'home' }>): void => {
      const block = machine.manualBlock(cmd.type);
      if (block) return refuse(cmd.type, block);
      if (!claim()) return refuse(cmd.type, 'NOT_IN_CONTROL');
      if (gw.send(cmd)) machine.manualSent(cmd.type);
    };

    /** Runs a request and answers it, even when it is malformed. */
    const answer = (ack: unknown, fn: () => CommandResult): void => {
      const result = fn();
      if (typeof ack === 'function') ack(result);
    };

    let warned = false;
    const warnOnce = (what: string): void => {
      if (warned) return;
      warned = true;
      console.warn(`[socket] dropped malformed ${what} from ${id}`);
    };
    /** No handler may throw out of Socket.IO: that would crash the process. */
    const safe =
      <A extends unknown[]>(name: string, fn: (...args: A) => void) =>
      (...args: A): void => {
        try {
          fn(...args);
        } catch (err) {
          warnOnce(`${name} (${(err as Error).message})`);
        }
      };

    socket.on(
      'arm:jog',
      safe('arm:jog', (raw: unknown) => {
        const j = jogSchema.safeParse(raw);
        if (!j.success) return warnOnce('arm:jog');
        motion({ type: 'jog', ...j.data });
      }),
    );
    socket.on(
      'arm:jogStop',
      safe('arm:jogStop', () => {
        // A late release of an arrow must never halt a running task.
        if (lock.holder === id && !machine.taskActive) gw.send({ type: 'jogStop' });
      }),
    );
    socket.on(
      'arm:grip',
      safe('arm:grip', (raw: unknown) => {
        const g = gripSchema.safeParse(raw);
        if (!g.success) return warnOnce('arm:grip');
        motion({ type: 'grip', open: g.data.open });
      }),
    );
    socket.on('arm:home', safe('arm:home', () => motion({ type: 'home' })));
    socket.on('arm:stop', safe('arm:stop', () => machine.emergencyStop(actor)));
    socket.on(
      'task:start',
      safe('task:start', (raw: unknown, ack: unknown) =>
        answer(ack, () => {
          const r = startSchema.safeParse(raw);
          return r.success ? machine.start(r.data, actor, claim) : machine.reject('הפעלת משימה', 'BAD_REQUEST', actor);
        }),
      ),
    );
    // Stopping is open to every operator, like the stop button.
    socket.on('task:stop', safe('task:stop', (ack: unknown) => answer(ack, () => machine.stop(actor))));
    socket.on('machine:reset', safe('machine:reset', (ack: unknown) => answer(ack, () => machine.reset(actor, claim))));
    socket.on(
      'machine:mode',
      safe('machine:mode', (raw: unknown, ack: unknown) =>
        answer(ack, () => {
          const m = modeSchema.safeParse(raw);
          return m.success ? machine.setMode(m.data.mode, actor, claim) : machine.reject('החלפת מצב עבודה', 'BAD_REQUEST', actor);
        }),
      ),
    );
    socket.on(
      'control:take',
      safe('control:take', () => {
        if (lock.holder !== null && lock.holder !== id && !machine.taskActive) gw.send({ type: 'jogStop' });
        lock.take(id);
        broadcastControl();
      }),
    );
    socket.on(
      'net:ping',
      safe('net:ping', (ack: unknown) => {
        if (typeof ack === 'function') ack();
      }),
    );
    socket.on(
      'disconnect',
      safe('disconnect', () => {
        const running = machine.taskActive;
        machine.log({
          kind: 'comm',
          level: running ? 'warn' : 'info',
          code: 'APP_DISCONNECTED',
          message: running ? 'אפליקציה התנתקה. המשימה ממשיכה בשרת.' : 'אפליקציה התנתקה',
          actor,
        });
        if (lock.holder !== id) return;
        lock.release(id);
        // The task belongs to the server, so losing the app does not stop it. Manual motion does stop.
        if (!running) gw.send({ type: 'jogStop' });
        broadcastControl();
      }),
    );
  });
}
