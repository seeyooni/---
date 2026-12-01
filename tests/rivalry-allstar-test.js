/* Rivalry Series & All-Star Game v2 unit + integration tests (TDD) */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function loadGameSandbox() {
  const sandbox = {
    console,
    Math,
    Date,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Map,
    Set,
    RegExp,
    Error,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    setTimeout,
    clearTimeout
  };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  vm.createContext(sandbox);

  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const scripts = [...html.matchAll(/<script\s+src="(src\/gm-[^"]+\.js)"/g)].map((m) => m[1]);
  for (const rel of scripts) {
    if (path.basename(rel).startsWith("gm-ui")) continue;
    const code = fs.readFileSync(path.join(ROOT, rel), "utf8");
    vm.runInContext(code, sandbox, { filename: rel });
  }
  return sandbox;
}

let passed = 0;
let failed = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`PASS: ${name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL: ${name}\n  ${err && err.stack ? err.stack : err}`);
    failed++;
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg || "Assertion failed");
}

function makeMockTeam(id, name, overrides = {}) {
  const players1G = overrides.roster1G || [
    { id: `${id}_p1`, name: `${id}타자1`, pos: "CF", type: "batter", morale: 65, age: 25, awards: [], getTrueOvr: () => 82, getWar: () => 2.5, rec: { hr: 14 }, stats: { pow: 82 } },
    { id: `${id}_p2`, name: `${id}투수1`, pos: "SP", type: "pitcher", morale: 65, age: 27, awards: [], getTrueOvr: () => 84, getWar: () => 3.0, rec: { ip: 90, era: 2.8 }, stats: { vel: 85 } }
  ];
  return {
    id,
    name,
    budget: overrides.budget ?? 3500000,
    fanRatio: overrides.fanRatio ?? 60,
    ownerTrust: overrides.ownerTrust ?? 70,
    record: overrides.record || { w: 40, l: 40, d: 0 },
    roster1G: players1G,
    weeklyFinance: overrides.weeklyFinance || {},
    getAllPlayers() { return this.roster1G; }
  };
}

function makeMockCtx(overrides = {}) {
  const ids = [
    ["KIA", "광주 고양이즈"], ["SAM", "대구 표범즈"], ["LG", "서울 쌍둥이즈"], ["DOO", "잠실 판다즈"],
    ["KT", "수원 도깨비즈"], ["SSG", "인천 물범즈"], ["LOT", "부산 갈매기즈"], ["HAN", "대전 송골매즈"],
    ["NC", "창원 도마뱀즈"], ["KIW", "고척 용사즈"]
  ];
  const kboTeams = overrides.kboTeams || ids.map(([id, name]) => makeMockTeam(id, name));
  return {
    currentYear: overrides.currentYear ?? 2025,
    currentWeek: overrides.currentWeek ?? 8,
    currentDate: overrides.currentDate || "2025-05-20",
    userTeamId: overrides.userTeamId || "LG",
    kboTeams,
    getTeamById(id) { return this.kboTeams.find((t) => t.id === id) || null; },
    getUserTeam() { return this.getTeamById(this.userTeamId); }
  };
}

const sb = loadGameSandbox();
const GM = sb.KBO_GM;

test("1. FIXED_RIVALRIES covers all 10 KBO teams and getRivalryInfo is symmetric", () => {
  assert(GM && GM.Events, "KBO_GM.Events must be registered");
  const allTeams = ["KIA", "SAM", "LG", "DOO", "KT", "SSG", "LOT", "HAN", "NC", "KIW"];
  const covered = new Set();
  GM.Events.FIXED_RIVALRIES.forEach((r) => {
    covered.add(r.teamA);
    covered.add(r.teamB);
  });
  allTeams.forEach((id) => assert(covered.has(id), `Missing team ${id} in FIXED_RIVALRIES`));

  const ctx = makeMockCtx();
  const ab = GM.Events.getRivalryInfo(ctx, "LG", "DOO");
  const ba = GM.Events.getRivalryInfo(ctx, "DOO", "LG");
  assert(ab.isRivalry === true && ba.isRivalry === true, "LG-DOO must be a rivalry");
  assert(ab.name === "잠실 더비" && ba.name === "잠실 더비", `Expected 잠실 더비, got ${ab.name}`);
  assert(ab.intensity === "HIGH" && ab.pairKey === ba.pairKey, "PairKey and HIGH intensity must match");

  const non = GM.Events.getRivalryInfo(ctx, "HAN", "KT");
  assert(non.isRivalry === false, "HAN-KT should not be a fixed rivalry");
});

