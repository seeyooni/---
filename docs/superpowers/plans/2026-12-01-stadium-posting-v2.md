# Stadium/Facilities v2 & MLB Posting v2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add multi-year (1–4 yr) Stadium Large Projects with Park Factor visualization, and a 30-day multi-club MLB Posting bidding war with annual MLB Alumni season tracking, while preserving 100% compatibility with v1 facilities, v1 posting, and legacy saves.

**Architecture:** Extend the existing domain owner `src/gm-extensions.js` (`KBO_GM.Extensions`) without adding a 23rd script module, wire `premiumWeeklyRevenue` into `src/gm-economy.js`, hook daily/season-end advancement into `src/gm-setup.js`, and surface UI in `src/gm-ui-facilities.js`, `src/gm-ui.js`, and `index.html`. All new randomness uses deterministic `seededRoll` so the main RNG stream and `src/gm-match-sim.js` remain completely untouched.

**Tech Stack:** Vanilla ES2020+ IIFE modules (`window.KBO_GM`), Node.js ESM VM unit/integration tests, Playwright live responsive verification, `tools/build.mjs` & `tools/sync-tests.mjs` (22 modules).

**Spec:** `docs/superpowers/specs/2026-12-01-stadium-posting-v2-design.md`

## Global Constraints

- Zero external runtime dependencies; keep classic `<script src="src/gm-*.js">` 22-module layout (`npm run build:check` and `npm run sync-tests:check` must pass at 22 modules).
- Do NOT modify `src/gm-match-sim.js`.
- Zero `Math.random()` in new stadium project / posting v2 / alumni logic — use deterministic `seededRoll` (`KBO_GM.Events.seededRoll` or identical FNV-1a fallback).
- Zero-value safety: use `numOr(v, fb)` instead of `Number(v) || fb` for `fanRatio`, `ownerTrust`, `morale`, `budget`.
- Legacy saves without `team.stadiumProjects` or `context.activePostings` must initialize cleanly with zero data loss; existing `executeMLBPosting` signature & behavior remain intact for AI/legacy tests.
- All dynamic UI strings escaped via `esc()` or `textContent`; isolated `gm-ui.js` tests (`tests/game-fx-test.js`) stay green; 0px horizontal overflow at `1440×900`, `768×1024`, `375×812`.

## Review Focus

1. **Pre-existing dome stadium (`team.park.dome === true`, e.g., Kiwoom/Gocheok):** `ensureStadiumProjects` must pre-mark `DOME_ROOF` as completed and `startStadiumProject(..., "DOME_ROOF")` must reject duplicate construction — pinned in Task 1 Test 1.
2. **Multi-year construction spanning season rollovers & `fanRatio`/`ownerTrust` at `0`:** `advanceStadiumProjects` must preserve `active` across years until `currentDate >= endDate` and clamp `0` safely via `numOr` — pinned in Task 1 Test 2.
3. **Orphan active posting when player leaves roster mid-30-day window or year rolls over:** `settleMLBPosting` must exit safely if player is no longer on the team, and year rollover must settle any open posting — pinned in Task 2 Test 4 & Task 3 Test 6.
4. **Duplicate posting & annual alumni idempotency:** `getMLBPostingCandidates` must exclude players already in `activePostings`, and `updateMLBAlumniSeasons` called twice for the same year must not duplicate `mlbSeasons` entries — pinned in Task 2 Tests 3 & 5.
5. **Notification deep-link & XSS escaping:** `ECHO_TARGET` entries for `STADIUM_PROJECT_COMPLETED` and `MLB_POSTING_*` must use `sub: "posting"` (not `recSub`), and UI panels must escape all dynamic strings via `esc()` — pinned in Task 5 Test & Playwright audit.

---

### Task 1: Stadium Large Projects Core & Economy Hook

**Files:**
- Modify: `src/gm-extensions.js` (near `FACILITY_SPECS` / `getTeamFacilityEffects` lines 1324–1460)
- Modify: `src/gm-economy.js` (near lines 644–710, weekly revenue sum)
- Create: `tests/stadium-posting-v2-test.js`

