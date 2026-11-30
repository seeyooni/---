# 구단주 연말 평가 · 단장 재계약 / 경질 · 타 구단 이직 (GM 커리어) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (inline/native, pre-selected by user) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 매년 구단주 성향별 5항목 연말 성적표로 단장을 평가하고, 계약 만료 재계약·경질 후 재취업 시장·타 구단 원자적 이직까지 이어지는 완전한 GM 커리어 루프를 구축한다.

**Architecture:** 신규 모듈을 늘리지 않고 기존 `src/gm-frontoffice.js`에 결정론적 `KBO_GM.Career` 엔진을 추가한다. `src/gm-setup.js`·`src/gm-spring-camp.js`·`src/gm-weekly-sim.js`·`src/gm-legacy.js`에 최소 배선을 연결하고, `index.html`·`src/gm-ui.js`에 `단장실 > 구단주·커리어` 서브탭·3-Beat 모달 흐름·전역 복귀 바·원자적 팀 전환 리셋을 구현한다.

**Tech Stack:** Vanilla JavaScript (IIFE, `KBO_GM` namespace), HTML/CSS (`index.html`), Node.js `node:assert/strict` + `node:vm` tests, `tools/build.mjs` / `tools/sync-tests.mjs` / `tools/verify.mjs`.

**Spec:** `docs/superpowers/specs/2026-11-30-gm-career-owner-eval-design.md`

## Global Constraints

- Zero external dependencies; 18-module `<script src="src/gm-*.js">` build contract (`npm run build:check`, `npm run sync-tests:check` PASS).
- Korean UI copy; all dynamic UI text escaped via `esc()`.
- 100% deterministic logic (`Math.random()` forbidden inside `KBO_GM.Career`) to preserve `gm-balance.js` RNG streams.
- 100% legacy save compatibility (`ensureCareerState` initializes missing `context.gmCareer` cleanly).
- Leave `.playwright-mcp/` and `야구 규칙 PDF/` untouched.

## Review Focus

1. **시즌 전환 후 초기화 안전성**: `finalizeOffseasonAndStartSeason` 호출 시 `player.rec`/`team.record`가 0이고 `player.age`가 +1 된 상태에서도 `standings`·`postseasonHistory`·`closingAvailable`·`player.career(year/age/실전)`·`p.getTrueOvr()`로 정확히 채점되어야 한다 (Task 1 T3).
2. **점수 압축 해소 및 우승/최하위 도달성**: 공약 0건 재분배 + 인위적 하한 제거로 KS 우승팀은 `S(84+)`, 10위 참사는 `F(<28)`에 도달하고 `"REBUILDING"`(한화 등)이 `"REBUILD"`로 정규화되어야 한다 (Task 1 T1–T2, T4).
3. **경질 후 재취업·이직 원자성**: `acceptJobOffer`로 `userTeamId`가 바뀔 때 `scoutLevel`/`maxScouts`/`refreshAllScoutingReports()`/`deptReports`/`pendingEvents`가 동기화되고, 구 구단 `pendingHonors` 조작이 차단되어야 한다 (Task 1 T7, Task 2 T9).
4. **연말 모달 충돌 & 루프 중단**: 12/31 → 1/1에서 `YEAR_SETTLEMENT` → `GM_CONTRACT_EVALUATED`가 덮어쓰기 없이 순차 표시되고, `pendingDecision` 발생 시 7일 청크/`btnStartNewSeason` 루프가 즉시 중단되어야 한다 (Task 3).
5. **헤드리스 검증 & 구 구단 UI 누수 방지**: `verify:fast` 및 `run5YearSimulation`이 멈추지 않고 통과하며, 팀 전환 후 `dataset.team` 테마·`#rosterTeamSelect` `[내 구단]` 라벨·트레이드/FA `STATE`·`STATE._firedEndingShown`이 모두 리셋되어야 한다 (Task 2 T10, Task 3).

---

### Task 1: `KBO_GM.Career` 핵심 엔진 구현 (`src/gm-frontoffice.js`)

**Files:**
- Modify: `src/gm-frontoffice.js` (파일 말미 IIFE 추가: `KBO_GM.Career`)
- Create: `tests/gm-career-test.js`

