import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

function loadGM() {
  const sandbox = { window: {}, globalThis: null, console };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  for (const file of [
    "gm-schema.js",
    "gm-match-sim.js",
    "gm-weekly-sim.js",
    "gm-draft.js",
    "gm-offseason.js",
    "gm-spring-camp.js",
    "gm-extensions.js",
    "gm-national-team.js",
    "gm-setup.js",
    "gm-economy.js",
    "gm-frontoffice.js",
    "gm-dept-heads.js",
    "gm-retro.js"
  ]) {
    const code = fs.readFileSync(path.join(ROOT, "src", file), "utf8");
    vm.runInContext(code, sandbox, { filename: file });
  }
  return sandbox.KBO_GM;
}

test("1. recommendedPlanForRank & buildThreeYearPlanSpec map 2026 rank tiers correctly", () => {
  const GM = loadGM();
  assert.equal(GM.Setup.recommendedPlanForRank(1), "WIN_NOW");
  assert.equal(GM.Setup.recommendedPlanForRank(3), "WIN_NOW");
  assert.equal(GM.Setup.recommendedPlanForRank(4), "CONTEND");
  assert.equal(GM.Setup.recommendedPlanForRank(7), "CONTEND");
  assert.equal(GM.Setup.recommendedPlanForRank(8), "REBUILD");
  assert.equal(GM.Setup.recommendedPlanForRank(10), "REBUILD");

  const topRebuild = GM.Setup.buildThreeYearPlanSpec("REBUILD", 1, 2027);
  assert.deepEqual([...topRebuild.yearlyTargetRanks], [7, 5, 4]);
  assert.equal(topRebuild.trustDelta, -10);
  assert.equal(topRebuild.fanDelta, -8);
  assert.equal(topRebuild.archetype, "REBUILDING");

  const lowWinNow = GM.Setup.buildThreeYearPlanSpec("WIN_NOW", 10, 2027);
  assert.deepEqual([...lowWinNow.yearlyTargetRanks], [5, 3, 2]);
  assert.equal(lowWinNow.budgetBonus, 200000);
  assert.equal(lowWinNow.fanDelta, 6);
  assert.equal(lowWinNow.archetype, "PRESTIGE");
});

test("2. createGameContextSync applies explicit gmPlan effects & 1st-year expectation", () => {
  const GM = loadGM();
  const baseKiw = GM.Setup.createGameContextSync({ userTeamId: "KIW", autoSave: false });
  const boldKiw = GM.Setup.createGameContextSync({ userTeamId: "KIW", gmPlan: "WIN_NOW", autoSave: false });

  const baseTeam = baseKiw.getUserTeam();
  const boldTeam = boldKiw.getUserTeam();
  assert.equal(boldKiw.gmPlan.code, "WIN_NOW");
  assert.equal(boldKiw.gmPlan.startYear, 2027);
  assert.equal(boldKiw.gmPlan.endYear, 2029);
  assert.equal(boldTeam.ownerExpectation.targetRank, 5);
  assert.equal(boldTeam.ownerExpectation.archetype, "PRESTIGE");
  assert.equal(boldTeam.budget - baseTeam.budget, 200000, "KIW WIN_NOW should grant +20억 budget bonus");
  assert.equal(boldTeam.fanRatio - baseTeam.fanRatio, 6, "KIW WIN_NOW should grant +6 fanRatio");

  const baseSam = GM.Setup.createGameContextSync({ userTeamId: "SAM", autoSave: false });
  const rebSam = GM.Setup.createGameContextSync({ userTeamId: "SAM", gmPlan: "REBUILD", autoSave: false });
  assert.equal(rebSam.getUserTeam().ownerExpectation.targetRank, 7);
  assert.equal(rebSam.getUserTeam().ownerExpectation.archetype, "REBUILDING");
  assert.equal(rebSam.getUserTeam().ownerTrust - baseSam.getUserTeam().ownerTrust, -10);
});

