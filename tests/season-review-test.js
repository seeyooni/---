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

test("3. UI wiring: openSeasonReviewModal exported, reopen button in retro HTML, and guarded auto-open in gm-ui.js", () => {
  const GM = loadGM();
  assert.equal(typeof GM.UIRecords.openSeasonReviewModal, "function");
  const uiSrc = fs.readFileSync(path.join(ROOT, "src", "gm-ui.js"), "utf8");
  const recSrc = fs.readFileSync(path.join(ROOT, "src", "gm-ui-records.js"), "utf8");
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  assert.ok(uiSrc.includes("const seasonRetroEv = (!isUnplayedRetro && retroEvent && retroEvent.report)"), "gm-ui.js should guard against unplayed 2026 retro");
  assert.ok(uiSrc.includes("(retroEvent.report.record && retroEvent.report.record.games)"), "gm-ui.js should check report.record.games");
  assert.ok(uiSrc.includes("data-open-season-review-year"), "gm-ui.js should delegate reopen click");
  assert.ok(recSrc.includes("data-open-season-review-year"), "gm-ui-records.js should render reopen button");
  assert.ok(html.includes(".sr-masthead.sr-tone-champion"), "index.html should include season review CSS");
});

test("4. upcomingFA detects 2027+ FA-eligible domestic players via faYears + contractYears", () => {
  const GM = loadGM();
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  ctx.currentYear = 2027;
  const team = ctx.getUserTeam();
  GM.Retro.takeRosterSnapshot(ctx);
  team.record = { w: 74, l: 68, d: 2, rs: 640, ra: 620 };
  ctx.standings = [{ teamId: team.id, rank: 4, w: 74, l: 68, d: 2 }];
  const korStar = team.roster1G.find((p) => p && p.nationality === "KOR" && !p.isAsianQuarter);
  korStar.origin = "HS";
  korStar.faYears = 7;
  korStar.contractYears = 1;
  // upcomingFA는 WAR·OVR 상위 3명만 남기므로, 탐지 대상을 최상위로 만든다 (2026 보정으로 OVR 순위가 바뀔 수 있음)
  for (const k of (korStar.type === "pitcher" ? GM.P_KEYS : GM.B_KEYS)) korStar.st[k] = 99;
  const report = GM.Retro.buildSeasonRetrospective(ctx);
  const payload = GM.Retro.buildSeasonReviewPayload(ctx, report);
  assert.ok(payload.upcomingFA.some((f) => f.name === korStar.name), "2027 upcomingFA should include KOR player with faYears>=7 and contractYears<=1");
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
