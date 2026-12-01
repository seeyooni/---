# 국가대표 차출 (WBC · 아시안게임 · 프리미어12 · 올림픽) & 병역 특례 설계 스펙

- **작성일**: 2026-12-01
- **트랙**: Architectural (서브프로젝트 2)
- **브랜치**: `feat/national-team`
- **목표**: 기존 1일짜리 국가대표 스텁(`src/gm-extensions.js:6625-6748`)을 **주요 국제대회 풀 라이프사이클(차출 통보·협조/거절 결정 → 시즌 중 실제 1군 이탈 → 대회 종료·활약상·피로/부상·병역 특례 연출)**로 확장하면서, 소규모 대회 간소화·결정론·18-모듈 계약·기존 자가진단 `04-H` 및 레거시 세이브와 100% 호환을 유지한다.

---

## 1. 대상 대회 및 규칙

### 1.1 주요 대회 (풀 플로우, `major: true`)
| 코드 | 대회명 | 시작연도 | 주기 | 개막일(`when`) | 기간(`days`) | 시즌 중(`inSeason`) | 병역 특례 조건(`militaryBenefitRule`) |
|---|---|---|---|---:|---:|:---:|---|
| `WBC` | 월드베이스볼클래식 | 2026 | 4년 | `03-12` | 14일 | X | 없음 |
| `ASIAD` | 아시안게임 | 2026 | 4년 | `09-25` | 14일 | O | **금메달(`CHAMPION`)** |
| `PREMIER12` | 프리미어12 | 2028 | 4년 | `11-08` | 12일 | X | 없음 |
| `OLYMPICS` | 올림픽 | 2028 | 4년 | `07-21` | 14일 | O | **동메달 이상(`CHAMPION`, `RUNNERUP`, `THIRD`)** |

### 1.2 소규모 대회 (간소화 유지, `major: false`)
- `APBC` (아시아프로야구챔피언십), `U23` (U-23 야구월드컵), `ASIA_CUP` (아시아야구선수권)
- 기존처럼 `when` 당일에 자동 실행 + 포상 포인트 지급 + 데일리 이벤트 1줄 출력. 차출 모달·시즌 이탈 없음.

### 1.3 기존 규약·호환 계약 유지
- `selectNationalTeamSquad(context, size = 24)` / `awardNationalTeamPoints(context, options)` 기존 시그니처와 동작은 100% 유지한다.
- 자가진단 `04-H. 국가대표 포상 포인트·병역혜택` (`src/gm-setup.js:5663-5688`)이 그대로 통과해야 한다.
- `awardNationalTeamPoints`는 `militaryBenefitRule: "MEDAL"` (올림픽 동메달 이상)과 기존 `militaryBenefit: true` (아시안게임 우승)를 모두 지원한다.
  - 병역 특례 수혜 시: `player.militaryStatus = "EXEMPT"` (및 `player.military.status = "EXEMPT"`), KBO 규약 제12조 ③에 따라 포상 포인트(`ntPoints`)는 0 지급.
  - 정규시즌 중 대회(`inSeason: true`)는 규약 제12조 ④에 따라 병역 특례 수혜자 포함 전원 `serviceDaysThisYear += t.days` 보상.

---

## 2. 데이터 모델 (세이브 100% 호환)

### 2.1 `context.nationalTeam` (lazy 초기화: `ensureNationalTeamState(context)`)
```js
context.nationalTeam = {
  pendingCallup: null, // D-7 ~ 개막 전까지 우리 구단 결정 대기
  // {
  //   key, label, year, startDate, endDate, days, inSeason, militaryBenefitRule,
  //   squadIds: string[],         // 전체 24명 ID
  //   userPlayers: [              // 우리 구단 차출 대상
  //     { playerId, name, pos, age, ovr, fatigue, injured, militaryStatus, decision: "ACCEPT" | "DECLINE", justified: boolean }
  //   ],
  //   decided: boolean
  // }
  activeTournament: null, // 개막일 ~ 종료일까지 진행 중인 주요 대회
  // {
  //   key, label, year, startDate, endDate, days, inSeason, militaryBenefitRule,
  //   squadIds: string[],
  //   userPlayerIds: string[],
  //   declinedIds: string[]
  // }
  history: [] // 최근 30건 보관 (연도, 대회, 성적, 대표팀 평균 OVR, 우리 팀 선수 활약/병역특례 요약)
};
```

### 2.2 `player.nationalTeamDuty` (선택 필드, 미존재 시 false 취급)
```js
player.nationalTeamDuty = {
  active: true,
  tournament: "ASIAD",
  label: "아시안게임",
  year: 2026,
  startDate: "2026-09-25",
  endDate: "2026-10-09"
};
```
- 선수는 `roster1G`에 그대로 남아 엔트리 정원·트레이드·세이브 무결성을 유지한다.
- **경기 출장 제외(4곳, 기존 `discipline.active` / `overseasDispatch.active`와 동일 패턴)**:
  1. `src/gm-match-sim.js` (`buildMatchLineup` `available` 술어)
  2. `src/gm-weekly-sim.js` (`fixPositionCoverage` `isAvailableBatter` 술어)
  3. `src/gm-extensions.js` (`preparePostseasonRotation` 가용 필터)
  4. `src/gm-ui.js` (유학연수 파견 풀 필터 + 1군 로스터 `[국대]` 뱃지 표시)

