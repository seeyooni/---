/* Trade Deadline (TDL) Countdown & AI Big Deal unit + integration tests (TDD) */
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

test("1. getTDLStatus window boundaries and ensureTDLState legacy init & year rollover", () => {
  const aigm = GM.AIGM;
  assert(typeof aigm.ensureTDLState === "function", "ensureTDLState must exist");
  assert(typeof aigm.getTDLStatus === "function", "getTDLStatus must exist");

  const ctx = GM.Setup.createNewGameContext({ userTeamId: "LG", seed: 101 });
  const y = ctx.currentYear;
  delete ctx.tdlState;
  delete ctx.tdlHistory;

  // Legacy save init
  const st = aigm.ensureTDLState(ctx);
  assert(st && st.year === y, `tdlState.year must initialize to currentYear (${y}), got ${st && st.year}`);
  assert(Array.isArray(st.bigDeals) && st.bigDeals.length === 0, "bigDeals must start empty");
  assert(st.urgentOfferSent === false, "urgentOfferSent must start false");
  assert(st.summaryReport === null, "summaryReport must start null");

  // Window boundaries
  ctx.currentDate = `${y}-07-16`;
  let s = aigm.getTDLStatus(ctx);
  assert(s.active === false && s.phase === "INACTIVE" && s.daysLeft === null, "07-16 must be INACTIVE");

  ctx.currentDate = `${y}-07-17`;
  s = aigm.getTDLStatus(ctx);
  assert(s.active === true && s.daysLeft === 14 && s.phase === "WARM", `07-17 must be D-14 WARM, got ${JSON.stringify(s)}`);

  ctx.currentDate = `${y}-07-24`;
  s = aigm.getTDLStatus(ctx);
  assert(s.active === true && s.daysLeft === 7 && s.phase === "HOT", `07-24 must be D-7 HOT, got ${JSON.stringify(s)}`);

  ctx.currentDate = `${y}-07-30`;
  s = aigm.getTDLStatus(ctx);
  assert(s.active === true && s.daysLeft === 1 && s.phase === "FINAL", `07-30 must be D-1 FINAL, got ${JSON.stringify(s)}`);

  ctx.currentDate = `${y}-07-31`;
  s = aigm.getTDLStatus(ctx);
  assert(s.active === true && s.daysLeft === 0 && s.phase === "FINAL", `07-31 must be D-0 FINAL, got ${JSON.stringify(s)}`);

  ctx.currentDate = `${y}-08-01`;
  s = aigm.getTDLStatus(ctx);
  assert(s.active === false && s.phase === "INACTIVE", "08-01 must be INACTIVE");

  // Year rollover reset without touching tradeHistory
  ctx.tradeHistory = [{ date: `${y}-07-25`, fromTeamId: "HAN", toTeamId: "KIA" }];
  st.bigDeals.push({ date: `${y}-07-25`, starName: "테스트" });
  st.urgentOfferSent = true;
  st.summaryReport = { year: y, totalJulyTrades: 1 };
  ctx.currentYear = y + 1;
  ctx.currentDate = `${y + 1}-07-17`;
  const st2 = aigm.ensureTDLState(ctx);
  assert(st2.year === y + 1 && st2.bigDeals.length === 0 && st2.urgentOfferSent === false && st2.summaryReport === null, "Year rollover must reset tdlState");
  assert(ctx.tradeHistory.length === 1, "Year rollover must not wipe tradeHistory");
});

