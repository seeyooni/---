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

check("T3 포지션·보직 전환 규칙·동시 한도·주간 진행·완료 처리", () => {
  const Ext = GM.Extensions;
  assert.strictEqual(typeof Ext.getAllowedConversionTargets, "function", "getAllowedConversionTargets 미노출");

  // 1) 허용 타겟 매트릭스 (VM realm 배열이므로 길이/요소별 비교)
  assert.strictEqual(Ext.getAllowedConversionTargets(null).length, 0);
  const spTargets = Ext.getAllowedConversionTargets({ type: "pitcher", pos: "SP" });
  assert.strictEqual(spTargets.length, 1);
  assert.strictEqual(spTargets[0], "RP");
  const rpTargets = Ext.getAllowedConversionTargets({ type: "pitcher", pos: "RP" });
  assert.strictEqual(rpTargets.length, 1);
  assert.strictEqual(rpTargets[0], "SP");
  const cTargets = Ext.getAllowedConversionTargets({ type: "batter", pos: "C" });
  assert.strictEqual(cTargets.length, 2);
  assert.strictEqual(cTargets[0], "1B");
  assert.strictEqual(cTargets[1], "DH");
  const b2Targets = Ext.getAllowedConversionTargets({ type: "batter", pos: "2B" });
  assert.strictEqual(b2Targets.includes("C"), false, "야수→포수 전환이 허용됨");
  assert.strictEqual(b2Targets.includes("SS"), true);

  // 2) 전환 시작 제약 & 동시 한도
  const c = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  c.currentDate = "2025-04-20";
  const team = c.getTeam("KIA");
  const all = team.getAllPlayers();
  all.forEach((p) => { delete p.posConversion; });

  const batters = all.filter((p) => p.type === "batter" && p.pos !== "C" && p.pos !== "DH");
  const p1 = batters[0];
  const p2 = batters[1];
  const p3 = batters[2];
  const sp = all.find((p) => p.type === "pitcher" && p.pos === "SP");
  assert(p1 && p2 && p3 && sp, "테스트용 선수 부족");

  // 비허용 타겟(야수->C) 차단
  assert.strictEqual(Ext.startPositionConversion(c, "KIA", p1.id, "C", "SUB").ok, false);

  // 부상·군복무 차단
  p1.injuryWeeks = 2;
  assert.strictEqual(Ext.startPositionConversion(c, "KIA", p1.id, Ext.getAllowedConversionTargets(p1)[0], "SUB").ok, false);
  delete p1.injuryWeeks;
  p1.militaryStatus = "SERVING";
  assert.strictEqual(Ext.startPositionConversion(c, "KIA", p1.id, Ext.getAllowedConversionTargets(p1)[0], "SUB").ok, false);
  p1.militaryStatus = "COMPLETED";

  // 이미 보유한 SUB 포지션 차단
  const p1Target = Ext.getAllowedConversionTargets(p1)[0];
  p1.subPos = [p1Target];
  assert.strictEqual(Ext.startPositionConversion(c, "KIA", p1.id, p1Target, "SUB").ok, false);
  p1.subPos = [];

  // 정상 시작 + 신뢰도 차감 (COLLABORATIVE: -2)
  const trust0 = Ext.getStaffAutonomy(c).trust;
  const r1 = Ext.startPositionConversion(c, "KIA", p1.id, p1Target, "SUB");
  assert.strictEqual(r1.ok, true);
  assert.strictEqual(p1.posConversion.targetPos, p1Target);
  assert.strictEqual(p1.posConversion.kind, "SUB");
  assert.strictEqual(Ext.getStaffAutonomy(c).trust, trust0 - 2);

  // 2명째(silent: 신뢰도 미차감)
  const p2Target = Ext.getAllowedConversionTargets(p2)[0];
  p2.subPos = [];
  const r2 = Ext.startPositionConversion(c, "KIA", p2.id, p2Target, "PRIMARY", { silent: true });
  assert.strictEqual(r2.ok, true);
  assert.strictEqual(Ext.getStaffAutonomy(c).trust, trust0 - 2);

  // 3명째: COLLABORATIVE 한도(2) 초과 차단
  const p3Target = Ext.getAllowedConversionTargets(p3)[0];
  p3.subPos = [];
  assert.strictEqual(Ext.startPositionConversion(c, "KIA", p3.id, p3Target, "SUB").ok, false);

  // INTERVENTION 모드 전환 -> 한도 3 허용
  Ext.setStaffAutonomyMode(c, "INTERVENTION");
  const r3 = Ext.startPositionConversion(c, "KIA", p3.id, p3Target, "SUB", { silent: true });
  assert.strictEqual(r3.ok, true);

  // 취소
  assert.strictEqual(Ext.cancelPositionConversion(c, "KIA", p3.id).ok, true);
  assert.strictEqual(p3.posConversion, undefined);
  assert.strictEqual(Ext.cancelPositionConversion(c, "KIA", p3.id).ok, false);

  // 3) 주간 진행 & 완료 처리
  // p1 (SUB) 완료 직전으로 세팅
  p1.posConversion.progress = 90;
  // p2 (PRIMARY, batter) 완료 직전으로 세팅
  const p2OrigPos = p2.pos;
  p2.posConversion.progress = 95;
  // sp (PRIMARY, pitcher SP->RP) 완료 직전
  Ext.startPositionConversion(c, "KIA", sp.id, "RP", "PRIMARY", { silent: true });
  sp.posConversion.progress = 95;

  const completed = Ext.stepWeeklyPositionConversions(c, team);
  assert.strictEqual(completed.length, 3);
  assert.strictEqual(p1.posConversion, undefined);
  assert.strictEqual(p1.subPos.includes(p1Target), true, "SUB 완료 후 subPos 추가 누락");
  assert.strictEqual(p2.posConversion, undefined);
  assert.strictEqual(p2.pos, p2Target, "PRIMARY 완료 후 pos 변경 누락");
  assert.strictEqual(p2.subPos.includes(p2OrigPos), true, "PRIMARY 완료 후 기존 pos subPos 승계 누락");
  assert.strictEqual(sp.pos, "RP");
  assert.strictEqual(sp.role, "RP", "투수 보직 전환 완료 후 role 변경 누락");
});

