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

test("1. index.html loads 26 gm-*.js modules with 5 UI submodules immediately before gm-ui.js", () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const scripts = [...html.matchAll(/<script src="src\/(gm-[a-z0-9-]+\.js)"><\/script>/g)].map((m) => m[1]);
  assert.equal(scripts.length, 26, `expected 26 script tags, got ${scripts.length}`);
  assert.deepEqual(scripts.slice(-6), [
    "gm-ui-records.js",
    "gm-ui-career.js",
    "gm-ui-facilities.js",
    "gm-ui-market.js",
    "gm-ui-offseason.js",
    "gm-ui.js"
  ]);
});

test("2. UI submodules register KBO_GM.UIRecords, UICareer, UIFacilities, UIMarket, UIOffseason cleanly in VM without DOM", () => {
  const sandbox = { window: {}, globalThis: null, console };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
  sandbox.KBO_GM = {};
  vm.createContext(sandbox);
  for (const file of [
    "gm-ui-records.js",
    "gm-ui-career.js",
    "gm-ui-facilities.js",
    "gm-ui-market.js",
    "gm-ui-offseason.js"
  ]) {
    const code = fs.readFileSync(path.join(ROOT, "src", file), "utf8");
    vm.runInContext(code, sandbox, { filename: file });
  }
  assert.equal(typeof sandbox.KBO_GM.UIRecords, "object");
  assert.equal(typeof sandbox.KBO_GM.UICareer, "object");
  assert.equal(typeof sandbox.KBO_GM.UIFacilities, "object");
  assert.equal(typeof sandbox.KBO_GM.UIMarket, "object");
  assert.equal(typeof sandbox.KBO_GM.UIOffseason, "object");
});

test("3. build.mjs and sync-tests.mjs guard for missing script tags", () => {
  const buildSrc = fs.readFileSync(path.join(ROOT, "tools", "build.mjs"), "utf8");
  const syncSrc = fs.readFileSync(path.join(ROOT, "tools", "sync-tests.mjs"), "utf8");
  assert.ok(buildSrc.includes("count === 0"), "tools/build.mjs should check count === 0");
  assert.ok(syncSrc.includes("count === 0"), "tools/sync-tests.mjs should check count === 0");
});

test("4. KBO_GM.UICareer exports all Career & National Team UI methods", () => {
  const sandbox = { window: {}, globalThis: null, console };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
  sandbox.KBO_GM = {};
  vm.createContext(sandbox);
  const code = fs.readFileSync(path.join(ROOT, "src", "gm-ui-career.js"), "utf8");
  vm.runInContext(code, sandbox, { filename: "gm-ui-career.js" });
  const expected = [
    "hasCareerPendingDecision",
    "guardCareerMutation",
    "showInaugurationMoment",
    "onTeamSwitchedUI",
    "careerVerdictPayload",
    "renderCareerGlobalBar",
    "hasNationalTeamPendingCallup",
    "renderNationalTeamGlobalBar",
    "openNationalTeamCallupModal",
    "openNationalTeamResultModal",
    "findUpcomingMajorCallupNoticeDays",
    "renderCareerNoticeBanner",
    "renderCareerPanel"
  ];
  for (const fn of expected) {
    assert.equal(typeof sandbox.KBO_GM.UICareer[fn], "function", `UICareer.${fn} should be a function`);
  }
});

test("5. KBO_GM.UIRecords exports Records, Season Retro, Honor Banner, and Hall of Fame methods", () => {
  const sandbox = { window: {}, globalThis: null, console };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
  sandbox.KBO_GM = {};
  vm.createContext(sandbox);
  const code = fs.readFileSync(path.join(ROOT, "src", "gm-ui-records.js"), "utf8");
  vm.runInContext(code, sandbox, { filename: "gm-ui-records.js" });
  const expected = [
    "renderHonorNoticeBanner",
    "renderSeasonRetroHtml",
    "renderRecordsTab",
    "renderHallOfFameSubtab",
    "renderRivalryAllStarSubtab",
    "openAllStarModal"
  ];
  for (const fn of expected) {
    assert.equal(typeof sandbox.KBO_GM.UIRecords[fn], "function", `UIRecords.${fn} should be a function`);
  }
  const uiSrc = fs.readFileSync(path.join(ROOT, "src", "gm-ui.js"), "utf8");
  assert.ok(
    uiSrc.includes('ALLSTAR_GAME: { tab: "records", sub: "rivalryAllStar" }'),
    "ECHO_TARGET.ALLSTAR_GAME must use sub: 'rivalryAllStar'"
  );
});

