# 외국인 선수 스카우팅·교체 시장 v2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 기존 외국인 선수 시스템에 해외 풀 프로파일링·단계별 스카우팅 안개·신규 영입 멀티라운드 협상(바이아웃·인센티브·경쟁 구단)·KBO 차등 적응 곡선·KBO 경력직 재유입·UI 필터/모달을 통합 구현한다.

**Architecture:** 새 모듈을 신설하지 않고 기존 5개 파일(`gm-offseason.js`, `gm-setup.js`, `gm-match-sim.js`, `gm-ui.js`, `gm-schema.js`)을 책임 경계에 맞춰 확장한다. 해외 프로필은 `ensureForeignProfile(player)`로 지연 보강해 구세이브와 100% 호환하고, 스카우팅 단계는 기존 `scoutProgress`·`foreignScoutRequests`를 그대로 활용해 중복 상태를 피한다.

**Tech Stack:** Vanilla JS (UMD/IIFE `KBO_GM` 네임스페이스), Node.js ESM 테스트 러너(`node --input-type=module` / `tests/*.js`), `tools/build.mjs`, `tools/sync-tests.mjs`, `tools/verify.mjs`.

**Spec:** `docs/superpowers/specs/2026-11-26-foreign-market-v2-design.md`

## Global Constraints

- `context.npbPool.length === 300` (`selfCheck` 불변식) 유지.
- `injury6WeekEventFired > 0` (`runWiringAudit1000`) 및 6주 부상 대체 외국인 무훼손.
- 외국인 3인 합산 캡(`getForeignCapLimit` = $400만 + 보유 연차 보너스, 환율 1,350원) 및 아시아쿼터 1인 슬롯 준수.
- 구세이브 하위호환: `foreignProfile`, `foreignNegotiations` 미존재 컨텍스트에서도 예외 없이 동작.
- 기존 `GM.Offseason.signNpbFreeAgent`·`processForeignPlayerContracts` 시그니처 및 AI 자동 영입 경로 유지.
- 국내 선수(`nationality === "KOR"`)의 `lgAdaptMul` 공식 100% 불변.
- UI 출력은 모두 `esc()` 이스케이프 준수 및 `uicheck` 6케이스 통과.

## Review Focus

1. **외국인 3인 슬롯/포지션 한도 초과 영입 시도**: 이미 외국인 투수 2명 보유 중 신규 외국인 투수와 타결 시 `submitForeignNegotiationOffer`가 사전 차단하고 `npbPool`·예산을 건드리지 않아야 한다 → Task 2 테스트 T3에 고정.
2. **외국인 3인 합산 캡 초과 제안**: `capUsed + salary + incentive + buyout > capLimit` 제안은 라운드 소모 없이 `ok: false`로 차단되어야 한다 → Task 2 테스트 T3에 고정.
3. **결렬 후 30일 쿨다운 중 재협상 시도**: `WALKOUT` 후 `currentDate < cooldownUntil`이면 `startForeignNegotiation`이 `ok: false`와 잔여일 안내를 반환하고, 30일 경과 후 재개 가능해야 한다 → Task 2 테스트 T3에 고정.
4. **방출된 외국인 `KBO_VET` 재유입 시 `npbPool.length === 300` 초과 또는 중복 삽입**: 36세 초과/아시아쿼터 선수는 재유입 제외, 정상 재유입 시 `npbPool.length === 300` 유지 및 중복 ID 방지 → Task 3 테스트 T4에 고정.
5. **구세이브 로드(프로필/협상 맵 누락) + 국내 선수 적응 곡선 무변화**: `foreignProfile` 없는 외국인 객체와 국내 신인 선수가 `lgAdaptMul`·`getForeignCandidateView`·`startForeignNegotiation`에서 예외 없이 기대값을 반환해야 한다 → Task 4 테스트 T5·T6에 고정.

---

### Task 1: 해외 풀 프로파일링 & 단계별 스카우팅 안개 (`src/gm-offseason.js`)

**Files:**
- Modify: `src/gm-offseason.js:3185-3225` (프로필 보강·단계별 스카우팅 뷰·후보 필터링)
- Create: `tests/foreign-market-v2-test.js`

