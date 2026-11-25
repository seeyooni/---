# 스카우팅·드래프트 v2 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** KBO 단장 모드의 기존 스카우팅·신인 드래프트 파이프라인(`src/gm-draft.js`, `src/gm-ui.js`)에 정성 스카우팅 리포트, 핵심 타겟 워크아웃(연 5회), 나만의 드래프트 보드(최대 20명·4~11R 위임 우선 지명), 당일 소진 예측 및 스틸/리치 태그를 추가한다.

**Architecture:** 새 모듈을 신설하지 않고 `src/gm-draft.js`에 순수 계산 함수와 얇은 컨텍스트 상태(`context.draftBoard`, `context.draftWorkouts`, `context.draftPolicy.preferBoard`, `player.workoutDoneYear`)를 추가해 `KBO_GM.Draft`로 export한다. `src/gm-storage.js`의 `hydratePlayer`/`hydrateContext`가 동적 속성을 자동 보존하므로 스키마/스토리지 파일은 건드리지 않는다. UI는 `src/gm-ui.js` 기존 유망주 모달(`openPlayerModal`)과 스카우팅 3면(`renderDraftSubPanel`, `renderDraftPoolTableHtml`)에 최소 침습으로 통합한다.

**Tech Stack:** Vanilla ES/UMD JavaScript (`src/*.js`), `index.html`, `dist/kbo-gm.html` (`node tools/build.mjs`), Node.js `node:assert` + `tests/_lib.js` (`node:vm`), `ego-browser` + `tools/uicheck.mjs`.

**Spec:** `docs/superpowers/specs/2026-11-25-scouting-draft-v2-design.md`

---

## Global Constraints

- **정보·전략 전용**: 워크아웃·드래프트 보드·소진 예측은 정보 공개와 유저 지명 의사결정/위임 우선순위만 변경하며, 선수 능력치·계약금·입단 사기·AI 구단 지명 로직(`runDraftRound`의 `else` AI 분기)은 절대 수정하지 않는다.
- **KBO 규약 불변**: 11R 구조, 1~3R 직접 지명 / 4~11R 위임, `isProspectDraftEligible` 자격 규칙(고3·대2 얼리·대4·독립)은 그대로 유지한다.
- **구세이브 하위호환**: `context.draftBoard`, `context.draftWorkouts`, `context.draftPolicy.preferBoard`, `player.workoutDoneYear`가 없는 구세이브에서도 모든 함수가 기본값으로 안전하게 동작한다.
- **테스트 환경 주의**: `tests/_lib.js`는 `node:vm` realm을 사용하므로 반환 배열을 호스트 `[]`와 `assert.deepStrictEqual`로 비교하지 말고 `Array.from(...)` 또는 길이/요소별 `assert.strictEqual`로 검증한다.
- **XSS 방지**: `src/gm-ui.js`에 삽입하는 모든 동적 문자열은 `esc()`로 이스케이프한다.
- **금지 영역**: `.playwright-mcp/`, `야구 규칙 PDF/`는 건드리지 않는다.

## Review Focus

- `getProspectScoutProfile`가 완전 순수 함수인지(난수 호출·객체 변경 없음) 및 `BASIC`/`MID`/`DEEP` 3단계 잠금 경계(50%, 80%, `workoutDoneYear === currentYear`)가 정확한지.
- `runProspectWorkout`이 비자격 선수·중복 실행·연 5회 초과를 안전하게 차단하고, 성공 시 `scoutProgress >= 92`, `scoutError.isExact = true`, `needsRecheck` 제거를 보장하는지.
- `runDraftRound` 4~11R 위임에서 `preferBoard !== false`일 때 보드 최상위 자격 선수를 우선 지명(`USER_BOARD_DELEGATED`)하고, AI 구단 분기와 `verify:fast` 기준선에 0 영향을 주는지.
- `estimatePickAvailability`가 `draftState.pending`·`round1Order`·트레이드 지명권(`getPickOwnerTeamId`)을 반영해 `ON_CLOCK`/`NO_PICK`/`LIKELY_GONE`/`CONTESTED`/`SAFE`를 정확히 판정하는지.

