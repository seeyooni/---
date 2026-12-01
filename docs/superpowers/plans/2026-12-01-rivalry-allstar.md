# Rivalry Series & All-Star Game v2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the Rivalry Series (fixed KBO derbies + dynamic rivalries + front-office effects) and All-Star Game v2 (real Dream vs Nanum 5:5 divisions, fan voting + manager picks, Home Run Derby, MVP/selection rewards, and archive/modal UI) as a dedicated `src/gm-events.js` (`KBO_GM.Events`) module.

**Architecture:** All domain rules, deterministic seeded selection, derby tournament, rivalry tracking, and reward logic live in `src/gm-events.js` (module #22, loaded after `gm-legacy.js` and before `gm-frontoffice.js`). Existing simulation files (`gm-weekly-sim.js`, `gm-setup.js`, `gm-frontoffice.js`) receive minimal thin delegation hooks, while UI renders via `KBO_GM.UIRecords` (`src/gm-ui-records.js`) and guarded wrappers in `src/gm-ui.js`.

**Tech Stack:** Vanilla ES2020+ IIFE classic `<script>` modules, Node `vm` test harness, single-file bundler (`tools/build.mjs`), test harness sync (`tools/sync-tests.mjs`), Playwright responsive audit.

**Spec:** `docs/superpowers/specs/2026-12-01-rivalry-allstar-design.md`

## Global Constraints

- Zero external runtime dependencies; classic IIFE `(function (root, factory) { ... })` format.
- `src/gm-match-sim.js` win/loss/scoring math MUST remain completely untouched (rivalry/All-Star affect front-office metrics, morale, budget, awards, and presentation only).
- All-Star selection, Home Run Derby, game score, and MVP MUST be deterministic per year via `seededRoll` without mutating the main simulation RNG stream.
- 100% legacy save compatibility via `ensureEventState(context)` (missing `rivalryState`, `allStarHistory`, `allStarCount`, `awards` never throw).
- Module count updates cleanly from `21 → 22` across `index.html`, `tools/build.mjs`, `tools/sync-tests.mjs`, and `tests/ui-modules-test.js`; `npm run build:check` and `npm run sync-tests:check` MUST pass.
- All dynamic UI strings escaped via `esc()`; new modal/badge/table layouts maintain 0px horizontal overflow across `1440×900`, `768×1024`, and `375×812`.

## Review Focus

- **Year rollover resets `seasonRecords` without wiping `allTimeRecords`:** When `context.currentYear` advances, `ensureEventState` resets `seasonRecords` for the new year while preserving `allTimeRecords` and `lastKsPair` (tested in Task 1 & Task 3).
- **Empty position pool or injured/suspended players during All-Star selection:** If a division lacks a healthy player at a specific Best-12 slot (e.g., `CP` or `DH`), selection falls back cleanly to the best unselected pitcher/batter in that division without throwing or returning duplicates (tested in Task 2).
- **10-team minimum 1-player All-Star guarantee:** Even if one team has poor WAR and zero Best-12 fan-vote winners, Manager Picks MUST include at least 1 healthy player from every KBO team (tested in Task 2).
- **Double-trigger guard on 7/17 All-Star Break:** Calling `runAllStarBreak` twice in the same `currentYear` MUST be a no-op on the second call so `allStarCount`, `fanRatio`, `budget`, and `allStarHistory` are never double-awarded (tested in Task 2 & Task 3).
- **XSS safety & isolated `gm-ui.js` loading:** `tests/game-fx-test.js` loads `gm-ui.js` alone without `gm-events.js` or `gm-ui-records.js`; all UI calls to `GM.Events` and `GM.UIRecords.openAllStarModal` MUST be guarded, and custom player/team names inside All-Star modals MUST be escaped via `esc()` (tested in Task 4 & Task 5).

---

### Task 1: Scaffold `src/gm-events.js` (`KBO_GM.Events`), 22-Module Wiring & Rivalry Core

**Files:**
- Create: `src/gm-events.js`
- Create: `tests/rivalry-allstar-test.js`
- Modify: `index.html:5224-5235`
- Modify: `tools/build.mjs` (module count `21 → 22`)
- Modify: `tools/sync-tests.mjs` (module count `21 → 22`)
- Modify: `tests/ui-modules-test.js` (module count `21 → 22`)

**Interfaces:**
- Produces on `KBO_GM.Events`:
  - `FIXED_RIVALRIES` (10 entries covering all 10 KBO teams)
  - `ALLSTAR_DIVISIONS` (`{ dream: ["SAM","DOO","KT","SSG","LOT"], nanum: ["KIA","LG","HAN","NC","KIW"] }`)
  - `makePairKey(idA, idB) -> string`
  - `ensureEventState(context) -> rivalryState` (initializes missing `rivalryState`, handles `seasonYear` rollover resetting `seasonRecords` while keeping `allTimeRecords`)
  - `recordKoreanSeriesMatchup(context, champId, runnerUpId) -> void`
  - `getRivalryInfo(context, teamIdA, teamIdB) -> { isRivalry, pairKey, name, intensity, tags }`
  - `settleWeeklyRivalries(context, weekMatches) -> { events: Array, userHighlights: Array }`

- [ ] **Step 1: Write failing tests in `tests/rivalry-allstar-test.js` for Rivalry Core**
  - Test 1: All 10 KBO teams (`KIA, SAM, LG, DOO, KT, SSG, LOT, HAN, NC, KIW`) appear in `FIXED_RIVALRIES`; `getRivalryInfo(ctx, "LG", "DOO")` and `getRivalryInfo(ctx, "DOO", "LG")` both return `isRivalry: true, name: "잠실 더비", intensity: "HIGH"`.
  - Test 2: Dynamic rivalries — `recordKoreanSeriesMatchup(ctx, "KIA", "LG")` marks `KIA`/`LG` as `HIGH` with `"KS_REMATCH"`; `recordKoreanSeriesMatchup(ctx, "LG", "DOO")` combines `"잠실 더비 · KS 리매치"`; `currentWeek >= 15` with 1st vs 2nd within `2.5` GB adds `"PENNANT_RACE"` (`HIGH`).
  - Test 3: `settleWeeklyRivalries(ctx, matches)` applies exact spec bonuses:
    - `HIGH` home game `+12000` budget, `MID` `+7000`
    - Sweep win (`3-0` or `2-0`): `HIGH` `fanRatio +6` / `MID` `+5`, `ownerTrust +3`, 1G `morale +4`
    - Series win (`2-1`): `HIGH` `fanRatio +3` / `MID` `+2`, `ownerTrust +1`, 1G `morale +2`
    - Swept loss (`0-3`): `HIGH` `fanRatio -5` / `MID` `-4`, `ownerTrust -2`, 1G `morale -3`
    - Series loss (`1-2`): `fanRatio -2`, 1G `morale -1`
    - All metrics clamped `0..100`, `seasonRecords` and `allTimeRecords` incremented.
  - Test 4: Legacy save without `rivalryState` initializes cleanly via `ensureEventState`; advancing `currentYear` resets `seasonRecords` while keeping `allTimeRecords` and `lastKsPair`.

- [ ] **Step 2: Run test to verify failure**
  Run: `node tests/rivalry-allstar-test.js`
  Expected: FAIL (`src/gm-events.js` does not exist yet).

- [ ] **Step 3: Implement `src/gm-events.js` Rivalry Core & update 22-module wiring**
  - Create `src/gm-events.js` with `FIXED_RIVALRIES`, `ALLSTAR_DIVISIONS`, `seededRoll` helper, `makePairKey`, `ensureEventState`, `recordKoreanSeriesMatchup`, `getRivalryInfo`, `settleWeeklyRivalries`, and register `KBO_GM.Events`.
  - Add `<script src="src/gm-events.js"></script>` in `index.html` right after `src/gm-legacy.js`.
  - Update module count check `21 → 22` in `tools/build.mjs`, `tools/sync-tests.mjs`, and `tests/ui-modules-test.js`.

- [ ] **Step 4: Run tests and build/sync checks**
  Run: `node --check src/gm-events.js; node tools/build.mjs; node tools/sync-tests.mjs; node tests/rivalry-allstar-test.js; node tests/ui-modules-test.js; npm run build:check; npm run sync-tests:check`
  Expected: All PASS (22 modules).

- [ ] **Step 5: Commit**
  ```bash
  git add src/gm-events.js index.html tools/build.mjs tools/sync-tests.mjs tests/ui-modules-test.js tests/rivalry-allstar-test.js dist/kbo-gm.html tests/verify.html
  git commit -m "feat(events): add src/gm-events.js rivalry core and 22-module wiring"
  ```

---

### Task 2: All-Star Game v2 & Home Run Derby Core in `src/gm-events.js`

**Files:**
- Modify: `src/gm-events.js`
- Modify: `src/gm-frontoffice.js:153-203` (delegate `buildAllStarGame` to `KBO_GM.Events.buildAllStarGame`)
- Test: `tests/rivalry-allstar-test.js`

**Interfaces:**
- Consumes: `ALLSTAR_DIVISIONS`, `seededRoll`, `ensureEventState` from Task 1.
- Produces on `KBO_GM.Events`:
  - `runHomeRunDerby(context, year) -> { participants, quarterfinals, semifinals, final, champion, runnerUp }`
  - `buildAllStarGame(context) -> AllStarReport` (keeps legacy fields `year, dreamScore, nanumScore, winner, mvp, mySelections, squadSize` + adds `innings, dreamRoster, nanumRoster, fanVoteLeader, bestPitcher, bestBatter, derby`)
  - `applyAllStarRewards(context, report) -> { selections, mvpBonus, derbyBonus, fanVoteBonus, summaryLines }`
  - `runAllStarBreak(context) -> { ran: boolean, report, rewards }` (idempotent per `currentYear` via `context._lastAllStarYear`)

- [ ] **Step 1: Add failing tests in `tests/rivalry-allstar-test.js` for All-Star v2 & Derby**
  - Test 5: `buildAllStarGame(ctx)` assigns `SAM,DOO,KT,SSG,LOT` exclusively to Dream and `KIA,LG,HAN,NC,KIW` exclusively to Nanum; 24 players per division (12 Best-12 + 12 Manager Picks); every KBO team has ≥1 player even when one team has artificially depressed WAR; injured players excluded; missing position slot falls back cleanly without duplicates.
  - Test 6: Determinism — two calls to `buildAllStarGame(ctx)` on the same state return identical `dreamScore`, `nanumScore`, `innings`, `mvp`, and `derby.champion`.
  - Test 7: `runHomeRunDerby(ctx, year)` picks 8 batters (4 Dream, 4 Nanum), produces 4 quarterfinals, 2 semifinals, 1 final, and a valid `champion` / `runnerUp`.
  - Test 8: `runAllStarBreak(ctx)` applies `allStarCount +1` to all selected players, user selections `morale +6`, user MVP (`fanRatio +4`, `ownerTrust +2`, `budget +10000`, `morale +10`, `awards` entry `"올스타 MVP"`), user Derby champion (`fanRatio +2`, `morale +8`, `awards` entry `"홈런더비 우승"`), user Fan Vote leader (`fanRatio +2`, `budget +5000`); calling `runAllStarBreak(ctx)` a second time in the same year returns `{ ran: false }` and does not double-apply rewards.
  - Test 9: Backward compatibility — `KBO_GM.FrontOffice.buildAllStarGame(ctx)` delegates to `KBO_GM.Events.buildAllStarGame(ctx)` and returns all legacy fields.

- [ ] **Step 2: Run test to verify new tests fail**
  Run: `node tests/rivalry-allstar-test.js`
  Expected: FAIL on Tests 5–9.

- [ ] **Step 3: Implement All-Star v2 & Derby in `src/gm-events.js` and delegate in `src/gm-frontoffice.js`**
  - Implement `runHomeRunDerby`, `buildAllStarGame`, `applyAllStarRewards`, `runAllStarBreak` matching spec Section 3.
  - In `src/gm-frontoffice.js`, have `buildAllStarGame(context)` delegate to `KBO_GM.Events.buildAllStarGame(context)` when available (keeping minimal fallback if `Events` is absent).

- [ ] **Step 4: Run tests**
  Run: `node --check src/gm-events.js; node --check src/gm-frontoffice.js; node tests/rivalry-allstar-test.js`
  Expected: All 9 tests PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add src/gm-events.js src/gm-frontoffice.js tests/rivalry-allstar-test.js
  git commit -m "feat(events): implement All-Star Game v2, Home Run Derby, and rewards"
  ```

---

### Task 3: Simulation & Calendar Hooks (`src/gm-weekly-sim.js`, `src/gm-setup.js`)

**Files:**
- Modify: `src/gm-weekly-sim.js` (`runKBOWeeklySim`: call `KBO_GM.Events.settleWeeklyRivalries`, attach `rivalryReport` to return object)
- Modify: `src/gm-setup.js` (Korean Series completion: call `recordKoreanSeriesMatchup`; 7/17 All-Star trigger: call `KBO_GM.Events.runAllStarBreak(context)`)
- Test: `tests/rivalry-allstar-test.js`

**Interfaces:**
- Consumes: `KBO_GM.Events.settleWeeklyRivalries`, `recordKoreanSeriesMatchup`, `runAllStarBreak` from Tasks 1–2.
- Produces:
  - `runKBOWeeklySim` return object includes `rivalryReport: { events, userHighlights }` (and `advanceOneWeek` preserves it on `kbo.rivalryReport`).
  - `gm-setup.js` 7/17 `ALLSTAR_GAME` daily event carries full v2 `report` + `rewards` and appends to `context.allStarHistory` (capped at 15 years).

- [ ] **Step 1: Add failing integration test in `tests/rivalry-allstar-test.js`**
  - Test 10: Running a real `advanceOneWeek` during regular season populates `context.rivalryState` when rivalry matchups occur and returns `kbo.rivalryReport` without altering match-sim invariants; advancing across `07-17` triggers `runAllStarBreak` once and populates `context.allStarHistory` with v2 `innings` + `derby`.

- [ ] **Step 2: Run test to verify failure**
  Run: `node tests/rivalry-allstar-test.js`
  Expected: FAIL on Test 10.

- [ ] **Step 3: Wire hooks in `src/gm-weekly-sim.js` and `src/gm-setup.js`**
  - In `src/gm-weekly-sim.js` (`runKBOWeeklySim`): after `context.kboTeams.forEach(...)` weekly settlement, call `KBO_GM.Events.settleWeeklyRivalries(context, matchResults)` (guarded) and include `rivalryReport` in the returned object.
  - In `src/gm-setup.js`:
    - At Korean Series finish (lines ~3700 / ~3725 where `psRes.report.championTeamId` and `runnerUpTeamId` exist), call `gm.Events.recordKoreanSeriesMatchup(context, champId, runnerUpId)` (guarded).
    - At 7/17 All-Star trigger (lines ~4055–4070), call `gm.Events.runAllStarBreak(context)` (guarded, falling back to `FrontOffice.buildAllStarGame`), and push the richer `ALLSTAR_GAME` daily event message (including 홈런더비 우승자 & 내 구단 보상 요약).

- [ ] **Step 4: Run tests & regression suite**
  Run: `node --check src/gm-weekly-sim.js; node --check src/gm-setup.js; node tests/rivalry-allstar-test.js; node tests/press-conference-test.js; node tests/gm-career-test.js; node tests/hall-of-fame-test.js`
  Expected: All PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add src/gm-weekly-sim.js src/gm-setup.js tests/rivalry-allstar-test.js
  git commit -m "feat(sim): wire weekly rivalry settlement, KS rematch, and All-Star break v2"
  ```

---

### Task 4: UI — All-Star Result Modal & Records Rivalry/All-Star Archive (`src/gm-ui-records.js`, `src/gm-ui.js`, `index.html`)

**Files:**
- Modify: `index.html` (add `data-rec-sub="rivalryAllStar"` button in Records subtab bar + CSS styles for rivalry badges, All-Star scoreboard, derby bracket, responsive rules)
- Modify: `src/gm-ui-records.js` (`renderRivalryAllStarSubtab`, `openAllStarModal`, export `openAllStarModal` on `KBO_GM.UIRecords`)
- Modify: `src/gm-ui.js` (add `openAllStarModal` guarded wrapper, wire `data-open-allstar-year` click handler)
- Test: `tests/ui-modules-test.js` (assert `KBO_GM.UIRecords.openAllStarModal` export)

**Interfaces:**
- Consumes: `KBO_GM.Events.FIXED_RIVALRIES`, `getRivalryInfo`, `ensureEventState`; `KBO_GM.UIBridge` (`$`, `esc`, `fmtMoney`, `STATE`).
- Produces:
  - `KBO_GM.UIRecords.openAllStarModal(ctx, report)` — opens `#gmModalBackdrop` showing 9-inning scoreboard (`.table-wrap`), MVP/Derby/Fan-Vote highlight cards, user rewards summary, and interactive tab toggle (`내 구단 선발` / `홈런 더비` / `드림 vs 나눔 로스터`).
  - `renderRecordsTab` handles `sub === "rivalryAllStar"` displaying user's fixed + dynamic rivals with season/all-time W-L-D records and past All-Star cards with `[상세 보기]` (`data-open-allstar-year`).

- [ ] **Step 1: Add failing test in `tests/ui-modules-test.js` for `openAllStarModal` export**
  - Extend Test 5 in `tests/ui-modules-test.js` to assert `typeof KBO_GM.UIRecords.openAllStarModal === "function"`.

- [ ] **Step 2: Run test to verify failure**
  Run: `node tests/ui-modules-test.js`
  Expected: FAIL on `openAllStarModal`.

- [ ] **Step 3: Implement UI in `index.html`, `src/gm-ui-records.js`, and `src/gm-ui.js`**
  - Add `<button type="button" class="subtab-btn" data-rec-sub="rivalryAllStar">라이벌·올스타</button>` in `index.html:5066`.
  - Add scoped CSS (`.rivalry-badge`, `.rivalry-badge-high`, `.asg-scoreboard`, `.asg-highlight-grid`, `.asg-derby-grid`, `.asg-roster-grid` + `@media (max-width: 640px)` 1-col stacking) in `index.html`.
  - Implement `renderRivalryAllStarSubtab(ctx, container)` and `openAllStarModal(ctx, report)` in `src/gm-ui-records.js` with full `esc()` escaping and `.table-wrap` scroll wrappers.
  - Add guarded `openAllStarModal(ctx, report)` wrapper and `data-open-allstar-year` delegated click handler in `src/gm-ui.js`.

- [ ] **Step 4: Run tests**
  Run: `node --check src/gm-ui-records.js; node --check src/gm-ui.js; node tests/ui-modules-test.js; node tests/game-fx-test.js`
  Expected: All PASS (including isolated `gm-ui.js` in `game-fx-test.js`).

- [ ] **Step 5: Commit**
  ```bash
  git add index.html src/gm-ui-records.js src/gm-ui.js tests/ui-modules-test.js
  git commit -m "feat(ui): add All-Star result modal and Rivalry/All-Star archive subtab"
  ```

---

### Task 5: UI — Weekly Rivalry Preview/Summary, Sweep FX, All-Star Auto-Modal & Full Verification

**Files:**
- Modify: `src/gm-ui.js` (weekly rivalry preview badge on home/schedule, post-week rivalry summary card, sweep `showMoment`, auto-open `openAllStarModal` on 7/17 `ALLSTAR_GAME`, route `ALLSTAR_GAME` notification to `records:rivalryAllStar`)
- Regenerate: `dist/kbo-gm.html`, `tests/verify.html`

**Interfaces:**
- Consumes: `KBO_GM.Events.getRivalryInfo`, `KBO_GM.UIRecords.openAllStarModal`, `STATE.lastWeeklyReport.kbo.rivalryReport`, `showMoment`.

- [ ] **Step 1: Wire Home/Weekly Rivalry UI, Sweep FX & All-Star Auto-Modal in `src/gm-ui.js`**
  - In weekly advance handler (`gm-ui.js`): when `STATE.lastWeeklyReport.kbo.rivalryReport.userHighlights` contains a sweep win, trigger `showMoment({ badge: "라이벌전 스윕!", ... })`.
  - In daily/week advance event handler: when an `ALLSTAR_GAME` event with `report` fires, open `openAllStarModal(ctx, ev.report)` (if no higher-priority modal is open) and route `ALLSTAR_GAME` notification clicks to `{ tab: "records", sub: "rivalryAllStar" }`.
  - In Pennant Home / Weekly Report summary rendering: show active week rivalry preview badge (if user plays a rival this week) and latest `userHighlights` rivalry settlement card (opponent, series result, attendance bonus, fan/morale delta).

- [ ] **Step 2: Rebuild bundle & test harness and run all automated tests**
  Run: `node --check src/gm-ui.js; node tools/build.mjs; node tools/sync-tests.mjs; node tests/rivalry-allstar-test.js; node tests/ui-modules-test.js; node tests/game-fx-test.js; node tests/press-conference-test.js; node tests/gm-career-test.js; node tests/hall-of-fame-test.js; node tests/national-team-test.js; npm run build:check; npm run sync-tests:check`
  Expected: All PASS (22 modules).

- [ ] **Step 3: Playwright live UI & responsive verification (`1440×900`, `768×1024`, `375×812`)**
  - Start local static server, open `index.html`, verify:
    1. `records → rivalryAllStar` subtab renders user's rivalries and All-Star archive with 0 console errors and 0px horizontal overflow across 1440 / 768 / 375.
    2. Triggering `KBO_GM.Events.buildAllStarGame(ctx)` + `KBO_GM.UIRecords.openAllStarModal(ctx, report)` renders the 9-inning scoreboard, MVP/Derby/Fan-Vote cards, and tab toggles cleanly with 0px horizontal overflow across 1440 / 768 / 375.
  - Close Playwright browser and stop static server.

- [ ] **Step 4: Commit**
  ```bash
  git add src/gm-ui.js dist/kbo-gm.html tests/verify.html
  git commit -m "feat(ui): add weekly rivalry preview/summary, sweep FX, and All-Star auto-modal"
  ```
