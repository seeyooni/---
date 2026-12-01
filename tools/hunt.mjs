#!/usr/bin/env node
/**
 * 결함 사냥 하네스 — 무결성 카나리아(auditLeagueInvariants)를 대량 컨텍스트에 돌려 잠복 결함을 표면화한다.
 * (2026-10-28 구현 30: 2군 정원 초과가 수개월 잠복 후 플레이크로만 드러난 교훈 — verify에 넣기엔 느린 심층 검사를 분리)
 *
 * 사용:
 *   npm run hunt                          기본 (자가진단 40회 + 일반 컨텍스트 20개 × 730일)
 *   node tools/hunt.mjs --diag-runs 10 --contexts 5 --days 366
 *   node tools/hunt.mjs --diag-runs 0     일반 컨텍스트만
 *
 * 종료 코드: 0 = 위반 0, 1 = 위반 발견(요약 출력)
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const numFlag = (name, def) => {
  const i = args.indexOf("--" + name);
  if (i === -1 || args[i + 1] == null) return def;
  const v = Number(args[i + 1]);
  return Number.isFinite(v) && v >= 0 ? v : def;
};
const DIAG_RUNS = numFlag("diag-runs", 40);
const CONTEXTS = numFlag("contexts", 20);
const DAYS = numFlag("days", 730);

/* ── verify.mjs와 동일한 브라우저 셰임/모듈 로드 ── */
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
if (!GM || !GM.Setup || typeof GM.Setup.auditLeagueInvariants !== "function") {
  console.error("auditLeagueInvariants 로드 실패 — src 구성을 확인하세요.");
  process.exit(1);
}
const quiet = async (fn) => {
  const oLog = console.log, oWarn = console.warn, oErr = console.error;
  console.log = () => {}; console.warn = () => {}; console.error = () => {};
  try { return await fn(); } finally { console.log = oLog; console.warn = oWarn; console.error = oErr; }
};

const t0 = Date.now();
const sig = new Map(); // 시그니처(숫자 마스킹) → { count, sample, at }
const record = (violations, at) => {
  (violations || []).forEach((x) => {
    const key = String(x).replace(/\d+/g, "#");
    if (!sig.has(key)) sig.set(key, { count: 0, sample: String(x), at });
    sig.get(key).count++;
  });
};

/* ── Phase A: 자가진단(실경로, 전 스텝 포함) 반복 — 내부에서 매일 audit 수행 ── */
let diagFails = 0;
for (let i = 1; i <= DIAG_RUNS; i++) {
  const diag = await quiet(() => GM.TestRunner.runSelfDiagnosticTest());
  if (!diag.ok) {
    diagFails++;
    record(diag.errors, `diag#${i}`);
    if (diagFails <= 3) {
      console.log(`[diag ${i}] FAIL errors=${diag.errors.length}`);
      diag.errors.slice(0, 3).forEach((e) => console.log("   - " + String(e).slice(0, 200)));
    }
  }
  if (i % 10 === 0) console.log(`[diag] ${i}/${DIAG_RUNS} · 누적 FAIL ${diagFails} · 시그니처 ${sig.size}`);
}

/* ── Phase B: 일반 컨텍스트 다중 시즌 — 매일 audit ── */
let ctxViolationCtxs = 0;
for (let c = 1; c <= CONTEXTS; c++) {
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  record(GM.Setup.auditLeagueInvariants(ctx), `ctx#${c}/day0`);
  for (let d = 1; d <= DAYS; d++) {
    await quiet(() => GM.Setup.advanceDays(ctx, 1));
    const v = GM.Setup.auditLeagueInvariants(ctx);
    if (v.length) {
      ctxViolationCtxs++;
      record(v, `ctx#${c}/d${d}(${ctx.currentDate})`);
      break; // 컨텍스트당 첫 위반에서 중단(같은 원인의 반복 방지)
    }
  }
  if (c % 5 === 0) console.log(`[ctx] ${c}/${CONTEXTS} · 위반 컨텍스트 ${ctxViolationCtxs} · 시그니처 ${sig.size}`);
}

/* ── 요약 ── */
const elapsed = ((Date.now() - t0) / 1000).toFixed(0);
console.log("");
console.log(`■ 사냥 요약 — 자가진단 ${DIAG_RUNS}회(FAIL ${diagFails}) · 컨텍스트 ${CONTEXTS}×${DAYS}일(위반 ${ctxViolationCtxs}) · ${elapsed}초`);
if (!sig.size) {
  console.log("✅ 위반 0 — 카나리아 침묵");
  process.exit(0);
}
console.log(`⚠️  위반 시그니처 ${sig.size}종:`);
[...sig.entries()].slice(0, 30).forEach(([, v]) => console.log(`   [${v.count}회] ${v.sample}  (첫 발견 ${v.at})`));
process.exit(1);