**Interfaces:**
- Consumes: `context.npbPool`, `player.scoutProgress`, `player.scoutError`, `player.origin`, `player.nationality`, `player.iron`, `player.age`
- Produces (exported on `GM.Offseason`):
  - `ensureForeignProfile(player): ForeignProfile`
  - `getForeignScoutStage(player): 0 | 1 | 2`
  - `getForeignCandidateView(context, playerOrId): CandidateView | null`
  - `getRecommendedForeignCandidates(context, roleFilter, count, options)` (기존 호출 100% 호환 + `options: { leagueTier?, faOnly? }`)

- [ ] **Step 1: Write failing tests T1, T2 in `tests/foreign-market-v2-test.js`**

```js
// T1: ensureForeignProfile 결정론적 생성 + 리그/바이아웃/성향 유효값 + npbPool.length === 300
// T2: getForeignScoutStage / getForeignCandidateView 0→1→2단계 안개 해제 검증
//   - stage 0 (scoutProgress < 35): buyoutKnown === false, durability === "???", adaptTraitKnown === false, agentStyle === "???"
//   - stage 1 (35 <= scoutProgress < 65): buyoutKnown === true, durability in ["A","B","C"], adaptTraitKnown === false
//   - stage 2 (scoutProgress >= 65): adaptTraitKnown === true, agentStyle in ["MONEY","INCENTIVE","STAGE"]
//   - KBO_VET는 stage 0이어도 adaptTrait === "PROVEN", contractStatus === "FA", buyoutRate === 0 공개
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/foreign-market-v2-test.js`
Expected: FAIL (`ensureForeignProfile is not a function`)

- [ ] **Step 3: Implement `ensureForeignProfile`, `getForeignScoutStage`, `getForeignCandidateView` and filter support in `src/gm-offseason.js`**

- ID 해시 기반 결정론적 생성:
  - `leagueTier`: `"MLB_OPT"` | `"AAA"` | `"NPB"` | `"CPBL_LATIN"` | `"KBO_VET"`
  - `contractStatus` & `buyoutRate`: `"FA"` (`0`), `"MINOR_OPT"` (`0.10~0.18`), `"NPB_UNDER_CONTRACT"` (`0.22~0.35`)
  - `adaptTrait`: `"PROVEN"` (only `KBO_VET`), `"FAST"` (~22%), `"NORMAL"` (~45%), `"SLOW"` (~21%), `"RISK"` (~12%)
  - `durabilityGrade`: `iron`이면 `"A"`, `age >= 33`이면 `"B"/"C"`, 그 외 `"A"/"B"`
  - `agentStyle`: `"MONEY"` | `"INCENTIVE"` | `"STAGE"`
  - `competingClub`: OVR 78+ 또는 해시 확률로 `UPPER_LEAGUE_SUITORS` 또는 타 KBO 구단명 지정
- `getForeignScoutStage(player)`: `scoutProgress >= 65 ? 2 : scoutProgress >= 35 ? 1 : 0`.
- `getForeignCandidateView(context, playerOrId)`: `scoutStage`에 따라 안개(`???`) vs 공개 필드 반환 (`KBO_VET`는 `PROVEN`/`FA` 즉시 공개).
- `getRecommendedForeignCandidates(context, roleFilter, count, options)`에 `leagueTier`, `faOnly` 선택 필터 추가하고 `GM.Offseason` 반환 객체에 신규 함수 export.

- [ ] **Step 4: Run test to verify T1, T2 pass**

Run: `node --check src/gm-offseason.js && node tests/foreign-market-v2-test.js`
Expected: PASS T1, PASS T2

- [ ] **Step 5: Commit**

Commit `src/gm-offseason.js` and `tests/foreign-market-v2-test.js`.

---

### Task 2: 신규 외국인 멀티라운드 협상 & 차등 바이아웃 (`src/gm-offseason.js`)

**Files:**
- Modify: `src/gm-offseason.js:3370-3440`, `3700-3730`
- Modify: `tests/foreign-market-v2-test.js`

