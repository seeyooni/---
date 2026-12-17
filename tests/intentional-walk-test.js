// 고의사구 회귀 테스트 — 후반 접전·1루 공백·득점권·다음 타자 약체 조건에서만 선택하고 공식 타석 기록을 지킨다.
import assert from "node:assert";
import { loadGM, mulberry32 } from "./_lib.js";

const GM = loadGM();
const chance = GM.intentionalWalkChance;
assert.strictEqual(typeof chance, "function", "고의사구 판정 함수가 없음");

const base = {
  inning: 8,
  outs: 1,
  bases: [null, { name: "2루주자" }, null],
  scoreDiff: 1,
  batterScore: 82,
  nextBatterScore: 64
};

assert(chance(base) > 0, "고의사구 조건인데 시도 확률이 0");
assert.strictEqual(chance({ ...base, inning: 6 }), 0, "7회 이전 고의사구");
assert.strictEqual(chance({ ...base, outs: 2 }), 0, "2아웃 이후 고의사구");
assert.strictEqual(chance({ ...base, bases: [{}, base.bases[1], null] }), 0, "1루가 점유된 고의사구");
assert.strictEqual(chance({ ...base, bases: [null, null, null] }), 0, "주자 없는 고의사구");
assert.strictEqual(chance({ ...base, scoreDiff: 4 }), 0, "점수차가 큰 고의사구");
assert.strictEqual(chance({ ...base, nextBatterScore: 78 }), 0, "다음 타자가 약하지 않은 고의사구");

const ctx = GM.Setup.createNewGameContext({ userTeamId: "KIA", rng: mulberry32(2026) });
const home = ctx.getTeam("KIA");
const away = ctx.getTeam("KT");
let batterIBB = 0;
let pitcherIBB = 0;
const GAMES = 300;
for (let i = 0; i < GAMES; i++) {
  const res = GM.simulateMatch(home, away, {
    rng: mulberry32(61000 + i), updateSeasonRecord: false, weather: "clear"
  });
  for (const box of [res.homeBoxScore, res.awayBoxScore]) {
    for (const b of box.batters) {
      batterIBB += b.ibb || 0;
      assert.strictEqual(
        b.pa,
        b.ab + b.bb + (b.hbp || 0) + (b.sf || 0) + (b.sh || 0),
        `${b.name} 고의사구 후 공식 타석 항등식 위반`
      );
      if ((b.ibb || 0) > 0) {
        assert((b.ibb || 0) <= b.bb, "고의사구가 볼넷 합계를 초과함");
      }
    }
    for (const p of box.pitchers) pitcherIBB += p.ibb || 0;
  }
}
console.log(`  ${GAMES}G: IBB ${batterIBB} (투수 합계 ${pitcherIBB})`);
assert(batterIBB > 0, "300경기에서 고의사구가 한 번도 발생하지 않음");
assert.strictEqual(batterIBB, pitcherIBB, "타자·투수 고의사구 합계 불일치");
console.log("ALL PASS");