**Interfaces:**
- Consumes: `context.kboTeams`, `context.userTeamId`, `context.gmContract`, `context.standings`, `context.postseasonHistory`, `team.ownerExpectation`, `team.ownerTrust`, `team.finance`, `team.pressState.promises`, `team.realisticGMState.mediaSentiment`, `team.facilities.scoutHq`, `context.refreshAllScoutingReports`.
- Produces: `KBO_GM.Career` with:
  - `ARCHETYPE_WEIGHTS`, `GRADE_TABLE`, `BASE_SALARY_BY_ARCHETYPE`
  - `normalizeArchetype(raw) -> "PRESTIGE" | "MONEYBALL" | "REBUILD"`
  - `ensureCareerState(context) -> gmCareer`
  - `computeAnnualReview(context, year) -> review`
  - `buildRenewalOffer(context, review, trustAfter, year) -> offer`
  - `generateJobOffers(context, { mode, year }) -> offer[]`
  - `evaluateSeasonEnd(context, options) -> evaluation`
  - `acceptJobOffer(context, offerId) -> { ok, switchedTeam, teamId, offer, message }`
  - `retireGM(context) -> { ok, status, message, summary }`
  - `autoResolvePendingDecision(context, options) -> result | null`
  - `hasPendingDecision(context) -> boolean`

- [ ] **Step 1: Write failing tests T1–T8 in `tests/gm-career-test.js`**
  - T1: `normalizeArchetype("REBUILDING") === "REBUILD"`, weights sum to 100, same season data produces distinct scores across `PRESTIGE` / `MONEYBALL` / `REBUILD`.
  - T2: KS champion reaches `S (>= 84)`, 10th-place disaster reaches `F (< 28)`, `ownerTrust` and ceiling-damped `reputation` update with `0..100` clamp.
  - T3: Post-rollover safety — with `team.record = {w:0,l:0}`, `player.rec = {g:0}`, `player.age = 26` (and `career` entry `{year:2025, age:25, rec:{g:40}}`), `computeAnnualReview` reads `standings`, `postseasonHistory`, `closingAvailable`, `career`, and `getTrueOvr()` accurately.
  - T4: `team.pressState.promises` (`FULFILLED` / `FAILED` + `settledDate`) affects `pledge` score; 0 promises redistributes 90 → 100 proportionally (`scores.pledge === null`).
  - T5: All 3 firing triggers (`ownerTrust <= 0`, `consecutiveF >= 2`, `yearsLeft === 0 && trust < 25`) enter `JOB_MARKET` and apply `reputation - 12`.
  - T6: Contract expiry (`yearsLeft === 0 && trust >= 25`) enters `CONTRACT_EXPIRED` with `renewalOffer` + rival offers; reputation tiers `80/60/40/20/10` produce expected offer counts, `rep >= 75` includes missed-target `PRESTIGE` club, `rep < 15` yields 0 offers → `FIRED`/`RETIRED`.
  - T7: `acceptJobOffer` — `RENEWAL` re-anchors `ownerTrust` (`clamp(round(55 + (t-55)*0.5), 40, 80)`); `TRANSFER`/`REHIRE` atomically updates `userTeamId`, `gmContract`, `stints`, `currentStint`, `consecutiveF = 0`, `scoutLevel`, `scoutDispatch.maxScouts`, calls `refreshAllScoutingReports()`, clears `deptReports`/`deptDelegation`; invalid `offerId` returns `{ ok: false }` with zero mutation.
  - T8: Legacy save (`gmCareer === undefined`) initializes cleanly; deterministic output (no `Math.random`); `autoResolvePendingDecision` resolves cleanly.

- [ ] **Step 2: Run `node tests/gm-career-test.js` and verify RED**
  - Run: `node tests/gm-career-test.js`
  - Expected: FAIL (`KBO_GM.Career` undefined).

- [ ] **Step 3: Implement `KBO_GM.Career` in `src/gm-frontoffice.js`**
  - Add self-contained IIFE at the end of `src/gm-frontoffice.js` attaching `global.KBO_GM.Career = { ... }` following every exact formula, threshold, and guard in Spec §§3–5.

- [ ] **Step 4: Run `node tests/gm-career-test.js` and verify GREEN**
  - Run: `node tests/gm-career-test.js`
  - Expected: 8/8 PASS.

- [ ] **Step 5: Commit Task 1**
  - `git add src/gm-frontoffice.js tests/gm-career-test.js`
  - `git commit -m "feat(career): 구단주 연말 평가·단장 재계약/경질·타 구단 이직 핵심 엔진 구현"`

---

### Task 2: 엔진 배선 (`src/gm-setup.js`, `src/gm-spring-camp.js`, `src/gm-weekly-sim.js`, `src/gm-legacy.js`)

