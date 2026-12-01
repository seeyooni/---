# Foreign Player Scouting & Replacement Drama v2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add deterministic Medical Check drama (`PASS` / `MINOR_FINDING` -15% conditional sign / `FAILED` auto-void), scouting medical risk hints (`scoutProgress >= 60%`), normalized KBO Adaptation (`0–100`) with weekly graduation & replacement-pressure events, and upgraded Foreign UI + `Fx.reveal` + `ECHO_TARGET` deep-links.

**Architecture:** Extend the existing canonical foreign player engine in `src/gm-offseason.js` (`ensureForeignProfile`, `getForeignAdaptationStatus`, `submitForeignNegotiationOffer`) with deterministic seeded rolls (`Math.random()` 0), hook weekly adaptation graduation & replacement-pressure alerts into `src/gm-weekly-sim.js` and `src/gm-setup.js`, and surface the gauges, medical decision card, pool risk hints, and `Fx.reveal` drama in `index.html` and `src/gm-ui.js`.

**Tech Stack:** Classic 22-module vanilla JS (`KBO_GM` namespace), zero runtime dependencies, Node ESM/VM test suites, Playwright 3-viewport live audit.

**Spec:** `docs/superpowers/specs/2026-12-01-foreign-scouting-v2-design.md`

## Global Constraints

- Zero external runtime dependencies; preserve the exact 22-module `<script src="src/gm-*.js">` layout (`npm run build:check` and `npm run sync-tests:check` passing).
- Do NOT modify `src/gm-match-sim.js`.
- Use deterministic seeded rolls (zero `Math.random()`) in all new medical/adaptation logic.
- Preserve 100% legacy save compatibility (missing `foreignProfile`, `medicalFlag`, `_foreignPressureAlertYear`, or `pendingDeal` degrade safely).
- Escape all dynamic UI strings via `esc()`; maintain 0px horizontal overflow at `1440×900`, `768×1024`, and `375×812`.

## Review Focus

1. **Medical Hold & Failed budget/roster integrity:** `MINOR_FINDING` (`MEDICAL_HOLD`) and `FAILED` (`MEDICAL_FAILED`) must deduct `0` budget and NOT enlist the player; `ACCEPT_DISCOUNT` must re-validate slot/cap/budget against `discountedSalary` (`>= 30000` 만원) before deducting buyout and enlisting.
2. **Double-click / stale-state idempotency on `resolveForeignMedicalDecision`:** Calling `resolveForeignMedicalDecision` when session is not `MEDICAL_HOLD` (e.g., already `SIGNED` or `MEDICAL_VOIDED`) or candidate is no longer in `npbPool` must fail cleanly (`ok: false`) without double-charging budget.
3. **Weekly adaptation & pressure idempotency:** `processWeeklyForeignAdaptation` must emit `FOREIGN_ADAPTED` once per player (`!p.kboAdapted && st.adapted` → sets `p.kboAdapted = true`) and `FOREIGN_REPLACE_PRESSURE` at most once per season per player (`p._foreignPressureAlertYear`), with zero spam on repeated weeks.
4. **Scouting Fog-of-War gating:** Medical risk hint (`안정`/`주의`/`고위험`) must only be shown in the pool table when `scoutProgress >= 60`; below 60% it must show `미확인`.
5. **Legacy save & XSS safety:** Players without `foreignProfile`/`medicalFlag` must return valid `adaptationScore` (`0..100`) and `getForeignMedicalRisk`, and all medical finding/player strings rendered in HTML must be escaped with `esc()`.

---

### Task 1: Medical Check Engine & KBO Adaptation Score (`src/gm-offseason.js`)

**Files:**
- Modify: `src/gm-offseason.js` (`getForeignAdaptationStatus`, `submitForeignNegotiationOffer`, exports)
- Create: `tests/foreign-scouting-v2-test.js`

