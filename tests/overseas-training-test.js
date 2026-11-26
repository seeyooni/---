// 일본·호주·미국 해외 유학연수 신청 단위 테스트 (TDD)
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

check("T1 해외 유학연수 3종 카탈로그 및 감독·코치 추천 엔진 (focusTrain 최우선 · 시즌 중 2군/육성 전용)", () => {
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  const team = ctx.getTeam("KIA");
  const progs = GM.SpringCamp.OVERSEAS_PROGRAMS;
  assert(progs && progs.JAPAN_NPB && progs.AUSTRALIA_ABL && progs.USA_DRIVELINE, "3종 프로그램 카탈로그 누락");
  assert.strictEqual(progs.JAPAN_NPB.offseasonCost, 3000);
  assert.strictEqual(progs.AUSTRALIA_ABL.offseasonCost, 5000);
  assert.strictEqual(progs.USA_DRIVELINE.offseasonCost, 8000);
  assert.strictEqual(progs.JAPAN_NPB.midseasonCost, 2100);
  assert.strictEqual(progs.AUSTRALIA_ABL.midseasonCost, 3500);
  assert.strictEqual(progs.USA_DRIVELINE.midseasonCost, 5600);

  // 집중 육성 선수 1명 지정 + 부상 선수 1명 표시
  const korPlayers = team.getAllPlayers().filter((p) => p.nationality === "KOR" && !p.militaryService);
  const focusTarget = korPlayers.find((p) => p.status === "2GUN" || p.status === "YUKSEONG") || korPlayers[0];
  const injuredTarget = korPlayers.find((p) => p.id !== focusTarget.id);
  focusTarget.focusTrain = true;
  focusTarget.age = 22;
  focusTarget.potential = 84;
  injuredTarget.injury = { active: true, label: "햄스트링", weeksLeft: 3 };

  const offRecs = GM.SpringCamp.getOverseasRecommendations(ctx, "KIA", "OFFSEASON", 4);
  assert.strictEqual(offRecs.length, 4, `비시즌 추천은 4명이어야 함 (실제 ${offRecs.length})`);
  assert(offRecs.some((r) => r.playerId === focusTarget.id), "focusTrain 지정 선수가 추천 명단에 포함되어야 함");
  assert.strictEqual(offRecs[0].playerId, focusTarget.id, "focusTrain 젊은 유망주가 추천 1순위여야 함");
  offRecs.forEach((r) => {
    const p = team.getAllPlayers().find((x) => x.id === r.playerId);
    assert(p && p.nationality === "KOR", "외국인은 추천에서 제외되어야 함");
    assert.notStrictEqual(r.playerId, injuredTarget.id, "부상 선수는 추천에서 제외되어야 함");
    assert(progs[r.programId], `유효하지 않은 추천 프로그램: ${r.programId}`);
    assert(typeof r.rationale === "string" && r.rationale.length > 4, "추천 사유 문자열 누락");
    assert(r.cost > 0, "추천 비용 누락");
  });

  // 시즌 중 추천은 2군/육성군만 대상 (1군 제외)
  const midRecs = GM.SpringCamp.getOverseasRecommendations(ctx, "KIA", "MIDSEASON", 3);
  assert(midRecs.length >= 1 && midRecs.length <= 3, `시즌 중 추천 인원 범위 이탈: ${midRecs.length}`);
  midRecs.forEach((r) => {
    assert(r.status === "2GUN" || r.status === "YUKSEONG", `시즌 중 추천에 1군 선수 혼입: ${r.status}`);
    assert.strictEqual(r.cost, progs[r.programId].midseasonCost, "시즌 중 추천 비용은 midseasonCost여야 함");
  });
});

console.log(fails === 0 ? "ALL PASS" : `${fails} FAIL`);
process.exit(fails === 0 ? 0 : 1);
