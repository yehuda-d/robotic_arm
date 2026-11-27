# SortArm App + Server Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A React Native control app and a Node.js server for the SortArm robotic arm: live dashboard, hold-to-move manual control, waste/bin data with photos. Everything runs against a simulated arm first; the real ESP32 is connected last.

**Architecture:** The phone (Expo) talks to the server over Socket.IO for live arm state and commands, and over REST for data and photos. The server embeds an MQTT broker (Aedes). The arm, whether the simulated one inside the server or the real ESP32, is an MQTT client on `sortarm/arm/*`. The safety logic (modes, limits, deadman, heartbeat) lives in one pure `ArmCore` class that the simulator uses and the firmware ports line for line.

**Tech Stack:**
- **Server:** Node ≥ 20, TypeScript, express, socket.io, aedes, mqtt, better-sqlite3, multer, sharp, zod, jest + ts-jest, supertest, socket.io-client.
- **App:** Expo SDK (current stable), expo-router, zustand, socket.io-client, react-native-svg, lucide-react-native, expo-image-picker, expo-haptics, @expo-google-fonts/heebo, @react-native-async-storage/async-storage, jest-expo, @testing-library/react-native.
- **Firmware:** PlatformIO, PubSubClient, ArduinoJson.

**Spec:** `docs/superpowers/specs/2026-11-27-sortarm-app-design.md`. Executors read both.

**Approved mockups:** `.superpowers/brainstorm/717-1795777720/content/`:
- `logo-v2.html`: logo B (horizontal, dark) and C (stacked + icon); bin cards.
- `manual-control-v2.html`: the control screen.
- `dashboard-directions.html`: option C, the hero layout.

## Global Constraints

- All UI copy is Hebrew, with full RTL layout. Arrow semantics are **not** mirrored: ▸ always turns the base right.
- No emoji anywhere in the UI. Icons come from lucide-react-native or are custom SVG.
- Colors:
  - Navy `#123a6b`; hero gradient `#0b1f3a` → `#1d5590`.
  - Teal `#3fd0c0` / `#21a99a`.
  - Background `#eef1f6`; cards `#ffffff`.
  - Stop red `#d93025`.
- Bin colors are reserved for bins only. Bin palette (6): `#2f6fd6`, `#f2b705`, `#9a6238`, `#2e9e5b`, `#7a5af5`, `#6b7588`.
- Font: Heebo for text, a monospace face for angles and numbers.
- Speeds: slow 20°/s, normal 45°/s, fast 70°/s.
- Jog refresh 100ms · jog deadman 300ms · server ping 200ms · ping timeout 600ms.
- Joint limits until measured (from `src/main.cpp`):
  - base 25–135 (inverted)
  - right 55–125
  - left 75–105
  - gripper 55–125, with open = 120 and closed = 60 (placeholders)
- Home pose = midpoint of each joint's range, with the gripper open: base 80, right 90, left 90, gripper 120.
- Ports: HTTP + Socket.IO on 3000, MQTT on 1883. All devices are on the same LAN.
- The app never talks to the arm directly. Only the server publishes to `sortarm/arm/cmd`.
- Bin fill % = `round(100 * min(count, capacity) / capacity)`. Default capacity is 20.
- Uploaded photos are resized to fit 1024px and stored as JPEG in `server/uploads/`.

## Review Focus

1. **The phone locks, the app backgrounds or the screen unmounts while an arrow is held.** The arm must stop. Pinned in Task 3 (ArmCore deadman) and Task 9 (`useHoldToJog` stops on AppState/unmount).
2. **The server or Wi‑Fi drops in the middle of a "home" or "grip" move.** The arm must stop within 600ms and the app must grey out the controls. Pinned in Task 3 (ping timeout) and Task 6 (`arm:connection` false when the sim goes offline).
3. **The server address is wrong or unreachable.** The app shows "השרת לא זמין" with a link to settings, not an endless spinner. Pinned in Task 9 (`unreachable` after 5s).
4. **A bin that still has waste types is deleted.** Expected: 409 with a Hebrew reason, nothing deleted. Pinned in Task 5.
5. **A non-image or a huge photo is uploaded.** Expected: 415 for non-images; huge images stored at ≤1024px. Pinned in Task 5.

## Agents and Ownership

Task 1 creates these agents in `.claude/agents/`. Each task below names its **owner**. Tasks with no dependency between them run in parallel.

| Agent | Owns | Rule |
|---|---|---|
| `server-dev` | Tasks 2–6 | server + shared protocol |
| `ui-designer` | Tasks 7–8, 13 | uses the `app-design` skill; tokens, brand SVG, UI kit, design review |
| `app-dev` | Tasks 9–12 | screens and the data layer; uses ui-designer's components, never restyles them ad hoc |
| `qa-tester` | the review gate after every task, plus Task 13 | runs tests, writes missing tests, reports failures; never edits product code |
| main session | Tasks 1, 14 | infra, firmware |

