// 견제사·2루 태그업 회귀 테스트 — 느린 주자는 픽오프되고, 2아웃 전 뜬공에는 2루 주자가 3루로 태그업할 수 있다.
import assert from "node:assert";
import { loadGM, mulberry32 } from "./_lib.js";

const GM = loadGM();
assert.strictEqual(typeof GM.pickoffChance, "function", "픽오프 확률 함수가 없음");
assert.strictEqual(typeof GM.advanceRunnerOnFlyOut, "function", "뜬공 태그업 함수가 없음");

assert(GM.pickoffChance(50) > GM.pickoffChance(60), "느린 주자의 픽오프 위험이 더 낮음");
assert(GM.pickoffChance(60) > 0, "주력 60 주자의 픽오프 위험 없음");
assert.strictEqual(GM.pickoffChance(75), 0, "빠른 주자도 픽오프됨");

const runner = (name, speed) => ({ batterBox: { name, playerRef: { st: { speed } } } });

// 뜬공에서 2루→3루 태그업 성공/보류
{
  const r2 = runner("2루주자", 50);
  const out = GM.advanceRunnerOnFlyOut([null, r2, null], () => 0.01);
  assert.strictEqual(out[2], r2, "태그업 성공인데 3루로 이동하지 않음");
  assert.strictEqual(out[1], null);
}
{
  const r2 = runner("2루주자", 50);
  const out = GM.advanceRunnerOnFlyOut([null, r2, null], () => 0.99);
  assert.strictEqual(out[1], r2, "태그업 실패인데 2루에서 움직임");
  assert.strictEqual(out[2], null);
}
// 3루가 점유돼 있으면 난수 없이 제자리
{
  const r2 = runner("2루주자", 80);
  const r3 = runner("3루주자", 50);
  let calls = 0;
  const out = GM.advanceRunnerOnFlyOut([null, r2, r3], () => { calls++; return 0.01; });
  assert.strictEqual(out[1], r2);
  assert.strictEqual(out[2], r3);
  assert.strictEqual(calls, 0, "3루 점유인데 불필요한 난수 소비");
}

const ctx = GM.Setup.createNewGameContext({ userTeamId: "KIA", rng: mulberry32(2026) });
const home = ctx.getTeam("KIA");
const away = ctx.getTeam("KT");
let pickoffs = 0;
const GAMES = 600;
for (let i = 0; i < GAMES; i++) {
  const res = GM.simulateMatch(home, away, {
    rng: mulberry32(72000 + i), updateSeasonRecord: false, weather: "clear"
  });
  for (const box of [res.homeBoxScore, res.awayBoxScore]) {
    for (const p of box.pitchers) pickoffs += p.pk || 0;
    for (const b of box.batters) {
      assert.strictEqual(
        b.pa,
        b.ab + b.bb + (b.hbp || 0) + (b.sf || 0) + (b.sh || 0),
        `${b.name} 견제사·태그업 후 타석 항등식 위반`
      );
    }
  }
}
console.log(`  ${GAMES}G: PK ${pickoffs}`);
assert(pickoffs > 0, "600경기에서 견제사가 한 번도 나오지 않음");
console.log("ALL PASS");
