// 교체 출전의 시즌 기록·수비 이닝·피로 회귀 테스트
import assert from "node:assert";
import { loadGM, mulberry32 } from "./_lib.js";

const GM = loadGM();
let tested = 0;

for (let seed = 0; seed < 40 && tested < 3; seed++) {
  const ctx = GM.Setup.createNewGameContext({ userTeamId: "KIA", rng: mulberry32(2026 + seed) });
  const home = ctx.getTeam("KIA");
  const away = ctx.getTeam("KT");
  const players = new Map();
  [home, away].forEach((t) => t.getAllPlayers().forEach((p) => { p.fatigue = 0; players.set(p.id, p); }));

  const res = GM.simulateMatch(home, away, {
    rng: mulberry32(120000 + seed), updateSeasonRecord: true, weather: "clear"
  });
  const hasZeroPaSub = [...res.homeBoxScore.batters, ...res.awayBoxScore.batters].some((b) => b.subIn && b.pa === 0);
  if (!hasZeroPaSub) continue;
  tested++;

  for (const [box, opp] of [[res.homeBoxScore, res.awayBoxScore], [res.awayBoxScore, res.homeBoxScore]]) {
    for (const b of box.batters) {
      const p = players.get(b.playerId);
      if (b.subIn && b.pa === 0) {
        assert((p.rec.g || 0) >= 1, `${b.name} 교체 출전인데 시즌 출장수가 누락됨 (PA=0)`);
        assert((p.rec.r || 0) >= (b.r || 0), `${b.name} 득점이 시즌 기록에 누락됨`);
        assert((p.rec.sb || 0) >= (b.sb || 0), `${b.name} 도루가 시즌 기록에 누락됨`);
      }
      if ((b.pa || 0) > 0) {
        assert((p.fatigue || 0) >= 6, `${b.name} 출전 후 피로가 비출전 회복으로 잘못 감소함 (${p.fatigue})`);
      }
    }

    // 타순별 수비 이닝 합은 실제 팀 수비 반 이닝 수와 같아야 한다(선발+교체 합산이 9이닝×2가 아님).
    const halfCount = (box === res.homeBoxScore ? res.innings.away : res.innings.home).length;
    const byOrder = new Map();
    for (const b of box.batters) {
      if (b.pos === "DH") continue;
      byOrder.set(b.batOrder, (byOrder.get(b.batOrder) || 0) + (b.defInnGame || 0));
    }
    for (const [order, inn] of byOrder) {
      assert.strictEqual(inn, halfCount, `${order}번 타순 수비 이닝 합계 불일치: ${inn} != ${halfCount}`);
    }

    // 최종 라인업의 팀 수비 평가가 마지막 투수에게도 반영되어야 한다.
    const weights = { C: 1.4, SS: 1.3, CF: 1.2, "2B": 1.1, "3B": 1.0, LF: 0.8, RF: 0.8, "1B": 0.6 };
    let sum = 0, weight = 0;
    box.batters.filter((b) => !b.replaced).forEach((b) => {
      const w = weights[b.pos] || 0;
      if (!w) return;
      const p = players.get(b.playerId);
      sum += (p.st.defense || 50) * w;
      weight += w;
    });
    const expectedDef = weight ? sum / weight : 65;
    const lastPitcher = box.pitchers[box.pitchers.length - 1];
    assert(Math.abs((lastPitcher.teamDefense || 65) - expectedDef) < 1e-9, `교체 후 팀 수비 평가 불일치: ${lastPitcher.teamDefense} != ${expectedDef}`);
  }
}

assert(tested > 0, "PA=0 교체 출전 표본을 찾지 못함");
console.log(`ALL PASS (${tested} samples)`);