test("6. KBO_GM.UIFacilities exports Facilities, Manager, and DeptHeads UI methods", () => {
  const sandbox = { window: {}, globalThis: null, console };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
  sandbox.KBO_GM = {};
  vm.createContext(sandbox);
  const code = fs.readFileSync(path.join(ROOT, "src", "gm-ui-facilities.js"), "utf8");
  vm.runInContext(code, sandbox, { filename: "gm-ui-facilities.js" });
  const expected = [
    "renderFacilitiesTab",
    "renderManagerTab",
    "renderDeptHeadsPanel"
  ];
  for (const fn of expected) {
    assert.equal(typeof sandbox.KBO_GM.UIFacilities[fn], "function", `UIFacilities.${fn} should be a function`);
  }
});

test("7. Facilities UI renders Stadium Large Projects and Park Factor 3-axis gauge, and gm-ui.js handles data-start-stadium-project", () => {
  const facSrc = fs.readFileSync(path.join(ROOT, "src", "gm-ui-facilities.js"), "utf8");
  const uiSrc = fs.readFileSync(path.join(ROOT, "src", "gm-ui.js"), "utf8");
  assert.ok(facSrc.includes("park-factor-bars"), "gm-ui-facilities.js should render .park-factor-bars");
  assert.ok(facSrc.includes("data-start-stadium-project"), "gm-ui-facilities.js should render data-start-stadium-project buttons");
  assert.ok(facSrc.includes("stadium-proj-progress"), "gm-ui-facilities.js should render .stadium-proj-progress bar");
  assert.ok(uiSrc.includes("data-start-stadium-project"), "gm-ui.js should handle [data-start-stadium-project] click");
  assert.ok(uiSrc.includes("startStadiumProject"), "gm-ui.js should call GM.Extensions.startStadiumProject");
});

test("8. MLB Posting v2 UI, Alumni archive, data-start-mlb-posting handler, and ECHO_TARGET deep-links", () => {
  const marketSrc = fs.readFileSync(path.join(ROOT, "src", "gm-ui-market.js"), "utf8");
  const uiSrc = fs.readFileSync(path.join(ROOT, "src", "gm-ui.js"), "utf8");
  assert.ok(marketSrc.includes("posting-bid-board"), "gm-ui-market.js should render .posting-bid-board");
  assert.ok(marketSrc.includes("posting-alumni-grid"), "gm-ui-market.js should render .posting-alumni-grid");
  assert.ok(uiSrc.includes("data-start-mlb-posting"), "gm-ui.js should handle [data-start-mlb-posting]");
  assert.ok(uiSrc.includes("startMLBPosting"), "gm-ui.js should call GM.Extensions.startMLBPosting");
  assert.ok(
    uiSrc.includes('STADIUM_PROJECT_COMPLETED: { tab: "facilities" }'),
    "ECHO_TARGET.STADIUM_PROJECT_COMPLETED must target facilities"
  );
  assert.ok(
    uiSrc.includes('MLB_POSTING_SIGNED: { tab: "offseason", sub: "posting" }'),
    "ECHO_TARGET.MLB_POSTING_SIGNED must use sub: 'posting'"
  );
  assert.ok(
    uiSrc.includes('MLB_POSTING_FAILED: { tab: "offseason", sub: "posting" }'),
    "ECHO_TARGET.MLB_POSTING_FAILED must use sub: 'posting'"
  );
  assert.ok(
    uiSrc.includes('MLB_POSTING_UPDATE: { tab: "offseason", sub: "posting" }'),
    "ECHO_TARGET.MLB_POSTING_UPDATE must use sub: 'posting'"
  );
});

