import assert from "node:assert";
import fs from "node:fs";
import { loadGM, mulberry32 } from "./_lib.js";

// 2026-12-14 조사 기준 — 개막(2026-11-01) 시점 이미 상무 복무 중인 선수.
//  입대 예정일이 개막 이후인 선수(12/7 입대 8명)는 개막 로스터에 남았다가 입대일에 상무로 이동한다(아래 PENDING).
const EXPECTED = [
  ["KIW", "고영우"], ["HAN", "김기중"], ["NC", "김민규"], ["KT", "김병준"],
  ["LG", "김성우"], ["NC", "김세훈"], ["SSG", "박성빈"], ["DOO", "박지호"],
  ["SAM", "양도근"], ["DOO", "여동건"], ["DOO", "이상혁"], ["SSG", "최현석"],
  ["SAM", "황동재"], ["SSG", "김규민"], ["SAM", "김대호"], ["LG", "박관우"],
  ["LG", "박명근"], ["SSG", "박지환"], ["SSG", "송영진"], ["HAN", "이민재"],
  ["SSG", "이율예"], ["LOT", "이태경"], ["KIA", "이호민(B)"],
  ["LG", "김종운"], ["HAN", "이승현"], ["KT", "김재원"],
  ["SAM", "함수호"], ["SAM", "권현우"], ["KIW", "원성준"]
];
const COUNTS = { SSG: 6, DOO: 3, SAM: 5, LG: 4, LOT: 1, HAN: 3, NC: 2, KT: 2, KIW: 2, KIA: 1 };

// 2026-12-07 입대 예정 — 개막 로스터 유지 후 입대일에 상무 편입
const PENDING = [
  ["KIA", "정해영"], ["KIA", "윤도현"], ["KIA", "한재승"],
  ["SAM", "이승현"], ["SAM", "심재훈"],
  ["LOT", "이민석"], ["LOT", "이호준"], ["DOO", "최지강"]
];
const PENDING_COUNTS = { KIA: 3, SAM: 2, LOT: 2, DOO: 1 };

const GM = loadGM();
const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", rng: mulberry32(2027) });
const serving = ctx.kboTeams.flatMap((t) => (t.militaryList || []).map((p) => ({ team: t.id, p })));
assert.strictEqual(serving.length, 29, `개막 시점 상무 복무자는 29명이어야 함 (실제 ${serving.length}명)`);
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

// 실제 전역 예정일 기준 남은 일수 (개막 시점)
const kim = ctx.getTeam("HAN").militaryList.find((p) => p.name === "김기중");
assert.strictEqual(kim.enlistedDate, "2025-12-15", "김기중 입대일");
assert.strictEqual(kim.militaryDischargeDate, "2027-06-14", "김기중 전역 예정일");
assert.strictEqual(kim.militaryDaysLeft, 225, "김기중 전역까지 225일");

const song = ctx.getTeam("SSG").militaryList.find((p) => p.name === "송영진");
assert.strictEqual(song.enlistedDate, "2026-04-27", "송영진 입대일");
assert.strictEqual(song.militaryDischargeDate, "2027-10-26", "송영진 전역 예정일");
assert.strictEqual(song.militaryDaysLeft, 359, "송영진 전역까지 359일");

// 입대 예정자는 개막 로스터에 남아 있고, 상무 명단과 중복되지 않는다
for (const [teamId, name] of PENDING) {
  const team = ctx.getTeam(teamId);
  const onRoster = [...team.roster1G, ...team.roster2G, ...team.rosterDev].find((x) => x.name === name);
  assert(onRoster, `${teamId}:${name}은 입대일 전까지 로스터에 있어야 함`);
  assert.strictEqual(onRoster.pendingEnlistDate, "2026-12-07", `${teamId}:${name} 입대 예정일`);
  assert.strictEqual(onRoster.militaryStatus, "UNFULFILLED", `${teamId}:${name} 미필 상태`);
  assert(!team.militaryList.some((x) => x.name === name), `${teamId}:${name}은 아직 상무 명단에 없어야 함`);
}
for (const [teamId, count] of Object.entries(PENDING_COUNTS)) {
  const n = [...ctx.getTeam(teamId).roster1G, ...ctx.getTeam(teamId).roster2G, ...ctx.getTeam(teamId).rosterDev]
    .filter((p) => p.pendingEnlistDate).length;
  assert.strictEqual(n, count, `${teamId} 입대 예정자 ${count}명`);
}
// 입대 예정자 덕분에 개막 1군은 전 구단 29인을 채운다
for (const t of ctx.kboTeams) assert.strictEqual(t.roster1G.length, 29, `${t.id} 개막 1군 29인`);

