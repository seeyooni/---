/**
 * KBO 규약 감사(경쟁균형세 · 외국인선수 고용규정 · 1군 엔트리/말소 10일) 단위 테스트
 */
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(rootDir, "index.html"), "utf8");
const scripts = [...html.matchAll(/<script\s+src="(src\/gm-[^"]+\.js)"/g)]
  .map((m) => m[1])
  .filter((s) => !s.includes("gm-ui"));

const sandbox = {
  console, Math, Date, JSON, Array, Object, String, Number, Boolean,
  RegExp, Map, Set, Error, TypeError, parseInt, parseFloat, isNaN, isFinite,
  setTimeout, clearTimeout, performance
};
sandbox.globalThis = sandbox;
sandbox.window = sandbox;
sandbox.self = sandbox;
vm.createContext(sandbox);
for (const s of scripts) {
  vm.runInContext(fs.readFileSync(path.join(rootDir, s), "utf8"), sandbox, { filename: s });
}

const GM = sandbox.KBO_GM;

function makeCtx() {
  return GM.Setup.createGameContextSync({ userTeamId: "KIA", difficulty: "NORMAL", autoSave: false });
}

// 1. 제184조 ③ 경쟁균형세 연도별 상한액 정확도
{
  const ctx = makeCtx();
  ctx.currentYear = 2025;
  assert.strictEqual(GM.Extensions.getSalaryCapLimit(ctx), 1371165, "2025 CBT 상한은 137억 1,165만원");
  ctx.currentYear = 2026;
  assert.strictEqual(GM.Extensions.getSalaryCapLimit(ctx), 1439723, "2026 CBT 상한은 143억 9,723만원");
  ctx.currentYear = 2027;
  assert.strictEqual(GM.Extensions.getSalaryCapLimit(ctx), 1511709, "2027 CBT 상한은 151억 1,709만원");
  ctx.currentYear = 2028;
  assert.strictEqual(GM.Extensions.getSalaryCapLimit(ctx), 1587294, "2028 CBT 상한은 158억 7,294만원");
  console.log("PASS: 1. [제184조 ③] 경쟁균형세 연도별 상한액(2025~2028) 정확 일치");
}

// 2. 제184조 ① 경쟁균형세 상위 40인 산정 시 신인선수(kboSeasons===0) 및 육성선수 제외
{
  const ctx = makeCtx();
  const team = ctx.getUserTeam();
  const basePayroll = GM.Extensions.getTop40DomesticPayroll(team, ctx);
  const rookie = team.roster1G.find((p) => p.nationality === "KOR");
  const origSeasons = rookie.kboSeasons;
  const origSal = rookie.salary;
  rookie.kboSeasons = 0;
  rookie.salary = 500000; // 50억이어도 신인(kboSeasons===0)이면 제외되어야 함
  const withRookie = GM.Extensions.getTop40DomesticPayroll(team, ctx);
  assert(withRookie <= basePayroll, `신인선수가 CBT 산정에 포함되면 안 됨 (base=${basePayroll}, withRookie=${withRookie})`);
  rookie.kboSeasons = origSeasons;
  rookie.salary = origSal;
  console.log("PASS: 2. [제184조 ①] 경쟁균형세 상위 40인 산정 시 신인선수(kboSeasons=0) 제외");
}

// 3. 외국인선수 고용규정 제8조 ① — 신규 외국인 1인 총액 $1,000,000(13.5억) 상한
{
  const ctx = makeCtx();
  const team = ctx.getUserTeam();
  ctx.currentDate = `${ctx.currentYear}-01-15`;
  const existingFor = team.getAllPlayers().find((p) => p.nationality !== "KOR" && !p.isAsianQuarter && p.type === "pitcher");
  GM.Setup.releaseForeignPlayer(ctx, team.id, existingFor.id);
  const cand = ctx.npbPool.find((p) => p.type === "pitcher" && !p.isAsianQuarter);
  const overRes = GM.Offseason.submitForeignNegotiationOffer(ctx, team.id, cand.id, {
    salaryManwon: 120000,
    incentiveManwon: 20000,
    buyoutManwon: 10000 // 합계 15.0억 > 13.5억
  });
  assert.strictEqual(overRes.ok, false, "신규 외국인 1인 총액 13.5억 초과는 거부되어야 함");
  assert(overRes.reason.includes("13.50억"), "거부 사유에 13.50억($100만) 상한 안내 포함");
  console.log("PASS: 3. [외국인 제8조 ①] 신규 외국인 1인 총액 $100만(13.5억) 상한 검증");
}

