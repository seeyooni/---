# UI Modularization (3 Domains) & Responsive Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Extract 3 independent UI domains (~2,740 lines) from `src/gm-ui.js` into `src/gm-ui-records.js`, `src/gm-ui-career.js`, and `src/gm-ui-facilities.js` via a minimal `KBO_GM.UIBridge`, update build/verify/test tooling from 18 to 21 modules, and fix mobile (375×812) and tablet (768×1024) responsive overflow/layout issues verified via live Playwright checks.

**Architecture:** Load `gm-ui-records.js`, `gm-ui-career.js`, and `gm-ui-facilities.js` immediately before `gm-ui.js` in `index.html`. `gm-ui.js` publishes `KBO_GM.UIBridge` with shared helpers (`STATE`, `$`, `esc`, `pushNotif`, `showToast`, `renderAll`, `openPlayerModal`, etc.) and keeps thin delegation wrappers under the original function names so existing event listeners, deep links, and tests remain untouched.

**Tech Stack:** Vanilla JavaScript (IIFE + `window.KBO_GM`), static HTML/CSS (`index.html`), Node.js ESM build/test scripts (`tools/build.mjs`, `tools/sync-tests.mjs`, `node:assert`), Playwright browser verification.

**Spec:** `docs/superpowers/specs/2026-12-01-ui-modularization-responsive-design.md`

## Global Constraints

- Zero external runtime dependencies; preserve classic `<script src="src/gm-*.js">` IIFE format and single-file bundle (`dist/kbo-gm.html`).
- Pure move for extracted UI functions: zero changes to simulation logic, rules, Korean copy, DOM IDs, `data-*` attributes, or `esc()` XSS escaping.
- 100% legacy save compatibility (no save schema changes).
- `npm run build:check` and `npm run sync-tests:check` must pass with `21 modules`.
- All existing unit tests (`national-team-test.js`, `gm-career-test.js`, `hall-of-fame-test.js`, `press-conference-test.js`, `game-fx-test.js`) must pass without regression.
- Desktop 1440×900 layout must remain unchanged when adding `@media (max-width: 768px)` / `480px` CSS rules.

## Review Focus

1. **`tests/game-fx-test.js` loads only `src/gm-ui.js` in isolation**: delegation wrappers in `gm-ui.js` must guard `GM.UICareer` / `GM.UIRecords` / `GM.UIFacilities` presence so loading `gm-ui.js` alone never throws `TypeError` (pinned in Task 1 & 2–4).
2. **Hidden local helper dependencies inside extracted blocks**: every helper referenced by extracted functions (e.g. `showMoment`, `fmtEok`, `fmtSigned`, `positionBadge`, `warText`, etc.) must either move with the module or be exposed on `KBO_GM.UIBridge` — verified by runtime Playwright click-through across all 3 extracted domains (pinned in Tasks 2, 3, 4, 5).
3. **Node headless tools/tests skipping DOM-only modules**: any script checking `name === "gm-ui.js"` would attempt to load `gm-ui-records.js` / `gm-ui-career.js` / `gm-ui-facilities.js` in Node if not updated to `name.startsWith("gm-ui")` (pinned in Task 1).
4. **Modal tables & global bars on 375px mobile**: `#ntGlobalBar`, `#careerGlobalBar`, national team callup/result modals, career tenure tables, and HoF cards can cause `document.documentElement.scrollWidth > window.innerWidth` on 375px screens (pinned in Task 5).
5. **Rebuild sync drift**: `index.html` script tags and CSS changes must be synced to both `dist/kbo-gm.html` and `tests/verify.html` before completion (pinned in Tasks 1–5).

---

### Task 1: Tooling Generalization (`18 → 21` Modules), `UIBridge` Scaffolding & Structural Test

**Files:**
- Create: `src/gm-ui-records.js`, `src/gm-ui-career.js`, `src/gm-ui-facilities.js` (initial IIFE skeletons registering `KBO_GM.UIRecords`, `KBO_GM.UICareer`, `KBO_GM.UIFacilities`)
- Create: `tests/ui-modules-test.js`
- Modify: `index.html:5126-5144` (add 3 `<script>` tags before `src/gm-ui.js`)
- Modify: `src/gm-ui.js` (register `KBO_GM.UIBridge`)
- Modify: `tools/build.mjs:34-36`, `tools/sync-tests.mjs:35-37` (`18 → 21`)
- Modify: `tools/verify.mjs:69`, `tools/hunt.mjs:46`, `tools/selfcheck-legacy.mjs:39`, `tests/press-conference-test.js:599`, `tests/soak-i02-i04-test.js:26`, `tests/spring-camp-elite-cap-test.js:21` (`startsWith("gm-ui")`)

**Interfaces:**
- Produces: `window.KBO_GM.UIBridge` getter/object exposing shared UI helpers; `window.KBO_GM.UIRecords`, `window.KBO_GM.UICareer`, `window.KBO_GM.UIFacilities` namespaces.

