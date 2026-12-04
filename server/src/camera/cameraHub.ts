import { EventEmitter } from 'events';
import type http from 'http';
import type { Duplex } from 'stream';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import { CAMERA_PATHS, type CameraStatus } from '../../../shared/protocol';

const MAX_FRAME_BYTES = 512 * 1024;
const PING_INTERVAL_MS = 2000;
const BOUNDARY = 'frame';

function isJpeg(data: Buffer): boolean {
  return data.length >= 2 && data[0] === 0xff && data[1] === 0xd8;
}

function toBuffer(data: RawData): Buffer {
  if (Array.isArray(data)) return Buffer.concat(data);
  return Buffer.isBuffer(data) ? data : Buffer.from(data);
}

/** Relays JPEG frames from one ESP32-CAM (WebSocket ingest) to any number of MJPEG viewers. */
export class CameraHub extends EventEmitter {
  private readonly idleTimeoutMs: number;
  private readonly maxViewerBacklog: number;
  private readonly wss = new WebSocketServer({ noServer: true, maxPayload: MAX_FRAME_BYTES });
  private readonly viewers = new Set<http.ServerResponse>();
  private source: WebSocket | null = null;
  private lastSeen = 0;
  private frame: Buffer | null = null;
  private frameCount = 0;
  private current: CameraStatus = { online: false, fps: 0 };
  private readonly timers: NodeJS.Timeout[] = [];
  private server: http.Server | null = null;
  private onUpgrade: ((req: http.IncomingMessage, socket: Duplex, head: Buffer) => void) | null = null;

  constructor(opts: { idleTimeoutMs?: number; maxViewerBacklog?: number } = {}) {
    super();
    this.idleTimeoutMs = opts.idleTimeoutMs ?? 5000;
    this.maxViewerBacklog = opts.maxViewerBacklog ?? 1_000_000;
    this.timers.push(setInterval(() => this.tickFps(), 1000), setInterval(() => this.checkLiveness(), PING_INTERVAL_MS));
    for (const t of this.timers) t.unref();
  }

  get status(): CameraStatus {
    return this.current;
  }
  get latestFrame(): Buffer | null {
    return this.frame;
  }
  get viewerCount(): number {
    return this.viewers.size;
  }

  attach(server: http.Server): void {
    this.server = server;
    this.onUpgrade = (req, socket, head) => {
      const pathname = (req.url ?? '').split('?')[0];
      if (pathname !== CAMERA_PATHS.ingest) return; // leave other upgrades (socket.io) alone
      this.wss.handleUpgrade(req, socket, head, (ws) => this.adopt(ws));
    };
    server.on('upgrade', this.onUpgrade);
  }

  addViewer(res: http.ServerResponse): void {
    res.writeHead(200, {
      'Content-Type': `multipart/x-mixed-replace; boundary=${BOUNDARY}`,
      'Cache-Control': 'no-store',
      Connection: 'close',
    });
    res.flushHeaders();
    this.viewers.add(res);
    const remove = (): void => {
      if (!this.viewers.delete(res)) return;
      if (this.viewers.size === 0) this.sendControl(false);
    };
    res.on('close', remove);
    res.on('error', remove);
    if (this.viewers.size === 1) this.sendControl(true);
    if (this.frame) this.writeFrame(res, this.frame);
  }

  async close(): Promise<void> {
    for (const t of this.timers) clearInterval(t);
    if (this.server && this.onUpgrade) this.server.off('upgrade', this.onUpgrade);
    for (const res of this.viewers) res.end();
    this.viewers.clear();
    this.source = null;
    for (const ws of this.wss.clients) ws.terminate();
    await new Promise<void>((resolve) => this.wss.close(() => resolve()));
  }

  private adopt(ws: WebSocket): void {
    const previous = this.source;
    this.source = ws;
    this.lastSeen = Date.now();
    if (previous) {
      previous.terminate(); // its handlers ignore events once it is no longer the source
    }
    ws.on('message', (data, isBinary) => {
      if (this.source !== ws) return;
      this.lastSeen = Date.now();
      if (!isBinary) return;
      this.onFrame(toBuffer(data));
    });
    ws.on('pong', () => this.source === ws && (this.lastSeen = Date.now()));
    ws.on('error', () => {});
    ws.on('close', () => {
      if (this.source !== ws) return;
      this.source = null;
      this.frame = null;
      this.frameCount = 0;
      this.setStatus({ online: false, fps: 0 });
    });
    this.setStatus({ online: true, fps: 0 });
    if (this.viewers.size > 0) this.sendControl(true);
  }

  private onFrame(buf: Buffer): void {
    if (!isJpeg(buf) || buf.length > MAX_FRAME_BYTES) return;
    this.frame = buf;
    this.frameCount++;
    for (const res of this.viewers) {
      if (res.writableLength > this.maxViewerBacklog) continue; // slow viewer: skip, never buffer
      this.writeFrame(res, buf);
    }
  }

  private writeFrame(res: http.ServerResponse, buf: Buffer): void {
    res.write(`--${BOUNDARY}\r\nContent-Type: image/jpeg\r\nContent-Length: ${buf.length}\r\n\r\n`);
    res.write(buf);
    res.write('\r\n');
  }

  private sendControl(stream: boolean): void {
    if (this.source?.readyState === WebSocket.OPEN) this.source.send(JSON.stringify({ stream }));
  }

  private tickFps(): void {
    const fps = this.source ? this.frameCount : 0;
    this.frameCount = 0;
    this.setStatus({ online: this.current.online, fps });
  }

  private checkLiveness(): void {
    const ws = this.source;
    if (!ws) return;
    if (Date.now() - this.lastSeen > this.idleTimeoutMs) return void ws.terminate();
    if (ws.readyState === WebSocket.OPEN) ws.ping();
  }

  private setStatus(next: CameraStatus): void {
    if (next.online === this.current.online && next.fps === this.current.fps) return;
    this.current = next;
    this.emit('status', next);
  }
}
