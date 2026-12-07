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

console.log(`\nSummary: ${passed}/${passed + failed} passed`);
if (failed > 0) process.exit(1);
