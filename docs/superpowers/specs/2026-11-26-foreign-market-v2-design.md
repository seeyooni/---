# 외국인 선수 스카우팅·교체 시장 v2 설계 스펙

- **작성일**: 2026-11-26
- **접근 방식**: 안 A — 기존 모듈 직접 확장 (`gm-offseason.js`, `gm-setup.js`, `gm-match-sim.js`, `gm-schema.js`, `gm-ui.js`)
- **목표**: 해외 풀 스카우팅(안개 → 단계 공개), 신규 영입 멀티라운드 협상(바이아웃·인센티브·경쟁 구단), KBO 적응 리스크·KBO 경력직 재유입·시즌 중 교체 판단을 하나의 일관된 GM 루프로 통합한다.

---

## 1. 불변식 및 제약 조건

1. `context.npbPool.length === 300` (`selfCheck` 불변식) 유지 — KBO 경력직 재유입 및 영입/보충 시 풀 정원 유지.
2. `injury6WeekEventFired > 0` (`runWiringAudit1000` 배선감사) 및 6주 부상 대체 외국인 시스템 무훼손.
3. 외국인 3인 합산 캡(`getForeignCapLimit` = $400만 + 재계약 연차 보너스, 환율 1,350원) 및 아시아쿼터 1인 슬롯 준수.
4. 구세이브 하위호환: `foreignProfile`, `foreignNegotiations`, `scoutStage` 등이 없는 세이브도 지연 보강(`ensureForeignProfile`)으로 정상 동작.
5. 기존 `GM.Offseason.signNpbFreeAgent`·`processForeignPlayerContracts` 호출 시그니처와 AI 자동 영입 경로 유지.
6. 국내 선수의 `lgAdaptMul` 1군 적응 공식 100% 불변.
7. UI 출력은 모두 `esc()` 이스케이프 준수 및 `uicheck` 6케이스(AA/aria) 통과.

---

## 2. 데이터 모델 & 해외 풀 프로파일링

### 2.1 `player.foreignProfile` (지연 보강: `ensureForeignProfile(player)`)

`npbPool` 및 보유 외국인(아시아쿼터 제외)에 대해 `foreignProfile`이 없으면 선수 `id` 기반 결정론적 해시로 생성한다.

| 필드 | 값 / 범위 | 설명 |
|---|---|---|
| `leagueTier` | `"MLB_OPT"` \| `"AAA"` \| `"NPB"` \| `"CPBL_LATIN"` \| `"KBO_VET"` | 출신 리그 구분 (`origin`/OVR/국적 기반 배정, 방출 재유입 시 `"KBO_VET"`) |
| `contractStatus` | `"FA"` \| `"MINOR_OPT"` \| `"NPB_UNDER_CONTRACT"` | 원소속 계약 상태 |
| `buyoutRate` | `0` (`FA`), `0.10~0.18` (`MINOR_OPT`), `0.22~0.35` (`NPB_UNDER_CONTRACT`) | 연봉 대비 원소속팀 이적료/바이아웃 비율 |
| `adaptTrait` | `"PROVEN"` \| `"FAST"` \| `"NORMAL"` \| `"SLOW"` \| `"RISK"` | KBO 리그 적응 성향 (`KBO_VET`는 무조건 `"PROVEN"`) |
| `durabilityGrade` | `"A"` \| `"B"` \| `"C"` | 내구성 등급 (`iron`·나이 기반) |
| `agentStyle` | `"MONEY"` \| `"INCENTIVE"` \| `"STAGE"` | 에이전트 협상 성향 |
| `competingClub` | `string \| null` | 경쟁 입찰 구단명 (상위 후보 OVR 78+ 또는 해시 확률) |
| `kboVeteranYears` | `number` (`>= 0`) | KBO 경력 연수 (`KBO_VET`일 때 `>= 1`) |

### 2.2 단계별 스카우팅 안개 (`scoutStage`: `0 | 1 | 2`)

기존 `context.foreignScoutRequests[playerId]` 단일 슬롯 구조를 그대로 확장한다.

- **0단계 (`scoutStage = 0`, 미조사)**:
  - 공개: 이름, 포지션, 나이, 국적, `leagueTier`, 넓은 OVR 범위(`±7~9`).
  - 안개(`???`): `contractStatus`/`buyoutRate` 정확치, `durabilityGrade`, `adaptTrait`, `agentStyle`, `competingClub`.
- **1단계 (`scoutStage = 1`, 현장 리포트 · 3일 파견, `PRECISE`)**:
  - 추가 공개: OVR 범위(`±3~4`), `contractStatus` 및 예상 바이아웃 구간, `durabilityGrade`.
  - 스카우트 본부(`scoutHq` Lv3+: -1일, Lv5: -2일, 최소 1일) 단축 연동.
- **2단계 (`scoutStage = 2`, 정밀 실사 · 7일 파견, `DEEP`)**:
  - 추가 공개: OVR 범위(`±1~2`), `adaptTrait`, `agentStyle`, `competingClub`.
