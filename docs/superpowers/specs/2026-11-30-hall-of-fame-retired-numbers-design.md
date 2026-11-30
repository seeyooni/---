# 구단 영구결번 · 명예의 전당 (Hall of Fame & Retired Numbers) 설계 스펙

- **작성일**: 2026-11-30
- **경로 분류**: Architectural (신규 서브시스템 + 다중 모듈 연동)
- **선택 접근**: 접근 A — `src/gm-legacy.js` 통합 + 비차단 결정 대기열 + 기록실 전용 갤러리

---

## 1. 목적 및 제약 조건

### 목적
기존의 자동 레전드 영구결번(`WAR >= 25`)을 **단장 직접 결정(영구결번 지정 / 은퇴식 개최 / 보류)**으로 전환하고, **명예의 전당(Hall of Fame)** 헌액 시스템·전용 갤러리 UI·실제 게임플레이 효과(팬심 · 관중 · 레전드 유니폼 수익)를 연결하여 프랜차이즈 장기 플레이의 서사와 보상을 강화한다.

### 제약 조건
- 외부 의존성 0, 18개 `<script src="src/gm-*.js">` 모듈 계약 유지 (`tools/build.mjs`, `tools/sync-tests.mjs` 통과).
- 기존 세이브 파일 100% 하위 호환(신규 필드 자동 초기화, 구버전 `team.retiredNumbers` 4필드 형식 지원).
- 실존 KBO 과거 영구결번은 사전 주입하지 않으며, 게임 내 은퇴 선수를 기반으로 운영한다.
- 모든 동적 문자열은 `esc()`로 이스케이프하여 XSS를 차단한다.
- `야구 규칙 PDF/` 및 `.playwright-mcp/`는 수정하지 않는다.

---

## 2. 아키텍처 & 모듈 경계

| 모듈 | 역할 | 외부 의존 |
|---|---|---|
| `src/gm-legacy.js` | `KBO_GM.Legacy` 확장: 후보 판정, 단장 예우 결정, 사후 영구결번 지정, HoF 점수 계산 및 헌액, 자동 헌사 생성, 구단 프레스티지 보너스 산출, 만료 대기열 정리 | `gm-schema.js` |
| `src/gm-economy.js` | 주간 정산(`settleWeeklyEconomy`, `settleWeeklyMarketing`)에서 `KBO_GM.Legacy.getClubPrestigeBonus()` 호출 및 `team.honorBoost` 주간 차감 | `KBO_GM.Legacy` (선택적 — 없으면 보너스 0) |
| `src/gm-spring-camp.js` | 오프시즌 은퇴 처리 시 `archiveDepartures()` 호출(기존 유지) + 연도 전환 시 `cleanupExpiredPendingHonors()` 호출 | `KBO_GM.Legacy` |
| `src/gm-ui.js` | `기록실 > 명예의 전당` 서브탭 렌더링, 단장실 알림 배너, 결정/헌액/사후 지정 클릭 핸들러, 뉴스 피드 `hof` 배지 추가 | `KBO_GM.Legacy` |
| `index.html` | `기록실` 5번째 서브탭 버튼(`data-rec-sub="hall"`), 영구결번 월·전당 갤러리·배너 CSS 스타일 추가 | 없음 |

---

## 3. 데이터 모델 (레거시 세이브 100% 호환)

`ensureLegacyState(context)`는 기존 필드에 더해 아래 필드를 자동 보장한다:
- `context.hallOfFame = []`
- `context.pendingHonors = []`

