# 구장 리모델링 · 구단 시설 & MLB 포스팅 v2 설계 스펙

- **작성일**: 2026-12-01
- **브랜치**: `feat/stadium-posting-v2`
- **목표**: 기존 구장·시설 v1(4대 시설 Lv.1~5 + 펜스 프리셋 3종)과 MLB 포스팅 v1(단일 오퍼 즉시 승인/불허)의 하위 호환성을 100% 유지하면서, **장기(1~4년) 구장 대형 프로젝트 & 파크팩터 시각화**와 **30일 다구단 MLB 입찰전 & 해외 활약 근황 아카이브**를 추가한다.

---

## 1. 아키텍처 & 모듈 경계

- **접근안 A (22개 모듈 유지)**:
  - 도메인 로직은 기존 시설·구장·포스팅을 단일 소유한 `src/gm-extensions.js` (`KBO_GM.Extensions`)에 확장 배치한다.
  - 경제 연동은 `src/gm-economy.js`에서 `getTeamFacilityEffects(team).premiumWeeklyRevenue` 1필드만 주간 수익에 가산한다(미완공 시 `0`).
  - 일일 진행 훅은 `src/gm-setup.js` (`advanceDays`)에서 `advanceStadiumProjects(context)`, `advanceActivePostings(context)`를 호출하고, 연도 전환/시즌 결산 시 `updateMLBAlumniSeasons(context)`를 호출한다.
  - UI는 `src/gm-ui-facilities.js` (구장 대형 프로젝트 패널 + 파크팩터 3축 시각화), `src/gm-ui.js` (오프시즌 30일 포스팅 입찰전 보드 + MLB 근황 아카이브 + 클릭 위임 + 완공/타결 `Fx.reveal` + `ECHO_TARGET` 딥링크), `index.html` (CSS 반응형 규칙)에 배치한다.
- **불변 제약**:
  - 외부 런타임 의존성 0, classic `<script src="src/gm-*.js">` 22모듈 유지.
  - `src/gm-match-sim.js` 경기 승패 수식 불변 (기존 `team.park` 파크팩터와 `getTeamFacilityEffects` 경로만 활용).
  - 모든 신규 확률/입찰/근황 계산은 결정론적 해시 난수(`seededRoll`, `KBO_GM.Events.seededRoll` 또는 동일 FNV-1a 로컬 헬퍼)를 사용해 메인 RNG 스트림을 오염시키지 않는다.
  - 구세이브 100% 무손실 하위 호환 (`ensureStadiumProjects`, `ensurePostingState`).
  - 모든 동적 문자열은 `esc()` 또는 `textContent`로 이스케이프, 반응형 `1440×900` / `768×1024` / `375×812` 가로 오버플로우 `0px`.

---

## 2. 구장 대형 프로젝트 & 파크팩터 시각화 (Stadium & Facilities v2)

### 2.1 데이터 모델 (`team.stadiumProjects`)
`ensureStadiumProjects(team)`:
```js
team.stadiumProjects = {
  completed: [], // 완료된 projectKey 문자열 배열 (중복 없음)
  active: null   // { projectKey, label, startDate, endDate, totalDays, costManwon } | null
};
```
- 구세이브에 `team.stadiumProjects`가 없으면 자동 생성한다.
- 기존 `team.park && team.park.dome === true`인 구단(예: 고척돔)은 `completed`에 `"DOME_ROOF"`를 기본 포함해 중복 착공을 방지한다.
- 기존 4대 시설(`rehabCenter`, `biomechLab`, `scoutHq`, `stadium`) Lv.1~5 즉시 업그레이드 및 `PARK_REMODEL_PRESETS` 3종 즉시 개조는 그대로 유지한다.

