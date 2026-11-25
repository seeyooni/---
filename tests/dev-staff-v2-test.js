// 육성 계획·코칭 스태프 v2 — 현장 자율 vs 단장 개입 & 신뢰도 엔진 단위 테스트 (TDD)
import assert from "node:assert";
import { loadGM } from "./_lib.js";
const GM = loadGM();

let fails = 0;
const check = (name, fn) => {
  try { fn(); console.log(`PASS ${name}`); }
  catch (e) { fails += 1; console.log(`FAIL ${name}: ${String((e && e.message) || e).slice(0, 240)}`); }
};

check("T1 운영 기조 상수·구세이브 순수 읽기·신뢰도 구간·동일 날짜 반복 전환 무변동", () => {
  const Ext = GM.Extensions;
  assert(Ext.STAFF_AUTONOMY_MODES, "STAFF_AUTONOMY_MODES 미노출");
  assert.strictEqual(Ext.STAFF_AUTONOMY_MODES.AUTONOMOUS.coachEffMul, 1.08);
  assert.strictEqual(Ext.STAFF_AUTONOMY_MODES.AUTONOMOUS.directOrderPenalty, -6);
  assert.strictEqual(Ext.STAFF_AUTONOMY_MODES.COLLABORATIVE.coachEffMul, 1.0);
  assert.strictEqual(Ext.STAFF_AUTONOMY_MODES.INTERVENTION.coachEffMul, 0.95);
  assert.strictEqual(Ext.STAFF_AUTONOMY_MODES.INTERVENTION.convSpeedMul, 1.25);
  assert.strictEqual(Ext.STAFF_AUTONOMY_MODES.INTERVENTION.maxConversions, 3);
  assert.strictEqual(Ext.STAFF_AUTONOMY_MODES.INTERVENTION.mentorBonusProb, 0.20);

  // 1) 구세이브 하위호환: staffAutonomy undefined -> mutate 없이 중립 반환
  const legacyCtx = { currentDate: "2025-04-01", userTeamId: "KIA" };
  const neutral = Ext.getStaffAutonomy(legacyCtx);
  assert.strictEqual(legacyCtx.staffAutonomy, undefined, "getStaffAutonomy가 context를 변경함");
  assert.strictEqual(neutral.mode, "COLLABORATIVE");
  assert.strictEqual(neutral.trust, 65);
  assert.strictEqual(neutral.tier, "STABLE");
  assert.strictEqual(neutral.tierLabel, "안정");
  assert.strictEqual(neutral.trustEffMul, 1.0);
  assert.strictEqual(neutral.effectiveDevMul, 1.0);
  assert.strictEqual(neutral.coachHireCostMul, 1.0);
  assert.strictEqual(neutral.recentLog.length, 0);

  // null 컨텍스트 안전성
  const nullSt = Ext.getStaffAutonomy(null);
  assert.strictEqual(nullSt.mode, "COLLABORATIVE");
  assert.strictEqual(nullSt.trust, 65);

  // 2) 신뢰도 구간 경계 & effectiveDevMul
  const c = { currentDate: "2025-04-01", userTeamId: "KIA" };
  Ext.adjustStaffTrust(c, 10, "연승 보상"); // 75 -> HIGH
  let st = Ext.getStaffAutonomy(c);
  assert.strictEqual(st.trust, 75);
  assert.strictEqual(st.tier, "HIGH");
  assert.strictEqual(st.tierLabel, "강한 신뢰");
  assert.strictEqual(st.trustEffMul, 1.08);
  assert.strictEqual(st.coachHireCostMul, 1.0);
  assert.strictEqual(st.recentLog.length, 1);
  assert.strictEqual(st.recentLog[0].delta, 10);

  Ext.adjustStaffTrust(c, -1, ""); // 74 -> STABLE, 빈 reason은 로그 미추가
  st = Ext.getStaffAutonomy(c);
  assert.strictEqual(st.trust, 74);
  assert.strictEqual(st.tier, "STABLE");
  assert.strictEqual(st.recentLog.length, 1);

  Ext.adjustStaffTrust(c, -39, "갈등"); // 35 -> STABLE 경계
  assert.strictEqual(Ext.getStaffAutonomy(c).tier, "STABLE");
  Ext.adjustStaffTrust(c, -1, "마찰 진입"); // 34 -> FRICTION
  st = Ext.getStaffAutonomy(c);
  assert.strictEqual(st.trust, 34);
  assert.strictEqual(st.tier, "FRICTION");
  assert.strictEqual(st.tierLabel, "현장 마찰");
  assert.strictEqual(st.trustEffMul, 0.90);
  assert.strictEqual(st.coachHireCostMul, 1.15);

  // 클램핑 [0, 100] & recentLog 최대 6건 유지
  Ext.adjustStaffTrust(c, -999, "하한");
  assert.strictEqual(Ext.getStaffAutonomy(c).trust, 0);
  Ext.adjustStaffTrust(c, 999, "상한");
  assert.strictEqual(Ext.getStaffAutonomy(c).trust, 100);
  for (let i = 0; i < 8; i++) Ext.adjustStaffTrust(c, -1, `로그${i}`);
  st = Ext.getStaffAutonomy(c);
  assert.strictEqual(st.recentLog.length, 6);
  assert.strictEqual(st.recentLog[0].reason, "로그7");

  // 3) setStaffAutonomyMode + 동일 날짜 반복 전환 무변동 (파밍 방지)
  assert.strictEqual(Ext.setStaffAutonomyMode(null, "AUTONOMOUS").ok, false);
  assert.strictEqual(Ext.setStaffAutonomyMode(c, "INVALID").ok, false);

  const mCtx = { currentDate: "2025-04-10", userTeamId: "KIA" };
  const rSame = Ext.setStaffAutonomyMode(mCtx, "COLLABORATIVE");
  assert.strictEqual(rSame.ok, true);
  assert.strictEqual(rSame.already, true);
  assert.strictEqual(rSame.state.trust, 65);

  const rAuto = Ext.setStaffAutonomyMode(mCtx, "AUTONOMOUS");
  assert.strictEqual(rAuto.ok, true);
  assert.strictEqual(rAuto.already, false);
  assert.strictEqual(rAuto.state.mode, "AUTONOMOUS");
  assert.strictEqual(rAuto.state.trust, 68); // +3

  // 같은 날 반복 전환 -> 신뢰도 변동 없음
  const rInterSameDay = Ext.setStaffAutonomyMode(mCtx, "INTERVENTION");
  assert.strictEqual(rInterSameDay.ok, true);
  assert.strictEqual(rInterSameDay.already, false);
  assert.strictEqual(rInterSameDay.state.mode, "INTERVENTION");
  assert.strictEqual(rInterSameDay.state.trust, 68);

  const rAutoSameDay = Ext.setStaffAutonomyMode(mCtx, "AUTONOMOUS");
  assert.strictEqual(rAutoSameDay.ok, true);
  assert.strictEqual(rAutoSameDay.state.trust, 68);

  // 다음 날 전환 -> 정상 변동 (-3)
  mCtx.currentDate = "2025-04-11";
  const rInterNextDay = Ext.setStaffAutonomyMode(mCtx, "INTERVENTION");
  assert.strictEqual(rInterNextDay.ok, true);
  assert.strictEqual(rInterNextDay.state.trust, 65);

  // effectiveDevMul 복합 배율 검증
  mCtx.staffAutonomy.mode = "AUTONOMOUS";
  mCtx.staffAutonomy.trust = 80; // 1.08 * 1.08 = 1.1664 -> 1.166
  assert.strictEqual(Ext.getStaffAutonomy(mCtx).effectiveDevMul, 1.166);
  mCtx.staffAutonomy.mode = "INTERVENTION";
  mCtx.staffAutonomy.trust = 20; // 0.95 * 0.90 = 0.855
  assert.strictEqual(Ext.getStaffAutonomy(mCtx).effectiveDevMul, 0.855);
});

