// 협상 엔진 v2 — 성향·조항·피드백·집행 단위 테스트 (TDD)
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
  const baseEval = GM.FA.evaluateOfferAcceptance(player, base, target, { rng: () => 0.5 });
  const noTrade = GM.FA.evaluateOfferAcceptance(player, { ...base, clauses: { noTrade: true } }, target, { rng: () => 0.5 });
  const teamOpt = GM.FA.evaluateOfferAcceptance(player, { ...base, clauses: { teamOption: true } }, target, { rng: () => 0.5 });
  const optOut = GM.FA.evaluateOfferAcceptance(player, { ...base, clauses: { optOutAfter: 1 } }, target, { rng: () => 0.5 });
  assert(noTrade.clauseUtilityManwon > 0, `노트레이드 ${noTrade.clauseUtilityManwon}`);
  assert(teamOpt.clauseUtilityManwon < 0, `팀옵션 ${teamOpt.clauseUtilityManwon}`);
  assert(optOut.clauseUtilityManwon > 0, `옵트아웃 ${optOut.clauseUtilityManwon}`);
  assert.strictEqual(noTrade.U_offer - baseEval.U_offer, noTrade.clauseUtilityManwon);
});

console.log(fails === 0 ? "ALL PASS" : `${fails} FAIL`);
process.exit(fails === 0 ? 0 : 1);
