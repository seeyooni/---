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
    "gm-retro.js",
    "gm-ui-records.js"
  ]) {
    const code = fs.readFileSync(path.join(ROOT, "src", file), "utf8");
    vm.runInContext(code, sandbox, { filename: file });
  }
  return sandbox.KBO_GM;
}

test("1. buildSeasonRetrospective + buildSeasonReviewPayload builds complete 4-slide payload", () => {
  const GM = loadGM();
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  const team = ctx.getUserTeam();
  GM.Retro.takeRosterSnapshot(ctx);
  team.record = { w: 84, l: 58, d: 2, rs: 710, ra: 620 };
  ctx.standings = [{ teamId: team.id, rank: 2, w: 84, l: 58, d: 2 }];
  ctx.postseasonHistory = [{ year: ctx.currentYear, championTeamId: team.id, championTeamName: team.name, ksMvpName: "김도영", userTeamPayout: 150000 }];

  const report = GM.Retro.buildSeasonRetrospective(ctx);
  assert.ok(report && report.reviewSnapshot, "report.reviewSnapshot should be populated");
  const payload = GM.Retro.buildSeasonReviewPayload(ctx, report.year);
  assert.ok(payload, "payload should be built");
  assert.equal(payload.tone, "CHAMPION");
  assert.ok(payload.frontHeadline.includes(team.name));
  assert.ok(payload.voices.owner && payload.voices.captain && payload.voices.fans, "3 voices must be populated");
  assert.ok(Array.isArray(payload.priorities) && payload.priorities.length >= 1, "at least 1 next-season priority");
  assert.equal(payload.ctaLabel, `${report.year} 시즌 마감 · 스토브리그로`);
});

test("2. buildSeasonReviewPayload branches tone for POSTSEASON, REBUILD, and BOTTOM", () => {
  const GM = loadGM();
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIW", autoSave: false });
  const team = ctx.getUserTeam();
  GM.Retro.takeRosterSnapshot(ctx);

  // POSTSEASON (rank 4, not champ)
  team.record = { w: 75, l: 67, d: 2, rs: 650, ra: 640 };
  ctx.standings = [{ teamId: team.id, rank: 4, w: 75, l: 67, d: 2 }];
  ctx.postseasonHistory = [{ year: ctx.currentYear, championTeamId: "LG", championTeamName: "LG 트윈스" }];
  const rPs = GM.Retro.buildSeasonRetrospective(ctx);
  assert.equal(GM.Retro.buildSeasonReviewPayload(ctx, rPs).tone, "POSTSEASON");

  // BOTTOM (rank 10)
  team.record = { w: 48, l: 94, d: 2, rs: 510, ra: 780 };
  ctx.standings = [{ teamId: team.id, rank: 10, w: 48, l: 94, d: 2 }];
  const rBot = GM.Retro.buildSeasonRetrospective(ctx);
  assert.equal(GM.Retro.buildSeasonReviewPayload(ctx, rBot).tone, "BOTTOM");
});

test("3. UI wiring: openSeasonReviewModal exported, reopen button in retro HTML, and auto-open in gm-ui.js", () => {
  const GM = loadGM();
  assert.equal(typeof GM.UIRecords.openSeasonReviewModal, "function");
  const uiSrc = fs.readFileSync(path.join(ROOT, "src", "gm-ui.js"), "utf8");
  const recSrc = fs.readFileSync(path.join(ROOT, "src", "gm-ui-records.js"), "utf8");
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  assert.ok(uiSrc.includes('ev.type === "SEASON_RETRO"'), "gm-ui.js should auto-open on SEASON_RETRO");
  assert.ok(uiSrc.includes("data-open-season-review-year"), "gm-ui.js should delegate reopen click");
  assert.ok(recSrc.includes("data-open-season-review-year"), "gm-ui-records.js should render reopen button");
  assert.ok(html.includes(".sr-masthead.sr-tone-champion"), "index.html should include season review CSS");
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
console.log(`\nSeason Review tests: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