check("T4 베테랑 멘토링 배정·제약·주간 효과·이탈 선수 자동 정리", () => {
  const Ext = GM.Extensions;
  assert.strictEqual(Ext.MENTORSHIP_MAX_PAIRS, 3);

  const c = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  c.currentDate = "2025-04-21";
  delete c.mentorshipPairs;

  // 구세이브 순수 읽기
  const emptyPairs = Ext.getMentorshipPairs(c);
  assert.strictEqual(emptyPairs.length, 0);
  assert.strictEqual(c.mentorshipPairs, undefined, "getMentorshipPairs가 context를 변경함");

  const team = c.getTeam("KIA");
  const all = team.getAllPlayers();
  // 테스트용 멘토/멘티 조건 세팅
  const pitchers = all.filter((p) => p.type === "pitcher");
  const batters = all.filter((p) => p.type === "batter");
  const m1 = pitchers[0]; m1.age = 32; m1.st.control = 88; m1.st.stuff = 72; m1.st.velo = 72; m1.st.stamina = 70; m1.st.movement = 70;
  const y1 = pitchers[1]; y1.age = 21; y1.morale = 75;
  const m2 = batters[0];  m2.age = 31; m2.st.power = 90; m2.st.contact = 75; m2.st.speed = 65; m2.st.defense = 65; m2.st.eye = 75;
  const y2 = batters[1];  y2.age = 22; y2.morale = 85;
  const m3 = batters[2];  m3.age = 30; m3.st.contact = 86; m3.st.power = 72; m3.st.speed = 70; m3.st.defense = 70; m3.st.eye = 72;
  const y3 = batters[3];  y3.age = 20; y3.morale = 70;
  const m4 = batters[4];  m4.age = 33; m4.st.contact = 85; m4.st.power = 75; m4.st.speed = 70; m4.st.defense = 70; m4.st.eye = 75;
  const y4 = batters[5];  y4.age = 19;

  // 제약 검증: 본인 / 투타 불일치 / 멘토 나이 미달 / 멘티 나이 초과
  assert.strictEqual(Ext.assignMentorship(c, m1.id, m1.id).ok, false);
  assert.strictEqual(Ext.assignMentorship(c, m1.id, y2.id).ok, false);
  const youngMentor = pitchers[2]; youngMentor.age = 25;
  assert.strictEqual(Ext.assignMentorship(c, youngMentor.id, y1.id).ok, false);
  const oldMentee = pitchers[3]; oldMentee.age = 27;
  assert.strictEqual(Ext.assignMentorship(c, m1.id, oldMentee.id).ok, false);

  // 정상 배정 + focusStat 자동 선정(control) + 신뢰도 차감(-2)
  const trust0 = Ext.getStaffAutonomy(c).trust;
  const a1 = Ext.assignMentorship(c, m1.id, y1.id);
  assert.strictEqual(a1.ok, true);
  assert.strictEqual(a1.pair.focusStat, "control");
  assert.strictEqual(Ext.getStaffAutonomy(c).trust, trust0 - 2);

  // 중복 참여 차단
  assert.strictEqual(Ext.assignMentorship(c, m1.id, y3.id).ok, false);

  // 추천 수락(+2)
  const a2 = Ext.assignMentorship(c, m2.id, y2.id, { fromStaffRecommendation: true });
  assert.strictEqual(a2.ok, true);
  assert.strictEqual(a2.pair.focusStat, "power");
  assert.strictEqual(Ext.getStaffAutonomy(c).trust, trust0);

  // 3번째 배정 성공, 4번째 차단
  assert.strictEqual(Ext.assignMentorship(c, m3.id, y3.id, { silent: true }).ok, true);
  assert.strictEqual(Ext.assignMentorship(c, m4.id, y4.id, { silent: true }).ok, false);

  // 주간 진행: 사기 +1 (상한 85), bonusMap 확인
  const step1 = Ext.stepWeeklyMentorship(c, team);
  assert.strictEqual(step1.cleanedCount, 0);
  assert.strictEqual(y1.morale, 76);
  assert.strictEqual(y2.morale, 85, "멘티 사기 상한 85 초과");
  assert.strictEqual(step1.bonusMap[y1.id].bonusProb, 0.15);
  assert.strictEqual(step1.bonusMap[y1.id].focusStat, "control");
  assert.strictEqual(step1.bonusMap[y1.id].mentorName, m1.name);

  // 이탈 선수 자동 정리 (Review Focus #1): m3를 로스터에서 제거
  team.roster1G = (team.roster1G || []).filter((p) => p.id !== m3.id);
  team.roster2G = (team.roster2G || []).filter((p) => p.id !== m3.id);
  team.rosterDev = (team.rosterDev || []).filter((p) => p.id !== m3.id);
  assert.strictEqual(Ext.getMentorshipPairs(c).length, 2, "이탈 멘토 페어가 순수 읽기에서 필터링되지 않음");
  const step2 = Ext.stepWeeklyMentorship(c, team);
  assert.strictEqual(step2.cleanedCount, 1);
  assert.strictEqual(c.mentorshipPairs.length, 2);

  // 수동 해제
  assert.strictEqual(Ext.removeMentorship(c, m1.id, y1.id).ok, true);
  assert.strictEqual(Ext.getMentorshipPairs(c).length, 1);
  assert.strictEqual(Ext.removeMentorship(c, m1.id, y1.id).ok, false);
});

