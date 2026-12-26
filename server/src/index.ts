import fs from 'fs';
import http from 'http';
import net from 'net';
import os from 'os';
import path from 'path';
import { Server } from 'socket.io';
import { startBroker } from './mqtt/broker';
import { startSimArm, type SimArm } from './arm/simArm';
import { ArmGateway } from './arm/armGateway';
import { ControlLock } from './control/controlLock';
import { openDb } from './db/db';
import { CameraHub } from './camera/cameraHub';
import { startSimCamera } from './camera/simCamera';
import { createHttpApp } from './http/app';
import { attachSocket } from './realtime/socket';
import { Machine } from './machine/machine';
import { config, DEFAULT_LIMITS } from './config';
import type { ClientToServerEvents, ServerToClientEvents } from '../../shared/protocol';
import { CAMERA_PATHS } from '../../shared/protocol';

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, () => {
      const { port } = s.address() as net.AddressInfo;
      s.close(() => resolve(port));
    });
  });
}

export async function startServer(
  opts: Partial<typeof config> = {},
): Promise<{ httpUrl: string; mqttUrl: string; close(): Promise<void> }> {
  const cfg = { ...config, ...opts };
  const mqttPort = cfg.mqttPort === 0 ? await freePort() : cfg.mqttPort;
  const mqttUrl = `mqtt://127.0.0.1:${mqttPort}`;

  const broker = await startBroker(mqttPort);
  let sim: SimArm | null = null;
  let gateway: ArmGateway | null = null;
  let db: ReturnType<typeof openDb> | null = null;
  let machine: Machine | null = null;
  let io: Server<ClientToServerEvents, ServerToClientEvents> | null = null;
  let httpServer: http.Server | null = null;
  let camera: CameraHub | null = null;
  let simCamera: { close(): Promise<void> } | null = null;
  const closeAll = async (): Promise<void> => {
    await simCamera?.close();
    await camera?.close();
    httpServer?.closeAllConnections(); // open MJPEG viewers / keep-alive sockets would stall close()
    if (io) await io.close(); // also closes the http server it is attached to
    if (httpServer?.listening) await new Promise<void>((r) => httpServer!.close(() => r()));
    machine?.close();
    if (gateway) await gateway.close();
    if (sim) await sim.close();
    await broker.close();
    db?.close();
  };

  try {
    if (cfg.armMode === 'sim') sim = await startSimArm(mqttUrl, DEFAULT_LIMITS);
    gateway = await ArmGateway.connect(mqttUrl);
    db = openDb(cfg.dbPath);
    const lock = new ControlLock();
    machine = new Machine(gateway, db, DEFAULT_LIMITS);

    httpServer = http.createServer();
    io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
      cors: { origin: '*' },
      destroyUpgrade: false, // keep the camera ingest upgrade alive
    });
    camera = new CameraHub();
    camera.attach(httpServer);
    const app = createHttpApp({
      db,
      camera,
      uploadsDir: cfg.uploadsDir,
      machine,
      sim,
      onTasksChanged: () => io!.emit('tasks:changed'),
      onChange: ({ bins, event }) => {
        if (bins) io!.emit('bins:update', bins);
        if (event) io!.emit('history:new', event);
      },
    });
    httpServer.on('request', app);
    attachSocket(io, gateway, lock, machine, camera);

    await new Promise<void>((resolve, reject) => {
      httpServer!.once('error', reject);
      httpServer!.listen(cfg.httpPort, () => resolve());
    });
    const httpPort = (httpServer.address() as net.AddressInfo).port;
    if (cfg.camMode === 'sim') {
      try {
        simCamera = await startSimCamera(`ws://127.0.0.1:${httpPort}${CAMERA_PATHS.ingest}`);
      } catch (e) {
        console.warn('sim camera failed to start, continuing with the camera offline:', e);
      }
    }
    return { httpUrl: `http://127.0.0.1:${httpPort}`, mqttUrl, close: closeAll };
  } catch (err) {
    await closeAll();
    throw err;
  }
}

function lanIp(): string {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list ?? []) if (i.family === 'IPv4' && !i.internal) return i.address;
  }
  return 'localhost';
}

if (require.main === module) {
  fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
  fs.mkdirSync(config.uploadsDir, { recursive: true });
  startServer()
    .then(() => {
      const ip = lanIp();
      console.log(
        `SortArm server: http://${ip}:${config.httpPort} · MQTT ${ip}:${config.mqttPort} · arm: ${config.armMode} · cam: ${config.camMode}`,
      );
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
