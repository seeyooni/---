/* Foreign Player Scouting & Replacement Drama v2 unit + integration tests (TDD) */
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

test("1. getForeignMedicalRisk classification & evaluateForeignMedicalCheck determinism", () => {
  const off = GM.Offseason;
  assert(typeof off.getForeignMedicalRisk === "function", "getForeignMedicalRisk must be exported");
  assert(typeof off.evaluateForeignMedicalCheck === "function", "evaluateForeignMedicalCheck must be exported");

  const makeMockPlayer = (id, durabilityGrade, age) => ({
    id,
    name: `Player_${id}`,
    pos: "SP",
    type: "pitcher",
    nationality: "USA",
    age,
    foreignProfile: {
      leagueTier: "AAA",
      contractStatus: "FA",
      buyoutRate: 0,
      adaptTrait: "NORMAL",
      durabilityGrade,
      agentStyle: "MONEY",
      competingClub: null,
      kboVeteranYears: 0
    }
  });

  // Grade A, age 28 -> LOW (fail 0.01, minor 0.08)
  const riskA = off.getForeignMedicalRisk(makeMockPlayer("P_A", "A", 28));
  assert(riskA.level === "LOW" && riskA.label === "안정", `A/28 must be LOW/안정, got ${JSON.stringify(riskA)}`);
  assert(Math.abs(riskA.failProb - 0.01) < 1e-9 && Math.abs(riskA.minorProb - 0.08) < 1e-9, `A/28 probs mismatch: ${JSON.stringify(riskA)}`);

  // Grade A, age 33 -> MEDIUM (fail 0.04, minor 0.12)
  const riskA33 = off.getForeignMedicalRisk(makeMockPlayer("P_A33", "A", 33));
  assert(riskA33.level === "MEDIUM" && riskA33.label === "주의", `A/33 must be MEDIUM/주의, got ${JSON.stringify(riskA33)}`);
  assert(Math.abs(riskA33.failProb - 0.04) < 1e-9 && Math.abs(riskA33.minorProb - 0.12) < 1e-9, `A/33 probs mismatch: ${JSON.stringify(riskA33)}`);

  // Grade B, age 28 -> LOW (fail 0.03, minor 0.13)
  const riskB = off.getForeignMedicalRisk(makeMockPlayer("P_B", "B", 28));
  assert(riskB.level === "LOW" && riskB.label === "안정", `B/28 must be LOW/안정, got ${JSON.stringify(riskB)}`);
  assert(Math.abs(riskB.failProb - 0.03) < 1e-9 && Math.abs(riskB.minorProb - 0.13) < 1e-9, `B/28 probs mismatch: ${JSON.stringify(riskB)}`);

  // Grade B, age 34 -> MEDIUM (fail 0.06, minor 0.17)
  const riskB34 = off.getForeignMedicalRisk(makeMockPlayer("P_B34", "B", 34));
  assert(riskB34.level === "MEDIUM" && riskB34.label === "주의", `B/34 must be MEDIUM/주의, got ${JSON.stringify(riskB34)}`);
  assert(Math.abs(riskB34.failProb - 0.06) < 1e-9 && Math.abs(riskB34.minorProb - 0.17) < 1e-9, `B/34 probs mismatch: ${JSON.stringify(riskB34)}`);

  // Grade C, age 29 -> MEDIUM (fail 0.07, minor 0.18)
  const riskC = off.getForeignMedicalRisk(makeMockPlayer("P_C", "C", 29));
  assert(riskC.level === "MEDIUM" && riskC.label === "주의", `C/29 must be MEDIUM/주의, got ${JSON.stringify(riskC)}`);
  assert(Math.abs(riskC.failProb - 0.07) < 1e-9 && Math.abs(riskC.minorProb - 0.18) < 1e-9, `C/29 probs mismatch: ${JSON.stringify(riskC)}`);

  // Grade C, age 33 -> HIGH (fail 0.10, minor 0.22)
  const riskC33 = off.getForeignMedicalRisk(makeMockPlayer("P_C33", "C", 33));
  assert(riskC33.level === "HIGH" && riskC33.label === "고위험", `C/33 must be HIGH/고위험, got ${JSON.stringify(riskC33)}`);
  assert(Math.abs(riskC33.failProb - 0.10) < 1e-9 && Math.abs(riskC33.minorProb - 0.22) < 1e-9, `C/33 probs mismatch: ${JSON.stringify(riskC33)}`);

  // Grade D, age 27 -> HIGH (fail 0.12, minor 0.22)
  const riskD = off.getForeignMedicalRisk(makeMockPlayer("P_D", "D", 27));
  assert(riskD.level === "HIGH" && riskD.label === "고위험", `D/27 must be HIGH/고위험, got ${JSON.stringify(riskD)}`);
  assert(Math.abs(riskD.failProb - 0.12) < 1e-9 && Math.abs(riskD.minorProb - 0.22) < 1e-9, `D/27 probs mismatch: ${JSON.stringify(riskD)}`);

  // Determinism & explicit roll bands
  const mockCtx = { seed: 4242, currentYear: 2025 };
  const cand = makeMockPlayer("F_DET_1", "C", 29);
  const det1 = off.evaluateForeignMedicalCheck(mockCtx, cand);
  const det2 = off.evaluateForeignMedicalCheck(mockCtx, cand);
  assert(det1.outcome === det2.outcome && det1.finding === det2.finding, "evaluateForeignMedicalCheck must be deterministic");

  const failRes = off.evaluateForeignMedicalCheck(mockCtx, cand, { medicalRoll: 0.01 });
  assert(failRes.outcome === "FAILED" && failRes.discountRate === 0 && failRes.risk.durabilityGrade === "C", `Expected FAILED, got ${JSON.stringify(failRes)}`);

  const minorRes = off.evaluateForeignMedicalCheck(mockCtx, cand, { medicalRoll: 0.10 });
  assert(minorRes.outcome === "MINOR_FINDING" && minorRes.discountRate === 0.15, `Expected MINOR_FINDING with 0.15 discount, got ${JSON.stringify(minorRes)}`);

  const passRes = off.evaluateForeignMedicalCheck(mockCtx, cand, { medicalRoll: 0.50 });
  assert(passRes.outcome === "PASS" && passRes.discountRate === 0, `Expected PASS, got ${JSON.stringify(passRes)}`);
});