check("T5 현장 추천안·2군 콜업 준비도·코치 시너지 진단 & 주간 시뮬 훅(유저 한정)", () => {
  const Ext = GM.Extensions;
  const c = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  c.currentDate = "2025-04-22";
  const myTeam = c.getTeam("KIA");
  const aiTeam = c.getTeam("LG");

  // 1) 현장 추천안 (순수 읽기 + 수락 시 신뢰도 +2)
  const futures = [...(myTeam.roster2G || []), ...(myTeam.rosterDev || [])];
  futures.forEach((p) => { delete p.trainingFocus; });
  delete c.mentorshipPairs;

  const recs = Ext.getStaffRecommendations(c);
  assert(recs.length >= 1 && recs.length <= 3, `추천안 개수 범위 오류: ${recs.length}`);
  const trainRec = recs.find((r) => r.type === "TRAINING");
  assert(trainRec && trainRec.playerId && trainRec.programKey, "TRAINING 추천안 누락");

  const trustBefore = Ext.getStaffAutonomy(c).trust;
  const applied = Ext.applyStaffRecommendation(c, trainRec);
  assert.strictEqual(applied.ok, true);
  assert.strictEqual(Ext.getStaffAutonomy(c).trust, trustBefore + 2);

  const mentorRec = recs.find((r) => r.type === "MENTORSHIP");
  if (mentorRec) {
    const appliedM = Ext.applyStaffRecommendation(c, mentorRec);
    assert.strictEqual(appliedM.ok, true);
    assert.strictEqual(Ext.getStaffAutonomy(c).trust, trustBefore + 4);
  }

  // 2) 2군 콜업 준비도
  const readiness = Ext.getCallupReadinessList(c, "KIA");
  assert.strictEqual(readiness.length, futures.length);
  readiness.forEach((item) => {
    assert(["READY", "CLOSE", "DEVELOPING"].includes(item.readiness), `유효하지 않은 readiness: ${item.readiness}`);
    assert(typeof item.gap === "number" && typeof item.label === "string");
  });

  // 3) 코치 시너지 진단
  const synergy = Ext.getCoachingSynergyReport(c, "KIA");
  assert(synergy, "코치 시너지 리포트 미반환");
  assert(["PITCH", "HIT", "DEFENSE"].includes(synergy.weakestPart));
  assert(typeof synergy.effectivePitchMul === "number" && synergy.effectivePitchMul > 0);
  assert(typeof synergy.recommendedRoleLabel === "string" && synergy.recommendedRoleLabel.length > 0);

  // 4) runFuturesWeeklySim 유저 구단 한정 훅 검증
  const myBatter = myTeam.getAllPlayers().find((p) => p.type === "batter" && p.pos !== "C" && p.pos !== "DH");
  const aiBatter = aiTeam.getAllPlayers().find((p) => p.type === "batter" && p.pos !== "C" && p.pos !== "DH");
  myBatter.subPos = [];
  aiBatter.subPos = [];
  Ext.startPositionConversion(c, "KIA", myBatter.id, Ext.getAllowedConversionTargets(myBatter)[0], "SUB", { silent: true });
  aiBatter.posConversion = { targetPos: Ext.getAllowedConversionTargets(aiBatter)[0], kind: "SUB", progress: 10, startedDate: c.currentDate };

  c.currentDate = "2025-04-23";
  Ext.setStaffAutonomyMode(c, "AUTONOMOUS");
  const trustPreSim = Ext.getStaffAutonomy(c).trust;

  GM.WeeklySim.runFuturesWeeklySim(c, 1, () => 0.99);

  assert.strictEqual(Ext.getStaffAutonomy(c).trust, trustPreSim + 2, "주간 시뮬이 stepWeeklyStaffAutonomy를 호출하지 않음");
  assert(myBatter.posConversion.progress > 0, "유저 구단 포지션 전환이 주간 시뮬에서 진행되지 않음");
  assert.strictEqual(aiBatter.posConversion.progress, 10, "AI 구단 포지션 전환이 변경됨(유저 한정 위반)");
});

