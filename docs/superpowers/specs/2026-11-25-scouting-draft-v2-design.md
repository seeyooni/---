# 스카우팅·드래프트 v2 설계 스펙

- 작성일: 2026-11-25
- 대상 모듈: `src/gm-draft.js`, `src/gm-ui.js` (신규 테스트: `tests/scouting-v2-test.js`)
- 접근법: **A. `gm-draft.js` 확장 통합형** — 새 모듈을 신설하지 않고 기존 드래프트/스카우팅 파이프라인(`KBO_GM.Draft`, `scoutError`, `getRecommendedPicks`, `runDraftRound`)에 순수 함수와 얇은 컨텍스트 상태를 추가한다.

---

## 1. 목적 및 제약

### 목적
이미 구현된 안개(`scoutProgress` 0~100%, 90%+ 정밀)·스카우트 파견·청소년 대표 직관·1~3R 직접 지명 / 4~11R 위임 뼈대 위에 단장 체감 깊이를 더한다.

1. **정성 스카우팅 리포트**: 숫자 범위 외에 실제 선수 속성(`potential`, `st`, `iron`, `lateBloom`, `origin`) 기반의 성장형·강점/약점·숨은 특성·스카우트 이견을 단계적으로 공개한다.
2. **핵심 타겟 워크아웃**: 시즌당 5명 한도로 유망주를 직접 불러 정밀 조사 완료(`scoutProgress >= 92%`) + 잠재력 정밀폭(`±1`) + 숨은 특성을 즉시 확인한다.
3. **나만의 드래프트 보드**: 최대 20명까지 찜·순위 정렬을 관리하고, 4~11R 스카우트팀 위임 지명 시 보드 우선 지명을 지원한다.
4. **당일 소진 예측 & 스틸/리치**: 앞 순번 타 구단의 추천 스코어 기반으로 내 차례까지 남을 가능성(3단계)과 예상 순위 대비 스틸/리치 배지를 제공한다.

### 제약 (비협상)
- **정보·전략 전용**: 워크아웃과 보드는 정보 공개 및 유저 지명 의사결정/위임 우선순위만 바꾸며, 선수 능력치·계약금·입단 사기·AI 구단 지명 로직은 건드리지 않는다.
- **밸런스 무회귀**: `npm run verify:fast` PASS 및 `docs/baseline.json` 지표 회귀 없음.
- **세이브 하위호환**: 구세이브에 `context.draftBoard`, `context.draftWorkouts`, `player.workoutDoneYear`, `draftPolicy.preferBoard`가 없어도 기본값으로 안전 동작한다.
- **기존 KBO 규약 유지**: 11R 구조, 1~3R 직접 지명 / 4~11R 위임, 고3/대2·4/독립 지명 자격(`isProspectDraftEligible`) 불변.

---

## 2. 데이터 모델 & 상태

모두 plain JSON-직렬화 가능 구조로 저장하며, 구세이브에 필드가 없으면 읽기 시점에 안전하게 초기화/기본값 처리한다.

| 위치 | 필드 | 타입 | 기본값 / 수명 |
|---|---|---|---|
| `context` | `draftBoard` | `string[]` (playerId 목록, 최대 20개) | `[]`. 드래프트 종료/풀 교체 시 `getDraftBoard`가 `draftPool`에 없는 ID를 자동 제외 |
| `context` | `draftWorkouts` | `{ year: number, playerIds: string[] }` | `{ year: context.currentYear, playerIds: [] }`. 연도가 달라지면 자동 리셋 |
| `context.draftPolicy` | `preferBoard` | `boolean` | `true` (미지정 시 `true`로 간주) |
| `player` (유망주) | `workoutDoneYear` | `number \| null` | `null`. 워크아웃 실행 연도 기록 |

---

## 3. 엔진 설계 (`src/gm-draft.js`)

모든 신규 함수는 `KBO_GM.Draft`로 export한다.

### 3.1 `getProspectScoutProfile(prospect, context)` (순수 함수)
선수 객체와 컨텍스트를 받아 정성 스카우팅 프로필 객체를 반환한다(상태 변경·난수 호출 없음).