**Interfaces:**
- Consumes: `ensureForeignProfile(player)`, `KBO_GM.Events.seededRoll` (with FNV-1a fallback), `round100`, `clamp`, `addDaysToDate`.
- Produces (exported on `KBO_GM.Offseason`):
  - `getForeignMedicalRisk(player)` → `{ level: "LOW"|"MEDIUM"|"HIGH", label: "안정"|"주의"|"고위험", failProb: number, minorProb: number, durabilityGrade: string }`
  - `evaluateForeignMedicalCheck(context, candidate, options?)` → `{ outcome: "PASS"|"MINOR_FINDING"|"FAILED", finding: string, discountRate: number, risk }`
  - `resolveForeignMedicalDecision(context, teamId, candidateId, decision)` where `decision` is `"ACCEPT_DISCOUNT" | "CANCEL"` → `{ ok, outcome: "SIGNED"|"MEDICAL_VOIDED", ... }`
  - `getForeignAdaptationStatus(player)` extended with `adaptationScore: number (0..100)` and `medicalFlag: string | null`
  - `processWeeklyForeignAdaptation(context, options?)` → `Array<{ type: "FOREIGN_ADAPTED"|"FOREIGN_REPLACE_PRESSURE", date, teamId, playerId, playerName, message, reason? }>`

- [ ] **Step 1: Write failing unit tests 1–4 in `tests/foreign-scouting-v2-test.js`**
  - Test 1: `getForeignMedicalRisk` classification (`LOW`/`MEDIUM`/`HIGH` across durability `A..D` and age `<33` vs `>=33`) + `evaluateForeignMedicalCheck` determinism (identical seed → identical result, explicit `medicalRoll` hits `FAILED`, `MINOR_FINDING`, `PASS`).
  - Test 2: `submitForeignNegotiationOffer` medical branches:
    - `PASS` (`medicalRoll: 0.95`) → `outcome === "SIGNED"`, `player.medicalFlag === "PASSED"`.
    - `MINOR_FINDING` (`medicalRoll` in minor band) → `outcome === "MEDICAL_HOLD"`, budget unchanged, player still in `npbPool`; then `resolveForeignMedicalDecision(..., "ACCEPT_DISCOUNT")` signs at `-15%` salary (`>= 30000`), sets `player.medicalFlag = "MINOR_WATCH"`, and second call returns `ok: false` (idempotent).
    - `MINOR_FINDING` → `resolveForeignMedicalDecision(..., "CANCEL")` sets `MEDICAL_VOIDED`, budget unchanged, no cooldown.
    - `FAILED` (`medicalRoll: 0.001`) → `outcome === "MEDICAL_FAILED"`, budget unchanged, candidate removed from `npbPool`, `candidate.medicalFailed === true`.
  - Test 3: `getForeignAdaptationStatus` returns `adaptationScore` `0..100` (`KBO_VET` / `kboAdapted` → `100`; newcomer with half threshold → `50`; legacy player without `foreignProfile` works cleanly).
  - Test 4: `processWeeklyForeignAdaptation` graduates newcomer who reaches threshold (`kboAdapted = true`, morale `+4`, emits 1 `FOREIGN_ADAPTED`, second week emits 0) and emits `FOREIGN_REPLACE_PRESSURE` once per season per player when `replaceSignal === "URGENT"`.

- [ ] **Step 2: Run `node tests/foreign-scouting-v2-test.js` and verify all 4 tests fail (RED)**
  - Run: `node tests/foreign-scouting-v2-test.js`
  - Expected: FAIL (`getForeignMedicalRisk` not a function).

- [ ] **Step 3: Implement medical check, adaptation score, and weekly adaptation processor in `src/gm-offseason.js`**
  - Add `seededRollForeign`, `getForeignMedicalRisk`, `evaluateForeignMedicalCheck`, `finalizeForeignSigning` (shared helper for normal PASS and conditional ACCEPT_DISCOUNT), `resolveForeignMedicalDecision`, and `processWeeklyForeignAdaptation`.
  - Extend `getForeignAdaptationStatus` to include `adaptationScore` and `medicalFlag`.
  - Integrate medical check into `submitForeignNegotiationOffer` (respecting `options.skipMedical === true` and `options.medicalRoll`).
  - Export all new functions on `KBO_GM.Offseason`.

- [ ] **Step 4: Run `node --check src/gm-offseason.js; node tests/foreign-scouting-v2-test.js` and verify 4/4 PASS (GREEN)**

- [ ] **Step 5: Commit Task 1**
  - `git add src/gm-offseason.js tests/foreign-scouting-v2-test.js`
  - `git commit -m "feat(foreign): add deterministic medical check drama, adaptation score, and weekly processor"`

---