---

### Task 1: 정성 스카우팅 프로필 & 핵심 타겟 워크아웃 (`src/gm-draft.js`)

**Files:**
- Modify: `src/gm-draft.js` (신규 상수·함수 추가 및 return export 등록)
- Create: `tests/scouting-v2-test.js` (`T1`, `T2` 작성)

- [ ] **Step 1: `tests/scouting-v2-test.js`에 `T1`(정성 프로필) · `T2`(워크아웃) 실패 테스트 작성**

`tests/negotiation-v2-test.js`와 동일한 `check(name, fn)` 러너 구조로 `tests/scouting-v2-test.js`를 생성한다:
- `T1`: `getProspectScoutProfile(prospect, ctx)` 검증
  - `scoutProgress = 30` (`BASIC`): `stage === "BASIC"`, `archetype === null`, `strength === null`, `weakness === null`, `traits.length === 0`, `traitsLocked === true`, `opinion === null`, `potentialRange.exact === false`
  - `scoutProgress = 60` (`MID`): `stage === "MID"`, `archetype` 존재(`RAW_UPSIDE`/`PRO_READY`/`BALANCED`), `strength`/`weakness` 한국어 라벨 존재, `traitsLocked === true`, `opinion === null`
  - `scoutProgress = 85` (`DEEP`), `iron: true`, `lateBloom: true`: `stage === "DEEP"`, `traitsLocked === false`, `traits`에 `IRON`과 `LATE_BLOOM` 포함, `opinion.split === true` + `bull`/`bear` 문자열 존재
  - 결정론 검증: 동일 입력으로 2회 호출 시 `potentialRange`와 `opinion`이 동일
- `T2`: `runProspectWorkout` & `getWorkoutStatus` 검증
  - 초기 상태 `used === 0`, `limit === 5`, `remaining === 5`
  - 비자격 유망주(고1/2 등 `!isProspectDraftEligible(p)`) 호출 시 `{ ok: false }` 반환, 횟수 미차감
  - 자격 유망주 호출 시 `{ ok: true }`, `p.workoutDoneYear === ctx.currentYear`, `p.scoutProgress >= 92`, `p.needsRecheck === undefined`, `GM.isScoutExactRecord(p.scoutError) === true`, `profile.stage === "DEEP"`, `profile.potentialRange.exact === true`, `remaining === 4`
  - 같은 선수 재호출 시 `{ ok: false }`, `remaining === 4` 유지
  - 서로 다른 자격 유망주 총 5명 완료 후 6번째 시도 시 `{ ok: false }`, `remaining === 0`
  - `ctx.currentYear += 1` 후 `getWorkoutStatus(ctx)`는 `used === 0`, `remaining === 5`로 리셋

- [ ] **Step 2: 테스트 실행해 RED 확인**

Run: `node tests/scouting-v2-test.js`
Expected: `FAIL T1 ...`, `FAIL T2 ...` (신규 함수 미정의)

- [ ] **Step 3: `src/gm-draft.js`에 정성 스카우팅 프로필 & 워크아웃 구현**

`src/gm-draft.js`에 다음 상수·함수를 추가하고 `return { ... }`에 export한다:
- `WORKOUT_LIMIT_PER_YEAR = 5`
- 투수/타자 스탯 한국어 라벨 맵:
  - 투수: `{ control: "제구", stuff: "구위", velo: "구속", stamina: "체력", movement: "무브먼트" }`
  - 타자: `{ contact: "컨택", power: "파워", speed: "주력", defense: "수비", eye: "선구안" }`