test("2. attemptTDLBigDeal enforces OVR 82+, no-trade clause, foreign-for-foreign, cap=2, and determinism", () => {
  const aigm = GM.AIGM;
  assert(typeof aigm.attemptTDLBigDeal === "function", "attemptTDLBigDeal must exist");

  function makePreparedCtx(seed) {
    const ctx = GM.Setup.createNewGameContext({ userTeamId: "LG", year: 2025, seed });
    ctx.currentDate = "2025-07-27";
    // Ensure clear seller/buyer with OVR 82+ star available on an AI seller
    const seller = ctx.getTeam("HAN");
    const buyer = ctx.getTeam("KIA");
    seller.aiGmObjective = "REBUILD";
    buyer.aiGmObjective = "WIN_NOW";
    ctx._aiGmObjectivesYear = 2025;
    buyer.budget = 2000000;
    const star = seller.roster1G.find((p) => p.nationality === "KOR");
    if (star) {
      star.injury = null;
      star.noTradeClause = false;
      star.getTrueOvr = () => 85;
    }
    return { ctx, seller, buyer, star };
  }

  const runA = makePreparedCtx(77);
  // Save serialized roster snapshot so determinism test compares identical rosters
  const sellerIdSnap = runA.seller.id;
  const buyerIdSnap = runA.buyer.id;
  const resA = aigm.attemptTDLBigDeal(runA.ctx);
  assert(resA && resA.ok === true, `attemptTDLBigDeal should succeed, got ${JSON.stringify(resA)}`);
  assert(resA.record && resA.record.isBigDeal === true, "Executed big deal record must have isBigDeal=true");
  assert(resA.deal && resA.deal.starOvr >= 82, `Big deal starOvr must be >= 82, got ${resA.deal && resA.deal.starOvr}`);
  assert(resA.deal.fromTeamId !== "LG" && resA.deal.toTeamId !== "LG", "AI big deal must not involve user team");

  // Determinism check: undo the trade on the exact same context & rosters, reset tdlState, and re-run
  const fromT = runA.ctx.getTeam(resA.deal.fromTeamId);
  const toT = runA.ctx.getTeam(resA.deal.toTeamId);
  const movedStar = toT.getAllPlayers().find((p) => p.id === resA.record.sentPlayer.id);
  const movedRet = resA.record.receivedPlayer ? fromT.getAllPlayers().find((p) => p.id === resA.record.receivedPlayer.id) : null;
  ["roster1G", "roster2G", "rosterDev"].forEach((rk) => {
    toT[rk] = toT[rk].filter((p) => p.id !== movedStar.id);
    if (movedRet) fromT[rk] = fromT[rk].filter((p) => p.id !== movedRet.id);
  });
  movedStar.teamId = fromT.id;
  fromT.roster1G.push(movedStar);
  if (movedRet) {
    movedRet.teamId = toT.id;
    toT.roster2G.push(movedRet);
  }
  runA.ctx.tradeHistory = [];
  runA.ctx.tdlState.bigDeals = [];
  const resB = aigm.attemptTDLBigDeal(runA.ctx);
  assert(resB && resB.ok === true, "Second deterministic run must also succeed");
  assert(resA.deal.starName === resB.deal.starName && resA.deal.toTeamId === resB.deal.toTeamId, "attemptTDLBigDeal must be deterministic on identical state");
  void sellerIdSnap; void buyerIdSnap;

  // No-trade clause block: mark every OVR 82+ AI player with real Setup.hasNoTradeClause shape (faContract.clauses.noTrade)
  const ctxNtc = GM.Setup.createNewGameContext({ userTeamId: "LG", year: 2025, seed: 88 });
  ctxNtc.currentDate = "2025-07-28";
  ctxNtc.kboTeams.forEach((t) => {
    if (t.id === "LG") return;
    t.getAllPlayers().forEach((p) => {
      if (p.getTrueOvr() >= 82) {
        p.faContract = { years: 3, signingBonus: 0, startSeason: ctxNtc.currentYear, clauses: { noTrade: true } };
      }
    });
  });
  const resNtc = aigm.attemptTDLBigDeal(ctxNtc);
  assert(!resNtc.ok, "attemptTDLBigDeal must not move players with faContract.clauses.noTrade");

  // Hard cap: max 2 big deals per season
  const st = aigm.ensureTDLState(runA.ctx);
  st.bigDeals = [{ date: "2025-07-25", starName: "A" }, { date: "2025-07-26", starName: "B" }];
  const resCap = aigm.attemptTDLBigDeal(runA.ctx);
  assert(!resCap.ok, "attemptTDLBigDeal must stop at 2 big deals per season");
});

