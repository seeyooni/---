import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");

function loadSandbox(files = ["src/gm-frontoffice.js"]) {
  const sandbox = { console, Math, Date, JSON, Array, Object, Number, String, Boolean, Set, Map };
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;
  sandbox.window = sandbox;
  sandbox.KBO_GM = {};
  vm.createContext(sandbox);
  for (const rel of files) {
    const code = fs.readFileSync(path.join(ROOT, rel), "utf8");
    vm.runInContext(code, sandbox, { filename: rel });
  }
  return sandbox;
}

function makePlayer(overrides = {}) {
  const ovr = overrides.ovr ?? 74;
  return {
    id: overrides.id || "p_1",
    name: overrides.name || "선수",
    age: overrides.age ?? 24,
    pos: overrides.pos || "SS",
    rec: overrides.rec || { g: 60, pa: 220, ip: 0 },
    career: overrides.career || [],
    getTrueOvr() {
      return ovr;
    }
  };
}

function makeTeam(overrides = {}) {
  const roster1G = overrides.roster1G || [
    makePlayer({ id: `${overrides.id || "LG"}_p1`, age: 23, ovr: 75 }),
    makePlayer({ id: `${overrides.id || "LG"}_p2`, age: 24, ovr: 73 }),
    makePlayer({ id: `${overrides.id || "LG"}_p3`, age: 25, ovr: 76 }),
    makePlayer({ id: `${overrides.id || "LG"}_p4`, age: 22, ovr: 72 }),
    makePlayer({ id: `${overrides.id || "LG"}_p5`, age: 21, ovr: 68 })
  ];
  const roster2G = overrides.roster2G || [];
  const rosterDev = overrides.rosterDev || [];
  const budget = overrides.budget ?? 3500000;
  const payroll = overrides.payroll ?? 3100000;
  return {
    id: overrides.id || "LG",
    name: overrides.name || "LG 트윈스",
    budget,
    ownerTrust: overrides.ownerTrust ?? 60,
    fanRatio: overrides.fanRatio ?? 65,
    ownerExpectation: overrides.ownerExpectation || {
      archetype: overrides.archetype || "PRESTIGE",
      targetRank: overrides.targetRank ?? 3
    },
    realisticGMState: {
      mediaSentiment: overrides.mediaSentiment ?? 60
    },
    finance: overrides.finance || {
      year: overrides.financeYear ?? 2025,
      booksClosed: true,
      closingAvailable: overrides.closingAvailable ?? (budget - payroll)
    },
    pressState: {
      promises: overrides.promises || []
    },
    facilities: {
      scoutHq: overrides.scoutHq ?? 3
    },
    record: overrides.record || { w: 80, l: 60, d: 4 },
    roster1G,
    roster2G,
    rosterDev,
    getTotalPayroll() {
      return payroll;
    },
    getAvailableBudget() {
      return budget - payroll;
    },
    getAllPlayers() {
      return [...this.roster1G, ...this.roster2G, ...this.rosterDev];
    }
  };
}