check("T6 코치 유출(POACH/FRICTION/unretainable)·대응·신뢰도 <35 선임 비용 저항", () => {
  const SC = GM.SpringCamp;
  const Ext = GM.Extensions;
  assert.strictEqual(typeof SC.generateCoachOutflowOffers, "function", "generateCoachOutflowOffers 미노출");
  assert.strictEqual(typeof SC.resolveCoachOutflow, "function", "resolveCoachOutflow 미노출");

  const c = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  c.currentYear = 2025;
  c.currentDate = "2025-11-20";
  const myTeam = c.getTeam("KIA");
  myTeam.budget = 5000000;

  // 1) 기본 신뢰도(65) -> POACH 1건만 생성 + 연 1회 멱등
  const offers1 = SC.generateCoachOutflowOffers(c);
  assert.strictEqual(offers1.length, 1, `기본 신뢰도 유출 오퍼 수 오류: ${offers1.length}`);
  assert.strictEqual(offers1[0].reasonType, "POACH");
  assert.strictEqual(offers1[0].unretainable, false);
  const offersAgain = SC.generateCoachOutflowOffers(c);
  assert.strictEqual(offersAgain.length, 1);
  assert.strictEqual(offersAgain[0].id, offers1[0].id, "연 1회 멱등 위반");

  // 2) 신뢰도 15 (< 20) + force -> POACH + FRICTION(unretainable: true)
  c.staffAutonomy = { mode: "INTERVENTION", trust: 15, lastModeChangeDate: null, recentLog: [] };
  const offersLow = SC.generateCoachOutflowOffers(c, { force: true });
  assert.strictEqual(offersLow.length, 2, `마찰 구간 유출 오퍼 수 오류: ${offersLow.length}`);
  const poach = offersLow.find((o) => o.reasonType === "POACH");
  const friction = offersLow.find((o) => o.reasonType === "FRICTION");
  assert(poach && friction, "POACH/FRICTION 누락");
  assert.strictEqual(friction.unretainable, true, "trust < 20 FRICTION이 unretainable이 아님");

  // Review Focus #4: unretainable FRICTION은 RETAIN 차단
  const retainBlocked = SC.resolveCoachOutflow(c, friction.id, "RETAIN");
  assert.strictEqual(retainBlocked.ok, false, "unretainable FRICTION 잔류가 차단되지 않음");

  // POACH 잔류 성공 -> 연봉 인상 + 신뢰도 +2
  const trustPreRetain = Ext.getStaffAutonomy(c).trust;
  const resRetain = SC.resolveCoachOutflow(c, poach.id, "RETAIN");
  assert.strictEqual(resRetain.ok, true, `POACH 잔류 실패: ${resRetain.reason}`);
  assert.strictEqual(myTeam.coachingStaff.coaches[poach.coachIndex].salary, poach.retainSalary);
  assert.strictEqual(Ext.getStaffAutonomy(c).trust, trustPreRetain + 2);
  assert.strictEqual(poach.resolved, true);
  assert.strictEqual(poach.resolution, "RETAINED");

  // FRICTION 이적 허용 -> 타 구단 이동 + 우리 슬롯 대행(vacant: true) + leagueNews 추가
  const targetTeam = c.getTeam(friction.targetTeamId);
  const origSlotSalary = myTeam.coachingStaff.coaches[friction.coachIndex].salary;
  const newsBefore = Array.isArray(c.leagueNews) ? c.leagueNews.length : 0;
  const resAllow = SC.resolveCoachOutflow(c, friction.id, "ALLOW");
  assert.strictEqual(resAllow.ok, true, `FRICTION 이적 허용 실패: ${resAllow.reason}`);
  const mySlotAfter = myTeam.coachingStaff.coaches[friction.coachIndex];
  assert.strictEqual(mySlotAfter.vacant, true);
  assert(mySlotAfter.name.includes("대행"), `대행 표기 누락: ${mySlotAfter.name}`);
  assert.strictEqual(mySlotAfter.salary, Math.round((origSlotSalary * 0.7) / 100) * 100);
  const movedFound = (targetTeam.coachingStaff.coaches || []).some((co) => co.name === friction.coachName);
  assert.strictEqual(movedFound, true, "타 구단 코치 이동 반영 누락");
  assert((c.leagueNews || []).length > newsBefore, "이적 허용 leagueNews 미추가");

  // 3) 신뢰도 < 35 appointCoachToSlot 비용 +15% 저항
  c.staffAutonomy.trust = 30;
  const normalIdx = myTeam.coachingStaff.coaches.findIndex(
    (s) => !((s.role === "pitching" && myTeam.coachingStaff.pitchingCoach) || (s.role === "hitting" && myTeam.coachingStaff.hittingCoach))
  );
  assert(normalIdx >= 0, "일반 코치 슬롯 없음");
  const cands = SC.getCoachSlotCandidates(c, "KIA", normalIdx);
  const expectedSal = Math.round((cands[0].salary * 1.15) / 100) * 100;
  const appRes = SC.appointCoachToSlot(c, "KIA", normalIdx, 0);
  assert.strictEqual(appRes.ok, true);
  assert.strictEqual(myTeam.coachingStaff.coaches[normalIdx].salary, expectedSal, "신뢰도 <35 비용 +15% 미적용");
});

