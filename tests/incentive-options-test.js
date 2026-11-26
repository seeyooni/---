import assert from "node:assert";
import { loadGM } from "./_lib.js";

const GM = loadGM();

let fails = 0;
function check(name, fn) {
  try {
    fn();
    console.log("PASS", name);
  } catch (e) {
    fails += 1;
    console.error("FAIL", name, "—", e.message);
  }
}

check("T1 카탈로그·정규화·최대 4조항·투타 타입 필터", () => {
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  const team = ctx.getUserTeam();
  const sp = team.getAllPlayers().find((p) => p.type === "pitcher" && p.pos === "SP");
  const bat = team.getAllPlayers().find((p) => p.type === "batter");
  assert(sp && bat, "선발/타자 픽스처 누락");

  const pMetrics = GM.FA.getIncentiveMetricsForPlayer(sp).map((m) => m.key);
  assert(pMetrics.includes("IP") && pMetrics.includes("W") && pMetrics.includes("SV") && pMetrics.includes("HLD") && pMetrics.includes("WAR"));
  assert(!pMetrics.includes("HR") && !pMetrics.includes("PA"));

  const bMetrics = GM.FA.getIncentiveMetricsForPlayer(bat).map((m) => m.key);
  assert(bMetrics.includes("PA") && bMetrics.includes("HR") && bMetrics.includes("RBI") && bMetrics.includes("SB") && bMetrics.includes("WAR"));
  assert(!bMetrics.includes("IP") && !bMetrics.includes("SV"));

  // 투수에게 타자 지표(HR) 전달 시 제외, 최대 4조항 캡, 0원 제외
  const norm = GM.FA.normalizeIncentiveClauses(sp, [
    { metric: "IP", threshold: 144, amountManwon: 5000 },
    { metric: "HR", threshold: 20, amountManwon: 5000 },
    { metric: "W", threshold: 10, amountManwon: 3000 },
    { metric: "SV", threshold: 20, amountManwon: 2000 },
    { metric: "HLD", threshold: 20, amountManwon: 2000 },
    { metric: "WAR", threshold: 3.0, amountManwon: 4000 },
    { metric: "WAR", threshold: 2.0, amountManwon: 0 }
  ]);
  assert.strictEqual(norm.length, 4, `최대 4조항 위반: ${norm.length}`);
  assert(!norm.some((c) => c.metric === "HR"), "투수에 타자 지표가 포함됨");
});

check("T2 보직·난이도별 체감 가치(마무리 150이닝 페널티 vs 세이브 우대)", () => {
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  const team = ctx.getUserTeam();
  const cp = team.getAllPlayers().find((p) => p.type === "pitcher" && (p.pos === "CP" || p.pos === "RP"));
  const sp = team.getAllPlayers().find((p) => p.type === "pitcher" && p.pos === "SP");
  assert(cp && sp);
  cp.pos = "CP";

  const cpRealistic = GM.FA.evaluateIncentiveClauses(cp, [{ metric: "SV", threshold: 20, amountManwon: 10000 }], 0.6);
  const cpImpossible = GM.FA.evaluateIncentiveClauses(cp, [{ metric: "IP", threshold: 150, amountManwon: 10000 }], 0.6);
  assert(
    cpRealistic.effectiveAnnualManwon > cpImpossible.effectiveAnnualManwon * 1.5,
    `마무리 세이브(${cpRealistic.effectiveAnnualManwon})가 150이닝(${cpImpossible.effectiveAnnualManwon})보다 훨씬 높아야 함`
  );

  const spRealistic = GM.FA.evaluateIncentiveClauses(sp, [{ metric: "IP", threshold: 144, amountManwon: 10000 }], 0.6);
  const spMismatch = GM.FA.evaluateIncentiveClauses(sp, [{ metric: "SV", threshold: 20, amountManwon: 10000 }], 0.6);
  assert(
    spRealistic.effectiveAnnualManwon > spMismatch.effectiveAnnualManwon * 1.5,
    `선발 144이닝(${spRealistic.effectiveAnnualManwon})이 세이브(${spMismatch.effectiveAnnualManwon})보다 훨씬 높아야 함`
  );
});