test("2. submitForeignNegotiationOffer medical branches & resolveForeignMedicalDecision", () => {
  const off = GM.Offseason;
  assert(typeof off.resolveForeignMedicalDecision === "function", "resolveForeignMedicalDecision must be exported");

  function prepareCtx() {
    const ctx = GM.Setup.createNewGameContext({ userTeamId: "KIA", year: 2025, seed: 2025 });
    const team = ctx.getTeam("KIA");
    // Release all existing foreign players so all 3 slots (2P/1B) and cap are open
    team
      .getAllPlayers()
      .filter((p) => p.nationality && p.nationality !== "KOR" && !p.isAsianQuarter)
      .forEach((fp) => {
        team.roster1G = team.roster1G.filter((p) => p.id !== fp.id);
        team.roster2G = team.roster2G.filter((p) => p.id !== fp.id);
        team.rosterDev = team.rosterDev.filter((p) => p.id !== fp.id);
      });
    team.budget = 2000000;
    return { ctx, team };
  }

  function prepCandidate(ctx, type, durabilityGrade) {
    const cand = ctx.npbPool.find((p) => !p.isAsianQuarter && p.type === type && !p._usedInTest);
    assert(cand, `Need ${type} candidate in npbPool`);
    cand._usedInTest = true;
    off.ensureForeignProfile(cand);
    cand.age = 28;
    cand.salary = 80000;
    cand.foreignProfile.durabilityGrade = durabilityGrade;
    cand.foreignProfile.contractStatus = "MINOR_OPT";
    cand.foreignProfile.buyoutRate = 0.15;
    cand.foreignProfile.competingClub = null;
    return cand;
  }

  // 2-a) PASS branch
  {
    const { ctx, team } = prepareCtx();
    const cand = prepCandidate(ctx, "pitcher", "B");
    const s = off.startForeignNegotiation(ctx, "KIA", cand.id).session;
    const budgetBefore = team.budget;
    const res = off.submitForeignNegotiationOffer(
      ctx,
      "KIA",
      cand.id,
      { salaryManwon: s.askSalary, incentiveManwon: s.askIncentive, buyoutManwon: s.askBuyout },
      { medicalRoll: 0.95 }
    );
    assert(res.ok === true && res.outcome === "SIGNED", `PASS must sign, got ${JSON.stringify(res)}`);
    assert(cand.medicalFlag === "PASSED", `PASS must set medicalFlag=PASSED, got ${cand.medicalFlag}`);
    assert(res.medicalResult && res.medicalResult.outcome === "PASS", "PASS must include medicalResult");
    assert(team.budget === budgetBefore - s.askBuyout, "PASS must deduct buyout");
    assert(!ctx.npbPool.some((p) => p.id === cand.id), "PASS must remove from npbPool");
    assert(team.getAllPlayers().some((p) => p.id === cand.id), "PASS must enlist player");
  }

  // 2-b) MINOR_FINDING -> MEDICAL_HOLD -> CANCEL (0 budget, no walkout cooldown)
  {
    const { ctx, team } = prepareCtx();
    const cand = prepCandidate(ctx, "pitcher", "C"); // fail 0.07, minor 0.18 -> minor band [0.07, 0.25)
    const s = off.startForeignNegotiation(ctx, "KIA", cand.id).session;
    const budgetBefore = team.budget;
    const holdRes = off.submitForeignNegotiationOffer(
      ctx,
      "KIA",
      cand.id,
      { salaryManwon: s.askSalary, incentiveManwon: s.askIncentive, buyoutManwon: s.askBuyout },
      { medicalRoll: 0.10 }
    );
    assert(holdRes.ok === true && holdRes.outcome === "MEDICAL_HOLD", `Expected MEDICAL_HOLD, got ${JSON.stringify(holdRes)}`);
    assert(s.status === "MEDICAL_HOLD", "session.status must be MEDICAL_HOLD");
    assert(s.pendingDeal && s.pendingDeal.discountedSalary === Math.max(30000, Math.round((s.askSalary * 0.85) / 100) * 100), "pendingDeal.discountedSalary mismatch");
    assert(team.budget === budgetBefore, "MEDICAL_HOLD must not deduct budget");
    assert(ctx.npbPool.some((p) => p.id === cand.id), "MEDICAL_HOLD must keep candidate in npbPool");
    assert(!team.getAllPlayers().some((p) => p.id === cand.id), "MEDICAL_HOLD must not enlist candidate yet");

    const cancelRes = off.resolveForeignMedicalDecision(ctx, "KIA", cand.id, "CANCEL");
    assert(cancelRes.ok === true && cancelRes.outcome === "MEDICAL_VOIDED", `CANCEL must return MEDICAL_VOIDED, got ${JSON.stringify(cancelRes)}`);
    assert(s.status === "MEDICAL_VOIDED" && !s.pendingDeal, "CANCEL must clear pendingDeal");
    assert(!s.cooldownUntil, "CANCEL must not impose walkout cooldown");
    assert(team.budget === budgetBefore, "CANCEL must not deduct budget");

    // Re-calling resolve on non-MEDICAL_HOLD must fail cleanly
    const badRes = off.resolveForeignMedicalDecision(ctx, "KIA", cand.id, "ACCEPT_DISCOUNT");
    assert(badRes.ok === false, "resolveForeignMedicalDecision on non-HOLD must fail");
  }

  // 2-c) MINOR_FINDING -> MEDICAL_HOLD -> ACCEPT_DISCOUNT (-15% salary, MINOR_WATCH)
  {
    const { ctx, team } = prepareCtx();
    const cand = prepCandidate(ctx, "batter", "C");
    const s = off.startForeignNegotiation(ctx, "KIA", cand.id).session;
    const budgetBefore = team.budget;
    const holdRes = off.submitForeignNegotiationOffer(
      ctx,
      "KIA",
      cand.id,
      { salaryManwon: s.askSalary, incentiveManwon: s.askIncentive, buyoutManwon: s.askBuyout },
      { medicalRoll: 0.12 }
    );
    assert(holdRes.ok === true && holdRes.outcome === "MEDICAL_HOLD", "Expected MEDICAL_HOLD");
    const expectedDiscounted = s.pendingDeal.discountedSalary;
    const expectedOriginal = s.pendingDeal.salary;

    const accRes = off.resolveForeignMedicalDecision(ctx, "KIA", cand.id, "ACCEPT_DISCOUNT");
    assert(accRes.ok === true && accRes.outcome === "SIGNED" && accRes.conditional === true, `ACCEPT_DISCOUNT failed: ${JSON.stringify(accRes)}`);
    assert(accRes.discountedSalary === expectedDiscounted && accRes.originalSalary === expectedOriginal, "Salary fields mismatch on ACCEPT_DISCOUNT");
    assert(cand.salary === expectedDiscounted, `Player salary must be discountedSalary (${expectedDiscounted}), got ${cand.salary}`);
    assert(cand.medicalFlag === "MINOR_WATCH", `medicalFlag must be MINOR_WATCH, got ${cand.medicalFlag}`);
    assert(s.status === "SIGNED" && !s.pendingDeal, "Session must be SIGNED with pendingDeal cleared");
    assert(team.budget === budgetBefore - s.askBuyout, "ACCEPT_DISCOUNT must deduct buyout");
    assert(!ctx.npbPool.some((p) => p.id === cand.id), "ACCEPT_DISCOUNT must remove from npbPool");
    assert(team.getAllPlayers().some((p) => p.id === cand.id), "ACCEPT_DISCOUNT must enlist player");

    // Double-click idempotency: second call must fail cleanly without double-charging budget
    const dupRes = off.resolveForeignMedicalDecision(ctx, "KIA", cand.id, "ACCEPT_DISCOUNT");
    assert(dupRes.ok === false, "Duplicate ACCEPT_DISCOUNT must fail cleanly");
    assert(team.budget === budgetBefore - s.askBuyout, "Duplicate ACCEPT_DISCOUNT must not double-charge budget");
  }

  // 2-d) FAILED branch (auto-void, removed from npbPool, 0 budget loss)
  {
    const { ctx, team } = prepareCtx();
    const cand = prepCandidate(ctx, "pitcher", "D"); // fail 0.12
    const s = off.startForeignNegotiation(ctx, "KIA", cand.id).session;
    const budgetBefore = team.budget;
    const failRes = off.submitForeignNegotiationOffer(
      ctx,
      "KIA",
      cand.id,
      { salaryManwon: s.askSalary, incentiveManwon: s.askIncentive, buyoutManwon: s.askBuyout },
      { medicalRoll: 0.01 }
    );
    assert(failRes.ok === true && failRes.outcome === "MEDICAL_FAILED", `Expected MEDICAL_FAILED, got ${JSON.stringify(failRes)}`);
    assert(s.status === "MEDICAL_FAILED", "session.status must be MEDICAL_FAILED");
    assert(cand.medicalFailed === true, "candidate.medicalFailed must be true");
    assert(team.budget === budgetBefore, "MEDICAL_FAILED must not deduct budget");
    assert(!ctx.npbPool.some((p) => p.id === cand.id), "MEDICAL_FAILED must remove candidate from npbPool");
    assert(!team.getAllPlayers().some((p) => p.id === cand.id), "MEDICAL_FAILED must not enlist candidate");
  }

  // 2-e) skipMedical escape hatch
  {
    const { ctx, team } = prepareCtx();
    const cand = prepCandidate(ctx, "pitcher", "D");
    const s = off.startForeignNegotiation(ctx, "KIA", cand.id).session;
    const skipRes = off.submitForeignNegotiationOffer(
      ctx,
      "KIA",
      cand.id,
      { salaryManwon: s.askSalary, incentiveManwon: s.askIncentive, buyoutManwon: s.askBuyout },
      { skipMedical: true, medicalRoll: 0.0001 }
    );
    assert(skipRes.ok === true && skipRes.outcome === "SIGNED", `skipMedical must sign immediately, got ${JSON.stringify(skipRes)}`);
    assert(team.getAllPlayers().some((p) => p.id === cand.id), "skipMedical must enlist player");
  }
});