check("T7 코치 유입(4종)·구단 내 승격/수평/강등(파생 동기화)·내부 감독 승격", () => {
  const SC = GM.SpringCamp;
  const Ext = GM.Extensions;
  assert.strictEqual(typeof SC.getCoachMarketPool, "function", "getCoachMarketPool 미노출");
  assert.strictEqual(typeof SC.recruitCoachFromMarket, "function", "recruitCoachFromMarket 미노출");
  assert.strictEqual(typeof SC.transferCoachInternal, "function", "transferCoachInternal 미노출");

  const c = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  c.currentYear = 2026;
  c.currentDate = "2026-02-01";
  const myTeam = c.getTeam("KIA");
  myTeam.budget = 5000000;
  delete c.coachMarket;

  // 레전드·수료 연수생 주입
  c.retiredArchive = [
    { id: "LEG1", name: "전설타자", pos: "1B", type: "batter", teamId: "KIA", reason: "RETIRE", retiredYear: 2025, war: 45, legend: true }
  ];
  c.coachTrainees = [
    { playerId: "TR1", name: "연수복귀투수", pos: "SP", type: "pitcher", retiredYear: 2024, careerWAR: 15, legend: false, track: "OVERSEAS", cost: 8000, startedYear: 2025, returnYear: 2026, status: "GRADUATED" }
  ];

  // 1) getCoachMarketPool 순수 읽기 + 4종 포함
  const pool = SC.getCoachMarketPool(c);
  assert.strictEqual(c.coachMarket, undefined, "getCoachMarketPool이 context.coachMarket을 변경함");
  const trCand = pool.find((x) => x.source === "TRAINEE_RETURN");
  const faCands = pool.filter((x) => x.source === "FA");
  const poachCands = pool.filter((x) => x.source === "POACH_TARGET");
  const legCand = pool.find((x) => x.source === "RETIRED_LEGEND");
  assert(trCand && trCand.overseasTrained === true, "TRAINEE_RETURN 후보 누락/속성 오류");
  assert.strictEqual(faCands.length, 4, `FA 후보 수 오류: ${faCands.length}`);
  assert(poachCands.length >= 1 && poachCands.length <= 3, `POACH_TARGET 후보 수 오류: ${poachCands.length}`);
  assert(legCand && legCand.id === "LEG:LEG1", "RETIRED_LEGEND 후보 누락");

  // 2) recruitCoachFromMarket: 파생 슬롯 차단 + POACH_TARGET + RETIRED_LEGEND + TRAINEE_RETURN
  const cs = myTeam.coachingStaff;
  const derivedIdx = cs.coaches.findIndex((s) => (s.role === "pitching" && cs.pitchingCoach) || (s.role === "hitting" && cs.hittingCoach));
  const normalIndices = cs.coaches
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => !((s.role === "pitching" && cs.pitchingCoach) || (s.role === "hitting" && cs.hittingCoach)))
    .map(({ i }) => i);
  assert(derivedIdx >= 0 && normalIndices.length >= 3, "테스트용 코치 슬롯 부족");
  assert.strictEqual(SC.recruitCoachFromMarket(c, faCands[0].id, derivedIdx).ok, false, "파생 슬롯 영입 미차단");

  // POACH_TARGET 영입 -> buyout 차감 + 상대 구단 대행 전환
  const poachTarget = poachCands[0];
  const budgetBefore = myTeam.budget;
  const otherTeam = c.getTeam(poachTarget.fromTeamId);
  const rPoach = SC.recruitCoachFromMarket(c, poachTarget.id, normalIndices[0]);
  assert.strictEqual(rPoach.ok, true, `POACH_TARGET 영입 실패: ${rPoach.reason}`);
  assert.strictEqual(myTeam.budget, budgetBefore - 2000, "buyout 2000 미차감");
  assert.strictEqual(otherTeam.coachingStaff.coaches[poachTarget.fromSlotIndex].vacant, true, "상대 구단 슬롯 대행 전환 누락");

  // RETIRED_LEGEND 영입 -> 신뢰도 +3
  const tBeforeLeg = Ext.getStaffAutonomy(c).trust;
  const rLeg = SC.recruitCoachFromMarket(c, legCand.id, normalIndices[1]);
  assert.strictEqual(rLeg.ok, true);
  assert.strictEqual(Ext.getStaffAutonomy(c).trust, tBeforeLeg + 3);

  // TRAINEE_RETURN 영입 -> status HIRED + overseasTrained 복사 + 신뢰도 +2
  const tBeforeTr = Ext.getStaffAutonomy(c).trust;
  const rTr = SC.recruitCoachFromMarket(c, trCand.id, normalIndices[2]);
  assert.strictEqual(rTr.ok, true);
  assert.strictEqual(c.coachTrainees[0].status, "HIRED");
  assert.strictEqual(cs.coaches[normalIndices[2]].overseasTrained, true);
  assert.strictEqual(Ext.getStaffAutonomy(c).trust, tBeforeTr + 2);

  // 3) transferCoachInternal: 승격(+2, +10%), 수평(0), 강등(-3), 파생 슬롯 동기화 (Review Focus #3)
  const idx1G = cs.coaches.findIndex((s) => s.group === "1군" && s.role !== "pitching" && s.role !== "hitting");
  const idx1G2 = cs.coaches.findIndex((s, i) => i !== idx1G && s.group === "1군" && s.role !== "pitching" && s.role !== "hitting");
  const idx2G = cs.coaches.findIndex((s) => s.group === "2군");
  assert(idx1G >= 0 && idx1G2 >= 0 && idx2G >= 0, "1군/2군 슬롯 부족");

  // 승격 (2군 -> 1군)
  const sal2G = cs.coaches[idx2G].salary;
  const name2G = cs.coaches[idx2G].name;
  const tBeforeProm = Ext.getStaffAutonomy(c).trust;
  const rProm = SC.transferCoachInternal(c, "KIA", idx2G, idx1G);
  assert.strictEqual(rProm.ok, true);
  assert.strictEqual(rProm.direction, "PROMOTE");
  assert.strictEqual(rProm.trustDelta, 2);
  assert.strictEqual(cs.coaches[idx1G].name, name2G);
  assert.strictEqual(cs.coaches[idx1G].salary, Math.round((sal2G * 1.1) / 100) * 100);
  assert.strictEqual(Ext.getStaffAutonomy(c).trust, tBeforeProm + 2);

  // 수평 (1군 -> 1군)
  const tBeforeLat = Ext.getStaffAutonomy(c).trust;
  const rLat = SC.transferCoachInternal(c, "KIA", idx1G, idx1G2);
  assert.strictEqual(rLat.ok, true);
  assert.strictEqual(rLat.direction, "LATERAL");
  assert.strictEqual(Ext.getStaffAutonomy(c).trust, tBeforeLat);

  // 강등 (1군 -> 2군)
  const tBeforeDem = Ext.getStaffAutonomy(c).trust;
  const rDem = SC.transferCoachInternal(c, "KIA", idx1G, idx2G);
  assert.strictEqual(rDem.ok, true);
  assert.strictEqual(rDem.direction, "DEMOTE");
  assert.strictEqual(rDem.trustDelta, -3);
  assert.strictEqual(Ext.getStaffAutonomy(c).trust, tBeforeDem - 3);

  // Review Focus #3: 파생 슬롯 포함 이동 시 pitchingCoach/hittingCoach 동기화
  const pitIdx = cs.coaches.findIndex((s) => s.role === "pitching");
  if (pitIdx >= 0 && cs.pitchingCoach) {
    const otherName = cs.coaches[idx1G].name;
    const rSync = SC.transferCoachInternal(c, "KIA", idx1G, pitIdx);
    assert.strictEqual(rSync.ok, true);
    assert.strictEqual(cs.pitchingCoach.name, otherName, "파생 pitchingCoach.name 미동기화");
    assert.strictEqual(cs.pitchingCoach.salary, cs.coaches[pitIdx].salary, "파생 pitchingCoach.salary 미동기화");
  }

  // 4) 내부 감독 승격 (getCoachingCandidates + manageCoachingStaff +4)
  const mgrCands = SC.getCoachingCandidates(c).managers;
  const internalMgr = mgrCands.find((m) => m.internalPromotion === true);
  assert(internalMgr, "내부 승격 감독 후보 미포함");
  assert.strictEqual(internalMgr.salary, 45000);
  const tBeforeMgr = Ext.getStaffAutonomy(c).trust;
  SC.manageCoachingStaff(c, { manager: internalMgr.name });
  assert.strictEqual(myTeam.coachingStaff.manager.name, internalMgr.name);
  assert.strictEqual(Ext.getStaffAutonomy(c).trust, tBeforeMgr + 4, "내부 감독 승격 신뢰도 +4 미반영");
});

