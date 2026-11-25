# 협상 엔진 v2 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** FA·트레이드·재계약 협상에 조항·성향·피드백·역제안을 더해, 결과만 통보되던 협상을 대화처럼 만든다.

**Architecture:** 새 엔진/모듈을 만들지 않는다. `evaluateOfferAcceptance`·`evaluateTradePackage`·`negotiateMultiIssueSalary`를 그대로 두고 선택 필드(`clauses`, `persona`, `feedback`, `buildTradeCounterOffers`)만 덧붙인다. 조항·성향이 없으면 기존 코드 경로와 동일하게 동작해야 한다.

**Tech Stack:** 의존성 0, 바닐라 JS(ES5-ish), `node:vm` 테스트 하네스, `node:assert`, ego-browser UI 확인.

**Spec:** `docs/superpowers/specs/2026-11-25-negotiation-v2-design.md`

## Global Constraints

- `package.json` 의존성 추가 금지. 새 npm 패키지 없음.
- 새 `src/*.js` 모듈과 `index.html` 스크립트 태그 추가 금지 — 기존 모듈 확장만.
- 새 로직에 `Math.random` 직접 사용 금지. 호출자 `rng` 또는 `FrontOffice.seededRoll`만.
- 기존 한국어 문구·밸런스·시뮬 코어(`gm-match-sim`, `gm-weekly-sim`) 무변경.
- `.playwright-mcp/`, `야구 규칙 PDF/`는 건드리지 않는다.
- `dist/kbo-gm.html`은 `node tools/build.mjs`로만 생성한다.
- PowerShell에서 `&&` 사용 금지. 커밋 메시지는 한국어, 필요 시 `git commit -F <파일>`.
- 테스트는 `tests/_lib.js`의 `loadGM()` + `mulberry32`만 사용한다.

## Review Focus

아래 5개는 스펙이 명시하지 않았지만 사용자가 밟을 입력이다. 각 항목의 테스트를 해당 태스크에 넣는다.

1. **조항 없는 기존 세이브** — `clauseUtilityManwon`이 정확히 0이고 `U_offer`가 기존 공식과 같아야 한다. (Task 1)
2. **`faContract` 없는 선수** — 시즌 전환·트레이드 가드에서 예외 없이 통과해야 한다. (Task 4·5)
3. **트레이드 불가 조건(마감·국적·예산)** — 역제안 카드가 뜨지 않고 빈 배열이어야 한다. (Task 6)
4. **옵트아웃 1회성** — 같은 겨울에 두 번 처리돼도 FA 공시가 중복되지 않아야 한다. (Task 4)
5. **팀옵션 연봉 상한** — 옵션 연봉이 현재 연봉의 1.1배를 넘지 않아야 한다. (Task 4)

---

## 파일 구조

| 파일 | 책임 | 변경 |
|---|---|---|
| `src/gm-offseason.js` | 성향·조항 효용·FA 협상 피드백·조항 기록·시즌 전환 집행 | 수정 |
| `src/gm-setup.js` | 노트레이드 가드·트레이드 역제안 | 수정 |
| `src/gm-ai-gm.js` | AI 트레이드 노트레이드 가드 | 수정 |
| `src/gm-spring-camp.js` | 인센티브 실지급액 | 수정 |
| `src/gm-ui.js` | FA 협상실·트레이드 역제안·재계약 피드백 | 수정 |
| `tests/negotiation-v2-test.js` | 엔진 단위 테스트 9종 | 신설 |

---

### Task 1: 성향 + 조항 효용 (엔진)

**Files:**
- Modify: `src/gm-offseason.js` (`evaluateOfferAcceptance` 1128, 모듈 export 3460 부근)
- Test: `tests/negotiation-v2-test.js` (신설)

**Interfaces:**
- Produces:
  - `GM.Offseason.getNegotiationPersona(player) -> { archetype, label, greed, patience, leakRisk, wants }`
  - `evaluateOfferAcceptance(player, offer, targetRef, options)` 추가 반환: `clauseUtilityManwon: number`, `personaLabel: string|null`
  - `offer.clauses = { noTrade?: boolean, optOutAfter?: 1|2, teamOption?: boolean }`
  - `options.persona` (선택)

- [ ] **Step 1: 실패하는 테스트를 쓴다**

`tests/negotiation-v2-test.js`:

```js
import assert from "node:assert";
import { loadGM } from "./_lib.js";
const GM = loadGM();

let fails = 0;
const check = (name, fn) => {
  try { fn(); console.log(`PASS ${name}`); }
  catch (e) { fails += 1; console.log(`FAIL ${name}: ${String((e && e.message) || e).slice(0, 240)}`); }
};

const target = { V_req: 100000, grade: "B", DP: 15000, BS: 70000, Opt: 15000, Y: 4, annualRequiredManwon: 25000 };
const player = { id: "NEGO_P1", name: "협상테스트", age: 29, getTrueOvr: () => 80, st: {} };

check("T1 성향 결정론·정의역", () => {
  const a = GM.Offseason.getNegotiationPersona(player);
  const b = GM.Offseason.getNegotiationPersona(player);
  assert.deepEqual(a, b);
  assert(["HARDBALL", "DEAL_MAKER", "PROFESSIONAL", "GLORY_HUNTER"].includes(a.archetype));
  for (const k of ["greed", "patience", "leakRisk"]) {
    assert(typeof a[k] === "number" && a[k] >= 0 && a[k] <= 1, `${k}=${a[k]}`);
  }
});

check("T2 조항 없음 = 기존 공식", () => {
  const r = GM.FA.evaluateOfferAcceptance(player, { Y: 4, DP: 15000, BS: 70000, Opt: 15000 }, target, { rng: () => 0.5 });
  assert.strictEqual(r.clauseUtilityManwon, 0);
});

check("T3 노트레이드 가산·팀옵션 감산·옵트아웃 가산", () => {
  const base = { Y: 4, DP: 15000, BS: 70000, Opt: 15000 };
  const noTrade = GM.FA.evaluateOfferAcceptance(player, { ...base, clauses: { noTrade: true } }, target, { rng: () => 0.5 });
  const teamOpt = GM.FA.evaluateOfferAcceptance(player, { ...base, clauses: { teamOption: true } }, target, { rng: () => 0.5 });
  const optOut = GM.FA.evaluateOfferAcceptance(player, { ...base, clauses: { optOutAfter: 1 } }, target, { rng: () => 0.5 });
  assert(noTrade.clauseUtilityManwon > 0, `노트레이드 ${noTrade.clauseUtilityManwon}`);
  assert(teamOpt.clauseUtilityManwon < 0, `팀옵션 ${teamOpt.clauseUtilityManwon}`);
  assert(optOut.clauseUtilityManwon > 0, `옵트아웃 ${optOut.clauseUtilityManwon}`);
  assert(noTrade.U_offer - GM.FA.evaluateOfferAcceptance(player, base, target, { rng: () => 0.5 }).U_offer === noTrade.clauseUtilityManwon);
});

console.log(fails === 0 ? "ALL PASS" : `${fails} FAIL`);
process.exit(fails === 0 ? 0 : 1);
```

