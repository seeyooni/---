# Live Rookie Draft War Room Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Unify the Rookie Draft's separated Prospect Board and Draft Ops subtabs into a single Live Draft War Room with 1-pick-at-a-time AI reveal, On-The-Clock direct picking, snipe alerts, and 4R+ delegate-or-continue choice.

**Architecture:** `src/gm-draft.js` adds a deterministic 1-pick stepper (`stepSingleDraftPick`) and read-only snapshot (`getLiveDraftStatus`) on top of the existing `draftState.pending` cursor without altering legacy APIs. `index.html` and `src/gm-ui-offseason.js` merge `draftFace_board` and `draftFace_ops` into `#draftFace_warroom` (2-column desktop / 1-column mobile), and `src/gm-ui.js` drives the 500ms live reveal loop with guaranteed timer cleanup and `Fx.reveal` callout.

**Tech Stack:** Vanilla ES6+ browser scripts (`window.KBO_GM`, 24 modules, zero runtime deps), Node.js `vm` + `assert` test suites, Playwright browser audit.

**Spec:** `docs/superpowers/specs/2026-12-02-draft-live-warroom-design.md`

## Global Constraints

- Zero external runtime dependencies; keep the exact 24 `<script src="src/gm-*.js">` module layout (do not add new JS files to `index.html`).
- Do NOT modify `src/gm-match-sim.js`.
- Zero `Math.random()` in new draft stepper code — use deterministic seeded PRNG (`year`, `round`, `overallPick`).
- 100% legacy save compatibility (old saves lacking `draftState`, `pending`, or `manualRoundsOverride` must work safely).
- Escape all dynamic UI strings via `esc()`.
- 0px horizontal overflow and 0 console errors across `1440×900`, `768×1024`, and `375×812`.
- Keep `npm run build:check` and `npm run sync-tests:check` passing; leave `.playwright-mcp/` and `야구 규칙 PDF/` untouched.

## Review Focus

1. **Timer leak / duplicate picks on tab switch or rapid double-click:** Switching away from the draft tab, switching `dispatch` ↔ `warroom`, loading a save, or double-clicking a pick button while the 500ms timer is running must never fire an orphan pick or draft two players for one slot — pinned in Task 3.
2. **Traded pick ownership (0 picks or 2 picks for the user in one round):** If the user traded away their 1R pick, the stepper must advance cleanly through 1R without stalling; if the user owns 2 picks in 1R, it must pause at `AWAITING_USER` twice — pinned in Task 1.
3. **4R delegation boundary vs. manual override:** Entering 4R must stop at `DELEGATE_READY` by default, allow delegating 4–11R cleanly, OR allow toggling `enableManualOverride: true` to keep picking 4R+ manually — pinned in Task 1.
4. **Legacy deep-links (`draftFace: "board"` / `"ops"`):** Existing notifications, search commands, or saved UI state referencing `"board"` or `"ops"` must resolve to `"warroom"` without blank panels — pinned in Task 2 & Task 3.
5. **Pre-draft window (before 9/23) and empty/exhausted pool:** Before 9/23, live controls must stay disabled/hidden while prospect browsing and My Board editing remain fully functional; if `draftPool` runs dry mid-draft, `stepSingleDraftPick` must record a safe PASS/empty pick without throwing — pinned in Task 1 & Task 2.

---

### Task 1: Deterministic 1-Pick Live Draft Engine (`src/gm-draft.js`)

**Files:**
- Modify: `src/gm-draft.js:486-672`, `src/gm-draft.js` exports at bottom
- Create: `tests/draft-live-warroom-test.js`

**Interfaces:**
- Consumes: `initDraftSession`, `getDraftOrder`, `getPickOwnerTeamId`, `isProspectDraftEligible`, `analyzeTeamNeeds`, `evaluateProspectForTeam`, `getRecommendedPicks`, `executeSinglePick`, `DELEGATE_FROM_ROUND`, `TOTAL_ROUNDS` (all internal to `src/gm-draft.js`).
- Produces on `KBO_GM.Draft`:
  - `stepSingleDraftPick(context, userChoice = null, options = {})` → `{ ok: true, status: "PICKED" | "AWAITING_USER" | "DELEGATE_READY" | "COMPLETED", pick: Object | null, snipedFromUserBoard: boolean, nextTurn: Object | null, roundCompleted: boolean, isCompleted: boolean }`
  - `getLiveDraftStatus(context)` → `{ isCompleted: boolean, currentRound: number, delegateFromRound: number, manualRoundsOverride: boolean, isDelegateBoundary: boolean, slots: Array, currentTurn: Object | null, isUserOnTheClock: boolean, allPicks: Array, totalPicksMade: number }`

