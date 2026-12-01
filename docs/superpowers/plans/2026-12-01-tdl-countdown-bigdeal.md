# Trade Deadline (TDL) Countdown & AI Big Deal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a 14-day KBO Trade Deadline countdown (`07-17..07-31`), deterministic AI Big Deal rush engine (`1–2` blockbusters/season + `1` last-minute urgent user offer), live breaking-news ticker/FX, and an automatic `07-31` TDL Summary Modal.

**Architecture:** Extend `src/gm-ai-gm.js` (`KBO_GM.AIGM`) directly (preserving the 22-module layout) to reuse `executeTeamTrade`, `maybeGenerateUserOffer`, `AI_TRADE_CAP`, no-trade clause, and foreign-for-foreign rules. Wire daily execution into `src/gm-setup.js` (`advanceDays`), and render the global countdown bar, trade-room ticker, `Fx.reveal` blockbuster card, `ECHO_TARGET` routes, and `07-31` summary modal in `src/gm-ui.js` + `index.html`.

**Tech Stack:** Vanilla ES2020+ IIFE modules (`window.KBO_GM`), Node.js ESM VM unit/integration tests, Playwright 3-viewport responsive audit, `tools/build.mjs` & `tools/sync-tests.mjs` (22 modules).

**Spec:** `docs/superpowers/specs/2026-12-01-tdl-countdown-bigdeal-design.md`

## Global Constraints

- Zero external runtime dependencies; keep classic `<script src="src/gm-*.js">` 22-module layout (`npm run build:check` and `npm run sync-tests:check` must pass at 22 modules).
- Do NOT modify `src/gm-match-sim.js`.
- Zero `Math.random()` in new TDL functions — use deterministic `seededRollTDL` (`KBO_GM.Events.seededRoll` or identical FNV-1a fallback).
- Legacy saves without `context.tdlState` / `context.tdlHistory` must initialize cleanly with zero data loss; existing `executeTeamTrade` & `runWeeklyLeagueActivity` contracts stay intact.
- All dynamic UI strings escaped via `esc()`; isolated `gm-ui.js` tests (`tests/game-fx-test.js`) stay green; 0px horizontal overflow at `1440×900`, `768×1024`, `375×812`.

## Review Focus

1. **Window boundaries & year rollover:** `getTDLStatus` must be `active: false` on `07-16` and `08-01`, `D-14 (WARM)` on `07-17`, `D-7 (HOT)` on `07-24`, `D-0 (FINAL)` on `07-31`; `ensureTDLState` must reset cleanly when `context.currentYear` advances — pinned in Task 1 Test 1.
2. **Trade rule enforcement on AI Big Deals:** `attemptTDLBigDeal` must never move a player with a no-trade clause, must never mix foreign/domestic, must respect `AI_TRADE_CAP` (12), must enforce `OVR >= 82`, and must cap at 2 big deals per season — pinned in Task 1 Test 2.
3. **Per-day & once-per-year idempotency:** Calling `processDailyTDLRush` twice on the same date must be a no-op; calling on `07-31` must emit `TDL_SUMMARY` exactly once and not duplicate `context.tdlHistory` — pinned in Task 1 Test 3.
4. **Urgent offer guard:** `processDailyTDLRush` must not create a second `AI_TRADE_OFFER` when the user already has an unresolved `AI_TRADE_OFFER`, and must send at most 1 urgent offer per season — pinned in Task 1 Test 3.
5. **Modal non-collision & XSS escaping:** `07-31` TDL Summary Modal must only auto-open if `#gmModalBackdrop` is currently hidden, and all dynamic team/player/headline strings in `#tdlGlobalBar`, `.tdl-ticker`, and the modal must be escaped via `esc()` — pinned in Task 3/4 tests & Playwright audit.

---

### Task 1: TDL Core Engine in `src/gm-ai-gm.js`

**Files:**
- Modify: `src/gm-ai-gm.js` (add TDL helpers & export on `KBO_GM.AIGM`)
- Create: `tests/tdl-countdown-bigdeal-test.js`

