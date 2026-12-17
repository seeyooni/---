// 끝내기 득점 회귀 테스트 — 비홈런 끝내기에서는 승리점에서 경기가 끝나야 한다.
import assert from "node:assert";
import { loadGM, mulberry32 } from "./_lib.js";

const GM = loadGM();
const ctx = GM.Setup.createNewGameContext({ userTeamId: "KIA", rng: mulberry32(2026) });
const home = ctx.getTeam("KIA");
const away = ctx.getTeam("KT");
// 감독 전술 성향 변수와 분리해 끝내기 득점 규칙만 검증한다
home.coachingStaff.manager.style = "균형";
away.coachingStaff.manager.style = "균형";
// 시드 300021: 9회말 비홈런 2득점으로 1-2 끝내기. 승리점 이후 주자는 더 진루하지 않는다.
const res = GM.simulateMatch(home, away, {
  rng: mulberry32(300021), updateSeasonRecord: false, weather: "clear"
});
const homeHR = res.homeBoxScore.batters.reduce((s, b) => s + (b.hr || 0), 0);
assert.strictEqual(homeHR, 0, "회귀 시드가 홈런 없는 경기여야 함");
assert.strictEqual(res.homeScore - res.awayScore, 1, `끝내기 비홈런 승리인데 점수차 ${res.homeScore - res.awayScore}`);
assert.strictEqual(res.homeScore, 2, `끝내기 승리점 초과 득점: 홈 ${res.homeScore}점`);
assert.strictEqual(res.awayScore, 1, "원정 점수 변동");
console.log(`  9회말 끝내기: ${res.awayScore}-${res.homeScore}`);
console.log("ALL PASS");
