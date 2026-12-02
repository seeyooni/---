# KBO 단장 모드 — 실시간 신인 드래프트 워룸(Live Draft War Room) 설계 명세

- **작성일**: 2026-12-02
- **대상 브랜치**: `feat/draft-live-warroom` (기준: `main` `5b32f95`)
- **변경 범위**: `src/gm-draft.js`, `src/gm-ui-offseason.js`, `src/gm-ui.js`, `index.html`, `tests/draft-live-warroom-test.js`, `tests/ui-modules-test.js`, `dist/kbo-gm.html`, `tests/verify.html`

---

## 1. 목적 및 배경

### 문제
현재 `#offPanel_draft`는 `파견·조사`(`draftFace_dispatch`) / `유망주 보드`(`draftFace_board`) / `드래프트 운영`(`draftFace_ops`) 3개 서브탭으로 분리되어 있다. 9월 23일 드래프트 당일에도 유망주 풀과 지명 진행 화면을 오가야 하고, 앞 순위 AI 구단 지명이 일괄 처리되어 단장이 워룸에 앉아 실시간으로 지명 상황을 지켜보며 직접 선수를 호명하는 현장감이 부족하다.

### 목표
1. **`유망주 보드`와 `드래프트 운영`을 하나의 「드래프트 워룸」으로 통합**해, 9월 23일 이전 준비부터 당일 실시간 지명까지 탭 이동 없이 한 화면에서 완결한다.
2. **1픽 단위 실시간 라이브 중계**(~500ms 간격, `일시정지/재개` · `내 차례까지 스킵` 지원)로 앞 순위 구단의 지명과 내 보드 가로채기를 실시간으로 보여주고, 내 차례가 오면 **`ON THE CLOCK`** 배너와 함께 유망주 풀/내 보드/추천 카드에서 즉시 호명 지명할 수 있게 한다.
3. **1~3R 직접 지명 + 4~11R 스카우트팀 위임** 기본 규칙을 유지하되, 4R 진입 시 **`[4~11R 스카우트팀 위임 완료]`**와 **`[4R도 계속 직접 지명]`** 중 선택할 수 있게 한다.

### 제약 조건
- 외부 런타임 의존성 0개, 기존 24개 `<script src="src/gm-*.js">` 모듈 구조 유지(신규 JS 소스 파일 추가 없음).
- `src/gm-match-sim.js` 무수정.
- 신규 드래프트 진행 경로에서 `Math.random()` 사용 금지(결정론적 시드 해시 사용).
- 기존 세이브 파일(`draftState`에 새 필드가 없는 레거시 세이브 포함) 100% 하위 호환.
- 모든 동적 UI 문자열 `esc()` 이스케이프.
- 데스크톱(`1440×900`), 태블릿(`768×1024`), 모바일(`375×812`) 3개 뷰포트에서 가로 오버플로 `0px`, 콘솔 에러 `0건`.

---

## 2. 엔진 설계 (`src/gm-draft.js`)

### 2.1 결정론적 시드 유틸 — `createDraftPickRng(year, round, overallPick)`
- 기존 `gm-draft.js`의 AI 평가(`evaluateProspectForTeam`)는 선택적 `rng` 함수를 받는다.
- `stepSingleDraftPick`에서 `options.rng`가 전달되지 않으면 `year`, `round`, `overallPick` 문자열을 32-bit FNV-1a + Mulberry32로 시드한 결정론 PRNG를 사용한다(`Math.random()` 호출 0회).

### 2.2 1픽 단위 순수 진행 — `stepSingleDraftPick(context, userChoice = null, options = {})`
- **전제**: `context.draftState`가 없으면 `initDraftSession(context, options)`로 초기화한다. 이미 `context.draftState.isCompleted === true`이면 `{ ok: true, status: "COMPLETED", pick: null, nextTurn: null, roundCompleted: false, isCompleted: true }`를 반환한다.
- **커서 모델**: 기존 `context.draftState.pending` (`{ round, index, picks }`)을 그대로 활용한다.
  - `pending`이 없으면 다음 미완료 라운드 `nextRound = completedRounds.length + 1`, `index = 0`, `picks = []`에서 시작한다.
