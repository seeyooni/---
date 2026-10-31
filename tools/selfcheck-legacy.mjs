#!/usr/bin/env node
/**
 * 셀프체크 — T1 선수 서사·레거시 트랙 전용 회귀 하네스
 *   C1~C3: Legacy.careerTotals — career[].rec 합산 + 현재 rec가 전수에서 수동 합산과 일치하는지.
 *   C4:    archiveDepartures — 아카이브 정합(실제 이탈 선수만·필드 정확·캡·세이브 가드·rng 무접촉).
 *   C5:    buildRetirementNotice — 우선순위 4단 문구 형식.
 *   C6:    collectCareerRows — 현역+아카이브 통합 보드 정합.
 *   C7:    computeSeasonAwards — 경계 전/후 대조(독립 재계산)·자격 invariant·결정성·rng 무접촉.
 *
 * 사용: node tools/selfcheck-legacy.mjs   (exit 0 = 전 항목 일치)
 * 언제: gm-legacy.js·gm-schema.js(rec 구조)·gm-spring-camp.js(career 아카이브·은퇴) 수정 시.
 * verify와 분리한 이유: 이 층은 표시·발행 전용이라 시뮬 회귀 게이트가 잡지 못한다.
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

console.log("■ T1 셀프체크 — careerTotals · 은퇴 아카이브 · 소식 문구");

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

/* C4: 은퇴 아카이브 — 실경로(다중 시즌 컨텍스트) 정합 */
{
  const arch = ctx2.retiredArchive || [];
  const hist = ctx2.retireHistory || [];
  assert(arch.length > 0, `C4 아카이브 ${arch.length}건 > 0`);
  assert(hist.length > 0, `C4 이력 ${hist.length}건 > 0`);
  assert(arch.length <= 600, "C4 아카이브 캡 ≤600");
  assert(hist.length <= 200, "C4 이력 캡 ≤200");
  const rosterIds = new Set(allPlayers(ctx2).map((p) => p.id));
  const histIds = new Set(hist.map((r) => r.playerId));
  arch.forEach((e) => {
    assert(!rosterIds.has(e.id), `C4 ${e.name} — 로스터에 없음(영구 이탈)`);
    assert(histIds.has(e.id), `C4 ${e.name} — 이력에 존재`);
    assert(e.seasons >= 1 && e.firstYear <= e.lastYear, `C4 ${e.name} — 시즌 범위`);
    assert(Number.isFinite(e.war) && e.legend === (e.war >= 25), `C4 ${e.name} — war/legend 정합`);
    assert((e.bat && e.bat.pa > 0) || (e.pit && e.pit.ip > 0), `C4 ${e.name} — 1군 실적 보유`);
    assert(e.bat ? !e.pit : !!e.pit, `C4 ${e.name} — type 스냅샷`);
    assert([2025, 2026, 2027, 2028].includes(e.retiredYear), `C4 ${e.name} — retiredYear ${e.retiredYear}`);
    assert(["RETIRE", "YOUNG_RELEASE", "ROSTER_TRIM"].includes(e.reason), `C4 ${e.name} — reason`);
    assert(e.reason !== "RETIRE" || e.age >= 24, `C4 ${e.name} — 자연 은퇴 나이(≥24)`);
    assert(e.reason !== "YOUNG_RELEASE" || e.age <= 23, `C4 ${e.name} — 미정착 방출 나이(≤23)`);
    const histRow = hist.find((r) => r.playerId === e.id);
    assert(!!histRow && histRow.reason === e.reason, `C4 ${e.name} — 이력 reason 동기`);
  });
  console.log(`  C4 아카이브 ${arch.length}건·이력 ${hist.length}건 — 영구 이탈·필드 정합·캡 OK (레전드 ${arch.filter((e) => e.legend).length}명)`);
}