test("2. Dynamic rivalries: KS_REMATCH and late-season PENNANT_RACE", () => {
  const ctx = makeMockCtx({ currentWeek: 10 });
  GM.Events.recordKoreanSeriesMatchup(ctx, "KIA", "LG");
  const ksInfo = GM.Events.getRivalryInfo(ctx, "KIA", "LG");
  assert(ksInfo.isRivalry === true && ksInfo.intensity === "HIGH", "KS rematch must be HIGH rivalry");
  assert(ksInfo.tags.includes("KS_REMATCH"), "Should include KS_REMATCH tag");

  GM.Events.recordKoreanSeriesMatchup(ctx, "LG", "DOO");
  const bothInfo = GM.Events.getRivalryInfo(ctx, "LG", "DOO");
  assert(bothInfo.name.includes("잠실 더비") && bothInfo.name.includes("KS 리매치"), `Expected combined name, got ${bothInfo.name}`);

  // Pennant race: week >= 15, 1st vs 2nd within 2.5 GB
  const ctxLate = makeMockCtx({ currentWeek: 18 });
  ctxLate.getTeamById("HAN").record = { w: 62, l: 40, d: 0 };
  ctxLate.getTeamById("KT").record = { w: 60, l: 42, d: 0 }; // 2.0 GB
  const raceInfo = GM.Events.getRivalryInfo(ctxLate, "HAN", "KT");
  assert(raceInfo.isRivalry === true && raceInfo.intensity === "HIGH" && raceInfo.tags.includes("PENNANT_RACE"), "1st vs 2nd within 2.5GB after week 15 must trigger PENNANT_RACE");
});

test("3. settleWeeklyRivalries applies sweep/series bonuses, attendance revenue, and clamps 0..100", () => {
  const ctx = makeMockCtx({ userTeamId: "LG" });
  const lg = ctx.getTeamById("LG");
  const doo = ctx.getTeamById("DOO");
  lg.fanRatio = 97; // test clamp at 100
  doo.fanRatio = 2; // test clamp at 0
  const lgBudgetBefore = lg.budget;

  // LG sweeps DOO 3-0 at home (HIGH rivalry: 잠실 더비)
  const matches = [
    { homeId: "LG", awayId: "DOO", homeScore: 5, awayScore: 2 },
    { homeId: "LG", awayId: "DOO", homeScore: 4, awayScore: 1 },
    { homeId: "LG", awayId: "DOO", homeScore: 7, awayScore: 3 }
  ];
  const rep = GM.Events.settleWeeklyRivalries(ctx, matches);
  assert(rep && Array.isArray(rep.userHighlights) && rep.userHighlights.length === 1, "User highlight expected");
  assert(rep.userHighlights[0].sweep === true && rep.userHighlights[0].result === "SWEEP_WIN", "Expected SWEEP_WIN");
  assert(lg.budget === lgBudgetBefore + 36000, `Expected +36000 budget (3 HIGH home games), got ${lg.budget - lgBudgetBefore}`);
  assert(lg.fanRatio === 100, `Expected clamped 100, got ${lg.fanRatio}`);
  assert(doo.fanRatio === 0, `Expected clamped 0, got ${doo.fanRatio}`);
  assert(lg.ownerTrust === 73, `Expected ownerTrust +3 (73), got ${lg.ownerTrust}`);
  assert(doo.ownerTrust === 68, `Expected ownerTrust -2 (68), got ${doo.ownerTrust}`);
  assert(lg.roster1G[0].morale === 69, `Expected LG morale +4 (69), got ${lg.roster1G[0].morale}`);
  assert(doo.roster1G[0].morale === 62, `Expected DOO morale -3 (62), got ${doo.roster1G[0].morale}`);

  const sRec = ctx.rivalryState.seasonRecords["DOO_LG"];
  const aRec = ctx.rivalryState.allTimeRecords["DOO_LG"];
  assert(sRec && sRec.wB === 3 && sRec.wA === 0, "Season record should record LG 3 wins");
  assert(aRec && aRec.wB === 3 && aRec.wA === 0, "All-time record should record LG 3 wins");

  // Regression: fanRatio=0 and ownerTrust=0 must stay clamped at 0 on loss, not jump via falsy fallback
  doo.fanRatio = 0;
  doo.ownerTrust = 0;
  GM.Events.settleWeeklyRivalries(ctx, [
    { homeId: "LG", awayId: "DOO", homeScore: 5, awayScore: 1 },
    { homeId: "LG", awayId: "DOO", homeScore: 6, awayScore: 2 }
  ]);
  assert(doo.fanRatio === 0, `Expected fanRatio to stay 0 on loss, got ${doo.fanRatio}`);
  assert(doo.ownerTrust === 0, `Expected ownerTrust to stay 0 on loss, got ${doo.ownerTrust}`);
});