- **4R+ 위임 경계 판정**:
  - `round >= DELEGATE_FROM_ROUND`(4)이고 `!context.draftState.manualRoundsOverride`이며 `options.forceManual !== true`이고 `userChoice == null`이면, 해당 라운드가 아직 시작되지 않았거나(`index === 0`) 유저 차례에 도달했을 때 `{ ok: true, status: "DELEGATE_READY", pick: null, nextTurn, roundCompleted: false, isCompleted: false }`를 반환해 UI가 위임/계속 지명 선택을 띄울 수 있게 한다.
  - `options.enableManualOverride === true`이면 `context.draftState.manualRoundsOverride = true`로 기록하고 계속 진행한다.
- **유저 차례 판정**:
  - 현재 슬롯 소유 구단(`getPickOwnerTeamId(context, round, draftOrder[index])`)이 `context.userTeamId`이고 `userChoice == null`이면 상태를 변경하지 않고 `pending`을 저장한 채 `{ ok: true, status: "AWAITING_USER", pick: null, nextTurn, roundCompleted: false, isCompleted: false }`를 반환한다.
- **1픽 실행**:
  - **AI 구단**: `isProspectDraftEligible`을 통과한 `context.draftPool` 유망주 중 `evaluateProspectForTeam` 최고점 유망주를 `executeSinglePick(..., "AI")`로 지명.
  - **유저 구단**: `userChoice === "PASS"` 또는 `{ pass: true }`면 PASS 기록(`selectionMethod: "USER_PASS"`), 문자열 `playerId`면 자격 검증 후 `executeSinglePick(..., "USER_MANUAL")`, `"AUTO"`면 스카우트 추천 1순위(`USER_AUTO`) 지명.
  - **내 보드 가로채기 플래그**: AI가 지명한 선수가 `context.myDraftBoard`에 포함되어 있었다면 반환 객체에 `snipedFromUserBoard: true`를 포함한다(그리고 `myDraftBoard` 정리는 기존 `getDraftBoard` 필터에 의해 자동 반영).
- **라운드/드래프트 종료 전이**:
  - `index + 1 < draftOrder.length`: `context.draftState.pending = { round, index: index + 1, picks }` 저장.
  - `index + 1 >= draftOrder.length`: `context.draftState.pending = null`, `completedRounds.push(round)`, `round === TOTAL_ROUNDS`이면 `isCompleted = true` 및 `context._lastDraftCompletedYear = context.currentYear || 2025`.
- **반환 형태**:
  ```js
  {
    ok: true,
    status: "PICKED" | "AWAITING_USER" | "DELEGATE_READY" | "COMPLETED",
    pick: pickRecord | null,
    snipedFromUserBoard: boolean,
    nextTurn: {
      round, pickInRound, overallPick, teamId, originalTeamId, isTradedPick, isUserTurn
    } | null,
    roundCompleted: boolean,
    isCompleted: boolean
  }
  ```

### 2.3 라이브 상태 스냅샷 — `getLiveDraftStatus(context)`
- UI가 매 틱마다 호출해 워룸 전체를 일관되게 렌더링하기 위한 읽기 전용 스냅샷 헬퍼:
  - `isCompleted`: 완료 여부
  - `currentRound`: 현재 진행 중(또는 다음 시작할) 라운드 (1~11)
  - `delegateFromRound`: `DELEGATE_FROM_ROUND` (4)
  - `manualRoundsOverride`: `Boolean(draftState.manualRoundsOverride)`
  - `isDelegateBoundary`: `currentRound >= DELEGATE_FROM_ROUND && !manualRoundsOverride && !isCompleted`
  - `slots`: 현재 라운드 10개 슬롯 배열 `[{ pickInRound, overallPick, teamId, originalTeamId, isTradedPick, isUserSlot, state: "DONE"|"CURRENT"|"UPCOMING", pick: pickRecord|null }]`
  - `currentTurn`: `state === "CURRENT"`인 슬롯의 턴 정보 또는 `null`
  - `isUserOnTheClock`: `Boolean(currentTurn && currentTurn.isUserSlot && !isDelegateBoundary)`
  - `allPicks`: `draftState.allPicks` (원본 배열 사본)
  - `totalPicksMade`: `allPicks.length`

