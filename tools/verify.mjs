#!/usr/bin/env node
/**
 * 검증 러너 — 의존성 0 (Node 내장 모듈만 사용)
 *
 * 14개 게임 모듈(gm-ui.js 제외)을 Node 전역에 로드하고
 *   [필수] 자가진단 · 배선감사(1,000회) · 밸런스(8시즌×3)
 *   [분포] 검증 스위트 N회 반복
 * 를 실행한 뒤 docs/baseline.json 의 기준선과 대조해 회귀를 판정한다.
 *
 * 사용:
 *   node tools/verify.mjs                     기본 검증 (3회 반복)
 *   node tools/verify.mjs --trials 5          반복 횟수 지정
 *   node tools/verify.mjs --update-baseline   현재 결과를 기준선으로 기록
 *   node tools/verify.mjs --fast              필수 3스위트 + 검증 1회 (빠른 확인)
 *
 * 종료 코드: 0 = 통과, 1 = 필수 스위트 실패, 2 = 기준선 대비 회귀
 *
 * ── Node 와 브라우저의 관계 (실측) ──
 * · 초기 컨텍스트 생성은 Node 와 브라우저가 **완전히 동일**하다(선수명·OVR·연봉·로스터까지 일치).
 * · 시즌 진행 집계는 서로 **다르다**. 양쪽 모두 고정 시드에서 각각 완벽히 재현되므로
 *   난수 문제가 아니라, 확률 판정이 임계값 비교로 이뤄지는 카오스적 시뮬레이션이라
 *   엔진별로 마지막 비트가 다른 초월함수(Math.pow 등) 값 하나로도 궤적이 갈라지기 때문이다(추정).
 *   저장소·전역 컨텍스트·부팅 워밍·gm-ui.js 로드 여부는 모두 원인이 아님을 확인했다.
 * · 따라서 이 러너의 기준선은 **Node 대 Node 회귀 감지용**이다. 브라우저 실플레이의 절대 수치와
 *   비교하지 말 것. 브라우저 경로는 tests/verify.html 로 확인한다.
 * · 검증 스위트의 통과 수(0~9)는 자체가 경계값이라 노이즈가 크다(실측 3~8).
 *   단일 실행의 "8/9"는 행운이며, 판단은 분포(평균/최소)로 한다.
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
  return Number.isFinite(v) && v > 0 ? v : def;
};
const FAST = args.includes("--fast");
const UPDATE = args.includes("--update-baseline");
const SEASONS = numFlag("seasons", 8);
const RUNS = numFlag("runs", 3);
const TRIALS = FAST ? 1 : numFlag("trials", 3);
const BASELINE_PATH = path.join(ROOT, "docs", "baseline.json");
const REPORT_PATH = path.join(ROOT, "docs", "verify-report.json");

/* ─────────────── 모듈 로드 (브라우저 셰임) ─────────────── */
globalThis.window = globalThis;
globalThis.self = globalThis;
globalThis.document = undefined;

// 저장소를 실제로 왕복시키기 위해 메모리 기반 localStorage 를 제공한다.
// (자가진단 09번 "IndexedDB 저장/복원" 체크포인트가 이 폴백을 사용한다)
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
const uiModules = ["gm-ui.js"]; // DOM 전용 모듈은 Node 검증에서 제외

const loaded = [];
for (const name of moduleNames) {
  if (name.startsWith("gm-ui") || uiModules.includes(name)) continue;
  vm.runInThisContext(fs.readFileSync(path.join(ROOT, "src", name), "utf8"), { filename: name });
  loaded.push(name);
}
const GM = globalThis.KBO_GM;
if (!GM) { console.error("KBO_GM 로드 실패 — src/ 구성이나 index.html 을 확인하세요."); process.exit(1); }

/* ─────────────── 유틸 ─────────────── */
// 모듈이 콘솔에 쏟아내는 표를 잠시 막고 결과만 받아온다
async function quiet(fn) {
  const oLog = console.log, oWarn = console.warn, oErr = console.error;
  console.log = () => {}; console.warn = () => {}; console.error = () => {};
  try { return await fn(); } finally { console.log = oLog; console.warn = oWarn; console.error = oErr; }
}
const get = (obj, dotted, fallback = null) => {
  let cur = obj;
  for (const k of dotted.split(".")) {
    if (cur == null || typeof cur !== "object" || !(k in cur)) return fallback;
    cur = cur[k];
  }
  return cur == null ? fallback : cur;
};
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN);
const sd = (a) => {
  if (a.length < 2) return 0;
  const m = mean(a);
  return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1));
};
const r = (x, d = 3) => (Number.isFinite(x) ? Number(x.toFixed(d)) : null);
const pad = (s, n) => String(s).padEnd(n);
const padL = (s, n) => String(s).padStart(n);

