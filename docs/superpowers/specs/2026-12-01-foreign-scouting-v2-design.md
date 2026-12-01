# Foreign Player Scouting & Replacement Drama v2 Design Spec

**Date:** 2026-12-01  
**Branch:** `feat/foreign-scouting-v2`  
**Roadmap Item:** Follow-up #3 — 외국인 선수 스카우팅 & 교체 드라마 v2  
**Selected Package:** 균형 드라마 패키지 (안 A: 기존 `src/gm-offseason.js` 확장 + `src/gm-weekly-sim.js` 주간 훅 + `src/gm-ui.js` 연출)

---

## 1. Goals & Non-Goals

### Goals
- Add a deterministic **Medical Check Drama** step (`PASS` / `MINOR_FINDING` conditional -15% discount / `FAILED` auto-void) to foreign player signing (`submitForeignNegotiationOffer`), grounded in `ensureForeignProfile(candidate).durabilityGrade` and age, with zero `Math.random()`.
- Reward scouting investment (`scoutProgress >= 60%`) by surfacing a **Medical Risk Hint** (`안정` / `주의` / `고위험`) in the foreign candidate pool before negotiation starts.
- Upgrade KBO Adaptation (`getForeignAdaptationStatus`) with a normalized `adaptationScore` (`0–100`) and a weekly simulation hook (`processWeeklyForeignAdaptation`) that:
  - Graduates newly adapted foreign players to `player.kboAdapted = true` (immediately unlocking full `adaptMul = 1.0` in `src/gm-match-sim.js` without modifying `gm-match-sim.js`), adds `+4` morale, and emits a once-per-player `FOREIGN_ADAPTED` weekly event.
  - Emits a once-per-season-per-player `FOREIGN_REPLACE_PRESSURE` alert when an active foreign player enters `replaceSignal === "URGENT"` (slump / `RISK` failure / 6-week injury).
- Upgrade the Foreign Player UI (`renderForeignSubPanel`) with a `0–100%` adaptation gauge bar, replacement pressure badges, medical hold decision panel (`-15%` conditional sign vs. clean cancel), `Fx.reveal` on 6-week replacement / conditional sign / medical failure, and `ECHO_TARGET` deep-links.

### Non-Goals
- Do NOT modify `src/gm-match-sim.js` (it already consumes `player.kboAdapted` and `ensureForeignProfile(player)`).
- Do NOT add a 23rd module; preserve the 22-module `<script src="src/gm-*.js">` layout (`build:check` & `sync-tests:check`).
- Do NOT add AI-team mid-season foreign replacement news tickers or visa arrival delays beyond the existing `joinDate` (5/10 days).
- Do NOT break existing `signNpbFreeAgent` or legacy save files.

---

## 2. Architecture & Data Model

### 2.1 Deterministic Medical Check (`src/gm-offseason.js`)
- Helper `seededRollForeign(seedStr)`: delegates to `KBO_GM.Events.seededRoll` when available, else FNV-1a 32-bit hash returning `[0, 1)`. Zero `Math.random()`.
- Helper `getForeignMedicalRisk(player)`:
  - Reads `prof = ensureForeignProfile(player)` (`durabilityGrade`: `"A"|"B"|"C"|"D"`) and `age = Number(player.age) || 28`.
  - Computes deterministic `failProb` and `minorProb`:
    - Grade `A`: `failProb = 0.01`, `minorProb = 0.08`
    - Grade `B`: `failProb = 0.03`, `minorProb = 0.13`
    - Grade `C`: `failProb = 0.07`, `minorProb = 0.18`
    - Grade `D`: `failProb = 0.12`, `minorProb = 0.22`
    - Age `>= 33`: `failProb += 0.03`, `minorProb += 0.04`
  - Returns `{ level: "LOW"|"MEDIUM"|"HIGH", label: "안정"|"주의"|"고위험", failProb, minorProb, durabilityGrade }`.
    - `HIGH`: `failProb >= 0.08` (Grade D, or Grade C & age >= 33)
    - `MEDIUM`: `failProb >= 0.04` (Grade C, or Grade B & age >= 33)
    - `LOW`: otherwise.
- Helper `evaluateForeignMedicalCheck(context, candidate, options)`:
  - Seed: `FOREIGN_MED|${context.seed || 1}|${context.currentYear || 2025}|${candidate.id}`.
  - Allows `options.medicalRoll` (number in `[0, 1)`) for deterministic unit testing; otherwise uses `seededRollForeign(seed)`.
  - Outcome bands:
    - `roll < failProb` → `{ outcome: "FAILED", finding: "<specific ligament/shoulder finding>", discountRate: 0 }`
    - `roll < failProb + minorProb` → `{ outcome: "MINOR_FINDING", finding: "<minor elbow/hamstring finding>", discountRate: 0.15 }`
    - else → `{ outcome: "PASS", finding: "특이 소견 없음 (메디컬 정상 통과)", discountRate: 0 }`
