import { randomUUID } from 'crypto';
import { EventEmitter } from 'events';
import type { Database } from 'better-sqlite3';
import type { ArmGateway } from '../arm/armGateway';
import * as repos from '../db/machineRepos';
import {
  describeStep,
  findIllegalStep,
  MACHINE_HEARTBEAT_MS,
  SPEED_DEG_PER_SEC,
  type ActivityEntry,
  type ArmLimits,
  type ArmState,
  type CommandResult,
  type ExecReason,
  type JointName,
  type MachineError,
  type MachineMode,
  type MachinePhase,
  type MachineStatus,
  type MoveTargets,
  type RejectCode,
  type RunView,
  type Speed,
} from '../../../shared/protocol';

const TICK_MS = 50;
/** The arm publishes at least once a second; longer silence means its state cannot be trusted. */
const STATE_STALE_MS = 2500;
/** No receipt: re-send once with the same id (the controller ignores duplicates), then give up. */
const ACK_RETRY_MS = 800;
const ACK_TIMEOUT_MS = 1800;
/** Slack on top of the computed travel time. */
const MOVE_SLACK_MS = 2500;
const STOP_CONFIRM_MS = 1500;
/** The controller reports angles rounded to 0.1 degrees. */
const POSITION_TOLERANCE = 1;

const JOINTS: JointName[] = ['base', 'right', 'left', 'gripper'];

const REJECT: Record<RejectCode, string> = {
  ARM_OFFLINE: 'הזרוע לא מחוברת',
  STATE_STALE: 'לא מתקבל מידע עדכני מהזרוע',
  NEEDS_HOME: 'מיקום הזרוע אינו ידוע. יש להחזיר אותה לעמידת הבסיס.',
  TASK_RUNNING: 'מתבצעת משימה. יש לעצור אותה קודם.',
  WRONG_MODE: 'הפעולה לא מתאימה למצב העבודה הנוכחי',
  NOT_IN_CONTROL: 'הזרוע בשליטת מכשיר אחר',
  MACHINE_FAULT: 'המכונה נעצרה. יש לאשר ולאפס לפני פעולה חדשה.',
  MACHINE_MOVING: 'הזרוע עדיין בתנועה',
  TASK_NOT_FOUND: 'המשימה לא נמצאה',
  ILLEGAL_STEP: 'המשימה מכילה פעולה לא חוקית',
  NO_ACTIVE_TASK: 'אין משימה פעילה',
  BAD_REQUEST: 'הבקשה אינה תקינה',
};

type FaultCode =
  | 'ARM_DISCONNECTED'
  | 'STATE_STALE'
  | 'NO_ACK'
  | 'MOVE_TIMEOUT'
  | 'MOTION_ABORTED'
  | 'ARM_RELEASED'
  | 'CONTROLLER_REJECTED'
  | 'POSITION_MISMATCH'
  | 'STOP_UNCONFIRMED'
  | 'SERVER_RESTART';
const FAULT: Record<FaultCode, string> = {
  ARM_DISCONNECTED: 'הקשר עם הזרוע נותק באמצע משימה',
  STATE_STALE: 'הזרוע הפסיקה לדווח על מצבה באמצע משימה',
  NO_ACK: 'הזרוע לא אישרה את קבלת הפקודה',
  MOVE_TIMEOUT: 'התנועה לא הסתיימה בזמן הצפוי',
  MOTION_ABORTED: 'הבקר עצר את התנועה לפני סיומה',
  ARM_RELEASED: 'מנועי הזרוע שוחררו באמצע משימה',
  CONTROLLER_REJECTED: 'הבקר דחה את הפקודה',
  POSITION_MISMATCH: 'הזרוע דיווחה על סיום במיקום שונה מהמבוקש',
  STOP_UNCONFIRMED: 'העצירה לא אושרה על ידי הזרוע. המנועים שוחררו.',
  SERVER_RESTART: 'השרת הופעל מחדש באמצע משימה',
};

/** The step being executed right now. */
interface Current {
  startedAt: number;
  waitUntil?: number;
  cmd?: { id: string; targets: MoveTargets; speed: Speed; retried: boolean; accepted: boolean; deadline: number };
}

/**
 * The single authority over the machine: work mode, one active run, faults and recovery.
 * Every check and the state change that follows it happen in one synchronous call, so two
 * requests can never both pass. Events: 'status', 'activity'.
 */
