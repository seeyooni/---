/* Stadium/Facilities v2 & MLB Posting v2 unit + integration tests (TDD) */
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

const sb = loadGameSandbox();
const GM = sb.KBO_GM;

test("1. ensureStadiumProjects legacy compat, pre-existing dome guard, concurrent/budget guards", () => {
  const ext = GM.Extensions;
  assert(ext && ext.STADIUM_PROJECTS, "KBO_GM.Extensions.STADIUM_PROJECTS must exist");
  assert(ext.STADIUM_PROJECTS.DOME_ROOF.durationDays === 1460, "DOME_ROOF must take 1460 days (4 yrs)");
  assert(ext.STADIUM_PROJECTS.FUTURES_ACADEMY.durationDays === 1095, "FUTURES_ACADEMY must take 1095 days (3 yrs)");
  assert(ext.STADIUM_PROJECTS.SKYBOX_LOUNGE.durationDays === 730, "SKYBOX_LOUNGE must take 730 days (2 yrs)");
  assert(ext.STADIUM_PROJECTS.HYBRID_TURF_LED.durationDays === 365, "HYBRID_TURF_LED must take 365 days (1 yr)");

  const ctx = GM.Setup.createNewGameContext({ userTeamId: "LG", year: 2025, seed: 11 });
  ctx.currentDate = "2025-03-01";
  const kiw = ctx.getTeam("KIW");
  delete kiw.stadiumProjects;
  kiw.park = { ...(kiw.park || {}), dome: true };
  const kiwSp = ext.ensureStadiumProjects(kiw);
  assert(kiwSp.completed.includes("DOME_ROOF"), "Existing dome team must have DOME_ROOF pre-completed");
  assert(ext.getTeamFacilityEffects(kiw).stadiumCapacityMul === 1.0, "Pre-existing dome (_baseDome) must not inflate baseline capacity");
  const dupDome = ext.startStadiumProject(ctx, "KIW", "DOME_ROOF");
  assert(dupDome.ok === false, "Existing dome team must not be allowed to build DOME_ROOF again");

  // Budget guard
  const lg = ctx.getTeam("LG");
  lg.budget = 10000; // far below 25억
  const lowBudget = ext.startStadiumProject(ctx, "LG", "HYBRID_TURF_LED");
  assert(lowBudget.ok === false, "Insufficient budget must be rejected");

  // Concurrent construction guard (1 at a time)
  lg.budget = 5000000;
  const start1 = ext.startStadiumProject(ctx, "LG", "HYBRID_TURF_LED");
  assert(start1.ok === true && lg.stadiumProjects.active.projectKey === "HYBRID_TURF_LED", "First project should start");
  assert(lg.stadiumProjects.active.endDate === "2026-03-01", `Expected endDate 2026-03-01, got ${lg.stadiumProjects.active.endDate}`);
  const start2 = ext.startStadiumProject(ctx, "LG", "SKYBOX_LOUNGE");
  assert(start2.ok === false, "Second concurrent project must be rejected");
});