// 4. 외국인선수 고용규정 제9조 ① — 정규시즌 중 외국인 추가등록 연 2회 제한
{
  const ctx = makeCtx();
  const team = ctx.getUserTeam();
  ctx.currentDate = `${ctx.currentYear}-06-15`;
  const existingFor = team.getAllPlayers().find((p) => p.nationality !== "KOR" && !p.isAsianQuarter && p.type === "pitcher");
  GM.Setup.releaseForeignPlayer(ctx, team.id, existingFor.id);
  team.seasonForeignRepl = { year: ctx.currentYear, foreign: 2, asianQuarter: 0 };
  const cand = ctx.npbPool.find((p) => p.type === "pitcher" && !p.isAsianQuarter);
  const blocked = GM.Offseason.submitForeignNegotiationOffer(ctx, team.id, cand.id, {
    salaryManwon: 60000,
    incentiveManwon: 5000,
    buyoutManwon: 5000
  });
  assert.strictEqual(blocked.ok, false, "시즌 중 외국인 추가등록 2회 소진 시 3번째 교체는 차단되어야 함");
  assert(blocked.reason.includes("2회"), "거부 사유에 2회 제한 안내 포함");
  console.log("PASS: 4. [외국인 제9조 ①] 시즌 중 외국인 추가등록 연 2회 한도 차단");
}

// 5. 외국인선수 고용규정 제8조 ①·제9조 ① — 아시아쿼터 신규 상한 2.7억 고정 & 시즌 교체 1회 제한
{
  const ctx = makeCtx();
  const team = ctx.getUserTeam();
  ctx.currentDate = `${ctx.currentYear}-06-15`;
  const curAq = team.getAllPlayers().find((p) => p.isAsianQuarter);
  if (curAq) curAq.teamSinceYear = ctx.currentYear - 3; // 기존 선수가 4년차여도 신규 영입은 2.7억 상한!
  const aqCand1 = ctx.npbPool.find((p) => ["JPN", "TWN", "AUS", "CHN"].includes(p.nationality));
  aqCand1.salary = 90000;
  const res1 = GM.Setup.signAsianQuarterPlayer(ctx, team.id, aqCand1.id);
  assert.strictEqual(res1.ok, true, `첫 번째 시즌 중 아시아쿼터 교체는 허용 (${res1.reason || ""})`);
  assert(res1.contractCost <= 27000, `신규 아시아쿼터 상한은 2.7억 이내여야 함 (실제=${res1.contractCost})`);

  const aqCand2 = ctx.npbPool.find((p) => ["JPN", "TWN", "AUS", "CHN"].includes(p.nationality) && p.id !== aqCand1.id);
  const res2 = GM.Setup.signAsianQuarterPlayer(ctx, team.id, aqCand2.id);
  assert.strictEqual(res2.ok, false, "같은 시즌 2번째 아시아쿼터 교체는 제9조 ①에 따라 차단되어야 함");
  console.log("PASS: 5. [외국인 제8·9조] 아시아쿼터 신규 상한 $20만(2.7억) & 시즌 교체 연 1회 제한");
}

// 6. KBO 리그 규정 제14조 2항 — 타구단 양도(트레이드·웨이버) 시 말소 10일 재등록 제한 예외
{
  const ctx = makeCtx();
  const userTeam = ctx.getUserTeam();
  const otherTeam = ctx.kboTeams.find((t) => t.id !== userTeam.id);
  ctx.currentDate = `${ctx.currentYear}-05-10`;

  // 웨이버 클레임 선수에 말소 공시일(1일 전)이 있어도 양수 후 즉시 1군 등록 가능
  const p = otherTeam.roster2G.find((x) => x.nationality === "KOR");
  p.registeredOutDate = `${ctx.currentYear}-05-09`;
  otherTeam.roster2G = otherTeam.roster2G.filter((x) => x.id !== p.id);
  ctx.waiverPool = [{ player: p, fromTeamId: otherTeam.id, listedDate: ctx.currentDate, expiresDate: `${ctx.currentYear}-05-17` }];
  const claimRes = GM.Setup.claimWaiverPlayer(ctx, p.id, userTeam.id);
  assert.strictEqual(claimRes.ok, true, "웨이버 클레임 성공");
  assert.strictEqual(p.registeredOutDate, undefined, "타구단 양도 후 registeredOutDate 해제");
  console.log("PASS: 6. [리그 규정 제14조 2항] 타구단 양도 시 말소 10일 재등록 제한 예외 적용");
}

console.log("\nALL 6 KBO RULES AUDIT TESTS PASSED!");