export class Machine extends EventEmitter {
  private mode: MachineMode = 'manual';
  private homed = false;
  private homing = false;
  private latched: { phase: 'fault' | 'stopped'; error: MachineError } | null = null;
  private run: RunView | null = null;
  private current: Current | null = null;
  private stopDeadline: number | null = null;
  private lastStateAt = Date.now();
  private staleLogged = false;
  private lastEmit = 0;
  private lastPhase: MachinePhase | null = null;
  private readonly timer: NodeJS.Timeout;

  private readonly onArmState = (s: ArmState): void => this.armState(s);
  private readonly onArmConnection = (c: { online: boolean }): void => this.armConnection(c.online);

  constructor(
    private readonly gw: ArmGateway,
    private readonly db: Database,
    private readonly defaultLimits: ArmLimits,
  ) {
    super();
    repos.pruneActivity(db);
    for (const r of repos.unfinishedRuns(db)) {
      const error = { code: 'SERVER_RESTART', message: FAULT.SERVER_RESTART };
      this.run = { ...r, status: 'interrupted', endedAt: new Date().toISOString(), error };
      repos.saveRun(db, this.run);
      this.latched = { phase: 'fault', error };
      this.log({ kind: 'fault', level: 'error', code: error.code, message: error.message, runId: r.id, stepIndex: r.stepIndex });
    }
    gw.on('state', this.onArmState);
    gw.on('connection', this.onArmConnection);
    this.timer = setInterval(() => this.tick(), TICK_MS);
  }

  close(): void {
    clearInterval(this.timer);
    this.gw.off('state', this.onArmState);
    this.gw.off('connection', this.onArmConnection);
  }

  // ---------- what the outside sees ----------

  get limits(): ArmLimits {
    return this.gw.lastLimits ?? this.defaultLimits;
  }

  get taskActive(): boolean {
    return this.run !== null && (this.run.status === 'running' || this.run.status === 'stopping');
  }

  get status(): MachineStatus {
    return {
      mode: this.mode,
      phase: this.phase,
      armOnline: this.gw.online && !this.stale,
      positionKnown: this.homed,
      fault: this.latched?.error ?? null,
      run: this.run,
    };
  }

  private get stale(): boolean {
    return Date.now() - this.lastStateAt > STATE_STALE_MS;
  }

  private get phase(): MachinePhase {
    if (this.taskActive) return this.run!.status === 'stopping' ? 'stopping' : 'running';
    if (this.latched) return this.latched.phase;
    if (!this.gw.online || this.stale) return 'offline';
    if (this.gw.lastState?.mode === 'moving') return 'moving';
    return this.homed ? 'ready' : 'needsHome';
  }

  log(e: repos.NewActivity): void {
    const entry: ActivityEntry = repos.addActivity(this.db, e);
    this.emit('activity', entry);
  }

  /** Records a refusal and turns it into an answer. */
  reject(action: string, code: RejectCode, actor: string, detail?: string): CommandResult & { ok: false } {
    const message = detail ?? REJECT[code];
    this.log({
      kind: 'reject',
      level: 'warn',
      code,
      message: `${action}: ${message}`,
      actor,
      runId: this.taskActive ? this.run!.id : null,
    });
    return { ok: false, code, message };
  }

  // ---------- requests from operators ----------

  /** Why a manual command may not run now, or null when it may. No side effects. */
  manualBlock(cmd: 'jog' | 'grip' | 'home'): RejectCode | null {
    if (this.taskActive) return 'TASK_RUNNING';
    if (this.latched) return 'MACHINE_FAULT';
    if (!this.gw.online) return 'ARM_OFFLINE';
    if (this.stale) return 'STATE_STALE';
    if (cmd === 'home') return null; // recovery is allowed in both modes
    if (this.mode !== 'manual') return 'WRONG_MODE';
    if (!this.gw.lastState || this.gw.lastState.mode === 'released') return 'NEEDS_HOME';
    return null;
  }

  /** Call after sending a manual command, so the machine knows whether a homing is under way. */
  manualSent(cmd: 'jog' | 'grip' | 'home'): void {
    this.homing = cmd === 'home';
  }

