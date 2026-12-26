import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import type { TaskStep } from '../../../shared/protocol';

const SEED_BINS = [
  { name: 'נייר', color: '#2f6fd6' },
  { name: 'פלסטיק', color: '#f2b705' },
  { name: 'מתכת', color: '#9a6238' },
];
const SEED_WASTE: Array<[string, string]> = [
  ['בקבוק פלסטיק', 'פלסטיק'],
  ['פחית', 'מתכת'],
  ['קרטון', 'נייר'],
  ['נייר מקומט', 'נייר'],
  ['כוס פלסטיק', 'פלסטיק'],
  ['מכסה מתכת', 'מתכת'],
];

/** The assignment's example task. The angles fit DEFAULT_LIMITS; the points must be taught on the real arm. */
const EXAMPLE_STEPS: TaskStep[] = [
  { type: 'home', label: 'מעבר לנקודת התחלה' },
  { type: 'grip', label: 'פתיחת תפסנית', open: true },
  { type: 'move', label: 'הגעה לנקודת איסוף', base: 50, right: 110, left: 80, speed: 'normal' },
  { type: 'grip', label: 'אחיזת האובייקט', open: false },
  { type: 'move', label: 'הרמה', right: 90, left: 100, speed: 'normal' },
  { type: 'move', label: 'העברה לנקודת היעד', base: 120, speed: 'normal' },
  { type: 'move', label: 'הורדה ביעד', right: 110, left: 80, speed: 'normal' },
  { type: 'grip', label: 'שחרור האובייקט', open: true },
  { type: 'home', label: 'חזרה לנקודת ההתחלה' },
];

export function openDb(file: string): Database.Database {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma('foreign_keys = ON');
  db.exec(`
    CREATE TABLE IF NOT EXISTS bins (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      color TEXT NOT NULL,
      capacity INTEGER NOT NULL DEFAULT 20,
      count INTEGER NOT NULL DEFAULT 0,
      slot INTEGER
    );
    CREATE TABLE IF NOT EXISTS waste_types (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      bin_id INTEGER NOT NULL REFERENCES bins(id),
      photo_path TEXT
    );
    CREATE TABLE IF NOT EXISTS sort_events (
      id INTEGER PRIMARY KEY,
      waste_type_id INTEGER NOT NULL,
      bin_id INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      photo_path TEXT
    );
    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      steps TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS task_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id TEXT NOT NULL UNIQUE,
      task_id INTEGER NOT NULL,
      task_name TEXT NOT NULL,
      steps TEXT NOT NULL,
      status TEXT NOT NULL,
      step_index INTEGER NOT NULL DEFAULT 0,
      started_at TEXT NOT NULL,
      ended_at TEXT,
      error TEXT,
      actor TEXT
    );
    CREATE TABLE IF NOT EXISTS activity_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      at TEXT NOT NULL,
      level TEXT NOT NULL,
      kind TEXT NOT NULL,
      code TEXT NOT NULL,
      message TEXT NOT NULL,
      run_id INTEGER,
      step_index INTEGER,
      actor TEXT,
      data TEXT
    );
    CREATE INDEX IF NOT EXISTS activity_run ON activity_log(run_id);
  `);
  const empty = (db.prepare('SELECT COUNT(*) AS n FROM bins').get() as { n: number }).n === 0;
  if (empty) {
    const insBin = db.prepare('INSERT INTO bins (name, color) VALUES (?, ?)');
    const insWt = db.prepare('INSERT INTO waste_types (name, bin_id) VALUES (?, ?)');
    db.transaction(() => {
      const ids = new Map<string, number>();
      for (const b of SEED_BINS) ids.set(b.name, Number(insBin.run(b.name, b.color).lastInsertRowid));
      for (const [name, bin] of SEED_WASTE) insWt.run(name, ids.get(bin)!);
    })();
  }
  // Seeded once per database, so deleting the example keeps it deleted.
  if (db.pragma('user_version', { simple: true }) === 0) {
    db.prepare('INSERT INTO tasks (name, steps, updated_at) VALUES (?, ?, ?)').run(
      'העברת אובייקט (דוגמה)',
      JSON.stringify(EXAMPLE_STEPS),
      new Date().toISOString(),
    );
    db.pragma('user_version = 1');
  }
  return db;
}