- **조사 단계(`stage`) 판정**:
  - `workoutDone = Boolean(prospect.workoutDoneYear && (!context || prospect.workoutDoneYear === context.currentYear))`
  - `progress = clamp(Number(prospect.scoutProgress) || 0, 0, 100)`
  - `stage`:
    - `workoutDone || progress >= 80` → `"DEEP"` (심층/확정)
    - `progress >= 50` → `"MID"` (중간)
    - 그 외 → `"BASIC"` (초동)
- **성장형(`archetype`)**: `headroom = (prospect.potential || trueOvr) - trueOvr`
  - `headroom >= 16` → `{ code: "RAW_UPSIDE", label: "원석 · 고천장" }`
  - `headroom <= 7` → `{ code: "PRO_READY", label: "즉시전력형" }`
  - 그 외 → `{ code: "BALANCED", label: "균형 성장형" }`
  - `stage === "BASIC"`이면 `archetype: null` (미공개).
- **강점/약점(`strength`, `weakness`)**:
  - `stage === "BASIC"`이면 `null`.
  - `stage === "MID" || "DEEP"`이면 `prospect.st`의 키(투수: `control`/`stuff`/`velo`/`stamina`/`movement`, 타자: `contact`/`power`/`speed`/`defense`/`eye`) 중 최상 1개·최하 1개를 한국어 라벨과 함께 반환(예: `"구속 강점"`, `"제구 보완 필요"`).
- **숨은 특성(`traits`)**:
  - `stage === "DEEP"`일 때만 공개(`BASIC`/`MID`는 `[]` + `traitsLocked: true`).
  - `prospect.iron === true` → `{ code: "IRON", label: "철완 · 내구 우수", note: "35세 이후 노쇠가 크게 느립니다." }`
  - `prospect.lateBloom === true` → `{ code: "LATE_BLOOM", label: "대기만성형", note: "초반 성장 속도는 느리나 중반 이후 폭발력이 큽니다." }`
- **잠재력 추정 범위(`potentialRange`)**:
  - `truePot = clamp(Math.round(prospect.potential || 75), 50, 108)`
  - 반폭(`half`): `workoutDone ? 1 : progress >= 90 ? 2 : progress >= 80 ? 3 : progress >= 50 ? 6 : 10`
  - 결정론적 편향: `workoutDone || progress >= 90`이면 `0`, 아니면 `prospect.id` 문자열 해시 기반 `[-half/2, +half/2]` 정수.
  - `{ low: clamp(center - half, 50, 108), high: clamp(center + half, 50, 108), exact: workoutDone || progress >= 90 }`
- **스카우트 이견(`opinion`)**:
  - `stage === "DEEP"`일 때만 공개(`BASIC`/`MID`는 `null`).
  - 이견 조건: `headroom >= 18` 또는 `(prospect.type === "pitcher" && (prospect.st.control || 60) < 52)` 또는 `Boolean(prospect.lateBloom)`.
  - 이견 발생 시: `{ split: true, label: "스카우트 의견 충돌", bull: "<고평가파 1줄>", bear: "<신중파 1줄>" }`.
  - 미발생 시: `{ split: false, label: "스카우트팀 일치", bull: "<공통 평가 1줄>", bear: null }`.

### 3.2 `runProspectWorkout(context, playerId)` & `getWorkoutStatus(context)`
- 상수: `WORKOUT_LIMIT_PER_YEAR = 5`.
- `getWorkoutStatus(context)`:
  - `year = (context && context.currentYear) || 2025`
  - `context.draftWorkouts`가 없거나 연도가 다르면 `{ year, playerIds: [] }` 기준으로 계산(읽기 함수는 mutate 최소화, 쓰기 시 정규화).
  - 반환: `{ year, used, limit: 5, remaining, playerIds }`.
- `runProspectWorkout(context, playerId)`:
  1. `context.draftPool`에서 `playerId` 조회. 없거나 `!isProspectDraftEligible(p)`이면 `{ ok: false, reason }`.
  2. 연도 정규화 후 이미 `playerIds`에 포함돼 있으면 `{ ok: false, reason: "이미 올해 워크아웃을 완료한 유망주입니다." }` (횟수 미차감).
  3. `playerIds.length >= 5`이면 `{ ok: false, reason: "올해 워크아웃 한도(5명)를 모두 사용했습니다." }`.
  4. 성공 시:
     - `playerIds.push(p.id)`
     - `p.workoutDoneYear = year`
     - `p.scoutProgress = Math.max(Number(p.scoutProgress) || 0, 92)`
     - `delete p.needsRecheck`
     - `p.scoutedAt = context.currentDate || null`
     - `p.updateScoutingReport(context.scoutLevel || 1, false)` 호출로 `scoutError`를 즉시 정밀(`isExact: true`, `halfWidth: 0`) 갱신.
     - 반환: `{ ok: true, player: p, profile: getProspectScoutProfile(p, context), remaining }`.

