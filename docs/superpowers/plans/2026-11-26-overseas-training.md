# 일본 연수 · 호주리그(ABL) · 미국 드라이브라인 유학연수 신청 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 일본(NPB 교육리그)·호주(ABL)·미국(드라이브라인) 3개 해외 유학연수 프로그램(비시즌 4명 + 시즌 중 2군/육성군 단기 3명)과 감독·코치 추천 + 단장 확정 시스템을 구현한다.

**Architecture:** 기존 `src/gm-spring-camp.js`(`KBO_GM.SpringCamp`)에 프로그램 카탈로그·추천 엔진·신청/취소·정산 로직을 응집시키고, `src/gm-match-sim.js`에 파견 중 출전 게이트 및 `overseasAdaptCredit` 연동, `src/gm-setup.js`에 1군 콜업 차단 및 `advanceDays` 일일 귀국 정산 훅을 연결하며, `index.html`과 `src/gm-ui.js`에 비시즌(`#offPanel_camp`)·시즌 중(`#tab_roster2g`) UI를 통합한다.

**Tech Stack:** Vanilla JS (UMD/IIFE `KBO_GM` 네임스페이스, 의존성 0), Node.js `node:assert` 단위 테스트 (`tests/_lib.js`의 `loadGM()`), `npm run build` / `npm run sync-tests` / `npm run verify:fast`.

**Spec:** `docs/superpowers/specs/2026-11-26-overseas-training-design.md`

## Global Constraints

- 한국어 UI 카피 유지, 모든 동적 문자열에 `esc()` XSS 이스케이프 적용.
- 구세이브 100% 하위호환 (`context.overseasTraining` 지연 초기화, `player.overseasDispatch` / `player.overseasAdaptCredit` 미존재 시 무예외).
- 기존 불변식 무훼손 (`npbPool.length === 300`, `roster1G/2G/Dev` 인원 정합성, `lgAdaptMul` 기존 국내 선수 공식 불변).
- 의존성 0, 모듈 로드 순서(18개) 무변경.

## Review Focus

1. **시즌 중 파견 선수의 경기 출전 및 1군 콜업 차단**: `overseasDispatch.active === true`인 선수가 `buildMatchLineup`에 포함되거나 `movePlayerEntryWithForeignRule`로 1군 콜업되지 않아야 함 (Task 3 테스트로 고정).
2. **정원·예산·기간 경계 초과 차단**: 비시즌 4명 / 시즌 중 3명 초과, 여유 예산 부족, 9월 이후 시즌 중 파견, 외국인·부상·징계·군복무 선수 신청 시 무부작용 차단 (Task 2, Task 3 테스트로 고정).
3. **비시즌 신청 취소 시 100% 환불 및 중복 신청 방지**: 같은 선수 중복 신청 차단 및 정산 전 취소 시 차감된 예산 정확히 환불 (Task 2 테스트로 고정).
4. **시즌 전환 시 미귀국 파견 강제 정산**: `finalizeOffseasonAndStartSeason` 호출 시 잔여 `activeDispatches`가 남아 다음 시즌 내내 `overseasDispatch.active`로 묶이는 버그 방지 (Task 3 테스트로 고정).
5. **호주 ABL 조기 적응 크레딧과 국내 기존 공식 무변화**: `overseasAdaptCredit`이 없는 일반 국내 선수의 `lgAdaptMul`은 기존(50PA/30IP, 0.82/0.80)과 100% 동일하고, ABL 수료 선수만 크레딧이 합산되어야 함 (Task 2 테스트로 고정).

---

### Task 1: 프로그램 카탈로그 · 상태 지연 초기화 · 감독·코치 추천 엔진

**Files:**
- Modify: `src/gm-spring-camp.js`
- Create: `tests/overseas-training-test.js`