---

## 3. 3단계 라이프사이클 & 게임플레이 수치

### 3.1 ① 차출 통보 (대회 개막 D-7)
- `advanceDays`에서 매일 `processNationalTeamDay(context)`를 호출한다.
- 주요 대회 개막 7일 전(`addDaysISO(when, -7)`)에 `openNationalTeamCallup(context, key)` 실행:
  - `selectNationalTeamSquad(context, 24)`로 24명 선발(투수 12 · 타자 12, 징계/외국인/군복무 제외).
  - 우리 구단 선수가 1명 이상이면 `pendingCallup` 생성 + `NATIONAL_TEAM_CALLUP` 데일리 이벤트 발행.
  - 우리 구단 선수가 0명이면 `pendingCallup.decided = true` 상태로 두고 모달 없이 진행.
- **단장 결정 (`resolveNationalTeamCallup(context, decisionsByPlayerId)`)**:
  - 각 선수에 대해 `"ACCEPT"` (협조, 기본값) 또는 `"DECLINE"` (불참 요청) 선택.
  - **거절 시 처리**:
    - `selectNationalTeamSquad` 풀에서 타 구단 차순위 동일 투/타 선수로 자동 대체(중복 방지).
    - **정당한 사유 판정**: `(p.injury && p.injury.active) || (p.fatigue || 0) >= 65`.
    - **패널티**:
      - 정당한 사유: 해당 선수 사기 `-3` (여론/구단주 신뢰도 패널티 없음).
      - 건강한 주전 거절:
        - 선수 사기 `-12` (단, `militaryBenefitRule`이 있는 대회에서 `militaryStatus === "UNFULFILLED"` 선수는 병역 특례 기회 박탈로 사기 `-25`).
        - 언론/팬 여론(`context.pressMedia` 또는 `team.fanSentiment` / `gmCareer`): 구단주 신뢰도 `-2`, 팬 여론 `-4` (clamp).
        - `p.moraleReason` 갱신.
  - **헤드리스/자동진행 안전장치**: 개막일(`startDate`)이 되었는데 `pendingCallup`이 아직 미결정이면 전원 `"ACCEPT"`로 자동 확정 후 개막한다.

### 3.2 ② 대회 개막 & 진행 (`startDate` ~ `endDate`)
- `startDate` 도달 시 `startNationalTeamTournament(context)`:
  - `activeTournament` 활성화.
  - `inSeason === true`인 대회(`ASIAD`, `OLYMPICS`)는 `squadIds`에 속한 선수 전원 `player.nationalTeamDuty = { active: true, ... }` 설정.
  - 비시즌 대회(`WBC`, `PREMIER12`)는 정규시즌 경기 자체가 없으므로 `nationalTeamDuty`를 대회 기간 동안 표시용으로만 유지(또는 종료 시 해제).
  - `NATIONAL_TEAM_START` 데일리 이벤트 발행.

### 3.3 ③ 대회 종료 & 결과 리포트 (`endDate`)
- `endDate` 도달 시 `finishNationalTeamTournament(context)`:
  1. 모든 차출 선수 `player.nationalTeamDuty = null` 해제.
  2. **결정론적 성적 산정 (`FrontOffice.seededRoll`)**:
     - 대표팀 평균 OVR 계산(`avgOvr`). 기준 78 대비 편차에 따라 `roll`을 소폭 보정(`adj = clamp((avgOvr - 78) * 0.012, -0.08, 0.08)`, `effRoll = clamp(roll - adj, 0, 0.9999)`).
     - `effRoll < 0.15` → `CHAMPION`, `< 0.30` → `RUNNERUP`, `< 0.50` → `THIRD`/`SEMI`/`QUARTER`, `< 0.75` → `QUARTER`/`SEMI`/`PARTICIPATION`, 그 외 `PARTICIPATION`.
  3. **포인트 & 병역 특례 지급**:
     - `awardNationalTeamPoints` 호출 (`militaryBenefit` 및 `militaryBenefitRule` 전달).
     - 아시안게임 `CHAMPION`, 올림픽 `CHAMPION` / `RUNNERUP` / `THIRD` 시 미필 국내 선수 `militaryStatus = "EXEMPT"` 확정.
  4. **우리 구단 차출 선수별 후속 효과 (결정론적)**:
     - **활약 등급** (`seededRoll("NT_PERF|...")` + OVR 보정):
       - `MVP` (상위 12%, 우승/준우승 시 가산): 사기 `+12`, 구단 팬 여론 `+4`
       - `KEY` (상위 40%): 사기 `+7`, 구단 팬 여론 `+2`
       - `SOLID` (보통 35%): 사기 `+3`
       - `SLUMP` (하위 13%): 사기 `-4`
     - **병역 특례 확정 보너스**: 해당 선수 사기 추가 `+15`, `moraleReason = "[국가대표] 병역 특례 확정으로 최상의 사기"`.
     - **피로 누적**: `fatigue = clamp((p.fatigue || 0) + (pitcher ? 24 : 18), 0, 100)`.
     - **저확률 과부하 부상** (6%, 투수 8%): `seededRoll("NT_INJ|...")` < 임계값이고 기존 부상 없으면 경상(7~14일, `"대표팀 대회 피로 누적(경상)"`) 부여.
     - `p.ntHistory` 마지막 항목에 `performance` (`MVP`/`KEY`/`SOLID`/`SLUMP`)와 `injured` 기록.
  5. **구단/커리어 파급**:
     - 우승/메달 획득 시 `team.fanSentiment` 소폭 상승(`+3`~`+5`), 우리 구단 선수가 포함됐으면 GM 명성(`ctx.gmCareer.reputation`) `+2` (병역 특례 수혜자 배출 시 추가 `+2`).
  6. **히스토리 저장 & 이벤트 발행**:
     - `context.nationalTeam.history.unshift(report)` (최대 30건).
     - `NATIONAL_TEAM_TOURNAMENT` 데일리 이벤트 발행 (`report` 포함).

