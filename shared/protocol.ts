export type JointName = 'base' | 'right' | 'left' | 'gripper';
export type JogJoint = Exclude<JointName, 'gripper'>;
export type ArmMode = 'released' | 'ready' | 'moving';
export type Speed = 'slow' | 'normal' | 'fast';
export const SPEED_DEG_PER_SEC: Record<Speed, number> = { slow: 20, normal: 45, fast: 70 };
export const JOG_REFRESH_MS = 100,
  JOG_DEADMAN_MS = 300,
  PING_MS = 200,
  PING_TIMEOUT_MS = 600;

/** Receipt for a `move` command: "accepted" means received and started, "done" means the motion finished. */
export type ExecReason = 'released' | 'limits' | 'busy' | 'invalid' | 'stopped' | 'link_timeout';
export interface ExecState {
  id: string;
  status: 'accepted' | 'done' | 'rejected' | 'aborted';
  reason?: ExecReason;
}
export type MoveTargets = Partial<Record<JointName, number>>;

export interface ArmState {
  /** The last `move` command the controller saw (absent until the first one). */
  exec?: ExecState;
  mode: ArmMode;
  base: number | null;
  right: number | null;
  left: number | null;
  gripper: number | null;
}
export type ArmCommand =
  | { type: 'jog'; joint: JogJoint; dir: 1 | -1; speed: Speed }
  | { type: 'jogStop' }
  | { type: 'grip'; open: boolean }
  | { type: 'home' }
  /** Absolute move with an id. The controller reports progress in ArmState.exec and ignores a repeated id. */
  | { type: 'move'; id: string; targets: MoveTargets; speed: Speed }
  | { type: 'stop' };
export interface JointLimit {
  min: number;
  max: number;
  home: number;
}
export interface ArmLimits {
  base: JointLimit;
  right: JointLimit;
  left: JointLimit;
  gripper: JointLimit & { open: number; closed: number };
}

export const TOPICS = {
  state: 'sortarm/arm/state',
  status: 'sortarm/arm/status',
  cmd: 'sortarm/arm/cmd',
  ping: 'sortarm/arm/ping',
  limits: 'sortarm/arm/limits',
} as const;

export interface Bin {
  id: number;
  name: string;
  color: string;
  capacity: number;
  count: number;
  fillPercent: number;
  slot: number | null;
}
export interface WasteType {
  id: number;
  name: string;
  binId: number;
  photoUrl: string | null;
}
export interface SortEventView {
  id: number;
  wasteTypeName: string;
  binName: string;
  binColor: string;
  createdAt: string;
  photoUrl: string | null;
}
export const BIN_PALETTE = ['#2f6fd6', '#f2b705', '#9a6238', '#2e9e5b', '#7a5af5', '#6b7588'] as const;

export type ControlStatus = 'mine' | 'free' | 'other';
export interface CameraStatus {
  online: boolean;
  fps: number;
}
export const CAMERA_PATHS = {
  ingest: '/camera/ingest',
  stream: '/camera/stream',
  snapshot: '/camera/snapshot',
} as const;

// ---------- tasks and machine state ----------

export type MachineMode = 'manual' | 'task';
export type MachinePhase =
  | 'offline'
  | 'needsHome'
  | 'ready'
  | 'moving'
  | 'running'
  | 'stopping'
  | 'stopped'
  | 'fault';

export type TaskStep =
  | { type: 'move'; label?: string; base?: number; right?: number; left?: number; speed: Speed }
  | { type: 'grip'; label?: string; open: boolean }
  | { type: 'home'; label?: string }
  | { type: 'wait'; label?: string; ms: number };
export interface Task {
  id: number;
  name: string;
  steps: TaskStep[];
  updatedAt: string;
}
export const MAX_TASK_STEPS = 50,
  MAX_WAIT_MS = 60_000;

export type RunStatus = 'running' | 'stopping' | 'succeeded' | 'failed' | 'stopped' | 'interrupted';
export interface MachineError {
  code: string;
  message: string;
}
export interface RunView {
  id: number;
  taskId: number;
  taskName: string;
  status: RunStatus;
  /** Index of the current step; equals steps.length after success. */
  stepIndex: number;
  steps: TaskStep[];
  startedAt: string;
  endedAt: string | null;
  error: MachineError | null;
}
export interface MachineStatus {
  mode: MachineMode;
  phase: MachinePhase;
  armOnline: boolean;
  /** True only after a completed homing, until anything makes the position doubtful. */
  positionKnown: boolean;
  fault: MachineError | null;
  /** The active run, or the last one. */
  run: RunView | null;
}
export const MACHINE_HEARTBEAT_MS = 1000,
  /** The app treats machine info older than this as out of date. */
  MACHINE_STALE_MS = 3500;

