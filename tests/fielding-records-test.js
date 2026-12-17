// 개인 수비 기록 회귀 테스트 — 자살·보살·실책·도루 저지가 선수별로 남고 합계가 팀 기록과 맞아야 한다.
import assert from "node:assert";
import { loadGM, mulberry32 } from "./_lib.js";

const GM = loadGM();
const ctx = GM.Setup.createNewGameContext({ userTeamId: "KIA", rng: mulberry32(2026) });
const home = ctx.getTeam("KIA");
const away = ctx.getTeam("KT");
const GAMES = 240;
const totals = { e: 0, po: 0, a: 0, csDef: 0, sbAllowed: 0 };

for (let i = 0; i < GAMES; i++) {
  const res = GM.simulateMatch(home, away, {
    rng: mulberry32(101000 + i), updateSeasonRecord: false, weather: "clear"
  });
  for (const [box, teamErrors, label] of [
    [res.homeBoxScore, res.homeErrors, "home"],
    [res.awayBoxScore, res.awayErrors, "away"]
  ]) {
    let po = 0, e = 0;
    for (const b of box.batters) {
      assert(Number.isFinite(b.e) && b.e >= 0, `${b.name} 실책 기록 누락`);
      assert(Number.isFinite(b.po) && b.po >= 0, `${b.name} 자살 기록 누락`);
      assert(Number.isFinite(b.a) && b.a >= 0, `${b.name} 보살 기록 누락`);
      assert(Number.isFinite(b.csDef) && b.csDef >= 0, `${b.name} 도루 저지 기록 누락`);
      assert(Number.isFinite(b.sbAllowed) && b.sbAllowed >= 0, `${b.name} 도루 허용 기록 누락`);
      po += b.po;
      e += b.e;
      totals.a += b.a;
      totals.csDef += b.csDef;
      totals.sbAllowed += b.sbAllowed;
    }
    const pitcherOuts = box.pitchers.reduce((s, p) => s + (p.outs || 0), 0);
    assert.strictEqual(po, pitcherOuts, `${label}: 자살 합계(${po})가 투수 아웃 수(${pitcherOuts})와 불일치`);
    assert.strictEqual(e, teamErrors, `${label}: 개인 실책 합계(${e})가 팀 실책(${teamErrors})과 불일치`);
    totals.po += po;
    totals.e += e;
  }
}

assert(totals.po > 0, "240경기 자살 기록 0");
assert(totals.a > 0, "240경기 보살 기록 0");
assert(totals.e > 0, "240경기 실책 기록 0");
assert(totals.csDef > 0, "240경기 포수 도루 저지 0");
assert(totals.sbAllowed > 0, "240경기 포수 도루 허용 0");

// 시즌 기록 합산 — 박스의 수비 기록이 선수 시즌 기록에 그대로 누적되어야 한다.
const ctx2 = GM.Setup.createNewGameContext({ userTeamId: "KIA", rng: mulberry32(2027) });
const h2 = ctx2.getTeam("KIA"), a2 = ctx2.getTeam("KT");
const sumRec = (key) => [...h2.getAllPlayers(), ...a2.getAllPlayers()]
  .reduce((s, p) => s + ((p.rec && p.rec[key]) || 0), 0);
const keys = ["e", "po", "a", "csDef", "sbAllowed"];
const before = Object.fromEntries(keys.map((k) => [k, sumRec(k)]));
const boxTotals = Object.fromEntries(keys.map((k) => [k, 0]));
for (let i = 0; i < 30; i++) {
  const res = GM.simulateMatch(h2, a2, { rng: mulberry32(202000 + i), updateSeasonRecord: true, weather: "clear" });
  for (const box of [res.homeBoxScore, res.awayBoxScore]) {
    for (const b of box.batters) keys.forEach((k) => { boxTotals[k] += b[k] || 0; });
  }
}
for (const k of keys) {
  assert.strictEqual(sumRec(k) - before[k], boxTotals[k], `시즌 수비 기록 ${k} 합산 불일치`);
}
console.log(`  ${GAMES}G: E ${totals.e}, PO ${totals.po}, A ${totals.a}, CS ${totals.csDef}, SB허용 ${totals.sbAllowed}`);
console.log("ALL PASS");