test("4. Legacy save compatibility & seasonYear rollover resets seasonRecords while preserving allTimeRecords", () => {
  const ctx = makeMockCtx({ currentYear: 2025 });
  delete ctx.rivalryState;
  const st = GM.Events.ensureEventState(ctx);
  assert(st && st.seasonYear === 2025 && typeof st.seasonRecords === "object", "ensureEventState must initialize");

  GM.Events.recordKoreanSeriesMatchup(ctx, "KIA", "SAM");
  GM.Events.settleWeeklyRivalries(ctx, [
    { homeId: "KIA", awayId: "SAM", homeScore: 6, awayScore: 2 },
    { homeId: "KIA", awayId: "SAM", homeScore: 3, awayScore: 5 }
  ]);
  assert(ctx.rivalryState.seasonRecords["KIA_SAM"].wA === 1, "2025 season record recorded");

  // Roll over to 2026
  ctx.currentYear = 2026;
  GM.Events.ensureEventState(ctx);
  assert(ctx.rivalryState.seasonYear === 2026, "seasonYear updated to 2026");
  assert(Object.keys(ctx.rivalryState.seasonRecords).length === 0, "seasonRecords reset on new year");
  assert(ctx.rivalryState.allTimeRecords["KIA_SAM"].wA === 1, "allTimeRecords preserved across years");
  assert(Array.isArray(ctx.rivalryState.lastKsPair) && ctx.rivalryState.lastKsPair.length === 2, "lastKsPair preserved");
});

function makeRichAllStarCtx(options = {}) {
  const teamsMeta = [
    ["KIA", "광주 고양이즈"], ["SAM", "대구 표범즈"], ["LG", "서울 쌍둥이즈"], ["DOO", "잠실 판다즈"],
    ["KT", "수원 도깨비즈"], ["SSG", "인천 물범즈"], ["LOT", "부산 갈매기즈"], ["HAN", "대전 송골매즈"],
    ["NC", "창원 도마뱀즈"], ["KIW", "고척 용사즈"]
  ];
  const batPositions = ["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF", "DH"];
  const pitPositions = ["SP", "SP", "SP", "RP", "RP", "CP"];
  const kboTeams = teamsMeta.map(([id, name], tIdx) => {
    const depressed = options.depressedTeamId === id;
    const boosted = options.boostedTeamId === id;
    const roster1G = [];
    batPositions.forEach((pos, idx) => {
      if (options.omitPos === pos) return;
      const baseWar = depressed ? -0.5 + idx * 0.05 : boosted ? 5.5 + idx * 0.2 : 1.5 + ((tIdx + idx) % 5) * 0.4;
      const baseOvr = depressed ? 62 : boosted ? 93 : 76 + ((tIdx + idx) % 10);
      const pow = depressed ? 58 : boosted ? 96 : 70 + ((tIdx * 3 + idx * 5) % 24);
      const hr = depressed ? 1 : boosted ? 28 : 6 + ((tIdx * 2 + idx * 3) % 16);
      roster1G.push({
        id: `${id}_B_${pos}_${idx}`,
        name: `${id}타자${pos}`,
        pos,
        type: "batter",
        age: 24 + (idx % 7),
        morale: 65,
        awards: [],
        rec: { hr, rbi: hr * 3, avg: 0.295 },
        stats: { pow, con: 80 },
        injury: idx === 0 && options.injureCatcher ? { active: true } : null,
        getTrueOvr() { return baseOvr; },
        getWar() { return baseWar; }
      });
    });
    pitPositions.forEach((pos, idx) => {
      if (options.omitPos === pos) return;
      const baseWar = depressed ? -0.3 : boosted ? 5.0 + idx * 0.2 : 1.4 + ((tIdx + idx) % 4) * 0.45;
      const baseOvr = depressed ? 63 : boosted ? 92 : 77 + ((tIdx + idx) % 9);
      roster1G.push({
        id: `${id}_P_${pos}_${idx}`,
        name: `${id}투수${pos}${idx}`,
        pos,
        type: "pitcher",
        age: 25 + (idx % 6),
        morale: 65,
        awards: [],
        rec: { ip: 75, era: 2.9, so: 80, sv: pos === "CP" ? 20 : 0 },
        stats: { vel: 85 },
        injury: null,
        getTrueOvr() { return baseOvr; },
        getWar() { return baseWar; }
      });
    });
    return makeMockTeam(id, name, { roster1G, fanRatio: boosted ? 85 : 60, ownerTrust: 70, budget: 3500000 });
  });
  return makeMockCtx({ currentYear: options.year || 2025, userTeamId: options.userTeamId || "KIA", kboTeams });
}