- Integration into `submitForeignNegotiationOffer(context, teamId, candidateId, offer, options)`:
  - When `buyoutApproved && effectiveValue >= targetValue`:
    - If `options.skipMedical === true`, finalize immediately (backward-compat escape hatch).
    - Otherwise run `evaluateForeignMedicalCheck(context, candidate, options)`:
      - `PASS`: finalize signing as before, set `candidate.medicalFlag = "PASSED"`, return `{ ok: true, outcome: "SIGNED", medicalResult, ... }`.
      - `MINOR_FINDING`: do NOT deduct budget or enlist player yet. Set `session.status = "MEDICAL_HOLD"`, store `session.pendingDeal = { salary, incentive, buyout, discountedSalary: Math.max(30000, round100(salary * 0.85)) }`, `session.medicalResult = medRes`, push history entry, return `{ ok: true, outcome: "MEDICAL_HOLD", session, medicalResult: medRes, candidate, message }`.
      - `FAILED`: do NOT deduct budget. Set `session.status = "MEDICAL_FAILED"`, `session.medicalResult = medRes`, remove candidate from `context.npbPool`, record `candidate.medicalFailed = true`, push history entry, return `{ ok: true, outcome: "MEDICAL_FAILED", session, medicalResult: medRes, candidate, reason }`.
- New exported function `resolveForeignMedicalDecision(context, teamId, candidateId, decision)`:
  - `decision === "ACCEPT_DISCOUNT"`:
    - Validates `session.status === "MEDICAL_HOLD"` and `session.pendingDeal`, re-validates foreign slots / cap / budget using `discountedSalary`.
    - Deducts buyout, enlists player with `salary = discountedSalary`, `medicalFlag = "MINOR_WATCH"`, `session.status = "SIGNED"`.
    - Returns `{ ok: true, outcome: "SIGNED", conditional: true, discountedSalary, originalSalary, player, session, summary }`.
  - `decision === "CANCEL"`:
    - Sets `session.status = "MEDICAL_VOIDED"`, clears `session.pendingDeal`, zero budget deducted, no walkout cooldown.
    - Returns `{ ok: true, outcome: "MEDICAL_VOIDED", session, message }`.

### 2.2 KBO Adaptation (0–100) & Weekly Progression (`src/gm-offseason.js`, `src/gm-weekly-sim.js`)
- Extend `getForeignAdaptationStatus(player)`:
  - Keep all existing fields (`trait`, `label`, `currentExp`, `threshold`, `unit`, `adapted`, `adaptMul`, `replaceSignal`, `replaceReason`).
  - Add `adaptationScore` (integer `0..100`):
    - If `adapted` or `threshold <= 0` or `prof.leagueTier === "KBO_VET"` → `100`.
    - Else `clamp(Math.round((totalExp / threshold) * 100), 0, 99)`.
  - Add `medicalFlag: player.medicalFlag || null`.
- New exported function `processWeeklyForeignAdaptation(context, options)` in `src/gm-offseason.js`:
  - Iterates over `context.kboTeams` (or user team + AI teams for `kboAdapted` graduation; emits user-facing events only for `team.id === context.userTeamId`).
  - For each active foreign player (`p.nationality && p.nationality !== "KOR" && !p.isAsianQuarter`):
    - Calls `st = getForeignAdaptationStatus(p)`.
    - **Graduation**: If `!p.kboAdapted && st.adapted`:
      - Sets `p.kboAdapted = true`.
      - Boosts `p.morale = clamp((p.morale || 70) + 4, 0, 100)`.
      - If user team, pushes `{ type: "FOREIGN_ADAPTED", date: context.currentDate, teamId: team.id, playerId: p.id, playerName: p.name, message: "[외국인 적응 완료] ..." }`.
    - **Replacement Pressure Alert**: If user team and `st.replaceSignal === "URGENT"`:
      - Uses per-player year guard `p._foreignPressureAlertYear !== context.currentYear` so it fires at most **once per season per player**.
      - Sets `p._foreignPressureAlertYear = context.currentYear`.
      - Pushes `{ type: "FOREIGN_REPLACE_PRESSURE", date: context.currentDate, teamId: team.id, playerId: p.id, playerName: p.name, reason: st.replaceReason, message: "[외국인 교체 압박] ..." }`.
  - Wired into `src/gm-weekly-sim.js` `simulateRegularSeasonWeek` right after the `joinDate` check, appending returned events to the weekly result (`foreignEvents`) and pushing user-facing entries into `context.weeklyForeignEvents` / `dailyEvents` so `gm-ui.js` echo strip & notifications receive them.

