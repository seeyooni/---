// 감독 플레이 스타일 전술 반영 회귀 테스트
// 스몰볼 감독은 번트·도루 시도가 많고, 육성 감독은 작전·벤치 교체가 보수적이어야 한다.
import assert from "node:assert";
import { loadGM, mulberry32 } from "./_lib.js";

const GM = loadGM();
const ctx = GM.Setup.createNewGameContext({ userTeamId: "KIA", rng: mulberry32(2026) });
const home = ctx.getTeam("KIA");
const away = ctx.getTeam("KT");
const GAMES = 300;

function runWithStyle(style) {
  const prevStyle = home.coachingStaff.manager.style;
  home.coachingStaff.manager.style = style;
  const totals = { sh: 0, sbAtt: 0, ph: 0, pr: 0 };
  for (let i = 0; i < GAMES; i++) {
    const res = GM.simulateMatch(home, away, {
      rng: mulberry32(51000 + i), updateSeasonRecord: false, weather: "clear"
    });
    for (const b of res.homeBoxScore.batters) {
      totals.sh += b.sh || 0;
      totals.sbAtt += (b.sb || 0) + (b.cs || 0);
      if (b.subIn === "PH") totals.ph++;
      if (b.subIn === "PR") totals.pr++;
    }
  }
  home.coachingStaff.manager.style = prevStyle;
  return totals;
}

const small = runWithStyle("스몰볼");
const data = runWithStyle("데이터");
const dev = runWithStyle("육성");
const balance = runWithStyle("균형");

console.log("  스타일별 300G 누적:", JSON.stringify({ small, data, dev, balance }));

assert(small.sh > dev.sh, `스몰볼 감독 희생번트(${small.sh})가 육성 감독(${dev.sh})보다 많아야 함`);
assert(small.sbAtt > dev.sbAtt, `스몰볼 감독 도루 시도(${small.sbAtt})가 육성 감독(${dev.sbAtt})보다 많아야 함`);
assert(small.pr >= dev.pr, `스몰볼 감독 대주자(${small.pr})가 육성 감독(${dev.pr})보다 적으면 안 됨`);
assert(data.ph >= dev.ph, `데이터 감독 대타(${data.ph})가 육성 감독(${dev.ph})보다 적으면 안 됨`);
assert(balance.sh > dev.sh, "균형 감독 번트가 육성 감독보다 많아야 함");

// 감독 정보가 없는 팀도 균형 기본값으로 정상 동작
const prevStaff = home.coachingStaff;
home.coachingStaff = null;
const res = GM.simulateMatch(home, away, {
  rng: mulberry32(51999), updateSeasonRecord: false, weather: "clear"
});
assert(res.homeBoxScore && res.homeBoxScore.batters.length > 0, "감독 정보 없을 때 경기 시뮬 실패");
home.coachingStaff = prevStaff;

console.log("ALL PASS");
