// 현실성 이벤트 회귀 테스트 — 사구(HBP)·실책/비자책점이 경기 판정과 기록에 반영되어야 한다.
import assert from "node:assert";
import { loadGM, mulberry32 } from "./_lib.js";

const GM = loadGM();
let fails = 0;
const check = (name, fn) => {
  try { fn(); console.log(`PASS ${name}`); }
  catch (e) { fails += 1; console.log(`FAIL ${name}: ${String(e && e.message || e).slice(0, 240)}`); }
};

const PARK = { name: "테스트", hr: 1, xbh: 1, hit: 1, dome: true };

function makeTeams(defense) {
  const ctx = GM.Setup.createNewGameContext({ userTeamId: "KIA", seed: 2026 });
  const home = ctx.getTeam("KIA");
  const away = ctx.getTeam("KT");
  if (defense != null) {
    home.roster1G.filter((p) => p.type === "batter" && p.pos !== "C").forEach((p) => { p.st.defense = defense; });
  }
  return { home, away };
}

function playGames(teams, seedBase, games = 120) {
  const tot = { pa: 0, ab: 0, bb: 0, hbp: 0, errors: 0, rAllowed: 0, er: 0 };
  for (let i = 0; i < games; i++) {
    const res = GM.simulateMatch(teams.home, teams.away, {
      rng: mulberry32(seedBase + i), updateSeasonRecord: false, weather: "clear", park: PARK
    });
    tot.errors += (res.homeErrors || 0) + (res.awayErrors || 0);
    for (const box of [res.homeBoxScore, res.awayBoxScore]) {
      for (const b of box.batters) {
        assert.strictEqual(b.pa, b.ab + b.bb + (b.hbp || 0) + (b.sf || 0) + (b.sh || 0), `${b.name} 타석 항등식 위반: pa=${b.pa} ab=${b.ab} bb=${b.bb} hbp=${b.hbp} sf=${b.sf} sh=${b.sh}`);
        tot.pa += b.pa; tot.ab += b.ab; tot.bb += b.bb; tot.hbp += b.hbp || 0;
      }
      for (const p of box.pitchers) {
        assert((p.er || 0) <= (p.rAllowed || 0), `${p.name} 자책점이 실점보다 큼: er=${p.er} r=${p.rAllowed}`);
        tot.rAllowed += p.rAllowed || 0; tot.er += p.er || 0;
      }
    }
  }
  return tot;
}

check("사구가 발생하고 타수에 포함되지 않는다 (타석 = 타수 + 볼넷 + 사구 + 희생타)", () => {
  const t = playGames(makeTeams(null), 31000);
  const rate = t.hbp / t.pa;
  console.log(`  HBP ${t.hbp}/${t.pa} PA (${(rate * 100).toFixed(2)}%)`);
  assert(t.hbp > 0, "120경기에서 사구가 한 번도 나오지 않음");
  assert(rate > 0.004 && rate < 0.020, `사구 비율이 KBO 범위(0.4~2%) 밖: ${(rate * 100).toFixed(2)}%`);
});

check("실책이 기록되고 그로 인한 실점은 비자책점으로 분리된다", () => {
  const t = playGames(makeTeams(null), 31000);
  const perTeamGame = t.errors / (120 * 2);
  const unearned = t.rAllowed - t.er;
  console.log(`  errors ${t.errors} (${perTeamGame.toFixed(2)}/팀경기), unearned runs ${unearned}/${t.rAllowed}`);
  assert(t.errors > 0, "120경기에서 실책이 한 번도 나오지 않음");
  assert(perTeamGame > 0.2 && perTeamGame < 1.2, `실책 빈도가 KBO 범위(0.2~1.2/팀경기) 밖: ${perTeamGame.toFixed(2)}`);
  assert(unearned > 0, "실책이 있어도 비자책점이 한 점도 발생하지 않음");
});

check("수비 능력치가 낮을수록 실책이 늘어난다", () => {
  const low = playGames(makeTeams(40), 32000);
  const high = playGames(makeTeams(90), 32000);
  console.log(`  defense 40 errors=${low.errors}, defense 90 errors=${high.errors} (120 games)`);
  assert(low.errors > high.errors, `수비 40이 90보다 실책이 적음: ${low.errors} <= ${high.errors}`);
});

console.log(fails === 0 ? "ALL PASS" : `${fails} FAIL`);
process.exit(fails === 0 ? 0 : 1);