### 2.4 하위 호환
- 기존 `initDraftSession`, `runDraftRound`, `prepareUserDraftTurn`, `runFullDraft`, `getRecommendedPicks`, `getDraftBoard`, `signUndraftedProspect` 시그니처와 동작은 일체 변경하지 않는다.
- `GM.Draft` 공개 객체에 `stepSingleDraftPick`, `getLiveDraftStatus` 2개 메서드를 추가한다.

---

## 3. UI & 인터랙션 설계 (`index.html`, `src/gm-ui-offseason.js`, `src/gm-ui.js`)

### 3.1 2면 서브탭 구조 & 딥링크 호환
- `#offPanel_draft`의 `.subtab-bar`를 2개 버튼으로 통합한다:
  - `data-draft-face="dispatch"` — **파견·조사** (`#draftFace_dispatch`: 기존 그대로 유지)
  - `data-draft-face="warroom"` — **드래프트 워룸** (`#draftFace_warroom`: 기존 `board` + `ops` 통합)
- `src/gm-ui.js`:
  - `DRAFT_FACES = ["dispatch", "warroom"]`
  - `applyDraftFace()`에서 레거시 값 `"board"` 또는 `"ops"`가 들어오면 `"warroom"`으로 자동 정규화한다.
  - 검색 팔레트(`COMMAND_ITEMS`)와 `ECHO_TARGET` / `DRAFT_WEEK` 딥링크의 `draftFace`를 `"warroom"`으로 갱신한다.

### 3.2 드래프트 워룸 레이아웃 (`#draftFace_warroom`)
1. **상단 라이브 드래프트 스테이지 (`#draftLiveStage`)**:
   - **상태 배너(`#draftStatusBanner`)**: 사전 기간(9/23 이전)에는 기존 스카우팅 안내 + 예상 지명 순서 표시. 9/23 개막 후에는 라이브 스테이지 헤더로 전환.
   - **현재 라운드 10구단 픽 트랙(`.draft-round-track`)**: 10개 구단 슬롯 칩을 가로 flex-wrap(모바일 2~5열 자동 줄바꿈)으로 표시. 완료 슬롯은 팀명+선수명, 현재 차례는 `.is-current` 강조, 우리 구단 슬롯은 `.is-user` 강조.
   - **ON THE CLOCK / 라이브 컨트롤 바(`.draft-live-controls`)**:
     - 개막 전: 라이브 버튼 비활성(또는 숨김), 사전 보드 구성 안내.
     - 개막 후 · 라이브 대기/정지 상태(아직 유저 차례 아님): **`[드래프트 라이브 입장 / 재개]`**, **`[내 차례까지 스킵]`**, **`[남은 라운드 일괄 완료]`**.
     - AI 라이브 중계 중(`STATE._draftLiveRunning === true`): 현재 지명 중 구단 표시 + **`[일시정지]`**, **`[내 차례까지 스킵]`**.
     - 우리 구단 차례(`isUserOnTheClock === true`): **`ON THE CLOCK — NR #K 우리 구단 지명 차례!`** 펄스 배너 + **`[스카우트 추천 1순위 지명]`**, **`[지명권 포기 (PASS)]`**, **`[남은 라운드 일괄 완료]`**.
     - 4R 위임 경계(`isDelegateBoundary === true`): **`1~3R 직접 지명 완료`** 안내 카드 + **`[4~11R 스카우트팀 위임 완료]`**(Primary), **`[4R도 계속 직접 지명]`**(Secondary).
