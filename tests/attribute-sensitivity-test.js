// 능력치 실제 반영 회귀 테스트 — 포수 외 수비도 상대 공격을 억제해야 한다.
import assert from "node:assert";
import { loadGM, mulberry32 } from "./_lib.js";

const GM = loadGM();
let fails = 0;
const check = (name, fn) => {
  try { fn(); console.log(`PASS ${name}`); }
  catch (e) { fails += 1; console.log(`FAIL ${name}: ${String(e && e.message || e).slice(0, 220)}`); }
};

function makeTeams(defense) {
  const ctx = GM.Setup.createNewGameContext({ userTeamId: "KIA", seed: 2026 });
  const home = ctx.getTeam("KIA");
  const away = ctx.getTeam("KT");
  home.roster1G.filter((p) => p.type === "batter" && p.pos !== "C").forEach((p) => { p.st.defense = defense; });
  return { home, away };
}

check("포수 외 수비 능력치가 팀 수비 평가에 반영된다", () => {
  const low = makeTeams(40);
  const high = makeTeams(90);
  const lowRating = GM.buildMatchLineup(low.home, "2026-04-01", null).teamDefense;
  const highRating = GM.buildMatchLineup(high.home, "2026-04-01", null).teamDefense;
  assert(Number.isFinite(lowRating) && Number.isFinite(highRating), "teamDefense 평가값이 없습니다");
  assert(highRating > lowRating + 20, `수비 40→90 변화가 평가에 반영되지 않음: ${lowRating}→${highRating}`);
});

check("높은 야수 수비는 같은 시드에서 상대 안타를 줄인다", () => {
  const low = makeTeams(40);
  const high = makeTeams(90);
  const play = (home, away, seed) => GM.simulateMatch(home, away, {
    rng: mulberry32(seed), updateSeasonRecord: false, weather: "clear",
    park: { name: "테스트", hr: 1, xbh: 1, hit: 1, dome: true }
  });
  let lowHits = 0, highHits = 0;
  const games = 120;
  for (let i = 0; i < games; i++) {
    lowHits += play(low.home, low.away, 1000 + i).awayBoxScore.reduce((s, b) => s + (b.h || 0), 0);
    highHits += play(high.home, high.away, 1000 + i).awayBoxScore.reduce((s, b) => s + (b.h || 0), 0);
  }
  console.log(`  defense 40 hits=${lowHits}, defense 90 hits=${highHits} (${games} games)`);
  assert(highHits < lowHits, `수비 90이 40보다 안타를 허용합니다: ${highHits} >= ${lowHits}`);
});

console.log(fails === 0 ? "ALL PASS" : `${fails} FAIL`);
process.exit(fails === 0 ? 0 : 1);
