// 벤치 교체 회귀 테스트 — 대타·대주자·대수비가 실제 출전하고 기록이 보존되어야 한다.
import assert from "node:assert";
import { loadGM, mulberry32 } from "./_lib.js";

const GM = loadGM();
const ctx = GM.Setup.createNewGameContext({ userTeamId: "KIA", rng: mulberry32(2026) });
const home = ctx.getTeam("KIA");
const away = ctx.getTeam("KT");
const GAMES = 240;
let ph = 0, pr = 0, dr = 0;

for (let i = 0; i < GAMES; i++) {
  const res = GM.simulateMatch(home, away, {
    rng: mulberry32(91000 + i), updateSeasonRecord: false, weather: "clear"
  });
  for (const box of [res.homeBoxScore, res.awayBoxScore]) {
    const ids = new Set();
    for (const b of box.batters) {
      assert(!ids.has(b.playerId), `${b.name}이 같은 경기에 중복 출전함`);
      ids.add(b.playerId);
      assert.strictEqual(
        b.pa,
        b.ab + b.bb + (b.hbp || 0) + (b.sf || 0) + (b.sh || 0),
        `${b.name} 타석 기록 손상`
      );
      if (b.subIn === "PH") ph++;
      if (b.subIn === "PR") pr++;
      if (b.subIn === "DR") dr++;
    }
  }
}

console.log(`  ${GAMES}G: PH ${ph}, PR ${pr}, DR ${dr}`);
assert(ph > 0, "240경기에서 대타가 한 번도 나오지 않음");
assert(pr > 0, "240경기에서 대주자가 한 번도 나오지 않음");
assert(dr > 0, "240경기에서 대수비가 한 번도 나오지 않음");
console.log("ALL PASS");
