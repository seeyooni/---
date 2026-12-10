import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");

function loadSandbox(files = ["src/gm-frontoffice.js", "src/gm-extensions.js", "src/gm-national-team.js"]) {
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
  const ovr = overrides.ovr ?? 76;
  return {
    id: overrides.id || "p_1",
    name: overrides.name || "선수",
    age: overrides.age ?? 24,
    type: overrides.type || "batter",
    pos: overrides.pos || (overrides.type === "pitcher" ? "SP" : "SS"),
    nationality: overrides.nationality || "KOR",
    status: overrides.status || "1GUN",
    militaryStatus: overrides.militaryStatus || "UNFULFILLED",
    fatigue: overrides.fatigue ?? 20,
    morale: overrides.morale ?? 75,
    moraleReason: overrides.moraleReason || "",
    injury: overrides.injury || null,
    nationalTeamDuty: overrides.nationalTeamDuty || null,
    ntPoints: overrides.ntPoints ?? 0,
    serviceDaysThisYear: overrides.serviceDaysThisYear ?? 0,
    rec: overrides.rec || { g: 50, pa: 180, ip: 0 },
    st: overrides.st || { contact: ovr, power: ovr, eye: ovr, speed: ovr, def: ovr, stuff: ovr, ctrl: ovr, stam: ovr },
    career: overrides.career || [],
    getTrueOvr() {
      return ovr;
    }
  };
}

function makeLeagueContext(overrides = {}) {
  const userRoster = [];
  const otherRoster = [];
  // 유저팀에 최상위 선수 4명(투수 2, 타자 2) 배치
  userRoster.push(
    makePlayer({ id: "u_p1", name: "유저에이스", type: "pitcher", pos: "SP", ovr: 92, militaryStatus: "UNFULFILLED", fatigue: 25 }),
    makePlayer({ id: "u_p2", name: "유저불펜", type: "pitcher", pos: "RP", ovr: 89, militaryStatus: "COMPLETED", fatigue: 70 }),
    makePlayer({ id: "u_b1", name: "유저거포", type: "batter", pos: "1B", ovr: 91, militaryStatus: "UNFULFILLED", fatigue: 30 }),
    makePlayer({ id: "u_b2", name: "유저유격", type: "batter", pos: "SS", ovr: 88, militaryStatus: "COMPLETED", fatigue: 20 })
  );
  // 타 구단에 투수 15명 + 타자 15명 배치 (대체 선발 여유분 포함)
  for (let i = 1; i <= 15; i++) {
    otherRoster.push(
      makePlayer({ id: `o_p${i}`, name: `타구단투수${i}`, type: "pitcher", pos: i <= 5 ? "SP" : "RP", ovr: 86 - i, militaryStatus: i % 2 === 0 ? "COMPLETED" : "UNFULFILLED" }),
      makePlayer({ id: `o_b${i}`, name: `타구단타자${i}`, type: "batter", pos: "OF", ovr: 86 - i, militaryStatus: i % 2 === 0 ? "COMPLETED" : "UNFULFILLED" })
    );
  }
  const userTeam = {
    id: "LG",
    name: "LG 트윈스",
    fanRatio: 65,
    ownerTrust: 70,
    roster1G: overrides.userRoster || userRoster,
    roster2G: [],
    rosterDev: [],
    militaryList: [],
    foreignRehabList: [],
    getAllPlayers() {
      return [...this.roster1G, ...this.roster2G, ...this.rosterDev];
    }
  };
  const otherTeam = {
    id: "KIA",
    name: "KIA 타이거즈",
    fanRatio: 65,
    ownerTrust: 70,
    roster1G: otherRoster,
    roster2G: [],
    rosterDev: [],
    militaryList: [],
    foreignRehabList: [],
    getAllPlayers() {
      return [...this.roster1G, ...this.roster2G, ...this.rosterDev];
    }
  };
  const ctx = {
    currentYear: overrides.currentYear ?? 2026,
    currentDate: overrides.currentDate || "2026-09-18",
    userTeamId: "LG",
    kboTeams: [userTeam, otherTeam],
    releasedPool: [],
    faPool: [],
    gmCareer: { reputation: 50 },
    getUserTeam() {
      return this.kboTeams.find((t) => t.id === this.userTeamId);
    }
  };
  return { ctx, userTeam, otherTeam };
}

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

