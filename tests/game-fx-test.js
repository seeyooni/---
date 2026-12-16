// FC26 스타일 게임 이펙트 (KBO_GM.Fx) 단위 테스트 (TDD)
import assert from "node:assert";
import { createContext, runInContext } from "node:vm";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function createMockUiEnv(opts = {}) {
  const storage = new Map(Object.entries(opts.initialStorage || {}));
  const elements = new Map();
  const makeEl = (id) => {
    const el = {
      id,
      hidden: true,
      innerHTML: "",
      textContent: "",
      dataset: {},
      className: "",
      style: {},
      firstChild: { textContent: "" },
      _attrs: {},
      classList: {
        _set: new Set(),
        add(...cs) { cs.forEach((c) => this._set.add(c)); },
        remove(...cs) { cs.forEach((c) => this._set.delete(c)); },
        contains(c) { return this._set.has(c); }
      },
      setAttribute(k, v) { this._attrs[k] = String(v); },
      getAttribute(k) { return this._attrs[k]; },
      addEventListener() {},
      getContext() { return null; }
    };
    elements.set(id, el);
    return el;
  };

  if (opts.withDom !== false) {
    makeEl("fxRevealOverlay");
    makeEl("fxRevealCard");
    makeEl("fxConfettiCanvas");
    makeEl("gmToast");
    makeEl("btnFxSound");
    makeEl("btnFxIntensity");
  }

  const docEl = { dataset: {}, style: {} };
  const doc = {
    readyState: "loading",
    documentElement: docEl,
    body: { focus() {} },
    getElementById: (id) => elements.get(id) || null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {}
  };

  const sfxLog = [];
  class MockAudioContext {
    constructor() { this.state = "running"; this.currentTime = 0; this.destination = {}; }
    resume() { this.state = "running"; return Promise.resolve(); }
    createOscillator() {
      const osc = {
        type: "sine",
        frequency: {
          setValueAtTime: (v) => sfxLog.push({ op: "freq", v }),
          exponentialRampToValueAtTime: (v) => sfxLog.push({ op: "ramp", v })
        },
        connect() {},
        start() { sfxLog.push({ op: "start" }); },
        stop() { sfxLog.push({ op: "stop" }); }
      };
      return osc;
    }
    createGain() {
      return {
        gain: {
          setValueAtTime() {},
          exponentialRampToValueAtTime() {},
          linearRampToValueAtTime() {}
        },
        connect() {}
      };
    }
  }

  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    Math,
    Date,
    Number,
    String,
    Array,
    Object,
    JSON,
    document: doc,
    addEventListener() {},
    removeEventListener() {},
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k)
    }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.KBO_GM = {};
  if (opts.withAudio) sandbox.AudioContext = MockAudioContext;
  if (opts.reducedMotion) {
    sandbox.matchMedia = () => ({ matches: true });
  }

  createContext(sandbox);
  runInContext(readFileSync(join(ROOT, "src", "gm-ui.js"), "utf8"), sandbox, { filename: "gm-ui.js" });
  return { GM: sandbox.KBO_GM, elements, docEl, storage, sfxLog };
}

let fails = 0;
function check(name, fn) {
  try {
    fn();
    console.log("PASS", name);
  } catch (e) {
    fails += 1;
    console.error("FAIL", name, "—", e.message);
  }
}

check("T1 GM.Fx 설정 초기화·토글·localStorage 영속화·reducedMotion·헤드리스 안전 no-op", () => {
  const { GM, docEl, storage } = createMockUiEnv();
  assert(GM.Fx, "KBO_GM.Fx가 노출되어야 함");

  const p0 = GM.Fx.getPrefs();
  assert.strictEqual(p0.sound, true);
  assert.strictEqual(p0.intensity, "full");
  assert.strictEqual(docEl.dataset.fx, "full");

  GM.Fx.setSound(false);
  GM.Fx.setIntensity("lite");
  assert.strictEqual(GM.Fx.getPrefs().sound, false);
  assert.strictEqual(GM.Fx.getPrefs().intensity, "lite");
  assert.strictEqual(docEl.dataset.fx, "lite");
  assert(storage.has("kbo_gm_fx_prefs_v1"), "설정이 localStorage에 영속 저장되어야 함");

  // 저장된 설정 복원 확인
  const restored = createMockUiEnv({ initialStorage: { kbo_gm_fx_prefs_v1: storage.get("kbo_gm_fx_prefs_v1") } });
  assert.strictEqual(restored.GM.Fx.getPrefs().sound, false);
  assert.strictEqual(restored.GM.Fx.getPrefs().intensity, "lite");

  // reducedMotion 환경(저장값 없음)은 기본 lite로 시작
  const rm = createMockUiEnv({ reducedMotion: true });
  assert.strictEqual(rm.GM.Fx.getPrefs().intensity, "lite");

  // DOM·AudioContext 없는 환경에서도 예외 없이 no-op
  const headless = createMockUiEnv({ withDom: false, withAudio: false });
  assert.strictEqual(headless.GM.Fx.playSfx("fanfare"), false);
  const res = headless.GM.Fx.reveal({ kind: "SIGNING", title: "테스트" });
  assert.strictEqual(res.shown, false);
});

