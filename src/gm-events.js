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
  const numOr = (v, fb) => (v != null && Number.isFinite(Number(v)) ? Number(v) : fb);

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
          if (fanDelta) team.fanRatio = clamp(Math.round(numOr(team.fanRatio, 55) + fanDelta), 0, 100);
          if (trustDelta) team.ownerTrust = clamp(Math.round(numOr(team.ownerTrust, 70) + trustDelta), 0, 100);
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

  /* ═══════════════════════════════════════════════════════════════════════
   * 3. 올스타전 v2 (드림 vs 나눔 5:5 · 팬 투표 베스트12 · 감독 추천 · 홈런 더비 · 보상)
   * ═══════════════════════════════════════════════════════════════════════ */
  const DREAM_SET = new Set(ALLSTAR_DIVISIONS.dream);
  const BEST12_SLOTS = [
    { slot: "SP", isPitcher: true,  match: (p) => p.type === "pitcher" && p.pos === "SP" },
    { slot: "RP", isPitcher: true,  match: (p) => p.type === "pitcher" && p.pos === "RP" },
    { slot: "CP", isPitcher: true,  match: (p) => p.type === "pitcher" && p.pos === "CP" },
    { slot: "C",  isPitcher: false, match: (p) => p.type !== "pitcher" && p.pos === "C" },
    { slot: "1B", isPitcher: false, match: (p) => p.type !== "pitcher" && p.pos === "1B" },
    { slot: "2B", isPitcher: false, match: (p) => p.type !== "pitcher" && p.pos === "2B" },
    { slot: "3B", isPitcher: false, match: (p) => p.type !== "pitcher" && p.pos === "3B" },
    { slot: "SS", isPitcher: false, match: (p) => p.type !== "pitcher" && p.pos === "SS" },
    { slot: "OF", isPitcher: false, match: (p) => p.type !== "pitcher" && ["LF", "CF", "RF", "OF"].includes(p.pos) },
    { slot: "OF", isPitcher: false, match: (p) => p.type !== "pitcher" && ["LF", "CF", "RF", "OF"].includes(p.pos) },
    { slot: "OF", isPitcher: false, match: (p) => p.type !== "pitcher" && ["LF", "CF", "RF", "OF"].includes(p.pos) },
    { slot: "DH", isPitcher: false, match: (p) => p.type !== "pitcher" && p.pos === "DH" }
  ];

  function isEligibleAllStarPlayer(p) {
    if (!p) return false;
    if (p.injury && p.injury.active) return false;
    if (p.suspended || p.disqualified || (p.discipline && p.discipline.banned)) return false;
    return true;
  }

  function getPlayerOvr(p) {
    return typeof p.getTrueOvr === "function" ? Number(p.getTrueOvr()) || 70 : Number(p.ovr) || 70;
  }

  function getPlayerWar(p) {
    return typeof p.getWar === "function" ? Number(p.getWar()) || 0 : Number(p.metrics && p.metrics.war) || 0;
  }

  function getPlayerPow(p) {
    return Number((p.stats && p.stats.pow) ?? p.pow ?? 65) || 65;
  }

  function getPlayerHr(p) {
    return Number((p.rec && p.rec.hr) ?? 0) || 0;
  }

  function collectDivisionPool(context, divKey, year) {
    const teamIds = ALLSTAR_DIVISIONS[divKey] || [];
    const idSet = new Set(teamIds);
    const pool = [];
    (context.kboTeams || []).forEach((t) => {
      if (!t || !idSet.has(t.id)) return;
      const list = typeof t.getAllPlayers === "function" ? t.getAllPlayers() : (t.roster1G || []);
      list.forEach((p) => {
        if (!isEligibleAllStarPlayer(p)) return;
        const war = getPlayerWar(p);
        const ovr = getPlayerOvr(p);
        const age = Number(p.age) || 27;
        const voteScore =
          war * 18 +
          ovr * 0.55 +
          numOr(t.fanRatio, 55) * 0.25 +
          (age <= 26 ? 3 : 0) +
          (seededRoll(`${year}:asg:vote:${p.id}`) * 12 - 6);
        const votes = Math.max(80000, Math.round(450000 + voteScore * 11500));
        pool.push({ p, team: t, war, ovr, voteScore, votes });
      });
    });
    return pool;
  }

  function selectDivisionRoster(context, divKey, year) {
    const sideLabel = divKey === "dream" ? "드림" : "나눔";
    const pool = collectDivisionPool(context, divKey, year);
    const picked = [];
    const pickedIds = new Set();

    const byVote = (a, b) => b.voteScore - a.voteScore || b.war - a.war || b.ovr - a.ovr || String(a.p.id).localeCompare(String(b.p.id));
    const byWar = (a, b) => b.war - a.war || b.ovr - a.ovr || String(a.p.id).localeCompare(String(b.p.id));

    const addEntry = (item, selectionType, slotLabel) => {
      if (!item || pickedIds.has(item.p.id)) return false;
      pickedIds.add(item.p.id);
      picked.push({
        playerId: item.p.id,
        name: item.p.name,
        pos: item.p.pos,
        type: item.p.type,
        teamId: item.team.id,
        teamName: item.team.name,
        side: sideLabel,
        selectionType, // "BEST12" | "MANAGER"
        slot: slotLabel || item.p.pos,
        war: Math.round(item.war * 10) / 10,
        ovr: Math.round(item.ovr),
        votes: item.votes,
        _ref: item.p
      });
      return true;
    };

    // 1) 베스트 12 (팬 투표)
    BEST12_SLOTS.forEach((s) => {
      let cand = pool.filter((x) => !pickedIds.has(x.p.id) && s.match(x.p)).sort(byVote)[0];
      if (!cand) {
        // 해당 포지션 풀이 비면 같은 투/야 그룹 최고 득표자로 폴백
        cand = pool
          .filter((x) => !pickedIds.has(x.p.id) && (s.isPitcher ? x.p.type === "pitcher" : x.p.type !== "pitcher"))
          .sort(byVote)[0];
      }
      if (!cand) {
        cand = pool.filter((x) => !pickedIds.has(x.p.id)).sort(byVote)[0];
      }
      if (cand) addEntry(cand, "BEST12", s.slot);
    });

    // 2) 감독 추천 12명 — (a) 진영 내 5개 구단 전원 최소 1명 보장
    const divTeams = ALLSTAR_DIVISIONS[divKey] || [];
    const coveredTeams = new Set(picked.map((x) => x.teamId));
    divTeams.forEach((tid) => {
      if (coveredTeams.has(tid) || picked.length >= 24) return;
      const bestForTeam = pool.filter((x) => x.team.id === tid && !pickedIds.has(x.p.id)).sort(byWar)[0];
      if (bestForTeam) {
        addEntry(bestForTeam, "MANAGER", bestForTeam.p.pos);
        coveredTeams.add(tid);
      }
    });

    // (b) 감독 추천 포지션 밸런스(투수 총 9명 내외·야수 총 15명 내외 목표: 베스트12 투3/야9 + 추천 투6/야6)
    const countType = (isPit) => picked.filter((x) => (x.type === "pitcher") === isPit).length;
    while (picked.length < 24) {
      const needPit = countType(true) < 9;
      const needBat = countType(false) < 15;
      let cand = null;
      if (needPit && !needBat) {
        cand = pool.filter((x) => !pickedIds.has(x.p.id) && x.p.type === "pitcher").sort(byWar)[0];
      } else if (needBat && !needPit) {
        cand = pool.filter((x) => !pickedIds.has(x.p.id) && x.p.type !== "pitcher").sort(byWar)[0];
      } else {
        // 투수 6 / 야수 6 균형 우선
        const wantPit = countType(true) < 9 && countType(true) - 3 <= countType(false) - 9;
        cand = pool
          .filter((x) => !pickedIds.has(x.p.id) && (wantPit ? x.p.type === "pitcher" : x.p.type !== "pitcher"))
          .sort(byWar)[0];
      }
      if (!cand) cand = pool.filter((x) => !pickedIds.has(x.p.id)).sort(byWar)[0];
      if (!cand) break;
      addEntry(cand, "MANAGER", cand.p.pos);
    }

    return picked;
  }

  /** 홈런 더비 — 드림 4명 + 나눔 4명, 8강 → 4강 → 결승 (연도 시드 결정론) */
  function runHomeRunDerby(context, year) {
    if (!context || !Array.isArray(context.kboTeams)) return null;
    const yr = Number(year || context.currentYear) || 2025;
    const pickFour = (divKey) => {
      const idSet = new Set(ALLSTAR_DIVISIONS[divKey] || []);
      const batters = [];
      context.kboTeams.forEach((t) => {
        if (!t || !idSet.has(t.id)) return;
        const list = typeof t.getAllPlayers === "function" ? t.getAllPlayers() : (t.roster1G || []);
        list.forEach((p) => {
          if (!isEligibleAllStarPlayer(p) || p.type === "pitcher") return;
          const pow = getPlayerPow(p);
          const hr = getPlayerHr(p);
          const ovr = getPlayerOvr(p);
          const score = hr * 3 + pow * 0.8 + ovr * 0.2;
          batters.push({
            playerId: p.id,
            name: p.name,
            pos: p.pos,
            teamId: t.id,
            teamName: t.name,
            side: divKey === "dream" ? "드림" : "나눔",
            pow,
            seasonHr: hr,
            score
          });
        });
      });
      return batters
        .sort((a, b) => b.score - a.score || String(a.playerId).localeCompare(String(b.playerId)))
        .slice(0, 4);
    };

    const dream4 = pickFour("dream");
    const nanum4 = pickFour("nanum");
    const participants = [...dream4, ...nanum4];
    if (participants.length < 8) return null;

    const swingHr = (p, roundKey) => {
      const r = seededRoll(`${yr}:derby:${roundKey}:${p.playerId}`);
      return Math.max(1, Math.round(2 + (p.pow - 55) * 0.14 + Math.min(25, p.seasonHr) * 0.15 + r * 6));
    };

    const runDuel = (a, b, roundKey) => {
      let hrA = swingHr(a, `${roundKey}:A`);
      let hrB = swingHr(b, `${roundKey}:B`);
      if (hrA === hrB) {
        if (seededRoll(`${yr}:derby:sd:${roundKey}:${a.playerId}:${b.playerId}`) < 0.5) hrA += 1;
        else hrB += 1;
      }
      const winner = hrA > hrB ? a : b;
      const loser = hrA > hrB ? b : a;
      return {
        playerA: { playerId: a.playerId, name: a.name, teamId: a.teamId, teamName: a.teamName, side: a.side },
        playerB: { playerId: b.playerId, name: b.name, teamId: b.teamId, teamName: b.teamName, side: b.side },
        hrA,
        hrB,
        winner,
        loser
      };
    };

    // 8강: 드림 vs 나눔 교차 대진
    const qfPairs = [
      [dream4[0], nanum4[3]],
      [nanum4[0], dream4[3]],
      [dream4[1], nanum4[2]],
      [nanum4[1], dream4[2]]
    ];
    const quarterfinals = qfPairs.map(([a, b], i) => runDuel(a, b, `QF${i + 1}`));
    const semifinals = [
      runDuel(quarterfinals[0].winner, quarterfinals[2].winner, "SF1"),
      runDuel(quarterfinals[1].winner, quarterfinals[3].winner, "SF2")
    ];
    const final = runDuel(semifinals[0].winner, semifinals[1].winner, "FINAL");

    const strip = (p) => ({
      playerId: p.playerId,
      name: p.name,
      pos: p.pos,
      teamId: p.teamId,
      teamName: p.teamName,
      side: p.side,
      seasonHr: p.seasonHr
    });

    return {
      participants: participants.map(strip),
      quarterfinals: quarterfinals.map((d) => ({ playerA: d.playerA, playerB: d.playerB, hrA: d.hrA, hrB: d.hrB, winnerId: d.winner.playerId })),
      semifinals: semifinals.map((d) => ({ playerA: d.playerA, playerB: d.playerB, hrA: d.hrA, hrB: d.hrB, winnerId: d.winner.playerId })),
      final: { playerA: final.playerA, playerB: final.playerB, hrA: final.hrA, hrB: final.hrB, winnerId: final.winner.playerId },
      champion: strip(final.winner),
      runnerUp: strip(final.loser)
    };
  }

  function buildInningScores(year, dreamTotal, nanumTotal) {
    const distribute = (total, sideKey) => {
      const inn = new Array(9).fill(0);
      let rem = Math.max(0, total);
      let safety = 0;
      while (rem > 0 && safety < 60) {
        const idx = Math.floor(seededRoll(`${year}:asg:inn:${sideKey}:${safety}`) * 9);
        const add = rem >= 2 && seededRoll(`${year}:asg:big:${sideKey}:${safety}`) < 0.35 ? 2 : 1;
        inn[idx] += add;
        rem -= add;
        safety++;
      }
      if (rem > 0) inn[8] += rem;
      return inn;
    };
    return {
      dream: distribute(dreamTotal, "dream"),
      nanum: distribute(nanumTotal, "nanum")
    };
  }

  function buildMvpLine(entry, year) {
    const r = seededRoll(`${year}:asg:line:${entry.playerId}`);
    if (entry.type === "pitcher") {
      const k = 2 + Math.floor(r * 3);
      return `2이닝 무실점 ${k}탈삼진`;
    }
    const hits = r > 0.45 ? 3 : 2;
    const hr = r > 0.25 ? 1 : 0;
    const rbi = hr ? 2 + Math.floor(r * 3) : 2;
    return `4타수 ${hits}안타${hr ? " 1홈런" : ""} ${rbi}타점`;
  }

  /** 올스타전 v2 리포트 생성 (순수 계산, 결정론) */
  function buildAllStarGame(context) {
    if (!context || !Array.isArray(context.kboTeams)) return null;
    const year = Number(context.currentYear) || 2025;
    const roll = (k) => seededRoll(`${year}:allstar:${k}`);

    const dreamRaw = selectDivisionRoster(context, "dream", year);
    const nanumRaw = selectDivisionRoster(context, "nanum", year);
    if (dreamRaw.length < 11 || nanumRaw.length < 11) return null;

    const avgStrength = (arr) =>
      arr.length ? arr.reduce((s, x) => s + x.ovr * 0.7 + x.war * 4.5, 0) / arr.length : 60;
    const gap = (avgStrength(dreamRaw) - avgStrength(nanumRaw)) * 0.18;

    let ds = Math.max(1, Math.round(5 + gap + (roll("ds") * 6 - 3)));
    let ns = Math.max(1, Math.round(5 - gap + (roll("ns") * 6 - 3)));
    if (ds === ns) {
      if (roll("tb") < 0.5) ds += 1;
      else ns += 1;
    }

    const innings = buildInningScores(year, ds, ns);
    const winner = ds > ns ? "드림" : "나눔";
    const winnerArr = ds > ns ? dreamRaw : nanumRaw;

    const allPicked = [...dreamRaw, ...nanumRaw];
    const fanVoteLeaderRaw = allPicked.slice().sort((a, b) => b.votes - a.votes || String(a.playerId).localeCompare(String(b.playerId)))[0] || null;

    const mvpRaw =
      winnerArr
        .slice()
        .sort((a, b) => {
          const sa = a.war * 2 + a.ovr * 0.1 + seededRoll(`${year}:asg:mvp:${a.playerId}`) * 2.5;
          const sb = b.war * 2 + b.ovr * 0.1 + seededRoll(`${year}:asg:mvp:${b.playerId}`) * 2.5;
          return sb - sa || String(a.playerId).localeCompare(String(b.playerId));
        })[0] || null;

    const bestPitcherRaw =
      allPicked
        .filter((x) => x.type === "pitcher")
        .sort((a, b) => b.war - a.war || b.ovr - a.ovr || String(a.playerId).localeCompare(String(b.playerId)))[0] || null;

    const bestBatterRaw =
      allPicked
        .filter((x) => x.type !== "pitcher")
        .sort((a, b) => b.war - a.war || b.ovr - a.ovr || String(a.playerId).localeCompare(String(b.playerId)))[0] || null;

    const stripRoster = (x) => ({
      playerId: x.playerId,
      name: x.name,
      pos: x.pos,
      type: x.type,
      teamId: x.teamId,
      teamName: x.teamName,
      side: x.side,
      selectionType: x.selectionType,
      slot: x.slot,
      war: x.war,
      ovr: x.ovr,
      votes: x.votes
    });

    const dreamRoster = dreamRaw.map(stripRoster);
    const nanumRoster = nanumRaw.map(stripRoster);
    const mySelections = [...dreamRoster, ...nanumRoster]
      .filter((x) => x.teamId === context.userTeamId)
      .map((x) => ({
        playerId: x.playerId,
        name: x.name,
        pos: x.pos,
        side: x.side,
        selectionType: x.selectionType,
        slot: x.slot,
        votes: x.votes
      }));

    const derby = runHomeRunDerby(context, year);

    return {
      year,
      dreamScore: ds,
      nanumScore: ns,
      winner,
      innings,
      mvp: mvpRaw
        ? {
            playerId: mvpRaw.playerId,
            name: mvpRaw.name,
            pos: mvpRaw.pos,
            teamId: mvpRaw.teamId,
            teamName: mvpRaw.teamName,
            side: mvpRaw.side,
            war: mvpRaw.war,
            line: buildMvpLine(mvpRaw, year)
          }
        : null,
      bestPitcher: bestPitcherRaw ? stripRoster(bestPitcherRaw) : null,
      bestBatter: bestBatterRaw ? stripRoster(bestBatterRaw) : null,
      fanVoteLeader: fanVoteLeaderRaw ? stripRoster(fanVoteLeaderRaw) : null,
      dreamRoster,
      nanumRoster,
      mySelections,
      derby,
      squadSize: dreamRoster.length + nanumRoster.length
    };
  }

  function findPlayerInContext(context, playerId) {
    if (!context || !playerId) return null;
    for (const t of context.kboTeams || []) {
      const list = typeof t.getAllPlayers === "function" ? t.getAllPlayers() : (t.roster1G || []);
      const found = list.find((p) => p && p.id === playerId);
      if (found) return { player: found, team: t };
    }
    return null;
  }

  function pushAwardOnce(player, year, label) {
    if (!player) return;
    if (!Array.isArray(player.awards)) player.awards = [];
    if (!player.awards.some((a) => a && Number(a.year) === Number(year) && a.label === label)) {
      player.awards.push({ year: Number(year), label });
    }
  }

  /** 올스타전 선발·MVP·홈런더비·팬투표 1위 보상 적용 */
  function applyAllStarRewards(context, report) {
    if (!context || !report) return { selections: 0, mvpBonus: false, derbyBonus: false, fanVoteBonus: false, summaryLines: [] };
    const userTeam =
      typeof context.getUserTeam === "function"
        ? context.getUserTeam()
        : (context.kboTeams || []).find((t) => t && t.id === context.userTeamId) || null;
    const summaryLines = [];

    // 1) 전 구단 선발 선수 allStarCount +1, 유저 구단 선발 선수 morale +6
    const allEntries = [...(report.dreamRoster || []), ...(report.nanumRoster || [])];
    let userSelCount = 0;
    allEntries.forEach((m) => {
      const hit = findPlayerInContext(context, m.playerId);
      if (!hit) return;
      hit.player.allStarCount = (Number(hit.player.allStarCount) || 0) + 1;
      if (hit.team.id === context.userTeamId) {
        userSelCount += 1;
        const cur = Number.isFinite(hit.player.morale) ? hit.player.morale : 65;
        hit.player.morale = clamp(Math.round(cur + 6), 0, 100);
      }
    });
    if (userSelCount > 0) {
      summaryLines.push(`내 구단 올스타 ${userSelCount}명 선발 (선발 선수 사기 +6)`);
    }

    // 2) 미스터 올스타 (MVP)
    let mvpBonus = false;
    if (report.mvp && report.mvp.playerId) {
      const mvpHit = findPlayerInContext(context, report.mvp.playerId);
      if (mvpHit) {
        pushAwardOnce(mvpHit.player, report.year, "올스타 MVP");
        if (mvpHit.team.id === context.userTeamId && userTeam) {
          mvpBonus = true;
          userTeam.fanRatio = clamp(Math.round(numOr(userTeam.fanRatio, 55) + 4), 0, 100);
          userTeam.ownerTrust = clamp(Math.round(numOr(userTeam.ownerTrust, 70) + 2), 0, 100);
          userTeam.budget = numOr(userTeam.budget, 0) + 10000;
          const cur = Number.isFinite(mvpHit.player.morale) ? mvpHit.player.morale : 65;
          mvpHit.player.morale = clamp(Math.round(cur + 10), 0, 100);
          summaryLines.push(`미스터 올스타 ${mvpHit.player.name} 수상! (팬심 +4 · 신임 +2 · 상금 +1억 · 사기 +10)`);
        }
      }
    }

    // 3) 홈런 더비 우승
    let derbyBonus = false;
    if (report.derby && report.derby.champion && report.derby.champion.playerId) {
      const dHit = findPlayerInContext(context, report.derby.champion.playerId);
      if (dHit) {
        pushAwardOnce(dHit.player, report.year, "홈런더비 우승");
        if (dHit.team.id === context.userTeamId && userTeam) {
          derbyBonus = true;
          userTeam.fanRatio = clamp(Math.round(numOr(userTeam.fanRatio, 55) + 2), 0, 100);
          const cur = Number.isFinite(dHit.player.morale) ? dHit.player.morale : 65;
          dHit.player.morale = clamp(Math.round(cur + 8), 0, 100);
          summaryLines.push(`홈런 더비 우승 ${dHit.player.name}! (팬심 +2 · 사기 +8)`);
        }
      }
    }

    // 4) 팬 투표 전체 1위
    let fanVoteBonus = false;
    if (report.fanVoteLeader && report.fanVoteLeader.teamId === context.userTeamId && userTeam) {
      fanVoteBonus = true;
      userTeam.fanRatio = clamp(Math.round(numOr(userTeam.fanRatio, 55) + 2), 0, 100);
      userTeam.budget = numOr(userTeam.budget, 0) + 5000;
      summaryLines.push(`팬 투표 전체 1위 ${report.fanVoteLeader.name}! (팬심 +2 · 흥행 +0.5억)`);
    }

    const rewards = { selections: userSelCount, mvpBonus, derbyBonus, fanVoteBonus, summaryLines };
    report.rewards = rewards;
    return rewards;
  }

  /** 7/17 올스타전 실행 (연 1회 멱등 가드 + 보상 적용 + allStarHistory 15년 보관) */
  function runAllStarBreak(context) {
    if (!context) return { ran: false, report: null, rewards: null };
    const yr = Number(context.currentYear) || 2025;
    if (Number(context._lastAllStarYear) === yr) {
      return { ran: false, report: null, rewards: null };
    }
    ensureEventState(context);
    const report = buildAllStarGame(context);
    if (!report) return { ran: false, report: null, rewards: null };

    context._lastAllStarYear = yr;
    const rewards = applyAllStarRewards(context, report);
    context.allStarHistory = (Array.isArray(context.allStarHistory) ? context.allStarHistory : [])
      .concat([report])
      .slice(-15);
    return { ran: true, report, rewards };
  }

  KBO_GM.Events = {
    FIXED_RIVALRIES,
    ALLSTAR_DIVISIONS,
    seededRoll,
    makePairKey,
    ensureEventState,
    recordKoreanSeriesMatchup,
    getRivalryInfo,
    settleWeeklyRivalries,
    runHomeRunDerby,
    buildAllStarGame,
    applyAllStarRewards,
    runAllStarBreak
  };

  return KBO_GM;
});