function makeLeagueContext(overrides = {}) {
  const year = overrides.currentYear ?? 2026;
  const completedYear = year - 1;
  const defs = [
    { id: "LG", name: "LG 트윈스", archetype: "PRESTIGE", targetRank: 2, rank: 2, w: 82, l: 58, d: 4, scoutHq: 4 },
    { id: "KIA", name: "KIA 타이거즈", archetype: "PRESTIGE", targetRank: 1, rank: 5, w: 72, l: 68, d: 4, scoutHq: 5 },
    { id: "SSG", name: "SSG 랜더스", archetype: "PRESTIGE", targetRank: 2, rank: 6, w: 70, l: 70, d: 4, scoutHq: 3 },
    { id: "SAM", name: "삼성 라이온즈", archetype: "PRESTIGE", targetRank: 3, rank: 1, w: 88, l: 52, d: 4, scoutHq: 4 },
    { id: "DOO", name: "두산 베어스", archetype: "MONEYBALL", targetRank: 4, rank: 3, w: 79, l: 61, d: 4, scoutHq: 3 },
    { id: "KT", name: "KT 위즈", archetype: "MONEYBALL", targetRank: 4, rank: 4, w: 75, l: 65, d: 4, scoutHq: 2 },
    { id: "LOT", name: "롯데 자이언츠", archetype: "MONEYBALL", targetRank: 5, rank: 7, w: 66, l: 74, d: 4, scoutHq: 2 },
    { id: "NC", name: "NC 다이노스", archetype: "MONEYBALL", targetRank: 6, rank: 8, w: 63, l: 77, d: 4, scoutHq: 2 },
    { id: "HAN", name: "한화 이글스", archetype: "REBUILDING", targetRank: 7, rank: 9, w: 58, l: 82, d: 4, scoutHq: 1 },
    { id: "KIW", name: "키움 히어로즈", archetype: "REBUILD", targetRank: 8, rank: 10, w: 51, l: 89, d: 4, scoutHq: 1 }
  ];
  const kboTeams = (overrides.kboTeams || defs).map((d) =>
    d.getAllPlayers ? d : makeTeam({ ...d, financeYear: completedYear })
  );
  const standings = overrides.standings || defs.map((d) => ({
    teamId: d.id,
    rank: d.rank,
    w: d.w,
    l: d.l,
    d: d.d
  }));
  let scoutingRefreshed = 0;
  const ctx = {
    currentYear: year,
    userTeamId: overrides.userTeamId || "LG",
    kboTeams,
    standings,
    postseasonHistory: overrides.postseasonHistory || [{ year: completedYear, championTeamId: "SAM" }],
    gmContract: overrides.gmContract || {
      yearsLeft: 3,
      totalYears: 3,
      signingBonus: 30000,
      annualSalary: 30000,
      totalAmount: 120000,
      status: "ACTIVE",
      history: []
    },
    scoutLevel: 4,
    scoutDispatch: { maxScouts: 6, allocation: { domestic: 3, amateur: 2, foreign: 1 } },
    deptDelegation: { scouting: true },
    deptEscalationRejects: { medical: 2 },
    deptReports: [{ id: "old_rep_1", title: "구 구단 리포트" }],
    pendingEvents: [{ id: "ev_1", teamId: "LG", type: "AI_TRADE_OFFER" }],
    todaysBriefing: { date: `${year}-01-01`, items: ["구 구단 업무"] },
    getTeam(id) {
      return this.kboTeams.find((t) => t.id === id) || null;
    },
    getUserTeam() {
      return this.getTeam(this.userTeamId);
    },
    refreshAllScoutingReports() {
      scoutingRefreshed += 1;
    },
    _getScoutingRefreshCount() {
      return scoutingRefreshed;
    }
  };
  if (overrides.gmCareer) ctx.gmCareer = overrides.gmCareer;
  return ctx;
}

const results = [];
function test(name, fn) {
  try {
    fn();
    results.push({ name, ok: true });
    console.log(`PASS ${name}`);
  } catch (err) {
    results.push({ name, ok: false, err });
    console.error(`FAIL ${name}: ${err.message}`);
  }
}