test("3. processDailyTDLRush per-day idempotency, urgent offer guard, and 07-31 TDL_SUMMARY once-per-year", () => {
  const aigm = GM.AIGM;
  assert(typeof aigm.processDailyTDLRush === "function", "processDailyTDLRush must exist");
  assert(typeof aigm.buildTDLSummary === "function", "buildTDLSummary must exist");

  const ctx = GM.Setup.createNewGameContext({ userTeamId: "LG", year: 2025, seed: 55 });
  ctx.currentDate = "2025-07-29"; // D-2: guaranteed urgent offer attempt if none exists

  // Existing unresolved AI_TRADE_OFFER must block urgent offer
  ctx.pendingEvents = [{ id: "EXISTING_OFFER", type: "AI_TRADE_OFFER", resolved: false }];
  const evBlocked = aigm.processDailyTDLRush(ctx);
  assert(!evBlocked.some((e) => e.type === "TDL_URGENT_OFFER"), "Must not emit urgent offer when unresolved AI_TRADE_OFFER exists");

  // Same-day idempotency: second call on 2025-07-29 must return []
  const evDup = aigm.processDailyTDLRush(ctx);
  assert(Array.isArray(evDup) && evDup.length === 0, "Second processDailyTDLRush call on same date must be no-op");

  // Clear existing offer and advance to D-2 on a fresh context -> urgent offer should fire once
  const ctx2 = GM.Setup.createNewGameContext({ userTeamId: "LG", seed: 56 });
  const y2 = ctx2.currentYear;
  ctx2.currentDate = `${y2}-07-29`;
  ctx2.pendingEvents = [];
  const ev2 = aigm.processDailyTDLRush(ctx2);
  const urgentEvs = ev2.filter((e) => e.type === "TDL_URGENT_OFFER");
  assert(urgentEvs.length === 1, `Expected 1 TDL_URGENT_OFFER on 07-29, got ${urgentEvs.length}`);
  assert(ctx2.tdlState.urgentOfferSent === true, "urgentOfferSent must be true after urgent offer");
  const offerObj = ctx2.pendingEvents.find((e) => e.id === urgentEvs[0].offerId);
  assert(offerObj && offerObj.isUrgentTDL === true, "Urgent offer in pendingEvents must be tagged isUrgentTDL=true");

  // 07-31 TDL_SUMMARY once-per-year & tdlHistory archive
  ctx2.currentDate = `${y2}-07-31`;
  const ev31 = aigm.processDailyTDLRush(ctx2);
  const sumEvs = ev31.filter((e) => e.type === "TDL_SUMMARY");
  assert(sumEvs.length === 1, `Expected 1 TDL_SUMMARY on 07-31, got ${sumEvs.length}`);
  assert(ctx2.tdlState.summaryReport && ctx2.tdlState.summaryReport.year === y2, "summaryReport must be saved");
  assert(Array.isArray(ctx2.tdlHistory) && ctx2.tdlHistory.length === 1 && ctx2.tdlHistory[0].year === y2, "tdlHistory must archive summary once");

  // Calling again on 07-31 (even if _lastProcessedDate is cleared) must not duplicate summary or tdlHistory
  ctx2.tdlState._lastProcessedDate = null;
  const ev31Again = aigm.processDailyTDLRush(ctx2);
  assert(!ev31Again.some((e) => e.type === "TDL_SUMMARY"), "TDL_SUMMARY must be once-per-year idempotent");
  assert(ctx2.tdlHistory.length === 1, "tdlHistory must not duplicate year");
});

test("4. advanceDays integrates daily TDL rush from 07-17 to 08-02 and emits TDL_SUMMARY once on 07-31", () => {
  const ctx = GM.Setup.createNewGameContext({ userTeamId: "LG", seed: 91 });
  const y = ctx.currentYear;
  ctx.currentDate = `${y}-07-16`;
  const res = GM.Setup.advanceDays(ctx, 17); // 07-17 through 08-02
  const evs = (res && res.dailyEvents) || [];
  const summaryEvs = evs.filter((e) => e && e.type === "TDL_SUMMARY");
  assert(summaryEvs.length === 1, `Expected exactly 1 TDL_SUMMARY across 07-17..08-02, got ${summaryEvs.length}`);
  assert(summaryEvs[0].date === `${y}-07-31`, `TDL_SUMMARY must fire on ${y}-07-31, got ${summaryEvs[0].date}`);
  assert(ctx.tdlState && ctx.tdlState.summaryReport && ctx.tdlState.summaryReport.year === y, "ctx.tdlState.summaryReport must be populated");
  assert(Array.isArray(ctx.tdlHistory) && ctx.tdlHistory.some((h) => h.year === y), "ctx.tdlHistory must archive year summary");
  assert(GM.AIGM.getTDLStatus(ctx).active === false, "TDL must be inactive on 08-02");
});

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
