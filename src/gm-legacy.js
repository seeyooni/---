/**
 * KBO 단장 모드 (v1.0) — 선수 서사·레거시 모듈 (KBO_GM.Legacy)
 * 선수의 시간 축(통산·은퇴·수상·마일스톤·개명)을 한 곳에서 다룬다. (T1 트랙 — docs/착수브리프_선수서사.md)
 *
 *   - careerTotals: career[].rec(시즌별 아카이브) + 현재 rec 합산 = 통산 성적 (표시 전용 — 시뮬 무관)
 *   - 이후 조각(같은 브리프): 은퇴 아카이브 + 소식 · 시즌 어워드 · 마일스톤 줄 · 개명 이벤트
 *
 * 의존: gm-schema.js (createEmptySeasonRecord / Player.getWar·getWoba)
 */

(function (root, factory) {
  const legacyModule = factory(root.KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM));
  if (typeof globalThis !== "undefined") {
    globalThis.KBO_GM = Object.assign(globalThis.KBO_GM || {}, { Legacy: legacyModule });
  }
  if (typeof window !== "undefined") {
    window.KBO_GM = Object.assign(window.KBO_GM || {}, { Legacy: legacyModule });
  }
  if (typeof module === "object" && module.exports) {
    module.exports = legacyModule;
  }
})(typeof globalThis !== "undefined" ? globalThis : typeof self !== "undefined" ? self : this, function (KBO_GM) {
  "use strict";

  const emptyRec = (type) =>
    KBO_GM && typeof KBO_GM.createEmptySeasonRecord === "function"
      ? KBO_GM.createEmptySeasonRecord(type)
      : type === "pitcher"
        ? { g: 0, gs: 0, ip: 0, er: 0, k: 0, bb: 0, h: 0, hr: 0, w: 0, l: 0, sv: 0, hld: 0, maxV: 0 }
        : { g: 0, pa: 0, ab: 0, h: 0, d: 0, t: 0, hr: 0, bb: 0, k: 0, rbi: 0, r: 0, sb: 0, cs: 0, gidp: 0 };

  const hasActivity = (rec) => Boolean(rec && ((rec.g || 0) > 0 || (rec.pa || 0) > 0 || (rec.ip || 0) > 0));

  /**
   * 통산 성적 — career[](완료 시즌 아카이브)의 rec 합산 + (옵션)현재 시즌 rec.
   * 시즌 기반 파생 비율(avg·obp·slg·ops·era·whip·k9)은 gm-weekly-sim.js › updatePlayerMetrics와 동일 공식으로 합산 기록에서 재계산.
   * WAR는 시즌별 아카이브 값의 합(비선형 보정 포함이라 합산 기록에서 재계산하지 않는다).
   * @returns {{ type, seasons, seasonsCount, firstYear, lastYear, currentIncluded, war, bat, pit }}
   */
  function careerTotals(player, options = {}) {
    const includeCurrent = options.includeCurrent !== false;
    const entries = Array.isArray(player && player.career) ? player.career : [];
    const rec = emptyRec(player ? player.type : null);
    const seasons = [];
    let war = 0;
    let firstYear = null;
    let lastYear = null;

    entries.forEach((c) => {
      if (!c) return;
      seasons.push(c);
      war += Number(c.war) || 0;
      if (c.year != null) {
        if (firstYear == null) firstYear = c.year;
        lastYear = c.year;
      }
      if (c.rec) {
        Object.keys(rec).forEach((k) => {
          rec[k] += Number(c.rec[k]) || 0;
        });
      }
    });

    let currentIncluded = false;
    if (includeCurrent && player && hasActivity(player.rec)) {
      Object.keys(rec).forEach((k) => {
        rec[k] += Number(player.rec[k]) || 0;
      });
      war += Number(typeof player.getWar === "function" ? player.getWar(player.rec) : 0) || 0;
      currentIncluded = true;
    }

    if (player && player.type === "pitcher") {
      const ip = rec.ip || 0;
      rec.ip = +ip.toFixed(1);
      return {
        type: "pitcher",
        seasons,
        seasonsCount: seasons.length,
        firstYear,
        lastYear,
        currentIncluded,
        war: +war.toFixed(2),
        bat: null,
        pit: {
          ...rec,
          era: ip > 0 ? +((rec.er * 9) / ip).toFixed(2) : 0.0,
          whip: ip > 0 ? +((rec.h + rec.bb) / ip).toFixed(2) : 0.0,
          k9: ip > 0 ? +((rec.k * 9) / ip).toFixed(2) : 0.0
        }
      };
    }

    const ab = rec.ab || 0;
    const pa = rec.pa || 0;
    const bb = rec.bb || 0;
    const h = rec.h || 0;
    const singles = Math.max(0, h - (rec.d || 0) - (rec.t || 0) - (rec.hr || 0));
    const tb = singles + (rec.d || 0) * 2 + (rec.t || 0) * 3 + (rec.hr || 0) * 4;
    const obp = pa > 0 ? +((h + bb) / pa).toFixed(3) : 0.0;
    const slg = ab > 0 ? +(tb / ab).toFixed(3) : 0.0;
    const woba =
      player && typeof player.getWoba === "function" && pa > 0 && ab > 0
        ? player.getWoba(rec)
        : +((1.8 * obp + slg) / 3).toFixed(3);
    return {
      type: "batter",
      seasons,
      seasonsCount: seasons.length,
      firstYear,
      lastYear,
      currentIncluded,
      war: +war.toFixed(2),
      bat: {
        ...rec,
        avg: ab > 0 ? +(h / ab).toFixed(3) : 0.0,
        obp,
        slg,
        ops: +(obp + slg).toFixed(3),
        woba
      },
      pit: null
    };
  }

  return { careerTotals };
});
