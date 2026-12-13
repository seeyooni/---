/**
 * uicheck — EGO 브라우저 UI 계기판 (R10 확장: 6케이스 = 375/768/1280 × light/dark)
 *
 * 이 파일은 일반 node 로 실행되지 않는다. ego-browser 의 Node 런타임에서 실행한다:
 *   ego-browser nodejs -e "await import('file:///C:/Users/jusee/ego/uicheck-<날짜>/round-01.mjs')"
 *   (round-01.mjs 는 pathToFileURL 로 이 파일을 import 하는 ASCII 트램폴린)
 *
 * 케이스: {375×812, 768×900, 1280×900} × {light, dark} — 한 페이지에서 1회 부팅·+1주×2 진행 후
 *        deviceMetrics/테마만 전환하며 캡처한다(진행 비용 1회).
 * 심각도: 768·1280 은 하드 게이트(exit 1). 375 는 정보 전용(모바일 폭은 아직 지원 범위 밖 —
 *        실측 근거만 축적하는 접힘 재론 재료, 2026-10-26 R10).
 *
 * 수집(축소판 — design 팀 논의 2026-10-23 합의):
 *   ① 구조: 가로 오버플로 · 상단 3존/상태바/fo-card 겹침 · 영역 클리핑 · 컨테이너 오버플로
 *      — 스크롤 인식(2026-10-27 접힘 재론): overflow-x auto/scroll 조상의 자식은 '클리핑'으로,
 *        스스로 스크롤되는 컨테이너는 '오버플로'로 오탐하지 않는다(regions.scrollers 로 별도 기록).
 *   ② 대비: 화면의 텍스트 요소 표본(컨테이너당 최대 12개) WCAG 대비비 + AA 위반 목록
 *   ③ console: exceptionThrown / console.error / Log.entryAdded(error) — 케이스별 귀속
 *   ④ aria 이름 없는 조작 요소 수
 *   ⑤ P1/P2 개편 3면(진행 버튼·결정 카드·메아리 스트립) rect — 스트립은 아직 없으면 null
 *
 * 출력:
 *   docs/uicheck-report.json  — 매 실행 현재값 (cases 배열)
 *   docs/baseline-ui.json     — 없으면 생성. 갱신하려면 트램폴린에서 globalThis.__uicheck = { update: true } 설정
 *
 * 세이브 무오염: KBO_GM.UI.init("KIA") 는 autoSave:false 메모리 컨텍스트 (gm-setup.js › initGame 실측).
 * 캐시 함정: Network.setCacheDisabled 를 goto 전에 적용한다 (인수인계 §6).
 *
 * 종료 코드: 1 = 하드 케이스(768·1280)의 구조 문제 또는 console 에러 발견 (기준선 대조와 무관).
 */
const { default: fs } = await import("node:fs");
const path = await import("node:path");
const { fileURLToPath } = await import("node:url");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const INDEX_URL = "http://127.0.0.1:8645/index.html?nocache=" + Date.now();

const CASES = [];
for (const w of [375, 768, 1280]) {
  const h = w <= 375 ? 812 : 900;
  for (const theme of ["light", "dark"]) CASES.push({ w, h, theme });
}
const HARD_WIDTHS = [768, 1280]; // 375 는 정보 전용

// 공간 이름: 기존 "kbo-gm-uicheck" 는 사용자 소유가 되어(2026-10-26) 새 이름으로 로테이션 — 소유 충돌 시 이 이름만 바꾸면 된다.
// (2026-11-20) uicheck6 공간의 p1 탭이 대기 타임아웃으로 깨져 7으로 로테이션.
const task = await taskSpace("kbo-gm-uicheck7");
const page = task.page("p1");

await page.cdp("Network.enable", {});
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
await page.cdp("Runtime.enable", {});
await page.cdp("Log.enable", {});
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });

// goto 의 load 대기는 15초 기본 — 디스크/서버 일시 지연에 죽지 않게 경고 후 계속(앱 준비는 아래 waitForFunction 이 판정)
await page.goto(INDEX_URL).catch((e) => {
  console.log("[uicheck] goto 경고: " + String((e && e.message) || e).split("\n")[0].slice(0, 140) + " — waitForFunction 으로 계속");
});
await page.waitForFunction(
  () => !!(window.KBO_GM && KBO_GM.UI && typeof KBO_GM.UI.init === "function"),
  undefined,
  { timeout: 30000 }
);

// 세이브 무오염 부팅 + 라이트 테마 고정(속성만 — 저장소 쓰기 없음)
const boot = await page.evaluate(() => {
  document.documentElement.setAttribute("data-theme", "light");
  try {
    const ctx = window.KBO_GM.UI.init("KIA");
    window.KBO_GM.UI.switchTab("pennant");
    return { ok: !!ctx, teamId: ctx && ctx.userTeamId, date: ctx && ctx.currentDate };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
});

// P1(주간 메아리) 이후 기준선은 '진행 후' 상태를 잰다 — +1주 ×2 진행(내용 결정적, 진행은 1회만).
// 실제 게임 시작일을 사용한다(2026-11-01 실제 로스터 도입 후에도 고정 날짜 대기로 멈추지 않도록).
const plusDays = (iso, days) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const week1Date = plusDays(boot.date, 7);
const week2Date = plusDays(boot.date, 14);
await page.click("#btnNextWeek");
await page.waitForFunction((expected) => window.KBO_GM.UI.state.ctx.currentDate === expected, week1Date, { timeout: 120000 });
await page.click("#btnNextWeek");
await page.waitForFunction(
  (expected) => window.KBO_GM.UI.state.ctx.currentDate === expected && document.getElementById("simOverlay").hidden !== false,
  week2Date,
  { timeout: 120000 }
);
await page.waitForTimeout(1200); // 렌더 안정 + 지연 에러 수집

const collectCase = (viewport) => {
  const out = { viewport };
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const rectOf = (el) => {
    const r = el.getBoundingClientRect();
    return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) };
  };
  const isVisible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    const cs = getComputedStyle(el);
    return cs.display !== "none" && cs.visibility !== "hidden" && +cs.opacity > 0.01;
  };
  const interArea = (a, b) => {
    const x = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
    const y = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    return { x, y, area: x * y };
  };
  // 서브픽셀 터치(0.1px 등)는 겹침이 아니다 — 양축 모두 1px 를 넘을 때만 문제로 본다.
  const realOverlap = (a, b) => { const r = interArea(a, b); return r.x > 1 && r.y > 1 ? r.area : 0; };
  const desc = (el) => {
    const cls = (el.className && typeof el.className === "string") ? "." + el.className.split(/\s+/)[0] : "";
    return el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + cls;
  };
  // 의도된 가로 스크롤(마스크 스트립·표 래퍼) 내부 — 클리핑/오버플로 판정에서 제외 (2026-10-27)
  const inScroller = (el) => {
    for (let n = el.parentElement; n; n = n.parentElement) {
      const ox = getComputedStyle(n).overflowX;
      if (ox === "auto" || ox === "scroll") return true;
    }
    return false;
  };

  /* ── ① 구조 ─────────────────────────────────────────── */
  const doc = document.documentElement;
  const structure = { issues: [], regions: {} };

  if (doc.scrollWidth > window.innerWidth + 1) {
    structure.issues.push(`가로 오버플로: 문서 ${doc.scrollWidth}px > 뷰포트 ${window.innerWidth}px`);
  }

  const zoneSelectors = { brand: ".brand-title", nav: ".area-nav", actions: ".top-bar .top-actions" };
  const zones = {};
  for (const [k, sel] of Object.entries(zoneSelectors)) {
    const el = document.querySelector(sel);
    if (el && isVisible(el)) zones[k] = rectOf(el);
  }
  const zk = Object.keys(zones);
  for (let i = 0; i < zk.length; i++) {
    for (let j = i + 1; j < zk.length; j++) {
      const a = realOverlap(zones[zk[i]], zones[zk[j]]);
      if (a > 0) structure.issues.push(`상단 겹침: ${zk[i]} ↔ ${zk[j]} (${Math.round(a)}px²)`);
    }
  }

  const statusCells = $$(".status-bar > *").filter(isVisible).map((el) => ({
    d: desc(el),
    label: ((el.querySelector(".sb-label") || el).textContent || "").trim().slice(0, 8),
    r: rectOf(el)
  }));
  structure.regions.statusCells = statusCells;
  for (let i = 0; i < statusCells.length; i++) {
    const a = statusCells[i].r;
    if (a.x < -1 || a.x + a.w > window.innerWidth + 1) structure.issues.push(`상태바 셀 클리핑: #${i + 1}(${statusCells[i].label}) x ${a.x}~${(a.x + a.w).toFixed(0)}`);
    for (let j = i + 1; j < statusCells.length; j++) {
      const ar = realOverlap(a, statusCells[j].r);
      if (ar > 0) structure.issues.push(`상태바 겹침: #${i + 1}(${statusCells[i].label}) ↔ #${j + 1}(${statusCells[j].label}) (${Math.round(ar)}px²)`);
    }
  }

  const navLinks = $$(".area-nav .area-link").filter(isVisible);
  structure.regions.areaLinks = navLinks.map((el) => ({ t: el.textContent.trim(), r: rectOf(el), scroller: inScroller(el) }));
  for (const l of structure.regions.areaLinks) {
    if (!l.scroller && (l.r.x < -1 || l.r.x + l.r.w > window.innerWidth + 1)) structure.issues.push(`영역 탭 클리핑: ${l.t} (x ${l.r.x}~${(l.r.x + l.r.w).toFixed(0)})`);
  }

  const foCards = $$(".fo-card").filter(isVisible).map((el) => ({ d: desc(el), r: rectOf(el) }));
  structure.regions.foCards = foCards;
  for (let i = 0; i < foCards.length; i++) {
    for (let j = i + 1; j < foCards.length; j++) {
      const a = realOverlap(foCards[i].r, foCards[j].r);
      if (a > 0) structure.issues.push(`단장실 카드 겹침: ${foCards[i].d} ↔ ${foCards[j].d} (${Math.round(a)}px²)`);
    }
  }

  const scrollerEls = [];
  for (const sel of [".top-bar", ".status-bar", ".area-nav", "#todaysTodoPanel", "#pennantWeeklyMatches", ".gm-container"]) {
    const el = document.querySelector(sel);
    if (!el || el.scrollWidth <= el.clientWidth + 1) continue;
    const own = getComputedStyle(el).overflowX;
    if (own === "auto" || own === "scroll") {
      scrollerEls.push({ d: sel, sw: el.scrollWidth, cw: el.clientWidth }); // 의도된 가로 스크롤 — 이슈 아님
      continue;
    }
    structure.issues.push(`컨테이너 오버플로: ${sel} (${el.scrollWidth} > ${el.clientWidth})`);
  }
  structure.regions.scrollers = scrollerEls;

  // P1/P2 개편 3면
  const pickRect = (sel) => { const el = document.querySelector(sel); return el && isVisible(el) ? rectOf(el) : null; };
  structure.regions.progressButtons = {
    day: pickRect("#btnNextDay"), week: pickRect("#btnNextWeek"), fourWeeks: pickRect("#btnNext4Weeks")
  };
  structure.regions.firstDecisionCard = pickRect("#todaysTodoPanel .decision") || pickRect("#todaysTodoPanel");
  structure.regions.echoStrip = pickRect("#weeklyEchoStrip"); // 스트립 도입 전에는 null
  out.structure = structure;

  /* ── ② 대비 ─────────────────────────────────────────── */
  const parseColor = (c) => {
    const m = /rgba?\(([^)]+)\)/.exec(c || "");
    if (!m) return null;
    const p = m[1].split(",").map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const lum = (c) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  const contrast = (a, b) => { const la = lum(a), lb = lum(b); const hi = Math.max(la, lb), lo = Math.min(la, lb); return (hi + 0.05) / (lo + 0.05); };
  const effBg = (el) => {
    let n = el;
    while (n && n.nodeType === 1) {
      const c = parseColor(getComputedStyle(n).backgroundColor);
      if (c && c.a > 0.95) return c;
      n = n.parentElement;
    }
    return { r: 255, g: 255, b: 255, a: 1 };
  };
  const hasDirectText = (el) => {
    for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent.trim().length > 0) return true;
    return false;
  };
  const samples = [];
  for (const csel of [".top-bar", ".status-bar", "#tab_pennant", ".sub-nav"]) {
    const root = document.querySelector(csel);
    if (!root) continue;
    let taken = 0;
    for (const el of root.querySelectorAll("*")) {
      if (taken >= 12) break;
      if (!["SPAN", "BUTTON", "H1", "H2", "H3", "H4", "SMALL", "STRONG", "B", "A", "DIV", "LABEL", "TD", "TH", "P"].includes(el.tagName)) continue;
      if (!hasDirectText(el) || !isVisible(el)) continue;
      const direct = (el.textContent || "").trim();
      if (/^[\d\s%·.,/()\-+]+$/.test(direct)) continue; // 숫자만 있는 칸 제외 — 색은 문자와 같고, 랜덤 컨텍스트 때문에 실행 간 변동 노이즈가 된다
      const cs = getComputedStyle(el);
      const fg = parseColor(cs.color);
      if (!fg) continue;
      const bg = effBg(el);
      const size = parseFloat(cs.fontSize);
      const bold = parseInt(cs.fontWeight, 10) >= 700;
      const large = size >= 24 || (size >= 18.66 && bold);
      const ratio = +contrast(fg, bg).toFixed(2);
      samples.push({
        el: desc(el),
        key: direct.replace(/\d+(?:[.,]\d+)*/g, "#"), // 대비 대조 키는 숫자를 #으로 정규화 — 랜덤 컨텍스트의 수치 변동은 색 신호가 아니다
        text: direct.slice(0, 14),
        ratio,
        px: Math.round(size),
        bold,
        req: large ? 3.0 : 4.5,
        pass: ratio >= (large ? 3.0 : 4.5)
      });
      taken++;
    }
  }
  out.contrast = {
    checked: samples.length,
    min: samples.length ? Math.min(...samples.map((s) => s.ratio)) : null,
    violations: samples.filter((s) => !s.pass),
    pairs: samples
  };

  /* ── ④ aria 이름 없는 조작 요소 ─────────────────────── */
  const noName = [];
  for (const el of $$("button, a, input, select")) {
    if (!isVisible(el)) continue;
    if (el.id === "bottomBar") continue; // EGO 브라우저가 body 에 주입하는 자체 UI (게임 마크업 아님 — 2026-10-23 round-02 실측)
    // 접근성 이름 계산은 표준(aria-label → aria-labelledby → label[for] → 감싼 <label> → 자기 텍스트)을 따른다.
    // 감싼 label 누락은 오탐이었다(uicheck 2026-11-14: 알림 설정 체크박스 4개가 label 래핑인데도 '이름 없음'으로 집계).
    const labelledBy = (el.getAttribute("aria-labelledby") || "").split(/\s+/)[0];
    const wrappingLabel = el.closest ? el.closest("label") : null;
    const name = (
      el.getAttribute("aria-label") ||
      (labelledBy && document.getElementById(labelledBy) ? "labelledby" : "") ||
      el.getAttribute("title") ||
      (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`) ? "label" : "") ||
      (wrappingLabel ? String(wrappingLabel.textContent || "").trim() : "") ||
      (el.textContent || "").trim()
    );
    if (!name) noName.push(desc(el));
  }
  out.ariaMissing = { count: noName.length, elements: noName.slice(0, 10) };

  return out;
};

/* ── console 이벤트 파서 (케이스별 귀속) ─────────────────── */
const parseConsoleEvents = (events) => {
  const consoleErrors = [];
  for (const ev of events) {
    const method = ev.method || ev.type || "";
    const p = ev.params || ev;
    if (method.includes("exceptionThrown")) {
      const d = (p.exceptionDetails && (p.exceptionDetails.exception?.description || p.exceptionDetails.text)) || "exception";
      consoleErrors.push("exception: " + String(d).split("\n")[0].slice(0, 160));
    } else if (method.includes("consoleAPICalled") && p.type === "error") {
      const msg = (p.args || []).map((a) => a.value ?? a.description ?? "").join(" ");
      consoleErrors.push("console.error: " + msg.slice(0, 160));
    } else if (method.includes("entryAdded") && p.entry && p.entry.level === "error") {
      const url = String(p.entry.url || "");
      if (/favicon\.ico/.test(url)) continue; // 브라우저 자동 요청 — 게임 리소스 아님
      consoleErrors.push("log: " + String(p.entry.text).slice(0, 140) + (url ? " @ …" + url.slice(-60) : ""));
    }
  }
  return consoleErrors;
};

/* ── 6케이스 캡처 ─────────────────────────────────────── */
const cases = [];
for (const c of CASES) {
  await page.evaluate((theme) => document.documentElement.setAttribute("data-theme", theme), c.theme);
  await page.cdp("Emulation.setDeviceMetricsOverride", { width: c.w, height: c.h, deviceScaleFactor: 1, mobile: c.w <= 375 });
  await page.events(); // 이전 잔여 이벤트 드레인
  await page.waitForTimeout(500); // 리플로우·미디어쿼리 정착
  // ★ 숨김/최소화 창에서는 CSS 트랜지션이 시작값에 멈춰(렌더 프레임 없음) 계산색이 중간 상태로 잡힐 수 있다
  //   (예: 다크 전환 직후 버튼 배경 0.15s 트랜지션 — 2026-10-26 R10 실측). 캡처 전에 유한 애니메이션/트랜지션을
  //   끝 상태로 점프시켜 '정착값'을 잰다 (무한 애니메이션은 스킵 — finish() 는 throw).
  await page.evaluate(() => {
    document.getAnimations().forEach((a) => {
      try {
        const t = a.effect && a.effect.getComputedTiming();
        if (!t || t.iterations !== Infinity) a.finish();
      } catch (e) {}
    });
  });
  await page.waitForTimeout(50);
  const collected = await page.evaluate(collectCase, { w: c.w, h: c.h });
  const consoleErrors = parseConsoleEvents(await page.events());
  const hard = HARD_WIDTHS.includes(c.w);
  cases.push({ ...collected, theme: c.theme, severity: hard ? "gate" : "info", consoleErrors });
}

const report = { generatedAt: new Date().toISOString(), boot, cases };

/* ── 저장·대조 ────────────────────────────────────────── */
const reportPath = path.join(ROOT, "docs", "uicheck-report.json");
const baselinePath = path.join(ROOT, "docs", "baseline-ui.json");
fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), "utf8");

const caseKey = (c) => `${c.viewport?.w ?? c.w}·${c.theme || "light"}`;
let hardIssues = 0;
for (const c of cases) {
  const issues = (c.structure?.issues || []).length + (c.consoleErrors || []).length;
  if (c.severity === "gate") hardIssues += issues;
  const tag = c.severity === "gate" ? "" : " (정보 전용)";
  console.log(
    `[uicheck] ${caseKey(c)}${tag} · 구조 ${(c.structure?.issues || []).length} · console ${(c.consoleErrors || []).length} · 대비 표본 ${c.contrast?.checked} (최저 ${c.contrast?.min}, AA 위반 ${c.contrast?.violations?.length}) · aria 누락 ${c.ariaMissing?.count}`
  );
  (c.structure?.issues || []).slice(0, 6).forEach((x) => console.log("  · " + x));
  (c.consoleErrors || []).slice(0, 6).forEach((x) => console.log("  · " + x));
}
console.log(`[uicheck] boot=${boot.ok ? "ok" : "FAIL " + boot.error}`);

const update = !!(globalThis.__uicheck && globalThis.__uicheck.update);
if (!fs.existsSync(baselinePath) || update) {
  fs.writeFileSync(baselinePath, JSON.stringify(report, null, 2), "utf8");
  console.log(`[uicheck] 기준선 ${update ? "갱신" : "기록"}: docs/baseline-ui.json (${cases.length}케이스)`);
} else {
  const base = JSON.parse(fs.readFileSync(baselinePath, "utf8"));
  if (!Array.isArray(base.cases)) {
    console.log("[uicheck] 기준선 구형식(1케이스) — 6케이스와 대조 불가. update 라운드로 재기록하세요 (globalThis.__uicheck = { update: true }).");
  } else {
    const diffs = [];
    const baseByKey = new Map(base.cases.map((c) => [caseKey(c), c]));
    for (const c of cases) {
      const k = caseKey(c);
      const b = baseByKey.get(k);
      if (!b) { diffs.push(`+케이스 추가: ${k} (기준선 기록 필요)`); continue; }
      const bIssues = new Set(b.structure?.issues || []);
      (c.structure?.issues || []).forEach((x) => { if (!bIssues.has(x)) diffs.push(`[${k}] +구조: ${x}`); });
      const cIssues = new Set(c.structure?.issues || []);
      (b.structure?.issues || []).forEach((x) => { if (!cIssues.has(x)) diffs.push(`[${k}] -구조: ${x}`); });
      const bErr = new Set(b.consoleErrors || []);
      (c.consoleErrors || []).forEach((x) => { if (!bErr.has(x)) diffs.push(`[${k}] +console: ${x}`); });
      const pairKey = (s) => s.el + "|" + (s.key || s.text);
      const bPairs = new Map((b.contrast?.pairs || []).map((s) => [pairKey(s), s]));
      for (const s of c.contrast?.pairs || []) {
        const bp = bPairs.get(pairKey(s));
        if (bp && Math.abs(bp.ratio - s.ratio) >= 0.05) diffs.push(`[${k}] ~대비 ${bp.ratio}→${s.ratio} (${s.el} "${s.text}")`);
      }
      const bEcho = b.structure?.regions?.echoStrip ? "표시" : "숨김";
      const cEcho = c.structure?.regions?.echoStrip ? "표시" : "숨김";
      if (bEcho !== cEcho) diffs.push(`[${k}] ~주간 메아리 스트립: ${bEcho} → ${cEcho}`);
      const bAria = b.ariaMissing?.count;
      if (bAria != null && bAria !== c.ariaMissing?.count) diffs.push(`[${k}] ~aria 누락 ${bAria}→${c.ariaMissing?.count}`);
    }
    console.log(diffs.length ? `[uicheck] 기준선 대조 — 변화 ${diffs.length}건:` : "[uicheck] 기준선 대조 — 변화 없음");
    diffs.slice(0, 60).forEach((x) => console.log("  " + x));
  }
}

// 반복 실행형 계기판 하네스 — 공간을 finish 하지 않고 유지한다(다음 실행이 같은 공간·p1 을 재사용, goto 로 리로드).
if (hardIssues > 0) {
  console.log(`[uicheck] 하드 이슈 ${hardIssues}건 (gate 케이스) — 확인 필요`);
  process.exitCode = 1;
}
console.log("[uicheck] done");