test("3. getForeignAdaptationStatus adaptationScore (0..100), medicalFlag, and legacy save compatibility", () => {
  const off = GM.Offseason;

  // KBO_VET -> 100
  const vet = {
    id: "F_VET_1",
    name: "베테랑",
    type: "batter",
    nationality: "USA",
    age: 30,
    rec: { pa: 0 },
    career: [],
    medicalFlag: "PASSED",
    foreignProfile: { leagueTier: "KBO_VET", adaptTrait: "NORMAL", durabilityGrade: "A", buyoutRate: 0 }
  };
  const vetSt = off.getForeignAdaptationStatus(vet);
  assert(vetSt.adaptationScore === 100, `KBO_VET must have adaptationScore=100, got ${vetSt.adaptationScore}`);
  assert(vetSt.medicalFlag === "PASSED", `medicalFlag must be PASSED, got ${vetSt.medicalFlag}`);

  // Newcomer NORMAL batter (threshold 50 PA), half threshold -> 50
  const newcomer = {
    id: "F_NEW_1",
    name: "뉴커머",
    type: "batter",
    nationality: "DOM",
    age: 27,
    rec: { pa: 25 },
    career: [],
    foreignProfile: { leagueTier: "AAA", adaptTrait: "NORMAL", durabilityGrade: "B", buyoutRate: 0 }
  };
  const newSt = off.getForeignAdaptationStatus(newcomer);
  assert(newSt.adaptationScore === 50, `25/50 PA must give adaptationScore=50, got ${newSt.adaptationScore}`);
  assert(newSt.adapted === false, "25/50 PA must not be adapted yet");
  assert(newSt.medicalFlag === null, `Missing medicalFlag must be null, got ${newSt.medicalFlag}`);

  // Already kboAdapted -> 100 even with 0 PA
  newcomer.kboAdapted = true;
  newcomer.rec.pa = 0;
  const adaptedSt = off.getForeignAdaptationStatus(newcomer);
  assert(adaptedSt.adaptationScore === 100 && adaptedSt.adapted === true, `kboAdapted must give 100, got ${JSON.stringify(adaptedSt)}`);

  // Legacy player missing foreignProfile, medicalFlag, _foreignPressureAlertYear
  const legacy = {
    id: "F_LEGACY_99",
    name: "레거시외인",
    type: "pitcher",
    nationality: "USA",
    age: 29,
    rec: { ip: 10 },
    career: []
  };
  const legSt = off.getForeignAdaptationStatus(legacy);
  assert(legSt && Number.isInteger(legSt.adaptationScore) && legSt.adaptationScore >= 0 && legSt.adaptationScore <= 100, `Legacy adaptationScore invalid: ${JSON.stringify(legSt)}`);
  assert(legSt.medicalFlag === null, "Legacy medicalFlag must default to null");
});