**Interfaces:**
- Consumes: `team.facilities`, `team.park`, `team.getAvailableBudget()`, `KBO_GM.Extensions.getTeamFacilityEffects(team)`
- Produces on `KBO_GM.Extensions`:
  - `STADIUM_PROJECTS` (frozen map: `DOME_ROOF` 60억/1460d, `FUTURES_ACADEMY` 40억/1095d, `SKYBOX_LOUNGE` 35억/730d, `HYBRID_TURF_LED` 25억/365d)
  - `ensureStadiumProjects(team) -> { completed: string[], active: object|null }`
  - `startStadiumProject(context, teamId, projectKey) -> { ok, reason?, project?, remainingBudget?, summary? }`
  - `advanceStadiumProjects(context) -> Array<{ teamId, teamName, projectKey, label, date, summary }>`
  - Extended `getTeamFacilityEffects(team)` adding project bonuses + `premiumWeeklyRevenue` (만원/주) + `completedProjects`

- [ ] **Step 1: Write failing tests (Tests 1–2) in `tests/stadium-posting-v2-test.js`**
  - Test 1: `ensureStadiumProjects` initializes legacy team cleanly, pre-completes `DOME_ROOF` when `team.park.dome === true`, and `startStadiumProject` blocks duplicate `DOME_ROOF`, concurrent 2nd project, and insufficient budget.
  - Test 2: `startStadiumProject` deducts budget and sets `endDate` (`+1460`/`+1095`/`+730`/`+365` days); `advanceStadiumProjects` keeps `active` before `endDate`, completes on/after `endDate` across year rollover, sets `park.dome = true`, clamps `fanRatio`/`ownerTrust` safely from `0`, updates `getTeamFacilityEffects` (`stadiumCapacityMul`, `stadiumOccupancyBonus`, `injuryRiskMul`, `tpBonusMul`, `veloBoostChance`, `premiumWeeklyRevenue`), and `gm-economy.js` adds `premiumWeeklyRevenue` to weekly revenue when completed (0 before).
- [ ] **Step 2: Run `node tests/stadium-posting-v2-test.js` and verify FAIL**
- [ ] **Step 3: Implement `STADIUM_PROJECTS`, `ensureStadiumProjects`, `startStadiumProject`, `advanceStadiumProjects`, extend `getTeamFacilityEffects` in `src/gm-extensions.js`, and add `facEff.premiumWeeklyRevenue` in `src/gm-economy.js`**
- [ ] **Step 4: Run `node --check src/gm-extensions.js; node --check src/gm-economy.js; node tests/stadium-posting-v2-test.js` and verify PASS (2/2)**
- [ ] **Step 5: Commit**
  `git add src/gm-extensions.js src/gm-economy.js tests/stadium-posting-v2-test.js && git commit -m "feat(stadium): add multi-year stadium projects core and economy hook"`

---

### Task 2: MLB Posting v2 Core (30-Day Bidding War & Alumni Seasons)

**Files:**
- Modify: `src/gm-extensions.js` (near `POSTING_SYS` lines 1818–2048 & exports)
- Modify: `tests/stadium-posting-v2-test.js`

**Interfaces:**
- Consumes: `getMLBPostingCandidates`, `executeMLBPosting`, `MLB_DESTINATION_TEAMS`, `KBO_GM.Events.seededRoll` (with local FNV-1a fallback)
- Produces on `KBO_GM.Extensions`:
  - `ensurePostingState(context) -> { activePostings, postingHistory }`
  - `startMLBPosting(context, teamId, playerId) -> { ok, reason?, posting?, summary? }`
  - `advanceActivePostings(context, options?) -> Array<{ type, date, teamId, playerId, playerName, posting?, record?, message }>`
  - `settleMLBPosting(context, posting) -> { ok, outcome: "SIGNED"|"FAILED"|"CANCELLED", record?, message }`
  - `updateMLBAlumniSeasons(context, seasonYear?) -> Array<{ year, playerName, mlbTeam, summary, highlight, war }>`