/* C4b: archiveDepartures 단위 — 실선수 복제로 필드 대조 + 캡 제거 + 세이브 가드 + rng 무접촉 */
{
  const sample = allPlayers(ctx2).find((p) => p.career.length >= 2 && (p.rec.pa || 0) === 0 && (p.rec.ip || 0) === 0);
  if (sample) {
    const clone = JSON.parse(JSON.stringify(sample));
    clone.getWar = sample.getWar.bind(sample);
    clone.getWoba = sample.getWoba.bind(sample);
    const expect = GM.Legacy.careerTotals(clone, { includeCurrent: false });
    const scratch = {
      userTeamId: "KIA",
      currentYear: 2028,
      getTeam: () => ({ name: "스크래치 구단" })
    }; // 세이브 가드: retiredArchive/retireHistory 필드 없음 → 자동 생성
    let rngCalls = 0;
    const origRandom = Math.random;
    Math.random = () => { rngCalls += 1; return origRandom(); };
    let res;
    try {
      res = GM.Legacy.archiveDepartures(scratch, [{ player: clone, teamId: "KIA", reason: "RETIRE" }]);
    } finally {
      Math.random = origRandom;
    }
    assert(rngCalls === 0, `C4b rng 무접촉 (${rngCalls}회)`);
    assert(Array.isArray(scratch.retiredArchive) && Array.isArray(scratch.retireHistory), "C4b 구세이브 가드 — 필드 생성");
    assert(res.archived === 1 && scratch.retiredArchive.length === 1, "C4b 1건 보관");
    const e = scratch.retiredArchive[0];
    assert(e.war === expect.war && e.seasons === expect.seasonsCount, `C4b ${clone.name} — war/seasons 일치`);
    assert(e.firstYear === expect.firstYear && e.lastYear === expect.lastYear, `C4b ${clone.name} — 연도 일치`);
    assert(e.legend === (expect.war >= 25), "C4b legend 정합");
    assert(e.age === (Number(clone.age) || 0) - 1, `C4b 나이 보정(${e.age})`);
    assert(e.teamName === "스크래치 구단" && e.retiredYear === 2028 && e.reason === "RETIRE", "C4b 메타 일치");
    assert(
      clone.type === "pitcher" ? e.pit !== null && e.bat === null : e.bat !== null && e.pit === null,
      "C4b type 스냅샷 위치"
    );
    // 캡: 레전드 2 + 비레전드 598 더미 프리필(600) → 신규 1건 추가(601) 시 최고참 비레전드(x2) 제거·레전드(x0·x1) 보존
    const capCtx = { currentYear: 2028, getTeam: () => null };
    capCtx.retiredArchive = Array.from({ length: 600 }, (_, i) => ({ id: "x" + i, legend: i < 2, war: 1, name: "더미" + i }));
    capCtx.retireHistory = [];
    GM.Legacy.archiveDepartures(capCtx, [{ player: clone, teamId: "KIA", reason: "RETIRE" }]);
    assert(capCtx.retiredArchive.length === 600, `C4b 캡 유지(600) — ${capCtx.retiredArchive.length}`);
    assert(capCtx.retiredArchive.filter((x) => x.id === "x2").length === 0, "C4b 최고참 비레전드 제거(x2)");
    assert(capCtx.retiredArchive.filter((x) => x.legend).length === 2, "C4b 레전드 예외 보존(x0·x1)");
    assert(capCtx.retiredArchive.some((x) => x.id === e.id), "C4b 신규 보관 유지");
    console.log(`  C4b 단위 대조(${clone.name}) — 필드 일치·rng 0·가드·캡 OK`);
  } else {
    assert(false, "C4b 표본 선수(무출전 career≥2) 발견 실패");
  }
}