check("T3 FA 협상 평가 연동 & 조항 미지정 시 기존 공식 100% 불변", () => {
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  const team = ctx.getUserTeam();
  const sp = team.getAllPlayers().find((p) => p.type === "pitcher" && p.pos === "SP");
  assert(sp);

  // 조항 미지정 시 기존과 완전 동일
  const baseEval = GM.FA.evaluateOfferAcceptance(sp, { Y: 4, DP: 100000, BS: 200000, Opt: 40000 }, null, { isHomeTeam: true });
  const emptyClauseEval = GM.FA.evaluateOfferAcceptance(
    sp,
    { Y: 4, DP: 100000, BS: 200000, Opt: 40000, incentiveClauses: [] },
    null,
    { isHomeTeam: true }
  );
  assert.strictEqual(baseEval.U_offer, emptyClauseEval.U_offer);
  assert.strictEqual(baseEval.ratio, emptyClauseEval.ratio);

  // 같은 총 옵션 4억(연 1억×4년)이라도 현실적(IP 120) vs 비현실적(SV 30) 효용 차이
  const easyEval = GM.FA.evaluateOfferAcceptance(
    sp,
    { Y: 4, DP: 100000, BS: 200000, incentiveClauses: [{ metric: "IP", threshold: 120, amountManwon: 10000 }] },
    null,
    { isHomeTeam: true }
  );
  const hardEval = GM.FA.evaluateOfferAcceptance(
    sp,
    { Y: 4, DP: 100000, BS: 200000, incentiveClauses: [{ metric: "SV", threshold: 30, amountManwon: 10000 }] },
    null,
    { isHomeTeam: true }
  );
  assert.strictEqual(easyEval.offer.Opt, 40000, "연간 1억 × 4년 = 총 옵션 4억");
  assert(easyEval.U_offer > hardEval.U_offer, `현실 조항 효용(${easyEval.U_offer}) > 비현실 조항 효용(${hardEval.U_offer})`);
});

check("T4 조항별 시즌 종료 정산(부분 달성만 지급) — 투수 & 타자", () => {
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  const team = ctx.getUserTeam();
  const sp = team.getAllPlayers().find((p) => p.type === "pitcher" && p.pos === "SP");
  const bat = team.getAllPlayers().find((p) => p.type === "batter");

  const pRec = { g: 28, gs: 28, ip: 152, er: 52, k: 130, bb: 40, h: 135, hr: 12, w: 11, l: 7, sv: 0, hld: 0 };
  const pClauses = [
    { metric: "IP", threshold: 144, amountManwon: 5000 },
    { metric: "W", threshold: 10, amountManwon: 4000 },
    { metric: "W", threshold: 15, amountManwon: 6000 }
  ];
  const pSettle = GM.FA.settleIncentiveClauses(sp, pClauses, pRec);
  assert.strictEqual(pSettle.achievedCount, 2);
  assert.strictEqual(pSettle.paidManwon, 9000, `144IP+10W 달성 = 9000만원, 실제 ${pSettle.paidManwon}`);

  const bRec = { g: 135, pa: 520, ab: 460, h: 138, d: 28, t: 2, hr: 22, bb: 52, k: 85, rbi: 75, r: 80, sb: 18, cs: 4, gidp: 9 };
  const bClauses = [
    { metric: "PA", threshold: 446, amountManwon: 3000 },
    { metric: "HR", threshold: 20, amountManwon: 4000 },
    { metric: "RBI", threshold: 80, amountManwon: 5000 },
    { metric: "SB", threshold: 15, amountManwon: 2000 }
  ];
  const bSettle = GM.FA.settleIncentiveClauses(bat, bClauses, bRec);
  assert.strictEqual(bSettle.achievedCount, 3);
  assert.strictEqual(bSettle.paidManwon, 9000, `PA+HR+SB 달성 = 9000만원, 실제 ${bSettle.paidManwon}`);
});

