// 주루 이벤트 회귀 테스트 — 폭투·포일·보크·3루 도루·더블스틸이 실제 경기에 반영되어야 한다.
import assert from "node:assert";
import { loadGM, mulberry32 } from "./_lib.js";

const GM = loadGM();
const ctx = GM.Setup.createNewGameContext({ userTeamId: "KIA", rng: mulberry32(2026) });
const home = ctx.getTeam("KIA");
const away = ctx.getTeam("KT");
const GAMES = 240;
let wp = 0, pb = 0, bk = 0, sb3 = 0, ds = 0;

for (let i = 0; i < GAMES; i++) {
  const res = GM.simulateMatch(home, away, {
    rng: mulberry32(101000 + i), updateSeasonRecord: false, weather: "clear"
  });
  for (const box of [res.homeBoxScore, res.awayBoxScore]) {
    for (const p of box.pitchers) {
      wp += p.wp || 0;
      bk += p.bk || 0;
    }
    for (const b of box.batters) {
      pb += b.pb || 0;
      sb3 += b.sb3 || 0;
      ds += b.ds || 0;
      assert.strictEqual(
        b.pa,
        b.ab + b.bb + (b.hbp || 0) + (b.sf || 0) + (b.sh || 0),
        `${b.name} 타석 기록 손상`
      );
    }
  }
}

console.log(`  ${GAMES}G: WP ${wp}, PB ${pb}, BK ${bk}, SB3 ${sb3}, DS ${ds}`);
assert(wp > 0, "240경기에서 폭투가 한 번도 나오지 않음");
assert(pb > 0, "240경기에서 포일이 한 번도 나오지 않음");
assert(bk > 0, "240경기에서 보크가 한 번도 나오지 않음");
assert(sb3 > 0, "240경기에서 3루 도루가 한 번도 나오지 않음");
assert(ds > 0, "240경기에서 더블스틸이 한 번도 나오지 않음");
console.log("ALL PASS");
