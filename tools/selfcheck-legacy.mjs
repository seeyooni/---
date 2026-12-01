#!/usr/bin/env node
/**
 * 셀프체크 — T1 선수 서사·레거시 트랙 전용 회귀 하네스
 *   C1~C3: Legacy.careerTotals — career[].rec 합산 + 현재 rec가 전수에서 수동 합산과 일치하는지.
 *   C4:    archiveDepartures — 아카이브 정합(실제 이탈 선수만·필드 정확·캡·세이브 가드·rng 무접촉).
 *   C5:    buildRetirementNotice — 우선순위 4단 문구 형식.
 *   C6:    collectCareerRows — 현역+아카이브 통합 보드 정합.
 *   C7:    computeSeasonAwards — 경계 전/후 대조(독립 재계산)·자격 invariant·결정성·rng 무접촉.
 *   C8:    checkMilestones — 카탈로그 열거·주간 돌파(이번 주 획득분)·중복/캡·주당 선별·배선·결정성(rng 0).
 *   C9:    maybeRenamePlayers — 조건(내국인·26세+·지난 시즌 WAR<0.5·1회)·확률·상한·성 유지·금지어 회피·결정성 + 실경로(finalize).
 *   C10:   rec.fldInn 수비 이닝 추적 — 주간 박스 독립 재계산 대조·투수/DH 제외·아카이브 동승.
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
  if (name.startsWith("gm-ui")) continue;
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
let ctx3 = null; // C7에서 생성(2026 크로스) → C9(개명 실경로)에서 재사용
let snap7 = null; // C7의 경계 전 스냅샷(rec clone) → C11(골든글러브 독립 재계산)에서 재사용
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

  ctx3 = await quiet(() => GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false }));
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
      id: p.id, name: p.name, pos: p.pos, type: p.type, origin: p.origin || "KBO", nationality: p.nationality || "KOR",
      kboSeasons: Number(p.kboSeasons) || 0, careerPa, careerIp, war: p.getWar(rec),
      def: (p.st && p.st.defense) || 50, ctrl: (p.st && p.st.control) || 50,
      rec: JSON.parse(JSON.stringify(rec))
    });
  }));
  snap7 = snap; // 경계 전 스냅샷 → C11·C12 독립 재계산용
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

    // G2) 실경로 발화 단언 — 실제 주간 시뮬(박스스코어) + 실제 훅으로 임계 돌파 1건 이상 (박스 필드 드리프트·훅 무력화 회귀 감지)
    const injectG2 = allPlayers(ctx0)
      .filter((p) => p.type === "batter")
      .sort((a, b) => (b.rec.h || 0) - (a.rec.h || 0))
      .slice(0, 3); // 상위 3명 주입 — 한 주 내 안타 1개 이상 확률 사실상 1
    injectG2.forEach((p) => {
      const cur = GM.Legacy.careerTotals(p).bat.h;
      p.rec.h = (p.rec.h || 0) + (999 - cur);
    });
    const mhBeforeG2 = (ctx0.milestoneHistory || []).length;
    const weekG2 = await quiet(() => GM.advanceOneWeek(ctx0, { autoRunDraft: false }));
    const newG2 = (ctx0.milestoneHistory || []).slice(mhBeforeG2);
    const injIdsG2 = new Set(injectG2.map((p) => p.id));
    assert(newG2.length >= 1 && newG2.some((e) => injIdsG2.has(e.playerId) && e.key === "hit1000"), `C8 G2 실경로 돌파 발화 — ${newG2.length}건`);
    assert(!!weekG2 && typeof weekG2.milestoneNotice === "string" && weekG2.milestoneNotice.includes("[마일스톤]"), `C8 G2 실경로 메아리 — ${weekG2 && weekG2.milestoneNotice}`);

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

/* C9: 개명 — 조건(내국인·26세+·지난 시즌 WAR<0.5)·확률·상한·성 유지·금지어 회피·1회 제한·결정성 (rng 주입) + 실경로(finalize) */
{
  console.log("■ C9 개명");
  const L = GM.Legacy;
  if (typeof L.maybeRenamePlayers !== "function" || !(GM.EXCLUDED_NAMES instanceof Set)) {
    assert(false, "C9 maybeRenamePlayers·EXCLUDED_NAMES 미배선");
  } else {
    const lcg = (seed) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    // 동명이인 순번(김민준53) 제거 후 성 분해 — 구현과 동일 규칙
    const surnameOf = (s) => {
      const b = String(s).replace(/[0-9]+$/, "");
      return b.length >= 3 ? b.slice(0, b.length - 2) : b.slice(0, 1);
    };
    const mkP9 = (id, name, opts = {}) => ({
      id, name, pos: opts.pos || "SS", type: "batter", age: opts.age != null ? opts.age : 27,
      nationality: opts.nat || "KOR", teamId: opts.teamId || "TT", rec: {},
      career: opts.noCareer ? [] : [{ year: 2026, war: opts.war != null ? opts.war : 0.1, rec: {} }]
    });
    const mkCtx9 = (players, year = 2026) => ({
      userTeamId: "TT", currentYear: year,
      kboTeams: [{ id: "TT", name: "테스트 구단", getAllPlayers: () => players }]
    });
    const origGen9 = GM.genKoreanName;

    // A) 발화 3명 상한 — 성 유지·renamedFrom·이력·비대상(25세·외국인·WAR≥0.5) 불변
    const listA = [
      mkP9("r1", "이민호"),
      mkP9("r2", "박철수", { age: 25 }),
      mkP9("r3", "제임스", { nat: "USA", age: 30 }),
      mkP9("r4", "최건호", { age: 32, war: 1.2 }),
      mkP9("r5", "한상우", { war: 0.49 }),
      mkP9("r6", "오재원", { noCareer: true })
    ];
    const cA = mkCtx9(listA);
    GM.genKoreanName = () => "박준서";
    let firedA;
    try { firedA = L.maybeRenamePlayers(cA, () => 0.01); } finally { GM.genKoreanName = origGen9; }
    assert(firedA.length === 3, `C9 A 상한 3명 — ${firedA.length}`);
    assert(listA[0].name === "이준서" && listA[0].renamedFrom === "이민호", `C9 A 성 유지·개명 — ${listA[0].name}`);
    assert(listA[1].name === "박철수" && !listA[1].renamedFrom, "C9 A 25세 불변");
    assert(listA[2].name === "제임스" && !listA[2].renamedFrom, "C9 A 외국인 불변");
    assert(listA[3].name === "최건호" && !listA[3].renamedFrom, "C9 A WAR≥0.5 불변");
    assert(listA[4].name === "한준서" && listA[4].renamedFrom === "한상우", "C9 A WAR<0.5 경계 발화");
    assert(listA[5].name === "오준서" && listA[5].renamedFrom === "오재원", "C9 A career 없음(WAR 0) 발화");
    assert(cA.renameHistory.length === 3 && cA.renameHistory.every((e) => e.year === 2026 && !!e.oldName && !!e.newName && !!e.teamName), "C9 A 이력 3건 필드");
    assert(cA.renameHistory[0].playerId === "r1" && cA.renameHistory[0].pos === "SS" && cA.renameHistory[0].teamId === "TT", "C9 A 이력 내용");

    // B) 캡 초과 대상 — 먼저 만난 3명만
    const listB = Array.from({ length: 5 }, (_, i) => mkP9("b" + i, "김테스트" + i));
    const cB = mkCtx9(listB);
    GM.genKoreanName = () => "박준서";
    let firedB;
    try { firedB = L.maybeRenamePlayers(cB, () => 0.01); } finally { GM.genKoreanName = origGen9; }
    assert(firedB.length === 3 && firedB.map((e) => e.playerId).join(",") === "b0,b1,b2", `C9 B 스캔 순 3명 — ${firedB.map((e) => e.playerId)}`);
    assert(!listB[3].renamedFrom && !listB[4].renamedFrom, "C9 B b3·b4 불변");

    // C) 5% 게이트 — 0.9는 미발화 · 0.049는 발화
    const cC1 = mkCtx9([mkP9("c1", "강민수")]);
    GM.genKoreanName = () => "박준서";
    let firedC1, firedC2;
    try {
      firedC1 = L.maybeRenamePlayers(cC1, () => 0.9);
      firedC2 = L.maybeRenamePlayers(mkCtx9([mkP9("c2", "강민수")]), () => 0.049);
    } finally { GM.genKoreanName = origGen9; }
    assert(firedC1.length === 0 && !cC1.renameHistory.length, "C9 C 5% 미달(0.9) 무발화");
    assert(firedC2.length === 1, `C9 C 5% 통과(0.049) 발화 — ${firedC2.length}`);

    // D) 금지어 회피 — 금지명 1회 후 재시도 성공 / 전부 금지명이면 8회 후 포기
    const d1 = mkP9("d1", "이민수");
    const cD1 = mkCtx9([d1]);
    let callsD = 0;
    GM.genKoreanName = () => (callsD++ === 0 ? "이승엽" : "이강민"); // 이승엽=EXCLUDED_NAMES
    let firedD1;
    try { firedD1 = L.maybeRenamePlayers(cD1, () => 0.01); } finally { GM.genKoreanName = origGen9; }
    assert(firedD1.length === 1 && d1.name === "이강민" && callsD === 2, `C9 D 금지어 회피 재시도 — ${d1.name} (호출 ${callsD})`);
    const d2 = mkP9("d2", "이민수");
    const cD2 = mkCtx9([d2]);
    let callsD2 = 0;
    GM.genKoreanName = () => { callsD2++; return "이승엽"; };
    let firedD2;
    try { firedD2 = L.maybeRenamePlayers(cD2, () => 0.01); } finally { GM.genKoreanName = origGen9; }
    assert(firedD2.length === 0 && d2.name === "이민수" && !d2.renamedFrom && callsD2 === 8, `C9 D 전부 금지명 8회 후 포기 — 호출 ${callsD2}`);

    // E) 외자(2자) 대응 — 성 1음절 유지 · 동일명 후보는 재시도
    const e1 = mkP9("e1", "김호");
    const cE1 = mkCtx9([e1]);
    GM.genKoreanName = () => "박훈";
    let firedE1;
    try { firedE1 = L.maybeRenamePlayers(cE1, () => 0.01); } finally { GM.genKoreanName = origGen9; }
    assert(firedE1.length === 1 && e1.name === "김훈" && e1.renamedFrom === "김호", `C9 E 외자 — ${e1.name}`);
    const e2 = mkP9("e2", "김호");
    const cE2 = mkCtx9([e2]);
    let callsE = 0;
    GM.genKoreanName = () => (callsE++ === 0 ? "이호" : "박훈"); // 첫 후보 → 김호(동일) → 재시도
    let firedE2;
    try { firedE2 = L.maybeRenamePlayers(cE2, () => 0.01); } finally { GM.genKoreanName = origGen9; }
    assert(firedE2.length === 1 && e2.name === "김훈" && callsE === 2, `C9 E 동일명 재시도 — ${e2.name}`);
    // E2) 같은 구단 동명이인 순번(김민준53, gm-setup 초기 세팅) — 순번 제거 후 성 유지
    const e3 = mkP9("e3", "김민준53");
    const cE3 = mkCtx9([e3]);
    GM.genKoreanName = () => "박철수";
    let firedE3;
    try { firedE3 = L.maybeRenamePlayers(cE3, () => 0.01); } finally { GM.genKoreanName = origGen9; }
    assert(firedE3.length === 1 && e3.name === "김철수" && e3.renamedFrom === "김민준53", `C9 E2 동명이인 순번 — ${e3.name}`);

    // F) 1회 제한 — 이미 개명한 선수는 재발화 0
    GM.genKoreanName = () => "박준서";
    let firedF;
    try { firedF = L.maybeRenamePlayers(cA, () => 0.01); } finally { GM.genKoreanName = origGen9; }
    assert(firedF.length === 0 && listA[0].name === "이준서" && cA.renameHistory.length === 3, "C9 F 재발화 0(1회 제한)");

    // G) 결정성 — 동일 시드 2회 동일 (실제 genKoreanName·성 유지·금지어 회피 전수)
    const mkReal9 = (seed) => {
      const players = [
        mkP9("g1", "권도현"), mkP9("g2", "백승호"), mkP9("g3", "문태양", { age: 33 }), mkP9("g4", "서강준", { age: 28 }),
        mkP9("g5", "임재선"), mkP9("g6", "노진욱", { age: 31 }), mkP9("g7", "하성민"), mkP9("g8", "전우빈", { age: 29 }),
        mkP9("g9", "윤태호"), mkP9("g10", "장시환", { age: 35 }), mkP9("g11", "조현우"), mkP9("g12", "강백호", { age: 26 })
      ];
      const c = mkCtx9(players);
      const fired = L.maybeRenamePlayers(c, lcg(seed));
      return { fired, hist: c.renameHistory, names: players.map((p) => p.name + "/" + (p.renamedFrom || "-")) };
    };
    const g1 = mkReal9(7);
    const g2 = mkReal9(7);
    assert(JSON.stringify(g1) === JSON.stringify(g2), `C9 G 결정성 — ${JSON.stringify(g1.names)}`);
    assert(g1.hist.length >= 1 && g1.hist.length <= 3, `C9 G 시드 7 발화 1~3 — ${g1.hist.length}`);
    assert(g1.hist.every((e) => surnameOf(e.oldName) === surnameOf(e.newName)), "C9 G 실생성 성 유지");
    assert(g1.hist.every((e) => !GM.EXCLUDED_NAMES.has(e.newName)), "C9 G 실생성 금지어 회피");

    // H) 실경로 — ctx3(2026 시즌 진행분)에 finalize 직접 호출(rng 주입) → 실제 선수 개명
    let remaining9 = 300;
    while (remaining9 > 0) {
      const step = Math.min(30, remaining9);
      await quiet(() => GM.Setup.advanceDays(ctx3, step));
      remaining9 -= step;
    }
    // C7의 연말 크로스(finalize, Math.random)에서 이미 실경로 발화분이 있다 — 그 몫과 이번 직접 호출 몫을 나눠 검증
    const beforeH = (ctx3.renameHistory || []).length;
    const yearBefore = ctx3.currentYear;
    await quiet(() => GM.SpringCamp.finalizeOffseasonAndStartSeason(ctx3, { rng: lcg(42), preserveCalendarDate: true }));
    const allRh = ctx3.renameHistory || [];
    const rh = allRh.slice(beforeH);
    assert(beforeH >= 1 && beforeH <= 3, `C9 H 연말 크로스(실경로) 발화 1~3 — ${beforeH}`);
    assert(rh.length >= 1 && rh.length <= 3, `C9 H 직접 finalize(rng 시드) 발화 1~3 — ${rh.length}`);
    rh.forEach((e) => assert(e.year === yearBefore, `C9 H ${e.newName} 발화 연도 ${e.year}`));
    const rosterMap9 = new Map();
    ctx3.kboTeams.forEach((t) => t.getAllPlayers().forEach((p) => rosterMap9.set(p.id, p)));
    allRh.forEach((e) => {
      assert(e.oldName !== e.newName && surnameOf(e.oldName) === surnameOf(e.newName), `C9 H ${e.oldName}→${e.newName} 성 유지`);
      assert(!GM.EXCLUDED_NAMES.has(e.newName), `C9 H ${e.newName} 금지어 아님`);
      const p = rosterMap9.get(e.playerId);
      if (p) {
        assert(p.name === e.newName && p.renamedFrom === e.oldName && (p.nationality || "KOR") === "KOR" && p.age >= 26, `C9 H ${e.newName} 실선수 반영·조건`);
        const c = (p.career || []).find((x) => x && x.year === e.year);
        assert(!!c && Number(c.war) < 0.5, `C9 H ${e.newName} ${e.year} 시즌 WAR<0.5 — ${c && c.war}`);
      } else {
        // 이탈자 — 1군 실적 보유분만 아카이브된다(조각 2 규칙). 보관돼 있다면 이름은 개명 후 이름이어야 한다.
        const arch = (ctx3.retiredArchive || []).find((x) => x && x.id === e.playerId);
        assert(!arch || arch.name === e.newName, `C9 H ${e.newName} 이탈자 아카이브 이름 정합`);
      }
    });
    console.log(`  C9 H 실경로 — 크로스 ${beforeH}명 + finalize(rng 시드) ${rh.length}명 (${allRh.map((e) => e.oldName + "→" + e.newName).join(", ")})`);
    console.log(`  C9 개명 — 조건·확률·상한·성 유지·금지어 회피·1회 제한·결정성 OK`);
  }
}