- **예외**: `KBO_VET` 선수는 KBO 실적 기록이 있으므로 최초부터 `adaptTrait = "PROVEN"` 및 `contractStatus = "FA"`가 공개된다.

### 2.3 KBO 경력직(`KBO_VET`) 풀 재유입

- `releaseForeignPlayer` (`src/gm-setup.js`) 또는 오프시즌 외국인 재계약 불발(`processForeignPlayerContracts`)로 방출된 외국인(아시아쿼터 제외, `age <= 36`, 은퇴 제외)은 `registerKboVeteranToPool(context, player)`를 통해 `npbPool`에 재편입한다.
- 재편입 시 `teamId = null`, `foreignProfile.leagueTier = "KBO_VET"`, `contractStatus = "FA"`, `buyoutRate = 0`, `adaptTrait = "PROVEN"`, `kboVeteranYears = Math.max(1, ...)`, `injury` 유지/초기화 정리.
- `npbPool.length === 300` 유지를 위해 풀 내 최하위 미계약 비-`KBO_VET` 후보 1명을 제거한 뒤 삽입한다(이미 풀에 있으면 중복 삽입 방지).

---

## 3. 신규 영입 멀티라운드 협상 & 바이아웃

### 3.1 협상 세션 (`context.foreignNegotiations[playerId]`)

- **API (`src/gm-offseason.js`, `GM.Offseason` 노출)**:
  - `startForeignNegotiation(context, teamId, candidateId)` → 세션 생성/조회 (쿨다운 중인 선수는 차단 및 잔여일 반환)
  - `submitForeignNegotiationOffer(context, teamId, candidateId, { salaryManwon, incentiveManwon, buyoutManwon })` → 라운드 평가·역제안·타결/결렬 처리
  - `getForeignNegotiationState(context, candidateId)` → 현재 세션 상태 반환
- **세션 필드**:
  - `playerId`, `teamId`, `round` (`0~3`), `maxRounds: 3`, `status` (`"OPEN"` | `"COUNTER"` | `"SIGNED"` | `"WALKOUT"`), `cooldownUntil` (ISO 날짜, 결렬 시 +30일)
  - `askSalary`, `askIncentive`, `askBuyout` (초기 요구 조건: 후보 가치 + 경쟁 구단 프리미엄 `+10~18%` 반영)
  - `history`: `Array<{ round, offer, response, note }>`

### 3.2 평가 및 타결 규칙

1. **사전 검증**:
   - 보장 연봉 최소 `30,000`만원(3억), 인센티브 `0 ~ Math.round(salary * 0.30)`.
   - 외국인 3인 합산 캡 검증: `capUsed + salary + incentive + buyout <= capLimit` (초과 시 `ok: false`, 잔여 캡 안내).
   - 예산 검증: `team.getAvailableBudget() >= buyout` (부족 시 `ok: false`).
   - 외국인 슬롯 검증: 기존 3인 제한(투수 최대 2 / 타자 최대 1, 단 기존 슬롯 비어있을 때 영입).
2. **바이아웃 승인 판정**:
   - `askBuyout === 0` (`FA`): 즉시 승인.
   - `buyout >= askBuyout`: 즉시 승인.
   - `buyout >= askBuyout * 0.85`: `(buyout / askBuyout - 0.80) / 0.20` 확률(또는 결정론적 rng)로 승인, 미승인 시 원소속팀 바이아웃 거절 사유로 역제안.
   - `buyout < askBuyout * 0.85`: 원소속팀 거절.
3. **에이전트 총가치 평가**:
   - 인센티브 인정 가중치: `INCENTIVE` 성향 `0.85`, `NORMAL/STAGE` `0.65`, `MONEY` `0.45`.
   - `STAGE` 성향은 구단 승률 `>= 0.500`이면 요구치 `-5%` 완화, `< 0.420`이면 `+5%` 가산.
   - `effectiveValue = salary + incentive * incWeight`.
   - `targetValue = askSalary + askIncentive * incWeight` (단 `NEGOTIATOR` 단장 특성 시 `-5%`).
4. **결과 분기**:
   - **타결 (`SIGNED`)**: 바이아웃 승인 & `effectiveValue >= targetValue` → `npbPool`에서 제거(단 `selfCheck` 호환을 위해 `npbPool` 보충 또는 기존 `signNpbFreeAgent`와 동일한 풀 처리), 예산에서 `buyout` 차감, `player.salary = salary`, `player.foreignIncentive = incentive`, `player.foreignAcquiredFee = buyout + incentive`, `player.joinDate = addDays(today, leagueTier === "KBO_VET" ? 5 : 10)`, `team.enlistPlayer(player)`.
   - **역제안 (`COUNTER`)**: `effectiveValue >= targetValue * 0.88`이고 `round < maxRounds` → 라운드 소모, 요구액 소폭 양보(`-2~3%`) 및 구체적 피드백 반환.
   - **결렬 (`WALKOUT`)**: `effectiveValue < targetValue * 0.88` 또는 `round >= maxRounds` → `cooldownUntil = addDays(today, 30)`. 경쟁 구단(`competingClub`)이 있고 `round >= 2` 결렬 시 타 구단 선점 처리 가능.