### 3.3 드래프트 보드 API & 4~11R 위임 연동
- 상수: `DRAFT_BOARD_MAX = 20`.
- `getDraftBoard(context)`:
  - `context.draftBoard` 배열 중 현재 `context.draftPool`에 존재하고 `isProspectDraftEligible(p)`인 선수 객체 목록을 순서대로 반환.
- `toggleDraftBoard(context, playerId)`:
  - 이미 있으면 제거 `{ ok: true, added: false, boardIds }`.
  - 없으면 `draftPool`·자격 확인 후 `length >= 20`이면 `{ ok: false, reason: "드래프트 보드는 최대 20명까지 담을 수 있습니다." }`, 아니면 push 후 `{ ok: true, added: true, boardIds }`.
- `moveDraftBoard(context, playerId, delta)`:
  - 보드 내 `idx`를 `clamp(idx + (delta < 0 ? -1 : 1), 0, board.length - 1)`로 스왑. `{ ok: true, boardIds }`.
- `getDraftPolicy(context)` 확장:
  - 기존 `focus`, `origin`, `positions`에 `preferBoard: p.preferBoard !== false` 추가.
- `runDraftRound` 위임 구간(`isUserTeam && round >= DELEGATE_FROM_ROUND`):
  - `policy.preferBoard`가 `true`이면 `getDraftBoard(context)[0]`을 먼저 확인.
  - 존재하면 `chosenProspect = boardFirst`, `selectionMethod = "USER_BOARD_DELEGATED"`.
  - 없거나 `preferBoard === false`이면 기존 `policyScore` 추천 로직 그대로 실행.
  - AI 구단 분기는 전혀 건드리지 않는다.

### 3.4 당일 소진 예측 & 스틸/리치 태그
- `estimatePickAvailability(context, playerId, roundNumber = 1)`:
  - `draftOrder = (context.draftState && context.draftState.draftOrder) || getDraftOrder(context)`에서 `getPickOwnerTeamId(context, roundNumber, origId)`로 해당 라운드의 실제 소유 구단 순서를 얻는다.
  - `pending`이 있으면 `startIdx = pending.index`, 없으면 `0`.
  - `userIdx` = `startIdx` 이후 유저 구단이 처음 등장하는 인덱스. 유저 차례가 바로 지금(`userIdx === startIdx`)이면 `{ status: "ON_CLOCK", label: "지금 지명 가능", picksBeforeUser: 0, threats: [] }`.
  - `userIdx === -1`(해당 라운드 유저 픽 없음)이면 `{ status: "NO_PICK", label: "이번 라운드 지명권 없음", picksBeforeUser: 0, threats: [] }`.
  - `startIdx <= i < userIdx`의 각 타 구단에 대해 `getRecommendedPicks(context, ownerId, 5, roundNumber)`를 조회(기존 함수 재사용, 상태 불변):
    - 해당 `playerId`가 rank 1~2이면 `top2Threats.push(teamName)`
    - rank 1~3이면 `top3Threats.push(teamName)`
  - 판정:
    - `top2Threats.length >= 1` → `{ status: "LIKELY_GONE", label: "소진 유력", picksBeforeUser, threats: top2Threats.slice(0, 2) }`
    - `top3Threats.length >= 1` → `{ status: "CONTESTED", label: "경합 주의", picksBeforeUser, threats: top3Threats.slice(0, 2) }`
    - 그 외 → `{ status: "SAFE", label: "잔류 유력", picksBeforeUser, threats: [] }`
- `getDraftValueTag(prospect, overallPick)`:
  - 예상 순위 `projRank = Number(prospect && prospect.draftProjection && prospect.draftProjection.rank) || null`.
  - `projRank` 또는 `overallPick`이 없으면 `null`.
  - `diff = overallPick - projRank`:
    - `diff >= 6` → `{ code: "STEAL", label: "스틸", diff }`
    - `diff <= -8` → `{ code: "REACH", label: "리치", diff }`
    - 그 외 → `{ code: "FAIR", label: "적정", diff }`

