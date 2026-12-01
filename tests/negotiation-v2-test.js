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
  assert(res.ok, res.message);
  assert.strictEqual(res.feedback.code, "SHORT_TOTAL");
  assert(res.feedback.gapManwon > 0, `gap=${res.feedback.gapManwon}`);
  assert(Array.isArray(res.feedback.hints) && res.feedback.hints.length >= 1);
});

check("T4b 성향별 maxRounds·인내심 차등", () => {
  const c = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  c.ownerConfidence = 95;
  const kia = c.getTeam("KIA");
  kia.ownerTrust = 100;
  kia.budget = Math.max(kia.budget || 0, 5000000);
  c.currentDate = "2024-11-06";
  c.currentYear = 2024;
  c.faNegotiationOpenDate = "2024-11-01";
  c.faMarketPhase = "PRIORITY";
  const all = kia.getAllPlayers();
  // 30억 미만(구단주 대형계약 승인 게이트 미진입) 표본 우선 선택 — 성향별 라운드/인내심 순수 검증
  const pickByArchetype = (arch) => {
    const matches = all.filter((x) => GM.Offseason.getNegotiationPersona(x).archetype === arch);
    return matches.find((x) => {
      const prof = GM.Offseason.evaluateFAPlayerMarketProfile(x, c);
      return prof && prof.demandTotal < 280000;
    }) || matches[0];
  };
  const hardball = pickByArchetype("HARDBALL");
  const dealMaker = pickByArchetype("DEAL_MAKER");
  assert(hardball && dealMaker, "성향 표본 부족");
  const runRounds = (orig) => {
    const p = Object.assign(Object.create(Object.getPrototypeOf(orig)), orig);
    p.formerTeamId = "KIA";
    p.teamId = null;
    p.status = "FA";
    p.faYears = 9;
    p.faNegotiationState = null;
    p.faProfile = GM.Offseason.evaluateFAPlayerMarketProfile(p, c);
    c.faPool = [p];
    const bd = p.faProfile.breakdown;
    // ratio ~0.90 수준 제안(즉시 결렬 0.76 이상, 즉시 타결 1.05 미만)
    const offer = { Y: bd.Y, DP: Math.round(bd.DP * 0.88), BS: Math.round(bd.BS * 0.88), Opt: bd.Opt };
    let r;
    for (let i = 0; i < 6; i++) {
      r = GM.Offseason.negotiateFAPlayerDirect(c, p.id, offer, { rng: () => 0.99 });
      if (r.outcome === "WALKED_AWAY" || r.outcome === "SIGNED") break;
    }
    return { rounds: r.round, maxRounds: r.maxRounds, outcome: r.outcome };
  };
  const h = runRounds(hardball);
  const d = runRounds(dealMaker);
  assert.strictEqual(h.maxRounds, 3, `HARDBALL maxRounds=${h.maxRounds}`);
  assert.strictEqual(d.maxRounds, 4, `DEAL_MAKER maxRounds=${d.maxRounds}`);
  assert(h.rounds < d.rounds, `HARDBALL(${h.rounds}) < DEAL_MAKER(${d.rounds})`);
});