check("T5 FA 체결 저장 → finalizeOffseasonAndStartSeason 연차별 정산", () => {
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  const team = ctx.getUserTeam();
  team.budget = 5000000;
  const sp = team.getAllPlayers().find((p) => p.type === "pitcher" && p.pos === "SP");
  assert(sp);
  sp.faContract = {
    years: 2,
    signingBonus: 50000,
    startSeason: 2025,
    clauses: { noTrade: false, optOutAfter: null, teamOption: null },
    incentiveClauses: [
      { metric: "IP", threshold: 140, amountManwon: 5000 },
      { metric: "W", threshold: 12, amountManwon: 4000 }
    ]
  };
  sp.rec = { g: 26, gs: 26, ip: 148, er: 50, k: 120, bb: 35, h: 130, hr: 10, w: 9, l: 8, sv: 0, hld: 0 };

  ctx.currentYear = 2025;
  ctx.firstPlayedSeason = 2025;
  const beforeBudget = team.budget;
  let seed = 7;
  const detRng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  GM.SpringCamp.finalizeOffseasonAndStartSeason(ctx, { rng: detRng });

  // IP 148 >= 140 달성(5000만), W 9 < 12 미달 → 5000만 지급 + 2년차(2026) 위해 조항 유지
  assert(team.budget <= beforeBudget - 5000, "FA 세부 인센티브 5000만원이 예산에서 차감되어야 함");
  assert(
    sp.faContract && Array.isArray(sp.faContract.incentiveClauses) && sp.faContract.incentiveClauses.length === 2,
    "2년 계약 1년차 정산 후 2년차 정산을 위해 조항이 유지되어야 함"
  );
  assert(
    (ctx.leagueNews || []).some((n) => String(n).includes(sp.name) && String(n).includes("인센티브")),
    "리그 뉴스에 세부 인센티브 정산 기록 누락"
  );
});

check("T6 비FA 다년계약 세부 인센티브 평가·체결·시즌 전환 정산 & 구세이브 하위호환", () => {
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  const team = ctx.getUserTeam();
  team.budget = 5000000;
  const cand = GM.NonFA.getCandidates(ctx, team.id)[0];
  assert(cand, "비FA 후보 없음");
  const player = team.getAllPlayers().find((p) => p.id === cand.playerId);
  assert(player);

  const clauses =
    player.type === "pitcher"
      ? [{ metric: "IP", threshold: 100, amountManwon: 4000 }, { metric: "WAR", threshold: 5.0, amountManwon: 4000 }]
      : [{ metric: "PA", threshold: 350, amountManwon: 4000 }, { metric: "HR", threshold: 40, amountManwon: 4000 }];

  const aav = Math.max(cand.demandAAV + 20000, 40000);
  const res = GM.NonFA.signContract(ctx, team.id, player.id, {
    years: cand.desiredYears,
    aav,
    structure: "EVEN",
    incentiveClauses: clauses
  });
  assert.strictEqual(res.ok, true, `비FA 체결 실패: ${res.reason}`);
  assert(Array.isArray(player.nonFAContract.incentiveClauses) && player.nonFAContract.incentiveClauses.length === 2);

  // 1개만 달성하는 기록 주입 후 정산
  const targetYear = player.nonFAContract.startYear;
  if (player.type === "pitcher") {
    player.rec = { g: 25, gs: 20, ip: 120, er: 55, k: 90, bb: 40, h: 120, hr: 15, w: 6, l: 8, sv: 0, hld: 0 };
  } else {
    player.rec = { g: 120, pa: 460, ab: 410, h: 110, d: 20, t: 1, hr: 12, bb: 42, k: 80, rbi: 55, r: 60, sb: 5, cs: 2, gidp: 8 };
  }
  const b0 = team.budget;
  const tr = GM.NonFA.processSeasonTransition(ctx, team, player, targetYear, () => 0.9);
  assert(Array.isArray(tr) && tr.some((e) => e.includes("인센티브")), `비FA 세부 인센티브 이벤트 누락: ${JSON.stringify(tr)}`);
  assert.strictEqual(team.budget, b0 - 4000, `달성 1건(4000만)만 지급되어야 함: ${b0 - team.budget}`);
  assert.strictEqual(player.nonFAContract.optionsPaid, 4000);
});

console.log(fails === 0 ? "ALL PASS" : `${fails} FAIL`);
process.exit(fails === 0 ? 0 : 1);