/* C10: 수비 이닝 추적 — rec.fldInn (주간 박스 독립 재계산 대조·투수/DH 제외·아카이브 동승) */
{
  console.log("■ C10 수비 이닝 추적");
  if (typeof GM.advanceOneWeek !== "function") {
    assert(false, "C10 advanceOneWeek 미배선");
  } else {
    const snapFld = new Map();
    allPlayers(ctx1).forEach((p) => snapFld.set(p.id, JSON.parse(JSON.stringify(p.rec.fldInn || {}))));
    const wk = await quiet(() => GM.advanceOneWeek(ctx1, { autoRunDraft: false }));
    const boxes = (wk && wk.kbo && wk.kbo.matchResults) || [];
    assert(boxes.length > 0, `C10 주간 박스 ${boxes.length}경기 > 0`);
    // 독립 재계산 — 리포트 이닝 배열(공격 반이닝) 길이로 팀 수비 이닝, 박스(pos≠DH)로 대상
    const expected = new Map();
    boxes.forEach((m) => {
      const homeDef = m.innings && Array.isArray(m.innings.away) ? m.innings.away.length : 0;
      const awayDef = m.innings && Array.isArray(m.innings.home) ? m.innings.home.length : 0;
      const add = (box, defInn) => {
        if (!Array.isArray(box)) return;
        box.forEach((b) => {
          if (!b || b.role !== "batter" || !b.playerId || b.pos === "DH") return;
          const cur = expected.get(b.playerId) || {};
          cur[b.pos] = (cur[b.pos] || 0) + defInn;
          expected.set(b.playerId, cur);
        });
      };
      add(m.homeBoxScore, homeDef);
      add(m.awayBoxScore, awayDef);
    });
    let checked = 0;
    let mismatches = 0;
    let sampleBad = "";
    allPlayers(ctx1).forEach((p) => {
      const before = snapFld.get(p.id) || {};
      const now = p.rec.fldInn || {};
      const exp = expected.get(p.id) || {};
      new Set([...Object.keys(before), ...Object.keys(now), ...Object.keys(exp)]).forEach((k) => {
        const b0 = Number(before[k] || 0);
        const n0 = Number(now[k] || 0);
        const e0 = Number(exp[k] || 0);
        checked += 1;
        if (n0 !== b0 + e0) {
          mismatches += 1;
          if (!sampleBad) sampleBad = `${p.name} ${k}: ${n0} ≠ ${b0}+${e0}`;
        }
      });
    });
    assert(mismatches === 0, `C10 델타 불일치 ${mismatches}/${checked} — ${sampleBad}`);
    assert(checked >= 50, `C10 검사 키 ${checked} ≥ 50`);
    let maxVal = 0;
    allPlayers(ctx1).forEach((p) => Object.values(p.rec.fldInn || {}).forEach((v) => { if (v > maxVal) maxVal = v; }));
    const maxGames10 = Math.max(...ctx1.kboTeams.map((t) => (t.record.w || 0) + (t.record.l || 0) + (t.record.d || 0)));
    assert(Number.isFinite(maxVal) && maxVal <= 12 * maxGames10, `C10 시즌 fldInn 최대 ${maxVal} ≤ 12×팀 경기 ${maxGames10}`);
    const pitchersWithFld = allPlayers(ctx1).filter((p) => p.type === "pitcher" && p.rec.fldInn);
    assert(pitchersWithFld.length === 0, `C10 투수 fldInn ${pitchersWithFld.length}건 = 0`);
    allPlayers(ctx1)
      .filter((p) => p.rec.fldInn && Object.keys(p.rec.fldInn).length)
      .slice(0, 3)
      .forEach((p) => compareTotals(p, GM.Legacy.careerTotals(p), `C10 회귀 ${p.name}`));
    const archFld = allPlayers(ctx2).find((p) => (p.career || []).some((c) => c && c.rec && c.rec.fldInn && Object.keys(c.rec.fldInn).length));
    assert(!!archFld, "C10 career 아카이브 fldInn 동승 표본");
    console.log(`  C10 수비 이닝 — 주간 델타 ${checked}키 전수 일치 · 최대 ${maxVal} · 투수 0 · 아카이브 동승 OK`);
  }
}