**Interfaces:**
- Consumes: `context.getTeam(teamId)`, `team.getAllPlayers()`, `player.focusTrain`, `player.getTrueOvr()`, `player.st`, `player.pitches`, `player.career`, `player.rec`
- Produces:
  - `KBO_GM.SpringCamp.OVERSEAS_PROGRAMS` (`JAPAN_NPB`, `AUSTRALIA_ABL`, `USA_DRIVELINE`)
  - `KBO_GM.SpringCamp.ensureOverseasState(context)`
  - `KBO_GM.SpringCamp.getOverseasRecommendations(context, teamId, mode = "OFFSEASON", limit = 4)` → `Array<{ playerId, name, pos, type, age, status, focusTrain, programId, programName, cost, score, rationale }>`

- [ ] **Step 1: 실패 테스트 작성 (`T1` 감독·코치 추천 엔진)**
  - `tests/overseas-training-test.js` 생성.
  - `T1`: `OVERSEAS_PROGRAMS` 3종 존재 및 비용 검증(비시즌 3000/5000/8000, 시즌중 2100/3500/5600), `focusTrain` 지정 선수가 추천 1순위 포함, 외국인/부상/징계 선수 제외, `mode === "MIDSEASON"` 시 1군(`1GUN`) 선수 제외 및 2군/육성군만 추천, 모든 추천 항목에 `programId`·`rationale`·`cost` 존재 확인.
- [ ] **Step 2: 테스트 실행해 실패 확인**
  - Run: `node tests/overseas-training-test.js`
  - Expected: FAIL (`OVERSEAS_PROGRAMS` / `getOverseasRecommendations` undefined)
- [ ] **Step 3: `src/gm-spring-camp.js`에 카탈로그·상태 초기화·추천 엔진 구현 및 export**
  - `OVERSEAS_PROGRAMS`, `ensureOverseasState`, `getOverseasRecommendations` 구현 후 모듈 return 객체에 노출.
- [ ] **Step 4: 문법 검사 및 테스트 통과 확인**
  - Run: `node --check src/gm-spring-camp.js && node tests/overseas-training-test.js`
  - Expected: `T1` PASS
- [ ] **Step 5: 커밋**
  - `feat(overseas): 해외 유학연수 3종 카탈로그 및 감독·코치 추천 엔진 구현`

---

### Task 2: 비시즌 유학연수 신청·취소·원클릭 채택 & 스프링캠프 자동 정산 + ABL 적응 크레딧 연동

**Files:**
- Modify: `src/gm-spring-camp.js`
- Modify: `src/gm-match-sim.js` (`lgAdaptMul`)
- Modify: `tests/overseas-training-test.js`

**Interfaces:**
- Consumes: `ensureOverseasState`, `getOverseasRecommendations`, `OVERSEAS_PROGRAMS`, `LEARNABLE_PITCHES`
- Produces:
  - `KBO_GM.SpringCamp.applyOverseasTraining(context, teamId, playerId, programId, options = {})` → `{ ok, entry?, reason?, cost? }`
  - `KBO_GM.SpringCamp.cancelOverseasTraining(context, teamId, playerId)` → `{ ok, refunded?, reason? }`
  - `KBO_GM.SpringCamp.applyRecommendedOverseasPlan(context, teamId, mode = "OFFSEASON")` → `{ ok, applied, skipped, totalCost, reason? }`
  - `KBO_GM.SpringCamp.settleOffseasonOverseasTraining(context, options = {})` → `{ settledCount, results, summary }` (and auto-called inside `runSpringCamp`)

- [ ] **Step 1: 실패 테스트 작성 (`T2` 비시즌 신청·취소·4명 한도·원클릭 채택·정산 + `lgAdaptMul` ABL 연동)**
  - `tests/overseas-training-test.js`에 `T2` 추가:
    - 신청 시 예산 차감, 중복 신청 차단, 취소 시 100% 환불, 5번째 신청(4명 한도 초과) 차단, 예산 부족 차단.
    - `applyRecommendedOverseasPlan` 원클릭 일괄 신청 검증.
    - 3개 프로그램(`JAPAN_NPB`, `AUSTRALIA_ABL`, `USA_DRIVELINE`) 신청 후 `runSpringCamp(ctx, { rng: () => 0.99 })` 실행 → `campRep.overseasReport.settledCount >= 3`, 호주 수료 선수의 `overseasAdaptCredit.pa >= 25` (또는 `ip >= 15`) 및 `GM.lgAdaptMul` 조기 적응 반영, 일반 국내 선수 `lgAdaptMul` 불변 검증.