**Interfaces:**
- Consumes: `ensureSeasonObjectives`, `teamNeeds`, `sellList`, `playerVal`, `executeTeamTrade`, `maybeGenerateUserOffer`, `tradesThisYearByTeam`, `AI_TRADE_CAP`, `KBO_GM.Events.seededRoll`
- Produces on `KBO_GM.AIGM`:
  - `ensureTDLState(context) -> { year, bigDeals, urgentOfferSent, summaryReport, _lastProcessedDate }`
  - `getTDLStatus(context) -> { active, year, date, deadlineDate, daysLeft, phase, bigDealCount, label }`
  - `attemptTDLBigDeal(context) -> { ok, reason?, deal?, summary?, record? }`
  - `buildTDLSummary(context) -> { year, date, totalJulyTrades, bigDeals, userMoves, topBuyer, topSeller, headline }`
  - `processDailyTDLRush(context) -> Array<{ type: "TDL_BIG_DEAL"|"TDL_URGENT_OFFER"|"TDL_SUMMARY", date, ... }>`

- [ ] **Step 1: Write failing tests (Tests 1–3) in `tests/tdl-countdown-bigdeal-test.js`**
  - Test 1: `getTDLStatus` boundaries (`07-16`, `07-17`, `07-24`, `07-31`, `08-01`) + `ensureTDLState` legacy init & year rollover reset.
  - Test 2: `attemptTDLBigDeal` executes a valid OVR 82+ AI↔AI blockbuster via `executeTeamTrade`, sets `record.isBigDeal = true`, blocks no-trade-clause players, caps at 2 per season, and is deterministic.
  - Test 3: `processDailyTDLRush` per-day idempotency, urgent user offer 1-per-season & existing-offer guard, and `07-31` `TDL_SUMMARY` once-per-year idempotency + `tdlHistory` archive.
- [ ] **Step 2: Run `node tests/tdl-countdown-bigdeal-test.js` and verify FAIL**
- [ ] **Step 3: Implement `seededRollTDL`, `ensureTDLState`, `getTDLStatus`, `attemptTDLBigDeal`, `buildTDLSummary`, `processDailyTDLRush` and export them in `src/gm-ai-gm.js`**
- [ ] **Step 4: Run `node --check src/gm-ai-gm.js; node tests/tdl-countdown-bigdeal-test.js` and verify PASS (3/3)**
- [ ] **Step 5: Commit**
  `git add src/gm-ai-gm.js tests/tdl-countdown-bigdeal-test.js && git commit -m "feat(tdl): add TDL countdown, deterministic AI Big Deal, and summary engine"`

---

### Task 2: Daily Integration Hook in `src/gm-setup.js`

**Files:**
- Modify: `src/gm-setup.js` (inside `advanceDays` daily loop, July 17–31)
- Modify: `tests/tdl-countdown-bigdeal-test.js`

**Interfaces:**
- Consumes: `gm.AIGM.processDailyTDLRush(context)`
- Produces: `dailyEvents` entries of type `TDL_BIG_DEAL`, `TDL_URGENT_OFFER`, `TDL_SUMMARY`.

- [ ] **Step 1: Add failing integration test (Test 4) in `tests/tdl-countdown-bigdeal-test.js`**
  - Start game at `2025-07-17` and run `GM.Setup.advanceDays(ctx, 16)` (through `2025-08-02`) → verify `TDL_SUMMARY` emitted exactly once on `2025-07-31`, `ctx.tdlState.summaryReport` populated, `ctx.tdlHistory` contains 2025 summary, and `getTDLStatus(ctx).active === false` on `08-02`.
- [ ] **Step 2: Run `node tests/tdl-countdown-bigdeal-test.js` and verify FAIL on Test 4**
- [ ] **Step 3: Wire `gm.AIGM.processDailyTDLRush(context)` inside `advanceDays` in `src/gm-setup.js` (when `month === 7 && dayOfMonth >= 17 && dayOfMonth <= 31`)**
- [ ] **Step 4: Run `node --check src/gm-setup.js; node tests/tdl-countdown-bigdeal-test.js; node tests/rivalry-allstar-test.js; node tests/stadium-posting-v2-test.js` and verify PASS**
- [ ] **Step 5: Commit**
  `git add src/gm-setup.js tests/tdl-countdown-bigdeal-test.js && git commit -m "feat(sim): wire daily TDL rush and 7/31 summary into advanceDays"`