/* C11: 골든글러브 — C7 경계 전 스냅샷 독립 재계산 대조·자격 invariant·결정성(rng 0) */
{
  console.log("■ C11 골든글러브");
  const L = GM.Legacy;
  if (typeof L.computeGoldenGlove !== "function" || !snap7) {
    assert(false, "C11 computeGoldenGlove·snap7 미배선");
  } else {
    const hist = ctx3.awardsHistory || [];
    const aw25 = hist.find((a) => a && a.year === 2025) || null;
    assert(!!(aw25 && aw25.goldGlove), "C11 2025 엔트리 goldGlove 존재");
    const gg = (aw25 && aw25.goldGlove) || {};
    const POS11 = ["P", "C", "1B", "2B", "3B", "SS", "LF", "CF", "RF", "DH"];
    assert(POS11.every((k) => k in gg), `C11 부문 10키 — ${Object.keys(gg).join(",")}`);

    // 독립 재계산 — 스냅샷(rec clone·war·pos) + 타이틀 홀더 예외 replica + 수상자 중복 배제(부문 순서 고정)
    const th = new Set();
    Object.values((aw25 && aw25.titles) || {}).forEach((t) => { if (t) th.add(t.playerId); });
    const picked = new Set();
    const exp = {};
    const P_QUAL = (r) => ((r.ip || 0) >= 144 || (r.w || 0) >= 10 || (r.sv || 0) >= 30 || (r.hld || 0) >= 30);
    POS11.forEach((pos) => {
      let pool;
      if (pos === "P") pool = snap7.filter((x) => x.type === "pitcher" && (P_QUAL(x.rec) || th.has(x.id)));
      else if (pos === "DH") pool = snap7.filter((x) => x.type !== "pitcher" && x.pos === "DH" && ((x.rec.pa || 0) >= 297 || th.has(x.id)));
      else pool = snap7.filter((x) => x.type !== "pitcher" && (((x.rec.fldInn && (x.rec.fldInn[pos] || 0)) >= 720) || (th.has(x.id) && x.pos === pos)));
      const best = pool.filter((x) => !picked.has(x.id)).sort((a, b) => b.war - a.war)[0] || null;
      exp[pos] = best ? { id: best.id, war: best.war, name: best.name } : null;
      if (best) picked.add(best.id);
    });
    let mism11 = 0;
    let firstBad11 = "";
    POS11.forEach((pos) => {
      const e = exp[pos];
      const g = gg[pos] || null;
      const ok = !!e === !!g && (!e || (g.playerId === e.id && g.war === e.war && g.pos === pos));
      if (!ok) {
        mism11 += 1;
        if (!firstBad11) firstBad11 = `${pos}: ${g && g.name} vs ${e && e.name}`;
      }
    });
    assert(mism11 === 0, `C11 독립 재계산 불일치 ${mism11}/10 — ${firstBad11}`);
    const filled11 = POS11.filter((k) => gg[k]).length;
    assert(filled11 >= 5, `C11 수상 부문 ${filled11}/10 ≥ 5`);
    // 자격 invariant — 필드 부문 수상자는 720이닝 또는 타이틀 홀더
    POS11.forEach((pos) => {
      const g = gg[pos];
      if (!g || pos === "P" || pos === "DH") return;
      const s = snap7.find((x) => x.id === g.playerId);
      assert(!!s && ((s.rec.fldInn && (s.rec.fldInn[pos] || 0) >= 720) || th.has(s.id)), `C11 ${pos} ${g.name} 자격(720이닝∪타이틀)`);
    });
    const aw26 = hist.find((a) => a && a.year === 2026) || null;
    assert(!!(aw26 && aw26.goldGlove), "C11 2026 엔트리 goldGlove 존재");
    const nt11 = L.buildAwardsNotice(ctx3, aw25);
    assert(typeof nt11 === "string" && nt11.includes("골든글러브") && nt11.includes("MVP"), `C11 메아리 병기 — ${nt11}`);
    // 결정성·rng 0 — ctx1(시즌 중) 직접 호출 2회 동일 + 스파이 0회
    let rngCalls11 = 0;
    const origR11 = Math.random;
    Math.random = () => { rngCalls11 += 1; return origR11(); };
    let g1_11, g2_11;
    try {
      g1_11 = L.computeGoldenGlove(ctx1);
      g2_11 = L.computeGoldenGlove(ctx1);
    } finally {
      Math.random = origR11;
    }
    assert(rngCalls11 === 0, `C11 rng 무접촉(${rngCalls11})`);
    assert(JSON.stringify(g1_11) === JSON.stringify(g2_11), "C11 결정성(2회 동일)");
    console.log(`  C11 골든글러브 — 2025 수상 ${filled11}/10부문(독립 재계산 일치·부문 ${POS11.filter((k) => gg[k]).join("/")}) · 2026 존재 · 메아리 병기 · rng 0 OK`);
  }
}

