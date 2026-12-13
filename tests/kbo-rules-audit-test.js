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

// 7. 2027+ 최저연봉(3,300만원) 육성선수·방출선수 계약 일관 적용 (S20-4 B-8)
{
  const ctx = makeCtx();
  ctx.currentYear = 2027;
  ctx.currentDate = "2027-04-10";
  const team = ctx.getUserTeam();
  const pool = GM.Draft.ensureDevSigningPool(ctx);
  // 신사협정(고졸 차단)과 무관한 급여 규정 검증이므로 고졸이 아닌 지망생을 쓴다.
  const devTarget = pool.find((p) => p.origin !== "HS") || pool[0];
  const devRes = GM.Draft.signDevPlayer(ctx, team.id, devTarget.id);
  assert.strictEqual(devRes.ok, true, "2027 육성선수 영입 성공");
  assert.strictEqual(devTarget.salary, 3300, "2027+ 육성선수 연봉은 3,300만원이어야 함");

  const other = ctx.kboTeams.find((t) => t.id !== team.id);
  const relP = other.roster2G.find((x) => x.nationality === "KOR");
  relP.salary = 3000;
  relP.teamId = null;
  relP.status = "RELEASED";
  relP.formerTeamId = other.id;
  ctx.releasedPool = [relP];
  const mkt = GM.NonFA.getReleasedMarket(ctx);
  assert(mkt[0].demandTotal >= 3300, `2027+ 방출선수 최소 요구액은 3,300 이상이어야 함 (실제=${mkt[0].demandTotal})`);
  console.log("PASS: 7. [S20-4 B-8] 2027+ 최저연봉 3,300만원 육성·방출선수 계약 일관 적용");
}

// 8. 7/31 SELLER 마감일 오퍼 — 상대 구단이 2R 지명권을 이미 양도했으면 bonusPickRound 제외 (S20-3 B-6)
{
  const ctx = makeCtx();
  ctx.currentDate = `${ctx.currentYear}-07-15`;
  const userTeam = ctx.getUserTeam();
  const nextDraftYear = ctx.currentYear + 1;
  ctx.draftPickTransfers = ctx.kboTeams
    .filter((t) => t.id !== userTeam.id)
    .map((t) => ({ year: nextDraftYear, round: 2, fromTeamId: t.id, toTeamId: userTeam.id }));
  const res = GM.Extensions.generateDeadlineTradeProposals(ctx, "SELLER");
  assert.strictEqual(res.ok, true, "SELLER 오퍼 생성 성공");
  for (const prop of res.proposals || []) {
    assert.strictEqual(prop.bonusPickRound, null, `2R 픽 없는 구단(${prop.partnerTeamId}) 제안엔 bonusPickRound가 null이어야 함`);
  }
  console.log("PASS: 8. [S20-3 B-6] 마감일 SELLER 오퍼 보너스 지명권 소유권 검증");
}

// 9. Retro 장부 선수 탐색 — releasedPool / npbPool 포함 (S20-9 B3)
{
  const ctx = makeCtx();
  const team = ctx.getUserTeam();
  const other = ctx.kboTeams.find((t) => t.id !== team.id);
  const moved = other.roster2G.find((x) => x.nationality === "KOR");
  other.roster2G = other.roster2G.filter((x) => x.id !== moved.id);
  moved.teamId = null;
  moved.status = "RELEASED";
  moved.rec.war = 1.5;
  ctx.releasedPool = [moved];
  ctx.tradeLedger = [{
    id: "T_RETRO_TEST",
    year: ctx.currentYear,
    date: ctx.currentDate,
    partnerId: other.id,
    receivedIds: [moved.id],
    sentIds: [],
    warBook: {}
  }];
  GM.Retro.refreshDaily(ctx);
  assert(ctx.tradeLedger[0].warBook[moved.id], "releasedPool 선수도 refreshDaily warBook에 기록되어야 함");
  console.log("PASS: 9. [S20-9 B3] Retro 장부 선수 탐색에 releasedPool·npbPool 포함");
}

// 10. FA 팀별 경쟁구도 — 구단별 포지션 필요도·예산 기반 경쟁 구단 산출 + 상한 초과 시 철수
{
  const ctx = makeCtx();
  ctx.faMarketPhase = "OPEN";
  const other = ctx.kboTeams.find((t) => t.id === "LG");
  const star = other.roster1G.find((p) => p.nationality === "KOR" && p.type === "batter") || other.roster1G[0];
  star.salary = 60000;
  star.formerTeamId = other.id;
  star.formerTeamName = other.name;
  star.faProfile = GM.Offseason.evaluateFAPlayerMarketProfile(star);
  star.faProfile.faGrade = "A";
  ctx.faPool = [star];

  const comp = GM.FA.getFAMarketCompetition(ctx, star);
  assert(comp && Array.isArray(comp.rivals) && comp.rivals.length >= 1, "A급 FA에 1개 이상 경쟁 구단이 산출되어야 함");
  assert(comp.rivals.every((r) => r.teamId !== ctx.userTeamId), "경쟁 구단에 유저 구단은 제외되어야 함");
  assert(
    comp.rivals.every((r) => r.isFormerTeam || !["NC", "KIW"].includes(r.teamId)),
    "스몰마켓(NC·키움)은 A급 외부 FA 경쟁에서 제외되어야 함"
  );
  assert(comp.rivals[0].reason && comp.rivals[0].maxCeilingManwon >= comp.rivals[0].totalManwon, "경쟁 구단 사유와 최대 한도가 설정되어야 함");

  // 유저가 모든 경쟁 구단의 maxCeiling을 넘는 초대형 오퍼 제시 시 경쟁 구단 철수(DROPPED) 확인
  const maxCeil = Math.max(...comp.rivals.map((r) => r.maxCeilingManwon));
  const bigOffer = maxCeil + 100000;
  const userTeam = ctx.getUserTeam();
  userTeam.budget = 9000000;
  const res = GM.FA.negotiateFAPlayerDirect(ctx, star.id, {
    Y: comp.rivals[0].Y,
    DP: Math.round(bigOffer * 0.4),
    BS: Math.round(bigOffer * 0.6),
    Opt: 0
  });
  assert.strictEqual(res.ok, true, "초대형 오퍼 협상 호출 성공");
  const droppedCount = (star.faNegotiationState.rivals || []).filter((r) => r.status === "DROPPED").length;
  assert.strictEqual(droppedCount, star.faNegotiationState.rivals.length, "모든 경쟁 구단이 한도 초과로 철수해야 함");
  console.log("PASS: 10. [FA 팀별 경쟁구도] 구단별 필요도·예산 기반 경쟁 구단 산출 및 한도 초과 철수");
}

