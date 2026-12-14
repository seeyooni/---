import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadEconomy() {
  const sandbox = {
    console,
    Math,
    Date,
    Number,
    String,
    Array,
    Object,
    Map,
    Set,
    JSON,
    Boolean,
    isNaN,
    isFinite
  };
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;
  sandbox.KBO_GM = {};
  const code = fs.readFileSync(path.join(__dirname, "..", "src", "gm-economy.js"), "utf8");
  vm.runInNewContext(code, sandbox, { filename: "src/gm-economy.js" });
  return sandbox.KBO_GM.Economy;
}

function makePlayer(id, name, ovr, age, pos = "3B", extra = {}) {
  return {
    id,
    name,
    pos,
    age,
    type: pos === "SP" || pos === "RP" ? "pitcher" : "batter",
    salary: extra.salary || 30000,
    stats: extra.stats || {},
    getTrueOvr: () => ovr
  };
}

function makeTeam(id, opts = {}) {
  const roster = opts.roster1G || [
    makePlayer(`${id}_1`, "김슈퍼", 88, 22, "3B", { stats: { hr: 32, ops: 0.99 } }),
    makePlayer(`${id}_2`, "박에이스", 85, 25, "SP", { stats: { w: 14, era: 2.65 } }),
    makePlayer(`${id}_3`, "이주전", 78, 28, "CF", { stats: { hr: 15, ops: 0.81 } }),
    makePlayer(`${id}_4`, "최베테랑", 76, 33, "1B", { stats: { hr: 18, ops: 0.82 } }),
    makePlayer(`${id}_5`, "정유격", 74, 24, "SS", { stats: { hr: 6, ops: 0.72 } }),
    makePlayer(`${id}_6`, "강백업", 69, 27, "LF", { stats: { hr: 2, ops: 0.64 } })
  ];
  return {
    id,
    name: opts.name || id,
    budget: opts.budget != null ? opts.budget : 3000000,
    fanRatio: opts.fanRatio != null ? opts.fanRatio : 55,
    ownerTrust: 65,
    ticketPolicy: "normal",
    record: opts.record || { w: 30, l: 30, d: 0 },
    _recentResults: opts._recentResults || [1, 0, 1, 0, 1, 0],
    roster1G: roster,
    getTotalPayroll: () => opts.payroll || 1200000
  };
}

function makeContext(team, opts = {}) {
  return {
    currentYear: opts.year || 2025,
    currentWeek: opts.week || 1,
    currentDate: opts.date || "2025-05-10",
    userTeamId: team.id,
    difficulty: "normal",
    kboTeams: [team],
    standings: [{ teamId: team.id, rank: opts.rank || 5 }]
  };
}

let fails = 0;
function check(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (err) {
    fails += 1;
    console.error(`FAIL ${name} — ${err.message}`);
  }
}

check("T1 구세이브 호환(ensureMarketing) 및 KBO 실측 단가/마진 상수", () => {
  const Eco = loadEconomy();
  assert(Eco.UNIFORM_CONFIG, "UNIFORM_CONFIG가 export되어야 함");
  assert.strictEqual(Eco.UNIFORM_CONFIG.authenticMarkingPrice, 15.9, "어센틱+마킹 단가는 15.9만 원이어야 함");
  // [2026-12 유니폼 매출 현실화] 레플리카 중심 판매 믹스 — 실현 단가 약 9.2만원(KIA 2024 12만 장·110억)과 혼합 중간값 11.5만 원
  assert.strictEqual(Eco.UNIFORM_CONFIG.avgPrice, 11.5, "혼합 평균 단가는 11.5만 원이어야 함");
  assert.strictEqual(Eco.UNIFORM_CONFIG.consignmentRate, 0.15);
  assert.strictEqual(Eco.UNIFORM_CONFIG.directRate, 0.28);
  assert.strictEqual(Eco.UNIFORM_CONFIG.royaltyRate, 0.05);

  const legacyTeam = makeTeam("KIA");
  assert.strictEqual(legacyTeam.marketing, undefined);
  const mkt = Eco.ensureMarketing(legacyTeam, 2025);
  assert.strictEqual(mkt.year, 2025);
  assert.strictEqual(mkt.directStore, false);
  assert.strictEqual(mkt.sponsorKey, "STABLE");
  assert.strictEqual(mkt.seasonUnits, 0);
});

