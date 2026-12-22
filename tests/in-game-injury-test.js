// 경기 중 부상 교체 회귀 테스트 — 피로에 따라 부상 확률이 오르고, 부상 선수는 벤치 선수로 교체되며 1~3경기 휴식한다.
import assert from "node:assert";
import { loadGM, mulberry32 } from "./_lib.js";

const GM = loadGM();
assert.strictEqual(typeof GM.inGameInjuryChance, "function", "경기 중 부상 확률 함수가 없음");

const fresh = GM.inGameInjuryChance({ fatigue: 20, isPitcher: false });
const tired = GM.inGameInjuryChance({ fatigue: 85, isPitcher: false });
const pitcher = GM.inGameInjuryChance({ fatigue: 85, isPitcher: true });
assert(fresh > 0, "피로가 낮아도 부상 확률이 0");
assert(tired > fresh, "피로가 높을수록 부상 확률이 높아야 함");
assert(pitcher > 0 && pitcher < tired, "투수 부상 확률은 타자보다 낮아야 함");
assert(GM.inGameInjuryChance({ fatigue: 200, isPitcher: false }) <= 0.004, "부상 확률 상한 초과");
assert(GM.inGameInjuryChance({ fatigue: 10, isPitcher: true }) < 0.0005, "투수 기본 부상 확률이 과도");

const ctx = GM.Setup.createNewGameContext({ userTeamId: "KIA", rng: mulberry32(2026) });
const home = ctx.getTeam("KIA");
const away = ctx.getTeam("KT");
let batterExits = 0;
let pitcherExits = 0;
const GAMES = 600;
for (let i = 0; i < GAMES; i++) {
  const res = GM.simulateMatch(home, away, {
    rng: mulberry32(85000 + i), updateSeasonRecord: false, weather: "clear"
  });
  assert(Array.isArray(res.injuryExits), "injuryExits 배열 누락");
  const boxes = [...res.homeBoxScore, ...res.awayBoxScore];
  for (const ev of res.injuryExits) {
    if (ev.isPitcher) pitcherExits++;
    else batterExits++;
    const outBox = boxes.find((b) => b.playerId === ev.playerId);
    assert(outBox, `${ev.playerName} 부상 선수 박스 누락`);
    assert.strictEqual(outBox.replaced, true, `${ev.playerName} 퇴장 표시 누락`);
    const inBox = boxes.find((b) => b.playerId === ev.replacementId);
    assert(inBox, `${ev.replacementName} 교체 선수 박스 누락`);
    assert.strictEqual(inBox.subIn, "INJ", `${ev.replacementName} 교체 사유 누락`);
    assert(ev.gamesOut >= 1 && ev.gamesOut <= 3, `휴식 경기 수 이상: ${ev.gamesOut}`);
    assert(ev.inning >= 1 && ev.inning <= 11, `이닝 이상: ${ev.inning}`);
    assert(ev.teamId === "KIA" || ev.teamId === "KT", `팀 ID 이상: ${ev.teamId}`);
  }
  for (const box of [res.homeBoxScore, res.awayBoxScore]) {
    for (const b of box.batters) {
      assert.strictEqual(
        b.pa,
        b.ab + b.bb + (b.hbp || 0) + (b.sf || 0) + (b.sh || 0),
        `${b.name} 부상 교체 후 타석 항등식 위반`
      );
    }
  }
}
console.log(`  ${GAMES}G: 타자 부상 ${batterExits} · 투수 부상 ${pitcherExits}`);
assert(batterExits > 0, "600경기에서 타자 경기 중 부상이 한 번도 없음");
assert(pitcherExits > 0, "600경기에서 투수 경기 중 부상이 한 번도 없음");

// updateSeasonRecord 경로: 부상 교체 선수에게 휴식 경기가 부여된다
const ctx2 = GM.Setup.createNewGameContext({ userTeamId: "KIA", rng: mulberry32(2027) });
const home2 = ctx2.getTeam("KIA");
const away2 = ctx2.getTeam("KT");
let persisted = 0;
for (let i = 0; i < 150 && persisted === 0; i++) {
  const res = GM.simulateMatch(home2, away2, {
    rng: mulberry32(86000 + i), updateSeasonRecord: true, currentDate: "2026-04-01", weather: "clear"
  });
  for (const ev of res.injuryExits) {
    const team = ev.teamId === "KIA" ? home2 : away2;
    const player = team.getAllPlayers().find((p) => p.id === ev.playerId);
    assert(player, "부상 선수 조회 실패");
    assert((player.restGamesLeft || 0) >= 1, `${player.name} 경기 중 부상 후 휴식 미지정`);
    persisted++;
  }
}
assert(persisted > 0, "150경기에서 updateSeasonRecord 부상 교체가 나오지 않음");
console.log("ALL PASS");
