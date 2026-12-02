/* KBO 2차 드래프트 (11/5~10 보호명단 확정 → 11/11~13 순번제 본 지명 + 감독/코치 추천) 테스트 */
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

function makeCtx(teamId, dateStr, seed) {
  const ctx = GM.Setup.createNewGameContext({ userTeamId: teamId, seed });
  ctx.currentYear = Number(dateStr.slice(0, 4));
  ctx.currentDate = dateStr;
  return ctx;
}

test("1. 일정 게이트: 11/5~10 보호명단 제출(PROTECT_SUBMIT) → 11/11 본 지명(DRAFT_LIVE) → 짝수해 휴식기", () => {
  const ctx = makeCtx("LG", "2025-11-04", 101);
  const pre = GM.Setup.canPickSecondaryDraftNow("2025-11-04", ctx);
  assert(pre.phase === "BEFORE" && !pre.allowed && !pre.inSubmitPeriod, `expected BEFORE, got ${pre.phase}`);

  const sub = GM.Setup.canPickSecondaryDraftNow("2025-11-05", ctx);
  assert(sub.phase === "PROTECT_SUBMIT" && sub.inSubmitPeriod && !sub.allowed, `expected PROTECT_SUBMIT, got ${sub.phase}`);

  const subEnd = GM.Setup.canPickSecondaryDraftNow("2025-11-10", ctx);
  assert(subEnd.phase === "PROTECT_SUBMIT" && subEnd.inSubmitPeriod && !subEnd.allowed, "11/10 should still be PROTECT_SUBMIT");

  const live = GM.Setup.canPickSecondaryDraftNow("2025-11-11", ctx);
  assert(live.phase === "DRAFT_LIVE" && live.allowed && live.inPeriod, `expected DRAFT_LIVE, got ${live.phase}`);

  const rest = GM.Setup.canPickSecondaryDraftNow("2026-11-11", ctx);
  assert(rest.phase === "REST_YEAR" && !rest.allowed, `expected REST_YEAR, got ${rest.phase}`);
});

test("2. 35인 보호명단 확정·잠금 시 DRAFT_35 편집 차단(FA_20은 정상 동작)", () => {
  const ctx = makeCtx("LG", "2025-11-06", 102);
  const userTeam = ctx.getUserTeam();
  const lockRes = GM.Extensions.lockSecondaryDraftProtection(ctx);
  assert(lockRes.ok && lockRes.protectedCount > 0, "lockSecondaryDraftProtection failed");
  assert(ctx.secondaryDraftProtectLockedYear === 2025, "lock year not set");

  const autoRes = GM.Extensions.autoFillProtectedPlayers(ctx, userTeam.id, "DRAFT_35");
  assert(!autoRes.ok && autoRes.locked, "DRAFT_35 autofill must be blocked after lock");

  const somePid = userTeam.getAllPlayers()[0].id;
  const togRes = GM.Extensions.toggleProtectedPlayer(ctx, userTeam.id, somePid, "DRAFT_35");
  assert(!togRes.ok && togRes.locked, "DRAFT_35 toggle must be blocked after lock");

  const faAuto = GM.Extensions.autoFillProtectedPlayers(ctx, userTeam.id, "FA_20");
  assert(faAuto.ok, "FA_20 should remain editable after DRAFT_35 lock");
});

test("3. 감독·투수코치·타격코치 추천: 남길 인원(keep/swapOut) 및 가져올 인원(targets) 생성", () => {
  const ctx = makeCtx("KIA", "2025-11-07", 103);
  const rec = GM.Extensions.getSecondaryDraftCoachRecommendations(ctx);
  assert(rec && typeof rec.managerName === "string" && rec.managerName.length > 0, "managerName missing");
  assert(Array.isArray(rec.keep) && rec.keep.length >= 1, `expected keep recommendations, got ${rec.keep && rec.keep.length}`);
  assert(Array.isArray(rec.targets) && rec.targets.length >= 1, `expected target recommendations, got ${rec.targets && rec.targets.length}`);
  assert(rec.targets.every((t) => t.formerTeamId !== ctx.userTeamId), "target must not belong to user team");
  assert(rec.keep.every((k) => k.role && k.coachName && k.player && k.reason), "keep item missing fields");
  assert(rec.targets.every((t) => t.role && t.coachName && t.player && t.reason), "target item missing fields");
});

