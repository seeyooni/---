/* 정규시즌 일간 경기 결과(+1일 1경기 · 6경기+1휴식일 정산 · 144경기 불변식) 테스트 */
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
  return sandbox.KBO_GM;
}

function assert(cond, msg) {
  if (!cond) {
    console.error("FAIL:", msg);
    process.exit(1);
  }
}

function totalGamesPlayed(team) {
  const r = team.record || { w: 0, l: 0, d: 0 };
  return (r.w || 0) + (r.l || 0) + (r.d || 0);
}

const GM = loadGameSandbox();

// 1. 정규시즌 개막일(+1일): 리그 5경기(팀당 1경기) 즉시 시뮬레이션 + recentDailyGames 적재
{
  const ctx = GM.Setup.createNewGameContext({ userTeamId: "KIA", seed: 2026 });
  ctx.currentYear = 2026;
  ctx.currentDate = "2026-03-21"; // 다음날 3/22 정규시즌 개막
  ctx._regSeasonDayCounter = 0;

  const res1 = GM.Setup.advanceDays(ctx, 1);
  assert(ctx.currentDate === "2026-03-22", `expected 2026-03-22, got ${ctx.currentDate}`);
  assert(res1.matchesSimulated === 5, `expected 5 matches on day 1, got ${res1.matchesSimulated}`);
  assert(res1.latestDailyMatchReport && !res1.latestDailyMatchReport.isRestDay, "expected non-rest daily report");
  assert(res1.latestDailyMatchReport.matches.length === 5, "expected 5 matches in daily report");
  assert(res1.latestDailyMatchReport.userMatch, "expected userMatch on day 1");
  assert(res1.latestWeeklyReport === null, "weekly report must not fire on day 1");
  assert(ctx.currentWeek === 1, `expected week 1, got ${ctx.currentWeek}`);
  assert(ctx.recentDailyGames.length === 1, `expected 1 daily record, got ${ctx.recentDailyGames.length}`);
  // [2단계 서사 검증] 오늘의 야구 브리핑(수훈 선수·순위·내일 선발 매치업·리그 화제)
  const nar1 = res1.latestDailyMatchReport.narrative;
  assert(nar1 && typeof nar1.mvpText === "string" && nar1.mvpText.length > 0, "expected mvpText on day 1");
  assert(nar1.rankAfter >= 1 && nar1.rankAfter <= 10, `expected valid rankAfter, got ${nar1.rankAfter}`);
  assert(
    nar1.nextMatchup && !nar1.nextMatchup.isRestNext && nar1.nextMatchup.seriesLabel === "주중 2차전" && nar1.nextMatchup.myStarter && nar1.nextMatchup.oppStarter,
    "expected nextMatchup with probable starters on day 1"
  );
  assert(typeof nar1.leagueBuzz === "string" && nar1.leagueBuzz.includes("—"), "expected leagueBuzz on day 1");
  ctx.kboTeams.forEach((t) => {
    assert(totalGamesPlayed(t) === 1, `team ${t.id} expected 1 game on day 1, got ${totalGamesPlayed(t)}`);
  });
  console.log("PASS 1: +1일 리그 5경기(팀당 1경기) 즉시 반영 + 오늘의 야구 서사(수훈·내일 선발·리그 화제)");

  // 2. 2~6일차 진행: 총 6경기/팀, 아직 주간 정산 전, 6일차 내일 예고는 이동일(휴식)
  let day6Nar = null;
  for (let d = 2; d <= 6; d++) {
    const r = GM.Setup.advanceDays(ctx, 1);
    assert(r.matchesSimulated === 5, `day ${d} expected 5 matches, got ${r.matchesSimulated}`);
    assert(r.latestWeeklyReport === null, `day ${d} must not settle week yet`);
    if (d === 6) day6Nar = r.latestDailyMatchReport && r.latestDailyMatchReport.narrative;
  }
  assert(day6Nar && day6Nar.nextMatchup && day6Nar.nextMatchup.isRestNext === true, "day 6 nextMatchup must indicate rest day");
  assert(ctx.currentWeek === 1, `expected still week 1 after 6 game days, got ${ctx.currentWeek}`);
  ctx.kboTeams.forEach((t) => {
    assert(totalGamesPlayed(t) === 6, `team ${t.id} expected 6 games after day 6, got ${totalGamesPlayed(t)}`);
  });
  console.log("PASS 2: 1~6일차 누적 팀당 6경기(리그 30경기) · 주간 정산 전 상태 확인");

  // 3. 7일차(이동일/휴식일): 주간 정산 1회 실행, 경기 이중 집계 0
  const res7 = GM.Setup.advanceDays(ctx, 1);
  assert(res7.matchesSimulated === 0, `rest day must simulate 0 extra matches, got ${res7.matchesSimulated}`);
  assert(res7.latestWeeklyReport && res7.latestWeeklyReport.weekPlayed === 1, "expected week 1 settlement on day 7");
  assert(res7.latestWeeklyReport.kbo.gamesSimulated === 30, `expected 30 weekly games in report, got ${res7.latestWeeklyReport.kbo.gamesSimulated}`);
  assert(ctx.currentWeek === 2, `expected week 2 after day 7, got ${ctx.currentWeek}`);
  assert(ctx._activeWeekSim === null, "_activeWeekSim must be cleared after weekly settlement");
  assert(ctx.recentDailyGames[0].isRestDay === true, "day 7 record must be marked isRestDay");
  ctx.kboTeams.forEach((t) => {
    assert(totalGamesPlayed(t) === 6, `team ${t.id} must still have 6 games (no double-count), got ${totalGamesPlayed(t)}`);
  });
  console.log("PASS 3: 7일차 이동일 주간 정산 완료 · 이중 집계 0 · recentDailyGames 휴식일 기록");
}

