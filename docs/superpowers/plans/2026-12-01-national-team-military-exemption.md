# 국가대표 차출 & 병역 특례 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 주요 국제대회(WBC · 아시안게임 · 프리미어12 · 올림픽)에 차출 통보·협조/거절 결정 → 시즌 중 실제 1군 이탈 → 대회 종료·활약상·피로/부상·병역 특례(아시안게임 금 / 올림픽 동메달 이상) 연출까지 풀 라이프사이클을 구현한다.

**Architecture:** 기존 18-모듈 계약을 유지하면서 `src/gm-extensions.js`의 국가대표 섹션을 3단계 상태 머신(`pendingCallup` → `activeTournament` → `history`)으로 확장한다. 시즌 중 경기 이탈은 기존 `discipline.active` / `overseasDispatch.active` 패턴과 동일한 `player.nationalTeamDuty.active` 플래그로 4곳에만 연결하고, UI는 기존 `#gmModalBackdrop` 모달을 재사용한다.

**Tech Stack:** Vanilla ES6+ (Zero external dependencies), Node.js `vm` + `node:assert/strict` tests, 18-module `<script>` browser bundle.

**Spec:** `docs/superpowers/specs/2026-12-01-national-team-military-exemption-design.md`

## Global Constraints

- 18개 `src/gm-*.js` 모듈 구조 및 `npm run build:check` · `npm run sync-tests:check` 통과 필수.
- 모든 확률 판정은 `KBO_GM.FrontOffice.seededRoll(key)` 결정론 사용 (`Math.random()` 금지).
- 모든 UI 문자열은 한국어, 동적 텍스트는 `esc()` 이스케이프 필수.
- 기존 `selectNationalTeamSquad`, `awardNationalTeamPoints`, `runNationalTeamTournament` 시그니처와 자가진단 `04-H. 국가대표 포상 포인트·병역혜택` (`src/gm-setup.js:5663-5688`) 100% 호환 유지.
- 레거시 세이브(`context.nationalTeam === undefined`, `player.nationalTeamDuty === undefined`) 100% 호환.

## Review Focus

1. **미결정 상태로 개막일 통과 (헤드리스 `advanceDays(ctx, 365)` / 유저가 모달 닫고 넘긴 경우)**: 개막일에 `pendingCallup`이 미결정이면 전원 `"ACCEPT"`로 자동 확정 후 개막해 영구 대기·무한 정지 방지.
2. **거절 후 대체 선발 고갈 또는 중복 선발**: 타 구단 차순위 후보가 없더라도 크래시 없이 남은 인원으로 구성하고, 이미 선발됐거나 거절한 선수를 중복 선발하지 않는다.
3. **차출 기간 중 선수가 트레이드·방출·부상·상무 입대로 팀/상태가 바뀐 경우**: 종료 시 `squadIds`로 전 구단(`roster1G`/`roster2G`/`rosterDev`/`militaryList`)을 스캔해 `nationalTeamDuty`를 반드시 `null`로 해제해 고아 플래그 방지.
4. **올림픽 동메달(`THIRD`) 병역 특례 vs 아시안게임 준우승(`RUNNERUP`) 미적용**: `militaryBenefitRule: "MEDAL"`은 `CHAMPION|RUNNERUP|THIRD` 허용, `"GOLD"`는 `CHAMPION`만 허용.
5. **다중 일자 진행 중 D-7 및 종료일 교차**: `advanceDays`가 하루씩 순회하므로 D-7에 차출 통보, `when`에 개막, `when + days`에 종료가 빠짐없이 순서대로 실행되고, 동일 연도·동일 대회가 중복 실행되지 않는다.

---

### Task 1: 국가대표 차출·진행·종료·병역특례 코어 엔진

**Files:**
- Modify: `src/gm-extensions.js:105-120` (postseason rotation `nationalTeamDuty` 제외)
- Modify: `src/gm-extensions.js:6625-6785` (국가대표 상수·상태머신·exports)
- Create: `tests/national-team-test.js`

