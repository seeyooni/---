#!/usr/bin/env node
/** [임시] R2 분석 — OVR85+ ↔ OPS0.900+ 결합 구조와 인구 분포 실측. 분석 후 삭제. */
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
const names = [...indexHtml.matchAll(/<script src="src\/(gm-[a-z0-9-]+\.js)"><\/script>/g)].map((m) => m[1]);
for (const n of names) {
  if (n === "gm-ui.js") continue;
  vm.runInThisContext(fs.readFileSync(path.join(ROOT, "src", n), "utf8"), { filename: n });
}
const GM = globalThis.KBO_GM;

const isDomestic = (p) => !p.nationality || p.nationality === "KOR";
const SEASONS = 8;
const CONTEXTS = 2;
const agg = [];

for (let c = 0; c < CONTEXTS; c++) {
  let s = (12345 + c * 7777) >>> 0;
  Math.random = () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  const y0 = ctx.currentYear;
  let week = 0, lastOct = null;
  while (ctx.currentYear < y0 + SEASONS && week < SEASONS * 53 + 10) {
    GM.Setup.advanceDays(ctx, 7);
    week++;
    if (ctx.currentDate.slice(5, 7) === "10" && lastOct !== ctx.currentYear) {
      lastOct = ctx.currentYear;

      const all = ctx.kboTeams.flatMap((t) => t.getAllPlayers());
      const dom = all.filter(isDomestic);
      const ovr85Dom = dom.filter((p) => p.getTrueOvr() >= 85);
      const ovr85All = all.filter((p) => p.getTrueOvr() >= 85);
      const byStatus = {};
      ovr85All.forEach((p) => { byStatus[p.status] = (byStatus[p.status] || 0) + 1; });
      const byType = { hitter: 0, pitcher: 0 };
      ovr85All.forEach((p) => { byType[p.type === "pitcher" ? "pitcher" : "hitter"]++; });

      // OPS 0.900+ 타자 (검증 스위트와 동일한 자격 기준: PA 300+)
      const ops900 = [];
      let qualified = 0;
      all.forEach((p) => {
        const r = p.rec || {};
        if (p.type !== "pitcher" && (r.pa || 0) >= 300) {
          qualified++;
          const ab = r.ab || 0, h = r.h || 0;
          const obp = ab + (r.bb || 0) > 0 ? (h + (r.bb || 0)) / (ab + (r.bb || 0)) : 0;
          const slg = ab > 0 ? (h + (r.d || 0) + 2 * (r.t || 0) + 3 * (r.hr || 0)) / ab : 0;
          if (obp + slg >= 0.9) ops900.push({ name: p.name, ovr: p.getTrueOvr(), foreign: !isDomestic(p), status: p.status });
        }
      });
      const ops900In85 = ops900.filter((x) => x.ovr >= 85).length;
      agg.push({
        ctx: c, year: ctx.currentYear,
        ovr85Dom: ovr85Dom.length, ovr85All: ovr85All.length, foreign85: ovr85All.length - ovr85Dom.length,
        byStatus, byType,
        qualified, ops900: ops900.length, ops900In85,
        ops900List: ops900.map((x) => `${x.name}(OVR${x.ovr}${x.foreign ? ",외인" : ""})`)
      });
    }
  }
}

for (const a of agg) {
  console.log(`ctx${a.ctx} ${a.year}: 85+ 국내=${a.ovr85Dom} 전체=${a.ovr85All}(외인 ${a.foreign85}) · 1군/2군/기타=${JSON.stringify(a.byStatus)} · 투/타=${JSON.stringify(a.byType)} · OPS0.900+비율=${(a.ops900 / a.qualified).toFixed(3)}`);
}
const mean = (k) => agg.reduce((s, x) => s + x[k], 0) / agg.length;
const share = agg.reduce((s, x) => s + x.ops900 / x.qualified, 0) / agg.length;
console.log(`\n[평균 ${agg.length}시즌] 85+ 국내=${mean("ovr85Dom").toFixed(1)} 전체=${mean("ovr85All").toFixed(1)} 외인=${mean("foreign85").toFixed(1)} · 자격타자=${mean("qualified").toFixed(0)} · OPS0.900+=${mean("ops900").toFixed(1)} (85+ 겹침 ${mean("ops900In85").toFixed(1)}) · share=${share.toFixed(3)}`);
/* 후반부(6~8차 시즌) 평균 — 스위트의 '스테디 스테이트' 근사 */
const late = agg.filter((a) => a.year >= 2025 + 5);
if (late.length) {
  const lm = (k) => late.reduce((s, x) => s + x[k], 0) / late.length;
  console.log(`[후반부 ${late.length}시즌(스테디 상태 근사)] 85+ 국내=${lm("ovr85Dom").toFixed(1)} 전체=${lm("ovr85All").toFixed(1)} · OPS0.900+=${lm("ops900").toFixed(1)}/${lm("qualified").toFixed(0)} (share=${(late.reduce((s, x) => s + x.ops900 / x.qualified, 0) / late.length).toFixed(3)}, 85+ 겹침 ${lm("ops900In85").toFixed(1)})`);
}
