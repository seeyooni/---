/**
 * KBO 단장 모드 (v1.0) — 시즌 회고 리포트 모듈 (KBO_GM.Retro)
 * "이번 시즌 단장의 결정이 승수에 얼마나 영향을 줬나"를 WAR(대체선수 대비 승리기여, 1 WAR ≈ 1승)로 정리한다.
 *
 *   - 기준점: 직전 시즌 종료(11월 4일) 시점 로스터 스냅샷 (첫해는 2025년 1월 1일 부임 시점)
 *   - 영입 효과: 스냅샷 이후 합류한 선수의 이번 시즌 WAR (영입 경로별: FA·트레이드·외국인·드래프트·2차 드래프트 등)
 *   - 이탈 손실: 스냅샷에 있었지만 떠난 선수가 이번 시즌 다른 팀에서 기록한 WAR (MLB 진출·방출은 직전 시즌 WAR로 추정)
 *   - 결정 순효과 = 영입 WAR - 이탈 WAR
 *   - 성장: 잔류 선수의 OVR 변화 (육성·노쇠화)
 *   - 운: 득실점 기반 기대 승수(피타고리안) 대비 실제 승수 차이
 *   - 트레이드 장부(누적): 트레이드마다 받은 선수가 우리 팀에서 낸 WAR vs 보낸 선수가 새 팀에서 낸 WAR (트레이드 연도부터 누적)
 *   - 드래프트 성과(누적): 우리 구단이 지명한 연도별 신인들이 지금까지 KBO에서 쌓은 WAR
 *   - 구단주 증액 효과: 올해 승인된 증액 이후 영입한 선수들의 WAR
 *
 * 의존: gm-schema.js (Player.getWar / getTrueOvr), gm-economy.js (재정 요약, 선택)
 */