test("T1: 성향 정규화(REBUILDING->REBUILD), 가중치 합계 100 및 동일 성적 성향별 점수 차별화", () => {
  const sb = loadSandbox();
  const Career = sb.KBO_GM.Career;
  assert.ok(Career, "KBO_GM.Career should be defined");
  assert.equal(Career.normalizeArchetype("REBUILDING"), "REBUILD");
  assert.equal(Career.normalizeArchetype("PRESTIGE"), "PRESTIGE");
  assert.equal(Career.normalizeArchetype("MONEYBALL"), "MONEYBALL");
  assert.equal(Career.normalizeArchetype("UNKNOWN"), "MONEYBALL");

  for (const key of ["PRESTIGE", "MONEYBALL", "REBUILD"]) {
    const w = Career.ARCHETYPE_WEIGHTS[key];
    const sum = w.performance + w.finance + w.popularity + w.development + w.pledge;
    assert.equal(sum, 100, `${key} weights must sum to 100`);
  }

  // 저성적(9위) + 풍부한 유망주 + 흑자 재정: REBUILD > MONEYBALL > PRESTIGE
  const makeReviewFor = (archetype) => {
    const ctx = makeLeagueContext({ userTeamId: "HAN" });
    const team = ctx.getUserTeam();
    team.ownerExpectation = { archetype, targetRank: 5 };
    team.budget = 3500000;
    team.finance = { year: 2025, booksClosed: true, closingAvailable: 520000 };
    team.fanRatio = 50;
    return Career.computeAnnualReview(ctx, 2025);
  };
  const rPrestige = makeReviewFor("PRESTIGE");
  const rMoneyball = makeReviewFor("MONEYBALL");
  const rRebuild = makeReviewFor("REBUILDING");
  assert.equal(rRebuild.archetype, "REBUILD");
  assert.ok(rRebuild.totalScore > rPrestige.totalScore, `REBUILD(${rRebuild.totalScore}) > PRESTIGE(${rPrestige.totalScore})`);
  assert.ok(rMoneyball.totalScore > rPrestige.totalScore, `MONEYBALL(${rMoneyball.totalScore}) > PRESTIGE(${rPrestige.totalScore})`);
});

test("T2: 점수 분포 — KS 우승팀 S(84+) 도달, 10위 참사 F(<28) 도달, 명성 천장 완충 및 0..100 클램프", () => {
  const sb = loadSandbox();
  const Career = sb.KBO_GM.Career;

  // 1) KS 우승팀 (MONEYBALL/REBUILD에서도 최소 S 보장)
  const champCtx = makeLeagueContext({
    userTeamId: "SAM",
    postseasonHistory: [{ year: 2025, championTeamId: "SAM" }]
  });
  champCtx.getUserTeam().ownerExpectation = { archetype: "REBUILD", targetRank: 3 };
  champCtx.getUserTeam().roster1G = [makePlayer({ age: 30, ovr: 78 })]; // 유망주 0명이어도 우승은 S
  const champEval = Career.evaluateSeasonEnd(champCtx, { completedYear: 2025 });
  assert.equal(champEval.review.champion, true);
  assert.equal(champEval.review.grade, "S");
  assert.ok(champEval.review.totalScore >= 84, `Champion totalScore ${champEval.review.totalScore} >= 84`);
  assert.ok(champCtx.gmCareer.reputation > 50 && champCtx.gmCareer.reputation <= 100);

  // 명성 천장 완충 확인 (repBefore=90일 때 상승폭이 repBefore=50일 때보다 작아야 함)
  const highRepCtx = makeLeagueContext({
    userTeamId: "SAM",
    postseasonHistory: [{ year: 2025, championTeamId: "SAM" }],
    gmCareer: { reputation: 90 }
  });
  const highRepEval = Career.evaluateSeasonEnd(highRepCtx, { completedYear: 2025 });
  assert.ok(highRepEval.review.repDelta < champEval.review.repDelta, "High reputation should gain less delta");

  // 2) 10위 참사 (적자 + 저인기 + 유망주 0명): F(<28) 도달
  const disasterCtx = makeLeagueContext({ userTeamId: "KIW" });
  const badTeam = disasterCtx.getUserTeam();
  badTeam.ownerExpectation = { archetype: "PRESTIGE", targetRank: 2 };
  badTeam.budget = 2500000;
  badTeam.finance = { year: 2025, booksClosed: true, closingAvailable: -350000 };
  badTeam.fanRatio = 25;
  badTeam.realisticGMState.mediaSentiment = 20;
  badTeam.roster1G = [makePlayer({ age: 32, ovr: 68, rec: { g: 5, pa: 10, ip: 0 } })];
  const badReview = Career.computeAnnualReview(disasterCtx, 2025);
  assert.equal(badReview.grade, "F", `Disaster score ${badReview.totalScore} must be F`);
  assert.ok(badReview.totalScore < 28, `Disaster score ${badReview.totalScore} < 28`);
});

