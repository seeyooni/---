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

check("T3 시즌 중 단기 파견(2군/육성 전용·최대 3명·9월 차단) → 출전/콜업 차단 → 42일 경과 자동 귀국", () => {
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  ctx.currentDate = "2025-05-10";
  const team = ctx.getTeam("KIA");

  // 1군 선수는 시즌 중 파견 차단
  const p1G = team.roster1G.find((p) => p.nationality === "KOR" && !(p.injury && p.injury.active));
  assert(p1G, "1군 국내 선수 누락");
  const block1G = GM.SpringCamp.applyOverseasTraining(ctx, "KIA", p1G.id, "JAPAN_NPB", { mode: "MIDSEASON" });
  assert.strictEqual(block1G.ok, false, "1군 선수는 시즌 중 단기 파견이 차단되어야 함");

  // 9월 이후에는 시즌 중 파견 차단
  const devList = [...team.roster2G, ...team.rosterDev].filter((p) => p.nationality === "KOR" && !p.militaryService && !(p.injury && p.injury.active));
  assert(devList.length >= 4, "2군/육성군 국내 선수 4명 이상 필요");
  ctx.currentDate = "2025-09-05";
  const blockSep = GM.SpringCamp.applyOverseasTraining(ctx, "KIA", devList[0].id, "JAPAN_NPB", { mode: "MIDSEASON" });
  assert.strictEqual(blockSep.ok, false, "9월 이후 시즌 중 파견은 차단되어야 함");

  // 5월 중 2군/육성군 3명 파견 성공 + 4번째 차단
  ctx.currentDate = "2025-05-10";
  const budget0 = team.budget;
  const m1 = GM.SpringCamp.applyOverseasTraining(ctx, "KIA", devList[0].id, "JAPAN_NPB", { mode: "MIDSEASON" });
  const m2 = GM.SpringCamp.applyOverseasTraining(ctx, "KIA", devList[1].id, "AUSTRALIA_ABL", { mode: "MIDSEASON" });
  const m3 = GM.SpringCamp.applyOverseasTraining(ctx, "KIA", devList[2].id, "USA_DRIVELINE", { mode: "MIDSEASON" });
  const m4 = GM.SpringCamp.applyOverseasTraining(ctx, "KIA", devList[3].id, "JAPAN_NPB", { mode: "MIDSEASON" });
  assert.strictEqual(m1.ok, true, `시즌 중 1호 파견 실패: ${m1.reason}`);
  assert.strictEqual(m2.ok, true, `시즌 중 2호 파견 실패: ${m2.reason}`);
  assert.strictEqual(m3.ok, true, `시즌 중 3호 파견 실패: ${m3.reason}`);
  assert.strictEqual(m4.ok, false, "시즌 중 3명 초과(4번째) 파견은 차단되어야 함");
  assert.strictEqual(team.budget, budget0 - (2100 + 3500 + 5600), "시즌 중 파견 70% 비용 차감 불일치");

  // 파견 중 상태 확인: overseasDispatch.active === true, 1군 콜업 차단, buildMatchLineup 제외
  assert.strictEqual(devList[0].overseasDispatch.active, true);
  assert.strictEqual(devList[0].overseasDispatch.returnDate, "2025-06-21", "42일 후 귀국 예정일 불일치");

  const callupRes = GM.Setup.movePlayerEntryWithForeignRule(ctx, "KIA", devList[0].id, "1GUN");
  assert.strictEqual(callupRes.ok, false, "해외 파견 중인 선수의 1군 콜업은 차단되어야 함");

  // 강제로 1군 배열에 잠깐 넣어 buildMatchLineup 게이트 직접 검증
  const origR1 = team.roster1G.slice();
  team.roster1G = [devList[0], ...team.roster1G];
  const lineup = GM.buildMatchLineup(team, ctx.currentDate);
  const lineupIds = new Set([
    ...(lineup.batters || []).map((x) => x.id),
    lineup.starter && lineup.starter.id,
    ...(lineup.bullpen || []).map((x) => x.id)
  ]);
  assert.strictEqual(lineupIds.has(devList[0].id), false, "해외 파견 중인 선수는 경기 라인업에서 제외되어야 함");
  team.roster1G = origR1;

  // 30일 경과 시점에는 아직 파견 유지, 추가 12일(총 42일) 경과 시 자동 귀국 정산 및 플래그 해제 + 로스터 소속 유지
  // 실제 상무 차출로 1군이 비면 자동 콜업이 생길 수 있으므로, 파견/귀국은 전체 로스터 합계로 검증한다
  const rosterAllBefore = team.roster1G.length + team.roster2G.length + team.rosterDev.length;
  GM.Setup.advanceDays(ctx, 30);
  assert.strictEqual(devList[0].overseasDispatch && devList[0].overseasDispatch.active, true, "30일차에는 아직 파견 중이어야 함");
  GM.Setup.advanceDays(ctx, 12);
  assert.strictEqual(devList[0].overseasDispatch, null, "42일 경과 후 overseasDispatch가 해제되어야 함");
  assert.strictEqual(devList[1].overseasDispatch, null);
  assert.strictEqual(devList[2].overseasDispatch, null);
  assert.strictEqual(GM.SpringCamp.ensureOverseasState(ctx).activeDispatches.length, 0, "귀국 후 activeDispatches가 비어야 함");
  assert.strictEqual(team.roster1G.length + team.roster2G.length + team.rosterDev.length, rosterAllBefore, "파견/귀국 전후 전체 로스터 인원 불변");
});