test("2. advanceStadiumProjects completes multi-year project, clamps zero fanRatio/ownerTrust, applies facility & economy effects", () => {
  const ext = GM.Extensions;
  const ctx = GM.Setup.createNewGameContext({ userTeamId: "LG", year: 2025, seed: 22 });
  ctx.currentDate = "2025-04-01";
  const lg = ctx.getTeam("LG");
  lg.budget = 6000000;
  lg.fanRatio = 0;
  lg.ownerTrust = 0;
  lg.park = { ...(lg.park || {}), dome: false };

  const effBefore = ext.getTeamFacilityEffects(lg);
  assert(effBefore.premiumWeeklyRevenue === 0, "premiumWeeklyRevenue should be 0 before SKYBOX_LOUNGE");

  // Start SKYBOX_LOUNGE (730 days -> 2027-04-01)
  const stRes = ext.startStadiumProject(ctx, "LG", "SKYBOX_LOUNGE");
  assert(stRes.ok === true, "SKYBOX_LOUNGE start should succeed");

  // Mid-way (2026-06-01): still active
  ctx.currentDate = "2026-06-01";
  const midEv = ext.advanceStadiumProjects(ctx);
  assert(midEv.length === 0 && lg.stadiumProjects.active !== null, "Project must remain active across year rollover before endDate");

  // On completion date (2027-04-01)
  ctx.currentDate = "2027-04-01";
  const doneEv = ext.advanceStadiumProjects(ctx);
  assert(doneEv.length === 1 && doneEv[0].projectKey === "SKYBOX_LOUNGE", "Project must complete on endDate");
  assert(lg.stadiumProjects.active === null && lg.stadiumProjects.completed.includes("SKYBOX_LOUNGE"), "Completed state updated");
  // fanRatio started at 0 -> +5 = 5 (NOT 55+5=60!)
  assert(lg.fanRatio === 5, `Expected fanRatio 5 from 0+5, got ${lg.fanRatio}`);

  const effAfter = ext.getTeamFacilityEffects(lg);
  assert(effAfter.premiumWeeklyRevenue === 9000, `Expected premiumWeeklyRevenue 9000, got ${effAfter.premiumWeeklyRevenue}`);
  assert(effAfter.stadiumOccupancyBonus > effBefore.stadiumOccupancyBonus, "Occupancy bonus must increase");

  // Verify Economy weekly settlement adds premiumWeeklyRevenue
  const budgetBeforeEcon = lg.budget;
  const econRes = GM.Economy.settleWeeklyFinance(ctx, lg, 2027, { w: 3, l: 3, d: 0 });
  assert(econRes && econRes.stadiumPremium === 9000, `Expected econRes.stadiumPremium 9000, got ${econRes && econRes.stadiumPremium}`);
  assert(lg.budget !== budgetBeforeEcon, "Budget should settle normally");
});

function makePostingStar(ctx, teamId, overrides = {}) {
  const team = ctx.getTeam(teamId);
  const p = team.roster1G[0];
  p.nationality = "KOR";
  p.status = "ACTIVE";
  p.age = overrides.age ?? 27;
  p.kboSeasons = overrides.kboSeasons ?? 7;
  p.postingRejectedYear = null;
  p.nonFAContract = null;
  p.morale = overrides.morale ?? 70;
  p.st = { ...(p.st || {}), contact: 95, power: 95, speed: 88, defense: 85, eye: 92, control: 95, stuff: 95, velo: 95, stamina: 90, movement: 92 };
  p.getTrueOvr = () => overrides.ovr ?? 93;
  p.getWar = () => overrides.war ?? 6.5;
  return p;
}

test("3. startMLBPosting creates deterministic 2-4 suitors, 30-day deadline, filters candidates, blocks duplicates", () => {
  const ext = GM.Extensions;
  assert(typeof ext.startMLBPosting === "function", "startMLBPosting must exist");
  const ctx = GM.Setup.createNewGameContext({ userTeamId: "LG", year: 2025, seed: 33 });
  ctx.currentYear = 2025;
  ctx.currentDate = "2025-11-05";
  const star = makePostingStar(ctx, "LG");

  const candsBefore = ext.getMLBPostingCandidates(ctx, "LG");
  assert(candsBefore.some((c) => c.playerId === star.id), "Star should be eligible for posting");

  const res = ext.startMLBPosting(ctx, "LG", star.id);
  assert(res.ok === true && res.posting, "startMLBPosting should succeed");
  assert(res.posting.deadlineDate === "2025-12-05", `Expected deadline 2025-12-05, got ${res.posting.deadlineDate}`);
  assert(res.posting.suitors.length >= 2 && res.posting.suitors.length <= 4, `Expected 2-4 suitors, got ${res.posting.suitors.length}`);
  assert(res.posting.currentBidM > 0 && res.posting.leadingTeam, "Leading team and initial bid must be set");

  // Candidate list must exclude actively bidding player; duplicate start rejected
  const candsAfter = ext.getMLBPostingCandidates(ctx, "LG");
  assert(!candsAfter.some((c) => c.playerId === star.id), "Active posting player must be excluded from candidates");
  const dup = ext.startMLBPosting(ctx, "LG", star.id);
  assert(dup.ok === false, "Duplicate posting must be rejected");
});