### 3.1 `team.retiredNumbers[]` (기존 필드 확장)
`gm-schema.js`의 등번호 배정 스킵 로직(`r && r.number === num`)과 완전 호환된다.
```js
{
  number: 10,                    // 정수 배번
  playerId: "p_123",
  name: "홍길동",
  pos: "3B",
  year: 2032,                    // 영구결번 지정 연도
  retiredYear: 2032,             // 은퇴 연도
  seasons: 15,
  war: 42.3,
  oneClubMan: true,
  ceremonyType: "RETIRE_NUMBER", // "RETIRE_NUMBER" | "POSTHUMOUS" | "AUTO_AI"
  tribute: "구단 프랜차이즈 원클럽맨 · 통산 42.3 WAR"
}
```
*(기존 세이브의 `{ number, playerId, name, year }` 4필드 객체는 UI 및 보너스 산출 시 기본값으로 안전하게 처리)*

### 3.2 `context.hallOfFame[]` (신규 — 리그 전체 명예의 전당)
```js
{
  playerId: "p_123",
  name: "홍길동",
  pos: "3B",
  type: "batter",                // "batter" | "pitcher"
  teamId: "T1",
  teamName: "LG 트윈스",
  number: 10,                    // 정수 또는 null
  firstYear: 2018,
  lastYear: 2032,
  retiredYear: 2032,
  inductedYear: 2032,
  seasons: 15,
  teamSeasons: 15,
  oneClubMan: true,
  war: 42.3,
  hofScore: 86,
  hofBreakdown: { warPts: 76, awardPts: 10, loyaltyPts: 15, retiredPts: 8 },
  retiredNumber: true,
  bat: { g, h, hr, rbi, sb, avg, ops }, // 타자일 때, 아니면 null
  pit: { g, ip, w, l, sv, k, era },     // 투수일 때, 아니면 null
  awards: [{ year, label }],
  tribute: "..."
}
```

### 3.3 `context.pendingHonors[]` (신규 — 유저 구단 은퇴 예우 대기열)
```js
{
  playerId: "p_123",
  name: "홍길동",
  pos: "3B",
  type: "batter",
  teamId: "T1",
  number: 10,                    // 정수 또는 null
  age: 38,
  firstYear: 2018,
  lastYear: 2032,
  retiredYear: 2032,
  seasons: 15,
  teamSeasons: 15,
  oneClubMan: true,
  war: 42.3,
  hofScore: 86,
  hofEligible: true,
  bat: { ... },
  pit: { ... },
  awards: [{ year, label }]
}
```

### 3.4 `context.retiredArchive[]` 항목 확장 필드
기존 `entry` 필드를 모두 유지하고 아래 스냅샷을 추가한다:
- `number`: 은퇴 당시 배번 (`Number.isInteger(p.number) ? p.number : null`)
- `teamSeasons`: 은퇴 소속 구단에서의 활동 시즌 수 (`player.career`의 `c.teamId === d.teamId` 카운트, `midSeason`이면 현재 시즌 +1)
- `oneClubMan`: `seasons >= 8`이고 `career` 내 유효 `teamId`가 모두 `d.teamId`와 동일한지 여부
- `hofScore`: `computeHofScore(...)` 산출 점수
- `honorDecision`: `"PENDING"` | `"RETIRE_NUMBER"` | `"CEREMONY_ONLY"` | `"DEFER"` | `"AUTO_AI"` | `null`
- `hofInducted`: `boolean`

### 3.5 `team.honorBoost` (신규 — 은퇴식 단기 부스트)
```js
{
  weeksLeft: 6,
  attBonus: 0.06,       // 주간 관중률 가산 (+6%p)
  uniformBoost: 0.20,   // 주간 유니폼 판매량 가산 (+20%)
  label: "홍길동 은퇴식 기념"
}
```
없으면 `null`. 이미 활성 부스트가 있는 상태에서 새 은퇴식을 개최하면 `weeksLeft`, `attBonus`, `uniformBoost`는 기존 값과 새 값 중 큰 값을 유지하고 `label`은 최신 행사명으로 갱신한다(기존 상위 부스트 약화 방지).

---

## 4. 비즈니스 규칙 & 공식

