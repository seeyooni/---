/* 포스트시즌 개인 기록 누적 · 한국시리즈 MVP(PS 성적) · 무승부 재경기 테스트 */
import { loadGM, mulberry32 } from "./_lib.js";

const GM = loadGM();

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS ${passed}: ${name}`);
}

function makeCtx(seed) {
  return GM.Setup.createNewGameContext({ userTeamId: "KIA", seed });
}

function withSimStub(stub, fn) {
  const orig = GM.simulateMatch;
  GM.simulateMatch = stub(orig);
  try {
    return fn();
  } finally {
    GM.simulateMatch = orig;
  }
}

// 1. 시리즈 종료 후 참가 선수의 postseasonStats[year]가 시리즈 stats와 일치하고 정규시즌 기록·구단 전적은 불변
test("포스트시즌 시리즈 개인 기록이 선수 연도별 기록에 누적된다", () => {
  const ctx = makeCtx(311);
  ctx.currentYear = 2027;
  const home = ctx.getTeam(ctx.kboTeams[0].id);
  const away = ctx.getTeam(ctx.kboTeams[1].id);
  const recSnap = JSON.stringify([...home.roster1G, ...away.roster1G].map((p) => p.rec));
  const teamSnap = JSON.stringify([home.record, away.record]);
  const cfg = {
    stageCode: "KS",
    stageName: "한국시리즈",
    winsNeeded: 2,
    maxGames: 3,
    higherAdvantageWins: 0,
    year: 2027
  };
  const series = GM.Extensions.simulatePostseasonSeries(home, away, cfg, mulberry32(1234));
  assert(series.games.length >= 2, "시리즈가 최소 2경기는 치러야 함");
  assert(Array.isArray(series.stats) && series.stats.length > 0, "시리즈 stats 배열이 비어 있음");

  let batterAb = 0;
  let pitcherOuts = 0;
  series.stats.forEach((s) => {
    const p = home.roster1G.find((x) => x.id === s.playerId) || away.roster1G.find((x) => x.id === s.playerId);
    assert(p, `시리즈 stats의 선수 ${s.playerId}를 로스터에서 찾지 못함`);
    const rec = p.postseasonStats && p.postseasonStats[2027];
    assert(rec, `${p.name} postseasonStats[2027] 누락`);
    assert(rec.g === s.g, `${p.name} postseasonStats g 불일치`);
    assert((rec.ab || 0) === (s.ab || 0), `${p.name} postseasonStats ab 불일치`);
    assert((rec.h || 0) === (s.h || 0), `${p.name} postseasonStats h 불일치`);
    assert((rec.outs || 0) === (s.outs || 0), `${p.name} postseasonStats outs 불일치`);
    if (s.role === "batter") batterAb += s.ab || 0;
    else pitcherOuts += s.outs || 0;
  });
  assert(batterAb > 0, "포스트시즌 타자 타수 누적이 0");
  assert(pitcherOuts > 0, "포스트시즌 투수 아웃 누적이 0");
  assert(JSON.stringify([...home.roster1G, ...away.roster1G].map((p) => p.rec)) === recSnap, "정규시즌 rec가 오염됨");
  assert(JSON.stringify([home.record, away.record]) === teamSnap, "정규시즌 구단 전적이 오염됨");
});

// 2. 한국시리즈 MVP는 정규시즌 WAR가 아니라 KS 시리즈 개인 성적으로 선정되고 psStats를 담는다
test("한국시리즈 MVP가 KS 시리즈 성적 기준으로 선정된다", () => {
  const ctx = makeCtx(777);
  ctx.currentYear = 2027;
  GM.calculateKBOStandings(ctx);
  const seed1Id = ctx.standings[0].teamId;
  const year = ctx.currentYear;
  withSimStub(
    (orig) =>
      function (home, away, opts) {
        const res = orig.call(this, home, away, opts);
        const seed1IsHome = home.id === seed1Id;
        const box = seed1IsHome ? res.homeBoxScore : res.awayBoxScore;
        const batter = box.find((r) => r.role === "batter");
        if (batter) {
          batter.pa += 4;
          batter.ab += 4;
          batter.h += 4;
          batter.hr += 2;
          batter.rbi += 4;
        }
        if (seed1IsHome) {
          res.homeScore = 9;
          res.awayScore = 1;
        } else {
          res.awayScore = 9;
          res.homeScore = 1;
        }
        return res;
      },
    () => {
      const out = GM.Extensions.runPostseasonTournament(ctx, { rng: mulberry32(99) });
      assert(out.ok && out.report, "포스트시즌 실행 실패");
      const report = out.report;
      assert(report.championTeamId === seed1Id, "스텁 조건상 1위 팀이 우승해야 함");
      assert(report.ksMvp && report.ksMvp.psStats, "ksMvp.psStats가 없음");
      assert(report.ksMvp.psStats.role === "batter", "스텁에서 홈런을 친 타자가 MVP여야 함");
      assert(report.ksMvp.psStats.hr >= 2, `MVP postseasonStats hr 기대 >=2, 실제 ${report.ksMvp.psStats.hr}`);
      assert(report.ksMvp.psStats.h >= 4, `MVP postseasonStats h 기대 >=4, 실제 ${report.ksMvp.psStats.h}`);
      const champ = ctx.getTeam(seed1Id);
      const mvpPlayer = champ.roster1G.find((p) => p.id === report.ksMvp.playerId);
      assert(mvpPlayer && mvpPlayer.postseasonStats && mvpPlayer.postseasonStats[year], "MVP 선수 postseasonStats 누락");
      assert(mvpPlayer.postseasonStats[year].hr >= 2, "MVP 선수 연도별 postseasonStats에 KS 홈런 누락");
    }
  );
});

// 3. 일괄 시리즈: 무승부는 재경기로 이어지고 재경기는 경기 수(maxGames)에 산입되지 않는다
test("시리즈 무승부는 같은 경기 번호 재경기로 이어지고 maxGames에 산입되지 않는다", () => {
  const ctx = makeCtx(412);
  const higher = ctx.getTeam(ctx.kboTeams[0].id);
  const lower = ctx.getTeam(ctx.kboTeams[1].id);
  let calls = 0;
  const series = withSimStub(
    () =>
      function () {
        calls += 1;
        const tie = calls === 1;
        return {
          homeScore: tie ? 3 : 5,
          awayScore: tie ? 3 : 1,
          homeBoxScore: [],
          awayBoxScore: []
        };
      },
    () =>
      GM.Extensions.simulatePostseasonSeries(
        higher,
        lower,
        { stageCode: "KS", stageName: "한국시리즈", winsNeeded: 2, maxGames: 2, higherAdvantageWins: 0, year: 2027 },
        mulberry32(5)
      )
  );
  assert(series.games.length === 3, `무승부 1 + 재경기 1 + 다음 경기 1 = 3경기 기대, 실제 ${series.games.length}`);
  assert(series.games[0].isDraw === true && series.games[0].isReplay === false, "1차전 무승부 표시 오류");
  assert(series.games[0].gameNumber === 1, "1차전 경기 번호 오류");
  assert(series.games[1].isDraw === false && series.games[1].isReplay === true, "재경기 표시 오류");
  assert(series.games[1].gameNumber === 1, "재경기는 같은 경기 번호여야 함");
  assert(series.games[2].gameNumber === 2 && series.games[2].isReplay === false, "재경기 후 다음 경기 번호 오류");
  assert(series.higherWins === 2 && series.lowerWins === 0, `승수 집계 오류 ${series.higherWins}-${series.lowerWins}`);
  assert(series.winnerId === higher.id, "승자 판정 오류");
});

// 4. 라이브 WC: 무승부 발생 시 규정대로 4위(상위 시드)가 준PO에 진출한다
test("라이브 와일드카드 무승부 시 상위 시드가 진출한다", () => {
  const ctx = makeCtx(555);
  ctx.currentYear = 2027;
  ctx.currentDate = "2027-10-10";
  const start = GM.Extensions.startPostseasonLive(ctx);
  assert(start.ok, "라이브 포스트시즌 시작 실패");
  const wc = ctx.postseasonLive.currentSeries;
  const higherSeedId = wc.higherSeed.id;
  const step = withSimStub(
    () =>
      function () {
        return { homeScore: 2, awayScore: 2, homeBoxScore: [], awayBoxScore: [] };
      },
    () => GM.Extensions.playPostseasonNextGame(ctx, { rng: mulberry32(1) })
  );
  assert(step.ok && step.game, "WC 무승부 경기 처리 실패");
  assert(step.game.isDraw === true, "WC 무승부 표시 누락");
  assert(step.game.winnerTeamId === higherSeedId, "WC 무승부는 상위 시드 승리로 기록되어야 함");
  assert(step.stageCompleted === true, "WC 무승부 시 시리즈가 종료되어야 함");
  assert(ctx.postseasonLive && ctx.postseasonLive.currentSeries.stageCode === "SEMI_PO", "다음 단계가 준PO여야 함");
  assert(ctx.postseasonLive.currentSeries.lowerSeed.id === higherSeedId, "WC 무승부 승자가 준PO에 올라가야 함");
});

// 5. 라이브 시리즈: 무승부 경기는 승수에 반영되지 않고 다음 호출이 같은 경기 번호 재경기를 진행한다
test("라이브 시리즈 무승부 뒤 다음 경기는 같은 번호 재경기다", () => {
  const ctx = makeCtx(556);
  ctx.currentYear = 2027;
  ctx.currentDate = "2027-10-10";
  const start = GM.Extensions.startPostseasonLive(ctx);
  assert(start.ok, "라이브 포스트시즌 시작 실패");
  // WC는 상위 시드 홈 승리로 통과
  withSimStub(
    () =>
      function () {
        return { homeScore: 5, awayScore: 1, homeBoxScore: [], awayBoxScore: [] };
      },
    () => GM.Extensions.playPostseasonNextGame(ctx, { rng: mulberry32(2) })
  );
  assert(ctx.postseasonLive.currentSeries.stageCode === "SEMI_PO", "준PO 진입 실패");
  const before = ctx.postseasonLive.currentSeries;
  const higherWinsBefore = before.higherWins;
  const winsBefore = `${before.higherWins}-${before.lowerWins}`;
  const drawStep = withSimStub(
    () =>
      function () {
        return { homeScore: 3, awayScore: 3, homeBoxScore: [], awayBoxScore: [] };
      },
    () => GM.Extensions.playPostseasonNextGame(ctx, { rng: mulberry32(3) })
  );
  assert(drawStep.ok && drawStep.game.isDraw === true, "준PO 무승부 표시 누락");
  assert(drawStep.stageCompleted === false, "무승부로 시리즈가 끝나면 안 됨");
  assert(`${before.higherWins}-${before.lowerWins}` === winsBefore, "무승부가 승수에 반영됨");
  const replayStep = withSimStub(
    () =>
      function () {
        return { homeScore: 4, awayScore: 0, homeBoxScore: [], awayBoxScore: [] };
      },
    () => GM.Extensions.playPostseasonNextGame(ctx, { rng: mulberry32(4) })
  );
  assert(replayStep.ok && replayStep.game.isReplay === true, "재경기 표시 누락");
  assert(replayStep.game.gameNumber === drawStep.game.gameNumber, "재경기 경기 번호가 달라짐");
  assert(ctx.postseasonLive.currentSeries.higherWins === higherWinsBefore + 1, "재경기 승리가 승수에 반영되지 않음");
});

console.log(`\nALL POSTSEASON RECORDS & REPLAY TESTS PASSED (${passed}/5)`);