/* C6: collectCareerRows — 현역+아카이브 통합 (다중 시즌 컨텍스트 전수 정합) */
{
  const board = GM.Legacy.collectCareerRows(ctx2);
  const archive = ctx2.retiredArchive || [];
  assert(board.retired.length === archive.length, `C6 retired ${board.retired.length} = 아카이브 ${archive.length}`);
  const archBat = archive.filter((e) => e.type !== "pitcher" && e.bat).length;
  const archPit = archive.filter((e) => e.type === "pitcher" && e.pit).length;
  assert(board.bat.filter((x) => !x.live).length === archBat, "C6 아카이브 타자 행수");
  assert(board.pit.filter((x) => !x.live).length === archPit, "C6 아카이브 투수 행수");
  // 기준은 getAllPlayers()(1·2군·육성) — 형제 랭킹(kboBat/kboPit)과 동일 범위(상무·재활 제외, 모달 조회 범위와 일치)
  const activeWithRec = [];
  ctx2.kboTeams.forEach((t) => {
    t.getAllPlayers().forEach((p) => {
      const tot = GM.Legacy.careerTotals(p);
      if (tot.type === "pitcher" ? (tot.pit.ip || 0) > 0 : (tot.bat.pa || 0) > 0) activeWithRec.push(p);
    });
  });
  assert(board.bat.filter((x) => x.live).length + board.pit.filter((x) => x.live).length === activeWithRec.length, "C6 현역 행수 = 실적 보유 현역");
  // 현역 표본 — 행 필드 = careerTotals 대조
  const samples = activeWithRec.filter((p) => p.type === "batter").slice(0, 5);
  samples.forEach((p) => {
    const row = board.bat.find((x) => x.id === p.id && x.live);
    const t = GM.Legacy.careerTotals(p);
    assert(!!row && row.war === t.war && row.h === t.bat.h && row.hr === t.bat.hr && row.avg === t.bat.avg, `C6 표본 ${p.name} — 행=careerTotals`);
    assert(row.teamId === p.teamId, `C6 표본 ${p.name} — teamId`);
  });
  // 전 행 유한성 + 필수 필드
  [...board.bat, ...board.pit].forEach((x) => {
    assert(Number.isFinite(x.war) && Number.isFinite(x.seasons) && typeof x.name === "string", `C6 행 유한성 ${x.name}`);
    assert(x.live ? !!x.teamId : x.teamId === null, `C6 live/teamId 정합 ${x.name}`);
  });
  board.retired.forEach((e) => {
    assert(Number.isFinite(e.war) && typeof e.legend === "boolean" && typeof e.reason === "string", `C6 은퇴 행 ${e.name}`);
  });
  console.log(`  C6 통합 보드 — 타자 ${board.bat.length}(현역 ${board.bat.filter((x) => x.live).length}) · 투수 ${board.pit.length}(현역 ${board.pit.filter((x) => x.live).length}) · 은퇴 ${board.retired.length} OK`);
}

/* C5: 은퇴 소식 문구 — 우선순위 4단 + 경력자 우선 + [방출] 분기 (순수 함수) */
{
  const mk = (name, teamId, war, pos = "C", age = 36, seasons = 10, reason = "RETIRE") => ({ name, teamId, war, pos, age, seasons, reason, legend: war >= 25 });
  const ctxU = { userTeamId: "KIA" };
  const n1 = GM.Legacy.buildRetirementNotice(ctxU, { archived: 1, entries: [mk("박성한", "KIA", 30)] });
  assert(n1 === "[은퇴] 우리 구단 레전드 박성한(C·36세) — 10시즌 통산 30.0WAR", `C5 유저 레전드: ${n1}`);
  const n2 = GM.Legacy.buildRetirementNotice(ctxU, { archived: 2, entries: [mk("김철수", "KIA", 12), mk("이영희", "LG", 28)] });
  assert(n2 === "[은퇴] 우리 구단 김철수(C·36세) — 10시즌 통산 12.0WAR 외 1명", `C5 유저 일반(외 N명): ${n2}`);
  const n3 = GM.Legacy.buildRetirementNotice(ctxU, { archived: 2, entries: [mk("네일", "LG", 28), mk("최건호", "한화", 5)] });
  assert(n3 === "[은퇴] 레전드 네일(C·36세) — 10시즌 통산 28.0WAR 외 1명", `C5 리그 레전드: ${n3}`);
  const n4 = GM.Legacy.buildRetirementNotice(ctxU, { archived: 1, entries: [mk("최건호", "한화", 5)] });
  assert(n4 === "[은퇴] 최건호(C·36세) — 10시즌 통산 5.0WAR", `C5 리그 일반: ${n4}`);
  const n5 = GM.Legacy.buildRetirementNotice(ctxU, { archived: 1, entries: [mk("장승현", "KIA", 0.6, "C", 19, 1, "YOUNG_RELEASE")] });
  assert(n5 === "[방출] 우리 구단 장승현(C·19세) — 1시즌", `C5 미정착 방출: ${n5}`);
  const n6 = GM.Legacy.buildRetirementNotice(ctxU, {
    archived: 2,
    entries: [mk("장승현", "KIA", 0.6, "C", 19, 1, "YOUNG_RELEASE"), mk("이수민", "KIA", 0.3, "SS", 25, 4)]
  });
  assert(n6 === "[은퇴] 우리 구단 이수민(SS·25세) — 4시즌 통산 0.3WAR 외 1명", `C5 경력자 우선(미정착 탈락): ${n6}`);
  assert(GM.Legacy.buildRetirementNotice(ctxU, { archived: 0, entries: [] }) === null, "C5 빈 요약 → null(조용한 주)");
  console.log("  C5 소식 문구 4단 + 경력자 우선 + 방출 분기 + 빈 요약 null OK");
}