**Files:**
- Modify: `src/gm-setup.js` (`evaluateGMContractRenewal` delegation + `run5YearSimulation` headless safety)
- Modify: `src/gm-spring-camp.js` (`setupOwnerExpectations` gentle user `ownerTrust` regression + pass `completedYear` to `evaluateGMContractRenewal`)
- Modify: `src/gm-weekly-sim.js` (archetype-scaled user weekly `ownerTrust` swing)
- Modify: `src/gm-legacy.js` (`decideRetirementHonor` `item.teamId === context.userTeamId` guard)
- Test: `tests/gm-career-test.js` (append T9–T10)

**Interfaces:**
- Consumes: `KBO_GM.Career.evaluateSeasonEnd`, `KBO_GM.Career.normalizeArchetype`.
- Produces: Backwards-compatible `KBO_GM.Setup.evaluateGMContractRenewal(context, options)` returning `{ ok, status, evalGrade, ownerTrust, review, pendingDecision, contract, reason, message }`.

- [ ] **Step 1: Add failing integration tests T9–T10 in `tests/gm-career-test.js`**
  - T9: `gm-legacy.js` `decideRetirementHonor` rejects deciding an old team's pending honor after `userTeamId` has switched (`ok: false`, old team budget/retiredNumbers untouched).
  - T10: `gm-setup.js` `evaluateGMContractRenewal` delegates to `KBO_GM.Career.evaluateSeasonEnd`, returns `evalGrade` & `status`, and `gm-weekly-sim.js` / `gm-spring-camp.js` keep user `ownerTrust` within sane bounds on a 54W-90L `REBUILD` season (no Year-1 instant firing).

- [ ] **Step 2: Run `node tests/gm-career-test.js` and verify RED on T9–T10**

- [ ] **Step 3: Wire `gm-setup.js`, `gm-spring-camp.js`, `gm-weekly-sim.js`, `gm-legacy.js`**
  - `src/gm-setup.js`: Inside `evaluateGMContractRenewal(context, options)`, delegate to `KBO_GM.Career.evaluateSeasonEnd(context, options)` when available; in `run5YearSimulation`, pass/keep headless compatibility so Check #8 and Check #10 both pass.
  - `src/gm-spring-camp.js`: Pass `{ completedYear }` to `evaluateGMContractRenewal(context, { completedYear })`; in `setupOwnerExpectations` (`line 1382`), if `team.id === context.userTeamId`, use `clamp(Math.round((team.ownerTrust ?? 60) * 0.85 + 55 * 0.15), 0, 100)` instead of `62*0.6 + trust*0.4`.
  - `src/gm-weekly-sim.js`: For `team.id === context.userTeamId`, scale weekly `netWins` multiplier by archetype (`PRESTIGE: 0.50`, `MONEYBALL: 0.35`, `REBUILD: 0.20`); keep `1.2` for AI teams.
  - `src/gm-legacy.js`: In `decideRetirementHonor`, reject if `item.teamId !== context.userTeamId`.

- [ ] **Step 4: Run `node tests/gm-career-test.js` and `node tests/hall-of-fame-test.js` and verify GREEN**

- [ ] **Step 5: Commit Task 2**
  - `git add src/gm-setup.js src/gm-spring-camp.js src/gm-weekly-sim.js src/gm-legacy.js tests/gm-career-test.js`
  - `git commit -m "feat(career): 시즌 전환·주간 신임도·레거시 가드 배선 연동"`

---

### Task 3: UI & UX 구현 (`index.html`, `src/gm-ui.js`) + 빌드/테스트 동기화

**Files:**
- Modify: `index.html` (CSS, `#careerGlobalBar`, `#careerNoticeBanner`, `data-pennant-sub="career"` button in governance group, `#pennantPanel_career`)
- Modify: `src/gm-ui.js` (`PENNANT_SUBS`, `renderCareerPanel`, `renderCareerNoticeBanner`, `renderCareerGlobalBar`, `showCareerVerdictModal`, `showInaugurationMoment`, sequential modal queue in `advanceDaysUI` & `btnStartNewSeason`, progression & mutation gates, atomic `onTeamSwitchedUI`, `#rosterTeamSelect` rebuild on `userTeamId` change, `renderHonorNoticeBanner` team filter, `STATE._firedEndingShown = false` reset, league news `gm_renew`/`gm_fired`/`gm_transfer`)

**Interfaces:**
- Consumes: `GM.Career.{ensureCareerState, hasPendingDecision, acceptJobOffer, retireGM}`, `showMoment`, `showFiredEnding`, `navigateTo`, `renderAll`, `esc`, `fmtMoney`.
- Produces: Complete `단장실 > 구단주·커리어` UX and 3-Beat season-end contract/transfer flow.