- `hashStr(str)`: 결정론적 32-bit 정수 해시(내부 헬퍼, 난수 미사용)
- `getProspectScoutProfile(prospect, context)`:
  - 스펙 §3.1 그대로 구현: `stage` (`BASIC`/`MID`/`DEEP`), `archetype` (`headroom >= 16` → `RAW_UPSIDE` `"원석 · 고천장"`, `<= 7` → `PRO_READY` `"즉시전력형"`, 그 외 `BALANCED` `"균형 성장형"`), `strength`/`weakness` (최상·최하 스탯 `{ key, label, text }`), `traits` + `traitsLocked`, `potentialRange` (`{ low, high, exact }`), `opinion` (`{ split, label, bull, bear }`).
  - 주의: `prospect.getTrueOvr`가 함수가 아닌 mock 객체여도 `typeof prospect.getTrueOvr === "function" ? prospect.getTrueOvr() : (prospect.ovr || 60)`로 안전 처리.
- `getWorkoutStatus(context)`:
  - `year = (context && context.currentYear) || 2025`
  - `st = context && context.draftWorkouts && context.draftWorkouts.year === year ? context.draftWorkouts : null`
  - `ids = st && Array.isArray(st.playerIds) ? st.playerIds.slice() : []`
  - 반환: `{ year, used: ids.length, limit: WORKOUT_LIMIT_PER_YEAR, remaining: Math.max(0, WORKOUT_LIMIT_PER_YEAR - ids.length), playerIds: ids }`
- `runProspectWorkout(context, playerId)`:
  - 스펙 §3.2 그대로 구현. 성공 시 `p.scoutProgress = Math.max(Number(p.scoutProgress) || 0, 92)`, `delete p.needsRecheck`, `p.scoutedAt = context.currentDate || null`, `if (typeof p.updateScoutingReport === "function") p.updateScoutingReport(context.scoutLevel || 1, false);`, `if (p.scoutError) { p.scoutError.isExact = true; p.scoutError.scoutProgress = p.scoutProgress; }` 설정.

- [ ] **Step 4: 테스트 실행해 GREEN 확인 및 커밋**

Run: `node tests/scouting-v2-test.js`
Expected: `PASS T1`, `PASS T2` (0 failures)

Commit (`git commit -F` UTF-8): `feat(draft): 정성 스카우팅 리포트 및 핵심 타겟 워크아웃(연 5회) 추가`

---

### Task 2: 나만의 드래프트 보드 & 4~11R 위임 우선 지명 (`src/gm-draft.js`)

**Files:**
- Modify: `src/gm-draft.js` (`getDraftPolicy`, `runDraftRound`, 보드 API 추가 및 export)
- Modify: `tests/scouting-v2-test.js` (`T3`, `T4` 추가)

- [ ] **Step 1: `tests/scouting-v2-test.js`에 `T3`(드래프트 보드) · `T4`(4~11R 위임 우선 지명) 실패 테스트 작성**

- `T3`: `toggleDraftBoard` / `moveDraftBoard` / `getDraftBoard` 검증
  - 자격 유망주 추가/제거 토글 동작
  - 비자격 유망주 추가 시 `{ ok: false }`
  - 순서 이동(`moveDraftBoard(ctx, id, -1)` / `+1`)이 정확히 스왑되며 경계(0, length-1) 클램프됨
  - 20명 추가 후 21번째 추가 시 `{ ok: false }` (`DRAFT_BOARD_MAX === 20`)
  - `draftPool`에서 제거된 선수는 `getDraftBoard(ctx)` 결과에서 자동 제외됨
- `T4`: 4R 위임 지명 연동 검증
  - `preferBoard: true`(기본값)에서 보드 1순위 유망주(추천 순위가 낮아도)가 4R 유저 차례에 지명되고 `selectionMethod === "USER_BOARD_DELEGATED"` 기록
  - `preferBoard: false`로 설정 시 보드 1순위 대신 기존 `policyScore` 추천 1순위가 지명되고 `selectionMethod === "SCOUT_DELEGATED"` 기록
  - AI 구단 지명은 유저 보드 유무와 무관하게 동일하게 동작

- [ ] **Step 2: 테스트 실행해 RED 확인**

Run: `node tests/scouting-v2-test.js`
Expected: `T1`, `T2` PASS, `T3`, `T4` FAIL

- [ ] **Step 3: `src/gm-draft.js`에 드래프트 보드 API 및 4~11R 위임 분기 구현**