### 2.2 4대 대형 프로젝트 사양 (`STADIUM_PROJECTS`)
| key | 이름 | 비용 (만원) | 공사 기간 | 완공 영구 효과 | 완공 일회성 효과 |
|---|---|---:|---:|---|---|
| `DOME_ROOF` | 개폐식 돔 지붕 증축 | `600000` (60억) | `1460`일 (4년) | `park.dome = true`, 수용인원 `+6%` (`capacityMul += 0.06`), 관중률 `+2.5%p` | 팬심 `+8`, 구단주 신임 `+5` |
| `FUTURES_ACADEMY` | 전용 퓨처스 아카데미 | `400000` (40억) | `1095`일 (3년) | 2군 TP `+15%` (`tpBonusMul *= 1.15`), 구속 교정 `+5%p` | 구단주 신임 `+4` |
| `SKYBOX_LOUNGE` | 프리미엄 VIP 스카이박스 | `350000` (35억) | `730`일 (2년) | 주간 프리미엄 수익 `+9000`만원/주(시즌 약 +21.6억), 관중률 `+1.8%p` | 팬심 `+5` |
| `HYBRID_TURF_LED` | 하이브리드 잔디 & LED 조명 | `250000` (25억) | `365`일 (1년) | 부상 위험 `-8%` (`injuryRiskMul *= 0.92`), 관중률 `+1.0%p` | 팬심 `+3` |

### 2.3 API & 라이프사이클
- `startStadiumProject(context, teamId, projectKey)`:
  - 검증: 유효한 `projectKey`, 미완공, `active === null` (동시 1건 제한), `team.getAvailableBudget() >= spec.costManwon`.
  - 적용: 예산 차감(`team.budget = clamp(numOr(team.budget, 3000000) - cost, -7500000, 10000000)`), `startDate = context.currentDate`, `endDate = addDaysISO(startDate, spec.durationDays)`로 `active` 등록.
- `advanceStadiumProjects(context)`:
  - `gm-setup.js` `advanceDays`에서 매일 호출(경량: `active`가 있는 구단만 날짜 비교).
  - `String(context.currentDate) >= String(active.endDate)` 도달 시:
    - `completed`에 `active.projectKey` 추가, `active = null`.
    - `DOME_ROOF`면 `team.park.dome = true`.
    - 일회성 팬심/신임 적용(`numOr` + `clamp(..., 0, 100)`).
    - 반환 배열에 `{ teamId, teamName, projectKey, label, date, summary }` 추가 → `gm-setup.js`가 `dailyEvents`에 `type: "STADIUM_PROJECT_COMPLETED"`로 발행.
- `getTeamFacilityEffects(team)` 확장:
  - 기존 4대 시설 효과에 `completed` 프로젝트 보너스를 합산하여 반환:
    - `stadiumCapacityMul`, `stadiumOccupancyBonus`, `injuryRiskMul`, `tpBonusMul`, `veloBoostChance`, `premiumWeeklyRevenue` (신규, 기본 `0`), `completedProjects` (배열).
- `src/gm-economy.js` 연동:
  - 주간 수익 정산에서 `facEff.premiumWeeklyRevenue`가 양수일 때 구장/광고 수익에 가산(`weeklyFinance.stadiumPremium` 기록).

### 2.4 UI (`src/gm-ui-facilities.js`)
- **파크팩터 3축 시각화**: `#parkRemodelBox` 상단에 현재 홈구장명, 돔 배지(`돔 구장` / `야외 구장`), `홈런(HR) · 장타(XBH) · 안타(HIT)` 파크팩터 바(`0.80 ~ 1.25` 스케일, `1.00` 기준선)를 표시한다.
- **구장 대형 프로젝트 패널**:
  - `active`가 있으면 진행률 바(`경과일 / 전체일 %`, 잔여 연·개월/일, 완공 예정일 `YYYY-MM-DD`)를 상단에 표시한다.
  - 4종 프로젝트 카드에 비용·공사 기간(1~4년)·영구 효과·상태 버튼(`완공 완료` / `공사 진행 중` / `착공 투자 (XX억)` — 다른 공사 진행 중이면 비활성 안내)을 표시한다.

---

## 3. MLB 포스팅 v2 (30일 다구단 입찰전 & 해외 근황 아카이브)