### Task 2: Weekly Sim & `advanceDays` Integration (`src/gm-weekly-sim.js`, `src/gm-setup.js`)

**Files:**
- Modify: `src/gm-weekly-sim.js` (`simulateRegularSeasonWeek` around lines 967–1014)
- Modify: `src/gm-setup.js` (`advanceDays` around line 3681)
- Test: `tests/foreign-scouting-v2-test.js` (Test 5)

**Interfaces:**
- Consumes: `KBO_GM.Offseason.processWeeklyForeignAdaptation(context, options)` from Task 1.
- Produces:
  - `simulateRegularSeasonWeek` return object gains `foreignAdaptationEvents: Array<...>`
  - `advanceDays` pushes `latestWeeklyReport.kbo.foreignAdaptationEvents` into `dailyEvents`.

- [ ] **Step 1: Add Test 5 (weekly sim + `advanceDays` integration) to `tests/foreign-scouting-v2-test.js`**
  - Verify `simulateRegularSeasonWeek` runs `processWeeklyForeignAdaptation` and exposes `foreignAdaptationEvents`, and `advanceDays(ctx, 7)` forwards `FOREIGN_ADAPTED` / `FOREIGN_REPLACE_PRESSURE` into `res.dailyEvents`.

- [ ] **Step 2: Run `node tests/foreign-scouting-v2-test.js` and verify Test 5 fails (RED)**

- [ ] **Step 3: Wire `processWeeklyForeignAdaptation` in `src/gm-weekly-sim.js` and forward events in `src/gm-setup.js`**
  - In `src/gm-weekly-sim.js` inside `simulateRegularSeasonWeek` after the `joinDate` loop: call `gmRoot.Offseason.processWeeklyForeignAdaptation(context, options)` and return `foreignAdaptationEvents`.
  - In `src/gm-setup.js` inside `advanceDays` right after `latestWeeklyReport = gm.advanceOneWeek(...)`: push each item of `latestWeeklyReport.kbo.foreignAdaptationEvents` into `dailyEvents`.

- [ ] **Step 4: Run `node --check src/gm-weekly-sim.js; node --check src/gm-setup.js; node tests/foreign-scouting-v2-test.js` (5/5 PASS)**

- [ ] **Step 5: Commit Task 2**
  - `git add src/gm-weekly-sim.js src/gm-setup.js tests/foreign-scouting-v2-test.js`
  - `git commit -m "feat(sim): wire weekly foreign adaptation graduation and replacement pressure into weekly sim"`

---

### Task 3: Foreign Scouting UI, Medical Hold Panel, FX & Deep-Links (`index.html`, `src/gm-ui.js`)

**Files:**
- Modify: `index.html` (CSS for `.foreign-adapt-wrap`, `.foreign-adapt-bar`, `.foreign-adapt-fill`, `.foreign-med-card`)
- Modify: `src/gm-ui.js` (`renderForeignSubPanel`, `[data-foreign-neg-submit]`, new `[data-foreign-medical-decision]`, `[data-sign-6wk-foreign]` `Fx.reveal`, `ECHO_TARGET`)
- Test: `tests/ui-modules-test.js` (Test 10)

**Interfaces:**
- Consumes: `GM.Offseason.getForeignAdaptationStatus`, `GM.Offseason.getForeignMedicalRisk`, `GM.Offseason.resolveForeignMedicalDecision`, `GM.Offseason.submitForeignNegotiationOffer` (`MEDICAL_HOLD`, `MEDICAL_FAILED`).
- Produces: DOM elements `.foreign-adapt-bar`, `.foreign-med-card`, `[data-foreign-medical-decision]`, `ECHO_TARGET` entries for `FOREIGN_ADAPTED`, `FOREIGN_REPLACE_PRESSURE`, `FOREIGN_MEDICAL_FAILED`.

- [ ] **Step 1: Add Test 10 to `tests/ui-modules-test.js`**
  - Assert `index.html` defines `.foreign-adapt-bar` and `.foreign-med-card`.
  - Assert `src/gm-ui.js` renders `.foreign-adapt-bar`, `.foreign-med-card`, handles `data-foreign-medical-decision`, calls `getForeignMedicalRisk`, and maps `FOREIGN_ADAPTED`, `FOREIGN_REPLACE_PRESSURE`, `FOREIGN_MEDICAL_FAILED` in `ECHO_TARGET`.

