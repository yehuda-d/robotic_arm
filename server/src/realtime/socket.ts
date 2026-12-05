import type { Server } from 'socket.io';
import { z } from 'zod';
import type { ArmGateway } from '../arm/armGateway';
import type { CameraHub } from '../camera/cameraHub';
import type { ControlLock } from '../control/controlLock';
import type {
  ArmCommand,
  ClientToServerEvents,
  ServerToClientEvents,
} from '../../../shared/protocol';

const jogSchema = z.object({
  joint: z.enum(['base', 'right', 'left']),
  dir: z.union([z.literal(1), z.literal(-1)]),
  speed: z.enum(['slow', 'normal', 'fast']),
});
const gripSchema = z.object({ open: z.boolean() });

type IO = Server<ClientToServerEvents, ServerToClientEvents>;

export function attachSocket(io: IO, gw: ArmGateway, lock: ControlLock, camera?: CameraHub): void {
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

  io.on('connection', (socket) => {
    const id = socket.id;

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

    /** Motion command: gated on arm availability, then on holding the control lock. */
    const motion = (cmd: ArmCommand, opts: { needsPowered?: boolean; needsOnline?: boolean } = {}): void => {
      if (opts.needsOnline && !gw.online) return;
      if (opts.needsPowered && gw.lastState?.mode === 'released') return;
      const before = lock.holder;
      if (!lock.tryClaim(id)) return;
      if (lock.holder !== before) broadcastControl();
      gw.send(cmd);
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
        motion({ type: 'jog', ...j.data }, { needsOnline: true, needsPowered: true });
      }),
    );
    socket.on(
      'arm:jogStop',
      safe('arm:jogStop', () => {
        if (lock.holder === id) gw.send({ type: 'jogStop' });
      }),
    );
    socket.on(
      'arm:grip',
      safe('arm:grip', (raw: unknown) => {
        const g = gripSchema.safeParse(raw);
        if (!g.success) return warnOnce('arm:grip');
        motion({ type: 'grip', open: g.data.open }, { needsOnline: true, needsPowered: true });
      }),
    );
    socket.on('arm:home', safe('arm:home', () => motion({ type: 'home' }, { needsOnline: true })));
    socket.on('arm:stop', safe('arm:stop', () => gw.send({ type: 'stop' })));
    socket.on(
      'control:take',
      safe('control:take', () => {
        if (lock.holder !== null && lock.holder !== id) gw.send({ type: 'jogStop' });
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
        if (lock.holder !== id) return;
        lock.release(id);
        gw.send({ type: 'jogStop' });
        broadcastControl();
      }),
    );
  });
}
