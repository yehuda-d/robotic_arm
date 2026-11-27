# SDD ledger — plan: docs/superpowers/plans/2026-11-27-sortarm-app.md

Spec: docs/superpowers/specs/2026-11-27-sortarm-app-design.md (reachable)
Branch: sortarm-app (from servo-range-measurement @ 91a2e23)

## Pre-flight scan

| Pair / task | Produces vs consumes | Finding |
|---|---|---|
| T2 → T3..T12 | shared/protocol.ts types, TOPICS, SPEED, timing consts | consistent; ArmLimits used by T4 'limits' event and T8 ArmDiagram |
| T3 → T4 | ArmCore(limits, now).handle/tick/state | consistent |
| T4 → T6 | ArmGateway.connect/send/online/lastState/events; ControlLock.tryClaim/take/release/statusFor | consistent |
| T5 → T6 | createHttpApp({db, uploadsDir, onChange}) | consistent |
| T7 → T8 | tokens, BinIcon, ArmMark | consistent |
| T8 → T10/T11 | ConnectionPill states 'connected/connecting/unreachable/arm-offline' vs T9 ServerConn incl. 'no-server' | mismatch → Ruling 2 |
| T9 → T10..T12 | useConnection, api, useHoldToJog | consistent |
| T1 vs .gitignore | T1 adds `.superpowers/` but it is already present (commit 91a2e23) | Ruling 3 |
| T1 self | owner "main" | Ruling 4 |
| T2 self | tests fillPercent + DEFAULT_LIMITS; files match | ok |
| T3 self | tests use 20/45/70 °/s, 300/600 ms, limits from constraints | ok |
| T4 self | int tests need random ports for broker | ok |
| T5 self | big.jpg generated in test, txt for 415 | ok |
| T6 self | "stops within 400ms" = 300ms deadman + 50ms tick | ok |
| T7 self | create-expo-app inside repo may create nested .git / demo files | Ruling 5 |
| T8–T12 self | tests match listed components | ok |
| T13 self | needs phone + user | Ruling 6 |
| T14 | blocked on range measurement | Ruling 7 |
| Plan "parallel waves" vs SDD "never parallel implementers" | | Ruling 1 |

## Rulings

- Ruling 1: Run wave tasks in parallel ONLY when their files are disjoint (server/ vs app/); each agent stages explicit paths (`git add <paths>`, never `git add -A`) and retries on index.lock — user explicitly asked for agents working in parallel — cost if wrong: a commit collision needing a manual re-commit.
- Ruling 2: ConnectionPill accepts `'no-server'` too (label "לא הוגדר שרת"); screens pass `server==='connected' ? (armOnline ? 'connected':'arm-offline') : server` — keeps one mapping — cost: tiny prop change.
- Ruling 3: Task 1 does not re-add `.superpowers/` to .gitignore — already there — none.
- Ruling 4: Task 1 is dispatched to an implementer + reviewed like any task, not done by the controller — SDD forbids controller implementation — none.
- Ruling 5: Project agents load only at session start, so implementers are `general-purpose` subagents told to read and follow `.claude/agents/<owner>.md` (and the app-design skill for ui-designer) — cost: none functionally.
- Ruling 6: Task 13 phone run needs the user; the automated parts (design review vs mockups, full test runs, checklist file) run now; the on-phone run is handed to the user — cost: design issues only visible on a device found later.
- Ruling 7: Task 14 (firmware) is skipped in this run, it waits for the range measurement — spec says connection can come last — cost: none now.
- Ruling 8: create-expo-app: if it creates `app/.git`, delete it; remove demo screens/components it generates — cost: none.

## Progress

