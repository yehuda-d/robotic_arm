import express from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import sharp from 'sharp';
import { z } from 'zod';
import type { Database } from 'better-sqlite3';
import { BIN_PALETTE, CAMERA_PATHS } from '../../../shared/protocol';
import type { Bin, SortEventView } from '../../../shared/protocol';
import * as repos from '../db/repos';
import type { CameraHub } from '../camera/cameraHub';

export interface HttpAppDeps {
  db: Database;
  uploadsDir: string;
  onChange: (e: { bins?: Bin[]; event?: SortEventView }) => void;
  camera?: CameraHub;
}

const ERR = {
  invalid: 'הנתונים שנשלחו אינם תקינים',
  notFound: 'לא נמצא',
  binHasTypes: 'בפח הזה יש סוגי פסולת. העבירו אותם לפח אחר קודם.',
  tooLarge: 'הבקשה גדולה מדי',
  notImage: 'הקובץ אינו תמונה',
  noWasteTypes: 'אין סוגי פסולת להדמיה',
  server: 'שגיאת שרת',
  noCameraFrame: 'אין תמונה מהמצלמה',
};

const name = z.string().trim().min(1).max(60);
const color = z.enum(BIN_PALETTE);
const capacity = z.number().int().min(1).max(1000);
const binCreate = z.object({ name, color, capacity: capacity.optional() });
const binPatch = z
  .object({ name, color, capacity, slot: z.number().int().min(0).nullable() })
  .partial();
const wtCreate = z.object({ name, binId: z.number().int() });
const wtPatch = z.object({ name, binId: z.number().int() }).partial();
const limitQ = z.coerce.number().int().min(1).max(100).default(10);

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export function createHttpApp({ db, uploadsDir, onChange, camera }: HttpAppDeps): express.Express {
  const app = express();
  fs.mkdirSync(uploadsDir, { recursive: true });
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', req.header('Access-Control-Request-Headers') ?? 'Content-Type');
    if (req.method === 'OPTIONS') return void res.status(204).end();
    next();
  });
  app.use(express.json());
  app.use('/uploads', express.static(uploadsDir));

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 15 * 1024 * 1024 },
  });

  const parse = <T extends z.ZodType>(schema: T, data: unknown): z.infer<T> => {
    const r = schema.safeParse(data);
    if (!r.success) throw new HttpError(400, ERR.invalid);
    return r.data;
  };
  const idParam = (req: express.Request): number => parse(z.coerce.number().int(), req.params.id);
  const notify = () => onChange({ bins: repos.listBins(db) });
  const removeFile = (file: string | null | undefined) => {
    if (file) fs.rmSync(path.join(uploadsDir, path.basename(file)), { force: true });
  };
  const requireBin = (id: number) => {
    if (!repos.getBin(db, id)) throw new HttpError(400, ERR.invalid);
  };

  // ---- bins
  app.get('/api/bins', (_req, res) => {
    res.json(repos.listBins(db));
  });
  app.post('/api/bins', (req, res) => {
    const bin = repos.createBin(db, parse(binCreate, req.body));
    notify();
    res.status(201).json(bin);
  });
  app.patch('/api/bins/:id', (req, res) => {
    const bin = repos.updateBin(db, idParam(req), parse(binPatch, req.body));
    if (!bin) throw new HttpError(404, ERR.notFound);
    notify();
    res.json(bin);
  });
  app.delete('/api/bins/:id', (req, res) => {
    const id = idParam(req);
    if (!repos.getBin(db, id)) throw new HttpError(404, ERR.notFound);
    if (repos.binHasWasteTypes(db, id)) throw new HttpError(409, ERR.binHasTypes);
    repos.deleteBin(db, id);
    notify();
    res.status(204).end();
  });
  app.post('/api/bins/:id/empty', (req, res) => {
    const bin = repos.emptyBin(db, idParam(req));
    if (!bin) throw new HttpError(404, ERR.notFound);
    notify();
    res.json(bin);
  });

  // ---- waste types
  app.get('/api/waste-types', (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    res.json(repos.listWasteTypes(db, q));
  });
  app.post('/api/waste-types', (req, res) => {
    const v = parse(wtCreate, req.body);
    requireBin(v.binId);
    res.status(201).json(repos.createWasteType(db, v));
  });
  app.patch('/api/waste-types/:id', (req, res) => {
    const v = parse(wtPatch, req.body);
    if (v.binId !== undefined) requireBin(v.binId);
    const wt = repos.updateWasteType(db, idParam(req), v);
    if (!wt) throw new HttpError(404, ERR.notFound);
    res.json(wt);
  });
  app.delete('/api/waste-types/:id', (req, res) => {
    const photo = repos.deleteWasteType(db, idParam(req));
    if (photo === undefined) throw new HttpError(404, ERR.notFound);
    removeFile(photo);
    res.status(204).end();
  });
  app.post('/api/waste-types/:id/photo', upload.single('photo'), async (req, res) => {
    const id = idParam(req);
    if (!repos.getWasteType(db, id)) throw new HttpError(404, ERR.notFound);
    const file = req.file;
    if (!file || !file.mimetype.startsWith('image/')) throw new HttpError(415, ERR.notImage);
    let out: Buffer;
    try {
      out = await sharp(file.buffer)
        .rotate()
        .resize(1024, 1024, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 82 })
        .toBuffer();
    } catch {
      throw new HttpError(415, ERR.notImage);
    }
    const filename = `wt-${id}-${Date.now()}.jpg`;
    fs.writeFileSync(path.join(uploadsDir, filename), out);
    const previous = repos.setWasteTypePhoto(db, id, filename);
    if (previous !== filename) removeFile(previous);
    res.json(repos.getWasteType(db, id));
  });

  // ---- sort events
  app.get('/api/sort-events', (req, res) => {
    res.json(repos.listSortEvents(db, parse(limitQ, req.query.limit)));
  });
  app.post('/api/sort-events/simulate', (_req, res) => {
    const event = repos.simulateSortEvent(db);
    if (!event) throw new HttpError(409, ERR.noWasteTypes);
    onChange({ bins: repos.listBins(db), event });
    res.status(201).json(event);
  });

  // ---- camera
  if (camera) {
    app.get(CAMERA_PATHS.stream, (_req, res) => camera.addViewer(res));
    app.get(CAMERA_PATHS.snapshot, (_req, res) => {
      const frame = camera.latestFrame;
      if (!frame) throw new HttpError(404, ERR.noCameraFrame);
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'no-store');
      res.end(frame);
    });
  }

  // ---- errors (JSON bodies, Hebrew messages)
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof HttpError) return void res.status(err.status).json({ error: err.message });
    if (err instanceof multer.MulterError) return void res.status(400).json({ error: ERR.invalid });
    if (err instanceof SyntaxError) return void res.status(400).json({ error: ERR.invalid });
    const status = (err as { status?: unknown } | null)?.status;
    if (typeof status === 'number' && status >= 400 && status < 500) {
      return void res.status(status).json({ error: status === 413 ? ERR.tooLarge : ERR.invalid });
    }
    console.error(err);
    res.status(500).json({ error: ERR.server });
  });

  return app;
}
