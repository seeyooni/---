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

console.log(`\nSummary: ${passed}/${passed + failed} passed`);
if (failed > 0) process.exit(1);