test("9. TDL global bar, trade-room ticker, blockbuster FX, summary modal, and ECHO_TARGET deep-links", () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const marketSrc = fs.readFileSync(path.join(ROOT, "src", "gm-ui-market.js"), "utf8");
  const uiSrc = fs.readFileSync(path.join(ROOT, "src", "gm-ui.js"), "utf8");
  assert.ok(html.includes('id="tdlGlobalBar"'), "index.html must include #tdlGlobalBar");
  assert.ok(uiSrc.includes("function renderTDLGlobalBar"), "gm-ui.js must define renderTDLGlobalBar");
  assert.ok(uiSrc.includes("function openTDLSummaryModal"), "gm-ui.js must define openTDLSummaryModal");
  assert.ok(marketSrc.includes("tdl-ticker"), "gm-ui-market.js must render .tdl-ticker");
  assert.ok(uiSrc.includes('TDL_BIG_DEAL: { tab: "trade" }'), 'ECHO_TARGET.TDL_BIG_DEAL must target { tab: "trade" }');
  assert.ok(uiSrc.includes('TDL_URGENT_OFFER: { tab: "trade" }'), 'ECHO_TARGET.TDL_URGENT_OFFER must target { tab: "trade" }');
  assert.ok(uiSrc.includes('TDL_SUMMARY: { tab: "trade" }'), 'ECHO_TARGET.TDL_SUMMARY must target { tab: "trade" }');
});

test("10. Foreign scouting v2 UI: adaptation bar, medical hold card, pool medical risk, FX & ECHO_TARGET deep-links", () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const marketSrc = fs.readFileSync(path.join(ROOT, "src", "gm-ui-market.js"), "utf8");
  const uiSrc = fs.readFileSync(path.join(ROOT, "src", "gm-ui.js"), "utf8");
  assert.ok(html.includes(".foreign-adapt-bar"), "index.html must include .foreign-adapt-bar CSS");
  assert.ok(html.includes(".foreign-med-card"), "index.html must include .foreign-med-card CSS");
  assert.ok(marketSrc.includes("foreign-adapt-bar"), "gm-ui-market.js must render .foreign-adapt-bar");
  assert.ok(marketSrc.includes("foreign-med-card"), "gm-ui-market.js must render .foreign-med-card");
  assert.ok(marketSrc.includes("data-foreign-medical-decision"), "gm-ui-market.js must render data-foreign-medical-decision");
  assert.ok(uiSrc.includes("data-foreign-medical-decision"), "gm-ui.js must handle data-foreign-medical-decision");
  assert.ok(marketSrc.includes("getForeignMedicalRisk"), "gm-ui-market.js must call getForeignMedicalRisk");
  assert.ok(
    uiSrc.includes('FOREIGN_ADAPTED: { tab: "scouting", sub: "foreign" }'),
    'ECHO_TARGET.FOREIGN_ADAPTED must target { tab: "scouting", sub: "foreign" }'
  );
  assert.ok(
    uiSrc.includes('FOREIGN_REPLACE_PRESSURE: { tab: "scouting", sub: "foreign" }'),
    'ECHO_TARGET.FOREIGN_REPLACE_PRESSURE must target { tab: "scouting", sub: "foreign" }'
  );
  assert.ok(
    uiSrc.includes('FOREIGN_MEDICAL_FAILED: { tab: "scouting", sub: "foreign" }'),
    'ECHO_TARGET.FOREIGN_MEDICAL_FAILED must target { tab: "scouting", sub: "foreign" }'
  );
});