- [ ] **Step 2: 실패를 확인한다**

Run: `node tests/negotiation-v2-test.js`
Expected: FAIL — `getNegotiationPersona is not a function`

- [ ] **Step 3: `getNegotiationPersona`를 구현한다**

`src/gm-offseason.js`에서 `evaluateOfferAcceptance` 바로 위에 추가. `FrontOffice.seededRoll`을 런타임에 호출한다(로드 순서 무관).

```js
const NEGOTIATION_ARCHETYPES = {
  HARDBALL: { label: "강경파 에이전트", line: "한 번 물러서면 끝이라고 봅니다", greed: [0.7, 0.9], patience: [0.2, 0.4], leakRisk: 0.5, wants: "NO_TRADE" },
  DEAL_MAKER: { label: "실리파 에이전트", line: "숫자보다 구조를 봅니다", greed: [0.4, 0.6], patience: [0.7, 0.9], leakRisk: 0.2, wants: "FA_OPT_OUT" },
  PROFESSIONAL: { label: "원칙파 에이전트", line: "시장가만 봅니다", greed: [0.5, 0.5], patience: [0.6, 0.6], leakRisk: 0.1, wants: null },
  GLORY_HUNTER: { label: "명예형 에이전트", line: "기록과 타이틀을 원합니다", greed: [0.6, 0.8], patience: [0.4, 0.6], leakRisk: 0.4, wants: "INCENTIVE" }
};

function getNegotiationPersona(player) {
  if (!player) return null;
  const roll = (KBO_GM.FrontOffice && KBO_GM.FrontOffice.seededRoll) || (() => 0.5);
  const keys = Object.keys(NEGOTIATION_ARCHETYPES);
  const key = keys[Math.floor(roll(`${player.id}:persona`) * keys.length)];
  const spec = NEGOTIATION_ARCHETYPES[key];
  const t = roll(`${player.id}:persona2`);
  const mix = ([lo, hi]) => +(lo + (hi - lo) * t).toFixed(3);
  return { archetype: key, label: spec.label, line: spec.line, greed: mix(spec.greed), patience: mix(spec.patience), leakRisk: spec.leakRisk, wants: spec.wants };
}
```

- [ ] **Step 4: 조항 효용을 `evaluateOfferAcceptance`에 넣는다**

`U_target` 계산 직후에 persona 배수를 넣고, `U_offer` 계산 직후에 조항 효용을 더한다.

```js
const personaMul = options.persona ? 0.97 + Number(options.persona.greed || 0.5) * 0.06 : 1;
const U_target = Math.round(Math.max(10000, Math.round(targetDP * 1.15 + targetBS + targetOpt * alpha_player + targetY * Year_Bonus)) * personaMul);
```

```js
// 조항 효용 — 없으면 0, 기존 계산 불변
const clauses = offer.clauses || {};
const annualSalary = offerY > 0 ? offerBS / offerY : 0;
let clauseUtilityManwon = 0;
if (clauses.noTrade) clauseUtilityManwon += Math.round((offerDP + offerBS + offerOpt) * 0.015 * (gradeInfo.grade === "A" ? 1.6 : 1));
if (clauses.optOutAfter === 1) clauseUtilityManwon += Math.round(annualSalary * 0.15);
else if (clauses.optOutAfter === 2) clauseUtilityManwon += Math.round(annualSalary * 0.08);
if (clauses.teamOption) clauseUtilityManwon -= Math.round(annualSalary * 0.1);

const U_offer = Math.round(rawUOffer * homeTeamBonus * negotiatorBonus) + clauseUtilityManwon;
```

반환 객체에 `clauseUtilityManwon`과 `personaLabel: options.persona ? options.persona.label : null`을 추가한다.

- [ ] **Step 5: export한다**

모듈 최종 return 객체에 `getNegotiationPersona`를 추가한다.

- [ ] **Step 6: 테스트 통과를 확인한다**

Run: `node tests/negotiation-v2-test.js`
Expected: `ALL PASS`

- [ ] **Step 7: 커밋**

```bash
git add src/gm-offseason.js tests/negotiation-v2-test.js
git commit -m "feat: 협상 성향·계약 조항 효용 추가"
```

---

### Task 2: FA 거절 피드백

**Files:**
- Modify: `src/gm-offseason.js` (`negotiateFAPlayerDirect` 1824)
- Test: `tests/negotiation-v2-test.js`