- [ ] **Step 1: Add failing tests (Tests 3–5) in `tests/stadium-posting-v2-test.js`**
  - Test 3: `startMLBPosting` creates deterministic 2–4 MLB suitors, sets 30-day `deadlineDate`, excludes player from `getMLBPostingCandidates` while bidding, and blocks duplicate start.
  - Test 4: `advanceActivePostings` runs round 1 at day 10 and round 2 at day 20 (raising bid/updating log), settles at day 30 into `SIGNED` (progressive fee 20%/17.5%/15%, 40% budget credit, `MLB_POSTED`, `postingHistory` with `mlbSeasons: []`) or `FAILED` (remains on team, `postingRejectedYear` set, morale -6), and handles missing player safely (`CANCELLED`).
  - Test 5: `updateMLBAlumniSeasons` generates deterministic batter/pitcher MLB season summaries for years 1–8 post-posting and is strictly idempotent when called twice for the same year.
- [ ] **Step 2: Run `node tests/stadium-posting-v2-test.js` and verify FAIL on Tests 3–5**
- [ ] **Step 3: Implement `ensurePostingState`, `startMLBPosting`, `advanceActivePostings`, `settleMLBPosting`, `updateMLBAlumniSeasons`, and active-posting filter in `getMLBPostingCandidates` inside `src/gm-extensions.js`**
- [ ] **Step 4: Run `node --check src/gm-extensions.js; node tests/stadium-posting-v2-test.js` and verify PASS (5/5)**
- [ ] **Step 5: Commit**
  `git add src/gm-extensions.js tests/stadium-posting-v2-test.js && git commit -m "feat(posting): add 30-day multi-club MLB posting bidding war and alumni tracking"`

---

### Task 3: Daily & Season-End Integration Hooks (`src/gm-setup.js`)

**Files:**
- Modify: `src/gm-setup.js` (`advanceDays` daily loop & season-end/year-rollover hook)
- Modify: `tests/stadium-posting-v2-test.js`

**Interfaces:**
- Consumes: `GM.Extensions.advanceStadiumProjects`, `GM.Extensions.advanceActivePostings`, `GM.Extensions.updateMLBAlumniSeasons`
- Produces: `dailyEvents` entries of type `STADIUM_PROJECT_COMPLETED`, `MLB_POSTING_UPDATE`, `MLB_POSTING_SIGNED`, `MLB_POSTING_FAILED`, and annual `mlbSeasons` updates on season rollover.

- [ ] **Step 1: Add failing integration test (Test 6) in `tests/stadium-posting-v2-test.js`**
  - Test 6: Using real `GM.Setup.createNewGameContext`, start a stadium project and advance across its `endDate` via `GM.Setup.advanceDays` → emits `STADIUM_PROJECT_COMPLETED`; start an MLB posting on `11-05` and advance 31 days via `GM.Setup.advanceDays` → emits `MLB_POSTING_UPDATE` and final `MLB_POSTING_SIGNED`/`MLB_POSTING_FAILED`; verify `updateMLBAlumniSeasons` runs on year transition.
- [ ] **Step 2: Run `node tests/stadium-posting-v2-test.js` and verify FAIL on Test 6**
- [ ] **Step 3: Wire `advanceStadiumProjects`, `advanceActivePostings`, and `updateMLBAlumniSeasons` in `src/gm-setup.js`**
- [ ] **Step 4: Run `node --check src/gm-setup.js; node tests/stadium-posting-v2-test.js; node tests/rivalry-allstar-test.js; node tests/press-conference-test.js` and verify PASS**
- [ ] **Step 5: Commit**
  `git add src/gm-setup.js tests/stadium-posting-v2-test.js && git commit -m "feat(sim): wire daily stadium projects, MLB posting v2, and alumni updates"`

---

### Task 4: Stadium Projects Panel & Park Factor Visualization UI

**Files:**
- Modify: `index.html` (CSS styles for `.park-factor-bars`, `.stadium-proj-grid`, `.stadium-proj-progress`, mobile `1fr` collapse)
- Modify: `src/gm-ui-facilities.js` (`renderFacilitiesTab` — Park Factor 3-axis bar in `#parkRemodelBox` + Stadium Large Projects panel)
- Modify: `src/gm-ui.js` (`data-start-stadium-project` click delegate)
- Modify: `tests/ui-modules-test.js`

