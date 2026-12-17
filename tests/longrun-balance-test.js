// [20시즌 밸런스] 성장 상한 편차(GROWTH_CAP_SHAPE) 회귀 — 성장이 끝난 뒤 남는 능력치 프로파일이
//  시드 로스터와 어긋나면(투수 구속 소멸·타자 파워만 잔존) 리그 OPS·ERA가 장기 인플레된다.
//  실측: 상한 균일 시 20시즌 뒤 OPS .722→.804 · ERA 4.07→5.23.
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");

function loadGame() {
  const sandbox = {
    console, Math, Date, Number, String, Array, Object, Map, Set, JSON, Boolean, isNaN, isFinite,
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} }
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.document = undefined;
  const idx = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  for (const m of idx.matchAll(/<script src="src\/(gm-[a-z0-9-]+\.js)"><\/script>/g)) {
    if (m[1].startsWith("gm-ui")) continue;
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, "src", m[1]), "utf8"), sandbox, { filename: m[1] });
  }
  return sandbox.KBO_GM;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const GM = loadGame();
const POT = 80; // eliteSlowdownAt(82) 벽에 걸리지 않아 성장이 끝까지 진행되는 잠재력

function develop(id, pos, type, seed) {
  const st = {};
  for (const k of [...GM.P_KEYS, ...GM.B_KEYS]) st[k] = 55;
  const p = new GM.Player({ id, name: id, pos, type, age: 20, potential: POT, status: "1GUN", st });
  p.rec = type === "pitcher" ? { ip: 150 } : { pa: 500 };
  const rng = mulberry32(seed);
  for (let i = 0; i < 40; i++) p.applyYearlyDevelopment(rng);
  return p;
}

const sp = develop("probe_sp", "SP", "pitcher", 7);
const dh = develop("probe_dh", "DH", "batter", 8);
const ss = develop("probe_ss", "SS", "batter", 9);

assert(sp.getTrueOvr() >= POT - 3, `성장이 잠재력 근처까지 도달해야 함 (${sp.getTrueOvr()})`);
assert(sp.st.velo >= POT + 4, `투수 velo 상한은 잠재력+6 이상 (velo ${sp.st.velo})`);
assert(sp.st.velo - sp.st.control >= 5, `강속구 프로파일 유지 (velo ${sp.st.velo} vs control ${sp.st.control})`);
assert(sp.st.control <= POT + 3, `투수 control 상한은 잠재력+3 (control ${sp.st.control})`);
assert(dh.st.power < dh.st.contact, `중심타자 power 상한은 contact보다 낮아야 함 (${dh.st.contact}/${dh.st.power})`);
assert(dh.st.power <= POT + 2, `타자 power 상한 = 잠재력+1 이하 (power ${dh.st.power})`);
assert(ss.st.power + 3 <= ss.st.contact, `상단 수비형도 power 상한은 낮음 (${ss.st.contact}/${ss.st.power})`);

// [20시즌 밸런스] 드래프트 지명 비율 — 시드 선수단과 같은 투수 50%를 공급해야 장기적으로
//  노장 투수로 이닝을 메우지 않는다(투수 27% 공급 시 20시즌 뒤 유효 구속 80.8→69.5 · ERA 4.07→5.34).
const mix = GM.DRAFT_POSITION_MIX;
assert(Array.isArray(mix) && mix.length > 0, "DRAFT_POSITION_MIX 가 정의되어야 함");
const pitcherShare = mix.filter((p) => GM.POSITIONS[p] && GM.POSITIONS[p].group === "pitcher").length / mix.length;
assert(pitcherShare >= 0.45 && pitcherShare <= 0.55, `지명 비율의 투수 비중은 45~55% (${(pitcherShare * 100).toFixed(1)}%)`);

const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false, rng: mulberry32(2026) });
const pool = ctx.draftPool || [];
const poolShare = pool.filter((p) => p.type === "pitcher").length / Math.max(1, pool.length);
assert(Math.abs(poolShare - pitcherShare) <= 0.06, `드래프트 풀 투수 비중이 지명 비율과 같아야 함 (${(poolShare * 100).toFixed(1)}% vs ${(pitcherShare * 100).toFixed(1)}%)`);

console.log(`PASS longrun balance (SP velo/ctrl ${sp.st.velo}/${sp.st.control} · DH con/pow ${dh.st.contact}/${dh.st.power} · 지명 투수 ${(poolShare * 100).toFixed(1)}%)`);