check("T8 은퇴 선수 코치 연수(국내/해외)·중복/예산 차단·수료 복귀·해외연수 특성 +1.5%p", () => {
  const SC = GM.SpringCamp;
  const Ext = GM.Extensions;
  assert.strictEqual(typeof SC.getRetirementTraineeCandidates, "function", "getRetirementTraineeCandidates 미노출");
  assert.strictEqual(typeof SC.offerCoachTraining, "function", "offerCoachTraining 미노출");
  assert.strictEqual(typeof SC.advanceCoachTraineesForYear, "function", "advanceCoachTraineesForYear 미노출");

  const c = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  c.currentYear = 2026;
  c.currentDate = "2026-11-15";
  const myTeam = c.getTeam("KIA");
  myTeam.budget = 5000000;
  delete c.coachTrainees;

  c.retiredArchive = [
    { id: "R1", name: "은퇴에이스", pos: "SP", type: "pitcher", teamId: "KIA", reason: "RETIRE", retiredYear: 2026, war: 35, legend: true },
    { id: "R2", name: "은퇴베테랑", pos: "SS", type: "batter", teamId: "KIA", reason: "RETIRE", retiredYear: 2025, war: 12, legend: false },
    { id: "R3", name: "타구단은퇴", pos: "1B", type: "batter", teamId: "LG", reason: "RETIRE", retiredYear: 2026, war: 40, legend: true },
    { id: "R4", name: "오래된은퇴", pos: "CF", type: "batter", teamId: "KIA", reason: "RETIRE", retiredYear: 2022, war: 25, legend: false }
  ];

  // 순수 읽기 + 필터링(유저 구단 RETIRE, 2년 이내)
  const cands = SC.getRetirementTraineeCandidates(c);
  assert.strictEqual(c.coachTrainees, undefined, "getRetirementTraineeCandidates가 context를 변경함");
  assert.strictEqual(cands.length, 2, `은퇴 연수 후보 수 오류: ${cands.length}`);
  assert.strictEqual(cands[0].id, "R1");
  assert.strictEqual(cands[1].id, "R2");

  // 해외 연수 제안 (8000만원, 신뢰도 +4)
  const b0 = myTeam.budget;
  const t0 = Ext.getStaffAutonomy(c).trust;
  const rOver = SC.offerCoachTraining(c, "R1", "OVERSEAS");
  assert.strictEqual(rOver.ok, true);
  assert.strictEqual(myTeam.budget, b0 - 8000);
  assert.strictEqual(Ext.getStaffAutonomy(c).trust, t0 + 4);
  assert.strictEqual(rOver.trainee.status, "TRAINING");
  assert.strictEqual(rOver.trainee.returnYear, 2027);

  // Review Focus #5: 중복 제안 차단
  assert.strictEqual(SC.offerCoachTraining(c, "R1", "DOMESTIC").ok, false, "중복 연수 제안이 차단되지 않음");

  // Review Focus #5: 예산 부족 차단
  const origGetAvail = myTeam.getAvailableBudget;
  myTeam.getAvailableBudget = () => 1000;
  assert.strictEqual(SC.offerCoachTraining(c, "R2", "DOMESTIC").ok, false, "예산 부족 연수 제안이 차단되지 않음");
  myTeam.getAvailableBudget = origGetAvail;

  // 국내 연수 제안 (3000만원, 신뢰도 +2)
  const rDom = SC.offerCoachTraining(c, "R2", "DOMESTIC");
  assert.strictEqual(rDom.ok, true);
  assert.strictEqual(Ext.getStaffAutonomy(c).trust, t0 + 6);

  // 1년 경과 후 수료 복귀
  c.currentYear = 2027;
  const grads = SC.advanceCoachTraineesForYear(c);
  assert.strictEqual(grads.length, 2);
  assert.strictEqual(c.coachTrainees[0].status, "GRADUATED");
  assert.strictEqual(c.coachTrainees[1].status, "GRADUATED");

  // coachTraitsOf 해외 연수 +1.5%p 검증
  const baseTr = GM.coachTraitsOf({ name: "은퇴에이스", role: "bullpen", title: "불펜코치" });
  const falseTr = GM.coachTraitsOf({ name: "은퇴에이스", role: "bullpen", title: "불펜코치", overseasTrained: false });
  const overTr = GM.coachTraitsOf({ name: "은퇴에이스", role: "bullpen", title: "불펜코치", overseasTrained: true });
  assert.strictEqual(baseTr.primary.pct, falseTr.primary.pct);
  assert.strictEqual(Math.round((overTr.primary.pct - baseTr.primary.pct) * 10) / 10, 1.5, "overseasTrained +1.5%p 미반영");
});