check("T4 시즌 전환 안전망(미귀국 강제 정산) 및 구세이브 하위호환", () => {
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  const team = ctx.getTeam("KIA");
  ctx.currentDate = "2025-08-25";
  const devP = [...team.roster2G, ...team.rosterDev].find((p) => p.nationality === "KOR" && !p.militaryService && !(p.injury && p.injury.active));
  assert(devP, "2군/육성 선수 누락");
  const m = GM.SpringCamp.applyOverseasTraining(ctx, "KIA", devP.id, "AUSTRALIA_ABL", { mode: "MIDSEASON" });
  assert.strictEqual(m.ok, true);
  assert.strictEqual(devP.overseasDispatch.active, true);

  // 미귀국 상태에서 시즌 전환 실행 → 강제 귀국 정산
  GM.SpringCamp.finalizeOffseasonAndStartSeason(ctx);
  assert.strictEqual(devP.overseasDispatch, null, "시즌 전환 시 미귀국 파견 선수는 강제 귀국 정산되어야 함");
  assert.strictEqual(GM.SpringCamp.ensureOverseasState(ctx).activeDispatches.length, 0);

  // 구세이브 하위호환: overseasTraining 삭제 상태에서도 모든 API 무예외 동작
  delete ctx.overseasTraining;
  const recs = GM.SpringCamp.getOverseasRecommendations(ctx, "KIA", "OFFSEASON", 4);
  assert(Array.isArray(recs) && recs.length > 0);
  const daily = GM.SpringCamp.processDailyOverseasReturns(ctx);
  assert.strictEqual(daily.returnedCount, 0);
});

check("T5 비시즌 유학연수는 스프링캠프 완료 후 또는 정규시즌(3~10월)에 신청이 차단된다", () => {
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  const team = ctx.getTeam("KIA");
  const p = team.getAllPlayers().find((x) => x.nationality === "KOR" && !x.militaryService && !(x.injury && x.injury.active));
  assert(p);

  // 정규시즌(5월)에 비시즌 모드 신청 차단
  ctx.currentDate = "2025-05-15";
  const inSeasonRes = GM.SpringCamp.applyOverseasTraining(ctx, "KIA", p.id, "JAPAN_NPB", { mode: "OFFSEASON" });
  assert.strictEqual(inSeasonRes.ok, false, "정규시즌 중 비시즌 유학연수 신청은 차단되어야 함");

  // 2월이라도 스프링캠프 완료 후에는 비시즌 유학연수 신청 차단
  ctx.currentDate = "2025-02-20";
  ctx.activeSpringCamp = { year: ctx.currentYear, status: "COMPLETED" };
  const afterCampRes = GM.SpringCamp.applyOverseasTraining(ctx, "KIA", p.id, "JAPAN_NPB", { mode: "OFFSEASON" });
  assert.strictEqual(afterCampRes.ok, false, "스프링캠프 완료 후 비시즌 유학연수 신청은 차단되어야 함");
});

check("T6 시즌 중 파견 선수가 타 구단 이적 후 귀국일이 도래해도 overseasDispatch가 영구 잔존하지 않는다", () => {
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  ctx.currentDate = "2025-05-10";
  const kia = ctx.getTeam("KIA");
  const lg = ctx.getTeam("LG");
  const devP = [...kia.roster2G, ...kia.rosterDev].find((p) => p.nationality === "KOR" && !p.militaryService && !(p.injury && p.injury.active));
  assert(devP);

  const m = GM.SpringCamp.applyOverseasTraining(ctx, "KIA", devP.id, "JAPAN_NPB", { mode: "MIDSEASON" });
  assert.strictEqual(m.ok, true);
  assert.strictEqual(devP.overseasDispatch.active, true);

  // 파견 중 LG로 트레이드 이적 시뮬레이션
  kia.roster2G = kia.roster2G.filter((p) => p.id !== devP.id);
  kia.rosterDev = kia.rosterDev.filter((p) => p.id !== devP.id);
  devP.teamId = lg.id;
  lg.roster2G.push(devP);

  // 귀국일 경과 후 강제 정산 → 이적 구단에서도 overseasDispatch === null 해제 확인
  ctx.currentDate = "2025-06-22";
  GM.SpringCamp.processDailyOverseasReturns(ctx);
  assert.strictEqual(devP.overseasDispatch, null, "타 구단 이적 후에도 귀국일 경과 시 overseasDispatch가 해제되어야 함");
});

console.log(fails === 0 ? "ALL PASS" : `${fails} FAIL`);
process.exit(fails === 0 ? 0 : 1);