test("11. KBO_GM.UIMarket exports all 13 market renderer and helper methods cleanly in VM without DOM", () => {
  const sandbox = { window: {}, globalThis: null, console };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
  sandbox.KBO_GM = {};
  vm.createContext(sandbox);
  const code = fs.readFileSync(path.join(ROOT, "src", "gm-ui-market.js"), "utf8");
  vm.runInContext(code, sandbox, { filename: "gm-ui-market.js" });
  const expected = [
    "renderPostingSubPanel",
    "faWindowOpenNow",
    "readIncentiveClauses",
    "mountIncentiveClauseBuilder",
    "renderFAProposalEval",
    "renderFASubPanel",
    "foreignReportSummary",
    "addDaysISO",
    "applyNpbScoutProgress",
    "resolveForeignScoutRequests",
    "renderForeignSubPanel",
    "renderTradeSubPanel",
    "renderOverseasBox"
  ];
  for (const fn of expected) {
    assert.equal(typeof sandbox.KBO_GM.UIMarket[fn], "function", `UIMarket.${fn} should be a function`);
  }
});

test("12. KBO_GM.UIOffseason exports all 12 draft/salary/camp methods cleanly in VM and UIBridge exposes all 12 new helpers", () => {
  const sandbox = { window: {}, globalThis: null, console };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
  sandbox.KBO_GM = {};
  vm.createContext(sandbox);
  const offCode = fs.readFileSync(path.join(ROOT, "src", "gm-ui-offseason.js"), "utf8");
  vm.runInContext(offCode, sandbox, { filename: "gm-ui-offseason.js" });
  const expected = [
    "renderYouthViewingBoxHtml",
    "getUserEstOverallPick",
    "formatDraftAvailBadge",
    "formatDraftValueBadge",
    "renderMyDraftBoardHtml",
    "renderDraftPoolTableHtml",
    "renderDraftMyPicksLogHtml",
    "renderDraftSubPanel",
    "salaryGapBarHtml",
    "renderSalarySubPanel",
    "renderCampSubPanel",
    "campResultChartHtml"
  ];
  for (const fn of expected) {
    assert.equal(typeof sandbox.KBO_GM.UIOffseason[fn], "function", `UIOffseason.${fn} should be a function`);
  }
  assert.ok(
    offCode.includes("GM.UIMarket.renderOverseasBox"),
    "gm-ui-offseason.js must delegate renderOverseasBox via GM.UIMarket.renderOverseasBox"
  );
  const uiSrc = fs.readFileSync(path.join(ROOT, "src", "gm-ui.js"), "utf8");
  const bridgeIdx = uiSrc.indexOf("GM.UIBridge = {");
  assert.ok(bridgeIdx >= 0, "gm-ui.js must define GM.UIBridge");
  const bridgeBlock = uiSrc.slice(bridgeIdx, uiSrc.indexOf("};", bridgeIdx) + 2);
  const requiredBridgeKeys = [
    "fmtRange",
    "toEokNum",
    "fromEokInput",
    "applyFaFace",
    "applyForeignFace",
    "applyDraftFace",
    "applySalaryFace",
    "renderOfferListHtml",
    "renderReleasedMarketHtml",
    "renderTradeHistoryLogHtml",
    "buildAmateurRankingHtml",
    "buildNpbPoolHtml"
  ];
  for (const k of requiredBridgeKeys) {
    assert.ok(bridgeBlock.includes(k), `GM.UIBridge must expose ${k}`);
  }
});