- `DRAFT_BOARD_MAX = 20`
- `getDraftBoard(context)`:
  - `ids = Array.isArray(context && context.draftBoard) ? context.draftBoard : []`
  - `pool = Array.isArray(context && context.draftPool) ? context.draftPool : []`
  - `ids` 순서대로 `pool`에서 찾아 `isProspectDraftEligible(p)`인 선수 객체 배열 반환(중복 ID 제거).
- `toggleDraftBoard(context, playerId)`:
  - `!context`이면 `{ ok: false, reason: "컨텍스트가 없습니다." }`
  - `if (!Array.isArray(context.draftBoard)) context.draftBoard = [];`
  - 이미 있으면 splice 제거 → `{ ok: true, added: false, boardIds: context.draftBoard.slice() }`
  - 없으면 `draftPool` 조회 + `isProspectDraftEligible(p)` 확인. 유효하지 않으면 `{ ok: false, reason }`.
  - 현재 유효 보드(`getDraftBoard(context)`) 길이가 `DRAFT_BOARD_MAX` 이상이면 `{ ok: false, reason: "드래프트 보드는 최대 20명까지 담을 수 있습니다." }` (먼저 `context.draftBoard`에서 풀에 없는 죽은 ID를 정리한 뒤 판정).
  - push 후 `{ ok: true, added: true, boardIds: context.draftBoard.slice() }`.
- `moveDraftBoard(context, playerId, delta)`:
  - `!context || !Array.isArray(context.draftBoard)`이면 `{ ok: false, boardIds: [] }`
  - 현재 `idx = context.draftBoard.indexOf(playerId)`. 없으면 `{ ok: false, boardIds: context.draftBoard.slice() }`.
  - `nextIdx = clamp(idx + (delta < 0 ? -1 : 1), 0, context.draftBoard.length - 1)`.
  - 스왑 후 `{ ok: true, boardIds: context.draftBoard.slice() }`.
- `getDraftPolicy(context)`:
  - 기존 반환 객체에 `preferBoard: p.preferBoard !== false` 추가.
- `runDraftRound` 567~580줄(`isUserTeam && round >= DELEGATE_FROM_ROUND`):
  - `const policy = getDraftPolicy(context);`
  - `const boardFirst = policy.preferBoard ? getDraftBoard(context)[0] || null : null;`
  - `if (boardFirst) { chosenProspect = boardFirst; selectionMethod = "USER_BOARD_DELEGATED"; } else { /* 기존 policyScore 추천 로직 그대로 */ }`
  - `executeSinglePick` 419줄의 `method` 매핑은 `selectionMethod === "USER_MANUAL" ? "DIRECT" : selectionMethod === "AI" ? "AI" : "DELEGATED"`이므로 `USER_BOARD_DELEGATED`도 자동으로 `"DELEGATED"`로 기록된다.
- `return { ... }`에 `DRAFT_BOARD_MAX`, `getDraftBoard`, `toggleDraftBoard`, `moveDraftBoard` export 추가.

- [ ] **Step 4: 테스트 실행해 GREEN 확인 및 커밋**

Run: `node tests/scouting-v2-test.js`
Expected: `T1`~`T4` 전부 PASS

Commit (`git commit -F` UTF-8): `feat(draft): 나만의 드래프트 보드(20명) 및 4~11R 위임 우선 지명 연동`

---

### Task 3: 당일 소진 예측 & 스틸/리치 태그 + 구세이브 하위호환 (`src/gm-draft.js`)

**Files:**
- Modify: `src/gm-draft.js` (`estimatePickAvailability`, `getDraftValueTag` 추가 및 export)
- Modify: `tests/scouting-v2-test.js` (`T5`, `T6` 추가)

- [ ] **Step 1: `tests/scouting-v2-test.js`에 `T5`(소진 예측·스틸/리치) · `T6`(구세이브 하위호환) 실패 테스트 작성**