### 4.1 은퇴 예우 후보 판정 (`archiveDepartures`)
`d.reason === "RETIRE"`이고 1군 기록이 있는 선수에 대해:
1. `teamSeasons`, `oneClubMan`, `awards`, `hofScore`를 산출한다.
2. **유저 구단(`d.teamId === context.userTeamId`)**:
   - 아래 조건 중 하나라도 충족하면 자동 영구결번 대신 `context.pendingHonors`에 추가하고 `entry.honorDecision = "PENDING"`으로 표시한다:
     - `entry.war >= 12.0`
     - `entry.teamSeasons >= 7`
     - 주요 수상 1회 이상 (`MVP`, `신인왕`, `골든글러브`, 개인 타이틀 — `KBO 수비상` 제외)
   - 미충족 시 일반 은퇴(`honorDecision = null`).
3. **AI 구단(`d.teamId !== context.userTeamId`)**:
   - 기존대로 `entry.legend` (`war >= 25`)이고 유효 배번 보유·구단 내 중복 없음이면 자동 영구결번 등록(`ceremonyType: "AUTO_AI"`, `honorDecision = "AUTO_AI"`).
   - 영구결번 반영 후 재계산한 `hofScore >= 65`이면 자동으로 `context.hallOfFame`에 헌액(`entry.hofInducted = true`).

### 4.2 단장 은퇴 예우 결정 (`decideRetirementHonor(context, playerId, decision)`)
`decision` ∈ `["RETIRE_NUMBER", "CEREMONY_ONLY", "DEFER"]`:

| 결정 | 비용 (`team.budget`, 만원) | 배번 처리 | `team.honorBoost` | 즉시 `team.fanRatio` |
|---|---:|---|---|---|
| `RETIRE_NUMBER` | `30000` (3억) | `team.retiredNumbers` 등록 | 6주 · 관중 `+0.06` · 유니폼 `+0.20` | `+3.0` (원클럽맨이면 `+4.5`) |
| `CEREMONY_ONLY` | `10000` (1억) | 미등록 | 4주 · 관중 `+0.03` · 유니폼 `+0.10` | `+1.5` |
| `DEFER` | `0` | 미등록 | 없음 | `war >= 25`이면 `-2.0`, 그 외 `0` |

**가드 조건 (실패 시 `{ ok: false, message }`, 상태 변경 없음)**:
- `pendingHonors`에 해당 `playerId`가 없음
- `RETIRE_NUMBER` 선택 시 `number`가 정수(`0~99`)가 아니거나 이미 `team.retiredNumbers`에 동일 번호 존재
- `RETIRE_NUMBER` / `CEREMONY_ONLY` 선택 시 `(team.budget || 0) < cost`

**성공 시**:
- 예산 차감, `fanRatio` 클램프(`0~100`), `honorBoost` 설정, `retiredArchive` 동기화(`retiredNumber`, `honorDecision`, `hofScore` 재계산), `pendingHonors`에서 제거, `{ ok: true, message, entry }` 반환.

### 4.3 사후 영구결번 지정 (`retireNumberRetroactively(context, playerId)`)
- 유저 구단 소속으로 `retiredArchive`에 존재하고, 아직 영구결번이 아니며(`!entry.retiredNumber`), `pendingHonors`에 없는 선수에 대해 실행 가능.
- 조건: 유효 배번 보유, 구단 내 중복 배번 없음, 예산 `30000`만원(3억) 이상.
- 효과: `team.retiredNumbers`에 `ceremonyType: "POSTHUMOUS"`로 등록, 예산 3억 차감, 즉시 `fanRatio +2.0`, `entry.retiredNumber = entry.number`, `entry.hofScore` 재계산(+8점 반영).

### 4.4 만료 대기열 자동 정리 (`cleanupExpiredPendingHonors(context)`)
- 오프시즌 연도 전환 시 호출.
- `(context.currentYear - item.retiredYear) >= 2`인 미결정 항목을 대기열에서 제거하고 `retiredArchive`의 `honorDecision`을 `"DEFER"`로 전환한다(팬심 페널티 없음, 사후 영구결번 지정은 계속 가능).

