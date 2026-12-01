# 라이벌전 · 올스타전 v2 설계 스펙

- **날짜**: 2026-12-01
- **브랜치**: `feat/rivalry-allstar`
- **목표**: 시즌 중반과 주간 경기의 서사·몰입감을 높이는 **라이벌전(고정 KBO 더비 + 동적 라이벌)** 및 **올스타전 v2(드림 vs 나눔 실제 구단 편성 · 팬 투표/감독 추천 · 홈런 더비 · 결과/MVP 모달 및 보상)** 구현.

---

## 1. 아키텍처 & 전역 제약

### 1.1 신규 모듈: `src/gm-events.js` (`KBO_GM.Events`)
- 클래식 IIFE `(function (root, factory) { ... })` 형식, 외부 런타임 의존성 0.
- 로드 순서 (`index.html`): `src/gm-legacy.js` 이후, `src/gm-frontoffice.js` 이전 (또는 `gm-frontoffice.js` 직후·`gm-setup.js` 이전).
  - 확정 위치: `src/gm-legacy.js` 다음, `src/gm-frontoffice.js` 앞 — 이렇게 두면 `gm-frontoffice.js`의 `buildAllStarGame` 위임과 `gm-weekly-sim.js`·`gm-setup.js` 호출이 모두 안전하게 `KBO_GM.Events`를 참조할 수 있다.
- 모듈 수: `21 → 22` (`index.html`, `tools/build.mjs`, `tools/sync-tests.mjs` 동기화).
- Node 헤드리스 로더들은 이미 `startsWith("gm-ui")` 스킵 방식을 쓰므로 `src/gm-events.js`는 자동으로 Node 테스트 환경에서도 로드된다.

### 1.2 전역 제약
- **경기 승패 시뮬레이션(`src/gm-match-sim.js`) 불변**: 라이벌전과 올스타전은 경기 승률/득점 계산에 개입하지 않으며, 프런트 지표(입장수익/예산·팬심·구단주 신임·선수 사기·개인 수상/통산 기록·뉴스/FX)에만 영향을 준다. 장기 밸런스·소크 테스트 100% 보존.
- **결정론**: 올스타전 선발·홈런 더비·경기 스코어·MVP는 연도 시드(`seededRoll`) 기반 결정론으로 산출해 메인 RNG 스트림을 오염시키지 않는다.
- **구세이브 100% 하위 호환**: `ensureEventState(context)`로 `context.rivalryState`, `context.allStarHistory` 및 선수 `allStarCount` 누락 필드를 안전하게 보정한다.
- **보안 & 반응형**: 모든 동적 UI 문자열은 `esc()` 이스케이프를 거치며, 신규 모달·배지·전적 카드는 1440×900 / 768×1024 / 375×812 뷰포트에서 가로 오버플로우 0px를 유지한다.

---

## 2. 라이벌전 (Rivalry Series) 설계

### 2.1 고정 KBO 더비 매핑 (10개 구단 전원 포함)
`FIXED_RIVALRIES` 상수 배열 (양방향 대칭 조회, `pairKey = [a, b].sort().join("_")`):

| pairKey | 구단 A | 구단 B | 더비명 | 강도 |
|---|---|---|---|---|
| `DOO_LG` | `LG` (서울 쌍둥이즈) | `DOO` (잠실 판다즈) | 잠실 더비 | `HIGH` |
| `KIA_SAM` | `KIA` (광주 고양이즈) | `SAM` (대구 표범즈) | 영호남 달빛 시리즈 | `HIGH` |
| `LOT_NC` | `LOT` (부산 갈매기즈) | `NC` (창원 도마뱀즈) | 낙동강 더비 | `HIGH` |
| `LOT_SAM` | `SAM` (대구 표범즈) | `LOT` (부산 갈매기즈) | 클래식 시리즈 | `MID` |
| `LG_LOT` | `LG` (서울 쌍둥이즈) | `LOT` (부산 갈매기즈) | 엘롯라시코 | `MID` |
| `KT_SSG` | `SSG` (인천 물범즈) | `KT` (수원 도깨비즈) | 수도권·경인 더비 | `MID` |
| `HAN_KIA` | `HAN` (대전 송골매즈) | `KIA` (광주 고양이즈) | 충청·호남 더비 | `MID` |
| `KIW_LG` | `KIW` (고척 용사즈) | `LG` (서울 쌍둥이즈) | 서서울·고척 더비 | `MID` |
| `KT_NC` | `NC` (창원 도마뱀즈) | `KT` (수원 도깨비즈) | 신흥 라이벌전 | `MID` |
| `KIW_SSG` | `KIW` (고척 용사즈) | `SSG` (인천 물범즈) | 고척·인천 더비 | `MID` |