// 입대일(2026-12-07)에 상무로 이동
ctx.currentDate = "2026-12-07";
GM.Extensions.processDailyMilitaryService(ctx, 1);
for (const [teamId, name] of PENDING) {
  const team = ctx.getTeam(teamId);
  const p = (team.militaryList || []).find((x) => x.name === name);
  assert(p, `${teamId}:${name} 입대일에 상무 편입`);
  assert.strictEqual(p.enlistedDate, "2026-12-07", `${teamId}:${name} 실제 입대일 기록`);
  assert(![...team.roster1G, ...team.roster2G, ...team.rosterDev].some((x) => x.name === name), `${teamId}:${name} 로스터 제외`);
  assert(!p.pendingEnlistDate, `${teamId}:${name} 예정 플래그 정리`);
}
for (const [teamId, base] of Object.entries(COUNTS)) {
  const extra = PENDING_COUNTS[teamId] || 0;
  assert.strictEqual((ctx.getTeam(teamId).militaryList || []).length, base + extra, `${teamId} 입대 후 복무 인원`);
}

// 전역 예정일 기준 남은 일수 — 입대 당일 일일 처리에 1일이 이미 차감된다 (547-1)
const choi = ctx.getTeam("DOO").militaryList.find((p) => p.name === "최지강");
assert.strictEqual(choi.enlistedDate, "2026-12-07", "최지강 입대일");
assert.strictEqual(choi.militaryDischargeDate, "2028-06-06", "최지강 전역 예정일");
assert.strictEqual(choi.militaryDaysLeft, 546, "최지강 전역까지 546일 (2026-12-07 입대 기준)");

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

// 생성 밴드 대신 실제 기록·나이·최근 성장을 반영한 개별 능력치/잠재력
const SCOUT_EXPECTED = {
  "KIW:고영우": [{ contact: 54, power: 32, speed: 58, defense: 58, eye: 54 }, 76],
  "HAN:김기중": [{ control: 46, stuff: 56, velo: 54, stamina: 58, movement: 56 }, 80],
  "NC:김민규": [{ control: 50, stuff: 50, velo: 52, stamina: 52, movement: 56 }, 76],
  "KT:김병준": [{ contact: 58, power: 38, speed: 58, defense: 56, eye: 54 }, 78],
  "LG:김성우": [{ contact: 58, power: 48, speed: 40, defense: 62, eye: 54 }, 80],
  "NC:김세훈": [{ contact: 56, power: 40, speed: 58, defense: 58, eye: 52 }, 80],
  "SSG:박성빈": [{ control: 52, stuff: 56, velo: 56, stamina: 46, movement: 56 }, 78],
  "DOO:박지호": [{ control: 54, stuff: 56, velo: 56, stamina: 54, movement: 56 }, 80],
  "SAM:양도근": [{ contact: 52, power: 38, speed: 62, defense: 60, eye: 50 }, 78],
  "DOO:여동건": [{ contact: 54, power: 34, speed: 58, defense: 58, eye: 52 }, 78],
  "DOO:이상혁": [{ contact: 52, power: 34, speed: 66, defense: 60, eye: 58 }, 74],
  "SSG:최현석": [{ control: 52, stuff: 56, velo: 56, stamina: 46, movement: 54 }, 78],
  "SAM:황동재": [{ control: 44, stuff: 54, velo: 58, stamina: 54, movement: 52 }, 74],
  "SSG:김규민": [{ contact: 54, power: 44, speed: 40, defense: 58, eye: 52 }, 80],
  "SAM:김대호": [{ control: 56, stuff: 58, velo: 56, stamina: 58, movement: 56 }, 78],
  "LG:박관우": [{ contact: 60, power: 38, speed: 64, defense: 58, eye: 56 }, 84],
  "LG:박명근": [{ control: 64, stuff: 62, velo: 62, stamina: 44, movement: 60 }, 84],
  "SSG:박지환": [{ contact: 58, power: 44, speed: 60, defense: 60, eye: 52 }, 82],
  "SSG:송영진": [{ control: 50, stuff: 56, velo: 58, stamina: 56, movement: 54 }, 78],
  "HAN:이민재": [{ contact: 60, power: 44, speed: 62, defense: 58, eye: 56 }, 82],
  "SSG:이율예": [{ contact: 50, power: 62, speed: 36, defense: 54, eye: 40 }, 84],
  "LOT:이태경": [{ contact: 60, power: 42, speed: 58, defense: 58, eye: 54 }, 78],
  "KIA:이호민(B)": [{ control: 42, stuff: 52, velo: 48, stamina: 44, movement: 56 }, 82],
  "LG:김종운": [{ control: 54, stuff: 58, velo: 60, stamina: 46, movement: 56 }, 82],
  "HAN:이승현": [{ contact: 54, power: 38, speed: 58, defense: 58, eye: 52 }, 78],
  "KT:김재원": [{ control: 42, stuff: 60, velo: 56, stamina: 40, movement: 64 }, 82],
  "KIW:원성준": [{ contact: 66, power: 50, speed: 60, defense: 58, eye: 64 }, 78],
  // 2026-12-12 조사: 권현우(2025 팔꿈치 수술 · 2026 등판 없음 · 11/3 현역 입대), 함수호(2026 퓨처스 올스타전 MVP)
  "SAM:권현우": [{ control: 67, stuff: 76, velo: 82, stamina: 70, movement: 72 }, 85],
  "SAM:함수호": [{ contact: 68, power: 76, speed: 72, defense: 70, eye: 69 }, 85]
};
for (const [key, [stats, pot]] of Object.entries(SCOUT_EXPECTED)) {
  const [teamId, name] = key.split(":");
  const p = ctx.getTeam(teamId).militaryList.find((x) => x.name === name);
  assert(p, `${key} 상무 명단 존재`);
  for (const [stat, expected] of Object.entries(stats)) assert.strictEqual(p.st[stat], expected, `${key} ${stat}`);
  assert.strictEqual(p.potential, pot, `${key} potential`);
}