test("3. setupOwnerExpectations keeps 3-year plan targets across 2028 and 2029", () => {
  const GM = loadGM();
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "LOT", gmPlan: "RETOOL", autoSave: false });
  // LOT is 2026 7th (MID) -> RETOOL targets: [6, 5, 4]
  assert.deepEqual([...ctx.gmPlan.yearlyTargetRanks], [6, 5, 4]);

  ctx.currentYear = 2028;
  GM.SpringCamp.setupOwnerExpectations(ctx);
  assert.equal(ctx.getUserTeam().ownerExpectation.targetRank, 5);
  assert.ok(ctx.getUserTeam().ownerExpectation.goalTitle.includes("리툴링 2/3년 차"));

  ctx.currentYear = 2029;
  GM.SpringCamp.setupOwnerExpectations(ctx);
  assert.equal(ctx.getUserTeam().ownerExpectation.targetRank, 4);
  assert.ok(ctx.getUserTeam().ownerExpectation.goalTitle.includes("리툴링 3/3년 차"));
});

test("4. Season review payload includes planProgress and UI wiring exists", () => {
  const GM = loadGM();
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "HAN", gmPlan: "REBUILD", autoSave: false });
  ctx.currentYear = 2027;
  const team = ctx.getUserTeam();
  GM.Retro.takeRosterSnapshot(ctx);
  team.record = { w: 66, l: 76, d: 2, rs: 600, ra: 650 };
  ctx.standings = [{ teamId: team.id, rank: 8, w: 66, l: 76, d: 2 }];
  const report = GM.Retro.buildSeasonRetrospective(ctx);
  const payload = GM.Retro.buildSeasonReviewPayload(ctx, report);
  assert.ok(payload.planProgress, "planProgress should be populated for 2027");
  assert.equal(payload.planProgress.label, "리빌딩");
  assert.equal(payload.planProgress.yearIndex, 1);
  assert.equal(payload.planProgress.targetRank, 9);
  assert.equal(payload.planProgress.achieved, true);

  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const uiSrc = fs.readFileSync(path.join(ROOT, "src", "gm-ui.js"), "utf8");
  assert.ok(html.includes('id="createPlanGroup"'), "index.html should have #createPlanGroup");
  assert.ok(uiSrc.includes('closest("[data-create-plan]")'), "gm-ui.js should handle plan button click");
});

test("5. Owner maximizes trust in appointed GM for FA/big contracts and manager hire", () => {
  const GM = loadGM();
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIW", gmPlan: "REBUILD", autoSave: false });
  const team = ctx.getUserTeam();
  // Even with REBUILD archetype and huge 120억 FA contract, normal trust (>=20) is always approved
  team.ownerTrust = 35;
  const bigFa = GM.DeptHeads.ownerApproval(ctx, "BIG_CONTRACT", 1200000);
  assert.equal(bigFa.ok, true, "Appointed GM with trust >= 20 should get full owner approval on FA deals");
  const mgr = GM.DeptHeads.ownerApproval(ctx, "MANAGER_HIRE");
  assert.equal(mgr.nominated, false, "Appointed GM with trust >= 30 should not be overridden on manager hire");
});

test("6. WIN_NOW budgetBonus is preserved once on 2027 start-year budget reset", () => {
  const GM = loadGM();
  // 두 컨텍스트의 로스터·연봉 난수를 동일하게 고정해야 예산 차이를 플랜 효과로만 비교할 수 있다.
  const seededRng = (seed) => {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), a | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  const baseCtx = GM.Setup.createGameContextSync({ userTeamId: "KIW", gmPlan: "REBUILD", autoSave: false, rng: seededRng(2027) });
  const boldCtx = GM.Setup.createGameContextSync({ userTeamId: "KIW", gmPlan: "WIN_NOW", autoSave: false, rng: seededRng(2027) });
  baseCtx.currentYear = 2027;
  boldCtx.currentYear = 2027;
  GM.SpringCamp.setupOwnerExpectations(baseCtx);
  GM.SpringCamp.setupOwnerExpectations(boldCtx);
  assert.ok(
    boldCtx.getUserTeam().budget >= baseCtx.getUserTeam().budget + 200000,
    "KIW WIN_NOW +20억 bonus should survive 2027-01-01 budget reset"
  );
  assert.equal(boldCtx.gmPlan._bonusAppliedOnStartYear, true);
});

let passed = 0;
let failed = 0;
for (const t of tests) {
  try {
    t.fn();
    passed += 1;
    console.log(`PASS: ${t.name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL: ${t.name}`);
    console.error(err);
  }
}
console.log(`\nGM 3-Year Plan tests: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