### 2.2 동적 라이벌 규칙
`getRivalryInfo(context, teamIdA, teamIdB)`가 고정 더비와 동적 라이벌을 합산해 `{ isRivalry, pairKey, name, intensity, tags }` 반환:
1. **한국시리즈 리매치 (`KS_REMATCH`)**:
   - 직전 시즌 한국시리즈 대진(`context.rivalryState.lastKsPair = [champId, runnerUpId]`)과 일치하면 `HIGH` 강도 + `한국시리즈 리매치` 태그 부여.
   - 기존 고정 더비가 있으면 `"잠실 더비 · KS 리매치"` 형태로 병기.
   - `gm-setup.js`의 포스트시즌 한국시리즈 종료 지점에서 `KBO_GM.Events.recordKoreanSeriesMatchup(context, champId, runnerUpId)`를 호출해 기록.
2. **후반기 선두 쟁탈전 (`PENNANT_RACE`)**:
   - `context.currentWeek >= 15`이고, 현재 순위 1위와 2위 구단의 승차가 `2.5`경기 이하일 때 두 구단 간 맞대결에 `HIGH` 강도 + `선두 쟁탈 라이벌전` 태그 부여.

### 2.3 주간 라이벌전 정산 (`settleWeeklyRivalries`)
- 호출 위치: `src/gm-weekly-sim.js` `runKBOWeeklySim` 주간 경기 종료 및 기본 정산 직후.
- 주간 경기 목록(`weekMatches`)을 `(pairKey, series)` 단위로 묶어 라이벌 매치업을 판별한다.
- **관중·흥행 수익 보너스** (홈 팀 기준, 경기당):
  - `HIGH`: `+12000` (1.2억 만원)
  - `MID`: `+7000` (0.7억 만원)
  - `homeTeam.budget += bonus` 반영 및 `homeTeam.weeklyFinance`가 존재하면 `rivalryBonus` 필드에 기록.
- **시리즈 결과 보너스/페널티** (해당 주 맞대결 승·패 합산 기준):
  - **스윕 승리** (`w >= 2 && l === 0` — KBO 주간 3연전 기준 3전 전승 또는 2전 전승 무패):
    - `fanRatio`: `HIGH +6`, `MID +5`
    - `ownerTrust`: `+3`
    - 1군 선수단 `morale`: `+4` (0~100 클램프)
  - **시리즈 우세** (`w > l`, 스윕 제외):
    - `fanRatio`: `HIGH +3`, `MID +2`
    - `ownerTrust`: `+1`
    - 1군 선수단 `morale`: `+2`
  - **피해 스윕** (`l >= 2 && w === 0`):
    - `fanRatio`: `HIGH -5`, `MID -4`
    - `ownerTrust`: `-2`
    - 1군 선수단 `morale`: `-3`
  - **시리즈 열세** (`l > w`, 피해 스윕 제외):
    - `fanRatio`: `-2`
    - 1군 선수단 `morale`: `-1`
  - 모든 지표는 `0~100`으로 클램프한다.
- **시즌·통산 전적 저장**:
  ```js
  context.rivalryState = {
    seasonYear: 2025,
    lastKsPair: ["KIA", "SAM"], // nullable
    seasonRecords: {
      "DOO_LG": { teamA: "DOO", teamB: "LG", wA: 6, wB: 5, d: 0, name: "잠실 더비" }
    },
    allTimeRecords: {
      "DOO_LG": { teamA: "DOO", teamB: "LG", wA: 18, wB: 16, d: 1, name: "잠실 더비" }
    },
    recentHighlights: [
      { year: 2025, week: 8, pairKey: "KIA_SAM", name: "영호남 달빛 시리즈", winnerId: "KIA", loserId: "SAM", w: 3, l: 0, sweep: true, revenueBonus: 36000 }
    ] // 최근 20건 유지
  };
  ```