// 전역 예정일이 지나면 COMPLETED 처리와 로스터 복귀가 정상 동작해야 한다
ctx.currentDate = "2028-06-07";
GM.Extensions.processDailyMilitaryService(ctx, 1);
const discharged = ctx.getTeam("DOO");
const choiAfter = discharged.getAllPlayers().find((p) => p.name === "최지강");
assert(choiAfter, "최지강은 전역 후 일반 로스터로 복귀해야 함");
assert.strictEqual(choiAfter.militaryStatus, "COMPLETED", "최지강은 전역 처리되어야 함");
assert(["2GUN", "YUKSEONG"].includes(choiAfter.status), "최지강은 전역 후 2군 또는 육성군 복귀");
assert(!discharged.militaryList.some((p) => p.name === "최지강"), "전역자는 상무 명단에서 제거");

// UI에도 제거된 상한이 그대로 남지 않아야 한다
const uiSource = fs.readFileSync(new URL("../src/gm-ui.js", import.meta.url), "utf8");
assert(uiSource.includes("cntMil.textContent = `${(viewTeam.militaryList || []).length}명`;"), "상무 인원 표기에 /4명 상한이 없어야 함");

console.log("PASS 2026 상무 복무 29명 + 입대 예정 8명(개막 로스터 유지) 반영");

// Regression: ISSUE-001 — 만원 로스터에서 전역자가 육성 정원 8명을 초과함
// Found by /qa on 2026-12-13
// Report: .gstack/qa-reports/qa-report-functional-2026-12-13.md
const capCtx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false, rng: mulberry32(2027) });
capCtx.currentDate = "2028-06-07";
const capResult = GM.Extensions.processDailyMilitaryService(capCtx, 1000);
assert.strictEqual(capResult.discharges.length, 37, "실제 복무자 37명(29+입대 예정 8) 전원이 예정일 경과 후 전역");
for (const returned of capResult.discharges) {
  assert(capCtx.getTeam(returned.teamId).getAllPlayers().some((p) => p.id === returned.playerId), `${returned.teamId}:${returned.playerName} 복귀자가 정원 정리로 즉시 방출되면 안 됨`);
}
for (const team of capCtx.kboTeams) {
  assert.strictEqual((team.militaryList || []).length, 0, `${team.id} 전역 후 상무 명단 비우기`);
  assert(team.roster2G.length <= 30, `${team.id} 전역 후 2군 정원 초과: ${team.roster2G.length}명`);
  assert(team.rosterDev.length <= 8, `${team.id} 전역 후 육성 정원 초과: ${team.rosterDev.length}명`);
  const ids = team.getAllPlayers().map((p) => p.id);
  assert.strictEqual(new Set(ids).size, ids.length, `${team.id} 전역 복귀 후 ID 중복`);
}
assert.strictEqual(GM.Extensions.processDailyMilitaryService(capCtx, 1000).discharges.length, 0, "전역 처리는 한 번만 실행");
console.log("PASS 상무 전역 후 정원·중복·멱등성 검증");