test("T3: 시즌 전환 후 데이터 소스 정합 (record/rec 초기화·age+1 후에도 standings/postseasonHistory/closingAvailable/career/getTrueOvr 정확 채점)", () => {
  const sb = loadSandbox();
  const Career = sb.KBO_GM.Career;
  const ctx = makeLeagueContext({
    userTeamId: "LG",
    postseasonHistory: [{ year: 2025, championTeamId: "LG" }]
  });
  const team = ctx.getUserTeam();
  // 시즌 전환 후 초기화된 상태 시뮬레이션
  team.record = { w: 0, l: 0, d: 0 };
  team.budget = 1000000; // 총예산이 바뀌었더라도 booksClosed된 closingAvailable 우선
  team.finance = { year: 2025, booksClosed: true, closingAvailable: 480000 };
  team.roster1G = [
    // age가 +1 되어 26세지만 2025년 career에는 age 25, g: 50 -> 인정되어야 함
    makePlayer({
      id: "y1",
      age: 26,
      ovr: 76,
      rec: { g: 0, pa: 0, ip: 0 },
      career: [{ year: 2025, age: 25, rec: { g: 50, pa: 180, ip: 0 } }]
    }),
    // career 엔트리는 있지만 g:0, pa:0, ip:0 -> youngActive로 카운트되면 안 됨
    makePlayer({
      id: "y2",
      age: 22,
      ovr: 65,
      rec: { g: 0, pa: 0, ip: 0 },
      career: [{ year: 2025, age: 21, rec: { g: 0, pa: 0, ip: 0 } }]
    })
  ];
  // p.ovr 프로퍼티 없음 -> getTrueOvr()로만 읽어야 함
  delete team.roster1G[0].ovr;
  delete team.roster1G[1].ovr;

  const review = Career.computeAnnualReview(ctx, 2025);
  assert.equal(review.wins, 82, "Should read wins from standings");
  assert.equal(review.rank, 2, "Should read rank from standings");
  assert.equal(review.champion, true, "Should read champion from postseasonHistory");
  // youngActive=1 (1/5 * 0.55 = 0.11), youngCore=1 (1/4 * 0.45 = 0.1125) => ratio ~ 0.2225 -> out of 10 => 2
  assert.equal(review.scores.development, 2, `Expected development score 2 (not inflated by g=0 career), got ${review.scores.development}`);
});

test("T4: team.pressState.promises (FULFILLED/FAILED + settledDate) 연동 및 공약 0건 90->100 비례 재분배", () => {
  const sb = loadSandbox();
  const Career = sb.KBO_GM.Career;

  const ctx0 = makeLeagueContext({ userTeamId: "LG" });
  ctx0.getUserTeam().pressState.promises = [];
  const r0 = Career.computeAnnualReview(ctx0, 2025);
  assert.equal(r0.pledgeCount, 0);
  assert.equal(r0.scores.pledge, null, "0 promises should set scores.pledge to null");

  const ctxKept = makeLeagueContext({ userTeamId: "LG" });
  ctxKept.getUserTeam().pressState.promises = [
    { id: "pr1", status: "FULFILLED", settledDate: "2025-09-15" },
    { id: "pr2", status: "FULFILLED", settledDate: "2025-10-01" },
    { id: "pr_old", status: "FAILED", settledDate: "2024-10-01" } // 타 연도 제외
  ];
  const rKept = Career.computeAnnualReview(ctxKept, 2025);
  assert.equal(rKept.pledgeCount, 2);
  assert.equal(rKept.scores.pledge, 10);

  const ctxFail = makeLeagueContext({ userTeamId: "LG" });
  ctxFail.getUserTeam().pressState.promises = [
    { id: "pr1", status: "FAILED", settledDate: "2025-09-15" },
    { id: "pr2", status: "FAILED", settledDate: "2025-10-01" }
  ];
  const rFail = Career.computeAnnualReview(ctxFail, 2025);
  assert.equal(rFail.pledgeCount, 2);
  assert.equal(rFail.scores.pledge, 0);
  assert.ok(rKept.totalScore - rFail.totalScore >= 8, "Fulfilled vs failed promises should shift total score");
});