test("1. major tournaments metadata and militaryBenefitRule", () => {
  const { KBO_GM } = loadSandbox();
  const nt = KBO_GM.Extensions.NATIONAL_TOURNAMENTS;
  assert.equal(nt.WBC.major, true);
  assert.equal(nt.ASIAD.major, true);
  assert.equal(nt.PREMIER12.major, true);
  assert.equal(nt.OLYMPICS.major, true);
  assert.equal(Boolean(nt.APBC.major), false);
  assert.equal(Boolean(nt.U23.major), false);
  assert.equal(Boolean(nt.ASIA_CUP.major), false);
  assert.equal(nt.ASIAD.militaryBenefitRule, "GOLD");
  assert.equal(nt.OLYMPICS.militaryBenefit, true);
  assert.equal(nt.OLYMPICS.militaryBenefitRule, "MEDAL");
});

test("2. D-7 callup creation with user players and auto-decided when none", () => {
  const { KBO_GM } = loadSandbox();
  const { ctx } = makeLeagueContext({ currentYear: 2026, currentDate: "2026-09-18" });
  const events = KBO_GM.Extensions.processNationalTeamDay(ctx);
  assert.equal(events.length, 1);
  assert.equal(events[0].type, "NATIONAL_TEAM_CALLUP");
  assert.equal(ctx.nationalTeam.pendingCallup.key, "ASIAD");
  assert.equal(ctx.nationalTeam.pendingCallup.decided, false);
  assert.equal(ctx.nationalTeam.pendingCallup.userPlayers.length, 4);

  // 유저팀 선수가 없는 경우 자동 확정(decided: true) 및 CALLUP 모달 이벤트 미발행
  const { ctx: ctxNoUser } = makeLeagueContext({ currentYear: 2026, currentDate: "2026-09-18", userRoster: [] });
  const ev2 = KBO_GM.Extensions.processNationalTeamDay(ctxNoUser);
  assert.equal(ev2.filter((e) => e.type === "NATIONAL_TEAM_CALLUP").length, 0);
  assert.equal(ctxNoUser.nationalTeam.pendingCallup.decided, true);
});

test("3. resolve callup decline penalties (justified vs healthy vs unfulfilled) and replacement", () => {
  const { KBO_GM } = loadSandbox();
  const { ctx, userTeam } = makeLeagueContext({ currentYear: 2026, currentDate: "2026-09-18" });
  KBO_GM.Extensions.processNationalTeamDay(ctx);

  const uP1 = userTeam.roster1G.find((p) => p.id === "u_p1"); // 미필·건강
  const uP2 = userTeam.roster1G.find((p) => p.id === "u_p2"); // 군필·피로 70 (정당한 사유)
  const uB2 = userTeam.roster1G.find((p) => p.id === "u_b2"); // 군필·건강

  const beforeFan = userTeam.fanRatio;
  const beforeTrust = userTeam.ownerTrust;

  const res = KBO_GM.Extensions.resolveNationalTeamCallup(ctx, {
    u_p1: "DECLINE", // 미필 병역특례 대회 건강 거절: 사기 -25, 여론 -4, 신뢰 -2
    u_p2: "DECLINE", // 정당한 사유(피로 70): 사기 -3, 여론/신뢰 패널티 없음
    u_b1: "ACCEPT",
    u_b2: "DECLINE"  // 군필 건강 거절: 사기 -12, 여론 -4, 신뢰 -2
  });
  assert.equal(res.ok, true);
  assert.equal(ctx.nationalTeam.pendingCallup.decided, true);
  assert.equal(uP1.morale, 50); // 75 - 25
  assert.equal(uP2.morale, 72); // 75 - 3
  assert.equal(uB2.morale, 63); // 75 - 12
  assert.equal(userTeam.fanRatio, beforeFan - 8);
  assert.equal(userTeam.ownerTrust, beforeTrust - 4);
  assert.equal(res.replacements.length, 3);

  const squadIds = ctx.nationalTeam.pendingCallup.squadIds;
  assert.equal(squadIds.length, 24);
  assert.equal(new Set(squadIds).size, 24);
  assert.equal(squadIds.includes("u_p1"), false);
  assert.equal(squadIds.includes("u_p2"), false);
  assert.equal(squadIds.includes("u_b2"), false);
  assert.equal(squadIds.includes("u_b1"), true);
});