// 11. 2026-11-01 개막 시 실제 2026 KS 우승(대구 표범즈) 유지 & 11/3 가상 포스트시즌 미발동
{
  const ctx = makeCtx();
  assert.strictEqual(ctx.currentDate, "2026-11-01", "기본 시작일은 2026-11-01");
  const ps2026 = (ctx.postseasonHistory || []).find((h) => h.year === 2026);
  assert(ps2026 && ps2026.championTeamId === "SAM" && ps2026.runnerUpTeamId === "KT", "2026 한국시리즈 우승은 대구 표범즈(SAM), 준우승은 수원 도깨비즈(KT)");
  const step = GM.Setup.advanceDays(ctx, 4); // 11/1 -> 11/5 (11/3 통과)
  const fakePsEvent = (step.events || []).find((e) => e.type === "POSTSEASON_COMPLETED");
  assert(!fakePsEvent, "2026-11-03 통과 시 가상 2026 포스트시즌이 새로 실행되면 안 됨");
  const ps2026After = (ctx.postseasonHistory || []).find((h) => h.year === 2026);
  assert.strictEqual(ps2026After.championTeamId, "SAM", "11/3 통과 후에도 2026 우승은 대구 표범즈(SAM) 유지");
  console.log("PASS: 11. [2026 한국시리즈] 대구 표범즈 우승 시드 및 11/3 가상 포스트시즌 차단");
}

// 12. FA 시장 12월 중순~1월 순차 페이스 & 전략회의 안건 교체(FA 종료 후 FA 전략 안건 제외 + 연속 반복 방지)
{
  const ctx = makeCtx();
  GM.Setup.advanceDays(ctx, 13); // 11/1 -> 11/14 (우선협상 종료 직후)
  assert.strictEqual(ctx.faMarketPhase, "OPEN", "11/14에는 전 구단 자유협상 개시 상태여야 함");
  assert(ctx.faPool.length >= 6, `우선협상 직후에도 FA 시장에 충분한 선수가 남아있어야 함 (현재 ${ctx.faPool.length}명)`);
  const beforeDecCount = (ctx.faSignedHistory || []).length;
  GM.Setup.advanceDays(ctx, 31); // 11/14 -> 12/15
  const midDecSigned = (ctx.faSignedHistory || []).filter((h) => String(h.date || "") >= "2026-11-15" && String(h.date || "") <= "2026-12-15").length;
  assert(midDecSigned > 0, "11월 중순~12월 중순 사이에 AI FA 계약이 순차적으로 체결되어야 함");
  assert((ctx.faSignedHistory || []).length >= beforeDecCount, "FA 계약 이력이 누적되어야 함");

  // 전략회의 1차 의결 후 22일 경과 시 다른 안건으로 교체되는지 확인
  const firstSession = GM.DeptHeads.createMeetingSession(ctx, null);
  assert(firstSession && firstSession.id, "첫 전략회의 세션 생성 성공");
  const decRes = GM.DeptHeads.resolveMeetingDecision(ctx, firstSession.id, firstSession.decisions[0].id);
  assert(decRes && decRes.ok, "첫 전략회의 의결 성공");
  GM.Setup.advanceDays(ctx, 22); // 12/15 -> 1/6 (21일 쿨다운 경과)
  const secondSession = GM.DeptHeads.createMeetingSession(ctx, null);
  assert(secondSession && secondSession.id !== firstSession.id, `쿨다운 후 다음 회의는 직전 안건(${firstSession.id})과 다른 안건이어야 함`);

  // FA 시장 마감 후에는 STOVE_FA_STRATEGY가 더 이상 추천 안건에 포함되지 않아야 함
  GM.Setup.advanceDays(ctx, 10); // 1/6 -> 1/16 (1/15 FA 마감 통과)
  const availAfterFa = GM.DeptHeads.getAvailableMeetings(ctx);
  assert(!availAfterFa.some((m) => m.id === "STOVE_FA_STRATEGY"), "FA 시장 마감 후에는 STOVE_FA_STRATEGY 안건이 제외되어야 함");
  console.log(`PASS: 12. [FA 페이스·회의 안건 교체] 11/15~12/15 순차 타결 ${midDecSigned}건, 회의 교체(${firstSession.id}→${secondSession.id}), FA 종료 후 안건 제외`);
}

console.log("\nALL 12 KBO RULES & BACKLOG AUDIT TESTS PASSED!");
