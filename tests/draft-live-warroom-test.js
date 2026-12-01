/* Live Rookie Draft War Room engine unit + integration tests (TDD) */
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

const sandbox = loadGameSandbox();
const GM = sandbox.KBO_GM;

function assert(cond, msg) {
  if (!cond) throw new Error(msg || "Assertion failed");
}

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

function makeDraftCtx(userTeamId = "LG", year = 2025) {
  const ctx = GM.Setup.createNewGameContext({ userTeamId, year, seed: 42 });
  ctx.currentYear = year;
  ctx.currentDate = `${year}-09-23`;
  // Ensure deterministic order where userTeamId is at slot index 4 (5th pick)
  const teamIds = ctx.kboTeams.map((t) => t.id).filter((id) => id !== userTeamId);
  const fixedOrder = [...teamIds.slice(0, 4), userTeamId, ...teamIds.slice(4)];
  GM.Draft.initDraftSession(ctx, { draftOrder: fixedOrder });
  return { ctx, fixedOrder };
}

test("1. stepSingleDraftPick advances 1 AI pick at a time and pauses with AWAITING_USER at user slot", () => {
  assert(typeof GM.Draft.stepSingleDraftPick === "function", "GM.Draft.stepSingleDraftPick must be a function");
  const { ctx } = makeDraftCtx("LG");
  const initialPoolLen = ctx.draftPool.length;

  for (let i = 0; i < 4; i++) {
    const r = GM.Draft.stepSingleDraftPick(ctx, null);
    assert(r && r.ok === true, `AI pick ${i + 1} must succeed`);
    assert(r.status === "PICKED", `AI pick ${i + 1} status must be PICKED, got ${r.status}`);
    assert(r.pick && r.pick.overallPick === i + 1, `overallPick must be ${i + 1}`);
    assert(ctx.draftPool.length === initialPoolLen - (i + 1), "draftPool must shrink by exactly 1 per call");
  }

  const poolBeforeUser = ctx.draftPool.length;
  const userTurn = GM.Draft.stepSingleDraftPick(ctx, null);
  assert(userTurn.status === "AWAITING_USER", `5th slot must pause with AWAITING_USER, got ${userTurn.status}`);
  assert(userTurn.pick === null, "AWAITING_USER must not execute a pick");
  assert(userTurn.nextTurn && userTurn.nextTurn.isUserTurn === true && userTurn.nextTurn.overallPick === 5, "nextTurn must point to user overallPick 5");
  assert(ctx.draftPool.length === poolBeforeUser, "pool must not mutate while awaiting user");
});

test("2. User manual pick, AUTO, PASS and completing remaining AI picks in round", () => {
  const { ctx } = makeDraftCtx("LG");
  for (let i = 0; i < 4; i++) GM.Draft.stepSingleDraftPick(ctx, null);

  const eligible = ctx.draftPool.find((p) => GM.Draft.isProspectDraftEligible(p));
  assert(eligible, "must have an eligible prospect");
  const manualRes = GM.Draft.stepSingleDraftPick(ctx, eligible.id);
  assert(manualRes.status === "PICKED", `manual pick status must be PICKED, got ${manualRes.status}`);
  assert(manualRes.pick.playerId === eligible.id && manualRes.pick.selectionMethod === "USER_MANUAL", "manual pick must record USER_MANUAL");
  assert(manualRes.roundCompleted === false, "round 1 not completed at pick 5");

  // Finish picks 6..10
  let lastRes = null;
  for (let i = 0; i < 5; i++) {
    lastRes = GM.Draft.stepSingleDraftPick(ctx, null);
  }
  assert(lastRes && lastRes.roundCompleted === true, "10th pick must set roundCompleted === true");
  assert(ctx.draftState.completedRounds.includes(1), "completedRounds must include 1");

  // Round 2: test PASS
  for (let i = 0; i < 4; i++) GM.Draft.stepSingleDraftPick(ctx, null);
  const passRes = GM.Draft.stepSingleDraftPick(ctx, "PASS");
  assert(passRes.status === "PICKED" && passRes.pick.passed === true && passRes.pick.selectionMethod === "USER_PASS", "PASS must record USER_PASS");

  // Finish Round 2 and test AUTO in Round 3
  for (let i = 0; i < 5; i++) GM.Draft.stepSingleDraftPick(ctx, null);
  for (let i = 0; i < 4; i++) GM.Draft.stepSingleDraftPick(ctx, null);
  const autoRes = GM.Draft.stepSingleDraftPick(ctx, "AUTO");
  assert(autoRes.status === "PICKED" && autoRes.pick.selectionMethod === "USER_AUTO", "AUTO must record USER_AUTO");
});