check("T5 FA 서명 시 조항·인센티브 기록", () => {
  const c = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  c.ownerConfidence = 95;
  const kia = c.getTeam("KIA");
  kia.ownerTrust = 100;
  kia.budget = Math.max(kia.budget || 0, 5000000);
  c.currentDate = "2024-11-06";
  c.currentYear = 2024;
  c.faNegotiationOpenDate = "2024-11-01";
  c.faMarketPhase = "PRIORITY";
  const p =
    kia.roster1G.find((x) => {
      const prof = GM.Offseason.evaluateFAPlayerMarketProfile(x, c);
      return prof && prof.demandTotal < 280000;
    }) || kia.roster1G[0];
  kia.roster1G = kia.roster1G.filter((x) => x !== p);
  p.formerTeamId = "KIA";
  p.teamId = null;
  p.status = "FA";
  p.faYears = 9;
  p.faProfile = GM.Offseason.evaluateFAPlayerMarketProfile(p, c);
  c.faPool = [p];
  const bd = p.faProfile.breakdown;
  const optVal = Math.max(5000, bd.Opt || 0);
  const res = GM.Offseason.negotiateFAPlayerDirect(c, p.id, {
    Y: p.faProfile.demandYears, DP: bd.DP, BS: bd.BS, Opt: optVal,
    clauses: { noTrade: true, optOutAfter: 1, teamOption: true }
  }, { rng: () => 0.5 });
  assert.strictEqual(res.outcome, "SIGNED", res.message);
  assert.strictEqual(p.faContract.clauses.noTrade, true);
  assert.strictEqual(p.faContract.clauses.optOutAfter, 1);
  assert.strictEqual(p.faContract.clauses.teamOption.year, 3);
  assert.strictEqual(p.faContract.startSeason, 2025);
  assert.strictEqual(p.incentiveClauseManwon, optVal);
  assert.strictEqual(p.incentiveStartSeason, 2025);
  assert.strictEqual(p.incentiveOptionKey, optVal >= 3000 ? "MAJOR_OPT" : "MODEST_OPT");
});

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
  p.career = [{ year: 2025, war: 4.5, rec: { g: 130, hr: 25, rbi: 90 } }];
  p.faContract = { years: 2, signingBonus: 0, startSeason: 2024, clauses: { teamOption: { year: 3, salaryManwon: 10000 } } };
  const r1 = GM.Offseason.processContractClauses(c, t, p, 2026);
  assert.strictEqual(r1.type, "TEAM_OPTION_EXERCISED");
  assert.strictEqual(p.underContractFor, 2026);
  assert(p.salary <= Math.round(3000 * 1.1), `상한 초과: ${p.salary}`);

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

check("T10 트레이드 역제안이 실제로 통과한다", () => {
  const c = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  c.currentDate = "2025-06-01";
  const me = c.getUserTeam();
  const partner = c.getTeam("LG");
  const myPool = me.roster1G.filter((p) => (!p.nationality || p.nationality === "KOR") && !GM.Setup.hasNoTradeClause(p));
  const lgPool = partner.roster1G.filter((p) => (!p.nationality || p.nationality === "KOR") && !GM.Setup.hasNoTradeClause(p));
  let spec = null;
  for (const t of lgPool) {
    for (const w of myPool) {
      const cand = { targetTeamId: "LG", myPlayerIds: [w.id], targetPlayerIds: [t.id] };
      if (!GM.Setup.evaluateTradePackage(c, cand).isAcceptable) {
        spec = cand;
        break;
      }
    }
    if (spec) break;
  }
  assert(spec, "거절되는 트레이드 조합 없음");
  const res = GM.Setup.buildTradeCounterOffers(c, spec);
  assert(res.ok);
  assert(res.offers.length >= 1, "역제안 0건");
  res.offers.forEach((o) => {
    const ev = GM.Setup.evaluateTradePackage(c, { ...spec, ...o.patch });
    assert(ev.isAcceptable, `${o.kind} 역제안이 여전히 거절: diff=${ev.diff}`);
    if (o.kind === "CASH") assert((o.patch.cashToPartner || 0) >= 0, `음수 cashToPartner: ${o.patch.cashToPartner}`);
  });
  // 상대 현금 요청 시 음수 cashToPartner 금지
  const negCashSpec = { ...spec, cashFromPartner: 200000 };
  const negRes = GM.Setup.buildTradeCounterOffers(c, negCashSpec);
  negRes.offers.forEach((o) => {
    if (o.kind === "CASH") assert((o.patch.cashToPartner || 0) >= 0, `음수 cashToPartner: ${o.patch.cashToPartner}`);
  });
});

check("T11 트레이드 불가 조건이면 역제안 없음", () => {
  const c = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  c.currentDate = "2025-09-01"; // 마감 후
  const res = GM.Setup.buildTradeCounterOffers(c, { targetTeamId: "LG", myPlayerIds: [], targetPlayerIds: [] });
  assert.strictEqual(Array.isArray(res.offers) && res.offers.length, 0);
});

console.log(fails === 0 ? "ALL PASS" : `${fails} FAIL`);
process.exit(fails === 0 ? 0 : 1);