/* C12: KBO 수비상 — 스냅샷 독립 재계산·자격 invariant(유틸 540+3×50)·결정성(rng 0) */
{
  console.log("■ C12 KBO 수비상");
  const L = GM.Legacy;
  if (typeof L.computeDefenseAward !== "function" || !snap7) {
    assert(false, "C12 computeDefenseAward·snap7 미배선");
  } else {
    const hist = ctx3.awardsHistory || [];
    const aw25 = hist.find((a) => a && a.year === 2025) || null;
    assert(!!(aw25 && aw25.defenseAward), "C12 2025 엔트리 defenseAward 존재");
    const da = (aw25 && aw25.defenseAward) || {};
    const POS12 = ["P", "C", "1B", "2B", "3B", "SS", "LF", "CF", "RF", "UTIL"];
    assert(POS12.every((k) => k in da), `C12 부문 10키 — ${Object.keys(da).join(",")}`);

    // 독립 재계산 — 자격 → 중복 배제 → 부문 최다 이닝 정규화 → 0.75×수비 능력치 + 0.25×정규화
    const picked12 = new Set();
    const exp12 = {};
    POS12.forEach((pos) => {
      let pool;
      if (pos === "P") pool = snap7.filter((x) => x.type === "pitcher" && (x.rec.ip || 0) >= 48).map((x) => ({ id: x.id, inn: x.rec.ip || 0, def: x.ctrl }));
      else if (pos === "UTIL") pool = snap7
        .filter((x) => {
          if (x.type === "pitcher") return false;
          const vals = Object.values(x.rec.fldInn || {});
          return vals.reduce((s, v) => s + v, 0) >= 540 && vals.filter((v) => v >= 50).length >= 3;
        })
        .map((x) => { const vals = Object.values(x.rec.fldInn || {}); return { id: x.id, inn: vals.reduce((s, v) => s + v, 0), def: x.def }; });
      else if (pos === "C") pool = snap7.filter((x) => x.type !== "pitcher" && ((x.rec.fldInn && x.rec.fldInn.C) || 0) >= 648).map((x) => ({ id: x.id, inn: x.rec.fldInn.C, def: x.def }));
      else pool = snap7.filter((x) => x.type !== "pitcher" && ((x.rec.fldInn && x.rec.fldInn[pos]) || 0) >= 720).map((x) => ({ id: x.id, inn: x.rec.fldInn[pos], def: x.def }));
      pool = pool.filter((x) => !picked12.has(x.id));
      const maxInn = pool.reduce((m, x) => Math.max(m, x.inn), 0);
      pool.forEach((x) => { x.score = 0.75 * x.def + 0.25 * (maxInn > 0 ? (x.inn / maxInn) * 100 : 0); });
      const best = pool.slice().sort((a, b) => b.score - a.score || b.inn - a.inn || String(a.id).localeCompare(String(b.id)))[0] || null;
      exp12[pos] = best ? { id: best.id, score: +best.score.toFixed(1), inn: best.inn } : null;
      if (best) picked12.add(best.id);
    });
    let mism12 = 0;
    let firstBad12 = "";
    POS12.forEach((pos) => {
      const e = exp12[pos];
      const g = da[pos] || null;
      const ok = !!e === !!g && (!e || (g.playerId === e.id && g.score === e.score && g.inn === e.inn && g.pos === pos));
      if (!ok) {
        mism12 += 1;
        if (!firstBad12) firstBad12 = `${pos}: ${g && g.name}/${g && g.score} vs ${e && e.id}/${e && e.score}`;
      }
    });
    assert(mism12 === 0, `C12 독립 재계산 불일치 ${mism12}/10 — ${firstBad12}`);
    const filled12 = POS12.filter((k) => da[k]).length;
    assert(filled12 >= 5, `C12 수상 부문 ${filled12}/10 ≥ 5`);
    // 자격 invariant — 수상자는 부문 기준 충족(유틸 540+3×50 포함)
    POS12.forEach((pos) => {
      const g = da[pos];
      if (!g) return;
      const s = snap7.find((x) => x.id === g.playerId);
      if (!s) {
        assert(false, `C12 ${pos} 스냅샷 없음`);
        return;
      }
      if (pos === "P") assert((s.rec.ip || 0) >= 48, `C12 P ${g.name} 48이닝`);
      else if (pos === "UTIL") {
        const vals = Object.values(s.rec.fldInn || {});
        assert(vals.reduce((a, b) => a + b, 0) >= 540 && vals.filter((v) => v >= 50).length >= 3, `C12 UTIL ${g.name} 자격`);
      } else if (pos === "C") assert(((s.rec.fldInn && s.rec.fldInn.C) || 0) >= 648, `C12 C ${g.name} 프록시 648이닝`);
      else assert(((s.rec.fldInn && s.rec.fldInn[pos]) || 0) >= 720, `C12 ${pos} ${g.name} 720이닝`);
    });
    const aw26 = hist.find((a) => a && a.year === 2026) || null;
    assert(!!(aw26 && aw26.defenseAward), "C12 2026 엔트리 defenseAward 존재");
    const nt12 = L.buildAwardsNotice(ctx3, aw25);
    assert(typeof nt12 === "string" && nt12.includes("KBO 수비상") && nt12.includes("골든글러브") && nt12.includes("MVP"), `C12 메아리 병기 — ${nt12}`);
    // 결정성·rng 0 — ctx1 직접 호출 2회 동일 + 스파이 0회
    let rngCalls12 = 0;
    const origR12 = Math.random;
    Math.random = () => { rngCalls12 += 1; return origR12(); };
    let d1_12, d2_12;
    try {
      d1_12 = L.computeDefenseAward(ctx1);
      d2_12 = L.computeDefenseAward(ctx1);
    } finally {
      Math.random = origR12;
    }
    assert(rngCalls12 === 0, `C12 rng 무접촉(${rngCalls12})`);
    assert(JSON.stringify(d1_12) === JSON.stringify(d2_12), "C12 결정성(2회 동일)");
    console.log(`  C12 KBO 수비상 — 2025 수상 ${filled12}/10부문(독립 재계산 일치·부문 ${POS12.filter((k) => da[k]).join("/")}) · 2026 존재 · 메아리 병기 · rng 0 OK`);
  }
}

