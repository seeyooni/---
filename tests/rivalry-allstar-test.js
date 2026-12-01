/* Rivalry Series & All-Star Game v2 unit + integration tests (TDD) */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function loadGameSandbox() {
  const sandbox = {
    console,
    Math,
    Date,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Map,
    Set,
    RegExp,
    Error,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    setTimeout,
    clearTimeout
  };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  vm.createContext(sandbox);

  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const scripts = [...html.matchAll(/<script\s+src="(src\/gm-[^"]+\.js)"/g)].map((m) => m[1]);
  for (const rel of scripts) {
    if (path.basename(rel).startsWith("gm-ui")) continue;
    const code = fs.readFileSync(path.join(ROOT, rel), "utf8");
    vm.runInContext(code, sandbox, { filename: rel });
  }
  return sandbox;
}

let passed = 0;
let failed = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`PASS: ${name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL: ${name}\n  ${err && err.stack ? err.stack : err}`);
    failed++;
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg || "Assertion failed");
}

function makeMockTeam(id, name, overrides = {}) {
  const players1G = overrides.roster1G || [
    { id: `${id}_p1`, name: `${id}타자1`, pos: "CF", type: "batter", morale: 65, age: 25, awards: [], getTrueOvr: () => 82, getWar: () => 2.5, rec: { hr: 14 }, stats: { pow: 82 } },
    { id: `${id}_p2`, name: `${id}투수1`, pos: "SP", type: "pitcher", morale: 65, age: 27, awards: [], getTrueOvr: () => 84, getWar: () => 3.0, rec: { ip: 90, era: 2.8 }, stats: { vel: 85 } }
  ];
  return {
    id,
    name,
    budget: overrides.budget ?? 3500000,
    fanRatio: overrides.fanRatio ?? 60,
    ownerTrust: overrides.ownerTrust ?? 70,
    record: overrides.record || { w: 40, l: 40, d: 0 },
    roster1G: players1G,
    weeklyFinance: overrides.weeklyFinance || {},
    getAllPlayers() { return this.roster1G; }
  };
}

function makeMockCtx(overrides = {}) {
  const ids = [
    ["KIA", "광주 고양이즈"], ["SAM", "대구 표범즈"], ["LG", "서울 쌍둥이즈"], ["DOO", "잠실 판다즈"],
    ["KT", "수원 도깨비즈"], ["SSG", "인천 물범즈"], ["LOT", "부산 갈매기즈"], ["HAN", "대전 송골매즈"],
    ["NC", "창원 도마뱀즈"], ["KIW", "고척 용사즈"]
  ];
  const kboTeams = overrides.kboTeams || ids.map(([id, name]) => makeMockTeam(id, name));
  return {
    currentYear: overrides.currentYear ?? 2025,
    currentWeek: overrides.currentWeek ?? 8,
    currentDate: overrides.currentDate || "2025-05-20",
    userTeamId: overrides.userTeamId || "LG",
    kboTeams,
    getTeamById(id) { return this.kboTeams.find((t) => t.id === id) || null; },
    getUserTeam() { return this.getTeamById(this.userTeamId); }
  };
}

const sb = loadGameSandbox();
const GM = sb.KBO_GM;

test("1. FIXED_RIVALRIES covers all 10 KBO teams and getRivalryInfo is symmetric", () => {
  assert(GM && GM.Events, "KBO_GM.Events must be registered");
  const allTeams = ["KIA", "SAM", "LG", "DOO", "KT", "SSG", "LOT", "HAN", "NC", "KIW"];
  const covered = new Set();
  GM.Events.FIXED_RIVALRIES.forEach((r) => {
    covered.add(r.teamA);
    covered.add(r.teamB);
  });
  allTeams.forEach((id) => assert(covered.has(id), `Missing team ${id} in FIXED_RIVALRIES`));

  const ctx = makeMockCtx();
  const ab = GM.Events.getRivalryInfo(ctx, "LG", "DOO");
  const ba = GM.Events.getRivalryInfo(ctx, "DOO", "LG");
  assert(ab.isRivalry === true && ba.isRivalry === true, "LG-DOO must be a rivalry");
  assert(ab.name === "잠실 더비" && ba.name === "잠실 더비", `Expected 잠실 더비, got ${ab.name}`);
  assert(ab.intensity === "HIGH" && ab.pairKey === ba.pairKey, "PairKey and HIGH intensity must match");

  const non = GM.Events.getRivalryInfo(ctx, "HAN", "KT");
  assert(non.isRivalry === false, "HAN-KT should not be a fixed rivalry");
});