---

### Task 3: Global Countdown Bar, Trade Room Ticker, FX & Summary Modal (`src/gm-ui.js`, `index.html`)

**Files:**
- Modify: `index.html` (`#tdlGlobalBar` slot + responsive CSS for `.tdl-global-bar`, `.tdl-ticker`, `.tdl-summary-grid`, mobile collapse)
- Modify: `src/gm-ui.js` (`renderTDLGlobalBar`, `.tdl-ticker` in trade tab, `openTDLSummaryModal`, `ECHO_TARGET` routes, `Fx.reveal` on `TDL_BIG_DEAL`, auto-open modal on `TDL_SUMMARY`)
- Modify: `tests/ui-modules-test.js`

**Interfaces:**
- Consumes: `GM.AIGM.getTDLStatus`, `GM.AIGM.ensureTDLState`, `dailyEvents` (`TDL_BIG_DEAL`, `TDL_URGENT_OFFER`, `TDL_SUMMARY`)
- Produces: `#tdlGlobalBar`, `.tdl-ticker`, `openTDLSummaryModal`, `ECHO_TARGET` routes (`{ tab: "trade" }`), `Fx.reveal` blockbuster card.

- [ ] **Step 1: Add failing test (Test 9) in `tests/ui-modules-test.js`**
  - Verify `index.html` has `#tdlGlobalBar`, `src/gm-ui.js` defines `renderTDLGlobalBar`, `openTDLSummaryModal`, `.tdl-ticker`, `TDL_BIG_DEAL: { tab: "trade" }`, `TDL_URGENT_OFFER: { tab: "trade" }`, `TDL_SUMMARY: { tab: "trade" }`.
- [ ] **Step 2: Run `node tests/ui-modules-test.js` and verify FAIL on Test 9**
- [ ] **Step 3: Implement `#tdlGlobalBar` + CSS in `index.html`, and `renderTDLGlobalBar`, `.tdl-ticker`, `openTDLSummaryModal`, `ECHO_TARGET`, and `Fx.reveal` in `src/gm-ui.js`**
- [ ] **Step 4: Run `node --check src/gm-ui.js; node tests/ui-modules-test.js; node tests/game-fx-test.js` and verify PASS**
- [ ] **Step 5: Commit**
  `git add index.html src/gm-ui.js tests/ui-modules-test.js && git commit -m "feat(ui): add TDL countdown bar, breaking-news ticker, blockbuster FX, and summary modal"`

---

### Task 4: Build Sync, Full Test Suite & Live 3-Viewport Playwright Audit

**Files:**
- Rebuild: `dist/kbo-gm.html`, `tests/verify.html`

- [ ] **Step 1: Run `node tools/build.mjs; node tools/sync-tests.mjs; npm run build:check; npm run sync-tests:check`** (confirm 22 modules)
- [ ] **Step 2: Run all 9 test suites** (`tdl-countdown-bigdeal-test.js`, `stadium-posting-v2-test.js`, `ui-modules-test.js`, `game-fx-test.js`, `rivalry-allstar-test.js`, `press-conference-test.js`, `marketing-uniform-test.js`, `dev-staff-v2-test.js`, `negotiation-v2-test.js`)
- [ ] **Step 3: Run Playwright live responsive audit (`1440×900`, `768×1024`, `375×812`)** verifying `#tdlGlobalBar`, Trade tab `.tdl-ticker`, and TDL Summary Modal render cleanly with 0px horizontal overflow and 0 console errors.
- [ ] **Step 4: Commit rebuilt `dist/kbo-gm.html` & `tests/verify.html`**
  `git add dist/kbo-gm.html tests/verify.html && git commit -m "build(tdl): rebuild dist/kbo-gm.html and tests/verify.html"`