**Interfaces:**
- Consumes: Task 1의 `getNegotiationPersona`, `evaluateOfferAcceptance(...).clauseUtilityManwon`
- Produces: `negotiateFAPlayerDirect(...).feedback = { code, gapManwon, gapUtility, requiredYears, requiredClause, hints[] }`
  - `code`: `SHORT_TOTAL | SHORT_GUARANTEE | NEEDS_YEARS | NEEDS_CLAUSE | RIVAL_BID | PATIENCE_LOW`

- [ ] **Step 1: 실패하는 테스트를 추가한다**

```js
check("T4 부족 제안 → SHORT_TOTAL + 부족액", () => {
  const c = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  c.currentDate = "2024-11-06";
  c.currentYear = 2024;
  c.faNegotiationOpenDate = "2024-11-01";
  c.faMarketPhase = "PRIORITY";
  const p = c.getTeam("KIA").roster1G[0];
  c.getTeam("KIA").roster1G = c.getTeam("KIA").roster1G.filter((x) => x !== p);
  p.formerTeamId = "KIA";
  p.teamId = null;
  p.status = "FA";
  p.faYears = 9;
  p.faProfile = GM.Offseason.evaluateFAPlayerMarketProfile(p, c);
  c.faPool = [p];
  const res = GM.Offseason.negotiateFAPlayerDirect(c, p.id, { Y: 1, DP: 0, BS: 3000, Opt: 0 }, { rng: () => 0.5 });
  assert(res.ok);
  assert.strictEqual(res.feedback.code, "SHORT_TOTAL");
  assert(res.feedback.gapManwon > 0, `gap=${res.feedback.gapManwon}`);
  assert(Array.isArray(res.feedback.hints) && res.feedback.hints.length >= 1);
});
```

- [ ] **Step 2: 실패를 확인한다**

Run: `node tests/negotiation-v2-test.js`
Expected: FAIL — `Cannot read properties of undefined (reading 'code')`

- [ ] **Step 3: `buildFAFeedback`를 구현한다**

`negotiateFAPlayerDirect` 위에 추가. 입력: `{ evalResult, offer, persona, competingBid, patience }`.

```js
function buildFAFeedback({ evalResult, offer, persona, competingBid, patience }) {
  const hints = [];
  let code = null;
  const gapManwon = Math.max(0, Math.round((evalResult.target.V_req || 0) - (offer.totalManwon || 0)));
  const gapUtility = Math.max(0, evalResult.U_target - evalResult.U_offer);
  const wantsClause = persona && persona.wants;
  const hasWantedClause =
    wantsClause === "NO_TRADE" ? Boolean(offer.clauses && offer.clauses.noTrade)
    : wantsClause === "FA_OPT_OUT" ? Boolean(offer.clauses && offer.clauses.optOutAfter)
    : wantsClause === "INCENTIVE" ? (offer.Opt || 0) > 0
    : true;

  if (gapManwon > 0) {
    code = "SHORT_TOTAL";
    hints.push(`총액 ${(gapManwon / 10000).toFixed(1)}억 부족 (충족률 ${Math.round(evalResult.ratio * 100)}%)`);
  }
  if (wantsClause && !hasWantedClause) {
    code = code || "NEEDS_CLAUSE";
    hints.push(wantsClause === "NO_TRADE" ? "노트레이드 조항을 요구합니다" : wantsClause === "FA_OPT_OUT" ? "FA 옵트아웃 조항을 요구합니다" : "성과 인센티브를 요구합니다");
  }
  if (offer.Y < evalResult.target.Y && evalResult.ratio < 1) {
    code = code || "NEEDS_YEARS";
    hints.push(`${evalResult.target.Y}년 계약을 원합니다 (현재 ${offer.Y}년)`);
  }
  if (competingBid && evalResult.U_offer < competingBid.U_offer) {
    code = code || "RIVAL_BID";
    hints.push(`경쟁 구단이 ${((competingBid.U_offer - evalResult.U_offer) / 10000).toFixed(1)}억 더 제시했습니다`);
  }
  if (patience <= 30) {
    code = code || "PATIENCE_LOW";
    hints.push(`에이전트 인내심이 얼마 남지 않았습니다 (${patience}%)`);
  }
  return { code, gapManwon, gapUtility, requiredYears: evalResult.target.Y, requiredClause: wantsClause && !hasWantedClause ? wantsClause : null, hints: hints.slice(0, 2) };
}
```

- [ ] **Step 4: 협상 흐름에 연결한다**

`evalResult`·`competingBid` 계산 직후 `feedback`을 만들고, 세 반환(`SIGNED`·`WALKED_AWAY`·`COUNTER_OFFER`)과 `history` 항목에 넣는다. `SIGNED`는 `feedback: null`.

```js
const offerForFeedback = { Y: offerY, DP: offerDP, BS: offerBS, Opt: offerOpt, totalManwon: totalOfferManwon, clauses: offerSpec.clauses || {} };
const feedback = buildFAFeedback({ evalResult, offer: offerForFeedback, persona, competingBid, patience: negState.patience });
```

성향은 상태 생성 시 넣지 않고 매 호출 계산한다:

```js
const persona = getNegotiationPersona(faPlayer);
const evalResult = evaluateOfferAcceptance(faPlayer, { Y: offerY, DP: offerDP, BS: offerBS, Opt: offerOpt, clauses: offerSpec.clauses || {} }, prof.breakdown, {
  isHomeTeam, isPriorityPhase: phase === "PRIORITY", hasNegotiatorTrait: hasNegotiator,
  rng: options.rng || Math.random, context, persona
});
```

- [ ] **Step 5: 테스트 통과를 확인한다**

Run: `node tests/negotiation-v2-test.js`
Expected: `ALL PASS`

- [ ] **Step 6: 커밋**

```bash
git add src/gm-offseason.js tests/negotiation-v2-test.js
git commit -m "feat: FA 협상 거절 피드백 추가"
```

---

### Task 3: 조항 기록 + 인센티브 연결