  /** `claim` takes the control lock; it runs last, so a refused request never takes control. */
  start(r: { taskId: number; requestId: string }, actor: string, claim: () => boolean): CommandResult {
    const action = 'הפעלת משימה';
    const before = repos.runByRequest(this.db, r.requestId);
    if (before) {
      this.log({ kind: 'task', level: 'warn', code: 'DUPLICATE_START', message: 'פקודת הפעלה כפולה. לא הופעלה משימה נוספת.', runId: before.id, actor });
      return { ok: true, runId: before.id, duplicate: true };
    }
    if (this.taskActive) return this.reject(action, 'TASK_RUNNING', actor);
    if (this.latched) return this.reject(action, 'MACHINE_FAULT', actor);
    if (this.mode !== 'task') return this.reject(action, 'WRONG_MODE', actor, 'אפשר להפעיל משימה רק במצב משימות');
    if (!this.gw.online) return this.reject(action, 'ARM_OFFLINE', actor);
    if (this.stale) return this.reject(action, 'STATE_STALE', actor);
    if (this.gw.lastState?.mode === 'moving') return this.reject(action, 'MACHINE_MOVING', actor);
    if (!this.homed) return this.reject(action, 'NEEDS_HOME', actor);
    const task = repos.getTask(this.db, r.taskId);
    if (!task) return this.reject(action, 'TASK_NOT_FOUND', actor);
    // Checked again although saving checks too: limits may have changed since.
    const illegal = task.steps.length === 0 ? { message: 'אין פעולות במשימה' } : findIllegalStep(task.steps, this.limits);
    if (illegal) return this.reject(action, 'ILLEGAL_STEP', actor, illegal.message);
    if (!claim()) return this.reject(action, 'NOT_IN_CONTROL', actor);

    this.run = repos.createRun(this.db, task, r.requestId, actor);
    this.homing = false;
    this.log({ kind: 'task', code: 'TASK_STARTED', message: `המשימה "${task.name}" התחילה`, runId: this.run.id, actor });
    this.beginStep(0);
    return { ok: true, runId: this.run.id };
  }

  /** Controlled stop: the arm halts where it is and keeps holding. Any operator may ask. */
  stop(actor: string): CommandResult {
    const run = this.run;
    if (!run || !this.taskActive) return this.reject('עצירת משימה', 'NO_ACTIVE_TASK', actor);
    if (run.status === 'stopping') return { ok: true, runId: run.id, duplicate: true };
    run.status = 'stopping';
    repos.saveRun(this.db, run);
    this.log({ kind: 'stop', level: 'warn', code: 'STOP_REQUESTED', message: 'התקבלה בקשת עצירה', runId: run.id, stepIndex: run.stepIndex, actor });
    if (!this.current?.cmd) {
      this.finishStopped('STOPPED', 'המשימה נעצרה על ידי מפעיל', actor); // waiting between motions: nothing to halt
    } else {
      this.gw.send({ type: 'jogStop' });
      this.stopDeadline = Date.now() + STOP_CONFIRM_MS;
      this.changed();
    }
    return { ok: true, runId: run.id };
  }

  /** The red button: releases the motors at once, whatever the machine is doing. */
  emergencyStop(actor: string): void {
    const sent = this.gw.send({ type: 'stop' });
    this.homed = false;
    this.homing = false;
    this.log({
      kind: 'stop',
      level: 'warn',
      code: 'EMERGENCY_STOP',
      message: sent && this.gw.online ? 'עצירה מיידית: נשלחה פקודה לשחרור המנועים' : 'עצירה מיידית התבקשה, אבל הזרוע לא מחוברת',
      actor,
      runId: this.taskActive ? this.run!.id : null,
    });
    if (this.taskActive) this.finishStopped('EMERGENCY_STOP', 'עצירה מיידית. המנועים שוחררו.', actor);
    else this.changed();
  }

  /** The operator confirms they saw the stop or fault. Never moves the arm. */
  reset(actor: string, claim: () => boolean): CommandResult {
    const action = 'איפוס';
    if (this.taskActive) return this.reject(action, 'TASK_RUNNING', actor);
    if (!this.latched) return { ok: true };
    if (!this.gw.online) return this.reject(action, 'ARM_OFFLINE', actor);
    if (this.stale) return this.reject(action, 'STATE_STALE', actor);
    if (!claim()) return this.reject(action, 'NOT_IN_CONTROL', actor);
    const { code } = this.latched.error;
    this.latched = null;
    this.log({ kind: 'system', code: 'RESET', message: 'המפעיל אישר ואיפס את המכונה', actor, runId: this.run?.id ?? null, data: { cleared: code } });
    this.changed();
    return { ok: true };
  }

  setMode(mode: MachineMode, actor: string, claim: () => boolean): CommandResult {
    const action = 'החלפת מצב עבודה';
    if (this.taskActive) return this.reject(action, 'TASK_RUNNING', actor);
    if (mode === this.mode) return { ok: true };
    if (this.latched) return this.reject(action, 'MACHINE_FAULT', actor);
    if (this.gw.online && this.gw.lastState?.mode === 'moving') return this.reject(action, 'MACHINE_MOVING', actor);
    if (!claim()) return this.reject(action, 'NOT_IN_CONTROL', actor);
    this.mode = mode;
    this.log({ kind: 'mode', code: 'MODE_CHANGED', message: mode === 'task' ? 'מעבר למצב משימות' : 'מעבר למצב ידני', actor });
    this.changed();
    return { ok: true };
  }

