// 타팀 방출 선수 시장 등재·영입·이중 노화 방지·은퇴 미혼입 단위 테스트 (TDD)
import assert from "node:assert";
import { loadGM } from "./_lib.js";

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

function makeDetRng(seed0 = 42) {
  let seed = seed0 >>> 0;
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

check("T1 시즌 전환 시 타팀 국내 방출 선수(YOUNG_RELEASE·ROSTER_TRIM)가 releasedPool에 등재된다", () => {
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  ctx.currentYear = 2025;
  ctx.firstPlayedSeason = 2025;
  ctx.releasedPool = [];
  // 타 구단(LG) 육성군에 정원(8명) 초과분을 만들어 ROSTER_TRIM 발생을 결정적으로 보장
  const lg = ctx.getTeam("LG");
  assert(lg, "LG 구단 누락");
  const extraIds = [];
  for (let i = 0; i < 6; i++) {
    const p = GM.generatePlayer({
      pos: i % 2 === 0 ? "RP" : "LF",
      status: "YUKSEONG",
      teamId: lg.id,
      tierMean: 52,
      tierSpread: 3,
      ageRange: [27, 29],
      nationality: "KOR",
      rng: makeDetRng(100 + i)
    });
    p._ageBefore = p.age;
    lg.rosterDev.push(p);
    extraIds.push(p.id);
  }
  // LG 2군이 30명 미만이면 승격 흡수되므로 30명으로 채워 방출이 반드시 일어나게 함
  while (lg.roster2G.length < 30) {
    const filler = GM.generatePlayer({
      pos: "1B",
      status: "2GUN",
      teamId: lg.id,
      tierMean: 62,
      tierSpread: 2,
      ageRange: [24, 26],
      nationality: "KOR",
      rng: makeDetRng(200 + lg.roster2G.length)
    });
    lg.roster2G.push(filler);
  }

  GM.SpringCamp.finalizeOffseasonAndStartSeason(ctx, { rng: makeDetRng(777) });

  const market = GM.NonFA.getReleasedMarket(ctx);
  const fromOther = market.filter((e) => e.formerTeamId && e.formerTeamId !== ctx.userTeamId);
  assert(fromOther.length > 0, `타팀 방출 선수가 시장에 등재되어야 함 (현재 ${fromOther.length}명)`);

  // 이중 나이 증가 방지: 방출 전 나이 + 1이어야 함 (+2 금지)
  const tracked = fromOther.find((e) => extraIds.includes(e.player.id));
  assert(tracked, "LG 육성군 정리 방출 선수가 releasedPool에 포함되어야 함");
  assert.strictEqual(
    tracked.player.age,
    tracked.player._ageBefore + 1,
    `이중 나이 증가 발생: 방출 전 ${tracked.player._ageBefore}세 → 현재 ${tracked.player.age}세`
  );
  assert.strictEqual(tracked.formerTeamId, "LG");
  assert(tracked.releasedDate && String(tracked.releasedDate).startsWith(String(ctx.currentYear)), `releasedDate 누락/불일치: ${tracked.releasedDate}`);
  assert(!tracked.player.retiredYear, "방출 시장 선수에 retiredYear가 남아있으면 안 됨");
  assert(
    (ctx.leagueNews || []).some((n) => String(n).includes("방출 시장") && String(n).includes("자유계약")),
    "리그 뉴스에 타 구단 방출 시장 안내 1줄 누락"
  );
});

check("T2 은퇴(RETIRE)·외국인 선수는 releasedPool에 혼입되지 않는다", () => {
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  ctx.currentYear = 2025;
  ctx.firstPlayedSeason = 2025;
  ctx.releasedPool = [];
  const ssg = ctx.getTeam("SSG");
  // 46세 국내 노장 (retireProb = 1.0 → RETIRE)
  const veteran = GM.generatePlayer({
    pos: "DH",
    status: "2GUN",
    teamId: ssg.id,
    tierMean: 60,
    tierSpread: 2,
    ageRange: [46, 46],
    nationality: "KOR",
    rng: makeDetRng(301)
  });
  // 42세 외국인 (age>=40 → RETIRE)
  const oldForeign = GM.generatePlayer({
    pos: "SP",
    status: "1GUN",
    teamId: ssg.id,
    tierMean: 75,
    tierSpread: 2,
    ageRange: [42, 42],
    nationality: "USA",
    rng: makeDetRng(302)
  });
  ssg.roster2G.push(veteran);
  ssg.roster1G.push(oldForeign);

  GM.SpringCamp.finalizeOffseasonAndStartSeason(ctx, { rng: makeDetRng(888) });

  const poolIds = new Set((ctx.releasedPool || []).map((p) => p.id));
  assert(!poolIds.has(veteran.id), "자연 은퇴(RETIRE) 선수가 releasedPool에 혼입됨");
  assert(!poolIds.has(oldForeign.id), "외국인 선수가 releasedPool에 혼입됨");
  assert(
    (ctx.releasedPool || []).every((p) => (!p.nationality || p.nationality === "KOR") && !p.isAsianQuarter),
    "releasedPool에 외국인/아시아쿼터가 포함됨"
  );
});

check("T3 타팀 방출 선수 스카우트 리포트 조회 및 자유계약 영입(예산 차감·2군 합류·풀 제거)", () => {
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  ctx.currentYear = 2025;
  ctx.firstPlayedSeason = 2025;
  ctx.releasedPool = [];
  const lg = ctx.getTeam("LG");
  while (lg.roster2G.length < 30) {
    lg.roster2G.push(
      GM.generatePlayer({ pos: "RF", status: "2GUN", teamId: lg.id, tierMean: 60, tierSpread: 2, ageRange: [25, 27], nationality: "KOR", rng: makeDetRng(400 + lg.roster2G.length) })
    );
  }
  for (let i = 0; i < 4; i++) {
    lg.rosterDev.push(
      GM.generatePlayer({ pos: "SP", status: "YUKSEONG", teamId: lg.id, tierMean: 55, tierSpread: 3, ageRange: [26, 28], nationality: "KOR", rng: makeDetRng(450 + i) })
    );
  }

  GM.SpringCamp.finalizeOffseasonAndStartSeason(ctx, { rng: makeDetRng(999) });

  const target = GM.NonFA.getReleasedMarket(ctx).find((e) => e.formerTeamId !== ctx.userTeamId);
  assert(target, "영입 대상 타팀 방출 선수 없음");

  // 스카우트 리포트 조회 가능 여부
  const report = GM.Setup.inspectProspectReport(ctx, target.player.id);
  assert(report && Array.isArray(report.stats) && report.stats.length > 0, "방출 선수 스카우트 리포트 조회 실패");

  const userTeam = ctx.getUserTeam();
  userTeam.budget = 5000000;
  const beforeBudget = userTeam.budget;
  const half = Math.floor((target.demandTotal * 0.5) / 100) * 100;
  const salary = Math.max(3000, target.demandTotal - half);

  const res = GM.NonFA.signReleasedPlayer(ctx, userTeam.id, target.player.id, { bonus: half, salary });
  assert.strictEqual(res.ok, true, `방출 선수 영입 실패: ${res.reason}`);
  assert.strictEqual(userTeam.budget, beforeBudget - half, "계약금만큼 예산 차감되어야 함");
  assert.strictEqual(target.player.teamId, userTeam.id, "소속 구단이 유저 구단으로 변경되어야 함");
  assert(
    userTeam.getAllPlayers().some((p) => p.id === target.player.id),
    "영입 선수가 유저 구단 로스터(2군)에 합류해야 함"
  );
  assert(
    !(ctx.releasedPool || []).some((p) => p.id === target.player.id),
    "영입 완료된 선수는 releasedPool에서 제거되어야 함"
  );
});

check("T4 2027 초기 방출 풀은 중복·신인·상무 유출 없이 유효한 상태를 유지한다", () => {
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  const pool = ctx.releasedPool || [];
  assert(pool.length > 0, "신인 정원 정리로 방출 시장이 형성되어야 함");
  assert.strictEqual(new Set(pool.map((p) => p.id)).size, pool.length, "방출 풀 ID 중복");
  assert(pool.every((p) => !p.teamId && p.status === "RELEASED" && p.formerTeamId), "방출 풀 소속·상태·원소속 불변식");
  assert(!pool.some((p) => p.draftInfo && Number(p.draftInfo.year) === 2027), "2027 신인이 방출 시장에 유출되면 안 됨");
  assert(!pool.some((p) => p.status === "MILITARY" || p.militaryStatus === "SERVING"), "상무 복무자가 방출 시장에 유출되면 안 됨");
});

// Regression: ISSUE-002 — 만원 2군/육성군에서 방출 선수 영입 시 육성 정원 초과
// Found by /qa on 2026-12-13
// Report: .gstack/qa-reports/qa-report-functional-2026-12-13.md
check("T5 만원 로스터의 방출 선수 영입도 2군 30명·육성 8명을 지킨다", () => {
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  const userTeam = ctx.getUserTeam();
  while (userTeam.roster2G.length < 30) {
    userTeam.roster2G.push(GM.generatePlayer({
      pos: "RF", status: "2GUN", teamId: userTeam.id, tierMean: 60, tierSpread: 2,
      ageRange: [25, 27], nationality: "KOR", rng: makeDetRng(700 + userTeam.roster2G.length)
    }));
  }
  assert.strictEqual(userTeam.rosterDev.length, 8, "테스트 전제: 육성군 만원");
  const target = GM.NonFA.getReleasedMarket(ctx).find((e) => e.formerTeamId !== userTeam.id);
  assert(target, "영입 대상 필요");
  userTeam.budget = 5000000;
  const res = GM.NonFA.signReleasedPlayer(ctx, userTeam.id, target.player.id, { bonus: 0, salary: target.demandTotal });
  assert.strictEqual(res.ok, true, `방출 선수 영입 실패: ${res.reason}`);
  assert(userTeam.roster2G.length <= 30, `영입 후 2군 정원 초과: ${userTeam.roster2G.length}명`);
  assert(userTeam.rosterDev.length <= 8, `영입 후 육성 정원 초과: ${userTeam.rosterDev.length}명`);
  assert.strictEqual(userTeam.getAllPlayers().filter((p) => p.id === target.player.id).length, 1, "영입 선수는 한 번만 존재");
  assert(!(ctx.releasedPool || []).some((p) => p.id === target.player.id), "영입 선수는 시장에서 제거");
});

console.log(fails === 0 ? "ALL PASS" : `${fails} FAIL`);
process.exit(fails === 0 ? 0 : 1);