export type RejectCode =
  | 'ARM_OFFLINE'
  | 'STATE_STALE'
  | 'NEEDS_HOME'
  | 'TASK_RUNNING'
  | 'WRONG_MODE'
  | 'NOT_IN_CONTROL'
  | 'MACHINE_FAULT'
  | 'MACHINE_MOVING'
  | 'TASK_NOT_FOUND'
  | 'ILLEGAL_STEP'
  | 'NO_ACTIVE_TASK'
  | 'BAD_REQUEST';
export type CommandResult =
  | { ok: true; runId?: number; duplicate?: boolean }
  | { ok: false; code: RejectCode; message: string };

export type ActivityKind = 'task' | 'step' | 'stop' | 'fault' | 'comm' | 'reject' | 'mode' | 'edit' | 'system';
export interface ActivityEntry {
  id: number;
  at: string;
  level: 'info' | 'warn' | 'error';
  kind: ActivityKind;
  code: string;
  message: string;
  runId: number | null;
  stepIndex: number | null;
  actor: string | null;
  data: unknown;
}

const JOINT_LABEL: Record<JointName, string> = { base: 'בסיס', right: 'ימני', left: 'שמאלי', gripper: 'תפסנית' };
const MOVE_JOINTS: JogJoint[] = ['base', 'right', 'left'];

/** Short Hebrew name of a step, for progress and logs. */
export function describeStep(s: TaskStep): string {
  if (s.label) return s.label;
  switch (s.type) {
    case 'move':
      return `תנועה: ${MOVE_JOINTS.filter((j) => s[j] !== undefined)
        .map((j) => `${JOINT_LABEL[j]} ${s[j]}°`)
        .join(', ')}`;
    case 'grip':
      return s.open ? 'פתיחת תפסנית' : 'סגירת תפסנית';
    case 'home':
      return 'חזרה לעמידת הבסיס';
    case 'wait':
      return `המתנה ${s.ms / 1000} שנ׳`;
  }
}

/** Checks steps against the arm's real limits. Used by the editor, on save and again on start. */
export function findIllegalStep(steps: TaskStep[], limits: ArmLimits): { index: number; message: string } | null {
  for (const [index, s] of steps.entries()) {
    const fail = (why: string) => ({ index, message: `פעולה ${index + 1}: ${why}` });
    if (s.type === 'wait' && !(s.ms > 0 && s.ms <= MAX_WAIT_MS)) return fail('זמן ההמתנה חייב להיות עד 60 שניות');
    if (s.type !== 'move') continue;
    const joints = MOVE_JOINTS.filter((j) => s[j] !== undefined);
    if (joints.length === 0) return fail('לא נבחר אף מפרק לתנועה');
    for (const j of joints) {
      const { min, max } = limits[j];
      const v = s[j]!;
      if (!(v >= min && v <= max)) return fail(`${JOINT_LABEL[j]} ${v}° מחוץ לטווח ${min}°–${max}°`);
    }
  }
  return null;
}

export interface ServerToClientEvents {
  'machine:status': (s: MachineStatus) => void;
  'machine:rejected': (r: { action: string; code: RejectCode; message: string }) => void;
  'activity:new': (e: ActivityEntry) => void;
  'tasks:changed': () => void;
  'arm:state': (s: ArmState) => void;
  'arm:connection': (c: { online: boolean }) => void;
  'arm:limits': (l: ArmLimits) => void;
  'control:status': (c: { status: ControlStatus }) => void;
  'bins:update': (b: Bin[]) => void;
  'history:new': (e: SortEventView) => void;
  'camera:status': (c: CameraStatus) => void;
}
export interface ClientToServerEvents {
  /** requestId identifies one press: re-sending it never starts a second run. */
  'task:start': (r: { taskId: number; requestId: string }, ack: (r: CommandResult) => void) => void;
  'task:stop': (ack: (r: CommandResult) => void) => void;
  'machine:mode': (m: { mode: MachineMode }, ack: (r: CommandResult) => void) => void;
  'machine:reset': (ack: (r: CommandResult) => void) => void;
  'arm:jog': (j: { joint: JogJoint; dir: 1 | -1; speed: Speed }) => void;
  'arm:jogStop': () => void;
  'arm:grip': (g: { open: boolean }) => void;
  'arm:home': () => void;
  'arm:stop': () => void;
  'control:take': () => void;
  'net:ping': (ack: () => void) => void;
}

export function fillPercent(count: number, capacity: number): number {
  if (capacity <= 0) return 0;
  return Math.round((100 * Math.min(Math.max(count, 0), capacity)) / capacity);
}