### 3.1 데이터 모델 (`context.activePostings`, `context.postingHistory`)
`ensurePostingState(context)`:
- `context.activePostings`: 진행 중인 30일 포스팅 배열 (구세이브는 `[]`).
- `context.postingHistory`: 기존 배열 유지하되 v2 체결 기록에 `mlbContractTotalM`, `biddersCount`, `bidders`, `mlbSeasons: []` 필드를 포함한다.
- **하위 호환**: 기존 `executeMLBPosting(context, teamId, playerId, decision)`는 AI 구단(`runAIPostingDecisions`) 및 기존 테스트와의 호환성을 위해 그대로 유지한다.

### 3.2 30일 다구단 입찰전 API
- `startMLBPosting(context, teamId, playerId)`:
  - `getMLBPostingCandidates(context, teamId)`에 해당 선수가 있고, `activePostings`에 동일 `playerId`가 진행 중이 아닌지 검증.
  - `seededRoll`로 `MLB_DESTINATION_TEAMS` 중 **2~4개 구단** 선정(중복 없음). 각 구단은 선수 `estContractM`(기존 누진 계산 기준)의 `0.85 ~ 1.22` 범위에서 초기 입찰가와 최대 상한을 보유.
  - `activePostings`에 등록:
    ```js
    {
      id: `POST_${year}_${playerId}`,
      year, teamId, teamName, playerId, playerName, pos, type, age, trueOvr, war,
      startDate, deadlineDate: addDaysISO(startDate, 30),
      status: "BIDDING",
      round: 0, // 0(개시) -> 1(10일차) -> 2(20일차) -> 3(30일차 결산)
      suitors: [{ team, bidM, maxM }],
      leadingTeam, currentBidM, estFeeEok,
      log: [{ date: startDate, text: "..." }]
    }
    ```
  - 후보 목록 `getMLBPostingCandidates`는 이미 `activePostings`에서 진행 중인 선수를 제외해 중복 공시를 막는다.
- `advanceActivePostings(context)`:
  - `gm-setup.js` `advanceDays`에서 매일 호출.
  - 경과일 계산(`diffDays(startDate, currentDate)`):
    - `>= 10` && `round < 1`: 1차 중간 입찰 라운드 실행 (`round = 1`), 구단별 입찰가 상향·선두 교체·로그 추가, `MLB_POSTING_UPDATE` 이벤트 발행.
    - `>= 20` && `round < 2`: 최종 스퍼트 라운드 실행 (`round = 2`), `MLB_POSTING_UPDATE` 이벤트 발행.
    - `currentDate >= deadlineDate` (또는 연도 전환 시 강제 결산): `settleMLBPosting(context, posting)` 호출.
- `settleMLBPosting(context, posting)`:
  - 선수가 로스터에서 이미 사라진 경우 안전 종료.
  - **타결 확률**: `trueOvr >= 92 ? 0.95 : 0.88`. `seededRoll(`${year}:post:sign:${playerId}`) < signProb`이면 **타결**, 아니면 **협상 결렬**.
  - **타결 시**:
    - 최종 보장 총액 `finalContractM = posting.currentBidM` 기준으로 실제 누진 포스팅 이적료(20% / 17.5% / 15%, `$1M = 13억`) 계산.
    - 선수를 `MLB_POSTED` 처리(`postingPool`·`releasedPool` 아카이브, 비FA 계약 해지, 구단 예산 40% 유입 규약 동일 적용).
    - `postingHistory`에 `mlbContractTotalM`, `postingFeeManwon`, `postingFeeEok`, `biddersCount`, `mlbSeasons: []` 저장.
    - `MLB_POSTING_SIGNED` 이벤트 반환.
  - **협상 결렬 시**:
    - 선수는 원소속 구단에 잔류, `player.postingRejectedYear = posting.year`, `player.morale = clamp(numOr(player.morale, 65) - 6, 0, 100)`.
    - `MLB_POSTING_FAILED` 이벤트 반환.

