import net from 'net';
import { startBroker } from '../src/mqtt/broker';
import { startSimArm } from '../src/arm/simArm';
import { ArmGateway } from '../src/arm/armGateway';
import { DEFAULT_LIMITS } from '../src/config';
import type { ArmState } from '../../shared/protocol';

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address() as net.AddressInfo;
      s.close(() => resolve(port));
    });
    s.on('error', reject);
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function until(cond: () => boolean, ms = 3000): Promise<void> {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error('timeout waiting for condition');
    await sleep(20);
  }
}

describe('gateway + sim arm', () => {
  let broker: { close(): Promise<void> };
  let sim: { close(): Promise<void> } | null = null;
  let gw: ArmGateway;
  let url: string;

  beforeAll(async () => {
    const port = await freePort();
    url = `mqtt://127.0.0.1:${port}`;
    broker = await startBroker(port);
    sim = await startSimArm(url, DEFAULT_LIMITS);
    gw = await ArmGateway.connect(url);
  });

  afterAll(async () => {
    await gw.close();
    if (sim) await sim.close();
    await broker.close();
  });

  test('reports online then released state', async () => {
    await until(() => gw.online && gw.lastState !== null);
    expect(gw.lastState).toEqual({ mode: 'released', base: null, right: null, left: null, gripper: null });
  });

  test('home then jog right moves right angle up', async () => {
    gw.send({ type: 'home' });
    await until(() => gw.lastState?.mode === 'ready');
    const start = gw.lastState as ArmState;
    expect(start.right).toBe(DEFAULT_LIMITS.right.home);
    for (let i = 0; i < 10; i++) {
      gw.send({ type: 'jog', joint: 'right', dir: 1, speed: 'fast' });
      await sleep(100);
    }
    await sleep(150);
    expect((gw.lastState as ArmState).right).toBeGreaterThan(90);
  });

  test('closing sim emits connection offline', async () => {
    let timer: NodeJS.Timeout | undefined;
    const offline = new Promise<{ online: boolean } | 'timeout'>((resolve) => {
      timer = setTimeout(() => resolve('timeout'), 2000);
      gw.on('connection', (c) => {
        if (!c.online) resolve(c);
      });
    });
    const s = sim!;
    sim = null;
    await s.close();
    const result = await offline;
    clearTimeout(timer);
    expect(result).toEqual({ online: false });
    expect(gw.online).toBe(false);
  });
});