---

## 4. UI 설계 (`src/gm-ui.js`)

기존 스카우팅 탭 3면(`dispatch`, `board`, `ops`)과 유망주 리포트 모달에 최소 침습으로 통합한다. 모든 동적 문자열은 `esc()` 처리한다.

1. **유망주 리포트 모달 (`data-pool="draft"`)**:
   - 상단 버튼 행:
     - `워크아웃 실시 (잔여 N/5)` (`[data-prospect-workout="<pid>"]`) — 이미 완료 시 비활성(`워크아웃 완료`), 한도 소진 시 비활성.
     - `★ 내 보드 추가` / `★ 보드에서 제거` (`[data-draft-board-toggle="<pid>"]`).
   - 스카우팅 정성 리포트 카드:
     - 조사 단계 배지(`초동`/`중간`/`정밀·심층`), 성장형 배지, 잠재력 범위(`low~high`), 강점/약점, 숨은 특성(`철완`/`대기만성`, 미공개 시 "조사 80% 또는 워크아웃 후 공개"), 스카우트 이견(고평가파 vs 신중파 2줄).
2. **유망주 보드 면 (`renderDraftPoolTableHtml`)**:
   - 표 위 컴팩트 **내 드래프트 보드** 카드: 찜한 유망주 순서표(`1..20`), `↑`(`[data-draft-board-move="<pid>:-1"]`), `↓`(`[data-draft-board-move="<pid>:1"]`), `×`(`[data-draft-board-toggle="<pid>"]`), 잔여 워크아웃 `N/5`, 드래프트 진행 중일 때는 각 행에 **소진 예측 배지**(`잔류 유력`/`경합 주의`/`소진 유력`) + **스틸/리치 배지** 표시.
   - 유망주 목록 각 행에 `★` 보드 토글 버튼 + 워크아웃/이견 배지 표시.
3. **드래프트 운영 면 (`ops`)**:
   - 1~3R 유저 차례(`awaitingUser`)일 때 내 드래프트 보드 상위 남은 유망주(최대 5명)를 원클릭 `[지명]` 버튼 + 스틸/리치 배지와 함께 상단에 표시.
   - 4~11R 위임 방침 카드에 `내 보드 우선 지명` 체크박스(`#draftPreferBoardCheck`) 추가.

---

## 5. 검증 계획

1. **신규 단위 테스트 (`tests/scouting-v2-test.js`)**:
   - `T1`: `getProspectScoutProfile` 3단계 공개(`BASIC` < 50%, `MID` 50~79%, `DEEP` 80%+) + `iron`/`lateBloom` 잠금/해제 + 이견 판정.
   - `T2`: `runProspectWorkout` 정밀화(`scoutProgress >= 92`, `isExact`, `needsRecheck` 해제) + 연 5회 한도 + 중복 차감 방지 + 연도 변경 시 자동 리셋.
   - `T3`: `toggleDraftBoard` / `moveDraftBoard` / `getDraftBoard` 20명 상한 및 지명 완료 선수 자동 제외.
   - `T4`: 4R 위임 지명에서 `preferBoard: true` 시 보드 최상위 우선 지명(`USER_BOARD_DELEGATED`), `preferBoard: false` 시 기존 방침 지명, AI 구단 무영향.
   - `T5`: `estimatePickAvailability` (`ON_CLOCK`, `SAFE`/`CONTESTED`/`LIKELY_GONE`, `NO_PICK`) 및 `getDraftValueTag` (`STEAL`/`FAIR`/`REACH`).
   - `T6`: 구세이브(신규 필드 전부 `undefined`)에서 모든 신규 API 안전 동작.
2. **회귀 및 빌드 게이트**:
   - `node tests/scouting-v2-test.js`, `node tests/negotiation-v2-test.js`, `node tests/soak-i01-i03-test.js`
   - `npm run verify:fast` (기준선 9/9 OK)
   - `node tools/build.mjs` + `node tools/build.mjs --check`
3. **브라우저 검증**:
   - `tools/uicheck.mjs` 6케이스 PASS (구조·콘솔·AA 대비·aria 0)
   - 스카우팅 v2 브라우저 스모크: 유망주 모달 정성 리포트·워크아웃 버튼·보드 추가/이동·드래프트 당일 소진 예측 표시, 콘솔 에러 0.