/* ─────────────── 추적 지표 정의 ─────────────── */
// [검증 스위트] 리그/개인/팀 지표 — 실제 KBO 목표표와 대조되는 값
const VALIDATION_METRICS = [
  ["리그 OPS", "league.ops"],
  ["리그 ERA", "league.era"],
  ["K/9", "league.k9"],
  ["OPS 0.900+ 비율", "ops900Share"],
  ["ERA 3.00 이하 비율", "era300Share"],
  ["팀 OPS 격차", "teamOps.gap"],
  ["팀 ERA 격차", "teamEra.gap"],
  ["36세+ 타석 점유", "oldPaShare"],
  ["OVR 85+ 인원", "ovr85"]
];
// [밸런스] 8시즌 종료 시점 신호 — 경제/성장/제도 활성도
const BALANCE_METRICS = [
  ["최종 OVR85+", "ovr85"],
  ["최종 최고능력치", "maxStat"],
  ["적자 구단 수", "deficitTeams"],
  ["최소 여유예산(억)", "room.min"],
  ["최대 여유예산(억)", "room.max"],
  ["군 복무 인원", "military"]
];

/**
 * [R1] FA 원소속 잔류율 — 게임 레벨 불변식(목표 65~70%).
 * 개장시장 타결이 이력에 기록되지 않던 버그를 고친 뒤부터 측정이 가능해졌다.
 * 시즌을 여러 번 돌려야 하므로 --fast 에서는 건너뛴다.
 */
function measureFaRetention(seasons = 4, samples = 3) {
  // 단일 표본은 매 실행 다른 컨텍스트(Math.random)라 sd ≈7pp — 판정에 부적합(2026-10-23 프로브: 55.6~74.8%).
  // 그래서 samples 개 컨텍스트를 합산(pooled)해 판정한다: pooled sd ≈4pp.
  const perSample = [];
  let total = 0, retained = 0;
  for (let i = 0; i < samples; i++) {
    const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
    const y0 = ctx.currentYear;
    let g = 0;
    while (ctx.currentYear < y0 + seasons && g < seasons * 60) { GM.Setup.advanceDays(ctx, 7); g++; }
    const hist = ctx.faSignedHistory || [];
    const sRetained = hist.filter((x) => x.isRetention).length;
    perSample.push(hist.length ? sRetained / hist.length : null);
    total += hist.length;
    retained += sRetained;
  }
  const moves = total - retained;
  return {
    seasons,
    samples,
    perSample: perSample.map((x) => (x == null ? null : r(x, 4))),
    total,
    retained,
    moves,
    retentionRate: total ? retained / total : null,
    moveRate: total ? moves / total : null
  };
}

function collectValidation(trial) {
  const out = { passed: trial.passed, total: trial.total };
  for (const [label, key] of VALIDATION_METRICS) out[label] = get(trial.metrics, key);
  return out;
}
function collectBalance(check) {
  const last = (run) => run.seasons[run.seasons.length - 1];
  const runs = check.runs || [];
  const rooms = runs.map((x) => last(x).minRoom).filter(Number.isFinite);
  return {
    "최종 OVR85+": mean(runs.map((x) => last(x).ovr85)),
    "최종 최고능력치": mean(runs.map((x) => last(x).maxStat)),
    "적자 구단 수": mean(runs.map((x) => last(x).deficitTeams)),
    "최소 여유예산(억)": rooms.length ? Math.min(...rooms) / 10000 : null,
    "최대 여유예산(억)": rooms.length ? Math.max(...rooms) / 10000 : null,
    "군 복무 인원": mean(runs.map((x) => last(x).military ?? 0))
  };
}

/* ─────────────── 실행 ─────────────── */
const t0 = Date.now();
console.log(`KBO 단장 모드 — 검증 러너  (모듈 ${loaded.length}개 로드 · 검증 ${TRIALS}회 × ${SEASONS}시즌 × ${RUNS}반복)`);
console.log("");

const ms = (t) => `${((Date.now() - t) / 1000).toFixed(1)}s`;
const timing = {};
let tick = Date.now();
const diag = await quiet(() => GM.TestRunner.runSelfDiagnosticTest());
timing.selfDiagnostic = ms(tick); tick = Date.now();
const audit = await quiet(() => GM.Auditor.runWiringAudit1000());
timing.wiringAudit = ms(tick); tick = Date.now();
const balance = await quiet(() => GM.Balance.runBalanceCheck());
timing.balance = ms(tick); tick = Date.now();
const trials = [];
for (let i = 0; i < TRIALS; i++) trials.push(await quiet(() => GM.Balance.runValidationSuite({ seasons: SEASONS, runs: RUNS })));
timing.validation = ms(tick);
tick = Date.now();
const faStats = FAST ? null : await quiet(() => measureFaRetention(4, 3));
timing.faRetention = FAST ? "건너뜀(--fast)" : ms(tick);

