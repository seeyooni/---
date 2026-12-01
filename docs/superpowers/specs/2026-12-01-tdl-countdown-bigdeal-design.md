# Trade Deadline (TDL) Countdown & AI Big Deal Design Spec

**Date:** 2026-12-01  
**Branch:** `feat/tdl-countdown-bigdeal`  
**Roadmap Item:** #3 — 트레이드 마감일(TDL) 카운트다운 & AI 빅딜 연출  
**Selected Package:** 균형 TDL 패키지 (현실 KBO 밀도: 시즌당 AI 빅딜 1~2건 + 막판 유저 긴급 오퍼 1건 + 7/31 결산 요약 모달)

---

## 1. Goals & Non-Goals

### Goals
- Surface KBO's July 31 Trade Deadline (TDL) as an unmistakable, high-tension two-week stretch (`07-17` through `07-31`, `D-14` to `D-DAY`) via a global countdown bar and trade-room breaking-news ticker.
- Bring the league alive during the final rush (`07-24` through `07-31`, `D-7` to `D-DAY`) with deterministic AI-to-AI blockbuster trades (1–2 per season, `OVR 82+` core player or package) that reuse all existing KBO trade rules (foreign-for-foreign, no-trade clause, 12-trade annual cap, moving fee).
- Give the user one timely last-minute urgent AI trade offer (`D-5` to `D-1`) tailored to Buyer/Seller needs using the existing `AI_TRADE_OFFER` pipeline.
- Close the deadline on `07-31` with an automatic once-per-year **TDL Summary Modal** summarizing July trades, AI blockbusters, user team moves, and the biggest Buyer/Seller clubs.

### Non-Goals
- No hour-by-hour `07-31` mini-game turn loop.
- No 23rd `<script>` module — keep the 22-module layout (`build:check` and `sync-tests:check` stay at 22 modules).
- No changes to `src/gm-match-sim.js` or core match simulation RNG.

---

## 2. Architecture & Module Ownership (Approach A)

Extend the existing trade AI domain owner `src/gm-ai-gm.js` (`KBO_GM.AIGM`):
- **Core engine (`src/gm-ai-gm.js`)**: `ensureTDLState`, `getTDLStatus`, `attemptTDLBigDeal`, `processDailyTDLRush`, `buildTDLSummary`.
- **Daily simulation hook (`src/gm-setup.js`)**: call `gm.AIGM.processDailyTDLRush(context)` once per day inside `advanceDays` during July (`month === 7 && dayOfMonth >= 17 && dayOfMonth <= 31`), pushing `TDL_BIG_DEAL`, `TDL_URGENT_OFFER`, and `TDL_SUMMARY` events into `dailyEvents`.
- **UI & FX (`src/gm-ui.js`, `index.html`)**:
  - Global TDL countdown bar (`#tdlGlobalBar`) visible during `07-17 ~ 07-31`, rendered alongside existing career/national-team global bars.
  - Trade room breaking-news ticker (`.tdl-ticker`) beneath `#tradeDeadlineBanner`.
  - `Fx.reveal` blockbuster card on `TDL_BIG_DEAL`.
  - Automatic once-per-year **TDL Summary Modal** (reusing `#gmModalBackdrop` when no other modal is open) on `TDL_SUMMARY`.
  - `ECHO_TARGET` deep-links for `TDL_BIG_DEAL`, `TDL_URGENT_OFFER`, and `TDL_SUMMARY` -> `{ tab: "trade" }`.

---

## 3. Data Model & Legacy Compatibility

