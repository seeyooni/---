// I-01 · I-03 회귀 테스트 (TDD: RED→GREEN)
import assert from "node:assert";
import { loadGM } from "./_lib.js";
const GM = loadGM();

let fails = 0;
const check = (name, fn) => {
  try { fn(); console.log(`PASS ${name}`); }
  catch (e) { fails += 1; console.log(`FAIL ${name}: ${String(e && e.message || e).slice(0, 200)}`); }
};

// I-01: 드래프트 주간 육성 정원 8명 엄격 적용 (육성군만 방출, 2군 보존)
check("I-01 육성 정원 8명 엄격", () => {
  const c = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  const t = c.getTeam("KIA");

  // 육성군을 20명으로 과다 구성 (기존 8명 + 2군에서 12명 이동)
  const extras = t.roster2G.filter((p) => p.nationality === "KOR").slice(0, 12);
  t.roster2G = t.roster2G.filter((p) => !extras.includes(p));
  extras.forEach((p) => { p.status = "YUKSEONG"; t.rosterDev.push(p); });

  const res = GM.Setup.autoTrimRosterForDraftees(c, "KIA", { forceCount: 6 });
  assert(res.ok, `autoTrim 실패: ${res.reason}`);
  assert(t.rosterDev.length <= 8, `육성 ${t.rosterDev.length}명 — 8명 이하 필요`);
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

console.log(fails === 0 ? "ALL PASS" : `${fails} FAIL`);
process.exit(fails === 0 ? 0 : 1);