test("T5: 경질 트리거 3종 (trust<=0, 2연속 F, 만기 trust<25) -> JOB_MARKET 진입 및 명성 -12", () => {
  const sb = loadSandbox();
  const Career = sb.KBO_GM.Career;

  // 트리거 1: ownerTrust <= 0 (임기 남아있어도 즉각 경질)
  const ctx1 = makeLeagueContext({ userTeamId: "KIW", gmContract: { yearsLeft: 2, totalYears: 3, status: "ACTIVE", history: [] } });
  const t1 = ctx1.getUserTeam();
  t1.ownerTrust = 5;
  t1.ownerExpectation = { archetype: "PRESTIGE", targetRank: 1 };
  t1.finance = { year: 2025, booksClosed: true, closingAvailable: -350000 };
  t1.fanRatio = 25;
  t1.realisticGMState.mediaSentiment = 20;
  t1.roster1G = [makePlayer({ age: 32, ovr: 65, rec: { g: 5, pa: 10, ip: 0 } })];
  const ev1 = Career.evaluateSeasonEnd(ctx1, { completedYear: 2025 });
  assert.equal(ev1.status, "JOB_MARKET");
  assert.equal(ctx1.gmCareer.pendingDecision.kind, "JOB_MARKET");
  assert.ok(ctx1.gmCareer.reputation < 50 - 12, "Reputation should drop by F penalty + firing -12");

  // 트리거 2: 2연속 F (trust가 0보다 커도 경질)
  const ctx2 = makeLeagueContext({
    userTeamId: "KIW",
    gmContract: { yearsLeft: 2, totalYears: 3, status: "ACTIVE", history: [] },
    gmCareer: { reputation: 55, consecutiveF: 1 }
  });
  const t2 = ctx2.getUserTeam();
  t2.ownerTrust = 75;
  t2.ownerExpectation = { archetype: "PRESTIGE", targetRank: 1 };
  t2.finance = { year: 2025, booksClosed: true, closingAvailable: -350000 };
  t2.fanRatio = 25;
  t2.realisticGMState.mediaSentiment = 20;
  t2.roster1G = [makePlayer({ age: 32, ovr: 65, rec: { g: 5, pa: 10, ip: 0 } })];
  const ev2 = Career.evaluateSeasonEnd(ctx2, { completedYear: 2025 });
  assert.equal(ev2.status, "JOB_MARKET");
  assert.equal(ctx2.gmCareer.consecutiveF, 2);

  // 트리거 3: 임기 만료 && trust < 25
  const ctx3 = makeLeagueContext({
    userTeamId: "LOT",
    gmContract: { yearsLeft: 1, totalYears: 3, status: "ACTIVE", history: [] },
    gmCareer: { reputation: 50, consecutiveF: 0 }
  });
  ctx3.getUserTeam().ownerTrust = 20;
  const ev3 = Career.evaluateSeasonEnd(ctx3, { completedYear: 2025 });
  assert.equal(ev3.status, "JOB_MARKET");
  assert.ok(ev3.pendingDecision.offers.length >= 1);
});