**Dependency graph:**
- 1 → 2 → {3, 5, 7, 9}
- 3 → 4 → 6, and 5 → 6
- 7 → 8
- {8, 9} → {10, 11, 12}; 6 is needed only for the manual phone run
- {6, 10, 11, 12} → 13
- 14 waits for the range measurement

**Parallel waves:**
1. {3, 5, 7, 9}
2. {4, 8}
3. {6, 10, 11, 12}
4. 13

---

### Task 1: Agent infrastructure (design skill + four agents) — owner: main

**Files:**
- Create: `.claude/skills/app-design/SKILL.md`
- Create: `.claude/skills/app-design/references/personas.md`
- Create: `.claude/skills/app-design/references/design-language.md`
- Create: `.claude/skills/app-design/references/review-checklist.md`
- Create: `.claude/agents/ui-designer.md`, `server-dev.md`, `app-dev.md`, `qa-tester.md`
- Modify: `.gitignore`. Add `.superpowers/`, `node_modules/`, `server/data/`, `server/uploads/`, `include/secrets.h`, `app/.expo/`.

**Interfaces:**
- Produces: the skill name `app-design` and agent names `ui-designer`, `server-dev`, `app-dev`, `qa-tester`. Agent frontmatter uses `name`, `description`, `tools`, `model`.

- [ ] **Step 1: Write `SKILL.md`.**
  - Frontmatter: `name: app-design`. Description: use when designing, building or reviewing any SortArm app screen or component.
  - Body:
    1. Pick a persona lens from `personas.md` per task.
    2. Apply the tokens in `design-language.md`.
    3. Open the approved mockups before drawing anything.
    4. Before calling a screen done, run `review-checklist.md` and fix every "senior designer would flag this" item.
- [ ] **Step 2: Write `personas.md`.** Five lenses. For each: what it optimises, three questions it asks, and what it rejects.
  - Industrial control-UI designer: state legibility at arm's length, safety affordances, disabled states.
  - Design-systems designer: tokens, one component per job, consistent spacing.
  - Mobile platform designer (Material / HIG): ≥ 44pt touch targets, navigation, haptics.
  - RTL & accessibility specialist: Hebrew typography, contrast ≥ 4.5:1, labels for screen readers.
  - Dashboard / data designer: summary before detail, numbers with units, tabular figures.
- [ ] **Step 3: Write `design-language.md`.**
  - The Global Constraints colors, the palette, type scale (12/14/16/20/28) and spacing scale (4/8/12/16/24/32).
  - Radii: 12 for cards, 16 for large controls, pill for status.
  - The hero gradient.
  - Mockup file paths, plus the bans: emoji, purple-to-blue gradients, identical shadow and radius on every block, bin colors used for non-bins.
- [ ] **Step 4: Write `review-checklist.md`.** About 15 yes/no checks:
  - Is the state visible at 1m?
  - Is every control disabled offline?
  - Is the angle font monospace?
  - Are touch targets ≥ 44?
  - Is RTL alignment correct?
  - Do the arrows keep their physical meaning?
  - Does the screen match the mockup?
  - Are empty, loading and error states designed?
  - …and similar.
- [ ] **Step 5: Write the four agent files.** Each one:
  - States its ownership and rule from the table above.
  - Points to the spec and this plan.
  - `ui-designer` must load the `app-design` skill first.
  - `qa-tester` has the tools Read, Grep, Glob and Bash. It may add test files only, and reports `PASS` or a failure list with file:line.
  - The other agents have all tools.
- [ ] **Step 6: Commit.** `git add .claude .gitignore && git commit -m "chore: add app-design skill and project agents"`

---

### Task 2: Shared protocol + server scaffold — owner: server-dev

**Files:**
- Create: `shared/protocol.ts`
- Create: `server/package.json`, `server/tsconfig.json`, `server/jest.config.js`, `server/src/config.ts`
- Test: `server/test/protocol.test.ts`

**Interfaces — Produces (`shared/protocol.ts`), used by every later task:**

