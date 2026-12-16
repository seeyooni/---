// 소크20 공용 로더 — 감사 프로브 _lib.js와 동일 패턴 (읽기 전용)
import { createContext, runInContext } from "node:vm";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
let lastLoadErrors = [];

function loadGM() {
  const ctx = { console, Math }; // 테스트에서 Math.random 시드를 고정할 수 있도록 호스트 Math 공유
  ctx.globalThis = ctx;
  createContext(ctx);
  const loadErrors = [];
  [
    "gm-schema.js", "gm-match-sim.js", "gm-weekly-sim.js", "gm-setup.js", "gm-test-runner.js", "gm-draft.js", "gm-dept-heads.js",
    "gm-economy.js", "gm-frontoffice.js", "gm-spring-camp.js", "gm-retro.js", "gm-offseason.js", "gm-nonfa.js",
    "gm-storage.js", "gm-extensions.js", "gm-national-team.js", "gm-legacy.js", "gm-ai-gm.js"
  ].forEach((f) => {
    try { runInContext(readFileSync(join(ROOT, "src", f), "utf8"), ctx, { filename: f }); }
    catch (e) { loadErrors.push(f); console.log("[load-skip] " + f + ": " + String(e).slice(0, 140)); }
  });
  ctx.KBO_GM.__loadErrors = loadErrors;
  lastLoadErrors = loadErrors;
  return ctx.KBO_GM;
}

// 결정론 RNG (mulberry32 표준 구현)
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export { loadGM, mulberry32 };