**Interfaces:**
- Consumes: `GM.Extensions.STADIUM_PROJECTS`, `ensureStadiumProjects`, `startStadiumProject`
- Produces: `[data-start-stadium-project="<key>"]` buttons in Facilities tab, Park Factor 3-axis gauge bars, and active construction progress bar (`%`, remaining years/months, `endDate`).

- [ ] **Step 1: Add failing test assertion in `tests/ui-modules-test.js` verifying `gm-ui-facilities.js` renders stadium projects & park factor bars and `gm-ui.js` handles `data-start-stadium-project`**
- [ ] **Step 2: Run `node tests/ui-modules-test.js` and verify FAIL**
- [ ] **Step 3: Add CSS to `index.html`, render Park Factor 3-axis gauge & Stadium Projects panel in `src/gm-ui-facilities.js`, and wire `[data-start-stadium-project]` click handler in `src/gm-ui.js`**
- [ ] **Step 4: Run `node --check src/gm-ui-facilities.js; node --check src/gm-ui.js; node tests/ui-modules-test.js; node tests/game-fx-test.js` and verify PASS**
- [ ] **Step 5: Commit**
  `git add index.html src/gm-ui-facilities.js src/gm-ui.js tests/ui-modules-test.js && git commit -m "feat(ui): add Stadium Large Projects panel and Park Factor gauge bars"`

---

### Task 5: MLB Posting v2 UI, FX, Deep-Links, Build & Live Responsive Audit

**Files:**
- Modify: `index.html` (CSS for `.posting-bid-board`, `.posting-alumni-grid`, mobile `1fr` collapse)
- Modify: `src/gm-ui.js` (offseason posting 30-day bidding board, `data-start-mlb-posting` click handler, MLB Alumni archive cards, `ECHO_TARGET` deep-links using `sub: "posting"`, `Fx.reveal` for `STADIUM_PROJECT_COMPLETED` and `MLB_POSTING_SIGNED`)
- Modify: `tests/ui-modules-test.js`
- Rebuild: `dist/kbo-gm.html`, `tests/verify.html`

**Interfaces:**
- Consumes: `ctx.activePostings`, `ctx.postingHistory` (with `mlbSeasons`), `GM.Extensions.startMLBPosting`
- Produces: Live 30-day bidding war board, MLB Alumni cards, `ECHO_TARGET` routes, `Fx.reveal` triggers, synchronized `dist/kbo-gm.html` & `tests/verify.html`.

- [ ] **Step 1: Add failing test assertion in `tests/ui-modules-test.js` verifying `ECHO_TARGET` entries (`STADIUM_PROJECT_COMPLETED`, `MLB_POSTING_SIGNED`, `MLB_POSTING_FAILED`, `MLB_POSTING_UPDATE`) use `sub: "posting"` / `tab: "facilities"` and `data-start-mlb-posting` is wired**
- [ ] **Step 2: Run `node tests/ui-modules-test.js` and verify FAIL**
- [ ] **Step 3: Implement Posting v2 UI board, Alumni archive, `data-start-mlb-posting` handler, `ECHO_TARGET`, and `Fx.reveal` in `src/gm-ui.js` + CSS in `index.html`**
- [ ] **Step 4: Rebuild `node tools/build.mjs; node tools/sync-tests.mjs` and run full verification suite (all 8 test suites + `npm run build:check` + `npm run sync-tests:check`)**
- [ ] **Step 5: Run Playwright live responsive audit (`1440×900`, `768×1024`, `375×812`) on Facilities tab (Park Factor bars + Stadium Projects) and Offseason › Posting tab (30-day bidding board + Alumni archive), confirming 0px horizontal overflow and 0 console errors**
- [ ] **Step 6: Commit**
  `git add index.html src/gm-ui.js tests/ui-modules-test.js dist/kbo-gm.html tests/verify.html && git commit -m "feat(ui): add MLB Posting v2 bidding board, alumni archive, FX, and rebuild dist"`