**Files:**
- Modify: `src/gm-offseason.js` (SIGNED 분기 2023-2038, `processSalaryRenewals` 326)
- Modify: `src/gm-spring-camp.js` (인센티브 정산 987-995)
- Test: `tests/negotiation-v2-test.js`

**Interfaces:**
- Consumes: Task 1의 `offer.clauses`
- Produces:
  - `player.faContract = { years, signingBonus, startSeason, clauses: { noTrade, optOutAfter, teamOption: { year, salaryManwon } } }`
  - `player.incentiveOptionKey`, `player.incentiveClauseManwon`

- [ ] **Step 1: 실패하는 테스트를 추가한다**

```js
check("T5 FA 서명 시 조항·인센티브 기록", () => {
  const c = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  c.currentDate = "2024-11-06";
  c.currentYear = 2024;
  c.faNegotiationOpenDate = "2024-11-01";
  c.faMarketPhase = "PRIORITY";
  const p = c.getTeam("KIA").roster1G[0];
  c.getTeam("KIA").roster1G = c.getTeam("KIA").roster1G.filter((x) => x !== p);
  p.formerTeamId = "KIA";
  p.teamId = null;
  p.status = "FA";
  p.faYears = 9;
  p.faProfile = GM.Offseason.evaluateFAPlayerMarketProfile(p, c);
  c.faPool = [p];
  const bd = p.faProfile.breakdown;
  const res = GM.Offseason.negotiateFAPlayerDirect(c, p.id, {
    Y: p.faProfile.demandYears, DP: bd.DP, BS: bd.BS, Opt: bd.Opt,
    clauses: { noTrade: true, optOutAfter: 1, teamOption: true }
  }, { rng: () => 0.5 });
  assert.strictEqual(res.outcome, "SIGNED", res.message);
  assert.strictEqual(p.faContract.clauses.noTrade, true);
  assert.strictEqual(p.faContract.clauses.optOutAfter, 1);
  assert.strictEqual(p.faContract.clauses.teamOption.year, 3);
  assert.strictEqual(p.faContract.startSeason, 2024);
  assert.strictEqual(p.incentiveClauseManwon, bd.Opt);
  assert.strictEqual(p.incentiveOptionKey, bd.Opt >= 3000 ? "MAJOR_OPT" : "MODEST_OPT");
});
```

- [ ] **Step 2: 실패를 확인한다**

Run: `node tests/negotiation-v2-test.js`
Expected: FAIL — `Cannot read properties of undefined (reading 'noTrade')`

- [ ] **Step 3: 서명 분기에 조항·인센티브를 기록한다**

기존 `faPlayer.faContract = { years: offerY, signingBonus: offerDP };`를 확장한다.

```js
const annualBase = Math.round(offerBS / offerY);
const clauses = offerSpec.clauses || {};
faPlayer.faContract = {
  years: offerY,
  signingBonus: offerDP,
  startSeason: context.currentYear,
  clauses: {
    noTrade: Boolean(clauses.noTrade),
    optOutAfter: clauses.optOutAfter === 1 || clauses.optOutAfter === 2 ? clauses.optOutAfter : null,
    teamOption: clauses.teamOption ? { year: 3, salaryManwon: annualBase } : null
  }
};
if (offerOpt > 0) {
  faPlayer.incentiveOptionKey = offerOpt >= 3000 ? "MAJOR_OPT" : "MODEST_OPT";
  faPlayer.incentiveClauseManwon = offerOpt;
}
```

`signedRecord`에도 `clauses: faPlayer.faContract.clauses`를 넣는다.

- [ ] **Step 4: 스프링캠프가 실제 금액을 지급하게 한다**

`src/gm-spring-camp.js` 987-995의 `bonusAmt`를 `Number(player.incentiveClauseManwon) || (key === "MAJOR_OPT" ? 8000 : 3000)`으로 바꾼다. 지급 후 `player.incentiveClauseManwon = 0`은 기존 1000줄에서 이미 처리된다.

- [ ] **Step 5: 테스트 통과를 확인한다**

Run: `node tests/negotiation-v2-test.js`
Expected: `ALL PASS`

- [ ] **Step 6: 커밋**

```bash
git add src/gm-offseason.js src/gm-spring-camp.js tests/negotiation-v2-test.js
git commit -m "feat: FA 계약 조항 기록과 인센티브 실지급 연결"
```

---

### Task 4: FA 옵트아웃·2+1 팀옵션 집행

**Files:**
- Modify: `src/gm-offseason.js` (`processSalaryRenewals` 326 부근, 모듈 export)
- Test: `tests/negotiation-v2-test.js`

**Interfaces:**
- Produces: `GM.Offseason.processContractClauses(context, team, player, stoveKey) -> null | { type: "FA_OPT_OUT"|"TEAM_OPTION_EXERCISED"|"TEAM_OPTION_DECLINED", message }`
- `context.contractClauseLog: Array<{ date, teamId, playerId, playerName, type, message }>` (최대 50)

- [ ] **Step 1: 실패하는 테스트를 추가한다**