test("T6: 임기 만료 CONTRACT_EXPIRED, 명성별 오퍼 수(80/60/40/20/10), 고명성 명문 오퍼, 명성<15 0건 종결", () => {
  const sb = loadSandbox();
  const Career = sb.KBO_GM.Career;

  // 임기 만료 + trust >= 25 -> CONTRACT_EXPIRED + 현 구단 재계약 오퍼 포함
  const expCtx = makeLeagueContext({
    userTeamId: "LG",
    gmContract: { yearsLeft: 1, totalYears: 3, status: "ACTIVE", history: [] },
    gmCareer: { reputation: 80 }
  });
  const evExp = Career.evaluateSeasonEnd(expCtx, { completedYear: 2025 });
  assert.equal(evExp.status, "PENDING_DECISION");
  assert.equal(expCtx.gmCareer.status, "CONTRACT_EXPIRED");
  const offers = evExp.pendingDecision.offers;
  assert.equal(offers[0].isCurrentTeam, true);
  assert.equal(offers[0].offerType, "RENEWAL");
  assert.equal(offers.length, 4, "1 renewal + 3 rival offers for rep >= 75");
  // 명성 80이면 목표 미달 명문 구단(KIA 또는 SSG)이 오퍼에 포함되어야 함
  assert.ok(
    offers.slice(1).some((o) => o.archetype === "PRESTIGE"),
    "High reputation GM should receive at least one PRESTIGE rival offer"
  );
  // 스카우팅 칩 확인
  assert.ok(typeof offers[1].avgOvr1G === "number" && typeof offers[1].youngCoreCount === "number");

  // 명성별 타 구단 오퍼 수
  const countOffers = (rep, mode) => {
    const c = makeLeagueContext({ userTeamId: "LG", gmCareer: { reputation: rep } });
    return Career.generateJobOffers(c, { mode, year: 2025 }).length;
  };
  assert.equal(countOffers(80, "TRANSFER"), 3);
  assert.equal(countOffers(60, "TRANSFER"), 2);
  assert.equal(countOffers(40, "TRANSFER"), 2);
  assert.equal(countOffers(40, "REHIRE"), 1);
  assert.equal(countOffers(20, "REHIRE"), 1, "rep 15~29 must guarantee 1 offer");
  assert.equal(countOffers(10, "REHIRE"), 0, "rep < 15 must return 0 offers");

  // 명성 < 15 경질 시 오퍼 0건 -> RETIRED / FIRED
  const firedCtx = makeLeagueContext({
    userTeamId: "LOT",
    gmContract: { yearsLeft: 1, totalYears: 3, status: "ACTIVE", history: [] },
    gmCareer: { reputation: 12 }
  });
  firedCtx.getUserTeam().ownerTrust = 10;
  const evFired = Career.evaluateSeasonEnd(firedCtx, { completedYear: 2025 });
  assert.equal(evFired.status, "FIRED");
  assert.equal(firedCtx.gmCareer.status, "RETIRED");
  assert.equal(firedCtx.gmCareer.pendingDecision, null);
});