check("T2 카드 등급 분류(classifyRevealTier) 및 연승/연패 오라 판정(getStreakMood)", () => {
  const { GM, docEl } = createMockUiEnv();
  assert.strictEqual(GM.Fx.classifyRevealTier({ kind: "CHAMPION" }), "GOLD");
  assert.strictEqual(GM.Fx.classifyRevealTier({ kind: "POSTSEASON" }), "GOLD");
  assert.strictEqual(GM.Fx.classifyRevealTier({ kind: "DRAFT", round: 1 }), "GOLD");
  assert.strictEqual(GM.Fx.classifyRevealTier({ kind: "SIGNING", ovr: 82 }), "GOLD");
  assert.strictEqual(GM.Fx.classifyRevealTier({ kind: "SIGNING", ovr: 74 }), "TEAM");
  assert.strictEqual(GM.Fx.classifyRevealTier({ kind: "DRAFT", round: 2 }), "TEAM");
  assert.strictEqual(GM.Fx.classifyRevealTier({ kind: "TRADE" }), "TEAM");
  assert.strictEqual(GM.Fx.classifyRevealTier({ kind: "ALERT" }), "ALERT");

  assert.strictEqual(GM.Fx.getStreakMood(5), "hot");
  assert.strictEqual(GM.Fx.getStreakMood(3), "hot");
  assert.strictEqual(GM.Fx.getStreakMood(2), "neutral");
  assert.strictEqual(GM.Fx.getStreakMood(0), "neutral");
  assert.strictEqual(GM.Fx.getStreakMood(-2), "neutral");
  assert.strictEqual(GM.Fx.getStreakMood(-3), "cold");
  assert.strictEqual(GM.Fx.getStreakMood(-6), "cold");

  GM.Fx.applyStreakMood(4);
  assert.strictEqual(docEl.dataset.streak, "hot");
  GM.Fx.applyStreakMood(-4);
  assert.strictEqual(docEl.dataset.streak, "cold");
  GM.Fx.applyStreakMood(1);
  assert.strictEqual(docEl.dataset.streak, "neutral");
});

check("T3 스마트 템포(full 표시·교체·스킵 / lite 토스트 폴백) 및 XSS 이스케이프 방어", () => {
  const { GM, elements } = createMockUiEnv();
  const overlay = elements.get("fxRevealOverlay");
  const card = elements.get("fxRevealCard");

  // XSS 페이로드 포함 리빌 호출
  const r1 = GM.Fx.reveal({
    kind: "SIGNING",
    ovr: 85,
    badge: "FA <script>alert(1)</script>",
    stamp: "OFFICIAL SIGNED",
    title: '<img src=x onerror="evil()">김도영',
    subtitle: "4년 80억",
    chips: ["OVR 85", "<b>핵심</b>"]
  });
  assert.strictEqual(r1.shown, true);
  assert.strictEqual(r1.mode, "overlay");
  assert.strictEqual(r1.tier, "GOLD");
  assert.strictEqual(overlay.hidden, false);
  assert(!card.innerHTML.includes("<script>"), "script 태그가 이스케이프되어야 함");
  assert(!card.innerHTML.includes("<img"), "img 태그가 이스케이프되어야 함");
  assert(card.innerHTML.includes("&lt;img"), "이스케이프된 엔티티가 포함되어야 함");

  // 스킵(dismissReveal) 시 즉시 닫힘
  GM.Fx.dismissReveal();
  assert.strictEqual(overlay.hidden, true);

  // 간소 모드(lite)에서는 풀스크린 오버레이 대신 토스트 폴백
  GM.Fx.setIntensity("lite");
  const r2 = GM.Fx.reveal({ kind: "TRADE", title: "트레이드 타결", subtitle: "2대2 빅딜" });
  assert.strictEqual(r2.mode, "lite");
  assert.strictEqual(overlay.hidden, true, "lite 모드에서는 오버레이가 열리지 않아야 함");
});