- [ ] **Step 1: Write the failing test suite `tests/draft-live-warroom-test.js`**

Create `tests/draft-live-warroom-test.js` loading the existing VM harness (same pattern as `tests/rivalry-allstar-test.js`) with 8 tests:
1. `stepSingleDraftPick` advances 1 AI pick at a time and stops with `status === "AWAITING_USER"` on user's slot without mutating pool.
2. Passing `playerId` executes `USER_MANUAL`, passing `"AUTO"` executes `USER_AUTO`, passing `"PASS"` records `passed: true`, and subsequent calls finish remaining AI picks in the round and mark `roundCompleted: true`.
3. When an AI team selects a player in `context.myDraftBoard`, `stepSingleDraftPick` returns `snipedFromUserBoard === true`.
4. After Round 3 completes, calling `stepSingleDraftPick` at Round 4 returns `status === "DELEGATE_READY"`; calling again with `{ enableManualOverride: true }` sets `context.draftState.manualRoundsOverride = true` and proceeds to Round 4 picks.
5. Traded picks: when user owns 0 picks in 1R, 10 calls complete 1R with 0 `AWAITING_USER`; when user owns 2 picks in 1R, `stepSingleDraftPick` pauses twice at `AWAITING_USER`.
6. Determinism: two fresh contexts with identical year/state produce identical 1R AI picks with zero `Math.random()` dependency (assert by temporarily stubbing `Math.random = () => { throw new Error("forbidden"); }`).
7. Exhausted `draftPool`: calling `stepSingleDraftPick` when `context.draftPool` is empty completes the slot safely without throwing.
8. `getLiveDraftStatus(context)` returns 10 slots with accurate `"DONE" | "CURRENT" | "UPCOMING"`, `isUserOnTheClock`, and works on a legacy save where `draftState` is `null` or missing `pending` / `manualRoundsOverride`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/draft-live-warroom-test.js`
Expected: FAIL (`stepSingleDraftPick is not a function` / `getLiveDraftStatus is not a function`).

- [ ] **Step 3: Implement `createDraftPickRng`, `stepSingleDraftPick`, and `getLiveDraftStatus` in `src/gm-draft.js`**

- Add `createDraftPickRng(year, round, overallPick)` using 32-bit FNV-1a hash + Mulberry32 returning a deterministic `() => number` in `[0, 1)`.
- Implement `stepSingleDraftPick(context, userChoice = null, options = {})` following Spec Section 2.2:
  - Initialize `draftState` via `initDraftSession` if missing; return `COMPLETED` if already done.
  - Check `round >= DELEGATE_FROM_ROUND && !draftState.manualRoundsOverride`: if `options.enableManualOverride` is true, set `draftState.manualRoundsOverride = true`; else if `options.forceManual !== true && userChoice == null`, return `DELEGATE_READY`.
  - Compute `slotOriginalTeamId`, `teamId = getPickOwnerTeamId(context, round, slotOriginalTeamId)`, `pickInRound = index + 1`, `overallPick = (round - 1) * draftOrder.length + pickInRound`.
  - If `teamId === context.userTeamId && userChoice == null`, persist `draftState.pending = { round, index, picks }` and return `AWAITING_USER`.
  - Otherwise execute 1 pick (AI via `createDraftPickRng` unless `options.rng` given; user via `"PASS"` / `playerId` / `"AUTO"`), detect `snipedFromUserBoard` when `!isUser && Array.isArray(context.myDraftBoard) && chosenProspect && context.myDraftBoard.includes(chosenProspect.id)`, advance `pending` or close the round (`completedRounds.push(round)`, set `isCompleted` & `_lastDraftCompletedYear` on `TOTAL_ROUNDS`), and return the structured result with `nextTurn`.
- Implement `getLiveDraftStatus(context)` following Spec Section 2.3 (read-only: never mutates `context.draftState` if missing, computes preview order safely via `getDraftOrder`).
- Export `stepSingleDraftPick` and `getLiveDraftStatus` on `GM.Draft`.

- [ ] **Step 4: Run test and syntax check to verify PASS**

Run: `node --check src/gm-draft.js; node tests/draft-live-warroom-test.js`
Expected: `Summary: 8/8 passed`.

- [ ] **Step 5: Commit**

```bash
git add src/gm-draft.js tests/draft-live-warroom-test.js
git commit -m "feat(draft): add deterministic stepSingleDraftPick and getLiveDraftStatus engine APIs"
```

---

### Task 2: Unified War Room Markup, CSS & Renderer (`index.html`, `src/gm-ui-offseason.js`)

**Files:**
- Modify: `index.html` (CSS styles + `#offPanel_draft` lines 4988–5046)
- Modify: `src/gm-ui-offseason.js:180-590` (`renderDraftPoolTableHtml`, `renderMyDraftBoardHtml`, `renderDraftSubPanel` + new helpers `renderDraftLiveStageHtml`, `renderDraftLiveFeedHtml`)
- Modify: `tests/ui-modules-test.js` (add Test 13 asserting War Room markup, CSS classes, and `UIOffseason` renderers)