- `T5`:
  - `estimatePickAvailability(ctx, playerId, roundNumber)`:
    - 유저 차례가 맨 앞(`startIdx === userIdx`, 또는 `pending.index`가 유저 순번) → `status === "ON_CLOCK"`, `picksBeforeUser === 0`
    - 유저 앞 순번에 타 구단이 존재하고 최상위 추천 선수 조회 시 → `status === "LIKELY_GONE"` 또는 `"CONTESTED"`, `picksBeforeUser > 0`, `threats.length >= 1`
    - 하위권 유망주(앞 구단 Top 3 미포함) 조회 시 → `status === "SAFE"`, `threats.length === 0`
    - 유저가 해당 라운드 지명권을 타 구단에 트레이드해 지명권이 없는 경우 → `status === "NO_PICK"`
  - `getDraftValueTag(prospect, overallPick)`:
    - `rank = 5, overallPick = 12` (`diff = +7`) → `code === "STEAL"`, `label === "스틸"`
    - `rank = 25, overallPick = 15` (`diff = -10`) → `code === "REACH"`, `label === "리치"`
    - `rank = 10, overallPick = 12` (`diff = +2`) → `code === "FAIR"`, `label === "적정"`
    - `draftProjection` 없음 → `null`
- `T6`: 구세이브 하위호환
  - `delete ctx.draftBoard; delete ctx.draftWorkouts; delete ctx.draftPolicy;` 및 유망주 `delete p.workoutDoneYear;` 상태에서 `getDraftPolicy`, `getWorkoutStatus`, `getDraftBoard`, `getProspectScoutProfile`, `estimatePickAvailability`, `getDraftValueTag` 모두 예외 없이 정상 기본값 반환.

- [ ] **Step 2: 테스트 실행해 RED 확인**

Run: `node tests/scouting-v2-test.js`
Expected: `T1`~`T4` PASS, `T5`, `T6` FAIL

- [ ] **Step 3: `src/gm-draft.js`에 `estimatePickAvailability` · `getDraftValueTag` 구현**

- `estimatePickAvailability(context, playerId, roundNumber = 1)`:
  - `round = clamp(Number(roundNumber) || 1, 1, TOTAL_ROUNDS)`
  - `baseOrder = (context.draftState && (round === 1 && Array.isArray(context.draftState.round1Order) ? context.draftState.round1Order : context.draftState.draftOrder)) || getDraftOrder(context, { round })`
  - `owners = baseOrder.map((origId) => getPickOwnerTeamId(context, round, origId))`
  - `pending = context.draftState && context.draftState.pending && context.draftState.pending.round === round ? context.draftState.pending : null`
  - `startIdx = pending ? pending.index : 0`
  - `userIdx = owners.findIndex((tid, idx) => idx >= startIdx && tid === context.userTeamId)`
  - 스펙 §3.4 판정 그대로: `NO_PICK` / `ON_CLOCK` / `LIKELY_GONE`(앞 구단 Top 2) / `CONTESTED`(앞 구단 Top 3) / `SAFE`.
  - 동일 타 구단이 앞에 여러 픽을 가졌더라도 `getRecommendedPicks(context, ownerId, 5, round)`는 `ownerId`별 캐시(함수 로컬 Map)로 1회만 계산하고, `threats`에 팀명은 중복 없이 `getTeamShortName(context, ownerId)`로 넣는다.
- `getDraftValueTag(prospect, overallPick)`:
  - 스펙 §3.4 그대로 구현 (`diff = overallPick - projRank`, `>= 6` STEAL, `<= -8` REACH, 그 외 FAIR).
- `return { ... }`에 `estimatePickAvailability`, `getDraftValueTag` export 추가.

- [ ] **Step 4: 테스트 실행해 GREEN 확인 및 커밋**

Run: `node tests/scouting-v2-test.js`
Expected: `T1`~`T6` 전부 PASS

Commit (`git commit -F` UTF-8): `feat(draft): 당일 소진 예측 및 스틸·리치 가치 태그 추가`

---

### Task 4: UI 통합 (`index.html`, `src/gm-ui.js`)

