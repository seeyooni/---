#!/usr/bin/env node
// 능력치 민감도 프로브 — 같은 구단·시드에서 40/90을 비교한다.
import { loadGM, mulberry32 } from "../tests/_lib.js";

const GM = loadGM();
const GAMES = Number(process.argv[2]) || 80;

function makeTeams(kind, key, value) {
  const ctx = GM.Setup.createNewGameContext({ userTeamId: "KIA", seed: 2026 });
  const home = ctx.getTeam("KIA");
  const away = ctx.getTeam("KT");
  home.roster1G.forEach((p) => {
    if (kind === "batter" && p.type === "batter" && (key !== "defense" || p.pos !== "C")) p.st[key] = value;
    if (kind === "pitcher" && p.type === "pitcher") p.st[key] = value;
  });
  return { home, away };
}

function measure(kind, key, value) {
  const { home, away } = makeTeams(kind, key, value);
  const sum = {
    pa: 0, ab: 0, h: 0, d: 0, t: 0, hr: 0, bb: 0, k: 0, sb: 0, cs: 0, gidp: 0, r: 0,
    opa: 0, oab: 0, oh: 0, ohr: 0, obb: 0, ok: 0, ogidp: 0,
    outs: 0, er: 0, pk: 0, pbb: 0, phr: 0, maxV: 0, spOuts: 0, spCount: 0, spPitches: 0, score: 0, allowed: 0
  };
  const addBat = (list, prefix) => list.forEach((b) => {
    for (const k of ["pa", "ab", "h", "d", "t", "hr", "bb", "k", "sb", "cs", "gidp", "r"]) {
      const target = prefix ? prefix + k : k;
      if (target in sum) sum[target] += b[k] || 0;
    }
  });
  for (let i = 0; i < GAMES; i++) {
    const res = GM.simulateMatch(home, away, {
      rng: mulberry32(7000 + i), updateSeasonRecord: false, weather: "clear",
      park: { name: "테스트", hr: 1, xbh: 1, hit: 1, dome: true }
    });
    addBat(res.homeBoxScore.batters, "");
    addBat(res.awayBoxScore.batters, "o");
    res.homeBoxScore.pitchers.forEach((p) => {
      sum.outs += p.outs || 0; sum.er += p.er || 0; sum.pk += p.k || 0; sum.pbb += p.bb || 0;
      sum.phr += p.hr || 0; sum.maxV = Math.max(sum.maxV, p.maxV || 0);
      if (p.isStarter) { sum.spOuts += p.outs || 0; sum.spPitches += p.pitchCount || 0; sum.spCount += 1; }
    });
    sum.score += res.homeScore; sum.allowed += res.awayScore;
  }
  const ip = sum.outs / 3;
  return {
    avg: sum.h / Math.max(1, sum.ab), obp: (sum.h + sum.bb) / Math.max(1, sum.pa),
    slg: (sum.h + sum.d + sum.t * 2 + sum.hr * 3) / Math.max(1, sum.ab),
    hrPa: sum.hr / Math.max(1, sum.pa), bbPa: sum.bb / Math.max(1, sum.pa), kPa: sum.k / Math.max(1, sum.pa),
    sb: sum.sb / GAMES, triples: sum.t / GAMES, runs: sum.score / GAMES,
    oppAvg: sum.oh / Math.max(1, sum.oab), allowed: sum.allowed / GAMES,
    era: sum.er * 9 / Math.max(0.1, ip), k9: sum.pk * 9 / Math.max(0.1, ip),
    bb9: sum.pbb * 9 / Math.max(0.1, ip), hr9: sum.phr * 9 / Math.max(0.1, ip),
    spIp: sum.spOuts / 3 / Math.max(1, sum.spCount), spPitches: sum.spPitches / Math.max(1, sum.spCount),
    gidp: sum.ogidp / GAMES, maxV: sum.maxV
  };
}

const specs = [
  ["batter", "contact", ["avg", "kPa"]],
  ["batter", "power", ["slg", "hrPa"]],
  ["batter", "eye", ["obp", "bbPa", "kPa"]],
  ["batter", "speed", ["sb", "triples", "runs"]],
  ["batter", "defense", ["oppAvg", "allowed"]],
  ["pitcher", "control", ["bb9", "era"]],
  ["pitcher", "stuff", ["k9", "hr9", "era"]],
  ["pitcher", "velo", ["k9", "maxV", "era"]],
  ["pitcher", "stamina", ["spIp", "spPitches"]],
  ["pitcher", "movement", ["oppAvg", "gidp", "era"]]
];
const labels = { avg: "AVG", obp: "OBP", slg: "SLG", hrPa: "HR/PA", bbPa: "BB/PA", kPa: "K/PA", sb: "SB/G", triples: "3B/G", runs: "R/G", oppAvg: "상대AVG", allowed: "실점/G", era: "ERA", k9: "K/9", bb9: "BB/9", hr9: "HR/9", spIp: "선발IP", spPitches: "선발투구", gidp: "상대병살/G", maxV: "최고구속" };
const digits = { avg: 3, obp: 3, slg: 3, hrPa: 3, bbPa: 3, kPa: 3, oppAvg: 3 };
const fmt = (key, value) => Number(value).toFixed(digits[key] ?? 2);
console.log(`능력치 40 → 90 비교 (${GAMES}경기씩 · KIA 대 KT)`);
for (const [kind, key, metrics] of specs) {
  const low = measure(kind, key, 40);
  const high = measure(kind, key, 90);
  const body = metrics.map((m) => `${labels[m]} ${fmt(m, low[m])}→${fmt(m, high[m])}`).join(" · ");
  console.log(`${kind === "batter" ? "타자" : "투수"} ${key.padEnd(8)} ${body}`);
}