test("2. Dynamic rivalries: KS_REMATCH and late-season PENNANT_RACE", () => {
  const ctx = makeMockCtx({ currentWeek: 10 });
  GM.Events.recordKoreanSeriesMatchup(ctx, "KIA", "LG");
  const ksInfo = GM.Events.getRivalryInfo(ctx, "KIA", "LG");
  assert(ksInfo.isRivalry === true && ksInfo.intensity === "HIGH", "KS rematch must be HIGH rivalry");
  assert(ksInfo.tags.includes("KS_REMATCH"), "Should include KS_REMATCH tag");

  GM.Events.recordKoreanSeriesMatchup(ctx, "LG", "DOO");
  const bothInfo = GM.Events.getRivalryInfo(ctx, "LG", "DOO");
  assert(bothInfo.name.includes("잠실 더비") && bothInfo.name.includes("KS 리매치"), `Expected combined name, got ${bothInfo.name}`);

  // Pennant race: week >= 15, 1st vs 2nd within 2.5 GB
  const ctxLate = makeMockCtx({ currentWeek: 18 });
  ctxLate.getTeamById("HAN").record = { w: 62, l: 40, d: 0 };
  ctxLate.getTeamById("KT").record = { w: 60, l: 42, d: 0 }; // 2.0 GB
  const raceInfo = GM.Events.getRivalryInfo(ctxLate, "HAN", "KT");
  assert(raceInfo.isRivalry === true && raceInfo.intensity === "HIGH" && raceInfo.tags.includes("PENNANT_RACE"), "1st vs 2nd within 2.5GB after week 15 must trigger PENNANT_RACE");
});

test("3. settleWeeklyRivalries applies sweep/series bonuses, attendance revenue, and clamps 0..100", () => {
  const ctx = makeMockCtx({ userTeamId: "LG" });
  const lg = ctx.getTeamById("LG");
  const doo = ctx.getTeamById("DOO");
  lg.fanRatio = 97; // test clamp at 100
  doo.fanRatio = 2; // test clamp at 0
  const lgBudgetBefore = lg.budget;

  // LG sweeps DOO 3-0 at home (HIGH rivalry: 잠실 더비)
  const matches = [
    { homeId: "LG", awayId: "DOO", homeScore: 5, awayScore: 2 },
    { homeId: "LG", awayId: "DOO", homeScore: 4, awayScore: 1 },
    { homeId: "LG", awayId: "DOO", homeScore: 7, awayScore: 3 }
  ];
  const rep = GM.Events.settleWeeklyRivalries(ctx, matches);
  assert(rep && Array.isArray(rep.userHighlights) && rep.userHighlights.length === 1, "User highlight expected");
  assert(rep.userHighlights[0].sweep === true && rep.userHighlights[0].result === "SWEEP_WIN", "Expected SWEEP_WIN");
  assert(lg.budget === lgBudgetBefore + 36000, `Expected +36000 budget (3 HIGH home games), got ${lg.budget - lgBudgetBefore}`);
  assert(lg.fanRatio === 100, `Expected clamped 100, got ${lg.fanRatio}`);
  assert(doo.fanRatio === 0, `Expected clamped 0, got ${doo.fanRatio}`);
  assert(lg.ownerTrust === 73, `Expected ownerTrust +3 (73), got ${lg.ownerTrust}`);
  assert(doo.ownerTrust === 68, `Expected ownerTrust -2 (68), got ${doo.ownerTrust}`);
  assert(lg.roster1G[0].morale === 69, `Expected LG morale +4 (69), got ${lg.roster1G[0].morale}`);
  assert(doo.roster1G[0].morale === 62, `Expected DOO morale -3 (62), got ${doo.roster1G[0].morale}`);

  const sRec = ctx.rivalryState.seasonRecords["DOO_LG"];
  const aRec = ctx.rivalryState.allTimeRecords["DOO_LG"];
  assert(sRec && sRec.wB === 3 && sRec.wA === 0, "Season record should record LG 3 wins");
  assert(aRec && aRec.wB === 3 && aRec.wA === 0, "All-time record should record LG 3 wins");
});

test("4. Legacy save compatibility & seasonYear rollover resets seasonRecords while preserving allTimeRecords", () => {
  const ctx = makeMockCtx({ currentYear: 2025 });
  delete ctx.rivalryState;
  const st = GM.Events.ensureEventState(ctx);
  assert(st && st.seasonYear === 2025 && typeof st.seasonRecords === "object", "ensureEventState must initialize");

  GM.Events.recordKoreanSeriesMatchup(ctx, "KIA", "SAM");
  GM.Events.settleWeeklyRivalries(ctx, [
    { homeId: "KIA", awayId: "SAM", homeScore: 6, awayScore: 2 },
    { homeId: "KIA", awayId: "SAM", homeScore: 3, awayScore: 5 }
  ]);
  assert(ctx.rivalryState.seasonRecords["KIA_SAM"].wA === 1, "2025 season record recorded");

  // Roll over to 2026
  ctx.currentYear = 2026;
  GM.Events.ensureEventState(ctx);
  assert(ctx.rivalryState.seasonYear === 2026, "seasonYear updated to 2026");
  assert(Object.keys(ctx.rivalryState.seasonRecords).length === 0, "seasonRecords reset on new year");
  assert(ctx.rivalryState.allTimeRecords["KIA_SAM"].wA === 1, "allTimeRecords preserved across years");
  assert(Array.isArray(ctx.rivalryState.lastKsPair) && ctx.rivalryState.lastKsPair.length === 2, "lastKsPair preserved");
});

console.log(`\nSummary: ${passed}/${passed + failed} passed`);
if (failed > 0) process.exit(1);