test("T7: acceptJobOffer — 재계약 신임도 재앵커링, 타 구단 이직 원자적 전환(스카우팅/부서장 캐시), 잘못된 offerId 가드", () => {
  const sb = loadSandbox();
  const Career = sb.KBO_GM.Career;

  // 1) 잘못된 offerId 가드
  const ctxA = makeLeagueContext({
    userTeamId: "LG",
    gmContract: { yearsLeft: 1, totalYears: 3, status: "ACTIVE", history: [] }
  });
  Career.evaluateSeasonEnd(ctxA, { completedYear: 2025 });
  const badRes = Career.acceptJobOffer(ctxA, "nonexistent_offer");
  assert.equal(badRes.ok, false);
  assert.equal(ctxA.userTeamId, "LG");
  assert.ok(ctxA.gmCareer.pendingDecision, "pendingDecision must remain intact on invalid offer");

  // 2) 현 구단 재계약 -> ownerTrust 재앵커링
  ctxA.getUserTeam().ownerTrust = 26;
  const renewOffer = ctxA.gmCareer.pendingDecision.offers.find((o) => o.isCurrentTeam);
  const renewRes = Career.acceptJobOffer(ctxA, renewOffer.offerId);
  assert.equal(renewRes.ok, true);
  assert.equal(renewRes.switchedTeam, false);
  assert.equal(ctxA.gmCareer.pendingDecision, null);
  assert.equal(ctxA.getUserTeam().ownerTrust, 41, "clamp(round(55 + (26-55)*0.5), 40, 80) === 41");

  // 3) 타 구단 이직 -> 원자적 전환 검증
  const ctxB = makeLeagueContext({
    userTeamId: "LG",
    gmContract: { yearsLeft: 1, totalYears: 3, status: "ACTIVE", history: [] },
    gmCareer: { reputation: 80, consecutiveF: 1 }
  });
  Career.evaluateSeasonEnd(ctxB, { completedYear: 2025 });
  const rivalOffer = ctxB.gmCareer.pendingDecision.offers.find((o) => !o.isCurrentTeam);
  const targetTeam = ctxB.getTeam(rivalOffer.teamId);
  const switchRes = Career.acceptJobOffer(ctxB, rivalOffer.offerId);
  assert.equal(switchRes.ok, true);
  assert.equal(switchRes.switchedTeam, true);
  assert.equal(ctxB.userTeamId, rivalOffer.teamId);
  assert.equal(ctxB.gmCareer.stints.length, 1);
  assert.equal(ctxB.gmCareer.stints[0].teamId, "LG");
  assert.equal(ctxB.gmCareer.currentStint.teamId, rivalOffer.teamId);
  assert.equal(ctxB.gmCareer.consecutiveF, 0);
  assert.equal(ctxB.scoutLevel, targetTeam.facilities.scoutHq);
  const expectedMaxScouts = Math.max(3, Math.min(7, targetTeam.facilities.scoutHq + 2));
  assert.equal(ctxB.scoutDispatch.maxScouts, expectedMaxScouts);
  const allocSum = Object.values(ctxB.scoutDispatch.allocation || {}).reduce((a, b) => a + (Number(b) || 0), 0);
  assert.ok(allocSum <= expectedMaxScouts, `Scout allocation(${allocSum}) must not exceed maxScouts(${expectedMaxScouts})`);
  assert.equal(ctxB._getScoutingRefreshCount(), 1, "refreshAllScoutingReports must be called");
  assert.equal(ctxB.deptReports.length, 0);
  assert.equal(Object.keys(ctxB.deptDelegation).length, 0);
  assert.equal(Object.keys(ctxB.deptEscalationRejects).length, 0);
  assert.equal(ctxB.todaysBriefing, null);
  assert.equal(ctxB.pendingEvents.filter((e) => e.teamId === "LG").length, 0);
});

test("T8: 구버전 세이브 무손실 초기화, 결정론(Math.random 미호출), autoResolve & retireGM", () => {
  const sb = loadSandbox();
  const Career = sb.KBO_GM.Career;

  const origRandom = sb.Math.random;
  let randomCalls = 0;
  sb.Math.random = () => {
    randomCalls += 1;
    return 0.5;
  };
  try {
    const legacyCtx = makeLeagueContext({
      userTeamId: "LG",
      gmContract: { yearsLeft: 1, totalYears: 3, status: "ACTIVE", history: [] }
    });
    delete legacyCtx.gmCareer;

    const career = Career.ensureCareerState(legacyCtx);
    assert.equal(career.reputation, 50);
    assert.equal(career.currentStint.teamId, "LG");

    // autoResolve: 현 구단 재계약 자동 수락
    const autoEv = Career.evaluateSeasonEnd(legacyCtx, { completedYear: 2025, autoResolve: true });
    assert.equal(autoEv.status, "RENEWED");
    assert.equal(legacyCtx.gmCareer.pendingDecision, null);
    assert.equal(legacyCtx.userTeamId, "LG");

    // retireGM
    const ret = Career.retireGM(legacyCtx);
    assert.equal(ret.ok, true);
    assert.equal(legacyCtx.gmCareer.status, "RETIRED");
    assert.equal(legacyCtx.gmContract.status, "FIRED");
    assert.equal(legacyCtx.gmCareer.stints.length, 1);
    assert.equal(randomCalls, 0, "KBO_GM.Career must be 100% deterministic (0 Math.random calls)");
  } finally {
    sb.Math.random = origRandom;
  }
});