```ts
export type JointName = 'base' | 'right' | 'left' | 'gripper';
export type JogJoint = Exclude<JointName, 'gripper'>;
export type ArmMode = 'released' | 'ready' | 'moving';
export type Speed = 'slow' | 'normal' | 'fast';
export const SPEED_DEG_PER_SEC: Record<Speed, number> = { slow: 20, normal: 45, fast: 70 };
export const JOG_REFRESH_MS = 100, JOG_DEADMAN_MS = 300, PING_MS = 200, PING_TIMEOUT_MS = 600;

export interface ArmState { mode: ArmMode; base: number | null; right: number | null; left: number | null; gripper: number | null; }
export type ArmCommand =
  | { type: 'jog'; joint: JogJoint; dir: 1 | -1; speed: Speed }
  | { type: 'jogStop' } | { type: 'grip'; open: boolean } | { type: 'home' } | { type: 'stop' };
export interface JointLimit { min: number; max: number; home: number }
export interface ArmLimits { base: JointLimit; right: JointLimit; left: JointLimit; gripper: JointLimit & { open: number; closed: number } }

export const TOPICS = { state: 'sortarm/arm/state', status: 'sortarm/arm/status', cmd: 'sortarm/arm/cmd', ping: 'sortarm/arm/ping', limits: 'sortarm/arm/limits' } as const;

export interface Bin { id: number; name: string; color: string; capacity: number; count: number; fillPercent: number; slot: number | null }
export interface WasteType { id: number; name: string; binId: number; photoUrl: string | null }
export interface SortEventView { id: number; wasteTypeName: string; binName: string; binColor: string; createdAt: string; photoUrl: string | null }
export const BIN_PALETTE = ['#2f6fd6', '#f2b705', '#9a6238', '#2e9e5b', '#7a5af5', '#6b7588'] as const;

export type ControlStatus = 'mine' | 'free' | 'other';
export interface ServerToClientEvents {
  'arm:state': (s: ArmState) => void; 'arm:connection': (c: { online: boolean }) => void;
  'arm:limits': (l: ArmLimits) => void; 'control:status': (c: { status: ControlStatus }) => void;
  'bins:update': (b: Bin[]) => void; 'history:new': (e: SortEventView) => void;
}
export interface ClientToServerEvents {
  'arm:jog': (j: { joint: JogJoint; dir: 1 | -1; speed: Speed }) => void; 'arm:jogStop': () => void;
  'arm:grip': (g: { open: boolean }) => void; 'arm:home': () => void; 'arm:stop': () => void;
  'control:take': () => void; 'net:ping': (ack: () => void) => void;
}
export function fillPercent(count: number, capacity: number): number
```

**`server/src/config.ts` produces:**
- `export const DEFAULT_LIMITS: ArmLimits` (the Global Constraints values)
- `export const config = { httpPort: 3000, mqttPort: 1883, armMode: process.env.ARM_MODE ?? 'sim', dbPath: 'data/sortarm.db', uploadsDir: 'uploads' }`

Server `tsconfig` sets `rootDir: ".."` and includes `src`, `test` and `../shared`.

- [ ] **Step 1: Failing test.** `fillPercent`:
  - `expect(fillPercent(7,20)).toBe(35)`
  - `expect(fillPercent(30,20)).toBe(100)`
  - `expect(fillPercent(0,0)).toBe(0)`
  - Also `DEFAULT_LIMITS.base` equals `{min:25,max:135,home:80}`.
- [ ] **Step 2:** `cd server && npm test`. Expect FAIL (module not found).
- [ ] **Step 3:** Create `package.json` (scripts `dev`: `tsx watch src/index.ts`, `test`: `jest`), `tsconfig`, the jest config (`ts-jest`) and both files. `fillPercent` returns 0 when capacity ≤ 0.
- [ ] **Step 4:** `npm test`. Expect PASS.
- [ ] **Step 5:** Commit `feat(server): shared protocol and server scaffold`.

---

### Task 3: ArmCore safety state machine — owner: server-dev

**Files:** Create `server/src/arm/armCore.ts` · Test `server/test/armCore.test.ts`

**Interfaces:**
- Consumes: protocol types, `DEFAULT_LIMITS`.
- Produces:

```ts
export class ArmCore {
  constructor(limits: ArmLimits, now: number);
  handle(cmd: ArmCommand | { type: 'ping' }, now: number): void;
  tick(now: number): ArmState;          // advances motion to `now`, returns current state
  get state(): ArmState;
}
```

**Rules (from spec §4):**
- **Start:** `released`, all angles `null`. The last commanded pose starts as home.
- **`home`:**
  - From `released`: attach at the last commanded pose, move at 20°/s to home, become `ready` on arrival.
  - From `ready`: move to home at 45°/s.
- **In `released`:** `jog` and `grip` are ignored.
- **`jog`:** moves one joint at `SPEED_DEG_PER_SEC[speed]` while refreshed. It clamps at min/max (stays at the limit and does not overshoot). With no new `jog` for > 300ms the motion stops and the arm returns to `ready`. `jogStop` stops at once.
- **`grip`:** moves the gripper to `open` or `closed` at 45°/s, then `ready`.
- **`stop`:** `released` from any mode; angles `null`; the last commanded pose is kept.
- **Any handled message** (including `ping`) refreshes `lastMessage`. If `now - lastMessage > 600` while `moving`, motion stops and the arm returns to `ready`.

- [ ] **Step 1: Failing tests.** All of them use `t0 = 0` and explicit `now` values.
  - `starts released with null angles`
  - `jog is ignored while released`: `handle(jog base +1)`, then `tick(500).base === null`
  - `home from released with start pose = home becomes ready at once`
  - `home from released moves at 20°/s`: home → ready; jog base to 120; `stop`; `home` at t; `tick(t+500).base` is 110 ± 0.5 (20°/s, not 45°/s)
  - `home from ready moves at 45°/s`: base at 120, `home` at t → `tick(t+500).base` is 97.5 ± 0.5
  - `jog moves at speed and clamps at max`: ready; `jog base +1 fast` refreshed every 100ms up to 3000ms; `tick(3000).base === 135`
  - `jog stops 300ms after last refresh`: one `jog` at t=1000, `tick(1250).mode === 'moving'`, `tick(1301).mode === 'ready'`, and the angle at 1301 equals the angle at 1300
  - `grip close reaches 60 then ready`
  - `stop releases from moving`: angles `null`, mode `released`
  - `ping timeout stops a home move`: home started at t; no message after; `tick(t+601).mode === 'ready'` and the angle is frozen
  - `pings keep a long home move alive`
