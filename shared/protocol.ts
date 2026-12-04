export type JointName = 'base' | 'right' | 'left' | 'gripper';
export type JogJoint = Exclude<JointName, 'gripper'>;
export type ArmMode = 'released' | 'ready' | 'moving';
export type Speed = 'slow' | 'normal' | 'fast';
export const SPEED_DEG_PER_SEC: Record<Speed, number> = { slow: 20, normal: 45, fast: 70 };
export const JOG_REFRESH_MS = 100,
  JOG_DEADMAN_MS = 300,
  PING_MS = 200,
  PING_TIMEOUT_MS = 600;

export interface ArmState {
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

export interface ServerToClientEvents {
  'arm:state': (s: ArmState) => void;
  'arm:connection': (c: { online: boolean }) => void;
  'arm:limits': (l: ArmLimits) => void;
  'control:status': (c: { status: ControlStatus }) => void;
  'bins:update': (b: Bin[]) => void;
  'history:new': (e: SortEventView) => void;
  'camera:status': (c: CameraStatus) => void;
}
export interface ClientToServerEvents {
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