test("13. Live Draft War Room: unified #draftFace_warroom markup, CSS, and UIOffseason live renderer", () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const offSrc = fs.readFileSync(path.join(ROOT, "src", "gm-ui-offseason.js"), "utf8");
  assert.ok(html.includes('id="draftFace_warroom"'), "index.html must include #draftFace_warroom");
  assert.ok(html.includes('data-draft-face="warroom"'), 'index.html must include data-draft-face="warroom"');
  assert.ok(!html.includes('id="draftFace_board"'), "index.html must remove separated #draftFace_board");
  assert.ok(!html.includes('id="draftFace_ops"'), "index.html must remove separated #draftFace_ops");
  assert.ok(html.includes(".draft-warroom-grid"), "index.html must define .draft-warroom-grid CSS");
  assert.ok(html.includes(".draft-round-track"), "index.html must define .draft-round-track CSS");
  assert.ok(offSrc.includes("getLiveDraftStatus"), "gm-ui-offseason.js must call GM.Draft.getLiveDraftStatus");
  assert.ok(offSrc.includes("draft-round-track"), "gm-ui-offseason.js must render .draft-round-track");
  assert.ok(offSrc.includes("ON THE CLOCK"), "gm-ui-offseason.js must render ON THE CLOCK banner");
  assert.ok(offSrc.includes("btnDraftLiveStart"), "gm-ui-offseason.js must render #btnDraftLiveStart");
  assert.ok(offSrc.includes("btnDraftSkipToTurn"), "gm-ui-offseason.js must render #btnDraftSkipToTurn");
  assert.ok(offSrc.includes("btnDraftDelegateRest"), "gm-ui-offseason.js must render #btnDraftDelegateRest");
  assert.ok(offSrc.includes("btnDraftContinueManual"), "gm-ui-offseason.js must render #btnDraftContinueManual");
  assert.ok(offSrc.includes("draftLiveFeed"), "gm-ui-offseason.js must render #draftLiveFeed");
  const uiSrc = fs.readFileSync(path.join(ROOT, "src", "gm-ui.js"), "utf8");
  assert.ok(uiSrc.includes("function startDraftLiveLoop"), "gm-ui.js must define startDraftLiveLoop");
  assert.ok(uiSrc.includes("function stopDraftLiveLoop"), "gm-ui.js must define stopDraftLiveLoop");
  assert.ok(uiSrc.includes("function skipDraftToUserTurn"), "gm-ui.js must define skipDraftToUserTurn");
  assert.ok(uiSrc.includes("function executeUserWarroomPick"), "gm-ui.js must define executeUserWarroomPick");
  assert.ok(uiSrc.includes('"warroom"'), 'gm-ui.js must support draftFace "warroom"');
});

test("14. FA 계약서·도장 연출 배선 (제안서 제출·역제안 수락·시장 마감)", () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const uiSrc = fs.readFileSync(path.join(ROOT, "src", "gm-ui.js"), "utf8");
  for (const cls of [".fx-contract-card", ".fx-paper", ".fx-seal"]) {
    assert.ok(html.includes(cls), `index.html must define ${cls} CSS`);
  }
  assert.ok(html.includes("@keyframes fxSealSlam"), "index.html must define the stamp slam animation");
  for (const token of ["buildContractHtml", "revealFAContract(res.signedContract)", "revealFAContract(userSignings[userSignings.length - 1])"]) {
    assert.ok(uiSrc.includes(token), `gm-ui.js must wire ${token}`);
  }
  for (const label of ["계약 기간", "계약금", "연봉", "옵션", "총액"]) {
    assert.ok(uiSrc.includes(label), `FA contract must include ${label}`);
  }
});

test("15. 로스터 조감·일괄 이동·말소 1:1 교체·트레이드 행 터치 크기 배선", () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const uiSrc = fs.readFileSync(path.join(ROOT, "src", "gm-ui.js"), "utf8");
  for (const id of ["rosterOverviewBar", "rosterBulkBar"]) {
    assert.ok(html.includes(`id="${id}"`), `index.html must contain #${id}`);
  }
  for (const attr of ["data-roster-view-mode", "data-roster-bulk-toggle", "data-roster-bulk-pick", "data-roster-bulk-move"]) {
    assert.ok(html.includes(attr) || uiSrc.includes(attr), `${attr} must be wired`);
  }
  assert.ok(uiSrc.includes('id="swapInPlayer"'), "gm-ui.js must render the 1:1 swap select");
  assert.ok(uiSrc.includes('swapInId, "1GUN"'), "gm-ui.js must call up on 1:1 swap");
  assert.ok(html.includes(".trade-pick-row"), "index.html must style .trade-pick-row");
});

let passed = 0;
for (const t of tests) {
  try {
    t.fn();
    console.log(`PASS: ${t.name}`);
    passed += 1;
  } catch (err) {
    console.error(`FAIL: ${t.name}`);
    console.error(err);
    process.exitCode = 1;
  }
}
console.log(`\nSummary: ${passed}/${tests.length} passed`);
