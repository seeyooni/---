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

check("T2 비시즌 신청·취소 환불·4명 한도·원클릭 채택 & 스프링캠프 자동 정산 + 호주 ABL 적응 크레딧 연동", () => {
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  ctx.currentDate = "2025-11-20";
  const team = ctx.getTeam("KIA");
  const korList = team.getAllPlayers().filter((p) => p.nationality === "KOR" && !p.militaryService && !(p.injury && p.injury.active));
  assert(korList.length >= 6, "국내 선수 부족");

  const pJp = korList.find((p) => p.type === "pitcher") || korList[0];
  const pAbl = korList.find((p) => p.type === "batter" && p.id !== pJp.id) || korList[1];
  const pDl = korList.find((p) => p.id !== pJp.id && p.id !== pAbl.id);
  const p4 = korList.find((p) => ![pJp.id, pAbl.id, pDl.id].includes(p.id));
  const p5 = korList.find((p) => ![pJp.id, pAbl.id, pDl.id, p4.id].includes(p.id));

  // 예산 차감 · 중복 차단 · 취소 시 100% 환불
  const budget0 = team.budget;
  const r1 = GM.SpringCamp.applyOverseasTraining(ctx, "KIA", pJp.id, "JAPAN_NPB", { mode: "OFFSEASON" });
  assert.strictEqual(r1.ok, true, `일본 연수 신청 실패: ${r1.reason}`);
  assert.strictEqual(team.budget, budget0 - 3000, "일본 연수 비용 3000만원 차감 불일치");

  const dup = GM.SpringCamp.applyOverseasTraining(ctx, "KIA", pJp.id, "AUSTRALIA_ABL", { mode: "OFFSEASON" });
  assert.strictEqual(dup.ok, false, "동일 선수 중복 신청은 차단되어야 함");

  const cancelRes = GM.SpringCamp.cancelOverseasTraining(ctx, "KIA", pJp.id);
  assert.strictEqual(cancelRes.ok, true);
  assert.strictEqual(cancelRes.refunded, 3000);
  assert.strictEqual(team.budget, budget0, "취소 시 예산 100% 환불되어야 함");

  // 원클릭 추천안 채택 후 모두 취소해 수동 4명 한도 + 정산 검증
  const recApply = GM.SpringCamp.applyRecommendedOverseasPlan(ctx, "KIA", "OFFSEASON");
  assert.strictEqual(recApply.ok, true, `원클릭 추천 채택 실패: ${recApply.reason}`);
  assert.strictEqual(recApply.applied.length, 4, `원클릭 추천 채택은 4명이어야 함 (${recApply.applied.length})`);
  recApply.applied.forEach((a) => GM.SpringCamp.cancelOverseasTraining(ctx, "KIA", a.playerId));
  assert.strictEqual(team.budget, budget0, "전원 취소 후 원 예산 복구");

  // 3개 프로그램 신청 + 4번째 성공 + 5번째 한도 초과 차단
  pAbl.kboAdapted = false;
  pAbl.career = [];
  pAbl.rec = { pa: 30, ip: 0 };
  pAbl.overseasAdaptCredit = null;
  assert.strictEqual(GM.lgAdaptMul(pAbl, "batter"), 0.82, "ABL 수료 전 30타석 타자는 적응 페널티(0.82)");

  pDl.age = 22;
  pDl.potential = 80;
  const beforePot = pDl.potential;

  assert.strictEqual(GM.SpringCamp.applyOverseasTraining(ctx, "KIA", pJp.id, "JAPAN_NPB", { mode: "OFFSEASON" }).ok, true);
  assert.strictEqual(GM.SpringCamp.applyOverseasTraining(ctx, "KIA", pAbl.id, "AUSTRALIA_ABL", { mode: "OFFSEASON" }).ok, true);
  assert.strictEqual(GM.SpringCamp.applyOverseasTraining(ctx, "KIA", pDl.id, "USA_DRIVELINE", { mode: "OFFSEASON" }).ok, true);
  assert.strictEqual(GM.SpringCamp.applyOverseasTraining(ctx, "KIA", p4.id, "JAPAN_NPB", { mode: "OFFSEASON" }).ok, true);
  const r5 = GM.SpringCamp.applyOverseasTraining(ctx, "KIA", p5.id, "JAPAN_NPB", { mode: "OFFSEASON" });
  assert.strictEqual(r5.ok, false, "비시즌 4명 초과(5번째) 신청은 차단되어야 함");

  // 스프링캠프 실행 시 비시즌 유학연수 자동 정산 (rng=0.5: 부상/정체 회피, 성장 확정)
  const campRep = GM.SpringCamp.runSpringCamp(ctx, { userCampLocation: "OKINAWA", rng: () => 0.5 });
  assert(campRep.overseasReport, "runSpringCamp 반환에 overseasReport가 포함되어야 함");
  assert.strictEqual(campRep.overseasReport.settledCount, 4, `4명 정산 기대, 실제 ${campRep.overseasReport.settledCount}`);
  assert.strictEqual(GM.SpringCamp.ensureOverseasState(ctx).offseasonQueue.length, 0, "정산 후 offseasonQueue는 비워져야 함");

  // 호주 ABL 수료 선수의 1군 적응 크레딧(+25 PA) 반영 → 30 + 25 = 55 >= 50 → lgAdaptMul === 1
  assert(pAbl.overseasAdaptCredit && pAbl.overseasAdaptCredit.pa >= 25, "호주 ABL 타자 적응 크레딧(+25PA) 누락");
  assert.strictEqual(GM.lgAdaptMul(pAbl, "batter"), 1, "호주 ABL 적응 크레딧 합산 후 1군 적응 완료(1.0)되어야 함");

  // 일반 국내 신인(크레딧 없음)의 기존 공식 100% 불변 확인
  const normalKor = { nationality: "KOR", type: "batter", career: [], rec: { pa: 30 } };
  assert.strictEqual(GM.lgAdaptMul(normalKor, "batter"), 0.82, "일반 국내 선수 lgAdaptMul은 기존 0.82 불변이어야 함");
  assert(pDl.potential >= beforePot, "드라이브라인 정산 후 잠재력 이상 없음");
});

console.log(fails === 0 ? "ALL PASS" : `${fails} FAIL`);
process.exit(fails === 0 ? 0 : 1);
