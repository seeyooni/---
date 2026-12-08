/**
 * FA 20인/25인 보호선수 명단 자동보호(제외) 규정 검증 테스트
 * - 당해 FA 계약선수(외부 영입·원소속 잔류, 11~12월 → 1월 스토브리그 경계 포함)
 * - 군 복무(상무) 선수
 * 위 선수는 20/25인 보호명단 정원(슬롯)에서 자동 제외되며, 보상선수 지명 대상에서도 제외된다.
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
function createEnv() {
  const sandbox = {
    console, Math, Date, JSON, Array, Object, String, Number, Boolean,
    RegExp, Map, Set, Error, TypeError, parseInt, parseFloat, isNaN, isFinite,
    setTimeout, clearTimeout
  };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  vm.createContext(sandbox);
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const scripts = [...html.matchAll(/<script\s+src="(src\/gm-[^"]+\.js)"/g)].map((m) => m[1]);
  for (const rel of scripts) {
    if (path.basename(rel).startsWith("gm-ui")) continue;
    vm.runInContext(fs.readFileSync(path.join(ROOT, rel), "utf8"), sandbox, { filename: rel });
  }
  return sandbox.KBO_GM;
}

let passed = 0;
let failed = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`PASS: ${name}`);
    passed++;
  } catch (e) {
    console.error(`FAIL: ${name}\n  ${e.message}`);
    failed++;
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg || "assertion failed");
}

const GM = createEnv();

function makeCtx(dateIso = "2025-01-10") {
  const ctx = GM.Setup.createGameContextSync({
    slotId: "test_fa_prot",
    userTeamId: "KIA",
    gmName: "테스터",
    gmTrait: "DATA_ANALYST",
    difficulty: "NORMAL"
  });
  ctx.currentDate = dateIso;
  ctx.currentYear = Number(dateIso.slice(0, 4));
  return ctx;
}

function pickDomesticPlayer(team) {
  return team.roster1G.find(
    (p) => (!p.nationality || p.nationality === "KOR") && !p.isAsianQuarter && p.status === "1GUN" && !(p.draftInfo && Number(p.draftInfo.year) >= 2025)
  );
}

test("1. 당해 FA 계약선수(12월 계약 → 1월 확인)는 20/25인 슬롯에서 제외되고 자동보호된다", () => {
  const ctx = makeCtx("2025-01-10");
  const team = ctx.getUserTeam();
  const faSigned = pickDomesticPlayer(team);
  assert(faSigned, "국내 1군 선수 없음");
  faSigned.status = "1GUN";
  faSigned.acquiredVia = { type: "FA", date: "2024-12-15", fromTeamId: "LG" };

  // 미리 수동 보호명단에 들어있던 상태여도 정리되어야 한다
  team.customProtectedIds = { FA_20: [faSigned.id], FA_25: [faSigned.id], DRAFT_35: [] };

  const autoRes = GM.Extensions.autoFillProtectedPlayers(ctx, team.id, "FA_20");
  assert(autoRes.ok, "autoFill FA_20 failed");
  assert(!autoRes.protectedIds.includes(faSigned.id), "당해 FA 계약선수가 20인 수동 보호명단 슬롯을 차지함");
  assert(autoRes.protectedIds.length === 20, `20인 수동 보호명단 정원은 20명이어야 함 (실제: ${autoRes.protectedIds.length})`);

  const st20 = GM.Extensions.getTeamProtectionState(ctx, team.id, "FA_20");
  assert(st20.protectedPlayers.length === 20, `FA_20 보호 지정 인원은 20명이어야 함 (실제: ${st20.protectedPlayers.length})`);
  assert(!st20.protectedPlayers.some((p) => p.id === faSigned.id), "FA_20 protectedPlayers에 당해 FA 선수가 포함됨");
  assert(!st20.exposedPlayers.some((p) => p.id === faSigned.id), "FA_20 exposedPlayers(보상 노출)에 당해 FA 선수가 포함됨");
  assert(st20.autoProtectedPlayers.some((p) => p.id === faSigned.id), "FA_20 autoProtectedPlayers에 당해 FA 선수가 누락됨");

  const tog = GM.Extensions.toggleProtectedPlayer(ctx, team.id, faSigned.id, "FA_20");
  assert(!tog.ok, "당해 FA 계약선수를 20인 보호명단에 수동 편입할 수 없어야 함");
});

test("2. 군 복무(상무) 선수는 20/25인 보호명단에서 제외되고 자동보호에 표시된다", () => {
  const ctx = makeCtx("2025-01-10");
  const team = ctx.getUserTeam();
  const milCandidate = team.getAllPlayers().find(
    (p) => (!p.nationality || p.nationality === "KOR") && !p.isAsianQuarter && p.age >= 19 && p.age <= 26
  );
  assert(milCandidate, "군 입대 테스트용 후보 없음");
  milCandidate.militaryStatus = "UNFULFILLED";
  const enlistRes = GM.Extensions.enlistPlayerToSangmu(ctx, team.id, milCandidate.id);
  assert(enlistRes.ok, `상무 입대 실패: ${enlistRes.reason}`);

  const st25 = GM.Extensions.getTeamProtectionState(ctx, team.id, "FA_25");
  assert(st25.protectedPlayers.length === 25, `FA_25 보호 지정 인원은 25명이어야 함 (실제: ${st25.protectedPlayers.length})`);
  assert(!st25.protectedPlayers.some((p) => p.id === milCandidate.id), "군 복무 선수가 25인 보호명단에 포함됨");
  assert(!st25.exposedPlayers.some((p) => p.id === milCandidate.id), "군 복무 선수가 노출 명단에 포함됨");
  assert(st25.autoProtectedPlayers.some((p) => p.id === milCandidate.id), "군 복무 선수가 autoProtectedPlayers에 누락됨");
});

test("3. executeFACompensation은 당해 FA 계약선수·군 복무 선수를 보상선수로 지명하지 않는다", () => {
  const ctx = makeCtx("2025-01-12");
  const signingTeam = ctx.getUserTeam();
  const formerTeam = ctx.getTeam("LG");

  // 최상급 능력치의 당해 FA 계약선수 (보호명단에 수동 등록하지 않음)
  const earlierFa = pickDomesticPlayer(signingTeam);
  assert(earlierFa, "국내 1군 선수 없음");
  earlierFa.status = "1GUN";
  earlierFa.acquiredVia = { type: "FA", date: "2024-11-28", fromTeamId: "SSG" };
  earlierFa.ovr = 99;
  earlierFa.potential = 99;
  earlierFa.getTrueOvr = () => 99;

  // 방금 영입한 또 다른 A등급 외부 FA 선수
  const newFa = pickDomesticPlayer(formerTeam);
  newFa.faProfile = { faGrade: "A", prevSalary: 50000 };

  GM.Extensions.autoFillProtectedPlayers(ctx, signingTeam.id, "FA_20");
  // 수동 보호명단에서 earlierFa를 빼놓은 상태(자동보호이므로 20인 밖)에서도 보상선수로 지명되면 안 된다
  signingTeam.customProtectedIds.FA_20 = signingTeam.customProtectedIds.FA_20.filter((id) => id !== earlierFa.id);
  const comp = GM.Offseason.executeFACompensation(ctx, signingTeam, formerTeam, newFa, { rng: () => 0.99 });
  assert(comp, "보상 처리 결과 없음");
  assert(
    !comp.compensatedPlayer || comp.compensatedPlayer.playerId !== earlierFa.id,
    `당해 FA 계약선수(${earlierFa.name})가 보상선수로 지명됨!`
  );
});

test("4. 다음 시즌 스토브리그(1년 뒤)에는 작년 FA 계약선수가 일반 보호/노출 대상으로 돌아온다", () => {
  const ctx = makeCtx("2025-11-20"); // 2026 스토브리그
  const team = ctx.getUserTeam();
  const lastYearFa = pickDomesticPlayer(team);
  assert(lastYearFa, "국내 1군 선수 없음");
  lastYearFa.status = "1GUN";
  lastYearFa.acquiredVia = { type: "FA", date: "2024-12-15", fromTeamId: "LG" }; // 2025 스토브리그 계약

  const st20 = GM.Extensions.getTeamProtectionState(ctx, team.id, "FA_20");
  assert(
    !st20.autoProtectedPlayers.some((p) => p.id === lastYearFa.id),
    "전년도 FA 계약선수가 다음 시즌에도 자동보호로 남아있음"
  );
  assert(
    st20.protectedPlayers.some((p) => p.id === lastYearFa.id) || st20.exposedPlayers.some((p) => p.id === lastYearFa.id),
    "전년도 FA 계약선수가 보호/노출 대상에 없음"
  );
});

test("5. [제172조 ①] FA 등급 판정 — A+C 예외 B등급, 2회차 순위 무관 B(직전 C만 C), 3회차 C, 35세+ 신규 C", () => {
  const dummy = { id: "T1", name: "테스트", age: 29, ovr: 78, salary: 20000, getTrueOvr: () => 78 };
  const ac = GM.FA.determineGrade(dummy, { faCount: 1, clubSalaryRank: 2, leagueSalaryRank: 65 });
  assert(ac.grade === "B", `A순위+C순위 예외는 B등급이어야 함 (실제: ${ac.grade})`);

  const ca = GM.FA.determineGrade(dummy, { faCount: 1, clubSalaryRank: 12, leagueSalaryRank: 25 });
  assert(ca.grade === "B", `C순위+A순위 예외는 B등급이어야 함 (실제: ${ca.grade})`);

  const secondB = GM.FA.determineGrade(dummy, { faCount: 2, prevGrade: "A", clubSalaryRank: 15, leagueSalaryRank: 80 });
  assert(secondB.grade === "B", `2회차 FA(직전 A)는 연봉 순위와 무관하게 B등급이어야 함 (실제: ${secondB.grade})`);

  const secondC = GM.FA.determineGrade(dummy, { faCount: 2, prevGrade: "C", clubSalaryRank: 1, leagueSalaryRank: 5 });
  assert(secondC.grade === "C", `2회차 FA(직전 C)는 C등급 유지여야 함 (실제: ${secondC.grade})`);

  const third = GM.FA.determineGrade(dummy, { faCount: 3, prevGrade: "A", clubSalaryRank: 1, leagueSalaryRank: 1 });
  assert(third.grade === "C", `3회차 FA는 자동 C등급이어야 함 (실제: ${third.grade})`);

  const oldNew = GM.FA.determineGrade({ ...dummy, age: 35 }, { faCount: 1, clubSalaryRank: 1, leagueSalaryRank: 1 });
  assert(oldNew.grade === "C", `만 35세 이상 신규 FA는 자동 C등급이어야 함 (실제: ${oldNew.grade})`);
});

test("6. [제172조 ⑧ · 제181조 ④] 2월 1일 이후 당해 신인(전년 9월 지명) 및 당해 2차 드래프트 지명자 자동 제외", () => {
  const ctx = makeCtx("2025-02-05"); // 2025 시즌 2월 1일 이후
  const team = ctx.getUserTeam();
  const rookie = pickDomesticPlayer(team);
  rookie.draftInfo = { year: 2024, round: 1, pickInRound: 1, overallPick: 1 }; // 2024년 9월 지명 → 2025 신인

  const sdPlayer = team.roster1G.find((p) => p.id !== rookie.id && (!p.nationality || p.nationality === "KOR") && !p.isAsianQuarter);
  sdPlayer.acquiredVia = { type: "SECONDARY_DRAFT", date: "2024-11-12", fromTeamId: "LG" };

  assert(GM.Extensions.isFAProtectionExcluded(rookie, ctx), "2월 1일 이후 당해 신인(2024년 9월 지명)이 FA 보호명단에서 제외되어야 함");
  assert(GM.Extensions.isFAProtectionExcluded(sdPlayer, ctx), "당해 2차 드래프트 지명자가 FA 보호명단에서 제외되어야 함");
  assert(GM.Extensions.getFAAutoProtectReason(sdPlayer, ctx) === "2차 드래프트", "2차 드래프트 자동보호 사유 배지 누락");
});

test("7. [제174조] 타구단 영입 FA는 계약 후 1년간 트레이드 불가 (원소속 잔류·1년 경과 후 허용)", () => {
  const ctx = makeCtx("2025-06-01");
  const team = ctx.getUserTeam();
  const p = pickDomesticPlayer(team);

  p.teamId = team.id;
  p.acquiredVia = { type: "FA", date: "2024-12-10", fromTeamId: "LG" }; // 타구단 영입, 6개월 경과
  assert(GM.Setup.isExternalFATradeLocked(p, ctx), "타구단 영입 FA는 계약 후 1년간 트레이드 불가여야 함");

  const execRes = GM.Setup.executePackageTrade(ctx, {
    targetTeamId: "LG",
    myPlayerIds: [p.id],
    targetPlayerIds: [ctx.getTeam("LG").roster1G[0].id]
  });
  assert(!execRes.ok && String(execRes.reason).includes("제174조"), `제174조 트레이드 차단이 동작하지 않음: ${execRes.reason}`);

  // 원소속 잔류 FA는 1년 제한 없음
  p.acquiredVia = { type: "FA", date: "2024-12-10", fromTeamId: team.id };
  assert(!GM.Setup.isExternalFATradeLocked(p, ctx), "원소속 잔류 FA는 제174조 트레이드 제한 대상이 아님");

  // 1년 경과 후 해제
  p.acquiredVia = { type: "FA", date: "2024-05-01", fromTeamId: "LG" };
  assert(!GM.Setup.isExternalFATradeLocked(p, ctx), "계약 후 1년 경과한 외부 FA는 트레이드 가능해야 함");
});

test("8. [제177조 ① · 제178조] 2차 드래프트 35인 보호명단: 전역 베테랑·5년차+ 군보류는 35인 대상, 1~3년차·4년차 군보류는 자동제외", () => {
  const ctx = makeCtx("2025-11-07");
  const team = ctx.getUserTeam();
  const domestics = team.roster1G.filter((p) => (!p.nationality || p.nationality === "KOR") && !p.isAsianQuarter);
  const vetDischarged = domestics[0];
  vetDischarged.draftInfo = { year: 2016 }; // 9년차
  vetDischarged.enlistedDate = "2019-12-01";
  vetDischarged.militaryStatus = "FULFILLED";
  vetDischarged.status = "1GUN";

  const fourthYrMil = domestics[1];
  fourthYrMil.draftInfo = { year: 2021 }; // 4년차
  fourthYrMil.enlistedDate = "2023-12-01";
  fourthYrMil.militaryStatus = "FULFILLED";

  const fifthYrMilServing = domestics[2];
  fifthYrMilServing.draftInfo = { year: 2019 }; // 6년차
  fifthYrMilServing.status = "MILITARY";
  fifthYrMilServing.militaryStatus = "SERVING";

  assert(!GM.Extensions.isDraft35AutoExempt(vetDischarged, ctx), "전역한 베테랑(9년차)이 enlistedDate 때문에 영구 자동제외되면 안 됨");
  assert(GM.Extensions.isDraft35AutoExempt(fourthYrMil, ctx), "입단 4년차 군보류 이력자는 2차 드래프트 자동제외여야 함");
  assert(!GM.Extensions.isDraft35AutoExempt(fifthYrMilServing, ctx), "입단 5년차 이상 군보류 선수는 2차 드래프트 35인 보호 대상이어야 함");

  const st35 = GM.Extensions.getTeamProtectionState(ctx, team.id, "DRAFT_35");
  const eng35 = GM.Extensions.buildTeam35ManProtection(ctx, team);
  assert(
    st35.autoExemptPlayers.some((p) => p.id === fourthYrMil.id) && eng35.autoExemptIds.includes(fourthYrMil.id),
    "UI(getTeamProtectionState)와 엔진(buildTeam35ManProtection)의 2차 드래프트 자동제외가 일치해야 함"
  );
  assert(
    !st35.autoExemptPlayers.some((p) => p.id === vetDischarged.id) && !eng35.autoExemptIds.includes(vetDischarged.id),
    "전역 베테랑은 UI와 엔진 모두 35인 대상이어야 함"
  );
});

test("9. 유저 구단 FA 유출 시 보상선택 대기열 등록 및 보상선수/전액금전 선택 정산", () => {
  const ctx = makeCtx("2025-12-10");
  const userTeam = ctx.getUserTeam();
  const signingTeam = ctx.kboTeams.find((t) => t.id !== userTeam.id);

  const lostFa = pickDomesticPlayer(signingTeam);
  lostFa.salary = 60000;
  lostFa.faProfile = { faGrade: "A", currentSalary: 60000 };
  lostFa.acquiredVia = { type: "FA", date: "2025-12-10", fromTeamId: userTeam.id };

  const comp = GM.Offseason.executeFACompensation(ctx, signingTeam, userTeam, lostFa);
  assert(comp.pendingUserChoice === true, "유저 구단 FA 유출은 즉시 자동 처리 대신 대기열에 등록");
  assert(Array.isArray(ctx.pendingFACompensations) && ctx.pendingFACompensations.length === 1, "대기열 1건");

  const rec = ctx.pendingFACompensations[0];
  assert(rec.exposedPlayerIds.length > 0, "상대 구단 20인 외 노출 선수 존재");
  const pickId = rec.exposedPlayerIds[0];
  const budgetBefore = userTeam.budget;
  const resolved = GM.Offseason.resolveUserFACompensation(ctx, rec.id, { mode: "PLAYER", playerId: pickId });
  assert(resolved.ok === true && resolved.mode === "PLAYER", "보상선수 지명 성공");
  assert(userTeam.getAllPlayers().some((p) => p.id === pickId), "지명한 보상선수가 유저 구단에 합류");
  assert(!signingTeam.getAllPlayers().some((p) => p.id === pickId), "상대 구단 로스터에서 제거");
  assert(userTeam.budget === budgetBefore + rec.cashWithPlayer, "보상금 200% 합산 정산");
  assert(ctx.pendingFACompensations.length === 0, "확정 후 대기열 제거");

  // 전액 금전보상 선택 경로 검증
  const lostFaB = signingTeam.roster1G.find((p) => p.id !== lostFa.id && (!p.nationality || p.nationality === "KOR"));
  lostFaB.salary = 40000;
  lostFaB.faProfile = { faGrade: "B", currentSalary: 40000 };
  lostFaB.acquiredVia = { type: "FA", date: "2025-12-10", fromTeamId: userTeam.id };
  const compB = GM.Offseason.executeFACompensation(ctx, signingTeam, userTeam, lostFaB);
  assert(compB.pendingUserChoice === true, "B등급도 선택 대기열 등록");
  const recB = ctx.pendingFACompensations[0];
  const budgetBeforeB = userTeam.budget;
  const resCash = GM.Offseason.resolveUserFACompensation(ctx, recB.id, { mode: "CASH_ONLY" });
  assert(resCash.ok === true && resCash.mode === "CASH_ONLY", "전액 금전보상 성공");
  assert(userTeam.budget === budgetBeforeB + recB.cashOnly, "B등급 전액 금전보상(200%) 정산");
});

test("10. KBO 제181조 ③: 2차 드래프트 1~2R 지명 선수는 의무등록 미충족 시 1년간 트레이드 금지", () => {
  const ctx = makeCtx("2026-06-01");
  const team = ctx.getUserTeam();
  const r1 = pickDomesticPlayer(team);
  r1.acquiredVia = { type: "SECONDARY_DRAFT", date: "2025-11-20", fromTeamId: "SSG" };
  r1.secondaryDraftObligation = { round: 1, requiredDays: 50, registeredDays: 10, ilDays: 0, fulfilled: false, deadlineYear: 2027 };
  assert(GM.Setup.isSecondaryDraftTradeLocked(r1, ctx) === true, "1R 의무등록 미충족 + 1년 이내 → 트레이드 금지");

  r1.secondaryDraftObligation.fulfilled = true;
  assert(GM.Setup.isSecondaryDraftTradeLocked(r1, ctx) === false, "의무등록 충족 시 트레이드 허용");

  const r3 = team.roster1G.find((p) => p.id !== r1.id && (!p.nationality || p.nationality === "KOR"));
  r3.acquiredVia = { type: "SECONDARY_DRAFT", date: "2025-11-20", fromTeamId: "SSG" };
  r3.secondaryDraftObligation = { round: 3, requiredDays: 0, registeredDays: 0, ilDays: 0, fulfilled: false, deadlineYear: 2027 };
  assert(GM.Setup.isSecondaryDraftTradeLocked(r3, ctx) === false, "3R 이하는 트레이드 제한 예외");
});

test("11. 정규시즌 웨이버 공시 풀 클레임 및 7일 만료 이관", () => {
  const ctx = makeCtx("2025-05-10");
  const userTeam = ctx.getUserTeam();
  const otherTeam = ctx.kboTeams.find((t) => t.id !== userTeam.id);

  const wPlayer = otherTeam.roster2G.find((p) => !p.nationality || p.nationality === "KOR");
  assert(wPlayer, "타구단 2군 선수 존재");
  otherTeam.roster2G = otherTeam.roster2G.filter((p) => p.id !== wPlayer.id);
  ctx.waiverPool = [{
    player: wPlayer,
    fromTeamId: otherTeam.id,
    fromTeamName: otherTeam.name,
    postedDate: "2025-05-10",
    expiresDate: "2025-05-17"
  }];

  const bBefore = userTeam.budget;
  const claim = GM.Setup.claimWaiverPlayer(ctx, wPlayer.id, userTeam.id);
  assert(claim.ok === true, "유저 구단 웨이버 클레임 성공");
  assert(userTeam.getAllPlayers().some((p) => p.id === wPlayer.id), "클레임 선수 유저 로스터 합류");
  assert(userTeam.budget === bBefore - 400, "이적료 300만 + 이사비 100만 = 400만원 차감");
  assert(ctx.waiverPool.length === 0, "클레임 후 웨이버 풀에서 제거");

  // 7일 만료 시 releasedPool로 이관
  const wPlayer2 = otherTeam.roster2G.find((p) => !p.nationality || p.nationality === "KOR");
  otherTeam.roster2G = otherTeam.roster2G.filter((p) => p.id !== wPlayer2.id);
  ctx.waiverPool = [{
    player: wPlayer2,
    fromTeamId: otherTeam.id,
    fromTeamName: otherTeam.name,
    postedDate: "2025-05-01",
    expiresDate: "2025-05-08"
  }];
  ctx.currentDate = "2025-05-10";
  const expired = GM.Setup.expireWaiverPool(ctx);
  assert(expired === 1 && ctx.waiverPool.length === 0, "기한 만료 시 웨이버 풀에서 제거");
  assert((ctx.releasedPool || []).some((p) => p.id === wPlayer2.id), "만료 선수는 자유계약(방출) 풀로 이관");
});

test("12. 결정 대기함(Assistant) 연동: FA 보상 선택(mustDo) · 웨이버 공시(recommended) · 일괄 정산", () => {
  const ctx = makeCtx("2025-12-12");
  const userTeam = ctx.getUserTeam();
  const otherTeam = ctx.kboTeams.find((t) => t.id !== userTeam.id);

  const lostFa = pickDomesticPlayer(otherTeam);
  lostFa.salary = 50000;
  lostFa.faProfile = { faGrade: "A", currentSalary: 50000 };
  lostFa.acquiredVia = { type: "FA", date: "2025-12-12", fromTeamId: userTeam.id };
  GM.Offseason.executeFACompensation(ctx, otherTeam, userTeam, lostFa);

  const wPlayer = otherTeam.roster2G.find((p) => !p.nationality || p.nationality === "KOR");
  ctx.waiverPool = [{
    player: wPlayer,
    fromTeamId: otherTeam.id,
    fromTeamName: otherTeam.name,
    postedDate: "2025-12-10",
    expiresDate: "2025-12-17"
  }];

  const brief = GM.Assistant.getTodayTasks(ctx);
  assert(brief.mustDo.some((t) => t.id === "FA_COMPENSATION_CHOICE"), "FA 보상 선택이 mustDo에 노출");
  assert(brief.recommended.some((t) => t.id === "WAIVER_CLAIM_AVAILABLE"), "웨이버 공시가 recommended에 노출");

  const qa = GM.Assistant.executeAssistantQuickAction(ctx, "FA_COMPENSATION_CHOICE");
  assert(qa && qa.ok === true, "FA_COMPENSATION_CHOICE 빠른 실행 성공");
  assert(ctx.pendingFACompensations.length === 0, "빠른 실행 후 FA 보상 대기열 비워짐");
});

console.log(`\nSummary: ${passed}/${passed + failed} passed`);
if (failed > 0) process.exit(1);
