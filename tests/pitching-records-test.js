// 투수 기록 회귀 테스트 — 블론세이브·QS·완투·완봉이 선수별로 남고 규칙에 맞아야 한다.
import assert from "node:assert";
import { loadGM, mulberry32 } from "./_lib.js";

const GM = loadGM();
const ctx = GM.Setup.createNewGameContext({ userTeamId: "KIA", rng: mulberry32(2026) });
const home = ctx.getTeam("KIA");
const away = ctx.getTeam("KT");
const GAMES = 240;
const totals = { bs: 0, qs: 0, cg: 0, sho: 0 };

for (let i = 0; i < GAMES; i++) {
  const res = GM.simulateMatch(home, away, {
    rng: mulberry32(101000 + i), updateSeasonRecord: false, weather: "clear"
  });
  for (const [box, oppScore, label] of [
    [res.homeBoxScore, res.awayScore, "home"],
    [res.awayBoxScore, res.homeScore, "away"]
  ]) {
    for (const p of box.pitchers) {
      assert(Number.isFinite(p.bs) && p.bs >= 0, `${p.name} 블론세이브 필드 누락`);
      assert.strictEqual(typeof p.qs, "boolean", `${p.name} QS 필드 누락`);
      assert.strictEqual(typeof p.cg, "boolean", `${p.name} 완투 필드 누락`);
      assert.strictEqual(typeof p.sho, "boolean", `${p.name} 완봉 필드 누락`);
      if (p.bs > 0) {
        assert(!p.isStarter && p.enteredInSaveSit, `${label}: ${p.name} 세이브 상황 외 블론세이브`);
      }
      if (p.qs) {
        assert(p.isStarter && p.outs >= 18 && p.er <= 3, `${label}: ${p.name} QS 조건 불일치 (${p.outs}아웃 ${p.er}자책)`);
      }
      if (p.cg) assert(p.isStarter && p.outs >= 24, `${label}: ${p.name} 완투 조건 불일치 (${p.outs}아웃)`);
      if (p.sho) {
        assert(p.cg && oppScore === 0, `${label}: ${p.name} 완봉 조건 불일치 (상대 ${oppScore}점)`);
      }
      totals.bs += p.bs;
      if (p.qs) totals.qs++;
      if (p.cg) totals.cg++;
      if (p.sho) totals.sho++;
    }
  }
}

assert(totals.bs > 0, "240경기 블론세이브 0");
assert(totals.qs > 0, "240경기 QS 0");
assert(totals.cg > 0, "240경기 완투 0");
assert(totals.sho <= totals.cg, "완봉이 완투보다 많음");

// 시즌 기록 합산
const ctx2 = GM.Setup.createNewGameContext({ userTeamId: "KIA", rng: mulberry32(2027) });
const h2 = ctx2.getTeam("KIA"), a2 = ctx2.getTeam("KT");
const sumRec = (key) => [...h2.getAllPlayers(), ...a2.getAllPlayers()]
  .reduce((s, p) => s + ((p.rec && p.rec[key]) || 0), 0);
const keys = ["bs", "qs", "cg", "sho"];
const before = Object.fromEntries(keys.map((k) => [k, sumRec(k)]));
const boxTotals = Object.fromEntries(keys.map((k) => [k, 0]));
for (let i = 0; i < 30; i++) {
  const res = GM.simulateMatch(h2, a2, { rng: mulberry32(202000 + i), updateSeasonRecord: true, weather: "clear" });
  for (const box of [res.homeBoxScore, res.awayBoxScore]) {
    for (const p of box.pitchers) {
      boxTotals.bs += p.bs || 0;
      if (p.qs) boxTotals.qs++;
      if (p.cg) boxTotals.cg++;
      if (p.sho) boxTotals.sho++;
    }
  }
}
for (const k of keys) {
  assert.strictEqual(sumRec(k) - before[k], boxTotals[k], `시즌 투수 기록 ${k} 합산 불일치`);
}
console.log(`  ${GAMES}G: BS ${totals.bs}, QS ${totals.qs}, CG ${totals.cg}, SHO ${totals.sho}`);
console.log("ALL PASS");