- 시즌 전환(새 연도 시작) 시 `seasonRecords`만 초기화하고 `allTimeRecords`는 영구 누적한다.
- 유저 구단이 관련된 라이벌전 결과는 반환 객체(`weeklyRivalryReport`)에 담아 주간 리포트·뉴스·FX(`showMoment` 스윕 축하)로 전달한다.

---

## 3. 올스타전 v2 (All-Star Game & Home Run Derby) 설계

### 3.1 드림 vs 나눔 진영 정의
```js
const ALLSTAR_DIVISIONS = {
  dream: ["SAM", "DOO", "KT", "SSG", "LOT"], // 드림 올스타
  nanum: ["KIA", "LG", "HAN", "NC", "KIW"]   // 나눔 올스타
};
```

### 3.2 선수 선발 규칙 (진영별 24명 = 베스트12 + 감독 추천 12명)
부상자(`p.injury && p.injury.active`)와 징계 실격자는 제외한다.
1. **팬 투표 점수 공식** (결정론):
   `voteScore = war * 18 + ovr * 0.55 + (team.fanRatio || 55) * 0.25 + (age <= 26 ? 3 : 0) + (seededRoll(`${year}:asg:vote:${p.id}`) * 12 - 6)`
   - 득표수 표시용 환산: `votes = Math.max(80000, Math.round(450000 + voteScore * 11500))`
2. **베스트 12 (진영별 12명)**:
   - 슬롯: `SP(1)`, `RP(1)`, `CP(1)`, `C(1)`, `1B(1)`, `2B(1)`, `3B(1)`, `SS(1)`, `OF(3)`, `DH(1)`
   - 각 슬롯에 해당하는 진영 내 선수 중 `voteScore` 최고 1명(OF는 상위 3명) 선발. 해당 포지션 풀이 비어 있으면 진영 내 미선발 투수/야수 중 최고 `voteScore`로 폴백.
   - 양 진영 통틀어 `votes` 최고 선수를 `fanVoteLeader`로 기록.
3. **감독 추천 12명 (진영별 12명)**:
   - **1단계 (전 구단 최소 1명 보장)**: 해당 진영 5개 구단 중 베스트 12에 아직 1명도 없는 구단이 있으면, 그 구단 최고 `WAR/OVR` 선수를 우선 추천.
   - **2단계 (포지션 밸런스 보충)**: 투수 총 6명·야수 총 6명 목표에 맞춰 남은 자리를 `WAR` 순(동률 시 `OVR`, `id`)으로 채운다.
4. 하위 호환: `KBO_GM.FrontOffice.buildAllStarGame(context)`는 `KBO_GM.Events.buildAllStarGame(context)`로 위임한다. 반환 객체는 기존 필드(`year`, `dreamScore`, `nanumScore`, `winner`, `mvp`, `mySelections`, `squadSize`)를 모두 유지하면서 확장 필드(`innings`, `dreamRoster`, `nanumRoster`, `fanVoteLeader`, `bestPitcher`, `bestBatter`, `derby`, `rewards`)를 추가한다.

### 3.3 홈런 더비 (`runHomeRunDerby`)
- **참가자 8명**: 드림 4명 + 나눔 4명 (부상 제외 야수 중 `seasonHR * 3 + pow * 0.8 + ovr * 0.2` 상위 4명씩).
- **토너먼트 (8강 → 4강 → 결승, 연도 시드 결정론)**:
  - 라운드당 홈런 수 = `Math.max(1, Math.round(2 + (pow - 55) * 0.14 + Math.min(25, seasonHR) * 0.15 + roll * 6))`
  - 동점 시 서든데스 `+1` (시드 결정).
- **반환 구조**: `{ participants, quarterfinals, semifinals, final, champion, runnerUp }`.

### 3.4 올스타전 경기 시뮬레이션 & 보상 (`runAllStarBreak`)
- **9이닝 스코어보드**: 진영별 평균 OVR·WAR 격차 + 시드 변동으로 9이닝 득점 배열(`innings: { dream: [..9], nanum: [..9] }`) 생성. 동점 시 9회말/연장 결승점 추가해 무승부 방지.
- **개인상**:
  - `mvp` (미스터 올스타): 승리 진영 최우수 선수 + 경기 성적 요약 문자열(예: `"4타수 3안타 1홈런 3타점"` 또는 `"2이닝 무실점 4K"`).
  - `bestPitcher` (우수투수상), `bestBatter` (우수타자상).
