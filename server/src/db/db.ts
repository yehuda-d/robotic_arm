import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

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
  return db;
}
