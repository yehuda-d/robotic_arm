# ESP32-CAM Live Video Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Live video from an ESP32-CAM on the manual-control screen of the SortArm app, relayed through the SortArm server, testable today with a simulated camera.

**Architecture:** The camera is a WebSocket client of the server (`/camera/ingest`) and pushes one complete JPEG per binary message, but only after the server tells it `{"stream":true}` (there is at least one viewer). A `CameraHub` in the server keeps the latest frame, fans frames out to viewers as MJPEG on `GET /camera/stream`, serves `GET /camera/snapshot`, and reports `camera:status` over Socket.IO. The app shows the MJPEG in a WebView (native) or `<img>` (web), only while the control screen is focused.

**Tech Stack:** Server: existing Node/TypeScript/express/socket.io stack plus `ws`. App: existing Expo 58 stack plus `react-native-webview`. Firmware: PlatformIO `espressif32@8.0.0`, board `esp32cam`, `esp_camera` (bundled with Arduino-ESP32), `links2004/WebSockets`.

**Spec:** `docs/superpowers/specs/2026-12-04-esp32cam-live-video-design.md`. Executors read both.

## Global Constraints

- All UI copy is Hebrew, RTL. Use the `app-design` skill and `@/theme/tokens` for every color, size and radius; no new hex values in components.
- Exact UI copy: tags `CAM · OFF`, `CAM · LIVE`, `CAM · ...`; texts `המצלמה לא מחוברת`, `התמונה לא מתעדכנת`; fullscreen close button label `סגור`; live video accessibility label `וידאו מהמצלמה, לחצו להגדלה`.
- Camera area on the control screen: height 180, full width, video `cover`. Fullscreen: 4:3, `contain`, no arm controls.
- Paths: `/camera/ingest` (WebSocket), `/camera/stream` (MJPEG), `/camera/snapshot` (JPEG). All on the existing HTTP server, port 3000.
- Server → camera control messages are text: exactly `{"stream":true}` / `{"stream":false}`. Camera → server frames are binary, one full JPEG each.
- `online` = an ingest connection is open (frames or not). Dead connection detection: 5000 ms without any message/pong.
- Stalled = stream open in the app and `fps === 0` for 3000 ms.
- Firmware defaults: QVGA 320×240, JPEG quality 12, at most ~15 fps (min 66 ms between frames), flash LED GPIO4 always LOW, reconnect every 2000 ms.
- `CAM_MODE` env, default `sim`, same pattern as `ARM_MODE`. Sim camera: 320×240 JPEG, 10 fps, text `מצלמה מדומה` plus a running clock, only while `stream:true`.
- `include/secrets.h` stays out of git. The camera reuses `WIFI_SSID`, `WIFI_PASS`, `MQTT_HOST` (= server IP); new `SERVER_HTTP_PORT` defaults to 3000 if not defined.
- Existing behaviour must not change: all current server tests (54) and app tests (102) keep passing, and envs `esp32dev`, `servo_test`, `arm_mqtt` still build.

## Review Focus

1. **Slow viewer** (phone on weak Wi-Fi): server memory must not grow. A viewer whose `res.writableLength` exceeds 1,000,000 bytes skips frames. Test in Task 1.
2. **Camera reboots while its old socket still looks open:** the new ingest replaces the old one, status stays online, and the new source gets `{"stream":true}` at once if viewers exist. Test in Task 1.
3. **Garbage from the ingest socket** (text, non-JPEG binary, > 512 KB): ignored, server stays up, no viewer receives it. Test in Task 1.
4. **Viewer leaves mid-stream** (app leaves the control screen): viewer removed, `{"stream":false}` sent when the count reaches 0. Test in Task 1.
5. **App reconnects to the server:** the camera state resets to offline on socket disconnect (no frozen LIVE tag) and is refreshed from `camera:status` on connect. Test in Task 4.

---

### Task 1: CameraHub in the server (ingest, stream, snapshot, status)

**Files:**
- Modify: `shared/protocol.ts` (add types/constants, add one event)
- Create: `server/src/camera/cameraHub.ts`
- Modify: `server/src/http/app.ts` (optional `camera` dep, two routes before the error handler)
- Modify: `server/src/realtime/socket.ts` (optional `camera` param)
- Modify: `server/src/index.ts` (create hub, attach, pass on, close)
- Modify: `server/src/config.ts` (add `camMode: process.env.CAM_MODE ?? 'sim'`; nothing uses it until Task 2, but tests need the option)
- Modify: `server/package.json` (add `ws`, `@types/ws`)
- Test: `server/test/camera.int.test.ts`

