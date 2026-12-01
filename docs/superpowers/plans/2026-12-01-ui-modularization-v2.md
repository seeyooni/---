# `src/gm-ui.js` UI Modularization v2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Extract ~2,928 lines of market/offseason rendering logic out of `src/gm-ui.js` into two classic-script submodules (`src/gm-ui-market.js` and `src/gm-ui-offseason.js`) using the existing `KBO_GM.UIBridge` pattern, with zero behavior changes.

**Architecture:** Follow the established `KBO_GM.UIRecords` / `UICareer` / `UIFacilities` pattern: each new submodule is an IIFE reading shared helpers from `window.KBO_GM.UIBridge` at call time and exporting its render/helper functions on `KBO_GM.UIMarket` / `KBO_GM.UIOffseason`. `src/gm-ui.js` adds 12 existing helpers to `KBO_GM.UIBridge` and keeps 1-line delegator wrappers at each extracted function's original name so `bindEvents` and all internal callers remain untouched.

**Tech Stack:** Vanilla ES2020 JavaScript (classic `<script>` IIFE modules, zero runtime dependencies), Node.js `node:assert` + `node:vm` tests, Playwright browser verification.

**Spec:** `docs/superpowers/specs/2026-12-01-ui-modularization-v2-design.md`

## Global Constraints

- Zero external runtime dependencies; classic `<script src="src/gm-*.js">` layout only.
- Do NOT modify `src/gm-match-sim.js` or any gameplay/simulation engine file (`src/gm-offseason.js`, `src/gm-setup.js`, `src/gm-weekly-sim.js`, etc.).
- Zero behavior, DOM structure, CSS, or event-handler changes (pure refactoring).
- Preserve 100% legacy save compatibility and `esc()` escaping on all dynamic UI strings.
- Maintain 0px horizontal overflow and 0 console errors across `1440×900`, `768×1024`, and `375×812`.
- On Windows PowerShell 5.1, separate commands with `;` (never `&&`).

## Review Focus

- **VM/headless load without DOM:** Both `src/gm-ui-market.js` and `src/gm-ui-offseason.js` must load cleanly in a `node:vm` sandbox without `document` or `GM.UIBridge` pre-populated (no top-level DOM queries or eager `B().STATE` reads at module load time) — pinned by Tests 2, 11, 12.
- **Cross-module call (`renderCampSubPanel` → `renderOverseasBox`):** `UIOffseason.renderCampSubPanel` calls `renderOverseasBox(el, mode)` which moves to `UIMarket`; it must delegate via `GM.UIMarket && GM.UIMarket.renderOverseasBox` without throwing if called during camp rendering — pinned by Test 12 and Playwright Camp tab check in Task 3.
- **Zero broken callers inside `src/gm-ui.js` (`bindEvents`):** Every extracted helper (`faWindowOpenNow`, `readIncentiveClauses`, `mountIncentiveClauseBuilder`, `renderFAProposalEval`, `foreignReportSummary`, `addDaysISO`, `applyNpbScoutProgress`, `resolveForeignScoutRequests`, etc.) must keep a 1-line delegator in `src/gm-ui.js` — pinned by static call-site audit and Playwright multi-tab navigation in Task 3.
- **Complete `UIBridge` surface:** All 12 newly bridged helpers (`fmtRange`, `toEokNum`, `fromEokInput`, `applyFaFace`, `applyForeignFace`, `applyDraftFace`, `applySalaryFace`, `renderOfferListHtml`, `renderReleasedMarketHtml`, `renderTradeHistoryLogHtml`, `buildAmateurRankingHtml`, `buildNpbPoolHtml`) must be present on `GM.UIBridge` before any render runs — pinned by Test 12.
- **Single-file bundle & test harness parity:** `index.html`, `tools/build.mjs`, `tools/sync-tests.mjs`, `dist/kbo-gm.html`, and `tests/verify.html` must all agree on 24 modules — pinned by `npm run build:check`, `npm run sync-tests:check`, and Tests 1 & 3 in Task 3.

---

### Task 1: Extract `src/gm-ui-market.js` (`KBO_GM.UIMarket`)

**Files:**
- Create: `src/gm-ui-market.js`
- Modify: `src/gm-ui.js` (extract 13 market functions, replace with 1-line delegators, add 8 market helpers to `GM.UIBridge`)
- Test: `tests/ui-modules-test.js` (update Tests 8–10, add Test 11)

**Interfaces:**
- Consumes from `GM.UIBridge`: existing `STATE`, `$`, `esc`, `fmtMoney`, `fmtHand`, `fmtMascot`, `clamp`, `statusLabel`, `pushNotif`, `showToast`, `showMoment`, `renderAll`, `openPlayerModal` + newly bridged `fmtRange`, `toEokNum`, `fromEokInput`, `applyFaFace`, `applyForeignFace`, `renderOfferListHtml`, `renderReleasedMarketHtml`, `renderTradeHistoryLogHtml`.
- Produces `window.KBO_GM.UIMarket` exporting 13 functions:
  `renderPostingSubPanel`, `faWindowOpenNow`, `readIncentiveClauses`, `mountIncentiveClauseBuilder`, `renderFAProposalEval`, `renderFASubPanel`, `foreignReportSummary`, `addDaysISO`, `applyNpbScoutProgress`, `resolveForeignScoutRequests`, `renderForeignSubPanel`, `renderTradeSubPanel`, `renderOverseasBox`.

