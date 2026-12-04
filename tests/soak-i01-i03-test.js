// I-01 · I-03 회귀 테스트 (TDD: RED→GREEN)
import assert from "node:assert";
import { loadGM } from "./_lib.js";
const GM = loadGM();

let fails = 0;
const check = (name, fn) => {
  try { fn(); console.log(`PASS ${name}`); }
  catch (e) { fails += 1; console.log(`FAIL ${name}: ${String(e && e.message || e).slice(0, 200)}`); }
};

// I-01: 드래프트 주간 육성 정원 8명 엄격 적용. 2군에 자리가 있으면 방출 대신 승격해 파이프라인을 유지한다.
check("I-01 육성 초과분 2군 승격", () => {
  const c = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  const t = c.getTeam("KIA");

  // 육성군을 20명으로 과다 구성 (기존 8명 + 2군에서 12명 이동)
  const extras = t.roster2G.filter((p) => p.nationality === "KOR").slice(0, 12);
  t.roster2G = t.roster2G.filter((p) => !extras.includes(p));
  extras.forEach((p) => { p.status = "YUKSEONG"; t.rosterDev.push(p); });

  const before2G = t.roster2G.length;
  const res = GM.Setup.autoTrimRosterForDraftees(c, "KIA");
  assert(res.ok, `autoTrim 실패: ${res.reason}`);
  assert(t.rosterDev.length <= 8, `육성 ${t.rosterDev.length}명 — 8명 이하 필요`);
  assert(res.promotedCount === 12, `승격 ${res.promotedCount}명 — 초과분 12명이 2군으로 가야 함`);
  // 일상 정리(최대 3명)는 남지만, 초과분이 방출로 사라지면 2군이 순감한다.
  assert(t.roster2G.length >= before2G + 9, `2군 ${before2G}→${t.roster2G.length}명 — 승격으로 유지돼야 함`);
  assert(t.roster2G.length <= 30, `2군 ${t.roster2G.length}명 — 정원 30명 초과`);
});

// I-01b: 2군이 정원(30명)이면 초과분은 방출한다.
check("I-01b 2군 정원 초과 시 방출", () => {
  const c = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  const t = c.getTeam("KIA");
  const extras = t.roster2G.filter((p) => p.nationality === "KOR").slice(0, 12);
  t.roster2G = t.roster2G.filter((p) => !extras.includes(p));
  extras.forEach((p) => { p.status = "YUKSEONG"; t.rosterDev.push(p); });
  for (let i = 0; t.roster2G.length < 30; i++) {
    const filler = { id: `FILL_${i}`, name: `채움${i}`, pos: "1B", nationality: "KOR", age: 27, status: "2GUN", st: {} };
    filler.getTrueOvr = () => 45;
    t.roster2G.push(filler);
  }

  const res = GM.Setup.autoTrimRosterForDraftees(c, "KIA");
  assert(res.ok, `autoTrim 실패: ${res.reason}`);
  assert(t.rosterDev.length <= 8, `육성 ${t.rosterDev.length}명 — 8명 이하 필요`);
  assert(res.promotedCount === 0, `승격 ${res.promotedCount}명 — 2군이 가득이면 승격 불가`);
  assert(res.releasedCount === 12, `방출 ${res.releasedCount}명 — 초과분 12명 필요`);
});

// I-03: 1군 정원 미달 시 2군 최고 OVR 자동 콜업 (rosterControl 무관)
check("I-03 1군 정원 미달 자동 콜업", () => {
  const c = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  const t = c.getTeam("KIA");

  // 1군을 20명으로 만든 뒤 2군에 높은 OVR 선수 추가
  t.roster1G = t.roster1G.slice(0, 20);
  const cu = { id: "CALLUP_TEST", name: "콜업테스트", pos: "1B", nationality: "KOR",
    st: { contact: 90, power: 90, eye: 90, defense: 90, speed: 90 }, age: 25, injury: null, ilActive: false, inRehab: false };
  cu.getTrueOvr = () => 90;
  t.roster2G.push(cu);

  const before = t.roster1G.length;
  const result = GM.processWeeklyInjuriesAndFatigue(c, { rng: () => 0.001 });
  const after = t.roster1G.length;
  assert(after > before, `1군 인원 증가 없음: ${before}→${after}`);
  assert(t.roster1G.some((p) => p.id === "CALLUP_TEST"), "콜업된 선수가 1군에 없음");
});

// I-01c: 드래프트 마감(9/24) 및 1군 정원 축소(10/1) 이후 유저·AI 전 구단 육성 정원 8명 이하 유지
check("I-01c 9/24 드래프트 마감 및 10/1 정원 축소 후 전 구단 육성 ≤8명", () => {
  const c = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  c.currentDate = "2025-09-23";
  c.currentYear = 2025;
  // 9/24 드래프트 백스톱 통과
  GM.Setup.advanceOneDay(c);
  c.kboTeams.forEach((tm) => {
    assert(tm.rosterDev.length <= 8, `9/24 ${tm.id} 육성 ${tm.rosterDev.length}명 — 8명 이하 필요`);
  });
  // 10/1 엔트리 축소(34→30) 통과 (1군을 34명, 2군을 30명으로 채워 강등 캐스케이드 유발)
  const kia = c.getTeam("KIA");
  while (kia.roster1G.length < 34 && kia.roster2G.length > 0) {
    const p = kia.roster2G.shift();
    p.status = "1GUN";
    kia.roster1G.push(p);
  }
  c.currentDate = "2025-09-30";
  GM.Setup.advanceOneDay(c); // 2025-10-01
  c.kboTeams.forEach((tm) => {
    assert(tm.rosterDev.length <= 8, `10/1 ${tm.id} 육성 ${tm.rosterDev.length}명 — 8명 이하 필요`);
  });
});

console.log(fails === 0 ? "ALL PASS" : `${fails} FAIL`);
process.exit(fails === 0 ? 0 : 1);