**Files:**
- Modify: `index.html` (`draftFace_board`에 `<div id="myDraftBoardBox"></div>`, `draftFace_ops`에 `<div id="draftOpsBoardQuickBox"></div>` 2줄 추가)
- Modify: `src/gm-ui.js` (`openPlayerModal`, `renderDraftPoolTableHtml`, `renderDraftSubPanel`, 클릭 이벤트 핸들러)

- [ ] **Step 1: `index.html`에 최소 컨테이너 2개 추가**

- `draftFace_board` 내 `<div id="draftRecGrid" ...>` 바로 위에 `<div id="myDraftBoardBox"></div>` 추가.
- `draftFace_ops` 내 `<div id="draftPolicyBox"></div>` 바로 위에 `<div id="draftOpsBoardQuickBox"></div>` 추가.

- [ ] **Step 2: `src/gm-ui.js` — 유망주 리포트 모달 (`openPlayerModal`, `poolType === "draft"`) 통합**

- `poolType === "draft"`일 때만 `GM.Draft.getProspectScoutProfile(player, ctx)` + `GM.Draft.getWorkoutStatus(ctx)` + `GM.Draft.getDraftBoard(ctx)`를 조회.
- 평가 섹션 하단에 액션 버튼 행 추가:
  - 워크아웃 버튼: `data-prospect-workout="${esc(player.id)}"` (`워크아웃 실시 (잔여 N/5)` / 완료 시 `disabled` `워크아웃 완료` / 비자격·한도 소진 시 `disabled`)
  - 보드 토글 버튼: `data-draft-board-toggle="${esc(player.id)}"` (`★ 내 보드 추가` / `★ 보드에서 제거`, 비자격 시 `disabled`)
- 평가 섹션 아래에 **스카우팅 정성 리포트** `<section class="modal-section">` 추가:
  - 조사 단계 배지(`초동`/`중간`/`정밀·심층`), 성장형(`원석 · 고천장` 등), 잠재력 추정 범위(`low~high` 또는 확정), 강점/약점, 숨은 특성(`철완 · 내구 우수`/`대기만성형`, 미공개 시 `"조사 80% 또는 워크아웃 후 공개"`), 스카우트 이견(충돌 시 고평가파 vs 신중파 2줄, 일치 시 공통 평가 1줄).

- [ ] **Step 3: `src/gm-ui.js` — 유망주 보드 면 & 드래프트 운영 면 통합**

- 헬퍼 `renderMyDraftBoardHtml(ctx, { isDone, canPickNow, nextRound })`:
  - `myDraftBoardBox`에 내 드래프트 보드 카드(최대 20명, 잔여 워크아웃 `N/5`) 렌더링.
  - 찜한 선수가 없으면 안내 1줄. 있으면 순서표(`1..N`), 이름/포지션/추정 OVR, 드래프트 진행 중(`canPickNow`)일 때 `estimatePickAvailability` 배지(`잔류 유력`/`경합 주의`/`소진 유력`/`지금 지명 가능`) + 예상 순번 기준 `getDraftValueTag` 배지(`스틸`/`리치`), `↑`(`data-draft-board-move="${p.id}:-1"`), `↓`(`data-draft-board-move="${p.id}:1"`), `×`(`data-draft-board-toggle="${p.id}"`) 버튼 제공.
- `renderDraftPoolTableHtml(ctx, { isDone, canPickNow, nextRound })`:
  - 각 행 이름 옆에 워크아웃 완료(`워크아웃`) / 스카우트 이견(`의견충돌`) 컴팩트 태그 표시(DEEP 공개된 경우에만 이견 표시).
  - 동작 열에 `★` / `☆` 보드 토글 버튼(`data-draft-board-toggle="${p.id}"`)을 지명 버튼 옆에 컴팩트하게 배치(자격자만).