- [ ] **Step 2: Run `node tests/ui-modules-test.js` and verify Test 10 fails (RED)**

- [ ] **Step 3: Implement CSS in `index.html` and UI/FX/handlers in `src/gm-ui.js`**
  - Add responsive CSS for `.foreign-adapt-wrap`, `.foreign-adapt-bar`, `.foreign-adapt-fill` (`.is-adapted`, `.is-urgent`), `.foreign-med-card` in `index.html`.
  - In `renderForeignSubPanel()`:
    - Render `KBO 적응도 XX%` progress bar + pressure badge (`교체 압박` / `관찰` / `안정`) + `메디컬 관찰` badge when `fp.medicalFlag === "MINOR_WATCH"`.
    - In the negotiation panel, when `neg && neg.status === "MEDICAL_HOLD"`, render `.foreign-med-card` with escaped finding text, original vs `-15%` discounted salary, and `[연봉 -15% 조건부 영입]` / `[계약 철회]` buttons (`data-foreign-medical-decision`).
    - In the candidate pool table, show medical risk badge (`안정`/`주의`/`고위험`) when `scoutProgress >= 60`, else `미확인`.
  - In click handlers (`src/gm-ui.js`):
    - Update `[data-foreign-neg-submit]` to handle `MEDICAL_HOLD` (toast + re-render modal) and `MEDICAL_FAILED` (`Fx.reveal` warning + `pushNotif` + re-render).
    - Add `[data-foreign-medical-decision]` handler calling `resolveForeignMedicalDecision`, triggering `Fx.reveal` on conditional sign (`ACCEPT_DISCOUNT`) or clean toast on `CANCEL`.
    - Add `Fx.reveal` on `[data-sign-6wk-foreign]` success.
  - Add `FOREIGN_ADAPTED`, `FOREIGN_REPLACE_PRESSURE`, `FOREIGN_MEDICAL_FAILED` to `ECHO_TARGET` pointing to `{ tab: "scouting", sub: "foreign" }`.

- [ ] **Step 4: Run `node --check src/gm-ui.js; node tests/ui-modules-test.js; node tests/game-fx-test.js` (10/10 + 8/8 PASS)**

- [ ] **Step 5: Commit Task 3**
  - `git add index.html src/gm-ui.js tests/ui-modules-test.js`
  - `git commit -m "feat(ui): add foreign adaptation gauge, medical check hold panel, pool risk hints, and FX"`

---

### Task 4: Build Sync, Full Test Matrix & Live Playwright 3-Viewport Audit

**Files:**
- Modify: `dist/kbo-gm.html`, `tests/verify.html` (via build scripts)

- [ ] **Step 1: Rebuild and verify 22-module build/sync**
  - Run: `node tools/build.mjs; node tools/sync-tests.mjs; npm run build:check; npm run sync-tests:check`
  - Expected: 22 modules matched for both `dist/kbo-gm.html` and `tests/verify.html`.

- [ ] **Step 2: Run all 10 test suites**
  - Run: `tests/foreign-scouting-v2-test.js`, `tests/tdl-countdown-bigdeal-test.js`, `tests/stadium-posting-v2-test.js`, `tests/ui-modules-test.js`, `tests/game-fx-test.js`, `tests/rivalry-allstar-test.js`, `tests/press-conference-test.js`, `tests/marketing-uniform-test.js`, `tests/dev-staff-v2-test.js`, `tests/negotiation-v2-test.js`.
  - Expected: 10/10 suites PASS, 0 failures.

- [ ] **Step 3: Run live Playwright 3-viewport audit (`1440×900`, `768×1024`, `375×812`)**
  - Serve locally over `http://127.0.0.1:4173`, navigate to Foreign Scouting tab, inspect `.foreign-adapt-bar`, pool medical risk hints, and a triggered `MEDICAL_HOLD` card across all 3 viewports.
  - Expected: 0px horizontal overflow across all 3 viewports, 0 console errors. Stop temp server afterward.

- [ ] **Step 4: Commit rebuilt artifacts**
  - `git add dist/kbo-gm.html tests/verify.html`
  - `git commit -m "build(foreign): rebuild dist/kbo-gm.html and tests/verify.html"`
