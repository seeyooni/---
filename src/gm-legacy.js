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

  const RETIRED_ARCHIVE_CAP = 600; // 은퇴 스냅샷 상한 — 초과 시 오래된 비(非)레전드부터 정리
  const RETIRE_HISTORY_CAP = 200;  // 뉴스 피드용 이력 상한
  const LEGEND_WAR = 25;           // [초기값 — 실측 후 조정] 통산 WAR 레전드 기준 (조각 4에서 수상 조건 추가 예정)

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

  /** 레거시 상태 필드 보장 (구세이브 가드 — 필드 없으면 생성) */
  function ensureLegacyState(context) {
    if (!context) return null;
    if (!Array.isArray(context.retiredArchive)) context.retiredArchive = [];
    if (!Array.isArray(context.retireHistory)) context.retireHistory = [];
    return context;
  }

  /**
   * 리그를 영구 이탈한 선수(은퇴·정리 방출)의 커리어 스냅샷을 보관한다 — "무음 소멸" 방지.
   * - 호출 지점: gm-spring-camp.js › finalizeOffseasonAndStartSeason, 시즌 전환 직후(팀 루프 뒤).
   *   전환 헬퍼가 career[]를 마감한 뒤이므로 최종 시즌이 포함된다. 이 시점 age 는 이미 +1된 값이라 -1 보정(퇴역 시즌 나이).
   * - 1군 실적(합산 PA/IP > 0) 보유 선수만 기록 — 무실적 정리 방출은 제외(캡 보호).
   * - 시뮬 무관: rng 0회, 값 읽기 + 아카이브 기록만.
   * @param departures [{ player, teamId, reason: "RETIRE"|"ROSTER_TRIM" }]
   * @returns {{ total, archived, entries }} — entries 는 이번에 보관된 아카이브 항목
   */
  function archiveDepartures(context, departures) {
    ensureLegacyState(context);
    const summary = { total: Array.isArray(departures) ? departures.length : 0, archived: 0, entries: [] };
    if (!Array.isArray(departures) || !departures.length) return summary;

    departures.forEach((d) => {
      const p = d && d.player;
      if (!p) return;
      const tot = careerTotals(p, { includeCurrent: false });
      const hasRecord = tot.type === "pitcher" ? (tot.pit.ip || 0) > 0 : (tot.bat.pa || 0) > 0;
      if (!hasRecord) return;

      const team = typeof context.getTeam === "function" ? context.getTeam(d.teamId) : null;
      const entry = {
        id: p.id,
        name: p.name,
        pos: p.pos,
        type: p.type,
        nationality: p.nationality || "KOR",
        age: Math.max(0, (Number(p.age) || 0) - 1),
        teamId: d.teamId || null,
        teamName: team ? team.name : null,
        firstYear: tot.firstYear,
        lastYear: tot.lastYear,
        seasons: tot.seasonsCount,
        war: tot.war,
        legend: tot.war >= LEGEND_WAR,
        retiredYear: context.currentYear || null,
        reason: d.reason || "RETIRE",
        bat: tot.bat
          ? { g: tot.bat.g, pa: tot.bat.pa, ab: tot.bat.ab, h: tot.bat.h, hr: tot.bat.hr, rbi: tot.bat.rbi, sb: tot.bat.sb, avg: tot.bat.avg, ops: tot.bat.ops }
          : null,
        pit: tot.pit
          ? { g: tot.pit.g, ip: tot.pit.ip, w: tot.pit.w, l: tot.pit.l, sv: tot.pit.sv, k: tot.pit.k, era: tot.pit.era }
          : null
      };
      context.retiredArchive.push(entry);
      context.retireHistory.push({
        year: entry.retiredYear,
        playerId: p.id,
        name: p.name,
        pos: p.pos,
        type: p.type,
        teamId: entry.teamId,
        seasons: entry.seasons,
        firstYear: entry.firstYear,
        lastYear: entry.lastYear,
        war: entry.war,
        legend: entry.legend,
        reason: entry.reason
      });
      summary.archived += 1;
      summary.entries.push(entry);
    });

    // 캡 — 최근성 우선, 레전드 예외 보존
    while (context.retiredArchive.length > RETIRED_ARCHIVE_CAP) {
      const idx = context.retiredArchive.findIndex((e) => !e.legend);
      context.retiredArchive.splice(idx === -1 ? 0 : idx, 1);
    }
    if (context.retireHistory.length > RETIRE_HISTORY_CAP) {
      context.retireHistory.splice(0, context.retireHistory.length - RETIRE_HISTORY_CAP);
    }
    return summary;
  }

  /**
   * 은퇴 소식 1줄 — 메아리/알림함용. 화면은 선별: 유저 구단 레전드 > 유저 구단 > 리그 레전드 > 리그 최고 (WAR 기준).
   * 헤드라인은 경력자(3시즌+ 또는 27세+) 우선 — 19세 미정착 방출이 얼굴이 되지 않게. 없으면 전체로 폴백.
   * 자연 은퇴(RETIRE)는 [은퇴], 미정착·정리 방출은 [방출] 문구.
   * @returns string|null — 보관된 선수가 없으면 null(조용한 주)
   */
  function buildRetirementNotice(context, summary) {
    if (!summary || !summary.archived || !summary.entries.length) return null;
    const userTeamId = context && context.userTeamId;
    const entries = summary.entries;
    const established = (e) => e.seasons >= 3 || e.age >= 27;
    const pool = (arr) => {
      const est = arr.filter(established);
      return est.length ? est : arr;
    };
    const pickMax = (arr) => arr.slice().sort((a, b) => b.war - a.war)[0];
    const userEntries = entries.filter((e) => e.teamId === userTeamId);
    const headline =
      pickMax(pool(userEntries.filter((e) => e.legend))) ||
      pickMax(pool(userEntries)) ||
      pickMax(pool(entries.filter((e) => e.legend))) ||
      pickMax(pool(entries));
    const isOwn = Boolean(headline) && headline.teamId === userTeamId;
    const desc = `${headline.name}(${headline.pos}·${headline.age}세)`;
    const rest = entries.length > 1 ? ` 외 ${entries.length - 1}명` : "";
    if (headline.reason !== "RETIRE") {
      return `[방출] ${isOwn ? "우리 구단 " : ""}${desc} — ${headline.seasons}시즌${rest}`;
    }
    return `[은퇴] ${isOwn ? "우리 구단 " : ""}${headline.legend ? "레전드 " : ""}${desc} — ${headline.seasons}시즌 통산 ${headline.war.toFixed(1)}WAR${rest}`;
  }

  /**
   * 통산 기록실 데이터 — 현역(careerTotals 실시간) + 은퇴 아카이브(저장 스냅샷) 통합. (표시 전용 — 시뮬 무관)
   * 기록실 서브탭 '통산 기록'의 단일 데이터 출처. 정렬·표시는 UI가 담당한다.
   * @returns {{ bat: rows[], pit: rows[], retired: rows[] }}
   *   bat/pit rows: { id, name, pos, teamId, teamName, live, war, seasons, g, ...요약 스탯 }
   *   retired rows: { name, pos, teamName, firstYear, lastYear, seasons, war, legend, retiredYear, reason }
   */
  function collectCareerRows(context) {
    const bat = [];
    const pit = [];
    const teams = context && Array.isArray(context.kboTeams) ? context.kboTeams : [];
    teams.forEach((t) => {
      t.getAllPlayers().forEach((p) => {
        const tot = careerTotals(p, { includeCurrent: true });
        if (tot.type === "pitcher") {
          if ((tot.pit.ip || 0) <= 0) return;
          pit.push({
            id: p.id, name: p.name, pos: p.pos, teamId: p.teamId || t.id, teamName: t.name, live: true,
            war: tot.war, seasons: tot.seasonsCount,
            g: tot.pit.g, ip: tot.pit.ip, w: tot.pit.w, l: tot.pit.l, sv: tot.pit.sv, k: tot.pit.k, era: tot.pit.era
          });
        } else {
          if ((tot.bat.pa || 0) <= 0) return;
          bat.push({
            id: p.id, name: p.name, pos: p.pos, teamId: p.teamId || t.id, teamName: t.name, live: true,
            war: tot.war, seasons: tot.seasonsCount,
            g: tot.bat.g, h: tot.bat.h, hr: tot.bat.hr, rbi: tot.bat.rbi, avg: tot.bat.avg, ops: tot.bat.ops
          });
        }
      });
    });
    const archive = context && Array.isArray(context.retiredArchive) ? context.retiredArchive : [];
    const retired = [];
    archive.forEach((e) => {
      retired.push({
        name: e.name, pos: e.pos, teamName: e.teamName, firstYear: e.firstYear, lastYear: e.lastYear,
        seasons: e.seasons, war: e.war, legend: e.legend, retiredYear: e.retiredYear, reason: e.reason
      });
      if (e.type === "pitcher") {
        if (!e.pit) return;
        pit.push({
          id: e.id, name: e.name, pos: e.pos, teamId: null, teamName: e.teamName, live: false,
          war: e.war, seasons: e.seasons,
          g: e.pit.g, ip: e.pit.ip, w: e.pit.w, l: e.pit.l, sv: e.pit.sv, k: e.pit.k, era: e.pit.era
        });
      } else {
        if (!e.bat) return;
        bat.push({
          id: e.id, name: e.name, pos: e.pos, teamId: null, teamName: e.teamName, live: false,
          war: e.war, seasons: e.seasons,
          g: e.bat.g, h: e.bat.h, hr: e.bat.hr, rbi: e.bat.rbi, avg: e.bat.avg, ops: e.bat.ops
        });
      }
    });
    return { bat, pit, retired };
  }

  return { careerTotals, ensureLegacyState, archiveDepartures, buildRetirementNotice, collectCareerRows };
});