- Task 1: implemented f99020b (base 91a2e23), review dispatched
- Task 1: review ❌ (bin palette 3/6). Ruling 11: also fold minors (contrast, joint card default, disabled tokens, token-vs-mockup precedence) into fix round 1 because Task 7 designer is consuming the skill now — cost: slightly bigger fix. Ruling 12: grey bin keeps #6b7588; muted text token becomes #5a6476.
- Task 1: fix round 1 dispatched (resume implementer)
- Task 1: minor (deferred): qa-tester "test files only" enforced by prose only; splash logo C claim unverified; home screen element tokens thin
- Task 1: fix round 1/5 (5 addressed, 1 new Important — "mockups win on colors" reopens #6b7588 as text; commit ef9772d)
- Ruling 13: tokens win on colors too; mockups authoritative only for layout/hierarchy; #6b7588 text→#5a6476, #4fd1c5→#3fd0c0 — my Ruling 11 wording was wrong — cost: none.
- Task 1: fix round 2/5 (precedence addressed; checklist item 10 exemption — Ruling 15: the exemption IS the requested fix (WCAG 1.4.3 inactive components), counted addressed; new Important: checklist item 8 vs precedence; commit 7d50624)
- Task 1: fix round 3/5 (1 addressed, 0 open; commit 55e1449)
- Task 1: complete (commits f99020b..55e1449, review clean)
- Task 1: minor (deferred): design-language.md:11 omits "copy"; :77 "following the mockups" for SVG could read as colors
- Task 3: complete (commits c303e66..6e525a8, review clean)
- Task 3: minor (deferred): tests missing for rulings (jog/grip replace home; home retarget 45; grip ignored released; clamp at min; ping timeout during refreshed jog; speed change mid-jog)
- Task 3: minor (deferred): double-tap home during slow attach jumps to 45°/s — consider keeping 20°/s while attaching
- Task 3: minor (deferred): jogStop also halts home/grip (fails safe; document + test)
- Task 3: minor (deferred): out-of-order timestamps move lastMessage/lastJog backwards — use Math.max
- Task 3: minor (deferred): home/open/closed targets not clamped to [min,max]
- Task 3: minor (deferred): c303e66 has a failing test (fixed in 6e525a8) — squash before merge if desired
- Task 5: implemented 11be85d (base 6e525a8), review ❌ (simulate copies waste photo into sort_events)
- Ruling 16: event photoUrl = event photo ?? waste type's current photo (joined); deleted refs fall back to "נמחק"/#6b7588 — keeps spec §5 (column empty) and still shows thumbnails — cost: small.
- Task 5: fix round 1/5 (3 addressed, 0 open; commit 302238f)
- Task 5: complete (commits 11be85d..302238f, review clean)
- Task 5: minor (deferred): MulterError LIMIT_FILE_SIZE returns 400 instead of 413
- Task 5: minor (deferred): onChange throwing after commit returns 500; missing tests for waste PATCH/DELETE, 404s, simulate with no types (409), bin PATCH bad color, bad binId
- Task 4: implemented 7027bb9 (base 302238f), review ❌ (LWT untested) + 4 Important (offline queue replay, sim no re-announce after reconnect, swallowed errors)
- Task 4: fix round 1/5 (5 addressed, 0 open; commit 6cae049)
- Task 4: complete (commits 7027bb9..6cae049, review clean)
- Task 4: minor (deferred): sim keeps publishing every 50ms while broker down (possible warn noise); no timeout test for startSimArm; test spies private gateway client field
- Task 6: implemented 50fb663 (base 6cae049), review ❌ CRITICAL (malformed socket event crashes server) + Important (disconnect test passes via deadman; REST CORS)
- Task 6: fix round 1 dispatched (+ minors: gate tests, jogStop no-claim, take→jogStop, gateway limits cache, dbPath dir)
- Task 6: minor (deferred): freePort probe race (tests only); "B jog ignored" assertion relies on opposite direction
- Task 7: implemented 55ccd0c, review ❌ (colors.muted = #6b7588)
- Task 7: fix round 1 dispatched (+ minors: shades for 6 bins, viewBox clip, remove AGENTS.md)
- Task 7: minor (deferred): brand-only colors to add to design-language.md (docs pass); reactCompiler experiment flag without babel plugin — glance; forceRTL needs one reload in Expo Go
- Ruling 17: Task 9 (app/src/lib) dispatched while Task 7 is under review — disjoint files; T7 fixes stay in theme/brand/config — cost: possible package.json merge in app/.
- Task 9: implemented 3f5af33, review dispatched (opus)
- Task 7: fix round 1 landed in 6d67447 (mislabeled "feat(app): connection store…" due to a parallel-commit race; contents == orphan 102b5c4). Ruling 18: keep history as is (no rewrite while agents run); note for final review/squash — cost: confusing commit message.
- Task 6: fix round 1/5 (8 addressed, 0 open; commit 013d389)
- Task 6: complete (commits 50fb663..013d389, review clean)
- Task 6: minor (deferred): before the arm publishes limits, a new client gets no arm:limits (was DEFAULT_LIMITS); app handles null
- Task 7: fix round 1/5 (3 addressed, 0 open; commit 6d67447)
- Task 7: complete (commits 55ccd0c..6d67447, review clean)
- Task 7: minor (deferred): darken() assumes #rrggbb; brand-only colors + hero token names to document in design-language.md
- Task 8: implementer dispatched (ui-designer)
- Task 9: complete (commit 3f5af33, review clean)
- Task 8: implemented ef2196e, review: Approved after Important (textAlign 'left' in RTL)
- Task 8: fix round 1/5 (4 addressed, 0 open; commit 9818fa9)
- Task 8: complete (commits ef2196e..9818fa9, review clean)
- Ruling 22: Logo.tsx textAlign 'left' stays — the lockup is deliberately direction:'ltr' (Latin wordmark), so 'left' is correct there — cost: none.
- Task 8: minor (deferred): JointChip a11y label speaks "—" as dash
- Task 8: minor (deferred): animated active joint card (spec §7) — follow-up in Task 13; HeroHeader `right` → `trailing` rename; pill rgba into tokens; ArmDiagram gripper jaws static; it.each in ui test; verify right/left visual direction on hardware
- Ruling 20: expo-router root is app/src/app (plan said app/app). Task 10 owns root _layout.tsx (+ editor modal registration, startup connect); Task 12 only creates editor.tsx — cost: none.
- Ruling 21: Tasks 10/11/12 dispatched in parallel with the Task 8 review (UI kit API unlikely to change) — cost: possible small rework if T8 review changes props.
- Rules file updated: path-limited commits (`git commit -- <paths>`) after the 6d67447 race.
- Tasks 10, 11, 12: implementers dispatched
- Task 12: implemented 08125d1, review: Important (upload-failure retry duplicates waste type) → fix round 1 dispatched with minors
- Task 12: minor (deferred): emptied.from heuristic in BinForm
- Task 12 (orig): Bin editor entry point → sent to Task 10 (Home bin cards push /editor?kind=bin&id=)
- (2939584 = Task 11's useHoldToJog ref fix, part of Task 11)
- Task 10: implemented 9e52ed9, review Approved with 1 Important (false empty states while connecting) → fix round 1 dispatched + minors
- Ruling 23: Hebrew text alignment convention = no explicit textAlign (natural start under forced RTL); screens using 'right'/'left' to be aligned in Task 13 — cost: a visual pass on device.
- Task 11: implemented 2939584, 0023f01, review dispatched (opus)
- Task 9: minor (carry into Task 10/11 dispatch per Ruling 19): stale jog params mid-hold (read via ref); refetch bins/history on every reconnect; reset control to 'free' on disconnect; fetch timeout
- Task 9: minor (deferred): 'inactive' AppState untested; api/settings untested; api before connect uses relative base
- Ruling 19: fold Task 9 minors 1-3 into Task 10 (connection refetch/reset) and Task 11 (jog params ref) dispatches — they touch the code those screens rely on — cost: slightly wider tasks.
- Controller check: app full suite 25/25 pass, tsc clean after 6d67447 + 3f5af33.
- Task 4: minor (deferred): shallow payload validation in gateway; stale retained state replayed after arm death (consumers must gate on online — Task 6 must gate)
- Ruling 14: project agent types became available after the folder move; use them (server-dev/app-dev/ui-designer) for implementers from now on — cost: none.
- Task 2: complete (commits f99020b..4215d07, review clean)
- Task 2: minor (deferred → carried into Task 5 dispatch): fillPercent should be Math.round(100*Math.min(count,capacity)/capacity), clamp ≥0
- Ruling 10: Task 9 runs after Task 7 (needs app/ scaffold + jest-expo), not in parallel with it — cost: a bit of wall-clock.
- Note: untracked `arm_ranges.html` and `robotic_arm/` in repo root are copies the app moved from the old scratch folder — never stage them; ask user before deleting.
- Ruling 9: commit trailer follows the system attribution reminder (whatever model line it gives) over implementer-rules.md — system instruction wins — cost: cosmetic.
