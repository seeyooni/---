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

console.log(`\nSummary: ${passed}/${passed + failed} passed`);
if (failed > 0) process.exit(1);