### 4.5 명예의 전당 점수 (`computeHofScore(entry)`) & 헌액 (`inductToHallOfFame(context, playerId)`)
```
warPts     = Math.round(Math.max(0, war) * 1.8)
awardPts   = mvpCount * 12 + ggCount * 5 + titleCount * 4 + rookieCount * 4 + kdaCount * 3
loyaltyPts = (oneClubMan ? 10 : 0) + (teamSeasons >= 10 ? 5 : 0)
retiredPts = retiredNumber ? 8 : 0
hofScore   = warPts + awardPts + loyaltyPts + retiredPts
```
- **유저 구단 헌액 기준**: `hofScore >= 60` (상수 `HOF_USER_THRESHOLD = 60`).
- **AI 구단 자동 헌액 기준**: `hofScore >= 65` (상수 `HOF_AI_THRESHOLD = 65`).
- **`inductToHallOfFame(context, playerId)`**:
  - 가드: `retiredArchive`에 존재, 유저 구단 선수, `hofScore >= 60`, `hallOfFame` 미등록, `team.budget >= 20000`(2억).
  - 효과: 예산 2억 차감, `context.hallOfFame`에 추가(`inductedYear: context.currentYear`), 즉시 `fanRatio +2.5`, `entry.hofInducted = true`, `{ ok: true, message, hofEntry }` 반환.

### 4.6 자동 헌사 생성 (`buildTribute(entry)`)
- 원클럽맨 여부, 주요 수상(MVP/GG/타이틀), 핵심 통산 기록(타자: 홈런/안타/타율, 투수: 승/세이브/탈삼진/ERA), 통산 WAR을 조합해 1줄 한국어 헌사를 결정적으로 생성한다.

---

## 5. 게임플레이 효과 & 경제 연동 (`src/gm-economy.js`)

`KBO_GM.Legacy.getClubPrestigeBonus(context, team)` 반환값:
```js
{
  retiredCount,       // team.retiredNumbers.length
  hofCount,           // context.hallOfFame 중 teamId === team.id 개수
  uniformBonus,       // Math.min(0.25, retiredCount * 0.03 + hofCount * 0.04)
  attBonus,           // Math.min(0.05, retiredCount * 0.005 + hofCount * 0.008)
  fanFloorBonus,      // Math.min(10, Math.round(retiredCount * 1 + hofCount * 1.5))
  activeBoost         // team.honorBoost (weeksLeft > 0일 때) 또는 null
}
```

### `src/gm-economy.js` 반영 지점
1. **`settleWeeklyMarketing()`**:
   - `legacyMul = 1 + prestige.uniformBonus + (prestige.activeBoost ? prestige.activeBoost.uniformBoost : 0)`
   - `uniformUnits` 산출 시 `legacyMul`을 곱한다(기존 `maxWeeklyUnits` 캡 내 유지).
2. **`settleWeeklyEconomy()`**:
   - 주간 `occupancy` 계산에 `prestige.attBonus + (prestige.activeBoost ? prestige.activeBoost.attBonus : 0)`를 가산한다(기존 `[0.10, 1.0]` 클램프 유지).
   - `team.fanRatio`가 `25 + prestige.fanFloorBonus` 미만으로 내려가지 않도록 하한 보호(단, 기존 25 미만 테스트를 깨지 않도록 `prestige.fanFloorBonus > 0`일 때만 `Math.max(team.fanRatio, 25 + prestige.fanFloorBonus)` 적용).
   - 주간 정산 말미에 `team.honorBoost`가 있으면 `weeksLeft -= 1`, `weeksLeft <= 0`이면 `team.honorBoost = null`로 정리한다.

---

## 6. UI/UX 설계 (`index.html`, `src/gm-ui.js`)