**Interfaces:**
- Produces (shared):
  ```ts
  export interface CameraStatus { online: boolean; fps: number }
  export const CAMERA_PATHS = { ingest: '/camera/ingest', stream: '/camera/stream', snapshot: '/camera/snapshot' } as const;
  // ServerToClientEvents gains:
  'camera:status': (c: CameraStatus) => void;
  ```
- Produces (server):
  ```ts
  export class CameraHub extends EventEmitter {            // emits 'status' (CameraStatus)
    constructor(opts?: { idleTimeoutMs?: number; maxViewerBacklog?: number }); // 5000, 1_000_000
    attach(server: http.Server): void;                     // handles 'upgrade' only for CAMERA_PATHS.ingest
    get status(): CameraStatus;
    get latestFrame(): Buffer | null;
    get viewerCount(): number;
    addViewer(res: http.ServerResponse): void;             // writes MJPEG headers, latest frame, then every new frame
    close(): Promise<void>;
  }
  ```
  `createHttpApp(deps)` — `HttpAppDeps` gains `camera?: CameraHub`. `attachSocket(io, gw, lock, camera?: CameraHub)`.

- [ ] **Step 1: Write the failing tests** in `server/test/camera.int.test.ts`, using `startServer` with the same options as `server/test/e2e.int.test.ts` plus `camMode: 'real'` (so the Task 2 simulator never interferes), a `ws` client as the fake camera, and a tiny valid JPEG fixture (`Buffer.from([0xff,0xd8, ...,0xff,0xd9])` or `sharp` output):
  - `snapshot returns 404 with a Hebrew error before any frame` → `GET /camera/snapshot` is 404, body `{ error: 'אין תמונה מהמצלמה' }`.
  - `status is online as soon as the camera connects, before any frame` → Socket.IO client receives `camera:status` `{ online: true, fps: 0 }`.
  - `camera gets stream:true when the first viewer opens /camera/stream and stream:false when it leaves` → open `http.get(stream)`, camera receives text `{"stream":true}`; destroy the request, camera receives `{"stream":false}`.
  - `stream sends multipart/x-mixed-replace and delivers a pushed frame` → `content-type` starts with `multipart/x-mixed-replace; boundary=frame`; after the camera sends the JPEG, the viewer receives `--frame\r\nContent-Type: image/jpeg\r\nContent-Length: <n>\r\n\r\n` followed by the exact bytes.
  - `snapshot returns the latest frame` → 200, `image/jpeg`, exact bytes.
  - `a second camera connection replaces the first` (Review Focus 2) → with one viewer open, connect camera B: camera A's socket is closed, B receives `{"stream":true}`, status stays `online: true`.
  - `garbage from the camera is ignored` (Review Focus 3) → text message, binary not starting with `0xFF 0xD8`, and a 600 KB buffer: snapshot still 404 and the server still answers `GET /api/bins`.
  - `status goes offline when the camera disconnects` → `camera:status` `{ online: false, fps: 0 }`.
  - `a slow viewer skips frames instead of buffering` (Review Focus 1) → unit test on `CameraHub` directly: `addViewer` with a stub `{ writableLength: 2_000_000, write: jest.fn(), setHeader/writeHead: jest.fn(), on: jest.fn() }`; feeding a frame does not call `write` for the frame.
  - `socket.io still connects while the camera ingest is attached` → a Socket.IO client connects and receives `arm:connection`.

- [ ] **Step 2: Run to verify they fail**
  Run: `cd server; npm install; npx jest test/camera.int.test.ts`
  Expected: FAIL (module `../src/camera/cameraHub` not found / 404 on routes).

- [ ] **Step 3: Implement**
  - `npm install ws` and `npm install -D @types/ws` in `server/`.
  - `CameraHub` uses `new WebSocketServer({ noServer: true, maxPayload: 512 * 1024 })`; on `upgrade`, only `CAMERA_PATHS.ingest` is handled, other paths are left alone. In `index.ts`, construct Socket.IO with `destroyUpgrade: false` so engine.io does not kill the camera's upgrade.
  - Frame accepted only if binary and starts with `0xFF 0xD8`. fps = frames counted per 1 s window; emit `'status'` when `online` or `fps` changes.
  - Liveness: ping the source every 2 s; terminate it if nothing (message or pong) for `idleTimeoutMs`.
  - Viewer count transitions 0→1 / 1→0 send the control text to the current source; a new source gets `{"stream":true}` immediately when `viewerCount > 0`.
  - Routes (in `createHttpApp`, only when `camera` is given): `GET /camera/stream` → `camera.addViewer(res)`; `GET /camera/snapshot` → latest frame as `image/jpeg` with `Cache-Control: no-store`, or `HttpError(404, 'אין תמונה מהמצלמה')`.
  - `attachSocket`: on connection emit `camera.status`; forward hub `'status'` with `io.emit('camera:status', …)`.
  - `index.ts`: create the hub before `createHttpApp`, `hub.attach(httpServer)`, `await hub.close()` in `closeAll` before closing the HTTP server.

