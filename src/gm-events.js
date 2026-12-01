/**
 * gm-events.js
 * KBO 단장 모드 — 시즌 이벤트(라이벌전 · 올스타전 v2 · 홈런 더비) 도메인 모듈
 *
 * 설계 원칙:
 *   - 경기 승패 시뮬레이션(gm-match-sim.js) 수식 불변 — 프런트 지표·관중/예산·사기·기록·연출에만 반영
 *   - 올스타전 선발·홈런 더비·경기 결과·MVP 는 연도 시드 결정론(seededRoll)
 *   - 구세이브 100% 하위 호환(ensureEventState)
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root.KBO_GM || (root.KBO_GM = {}));
  } else {
    root.KBO_GM = root.KBO_GM || {};
    factory(root.KBO_GM);
  }
})(typeof globalThis !== "undefined" ? globalThis : typeof self !== "undefined" ? self : this, function (KBO_GM) {
  "use strict";

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  /** 결정론적 [0, 1) 해시 난수 — 메인 RNG 스트림과 완전히 분리 */
  function seededRoll(seedStr) {
    const s = String(seedStr || "");
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    h ^= h >>> 13;
    h = Math.imul(h, 0x5bd1e995) >>> 0;
    h ^= h >>> 15;
    return (h >>> 0) / 4294967296;
  }

  /** 고정 KBO 더비 매핑 (10개 구단 전원 포함) */
  const FIXED_RIVALRIES = Object.freeze([
    { teamA: "DOO", teamB: "LG",  name: "잠실 더비",           intensity: "HIGH" },
    { teamA: "KIA", teamB: "SAM", name: "영호남 달빛 시리즈",   intensity: "HIGH" },
    { teamA: "LOT", teamB: "NC",  name: "낙동강 더비",          intensity: "HIGH" },
    { teamA: "LOT", teamB: "SAM", name: "클래식 시리즈",        intensity: "MID"  },
    { teamA: "LG",  teamB: "LOT", name: "엘롯라시코",           intensity: "MID"  },
    { teamA: "KT",  teamB: "SSG", name: "수도권·경인 더비",     intensity: "MID"  },
    { teamA: "HAN", teamB: "KIA", name: "충청·호남 더비",       intensity: "MID"  },
    { teamA: "KIW", teamB: "LG",  name: "서서울·고척 더비",     intensity: "MID"  },
    { teamA: "KT",  teamB: "NC",  name: "신흥 라이벌전",        intensity: "MID"  },
    { teamA: "KIW", teamB: "SSG", name: "고척·인천 더비",       intensity: "MID"  }
  ]);

  /** 실제 KBO 올스타전 5:5 드림 vs 나눔 진영 */
  const ALLSTAR_DIVISIONS = Object.freeze({
    dream: Object.freeze(["SAM", "DOO", "KT", "SSG", "LOT"]),
    nanum: Object.freeze(["KIA", "LG", "HAN", "NC", "KIW"])
  });

  function makePairKey(idA, idB) {
    const a = String(idA || "");
    const b = String(idB || "");
    return a < b ? `${a}_${b}` : `${b}_${a}`;
  }

  const FIXED_MAP = new Map();
  FIXED_RIVALRIES.forEach((r) => {
    FIXED_MAP.set(makePairKey(r.teamA, r.teamB), r);
  });

  /** 구세이브 무손실 초기화 + 새 시즌 전환 시 seasonRecords 초기화(allTimeRecords·lastKsPair 보존) */
  function ensureEventState(context) {
    if (!context) return null;
    const yr = Number(context.currentYear) || 2025;
    if (!context.rivalryState || typeof context.rivalryState !== "object") {
      context.rivalryState = {
        seasonYear: yr,
        lastKsPair: null,
        seasonRecords: {},
        allTimeRecords: {},
        recentHighlights: []
      };
    }
    const st = context.rivalryState;
    if (!st.seasonRecords || typeof st.seasonRecords !== "object") st.seasonRecords = {};
    if (!st.allTimeRecords || typeof st.allTimeRecords !== "object") st.allTimeRecords = {};
    if (!Array.isArray(st.recentHighlights)) st.recentHighlights = [];
    if (Number(st.seasonYear) !== yr) {
      st.seasonYear = yr;
      st.seasonRecords = {};
    }
    if (!Array.isArray(context.allStarHistory)) context.allStarHistory = [];
    return st;
  }

  /** 직전 시즌 한국시리즈 대진 기록 → 다음 시즌 KS 리매치 동적 라이벌 활성화 */
  function recordKoreanSeriesMatchup(context, champId, runnerUpId) {
    if (!context || !champId || !runnerUpId || champId === runnerUpId) return;
    const st = ensureEventState(context);
    st.lastKsPair = [String(champId), String(runnerUpId)];
  }

  function isPennantRacePair(context, pairKey) {
    if (!context || (Number(context.currentWeek) || 0) < 15) return false;
    const teams = Array.isArray(context.kboTeams) ? context.kboTeams : [];
    if (teams.length < 2) return false;
    const sorted = teams
      .map((t) => {
        const w = (t.record && Number(t.record.w)) || 0;
        const l = (t.record && Number(t.record.l)) || 0;
        const pct = w + l > 0 ? w / (w + l) : 0.5;
        return { id: t.id, w, l, pct };
      })
      .sort((a, b) => b.pct - a.pct || b.w - a.w || a.l - b.l);
    const first = sorted[0];
    const second = sorted[1];
    if (!first || !second) return false;
    if (makePairKey(first.id, second.id) !== pairKey) return false;
    const gb = ((first.w - second.w) + (second.l - first.l)) / 2;
    return gb <= 2.5;
  }

  /** 두 구단 간 라이벌 여부·더비명·강도·태그 조회 (대칭) */
  function getRivalryInfo(context, teamIdA, teamIdB) {
    if (!teamIdA || !teamIdB || teamIdA === teamIdB) {
      return { isRivalry: false, pairKey: "", name: "", intensity: null, tags: [] };
    }
    const pairKey = makePairKey(teamIdA, teamIdB);
    const fixed = FIXED_MAP.get(pairKey) || null;
    const st = context && context.rivalryState ? context.rivalryState : null;
    const isKs = Boolean(
      st &&
        Array.isArray(st.lastKsPair) &&
        st.lastKsPair.length === 2 &&
        makePairKey(st.lastKsPair[0], st.lastKsPair[1]) === pairKey
    );
    const isRace = isPennantRacePair(context, pairKey);

    if (!fixed && !isKs && !isRace) {
      return { isRivalry: false, pairKey, name: "", intensity: null, tags: [] };
    }

    const tags = [];
    if (fixed) tags.push("FIXED");
    if (isKs) tags.push("KS_REMATCH");
    if (isRace) tags.push("PENNANT_RACE");

    let name = fixed ? fixed.name : "";
    if (isKs) name = name ? `${name} · KS 리매치` : "한국시리즈 리매치";
    if (isRace) name = name ? `${name} · 선두 쟁탈전` : "선두 쟁탈 라이벌전";

    const intensity = (fixed && fixed.intensity === "HIGH") || isKs || isRace ? "HIGH" : "MID";
    return { isRivalry: true, pairKey, name, intensity, tags };
  }

  function bumpMorale1G(team, delta) {
    if (!team || !delta) return;
    const roster = Array.isArray(team.roster1G) ? team.roster1G : [];
    roster.forEach((p) => {
      if (!p) return;
      const cur = Number.isFinite(p.morale) ? p.morale : 65;
      p.morale = clamp(Math.round(cur + delta), 0, 100);
    });
  }

  function ensureRecordSlot(map, pairKey, teamA, teamB, name) {
    if (!map[pairKey]) {
      map[pairKey] = { teamA, teamB, wA: 0, wB: 0, d: 0, name };
    } else if (name) {
      map[pairKey].name = name;
    }
    return map[pairKey];
  }

  /**
   * 주간 경기 결과에서 라이벌전 시리즈를 집계해 입장수익·팬심·신임·사기·전적을 반영한다.
   * @param {object} context
   * @param {Array<{homeId:string, awayId:string, homeScore:number, awayScore:number}>} weekMatches
   */
  function settleWeeklyRivalries(context, weekMatches) {
    if (!context || !Array.isArray(weekMatches) || !weekMatches.length) {
      return { events: [], userHighlights: [] };
    }
    const st = ensureEventState(context);
    const getTeam = (id) =>
      typeof context.getTeamById === "function"
        ? context.getTeamById(id)
        : (context.kboTeams || []).find((t) => t && t.id === id) || null;

    // 1) pairKey 별 주간 라이벌전 묶기
    const seriesMap = new Map();
    weekMatches.forEach((m) => {
      if (!m) return;
      const homeId = m.homeId || m.homeTeamId || (m.homeTeam && m.homeTeam.id);
      const awayId = m.awayId || m.awayTeamId || (m.awayTeam && m.awayTeam.id);
      if (!homeId || !awayId) return;
      const info = getRivalryInfo(context, homeId, awayId);
      if (!info.isRivalry) return;

      const [idA, idB] = homeId < awayId ? [homeId, awayId] : [awayId, homeId];
      if (!seriesMap.has(info.pairKey)) {
        seriesMap.set(info.pairKey, {
          info,
          teamA: idA,
          teamB: idB,
          wA: 0,
          wB: 0,
          d: 0,
          homeGames: {}
        });
      }
      const s = seriesMap.get(info.pairKey);
      s.homeGames[homeId] = (s.homeGames[homeId] || 0) + 1;

      const hs = Number(m.homeScore) || 0;
      const as = Number(m.awayScore) || 0;
      if (hs > as) {
        if (homeId === idA) s.wA += 1;
        else s.wB += 1;
      } else if (as > hs) {
        if (awayId === idA) s.wA += 1;
        else s.wB += 1;
      } else {
        s.d += 1;
      }
    });

    const events = [];
    const userHighlights = [];

    seriesMap.forEach((s) => {
      const { info, teamA, teamB, wA, wB, d, homeGames } = s;
      const isHigh = info.intensity === "HIGH";
      const perGameBonus = isHigh ? 12000 : 7000;

      // 관중·흥행 수익 보너스 (홈 팀 기준)
      const revenueByTeam = {};
      Object.keys(homeGames).forEach((hid) => {
        const t = getTeam(hid);
        const bonus = homeGames[hid] * perGameBonus;
        revenueByTeam[hid] = bonus;
        if (t) {
          t.budget = (Number(t.budget) || 0) + bonus;
          if (t.weeklyFinance && typeof t.weeklyFinance === "object") {
            t.weeklyFinance.rivalryBonus = (Number(t.weeklyFinance.rivalryBonus) || 0) + bonus;
          }
        }
      });

      // 시즌·통산 전적 누적
      const sSlot = ensureRecordSlot(st.seasonRecords, info.pairKey, teamA, teamB, info.name);
      sSlot.wA += wA;
      sSlot.wB += wB;
      sSlot.d += d;
      const aSlot = ensureRecordSlot(st.allTimeRecords, info.pairKey, teamA, teamB, info.name);
      aSlot.wA += wA;
      aSlot.wB += wB;
      aSlot.d += d;

      // 시리즈 결과별 팬심·신임·사기 적용
      const applySide = (myId, oppId, myW, myL) => {
        const team = getTeam(myId);
        let result = "SPLIT";
        let fanDelta = 0;
        let trustDelta = 0;
        let moraleDelta = 0;
        if (myW >= 2 && myL === 0) {
          result = "SWEEP_WIN";
          fanDelta = isHigh ? 6 : 5;
          trustDelta = 3;
          moraleDelta = 4;
        } else if (myW > myL) {
          result = "SERIES_WIN";
          fanDelta = isHigh ? 3 : 2;
          trustDelta = 1;
          moraleDelta = 2;
        } else if (myL >= 2 && myW === 0) {
          result = "SWEEP_LOSS";
          fanDelta = isHigh ? -5 : -4;
          trustDelta = -2;
          moraleDelta = -3;
        } else if (myL > myW) {
          result = "SERIES_LOSS";
          fanDelta = -2;
          moraleDelta = -1;
        }
        if (team) {
          if (fanDelta) team.fanRatio = clamp(Math.round((Number(team.fanRatio) || 55) + fanDelta), 0, 100);
          if (trustDelta) team.ownerTrust = clamp(Math.round((Number(team.ownerTrust) || 70) + trustDelta), 0, 100);
          if (moraleDelta) bumpMorale1G(team, moraleDelta);
        }
        if (myId === context.userTeamId) {
          const opp = getTeam(oppId);
          userHighlights.push({
            pairKey: info.pairKey,
            name: info.name,
            intensity: info.intensity,
            tags: info.tags.slice(),
            opponentId: oppId,
            opponentName: opp ? opp.name : oppId,
            w: myW,
            l: myL,
            d,
            result,
            sweep: result === "SWEEP_WIN" || result === "SWEEP_LOSS",
            revenueBonus: revenueByTeam[myId] || 0,
            fanDelta,
            trustDelta,
            moraleDelta
          });
        }
        return { result, fanDelta, trustDelta, moraleDelta };
      };

      const resA = applySide(teamA, teamB, wA, wB);
      const resB = applySide(teamB, teamA, wB, wA);

      const winnerId = wA > wB ? teamA : wB > wA ? teamB : null;
      const loserId = winnerId === teamA ? teamB : winnerId === teamB ? teamA : null;
      const sweep = resA.result === "SWEEP_WIN" || resB.result === "SWEEP_WIN";

      const ev = {
        year: Number(context.currentYear) || 2025,
        week: Number(context.currentWeek) || 0,
        pairKey: info.pairKey,
        name: info.name,
        intensity: info.intensity,
        teamA,
        teamB,
        wA,
        wB,
        d,
        winnerId,
        loserId,
        sweep,
        revenueBonus: (revenueByTeam[teamA] || 0) + (revenueByTeam[teamB] || 0)
      };
      events.push(ev);
      if (sweep || teamA === context.userTeamId || teamB === context.userTeamId) {
        st.recentHighlights.push(ev);
      }
    });

    if (st.recentHighlights.length > 20) {
      st.recentHighlights = st.recentHighlights.slice(-20);
    }

    return { events, userHighlights };
  }

  KBO_GM.Events = {
    FIXED_RIVALRIES,
    ALLSTAR_DIVISIONS,
    seededRoll,
    makePairKey,
    ensureEventState,
    recordKoreanSeriesMatchup,
    getRivalryInfo,
    settleWeeklyRivalries
  };

  return KBO_GM;
});