- [ ] **Step 2:** `npm test -- armCore`. Expect FAIL.
- [ ] **Step 3:** Implement `ArmCore`.
  - Motion is `angle += sign * speed * dt / 1000`, clamped to the target or limit.
  - Keep one `motion: { kind: 'jog' | 'target'; ... } | null`.
- [ ] **Step 4:** `npm test -- armCore`. Expect PASS.
- [ ] **Step 5:** Commit `feat(server): ArmCore safety state machine`.

---

### Task 4: MQTT broker, simulated arm, gateway, control lock — owner: server-dev

**Files:**
- Create: `server/src/mqtt/broker.ts`, `server/src/arm/simArm.ts`, `server/src/arm/armGateway.ts`, `server/src/control/controlLock.ts`
- Test: `server/test/controlLock.test.ts`, `server/test/gateway.int.test.ts`

**Interfaces — Produces:**

```ts
export function startBroker(port: number): Promise<{ close(): Promise<void> }>;      // aedes over net
export function startSimArm(mqttUrl: string, limits: ArmLimits): Promise<{ close(): Promise<void> }>;
// sim: ArmCore + 50ms tick; publishes state (retained) on change at ≤10Hz and 1Hz idle,
// status 'online' retained with LWT 'offline', limits retained; handles cmd + ping.
export class ArmGateway extends EventEmitter { // events: 'state'(ArmState) 'connection'({online}) 'limits'(ArmLimits)
  static connect(mqttUrl: string): Promise<ArmGateway>;   // starts 200ms ping loop
  send(cmd: ArmCommand): void; get online(): boolean; get lastState(): ArmState | null; close(): Promise<void>;
}
export class ControlLock {
  holder: string | null;
  tryClaim(id: string): boolean;   // true if free or already mine (and claims)
  take(id: string): void; release(id: string): void; statusFor(id: string): ControlStatus;
}
```

- [ ] **Step 1: Failing tests.**
  - `controlLock`:
    - `first claimer wins`
    - `second claimer refused`
    - `take forces`
    - `release on disconnect frees`
    - `statusFor returns mine/other/free`
  - `gateway.int` (random ports, real broker + sim):
    - `reports online then released state`
    - `home then jog right moves right angle up` (`ready` after home; jog `right +1 fast` repeated at 100ms for 1s → `right > 90`)
    - `closing sim emits connection offline` (within 2s, via LWT)
- [ ] **Step 2:** `npm test`. Expect FAIL.
- [ ] **Step 3:** Implement. The sim uses `mqtt.connect(url, { will: { topic: TOPICS.status, payload: 'offline', retain: true } })`. The gateway parses JSON, ignores malformed payloads, and keeps `lastState`.
- [ ] **Step 4:** `npm test`. Expect PASS.
- [ ] **Step 5:** Commit `feat(server): MQTT broker, sim arm, gateway, control lock`.

---

### Task 5: Database, REST API, photos — owner: server-dev (parallel with 3–4)

**Files:**
- Create: `server/src/db/db.ts`, `server/src/db/repos.ts`, `server/src/http/app.ts`
- Test: `server/test/rest.test.ts`, with fixture `server/test/fixtures/big.jpg` (generate in the test with sharp, 3000×2000)

**Interfaces — Produces:**

```ts
export function openDb(path: string): Database;   // creates schema + seeds when empty; ':memory:' allowed
export function createHttpApp(deps: { db: Database; uploadsDir: string;
  onChange: (e: { bins?: Bin[]; event?: SortEventView }) => void }): express.Express;
```

**Schema:**
- `bins(id INTEGER PK, name TEXT NOT NULL, color TEXT NOT NULL, capacity INTEGER NOT NULL DEFAULT 20, count INTEGER NOT NULL DEFAULT 0, slot INTEGER)`
- `waste_types(id INTEGER PK, name TEXT NOT NULL, bin_id INTEGER NOT NULL REFERENCES bins(id), photo_path TEXT)`
- `sort_events(id INTEGER PK, waste_type_id INTEGER NOT NULL, bin_id INTEGER NOT NULL, created_at TEXT NOT NULL, photo_path TEXT)`

**Seed:**
- Bins: נייר `#2f6fd6`, פלסטיק `#f2b705`, מתכת `#9a6238`.
- Waste types: בקבוק פלסטיק→פלסטיק, פחית→מתכת, קרטון→נייר, נייר מקומט→נייר, כוס פלסטיק→פלסטיק, מכסה מתכת→מתכת.