```js
check("T6 FA 옵트아웃 1회성", () => {
  const c = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  const t = c.getTeam("KIA");
  const p = t.roster1G[0];
  p.contractYears = 3;
  p.faYears = 3;
  p.underContractFor = 2024;
  p.faContract = { years: 3, signingBonus: 0, startSeason: 2024, clauses: { optOutAfter: 1 } };
  const r1 = GM.Offseason.processContractClauses(c, t, p, 2025);
  assert.strictEqual(r1.type, "FA_OPT_OUT");
  assert.strictEqual(p.contractYears, 1);
  assert(p.faYears >= (p.origin === "UNIV" ? 7 : 8), `faYears=${p.faYears}`);
  assert.strictEqual(p.underContractFor, null);
  assert.strictEqual(GM.Offseason.processContractClauses(c, t, p, 2025), null);
});

check("T7 2+1 팀옵션 행사/포기", () => {
  const c = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  const t = c.getTeam("KIA");
  const p = t.roster1G.slice().sort((a, b) => b.getTrueOvr() - a.getTrueOvr())[0];
  p.contractYears = 1;
  p.salary = 3000;
  p.faContract = { years: 2, signingBonus: 0, startSeason: 2024, clauses: { teamOption: { year: 3, salaryManwon: 3000 } } };
  const r1 = GM.Offseason.processContractClauses(c, t, p, 2026);
  assert.strictEqual(r1.type, "TEAM_OPTION_EXERCISED");
  assert.strictEqual(p.underContractFor, 2026);
  assert(p.salary <= Math.round(3000 * 1.1));

  const q = t.roster1G.slice().sort((a, b) => a.getTrueOvr() - b.getTrueOvr())[0];
  q.contractYears = 1;
  q.salary = 100000;
  q.faContract = { years: 2, signingBonus: 0, startSeason: 2024, clauses: { teamOption: { year: 3, salaryManwon: 100000 } } };
  const r2 = GM.Offseason.processContractClauses(c, t, q, 2026);
  assert.strictEqual(r2.type, "TEAM_OPTION_DECLINED");
});

check("T8 faContract 없으면 null", () => {
  const c = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  const t = c.getTeam("KIA");
  assert.strictEqual(GM.Offseason.processContractClauses(c, t, t.roster1G[0], 2026), null);
});
```

- [ ] **Step 2: 실패를 확인한다**

Run: `node tests/negotiation-v2-test.js`
Expected: FAIL — `processContractClauses is not a function`

- [ ] **Step 3: `processContractClauses`를 구현한다**

`processSalaryRenewals` 위에 추가한다.

```js
function processContractClauses(context, team, player, stoveKey) {
  const fc = player && player.faContract;
  if (!fc || !fc.clauses) return null;
  const startSeason = Number(fc.startSeason);
  if (!startSeason) return null;
  const elapsed = Number(stoveKey) - startSeason;
  const log = (type, message) => {
    if (!Array.isArray(context.contractClauseLog)) context.contractClauseLog = [];
    context.contractClauseLog.unshift({ date: context.currentDate || null, teamId: team ? team.id : null, playerId: player.id, playerName: player.name, type, message });
    if (context.contractClauseLog.length > 50) context.contractClauseLog.length = 50;
    return { type, message };
  };

  if (fc.clauses.optOutAfter && elapsed >= fc.clauses.optOutAfter) {
    player.contractYears = 1;
    player.faYears = Math.max(player.faYears || 0, player.origin === "UNIV" ? 7 : 8);
    player.underContractFor = null;
    fc.clauses.optOutAfter = null;
    return log("FA_OPT_OUT", `${player.name} FA 옵트아웃 행사 — 이번 겨울 FA 시장에 나옵니다.`);
  }

  if (fc.clauses.teamOption && elapsed >= 2 && (player.contractYears || 1) <= 1) {
    const fair = calculateFairSalary(player);
    const current = Number(player.salary) || 0;
    const optionSalary = Math.min(Number(fc.clauses.teamOption.salaryManwon) || current, Math.round(current * 1.1));
    fc.clauses.teamOption = null;
    if (fair > optionSalary) {
      player.salary = optionSalary;
      player.contractYears = 1;
      player.underContractFor = stoveKey;
      player.faContract = null;
      return log("TEAM_OPTION_EXERCISED", `${player.name} 2+1 팀옵션 행사 — 연봉 ${(optionSalary / 10000).toFixed(1)}억으로 1년 더.`);
    }
    return log("TEAM_OPTION_DECLINED", `${player.name} 2+1 팀옵션 포기 — FA/재계약 절차로 넘깁니다.`);
  }
  return null;
}
```

- [ ] **Step 4: 시즌 전환에 연결한다**

`processSalaryRenewals`의 `accrueFAYearCredit(p)` 바로 다음, `if ((p.contractYears || 1) > 1)` 앞에 넣는다.

```js
const clauseResult = processContractClauses(context, team, p, stoveKey);
if (clauseResult && clauseResult.type === "TEAM_OPTION_EXERCISED") {
  newTotalPayroll += p.salary || MIN_SALARY;
  return;
}
```

- [ ] **Step 5: export한다**

최종 return 객체에 `processContractClauses`를 추가한다.

- [ ] **Step 6: 테스트 통과를 확인한다**

Run: `node tests/negotiation-v2-test.js`
Expected: `ALL PASS`

- [ ] **Step 7: 커밋**

```bash
git add src/gm-offseason.js tests/negotiation-v2-test.js
git commit -m "feat: FA 옵트아웃·2+1 팀옵션 집행"
```

---

### Task 5: 노트레이드 가드

**Files:**
- Modify: `src/gm-setup.js` (`executePackageTrade` 2738, 모듈 export)
- Modify: `src/gm-ai-gm.js` (`executeTeamTrade` 177)
- Test: `tests/negotiation-v2-test.js`

**Interfaces:**
- Produces: `GM.Setup.hasNoTradeClause(player) -> boolean`

- [ ] **Step 1: 실패하는 테스트를 추가한다**

```js
check("T9 노트레이드 선수 트레이드 차단", () => {
  const c = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  c.currentDate = "2025-06-01";
  const me = c.getUserTeam();
  const partner = c.getTeam("LG");
  const mine = me.roster1G.find((p) => (!p.nationality || p.nationality === "KOR") && p.pos === "1B") || me.roster1G[0];
  mine.faContract = { years: 2, signingBonus: 0, startSeason: 2024, clauses: { noTrade: true } };
  assert.strictEqual(GM.Setup.hasNoTradeClause(mine), true);
  assert.strictEqual(GM.Setup.hasNoTradeClause(me.roster1G.find((p) => p !== mine)), false);
  const target = partner.roster1G.find((p) => !p.nationality || p.nationality === "KOR");
  const res = GM.Setup.executePackageTrade(c, { targetTeamId: "LG", myPlayerIds: [mine.id], targetPlayerIds: [target.id] });
  assert.strictEqual(res.ok, false);
  assert(/노트레이드/.test(res.reason), res.reason);
});
```