- [ ] **Step 1: Write the failing test (Test 11) and update Tests 8–10 in `tests/ui-modules-test.js`**

Add Test 11 verifying `src/gm-ui-market.js` loads in a DOM-less `vm` sandbox and exports all 13 `KBO_GM.UIMarket` functions, and update Tests 8–10 so markup/render assertions inspect `src/gm-ui-market.js` while click-handler / `ECHO_TARGET` / `renderTDLGlobalBar` / `openTDLSummaryModal` assertions remain on `src/gm-ui.js`.

- [ ] **Step 2: Run `node tests/ui-modules-test.js` to verify RED**

Run: `node tests/ui-modules-test.js`
Expected: FAIL (`ENOENT: src/gm-ui-market.js` / missing `UIMarket`).

- [ ] **Step 3: Create `src/gm-ui-market.js` and update `src/gm-ui.js`**

1. Create `src/gm-ui-market.js` using the exact `src/gm-ui-facilities.js` IIFE + `const B = () => GM.UIBridge || {};` lazy-bridge pattern (reading `STATE = B().STATE` inside functions, never at top level).
2. Move the 13 market functions verbatim from `src/gm-ui.js` into `src/gm-ui-market.js` and export all 13 on `GM.UIMarket`.
3. In `src/gm-ui.js`:
   - Replace the 13 extracted function bodies with 1-line delegators (`const renderPostingSubPanel = (...a) => GM.UIMarket.renderPostingSubPanel(...a);`, etc.).
   - Add `fmtRange`, `toEokNum`, `fromEokInput`, `applyFaFace`, `applyForeignFace`, `renderOfferListHtml`, `renderReleasedMarketHtml`, `renderTradeHistoryLogHtml` to `GM.UIBridge`.

- [ ] **Step 4: Syntax-check and run tests to verify GREEN**

Run: `node --check src/gm-ui-market.js; node --check src/gm-ui.js; node tests/ui-modules-test.js`
Expected: 11/11 PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/gm-ui-market.js src/gm-ui.js tests/ui-modules-test.js
git commit -m "refactor(ui): extract market renderers into src/gm-ui-market.js (KBO_GM.UIMarket)"
```

---

### Task 2: Extract `src/gm-ui-offseason.js` (`KBO_GM.UIOffseason`)

**Files:**
- Create: `src/gm-ui-offseason.js`
- Modify: `src/gm-ui.js` (extract 12 offseason functions, replace with 1-line delegators, add 4 offseason helpers to `GM.UIBridge`)
- Test: `tests/ui-modules-test.js` (add Test 12)

**Interfaces:**
- Consumes from `GM.UIBridge`: existing `STATE`, `$`, `esc`, `fmtMoney`, `fmtHand`, `clamp`, `statusLabel`, `openPlayerModal`, `fmtRange`, `toEokNum` + newly bridged `applyDraftFace`, `applySalaryFace`, `buildAmateurRankingHtml`, `buildNpbPoolHtml`.
- Consumes from Task 1: `GM.UIMarket.renderOverseasBox(el, mode)` inside `renderCampSubPanel`.
- Produces `window.KBO_GM.UIOffseason` exporting 12 functions:
  `renderYouthViewingBoxHtml`, `getUserEstOverallPick`, `formatDraftAvailBadge`, `formatDraftValueBadge`, `renderMyDraftBoardHtml`, `renderDraftPoolTableHtml`, `renderDraftMyPicksLogHtml`, `renderDraftSubPanel`, `salaryGapBarHtml`, `renderSalarySubPanel`, `renderCampSubPanel`, `campResultChartHtml`.

- [ ] **Step 1: Write the failing test (Test 12) in `tests/ui-modules-test.js`**

Add Test 12 verifying:
1. `src/gm-ui-offseason.js` loads cleanly in a DOM-less `vm` sandbox and exports all 12 `KBO_GM.UIOffseason` functions.
2. `src/gm-ui-offseason.js` delegates overseas box rendering via `GM.UIMarket.renderOverseasBox` (not an unresolved bare `renderOverseasBox` reference).
3. `src/gm-ui.js` `GM.UIBridge` exposes all 12 newly added keys (`fmtRange`, `toEokNum`, `fromEokInput`, `applyFaFace`, `applyForeignFace`, `applyDraftFace`, `applySalaryFace`, `renderOfferListHtml`, `renderReleasedMarketHtml`, `renderTradeHistoryLogHtml`, `buildAmateurRankingHtml`, `buildNpbPoolHtml`).

- [ ] **Step 2: Run `node tests/ui-modules-test.js` to verify RED**

Run: `node tests/ui-modules-test.js`
Expected: FAIL (`ENOENT: src/gm-ui-offseason.js`).

- [ ] **Step 3: Create `src/gm-ui-offseason.js` and update `src/gm-ui.js`**

1. Create `src/gm-ui-offseason.js` with the same IIFE + lazy `GM.UIBridge` pattern.
2. Move the 12 offseason functions verbatim from `src/gm-ui.js` into `src/gm-ui-offseason.js`, routing `renderOverseasBox(el, mode)` through `GM.UIMarket && GM.UIMarket.renderOverseasBox(el, mode)`, and export all 12 on `GM.UIOffseason`.
3. In `src/gm-ui.js`:
   - Replace the 12 extracted function bodies with 1-line delegators (`const renderDraftSubPanel = (...a) => GM.UIOffseason.renderDraftSubPanel(...a);`, etc.).
   - Add `applyDraftFace`, `applySalaryFace`, `buildAmateurRankingHtml`, `buildNpbPoolHtml` to `GM.UIBridge`.

- [ ] **Step 4: Syntax-check and run tests to verify GREEN**

Run: `node --check src/gm-ui-offseason.js; node --check src/gm-ui.js; node tests/ui-modules-test.js`
Expected: 12/12 PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/gm-ui-offseason.js src/gm-ui.js tests/ui-modules-test.js
git commit -m "refactor(ui): extract draft/salary/camp renderers into src/gm-ui-offseason.js (KBO_GM.UIOffseason)"
```