**Interfaces:**
- Consumes: `GM.Draft.getLiveDraftStatus(ctx)`, `GM.Draft.getDraftBoard(ctx)`, `GM.Draft.getRecommendedPicks(ctx, ...)`, `STATE.draftWarroomView`, `STATE.draftPosFilter`, `STATE._draftLiveRunning`, `STATE._draftSnipedIds` (via `B().STATE`).
- Produces:
  - Unified `#draftFace_warroom` DOM in `index.html` with subtab buttons `data-draft-face="dispatch"` and `data-draft-face="warroom"`.
  - Interactive action hooks in rendered HTML: `#btnDraftLiveStart`, `#btnDraftLivePause`, `#btnDraftSkipToTurn`, `#btnDraftDelegateRest`, `#btnDraftContinueManual`, `#btnDraftAutoRound`, `#btnDraftPassRound`, `#btnDraftRunAll`, `[data-draft-view="pool|board|rec"]`, `[data-draft-pos="ALL|P|C|IF|OF"]`, `[data-draft-pick="<id>"]`.

- [ ] **Step 1: Add failing Test 13 in `tests/ui-modules-test.js`**

Add Test 13 asserting:
- `index.html` has `id="draftFace_warroom"` and `data-draft-face="warroom"`, does NOT have separate `id="draftFace_board"` or `id="draftFace_ops"`, and defines `.draft-warroom-grid` and `.draft-round-track` CSS.
- `src/gm-ui-offseason.js` calls `getLiveDraftStatus` and renders `draft-round-track`, `ON THE CLOCK`, `btnDraftLiveStart`, `btnDraftSkipToTurn`, `btnDraftDelegateRest`, `btnDraftContinueManual`, and `draftLiveFeed`.

- [ ] **Step 2: Run `tests/ui-modules-test.js` to verify Test 13 fails**

Run: `node tests/ui-modules-test.js`
Expected: FAIL on Test 13.

- [ ] **Step 3: Update `index.html` CSS and `#offPanel_draft` markup**

- Add compact, responsive CSS rules in `index.html`:
  - `.draft-round-track` (flex-wrap chip strip, gap 6px) and `.draft-slot-chip` (`.is-done`, `.is-current`, `.is-user` states).
  - `.draft-live-bar` (On-The-Clock pulse highlight `.is-on-clock`, action buttons flex-wrap).
  - `.draft-warroom-grid` (`display:grid; grid-template-columns: minmax(0, 1fr) 360px; gap:14px; align-items:start;` and `@media (max-width: 960px) { grid-template-columns: 1fr; }`).
  - `.draft-live-feed` (`max-height:360px; overflow-y:auto;`) and `.draft-feed-row` (`.is-user-pick`, `.is-sniped` highlight).