**Routes** (zod-validated; errors are `{ error: string }` in Hebrew):

| Method | Path | Notes |
|---|---|---|
| GET | `/api/bins` | |
| POST | `/api/bins` | |
| PATCH | `/api/bins/:id` | |
| DELETE | `/api/bins/:id` | 409 `"בפח הזה יש סוגי פסולת. העבירו אותם לפח אחר קודם."` |
| POST | `/api/bins/:id/empty` | |
| GET | `/api/waste-types?q=` | |
| POST | `/api/waste-types` | |
| PATCH | `/api/waste-types/:id` | |
| DELETE | `/api/waste-types/:id` | |
| POST | `/api/waste-types/:id/photo` | multipart field `photo`; 415 `"הקובץ אינו תמונה"` |
| GET | `/api/sort-events?limit=10` | |
| POST | `/api/sort-events/simulate` | |
| GET | `/uploads/*` | static |

Any write that changes bins calls `onChange({ bins })`. `simulate` also passes `event`.

- [ ] **Step 1: Failing tests** (supertest, `:memory:` db, temp uploads dir):
  - `seeds 3 bins and 6 waste types`
  - `GET /api/bins returns fillPercent`
  - `create, rename and delete a bin`
  - `deleting a bin with waste types returns 409 and keeps it`
  - `color must be from BIN_PALETTE` → 400
  - `search waste types by q`
  - `photo upload resizes to max 1024`: upload `big.jpg`, read the stored file with sharp, `Math.max(w,h) <= 1024`
  - `non-image upload returns 415`: upload a `.txt`
  - `simulate creates an event, increments count, calls onChange with bins and event`
  - `empty resets count`
- [ ] **Step 2:** `npm test -- rest`. Expect FAIL.
- [ ] **Step 3:** Implement. Photo filenames are `wt-<id>-<timestamp>.jpg`. `photoUrl` is `/uploads/<file>`. The previous photo file is deleted when it is replaced.
- [ ] **Step 4:** `npm test -- rest`. Expect PASS.
- [ ] **Step 5:** Commit `feat(server): sqlite data, REST API, photo uploads`.

---

### Task 6: Socket.IO layer + server entry — owner: server-dev

**Files:**
- Create: `server/src/realtime/socket.ts`, `server/src/index.ts`
- Test: `server/test/e2e.int.test.ts`

**Interfaces:**
- Consumes: Tasks 4 and 5.
- Produces:
  - `export function attachSocket(io: Server<ClientToServerEvents, ServerToClientEvents>, gw: ArmGateway, lock: ControlLock): void`
  - `export async function startServer(opts?: Partial<typeof config>): Promise<{ httpUrl: string; mqttUrl: string; close(): Promise<void> }>`
  - The server prints its LAN IP and ports on start.

**Behaviour:**
- **On connect:** the server emits the current `arm:state`, `arm:connection`, `arm:limits` and `control:status`.
- **Motion commands** (`jog`, `jogStop`, `grip`, `home`): forwarded only if `lock.tryClaim(socket.id)`.
- **`arm:stop`:** always forwarded, from any socket.
- **`control:take`:** calls `lock.take`.
- **Control status:** every lock change re-emits `control:status` to every socket.
- **Disconnect:** releases the lock and sends `jogStop` if that socket held it.
- **Server-side gate:** `jog`, `grip` and `home` are dropped while the gateway is offline. `jog` and `grip` are also dropped while `lastState.mode === 'released'`.
- **`onChange`** from REST broadcasts `bins:update` / `history:new`.
- **`net:ping`** acks immediately.

- [ ] **Step 1: Failing tests** (`startServer` with random ports and ARM_MODE sim; two socket.io-client clients A and B):
  - `client receives initial state and connection online`
  - `A home then jog moves arm; B jog is ignored and B sees control:status other`
  - `B stop releases the arm even without control`
  - `B take gives B control`
  - `A disconnect while jogging stops the motion within 400ms`
  - `simulate via REST broadcasts bins:update and history:new`
- [ ] **Step 2:** `npm test -- e2e`. Expect FAIL.
- [ ] **Step 3:** Implement and wire `index.ts`: broker → sim (if `armMode === 'sim'`) → gateway → db → express + socket.io on one http server.
- [ ] **Step 4:** `npm test`. Expect the whole server suite to PASS. Then `npm run dev` prints `SortArm server: http://<lan-ip>:3000 · MQTT <lan-ip>:1883 · arm: sim`.
- [ ] **Step 5:** Commit `feat(server): realtime layer and server entry`.

---

### Task 7: App scaffold, design tokens, brand SVG — owner: ui-designer (parallel with 3–5)

**Files:**
- Create: `app/` via `npx create-expo-app@latest app --template default` (TypeScript, expo-router), then trim the demo screens.
- Create: `app/metro.config.js` (`watchFolders: [path.resolve(__dirname, '../shared')]`) and `app/tsconfig.json` (path alias `@shared/*` → `../shared/*`).
- Create: `app/src/theme/tokens.ts`, `app/src/components/brand/ArmMark.tsx`, `BinIcon.tsx`, `Logo.tsx`
- Test: `app/__tests__/brand.test.tsx`

