// 부상 빈도 현실화(KBO 체감안) + 감독·코치 피로 누적 1~3경기 휴식 판단 단위 테스트 (TDD)
import assert from "node:assert";
import { loadGM, mulberry32 } from "./_lib.js";

const GM = loadGM();

let fails = 0;
function check(name, fn) {
  try {
    fn();
    console.log("PASS", name);
  } catch (e) {
    fails += 1;
    console.error("FAIL", name, "—", e.message);
  }
}

check("T1 야수 피로 누적 시 1~3경기 휴식 지정 → 다음 경기 벤치 휴식·피로 회복·차감", () => {
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  const home = ctx.getTeam("KIA");
  const away = ctx.getTeam("LG");
  // KIA 1군 주전 야수 1명에게 높은 피로도 부여 (벤치에 대체 야수가 있는 상태)
  const lineup0 = GM.buildMatchLineup(home, ctx.currentDate);
  const target = lineup0.lineup.find((x) => x.fieldPos !== "C")?.player || lineup0.lineup[0].player;
  assert(target, "선발 야수 누락");
  target.fatigue = 86;
  target.restGamesLeft = 0;

  // 1경기 진행 → 출전 후 피로 누적(92+)으로 1~3경기 휴식 판단 발동
  GM.simulateMatch(home, away, { updateSeasonRecord: true, gameDate: "2025-05-01" });
  assert(
    target.restGamesLeft >= 1 && target.restGamesLeft <= 3,
    `피로 누적(${target.fatigue}) 야수에 1~3경기 휴식이 지정되어야 함 (실제 restGamesLeft=${target.restGamesLeft})`
  );

  // 다음 경기 라인업에서 휴식 대상 야수는 선발 제외(벤치 대체자 존재 시)
  const lineup1 = GM.buildMatchLineup(home, "2025-05-02");
  const stillStarts = lineup1.lineup.some((x) => x.player.id === target.id);
  const availBatters = home.roster1G.filter((p) => p.type === "batter" && !(p.injury && p.injury.active)).length;
  if (availBatters > 9) {
    assert.strictEqual(stillStarts, false, `${target.name}은 휴식 지시 중이므로 다음 경기 선발에서 빠져야 함`);
  }

  // 다음 경기 진행 → 미출전 시 피로도 회복 및 restGamesLeft 1 차감
  const fatBefore = target.fatigue;
  const restBefore = target.restGamesLeft;
  GM.simulateMatch(home, away, { updateSeasonRecord: true, gameDate: "2025-05-02" });
  if (availBatters > 9) {
    assert(target.fatigue < fatBefore, `휴식 경기 후 피로도가 회복되어야 함 (${fatBefore} → ${target.fatigue})`);
    assert.strictEqual(target.restGamesLeft, restBefore - 1, `휴식 잔여 경기가 1 차감되어야 함 (${restBefore} → ${target.restGamesLeft})`);
  }
});

check("T2 불펜 투수 피로 누적 시 1~2경기 휴식 지정 및 불펜 우선순위 후순위화", () => {
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  const home = ctx.getTeam("KIA");
  const rp = home.roster1G.find((p) => p.type === "pitcher" && p.pos === "RP");
  assert(rp, "1군 RP 누락");
  rp.restGamesLeft = 2;
  rp.fatigue = 75;

  const lineup = GM.buildMatchLineup(home, "2025-05-03");
  const penIds = [...(lineup.setupMen || []), ...(lineup.middleRelievers || [])].map((p) => p.id);
  if (penIds.length >= 2) {
    assert.notStrictEqual(penIds[0], rp.id, "휴식 중인 불펜 투수가 1순위 셋업으로 배치되면 안 됨");
  }
});

check("T3 가용 야수가 9명뿐이면 휴식 지정이 있어도 9인 라인업이 유지된다(비상 출전 폴백)", () => {
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  const team = ctx.getTeam("KIA");
  const batters = team.roster1G.filter((p) => p.type === "batter").slice(0, 9);
  const pitchers = team.roster1G.filter((p) => p.type === "pitcher");
  batters.forEach((b) => { b.restGamesLeft = 2; });
  team.roster1G = [...batters, ...pitchers];

  const lineup = GM.buildMatchLineup(team, "2025-05-04");
  assert.strictEqual(lineup.lineup.length, 9, `비상 상황에서도 9인 라인업이 유지되어야 함 (실제 ${lineup.lineup.length})`);
});

check("T4 2시즌 실측: 팀당 시즌 부상 6~18건 · 6주+ 장기 부상 ≤3.5건 · 동시 부상 평균 ≤2.2명", () => {
  const rng = mulberry32(2028); // T4 마지막 검사 — 일일 경로의 Math.random까지 같은 시드로 고정
  Math.random = rng;
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false, rng });
  let totalInj = 0;
  let majorInj = 0;
  let weeks = 0;
  let sumConc = 0;

  while (ctx.currentDate < "2028-10-15") {
    const prev = new Set();
    ctx.kboTeams.forEach((t) => t.getAllPlayers().forEach((p) => { if (p.injury && p.injury.active) prev.add(p.id); }));
    GM.Setup.advanceDays(ctx, 7, { rng });
    const m = Number(ctx.currentDate.slice(5, 7));
    if (m >= 4 && m <= 9) {
      weeks += 1;
      let kiaConc = 0;
      ctx.kboTeams.forEach((t) => {
        t.getAllPlayers().forEach((p) => {
          if (p.injury && p.injury.active && !prev.has(p.id)) {
            totalInj += 1;
            if (p.injury.major || (p.injury.totalWeeks || p.injury.weeksLeft || 0) >= 6) majorInj += 1;
          }
          if (t.id === "KIA" && p.injury && p.injury.active) kiaConc += 1;
        });
      });
      sumConc += kiaConc;
    }
  }

  const perTeamSeason = totalInj / 10 / 2;
  const majorPerTeamSeason = majorInj / 10 / 2;
  const avgConc = sumConc / Math.max(1, weeks);
  console.log(`  [실측] 팀당/시즌=${perTeamSeason.toFixed(1)}건 · 6주+장기=${majorPerTeamSeason.toFixed(2)}건 · KIA동시부상=${avgConc.toFixed(2)}명`);
  assert(perTeamSeason >= 6 && perTeamSeason <= 18, `팀당 시즌 부상 ${perTeamSeason.toFixed(1)}건이 목표(6~18) 범위 밖`);
  assert(majorPerTeamSeason <= 3.5, `팀당 6주+ 장기 부상 ${majorPerTeamSeason.toFixed(2)}건이 상한(3.5) 초과`);
  assert(avgConc <= 2.2, `KIA 동시 부상 평균 ${avgConc.toFixed(2)}명이 상한(2.2) 초과`);
});

console.log(fails === 0 ? "ALL PASS" : `${fails} FAIL`);
process.exit(fails === 0 ? 0 : 1);
