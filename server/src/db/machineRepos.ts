import type { Database } from 'better-sqlite3';
import type { ActivityEntry, MachineError, RunStatus, RunView, Task, TaskStep } from '../../../shared/protocol';

// ---- tasks
interface TaskRow {
  id: number;
  name: string;
  steps: string;
  updated_at: string;
}
const toTask = (r: TaskRow): Task => ({
  id: r.id,
  name: r.name,
  steps: JSON.parse(r.steps) as TaskStep[],
  updatedAt: r.updated_at,
});

export function listTasks(db: Database): Task[] {
  return (db.prepare('SELECT * FROM tasks ORDER BY id').all() as TaskRow[]).map(toTask);
}
export function getTask(db: Database, id: number): Task | undefined {
  const r = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id) as TaskRow | undefined;
  return r && toTask(r);
}
export function createTask(db: Database, v: { name: string; steps: TaskStep[] }): Task {
  const info = db
    .prepare('INSERT INTO tasks (name, steps, updated_at) VALUES (?, ?, ?)')
    .run(v.name, JSON.stringify(v.steps), new Date().toISOString());
  return getTask(db, Number(info.lastInsertRowid))!;
}
export function updateTask(db: Database, id: number, v: { name: string; steps: TaskStep[] }): Task | undefined {
  db.prepare('UPDATE tasks SET name = ?, steps = ?, updated_at = ? WHERE id = ?').run(
    v.name,
    JSON.stringify(v.steps),
    new Date().toISOString(),
    id,
  );
  return getTask(db, id);
}
export function deleteTask(db: Database, id: number): boolean {
  return db.prepare('DELETE FROM tasks WHERE id = ?').run(id).changes > 0;
}

// ---- runs (each keeps its own copy of the steps, so later edits never rewrite history)
interface RunRow {
  id: number;
  task_id: number;
  task_name: string;
  steps: string;
  status: RunStatus;
  step_index: number;
  started_at: string;
  ended_at: string | null;
  error: string | null;
}
const toRun = (r: RunRow): RunView => ({
  id: r.id,
  taskId: r.task_id,
  taskName: r.task_name,
  status: r.status,
  stepIndex: r.step_index,
  steps: JSON.parse(r.steps) as TaskStep[],
  startedAt: r.started_at,
  endedAt: r.ended_at,
  error: r.error ? (JSON.parse(r.error) as MachineError) : null,
});

export function createRun(db: Database, task: Task, requestId: string, actor: string): RunView {
  const info = db
    .prepare(
      `INSERT INTO task_runs (request_id, task_id, task_name, steps, status, started_at, actor)
       VALUES (?, ?, ?, ?, 'running', ?, ?)`,
    )
    .run(requestId, task.id, task.name, JSON.stringify(task.steps), new Date().toISOString(), actor);
  return toRun(db.prepare('SELECT * FROM task_runs WHERE id = ?').get(info.lastInsertRowid) as RunRow);
}
export function saveRun(db: Database, r: RunView): void {
  db.prepare('UPDATE task_runs SET status = ?, step_index = ?, ended_at = ?, error = ? WHERE id = ?').run(
    r.status,
    r.stepIndex,
    r.endedAt,
    r.error ? JSON.stringify(r.error) : null,
    r.id,
  );
}
export function runByRequest(db: Database, requestId: string): RunView | undefined {
  const r = db.prepare('SELECT * FROM task_runs WHERE request_id = ?').get(requestId) as RunRow | undefined;
  return r && toRun(r);
}
export function listRuns(db: Database, limit: number): RunView[] {
  return (db.prepare('SELECT * FROM task_runs ORDER BY id DESC LIMIT ?').all(limit) as RunRow[]).map(toRun);
}
export function unfinishedRuns(db: Database): RunView[] {
  return (
    db.prepare("SELECT * FROM task_runs WHERE status IN ('running', 'stopping') ORDER BY id").all() as RunRow[]
  ).map(toRun);
}

// ---- activity log
interface ActivityRow {
  id: number;
  at: string;
  level: ActivityEntry['level'];
  kind: ActivityEntry['kind'];
  code: string;
  message: string;
  run_id: number | null;
  step_index: number | null;
  actor: string | null;
  data: string | null;
}
const toActivity = (r: ActivityRow): ActivityEntry => ({
  id: r.id,
  at: r.at,
  level: r.level,
  kind: r.kind,
  code: r.code,
  message: r.message,
  runId: r.run_id,
  stepIndex: r.step_index,
  actor: r.actor,
  data: r.data ? JSON.parse(r.data) : null,
});
export type NewActivity = Pick<ActivityEntry, 'kind' | 'code' | 'message'> &
  Partial<Pick<ActivityEntry, 'level' | 'runId' | 'stepIndex' | 'actor' | 'data'>>;

const KEEP_ACTIVITY = 20_000;

export function addActivity(db: Database, e: NewActivity): ActivityEntry {
  const info = db
    .prepare(
      `INSERT INTO activity_log (at, level, kind, code, message, run_id, step_index, actor, data)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      new Date().toISOString(),
      e.level ?? 'info',
      e.kind,
      e.code,
      e.message,
      e.runId ?? null,
      e.stepIndex ?? null,
      e.actor ?? null,
      e.data === undefined || e.data === null ? null : JSON.stringify(e.data),
    );
  return toActivity(db.prepare('SELECT * FROM activity_log WHERE id = ?').get(info.lastInsertRowid) as ActivityRow);
}
export function pruneActivity(db: Database): void {
  db.prepare('DELETE FROM activity_log WHERE id <= (SELECT MAX(id) FROM activity_log) - ?').run(KEEP_ACTIVITY);
}

/** Newest first. `problems` keeps warnings and errors only. */
export function listActivity(
  db: Database,
  f: { limit: number; runId?: number; kind?: string; problems?: boolean },
): ActivityEntry[] {
  const where: string[] = [];
  const args: unknown[] = [];
  if (f.runId !== undefined) {
    where.push('run_id = ?');
    args.push(f.runId);
  }
  if (f.kind) {
    where.push('kind = ?');
    args.push(f.kind);
  }
  if (f.problems) where.push("level <> 'info'");
  const sql = `SELECT * FROM activity_log ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY id DESC LIMIT ?`;
  return (db.prepare(sql).all(...args, f.limit) as ActivityRow[]).map(toActivity);
}
