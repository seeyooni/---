// 희생플라이·희생번트 회귀 테스트 — 타수 미산입 및 공식 OBP 분모를 보장한다.
import assert from "node:assert";
import { loadGM, mulberry32 } from "./_lib.js";

const GM = loadGM();
const ctx = GM.Setup.createNewGameContext({ userTeamId: "KIA", rng: mulberry32(2026) });
const home = ctx.getTeam("KIA");
const away = ctx.getTeam("KT");
const GAMES = 240;
let sf = 0, sh = 0, paTotal = 0;

for (let i = 0; i < GAMES; i++) {
  const res = GM.simulateMatch(home, away, {
    rng: mulberry32(81000 + i), updateSeasonRecord: false, weather: "clear"
  });
  for (const box of [res.homeBoxScore, res.awayBoxScore]) {
    for (const b of box.batters) {
      sf += b.sf || 0;
      sh += b.sh || 0;
      paTotal += b.pa;
      assert.strictEqual(
        b.pa,
        b.ab + b.bb + (b.hbp || 0) + (b.sf || 0) + (b.sh || 0),
        `${b.name} 공식 타석 항등식 위반: pa=${b.pa} ab=${b.ab} bb=${b.bb} hbp=${b.hbp} sf=${b.sf} sh=${b.sh}`
      );
    }
  }
}

console.log(`  ${GAMES}G: SF ${sf}, SH ${sh}, PA ${paTotal}`);
assert(sf > 0, "240경기에서 희생플라이가 한 번도 나오지 않음");
assert(sh > 0, "240경기에서 희생번트가 한 번도 나오지 않음");

const sample = home.roster1G.find((p) => p.type === "batter");
const obp = sample.getObp({ pa: 100, ab: 80, h: 24, bb: 15, hbp: 1, sf: 2, sh: 2 });
// OBP 분모는 AB+BB+HBP+SF = 98 (희생번트 2개는 제외)
assert.strictEqual(obp, +(40 / 98).toFixed(3), `희생번트가 OBP 분모에 포함됨: ${obp}`);
console.log("ALL PASS");