2. **하단 2단 워룸 본문(`.draft-warroom-grid`)**:
   - 데스크톱(`> 960px`): `grid-template-columns: minmax(0, 1fr) 360px; gap: 14px;`
   - 태블릿/모바일(`<= 960px`): `grid-template-columns: 1fr;` (세로 스택, 가로 오버플로 `0px`)
   - **좌측 칼럼 — 유망주 탐색 & 즉시 지명**:
     - 보기 전환 칩(`전체 유망주 풀` / `내 드래프트 보드 (N)` / `스카우트 추천 TOP 6`) + 포지션 필터(`전체` / `투수` / `포수` / `내야` / `외야`).
     - 내 차례(`isUserOnTheClock`)일 때 유망주 풀 행, 내 보드 행, 추천 카드의 **`[NR 지명]`** 버튼이 즉시 활성화되어 클릭 1회로 지명 실행.
     - 사전 기간 또는 AI 턴일 때는 `[+ 내 보드]` / 상세 모달 열기 유지(지명 버튼은 `내 차례 대기` 비활성 안내).
     - 하단 `<details>` 접힘 섹션으로 기존 `draftPolicyBox`(4~11R 위임 방침), `boardAmateurBox`(아마추어 랭킹), `boardNpbBox`(NPB 풀) 배치.
   - **우측 칼럼 — 실시간 지명 피드 & 우리 구단 지명 결과**:
     - 상단: **실시간 전체 구단 지명 피드(`#draftLiveFeed`)** — 최신 픽이 맨 위에 쌓이는 스크롤 리스트(`max-height: 360px`). 우리 구단 픽은 강조 스타일, AI가 내 보드 유망주를 뽑은 픽은 **`내 보드 가로채기`** 배지 표시.
     - 하단: **우리 구단 지명 결과 리포트(`#draftMyPicksLog`)** — 기존 완료 후 자동 방출 정리 버튼(`#btnDraftAutoTrimNow`) 포함.

### 3.3 라이브 타이머 & 호명 연출 (`src/gm-ui.js`)
- `STATE`에 워룸 UI 상태 추가:
  - `draftWarroomView: "pool"` (`"pool" | "board" | "rec"`)
  - `draftPosFilter: "ALL"` (`"ALL" | "P" | "C" | "IF" | "OF"`)
  - `_draftLiveRunning: false`
  - `_draftLiveTimer: null`
  - `_draftSnipedIds: []` (이번 세션에서 AI에게 가로채기 당한 내 보드 선수 ID 목록)
- **라이브 루프 (`startDraftLiveLoop` / `stopDraftLiveLoop`)**:
  - `stopDraftLiveLoop()`는 `clearTimeout(STATE._draftLiveTimer)` + `_draftLiveTimer = null` + `_draftLiveRunning = false`를 수행하며, **다른 탭 이동(`navigateTo`), 서브탭 전환(`applyDraftFace`), 일시정지, 스킵, 일괄 완료, 새 게임/로드 시 반드시 호출**한다.
  - 각 틱(500ms)마다 `GM.Draft.stepSingleDraftPick(ctx, null)` 실행 → `renderDraftSubPanel()` 갱신.
  - `snipedFromUserBoard === true`이면 `showToast("⚡ 내 보드 유망주 [이름] 선수가 [구단]에 지명되었습니다!", "warn")` 알림.
  - `status === "AWAITING_USER"` 또는 `"DELEGATE_READY"` 또는 `"COMPLETED"`이면 즉시 `stopDraftLiveLoop()` 호출하고 정지.