- [ ] **Step 2: 테스트 실행해 실패 확인**
  - Run: `node tests/overseas-training-test.js`
  - Expected: `T2` FAIL
- [ ] **Step 3: `src/gm-spring-camp.js` 및 `src/gm-match-sim.js` 구현**
  - `applyOverseasTraining`, `cancelOverseasTraining`, `applyRecommendedOverseasPlan`, `settleOffseasonOverseasTraining`, 내부 공용 정산 헬퍼 `settleSingleOverseasEntry` 구현.
  - `runSpringCamp` 말미에 `const overseasReport = settleOffseasonOverseasTraining(context, { rng });` 연동 및 반환 객체에 `overseasReport` 포함.
  - `src/gm-match-sim.js` `lgAdaptMul` 국내 선수 분기에 `overseasAdaptCredit` 합산 2줄 추가.
- [ ] **Step 4: 문법 검사 및 테스트 통과 확인**
  - Run: `node --check src/gm-spring-camp.js && node --check src/gm-match-sim.js && node tests/overseas-training-test.js`
  - Expected: `T1`, `T2` PASS
- [ ] **Step 5: 커밋**
  - `feat(overseas): 비시즌 유학연수 신청·취소·원클릭 채택 및 스프링캠프 자동 정산 구현`

---

### Task 3: 시즌 중 단기 파견(6주·최대 3명) · 출전/콜업 차단 · 일일 자동 귀국 & 시즌 전환 안전망

**Files:**
- Modify: `src/gm-spring-camp.js` (`applyOverseasTraining` `MIDSEASON` 분기, `processDailyOverseasReturns`, `finalizeOffseasonAndStartSeason` 안전망)
- Modify: `src/gm-match-sim.js` (`buildMatchLineup` 1줄 게이트)
- Modify: `src/gm-setup.js` (`movePlayerEntryWithForeignRule` 콜업 차단 + `advanceDays` 일일 귀국 훅)
- Modify: `tests/overseas-training-test.js`

**Interfaces:**
- Consumes: `settleSingleOverseasEntry`, `ensureOverseasState`, `GM.Offseason.addDaysToDate` (또는 ISO 날짜 +42일 유틸)
- Produces:
  - `KBO_GM.SpringCamp.processDailyOverseasReturns(context, options = {})` → `{ returnedCount, results }`

- [ ] **Step 1: 실패 테스트 작성 (`T3` 시즌 중 파견·출전/콜업 차단·42일 자동 귀국, `T4` 시즌 전환 안전망 & 구세이브 하위호환)**
  - `T3`: 5월 중 2군/육성군 선수 3명 `MIDSEASON` 파견 성공, 1군 선수 파견 차단, 4번째 파견 차단, 9월 날짜 파견 차단; 파견 중 `player.overseasDispatch.active === true`, `buildMatchLineup` 제외, `movePlayerEntryWithForeignRule(..., "1GUN")` 차단; `advanceDays(ctx, 42)` 진행 후 자동 귀국 정산 및 `overseasDispatch === null`, `roster2G`/`rosterDev` 소속 유지 확인.
  - `T4`: 미귀국 파견이 남은 상태에서 `finalizeOffseasonAndStartSeason` 호출 시 강제 귀국 정산 및 `overseasDispatch === null`; `delete ctx.overseasTraining` 구세이브 상태에서 추천/신청/귀국 체크 무예외 동작 확인.
- [ ] **Step 2: 테스트 실행해 실패 확인**
  - Run: `node tests/overseas-training-test.js`
  - Expected: `T3`, `T4` FAIL
- [ ] **Step 3: `src/gm-spring-camp.js`, `src/gm-match-sim.js`, `src/gm-setup.js` 구현**
  - `applyOverseasTraining`에서 `mode === "MIDSEASON"` 지원(4~8월, 2군/육성군 전용, 시즌 3명 한도, 70% 비용, 42일 귀국 예정일, `player.overseasDispatch` 설정).
  - `processDailyOverseasReturns(context, { forceAll, rng })` 구현 및 `finalizeOffseasonAndStartSeason` 시작부 강제 정산 호출.
  - `gm-match-sim.js` `buildMatchLineup`에 `!(p.overseasDispatch && p.overseasDispatch.active)` 추가.
  - `gm-setup.js` `movePlayerEntryWithForeignRule`에 파견 중 1군 콜업 차단, `advanceDays` 일일 루프에 `processDailyOverseasReturns` 호출 및 `OVERSEAS_RETURN` 일일 이벤트 추가.