**Interfaces — Produces:**
- `export const colors = { navy, heroFrom, heroTo, teal, tealDark, bg, card, text, muted, line, stop } ; export const space = {xs:4,s:8,m:12,l:16,xl:24,xxl:32}; export const radius = {card:12, control:16, pill:999}; export const type = {...}`
- `<ArmMark size color jointColor boltColor />`: the arm from `logo-v2.html` `#arm2`.
- `<BinIcon size color shade />`: the bin from `#bin`.
- `<Logo variant="horizontal-dark" | "stacked" | "icon" />`
- `app.json`: name SortArm, the icon made from the "stacked icon" mockup, splash navy `#0b1f3a`.
- RTL: `expo-localization` plugin with `supportsRTL: true, forcesRTL: true`, plus `I18nManager.forceRTL(true)` in the root layout for Expo Go.

- [ ] **Step 1: Failing tests:**
  - `ArmMark renders 3 joints`: 3 `Circle` elements with the joint color
  - `BinIcon uses given color`
  - `Logo horizontal shows SortArm text`
- [ ] **Step 2:** `cd app && npx jest brand`. Expect FAIL.
- [ ] **Step 3:** Implement by porting the SVG geometry from `logo-v2.html` 1:1 into react-native-svg. Load Heebo in the root layout.
- [ ] **Step 4:** `npx jest brand` passes, and `npx expo start` shows the splash with the stacked logo in Expo Go.
- [ ] **Step 5:** Commit `feat(app): scaffold, design tokens, brand SVG`.

---

### Task 8: UI kit — owner: ui-designer

**Files:**
- Create in `app/src/components/ui/`: `Card.tsx`, `Button.tsx`, `ConnectionPill.tsx`, `JointChip.tsx`, `BinCard.tsx`, `HeroHeader.tsx`, `EmptyState.tsx`
- Create: `app/src/components/arm/ArmDiagram.tsx`
- Test: `app/__tests__/ui.test.tsx`

**Interfaces — Produces:**
- `<ConnectionPill state: 'connected'|'connecting'|'unreachable'|'arm-offline' latencyMs?: number />`
  - Hebrew labels: `מחובר · {n}ms`, `מתחבר…`, `השרת לא זמין`, `הזרוע לא מחוברת`
- `<JointChip label angle: number|null active?: boolean kind?: 'angle'|'gripper' gripperOpen?: boolean />`
  - null → `משוחרר`
  - gripper → `פתוחה` / `סגורה`
- `<BinCard bin: Bin onPress? />`: `BinIcon`, name, `{fillPercent}%`, a bar in the bin color.
- `<HeroHeader title right? children />`: the navy gradient block.
- `<ArmDiagram state: ArmState limits: ArmLimits />`
  - A side view drawn from the right/left angles, in the same style as `ArmMark`.
  - Grey when `mode === 'released'`.
- `<Button variant: 'primary'|'secondary'|'danger' icon? disabled? />`, with a ≥ 44pt touch target.
- `<EmptyState icon title body action? />`

- [ ] **Step 1: Failing tests:**
  - `JointChip shows משוחרר for null`
  - `JointChip gripper shows פתוחה when open`
  - `BinCard shows 35% and bar width 35%`
  - `ConnectionPill unreachable text`
  - `Button disabled is not pressable`
  - `ArmDiagram released renders muted color`
- [ ] **Step 2:** Run `npx jest ui`. Expect FAIL.
- [ ] **Step 3:** Implement from the tokens only. Run `review-checklist.md` on each component.
- [ ] **Step 4:** `npx jest ui`. Expect PASS.
- [ ] **Step 5:** Commit `feat(app): UI kit and arm diagram`.

---

### Task 9: App data layer — owner: app-dev (parallel with 3–5)

**Files:**
- Create: `app/src/lib/settings.ts`, `app/src/lib/api.ts`, `app/src/lib/connection.ts`, `app/src/lib/useHoldToJog.ts`
- Test: `app/__tests__/connection.test.ts`, `app/__tests__/useHoldToJog.test.tsx`

**Interfaces — Produces:**

```ts
// settings.ts
export function getServerUrl(): Promise<string | null>; export function setServerUrl(u: string): Promise<void>; // key 'sortarm.serverUrl'
// api.ts — all throw ApiError{status, message} with the server's Hebrew error
export const api: { bins(): Promise<Bin[]>; createBin(b): Promise<Bin>; updateBin(id, b); deleteBin(id); emptyBin(id);
  wasteTypes(q?: string): Promise<WasteType[]>; createWasteType(w); updateWasteType(id, w); deleteWasteType(id);
  uploadPhoto(id: number, uri: string): Promise<WasteType>; sortEvents(limit?: number): Promise<SortEventView[]>; simulateSort(): Promise<void> };
// connection.ts — zustand store, single socket
export type ServerConn = 'no-server' | 'connecting' | 'connected' | 'unreachable';
export const useConnection: UseBoundStore<{ server: ServerConn; armOnline: boolean; latencyMs: number | null;
  arm: ArmState | null; limits: ArmLimits | null; control: ControlStatus; bins: Bin[]; history: SortEventView[];
  connect(url: string): void; send<E extends keyof ClientToServerEvents>(e: E, ...a: Parameters<ClientToServerEvents[E]>): void }>;
// useHoldToJog.ts
export function useHoldToJog(joint: JogJoint, dir: 1 | -1, speed: Speed): { onPressIn(): void; onPressOut(): void; active: boolean };
```