test("5. buildAllStarGame uses real 5:5 Dream/Nanum divisions, 24 per side, guarantees all 10 teams, excludes injured, handles missing slot", () => {
  const ctx = makeRichAllStarCtx({ depressedTeamId: "KIW", injureCatcher: true, omitPos: "DH" });
  const asg = GM.Events.buildAllStarGame(ctx);
  assert(asg && asg.dreamRoster && asg.nanumRoster, "buildAllStarGame must return dreamRoster and nanumRoster");
  assert(asg.dreamRoster.length === 24 && asg.nanumRoster.length === 24, `Expected 24 per division, got ${asg.dreamRoster.length}/${asg.nanumRoster.length}`);

  const dreamSet = new Set(GM.Events.ALLSTAR_DIVISIONS.dream);
  const nanumSet = new Set(GM.Events.ALLSTAR_DIVISIONS.nanum);
  const seenIds = new Set();
  asg.dreamRoster.forEach((m) => {
    assert(dreamSet.has(m.teamId), `Dream player ${m.name} from non-dream team ${m.teamId}`);
    assert(!seenIds.has(m.playerId), `Duplicate player ${m.playerId}`);
    seenIds.add(m.playerId);
  });
  asg.nanumRoster.forEach((m) => {
    assert(nanumSet.has(m.teamId), `Nanum player ${m.name} from non-nanum team ${m.teamId}`);
    assert(!seenIds.has(m.playerId), `Duplicate player ${m.playerId}`);
    seenIds.add(m.playerId);
  });

  // All 10 teams represented despite KIW having depressed WAR
  const allTeamIds = new Set([...asg.dreamRoster, ...asg.nanumRoster].map((m) => m.teamId));
  assert(allTeamIds.size === 10 && allTeamIds.has("KIW"), `All 10 teams must be represented, got ${allTeamIds.size}`);
  // Injured catchers excluded
  assert(![...asg.dreamRoster, ...asg.nanumRoster].some((m) => m.pos === "C"), "Injured catchers must be excluded");
  // 9-inning scoreboard matches final score
  assert(asg.innings && asg.innings.dream.length >= 9 && asg.innings.nanum.length >= 9, "At least 9 innings expected");
  const sumD = asg.innings.dream.reduce((a, b) => a + b, 0);
  const sumN = asg.innings.nanum.reduce((a, b) => a + b, 0);
  assert(sumD === asg.dreamScore && sumN === asg.nanumScore, `Inning sum (${sumD}:${sumN}) must equal final (${asg.dreamScore}:${asg.nanumScore})`);
  assert(asg.dreamScore !== asg.nanumScore, "All-Star game must not end in a tie");
});