**Interfaces:**
- Consumes: `KBO_GM.FrontOffice.seededRoll(key)`
- Produces (on `KBO_GM.Extensions`):
  - `NATIONAL_TOURNAMENTS` (`WBC`, `ASIAD`, `PREMIER12`, `OLYMPICS`에 `major: true`, `ASIAD`에 `militaryBenefitRule: "GOLD"`, `OLYMPICS`에 `militaryBenefit: true, militaryBenefitRule: "MEDAL"`)
  - `ensureNationalTeamState(context) -> { pendingCallup, activeTournament, history }`
  - `isNationalTeamDutyActive(player) -> boolean`
  - `openNationalTeamCallup(context, key) -> { ok, key, label, pendingCallup, hasUserPlayers, message }`
  - `resolveNationalTeamCallup(context, decisionsByPlayerId) -> { ok, acceptedIds, declinedIds, replacements, penalties, message }`
  - `startNationalTeamTournament(context) -> { ok, key, label, activeTournament, message }`
  - `finishNationalTeamTournament(context) -> { ok, key, label, result, resultLabel, report, message }`
  - `processNationalTeamDay(context) -> Array<DailyEvent>`
  - 기존 유지: `isNationalTeamTournamentDay`, `selectNationalTeamSquad`, `awardNationalTeamPoints`, `runNationalTeamTournament`

- [ ] **Step 1: Write failing unit tests in `tests/national-team-test.js`**

`tests/gm-career-test.js`와 동일한 `vm` 샌드박스 패턴으로 `src/gm-frontoffice.js`, `src/gm-extensions.js`를 로드하고 다음 7개 테스트를 작성한다:
1. `test_major_tournaments_metadata`: `WBC/ASIAD/PREMIER12/OLYMPICS`가 `major: true`이고 `ASIAD.militaryBenefitRule === "GOLD"`, `OLYMPICS.militaryBenefitRule === "MEDAL"`, 소규모 3개(`APBC/U23/ASIA_CUP`)는 `!major`.
2. `test_callup_d7_and_user_players`: `2026-09-18` (ASIAD `09-25`의 D-7)에 `processNationalTeamDay`가 `pendingCallup`을 생성하고 `NATIONAL_TEAM_CALLUP` 이벤트를 반환. 우리 구단 선수가 없으면 `decided: true`로 자동 진행.
3. `test_resolve_callup_decline_penalties_and_replacement`:
   - 정당한 사유(`fatigue: 70` 또는 `injury: { active: true }`) 거절 시 사기 `-3`, 팬 여론/구단주 신뢰도 변화 없음.
   - 건강한 주전 거절 시 사기 `-12`, 팬 여론 `-4`, 신뢰도 `-2`.
   - 병역 특례 대회(`ASIAD`) 미필(`UNFULFILLED`) 건강한 선수 거절 시 사기 `-25`.
   - 거절 인원만큼 타 구단 차순위 동일 투/타 선수로 대체 선발(중복 없음).
4. `test_inseason_duty_activation_and_cleanup`: `ASIAD` 개막일(`2026-09-25`)에 `nationalTeamDuty.active === true`, 종료일(`2026-10-09`)에 `nationalTeamDuty === null` 해제(트레이드/2군 이동된 선수 포함 고아 플래그 0건).
5. `test_military_benefit_gold_vs_medal`:
   - `ASIAD` `CHAMPION` → 미필 국내 선수 `EXEMPT`, `ntPoints === 0`; `ASIAD` `RUNNERUP` → 미필 유지, `ntPoints > 0`.
   - `OLYMPICS` `THIRD` → 미필 국내 선수 `EXEMPT`, `ntPoints === 0`; `OLYMPICS` `PARTICIPATION` → 미필 유지.
