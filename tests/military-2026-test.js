import assert from "node:assert";
import { loadGM, mulberry32 } from "./_lib.js";

// 2026-12-11 현재 상무 복무 중인 KBO 선수 — 입대 취소(윤석원·육선엽·최준용)는 제외
const EXPECTED = [
  ["KIW", "고영우"], ["HAN", "김기중"], ["NC", "김민규"], ["KT", "김병준"],
  ["LG", "김성우"], ["NC", "김세훈"], ["SSG", "박성빈"], ["DOO", "박지호"],
  ["SAM", "양도근"], ["DOO", "여동건"], ["DOO", "이상혁"], ["SSG", "최현석"],
  ["SAM", "황동재"], ["SSG", "김규민"], ["SAM", "김대호"], ["LG", "박관우"],
  ["LG", "박명근"], ["SSG", "박지환"], ["SSG", "송영진"], ["HAN", "이민재"],
  ["SSG", "이율예"], ["LOT", "이태경"], ["KIA", "이호민(B)"],
  ["LG", "김종운"], ["HAN", "이승현"], ["KT", "김재원"],
  ["KIA", "정해영"], ["KIA", "한재승"], ["KIA", "윤도현"],
  ["SAM", "이승현"], ["SAM", "함수호"], ["SAM", "심재훈"],
  ["LOT", "이민석"], ["LOT", "이호준"], ["DOO", "최지강"], ["KIW", "원성준"]
];
const COUNTS = { SSG: 6, DOO: 4, SAM: 6, LG: 4, LOT: 3, HAN: 3, NC: 2, KT: 2, KIW: 2, KIA: 4 };

const GM = loadGM();
const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", rng: mulberry32(2027) });
const serving = ctx.kboTeams.flatMap((t) => (t.militaryList || []).map((p) => ({ team: t.id, p })));
assert.strictEqual(serving.length, 36, `현재 상무 복무자는 36명이어야 함 (실제 ${serving.length}명)`);
assert.strictEqual(GM.Extensions.SANGMU_MAX_PER_TEAM, Infinity, "구단당 상무 동시 복무 인원 상한은 없어야 함");

for (const [teamId, name] of EXPECTED) {
  const team = ctx.getTeam(teamId);
  assert(team, `${teamId} 구단이 없습니다`);
  assert.strictEqual((team.militaryList || []).length, COUNTS[teamId], `${teamId} 복무 인원은 ${COUNTS[teamId]}명`);
  const p = (team.militaryList || []).find((x) => x.name === name);
  assert(p, `${teamId}:${name} 선수가 상무 명단에 없습니다`);
  assert.strictEqual(p.status, "MILITARY", `${teamId}:${name} status는 MILITARY`);
  assert.strictEqual(p.militaryStatus, "SERVING", `${teamId}:${name} militaryStatus는 SERVING`);
  assert(p.militaryDaysLeft > 0, `${teamId}:${name} 남은 복무 일수가 있어야 함`);
  assert(p.enlistedDate && p.militaryDischargeDate, `${teamId}:${name} 입대일·전역 예정일이 필요함`);
  for (const roster of [team.roster1G, team.roster2G, team.rosterDev]) {
    assert(!roster.some((x) => x.id === p.id), `${teamId}:${name}은 일반 로스터와 중복되면 안 됨`);
  }
}

// 실제 전역 예정일 기준 남은 일수 — 게임 시작일 2026-11-01 기준
const choi = ctx.getTeam("DOO").militaryList.find((p) => p.name === "최지강");
assert.strictEqual(choi.enlistedDate, "2026-12-07", "최지강 입대일");
assert.strictEqual(choi.militaryDischargeDate, "2028-06-06", "최지강 전역 예정일");
assert.strictEqual(choi.militaryDaysLeft, 583, "최지강 전역까지 583일");

const kim = ctx.getTeam("HAN").militaryList.find((p) => p.name === "김기중");
assert.strictEqual(kim.enlistedDate, "2025-12-15", "김기중 입대일");
assert.strictEqual(kim.militaryDischargeDate, "2027-06-14", "김기중 전역 예정일");
assert.strictEqual(kim.militaryDaysLeft, 225, "김기중 전역까지 225일");

const song = ctx.getTeam("SSG").militaryList.find((p) => p.name === "송영진");
assert.strictEqual(song.enlistedDate, "2026-04-27", "송영진 입대일");
assert.strictEqual(song.militaryDischargeDate, "2027-10-26", "송영진 전역 예정일");
assert.strictEqual(song.militaryDaysLeft, 359, "송영진 전역까지 359일");

// KIA 신인 3루수 이호민과 현역 복무 중인 투수 이호민은 별개로 존재해야 한다
const kia = ctx.getTeam("KIA");
assert(kia.roster2G.some((p) => p.name === "이호민" && p.pos === "3B" && p.draftInfo && p.draftInfo.year === 2027), "2027 신인 3루수 이호민은 2군에 유지");
assert(kia.militaryList.some((p) => p.name === "이호민(B)" && p.type === "pitcher"), "기존 투수 이호민(B)은 상무에 존재");

// 실제 전역 예정일 전에는 daysLeft만 보고 조기 전역시키면 안 된다
const earlyCount = ctx.getTeam("KIA").militaryList.length;
ctx.currentDate = "2025-05-10";
GM.Extensions.processDailyMilitaryService(ctx, 600);
assert.strictEqual(ctx.getTeam("KIA").militaryList.length, earlyCount, "전역 예정일 전에는 상무 명단을 유지해야 함");

// 상한 해제는 실제 데이터뿐 아니라 이후 자동 입대에도 적용되어야 한다
const ssg = ctx.getTeam("SSG");
assert.strictEqual(ssg.militaryList.length, 6, "SSG 실제 복무자 6명");
const extra = ssg.getAllPlayers().find((p) => p.nationality === "KOR" && p.militaryStatus === "UNFULFILLED" && p.age >= 19 && p.age <= 26);
assert(extra, "추가 입대 후보가 필요합니다");
const result = GM.Extensions.enlistPlayerToSangmu(ctx, "SSG", extra.id);
assert(result.ok, `7번째 선수도 입대 가능해야 함: ${result.reason}`);
assert.strictEqual(ssg.militaryList.length, 7, "상한 없이 7번째 입대도 허용");

console.log("PASS 2026 현재 상무 복무자 36명 반영 및 상한 해제");