test("6. buildAllStarGame is strictly deterministic for the same year & state", () => {
  const ctx = makeRichAllStarCtx({ year: 2026 });
  const r1 = GM.Events.buildAllStarGame(ctx);
  const r2 = GM.Events.buildAllStarGame(ctx);
  assert(r1.dreamScore === r2.dreamScore && r1.nanumScore === r2.nanumScore, "Scores must be deterministic");
  assert(JSON.stringify(r1.innings) === JSON.stringify(r2.innings), "Innings must be deterministic");
  assert(r1.mvp.playerId === r2.mvp.playerId, "MVP must be deterministic");
  assert(r1.derby.champion.playerId === r2.derby.champion.playerId, "Derby champion must be deterministic");
});

test("7. runHomeRunDerby runs 8-player (4 Dream + 4 Nanum) quarterfinals -> semifinals -> final bracket", () => {
  const ctx = makeRichAllStarCtx({ year: 2025 });
  const derby = GM.Events.runHomeRunDerby(ctx, 2025);
  assert(derby && derby.participants.length === 8, `Expected 8 derby participants, got ${derby && derby.participants.length}`);
  assert(derby.quarterfinals.length === 4, "Expected 4 quarterfinals");
  assert(derby.semifinals.length === 2, "Expected 2 semifinals");
  assert(derby.final && derby.champion && derby.runnerUp, "Expected final, champion, runnerUp");
  assert(derby.champion.playerId !== derby.runnerUp.playerId, "Champion and runner-up must differ");
});

test("8. runAllStarBreak applies selection/MVP/derby/fan-vote rewards and is idempotent per year", () => {
  const ctx = makeRichAllStarCtx({ year: 2025, userTeamId: "KIA", boostedTeamId: "KIA" });
  const kia = ctx.getTeamById("KIA");
  const fanBefore = kia.fanRatio;
  const budgetBefore = kia.budget;

  const first = GM.Events.runAllStarBreak(ctx);
  assert(first && first.ran === true && first.report, "First runAllStarBreak must execute");
  assert(ctx.allStarHistory.length === 1, "allStarHistory should have 1 entry");

  // Every selected player has allStarCount === 1
  const selectedIds = new Set([...first.report.dreamRoster, ...first.report.nanumRoster].map((m) => m.playerId));
  let kiaSelectedCount = 0;
  kia.roster1G.forEach((p) => {
    if (selectedIds.has(p.id)) {
      kiaSelectedCount++;
      assert(p.allStarCount === 1, `Selected player ${p.id} should have allStarCount 1`);
      assert(p.morale >= 71, `User selected player morale should increase by at least +6, got ${p.morale}`);
    }
  });
  assert(kiaSelectedCount > 0, "Boosted KIA should have selections");
  // Boosted KIA should win fanVoteLeader and/or derby and/or MVP
  assert(kia.fanRatio > fanBefore || kia.budget > budgetBefore, "User team should receive All-Star bonus");
  if (first.report.mvp && first.report.mvp.teamId === "KIA") {
    const mvpPlayer = kia.roster1G.find((p) => p.id === first.report.mvp.playerId);
    assert(mvpPlayer.awards.some((a) => a.label === "올스타 MVP"), "User MVP should receive 올스타 MVP award");
  }
  if (first.report.derby && first.report.derby.champion && first.report.derby.champion.teamId === "KIA") {
    const champPlayer = kia.roster1G.find((p) => p.id === first.report.derby.champion.playerId);
    assert(champPlayer.awards.some((a) => a.label === "홈런더비 우승"), "User derby champ should receive 홈런더비 우승 award");
  }

  // Second call in same year must be a no-op
  const fanAfterFirst = kia.fanRatio;
  const budgetAfterFirst = kia.budget;
  const second = GM.Events.runAllStarBreak(ctx);
  assert(second && second.ran === false, "Second runAllStarBreak in same year must return ran: false");
  assert(kia.fanRatio === fanAfterFirst && kia.budget === budgetAfterFirst, "No double rewards");
  assert(ctx.allStarHistory.length === 1, "No duplicate allStarHistory entry");
});