- [ ] **Step 4: Run tests to verify they pass**
  Run: `cd server; npx jest`
  Expected: all suites PASS, including the existing 54 tests.

- [ ] **Step 5: Commit**
  ```bash
  git add shared/protocol.ts server/package.json server/package-lock.json server/src/config.ts server/src/camera/cameraHub.ts server/src/http/app.ts server/src/realtime/socket.ts server/src/index.ts server/test/camera.int.test.ts
  git commit -m "feat(server): camera hub - ingest, MJPEG stream, snapshot, status"
  ```

### Task 2: Simulated camera and `CAM_MODE`

**Files:**
- Create: `server/src/camera/simCamera.ts`
- Modify: `server/src/index.ts` (start sim after listen; startup line)
- Test: `server/test/simCamera.int.test.ts`

**Interfaces:**
- Consumes: `CAMERA_PATHS.ingest`, the control text messages (Task 1).
- Produces:
  ```ts
  export async function startSimCamera(ingestUrl: string, opts?: { fps?: number }): Promise<{ close(): Promise<void> }>; // fps default 10
  ```
- Consumes: `config.camMode` (added in Task 1).

- [ ] **Step 1: Write the failing tests**
  - `sim camera is online but sends nothing without viewers` → `startServer({ camMode: 'sim', httpPort: 0, mqttPort: 0, ... })`; status `online: true`; after 500 ms snapshot is still 404.
  - `sim camera streams JPEG frames while a viewer watches` → open `/camera/stream`; within 1 s at least 3 parts arrive; snapshot returns a JPEG whose `sharp(...).metadata()` is `{ width: 320, height: 240, format: 'jpeg' }`.
  - `sim camera stops when the viewer leaves` → close the viewer, wait 500 ms, record `latestFrame`, wait 500 ms more: unchanged.

- [ ] **Step 2: Run to verify they fail**
  Run: `cd server; npx jest test/simCamera.int.test.ts` → FAIL (`camMode` unknown / module missing).

- [ ] **Step 3: Implement** `startSimCamera` with a `ws` client to `ws://127.0.0.1:<port>/camera/ingest`. On `{"stream":true}` start a `setInterval(1000 / fps)` rendering an SVG (dark background, text `מצלמה מדומה`, clock `HH:MM:SS.mmm`) through `sharp(Buffer.from(svg)).jpeg({ quality: 70 }).toBuffer()` and sending it binary; skip a tick if the previous render is still running. Stop on `{"stream":false}` and on close. In `index.ts`, start it after the HTTP server is listening when `cfg.camMode === 'sim'`, close it first in `closeAll`, and extend the startup line with ` · cam: ${config.camMode}`.

- [ ] **Step 4: Run tests to verify they pass**
  Run: `cd server; npx jest` → all PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add server/src/camera/simCamera.ts server/src/index.ts server/test/simCamera.int.test.ts
  git commit -m "feat(server): simulated camera (CAM_MODE=sim)"
  ```

### Task 3: ESP32-CAM firmware (`env:cam`)

**Files:**
- Create: `src/cam/cam.cpp`
- Modify: `platformio.ini` (new env; exclude `cam/` from `esp32dev`)
- Modify: `include/secrets.example.h` (add `SERVER_HTTP_PORT`)

**Interfaces:**
- Consumes: the ingest protocol from Task 1 (path, text control messages, binary JPEG frames).

- [ ] **Step 1: Add the env**
  ```ini
  ; Camera: ESP32-CAM (AI-Thinker) streams JPEG to the SortArm server over Wi-Fi.
  ; Needs include/secrets.h (same file as arm_mqtt).
  [env:cam]
  board = esp32cam
  build_src_filter = -<*> +<cam/>
  lib_deps =
      links2004/WebSockets@^2.6
  ```
  and change `[env:esp32dev]` to `build_src_filter = +<*> -<servo_test/> -<arm_mqtt/> -<cam/>`. Add to `secrets.example.h`: `#define SERVER_HTTP_PORT 3000` with a Hebrew comment like the existing lines.

