import { io, type Socket } from 'socket.io-client';
import { create } from 'zustand';
import {
  MACHINE_STALE_MS,
  type ActivityEntry,
  type ArmLimits,
  type ArmState,
  type Bin,
  type CameraStatus,
  type ClientToServerEvents,
  type CommandResult,
  type ControlStatus,
  type MachineMode,
  type MachineStatus,
  type ServerToClientEvents,
  type SortEventView,
} from '@shared/protocol';
import { api, normalizeServerUrl, setApiBase } from './api';

export type ServerConn = 'no-server' | 'connecting' | 'connected' | 'unreachable';

const UNREACHABLE_MS = 5000;
const PING_EVERY_MS = 2000;
const HISTORY_LIMIT = 50;
const INITIAL_HISTORY = 5;
const REPLY_TIMEOUT_MS = 2500;
const REJECTION_SHOWN_MS = 4000;

/** The server's answer, or a local failure when none arrived. */
export type Reply = { ok: true } | { ok: false; message: string };
const NO_SERVER: Reply = { ok: false, message: 'אין חיבור לשרת' };
const NO_REPLY: Reply = { ok: false, message: 'לא התקבלה תשובה מהשרת. בדקו את מצב המכונה לפני ניסיון נוסף.' };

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
  /** Last known machine state; trust it only while machineFresh is true. */
  machine: MachineStatus | null;
  machineFresh: boolean;
  /** Why the server refused the last manual command; clears itself after a few seconds. */
  rejection: string | null;
  lastActivity: ActivityEntry | null;
  /** Grows whenever someone changes the task list. */
  tasksVersion: number;
  startTask(taskId: number): Promise<Reply>;
  stopTask(): Promise<Reply>;
  resetMachine(): Promise<Reply>;
  setMode(mode: MachineMode): Promise<Reply>;
  connect(url: string): void;
  send<E extends keyof ClientToServerEvents>(e: E, ...a: Parameters<ClientToServerEvents[E]>): void;
}

type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let socket: AppSocket | null = null;
let unreachableTimer: ReturnType<typeof setTimeout> | null = null;
let pingTimer: ReturnType<typeof setInterval> | null = null;
let staleTimer: ReturnType<typeof setTimeout> | null = null;
let rejectionTimer: ReturnType<typeof setTimeout> | null = null;

const NO_CAMERA: CameraStatus = { online: false, fps: 0 };

const clearTimers = (): void => {
  if (unreachableTimer) clearTimeout(unreachableTimer);
  if (pingTimer) clearInterval(pingTimer);
  if (staleTimer) clearTimeout(staleTimer);
  if (rejectionTimer) clearTimeout(rejectionTimer);
  unreachableTimer = null;
  pingTimer = null;
  staleTimer = null;
  rejectionTimer = null;
};

const newRequestId = (): string =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 12)}`;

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

  /** Sends a request and waits for its answer; null when none came in time. */
  const ask = (event: string, ...args: unknown[]): Promise<Reply | null> => {
    const s = socket;
    if (get().server !== 'connected' || !s) return Promise.resolve(NO_SERVER);
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(null), REPLY_TIMEOUT_MS);
      (s.emit as (ev: string, ...a: unknown[]) => void)(event, ...args, (r: CommandResult) => {
        clearTimeout(timer);
        resolve(r);
      });
    });
  };

  return {
    machine: null,
    machineFresh: false,
    rejection: null,
    lastActivity: null,
    tasksVersion: 0,
    async startTask(taskId) {
      // One id per press: if the answer got lost, asking again cannot start the task twice.
      const req = { taskId, requestId: newRequestId() };
      return (await ask('task:start', req)) ?? (await ask('task:start', req)) ?? NO_REPLY;
    },
    stopTask: async () => (await ask('task:stop')) ?? (await ask('task:stop')) ?? NO_REPLY,
    resetMachine: async () => (await ask('machine:reset')) ?? NO_REPLY,
    setMode: async (mode) => (await ask('machine:mode', { mode })) ?? NO_REPLY,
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
        set({ server: 'no-server', armOnline: false, latencyMs: null, camera: NO_CAMERA, machine: null, machineFresh: false });
        return;
      }
      setApiBase(url);
      set({ server: 'connecting', armOnline: false, latencyMs: null, camera: NO_CAMERA, machine: null, machineFresh: false });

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
        set({ server: 'connecting', armOnline: false, latencyMs: null, control: 'free', camera: NO_CAMERA, machineFresh: false });
        armUnreachableTimer(s);
      });
      s.on('arm:state', (arm) => set({ arm }));
      s.on('arm:connection', ({ online }) => set({ armOnline: online }));
      s.on('arm:limits', (limits) => set({ limits }));
      s.on('control:status', ({ status }) => set({ control: status }));
      s.on('camera:status', (camera) => set({ camera }));
      s.on('machine:status', (machine) => {
        if (staleTimer) clearTimeout(staleTimer);
        staleTimer = setTimeout(() => set({ machineFresh: false }), MACHINE_STALE_MS);
        set({ machine, machineFresh: true });
      });
      s.on('machine:rejected', ({ message }) => {
        if (rejectionTimer) clearTimeout(rejectionTimer);
        rejectionTimer = setTimeout(() => set({ rejection: null }), REJECTION_SHOWN_MS);
        set({ rejection: message });
      });
      s.on('activity:new', (lastActivity) => set({ lastActivity }));
      s.on('tasks:changed', () => set((st) => ({ tasksVersion: st.tasksVersion + 1 })));
      s.on('bins:update', (bins) => set({ bins }));
      s.on('history:new', (e) => set((st) => ({ history: [e, ...st.history].slice(0, HISTORY_LIMIT) })));
    },

    send(e, ...a) {
      if (get().server !== 'connected' || !socket) return;
      (socket.emit as (ev: string, ...args: unknown[]) => void)(e, ...a);
    },
  };
});
