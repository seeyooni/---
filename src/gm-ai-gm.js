/**
 * KBO 단장 모드 (v1.0) — 활동적 AI 단장 계층 (KBO_GM.AIGM)
 *
 * 리그의 AI 구단들에게 시즌 목표(윈나우/리빌딩/준수)와 포지션 니즈를 부여하고,
 * AI↔AI 트레이드와 AI→유저 트레이드 오퍼를 능동적으로 생성한다.
 * 리그가 유저 없이도 움직이는 "생태계" 체감이 목적(사용자 방향 결정, 2026-10-22).
 *
 *   - 빈도는 난이도에 연동: 쉬움 월 0~1건 / 보통 월 1~2건(KBO 현실 수준) / 어려움 월 3~5건.
 *     7월(데드라인 7/31 직전)에는 활동이 집중된다.
 *   - 밸류 판정은 유저 트레이드와 같은 공식(OVR 65% + 잠재력 35% - 노령 페널티, gm-setup.js 트레이드 참조)을 쓰되
 *     매수 구단은 니즈 보너스(×1.12), 리빌딩 매도 구단은 유망주 프리미엄(×1.15)의 비대칭 평가로 현실적 트레이드를 만든다.
 *   - 규정 준수: 7/31 트레이드 마감, 구단별 시즌 12건 상한(유저와 동일), 외국인↔외국인 원칙.
 *   - 모든 체결은 context.tradeHistory에 기록된다 — 리그 뉴스(트레이드)와 트레이드 협상실 로그 양쪽에 자동 노출.
 *   - AI→유저 오퍼는 context.pendingEvents(AI_TRADE_OFFER)로 전달되어 결정 대기함 + 협상실에서 수락/거절된다.
 */