check("T2 팬심(fanRatio) 상승에 따른 유니폼 판매량 확대 및 평년 24주 밸런스", () => {
  const Eco = loadEconomy();
  const lowFan = makeTeam("LOW", { fanRatio: 30 });
  const midFan = makeTeam("MID", { fanRatio: 55 });
  const highFan = makeTeam("HIGH", { fanRatio: 85 });
  const maxFan = makeTeam("MAX", { fanRatio: 98 });

  const rLow = Eco.settleWeeklyFinance(makeContext(lowFan), lowFan, { w: 3, l: 3 });
  const rMid = Eco.settleWeeklyFinance(makeContext(midFan), midFan, { w: 3, l: 3 });
  const rHigh = Eco.settleWeeklyFinance(makeContext(highFan), highFan, { w: 3, l: 3 });
  const rMax = Eco.settleWeeklyFinance(makeContext(maxFan), maxFan, { w: 3, l: 3 });

  assert(rLow.uniformUnits < rMid.uniformUnits, `팬심 30(${rLow.uniformUnits}) < 팬심 55(${rMid.uniformUnits})`);
  assert(rMid.uniformUnits < rHigh.uniformUnits, `팬심 55(${rMid.uniformUnits}) < 팬심 85(${rHigh.uniformUnits})`);
  assert(rHigh.uniformUnits < rMax.uniformUnits, `팬심 85(${rHigh.uniformUnits}) < 팬심 98(${rMax.uniformUnits})`);
  assert(rHigh.uniformUnits >= Math.round(rMid.uniformUnits * 1.45), "팬심 85는 평년 55 대비 45%+ 이상 판매량 상승해야 함");

  // 평년 중위권 구단 24주 누적 마케팅(기본광고+스폰서+유니폼순수익) ≈ 40~52억 범위
  const avgTeam = makeTeam("AVG", { fanRatio: 55 });
  const avgCtx = makeContext(avgTeam, { rank: 5 });
  let totalMktRev = 0;
  for (let w = 1; w <= 24; w++) {
    avgCtx.currentWeek = w;
    const res = Eco.settleWeeklyFinance(avgCtx, avgTeam, { w: 3, l: 3 });
    totalMktRev += res.marketingRevenue;
  }
  assert(
    totalMktRev >= 380000 && totalMktRev <= 520000,
    `평년 중위권 24주 마케팅 순수익이 38~52억 범위여야 함 (실측: ${(totalMktRev / 10000).toFixed(1)}억)`
  );
});

check("T3 구단 직영 스토어 전환(3억 투자) — 순수익률 15%→28% 상승 및 중복/예산 부족 차단", () => {
  const Eco = loadEconomy();
  const teamA = makeTeam("A", { fanRatio: 65, budget: 2000000, payroll: 1200000 });
  const teamB = makeTeam("B", { fanRatio: 65, budget: 2000000, payroll: 1200000 });
  const ctxA = makeContext(teamA);
  const ctxB = makeContext(teamB);

  const up = Eco.upgradeDirectStore(ctxB, teamB);
  assert.strictEqual(up.ok, true);
  assert.strictEqual(teamB.marketing.directStore, true);
  assert.strictEqual(teamB.budget, 2000000 - 30000);

  // 중복 전환 차단
  const dup = Eco.upgradeDirectStore(ctxB, teamB);
  assert.strictEqual(dup.ok, false);

  // 예산 부족 차단
  const broke = makeTeam("BROKE", { budget: 1210000, payroll: 1200000 });
  const failUp = Eco.upgradeDirectStore(makeContext(broke), broke);
  assert.strictEqual(failUp.ok, false);

  // 같은 조건에서 직영(28%)이 위탁(15%)보다 순수익이 확실히 큼
  const resA = Eco.settleWeeklyFinance(ctxA, teamA, { w: 3, l: 3 });
  const resB = Eco.settleWeeklyFinance(ctxB, teamB, { w: 3, l: 3 });
  assert(resB.uniformNet > resA.uniformNet * 1.7, `직영(${resB.uniformNet}) > 위탁(${resA.uniformNet})×1.7`);
});

check("T4 메인 스폰서 계약 선택 및 시즌 결산 보너스 정산(성적형·흥행형)", () => {
  const Eco = loadEconomy();
  // 1) 성적 연동형: 가을야구 + 한국시리즈 우승 (+23억)
  const champ = makeTeam("KIA", { fanRatio: 80 });
  const ctxC = makeContext(champ, { week: 1 });
  const sel = Eco.selectSponsor(ctxC, champ, "PERFORMANCE");
  assert.strictEqual(sel.ok, true);
  assert.strictEqual(champ.marketing.sponsorKey, "PERFORMANCE");
  assert.strictEqual(champ.marketing.sponsorLocked, true);
  // 시즌 중 재변경 차단
  assert.strictEqual(Eco.selectSponsor(ctxC, champ, "STABLE").ok, false);

  const budgetBefore = champ.budget;
  Eco.closeSeasonBooks(ctxC, { postseasonIds: ["KIA", "SAM", "LG", "SSG", "KT"], championTeamId: "KIA" });
  assert.strictEqual(champ.budget - budgetBefore, 230000, "가을야구 8억 + 우승 15억 = 23억 정산되어야 함");
  assert.strictEqual(champ.marketing.sponsorBonusPaid, 230000);

  // 2) 흥행 연동형: 유니폼 8만 장 돌파 (+10억)
  const popTeam = makeTeam("SAM", { fanRatio: 90 });
  const ctxP = makeContext(popTeam, { week: 1 });
  assert.strictEqual(Eco.selectSponsor(ctxP, popTeam, "POPULARITY").ok, true);
  popTeam.marketing.seasonUnits = 85000;
  const bBeforeP = popTeam.budget;
  Eco.closeSeasonBooks(ctxP, { postseasonIds: ["KIA"], championTeamId: "KIA" });
  assert.strictEqual(popTeam.budget - bBeforeP, 100000, "유니폼 8만장 달성 보너스 10억 정산되어야 함");
});