test("4. in-season duty activation on startDate and full cleanup on endDate even after roster move", () => {
  const { KBO_GM } = loadSandbox();
  const { ctx, userTeam } = makeLeagueContext({ currentYear: 2026, currentDate: "2026-09-18" });
  KBO_GM.Extensions.processNationalTeamDay(ctx);
  KBO_GM.Extensions.resolveNationalTeamCallup(ctx, { u_p1: "ACCEPT", u_p2: "ACCEPT", u_b1: "ACCEPT", u_b2: "ACCEPT" });

  // 개막일 2026-09-25
  ctx.currentDate = "2026-09-25";
  const startEv = KBO_GM.Extensions.processNationalTeamDay(ctx);
  assert.equal(startEv.some((e) => e.type === "NATIONAL_TEAM_START"), true);
  const uP1 = userTeam.roster1G.find((p) => p.id === "u_p1");
  assert.equal(KBO_GM.Extensions.isNationalTeamDutyActive(uP1), true);

  // 대회 중 선수가 2군으로 이동했더라도 종료일(2026-10-09)에 duty가 반드시 해제돼야 함
  userTeam.roster1G = userTeam.roster1G.filter((p) => p.id !== "u_p1");
  userTeam.roster2G.push(uP1);

  ctx.currentDate = "2026-10-09";
  const endEv = KBO_GM.Extensions.processNationalTeamDay(ctx);
  assert.equal(endEv.some((e) => e.type === "NATIONAL_TEAM_TOURNAMENT"), true);
  assert.equal(KBO_GM.Extensions.isNationalTeamDutyActive(uP1), false);
  assert.equal(ctx.nationalTeam.activeTournament, null);
});

test("5. military benefit rules: ASIAD GOLD only vs OLYMPICS MEDAL (THIRD+)", () => {
  const { KBO_GM } = loadSandbox();
  const { ctx } = makeLeagueContext({ currentYear: 2026, currentDate: "2026-10-05" });

  const pAsiadSilver = makePlayer({ id: "p_as", militaryStatus: "UNFULFILLED" });
  const rAsiadSilver = KBO_GM.Extensions.awardNationalTeamPoints(ctx, {
    tournament: "ASIAD",
    result: "RUNNERUP",
    players: [pAsiadSilver],
    militaryBenefit: true
  });
  assert.equal(rAsiadSilver.benefitedCount, 0);
  assert.equal(pAsiadSilver.militaryStatus, "UNFULFILLED");
  assert.ok(pAsiadSilver.ntPoints > 0);

  const pOlyBronze = makePlayer({ id: "p_ob", militaryStatus: "UNFULFILLED" });
  const rOlyBronze = KBO_GM.Extensions.awardNationalTeamPoints(ctx, {
    tournament: "OLYMPICS",
    result: "THIRD",
    players: [pOlyBronze],
    militaryBenefit: true
  });
  assert.equal(rOlyBronze.benefitedCount, 1);
  assert.equal(pOlyBronze.militaryStatus, "EXEMPT");
  assert.equal(pOlyBronze.ntPoints, 0);

  const pOlyPart = makePlayer({ id: "p_op", militaryStatus: "UNFULFILLED" });
  const rOlyPart = KBO_GM.Extensions.awardNationalTeamPoints(ctx, {
    tournament: "OLYMPICS",
    result: "PARTICIPATION",
    players: [pOlyPart],
    militaryBenefit: true
  });
  assert.equal(rOlyPart.benefitedCount, 0);
  assert.equal(pOlyPart.militaryStatus, "UNFULFILLED");
});

test("6. finish tournament applies fatigue, performance, history, and is deterministic", () => {
  function runOnce() {
    const { KBO_GM } = loadSandbox();
    const { ctx, userTeam } = makeLeagueContext({ currentYear: 2026, currentDate: "2026-09-18" });
    KBO_GM.Extensions.processNationalTeamDay(ctx);
    KBO_GM.Extensions.resolveNationalTeamCallup(ctx, { u_p1: "ACCEPT", u_p2: "ACCEPT", u_b1: "ACCEPT", u_b2: "ACCEPT" });
    ctx.currentDate = "2026-09-25";
    KBO_GM.Extensions.processNationalTeamDay(ctx);
    ctx.currentDate = "2026-10-09";
    const evs = KBO_GM.Extensions.processNationalTeamDay(ctx);
    const finishEv = evs.find((e) => e.type === "NATIONAL_TEAM_TOURNAMENT");
    return { ctx, userTeam, finishEv };
  }

  const a = runOnce();
  const b = runOnce();
  assert.ok(a.finishEv && a.finishEv.report);
  assert.equal(a.finishEv.result, b.finishEv.result);
  assert.equal(JSON.stringify(a.finishEv.report.userReports), JSON.stringify(b.finishEv.report.userReports));
  assert.equal(a.ctx.nationalTeam.history.length, 1);

  const uP1 = a.userTeam.roster1G.find((p) => p.id === "u_p1");
  const uB1 = a.userTeam.roster1G.find((p) => p.id === "u_b1");
  assert.equal(uP1.fatigue, 49); // 25 + 24
  assert.equal(uB1.fatigue, 48); // 30 + 18
  assert.equal(uP1.serviceDaysThisYear, 14);
  assert.ok(["MVP", "KEY", "SOLID", "SLUMP"].includes(a.finishEv.report.userReports[0].performance));
});