- [ ] **Step 2: 실패를 확인한다**

Run: `node tests/negotiation-v2-test.js`
Expected: FAIL — `hasNoTradeClause is not a function`

- [ ] **Step 3: 가드를 구현한다**

`gm-setup.js`의 `executePackageTrade` 위:

```js
function hasNoTradeClause(player) {
  return Boolean(player && player.faContract && player.faContract.clauses && player.faContract.clauses.noTrade);
}
```

`executePackageTrade` 첫 줄:

```js
const outgoing = (Array.isArray(spec.myPlayerIds) ? spec.myPlayerIds : [])
  .map((id) => context.getUserTeam().getAllPlayers().find((p) => p.id === id))
  .find(hasNoTradeClause);
if (outgoing) return { ok: false, reason: `${outgoing.name} 선수는 노트레이드 조항으로 트레이드할 수 없습니다.` };
```

`gm-ai-gm.js`의 `executeTeamTrade`에서 `movePlayerOut` 전에(이미 선언된 `Setup` 재사용):

```js
if (typeof Setup.hasNoTradeClause === "function" && (Setup.hasNoTradeClause(sellerPlayer) || Setup.hasNoTradeClause(buyerPlayer))) {
  return { ok: false, reason: "노트레이드 조항이 있는 선수는 트레이드할 수 없습니다." };
}
```

- [ ] **Step 4: export한다**

`gm-setup.js` 모듈 return에 `hasNoTradeClause`를 추가한다.

- [ ] **Step 5: 테스트 통과를 확인한다**

Run: `node tests/negotiation-v2-test.js`
Expected: `ALL PASS`

- [ ] **Step 6: 커밋**

```bash
git add src/gm-setup.js src/gm-ai-gm.js tests/negotiation-v2-test.js
git commit -m "feat: 노트레이드 조항 트레이드 차단"
```

---

### Task 6: 트레이드 역제안 카드

**Files:**
- Modify: `src/gm-setup.js` (`autoBalanceTradePackage` 2627 옆, 모듈 export)
- Test: `tests/negotiation-v2-test.js`

**Interfaces:**
- Produces: `GM.Setup.buildTradeCounterOffers(context, spec) -> { ok, offers: [{ kind, label, patch, projected }], hint? }`
  - `kind`: `"CASH" | "PICK" | "PLAYER"`
  - `patch`: `{ cashToPartner, cashFromPartner }` | `{ myPickRounds, myPickYears }` | `{ myPlayerIds }`

- [ ] **Step 1: 실패하는 테스트를 추가한다**

```js
check("T10 트레이드 역제안이 실제로 통과한다", () => {
  const c = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  c.currentDate = "2025-06-01";
  const me = c.getUserTeam();
  const partner = c.getTeam("LG");
  const target = partner.roster1G
    .filter((p) => (!p.nationality || p.nationality === "KOR") && !GM.Setup.hasNoTradeClause(p))
    .sort((a, b) => b.getTrueOvr() - a.getTrueOvr())[0];
  const weak = me.roster1G
    .filter((p) => (!p.nationality || p.nationality === "KOR") && !GM.Setup.hasNoTradeClause(p))
    .sort((a, b) => a.getTrueOvr() - b.getTrueOvr())[0];
  const spec = { targetTeamId: "LG", myPlayerIds: [weak.id], targetPlayerIds: [target.id] };
  assert.strictEqual(GM.Setup.evaluateTradePackage(c, spec).isAcceptable, false);
  const res = GM.Setup.buildTradeCounterOffers(c, spec);
  assert(res.ok);
  assert(res.offers.length >= 1, "역제안 0건");
  res.offers.forEach((o) => {
    const ev = GM.Setup.evaluateTradePackage(c, { ...spec, ...o.patch });
    assert(ev.isAcceptable, `${o.kind} 역제안이 여전히 거절: diff=${ev.diff}`);
  });
});

check("T11 트레이드 불가 조건이면 역제안 없음", () => {
  const c = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  c.currentDate = "2025-09-01"; // 마감 후
  const res = GM.Setup.buildTradeCounterOffers(c, { targetTeamId: "LG", myPlayerIds: [], targetPlayerIds: [] });
  assert.deepStrictEqual(res.offers, []);
});
```

- [ ] **Step 2: 실패를 확인한다**

Run: `node tests/negotiation-v2-test.js`
Expected: FAIL — `buildTradeCounterOffers is not a function`

- [ ] **Step 3: 후보 3종을 구현한다**

`autoBalanceTradePackage` 아래에 추가한다. 각 후보는 `evaluateTradePackage`로 검증하고 통과분만 담는다.

