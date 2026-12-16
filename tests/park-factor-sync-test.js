/* 구장 파크팩터 단일 출처 검증 — gm-setup 의 런타임 값과 gm-schema 의 조사 근거가 갈라지면 실패한다 */
import { loadGM } from "./_lib.js";

const GM = loadGM();
const ctx = GM.Setup.createNewGameContext({ userTeamId: "LG", year: 2025, seed: 7 });

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    failed++;
    console.error(`FAIL: ${msg}`);
  }
}

const metaList = GM.KBO_TEAM_META || [];
assert(metaList.length === 10, `KBO_TEAM_META 는 10개 구단이어야 함 (현재 ${metaList.length})`);

for (const team of ctx.kboTeams) {
  const meta = metaList.find((m) => m.id === team.id);
  if (!meta) {
    assert(false, `${team.id}: KBO_TEAM_META 항목 없음`);
    continue;
  }
  const keys = ["name", "hr", "xbh", "hit", "dome"];
  for (const k of keys) {
    assert(
      team.park[k] === meta.park[k],
      `${team.id} ${team.park.name} park.${k} 불일치 — 게임 ${team.park[k]} / 조사값 ${meta.park[k]}`
    );
  }
}

// 잠실은 두 구단이 같은 구장을 쓰며 기존 값 유지(사용자 확정)
for (const id of ["LG", "DOO"]) {
  const park = ctx.getTeam(id).park;
  assert(park.name === "잠실야구장", `${id} 홈구장은 잠실이어야 함`);
  assert(park.hr === 0.84 && park.xbh === 0.91 && park.hit === 0.975, `${id} 잠실 파크팩터가 기존값에서 변형됨`);
}

if (failed) {
  console.error(`\nSummary: ${failed} failed`);
  process.exit(1);
}
console.log("PASS: 구장 파크팩터 단일 출처 일치 (10개 구단)");