**Rules:**
- `unreachable` when no connect within 5s; keep retrying in the background.
- `latencyMs` comes from the `net:ping` round trip every 2s.
- `useHoldToJog`:
  - On press: emits `arm:jog` immediately and then every 100ms, plus a light haptic.
  - On press-out, unmount, or AppState change to `background`/`inactive`: emits `arm:jogStop` once and clears the timer.

- [ ] **Step 1: Failing tests** (fake timers, mocked socket.io-client):
  - `no url gives no-server`
  - `connect failure becomes unreachable after 5s`
  - `arm:state updates store`
  - `holding sends jog every 100ms`: 350ms held → 4 jogs
  - `release sends one jogStop`
  - `app going to background while held sends jogStop`
  - `unmount while held sends jogStop`
- [ ] **Step 2:** `npx jest connection useHoldToJog`. Expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run again. Expect PASS.
- [ ] **Step 5:** Commit `feat(app): connection store, REST client, hold-to-jog`.

---

### Task 10: Home + Settings screens — owner: app-dev

**Files:**
- Create: `app/app/(tabs)/_layout.tsx` (tabs בית · שליטה · פסולת · הגדרות, lucide icons), `app/app/(tabs)/index.tsx`, `app/app/(tabs)/settings.tsx`
- Test: `app/__tests__/home.test.tsx`, `app/__tests__/settings.test.tsx`

**Content (spec §6):**
- **Home:**
  - `HeroHeader` with the horizontal-dark logo, `ConnectionPill`, `ArmDiagram` and 4 `JointChip`s.
  - Bin cards in a row, scrolling horizontally beyond 3.
  - Two large buttons: "שליטה ידנית" (navigates) and "מיון אוטומטי", which is disabled with a "בקרוב" badge.
  - "פעילות אחרונה": the last 5 history items with thumbnails.
  - When `server` is `no-server`/`unreachable`: an `EmptyState` with title "השרת לא זמין" / "הגדירו כתובת שרת" and an action "להגדרות".
- **Settings:**
  - Server address input (placeholder `192.168.1.20:3000`); saving calls `connect`.
  - The connection state.
  - The limits table, read-only (min–max per joint).
  - A "מיון מדומה" button that calls `api.simulateSort()`.
  - The app version.

- [ ] **Step 1: Failing tests:**
  - `home shows 3 bins from store`
  - `home shows server-unavailable state with settings action`
  - `auto-sort button is disabled`
  - `settings saves url and calls connect`
  - `settings shows limits 25–135 for base`
- [ ] **Step 2–4:** Run, implement, run until PASS.
- [ ] **Step 5:** Commit `feat(app): home and settings screens`.

---

### Task 11: Manual control screen — owner: app-dev

**Files:**
- Create: `app/app/(tabs)/control.tsx`
- Create in `app/src/components/control/`: `DPad.tsx`, `ReachRocker.tsx`, `GripButtons.tsx`, `SpeedSegment.tsx`, `StopButton.tsx`
- Test: `app/__tests__/control.test.tsx`

**Content (`manual-control-v2.html`):**
- `HeroHeader` with the title "שליטה ידנית", the pill and 4 `JointChip`s. The active joint is marked `active`.
- The camera placeholder card: "המצלמה תתווסף בשלב הבא", tag `CAM · OFF`.
- **DPad** (186pt circle):
  - ◂▸ → `base` with dir −1/+1; ▴▾ → `left` with +1/−1.
  - Centre button: "בית" when `ready`, "הפעל" when `released`. It emits `arm:home`.
- **ReachRocker:** "קדימה" → `right` +1, "אחורה" → `right` −1.
- **GripButtons:** "פתח תפסנית" / "סגור תפסנית" → `arm:grip`.
- **SpeedSegment:** איטי / רגיל / מהיר, default רגיל.
- **StopButton:** "עצירה" → `arm:stop`. Always enabled.
- **The status line** under the pad shows the active motion ("מסובב ימינה…", "מרים…", …).
- **Disabled states:**
  - Arrows, rocker and grip are disabled unless `armOnline && arm.mode !== 'released' && control !== 'other'`.
  - When `control === 'other'`: a banner "בשליטת מכשיר אחר" with a button "קח שליטה".
  - When the arm is offline: a banner "הזרוע לא מחוברת".