check("T2 주간 자율 진행(stepWeeklyStaffAutonomy) 및 2군 과제 신뢰도 연동", () => {
  const Ext = GM.Extensions;
  const c = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  c.currentDate = "2025-04-15";

  // 1) COLLABORATIVE 중립(65) + 미초기화 -> 주간 진행 후에도 staffAutonomy 미생성 & 변동 없음
  delete c.staffAutonomy;
  const wNeutral = Ext.stepWeeklyStaffAutonomy(c);
  assert.strictEqual(c.staffAutonomy, undefined, "중립 주간 진행이 staffAutonomy를 생성함");
  assert.strictEqual(wNeutral.mode, "COLLABORATIVE");
  assert.strictEqual(wNeutral.trust, 65);
  assert.strictEqual(wNeutral.autoAssignedCount, 0);

  // COLLABORATIVE에서 65로 조용한 수렴 (로그 미추가)
  Ext.adjustStaffTrust(c, 5, "초기"); // 70
  const logLenBefore = Ext.getStaffAutonomy(c).recentLog.length;
  const wDown = Ext.stepWeeklyStaffAutonomy(c);
  assert.strictEqual(wDown.trust, 69);
  assert.strictEqual(Ext.getStaffAutonomy(c).recentLog.length, logLenBefore);

  c.staffAutonomy.trust = 60;
  const wUp = Ext.stepWeeklyStaffAutonomy(c);
  assert.strictEqual(wUp.trust, 61);
  assert.strictEqual(Ext.getStaffAutonomy(c).recentLog.length, logLenBefore);

  // 2) AUTONOMOUS 주간 진행: 신뢰도 +2 & 2군 미지정 선수 자동 배정 (차감 없음)
  const myTeam = c.getTeam("KIA");
  const futures = [...(myTeam.roster2G || []), ...(myTeam.rosterDev || [])];
  assert(futures.length > 0, "2군/육성군 선수가 있어야 함");
  futures.forEach((p) => { delete p.trainingFocus; });

  c.currentDate = "2025-04-16";
  Ext.setStaffAutonomyMode(c, "AUTONOMOUS"); // 61 + 3 = 64
  const beforeAutoTrust = Ext.getStaffAutonomy(c).trust;
  const wAuto = Ext.stepWeeklyStaffAutonomy(c);
  assert.strictEqual(wAuto.mode, "AUTONOMOUS");
  assert.strictEqual(wAuto.trust, beforeAutoTrust + 2);
  assert(wAuto.autoAssignedCount > 0, `자동 배정 0명: ${wAuto.autoAssignedCount}`);

  // 3) INTERVENTION 주간 진행: 신뢰도 -2
  c.currentDate = "2025-04-17";
  Ext.setStaffAutonomyMode(c, "INTERVENTION"); // -3
  const beforeInterTrust = Ext.getStaffAutonomy(c).trust;
  const wInter = Ext.stepWeeklyStaffAutonomy(c);
  assert.strictEqual(wInter.trust, beforeInterTrust - 2);
  assert.strictEqual(wInter.autoAssignedCount, 0);

  // 4) setPlayerFuturesTraining 신뢰도 연동
  const targetP = futures.find((p) => p.type === "pitcher") || futures[0];
  const progA = targetP.type === "pitcher" ? "VELO" : "POWER";
  const progB = targetP.type === "pitcher" ? "CONTROL" : "CONTACT";
  delete targetP.trainingFocus;

  // AUTONOMOUS 직접 지시 -> -6
  c.staffAutonomy.mode = "AUTONOMOUS";
  c.staffAutonomy.trust = 60;
  const rDirectAuto = Ext.setPlayerFuturesTraining(c, "KIA", targetP.id, progA);
  assert.strictEqual(rDirectAuto.ok, true);
  assert.strictEqual(Ext.getStaffAutonomy(c).trust, 54);

  // 동일 과제 재지정(already) -> 변동 없음
  const rDup = Ext.setPlayerFuturesTraining(c, "KIA", targetP.id, progA);
  assert.strictEqual(rDup.already, true);
  assert.strictEqual(Ext.getStaffAutonomy(c).trust, 54);

  // 과제 해제("") -> 변동 없음
  const rClear = Ext.setPlayerFuturesTraining(c, "KIA", targetP.id, "");
  assert.strictEqual(rClear.ok, true);
  assert.strictEqual(Ext.getStaffAutonomy(c).trust, 54);

  // 현장 추천 수락 -> +2
  const rRec = Ext.setPlayerFuturesTraining(c, "KIA", targetP.id, progA, { fromStaffRecommendation: true });
  assert.strictEqual(rRec.ok, true);
  assert.strictEqual(Ext.getStaffAutonomy(c).trust, 56);

  // COLLABORATIVE 직접 지시 -> -2
  c.staffAutonomy.mode = "COLLABORATIVE";
  const rDirectCollab = Ext.setPlayerFuturesTraining(c, "KIA", targetP.id, progB);
  assert.strictEqual(rDirectCollab.ok, true);
  assert.strictEqual(Ext.getStaffAutonomy(c).trust, 54);

  // silent / autoAssign 옵션 -> 변동 없음
  Ext.setPlayerFuturesTraining(c, "KIA", targetP.id, progA, { silent: true });
  assert.strictEqual(Ext.getStaffAutonomy(c).trust, 54);
  Ext.setPlayerFuturesTraining(c, "KIA", targetP.id, progB, { autoAssign: true });
  assert.strictEqual(Ext.getStaffAutonomy(c).trust, 54);

  // AI 구단 -> 신뢰도 변동 없음
  const aiTeam = c.getTeam("LG");
  const aiP = aiTeam.getAllPlayers()[0];
  const aiProg = aiP.type === "pitcher" ? "VELO" : "POWER";
  delete aiP.trainingFocus;
  const rAi = Ext.setPlayerFuturesTraining(c, "LG", aiP.id, aiProg);
  assert.strictEqual(rAi.ok, true);
  assert.strictEqual(Ext.getStaffAutonomy(c).trust, 54);
});

console.log(fails === 0 ? "ALL PASS" : `${fails} FAIL`);
process.exit(fails === 0 ? 0 : 1);