### 2.3 UI & Visual Polish (`index.html`, `src/gm-ui.js`)
- **CSS (`index.html`)**: `.foreign-adapt-wrap`, `.foreign-adapt-bar`, `.foreign-adapt-fill` (with `.is-adapted`, `.is-urgent` color states), `.foreign-med-card` (for `MEDICAL_HOLD` decision box). Responsive (`max-width: 100%`, `flex-wrap: wrap`, 0px horizontal overflow at `1440×900`, `768×1024`, `375×812`).
- **Held Foreign Player Cards (`renderForeignSubPanel`)**:
  - Render `KBO 적응도 XX%` bar with `adaptationScore`, plus status pill (`적응 완료` / `적응 중`) and `replaceSignal` pressure badge (`교체 압박` / `관찰` / `안정`).
  - Show `메디컬 관찰` badge if `fp.medicalFlag === "MINOR_WATCH"`.
- **Negotiation Modal/Panel (`renderForeignSubPanel`)**:
  - When `neg.status === "MEDICAL_HOLD"`, display `.foreign-med-card` with finding text, original vs. `-15%` discounted salary, and two buttons: `data-foreign-medical-decision="ACCEPT_DISCOUNT"` and `data-foreign-medical-decision="CANCEL"` (carrying `data-player-id="${esc(pid)}"`).
- **Scouting Pool Table (`renderForeignSubPanel`)**:
  - For candidates with `scoutProgress >= 60`, display `메디컬 위험도` badge (`안정`/`주의`/`고위험`) via `getForeignMedicalRisk(cand)`. Below 60%, show `미확인` (encourages 3-day/7-day scouting).
- **FX & Deep-links (`src/gm-ui.js`)**:
  - `Fx.reveal` on:
    - `MEDICAL_FAILED` (dramatic warning reveal: `"메디컬 테스트 불합격 — 계약 파기"`).
    - `ACCEPT_DISCOUNT` conditional sign (`"조건부 메디컬 통과 — 연봉 15% 할인 영입"`).
    - 6-week foreign replacement sign (`data-sign-6wk-foreign`: `"6주 대체 외국인 긴급 영입"`).
  - `ECHO_TARGET`:
    - `FOREIGN_ADAPTED: { tab: "scouting", sub: "foreign" }`
    - `FOREIGN_REPLACE_PRESSURE: { tab: "scouting", sub: "foreign" }`
    - `FOREIGN_MEDICAL_FAILED: { tab: "scouting", sub: "foreign" }`
- All dynamic strings escaped with `esc()`.

---

## 3. Verification Plan
1. **Unit & Integration Tests (`tests/foreign-scouting-v2-test.js`)**:
   - Medical risk classification (`LOW`/`MEDIUM`/`HIGH`) & deterministic `evaluateForeignMedicalCheck`.
   - Full `submitForeignNegotiationOffer` → `PASS` / `MINOR_FINDING` (`MEDICAL_HOLD` → `ACCEPT_DISCOUNT` with `-15%` salary & `MINOR_WATCH`, or `CANCEL` with 0 budget loss) / `FAILED` (auto-void, removed from `npbPool`, 0 budget loss).
   - `getForeignAdaptationStatus` `adaptationScore` (`0..100`, KBO vet = `100`, newcomer linear ramp).
   - `processWeeklyForeignAdaptation` graduation (`kboAdapted = true`, `+4` morale, once-only `FOREIGN_ADAPTED`) and `FOREIGN_REPLACE_PRESSURE` once-per-season idempotency.
   - Legacy save compatibility (player without `foreignProfile`/`medicalFlag`/`_foreignPressureAlertYear`).
2. **UI Module Regression (`tests/ui-modules-test.js`)**:
   - Verify `.foreign-adapt-bar`, `.foreign-med-card`, `data-foreign-medical-decision`, `FOREIGN_ADAPTED` / `FOREIGN_REPLACE_PRESSURE` / `FOREIGN_MEDICAL_FAILED` in `ECHO_TARGET`.
3. **Build & Sync + Full Suite**:
   - `node tools/build.mjs`, `node tools/sync-tests.mjs`, `npm run build:check`, `npm run sync-tests:check` (22 modules).
   - All 10 test suites passing (0 failures).
4. **Playwright Live 3-Viewport Audit**:
   - `1440×900`, `768×1024`, `375×812` on Foreign Scouting tab (adaptation gauge, medical hold card, pool medical risk hint): 0px horizontal overflow, 0 console errors.