  // ---------- running a task ----------

  private beginStep(index: number): void {
    const run = this.run!;
    run.stepIndex = index;
    this.current = null;
    if (index >= run.steps.length) return this.finish('succeeded', null);
    repos.saveRun(this.db, run);
    const step = run.steps[index];
    const now = Date.now();
    this.log({ kind: 'step', code: 'STEP_STARTED', message: describeStep(step), runId: run.id, stepIndex: index });

    if (step.type === 'wait') {
      this.current = { startedAt: now, waitUntil: now + step.ms };
      return this.changed();
    }
    const l = this.limits;
    let targets: MoveTargets;
    let speed: Speed = 'normal';
    if (step.type === 'grip') targets = { gripper: step.open ? l.gripper.open : l.gripper.closed };
    else if (step.type === 'home') targets = { base: l.base.home, right: l.right.home, left: l.left.home };
    else {
      targets = { base: step.base, right: step.right, left: step.left };
      speed = step.speed;
    }
    const state = this.gw.lastState;
    const travel = Math.max(
      0,
      ...JOINTS.map((j) => (targets[j] === undefined ? 0 : Math.abs(targets[j]! - (state?.[j] ?? l[j].home)))),
    );
    const deadline = now + (travel / SPEED_DEG_PER_SEC[speed]) * 1000 + MOVE_SLACK_MS;
    // Unique across restarts and databases: the controller remembers the last id it handled.
    const cmd = { id: randomUUID(), targets, speed, retried: false, accepted: false, deadline };
    this.current = { startedAt: now, cmd };
    this.changed();
    this.gw.send({ type: 'move', id: cmd.id, targets, speed });
  }

  private stepDone(): void {
    const run = this.run!;
    this.log({
      kind: 'step',
      code: 'STEP_DONE',
      message: describeStep(run.steps[run.stepIndex]),
      runId: run.id,
      stepIndex: run.stepIndex,
      data: { ms: Date.now() - this.current!.startedAt },
    });
    this.beginStep(run.stepIndex + 1);
  }

  private finish(status: RunView['status'], error: MachineError | null): void {
    const run = this.run!;
    run.status = status;
    run.error = error;
    run.endedAt = new Date().toISOString();
    this.current = null;
    this.stopDeadline = null;
    repos.saveRun(this.db, run);
    if (status === 'succeeded') {
      this.log({ kind: 'task', code: 'TASK_SUCCEEDED', message: `המשימה "${run.taskName}" הסתיימה בהצלחה`, runId: run.id });
    }
    this.changed();
  }

  private finishStopped(code: string, message: string, actor?: string): void {
    const run = this.run!;
    this.latched = { phase: 'stopped', error: { code, message } };
    this.log({
      kind: 'stop',
      level: 'warn',
      code: 'TASK_STOPPED',
      message: `${message} (${run.steps.length - run.stepIndex} פעולות לא הושלמו)`,
      runId: run.id,
      stepIndex: run.stepIndex,
      actor,
      data: { arm: this.gw.lastState },
    });
    this.finish('stopped', { code, message });
  }

  /** Ends the run, halts the arm if it can hear us, and waits for the operator. Never retries a motion. */
  private fault(code: FaultCode, detail?: string): void {
    const run = this.run!;
    const message = detail ? `${FAULT[code]} (${detail})` : FAULT[code];
    // A refusal by the controller means nothing moved, so the position is still known.
    if (code !== 'CONTROLLER_REJECTED') this.homed = false;
    this.gw.send({ type: code === 'STOP_UNCONFIRMED' ? 'stop' : 'jogStop' });
    this.latched = { phase: 'fault', error: { code, message } };
    this.log({
      kind: 'fault',
      level: 'error',
      code,
      message,
      runId: run.id,
      stepIndex: run.stepIndex,
      data: { arm: this.gw.lastState, armOnline: this.gw.online, stateAgeMs: Date.now() - this.lastStateAt, command: this.current?.cmd ?? null },
    });
    this.finish('failed', { code, message });
  }

  // ---------- news from the arm ----------