test("T9: gm-legacy.js decideRetirementHonor는 이직 후 구 구단 pendingHonors 조작을 차단한다", () => {
  const sb = loadSandbox(["src/gm-schema.js", "src/gm-legacy.js"]);
  const Legacy = sb.KBO_GM.Legacy;
  const oldTeam = {
    id: "LG",
    name: "LG 트윈스",
    budget: 3000000,
    retiredNumbers: []
  };
  const newTeam = {
    id: "KIA",
    name: "KIA 타이거즈",
    budget: 3500000,
    retiredNumbers: []
  };
  const ctx = {
    currentYear: 2027,
    userTeamId: "KIA", // LG에서 KIA로 이직 완료 상태
    kboTeams: [oldTeam, newTeam],
    retiredArchive: [],
    pendingHonors: [
      { playerId: "p_old_leg", name: "구구단 레전드", teamId: "LG", number: 9, retiredYear: 2026 }
    ],
    getTeam(id) {
      return this.kboTeams.find((t) => t.id === id) || null;
    }
  };
  const res = Legacy.decideRetirementHonor(ctx, "p_old_leg", "RETIRE_NUMBER");
  assert.equal(res.ok, false, "Should block deciding old team's pending honor");
  assert.equal(oldTeam.budget, 3000000, "Old team budget must remain untouched");
  assert.equal(oldTeam.retiredNumbers.length, 0, "Old team retiredNumbers must remain untouched");
});

test("T10: gm-setup evaluateGMContractRenewal 위임 + gm-spring-camp 유저 신임도 완만 회귀 + gm-weekly-sim 성향별 주간 신임도 완화", () => {
  const sb = loadSandbox([
    "src/gm-schema.js",
    "src/gm-frontoffice.js",
    "src/gm-setup.js",
    "src/gm-spring-camp.js"
  ]);
  const Setup = sb.KBO_GM.Setup;
  const SpringCamp = sb.KBO_GM.SpringCamp;

  const ctx = makeLeagueContext({
    userTeamId: "HAN",
    gmContract: { yearsLeft: 1, totalYears: 3, yearsTotal: 3, cumulativeEarnings: 40000, status: "ACTIVE", history: [] }
  });
  const han = ctx.getUserTeam();
  han.ownerTrust = 50;
  const ev = Setup.evaluateGMContractRenewal(ctx, { completedYear: 2025 });
  assert.ok(ev && ev.review, "evaluateGMContractRenewal should delegate to KBO_GM.Career and attach review");
  assert.equal(ev.review.archetype, "REBUILD");
  assert.equal(ev.status, "PENDING_DECISION");

  // setupOwnerExpectations: 유저 구단 ownerTrust는 62*0.6 + trust*0.4 대신 0.85/0.15 완만 회귀
  han.ownerTrust = 20;
  const aiTeam = ctx.getTeam("LG");
  aiTeam.ownerTrust = 20;
  SpringCamp.setupOwnerExpectations(ctx);
  // 유저 구단: round(20 * 0.85 + 55 * 0.15) = round(17 + 8.25) = 25 (경질 위기 보존)
  assert.equal(han.ownerTrust, 25, `User team should apply gentle 0.85/0.15 regression, got ${han.ownerTrust}`);
  // AI 구단: round(62 * 0.6 + 20 * 0.4) = round(45.2) = 45 (기존 유지)
  assert.equal(aiTeam.ownerTrust, 45, `AI team should keep 0.6/0.4 regression, got ${aiTeam.ownerTrust}`);
});

const failed = results.filter((r) => !r.ok);
console.log(`\nSummary: ${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
