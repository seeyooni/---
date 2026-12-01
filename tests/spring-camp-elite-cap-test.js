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

const GM = loadGame();
const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
const team = ctx.getUserTeam();

function makeProbe(id, ovrVal, pot) {
  const p = new GM.Player({
    id, name: id, pos: "3B", type: "batter", age: 27, potential: pot, status: "1GUN",
    st: { contact: ovrVal, power: ovrVal, eye: ovrVal, defense: ovrVal, speed: ovrVal }
  });
  p.tp = { contact: 0, power: 0, eye: 0, defense: 0, speed: 0 };
  p.injury = { active: false, weeksLeft: 0 };
  return p;
}

const pNormal = makeProbe("probe_78", 78, 86); // trueOvr < 82 → 1.0x
const pMid = makeProbe("probe_82", 82, 90);    // trueOvr 82~83 → 0.65x
const pElite = makeProbe("probe_85", 85, 93);  // trueOvr >= 84 → 0.35x (all same headroom=8, age=27)

team.roster1G = [pNormal, pMid, pElite];
team.roster2G = [];
team.rosterDev = [];
ctx.kboTeams = [team];

GM.SpringCamp.runSpringCamp(ctx, { userCampLocation: "OKINAWA", trainingFocus: "BALANCED", rng: () => 0.5 });

const tpSum = (p) => Object.values(p.tp || {}).reduce((s, v) => s + v, 0);
const gainNormal = tpSum(pNormal);
const gainMid = tpSum(pMid);
const gainElite = tpSum(pElite);

assert(gainNormal > gainMid, `OVR 78(${gainNormal}) > OVR 82(${gainMid})`);
assert(gainMid > gainElite, `OVR 82(${gainMid}) > OVR 85(${gainElite})`);
assert(gainElite > 0, `OVR 85+도 소량 캠프 TP(${gainElite})는 계속 누적되어야 함`);

console.log(`PASS spring-camp elite slowdown (TP 합계: OVR78=${gainNormal}, OVR82=${gainMid}, OVR85=${gainElite})`);