- [ ] **Step 1: Failing tests:**
  - `pressing right arrow jogs base +1 at chosen speed`
  - `up arrow jogs left +1`
  - `forward jogs right +1`
  - `centre shows הפעל when released and emits arm:home`
  - `arrows disabled when released`
  - `stop enabled even when control is other`
  - `other-control banner take button emits control:take`
  - `offline banner shown when armOnline false`
- [ ] **Step 2–4:** Run, implement with `useHoldToJog`, run until PASS.
- [ ] **Step 5:** Commit `feat(app): manual control screen`.

---

### Task 12: Waste list + data editor — owner: app-dev

**Files:**
- Create: `app/app/(tabs)/waste.tsx`, `app/app/editor.tsx` (modal; params `kind: 'waste'|'bin'`, `id?`)
- Test: `app/__tests__/waste.test.tsx`, `app/__tests__/editor.test.tsx`

**Content:**
- **List:**
  - Search field "חיפוש פסולת…" (debounced 250ms → `api.wasteTypes(q)`).
  - Rows: photo or `BinIcon` fallback, name, "פח: {bin}" with a color dot, and a chevron.
  - A "+" FAB.
- **Editor:**
  - Segmented "פסולת" | "פח", and "הוסף חדש" / "ערוך קיים".
  - Waste form: a photo picker ("צלם" / "בחר מהגלריה", via expo-image-picker), "שם הפסולת", and a bin picker.
  - Bin form: "שם", a color from `BIN_PALETTE`, "קיבולת", "רוקן פח".
  - "שמירה"; "מחיקה" with an in-app confirm sheet.
  - Server errors (e.g. the 409) are shown inline in Hebrew.

- [ ] **Step 1: Failing tests:**
  - `search calls api with q after debounce`
  - `row shows bin name`
  - `save new waste type calls create then uploadPhoto when photo chosen`
  - `deleting a bin with waste types shows the server message`
  - `bin color choices are the 6 palette colors`
- [ ] **Step 2–4:** Run, implement, run until PASS.
- [ ] **Step 5:** Commit `feat(app): waste list and data editor`.

---

### Task 13: Design review + full QA pass — owner: ui-designer + qa-tester

**Files:**
- Create: `docs/qa/2026-sortarm-phone-checklist.md`
- Modify: whatever the review flags. ui-designer changes the components; app-dev changes the screens.

- [ ] **Step 1:** ui-designer runs `review-checklist.md` against every screen next to its mockup, on a real phone (Expo Go, server in sim mode), and lists the findings.
- [ ] **Step 2:** The owners fix the findings. Each fix is its own commit.
- [ ] **Step 3:** qa-tester runs `cd server && npm test` and `cd app && npx jest`. Expect all PASS.
- [ ] **Step 4:** qa-tester writes the phone checklist and runs it with the user, covering:
  1. Set the server address.
  2. Home shows "מחובר" and bins.
  3. "הפעל", then hold each arrow; the arm diagram moves and stops at the limits.
  4. Lock the phone while holding an arrow; the arm stops.
  5. Kill the server; the app shows "השרת לא זמין" and the controls grey out.
  6. With two phones: control lock and take-over.
  7. Add a waste type with a camera photo.
  8. Delete a used bin; the Hebrew error appears.
  9. "מיון מדומה" updates home live.
- [ ] **Step 5:** Commit `docs(qa): phone checklist and design review fixes`.

---

### Task 14: Firmware `arm_mqtt` — owner: main (blocked until the ranges are measured)

**Files:**
- Create: `src/arm_mqtt/arm_mqtt.cpp`, `include/secrets.example.h` (`WIFI_SSID`, `WIFI_PASS`, `MQTT_HOST`)
- Modify: `platformio.ini`. Add `[env:arm_mqtt]` with `build_src_filter = -<*> +<arm_mqtt/>` and `lib_deps = knolleary/PubSubClient@^2.8, bblanchon/ArduinoJson@^7`. Also exclude `arm_mqtt/` from the `esp32dev` and `servo_test` filters.

**Interfaces:**
- Consumes: the MQTT topics and payloads from `shared/protocol.ts`, and the ArmCore rules from Task 3. Port them 1:1 to C++, with the measured limits and per-joint `inverted` from the range report.
- Boots `released` (no servo signal). Reconnecting Wi‑Fi/MQTT forces `released`.

- [ ] **Step 1:** Port the ArmCore rules (modes, speeds, 300ms deadman, 600ms ping timeout, limits, gripper open/closed).
  - Publish `state` at ≤ 10Hz while moving and 1Hz idle.
  - `status` online, retained, with a will of `offline`.
  - `limits` retained.
- [ ] **Step 2:** `pio run -e arm_mqtt` succeeds, and `pio run -e servo_test -e esp32dev` still succeeds.
- [ ] **Step 3:** Run the server with `ARM_MODE=real`, flash, and repeat phone checklist items 3–5 on the real arm.
- [ ] **Step 4:** Commit `feat(firmware): MQTT arm firmware`.