- [ ] **Step 2: Verify it fails to build** (no source yet)
  Run: `pio run -e cam` → FAIL (no sources / undefined `setup`). If `include/secrets.h` is missing locally, copy it from `secrets.example.h` first (it is gitignored).

- [ ] **Step 3: Implement `src/cam/cam.cpp`**, Hebrew comments like the other firmware files:
  - AI-Thinker pins: PWDN 32, RESET -1, XCLK 0, SIOD 26, SIOC 27, Y9 35, Y8 34, Y7 39, Y6 36, Y5 21, Y4 19, Y3 18, Y2 5, VSYNC 25, HREF 23, PCLK 22. XCLK 20 MHz, `PIXFORMAT_JPEG`, `FRAMESIZE_QVGA`, `jpeg_quality = 12`, `grab_mode = CAMERA_GRAB_LATEST`; `fb_count = 2` in PSRAM when `psramFound()`, else 1 in DRAM. Camera init failure: print `CAM: init failed 0x..` and restart after 5 s.
  - `#ifndef SERVER_HTTP_PORT` → `3000`. Wi-Fi like `arm_mqtt` (`WIFI_STA`, auto-reconnect, print `WiFi: connected, IP ...`). `webSocket.begin(MQTT_HOST, SERVER_HTTP_PORT, "/camera/ingest")`, `setReconnectInterval(2000)`.
  - Text message containing `"stream":true` / `"stream":false` toggles `streaming`; print `CAM: streaming` / `CAM: idle`. Disconnect → `streaming = false`, print `CAM: disconnected`; connect → `CAM: connected`.
  - In `loop()`: `webSocket.loop()`; if streaming and connected and ≥ 66 ms since last frame: `esp_camera_fb_get()`, `sendBIN(fb->buf, fb->len)`, `esp_camera_fb_return(fb)`.
  - GPIO4 `OUTPUT`, `LOW` at boot.

- [ ] **Step 4: Verify all firmware envs build**
  Run: `pio run -e cam -e esp32dev -e servo_test -e arm_mqtt` → all SUCCESS.

- [ ] **Step 5: Commit**
  ```bash
  git add src/cam/cam.cpp platformio.ini include/secrets.example.h
  git commit -m "feat(firmware): cam - ESP32-CAM streams JPEG to the server"
  ```

### Task 4: App — camera state and `CameraView` on the control screen

**Files:**
- Modify: `app/package.json` (`npx expo install react-native-webview`)
- Modify: `app/src/lib/connection.ts` (camera state)
- Create: `app/src/components/control/MjpegView.tsx` (native, WebView) and `app/src/components/control/MjpegView.web.tsx` (`<img>`)
- Create: `app/src/components/control/CameraView.tsx`
- Modify: `app/src/app/(tabs)/control.tsx` (replace `CameraPlaceholder`, height 180, focus)
- Test: `app/__tests__/cameraView.test.tsx`; modify `app/__tests__/control.test.tsx`, `app/__tests__/connection.test.ts`

**Interfaces:**
- Consumes: `CameraStatus`, `'camera:status'`, `CAMERA_PATHS.stream` (Task 1); `absoluteUrl` from `@/lib/api`.
- Produces:
  ```ts
  // connection store: camera: CameraStatus  (initial { online: false, fps: 0 })
  export function MjpegView(props: { uri: string; fit: 'cover' | 'contain' }): JSX.Element;
  export function CameraView(props: { status: CameraStatus; serverConnected: boolean; active: boolean }): JSX.Element;
  ```

- [ ] **Step 1: Write the failing tests** (mock `react-native-webview` as a plain `View` that exposes its `source.html` in a testID or prop):
  - `cameraView.test.tsx`:
    - `shows OFF when the camera is offline` → `CAM · OFF` and `המצלמה לא מחוברת`; no MjpegView.
    - `shows OFF when the server is not connected even if status says online`.
    - `shows LIVE and the stream when online and active` → `CAM · LIVE`; the WebView HTML contains `<server>/camera/stream`.
    - `does not open the stream when not active (screen unfocused)` → no MjpegView rendered.
    - `shows the stalled overlay after 3 s at 0 fps` (fake timers) → after 2999 ms no `התמונה לא מתעדכנת`; after 3000 ms it is shown and the tag is `CAM · ...`; a later status with `fps: 12` hides it.
    - `tapping live video opens fullscreen and סגור closes it` → press the element labelled `וידאו מהמצלמה, לחצו להגדלה`; a modal with a 4:3 `contain` MjpegView appears; press `סגור`; it is gone. Pressing while OFF opens nothing.
  - `connection.test.ts` (Review Focus 5): `camera:status` from the socket updates `camera`; a socket `disconnect` resets `camera` to `{ online: false, fps: 0 }`.
  - `control.test.tsx`: replace `shows the camera placeholder` with `shows the camera as not connected by default` → `CAM · OFF` and `המצלמה לא מחוברת`.

