# 구단 영구결번 · 명예의 전당 (Hall of Fame & Retired Numbers) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 기존 자동 영구결번(`WAR >= 25`)을 단장 직접 결정(영구결번 지정 / 은퇴식 개최 / 보류)으로 전환하고, 명예의 전당 헌액·전용 갤러리 UI·팬심/관중/레전드 유니폼 경제 보너스를 연결한다.

**Architecture:** 18모듈 계약을 유지하며 `src/gm-legacy.js`(`KBO_GM.Legacy`)에 후보 판정·예우 결정·HoF 점수/헌액·프레스티지 보너스 로직을 통합한다. `src/gm-economy.js`는 `getClubPrestigeBonus()` 읽기 호출과 `team.honorBoost` 주간 차감만 수행하고, `src/gm-ui.js`와 `index.html`은 `기록실 > 명예의 전당` 서브탭과 단장실 비차단 알림 배너를 제공한다.

**Tech Stack:** Vanilla JavaScript (UMD/IIFE, `window.KBO_GM`), Static HTML/CSS (`index.html`), Node.js `node:assert/strict` + `node:vm` tests, Playwright browser QA.

**Spec:** `docs/superpowers/specs/2026-11-30-hall-of-fame-retired-numbers-design.md`

## Global Constraints

- 외부 의존성 0, `index.html`의 18개 `<script src="src/gm-*.js">` 모듈 계약 유지 (`npm run build:check`, `npm run sync-tests:check` 통과 필수).
- 기존 세이브 100% 하위 호환: `hallOfFame`/`pendingHonors`/`honorBoost` 누락 상태 및 4필드 구버전 `team.retiredNumbers` 무손실 처리.
- 실존 KBO 과거 영구결번 사전 주입 금지(게임 내 은퇴 선수 기반).
- 모든 UI 동적 문자열(선수명·구단명·헌사·수상명)은 `esc()`로 이스케이프(XSS 차단).
- 예산 단위 만원(`team.budget`), `야구 규칙 PDF/` 및 `.playwright-mcp/` 수정 금지.

## Review Focus

1. **중복 은퇴식 부스트 병합 시 약화 방지**: 이미 6주·관중+6%p·유니폼+20% 부스트가 활성인 구단이 4주·관중+3%p·유니폼+10% `CEREMONY_ONLY`를 추가 개최해도 `weeksLeft`/`attBonus`/`uniformBoost`가 줄어들지 않고 각 필드의 최댓값이 유지되어야 한다(Task 1 테스트 고정).
2. **배번 0번(정수 `0`) 및 배번 누락(`null`/범위 밖) 처리**: `0`은 유효 배번(falsy 체크 함정 주의: `Number.isInteger(num) && num >= 0 && num <= 99`)으로 영구결번 등록이 가능해야 하며, `null`/`undefined`/`-1`/`100`은 `RETIRE_NUMBER` 및 `retireNumberRetroactively`에서 `{ ok: false }`로 차단되어야 한다(Task 1 테스트 고정).
3. **구버전 세이브의 4필드 `retiredNumbers` 호환**: `{ number: 10, playerId: "p1", name: "김전설", year: 2028 }` 형태만 들어있는 레거시 세이브에서도 `getClubPrestigeBonus()`, 중복 배번 가드, UI 영구결번 월 렌더링이 예외 없이 동작해야 한다(Task 1 & Task 3 테스트 고정).
4. **프레스티지 보너스 0일 때 팬심 하한 미개입**: 영구결번 0명·전당 0명인 팀은 `fanFloorBonus === 0`이므로 `settleWeeklyEconomy()`가 기존 `fanRatio < 25` 상태를 강제로 25로 끌어올려 기존 회귀 테스트를 깨뜨리면 안 된다(Task 2 테스트 고정).
5. **보류 후 사후 영구결번 → HoF 점수 재계산 연동**: 은퇴 시 `DEFER`로 보류되어 `hofScore`가 55점(미달)이었던 선수가 사후 영구결번(+8점 → 63점)을 지정받으면 `retiredArchive`의 `hofScore`가 갱신되어 즉시 명예의 전당 헌액 가능 후보로 전환되어야 한다(Task 1 테스트 고정).

---

### Task 1: Core Hall of Fame & Retired Number Engine (`src/gm-legacy.js`)

**Files:**
- Modify: `src/gm-legacy.js` (`ensureLegacyState`, `archiveDepartures`, 신규 HoF/예우 API 추가 및 export)
- Create: `tests/hall-of-fame-test.js`

