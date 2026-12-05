import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { EventEmitter } from 'events';
import WebSocket from 'ws';
import { io as connectClient, type Socket } from 'socket.io-client';
import { startServer } from '../src/index';
import { CameraHub } from '../src/camera/cameraHub';
import type { CameraStatus, ClientToServerEvents, ServerToClientEvents } from '../../shared/protocol';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 0xff, 0xd9]);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(cond: () => boolean, ms = 4000): Promise<void> {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error('timeout waiting for condition');
    await sleep(20);
  }
}

type Cam = { ws: WebSocket; texts: string[] };

describe('camera hub e2e', () => {
  let server: Awaited<ReturnType<typeof startServer>>;
  let uploadsDir: string;
  let wsUrl: string;
  const cams: WebSocket[] = [];
  const clients: Socket<ServerToClientEvents, ClientToServerEvents>[] = [];
  const reqs: http.ClientRequest[] = [];

  async function connectCam(): Promise<Cam> {
    const ws = new WebSocket(`${wsUrl}/camera/ingest`);
    const texts: string[] = [];
    ws.on('message', (d, isBinary) => {
      if (!isBinary) texts.push(d.toString());
    });
    cams.push(ws);
    await new Promise<void>((res, rej) => {
      ws.once('open', () => res());
      ws.once('error', rej);
    });
    return { ws, texts };
  }
  function statusClient() {
    const c = connectClient(server.httpUrl, { transports: ['websocket'] }) as Socket<
      ServerToClientEvents,
      ClientToServerEvents
    >;
    const statuses: CameraStatus[] = [];
    const conns: boolean[] = [];
    c.on('camera:status', (s) => statuses.push(s));
    c.on('arm:connection', (m) => conns.push(m.online));
    clients.push(c);
    return { c, statuses, conns };
  }
  function openStream() {
    return new Promise<{ req: http.ClientRequest; res: http.IncomingMessage; chunks: Buffer[] }>((resolve, reject) => {
      const req = http.get(`${server.httpUrl}/camera/stream`, (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (d: Buffer) => chunks.push(d));
        resolve({ req, res, chunks });
      });
      req.on('error', reject);
      reqs.push(req);
    });
  }
  async function get(p: string): Promise<{ status: number; type?: string; body: Buffer }> {
    return new Promise((resolve, reject) => {
      http
        .get(`${server.httpUrl}${p}`, (res) => {
          const b: Buffer[] = [];
          res.on('data', (d: Buffer) => b.push(d));
          res.on('end', () =>
            resolve({ status: res.statusCode!, type: res.headers['content-type'], body: Buffer.concat(b) }),
          );
        })
        .on('error', reject);
    });
  }

  beforeAll(async () => {
    uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sortarm-cam-'));
    server = await startServer({
      httpPort: 0,
      mqttPort: 0,
      dbPath: ':memory:',
      uploadsDir,
      armMode: 'sim',
      camMode: 'real',
    });
    wsUrl = server.httpUrl.replace('http', 'ws');
  });
  afterEach(async () => {
    while (reqs.length) reqs.pop()!.destroy();
    while (clients.length) clients.pop()!.close();
    while (cams.length) cams.pop()!.terminate();
    await sleep(50);
  });
  afterAll(async () => {
    await server.close();
    fs.rmSync(uploadsDir, { recursive: true, force: true });
  });

  test('snapshot returns 404 with a Hebrew error before any frame', async () => {
    const r = await get('/camera/snapshot');
    expect(r.status).toBe(404);
    expect(JSON.parse(r.body.toString())).toEqual({ error: 'אין תמונה מהמצלמה' });
  });

  test('status is online as soon as the camera connects, before any frame', async () => {
    const { statuses } = statusClient();
    await until(() => statuses.length > 0);
    expect(statuses[0]).toEqual({ online: false, fps: 0 });
    await connectCam();
    await until(() => statuses.some((s) => s.online));
    expect(statuses.find((s) => s.online)).toEqual({ online: true, fps: 0 });
  });

  test('camera gets stream:true when the first viewer opens /camera/stream and stream:false when it leaves', async () => {
    const cam = await connectCam();
    const v = await openStream();
    await until(() => cam.texts.includes('{"stream":true}'));
    v.req.destroy();
    await until(() => cam.texts.includes('{"stream":false}'));
  });

  test('stream sends multipart/x-mixed-replace and delivers a pushed frame', async () => {
    const cam = await connectCam();
    const v = await openStream();
    expect(v.res.headers['content-type']).toMatch(/^multipart\/x-mixed-replace; boundary=frame/);
    await until(() => cam.texts.includes('{"stream":true}'));
    cam.ws.send(JPEG);
    const expected = Buffer.concat([
      Buffer.from(`--frame\r\nContent-Type: image/jpeg\r\nContent-Length: ${JPEG.length}\r\n\r\n`),
      JPEG,
    ]);
    await until(() => Buffer.concat(v.chunks).includes(expected));
  });

  test('snapshot returns the latest frame', async () => {
    const cam = await connectCam();
    cam.ws.send(JPEG);
    let r = await get('/camera/snapshot');
    for (let i = 0; i < 50 && r.status !== 200; i++) {
      await sleep(20);
      r = await get('/camera/snapshot');
    }
    expect(r.status).toBe(200);
    expect(r.type).toBe('image/jpeg');
    expect(r.body.equals(JPEG)).toBe(true);
  });

  test('a second camera connection replaces the first', async () => {
    const { statuses } = statusClient();
    const a = await connectCam();
    const v = await openStream();
    await until(() => a.texts.includes('{"stream":true}'));
    const closedA = new Promise<void>((r) => a.ws.once('close', () => r()));
    const b = await connectCam();
    await closedA;
    await until(() => b.texts.includes('{"stream":true}'));
    await sleep(100);
    expect(statuses[statuses.length - 1].online).toBe(true);
    expect(v.res.destroyed).toBe(false);
  });

  test('garbage from the camera is ignored', async () => {
    const { statuses } = statusClient();
    const cam = await connectCam();
    await until(() => statuses.some((s) => s.online));
    cam.ws.send('hello');
    cam.ws.send(Buffer.from([1, 2, 3, 4]));
    await sleep(300);
    // connection still open: nothing was accepted as a frame
    expect(cam.ws.readyState).toBe(WebSocket.OPEN);
    expect((await get('/camera/snapshot')).status).toBe(404);
    expect(statuses[statuses.length - 1].online).toBe(true);
    // oversize message: ws drops the connection, server stays up
    cam.ws.send(Buffer.alloc(600 * 1024, 0xff));
    await until(() => cam.ws.readyState === WebSocket.CLOSED);
    expect((await get('/api/bins')).status).toBe(200);
  });

  test('status goes offline when the camera disconnects', async () => {
    const { statuses } = statusClient();
    const cam = await connectCam();
    await until(() => statuses.some((s) => s.online));
    cam.ws.close();
    await until(() => statuses[statuses.length - 1].online === false);
    expect(statuses[statuses.length - 1]).toEqual({ online: false, fps: 0 });
  });

  test('socket.io still connects while the camera ingest is attached', async () => {
    const { conns } = statusClient();
    await until(() => conns.length > 0);
    expect(conns[0]).toBe(true);
  });
});

describe('CameraHub slow viewer', () => {
  test('a slow viewer skips frames instead of buffering', () => {
    const hub = new CameraHub();
    const res = Object.assign(new EventEmitter(), {
      writableLength: 2_000_000,
      write: jest.fn(),
      writeHead: jest.fn(),
      setHeader: jest.fn(),
      flushHeaders: jest.fn(),
    });
    hub.addViewer(res as unknown as http.ServerResponse);
    res.write.mockClear();
    (hub as unknown as { onFrame(b: Buffer): void }).onFrame(JPEG);
    expect(res.write).not.toHaveBeenCalled();
    res.emit('close');
    expect(hub.viewerCount).toBe(0);
  });
});