(function (root, factory) {
  const retroModule = factory(root.KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM));
  if (typeof globalThis !== "undefined") {
    globalThis.KBO_GM = Object.assign(globalThis.KBO_GM || {}, { Retro: retroModule });
  }
  if (typeof window !== "undefined") {
    window.KBO_GM = Object.assign(window.KBO_GM || {}, { Retro: retroModule });
  }
  if (typeof module === "object" && module.exports) {
    module.exports = retroModule;
  }
})(typeof globalThis !== "undefined" ? globalThis : typeof self !== "undefined" ? self : this, function (KBO_GM) {
  "use strict";

  const MAX_STORED_REPORTS = 20;
  const ROUTE_LABEL = {
    FA: "FA 영입",
    FA_COMPENSATION: "FA 보상선수",
    TRADE: "트레이드",
    FOREIGN: "외국인 선수",
    DRAFT: "신인 드래프트",
    SECONDARY_DRAFT: "2차 드래프트",
    DEV: "육성선수 영입",
    FREE_AGENT_RELEASED: "자유계약(방출) 영입",
    WAIVER: "웨이버 영입", // [수정·감사] gm-setup 발급 경로가 WAIVER 로 기록되는데 라벨이 없어 전부 "기타 합류"로 뭉쳤다
    OTHER: "기타 합류"
  };

  const r1 = (v) => Math.round((Number(v) || 0) * 10) / 10;

  function teamPlayers(team) {
    return [
      ...team.getAllPlayers(),
      ...(team.militaryList || []),
      ...(team.foreignRehabList || [])
    ];
  }

  function warOf(p) {
    return typeof p.getWar === "function" ? Number(p.getWar()) || 0 : 0;
  }

  /** 기준 로스터 스냅샷 저장 (다음 리포트의 비교 기준) */
  function takeRosterSnapshot(context) {
    if (!context || typeof context.getUserTeam !== "function") return null;
    const team = context.getUserTeam();
    if (!team) return null;
    const players = {};
    teamPlayers(team).forEach((p) => {
      players[p.id] = { name: p.name, pos: p.pos, age: p.age, ovr: p.getTrueOvr(), war: r1(warOf(p)) };
    });
    context.retroSnapshot = {
      year: context.currentYear,
      date: context.currentDate,
      teamId: team.id,
      players
    };
    return context.retroSnapshot;
  }

  /** 유저 구단 트레이드 기록 (트레이드 실행 함수에서 호출) */
  // [kbo_simdata D1·E-9] 리그 트레이드 목표 연 5~12건 → 시즌 상한 12건
  const TRADE_SEASON_CAP = 12;
  function canTradeThisSeason(context) {
    const year = context && context.currentYear;
    const used = ((context && context.tradeLedger) || []).filter((t) => t.year === year).length;
    return { ok: used < TRADE_SEASON_CAP, used, cap: TRADE_SEASON_CAP };
  }

  function recordTrade(context, deal) {
    if (!context || !deal) return null;
    if (!Array.isArray(context.tradeLedger)) context.tradeLedger = [];
    const nameOf = (id) => {
      const found = findPlayerAnywhere(context, id);
      return found ? `${found.player.name}(${found.player.pos})` : id;
    };
    const partner = typeof context.getTeam === "function" ? context.getTeam(deal.partnerTeamId) : null;
    const entry = {
      id: `TRD_${context.currentYear}_${context.tradeLedger.length + 1}`,
      year: context.currentYear,
      date: context.currentDate,
      partnerTeamId: deal.partnerTeamId,
      partnerTeamName: partner ? partner.name : deal.partnerTeamId,
      sentIds: deal.sentIds || [],
      receivedIds: deal.receivedIds || [],
      sentNames: (deal.sentIds || []).map(nameOf),
      receivedNames: (deal.receivedIds || []).map(nameOf),
      // [위생·감사6·감사10] 장부에 지명권 병기 — 이력 카드에만 있던 정보(패키지 거래의 핵심 자산)가
      //  장부 카드에 빠져 "선수없음"처럼 보이던 것. 라벨은 호출자가 만들어 넘긴다(연도·라운드 표기 통일).
      sentPicks: deal.sentPicks || [],
      receivedPicks: deal.receivedPicks || [],
      cashManwon: deal.cashManwon || 0
    };
    context.tradeLedger.push(entry);
    return entry;
  }

  /**
   * fromYear 시즌부터 지금까지 선수가 쌓은 WAR (teamFilter(teamId)가 true인 시즌만)
   * - 지난 시즌은 career 기록(시즌 종료 시 소속 구단 기준), 이번 시즌은 현재 기록(rec) + 현재 소속 기준
   */
  function warSince(player, fromYear, currentYear, teamFilter) {
    let total = 0;
    (player.career || []).forEach((c) => {
      if (c.year >= fromYear && c.year < currentYear && teamFilter(c.teamId)) total += Number(c.war) || 0;
    });
    if (currentYear >= fromYear && teamFilter(player.teamId)) total += warOf(player);
    return total;
  }

  // 트레이드 장부: 받은 선수는 우리 구단에서, 보낸 선수는 다른 구단에서 쌓은 WAR
  const ledgerSides = (userTeamId) => ({
    received: (tid) => tid === userTeamId,
    sent: (tid) => Boolean(tid) && tid !== userTeamId
  });

  /**
   * 매일 호출: 트레이드 선수의 누적 WAR 를 장부에 적어 둔다.
   * 선수가 방출·은퇴·해외 진출로 리그를 떠나면 더 이상 찾을 수 없으므로 마지막 값이 그대로 남는다.
   * (예전에는 떠난 선수의 기록이 0으로 사라져 '보낸 선수 손실'이 적게 잡혔다)
   * 같은 날 구단주 증액 이후 최저 여유 예산도 기록한다 (증액분이 실제로 필요했는지 판단용).
   */
  function refreshDaily(context) {
    if (!context || typeof context.getUserTeam !== "function") return;
    const userTeamId = context.userTeamId;
    const year = context.currentYear;
    const sides = ledgerSides(userTeamId);
    (context.tradeLedger || []).forEach((t) => {
      if (!t.warBook) t.warBook = {};
      [["received", t.receivedIds], ["sent", t.sentIds]].forEach(([side, ids]) => {
        (ids || []).forEach((id) => {
          const found = findPlayerAnywhere(context, id);
          if (!found) return;
          t.warBook[id] = { war: r1(warSince(found.player, t.year, year, sides[side])), date: context.currentDate };
        });
      });
    });

    const team = context.getUserTeam();
    if (team && Array.isArray(context.ownerSupportLog)) {
      const room = team.budget - team.getTotalPayroll();
      context.ownerSupportLog.forEach((g) => {
        if (g.year !== year) return;
        g.minRoomSince = typeof g.minRoomSince === "number" ? Math.min(g.minRoomSince, room) : room;
      });
    }
  }

  function buildTradeLedgerSummary(context, userTeamId) {
    const year = context.currentYear;
    const sides = ledgerSides(userTeamId);
    return (context.tradeLedger || []).map((t) => {
      let departed = 0;
      const side = (ids, key) =>
        ids.reduce((s, id) => {
          const booked = t.warBook && t.warBook[id];
          const found = findPlayerAnywhere(context, id);
          if (found) {
            const live = warSince(found.player, t.year, year, sides[key]);
            // [수정·감사] 재이적하면 이번 시즌분이 살아있는 계산에서 빠진다(warSince 는 현 소속 기준 게이트) —
            //  장부 스냅샷(warBook)과 큰 쪽을 쓴다. 실측: 장부 2.8 → 재이적 후 gainedWar 0 이 되던 문제.
            return s + (booked ? Math.max(live, Number(booked.war) || 0) : live);
          }
          if (booked) {
            departed += 1;
            return s + (Number(booked.war) || 0);
          }
          return s;
        }, 0);
      const gained = r1(side(t.receivedIds, "received"));
      const lost = r1(side(t.sentIds, "sent"));
      return { ...t, gainedWar: gained, lostWar: lost, netWar: r1(gained - lost), departedCount: departed };
    });
  }

  function buildDraftClassSummary(context, userTeamId) {
    const year = context.currentYear;
    const classes = {};
    const ensureClass = (y) => {
      if (!classes[y]) classes[y] = { year: y, picks: 0, withUs: 0, war: 0, directWar: 0, delegatedWar: 0, best: null };
      return classes[y];
    };
    const addPick = (d, name, pos, ovr, war, teamName, isWithUs) => {
      const c = ensureClass(d.year);
      if (d.method === "DELEGATED") c.delegatedWar = r1(c.delegatedWar + war);
      else c.directWar = r1(c.directWar + war);
      c.picks += 1;
      if (isWithUs) c.withUs += 1;
      c.war = r1(c.war + war);
      if (!c.best || war > c.best.war) {
        c.best = { name, pos, round: d.round, overallPick: d.overallPick, ovr, war: r1(war), teamName };
      }
    };
    // [수정] 리그를 떠난 지명 선수(은퇴·포스팅)가 로스터에서 빠지는 순간 클래스 WAR·지명 수가 소급 감소하던 문제.
    //  보유 로스터(present) 밖의 아카이브·포스팅 스냅샷도 합산하되, 같은 선수가 양쪽에 있으면 1회만 센다.
    const presentIds = new Set();
    (context.kboTeams || []).forEach((t) => teamPlayers(t).forEach((p) => presentIds.add(p.id)));

    // 1) 리그에 남아 있는 지명 선수 — 현재 로스터 기준
    (context.kboTeams || []).forEach((t) => {
      teamPlayers(t).forEach((p) => {
        const d = p.draftInfo;
        if (!d || d.teamId !== userTeamId || typeof d.round !== "number") return;
        const war = warSince(p, d.year, year, () => true);
        addPick(d, p.name, p.pos, p.getTrueOvr(), war, t.name, t.id === userTeamId);
      });
    });
    // 2) 은퇴·방출 아카이브 — 커리어 총 WAR(아카이브 시점 마감)
    (context.retiredArchive || []).forEach((e) => {
      const d = e && e.draftInfo;
      if (!d || d.teamId !== userTeamId || typeof d.round !== "number") return;
      if (!e.id || presentIds.has(e.id)) return;
      addPick(d, e.name, e.pos, e.trueOvr != null ? e.trueOvr : null, Number(e.war) || 0, e.teamName || "", false);
    });
    // 3) MLB 포스팅 진출 — 진출 시점 KBO WAR 스냅샷
    (context.postingHistory || []).forEach((h) => {
      const d = h && h.draftInfo;
      if (!d || d.teamId !== userTeamId || typeof d.round !== "number") return;
      if (!h.playerId || presentIds.has(h.playerId)) return;
      addPick(d, h.playerName, h.pos, h.trueOvr != null ? h.trueOvr : null, Number(h.kboWar) || 0, "", false);
    });
    return Object.values(classes).sort((a, b) => b.year - a.year);
  }

  /**
   * 구단주 증액 효과 — '증액이 없었다면 불가능했던 지출'만 증액 덕분으로 본다.
   *   필요했던 증액 = 증액액 − (증액 이후 최저 여유 예산), 0~증액액 범위
   *     → 증액이 없었어도 여유 예산이 한 번도 마이너스가 되지 않았다면 효과 0 (같은 영입이 가능했음)
   *   증액 이후 FA·트레이드·외국인 영입 선수의 WAR × (필요했던 증액 ÷ 그 선수들 연봉 합, 최대 1)
   */
  function buildOwnerSupportSummary(context, team) {
    const year = context.currentYear;
    const grants = (context.ownerSupportLog || []).filter((g) => g.year === year);
    const allTimeManwon = (context.ownerSupportLog || []).reduce((s, g) => s + (g.amountManwon || 0), 0);
    if (!grants.length) return { grantsThisYear: 0, amountManwon: 0, allTimeManwon, acquiredAfter: [], acquiredWar: 0, warPerEok: null };
    const firstDate = grants.map((g) => g.date).sort()[0];
    const spendRoutes = new Set(["FA", "TRADE", "FOREIGN", "FA_COMPENSATION", "FREE_AGENT_RELEASED"]);
    const acquired = teamPlayers(team)
      .filter((p) => p.acquiredVia && spendRoutes.has(p.acquiredVia.type) && String(p.acquiredVia.date || "") >= firstDate)
      .map((p) => ({ name: p.name, pos: p.pos, route: p.acquiredVia.type, war: r1(warOf(p)), salary: p.salary || 0 }))
      .sort((a, b) => b.war - a.war);
    const amountManwon = grants.reduce((s, g) => s + (g.amountManwon || 0), 0);
    const currentRoom = team.budget - team.getTotalPayroll();
    const minRoom = grants.reduce((m, g) => Math.min(m, typeof g.minRoomSince === "number" ? g.minRoomSince : currentRoom), currentRoom);
    const neededManwon = Math.max(0, Math.min(amountManwon, amountManwon - minRoom));
    const acquiredSalary = acquired.reduce((s, a) => s + a.salary, 0);
    const share = neededManwon > 0 && acquiredSalary > 0 ? Math.min(1, neededManwon / acquiredSalary) : 0;
    const rawWar = acquired.reduce((s, a) => s + a.war, 0);
    const acquiredWar = r1(rawWar * share);
    return {
      grantsThisYear: grants.length,
      amountManwon,
      allTimeManwon,
      firstGrantDate: firstDate,
      minRoomManwon: minRoom,
      neededManwon,
      attributionShare: Math.round(share * 100),
      rawAcquiredWar: r1(rawWar),
      acquiredAfter: acquired.slice(0, 6),
      acquiredWar,
      warPerEok: neededManwon > 0 ? r1(acquiredWar / (neededManwon / 10000)) : null
    };
  }

  function findPlayerAnywhere(context, playerId) {
    for (const t of context.kboTeams || []) {
      const p = teamPlayers(t).find((x) => x.id === playerId);
      if (p) return { player: p, team: t };
    }
    const fa = (context.faPool || []).find((x) => x.id === playerId);
    if (fa) return { player: fa, team: null };
    // [S20-9 B3] 방출·해외 경력직 풀까지 탐색해 트레이드 장부 WAR 유실 방지
    const rel = (context.releasedPool || []).find((x) => x.id === playerId);
    if (rel) return { player: rel, team: null };
    const npb = (context.npbPool || []).find((x) => x.id === playerId);
    if (npb) return { player: npb, team: null };
    return null;
  }

  /* ── [요청] 연말 결산 — 12월 31일이 지나 새해(1/1)가 되면 지난 한 해를 문서로 마무리한다.
         원천: seasonRetros(11/4 시즌 회고)·seasonHistory(순위 아카이브)·finance(시즌 장부 마감)·faSignedHistory·retiredArchive ── */
  function buildYearSettlement(context) {
    if (!context) return null;
    const team = typeof context.getUserTeam === "function" ? context.getUserTeam() : null;
    if (!team) return null;
    const calYear = Number(String(context.currentDate || "").slice(0, 4)) - 1; // 새해 1/1 기준 — 결산 대상은 지난 해
    if (!Number.isFinite(calYear)) return null;
    const retro = (context.seasonRetros || []).find((r) => r && Number(r.year) === calYear) || null;
    const hist = (context.seasonHistory || []).find((h) => h && Number(h.year) === calYear) || null;
    const standRow = hist && Array.isArray(hist.standings) ? hist.standings.find((s) => s && s.teamId === team.id) : null;
    const fin = team.finance || {};
    if (!retro && !standRow && !fin.booksClosed) return null; // 결산할 데이터가 없는 해(게임 시작 전 등)는 조용히 생략
    const cls = (retro && Array.isArray(retro.draftClasses) ? retro.draftClasses : []).find((c) => c && Number(c.year) === calYear) || null;
    const faSigned = (context.faSignedHistory || []).filter((x) => String((x && x.date) || "").slice(0, 4) === String(calYear)).length;
    const retired = (context.retiredArchive || []).filter((e) => e && Number(e.retiredYear) === calYear).length;
    const rank = retro && retro.rank ? retro.rank : standRow ? standRow.rank : null;
    const rec = retro && retro.record ? retro.record : standRow ? { w: standRow.w, l: standRow.l, d: standRow.d } : null;
    const goal = retro && retro.goal ? retro.goal : null;
    const headline = rank
      ? `${calYear}년 결산 — 정규시즌 ${rank}위${rec ? ` (${rec.w}승 ${rec.l}패)` : ""}${goal ? (goal.achieved ? " · 구단주 목표 달성" : " · 구단주 목표 미달") : ""}`
      : `${calYear}년 결산 — 한 해를 마무리합니다`;
    return {
      year: calYear,
      teamId: team.id,
      teamName: team.name,
      headline,
      record: rec,
      rank: rank || null,
      goal,
      finance: {
        revenue: fin.seasonRevenue || 0,
        cost: fin.seasonOperatingCost || 0,
        carryover: fin.carryover || 0,
        closingAvailable: fin.closingAvailable != null ? fin.closingAvailable : null,
        deficitWeeks: fin.deficitWeeks || 0
      },
      winter: { faSigned, drafted: cls ? cls.picks || 0 : 0 },
      draftBest: cls && cls.best ? cls.best : null,
      people: {
        retired,
        ownerTrust: team.ownerTrust != null ? team.ownerTrust : null,
        fanRatio: team.fanRatio != null ? team.fanRatio : null
      },
      next: { expectation: (team.ownerExpectation && (team.ownerExpectation.goalTitle || team.ownerExpectation.title)) || null }
    };
  }

  /** 시즌 회고 리포트 생성 (11월 4일 자동 호출, 리포트 생성 후 다음 시즌 기준 스냅샷을 새로 찍는다) */
  function buildSeasonRetrospective(context) {
    if (!context || typeof context.getUserTeam !== "function") return null;
    const team = context.getUserTeam();
    const snap = context.retroSnapshot;
    if (!team || !snap || snap.teamId !== team.id) return null;
    const year = context.currentYear;

    // 1) 팀 성적과 운
    const rec = team.record || { w: 0, l: 0, d: 0, rs: 0, ra: 0 };
    const games = (rec.w || 0) + (rec.l || 0) + (rec.d || 0);
    const rs = rec.rs || 0;
    const ra = rec.ra || 0;
    const pythPct = rs + ra > 0 ? Math.pow(rs, 1.83) / (Math.pow(rs, 1.83) + Math.pow(ra, 1.83)) : 0.5;
    const expectedWins = r1(pythPct * ((rec.w || 0) + (rec.l || 0)));
    const luckWins = r1((rec.w || 0) - expectedWins);
    const standingRow = (context.standings || []).find((s) => s.teamId === team.id) || {};
    const goal = team.ownerExpectation || null;

    // 2) 영입 / 이탈 / 잔류 분류
    const current = teamPlayers(team);
    const currentIds = new Set(current.map((p) => p.id));
    const acquired = current
      .filter((p) => !snap.players[p.id])
      .map((p) => {
        const via = (p.acquiredVia && p.acquiredVia.type) || "OTHER";
        return { id: p.id, name: p.name, pos: p.pos, age: p.age, ovr: p.getTrueOvr(), war: r1(warOf(p)), route: via, routeLabel: ROUTE_LABEL[via] || ROUTE_LABEL.OTHER };
      })
      .sort((a, b) => b.war - a.war);

    const postedIds = new Set((context.postingHistory || []).map((h) => h.playerId));
    const departed = Object.keys(snap.players)
      .filter((id) => !currentIds.has(id))
      .map((id) => {
        const before = snap.players[id];
        const found = findPlayerAnywhere(context, id);
        if (found) {
          // FA 풀에서 발견되면 team 이 null 이다 — 크래시 대신 'FA 시장' 으로 표기 (2026-10-24 잠복 크래시 수정, 프로브 재현)
          return { id, name: before.name, pos: before.pos, war: r1(warOf(found.player)), destination: found.team ? found.team.name : "FA 시장", estimated: false };
        }
        // KBO 밖으로 떠난 선수(MLB 진출·방출·은퇴)는 이번 시즌 기록이 없으므로 직전 시즌 WAR로 손실을 추정
        return {
          id,
          name: before.name,
          pos: before.pos,
          war: r1(Math.max(0, before.war || 0)),
          destination: postedIds.has(id) ? "MLB 진출" : "방출·은퇴",
          estimated: true
        };
      })
      .sort((a, b) => b.war - a.war);

    const returning = current
      .filter((p) => snap.players[p.id])
      .map((p) => ({ id: p.id, name: p.name, pos: p.pos, age: p.age, ovrBefore: snap.players[p.id].ovr, ovrNow: p.getTrueOvr(), war: r1(warOf(p)) }))
      .map((x) => ({ ...x, ovrDelta: x.ovrNow - x.ovrBefore }));

    // 3) 경로별 합계 및 순효과
    const byRoute = {};
    acquired.forEach((a) => {
      if (!byRoute[a.route]) byRoute[a.route] = { route: a.route, label: a.routeLabel, count: 0, war: 0 };
      byRoute[a.route].count += 1;
      byRoute[a.route].war = r1(byRoute[a.route].war + a.war);
    });
    const acquiredWar = r1(acquired.reduce((s, a) => s + a.war, 0));
    const departedWar = r1(departed.reduce((s, d) => s + d.war, 0));
    const netDecisionWins = r1(acquiredWar - departedWar);
    const returningWar = r1(returning.reduce((s, x) => s + x.war, 0));
    const growth = returning.slice().sort((a, b) => b.ovrDelta - a.ovrDelta);

    // 4) 재정
    const fin =
      KBO_GM && KBO_GM.Economy && typeof KBO_GM.Economy.getFinanceSummary === "function"
        ? KBO_GM.Economy.getFinanceSummary(context, team)
        : null;

    // 5) 한 줄 요약
    const headline = [
      `${year} 시즌 ${rec.w}승 ${rec.l}패 ${rec.d || 0}무 (${standingRow.rank || "-"}위)`,
      `결정 순효과 ${netDecisionWins >= 0 ? "+" : ""}${netDecisionWins}승 (영입 +${acquiredWar} / 이탈 -${departedWar})`,
      `운 ${luckWins >= 0 ? "+" : ""}${luckWins}승 (득실점 기대 ${expectedWins}승)`
    ].join(" · ");

    const report = {
      year,
      generatedDate: context.currentDate,
      teamId: team.id,
      teamName: team.name,
      headline,
      record: { w: rec.w || 0, l: rec.l || 0, d: rec.d || 0, rs, ra, games },
      rank: standingRow.rank || null,
      goal: goal ? { title: goal.goalTitle, targetRank: goal.targetRank, achieved: standingRow.rank ? standingRow.rank <= goal.targetRank : null } : null,
      expectedWins,
      luckWins,
      acquiredWar,
      departedWar,
      netDecisionWins,
      returningWar,
      byRoute: Object.values(byRoute).sort((a, b) => b.war - a.war),
      acquired: acquired.slice(0, 12),
      departed: departed.slice(0, 12),
      topGrowth: growth.filter((x) => x.ovrDelta > 0).slice(0, 5),
      topDecline: growth.filter((x) => x.ovrDelta < 0).slice(-5).reverse(),
      finance: fin
        ? { subsidy: fin.subsidy, carryover: fin.carryover, revenue: fin.seasonRevenue, payroll: fin.payroll, available: fin.available, deficitWeeks: fin.deficitWeeks }
        : null,
      baseline: { year: snap.year, date: snap.date },
      tradeLedger: buildTradeLedgerSummary(context, team.id),
      draftClasses: buildDraftClassSummary(context, team.id),
      ownerSupport: buildOwnerSupportSummary(context, team)
    };

    // [시즌 결산 특집호] 과거 연도 재열람 시에도 당시 주역·수상·평결 스냅샷을 그대로 복원할 수 있도록 경량 저장
    report.reviewSnapshot = buildSeasonReviewSnapshot(context, team, report);

    if (!Array.isArray(context.seasonRetros)) context.seasonRetros = [];
    context.seasonRetros = context.seasonRetros.filter((r) => r.year !== year);
    context.seasonRetros.unshift(report);
    if (context.seasonRetros.length > MAX_STORED_REPORTS) context.seasonRetros.length = MAX_STORED_REPORTS;

    takeRosterSnapshot(context);
    return report;
  }

  function formatPlayerLine(p) {
    if (!p) return "";
    const r = p.rec || {};
    if (p.type === "pitcher") {
      const ip = Number(r.ip || 0);
      const era = ip > 0 ? ((Number(r.er || 0) * 9) / ip).toFixed(2) : "-";
      return `${r.w || 0}승 ${r.l || 0}패${r.sv ? ` ${r.sv}세이브` : ""}${r.hld ? ` ${r.hld}홀드` : ""} · ERA ${era} · ${ip.toFixed(1)}이닝`;
    }
    const ab = Number(r.ab || 0);
    const h = Number(r.h || 0);
    const avg = ab > 0 ? (h / ab).toFixed(3).replace(/^0/, "") : ".000";
    return `타율 ${avg} · ${r.hr || 0}홈런 · ${r.rbi || 0}타점`;
  }

  function buildSeasonReviewSnapshot(context, team, report) {
    const year = report.year;
    const allP = team ? teamPlayers(team) : [];
    const bestBat = allP
      .filter((p) => p && p.type === "batter")
      .sort((a, b) => warOf(b) - warOf(a))[0] || null;
    const bestPit = allP
      .filter((p) => p && p.type === "pitcher")
      .sort((a, b) => warOf(b) - warOf(a))[0] || null;

    const psRec = (context.postseasonHistory || []).find((h) => h && Number(h.year) === Number(year)) || null;
    const isChamp = Boolean(psRec && psRec.championTeamId === team.id);
    const psPayout = psRec && Number.isFinite(Number(psRec.userTeamPayout)) ? Number(psRec.userTeamPayout) : 0;

    // 구단주 평결 (읽기 전용 SSOT: KBO_GM.Career.computeAnnualReview)
    let annualReview = null;
    if (KBO_GM && KBO_GM.Career && typeof KBO_GM.Career.computeAnnualReview === "function") {
      try {
        annualReview = KBO_GM.Career.computeAnnualReview(context, year);
      } catch (_e) {
        annualReview = null;
      }
    }

    // 올해 은퇴/작별 베테랑 1명 (퇴단·은퇴 아카이브 또는 이탈자 중 최고 WAR/연차)
    const retiredThisYear = (context.retiredArchive || [])
      .filter((r) => r && Number(r.retiredYear || r.year) === Number(year) && (!r.teamId || r.teamId === team.id))
      .sort((a, b) => (b.careerWar || b.ovr || 0) - (a.careerWar || a.ovr || 0))[0] || null;
    const farewell = retiredThisYear
      ? { name: retiredThisYear.name, pos: retiredThisYear.pos || "", age: retiredThisYear.age || null, kind: "RETIRED", note: `현역 은퇴 · 통산 ${retiredThisYear.seasons || ""}시즌의 헌신에 감사드립니다.` }
      : (report.departed && report.departed[0]
          ? { name: report.departed[0].name, pos: report.departed[0].pos || "", age: null, kind: "DEPARTED", note: `${report.departed[0].destination}으로 떠난 주축 (WAR ${report.departed[0].war})` }
          : null);

    // 주장/간판 이름
    const captain = allP.find((p) => p && p.id === team.captainId) || bestBat || bestPit || null;

    // 내일(11/5) FA 자격 임박 핵심 선수 3명 (11/5 정산 +1년 반영 기준: 고졸 faYears>=7 · 대졸 faYears>=6 & 계약 1년 이하)
    const upcomingFA = allP
      .filter((p) => {
        if (!p || p.nationality !== "KOR" || p.isAsianQuarter) return false;
        if (year === 2026 && (p.fa2026Eligible || p.fa2026Grade)) return true;
        const reqYears = p.origin === "UNIV" ? 7 : 8;
        return (p.contractYears || 1) <= 1 && (p.faYears || 0) >= reqYears - 1;
      })
      .sort((a, b) => warOf(b) - warOf(a) || b.getTrueOvr() - a.getTrueOvr())
      .slice(0, 3)
      .map((p) => ({ name: p.name, pos: p.pos, age: p.age, ovr: p.getTrueOvr(), war: r1(warOf(p)) }));

    // 당해 개막 공약
    const pledge = team && team.seasonPledge && Number(team.seasonPledge.year) === Number(year)
      ? { label: team.seasonPledge.label, achieved: team.seasonPledge.achieved ?? (report.goal ? report.goal.achieved : null) }
      : null;

    // 3개년 단장 목표 진행 현황 (해당 연도가 계획 기간 내일 때)
    let planProgress = null;
    if (context.gmPlan && KBO_GM && KBO_GM.Setup && typeof KBO_GM.Setup.getThreeYearPlanTarget === "function") {
      const pt = KBO_GM.Setup.getThreeYearPlanTarget(context.gmPlan, year);
      if (pt) {
        const rnk = Number(report.rank) || null;
        planProgress = {
          code: pt.planCode,
          label: pt.planLabel,
          yearIndex: pt.yearIndex,
          totalYears: pt.totalYears,
          targetRank: pt.targetRank,
          achieved: rnk ? rnk <= pt.targetRank : null
        };
      }
    }

    return {
      isChamp,
      psChampionName: psRec ? psRec.championTeamName : null,
      psMvpName: psRec ? psRec.ksMvpName || (psRec.ksMvp && psRec.ksMvp.name) || null : null,
      psPayout,
      teamMvps: {
        batter: bestBat ? { name: bestBat.name, pos: bestBat.pos, war: r1(warOf(bestBat)), ovr: bestBat.getTrueOvr(), line: formatPlayerLine(bestBat) } : null,
        pitcher: bestPit ? { name: bestPit.name, pos: bestPit.pos, war: r1(warOf(bestPit)), ovr: bestPit.getTrueOvr(), line: formatPlayerLine(bestPit) } : null
      },
      farewell,
      captainName: captain ? captain.name : "선수단 대표",
      fanRatio: Number.isFinite(Number(team.fanRatio)) ? Math.round(Number(team.fanRatio)) : 55,
      ownerTrust: Number.isFinite(Number(team.ownerTrust)) ? Math.round(Number(team.ownerTrust)) : 60,
      annualReview: annualReview
        ? { grade: annualReview.grade, totalScore: annualReview.totalScore, comment: annualReview.comment, archetypeLabel: annualReview.archetypeLabel }
        : null,
      pledge,
      planProgress,
      upcomingFA
    };
  }

  /**
   * [시즌 결산 특집호] 4장 모달 렌더링용 단일 페이로드 조합 (라이브 11/4 및 기록실 과거 연도 재열람 공용)
   */
  function buildSeasonReviewPayload(context, yearOrReport) {
    if (!context) return null;
    const reports = Array.isArray(context.seasonRetros) ? context.seasonRetros : [];
    const report =
      yearOrReport && typeof yearOrReport === "object"
        ? yearOrReport
        : reports.find((r) => r && Number(r.year) === Number(yearOrReport)) || reports[0] || null;
    if (!report) return null;

    const team = (context.kboTeams || []).find((t) => t.id === report.teamId) || (typeof context.getUserTeam === "function" ? context.getUserTeam() : null);
    const snap = report.reviewSnapshot || (team ? buildSeasonReviewSnapshot(context, team, report) : {});
    const year = report.year;
    const rank = Number(report.rank) || 5;
    const rec = report.record || { w: 0, l: 0, d: 0, rs: 0, ra: 0 };
    const isChamp = Boolean(snap.isChamp);

    // 1) 시즌 결과별 4종 톤 분기 (Creative Director 설계)
    let tone = "REBUILD";
    let bannerTag = `${year} SEASON REVIEW · 구단 납회 브리핑`;
    let frontHeadline = `순위표 너머의 수확 — ${report.teamName}, 내일을 확인한 ${rec.w}승의 계절`;
    if (isChamp) {
      tone = "CHAMPION";
      bannerTag = `${year} SPECIAL EXTRA · 한국시리즈 우승 호외`;
      frontHeadline = `마침내 정점에 서다 — ${report.teamName}, ${year} 한국시리즈 대관식`;
    } else if (rank <= 5) {
      tone = "POSTSEASON";
      bannerTag = `${year} SEASON REVIEW · 가을야구 결산`;
      frontHeadline = `가을은 여기까지였으나 — ${report.teamName}, 마지막까지 싸운 ${year}년`;
    } else if (rank >= 9) {
      tone = "BOTTOM";
      bannerTag = `${year} SEASON REVIEW · 시즌 결산 사설`;
      frontHeadline = `뼈아픈 겨울의 문턱 — ${report.teamName}, ${rec.l}패가 남긴 숙제`;
    }

    // 2) 우리 팀 리그 수상 뱃지 (awardsHistory에 해당 연도 기록이 있으면 연결)
    const awardEntry = (context.awardsHistory || []).find((a) => a && Number(a.year) === Number(year)) || null;
    const teamAwards = [];
    if (awardEntry) {
      if (awardEntry.mvp && awardEntry.mvp.teamId === report.teamId) teamAwards.push(`정규시즌 MVP · ${awardEntry.mvp.name}`);
      if (awardEntry.rookie && awardEntry.rookie.teamId === report.teamId) teamAwards.push(`신인왕 · ${awardEntry.rookie.name}`);
      (awardEntry.goldenGlove || []).forEach((g) => {
        if (g && g.teamId === report.teamId && teamAwards.length < 4) teamAwards.push(`골든글러브(${g.pos}) · ${g.name}`);
      });
    }

    // 3) 납회식 3인의 한마디 (구단주 · 주장/간판 · 팬 여론)
    const youngStar = (report.topGrowth && report.topGrowth[0]) || null;
    const bestAcq = (report.acquired && report.acquired[0]) || null;
    const ownerLine =
      (snap.annualReview && snap.annualReview.comment) ||
      (isChamp
        ? "최고의 한 해였습니다. 우승의 영광을 내년에도 이어갈 수 있도록 전폭 지원하겠습니다."
        : rank <= 5
          ? "가을야구 무대에서 경쟁력을 증명했습니다. 다음 시즌에는 한 계단 더 올라서야 합니다."
          : rank >= 9
            ? "성적은 냉정합니다. 이번 겨울 프런트의 결단력을 증명해 주십시오."
            : "과정의 의미는 있었으나 팬들의 눈높이는 더 높습니다. 알찬 스토브리그를 기대합니다.");

    const captainLine = isChamp
      ? "마지막 아웃카운트 순간을 평생 잊지 못할 겁니다. 이 동료들과 함께여서 해냈습니다."
      : rank <= 5
        ? "가을 무대의 아쉬움이 큽니다. 겨우내 부족했던 한 끗을 채워 반드시 돌아오겠습니다."
        : youngStar
          ? `결과는 아쉽지만 ${youngStar.name} 같은 후배들이 부쩍 성장했습니다. 내년엔 분명 달라질 겁니다.`
          : "팬들께 죄송한 마음이 큽니다. 스프링캠프 첫날부터 다시 독하게 준비하겠습니다.";

    const fanLine = isChamp
      ? `${year}년 가을은 평생 안주감입니다. 우승 단장님, 올해 진짜 행복했습니다!`
      : bestAcq && bestAcq.war >= 2.0
        ? `${bestAcq.name}(${bestAcq.routeLabel}) 데려온 건 정말 신의 한 수였다. 이번 겨울도 믿어본다.`
        : youngStar
          ? `순위표는 아쉬웠어도 ${youngStar.name} 커가는 거 보는 맛에 야구장 갔다.`
          : snap.fanRatio >= 60
            ? "아쉬운 순간도 있었지만 끝까지 포기하지 않는 야구였다. 내년 개막전이 벌써 기다려진다."
            : "이번 겨울 스토브리그가 진짜 시험대다. 팬들이 납득할 보강을 보여달라.";

    // 4) 불운 시 유능감 보호 코멘트 (Game Designer 설계)
    const luckNote =
      report.luckWins <= -3 && report.netDecisionWins > 0
        ? `득실점 기대 대비 불운(${report.luckWins}승)이 겹쳤으나, 프런트 영입 결정은 +${report.netDecisionWins}승을 만들어냈습니다.`
        : report.luckWins >= 3
          ? `기대 승수 대비 +${report.luckWins}승을 더 거둔 접전 강세 시즌이었습니다.`
          : "";

    // 5) 내년 최우선 과제 1~2개 자동 요약
    const priorities = [];
    if (report.departedWar > report.acquiredWar + 1.0) {
      priorities.push(`전력 이탈(-${r1(report.departedWar - report.acquiredWar)} WAR) 보강: FA·외국인 시장 적극 공략`);
    }
    if (report.finance && (report.finance.deficitWeeks > 0 || (report.finance.available || 0) < 100000)) {
      priorities.push("재정 건전성 회복: 연봉 총액 관리 및 가성비 리툴링");
    }
    if ((report.topDecline || []).length >= 2) {
      priorities.push(`주축 노쇠화 대응: ${report.topDecline[0].name} 등 세대교체·육성 가속`);
    }
    if (!priorities.length) {
      priorities.push(isChamp ? "왕조 수성: 핵심 내부 FA 단속 및 불펜 뎁스 유지" : "우승권 도약: 약점 포지션 정밀 보강과 내부 FA 정리");
    }
    if (priorities.length < 2 && (snap.upcomingFA || []).length > 0) {
      priorities.push(`11/5 FA 개장 대비: ${snap.upcomingFA[0].name} 등 핵심 잔류 협상 전략 수립`);
    }

    return {
      year,
      teamId: report.teamId,
      teamName: report.teamName,
      tone,
      bannerTag,
      frontHeadline,
      subHeadline: report.headline,
      rank,
      record: rec,
      goal: report.goal,
      expectedWins: report.expectedWins,
      luckWins: report.luckWins,
      luckNote,
      postseason: {
        isChamp,
        championName: snap.psChampionName,
        ksMvpName: snap.psMvpName,
        payout: snap.psPayout || 0
      },
      teamMvps: snap.teamMvps || { batter: null, pitcher: null },
      teamAwards,
      topGrowth: (report.topGrowth || []).slice(0, 2),
      topDecline: (report.topDecline || []).slice(0, 2),
      farewell: snap.farewell || null,
      voices: {
        owner: ownerLine,
        captainName: snap.captainName || "주장",
        captain: captainLine,
        fanRatio: snap.fanRatio,
        fans: fanLine
      },
      review: snap.annualReview || null,
      pledge: snap.pledge || null,
      planProgress: snap.planProgress || null,
      decisions: {
        netDecisionWins: report.netDecisionWins,
        acquiredWar: report.acquiredWar,
        departedWar: report.departedWar,
        bestAcquisition: (report.acquired && report.acquired[0]) || null,
        biggestDeparture: (report.departed && report.departed[0]) || null
      },
      finance: report.finance || null,
      upcomingFA: (snap.upcomingFA || []).slice(0, 3),
      priorities: priorities.slice(0, 2),
      ctaLabel: `${year} 시즌 마감 · 스토브리그로`
    };
  }

  return {
    ROUTE_LABEL,
    recordTrade,
    canTradeThisSeason,
    TRADE_SEASON_CAP,
    refreshDaily,
    warSince,
    buildTradeLedgerSummary, // [수정·감사] 프로브·점검용 공개(내부 계산은 buildSeasonRetrospective 와 동일)
    takeRosterSnapshot,
    buildSeasonRetrospective,
    buildSeasonReviewPayload,
    buildYearSettlement
  };
});