- [ ] **Step 2: Run to verify they fail**
  Run: `cd app; npm install; npx jest __tests__/cameraView.test.tsx __tests__/connection.test.ts __tests__/control.test.tsx` → FAIL.

- [ ] **Step 3: Implement**
  - `npx expo install react-native-webview` (Expo Go compatible).
  - Store: add `camera`, handle `'camera:status'`, reset it in the `disconnect` handler and in `connect()`.
  - `MjpegView` (native): `WebView` with `originWhitelist={['*']}`, `scrollEnabled={false}`, `pointerEvents="none"`, `source={{ html }}` where the HTML is a black, zero-margin page with one `<img src="{uri}">` sized 100%×100%, `object-fit: {fit}`. Web: an `<img>` with the same style.
  - `CameraView`: keeps the existing placeholder look (gradient, corners, icon) for OFF; LIVE renders `MjpegView` with `absoluteUrl(CAMERA_PATHS.stream)` and `fit="cover"` inside a `Pressable`; stalled timer starts when live with `fps === 0` and resets when `fps > 0`; fullscreen is a `Modal` with a 4:3 `contain` view and a `סגור` button. Follow `app-design`; colors from tokens.
  - `control.tsx`: `active` from `useFocusEffect` (set true on focus, false on blur); replace `<CameraPlaceholder />` with `<CameraView status={camera} serverConnected={server === 'connected'} active={focused} />`; delete `CameraPlaceholder` and its now-unused styles; camera area height 180.

- [ ] **Step 4: Run the full app checks**
  Run: `cd app; npx jest; npm run typecheck` → all tests PASS (the existing 102 plus the new ones), `tsc` clean.

- [ ] **Step 5: Commit**
  ```bash
  git add app/package.json app/package-lock.json app/src/lib/connection.ts app/src/components/control/MjpegView.tsx app/src/components/control/MjpegView.web.tsx app/src/components/control/CameraView.tsx "app/src/app/(tabs)/control.tsx" app/__tests__/cameraView.test.tsx app/__tests__/connection.test.ts app/__tests__/control.test.tsx
  git commit -m "feat(app): live camera on the control screen"
  ```

### Task 5: End-to-end check without hardware, and docs

**Files:**
- Modify: `README.md` (new section "מצלמה (`cam`)")
- Modify: `docs/superpowers/plans/2026-11-27-sortarm-app-STATUS.md` (camera status line)

- [ ] **Step 1: Run the server with the simulated camera**
  Run: `cd server; npm run dev`
  Expected: startup line ends with `· cam: sim`. In a browser, `http://localhost:3000/camera/stream` shows the clock moving; `/camera/snapshot` returns a 320×240 JPEG.

- [ ] **Step 2: Run the app** (`cd app; npx expo start --web`, or Expo Go on the phone with the server IP in settings). Expected: control screen shows `CAM · LIVE` with the moving clock; tapping opens fullscreen; leaving the tab and waiting 1 s, then `GET /camera/snapshot` twice 500 ms apart returns the same bytes (the sim stopped).

- [ ] **Step 3: Write the README section** (Hebrew, same style as `arm_mqtt`): what the ESP32-CAM is (standalone, no wires to the arm ESP, 5V 2A), flashing through a USB-TTL adapter or ESP32-CAM-MB (IO0 to GND while flashing), `secrets.h` reuse, `pio run -e cam -t upload`, expected Serial lines (`WiFi: connected`, `CAM: connected`, `CAM: streaming`), `$env:CAM_MODE='real'` on the server, and that the default is the simulated camera. Add one line to the STATUS file: camera built and tested with the simulator; real hardware not yet tested.

- [ ] **Step 4: Commit**
  ```bash
  git add README.md docs/superpowers/plans/2026-11-27-sortarm-app-STATUS.md
  git commit -m "docs: ESP32-CAM setup and status"
  ```