**Interfaces:**
- Consumes: `ensureForeignProfile`, `getForeignCapLimit`, `getForeignCapUsed`, `team.getAvailableBudget`, `team.enlistPlayer`
- Produces (exported on `GM.Offseason`):
  - `startForeignNegotiation(context, teamId, candidateId): { ok, session?, reason?, cooldownDaysLeft? }`
  - `getForeignNegotiationState(context, candidateId): Session | null`
  - `submitForeignNegotiationOffer(context, teamId, candidateId, { salaryManwon, incentiveManwon, buyoutManwon }, options?): { ok, outcome?, session?, player?, reason? }`

- [ ] **Step 1: Add failing test T3 to `tests/foreign-market-v2-test.js`**

Assert:
- FA 후보(`buyoutRate === 0`)는 `buyoutManwon: 0`으로 타결 가능
- 유상 바이아웃 후보(`askBuyout > 0`)는 바이아웃 `< 85%` 제시 시 원소속팀 거절(`COUNTER`)
- `INCENTIVE` 성향 에이전트는 인센티브 가중치 `0.85`가 `MONEY` (`0.45`)보다 높게 평가됨
- 요구치의 88~99% 제시 시 `COUNTER`(라운드 +1, 요구액 소폭 하향) → 다음 라운드 상향 제시 시 `SIGNED` (`npbPool` 제거, 예산에서 바이아웃 차감, `joinDate` 설정, 팀 로스터 합류)
- 외국인 3인 합산 캡 초과 또는 외국인 투수 2인/타자 1인 슬롯 초과 시 라운드 소모 없이 `ok: false` 차단
- 88% 미만 제시 또는 3라운드 소진 시 `WALKOUT` + `cooldownUntil`(+30일) 설정, 쿨다운 중 `startForeignNegotiation`은 `ok: false`, 30일 경과 후 재협상 허용

- [ ] **Step 2: Run test to verify T3 fails**

Run: `node tests/foreign-market-v2-test.js`
Expected: FAIL T3

- [ ] **Step 3: Implement multi-round negotiation & unified `buyoutRate` in `src/gm-offseason.js`**

- `context.foreignNegotiations` 맵 관리 (`startForeignNegotiation`, `getForeignNegotiationState`, `submitForeignNegotiationOffer`).
- 사전 검증: 최소 연봉 `30000`, 인센티브 `0 ~ 30%`, 외국인 슬롯(투수 최대 2 / 타자 최대 1 / 총 3인), 외국인 캡(`getForeignCapUsed + salary + incentive + buyout <= getForeignCapLimit`), 여유 예산(`>= buyout`).
- 바이아웃 판정 + 에이전트 성향별 총가치(`INCENTIVE: 0.85`, `STAGE: 0.65`, `MONEY: 0.45`, `NEGOTIATOR` 단장 `-5%`) 평가.
- `signNpbFreeAgent` 및 `processForeignPlayerContracts`의 고정 `0.25` 바이아웃을 `ensureForeignProfile(candidate).buyoutRate`로 통일.
- 신규 함수 3종 `GM.Offseason` export.

- [ ] **Step 4: Run test to verify T1~T3 pass**

Run: `node --check src/gm-offseason.js && node tests/foreign-market-v2-test.js`
Expected: PASS T1, T2, T3

- [ ] **Step 5: Commit**

Commit `src/gm-offseason.js` and `tests/foreign-market-v2-test.js`.

---

### Task 3: KBO 경력직(`KBO_VET`) 풀 재유입 (`src/gm-setup.js`, `src/gm-offseason.js`)

**Files:**
- Modify: `src/gm-setup.js:1408-1458` (`releaseForeignPlayer` + `registerKboVeteranToPool`)
- Modify: `src/gm-offseason.js` (오프시즌 방출 외국인 재유입 연결)
- Modify: `tests/foreign-market-v2-test.js`

**Interfaces:**
- Consumes: `GM.Offseason.ensureForeignProfile`
- Produces (exported on `GM.Setup`):
  - `registerKboVeteranToPool(context, player): { ok, added, replacedId? }`

- [ ] **Step 1: Add failing test T4 to `tests/foreign-market-v2-test.js`**