test("4. advanceActivePostings runs rounds at day 10 & 20, settles at day 30 (SIGNED/FAILED), and handles missing player safely", () => {
  const ext = GM.Extensions;
  const ctx = GM.Setup.createNewGameContext({ userTeamId: "LG", year: 2025, seed: 44 });
  ctx.currentYear = 2025;
  ctx.currentDate = "2025-11-05";
  const lg = ctx.getTeam("LG");
  const star = makePostingStar(ctx, "LG", { ovr: 95 });
  const budgetBefore = lg.budget;

  const st = ext.startMLBPosting(ctx, "LG", star.id);
  const initialBid = st.posting.currentBidM;

  // Day 10 -> round 1
  ctx.currentDate = "2025-11-15";
  const ev10 = ext.advanceActivePostings(ctx);
  assert(ev10.some((e) => e.type === "MLB_POSTING_UPDATE"), "Day 10 should emit MLB_POSTING_UPDATE");
  assert(st.posting.round === 1 && st.posting.currentBidM >= initialBid, "Round 1 must advance");

  // Day 20 -> round 2
  ctx.currentDate = "2025-11-25";
  const ev20 = ext.advanceActivePostings(ctx);
  assert(ev20.some((e) => e.type === "MLB_POSTING_UPDATE"), "Day 20 should emit MLB_POSTING_UPDATE");
  assert(st.posting.round === 2, "Round 2 must advance");

  // Day 30 -> settle
  ctx.currentDate = "2025-12-05";
  const ev30 = ext.advanceActivePostings(ctx);
  assert(ev30.length === 1 && (ev30[0].type === "MLB_POSTING_SIGNED" || ev30[0].type === "MLB_POSTING_FAILED"), "Day 30 must settle posting");
  assert(ctx.activePostings.length === 0, "activePostings must be cleared after settlement");
  if (ev30[0].type === "MLB_POSTING_SIGNED") {
    assert(star.status === "MLB_POSTED", "Signed star must be MLB_POSTED");
    assert(lg.budget > budgetBefore, "Team budget must receive posting fee share");
    assert(ctx.postingHistory.length === 1 && Array.isArray(ctx.postingHistory[0].mlbSeasons), "postingHistory must include mlbSeasons array");
  } else {
    assert(star.postingRejectedYear === 2025 && star.morale === 64, "Failed posting must keep player with morale -6");
  }

  // Missing player safety (CANCELLED)
  ctx.activePostings.push({
    id: "POST_GHOST",
    year: 2025,
    teamId: "LG",
    teamName: lg.name,
    playerId: "NON_EXISTENT_ID",
    playerName: "유령",
    startDate: "2025-11-01",
    deadlineDate: "2025-12-01",
    status: "BIDDING",
    round: 2,
    suitors: [{ team: "LA 다저스", bidM: 30, maxM: 35 }],
    leadingTeam: "LA 다저스",
    currentBidM: 30,
    log: []
  });
  const evGhost = ext.advanceActivePostings(ctx);
  assert(ctx.activePostings.length === 0, "Orphan posting must be cleaned up safely without throwing");
  assert(Array.isArray(evGhost), "Must return array safely");
});

test("5. updateMLBAlumniSeasons generates deterministic batter/pitcher summaries and is idempotent per year", () => {
  const ext = GM.Extensions;
  const ctx = GM.Setup.createNewGameContext({ userTeamId: "LG", year: 2026, seed: 55 });
  ctx.currentYear = 2026;
  ctx.postingHistory = [
    { year: 2025, teamId: "LG", teamName: "서울 쌍둥이즈", playerId: "p_bat", playerName: "김거포", pos: "CF", type: "batter", trueOvr: 93, mlbTeam: "샌프란시스코 자이언츠", mlbContractTotalM: 65, postingFeeEok: 145.5, mlbSeasons: [] },
    { year: 2025, teamId: "KIA", teamName: "광주 고양이즈", playerId: "p_pit", playerName: "박에이스", pos: "SP", type: "pitcher", trueOvr: 92, mlbTeam: "LA 다저스", mlbContractTotalM: 58, postingFeeEok: 131.0, mlbSeasons: [] }
  ];

  const r1 = ext.updateMLBAlumniSeasons(ctx, 2026);
  assert(r1.length === 2, `Expected 2 alumni updates, got ${r1.length}`);
  assert(ctx.postingHistory[0].mlbSeasons.length === 1 && ctx.postingHistory[0].mlbSeasons[0].year === 2026, "Batter alumni season recorded");
  assert(ctx.postingHistory[1].mlbSeasons.length === 1 && ctx.postingHistory[1].mlbSeasons[0].year === 2026, "Pitcher alumni season recorded");

  // Idempotent on second call in same year
  const r2 = ext.updateMLBAlumniSeasons(ctx, 2026);
  assert(r2.length === 0 && ctx.postingHistory[0].mlbSeasons.length === 1, "Second call in same year must be a no-op");
});

