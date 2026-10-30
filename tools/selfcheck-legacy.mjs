#!/usr/bin/env node
/**
 * 셀프체크 — T1 선수 서사·레거시 트랙 전용 회귀 하네스 (Legacy.careerTotals)
 * career[].rec 합산 + 현재 rec가 전수(모든 로스터 선수)에서 수동 합산과 일치하는지 검증한다.
 *
 * 사용: node tools/selfcheck-legacy.mjs   (exit 0 = 전 항목 일치)
 * 언제: gm-legacy.js·gm-schema.js(rec 구조)·gm-spring-camp.js(career 아카이브) 수정 시.
 * verify와 분리한 이유: careerTotals는 표시 전용이라 시뮬 회귀 게이트가 잡지 못한다.
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

globalThis.window = globalThis;
globalThis.self = globalThis;
globalThis.document = undefined;
const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
  clear: () => mem.clear(),
  key: (i) => [...mem.keys()][i] ?? null,
  get length() { return mem.size; }
};
const indexHtml = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const moduleNames = [...indexHtml.matchAll(/<script src="src\/(gm-[a-z0-9-]+\.js)"><\/script>/g)].map((m) => m[1]);
for (const name of moduleNames) {
  if (name === "gm-ui.js") continue;
  vm.runInThisContext(fs.readFileSync(path.join(ROOT, "src", name), "utf8"), { filename: name });
}
const GM = globalThis.KBO_GM;
if (!GM || !GM.Legacy || typeof GM.Legacy.careerTotals !== "function") {
  console.error("KBO_GM.Legacy 로드 실패");
  process.exit(1);
}

const quiet = async (fn) => {
  const oLog = console.log, oWarn = console.warn, oErr = console.error;
  console.log = () => {}; console.warn = () => {}; console.error = () => {};
  try { return await fn(); } finally { console.log = oLog; console.warn = oWarn; console.error = oErr; }
};

let checks = 0, fails = 0;
const assert = (cond, label) => {
  checks++;
  if (!cond) { fails++; console.log(`  FAIL: ${label}`); }
};

const allPlayers = (ctx) => {
  const out = [];
  ctx.kboTeams.forEach((t) => {
    t.getAllPlayers().forEach((p) => out.push(p));
    (t.militaryList || []).forEach((p) => out.push(p));
    (t.foreignRehabList || []).forEach((p) => out.push(p));
  });
  return out;
};
const hasActivity = (rec) => Boolean(rec && ((rec.g || 0) > 0 || (rec.pa || 0) > 0 || (rec.ip || 0) > 0));

// 수동 합산 (독립 구현)
const manualTotals = (p, includeCurrent) => {
  const rec = {};
  p.career.forEach((c) => {
    Object.entries(c.rec || {}).forEach(([k, v]) => { rec[k] = (rec[k] || 0) + (Number(v) || 0); });
  });
  let war = p.career.reduce((s, c) => s + (Number(c.war) || 0), 0);
  let currentIncluded = false;
  if (includeCurrent && hasActivity(p.rec)) {
    Object.entries(p.rec).forEach(([k, v]) => { rec[k] = (rec[k] || 0) + (Number(v) || 0); });
    war += Number(p.getWar(p.rec)) || 0;
    currentIncluded = true;
  }
  return { rec, war: +war.toFixed(2), currentIncluded };
};

const compareTotals = (p, tot, label) => {
  const man = manualTotals(p, true);
  assert(tot.seasonsCount === p.career.length, `${label} seasonsCount`);
  assert(tot.currentIncluded === man.currentIncluded, `${label} currentIncluded`);
  assert(Math.abs(tot.war - man.war) < 1e-9, `${label} war ${tot.war} vs ${man.war}`);
  const src = p.type === "pitcher" ? tot.pit : tot.bat;
  Object.keys(src).forEach((k) => {
    if (["era", "whip", "k9", "avg", "obp", "slg", "ops", "woba"].includes(k)) return; // 파생 — 별도 검증
    const exp = k === "ip" ? +(man.rec.ip || 0).toFixed(1) : (man.rec[k] || 0);
    assert(Math.abs(src[k] - exp) < 1e-9, `${label} ${k}: ${src[k]} vs ${exp}`);
  });
  // 파생 비율 — 독립 재계산
  const ab = man.rec.ab || 0, ip = man.rec.ip || 0, pa = man.rec.pa || 0;
  if (p.type === "pitcher") {
    assert(src.era === (ip > 0 ? +(((man.rec.er || 0) * 9) / ip).toFixed(2) : 0.0), `${label} era`);
    assert(src.whip === (ip > 0 ? +(((man.rec.h || 0) + (man.rec.bb || 0)) / ip).toFixed(2) : 0.0), `${label} whip`);
    assert(src.k9 === (ip > 0 ? +(((man.rec.k || 0) * 9) / ip).toFixed(2) : 0.0), `${label} k9`);
  } else {
    const h = man.rec.h || 0, bb = man.rec.bb || 0;
    assert(src.avg === (ab > 0 ? +(h / ab).toFixed(3) : 0.0), `${label} avg`);
    const obp = pa > 0 ? +((h + bb) / pa).toFixed(3) : 0.0;
    assert(src.obp === obp, `${label} obp`);
    assert(src.ops === +(obp + src.slg).toFixed(3), `${label} ops`);
  }
  // includeCurrent:false 변형 — career 전용
  const tot2 = GM.Legacy.careerTotals(p, { includeCurrent: false });
  const man2 = manualTotals(p, false);
  assert(tot2.currentIncluded === false, `${label} noCur flag`);
  assert(Math.abs(tot2.war - man2.war) < 1e-9, `${label} noCur war`);
  const src2 = p.type === "pitcher" ? tot2.pit : tot2.bat;
  assert(Math.abs(src2.g - (man2.rec.g || 0)) < 1e-9, `${label} noCur g`);
  // 유한성
  Object.values(src).forEach((v) => assert(Number.isFinite(v), `${label} finite ${v}`));
};

console.log("■ T1 조각 1 셀프체크 — Legacy.careerTotals");

/* C1: 신규 컨텍스트 — 커리어·기록 없음 */
const ctx0 = await quiet(() => GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false }));
const p0bat = allPlayers(ctx0).find((p) => p.type === "batter");
const p0pit = allPlayers(ctx0).find((p) => p.type === "pitcher");
const t0b = GM.Legacy.careerTotals(p0bat);
const t0p = GM.Legacy.careerTotals(p0pit);
assert(t0b.seasonsCount === 0 && t0b.currentIncluded === false && t0b.war === 0 && t0b.bat.g === 0, "C1 신규 타자 — 빈 통산");
assert(t0p.seasonsCount === 0 && t0p.currentIncluded === false && t0p.war === 0 && t0p.pit.ip === 0, "C1 신규 투수 — 빈 통산");
console.log(`  C1 신규 컨텍스트(${ctx0.currentDate}) — 빈 통산 OK`);