- Consolidate `#offPanel_draft` (lines 4988–5046) to 2 subtabs (`파견·조사` / `드래프트 워룸`):
  - Keep `#draftFace_dispatch` untouched.
  - Replace `#draftFace_board` and `#draftFace_ops` with `#draftFace_warroom` containing:
    - `#draftStatusBanner`
    - `#draftLiveStage` (round track + live controls + 4R delegate boundary box)
    - `.draft-warroom-grid`:
      - Left column: `#draftWarroomToolbar` (view switcher + position filter), `#draftWarroomMain` (hosts `#myDraftBoardBox`, `#draftRecGrid`, and the `#draftPoolTableBody` table toggled by `STATE.draftWarroomView`), plus collapsible `<details>` wrappers for `#draftPolicyBox`, `#boardAmateurBox`, `#boardNpbBox`.
      - Right column: `#draftLiveFeedBox` (real-time league pick feed `#draftLiveFeed`) and `#draftMyPicksLog` (our team's picks + auto-trim button).

- [ ] **Step 4: Update `src/gm-ui-offseason.js` to render the unified War Room**

- Update `renderDraftSubPanel()`:
  - Read `live = GM.Draft.getLiveDraftStatus(ctx)` and `canPickNow = GM.Setup.canPickRookieDraftNow(ctx.currentDate, ctx).allowed`.
  - Render `#draftLiveStage`:
    - 10-slot `.draft-round-track` with `esc()`-escaped team mascots and picked player names.
    - Context-aware `.draft-live-bar`:
      - Pre-draft (`!canPickNow`): concise pre-draft note ("9월 23일 개막 시 실시간 지명실이 열립니다 — 아래에서 내 드래프트 보드를 미리 구성하세요").
      - Completed (`live.isCompleted`): completion summary banner.
      - Delegate boundary (`live.isDelegateBoundary`): 4R delegate card with `#btnDraftDelegateRest` ("4~11R 스카우트팀 위임 완료") and `#btnDraftContinueManual` ("4R도 계속 직접 지명").
      - User On The Clock (`live.isUserOnTheClock`): `.is-on-clock` banner `"ON THE CLOCK — ${r}R #${overallPick} 우리 구단 지명 차례!"` + `#btnDraftAutoRound` + `#btnDraftPassRound` + `#btnDraftRunAll`.
      - AI turn / waiting: `#btnDraftLiveStart` (or `#btnDraftLivePause` while `STATE._draftLiveRunning`), `#btnDraftSkipToTurn`, `#btnDraftRunAll`.
  - Render `#draftWarroomToolbar` (view chips `전체 유망주 풀` / `내 보드 (${board.length})` / `스카우트 추천 TOP 6` + position filter `전체`/`투수`/`포수`/`내야`/`외야`).
  - Toggle visibility of pool table / `#myDraftBoardBox` / `#draftRecGrid` according to `STATE.draftWarroomView`, applying `STATE.draftPosFilter` in `renderDraftPoolTableHtml`, and enabling `[data-draft-pick]` buttons whenever `canPickNow && live.isUserOnTheClock` (showing `"내 차례 대기"` disabled when open but not user's turn, and hiding during pre-draft).
  - Render `#draftLiveFeed` (newest picks first from `live.allPicks`, highlighting user picks and flagging sniped picks via `STATE._draftSnipedIds`).
  - Keep `#draftPolicyBox`, `#boardAmateurBox`, `#boardNpbBox`, and `#draftMyPicksLog` working identically.

- [ ] **Step 5: Run syntax check and `tests/ui-modules-test.js`**

Run: `node --check src/gm-ui-offseason.js; node tests/ui-modules-test.js`
Expected: `Summary: 13/13 passed`.

- [ ] **Step 6: Commit**

```bash
git add index.html src/gm-ui-offseason.js tests/ui-modules-test.js
git commit -m "feat(ui): unify prospect board and draft ops into Draft War Room layout and renderer"
```

---

### Task 3: Live Draft Loop, Event Wiring & Deep-Link Compatibility (`src/gm-ui.js`)

**Files:**
- Modify: `src/gm-ui.js` (`STATE`, `DRAFT_FACES`, `applyDraftFace`, `navigateTo`, `COMMAND_ITEMS`, `ECHO_TARGET`, `bindEvents` draft handlers, `GM.UIBridge` if needed)
- Modify: `tests/ui-modules-test.js` (extend Test 13 to assert `startDraftLiveLoop`, `stopDraftLiveLoop`, legacy `board`/`ops` → `warroom` normalization in `src/gm-ui.js`)

**Interfaces:**
- Consumes: `GM.Draft.stepSingleDraftPick`, `GM.Draft.getLiveDraftStatus`, `GM.Draft.runDraftRound`, `GM.Draft.buildDraftSummaryReport`, `Fx.reveal`, `showToast`, `renderDraftSubPanel`, `renderAll`.
- Produces: Live 500ms timer orchestration (`startDraftLiveLoop` / `stopDraftLiveLoop` / `skipDraftToUserTurn` / `executeUserWarroomPick`), complete button bindings for `#draftFace_warroom`, and zero-breakage legacy deep-link mapping.

- [ ] **Step 1: Add failing assertions to Test 13 in `tests/ui-modules-test.js`**

Extend Test 13 to assert `src/gm-ui.js` contains:
- `function startDraftLiveLoop`
- `function stopDraftLiveLoop`
- `function skipDraftToUserTurn`
- `function executeUserWarroomPick`
- `DRAFT_FACES` using `"warroom"` and legacy normalization mapping `"board"` / `"ops"` → `"warroom"`.

- [ ] **Step 2: Run `tests/ui-modules-test.js` to verify it fails**

Run: `node tests/ui-modules-test.js`
Expected: FAIL on the new `gm-ui.js` assertions.

- [ ] **Step 3: Implement live loop, event wiring, and deep-link updates in `src/gm-ui.js`**

- In `STATE`: add `draftWarroomView: "pool"`, `draftPosFilter: "ALL"`, `_draftLiveRunning: false`, `_draftLiveTimer: null`, `_draftSnipedIds: []`.
- Update `DRAFT_FACES = ["dispatch", "warroom"]`, and in `applyDraftFace()`:
  - Normalize `if (STATE.draftFace === "board" || STATE.draftFace === "ops") STATE.draftFace = "warroom";`
  - If leaving `"warroom"`, call `stopDraftLiveLoop()`.
- Update `AREA_DEFS` / `COMMAND_ITEMS` / `ECHO_TARGET` / `DRAFT_WEEK` references from `"board"` or `"ops"` to `"warroom"`.
- Call `stopDraftLiveLoop()` inside `navigateTo` (when leaving draft), `enterDashboardWithContext`, and before any bulk/skip/pass/delegate action.
- Implement:
  - `stopDraftLiveLoop()`: clears `STATE._draftLiveTimer`, sets `_draftLiveTimer = null`, `_draftLiveRunning = false`.
  - `startDraftLiveLoop()`: validates `canPickRookieDraftNow`, sets `_draftLiveRunning = true`, ticks every `480ms` calling `GM.Draft.stepSingleDraftPick(ctx, null)`. On `snipedFromUserBoard`, records `res.pick.playerId` into `STATE._draftSnipedIds` and calls `showToast("⚡ 내 보드 유망주 ...", "warn")`. Stops loop on `AWAITING_USER` / `DELEGATE_READY` / `COMPLETED`, calls `finalizeDraftReportIfCompleted(ctx)` on completion, and calls `renderDraftSubPanel()` each tick (or `renderAll()` on stop/complete).
  - `skipDraftToUserTurn()`: stops loop, runs up to 120 synchronous `stepSingleDraftPick(ctx, null)` calls until `AWAITING_USER` / `DELEGATE_READY` / `COMPLETED`, collects any snipes for toast summary, and calls `renderAll()`.
  - `executeUserWarroomPick(choice)`: guards `canPickRookieDraftNow`, `isUserOnTheClock`, and eligibility (`isProspectDraftEligible` for manual `playerId`), stops loop, calls `GM.Draft.stepSingleDraftPick(ctx, choice)`, triggers `Fx.reveal({ kind: "DRAFT", ... })` for manual/auto picks (skipping reveal on `"PASS"`), and if `!res.isCompleted` and next turn is not immediately `AWAITING_USER` or `DELEGATE_READY`, resumes `startDraftLiveLoop()` so AI picks flow naturally into the next round.
- Wire delegated click handlers in `bindEvents` (using document/panel delegation so dynamically re-rendered War Room buttons always respond):
  - `#btnDraftLiveStart` → `startDraftLiveLoop()`
  - `#btnDraftLivePause` → `stopDraftLiveLoop(); renderDraftSubPanel();`
  - `#btnDraftSkipToTurn` → `skipDraftToUserTurn()`
  - `#btnDraftDelegateRest` → stop loop, run remaining rounds via `runDraftRound(ctx, r, null)` with policy, finalize report, `renderAll()`
  - `#btnDraftContinueManual` → `GM.Draft.stepSingleDraftPick(ctx, null, { enableManualOverride: true })` + `startDraftLiveLoop()` (or `renderAll()` if immediately user turn)
  - `#btnDraftAutoRound` → `executeUserWarroomPick("AUTO")`
  - `#btnDraftPassRound` → confirm then `executeUserWarroomPick("PASS")`
  - `#btnDraftRunAll` → stop loop, complete remaining rounds, finalize report, `renderAll()`
  - `[data-draft-pick]` → `executeUserWarroomPick(pid)`
  - `[data-draft-view]` → set `STATE.draftWarroomView`, `renderDraftSubPanel()`
  - `[data-draft-pos]` → set `STATE.draftPosFilter`, `renderDraftSubPanel()`
- Update `#draftFace_board` sort listener reference (`const boardSortBox = $("draftFace_warroom");`).

- [ ] **Step 4: Run syntax check and test suites**

Run: `node --check src/gm-ui.js; node tests/ui-modules-test.js; node tests/draft-live-warroom-test.js`
Expected: All tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/gm-ui.js tests/ui-modules-test.js
git commit -m "feat(ui): wire live rookie draft reveal loop, war room controls, and deep-link compatibility"
```

---

### Task 4: Build, Full Regression Suite & Playwright 3-Viewport Live Audit

**Files:**
- Modify: `dist/kbo-gm.html` (generated by `tools/build.mjs`)
- Modify: `tests/verify.html` (generated by `tools/sync-tests.mjs`)

**Interfaces:**
- Consumes: All changes from Tasks 1–3.
- Produces: Verified single-file bundle, synchronized browser test harness, 12/12 Node test suite pass, and Playwright 3-viewport live E2E verification.

- [ ] **Step 1: Rebuild single-file bundle & test harness and run parity checks**

Run: `node tools/build.mjs; node tools/sync-tests.mjs; npm run build:check; npm run sync-tests:check`
Expected: Both `build:check` and `sync-tests:check` pass (24 modules).

- [ ] **Step 2: Run all 12 Node test suites**

Run all 12 suites (`tests/draft-live-warroom-test.js` + existing 11 suites).
Expected: `TOTAL FAILED SUITES: 0`.

- [ ] **Step 3: Playwright 3-viewport live audit (`1440×900`, `768×1024`, `375×812`)**

Start local static server on `127.0.0.1:4173`, navigate to `index.html`, enter dashboard, open Scouting → Draft War Room:
1. Verify pre-draft War Room renders cleanly with 0 console errors.
2. Advance/set date to `9월 23일` (`ctx.currentDate = ctx.currentYear + "-09-23"`), re-render, click `#btnDraftSkipToTurn` → verify `ON THE CLOCK` banner appears → click first enabled `[data-draft-pick]` button → verify user pick appears in `#draftLiveFeed` and `#draftMyPicksLog`.
3. Resize to `1440×900`, `768×1024`, and `375×812` and verify `scrollWidth - clientWidth === 0` and console error count `=== 0`.
4. Stop local static server.

- [ ] **Step 4: Commit rebuilt artifacts**

```bash
git add dist/kbo-gm.html tests/verify.html
git commit -m "build(draft): rebuild dist/kbo-gm.html and tests/verify.html with Live Draft War Room"
```