check("T5 스페셜·컬래버 유니폼 출시 — 제작비·팬심·부스트·기간 차감·시즌 2회 제한", () => {
  const Eco = loadEconomy();
  const baseTeam = makeTeam("BASE", { fanRatio: 60 });
  const boostTeam = makeTeam("BOOST", { fanRatio: 60 });

  const l1 = Eco.launchSpecialUniform(makeContext(boostTeam), boostTeam, "COLLAB");
  assert.strictEqual(l1.ok, true);
  assert.strictEqual(boostTeam.fanRatio, 62, "캐릭터 컬래버 출시 시 팬심 +2 반영");
  assert.strictEqual(boostTeam.budget, 3000000 - 20000, "제작비 2억 차감");

  const rBase = Eco.settleWeeklyFinance(makeContext(baseTeam), baseTeam, { w: 3, l: 3 });
  const rBoost = Eco.settleWeeklyFinance(makeContext(boostTeam), boostTeam, { w: 3, l: 3 });
  assert(rBoost.uniformUnits > Math.round(rBase.uniformUnits * 1.25), "컬래버 부스트(+30%)가 판매량에 반영되어야 함");
  assert.strictEqual(boostTeam.marketing.activeBoosts[0].weeksLeft, 7, "주간 정산 후 지속 기간 1주 차감");

  // 2번째 출시 허용, 3번째 출시 차단
  const l2 = Eco.launchSpecialUniform(makeContext(boostTeam), boostTeam, "HERITAGE");
  assert.strictEqual(l2.ok, true);
  const l3 = Eco.launchSpecialUniform(makeContext(boostTeam), boostTeam, "STAR_MILESTONE");
  assert.strictEqual(l3.ok, false, "시즌 최대 2회 제한이 동작해야 함");
});

check("T6 선수별 유니폼 판매 TOP 5 랭킹 — 젊은 슈퍼스타 1위 및 점유율 합산 정합", () => {
  const Eco = loadEconomy();
  const team = makeTeam("KIA", { fanRatio: 80 });
  const ctx = makeContext(team);
  Eco.settleWeeklyFinance(ctx, team, { w: 4, l: 2 });
  const top5 = Eco.getUniformSalesRanking(team, 5);
  assert.strictEqual(top5.length, 5);
  assert.strictEqual(top5[0].name, "김슈퍼", "OVR 88·22세 슈퍼스타가 판매 1위여야 함");
  assert(top5[0].sharePct >= 30, `슈퍼스타 점유율이 30% 이상이어야 함 (실측: ${top5[0].sharePct}%)`);
  assert(top5[0].units >= top5[1].units && top5[1].units >= top5[2].units, "내림차순 정렬이어야 함");
  assert(top5[0].revenueManwon > 0, "추정 매출이 양수여야 함");
});

check("T7 시즌 전환 시 직영 스토어 영구 유지 및 시즌별 지표 초기화", () => {
  const Eco = loadEconomy();
  const team = makeTeam("KIA", { fanRatio: 70 });
  const ctx25 = makeContext(team, { year: 2025 });
  Eco.upgradeDirectStore(ctx25, team);
  Eco.selectSponsor(ctx25, team, "PERFORMANCE");
  Eco.launchSpecialUniform(ctx25, team, "COLLAB");
  Eco.settleWeeklyFinance(ctx25, team, { w: 4, l: 2 });

  const mkt26 = Eco.ensureMarketing(team, 2026);
  assert.strictEqual(mkt26.year, 2026);
  assert.strictEqual(mkt26.directStore, true, "직영 스토어는 다음 시즌에도 유지되어야 함");
  assert.strictEqual(mkt26.seasonUnits, 0, "시즌 누적 판매량은 초기화되어야 함");
  assert.strictEqual(mkt26.sponsorLocked, false, "다음 시즌엔 새 스폰서를 선택할 수 있어야 함");
  assert.strictEqual(mkt26.specialLaunches.length, 0);
  assert.strictEqual(mkt26.activeBoosts.length, 0);
});

console.log(fails === 0 ? "ALL PASS" : `${fails} FAIL`);
process.exit(fails === 0 ? 0 : 1);
