#!/usr/bin/env node
/** [임시] R7 분석 — 적응 계수 스윕. 타자는 '죽은 코드 활성화 시'의 효과를 소스 패치로 측정. 분석 후 삭제. */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
const GAMES = 300;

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
const names = [...indexHtml.matchAll(/<script src="src\/(gm-[a-z0-9-]+\.js)"><\/script>/g)].map((m) => m[1]);
const simSource = fs.readFileSync(path.join(ROOT, "src", "gm-match-sim.js"), "utf8");
for (const n of names) {
  if (n === "gm-ui.js" || n === "gm-match-sim.js") continue;
  vm.runInThisContext(fs.readFileSync(path.join(ROOT, "src", n), "utf8"), { filename: n });
}

/* 패치 1: 타자 죽은 코드 활성화(선수 객체의 __bAdapt 사용) · 패치 2: 투수 계수 스윕 */
const DEAD_LINE = "const bAdapt = batter.adaptMul || 1;";
const MUL_LINE = "return exp + cur < threshold ? (isPitcher ? 0.72 : 0.85) : 1;";
const loadSim = (pMul) => {
  let src = simSource.replace(DEAD_LINE, "const bAdapt = batter.__bAdapt != null ? batter.__bAdapt : 1;");
  src = src.replace(MUL_LINE, `return exp + cur < threshold ? (isPitcher ? ${pMul} : 0.85) : 1;`);
  if (src === simSource) throw new Error("패치 실패");
  vm.runInThisContext(src, { filename: `gm-match-sim[p${pMul}].js` });
};
loadSim(1.0);

let seed = 12345 >>> 0;
const rngFor = (i) => {
  let st = (seed + i * 0x9E3779B9) >>> 0;
  return () => {
    st = (st + 0x6D2B79F5) >>> 0;
    let t = st;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const ctx = globalThis.KBO_GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
const A = ctx.kboTeams[0];
const B = ctx.kboTeams[1];
const battersOf = (t) => t.getAllPlayers().filter((p) => p.type !== "pitcher");
const pitchersOf = (t) => t.getAllPlayers().filter((p) => p.type === "pitcher");
const setBatterMul = (mul) => battersOf(A).forEach((p) => { if (mul == null) delete p.__bAdapt; else p.__bAdapt = mul; });
const setPitcherAdapt = (on) => pitchersOf(A).forEach((p) => { p.kboAdapted = !on; if (on) p.kboSeasons = 0; });
const resetFatigue = () => [A, B].forEach((t) => t.getAllPlayers().forEach((p) => { p.fatigue = 0; }));

function runArm({ bMul = null, pAdapt = false, pMul = 1.0 } = {}) {
  loadSim(pMul);
  setBatterMul(bMul);
  setPitcherAdapt(pAdapt);
  const agg = { ab: 0, h: 0, d: 0, t: 0, hr: 0, bb: 0, pa: 0, er: 0, ipf: 0 };
  const scores = { w: 0, rs: 0, ra: 0 };
  for (let g = 0; g < GAMES; g++) {
    resetFatigue();
    const res = globalThis.KBO_GM.simulateMatch(A, B, { updateSeasonRecord: false, rng: rngFor(g) });
    const bs = res.homeBoxScore;
    bs.batters.forEach((b) => { agg.ab += b.ab; agg.h += b.h; agg.d += b.d; agg.t += b.t; agg.hr += b.hr; agg.bb += b.bb; agg.pa += b.pa; });
    bs.pitchers.forEach((p) => { const [w, f] = String(p.ip).split(".").map(Number); agg.ipf += w + (f || 0) / 3; agg.er += p.er; });
    scores.rs += res.homeScore; scores.ra += res.awayScore;
  }
  setBatterMul(null);
  setPitcherAdapt(false);
  const obp = agg.ab + agg.bb > 0 ? (agg.h + agg.bb) / (agg.ab + agg.bb) : NaN;
  const slg = agg.ab > 0 ? (agg.h + agg.d + 2 * agg.t + 3 * agg.hr) / agg.ab : NaN;
  return { ops: obp + slg, era: agg.ipf > 0 ? (agg.er * 9) / agg.ipf : NaN, pa: agg.pa, ip: agg.ipf, rs: scores.rs / GAMES, ra: scores.ra / GAMES };
}

console.log(`R7 적응 계수 스윍 — ${A.name}(적응 대상) vs ${B.name} · ${GAMES}경기/팔 · 경기별 시드`);
console.log("\n[타자 계수 → OPS] (목표 배율 0.81 · 죽은 코드 활성화 상태로 측정)");
const bBase = runArm();
console.log(`  mul=1.00(기준): OPS=${bBase.ops.toFixed(4)} · 득점/경기 ${bBase.rs.toFixed(2)} (PA ${bBase.pa})`);
for (const mul of [0.70, 0.75, 0.80, 0.85, 0.90]) {
  const r = runArm({ bMul: mul });
  console.log(`  mul=${mul.toFixed(2)}: OPS=${r.ops.toFixed(4)} · 배율=${(r.ops / bBase.ops).toFixed(3)} · 득점/경기 ${r.rs.toFixed(2)}`);
}

console.log("\n[투수 계수 → ERA] (목표 배율 1.65)");
const pBase = runArm();
console.log(`  mul=1.00(기준): ERA=${pBase.era.toFixed(3)} · 실점/경기 ${pBase.ra.toFixed(2)} (IP ${pBase.ip.toFixed(0)})`);
for (const mul of [0.50, 0.55, 0.60, 0.66, 0.72, 0.80]) {
  const r = runArm({ pAdapt: true, pMul: mul });
  console.log(`  mul=${mul.toFixed(2)}: ERA=${r.era.toFixed(3)} · 배율=${(r.era / pBase.era).toFixed(3)} · 실점/경기 ${r.ra.toFixed(2)}`);
}