- `renderDraftSubPanel()`:
  - `renderMyDraftBoardHtml` 호출.
  - `draftOpsBoardQuickBox`: `canPickNow && nextRound < DELEGATE_FROM_ROUND`일 때 내 보드 상위 최대 5명 원클릭 `[${nextRound}R 지명]` 버튼(`data-draft-pick="${p.id}"`) + 소진 예측/스틸·리치 배지 카드 표시(보드 비어 있으면 미표시).
  - `draftPolicyBox`: `내 보드 우선 지명` 체크박스(`<label class="tiny"><input type="checkbox" id="draftPreferBoardCheck" ${pol.preferBoard ? "checked" : ""}> 내 보드 우선 지명</label>`) 추가.
  - `data-save-draft-policy` 핸들러에서 `preferBoard: $("draftPreferBoardCheck") ? $("draftPreferBoardCheck").checked : true` 저장.

- [ ] **Step 4: `src/gm-ui.js` — 신규 클릭 이벤트 핸들러 3종 연결**

기존 `data-save-draft-policy` 근처 클릭 위임 핸들러에 3개 분기 추가:
1. `[data-prospect-workout]`: `GM.Draft.runProspectWorkout(STATE.ctx, pid)` 호출 → 토스트 → `renderAll()` + 모달이 열려 있으면 `openPlayerModal(pid, null, "draft")` 재렌더.
2. `[data-draft-board-toggle]`: `e.stopPropagation()` 후 `GM.Draft.toggleDraftBoard(STATE.ctx, pid)` 호출 → 토스트 → `renderAll()` + 모달 열려 있으면 재렌더.
3. `[data-draft-board-move]`: `e.stopPropagation()` 후 `pid:delta` 파싱 → `GM.Draft.moveDraftBoard(STATE.ctx, pid, Number(delta))` → `renderAll()`.

- [ ] **Step 5: 빌드 및 문법 점검 후 커밋**

Run: `npm run build && npm run build:check`
Expected: `dist/kbo-gm.html` 갱신 및 `--check` PASS

Commit (`git commit -F` UTF-8): `feat(ui): 스카우팅 v2 정성 리포트·워크아웃·드래프트 보드·소진 예측 UI 통합`

---

### Task 5: 전체 회귀 검증, 브라우저 스모크, 문서 갱신

**Files:**
- Modify: `docs/STATE.md` (스카우팅·드래프트 v2 반영 및 검증 결과 갱신)

- [ ] **Step 1: 단위·회귀 테스트 및 기준선 게이트 실행**

Run:
- `node tests/scouting-v2-test.js`
- `node tests/negotiation-v2-test.js`
- `node tests/soak-i01-i03-test.js`
- `npm run verify:fast`
- `npm run build:check`

Expected: 전부 PASS, `docs/baseline.json` 지표 회귀 없음.

- [ ] **Step 2: 브라우저 `uicheck` 6케이스 + 스카우팅 v2 스모크 실행**

1. `%TEMP%\opencode\ui-serve.js` 정적 서버(`127.0.0.1:8645`) 임시 기동
2. `ego-browser nodejs -e "await import('file:///.../tools/uicheck.mjs')"` 6케이스 PASS 확인
3. 스카우팅 v2 스모크 스크립트(ego-browser):
   - 새 게임 시작 → 오프시즌/스카우팅 탭 이동 → 유망주 행 클릭해 모달 오픈 → 정성 스카우팅 리포트 카드·워크아웃 버튼 클릭(잔여 5→4, 정밀·심층 전환)·보드 추가 버튼 클릭 확인
   - 유망주 보드 면에서 내 드래프트 보드 카드·`↑`/`↓` 이동·`×` 제거 확인
   - 콘솔 에러 0 확인
4. 정적 서버 종료

- [ ] **Step 3: `docs/STATE.md` 갱신 및 최종 커밋**

`docs/STATE.md`의 최근 완료 항목·모듈 책임(`gm-draft.js`, `gm-ui.js`)·테스트 목록(`tests/scouting-v2-test.js`)을 갱신하고 `npm run build:check`로 마감 확인 후 커밋한다.

Commit (`git commit -F` UTF-8): `docs: 스카우팅·드래프트 v2 구현 및 검증 결과 STATE.md 반영`