test("6. gm-setup.js advanceDays wires daily stadium project completion, 30-day MLB posting, and year-rollover alumni/forceSettle", () => {
  const ext = GM.Extensions;
  const ctx = GM.Setup.createNewGameContext({ userTeamId: "LG", year: 2025, seed: 66, startDate: "2025-11-05" });
  const lg = ctx.getTeam("LG");
  lg.budget = 5000000;

  // 1) Start HYBRID_TURF_LED and advance across its endDate (manually place endDate 3 days ahead to test advanceDays daily hook)
  const spRes = ext.startStadiumProject(ctx, "LG", "HYBRID_TURF_LED");
  assert(spRes.ok === true, "Start stadium project");
  lg.stadiumProjects.active.endDate = "2025-11-08";

  // 2) Start MLB posting on 2025-11-05 -> 30-day deadline 2025-12-05
  const star = makePostingStar(ctx, "LG", { ovr: 94 });
  const pRes = ext.startMLBPosting(ctx, "LG", star.id);
  assert(pRes.ok === true, "Start MLB posting");

  const adv1 = GM.Setup.advanceDays(ctx, 31);
  const evTypes = (adv1.dailyEvents || []).map((e) => e.type);
  assert(evTypes.includes("STADIUM_PROJECT_COMPLETED"), `Expected STADIUM_PROJECT_COMPLETED in dailyEvents, got ${evTypes.join(",")}`);
  assert(evTypes.includes("MLB_POSTING_UPDATE"), `Expected MLB_POSTING_UPDATE in dailyEvents, got ${evTypes.join(",")}`);
  assert(
    evTypes.includes("MLB_POSTING_SIGNED") || evTypes.includes("MLB_POSTING_FAILED"),
    `Expected MLB_POSTING_SIGNED/FAILED in dailyEvents, got ${evTypes.join(",")}`
  );
  assert(lg.stadiumProjects.active === null && lg.stadiumProjects.completed.includes("HYBRID_TURF_LED"), "Stadium project completed via advanceDays");
  assert(ctx.activePostings.length === 0, "MLB posting settled via advanceDays");

  // 3) Year rollover: open posting force-settled + alumni season updated for prior year (2025 -> 2026 rollover updates 2025 alumni posted in 2024)
  ctx.postingHistory.push({
    year: 2024,
    teamId: "LG",
    teamName: lg.name,
    playerId: "p_alumni_2024",
    playerName: "이해외",
    pos: "SS",
    type: "batter",
    trueOvr: 92,
    mlbTeam: "샌디에이고 파드리스",
    mlbContractTotalM: 50,
    postingFeeEok: 120.0,
    mlbSeasons: []
  });
  ctx.currentDate = "2025-12-30";
  // Queue an open active posting to verify year-rollover forceSettle clears it
  ctx.activePostings.push({
    id: "POST_ROLLOVER_TEST",
    year: 2025,
    teamId: "LG",
    teamName: lg.name,
    playerId: "NON_EXISTENT_ROLLOVER",
    playerName: "연말정산",
    startDate: "2025-12-10",
    deadlineDate: "2026-01-09",
    status: "BIDDING",
    round: 1,
    suitors: [{ team: "LA 다저스", bidM: 35, maxM: 40 }],
    leadingTeam: "LA 다저스",
    currentBidM: 35,
    log: []
  });
  GM.Setup.advanceDays(ctx, 3); // crosses 2025-12-31 -> 2026-01-01
  assert(ctx.activePostings.length === 0, "Year rollover must force-settle open activePostings");
  const alumni = ctx.postingHistory.find((h) => h.playerId === "p_alumni_2024");
  assert(alumni && alumni.mlbSeasons.some((s) => s.year === 2025), "Year rollover must record completed year MLB alumni season");
});