- [ ] **Step 1: Add HTML structure and CSS to `index.html`**
  - Add `.career-*` CSS rules before `</style>`.
  - Add `#careerGlobalBar` persistent top return bar above `#mainContent` (or inside main shell header, hidden by default).
  - Add `구단주·커리어` subtab button right after `프런트 부서장` in `#tab_pennant` and `#pennantPanel_career` container.
  - Add `#careerNoticeBanner` in `#pennantPanel_home` above `#honorNoticeBanner`.

- [ ] **Step 2: Implement UI renderers, 3-Beat modal flow, gates, and team-switch reset in `src/gm-ui.js`**
  - Add `"career"` to `PENNANT_SUBS`; render `renderCareerPanel()` when `sub === "career"`.
  - Render `#careerNoticeBanner` on `home` and `#careerGlobalBar` globally in `renderAll()` whenever `GM.Career.hasPendingDecision(ctx)` is true; update `[data-pennant-sub="career"]` badge and top `단장실` nav badge.
  - Implement `renderCareerPanel()`: KPI bar, Pending Decision offer grid (with `[현 구단 재계약]`/`[타 구단 이직]` badges, scouting chips, `[전력 보기]`, `[이 오퍼 수락]`, separated footer `[단장직 은퇴 (커리어 종료)]` with irreversible confirm), Latest Annual Review 5-bar card, Stints & Reviews history tables. All dynamic text escaped via `esc()`.
  - Implement sequential modal queue in `advanceDaysUI` and `btnStartNewSeason`: `YEAR_SETTLEMENT` → `GM_CONTRACT_EVALUATED` (Beat 1 verdict modal → CTA to `단장실 > 구단주·커리어`, or `showFiredEnding` when 0 offers / `FIRED`). Break 7-day chunk loop and `btnStartNewSeason` loop immediately when `pendingDecision` or `FIRED` triggers; suppress `openEchoDecisionSheet`.
  - Gate `advanceDaysUI` and `btnStartNewSeason` when `hasPendingDecision(ctx)` is true (navigate to `career` + toast). Gate mutating front-office actions (`btnTradeExecute`, FA bid, release) with clear notice while `hasPendingDecision(ctx)`.
  - Implement `onTeamSwitchedUI(ctx, res)`: update `document.documentElement.dataset.team = ctx.userTeamId`, reset all team-bound `STATE` fields, force `#rosterTeamSelect` rebuild (`dataset.userTeamId`), call `renderAll()`, and show Beat 3 `showInaugurationMoment(ctx, res.offer)`.
  - Scope `renderHonorNoticeBanner` and `renderHallOfFameSubtab` pending honors to `item.teamId === ctx.userTeamId`.
  - Reset `STATE._firedEndingShown = false` in `returnToLobby()` and game start/load.
  - Add `gmCareer.careerNews` entries to league news feed.

- [ ] **Step 3: Run build & sync checks**
  - Run: `npm run build; if ($?) { node tools/sync-tests.mjs }; if ($?) { npm run build:check }; if ($?) { npm run sync-tests:check }`
  - Expected: 18 modules PASS on both checks.

- [ ] **Step 4: Commit Task 3**
  - `git add index.html src/gm-ui.js dist/kbo-gm.html tests/verify.html`
  - `git commit -m "feat(ui): 구단주·커리어 서브탭, 3-Beat 계약·이직 흐름 및 팀 전환 UI 리셋 구현"`

---

### Task 4: 전체 회귀 검증 · 최종 독립 코드 리뷰 · `main` 머지

**Files:**
- Verify: `tests/gm-career-test.js`, `tests/hall-of-fame-test.js`, `tools/verify.mjs --fast`, `tools/build.mjs --check`, `tools/sync-tests.mjs --check`

- [ ] **Step 1: Run full automated test & verification suite**
  - Run: `node tests/gm-career-test.js; if ($?) { node tests/hall-of-fame-test.js }; if ($?) { npm run verify:fast }`
  - Expected: All unit tests PASS + `verify:fast` PASS (0 errors, wiring audit PASS, balance PASS).

- [ ] **Step 2: Run final independent code review subagent on `git diff main..HEAD`**
  - Verify all 5 Review Focus items + XSS + 18-module build + edge cases.
  - Fix any Critical/Important findings via TDD, rebuild `dist/kbo-gm.html` & `tests/verify.html`, re-run tests.

- [ ] **Step 3: Fast-forward merge `feat/gm-career` into `main` and clean up branch**
  - `git checkout main; if ($?) { git merge --ff-only feat/gm-career }; if ($?) { git branch -d feat/gm-career }`