/* C13: 배번 — 초기 부여(팀 내 유일·1~99)·해시 결정성·결번 제외·스윕(중도 합류)·rng 0 */
{
  console.log("■ C13 배번");
  const ctxNum = await quiet(() => GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false }));
  const fiveLists = (t) => [...t.roster1G, ...t.roster2G, ...t.rosterDev, ...(t.militaryList || []), ...(t.foreignRehabList || [])];
  let numCount = 0;
  let dupTeams = 0;
  ctxNum.kboTeams.forEach((t) => {
    const nums = fiveLists(t).map((p) => p.number);
    const set = new Set(nums);
    if (set.size !== nums.length) dupTeams += 1;
    nums.forEach((n) => {
      if (Number.isInteger(n) && n >= 1 && n <= 99) numCount += 1;
    });
    assert(nums.every((n) => Number.isInteger(n) && n >= 1 && n <= 99), `C13 ${t.name} 전원 1~99 정수`);
    assert(set.size === nums.length, `C13 ${t.name} 팀 내 유일(${nums.length}명)`);
  });
  assert(numCount > 600, `C13 초기 부여 ${numCount}명 > 600`);
  // 해시 결정성·멱등 — 재호출 시 불변
  const sampleP = fiveLists(ctxNum.kboTeams[0])[0];
  const n0 = sampleP.number;
  const n1 = ctxNum.kboTeams[0].assignNumber(sampleP);
  assert(n1 === n0, `C13 멱등(${n0}=${n1})`);
  // 스크래치 — 결번 제외·선형 탐사·소진
  const T = GM.Team;
  const mkDummy = (i) => ({ id: "dummy" + i, number: i });
  const scratch13 = (excludeSet) => ({
    roster1G: Array.from({ length: 99 }, (_, i) => i + 1).filter((n) => !excludeSet.has(n)).map(mkDummy),
    roster2G: [], rosterDev: [], militaryList: [], foreignRehabList: [], retiredNumbers: []
  });
  const p13 = { id: "newbie13", name: "신인13" };
  const s13a = scratch13(new Set([42]));
  const gotA = T.prototype.assignNumber.call(s13a, p13);
  assert(gotA === 42, `C13 빈 번호 탐사 → 42 (${gotA})`);
  const s13b = scratch13(new Set([42]));
  s13b.retiredNumbers = [{ number: 42, name: "레전드", year: 2030 }];
  const p13b = { id: "newbie13b", name: "신인13b" };
  const gotB = T.prototype.assignNumber.call(s13b, p13b);
  assert(gotB === null, `C13 전 번호 소진(결번 제외) → null (${gotB})`);
  // rng 무접촉
  let rngCalls13 = 0;
  const origR13 = Math.random;
  Math.random = () => { rngCalls13 += 1; return origR13(); };
  let gotC;
  try {
    const s13c = scratch13(new Set([7]));
    gotC = T.prototype.assignNumber.call(s13c, { id: "newbie13c" });
  } finally {
    Math.random = origR13;
  }
  assert(rngCalls13 === 0, `C13 rng 무접촉(${rngCalls13})`);
  assert(gotC === 7, `C13 탐사 재확인 → 7 (${gotC})`);
  // 스윕 — 번호 없는 중도 합류 선수가 다음 진행일(advanceDays 1일)에 지연 부여
  const team13 = ctxNum.kboTeams[0];
  const lateJoiner = { id: "late13", name: "중도합류", pos: "SS", type: "batter", age: 24, nationality: "KOR", teamId: team13.id, status: "YUKSEONG", salary: 3000, st: { contact: 50, power: 50, speed: 50, defense: 50, eye: 50 }, getTrueOvr: () => 55 };
  team13.rosterDev.push(lateJoiner);
  assert(lateJoiner.number == null, "C13 합류 직전 번호 없음");
  await quiet(() => GM.Setup.advanceDays(ctxNum, 1));
  assert(Number.isInteger(lateJoiner.number) && lateJoiner.number >= 1 && lateJoiner.number <= 99, `C13 스윕 부여 (${lateJoiner.number})`);
  const nums13 = fiveLists(team13).map((p) => p.number);
  assert(new Set(nums13).size === nums13.length, "C13 스윕 후에도 팀 내 유일");
  // C13b: 타구단 이적(enlistPlayer) — 새 팀 내 중복 번호면 재배정 (리뷰 I1 픽스)
  {
    const dest13 = Object.create(GM.Team.prototype);
    Object.assign(dest13, {
      id: "D13", name: "목적지 구단", retiredNumbers: [],
      roster1G: [{ id: "destA", number: 7 }], roster2G: [], rosterDev: [], militaryList: [], foreignRehabList: []
    });
    const mover13 = { id: "moverA", number: 7, name: "이적생", nationality: "KOR", status: "1GUN" };
    const r13 = dest13.enlistPlayer(mover13, "2GUN");
    assert(r13 && r13.ok, "C13b 이적 수용");
    const nums13b = [...dest13.roster1G, ...dest13.roster2G, ...dest13.rosterDev].map((p) => p.number);
    assert(new Set(nums13b).size === nums13b.length, `C13b 이적 후 팀 내 유일 — ${JSON.stringify(nums13b)}`);
  }
  // C13c: 일일 스윕 중복 교정 — 같은 팀 중복 주입 후 advanceDays 1일 → 유일 회복 (리뷰 I1 안전망)
  {
    const t13 = ctxNum.kboTeams[1];
    const list13 = [...t13.roster1G, ...t13.roster2G];
    const a13 = list13[0];
    const b13 = list13[1];
    b13.number = a13.number; // 강제 중복
    await quiet(() => GM.Setup.advanceDays(ctxNum, 1));
    const nums13c = fiveLists(t13).map((p) => p.number);
    assert(new Set(nums13c).size === nums13c.length, `C13c 스윕 중복 교정 — ${nums13c.length}명`);
  }
  // 정리 — 스크래치 선수 제거(뒤 검사 무영향)
  team13.rosterDev = team13.rosterDev.filter((p) => p.id !== "late13");
  console.log(`  C13 배번 — 초기 ${numCount}명 유일·1~99 · 멱등·결번 제외·소진 null·rng 0 · 스윕 부여·이적 재배정 OK`);
}