- [ ] **Step 1: Write the failing structural test `tests/ui-modules-test.js`**
  Assert:
  1. `index.html` has exactly 21 `<script src="src/gm-*.js">` tags and `gm-ui-records.js`, `gm-ui-career.js`, `gm-ui-facilities.js` appear immediately before `gm-ui.js`.
  2. Loading the 3 new modules in a VM sandbox registers `KBO_GM.UIRecords`, `KBO_GM.UICareer`, `KBO_GM.UIFacilities` without DOM errors.
  3. `tools/build.mjs --check` and `tools/sync-tests.mjs --check` expect 21 modules.

- [ ] **Step 2: Run test to verify it fails**
  Run: `node tests/ui-modules-test.js`
  Expected: FAIL (18 script tags instead of 21, files missing).

- [ ] **Step 3: Create the 3 module skeletons, add `index.html` script tags, expose `KBO_GM.UIBridge` in `src/gm-ui.js`, and update `tools/*` & `tests/*` skip guards**
  - Update `count !== 21` in `tools/build.mjs` and `tools/sync-tests.mjs`.
  - Update `gm-ui.js` skip checks to `name.startsWith("gm-ui")` in `tools/verify.mjs`, `tools/hunt.mjs`, `tools/selfcheck-legacy.mjs`, `tests/press-conference-test.js`, `tests/soak-i02-i04-test.js`, `tests/spring-camp-elite-cap-test.js`.
  - Run `node tools/build.mjs; node tools/sync-tests.mjs`.

- [ ] **Step 4: Verify all tests & checks pass**
  Run: `node tests/ui-modules-test.js; node tests/press-conference-test.js; node tests/game-fx-test.js; npm run build:check; npm run sync-tests:check`
  Expected: All PASS (`21 modules`).

- [ ] **Step 5: Commit**
  `git commit -m "chore(ui): scaffold 3 UI submodules, UIBridge, and 21-module tooling"`

---

### Task 2: Extract `src/gm-ui-career.js` (`KBO_GM.UICareer`)

**Files:**
- Modify: `src/gm-ui-career.js`
- Modify: `src/gm-ui.js:2588-3174` (replace bodies with thin delegation wrappers + add any needed helpers to `UIBridge`)
- Modify: `tests/ui-modules-test.js` (assert all exported `KBO_GM.UICareer` methods exist)

**Interfaces:**
- Consumes: `KBO_GM.UIBridge` (`STATE`, `$`, `esc`, `showToast`, `pushNotif`, `showMoment`, `renderAll`, `switchTab`, `fmtEok`, etc.)
- Produces: `KBO_GM.UICareer` methods: `hasCareerPendingDecision`, `guardCareerMutation`, `showInaugurationMoment`, `onTeamSwitchedUI`, `renderCareerGlobalBar`, `hasNationalTeamPendingCallup`, `renderNationalTeamGlobalBar`, `openNationalTeamCallupModal`, `openNationalTeamResultModal`, `findUpcomingMajorCallupNoticeDays`, `renderCareerNoticeBanner`, `renderCareerPanel`.

- [ ] **Step 1: Add failing assertions in `tests/ui-modules-test.js`** for every `KBO_GM.UICareer` exported function signature.
- [ ] **Step 2: Run `node tests/ui-modules-test.js`** — Expected: FAIL (methods not exported yet).
- [ ] **Step 3: Move Career & National Team UI block from `src/gm-ui.js` to `src/gm-ui-career.js`**, wiring shared helper calls through `KBO_GM.UIBridge` and leaving guarded thin wrappers in `src/gm-ui.js`.
- [ ] **Step 4: Rebuild & run checks**
  Run: `node --check src/gm-ui-career.js; node --check src/gm-ui.js; node tools/build.mjs; node tools/sync-tests.mjs; node tests/ui-modules-test.js; node tests/gm-career-test.js; node tests/national-team-test.js; node tests/game-fx-test.js; npm run build:check; npm run sync-tests:check`
  Expected: All PASS.
- [ ] **Step 5: Commit**
  `git commit -m "refactor(ui): extract Career and National Team UI into src/gm-ui-career.js"`

---

### Task 3: Extract `src/gm-ui-records.js` (`KBO_GM.UIRecords`)

**Files:**
- Modify: `src/gm-ui-records.js`
- Modify: `src/gm-ui.js:2557-2586, 8116-8638, 8839-9452` (replace with thin delegation wrappers + add needed helpers to `UIBridge`)
- Modify: `tests/ui-modules-test.js` (assert all exported `KBO_GM.UIRecords` methods exist)

**Interfaces:**
- Consumes: `KBO_GM.UIBridge` (`STATE`, `$`, `esc`, `showToast`, `pushNotif`, `renderAll`, `openPlayerModal`, etc.)
- Produces: `KBO_GM.UIRecords` methods: `renderHonorNoticeBanner`, `renderSeasonRetroHtml`, `renderRecordsTab`, `renderHallOfFameSubtab`.