**Interfaces:**
- Consumes: `src/gm-legacy.js` 기존 `careerTotals`, `awardsSummaryOf`, `LEGEND_WAR(25)`, `team.retiredNumbers`, `team.budget`, `team.fanRatio`
- Produces (`KBO_GM.Legacy` exports):
  - `HOF_USER_THRESHOLD` (`60`), `HOF_AI_THRESHOLD` (`65`), `HONOR_COSTS` (`{ RETIRE_NUMBER: 30000, CEREMONY_ONLY: 10000, DEFER: 0, HOF_INDUCT: 20000, POSTHUMOUS: 30000 }`)
  - `computeHofScore(entry) -> { score: number, breakdown: { warPts, awardPts, loyaltyPts, retiredPts } }`
  - `buildTribute(entry) -> string`
  - `decideRetirementHonor(context, playerId, decision) -> { ok: boolean, message: string, entry?: object }`
  - `retireNumberRetroactively(context, playerId) -> { ok: boolean, message: string, entry?: object }`
  - `inductToHallOfFame(context, playerId) -> { ok: boolean, message: string, hofEntry?: object }`
  - `cleanupExpiredPendingHonors(context) -> number`
  - `getClubPrestigeBonus(context, team) -> { retiredCount, hofCount, uniformBonus, attBonus, fanFloorBonus, activeBoost }`
  - `getHofCandidates(context, teamId) -> { inductable: object[], posthumousEligible: object[] }`

- [ ] **Step 1: Write failing unit tests in `tests/hall-of-fame-test.js`**

Write ESM test script using `node:assert/strict` + `node:vm` loading `src/gm-schema.js` and `src/gm-legacy.js` covering:
- T1: `archiveDepartures` — user team retiree meeting WAR>=12 OR `teamSeasons>=7` OR major award (MVP/신인왕/GG/타이틀) goes to `context.pendingHonors` with `honorDecision: "PENDING"` and does NOT auto-retire jersey number; non-qualifying user retiree is archived without pending honor.
- T2: `archiveDepartures` — AI team legend (`WAR >= 25`) auto-retires number (`ceremonyType: "AUTO_AI"`) and auto-inducts to `context.hallOfFame` when `hofScore >= 65`.
- T3: `decideRetirementHonor` — `RETIRE_NUMBER` (budget -30000, retiredNumbers added, 6w boost +6%p/+20%, fanRatio +3.0 or +4.5 for oneClubMan), `CEREMONY_ONLY` (budget -10000, 4w boost +3%p/+10%, fanRatio +1.5, boost merge keeps max values when stronger boost active), `DEFER` (0 cost, WAR>=25 fanRatio -2.0, WAR<25 fanRatio 0).
- T4: Guards — invalid/missing/duplicate jersey number (including valid `0` accepted, `-1`/`100`/`null` rejected), insufficient budget, unknown/already-decided `playerId` return `{ ok: false }` with zero state mutation.
- T5: `retireNumberRetroactively` + Review Focus #5 — deferred player with `hofScore === 55` receives retroactive retired number (`-30000`, `ceremonyType: "POSTHUMOUS"`, `fanRatio +2.0`), `hofScore` updates to `63` and appears in `getHofCandidates().inductable`.
- T6: `computeHofScore` exact formula verification (`warPts`, `awardPts`, `loyaltyPts`, `retiredPts`) & `inductToHallOfFame` (`-20000`, `fanRatio +2.5`, duplicate induction blocked, `hofScore < 60` blocked).
- T7: `cleanupExpiredPendingHonors` removes items with `(currentYear - retiredYear) >= 2` and sets `retiredArchive` entry's `honorDecision = "DEFER"` without fan penalty.
- T8: `getClubPrestigeBonus` exact formula & caps (`uniformBonus <= 0.25`, `attBonus <= 0.05`, `fanFloorBonus <= 10`) + legacy 4-field `retiredNumbers` + `gm-schema.js` jersey assignment skip for user-retired number.

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/hall-of-fame-test.js`
Expected: FAIL (new API functions undefined).

- [ ] **Step 3: Implement core Hall of Fame & Retired Number logic in `src/gm-legacy.js`**

- Extend `ensureLegacyState(context)` to initialize `context.hallOfFame = []` and `context.pendingHonors = []`.
- Add helpers: `isValidJerseyNumber(n)` (`Number.isInteger(n) && n >= 0 && n <= 99`), `countTeamSeasons(player, teamId, midSeason)`, `isOneClubMan(player, teamId, seasons)`, `hasMajorAward(awards)`, `mergeHonorBoost(prev, next)` (max of `weeksLeft`, `attBonus`, `uniformBoost`, latest `label`), `computeHofScore(entry)`, `buildTribute(entry)`.
- Update `archiveDepartures(context, departures, options)` to populate `number`, `teamSeasons`, `oneClubMan`, `hofScore`, `honorDecision`, `hofInducted`, and branch cleanly between `userTeamId` (`pendingHonors`) and AI teams (auto-retire + auto-HoF at `>= 65`).
- Implement `decideRetirementHonor`, `retireNumberRetroactively`, `inductToHallOfFame`, `cleanupExpiredPendingHonors`, `getClubPrestigeBonus`, `getHofCandidates`, and export them on `KBO_GM.Legacy`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node tests/hall-of-fame-test.js`
Expected: PASS (T1–T8 all green).