test("4. processWeeklyForeignAdaptation graduation (+4 morale, once-only) & replacement pressure idempotency", () => {
  const off = GM.Offseason;
  assert(typeof off.processWeeklyForeignAdaptation === "function", "processWeeklyForeignAdaptation must be exported");

  const ctx = GM.Setup.createNewGameContext({ userTeamId: "LG", year: 2025, seed: 303 });
  const curYear = ctx.currentYear;
  ctx.currentDate = `${curYear}-05-15`;
  const userTeam = ctx.getTeam("LG");
  const aiTeam = ctx.getTeam("KIA");

  const userForeigns = userTeam.getAllPlayers().filter((p) => p.nationality && p.nationality !== "KOR" && !p.isAsianQuarter);
  assert(userForeigns.length >= 2, "User team must have at least 2 foreign players");
  const gradPlayer = userForeigns[0];
  const urgentPlayer = userForeigns[1];

  // Configure gradPlayer to graduate this week
  off.ensureForeignProfile(gradPlayer);
  gradPlayer.foreignProfile.adaptTrait = "NORMAL";
  gradPlayer.kboAdapted = false;
  gradPlayer.morale = 70;
  gradPlayer.injury = null;
  gradPlayer.rec = gradPlayer.rec || {};
  if (gradPlayer.type === "pitcher") gradPlayer.rec.ip = 35; // threshold 30
  else gradPlayer.rec.pa = 55; // threshold 50

  // Configure urgentPlayer to trigger URGENT replacement pressure (6-week injury)
  off.ensureForeignProfile(urgentPlayer);
  urgentPlayer.kboAdapted = true;
  urgentPlayer.injury = { active: true, weeksLeft: 7, name: "팔꿈치 염좌" };
  delete urgentPlayer._foreignPressureAlertYear;

  // Configure an AI foreign player to graduate (should graduate silently without user event)
  const aiForeign = aiTeam.getAllPlayers().find((p) => p.nationality && p.nationality !== "KOR" && !p.isAsianQuarter);
  assert(aiForeign, "AI team must have a foreign player");
  off.ensureForeignProfile(aiForeign);
  aiForeign.foreignProfile.adaptTrait = "FAST";
  aiForeign.kboAdapted = false;
  aiForeign.morale = 68;
  aiForeign.rec = aiForeign.rec || {};
  if (aiForeign.type === "pitcher") aiForeign.rec.ip = 20;
  else aiForeign.rec.pa = 30;

  // First weekly pass
  const events1 = off.processWeeklyForeignAdaptation(ctx);
  assert(Array.isArray(events1), "processWeeklyForeignAdaptation must return an array");
  assert(gradPlayer.kboAdapted === true, "gradPlayer.kboAdapted must become true");
  assert(gradPlayer.morale === 74, `gradPlayer.morale must increase by +4 to 74, got ${gradPlayer.morale}`);
  assert(aiForeign.kboAdapted === true && aiForeign.morale === 72, "AI foreign player must also graduate and gain +4 morale");

  const adaptedEvts = events1.filter((e) => e.type === "FOREIGN_ADAPTED");
  assert(adaptedEvts.length === 1 && adaptedEvts[0].playerId === gradPlayer.id, `Expected 1 user FOREIGN_ADAPTED event for ${gradPlayer.id}, got ${JSON.stringify(adaptedEvts)}`);
  assert(!adaptedEvts.some((e) => e.teamId === aiTeam.id), "AI graduation must not emit user-facing event");

  const pressureEvts = events1.filter((e) => e.type === "FOREIGN_REPLACE_PRESSURE");
  assert(pressureEvts.length === 1 && pressureEvts[0].playerId === urgentPlayer.id, `Expected 1 FOREIGN_REPLACE_PRESSURE event for ${urgentPlayer.id}, got ${JSON.stringify(pressureEvts)}`);
  assert(urgentPlayer._foreignPressureAlertYear === curYear, `_foreignPressureAlertYear must be recorded as ${curYear}, got ${urgentPlayer._foreignPressureAlertYear}`);

  // Second weekly pass in same year -> idempotent (no duplicate graduation or pressure alert)
  const events2 = off.processWeeklyForeignAdaptation(ctx);
  assert(events2.filter((e) => e.playerId === gradPlayer.id && e.type === "FOREIGN_ADAPTED").length === 0, "FOREIGN_ADAPTED must not repeat");
  assert(gradPlayer.morale === 74, "gradPlayer.morale must not increase again");
  assert(events2.filter((e) => e.playerId === urgentPlayer.id && e.type === "FOREIGN_REPLACE_PRESSURE").length === 0, "FOREIGN_REPLACE_PRESSURE must not repeat in same year");

  // Next season -> pressure alert can fire again once
  ctx.currentYear = curYear + 1;
  ctx.currentDate = `${curYear + 1}-04-10`;
  const events3 = off.processWeeklyForeignAdaptation(ctx);
  assert(events3.filter((e) => e.playerId === urgentPlayer.id && e.type === "FOREIGN_REPLACE_PRESSURE").length === 1, "FOREIGN_REPLACE_PRESSURE should fire again in new season");
  assert(urgentPlayer._foreignPressureAlertYear === curYear + 1, `_foreignPressureAlertYear must update to ${curYear + 1}`);
});