test("7. headless auto-accept on startDate and legacy save compatibility", () => {
  const { KBO_GM } = loadSandbox();
  const { ctx, userTeam } = makeLeagueContext({ currentYear: 2026, currentDate: "2026-09-18" });
  assert.equal(ctx.nationalTeam, undefined); // legacy save shape

  KBO_GM.Extensions.processNationalTeamDay(ctx);
  assert.equal(ctx.nationalTeam.pendingCallup.decided, false);

  // 결정하지 않은 채로 개막일 도달 → 자동 협조 확정 후 정상 개막
  ctx.currentDate = "2026-09-25";
  const startEv = KBO_GM.Extensions.processNationalTeamDay(ctx);
  assert.equal(startEv.some((e) => e.type === "NATIONAL_TEAM_START"), true);
  assert.equal(ctx.nationalTeam.pendingCallup, null);
  assert.ok(ctx.nationalTeam.activeTournament);
  assert.equal(KBO_GM.Extensions.isNationalTeamDutyActive(userTeam.roster1G[0]), true);

  // 종료일 정상 완료
  ctx.currentDate = "2026-10-09";
  const endEv = KBO_GM.Extensions.processNationalTeamDay(ctx);
  assert.equal(endEv.some((e) => e.type === "NATIONAL_TEAM_TOURNAMENT"), true);
  assert.equal(ctx.nationalTeam.activeTournament, null);
  assert.equal(KBO_GM.Extensions.isNationalTeamDutyActive(userTeam.roster1G[0]), false);
});

test("8. buildMatchLineup excludes players with active nationalTeamDuty", () => {
  const { KBO_GM } = loadSandbox(["src/gm-frontoffice.js", "src/gm-extensions.js", "src/gm-national-team.js", "src/gm-match-sim.js"]);
  const batters = ["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF", "DH", "1B"].map((pos, idx) =>
    makePlayer({
      id: `b_${idx}`,
      name: `타자${idx}`,
      type: "batter",
      pos,
      ovr: idx === 0 ? 95 : 75,
      nationalTeamDuty: idx === 0 ? { active: true, tournament: "ASIAD", inSeason: true } : null
    })
  );
  const pitchers = [
    makePlayer({ id: "p_ace", name: "국대에이스", type: "pitcher", pos: "SP", ovr: 96, nationalTeamDuty: { active: true, tournament: "ASIAD", inSeason: true } }),
    makePlayer({ id: "p_2", name: "대체선발", type: "pitcher", pos: "SP", ovr: 76 }),
    makePlayer({ id: "p_3", name: "불펜1", type: "pitcher", pos: "RP", ovr: 74 })
  ];
  const team = {
    id: "LG",
    roster1G: [...batters, ...pitchers],
    getAllPlayers() {
      return this.roster1G;
    }
  };
  const lineup = KBO_GM.buildMatchLineup(team, "2026-09-26");
  const batterIds = (lineup.lineup || lineup.batters || []).map((x) => (x && x.player ? x.player.id : x && x.id));
  const starterId = lineup.starter ? lineup.starter.id : null;
  assert.equal(batterIds.includes("b_0"), false, "국대 차출 타자는 라인업에서 제외돼야 함");
  assert.notEqual(starterId, "p_ace", "국대 차출 투수는 선발에서 제외돼야 함");

  // 비시즌 대회(WBC 등 inSeason: false)는 라인업에서 제외하지 않아야 함
  batters[0].nationalTeamDuty = { active: true, tournament: "WBC", inSeason: false };
  pitchers[0].nationalTeamDuty = { active: true, tournament: "WBC", inSeason: false };
  const lineupOff = KBO_GM.buildMatchLineup(team, "2026-03-22");
  const offBatterIds = (lineupOff.lineup || lineupOff.batters || []).map((x) => (x && x.player ? x.player.id : x && x.id));
  assert.equal(offBatterIds.includes("b_0"), true, "비시즌 국대 배지는 개막일 경기를 막지 않아야 함");
});

