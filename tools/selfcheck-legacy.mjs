#!/usr/bin/env node
/**
 * 셀프체크 — T1 선수 서사·레거시 트랙 전용 회귀 하네스
 *   C1~C3: Legacy.careerTotals — career[].rec 합산 + 현재 rec가 전수에서 수동 합산과 일치하는지.
 *   C4:    archiveDepartures — 아카이브 정합(실제 이탈 선수만·필드 정확·캡·세이브 가드·rng 무접촉).
 *   C5:    buildRetirementNotice — 우선순위 4단 문구 형식.
 *   C6:    collectCareerRows — 현역+아카이브 통합 보드 정합.
 *   C7:    computeSeasonAwards — 경계 전/후 대조(독립 재계산)·자격 invariant·결정성·rng 무접촉.
 *   C8:    checkMilestones — 카탈로그 열거·주간 돌파(이번 주 획득분)·중복/캡·주당 선별·배선·결정성(rng 0).
 *
 * 사용: node tools/selfcheck-legacy.mjs   (exit 0 = 전 항목 일치)
 * 언제: gm-legacy.js·gm-schema.js(rec 구조)·gm-spring-camp.js(career 아카이브·은퇴)·gm-weekly-sim.js(주간 훅) 수정 시.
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

/* C8: 마일스톤 — 카탈로그 열거(15종)·주간 돌파 감지·중복/캡·주당 선별·배선·결정성 (rng 0) */
{
  console.log("■ C8 마일스톤");
  const L = GM.Legacy;
  if (typeof L.checkMilestones !== "function" || !Array.isArray(L.MILESTONE_CATALOG)) {
    assert(false, "C8 checkMilestones·MILESTONE_CATALOG 미배선");
  } else {
    // 카탈로그 — 열거 스펙: 안타 1000/2000 · 홈런 100~400 · 도루 300 · 승 50/100/150 · 세이브 100~300 · 탈삼진 1000/2000
    const want = { h: [1000, 2000], hr: [100, 200, 300, 400], sb: [300], w: [50, 100, 150], sv: [100, 200, 300], k: [1000, 2000] };
    assert(L.MILESTONE_CATALOG.length === 15, `C8 카탈로그 15종 — ${L.MILESTONE_CATALOG.length}`);
    Object.entries(want).forEach(([stat, ns]) => {
      const got = L.MILESTONE_CATALOG.filter((s) => s.stat === stat).map((s) => s.n).sort((a, b) => a - b);
      assert(JSON.stringify(got) === JSON.stringify(ns), `C8 ${stat} 임계 ${got}`);
    });
    const keys = new Set(L.MILESTONE_CATALOG.map((s) => s.key));
    assert(keys.size === 15, "C8 key 유일 15");
    assert(
      L.MILESTONE_CATALOG.every((s) => !!s.key && !!s.label && Number.isFinite(s.n) && (s.type === "batter" ? ["h", "hr", "sb"] : ["w", "sv", "k"]).includes(s.stat)),
      "C8 카탈로그 필드"
    );

    // 스크래치 팩토리 — 합성 선수(순수 객체: careerTotals가 인정하는 최소 형상)
    const mkBat = (id, name, teamId, careerH, recH, careerHr, recHr, war, age) => ({
      id, name, pos: "SS", type: "batter", age, nationality: "KOR", teamId,
      rec: { g: 5, pa: 20, ab: 18, h: recH, d: 0, t: 0, hr: recHr, bb: 2, k: 4, rbi: 0, r: 0, sb: 0, cs: 0, gidp: 0 },
      career: [{ year: 2026, war, rec: { g: 120, pa: 500, ab: 450, h: careerH, d: 0, t: 0, hr: careerHr, bb: 0, k: 0, rbi: 0, r: 0, sb: 0, cs: 0, gidp: 0 } }]
    });
    const mkScratch = (players, userTeamId = "TT") => ({
      userTeamId, currentYear: 2027, currentWeek: 10,
      kboTeams: [
        { id: "TT", name: "테스트 구단", getAllPlayers: () => players.filter((p) => p.teamId === "TT") },
        { id: "OO", name: "상대 구단", getAllPlayers: () => players.filter((p) => p.teamId === "OO") }
      ]
    });
    const boxBat = (playerId, h, hr, sb = 0) => ({ playerId, role: "batter", h, hr, sb });

    // A) 이번 주 획득분으로 돌파 → 1회 발화 + 재발화 0 (996+4=1000 · 이번 주 h 4)
    const pA = mkBat("m1", "이테스트", "TT", 996, 4, 39, 1, 0.1, 30);
    const sA = mkScratch([pA]);
    const repA = { matchResults: [{ homeBoxScore: [boxBat("m1", 4, 1)], awayBoxScore: [] }] };
    const rA = L.checkMilestones(sA, repA);
    assert(rA.fired.length === 1 && rA.fired[0].key === "hit1000" && rA.fired[0].playerId === "m1", `C8 A 돌파 1건 — ${rA.fired.map((x) => x.key)}`);
    assert(rA.notice === "[마일스톤] 우리 구단 이테스트(SS) — 통산 1000안타 돌파", `C8 A 메아리 문구 — ${rA.notice}`);
    assert(sA.milestoneHistory.length === 1, "C8 A 이력 1건");
    const rA2 = L.checkMilestones(sA, repA);
    assert(rA2.fired.length === 0 && sA.milestoneHistory.length === 1, "C8 A 재발화 0(중복 차단)");

    // B) 이미 지나간 임계(+이번 주 획득은 다음 구간) → 미발화 (기능 도입 전 누적분 대량 발화 방지)
    const pB = mkBat("m2", "박구세", "TT", 1100, 0, 0, 0, 0.1, 30);
    const sB = mkScratch([pB]);
    const rB = L.checkMilestones(sB, { matchResults: [{ homeBoxScore: [boxBat("m2", 1, 0)], awayBoxScore: [] }] });
    assert(rB.fired.length === 0 && rB.notice === null, "C8 B 지나간 임계 → 미발화");

    // C) 투수 3중 돌파 + 최고 임계 선별 (w 49+1 · sv 99+1 · k 999+1, 유저 구단)
    const pC = {
      id: "m3", name: "최투수", pos: "CP", type: "pitcher", age: 31, nationality: "KOR", teamId: "TT",
      rec: { g: 2, gs: 0, ip: 10, er: 0, k: 1, bb: 0, h: 0, hr: 0, w: 1, l: 0, sv: 1, hld: 0, maxV: 0 },
      career: [{ year: 2026, war: 0.2, rec: { g: 100, gs: 0, ip: 900, er: 0, k: 999, bb: 0, h: 0, hr: 0, w: 49, l: 0, sv: 99, hld: 0, maxV: 0 } }]
    };
    const sC = mkScratch([pC]);
    const rC = L.checkMilestones(sC, {
      matchResults: [{ homeBoxScore: [], awayBoxScore: [{ playerId: "m3", role: "pitcher", k: 1, decision: "W" }, { playerId: "m3", role: "pitcher", k: 0, decision: "SV" }] }]
    });
    assert(rC.fired.map((x) => x.key).join(",") === "win50,sv100,k1000", `C8 C 투수 3중 돌파 — ${rC.fired.map((x) => x.key)}`);
    assert(rC.notice.includes("우리 구단") && rC.notice.includes("1000탈삼진") && rC.notice.includes("외 2명"), `C8 C 최고 임계 선별 — ${rC.notice}`);

    // D) 주당 선별 — 타 구단이 더 높은 임계여도 유저 구단 우선
    const pD1 = mkBat("m4", "김유저", "TT", 0, 0, 99, 1, 0.1, 30);   // hr 99+1=100 → hr100
    const pD2 = mkBat("m5", "이타팀", "OO", 1999, 1, 0, 0, 0.1, 30); // 안타 1999+1=2000 → hit2000
    const sD = mkScratch([pD1, pD2]);
    const rD = L.checkMilestones(sD, { matchResults: [{ homeBoxScore: [boxBat("m4", 0, 1)], awayBoxScore: [boxBat("m5", 1, 0)] }] });
    assert(rD.fired.length === 2, `C8 D 2건 동시 — ${rD.fired.length}`);
    assert(rD.notice.includes("우리 구단") && rD.notice.includes("김유저") && rD.notice.includes("100홈런") && rD.notice.includes("외 1명"), `C8 D 유저 구단 우선 — ${rD.notice}`);

    // E) 이력 캡 500 — 최고참 제거·신규 유지
    const pE = mkBat("m6", "조캡", "TT", 999, 1, 0, 0, 0.1, 30);
    const sE = mkScratch([pE]);
    sE.milestoneHistory = Array.from({ length: 500 }, (_, i) => ({ playerId: "x" + i, key: "k" }));
    const rE = L.checkMilestones(sE, { matchResults: [{ homeBoxScore: [boxBat("m6", 1, 0)], awayBoxScore: [] }] });
    assert(rE.fired.length === 1 && sE.milestoneHistory.length === 500, `C8 E 캡 500 — ${sE.milestoneHistory.length}`);
    assert(sE.milestoneHistory[0].playerId === "x1" && sE.milestoneHistory[499].playerId === "m6", "C8 E 최고참 제거·신규 유지");
    assert(sE.milestoneHistory[499].year === 2027 && sE.milestoneHistory[499].n === 1000 && sE.milestoneHistory[499].pos === "SS", "C8 E 이력 필드(year/n/pos)");

    // F) rng 무접촉 + 결정성
    let rngCalls8 = 0;
    const origRandom8 = Math.random;
    Math.random = () => { rngCalls8 += 1; return origRandom8(); };
    let r1_8, r2_8;
    try {
      r1_8 = L.checkMilestones(mkScratch([mkBat("m7", "한결정", "TT", 996, 4, 0, 0, 0.1, 30)]), { matchResults: [{ homeBoxScore: [boxBat("m7", 4, 0)], awayBoxScore: [] }] });
      r2_8 = L.checkMilestones(mkScratch([mkBat("m7", "한결정", "TT", 996, 4, 0, 0, 0.1, 30)]), { matchResults: [{ homeBoxScore: [boxBat("m7", 4, 0)], awayBoxScore: [] }] });
    } finally {
      Math.random = origRandom8;
    }
    assert(rngCalls8 === 0, `C8 F rng 무접촉(${rngCalls8})`);
    assert(JSON.stringify(r1_8) === JSON.stringify(r2_8), "C8 F 결정성(2회 동일)");

    // G) 실경로 배선 — advanceDays → advanceOneWeek → summary.milestoneNotice (신규 컨텍스트는 1/1 시작 → 정규시즌 진입 후 주간 호출 · advanceDays는 1회 30일 상한 → 청킹)
    let weeklyRes = null;
    let remaining8 = 110;
    while (remaining8 > 0) {
      const step = Math.min(30, remaining8);
      const r = await quiet(() => GM.Setup.advanceDays(ctx0, step));
      if (r.latestWeeklyReport) weeklyRes = r.latestWeeklyReport;
      remaining8 -= step;
    }
    assert(!!(weeklyRes && Object.prototype.hasOwnProperty.call(weeklyRes, "milestoneNotice")), "C8 G advanceOneWeek → milestoneNotice 배선");

    // H) 실데이터 감지 — 4시즌 누적 이력 정합 + 실제 선수 1명 주입 돌파
    const mh = ctx2.milestoneHistory || [];
    assert(Array.isArray(mh), "C8 H milestoneHistory 가드(배열)");
    const mhSeen = new Set();
    mh.forEach((e) => {
      const k = `${e.playerId}:${e.key}`;
      assert(!mhSeen.has(k), `C8 H 중복 없음 ${k}`);
      mhSeen.add(k);
      assert(Number.isFinite(e.n) && e.n > 0 && !!e.label && e.year >= 2025 && typeof e.name === "string" && !!e.pos, `C8 H 이력 필드 ${k}`);
    });
    const alreadyHit = new Set(mh.map((e) => `${e.playerId}:hit1000`));
    const cand = allPlayers(ctx2).find((p) => {
      if (p.type !== "batter" || alreadyHit.has(`${p.id}:hit1000`)) return false;
      const h = GM.Legacy.careerTotals(p).bat.h;
      return h > 0 && h < 1000;
    });
    if (cand) {
      const cur = GM.Legacy.careerTotals(cand).bat.h;
      const last = cand.career[cand.career.length - 1];
      last.rec.h = (last.rec.h || 0) + (1000 - cur); // 통산 안타를 1000으로 맞추고 이번 주 h 1 부여
      const inj = GM.Legacy.checkMilestones(ctx2, { matchResults: [{ homeBoxScore: [{ playerId: cand.id, role: "batter", h: 1, hr: 0, sb: 0 }], awayBoxScore: [] }] });
      assert(inj.fired.some((x) => x.playerId === cand.id && x.key === "hit1000"), `C8 H 실데이터 돌파 감지 — ${cand.name}`);
      assert(!!inj.notice && inj.notice.includes(cand.name), `C8 H 실데이터 메아리 — ${inj.notice}`);
    } else {
      assert(false, "C8 H 주입 대상(통산 안타 1~999·미발화) 발견 실패");
    }
    console.log(`  C8 마일스톤 — 열거 15종·주간 돌파·중복/캡·선별 OK (4시즌 실경로 누적 ${mh.length}건)`);
  }
}

if (fails === 0) {
  console.log(`✅ 셀프체크 PASS — 검사 ${checks}건 전부 통과`);
  process.exit(0);
}
console.log(`❌ 셀프체크 FAIL — ${fails}/${checks}건 실패`);
process.exit(1);