/* C14: 영구결번 — 레전드 은퇴 등록·비레전드/무번호 제외·중복 가드·배정 제외·문구 + 실경로(ctx2) 정합 */
{
  console.log("■ C14 영구결번");
  const L = GM.Legacy;
  const sample14 = allPlayers(ctx2).find((p) => p.career.length >= 2 && (p.rec.pa || 0) === 0 && (p.rec.ip || 0) === 0);
  if (typeof L.archiveDepartures !== "function" || !sample14) {
    assert(false, "C14 archiveDepartures 미배선·표본 선수 없음");
  } else {
    const mkClone14 = (warPerSeason, number) => {
      const c = JSON.parse(JSON.stringify(sample14));
      c.getWar = sample14.getWar.bind(sample14);
      c.getWoba = sample14.getWoba.bind(sample14);
      c.id = `C14_${warPerSeason}_${number}`;
      c.number = number;
      c.career = (c.career || []).slice(0, 2).map((x, i) => ({ ...x, year: 2020 + i, war: warPerSeason }));
      return c;
    };
    const team14 = {
      id: "TT", name: "테스트 구단", retiredNumbers: [],
      roster1G: [], roster2G: [], rosterDev: [], militaryList: [], foreignRehabList: [],
      getAllPlayers: () => []
    };
    const scratchCtx14 = { userTeamId: "KIA", currentYear: 2026, getTeam: (id) => (id === "TT" ? team14 : null) };
    const legendP = mkClone14(13, 33); // 26WAR → 레전드
    const normalP = mkClone14(2, 44);  // 4WAR → 비레전드
    const noNumP = mkClone14(13, null); // 레전드·번호 없음
    noNumP.id = "C14_nonum";
    L.archiveDepartures(scratchCtx14, [
      { player: legendP, teamId: "TT", reason: "RETIRE" },
      { player: normalP, teamId: "TT", reason: "RETIRE" },
      { player: noNumP, teamId: "TT", reason: "RETIRE" }
    ]);
    assert(team14.retiredNumbers.length === 1 && team14.retiredNumbers[0].number === 33, `C14 레전드만 결번 — ${JSON.stringify(team14.retiredNumbers)}`);
    assert(team14.retiredNumbers[0].playerId === legendP.id && team14.retiredNumbers[0].year === 2026, "C14 결번 등록 내용");
    const arch14 = scratchCtx14.retiredArchive || [];
    const eLegend = arch14.find((e) => e.id === legendP.id);
    const eNormal = arch14.find((e) => e.id === normalP.id);
    assert(!!eLegend && eLegend.retiredNumber === 33, "C14 아카이브 retiredNumber(레전드)");
    assert(!!eNormal && eNormal.retiredNumber == null, "C14 아카이브 비레전드 무기록");
    // 중복 가드 — 같은 번호 재등록 금지
    const dupP = mkClone14(13, 33);
    dupP.id = "C14_dup";
    L.archiveDepartures(scratchCtx14, [{ player: dupP, teamId: "TT", reason: "RETIRE" }]);
    assert(team14.retiredNumbers.length === 1, `C14 중복 가드 — ${team14.retiredNumbers.length}`);
    // 배정 제외 — 해시가 결번 번호로 떨어지는 id를 찾아 부여 → 다른 번호
    let probeId14 = null;
    for (let i = 0; i < 500 && !probeId14; i++) {
      const cand = "C14probe" + i;
      let h = 5381;
      for (let j = 0; j < cand.length; j++) h = ((h * 33) ^ cand.charCodeAt(j)) >>> 0;
      if ((h % 99) + 1 === 33) probeId14 = cand;
    }
    assert(!!probeId14, "C14 해시 충돌 id 탐색");
    if (probeId14) {
      const exP = { id: probeId14, name: "배정제외" };
      const asg = GM.Team.prototype.assignNumber.call(team14, exP);
      assert(Number.isInteger(asg) && asg !== 33, `C14 결번 제외 배정 — ${asg}`);
    }
    // 문구 — buildRetirementNotice가 영구결번 병기
    const mkE14 = (over) => ({ name: "강레전", teamId: "TT", war: 30, pos: "C", age: 40, seasons: 12, reason: "RETIRE", legend: true, ...over });
    const n14 = L.buildRetirementNotice({ userTeamId: "KIA" }, { archived: 1, entries: [mkE14({ retiredNumber: 33 })] });
    assert(typeof n14 === "string" && n14.includes("영구결번 33"), `C14 문구 — ${n14}`);
    const n14b = L.buildRetirementNotice({ userTeamId: "KIA" }, { archived: 1, entries: [mkE14({})] });
    assert(typeof n14b === "string" && !n14b.includes("영구결번"), "C14 결번 없으면 미병기");
    // 실경로(다중 시즌) — ctx2 양방향 정합: ①아카이브 retiredNumber ↔ 구단 등록 ②구단 등록 → 아카이브 실존
    // (ctx2 4시즌 내 25WAR 자연 은퇴가 0명일 수 있어 — 긍정 등록 케이스는 위 단위가 실함수·실선수로 담당)
    let legBad = 0;
    let legReg = 0;
    (ctx2.retiredArchive || []).forEach((e) => {
      const team = typeof ctx2.getTeam === "function" ? ctx2.getTeam(e.teamId) : null;
      const inReg = !!team && (team.retiredNumbers || []).some((r) => r.playerId === e.id);
      if (e.retiredNumber != null) {
        if (inReg) legReg += 1;
        else legBad += 1;
      } else if (inReg) {
        legBad += 1; // 번호 없는데 등록 = 모순
      }
    });
    ctx2.kboTeams.forEach((t) => {
      (t.retiredNumbers || []).forEach((r) => {
        const ok = (ctx2.retiredArchive || []).some((e) => e && e.id === r.playerId && e.retiredNumber === r.number);
        if (!ok) legBad += 1;
      });
    });
    const legCount = ctx2.kboTeams.reduce((s, t) => s + (t.retiredNumbers || []).length, 0);
    assert(legBad === 0, `C14 ctx2 결번 정합 불일치 ${legBad} (등록 ${legCount})`);
    console.log(`  C14 결번 — 레전드 33번 등록·비레전드/무번호 제외·중복 가드·배정 제외·문구 · ctx2 양방향 정합(등록 ${legCount}건/${legReg}번) OK`);
  }
}

if (fails === 0) {
  console.log(`✅ 셀프체크 PASS — 검사 ${checks}건 전부 통과`);
  process.exit(0);
}
console.log(`❌ 셀프체크 FAIL — ${fails}/${checks}건 실패`);
process.exit(1);
