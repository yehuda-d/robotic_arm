import {
  JOG_DEADMAN_MS,
  PING_TIMEOUT_MS,
  SPEED_DEG_PER_SEC,
  type ArmCommand,
  type ArmLimits,
  type ArmMode,
  type ArmState,
  type ExecReason,
  type ExecState,
  type JointName,
} from '../../../shared/protocol';

const JOINTS: JointName[] = ['base', 'right', 'left', 'gripper'];
const ATTACH_SPEED = 20;
const MOVE_SPEED = SPEED_DEG_PER_SEC.normal;

type Pose = Record<JointName, number>;

type Motion =
  | { kind: 'jog'; joint: JointName; dir: 1 | -1; speed: number; lastJog: number }
  /** execId is set for an identified `move`; home and grip have none. */
  | { kind: 'target'; targets: Partial<Pose>; speed: number; execId?: string };

/** Pure, time-injected arm safety logic. Port 1:1 to firmware. */
export class ArmCore {
  private mode: ArmMode = 'released';
  private pose: Pose;
  private motion: Motion | null = null;
  private exec: ExecState | null = null;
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
    const exec = this.exec ? { exec: this.exec } : {};
    if (this.mode === 'released') return { mode: 'released', base: null, right: null, left: null, gripper: null, ...exec };
    return { mode: this.mode, ...this.pose, ...exec };
  }

  tick(now: number): ArmState {
    this.advance(now);
    return this.state;
  }

  handle(cmd: ArmCommand | { type: 'ping' }, now: number): void {
    this.advance(now);
    this.lastMessage = now;
    // While an identified move runs, only stop and jogStop are obeyed.
    if (this.moveActive() && (cmd.type === 'jog' || cmd.type === 'grip' || cmd.type === 'home')) return;
    switch (cmd.type) {
      case 'ping':
        break;
      case 'stop':
        this.abortExec('stopped');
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
        this.abortExec('stopped');
        if (this.mode !== 'released') this.halt();
        break;
      case 'move':
        this.move(cmd);
        break;
      case 'grip':
        if (this.mode === 'released') break;
        this.startTarget({ gripper: cmd.open ? this.limits.gripper.open : this.limits.gripper.closed }, MOVE_SPEED);
        break;
    }
  }

  private moveActive(): boolean {
    return this.motion?.kind === 'target' && this.motion.execId !== undefined;
  }

  private abortExec(reason: ExecReason): void {
    if (this.moveActive() && this.exec) this.exec = { id: this.exec.id, status: 'aborted', reason };
  }

  private move(cmd: Extract<ArmCommand, { type: 'move' }>): void {
    if (cmd.id === this.exec?.id) return; // duplicate: already handled, the state still carries its result
    // A different command must not replace the receipt of the move that is still running.
    if (this.moveActive()) return;
    const reject = (reason: ExecReason): void => {
      this.exec = { id: cmd.id, status: 'rejected', reason };
    };
    if (this.mode === 'released') return reject('released');
    if (this.mode === 'moving') return reject('busy');
    const targets: Partial<Pose> = {};
    for (const j of JOINTS) {
      const v = cmd.targets?.[j];
      if (v === undefined) continue;
      if (typeof v !== 'number') return reject('invalid');
      if (!(v >= this.limits[j].min && v <= this.limits[j].max)) return reject('limits');
      targets[j] = v;
    }
    const speed = SPEED_DEG_PER_SEC[cmd.speed];
    if (Object.keys(targets).length === 0 || speed === undefined) return reject('invalid');
    this.exec = { id: cmd.id, status: 'accepted' };
    this.startTarget(targets, speed, cmd.id);
  }

  private halt(): void {
    this.motion = null;
    this.mode = 'ready';
  }

  private startTarget(targets: Partial<Pose>, speed: number, execId?: string): void {
    this.motion = { kind: 'target', targets, speed, execId };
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
    if (this.mode === 'moving' && now > deadline) {
      this.abortExec('link_timeout');
      this.halt();
    }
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
    if (arrived) {
      if (m.execId !== undefined) this.exec = { id: m.execId, status: 'done' };
      this.halt();
    }
  }
}
