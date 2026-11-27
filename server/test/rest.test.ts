import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import sharp from 'sharp';
import type { Database } from 'better-sqlite3';
import { openDb } from '../src/db/db';
import { createHttpApp } from '../src/http/app';
import type { Bin, SortEventView } from '../../shared/protocol';

let db: Database;
let uploadsDir: string;
let onChange: jest.Mock;
let app: ReturnType<typeof createHttpApp>;

beforeEach(() => {
  db = openDb(':memory:');
  uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sortarm-up-'));
  onChange = jest.fn();
  app = createHttpApp({ db, uploadsDir, onChange });
});

afterEach(() => {
  db.close();
  fs.rmSync(uploadsDir, { recursive: true, force: true });
});

describe('REST API', () => {
  it('seeds 3 bins and 6 waste types', async () => {
    const bins = await request(app).get('/api/bins');
    expect(bins.body.map((b: Bin) => b.name)).toEqual(['נייר', 'פלסטיק', 'מתכת']);
    const wt = await request(app).get('/api/waste-types');
    expect(wt.body).toHaveLength(6);
  });

  it('GET /api/bins returns fillPercent', async () => {
    db.prepare('UPDATE bins SET count = 5 WHERE id = 1').run();
    const res = await request(app).get('/api/bins');
    expect(res.body[0]).toMatchObject({ count: 5, capacity: 20, fillPercent: 25 });
  });

  it('create, rename and delete a bin', async () => {
    const created = await request(app).post('/api/bins').send({ name: 'זכוכית', color: '#2e9e5b' });
    expect(created.status).toBe(201);
    const id = created.body.id;
    const renamed = await request(app).patch(`/api/bins/${id}`).send({ name: 'בקבוקים' });
    expect(renamed.body.name).toBe('בקבוקים');
    expect((await request(app).delete(`/api/bins/${id}`)).status).toBe(204);
    const bins = await request(app).get('/api/bins');
    expect(bins.body).toHaveLength(3);
    expect(onChange).toHaveBeenCalledTimes(3);
  });

  it('deleting a bin with waste types returns 409 and keeps it', async () => {
    const res = await request(app).delete('/api/bins/1');
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('בפח הזה יש סוגי פסולת. העבירו אותם לפח אחר קודם.');
    expect((await request(app).get('/api/bins')).body).toHaveLength(3);
  });

  it('color must be from BIN_PALETTE', async () => {
    const res = await request(app).post('/api/bins').send({ name: 'x', color: '#000000' });
    expect(res.status).toBe(400);
    expect(typeof res.body.error).toBe('string');
  });

  it('search waste types by q', async () => {
    const res = await request(app).get('/api/waste-types').query({ q: 'מכסה' });
    expect(res.body.map((w: { name: string }) => w.name)).toEqual(['מכסה מתכת']);
  });

  it('photo upload resizes to max 1024', async () => {
    const big = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: '#888' } })
      .jpeg()
      .toBuffer();
    const res = await request(app).post('/api/waste-types/1/photo').attach('photo', big, 'big.jpg');
    expect(res.status).toBe(200);
    expect(res.body.photoUrl).toMatch(/^\/uploads\/wt-1-\d+\.jpg$/);
    const file = path.join(uploadsDir, path.basename(res.body.photoUrl));
    const meta = await sharp(file).metadata();
    expect(Math.max(meta.width!, meta.height!)).toBeLessThanOrEqual(1024);
    const served = await request(app).get(res.body.photoUrl);
    expect(served.status).toBe(200);
    // replacing deletes the previous file
    await new Promise((r) => setTimeout(r, 5));
    const res2 = await request(app).post('/api/waste-types/1/photo').attach('photo', big, 'big.jpg');
    expect(fs.existsSync(file)).toBe(false);
    expect(fs.existsSync(path.join(uploadsDir, path.basename(res2.body.photoUrl)))).toBe(true);
  });

  it('non-image upload returns 415', async () => {
    const res = await request(app)
      .post('/api/waste-types/1/photo')
      .attach('photo', Buffer.from('hello'), { filename: 'a.txt', contentType: 'text/plain' });
    expect(res.status).toBe(415);
    expect(res.body.error).toBe('הקובץ אינו תמונה');
  });

  it('simulate creates an event, increments count, calls onChange with bins and event', async () => {
    const res = await request(app).post('/api/sort-events/simulate');
    expect(res.status).toBe(201);
    const ev: SortEventView = res.body;
    expect(ev.wasteTypeName).toBeTruthy();
    const call = onChange.mock.calls[0][0];
    expect(call.event).toEqual(ev);
    const total = (call.bins as Bin[]).reduce((s, b) => s + b.count, 0);
    expect(total).toBe(1);
    const list = await request(app).get('/api/sort-events?limit=10');
    expect(list.body).toHaveLength(1);
    expect(list.body[0].id).toBe(ev.id);
  });

  it('empty resets count', async () => {
    db.prepare('UPDATE bins SET count = 7 WHERE id = 2').run();
    const res = await request(app).post('/api/bins/2/empty');
    expect(res.body.count).toBe(0);
    expect(onChange).toHaveBeenCalledWith({ bins: expect.any(Array) });
  });

  it('event photo follows the waste type current photo; stored column stays NULL', async () => {
    const img = await sharp({ create: { width: 100, height: 100, channels: 3, background: '#888' } })
      .jpeg()
      .toBuffer();
    db.prepare('DELETE FROM waste_types WHERE id != 1').run();
    const up = await request(app).post('/api/waste-types/1/photo').attach('photo', img, 'a.jpg');
    const sim = await request(app).post('/api/sort-events/simulate');
    expect(sim.body.photoUrl).toBe(up.body.photoUrl);
    const row = db.prepare('SELECT photo_path FROM sort_events WHERE id = ?').get(sim.body.id) as {
      photo_path: string | null;
    };
    expect(row.photo_path).toBeNull();
    await new Promise((r) => setTimeout(r, 5));
    const up2 = await request(app).post('/api/waste-types/1/photo').attach('photo', img, 'a.jpg');
    const list = await request(app).get('/api/sort-events');
    expect(list.body[0].photoUrl).toBe(up2.body.photoUrl);
    expect(list.body[0].photoUrl).not.toBe(up.body.photoUrl);
  });

  it('event of a deleted waste type or bin falls back to a placeholder', async () => {
    db.prepare(
      "INSERT INTO sort_events (waste_type_id, bin_id, created_at) VALUES (999, 998, '2026-01-01T00:00:00.000Z')",
    ).run();
    const list = await request(app).get('/api/sort-events');
    expect(list.body[0]).toMatchObject({
      wasteTypeName: 'נמחק',
      binName: 'נמחק',
      binColor: '#6b7588',
      photoUrl: null,
    });
  });

  it('oversized JSON body returns 413 with a Hebrew message', async () => {
    const res = await request(app)
      .post('/api/bins')
      .send({ name: 'x'.repeat(200 * 1024), color: '#2f6fd6' });
    expect(res.status).toBe(413);
    expect(res.body.error).toBe('הבקשה גדולה מדי');
  });
});