- [ ] **Step 1: Add failing assertions in `tests/ui-modules-test.js`** for `KBO_GM.UIRecords` methods.
- [ ] **Step 2: Run `node tests/ui-modules-test.js`** — Expected: FAIL.
- [ ] **Step 3: Move Records, Season Retro, Honor Notice Banner, and Hall of Fame UI from `src/gm-ui.js` to `src/gm-ui-records.js`**, wiring shared helpers via `KBO_GM.UIBridge` and keeping guarded thin wrappers in `src/gm-ui.js`.
- [ ] **Step 4: Rebuild & run checks**
  Run: `node --check src/gm-ui-records.js; node --check src/gm-ui.js; node tools/build.mjs; node tools/sync-tests.mjs; node tests/ui-modules-test.js; node tests/hall-of-fame-test.js; node tests/game-fx-test.js; npm run build:check; npm run sync-tests:check`
  Expected: All PASS.
- [ ] **Step 5: Commit**
  `git commit -m "refactor(ui): extract Records, Retro, and Hall of Fame UI into src/gm-ui-records.js"`

---

### Task 4: Extract `src/gm-ui-facilities.js` (`KBO_GM.UIFacilities`)

**Files:**
- Modify: `src/gm-ui-facilities.js`
- Modify: `src/gm-ui.js:10010-10756` (replace with thin delegation wrappers + add needed helpers to `UIBridge`)
- Modify: `tests/ui-modules-test.js` (assert all exported `KBO_GM.UIFacilities` methods exist)

**Interfaces:**
- Consumes: `KBO_GM.UIBridge` (`STATE`, `$`, `esc`, `showToast`, `pushNotif`, `renderAll`, `guardCareerMutation`, etc.)
- Produces: `KBO_GM.UIFacilities` methods: `renderFacilitiesTab`, `renderManagerTab`, `renderDeptHeadsPanel`.

- [ ] **Step 1: Add failing assertions in `tests/ui-modules-test.js`** for `KBO_GM.UIFacilities` methods.
- [ ] **Step 2: Run `node tests/ui-modules-test.js`** — Expected: FAIL.
- [ ] **Step 3: Move Facilities, Manager, and Dept Heads UI from `src/gm-ui.js` to `src/gm-ui-facilities.js`**, wiring shared helpers via `KBO_GM.UIBridge` and keeping guarded thin wrappers in `src/gm-ui.js`.
- [ ] **Step 4: Rebuild & run checks**
  Run: `node --check src/gm-ui-facilities.js; node --check src/gm-ui.js; node tools/build.mjs; node tools/sync-tests.mjs; node tests/ui-modules-test.js; node tests/game-fx-test.js; npm run build:check; npm run sync-tests:check`
  Expected: All PASS.
- [ ] **Step 5: Commit**
  `git commit -m "refactor(ui): extract Facilities, Manager, and DeptHeads UI into src/gm-ui-facilities.js"`

---

### Task 5: Live Playwright Responsive Audit (375px / 768px / 1440px) & CSS Polish

**Files:**
- Modify: `index.html` (`@media (max-width: 768px)` / `@media (max-width: 480px)` rules and modal table scroll wrapper if needed)
- Modify: `src/gm-ui-career.js` / `src/gm-ui-records.js` / `src/gm-ui-facilities.js` (only if a table needs a scroll wrapper div for 375px)
- Rebuild: `dist/kbo-gm.html`, `tests/verify.html`

**Interfaces:**
- Consumes: All 21 loaded modules on live `http://127.0.0.1:8765/index.html`.
- Produces: Zero horizontal overflow (`document.documentElement.scrollWidth <= window.innerWidth + 1`) and zero console errors across 375×812, 768×1024, and 1440×900 on all 7 spec screens.

- [ ] **Step 1: Run Playwright live audit across 1440×900, 768×1024, and 375×812**
  Verify all 3 extracted domains render and work interactively (`구단주·커리어`, `기록실 → 명예의 전당`, `구단 운영 → 시설/감독`, `국가대표 D-7 차출 모달`, `국가대표 결과 모달`, `선수 상세 모달`, `#ntGlobalBar`, `#careerGlobalBar`), and record every viewport overflow / clipping / overlap defect.

- [ ] **Step 2: Apply targeted responsive CSS fixes in `index.html`** (and minimal table scroll wrappers if needed) strictly for defects found in Step 1, without altering desktop 1440×900 layout.

- [ ] **Step 3: Rebuild & re-verify in Playwright across all 3 viewports**
  Run: `node tools/build.mjs; node tools/sync-tests.mjs; npm run build:check; npm run sync-tests:check`
  Re-run Playwright checks at 375×812, 768×1024, 1440×900: confirm 0 console errors and 0 horizontal overflow on all 7 screens.

- [ ] **Step 4: Run full unit test suite**
  Run: `node tests/ui-modules-test.js; node tests/national-team-test.js; node tests/gm-career-test.js; node tests/hall-of-fame-test.js; node tests/press-conference-test.js; node tests/game-fx-test.js`
  Expected: All PASS.

- [ ] **Step 5: Commit**
  `git commit -m "fix(ui): polish mobile and tablet responsive layout across modals and tables"`