test("9. FrontOffice.buildAllStarGame delegates to Events.buildAllStarGame and preserves legacy fields", () => {
  const ctx = makeRichAllStarCtx({ year: 2025 });
  const foAsg = GM.FrontOffice.buildAllStarGame(ctx);
  const evAsg = GM.Events.buildAllStarGame(ctx);
  assert(foAsg && evAsg, "Both must return reports");
  assert(foAsg.year === evAsg.year && foAsg.dreamScore === evAsg.dreamScore && foAsg.nanumScore === evAsg.nanumScore, "FrontOffice must delegate to Events");
  assert(typeof foAsg.winner === "string" && foAsg.mvp && Array.isArray(foAsg.mySelections) && foAsg.squadSize === 48, "Legacy fields preserved");
});

test("10. Integration: weekly sim settles rivalries and 7/17 calendar advance runs All-Star Break v2 once", () => {
  const realCtx = GM.Setup.createNewGameContext({ userTeamId: "LG", year: 2025, seed: 42 });
  realCtx.currentYear = 2025;
  realCtx.currentDate = "2025-04-07";
  realCtx.currentWeek = 1;
  const wk = GM.advanceOneWeek(realCtx);
  assert(wk && wk.kbo && wk.kbo.rivalryReport && Array.isArray(wk.kbo.rivalryReport.events), "advanceOneWeek must return kbo.rivalryReport");
  assert(realCtx.rivalryState && realCtx.rivalryState.seasonYear === 2025, `rivalryState must be populated for 2025, got ${JSON.stringify(realCtx.rivalryState)}`);

  // Advance across 7/16 -> 7/17 All-Star Break
  realCtx.currentDate = "2025-07-15";
  const adv = GM.Setup.advanceDays(realCtx, 3); // 7/16, 7/17, 7/18
  const asgEv = (adv.dailyEvents || []).find((e) => e.type === "ALLSTAR_GAME");
  assert(asgEv && asgEv.report && asgEv.report.innings && asgEv.report.derby, "7/17 must emit ALLSTAR_GAME with v2 innings & derby");
  assert(Array.isArray(realCtx.allStarHistory) && realCtx.allStarHistory.length === 1, "allStarHistory must contain 1 v2 entry");
});

test("11. All-Star Break (7/16-7/19) pauses regular-season games and resumes on 7/20", () => {
  for (const d of ["2025-07-16", "2025-07-17", "2025-07-18", "2025-07-19"]) {
    const ph = GM.Setup.getSeasonPhaseByDate(d);
    assert(ph.code === "ALLSTAR_BREAK", `${d} must have code ALLSTAR_BREAK, got ${ph.code}`);
    assert(ph.isRegularSeason === false, `${d} must have isRegularSeason === false`);
    assert(ph.isAllStarBreak === true, `${d} must have isAllStarBreak === true`);
    assert(ph.canTrade === true, `${d} must allow trades before 7/31 deadline`);
  }
  const resumePh = GM.Setup.getSeasonPhaseByDate("2025-07-20");
  assert(resumePh.code === "REGULAR_SEASON" && resumePh.isRegularSeason === true, "7/20 must resume REGULAR_SEASON");

  const ctx = GM.Setup.createNewGameContext({ userTeamId: "LG", year: 2025, seed: 77 });
  ctx.currentYear = 2025;
  ctx.currentDate = "2025-07-15";
  ctx.currentWeek = 17;
  ctx._regSeasonDayCounter = 6; // 1 day away from weekly sim — must NOT fire during 7/16~7/19

  const brk = GM.Setup.advanceDays(ctx, 4); // 7/16, 7/17, 7/18, 7/19
  assert(brk.matchesSimulated === 0, `No regular-season games may run during All-Star Break, got ${brk.matchesSimulated}`);
  assert(ctx.currentWeek === 17, `currentWeek must stay 17 during All-Star Break, got ${ctx.currentWeek}`);
  assert(ctx._regSeasonDayCounter === 6, `_regSeasonDayCounter must stay paused at 6, got ${ctx._regSeasonDayCounter}`);

  const resume = GM.Setup.advanceDays(ctx, 1); // 7/20 second half opens
  assert(resume.matchesSimulated > 0, `Regular-season games must resume on 7/20, got ${resume.matchesSimulated}`);
  assert(ctx.currentWeek === 18, `currentWeek must advance to 18 on 7/20, got ${ctx.currentWeek}`);
});

console.log(`\nSummary: ${passed}/${passed + failed} passed`);
if (failed > 0) process.exit(1);
