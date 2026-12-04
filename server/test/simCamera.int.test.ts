import http from 'http';
import sharp from 'sharp';
import { io as connectClient, type Socket } from 'socket.io-client';
import { startServer } from '../src/index';
import type { CameraStatus, ClientToServerEvents, ServerToClientEvents } from '../../shared/protocol';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(cond: () => boolean, ms = 4000): Promise<void> {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error('timeout waiting for condition');
    await sleep(20);
  }
}

describe('sim camera e2e', () => {
  let server: Awaited<ReturnType<typeof startServer>>;
  let client: Socket<ServerToClientEvents, ClientToServerEvents>;
  const statuses: CameraStatus[] = [];
  const reqs: http.ClientRequest[] = [];

  function get(p: string): Promise<{ status: number; type?: string; body: Buffer }> {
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
  function openStream() {
    return new Promise<{ req: http.ClientRequest; chunks: Buffer[] }>((resolve, reject) => {
      const req = http.get(`${server.httpUrl}/camera/stream`, (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (d: Buffer) => chunks.push(d));
        resolve({ req, chunks });
      });
      req.on('error', reject);
      reqs.push(req);
    });
  }
  const countParts = (chunks: Buffer[]) =>
    Buffer.concat(chunks).toString('latin1').split('Content-Type: image/jpeg').length - 1;

  beforeAll(async () => {
    server = await startServer({ camMode: 'sim', armMode: 'sim', httpPort: 0, mqttPort: 0, dbPath: ':memory:' });
    client = connectClient(server.httpUrl, { transports: ['websocket'] }) as Socket<
      ServerToClientEvents,
      ClientToServerEvents
    >;
    client.on('camera:status', (s) => statuses.push(s));
  });
  afterAll(async () => {
    reqs.forEach((r) => r.destroy());
    client.close();
    await server.close();
  });

  it('is online but sends nothing without viewers', async () => {
    await until(() => statuses.some((s) => s.online));
    await sleep(500);
    expect((await get('/camera/snapshot')).status).toBe(404);
  });

  it('streams JPEG frames while a viewer watches', async () => {
    const { chunks } = await openStream();
    await sleep(1000);
    expect(countParts(chunks)).toBeGreaterThanOrEqual(3);
    const snap = await get('/camera/snapshot');
    expect(snap.status).toBe(200);
    const meta = await sharp(snap.body).metadata();
    expect({ width: meta.width, height: meta.height, format: meta.format }).toEqual({
      width: 320,
      height: 240,
      format: 'jpeg',
    });
  });

  it('stops when the viewer leaves', async () => {
    reqs.forEach((r) => r.destroy());
    await sleep(500);
    const before = (await get('/camera/snapshot')).body;
    await sleep(500);
    const after = (await get('/camera/snapshot')).body;
    expect(after.equals(before)).toBe(true);
  });
});
