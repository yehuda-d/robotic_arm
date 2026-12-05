import { io, type Socket } from 'socket.io-client';
import { create } from 'zustand';
import type {
  ArmLimits,
  ArmState,
  Bin,
  CameraStatus,
  ClientToServerEvents,
  ControlStatus,
  ServerToClientEvents,
  SortEventView,
} from '@shared/protocol';
import { api, normalizeServerUrl, setApiBase } from './api';

export type ServerConn = 'no-server' | 'connecting' | 'connected' | 'unreachable';

const UNREACHABLE_MS = 5000;
const PING_EVERY_MS = 2000;
const HISTORY_LIMIT = 50;
const INITIAL_HISTORY = 5;

interface ConnectionStore {
  server: ServerConn;
  armOnline: boolean;
  latencyMs: number | null;
  arm: ArmState | null;
  limits: ArmLimits | null;
  control: ControlStatus;
  camera: CameraStatus;
  bins: Bin[];
  history: SortEventView[];
  connect(url: string): void;
  send<E extends keyof ClientToServerEvents>(e: E, ...a: Parameters<ClientToServerEvents[E]>): void;
}

type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let socket: AppSocket | null = null;
let unreachableTimer: ReturnType<typeof setTimeout> | null = null;
let pingTimer: ReturnType<typeof setInterval> | null = null;

const NO_CAMERA: CameraStatus = { online: false, fps: 0 };

const clearTimers = (): void => {
  if (unreachableTimer) clearTimeout(unreachableTimer);
  if (pingTimer) clearInterval(pingTimer);
  unreachableTimer = null;
  pingTimer = null;
};

export const useConnection = create<ConnectionStore>((set, get) => {
  const armUnreachableTimer = (mine: AppSocket): void => {
    if (unreachableTimer) clearTimeout(unreachableTimer);
    unreachableTimer = setTimeout(() => {
      if (socket === mine) set({ server: 'unreachable' });
    }, UNREACHABLE_MS);
  };

  const loadInitial = (mine: AppSocket): void => {
    Promise.all([api.bins(), api.sortEvents(INITIAL_HISTORY)])
      .then(([bins, history]) => {
        if (socket === mine) set({ bins, history });
      })
      .catch(() => {
        // The realtime stream keeps bins fresh; history fills in with the next event.
      });
  };

  return {
    server: 'no-server',
    armOnline: false,
    latencyMs: null,
    arm: null,
    limits: null,
    control: 'free',
    camera: NO_CAMERA,
    bins: [],
    history: [],

    connect(input) {
      socket?.disconnect();
      socket = null;
      clearTimers();

      const url = normalizeServerUrl(input);
      if (!url) {
        set({ server: 'no-server', armOnline: false, latencyMs: null, camera: NO_CAMERA });
        return;
      }
      setApiBase(url);
      set({ server: 'connecting', armOnline: false, latencyMs: null, camera: NO_CAMERA });

      const s: AppSocket = io(url, { transports: ['websocket'], reconnection: true });
      socket = s;
      armUnreachableTimer(s);

      s.on('connect', () => {
        if (unreachableTimer) clearTimeout(unreachableTimer);
        unreachableTimer = null;
        set({ server: 'connected' });
        if (pingTimer) clearInterval(pingTimer);
        pingTimer = setInterval(() => {
          const t0 = Date.now();
          s.emit('net:ping', () => {
            if (socket === s) set({ latencyMs: Date.now() - t0 });
          });
        }, PING_EVERY_MS);
        loadInitial(s);
      });
      s.on('disconnect', () => {
        if (pingTimer) clearInterval(pingTimer);
        pingTimer = null;
        set({ server: 'connecting', armOnline: false, latencyMs: null, control: 'free', camera: NO_CAMERA });
        armUnreachableTimer(s);
      });
      s.on('arm:state', (arm) => set({ arm }));
      s.on('arm:connection', ({ online }) => set({ armOnline: online }));
      s.on('arm:limits', (limits) => set({ limits }));
      s.on('control:status', ({ status }) => set({ control: status }));
      s.on('camera:status', (camera) => set({ camera }));
      s.on('bins:update', (bins) => set({ bins }));
      s.on('history:new', (e) => set((st) => ({ history: [e, ...st.history].slice(0, HISTORY_LIMIT) })));
    },

    send(e, ...a) {
      if (get().server !== 'connected' || !socket) return;
      (socket.emit as (ev: string, ...args: unknown[]) => void)(e, ...a);
    },
  };
});