### 3.3 진출 선수 연도별 MLB 활약 근황 (`updateMLBAlumniSeasons`)
- 호출 시점: `gm-setup.js` 시즌 종료/연도 전환(`currentYear`가 포스팅 연도보다 클 때, 연 1회 멱등 — `entry.mlbSeasons.some(s => s.year === seasonYear)` 가드).
- 대상: `context.postingHistory` 중 `1 <= seasonYear - entry.year <= 8`인 선수.
- `seededRoll` 기반 결정론 생성:
  - 타자: `avg`, `hr`, `ops`, `war` + 하이라이트(`MLB 올스타 선정` / `실버슬러거 후보` / `빅리그 주전 안착` / `트리플A·플래툰 조정`).
  - 투수: `w`, `l`, `era`, `ip`, `war` + 하이라이트(`사이영상 득표` / `MLB 올스타 선정` / `선발 로테이션 안착` / `불펜 핵심` / `트리플A 조정`).
  - `entry.mlbSeasons.push({ year: seasonYear, team: entry.mlbTeam, summary, highlight, war })`.

### 3.4 UI (`src/gm-ui.js`)
- 오프시즌 › 포스팅 패널:
  1. **진행 중 30일 입찰전 보드**: 유저 구단(및 리그)의 `activePostings`가 있으면 D-N일 카운트다운, 선두 MLB 구단, 현재 최고 보장액(`$XXM`), 예상 포스팅 이적료(`+XX.X억`), 참여 구단 칩, 입찰 타임라인 로그를 표시한다.
  2. **포스팅 후보 카드**: 기존 `승인` 버튼을 **"포스팅 공시 (30일 입찰전)"**(`data-start-mlb-posting`)으로 업그레이드하고, `잔류 설득 (불허)`(`data-exec-mlb-posting` `REJECT`)은 유지한다.
  3. **역대 MLB 포스팅 & 해외 근황 아카이브**: `postingHistory`를 카드 리스트로 표시하며, 각 진출 선수의 최종 계약 규모·이적료와 함께 연도별 `mlbSeasons` 성적·하이라이트 배지를 보여준다.
- `ECHO_TARGET` 딥링크:
  - `STADIUM_PROJECT_COMPLETED`: `{ tab: "facilities" }`
  - `MLB_POSTING_UPDATE`, `MLB_POSTING_SIGNED`, `MLB_POSTING_FAILED`: `{ tab: "offseason", sub: "posting" }`
- `Fx.reveal` 연동:
  - `STADIUM_PROJECT_COMPLETED` 및 유저 구단 `MLB_POSTING_SIGNED` 발생 시 축하 연출 카드 표시.

---

## 4. 테스트 및 검증 계획
- 신규 테스트 스위트 `tests/stadium-posting-v2-test.js`:
  1. `ensureStadiumProjects` 구세이브 호환 & 기존 돔 구단(`park.dome === true`) 기본 완공 처리.
  2. `startStadiumProject` 동시 1건 제한·예산 부족·중복 완공 차단 & `advanceStadiumProjects` 1~4년 완공일 도달 시 `completed` 전환·효과 합산(`getTeamFacilityEffects`)·`premiumWeeklyRevenue` 경제 반영.
  3. `startMLBPosting` 2~4개 MLB 구단 생성(결정론), 중복 공시 차단, `advanceActivePostings` 10/20일 라운드 입찰 상승, 30일차 타결(누진 이적료·40% 예산·`MLB_POSTED`) 및 결렬(잔류·사기 -6) 분기 검증.
  4. `updateMLBAlumniSeasons` 연 1회 멱등성·결정론·1~8년차 MLB 근황 생성 검증.
  5. `advanceDays` 통합 테스트(공사 완공 이벤트 & 포스팅 30일 경과 자동 결산).
- 기존 전체 테스트 회귀 (`tests/ui-modules-test.js`, `tests/rivalry-allstar-test.js`, `tests/game-fx-test.js`, `tests/press-conference-test.js`, `tests/gm-career-test.js`, `tests/hall-of-fame-test.js`, `tests/national-team-test.js`), `npm run build:check`, `npm run sync-tests:check`, 그리고 Playwright 3뷰포트(`1440×900`, `768×1024`, `375×812`) 0px 오버플로우·0 콘솔 에러 검증.