```js
function buildTradeCounterOffers(context, spec = {}) {
  const base = evaluateTradePackage(context, spec);
  if (!base.ok || !base.canTradeNow || base.nationalityMismatch || base.isAcceptable) return { ok: true, offers: [] };
  const userTeam = context.getUserTeam();
  const offers = [];
  const push = (kind, label, patch) => {
    const ev = evaluateTradePackage(context, { ...spec, ...patch });
    if (ev.ok && ev.isAcceptable) offers.push({ kind, label, patch, projected: { diff: ev.diff, isAcceptable: ev.isAcceptable } });
  };

  // 1) 현금
  const need = Math.ceil((Math.abs(base.diff) + Math.abs(base.tolerance)) / (base.pickCashPref || 1));
  const newCash = (Number(base.cashOfferManwon) || 0) + need;
  if (need > 0 && newCash <= (userTeam.getAvailableBudget ? userTeam.getAvailableBudget() : 0)) {
    push("CASH", `현금 ${(newCash / 10000).toFixed(1)}억까지 올리기`, { cashToPartner: newCash, cashFromPartner: 0, cashOfferManwon: newCash });
  }

  // 2) 지명권 — 낮은 라운드(5R)부터
  const used = new Set((spec.myPickRounds || []).map(Number));
  for (const round of [5, 4, 3, 2, 1]) {
    if (used.has(round)) continue;
    push("PICK", `${round}R 지명권 추가`, { myPickRounds: [...(spec.myPickRounds || []), round], myPickYears: { ...(spec.myPickYears || {}), [round]: context.currentYear || 2025 } });
    if (offers.some((o) => o.kind === "PICK")) break;
  }

  // 3) 선수 — 가치가 더 높은 내 선수 1명 추가
  const selected = new Set((spec.myPlayerIds || []).map(String));
  const partnerId = spec.targetTeamId || spec.partnerTeamId;
  const partner = context.getTeam(partnerId);
  const targetValue = (base.targetTotalVal || 0);
  const myValue = (base.myTotalVal || 0);
  const gap = Math.max(0, targetValue - myValue);
  const cand = userTeam.getAllPlayers()
    .filter((p) => !selected.has(String(p.id)) && !hasNoTradeClause(p))
    .map((p) => ({ p, v: calcSinglePlayerTradeValue(context, p) }))
    .filter((x) => x.v > 0)
    .sort((a, b) => Math.abs(a.v - gap) - Math.abs(b.v - gap))[0];
  if (cand && partner) push("PLAYER", `${cand.p.name} 추가`, { myPlayerIds: [...(spec.myPlayerIds || []), cand.p.id] });

  return { ok: true, offers: offers.slice(0, 3), hint: offers.length ? undefined : "현금·지명권·선수 중 하나를 더 얹어야 합니다." };
}
```

- [ ] **Step 4: export한다**

`gm-setup.js` 모듈 return에 `buildTradeCounterOffers`를 추가한다.

- [ ] **Step 5: 테스트 통과를 확인한다**

Run: `node tests/negotiation-v2-test.js`
Expected: `ALL PASS`

- [ ] **Step 6: 커밋**

```bash
git add src/gm-setup.js tests/negotiation-v2-test.js
git commit -m "feat: 트레이드 역제안 카드 3종"
```

---

### Task 7: FA 협상실 화면

**Files:**
- Modify: `src/gm-ui.js` (FA 모달 10540-10679, 제출 핸들러 10714-10749, `renderFAProposalEval` 3929-3975)

**Interfaces:**
- Consumes: Task 1 `getNegotiationPersona`, Task 2 `feedback`, Task 3 `clauses`

- [ ] **Step 1: 평가 함수가 조항을 읽게 한다**

`renderFAProposalEval`의 `Opt` 다음에 추가:

```js
const clauses = {
  noTrade: Boolean($("faClauseNoTrade") && $("faClauseNoTrade").checked),
  optOutAfter: Number(($("faClauseOptOut") || {}).value) || null,
  teamOption: Boolean($("faClauseTeamOption") && $("faClauseTeamOption").checked)
};
```

`evaluateOfferAcceptance` 호출에 `clauses`와 `persona: GM.Offseason.getNegotiationPersona(p)`를 넣는다. 반환 박스에 조항 효용 1줄과 `r.feedback` 힌트 칩을 추가한다.

- [ ] **Step 2: 모달에 상대 카드·타임라인·조항 카드를 넣는다**

`<!-- 제안 조건 -->` 바로 위에 상대 카드와 타임라인을, 제안 조건 표 아래에 조항 카드를 넣는다.

```js
const persona = GM.Offseason.getNegotiationPersona(p);
const history = (negState.history || []).slice(-4);
```

- 상대 카드: `persona.label` + `persona.line`, 인내심 막대(`width:${negState.patience}%`), 경쟁 입찰(`negState.competingBid`)이 있으면 구단명·총액.
- 타임라인: `role="list"`, 각 `history` 항목 `role="listitem"`. `outcome`이 `COUNTER_OFFER`면 `counterOffer.totalManwon`, `SIGNED`면 "수락", `WALKED_AWAY`면 "결렬".
- 조항 카드: `faClauseNoTrade`(체크박스), `faClauseOptOut`(`select`: 0 없음 / 1 / 2), `faClauseTeamOption`(체크박스). 각 `<label>`로 감싸고 `aria-label` 부여. 체크·변경 시 `renderFAProposalEval(p.id)` 호출.

- [ ] **Step 3: 제출 핸들러가 조항을 넘기게 한다**

`data-fa-direct-negotiate` 핸들러에서 `Opt` 다음에 조항을 읽어 `negotiateFAPlayerDirect`에 넘긴다.

```js
const clauses = {
  noTrade: Boolean($("faClauseNoTrade") && $("faClauseNoTrade").checked),
  optOutAfter: Number(($("faClauseOptOut") || {}).value) || null,
  teamOption: Boolean($("faClauseTeamOption") && $("faClauseTeamOption").checked)
};
const res = GM.Offseason.negotiateFAPlayerDirect(STATE.ctx, pid, { Y, DP, BS, Opt, clauses });
```

- [ ] **Step 4: 빌드하고 화면을 확인한다**

Run: `node tools/build.mjs`
Then `ego-browser`로 `index.html`을 열고 `KBO_GM.UI.init("KIA")` → FA 시장 → 선수 모달:
- 상대 카드·타임라인·조항 카드가 보인다.
- 조항 체크 시 평가가 즉시 바뀐다.
- 콘솔 오류 0.

- [ ] **Step 5: 커밋**

```bash
git add src/gm-ui.js
git commit -m "feat: FA 협상실에 성향·타임라인·조항 카드 추가"
```