Assert:
- `releaseForeignPlayer`로 36세 이하 외국인(비아시아쿼터)을 방출하면 `npbPool`에 `leagueTier === "KBO_VET"`, `contractStatus === "FA"`, `buyoutRate === 0`, `adaptTrait === "PROVEN"`으로 편입됨
- 편입 후에도 `ctx.npbPool.length === 300` 불변식 유지 & 중복 삽입 방지
- 37세 이상 또는 아시아쿼터 선수는 `npbPool`에 `KBO_VET`로 재유입되지 않음

- [ ] **Step 2: Run test to verify T4 fails**

Run: `node tests/foreign-market-v2-test.js`
Expected: FAIL T4

- [ ] **Step 3: Implement `registerKboVeteranToPool` and wire into `releaseForeignPlayer` & offseason release**

- `src/gm-setup.js`: `registerKboVeteranToPool(context, player)` 구현:
  - 조건: `player && player.nationality !== "KOR" && !player.isAsianQuarter && (player.age || 30) <= 36`
  - 이미 `npbPool`에 같은 `id`가 있으면 스킵.
  - `npbPool.length >= 300`이면 비-`KBO_VET` 중 최저 OVR 1명을 제거해 300명 정원 유지.
  - `player.foreignProfile`을 `{ ...profile, leagueTier: "KBO_VET", contractStatus: "FA", buyoutRate: 0, adaptTrait: "PROVEN", kboVeteranYears: Math.max(1, (profile.kboVeteranYears || 0) + 1) }`로 갱신하고 `scoutProgress = Math.max(40, player.scoutProgress || 40)` 설정 후 풀에 삽입.
- `releaseForeignPlayer`에서 방출 아카이브 기록 후 `registerKboVeteranToPool(context, target)` 호출.
- `GM.Setup`에 `registerKboVeteranToPool` export.

- [ ] **Step 4: Run test to verify T1~T4 pass**

Run: `node --check src/gm-setup.js && node tests/foreign-market-v2-test.js`
Expected: PASS T1~T4

- [ ] **Step 5: Commit**

Commit `src/gm-setup.js`, `src/gm-offseason.js`, `tests/foreign-market-v2-test.js`.

---

### Task 4: KBO 차등 적응 곡선 & 시즌 중 교체 시그널 (`src/gm-match-sim.js`, `src/gm-offseason.js`)

**Files:**
- Modify: `src/gm-match-sim.js:185-205` (`lgAdaptMul`)
- Modify: `src/gm-offseason.js` (`getForeignAdaptationStatus`)
- Modify: `tests/foreign-market-v2-test.js`

**Interfaces:**
- Consumes: `player.foreignProfile.adaptTrait`, `player.rec`, `player.career`, `player.injury`, `player.getWar()`
- Produces:
  - `GM.lgAdaptMul(player, role)` (existing internal + exported for testability)
  - `GM.Offseason.getForeignAdaptationStatus(player): { trait, label, currentExp, threshold, adapted, adaptMul, replaceSignal, replaceReason }`

- [ ] **Step 1: Add failing tests T5, T6 to `tests/foreign-market-v2-test.js`**

Assert:
- T5: 외국인 타자/투수의 5종 `adaptTrait` (`PROVEN`: 1.00, `FAST`: 25PA/15IP 0.90→1.00, `NORMAL`: 50PA/30IP 0.84→1.00, `SLOW`: 90PA/50IP 0.78→1.00, `RISK`: 120PA/65IP 0.74→0.94) 검증 + 국내 신인 선수는 기존 `50PA/30IP`, `0.82/0.80` 그대로 불변
- T5b: `getForeignAdaptationStatus`의 `replaceSignal` (`URGENT` / `WATCH` / `OK`) 검증
- T6: `foreignProfile`·`foreignNegotiations`가 삭제된 구세이브 컨텍스트에서 `getRecommendedForeignCandidates`, `getForeignCandidateView`, `startForeignNegotiation`, `lgAdaptMul`, `getForeignAdaptationStatus` 전부 예외 없이 정상 동작

- [ ] **Step 2: Run test to verify T5, T6 fail**