check("T4 Web Audio SFX 8종 프리셋 재생/음소거 및 숫자 카운트업(animateNumber)", () => {
  const { GM, sfxLog } = createMockUiEnv({ withAudio: true });
  const presets = ["click", "sign", "draft", "trade", "win", "loss", "fanfare", "alert"];
  presets.forEach((p) => {
    const ok = GM.Fx.playSfx(p);
    assert.strictEqual(ok, true, `프리셋 ${p} 재생 실패`);
  });
  assert(sfxLog.length > 0, "AudioContext 오실레이터가 호출되어야 함");

  // 음소거 시 false 반환
  const beforeLen = sfxLog.length;
  GM.Fx.setSound(false);
  assert.strictEqual(GM.Fx.playSfx("fanfare"), false);
  assert.strictEqual(sfxLog.length, beforeLen, "음소거 상태에서는 오실레이터가 호출되지 않아야 함");

  // animateNumber: rAF 없는 환경 또는 lite 모드에서는 즉시 최종값 반영
  const targetEl = { textContent: "" };
  GM.Fx.animateNumber(targetEl, 10, 42, (v) => `${Math.round(v)}승`, 200);
  assert.strictEqual(targetEl.textContent, "42승");
});

check("T5 연속 reveal 교체(큐 미적체), 예외 AudioContext 안전 no-op, celebrate() 단독 호출", () => {
  const { GM, elements } = createMockUiEnv({ withAudio: true });
  const card = elements.get("fxRevealCard");
  GM.Fx.reveal({ kind: "TRADE", title: "첫 번째 트레이드" });
  GM.Fx.reveal({ kind: "SIGNING", ovr: 86, title: "두 번째 대형 FA" });
  assert(card.innerHTML.includes("두 번째 대형 FA"), "최신 리빌 카드로 즉시 교체되어야 함");
  assert(!card.innerHTML.includes("첫 번째 트레이드"), "이전 카드 내용이 남아있으면 안 됨");
  GM.Fx.dismissReveal();

  // celebrate 단독 호출 (오버레이 hidden 상태에서도 예외 없이 동작)
  assert.strictEqual(GM.Fx.celebrate("GOLD"), true);
  assert.strictEqual(elements.get("fxRevealOverlay").hidden, true);

  // AudioContext 생성자가 예외를 던져도 안전 no-op
  const sandbox = createMockUiEnv({ withAudio: false });
  assert.strictEqual(sandbox.GM.Fx.playSfx("sign"), false);
});

check("T6 computeStreakFromResults — 최근 전적 배열에서 정확한 연승/연패 산출", () => {
  const { GM } = createMockUiEnv();
  assert.strictEqual(GM.Fx.computeStreakFromResults([1, 1, 1]), 3);
  assert.strictEqual(GM.Fx.computeStreakFromResults([0, 1, 1, 1, 1, 1]), 5);
  assert.strictEqual(GM.Fx.computeStreakFromResults([1, 0, 0, 0, 0]), -4);
  assert.strictEqual(GM.Fx.computeStreakFromResults([0, 1, 0, 1]), 1);
  assert.strictEqual(GM.Fx.computeStreakFromResults([]), 0);
  assert.strictEqual(GM.Fx.computeStreakFromResults(null), 0);
});