- **실제 보상 적용 (`applyAllStarRewards(context, report)`)**:
  - 모든 선발 선수: `p.allStarCount = (p.allStarCount || 0) + 1`
  - 유저 구단 선발 선수: `p.morale = clamp((p.morale || 65) + 6, 0, 100)`
  - 유저 구단 **미스터 올스타(MVP)**: `team.fanRatio +4`, `team.ownerTrust +2`, `team.budget +10000` (1억), 선수 `morale +10`, `p.awards.push({ year, label: "올스타 MVP" })`
  - 유저 구단 **홈런 더비 우승**: `team.fanRatio +2`, 선수 `morale +8`, `p.awards.push({ year, label: "홈런더비 우승" })`
  - 유저 구단 **팬 투표 전체 1위**: `team.fanRatio +2`, `team.budget +5000` (0.5억)
  - `context.allStarHistory`에 최근 15년치 저장.

---

## 4. UI · 연출 · 테스트 설계

### 4.1 UI 연동
1. **단장실 홈 / 주간 리포트 (`src/gm-ui.js`)**:
   - 이번 주 유저 구단 일정에 라이벌전이 있으면 상단/일정 영역에 **라이벌전 예고 배지**(`🔥 잠실 더비` 등) 표시.
   - 주간 시뮬레이션 직후 유저 구단 라이벌전 결과가 있으면 **라이벌전 정산 요약 카드**(상대·시리즈 결과·흥행 수익·팬심/사기 변화) 노출 + 스윕 승리 시 `showMoment` 축하 연출.
   - 7/17 올스타전 종료 시 **올스타전 결과 모달**(`openAllStarModal(ctx, report)`) 자동 표시 (닫은 뒤에도 기록실·뉴스에서 재열람 가능).
2. **올스타전 결과 모달 (`KBO_GM.UIRecords.openAllStarModal`, `src/gm-ui-records.js`)**:
   - 상단: `YYYY KBO 올스타전` 드림 vs 나눔 9이닝 스코어보드 (`.table-wrap` 반응형 가로 스크롤).
   - 하이라이트 카드: 미스터 올스타(MVP) · 홈런 더비 우승자 · 팬 투표 전체 1위 · 내 구단 보상 요약.
   - 탭/섹션 전환: `내 구단 선발` / `홈런 더비 대진` / `드림 vs 나눔 로스터(베스트12·감독 추천)`.
3. **기록실 아카이브 (`src/gm-ui-records.js`)**:
   - 기록실 서브탭에 **라이벌·올스타**(`rivalryAllStar`) 추가:
     - 내 구단 고정·동적 라이벌 목록과 시즌/통산 맞대결 전적표.
     - 역대 올스타전 기록 카드(연도·스코어·MVP·홈런더비 우승·내 구단 선발 수 + `[상세 보기]` 버튼으로 모달 재오픈).

### 4.2 테스트 (`tests/rivalry-allstar-test.js`)
1. 10개 구단 전원 최소 1개 이상 고정 더비 보유 및 대칭 조회 검증.
2. 동적 라이벌(`KS_REMATCH`, `PENNANT_RACE`) 판별 및 고정 더비 병기 검증.
3. 주간 라이벌전 정산: 우세/스윕/열세/피해 스윕별 팬심·신임·사기·예산 보너스, 0~100 클램프, 시즌/통산 전적 누적.
4. 올스타전 v2: 드림/나눔 실제 5:5 진영 일치, 진영별 24명(베스트12+감독추천12), 10개 구단 전원 최소 1명 보장, 결정론 재현성.
5. 홈런 더비: 8명(드림4·나눔4) 8강→4강→결승 토너먼트 및 우승자 산출.
6. 올스타 보상: 내 구단 선발/MVP/홈런더비 우승/팬투표 1위 시 사기·팬심·예산·`allStarCount`·`awards`(명예의 전당 연동) 정확 반영.
7. 구세이브 호환: `rivalryState`·`allStarHistory` 없는 구세이브에서 `ensureEventState` 무손실 동작.
8. 기존 전체 테스트 스위트 + `npm run build:check` + `npm run sync-tests:check` (22 modules) 통과.