6. `test_finish_tournament_effects_and_determinism`: 종료 시 피로 누적(투수 +24, 타자 +18), `userReports`에 활약 등급(`MVP|KEY|SOLID|SLUMP`), `context.nationalTeam.history` 누적, 동일 입력 재실행 시 완전 동일 결과.
7. `test_headless_auto_accept_and_legacy_save`: `context.nationalTeam`이 없는 레거시 세이브에서 D-7 생성 후 `resolveNationalTeamCallup`을 호출하지 않고 개막일(`2026-09-25`)에 도달하면 자동 협조 후 정상 개막·종료.

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/national-team-test.js`
Expected: FAIL (`processNationalTeamDay` / `ensureNationalTeamState` not defined).

- [ ] **Step 3: Implement core national team engine in `src/gm-extensions.js`**

- `preparePostseasonRotation` (`src/gm-extensions.js:109`)에 `!(p.nationalTeamDuty && p.nationalTeamDuty.active)` 추가.
- `NATIONAL_TOURNAMENTS`에 `major`, `militaryBenefitRule` 메타데이터 추가 (`OLYMPICS`에 `militaryBenefit: true, militaryBenefitRule: "MEDAL"`, `ASIAD`에 `militaryBenefitRule: "GOLD"`).
- `awardNationalTeamPoints`에서 `militaryBenefitRule === "MEDAL"`일 때 `["CHAMPION", "RUNNERUP", "THIRD"].includes(result)`로 병역 특례 판정(기존 `militaryBenefit: true` 단독 호출 시 `"GOLD"`로 폴백해 `04-H` 100% 호환).
- `ensureNationalTeamState`, `isNationalTeamDutyActive`, `openNationalTeamCallup`, `resolveNationalTeamCallup`, `startNationalTeamTournament`, `finishNationalTeamTournament`, `processNationalTeamDay` 구현 및 `return { ... }` export 추가.
- 날짜 계산은 순수 UTC `Date.UTC` 헬퍼(`addDaysISO`)로 타임존 드리프트 방지.

- [ ] **Step 4: Run test to verify it passes**

Run: `node tests/national-team-test.js`
Expected: PASS (7/7).

- [ ] **Step 5: Commit**

```bash
git add src/gm-extensions.js tests/national-team-test.js
git commit -m "feat(national-team): add callup lifecycle, decline penalties, and medal military exemption engine"
```

---

### Task 2: 일자 진행 루프 & 시즌 중 경기 출장 제외 연결

**Files:**
- Modify: `src/gm-setup.js:4109-4123` (`advanceDays` 국가대표 일일 처리 연결)
- Modify: `src/gm-match-sim.js:43-48` (`buildMatchLineup` 출장 불가 필터)
- Modify: `src/gm-weekly-sim.js:308-313` (`fixPositionCoverage` 가용 타자 필터)
- Modify: `tests/national-team-test.js` (라인업 제외 통합 테스트 추가)

**Interfaces:**
- Consumes: `KBO_GM.Extensions.processNationalTeamDay(context)`, `player.nationalTeamDuty`
- Produces: `dailyEvents` entries (`NATIONAL_TEAM_CALLUP`, `NATIONAL_TEAM_START`, `NATIONAL_TEAM_TOURNAMENT`)

- [ ] **Step 1: Add failing lineup-exclusion test to `tests/national-team-test.js`**

`src/gm-match-sim.js`를 샌드박스에 추가 로드하고 `nationalTeamDuty: { active: true, tournament: "ASIAD" }`인 선수가 `buildMatchLineup(team, "2026-09-26")` 결과 라인업/투수진에서 제외되는지 검증하는 `test_match_lineup_excludes_nt_duty` 추가.

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/national-team-test.js`
Expected: FAIL (`buildMatchLineup` still includes `nationalTeamDuty.active` player).

- [ ] **Step 3: Wire `nationalTeamDuty` gate and `processNationalTeamDay`**

- `src/gm-match-sim.js:47`: `!(p.nationalTeamDuty && p.nationalTeamDuty.active)` 추가.
- `src/gm-weekly-sim.js:312`: `!(p.nationalTeamDuty && p.nationalTeamDuty.active)` 추가.
- `src/gm-setup.js:4109-4123`: `processNationalTeamDay(context)`가 있으면 반환된 이벤트 배열을 `dailyEvents.push(...)`로 연결 (없으면 기존 `isNationalTeamTournamentDay` 폴백 유지).

- [ ] **Step 4: Run tests & fast verification**

Run: `node tests/national-team-test.js && npm run verify:fast`
Expected: `national-team-test.js` PASS (8/8), `verify:fast` PASS (04-H 포함 전체 통과).

- [ ] **Step 5: Commit**

```bash
git add src/gm-setup.js src/gm-match-sim.js src/gm-weekly-sim.js tests/national-team-test.js
git commit -m "feat(national-team): wire daily lifecycle and in-season lineup exclusion"
```

---

### Task 3: 차출 결정 모달 · 결과 리포트 모달 · 로스터/선수상세 UI 연결