/* C7: 시즌 어워드 — 경계 전/후 대조(독립 재계산) + 자격 invariant + 결정성 */
{
  // 독립 구현 (구현과 별개로 재작성 — 교차 검증)
  const valueFns = {
    avg: (r) => ((r.ab || 0) > 0 ? (r.h || 0) / r.ab : 0),
    hits: (r) => r.h || 0,
    hr: (r) => r.hr || 0,
    rbi: (r) => r.rbi || 0,
    runs: (r) => r.r || 0,
    sb: (r) => r.sb || 0,
    obp: (r) => ((r.pa || 0) > 0 ? ((r.h || 0) + (r.bb || 0)) / r.pa : 0),
    slg: (r) => { const ab = r.ab || 0; if (ab <= 0) return 0; const s = Math.max(0, (r.h || 0) - (r.d || 0) - (r.t || 0) - (r.hr || 0)); return (s + (r.d || 0) * 2 + (r.t || 0) * 3 + (r.hr || 0) * 4) / ab; },
    wins: (r) => r.w || 0,
    era: (r) => ((r.ip || 0) > 0 ? ((r.er || 0) * 9) / r.ip : 99),
    so: (r) => r.k || 0,
    sv: (r) => r.sv || 0,
    hld: (r) => r.hld || 0,
    wpct: (r) => ((r.w || 0) + (r.l || 0) > 0 ? (r.w || 0) / ((r.w || 0) + (r.l || 0)) : 0)
  };
  const specMeta = {
    avg: { type: "batter", rate: true }, hits: { type: "batter" }, hr: { type: "batter" }, rbi: { type: "batter" },
    runs: { type: "batter" }, sb: { type: "batter" }, obp: { type: "batter", rate: true }, slg: { type: "batter", rate: true },
    wins: { type: "pitcher" }, era: { type: "pitcher", rate: true, lower: true }, so: { type: "pitcher" },
    sv: { type: "pitcher" }, hld: { type: "pitcher" }, wpct: { type: "pitcher", rate: true }
  };

  const ctx3 = await quiet(() => GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false }));
  let remaining = 349;
  while (remaining > 0) {
    const step = Math.min(30, remaining);
    await quiet(() => GM.Setup.advanceDays(ctx3, step));
    remaining -= step;
  }

  // 경계 크로스(선수 변이) 전 스냅샷
  const snap = [];
  ctx3.kboTeams.forEach((t) => t.getAllPlayers().forEach((p) => {
    const rec = p.rec || {};
    if ((rec.g || 0) <= 0) return;
    let careerPa = 0;
    let careerIp = 0;
    (p.career || []).forEach((c) => {
      if (c && c.rec) {
        careerPa += Number(c.rec.pa) || 0;
        careerIp += Number(c.rec.ip) || 0;
      }
    });
    snap.push({
      id: p.id, name: p.name, type: p.type, origin: p.origin || "KBO", nationality: p.nationality || "KOR",
      kboSeasons: Number(p.kboSeasons) || 0, careerPa, careerIp, war: p.getWar(rec), rec: JSON.parse(JSON.stringify(rec))
    });
  }));
  const qualified = (x, meta) => (meta.type === "pitcher" ? (x.rec.ip || 0) >= 144 : (x.rec.pa || 0) >= 446);
  const cats = {};
  Object.keys(specMeta).forEach((k) => {
    const meta = specMeta[k];
    const pool = snap.filter((x) => x.type === meta.type && (!meta.rate || qualified(x, meta)));
    cats[k] = pool.slice().sort((a, b) => (meta.lower ? valueFns[k](a.rec) - valueFns[k](b.rec) : valueFns[k](b.rec) - valueFns[k](a.rec)));
  });
  const countKeys = ["hits", "hr", "rbi", "runs", "sb", "wins", "so", "sv", "hld"];
  const bestOf = (k) => {
    const top = cats[k][0] || null;
    if (!top) return null;
    const v = valueFns[k](top.rec);
    return !countKeys.includes(k) || v > 0 ? { id: top.id, name: top.name, value: +Number(v).toFixed(4) } : null;
  };
  const candIds = new Set();
  snap.forEach((x) => {
    if (qualified(x, specMeta.avg) || qualified(x, specMeta.wins)) candIds.add(x.id);
  });
  Object.keys(cats).forEach((k) => cats[k].slice(0, 10).forEach((x) => candIds.add(x.id)));
  const expMvp = snap.filter((x) => candIds.has(x.id)).sort((a, b) => b.war - a.war)[0] || null;
  const expRookie = snap
    .filter((x) => x.nationality === "KOR" && ["HS", "UNIV", "IND"].includes(x.origin) && x.kboSeasons <= 5 && x.careerPa <= 60 && x.careerIp <= 30)
    .sort((a, b) => b.war - a.war)[0] || null;

  // 경계 크로스 — finalize가 어워드 산정
  await quiet(() => GM.Setup.advanceDays(ctx3, 30));
  const hist = ctx3.awardsHistory || [];
  assert(hist.length === 1 && hist[0].year === 2025, `C7 경계 크로스 후 awardsHistory 1건(2025) — ${hist.length}`);
  const aw = hist[0] || {};
  assert(Object.keys(aw.titles || {}).length === 14, "C7 타이틀 14키");
  ["avg", "hr", "era", "sv"].forEach((k) => {
    const exp = bestOf(k);
    const got = aw.titles ? aw.titles[k] : null;
    assert(!!exp === !!got, `C7 ${k} 존재 여부`);
    if (exp && got) assert(got.playerId === exp.id && got.name === exp.name && got.value === exp.value, `C7 ${k} 일치(${got.name} ${got.value} vs ${exp.name} ${exp.value})`);
  });
  assert(!!expMvp === !!aw.mvp && (!expMvp || (aw.mvp.playerId === expMvp.id && aw.mvp.war === expMvp.war)), `C7 MVP ${aw.mvp && aw.mvp.name} vs ${expMvp && expMvp.name}`);
  assert(!!expRookie === !!aw.rookie && (!expRookie || aw.rookie.playerId === expRookie.id), `C7 신인왕 ${aw.rookie && aw.rookie.name} vs ${expRookie && expRookie.name}`);
  if (aw.rookie) {
    const w = snap.find((x) => x.id === aw.rookie.playerId);
    assert(w && w.nationality === "KOR" && w.origin !== "KBO" && w.kboSeasons <= 5 && w.careerPa <= 60 && w.careerIp <= 30, "C7 신인왕 자격 invariant");
  }
  const kboOriginYoung = snap.filter((x) => x.origin === "KBO" && x.nationality === "KOR" && x.kboSeasons <= 5 && x.careerPa <= 60 && x.careerIp <= 30);
  assert(!aw.rookie || !kboOriginYoung.some((x) => x.id === aw.rookie.playerId), `C7 KBO 원천 제외 비공허(대상 ${kboOriginYoung.length}명)`);
  const notice = GM.Legacy.buildAwardsNotice(ctx3, aw);
  assert(typeof notice === "string" && notice.includes("MVP") && notice.includes("2025"), `C7 소식 문구: ${notice}`);
  console.log(`  C7 어워드 — ${aw.year} MVP ${aw.mvp && aw.mvp.name} · 신인왕 ${aw.rookie && aw.rookie.name} · 타이틀 ${Object.values(aw.titles || {}).filter(Boolean).length}부문 (avg/hr/era/sv 독립 재계산 일치) OK`);

  // 결정성·rng 무접촉 — ctx1(시즌 중) 직접 호출 2회 동일 + 스파이 0회
  let rngCalls = 0;
  const origRandom = Math.random;
  Math.random = () => { rngCalls += 1; return origRandom(); };
  let e1, e2;
  try {
    e1 = GM.Legacy.computeSeasonAwards(ctx1);
    e2 = GM.Legacy.computeSeasonAwards(ctx1);
  } finally {
    Math.random = origRandom;
  }
  assert(rngCalls === 0, `C7 rng 무접촉(${rngCalls})`);
  assert(JSON.stringify(e1) === JSON.stringify(e2), "C7 결정성(2회 동일)");
  ctx1.awardsHistory = (ctx1.awardsHistory || []).filter((a) => !a || a.year !== (e1 && e1.year)); // 정리
  console.log("  C7 결정성·rng 무접촉 OK");
}
if (fails === 0) {
  console.log(`✅ 셀프체크 PASS — 검사 ${checks}건 전부 통과`);
  process.exit(0);
}
console.log(`❌ 셀프체크 FAIL — ${fails}/${checks}건 실패`);
process.exit(1);