test("7. 포스팅 이적료는 $1M=13.5억과 누진율 20/17.5/15%로 계산한다", () => {
  const ext = GM.Extensions;
  assert(typeof ext.calcPostingFeeManwon === "function", "calcPostingFeeManwon must be exported for fee verification");
  assert(ext.calcPostingFeeManwon(15) === 405000, "$15M 수수료 $3M은 40.5억이어야 함");
  assert(ext.calcPostingFeeManwon(50) === 1265600, "$50M 수수료 $9.375M은 126.56억이어야 함");
  assert(ext.calcPostingFeeManwon(65) === 1569400, "$65M 수수료 $11.625M은 156.94억이어야 함");
});

test("8. 포스팅 진출은 팬심을 4 낮추고 이적료의 40%를 예산에 반영한다 (v1·v2)", () => {
  const ext = GM.Extensions;
  const ctx = GM.Setup.createNewGameContext({ userTeamId: "LG", year: 2025, seed: 55 });
  ctx.currentYear = 2025;
  ctx.currentDate = "2025-11-05";
  const lg = ctx.getTeam("LG");
  const star = makePostingStar(ctx, "LG", { ovr: 95 });
  lg.fanRatio = 60;
  const budgetBefore = lg.budget;
  const res = ext.executeMLBPosting(ctx, "LG", star.id, "APPROVE");
  assert(res.ok && res.postingRecord, "v1 포스팅 승인이 성공해야 함");
  const expectedFee = ext.calcPostingFeeManwon(res.postingRecord.mlbContractTotalM);
  assert(res.postingRecord.postingFeeManwon === expectedFee, "v1도 동일한 수수료 계산식을 사용해야 함");
  assert(lg.fanRatio === 56, `v1 팬심은 60→56이어야 함: ${lg.fanRatio}`);
  assert(lg.budget === budgetBefore + Math.round(expectedFee * 0.4), "v1 예산 반영은 수수료의 40%여야 함");

  // v2는 결정론 서명 롤이 성공하는 선수 ID를 찾아 동일 규칙을 검증한다.
  const ctx2 = GM.Setup.createNewGameContext({ userTeamId: "LG", year: 2025, seed: 56 });
  ctx2.currentYear = 2025;
  ctx2.currentDate = "2025-12-05";
  const lg2 = ctx2.getTeam("LG");
  const star2 = makePostingStar(ctx2, "LG", { ovr: 95 });
  lg2.fanRatio = 60;
  const budgetBefore2 = lg2.budget;
  let signed = null;
  for (let i = 0; i < 20 && !signed; i++) {
    star2.id = `POST_FAN_${i}`;
    star2.postingRejectedYear = null;
    const out = ext.settleMLBPosting(ctx2, {
      year: 2025, teamId: "LG", teamName: lg2.name, playerId: star2.id,
      playerName: star2.name, pos: star2.pos, type: star2.type, trueOvr: 95,
      currentBidM: 65, leadingTeam: "LA 다저스", suitors: [{ team: "LA 다저스", bidM: 65, maxM: 65 }]
    });
    if (out.outcome === "SIGNED") signed = out;
  }
  assert(signed && signed.record, "v2 포스팅 타결 사례를 찾아야 함");
  assert(signed.record.postingFeeManwon === ext.calcPostingFeeManwon(65), "v2도 동일한 수수료 계산식을 사용해야 함");
  assert(lg2.fanRatio === 56, `v2 팬심은 60→56이어야 함: ${lg2.fanRatio}`);
  assert(lg2.budget === budgetBefore2 + Math.round(ext.calcPostingFeeManwon(65) * 0.4), "v2 예산 반영은 수수료의 40%여야 함");
});

console.log(`\nSummary: ${passed}/${passed + failed} passed`);
if (failed > 0) process.exit(1);