---

### Task 8: 트레이드 역제안 UI + 재계약 피드백

**Files:**
- Modify: `src/gm-ui.js` (트레이드 판정 박스 5041-5067, 재계약 평가 11701 부근)

**Interfaces:**
- Consumes: Task 6 `buildTradeCounterOffers`, Task 2 피드백 패턴

- [ ] **Step 1: 트레이드 판정 박스에 역제안 영역을 넣는다**

`evalRes`와 `hasAnyTradeCard` 계산 직후:

```js
const counterRes = !evalRes.isAcceptable && hasAnyTradeCard
  ? GM.Setup.buildTradeCounterOffers(ctx, { targetTeamId: partnerTeam.id, myPlayerIds: STATE.tradeMyPlayerIds, targetPlayerIds: STATE.tradeTargetPlayerIds, myPickRounds: STATE.tradeMyPickRounds, myPickYears: STATE.tradeMyPickYears, targetPickRounds: STATE.tradeTargetPickRounds, targetPickYears: STATE.tradeTargetPickYears, cashToPartner: STATE.tradeCashToPartner, cashFromPartner: STATE.tradeCashFromPartner })
  : { offers: [] };
```

판정 박스 안, `AI 조건 자동 조율` 버튼 옆에 후보 칩을 렌더한다.

```js
${counterRes.offers.map((o, i) => `<button type="button" class="btn-xs ghost" data-trade-counter="${i}">역제안: ${esc(o.label)}</button>`).join("")}
```

`data-trade-counter` 핸들러: `counterRes.offers[i].patch`를 `STATE`에 대입하고 `renderTradeSubPanel()`을 다시 호출한다. `patch` 키만 반영한다(`cashToPartner`/`cashFromPartner`, `myPickRounds`/`myPickYears`, `myPlayerIds`). 핸들러는 `data-action-auto-balance` 처리부(10836 부근) 옆에 둔다.

- [ ] **Step 2: 재계약 거절에 부족분 1줄을 넣는다**

`negotiateMultiIssueSalary` 결과가 `agreed === false`일 때 평가 박스에:

```js
const gap = Math.max(0, (res.playerDemand || 0) - (res.effectiveOfferValue || 0));
```

`선수 요구 대비 ${fmtMoney(gap)} 부족 — 보장 출전/인센티브/다년 전환으로 보완할 수 있습니다.`

- [ ] **Step 3: 빌드하고 화면을 확인한다**

Run: `node tools/build.mjs`
ego-browser로 트레이드 화면에서 저평가 카드를 구성 → 역제안 칩 표시 → 클릭 시 판정이 "합의 가능"으로 바뀐다. 재계약 화면에서 낮은 연봉 제안 → 부족분 문구 표시. 콘솔 오류 0.

- [ ] **Step 4: 커밋**

```bash
git add src/gm-ui.js
git commit -m "feat: 트레이드 역제안 칩과 재계약 부족분 피드백"
```

---

### Task 9: 게이트·소크·배포 산출물

**Files:**
- Modify: `docs/STATE.md` (검증 기준선·모듈 책임)
- Modify: `dist/kbo-gm.html` (빌드 산출물)

- [ ] **Step 1: 단위 테스트 전체**

Run: `node tests/negotiation-v2-test.js`
Expected: `ALL PASS`

- [ ] **Step 2: 기존 회귀 테스트**

Run: `node tests/soak-i01-i03-test.js`
Expected: `ALL PASS`

- [ ] **Step 3: 빠른 게이트**

Run: `npm run verify:fast`
Expected: PASS, baseline 회귀 없음

- [ ] **Step 4: 전체 게이트 1회**

Run: `npm run verify`
Expected: PASS, FA 잔류율 55~78%

- [ ] **Step 5: 3시즌 소크**

기존 소크 하네스(`%TEMP%\opencode\soak20\`)로 KIA 1팀 3시즌 진행. 시작 시 KIA 로스터에서 2명을 골라 각각 `faContract = { years: 3, signingBonus: 0, startSeason: currentYear, clauses: { optOutAfter: 1 } }`과 `{ ... teamOption: { year: 3, salaryManwon: salary } }`를 심는다. 확인:
- 크래시 0, 엔진 오류 0
- `context.contractClauseLog`에 `FA_OPT_OUT`·`TEAM_OPTION_*` 각 1건 이상
- 1군/2군/육성 정원 유지

- [ ] **Step 6: UI 계기판**

Run: `uicheck` (ego-browser 경유, `127.0.0.1:8645` 서버 필요)
Expected: 6케이스 구조 0 · console 0 · AA 위반 0 · aria 0, `docs/baseline-ui.json` 변경 없음

- [ ] **Step 7: dist 재빌드·동기 확인**

```bash
node tools/build.mjs
node tools/build.mjs --check
```

- [ ] **Step 8: STATE.md 갱신**

검증 기준선 표에 "협상 v2 단위 테스트 9/9", 모듈 책임에 `processContractClauses`·`buildTradeCounterOffers`를 추가한다.

- [ ] **Step 9: 커밋**

```bash
git add dist/kbo-gm.html docs/STATE.md
git commit -m "build: 협상 v2 반영 및 상태 문서 갱신"
```

---

## Self-Review 결과

- 스펙 §4.1~4.3 → Task 1·3·4. §5 → Task 2. §6 → Task 6. §7.1 → Task 7. §7.2~7.3 → Task 8. §8 → Task 9. 누락 없음.
- 타입 일관성: `getNegotiationPersona`, `processContractClauses`, `buildTradeCounterOffers`, `hasNoTradeClause`, `feedback` 필드명이 태스크 간 동일.
- Review Focus 5개 테스트를 Task 1·4·5·6에 배치.
- 비범위(새 모듈·MLB 옵션·트레이드 라운드 저장)를 태스크가 침범하지 않음.
