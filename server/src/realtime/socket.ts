import type { Server } from 'socket.io';
import { DEFAULT_LIMITS } from '../config';
import type { ArmGateway } from '../arm/armGateway';
import type { ControlLock } from '../control/controlLock';
import type {
  ArmCommand,
  ArmLimits,
  ClientToServerEvents,
  ServerToClientEvents,
} from '../../../shared/protocol';

type IO = Server<ClientToServerEvents, ServerToClientEvents>;

export function attachSocket(io: IO, gw: ArmGateway, lock: ControlLock): void {
  let limits: ArmLimits = DEFAULT_LIMITS;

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
  gw.on('limits', (l: ArmLimits) => {
    limits = l;
    io.emit('arm:limits', l);
  });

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
    socket.emit('arm:limits', limits);
    socket.emit('control:status', { status: lock.statusFor(id) });

    /** Motion command: gated on arm availability, then on holding the control lock. */
    const motion = (cmd: ArmCommand, opts: { needsPowered?: boolean; needsOnline?: boolean } = {}): void => {
      if (opts.needsOnline && !gw.online) return;
      if (opts.needsPowered && gw.lastState?.mode === 'released') return;
      const before = lock.holder;
      if (!lock.tryClaim(id)) return;
      if (lock.holder !== before) broadcastControl();
      gw.send(cmd);
    };

    socket.on('arm:jog', (j) =>
      motion({ type: 'jog', joint: j.joint, dir: j.dir, speed: j.speed }, { needsOnline: true, needsPowered: true }),
    );
    socket.on('arm:jogStop', () => motion({ type: 'jogStop' }));
    socket.on('arm:grip', (g) => motion({ type: 'grip', open: g.open }, { needsOnline: true, needsPowered: true }));
    socket.on('arm:home', () => motion({ type: 'home' }, { needsOnline: true }));
    socket.on('arm:stop', () => gw.send({ type: 'stop' }));
    socket.on('control:take', () => {
      lock.take(id);
      broadcastControl();
    });
    socket.on('net:ping', (ack) => {
      if (typeof ack === 'function') ack();
    });
    socket.on('disconnect', () => {
      if (lock.holder !== id) return;
      lock.release(id);
      gw.send({ type: 'jogStop' });
      broadcastControl();
    });
  });
}