test("3. Detects snipedFromUserBoard when AI picks a prospect on context.myDraftBoard", () => {
  const { ctx } = makeDraftCtx("LG");
  // Put top eligible prospects onto user's draft board so slot #1 AI is guaranteed to pick one
  const topElig = ctx.draftPool.filter((p) => GM.Draft.isProspectDraftEligible(p)).slice(0, 15);
  ctx.draftBoard = topElig.map((p) => p.id);

  let snipedHit = false;
  for (let i = 0; i < 4; i++) {
    const r = GM.Draft.stepSingleDraftPick(ctx, null);
    if (r.snipedFromUserBoard) snipedHit = true;
  }
  assert(snipedHit === true, "At least one AI pick from top-15 board must flag snipedFromUserBoard === true");
});

test("4. Round 4 boundary returns DELEGATE_READY and enableManualOverride allows manual 4R+ picking", () => {
  const { ctx } = makeDraftCtx("LG");
  // Complete rounds 1..3
  for (let r = 1; r <= 3; r++) {
    for (let s = 0; s < 10; s++) {
      const res = GM.Draft.stepSingleDraftPick(ctx, null);
      if (res.status === "AWAITING_USER") {
        GM.Draft.stepSingleDraftPick(ctx, "AUTO");
      }
    }
  }
  assert(ctx.draftState.completedRounds.length === 3, "3 rounds must be completed");

  const boundary = GM.Draft.stepSingleDraftPick(ctx, null);
  assert(boundary.status === "DELEGATE_READY", `Round 4 entry must return DELEGATE_READY, got ${boundary.status}`);

  const overrideRes = GM.Draft.stepSingleDraftPick(ctx, null, { enableManualOverride: true });
  assert(ctx.draftState.manualRoundsOverride === true, "manualRoundsOverride must be set to true");
  assert(overrideRes.status === "PICKED" && overrideRes.pick.round === 4, "4R pick #1 must proceed after manual override");
});

test("5. Traded picks: 0 user picks in 1R completes without pause; 2 user picks pauses twice", () => {
  // Case A: user traded away 1R pick to SSG
  const { ctx: ctx0 } = makeDraftCtx("LG");
  ctx0.tradedPicks = [{ year: 2025, round: 1, originalTeamId: "LG", currentOwnerTeamId: "SSG" }];
  let pauses0 = 0;
  for (let i = 0; i < 10; i++) {
    const r = GM.Draft.stepSingleDraftPick(ctx0, null);
    if (r.status === "AWAITING_USER") pauses0++;
  }
  assert(pauses0 === 0, `User with 0 picks in 1R must pause 0 times, got ${pauses0}`);
  assert(ctx0.draftState.completedRounds.includes(1), "Round 1 must complete cleanly");

  // Case B: user acquired 1R pick from slot #1 team in addition to own slot #5
  const { ctx: ctx2, fixedOrder } = makeDraftCtx("LG");
  ctx2.tradedPicks = [{ year: 2025, round: 1, originalTeamId: fixedOrder[0], currentOwnerTeamId: "LG" }];
  let pauses2 = 0;
  for (let safety = 0; safety < 20 && !ctx2.draftState.completedRounds.includes(1); safety++) {
    const r = GM.Draft.stepSingleDraftPick(ctx2, null);
    if (r.status === "AWAITING_USER") {
      pauses2++;
      GM.Draft.stepSingleDraftPick(ctx2, "AUTO");
    }
  }
  assert(pauses2 === 2, `User with 2 picks in 1R must pause twice, got ${pauses2}`);
});