`context.tdlState` (initialized lazily via `ensureTDLState(context)`):
```js
{
  year: 2025,
  bigDeals: [
    {
      date: "2025-07-28",
      fromTeamId: "HAN",
      fromTeamName: "대전 독수리즈",
      toTeamId: "LG",
      toTeamName: "서울 쌍둥이즈",
      headline: "...",
      starName: "...",
      starPos: "SP",
      starOvr: 84,
      returnSummary: "...",
      cashManwon: 20000
    }
  ],
  urgentOfferSent: false,
  summaryReport: null // populated once on 07-31
}
```
- **Legacy saves**: If `context.tdlState` is missing or `context.tdlState.year !== context.currentYear`, `ensureTDLState(context)` cleanly resets it for `context.currentYear` without touching `context.tradeHistory`.
- **Archive**: `context.tdlHistory` (array, optional/lazy) stores each season's finalized `summaryReport` (deduped by `year`).

---

## 4. Detailed Mechanics & Determinism

### 4.1 `getTDLStatus(context)`
- Parses `context.currentDate` (`YYYY-MM-DD`).
- Active window: `07-17` through `07-31` (`daysLeft = 31 - dayOfMonth`, range `14..0`).
- Phases:
  - `daysLeft >= 8`: `"WARM"` (`마감 준비`)
  - `daysLeft >= 2`: `"HOT"` (`마감 러시`)
  - `daysLeft <= 1`: `"FINAL"` (`마감 임박` / `D-DAY 마감 당일`)
- Returns `{ active, year, date, deadlineDate, daysLeft, phase, bigDealCount, label }`. Outside `07-17..07-31`, returns `{ active: false, daysLeft: null, phase: "INACTIVE", ... }`.

### 4.2 Deterministic RNG (`seededRollTDL`)
- Uses `KBO_GM.Events.seededRoll(seedStr)` when available, with an identical local FNV-1a fallback.
- Zero `Math.random()` calls in any new TDL function.