---

### Task 3: Wire 24-Module Loader, Rebuild Artifacts, Full Test Matrix & Playwright Live Audit

**Files:**
- Modify: `index.html:5566-5570` (add `gm-ui-market.js` and `gm-ui-offseason.js` immediately before `gm-ui.js`)
- Modify: `tools/build.mjs:34-35` (update guard `22` → `24`)
- Modify: `tools/sync-tests.mjs:35-36` (update guard `22` → `24`)
- Modify: `tests/ui-modules-test.js` (update Tests 1, 2, 3 from 22 → 24 modules and 5 UI submodules)
- Rebuild: `dist/kbo-gm.html`, `tests/verify.html`

**Interfaces:**
- Consumes Tasks 1–2 (`src/gm-ui-market.js`, `src/gm-ui-offseason.js`, updated `src/gm-ui.js`).
- Produces verified 24-module single-file bundle and synchronized test harness.

- [ ] **Step 1: Update Tests 1, 2, 3 in `tests/ui-modules-test.js` for 24 modules and verify RED**

Update Test 1 (`scripts.length === 24`, last 6 scripts ending with `gm-ui-market.js`, `gm-ui-offseason.js`, `gm-ui.js`), Test 2 (load all 5 UI submodules in VM and check `UIMarket` + `UIOffseason`), and Test 3 (`count !== 24` in `tools/build.mjs` and `tools/sync-tests.mjs`).
Run: `node tests/ui-modules-test.js`
Expected: Tests 1 & 3 FAIL (still 22).

- [ ] **Step 2: Update `index.html`, `tools/build.mjs`, and `tools/sync-tests.mjs`**

1. Insert `<script src="src/gm-ui-market.js"></script>` and `<script src="src/gm-ui-offseason.js"></script>` between `gm-ui-facilities.js` and `gm-ui.js` in `index.html`.
2. Update `count !== 22` → `count !== 24` (and log message) in `tools/build.mjs` and `tools/sync-tests.mjs`.

- [ ] **Step 3: Rebuild artifacts and run full 11-suite test matrix + build/sync checks**

Run:
```powershell
node tools/build.mjs; node tools/sync-tests.mjs; npm run build:check; npm run sync-tests:check
```
And run all 11 test suites (`tests/ui-modules-test.js`, `tests/foreign-scouting-v2-test.js`, `tests/foreign-market-v2-test.js`, `tests/tdl-countdown-bigdeal-test.js`, `tests/stadium-posting-v2-test.js`, `tests/game-fx-test.js`, `tests/rivalry-allstar-test.js`, `tests/press-conference-test.js`, `tests/marketing-uniform-test.js`, `tests/dev-staff-v2-test.js`, `tests/negotiation-v2-test.js`).
Expected: `build:check` & `sync-tests:check` PASS (24 modules), `TOTAL FAILED SUITES: 0`.

- [ ] **Step 4: Run Playwright live 3-viewport audit (`1440×900`, `768×1024`, `375×812`)**

Start local static server on `127.0.0.1:4173`, boot a new game, navigate across FA, Trade, Foreign, Draft, Salary, and Camp tabs/subtabs, verify `typeof window.KBO_GM.UIMarket === "object"`, `typeof window.KBO_GM.UIOffseason === "object"`, 0 console errors, and 0px horizontal overflow across all 3 viewports, then close Playwright and stop the temporary server.

- [ ] **Step 5: Commit**

```powershell
git add index.html tools/build.mjs tools/sync-tests.mjs tests/ui-modules-test.js dist/kbo-gm.html tests/verify.html
git commit -m "build(ui): wire 24-module loader for gm-ui-market & gm-ui-offseason and rebuild dist/verify"
```