/* C2: 시즌 중 컨텍스트(career 없음 + 현재 기록 활성) */
const ctx1 = await quiet(() => GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false }));
for (let d = 0; d < 200; d++) await quiet(() => GM.Setup.advanceDays(ctx1, 1));
const players1 = allPlayers(ctx1);
const active1 = players1.filter((p) => hasActivity(p.rec));
assert(active1.length > 100, `C2 시즌 중 활동 선수 ${active1.length}명 > 100`);
let c2n = 0;
active1.forEach((p) => { if (p.career.length === 0) { compareTotals(p, GM.Legacy.careerTotals(p), `C2 ${p.name}`); c2n++; } });
assert(c2n > 100, `C2 career 빈 선수 ${c2n}명 검증`);
console.log(`  C2 시즌 중(${ctx1.currentDate}) — career 빈 활동 선수 ${c2n}명 전수 일치`);

/* C3: 다중 시즌 컨텍스트 — 전수 대조 (career 4시즌 + 현재) */
const ctx2 = await quiet(() => GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false }));
for (let d = 0; d < 1500; d++) await quiet(() => GM.Setup.advanceDays(ctx2, 1));
const players2 = allPlayers(ctx2);
const withCareer = players2.filter((p) => p.career.length > 0);
assert(withCareer.length > 300, `C3 career 보유 ${withCareer.length}명 > 300`);
withCareer.forEach((p) => compareTotals(p, GM.Legacy.careerTotals(p), `C3 ${p.name}/${p.id}`));
const multi = withCareer.filter((p) => p.career.length >= 3);
assert(multi.length > 100, `C3 3시즌+ 보유 ${multi.length}명 > 100`);
console.log(`  C3 다중 시즌(${ctx2.currentDate}) — career 보유 ${withCareer.length}명(3시즌+ ${multi.length}명) 전수 일치 · 연도범위 샘플:`);
const sample = multi.find((p) => p.career.length >= 3);
const st = GM.Legacy.careerTotals(sample);
console.log(`     ${sample.name}: ${st.seasonsCount}시즌(${st.firstYear}~${st.lastYear})+이번=${st.currentIncluded} · WAR ${st.war} · ${sample.type === "pitcher" ? `ERA ${st.pit.era} · ${st.pit.w}-${st.pit.l}-${st.pit.sv}` : `타율 ${st.bat.avg} · ${st.bat.hr}홈런`}`);

console.log("");
if (fails === 0) {
  console.log(`✅ 셀프체크 PASS — 검사 ${checks}건 전부 통과`);
  process.exit(0);
}
console.log(`❌ 셀프체크 FAIL — ${fails}/${checks}건 실패`);
process.exit(1);