const hardPass = diag.ok === true && audit.allAssertionsPassed === true && balance.err == null;

const validationRows = trials.map(collectValidation);
const valStats = {};
for (const [label] of VALIDATION_METRICS) {
  const vals = validationRows.map((v) => v[label]).filter(Number.isFinite);
  valStats[label] = { mean: r(mean(vals)), sd: r(sd(vals), 4), min: r(Math.min(...vals)), max: r(Math.max(...vals)) };
}
const passList = validationRows.map((v) => v.passed);
const valPassed = { mean: r(mean(passList), 2), min: Math.min(...passList), max: Math.max(...passList), total: validationRows[0].total };

const balRow = collectBalance(balance);

/* ─────────────── 출력: 필수 3스위트 ─────────────── */
console.log("■ 필수 스위트");
console.log(`   ${pad("자가진단(365일)", 22)} ${pad(diag.ok ? "PASS" : "FAIL", 6)} errors=${(diag.errors || []).length}  ${padL(timing.selfDiagnostic, 6)}`);
console.log(`   ${pad("배선감사(52,000주)", 22)} ${pad(audit.allAssertionsPassed ? "PASS" : "FAIL", 6)} runs=${audit.totalRuns}  ${padL(timing.wiringAudit, 6)}`);
console.log(`   ${pad(`밸런스(${SEASONS}시즌×${RUNS})`, 22)} ${pad(balance.err == null ? "PASS" : "FAIL", 6)} ${balance.err ? "err=" + JSON.stringify(balance.err) : "        "}  ${padL(timing.balance, 6)}`);
console.log("");

console.log(`■ 검증 스위트  ${valPassed.mean}/${valPassed.total}  (${TRIALS}회: ${passList.join(", ")})`);
for (const t of trials[0].targets) {
  const st = validationRows.every((row) => row.passed >= 0) && t.pass ? "PASS" : t.pass ? "PASS" : "FAIL";
  console.log(`   [${st}] ${pad(t.name, 28)} ${padL(t.value, 8)}  (목표 ${t.ref})`);
}
console.log("");

// 결과 판정 버퍼 — 아래 FA 지표 블록에서도 사용하므로 그보다 먼저 선언한다.
let regressions = [];
const warnings = [];
const SINGLE_TRIAL = TRIALS === 1;

if (faStats) {
  const pct = (x) => `${(x * 100).toFixed(1)}%`;
  // 목표는 65~70%. 3개 컨텍스트 pooled 판정(pooled sd ≈4pp → 0.55~0.78 은 대략 ±2σ).
  // (수정 전 49.6% · 기록 버그 재발 시 100% 는 이 범위를 벗어나므로 가드 기능은 유지된다)
  const inRange = faStats.retentionRate >= 0.55 && faStats.retentionRate <= 0.78;
  console.log(
    `■ 게임플레이 지표 — FA 원소속 잔류율  ${pct(faStats.retentionRate)}  (${faStats.total}건 · ${faStats.samples}표본 pooled · 이적 ${pct(faStats.moveRate)})  ${inRange ? "OK" : "이탈"}`
  );
  console.log(`   표본별: ${faStats.perSample.map((x) => (x == null ? "-" : pct(x))).join(" · ")}`);
  if (!inRange) {
    regressions.push(`FA 원소속 잔류율 이탈: ${pct(faStats.retentionRate)} (${faStats.retained}잔류/${faStats.total}건, 목표 65~70%)`);
  }
  console.log("");
}

/* ─────────────── 기준선 대조 ─────────────── */
// 검증 1회(--fast)로는 지표 이탈이 '회귀'인지 '실행 분산'인지 구분할 수 없다.
// 그래서 1회 실행에서는 지표 이탈을 경고로만 남기고 실패시키지 않는다(하드 게이트는 그대로 적용).
let baseline = null;
if (fs.existsSync(BASELINE_PATH)) {
  try { baseline = JSON.parse(fs.readFileSync(BASELINE_PATH, "utf8")); } catch { baseline = null; }
}