- [ ] **Step 5: Commit**

```powershell
git add src/gm-legacy.js tests/hall-of-fame-test.js
git commit -m "feat(legacy): 단장 영구결번 결정 및 명예의 전당 핵심 엔진 구현"
```

---

### Task 2: Economy & Offseason Integration (`src/gm-economy.js`, `src/gm-spring-camp.js`)

**Files:**
- Modify: `src/gm-economy.js` (`settleWeeklyMarketing`, `settleWeeklyEconomy`)
- Modify: `src/gm-spring-camp.js` (`finalizeOffseasonAndStartSeason` — call `cleanupExpiredPendingHonors`)
- Test: `tests/hall-of-fame-test.js` (append T9–T11)

**Interfaces:**
- Consumes: `KBO_GM.Legacy.getClubPrestigeBonus(context, team)`, `KBO_GM.Legacy.cleanupExpiredPendingHonors(context)`
- Produces: weekly uniform/occupancy/fan-floor effects and `team.honorBoost` decay in `src/gm-economy.js`.

- [ ] **Step 1: Add failing economy integration tests (T9–T11) to `tests/hall-of-fame-test.js`**

Load `src/gm-economy.js` into the vm sandbox alongside `src/gm-schema.js` and `src/gm-legacy.js`:
- T9: Team with retired numbers + HoF members earns strictly higher weekly `uniformUnits` and `attendance` than identical baseline team with 0 honors.
- T10: Active `team.honorBoost` boosts weekly attendance & uniform sales and decrements `weeksLeft` by 1 each week until cleared to `null` at 0.
- T11 (Review Focus #4): Team with `fanFloorBonus > 0` is protected at `25 + fanFloorBonus`, while team with `fanFloorBonus === 0` and `fanRatio === 18` is NOT artificially raised to 25.

- [ ] **Step 2: Run test to verify new tests fail**

Run: `node tests/hall-of-fame-test.js`
Expected: FAIL on T9–T11.

- [ ] **Step 3: Wire prestige bonus & boost decay into `src/gm-economy.js` and expiry cleanup into `src/gm-spring-camp.js`**

- In `src/gm-economy.js`:
  - Helper `readClubPrestige(context, team)` safely calls `KBO_GM.Legacy.getClubPrestigeBonus(context, team)` or returns zero defaults.
  - In `settleWeeklyMarketing()`: apply `legacyMul = 1 + prestige.uniformBonus + (prestige.activeBoost ? prestige.activeBoost.uniformBoost : 0)` to `uniformUnits`.
  - In `settleWeeklyEconomy()`: add `prestige.attBonus + (prestige.activeBoost ? prestige.activeBoost.attBonus : 0)` to `occupancy` before clamp; if `prestige.fanFloorBonus > 0`, clamp `team.fanRatio = Math.max(team.fanRatio || 0, 25 + prestige.fanFloorBonus)`; decrement `team.honorBoost.weeksLeft` by 1 and clear to `null` when `<= 0`.
- In `src/gm-spring-camp.js`:
  - In `finalizeOffseasonAndStartSeason`, after `archiveDepartures`, call `KBO_GM.Legacy.cleanupExpiredPendingHonors(context)` if available.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node tests/hall-of-fame-test.js`
Expected: PASS (T1–T11 all green).

- [ ] **Step 5: Commit**

```powershell
git add src/gm-economy.js src/gm-spring-camp.js tests/hall-of-fame-test.js
git commit -m "feat(economy): 영구결번·명예의 전당 프레스티지 보너스 및 은퇴식 부스트 연동"
```

---

### Task 3: UI — Retired Number Wall, Hall of Fame Gallery, Home Banner & News Feed (`index.html`, `src/gm-ui.js`)

**Files:**
- Modify: `index.html` (`#tab_records .subtab-bar`, `#pennantPanel_home` `#honorNoticeBanner`, CSS styles)
- Modify: `src/gm-ui.js` (`renderRecordsTab` `hall` branch, `renderHallOfFameSubtab`, `renderHonorNoticeBanner`, click handlers, `buildNewsItems` `hof` badge, `STATE.hallTeamFilter` / `STATE.hallScope`)

**Interfaces:**
- Consumes: `KBO_GM.Legacy.getClubPrestigeBonus`, `getHofCandidates`, `decideRetirementHonor`, `retireNumberRetroactively`, `inductToHallOfFame`, `computeHofScore`, `HONOR_COSTS`
- Produces: Interactive `기록실 > 명예의 전당` gallery & decision UI, non-blocking `#honorNoticeBanner`, and `hof` news badge.

- [ ] **Step 1: Add HTML subtab button, home banner container, and CSS in `index.html`**

- Add `<button type="button" class="subtab-btn" data-rec-sub="hall">명예의 전당</button>` in `#tab_records .subtab-bar`.
- Add `<div id="honorNoticeBanner" class="honor-banner" hidden></div>` at top of `#pennantPanel_home`.
- Add clean, compact CSS classes (`.honor-banner`, `.hof-prestige-bar`, `.retired-wall-grid`, `.retired-jersey-card`, `.retired-jersey-num`, `.hof-gallery-grid`, `.hof-card`, `.hof-pending-card`) matching the existing visual tokens in `index.html` (zero external dependencies, 18 `<script>` tags untouched).

- [ ] **Step 2: Implement `renderHallOfFameSubtab()`, `renderHonorNoticeBanner()`, event delegation, and news `hof` badge in `src/gm-ui.js`**

- Add `hallTeamFilter: "USER"`, `hallScope: "ALL"` to `STATE`.
- Implement `renderHallOfFameSubtab(ctx, container)` rendering:
  1. 구단 프레스티지 요약 바 (영구결번 수, 전당 헌액자 수, 유니폼 보너스, 관중률 보너스, 충성 팬 하한, 활성 은퇴식 부스트).
  2. 은퇴 예우 결정 대기열 (`context.pendingHonors` — 버튼 `data-honor-decide="RETIRE_NUMBER|CEREMONY_ONLY|DEFER"` + `data-player-id`, 배번 불가/중복 시 `disabled` + 사유 표시).
  3. 영구결번 월 (`#hallTeamSelect` 구단 선택 + 유니폼 배번 카드 그리드, 구버전 4필드 호환, 빈 상태 안내).
  4. 명예의 전당 갤러리 (`data-hall-scope="ALL|USER"` 토글 + HoF 점수/항목별 분해/통산 스탯/수상/헌사 카드).
  5. 헌액 가능(`data-hof-induct`) 및 사후 영구결번(`data-hof-posthumous`) 후보 리스트.
- Wire `sub === "hall"` inside `renderRecordsTab()`.
- Implement `renderHonorNoticeBanner()` called during dashboard/pennant home render; clicking `[data-goto-hall]` switches to `records` tab + `hall` subtab.
- Wire click/change delegation on `#recordsContentBox` and `#honorNoticeBanner` for all 5 actions (`data-honor-decide`, `data-hof-induct`, `data-hof-posthumous`, `data-hall-scope`, `#hallTeamSelect`, `data-goto-hall`) with toast feedback and immediate re-render.
- Add `context.hallOfFame` entries to `buildNewsItems()` (`sub: "hof"`, `badge: "명예의 전당"`) and add `hof: "명예의 전당"` to the news label map.
- Escape every dynamic string with `esc()`.

- [ ] **Step 3: Run build & sync checks**

Run: `npm run build:check` and `npm run sync-tests:check`
Expected: Both PASS (18 modules intact, test harness synced).

- [ ] **Step 4: Commit**

```powershell
git add index.html src/gm-ui.js
git commit -m "feat(ui): 영구결번 월·명예의 전당 갤러리 및 단장실 예우 배너 구현"
```

---

### Task 4: Full Verification, Regression & Browser QA

**Files:**
- Test: `tests/hall-of-fame-test.js`, `npm run verify:fast`, Playwright browser check

- [ ] **Step 1: Run unit & integration test suite**

Run: `node tests/hall-of-fame-test.js`
Expected: PASS (all assertions green).

- [ ] **Step 2: Run build, sync, and fast regression suite**

Run: `npm run build:check`, `npm run sync-tests:check`, `npm run verify:fast` (timeout >= 300000ms)
Expected: All PASS with zero regressions.

- [ ] **Step 3: Playwright real-browser QA**

Open `index.html` via local HTTP server in Playwright:
- Start a game, navigate to `기록실 > 명예의 전당`, verify prestige bar, empty states, and team selector render cleanly.
- Inject a realistic pending honor retiree and HoF-eligible retiree into `STATE.ctx`, verify `#honorNoticeBanner` appears on 단장실 홈, click banner to jump to `명예의 전당`, click **[영구결번 + 은퇴식]** and **[명예의 전당 헌액]**, verify cards appear in the Retired Number Wall and HoF Gallery, and confirm **0 console errors / 0 page errors**.