Run: `node tests/foreign-market-v2-test.js`
Expected: FAIL T5, T6

- [ ] **Step 3: Implement differentiated `lgAdaptMul` and `getForeignAdaptationStatus`**

- `src/gm-match-sim.js`: `lgAdaptMul(player, role)`에서 `player.nationality && player.nationality !== "KOR" && !player.isAsianQuarter`인 경우 스펙 표의 5종 임계치·배율 적용(미보강 시 `ensureForeignProfile` 폴백), 국내 선수는 기존 로직 100% 유지. `lgAdaptMul`도 `KBO_GM` 반환 객체에 노출.
- `src/gm-offseason.js`: `getForeignAdaptationStatus(player)` 구현 및 export.

- [ ] **Step 4: Run test to verify T1~T6 all pass**

Run: `node --check src/gm-match-sim.js && node --check src/gm-offseason.js && node tests/foreign-market-v2-test.js`
Expected: ALL PASS (T1~T6)

- [ ] **Step 5: Commit**

Commit `src/gm-match-sim.js`, `src/gm-offseason.js`, `tests/foreign-market-v2-test.js`.

---

### Task 5: 외국인 시장 v2 UI 통합 (`src/gm-ui.js`) & 전체 검증

**Files:**
- Modify: `src/gm-ui.js:5220-5395` (보유 외국인 적응/교체 시그널, 해외 후보 필터 바·단계별 안개 컬럼, 멀티라운드 협상 모달)
- Modify: `src/gm-ui.js` (이벤트 핸들러: 필터 변경, 협상 모달 오픈/제출/닫기, 프리셋 버튼)

**Interfaces:**
- Consumes: `GM.Offseason.getForeignCandidateView`, `GM.Offseason.getForeignAdaptationStatus`, `GM.Offseason.startForeignNegotiation`, `GM.Offseason.submitForeignNegotiationOffer`, `GM.Offseason.getForeignCapLimit`, `GM.Offseason.getForeignCapUsed`
- Produces: 외국인 시장 서브패널 UI 및 멀티라운드 협상 모달

- [ ] **Step 1: Extend foreign market panel & add negotiation modal in `src/gm-ui.js`**

- `STATE`에 `foreignPoolFilter: { role: "ALL", tier: "ALL", faOnly: false }`, `foreignNegModalPlayerId: null` 추가.
- 보유 외국인 카드: `getForeignAdaptationStatus(fp)` 기반 적응 진행도 배지 + 교체 시그널(`URGENT`/`WATCH`) 표시.
- 해외 후보 테이블 상단 필터 바: 포지션(`전체/투수/타자`) · 리그 티어(`전체/MLB_OPT/AAA/NPB/CPBL_LATIN/KBO_VET`) · `FA(바이아웃 0원)만` 체크박스.
- 후보 행: 스카우트 단계 배지(`미조사/현장/정밀`) · 공개/안개(`???`) 바이아웃/내구성/적응 성향 요약 · **`협상 시작`** 버튼(`data-foreign-neg-open`).
- 멀티라운드 협상 모달: 연봉·인센티브·바이아웃 입력, 프리셋 버튼(`요구액 맞추기`, `인센티브 활용`), 실시간 외국인 캡/예산 검산, 라운드 히스토리. 모든 동적 문자열 `esc()` 처리.

- [ ] **Step 2: Syntax check, build, sync-tests, and run full verification suite**

Run:
```powershell
node --check src/gm-ui.js
npm run build
npm run sync-tests
npm run build:check
npm run sync-tests:check
node tests/foreign-market-v2-test.js
node tests/released-market-test.js
node tests/incentive-options-test.js
node tests/injury-fatigue-rest-test.js
node tests/soak-i01-i03-test.js
```
Expected: All syntax checks, build/sync checks, and unit tests PASS.

- [ ] **Step 3: Run `npm run verify:fast` and `uicheck` 6-case check**

Run: `npm run verify:fast` (필수 스위트 3종 PASS 확인) and Playwright `uicheck` 확인.

- [ ] **Step 4: Commit UI & build artifacts**

Commit `src/gm-ui.js`, `dist/kbo-gm.html`, `tests/verify.html`.
