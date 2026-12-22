// 히트앤런·스퀴즈 회귀 테스트 — 조건부 작전 확률과 실제 경기 반영·타석 항등식을 검증한다.
import assert from "node:assert";
import { loadGM, mulberry32 } from "./_lib.js";

const GM = loadGM();
assert.strictEqual(typeof GM.hitAndRunChance, "function", "히트앤런 확률 함수가 없음");
assert.strictEqual(typeof GM.squeezeChance, "function", "스퀴즈 확률 함수가 없음");

// ── 히트앤런 조건 ──
const hnrBase = { outs: 0, bases: [1, null, null], runnerSpeed: 80, batterContact: 70, stealMul: 1 };
assert(GM.hitAndRunChance(hnrBase) > 0, "히트앤런 조건인데 확률이 0");
assert.strictEqual(GM.hitAndRunChance({ ...hnrBase, outs: 2 }), 0, "2아웃 히트앤런");
assert.strictEqual(GM.hitAndRunChance({ ...hnrBase, bases: [null, 1, null] }), 0, "1루 주자 없는 히트앤런");
assert.strictEqual(GM.hitAndRunChance({ ...hnrBase, bases: [1, null, 1] }), 0, "1·3루 히트앤런(스퀴즈와 중복)");
assert.strictEqual(GM.hitAndRunChance({ ...hnrBase, runnerSpeed: 60 }), 0, "느린 주자 히트앤런");
assert.strictEqual(GM.hitAndRunChance({ ...hnrBase, batterContact: 50 }), 0, "약한 타자 히트앤런");
assert(
  GM.hitAndRunChance({ ...hnrBase, runnerSpeed: 90 }) > GM.hitAndRunChance(hnrBase),
  "빠른 주자일수록 히트앤런 확률이 높아야 함"
);
assert(
  GM.hitAndRunChance({ ...hnrBase, stealMul: 1.4 }) > GM.hitAndRunChance(hnrBase),
  "작전 성향(stealMul)이 히트앤런에 반영되지 않음"
);

// ── 스퀴즈 조건 ──
const sqBase = { inning: 8, outs: 0, bases: [null, null, 1], scoreDiff: -1, batterContact: 60, batterPower: 50, buntMul: 1 };
assert(GM.squeezeChance(sqBase) > 0, "스퀴즈 조건인데 확률이 0");
assert.strictEqual(GM.squeezeChance({ ...sqBase, inning: 5 }), 0, "6회 이전 스퀴즈");
assert.strictEqual(GM.squeezeChance({ ...sqBase, outs: 2 }), 0, "2아웃 스퀴즈");
assert.strictEqual(GM.squeezeChance({ ...sqBase, bases: [null, null, null] }), 0, "3루 주자 없는 스퀴즈");
assert.strictEqual(GM.squeezeChance({ ...sqBase, bases: [null, 1, 1] }), 0, "2루 주자 있는 스퀴즈");
assert.strictEqual(GM.squeezeChance({ ...sqBase, scoreDiff: 2 }), 0, "점수차 큰 스퀴즈");
assert.strictEqual(GM.squeezeChance({ ...sqBase, batterContact: 80, batterPower: 80 }), 0, "강타자 스퀴즈");
assert(
  GM.squeezeChance({ ...sqBase, buntMul: 1.5 }) > GM.squeezeChance(sqBase),
  "작전 성향(buntMul)이 스퀴즈에 반영되지 않음"
);

// ── 경기 반영·공식 기록 항등식 ──
const ctx = GM.Setup.createNewGameContext({ userTeamId: "KIA", rng: mulberry32(2026) });
const home = ctx.getTeam("KIA");
const away = ctx.getTeam("KT");
let hnr = 0;
let sq = 0;
const GAMES = 400;
for (let i = 0; i < GAMES; i++) {
  const res = GM.simulateMatch(home, away, {
    rng: mulberry32(84000 + i), updateSeasonRecord: false, weather: "clear"
  });
  for (const box of [res.homeBoxScore, res.awayBoxScore]) {
    for (const b of box.batters) {
      hnr += b.hnr || 0;
      sq += b.sq || 0;
      assert.strictEqual(
        b.pa,
        b.ab + b.bb + (b.hbp || 0) + (b.sf || 0) + (b.sh || 0),
        `${b.name} 히트앤런·스퀴즈 후 타석 항등식 위반`
      );
    }
    for (const p of box.pitchers) {
      assert(p.outs >= 0, "투수 아웃 수가 음수");
    }
  }
}
console.log(`  ${GAMES}G: HNR ${hnr} · SQ ${sq}`);
assert(hnr > 0, "400경기에서 히트앤런이 한 번도 나오지 않음");
assert(sq > 0, "400경기에서 스퀴즈가 한 번도 나오지 않음");
console.log("ALL PASS");