### 4.3 `attemptTDLBigDeal(context)`
- Hard cap: `tdlState.bigDeals.length < 2` per season.
- Evaluates `ensureSeasonObjectives(context)` first so `WIN_NOW` buyers and `REBUILD`/`STEADY` sellers are up to date.
- Candidate pool: non-user AI teams (`t.id !== context.userTeamId`), seller players with `getTrueOvr() >= 82`, domestic or matching foreign, not injured severely, no no-trade clause (`!Setup.hasNoTradeClause(p)`).
- Selects a deterministic buyer/seller pair via `seededRollTDL`, builds a realistic return (young prospect OVR 68–79 or veteran + cash up to `30000`만원 within buyer's `availableBudget`), and executes via existing `executeTeamTrade(context, seller, buyer, starPlayer, returnPlayer, cash)`.
- On `ok: true`: tags `res.record.isBigDeal = true`, appends summary to `tdlState.bigDeals`, and returns `{ ok: true, deal, summary, record: res.record }`.

### 4.4 `processDailyTDLRush(context)`
- Guards: only runs when `getTDLStatus(context).active` is true, and idempotent per calendar date (`tdlState._lastProcessedDate === curDate` -> returns `[]`).
- **D-7 ~ D-Day (`daysLeft <= 7`)**:
  - **AI Big Deal**: if `tdlState.bigDeals.length < 2`, deterministic daily roll (`roll < (daysLeft <= 2 ? 0.34 : 0.22)`). On trigger, calls `attemptTDLBigDeal(context)` and emits `{ type: "TDL_BIG_DEAL", date, deal, record, message }`.
  - **User Urgent Offer**: if `daysLeft >= 1 && daysLeft <= 5 && !tdlState.urgentOfferSent` and no unresolved `AI_TRADE_OFFER` exists for `userTeamId`, deterministic roll (`roll < 0.35`, or guaranteed attempt on `daysLeft === 2`). Uses `maybeGenerateUserOffer` (with deterministic RNG wrapper backed by `seededRollTDL`) and marks `offer.isUrgentTDL = true`, `tdlState.urgentOfferSent = true`, emitting `{ type: "TDL_URGENT_OFFER", date, offerId, message }`.
- **D-Day (`daysLeft === 0`, i.e., `07-31`)**:
  - If `!tdlState.summaryReport`, calls `buildTDLSummary(context)` once (idempotent), saves to `tdlState.summaryReport` and `context.tdlHistory`, and emits `{ type: "TDL_SUMMARY", date, report, message }`.

### 4.5 `buildTDLSummary(context)`
- Aggregates all `context.tradeHistory` entries from `${year}-07-01` to `${year}-07-31`:
  - `totalJulyTrades`: count
  - `bigDeals`: `tdlState.bigDeals.slice()`
  - `userMoves`: user team's July trades
  - `topBuyer` / `topSeller`: teams with most acquisitions / disposals in July (or `null` if 0 trades)
  - `headline`: concise Korean summary string.

---

## 5. UI, FX & Accessibility

- **Global TDL Countdown Bar (`#tdlGlobalBar`)**:
  - Placed in the main workspace header area next to `#careerGlobalBar` / `#nationalTeamGlobalBar`.
  - Hidden outside `07-17..07-31`.
  - Shows phase badge (`TDL D-14` .. `TDL D-DAY`), current July blockbuster count, urgent offer indicator if pending, and a `트레이드 협상실` deep-link button (`data-goto-tab="trade"`).
  - Responsive: `flex-wrap: wrap`, 0px horizontal overflow at `1440×900`, `768×1024`, `375×812`.
- **Trade Room Ticker (`.tdl-ticker`)**:
  - Rendered inside `#tradeDeadlineBanner` (or right below it) when `tdlState.bigDeals.length > 0` or `tdlStatus.active`.
  - Escapes all dynamic text via `esc()`.
- **FX & Modal**:
  - `TDL_BIG_DEAL`: `Fx.reveal({ kind: "TRADE", badge: "트레이드 마감 빅딜 속보", stamp: "BLOCKBUSTER", title, subtitle, chips, durationMs: 2400 })`.
  - `TDL_SUMMARY`: opens `#gmModalBackdrop` once on `07-31` (if no modal is already open) showing the deadline wrap-up cards.
- **Notifications (`ECHO_TARGET`)**:
  - `TDL_BIG_DEAL: { tab: "trade" }`
  - `TDL_URGENT_OFFER: { tab: "trade" }`
  - `TDL_SUMMARY: { tab: "trade" }`

---

## 6. Verification Strategy

1. **Unit & Integration Tests (`tests/tdl-countdown-bigdeal-test.js`)**:
   - `getTDLStatus` window boundaries (`07-16` inactive, `07-17` D-14 WARM, `07-24` D-7 HOT, `07-31` D-0 FINAL, `08-01` inactive).
   - Legacy save compatibility & year rollover reset of `tdlState`.
   - `attemptTDLBigDeal` respects `AI_TRADE_CAP`, no-trade clause, foreign-for-foreign rule, `OVR 82+` threshold, max 2 big deals/season, and determinism.
   - `processDailyTDLRush` per-day idempotency, urgent user offer 1-per-season guard, and `07-31` `TDL_SUMMARY` once-per-year idempotency.
   - Full `GM.Setup.advanceDays` integration across `07-17 ~ 08-01` emitting `TDL_SUMMARY` (and `TDL_BIG_DEAL` / `TDL_URGENT_OFFER` when triggered).
2. **UI & Regression Tests**:
   - Extend `tests/ui-modules-test.js` to assert `#tdlGlobalBar`, `.tdl-ticker`, `ECHO_TARGET` (`TDL_BIG_DEAL`, `TDL_URGENT_OFFER`, `TDL_SUMMARY`), and `openTDLSummaryModal`.
   - Run all existing test suites + `npm run build:check` + `npm run sync-tests:check` (22 modules).
3. **Live Browser Audit**:
   - Playwright check at `1440×900`, `768×1024`, `375×812` confirming `#tdlGlobalBar`, `.tdl-ticker`, and TDL Summary Modal render with 0px horizontal overflow and 0 console errors.