test("5. runKBOWeeklySim returns foreignAdaptationEvents and advanceDays forwards them without duplicating next week", () => {
  const off = GM.Offseason;

  // 5-a) Direct runKBOWeeklySim check
  {
    const ctx = GM.Setup.createNewGameContext({ userTeamId: "LG", year: 2025, seed: 505 });
    ctx.currentDate = `${ctx.currentYear}-04-10`;
    ctx.currentWeek = 2;
    const userTeam = ctx.getTeam("LG");
    const gradPlayer = userTeam.getAllPlayers().find((p) => p.nationality && p.nationality !== "KOR" && !p.isAsianQuarter);
    assert(gradPlayer, "User team must have a foreign player");

    off.ensureForeignProfile(gradPlayer);
    gradPlayer.foreignProfile.adaptTrait = "NORMAL";
    gradPlayer.kboAdapted = false;
    gradPlayer.morale = 70;
    gradPlayer.injury = null;
    gradPlayer.rec = gradPlayer.rec || {};
    if (gradPlayer.type === "pitcher") gradPlayer.rec.ip = 35;
    else gradPlayer.rec.pa = 55;

    const kboRes = GM.runKBOWeeklySim(ctx);
    assert(Array.isArray(kboRes.foreignAdaptationEvents), "runKBOWeeklySim must return foreignAdaptationEvents array");
    assert(gradPlayer.kboAdapted === true, "runKBOWeeklySim must graduate newcomer who reached threshold");
    assert(
      kboRes.foreignAdaptationEvents.some((e) => e.type === "FOREIGN_ADAPTED" && e.playerId === gradPlayer.id),
      `Expected FOREIGN_ADAPTED for ${gradPlayer.id}, got ${JSON.stringify(kboRes.foreignAdaptationEvents)}`
    );
  }

  // 5-b) advanceDays during regular season forwards both event types once and does not duplicate on next week
  {
    const ctx = GM.Setup.createNewGameContext({ userTeamId: "LG", year: 2025, seed: 506 });
    ctx.currentDate = `${ctx.currentYear}-04-10`;
    ctx.currentWeek = 2;
    ctx._regSeasonDayCounter = 0;
    const userTeam = ctx.getTeam("LG");
    const foreigns = userTeam.getAllPlayers().filter((p) => p.nationality && p.nationality !== "KOR" && !p.isAsianQuarter);
    assert(foreigns.length >= 2, "User team must have at least 2 foreign players");

    const pGrad = foreigns[0];
    const pUrgent = foreigns[1];

    off.ensureForeignProfile(pGrad);
    pGrad.foreignProfile.adaptTrait = "NORMAL";
    pGrad.kboAdapted = false;
    pGrad.morale = 70;
    pGrad.injury = null;
    pGrad.rec = pGrad.rec || {};
    if (pGrad.type === "pitcher") pGrad.rec.ip = 35;
    else pGrad.rec.pa = 55;

    off.ensureForeignProfile(pUrgent);
    pUrgent.kboAdapted = true;
    pUrgent.injury = { active: true, weeksLeft: 8, daysLeft: 56, name: "팔꿈치 염좌" };
    delete pUrgent._foreignPressureAlertYear;

    const res1 = GM.Setup.advanceDays(ctx, 7, { skipMacroPools: true });
    assert(res1 && Array.isArray(res1.dailyEvents), "advanceDays must return dailyEvents array");
    assert(
      res1.dailyEvents.some((e) => e.type === "FOREIGN_ADAPTED" && e.playerId === pGrad.id),
      `advanceDays week 1 must forward FOREIGN_ADAPTED for ${pGrad.id}, got ${JSON.stringify(res1.dailyEvents)}`
    );
    assert(
      res1.dailyEvents.some((e) => e.type === "FOREIGN_REPLACE_PRESSURE" && e.playerId === pUrgent.id),
      `advanceDays week 1 must forward FOREIGN_REPLACE_PRESSURE for ${pUrgent.id}, got ${JSON.stringify(res1.dailyEvents)}`
    );

    const res2 = GM.Setup.advanceDays(ctx, 7, { skipMacroPools: true });
    assert(
      !res2.dailyEvents.some((e) => e.type === "FOREIGN_ADAPTED" && e.playerId === pGrad.id),
      "advanceDays week 2 must not duplicate FOREIGN_ADAPTED"
    );
    assert(
      !res2.dailyEvents.some((e) => e.type === "FOREIGN_REPLACE_PRESSURE" && e.playerId === pUrgent.id),
      "advanceDays week 2 must not duplicate FOREIGN_REPLACE_PRESSURE"
    );
  }
});

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