  private armState(s: ArmState): void {
    this.lastStateAt = Date.now();
    if (this.staleLogged) {
      this.staleLogged = false;
      this.log({ kind: 'comm', code: 'STATE_FRESH', message: 'הזרוע חזרה לדווח על מצבה' });
    }
    if (s.mode === 'released') this.homed = false;
    else if (this.homing && s.mode === 'ready') {
      // A state sent before the command may still arrive, so "ready" elsewhere does not end the homing.
      const l = this.limits;
      if (JOINTS.every((j) => Math.abs((s[j] ?? Infinity) - l[j].home) <= POSITION_TOLERANCE)) {
        this.homing = false;
        this.homed = true;
        this.log({ kind: 'system', code: 'HOMED', message: 'הזרוע הגיעה לעמידת הבסיס' });
      }
    }
    if (this.taskActive) this.armStateDuringRun(s);
    if (this.phase !== this.lastPhase) this.changed();
  }

  private armStateDuringRun(s: ArmState): void {
    if (s.mode === 'released') return this.fault('ARM_RELEASED');
    const cmd = this.current?.cmd;
    if (!cmd || s.exec?.id !== cmd.id) return; // still the report of an earlier command
    const stopping = this.run!.status === 'stopping';
    const { status, reason } = s.exec;
    if (status === 'accepted') {
      cmd.accepted = true;
      return;
    }
    if (stopping) return this.finishStopped('STOPPED', 'המשימה נעצרה על ידי מפעיל');
    if (status === 'rejected') return this.fault('CONTROLLER_REJECTED', reason && EXEC_REASON[reason]);
    if (status === 'aborted') return this.fault('MOTION_ABORTED', reason && EXEC_REASON[reason]);
    const off = JOINTS.find((j) => cmd.targets[j] !== undefined && Math.abs((s[j] ?? Infinity) - cmd.targets[j]!) > POSITION_TOLERANCE);
    if (off) return this.fault('POSITION_MISMATCH');
    this.stepDone();
  }

  private armConnection(online: boolean): void {
    this.homed = false;
    this.homing = false;
    this.staleLogged = false;
    this.lastStateAt = Date.now();
    if (online) this.log({ kind: 'comm', code: 'ARM_ONLINE', message: 'הזרוע התחברה לשרת' });
    else this.log({ kind: 'comm', level: 'error', code: 'ARM_OFFLINE', message: 'הזרוע התנתקה מהשרת', runId: this.taskActive ? this.run!.id : null });
    if (this.taskActive) this.fault('ARM_DISCONNECTED');
    else this.changed();
  }

  private tick(): void {
    const now = Date.now();
    if (this.gw.online && this.stale && !this.staleLogged) {
      this.staleLogged = true;
      this.homed = false;
      this.log({ kind: 'comm', level: 'error', code: 'STATE_STALE', message: 'הזרוע מחוברת אבל לא מדווחת על מצבה', runId: this.taskActive ? this.run!.id : null });
      if (this.taskActive) this.fault('STATE_STALE');
      else this.changed();
    }
    if (this.taskActive && this.current) this.checkRun(now, this.current);
    if (now - this.lastEmit >= MACHINE_HEARTBEAT_MS) this.changed();
  }

  private checkRun(now: number, cur: Current): void {
    if (this.stopDeadline !== null) {
      if (now > this.stopDeadline) this.fault('STOP_UNCONFIRMED');
      return;
    }
    if (cur.waitUntil !== undefined) {
      if (now >= cur.waitUntil) this.stepDone();
      return;
    }
    const cmd = cur.cmd!;
    const age = now - cur.startedAt;
    if (!cmd.accepted && age > ACK_TIMEOUT_MS) return this.fault('NO_ACK');
    if (!cmd.accepted && !cmd.retried && age > ACK_RETRY_MS) {
      cmd.retried = true;
      this.log({ kind: 'comm', level: 'warn', code: 'CMD_RETRY', message: 'לא התקבל אישור מהזרוע. הפקודה נשלחת שוב.', runId: this.run!.id, stepIndex: this.run!.stepIndex });
      this.gw.send({ type: 'move', id: cmd.id, targets: cmd.targets, speed: cmd.speed });
    }
    if (now > cmd.deadline) this.fault('MOVE_TIMEOUT');
  }

  private changed(): void {
    this.lastEmit = Date.now();
    this.lastPhase = this.phase;
    this.emit('status', this.status);
  }
}

const EXEC_REASON: Record<ExecReason, string> = {
  released: 'המנועים משוחררים',
  limits: 'מחוץ לטווח המותר',
  busy: 'הזרוע עסוקה',
  invalid: 'פקודה לא תקינה',
  stopped: 'התקבלה פקודת עצירה',
  link_timeout: 'אבד הקשר עם השרת',
};