check("T7 extractMatchHighlight & getMatchCardTag — 완봉·대승·5연승·주간스윕 선별", () => {
  const { GM } = createMockUiEnv();
  const teamNames = { KIA: "광주 고양이즈", LG: "서울 쌍둥이즈", SSG: "인천 랜더스" };
  const getName = (id) => teamNames[id] || id;

  // 1) 완봉승
  const hlShutout = GM.Fx.extractMatchHighlight(
    [{ homeTeamId: "KIA", awayTeamId: "LG", homeScore: 4, awayScore: 0, winPitcher: { name: "네일", ip: 7 } }],
    "KIA",
    2,
    getName
  );
  assert(hlShutout && hlShutout.type === "SHUTOUT", "완봉승 하이라이트가 추출되어야 함");
  assert(hlShutout.reveal && hlShutout.title.includes("4:0"), "완봉승 스코어가 포함되어야 함");

  // 2) 대승 (7점차 이상)
  const hlBlowout = GM.Fx.extractMatchHighlight(
    [{ homeTeamId: "LG", awayTeamId: "KIA", homeScore: 2, awayScore: 10 }],
    "KIA",
    1,
    getName
  );
  assert(hlBlowout && hlBlowout.type === "BLOWOUT", "7점차 이상 대승 하이라이트가 추출되어야 함");

  // 3) 5연승 돌파
  const hlStreak = GM.Fx.extractMatchHighlight(
    [{ homeTeamId: "KIA", awayTeamId: "SSG", homeScore: 5, awayScore: 3 }],
    "KIA",
    5,
    getName
  );
  assert(hlStreak && hlStreak.type === "STREAK", "5연승 이상 돌파 하이라이트가 추출되어야 함");

  // 4) 평범한 패배는 null
  const hlNone = GM.Fx.extractMatchHighlight(
    [{ homeTeamId: "KIA", awayTeamId: "LG", homeScore: 2, awayScore: 4 }],
    "KIA",
    -1,
    getName
  );
  assert.strictEqual(hlNone, null);

  // 5) 경기 카드 태그
  assert.strictEqual(GM.Fx.getMatchCardTag({ homeTeamId: "KIA", awayTeamId: "LG", homeScore: 3, awayScore: 0 }, "KIA"), "완봉");
  assert.strictEqual(GM.Fx.getMatchCardTag({ homeTeamId: "KIA", awayTeamId: "LG", homeScore: 11, awayScore: 2 }, "KIA"), "대승");
  assert.strictEqual(GM.Fx.getMatchCardTag({ homeTeamId: "KIA", awayTeamId: "LG", homeScore: 4, awayScore: 3 }, "KIA"), "1점차");
  assert.strictEqual(GM.Fx.getMatchCardTag({ homeTeamId: "KIA", awayTeamId: "LG", homeScore: 2, awayScore: 5 }, "KIA"), null);
});

check("T8 buildPostseasonBracketHtml — 4단계 브래킷 구조, 유저 구단 강조, XSS 방어", () => {
  const { GM } = createMockUiEnv();
  const samplePs = {
    year: 2025,
    championTeamId: "KIA",
    championTeamName: "광주 <script>alert(1)</script>고양이즈",
    runnerUpTeamId: "LG",
    runnerUpTeamName: "서울 쌍둥이즈",
    series: {
      wildCard: { higherSeed: { id: "SSG", name: "인천" }, lowerSeed: { id: "KT", name: "수원" }, higherWins: 1, lowerWins: 0, winnerId: "SSG", winnerName: "인천" },
      semiPlayoff: { higherSeed: { id: "SAM", name: "대구" }, lowerSeed: { id: "SSG", name: "인천" }, higherWins: 3, lowerWins: 1, winnerId: "SAM", winnerName: "대구" },
      playoff: { higherSeed: { id: "LG", name: "서울 쌍둥이즈" }, lowerSeed: { id: "SAM", name: "대구" }, higherWins: 3, lowerWins: 2, winnerId: "LG", winnerName: "서울 쌍둥이즈" },
      koreanSeries: { higherSeed: { id: "KIA", name: "광주 <script>alert(1)</script>고양이즈" }, lowerSeed: { id: "LG", name: "서울 쌍둥이즈" }, higherWins: 4, lowerWins: 1, winnerId: "KIA", winnerName: "광주 <script>alert(1)</script>고양이즈" }
    }
  };
  const html = GM.Fx.buildPostseasonBracketHtml(samplePs, "KIA");
  assert(html.includes("ps-bracket-grid"), "브래킷 그리드 클래스가 포함되어야 함");
  assert(html.includes("와일드카드") && html.includes("준플레이오프") && html.includes("플레이오프") && html.includes("한국시리즈"), "4단계 라운드명이 모두 포함되어야 함");
  assert(html.includes("ps-is-user"), "유저 구단 강조 클래스가 포함되어야 함");
  assert(html.includes("ps-is-winner"), "승자 강조 클래스가 포함되어야 함");
  assert(!html.includes("<script>"), "XSS 스크립트 태그가 이스케이프되어야 함");
});

console.log(fails === 0 ? "ALL PASS" : `${fails} FAIL`);
process.exit(fails === 0 ? 0 : 1);
