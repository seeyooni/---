/**
 * KBO 단장 모드 (v1.0) — 활동적 AI 단장 계층 (KBO_GM.AIGM)
 *
 * 리그의 AI 구단들에게 시즌 목표(윈나우/리빌딩/준수)와 포지션 니즈를 부여하고,
 * AI↔AI 트레이드와 AI→유저 트레이드 오퍼를 능동적으로 생성한다.
 * 리그가 유저 없이도 움직이는 "생태계" 체감이 목적(사용자 방향 결정, 2026-10-22).
 *
 *   - 빈도는 난이도에 연동: 쉬움 월 0~1건 / 보통 월 2~3건(KBO 현실 수준) / 어려움 월 3~5건.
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
  const isAsianQuota = (p) => Boolean(p && p.isAsianQuarter);
  const isStdForeign = (p) => isForeign(p) && !isAsianQuota(p);
  const healthy = (p) => !p.injury || !p.injury.active;

  /* ── 밸류: [보강 1안] 트레이드·FA와 같은 순잉여가치 단일 통화(만원) ──
     gm-schema › playerSurplusManwon 정본식 = 기대WAR × (1WAR 가치) × 시장승수 − 지급 연봉.
     시장승수(PSI·슈퍼스타·언터처블·덤핑)는 gm-economy 단일 출처 — 식 안에서 호출 시점에 곱해진다. */
  const playerVal = (context, p) => {
    return KBO_GM && typeof KBO_GM.playerSurplusManwon === "function" ? KBO_GM.playerSurplusManwon(context, p) : 0;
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
    // [수정] 절대 OVR 컷(74.5/72.5)은 리그 인재 수준이 변하면 매수자·매도자가 동시에 0이 된다
    //  (2035년 이후 WIN_NOW 0팀 → 트레이드 10년 정지 실측). 리그 분포의 상·하위 40%를 쓴다.
    const avgById = {};
    context.kboTeams.forEach((team) => {
      const oneG = team.roster1G || [];
      avgById[team.id] = oneG.length ? oneG.reduce((s, p) => s + p.getTrueOvr(), 0) / oneG.length : 0;
    });
    const ovrSorted = context.kboTeams.map((t) => avgById[t.id]).filter((v) => v > 0).sort((a, b) => a - b);
    const quantile = (q) => (ovrSorted.length ? ovrSorted[Math.min(ovrSorted.length - 1, Math.floor(ovrSorted.length * q))] : 0);
    const strongCut = quantile(0.6);
    const weakCut = quantile(0.4);
    context.kboTeams.forEach((team) => {
      const oneG = team.roster1G || [];
      if (!oneG.length) {
        team.aiGmObjective = "STEADY";
        return;
      }
      const avgOvr = avgById[team.id];
      const avgAge = oneG.reduce((s, p) => s + (p.age || 25), 0) / oneG.length;
      const rank = rankOf[team.id];
      const strong = avgOvr >= strongCut;
      const old = avgAge >= 29.3;
      const weak = avgOvr <= weakCut;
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
    // [감사5 튜닝] 상위 3그룹 — 2그룹 교집합은 매도 풀과 겹치는 조합이 사실상 없어 AI↔AI가 정지했다(실측).
    //  '상대적 약점 3곳'까지 매수 니즈로 확장(유저 오퍼 대상 선정도 함께 완화).
    return ALL_GROUPS.filter((k) => g[k] != null).sort((a, b) => g[a] - g[b]).slice(0, 3);
  }

  /* 매도 목록: 리빌딩 → 1군 국내 베테랑·외인 에이스급 / 윈나우 → 2군·육성 유망주 */
  function sellList(team) {
    const obj = team.aiGmObjective || "STEADY";
    if (obj === "REBUILD") {
      // [수정·감사] 매도 풀 완화 — 기존(30세+·74 / 외인 28·75)은 리그 전체 매수-매도 교집합이 1~2조합뿐이라
      //  AI↔AI 트레이드가 시즌 0~1건(기획 월 1~2건)으로 정지해 있었다(3시드×300회 실측). 연령·가치 컷을 1~2 낮춘다.
      return (team.roster1G || []).filter(
        (p) => healthy(p) && (isForeign(p) ? p.age >= 27 && p.getTrueOvr() >= 73 : p.age >= 29 && p.getTrueOvr() >= 72)
      );
    }
    if (obj === "WIN_NOW") {
      return [...(team.roster2G || []), ...(team.rosterDev || [])].filter(
        (p) => !isForeign(p) && p.age <= 23 && (p.potential || 70) >= 76
      );
    }
    if (obj === "STEADY") {
      // [감사5 튜닝] 준수 구단도 '잉여 베테랑'은 매도 가능 — 매도 참여 구단 확대(리빌딩보다 보수적: 국내 30세+·OVR 70 / 외인 28세+·OVR 74).
      //  기존엔 REBUILD만 매도해 매수(WIN_NOW)-매도(REBUILD) 교집합이 시즌 0~1건으로 정지했다.
      return (team.roster1G || []).filter(
        (p) => healthy(p) && (isForeign(p) ? p.age >= 28 && p.getTrueOvr() >= 74 : p.age >= 30 && p.getTrueOvr() >= 70)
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
    team.enlistPlayer(player); // 2026-10-28: 정원 준수 배치(2군 만원 시 국내 최저→육성군 캐스케이드)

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
    if (isAsianQuota(sellerPlayer) !== (buyerPlayer ? isAsianQuota(buyerPlayer) : false)) {
      return { ok: false, reason: "[KBO 규정] 아시아쿼터 선수는 아시아쿼터끼리만 트레이드할 수 있습니다." };
    }
    if (isStdForeign(sellerPlayer) !== (buyerPlayer ? isStdForeign(buyerPlayer) : false)) {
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
    if (Setup && typeof Setup.hasNoTradeClause === "function" && (Setup.hasNoTradeClause(sellerPlayer) || Setup.hasNoTradeClause(buyerPlayer))) {
      return { ok: false, reason: "노트레이드 조항이 있는 선수는 트레이드할 수 없습니다." };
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
    // [규약] 트레이드 이사비 — 양도·양수 구단 각 100만원 부담
    buyer.budget = clamp((buyer.budget || 3000000) - 100, -7500000, 10000000);
    seller.budget = clamp((seller.budget || 3000000) - 100, -7500000, 10000000);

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
    // [후속 조정 2026-11-16·사용자] 보통 1.5→2.5건/월 — 사용자 체감("AI끼리 트레이드가 좀 있었으면") 반영, KBO 현실에 더 근접
    return key === "HARD" ? 4 : key === "EASY" ? 0.5 : 2.5; // 목표 건수/월
  }

  function attemptLeagueTrade(context, rng) {
    const aiTeams = context.kboTeams.filter((t) => t.id !== context.userTeamId);
    const buyers = aiTeams.filter((t) => t.aiGmObjective === "WIN_NOW");
    // [감사5 튜닝] 매도 = 리빌딩 + 준수(STEADY) — 매수-매도 교집합 확대(기존 REBUILD 단독은 시즌 0~1건 정지)
    const sellers = aiTeams.filter((t) => t.aiGmObjective === "REBUILD" || t.aiGmObjective === "STEADY");
    if (!buyers.length || !sellers.length) return null;
    // R2-C(2026-10-29): 활성 PRESS 팀은 매수 룰렛 2표(시도 확률 ×2) — 실현(체결) 시 반응 1회 소비(공유 consumeReaction)
    const pressIds = new Set(activeReactions(context).filter((r) => r.kind === "PRESS").map((r) => r.teamId));
    const buyPool = pressIds.size ? buyers.concat(buyers.filter((t) => pressIds.has(t.id))) : buyers;

    // [후속 조정 2026-11-16·사용자] 매칭 기회 6→12회 — 실측 체결률(~50%)로 목표 빈도(월 2~3건)에 못 미치던 것 보정
    for (let tries = 0; tries < 12; tries++) {
      const buyer = buyPool[Math.floor(rng() * buyPool.length)];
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
      // [감사5 튜닝] 니즈-일치 후보가 없으면 '니즈 무관 최고가치' 폴백 — 실제 리그의 베스트 카드 영입 경로.
      //  양측 이득 컷(buyerGain≥0.4억·sellerGain≥0)은 그대로 통과해야 체결되므로 남용 방지.
      const candPool = veteranPool.length
        ? veteranPool
        : sellList(seller)
            .slice()
            .sort((a, b) => playerVal(context, b) - playerVal(context, a))
            .slice(0, 3);
      if (!candPool.length) continue;
      const veteran = candPool[Math.floor(rng() * candPool.length)];

      const mHeat = marketHeat(context); // §구 트랙 A: 7월 데드라인 열기 — 매수 구단(윈나우) 오버페이 쪽에만

      let payPlayer = null;
      let cash = 0;
      if (isForeign(veteran)) {
        // 외인 에이스: 매수 구단의 밸류가 낮은 외인 카드 + 현금으로 교환 (외인↔외인 원칙)
        const foreignCards = (buyer.roster1G || []).filter((p) => isForeign(p) && healthy(p) && playerVal(context, p) < playerVal(context, veteran) * 1.1 && p.id !== veteran.id);
        if (!foreignCards.length) continue;
        payPlayer = foreignCards.sort((a, b) => playerVal(context, b) - playerVal(context, a))[0];
        // [감사5 튜닝] 현금 상한 0.4억→0.6억 — 7월 데드라인 열기(최대 ×1.15)에서 상한이 값을 눌러 교집합을 좁히던 것 완화
        cash = Math.round(clamp(playerVal(context, veteran) * 1.12 * mHeat - playerVal(context, payPlayer), 0, 60000));
      } else {
        // 국내 베테랑: 매수 구단의 유망주로 지불 (없으면 현금 단독)
        const prospects = sellList(buyer);
        if (prospects.length) {
          payPlayer = prospects.sort((a, b) => playerVal(context, b) - playerVal(context, a)).slice(0, 2)[Math.floor(rng() * Math.min(2, prospects.length))];
        } else {
          const avail = buyer.getAvailableBudget ? buyer.getAvailableBudget() : 0;
          if (avail < 50000) continue; // [수정·감사] 현금 딜 문턱 완화(0.8억→0.5억) — 유망주 칩 부족 구단의 참여 확대
          cash = Math.round(clamp(playerVal(context, veteran) * (0.9 + rng() * 0.2), 0, avail - 50000));
        }
      }

      // 양측 비대칭 밸류 판정 — 매수 니즈 보너스 ×1.12×데드라인 열기, 매도 리빌딩 유망주 프리미엄(1.15~1.25·군 보너스)
      //   (현금은 만원 그대로 가치 1:1 — 예전 *8000 '점수→만원' 환산은 단일 통화 통일로 제거)
      const buyerGain = playerVal(context, veteran) * 1.12 * mHeat - (payPlayer ? playerVal(context, payPlayer) : 0) - cash;
      const sellerGain = (payPlayer ? playerVal(context, payPlayer) * prospectPremium(context, payPlayer) : 0) + cash - playerVal(context, veteran);
      if (buyerGain < 4000 || sellerGain < 0) continue; // [수정·감사] 매수 이득 최소 0.4억 — 0.8억 컷이 체결 교집합을 과도하게 좁혔다

      const res = executeTeamTrade(context, seller, buyer, veteran, payPlayer, cash);
      if (res.ok) {
        if (pressIds.has(buyer.id)) consumeReaction(buyer); // R2-C: 반응이 리그 트레이드로 실현 — 1회 소비
        return res;
      }
    }
    return null;
  }

  /* ═══════════ 5. AI→유저 트레이드 오퍼 ═══════════ */
  function activeUserOffer(context) {
    return (context.pendingEvents || []).find((e) => e && e.type === "AI_TRADE_OFFER" && !e.resolved);
  }

  function maybeGenerateUserOffer(context, rng, options) {
    if (activeUserOffer(context)) return null;
    const force = Boolean(options && options.force);
    const preset = KBO_GM.Economy && typeof KBO_GM.Economy.getDifficulty === "function" ? KBO_GM.Economy.getDifficulty(context) : null;
    const key = (preset && preset.key) || "NORMAL";
    const monthlyP = key === "HARD" ? 0.5 : key === "EASY" ? 0.15 : 0.3;
    const userTeam = context.getUserTeam();
    // R2-B(2026-10-29): 약탈 대기 — WATCH 활성 팀이 매수자로 나서고 주간 확률 ×2(오퍼 생성 성공 시 슬롯 소비 = WATCH당 1건).
    // WATCH 없으면 rng 추가 소비 0 — 기존 난수 스트림 불변.
    const watchers = activeReactions(context).filter((r) => r.kind === "WATCH" && r.teamId !== userTeam.id);
    const raid = watchers.length ? context.getTeam(watchers[Math.floor(rng() * watchers.length)].teamId) : null;
    if (!force && rng() >= (monthlyP / 4.3) * (raid ? 2 : 1)) return null;

    const suitors = context.kboTeams.filter((t) => t.id !== userTeam.id && t.aiGmObjective === "WIN_NOW");
    const fallbackSuitors = suitors.length ? suitors : force ? context.kboTeams.filter((t) => t.id !== userTeam.id) : [];
    const buyer = raid || (fallbackSuitors.length ? fallbackSuitors[Math.floor(rng() * fallbackSuitors.length)] : null);
    if (!buyer) return null;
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
      const wantCash = Math.round(clamp((playerVal(context, want) * 1.12 * mHeat - playerVal(context, give)) * (0.6 + rng() * 0.4), 0, 25000));
      cash = Math.min(wantCash, Math.max(0, avail - 60000));
    } else {
      const avail = buyer.getAvailableBudget ? buyer.getAvailableBudget() : 0;
      cash = Math.round(clamp(playerVal(context, want) * (0.85 + rng() * 0.25), 0, Math.max(0, avail - 60000)));
      if (cash < playerVal(context, want) * 0.6) return null; // 너무 저ball 오퍼는 보내지 않는다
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
      createdYear: context.currentYear || 2025, // [수정] 시즌 롤오버 만료 판정용 — 주차만 비교하면 연말 오퍼가 영구 미만료였다
      expiresWeek: (context.currentWeek || 1) + 3,
      resolved: false,
      title: `[트레이드 오퍼] ${buyer.name} 단장이 ${want.name}(${want.pos}) 영입을 제안`,
      description: `${buyer.name}이(가) ${want.name}을(를) 원합니다. 제시 카드: ${give ? `${give.name}(${give.pos}, OVR ${give.getTrueOvr()})` : "현금"}${cash > 0 ? ` + 현금 ${(cash / 10000).toFixed(1)}억` : ""}. 트레이드 협상실에서 수락/거절할 수 있습니다.`
    };
    if (!Array.isArray(context.pendingEvents)) context.pendingEvents = [];
    context.pendingEvents.push(offer);
    if (raid) consumeReaction(raid); // R2-B: 약탈 시도 소비(1회성) — 기존 슬롯 재사용(신규 필드 0)
    return offer;
  }

  /** 유저의 수락/거절 — 협상실 UI가 호출한다 */
  function resolveUserOffer(context, offerId, accept) {
    const offer = (context.pendingEvents || []).find((e) => e && e.id === offerId && e.type === "AI_TRADE_OFFER" && !e.resolved);
    if (!offer) return { ok: false, reason: "이미 처리된 오퍼입니다." };
    // [수정] 시즌 롤오버(주차 1 리셋)로 주차 비교가 성립하지 않던 오퍼를 만료 처리 — 지난 시즌 오퍼 수락 방지
    if (offer.createdYear != null && Number(offer.createdYear) !== Number(context.currentYear || 0)) {
      offer.resolved = true;
      return { ok: false, reason: "시즌이 바뀌어 제안 유효 기간이 지났습니다." };
    }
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
    // [수정·감사] 제시 선수가 이미 이적해 사라졌다면 조용한 '현금 단독' 수락 대신 오퍼 무효 처리(재확인 안내)
    if (offer.givePlayerId && !give) {
      offer.resolved = true;
      return { ok: false, reason: `${buyer.name}이(가) 제시한 선수가 이미 다른 구단으로 이동해 오퍼가 무효화되었습니다 (카드 조건 변경).` };
    }
    // 유저 구단 연간 상한(gm-retro) 준수
    const retro = KBO_GM.Retro;
    const capInfo = retro && typeof retro.canTradeThisSeason === "function" ? retro.canTradeThisSeason(context) : null;
    if (capInfo && !capInfo.ok) {
      return { ok: false, reason: `연간 트레이드 상한(${capInfo.cap}건)에 도달했습니다. (현재 ${capInfo.used}건)` };
    }
    const res = executeTeamTrade(context, userTeam, buyer, want, give, offer.cashGiveManwon);
    if (!res.ok) return res;
    // [수정] AI 오퍼 수락 트레이드도 장부(tradeLedger)에 기록 — 기존엔 유저 직접 제안 경로만 기록되어
    //  장부 WAR 집계·연간 트레이드 상한(12건) 카운트에서 누락됐다(수락으로 상한 우회 가능).
    //  부호 규약: cashManwon 양수 = 유저 지불 → AI가 지급한 오퍼 현금은 음수로 기록.
    {
      const retroMod = KBO_GM.Retro;
      if (retroMod && typeof retroMod.recordTrade === "function") {
        retroMod.recordTrade(context, {
          partnerTeamId: buyer.id,
          sentIds: [want.id],
          receivedIds: give ? [give.id] : [],
          cashManwon: -(Number(offer.cashGiveManwon) || 0)
        });
      }
    }
    // §구 트랙 B R1(2026-10-28): 유저가 AI 오퍼를 수락한 트레이드도 반응 트리거(수락 = 유저 행동)
    registerUserActionReaction(context, reactionEventFromPlayers([want], give ? [give] : []));
    if (KBO_GM && KBO_GM.Press && typeof KBO_GM.Press.notifyBigSigning === "function") {
      [give, want].filter(Boolean).some((p) => KBO_GM.Press.notifyBigSigning(context, userTeam, p, "TRADE").ok);
    }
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

    // 만료 오퍼 정리 — [수정] 시즌이 바뀐 오퍼도 만료(주차 롤오버로 주차 비교가 영영 성립하지 않던 문제)
    (context.pendingEvents || []).forEach((e) => {
      if (e && e.type === "AI_TRADE_OFFER" && !e.resolved) {
        const rolledOver = e.createdYear != null && Number(e.createdYear) !== Number(context.currentYear || 0);
        if (rolledOver || (context.currentWeek || 1) > e.expiresWeek) {
          e.resolved = true;
          e.expired = true;
        }
      }
    });

    // 7/31 마감 이후엔 트레이드 자체가 불가 — 실행기가 걸러내지만 시도 낭비 방지
    const Setup = KBO_GM.Setup;
    const phase = Setup && typeof Setup.getSeasonPhaseByDate === "function" ? Setup.getSeasonPhaseByDate(context.currentDate) : null;
    if (phase && phase.canTrade) {
      const month = Number(String(context.currentDate || "").slice(5, 7)) || 1;
      const deadlineBoost = month === 7 ? 2.0 : 1.0; // 데드라인 직전 집중
      // [후속 조정 2026-11-16·사용자] 주당 시도 = 목표의 주당 환산 ×1.5(실측 체결률·시도 분포 보정) — 1.0 초과분은 다중 시도.
      //  기존 단일 `rng()<p` 게이트는 상한 0.9라 목표 대비 절반(시즌 5~6건)만 체결되던 것 — 이제 목표(보통 월 2~3건)에 근접.
      const pWeekly = clamp((monthlyTradeTarget(context) / 4.3) * 1.5 * deadlineBoost, 0, 3);
      const attempts = Math.floor(pWeekly) + (rng() < pWeekly % 1 ? 1 : 0);
      for (let a = 0; a < attempts; a++) attemptLeagueTrade(context, rng);
    }

    // AI→유저 오퍼는 유저가 직접 플레이하는 세션에서만 (밸런스 스위트·자동 시뮬 제외)
    //  [수정] 트레이드 금지 기간(마감 후)에는 생성하지 않는다 — 기존엔 게이트 밖에서 매주 생성되어
    //  수락하면 "마감 이후"로 거절되는 클릭 유도(피드백 루프)가 있었다
    if (!options.fastSimMode && phase && phase.canTrade) {
      maybeGenerateUserOffer(context, rng);
    }

    // [수정] 해소된 이벤트 무한 누적 방지 — 같은 정리가 감사 경로(gm-extensions)에만 있어
    //  20시즌 뒤 pendingEvents 517건(해소 454건 포함)까지 증가했다. 미해소는 전부 보존한다.
    if (Array.isArray(context.pendingEvents) && context.pendingEvents.length > 80) {
      const keepResolved = new Set(context.pendingEvents.filter((e) => e.resolved).slice(-20));
      context.pendingEvents = context.pendingEvents.filter((e) => !e.resolved || keepResolved.has(e));
    }
    return true;
  }

  /* ═══════════ 7. 반응형 AI 카운터 R1 (2026-10-28 사용자 승인 — 리서치 B절 경량판) ═══════════
     유저의 대형 영입/방출에 AI 구단이 반응한다 — 다음 FA 세션에서 동일 그룹 플랜B에 자기 돈으로 +15~20% 오버페이.
     가드레일: ①쿨다운(until=FA 창 종료 1/15)+예산 관문 ②오버페이 ≤20%(AI 자체 평가 우위) ③텔레그래핑=§3-16 루머
     ④성향 변수=기존 aiGmObjective(WIN_NOW 즉시/STEADY 감쇠/REBUILD 무반응) · 숨은 돈 0(제로섬).
     상태는 팀별 슬롯 1개(team.aiReaction) — 구세이브는 필드 없음 = 무반응.
     R2-A(2026-10-29): 니즈 불일치 팀은 자기 needs[0]에 비대칭 보강(강도 ×0.8, 슬롯 origin=유저 강화 그룹 — 루머 분기용).
     R2-B(2026-10-29): WATCH 활성 팀이 maybeGenerateUserOffer 주간 확률 ×2 약탈 시도 — 기존 AI_TRADE_OFFER 재사용·신규 UI 0·
     오퍼 생성 시 1회 소비(공유 consumeReaction)·fastSimMode 격리 유지.
     R2-C(2026-10-29): attemptLeagueTrade 매수 룰렛에 활성 PRESS 팀 1표 추가(시도 ×2) — 체결 시 1회 소비(7월 채널). */
  const REACT_MIN_STRENGTH = 0.25; // 등록 하한 — 이하면 반응 자체가 없다
  const REACT_MAX_TEAMS = 3; // 스펙: 유저와 순위 근접 1~3팀만 강반응
  const REACT_BUDGET_FULL = 200000; // 자금 여력 만점 기준(만원) = 200억
  const REACT_ASYM_DAMP = 0.8; // R2-A: 비대칭 보강 — 니즈 불일치 팀이 자기 needs[0]로 반응할 때 강도 감쇠

  /** FA 창(1/15) 종료일 = 쿨다운 만료. 1/15 이전이면 당해, 이후면 다음 해. */
  function nextFAWindowEnd(context) {
    const d = String((context && context.currentDate) || "");
    const y = Number(d.slice(0, 4)) || 2025;
    return d < `${y}-01-15` ? `${y}-01-15` : `${y + 1}-01-15`;
  }

  /** 반응 강도(0~1) — 4축 곱: 0축이면 무효(자금 여력 0 = 제로 룰). */
  function reactionStrength(context, team, group) {
    const rankOf = {};
    (context.standings || []).forEach((s) => {
      if (s && s.teamId) rankOf[s.teamId] = s.rank;
    });
    const ru = rankOf[context.userTeamId];
    const rt = rankOf[team.id];
    let comp;
    if (ru != null && rt != null) {
      const d = Math.abs(ru - rt);
      comp = 1 / (1 + Math.pow(Math.max(d - 1, 0) / 1.3, 2)); // 경쟁 강도 — 유저와 순위 근접할수록 강반응
    } else {
      const obj = team.aiGmObjective; // 순위 미정 폴백 — 성향 프록시
      comp = obj === "WIN_NOW" ? 0.8 : obj === "REBUILD" ? 0 : 0.45;
    }
    const needs = teamNeeds(team) || [];
    const need = needs[0] === group ? 1 : needs.indexOf(group) >= 0 ? 0.6 : 0; // 니즈 공백 — 동일 그룹 결손
    const room = typeof team.getAvailableBudget === "function" ? team.getAvailableBudget() : 0;
    const budget = clamp(room / REACT_BUDGET_FULL, 0, 1); // 자금 여력 — 0이면 반응 전체 무효
    const m = Number(String(context.currentDate || "").slice(5, 7));
    const tp = m === 7 || m === 1 ? 1.0 : m === 11 || m === 12 ? 0.7 : 0.4; // 시간 압박 — 마감(7월)·FA 창 종료(1월) 임박
    const obj = team.aiGmObjective; // ④성향 — 리빌딩(데이터형)은 무반응
    const persona = obj === "REBUILD" ? 0 : obj === "WIN_NOW" ? 1.0 : 0.6;
    return comp * need * budget * tp * persona;
  }

  /** 선수 배열 → 반응 이벤트 payload (트레이드 훅 3곳 공용) */
  function reactionEventFromPlayers(sentPlayers, receivedPlayers) {
    const pack = (arr) =>
      (arr || []).filter(Boolean).map((p) => ({ ovr: p.getTrueOvr(), group: groupOfPos(p.pos, p.type) }));
    return { sent: pack(sentPlayers), received: pack(receivedPlayers) };
  }

  /** 유저 행동 → 트리거 판정 → 반응 등록. 등록분 요약 반환(검증용).
      event: { sent, received }(트레이드) 또는 { kind, pos, received? }(FA 대어급 — gm-offseason이 직접 판정). */
  function registerUserActionReaction(context, event) {
    if (!context || !Array.isArray(context.kboTeams)) return [];
    let kind = event && event.kind;
    let pos = event && event.pos;
    if (!kind || !pos) {
      const top = (arr) => (arr || []).reduce((m, x) => (x && x.ovr > m.ovr ? x : m), { ovr: 0, group: null });
      const sentTop = top(event && event.sent);
      const recvTop = top(event && event.received);
      if (recvTop.ovr >= 80) {
        kind = "PRESS"; // 즉시 전력 영입 → 직접 맞불
        pos = recvTop.group;
      } else if (sentTop.ovr >= 82 && recvTop.ovr <= sentTop.ovr - 3) {
        kind = "WATCH"; // 핵심 자원 순방출 → 관망(루머만)
        pos = sentTop.group;
      } else {
        return [];
      }
    }
    if (ALL_GROUPS.indexOf(pos) < 0) return [];
    const until = nextFAWindowEnd(context);
    const registered = [];
    context.kboTeams
      .filter((t) => t && t.id !== context.userTeamId)
      .map((t) => {
        let target = pos;
        let s = reactionStrength(context, t, pos);
        // R2-A(2026-10-29): 비대칭 보강 — 유저가 강화한 그룹(X)이 이 팀 니즈에 없으면 자기 needs[0]에 반응(강도 ×0.8 감쇠)
        if (kind === "PRESS") {
          const needs = teamNeeds(t) || [];
          if (needs.indexOf(pos) < 0 && needs[0]) {
            target = needs[0];
            s = reactionStrength(context, t, target) * REACT_ASYM_DAMP;
          }
        }
        return { t, s, target };
      })
      .filter((x) => x.s >= REACT_MIN_STRENGTH)
      .sort((a, b) => b.s - a.s)
      .slice(0, REACT_MAX_TEAMS)
      .forEach(({ t, s, target }) => {
        const cur = t.aiReaction;
        if (cur && cur.until && String(context.currentDate || "") < cur.until) return; // ①쿨다운 — 활성 반응 중 재등록 금지
        t.aiReaction = { kind, pos: target, until, overpay: kind === "PRESS" ? +(0.15 + 0.05 * s).toFixed(3) : 0, origin: target !== pos ? pos : null };
        registered.push({ teamId: t.id, teamName: t.name, kind, pos: target, origin: target !== pos ? pos : null, until, overpay: t.aiReaction.overpay });
      });
    return registered;
  }

  /** FA 입찰용 — 해당 팀이 pos 그룹 플랜B에 얹을 오버페이(없거나 만료면 0). */
  function reactionOverpayFor(context, team, group) {
    const r = team && team.aiReaction;
    if (!r || r.kind !== "PRESS" || r.pos !== group || !r.until) return 0;
    if (String((context && context.currentDate) || "") >= r.until) return 0;
    return Number(r.overpay) || 0;
  }

  /** 실행(오버페이 입찰) 후 1회 소멸. */
  function consumeReaction(team) {
    if (team) team.aiReaction = null;
  }

  /** 텔레그래핑(§3-16 루머)용 — 살아있는 반응 목록. */
  function activeReactions(context) {
    const out = [];
    ((context && context.kboTeams) || []).forEach((t) => {
      const r = t && t.aiReaction;
      if (!r || !r.pos || !r.until) return;
      if (String((context && context.currentDate) || "") >= r.until) return;
      out.push({ teamId: t.id, teamName: t.name, kind: r.kind, pos: r.pos, until: r.until, overpay: r.overpay || 0, origin: r.origin || null });
    });
    return out;
  }

  /* ═══════════ 8. 트레이드 마감일(TDL) 카운트다운 & AI 빅딜 엔진 ═══════════ */
  function seededRollTDL(seedStr) {
    if (KBO_GM && KBO_GM.Events && typeof KBO_GM.Events.seededRoll === "function") {
      return KBO_GM.Events.seededRoll(seedStr);
    }
    let h = 2166136261 >>> 0;
    const s = String(seedStr || "");
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return (h >>> 0) / 4294967296;
  }

  function makeSeededRng(prefix) {
    let idx = 0;
    return () => seededRollTDL(`${prefix}|${idx++}`);
  }

  function ensureTDLState(context) {
    if (!context) return null;
    const year = Number(context.currentYear || String(context.currentDate || "2025").slice(0, 4)) || 2025;
    if (!context.tdlState || Number(context.tdlState.year) !== year) {
      context.tdlState = {
        year,
        bigDeals: [],
        urgentOfferSent: false,
        summaryReport: null,
        _lastProcessedDate: null
      };
    } else if (!Array.isArray(context.tdlState.bigDeals)) {
      context.tdlState.bigDeals = [];
    }
    return context.tdlState;
  }

  function getTDLStatus(context) {
    const dateStr = String((context && context.currentDate) || "");
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr);
    const year = m ? Number(m[1]) : Number((context && context.currentYear) || 2025);
    const month = m ? Number(m[2]) : 0;
    const day = m ? Number(m[3]) : 0;
    const deadlineDate = `${year}-07-31`;
    const bigDealCount =
      context && context.tdlState && Number(context.tdlState.year) === year && Array.isArray(context.tdlState.bigDeals)
        ? context.tdlState.bigDeals.length
        : 0;
    if (month !== 7 || day < 17 || day > 31) {
      return { active: false, year, date: dateStr, deadlineDate, daysLeft: null, phase: "INACTIVE", bigDealCount, label: "비활성" };
    }
    const daysLeft = 31 - day;
    const phase = daysLeft >= 8 ? "WARM" : daysLeft >= 2 ? "HOT" : "FINAL";
    const label =
      daysLeft === 0 ? "D-DAY 마감 당일" : daysLeft === 1 ? "D-1 마감 임박" : phase === "HOT" ? `D-${daysLeft} 마감 러시` : `D-${daysLeft} 마감 준비`;
    return { active: true, year, date: dateStr, deadlineDate, daysLeft, phase, bigDealCount, label };
  }

  function attemptTDLBigDeal(context) {
    if (!context || !Array.isArray(context.kboTeams)) return { ok: false, reason: "컨텍스트 없음" };
    const st = ensureTDLState(context);
    if (st.bigDeals.length >= 2) return { ok: false, reason: "시즌 AI 빅딜 상한(2건) 도달." };
    ensureSeasonObjectives(context);

    const Setup = KBO_GM && KBO_GM.Setup;
    const hasNtc = (p) => Boolean(p && (p.noTradeClause || (Setup && typeof Setup.hasNoTradeClause === "function" && Setup.hasNoTradeClause(p))));
    const aiTeams = context.kboTeams.filter((t) => t && t.id !== context.userTeamId && tradesThisYearByTeam(context, t.id) < AI_TRADE_CAP);
    const buyers = aiTeams.filter((t) => t.aiGmObjective === "WIN_NOW");
    const buyerPool = buyers.length ? buyers : aiTeams;
    const sellers = aiTeams.filter((t) => t.aiGmObjective === "REBUILD" || t.aiGmObjective === "STEADY");
    const sellerPool = sellers.length ? sellers : aiTeams;
    if (!buyerPool.length || !sellerPool.length) return { ok: false, reason: "참여 가능한 AI 구단이 없습니다." };

    const candidates = [];
    sellerPool.forEach((seller) => {
      (seller.roster1G || []).forEach((p) => {
        if (!p || !healthy(p) || hasNtc(p)) return;
        const ovr = typeof p.getTrueOvr === "function" ? p.getTrueOvr() : 0;
        if (ovr >= 82) candidates.push({ seller, star: p, ovr });
      });
    });
    if (!candidates.length) return { ok: false, reason: "OVR 82+ 트레이드 가능 매물이 없습니다." };
    candidates.sort((a, b) => b.ovr - a.ovr || String(a.seller.id).localeCompare(String(b.seller.id)) || String(a.star.id).localeCompare(String(b.star.id)));

    const rng = makeSeededRng(`TDL_BIG|${context.seed || 1}|${context.currentDate || ""}|${st.bigDeals.length}`);
    const maxTries = Math.min(12, candidates.length * buyerPool.length);
    for (let t = 0; t < maxTries; t++) {
      const pick = candidates[Math.floor(rng() * Math.min(candidates.length, 6))];
      const validBuyers = buyerPool.filter((b) => b.id !== pick.seller.id);
      if (!validBuyers.length) continue;
      const buyer = validBuyers[Math.floor(rng() * validBuyers.length)];
      const { seller, star, ovr } = pick;

      let returnPlayer = null;
      let cash = 0;
      const avail = typeof buyer.getAvailableBudget === "function" ? buyer.getAvailableBudget() : (buyer.budget || 0);
      if (isForeign(star)) {
        const starIsAQ = isAsianQuota(star);
        const fPool = (buyer.roster1G || []).filter((p) => isForeign(p) && isAsianQuota(p) === starIsAQ && healthy(p) && !hasNtc(p) && p.id !== star.id);
        if (!fPool.length) continue;
        returnPlayer = fPool.sort((a, b) => a.getTrueOvr() - b.getTrueOvr())[0];
        cash = Math.round(clamp(Math.max(0, avail - 25000), 0, 30000));
      } else {
        const prospects = [...(buyer.roster2G || []), ...(buyer.rosterDev || [])].filter(
          (p) => !isForeign(p) && healthy(p) && !hasNtc(p) && (p.age || 25) <= 24 && p.getTrueOvr() >= 68 && p.getTrueOvr() <= 79
        );
        if (prospects.length) {
          prospects.sort((a, b) => b.getTrueOvr() - a.getTrueOvr() || String(a.id).localeCompare(String(b.id)));
          returnPlayer = prospects[0];
          cash = Math.round(clamp(Math.min(15000, Math.max(0, avail - 25000)), 0, 30000));
        } else {
          const fallback = [...(buyer.roster2G || []), ...(buyer.roster1G || [])].filter(
            (p) => !isForeign(p) && healthy(p) && !hasNtc(p) && p.id !== star.id && p.getTrueOvr() < ovr
          );
          if (fallback.length) {
            fallback.sort((a, b) => b.getTrueOvr() - a.getTrueOvr() || String(a.id).localeCompare(String(b.id)));
            returnPlayer = fallback[0];
          }
          cash = Math.round(clamp(Math.min(25000, Math.max(0, avail - 25000)), 0, 30000));
          if (!returnPlayer && cash < 10000) continue;
        }
      }

      // 최소 교환가치 하한선: OVR 82+ 스타가 무가치 패키지에 덤핑되지 않도록 검증
      const starSurplus = Math.max(0, playerVal(context, star));
      const retSurplus = (returnPlayer ? Math.max(0, playerVal(context, returnPlayer)) * prospectPremium(context, returnPlayer) : 0) + cash;
      if (starSurplus > 0 && retSurplus < starSurplus * 0.45) continue;

      const res = executeTeamTrade(context, seller, buyer, star, returnPlayer, cash);
      if (res && res.ok) {
        res.record.isBigDeal = true;
        const returnSummary = returnPlayer
          ? `${returnPlayer.name}(${returnPlayer.pos})${cash > 0 ? ` + 현금 ${(cash / 10000).toFixed(1)}억` : ""}`
          : `현금 ${(cash / 10000).toFixed(1)}억`;
        const deal = {
          date: context.currentDate,
          fromTeamId: seller.id,
          fromTeamName: seller.name,
          toTeamId: buyer.id,
          toTeamName: buyer.name,
          headline: `${buyer.name}, ${seller.name} 핵심 ${star.name}(${star.pos}·OVR ${ovr}) 전격 영입!`,
          starName: star.name,
          starPos: star.pos,
          starOvr: ovr,
          returnSummary,
          cashManwon: cash
        };
        st.bigDeals.push(deal);
        return { ok: true, deal, summary: res.summary, record: res.record };
      }
    }
    return { ok: false, reason: "조건에 맞는 AI 빅딜 체결 실패." };
  }

  function buildTDLSummary(context) {
    const st = ensureTDLState(context);
    const year = st.year;
    const start = `${year}-07-01`;
    const end = `${year}-07-31`;
    const julyTrades = (context.tradeHistory || []).filter((r) => r && typeof r.date === "string" && r.date >= start && r.date <= end);
    const userMoves = julyTrades.filter((r) => r.fromTeamId === context.userTeamId || r.toTeamId === context.userTeamId);
    const buyMap = {};
    const sellMap = {};
    julyTrades.forEach((r) => {
      const userBuying = !r.byAiLeagueTrade && (Number(r.cashToPartner) || 0) > (Number(r.cashFromPartner) || 0);
      const buyerId = userBuying ? r.fromTeamId : r.toTeamId;
      const buyerName = userBuying ? r.fromTeamName : r.toTeamName;
      const sellerId = userBuying ? r.toTeamId : r.fromTeamId;
      const sellerName = userBuying ? r.toTeamName : r.fromTeamName;
      if (buyerId) {
        buyMap[buyerId] = buyMap[buyerId] || { teamId: buyerId, teamName: buyerName || buyerId, count: 0 };
        buyMap[buyerId].count++;
      }
      if (sellerId) {
        sellMap[sellerId] = sellMap[sellerId] || { teamId: sellerId, teamName: sellerName || sellerId, count: 0 };
        sellMap[sellerId].count++;
      }
    });
    const pickTop = (map) => {
      const list = Object.values(map).sort((a, b) => b.count - a.count || String(a.teamId).localeCompare(String(b.teamId)));
      return list.length ? list[0] : null;
    };
    const topBuyer = pickTop(buyMap);
    const topSeller = pickTop(sellMap);
    const totalJulyTrades = julyTrades.length;
    const headline =
      totalJulyTrades === 0
        ? `${year} 트레이드 마감 — 조용한 7월, 대형 이동 없이 마감`
        : `${year} 트레이드 마감 — 7월 총 ${totalJulyTrades}건 체결 (빅딜 ${st.bigDeals.length}건)`;
    return {
      year,
      date: context.currentDate || `${year}-07-31`,
      totalJulyTrades,
      bigDeals: st.bigDeals.slice(),
      userMoves,
      topBuyer,
      topSeller,
      headline
    };
  }

  function processDailyTDLRush(context, options) {
    const status = getTDLStatus(context);
    if (!status.active) return [];
    const st = ensureTDLState(context);
    if (st._lastProcessedDate === status.date) return [];
    st._lastProcessedDate = status.date;

    const events = [];
    const seedBase = `TDL_RUSH|${context.seed || 1}|${status.date}`;
    const fastSim = Boolean(options && options.fastSimMode);

    if (status.daysLeft <= 7) {
      if (st.bigDeals.length < 2) {
        const threshold = status.daysLeft <= 2 ? 0.34 : 0.22;
        if (seededRollTDL(`${seedBase}|BIG`) < threshold) {
          const res = attemptTDLBigDeal(context);
          if (res && res.ok) {
            events.push({
              type: "TDL_BIG_DEAL",
              date: status.date,
              deal: res.deal,
              record: res.record,
              message: `[마감 빅딜 속보] ${res.deal.headline}`
            });
          }
        }
      }
      if (!fastSim && status.daysLeft >= 1 && status.daysLeft <= 5 && !st.urgentOfferSent && !activeUserOffer(context)) {
        const urgRoll = seededRollTDL(`${seedBase}|URGENT`);
        if (status.daysLeft === 2 || urgRoll < 0.35) {
          ensureSeasonObjectives(context);
          const offer = maybeGenerateUserOffer(context, makeSeededRng(`${seedBase}|OFFER`), { force: true });
          if (offer) {
            offer.isUrgentTDL = true;
            offer.title = `[마감 긴급 오퍼] ${offer.fromTeamName} 단장이 ${offer.wantPlayerName}(${offer.wantPlayerPos}) 영입을 긴급 제안`;
            st.urgentOfferSent = true;
            events.push({
              type: "TDL_URGENT_OFFER",
              date: status.date,
              offerId: offer.id,
              message: offer.title
            });
          }
        }
      }
    }

    if (status.daysLeft === 0 && !st.summaryReport) {
      const report = buildTDLSummary(context);
      st.summaryReport = report;
      if (!Array.isArray(context.tdlHistory)) context.tdlHistory = [];
      if (!context.tdlHistory.some((h) => h && Number(h.year) === Number(report.year))) {
        context.tdlHistory.push(report);
      }
      events.push({
        type: "TDL_SUMMARY",
        date: status.date,
        report,
        message: `[트레이드 마감 결산] ${report.headline}`
      });
    }

    return events;
  }

  function generateDeadlineOfferForStance(context, stance, rng) {
    if (!context || !Array.isArray(context.kboTeams)) return null;
    const existing = activeUserOffer(context);
    if (existing && existing.isUrgentTDL) return existing;
    const r = typeof rng === "function" ? rng : makeSeededRng(`TDL_STANCE|${context.currentDate || ""}|${stance || "HYBRID"}`);
    const userTeam = context.getUserTeam && context.getUserTeam();
    if (!userTeam) return null;
    ensureSeasonObjectives(context);

    const others = context.kboTeams.filter((t) => t && t.id !== userTeam.id);
    if (!others.length) return null;
    let partner = null;
    let give = null;
    let want = null;
    let cash = 0;

    if (stance === "BUYER") {
      // 리빌딩/중하위 구단이 즉전력 베테랑을 내놓고 유저 유망주를 요구
      const sellers = others.filter((t) => t.aiGmObjective === "REBUILD" || t.aiGmObjective === "STEADY");
      const pool = sellers.length ? sellers : others;
      partner = pool[Math.floor(r() * pool.length)];
      const vetPool = (partner.roster1G || [])
        .filter((p) => p && !isForeign(p) && healthy(p) && (p.age || 25) >= 26 && p.getTrueOvr() >= 73)
        .sort((a, b) => b.getTrueOvr() - a.getTrueOvr());
      const prosPool = [...(userTeam.roster2G || []), ...(userTeam.roster1G || [])]
        .filter((p) => p && !isForeign(p) && healthy(p) && (p.age || 30) <= 24)
        .sort((a, b) => b.getTrueOvr() - a.getTrueOvr());
      give = vetPool[0] || null;
      want = prosPool[Math.min(1, prosPool.length - 1)] || prosPool[0] || null;
      cash = 0;
    } else if (stance === "SELLER") {
      // 윈나우 구단이 유저 FA 임박 주전을 노리고 유망주 + 현금 오버페이 제시
      const buyers = others.filter((t) => t.aiGmObjective === "WIN_NOW");
      const pool = buyers.length ? buyers : others;
      partner = pool[Math.floor(r() * pool.length)];
      const userVets = (userTeam.roster1G || [])
        .filter((p) => p && !isForeign(p) && healthy(p) && p.getTrueOvr() >= 74)
        .sort((a, b) => (b.faYears || 0) - (a.faYears || 0) || b.getTrueOvr() - a.getTrueOvr());
      const rivalPros = [...(partner.roster2G || []), ...(partner.roster1G || [])]
        .filter((p) => p && !isForeign(p) && healthy(p) && (p.age || 30) <= 24)
        .sort((a, b) => b.getTrueOvr() - a.getTrueOvr());
      want = userVets[0] || null;
      give = rivalPros[0] || null;
      const avail = partner.getAvailableBudget ? partner.getAvailableBudget() : 0;
      cash = Math.min(20000, Math.max(0, Math.round((avail - 60000) * 0.25)));
    } else {
      // 하이브리드: 중위권 라이벌이 1:1 전력 보강 스왑 제안
      partner = others[Math.floor(r() * others.length)];
      const rivalPool = (partner.roster1G || [])
        .filter((p) => p && !isForeign(p) && healthy(p) && p.getTrueOvr() >= 71)
        .sort((a, b) => b.getTrueOvr() - a.getTrueOvr());
      const userPool = (userTeam.roster1G || [])
        .filter((p) => p && !isForeign(p) && healthy(p) && p.getTrueOvr() >= 71)
        .sort((a, b) => b.getTrueOvr() - a.getTrueOvr());
      give = rivalPool[Math.min(2, rivalPool.length - 1)] || rivalPool[0] || null;
      want = userPool[Math.min(2, userPool.length - 1)] || userPool[0] || null;
      cash = 0;
    }

    if (partner && give && want) {
      const offer = {
        id: `TDL_STANCE_${context.currentYear || 2027}_W${context.currentWeek || 1}_${partner.id}_${want.id}`,
        type: "AI_TRADE_OFFER",
        isUrgentTDL: true,
        stanceOrigin: stance,
        teamId: userTeam.id,
        fromTeamId: partner.id,
        fromTeamName: partner.name,
        fromObjectiveLabel: stance === "BUYER" ? "즉전력 매도" : stance === "SELLER" ? "우승 승부수" : "전력 스왑",
        givePlayerId: give.id,
        givePlayerName: give.name,
        givePlayerPos: give.pos,
        givePlayerOvr: give.getTrueOvr(),
        wantPlayerId: want.id,
        wantPlayerName: want.name,
        wantPlayerPos: want.pos,
        wantPlayerOvr: want.getTrueOvr(),
        cashGiveManwon: cash,
        createdWeek: context.currentWeek || 1,
        createdYear: context.currentYear || 2027,
        expiresWeek: (context.currentWeek || 1) + 2,
        resolved: false,
        title:
          stance === "BUYER"
            ? `[데드라인 바이어 역제안] ${partner.name}, 즉전력 ${give.name}(${give.pos}·OVR ${give.getTrueOvr()}) ↔ 유망주 ${want.name} 제안`
            : stance === "SELLER"
              ? `[데드라인 셀러 영입전] ${partner.name}, 주전 ${want.name}(${want.pos}) 영입 오퍼 (${give.name}${cash > 0 ? ` + ${(cash / 10000).toFixed(1)}억` : ""})`
              : `[데드라인 1:1 스왑 제안] ${partner.name}, ${give.name}(${give.pos}·OVR ${give.getTrueOvr()}) ↔ ${want.name}(${want.pos}) 맞트레이드 제안`,
        description: `${partner.name} 단장이 귀 구단의 ${stance === "BUYER" ? "윈나우(바이어)" : stance === "SELLER" ? "리빌딩(셀러)" : "균형 유지(하이브리드)"} 노선 선언을 보고 긴급 트레이드를 제안했습니다. 협상실에서 수락/거절할 수 있습니다.`
      };
      if (!Array.isArray(context.pendingEvents)) context.pendingEvents = [];
      context.pendingEvents.push(offer);
      if (!Array.isArray(context.leagueNews)) context.leagueNews = [];
      context.leagueNews.unshift({
        date: context.currentDate || "",
        type: "TRADE",
        headline: offer.title,
        text: offer.description
      });
      if (context.leagueNews.length > 200) context.leagueNews.length = 200;
      return offer;
    }

    const fallback = maybeGenerateUserOffer(context, r, { force: true });
    if (fallback) {
      fallback.isUrgentTDL = true;
      fallback.title = `[데드라인 긴급 오퍼] ${fallback.fromTeamName} 단장이 ${fallback.wantPlayerName}(${fallback.wantPlayerPos}) 영입을 제안`;
    }
    return fallback;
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
    generateDeadlineOfferForStance,
    resolveUserOffer,
    runWeeklyLeagueActivity,
    tradesThisYearByTeam, // [수정·감사] 유저 개시 트레이드의 상대 구단 상한 검사 공용
    // §구 트랙 B R1(2026-10-28) — 반응형 AI 카운터
    registerUserActionReaction,
    reactionEventFromPlayers,
    reactionOverpayFor,
    consumeReaction,
    activeReactions,
    // 트레이드 마감일(TDL) 카운트다운 & AI 빅딜 엔진
    ensureTDLState,
    getTDLStatus,
    attemptTDLBigDeal,
    buildTDLSummary,
    processDailyTDLRush
  };
});