**Files:**
- Modify: `index.html` (상단 경량 알림 바 `#ntGlobalBar` 추가 — `#careerGlobalBar` 바로 아래)
- Modify: `src/gm-ui.js`:
  - `hasNationalTeamPendingCallup(ctx)` + `renderNationalTeamGlobalBar()`
  - `openNationalTeamCallupModal(ctx)` (선수별 협조/거절 토글 + 사유/패널티 미리보기 + 결정 확정)
  - `openNationalTeamResultModal(ctx, report)` (대회 성적 + 우리 구단 선수 활약상 + 피로/부상 + **병역 특례 확정 하이라이트**)
  - `advanceDaysUI` (`src/gm-ui.js:11422` 근처): 다중 일자 진행 시 주요 대회 D-7 자동 정지 + `NATIONAL_TEAM_CALLUP` 수신 시 차출 모달 오픈 + `NATIONAL_TEAM_TOURNAMENT` (`report && report.major`) 수신 시 결과 모달 오픈
  - `src/gm-ui.js:3733` 근처: 1군 로스터 `[국대]` 뱃지 표시
  - `src/gm-ui.js:7391`: 유학연수 파견 풀에서 `nationalTeamDuty.active` 제외
  - `src/gm-ui.js:9331`: 선수 상세 모달에 최근 `ntHistory` 요약 표시

**Interfaces:**
- Consumes: `GM.Extensions.ensureNationalTeamState`, `GM.Extensions.resolveNationalTeamCallup`, `GM.Extensions.isNationalTeamDutyActive`, `GM.Extensions.NATIONAL_TOURNAMENTS`
- Produces: 인터랙티브 차출 결정 모달, 결과 리포트 모달, 로스터 `[국대]` 뱃지, 선수 상세 국대 이력.

- [ ] **Step 1: Add `#ntGlobalBar` in `index.html` and implement modal/badge/history UI in `src/gm-ui.js`**

- `#careerGlobalBar` 옆에 `<div id="ntGlobalBar" class="career-global-bar" hidden></div>` 추가.
- `openNationalTeamCallupModal(ctx)`: 기존 `#gmModalBackdrop` 재사용. 모든 동적 문자열 `esc()`. 선수별 `[협조]` / `[불참 요청]` 버튼 클릭 시 결정 상태 토글 및 예상 영향 텍스트 갱신, `[결정 확정]` 클릭 시 `GM.Extensions.resolveNationalTeamCallup(ctx, decisions)` 실행 → 모달 닫기 → `showToast` → `renderAll()`.
- `openNationalTeamResultModal(ctx, report)`: 대회명·성적 배지·평균 OVR·병역 특례 확정 하이라이트(있는 경우)·우리 구단 차출 선수 테이블(활약 등급·피로·부상·포인트·병역특례).
- `advanceDaysUI`에서:
  - 다중 일자 진행(`days > 1`) 중 주요 대회 D-7을 지나는 경우 D-7에서 정지(드래프트 09-23 정지 로직과 동일 패턴).
  - `dailyEvents`에 `NATIONAL_TEAM_CALLUP`이 있고 `hasNationalTeamPendingCallup(ctx)`이면 `openNationalTeamCallupModal(ctx)` 호출.
  - `dailyEvents`에 `NATIONAL_TEAM_TOURNAMENT` (`ev.report && ev.report.major`)이 있으면 `openNationalTeamResultModal(ctx, ev.report)` 호출.
- `renderAll()`에서 `renderNationalTeamGlobalBar()` 호출.
- 1군 로스터 배지에 `[국대]` 태그 추가, 유학연수 풀에 `!(p.nationalTeamDuty && p.nationalTeamDuty.active)` 추가, 선수 상세 모달에 `ntHistory` 최근 3건 요약 행 추가.

- [ ] **Step 2: Run full verification suite**

Run:
- `npm run build:check`
- `npm run sync-tests:check`
- `node tests/national-team-test.js`
- `node tests/gm-career-test.js`
- `node tests/hall-of-fame-test.js`
- `npm run verify:fast`

Expected: All PASS with zero errors.

- [ ] **Step 3: Commit**

```bash
git add index.html src/gm-ui.js
git commit -m "feat(national-team): add callup/result modals, roster badge, and player history UI"
```