### 3.3 기존 `signNpbFreeAgent` & AI 영입 연동

- `signNpbFreeAgent` 및 `processForeignPlayerContracts`의 고정 `0.25` 바이아웃 계산을 `ensureForeignProfile(candidate).buyoutRate`로 통일한다.

---

## 4. KBO 적응 리스크 & 시즌 중 교체 판단

### 4.1 차등 적응 곡선 (`src/gm-match-sim.js › lgAdaptMul`)

국내 선수(`nationality === "KOR"`)는 기존 공식(`50 PA / 30 IP`, `0.82 / 0.80`)을 100% 그대로 유지한다.
외국인 선수(`nationality !== "KOR" && !isAsianQuarter`)는 `foreignProfile.adaptTrait`에 따라 차등 적용한다:

| `adaptTrait` | 타자 기준 PA | 투수 기준 IP | 적응 중 배율 | 적응 완료 후 배율 |
|---|---:|---:|---:|---:|
| `PROVEN` | 0 | 0 | `1.00` | `1.00` |
| `FAST` | 25 | 15 | `0.90` | `1.00` |
| `NORMAL` | 50 | 30 | `0.84` | `1.00` |
| `SLOW` | 90 | 50 | `0.78` | `1.00` |
| `RISK` | 120 | 65 | `0.74` | `0.94` |

### 4.2 적응 진행도 & 교체 시그널 헬퍼 (`getForeignAdaptationStatus(player)`)

- 반환: `{ trait, label, currentExp, threshold, adapted, adaptMul, replaceSignal, replaceReason }`
- `replaceSignal`:
  - `"URGENT"`: 6주+ 부상 중이거나(기존 6주 대체 연동) `adaptTrait === "RISK"`이면서 40PA/25IP 이상 출전 후 WAR `< 0.2`.
  - `"WATCH"`: 60PA/35IP 이상 출전 후 WAR `< 0.5` 또는 `SLOW` 적응 중 성적 부진.
  - `"OK"`: 정상.

---

## 5. UI 통합 (`src/gm-ui.js`)

1. **보유 외국인 카드 확장**:
   - 적응 진행도 배지(`적응 완료` / `적응 중 32/50 PA`) 및 교체 시그널 배지(`교체 검토` / `부진 주의`).
   - 잔여 외국인 3인 합산 캡 요약 1줄.
2. **해외 후보 필터 바**:
   - 포지션(`전체 / 투수 / 타자`), 리그 티어(`전체 / MLB·AAA / NPB / 대만·중남미 / KBO 경력직`), 체크박스(`FA · 바이아웃 0원만`).
   - 스카우트 단계 배지(`미조사` / `현장(3일)` / `정밀(7일)`) + 안개(`???`) vs 공개 정보 표시.
3. **신규 외국인 멀티라운드 협상 모달**:
   - 후보 행의 **`협상 시작`** 버튼으로 오픈 (`STATE.foreignNegModalPlayerId`).
   - 연봉 / 인센티브 / 바이아웃 입력 + 프리셋 버튼(`요구액 맞추기`, `인센티브 비중 높이기`), 실시간 캡 합산/잔여 예산 표시, 라운드 히스토리 및 에이전트 대사.
   - 모든 동적 문자열은 `esc()` 처리, 접근성 레이블/대비(`uicheck`) 준수.

---

## 6. 검증 계획

1. **단위 테스트 (`tests/foreign-market-v2-test.js`)**:
   - T1: `ensureForeignProfile` 결정론적 생성 + 리그/바이아웃/성향 분포 + `npbPool.length === 300`
   - T2: 0→1→2단계 스카우팅 안개 해제(OVR 오차 축소 + 바이아웃/내구성/적응 성향 단계 공개)
   - T3: 멀티라운드 협상(FA 0% 바이아웃, 유상 바이아웃 거절/승인, 인센티브 성향 반영, 역제안→타결, 결렬 30일 쿨다운, 외국인 캡 초과 차단)
   - T4: KBO 경력직(`KBO_VET`) 방출→풀 재유입(`length === 300` 유지) & `PROVEN` 즉시 적응
   - T5: `lgAdaptMul` 외국인 5종 성향 기간·배율 + 국내 선수 공식 무변화
   - T6: 구세이브 하위호환(`foreignProfile`·`foreignNegotiations` 미존재 컨텍스트)
2. **통합 검증**:
   - `npm run build` · `npm run sync-tests` · `npm run build:check` · `npm run sync-tests:check`
   - `npm run verify:fast` (필수 3종 PASS)
   - 기존 단위 테스트(`released-market-test.js`, `incentive-options-test.js`, `injury-fatigue-rest-test.js`, `soak-i01-i03-test.js`) 회귀 확인
   - `uicheck` 6케이스 확인