- [ ] **Step 4: 문법 검사 및 테스트 통과 확인**
  - Run: `node --check src/gm-spring-camp.js && node --check src/gm-match-sim.js && node --check src/gm-setup.js && node tests/overseas-training-test.js`
  - Expected: `T1`~`T4` ALL PASS
- [ ] **Step 5: 커밋**
  - `feat(overseas): 시즌 중 2군·육성군 단기 파견(6주·3명), 출전/콜업 차단 및 자동 귀국 구현`

---

### Task 4: UI 통합 (비시즌 `#offPanel_camp` + 시즌 중 `#tab_roster2g`) · 빌드 · 전체 검증

**Files:**
- Modify: `index.html` (`#offseasonOverseasBox`, `#midseasonOverseasBox` 컨테이너 추가)
- Modify: `src/gm-ui.js` (렌더 함수 `renderOverseasTrainingPanel`, 클릭 이벤트 위임, `renderCampSubPanel` & `renderRosterTab` 연동)
- Rebuild: `dist/kbo-gm.html`, `tests/verify.html`

**Interfaces:**
- Consumes: `GM.SpringCamp.OVERSEAS_PROGRAMS`, `ensureOverseasState`, `getOverseasRecommendations`, `applyOverseasTraining`, `cancelOverseasTraining`, `applyRecommendedOverseasPlan`
- Produces: 비시즌·시즌 중 해외 유학연수 신청/추천안 원클릭 채택/직접 지정/취소/정산 결과 UI

- [ ] **Step 1: `index.html`에 컨테이너 2곳 추가**
  - `#offPanel_camp`의 `#campResultReport` 위에 `<div id="offseasonOverseasBox" style="margin-top:14px"></div>`.
  - `#tab_roster2g` (2군·육성 탭 영역) 하단에 `<div id="midseasonOverseasBox" style="margin-top:14px"></div>`.
- [ ] **Step 2: `src/gm-ui.js`에 통합 렌더러 및 이벤트 위임 구현**
  - `renderOverseasBox(containerId, mode)` 공용 렌더러 작성: 프로그램 3종 카드, 감독·코치 추천 명단(사유+비용) + `data-overseas-apply-rec` 원클릭 버튼, 단장 직접 지정 셀렉트(선수·프로그램) + `data-overseas-apply-manual` 버튼, 현재 신청/파견 현황(비시즌 취소 `data-overseas-cancel` / 시즌 중 귀국 D-day), 최근 정산 결과 리포트. 모든 동적 문자열에 `esc()` 적용.
  - `renderCampSubPanel`에서 `renderOverseasBox("offseasonOverseasBox", "OFFSEASON")` 호출, 2군·육성 화면 렌더 시 `renderOverseasBox("midseasonOverseasBox", "MIDSEASON")` 호출.
  - `document` 클릭 위임에 `data-overseas-apply-rec`, `data-overseas-apply-manual`, `data-overseas-cancel` 핸들러 추가.
- [ ] **Step 3: 빌드·동기화 및 전체 테스트 실행**
  - Run: `node --check src/gm-ui.js && npm run build && npm run sync-tests && npm run build:check && npm run sync-tests:check && node tests/overseas-training-test.js && node tests/foreign-market-v2-test.js && node tests/soak-i01-i03-test.js`
  - Expected: ALL PASS
- [ ] **Step 4: `npm run verify:fast` 및 독립 브랜치 코드 리뷰 실행**
  - Run: `npm run verify:fast` (필수 스위트 3종 PASS 확인)
- [ ] **Step 5: 커밋**
  - `feat(overseas): 일본·호주·미국 유학연수 비시즌/시즌 중 UI 통합 및 빌드`