---

## 4. UI / UX 설계 (기존 `#gmModalBackdrop` 재사용)

1. **차출 통보 모달 (`openNationalTeamCallupModal`)**:
   - D-7에 우리 구단 차출 대상이 발생하면 자동 오픈 (다중 일자 진행 중 D-7을 지나면 D-7에서 정지해 모달 표시, 신인 드래프트 09-23 정지 패턴 재사용).
   - 상단 헤더: 대회명, 일정, 시즌 중 이탈 여부, 병역 특례 조건 배지.
   - 선수별 카드: 이름·포지션·나이·OVR·피로도·부상 여부·병역 상태(`미필` 강조) + **[협조] / [불참 요청]** 토글 버튼 + 선택에 따른 예상 영향 미리보기(정당한 사유 여부 표시).
   - 하단 **[결정 확정]** 버튼 클릭 시 `resolveNationalTeamCallup` 호출 → 토스트 + `renderAll()`.
   - 모달을 그냥 닫았을 경우 상단 전역 바(또는 브리핑 알림)에서 다시 열 수 있게 `renderNationalTeamBar()` 또는 `careerGlobalBar` 패턴과 동일한 경량 배너 제공.
2. **대회 결과 리포트 모달 (`openNationalTeamResultModal`)**:
   - 주요 대회 종료 이벤트(`NATIONAL_TEAM_TOURNAMENT` with `report.major`) 수신 시 자동 오픈.
   - 성적 배너 (우승/준우승/동메달/4강 등), 대표팀 평균 OVR, 우리 구단 차출 선수별 활약 등급·피로·부상·포인트·**병역 특례 확정 하이라이트 배지**.
3. **1군 로스터 & 선수 상세 모달 반영**:
   - `player.nationalTeamDuty && player.nationalTeamDuty.active`인 선수는 1군 로스터 이름 옆에 `[국대]` 뱃지 표시.
   - 선수 상세 모달(`openPlayerModal`)의 계약/이력 영역에 `player.ntHistory` 요약(최근 대회·성적·활약상·병역특례 여부) 표시.

---

## 5. 테스트 & 검증 계획

- **신규 단위/통합 테스트**: `tests/national-team-test.js`
  1. D-7 차출 통보 생성 및 우리 구단 미포함 시 자동 진행
  2. 차출 협조 시 시즌 중(`ASIAD`, `OLYMPICS`) `nationalTeamDuty.active` 활성화 및 `buildMatchLineup` 출장 제외 검증
  3. 차출 거절 시 대체 선수 선발 + 정당한 사유(피로 65+ / 부상) vs 건강한 주전 vs 미필 선수 병역 특례 대회 거절 패널티 차등 검증
  4. 아시안게임 금메달 병역 특례 + 올림픽 동메달(`THIRD`) 병역 특례 + 올림픽 4위/참가 미적용 검증
  5. 대회 종료 시 `nationalTeamDuty` 해제, 피로 누적, 활약상, `ntHistory`, `context.nationalTeam.history`, `serviceDaysThisYear` 보상 검증
  6. 헤드리스 `advanceDays` 자동 확정(미결정 상태로 개막일 통과 시 자동 협조 후 정상 종료) 및 결정론(동일 시드 동일 결과) 검증
  7. 레거시 세이브(`context.nationalTeam === undefined`) 호환 검증
- **기존 회귀 검증**:
  - `npm run build:check`
  - `npm run sync-tests:check`
  - `npm run verify:fast` (자가진단 `04-H` 포함)
  - `node tests/gm-career-test.js`, `node tests/hall-of-fame-test.js`