(function (root, factory) {
  const mod = factory(root.KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM));
  if (typeof globalThis !== "undefined") {
    globalThis.KBO_GM = Object.assign(globalThis.KBO_GM || {}, { AIGM: mod });
  }
  if (typeof window !== "undefined") {
    window.KBO_GM = Object.assign(window.KBO_GM || {}, { AIGM: mod });
  }
  if (typeof module === "object" && module.exports) {
    module.exports = mod;
  }
})(typeof globalThis !== "undefined" ? globalThis : typeof self !== "undefined" ? self : this, function (KBO_GM) {
  "use strict";

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const AI_TRADE_CAP = 12; // 유저(gm-retro.js › TRADE_SEASON_CAP)와 동일한 구단별 시즌 상한

  /* ── 포지션 니즈 판정 단위 그룹 ── */
  const ALL_GROUPS = ["C", "IF", "OF", "DH", "SP", "BP"];
  function groupOfPos(pos, type) {
    if (type === "pitcher") return pos === "SP" ? "SP" : "BP";
    if (pos === "C") return "C";
    if (["1B", "2B", "3B", "SS"].includes(pos)) return "IF";
    if (["LF", "CF", "RF"].includes(pos)) return "OF";
    return "DH";
  }
  const isForeign = (p) => Boolean(p && p.nationality && p.nationality !== "KOR");
  const healthy = (p) => !p.injury || !p.injury.active;

  /* ── 밸류: 유저 트레이드 공식과 동일 (gm-setup.js › executePlayerTrade 계열) ──
     §구 트랙 A(2026-10-27): 여기에 '시장 승수'(PSI·슈퍼스타·언터처블·덤핑)를 곱한다 — 외국인은 승수 1.
     승수는 gm-economy(단일 출처)에서 오고, 없으면 기존 정적 공식으로 폴백(롤백 용이). */
  const basePlayerVal = (p) =>
    p.getTrueOvr() * 0.65 + (p.potential || 70) * 0.35 - Math.max(0, (p.age || 24) - 30) * 1.5;
  const playerVal = (context, p) => {
    const base = basePlayerVal(p);
    const eco = KBO_GM && KBO_GM.Economy;
    return eco && typeof eco.marketValueMultiplier === "function" ? base * eco.marketValueMultiplier(context, p) : base;
  };
  const marketHeat = (context) => {
    const eco = KBO_GM && KBO_GM.Economy;
    return eco && typeof eco.deadlineHeat === "function" ? eco.deadlineHeat(context) : 1;
  };
  const prospectPremium = (context, p) => {
    const eco = KBO_GM && KBO_GM.Economy;
    return eco && typeof eco.rebuildProspectPremium === "function" ? eco.rebuildProspectPremium(context, p) : 1.15;
  };

  /* ═══════════ 1. 시즌 목표 부여 (시즌당 1회) ═══════════ */
  function ensureSeasonObjectives(context) {
    const year = context.currentYear || 2025;
    if (context._aiGmObjectivesYear === year) return;
    context._aiGmObjectivesYear = year;
    const rankOf = {};
    (context.standings || []).forEach((s) => {
      if (s && s.teamId) rankOf[s.teamId] = s.rank;
    });
    context.kboTeams.forEach((team) => {
      const oneG = team.roster1G || [];
      if (!oneG.length) {
        team.aiGmObjective = "STEADY";
        return;
      }
      const avgOvr = oneG.reduce((s, p) => s + p.getTrueOvr(), 0) / oneG.length;
      const avgAge = oneG.reduce((s, p) => s + (p.age || 25), 0) / oneG.length;
      const rank = rankOf[team.id];
      const strong = avgOvr >= 74.5;
      const old = avgAge >= 29.3;
      const weak = avgOvr < 72.5;
      let objective = "STEADY";
      if (rank != null) {
        if (rank <= 5 && strong) objective = "WIN_NOW";
        else if (rank >= 7 && (old || weak)) objective = "REBUILD";
      } else {
        // 시즌 1(순위 미정): 전력·나이로 판정
        if (strong && !old) objective = "WIN_NOW";
        else if (old || weak) objective = "REBUILD";
      }
      team.aiGmObjective = objective;
    });
  }

  /* ═══════════ 2. 니즈·매도 평가 ═══════════ */
  function groupBestOvr(team) {
    const g = {};
    (team.roster1G || []).forEach((p) => {
      const k = groupOfPos(p.pos, p.type);
      const o = p.getTrueOvr();
      if (g[k] == null || o > g[k]) g[k] = o;
    });
    return g;
  }
  function teamNeeds(team) {
    const g = groupBestOvr(team);
    // 상대적 약점: 그룹별 1군 최고 OVR이 가장 낮은 2개 그룹.
    // 절대 컷을 쓰면 리그 평균 전력이 높은 실제 로스터에서 니즈가 아예 발생하지 않는다.
    return ALL_GROUPS.filter((k) => g[k] != null).sort((a, b) => g[a] - g[b]).slice(0, 2);
  }

  /* 매도 목록: 리빌딩 → 1군 국내 베테랑(30세+ OVR 74+)·외인 에이스급(28세+ OVR 75+) / 윈나우 → 2군·육성 유망주 */
  function sellList(team) {
    const obj = team.aiGmObjective || "STEADY";
    if (obj === "REBUILD") {
      return (team.roster1G || []).filter(
        (p) => healthy(p) && (isForeign(p) ? p.age >= 28 && p.getTrueOvr() >= 75 : p.age >= 30 && p.getTrueOvr() >= 74)
      );
    }
    if (obj === "WIN_NOW") {
      return [...(team.roster2G || []), ...(team.rosterDev || [])].filter(
        (p) => !isForeign(p) && p.age <= 23 && (p.potential || 70) >= 76
      );
    }
    return [];
  }

  /* ═══════════ 3. 트레이드 실행기 (AI↔AI / AI↔유저 공용) ═══════════ */
  function tradesThisYearByTeam(context, teamId) {
    const year = String(context.currentYear || 2025);
    return (context.tradeHistory || []).filter(
      (r) => r && typeof r.date === "string" && r.date.slice(0, 4) === year && (r.fromTeamId === teamId || r.toTeamId === teamId)
    ).length;
  }

  function movePlayerOut(team, player) {
    ["roster1G", "roster2G", "rosterDev"].forEach((rk) => {
      if (Array.isArray(team[rk])) team[rk] = team[rk].filter((p) => p.id !== player.id);
    });
  }
  function movePlayerIn(context, team, player) {
    player.teamId = team.id;
    player.acquiredVia = { type: "TRADE", date: context.currentDate || null, fromTeamId: player.formerTeamId || null };
    player.teamSinceYear = context.currentYear || 2025;
    player.status = team.roster1G.length < 29 ? "1GUN" : "2GUN";
    if (player.status === "1GUN") team.roster1G.push(player);
    else team.roster2G.push(player);
    if (typeof player.updateScoutingReport === "function") {
      player.updateScoutingReport(context.scoutLevel || 1, team.id === context.userTeamId);
    }
  }

  /**
   * seller → buyer 방향 1:1(+현금) 트레이드. buyerPlayer가 null이면 현금 단독 영입.
   * 기록은 뉴스(sentPlayer/receivedPlayer)와 협상실 로그(myTeamName/myPlayers) 양쪽 형태를 모두 담는다.
   */
  function executeTeamTrade(context, seller, buyer, sellerPlayer, buyerPlayer, cashManwon) {
    const Setup = KBO_GM.Setup;
    const phase = Setup && typeof Setup.getSeasonPhaseByDate === "function" ? Setup.getSeasonPhaseByDate(context.currentDate) : null;
    if (!phase || !phase.canTrade) {
      return { ok: false, reason: "트레이드 마감 기한(7월 31일) 이후입니다." };
    }
    if (tradesThisYearByTeam(context, seller.id) >= AI_TRADE_CAP || tradesThisYearByTeam(context, buyer.id) >= AI_TRADE_CAP) {
      return { ok: false, reason: "연간 트레이드 상한(12건) 도달." };
    }
    if (isForeign(sellerPlayer) !== (buyerPlayer ? isForeign(buyerPlayer) : false)) {
      return { ok: false, reason: "[KBO 규정] 외국인 트레이드는 외국인끼리만 가능합니다." };
    }
    const cash = Math.max(0, Number(cashManwon) || 0);
    if (cash > 0) {
      const avail = buyer.getAvailableBudget ? buyer.getAvailableBudget() : (buyer.budget || 0);
      if (avail - cash < 20000) return { ok: false, reason: "매수 구단 여유 예산 부족." };
    }
    if (!sellerPlayer || (sellerPlayer.teamId || (context.getTeam(seller.id) || {}).id) !== seller.id) {
      const found = (context.getTeam(seller.id) || { getAllPlayers: () => [] }).getAllPlayers().find((p) => p.id === (sellerPlayer && sellerPlayer.id));
      if (!found) return { ok: false, reason: "매도 선수를 로스터에서 찾을 수 없습니다." };
      sellerPlayer = found;
    }

    movePlayerOut(seller, sellerPlayer);
    if (buyerPlayer) {
      movePlayerOut(buyer, buyerPlayer);
      movePlayerIn(context, seller, buyerPlayer);
    }
    movePlayerIn(context, buyer, sellerPlayer);
    if (cash > 0) {
      buyer.budget = clamp((buyer.budget || 3000000) - cash, -7500000, 10000000);
      seller.budget = clamp((seller.budget || 3000000) + cash, -7500000, 10000000);
    }

    const rec = {
      date: context.currentDate,
      fromTeamId: seller.id,
      fromTeamName: seller.name,
      toTeamId: buyer.id,
      toTeamName: buyer.name,
      // 리그 뉴스(트레이드) 형태 — collectLeagueNews가 읽는 필드
      sentPlayer: { id: sellerPlayer.id, name: sellerPlayer.name, pos: sellerPlayer.pos },
      receivedPlayer: buyerPlayer ? { id: buyerPlayer.id, name: buyerPlayer.name, pos: buyerPlayer.pos } : null,
      cashOfferManwon: cash,
      // 트레이드 협상실 로그 형태 — tradeHistoryLogBox가 읽는 필드
      myTeamName: seller.name,
      partnerTeamName: buyer.name,
      myPlayers: [`${sellerPlayer.name}(${sellerPlayer.pos})`],
      targetPlayers: buyerPlayer ? [`${buyerPlayer.name}(${buyerPlayer.pos})`] : [],
      cashToPartner: cash,
      cashFromPartner: 0,
      byAiLeagueTrade: true
    };
    if (!Array.isArray(context.tradeHistory)) context.tradeHistory = [];
    context.tradeHistory.unshift(rec);
    const detail = `${sellerPlayer.name}(${sellerPlayer.pos})${cash > 0 ? ` + 현금 ${(cash / 10000).toFixed(1)}억` : ""} → ${buyer.name}${buyerPlayer ? ` (↔ ${buyerPlayer.name})` : ""}`;
    return { ok: true, summary: `[리그 트레이드] ${seller.name} ↔ ${buyer.name}: ${detail}`, record: rec };
  }

  /* ═══════════ 4. AI↔AI 트레이드 시도 ═══════════ */
  function monthlyTradeTarget(context) {
    const preset = KBO_GM.Economy && typeof KBO_GM.Economy.getDifficulty === "function" ? KBO_GM.Economy.getDifficulty(context) : null;
    const key = (preset && preset.key) || "NORMAL";
    return key === "HARD" ? 4 : key === "EASY" ? 0.5 : 1.5; // 목표 건수/월 (보통=KBO 현실 수준)
  }

  function attemptLeagueTrade(context, rng) {
    const aiTeams = context.kboTeams.filter((t) => t.id !== context.userTeamId);
    const buyers = aiTeams.filter((t) => t.aiGmObjective === "WIN_NOW");
    const sellers = aiTeams.filter((t) => t.aiGmObjective === "REBUILD");
    if (!buyers.length || !sellers.length) return null;

    for (let tries = 0; tries < 6; tries++) {
      const buyer = buyers[Math.floor(rng() * buyers.length)];
      const seller = sellers[Math.floor(rng() * sellers.length)];
      if (!buyer || !seller || buyer.id === seller.id) continue;
      const needs = teamNeeds(buyer);
      if (!needs.length) continue;
      const gb = groupBestOvr(buyer);
      const veteranPool = sellList(seller).filter((p) => {
        const k = groupOfPos(p.pos, p.type);
        // 매수 구단의 약점 그룹이면서 실제 전력 상승이어야 한다
        return needs.includes(k) && p.getTrueOvr() > (gb[k] || 0);
      });
      if (!veteranPool.length) continue;
      const veteran = veteranPool[Math.floor(rng() * veteranPool.length)];

      const mHeat = marketHeat(context); // §구 트랙 A: 7월 데드라인 열기 — 매수 구단(윈나우) 오버페이 쪽에만

      let payPlayer = null;
      let cash = 0;
      if (isForeign(veteran)) {
        // 외인 에이스: 매수 구단의 밸류가 낮은 외인 카드 + 현금으로 교환 (외인↔외인 원칙)
        const foreignCards = (buyer.roster1G || []).filter((p) => isForeign(p) && healthy(p) && playerVal(context, p) < playerVal(context, veteran) * 1.1 && p.id !== veteran.id);
        if (!foreignCards.length) continue;
        payPlayer = foreignCards.sort((a, b) => playerVal(context, b) - playerVal(context, a))[0];
        cash = Math.round(clamp((playerVal(context, veteran) * 1.12 * mHeat - playerVal(context, payPlayer)) * 8000, 0, 40000));
      } else {
        // 국내 베테랑: 매수 구단의 유망주로 지불 (없으면 현금 단독)
        const prospects = sellList(buyer);
        if (prospects.length) {
          payPlayer = prospects.sort((a, b) => playerVal(context, b) - playerVal(context, a)).slice(0, 2)[Math.floor(rng() * Math.min(2, prospects.length))];
        } else {
          const avail = buyer.getAvailableBudget ? buyer.getAvailableBudget() : 0;
          if (avail < 80000) continue; // 유망주도 없고 현금 여력도 없으면 패스
          cash = Math.round(clamp(playerVal(context, veteran) * 8000 * (0.9 + rng() * 0.2), 0, avail - 50000));
        }
      }

      // 양측 비대칭 밸류 판정 — 매수 니즈 보너스 ×1.12×데드라인 열기, 매도 리빌딩 유망주 프리미엄(1.15~1.25·군 보너스)
      const buyerGain = playerVal(context, veteran) * 1.12 * mHeat - (payPlayer ? playerVal(context, payPlayer) : 0) - cash / 8000;
      const sellerGain = (payPlayer ? playerVal(context, payPlayer) * prospectPremium(context, payPlayer) : 0) + cash / 8000 - playerVal(context, veteran);
      if (buyerGain < 2 || sellerGain < 0) continue;

      const res = executeTeamTrade(context, seller, buyer, veteran, payPlayer, cash);
      if (res.ok) return res;
    }
    return null;
  }

  /* ═══════════ 5. AI→유저 트레이드 오퍼 ═══════════ */
  function activeUserOffer(context) {
    return (context.pendingEvents || []).find((e) => e && e.type === "AI_TRADE_OFFER" && !e.resolved);
  }

  function maybeGenerateUserOffer(context, rng) {
    if (activeUserOffer(context)) return null;
    const preset = KBO_GM.Economy && typeof KBO_GM.Economy.getDifficulty === "function" ? KBO_GM.Economy.getDifficulty(context) : null;
    const key = (preset && preset.key) || "NORMAL";
    const monthlyP = key === "HARD" ? 0.5 : key === "EASY" ? 0.15 : 0.3;
    if (rng() >= monthlyP / 4.3) return null;

    const userTeam = context.getUserTeam();
    const suitors = context.kboTeams.filter((t) => t.id !== userTeam.id && t.aiGmObjective === "WIN_NOW");
    if (!suitors.length) return null;
    const buyer = suitors[Math.floor(rng() * suitors.length)];
    const needs = teamNeeds(buyer);
    if (!needs.length) return null;

    const mHeat = marketHeat(context); // §구 트랙 A: 7월 데드라인 열기 — AI(매수)의 오버페이 쪽

    // 유저 로스터에서 니즈 그룹의 국내 건강 선수 중 밸류 상위 3명 무작위
    const targets = (userTeam.roster1G || []).filter(
      (p) => !isForeign(p) && healthy(p) && needs.includes(groupOfPos(p.pos, p.type))
    );
    if (!targets.length) return null;
    const want = targets.sort((a, b) => playerVal(context, b) - playerVal(context, a)).slice(0, 3)[Math.floor(rng() * Math.min(3, targets.length))];

    // AI 제시 카드: 같은 그룹의 국내 선수(밸류 근접, 자기 스타보다 낮은) + 현금 가산
    const givePool = [...(buyer.roster1G || []), ...(buyer.roster2G || [])].filter(
      (p) => !isForeign(p) && healthy(p) && p.id !== want.id && groupOfPos(p.pos, p.type) === groupOfPos(want.pos, want.type) && playerVal(context, p) <= playerVal(context, want) * 1.05
    );
    let give = null;
    let cash = 0;
    if (givePool.length) {
      give = givePool.sort((a, b) => Math.abs(playerVal(context, b) - playerVal(context, want)) - Math.abs(playerVal(context, a) - playerVal(context, want)))[0];
      const avail = buyer.getAvailableBudget ? buyer.getAvailableBudget() : 0;
      const wantCash = Math.round(clamp((playerVal(context, want) * 1.12 * mHeat - playerVal(context, give)) * 8000 * (0.6 + rng() * 0.4), 0, 25000));
      cash = Math.min(wantCash, Math.max(0, avail - 60000));
    } else {
      const avail = buyer.getAvailableBudget ? buyer.getAvailableBudget() : 0;
      cash = Math.round(clamp(playerVal(context, want) * 8000 * (0.85 + rng() * 0.25), 0, Math.max(0, avail - 60000)));
      if (cash < playerVal(context, want) * 8000 * 0.6) return null; // 너무 저ball 오퍼는 보내지 않는다
    }

    const offer = {
      id: `AI_OFFER_${context.currentYear || 2025}_W${context.currentWeek || 1}_${buyer.id}_${want.id}`,
      type: "AI_TRADE_OFFER",
      teamId: userTeam.id, // 수신자(유저 구단)
      fromTeamId: buyer.id,
      fromTeamName: buyer.name,
      fromObjectiveLabel: buyer.aiGmObjective === "WIN_NOW" ? "가을야구 직행" : "전력 보강",
      givePlayerId: give ? give.id : null,
      givePlayerName: give ? give.name : null,
      givePlayerPos: give ? give.pos : null,
      givePlayerOvr: give ? give.getTrueOvr() : null,
      wantPlayerId: want.id,
      wantPlayerName: want.name,
      wantPlayerPos: want.pos,
      wantPlayerOvr: want.getTrueOvr(),
      cashGiveManwon: cash,
      createdWeek: context.currentWeek || 1,
      expiresWeek: (context.currentWeek || 1) + 3,
      resolved: false,
      title: `[트레이드 오퍼] ${buyer.name} 단장이 ${want.name}(${want.pos}) 영입을 제안`,
      description: `${buyer.name}이(가) ${want.name}을(를) 원합니다. 제시 카드: ${give ? `${give.name}(${give.pos}, OVR ${give.getTrueOvr()})` : "현금"}${cash > 0 ? ` + 현금 ${(cash / 10000).toFixed(1)}억` : ""}. 트레이드 협상실에서 수락/거절할 수 있습니다.`
    };
    if (!Array.isArray(context.pendingEvents)) context.pendingEvents = [];
    context.pendingEvents.push(offer);
    return offer;
  }

  /** 유저의 수락/거절 — 협상실 UI가 호출한다 */
  function resolveUserOffer(context, offerId, accept) {
    const offer = (context.pendingEvents || []).find((e) => e && e.id === offerId && e.type === "AI_TRADE_OFFER" && !e.resolved);
    if (!offer) return { ok: false, reason: "이미 처리된 오퍼입니다." };
    if ((context.currentWeek || 1) > offer.expiresWeek) {
      offer.resolved = true;
      return { ok: false, reason: "제안 유효 기간이 지났습니다." };
    }
    const userTeam = context.getUserTeam();
    const buyer = context.getTeam(offer.fromTeamId);
    if (!userTeam || !buyer) return { ok: false, reason: "구단 정보를 찾을 수 없습니다." };

    if (!accept) {
      offer.resolved = true;
      return { ok: true, summary: `${buyer.name}의 트레이드 제안을 거절했습니다.` };
    }

    const want = userTeam.getAllPlayers().find((p) => p.id === offer.wantPlayerId);
    const give = offer.givePlayerId ? buyer.getAllPlayers().find((p) => p.id === offer.givePlayerId) : null;
    if (!want) {
      offer.resolved = true;
      return { ok: false, reason: "제안 대상 선수가 이미 우리 구단에 없습니다." };
    }
    // 유저 구단 연간 상한(gm-retro) 준수
    const retro = KBO_GM.Retro;
    const capInfo = retro && typeof retro.canTradeThisSeason === "function" ? retro.canTradeThisSeason(context) : null;
    if (capInfo && !capInfo.ok) {
      return { ok: false, reason: `연간 트레이드 상한(${capInfo.cap}건)에 도달했습니다. (현재 ${capInfo.used}건)` };
    }
    const res = executeTeamTrade(context, userTeam, buyer, want, give, offer.cashGiveManwon);
    if (!res.ok) return res;
    offer.resolved = true;
    return {
      ok: true,
      summary: `${buyer.name}과(와) 트레이드 성사! ${want.name} ↔ ${give ? give.name : "현금"}${offer.cashGiveManwon > 0 ? ` + 현금 ${(offer.cashGiveManwon / 10000).toFixed(1)}억` : ""}`
    };
  }

  /* ═══════════ 6. 주간 진입점 (gm-weekly-sim이 호출) ═══════════ */
  function runWeeklyLeagueActivity(context, options = {}) {
    if (!context || !Array.isArray(context.kboTeams)) return null;
    const rng = options.rng || Math.random;
    ensureSeasonObjectives(context);

    // 만료 오퍼 정리
    (context.pendingEvents || []).forEach((e) => {
      if (e && e.type === "AI_TRADE_OFFER" && !e.resolved && (context.currentWeek || 1) > e.expiresWeek) {
        e.resolved = true;
        e.expired = true;
      }
    });

    // 7/31 마감 이후엔 트레이드 자체가 불가 — 실행기가 걸러내지만 시도 낭비 방지
    const Setup = KBO_GM.Setup;
    const phase = Setup && typeof Setup.getSeasonPhaseByDate === "function" ? Setup.getSeasonPhaseByDate(context.currentDate) : null;
    if (phase && phase.canTrade) {
      const month = Number(String(context.currentDate || "").slice(5, 7)) || 1;
      const deadlineBoost = month === 7 ? 2.0 : 1.0; // 데드라인 직전 집중
      const pWeekly = clamp((monthlyTradeTarget(context) / 4.3) * deadlineBoost, 0, 0.9);
      if (rng() < pWeekly) {
        attemptLeagueTrade(context, rng);
      }
    }

    // AI→유저 오퍼는 유저가 직접 플레이하는 세션에서만 (밸런스 스위트·자동 시뮬 제외)
    if (!options.fastSimMode) {
      maybeGenerateUserOffer(context, rng);
    }
    return true;
  }

  return {
    AI_TRADE_CAP,
    ensureSeasonObjectives,
    groupOfPos, // §3-16 스토브 루머 생성(gm-frontoffice)이 포지션→그룹 매칭에 재사용 (2026-10-27, 불활성 export)
    teamNeeds,
    sellList,
    playerVal,
    executeTeamTrade,
    attemptLeagueTrade,
    maybeGenerateUserOffer,
    resolveUserOffer,
    runWeeklyLeagueActivity
  };
});