test("6. Determinism: identical contexts produce identical AI picks regardless of Math.random()", () => {
  const draftSrc = fs.readFileSync(path.join(ROOT, "src", "gm-draft.js"), "utf8");
  const stepIdx = draftSrc.indexOf("function stepSingleDraftPick");
  const statusIdx = draftSrc.indexOf("function getLiveDraftStatus");
  assert(stepIdx > 0 && statusIdx > stepIdx, "stepSingleDraftPick and getLiveDraftStatus must exist in gm-draft.js");
  assert(!draftSrc.slice(stepIdx, statusIdx).includes("Math.random"), "stepSingleDraftPick must not reference Math.random");

  const { ctx: ctxA } = makeDraftCtx("LG", 2026);
  const { ctx: ctxB } = makeDraftCtx("LG", 2026);
  // Give ctxB an identical draftPool snapshot so both contexts start from the exact same prospects
  ctxB.draftPool = ctxA.draftPool.map((p) =>
    Object.assign(Object.create(Object.getPrototypeOf(p)), p, {
      st: p.st ? { ...p.st } : p.st,
      scoutError: p.scoutError ? { ...p.scoutError } : p.scoutError
    })
  );
  // Align team rosters and coaching staff so analyzeTeamNeeds & mgrStyle are identical
  ctxB.kboTeams.forEach((t, idx) => {
    const srcT = ctxA.kboTeams[idx];
    for (const k of ["roster1G", "roster2G", "rosterDev", "rosterRehab", "rosterMilitary"]) {
      if (Array.isArray(srcT[k])) t[k] = srcT[k].slice();
    }
    if (srcT.coachingStaff) t.coachingStaff = JSON.parse(JSON.stringify(srcT.coachingStaff));
  });

  const origRandom = sandbox.Math.random;
  try {
    sandbox.Math.random = () => 0.01;
    const picksA = [];
    for (let i = 0; i < 4; i++) picksA.push(GM.Draft.stepSingleDraftPick(ctxA, null).pick.playerId);

    sandbox.Math.random = () => 0.99;
    const picksB = [];
    for (let i = 0; i < 4; i++) picksB.push(GM.Draft.stepSingleDraftPick(ctxB, null).pick.playerId);

    assert(JSON.stringify(picksA) === JSON.stringify(picksB), `AI picks must be identical: ${picksA} vs ${picksB}`);
  } finally {
    sandbox.Math.random = origRandom;
  }
});

test("7. Exhausted draftPool handles empty pool safely without throwing", () => {
  const { ctx } = makeDraftCtx("LG");
  ctx.draftPool = [];
  const r = GM.Draft.stepSingleDraftPick(ctx, null);
  assert(r && r.ok === true && r.status === "PICKED", "Empty pool step must still return ok PICKED");
  assert(r.pick && r.pick.passed === true, "Empty pool pick must record passed: true");
});

test("8. getLiveDraftStatus returns accurate 10-slot snapshot and handles legacy saves safely", () => {
  assert(typeof GM.Draft.getLiveDraftStatus === "function", "GM.Draft.getLiveDraftStatus must be a function");
  // Legacy save: draftState is null
  const legacyCtx = GM.Setup.createNewGameContext({ userTeamId: "LG", year: 2025, seed: 42 });
  legacyCtx.draftState = null;
  const legacySt = GM.Draft.getLiveDraftStatus(legacyCtx);
  assert(legacySt && legacySt.currentRound === 1 && legacySt.slots.length === 10, "Legacy null draftState must return 10 preview slots");
  assert(legacyCtx.draftState === null, "getLiveDraftStatus must be read-only and not mutate null draftState");

  // Mid-round live state
  const { ctx } = makeDraftCtx("LG");
  for (let i = 0; i < 4; i++) GM.Draft.stepSingleDraftPick(ctx, null);
  const st = GM.Draft.getLiveDraftStatus(ctx);
  assert(st.currentRound === 1, "currentRound must be 1");
  assert(st.isUserOnTheClock === true, "slot 5 must be isUserOnTheClock === true");
  assert(st.slots.filter((s) => s.state === "DONE").length === 4, "4 slots must be DONE");
  assert(st.slots.filter((s) => s.state === "CURRENT").length === 1, "1 slot must be CURRENT");
  assert(st.slots[4].state === "CURRENT" && st.slots[4].isUserSlot === true, "slot index 4 must be CURRENT user slot");
  assert(st.totalPicksMade === 4, "totalPicksMade must be 4");
});

let passed = 0;
let failed = 0;
for (const t of tests) {
  try {
    t.fn();
    console.log(`PASS: ${t.name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL: ${t.name}\n  ${err && err.stack ? err.stack : err}`);
    failed++;
  }
}
console.log(`\nSummary: ${passed}/${tests.length} passed`);
if (failed > 0) process.exit(1);
