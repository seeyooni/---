// tests/soak-i02-i04-test.js — I-02 / I-04 TDD 테스트 (Node, 의존성 0)
// verify.mjs와 동일한 방식으로 src 모듈을 로드해 KBO_GM에 접근한다.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = path.resolve(".");
const indexHtml = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const moduleNames = [...indexHtml.matchAll(/<script src="src\/(gm-[a-z0-9-]+\.js)"><\/script>/g)].map((m) => m[1]);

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

for (const name of moduleNames) {
  if (name.startsWith("gm-ui")) continue;
  vm.runInThisContext(fs.readFileSync(path.join(ROOT, "src", name), "utf8"), { filename: name });
}

const GM = globalThis.KBO_GM;
if (!GM) { console.error("KBO_GM 로드 실패"); process.exit(1); }

const rng = () => Math.random();
let failures = 0;

function assert(cond, msg) {
  if (!cond) { console.error(`FAIL: ${msg}`); failures++; }
  else { console.log(`PASS: ${msg}`); }
}

const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN);

console.log("■ I-02 드래프트 잠재력 밴드 상향 조정 (src/gm-spring-camp.js)");
// gm-spring-camp.js 재생성 풀 tierMean: HS 55~60 / UNIV 58~63 / IND 54~59
// (현 코드: HS 52 / UNIV 58 / IND 57 → HS가 범위 하회)
const springCampSrc = fs.readFileSync(path.join(ROOT, "src", "gm-spring-camp.js"), "utf8");
// [2026-12 드래프트 성장 실측] 탑 유망주(idx<10) 프리미엄 티어 접두사 허용 — 일반 밴드는 기존 범위 유지
const tierMeanMatch = springCampSrc.match(
  /tierMean:\s*(?:idx\s*<\s*10\s*\?\s*\(\s*isUniv\s*\?\s*(\d+)\s*:\s*(\d+)\s*\)\s*:\s*)?isInd\s*\?\s*(\d+)\s*:\s*isUniv\s*\?\s*(\d+)\s*:\s*(\d+)/
);
if (!tierMeanMatch) {
  assert(false, "gm-spring-camp.js에서 tierMean 삼항식을 찾을 수 없음");
} else {
  const topUnivTm = Number(tierMeanMatch[1]);
  const topHsTm = Number(tierMeanMatch[2]);
  assert(topUnivTm >= 64 && topHsTm >= 62, `탑 유망주(1~2R) 티어 상향 확인: UNIV ${topUnivTm}·HS ${topHsTm}`);
  const indTm = Number(tierMeanMatch[3]);
  const univTm = Number(tierMeanMatch[4]);
  const hsTm = Number(tierMeanMatch[5]);
  assert(hsTm >= 55 && hsTm <= 60, `고교 tierMean 55~60 범위: ${hsTm}`);
  assert(univTm >= 58 && univTm <= 63, `대학 tierMean 58~63 범위: ${univTm}`);
  assert(indTm >= 54 && indTm <= 59, `독립 tierMean 54~59 범위: ${indTm}`);
  assert(hsTm > 52, `고교 tierMean이 52보다 상향됨: ${hsTm}`);
}

// generatePlayer로 tierMean 상향 효과 확인 (높은 tierMean → 높은 기준 OVR)
const makeOvrs = (tierMean, origin, count = 300) => {
  const ovrs = [];
  for (let i = 0; i < count; i++) {
    const p = GM.generatePlayer({ pos: "SP", status: "DRAFT_POOL", tierMean, tierSpread: 9, ageRange: [17, 19], origin, nationality: "KOR", rng });
    ovrs.push(p.getTrueOvr());
  }
  return ovrs;
};

const hsOld = makeOvrs(52, "HS");
const hsNew = makeOvrs(57, "HS");
const univOld = makeOvrs(58, "UNIV");
const univNew = makeOvrs(60, "UNIV");
assert(mean(hsNew) > mean(hsOld), `고교 tierMean 52→57 OVR 평균 상향: ${mean(hsOld).toFixed(1)} → ${mean(hsNew).toFixed(1)}`);
assert(mean(univNew) > mean(univOld), `대학 tierMean 58→60 OVR 평균 상향: ${mean(univOld).toFixed(1)} → ${mean(univNew).toFixed(1)}`);

console.log("■ I-04 faYears 누적 버그 수정 (src/gm-offseason.js)");
// FA 자격 임계: 고졸 8 / 대졸 7. 임계에 도달하면 더 이상 누적하지 않음.
const reqFaYears = (origin) => (origin === "UNIV" ? 7 : 8);

// accrueFAYearCredit이 gm-offseason.js에서 수출되어야 함 (수정 전에는 undefined)
const accrue = GM.Offseason.accrueFAYearCredit;
assert(typeof accrue === "function", "GM.Offseason.accrueFAYearExport 수출됨");

// HS faYears 7 → 8 (FA 미취득 시 누적)
let p = { origin: "HS", faYears: 7, serviceDaysThisYear: 160, ilDaysThisSeason: 0, ntPoints: 0 };
if (accrue) accrue(p);
assert(p.faYears === 8, `HS faYears 7→8 (FA 취득): ${p.faYears}`);

// HS faYears 8 → 8 (FA 취득 후 더 이상 누적 안 됨)
p = { origin: "HS", faYears: 8, serviceDaysThisYear: 160, ilDaysThisSeason: 0, ntPoints: 0 };
if (accrue) accrue(p);
assert(p.faYears === 8, `HS faYears 8 유지 (FA 취득 후 미누적): ${p.faYears}`);

// UNIV faYears 6 → 7 (FA 미취득 시 누적)
p = { origin: "UNIV", faYears: 6, serviceDaysThisYear: 160, ilDaysThisSeason: 0, ntPoints: 0 };
if (accrue) accrue(p);
assert(p.faYears === 7, `UNIV faYears 6→7 (FA 취득): ${p.faYears}`);

// UNIV faYears 7 → 7 (FA 취득 후 더 이상 누적 안 됨)
p = { origin: "UNIV", faYears: 7, serviceDaysThisYear: 160, ilDaysThisSeason: 0, ntPoints: 0 };
if (accrue) accrue(p);
assert(p.faYears === 7, `UNIV faYears 7 유지 (FA 취득 후 미누적): ${p.faYears}`);

// 서비스 크레딧 < 145 면 faYears 누적 안 됨
p = { origin: "HS", faYears: 0, serviceDaysThisYear: 100, ilDaysThisSeason: 0, ntPoints: 0 };
if (accrue) accrue(p);
assert(p.faYears === 0, `서비스 크레딧 <145 시 faYears 누적 안 됨: ${p.faYears}`);

console.log(`\n${failures === 0 ? "ALL PASS" : `${failures} FAILURES`}`);
process.exit(failures === 0 ? 0 : 1);
