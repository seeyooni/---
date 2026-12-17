// 월요일 주간 전략회의 의무화 회귀 테스트 — 미개최 월요일은 필수 업무이고, 그 주 회의는 7일 쿨다운보다 우선한다.
import assert from "node:assert";
import { loadGM, mulberry32 } from "./_lib.js";

const GM = loadGM();
const ctx = GM.Setup.createNewGameContext({ userTeamId: "KIA", rng: mulberry32(2026) });
const DH = GM.DeptHeads;
assert.strictEqual(typeof DH.getWeeklyMeetingStatus, "function", "주간 회의 상태 함수가 없음");

ctx.currentYear = 2026;
ctx.deptMeetingHistory = [];

// 일요일·월요일 판정
ctx.currentDate = "2026-12-13"; // 일요일
assert.strictEqual(DH.getWeeklyMeetingStatus(ctx).required, false, "일요일에도 회의가 의무임");
ctx.currentDate = "2026-12-14"; // 월요일
assert.strictEqual(DH.getWeeklyMeetingStatus(ctx).required, true, "미개최 월요일 회의가 의무가 아님");

// 결정 대기함에 필수 카드가 뜬다
const before = GM.Assistant.generateDailyBriefing(ctx, { skipAuditIncrement: true });
assert(before.mustDo.some((t) => t.id === "WEEKLY_STRATEGY_MEETING"), "월요일 회의 필수 카드 없음");
assert.strictEqual(GM.Assistant.checkMustDoBlocking(ctx).blocked, true, "월요일 회의 미개최인데 진행 차단이 아님");

// 지난 회의가 6일 전 화요일이어도 이번 월요일 의무 회의는 열 수 있다
ctx.deptMeetingHistory = [{ date: "2026-12-08", scenarioId: "CLUB_PHILOSOPHY" }];
assert.strictEqual(DH.getMeetingCooldown(ctx).canConvene, true, "월요일 의무 회의가 7일 쿨다운에 막힘");
const session = DH.createMeetingSession(ctx, null);
assert(session && session.decisions.length > 0, "월요일 회의 안건 생성 실패");
const resolved = DH.resolveMeetingDecision(ctx, session.id, session.decisions[0].id);
assert.strictEqual(resolved.ok, true, `월요일 회의 의결 실패: ${resolved.reason || ""}`);
assert.strictEqual(DH.getWeeklyMeetingStatus(ctx).required, false, "회의 후에도 의무 상태가 남음");

const after = GM.Assistant.generateDailyBriefing(ctx, { skipAuditIncrement: true });
assert(!after.mustDo.some((t) => t.id === "WEEKLY_STRATEGY_MEETING"), "회의 후 필수 카드가 남아 있음");

// 같은 날 두 번째 회의는 기존 쿨다운으로 막고, 다음 월요일에는 다시 의무가 된다
assert.strictEqual(DH.getMeetingCooldown(ctx).canConvene, false, "같은 날 중복 회의 허용");
ctx.currentDate = "2026-12-21";
assert.strictEqual(DH.getWeeklyMeetingStatus(ctx).required, true, "다음 월요일 의무 회의가 생성되지 않음");

console.log("ALL PASS");
