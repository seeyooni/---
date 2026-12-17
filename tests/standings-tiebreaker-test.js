// KBO 공식 순위 타이브레이커 회귀 테스트
// 리그 규정 제3조 3항: 승률 동률 시 해당 구단간 전적 다승 → 해당 구단간 다득점 → 전년도 성적.
import assert from "node:assert";
import { loadGM, mulberry32 } from "./_lib.js";

const GM = loadGM();

const mkTeam = (id, w, l, prevRank, h2h = {}, runDiff = 0) => ({
  id,
  name: id,
  city: id,
  record: { w, l, d: 0, rs: Math.max(0, runDiff), ra: Math.max(0, -runDiff), h2h },
  prevRank,
  ownerTrust: 50,
  fanRatio: 50
});

const order = (ctx) => GM.calculateKBOStandings(ctx).map((r) => r.teamId);

// 1) 상대 전적 다승이 득실차보다 우선한다
{
  const ctx = {
    kboTeams: [
      mkTeam("A", 10, 10, 9, { B: { w: 6, l: 4, d: 0, rf: 40, ra: 30 } }, -50),
      mkTeam("B", 10, 10, 2, { A: { w: 4, l: 6, d: 0, rf: 30, ra: 40 } }, 50)
    ]
  };
  assert.deepStrictEqual(order(ctx), ["A", "B"], "상대 전적 다승이 순위에 반영되지 않음");
}

// 2) 상대 전적 다승이 같으면 해당 구단간 다득점
{
  const ctx = {
    kboTeams: [
      mkTeam("A", 10, 10, 1, { B: { w: 5, l: 5, d: 0, rf: 20, ra: 35 } }),
      mkTeam("B", 10, 10, 9, { A: { w: 5, l: 5, d: 0, rf: 35, ra: 20 } })
    ]
  };
  assert.deepStrictEqual(order(ctx), ["B", "A"], "상대 전적 다득점이 순위에 반영되지 않음");
}

// 3) 둘 다 같으면 전년도 성적
{
  const ctx = {
    kboTeams: [
      mkTeam("A", 10, 10, 8, { B: { w: 5, l: 5, d: 0, rf: 25, ra: 25 } }),
      mkTeam("B", 10, 10, 3, { A: { w: 5, l: 5, d: 0, rf: 25, ra: 25 } })
    ]
  };
  assert.deepStrictEqual(order(ctx), ["B", "A"], "전년도 성적이 순위에 반영되지 않음");
}

// 4) 3개 구단 동률 — 동률 그룹 내부 경기만 집계한다(그룹 밖 상대 전적은 무시)
{
  const ctx = {
    kboTeams: [
      mkTeam("A", 10, 10, 1, {
        B: { w: 1, l: 2, d: 0, rf: 5, ra: 8 },
        C: { w: 2, l: 1, d: 0, rf: 6, ra: 4 },
        D: { w: 10, l: 0, d: 0, rf: 90, ra: 10 } // 그룹 밖
      }),
      mkTeam("B", 10, 10, 5, {
        A: { w: 2, l: 1, d: 0, rf: 8, ra: 5 },
        C: { w: 2, l: 1, d: 0, rf: 9, ra: 6 },
        D: { w: 0, l: 10, d: 0, rf: 5, ra: 80 }
      }),
      mkTeam("C", 10, 10, 9, {
        A: { w: 1, l: 2, d: 0, rf: 4, ra: 6 },
        B: { w: 1, l: 2, d: 0, rf: 6, ra: 9 },
        D: { w: 1, l: 9, d: 0, rf: 20, ra: 60 }
      }),
      mkTeam("D", 12, 8, 4, {})
    ]
  };
  const ranked = GM.calculateKBOStandings(ctx).map((r) => r.teamId);
  // D가 승률 1위. A·B·C 그룹은 그룹 내 다승 B(4) > C(2), A(3에 그룹내 3승? A: vsB 1 + vsC 2 = 3) → A > C
  assert.strictEqual(ranked[0], "D");
  assert.deepStrictEqual(ranked.slice(1), ["B", "A", "C"], "3개 구단 동률 그룹 내부 전적 집계가 틀림");
}

// 5) 경기 기록 시 시즌 전적에 상대 전적(h2h)이 양방향으로 누적된다
{
  const ctx = GM.Setup.createNewGameContext({ userTeamId: "KIA", rng: mulberry32(2026) });
  const home = ctx.getTeam("KIA");
  const away = ctx.getTeam("KT");
  home.record = { w: 0, l: 0, d: 0, rs: 0, ra: 0 };
  away.record = { w: 0, l: 0, d: 0, rs: 0, ra: 0 };
  const res = GM.simulateMatch(home, away, { rng: mulberry32(41001), updateSeasonRecord: true, weather: "clear" });
  const hh = home.record.h2h && home.record.h2h[away.id];
  const ah = away.record.h2h && away.record.h2h[home.id];
  assert(hh && ah, "경기 후 상대 전적이 기록되지 않음");
  assert.strictEqual(hh.rf + hh.ra, res.homeScore + res.awayScore);
  assert.strictEqual(hh.rf, res.homeScore);
  assert.strictEqual(ah.rf, res.awayScore);
  assert.strictEqual(hh.w + hh.l + hh.d, 1);
  assert.strictEqual(ah.w + ah.l + ah.d, 1);
}

console.log("ALL PASS");
