import type { Database } from 'better-sqlite3';
import { fillPercent } from '../../../shared/protocol';
import type { Bin, SortEventView, WasteType } from '../../../shared/protocol';

interface BinRow {
  id: number;
  name: string;
  color: string;
  capacity: number;
  count: number;
  slot: number | null;
}
interface WtRow {
  id: number;
  name: string;
  bin_id: number;
  photo_path: string | null;
}

const toBin = (r: BinRow): Bin => ({ ...r, fillPercent: fillPercent(r.count, r.capacity) });
const photoUrl = (p: string | null) => (p ? `/uploads/${p}` : null);
const toWt = (r: WtRow): WasteType => ({
  id: r.id,
  name: r.name,
  binId: r.bin_id,
  photoUrl: photoUrl(r.photo_path),
});

// ---- bins
export function listBins(db: Database): Bin[] {
  return (db.prepare('SELECT * FROM bins ORDER BY id').all() as BinRow[]).map(toBin);
}
export function getBin(db: Database, id: number): Bin | undefined {
  const r = db.prepare('SELECT * FROM bins WHERE id = ?').get(id) as BinRow | undefined;
  return r && toBin(r);
}
export function createBin(db: Database, v: { name: string; color: string; capacity?: number }): Bin {
  const info = db
    .prepare('INSERT INTO bins (name, color, capacity) VALUES (?, ?, ?)')
    .run(v.name, v.color, v.capacity ?? 20);
  return getBin(db, Number(info.lastInsertRowid))!;
}
export function updateBin(
  db: Database,
  id: number,
  v: { name?: string; color?: string; capacity?: number; slot?: number | null },
): Bin | undefined {
  const cur = db.prepare('SELECT * FROM bins WHERE id = ?').get(id) as BinRow | undefined;
  if (!cur) return undefined;
  const n = { ...cur, ...v };
  db.prepare('UPDATE bins SET name = ?, color = ?, capacity = ?, slot = ? WHERE id = ?').run(
    n.name,
    n.color,
    n.capacity,
    n.slot,
    id,
  );
  return getBin(db, id);
}
export function binHasWasteTypes(db: Database, id: number): boolean {
  return !!db.prepare('SELECT 1 FROM waste_types WHERE bin_id = ? LIMIT 1').get(id);
}
export function deleteBin(db: Database, id: number): boolean {
  return db.prepare('DELETE FROM bins WHERE id = ?').run(id).changes > 0;
}
export function emptyBin(db: Database, id: number): Bin | undefined {
  db.prepare('UPDATE bins SET count = 0 WHERE id = ?').run(id);
  return getBin(db, id);
}

// ---- waste types
export function listWasteTypes(db: Database, q?: string): WasteType[] {
  const rows = db.prepare('SELECT * FROM waste_types ORDER BY id').all() as WtRow[];
  const needle = q?.trim().toLowerCase();
  return rows.filter((r) => !needle || r.name.toLowerCase().includes(needle)).map(toWt);
}
export function getWasteType(db: Database, id: number): WasteType | undefined {
  const r = db.prepare('SELECT * FROM waste_types WHERE id = ?').get(id) as WtRow | undefined;
  return r && toWt(r);
}
export function createWasteType(db: Database, v: { name: string; binId: number }): WasteType {
  const info = db.prepare('INSERT INTO waste_types (name, bin_id) VALUES (?, ?)').run(v.name, v.binId);
  return getWasteType(db, Number(info.lastInsertRowid))!;
}
export function updateWasteType(
  db: Database,
  id: number,
  v: { name?: string; binId?: number },
): WasteType | undefined {
  const cur = db.prepare('SELECT * FROM waste_types WHERE id = ?').get(id) as WtRow | undefined;
  if (!cur) return undefined;
  db.prepare('UPDATE waste_types SET name = ?, bin_id = ? WHERE id = ?').run(
    v.name ?? cur.name,
    v.binId ?? cur.bin_id,
    id,
  );
  return getWasteType(db, id);
}
export function deleteWasteType(db: Database, id: number): string | null | undefined {
  const cur = db.prepare('SELECT photo_path FROM waste_types WHERE id = ?').get(id) as
    | { photo_path: string | null }
    | undefined;
  if (!cur) return undefined;
  db.prepare('DELETE FROM waste_types WHERE id = ?').run(id);
  return cur.photo_path;
}
/** Sets the photo and returns the previous file name (to delete), or undefined if no such waste type. */
export function setWasteTypePhoto(db: Database, id: number, file: string): string | null | undefined {
  const cur = db.prepare('SELECT photo_path FROM waste_types WHERE id = ?').get(id) as
    | { photo_path: string | null }
    | undefined;
  if (!cur) return undefined;
  db.prepare('UPDATE waste_types SET photo_path = ? WHERE id = ?').run(file, id);
  return cur.photo_path;
}

// ---- sort events
interface EventRow {
  id: number;
  waste_type_name: string | null;
  bin_name: string | null;
  bin_color: string | null;
  created_at: string;
  photo_path: string | null;
}
const EVENT_SELECT = `
  SELECT e.id, w.name AS waste_type_name, b.name AS bin_name, b.color AS bin_color,
         e.created_at, COALESCE(e.photo_path, w.photo_path) AS photo_path
  FROM sort_events e
  LEFT JOIN waste_types w ON w.id = e.waste_type_id
  LEFT JOIN bins b ON b.id = e.bin_id`;
const DELETED_NAME = 'נמחק';
const DELETED_COLOR = '#6b7588';
const toEvent = (r: EventRow): SortEventView => ({
  id: r.id,
  wasteTypeName: r.waste_type_name ?? DELETED_NAME,
  binName: r.bin_name ?? DELETED_NAME,
  binColor: r.bin_color ?? DELETED_COLOR,
  createdAt: r.created_at,
  photoUrl: photoUrl(r.photo_path),
});

export function listSortEvents(db: Database, limit: number): SortEventView[] {
  const rows = db.prepare(`${EVENT_SELECT} ORDER BY e.id DESC LIMIT ?`).all(limit) as EventRow[];
  return rows.map(toEvent);
}

/** Inserts a sort event for a random waste type and increments the bin count. */
export function simulateSortEvent(db: Database): SortEventView | undefined {
  return db.transaction(() => {
    const wt = db.prepare('SELECT * FROM waste_types ORDER BY RANDOM() LIMIT 1').get() as WtRow | undefined;
    if (!wt) return undefined;
    const info = db
      .prepare('INSERT INTO sort_events (waste_type_id, bin_id, created_at, photo_path) VALUES (?, ?, ?, ?)')
      .run(wt.id, wt.bin_id, new Date().toISOString(), null);
    db.prepare('UPDATE bins SET count = count + 1 WHERE id = ?').run(wt.bin_id);
    const row = db.prepare(`${EVENT_SELECT} WHERE e.id = ?`).get(info.lastInsertRowid) as EventRow;
    return toEvent(row);
  })();
}
