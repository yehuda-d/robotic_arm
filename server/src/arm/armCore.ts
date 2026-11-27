import {
  JOG_DEADMAN_MS,
  PING_TIMEOUT_MS,
  SPEED_DEG_PER_SEC,
  type ArmCommand,
  type ArmLimits,
  type ArmMode,
  type ArmState,
  type JointName,
} from '../../../shared/protocol';

const JOINTS: JointName[] = ['base', 'right', 'left', 'gripper'];
const ATTACH_SPEED = 20;
const MOVE_SPEED = SPEED_DEG_PER_SEC.normal;

type Pose = Record<JointName, number>;

type Motion =
  | { kind: 'jog'; joint: JointName; dir: 1 | -1; speed: number; lastJog: number }
  | { kind: 'target'; targets: Partial<Pose>; speed: number };

/** Pure, time-injected arm safety logic. Port 1:1 to firmware. */
export class ArmCore {
  private mode: ArmMode = 'released';
  private pose: Pose;
  private motion: Motion | null = null;
  private lastMessage: number;
  private lastTick: number;

  constructor(private readonly limits: ArmLimits, now: number) {
    this.pose = {
      base: limits.base.home,
      right: limits.right.home,
      left: limits.left.home,
      gripper: limits.gripper.home,
    };
    this.lastMessage = now;
    this.lastTick = now;
  }

  get state(): ArmState {
    if (this.mode === 'released') return { mode: 'released', base: null, right: null, left: null, gripper: null };
    return { mode: this.mode, ...this.pose };
  }

  tick(now: number): ArmState {
    this.advance(now);
    return this.state;
  }

  handle(cmd: ArmCommand | { type: 'ping' }, now: number): void {
    this.advance(now);
    this.lastMessage = now;
    switch (cmd.type) {
      case 'ping':
        break;
      case 'stop':
        this.motion = null;
        this.mode = 'released';
        break;
      case 'home': {
        const speed = this.mode === 'released' ? ATTACH_SPEED : MOVE_SPEED;
        const targets: Partial<Pose> = {};
        for (const j of JOINTS) targets[j] = this.limits[j].home;
        this.startTarget(targets, speed);
        break;
      }
      case 'jog':
        if (this.mode === 'released') break;
        if (this.motion?.kind === 'jog' && this.motion.joint === cmd.joint && this.motion.dir === cmd.dir) {
          this.motion.speed = SPEED_DEG_PER_SEC[cmd.speed];
          this.motion.lastJog = now;
        } else {
          this.motion = {
            kind: 'jog',
            joint: cmd.joint,
            dir: cmd.dir,
            speed: SPEED_DEG_PER_SEC[cmd.speed],
            lastJog: now,
          };
        }
        this.mode = 'moving';
        break;
      case 'jogStop':
        if (this.mode !== 'released') this.halt();
        break;
      case 'grip':
        if (this.mode === 'released') break;
        this.startTarget({ gripper: cmd.open ? this.limits.gripper.open : this.limits.gripper.closed }, MOVE_SPEED);
        break;
    }
  }

  private halt(): void {
    this.motion = null;
    this.mode = 'ready';
  }

  private startTarget(targets: Partial<Pose>, speed: number): void {
    this.motion = { kind: 'target', targets, speed };
    this.mode = 'moving';
    this.step(0);
  }

  private advance(now: number): void {
    const last = this.lastTick;
    if (now <= last) return;
    this.lastTick = now;
    if (this.mode !== 'moving' || !this.motion) return;

    let deadline = this.lastMessage + PING_TIMEOUT_MS;
    if (this.motion.kind === 'jog') deadline = Math.min(deadline, this.motion.lastJog + JOG_DEADMAN_MS);
    const end = Math.min(now, deadline);
    this.step(Math.max(0, end - last));
    if (this.mode === 'moving' && now > deadline) this.halt();
  }

  /** Integrate motion for dt ms; finish target moves on arrival. */
  private step(dt: number): void {
    const m = this.motion;
    if (!m) return;
    const delta = (m.speed * dt) / 1000;
    if (m.kind === 'jog') {
      const lim = this.limits[m.joint];
      const next = this.pose[m.joint] + m.dir * delta;
      this.pose[m.joint] = Math.min(lim.max, Math.max(lim.min, next));
      return;
    }
    let arrived = true;
    for (const j of JOINTS) {
      const target = m.targets[j];
      if (target === undefined) continue;
      const diff = target - this.pose[j];
      if (Math.abs(diff) <= delta) {
        this.pose[j] = target;
      } else {
        this.pose[j] += Math.sign(diff) * delta;
        arrived = false;
      }
    }
    if (arrived) this.halt();
  }
}
