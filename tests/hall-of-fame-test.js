import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");

const plain = (v) => JSON.parse(JSON.stringify(v));

function loadSandbox(files = ["src/gm-schema.js", "src/gm-legacy.js"]) {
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

function makeBatter(overrides = {}) {
  const seasons = overrides.seasons ?? 10;
  const teamId = overrides.teamId ?? "T1";
  const warPerSeason = overrides.warPerSeason ?? 3.0;
  const career = overrides.career || Array.from({ length: seasons }, (_, i) => ({
    year: 2020 + i,
    age: 22 + i,
    teamId,
    status: "1G",
    war: warPerSeason,
    woba: 0.36,
    rec: { g: 130, pa: 520, ab: 460, h: 140, d: 28, t: 2, hr: 22, rbi: 80, r: 75, bb: 52, k: 85, sb: 10, cs: 3, err: 5 }
  }));
  return {
    id: overrides.id || "p_bat_1",
    name: overrides.name || "홍길동",
    pos: overrides.pos || "3B",
    type: "batter",
    nationality: "KOR",
    age: overrides.age ?? 36,
    number: overrides.number !== undefined ? overrides.number : 10,
    teamId,
    ovr: 82,
    career,
    rec: overrides.rec || { g: 0, pa: 0, ab: 0, h: 0, d: 0, t: 0, hr: 0, rbi: 0, r: 0, bb: 0, k: 0, sb: 0, cs: 0, err: 0 }
  };
}

function makePitcher(overrides = {}) {
  const seasons = overrides.seasons ?? 10;
  const teamId = overrides.teamId ?? "T2";
  const warPerSeason = overrides.warPerSeason ?? 3.2;
  const career = overrides.career || Array.from({ length: seasons }, (_, i) => ({
    year: 2020 + i,
    age: 22 + i,
    teamId,
    status: "1G",
    war: warPerSeason,
    woba: 0,
    rec: { g: 30, gs: 30, ip: 180, w: 14, l: 7, sv: 0, hld: 0, h: 155, hr: 14, bb: 45, k: 165, er: 60 }
  }));
  return {
    id: overrides.id || "p_pit_1",
    name: overrides.name || "이투수",
    pos: overrides.pos || "SP",
    type: "pitcher",
    nationality: "KOR",
    age: overrides.age ?? 37,
    number: overrides.number !== undefined ? overrides.number : 21,
    teamId,
    ovr: 84,
    career,
    rec: overrides.rec || { g: 0, gs: 0, ip: 0, w: 0, l: 0, sv: 0, hld: 0, h: 0, hr: 0, bb: 0, k: 0, er: 0 }
  };
}

function makeContext(sandbox, overrides = {}) {
  const t1 = {
    id: "T1",
    name: "LG 트윈스",
    budget: overrides.t1Budget ?? 200000,
    fanRatio: overrides.t1Fan ?? 60,
    retiredNumbers: overrides.t1RetiredNumbers ? [...overrides.t1RetiredNumbers] : [],
    roster1G: [],
    roster2G: [],
    rosterDev: [],
    getAllPlayers() { return [...this.roster1G, ...this.roster2G, ...this.rosterDev]; }
  };
  const t2 = {
    id: "T2",
    name: "KIA 타이거즈",
    budget: 200000,
    fanRatio: 60,
    retiredNumbers: overrides.t2RetiredNumbers ? [...overrides.t2RetiredNumbers] : [],
    roster1G: [],
    roster2G: [],
    rosterDev: [],
    getAllPlayers() { return [...this.roster1G, ...this.roster2G, ...this.rosterDev]; }
  };
  const teams = [t1, t2];
  return {
    currentYear: overrides.currentYear ?? 2032,
    userTeamId: "T1",
    kboTeams: teams,
    awardsHistory: overrides.awardsHistory || [],
    getTeam(id) { return teams.find((t) => t.id === id) || null; }
  };
}

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  PASS: ${name}`);
  } catch (err) {
    console.error(`  FAIL: ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

console.log("[hall-of-fame-test]");

// T1: User team retiree qualification -> pendingHonors (no auto-retire) vs non-qualifying retiree
test("T1: 유저 구단 은퇴 후보는 자동 영구결번 대신 pendingHonors 등록, 미달 선수는 일반 은퇴", () => {
  const sb = loadSandbox();
  const Legacy = sb.KBO_GM.Legacy;
  const ctx = makeContext(sb, {
    awardsHistory: [{ year: 2028, mvp: { playerId: "p_award" }, titles: {}, goldGlove: {}, defenseAward: {} }]
  });
  const star = makeBatter({ id: "p_star", name: "김프랜", number: 10, seasons: 10, warPerSeason: 3.0 }); // WAR 30
  const loyal = makeBatter({ id: "p_loyal", name: "박충성", number: 7, seasons: 7, warPerSeason: 1.0 }); // 7시즌, WAR 7
  const awardee = makeBatter({ id: "p_award", name: "최수상", number: 9, seasons: 4, warPerSeason: 2.0 }); // MVP, WAR 8
  const plainPlayer = makeBatter({ id: "p_plain", name: "이일반", number: 44, seasons: 3, warPerSeason: 1.0 }); // 미달

  Legacy.archiveDepartures(ctx, [
    { player: star, teamId: "T1", reason: "RETIRE" },
    { player: loyal, teamId: "T1", reason: "RETIRE" },
    { player: awardee, teamId: "T1", reason: "RETIRE" },
    { player: plainPlayer, teamId: "T1", reason: "RETIRE" }
  ]);

  const t1 = ctx.getTeam("T1");
  assert.equal(t1.retiredNumbers.length, 0, "유저 구단은 자동 영구결번 되지 않아야 한다");
  assert.equal(ctx.pendingHonors.length, 3, "조건 충족 3명만 대기열 등록");
  assert.deepEqual(plain(ctx.pendingHonors.map((h) => h.playerId)), ["p_star", "p_loyal", "p_award"]);
  const plainArc = ctx.retiredArchive.find((e) => e.id === "p_plain");
  assert.equal(plainArc.honorDecision, null);
  const starArc = ctx.retiredArchive.find((e) => e.id === "p_star");
  assert.equal(starArc.honorDecision, "PENDING");
  assert.equal(starArc.oneClubMan, true);
  assert.equal(starArc.teamSeasons, 10);
});

// T2: AI team legend auto-retire & auto-HoF (>= 65)
test("T2: AI 구단 레전드는 자동 영구결번(AUTO_AI) 및 HoF 65+ 자동 헌액", () => {
  const sb = loadSandbox();
  const Legacy = sb.KBO_GM.Legacy;
  const ctx = makeContext(sb);
  const aiLegend = makePitcher({ id: "p_ai_leg", name: "강에이스", teamId: "T2", number: 21, seasons: 12, warPerSeason: 3.0 }); // WAR 36 + oneClub(10) + 10s(5) + retired(8) = 88

  Legacy.archiveDepartures(ctx, [{ player: aiLegend, teamId: "T2", reason: "RETIRE" }]);

  const t2 = ctx.getTeam("T2");
  assert.equal(t2.retiredNumbers.length, 1);
  assert.equal(t2.retiredNumbers[0].number, 21);
  assert.equal(t2.retiredNumbers[0].ceremonyType, "AUTO_AI");
  assert.equal(ctx.pendingHonors.length, 0);
  assert.equal(ctx.hallOfFame.length, 1);
  assert.equal(ctx.hallOfFame[0].playerId, "p_ai_leg");
  assert.ok(ctx.hallOfFame[0].hofScore >= 65);
  assert.equal(ctx.retiredArchive[0].hofInducted, true);
});

// T3: decideRetirementHonor 3종 + boost merge max preservation (Review Focus #1)
test("T3: 단장 예우 결정 3종(영구결번+은퇴식 / 은퇴식만 / 보류) 및 중복 부스트 최댓값 유지", () => {
  const sb = loadSandbox();
  const Legacy = sb.KBO_GM.Legacy;
  const ctx = makeContext(sb, { t1Budget: 100000, t1Fan: 60 });
  const p1 = makeBatter({ id: "p1", name: "원클럽스타", number: 10, seasons: 12, warPerSeason: 3.0 }); // oneClubMan=true
  const p2 = makeBatter({ id: "p2", name: "은퇴식선수", number: 20, seasons: 7, warPerSeason: 1.5 });
  const p3 = makeBatter({ id: "p3", name: "보류레전드", number: 30, seasons: 10, warPerSeason: 2.8 }); // WAR 28 >= 25
  const p4 = makeBatter({ id: "p4", name: "보류일반", number: 40, seasons: 7, warPerSeason: 1.0 }); // WAR 7 < 25

  Legacy.archiveDepartures(ctx, [
    { player: p1, teamId: "T1", reason: "RETIRE" },
    { player: p2, teamId: "T1", reason: "RETIRE" },
    { player: p3, teamId: "T1", reason: "RETIRE" },
    { player: p4, teamId: "T1", reason: "RETIRE" }
  ]);

  const t1 = ctx.getTeam("T1");
  // 1) RETIRE_NUMBER (oneClubMan -> fan +4.5)
  const r1 = Legacy.decideRetirementHonor(ctx, "p1", "RETIRE_NUMBER");
  assert.equal(r1.ok, true);
  assert.equal(t1.budget, 70000);
  assert.equal(t1.fanRatio, 64.5);
  assert.equal(t1.retiredNumbers.length, 1);
  assert.equal(t1.retiredNumbers[0].number, 10);
  assert.equal(t1.honorBoost.weeksLeft, 6);
  assert.equal(t1.honorBoost.attBonus, 0.06);
  assert.equal(t1.honorBoost.uniformBoost, 0.20);

  // 2) CEREMONY_ONLY while stronger 6w boost is active -> keeps max boost values!
  const r2 = Legacy.decideRetirementHonor(ctx, "p2", "CEREMONY_ONLY");
  assert.equal(r2.ok, true);
  assert.equal(t1.budget, 60000);
  assert.equal(t1.fanRatio, 66.0);
  assert.equal(t1.retiredNumbers.length, 1);
  assert.equal(t1.honorBoost.weeksLeft, 6, "기존 상위 부스트 주차가 줄어들지 않아야 한다");
  assert.equal(t1.honorBoost.attBonus, 0.06, "기존 상위 관중 부스트가 약화되지 않아야 한다");
  assert.equal(t1.honorBoost.uniformBoost, 0.20, "기존 상위 유니폼 부스트가 약화되지 않아야 한다");

  // 3) DEFER legend (WAR >= 25 -> fan -2.0)
  const r3 = Legacy.decideRetirementHonor(ctx, "p3", "DEFER");
  assert.equal(r3.ok, true);
  assert.equal(t1.budget, 60000);
  assert.equal(t1.fanRatio, 64.0);

  // 4) DEFER non-legend (WAR < 25 -> fan 0)
  const r4 = Legacy.decideRetirementHonor(ctx, "p4", "DEFER");
  assert.equal(r4.ok, true);
  assert.equal(t1.fanRatio, 64.0);
  assert.equal(ctx.pendingHonors.length, 0);
});

// T4: Guards — jersey 0 valid, null/-1/100/duplicate rejected, low budget rejected (Review Focus #2)
test("T4: 가드 검증 — 배번 0번 허용, null/범위밖/중복배번/예산부족 차단 및 상태 불변", () => {
  const sb = loadSandbox();
  const Legacy = sb.KBO_GM.Legacy;
  const ctx = makeContext(sb, {
    t1Budget: 50000,
    t1RetiredNumbers: [{ number: 10, playerId: "old_1", name: "선배", year: 2025 }]
  });
  const zeroNum = makeBatter({ id: "p_zero", name: "영번스타", number: 0, seasons: 8, warPerSeason: 2.0 });
  const dupNum = makeBatter({ id: "p_dup", name: "중복번호", number: 10, seasons: 8, warPerSeason: 2.0 });
  const noNum = makeBatter({ id: "p_null", name: "무배번", number: null, seasons: 8, warPerSeason: 2.0 });
  const badNum = makeBatter({ id: "p_bad", name: "범위밖", number: 100, seasons: 8, warPerSeason: 2.0 });

  Legacy.archiveDepartures(ctx, [
    { player: zeroNum, teamId: "T1", reason: "RETIRE" },
    { player: dupNum, teamId: "T1", reason: "RETIRE" },
    { player: noNum, teamId: "T1", reason: "RETIRE" },
    { player: badNum, teamId: "T1", reason: "RETIRE" }
  ]);

  const t1 = ctx.getTeam("T1");
  // Duplicate blocked
  const rDup = Legacy.decideRetirementHonor(ctx, "p_dup", "RETIRE_NUMBER");
  assert.equal(rDup.ok, false);
  assert.equal(t1.budget, 50000);
  // Null / out-of-range blocked
  assert.equal(Legacy.decideRetirementHonor(ctx, "p_null", "RETIRE_NUMBER").ok, false);
  assert.equal(Legacy.decideRetirementHonor(ctx, "p_bad", "RETIRE_NUMBER").ok, false);
  // Jersey 0 allowed!
  const rZero = Legacy.decideRetirementHonor(ctx, "p_zero", "RETIRE_NUMBER");
  assert.equal(rZero.ok, true);
  assert.equal(t1.budget, 20000);
  assert.ok(t1.retiredNumbers.some((r) => r.number === 0 && r.playerId === "p_zero"));
  // Budget now 20000 < 30000 -> cannot retire another
  const pRich = makeBatter({ id: "p_rich", name: "예산부족", number: 55, seasons: 8, warPerSeason: 2.0 });
  Legacy.archiveDepartures(ctx, [{ player: pRich, teamId: "T1", reason: "RETIRE" }]);
  const rLow = Legacy.decideRetirementHonor(ctx, "p_rich", "RETIRE_NUMBER");
  assert.equal(rLow.ok, false);
  assert.equal(t1.budget, 20000);
  // Already decided or unknown
  assert.equal(Legacy.decideRetirementHonor(ctx, "p_zero", "DEFER").ok, false);
  assert.equal(Legacy.decideRetirementHonor(ctx, "no_such", "DEFER").ok, false);
});

// T5: Retroactive retired number updates hofScore & unlocks HoF eligibility (Review Focus #5)
test("T5: 보류 후 사후 영구결번 지정 시 HoF 점수 +8 재계산 및 헌액 가능 후보 전환", () => {
  const sb = loadSandbox();
  const Legacy = sb.KBO_GM.Legacy;
  const ctx = makeContext(sb, { t1Budget: 100000, t1Fan: 55 });
  // WAR = 25 -> warPts = 45, oneClubMan (8 seasons, single team) -> +10 => 55 (< 60)
  const borderline = makeBatter({ id: "p_border", name: "경계선스타", number: 33, seasons: 8, warPerSeason: 3.125 }); // 25.0 WAR

  Legacy.archiveDepartures(ctx, [{ player: borderline, teamId: "T1", reason: "RETIRE" }]);
  assert.equal(Legacy.decideRetirementHonor(ctx, "p_border", "DEFER").ok, true);

  let arc = ctx.retiredArchive.find((e) => e.id === "p_border");
  assert.equal(arc.hofScore, 55);
  assert.equal(Legacy.getHofCandidates(ctx, "T1").inductable.length, 0);

  // Retroactive retire -> +8 pts => 63 (>= 60!)
  const rRetro = Legacy.retireNumberRetroactively(ctx, "p_border");
  assert.equal(rRetro.ok, true);
  assert.equal(ctx.getTeam("T1").budget, 70000);
  assert.equal(ctx.getTeam("T1").fanRatio, 55); // 55 - 2(DEFER WAR>=25) + 2(POSTHUMOUS) = 55
  assert.equal(arc.retiredNumber, 33);
  assert.equal(arc.hofScore, 63);
  assert.equal(ctx.getTeam("T1").retiredNumbers[0].ceremonyType, "POSTHUMOUS");

  const cands = Legacy.getHofCandidates(ctx, "T1");
  assert.equal(cands.inductable.length, 1);
  assert.equal(cands.inductable[0].id, "p_border");
});

// T6: computeHofScore exact formula & manual inductToHallOfFame
test("T6: computeHofScore 공식 정확성 및 유저 수동 명예의 전당 헌액/가드", () => {
  const sb = loadSandbox();
  const Legacy = sb.KBO_GM.Legacy;
  const res = Legacy.computeHofScore({
    war: 30, // 54
    awards: [
      { year: 2025, label: "MVP" },          // 12
      { year: 2025, label: "골든글러브 3B" }, // 5
      { year: 2025, label: "홈런왕" },        // 4
      { year: 2022, label: "신인왕" },        // 4
      { year: 2026, label: "KBO 수비상 3B" }  // 3
    ],
    oneClubMan: true,   // 10
    teamSeasons: 12,    // 5
    retiredNumber: 10   // 8
  });
  assert.deepEqual(plain(res.breakdown), { warPts: 54, awardPts: 28, loyaltyPts: 15, retiredPts: 8 });
  assert.equal(res.score, 105);

  const ctx = makeContext(sb, { t1Budget: 50000, t1Fan: 60 });
  const hofStar = makeBatter({ id: "p_hof", name: "전당레전드", number: 15, seasons: 11, warPerSeason: 3.0 }); // WAR 33 -> 59 + 15 = 74
  Legacy.archiveDepartures(ctx, [{ player: hofStar, teamId: "T1", reason: "RETIRE" }]);
  Legacy.decideRetirementHonor(ctx, "p_hof", "CEREMONY_ONLY"); // budget 40000, fan 61.5

  const rInduct = Legacy.inductToHallOfFame(ctx, "p_hof");
  assert.equal(rInduct.ok, true);
  assert.equal(ctx.getTeam("T1").budget, 20000);
  assert.equal(ctx.getTeam("T1").fanRatio, 64.0);
  assert.equal(ctx.hallOfFame.length, 1);
  assert.equal(ctx.hallOfFame[0].inductedYear, 2032);
  assert.ok(ctx.hallOfFame[0].tribute.length > 0);
  // Duplicate induction blocked
  assert.equal(Legacy.inductToHallOfFame(ctx, "p_hof").ok, false);
});

// T7: cleanupExpiredPendingHonors (2 seasons)
test("T7: 2시즌 경과 미결정 대기열 자동 정리(팬심 페널티 없음)", () => {
  const sb = loadSandbox();
  const Legacy = sb.KBO_GM.Legacy;
  const ctx = makeContext(sb, { currentYear: 2030, t1Fan: 60 });
  const pOld = makeBatter({ id: "p_old", name: "묵은후보", number: 8, seasons: 10, warPerSeason: 3.0 });
  Legacy.archiveDepartures(ctx, [{ player: pOld, teamId: "T1", reason: "RETIRE" }]);
  assert.equal(ctx.pendingHonors.length, 1);

  ctx.currentYear = 2031;
  assert.equal(Legacy.cleanupExpiredPendingHonors(ctx), 0);
  assert.equal(ctx.pendingHonors.length, 1);

  ctx.currentYear = 2032;
  assert.equal(Legacy.cleanupExpiredPendingHonors(ctx), 1);
  assert.equal(ctx.pendingHonors.length, 0);
  assert.equal(ctx.retiredArchive[0].honorDecision, "DEFER");
  assert.equal(ctx.getTeam("T1").fanRatio, 60, "만료 정리는 팬심 페널티가 없어야 한다");
});

// T8: getClubPrestigeBonus caps + legacy 4-field retiredNumbers + gm-schema jersey skip (Review Focus #3)
test("T8: 프레스티지 보너스 상한 캡, 구버전 4필드 호환 및 gm-schema 등번호 배정 스킵", () => {
  const sb = loadSandbox();
  const Legacy = sb.KBO_GM.Legacy;
  const { Team } = sb.KBO_GM;
  const legacyRetired = Array.from({ length: 10 }, (_, i) => ({ number: i + 1, playerId: `old_${i}`, name: `레전드${i}`, year: 2020 + i }));
  const team = new Team({ id: "T1", name: "LG 트윈스", retiredNumbers: legacyRetired });
  const ctx = {
    currentYear: 2032,
    userTeamId: "T1",
    kboTeams: [team],
    hallOfFame: Array.from({ length: 8 }, (_, i) => ({ playerId: `old_${i}`, teamId: "T1", name: `레전드${i}` }))
  };

  const bonus = Legacy.getClubPrestigeBonus(ctx, team);
  assert.equal(bonus.retiredCount, 10);
  assert.equal(bonus.hofCount, 8);
  assert.equal(bonus.uniformBonus, 0.25, "유니폼 보너스 상한 +25%");
  assert.equal(bonus.attBonus, 0.05, "관중률 보너스 상한 +5%p");
  assert.equal(bonus.fanFloorBonus, 10, "팬심 하한 보너스 상한 +10");

  // gm-schema jersey skip verification
  const rookie = { id: "rookie_1", name: "신인", number: null };
  team.roster1G = [rookie];
  const assigned = team.assignNumber(rookie);
  assert.ok(Number.isInteger(assigned) && !legacyRetired.some((r) => r.number === assigned), "영구결번 1~10번은 신규 배정에서 건너뛰어야 한다");
});

// T9: Economy integration — prestige boosts uniformUnits & attendance
test("T9: 영구결번·전당 프레스티지 구단이 주간 유니폼 판매량·관중 수에서 명백한 보너스를 받는다", () => {
  const sb = loadSandbox(["src/gm-schema.js", "src/gm-legacy.js", "src/gm-economy.js"]);
  const Econ = sb.KBO_GM.Economy;
  const makeEconTeam = (id, retiredNumbers) => ({
    id,
    name: id,
    budget: 200000,
    fanRatio: 60,
    ticketPolicy: "normal",
    record: { w: 20, l: 20 },
    roster1G: [{ id: `${id}_p1`, name: "스타", pos: "3B", age: 27, salary: 20000, ovr: 82, getTrueOvr: () => 82, rec: { g: 20 } }],
    roster2G: [],
    rosterDev: [],
    retiredNumbers
  });
  const baseTeam = makeEconTeam("KIA", []);
  const prestigeTeam = makeEconTeam("KIA", [
    { number: 10, playerId: "l1", name: "레전드1", year: 2028 },
    { number: 21, playerId: "l2", name: "레전드2", year: 2029 },
    { number: 33, playerId: "l3", name: "레전드3", year: 2030 }
  ]);
  const baseCtx = {
    currentYear: 2032, currentWeek: 5, currentDate: "2032-05-10", userTeamId: "KIA",
    difficulty: "NORMAL", standings: [{ teamId: "KIA", rank: 5 }], kboTeams: [baseTeam], hallOfFame: []
  };
  const presCtx = {
    currentYear: 2032, currentWeek: 5, currentDate: "2032-05-10", userTeamId: "KIA",
    difficulty: "NORMAL", standings: [{ teamId: "KIA", rank: 5 }], kboTeams: [prestigeTeam],
    hallOfFame: [
      { playerId: "l1", teamId: "KIA", name: "레전드1" },
      { playerId: "l2", teamId: "KIA", name: "레전드2" }
    ]
  };
  const rBase = Econ.settleWeeklyFinance(baseCtx, baseTeam, { w: 3, l: 3 });
  const rPres = Econ.settleWeeklyFinance(presCtx, prestigeTeam, { w: 3, l: 3 });
  assert.ok(rPres.uniformUnits > rBase.uniformUnits, `유니폼 판매량 증가 기대: ${rPres.uniformUnits} > ${rBase.uniformUnits}`);
  assert.ok(rPres.attendance > rBase.attendance, `관중 수 증가 기대: ${rPres.attendance} > ${rBase.attendance}`);
});

// T10: honorBoost boosts weekly attendance/uniform and decrements weeksLeft to null
test("T10: 은퇴식 단기 부스트(honorBoost)가 주간 정산에 반영되고 매주 차감 후 자동 해제된다", () => {
  const sb = loadSandbox(["src/gm-schema.js", "src/gm-legacy.js", "src/gm-economy.js"]);
  const Econ = sb.KBO_GM.Economy;
  const makeT = (id, boost) => ({
    id,
    name: id,
    budget: 200000,
    fanRatio: 60,
    ticketPolicy: "normal",
    record: { w: 20, l: 20 },
    roster1G: [{ id: `${id}_p1`, name: "스타", pos: "3B", age: 27, salary: 20000, ovr: 82, getTrueOvr: () => 82, rec: { g: 20 } }],
    roster2G: [],
    rosterDev: [],
    retiredNumbers: [],
    honorBoost: boost
  });
  const tPlain = makeT("SSG", null);
  const tBoost = makeT("SSG", { weeksLeft: 2, attBonus: 0.06, uniformBoost: 0.20, label: "은퇴식" });
  const ctx = {
    currentYear: 2032,
    currentWeek: 5,
    currentDate: "2032-05-10",
    userTeamId: "SSG",
    difficulty: "NORMAL",
    standings: [{ teamId: "SSG", rank: 5 }],
    kboTeams: [tBoost],
    hallOfFame: []
  };
  const rPlain = Econ.settleWeeklyFinance(ctx, tPlain, { w: 3, l: 3 });
  const rW1 = Econ.settleWeeklyFinance(ctx, tBoost, { w: 3, l: 3 });
  assert.ok(rW1.uniformUnits > rPlain.uniformUnits, "은퇴식 부스트로 유니폼 판매 증가");
  assert.ok(rW1.attendance > rPlain.attendance, "은퇴식 부스트로 관중 수 증가");
  assert.equal(tBoost.honorBoost.weeksLeft, 1, "1주 차감되어 1주 남음");

  Econ.settleWeeklyFinance(ctx, tBoost, { w: 3, l: 3 });
  assert.equal(tBoost.honorBoost, null, "남은 주차 0이 되면 null로 자동 해제");
});

// T11: fanFloorBonus protects prestige team without altering 0-prestige low-fan team (Review Focus #4)
test("T11: 프레스티지 구단은 충성 팬 하한(25+bonus) 보호, 0-프레스티지 구단은 저팬심 미개입", () => {
  const sb = loadSandbox(["src/gm-schema.js", "src/gm-legacy.js", "src/gm-economy.js"]);
  const Econ = sb.KBO_GM.Economy;
  const tZero = {
    id: "LG", name: "LG", budget: 200000, fanRatio: 18, ticketPolicy: "normal",
    record: { w: 10, l: 30 }, roster1G: [], roster2G: [], rosterDev: [], retiredNumbers: []
  };
  const tPres = {
    id: "KIA", name: "KIA", budget: 200000, fanRatio: 18, ticketPolicy: "normal",
    record: { w: 10, l: 30 }, roster1G: [], roster2G: [], rosterDev: [],
    retiredNumbers: [{ number: 10, playerId: "l1", name: "레전드", year: 2029 }, { number: 21, playerId: "l2", name: "레전드2", year: 2030 }]
  };
  const ctx = {
    currentYear: 2032, currentWeek: 5, currentDate: "2032-05-10", userTeamId: "LG",
    difficulty: "NORMAL", standings: [], kboTeams: [tZero, tPres],
    hallOfFame: [{ playerId: "l1", teamId: "KIA", name: "레전드" }] // fanFloorBonus = round(2*1 + 1*1.5) = 4 -> floor 29
  };
  Econ.settleWeeklyFinance(ctx, tZero, { w: 1, l: 5 });
  Econ.settleWeeklyFinance(ctx, tPres, { w: 1, l: 5 });
  assert.equal(tZero.fanRatio, 18, "프레스티지 0 구단은 기존 저팬심에 개입하지 않아야 한다");
  assert.equal(tPres.fanRatio, 29, "프레스티지 구단은 25 + fanFloorBonus(4) = 29 하한 보호");
});

// T12: Inducting HoF before deciding RETIRE_NUMBER in pendingHonors syncs HoF entry
test("T12: 대기열 영구결번 결정 전에 명예의 전당 먼저 헌액해도, 이후 영구결번 시 HoF 점수·배지 동기화", () => {
  const sb = loadSandbox();
  const Legacy = sb.KBO_GM.Legacy;
  const ctx = makeContext(sb, { t1Budget: 100000, t1Fan: 60 });
  const legend = makeBatter({ id: "p_order", name: "선헌액후결번", number: 11, seasons: 12, warPerSeason: 3.0 }); // WAR 36 -> 65 + 15 = 80
  Legacy.archiveDepartures(ctx, [{ player: legend, teamId: "T1", reason: "RETIRE" }]);

  // 1) Induct to HoF first while still in pendingHonors
  const rInduct = Legacy.inductToHallOfFame(ctx, "p_order");
  assert.equal(rInduct.ok, true);
  assert.equal(ctx.hallOfFame[0].retiredNumber, false);
  const scoreBefore = ctx.hallOfFame[0].hofScore;

  // 2) Decide RETIRE_NUMBER from pendingHonors
  const rRetire = Legacy.decideRetirementHonor(ctx, "p_order", "RETIRE_NUMBER");
  assert.equal(rRetire.ok, true);
  assert.equal(ctx.hallOfFame[0].retiredNumber, true, "기존 HoF 엔트리의 retiredNumber가 true로 동기화되어야 한다");
  assert.equal(ctx.hallOfFame[0].hofScore, scoreBefore + 8, "기존 HoF 엔트리의 hofScore가 +8 동기화되어야 한다");
  assert.equal(ctx.hallOfFame[0].hofBreakdown.retiredPts, 8);
});

console.log(`Passed ${passed} tests.`);