test("4. 순번제 본 지명: 36슬롯(1~3R + 하위3팀 4R 2명), 유저 차례 정지, 직접 지명/패스, 4명 유출 한도", () => {
  const ctx = makeCtx("LG", "2025-11-11", 104);
  const userTeam = ctx.getUserTeam();
  userTeam.budget = 6000000; // 충분한 여유 예산 확보

  const startRes = GM.Extensions.startSecondaryDraftLive(ctx);
  assert(startRes.ok && startRes.status, `start failed: ${startRes.reason}`);
  assert(startRes.status.totalSlots === 36, `expected 36 slots, got ${startRes.status.totalSlots}`);
  assert(ctx.secondaryDraftProtectLockedYear === 2025, "startSecondaryDraftLive should auto-lock protection");

  // AI 차례를 진행해 우리 구단 1R 차례에 도달
  let safety = 0;
  while (safety++ < 15) {
    const st = GM.Extensions.getSecondaryDraftLiveStatus(ctx);
    if (st.isUserTurn) break;
    const stepRes = GM.Extensions.stepSecondaryDraftPick(ctx);
    assert(stepRes.ok, "AI step failed");
  }
  const userTurnSt = GM.Extensions.getSecondaryDraftLiveStatus(ctx);
  assert(userTurnSt.isUserTurn && userTurnSt.currentSlot.round === 1, "should be user 1R turn");

  // 액션 없이 호출 시 유저 대기 반환
  const waitRes = GM.Extensions.stepSecondaryDraftPick(ctx);
  assert(waitRes.ok && waitRes.awaitingUser, "should pause for user action");

  // 1R 직접 지명
  const target = userTurnSt.availableTargets[0];
  assert(target && target.player, "no target available");
  const budgetBefore = userTeam.budget;
  const pickRes = GM.Extensions.stepSecondaryDraftPick(ctx, { action: "PICK", playerId: target.player.id });
  assert(pickRes.ok && pickRes.event && pickRes.event.type === "PICK", `user pick failed: ${pickRes.reason}`);
  assert(userTeam.budget === budgetBefore - 40000, "1R 4억 fee not deducted");
  assert(target.player.teamId === userTeam.id, "picked player not transferred");
  assert(target.player.secondaryDraftObligation && target.player.secondaryDraftObligation.requiredDays === 50, "1R 50d obligation not set");

  // 2R 유저 차례까지 진행 후 패스 테스트
  safety = 0;
  while (safety++ < 15) {
    const st = GM.Extensions.getSecondaryDraftLiveStatus(ctx);
    if (st.isUserTurn) break;
    GM.Extensions.stepSecondaryDraftPick(ctx);
  }
  const r2St = GM.Extensions.getSecondaryDraftLiveStatus(ctx);
  assert(r2St.isUserTurn && r2St.currentSlot.round === 2, "should reach user 2R turn");
  const passRes = GM.Extensions.stepSecondaryDraftPick(ctx, { action: "PASS" });
  assert(passRes.ok && passRes.event && passRes.event.type === "PASS", "user pass failed");

  // 나머지 자동 완료 + 4명 유출 한도 검증
  const finRes = GM.Extensions.finishSecondaryDraftAuto(ctx);
  assert(finRes.ok && finRes.report && finRes.report.totalSelected > 0, "finishSecondaryDraftAuto failed");
  assert(ctx.secondaryDraftLive.phase === "DONE", "live phase should be DONE");
  assert(ctx.biennialDraftHistory.some((h) => h.year === 2025), "history not recorded");
  Object.values(ctx.secondaryDraftLive.teamLostCount).forEach((cnt) => {
    assert(cnt <= 4, `teamLostCount exceeded 4: ${cnt}`);
  });
});

test("5. advanceDays: 11/11 자동 보호확정 + 개막 이벤트, 11/14 미완료 라이브 드래프트 자동 마감", () => {
  const ctx = makeCtx("SS", "2025-11-10", 105);
  const adv1 = GM.Setup.advanceDays(ctx, 1);
  assert(ctx.currentDate === "2025-11-11", `expected 2025-11-11, got ${ctx.currentDate}`);
  assert(ctx.secondaryDraftProtectLockedYear === 2025, "11/11 should auto-lock protection");
  assert(adv1.dailyEvents.some((e) => e.type === "SECONDARY_DRAFT_OPENED"), "missing SECONDARY_DRAFT_OPENED event");

  // 라이브 시작 후 미완료 상태에서 11/14 도달 시 자동 마감
  GM.Extensions.startSecondaryDraftLive(ctx);
  assert(ctx.secondaryDraftLive.phase === "LIVE", "should be LIVE");
  GM.Setup.advanceDays(ctx, 3);
  assert(ctx.currentDate === "2025-11-14", `expected 2025-11-14, got ${ctx.currentDate}`);
  assert(ctx.secondaryDraftLive.phase === "DONE", "11/14 should auto-finish in-progress live draft");
  assert(ctx.biennialDraftHistory.some((h) => h.year === 2025), "history should be saved on 11/14 auto-finish");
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
console.log(`\nSecondary Draft Live Test: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
