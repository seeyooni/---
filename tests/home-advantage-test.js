// 홈 어드밴티지 회귀 테스트 — 동일 전력끼리 경기해도 홈팀 승률이 실제 KBO 수준(53~55%)이어야 한다.
import assert from "node:assert";
import { loadGM, mulberry32 } from "./_lib.js";

const GM = loadGM();
const ctx = GM.Setup.createNewGameContext({ userTeamId: "KIA", rng: mulberry32(2026) });
const team = ctx.getTeam("KIA");
const GAMES = 600;

let homeWins = 0, awayWins = 0, draws = 0;
for (let i = 0; i < GAMES; i++) {
  const res = GM.simulateMatch(team, team, {
    rng: mulberry32(70000 + i),
    updateSeasonRecord: false,
    weather: "clear"
  });
  if (res.homeScore > res.awayScore) homeWins++;
  else if (res.homeScore < res.awayScore) awayWins++;
  else draws++;
}

const rate = homeWins / GAMES;
console.log(`  identical teams ${GAMES}G: home W ${homeWins} (${(rate * 100).toFixed(1)}%) · L ${awayWins} · D ${draws}`);
assert(rate >= 0.515 && rate <= 0.565, `홈 승률이 KBO 수준(51.5~56.5%) 밖: ${(rate * 100).toFixed(1)}%`);
console.log("ALL PASS");