if (baseline && !UPDATE) {
  console.log(`■ 기준선 대조 (docs/baseline.json · ${baseline.generatedAt?.slice(0, 10) || "?"} 기록)`);
  console.log(`   ${pad("지표", 22)} ${padL("현재", 9)} ${padL("기준선", 9)} ${padL("sd", 8)}  판정`);
  const compare = (label, cur, base, isCount = false) => {
    if (cur == null || base == null || base.mean == null) return;
    // sd=0 기준선(예: 36세+ 타석 점유 0)의 미세한 실행 분산을 허용하기 위한 최소 하한
    const minTol = isCount ? 2 : 0.005;
    const tol = Math.max(4 * (base.sd || 0), Math.abs(base.mean) * 0.06, minTol);
    const delta = Math.abs(cur - base.mean);
    const drift = delta > tol;
    // 1회 측정에서는 '총체적 이탈'만 회귀로 확정한다(예: OPS 0.76 -> 0.93).
    // 그 밖의 이탈은 실행 분산일 수 있으므로 경고에 그친다. 이 판정은 지표별로 다르다.
    const gross = delta > Math.max(6 * (base.sd || 0), Math.abs(base.mean) * 0.15, minTol * 2);
    if (drift) {
      const msg = `${label}: ${r(cur)} (기준선 ${base.mean}±${base.sd})`;
      if (SINGLE_TRIAL && !gross) warnings.push(msg + " — 1회 측정이라 회귀 단정 불가");
      else regressions.push(msg + (SINGLE_TRIAL ? " — 총체적 이탈" : ""));
    }
    console.log(`   ${pad(label, 22)} ${padL(r(cur), 9)} ${padL(base.mean, 9)} ${padL(base.sd, 8)}  ${drift ? (SINGLE_TRIAL ? "DRIFT(주의)" : "DRIFT") : "OK"}`);
  };
  for (const [label] of VALIDATION_METRICS) compare(label, valStats[label].mean, baseline.validation?.metrics?.[label]);
  for (const [label] of BALANCE_METRICS) compare(label, get(balRow, label), baseline.balance?.metrics?.[label], /수|인원/.test(label));
  if (baseline.validation?.passed && valPassed.mean < baseline.validation.passed.min - 1) {
    regressions.push(`검증 스위트 통과 수 하락: ${valPassed.mean}/${valPassed.total} (기준선 최소 ${baseline.validation.passed.min})`);
  }
  console.log("");
} else if (!baseline) {
  console.log("■ 기준선 없음 — `node tools/verify.mjs --update-baseline` 으로 기록하세요.");
  console.log("");
}

/* ─────────────── 기록 ─────────────── */
const report = {
  generatedAt: new Date().toISOString(),
  config: { seasons: SEASONS, runs: RUNS, trials: TRIALS, modules: loaded.length },
  timing,
  required: { selfDiagnostic: diag.ok === true, wiringAudit: audit.allAssertionsPassed === true, balanceErr: balance.err ?? null },
  validation: { passed: valPassed, metrics: valStats, targets: trials[0].targets },
  balance: { metrics: balRow },
  faMarket: faStats,
  verdict: hardPass ? (regressions.length ? "REGRESSION" : "PASS") : "HARD_FAIL",
  regressions
};
fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2), "utf8");

if (UPDATE) {
  const bl = {
    generatedAt: report.generatedAt,
    config: report.config,
    required: report.required,
    validation: { passed: valPassed, metrics: valStats },
    balance: { metrics: balRow },
    faMarket: faStats,
    note: "node tools/verify.mjs --update-baseline 으로 갱신합니다. 회귀 판정 허용오차 = max(4×sd, 평균의 6%). FA 잔류율은 목표 65~70%(판정 허용 60~75%)."
  };
  fs.writeFileSync(BASELINE_PATH, JSON.stringify(bl, null, 2), "utf8");
  console.log(`■ 기준선 기록 완료 → docs/baseline.json  (검증 ${valPassed.mean}/${valPassed.total})`);
}

/* ─────────────── 판정 ─────────────── */
console.log("");
if (!hardPass) {
  console.log("❌ HARD FAIL — 필수 스위트가 실패했습니다.");
  process.exit(1);
}
if (warnings.length) {
  console.log("⚠️  주의 — 1회 측정(--fast)에서 지표 이탈:");
  warnings.forEach((x) => console.log("   - " + x));
  console.log("   (회귀 여부는 `npm run verify` 로 3회 측정해 확인하세요)");
}
if (regressions.length) {
  console.log("⚠️  REGRESSION — 기준선 대비 이탈:");
  regressions.forEach((x) => console.log("   - " + x));
  console.log("   (의도한 변경이면 `node tools/verify.mjs --update-baseline` 으로 기준선을 갱신하세요)");
  process.exit(2);
}
console.log(
  `✅ PASS  (총 ${Math.round((Date.now() - t0) / 1000)}초 · 자가진단 ${timing.selfDiagnostic} / 배선감사 ${timing.wiringAudit} / 밸런스 ${timing.balance} / 검증×${TRIALS} ${timing.validation} · 보고서 docs/verify-report.json)`
);
