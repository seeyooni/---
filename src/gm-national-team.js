/**
 * KBO 단장 모드 — 국가대표 포상 포인트제 · 차출 라이프사이클 · 병역 특례 (KBO_GM.NationalTeam & KBO_GM.Extensions.*)
 * (src/gm-extensions.js 에서 분리 — 기존 KBO_GM.Extensions.* API 100% 호환 유지)
 */
(function (root, factory) {
  const gm = root.KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM) || {};
  const ntApi = factory(gm);
  if (gm.Extensions && typeof gm.Extensions === "object") Object.assign(gm.Extensions, ntApi);
  if (typeof globalThis !== "undefined") {
    globalThis.KBO_GM = Object.assign(globalThis.KBO_GM || {}, { NationalTeam: ntApi });
    if (globalThis.KBO_GM.Extensions) Object.assign(globalThis.KBO_GM.Extensions, ntApi);
  }
  if (typeof window !== "undefined") {
    window.KBO_GM = Object.assign(window.KBO_GM || {}, { NationalTeam: ntApi });
    if (window.KBO_GM.Extensions) Object.assign(window.KBO_GM.Extensions, ntApi);
  }
  if (typeof module === "object" && module.exports) module.exports = ntApi;
})(typeof globalThis !== "undefined" ? globalThis : this, function (KBO_GM) {
  "use strict";
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  /* ═══════════════════════════════════════════════════════════════════════
   * [규약] 국가대표 포상 포인트제 (대표팀 운영규정 제12조)
   *  - 1포인트 = FA 등록일수 1일(부족분만 소진, gm-offseason › computeFAServiceCredit)
   *  - 병역혜택 대회(아시안게임) 금메달: 미필 국내 선수 면제 처리 + 포인트 미보상
   *  - 정규시즌 중 대회: 참가로 못 얻은 등록일수를 별도 보상(병역혜택 수혜자도 동일)
   *  - 대회 성적은 결정론적 해시 롤로 산정 — 재현 가능
   * ═══════════════════════════════════════════════════════════════════════ */
  const NT_SQUAD_SIZE = 24;
  const NATIONAL_TOURNAMENTS = {
    APBC:       { label: "아시아프로야구챔피언십", startYear: 2025, cycle: 2, when: "11-14", days: 7,  inSeason: false, major: false, points: { PARTICIPATION: 10, RUNNERUP: 10, CHAMPION: 20 } },
    WBC:        { label: "월드베이스볼클래식",     startYear: 2026, cycle: 4, when: "03-12", days: 14, inSeason: false, major: true,  points: { PARTICIPATION: 10, QUARTER: 10, SEMI: 10, RUNNERUP: 10, CHAMPION: 20 } },
    ASIAD:      { label: "아시안게임",             startYear: 2026, cycle: 4, when: "09-25", days: 14, inSeason: true,  major: true,  militaryBenefit: true, militaryBenefitRule: "GOLD",  points: { PARTICIPATION: 10, CHAMPION: 15 } },
    U23:        { label: "U-23 야구월드컵",        startYear: 2026, cycle: 2, when: "09-10", days: 10, inSeason: true,  major: false, points: { PARTICIPATION: 5, RUNNERUP: 5, CHAMPION: 10 } },
    ASIA_CUP:   { label: "아시아야구선수권",       startYear: 2027, cycle: 2, when: "10-15", days: 7,  inSeason: true,  major: false, points: { PARTICIPATION: 5, RUNNERUP: 5, CHAMPION: 10 } },
    PREMIER12:  { label: "프리미어12",             startYear: 2028, cycle: 4, when: "11-08", days: 12, inSeason: false, major: true,  points: { PARTICIPATION: 10, THIRD: 10, RUNNERUP: 10, CHAMPION: 20 } },
    OLYMPICS:   { label: "올림픽",                 startYear: 2028, cycle: 4, when: "07-21", days: 14, inSeason: true,  major: true,  militaryBenefit: true, militaryBenefitRule: "MEDAL", points: { PARTICIPATION: 10, THIRD: 20, RUNNERUP: 10, CHAMPION: 20 } }
  };
  // [규약 제4조 ③] 징계 이력으로 대표팀 선발 불가한 유형
  const NT_BANNED_TYPES = ["DOPING", "MILITARY_FRAUD", "DRUG", "SEXUAL_ASSAULT"];
  const NT_RESULT_LABEL = { CHAMPION: "우승", RUNNERUP: "준우승", THIRD: "3위 (동메달)", SEMI: "4강", QUARTER: "8강", PARTICIPATION: "참가" };
  const NT_PERF_LABEL = { MVP: "대회 MVP급", KEY: "핵심 활약", SOLID: "무난한 활약", SLUMP: "부진" };

  function ntAddDaysISO(iso, deltaDays) {
    const parts = String(iso || "2026-01-01").split("-").map(Number);
    const dt = new Date(Date.UTC(parts[0] || 2026, (parts[1] || 1) - 1, (parts[2] || 1) + (Number(deltaDays) || 0)));
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
    const d = String(dt.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function ntSeededRoll(key) {
    const fo = (typeof KBO_GM !== "undefined" && KBO_GM.FrontOffice) || (typeof globalThis !== "undefined" && globalThis.KBO_GM && globalThis.KBO_GM.FrontOffice);
    if (fo && typeof fo.seededRoll === "function") return fo.seededRoll(key);
    return 0.5;
  }

  function ensureNationalTeamState(context) {
    if (!context) return { pendingCallup: null, activeTournament: null, history: [] };
    if (!context.nationalTeam || typeof context.nationalTeam !== "object") {
      context.nationalTeam = { pendingCallup: null, activeTournament: null, history: [] };
    }
    if (!Array.isArray(context.nationalTeam.history)) context.nationalTeam.history = [];
    if (!("pendingCallup" in context.nationalTeam)) context.nationalTeam.pendingCallup = null;
    if (!("activeTournament" in context.nationalTeam)) context.nationalTeam.activeTournament = null;
    return context.nationalTeam;
  }

  function isNationalTeamDutyActive(player) {
    return Boolean(player && player.nationalTeamDuty && player.nationalTeamDuty.active);
  }

  function findPlayerAcrossLeague(context, playerId) {
    if (!context) return null;
    for (const team of context.kboTeams || []) {
      const lists = [team.roster1G, team.roster2G, team.rosterDev, team.militaryList, team.foreignRehabList];
      for (const list of lists) {
        if (!Array.isArray(list)) continue;
        const found = list.find((p) => p && p.id === playerId);
        if (found) return { player: found, team };
      }
    }
    for (const pool of [context.releasedPool, context.faPool]) {
      if (!Array.isArray(pool)) continue;
      const found = pool.find((p) => p && p.id === playerId);
      if (found) return { player: found, team: null };
    }
    return null;
  }

  function getTournamentYearDate(year, when) {
    return `${year}-${when}`;
  }

  function isNationalTeamTournamentDay(context) {
    if (!context || !context.currentDate) return [];
    const year = Number(String(context.currentDate).slice(0, 4));
    const mmdd = String(context.currentDate).slice(5);
    return Object.keys(NATIONAL_TOURNAMENTS).filter((key) => {
      const t = NATIONAL_TOURNAMENTS[key];
      return year >= t.startYear && (year - t.startYear) % t.cycle === 0 && mmdd === t.when;
    });
  }

  function isMajorCallupNoticeDay(context) {
    if (!context || !context.currentDate) return [];
    const cur = String(context.currentDate);
    const year = Number(cur.slice(0, 4));
    return Object.keys(NATIONAL_TOURNAMENTS).filter((key) => {
      const t = NATIONAL_TOURNAMENTS[key];
      if (!t.major) return false;
      if (year < t.startYear || (year - t.startYear) % t.cycle !== 0) return false;
      const noticeDate = ntAddDaysISO(getTournamentYearDate(year, t.when), -7);
      return cur === noticeDate;
    });
  }

  function isEligibleForNationalTeam(p) {
    if (!p) return false;
    if (p.nationality && p.nationality !== "KOR") return false;
    if (p.status === "MILITARY") return false;
    const banned =
      (p.discipline && p.discipline.active) ||
      (Array.isArray(p.disciplineHistory) && p.disciplineHistory.some((h) => NT_BANNED_TYPES.includes(h.type)));
    return !banned;
  }

  /**
   * 대표팀 선발 — 1군 국내 선수 중 포지션 균형 순 24명. 제4조 ③ 징계 이력·제재 중 선수 제외.
   */
  function selectNationalTeamSquad(context, size = NT_SQUAD_SIZE) {
    const pool = [];
    (context.kboTeams || []).forEach((team) => {
      (team.roster1G || []).forEach((p) => {
        if (!isEligibleForNationalTeam(p)) return;
        pool.push({ player: p, ovr: p.getTrueOvr() });
      });
    });
    // 투수 12 · 타자 12 균형 후 OVR 순
    const pitchers = pool.filter((x) => x.player.type === "pitcher").sort((a, b) => b.ovr - a.ovr).slice(0, 12);
    const batters = pool.filter((x) => x.player.type !== "pitcher").sort((a, b) => b.ovr - a.ovr).slice(0, size - pitchers.length);
    return [...pitchers, ...batters].map((x) => x.player);
  }

  function qualifiesForMilitaryBenefit(tournamentCfg, result, militaryBenefitFlag) {
    if (!militaryBenefitFlag) return false;
    const rule = (tournamentCfg && tournamentCfg.militaryBenefitRule) || "GOLD";
    if (rule === "MEDAL") return result === "CHAMPION" || result === "RUNNERUP" || result === "THIRD";
    return result === "CHAMPION";
  }

  /**
   * [규약 제12조 ②·③] 포상 포인트 지급 — 1포인트 = FA 등록일수 1일.
   *  militaryBenefit 대회에서 혜택을 받은 선수는 포인트를 받지 않는다.
   */
  function awardNationalTeamPoints(context, options = {}) {
    const t = NATIONAL_TOURNAMENTS[options.tournament];
    if (!t) return { ok: false, reason: "알 수 없는 대회입니다." };
    const players = Array.isArray(options.players) ? options.players : [];
    const result = options.result || "PARTICIPATION";
    const bonus = (t.points && t.points[result]) || 0;
    const benefitQualified = qualifiesForMilitaryBenefit(t, result, Boolean(options.militaryBenefit));
    const benefited = [];
    const awarded = [];
    players.forEach((p) => {
      const getsBenefit = Boolean(
        benefitQualified && (!p.nationality || p.nationality === "KOR") && (p.militaryStatus || (p.military && p.military.status)) === "UNFULFILLED"
      );
      if (!Array.isArray(p.ntHistory)) p.ntHistory = [];
      if (getsBenefit) {
        p.militaryStatus = "EXEMPT";
        if (p.military) p.military.status = "EXEMPT";
        benefited.push(p);
      } else {
        p.ntPoints = (p.ntPoints || 0) + (t.points.PARTICIPATION || 0) + bonus;
        awarded.push(p);
      }
      p.ntHistory.push({
        tournament: options.tournament,
        label: t.label,
        year: context.currentYear,
        result,
        resultLabel: NT_RESULT_LABEL[result] || result,
        points: getsBenefit ? 0 : (t.points.PARTICIPATION || 0) + bonus,
        militaryBenefit: getsBenefit
      });
    });
    // [제12조 ④] 정규시즌 중 대회 — 못 얻은 등록일수 보상(혜택 수혜자도 동일)
    if (t.inSeason && t.days) {
      players.forEach((p) => {
        p.serviceDaysThisYear = (p.serviceDaysThisYear || 0) + t.days;
      });
    }
    return { ok: true, tournament: options.tournament, label: t.label, result, bonus, awardedCount: awarded.length, benefitedCount: benefited.length, benefited };
  }

  /**
   * 주요 대회 차출 통보 (D-7) — 24명 선발 후 우리 구단 차출 대상이 있으면 pendingCallup 생성.
   */
  function openNationalTeamCallup(context, key) {
    const t = NATIONAL_TOURNAMENTS[key];
    if (!t || !context) return { ok: false, reason: "유효하지 않은 대회입니다." };
    const ntState = ensureNationalTeamState(context);
    const year = Number(context.currentYear) || Number(String(context.currentDate || "2026").slice(0, 4));
    const startDate = getTournamentYearDate(year, t.when);
    const endDate = ntAddDaysISO(startDate, t.days || 14);

    // 동일 연도·대회 중복 통보 방지
    if (ntState.pendingCallup && ntState.pendingCallup.key === key && ntState.pendingCallup.year === year) {
      return { ok: true, key, label: t.label, pendingCallup: ntState.pendingCallup, hasUserPlayers: ntState.pendingCallup.userPlayers.length > 0, message: "" };
    }

    const squad = selectNationalTeamSquad(context, NT_SQUAD_SIZE);
    if (!squad.length) return { ok: false, reason: "선발 가능한 선수가 없습니다." };

    const userTeam = typeof context.getUserTeam === "function" ? context.getUserTeam() : (context.kboTeams || []).find((tm) => tm.id === context.userTeamId);
    const userIds = new Set(userTeam ? (userTeam.roster1G || []).map((p) => p.id) : []);

    const userPlayers = squad
      .filter((p) => userIds.has(p.id))
      .map((p) => {
        const injured = Boolean(p.injury && p.injury.active);
        const fatigue = Math.round(Number(p.fatigue) || 0);
        return {
          playerId: p.id,
          name: p.name,
          pos: p.pos,
          type: p.type,
          age: p.age,
          ovr: p.getTrueOvr(),
          fatigue,
          injured,
          militaryStatus: p.militaryStatus || (p.military && p.military.status) || "UNFULFILLED",
          decision: "ACCEPT",
          justified: injured || fatigue >= 65
        };
      });

    const pending = {
      key,
      label: t.label,
      year,
      startDate,
      endDate,
      days: t.days,
      inSeason: Boolean(t.inSeason),
      militaryBenefit: Boolean(t.militaryBenefit),
      militaryBenefitRule: t.militaryBenefitRule || null,
      squadIds: squad.map((p) => p.id),
      userPlayers,
      declinedIds: [],
      decided: userPlayers.length === 0
    };
    ntState.pendingCallup = pending;
    const message = userPlayers.length
      ? `[국가대표 차출 통보] ${year} ${t.label} 대표팀에 우리 구단 ${userPlayers.length}명(${userPlayers.map((u) => u.name).join(", ")})이 선발되었습니다.`
      : `[국가대표] ${year} ${t.label} 대표팀 24인 명단이 확정되었습니다. (우리 구단 차출 없음)`;
    return { ok: true, key, label: t.label, pendingCallup: pending, hasUserPlayers: userPlayers.length > 0, message };
  }

  /**
   * 단장의 차출 협조/불참 결정 처리 — 거절 시 대체 선발 + 패널티 차등 적용.
   */
  function resolveNationalTeamCallup(context, decisionsByPlayerId = {}) {
    const ntState = ensureNationalTeamState(context);
    const pending = ntState.pendingCallup;
    if (!pending) return { ok: false, reason: "대기 중인 국가대표 차출 통보가 없습니다." };
    if (pending.decided) return { ok: false, reason: "이미 차출 결정이 완료되었습니다." };

    const userTeam = typeof context.getUserTeam === "function" ? context.getUserTeam() : (context.kboTeams || []).find((tm) => tm.id === context.userTeamId);
    const acceptedIds = [];
    const declinedIds = [];
    const replacements = [];
    const penalties = [];
    const squadSet = new Set(pending.squadIds || []);
    const excludedSet = new Set(pending.squadIds || []);

    pending.userPlayers.forEach((entry) => {
      const choice = decisionsByPlayerId[entry.playerId] === "DECLINE" ? "DECLINE" : "ACCEPT";
      entry.decision = choice;
      if (choice === "ACCEPT") {
        acceptedIds.push(entry.playerId);
        return;
      }
      declinedIds.push(entry.playerId);
      squadSet.delete(entry.playerId);
      excludedSet.add(entry.playerId);

      const found = findPlayerAcrossLeague(context, entry.playerId);
      const p = found ? found.player : null;
      const injured = Boolean(p && p.injury && p.injury.active);
      const fatigue = p ? Number(p.fatigue) || 0 : entry.fatigue || 0;
      const justified = injured || fatigue >= 65;
      entry.justified = justified;

      if (p) {
        const isUnfulfilled = (p.militaryStatus || (p.military && p.military.status)) === "UNFULFILLED";
        let moraleDelta = -12;
        if (justified) moraleDelta = -3;
        else if (pending.militaryBenefit && isUnfulfilled) moraleDelta = -25;

        p.morale = clamp((Number(p.morale) || 75) + moraleDelta, 10, 100);
        p.moraleReason = justified
          ? `[국가대표] 부상·피로 관리로 ${pending.label} 불참 요청 수용`
          : pending.militaryBenefit && isUnfulfilled
            ? `[국가대표] ${pending.label} 병역 특례 기회 박탈로 극심한 사기 저하`
            : `[국가대표] ${pending.label} 차출 거절로 인한 사기 저하`;

        if (!justified && userTeam) {
          if (typeof userTeam.fanRatio === "number") userTeam.fanRatio = clamp(userTeam.fanRatio - 4, 0, 100);
          if (typeof userTeam.ownerTrust === "number") userTeam.ownerTrust = clamp(userTeam.ownerTrust - 2, 0, 100);
        }
        penalties.push({ playerId: p.id, name: p.name, justified, moraleDelta });
      }

      // 타 구단 차순위 동일 투/타 선수로 대체 선발 (중복 제외)
      const wantPitcher = entry.type === "pitcher";
      const candidates = [];
      (context.kboTeams || []).forEach((team) => {
        if (userTeam && team.id === userTeam.id) return;
        (team.roster1G || []).forEach((cand) => {
          if (!isEligibleForNationalTeam(cand)) return;
          if (excludedSet.has(cand.id)) return;
          if ((cand.type === "pitcher") !== wantPitcher) return;
          candidates.push({ player: cand, ovr: cand.getTrueOvr() });
        });
      });
      candidates.sort((a, b) => b.ovr - a.ovr);
      if (candidates.length) {
        const rep = candidates[0].player;
        squadSet.add(rep.id);
        excludedSet.add(rep.id);
        replacements.push({ replacedId: entry.playerId, replacementId: rep.id, replacementName: rep.name });
      }
    });

    pending.squadIds = Array.from(squadSet);
    pending.declinedIds = declinedIds;
    pending.decided = true;

    const message = `[국가대표 차출 확정] ${pending.year} ${pending.label} — 협조 ${acceptedIds.length}명 · 불참 요청 ${declinedIds.length}명`;
    return { ok: true, acceptedIds, declinedIds, replacements, penalties, message };
  }

  /**
   * 주요 대회 개막 — pendingCallup이 미결정이면 전원 협조로 자동 확정 후 activeTournament 시작.
   */
  function startNationalTeamTournament(context) {
    const ntState = ensureNationalTeamState(context);
    const pending = ntState.pendingCallup;
    if (!pending) return { ok: false, reason: "개막할 대표팀 대회가 없습니다." };
    if (!pending.decided) {
      resolveNationalTeamCallup(context, {});
    }

    const active = {
      key: pending.key,
      label: pending.label,
      year: pending.year,
      startDate: pending.startDate,
      endDate: pending.endDate,
      days: pending.days,
      inSeason: pending.inSeason,
      militaryBenefit: pending.militaryBenefit,
      militaryBenefitRule: pending.militaryBenefitRule,
      squadIds: [...pending.squadIds],
      userPlayerIds: pending.userPlayers.filter((u) => u.decision !== "DECLINE").map((u) => u.playerId),
      declinedIds: [...(pending.declinedIds || [])]
    };

    // 대표팀 소집 플래그 활성화 (시즌 중 대회는 실제 경기 출장 제외, 비시즌은 배지 표시용)
    active.squadIds.forEach((pid) => {
      const found = findPlayerAcrossLeague(context, pid);
      if (!found) return;
      found.player.nationalTeamDuty = {
        active: true,
        tournament: active.key,
        label: active.label,
        year: active.year,
        startDate: active.startDate,
        endDate: active.endDate,
        inSeason: active.inSeason
      };
    });

    ntState.activeTournament = active;
    ntState.pendingCallup = null;
    const message = `[국가대표 소집] ${active.year} ${active.label} 개막 (${active.startDate} ~ ${active.endDate}, 우리 구단 ${active.userPlayerIds.length}명 합류)`;
    return { ok: true, key: active.key, label: active.label, activeTournament: active, message };
  }

  /**
   * 주요 대회 종료 — 소집 해제, 평균 OVR 반영 결정론 성적 산정, 포인트·병역특례·피로/부상/활약상 반영.
   */
  function finishNationalTeamTournament(context) {
    const ntState = ensureNationalTeamState(context);
    const active = ntState.activeTournament;
    if (!active) return { ok: false, reason: "진행 중인 대표팀 대회가 없습니다." };
    const t = NATIONAL_TOURNAMENTS[active.key];
    if (!t) {
      ntState.activeTournament = null;
      return { ok: false, reason: "유효하지 않은 대회입니다." };
    }

    // 1) 전 구단 스캔으로 소집 선수 수집 및 nationalTeamDuty 완전 해제 (이동·트레이드 고아 방지)
    const squadPlayers = [];
    (active.squadIds || []).forEach((pid) => {
      const found = findPlayerAcrossLeague(context, pid);
      if (found && found.player) {
        found.player.nationalTeamDuty = null;
        squadPlayers.push(found.player);
      }
    });
    // 혹시 남은 잔여 플래그 안전 정리 (방출·FA·외국인재활 풀 포함)
    const clearDutyInList = (list) => {
      if (!Array.isArray(list)) return;
      list.forEach((p) => {
        if (p && p.nationalTeamDuty && p.nationalTeamDuty.tournament === active.key && p.nationalTeamDuty.year === active.year) {
          p.nationalTeamDuty = null;
        }
      });
    };
    (context.kboTeams || []).forEach((team) => {
      [team.roster1G, team.roster2G, team.rosterDev, team.militaryList, team.foreignRehabList].forEach(clearDutyInList);
    });
    clearDutyInList(context.releasedPool);
    clearDutyInList(context.faPool);

    // 2) 대표팀 평균 OVR 기반 결정론적 성적 산정
    const avgOvr = squadPlayers.length
      ? +(squadPlayers.reduce((s, p) => s + (typeof p.getTrueOvr === "function" ? p.getTrueOvr() : Number(p.ovr) || 75), 0) / squadPlayers.length).toFixed(1)
      : 78;
    const rawRoll = ntSeededRoll(`NT|${active.key}|${active.year}`);
    const ovrAdj = clamp((avgOvr - 78) * 0.012, -0.08, 0.08);
    const effRoll = clamp(rawRoll - ovrAdj, 0, 0.9999);

    let result = "PARTICIPATION";
    if (effRoll < 0.15) result = "CHAMPION";
    else if (effRoll < 0.30) result = "RUNNERUP";
    else if (effRoll < 0.50) result = t.points.THIRD != null ? "THIRD" : t.points.SEMI != null ? "SEMI" : "QUARTER";
    else if (effRoll < 0.75) result = t.points.QUARTER != null ? "QUARTER" : t.points.SEMI != null ? "SEMI" : "PARTICIPATION";

    // 3) 포인트 및 병역 특례 지급
    const ptsRes = awardNationalTeamPoints(context, {
      tournament: active.key,
      result,
      players: squadPlayers,
      militaryBenefit: Boolean(t.militaryBenefit)
    });
    const benefitedSet = new Set((ptsRes.benefited || []).map((p) => p.id));

    // 4) 우리 구단 선수 활약상 · 피로 · 저확률 경상 부상 · 사기 반영
    const userTeam = typeof context.getUserTeam === "function" ? context.getUserTeam() : (context.kboTeams || []).find((tm) => tm.id === context.userTeamId);
    const userSet = new Set(active.userPlayerIds || []);
    const userReports = [];
    let fanBonus = 0;
    let userBenefitedCount = 0;

    squadPlayers.forEach((p) => {
      const isPitcher = p.type === "pitcher";
      const fatigueAdd = isPitcher ? 24 : 18;
      p.fatigue = clamp((Number(p.fatigue) || 0) + fatigueAdd, 0, 100);

      // 저확률 과부하 부상 (투수 8%, 타자 6%) — 기존 부상이 없을 때만 경상 부여
      const injRoll = ntSeededRoll(`NT_INJ|${active.key}|${active.year}|${p.id}`);
      const injThreshold = isPitcher ? 0.08 : 0.06;
      let injuredNow = false;
      if (injRoll < injThreshold && !(p.injury && p.injury.active)) {
        const injDays = 7 + Math.floor(ntSeededRoll(`NT_INJ_DAYS|${active.key}|${active.year}|${p.id}`) * 8);
        const injWeeks = Math.max(1, Math.ceil(injDays / 7));
        const injLabel = `${active.label} 피로 누적(경상)`;
        p.injury = {
          active: true,
          name: injLabel,
          label: injLabel,
          part: "피로 누적",
          weeksLeft: injWeeks,
          totalWeeks: injWeeks,
          daysLeft: injDays,
          major: false
        };
        injuredNow = true;
      }

      // 활약 등급 (결정론)
      const pOvr = typeof p.getTrueOvr === "function" ? p.getTrueOvr() : Number(p.ovr) || 75;
      const perfRoll = ntSeededRoll(`NT_PERF|${active.key}|${active.year}|${p.id}`);
      const teamBonus = result === "CHAMPION" ? 0.08 : result === "RUNNERUP" ? 0.04 : 0;
      const effPerf = clamp(perfRoll - (pOvr - 80) * 0.008 - teamBonus, 0, 0.9999);
      let performance = "SOLID";
      if (effPerf < 0.12) performance = "MVP";
      else if (effPerf < 0.52) performance = "KEY";
      else if (effPerf < 0.87) performance = "SOLID";
      else performance = "SLUMP";

      const perfMorale = performance === "MVP" ? 12 : performance === "KEY" ? 7 : performance === "SOLID" ? 3 : -4;
      const gotBenefit = benefitedSet.has(p.id);
      const totalMoraleDelta = perfMorale + (gotBenefit ? 15 : 0);
      p.morale = clamp((Number(p.morale) || 75) + totalMoraleDelta, 10, 100);
      if (gotBenefit) {
        p.moraleReason = `[국가대표] ${active.label} 병역 특례 확정으로 최상의 사기`;
      } else if (performance === "MVP" || performance === "KEY") {
        p.moraleReason = `[국가대표] ${active.label} ${NT_PERF_LABEL[performance]}`;
      }

      if (Array.isArray(p.ntHistory) && p.ntHistory.length) {
        const last = p.ntHistory[p.ntHistory.length - 1];
        if (last && last.tournament === active.key && last.year === active.year) {
          last.performance = performance;
          last.performanceLabel = NT_PERF_LABEL[performance];
          last.injured = injuredNow;
        }
      }

      if (userSet.has(p.id)) {
        if (performance === "MVP") fanBonus += 4;
        else if (performance === "KEY") fanBonus += 2;
        if (gotBenefit) userBenefitedCount++;
        const lastHist = Array.isArray(p.ntHistory) && p.ntHistory.length ? p.ntHistory[p.ntHistory.length - 1] : null;
        userReports.push({
          playerId: p.id,
          name: p.name,
          pos: p.pos,
          ovr: pOvr,
          performance,
          performanceLabel: NT_PERF_LABEL[performance],
          fatigueAdd,
          fatigueAfter: p.fatigue,
          injured: injuredNow,
          injuryDays: injuredNow && p.injury ? p.injury.daysLeft : 0,
          points: lastHist ? lastHist.points : 0,
          militaryBenefit: gotBenefit
        });
      }
    });

    // 5) 구단 여론 및 GM 명성 반영
    const isMedal = result === "CHAMPION" || result === "RUNNERUP" || result === "THIRD";
    if (userTeam && typeof userTeam.fanRatio === "number") {
      const medalFan = result === "CHAMPION" ? 5 : isMedal ? 3 : 0;
      userTeam.fanRatio = clamp(userTeam.fanRatio + fanBonus + medalFan, 0, 100);
    }
    if (context.gmCareer && typeof context.gmCareer.reputation === "number" && userReports.length > 0) {
      const repDelta = (isMedal ? 2 : 0) + (userBenefitedCount > 0 ? 2 : 0);
      if (repDelta > 0) context.gmCareer.reputation = clamp(context.gmCareer.reputation + repDelta, 0, 100);
    }

    const resultLabel = NT_RESULT_LABEL[result] || result;
    const report = {
      key: active.key,
      label: active.label,
      year: active.year,
      major: true,
      startDate: active.startDate,
      endDate: active.endDate,
      inSeason: active.inSeason,
      result,
      resultLabel,
      avgOvr,
      squadCount: squadPlayers.length,
      awardedCount: ptsRes.awardedCount,
      benefitedCount: ptsRes.benefitedCount,
      benefitedNames: (ptsRes.benefited || []).map((p) => p.name),
      userReports,
      userBenefitedNames: userReports.filter((u) => u.militaryBenefit).map((u) => u.name)
    };

    ntState.history.unshift(report);
    if (ntState.history.length > 30) ntState.history.length = 30;
    ntState.activeTournament = null;

    const message = `[국가대표] ${active.year} ${active.label} ${resultLabel} — 선수단 ${squadPlayers.length}명 (포인트 ${ptsRes.awardedCount}명 지급${ptsRes.benefitedCount ? ` · 병역특례 ${ptsRes.benefitedCount}명` : ""})`;
    return {
      ok: true,
      key: active.key,
      label: active.label,
      result,
      resultLabel,
      report,
      squadNames: squadPlayers.map((p) => p.name),
      awardedCount: ptsRes.awardedCount,
      benefitedNames: report.benefitedNames,
      message
    };
  }

  /**
   * 일일 국가대표 스케줄러 — advanceDays에서 매일 1회 호출.
   *  1) 진행 중인 주요 대회 종료일 도달 → finishNationalTeamTournament
   *  2) 대기 중인 주요 대회 개막일 도달 → startNationalTeamTournament (미결정 시 자동 협조)
   *  3) 주요 대회 D-7 도달 → openNationalTeamCallup
   *  4) 소규모 대회 당일 → 기존 runNationalTeamTournament
   */
  function processNationalTeamDay(context) {
    if (!context || !context.currentDate) return [];
    const cur = String(context.currentDate);
    const ntState = ensureNationalTeamState(context);
    const events = [];

    // 1) 진행 중 주요 대회 종료 체크
    if (ntState.activeTournament && cur >= String(ntState.activeTournament.endDate)) {
      const fin = finishNationalTeamTournament(context);
      if (fin && fin.ok) {
        events.push({
          date: cur,
          type: "NATIONAL_TEAM_TOURNAMENT",
          tournament: fin.key,
          result: fin.result,
          report: fin.report,
          message: fin.message
        });
      }
    }

    // 2) 대기 중 주요 대회 개막 체크 (미결정 시 자동 협조)
    if (ntState.pendingCallup && cur >= String(ntState.pendingCallup.startDate)) {
      const st = startNationalTeamTournament(context);
      if (st && st.ok) {
        events.push({
          date: cur,
          type: "NATIONAL_TEAM_START",
          tournament: st.key,
          message: st.message
        });
      }
    }

    // 3) 주요 대회 D-7 차출 통보 체크
    isMajorCallupNoticeDay(context).forEach((key) => {
      if (ntState.activeTournament && ntState.activeTournament.key === key && ntState.activeTournament.year === context.currentYear) return;
      const callup = openNationalTeamCallup(context, key);
      if (callup && callup.ok && callup.hasUserPlayers) {
        events.push({
          date: cur,
          type: "NATIONAL_TEAM_CALLUP",
          tournament: key,
          callup: callup.pendingCallup,
          message: callup.message
        });
      }
    });

    // 4) 소규모 대회 당일 간소화 실행 (major: true는 위 1~3 파이프라인이 처리)
    isNationalTeamTournamentDay(context).forEach((key) => {
      const t = NATIONAL_TOURNAMENTS[key];
      if (!t || t.major) return;
      const ntRes = runNationalTeamTournament(context, key);
      if (ntRes && ntRes.ok) {
        events.push({
          date: cur,
          type: "NATIONAL_TEAM_TOURNAMENT",
          tournament: ntRes.key,
          result: ntRes.result,
          message: ntRes.message
        });
      }
    });

    return events;
  }

  /**
   * 대회 실행 — 성적을 결정론 롤로 산정하고 포인트/병역혜택을 지급한다. (소규모 대회 및 직접 호출용)
   *  반환: { ok, key, label, result, squad, benefitedNames, message }
   */
  function runNationalTeamTournament(context, key) {
    const t = NATIONAL_TOURNAMENTS[key];
    if (!t || !context) return { ok: false, reason: "유효하지 않은 대회입니다." };
    const fo = (typeof KBO_GM !== "undefined" && KBO_GM.FrontOffice) || (typeof globalThis !== "undefined" && globalThis.KBO_GM && globalThis.KBO_GM.FrontOffice);
    if (!fo || typeof fo.seededRoll !== "function") return { ok: false, reason: "FrontOffice.seededRoll 없음" };
    const squad = selectNationalTeamSquad(context);
    if (!squad.length) return { ok: false, reason: "선발 가능한 선수가 없습니다." };
    const roll = fo.seededRoll(`NT|${key}|${context.currentYear}`);
    // 성적 분포: 우승 15% · 준우승 15% · 3위/4강 20% · 8강 25% · 참가 25%
    let result = "PARTICIPATION";
    if (roll < 0.15) result = "CHAMPION";
    else if (roll < 0.3) result = "RUNNERUP";
    else if (roll < 0.5) result = t.points.THIRD != null ? "THIRD" : t.points.SEMI != null ? "SEMI" : "QUARTER";
    else if (roll < 0.75) result = t.points.QUARTER != null ? "QUARTER" : t.points.SEMI != null ? "SEMI" : "PARTICIPATION";
    const res = awardNationalTeamPoints(context, {
      tournament: key,
      result,
      players: squad,
      militaryBenefit: Boolean(t.militaryBenefit)
    });
    return {
      ok: true,
      key,
      label: t.label,
      result,
      resultLabel: NT_RESULT_LABEL[result] || result,
      squadNames: squad.map((p) => p.name),
      awardedCount: res.awardedCount,
      benefitedNames: (res.benefited || []).map((p) => p.name),
      message: `[국가대표] ${context.currentYear} ${t.label} ${NT_RESULT_LABEL[result] || result} — 선수단 ${squad.length}명 (포인트 ${res.awardedCount}명 지급${res.benefitedCount ? ` · 병역혜택 ${res.benefitedCount}명` : ""})`
    };
  }

  return {
    NT_SQUAD_SIZE,
    NATIONAL_TOURNAMENTS,
    ensureNationalTeamState,
    isNationalTeamDutyActive,
    isNationalTeamTournamentDay,
    isMajorCallupNoticeDay,
    selectNationalTeamSquad,
    awardNationalTeamPoints,
    openNationalTeamCallup,
    resolveNationalTeamCallup,
    startNationalTeamTournament,
    finishNationalTeamTournament,
    processNationalTeamDay,
    runNationalTeamTournament
  };
});