// 4. 정규시즌 24주 완주(168 정규시즌일 + 4일 올스타 브레이크 = 172일): 전 구단 정확히 144경기(리그 720경기) + recentDailyGames 14일 상한
{
  const ctx = GM.Setup.createNewGameContext({ userTeamId: "LG", seed: 2027 });
  ctx.currentYear = 2026;
  ctx.currentDate = "2026-03-21";
  ctx._regSeasonDayCounter = 0;

  let totalMatches = 0;
  let totalDays = 0;
  while (ctx.currentWeek <= 24 && totalDays < 200) {
    const res = GM.Setup.advanceDays(ctx, 1);
    totalMatches += res.matchesSimulated || 0;
    totalDays += res.daysAdvanced || 0;
  }
  assert(totalDays === 172, `expected 172 calendar days (168 reg + 4 all-star), got ${totalDays}`);
  assert(totalMatches === 720, `expected 720 league games over 24 weeks, got ${totalMatches}`);
  assert(ctx.currentWeek === 25, `expected currentWeek 25, got ${ctx.currentWeek}`);
  assert(ctx.seasonPhase === "OFFSEASON_STOVE", `expected OFFSEASON_STOVE, got ${ctx.seasonPhase}`);
  assert(ctx.recentDailyGames.length <= 14, `recentDailyGames cap exceeded: ${ctx.recentDailyGames.length}`);
  ctx.kboTeams.forEach((t) => {
    assert(totalGamesPlayed(t) === 144, `team ${t.id} expected 144 games, got ${totalGamesPlayed(t)}`);
  });
  console.log("PASS 4: 24주 완주(172일 = 168정규+4올스타) 시 전 구단 정확히 144경기(리그 720경기) · 14일 상한 유지");
}

// 5. 레거시 직접 advanceOneWeek() 호출 하위 호환성
{
  const ctx = GM.Setup.createNewGameContext({ userTeamId: "SSG", seed: 2028 });
  ctx.currentYear = 2026;
  ctx.currentDate = "2026-03-28";
  const wRep = GM.advanceOneWeek(ctx, { autoRunDraft: false });
  assert(wRep && wRep.ok && wRep.kbo.gamesSimulated === 30, "direct advanceOneWeek must still simulate 30 games");
  ctx.kboTeams.forEach((t) => {
    assert(totalGamesPlayed(t) === 6, `direct advanceOneWeek team ${t.id} expected 6 games, got ${totalGamesPlayed(t)}`);
  });
  console.log("PASS 5: 직접 advanceOneWeek() 레거시 호출 하위 호환성 유지");
}

// 6. [3단계] 포스트시즌 1경기씩 라이브 진행(WC → 준PO → PO → KS) 및 결산 정합성
{
  const ctx = GM.Setup.createNewGameContext({ userTeamId: "KIA", seed: 2029 });
  ctx.currentYear = 2026;
  ctx.currentDate = "2026-10-10";
  const startRes = GM.Extensions.startPostseasonLive(ctx);
  assert(startRes.ok && ctx.postseasonLive && ctx.postseasonLive.currentSeries.stageCode === "WC", "expected WC live start");
  assert(ctx.postseasonLive.currentSeries.higherWins === 1, "WC higher seed must start with 1 advantage win");

  // 1경기씩 진행하여 토너먼트 완주
  let gamesPlayed = 0;
  let finalReport = null;
  const stagesSeen = new Set(["WC"]);
  while (ctx.postseasonLive && gamesPlayed < 30) {
    const step = GM.Extensions.playPostseasonNextGame(ctx);
    assert(step && step.ok && step.game, `live postseason game ${gamesPlayed + 1} failed`);
    assert(step.game.homeScore !== step.game.awayScore, "postseason game must not end in tie");
    gamesPlayed += 1;
    if (ctx.postseasonLive && ctx.postseasonLive.currentSeries) {
      stagesSeen.add(ctx.postseasonLive.currentSeries.stageCode);
    }
    if (step.tournamentCompleted) {
      finalReport = step.report;
      break;
    }
  }
  assert(finalReport && finalReport.championTeamId && finalReport.runnerUpTeamId, "expected finalized postseason report");
  assert(ctx.postseasonLive === null, "postseasonLive must be cleared after KS finishes");
  assert(stagesSeen.has("WC") && stagesSeen.has("SEMI_PO") && stagesSeen.has("PO") && stagesSeen.has("KS"), "all 4 stages must execute");
  assert(gamesPlayed >= 11 && gamesPlayed <= 19, `unexpected total postseason games: ${gamesPlayed}`);
  assert(ctx.postseasonHistory.some((h) => h.year === 2026), "postseasonHistory must record 2026 report");
  console.log(`PASS 6: 포스트시즌 1경기씩 라이브 진행(총 ${gamesPlayed}경기 · WC→준PO→PO→KS) 및 통합 우승 결산 완료`);
}

console.log("\nALL DAILY MATCH RESULTS & LIVE POSTSEASON TESTS PASSED (6/6)");