test("9. review fixes: idempotent resolve, releasedPool cleanup, injury schema, Korean resultLabel", () => {
  const { KBO_GM } = loadSandbox();
  const { ctx, userTeam } = makeLeagueContext({ currentYear: 2026, currentDate: "2026-09-18" });
  KBO_GM.Extensions.processNationalTeamDay(ctx);

  // 1) idempotency: 두 번째 resolveNationalTeamCallup 호출은 차단돼야 함
  const first = KBO_GM.Extensions.resolveNationalTeamCallup(ctx, { u_p1: "DECLINE", u_p2: "ACCEPT", u_b1: "ACCEPT", u_b2: "ACCEPT" });
  assert.equal(first.ok, true);
  const fanAfterFirst = userTeam.fanRatio;
  const squadLenAfterFirst = ctx.nationalTeam.pendingCallup.squadIds.length;
  const second = KBO_GM.Extensions.resolveNationalTeamCallup(ctx, { u_p1: "DECLINE" });
  assert.equal(second.ok, false);
  assert.equal(userTeam.fanRatio, fanAfterFirst);
  assert.equal(ctx.nationalTeam.pendingCallup.squadIds.length, squadLenAfterFirst);

  // 2) 대회 중 방출(releasedPool)된 선수도 종료 시 nationalTeamDuty가 정리돼야 함
  ctx.currentDate = "2026-09-25";
  KBO_GM.Extensions.processNationalTeamDay(ctx);
  const uB1 = userTeam.roster1G.find((p) => p.id === "u_b1");
  assert.equal(KBO_GM.Extensions.isNationalTeamDutyActive(uB1), true);
  userTeam.roster1G = userTeam.roster1G.filter((p) => p.id !== "u_b1");
  ctx.releasedPool.push(uB1);

  ctx.currentDate = "2026-10-09";
  KBO_GM.Extensions.processNationalTeamDay(ctx);
  assert.equal(KBO_GM.Extensions.isNationalTeamDutyActive(uB1), false, "releasedPool 선수도 nationalTeamDuty 정리돼야 함");

  // 3) ntHistory에 한국어 resultLabel 기록 확인
  const lastHist = uB1.ntHistory && uB1.ntHistory[uB1.ntHistory.length - 1];
  assert.ok(lastHist && lastHist.resultLabel && !/^[A-Z_]+$/.test(lastHist.resultLabel), "ntHistory.resultLabel은 한국어여야 함");

  // 4) 과부하 부상 발생 시 표준 injury 스키마(weeksLeft, totalWeeks, label, name, part, major) 충족 확인
  let injuredPlayer = null;
  for (let yr = 2026; yr <= 2070 && !injuredPlayer; yr += 4) {
    const { ctx: c2 } = makeLeagueContext({ currentYear: yr, currentDate: `${yr}-09-18` });
    KBO_GM.Extensions.processNationalTeamDay(c2);
    c2.currentDate = `${yr}-09-25`;
    KBO_GM.Extensions.processNationalTeamDay(c2);
    c2.currentDate = `${yr}-10-09`;
    KBO_GM.Extensions.processNationalTeamDay(c2);
    for (const tm of c2.kboTeams) {
      const hit = tm.roster1G.find((p) => p.injury && p.injury.active);
      if (hit) { injuredPlayer = hit; break; }
    }
  }
  assert.ok(injuredPlayer, "샘플 구간 내 최소 1명 과부하 부상 발생");
  assert.equal(typeof injuredPlayer.injury.weeksLeft, "number");
  assert.ok(injuredPlayer.injury.weeksLeft >= 1);
  assert.equal(typeof injuredPlayer.injury.totalWeeks, "number");
  assert.equal(typeof injuredPlayer.injury.label, "string");
  assert.equal(typeof injuredPlayer.injury.name, "string");
  assert.equal(injuredPlayer.injury.major, false);
});

let passed = 0;
for (const t of tests) {
  try {
    t.fn();
    console.log(`PASS: ${t.name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL: ${t.name}`);
    console.error(err);
    process.exitCode = 1;
  }
}
console.log(`\nSummary: ${passed}/${tests.length} passed`);