- **내 차례까지 스킵 (`skipDraftToUserTurn`)**:
  - `stopDraftLiveLoop()` 후 최대 120회 안전 루프로 `stepSingleDraftPick(ctx, null)`을 동기 실행하여 `AWAITING_USER` / `DELEGATE_READY` / `COMPLETED`에 도달하면 중단하고 1회 렌더링.
- **유저 지명 실행 (`executeUserWarroomPick(choice)`)**:
  - `stepSingleDraftPick(ctx, choice)` 실행 → 지명 성공 시 `showMoment` 호명 연출(`"${pick.round}R 전체 ${pick.overallPick}순위 · ${teamName} 지명"`, `"${pick.playerName} (${pick.pos})"`) 출력 → 라운드에 남은 AI 픽이 있으면 자동으로 `startDraftLiveLoop()` 재개해 다음 라운드 내 차례까지 자연스럽게 이어지도록 진행.

---

## 4. 에러 처리 및 엣지 케이스

1. **9월 23일 이전 접근**: `canPickRookieDraftNow(ctx)`가 `false`이면 라이브 컨트롤을 숨기고 사전 준비 모드(내 보드 구성·유망주 풀 탐색·위임 방침 설정)로만 동작.
2. **트레이드된 지명권**: `getPickOwnerTeamId`를 그대로 사용하므로, 유저가 1R 지명권을 트레이드해 넘긴 경우 해당 라운드는 자동으로 스킵되어 다음 보유 라운드 차례에서 멈추고, 반대로 타 구단 지명권을 추가로 보유한 경우 한 라운드에 2번 `AWAITING_USER`가 정상 동작한다.
3. **이미 지명된 선수 중복 클릭 방지**: `executeUserWarroomPick`은 `isUserOnTheClock`과 `draftPool` 내 존재 여부를 확인해 중복 지명을 차단한다.
4. **레거시 세이브 호환**: `draftState`가 없거나 `pending`/`manualRoundsOverride`가 없는 구 세이브에서도 `getLiveDraftStatus`가 안전하게 기본값을 반환한다.

---

## 5. 테스트 및 검증 계획

1. **신규 단위·통합 테스트 (`tests/draft-live-warroom-test.js`)** — TDD(RED → GREEN):
   - `stepSingleDraftPick` 1픽 단위 순차 진행 및 유저 차례(`AWAITING_USER`) 정지 검증
   - 유저 수동 지명(`playerId`), 추천 자동(`"AUTO"`), 지명권 포기(`"PASS"`) 및 호명 후 잔여 AI 픽 정상 이어가기
   - 내 보드 유망주가 AI에게 먼저 지명될 때 `snipedFromUserBoard === true` 감지
   - 4R 경계에서 `DELEGATE_READY` 반환 + `enableManualOverride: true` 시 4R 직접 지명 계속하기 + 위임 완료 시 4~11R 일괄 완료
   - 트레이드된 지명권(유저가 1R에 2픽 보유 / 0픽 보유) 정상 처리
   - 동일 시드 재현 시 100% 결정론 일치 (`Math.random()` 미사용)
   - `getLiveDraftStatus` 스냅샷 구조 및 레거시 세이브(`pending`/`manualRoundsOverride` 부재) 호환성
2. **기존 테스트 & 빌드 검증**:
   - `tests/ui-modules-test.js` 업데이트 (워룸 DOM/함수 존재 검증)
   - `node tools/build.mjs`, `node tools/sync-tests.mjs`, `npm run build:check`, `npm run sync-tests:check`
   - 전체 12개 테스트 스위트 PASS (`TOTAL FAILED SUITES: 0`)
3. **Playwright 3-뷰포트 실렌더 검증**:
   - `1440×900`, `768×1024`, `375×812`에서 드래프트 워룸 사전 상태 + 9월 23일 라이브 진행 + ON THE CLOCK 직접 지명 흐름 확인, 가로 오버플로 `0px`, 콘솔 에러 `0건`.