check("T9 구세이브 하위호환·selfCheck 불변·finalizeOffseason 연간 훅 & AI 무영향", () => {
  const SC = GM.SpringCamp;
  const chkAppoint = SC.selfCheckCoachAppoint();
  assert.strictEqual(chkAppoint.ok, true, `selfCheckCoachAppoint 실패: ${(chkAppoint.errors || []).join(", ")}`);
  const chkTraits = SC.selfCheckCoachTraits();
  assert.strictEqual(chkTraits.ok, true, `selfCheckCoachTraits 실패: ${(chkTraits.errors || []).join(", ")}`);

  const c = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  delete c.staffAutonomy;
  delete c.coachMarket;
  delete c.coachTrainees;
  delete c.retiredArchive;

  // 구세이브 순수 읽기 안전성
  assert(Array.isArray(SC.getCoachMarketPool(c)));
  assert.strictEqual(SC.getRetirementTraineeCandidates(c).length, 0);
  assert(SC.getCoachingCandidates(c).managers.length > 0);
  assert.strictEqual(c.staffAutonomy, undefined);
  assert.strictEqual(c.coachMarket, undefined);
  assert.strictEqual(c.coachTrainees, undefined);

  // finalizeOffseasonAndStartSeason 연간 훅: 연수 수료 + 유출 오퍼 생성 (유저 구단 한정)
  c.currentYear = 2025;
  c.firstPlayedSeason = 2025;
  c.coachTrainees = [
    { playerId: "FIN1", name: "연수졸업생", pos: "RP", type: "pitcher", retiredYear: 2024, careerWAR: 10, legend: false, track: "DOMESTIC", cost: 3000, startedYear: 2025, returnYear: 2026, status: "TRAINING" }
  ];
  let seed = 42;
  const detRng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  SC.finalizeOffseasonAndStartSeason(c, { rng: detRng });
  assert.strictEqual(c.currentYear, 2026);
  assert.strictEqual(c.coachTrainees[0].status, "GRADUATED", "finalizeOffseason에서 연수 수료 훅 미호출");
  assert(c.coachMarket && c.coachMarket.pendingOutflows.length >= 1, "finalizeOffseason에서 유출 오퍼 훅 미호출");
  assert.strictEqual(c.coachMarket.year, 2026);

  // 회귀 가드 1: 사기 85 초과 멘티가 주간 멘토링으로 85로 하락하지 않음
  const t = c.getUserTeam();
  const mentor = t.getAllPlayers().find((p) => p.type === "batter" && p.age >= 29 && p.getTrueOvr() >= 68);
  const mentee = t.getAllPlayers().find((p) => p.type === "batter" && p.age <= 24 && (!mentor || p.id !== mentor.id));
  if (mentor && mentee) {
    mentee.morale = 95;
    c.mentorshipPairs = [{ mentorId: mentor.id, menteeId: mentee.id, focusStat: "contact", createdDate: c.currentDate }];
    GM.Extensions.stepWeeklyMentorship(c);
    assert.strictEqual(mentee.morale, 95, "사기 95 멘티가 85로 하락했습니다");
  }

  // 회귀 가드 2: transferCoachInternal NaN 인덱스 예외 없이 차단
  const badTr = SC.transferCoachInternal(c, t.id, NaN, 1);
  assert.strictEqual(badTr.ok, false, "NaN 인덱스가 차단되지 않았습니다");

  // 회귀 가드 3: 영입한 FA 코치는 이적시장에서 중복 노출되지 않음
  const faFirst = SC.getCoachMarketPool(c).find((x) => x.source === "FA");
  const generalIdx = t.coachingStaff.coaches.findIndex((s) => s && !((s.role === "pitching" && t.coachingStaff.pitchingCoach) || (s.role === "hitting" && t.coachingStaff.hittingCoach)));
  if (faFirst && generalIdx >= 0) {
    const rec = SC.recruitCoachFromMarket(c, faFirst.id, generalIdx);
    assert.strictEqual(rec.ok, true, "FA 코치 영입 실패");
    assert(!SC.getCoachMarketPool(c).some((x) => x.id === faFirst.id), "영입 완료 FA 코치가 풀에 중복 잔존");
  }
});

console.log(fails === 0 ? "ALL PASS" : `${fails} FAIL`);
process.exit(fails === 0 ? 0 : 1);
