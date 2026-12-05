import WebSocket from 'ws';
import sharp from 'sharp';

const WIDTH = 320;
const HEIGHT = 240;

function clock(d: Date): string {
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
}

function renderFrame(): Promise<Buffer> {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}">` +
    `<rect width="${WIDTH}" height="${HEIGHT}" fill="#1b2430"/>` +
    `<text x="${WIDTH / 2}" y="110" font-size="28" fill="#e6edf3" text-anchor="middle">מצלמה מדומה</text>` +
    `<text x="${WIDTH / 2}" y="150" font-size="22" fill="#7ee787" text-anchor="middle">${clock(new Date())}</text>` +
    `</svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 70 }).toBuffer();
}

/** In-process fake ESP32-CAM: connects to the ingest socket and streams only while asked to. */
export async function startSimCamera(
  ingestUrl: string,
  opts: { fps?: number } = {},
): Promise<{ close(): Promise<void> }> {
  const fps = opts.fps ?? 10;
  await renderFrame(); // warm up sharp/fonts so the first streamed frame is not delayed
  const ws = new WebSocket(ingestUrl);
  let timer: NodeJS.Timeout | null = null;
  let rendering = false;

  const stop = () => {
    if (timer) clearInterval(timer);
    timer = null;
  };
  const start = () => {
    if (timer) return;
    timer = setInterval(() => {
      if (rendering || ws.readyState !== WebSocket.OPEN) return;
      rendering = true;
      renderFrame()
        .then((jpg) => {
          if (timer && ws.readyState === WebSocket.OPEN) ws.send(jpg, { binary: true });
        })
        .catch(() => {})
        .finally(() => {
          rendering = false;
        });
    }, 1000 / fps);
  };

  ws.on('message', (data, isBinary) => {
    if (isBinary) return;
    try {
      const msg = JSON.parse(data.toString());
      if (msg.stream === true) start();
      else if (msg.stream === false) stop();
    } catch {
      /* ignore */
    }
  });
  ws.on('close', stop);
  ws.on('error', () => {});

  await new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve());
    ws.once('error', reject);
  });

  return {
    close: () =>
      new Promise<void>((resolve) => {
        stop();
        if (ws.readyState === WebSocket.CLOSED) return resolve();
        ws.once('close', () => resolve());
        ws.close();
      }),
  };
}