1. **`기록실 > 명예의 전당` 서브탭 (`data-rec-sub="hall"`)**
   - `index.html`의 `#tab_records .subtab-bar`에 `<button type="button" class="subtab-btn" data-rec-sub="hall">명예의 전당</button>` 추가.
   - 렌더링 섹션 구성:
     1. **구단 프레스티지 요약 바**: 영구결번 수 · 전당 헌액자 수 · 레전드 유니폼 보너스(`+X%`) · 관중률 보너스(`+Y%p`) · 충성 팬 하한선 · 활성 은퇴식 부스트(남은 주차).
     2. **은퇴 예우 결정 대기열** *(있을 때만 표시)*: 선수별 카드(배번 · 포지션 · WAR · 원클럽맨 · HoF 점수 · 수상) + `[영구결번+은퇴식 (3억)]` / `[은퇴식만 (1억)]` / `[보류]` 버튼. 배번 불가/중복 시 영구결번 버튼 `disabled` + 사유 표시.
     3. **영구결번 월 (Retired Number Wall)**: 구단 필터 드롭다운(기본: 우리 구단) + 유니폼 등번호 배지 그리드 카드(대형 번호 · 이름 · 포지션 · 활동기간 · WAR · 원클럽맨 배지 · 헌사).
     4. **명예의 전당 갤러리**: `[전체 리그]` / `[우리 구단]` 토글 + 헌액자 카드(HoF 점수 및 항목별 분해 · 핵심 통산 스탯 · 수상 칩 · 헌액 연도 · 헌사).
     5. **헌액 가능 / 사후 영구결번 후보**: 유저 구단 은퇴 선수 중 미헌액 `hofScore >= 60` 선수에게 `[명예의 전당 헌액 (2억)]`, 미결번 `war >= 12` (또는 7시즌+) 은퇴 선수에게 `[사후 영구결번 (3억)]` 버튼 제공.
2. **단장실 알림 배너**
   - 단장실 홈 렌더링 시 `pendingHonors.length > 0` 또는 유저 구단 헌액 가능 선수가 있으면 상단에 비차단 알림 배너 표시 → 클릭 시 `records` 탭 `hall` 서브탭으로 이동.
3. **뉴스 피드 연동**
   - `buildNewsItems()`에 `context.hallOfFame` 항목을 `sub: "hof"`, `badge: "명예의 전당"`으로 추가.

---

## 7. 테스트 & 검증 계획

- **`tests/test-hall-of-fame.js`** 신규 작성:
  1. 유저 구단 은퇴 후보 등록 조건(WAR 12+ / 7시즌+ / 주요 수상) 및 AI 구단 자동 영구결번·자동 HoF 분기 검증.
  2. `decideRetirementHonor` 3종(`RETIRE_NUMBER`, `CEREMONY_ONLY`, `DEFER`), 예산 차감·부족 가드·중복 배번 가드·원클럽맨 팬심 보너스·레전드 보류 팬심 페널티 검증.
  3. `retireNumberRetroactively` 사후 영구결번 지정 및 중복/예산 가드 검증.
  4. `cleanupExpiredPendingHonors` 2시즌 만료 정리 검증.
  5. `computeHofScore` 산식(WAR·수상·원클럽맨·영구결번) 및 `inductToHallOfFame` 수동 헌액·중복 차단·예산 가드 검증.
  6. `getClubPrestigeBonus` 상한 캡(+25% 유니폼 / +5%p 관중 / +10 팬심 하한) 및 `gm-economy.js` 주간 정산·`honorBoost` 주간 차감 검증.
  7. 레거시 세이브 호환(구버전 4필드 `retiredNumbers`, `hallOfFame`/`pendingHonors` 누락 상태) 및 `gm-schema.js` 등번호 배정 스킵 연동 검증.
- **회귀 및 통합 검증**:
  - `node tests/test-hall-of-fame.js`
  - `npm run build:check`
  - `npm run sync-tests:check`
  - `npm run verify:fast` (timeout >= 300000ms)
  - Playwright 실브라우저 UI 검증 (`기록실 > 명예의 전당` 렌더링, 버튼 클릭 동작, 콘솔 에러 0).
