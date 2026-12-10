/**
 * KBO 단장 모드 (v1.0) — PART 4: KBO 5대 신규 프런트 핵심 시스템 모듈 (KBO_GM.Extensions)
 * 구현 시스템:
 *   1. KBO 포스트시즌 계단식 토너먼트(와일드카드 → 준PO → PO → 한국시리즈) 및 배당금(+15억~50억)·신임도(+25) (POSTSEASON)
 *   2. KBO 2차 드래프트 (격년 11월 개최 · 35인 보호선수 명단 · 1~3R 양도금 4억/3억/2억 이적) (BIENNIAL_DRAFT)
 *   3. 상무 피닉스 야구단 병역 보류 시스템 (19~26세 12월 입대 · 18개월 복무 성장 · 정원/페이롤 제외 · 27세 미필 리스크) (MILITARY_SERVICE)
 *   4. 구단 인프라 & R&D 4대 시설 투자 (재활센터 · 2군 바이오메카닉스 랩 · 데이터/스카우트 본부 · 구장 증설 Lv.1~5) (FACILITY_INVEST)
 *   5. 샐러리캡(경쟁균형세: 실제 KBO 고정액(연 5% 상향) 상한 · 연속 초과 시 30/50/100% 제재금 & 3회 연속 시 1R 9단계 하락) 및 비FA 다년 연장 계약 (SALARY_CAP_EXT)
 */

(function (root, factory) {
  const extModule = factory(root.KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM));
  if (typeof globalThis !== "undefined") {
    globalThis.KBO_GM = Object.assign(globalThis.KBO_GM || {}, {
      Extensions: extModule,
      Advanced: extModule.Advanced,
      Assistant: extModule.Assistant,
      Auditor: extModule.Auditor,
      ManagerConflict: extModule.ManagerConflict,
      RealisticGM: extModule.RealisticGM
    });
  }
  if (typeof window !== "undefined") {
    window.KBO_GM = Object.assign(window.KBO_GM || {}, {
      Extensions: extModule,
      Advanced: extModule.Advanced,
      Assistant: extModule.Assistant,
      Auditor: extModule.Auditor,
      ManagerConflict: extModule.ManagerConflict,
      RealisticGM: extModule.RealisticGM
    });
  }
  if (typeof module === "object" && module.exports) {
    module.exports = extModule;
  }
})(typeof globalThis !== "undefined" ? globalThis : typeof self !== "undefined" ? self : this, function (KBO_GM) {
  "use strict";

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const round100 = (v) => Math.round(v / 100) * 100;
  const randInt = (lo, hi, rng = Math.random) => lo + Math.floor(rng() * (hi - lo + 1));
  const pick = (arr, rng = Math.random) => arr[Math.floor(rng() * arr.length)];

  function getGM() {
    return (
      KBO_GM ||
      (typeof globalThis !== "undefined" && globalThis.KBO_GM) ||
      (typeof window !== "undefined" && window.KBO_GM) ||
      null
    );
  }

  function ensureAuditMetrics(context) {
    if (!context) return null;
    if (!Array.isArray(context.pendingEvents)) {
      context.pendingEvents = [];
    }
    if (!context._auditMetrics) {
      context._auditMetrics = {
        draftFiredCount: 0,
        secondaryDraftFiredCount: 0,
        injury6WeekEventFired: 0,
        facilityEffectAppliedCount: 0,
        toDoListGeneratedCount: 0,
        mustDoBlockedCount: 0,
        militaryEnlistedCount: 0,
        militaryReturnsCount: 0,
        luxuryTaxEvaluatedCount: 0,
        luxuryTaxPenalizedCount: 0,
        nonFAMultiYearSignedCount: 0
      };
    }
    return context._auditMetrics;
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 1. [POSTSEASON] KBO 포스트시즌 계단식 토너먼트 (와일드카드 → 준PO → PO → 한국시리즈)
   *    - 정규시즌 1~5위 진출
   *    - 와일드카드(WC): 4위 vs 5위 (4위 1승 어드밴티지, 최대 2차전)
   *    - 준플레이오프(Semi-PO): 3위 vs WC 승리팀 (5전 3선승제)
   *    - 플레이오프(PO): 2위 vs 준PO 승리팀 (5전 3선승제)
   *    - 한국시리즈(KS): 1위 vs PO 승리팀 (7전 4선승제)
   *    - 단기전 전용 4인 선발 로테이션 압축 & 불펜 총력전 보정
   *    - 포스트시즌 배당금(+15억~50억 원) 및 구단주 신임도(+6~+25) 반영
   * ═══════════════════════════════════════════════════════════════════════ */
  /* [규약·계획서 P7 — PDF 2~5] PS 배당금 총액 80억을 5개 진출 구단에 50/24/14/9/3%로 분배.
   *  (규정 제47조의 "정규 1위 20% 우선 수령"은 배분금 별도 제도로, 본 배당금 표에는 산입하지 않는다) */
  const POSTSEASON_POOL_MANWON = 800000; // 80억 원 (만원 단위)
  const psShare = (ratio) => Math.round(POSTSEASON_POOL_MANWON * ratio);
  const POSTSEASON_REWARDS = {
    KS_CHAMPION:  { dividend: psShare(0.50), trustBonus: 25, fanBonus: 18, label: "한국시리즈 우승 (+40억 원 · 50%) · 신임도 +25" },
    KS_RUNNER_UP: { dividend: psShare(0.24), trustBonus: 15, fanBonus: 10, label: "한국시리즈 준우승 (+19.2억 원 · 24%) · 신임도 +15" },
    PO_LOSER:     { dividend: psShare(0.14), trustBonus: 10, fanBonus: 6,  label: "플레이오프 마감 (+11.2억 원 · 14%) · 신임도 +10" },
    SEMI_LOSER:   { dividend: psShare(0.09), trustBonus: 7,  fanBonus: 4,  label: "준플레이오프 마감 (+7.2억 원 · 9%) · 신임도 +7" },
    WC_LOSER:     { dividend: psShare(0.03), trustBonus: 5,  fanBonus: 2,  label: "와일드카드 마감 (+2.4억 원 · 3%) · 신임도 +5" }
  };

  /**
   * 단기전 전용 4인 선발 로테이션 압축 및 불펜 총력전 상태 준비
   */
  function preparePostseasonRotation(team, gameIndex = 0) {
    if (!team || !Array.isArray(team.roster1G)) return null;
    // 부상 없는 1군 투수 중 OVR 상위 4명을 단기전 1~4선발로 압축 배치 (품위손상 제재 중인 투수 제외)
    const healthyPitchers = team.roster1G
      .filter(
        (p) =>
          p.type === "pitcher" &&
          (!p.injury || !p.injury.active) &&
          !(p.discipline && p.discipline.active) &&
          !(p.nationalTeamDuty && p.nationalTeamDuty.active && p.nationalTeamDuty.inSeason !== false)
      )
      .sort((a, b) => b.getTrueOvr() - a.getTrueOvr());

    const top4Starters = healthyPitchers.slice(0, 4);
    const chosenStarter = top4Starters[gameIndex % Math.max(1, top4Starters.length)] || healthyPitchers[0];

    // 단기전 총력전: 전 선수 컨디션 소폭 상승 및 선발/핵심 불펜 피로도 리셋
    team.roster1G.forEach((p) => {
      p.fatigue = Math.max(0, (p.fatigue || 0) - 25);
      p.cond = clamp((p.cond || 1.0) + 0.03, 0.92, 1.15);
    });

    return chosenStarter;
  }

  /**
   * [규약] PS 출장 자격 — 7/31 등록 선수 스냅샷 + 군제대·8/15 외국인 예외.
   *  자격 명단이 없거나 비정상적으로 적으면 기존 동작(전원 출장)을 유지한다.
   */
  function applyPostseasonRoster(team) {
    const ids = team && Array.isArray(team.postseasonEligibleIds) ? team.postseasonEligibleIds : null;
    if (!team || !ids || !ids.length) return null;
    const original = team.roster1G;
    const eligible = (original || []).filter((p) => ids.includes(p.id));
    if (eligible.length < 10) return null; // 안전장치 — 시뮬 최소 인원 미달 시 정상 진행
    team.roster1G = eligible;
    return original;
  }

  /**
   * 포스트시즌 단일 시리즈 시뮬레이션
   */
  function simulatePostseasonSeries(higherTeam, lowerTeam, seriesConfig, rng = Math.random) {
    const gm = getGM();
    const simMatch = gm && gm.simulateMatch;
    const {
      stageCode,
      stageName,
      winsNeeded = 3,
      maxGames = 5,
      higherAdvantageWins = 0
    } = seriesConfig;

    let higherWins = higherAdvantageWins;
    let lowerWins = 0;
    const games = [];
    let gameNum = 0;

    // [규약] PS 출장 자격 명단으로 시뮬레이션 — 시리즈 종료 후 원래 1군 로스터로 복원
    const originalHigherRoster = applyPostseasonRoster(higherTeam);
    const originalLowerRoster = applyPostseasonRoster(lowerTeam);
    try {
      while (higherWins < winsNeeded && lowerWins < winsNeeded && gameNum < maxGames) {
        gameNum += 1;
        const isHigherHome =
          stageCode === "WC"
            ? true
            : [1, 2, 5, 6, 7].includes(gameNum);

        const homeTeam = isHigherHome ? higherTeam : lowerTeam;
        const awayTeam = isHigherHome ? lowerTeam : higherTeam;

        const homeStarter = preparePostseasonRotation(homeTeam, gameNum - 1);
        const awayStarter = preparePostseasonRotation(awayTeam, gameNum - 1);

        let homeScore = 4;
        let awayScore = 3;

        if (typeof simMatch === "function") {
          // 정규시즌 누적 성적(team.record)을 오염시키지 않도록 updateSeasonRecord: false로 단기전 실행
          const matchRes = simMatch(homeTeam, awayTeam, {
            rng,
            updateSeasonRecord: false,
            isPostseason: true
          });
          homeScore = matchRes.homeScore;
          awayScore = matchRes.awayScore;
        }

        // 포스트시즌은 무승부 시 승부치기/연장 끝내기로 승패 결정
        if (homeScore === awayScore) {
          const homePower = homeTeam.roster1G.reduce((s, p) => s + p.getTrueOvr(), 0);
          const awayPower = awayTeam.roster1G.reduce((s, p) => s + p.getTrueOvr(), 0);
          if (rng() < homePower / Math.max(1, homePower + awayPower)) {
            homeScore += 1;
          } else {
            awayScore += 1;
          }
        }

        const higherWonGame =
          (isHigherHome && homeScore > awayScore) || (!isHigherHome && awayScore > homeScore);
        if (higherWonGame) higherWins += 1;
        else lowerWins += 1;

        games.push({
          gameNumber: gameNum,
          homeTeamId: homeTeam.id,
          homeTeamName: homeTeam.name,
          awayTeamId: awayTeam.id,
          awayTeamName: awayTeam.name,
          homeScore,
          awayScore,
          homeStarter: homeStarter ? homeStarter.name : "선발투수",
          awayStarter: awayStarter ? awayStarter.name : "선발투수",
          winnerTeamId: higherWonGame ? higherTeam.id : lowerTeam.id,
          seriesScoreAfter: `${higherTeam.name} ${higherWins}승 - ${lowerWins}승 ${lowerTeam.name}`
        });
      }
    } finally {
      if (originalHigherRoster) higherTeam.roster1G = originalHigherRoster;
      if (originalLowerRoster) lowerTeam.roster1G = originalLowerRoster;
    }

    const winner = higherWins >= lowerWins ? higherTeam : lowerTeam;
    const loser = winner.id === higherTeam.id ? lowerTeam : higherTeam;

    return {
      stageCode,
      stageName,
      higherSeed: { id: higherTeam.id, name: higherTeam.name },
      lowerSeed: { id: lowerTeam.id, name: lowerTeam.name },
      higherWins,
      lowerWins,
      winnerId: winner.id,
      winnerName: winner.name,
      loserId: loser.id,
      loserName: loser.name,
      games,
      summaryText: `[${stageName}] ${winner.name} (${winner.id === higherTeam.id ? higherWins : lowerWins}승 ${winner.id === higherTeam.id ? lowerWins : higherWins}패) 승리 진출!`
    };
  }

  const POSTSEASON_STAGE_CONFIGS = [
    { key: "wildCard", stageCode: "WC", stageName: "와일드카드 결정전", winsNeeded: 2, maxGames: 2, higherAdvantageWins: 1 },
    { key: "semiPlayoff", stageCode: "SEMI_PO", stageName: "준플레이오프 (5전 3선승)", winsNeeded: 3, maxGames: 5, higherAdvantageWins: 0 },
    { key: "playoff", stageCode: "PO", stageName: "플레이오프 (5전 3선승)", winsNeeded: 3, maxGames: 5, higherAdvantageWins: 0 },
    { key: "koreanSeries", stageCode: "KS", stageName: "한국시리즈 (7전 4선승)", winsNeeded: 4, maxGames: 7, higherAdvantageWins: 0 }
  ];

  function finalizePostseasonReport(context, year, seedTeams, seriesBundle) {
    const [seed1, seed2, seed3, seed4, seed5] = seedTeams;
    const { wildCard: wcSeries, semiPlayoff: semiSeries, playoff: poSeries, koreanSeries: ksSeries } = seriesBundle;
    const wcLoser = context.getTeam(wcSeries.loserId);
    const semiLoser = context.getTeam(semiSeries.loserId);
    const poLoser = context.getTeam(poSeries.loserId);
    const ksChampion = context.getTeam(ksSeries.winnerId);
    const ksRunnerUp = context.getTeam(ksSeries.loserId);

    const rewardAssignments = [
      { team: ksChampion, reward: POSTSEASON_REWARDS.KS_CHAMPION, finalStage: "한국시리즈 우승" },
      { team: ksRunnerUp, reward: POSTSEASON_REWARDS.KS_RUNNER_UP, finalStage: "한국시리즈 준우승" },
      { team: poLoser,    reward: POSTSEASON_REWARDS.PO_LOSER,     finalStage: "플레이오프 마감" },
      { team: semiLoser,  reward: POSTSEASON_REWARDS.SEMI_LOSER,   finalStage: "준플레이오프 마감" },
      { team: wcLoser,    reward: POSTSEASON_REWARDS.WC_LOSER,     finalStage: "와일드카드 마감" }
    ];

    const payouts = [];
    rewardAssignments.forEach(({ team, reward, finalStage }) => {
      if (!team) return;
      team.budget = clamp((team.budget || 3000000) + reward.dividend, -7500000, 10000000);
      team.ownerTrust = clamp((team.ownerTrust || 60) + reward.trustBonus, 0, 100);
      team.fanRatio = clamp((team.fanRatio || 55) + reward.fanBonus, 0, 100);
      payouts.push({
        teamId: team.id,
        teamName: team.name,
        finalStage,
        dividendManwon: reward.dividend,
        dividendEok: +(reward.dividend / 10000).toFixed(1),
        trustBonus: reward.trustBonus,
        fanBonus: reward.fanBonus,
        newBudget: team.budget,
        newOwnerTrust: team.ownerTrust
      });
    });

    const economyMod = getGM() && getGM().Economy;
    if (economyMod && typeof economyMod.closeSeasonBooks === "function") {
      economyMod.closeSeasonBooks(context, {
        postseasonIds: [seed1.id, seed2.id, seed3.id, seed4.id, seed5.id],
        championTeamId: ksChampion.id
      });
    }

    const ksMvpPlayer = ksChampion.roster1G
      .slice()
      .sort((a, b) => (b.getWar() * 4 + b.getTrueOvr() * 0.5) - (a.getWar() * 4 + a.getTrueOvr() * 0.5))[0];

    const report = {
      year,
      seeds: [
        { seed: 1, teamId: seed1.id, teamName: seed1.name },
        { seed: 2, teamId: seed2.id, teamName: seed2.name },
        { seed: 3, teamId: seed3.id, teamName: seed3.name },
        { seed: 4, teamId: seed4.id, teamName: seed4.name },
        { seed: 5, teamId: seed5.id, teamName: seed5.name }
      ],
      series: {
        wildCard: wcSeries,
        semiPlayoff: semiSeries,
        playoff: poSeries,
        koreanSeries: ksSeries
      },
      championTeamId: ksChampion.id,
      championTeamName: ksChampion.name,
      runnerUpTeamId: ksRunnerUp.id,
      runnerUpTeamName: ksRunnerUp.name,
      ksMvp: ksMvpPlayer
        ? {
            playerId: ksMvpPlayer.id,
            name: ksMvpPlayer.name,
            pos: ksMvpPlayer.pos,
            trueOvr: ksMvpPlayer.getTrueOvr(),
            war: ksMvpPlayer.getWar()
          }
        : null,
      payouts,
      userTeamPayout: payouts.find((p) => p.teamId === context.userTeamId) || null,
      headline: `[${year} KBO 한국시리즈 통합 우승: ${ksChampion.name}] (준우승: ${ksRunnerUp.name})`
    };

    if (!Array.isArray(context.postseasonHistory)) {
      context.postseasonHistory = [];
    }
    context.postseasonHistory = context.postseasonHistory.filter((h) => h.year !== year);
    context.postseasonHistory.push(report);
    context.postseasonLive = null;
    if (!Array.isArray(context.leagueNews)) context.leagueNews = [];
    context.leagueNews.unshift({
      date: context.currentDate || `${year}-10-28`,
      type: "POSTSEASON",
      headline: report.headline,
      text: `${ksChampion.name}이(가) ${ksRunnerUp.name}을(를) 꺾고 ${year} KBO 한국시리즈 정상에 올랐습니다.${ksMvpPlayer ? ` (시리즈 MVP: ${ksMvpPlayer.name})` : ""}`
    });
    if (context.leagueNews.length > 200) context.leagueNews.length = 200;
    if (KBO_GM.Events && typeof KBO_GM.Events.recordKoreanSeriesMatchup === "function") {
      KBO_GM.Events.recordKoreanSeriesMatchup(context, report.championTeamId, report.runnerUpTeamId);
    }
    return report;
  }

  function createLivePostseasonSeriesState(higherTeam, lowerTeam, cfg) {
    return {
      key: cfg.key,
      stageCode: cfg.stageCode,
      stageName: cfg.stageName,
      winsNeeded: cfg.winsNeeded,
      maxGames: cfg.maxGames,
      higherSeed: { id: higherTeam.id, name: higherTeam.name },
      lowerSeed: { id: lowerTeam.id, name: lowerTeam.name },
      higherWins: cfg.higherAdvantageWins || 0,
      lowerWins: 0,
      games: []
    };
  }

  /**
   * [가을야구 라이브] 포스트시즌 1경기씩 진행 세션 개시 (WC 1차전 대기 상태로 초기화)
   */
  function startPostseasonLive(context, options = {}) {
    if (!context || !Array.isArray(context.kboTeams)) {
      return { ok: false, reason: "유효한 GMGameContext가 없습니다." };
    }
    const gm = getGM();
    const year = context.currentYear || 2025;
    if (Array.isArray(context.postseasonHistory) && context.postseasonHistory.some((h) => h.year === year) && !options.forceReRun) {
      return { ok: true, alreadyRun: true, report: context.postseasonHistory.find((h) => h.year === year) };
    }
    if (context.postseasonLive && Number(context.postseasonLive.year) === Number(year) && !options.forceReRun) {
      return { ok: true, alreadyStarted: true, state: context.postseasonLive };
    }
    if (gm && typeof gm.calculateKBOStandings === "function") {
      gm.calculateKBOStandings(context);
    }
    const standings = Array.isArray(context.standings) && context.standings.length >= 5
      ? context.standings
      : context.kboTeams.map((t, i) => ({ rank: i + 1, teamId: t.id, teamName: t.name }));
    const seeds = standings.slice(0, 5).map((s, idx) => {
      const t = context.getTeam(s.teamId);
      return t ? { seed: idx + 1, teamId: t.id, teamName: t.name } : null;
    });
    if (seeds.some((x) => !x)) {
      return { ok: false, reason: "포스트시즌 상위 5개 시드 구단을 확인할 수 없습니다." };
    }
    const seed4 = context.getTeam(seeds[3].teamId);
    const seed5 = context.getTeam(seeds[4].teamId);
    context.postseasonLive = {
      year,
      seeds,
      stageIndex: 0,
      completedSeries: {},
      currentSeries: createLivePostseasonSeriesState(seed4, seed5, POSTSEASON_STAGE_CONFIGS[0])
    };
    return { ok: true, state: context.postseasonLive };
  }

  /**
   * [가을야구 라이브] 현재 시리즈의 다음 1경기를 시뮬레이션하고, 시리즈/토너먼트 종료 시 자동 승격·결산한다.
   */
  function playPostseasonNextGame(context, options = {}) {
    if (!context || !context.postseasonLive) {
      return { ok: false, reason: "진행 중인 라이브 포스트시즌이 없습니다." };
    }
    const gm = getGM();
    const simMatch = gm && gm.simulateMatch;
    const rng = options.rng || Math.random;
    const live = context.postseasonLive;
    const cur = live.currentSeries;
    if (!cur) return { ok: false, reason: "현재 시리즈 상태를 찾을 수 없습니다." };

    const higherTeam = context.getTeam(cur.higherSeed.id);
    const lowerTeam = context.getTeam(cur.lowerSeed.id);
    if (!higherTeam || !lowerTeam) return { ok: false, reason: "시리즈 출전 구단을 찾을 수 없습니다." };

    const gameNum = cur.games.length + 1;
    const isHigherHome = cur.stageCode === "WC" ? true : [1, 2, 5, 6, 7].includes(gameNum);
    const homeTeam = isHigherHome ? higherTeam : lowerTeam;
    const awayTeam = isHigherHome ? lowerTeam : higherTeam;

    const originalHigherRoster = applyPostseasonRoster(higherTeam);
    const originalLowerRoster = applyPostseasonRoster(lowerTeam);
    let homeScore = 4;
    let awayScore = 3;
    let homeStarter = null;
    let awayStarter = null;
    let mvpText = null;
    try {
      homeStarter = preparePostseasonRotation(homeTeam, gameNum - 1);
      awayStarter = preparePostseasonRotation(awayTeam, gameNum - 1);
      if (typeof simMatch === "function") {
        const matchRes = simMatch(homeTeam, awayTeam, {
          rng,
          updateSeasonRecord: false,
          isPostseason: true
        });
        homeScore = matchRes.homeScore;
        awayScore = matchRes.awayScore;
        const winBox = homeScore >= awayScore ? matchRes.homeBoxScore : matchRes.awayBoxScore;
        if (Array.isArray(winBox) && winBox.length) {
          let best = null;
          let bestSc = -999;
          winBox.forEach((r) => {
            if (!r) return;
            if (r.role === "batter") {
              const sc = (r.h || 0) * 2 + (r.hr || 0) * 5 + (r.rbi || 0) * 2.5;
              if (sc > bestSc) {
                bestSc = sc;
                mvpText = `${r.name} (${r.ab}타수 ${r.h}안타${r.hr ? ` ${r.hr}홈런` : ""}${r.rbi ? ` ${r.rbi}타점` : ""})`;
              }
            } else if (r.role === "pitcher") {
              const sc = (Number(r.ip) || 0) * 2.2 + (r.k || 0) * 0.9 - (r.er || 0) * 2.5 + (r.decision === "W" ? 3 : 0);
              if (sc > bestSc) {
                bestSc = sc;
                mvpText = `${r.name} (${r.ip}이닝 ${(r.er || 0) === 0 ? "무실점" : `${r.er}실점`} ${r.k || 0}K)`;
              }
            }
          });
        }
      }
      if (homeScore === awayScore) {
        const homePower = homeTeam.roster1G.reduce((s, p) => s + p.getTrueOvr(), 0);
        const awayPower = awayTeam.roster1G.reduce((s, p) => s + p.getTrueOvr(), 0);
        if (rng() < homePower / Math.max(1, homePower + awayPower)) homeScore += 1;
        else awayScore += 1;
      }
    } finally {
      if (originalHigherRoster) higherTeam.roster1G = originalHigherRoster;
      if (originalLowerRoster) lowerTeam.roster1G = originalLowerRoster;
    }

    const higherWonGame = (isHigherHome && homeScore > awayScore) || (!isHigherHome && awayScore > homeScore);
    if (higherWonGame) cur.higherWins += 1;
    else cur.lowerWins += 1;

    const gameEntry = {
      gameNumber: gameNum,
      homeTeamId: homeTeam.id,
      homeTeamName: homeTeam.name,
      awayTeamId: awayTeam.id,
      awayTeamName: awayTeam.name,
      homeScore,
      awayScore,
      homeStarter: homeStarter ? homeStarter.name : "선발투수",
      awayStarter: awayStarter ? awayStarter.name : "선발투수",
      winnerTeamId: higherWonGame ? higherTeam.id : lowerTeam.id,
      seriesScoreAfter: `${higherTeam.name} ${cur.higherWins}승 - ${cur.lowerWins}승 ${lowerTeam.name}`,
      mvpText
    };
    cur.games.push(gameEntry);

    const seriesDone =
      cur.higherWins >= cur.winsNeeded ||
      cur.lowerWins >= cur.winsNeeded ||
      cur.games.length >= cur.maxGames;

    if (!seriesDone) {
      return {
        ok: true,
        game: gameEntry,
        stageCompleted: false,
        tournamentCompleted: false,
        state: live
      };
    }

    const winner = cur.higherWins >= cur.lowerWins ? higherTeam : lowerTeam;
    const loser = winner.id === higherTeam.id ? lowerTeam : higherTeam;
    const finalizedSeries = {
      stageCode: cur.stageCode,
      stageName: cur.stageName,
      higherSeed: cur.higherSeed,
      lowerSeed: cur.lowerSeed,
      higherWins: cur.higherWins,
      lowerWins: cur.lowerWins,
      winnerId: winner.id,
      winnerName: winner.name,
      loserId: loser.id,
      loserName: loser.name,
      games: cur.games,
      summaryText: `[${cur.stageName}] ${winner.name} (${winner.id === higherTeam.id ? cur.higherWins : cur.lowerWins}승 ${winner.id === higherTeam.id ? cur.lowerWins : cur.higherWins}패) 승리 진출!`
    };
    live.completedSeries[cur.key] = finalizedSeries;

    const nextIdx = live.stageIndex + 1;
    if (nextIdx < POSTSEASON_STAGE_CONFIGS.length) {
      live.stageIndex = nextIdx;
      const nextCfg = POSTSEASON_STAGE_CONFIGS[nextIdx];
      const nextHigherSeedIdx = nextIdx === 1 ? 2 : nextIdx === 2 ? 1 : 0; // 준PO=3위(idx2), PO=2위(idx1), KS=1위(idx0)
      const nextHigher = context.getTeam(live.seeds[nextHigherSeedIdx].teamId);
      live.currentSeries = createLivePostseasonSeriesState(nextHigher, winner, nextCfg);
      return {
        ok: true,
        game: gameEntry,
        stageCompleted: true,
        stageSummary: finalizedSeries.summaryText,
        tournamentCompleted: false,
        state: live
      };
    }

    // 한국시리즈 종료 → 전체 결산
    const seedTeams = live.seeds.map((s) => context.getTeam(s.teamId));
    const report = finalizePostseasonReport(context, live.year, seedTeams, live.completedSeries);
    return {
      ok: true,
      game: gameEntry,
      stageCompleted: true,
      stageSummary: finalizedSeries.summaryText,
      tournamentCompleted: true,
      report
    };
  }

  /**
   * [가을야구 라이브] 진행 중인 포스트시즌의 남은 경기를 일괄 완료한다.
   */
  function finishPostseasonLive(context, options = {}) {
    if (!context) return { ok: false, reason: "유효한 GMGameContext가 없습니다." };
    if (!context.postseasonLive) {
      const startRes = startPostseasonLive(context, options);
      if (!startRes.ok) return startRes;
      if (startRes.alreadyRun) return startRes;
    }
    let lastRes = null;
    let guard = 0;
    while (context.postseasonLive && guard < 30) {
      guard += 1;
      lastRes = playPostseasonNextGame(context, options);
      if (!lastRes || !lastRes.ok) return lastRes || { ok: false, reason: "포스트시즌 진행 오류" };
      if (lastRes.tournamentCompleted) return { ok: true, report: lastRes.report };
    }
    return { ok: false, reason: "포스트시즌 결산에 도달하지 못했습니다." };
  }

  /**
   * KBO 포스트시즌 전체 계단식 토너먼트 실행 및 배당금/신임도 지급
   */
  function runPostseasonTournament(context, options = {}) {
    if (!context || !Array.isArray(context.kboTeams)) {
      return { ok: false, reason: "유효한 GMGameContext가 없습니다." };
    }
    const gm = getGM();
    const rng = options.rng || Math.random;
    const year = context.currentYear || 2025;

    if (Array.isArray(context.postseasonHistory) && context.postseasonHistory.some((h) => h.year === year) && !options.forceReRun) {
      const existing = context.postseasonHistory.find((h) => h.year === year);
      return { ok: true, alreadyRun: true, report: existing };
    }

    if (context.postseasonLive && Number(context.postseasonLive.year) === Number(year) && !options.forceReRun) {
      return finishPostseasonLive(context, options);
    }

    if (gm && typeof gm.calculateKBOStandings === "function") {
      gm.calculateKBOStandings(context);
    }

    const standings = Array.isArray(context.standings) && context.standings.length >= 5
      ? context.standings
      : context.kboTeams.map((t, i) => ({ rank: i + 1, teamId: t.id, teamName: t.name }));

    const seed1 = context.getTeam(standings[0].teamId);
    const seed2 = context.getTeam(standings[1].teamId);
    const seed3 = context.getTeam(standings[2].teamId);
    const seed4 = context.getTeam(standings[3].teamId);
    const seed5 = context.getTeam(standings[4].teamId);

    if (!seed1 || !seed2 || !seed3 || !seed4 || !seed5) {
      return { ok: false, reason: "포스트시즌 상위 5개 시드 구단을 확인할 수 없습니다." };
    }

    const wcSeries = simulatePostseasonSeries(seed4, seed5, POSTSEASON_STAGE_CONFIGS[0], rng);
    const wcWinner = context.getTeam(wcSeries.winnerId);

    const semiSeries = simulatePostseasonSeries(seed3, wcWinner, POSTSEASON_STAGE_CONFIGS[1], rng);
    const semiWinner = context.getTeam(semiSeries.winnerId);

    const poSeries = simulatePostseasonSeries(seed2, semiWinner, POSTSEASON_STAGE_CONFIGS[2], rng);
    const poWinner = context.getTeam(poSeries.winnerId);

    const ksSeries = simulatePostseasonSeries(seed1, poWinner, POSTSEASON_STAGE_CONFIGS[3], rng);

    const report = finalizePostseasonReport(context, year, [seed1, seed2, seed3, seed4, seed5], {
      wildCard: wcSeries,
      semiPlayoff: semiSeries,
      playoff: poSeries,
      koreanSeries: ksSeries
    });

    return {
      ok: true,
      report
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 2. [BIENNIAL_DRAFT] KBO 2차 드래프트 (격년 11월 개최 · 35인 보호명단 외 1~3R 지명)
   *    - 격년(2025년, 2027년, 2029년 등 홀수 해) 11월 스토브리그 개막 시 개최
   *    - 35인 보호선수 명단(1년 차 신인, 외국인/아시아쿼터, FA 자격자, 군보류 자동 보호)
   *    - 하위 구단부터 1~3라운드 순차 지명 (양도금: 1R 4억 / 2R 3억 / 3R 2억 원)
   * ═══════════════════════════════════════════════════════════════════════ */
  // [규약] 시기별 1군 엔트리 정원(29/30/34) — advanceDays가 구단에 탑재한 entryLimits 소비(없으면 정규 29)
  function entryRegLimit(team) {
    return (team && team.entryLimits && team.entryLimits.register) || 29;
  }
  const SECONDARY_DRAFT_FEES = {
    1: 40000, // 1라운드 양도금 4억 원 (40,000만 원)
    2: 30000, // 2라운드 양도금 3억 원 (30,000만 원)
    3: 20000, // 3라운드 양도금 2억 원 (20,000만 원)
    EXTRA: 10000 // [PDF 14~15] 하위 3개 구단 추가 지명(4R 이하) 양도금 1억 원
  };

  function isBiennialDraftYear(year) {
    return Number(year) >= 2025 && Number(year) % 2 === 1;
  }

  /**
   * 특정 구단의 2차 드래프트 35인 보호선수 명단 및 지명 가능(비보호) 2군/육성군 명단 산출
   * (buildTeam35ManProtection(context, team, customIds) 또는 buildTeam35ManProtection(team, customIds) 모두 지원)
   */
  function buildTeam35ManProtection(arg1, arg2 = null, arg3 = null) {
    let context = null;
    let team = null;
    let customProtectedIds = null;

    if (arg1 && Array.isArray(arg1.kboTeams)) {
      context = arg1;
      team = arg2;
      customProtectedIds = arg3;
    } else {
      team = arg1;
      customProtectedIds = Array.isArray(arg2) ? arg2 : null;
    }

    if (!team || typeof team.getAllPlayers !== "function") {
      return {
        autoExemptIds: [],
        autoProtectedPlayers: [],
        protected35Ids: [],
        protectedIds: new Set(),
        exposedPool: []
      };
    }

    const curYear = (context && context.currentYear) || 2025;
    // [규약 제177조 ① · 제178조] 2차 드래프트 지명 대상: 소속·육성·군보류 전체 중 자동제외(제178조) 외 선수
    const seenDraftIds = new Set();
    const allPlayers = [];
    [...team.getAllPlayers(), ...(team.militaryList || [])].forEach((p) => {
      if (p && !seenDraftIds.has(p.id)) {
        seenDraftIds.add(p.id);
        allPlayers.push(p);
      }
    });

    const autoExemptIds = new Set();
    const autoProtectedPlayers = [];
    const candidatesFor35 = [];

    allPlayers.forEach((p) => {
      if (isDraft35AutoExempt(p, context || curYear)) {
        autoExemptIds.add(p.id);
        autoProtectedPlayers.push(p);
      } else {
        candidatesFor35.push(p);
      }
    });

    const savedCustom =
      team.customProtectedIds && Array.isArray(team.customProtectedIds.DRAFT_35)
        ? team.customProtectedIds.DRAFT_35
        : [];
    const effectiveCustom =
      Array.isArray(customProtectedIds) && customProtectedIds.length > 0 ? customProtectedIds : savedCustom;

    const protected35Set = new Set();
    if (effectiveCustom.length > 0) {
      effectiveCustom.slice(0, 35).forEach((id) => protected35Set.add(id));
    } else {
      // AI/자동 35인 보호 알고리즘: 현재 능력치(OVR) + 유망주 잠재력 + 젊은 나이 가중치 상위 35명 보호
      candidatesFor35
        .slice()
        .sort((a, b) => {
          const valA = a.getTrueOvr() * 0.62 + (a.potential || 70) * 0.38 - Math.max(0, a.age - 30) * 1.6;
          const valB = b.getTrueOvr() * 0.62 + (b.potential || 70) * 0.38 - Math.max(0, b.age - 30) * 1.6;
          return valB - valA;
        })
        .slice(0, 35)
        .forEach((p) => protected35Set.add(p.id));
    }

    const exposedPool = candidatesFor35.filter((p) => !protected35Set.has(p.id));

    return {
      teamId: team.id,
      teamName: team.name,
      autoExemptIds: Array.from(autoExemptIds),
      autoProtectedPlayers,
      protected35Ids: Array.from(protected35Set),
      protectedIds: protected35Set,
      exposedPool
    };
  }

  /**
   * 우리 구단 외 타 9개 구단의 35인 보호선수 제외 비보호(노출) 후보 명단 조회
   */
  function getSecondaryDraftExposedCandidates(context) {
    if (!context || !Array.isArray(context.kboTeams)) return [];
    const results = [];
    context.kboTeams.forEach((team) => {
      if (team.id === context.userTeamId) return;
      const prot = buildTeam35ManProtection(context, team);
      (prot.exposedPool || []).forEach((p) => {
        const score =
          p.getTrueOvr() * 0.65 +
          (p.potential || 70) * 0.35 -
          Math.max(0, p.age - 28) * 1.2;
        results.push({
          player: p,
          formerTeamId: team.id,
          formerTeamName: team.name,
          evalScore: Math.round(score * 10) / 10
        });
      });
    });
    results.sort((a, b) => b.evalScore - a.evalScore);
    return results;
  }

  /**
   * 격년 11월 KBO 2차 드래프트 1~3라운드 일괄 실행
   */
  function runBiennialSecondaryDraft(context, options = {}) {
    if (!context || !Array.isArray(context.kboTeams)) {
      return { ok: false, reason: "유효한 컨텍스트가 없습니다." };
    }
    const year = context.currentYear || 2025;
    if (!isBiennialDraftYear(year) && !options.forceRun) {
      return {
        ok: false,
        reason: `${year}년은 2차 드래프트 개최 연도가 아닙니다. (격년 홀수 해: 2025·2027·2029년 11월 개최)`
      };
    }

    if (
      Array.isArray(context.biennialDraftHistory) &&
      context.biennialDraftHistory.some((h) => h.year === year) &&
      !options.forceRun
    ) {
      return {
        ok: true,
        alreadyRun: true,
        report: context.biennialDraftHistory.find((h) => h.year === year)
      };
    }

    const auditPre = ensureAuditMetrics(context);
    if (context._fastAuditMode && auditPre && (auditPre.secondaryDraftFiredCount || 0) >= 10) {
      auditPre.secondaryDraftFiredCount += 1;
      const fastRep = { year, totalTransferred: 10, totalSelected: 10, picks: [], userAcquired: [], userLost: [], summary: `[${year} 2차 드래프트 고속 완료]` };
      return { ok: true, summary: fastRep.summary, report: fastRep };
    }

    // 1) 구단별 35인 보호선수 명단 및 비보호 노출 풀 생성
    const protectionMap = {};
    context.kboTeams.forEach((team) => {
      const customIds =
        team.id === context.userTeamId && Array.isArray(options.userProtected35Ids)
          ? options.userProtected35Ids
          : null;
      protectionMap[team.id] = buildTeam35ManProtection(context, team, customIds);
    });

    // 2) 지명 순서: 직전 정규시즌 역순(10위 → 1위)
    const standings = Array.isArray(context.standings) && context.standings.length === 10
      ? context.standings.slice().sort((a, b) => b.rank - a.rank)
      : context.kboTeams.slice().reverse().map((t, idx) => ({ rank: 10 - idx, teamId: t.id }));

    const pickOrderTeamIds = standings.map((s) => s.teamId);
    const picks = [];
    const teamLostCount = {}; // 구단당 최대 피지명 한도(4명) 관리
    context.kboTeams.forEach((t) => {
      teamLostCount[t.id] = 0;
    });

    for (let round = 1; round <= 3; round++) {
      const fee = SECONDARY_DRAFT_FEES[round] || 20000;

      for (let i = 0; i < pickOrderTeamIds.length; i++) {
        const pickingTeam = context.getTeam(pickOrderTeamIds[i]);
        if (!pickingTeam) continue;

        // 양도금을 여유 예산(예산 - 연봉총액) 안에서 지급 가능한지 확인
        if (pickingTeam.getAvailableBudget() - fee < 0) {
          continue;
        }

        // 타 구단 비보호 선수 중 피지명 한도(4명) 미달 구단의 선수 후보 수집
        const availableTargets = [];
        context.kboTeams.forEach((otherTeam) => {
          if (otherTeam.id === pickingTeam.id) return;
          if ((teamLostCount[otherTeam.id] || 0) >= 4) return;
          const exposed = (protectionMap[otherTeam.id] && protectionMap[otherTeam.id].exposedPool) || [];
          exposed.forEach((cand) => {
            availableTargets.push({ player: cand, formerTeam: otherTeam });
          });
        });

        if (availableTargets.length === 0) continue;

        // 유저 구단이 특정 타깃(options.userTargetPlayerIds)을 지정한 경우 우선 지명, 아니면 가성비/잠재력 최상위 지명
        let chosenEntry = null;
        if (
          pickingTeam.id === context.userTeamId &&
          Array.isArray(options.userTargetPlayerIds) &&
          options.userTargetPlayerIds[round - 1]
        ) {
          chosenEntry = availableTargets.find(
            (x) => x.player.id === options.userTargetPlayerIds[round - 1]
          );
        }

        if (!chosenEntry) {
          // 상무 복무 중인 선수는 남은 복무 기간만큼 당장 못 쓰므로 가치를 깎는다
          const serviceDiscount = (pl) => (pl.status === "MILITARY" ? ((pl.militaryDaysLeft || 0) / 365) * 6 : 0);
          availableTargets.sort((a, b) => {
            const scoreA = a.player.getTrueOvr() * 0.65 + (a.player.potential || 70) * 0.35 - Math.max(0, a.player.age - 28) * 1.2 - serviceDiscount(a.player);
            const scoreB = b.player.getTrueOvr() * 0.65 + (b.player.potential || 70) * 0.35 - Math.max(0, b.player.age - 28) * 1.2 - serviceDiscount(b.player);
            return scoreB - scoreA;
          });
          chosenEntry = availableTargets[0];
        }

        if (!chosenEntry) continue;

        const { player, formerTeam } = chosenEntry;

        // 비보호 풀 및 원소속구단 로스터에서 제거
        protectionMap[formerTeam.id].exposedPool = protectionMap[formerTeam.id].exposedPool.filter(
          (p) => p.id !== player.id
        );
        ["roster1G", "roster2G", "rosterDev", "militaryList"].forEach((rk) => {
          if (Array.isArray(formerTeam[rk])) formerTeam[rk] = formerTeam[rk].filter((p) => p.id !== player.id);
        });

        // 양도금 이체 (250억~625억 예산 밸런스 유지)
        pickingTeam.budget = clamp((pickingTeam.budget || 3000000) - fee, -7500000, 10000000);
        formerTeam.budget = clamp((formerTeam.budget || 3000000) + fee, -7500000, 10000000);
        teamLostCount[formerTeam.id] = (teamLostCount[formerTeam.id] || 0) + 1;

        // 지명 구단 1군 또는 2군 등록 (정원 준수)
        player.teamId = pickingTeam.id;
        player.acquiredVia = { type: "SECONDARY_DRAFT", date: context.currentDate || null, fromTeamId: player.formerTeamId || null }; // 시즌 회고 리포트용 영입 경로
        player.teamSinceYear = context.currentYear || 2025; // 소속 구단 연속 시즌 (프랜차이즈 예외)
        if (player.status === "MILITARY") {
          // 상무 복무 중인 선수: 남은 복무를 마치고 새 구단으로 복귀
          if (!Array.isArray(pickingTeam.militaryList)) pickingTeam.militaryList = [];
          pickingTeam.militaryList.push(player);
        } else if (pickingTeam.roster1G.length < entryRegLimit(pickingTeam) && round === 1) {
          player.status = "1GUN";
          pickingTeam.roster1G.push(player);
        } else if (pickingTeam.roster2G.length < 30) {
          player.status = "2GUN";
          pickingTeam.roster2G.push(player);
        } else {
          player.status = "YUKSEONG";
          pickingTeam.rosterDev.push(player);
        }

        if (typeof player.updateScoutingReport === "function") {
          player.updateScoutingReport(context.scoutLevel || 1, pickingTeam.id === context.userTeamId);
        }

        // [규약·계획서 P3] 지명 선수 의무등록: 1R 50일 / 2R 30일 1군 엔트리 등록일수(출전일수 아님)를 지명 후 2년 내 이행.
        //  IL·재활 기간은 최대 30일까지 등록일수로 대체 인정. 3R 이하는 의무등록 규정 대상이 아니다.
        if (round <= 2) {
          player.secondaryDraftObligation = {
            year,
            round,
            originTeamId: formerTeam.id,
            pickingTeamId: pickingTeam.id, // [규약 개정 2025.03] 최초 지명 구단 — 최종 미이행 시 양도금 반환 수령 주체
            transferFee: fee,
            requiredDays: round === 1 ? 50 : 30,
            registeredDays: 0,
            ilDays: 0,
            deadlineYear: year + 2,
            fulfilled: false
          };
        }

        picks.push({
          year,
          round,
          transferFeeManwon: fee,
          transferFeeEok: +(fee / 10000).toFixed(1),
          fromTeamId: formerTeam.id,
          fromTeamName: formerTeam.name,
          toTeamId: pickingTeam.id,
          toTeamName: pickingTeam.name,
          playerId: player.id,
          playerName: player.name,
          pos: player.pos,
          age: player.age,
          trueOvr: player.getTrueOvr(),
          potential: player.potential,
          summary: `[${round}R · 양도금 ${(fee / 10000).toFixed(0)}억] ${pickingTeam.name} 지명: ${player.name}(${player.pos}, ${player.age}세, OVR ${player.getTrueOvr()}) ← ${formerTeam.name}`
        });
      }
    }

    // [규약·계획서 P3 — PDF 14~15] 3라운드 종료 후 성적 하위 3개 구단이 2명씩 추가 지명 (4R 이하 양도금 1억 · 의무등록 대상 아님)
    const extraFee = SECONDARY_DRAFT_FEES.EXTRA;
    pickOrderTeamIds.slice(0, 3).forEach((teamId) => {
      for (let extra = 0; extra < 2; extra++) {
        const pickingTeam = context.getTeam(teamId);
        if (!pickingTeam) continue;
        if (pickingTeam.getAvailableBudget() - extraFee < 0) continue;

        const extraTargets = [];
        context.kboTeams.forEach((otherTeam) => {
          if (otherTeam.id === pickingTeam.id) return;
          if ((teamLostCount[otherTeam.id] || 0) >= 4) return;
          const exposed = (protectionMap[otherTeam.id] && protectionMap[otherTeam.id].exposedPool) || [];
          exposed.forEach((cand) => extraTargets.push({ player: cand, formerTeam: otherTeam }));
        });
        if (extraTargets.length === 0) continue;

        const svcDiscount = (pl) => (pl.status === "MILITARY" ? ((pl.militaryDaysLeft || 0) / 365) * 6 : 0);
        extraTargets.sort((a, b) => {
          const scoreA = a.player.getTrueOvr() * 0.65 + (a.player.potential || 70) * 0.35 - Math.max(0, a.player.age - 28) * 1.2 - svcDiscount(a.player);
          const scoreB = b.player.getTrueOvr() * 0.65 + (b.player.potential || 70) * 0.35 - Math.max(0, b.player.age - 28) * 1.2 - svcDiscount(b.player);
          return scoreB - scoreA;
        });
        const { player, formerTeam } = extraTargets[0];
        if (!player) continue;

        protectionMap[formerTeam.id].exposedPool = protectionMap[formerTeam.id].exposedPool.filter((p) => p.id !== player.id);
        ["roster1G", "roster2G", "rosterDev", "militaryList"].forEach((rk) => {
          if (Array.isArray(formerTeam[rk])) formerTeam[rk] = formerTeam[rk].filter((p) => p.id !== player.id);
        });
        pickingTeam.budget = clamp((pickingTeam.budget || 3000000) - extraFee, -7500000, 10000000);
        formerTeam.budget = clamp((formerTeam.budget || 3000000) + extraFee, -7500000, 10000000);
        teamLostCount[formerTeam.id] = (teamLostCount[formerTeam.id] || 0) + 1;

        player.teamId = pickingTeam.id;
        player.acquiredVia = { type: "SECONDARY_DRAFT", date: context.currentDate || null, fromTeamId: player.formerTeamId || null };
        player.teamSinceYear = context.currentYear || 2025;
        if (player.status === "MILITARY") {
          if (!Array.isArray(pickingTeam.militaryList)) pickingTeam.militaryList = [];
          pickingTeam.militaryList.push(player);
        } else if (pickingTeam.roster2G.length < 30) {
          player.status = "2GUN";
          pickingTeam.roster2G.push(player);
        } else {
          player.status = "YUKSEONG";
          pickingTeam.rosterDev.push(player);
        }
        if (typeof player.updateScoutingReport === "function") {
          player.updateScoutingReport(context.scoutLevel || 1, pickingTeam.id === context.userTeamId);
        }

        picks.push({
          year,
          round: 4,
          transferFeeManwon: extraFee,
          transferFeeEok: +(extraFee / 10000).toFixed(1),
          fromTeamId: formerTeam.id,
          fromTeamName: formerTeam.name,
          toTeamId: pickingTeam.id,
          toTeamName: pickingTeam.name,
          playerId: player.id,
          playerName: player.name,
          pos: player.pos,
          age: player.age,
          trueOvr: player.getTrueOvr(),
          potential: player.potential,
          summary: `[추가 지명(4R) · 양도금 1억] ${pickingTeam.name} 지명: ${player.name}(${player.pos}, ${player.age}세, OVR ${player.getTrueOvr()}) ← ${formerTeam.name}`
        });
      }
    });

    const report = {
      year,
      totalTransferred: picks.length,
      totalSelected: picks.length,
      picks,
      userAcquired: picks.filter((pk) => pk.toTeamId === context.userTeamId),
      userLost: picks.filter((pk) => pk.fromTeamId === context.userTeamId),
      summary: `[${year} KBO 2차 드래프트 완료] 35인 보호명단 외 총 ${picks.length}명 이적 완료!`
    };

    if (!Array.isArray(context.biennialDraftHistory)) {
      context.biennialDraftHistory = [];
    }
    context.biennialDraftHistory = context.biennialDraftHistory.filter((h) => h.year !== year);
    context.biennialDraftHistory.push(report);

    const audit = ensureAuditMetrics(context);
    if (audit) {
      audit.secondaryDraftFiredCount = (audit.secondaryDraftFiredCount || 0) + 1;
    }
    context.pendingEvents.push({
      id: `SECONDARY_DRAFT_${year}`,
      type: "BIENNIAL_SECONDARY_DRAFT",
      year,
      totalTransferred: picks.length,
      resolved: true
    });

    return {
      ok: true,
      summary: report.summary,
      report
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 2차 드래프트 2단계(11/5~10 보호명단 확정 → 11/11~13 순번제 본 지명) + 감독/코치 추천
   * ═══════════════════════════════════════════════════════════════════════ */
  function scoreSecondaryDraftCandidate(player) {
    if (!player) return 0;
    const ovr = typeof player.getTrueOvr === "function" ? player.getTrueOvr() : Number(player.ovr) || 60;
    const pot = Number(player.potential) || 70;
    const age = Number(player.age) || 25;
    const svcDiscount = player.status === "MILITARY" ? ((player.militaryDaysLeft || 0) / 365) * 6 : 0;
    return Math.round((ovr * 0.65 + pot * 0.35 - Math.max(0, age - 28) * 1.2 - svcDiscount) * 10) / 10;
  }

  function isPitcherPos(pos) {
    return pos === "SP" || pos === "RP" || pos === "CP" || pos === "P";
  }

  function getStaffNames(team) {
    const staff = (team && team.coachingStaff) || {};
    const coaches = Array.isArray(staff.coaches) ? staff.coaches : [];
    const managerName = (staff.manager && staff.manager.name) || "감독";
    const pitCoach = staff.pitchingCoach || coaches.find((c) => c && c.role === "pitching");
    const hitCoach = staff.hittingCoach || coaches.find((c) => c && c.role === "hitting");
    return {
      managerName,
      pitchingCoachName: (pitCoach && pitCoach.name) || "투수코치",
      hittingCoachName: (hitCoach && hitCoach.name) || "타격코치"
    };
  }

  /**
   * 35인 보호명단 최종 확정·잠금 (11/5~11/10 제출 또는 11/11 자동 확정)
   */
  function lockSecondaryDraftProtection(context) {
    if (!context || !Array.isArray(context.kboTeams)) {
      return { ok: false, reason: "유효한 컨텍스트가 없습니다." };
    }
    const year = context.currentYear || 2025;
    if (!isBiennialDraftYear(year)) {
      return { ok: false, reason: `${year}년은 2차 드래프트 개최 연도가 아닙니다.` };
    }
    const userTeam = context.getUserTeam();
    if (!userTeam) return { ok: false, reason: "담당 구단을 찾을 수 없습니다." };

    const protInfo = buildTeam35ManProtection(context, userTeam);
    const store = ensureCustomProtectionStore(userTeam);
    if (!Array.isArray(store.DRAFT_35) || store.DRAFT_35.length === 0) {
      store.DRAFT_35 = protInfo.protected35Ids.slice(0, 35);
    }
    context.secondaryDraftProtectLockedYear = year;
    return {
      ok: true,
      year,
      protectedCount: store.DRAFT_35.length,
      autoProtectedCount: protInfo.autoProtectedPlayers.length,
      exposedCount: protInfo.exposedPool.length,
      summary: `[${year} 2차 드래프트] 35인 보호명단(${store.DRAFT_35.length}명) 최종 확정 완료! 11월 11일 본 지명에서 이 명단이 적용됩니다.`
    };
  }

  /**
   * 감독·투수코치·타격코치의 2차 드래프트 추천
   * - keep: 우리 구단 비보호 인원 중 보호(남길 인원) 추천 + 교체 후보(swapOut)
   * - targets: 타 구단 비보호 노출 인원 중 영입(가져올 인원) 추천
   */
  function getSecondaryDraftCoachRecommendations(context) {
    if (!context || !Array.isArray(context.kboTeams)) {
      return { managerName: "감독", pitchingCoachName: "투수코치", hittingCoachName: "타격코치", keep: [], swapOut: [], targets: [] };
    }
    const userTeam = context.getUserTeam();
    const staffNames = getStaffNames(userTeam);
    if (!userTeam) return { ...staffNames, keep: [], swapOut: [], targets: [] };

    const protInfo = buildTeam35ManProtection(context, userTeam);
    const allUserPlayers = [...userTeam.getAllPlayers(), ...(userTeam.militaryList || [])];
    const protectedPlayers = allUserPlayers.filter((p) => protInfo.protectedIds.has(p.id));
    const exposedPlayers = (protInfo.exposedPool || []).slice();

    // 포지션별 1군+2군 뎁스 계산 (얇은 포지션 가산)
    const posCounts = {};
    userTeam.getAllPlayers().forEach((p) => {
      const k = isPitcherPos(p.pos) ? (p.pos === "SP" ? "SP" : "RP") : p.pos;
      posCounts[k] = (posCounts[k] || 0) + 1;
    });
    const posNeedBonus = (pos) => {
      const k = isPitcherPos(pos) ? (pos === "SP" ? "SP" : "RP") : pos;
      const cnt = posCounts[k] || 0;
      const ideal = k === "SP" ? 7 : k === "RP" ? 12 : k === "C" ? 4 : 5;
      return Math.max(0, ideal - cnt) * 1.8;
    };

    const pickUnique = (pool, usedIds, scorer) => {
      const ranked = pool
        .filter((x) => !usedIds.has(x.id))
        .slice()
        .sort((a, b) => scorer(b) - scorer(a));
      if (!ranked.length) return null;
      usedIds.add(ranked[0].id);
      return ranked[0];
    };

    // 1) 남길 인원 추천 (현재 비보호 선수 중 보호 편입 추천 3명)
    const usedKeep = new Set();
    const keep = [];
    const mgrKeep = pickUnique(exposedPlayers, usedKeep, (p) => scoreSecondaryDraftCandidate(p) + posNeedBonus(p.pos) + p.getTrueOvr() * 0.2);
    if (mgrKeep) {
      keep.push({
        role: "감독",
        coachName: staffNames.managerName,
        player: mgrKeep,
        reason: `비보호 인원 중 즉시전력·팀 포지션(${mgrKeep.pos}) 기여도 최상위 — 유출 시 전력 손실 우려`
      });
    }
    const pitKeep = pickUnique(
      exposedPlayers.filter((p) => isPitcherPos(p.pos)),
      usedKeep,
      (p) => scoreSecondaryDraftCandidate(p) + (p.potential || 70) * 0.15
    );
    if (pitKeep) {
      keep.push({
        role: "투수코치",
        coachName: staffNames.pitchingCoachName,
        player: pitKeep,
        reason: `마운드 뎁스 핵심(${pitKeep.pos}, ${pitKeep.age}세) — 타 구단 1~2R 지명 유력 자원`
      });
    }
    const hitKeep = pickUnique(
      exposedPlayers.filter((p) => !isPitcherPos(p.pos)),
      usedKeep,
      (p) => scoreSecondaryDraftCandidate(p) + (p.potential || 70) * 0.15
    );
    if (hitKeep) {
      keep.push({
        role: "타격코치",
        coachName: staffNames.hittingCoachName,
        player: hitKeep,
        reason: `타선·야수진 백업/육성 핵심(${hitKeep.pos}, 잠재력 ${hitKeep.potential || "-"}) — 보호 편입 권장`
      });
    }

    // 보호명단 하위 교체 검토 대상(35인 정원이 찼을 때 참고)
    const swapOut = protectedPlayers
      .slice()
      .sort((a, b) => scoreSecondaryDraftCandidate(a) - scoreSecondaryDraftCandidate(b))
      .slice(0, 3)
      .map((p) => ({
        player: p,
        score: scoreSecondaryDraftCandidate(p),
        reason: p.age >= 32 ? `고연령(${p.age}세)·지명 위험 낮음` : `보호명단 하위권(OVR ${p.getTrueOvr()})`
      }));

    // 2) 가져올 인원 추천 (타 구단 비보호 후보)
    let targetPool = [];
    const live = context.secondaryDraftLive;
    if (live && live.phase === "LIVE" && live.exposedByTeam) {
      Object.keys(live.exposedByTeam).forEach((tid) => {
        if (tid === userTeam.id) return;
        if ((live.teamLostCount && live.teamLostCount[tid]) >= 4) return;
        const t = context.getTeam(tid);
        if (!t) return;
        const map = new Map([...t.getAllPlayers(), ...(t.militaryList || [])].map((p) => [p.id, p]));
        (live.exposedByTeam[tid] || []).forEach((pid) => {
          const pl = map.get(pid);
          if (pl) {
            targetPool.push({
              id: pl.id,
              player: pl,
              formerTeamId: t.id,
              formerTeamName: t.name,
              evalScore: scoreSecondaryDraftCandidate(pl)
            });
          }
        });
      });
    } else {
      targetPool = getSecondaryDraftExposedCandidates(context).map((c) => ({ ...c, id: c.player.id }));
    }

    const usedTargets = new Set();
    const targets = [];
    const mgrTarget = pickUnique(
      targetPool,
      usedTargets,
      (c) => c.evalScore + posNeedBonus(c.player.pos) + c.player.getTrueOvr() * 0.2
    );
    if (mgrTarget) {
      targets.push({
        role: "감독",
        coachName: staffNames.managerName,
        ...mgrTarget,
        reason: `우리 팀 취약 포지션(${mgrTarget.player.pos}) 즉시 보강 1순위 — 바로 1군 활용 가능`
      });
    }
    const pitTarget = pickUnique(
      targetPool.filter((c) => isPitcherPos(c.player.pos)),
      usedTargets,
      (c) => c.evalScore + (c.player.potential || 70) * 0.15
    );
    if (pitTarget) {
      targets.push({
        role: "투수코치",
        coachName: staffNames.pitchingCoachName,
        ...pitTarget,
        reason: `타 구단 노출 투수 중 최상위(${pitTarget.player.pos}, OVR ${pitTarget.player.getTrueOvr()}) — 마운드 보강 추천`
      });
    }
    const hitTarget = pickUnique(
      targetPool.filter((c) => !isPitcherPos(c.player.pos)),
      usedTargets,
      (c) => c.evalScore + (c.player.potential || 70) * 0.15
    );
    if (hitTarget) {
      targets.push({
        role: "타격코치",
        coachName: staffNames.hittingCoachName,
        ...hitTarget,
        reason: `야수 비보호 풀 최고 가성비(${hitTarget.player.pos}, ${hitTarget.player.age}세) — 주전 경쟁 자원`
      });
    }

    return { ...staffNames, keep, swapOut, targets };
  }

  /**
   * 감독·코치단 통합 제안 — (1) 선수 영입 요청(FA/트레이드) + (2) 신인 드래프트 우선순위·유형 제안
   */
  function getCoachingStaffProposals(context, teamId) {
    const empty = {
      managerName: "감독",
      pitchingCoachName: "투수코치",
      hittingCoachName: "타격코치",
      acquisitionRequests: [],
      draftProposal: { headline: "", priorityPositions: [], roundPlan: [], coachNotes: [], topProspects: [] }
    };
    if (!context) return empty;
    const team = context.getTeam ? context.getTeam(teamId || context.userTeamId) : null;
    if (!team) return empty;

    const staffNames = getStaffNames(team);
    const gm = getGM();
    const allPlayers = team.getAllPlayers ? team.getAllPlayers() : [...(team.roster1G || []), ...(team.roster2G || []), ...(team.rosterDev || [])];
    const POS_KO = { SP: "선발투수", RP: "불펜투수", C: "포수", "1B": "1루수", "2B": "2루수", "3B": "3루수", SS: "유격수", LF: "좌익수", CF: "중견수", RF: "우익수" };
    const POS_LIST = ["SP", "RP", "C", "1B", "2B", "3B", "SS", "LF", "CF", "RF"];

    // 1) 포지션별 니즈 계산 (GM.Draft.analyzeTeamNeeds 재사용, 없으면 경량 폴백)
    const rawNeeds = gm && gm.Draft && typeof gm.Draft.analyzeTeamNeeds === "function" ? gm.Draft.analyzeTeamNeeds(team) : {};
    const posStats = POS_LIST.map((pos) => {
      const grp = allPlayers.filter((p) => (pos === "RP" ? (p.pos === "RP" || p.pos === "CP") : p.pos === pos));
      const sorted = grp.slice().sort((a, b) => b.getTrueOvr() - a.getTrueOvr());
      const topN = sorted.slice(0, pos === "SP" || pos === "RP" ? 4 : 2);
      const avgOvr = topN.length ? Math.round(topN.reduce((s, p) => s + p.getTrueOvr(), 0) / topN.length) : 60;
      const avgAge = topN.length ? +(topN.reduce((s, p) => s + (p.age || 26), 0) / topN.length).toFixed(1) : 30;
      const unfulfilledPlayers = topN.filter((p) => p.nationality === "KOR" && !p.isAsianQuarter && p.militaryStatus === "UNFULFILLED");
      const unfulfilled = unfulfilledPlayers.length;
      const needObj = rawNeeds[pos];
      const needVal = typeof needObj === "number" ? needObj : (needObj && typeof needObj.score === "number" ? needObj.score : null);
      const score = needVal != null
        ? needVal
        : clamp(Math.round((80 - avgOvr) * 1.4 + Math.max(0, avgAge - 29) * 1.6 + Math.max(0, 4 - grp.length) * 3), 0, 40);
      const reasons = [];
      if (avgOvr < 76) reasons.push(`주전 평균 OVR ${avgOvr} 열세`);
      if (avgAge >= 31) reasons.push(`주전 평균 ${avgAge}세 고령화`);
      if (unfulfilled > 0) {
        const named = unfulfilledPlayers
          .slice()
          .sort((a, b) => (b.age || 0) - (a.age || 0))
          .slice(0, 2)
          .map((p) => `${p.name} ${p.age}세`)
          .join("·");
        reasons.push(`미필 입대 임박(${named})`);
      }
      if (grp.length <= (pos === "SP" || pos === "RP" ? 5 : 2)) reasons.push(`뎁스 ${grp.length}명 부족`);
      return {
        pos,
        label: POS_KO[pos] || pos,
        score,
        count: grp.length,
        avgOvr,
        avgAge,
        unfulfilled,
        reason: reasons.length ? reasons.join(" · ") : `주전 평균 OVR ${avgOvr} · ${avgAge}세`
      };
    }).sort((a, b) => b.score - a.score);

    const faPool = Array.isArray(context.faPool) ? context.faPool : [];
    const matchMarketCandidates = (pos) => {
      const matchPos = (p) => (pos === "RP" ? (p.pos === "RP" || p.pos === "CP") : p.pos === pos);
      const fromFA = faPool
        .filter((p) => p && matchPos(p))
        .slice()
        .sort((a, b) => b.getTrueOvr() - a.getTrueOvr())
        .slice(0, 2)
        .map((p) => ({
          source: "FA",
          id: p.id,
          name: p.name,
          pos: p.pos,
          age: p.age,
          ovr: p.getTrueOvr(),
          grade: (p.faProfile && (p.faProfile.faGrade || p.faProfile.grade)) || p.fa2026Grade || ""
        }));
      if (fromFA.length > 0) return fromFA;
      // FA 풀이 비어 있으면 타 구단 트레이드 현실 후보 2명 제시 (프랜차이즈·장기 다년계약·만25세↓ 82+ 핵심 언터처블 제외, 만료임박·잉여·베테랑 우선)
      const others = (context.kboTeams || [])
        .filter((t) => t && t.id !== team.id)
        .flatMap((t) => {
          const samePos = (t.roster1G || []).filter((p) => p && matchPos(p));
          return samePos
            .filter(
              (p) =>
                p.nationality === "KOR" &&
                p.getTrueOvr() >= 73 &&
                t.franchisePlayerId !== p.id &&
                !(p.nonFAContract && p.nonFAContract.active) &&
                (Number(p.contractYears) || 1) < 3 &&
                !(p.age <= 25 && p.getTrueOvr() >= 82)
            )
            .map((p) => {
              const expiring = (Number(p.contractYears) || 1) <= 1;
              const surplus = samePos.filter((x) => x.id !== p.id && x.getTrueOvr() >= p.getTrueOvr() - 2).length >= (pos === "SP" || pos === "RP" ? 3 : 1);
              const veteran = (p.age || 0) >= 29;
              const availScore = p.getTrueOvr() + (expiring ? 5 : 0) + (surplus ? 4 : 0) + (veteran ? 2 : 0);
              const tag = expiring ? "계약만료 임박" : surplus ? "포지션 잉여" : veteran ? "베테랑" : "트레이드";
              return { p, t, availScore, tag };
            });
        })
        .sort((a, b) => b.availScore - a.availScore)
        .slice(0, 2)
        .map(({ p, t, tag }) => ({ source: "트레이드", id: p.id, teamId: t.id, teamName: t.name, name: p.name, pos: p.pos, age: p.age, ovr: p.getTrueOvr(), grade: "", tag }));
      return others;
    };

    const topOverall = posStats[0];
    const topPitch = posStats.find((x) => (x.pos === "SP" || x.pos === "RP") && x.pos !== topOverall.pos) || posStats.find((x) => x.pos === "SP" || x.pos === "RP") || posStats[0];
    const topBat = posStats.find((x) => x.pos !== "SP" && x.pos !== "RP" && x.pos !== topOverall.pos) || posStats.find((x) => x.pos !== "SP" && x.pos !== "RP") || posStats[1] || posStats[0];
    const rgm = ensureRealisticGMState(team);
    const archKey = (rgm && rgm.managerArchetype) || "VETERAN_PREF";
    const archMap = MANAGER_ARCHETYPES || {};
    const archLabel = (archMap[archKey] && archMap[archKey].label) || "균형형";
    const fmtSpeaker = (name, role) => (!name || name === role ? role : `${name} ${role}`);

    const seasonKey = String(context.currentYear || 2026);
    const respMap = (rgm && rgm.staffProposalResponses && rgm.staffProposalResponses[seasonKey]) || {};
    // 2) 감독·코치단 선수 영입 요청 (최대 3건: 감독 / 투수코치 / 타격코치 — 포지션 비중복)
    const acquisitionRequests = [];
    const pushReq = (role, coachName, st, profileText) => {
      if (!st) return;
      acquisitionRequests.push({
        role,
        speaker: fmtSpeaker(coachName, role),
        pos: st.pos,
        posLabel: st.label,
        urgency: st.score >= 22 ? "긴급" : "권장",
        reason: st.reason,
        targetProfile: profileText,
        decision: respMap[st.pos] || null,
        candidates: matchMarketCandidates(st.pos)
      });
    };

    pushReq(
      "감독",
      staffNames.managerName,
      topOverall,
      archKey === "VETERAN_PREF"
        ? `즉시전력 ${topOverall.label} (OVR ${Math.max(76, topOverall.avgOvr + 3)}+ · 경험 풍부한 주전급)`
        : archKey === "DATA_RECEPTIVE"
          ? `출루·구위 지표 우수한 ${topOverall.label} (가성비 FA/트레이드)`
          : `현장 전술에 맞는 ${topOverall.label} (주전 경쟁 자원)`
    );
    pushReq(
      "투수코치",
      staffNames.pitchingCoachName,
      topPitch,
      topPitch.pos === "SP"
        ? `이닝 소화력 갖춘 선발투수 (제구·체력 우선, OVR ${Math.max(75, topPitch.avgOvr + 2)}+)`
        : `필승조·좌완 추격조 불펜투수 (구위·탈삼진 우선)`
    );
    pushReq(
      "타격코치",
      staffNames.hittingCoachName,
      topBat,
      topBat.pos === "C"
        ? `수비 안정·프레이밍 우수한 주전급 포수`
        : ["SS", "2B", "CF"].includes(topBat.pos)
          ? `수비·주루 겸비한 센터라인 ${topBat.label}`
          : `장타력·클러치 갖춘 중심타선용 ${topBat.label}`
    );

    // 3) 신인 드래프트 제안
    const priorityPositions = posStats.slice(0, 3);
    const p1 = priorityPositions[0];
    const p2 = priorityPositions[1] || p1;
    const p3 = priorityPositions[2] || p2;
    const preferReady = archKey === "VETERAN_PREF" || p1.avgOvr < 74;
    const roundPlan = [
      { round: "1라운드", plan: `${p1.label}(${p1.pos}) 최우선 — ${preferReady ? "대졸·상위권 즉시전력감" : "고교 최상위 고포텐셜"} 우선 지명` },
      { round: "2~3라운드", plan: `${p2.label}(${p2.pos}) · ${p3.label}(${p3.pos}) 세대교체 및 뎁스 보강` },
      { round: "4라운드 이후", plan: `좌완 불펜·포수·유격수 등 희소 포지션 원석 및 육성 자원 확보` }
    ];
    const batDraftDesc =
      topBat.pos === "C"
        ? "안정적인 포구·송구 능력을 갖춘 주전급 포수 자원을"
        : ["SS", "2B", "CF"].includes(topBat.pos)
          ? "수비 기본기가 탄탄한 내·외야 센터 자원을"
          : "장타 잠재력이 큰 코너 거포형 타자를";
    const coachNotes = [
      { speaker: fmtSpeaker(staffNames.managerName, "감독"), text: `${archLabel} 기조상 1순위는 ${p1.label} 보강이 가장 시급합니다 (${p1.reason}).` },
      { speaker: fmtSpeaker(staffNames.pitchingCoachName, "투수코치"), text: topPitch.pos === "SP" ? `선발 로테이션(${topPitch.avgAge}세) 세대교체를 위해 강속구·제구 겸비 선발 유망주가 필요합니다.` : `불펜 과부하 완화를 위해 탈삼진 능력 좋은 구원 투수(특히 좌완)를 중위 라운드에 추천합니다.` },
      { speaker: fmtSpeaker(staffNames.hittingCoachName, "타격코치"), text: `${topBat.label}(${topBat.reason}) 자리에 ${batDraftDesc} 우선 검토해 주세요.` }
    ];

    const draftPool = Array.isArray(context.draftPool) ? context.draftPool : [];
    const evalProspect = KBO_GM && KBO_GM.Draft && typeof KBO_GM.Draft.evaluateProspectForTeam === "function"
      ? (p) => {
          const ev = KBO_GM.Draft.evaluateProspectForTeam(team, p, context, 1, rawNeeds, () => 0.5);
          const base = typeof ev === "number" ? ev : (ev && typeof ev.totalScore === "number" ? ev.totalScore : 70);
          return base + (preferReady && p.origin === "UNIV" ? 2.5 : 0);
        }
      : (p) => {
          const se = p.scoutError || { ovrMin: 50, ovrMax: 65 };
          return ((se.ovrMin || 50) + (se.ovrMax || 65)) / 2 + (preferReady && p.origin === "UNIV" ? 3 : 0);
        };
    const isEligibleDraft = KBO_GM && KBO_GM.Draft && typeof KBO_GM.Draft.isProspectDraftEligible === "function"
      ? (p) => KBO_GM.Draft.isProspectDraftEligible(p)
      : () => true;
    const usedIds = new Set();
    const topProspects = [];
    priorityPositions.forEach((pp) => {
      const posCands = draftPool.filter((p) => p && !usedIds.has(p.id) && (p.pos === pp.pos || (pp.pos === "RP" && p.pos === "CP")));
      const eligibleCands = posCands.filter(isEligibleDraft);
      const match = (eligibleCands.length ? eligibleCands : posCands)
        .slice()
        .sort((a, b) => evalProspect(b) - evalProspect(a))[0];
      if (match) {
        usedIds.add(match.id);
        topProspects.push({
          id: match.id,
          name: match.name,
          pos: match.pos,
          posLabel: POS_KO[match.pos] || match.pos,
          origin: match.origin === "UNIV" ? "대졸" : match.origin === "IND" ? "독립" : "고졸",
          age: match.age
        });
      }
    });

    return {
      ...staffNames,
      acquisitionRequests,
      draftProposal: {
        headline: `${p1.label} 최우선 · ${p2.label}/${p3.label} 보강 (${preferReady ? "즉시전력 중심" : "고포텐셜 육성 중심"})`,
        priorityPositions,
        roundPlan,
        coachNotes,
        topProspects
      }
    };
  }

  /**
   * 감독·코치단 영입 요청 응답 처리 (약속 수락 / 현장 의견 보류 → 감독 신임도·선수단 신뢰도 반영)
   */
  function respondCoachingStaffProposal(context, teamId, pos, decision) {
    if (!context || !pos) return { ok: false, message: "요청 정보가 올바르지 않습니다." };
    const team = context.getTeam ? context.getTeam(teamId || context.userTeamId) : null;
    if (!team) return { ok: false, message: "구단을 찾을 수 없습니다." };
    const norm = decision === "ACCEPTED" ? "ACCEPTED" : "DEFERRED";
    const rgm = ensureRealisticGMState(team);
    const mc = ensureManagerConflictState(team);
    const seasonKey = String(context.currentYear || 2026);
    if (!rgm.staffProposalResponses || typeof rgm.staffProposalResponses !== "object") {
      rgm.staffProposalResponses = {};
    }
    if (!rgm.staffProposalResponses[seasonKey]) rgm.staffProposalResponses[seasonKey] = {};
    if (rgm.staffProposalResponses[seasonKey][pos]) {
      return { ok: false, message: "이미 해당 포지션 영입 요청에 응답했습니다." };
    }
    rgm.staffProposalResponses[seasonKey][pos] = norm;
    if (norm === "ACCEPTED") {
      mc.managerTrust = clamp((mc.managerTrust || 65) + 4, 0, 100);
      rgm.clubTrustScore = clamp((rgm.clubTrustScore || 70) + 2, 0, 100);
      return {
        ok: true,
        decision: norm,
        managerTrust: mc.managerTrust,
        message: `${pos} 보강 요청을 수락했습니다. (감독 신임도 +4 → ${mc.managerTrust})`
      };
    }
    mc.managerTrust = clamp((mc.managerTrust || 65) - 3, 0, 100);
    return {
      ok: true,
      decision: norm,
      managerTrust: mc.managerTrust,
      message: `${pos} 영입 요청을 보류했습니다. (감독 신임도 -3 → ${mc.managerTrust})`
    };
  }

  /**
   * 2차 드래프트 단일 선수 이적·양도금·의무등록 처리 (라이브 순번제 공용)
   */
  function applySecondaryDraftTransfer(context, pickingTeam, formerTeam, player, round, fee, year) {
    ["roster1G", "roster2G", "rosterDev", "militaryList"].forEach((rk) => {
      if (Array.isArray(formerTeam[rk])) formerTeam[rk] = formerTeam[rk].filter((p) => p.id !== player.id);
    });

    pickingTeam.budget = clamp((pickingTeam.budget || 3000000) - fee, -7500000, 10000000);
    formerTeam.budget = clamp((formerTeam.budget || 3000000) + fee, -7500000, 10000000);

    player.teamId = pickingTeam.id;
    player.acquiredVia = { type: "SECONDARY_DRAFT", date: context.currentDate || null, fromTeamId: formerTeam.id };
    player.teamSinceYear = year;

    if (player.status === "MILITARY") {
      if (!Array.isArray(pickingTeam.militaryList)) pickingTeam.militaryList = [];
      pickingTeam.militaryList.push(player);
    } else if (pickingTeam.roster1G.length < entryRegLimit(pickingTeam) && round === 1) {
      player.status = "1GUN";
      pickingTeam.roster1G.push(player);
    } else if (pickingTeam.roster2G.length < 30) {
      player.status = "2GUN";
      pickingTeam.roster2G.push(player);
    } else {
      player.status = "YUKSEONG";
      pickingTeam.rosterDev.push(player);
    }

    if (typeof player.updateScoutingReport === "function") {
      player.updateScoutingReport(context.scoutLevel || 1, pickingTeam.id === context.userTeamId);
    }

    if (round <= 2) {
      player.secondaryDraftObligation = {
        year,
        round,
        originTeamId: formerTeam.id,
        pickingTeamId: pickingTeam.id,
        transferFee: fee,
        requiredDays: round === 1 ? 50 : 30,
        registeredDays: 0,
        ilDays: 0,
        deadlineYear: year + 2,
        fulfilled: false
      };
    }

    return {
      year,
      round,
      transferFeeManwon: fee,
      transferFeeEok: +(fee / 10000).toFixed(1),
      fromTeamId: formerTeam.id,
      fromTeamName: formerTeam.name,
      toTeamId: pickingTeam.id,
      toTeamName: pickingTeam.name,
      playerId: player.id,
      playerName: player.name,
      pos: player.pos,
      age: player.age,
      ovr: player.getTrueOvr(),
      potential: player.potential,
      summary: `${round}R: ${pickingTeam.name}, ${formerTeam.name} ${player.name}(${player.pos}/${player.age}세) 지명 (양도금 ${(fee / 10000).toFixed(1)}억)`
    };
  }

  function finalizeSecondaryDraftLive(context) {
    const live = context && context.secondaryDraftLive;
    if (!live) return null;
    const year = live.year || context.currentYear || 2025;
    live.phase = "DONE";
    const picks = Array.isArray(live.picks) ? live.picks : [];
    const report = {
      year,
      totalTransferred: picks.length,
      totalSelected: picks.length,
      picks,
      passes: Array.isArray(live.passes) ? live.passes : [],
      userAcquired: picks.filter((pk) => pk.toTeamId === context.userTeamId),
      userLost: picks.filter((pk) => pk.fromTeamId === context.userTeamId),
      summary: `[${year} KBO 2차 드래프트 완료] 35인 보호명단 외 총 ${picks.length}명 이적 완료!`
    };
    if (!Array.isArray(context.biennialDraftHistory)) context.biennialDraftHistory = [];
    context.biennialDraftHistory = context.biennialDraftHistory.filter((h) => Number(h.year) !== Number(year));
    context.biennialDraftHistory.push(report);

    const audit = ensureAuditMetrics(context);
    if (audit) audit.secondaryDraftFiredCount = (audit.secondaryDraftFiredCount || 0) + 1;
    context.pendingEvents.push({
      id: `SECONDARY_DRAFT_${year}`,
      type: "BIENNIAL_SECONDARY_DRAFT",
      year,
      totalTransferred: picks.length,
      resolved: true
    });
    return report;
  }

  /**
   * 2차 드래프트 순번제 워룸 개시 (직전 순위 역순 10위→1위 · 1~3R + 하위 3팀 4R 추가 2명)
   */
  function startSecondaryDraftLive(context, options = {}) {
    if (!context || !Array.isArray(context.kboTeams)) {
      return { ok: false, reason: "유효한 컨텍스트가 없습니다." };
    }
    const year = context.currentYear || 2025;
    if (!isBiennialDraftYear(year) && !options.forceRun) {
      return { ok: false, reason: `${year}년은 2차 드래프트 개최 연도가 아닙니다.` };
    }
    if (
      Array.isArray(context.biennialDraftHistory) &&
      context.biennialDraftHistory.some((h) => Number(h.year) === Number(year)) &&
      !options.forceRun
    ) {
      return {
        ok: true,
        alreadyDone: true,
        report: context.biennialDraftHistory.find((h) => Number(h.year) === Number(year))
      };
    }
    if (
      !options.bypassScheduleCheck &&
      typeof globalThis !== "undefined" &&
      globalThis.KBO_GM &&
      globalThis.KBO_GM.Setup &&
      typeof globalThis.KBO_GM.Setup.canPickSecondaryDraftNow === "function"
    ) {
      const gate = globalThis.KBO_GM.Setup.canPickSecondaryDraftNow(context.currentDate, context);
      if (!gate.allowed) {
        return { ok: false, reason: gate.reason || "아직 2차 드래프트 본 지명 기간이 아닙니다." };
      }
    }

    if (
      context.secondaryDraftLive &&
      context.secondaryDraftLive.phase === "LIVE" &&
      Number(context.secondaryDraftLive.year) === Number(year)
    ) {
      return { ok: true, status: getSecondaryDraftLiveStatus(context) };
    }

    if (Number(context.secondaryDraftProtectLockedYear) !== Number(year)) {
      lockSecondaryDraftProtection(context);
    }

    // 10개 구단 35인 보호/노출 풀 ID 스냅샷 고정 (세이브 직렬화 호환)
    const exposedByTeam = {};
    const teamLostCount = {};
    context.kboTeams.forEach((team) => {
      const prot = buildTeam35ManProtection(context, team);
      exposedByTeam[team.id] = (prot.exposedPool || []).map((p) => p.id);
      teamLostCount[team.id] = 0;
    });

    const standings =
      Array.isArray(context.standings) && context.standings.length === 10
        ? context.standings.slice().sort((a, b) => b.rank - a.rank)
        : context.kboTeams.slice().reverse().map((t, idx) => ({ rank: 10 - idx, teamId: t.id }));
    const orderTeamIds = standings.map((s) => s.teamId);

    const slots = [];
    let overall = 0;
    for (let round = 1; round <= 3; round++) {
      const fee = SECONDARY_DRAFT_FEES[round] || 20000;
      orderTeamIds.forEach((tid, idx) => {
        overall += 1;
        slots.push({ overall, round, pickInRound: idx + 1, teamId: tid, fee, isExtra4R: false });
      });
    }
    // KBO 2025 규정: 하위 3개 구단 4라운드 추가 지명 최대 2명 (양도금 1억)
    const extraFee = SECONDARY_DRAFT_FEES.EXTRA || 10000;
    for (let extraPick = 1; extraPick <= 2; extraPick++) {
      orderTeamIds.slice(0, 3).forEach((tid, idx) => {
        overall += 1;
        slots.push({
          overall,
          round: 4,
          pickInRound: (extraPick - 1) * 3 + idx + 1,
          teamId: tid,
          fee: extraFee,
          isExtra4R: true
        });
      });
    }

    context.secondaryDraftLive = {
      year,
      phase: "LIVE",
      orderTeamIds,
      slots,
      cursor: 0,
      exposedByTeam,
      teamLostCount,
      picks: [],
      passes: [],
      log: [`[${year} KBO 2차 드래프트 본 지명 개막] 10개 구단 35인 보호명단 확정 완료 — 직전 순위 역순으로 1라운드 지명을 시작합니다.`]
    };

    return { ok: true, status: getSecondaryDraftLiveStatus(context) };
  }

  function resolveLiveSecondaryTargets(context, live, pickingTeamId) {
    const targets = [];
    if (!live || !live.exposedByTeam) return targets;
    context.kboTeams.forEach((otherTeam) => {
      if (otherTeam.id === pickingTeamId) return;
      if ((live.teamLostCount[otherTeam.id] || 0) >= 4) return;
      const ids = live.exposedByTeam[otherTeam.id] || [];
      if (!ids.length) return;
      const map = new Map([...otherTeam.getAllPlayers(), ...(otherTeam.militaryList || [])].map((p) => [p.id, p]));
      ids.forEach((pid) => {
        const pl = map.get(pid);
        if (pl) {
          targets.push({
            player: pl,
            formerTeam: otherTeam,
            formerTeamId: otherTeam.id,
            formerTeamName: otherTeam.name,
            evalScore: scoreSecondaryDraftCandidate(pl)
          });
        }
      });
    });
    targets.sort((a, b) => b.evalScore - a.evalScore);
    return targets;
  }

  function getSecondaryDraftLiveStatus(context) {
    const live = context && context.secondaryDraftLive;
    if (!live) return null;
    const slot = live.slots[live.cursor] || null;
    const curTeam = slot ? context.getTeam(slot.teamId) : null;
    const userTeam = context.getUserTeam();
    const isUserTurn = Boolean(live.phase === "LIVE" && slot && slot.teamId === context.userTeamId);
    const availableTargets =
      live.phase === "LIVE" && slot
        ? resolveLiveSecondaryTargets(context, live, isUserTurn ? context.userTeamId : context.userTeamId)
        : [];
    const userAvailBudget = userTeam ? userTeam.getAvailableBudget() : 0;
    const canAfford = Boolean(slot && userAvailBudget - slot.fee >= 0);

    return {
      year: live.year,
      phase: live.phase,
      cursor: live.cursor,
      totalSlots: live.slots.length,
      currentSlot: slot
        ? { ...slot, teamName: curTeam ? curTeam.name : slot.teamId }
        : null,
      isUserTurn,
      canAfford,
      userAvailBudget,
      orderTeamIds: live.orderTeamIds,
      teamLostCount: live.teamLostCount,
      picks: live.picks,
      passes: live.passes,
      log: live.log,
      availableTargets
    };
  }

  /**
   * 2차 드래프트 순번 1스텝 진행 (AI 1팀 지명/패스, 또는 유저 차례 처리)
   */
  function stepSecondaryDraftPick(context, userAction = null) {
    const live = context && context.secondaryDraftLive;
    if (!live || live.phase !== "LIVE") {
      return { ok: false, reason: "진행 중인 2차 드래프트가 없습니다." };
    }
    const slot = live.slots[live.cursor];
    if (!slot) {
      const report = finalizeSecondaryDraftLive(context);
      return { ok: true, done: true, report, status: getSecondaryDraftLiveStatus(context) };
    }

    const pickingTeam = context.getTeam(slot.teamId);
    const isUser = slot.teamId === context.userTeamId;
    if (!pickingTeam) {
      live.cursor += 1;
      if (live.cursor >= live.slots.length) {
        const report = finalizeSecondaryDraftLive(context);
        return { ok: true, done: true, report, status: getSecondaryDraftLiveStatus(context) };
      }
      return { ok: true, done: false, status: getSecondaryDraftLiveStatus(context) };
    }

    const targets = resolveLiveSecondaryTargets(context, live, pickingTeam.id);
    const availBudget = pickingTeam.getAvailableBudget();
    const canAfford = availBudget - slot.fee >= 0;

    if (isUser && !userAction) {
      return { ok: true, awaitingUser: true, done: false, status: getSecondaryDraftLiveStatus(context) };
    }

    let actionType = "PICK";
    let chosen = null;

    if (isUser) {
      const act = String(userAction.action || "PICK").toUpperCase();
      if (act === "PASS") {
        actionType = "PASS";
      } else if (act === "AUTO") {
        if (!canAfford || targets.length === 0) {
          actionType = "PASS";
        } else {
          chosen = targets[0];
        }
      } else {
        if (!canAfford) {
          return {
            ok: false,
            reason: `여유 예산(${(availBudget / 10000).toFixed(1)}억)이 ${slot.round}R 양도금(${(slot.fee / 10000).toFixed(1)}억)보다 부족합니다. 이번 라운드를 패스하세요.`
          };
        }
        chosen = targets.find((t) => t.player.id === userAction.playerId);
        if (!chosen) {
          return { ok: false, reason: "선택한 선수는 이미 지명되었거나 소속 구단 피지명 한도(4명)에 도달했습니다." };
        }
      }
    } else {
      // AI 지명 판단: 예산 부족·후보 없음·하위 라운드 저가치 시 패스
      const minScore = slot.round === 1 ? 0 : slot.round === 2 ? 52 : slot.round === 3 ? 58 : 60;
      if (!canAfford || targets.length === 0 || targets[0].evalScore < minScore) {
        actionType = "PASS";
      } else {
        chosen = targets[0];
      }
    }

    let eventItem = null;
    if (actionType === "PASS" || !chosen) {
      const reason = !canAfford ? "여유 예산 부족" : targets.length === 0 ? "지명 가능 후보 없음" : "지명 포기(패스)";
      eventItem = {
        type: "PASS",
        round: slot.round,
        overall: slot.overall,
        teamId: pickingTeam.id,
        teamName: pickingTeam.name,
        reason,
        summary: `${slot.round}R #${slot.overall}: ${pickingTeam.name} 패스 (${reason})`
      };
      live.passes.push(eventItem);
      live.log.unshift(eventItem.summary);
    } else {
      const { player, formerTeam } = chosen;
      live.exposedByTeam[formerTeam.id] = (live.exposedByTeam[formerTeam.id] || []).filter((id) => id !== player.id);
      live.teamLostCount[formerTeam.id] = (live.teamLostCount[formerTeam.id] || 0) + 1;
      const pickRec = applySecondaryDraftTransfer(context, pickingTeam, formerTeam, player, slot.round, slot.fee, live.year);
      pickRec.overall = slot.overall;
      live.picks.push(pickRec);
      live.log.unshift(`#${slot.overall} ${pickRec.summary}`);
      eventItem = { type: "PICK", ...pickRec };
    }

    live.cursor += 1;
    if (live.cursor >= live.slots.length) {
      const report = finalizeSecondaryDraftLive(context);
      return { ok: true, done: true, event: eventItem, report, status: getSecondaryDraftLiveStatus(context) };
    }
    return { ok: true, done: false, event: eventItem, status: getSecondaryDraftLiveStatus(context) };
  }

  /**
   * 2차 드래프트 남은 순번·라운드 전체 자동 완료
   */
  function finishSecondaryDraftAuto(context) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    if (!context.secondaryDraftLive || context.secondaryDraftLive.phase !== "LIVE") {
      const started = startSecondaryDraftLive(context, { bypassScheduleCheck: true });
      if (!started.ok) return started;
      if (started.alreadyDone) return { ok: true, alreadyDone: true, report: started.report, summary: started.report.summary };
    }
    const maxSteps = (context.secondaryDraftLive.slots ? context.secondaryDraftLive.slots.length : 40) + 5;
    let lastRes = null;
    for (let i = 0; i < maxSteps; i++) {
      if (context.secondaryDraftLive.phase !== "LIVE") break;
      lastRes = stepSecondaryDraftPick(context, { action: "AUTO" });
      if (!lastRes.ok || lastRes.done) break;
    }
    const report =
      (lastRes && lastRes.report) ||
      (context.biennialDraftHistory || []).find((h) => Number(h.year) === Number(context.currentYear));
    return {
      ok: true,
      report,
      summary: report ? report.summary : "2차 드래프트 완료"
    };
  }

  /**
   * [규정] 2차 드래프트 지명 선수의 1군 의무등록일수를 주간 누적하고, 2년 기한 도과 시 미이행을 정산한다.
   * - 1군 엔트리(status 1GUN) 주 7일 누적 · 부상/재활 기간은 최대 30일까지 대체 인정
   * - 미이행 시 원소속구단 복귀(정원 여유 없으면 FA 공시) · 다른 구단으로 이적했다면 현재 소속 구단이 의무를 승계한다
   * - [규약 개정 2025.03] 최종 미이행 시 양도금 반환: 원소속 구단 → 최초 지명 구단 (지명 당시 이체의 역방향)
   */
  // [규약] FA 자격 1군 등록일수 주간 누적 — 1군 무부상 +7 · IL/재활 등재 +7(IL 소급 최대 30일, 시즌 말 processSalaryRenewals에서 145일 게이트)
  function accumulateFAServiceDays(context) {
    if (!context || !Array.isArray(context.kboTeams)) return;
    // [규약] 정규시즌(3/22~9/30) 등록일수만 인정 — 포스트시즌·스토브리그 등록은 FA 자격 소급 대상이 아니다
    const md = String(context.currentDate || "").slice(5, 10);
    if (!(md >= "03-22" && md <= "09-30")) return;
    context.kboTeams.forEach((team) => {
      team.getAllPlayers().forEach((p) => {
        const injured = p.injury && p.injury.active;
        if (p.status === "1GUN" && !injured) {
          p.serviceDaysThisYear = (p.serviceDaysThisYear || 0) + 7;
        } else if (!p.inRehab && injured && p.status === "1GUN") {
          // [규약] IL(부상자명단)은 1군 등록 선수의 제도 — 2군 부상·치료·재활 명단은 FA 등록일수 소급 대상이 아니다.
          //  IL 등재 시에는 등재 시점에 선택 기간만큼 일괄 인정(registerInjuredList).
          // [수정·감사] 시즌 IL 한도(30일)로 캡 — 기존엔 무캡 적립이라 방치 시 잔여가 음수로 표시되며
          //  UI는 버튼을 계속 노출하고 판정은 전부 거부하는 모순 상태가 됐다.
          p.ilDaysThisSeason = Math.min(30, (p.ilDaysThisSeason || 0) + 7);
        }
      });
    });
  }

  function processSecondaryDraftObligations(context) {
    if (!context || !Array.isArray(context.kboTeams)) return { accrued: 0, returned: 0 };
    const year = context.currentYear || 2025;
    let accrued = 0;
    const unmet = [];

    context.kboTeams.forEach((team) => {
      team.getAllPlayers().forEach((p) => {
        const ob = p.secondaryDraftObligation;
        if (!ob || ob.fulfilled) return;
        if (p.status === "1GUN") ob.registeredDays += 7;
        else if (p.status === "REHAB" || (p.injury && p.injury.active)) ob.ilDays = Math.min(30, ob.ilDays + 7);
        accrued += 1;
        if (ob.registeredDays + Math.min(30, ob.ilDays) >= ob.requiredDays) {
          ob.fulfilled = true;
        } else if (year >= ob.deadlineYear) {
          unmet.push({ player: p, obligation: ob, fromTeam: team });
        }
      });
    });

    unmet.forEach(({ player, obligation, fromTeam }) => {
      const origin = context.getTeam(obligation.originTeamId);
      ["roster1G", "roster2G", "rosterDev"].forEach((rk) => {
        if (Array.isArray(fromTeam[rk])) fromTeam[rk] = fromTeam[rk].filter((x) => x.id !== player.id);
      });
      obligation.fulfilled = true;
      // [규약 개정 2025.03] 최종 이행 실패 → 양도금 반환 절차는 '최초 지명 구단'과 '원소속 구단' 간 이행:
      // 원소속 구단이 드래프트 당시 받은 양도금을 최초 지명 구단에 되돌린다 (복귀·FA 전환 모두).
      const firstPicker = context.getTeam(obligation.pickingTeamId);
      const refund = Math.round((Number(obligation.transferFee) || 0) * 0.5); // [규약·계획서 P3] 미충족 시 양도금 50% 반환
      if (origin && firstPicker && refund > 0) {
        origin.budget = clamp((origin.budget || 3000000) - refund, -7500000, 10000000);
        firstPicker.budget = clamp((firstPicker.budget || 3000000) + refund, -7500000, 10000000);
      }
      const credit = obligation.registeredDays + Math.min(30, obligation.ilDays);
      if (origin && origin.roster2G.length < 30) {
        player.teamId = origin.id;
        player.status = "2GUN";
        origin.roster2G.push(player);
      } else if (origin && origin.roster1G.length < entryRegLimit(origin)) {
        player.teamId = origin.id;
        player.status = "1GUN";
        origin.roster1G.push(player);
      } else {
        player.teamId = null;
        player.status = "FA";
        if (Array.isArray(context.faPool)) context.faPool.push(player);
      }
      if (Array.isArray(context.pendingEvents)) {
        context.pendingEvents.push({
          id: `SEC_DRAFT_OBLIGATION_${player.id}_${year}`,
          type: "SECONDARY_DRAFT_OBLIGATION_UNMET",
          year,
          playerId: player.id,
          playerName: player.name,
          message: `[2차 드래프트 의무등록 미이행] ${player.name} 선수가 ${obligation.requiredDays}일 1군 등록 의무(이행 ${credit}일)를 2년 안에 채우지 못해 원소속구단으로 복귀했습니다.`
        });
      }
      // [보고서 §3.3] 프런트가 데려온 지명 선수를 1군에 기용하지 않아 의무등록이 미이행되면,
      // 윈나우 성향 감독(유저 구단)이 1군 기용 약속 불이행으로 갈등 — 신임 -8·언론 유출 확률 +10%p.
      if (fromTeam && fromTeam.id === context.userTeamId) {
        const mgrStyle = (fromTeam.coachingStaff && fromTeam.coachingStaff.manager && fromTeam.coachingStaff.manager.style) || "";
        if (String(mgrStyle).includes("윈나우")) {
          const st = ensureManagerConflictState(fromTeam);
          if (st) {
            st.managerTrust = clamp(Math.round(st.managerTrust - 8), 0, 100);
            st.conflictGauge = clamp(100 - st.managerTrust, 0, 100);
            st.mediaLeakProb = +clamp((st.mediaLeakProb || 0.05) + 0.1, 0, 0.98).toFixed(2);
            st.conflictLogs.unshift({
              date: context.currentDate || `${year}-11-30`,
              summary: `[의무등록 미이행] ${player.name} 원소속 복귀 — 윈나우 성향 감독이 1군 기용 약속 불이행으로 프런트 불신 표명 (감독 신임 -8 · 언론 유출 +10%p)`
            });
          }
        }
      }
    });

    return { accrued, returned: unmet.length };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 3. [MILITARY_SERVICE] 상무 피닉스 야구단 병역 보류 시스템
   *    - 만 19~26세 미필 국내 선수를 12월(또는 수동) 상무 피닉스(복무 18개월 = 540일)에 입대
   *    - 입대 시 status = "MILITARY", team.militaryList로 분리하여 1·2군 정원 및 페이롤 제외
   *    - 복무 중 매주 퓨처스리그 실전 성장 적용 후 만기 전역 시 2군/1군 복귀
   *    - 만 27세 이상 미필 주전 선수는 시즌 중 강제 입대 리스크 발생
   * ═══════════════════════════════════════════════════════════════════════ */
  const SANGMU_SERVICE_DAYS = 540; // 18개월 (약 540일)
  const SANGMU_MAX_PER_TEAM = 4; // 구단당 상무 동시 복무 한도

  /**
   * 게임 시작 시 국내 선수 병역 상태 초기 배정
   * - 만 25세 이상: 전원 군필(COMPLETED)
   * - 만 21~24세: 나이가 많을수록 군필 비중이 높도록 무작위 (21세 20% · 22세 40% · 23세 60% · 24세 80%)
   * - 만 20세 이하: 미필(UNFULFILLED)
   */
  function assignInitialMilitaryStatus(context, rng = Math.random) {
    if (!context || !Array.isArray(context.kboTeams)) return { completed: 0, unfulfilled: 0 };
    let completed = 0;
    let unfulfilled = 0;
    context.kboTeams.forEach((team) => {
      team.getAllPlayers().forEach((p) => {
        if (p.nationality && p.nationality !== "KOR") {
          p.militaryStatus = "EXEMPT";
          return;
        }
        // [2026 실명 선수] 사전에 실제 병역 상태(면제·군필·미필)가 시드된 선수는 덮어쓰지 않는다
        if (p._milSeeded2026 && p.militaryStatus) {
          if (p.militaryStatus === "UNFULFILLED") unfulfilled += 1;
          else completed += 1;
          return;
        }
        let done;
        if (p.age >= 25) done = true;
        else if (p.age >= 21) done = rng() < (p.age - 20) * 0.2;
        else done = false;
        p.militaryStatus = done ? "COMPLETED" : "UNFULFILLED";
        if (done) completed += 1;
        else unfulfilled += 1;
      });
    });
    return { completed, unfulfilled };
  }

  /**
   * 선수 병역 상태 초기화/보정 헬퍼
   */
  function ensurePlayerMilitaryStatus(player) {
    if (!player) return "EXEMPT";
    if (player.nationality && player.nationality !== "KOR") {
      player.militaryStatus = "EXEMPT";
      return player.militaryStatus;
    }
    if (player.status === "MILITARY") {
      player.militaryStatus = "SERVING";
      return player.militaryStatus;
    }
    if (!player.militaryStatus) {
      // 만 27세 이상이거나 철인 특성 보유 베테랑은 군필/면제로 초기화, 19~26세 젊은 선수는 미필(UNFULFILLED) 비중 부여
      player.militaryStatus = player.age >= 27 ? "COMPLETED" : "UNFULFILLED";
    }
    return player.militaryStatus;
  }

  /**
   * 특정 구단의 상무 입대 가능 미필 선수(19~26세) 목록 조회
   */
  function getEligibleSangmuCandidates(team) {
    if (!team) return [];
    return team
      .getAllPlayers()
      .filter((p) => {
        ensurePlayerMilitaryStatus(p);
        return (
          p.nationality === "KOR" &&
          p.militaryStatus === "UNFULFILLED" &&
          p.age >= 19 &&
          p.age <= 26
        );
      })
      .sort((a, b) => (b.potential || 70) - (a.potential || 70));
  }

  /**
   * 상무 피닉스 야구단 입대 처리 (18개월 = 540일 보류 명단 편입)
   */
  function enlistPlayerToSangmu(context, teamId, playerId, options = {}) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };

    if (!Array.isArray(team.militaryList)) team.militaryList = [];
    // [위생·감사6] 상무 정원(4명)은 강제 입대(6/1 미필 27세+)에도 적용 — 신규 타임라인(2024-11 시작)에서
    //  12/10 정기 + 6/1 강제가 누적돼 상한 초과 명단이 생겼다(무결성 실측 5명). 정원 초과분은 다음 기회에 입대.
    if (team.militaryList.length >= SANGMU_MAX_PER_TEAM) {
      return {
        ok: false,
        reason: `구단당 상무 피닉스 동시 복무 인원 한도(최대 ${SANGMU_MAX_PER_TEAM}명)가 가득 찼습니다.${
          options.forced ? " 강제 입대 대상이었으나 정원이 차 다음 기회에 입대합니다." : ""
        }`
      };
    }

    const player = team.getAllPlayers().find((p) => p.id === playerId);
    if (!player) return { ok: false, reason: "선수를 로스터에서 찾을 수 없습니다." };
    if (player.nationality && player.nationality !== "KOR") {
      return { ok: false, reason: "외국인 선수는 병역 의무 대상이 아닙니다." };
    }

    ensurePlayerMilitaryStatus(player);
    if (player.militaryStatus === "COMPLETED" || player.militaryStatus === "EXEMPT") {
      return { ok: false, reason: "이미 병역을 필했거나 면제된 선수입니다." };
    }

    // [수정] 비강제(자발) 입대는 만 19~26세만 — 27세 이상 미필은 매년 6/1 강제 입대 경로(forced) 전용.
    //  기존엔 나이 검증이 없어 UI 경로로 27세+ 선수가 정상 입대처럼 상무에 들어갈 수 있었다.
    if (!options.forced && (player.age < 19 || player.age > 26)) {
      return {
        ok: false,
        reason: `상무 입대는 만 19~26세만 가능합니다 (현재 ${player.age}세). 만 27세 이상 미필은 6월 1일 강제 입대 대상입니다.`
      };
    }

    // 1군 최소 인원(20명) 보호를 위해 필요 시 2군에서 1명 자동 콜업
    if (player.status === "1GUN" && team.roster1G.length <= 21 && team.roster2G.length > 0) {
      const replacement = team.roster2G
        .slice()
        .sort((a, b) => b.getTrueOvr() - a.getTrueOvr())[0];
      if (replacement) {
        team.roster2G = team.roster2G.filter((p) => p.id !== replacement.id);
        replacement.status = "1GUN";
        team.roster1G.push(replacement);
      }
    }

    // 1군/2군/육성군 엔트리에서 제외 후 군 보류 명단(militaryList)으로 이동
    team.roster1G = team.roster1G.filter((p) => p.id !== player.id);
    team.roster2G = team.roster2G.filter((p) => p.id !== player.id);
    team.rosterDev = team.rosterDev.filter((p) => p.id !== player.id);

    player.status = "MILITARY";
    player.militaryStatus = "SERVING";
    player.militaryDaysLeft = options.serviceDays || SANGMU_SERVICE_DAYS;
    player.militaryAllowanceMonthsLeft = 10; // [규약 제62조 ④] 군보류수당 — 연봉 25%(월 최대 1,200만원) 10개월 지급
    player.enlistedDate = context.currentDate || `${context.currentYear}-12-01`;
    // [수정·감사6] 입대 시 IL·재활 상태 정리 — 복무 중 상태 시계가 멈춰 전역 후에도 유령 IL 배지가 남고
    //  IL 재등재가 "부상 중인 선수만" 사유 불일치로 막혔다.
    delete player.ilActive;
    delete player.ilType;
    delete player.ilStartDate;
    delete player.ilRequiredDays;
    delete player.ilExtensionUsed;
    delete player.inRehab;
    delete player.rehabStartDate;
    delete player.trainingFocus; // [수정·감사7] 훈련 집중 코스 잔존 — 전역 후에도 1.25배가 남던 것(S21-5 B2)
    // [복잡도 2차-13] prevRosterStatus·isForcedEnlistment 쓰기 제거 — 전 저장소 읽기 0회(죽은 상태, 세이브 필드 축소)

    team.militaryList.push(player);

    const audit = ensureAuditMetrics(context);
    if (audit) {
      audit.militaryEnlistedCount = (audit.militaryEnlistedCount || 0) + 1;
    }

    return {
      ok: true,
      player,
      summary: `[상무 피닉스 입대] ${team.name} ${player.name}(${player.pos} · ${player.age}세) ${
        options.forced ? "만 27세 미필 강제 입대" : "국군체육부대(상무) 입대"
      } (복무 18개월 · 정원/페이롤 제외)`
    };
  }

  /**
   * 일일/주간 상무 복무 일수 차감, 복무 중 성장(퓨처스 TP 및 능력치 상승), 만기 전역 복귀 및 27세 미필 강제입대 체크
   */
  function processDailyMilitaryService(context, days = 1, rng = Math.random) {
    if (!context || !Array.isArray(context.kboTeams)) return { discharges: [], forcedEnlistments: [] };
    const audit = ensureAuditMetrics(context);
    const discharges = [];
    const forcedEnlistments = [];

    context.kboTeams.forEach((team) => {
      if (!Array.isArray(team.militaryList)) team.militaryList = [];

      const remainingMilitary = [];
      team.militaryList.forEach((mp) => {
        const prevDays = mp.militaryDaysLeft ?? SANGMU_SERVICE_DAYS;
        mp.militaryDaysLeft = Math.max(0, prevDays - days);

        // 상무 퓨처스리그 복무 중 주간/월간 TP 및 능력치 성장 누적
        const prevMilestone = Math.floor(prevDays / 42);
        const curMilestone = Math.floor(mp.militaryDaysLeft / 42);
        if (mp.militaryDaysLeft > 0 && curMilestone < prevMilestone) {
          const keys =
            mp.type === "pitcher"
              ? ["control", "stuff", "velo", "stamina", "movement"]
              : ["contact", "power", "eye", "defense", "speed"];
          const chosenKey = pick(keys, rng);
          if (!mp.tp) mp.tp = {};
          mp.tp[chosenKey] = (mp.tp[chosenKey] || 0) + 18;
          if (mp.st && mp.st[chosenKey] < Math.min(105, (mp.potential || 80) + 2)) {
            mp.st[chosenKey] = clamp(mp.st[chosenKey] + 1, 20, 110);
            mp.lastGrowthNote = `[상무 피닉스 복무 성장] ${(KBO_GM && KBO_GM.LABEL && KBO_GM.LABEL[chosenKey]) || chosenKey} +1`;
          }
        }

        if (mp.militaryDaysLeft <= 0) {
          // 만기 전역! 군필(COMPLETED) 전환 및 로스터 복귀 (1군 여유 시 1군, 아니면 2군/육성군)
          mp.militaryStatus = "COMPLETED";
          mp.militaryDaysLeft = 0;
          // [복잡도 2차-13] isForcedEnlistment·militaryDischargedDate 쓰기 제거 — 읽기 0회(죽은 상태)
          // [규약] PS 출장 자격 예외 — 7/31 이후 군제대 선수는 출장 명단에 추가한다.
          if (Array.isArray(team.postseasonEligibleIds) && !team.postseasonEligibleIds.includes(mp.id)) {
            team.postseasonEligibleIds.push(mp.id);
          }

          // [수정·감사] 전역 시 원 부상은 복무(540일) 중 치유된 것으로 정리 — 기존엔 입대 전 부상이 그대로 붙어 복귀했다
          if (mp.injury && mp.injury.active) {
            mp.injury = { active: false, name: null, part: null, label: null, weeksLeft: 0, daysLeft: 0, major: false };
          }
          // [수정·감사6] 전역 시 IL·재활 상태 정리 — 구세이브의 유령 IL(ilActive 잔존)도 복귀 시 해소
          delete mp.ilActive;
          delete mp.ilType;
          delete mp.ilStartDate;
          delete mp.ilRequiredDays;
          delete mp.inRehab;
          delete mp.rehabStartDate;
          delete mp.ilExtensionUsed; // [감사7] 입대 정리와 대칭 — 잔존해도 무해하지만 비대칭 해소
          // [수정·감사] 정원 판정을 IL 제외 카운트로 통일(다른 배치 경로와 동일 기준) — 기존 원시 카운트라 자리가 있어도 육성군 강등됐다
          if (team.roster1G.length < entryRegLimit(team) && mp.getTrueOvr() >= 72) {
            mp.status = "1GUN";
            team.roster1G.push(mp);
          } else if (team.roster2G.filter((x) => !x.ilActive).length < 30) {
            mp.status = "2GUN";
            team.roster2G.push(mp);
          } else {
            mp.status = "YUKSEONG";
            team.rosterDev.push(mp);
          }

          if (typeof mp.updateScoutingReport === "function") {
            mp.updateScoutingReport(context.scoutLevel || 1, team.id === context.userTeamId, rng);
          }

          if (audit) {
            audit.militaryReturnsCount = (audit.militaryReturnsCount || 0) + 1;
          }
          context.pendingEvents.push({
            id: `SANGMU_RETURN_${context.currentYear}_${mp.id}`,
            type: "SANGMU_DISCHARGE",
            year: context.currentYear,
            teamId: team.id,
            playerId: mp.id,
            playerName: mp.name,
            assignedStatus: mp.status,
            resolved: true
          });

          discharges.push({
            teamId: team.id,
            teamName: team.name,
            playerId: mp.id,
            playerName: mp.name,
            pos: mp.pos,
            age: mp.age,
            trueOvr: mp.getTrueOvr(),
            assignedStatus: mp.status,
            message: `[상무 전역 복귀] ${team.name} ${mp.name}(${mp.pos}, OVR ${mp.getTrueOvr()}) 18개월 복무 만료 후 ${mp.status} 복귀!`
          });
        } else {
          remainingMilitary.push(mp);
        }
      });

      team.militaryList = remainingMilitary;
    });

    // 매년 6월 1일 시점에 만 27세 이상 미필(UNFULFILLED) 선수 강제 입대 리스크 체크
    // [수정·감사6] 연 단위 멱등 가드 — 직호출(날짜 미전진) 시 같은 6/1에 반복 롤(12월 경로와 대칭화)
    if (context.currentDate && context.currentDate.endsWith("-06-01") && context._lastForcedEnlistYear !== (context.currentYear || 2025)) {
      context._lastForcedEnlistYear = context.currentYear || 2025;
      context.kboTeams.forEach((team) => {
        const overduePlayers = team
          .getAllPlayers()
          .filter((p) => {
            ensurePlayerMilitaryStatus(p);
            return p.nationality === "KOR" && p.militaryStatus === "UNFULFILLED" && p.age >= 27;
          });

        if (overduePlayers.length > 0 && rng() < 0.35) {
          const target = overduePlayers[0];
          const res = enlistPlayerToSangmu(context, team.id, target.id, { forced: true });
          if (res.ok) {
            forcedEnlistments.push({
              teamId: team.id,
              teamName: team.name,
              playerId: target.id,
              playerName: target.name,
              pos: target.pos,
              age: target.age,
              message: res.summary
            });
          }
        }
      });
    }

    return {
      discharges,
      forcedEnlistments
    };
  }

  /**
   * 매년 12월 10일 전 구단 미필 유망주(19~26세) 상무 피닉스 정기 입대 자동 처리
   */
  function autoManageDecemberSangmuEnlistment(context, rng = Math.random) {
    if (!context || !Array.isArray(context.kboTeams)) return [];
    // [수정·감사] 연 단위 멱등 가드 — 같은 해 재호출(일간 12/10 + 주간 32주차 등 경로 중복) 시 구단당 2명씩 추가 입대하던 문제.
    if (context._lastDecEnlistYear === (context.currentYear || 2025)) return [];
    context._lastDecEnlistYear = context.currentYear || 2025;
    const enlistedLogs = [];

    context.kboTeams.forEach((team) => {
      // 유저 구단의 입대는 단장이 직접 결정한다 (자동 입대 대상에서 제외)
      if (team.id === context.userTeamId) return;
      if (!Array.isArray(team.militaryList)) team.militaryList = [];
      if (team.militaryList.length >= SANGMU_MAX_PER_TEAM) return;

      // 2군/육성군 소속 미필 유망주 또는 25~26세 미필 선수를 우선 상무에 입대시켜 병역 리스크 해소
      const candidates = getEligibleSangmuCandidates(team).filter(
        (p) => p.status !== "1GUN" || p.age >= 25
      );
      const toEnlist = candidates.slice(0, Math.min(2, SANGMU_MAX_PER_TEAM - team.militaryList.length));
      toEnlist.forEach((cand) => {
        const res = enlistPlayerToSangmu(context, team.id, cand.id);
        if (res.ok) {
          enlistedLogs.push({
            teamId: team.id,
            teamName: team.name,
            playerId: cand.id,
            playerName: cand.name,
            pos: cand.pos,
            age: cand.age,
            summary: res.summary
          });
        }
      });
    });

    return enlistedLogs;
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 4. [FACILITY_INVEST] 구단 인프라 & R&D 4대 시설 투자 (Lv.1 ~ Lv.5)
   *    - rehabCenter (스포츠 사이언스 & 재활 센터): 부상 확률 -5%~-25% 감소, 회복 기간 단축
   *    - biomechLab  (2군 바이오메카닉스 랩): 2군/육성군 주간 TP +10%~+40% 가속, 구속 교정 확률 상승
   *    - scoutHq     (데이터 분석 & 스카우트 본부): context.scoutLevel 영구 상승 및 파견 스카우트 확장
   *    - stadium     (구장 증설 & 현대화) [§3-14]: 수용인원 +4%~+16% · 관중 만족도 상승 — 입장수입에 직접 반영
   * ═══════════════════════════════════════════════════════════════════════ */
  const FACILITY_SPECS = {
    rehabCenter: {
      key: "rehabCenter",
      name: "스포츠 사이언스 & 재활 센터",
      desc: "첨단 크라이오테라피 및 피로 관리로 부상 확률을 낮추고 재활 기간을 단축합니다", // [복잡도 1차] desc 범위 수치 제거 — 정확한 값은 Lv 밴드 단일 출처(계수 기반)
      costsByNextLevel: { 2: 80000, 3: 140000, 4: 220000, 5: 320000 }, // 8억, 14억, 22억, 32억
      injuryRiskMultiplier: { 1: 1.0, 2: 0.92, 3: 0.85, 4: 0.78, 5: 0.72 },
      recoverySpeedBonus:   { 1: 0,   2: 0.10, 3: 0.18, 4: 0.26, 5: 0.35 }
    },
    biomechLab: {
      key: "biomechLab",
      name: "2군 바이오메카닉스 랩",
      desc: "모션 캡처 및 트랙맨 분석으로 2군·육성군 주간 TP 획득량을 가속하고 투수 구속을 교정합니다", // [복잡도 1차] desc 범위 수치 제거
      costsByNextLevel: { 2: 75000, 3: 130000, 4: 200000, 5: 300000 },
      tpGainMultiplier: { 1: 1.0,  2: 1.12, 3: 1.22, 4: 1.32, 5: 1.42 },
      veloBoostChance:  { 1: 0.08, 2: 0.14, 3: 0.22, 4: 0.30, 5: 0.40 }
    },
    scoutHq: {
      key: "scoutHq",
      name: "데이터 분석 & 스카우트 본부",
      desc: "전국 고교·대학·독립리그 및 해외 리그 스카우트 레벨(Lv.1~5) 영구 상승 및 파견 인원 확장",
      costsByNextLevel: { 2: 70000, 3: 120000, 4: 190000, 5: 280000 },
      maxScoutsByLevel: { 1: 3, 2: 4, 3: 5, 4: 6, 5: 7 }
    },
    stadium: {
      key: "stadium",
      name: "구장 증설 & 현대화",
      desc: "좌석 증설·편의시설 현대화로 구장 수용인원 +4%~+16% 및 관중 만족도 상승 — 매주 입장수입에 직접 반영됩니다",
      costsByNextLevel: { 2: 90000, 3: 160000, 4: 250000, 5: 360000 }, // 9억, 16억, 25억, 36억
      capacityMul:    { 1: 1.00, 2: 1.04, 3: 1.08, 4: 1.12, 5: 1.16 },
      occupancyBonus: { 1: 0,     2: 0.008, 3: 0.016, 4: 0.024, 5: 0.032 }
    }
  };

  const numOr = (v, fb) => (v != null && Number.isFinite(Number(v)) ? Number(v) : fb);

  function addDaysISO(isoDate, days) {
    const parts = String(isoDate || "2025-01-01").slice(0, 10).split("-").map(Number);
    const dt = new Date(Date.UTC(parts[0] || 2025, (parts[1] || 1) - 1, parts[2] || 1));
    dt.setUTCDate(dt.getUTCDate() + Math.round(Number(days) || 0));
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
    const d = String(dt.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function diffDaysISO(fromISO, toISO) {
    const a = String(fromISO || "2025-01-01").slice(0, 10).split("-").map(Number);
    const b = String(toISO || "2025-01-01").slice(0, 10).split("-").map(Number);
    const t1 = Date.UTC(a[0] || 2025, (a[1] || 1) - 1, a[2] || 1);
    const t2 = Date.UTC(b[0] || 2025, (b[1] || 1) - 1, b[2] || 1);
    return Math.round((t2 - t1) / 86400000);
  }

  /** 구장 대형 프로젝트 v2 (1~4년 장기 공사 · 구단당 동시 1건 제한) */
  const STADIUM_PROJECTS = Object.freeze({
    DOME_ROOF: Object.freeze({
      key: "DOME_ROOF",
      name: "개폐식 돔 지붕 증축",
      durationDays: 1460, // 4년
      durationLabel: "4년 (1,460일)",
      costManwon: 600000, // 60억
      desc: "전천후 개폐식 돔 지붕을 신축해 수용인원 +6%, 관중률 +2.5%p, 돔 구장 전환 및 팬심 +8·신임 +5를 영구 확보합니다.",
      capacityAdd: 0.06,
      occupancyAdd: 0.025,
      fanOnce: 8,
      trustOnce: 5,
      setsDome: true
    }),
    FUTURES_ACADEMY: Object.freeze({
      key: "FUTURES_ACADEMY",
      name: "전용 퓨처스 아카데미 & 실내 훈련장",
      durationDays: 1095, // 3년
      durationLabel: "3년 (1,095일)",
      costManwon: 400000, // 40억
      desc: "전용 2군 캠퍼스와 실내 투타 아카데미를 건립해 2군 주간 TP +15%, 구속 교정 확률 +5%p, 신임 +4를 확보합니다.",
      tpMul: 1.15,
      veloBoostAdd: 0.05,
      trustOnce: 4
    }),
    SKYBOX_LOUNGE: Object.freeze({
      key: "SKYBOX_LOUNGE",
      name: "프리미엄 VIP 스카이박스 & 푸드존",
      durationDays: 730, // 2년
      durationLabel: "2년 (730일)",
      costManwon: 350000, // 35억
      desc: "스카이박스·테라스석·식음료몰 대개조로 주간 프리미엄 수익 +0.9억(시즌 약 +21.6억), 관중률 +1.8%p, 팬심 +5를 확보합니다.",
      premiumWeeklyRevenue: 9000,
      occupancyAdd: 0.018,
      fanOnce: 5
    }),
    HYBRID_TURF_LED: Object.freeze({
      key: "HYBRID_TURF_LED",
      name: "하이브리드 천연잔디 & 스마트 LED 조명",
      durationDays: 365, // 1년
      durationLabel: "1년 (365일)",
      costManwon: 250000, // 25억
      desc: "최신 충격 흡수 하이브리드 잔디와 LED 조명탑 교체로 부상 위험 추가 -8%, 관중률 +1.0%p, 팬심 +3을 확보합니다.",
      injuryRiskMul: 0.92,
      occupancyAdd: 0.01,
      fanOnce: 3
    })
  });

  function ensureStadiumProjects(team) {
    if (!team) return { completed: [], active: null };
    if (!team.stadiumProjects || typeof team.stadiumProjects !== "object") {
      team.stadiumProjects = { completed: [], active: null };
    }
    if (!Array.isArray(team.stadiumProjects.completed)) team.stadiumProjects.completed = [];
    if (team.stadiumProjects.active && typeof team.stadiumProjects.active !== "object") {
      team.stadiumProjects.active = null;
    }
    // 기존 돔 구장(고척돔 등)은 DOME_ROOF 기본 완공 처리해 중복 착공 방지 (기본 수용인원에 이미 반영되어 있으므로 _baseDome 표시)
    if (team.park && team.park.dome === true && !team.stadiumProjects.completed.includes("DOME_ROOF")) {
      team.stadiumProjects.completed.push("DOME_ROOF");
      team.park._baseDome = true;
    }
    return team.stadiumProjects;
  }

  function startStadiumProject(context, teamId, projectKey) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };
    const spec = STADIUM_PROJECTS[projectKey];
    if (!spec) return { ok: false, reason: "유효하지 않은 구장 프로젝트입니다." };

    const sp = ensureStadiumProjects(team);
    if (sp.completed.includes(projectKey)) {
      return { ok: false, reason: `'${spec.name}' 프로젝트는 이미 완공(보유) 상태입니다.` };
    }
    if (sp.active) {
      return {
        ok: false,
        reason: `이미 '${sp.active.label}' 공사가 진행 중입니다 (완공 예정 ${sp.active.endDate}). 구단당 1건씩만 착공할 수 있습니다.`
      };
    }
    if (typeof team.getAvailableBudget === "function" && team.getAvailableBudget() - spec.costManwon < 0) {
      return {
        ok: false,
        reason: `여유 예산(${(team.getAvailableBudget() / 10000).toFixed(1)}억)이 착공 비용(${(spec.costManwon / 10000).toFixed(1)}억)보다 부족합니다.`
      };
    }

    team.budget = clamp(numOr(team.budget, 3000000) - spec.costManwon, -7500000, 10000000);
    const startDate = String(context.currentDate || `${context.currentYear || 2025}-01-01`).slice(0, 10);
    const endDate = addDaysISO(startDate, spec.durationDays);
    sp.active = {
      projectKey,
      label: spec.name,
      startDate,
      endDate,
      totalDays: spec.durationDays,
      costManwon: spec.costManwon
    };

    return {
      ok: true,
      project: sp.active,
      remainingBudget: team.budget,
      summary: `[구장 공사 착공] '${spec.name}' 착공! (${spec.durationLabel} · 완공 예정 ${endDate})`
    };
  }

  function advanceStadiumProjects(context) {
    if (!context || !Array.isArray(context.kboTeams)) return [];
    const curDate = String(context.currentDate || "").slice(0, 10);
    if (!curDate) return [];
    const completedEvents = [];

    context.kboTeams.forEach((team) => {
      if (!team || !team.stadiumProjects || !team.stadiumProjects.active) return;
      const sp = ensureStadiumProjects(team);
      const act = sp.active;
      if (!act || curDate < String(act.endDate || "")) return;

      const spec = STADIUM_PROJECTS[act.projectKey];
      sp.active = null;
      if (!sp.completed.includes(act.projectKey)) sp.completed.push(act.projectKey);

      if (spec) {
        if (spec.setsDome) {
          team.park = { ...(team.park || { name: `${team.city || team.name} 구장` }), dome: true };
        }
        if (spec.fanOnce) {
          team.fanRatio = clamp(Math.round(numOr(team.fanRatio, 55) + spec.fanOnce), 0, 100);
        }
        if (spec.trustOnce) {
          team.ownerTrust = clamp(Math.round(numOr(team.ownerTrust, 70) + spec.trustOnce), 0, 100);
        }
      }

      completedEvents.push({
        teamId: team.id,
        teamName: team.name,
        projectKey: act.projectKey,
        label: act.label,
        date: curDate,
        summary: `[구장 대형 프로젝트 완공!] ${team.name} '${act.label}' 공사가 완료되어 영구 효과가 적용됩니다.`
      });
    });

    return completedEvents;
  }

  function ensureTeamFacilities(team) {
    if (!team) return { rehabCenter: 1, biomechLab: 1, scoutHq: 1, stadium: 1 };
    if (!team.facilities || typeof team.facilities !== "object") {
      team.facilities = {
        rehabCenter: 1,
        biomechLab: 1,
        scoutHq: 1,
        stadium: 1
      };
    }
    team.facilities.rehabCenter = clamp(Number(team.facilities.rehabCenter) || 1, 1, 5);
    team.facilities.biomechLab = clamp(Number(team.facilities.biomechLab) || 1, 1, 5);
    team.facilities.scoutHq = clamp(Number(team.facilities.scoutHq) || 1, 1, 5);
    team.facilities.stadium = clamp(Number(team.facilities.stadium) || 1, 1, 5); // [§3-14] 없는 구세이브는 Lv.1로 자동 보정
    return team.facilities;
  }

  function getTeamFacilityEffects(team) {
    const fac = ensureTeamFacilities(team);
    const sp = ensureStadiumProjects(team);
    const done = new Set(sp.completed || []);

    let tpGainMul = FACILITY_SPECS.biomechLab.tpGainMultiplier[fac.biomechLab] || 1.0;
    let injuryRiskMul = FACILITY_SPECS.rehabCenter.injuryRiskMultiplier[fac.rehabCenter] || 1.0;
    let stadiumCapacityMul = FACILITY_SPECS.stadium.capacityMul[fac.stadium] || 1.0;
    let stadiumOccupancyBonus = FACILITY_SPECS.stadium.occupancyBonus[fac.stadium] || 0;
    let veloBoostChance = FACILITY_SPECS.biomechLab.veloBoostChance[fac.biomechLab] || 0.1;
    let premiumWeeklyRevenue = 0;

    // 완공된 구장 대형 프로젝트 보너스 합산 (기존 돔 구장 _baseDome 은 기본 수용인원에 이미 반영되어 있으므로 DOME_ROOF 추가 보너스 생략)
    if (done.has("DOME_ROOF") && !(team && team.park && team.park._baseDome)) {
      stadiumCapacityMul = +(stadiumCapacityMul + STADIUM_PROJECTS.DOME_ROOF.capacityAdd).toFixed(4);
      stadiumOccupancyBonus = +(stadiumOccupancyBonus + STADIUM_PROJECTS.DOME_ROOF.occupancyAdd).toFixed(4);
    }
    if (done.has("FUTURES_ACADEMY")) {
      tpGainMul = +(tpGainMul * STADIUM_PROJECTS.FUTURES_ACADEMY.tpMul).toFixed(4);
      veloBoostChance = +(veloBoostChance + STADIUM_PROJECTS.FUTURES_ACADEMY.veloBoostAdd).toFixed(4);
    }
    if (done.has("SKYBOX_LOUNGE")) {
      premiumWeeklyRevenue += STADIUM_PROJECTS.SKYBOX_LOUNGE.premiumWeeklyRevenue;
      stadiumOccupancyBonus = +(stadiumOccupancyBonus + STADIUM_PROJECTS.SKYBOX_LOUNGE.occupancyAdd).toFixed(4);
    }
    if (done.has("HYBRID_TURF_LED")) {
      injuryRiskMul = +(injuryRiskMul * STADIUM_PROJECTS.HYBRID_TURF_LED.injuryRiskMul).toFixed(4);
      stadiumOccupancyBonus = +(stadiumOccupancyBonus + STADIUM_PROJECTS.HYBRID_TURF_LED.occupancyAdd).toFixed(4);
    }

    return {
      // [복잡도·감사6] 죽은 별칭 6개(rehabCenterLevel·rehabLv·biomechLabLevel·scoutHqLevel·
      //  stadiumLevel·tpGainMul) 삭제 — src 소비 0 실측. 살아있는 별칭 3개만 유지.
      biomechLv: fac.biomechLab,
      stadiumLv: fac.stadium,
      stadiumCapacityMul,
      stadiumOccupancyBonus,
      injuryRiskMul,
      recoverySpeedBonus: FACILITY_SPECS.rehabCenter.recoverySpeedBonus[fac.rehabCenter] || 0,
      tpBonusMul: tpGainMul,
      veloBoostChance,
      maxScouts: FACILITY_SPECS.scoutHq.maxScoutsByLevel[fac.scoutHq] || 3,
      premiumWeeklyRevenue,
      completedProjects: sp.completed.slice()
    };
  }

  /**
   * 구단 인프라 시설 업그레이드 실행 (Lv.1 -> Lv.5)
   */
  /** [수정·감사] 스카우트 파견 정원 정본 — 시설(스카우트 본부) Lv 기준(3~7명).
   *  특성 보너스(scoutLevel +1)는 '오차 축소(품질)'에만 관여한다. 표기(시설 배너)·엔진(파견 검증)·초기 배정 단일 소스.
   *  (기존: 엔진은 특성 포함 scoutLevel+2, 표기는 시설 Lv 기준이라 DATA_ANALYST 구단에서 3 vs 4 이원화 + 증축 무효과) */
  function getScoutDispatchCap(context, team) {
    const t = team || (context && typeof context.getUserTeam === "function" ? context.getUserTeam() : null);
    const lv = clamp(Number(t && t.facilities && t.facilities.scoutHq) || 1, 1, 5);
    return FACILITY_SPECS.scoutHq.maxScoutsByLevel[lv] || lv + 2;
  }

  function upgradeTeamFacility(context, teamId, facilityKey) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };

    const spec = FACILITY_SPECS[facilityKey];
    if (!spec) return { ok: false, reason: "유효하지 않은 시설 항목입니다." };

    const fac = ensureTeamFacilities(team);
    const curLv = fac[facilityKey] || 1;
    if (curLv >= 5) {
      return { ok: false, reason: `${spec.name} 시설이 이미 최고 단계(Lv.5)에 도달했습니다.` };
    }

    const nextLv = curLv + 1;
    const cost = spec.costsByNextLevel[nextLv] || 150000;

    // 여유 예산(예산 - 연봉총액) 안에서만 투자 가능
    if (team.getAvailableBudget() - cost < 0) {
      return {
        ok: false,
        reason: `여유 예산(${(team.getAvailableBudget() / 10000).toFixed(1)}억)이 투자 비용(${(cost / 10000).toFixed(1)}억)보다 부족합니다. 구단주 증액 요청을 검토하세요.`
      };
    }

    team.budget = clamp((team.budget || 3000000) - cost, -7500000, 10000000);
    fac[facilityKey] = nextLv;

    // 스카우트 본부 업그레이드 시 context.scoutLevel 및 파견 가능 인원 즉시 연동
    if (facilityKey === "scoutHq" && team.id === context.userTeamId) {
      context.scoutLevel = clamp(Math.max(context.scoutLevel || 1, nextLv), 1, 5);
      if (context.scoutDispatch) {
        context.scoutDispatch.maxScouts = FACILITY_SPECS.scoutHq.maxScoutsByLevel[nextLv] || nextLv + 2;
      }
      if (typeof context.refreshAllScoutingReports === "function") {
        context.refreshAllScoutingReports();
      }
    }

    return {
      ok: true,
      teamId: team.id,
      facilityKey,
      facilityName: spec.name,
      prevLevel: curLv,
      newLevel: nextLv,
      costManwon: cost,
      remainingBudget: team.budget,
      effects: getTeamFacilityEffects(team),
      summary: `[인프라 R&D 투자 완료] ${team.name} '${spec.name}' Lv.${curLv} → Lv.${nextLv} 증축 완료! (투자비 ${(cost / 10000).toFixed(1)}억 원)`
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 5. [SALARY_CAP_EXT] 샐러리캡(경쟁균형세) & 비FA 다년 연장 계약
   *    - 비FA 다년 계약: FA 자격 취득 1~2년 전(faYears === 6~7) 자구단 핵심 선수와 4~6년 선제 계약
   *    - 경쟁균형세(Luxury Tax): 상위 40인 국내 선수 연봉 총액이 실제 고정 상한(2025년 137.12억 → 연 5% 상향) 초과 시
   *      연속 초과 횟수별 제재금(30/50/100%) 부과 + 3회 연속 시 차년도 신인 드래프트 1R 지명권 9단계 하락
   * ═══════════════════════════════════════════════════════════════════════ */
  // [권고안2 · 규약 제184조 ③] 경쟁균형세 상한 = 실제 KBO 고정액 (2025년 137억 1,165만 → 2028년 158억 7,294만, 이후 연 5%)
  const KBO_SALARY_CAP_LIMIT = 1371165; // 상한 산출 불가 시 기본값 (137억 1,165만 원)
  const CBT_CAP_BY_YEAR = { 2025: 1371165, 2026: 1439723, 2027: 1511709, 2028: 1587294 };
  // [권고안2] 경쟁균형세 상한은 실제 KBO 고정액(CBT_CAP_BY_YEAR). 아래 SALARY_CAP_RATIO는 레거시·미사용.
  const SALARY_CAP_RATIO = 1.2;
  // 연속 초과 횟수별 제재(2025-09-24 제2차 이사회 개정 — 조선일보): 1회 30% / 2회 연속 50%(지명권 하락 폐지) / 3회 이상 연속 100% + 1R 9단계 하락(유지)
  const LUXURY_TAX_TIERS = [
    { streak: 1, rate: 0.3, pickDrop: 0, label: "1회 초과: 초과분 30% 제재금" },
    { streak: 2, rate: 0.5, pickDrop: 0, label: "2회 연속: 초과분 50% 제재금" },
    { streak: 3, rate: 1.0, pickDrop: 9, label: "3회 이상 연속: 초과분 100% + 다음 1R 지명권 9단계 하락" }
  ];

  /**
   * 구단 내 비FA 다년 연장 계약 대상자(FA 취득 1~2년 전, faYears 6~7년차 국내 핵심 선수) 조회
   */
  function getNonFAExtensionCandidates(team) {
    if (!team) return [];
    return team
      .getAllPlayers()
      .filter(
        (p) =>
          p.nationality === "KOR" &&
          (p.faYears === 6 || p.faYears === 7) &&
          (p.contractYears || 1) <= 1 &&
          !p.isMultiYearExtended
      )
      .sort((a, b) => b.getTrueOvr() - a.getTrueOvr())
      .map((p) => {
        const ovr = p.getTrueOvr();
        const war = p.getWar();
        const recYears = p.age <= 29 ? 5 : 4;
        const estAnnual = round100(
          clamp(
            (p.salary || 20000) * 1.25 + Math.max(0, ovr - 74) * 3200 + Math.max(0, war) * 4500,
            15000,
            120000
          )
        );
        const estBonus = round100(estAnnual * recYears * 0.25);
        const estTotal = estAnnual * recYears + estBonus;

        return {
          playerId: p.id,
          name: p.name,
          pos: p.pos,
          age: p.age,
          faYears: p.faYears,
          yearsToFA: Math.max(1, 8 - (p.faYears || 6)),
          trueOvr: ovr,
          war,
          currentSalary: p.salary,
          recommendedYears: recYears,
          recommendedAnnual: estAnnual,
          recommendedBonus: estBonus,
          recommendedTotal: estTotal
        };
      });
  }

  /**
   * 비FA 다년 연장 계약(4~6년) 제시 및 체결
   */
  function offerNonFAMultiYearExtension(context, teamId, playerId, offerSpec = {}) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const nonFA = getGM() && getGM().NonFA;
    if (nonFA) {
      // 비FA 다년계약 개편(gm-nonfa.js): 선수 요구 조건 그대로 제시 (계약금 없음)
      const team0 = context.getTeam(teamId || context.userTeamId);
      const p0 = team0 && team0.getAllPlayers().find((p) => p.id === playerId);
      if (!p0) return { ok: false, reason: "대상 선수를 찾을 수 없습니다." };
      const d = nonFA.computeDemand(context, team0, p0);
      return nonFA.signContract(context, team0.id, playerId, {
        years: offerSpec.years || d.desiredYears,
        aav: offerSpec.annualSalary || d.aav,
        optionRatio: offerSpec.optionRatio || 0,
        structure: offerSpec.structure || "EVEN",
        postingClause: Boolean(offerSpec.postingClause)
      });
    }
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };

    const player = team.getAllPlayers().find((p) => p.id === playerId);
    if (!player) return { ok: false, reason: "대상 선수를 찾을 수 없습니다." };
    if (player.nationality && player.nationality !== "KOR") {
      return { ok: false, reason: "외국인 선수는 비FA 다년 계약 대상이 아닙니다." };
    }
    if ((player.faYears || 0) < 5 || (player.faYears || 0) >= 8) {
      return { ok: false, reason: "FA 취득이 1~3년 남은 예비 FA 선수(연차 5~7년)만 비FA 다년 연장 계약이 가능합니다." };
    }

    const candMeta = getNonFAExtensionCandidates(team).find((c) => c.playerId === player.id);
    const years = clamp(Number(offerSpec.years) || (candMeta ? candMeta.recommendedYears : 4), 4, 6);
    const annualSalary = round100(
      Number(offerSpec.annualSalary) || (candMeta ? candMeta.recommendedAnnual : (player.salary || 25000) * 1.3)
    );
    const signingBonus = round100(
      Number.isFinite(Number(offerSpec.signingBonus)) && offerSpec.signingBonus != null
        ? Number(offerSpec.signingBonus)
        : (candMeta ? candMeta.recommendedBonus : annualSalary * years * 0.2)
    );
    const totalAmount = annualSalary * years + signingBonus;

    // 협상의 달인 단장 특성 보정
    const discount = context.gmProfile && context.gmProfile.trait === "NEGOTIATOR" ? 0.93 : 1.0;
    const minAcceptableTotal = (candMeta ? candMeta.recommendedTotal : totalAmount) * 0.88 * discount;

    if (totalAmount < minAcceptableTotal) {
      return {
        ok: false,
        accepted: false,
        reason: `${player.name} 측 에이전트가 제시 총액(${(totalAmount / 10000).toFixed(1)}억 원)이 시장 기대치(${(minAcceptableTotal / 10000).toFixed(1)}억 원)보다 낮다며 비FA 다년 연장 협상을 거절했습니다.`
      };
    }

    const extraAnnual = Math.max(0, annualSalary - (player.salary || 0));
    if (team.getAvailableBudget() - signingBonus - extraAnnual < 0) {
      return {
        ok: false,
        accepted: false,
        reason: `여유 예산(${(team.getAvailableBudget() / 10000).toFixed(1)}억)으로는 계약금(${(signingBonus / 10000).toFixed(1)}억)과 연봉 인상분(${(extraAnnual / 10000).toFixed(1)}억)을 감당할 수 없습니다.`
      };
    }

    team.budget = clamp((team.budget || 3000000) - signingBonus, -7500000, 10000000);
    player.salary = annualSalary;
    player.contractYears = years;
    player.faYears = 0; // 다년 연장 계약 기간 동안 FA 시장 유출 완전 차단
    player.isMultiYearExtended = true;

    team.fanRatio = clamp((team.fanRatio || 55) + 4, 0, 100);

    const record = {
      year: context.currentYear || 2025,
      teamId: team.id,
      teamName: team.name,
      playerId: player.id,
      playerName: player.name,
      pos: player.pos,
      age: player.age,
      years,
      annualSalary,
      signingBonus,
      totalAmount
    };
    if (!Array.isArray(team.nonFAExtensions)) team.nonFAExtensions = [];
    team.nonFAExtensions.push(record);

    const auditExt = ensureAuditMetrics(context);
    if (auditExt) {
      auditExt.nonFAMultiYearSignedCount = (auditExt.nonFAMultiYearSignedCount || 0) + 1;
    }

    return {
      ok: true,
      accepted: true,
      contractRecord: record,
      summary: `[비FA 다년 계약 타결!] ${team.name} 프랜차이즈 ${player.name}(${player.pos}) 선수와 ${years}년 총액 ${(totalAmount / 10000).toFixed(1)}억 원(계약금 ${(signingBonus / 10000).toFixed(1)}억 · 연봉 ${(annualSalary / 10000).toFixed(1)}억) 비FA 다년 연장 계약 체결!`
    };
  }

  /**
   * 특정 구단의 샐러리캡(경쟁균형세) 기준 상위 40인 국내 선수 연봉 총액 산출
   */
  function getTop40DomesticPayroll(team, context = null) {
    if (!team) return 0;
    const nonFA = getGM() && getGM().NonFA;
    const capSalary = (p) => (context && nonFA ? nonFA.capSalaryOf(context, team, p) : p.salary || 0);
    // [규약 제184조 ①] 외국인선수와 신인선수(kboSeasons===0)를 제외한 소속선수(육성선수 제외) 중 연봉 상위 40인
    const domesticPlayers = team
      .getAllPlayers()
      .filter(
        (p) =>
          (!p.nationality || p.nationality === "KOR") &&
          p.status !== "MILITARY" &&
          p.status !== "YUKSEONG" &&
          (Number(p.kboSeasons) || 0) >= 1
      )
      .sort((a, b) => capSalary(b) - capSalary(a))
      .slice(0, 40);

    // 프랜차이즈 예외 선수(7시즌+ 1명)는 연봉 50%만 산입 (KBO판 버드 룰)
    return domesticPlayers.reduce((sum, p) => sum + capSalary(p), 0);
  }

  /**
   * 경쟁균형세 상한액: 실제 KBO 고정액 (2025년 137.12억 → 2026년부터 연 5% 상향)
   */
  // 표의 마지막 연도 이후는 연 5%씩 상향 (표에 있는 연도는 표 값을 그대로 사용)
  function cbtGrowFrom(table, year) {
    const years = Object.keys(table).map(Number).sort((a, b) => a - b);
    if (year <= years[0]) return table[years[0]];
    const last = years[years.length - 1];
    if (year <= last) return table[year] != null ? table[year] : table[last];
    return Math.round(table[last] * Math.pow(1.05, year - last));
  }
  function getSalaryCapLimit(context) {
    const year = (context && context.currentYear) || 2025;
    return cbtGrowFrom(CBT_CAP_BY_YEAR, year) || KBO_SALARY_CAP_LIMIT;
  }

  // [요청 12 / 권고안2] 경쟁균형세 하한액 = 실제 KBO 고정액 (2027년 시행 60.65억 → 연 5% 상향).
  //   2027년 시행 전에는 하한 제도가 없으므로 0을 반환한다(미달 제재 없음).
  const SALARY_CAP_FLOOR_LIMIT = 606538;
  const CBT_FLOOR_BY_YEAR = { 2027: 606538, 2028: 636865 };
  function getSalaryCapFloor(context) {
    const year = (context && context.currentYear) || 2025;
    if (year < 2027) return 0;
    return cbtGrowFrom(CBT_FLOOR_BY_YEAR, year) || SALARY_CAP_FLOOR_LIMIT;
  }

  /** 직전 연도부터 거슬러 올라가며 연속 상한 초과 횟수 계산 (이번 심사 포함 전) */
  function countPriorOverCapStreak(team, year) {
    const hist = Array.isArray(team.luxuryTaxHistory) ? team.luxuryTaxHistory : [];
    let streak = 0;
    for (let y = year - 1; ; y--) {
      const h = hist.find((x) => x.year === y);
      if (!h || !h.isOverCap) break;
      streak += 1;
    }
    return streak;
  }

  /**
   * 10개 구단 경쟁균형세(Luxury Tax) 심사: 상한(실제 KBO 고정액(연 5% 상향)) 초과 시
   * 연속 초과 횟수에 따라 제재금(30% / 50% / 100%) 및 3회 연속 시 다음 신인 드래프트 1R 지명권 9단계 하락
   */
  function evaluateLuxuryTaxAndPenalties(context, options = {}) {
    if (!context || !Array.isArray(context.kboTeams)) return { ok: false, reports: [] };
    const audit = ensureAuditMetrics(context);
    const year = context.currentYear || 2025;
    // [수정] 수동 심사(표시 전용) — 연간 확정 상태(예산 제재·제재 이력·1R 지명권 하락·luxuryTaxPenalties)를 바꾸지 않는다.
    //  기존엔 확정된 지명권 하락이 연중 수동 심사(전면 교체)로 소멸(회피)되고, 연타 시 제재금이 중복 차감됐다.
    //  실제 확정은 매년 12/10 자동 심사 담당.
    const manual = Boolean(options.manual);
    const capLimit = options.capLimit || getSalaryCapLimit(context);
    const capFloor = options.capFloor || getSalaryCapFloor(context); // [요청 12] 하한액 미달 시 제재
    // [수정·감사] 자동 심사 멱등 가드 — 같은 연도에 일일(12/10)과 주간(32주차) 경로가 모두 돌면 제재금이 이중 차감됐다.
    //  capLimit 명시 호출(배선감사의 승격 단계 프로브)은 의도적 재평가이므로 가드를 우회한다.
    if (!manual && !options.force && !options.capLimit && Number(context._lastLuxuryTaxAuditYear) === Number(year)) {
      const prev = context.luxuryTaxPenalties || {};
      return {
        ok: true,
        skipped: true,
        year,
        capLimitManwon: capLimit,
        capFloorManwon: capFloor,
        penalizedTeamIds: prev.penalizedTeamIds || [],
        belowFloorTeamIds: prev.belowFloorTeamIds || [],
        pickDropByTeam: prev.pickDropByTeam || {},
        reports: prev.reports || [],
        userTeamReport: (prev.reports || []).find((r) => r.teamId === context.userTeamId) || null
      };
    }
    const reports = [];
    const penalizedTeamIds = [];
    const belowFloorTeamIds = [];
    const pickDropByTeam = {};

    context.kboTeams.forEach((team) => {
      const top40Payroll = getTop40DomesticPayroll(team, context);
      const overage = Math.max(0, top40Payroll - capLimit);
      let luxuryTaxFine = 0;
      let draftPickDrop = 0;
      let overCapStreak = 0;
      let penaltyLabel = null;

      if (overage > 0) {
        overCapStreak = countPriorOverCapStreak(team, year) + 1;
        const tier = LUXURY_TAX_TIERS[Math.min(overCapStreak, LUXURY_TAX_TIERS.length) - 1];
        luxuryTaxFine = round100(overage * tier.rate);
        draftPickDrop = tier.pickDrop;
        penaltyLabel = tier.label;
        if (!manual) team.budget = clamp((team.budget || 3000000) - luxuryTaxFine, -7500000, 10000000);
        penalizedTeamIds.push(team.id);
        if (draftPickDrop > 0) pickDropByTeam[team.id] = draftPickDrop;
      }

      // [요청 12] 하한액 미달 제재: 1회 30% · 2회 연속 50% · 3회 이상 100%
      let underFloorStreak = 0;
      let floorFine = 0;
      const shortfall = Math.max(0, capFloor - top40Payroll);
      if (shortfall > 0) {
        const histU = Array.isArray(team.luxuryTaxHistory) ? team.luxuryTaxHistory : [];
        for (let y = year - 1; ; y--) {
          const h = histU.find((x) => x.year === y);
          if (!h || !h.isUnderFloor) break;
          underFloorStreak += 1;
        }
        underFloorStreak += 1;
        const rate = underFloorStreak >= 3 ? 1.0 : underFloorStreak === 2 ? 0.5 : 0.3;
        floorFine = round100(shortfall * rate);
        if (!manual) team.budget = clamp((team.budget || 3000000) - floorFine, -7500000, 10000000);
        belowFloorTeamIds.push(team.id);
      }

      const item = {
        year,
        teamId: team.id,
        teamName: team.name,
        top40PayrollManwon: top40Payroll,
        top40PayrollEok: +(top40Payroll / 10000).toFixed(1),
        capLimitManwon: capLimit,
        capLimitEok: +(capLimit / 10000).toFixed(1),
        capFloorManwon: capFloor,
        isUnderFloor: shortfall > 0,
        floorFineManwon: floorFine,
        floorFineEok: +(floorFine / 10000).toFixed(1),
        underFloorStreak,
        overageManwon: overage,
        isOverCap: overage > 0,
        luxuryTaxFineManwon: luxuryTaxFine,
        luxuryTaxFineEok: +(luxuryTaxFine / 10000).toFixed(1),
        draftPickDrop,
        overCapStreak,
        penaltyLabel,
        remainingBudget: team.budget
      };
      reports.push(item);

      if (!manual) {
        if (!Array.isArray(team.luxuryTaxHistory)) team.luxuryTaxHistory = [];
        team.luxuryTaxHistory = team.luxuryTaxHistory.filter((h) => Number(h.year) !== Number(year));
        team.luxuryTaxHistory.push(item);
      }
    });

    if (!manual) {
      context._lastLuxuryTaxAuditYear = year; // [수정·감사] 멱등 가드 마커
      context.luxuryTaxPenalties = {
        year,
        capLimitManwon: capLimit,
        capFloorManwon: capFloor,
        penalizedTeamIds,
        belowFloorTeamIds,
        pickDropByTeam,
        reports
      };
      if (audit && Object.keys(pickDropByTeam).length > 0) {
        audit.luxuryTaxPickDropCount = (audit.luxuryTaxPickDropCount || 0) + Object.keys(pickDropByTeam).length;
      }

      if (audit) {
        audit.luxuryTaxEvaluatedCount = (audit.luxuryTaxEvaluatedCount || 0) + 1;
        audit.luxuryTaxPenalizedCount = (audit.luxuryTaxPenalizedCount || 0) + penalizedTeamIds.length;
      }
    }

    return {
      ok: true,
      year,
      capLimitManwon: capLimit,
      capFloorManwon: capFloor,
      penalizedTeamIds,
      belowFloorTeamIds,
      reports,
      userTeamReport: reports.find((r) => r.teamId === context.userTeamId) || null
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 6. [POSTING_SYS] KBO-MLB 포스팅 시스템 (7년 차 이상 간판 스타 해외 진출 & +100억~300억 이적료 유입)
   * ═══════════════════════════════════════════════════════════════════════ */
  const MLB_DESTINATION_TEAMS = [
    "샌프란시스코 자이언츠",
    "LA 다저스",
    "샌디에이고 파드리스",
    "뉴욕 메츠",
    "보스턴 레드삭스",
    "토론토 블루제이스",
    "시애틀 매리너스",
    "시카고 컵스"
  ];

  // MLB 포스팅 제안 기준: 종합 OVR 90+ 또는 단일 능력치 95+ (연간 성장 도입 후 리그에 몇 명꼴로 등장하는 수준)
  const POSTING_MIN_OVR = 90;
  const POSTING_ELITE_STAT = 95;
  const POSTING_MAX_AGE = 31;
  const POSTING_MIN_SEASONS = 7; // KBO 포스팅 자격: 7시즌 이상
  const POSTING_MAX_OFFERS = 1; // 구단당 한 해 최대 1명
  // [PDF 22 · 계획서 P-8] 포스팅 제안 기간: 시즌 종료 후 11월 1일 ~ 12월 5일 (한·미 포스팅 규정)
  const POSTING_WINDOW = { startMMDD: "11-01", endMMDD: "12-05" };

  function isPostingWindowOpen(context) {
    const mmdd = String((context && context.currentDate) || "").slice(5, 10);
    return mmdd >= POSTING_WINDOW.startMMDD && mmdd <= POSTING_WINDOW.endMMDD;
  }
  const STAT_LABEL_KO = {
    control: "제구", stuff: "구위", velo: "구속", stamina: "체력", movement: "변화",
    contact: "컨택", power: "파워", speed: "주력", defense: "수비", eye: "선구"
  };

  function getPostingQualification(p) {
    const ovr = p.getTrueOvr();
    const stats = Object.entries(p.st || {}).filter(([, v]) => typeof v === "number");
    const best = stats.sort((a, b) => b[1] - a[1])[0] || [null, 0];
    if (ovr >= POSTING_MIN_OVR) return { qualified: true, reason: `종합 OVR ${ovr} (리그 최상위)` };
    if (best[1] >= POSTING_ELITE_STAT) {
      return { qualified: true, reason: `${STAT_LABEL_KO[best[0]] || best[0]} ${best[1]} (리그 최정상급 단일 능력치)` };
    }
    return { qualified: false, reason: null };
  }

  function getMLBPostingCandidates(context, teamId = null) {
    if (!context) return [];
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return [];

    // OVR 90+ 또는 단일 능력치 95+ · KBO 7시즌+ · 만 31세 이하 국내 스타에게만, 포스팅 기간(11/1~12/15)에 제안이 들어온다
    if (!isPostingWindowOpen(context)) return [];
    const activeIds = new Set(
      (Array.isArray(context.activePostings) ? context.activePostings : [])
        .filter((ap) => ap && ap.status === "BIDDING")
        .map((ap) => ap.playerId)
    );
    const list = team
      .getAllPlayers()
      .filter(
        (p) =>
          (!p.nationality || p.nationality === "KOR") &&
          p.status !== "MILITARY" &&
          p.age <= POSTING_MAX_AGE &&
          (Number(p.kboSeasons) || 0) >= POSTING_MIN_SEASONS &&
          !(p.nonFAContract && p.nonFAContract.active && !p.nonFAContract.postingClause) &&
          p.postingRejectedYear !== (context.currentYear || 2025) &&
          !activeIds.has(p.id)
      )
      .map((p) => ({ p, q: getPostingQualification(p) }))
      .filter((x) => x.q.qualified)
      .sort((a, b) => (b.p.getTrueOvr() + b.p.getWar() * 3) - (a.p.getTrueOvr() + a.p.getWar() * 3))
      .slice(0, POSTING_MAX_OFFERS);

    return list.map(({ p, q }) => {
      const ovr = p.getTrueOvr();
      const war = Math.max(0, p.getWar());
      const ageFactor = p.age <= 27 ? 1.35 : p.age <= 30 ? 1.10 : 0.85;
      // [조사 반영] MLB 포스팅 이적료는 보장 계약 규모에 따른 누진율: 20%($25M 이하) / 17.5%($25M 초과분) / 15%($50M 초과분)
      const estContractM = Math.round(clamp(8 + Math.max(0, ovr - 75) * 1.1 + war * 1.2, 5, 90) * ageFactor); // 예상 MLB 보장 총액(백만 달러)
      const postingFeeM =
        estContractM <= 25
          ? estContractM * 0.2
          : estContractM <= 50
            ? 25 * 0.2 + (estContractM - 25) * 0.175
            : 25 * 0.2 + 25 * 0.175 + (estContractM - 50) * 0.15;
      const postingFeeManwon = round100(postingFeeM * 1300); // $1M ≈ 13억 원 환산
      const mlbContractTotalM = estContractM; // 참고용 MLB 총액(백만 달러)
      const mlbSuitor = MLB_DESTINATION_TEAMS[Math.abs(p.name.charCodeAt(0) + p.age) % MLB_DESTINATION_TEAMS.length];

      return {
        playerId: p.id,
        name: p.name,
        pos: p.pos,
        age: p.age,
        faYears: p.faYears || 7,
        trueOvr: ovr,
        war: p.getWar(),
        mlbSuitor,
        mlbContractTotalM,
        offerReason: q.reason,
        postingFeeManwon,
        postingFeeEok: +(postingFeeManwon / 10000).toFixed(1)
      };
    });
  }

  /**
   * AI 구단 포스팅 결정 (포스팅 기간 중 하루 1회 호출): 하위권 구단일수록 이적료를 받고 보내 줄 확률이 높다
   */
  function runAIPostingDecisions(context, rng = Math.random) {
    if (!context || !isPostingWindowOpen(context)) return [];
    const year = context.currentYear || 2025;
    if (context._aiPostingYear === year) return [];
    context._aiPostingYear = year;
    const rankOf = {};
    (context.standings || []).forEach((s) => {
      rankOf[s.teamId] = s.rank;
    });
    const results = [];
    context.kboTeams.forEach((team) => {
      if (team.id === context.userTeamId) return;
      getMLBPostingCandidates(context, team.id).forEach((cand) => {
        const rank = rankOf[team.id] || 5;
        const approveProb = clamp(0.35 + (rank - 1) * 0.05, 0.35, 0.8);
        const res = executeMLBPosting(context, team.id, cand.playerId, rng() < approveProb ? "APPROVE" : "REJECT");
        if (res && res.ok) results.push({ teamId: team.id, decision: res.decision || "APPROVE", playerName: cand.name, summary: res.summary });
      });
    });
    return results;
  }

  function executeMLBPosting(context, teamId, playerId, decision = "APPROVE") {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };

    const player = team.getAllPlayers().find((p) => p.id === playerId);
    if (!player) return { ok: false, reason: "포스팅 대상 선수를 로스터에서 찾을 수 없습니다." };

    const cands = getMLBPostingCandidates(context, team.id);
    const candMeta = cands.find((c) => c.playerId === player.id);
    if (!candMeta) {
      return { ok: false, reason: `${player.name} 선수에게는 현재 MLB 포스팅 제안이 없습니다.` };
    }

    if (decision === "REJECT") {
      // 같은 해에는 다시 제안이 오지 않는다 (반복 불허로 사기가 계속 깎이는 것 방지)
      player.postingRejectedYear = context.currentYear || 2025;
      // 꿈을 꺾인 선수는 다음 FA 때 시장 평가를 원한다 (원소속팀 잔류가 어려워짐)
      player.wantsMarketTest = true;
      player.morale = clamp((player.morale ?? 75) - 18, 20, 100);
      player.moraleReason = "MLB 포스팅 해외 진출 불허로 인한 사기 저하";
      return {
        ok: true,
        decision: "REJECT",
        player,
        summary: `[MLB 포스팅 불허] ${player.name}(${player.pos}) 선수의 해외 진출 요청을 반려하고 구단 잔류를 결정했습니다. (사기 -18)`
      };
    }

    // 1군 최소 엔트리 유지를 위해 2군에서 대체 선수 자동 콜업
    // [수정·감사] 무게이트 직접 push → 정규 게이트(말소 10일·IL·재활) 경유, 게이트에 걸리면 다음 후보로
    if (player.status === "1GUN" && team.roster2G.length > 0) {
      const GMp = getGM();
      const guardedCallup =
        GMp && GMp.Setup && typeof GMp.Setup.movePlayerEntryWithForeignRule === "function"
          ? (pid) => GMp.Setup.movePlayerEntryWithForeignRule(context, team.id, pid, "1GUN")
          : (pid) => team.movePlayerStatus(pid, "1GUN");
      const callupCands = team.roster2G
        .slice()
        .sort((a, b) => b.getTrueOvr() - a.getTrueOvr())
        .slice(0, 5);
      for (const cand of callupCands) {
        const mv = guardedCallup(cand.id);
        if (mv && mv.ok) break;
      }
    }

    // 로스터에서 제거 및 MLB_POSTED 명예 진출 처리
    team.roster1G = team.roster1G.filter((p) => p.id !== player.id);
    team.roster2G = team.roster2G.filter((p) => p.id !== player.id);
    team.rosterDev = team.rosterDev.filter((p) => p.id !== player.id);
    player.status = "MLB_POSTED";
    player.teamId = "MLB";
    // [감사3] 시상 후보 풀(postseason) 잔존 명단 — 포스팅 진출자도 그 시즌 KBO 기록으로 시상(MVP·타이틀·GG·수비상)에 남는다.
    player.postingFromTeamId = team.id; // [감사3] 시상 행·표시의 소속 해석용(팀 탈퇴 후에도 출신 구단 유지)
    player.postingFromTeamName = team.name;
    if (!Array.isArray(context.postingPool)) context.postingPool = [];
    if (!context.postingPool.some((p) => p.id === player.id)) context.postingPool.push(player);
    // [감사3] 통산 스냅샷 보존 — 기록실 통산에 남지 않던 잔여(감사9): 리그 영구 이탈 시점에 아카이브.
    if (KBO_GM && KBO_GM.Setup && typeof KBO_GM.Setup.archiveReleasedPoolExit === "function") {
      KBO_GM.Setup.archiveReleasedPoolExit(context, player, "MLB_POSTING", team.id);
    }
    if (player.nonFAContract && player.nonFAContract.active) {
      player.nonFAContract.active = false; // 포스팅 진출로 비FA 다년계약 자동 파기
      player.nonFAContract.voidedByPosting = true;
    }

    // 구단 예산에 포스팅 이적료 유입 — [PDF 함정 #3] 수입의 60%는 유보, 예산 반영은 최대 40%
    const feeManwon = candMeta.postingFeeManwon;
    const budgetCredit = Math.round(feeManwon * 0.4);
    team.budget = clamp((team.budget || 3000000) + budgetCredit, -7500000, 10000000);
    team.ownerTrust = clamp((team.ownerTrust || 60) + 12, 0, 100);
    team.fanRatio = clamp((team.fanRatio || 55) + 8, 0, 100);

    // [수정] 드래프트 클래스 성적용 스냅샷 — 포스팅으로 로스터에서 빠져도 Retro 합산에 남는다.
    //  kboWar = 지난 시즌들(career) + 이번 시즌(rec) WAR 합 (warSince 와 같은 기준).
    const priorKboWar = (player.career || []).reduce((s, c) => s + (Number(c && c.war) || 0), 0);
    const postedKboWar =
      Math.round((priorKboWar + (typeof player.getWar === "function" ? Number(player.getWar()) || 0 : 0)) * 10) / 10;

    const record = {
      year: context.currentYear || 2025,
      date: context.currentDate || `${context.currentYear}-12-05`,
      teamId: team.id,
      teamName: team.name,
      playerId: player.id,
      playerName: player.name,
      pos: player.pos,
      age: player.age,
      trueOvr: player.getTrueOvr(),
      draftInfo: player.draftInfo ? { ...player.draftInfo } : null,
      kboWar: postedKboWar,
      mlbTeam: candMeta.mlbSuitor,
      mlbContractTotalM: candMeta.mlbContractTotalM || 0,
      postingFeeManwon: feeManwon,
      postingFeeEok: candMeta.postingFeeEok,
      type: player.type || (["SP", "RP", "CP"].includes(player.pos) ? "pitcher" : "batter"),
      mlbSeasons: []
    };
    if (!Array.isArray(context.postingHistory)) context.postingHistory = [];
    context.postingHistory.push(record);

    return {
      ok: true,
      decision: "APPROVE",
      postingRecord: record,
      newBudget: team.budget,
      summary: `[MLB 포스팅 대형 타결!] ${team.name} 간판 ${player.name}(${player.pos}) 선수가 MLB '${candMeta.mlbSuitor}'와 계약하며 구단 금고에 포스팅 이적료 +${candMeta.postingFeeEok}억 원이 유입되었습니다!`
    };
  }

  /* ── MLB 포스팅 v2: 30일 다구단 입찰전 & 해외 활약 근황 ── */
  function seededRollExt(seedStr) {
    if (KBO_GM && KBO_GM.Events && typeof KBO_GM.Events.seededRoll === "function") {
      return KBO_GM.Events.seededRoll(seedStr);
    }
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

  function calcPostingFeeManwon(contractM) {
    const c = Math.max(1, Number(contractM) || 5);
    const feeM =
      c <= 25
        ? c * 0.2
        : c <= 50
          ? 25 * 0.2 + (c - 25) * 0.175
          : 25 * 0.2 + 25 * 0.175 + (c - 50) * 0.15;
    return round100(feeM * 1300);
  }

  function ensurePostingState(context) {
    if (!context) return { activePostings: [], postingHistory: [] };
    if (!Array.isArray(context.activePostings)) context.activePostings = [];
    if (!Array.isArray(context.postingHistory)) context.postingHistory = [];
    return { activePostings: context.activePostings, postingHistory: context.postingHistory };
  }

  function startMLBPosting(context, teamId, playerId) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };
    ensurePostingState(context);

    if (context.activePostings.some((ap) => ap && ap.playerId === playerId && ap.status === "BIDDING")) {
      return { ok: false, reason: "해당 선수는 이미 30일 MLB 포스팅 협상이 진행 중입니다." };
    }
    const player = team.getAllPlayers().find((p) => p.id === playerId);
    if (!player) return { ok: false, reason: "포스팅 대상 선수를 로스터에서 찾을 수 없습니다." };

    const cands = getMLBPostingCandidates(context, team.id);
    const cand = cands.find((c) => c.playerId === player.id);
    if (!cand) return { ok: false, reason: `${player.name} 선수에게는 현재 MLB 포스팅 제안이 없습니다.` };

    const year = Number(context.currentYear) || 2025;
    const startDate = String(context.currentDate || `${year}-11-05`).slice(0, 10);
    const deadlineDate = addDaysISO(startDate, 30);

    // 2~4개 MLB 구단 경쟁 입찰 구성 (결정론)
    const suitorCount = 2 + Math.floor(seededRollExt(`${year}:post:cnt:${player.id}`) * 3); // 2, 3, or 4
    const pool = MLB_DESTINATION_TEAMS.slice().sort(
      (a, b) => seededRollExt(`${year}:post:ord:${player.id}:${a}`) - seededRollExt(`${year}:post:ord:${player.id}:${b}`)
    );
    const chosen = pool.slice(0, suitorCount);
    const baseM = Math.max(6, Number(cand.mlbContractTotalM) || 20);
    const suitors = chosen.map((mlbTeam, idx) => {
      const rInit = seededRollExt(`${year}:post:init:${player.id}:${idx}`);
      const rMax = seededRollExt(`${year}:post:max:${player.id}:${idx}`);
      const bidM = Math.max(5, Math.round(baseM * (0.85 + rInit * 0.17)));
      const maxM = Math.max(bidM + 2, Math.round(baseM * (1.02 + rMax * 0.22)));
      return { team: mlbTeam, bidM, maxM };
    });
    suitors.sort((a, b) => b.bidM - a.bidM);
    const leader = suitors[0];
    const estFeeManwon = calcPostingFeeManwon(leader.bidM);

    const posting = {
      id: `POST_${year}_${player.id}`,
      year,
      teamId: team.id,
      teamName: team.name,
      playerId: player.id,
      playerName: player.name,
      pos: player.pos,
      type: player.type || (["SP", "RP", "CP"].includes(player.pos) ? "pitcher" : "batter"),
      age: player.age,
      trueOvr: cand.trueOvr,
      war: cand.war,
      startDate,
      deadlineDate,
      status: "BIDDING",
      round: 0,
      suitors,
      leadingTeam: leader.team,
      currentBidM: leader.bidM,
      estFeeEok: +(estFeeManwon / 10000).toFixed(1),
      log: [
        {
          date: startDate,
          text: `포스팅 공시 개시 (마감 ${deadlineDate}) · ${suitors.length}개 MLB 구단 관심 표명 · 초기 선두 ${leader.team} ($${leader.bidM}M)`
        }
      ]
    };

    context.activePostings.push(posting);
    return {
      ok: true,
      posting,
      summary: `[MLB 포스팅 공시] ${player.name}(${player.pos}) 30일 협상 시작! ${suitors.length}개 구단 입찰전 (선두 ${leader.team} $${leader.bidM}M)`
    };
  }

  function settleMLBPosting(context, posting) {
    if (!context || !posting) return { ok: false, outcome: "CANCELLED", message: "" };
    ensurePostingState(context);
    const team = context.getTeam(posting.teamId);
    const player = team ? team.getAllPlayers().find((p) => p.id === posting.playerId) : null;
    if (!team || !player) {
      posting.status = "CANCELLED";
      return { ok: false, outcome: "CANCELLED", message: "" };
    }

    const year = Number(posting.year || context.currentYear) || 2025;
    const signProb = (Number(posting.trueOvr) || 90) >= 92 ? 0.95 : 0.88;
    const roll = seededRollExt(`${year}:post:sign:${player.id}`);
    const curDate = String(context.currentDate || posting.deadlineDate || `${year}-12-05`).slice(0, 10);

    if (roll >= signProb) {
      // 협상 결렬 → 원소속 구단 잔류
      posting.status = "FAILED";
      player.postingRejectedYear = year;
      player.morale = clamp(Math.round(numOr(player.morale, 65) - 6), 0, 100);
      player.moraleReason = "MLB 포스팅 협상 결렬로 인한 아쉬움";
      const msg = `[MLB 포스팅 협상 결렬] ${team.name} ${player.name}(${player.pos}) 선수의 30일 포스팅 협상이 조건 불일치로 결렬되어 구단에 잔류합니다. (사기 -6)`;
      return { ok: true, outcome: "FAILED", type: "MLB_POSTING_FAILED", date: curDate, teamId: team.id, playerId: player.id, playerName: player.name, message: msg };
    }

    // 최종 타결
    posting.status = "SIGNED";
    const finalContractM = Math.max(5, Number(posting.currentBidM) || 20);
    const feeManwon = calcPostingFeeManwon(finalContractM);
    const feeEok = +(feeManwon / 10000).toFixed(1);
    const mlbTeam = posting.leadingTeam || MLB_DESTINATION_TEAMS[0];

    team.roster1G = team.roster1G.filter((p) => p.id !== player.id);
    team.roster2G = team.roster2G.filter((p) => p.id !== player.id);
    team.rosterDev = team.rosterDev.filter((p) => p.id !== player.id);
    player.status = "MLB_POSTED";
    player.teamId = "MLB";
    player.postingFromTeamId = team.id;
    player.postingFromTeamName = team.name;
    if (!Array.isArray(context.postingPool)) context.postingPool = [];
    if (!context.postingPool.some((p) => p.id === player.id)) context.postingPool.push(player);
    if (KBO_GM && KBO_GM.Setup && typeof KBO_GM.Setup.archiveReleasedPoolExit === "function") {
      KBO_GM.Setup.archiveReleasedPoolExit(context, player, "MLB_POSTING", team.id);
    }
    if (player.nonFAContract && player.nonFAContract.active) {
      player.nonFAContract.active = false;
      player.nonFAContract.voidedByPosting = true;
    }

    const budgetCredit = Math.round(feeManwon * 0.4);
    team.budget = clamp(numOr(team.budget, 3000000) + budgetCredit, -7500000, 10000000);
    team.ownerTrust = clamp(Math.round(numOr(team.ownerTrust, 60) + 12), 0, 100);
    team.fanRatio = clamp(Math.round(numOr(team.fanRatio, 55) + 8), 0, 100);

    const priorKboWar = (player.career || []).reduce((s, c) => s + (Number(c && c.war) || 0), 0);
    const postedKboWar =
      Math.round((priorKboWar + (typeof player.getWar === "function" ? Number(player.getWar()) || 0 : 0)) * 10) / 10;

    const record = {
      year,
      date: curDate,
      teamId: team.id,
      teamName: team.name,
      playerId: player.id,
      playerName: player.name,
      pos: player.pos,
      type: posting.type || player.type || (["SP", "RP", "CP"].includes(player.pos) ? "pitcher" : "batter"),
      age: player.age,
      trueOvr: posting.trueOvr || (typeof player.getTrueOvr === "function" ? player.getTrueOvr() : 90),
      draftInfo: player.draftInfo ? { ...player.draftInfo } : null,
      kboWar: postedKboWar,
      mlbTeam,
      mlbContractTotalM: finalContractM,
      biddersCount: (posting.suitors || []).length,
      bidders: (posting.suitors || []).map((s) => s.team),
      postingFeeManwon: feeManwon,
      postingFeeEok: feeEok,
      mlbSeasons: []
    };
    context.postingHistory.push(record);

    const msg = `[MLB 포스팅 대형 타결!] ${team.name} ${player.name}(${player.pos}) 선수가 ${record.biddersCount}개 구단 경쟁 끝에 '${mlbTeam}'와 총액 $${finalContractM}M 계약! 포스팅 이적료 +${feeEok}억 원(예산 반영 +${(budgetCredit / 10000).toFixed(1)}억).`;
    return {
      ok: true,
      outcome: "SIGNED",
      type: "MLB_POSTING_SIGNED",
      date: curDate,
      teamId: team.id,
      playerId: player.id,
      playerName: player.name,
      record,
      message: msg
    };
  }

  function advanceActivePostings(context, options = {}) {
    if (!context) return [];
    ensurePostingState(context);
    if (!context.activePostings.length) return [];

    const curDate = String(context.currentDate || "").slice(0, 10);
    const forceSettle = Boolean(options && options.forceSettle);
    const events = [];
    const remaining = [];

    context.activePostings.forEach((p) => {
      if (!p || p.status !== "BIDDING") return;
      const elapsed = diffDaysISO(p.startDate, curDate);

      // 10일차(round 1) · 20일차(round 2) 중간 입찰전 라운드
      const runBidRound = (roundNum) => {
        p.round = roundNum;
        (p.suitors || []).forEach((s, idx) => {
          const r = seededRollExt(`${p.year}:post:r${roundNum}:${p.playerId}:${idx}`);
          const step = Math.max(1, Math.round((s.maxM - s.bidM) * (0.35 + r * 0.45)));
          if (s.bidM < s.maxM) s.bidM = Math.min(s.maxM, s.bidM + step);
        });
        p.suitors.sort((a, b) => b.bidM - a.bidM);
        const leader = p.suitors[0];
        if (leader) {
          p.leadingTeam = leader.team;
          p.currentBidM = leader.bidM;
          p.estFeeEok = +(calcPostingFeeManwon(leader.bidM) / 10000).toFixed(1);
        }
        const label = roundNum === 1 ? "1차 중간 입찰" : "막판 경쟁 입찰";
        const logTxt = `${label}: ${p.leadingTeam} 선두 ($${p.currentBidM}M · 예상 이적료 ${p.estFeeEok}억)`;
        if (!Array.isArray(p.log)) p.log = [];
        p.log.push({ date: curDate, text: logTxt });
        events.push({
          type: "MLB_POSTING_UPDATE",
          date: curDate,
          teamId: p.teamId,
          playerId: p.playerId,
          playerName: p.playerName,
          posting: p,
          message: `[MLB 포스팅 ${label}] ${p.playerName}(${p.pos}) — ${p.leadingTeam} $${p.currentBidM}M 선두 (예상 이적료 ${p.estFeeEok}억)`
        });
      };

      if (!forceSettle && elapsed >= 10 && (p.round || 0) < 1) runBidRound(1);
      if (!forceSettle && elapsed >= 20 && (p.round || 0) < 2) runBidRound(2);

      if (forceSettle || curDate >= String(p.deadlineDate || "")) {
        const res = settleMLBPosting(context, p);
        if (res && res.ok && res.type) {
          events.push(res);
        }
      } else {
        remaining.push(p);
      }
    });

    context.activePostings = remaining;
    return events;
  }

  /** MLB 포스팅 진출 선수 연도별 해외 활약 근황 갱신 (연 1회 멱등 · 결정론) */
  function updateMLBAlumniSeasons(context, seasonYear) {
    if (!context) return [];
    ensurePostingState(context);
    const yr = Number(seasonYear || context.currentYear) || 2025;
    const updates = [];

    context.postingHistory.forEach((h) => {
      if (!h || !h.playerId) return;
      const tenure = yr - (Number(h.year) || yr);
      if (tenure < 1 || tenure > 8) return;
      if (!Array.isArray(h.mlbSeasons)) h.mlbSeasons = [];
      if (h.mlbSeasons.some((s) => Number(s.year) === yr)) return;

      const isPitcher = h.type === "pitcher" || ["SP", "RP", "CP"].includes(h.pos);
      const ovr = Number(h.trueOvr) || 90;
      const ageCurve = tenure <= 3 ? 1.0 : tenure <= 5 ? 0.94 : 0.85;
      const r1 = seededRollExt(`${yr}:mlb:a:${h.playerId}`);
      const r2 = seededRollExt(`${yr}:mlb:b:${h.playerId}`);
      const r3 = seededRollExt(`${yr}:mlb:c:${h.playerId}`);
      const basePerf = clamp(((ovr - 82) / 14) * ageCurve + (r1 - 0.45) * 0.7, 0.1, 1.35);

      let war = +(clamp(basePerf * 4.6 - 0.4, -0.5, 6.8)).toFixed(1);
      let summary = "";
      let highlight = "";

      if (isPitcher) {
        const era = +(clamp(4.8 - basePerf * 1.65 + (r2 - 0.5) * 0.6, 2.05, 5.45)).toFixed(2);
        const ip = Math.round(clamp(75 + basePerf * 95 + r3 * 25, 55, 205));
        const w = Math.max(2, Math.round((ip / 15) * (0.42 + basePerf * 0.25)));
        const l = Math.max(2, Math.round((ip / 16) * (0.55 - basePerf * 0.2)));
        summary = `${w}승 ${l}패 · ERA ${era.toFixed(2)} · ${ip}이닝 · WAR ${war.toFixed(1)}`;
        highlight =
          war >= 4.5 ? "사이영상 득표" : war >= 3.2 ? "MLB 올스타 선정" : war >= 1.5 ? "선발 로테이션 안착" : "불펜·트리플A 조정";
      } else {
        const avg = +(clamp(0.225 + basePerf * 0.068 + (r2 - 0.5) * 0.03, 0.205, 0.325)).toFixed(3);
        const hr = Math.round(clamp(5 + basePerf * 20 + r3 * 10, 3, 38));
        const ops = +(clamp(0.65 + basePerf * 0.22 + (r3 - 0.5) * 0.06, 0.61, 0.96)).toFixed(3);
        summary = `타율 ${avg.toFixed(3)} · ${hr}홈런 · OPS ${ops.toFixed(3)} · WAR ${war.toFixed(1)}`;
        highlight =
          war >= 4.5 ? "MLB 올스타 · MVP 득표" : war >= 3.0 ? "MLB 올스타 선정" : war >= 1.5 ? "빅리그 주전 안착" : "플래툰·트리플A 조정";
      }

      const rec = { year: yr, team: h.mlbTeam || "MLB", summary, highlight, war };
      h.mlbSeasons.push(rec);
      updates.push({ year: yr, playerName: h.playerName, mlbTeam: rec.team, summary, highlight, war });
    });

    return updates;
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 7. [PARK_CUSTOM] 홈구장 리모델링 및 파크 팩터 개조 (펜스 거리/높이 조절)
   * ═══════════════════════════════════════════════════════════════════════ */
  const PARK_REMODEL_PRESETS = {
    PITCHER_FORTRESS: {
      key: "PITCHER_FORTRESS",
      label: "투수 친화 요새화 (외야 펜스 5m 후진 & 4.5m 몬스터월 증축)",
      desc: "피홈런 억제력이 극대화되어 선발·불펜 평균자책점(ERA)을 크게 낮추는 투수 친화 구장으로 개조합니다.",
      costManwon: 150000, // 15억 원
      hr: 0.84,
      xbh: 0.94,
      hit: 0.97
    },
    SLUGGER_PARADISE: {
      key: "SLUGGER_PARADISE",
      label: "타자 친화 슬러거 파크 (좌우중간 펜스 당김 & 홈런 테라스 신설)",
      desc: "거포 군단의 장타력과 홈런 생산력을 극대화하여 다득점 야구와 관중 흥행을 유도합니다.",
      costManwon: 150000, // 15억 원
      hr: 1.18,
      xbh: 1.07,
      hit: 1.03
    },
    BALANCED_STANDARD: {
      key: "BALANCED_STANDARD",
      label: "메이저리그 표준 밸런스 리모델링 (정규 규격 & 최신 배수/잔디)",
      desc: "투타 유불리 없는 공정한 파크 팩터(1.00)와 쾌적한 관람 환경을 구축해 팬 민심(+5)을 높입니다.",
      costManwon: 100000, // 10억 원
      hr: 1.00,
      xbh: 1.00,
      hit: 1.00
    }
  };

  function remodelHomePark(context, teamId, presetKeyOrCustom = "PITCHER_FORTRESS") {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };

    let cost = 120000;
    let label = "커스텀 펜스 개조";
    let newHr = 1.0;
    let newXbh = 1.0;
    let newHit = 1.0;

    if (typeof presetKeyOrCustom === "string" && PARK_REMODEL_PRESETS[presetKeyOrCustom]) {
      const preset = PARK_REMODEL_PRESETS[presetKeyOrCustom];
      cost = preset.costManwon;
      label = preset.label;
      newHr = preset.hr;
      newXbh = preset.xbh;
      newHit = preset.hit;
    } else if (presetKeyOrCustom && typeof presetKeyOrCustom === "object") {
      cost = Number(presetKeyOrCustom.costManwon) || 120000;
      label = presetKeyOrCustom.label || "단장 직접 설계 파크 팩터 개조";
      newHr = +clamp(Number(presetKeyOrCustom.hr) || 1.0, 0.75, 1.30).toFixed(2);
      newXbh = +clamp(Number(presetKeyOrCustom.xbh) || 1.0, 0.85, 1.20).toFixed(2);
      newHit = +clamp(Number(presetKeyOrCustom.hit) || 1.0, 0.90, 1.12).toFixed(2);
    }

    // [수정] 같은 파크팩터 프리셋 재구매 차단 — 기존엔 parkPresetKey를 아무도 쓰지 않아
    //  개조 후에도 버튼이 활성 상태로 남았고, 연타하면 팬심 +5가 반복 적립되는 파밍이 가능했다(UI "현재 적용 중" 표시도 이 필드를 읽는다)
    if (typeof presetKeyOrCustom === "string" && team.parkPresetKey === presetKeyOrCustom) {
      return { ok: false, reason: "해당 파크팩터 프리셋은 이미 적용 중입니다. 다른 프리셋으로 변경할 수 있습니다." };
    }

    if (team.getAvailableBudget() - cost < 0) {
      return {
        ok: false,
        reason: `여유 예산(${(team.getAvailableBudget() / 10000).toFixed(1)}억)이 구장 개조 비용(${(cost / 10000).toFixed(1)}억)보다 부족합니다.`
      };
    }

    team.budget = clamp((team.budget || 3000000) - cost, -7500000, 10000000);
    team.parkPresetKey = typeof presetKeyOrCustom === "string" ? presetKeyOrCustom : "CUSTOM"; // [수정] 적용 정본 기록(재구매 차단·표시)
    team.park = {
      ...(team.park || { name: `${team.city} 구장`, dome: false }),
      hr: newHr,
      xbh: newXbh,
      hit: newHit,
      lastRemodeledYear: context.currentYear || 2025,
      remodelLabel: label
    };
    team.fanRatio = clamp((team.fanRatio || 55) + 5, 0, 100);

    const logItem = {
      year: context.currentYear || 2025,
      date: context.currentDate || `${context.currentYear}-01-15`,
      parkName: team.park.name,
      label,
      costManwon: cost,
      hr: newHr,
      xbh: newXbh,
      hit: newHit
    };
    if (!Array.isArray(team.parkRemodelHistory)) team.parkRemodelHistory = [];
    team.parkRemodelHistory.push(logItem);

    return {
      ok: true,
      park: team.park,
      costManwon: cost,
      remainingBudget: team.budget,
      summary: `[홈구장 리모델링 완료] '${team.park.name}' ${label} 적용! (홈런 팩터 ${newHr} · 장타 ${newXbh} · 안타 ${newHit})`
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 8. [FUTURES_DEV] 2군 맞춤형 육성 가이드라인 (선수별 집중 과제 지정)
   * ═══════════════════════════════════════════════════════════════════════ */
  const FUTURES_TRAINING_PROGRAMS = {
    VELO:      { key: "VELO",      role: "pitcher", statKey: "velo",     label: "구속 증속 바이오메카닉스 (구속 집중)" },
    CONTROL:   { key: "CONTROL",   role: "pitcher", statKey: "control",  label: "코너워크 영점 교정 (제구력 집중)" },
    NEW_PITCH: { key: "NEW_PITCH", role: "pitcher", statKey: "movement", label: "신구종 및 결정구 변화량 연마 (변화/구종 집중)" },
    STAMINA:   { key: "STAMINA",   role: "pitcher", statKey: "stamina",  label: "선발 이닝이팅 지구력 강화 (체력 집중)" },
    EYE:       { key: "EYE",       role: "batter",  statKey: "eye",      label: "스트라이크존 설정 & 볼삼비 개선 (선구안 집중)" },
    POWER:     { key: "POWER",     role: "batter",  statKey: "power",    label: "발사각 교정 & 웨이트 벌크업 (파워 집중)" },
    CONTACT:   { key: "CONTACT",   role: "batter",  statKey: "contact",  label: "배트 스피드 & 인플레이 타구 (컨택 집중)" },
    DEFENSE:   { key: "DEFENSE",   role: "batter",  statKey: "defense",  label: "수비 범위 & 베이스러닝 (수비·주루 집중)" }
  };

  const STAFF_AUTONOMY_MODES = {
    AUTONOMOUS: {
      key: "AUTONOMOUS",
      label: "현장 자율",
      weeklyTrustDelta: 2,
      directOrderPenalty: -6,
      coachEffMul: 1.08,
      convSpeedMul: 1.0,
      maxConversions: 2,
      mentorBonusProb: 0.15
    },
    COLLABORATIVE: {
      key: "COLLABORATIVE",
      label: "협의 운영",
      weeklyTrustDelta: 0,
      directOrderPenalty: -2,
      coachEffMul: 1.0,
      convSpeedMul: 1.0,
      maxConversions: 2,
      mentorBonusProb: 0.15
    },
    INTERVENTION: {
      key: "INTERVENTION",
      label: "프런트 주도",
      weeklyTrustDelta: -2,
      directOrderPenalty: -2,
      coachEffMul: 0.95,
      convSpeedMul: 1.25,
      maxConversions: 3,
      mentorBonusProb: 0.20
    }
  };

  function getStaffAutonomy(context) {
    const raw = context && context.staffAutonomy && typeof context.staffAutonomy === "object" ? context.staffAutonomy : null;
    const mode = raw && STAFF_AUTONOMY_MODES[raw.mode] ? raw.mode : "COLLABORATIVE";
    const modeSpec = STAFF_AUTONOMY_MODES[mode];
    const trust = raw && raw.trust != null && Number.isFinite(Number(raw.trust)) ? clamp(Math.round(Number(raw.trust)), 0, 100) : 65;
    let tier = "STABLE";
    let tierLabel = "안정";
    let trustEffMul = 1.0;
    let coachHireCostMul = 1.0;
    if (trust >= 75) {
      tier = "HIGH";
      tierLabel = "강한 신뢰";
      trustEffMul = 1.08;
    } else if (trust < 35) {
      tier = "FRICTION";
      tierLabel = "현장 마찰";
      trustEffMul = 0.90;
      coachHireCostMul = 1.15;
    }
    const effectiveDevMul = Math.round(modeSpec.coachEffMul * trustEffMul * 1000) / 1000;
    const recentLog = raw && Array.isArray(raw.recentLog) ? raw.recentLog.slice(0, 6) : [];
    return { mode, trust, tier, tierLabel, trustEffMul, effectiveDevMul, coachHireCostMul, modeSpec, recentLog };
  }

  function ensureStaffAutonomyState(context) {
    if (!context.staffAutonomy || typeof context.staffAutonomy !== "object") {
      context.staffAutonomy = { mode: "COLLABORATIVE", trust: 65, lastModeChangeDate: null, recentLog: [] };
    }
    if (!Array.isArray(context.staffAutonomy.recentLog)) {
      context.staffAutonomy.recentLog = [];
    }
    return context.staffAutonomy;
  }

  function adjustStaffTrust(context, delta, reason) {
    if (!context) return getStaffAutonomy(null);
    const sa = ensureStaffAutonomyState(context);
    const d = Math.round(Number(delta) || 0);
    const cur = sa.trust != null && Number.isFinite(Number(sa.trust)) ? Number(sa.trust) : 65;
    sa.trust = clamp(cur + d, 0, 100);
    if (d !== 0 && reason) {
      sa.recentLog.unshift({ date: context.currentDate || null, delta: d, reason: String(reason) });
      if (sa.recentLog.length > 6) sa.recentLog.length = 6;
    }
    return getStaffAutonomy(context);
  }

  function setStaffAutonomyMode(context, modeKey) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const key = String(modeKey || "").toUpperCase();
    if (!STAFF_AUTONOMY_MODES[key]) return { ok: false, reason: "지원하지 않는 현장 운영 기조입니다." };
    const sa = ensureStaffAutonomyState(context);
    if (sa.mode === key) return { ok: true, already: true, state: getStaffAutonomy(context) };
    const today = context.currentDate || null;
    const sameDay = Boolean(today && sa.lastModeChangeDate === today);
    sa.mode = key;
    if (!sameDay) {
      if (key === "INTERVENTION") adjustStaffTrust(context, -3, "프런트 주도 기조 전환");
      else if (key === "AUTONOMOUS") adjustStaffTrust(context, 3, "현장 자율 기조 전환");
    }
    sa.lastModeChangeDate = today;
    return { ok: true, already: false, state: getStaffAutonomy(context) };
  }

  function stepWeeklyStaffAutonomy(context) {
    if (!context) return { mode: "COLLABORATIVE", trust: 65, autoAssignedCount: 0 };
    const st = getStaffAutonomy(context);
    let autoAssignedCount = 0;
    if (st.mode === "AUTONOMOUS") {
      adjustStaffTrust(context, 2, "현장 자율 운영");
      const res = autoAssignFuturesTraining(context, context.userTeamId, { overwrite: false });
      autoAssignedCount = (res && res.assignedCount) || 0;
    } else if (st.mode === "COLLABORATIVE") {
      if (st.trust > 65) adjustStaffTrust(context, -1, "");
      else if (st.trust < 65) adjustStaffTrust(context, 1, "");
    } else if (st.mode === "INTERVENTION") {
      adjustStaffTrust(context, -2, "프런트 주도 누적 마찰");
    }
    const after = getStaffAutonomy(context);
    return { mode: after.mode, trust: after.trust, autoAssignedCount };
  }

  function setPlayerFuturesTraining(context, teamId, playerId, programKey, options = {}) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };

    const player = team.getAllPlayers().find((p) => p.id === playerId);
    if (!player) return { ok: false, reason: "선수를 찾을 수 없습니다." };

    // [수정·감사6] 빈 값 = 과제 해제 — UI '과제 선택' 옵션이 무반응이던 것(해제 API 부재)
    if (!programKey) {
      if (!player.trainingFocus) {
        return { ok: true, already: true, playerId: player.id, playerName: player.name, trainingFocus: null, summary: `${player.name} 선수는 수행 중인 집중 과제가 없습니다.` };
      }
      delete player.trainingFocus;
      return { ok: true, playerId: player.id, playerName: player.name, trainingFocus: null, summary: `[2군 맞춤 육성 해제] ${player.name} 선수의 집중 과제를 해제했습니다.` };
    }

    const prog = FUTURES_TRAINING_PROGRAMS[programKey];
    if (!prog) return { ok: false, reason: "유효하지 않은 훈련 프로그램입니다." };
    const playerRole = player.type === "pitcher" ? "pitcher" : "batter";
    if (prog.role && prog.role !== playerRole) {
      return { ok: false, reason: `${player.name}(${player.pos})은 ${playerRole === "pitcher" ? "투수" : "타자"}라서 '${prog.label}' 과제를 받을 수 없습니다.` };
    }

    // [수정·감사] 동일 과제 재지정은 무변경(멱등) — 기존엔 A→B→A 토글마다 사기 +3이 중첩되어 무한 파밍이 가능했다.
    if (player.trainingFocus === prog.key) {
      return { ok: true, already: true, playerId: player.id, playerName: player.name, trainingFocus: prog.key, summary: `${player.name} 선수는 이미 '${prog.label}' 과제 수행 중입니다.` };
    }
    player.trainingFocus = prog.key;
    player.morale = clamp((player.morale ?? 78) + 3, 0, 100);

    const opts = options && typeof options === "object" ? options : {};
    if (team.id === context.userTeamId && !opts.silent && !opts.autoAssign) {
      if (opts.fromStaffRecommendation === true) {
        adjustStaffTrust(context, 2, `현장 육성 추천 수락 (${player.name})`);
      } else {
        const pen = getStaffAutonomy(context).modeSpec.directOrderPenalty;
        adjustStaffTrust(context, pen, `2군 과제 직접 지시 (${player.name})`);
      }
    }

    return {
      ok: true,
      playerId: player.id,
      playerName: player.name,
      trainingFocus: prog.key,
      programLabel: prog.label,
      summary: `[2군 맞춤 육성 지정] ${player.name}(${player.pos}) → '${prog.label}' 집중 과제 설정 완료!`
    };
  }

  function pickOptimalTrainingProgram(p) {
    const st = (p && p.st) || {};
    if (p.type === "pitcher") {
      if ((st.control || 50) <= (st.velo || 50) - 5) return "CONTROL";
      if ((st.velo || 50) < 72) return "VELO";
      if (p.pos === "SP" && (st.stamina || 50) < 68) return "STAMINA";
      return "NEW_PITCH";
    }
    if ((st.eye || 50) < 58) return "EYE";
    if (["1B", "3B", "LF", "RF", "DH"].includes(p.pos)) return "POWER";
    if (["C", "SS", "2B", "CF"].includes(p.pos) && (st.defense || 50) < 68) return "DEFENSE";
    return "CONTACT";
  }

  function autoAssignFuturesTraining(context, teamId = null, options = {}) {
    if (!context) return { ok: false, assignedCount: 0 };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, assignedCount: 0 };
    const overwrite = Boolean(options && options.overwrite);

    const fPlayers = [...(team.roster2G || []), ...(team.rosterDev || [])];
    let assignedCount = 0;

    fPlayers.forEach((p) => {
      if (p.trainingFocus && !overwrite) return;
      p.trainingFocus = pickOptimalTrainingProgram(p);
      assignedCount += 1;
    });

    return {
      ok: true,
      assignedCount,
      totalFuturesPlayers: fPlayers.length,
      summary: `[2군 맞춤형 육성 일괄 배정] 2군·육성군 미지정 유망주 ${assignedCount}명에게 취약 능력치 기반 집중 과제를 설정했습니다!`
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 8-2. [DEV_STAFF_V2] 포지션·보직 전환, 베테랑 멘토링, 현장 추천 & 진단
   * ═══════════════════════════════════════════════════════════════════════ */
  const BATTER_CONVERSION_TARGETS = {
    C:  ["1B", "DH"],
    "1B": ["3B", "LF", "RF", "DH"],
    "2B": ["SS", "3B", "1B", "LF", "CF", "RF"],
    SS: ["2B", "3B", "1B", "LF", "CF", "RF"],
    "3B": ["1B", "2B", "SS", "LF", "RF", "DH"],
    LF: ["CF", "RF", "1B", "DH"],
    RF: ["CF", "LF", "1B", "DH"],
    CF: ["LF", "RF", "2B", "DH"],
    DH: ["1B", "LF", "RF"]
  };

  const MENTORSHIP_MAX_PAIRS = 3;
  const MENTOR_MIN_AGE = 29;
  const MENTOR_MIN_OVR = 68;
  const MENTEE_MAX_AGE = 24;

  const MENTOR_STAT_LABELS_PITCHER = {
    control: "제구",
    stuff: "구위",
    velo: "구속",
    stamina: "체력",
    movement: "무브먼트"
  };

  const MENTOR_STAT_LABELS_BATTER = {
    contact: "컨택",
    power: "파워",
    speed: "주력",
    defense: "수비",
    eye: "선구안"
  };

  function isPlayerInjured(p) {
    if (!p) return false;
    if (p.isInjured) return true;
    if (Number(p.injuryWeeks) > 0) return true;
    if (p.injury && (p.injury.active || Number(p.injury.weeksLeft) > 0)) return true;
    return false;
  }

  function getPlayerOvrValue(p) {
    if (!p) return 0;
    if (typeof p.getTrueOvr === "function") return p.getTrueOvr();
    return Number(p.ovr) || 0;
  }

  function getAllowedConversionTargets(player) {
    if (!player) return [];
    if (player.type === "pitcher") {
      return player.pos === "SP" ? ["RP"] : ["SP"];
    }
    const list = BATTER_CONVERSION_TARGETS[player.pos];
    return list ? list.slice() : [];
  }

  function startPositionConversion(context, teamId, playerId, targetPos, kind = "SUB", options = {}) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };
    const allPlayers = team.getAllPlayers();
    const player = allPlayers.find((p) => p.id === playerId);
    if (!player) return { ok: false, reason: "선수를 찾을 수 없습니다." };
    if (isPlayerInjured(player)) return { ok: false, reason: "부상 중인 선수는 포지션 전환을 시작할 수 없습니다." };
    if (player.militaryStatus === "SERVING") return { ok: false, reason: "군복무 중인 선수는 포지션 전환을 시작할 수 없습니다." };

    const target = String(targetPos || "").toUpperCase();
    if (!getAllowedConversionTargets(player).includes(target)) {
      return { ok: false, reason: `${player.name}(${player.pos})은 '${target}' 포지션으로 전환할 수 없습니다.` };
    }

    const convKind = String(kind || "SUB").toUpperCase() === "PRIMARY" ? "PRIMARY" : "SUB";
    if (convKind === "SUB" && Array.isArray(player.subPos) && player.subPos.includes(target)) {
      return { ok: false, reason: `${player.name} 선수는 이미 '${target}' 부포지션을 보유하고 있습니다.` };
    }

    const aut = getStaffAutonomy(context);
    const maxConv = aut.modeSpec.maxConversions;
    const activeCount = allPlayers.filter((p) => p.id !== player.id && p.posConversion).length;
    if (activeCount >= maxConv) {
      return { ok: false, reason: `동시 포지션 전환 한도(${maxConv}명)를 초과했습니다.` };
    }

    player.posConversion = {
      targetPos: target,
      kind: convKind,
      progress: 0,
      startedDate: context.currentDate || null
    };

    const opts = options && typeof options === "object" ? options : {};
    if (team.id === context.userTeamId && !opts.silent) {
      adjustStaffTrust(context, aut.modeSpec.directOrderPenalty, `포지션 전환 지시 (${player.name}→${target})`);
    }

    return {
      ok: true,
      conversion: player.posConversion,
      summary: `[포지션 전환 시작] ${player.name}(${player.pos}) → ${target} (${convKind === "PRIMARY" ? "주포지션" : "부포지션"})`
    };
  }

  function cancelPositionConversion(context, teamId, playerId) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };
    const player = team.getAllPlayers().find((p) => p.id === playerId);
    if (!player) return { ok: false, reason: "선수를 찾을 수 없습니다." };
    if (!player.posConversion) return { ok: false, reason: "진행 중인 포지션 전환이 없습니다." };
    delete player.posConversion;
    return { ok: true, summary: `[포지션 전환 취소] ${player.name} 선수의 포지션 전환을 취소했습니다.` };
  }

  function stepWeeklyPositionConversions(context, team) {
    if (!context || !team) return [];
    const aut = getStaffAutonomy(context);
    const defMul = team.getCoachEffect ? team.getCoachEffect("defGrowthMul") : 1.0;
    const completed = [];

    team.getAllPlayers().forEach((p) => {
      const conv = p && p.posConversion;
      if (!conv) return;
      if (isPlayerInjured(p) || p.militaryStatus === "SERVING") return;

      const baseStep = conv.kind === "PRIMARY" ? 9 : 14;
      const ageMul = (Number(p.age) || 25) <= 25 ? 1.15 : 1.0;
      conv.progress = Math.min(100, Math.round((Number(conv.progress) || 0) + baseStep * aut.modeSpec.convSpeedMul * ageMul * defMul));

      if (conv.progress >= 100) {
        if (!Array.isArray(p.subPos)) p.subPos = [];
        if (conv.kind === "SUB") {
          if (!p.subPos.includes(conv.targetPos)) p.subPos.push(conv.targetPos);
        } else {
          if (p.pos && p.pos !== conv.targetPos && p.type === "batter" && !p.subPos.includes(p.pos)) {
            p.subPos.push(p.pos);
          }
          p.pos = conv.targetPos;
          if (p.type === "pitcher") {
            p.role = conv.targetPos === "SP" ? "SP" : "RP";
          }
        }
        delete p.posConversion;
        completed.push({
          playerId: p.id,
          playerName: p.name,
          targetPos: conv.targetPos,
          kind: conv.kind
        });
      }
    });

    return completed;
  }

  function pickMentorFocusStat(mentor) {
    const labels = mentor && mentor.type === "pitcher" ? MENTOR_STAT_LABELS_PITCHER : MENTOR_STAT_LABELS_BATTER;
    const keys = Object.keys(labels);
    const st = (mentor && mentor.st) || {};
    let bestKey = keys[0];
    let bestVal = -Infinity;
    keys.forEach((k) => {
      const v = Number(st[k]) || 0;
      if (v > bestVal) {
        bestVal = v;
        bestKey = k;
      }
    });
    return { focusStat: bestKey, focusStatLabel: labels[bestKey] || bestKey };
  }

  function getMentorshipPairs(context) {
    if (!context || !Array.isArray(context.mentorshipPairs) || context.mentorshipPairs.length === 0) return [];
    const team = context.getTeam ? context.getTeam(context.userTeamId) : null;
    if (!team) return [];
    const byId = new Map(team.getAllPlayers().map((p) => [p.id, p]));
    const result = [];
    context.mentorshipPairs.forEach((pair) => {
      if (!pair) return;
      const mentor = byId.get(pair.mentorId);
      const mentee = byId.get(pair.menteeId);
      if (!mentor || !mentee) return;
      const labels = mentor.type === "pitcher" ? MENTOR_STAT_LABELS_PITCHER : MENTOR_STAT_LABELS_BATTER;
      result.push({
        mentorId: pair.mentorId,
        menteeId: pair.menteeId,
        mentorName: mentor.name,
        menteeName: mentee.name,
        focusStat: pair.focusStat,
        focusStatLabel: pair.focusStatLabel || labels[pair.focusStat] || pair.focusStat,
        startedDate: pair.startedDate || null
      });
    });
    return result;
  }

  function assignMentorship(context, mentorId, menteeId, options = {}) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam ? context.getTeam(context.userTeamId) : null;
    if (!team) return { ok: false, reason: "유저 구단을 찾을 수 없습니다." };
    if (!mentorId || !menteeId || mentorId === menteeId) {
      return { ok: false, reason: "멘토와 멘티는 서로 다른 선수여야 합니다." };
    }

    const byId = new Map(team.getAllPlayers().map((p) => [p.id, p]));
    const mentor = byId.get(mentorId);
    const mentee = byId.get(menteeId);
    if (!mentor || !mentee) return { ok: false, reason: "유저 구단 소속 선수만 멘토링에 배정할 수 있습니다." };
    if (mentor.type !== mentee.type) return { ok: false, reason: "투수와 타자는 서로 멘토링할 수 없습니다." };
    if ((Number(mentor.age) || 0) < MENTOR_MIN_AGE || getPlayerOvrValue(mentor) < MENTOR_MIN_OVR) {
      return { ok: false, reason: `멘토는 ${MENTOR_MIN_AGE}세 이상·OVR ${MENTOR_MIN_OVR} 이상이어야 합니다.` };
    }
    if ((Number(mentee.age) || 99) > MENTEE_MAX_AGE) {
      return { ok: false, reason: `멘티는 ${MENTEE_MAX_AGE}세 이하 유망주만 배정할 수 있습니다.` };
    }

    const existingRaw = Array.isArray(context.mentorshipPairs) ? context.mentorshipPairs : [];
    const validRaw = existingRaw.filter((p) => p && byId.has(p.mentorId) && byId.has(p.menteeId));
    if (validRaw.length >= MENTORSHIP_MAX_PAIRS) {
      return { ok: false, reason: `멘토링은 최대 ${MENTORSHIP_MAX_PAIRS}쌍까지 운영할 수 있습니다.` };
    }
    const busy = validRaw.some(
      (p) => p.mentorId === mentorId || p.menteeId === mentorId || p.mentorId === menteeId || p.menteeId === menteeId
    );
    if (busy) return { ok: false, reason: "이미 멘토링에 참여 중인 선수가 포함되어 있습니다." };

    const { focusStat, focusStatLabel } = pickMentorFocusStat(mentor);
    const pair = {
      mentorId,
      menteeId,
      focusStat,
      focusStatLabel,
      startedDate: context.currentDate || null
    };
    validRaw.push(pair);
    context.mentorshipPairs = validRaw;

    const opts = options && typeof options === "object" ? options : {};
    if (opts.fromStaffRecommendation === true) {
      adjustStaffTrust(context, 2, `현장 멘토링 추천 수락 (${mentor.name}→${mentee.name})`);
    } else if (!opts.silent) {
      adjustStaffTrust(context, getStaffAutonomy(context).modeSpec.directOrderPenalty, `멘토링 직접 배정 (${mentor.name}→${mentee.name})`);
    }

    return {
      ok: true,
      pair,
      summary: `[멘토링 배정] ${mentor.name} → ${mentee.name} (${focusStatLabel} 전수)`
    };
  }

  function removeMentorship(context, mentorId, menteeId) {
    if (!context || !Array.isArray(context.mentorshipPairs)) {
      return { ok: false, reason: "등록된 멘토링이 없습니다." };
    }
    const idx = context.mentorshipPairs.findIndex((p) => p && p.mentorId === mentorId && p.menteeId === menteeId);
    if (idx < 0) return { ok: false, reason: "해당 멘토링 페어를 찾을 수 없습니다." };
    context.mentorshipPairs.splice(idx, 1);
    return { ok: true, summary: "멘토링 페어를 해제했습니다." };
  }

  function stepWeeklyMentorship(context, team) {
    if (!context || !team || !Array.isArray(context.mentorshipPairs) || context.mentorshipPairs.length === 0) {
      return { bonusMap: {}, cleanedCount: 0 };
    }
    const byId = new Map(team.getAllPlayers().map((p) => [p.id, p]));
    const beforeLen = context.mentorshipPairs.length;
    const kept = context.mentorshipPairs.filter((p) => p && byId.has(p.mentorId) && byId.has(p.menteeId));
    const cleanedCount = beforeLen - kept.length;
    context.mentorshipPairs = kept;

    const bonusProb = getStaffAutonomy(context).modeSpec.mentorBonusProb;
    const bonusMap = {};
    kept.forEach((pair) => {
      const mentor = byId.get(pair.mentorId);
      const mentee = byId.get(pair.menteeId);
      const curMorale = Number.isFinite(Number(mentee.morale)) ? Number(mentee.morale) : 70;
      if (curMorale < 85) mentee.morale = Math.min(85, curMorale + 1);
      bonusMap[mentee.id] = {
        bonusProb,
        focusStat: pair.focusStat,
        mentorName: mentor.name
      };
    });

    return { bonusMap, cleanedCount };
  }

  function getStaffRecommendations(context) {
    if (!context) return [];
    const team = context.getTeam ? context.getTeam(context.userTeamId) : null;
    if (!team) return [];

    const recs = [];
    const futures = [...(team.roster2G || []), ...(team.rosterDev || [])];
    const unassigned = futures
      .filter((p) => p && !p.trainingFocus)
      .sort((a, b) => (Number(b.potential) || 75) - (Number(a.potential) || 75))
      .slice(0, 2);

    unassigned.forEach((p) => {
      const programKey = pickOptimalTrainingProgram(p);
      const prog = FUTURES_TRAINING_PROGRAMS[programKey];
      recs.push({
        type: "TRAINING",
        id: "TR:" + p.id,
        playerId: p.id,
        playerName: p.name,
        programKey,
        label: `${p.name}(${p.pos}) → ${prog ? prog.label : programKey}`,
        reason: `미지정 상위 유망주(잠재 ${p.potential || 75}) 취약 능력치 집중 육성`
      });
    });

    const activePairs = getMentorshipPairs(context);
    if (activePairs.length < MENTORSHIP_MAX_PAIRS) {
      const used = new Set();
      activePairs.forEach((pair) => {
        used.add(pair.mentorId);
        used.add(pair.menteeId);
      });
      const all = team.getAllPlayers().filter((p) => p && !used.has(p.id));
      const mentors = all
        .filter((p) => (Number(p.age) || 0) >= MENTOR_MIN_AGE && getPlayerOvrValue(p) >= MENTOR_MIN_OVR)
        .sort((a, b) => getPlayerOvrValue(b) - getPlayerOvrValue(a));
      const mentees = all
        .filter((p) => (Number(p.age) || 99) <= MENTEE_MAX_AGE)
        .sort((a, b) => (Number(b.potential) || 75) - (Number(a.potential) || 75));

      let picked = null;
      for (let i = 0; i < mentors.length && !picked; i++) {
        const mentor = mentors[i];
        const mentee = mentees.find((m) => m.id !== mentor.id && m.type === mentor.type);
        if (mentee) picked = { mentor, mentee };
      }
      if (picked) {
        const { mentor, mentee } = picked;
        recs.push({
          type: "MENTORSHIP",
          id: "MT:" + mentor.id + ":" + mentee.id,
          mentorId: mentor.id,
          menteeId: mentee.id,
          label: `${mentor.name} → ${mentee.name} 베테랑 멘토링`,
          reason: `베테랑(${mentor.age}세·OVR ${getPlayerOvrValue(mentor)})과 유망주(${mentee.age}세·잠재 ${mentee.potential || 75}) 매칭`
        });
      }
    }

    return recs;
  }

  function applyStaffRecommendation(context, rec) {
    if (!context || !rec) return { ok: false, reason: "추천안이 유효하지 않습니다." };
    if (rec.type === "TRAINING") {
      return setPlayerFuturesTraining(context, context.userTeamId, rec.playerId, rec.programKey, { fromStaffRecommendation: true });
    }
    if (rec.type === "MENTORSHIP") {
      return assignMentorship(context, rec.mentorId, rec.menteeId, { fromStaffRecommendation: true });
    }
    return { ok: false, reason: "지원하지 않는 추천 유형입니다." };
  }

  function getCallupReadinessList(context, teamId) {
    if (!context) return [];
    const team = context.getTeam ? context.getTeam(teamId || context.userTeamId) : null;
    if (!team) return [];

    const posBaseline = {};
    (team.roster1G || []).forEach((p) => {
      if (!p) return;
      const ovr = getPlayerOvrValue(p);
      if (posBaseline[p.pos] === undefined || ovr < posBaseline[p.pos]) {
        posBaseline[p.pos] = ovr;
      }
    });

    const futures = [...(team.roster2G || []), ...(team.rosterDev || [])];
    return futures.map((p) => {
      const ovr = getPlayerOvrValue(p);
      const baseline = posBaseline[p.pos] !== undefined ? posBaseline[p.pos] : 66;
      const gap = ovr - baseline;
      const injured = isPlayerInjured(p);
      // Player.cond는 배율(0.72~1.15)과 0~100 스케일 모두 대응
      const rawCond = p.cond == null ? 100 : Number(p.cond);
      const cond = rawCond <= 2 ? rawCond * 100 : rawCond;

      let readiness = "DEVELOPING";
      let label = "육성 필요";
      if (!injured && cond >= 60 && gap >= -2) {
        readiness = "READY";
        label = "즉시 콜업 가능";
      } else if (!injured && gap >= -7) {
        readiness = "CLOSE";
        label = "근접";
      }
      return {
        playerId: p.id,
        name: p.name,
        pos: p.pos,
        ovr,
        readiness,
        label,
        gap
      };
    });
  }

  function getCoachingSynergyReport(context, teamId) {
    if (!context) return null;
    const team = context.getTeam ? context.getTeam(teamId || context.userTeamId) : null;
    if (!team) return null;

    const aut = getStaffAutonomy(context);
    const pitBase = team.getCoachEffect ? team.getCoachEffect("pitTrainMul") : 1.0;
    const hitBase = team.getCoachEffect ? team.getCoachEffect("hitTrainMul") : 1.0;
    const defBase = team.getCoachEffect ? team.getCoachEffect("defGrowthMul") : 1.0;
    const round3 = (v) => Math.round(v * 1000) / 1000;

    let weakestPart = "DEFENSE";
    let recommendedRoleLabel = "수비·육성 코치";
    if (pitBase <= hitBase && pitBase <= defBase) {
      weakestPart = "PITCH";
      recommendedRoleLabel = "투수·불펜 코치";
    } else if (hitBase <= pitBase && hitBase <= defBase) {
      weakestPart = "HIT";
      recommendedRoleLabel = "타격 코치";
    }

    return {
      pitBase,
      hitBase,
      defBase,
      effectiveDevMul: aut.effectiveDevMul,
      effectivePitchMul: round3(pitBase * aut.effectiveDevMul),
      effectiveHitMul: round3(hitBase * aut.effectiveDevMul),
      effectiveDefMul: round3(defBase * aut.effectiveDevMul),
      weakestPart,
      recommendedRoleLabel
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 9. [MORALE_TRADE] 선수 사기(Morale) & 트레이드 공식 요구 시스템
   * ═══════════════════════════════════════════════════════════════════════ */
  function ensurePlayerMorale(player) {
    if (!player) return 75;
    if (!Number.isFinite(Number(player.morale))) {
      player.morale = 78;
    }
    player.morale = clamp(Math.round(player.morale), 0, 100);
    if (typeof player.tradeDemand !== "boolean") {
      player.tradeDemand = false;
    }
    if (!player.moraleReason) {
      player.moraleReason = "구단 생활 및 출전 기회에 만족 중";
    }
    return player.morale;
  }

  function updateWeeklyTeamMorale(context, options = {}) {
    if (!context || !Array.isArray(context.kboTeams)) return { tradeDemands: [] };
    const tradeDemands = [];

    context.kboTeams.forEach((team) => {
      const rec = team.record || { w: 0, l: 0 };
      const isWinningTeam = (rec.w || 0) >= (rec.l || 0);

      team.getAllPlayers().forEach((p) => {
        ensurePlayerMorale(p);
        const ovr = p.getTrueOvr();

        // 부상 복귀 유예 주간 차감 (부상 때문에 2군에 내려간 것은 어쩔 수 없는 일이라 불만으로 보지 않는다)
        if (p.injuryGraceWeeks > 0) p.injuryGraceWeeks -= 1;
        const injuredOrRecovering = Boolean((p.injury && p.injury.active) || p.injuryGraceWeeks > 0);

        // 1군 전력감(OVR 73+) 선수가 부상도 없는데 2군/육성군에 머물면 출전 기회 불만으로 사기 하락
        if (p.status !== "1GUN" && ovr >= 73 && !injuredOrRecovering) {
          p.morale = clamp(p.morale - 8, 15, 100);
          p.moraleReason = `1군급 기량(OVR ${ovr})에도 2군 강등·출전 기회 부족 불만`;
        } else if (p.status === "1GUN" && isWinningTeam) {
          p.morale = clamp(p.morale + 2, 15, 100);
          if (p.morale >= 65) {
            p.tradeDemand = false;
            p.moraleReason = "1군 주전 출전 및 팀 성적 호조로 사기 충만";
          }
        }

        // 사기가 회복되면 트레이드 요구를 해제하고 문구도 기본값으로 되돌린다
        if (p.morale >= 60 && p.tradeDemand) {
          p.tradeDemand = false;
          if (/트레이드 요청|불만/.test(p.moraleReason || "")) {
            p.moraleReason = "구단 생활 및 출전 기회에 만족 중";
          }
        }

        // 부상·복귀 유예 중인 선수는 2군에 있어도 트레이드 요구까지 하지는 않는다 (어쩔 수 없는 강등)
        if (p.morale <= 42 && !injuredOrRecovering) {
          if (!p.tradeDemand && (!p.moraleReason || /만족|사기 충만/.test(p.moraleReason))) {
            p.moraleReason = "출전 기회·팀 성적 불만 누적으로 트레이드 요청";
          }
          p.tradeDemand = true;
          if (team.id === context.userTeamId) {
            tradeDemands.push({
              playerId: p.id,
              name: p.name,
              pos: p.pos,
              age: p.age,
              status: p.status,
              trueOvr: ovr,
              morale: p.morale,
              reason: p.moraleReason
            });
          }
        }
      });
    });

    return { tradeDemands };
  }

  function getMoraleIssuePlayers(team) {
    if (!team) return [];
    return team
      .getAllPlayers()
      .filter((p) => {
        ensurePlayerMorale(p);
        return p.tradeDemand || p.morale <= 52 || (p.status !== "1GUN" && p.getTrueOvr() >= 73);
      })
      .sort((a, b) => a.morale - b.morale);
  }

  function resolvePlayerMoraleIssue(context, teamId, playerId, action = "PEP_TALK") {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };

    const player = team.getAllPlayers().find((p) => p.id === playerId);
    if (!player) return { ok: false, reason: "선수를 찾을 수 없습니다." };

    ensurePlayerMorale(player);

    if (action === "PROMOTE_1G") {
      if (player.status === "1GUN") {
        player.morale = clamp(player.morale + 20, 0, 100);
        player.tradeDemand = false;
        player.moraleReason = "단장 약속으로 1군 핵심 기용 보장";
        return {
          ok: true,
          player,
          summary: `[1군 주전 기용 약속] ${player.name}(${player.pos}) 선수의 사기가 ${player.morale}(으)로 회복되었으며 트레이드 요구를 철회했습니다!`
        };
      }
      // [수정·감사] 승격·강등도 정규 게이트(10일 재등록·IL·재활)를 경유 — 기존 직접 movePlayerStatus 는 잠금을 우회했다
      // [수정·3b] 첫 수정이 미정의 식별자(gm)를 참조해 ReferenceError 크래시 — 공용 접근자(getGM)로 교정.
      const gmMod = getGM();
      const guardedMove = (pid, status) =>
        gmMod && gmMod.Setup && typeof gmMod.Setup.movePlayerEntryWithForeignRule === "function"
          ? gmMod.Setup.movePlayerEntryWithForeignRule(context, team.id, pid, status)
          : team.movePlayerStatus(pid, status);
      // [감사3] 자리 만들기 강등은 '성공했을 때'만 기억 — 승격이 게이트에 걸리면 원복한다(거부 응답인데
      //  1군 최하위가 강등·공시일 부여된 채 남던 문제, 감사3 N1 실측). 2군 여유도 IL 제외 실정원으로 판정.
      let demotedForPromotion = null;
      if (team.roster1G.length >= entryRegLimit(team) && team.roster2G.filter((x) => !x.ilActive).length < 30) {
        // 1군 최하위 OVR 1명을 2군으로 내리고 콜업
        const lowest1G = team.roster1G.slice().sort((a, b) => a.getTrueOvr() - b.getTrueOvr())[0];
        if (lowest1G) {
          const dm = guardedMove(lowest1G.id, "2GUN");
          if (dm && dm.ok) demotedForPromotion = lowest1G;
        }
      }
      const mv = guardedMove(player.id, "1GUN");
      if (!mv || !mv.ok) {
        if (demotedForPromotion) {
          team.movePlayerStatus(demotedForPromotion.id, "1GUN");
          delete demotedForPromotion.registeredOutDate;
        }
        return mv && mv.reason ? mv : { ok: false, reason: "1군 승격 게이트(말소 10일·IL)에 걸렸습니다." };
      }
      player.morale = clamp(player.morale + 28, 0, 100);
      player.tradeDemand = false;
      player.moraleReason = "1군 전격 승격으로 사기 대폭 상승";
      return {
        ok: true,
        player,
        summary: `[1군 승격 & 사기 회복] ${player.name}(${player.pos}) 선수를 1군으로 승격하여 사기(${player.morale}) 회복 및 트레이드 요구를 해결했습니다!`
      };
    }

    // 기본: 단장 1:1 면담 및 특별 격려금(2,000만 원) 지급
    const bonusCost = 2000;
    team.budget = clamp((team.budget || 3000000) - bonusCost, -7500000, 10000000);
    player.morale = clamp(player.morale + 26, 0, 100);
    player.tradeDemand = false;
    player.moraleReason = "단장 1:1 면담 및 특별 인센티브 지급으로 갈등 봉합";

    return {
      ok: true,
      player,
      summary: `[단장 면담 완료] ${player.name}(${player.pos}) 선수와 1:1 면담 및 특별 격려금(2,000만원) 지급으로 사기(${player.morale}) 회복 및 트레이드 요구를 철회시켰습니다!`
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 10. [PROTECTION_UI] FA 20인/25인 & 2차 드래프트 35인 보호명단 작성 시스템
   * ═══════════════════════════════════════════════════════════════════════ */
  const PROTECTION_MODE_LIMITS = {
    FA_20:    { key: "FA_20",    limit: 20, label: "FA A등급 영입 대비 20인 보호명단" },
    FA_25:    { key: "FA_25",    limit: 25, label: "FA B등급 영입 대비 25인 보호명단" },
    DRAFT_35: { key: "DRAFT_35", limit: 35, label: "2차 드래프트 35인 보호명단" }
  };

  function ensureCustomProtectionStore(team) {
    if (!team.customProtectedIds || typeof team.customProtectedIds !== "object") {
      team.customProtectedIds = { FA_20: [], FA_25: [], DRAFT_35: [] };
    }
    ["FA_20", "FA_25", "DRAFT_35"].forEach((k) => {
      if (!Array.isArray(team.customProtectedIds[k])) team.customProtectedIds[k] = [];
    });
    return team.customProtectedIds;
  }

  function stoveSeasonKeyOfDate(isoDate, fallbackYear) {
    const s = String(isoDate || "");
    const y = Number(s.slice(0, 4)) || Number(fallbackYear) || 2025;
    const m = Number(s.slice(5, 7)) || 1;
    return m >= 10 ? y + 1 : y;
  }

  function resolveFAProtectionScope(curYearOrCtx) {
    if (curYearOrCtx && typeof curYearOrCtx === "object") {
      const curYear = Number(curYearOrCtx.currentYear) || 2025;
      const stoveKey = stoveSeasonKeyOfDate(curYearOrCtx.currentDate, curYear);
      return { ctx: curYearOrCtx, curYear, stoveKey };
    }
    const curYear = Number(curYearOrCtx) || 2025;
    return { ctx: null, curYear, stoveKey: curYear };
  }

  function isCurrentSeasonFASigned(p, scope) {
    if (!p) return false;
    if (p.status === "FA_POOL" || p.status === "FA") return true;
    const av = p.acquiredVia || null;
    if (av && av.type === "FA" && av.date && stoveSeasonKeyOfDate(av.date, scope.curYear) === scope.stoveKey) {
      return true;
    }
    if (scope.ctx && Array.isArray(scope.ctx.faSignedHistory)) {
      return scope.ctx.faSignedHistory.some(
        (r) =>
          r &&
          r.playerId === p.id &&
          (r.date ? stoveSeasonKeyOfDate(r.date, scope.curYear) === scope.stoveKey : Number(r.year) === scope.curYear)
      );
    }
    return false;
  }

  function isCurrentSeasonFACompensation(p, scope) {
    const av = p && p.acquiredVia;
    return Boolean(av && av.type === "FA_COMPENSATION" && av.date && stoveSeasonKeyOfDate(av.date, scope.curYear) === scope.stoveKey);
  }

  function isCurrentSeasonSecondaryDraft(p, scope) {
    const av = p && p.acquiredVia;
    return Boolean(av && av.type === "SECONDARY_DRAFT" && av.date && stoveSeasonKeyOfDate(av.date, scope.curYear) === scope.stoveKey);
  }

  // [규약 제177조 ① · 제178조] 2차 드래프트 35인 보호명단 자동 제외 기준 (UI·자동구성·본 지명 단일화)
  //   1. 입단 1~3년차 소속·육성·군보류선수 및 입단 4년차 중 군보류 이력이 있는 선수
  //   2. 당해 연도 FA, 외국인/아시아쿼터 선수
  //   3. 당해 연도 FA 계약 보상선수로 이적한 선수
  //   ※ 입단 5년차 이상 군보류 선수는 자동 제외가 아니므로 35인 보호명단에 넣어야 보호됨
  function isDraft35AutoExempt(p, curYearOrCtx) {
    if (!p) return true;
    const scope = resolveFAProtectionScope(curYearOrCtx);
    if (p.nationality && p.nationality !== "KOR") return true;
    if (p.isAsianQuarter) return true;
    // 입단 연차: 신인 드래프트 지명 연도 기준(9월 지명 → 다음 시즌 1년차), 지명 기록이 없으면 KBO 시즌 수
    const entryYears =
      p.draftInfo && Number.isFinite(Number(p.draftInfo.year))
        ? scope.curYear - Number(p.draftInfo.year)
        : Number(p.kboSeasons || 99);
    const hasMilitaryRecord = Boolean(
      p.enlistedDate || p.status === "MILITARY" || p.militaryStatus === "SERVING" || p.militaryStatus === "FULFILLED"
    );
    if (entryYears <= 3 || (entryYears === 4 && hasMilitaryRecord)) return true;
    if (isCurrentSeasonFASigned(p, scope)) return true;
    if (isCurrentSeasonFACompensation(p, scope)) return true;
    return false;
  }

  // [요청·규정] KBO FA 보호명단(20인/25인) 자동보호 사유 — 보호명단 정원에서 제외되며 보상 대상에서도 자동 제외
  function getFAAutoProtectReason(p, curYearOrCtx) {
    if (!p) return null;
    const scope = resolveFAProtectionScope(curYearOrCtx);
    if (p.status === "MILITARY" || p.militaryStatus === "SERVING") return "군보류";
    if (isCurrentSeasonFASigned(p, scope)) return "당해 FA";
    if (isCurrentSeasonFACompensation(p, scope)) return "FA 보상";
    if (isCurrentSeasonSecondaryDraft(p, scope)) return "2차 드래프트";
    return null;
  }

  // [규약 제172조 ⑧ · 제181조 ④] KBO FA 보호명단 제외 기준 — FA_20/FA_25 보호명단(20/25인) 정원에서 제외되고 보상 지명도 불가
  //   육성선수 · 외국인(아시아쿼터 포함) · 군 복무 중(군보류) · 당해년도 신인(2월 1일 이후 포함) ·
  //   당해년도 FA 계약/신분 · 당해년도 2차 드래프트 지명자 · 당해년도 FA 보상선수 영입자.
  function isFAProtectionExcluded(p, curYearOrCtx) {
    if (!p) return true;
    const scope = resolveFAProtectionScope(curYearOrCtx);
    if (p.nationality && p.nationality !== "KOR") return true;
    if (p.isAsianQuarter) return true;
    if (p.status === "YUKSEONG") return true; // 육성선수
    if (p.status === "MILITARY" || p.militaryStatus === "SERVING") return true; // 군 복무 중(군보류)
    if (isCurrentSeasonFASigned(p, scope)) return true; // 당해년도 FA 신분 · 당해 FA 계약선수
    // 9월 신인 드래프트 지명자는 draftInfo.year = 지명연도(예: 2025) → 다음 해(stoveKey=2026) 1~2월 FA 보상에서도 당해 연도 신인으로 제외
    if (p.draftInfo && Number(p.draftInfo.year) >= scope.stoveKey - 1) return true;
    if (isCurrentSeasonFACompensation(p, scope)) return true; // 당해년도 FA 보상선수 영입자
    if (isCurrentSeasonSecondaryDraft(p, scope)) return true; // 당해년도 2차 드래프트 지명자
    return false;
  }

  // 당해 FA 계약선수 · 군 복무(상무) 선수 · 당해 FA 보상선수 영입자 — 20/25인 명단 외 자동보호(해제 불가·보상 제외)
  function isFAAutoProtected(p, curYearOrCtx) {
    return Boolean(getFAAutoProtectReason(p, curYearOrCtx));
  }

  function autoFillProtectedPlayers(context, teamId, mode = "FA_20") {
    if (!context) return { ok: false, protectedIds: [] };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, protectedIds: [] };

    const store = ensureCustomProtectionStore(team);
    const spec = PROTECTION_MODE_LIMITS[mode] || PROTECTION_MODE_LIMITS.FA_20;
    const curYear = context.currentYear || 2025;
    if (
      spec.key === "DRAFT_35" &&
      team.id === context.userTeamId &&
      Number(context.secondaryDraftProtectLockedYear) === Number(curYear)
    ) {
      return {
        ok: false,
        locked: true,
        protectedIds: store.DRAFT_35.slice(),
        reason: `${curYear}년 2차 드래프트 35인 보호명단이 이미 최종 확정되어 변경할 수 없습니다.`
      };
    }
    const isFaMode = spec.key === "FA_20" || spec.key === "FA_25";

    // [요청·규정] FA 보호명단(20인/25인) — 자동보호(당해 FA 계약·군 복무·당해 FA 보상) 및 제외 대상은
    //  20/25인 정원 밖에서 자동 보호되므로 수동 보호명단(store)은 정원 전체를 일반 선수로 채운다.
    const roster = team.getAllPlayers();
    const seenAllIds = new Set();
    const allWithMilitary = [];
    [...roster, ...(Array.isArray(team.militaryList) ? team.militaryList : [])].forEach((p) => {
      if (p && !seenAllIds.has(p.id)) {
        seenAllIds.add(p.id);
        allWithMilitary.push(p);
      }
    });
    const autoProtectedCount = isFaMode
      ? allWithMilitary.filter((p) => isFAAutoProtected(p, context)).length
      : 0;
    const candidates = allWithMilitary
      .filter((p) => (isFaMode ? !isFAProtectionExcluded(p, context) : !isDraft35AutoExempt(p, context)))
      .sort((a, b) => {
        const va = a.getTrueOvr() * 0.62 + (a.potential || 70) * 0.38 - Math.max(0, a.age - 30) * 1.6;
        const vb = b.getTrueOvr() * 0.62 + (b.potential || 70) * 0.38 - Math.max(0, b.age - 30) * 1.6;
        return vb - va;
      });

    store[spec.key] = candidates.slice(0, spec.limit).map((p) => p.id);

    return {
      ok: true,
      mode: spec.key,
      limit: spec.limit,
      protectedIds: store[spec.key],
      autoProtectedCount,
      summary: `[${spec.label}] OVR·잠재력·연령 가치 기반 핵심 ${store[spec.key].length}명${autoProtectedCount ? ` (별도 자동보호 ${autoProtectedCount}명 제외)` : ""} — 자동 보호명단 작성이 완료되었습니다!`
    };
  }

  function getTeamProtectionState(context, teamId, mode = "FA_20") {
    if (!context) return null;
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return null;

    const store = ensureCustomProtectionStore(team);
    const spec = PROTECTION_MODE_LIMITS[mode] || PROTECTION_MODE_LIMITS.FA_20;
    const curYear = context.currentYear || 2025;
    const isFaMode = spec.key === "FA_20" || spec.key === "FA_25";

    // 로스터 + 군보류(상무) 선수 통합 (중복 제거) — 군 복무 선수도 자동보호 현황에 누락 없이 표시
    const seenIds = new Set();
    const allPlayers = [];
    [...team.getAllPlayers(), ...(Array.isArray(team.militaryList) ? team.militaryList : [])].forEach((p) => {
      if (p && !seenIds.has(p.id)) {
        seenIds.add(p.id);
        allPlayers.push(p);
      }
    });
    const playerById = new Map(allPlayers.map((p) => [p.id, p]));

    // 기존 저장 명단에서 이탈자 및 자동보호·제외 대상 정리
    store[spec.key] = store[spec.key].filter((id) => {
      const p = playerById.get(id);
      if (!p) return false;
      if (isFaMode && isFAProtectionExcluded(p, context)) return false;
      if (!isFaMode && isDraft35AutoExempt(p, context)) return false;
      return true;
    });
    if (store[spec.key].length === 0) {
      autoFillProtectedPlayers(context, team.id, spec.key);
    }

    const protectedSet = new Set(store[spec.key]);
    const autoExemptPlayers = [];
    const autoProtectedPlayers = [];
    const protectedPlayers = [];
    const exposedPlayers = [];

    allPlayers.forEach((p) => {
      if (isFaMode) {
        if (isFAAutoProtected(p, context)) {
          autoProtectedPlayers.push(p);
          return;
        }
        if (isFAProtectionExcluded(p, context)) {
          autoExemptPlayers.push(p);
          return;
        }
      } else if (isDraft35AutoExempt(p, context)) {
        autoExemptPlayers.push(p);
        return;
      }
      if (protectedSet.has(p.id)) {
        protectedPlayers.push(p);
      } else {
        exposedPlayers.push(p);
      }
    });

    exposedPlayers.sort((a, b) => b.getTrueOvr() - a.getTrueOvr());

    return {
      mode: spec.key,
      label: spec.label,
      limit: spec.limit,
      currentCount: protectedPlayers.length,
      autoExemptPlayers,
      autoProtectedPlayers,
      protectedPlayers,
      exposedPlayers,
      aiDangerTarget: exposedPlayers[0] || null
    };
  }

  function toggleProtectedPlayer(context, teamId, playerId, mode = "FA_20") {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };

    const store = ensureCustomProtectionStore(team);
    const spec = PROTECTION_MODE_LIMITS[mode] || PROTECTION_MODE_LIMITS.FA_20;
    const list = store[spec.key];
    const idx = list.indexOf(playerId);
    const curYear = context.currentYear || 2025;
    if (
      spec.key === "DRAFT_35" &&
      team.id === context.userTeamId &&
      Number(context.secondaryDraftProtectLockedYear) === Number(curYear)
    ) {
      return {
        ok: false,
        locked: true,
        reason: `${curYear}년 2차 드래프트 35인 보호명단이 이미 최종 확정되어 변경할 수 없습니다.`
      };
    }
    const targetPlayer =
      team.getAllPlayers().find((p) => p.id === playerId) ||
      (Array.isArray(team.militaryList) ? team.militaryList.find((p) => p.id === playerId) : null);

    if (spec.key === "FA_20" || spec.key === "FA_25") {
      if (targetPlayer && isFAProtectionExcluded(targetPlayer, context)) {
        const autoReason = getFAAutoProtectReason(targetPlayer, context);
        return {
          ok: false,
          autoProtected: Boolean(autoReason),
          reason: autoReason
            ? `[자동보호 · ${autoReason}] 20/25인 보호명단 정원 외 자동 보호 대상입니다. 별도로 등록하거나 해제할 수 없습니다.`
            : `[KBO 보호명단 규정] 육성선수·외국인·군 복무 중·당해년도 신인·당해년도 FA 계약선수·당해년도 2차 드래프트 지명자·당해년도 FA 보상선수 영입자는 20/25인 보호명단에서 자동 제외됩니다.`
        };
      }
    } else if (spec.key === "DRAFT_35" && targetPlayer && isDraft35AutoExempt(targetPlayer, context)) {
      return {
        ok: false,
        autoProtected: true,
        reason: `[KBO 2차 드래프트 규정 제178조] 입단 1~3년차(4년차 군보류 이력자 포함)·당해 FA·외국인·FA 보상 이적선수는 35인 보호명단 외 자동 제외 대상입니다.`
      };
    }

    // [감독 외압 보호 고정 체크] 감독 요구 수용으로 보호 고정(Locked)된 베테랑은 임의 해제 불가
    const mcState = team.managerConflictState;
    const lockedIds =
      mcState && mcState.lockedMandatePlayers && Array.isArray(mcState.lockedMandatePlayers[spec.key])
        ? mcState.lockedMandatePlayers[spec.key]
        : [];
    if (idx >= 0 && lockedIds.includes(playerId)) {
      return {
        ok: false,
        lockedByManager: true,
        reason: `[감독 보호 고정] 감독 외압 수용으로 필수 보호 고정된 베테랑 선수입니다. 해제할 수 없습니다.`
      };
    }

    if (idx >= 0) {
      list.splice(idx, 1);
      return { ok: true, action: "REMOVED", currentCount: list.length, limit: spec.limit };
    } else {
      if (list.length >= spec.limit) {
        return {
          ok: false,
          reason: `${spec.label} 정원(${spec.limit}명)이 가득 찼습니다. 기존 보호 선수를 먼저 해제한 뒤 추가하세요.`
        };
      }
      list.push(playerId);
      return { ok: true, action: "ADDED", currentCount: list.length, limit: spec.limit };
    }
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 11. [KBO_GM.ManagerConflict / KBO_GM.RealisticGM]
   *     감독 요구 및 프런트 갈등 외압 시스템
   *     1) 보호선수 명단 감독 외압 (PROTECTION_MANDATE)
   *     2) 트레이드 거부권 행사 및 정규시즌 핀포인트 수혈 공식 요청 (TRADE_DIRECTIVE)
   *     3) 감독 갈등 수치(Conflict Gauge) 및 3단계 파국 처리 (언론비판 → 청문회 → 위약금 경질)
   * ═══════════════════════════════════════════════════════════════════════ */
  const REPLACEMENT_MANAGER_CANDIDATES = [
    { name: "류지현", style: "육성", annualSalaryManwon: 40000, contractYears: 2, desc: "데이터·리빌딩 친화형 신임 감독" },
    { name: "김원형", style: "투수중심", annualSalaryManwon: 45000, contractYears: 2, desc: "마운드 재건 및 불펜 안정화 전문" },
    { name: "이종범", style: "공격야구", annualSalaryManwon: 42000, contractYears: 2, desc: "기동력과 화력 중심의 분위기 쇄신형" },
    { name: "홍원기", style: "균형", annualSalaryManwon: 40000, contractYears: 2, desc: "프런트 협업 및 유망주 중용 시스템 야구" }
  ];

  function ensureManagerConflictState(team) {
    if (!team) return null;
    const mgrObj = (team.coachingStaff && team.coachingStaff.manager) || {
      name: "한도훈",
      style: "베테랑중시"
    };
    if (!team.managerConflictState || typeof team.managerConflictState !== "object") {
      team.managerConflictState = {
        managerName: mgrObj.name || "한도훈",
        managerStyle: mgrObj.style || "베테랑중시",
        annualSalaryManwon: Number(mgrObj.annualSalaryManwon) || 50000, // 기본 연봉 5억 원 (50,000만 원)
        remainingContractYears: Number(mgrObj.remainingContractYears) || 2, // 기본 잔여 2년 (위약금 10억 원)
        managerTrust: 65, // 감독 신임도 (0~100, 20 이하 시 파국 1~3단계 발동)
        conflictGauge: 35, // 갈등 게이지 (100 - managerTrust)
        mediaLeakProb: 0.05, // 감독 언론 불만 유출 확률 (기본 5%, 거부 시 +35%p 가산)
        teamMoraleModifier: 0,
        crisisStage: 0, // 0: 정상, 1: 언론 프런트 공개 비판(fanRatio -15), 2: 자진사퇴 배수진 & 이사회 청문회, 3: 감독 경질 선택지 활성화
        stage1Triggered: false,
        stage2Triggered: false,
        stage3Triggered: false,
        canFireManager: false,
        lockedMandatePlayers: {
          FA_20: [],
          FA_25: [],
          DRAFT_35: []
        },
        pendingMandateModal: null,
        pendingTradeVetoModal: null,
        vetoRewardedIds: [],
        activeTradeDirectives: [],
        pendingBoardHearing: null,
        conflictLogs: []
      };
    }
    const st = team.managerConflictState;
    if (mgrObj && mgrObj.name) st.managerName = mgrObj.name;
    st.managerTrust = clamp(Math.round(Number(st.managerTrust) || 0), 0, 100);
    st.conflictGauge = clamp(100 - st.managerTrust, 0, 100);
    st.mediaLeakProb = +clamp(Number(st.mediaLeakProb) || 0.05, 0, 0.98).toFixed(2);
    st.canFireManager = Boolean(st.crisisStage >= 3 || st.managerTrust <= 20);
    // [수정·3b] 구상태 보강 — 필드가 없으면 12주차 지시서 생성(st.activeTradeDirectives.length)이 크래시한다.
    if (!Array.isArray(st.activeTradeDirectives)) st.activeTradeDirectives = [];
    // [수정·감사6] 거부권 신뢰도 보너스 수령 id — 구세이브 보강
    if (!Array.isArray(st.vetoRewardedIds)) st.vetoRewardedIds = [];
    // [수정·감사7] 구세이브(부분 객체) 보강 — conflictLogs(소비처 17곳)·지명 잠금·결정 모달 3종 기본값
    if (!Array.isArray(st.conflictLogs)) st.conflictLogs = [];
    if (!st.lockedMandatePlayers || typeof st.lockedMandatePlayers !== "object") {
      st.lockedMandatePlayers = { FA_20: [], FA_25: [], DRAFT_35: [] };
    } else {
      ["FA_20", "FA_25", "DRAFT_35"].forEach((k) => {
        if (!Array.isArray(st.lockedMandatePlayers[k])) st.lockedMandatePlayers[k] = [];
      });
    }
    if (st.pendingMandateModal === undefined) st.pendingMandateModal = null;
    if (st.pendingTradeVetoModal === undefined) st.pendingTradeVetoModal = null;
    if (st.pendingBoardHearing === undefined) st.pendingBoardHearing = null;
    return st;
  }

  function applyTeamMoraleDelta(team, delta) {
    if (!team || !delta) return 0;
    const all = team.getAllPlayers();
    all.forEach((p) => {
      ensurePlayerMorale(p);
      p.morale = clamp(Math.round((p.morale || 68) + delta), 0, 100);
    });
    const avg = all.length
      ? Math.round(all.reduce((s, p) => s + (p.morale || 68), 0) / all.length)
      : 68;
    team.teamMorale = avg;
    return avg;
  }

  /**
   * [스펙 3] 감독 갈등 수치(Conflict Gauge) 및 managerTrust <= 20 파국 1~3단계 처리
   */
  function evaluateConflictCrisis(context, teamId, options = {}) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };

    const st = ensureManagerConflictState(team);
    const rng = options.rng || Math.random;
    const curDate = context.currentDate || `${context.currentYear || 2025}-06-01`;
    const triggeredEvents = [];

    // 언론 불만 유출 확률 체크 (거부 등으로 mediaLeakProb 상승 시)
    if (options.checkMediaLeak && rng() < st.mediaLeakProb) {
      const leakDrop = st.managerTrust <= 20 ? 15 : 8;
      team.fanRatio = clamp(Math.round((team.fanRatio || 55) - leakDrop), 0, 100);
      const leakMsg = `[감독 언론 불만 유출] ${team.name} ${st.managerName} 감독, 익명 인터뷰서 "현장 의견 무시하는 프런트 독단 운영" 불만 토로 (팬 민심 -${leakDrop})`;
      st.conflictLogs.unshift({
        date: curDate,
        type: "MEDIA_LEAK",
        stage: st.crisisStage,
        message: leakMsg
      });
      triggeredEvents.push({ type: "MEDIA_LEAK", fanRatioDelta: -leakDrop, message: leakMsg });
    }

    // managerTrust가 20 초과면 위기 단계 해제/유지
    if (st.managerTrust > 20) {
      st.canFireManager = st.crisisStage >= 3;
      return {
        ok: true,
        inCrisis: false,
        managerTrust: st.managerTrust,
        conflictGauge: st.conflictGauge,
        crisisStage: st.crisisStage,
        canFireManager: st.canFireManager,
        triggeredEvents
      };
    }

    // ─────────────────────────────────────────────────────────────────────
    // managerTrust <= 20 진입 시 단계별 파국(1단계 -> 2단계 -> 3단계) 처리
    //  [수정] 2단계가 이번 호출에서 막 발동했다면 3단계는 다음 주기로 미룬다 — 청문회 분기(중재/결렬)가 설 자리를 보장
    // ─────────────────────────────────────────────────────────────────────
    let stage2JustTriggered = false;
    if (!st.stage1Triggered || st.crisisStage < 1) {
      // [1단계] 언론 인터뷰를 통한 프런트 야구 공개 비판 (팬 민심 fanRatio -15)
      st.stage1Triggered = true;
      st.crisisStage = Math.max(st.crisisStage, 1);
      const prevFan = team.fanRatio || 55;
      team.fanRatio = clamp(prevFan - 15, 0, 100);
      const msg1 = `[파국 1단계 · 언론 공개 비판] ${st.managerName} 감독(신임도 ${st.managerTrust}), 공식 기자회견서 "프런트의 탁상공론 야구가 팀을 망치고 있다" 직격탄! (팬 민심 ${prevFan} → ${team.fanRatio}, -15 하락)`;
      st.conflictLogs.unshift({
        date: curDate,
        type: "CRISIS_STAGE_1",
        stage: 1,
        fanRatioDelta: -15,
        message: msg1
      });
      triggeredEvents.push({
        stage: 1,
        type: "STAGE_1_MEDIA_CRITICISM",
        fanRatioDelta: -15,
        message: msg1
      });
    } else if (!st.stage2Triggered || st.crisisStage === 1 || options.advanceCrisisStage) {
      // [2단계] 감독 자진 사퇴 배수진 및 구단주 이사회 중재 청문회 개최
      stage2JustTriggered = true; // [수정] 같은 호출에서 3단계까지 연쇄 발동하지 않게(2·3단계 동시 발동 버그)
      st.stage2Triggered = true;
      st.crisisStage = Math.max(st.crisisStage, 2);
      const hearingObj = {
        id: `HEARING_${context.currentYear || 2025}_${Date.now()}`,
        date: curDate,
        managerName: st.managerName,
        managerTrust: st.managerTrust,
        title: `[파국 2단계] ${st.managerName} 감독 자진 사퇴 배수진 & 구단주 이사회 중재 청문회`,
        desc: `${st.managerName} 감독이 선수단 기용 및 로스터 편성 전권을 요구하며 자진 사퇴 배수진을 쳤습니다. 구단주 주재 긴급 이사회 중재 청문회가 소집되었습니다.`,
        options: [
          {
            code: "COMPROMISE",
            label: "현장 권한 존중 및 중재안 수용 (감독 신임도 +25 · 구단주 신임도 -5)"
          },
          {
            code: "ESCALATE_TO_STAGE_3",
            label: "프런트 원칙 고수 및 감독 인사권 발동 요청 (3단계 감독 경질 선택지 활성화)"
          }
        ],
        resolved: false
      };
      st.pendingBoardHearing = hearingObj;
      const msg2 = `[파국 2단계 · 이사회 중재 청문회] ${st.managerName} 감독이 자진 사퇴 배수진을 선언하여 구단주 이사회 중재 청문회가 개최되었습니다!`;
      st.conflictLogs.unshift({
        date: curDate,
        type: "CRISIS_STAGE_2",
        stage: 2,
        message: msg2
      });
      triggeredEvents.push({
        stage: 2,
        type: "STAGE_2_RESIGNATION_ULTIMATUM_HEARING",
        hearing: hearingObj,
        message: msg2
      });
    }

    if (st.managerTrust <= 10 || options.unlockDismissal || (st.stage2Triggered && !stage2JustTriggered)) {
      // [3단계] 단장의 감독 경질 선택지 활성화 (잔여 계약 위약금 예산 차감 조건)
      //  [수정] 신임도 ≤10 즉시 경질은 그대로, 2단계 경유 경로는 "다음 주기부터" — 기존엔 같은 호출에서 2·3단계가 동시 발동했다
      //  [감사3] 로그·이벤트는 '단계 진입' 시 1회만 — 파국 유지 중 매주 재발행되던 알림 스팸 제거(감사10·7·1 교차 실측).
      //   경질 시 플래그가 리셋되므로 2차 사이클은 다시 1회 발행된다(기존 로그 .some 가드의 비대칭도 함께 해소).
      const stage3FirstTime = !st.stage3Triggered;
      st.stage3Triggered = true;
      st.crisisStage = 3;
      st.canFireManager = true;
      const severanceManwon = st.remainingContractYears * st.annualSalaryManwon;
      const msg3 = `[파국 3단계 · 감독 경질 선택지 활성화] 감독-프런트 관계가 파국(신임도 ${st.managerTrust})에 달해 단장 직권 [감독 경질] 권한이 활성화되었습니다. (경질 시 잔여 ${st.remainingContractYears}년 위약금 ${(severanceManwon / 10000).toFixed(1)}억 원 예산 차감)`;
      if (stage3FirstTime) {
        st.conflictLogs.unshift({
          date: curDate,
          type: "CRISIS_STAGE_3",
          stage: 3,
          severanceManwon,
          message: msg3
        });
        triggeredEvents.push({
          stage: 3,
          type: "STAGE_3_DISMISSAL_ENABLED",
          canFireManager: true,
          severanceManwon,
          message: msg3
        });
      }
    }

    if (Array.isArray(context.pendingEvents) && triggeredEvents.length > 0) {
      pruneStaleConflictEvents(context); // [위생·감사6] 신규 적재 전 청소 — 연간 누적 상한
      triggeredEvents.forEach((ev) => {
        context.pendingEvents.push({
          id: `MGR_CRISIS_${curDate}_${ev.type}`,
          type: ev.type,
          teamId: team.id,
          resolved: false,
          ...ev
        });
      });
    }

    return {
      ok: true,
      inCrisis: true,
      managerTrust: st.managerTrust,
      conflictGauge: st.conflictGauge,
      crisisStage: st.crisisStage,
      canFireManager: st.canFireManager,
      severancePayManwon: st.remainingContractYears * st.annualSalaryManwon,
      pendingBoardHearing: st.pendingBoardHearing,
      triggeredEvents
    };
  }

  /**
   * [스펙 1] 보호선수 명단 감독 외압 (PROTECTION_MANDATE)
   * - FA 영입(20인/25인) 및 2차 드래프트(35인) 보호명단 제출 시 감독이 특정 베테랑/친분 선수의 필수 보호 요구 모달 이벤트 트리거
   */
  function triggerProtectionMandate(context, teamId, mode = "FA_20", options = {}) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };

    const st = ensureManagerConflictState(team);
    const store = ensureCustomProtectionStore(team);
    const spec = PROTECTION_MODE_LIMITS[mode] || PROTECTION_MODE_LIMITS.FA_20;

    if (!store[spec.key] || store[spec.key].length === 0) {
      autoFillProtectedPlayers(context, team.id, spec.key);
    }
    const currentProtectedSet = new Set(store[spec.key]);

    // 비보호 명단에 있거나 보호 커트라인 끝자락에 있는 베테랑/친분 선수(만 29세 이상 · 보호명단 제외/자동보호 대상 제외) 탐색
    const isFaModeMandate = spec.key === "FA_20" || spec.key === "FA_25";
    const allDomestic = team
      .getAllPlayers()
      .filter((p) => (isFaModeMandate ? !isFAProtectionExcluded(p, context) : !isDraft35AutoExempt(p, context)));

    let veteranTarget = allDomestic
      .filter((p) => !currentProtectedSet.has(p.id) && p.age >= 29)
      .sort((a, b) => b.age * 1.5 + b.getTrueOvr() - (a.age * 1.5 + a.getTrueOvr()))[0];

    if (!veteranTarget) {
      veteranTarget = allDomestic
        .filter((p) => p.age >= 28)
        .sort((a, b) => b.age - a.age)[0] || allDomestic[0];
    }

    // 베테랑을 강제 보호할 경우 밀려날 위험에 처하는 보호명단 내 최고 잠재력 유망주 산출
    const protectedPlayers = allDomestic.filter((p) => currentProtectedSet.has(p.id));
    const atRiskProspect =
      protectedPlayers
        .filter((p) => p.id !== (veteranTarget && veteranTarget.id) && p.age <= 25)
        .sort((a, b) => (b.potential || 75) - (a.potential || 75))[0] ||
      protectedPlayers[protectedPlayers.length - 1] ||
      null;

    const mandateEvent = {
      id: `MANDATE_${spec.key}_${context.currentYear || 2025}_${veteranTarget ? veteranTarget.id : "VET"}`,
      type: "PROTECTION_MANDATE",
      mode: spec.key,
      modeLabel: spec.label,
      limit: spec.limit,
      teamId: team.id,
      managerName: st.managerName,
      veteranPlayerId: veteranTarget ? veteranTarget.id : null,
      veteranPlayerName: veteranTarget ? veteranTarget.name : "고참 베테랑",
      veteranPos: veteranTarget ? veteranTarget.pos : "IF",
      veteranAge: veteranTarget ? veteranTarget.age : 34,
      veteranOvr: veteranTarget ? veteranTarget.getTrueOvr() : 68,
      atRiskProspectId: atRiskProspect ? atRiskProspect.id : null,
      atRiskProspectName: atRiskProspect ? atRiskProspect.name : "핵심 유망주",
      atRiskProspectPos: atRiskProspect ? atRiskProspect.pos : "SP",
      atRiskProspectPot: atRiskProspect ? atRiskProspect.potential : 88,
      title: `[감독 보호명단 외압] ${st.managerName} 감독의 베테랑 필수 보호 요구 (${spec.label})`,
      quote: `"단장님, ${veteranTarget ? veteranTarget.name : "베테랑"}(${veteranTarget ? veteranTarget.age : 34}세·${veteranTarget ? veteranTarget.pos : "주전"}) 선수는 우리 더그아웃의 정신적 지주이자 제가 신임하는 핵심 베테랑입니다. 이번 ${spec.label}에 무조건 포함시켜 주십시오!"`,
      effectsPreview: {
        accept: "managerTrust +15, teamMorale +5, 해당 베테랑 보호 고정 (유망주 풀림 리스크 가중)",
        reject: "managerTrust -25, 감독 언론 불만 유출 확률 +35%, 유망주 정상 보호"
      },
      resolved: false
    };

    st.pendingMandateModal = mandateEvent;
    if (Array.isArray(context.pendingEvents)) {
      context.pendingEvents.push(mandateEvent);
    }

    return {
      ok: true,
      mandateEvent
    };
  }

  /**
   * 보호선수 명단 감독 외압 수용(ACCEPT) 또는 거부(REJECT) 처리
   */
  function resolveProtectionMandate(context, teamId, decision = "ACCEPT", mode = null) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };

    const st = ensureManagerConflictState(team);
    const store = ensureCustomProtectionStore(team);
    const activeModal =
      st.pendingMandateModal ||
      triggerProtectionMandate(context, team.id, mode || "FA_20").mandateEvent;
    const targetMode = mode || (activeModal && activeModal.mode) || "FA_20";
    const spec = PROTECTION_MODE_LIMITS[targetMode] || PROTECTION_MODE_LIMITS.FA_20;
    const curDate = context.currentDate || `${context.currentYear || 2025}-11-01`;

    if (store[spec.key].length === 0) {
      autoFillProtectedPlayers(context, team.id, spec.key);
    }

    const vetId = activeModal && activeModal.veteranPlayerId;
    const vetName = (activeModal && activeModal.veteranPlayerName) || "베테랑 선수";
    let exposedProspectName = (activeModal && activeModal.atRiskProspectName) || null;

    if (decision === "ACCEPT") {
      // [수용]: managerTrust +15, teamMorale +5, 해당 베테랑 보호 고정 (유망주 풀림 리스크 가중)
      st.managerTrust = clamp(st.managerTrust + 15, 0, 100);
      st.conflictGauge = clamp(100 - st.managerTrust, 0, 100);
      st.teamMoraleModifier = (st.teamMoraleModifier || 0) + 5;
      const newTeamMorale = applyTeamMoraleDelta(team, 5);

      if (vetId) {
        if (!store[spec.key].includes(vetId)) {
          if (store[spec.key].length >= spec.limit) {
            // 유망주 1명이 보호명단에서 밀려나 비보호 노출됨
            const bumpIdx =
              activeModal && activeModal.atRiskProspectId
                ? store[spec.key].indexOf(activeModal.atRiskProspectId)
                : -1;
            if (bumpIdx >= 0) {
              store[spec.key].splice(bumpIdx, 1);
            } else {
              const removedId = store[spec.key].pop();
              const removedPlr = team.getAllPlayers().find((p) => p.id === removedId);
              if (removedPlr) exposedProspectName = removedPlr.name;
            }
          }
          store[spec.key].unshift(vetId);
        }
        if (!Array.isArray(st.lockedMandatePlayers[spec.key])) {
          st.lockedMandatePlayers[spec.key] = [];
        }
        if (!st.lockedMandatePlayers[spec.key].includes(vetId)) {
          st.lockedMandatePlayers[spec.key].push(vetId);
        }
      }

      if (activeModal) activeModal.resolved = true;
      st.pendingMandateModal = null;

      const summary = `[감독 외압 수용] ${st.managerName} 감독 요구를 수용하여 베테랑 ${vetName} 선수를 ${spec.label}에 필수 보호 고정했습니다! (감독 신임도 +15 → ${st.managerTrust}, 팀 사기 +5 → ${newTeamMorale}${
        exposedProspectName ? `, 유망주 ${exposedProspectName} 비보호 노출 리스크 발생` : ""
      })`;
      st.conflictLogs.unshift({
        date: curDate,
        type: "PROTECTION_MANDATE_ACCEPT",
        decision: "ACCEPT",
        message: summary
      });

      return {
        ok: true,
        decision: "ACCEPT",
        managerTrust: st.managerTrust,
        conflictGauge: st.conflictGauge,
        teamMorale: newTeamMorale,
        lockedPlayerId: vetId,
        exposedProspectName,
        summary
      };
    } else {
      // [거부]: managerTrust -25, 감독 언론 불만 유출 확률 +35%, 유망주 정상 보호
      st.managerTrust = clamp(st.managerTrust - 25, 0, 100);
      st.conflictGauge = clamp(100 - st.managerTrust, 0, 100);
      st.mediaLeakProb = +clamp(st.mediaLeakProb + 0.35, 0, 0.98).toFixed(2);

      if (vetId && Array.isArray(st.lockedMandatePlayers[spec.key])) {
        st.lockedMandatePlayers[spec.key] = st.lockedMandatePlayers[spec.key].filter((id) => id !== vetId);
      }
      // 유망주 정상 보호 보장
      if (
        activeModal &&
        activeModal.atRiskProspectId &&
        !store[spec.key].includes(activeModal.atRiskProspectId)
      ) {
        if (vetId && store[spec.key].includes(vetId)) {
          store[spec.key] = store[spec.key].filter((id) => id !== vetId);
        } else if (store[spec.key].length >= spec.limit) {
          store[spec.key].pop();
        }
        store[spec.key].push(activeModal.atRiskProspectId);
      }

      if (activeModal) activeModal.resolved = true;
      st.pendingMandateModal = null;

      const crisisRes = evaluateConflictCrisis(context, team.id, { checkMediaLeak: true });
      const summary = `[감독 외압 거부] ${st.managerName} 감독의 베테랑(${vetName}) 보호 요구를 거부하고 유망주를 정상 보호했습니다. (감독 신임도 -25 → ${st.managerTrust}, 언론 불만 유출 확률 +35% → ${Math.round(
        st.mediaLeakProb * 100
      )}%)`;
      st.conflictLogs.unshift({
        date: curDate,
        type: "PROTECTION_MANDATE_REJECT",
        decision: "REJECT",
        message: summary
      });

      return {
        ok: true,
        decision: "REJECT",
        managerTrust: st.managerTrust,
        conflictGauge: st.conflictGauge,
        mediaLeakProb: st.mediaLeakProb,
        crisisReport: crisisRes,
        summary
      };
    }
  }

  /**
   * [스펙 2-A] 단장이 OVR 상위 핵심 선수를 트레이드 카드로 지정 시 감독의 [트레이드 거부권 행사] 판정
   */
  function checkManagerTradeVeto(context, teamId, outgoingPlayerIds = [], options = {}) {
    if (!context) return { vetoed: false };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { vetoed: false };

    const st = ensureManagerConflictState(team);
    const ids = Array.isArray(outgoingPlayerIds) ? outgoingPlayerIds : [outgoingPlayerIds];
    if (ids.length === 0) return { vetoed: false };

    const allPlayersSorted = team
      .getAllPlayers()
      .slice()
      .sort((a, b) => b.getTrueOvr() - a.getTrueOvr());
    const topCoreIds = new Set(allPlayersSorted.slice(0, 6).map((p) => p.id));

    const coreTarget = allPlayersSorted.find(
      (p) => ids.includes(p.id) && (topCoreIds.has(p.id) || p.getTrueOvr() >= 75)
    );

    if (!coreTarget) {
      return { vetoed: false };
    }

    const vetoEvent = {
      id: `TRADE_VETO_${context.currentYear || 2025}_${coreTarget.id}`,
      type: "TRADE_DIRECTIVE_VETO",
      teamId: team.id,
      managerName: st.managerName,
      playerId: coreTarget.id,
      playerName: coreTarget.name,
      pos: coreTarget.pos,
      age: coreTarget.age,
      ovr: coreTarget.getTrueOvr(),
      outgoingPlayerIds: ids,
      title: `[감독 트레이드 거부권 행사!] ${st.managerName} 감독, 핵심 전력 ${coreTarget.name}(OVR ${coreTarget.getTrueOvr()}) 트레이드 반대`,
      quote: `"단장님! ${coreTarget.name}(${coreTarget.pos} · OVR ${coreTarget.getTrueOvr()}) 선수는 우리 팀 라인업의 핵심 기둥입니다. 이 선수를 내보내는 트레이드는 현장 감독으로서 절대 동의할 수 없습니다! 거부권을 행사합니다!"`,
      resolved: false
    };

    st.pendingTradeVetoModal = vetoEvent;
    if (
      Array.isArray(context.pendingEvents) &&
      !context.pendingEvents.some((e) => e && e.id === vetoEvent.id)
    ) {
      // [수정·감사6] 같은 거부권 id는 1건만 — 제안→철회 루프마다 이벤트가 누적되던 것
      context.pendingEvents.push(vetoEvent);
    }

    return {
      vetoed: true,
      vetoEvent,
      player: coreTarget,
      reason: vetoEvent.title
    };
  }

  /**
   * 감독 트레이드 거부권에 대한 단장 결정 (WITHDRAW_TRADE: 철회 수용 / FORCE_TRADE: 직권 강행)
   */
  function resolveTradeVeto(context, teamId, decision = "WITHDRAW_TRADE") {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };

    const st = ensureManagerConflictState(team);
    const curDate = context.currentDate || `${context.currentYear || 2025}-06-15`;
    const activeVeto = st.pendingTradeVetoModal;
    // [수정·감사6] 대기 중 거부권이 없으면 결정 불가 — 철회 버튼 반복으로 신임도 +10을 파밍하던 경로 차단
    if (!activeVeto) return { ok: false, reason: "대기 중인 감독 거부권이 없습니다." };
    const targetName = activeVeto.playerName || "핵심 주전 선수";

    if (decision === "WITHDRAW_TRADE") {
      // 같은 거부권에 대한 신임도 보너스는 1회만
      if (!st.vetoRewardedIds.includes(activeVeto.id)) {
        st.vetoRewardedIds.push(activeVeto.id);
        st.managerTrust = clamp(st.managerTrust + 10, 0, 100);
      }
      st.conflictGauge = clamp(100 - st.managerTrust, 0, 100);
      activeVeto.resolved = true;
      st.pendingTradeVetoModal = null;

      const msg = `[트레이드 거부권 수용] ${st.managerName} 감독의 거부권을 존중하여 ${targetName} 트레이드 카드를 철회했습니다. (감독 신임도 +10 → ${st.managerTrust})`;
      st.conflictLogs.unshift({
        date: curDate,
        type: "TRADE_VETO_RESPECTED",
        message: msg
      });
      return {
        ok: true,
        decision: "WITHDRAW_TRADE",
        allowTradeExecution: false,
        managerTrust: st.managerTrust,
        conflictGauge: st.conflictGauge,
        summary: msg
      };
    } else {
      // 단장 직권으로 트레이드 강행 (FORCE_TRADE)
      st.managerTrust = clamp(st.managerTrust - 25, 0, 100);
      st.conflictGauge = clamp(100 - st.managerTrust, 0, 100);
      st.mediaLeakProb = +clamp(st.mediaLeakProb + 0.35, 0, 0.98).toFixed(2);
      if (activeVeto) activeVeto.resolved = true;
      st.pendingTradeVetoModal = null;

      const crisisRes = evaluateConflictCrisis(context, team.id, { checkMediaLeak: true });
      const msg = `[단장 직권 트레이드 강행] ${st.managerName} 감독의 거부권을 기각하고 ${targetName} 트레이드를 직권 승인했습니다! (감독 신임도 -25 → ${st.managerTrust}, 언론 불만 유출 확률 +35%)`;
      st.conflictLogs.unshift({
        date: curDate,
        type: "TRADE_VETO_OVERRIDDEN",
        message: msg
      });
      return {
        ok: true,
        decision: "FORCE_TRADE",
        allowTradeExecution: true,
        managerTrust: st.managerTrust,
        conflictGauge: st.conflictGauge,
        mediaLeakProb: st.mediaLeakProb,
        crisisReport: crisisRes,
        summary: msg
      };
    }
  }

  /**
   * 지난 시즌 PENDING 감독 공문 일괄 만료 — 당해 연도(id 접두 `DIRECTIVE_<년도>_`)가 아닌 PENDING 을 EXPIRED 로.
   * 연도 간 누적 차단의 단일 정본(발행·이행·기각 시점 + 연말 gm-setup 일괄이 공용). 만료 건수 반환.
   */
  function expireStaleTradeDirectives(context, team) {
    const st = team && team.managerConflictState;
    if (!st || !Array.isArray(st.activeTradeDirectives)) return 0;
    const yearTag = `DIRECTIVE_${(context && context.currentYear) || 2025}_`;
    let expired = 0;
    st.activeTradeDirectives.forEach((d) => {
      if (d && d.status === "PENDING" && String(d.id || "").indexOf(yearTag) !== 0) {
        d.status = "EXPIRED";
        expired += 1;
      }
    });
    return expired;
  }

  /**
   * [스펙 2-B] 정규시즌 중반 감독의 약점 포지션(불펜/포수 등) 베테랑 즉시전력감 핀포인트 트레이드 영입 공식 문서 요청
   */
  function generateMidseasonTradeDirective(context, teamId, options = {}) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };

    const st = ensureManagerConflictState(team);
    const curDate = context.currentDate || `${context.currentYear || 2025}-06-15`;
    const curWeek = context.currentWeek || 12;

    // [수정·감사] 지난 시즌 미처리 공문 만료 — 연도 간 누적(영입 1건으로 복수 문서 이행 +18×N)을 차단
    expireStaleTradeDirectives(context, team);
    // [수정·감사] 발행 창구 제한 — 정규시즌 중반(12주차)부터. 기존엔 1월 오프시즌에도 발행·즉시 이행이 가능했다.
    if (!(Number(curWeek) >= 12 && Number(curWeek) <= 25)) {
      return { ok: false, reason: "감독 수혈 요청서는 정규시즌 중반(12주차~시즌 말)에만 발행됩니다." };
    }

    // [수정] 같은 해 요청서가 이미 있으면 새로 발행하지 않는다 — 연타·재진입 중복 적재 방지(기존) +
    //  감사 보강: 이행/기각 완료 후 재발행(연 1회 원장)도 차단
    const sameYearDoc = (st.activeTradeDirectives || []).find(
      (d) => d && String(d.id || "").indexOf(`DIRECTIVE_${context.currentYear || 2025}_`) === 0
    );
    if (sameYearDoc) {
      if (sameYearDoc.status === "PENDING") return { ok: true, reused: true, directive: sameYearDoc };
      return {
        ok: false,
        reason: `올해 감독 요청서(${sameYearDoc.docNumber || sameYearDoc.id})는 이미 ${
          sameYearDoc.status === "FULFILLED" ? "이행 완료" : "기각"
        }되었습니다 — 새 요청서는 다음 시즌에 발행됩니다.`
      };
    }

    // 구단 1군 포지션 그룹별 평균 OVR을 분석해 가장 취약한 포지션(불펜 RP/CP, 포수 C, 유격수 SS, 선발 SP 등) 도출
    const posGroups = [
      { code: "RP", label: "필승조 불펜 투수(RP/CP)", matchPos: ["RP", "CP"] },
      { code: "C", label: "주전급 안방마님 포수(C)", matchPos: ["C"] },
      { code: "SS", label: "내야 사령관 유격수/2루수(SS/2B)", matchPos: ["SS", "2B"] },
      { code: "SP", label: "이닝이터 선발 투수(SP)", matchPos: ["SP"] },
      { code: "CF", label: "중견수/외야 수비 핵(CF/OF)", matchPos: ["CF", "LF", "RF"] }
    ];

    let weakestGroup = posGroups[0];
    let lowestAvg = 999;

    posGroups.forEach((grp) => {
      const groupPlayers = team.roster1G.filter((p) => grp.matchPos.includes(p.pos));
      const avg = groupPlayers.length
        ? groupPlayers.reduce((s, p) => s + p.getTrueOvr(), 0) / groupPlayers.length
        : 60;
      if (avg < lowestAvg) {
        lowestAvg = avg;
        weakestGroup = grp;
      }
    });

    // 타 구단에서 해당 약점 포지션의 베테랑 즉시전력감(만 28세 이상, OVR 72+) 추천 타깃 탐색
    const recommendedTargets = [];
    (context.kboTeams || []).forEach((otherTeam) => {
      if (otherTeam.id === team.id) return;
      otherTeam.getAllPlayers().forEach((p) => {
        if (
          weakestGroup.matchPos.includes(p.pos) &&
          p.age >= 28 &&
          p.getTrueOvr() >= 71 &&
          (!p.injury || !p.injury.active)
        ) {
          recommendedTargets.push({
            teamId: otherTeam.id,
            teamName: otherTeam.name,
            playerId: p.id,
            playerName: p.name,
            pos: p.pos,
            age: p.age,
            ovr: p.getTrueOvr(),
            salaryManwon: p.salary || 12000
          });
        }
      });
    });
    recommendedTargets.sort((a, b) => b.ovr - a.ovr);
    const topTarget = recommendedTargets[0] || null;

    const directiveDoc = {
      id: `DIRECTIVE_${context.currentYear || 2025}_W${curWeek}_${weakestGroup.code}`,
      docNumber: `제${context.currentYear || 2025}-현장요청-${String(st.activeTradeDirectives.length + 1).padStart(2, "0")}호`,
      type: "TRADE_DIRECTIVE",
      issuedDate: curDate,
      issuedWeek: curWeek,
      // [위생·감사6] deadlineWeek 필드 제거 — src 전체 소비처 0(쓰기만 하는 죽은 연결)
      teamId: team.id,
      managerName: st.managerName,
      weakPosCode: weakestGroup.code,
      weakPosLabel: weakestGroup.label,
      matchPositions: weakestGroup.matchPos,
      currentPosAvgOvr: Math.round(lowestAvg),
      minRequiredOvr: 70,
      minVeteranAge: 28,
      recommendedTargets: recommendedTargets.slice(0, 3),
      topTarget,
      status: "PENDING",
      title: `[공식 문서 · ${weakestGroup.label} 핀포인트 수혈 요청서]`,
      officialText: `발신: ${team.name} 1군 감독 ${st.managerName} / 수신: ${team.name} 단장 귀하 — 현재 우리 구단의 최대 아킬레스건인 [${weakestGroup.label} (현재 평균 OVR ${Math.round(
        lowestAvg
      )})] 보강을 위해 만 28세 이상 베테랑 즉시전력감(${
        topTarget ? `${topTarget.teamName} ${topTarget.playerName}(${topTarget.pos}, OVR ${topTarget.ovr}) 등` : "OVR 70+ 베테랑"
      })의 핀포인트 트레이드 영입을 공식 요청합니다.`
    };

    st.activeTradeDirectives = st.activeTradeDirectives.filter((d) => d.status === "PENDING");
    st.activeTradeDirectives.unshift(directiveDoc);

    st.conflictLogs.unshift({
      date: curDate,
      type: "TRADE_DIRECTIVE_ISSUED",
      message: `${directiveDoc.docNumber} — ${st.managerName} 감독이 [${weakestGroup.label}] 베테랑 즉시전력감 핀포인트 트레이드 영입 공식 요청서를 제출했습니다.`
    });

    if (Array.isArray(context.pendingEvents)) {
      context.pendingEvents.push({
        id: directiveDoc.id,
        type: "MANAGER_TRADE_DIRECTIVE",
        teamId: team.id,
        directive: directiveDoc,
        resolved: false
      });
    }

    return {
      ok: true,
      directive: directiveDoc
    };
  }

  /**
   * 감독이 공식 요청한 핀포인트 약점 포지션 베테랑 영입 달성 여부 검증 및 보상 처리
   */
  function fulfillTradeDirective(context, teamId, acquiredPlayers = []) {
    if (!context) return { ok: false, fulfilled: false };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, fulfilled: false };

    const st = ensureManagerConflictState(team);
    // [수정·감사] 당해 연도 PENDING 만 이행 대상 — 기존엔 지난해 미처리 문서가 남아 영입 1건으로 복수 이행(+18×N)됐다.
    //  지난해 문서는 만료 처리(시즌 단위 공문).
    expireStaleTradeDirectives(context, team);
    const pendingList = (st.activeTradeDirectives || []).filter((d) => d.status === "PENDING");
    if (pendingList.length === 0) return { ok: true, fulfilled: false };

    const plrs = Array.isArray(acquiredPlayers) ? acquiredPlayers : [acquiredPlayers];
    const curDate = context.currentDate || `${context.currentYear || 2025}-07-01`;
    const fulfilledDocs = [];

    pendingList.forEach((doc) => {
      // [수정·감사] 판정을 공문 기준(만 28세+ · OVR 70+)의 AND 조건으로 — 기존 OR 는 23세 OVR 72 도 '베테랑 수혈'로 인정했다
      const matchedPlayer = plrs.find(
        (p) =>
          p &&
          ((doc.matchPositions && doc.matchPositions.includes(p.pos)) || p.pos === doc.weakPosCode) &&
          p.age >= (doc.minVeteranAge || 28) &&
          p.getTrueOvr() >= (doc.minRequiredOvr || 70)
      );
      if (matchedPlayer) {
        doc.status = "FULFILLED";
        doc.fulfilledByPlayerName = matchedPlayer.name;
        doc.fulfilledDate = curDate;
        st.managerTrust = clamp(st.managerTrust + 18, 0, 100);
        st.conflictGauge = clamp(100 - st.managerTrust, 0, 100);
        applyTeamMoraleDelta(team, 5);
        team.ownerTrust = clamp((team.ownerTrust || 60) + 5, 0, 100);

        const msg = `[감독 핀포인트 수혈 요청 완수!] ${doc.docNumber} 요청 포지션(${doc.weakPosLabel})에 베테랑 ${matchedPlayer.name}(${matchedPlayer.pos}, OVR ${matchedPlayer.getTrueOvr()}) 영입 성공! (감독 신임도 +18 → ${st.managerTrust}, 팀 사기 +5)`;
        st.conflictLogs.unshift({
          date: curDate,
          type: "TRADE_DIRECTIVE_FULFILLED",
          message: msg
        });
        fulfilledDocs.push(doc);
      }
    });

    return {
      ok: true,
      fulfilled: fulfilledDocs.length > 0,
      fulfilledDocs,
      managerTrust: st.managerTrust,
      conflictGauge: st.conflictGauge
    };
  }

  /**
   * 감독 핀포인트 트레이드 요청을 원클릭 맞춤 패키지 트레이드로 즉시 이행하거나 기각 처리
   */
  function resolveTradeDirectiveAction(context, teamId, directiveId, action = "AUTO_ACQUIRE") {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };

    const st = ensureManagerConflictState(team);
    // [수정·감사] PENDING 문서만 처리 — 기존엔 상태 필터가 없어 같은 id 재호출(연타)이 신임도를 중복 차감하고,
    //  이미 기각(REJECTED)된 문서 id 로 AUTO_ACQUIRE 를 실행하면 트레이드가 체결되는 멱등성 위반이 있었다.
    // [수정·감사5] 당해 연도 조건 추가 — 익년 1월(연말 일괄 전 구세이브·연도 미경과 상태)에 지난해 만료 문서를
    //  기각(-20)·자동 수혈(체결)하는 허수가 있었다. 조회 전에 만료 처리하고 id 폴백도 당해 연도로 한정한다.
    expireStaleTradeDirectives(context, team);
    const yearTag = `DIRECTIVE_${context.currentYear || 2025}_`;
    // [수정·감사5] id 불일치(구 UI·만료 id) 폴백 제거 — 기존엔 남은 첫 PENDING 을 대신 처리해 '다른 문서'가 기각·체결될 수 있었다.
    //  폴백은 id 없이 호출된 경우(과도기 호출부)에만 당해 연도 PENDING 1건을 쓴다.
    const doc =
      (st.activeTradeDirectives || []).find((d) => d.id === directiveId && d.status === "PENDING" && String(d.id || "").indexOf(yearTag) === 0) ||
      (!directiveId
        ? (st.activeTradeDirectives || []).find((d) => d.status === "PENDING" && String(d.id || "").indexOf(yearTag) === 0)
        : null);
    if (!doc) return { ok: false, reason: "처리할 감독 트레이드 공식 요청 문서가 없습니다." };

    const curDate = context.currentDate || `${context.currentYear || 2025}-07-01`;

    if (action === "REJECT_DIRECTIVE") {
      doc.status = "REJECTED";
      st.managerTrust = clamp(st.managerTrust - 20, 0, 100);
      st.conflictGauge = clamp(100 - st.managerTrust, 0, 100);
      st.mediaLeakProb = +clamp(st.mediaLeakProb + 0.25, 0, 0.98).toFixed(2);
      const crisisRes = evaluateConflictCrisis(context, team.id, { checkMediaLeak: true });
      const msg = `[감독 영입 요청 기각] ${doc.docNumber}(${doc.weakPosLabel}) 핀포인트 트레이드 요청을 기각했습니다. (감독 신임도 -20 → ${st.managerTrust})`;
      st.conflictLogs.unshift({ date: curDate, type: "TRADE_DIRECTIVE_REJECTED", message: msg });
      return {
        ok: true,
        action: "REJECT_DIRECTIVE",
        managerTrust: st.managerTrust,
        conflictGauge: st.conflictGauge,
        crisisReport: crisisRes,
        summary: msg
      };
    }

    // AUTO_ACQUIRE: 감독 요청 트레이드도 정규 트레이드 경로(가치 평가·마감 시한·연간 상한·기록)로만 체결한다 — 옆문 제거
    // [수정·감사] 타깃-반대급부 국적 트랙 일치를 실행 단계에서 보장 — 외국인 타깃인데 같은 트랙(외국인) 칩이 없으면
    //  차순위 타깃으로 넘어간다(기존: 내국인 칩 폴백 → 국적 규정 거부로 상시 실패, 실측 20/30 실패).
    const targetCandidates = [doc.topTarget, ...(doc.recommendedTargets || [])].filter(
      (t, i, arr) => t && arr.findIndex((x) => x && x.playerId === t.playerId) === i
    );
    let targetInfo = null;
    let partnerTeam = null;
    let targetPlayer = null;
    let tradeChip = null;
    for (const t of targetCandidates) {
      const partner = context.getTeam(t.teamId);
      const tp = partner && partner.getAllPlayers().find((p) => p.id === t.playerId);
      if (!partner || !tp) continue;
      const tIsForeign = Boolean(tp.nationality && tp.nationality !== "KOR");
      const chipPool0 = team.roster2G.filter((p) => !doc.matchPositions.includes(p.pos));
      const sameTrack0 = chipPool0.filter((p) => Boolean(p.nationality && p.nationality !== "KOR") === tIsForeign);
      const chip = sameTrack0.length
        ? sameTrack0.sort((a, b) => b.getTrueOvr() - a.getTrueOvr())[0]
        : tIsForeign
        ? null
        : (chipPool0.sort((a, b) => b.getTrueOvr() - a.getTrueOvr())[0] || team.roster2G[0] || null);
      if (!chip) continue; // 외국인 타깃 + 외국인 트랙 칩 없음 → 다음 타깃
      targetInfo = t;
      partnerTeam = partner;
      targetPlayer = tp;
      tradeChip = chip;
      break;
    }
    if (!targetInfo || !targetPlayer) {
      return { ok: false, reason: "타 구단에 영입 가능한 해당 포지션 베테랑 타깃이 없습니다." };
    }
    if (!tradeChip) {
      return { ok: false, reason: "트레이드 반대급부로 제시할 2군 선수가 부족합니다." };
    }

    const gmSetup = getGM() && getGM().Setup;
    if (!gmSetup || typeof gmSetup.evaluateTradePackage !== "function" || typeof gmSetup.executePackageTrade !== "function") {
      return { ok: false, reason: "트레이드 평가 모듈(Setup)을 불러오지 못했습니다." };
    }
    let spec = { targetTeamId: partnerTeam.id, myPlayerIds: [tradeChip.id], targetPlayerIds: [targetPlayer.id] };
    let ev = gmSetup.evaluateTradePackage(context, spec);
    if (ev.ok && ev.canTradeNow && !ev.isAcceptable) {
      const bal = gmSetup.autoBalanceTradePackage(context, spec); // 2군 칩만으로 부족하면 지명권·현금 자동 보강
      if (bal && bal.ok && bal.balancedSpec) {
        spec = bal.balancedSpec;
        ev = bal.evaluation || gmSetup.evaluateTradePackage(context, spec);
      }
    }
    if (!ev.ok) return { ok: false, reason: ev.reason || "트레이드 평가에 실패했습니다." };
    if (!ev.canTradeNow) {
      return { ok: false, reason: "트레이드 마감 시한(7월 31일)이 경과하여 감독 요청 트레이드를 실행할 수 없습니다. (11월 비시즌 개장 시 재개)" };
    }
    if (!ev.isAcceptable) {
      return { ok: false, reason: ev.aiComment || "상대 구단이 트레이드 카드를 거절했습니다." };
    }
    const execRes = gmSetup.executePackageTrade(context, { ...spec, skipTradeVeto: true }); // 감독 본인 요청 — 거부권 대상 제외
    if (!execRes || !execRes.ok) {
      return { ok: false, reason: (execRes && execRes.reason) || "트레이드 체결에 실패했습니다." };
    }

    fulfillTradeDirective(context, team.id, [targetPlayer]);

    // [수정·감사] 자동 조율 지출(현금·지명권)을 요약에 명시 — 기존엔 최대 61억 현금·지명권 1장이 무표기로 차감됐다
    const spentCash = Number(spec.cashOfferManwon) || 0;
    const spentPicks = Array.isArray(spec.myPickRounds)
      ? spec.myPickRounds.length
      : Array.isArray(spec.myPickOffers)
      ? spec.myPickOffers.length
      : 0;
    const spendNote = `${spentCash > 0 ? ` · 현금 ${(spentCash / 10000).toFixed(1)}억 지출` : ""}${
      spentPicks > 0 ? ` · 지명권 ${spentPicks}장 지출` : ""
    }`;
    return {
      ok: true,
      action: "AUTO_ACQUIRE",
      acquiredPlayer: targetPlayer,
      sentPlayer: tradeChip,
      managerTrust: st.managerTrust,
      conflictGauge: st.conflictGauge,
      summary: `[핀포인트 트레이드 타결!] ${st.managerName} 감독의 공식 요청(${doc.docNumber})에 따라 ${partnerTeam.name} 베테랑 ${targetPlayer.name}(${targetPlayer.pos}, OVR ${targetPlayer.getTrueOvr()}) 선수를 영입했습니다! (반대급부: ${tradeChip.name}${spendNote} · 감독 신임도 +18 → ${st.managerTrust})`
    };
  }

  /**
   * [스펙 3-2단계] 구단주 이사회 중재 청문회 결단 처리
   */
  function resolveBoardHearing(context, teamId, choice = "COMPROMISE") {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };

    const st = ensureManagerConflictState(team);
    const curDate = context.currentDate || `${context.currentYear || 2025}-07-15`;

    if (choice === "COMPROMISE") {
      st.managerTrust = clamp(st.managerTrust + 25, 0, 100);
      st.conflictGauge = clamp(100 - st.managerTrust, 0, 100);
      st.crisisStage = st.managerTrust > 20 ? 0 : 1;
      team.ownerTrust = clamp((team.ownerTrust || 60) - 5, 0, 100);
      if (st.pendingBoardHearing) st.pendingBoardHearing.resolved = true;
      st.pendingBoardHearing = null;

      const msg = `[이사회 청문회 중재 타결] 구단주 중재안을 수용하여 ${st.managerName} 감독의 현장 기용 권한을 보장하고 사퇴 위기를 봉합했습니다. (감독 신임도 +25 → ${st.managerTrust}, 구단주 신임도 -5)`;
      st.conflictLogs.unshift({ date: curDate, type: "BOARD_HEARING_COMPROMISE", message: msg });
      return {
        ok: true,
        choice: "COMPROMISE",
        managerTrust: st.managerTrust,
        conflictGauge: st.conflictGauge,
        canFireManager: st.canFireManager,
        summary: msg
      };
    } else {
      // ESCALATE_TO_STAGE_3: 프런트 원칙 고수 -> 3단계 감독 경질 선택지 즉시 활성화
      st.crisisStage = 3;
      st.stage3Triggered = true;
      st.canFireManager = true;
      if (st.pendingBoardHearing) st.pendingBoardHearing.resolved = true;
      st.pendingBoardHearing = null;
      const severanceManwon = st.remainingContractYears * st.annualSalaryManwon;

      const msg = `[이사회 청문회 결렬 · 3단계 진입] 프런트 야구 원칙을 고수하여 이사회로부터 [감독 경질 인사권]을 승인받았습니다! (경질 시 잔여 계약 위약금 ${(severanceManwon / 10000).toFixed(1)}억 원 차감)`;
      st.conflictLogs.unshift({ date: curDate, type: "BOARD_HEARING_ESCALATED", message: msg });
      return {
        ok: true,
        choice: "ESCALATE_TO_STAGE_3",
        managerTrust: st.managerTrust,
        conflictGauge: st.conflictGauge,
        crisisStage: 3,
        canFireManager: true,
        severancePayManwon: severanceManwon,
        summary: msg
      };
    }
  }

  /**
   * [스펙 3-3단계] 단장의 감독 전격 경질 및 잔여 계약 기간 위약금 예산 차감 실행
   */
  function fireManagerWithSeverance(context, teamId, replacementName = null) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };

    const st = ensureManagerConflictState(team);
    if (!st.canFireManager && st.managerTrust > 20 && st.crisisStage < 3) {
      return {
        ok: false,
        reason: `현재 감독 신임도(${st.managerTrust})가 파국 기준(20 이하)이 아니므로 경질 사유가 성립하지 않습니다.`
      };
    }

    const severancePayManwon = st.remainingContractYears * st.annualSalaryManwon;
    if (team.getAvailableBudget() - severancePayManwon < -750000) {
      return {
        ok: false,
        reason: `감독 잔여 계약 위약금(${(severancePayManwon / 10000).toFixed(1)}억 원) 지급 시 구단 운영 최저 예산이 부족합니다.`
      };
    }

    const dismissedManagerName = st.managerName;
    const prevBudget = team.budget || 3000000;
    // [수정·감사] 예산 하한은 공통 규칙(-750,000) — 기존 Math.max(2,250,000, …)은 저예산 구단에서 '차감'이
    //  오히려 예산을 +225억까지 되돌리는 역전을 만들었다(실측 +64.8억). 요약에는 실제 차감액을 표기한다.
    team.budget = clamp(prevBudget - severancePayManwon, -750000, 10000000);
    const actualSeverancePaid = Math.max(0, prevBudget - team.budget);

    let cand =
      REPLACEMENT_MANAGER_CANDIDATES.find(
        (c) => c.name === replacementName && c.name !== dismissedManagerName
      ) ||
      REPLACEMENT_MANAGER_CANDIDATES.find((c) => c.name !== dismissedManagerName) ||
      REPLACEMENT_MANAGER_CANDIDATES[0];

    // [보강 3안 조각 2] 구단주 지목형 인선 — 낮은 확률로 구단주가 개입해, 단장이 고른 후보 대신 지목 후보를 선임한다(하향식).
    let ownerNomination = "";
    {
      const DH = getGM() && getGM().DeptHeads;
      if (DH && typeof DH.ownerApproval === "function") {
        const appr = DH.ownerApproval(context, "MANAGER_HIRE");
        if (appr && appr.nominated) {
          cand = REPLACEMENT_MANAGER_CANDIDATES.find((c) => c.name !== cand.name && c.name !== dismissedManagerName) || cand;
          ownerNomination = ` · ${appr.reason}으로 지목 선임`;
        }
      }
    }

    if (!team.coachingStaff) team.coachingStaff = {};
    team.coachingStaff.manager = {
      name: cand.name,
      style: cand.style,
      annualSalaryManwon: cand.annualSalaryManwon,
      remainingContractYears: cand.contractYears
    };
    // [논문 반영] 시즌 중 경질 → 24경기(≈4주) 혼란 −2% + 팬 화제성 +3 (희생양 교체가 팬을 만족시킨다).
    //   구 _managerBuffGamesLeft는 소비하지 않음(진행 중 버프는 소멸 — 사소).
    team._managerShockGamesLeft = 24;
    team.fanRatio = clamp((team.fanRatio || 55) + 3, 0, 100);

    const curDate = context.currentDate || `${context.currentYear || 2025}-08-01`;
    st.managerName = cand.name;
    st.managerStyle = cand.style;
    st.annualSalaryManwon = cand.annualSalaryManwon;
    st.remainingContractYears = cand.contractYears;
    st.managerTrust = 72;
    st.conflictGauge = 28;
    st.mediaLeakProb = 0.05;
    st.crisisStage = 0;
    st.stage1Triggered = false;
    st.stage2Triggered = false;
    st.stage3Triggered = false;
    st.canFireManager = false;
    st.pendingMandateModal = null;
    st.pendingTradeVetoModal = null;
    st.pendingBoardHearing = null;
    st.lockedMandatePlayers = { FA_20: [], FA_25: [], DRAFT_35: [] };

    // [수정·감사] 부과액과 실제 차감액이 다를 수 있다(예산 하한) — 요약은 실제 차감액 기준으로 표기
    const summary = `[감독 전격 경질 및 신임 감독 선임] ${dismissedManagerName} 감독을 경질하고 잔여 계약 위약금 ${(
      actualSeverancePaid / 10000
    ).toFixed(1)}억 원(${actualSeverancePaid.toLocaleString()}만 원)을 예산에서 지급했습니다.${
      actualSeverancePaid < severancePayManwon ? ` (부과 ${(severancePayManwon / 10000).toFixed(1)}억 중 하한 적용)` : ""
    } (잔여 예산 ${(team.budget / 10000).toFixed(1)}억 원) → 신임 ${cand.name} 감독(${cand.style}) 부임 완료${ownerNomination}!`;

    st.conflictLogs.unshift({
      date: curDate,
      type: "MANAGER_DISMISSED_WITH_SEVERANCE",
      dismissedManagerName,
      newManagerName: cand.name,
      severancePayManwon,
      message: summary
    });

    return {
      ok: true,
      dismissedManagerName,
      newManager: team.coachingStaff.manager,
      severancePayManwon,
      severancePayEok: +(severancePayManwon / 10000).toFixed(1),
      remainingBudgetManwon: team.budget,
      managerTrust: st.managerTrust,
      conflictGauge: st.conflictGauge,
      summary
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 12. [KBO_GM.RealisticGM] '야구 구단 단장(GM) 직무 보고서' 기반 5대 리얼리즘 메카닉
   *     (1) 단장 vs 감독 권력 갈등 & '지시완/허문회' 기용 거부 시스템 (GM_MANAGER_CONFLICT)
   *     (2) BATNA 다안건 연봉 협상 & 연봉조정위원회 (SALARY_ARBITRATION)
   *     (3) 예비 FA 보상금 뻥튀기 사전 방어 전략 (FA_PREEMPTIVE_BUMP)
   *     (4) 트레이드 마감일 Buyer / Seller 스탠스 엔진 (DEADLINE_STANCE)
   *     (5) 과도한 감봉 시 선수단 집단 항명 & 미디어 여론전 (SQUAD_REBELLION)
   * ═══════════════════════════════════════════════════════════════════════ */

  // ─────────────────────────────────────────────────────────────────────────
  // [메카닉 1] 단장 vs 감독 권력 갈등 & '지시완/허문회' 기용 거부 시스템 (GM_MANAGER_CONFLICT)
  // ─────────────────────────────────────────────────────────────────────────
  const MANAGER_ARCHETYPES = {
    VETERAN_PREF: {
      key: "VETERAN_PREF",
      label: "베테랑 선호형 (고참·경험 중시)",
      refusalProb: 0.45,
      veteranBias: 1.25,
      prospectGrowthMul: 0.85,
      desc: "검증된 베테랑을 중용하며 단장이 1군으로 승격시킨 2군 유망주 기용에 소극적입니다."
    },
    DATA_RECEPTIVE: {
      key: "DATA_RECEPTIVE",
      label: "데이터 수용형 (프런트 협업·육성 친화)",
      refusalProb: 0.08,
      veteranBias: 0.95,
      prospectGrowthMul: 1.15,
      desc: "세이버메트릭스 지표와 단장의 유망주 1군 승격·트레이드 영입 기조를 적극 수용합니다."
    },
    FIELD_STUBBORN: {
      key: "FIELD_STUBBORN",
      label: "현장 고집형 ('허문회/지시완' 기용 거부형)",
      refusalProb: 0.70,
      veteranBias: 1.40,
      prospectGrowthMul: 0.70,
      desc: "감독 고유의 주전 라인업을 고집하며 단장이 올린 2군 유망주/트레이드 영입 선수를 벤치에 방치합니다."
    }
  };

  function ensureRealisticGMState(team) {
    if (!team) return null;
    const conflictSt = ensureManagerConflictState(team);
    if (!team.realisticGMState || typeof team.realisticGMState !== "object") {
      // [수정·감사7] 구세이브 기본 아키타입 추론 — 감독 스타일 프리셋 키(육성/데이터/베테랑중시)를 우선 읽고,
      //  갈등 라벨이 아키타입 어휘("현장 고집형" 등)인 경우도 함께 인식(크로스 매핑: 베테랑→VETERAN_PREF).
      const styleStr =
        (team.coachingStaff && team.coachingStaff.manager && team.coachingStaff.manager.style) ||
        (conflictSt && conflictSt.managerStyle) ||
        "";
      const defaultArch =
        styleStr.includes("육성") || styleStr.includes("데이터")
          ? "DATA_RECEPTIVE"
          : styleStr.includes("베테랑") || styleStr.includes("선호형")
          ? "VETERAN_PREF"
          : styleStr.includes("현장") || styleStr.includes("고집")
          ? "FIELD_STUBBORN"
          : "VETERAN_PREF";
      team.realisticGMState = {
        managerArchetype: defaultArch,
        farmSystemHealth: 85, // 미래 팜 시스템 건전성 (0~100)
        clubTrustScore: 75, // 선수단 내 구단 프런트 신뢰도 (0~100, 연봉조정위 패소 시 -50 추락)
        mediaSentiment: 65, // 언론 여론 수치 (0~100)
        deadlineStance: "AUTO", // AUTO | BUYER | SELLER | HYBRID
        pendingUsageRefusalModal: null,
        benchedPlayersByManager: [],
        multiIssueContracts: {},
        arbitrationHistory: [],
        preemptiveBumpedPlayerIds: [],
        deadlineProposals: [],
        activeSquadRebellion: null,
        realisticLogs: []
      };
    }
    // [수정·감사7] 구세이브(부분 객체) 보강 — 신규 필드가 없는 구세이브에서 조정위·아키타입·패키지 협상·
    //  예비FA 4소비처가 unshift/대입 크래시를 냈다(실측). 정상 세이브 무변화, 없는 필드만 기본값 채움.
    const rgmState = team.realisticGMState;
    if (!Array.isArray(rgmState.arbitrationHistory)) rgmState.arbitrationHistory = [];
    if (!Array.isArray(rgmState.realisticLogs)) rgmState.realisticLogs = [];
    if (!rgmState.multiIssueContracts || typeof rgmState.multiIssueContracts !== "object") rgmState.multiIssueContracts = {};
    if (!Array.isArray(rgmState.preemptiveBumpedPlayerIds)) rgmState.preemptiveBumpedPlayerIds = [];
    if (!Array.isArray(rgmState.deadlineProposals)) rgmState.deadlineProposals = [];
    if (!Array.isArray(rgmState.benchedPlayersByManager)) rgmState.benchedPlayersByManager = [];
    return team.realisticGMState;
  }

  function setManagerArchetype(context, teamId, archetypeKey = "FIELD_STUBBORN") {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };

    const rgm = ensureRealisticGMState(team);
    const st = ensureManagerConflictState(team);
    // [수정·감사7] 프로토타입 키("__proto__")·오타 키 폴백 — Object.prototype이 truthy라 undefined 필드가
    //  그대로 기록되던 것(실측 ok:true + refusalProb undefined)
    const arch = Object.prototype.hasOwnProperty.call(MANAGER_ARCHETYPES, archetypeKey)
      ? MANAGER_ARCHETYPES[archetypeKey]
      : MANAGER_ARCHETYPES.FIELD_STUBBORN;
    rgm.managerArchetype = arch.key;
    st.managerStyle = arch.label;
    if (team.coachingStaff && team.coachingStaff.manager) {
      // [수정·감사6] manager.style(스타일 프리셋 키) 보존 — 아키타입 라벨을 덮어쓰면 캠프·매치의
      //  MANAGER_STYLES[style] 폴백(균형)으로 떨어져 감독 특화 보너스가 조용히 사라졌다.
      team.coachingStaff.manager.archetype = arch.key;
    }

    const msg = `[감독 아키타입 지정] ${st.managerName} 감독의 운영 성향이 [${arch.label}](기용 거부율 ${Math.round(
      arch.refusalProb * 100
    )}%)으로 설정되었습니다.`;
    rgm.realisticLogs.unshift({
      date: context.currentDate || "2025-04-01",
      type: "MANAGER_ARCHETYPE_SET",
      message: msg
    });

    return {
      ok: true,
      archetype: arch,
      managerName: st.managerName,
      summary: msg
    };
  }

  /**
   * 단장이 1군으로 콜업한 2군 유망주 또는 트레이드 영입 선수를 감독이 기용 거부(벤치 방치 — '지시완/허문회' 사례)하는 이벤트 트리거
   */
  function checkPlayerUsageRefusal(context, teamId, options = {}) {
    if (!context) return { ok: false, triggered: false };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, triggered: false };

    const rgm = ensureRealisticGMState(team);
    const st = ensureManagerConflictState(team);
    const arch = MANAGER_ARCHETYPES[rgm.managerArchetype] || MANAGER_ARCHETYPES.FIELD_STUBBORN;
    const rng = options.rng || Math.random;

    if (!options.forceTrigger && rng() > arch.refusalProb) {
      return { ok: true, triggered: false, archetype: arch };
    }

    // 1순위: 포수(C) 유망주 또는 트레이드 영입 선수 ('지시완 케이스'), 2순위: 1군/2군 만 25세 이하 고포텐셜 유망주
    const allPool = [...(team.roster1G || []), ...(team.roster2G || [])];
    let targetPlayer = options.playerId
      ? allPool.find((p) => p.id === options.playerId)
      : allPool
          .filter((p) => (!p.nationality || p.nationality === "KOR") && (p.age <= 26 || p.pos === "C"))
          .sort((a, b) => {
            const cBonusA = a.pos === "C" ? 15 : 0;
            const cBonusB = b.pos === "C" ? 15 : 0;
            return (b.potential || 78) + cBonusB - ((a.potential || 78) + cBonusA);
          })[0];

    if (!targetPlayer) {
      targetPlayer = allPool[0];
    }
    if (!targetPlayer) return { ok: false, triggered: false };

    // 벤치 방치 표시
    targetPlayer.benchedByManager = true;
    const curDate = context.currentDate || `${context.currentYear || 2025}-05-15`;

    const modalEvent = {
      id: `USAGE_REFUSAL_${context.currentYear || 2025}_${targetPlayer.id}`,
      type: "GM_MANAGER_CONFLICT_USAGE_REFUSAL",
      date: curDate,
      teamId: team.id,
      managerName: st.managerName,
      managerArchetype: arch.key,
      managerArchetypeLabel: arch.label,
      playerId: targetPlayer.id,
      playerName: targetPlayer.name,
      pos: targetPlayer.pos,
      age: targetPlayer.age,
      ovr: targetPlayer.getTrueOvr(),
      potential: targetPlayer.potential || 84,
      title: `[기용권 갈등 · '지시완/허문회' 벤치 방치 사태] ${st.managerName} 감독(${arch.label}), 단장 픽 ${targetPlayer.name}(${targetPlayer.pos}) 기용 거부!`,
      quote: `"단장님이 2군에서 올리셨든 트레이드로 데려오셨든, 1군 더그아웃 라인업 작성과 선수 기용 고유 권한은 전적으로 현장 감독인 제게 있습니다! ${targetPlayer.name}(${targetPlayer.pos}, ${targetPlayer.age}세) 선수는 제 야구 철학에 맞지 않아 기용하지 않겠습니다!"`,
      // [복잡도 2차-15·승인] 버튼 라벨은 동사+핵심 수치 1개로 축약(문장형 81/94자 → 15자 내외) — 효과 전량은 모달 본문 2줄로 이동
      dilemmaOptions: {
        ignoreManagerAndForcePlay: "기용 강행 — 감독 신임도 -30",
        acceptManagerBenching: "감독 수용 — 팜 건전성 -18"
      },
      resolved: false
    };

    rgm.pendingUsageRefusalModal = modalEvent;
    if (!rgm.benchedPlayersByManager.includes(targetPlayer.id)) {
      rgm.benchedPlayersByManager.push(targetPlayer.id);
    }
    if (Array.isArray(context.pendingEvents)) {
      context.pendingEvents.push(modalEvent);
    }

    return {
      ok: true,
      triggered: true,
      modalEvent,
      player: targetPlayer
    };
  }

  /**
   * '지시완/허문회' 기용 거부 모달에 대한 단장의 결단 처리
   * @param {string} decision - "FORCE_PLAY_WARNING" (감독 요구 무시·기용 강행) | "ACCEPT_BENCHING" (감독 수용·팜 파괴 딜레마)
   */
  function resolveUsageRefusalDilemma(context, teamId, decision = "FORCE_PLAY_WARNING", playerId = null) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };

    const rgm = ensureRealisticGMState(team);
    const st = ensureManagerConflictState(team);
    const activeModal =
      rgm.pendingUsageRefusalModal ||
      checkPlayerUsageRefusal(context, team.id, { forceTrigger: true, playerId }).modalEvent;
    const targetPid = playerId || (activeModal && activeModal.playerId);
    const targetPlayer = team.getAllPlayers().find((p) => p.id === targetPid) || team.roster1G[0];
    const curDate = context.currentDate || `${context.currentYear || 2025}-05-18`;

    if (decision === "FORCE_PLAY_WARNING" || decision === "IGNORE_MANAGER") {
      // [감독 요구 무시 / 기용권 경고 강행]: 유망주 기용 및 성장 보장, 그러나 감독 신임도 -30 급락(사퇴 배수진) & 팀 사기 -12 급락
      st.managerTrust = clamp(st.managerTrust - 30, 0, 100);
      st.conflictGauge = clamp(100 - st.managerTrust, 0, 100);
      st.mediaLeakProb = +clamp(st.mediaLeakProb + 0.30, 0, 0.98).toFixed(2);
      const newTeamMorale = applyTeamMoraleDelta(team, -12);
      rgm.farmSystemHealth = clamp(rgm.farmSystemHealth + 6, 0, 100);

      // [수정·3b] 콜업도 정규 게이트(말소 10일·IL·재활) 경유 — 기존 직접 movePlayerStatus 는 잠금을 우회해
      //  IL 선수가 1군에 올라가 ilActive 가 잔존하는 모순을 만들었다. 게이트에 걸리면 사유를 요약에 남긴다.
      let promoteBlocked = null;
      if (targetPlayer) {
        targetPlayer.benchedByManager = false;
        targetPlayer.morale = clamp((targetPlayer.morale || 70) + 15, 0, 100);
        if (targetPlayer.status !== "1GUN" && team.roster1G.length < entryRegLimit(team)) {
          const gmMod = getGM();
          const mv =
            gmMod && gmMod.Setup && typeof gmMod.Setup.movePlayerEntryWithForeignRule === "function"
              ? gmMod.Setup.movePlayerEntryWithForeignRule(context, team.id, targetPlayer.id, "1GUN")
              : team.movePlayerStatus(targetPlayer.id, "1GUN");
          if (!mv || !mv.ok) promoteBlocked = (mv && mv.reason) || "1군 승격 게이트에 걸렸습니다.";
        }
      }

      const crisisReport = evaluateConflictCrisis(context, team.id, {
        checkMediaLeak: true,
        advanceCrisisStage: st.managerTrust <= 20
      });

      if (activeModal) activeModal.resolved = true;
      rgm.pendingUsageRefusalModal = null;

      const playerClause = promoteBlocked
        ? `${targetPlayer ? targetPlayer.name : "유망주"} 선수 콜업은 보류되었습니다 (${promoteBlocked})`
        : `${targetPlayer ? targetPlayer.name : "유망주"} 선수를 1군 선발 라인업에 강제 투입했습니다!`;
      const summary = `[기용권 경고 강행 · 감독 요구 무시] ${st.managerName} 감독에게 프런트 육성 기조 준수를 공식 경고하고 ${playerClause} (감독 신임도 -30 → ${st.managerTrust}${
        st.managerTrust <= 20 ? " [감독 사퇴 배수진 발동!]" : ""
      }, 팀 사기 -12 → ${newTeamMorale}, 팜 시스템 건전성 +6 → ${rgm.farmSystemHealth})`;

      rgm.realisticLogs.unshift({
        date: curDate,
        type: "USAGE_REFUSAL_FORCED_PLAY",
        message: summary
      });
      st.conflictLogs.unshift({
        date: curDate,
        type: "USAGE_REFUSAL_FORCED_PLAY",
        message: summary
      });

      return {
        ok: true,
        decision: "FORCE_PLAY_WARNING",
        managerTrust: st.managerTrust,
        conflictGauge: st.conflictGauge,
        teamMorale: newTeamMorale,
        farmSystemHealth: rgm.farmSystemHealth,
        managerResignationRisk: st.managerTrust <= 20,
        crisisReport,
        summary
      };
    } else {
      // [감독 수용 / 벤치 방치 용인]: 감독 신임도 +12 & 팀 사기 +4 상승, 그러나 유망주 포텐셜 하락 및 미래 팜 시스템 파괴(-18) 딜레마
      st.managerTrust = clamp(st.managerTrust + 12, 0, 100);
      st.conflictGauge = clamp(100 - st.managerTrust, 0, 100);
      const newTeamMorale = applyTeamMoraleDelta(team, 4);
      rgm.farmSystemHealth = clamp(rgm.farmSystemHealth - 18, 0, 100);

      if (targetPlayer) {
        targetPlayer.benchedByManager = true;
        targetPlayer.potential = Math.max(55, (targetPlayer.potential || 80) - 4);
        targetPlayer.morale = clamp((targetPlayer.morale || 70) - 22, 0, 100);
        targetPlayer.tradeDemand = true;
        targetPlayer.moraleReason = "감독의 철저한 기용 외면(벤치 방치)으로 인한 성장 정체 및 트레이드 요청";
      }

      if (activeModal) activeModal.resolved = true;
      rgm.pendingUsageRefusalModal = null;

      const summary = `[감독 기용권 수용 · 미래 팜 파괴 딜레마] ${st.managerName} 감독의 베테랑 위주 기용을 수용하여 ${
        targetPlayer ? targetPlayer.name : "유망주"
      } 선수가 벤치에 방치되었습니다. (감독 신임도 +12 → ${st.managerTrust}, 팀 사기 +4 → ${newTeamMorale} ↔ 유망주 포텐셜 -4 하락 & 미래 팜 시스템 건전성 -18 → ${rgm.farmSystemHealth} 파괴!)`;

      rgm.realisticLogs.unshift({
        date: curDate,
        type: "USAGE_REFUSAL_ACCEPTED_FARM_DAMAGE",
        message: summary
      });
      st.conflictLogs.unshift({
        date: curDate,
        type: "USAGE_REFUSAL_ACCEPTED_FARM_DAMAGE",
        message: summary
      });

      return {
        ok: true,
        decision: "ACCEPT_BENCHING",
        managerTrust: st.managerTrust,
        conflictGauge: st.conflictGauge,
        teamMorale: newTeamMorale,
        farmSystemHealth: rgm.farmSystemHealth,
        damagedPlayer: targetPlayer
          ? { id: targetPlayer.id, name: targetPlayer.name, newPotential: targetPlayer.potential }
          : null,
        summary
      };
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // [메카닉 2] BATNA 다안건 연봉 협상 & 연봉조정위원회 (SALARY_ARBITRATION)
  // ─────────────────────────────────────────────────────────────────────────
  const SALARY_AGENDA_OPTIONS = {
    GUARANTEED_USAGE: {
      NONE: { key: "NONE", label: "보장 없음 (경쟁 체제)", discountRate: 0.0, batnaSatisfaction: 0 },
      SEMI_REGULAR: {
        key: "SEMI_REGULAR",
        label: "플래툰·준주전 보장 (300타석 / 70이닝)",
        discountRate: 0.08,
        batnaSatisfaction: 12
      },
      FULL_STARTER: {
        key: "FULL_STARTER",
        label: "풀타임 주전 보장 (450타석 / 140이닝)",
        discountRate: 0.15,
        batnaSatisfaction: 24
      }
    },
    INCENTIVE_PACK: {
      NONE: { key: "NONE", label: "옵션 없음 (전액 보장급)", bonusManwon: 0, batnaSatisfaction: 0 },
      MODEST_OPT: {
        key: "MODEST_OPT",
        label: "성적 연동 옵션 +3,000만원 (WAR 2.5+ 달성 시)",
        bonusManwon: 3000,
        batnaSatisfaction: 10
      },
      MAJOR_OPT: {
        key: "MAJOR_OPT",
        label: "대형 타이틀 옵션 +8,000만원 (WAR 4.0+ 달성 시)",
        bonusManwon: 8000,
        batnaSatisfaction: 20
      }
    },
    MULTI_YEAR_CONVERT: {
      SINGLE_1Y: { key: "SINGLE_1Y", years: 1, label: "1년 단년 재계약 (기본)", discountRate: 0.0, batnaSatisfaction: 0 },
      EXTEND_2Y: {
        key: "EXTEND_2Y",
        years: 2,
        label: "비FA 2년 다년 계약 전환 (안정성 부여)",
        discountRate: 0.07,
        batnaSatisfaction: 15
      },
      EXTEND_3Y: {
        key: "EXTEND_3Y",
        years: 3,
        label: "비FA 3년 다년 계약 전환 (핵심 코어 묶기)",
        discountRate: 0.12,
        batnaSatisfaction: 25
      }
    }
  };

  /**
   * BATNA(협상 결렬 시 최선의 대안: 연봉조정위 신청 또는 FA) 기반 다안건 연봉 협상 실행
   */
  function negotiateMultiIssueSalary(context, teamId, playerId, agendaPackage = {}) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };

    const rgm = ensureRealisticGMState(team);
    const gm = getGM();
    // [수정·감사] 대상 필수(roster1G[0] 폴백 제거) + 비시즌·연 1회·다년계약 중 금지 —
    //  기존엔 시즌 중 같은 선수에 반복 적용해 계약 연수·급여를 무한 재설정할 수 있었다(실측 6/10 2회).
    const player = team.getAllPlayers().find((p) => p.id === playerId);
    if (!player) return { ok: false, reason: "협상 대상 선수를 찾을 수 없습니다." };
    const batnaMM = Number(String(context.currentDate || "").slice(5, 7)) || 0;
    if (batnaMM >= 3 && batnaMM <= 10) {
      return { ok: false, reason: "연봉 패키지 협상은 비시즌(11~2월)에만 진행할 수 있습니다." }; // [복잡도 2차-19] 노출 용어 통일(BATNA·다안건 → 연봉 패키지 협상)
    }
    if (player.batnaLastYear === context.currentYear) {
      return { ok: false, reason: `${player.name} 선수는 올해 이미 연봉 패키지 협상을 진행했습니다 (연 1회).` };
    }
    if ((player.contractYears || 1) > 1) {
      return { ok: false, reason: `${player.name} 선수는 이미 다년 계약 중입니다 — 다년 협상 대상이 아닙니다.` };
    }
    player.batnaLastYear = context.currentYear || 2025;

    const calcFair =
      gm && gm.Offseason && typeof gm.Offseason.calculateFairSalary === "function"
        ? gm.Offseason.calculateFairSalary
        : (p) => Math.max(3000, Math.round((p.getTrueOvr() - 55) * 1200));

    const minSal = gm && gm.getMinSalary ? gm.getMinSalary(context && context.currentYear) : 3000;
    const fairSalary = calcFair(player);
    const playerDemand = round100(fairSalary * 1.08);
    const offeredBase = Math.max(minSal, round100(Number(agendaPackage.offeredSalaryManwon) || fairSalary * 0.9));

    const usageOpt =
      SALARY_AGENDA_OPTIONS.GUARANTEED_USAGE[agendaPackage.guaranteedUsageKey] ||
      SALARY_AGENDA_OPTIONS.GUARANTEED_USAGE.NONE;
    const incOpt =
      SALARY_AGENDA_OPTIONS.INCENTIVE_PACK[agendaPackage.incentiveKey] ||
      SALARY_AGENDA_OPTIONS.INCENTIVE_PACK.NONE;
    const multiOpt =
      SALARY_AGENDA_OPTIONS.MULTI_YEAR_CONVERT[agendaPackage.multiYearKey] ||
      SALARY_AGENDA_OPTIONS.MULTI_YEAR_CONVERT.SINGLE_1Y;

    // 다안건(출전보장 + 인센티브 + 다년전환) 반영 시 선수가 받아들이는 최소 수용 연봉(BATNA Threshold) 하락
    const totalDiscount = clamp(usageOpt.discountRate + multiOpt.discountRate, 0, 0.25);
    const effectiveOfferValue = offeredBase + Math.round(incOpt.bonusManwon * 0.65);
    // [수정] 마지노선을 선수 요구액(playerDemand = 공정가×1.08) 기준으로 — 기존엔 공정가×0.72~0.94로 항상 통과했다.
    //  이제 0.9×공정가·무보장 제안은 대형 선수에게 결렬될 수 있다(조정위 회부 경로 복원). 패키지(보장·다년)가 클수록 마지노선이 내려간다.
    const batnaReservationPrice = round100(playerDemand * (0.94 - totalDiscount));

    const curDate = context.currentDate || `${context.currentYear || 2025}-01-20`;
    const isAgreed = effectiveOfferValue >= batnaReservationPrice;

    if (isAgreed) {
      const oldSal = player.salary || 3000;
      player.salary = offeredBase;
      player.contractYears = multiOpt.years;
      if (multiOpt.years > 1) {
        player.isMultiYearExtended = true;
      }
      player.guaranteedUsageClause = usageOpt.key;
      player.incentiveOptionKey = incOpt.key; // [수정] 옵션 사후 정산용 키 — 시즌 전환에서 WAR 달성 시 실지급(기존엔 지급 트리거 0)
      player.incentiveClauseManwon = incOpt.bonusManwon;
      ensurePlayerMorale(player);
      player.morale = clamp(player.morale + 10, 0, 100);

      rgm.multiIssueContracts[player.id] = {
        playerId: player.id,
        playerName: player.name,
        oldSalary: oldSal,
        agreedBaseSalary: offeredBase,
        years: multiOpt.years,
        guaranteedUsage: usageOpt.label,
        incentiveOption: incOpt.label,
        batnaReservationPrice
      };

      const summary = `[연봉 패키지 협상 타결!] ${player.name}(${player.pos}) 선수와 기본급 ${(
        offeredBase / 10000
      ).toFixed(2)}억 원(${offeredBase.toLocaleString()}만 원) + [${usageOpt.label}] + [${incOpt.label}] + [${
        multiOpt.label
      }] 조건으로 계약을 완료했습니다! (선수 최소 수용선 ${batnaReservationPrice.toLocaleString()}만 원 충족)`;

      rgm.realisticLogs.unshift({
        date: curDate,
        type: "MULTI_ISSUE_SALARY_AGREED",
        message: summary
      });

      return {
        ok: true,
        agreed: true,
        playerId: player.id,
        playerName: player.name,
        fairSalary,
        playerDemand,
        offeredBase,
        effectiveOfferValue,
        batnaReservationPrice,
        contractYears: multiOpt.years,
        summary
      };
    } else {
      const summary = `[연봉 패키지 협상 결렬 → 1월 말 연봉조정위원회 회부] ${player.name}(${
        player.pos
      }) 선수가 구단 제시안(체감가 ${effectiveOfferValue.toLocaleString()}만 원 < 선수 최소 수용선 ${batnaReservationPrice.toLocaleString()}만 원)을 거부하고 KBO 연봉조정위원회에 조정을 신청했습니다!`;
      rgm.realisticLogs.unshift({
        date: curDate,
        type: "MULTI_ISSUE_SALARY_DEADLOCK",
        message: summary
      });

      // [수정·감사6] 결렬 시 실제 조정위 접수 — "회부 신청" 문구와 달리 pendingArbitrationCases가
      //  비어 1/30 일괄 판정이 처리할 케이스가 없었다(소비처 0 실측). 12월 접수분과 중복 접수 방지.
      if (!(context.pendingArbitrationCases || []).some((pc) => pc && pc.playerId === player.id)) {
        player.arbitrationPending = true;
        if (!Array.isArray(context.pendingArbitrationCases)) context.pendingArbitrationCases = [];
        context.pendingArbitrationCases.push(
          gm.Offseason.makeArbitrationCase({
            context,
            team,
            player,
            oldSalary: player.salary,
            fairSalary,
            clubOffer: offeredBase,
            playerDemand,
            source: "MULTI_ISSUE_DEADLOCK"
          })
        );
      }

      return {
        ok: true,
        agreed: false,
        deadlockToArbitration: true,
        playerId: player.id,
        playerName: player.name,
        fairSalary,
        playerDemand,
        offeredBase,
        effectiveOfferValue,
        batnaReservationPrice,
        summary
      };
    }
  }

  /**
   * 1월 말 협상 결렬 시 [KBO 연봉조정위원회] 판결 실행
   * - 승리(CLUB_WON) 시: 구단 제시액으로 연봉 절감 성공, 그러나 해당 선수 사기(morale) -50 및 구단 신뢰도(clubTrustScore) -50 락바텀 하락!
   */
  // [복잡도·감사7] "올해 판결 완료" 판정 — 장부 2개(rgm.arbitrationHistory·ctx.arbitrationResults)에
  //  흩어진 이력 검사 13줄을 술어 1개로. 연도 일치 규칙(year 동일 OR decidedDate 접두)은 그대로 보존.
  //  장부가 갈라진 것이 S21-4 B-1(이중 정산)의 원인 — 재발 시 여기만 고치면 된다.
  function isArbitrationDecidedThisYear(context, rgm, playerId) {
    const year = Number(context && context.currentYear);
    if (((rgm && rgm.arbitrationHistory) || []).some((c) => c && c.playerId === playerId && Number(c.year) === year)) return true;
    return ((context && context.arbitrationResults) || []).some(
      (c) =>
        c &&
        c.playerId === playerId &&
        c.status === "DECIDED" &&
        (Number(c.year) === year || String(c.decidedDate || "").startsWith(String(year)))
    );
  }

  function runSalaryArbitrationHearing(context, teamId, playerId, clubBriefSalaryManwon = null, options = {}) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };

    const rgm = ensureRealisticGMState(team);
    const gm = getGM();
    const curMM = Number(String(context.currentDate || "").slice(5, 7)) || 0;
    // [수정·감사] ①판결 기간(1월·1/30 일괄 판정) 밖 실행 금지 ②대상 필수(roster1G[0] 무단 폴백 제거)
    //  ③대상 미지정 시 12월 신청 접수분이 있으면 1/30 일괄 판정 실행 ④같은 해 재판정·반복 차감 금지
    if (!options.forceIfNeeded && curMM !== 1) {
      return { ok: false, reason: "연봉조정위 판결은 1월(1/30 일괄 판정 기간)에만 실행할 수 있습니다." };
    }
    if (!playerId) {
      const pendingCount = Array.isArray(context.pendingArbitrationCases) ? context.pendingArbitrationCases.length : 0;
      if (pendingCount > 0 && gm && gm.Offseason && typeof gm.Offseason.processArbitrationHearings === "function") {
        const rep = gm.Offseason.processArbitrationHearings(context) || {};
        const decided = rep.decidedCount != null ? rep.decidedCount : pendingCount;
        // [복잡도·감사7] 요약 조립·무효 집계는 공용 헬퍼로 — INVALID를 구단 승으로 오표기하지 않는다(감사7)
        return {
          ok: true,
          delegated: true,
          decidedCount: decided,
          summary: gm.Offseason.summarizeArbitrationCases(rep, "[1/30 연봉조정위 일괄 판정]")
        };
      }
      return { ok: false, reason: "판정 대상 선수를 지정해야 합니다 (또는 12월 신청 접수 케이스가 있어야 합니다)." };
    }
    const player = team.getAllPlayers().find((p) => p.id === playerId);
    if (!player) return { ok: false, reason: "연봉조정 대상 선수가 없습니다." };
    // [수정·감사6] 다년계약(FA/비FA)은 연봉조정위 대상이 아님 — 판결이 계약을 1년으로 붕괴·연봉을 덮어썼다(실측 cy 9→1).
    // [복잡도·감사7] 공용 술어로 통일(gm-offseason.isMultiYearLocked) — 3소비처 드리프트 차단
    if (
      gm && gm.Offseason && typeof gm.Offseason.isMultiYearLocked === "function"
        ? gm.Offseason.isMultiYearLocked(player)
        : (player.contractYears || 1) > 1 || (player.nonFAContract && player.nonFAContract.active)
    ) {
      return { ok: false, reason: `${player.name} 선수는 다년계약 중이라 연봉조정위원회 조정 대상이 아닙니다.` };
    }
    if ((context.pendingArbitrationCases || []).some((c) => c && c.playerId === player.id)) {
      return { ok: false, reason: `${player.name} 선수는 12월 접수된 조정 케이스가 있습니다 — 1/30 일괄 판정으로 처리됩니다.` };
    }
    // [수정·감사7] 1/30 일괄판정 결과(ctx.arbitrationResults)도 판정 이력 — 미반영 시 1/31 단건 재판정으로 이중 정산(실측 22000→19400)
    if (isArbitrationDecidedThisYear(context, rgm, player.id)) {
      return { ok: false, reason: `${player.name} 선수는 올해 이미 판결이 완료되었습니다 (연 1회).` };
    }

    const calcFair =
      gm && gm.Offseason && typeof gm.Offseason.calculateFairSalary === "function"
        ? gm.Offseason.calculateFairSalary
        : (p) => Math.max(3000, Math.round((p.getTrueOvr() - 55) * 1200));

    const minSal = gm && gm.getMinSalary ? gm.getMinSalary(context && context.currentYear) : 3000;
    const fairSalary = calcFair(player);
    const playerDemand = round100(fairSalary * 1.12);
    const clubOffer =
      clubBriefSalaryManwon != null
        ? Math.max(minSal, round100(Number(clubBriefSalaryManwon)))
        : round100(fairSalary * 0.88);

    // KBO 연봉조정위 판결: 구단의 세이버메트릭스 고과 자료가 치밀하여 구단 승소 판결 확률이 높음 (구단 제시액이 적정가의 78% 이상이면 구단 승)
    const clubGap = Math.abs(fairSalary - clubOffer);
    const playerGap = Math.abs(playerDemand - fairSalary);
    const clubWon = clubOffer >= fairSalary * 0.78 && clubGap <= playerGap * 1.35;

    const finalSalary = clubWon ? clubOffer : playerDemand;
    const savedManwon = Math.max(0, playerDemand - finalSalary);
    player.salary = finalSalary;
    player.contractYears = 1;

    const curDate = context.currentDate || `${context.currentYear || 2025}-01-31`;
    ensurePlayerMorale(player);

    if (clubWon) {
      // [구단 승소 딜레마]: 연봉은 절감했으나 해당 선수 사기 -50 및 구단 신뢰도 -50 락바텀 추락!
      const prevMorale = player.morale || 72;
      // [수정·감사] `|| 75` 는 신뢰도 0 을 falsy 로 삼켜 판결마다 0→25 로 부활시켰다 — 0 을 0 으로 유지
      const prevTrust = Number.isFinite(Number(rgm.clubTrustScore)) ? Number(rgm.clubTrustScore) : 75;
      player.morale = clamp(prevMorale - 50, 5, 100);
      player.cond = 0.88;
      player.tradeDemand = true;
      player.moraleReason = "연봉조정위원회 구단 승소로 인한 극심한 감정 상처 및 신뢰 파탄 (사기 -50 락바텀)";
      rgm.clubTrustScore = clamp(prevTrust - 50, 0, 100);

      const caseRecord = {
        date: curDate,
        year: context.currentYear || 2025,
        playerId: player.id,
        playerName: player.name,
        pos: player.pos,
        fairSalary,
        clubOffer,
        playerDemand,
        finalSalary,
        savedManwon,
        winner: "CLUB",
        playerMoraleAfter: player.morale,
        clubTrustAfter: rgm.clubTrustScore
      };
      rgm.arbitrationHistory.unshift(caseRecord);

      const summary = `[1월 말 연봉조정위원회 판결: 구단 승소!] ${player.name}(${player.pos}) 조정 심판에서 구단 제시액(${clubOffer.toLocaleString()}만 원)이 채택되어 ${savedManwon.toLocaleString()}만 원을 절감했습니다! 그러나 패소한 선수의 자존심 상처로 [선수 사기 -50 (${prevMorale}→${
        player.morale
      }) 및 구단 신뢰도 -50 (${prevTrust}→${rgm.clubTrustScore}) 락바텀 추락] 후유증이 발생했습니다!`;

      rgm.realisticLogs.unshift({
        date: curDate,
        type: "ARBITRATION_CLUB_WON_ROCKBOTTOM",
        message: summary
      });

      return {
        ok: true,
        winner: "CLUB",
        caseRecord,
        savedManwon,
        playerMoraleDelta: -50,
        clubTrustDelta: -50,
        playerMorale: player.morale,
        clubTrustScore: rgm.clubTrustScore,
        summary
      };
    } else {
      // 선수 승소
      player.morale = clamp((player.morale || 70) - 10, 0, 100);
      team.ownerTrust = clamp((team.ownerTrust || 60) - 6, 0, 100);
      const caseRecord = {
        date: curDate,
        year: context.currentYear || 2025,
        playerId: player.id,
        playerName: player.name,
        pos: player.pos,
        fairSalary,
        clubOffer,
        playerDemand,
        finalSalary,
        savedManwon: 0,
        winner: "PLAYER",
        playerMoraleAfter: player.morale,
        clubTrustAfter: rgm.clubTrustScore
      };
      rgm.arbitrationHistory.unshift(caseRecord);

      const summary = `[1월 말 연봉조정위원회 판결: 선수 승소] 위원회가 ${player.name}(${player.pos}) 선수의 요구액(${playerDemand.toLocaleString()}만 원) 손을 들어주었습니다. (구단주 신임도 -6)`;
      rgm.realisticLogs.unshift({
        date: curDate,
        type: "ARBITRATION_PLAYER_WON",
        message: summary
      });

      return {
        ok: true,
        winner: "PLAYER",
        caseRecord,
        savedManwon: 0,
        playerMorale: player.morale,
        clubTrustScore: rgm.clubTrustScore,
        summary
      };
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // [메카닉 3] 예비 FA 보상금 뻥튀기 사전 방어 전략 (FA_PREEMPTIVE_BUMP)
  // ─────────────────────────────────────────────────────────────────────────
  /**
   * FA 자격 취득 1년 전(faYears === 7, 대졸은 6~7) 핵심 선수 목록 및 보상금 장벽 상승 시뮬레이션 조회
   */
  function getPreemptiveFABumpCandidates(context, teamId) {
    if (!context) return [];
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return [];

    const allDom = team
      .getAllPlayers()
      .filter((p) => (!p.nationality || p.nationality === "KOR") && p.status !== "MILITARY");

    // 1순위: faYears === 7 (또는 대졸 6년차), 없으면 FA 임박 핵심 선수(faYears >= 5) 상위 노출
    let candidates = allDom.filter(
      (p) => (p.faYears === 7 || (p.origin === "UNIV" && p.faYears === 6)) && (p.contractYears || 1) <= 1
    );
    if (candidates.length === 0) {
      candidates = allDom
        .filter((p) => (p.faYears || 0) >= 5 && (p.contractYears || 1) <= 1)
        .sort((a, b) => b.getTrueOvr() - a.getTrueOvr())
        .slice(0, 4);
    }

    return candidates
      .sort((a, b) => b.getTrueOvr() - a.getTrueOvr())
      .map((p) => {
        const curSal = p.salary || 15000;
        return {
          playerId: p.id,
          name: p.name,
          pos: p.pos,
          age: p.age,
          faYears: p.faYears || 7,
          trueOvr: p.getTrueOvr(),
          currentSalaryManwon: curSal,
          // ponytail: 150/200% 카드·보상금 추정 필드 7개는 소비처 0(감사7 실측) — UI가
          // currentSalaryManwon으로 자체 계산. 150% 옵션을 다시 노출할 계획이 생기면 되돌린다.
          alreadyBumped: Boolean(p.preemptiveBumpApplied)
        };
      });
  }

  /**
   * FA 1년 전(faYears === 7) 핵심 선수의 연봉을 일부러 대폭 인상(150~200%)하여 타 구단 AI의 보상금(전년도 연봉 200~300%) 입찰을 차단
   */
  function applyPreemptiveFASalaryBump(context, teamId, playerId, bumpMultiplier = 1.8) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };

    const rgm = ensureRealisticGMState(team);
    const player = team.getAllPlayers().find((p) => p.id === playerId);
    if (!player) return { ok: false, reason: "대상 선수를 찾을 수 없습니다." };
    // [수정·감사6] 재적용 차단 — UI disabled가 유일한 방어선이라 API/세이브 경로에서 중복 호출 시
    //  연봉 1.8배 누적·예산 반복 차감이 가능했다(실측 10,000→20,000→40,000).
    if (player.preemptiveBumpApplied) {
      return { ok: false, reason: `${player.name} 선수는 이미 예비 FA 보상금 뻥튀기를 적용한 선수입니다.` };
    }
    // [수정·감사7] 자격 가드 — UI 밖 API 경로에서 신인 faYears 0→7·다년계약 연봉 인상이 가능했다(실측).
    if ((player.contractYears || 1) > 1 || (player.faYears || 0) < (player.origin === "UNIV" ? 6 : 7)) {
      return { ok: false, reason: `${player.name} 선수는 예비 FA 방어 대상이 아닙니다(FA 자격 도달·단년 계약만).` };
    }

    const mult = clamp(Number(bumpMultiplier) || 1.8, 1.5, 2.0);
    const prevSalary = Math.max(10000, player.salary || 18000);
    const bumpedSalary = round100(prevSalary * mult);
    const extraCost = bumpedSalary - prevSalary;

    if (team.getAvailableBudget() - extraCost < 0) {
      return { ok: false, reason: "여유 예산이 부족하여 전략적 고액 연봉 인상을 집행할 수 없습니다." };
    }

    // [위생·감사6] 예산 차감 clamp 통일 — 다른 경로는 전부 clamp(-750만~100억)인데 여기만 무클램프
    team.budget = clamp((team.budget || 3000000) - extraCost, -7500000, 10000000);
    player.salary = bumpedSalary;
    player.faYears = 7;
    player.preemptiveBumpApplied = true;
    player.preemptiveBumpFactor = mult;
    ensurePlayerMorale(player);
    player.morale = clamp(player.morale + 20, 0, 100);

    if (!rgm.preemptiveBumpedPlayerIds.includes(player.id)) {
      rgm.preemptiveBumpedPlayerIds.push(player.id);
    }

    const comp200 = bumpedSalary * 2;
    const comp300 = bumpedSalary * 3;
    const curDate = context.currentDate || `${context.currentYear || 2025}-01-25`;
    const summary = `[예비 FA 보상금 뻥튀기 방어 전략 가동!] 예비 FA(faYears=7) 핵심 ${player.name}(${player.pos}, OVR ${player.getTrueOvr()}) 선수의 연봉을 ${Math.round(
      mult * 100
    )}% 전격 인상(${(prevSalary / 10000).toFixed(2)}억 → ${(bumpedSalary / 10000).toFixed(
      2
    )}억 원)했습니다! 이제 타 구단이 FA 영입 시 지급해야 할 보상금이 [20인 외 + ${(comp200 / 10000).toFixed(
      2
    )}억 원(200%) 또는 전액 ${(comp300 / 10000).toFixed(
      2
    )}억 원(300%)]으로 폭증하여 타 구단 AI 입찰 확률이 -72% 급감합니다!`;

    rgm.realisticLogs.unshift({
      date: curDate,
      type: "FA_PREEMPTIVE_BUMP_APPLIED",
      playerId: player.id,
      message: summary
    });

    return {
      ok: true,
      playerId: player.id,
      playerName: player.name,
      prevSalaryManwon: prevSalary,
      bumpedSalaryManwon: bumpedSalary,
      bumpMultiplier: mult,
      newComp200Manwon: comp200,
      newComp300Manwon: comp300,
      aiBiddingProbabilityMultiplier: +clamp(1 / (mult * 2.2), 0.10, 0.35).toFixed(2),
      summary
    };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // [메카닉 4] 트레이드 마감일 Buyer / Seller 스탠스 엔진 (DEADLINE_STANCE)
  // ─────────────────────────────────────────────────────────────────────────
  /**
   * 7월 31일 트레이드 마감일 시점, 10개 구단 순위에 따라 Buyer(대권 도전) vs Seller(리빌딩 유망주 수집) AI 스탠스 자동 판정
   */
  function evaluateDeadlineMarketStances(context) {
    if (!context || !Array.isArray(context.kboTeams)) return { ok: false, stances: [] };
    const gm = getGM();
    if (gm && typeof gm.calculateKBOStandings === "function") {
      gm.calculateKBOStandings(context);
    }

    const standings =
      Array.isArray(context.standings) && context.standings.length > 0
        ? context.standings
        : context.kboTeams.map((t, idx) => ({
            rank: idx + 1,
            teamId: t.id,
            teamName: t.name,
            w: t.record ? t.record.w : 0,
            l: t.record ? t.record.l : 0,
            winPct: t.record ? t.record.winPct : 0.5
          }));

    const teamStances = standings.map((row, idx) => {
      const rank = row.rank || idx + 1;
      const team = context.getTeam(row.teamId);
      const rgm = team ? ensureRealisticGMState(team) : null;
      let autoStance = "HYBRID";
      let stanceLabel = "⚖️ 중립/핀포인트 스왑 (5~6위 가을야구 경합)";
      let strategyDesc = "취약 포지션 1:1 맞트레이드 및 불펜 보강 탐색";

      if (rank <= 4) {
        autoStance = "BUYER";
        stanceLabel = "🔥 BUYER (1~4위 윈나우 대권 도전)";
        strategyDesc = "2군 유망주·드래프트 지명권을 지불하고 타 구단 렌탈 베테랑 즉시전력감 공격적 영입";
      } else if (rank >= 7) {
        autoStance = "SELLER";
        stanceLabel = "🌱 SELLER (7~10위 리빌딩·유망주 수집)";
        strategyDesc = "고액·예비 FA 베테랑을 Buyer 구단에 양도하고 고포텐셜 유망주 및 상위 지명권 확보";
      }

      const effectiveStance =
        rgm && rgm.deadlineStance && rgm.deadlineStance !== "AUTO" ? rgm.deadlineStance : autoStance;

      // [위생·감사6] team.marketDeadlineStance 쓰기 제거 — src 전체 참조 1회=이 쓰기뿐(읽는 곳 0)

      return {
        rank,
        teamId: row.teamId,
        teamName: row.teamName,
        winPct: row.winPct,
        autoStance,
        effectiveStance,
        stanceLabel:
          effectiveStance === "BUYER"
            ? "🔥 BUYER (윈나우 베테랑 매수)"
            : effectiveStance === "SELLER"
            ? "🌱 SELLER (베테랑 매각 & 유망주·픽 수집)"
            : stanceLabel,
        strategyDesc
      };
    });

    return {
      ok: true,
      deadlineDate: `${context.currentYear || 2025}-07-31`,
      teamStances
    };
  }

  /**
   * 당해 연도(id 접두 `DEADLINE_*_<년도>_`) 마감 스탠스 제안만 추출 — 표시 계층 공용.
   * 익년 1월에 지난 시즌 제안이 대기 수("딜 N건")로 남던 허수 제거(체결은 실행기가 7월·연도 검사로 이미 차단).
   */
  function getCurrentDeadlineProposals(context, rgmState) {
    // [수정·감사6] 마감 구간(7월)에서만 조회 — 연도만 필터라 11~12월에도 실행 불가 딜 배너가 남았다(실측 shown=4).
    //  실행 경로(executeDeadlineStanceDeal)는 이미 7월 전용 가드가 있으므로 조회와 기준을 맞춘다.
    const md = String((context && context.currentDate) || "").slice(5, 10);
    if (!(md >= "07-01" && md <= "07-31")) return [];
    const yearTag = String((context && context.currentYear) || 2025);
    const list = rgmState && Array.isArray(rgmState.deadlineProposals) ? rgmState.deadlineProposals : [];
    // [위생·감사6 리뷰 F2] 연도 매칭을 구조화 year 필드 우선으로 — id 부분문자열은 구세이브 폴백
    return list.filter((p) => p && (p.year != null ? Number(p.year) === Number(yearTag) : String(p.id || "").indexOf(yearTag) >= 0));
  }

  /**
   * 7월 31일 마감일 시점 유저 구단 스탠스(BUYER vs SELLER) 설정 및 맞춤형 AI 트레이드 오퍼 생성
   */
  function generateDeadlineTradeProposals(context, userStanceOverride = null) {
    if (!context) return { ok: false, proposals: [] };
    const userTeam = context.getUserTeam();
    if (!userTeam) return { ok: false, proposals: [] };

    const rgm = ensureRealisticGMState(userTeam);
    if (userStanceOverride && ["BUYER", "SELLER", "AUTO"].includes(userStanceOverride)) {
      rgm.deadlineStance = userStanceOverride;
    }

    const market = evaluateDeadlineMarketStances(context);
    const userEntry =
      market.teamStances.find((s) => s.teamId === userTeam.id) || market.teamStances[0];
    const myStance =
      userStanceOverride && userStanceOverride !== "AUTO"
        ? userStanceOverride
        : userEntry.effectiveStance === "HYBRID"
        ? "BUYER"
        : userEntry.effectiveStance;

    const proposals = [];
    // [수정] KBO 규정(내국인↔내국인 / 외국인↔외국인 동수) — 같은 국적 트랙 조합만 제안을 생성한다.
    //  예전엔 규정 무시 조합이 생성돼 실행 단계 옆문(검사 생략)으로만 체결되던 것을 생성 단계에서 바로잡음.
    const sameTrack = (a, b) => Boolean(a.nationality && a.nationality !== "KOR") === Boolean(b.nationality && b.nationality !== "KOR");

    if (myStance === "BUYER") {
      // 유저가 BUYER: Seller AI 구단들이 보유한 고OVR 베테랑(만 28세+, OVR 72+)을 매물로 내놓고 우리 구단의 2군 유망주(24세 이하) 요구
      const sellerTeams = market.teamStances
        .filter((s) => s.teamId !== userTeam.id && (s.effectiveStance === "SELLER" || s.rank >= 6))
        .map((s) => context.getTeam(s.teamId))
        .filter(Boolean);

      const myProspects = [...userTeam.roster2G, ...userTeam.rosterDev]
        .filter((p) => p.age <= 25)
        .sort((a, b) => (b.potential || 78) - (a.potential || 78));

      sellerTeams.forEach((sTeam, idx) => {
        const rentalVet = sTeam
          .getAllPlayers()
          .filter((p) => p.age >= 28 && p.getTrueOvr() >= 71 && (!p.injury || !p.injury.active))
          .sort((a, b) => b.getTrueOvr() - a.getTrueOvr())
          .find((v) => myProspects.some((pro) => sameTrack(pro, v))); // 같은 트랙 유망주가 있는 베테랑만
        const matching = rentalVet ? myProspects.filter((pro) => sameTrack(pro, rentalVet)) : [];
        const askProspect = matching.length ? matching[idx % matching.length] : null;

        if (rentalVet && askProspect) {
          proposals.push({
            id: `DEADLINE_BUY_${context.currentYear || 2025}_${sTeam.id}_${rentalVet.id}`,
            year: context.currentYear || 2025, // [위생·감사6 리뷰 F2] 연도 매칭용 구조화 필드
            userStance: "BUYER",
            partnerTeamId: sTeam.id,
            partnerTeamName: sTeam.name,
            partnerStance: "SELLER",
            acquirePlayerId: rentalVet.id,
            acquirePlayerName: rentalVet.name,
            acquirePos: rentalVet.pos,
            acquireAge: rentalVet.age,
            acquireOvr: rentalVet.getTrueOvr(),
            sendPlayerId: askProspect.id,
            sendPlayerName: askProspect.name,
            sendPos: askProspect.pos,
            sendAge: askProspect.age,
            sendPot: askProspect.potential || 80,
            bonusPickRound: null,
            headline: `[7/31 마감일 BUYER 딜] ${sTeam.name}(Seller) 렌탈 베테랑 ${rentalVet.name}(${rentalVet.pos}, ${rentalVet.age}세·OVR ${rentalVet.getTrueOvr()}) 영입 ↔ 우리 유망주 ${askProspect.name}(${askProspect.pos}, ${askProspect.age}세·포텐 ${askProspect.potential}) 지불`
          });
        }
      });
    } else {
      // 유저가 SELLER: 우리 구단의 고연차 베테랑을 Buyer AI 구단(1~5위)에 양도하고 상대의 최고 유망주 + 2R 지명권 수급
      const buyerTeams = market.teamStances
        .filter((s) => s.teamId !== userTeam.id && (s.effectiveStance === "BUYER" || s.rank <= 5))
        .map((s) => context.getTeam(s.teamId))
        .filter(Boolean);

      const myVeterans = userTeam
        .getAllPlayers()
        .filter((p) => p.age >= 28 && p.getTrueOvr() >= 70)
        .sort((a, b) => b.getTrueOvr() - a.getTrueOvr());

      buyerTeams.forEach((bTeam) => {
        const prospects = [...bTeam.roster2G, ...bTeam.rosterDev]
          .filter((p) => p.age <= 24)
          .sort((a, b) => (b.potential || 80) - (a.potential || 80));
        // 같은 국적 트랙 유망주가 있는 베테랑만 매물로 낸다 (KBO 규정)
        let sendVet = null;
        let topProspect = null;
        for (const vet of myVeterans) {
          const cand = prospects.find((pro) => sameTrack(pro, vet));
          if (cand) {
            sendVet = vet;
            topProspect = cand;
            break;
          }
        }

        if (topProspect && sendVet) {
          const nextDraftYear = (context.currentYear || 2025) + 1;
          // [S20-3 B-6] 상대 구단이 실제 2R 지명권을 보유한 경우에만 보너스 지명권 포함 (양도된 픽이면 체결 영구 실패 방지)
          const has2RPick = !(context.draftPickTransfers || []).some(
            (tr) => tr && tr.year === nextDraftYear && tr.round === 2 && tr.fromTeamId === bTeam.id
          );
          proposals.push({
            id: `DEADLINE_SELL_${context.currentYear || 2025}_${bTeam.id}_${topProspect.id}`,
            year: context.currentYear || 2025, // [위생·감사6 리뷰 F2] 연도 매칭용 구조화 필드
            userStance: "SELLER",
            partnerTeamId: bTeam.id,
            partnerTeamName: bTeam.name,
            partnerStance: "BUYER",
            acquirePlayerId: topProspect.id,
            acquirePlayerName: topProspect.name,
            acquirePos: topProspect.pos,
            acquireAge: topProspect.age,
            acquireOvr: topProspect.getTrueOvr(),
            acquirePot: topProspect.potential || 85,
            sendPlayerId: sendVet.id,
            sendPlayerName: sendVet.name,
            sendPos: sendVet.pos,
            sendAge: sendVet.age,
            sendOvr: sendVet.getTrueOvr(),
            bonusPickRound: has2RPick ? 2 : null,
            headline: `[7/31 마감일 SELLER 딜] 우리 베테랑 ${sendVet.name}(${sendVet.pos}, ${sendVet.age}세·OVR ${sendVet.getTrueOvr()}) 양도 ↔ ${bTeam.name}(Buyer) 특급 유망주 ${topProspect.name}(${topProspect.pos}, ${topProspect.age}세·포텐 ${topProspect.potential})${has2RPick ? " + 2R 지명권 확보" : " 확보"}`
          });
        }
      });
    }

    rgm.deadlineProposals = proposals;
    return {
      ok: true,
      userRank: userEntry.rank,
      userStance: myStance,
      marketStances: market.teamStances,
      proposals
    };
  }

  /**
   * 7월 31일 Buyer / Seller 마감일 딜 즉시 체결
   */
  function executeDeadlineStanceDeal(context, proposalId) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const userTeam = context.getUserTeam();
    if (!userTeam) return { ok: false, reason: "구단을 찾을 수 없습니다." };
    // [수정] 마감 시한·연간 상한·가치 평가는 아래 정규 트레이드 경로(evaluateTradePackage→executePackageTrade)가 단일 검사한다.

    const rgm = ensureRealisticGMState(userTeam);
    // [수정·감사] ① 7월(마감월)에만 체결 — 기존엔 연중 아무 날짜에나 체결됐다(익년 5월 '작년 7/31 딜' 실측)
    //  ② 지난 시즌 제안 id 폴백 제거 — id 불일치 시 남은 첫 제안으로 낙하해 다른 선수가 체결되던 문제
    const mdNow = String(context.currentDate || "").slice(5, 7);
    if (mdNow !== "07") {
      return { ok: false, reason: "7/31 마감일 스탠스 딜은 7월(마감 시즌)에만 체결할 수 있습니다." };
    }
    if (!Array.isArray(rgm.deadlineProposals) || rgm.deadlineProposals.length === 0) {
      generateDeadlineTradeProposals(context);
    }
    const yearTag = String(context.currentYear || 2025);
    // [위생·감사6 리뷰 F2] 연도 매칭 구조화 필드 우선(구세이브는 id 폴백) — 선수 id가 연도 4자리를 품어도 유령 제안 없음
    const isCurrentYear = (p) => p && (p.year != null ? Number(p.year) === Number(yearTag) : String(p.id || "").indexOf(yearTag) >= 0);
    const deal = proposalId
      ? rgm.deadlineProposals.find((p) => p.id === proposalId && isCurrentYear(p)) || null
      : rgm.deadlineProposals.find(isCurrentYear) || null;
    if (!deal) return { ok: false, reason: proposalId ? "이미 처리되었거나 지난 시즌 제안입니다. (7월에 재생성)" : "체결 가능한 마감일 트레이드 오퍼가 없습니다." };

    const partnerTeam = context.getTeam(deal.partnerTeamId);
    if (!partnerTeam) return { ok: false, reason: "상대 구단을 찾을 수 없습니다." };

    const sendPlayer = userTeam.getAllPlayers().find((p) => p.id === deal.sendPlayerId);
    const acqPlayer = partnerTeam.getAllPlayers().find((p) => p.id === deal.acquirePlayerId);
    if (!sendPlayer || !acqPlayer) {
      return { ok: false, reason: "트레이드 대상 선수가 이미 이동했습니다." };
    }

    // [수정] 마감일 스탠스 딜도 정규 트레이드 경로로만 체결 — 가치 평가(마감 시한·국적 규정) + 정식 실행
    //  (지명권 양도 기록·tradeHistory·이사비·AI 반응·감독 요청 달성 판정까지 executePackageTrade가 일괄 처리).
    //  시세 변동으로 카드가 부족해졌으면 정규 자동 조율(autoBalanceTradePackage)로 지명권·현금을 보강한다.
    const gmSetup = getGM() && getGM().Setup;
    if (!gmSetup || typeof gmSetup.evaluateTradePackage !== "function" || typeof gmSetup.executePackageTrade !== "function") {
      return { ok: false, reason: "트레이드 평가 모듈(Setup)을 불러오지 못했습니다." };
    }
    let spec = {
      targetTeamId: partnerTeam.id,
      myPlayerIds: [sendPlayer.id],
      targetPlayerIds: [acqPlayer.id],
      targetPickRounds: deal.bonusPickRound ? [deal.bonusPickRound] : []
    };
    let ev = gmSetup.evaluateTradePackage(context, spec);
    if (ev.ok && ev.canTradeNow && !ev.isAcceptable) {
      const bal = gmSetup.autoBalanceTradePackage(context, spec);
      if (bal && bal.ok && bal.balancedSpec) {
        spec = bal.balancedSpec;
        ev = bal.evaluation || gmSetup.evaluateTradePackage(context, spec);
      }
    }
    if (!ev.ok) return { ok: false, reason: ev.reason || "트레이드 평가에 실패했습니다." };
    if (!ev.canTradeNow) {
      return { ok: false, reason: "트레이드 마감 시한(7월 31일)이 경과하여 마감일 딜을 실행할 수 없습니다. (11월 비시즌 개장 시 재개)" };
    }
    if (!ev.isAcceptable) {
      return { ok: false, reason: ev.aiComment || "상대 구단이 카드를 거절했습니다." };
    }
    const execDeadline = gmSetup.executePackageTrade(context, { ...spec, skipTradeVeto: true }); // 프런트가 합의한 마감일 딜 — 거부권 대상 제외
    if (!execDeadline || !execDeadline.ok) {
      return { ok: false, reason: (execDeadline && execDeadline.reason) || "트레이드 체결에 실패했습니다." };
    }

    if (deal.userStance === "BUYER") {
      rgm.farmSystemHealth = clamp(rgm.farmSystemHealth - 8, 0, 100);
      fulfillTradeDirective(context, userTeam.id, [acqPlayer]);
    } else {
      rgm.farmSystemHealth = clamp(rgm.farmSystemHealth + 14, 0, 100);
    }

    rgm.deadlineProposals = rgm.deadlineProposals.filter((p) => p.id !== deal.id);
    const curDate = context.currentDate || `${context.currentYear || 2025}-07-31`;
    // [수정·감사] 자동 조율 지출·수급(현금·지명권)을 요약에 명시 — 기존엔 무표기 차감이 있었다
    const dlCash = Number(spec.cashOfferManwon) || 0;
    const dlPicksGiven = Array.isArray(spec.myPickRounds) ? spec.myPickRounds.length : 0;
    const dlPicksGot = Array.isArray(spec.targetPickRounds) ? spec.targetPickRounds.length : 0;
    const dlNote = `${dlCash > 0 ? ` · 현금 ${(dlCash / 10000).toFixed(1)}억 지출` : ""}${
      dlPicksGiven > 0 ? ` · 지명권 ${dlPicksGiven}장 지출` : ""
    }${dlPicksGot > 0 ? ` · 지명권 ${dlPicksGot}장 수급` : ""}`;
    const summary = `[7/31 트레이드 마감일 ${deal.userStance} 딜 타결!] ${deal.headline}${dlNote}`;

    rgm.realisticLogs.unshift({
      date: curDate,
      type: `DEADLINE_${deal.userStance}_DEAL`,
      message: summary
    });

    return {
      ok: true,
      deal,
      acquiredPlayer: acqPlayer,
      sentPlayer: sendPlayer,
      farmSystemHealth: rgm.farmSystemHealth,
      summary
    };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // [메카닉 5] 과도한 감봉 시 선수단 집단 항명 & 미디어 여론전 (SQUAD_REBELLION)
  // ─────────────────────────────────────────────────────────────────────────
  /**
   * 연봉 삭감율이 높을 때 [선수단 집단 항명] 발동 (팀 전체 컨디션 및 팬 민심 하락)
   */
  function evaluateSquadRebellion(context, teamId, salaryCutSummary = {}) {
    if (!context) return { ok: false, rebellionTriggered: false };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, rebellionTriggered: false };

    const rgm = ensureRealisticGMState(team);
    const prevPayroll = Number(salaryCutSummary.prevTotalPayroll) || 1100000;
    const newPayroll = Number(salaryCutSummary.newTotalPayroll) || prevPayroll;
    const cutRate = prevPayroll > 0 ? (prevPayroll - newPayroll) / prevPayroll : 0;
    const steepCutsCount = Array.isArray(salaryCutSummary.playerResults)
      ? salaryCutSummary.playerResults.filter((r) => r.diff < -5400).length
      : 0;

    const shouldTrigger =
      Boolean(salaryCutSummary.forceTrigger) ||
      salaryCutSummary.userPolicy === "AUSTERITY" ||
      cutRate >= 0.10 ||
      steepCutsCount >= 4;

    if (!shouldTrigger) {
      return {
        ok: true,
        rebellionTriggered: false,
        cutRatePct: +(cutRate * 100).toFixed(1)
      };
    }

    // 집단 항명 발동: 선수단 전체 컨디션 하락(-0.12), 팀 사기 급락(-18), 팬 민심 하락(-15), 언론 여론 하락(-20)
    team.getAllPlayers().forEach((p) => {
      p.cond = +clamp((p.cond || 1.0) - 0.12, 0.72, 1.15).toFixed(2);
      ensurePlayerMorale(p);
      p.morale = clamp(p.morale - 18, 10, 100);
    });
    const newTeamMorale = applyTeamMoraleDelta(team, 0);
    const prevFan = team.fanRatio || 55;
    team.fanRatio = clamp(prevFan - 15, 0, 100);
    rgm.mediaSentiment = clamp((rgm.mediaSentiment || 65) - 20, 0, 100);

    const captainPlayer =
      team.roster1G.slice().sort((a, b) => b.age + b.getTrueOvr() - (a.age + a.getTrueOvr()))[0] ||
      team.roster1G[0];

    const curDate = context.currentDate || `${context.currentYear || 2025}-01-28`;
    const rebellionEvent = {
      id: `REBELLION_${context.currentYear || 2025}_${Date.now()}`,
      type: "SQUAD_REBELLION",
      date: curDate,
      teamId: team.id,
      captainName: captainPlayer ? captainPlayer.name : "선수단 주장",
      cutRatePct: Math.max(15, Math.round(cutRate * 100)),
      fanRatioAfter: team.fanRatio,
      mediaSentimentAfter: rgm.mediaSentiment,
      teamMoraleAfter: newTeamMorale,
      title: `[선수단 집단 항명 사태 발발!] 고강도 감봉 칼바람에 ${
        captainPlayer ? captainPlayer.name : "주장단"
      } 중심 단체 행동 및 언론 성명 발표`,
      desc: `과도한 연봉 삭감에 반발한 선수단이 자율훈련 보이콧과 언론 익명 인터뷰에 나섰습니다! 팀 전체 컨디션(-0.12)과 팬 민심(-15 → ${team.fanRatio}), 언론 여론(-20 → ${rgm.mediaSentiment})이 급락했습니다. 단장의 공식 미디어 인터뷰 대처 방향을 선택하십시오.`,
      resolved: false
    };

    rgm.activeSquadRebellion = rebellionEvent;
    if (Array.isArray(context.pendingEvents)) {
      context.pendingEvents.push(rebellionEvent);
    }

    rgm.realisticLogs.unshift({
      date: curDate,
      type: "SQUAD_REBELLION_TRIGGERED",
      message: `${rebellionEvent.title} — 팀 전체 컨디션 -0.12 하락, 팬 민심 -15 하락(${prevFan}→${team.fanRatio})`
    });

    return {
      ok: true,
      rebellionTriggered: true,
      rebellionEvent,
      fanRatio: team.fanRatio,
      mediaSentiment: rgm.mediaSentiment,
      teamMorale: newTeamMorale
    };
  }

  /**
   * 선수단 집단 항명 사태에 대한 단장의 미디어 인터뷰 대처 (구단주 신임도 및 언론 여론 수치 변동)
   * @param {string} responseStrategy - "HARDLINE_PRINCIPLE" | "CONCILIATORY_BONUS" | "TRANSPARENT_REBUILD_PR"
   */
  function handleRebellionMediaResponse(context, teamId, responseStrategy = "TRANSPARENT_REBUILD_PR") {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };

    const rgm = ensureRealisticGMState(team);
    // [수정] 진행 중인 집단 항명이 있을 때만 미디어 대응이 유효하다 — 사건 없이 연타해 팬심·사기 부스터로 쓰이던 옆문 제거(사건 1건 = 1회)
    if (!rgm.activeSquadRebellion || rgm.activeSquadRebellion.resolved) {
      return { ok: false, reason: "현재 진행 중인 선수단 집단 항명 사태가 없습니다." };
    }
    const curDate = context.currentDate || `${context.currentYear || 2025}-01-30`;
    let summary = "";

    if (responseStrategy === "HARDLINE_PRINCIPLE") {
      // 1) 강경 원칙론 인터뷰 ("성적 부진엔 칼 같은 삭감이 구단 원칙"): 구단주 신임도 +10 상승, 그러나 언론 여론 -18, 팬 민심 -10, 팀 사기 -12 추가 하락
      team.ownerTrust = clamp((team.ownerTrust || 60) + 10, 0, 100);
      rgm.mediaSentiment = clamp((rgm.mediaSentiment || 50) - 18, 0, 100);
      team.fanRatio = clamp((team.fanRatio || 50) - 10, 0, 100);
      const newMorale = applyTeamMoraleDelta(team, -12);
      summary = `[미디어 인터뷰: 강경 원칙론 천명] "성적과 데이터 고과에 타협은 없다"고 발표했습니다. 예산 절감을 반긴 구단주 신임도는 +10(→${team.ownerTrust}) 상승했으나, 언론 여론 -18(→${rgm.mediaSentiment}), 팬 민심 -10(→${team.fanRatio}), 선수단 사기 -12(→${newMorale})로 냉각되었습니다.`;
    } else if (responseStrategy === "CONCILIATORY_BONUS") {
      // 2) 유화책 & 승리수당 인센티브 신설 ("선수단 자존심 존중 및 1.5억 포스트시즌 보너스 풀 약정"): 예산 -1.5억, 구단주 신임도 -4, 언론 여론 +22, 팬 민심 +14, 팀 컨디션/사기 완전 회복
      // [위생·감사6] 예산 차감 clamp 통일 — 유화책 1.5억도 예산 하한(-750만) 보호
      team.budget = clamp((team.budget || 3000000) - 15000, -7500000, 10000000);
      team.ownerTrust = clamp((team.ownerTrust || 60) - 4, 0, 100);
      rgm.mediaSentiment = clamp((rgm.mediaSentiment || 50) + 22, 0, 100);
      team.fanRatio = clamp((team.fanRatio || 50) + 14, 0, 100);
      team.getAllPlayers().forEach((p) => {
        p.cond = 1.02;
      });
      const newMorale = applyTeamMoraleDelta(team, 20);
      summary = `[미디어 인터뷰: 유화책 및 특별 승리수당(1.5억) 편성] 선수단 주장단과 화해 간담회를 열고 성적 보너스 풀을 신설했습니다! (언론 여론 +22→${rgm.mediaSentiment}, 팬 민심 +14→${team.fanRatio}, 팀 사기 +20→${newMorale}, 선수단 컨디션 정상 회복 · 구단주 신임도 -4→${team.ownerTrust})`;
    } else {
      // 3) 투명한 리빌딩 & R&D 재투자 비전 브리핑 ("절감 재원은 2군 육성 인프라에 100% 재투자"): 구단주 신임도 +6, 언론 여론 +16, 팬 민심 +9, 사기 +8 회복
      team.ownerTrust = clamp((team.ownerTrust || 60) + 6, 0, 100);
      rgm.mediaSentiment = clamp((rgm.mediaSentiment || 50) + 16, 0, 100);
      team.fanRatio = clamp((team.fanRatio || 50) + 9, 0, 100);
      team.getAllPlayers().forEach((p) => {
        p.cond = +clamp((p.cond || 0.9) + 0.08, 0.85, 1.1).toFixed(2);
      });
      const newMorale = applyTeamMoraleDelta(team, 8);
      summary = `[미디어 인터뷰: 투명한 리빌딩·인프라 재투자 브리핑] 데이터 기자간담회를 통해 페이롤 효율화 명분을 설득했습니다! (구단주 신임도 +6→${team.ownerTrust}, 언론 여론 +16→${rgm.mediaSentiment}, 팬 민심 +9→${team.fanRatio}, 팀 사기 +8→${newMorale})`;
    }

    if (rgm.activeSquadRebellion) {
      rgm.activeSquadRebellion.resolved = true;
    }
    rgm.activeSquadRebellion = null;

    rgm.realisticLogs.unshift({
      date: curDate,
      type: `REBELLION_MEDIA_${responseStrategy}`,
      message: summary
    });

    return {
      ok: true,
      responseStrategy,
      ownerTrust: team.ownerTrust,
      mediaSentiment: rgm.mediaSentiment,
      fanRatio: team.fanRatio,
      teamMorale: team.teamMorale,
      summary
    };
  }

  const ManagerConflict = {
    REPLACEMENT_MANAGER_CANDIDATES,
    MANAGER_ARCHETYPES,
    ensureManagerConflictState,
    evaluateConflictCrisis,
    triggerProtectionMandate,
    resolveProtectionMandate,
    checkManagerTradeVeto,
    resolveTradeVeto,
    expireStaleTradeDirectives,
    generateMidseasonTradeDirective,
    fulfillTradeDirective,
    resolveTradeDirectiveAction,
    resolveBoardHearing,
    fireManagerWithSeverance,
    setManagerArchetype,
    checkPlayerUsageRefusal,
    resolveUsageRefusalDilemma
  };

  const RealisticGM = {
    ManagerConflict,
    ...ManagerConflict,
    MANAGER_ARCHETYPES,
    SALARY_AGENDA_OPTIONS,
    ensureRealisticGMState,
    setManagerArchetype,
    checkPlayerUsageRefusal,
    resolveUsageRefusalDilemma,
    negotiateMultiIssueSalary,
    runSalaryArbitrationHearing,
    getPreemptiveFABumpCandidates,
    applyPreemptiveFASalaryBump,
    evaluateDeadlineMarketStances,
    getCurrentDeadlineProposals,
    generateDeadlineTradeProposals,
    executeDeadlineStanceDeal,
    evaluateSquadRebellion,
    handleRebellionMediaResponse
  };

  /* ═══════════════════════════════════════════════════════════════════════
   * [PART 2] KBO_GM.Assistant — 단장 업무 가이드 '오늘의 할 일(Today's To-Do)' 엔진
   *    - 매일/매주 구단 상태 및 날짜를 연산하여 🔴 필수 할 일(Must-Do)과
   *      🟡 추천 할 일(Recommended) 브리핑 리포트 및 원클릭 실행 제공
   * ═══════════════════════════════════════════════════════════════════════ */
  function generateDailyBriefing(context, options = {}) {
    if (!context) return { date: "2025-01-01", mustDo: [], recommended: [], totalCount: 0 };
    const audit = ensureAuditMetrics(context);
    if (audit && !options.skipAuditIncrement) {
      audit.toDoListGeneratedCount = (audit.toDoListGeneratedCount || 0) + 1;
    }
    if (context._fastAuditMode && !options.skipAuditIncrement) {
      const w = context.currentWeek || 1;
      const fastMustDo = [];
      if (w === 21 && !(context.draftState && context.draftState.isCompleted)) {
        fastMustDo.push({ id: "DRAFT_WEEK", priority: "MUST_DO", title: `[9월 3주차] ${context.currentYear} 신인 드래프트 지명` });
      }
      return {
        date: context.currentDate || `${context.currentYear}-03-22`,
        koreanDate: context.currentDate || `${context.currentYear}-03-22`,
        mustDo: fastMustDo,
        recommended: [],
        totalCount: fastMustDo.length
      };
    }
    const gm = getGM();
    const userTeam = context.getUserTeam();
    if (!userTeam) return { date: context.currentDate, mustDo: [], recommended: [], totalCount: 0 };

    const curDate = context.currentDate || `${context.currentYear}-01-01`;
    const mm = Number(curDate.slice(5, 7)) || 1;
    const dd = Number(curDate.slice(8, 10)) || 1;
    const curWeek = Number(context.currentWeek) || 1;

    const mustDo = [];
    const recommended = [];

    // ─────────────────────────────────────────────────────────────────────
    // 🔴 1. 필수 할 일 (Must-Do) 점검
    // ─────────────────────────────────────────────────────────────────────
    // (M-1) 9월 3주차(21주차) 또는 9월 23일 신인 드래프트 지명
    const isDraftPeriod = (mm === 9 && dd >= 23 && dd <= 30) || curWeek === 21;
    const draftCompleted = context.draftState && context.draftState.isCompleted;
    if (isDraftPeriod && !draftCompleted && context.draftPool && context.draftPool.length > 0) {
      const nextR = context.draftState ? context.draftState.completedRounds.length + 1 : 1;
      mustDo.push({
        id: "DRAFT_WEEK",
        priority: "MUST_DO",
        badge: "🔴 필수",
        title: `[9월 3주차 · 9월 23일] ${context.currentYear} KBO 신인 드래프트 직접 지명 (${nextR}~11R)`,
        desc: `드래프트 지명일이 도래했습니다! 유망주 ${context.draftPool.length}명 대상 1~3라운드 직접 지명·4~11라운드 스카우트팀 위임을 진행하세요.`,
        targetTab: "offseason",
        targetSubTab: "draft",
        quickActionLabel: "1~11R 자동 지명 완료"
      });
    } else if (mm === 9 && dd < 23 && !draftCompleted) {
      recommended.push({
        id: "SCOUT_DISPATCH_CHECK",
        priority: "RECOMMENDED",
        badge: "🟡 추천",
        title: `[9월 23일 드래프트 D-${23 - dd}] 유망주 스카우팅 리포트 열람 및 스카우트 파견`,
        desc: `직접 지명은 9월 23일에 오픈됩니다. 그 전까지 스카우트 파견 및 유망주 상세 능력치 리포트를 점검하세요.`,
        targetTab: "offseason",
        targetSubTab: "draft",
        quickActionLabel: "스카우트 최적 파견 자동 배정"
      });
    }

    // (M-2) 스토브리그(11월~1월 또는 29~31주차) 연봉 재계약 및 FA 시장 마감 처리
    const isStoveSeason = mm === 11 || mm === 12 || mm === 1 || (curWeek >= 29 && curWeek <= 31);
    const unrenewedCount = userTeam
      .getAllPlayers()
      .filter((p) => p.nationality === "KOR" && (p.contractYears || 1) <= 1).length;
    // [수정·감사6] 스토브 카드 처리 판정 = 스토브 시즌 키(같은 겨울 = 같은 키) — 달력 연도로 비교하면
    //  11월 처리분이 1월(연도 +1)에 '미처리'로 복귀해 필수 카드가 다시 떴다. 구세이브는 연도 플래그를 승격.
    const stoveSeasonKey =
      gm.Offseason && typeof gm.Offseason.getStoveSeasonKey === "function"
        ? gm.Offseason.getStoveSeasonKey(context)
        : context.currentYear;
    const legacyStoveYear = context._lastOffseasonProcessedYear;
    const processedStoveKey =
      context._lastOffseasonProcessedStoveKey !== undefined
        ? context._lastOffseasonProcessedStoveKey
        : legacyStoveYear === context.currentYear || (legacyStoveYear === context.currentYear - 1 && mm <= 2)
          ? stoveSeasonKey
          : null;
    if (
      isStoveSeason &&
      processedStoveKey !== stoveSeasonKey &&
      ((context.faPool && context.faPool.length > 0) || dd <= 20 || curWeek === 30)
    ) {
      mustDo.push({
        id: "STOVE_LEAGUE_RENEWAL_FA",
        priority: "MUST_DO",
        badge: "🔴 필수",
        title: `비시즌 FA 시장(${(context.faPool || []).length}명) & 국내 선수 연봉 재계약(${unrenewedCount}명)`,
        desc: `개막 전 선수단 연봉 재계약과 FA 시장 입찰/외국인 구성을 마무리하세요.`,
        targetTab: "offseason",
        targetSubTab: context.faPool && context.faPool.length > 0 ? "fa" : "salary",
        quickActionLabel: "적정안 연봉·FA 일괄 처리"
      });
    }

    // (M-3) 외국인 6주(42일) 이상 장기 부상 시 대체 외인 영입 또는 재활 완료 외인 복귀 결정 (pendingEvents 연동)
    const longInjForeign = userTeam
      .getAllPlayers()
      .find(
        (p) =>
          p.nationality !== "KOR" &&
          !p.isAsianQuarter &&
          p.injury &&
          p.injury.active &&
          ((p.injury.weeksLeft || 0) >= 6 || (p.injury.daysLeft || 0) >= 42)
      );
    const pending6WkEvent = (context.pendingEvents || []).find(
      (ev) => ev.type === "FOREIGN_6WK_REPLACEMENT_RIGHT" && ev.teamId === userTeam.id && !ev.resolved
    );
    const rehabReadyForeign = (userTeam.foreignRehabList || []).find(
      (p) => !p.injury || !p.injury.active || (p.injury.daysLeft || 0) <= 0
    );
    if (longInjForeign || pending6WkEvent || rehabReadyForeign) {
      const targetName = longInjForeign
        ? `${longInjForeign.name}(${longInjForeign.pos})`
        : pending6WkEvent
        ? `${pending6WkEvent.playerName}(${pending6WkEvent.pos})`
        : `${rehabReadyForeign.name}(${rehabReadyForeign.pos})`;
      mustDo.push({
        id: "FOREIGN_6WK_ACTION",
        priority: "MUST_DO",
        badge: "🔴 필수",
        title:
          longInjForeign || pending6WkEvent
            ? `[긴급] 외국인 ${targetName} 6주 장기 부상 — 대체 외인 영입 결정`
            : `[복귀 결단] 재활 명단 ${targetName} 완쾌 — 복귀/전환 결정`,
        desc:
          longInjForeign || pending6WkEvent
            ? `6주 대체 외국인 제도를 활용해 해외 풀에서 단기 대체 선수를 즉시 수혈할 수 있습니다.`
            : `원 외국인을 1군에 복귀시킬지, 대체 외국인을 정식 전환할지 결정해야 합니다.`,
        targetTab: "offseason",
        targetSubTab: "foreign",
        quickActionLabel: longInjForeign || pending6WkEvent ? "6주 대체 외인 즉시 영입" : "원 외국인 1군 복귀"
      });
    }

    // (M-3.5) [활동적 AI 단장] AI 구단이 먼저 제안한 트레이드 오퍼 수신 — 협상실에서 수락/거절
    const aiTradeOffer = (context.pendingEvents || []).find(
      (ev) => ev.type === "AI_TRADE_OFFER" && ev.teamId === userTeam.id && !ev.resolved
    );
    if (aiTradeOffer) {
      // [수정·감사] 오퍼는 '추천'이다 — mustDo 에 담겨 필수 결정 배지·시트·must-do 차단이 오퍼를 필수로 계산했다
      recommended.push({
        id: "AI_TRADE_OFFER",
        priority: "RECOMMENDED",
        badge: "🔥 협상",
        title: `[트레이드 오퍼] ${aiTradeOffer.fromTeamName} 단장이 ${aiTradeOffer.wantPlayerName}(${aiTradeOffer.wantPlayerPos}) 영입을 제안`,
        desc: `${aiTradeOffer.fromTeamName}이(가) ${aiTradeOffer.fromObjectiveLabel || "전력 보강"}을(를) 위해 먼저 제안했습니다. 제시 카드: ${aiTradeOffer.givePlayerName ? `${aiTradeOffer.givePlayerName}(${aiTradeOffer.givePlayerPos}, OVR ${aiTradeOffer.givePlayerOvr})` : "현금"}${aiTradeOffer.cashGiveManwon > 0 ? ` + 현금 ${(aiTradeOffer.cashGiveManwon / 10000).toFixed(1)}억` : ""} — 트레이드 협상실에서 수락/거절하세요. (유효 ~${Math.max(0, aiTradeOffer.expiresWeek - (context.currentWeek || 1))}주)`,
        targetTab: "offseason",
        targetSubTab: "trade",
        quickActionLabel: "트레이드 협상실 열기"
      });
    }

    // (M-4) FA 영입 시 20인/25인 보호명단 제출 및 격년 2차 드래프트 35인 보호명단 작성
    const store = ensureCustomProtectionStore(userTeam);
    // 보호명단은 실제로 쓰이는 시기에만 '필수': 2차 드래프트(격년 11월 1~14일) 직전, FA 시장(12/1~1/15)에서 20인 명단이 비었을 때
    // (예전에는 20인 명단이 덜 찼다는 이유만으로 1년 내내 필수로 떠 있었다)
    const inFAMarket = mm === 12 || (mm === 1 && dd <= 15);
    const needProtectionCheck =
      (isBiennialDraftYear(context.currentYear) && mm === 11 && dd <= 14 && store.DRAFT_35.length < 35) ||
      (inFAMarket && store.FA_20.length < 20);
    if (needProtectionCheck) {
      mustDo.push({
        id: "PROTECTION_LIST_SUBMIT",
        priority: "MUST_DO",
        badge: "🔴 필수",
        title: `FA 20인/25인 보호명단 및 2차 드래프트 35인 보호명단 확정`,
        desc: `외부 FA 영입 보상선수 유출 및 격년 2차 드래프트에 대비해 핵심 유망주를 보호명단에 묶으세요.`,
        targetTab: "offseason",
        targetSubTab: "protect", // [T3 조각 6] 보호명단 전용 패널
        quickActionLabel: "보호명단 자동 최적 구성"
      });
    }

    // (M-4b) 우리 구단 A/B등급 FA 타구단 이적 시 보상선수 직접 지명 / 전액 금전보상 선택 대기
    const pendingFaComps = Array.isArray(context.pendingFACompensations) ? context.pendingFACompensations : [];
    if (pendingFaComps.length > 0) {
      const first = pendingFaComps[0];
      mustDo.push({
        id: "FA_COMPENSATION_CHOICE",
        priority: "MUST_DO",
        badge: "🔴 필수",
        title: `[FA 보상 선택 ${pendingFaComps.length}건] ${first.faPlayerName}(${first.faGrade}등급 → ${first.signingTeamName}) 보상선수 지명 / 금전보상`,
        desc: `상대 구단 ${first.protectedCount}인 외 명단에서 보상선수 1명(+${((first.cashWithPlayer || 0) / 10000).toFixed(1)}억)을 지명하거나 전액 금전보상(${((first.cashOnly || 0) / 10000).toFixed(1)}억)을 선택하세요. 2월 1일 전까지 미선택 시 금전보상으로 자동 정산됩니다.`,
        targetTab: "offseason",
        targetSubTab: "fa",
        quickActionLabel: "전액 금전보상으로 일괄 정산"
      });
    }

    // ─────────────────────────────────────────────────────────────────────
    // 🟡 2. 추천 할 일 (Recommended) 점검
    // ─────────────────────────────────────────────────────────────────────
    // (R-0) 정규시즌 타구단 웨이버 공시 선수 (7일 내 400만원 즉시 클레임 가능)
    const activeWaivers = Array.isArray(context.waiverPool)
      ? context.waiverPool.filter((w) => w && w.player && w.fromTeamId !== userTeam.id)
      : [];
    if (activeWaivers.length > 0) {
      const topW = activeWaivers.slice().sort((a, b) => b.player.getTrueOvr() - a.player.getTrueOvr())[0];
      recommended.push({
        id: "WAIVER_CLAIM_AVAILABLE",
        priority: "RECOMMENDED",
        badge: "🟡 웨이버",
        title: `[웨이버 공시 ${activeWaivers.length}명] ${topW.player.name}(${topW.player.pos} · OVR ${topW.player.getTrueOvr()}) 클레임 가능`,
        desc: `${topW.fromTeamName || "타구단"} 방출 현역 선수가 ${topW.expiresDate || "7일"}까지 웨이버 공시 중입니다. 이적료 300만 + 이사비 100만원으로 즉시 영유할 수 있습니다.`,
        targetTab: "offseason",
        targetSubTab: "fa",
        quickActionLabel: "FA·방출 시장에서 확인"
      });
    }
    // (R-1) 1군 부상자 발생 또는 1군 엔트리 미달 시 2군 콜업 추천
    const injuredIn1G = userTeam.roster1G.filter((p) => p.injury && p.injury.active);
    const recEntryLimit = entryRegLimit(userTeam);
    if (injuredIn1G.length > 0 || userTeam.roster1G.length < recEntryLimit) {
      const best2G = userTeam.roster2G
        .filter((p) => !p.injury || !p.injury.active)
        .sort((a, b) => b.getTrueOvr() - a.getTrueOvr())[0];
      recommended.push({
        id: "CALLUP_RECOMMENDATION",
        priority: "RECOMMENDED",
        badge: "🟡 추천",
        title: `1군 엔트리 보강 추천 (현재 ${userTeam.roster1G.length}/${recEntryLimit}명 · 1군 부상 ${injuredIn1G.length}명)`,
        desc: best2G
          ? `2군 최고 컨디션 ${best2G.name}(${best2G.pos}, OVR ${best2G.getTrueOvr()}) 선수의 1군 승격을 추천합니다.`
          : `1군 부상 공백 해소를 위해 엔트리를 재정비하세요.`,
        targetTab: "roster",
        targetSubTab: "2GUN",
        quickActionLabel: "추천 2군 선수 즉시 1군 승격"
      });
    }

    // (R-2) 2군 유망주 맞춤형 훈련(구속/제구/선구안 등) 미지정자 설정
    const fPool = [...(userTeam.roster2G || []), ...(userTeam.rosterDev || [])];
    const unassignedFutures = fPool.filter((p) => !p.trainingFocus);
    if (unassignedFutures.length > 0) {
      recommended.push({
        id: "FUTURES_DEV_ASSIGN",
        priority: "RECOMMENDED",
        badge: "🟡 추천",
        title: `2군·육성군 유망주 맞춤형 훈련 미지정자 ${unassignedFutures.length}명 과제 부여`,
        desc: `선수별 [구속/제구/신구종/선구안/파워] 맞춤 과제를 지정하면 2군 성장 속도가 +25% 가속됩니다.`,
        targetTab: "roster",
        targetSubTab: "2GUN", // [T3 조각 4] 2군 육성은 선수단으로
        quickActionLabel: "미지정 유망주 맞춤훈련 일괄 설정"
      });
    }

    // (R-3) 아마추어 스카우트 팀 파견 재지정 점검
    // [복잡도·감사6] 배정합은 공용 scoutAllocTotal, 폴백 정원도 getScoutDispatchCap 정본(기존 4 하드코딩은
    //  시설 Lv1 정원 3과 어긋나 "0/4명" 허수 표기)
    const disp = context.scoutDispatch || {};
    const alloc = disp.allocation || {};
    const usedScouts = KBO_GM.scoutAllocTotal(alloc);
    const maxScouts = disp.maxScouts || getScoutDispatchCap(context);
    if (usedScouts < maxScouts || (mm >= 7 && mm <= 9 && (alloc.HS_3 || 0) < 2)) {
      recommended.push({
        id: "SCOUT_DISPATCH_CHECK",
        priority: "RECOMMENDED",
        badge: "🟡 추천",
        title: `아마추어·독립리그 스카우트 파견 최적화 (현재 ${usedScouts}/${maxScouts}명 배정)`,
        desc: `고교 3학년·대학·독립야구단에 유휴 스카우트를 집중 파견해 드래프트 Fog of War를 줄이세요.`,
        targetTab: "offseason",
        targetSubTab: "draft",
        quickActionLabel: "스카우트 최적 파견 자동 배정"
      });
    }

    // (R-4) 여유 예산 기반 2군 R&D 인프라(바이오메카닉스/재활센터/스카우트본부) 투자
    const fac = ensureTeamFacilities(userTeam);
    const hasUpgradeableFac = fac.rehabCenter < 5 || fac.biomechLab < 5 || fac.scoutHq < 5;
    if (hasUpgradeableFac && userTeam.getAvailableBudget() >= 375000) { // [스케일업 x2.5]
      recommended.push({
        id: "FACILITY_INVEST_REC",
        priority: "RECOMMENDED",
        badge: "🟡 추천",
        title: `여유 예산(${(userTeam.getAvailableBudget() / 10000).toFixed(1)}억) 기반 구단 R&D 인프라 증축 추천`,
        desc: `재활센터(Lv.${fac.rehabCenter}) · 바이오메카닉스 랩(Lv.${fac.biomechLab}) · 스카우트 본부(Lv.${fac.scoutHq}) 투자가 가능합니다.`,
        targetTab: "facilities",
        targetSubTab: "", // [T3 조각 4] R&D 시설은 구단 운영이 단일 창구
        quickActionLabel: "최우선 R&D 시설 1단계 증축"
      });
    }

    // (R-5) 사기(Morale) 저하 및 트레이드 요구 선수 처리
    const moraleIssues = getMoraleIssuePlayers(userTeam);
    if (moraleIssues.length > 0) {
      const topIssue = moraleIssues[0];
      recommended.push({
        id: "MORALE_TRADE_DEMAND",
        priority: "RECOMMENDED",
        badge: "🟡 추천",
        title: `사기 저하 / 트레이드 요구 선수 ${moraleIssues.length}명 관리 (${topIssue.name} 사기 ${topIssue.morale})`,
        desc: `${topIssue.name}(${topIssue.pos}, OVR ${topIssue.getTrueOvr()}) — ${topIssue.moraleReason}`,
        targetTab: "manager",
        targetSubTab: "", // [T3 조각 5] 사기·외압은 감독 탭으로 통합
        quickActionLabel: "단장 면담 & 사기 즉시 회복"
      });
    }

    // ── 프런트 부서장 인선(KBO_GM.DeptHeads) ──
    //   매 시즌 첫 업무를 결정 대기함 최상단 필수로 올리고, 구단주 성향별 추천 1줄을 더한다.
    //   _fastAuditMode(배선감사 52,000주)는 위에서 조기 반환하므로 헤드리스 궤적에 영향이 없다.
    if (gm && gm.DeptHeads) {
      // 위임이 이미 처리한 태스크는 브리핑 조건이 남아 있어도 단장 목록에서 내린다(매주 재처리 방지).
      const handled = gm.DeptHeads.handledIdsFor(context, userTeam);
      if (handled.size > 0) {
        for (let i = mustDo.length - 1; i >= 0; i--) if (handled.has(mustDo[i].id)) mustDo.splice(i, 1);
        for (let i = recommended.length - 1; i >= 0; i--) if (handled.has(recommended[i].id)) recommended.splice(i, 1);
      }
      const appointment = gm.DeptHeads.buildAppointTask(context, userTeam);
      if (appointment) mustDo.unshift(appointment);
      const stateAdvice = gm.DeptHeads.buildTeamStateAdvice(context, userTeam);
      if (stateAdvice) recommended.unshift(stateAdvice);
    }

    return {
      date: curDate,
      koreanDate: gm && gm.Setup && typeof gm.Setup.formatKoreanDate === "function" ? gm.Setup.formatKoreanDate(curDate) : curDate,
      mustDo,
      recommended,
      totalCount: mustDo.length + recommended.length
    };
  }

  function getTodayTasks(context, options = {}) {
    return generateDailyBriefing(context, options);
  }

  function getTodaysTasks(context, options = {}) {
    return generateDailyBriefing(context, options);
  }

  /**
   * 필수 단장 업무(Must-Do) 미처리 시 날짜/주차 진행 블로킹 판정
   */
  function checkMustDoBlocking(context) {
    const briefing = generateDailyBriefing(context, { skipAuditIncrement: true });
    const mustDo = (briefing && briefing.mustDo) || [];
    return {
      blocked: mustDo.length > 0,
      mustDoCount: mustDo.length,
      mustDo,
      reason: mustDo.length > 0 ? `필수 단장 업무 ${mustDo.length}건(${mustDo[0].title})을 먼저 처리해야 합니다.` : null
    };
  }

  /**
   * '오늘의 할 일' 원클릭 자동 해결 실행기
   */
  function executeAssistantQuickAction(context, taskId, options = {}) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const gm = getGM();
    const userTeam = context.getUserTeam();
    // [수정·감사7] getUserTeam 널 가드 — 시설 원클릭이 userTeam.id 접근에서 크래시(실측)
    if (!userTeam) return { ok: false, reason: "구단을 찾을 수 없습니다." };

    if (taskId === "DRAFT_WEEK") {
      if (gm && gm.Draft) {
        const res = gm.Draft.runFullDraft(context);
        if (gm.Setup && typeof gm.Setup.autoTrimRosterForDraftees === "function") {
          gm.Setup.autoTrimRosterForDraftees(context, userTeam.id);
        }
        // [수정·감사] 비서 완주분도 드래프트 등급 리포트 저장 — 백스톱/비서 경로는 저장이 없어 '내 구단 등급' 배너가 영구 미표시였다
        if (gm.Draft && typeof gm.Draft.buildDraftSummaryReport === "function") {
          const gradeRep = gm.Draft.buildDraftSummaryReport(context);
          if (gradeRep) context.lastDraftGradeReport = gradeRep;
        }
        return {
          ok: true,
          summary: `[오늘의 할 일 완료] ${context.currentYear} KBO 신인 드래프트 1~11R 지명(${res.totalPicks}명) 및 로스터 정리를 완료했습니다!`
        };
      }
    }

    if (taskId === "STOVE_LEAGUE_RENEWAL_FA") {
      if (gm && gm.Offseason) {
        const stoveDone = (step) =>
          typeof gm.Offseason.isStoveStepDone === "function" ? gm.Offseason.isStoveStepDone(context, step) : false;
        // 기본은 '적정(FAIR)'. 부서 팀장 위임 시에는 팀장의 협상력에 따라 정책이 달라진다(예외 관리형).
        // [수정·감사] 단계 멱등 가드 — 재클릭마다 급여 재계약·FA 재공시가 다시 돌던 문제(카드 경로 비멱등)를 차단.
        if (!stoveDone("salary")) {
          gm.Offseason.processSalaryRenewals(context, {
            userPolicy: options.salaryPolicy || "FAIR",
            negotiationDiscount: options.negotiationDiscount // 팀장 협상력 계수(위임 시) — 없으면 undefined 로 기존 경로
          });
        }
        if (!stoveDone("declared") && (!context.faPool || context.faPool.length === 0)) {
          // [감사] 위임 공시도 첫 스토브 상한(2명/구단)을 자동 경로와 동일하게 적용
          const isFirstStove =
            typeof gm.Offseason.getStoveSeasonKey === "function" &&
            Number(context.firstPlayedSeason) === gm.Offseason.getStoveSeasonKey(context);
          gm.Offseason.declareEligibleFAPlayers(context, isFirstStove ? { maxFAsPerTeam: 2 } : {});
        }
        // [버그 수정] 위임 자동 처리(respectDeadlines)는 아직 오지 않은 마감을 앞당기지 않는다 —
        //   FA 시장(1/15)·외국인(1/31)은 마감일이 지난 뒤에만 정리하고, 평소엔 단장의 영업 창구를 남긴다.
        const mm = Number(String(context.currentDate || "").slice(5, 7)) || 0;
        const dd = Number(String(context.currentDate || "").slice(8, 10)) || 0;
        // [수정·감사] 마감 판정은 '해당 겨울의 마감일이 지났는가'로만 본다 — 기존 `(mm>=2 && mm<=11)` 조항은
        //   11월(브리핑 STOVE 카드 시즌)을 '마감 후'로 오판해 겨울 시장 전체(FA 공시·시장·외국인)를 앞당겨 소비했다.
        //   연봉·공시는 스토브 기간(11~1월) 내내 허용, FA 시장은 1/15 이후, 외국인은 1/31 이후에만 정리.
        const afterFaDeadline = mm === 1 && dd >= 15;
        const afterForeignDeadline = mm === 1 && dd >= 31;
        if ((!options.respectDeadlines || afterFaDeadline) && !stoveDone("faMarket")) {
          gm.Offseason.runFAMarketSession(context, {}, { autoDeclareFromRosters: false });
        }
        if ((!options.respectDeadlines || afterForeignDeadline) && !stoveDone("foreign")) {
          gm.Offseason.processForeignPlayerContracts(context, null);
        }
        // 브리핑 카드 잔존·다음 해 재실행 방지(위임 경로와 같은 부작용 플래그) — 스토브 시즌 키로 기록
        context._lastOffseasonProcessedStoveKey =
          gm.Offseason && typeof gm.Offseason.getStoveSeasonKey === "function"
            ? gm.Offseason.getStoveSeasonKey(context)
            : context.currentYear;
        return {
          ok: true,
          summary:
            options.respectDeadlines && !afterFaDeadline
              ? `[자동 처리] 연봉 재계약(적정안)과 FA 공시를 처리했습니다 — FA 시장(1/15 마감)·외국인(1/31 마감)은 마감일에 자동 정리되며, 그전까지 단장이 직접 협상할 수 있습니다.`
              : `[오늘의 할 일 완료] 비시즌 연봉 재계약(적정안), FA 시장 마감, 외국인 선수 재계약을 일괄 처리했습니다!`
        };
      }
    }

    if (taskId === "FOREIGN_6WK_ACTION") {
      if (gm && gm.Setup) {
        const longInj = userTeam
          .getAllPlayers()
          .find(
            (p) =>
              p.nationality !== "KOR" &&
              !p.isAsianQuarter &&
              p.injury &&
              p.injury.active &&
              ((p.injury.weeksLeft || 0) >= 6 || (p.injury.daysLeft || 0) >= 42)
          );
        if (longInj) {
          return gm.Setup.signSixWeekReplacementForeigner(context, userTeam.id, longInj.id);
        }
        const rehabReady = (userTeam.foreignRehabList || [])[0];
        if (rehabReady) {
          return gm.Setup.resolveReturnedForeignPlayer(context, userTeam.id, rehabReady.id, "RETURN_ORIGINAL");
        }
      }
    }

    if (taskId === "PROTECTION_LIST_SUBMIT") {
      autoFillProtectedPlayers(context, userTeam.id, "FA_20");
      autoFillProtectedPlayers(context, userTeam.id, "FA_25");
      autoFillProtectedPlayers(context, userTeam.id, "DRAFT_35");
      return {
        ok: true,
        summary: `[오늘의 할 일 완료] FA 20인/25인 및 2차 드래프트 35인 보호명단을 최적 알고리즘으로 작성·제출했습니다!`
      };
    }

    if (taskId === "FA_COMPENSATION_CHOICE") {
      const list = Array.isArray(context.pendingFACompensations) ? context.pendingFACompensations.slice() : [];
      if (!list.length || !gm.Offseason || typeof gm.Offseason.resolveUserFACompensation !== "function") {
        return { ok: false, summary: "대기 중인 FA 보상 내역이 없습니다." };
      }
      let settled = 0;
      list.forEach((rec) => {
        const res = gm.Offseason.resolveUserFACompensation(context, rec.id, { mode: "CASH_ONLY" });
        if (res && res.ok) settled += 1;
      });
      return {
        ok: settled > 0,
        summary: `[FA 보상 정산 완료] 대기 중인 FA 보상 ${settled}건을 전액 금전보상으로 일괄 정산했습니다.`
      };
    }

    if (taskId === "CALLUP_RECOMMENDATION") {
      // 1군 부상자를 2군으로 내리고 2군 최고 OVR 정상 선수를 1군으로 콜업
      // [수정] 비서 콜업도 1군 말소 10일 재등록 규칙(movePlayerEntryWithForeignRule)을 거친다 —
      //  기존엔 team.movePlayerStatus 직접 호출로 10일 잠금을 우회했다(비서만 특혜). 잠금 중 선수는 건너뛰고 다음 후보로.
      const guardedMove = (pid, status) =>
        gm && gm.Setup && typeof gm.Setup.movePlayerEntryWithForeignRule === "function"
          ? gm.Setup.movePlayerEntryWithForeignRule(context, userTeam.id, pid, status)
          : userTeam.movePlayerStatus(pid, status);
      const injured1G = userTeam.roster1G.filter((p) => p.injury && p.injury.active);
      injured1G.forEach((ip) => {
        if (userTeam.roster2G.length < 30) {
          guardedMove(ip.id, "2GUN");
        }
      });
      let calledUp = 0;
      let skippedByLock = 0;
      while (userTeam.roster1G.length < entryRegLimit(userTeam)) {
        const cands = userTeam.roster2G
          .filter((p) => !p.injury || !p.injury.active)
          .sort((a, b) => b.getTrueOvr() - a.getTrueOvr())
          .slice(0, 5);
        let movedThisRound = false;
        for (const cand of cands) {
          const mv = guardedMove(cand.id, "1GUN");
          if (mv && mv.ok) {
            calledUp += 1;
            movedThisRound = true;
            break;
          }
          if (mv && mv.reason && String(mv.reason).indexOf("재등록") >= 0) skippedByLock += 1;
        }
        if (!movedThisRound) break;
      }
      return {
        ok: true,
        summary: `[오늘의 할 일 완료] 1군 부상자 말소 및 2군 우수 선수 ${calledUp}명 1군 승격을 완료했습니다!${
          skippedByLock ? ` (말소 10일 재등록 잠금으로 ${skippedByLock}명 제외)` : ""
        } (현재 1군 ${userTeam.roster1G.length}/${entryRegLimit(userTeam)}명)`
      };
    }

    if (taskId === "FUTURES_DEV_ASSIGN") {
      return autoAssignFuturesTraining(context, userTeam.id);
    }

    if (taskId === "SCOUT_DISPATCH_CHECK") {
      if (gm && gm.Setup && typeof gm.Setup.dispatchAmateurScouts === "function") {
        const maxS = (context.scoutDispatch && context.scoutDispatch.maxScouts) || clamp((context.scoutLevel || 1) + 2, 3, 7);
        const hs3 = Math.max(1, Math.min(2, maxS - 2));
        const univ = Math.max(1, Math.min(2, maxS - hs3 - 1));
        const ind = Math.max(0, maxS - hs3 - univ);
        gm.Setup.dispatchAmateurScouts(context, { HS_1: 0, HS_2: 0, HS_3: hs3, UNIV: univ, IND: ind });
        return {
          ok: true,
          summary: `[오늘의 할 일 완료] 아마추어 스카우트 ${maxS}명을 고교3학년(${hs3})·대학(${univ})·독립리그(${ind})에 최적 재배치했습니다!`
        };
      }
    }

    if (taskId === "FACILITY_INVEST_REC") {
      const fac = ensureTeamFacilities(userTeam);
      const order = ["biomechLab", "rehabCenter", "scoutHq"].sort((a, b) => (fac[a] || 1) - (fac[b] || 1));
      for (const fk of order) {
        if ((fac[fk] || 1) < 5) {
          return upgradeTeamFacility(context, userTeam.id, fk);
        }
      }
    }

    if (taskId === "MORALE_TRADE_DEMAND") {
      const issues = getMoraleIssuePlayers(userTeam);
      if (issues.length > 0) {
        return resolvePlayerMoraleIssue(context, userTeam.id, issues[0].id, "PEP_TALK");
      }
    }

    // 프런트 부서장 기본 인선 — 미임명 부서를 구단주 성향에 맞는 후보로 자동 선임 (KBO_GM.DeptHeads)
    if (taskId === "APPOINT_HEADS") {
      if (gm && gm.DeptHeads) return gm.DeptHeads.autoAppointDefaults(context);
    }

    // [스프링캠프 의무 ①·②] 주장 선임 · 65명 정원 점검 · 출정식 팬 페스트 · 캠프 맞춤훈련 · 마케팅 점검
    if (taskId === "ADV_SPRING_CAPTAIN") {
      const year = context.currentYear || 2027;
      if (userTeam.captainYear === year) return { ok: false, reason: "이미 이번 시즌 주장을 선임했습니다." };
      const cands = (userTeam.roster1G || [])
        .filter((p) => p && p.nationality === "KOR")
        .slice()
        .sort((a, b) => (b.getTrueOvr() + Math.min(b.age || 25, 36) * 0.6) - (a.getTrueOvr() + Math.min(a.age || 25, 36) * 0.6));
      const cap = cands[0] || (userTeam.roster1G || [])[0];
      if (!cap) return { ok: false, reason: "주장으로 선임할 1군 선수가 없습니다." };
      userTeam.captainId = cap.id;
      userTeam.captainName = cap.name;
      userTeam.captainYear = year;
      (userTeam.roster1G || []).forEach((p) => {
        if (p) p.morale = clamp((p.morale ?? 75) + 4, 0, 100);
      });
      const rgm = ensureRealisticGMState(userTeam);
      rgm.clubTrustScore = clamp((rgm.clubTrustScore || 75) + 3, 0, 100);
      return {
        ok: true,
        summary: `[스프링캠프 완료] ${cap.name}(${cap.pos}·${cap.age}세) 선수를 ${year} 시즌 주장으로 선임하고 선수단 미팅을 열었습니다! (1군 사기 +4 · 선수단 신뢰도 +3)`
      };
    }

    if (taskId === "ADV_SPRING_ROSTER65") {
      const year = context.currentYear || 2027;
      const r1 = userTeam.roster1G || [];
      const r2 = userTeam.roster2G || [];
      if (!Array.isArray(userTeam.rosterDev)) userTeam.rosterDev = [];
      let moved = 0;
      if (r1.length + r2.length > 65) {
        const excess = r1.length + r2.length - 65;
        const toMove = r2
          .slice()
          .sort((a, b) => a.getTrueOvr() - b.getTrueOvr())
          .slice(0, excess);
        const moveIds = new Set(toMove.map((p) => p.id));
        userTeam.roster2G = r2.filter((p) => !moveIds.has(p.id));
        toMove.forEach((p) => {
          p.status = "DEV";
          userTeam.rosterDev.push(p);
        });
        moved = toMove.length;
      }
      userTeam._roster65CheckedYear = year;
      const curReg = (userTeam.roster1G || []).length + (userTeam.roster2G || []).length;
      return {
        ok: true,
        summary:
          moved > 0
            ? `[스프링캠프 완료] 2군 ${moved}명을 육성선수로 전환해 KBO 소속선수 정원(${curReg}/65명)을 맞췄습니다!`
            : `[스프링캠프 완료] ${year} 시즌 KBO 소속선수 등록 점검 완료 (소속 ${curReg}/65명 · 육성 ${userTeam.rosterDev.length}명).`
      };
    }

    if (taskId === "ADV_SPRING_FANFEST") {
      const year = context.currentYear || 2027;
      if (userTeam._fanFestYear === year) return { ok: false, reason: "이미 이번 시즌 구단 출정식을 개최했습니다." };
      const cost = 5000; // 0.5억
      if (userTeam.getAvailableBudget && userTeam.getAvailableBudget() < cost) {
        return { ok: false, reason: "출정식 개최 예산(0.5억)이 부족합니다." };
      }
      userTeam.budget = (userTeam.budget || 0) - cost;
      userTeam.fanRatio = clamp(+((userTeam.fanRatio || 60) + 3.5).toFixed(1), 0, 100);
      userTeam.ownerTrust = clamp((userTeam.ownerTrust || 70) + 2, 0, 100);
      userTeam._fanFestYear = year;
      return {
        ok: true,
        summary: `[스프링캠프 완료] ${year} 시즌 구단 출정식·팬 페스트를 성황리에 개최했습니다! (비용 0.5억 · 팬심 +3.5 → ${userTeam.fanRatio} · 구단주 신임 +2)`
      };
    }

    if (taskId === "ADV_SPRING_DEV_CAMP") {
      return executeAssistantQuickAction(context, "FUTURES_DEV_ASSIGN", options);
    }

    if (taskId === "ADV_SPRING_TICKET_MD") {
      userTeam._springTicketCheckedYear = context.currentYear || 2027;
      return { ok: true, summary: `[스프링캠프 완료] ${userTeam._springTicketCheckedYear} 시즌 티켓 정책 및 유니폼·MD 계획을 최종 확인했습니다.` };
    }

    // [시즌 중 · 스토브리그 단장 직접 결재] 데드라인 노선 · 메디컬 보호 · 구단주 예산 협상 · 감독 재신임 · 보류/은퇴 예우
    if (taskId === "ADV_TRADE_DEADLINE_STANCE") {
      const year = context.currentYear || 2027;
      const rgm = ensureRealisticGMState(userTeam);
      const standings = Array.isArray(context.standings) ? context.standings : [];
      const row = standings.find((s) => s && s.teamId === userTeam.id) || {};
      const rank = Number(row.rank) || 5;
      const stance = (options && options.stance) || (rank <= 4 ? "BUYER" : rank >= 8 ? "SELLER" : "HYBRID");
      const stanceLabel = stance === "BUYER" ? "윈나우(바이어)" : stance === "SELLER" ? "리빌딩(셀러)" : "균형 유지(하이브리드)";
      rgm.deadlineStance = stance;
      userTeam._deadlineStanceYear = year;
      userTeam.ownerTrust = clamp((userTeam.ownerTrust || 70) + 2, 0, 100);
      if (gm && gm.DeptHeads && typeof gm.DeptHeads.ensureConflictState === "function") {
        const cs = gm.DeptHeads.ensureConflictState(userTeam);
        if (cs.byDept && cs.byDept.trade) cs.byDept.trade.friction = clamp((cs.byDept.trade.friction || 18) - 5, 0, 100);
      }
      const gmRoot = (typeof KBO_GM !== "undefined" && KBO_GM) || (typeof globalThis !== "undefined" && globalThis.KBO_GM) || {};
      const aiGm = gmRoot.AIGM;
      const tdlOffer =
        aiGm && typeof aiGm.generateDeadlineOfferForStance === "function"
          ? aiGm.generateDeadlineOfferForStance(context, stance)
          : null;
      return {
        ok: true,
        offer: tdlOffer,
        summary: `[데드라인 노선 선언] 현재 ${rank}위 기준 「${stanceLabel}」 노선을 공식 선언했습니다! (구단주 신임 +2 · 트레이드팀 마찰 -5)${tdlOffer ? ` → ${tdlOffer.fromTeamName} 단장의 긴급 트레이드 역제안이 도착했습니다!` : ""}`
      };
    }

    if (taskId === "ADV_SEASON_MEDICAL_LOAD") {
      const dStr = String(context.currentDate || `${context.currentYear || 2027}-06-01`);
      const ymKey = `${Number(dStr.slice(0, 4))}-${Number(dStr.slice(5, 7))}`;
      const r1 = userTeam.roster1G || [];
      let healed = 0;
      let rested = 0;
      r1.forEach((p) => {
        if (!p) return;
        if (p.injury && (p.injury.daysLeft || 0) > 1) {
          p.injury.daysLeft = Math.max(1, p.injury.daysLeft - 2);
          healed++;
        } else if (p.type === "pitcher" && p.seasonStats && (p.seasonStats.ip || 0) >= 95) {
          p.stamina = clamp((p.stamina ?? 80) + 12, 0, 100);
          rested++;
        }
        p.morale = clamp((p.morale ?? 75) + 2, 0, 100);
      });
      userTeam._medicalReviewMonth = ymKey;
      return {
        ok: true,
        summary: `[메디컬 보호 결재] 부상 복귀 관리(${healed}명 재활 -2일) 및 고이닝 투수 보호(${rested}명 체력 +12 · 1군 사기 +2)를 확정했습니다.`
      };
    }

    if (taskId === "ADV_MIDSEASON_PLEDGE_REVIEW") {
      const gmRoot = (typeof KBO_GM !== "undefined" && KBO_GM) || (typeof globalThis !== "undefined" && globalThis.KBO_GM) || {};
      const careerMod = gmRoot.Career;
      if (!careerMod || typeof careerMod.evaluateMidseasonPledge !== "function") {
        return { ok: false, reason: "중간 평가 모듈을 찾을 수 없습니다." };
      }
      return careerMod.evaluateMidseasonPledge(context, userTeam);
    }

    if (taskId === "ADV_OFFSEASON_OWNER_BUDGET") {
      const year = context.currentYear || 2027;
      if (userTeam._ownerBudgetReviewYear === year) return { ok: false, reason: "이미 올해 구단주 시즌 결산 및 예산 협상을 마쳤습니다." };
      const standings = Array.isArray(context.standings) ? context.standings : [];
      const row = standings.find((s) => s && s.teamId === userTeam.id) || {};
      const rank = Number(row.rank) || 5;
      const ot = Number(userTeam.ownerTrust) || 65;
      let grant = 30000; // 3억
      let trustGain = 1;
      let tier = "긴축 기조 속 최소 보강 실탄";
      if (rank <= 3 || ot >= 75) {
        grant = 150000; // 15억
        trustGain = 3;
        tier = "구단주 특별 우승·흥행 지원금";
      } else if (rank <= 5 || ot >= 55) {
        grant = 80000; // 8억
        trustGain = 2;
        tier = "안정적 전력 보강 증액";
      }
      userTeam.budget = (userTeam.budget || 0) + grant;
      userTeam.ownerTrust = clamp(ot + trustGain, 0, 100);
      userTeam._ownerBudgetReviewYear = year;
      const gmRoot = (typeof KBO_GM !== "undefined" && KBO_GM) || (typeof globalThis !== "undefined" && globalThis.KBO_GM) || {};
      const careerMod = gmRoot.Career;
      const pledgeRes = careerMod && typeof careerMod.settleSeasonPledge === "function"
        ? careerMod.settleSeasonPledge(context, userTeam)
        : null;
      const pledgeNote = pledgeRes && pledgeRes.ok ? ` / ${pledgeRes.summary}` : "";
      return {
        ok: true,
        summary: `[구단주 결산·예산 협상 완료] ${tier} ${(grant / 10000).toFixed(1)}억 원을 확보했습니다! (구단주 신임 +${trustGain} → ${userTeam.ownerTrust})${pledgeNote}`
      };
    }

    if (taskId === "ADV_OFFSEASON_MANAGER_REVIEW") {
      const year = context.currentYear || 2027;
      if (userTeam._managerReviewYear === year) return { ok: false, reason: "이미 올해 사령탑 거취 점검을 완료했습니다." };
      const mc = ensureManagerConflictState(userTeam);
      if (mc.managerTrust <= 20) {
        return { ok: false, reason: "감독 신임도가 20 이하입니다. 코칭스태프 면에서 경질 또는 청문회 처리를 진행하세요." };
      }
      mc.managerTrust = clamp((mc.managerTrust || 65) + 6, 0, 100);
      mc.conflictGauge = clamp(100 - mc.managerTrust, 0, 100);
      (userTeam.roster1G || []).forEach((p) => {
        if (p) p.morale = clamp((p.morale ?? 75) + 3, 0, 100);
      });
      userTeam._managerReviewYear = year;
      return {
        ok: true,
        summary: `[사령탑 재신임 확정] ${mc.managerName} 감독 체제로 다음 시즌을 이어가기로 확정했습니다! (감독 신임 +6 → ${mc.managerTrust} · 1군 사기 +3)`
      };
    }

    if (taskId === "ADV_SEASON_FOREIGN_REPLACE") {
      const year = Number(context.currentYear) || 2027;
      const allP = userTeam.getAllPlayers ? userTeam.getAllPlayers() : [];
      const target = allP.find((p) => {
        if (!p || p.nationality === "KOR" || p.isAsianQuarter) return false;
        if (p.foreignStatus && p.foreignStatus.replaceSignal === "URGENT") return true;
        if (p.injury && (p.injury.daysLeft || 0) >= 14) return true;
        const rec = p.rec || {};
        if (p.type === "pitcher" && (rec.ip || 0) >= 35 && ((rec.er || 0) * 9) / Math.max(1, rec.ip) >= 5.8) return true;
        if (p.type === "batter" && (rec.pa || 0) >= 120 && (rec.h || 0) / Math.max(1, rec.ab || 1) <= 0.215) return true;
        return false;
      });
      if (!target) return { ok: false, reason: "현재 긴급 교체가 필요한 외국인 선수가 없습니다." };

      // 6주 이상 장기 부상은 부상 대체(6주 단기 계약) 우선 적용
      if (target.injury && target.injury.active && (target.injury.daysLeft || 0) >= 42 && gm && gm.Setup && typeof gm.Setup.signSixWeekReplacementForeigner === "function") {
        return gm.Setup.signSixWeekReplacementForeigner(context, userTeam.id, target.id);
      }

      if (!userTeam.seasonForeignRepl || Number(userTeam.seasonForeignRepl.year) !== year) {
        userTeam.seasonForeignRepl = { year, foreign: 0, asianQuarter: 0 };
      }
      if ((userTeam.seasonForeignRepl.foreign || 0) >= 2) {
        return { ok: false, reason: `${year} 시즌 외국인 교체 한도(연 2회)를 모두 소진했습니다.` };
      }
      const cands =
        gm && gm.Offseason && typeof gm.Offseason.getRecommendedForeignCandidates === "function"
          ? gm.Offseason.getRecommendedForeignCandidates(context, target.type, 1)
          : [];
      const topCand = cands[0];
      const candPlayer = topCand && (context.npbPool || []).find((p) => p && p.id === topCand.playerId);
      if (!candPlayer) {
        return { ok: false, reason: "해외 스카우트 풀에서 즉시 영입 가능한 대체 후보를 찾지 못했습니다." };
      }
      if (!gm || !gm.Setup || typeof gm.Setup.releaseForeignPlayer !== "function") {
        return { ok: false, reason: "외국인 방출 처리 모듈을 찾을 수 없습니다." };
      }
      const relRes = gm.Setup.releaseForeignPlayer(context, userTeam.id, target.id);
      if (!relRes || !relRes.ok) return relRes || { ok: false, reason: "기존 외국인 방출에 실패했습니다." };

      const buyout = Math.round((Number(candPlayer.salary) || 55000) * 0.25);
      const salary = Math.min(100000, Math.max(35000, Number(candPlayer.salary) || 60000));
      context.npbPool = (context.npbPool || []).filter((p) => p && p.id !== candPlayer.id);
      userTeam.budget = clamp((userTeam.budget || 3000000) - buyout, -7500000, 10000000);
      candPlayer.teamId = userTeam.id;
      candPlayer.teamSinceYear = year;
      candPlayer.salary = salary;
      candPlayer.contractYears = 1;
      candPlayer.faYears = 0;
      candPlayer.acquiredVia = { type: "FOREIGN", date: context.currentDate || `${year}-06-01`, fromTeamId: candPlayer.formerTeamId || null };
      if (typeof userTeam.enlistPlayer === "function") userTeam.enlistPlayer(candPlayer);
      else userTeam.roster1G.push(candPlayer);
      userTeam.seasonForeignRepl.foreign += 1;
      userTeam.fanRatio = clamp((userTeam.fanRatio ?? 55) + 2, 0, 100);
      if (typeof candPlayer.updateScoutingReport === "function") {
        candPlayer.updateScoutingReport(context.scoutLevel || 1, true);
      }
      if (!Array.isArray(context.leagueNews)) context.leagueNews = [];
      context.leagueNews.unshift({
        date: context.currentDate || `${year}-06-01`,
        type: "FOREIGN",
        headline: `[외국인 긴급 교체] ${userTeam.name}, ${target.name} 방출 → ${candPlayer.name}(${candPlayer.pos}) 전격 영입!`,
        text: `${userTeam.name} 단장실이 스카우트팀 긴급 추천을 결재해 대체 외국인 ${candPlayer.name}을(를) 영입했습니다. (교체권 ${userTeam.seasonForeignRepl.foreign}/2 사용)`
      });
      if (context.leagueNews.length > 200) context.leagueNews.length = 200;
      if (gm.Press && typeof gm.Press.notifyBigSigning === "function") {
        gm.Press.notifyBigSigning(context, userTeam, candPlayer, "FOREIGN");
      }
      return {
        ok: true,
        released: target.name,
        signed: candPlayer.name,
        summary: `[외국인 긴급 교체 완료] ${target.name} 웨이버 공시 → ${candPlayer.name}(${candPlayer.pos}·연봉 ${(salary / 10000).toFixed(1)}억 · 이적료 ${(buyout / 10000).toFixed(1)}억) 영입 완료! (교체권 ${userTeam.seasonForeignRepl.foreign}/2 · 팬심 +2)`
      };
    }

    if (taskId === "ADV_PS_ENTRY_LOCK") {
      const year = Number(context.currentYear) || 2027;
      if (userTeam._psEntryApprovedYear === year) {
        return { ok: false, reason: `${year} 시즌 포스트시즌 엔트리 결재가 이미 완료되었습니다.` };
      }
      const r1 = Array.isArray(userTeam.roster1G) ? userTeam.roster1G : [];
      r1.forEach((p) => {
        if (!p) return;
        p.stamina = clamp((p.stamina ?? 80) + 6, 0, 100);
        p.morale = clamp((p.morale ?? 75) + 5, 0, 100);
      });
      if (userTeam.manager && typeof userTeam.manager === "object") {
        userTeam.manager.trust = clamp((userTeam.manager.trust ?? 70) + 3, 0, 100);
      }
      userTeam._psEntryApprovedYear = year;
      if (!Array.isArray(context.leagueNews)) context.leagueNews = [];
      context.leagueNews.unshift({
        date: context.currentDate || `${year}-10-08`,
        type: "POSTSEASON",
        headline: `[가을야구 출사표] ${userTeam.name} 단장, 포스트시즌 1군 엔트리 최종 확정`,
        text: `${userTeam.name} 프런트와 현장이 단기전 총력전 엔트리를 확정하고 결전에 돌입합니다.`
      });
      if (context.leagueNews.length > 200) context.leagueNews.length = 200;
      return {
        ok: true,
        summary: `[가을야구 엔트리 승인 완료] ${year} 포스트시즌 1군 엔트리(${r1.length}명)를 최종 결재했습니다! (1군 체력 +6 · 사기 +5 · 감독 신임 +3)`
      };
    }

    if (taskId === "ADV_PS_RESULT_SETTLE") {
      const year = Number(context.currentYear) || 2027;
      if (userTeam._psResultSettledYear === year) {
        return { ok: false, reason: `${year} 시즌 가을야구 결산 보고가 이미 완료되었습니다.` };
      }
      const psReport = (Array.isArray(context.postseasonHistory) ? context.postseasonHistory : []).find(
        (h) => h && Number(h.year) === year
      );
      if (!psReport || !psReport.userTeamPayout) {
        return { ok: false, reason: `${year} 시즌 포스트시즌 결산 기록을 찾을 수 없습니다.` };
      }
      const isChamp = psReport.championTeamId === userTeam.id;
      const bonusManwon = isChamp ? 150000 : 50000;
      const fanDelta = isChamp ? 5 : 2;
      const trustDelta = isChamp ? 4 : 2;
      const repDelta = isChamp ? 6 : 2;
      userTeam.budget = clamp((userTeam.budget || 0) + bonusManwon, -7500000, 10000000);
      userTeam.fanRatio = clamp((userTeam.fanRatio ?? 55) + fanDelta, 0, 100);
      userTeam.ownerTrust = clamp((userTeam.ownerTrust ?? 65) + trustDelta, 0, 100);
      if (context.gmCareer && typeof context.gmCareer === "object") {
        context.gmCareer.reputation = clamp((Number(context.gmCareer.reputation) || 50) + repDelta, 0, 100);
      }
      userTeam._psResultSettledYear = year;
      if (!Array.isArray(context.leagueNews)) context.leagueNews = [];
      context.leagueNews.unshift({
        date: context.currentDate || `${year}-10-30`,
        type: "POSTSEASON",
        headline: isChamp
          ? `[우승 축승회] ${userTeam.name} 구단주, 통합 우승 보너스 +15억 특별 지원!`
          : `[가을야구 결산] ${userTeam.name}, ${psReport.userTeamPayout.finalStage} 리뷰 및 차기 시즌 지원금 +5억 확보`,
        text: isChamp
          ? `${userTeam.name} 단장실이 우승 포상 정산과 팬 축승회를 성황리에 마쳤습니다.`
          : `${userTeam.name} 단장실이 포스트시즌 결산을 마치고 스토브리그 전력 보강에 착수합니다.`
      });
      if (context.leagueNews.length > 200) context.leagueNews.length = 200;
      return {
        ok: true,
        isChampion: isChamp,
        bonusManwon,
        summary: isChamp
          ? `[한국시리즈 우승 포상 완료] 구단주 특별 우승 보너스 +15.0억 · 팬심 +${fanDelta} · 신임 +${trustDelta} · 단장 명성 +${repDelta}이 반영되었습니다!`
          : `[가을야구 결산 완료] ${psReport.userTeamPayout.finalStage} 리뷰 보고 완료! 차기 시즌 보강 지원금 +5.0억 · 팬심 +${fanDelta} · 신임 +${trustDelta} · 명성 +${repDelta} 확보!`
      };
    }

    if (taskId === "ADV_DRAFT2_LEAK_RISK") {
      const year = context.currentYear || 2027;
      if (Number(context.secondaryDraftProtectLockedYear) === year) {
        return { ok: false, reason: `${year}년 2차 드래프트 35인 보호명단은 이미 마감·잠금되었습니다.` };
      }
      const prot = buildTeam35ManProtection(context, userTeam);
      const seen = new Set();
      const pool = [];
      [...(userTeam.getAllPlayers ? userTeam.getAllPlayers() : []), ...(userTeam.militaryList || [])].forEach((p) => {
        if (p && !seen.has(p.id) && !isDraft35AutoExempt(p, context)) {
          seen.add(p.id);
          pool.push(p);
        }
      });
      const youthFirst35 = pool
        .slice()
        .sort((a, b) => {
          const sA = (a.potential || 70) * 0.52 + a.getTrueOvr() * 0.48 - Math.max(0, (a.age || 25) - 28) * 2.2;
          const sB = (b.potential || 70) * 0.52 + b.getTrueOvr() * 0.48 - Math.max(0, (b.age || 25) - 28) * 2.2;
          return sB - sA;
        })
        .slice(0, 35);
      if (!userTeam.customProtectedIds || typeof userTeam.customProtectedIds !== "object") {
        userTeam.customProtectedIds = {};
      }
      userTeam.customProtectedIds.DRAFT_35 = youthFirst35.map((p) => p.id);
      userTeam._draft2RiskReviewedYear = year;
      const rescued = (prot.exposedPool || []).filter(
        (p) => p && (p.age || 30) <= 26 && userTeam.customProtectedIds.DRAFT_35.includes(p.id)
      );
      return {
        ok: true,
        rescuedCount: rescued.length,
        summary: `[2차 드래프트 35인 보호 완료] 유망주 우선 기준으로 35인 보호명단을 재편했습니다.${rescued.length ? ` (유출 위험 U26 ${rescued.length}명 보호 편입: ${rescued.slice(0, 3).map((p) => p.name).join(", ")})` : ""}`
      };
    }

    if (taskId === "ADV_OFFSEASON_RESERVE_RETIRE") {
      const year = context.currentYear || 2027;
      if (userTeam._reserveRetireReviewYear === year) return { ok: false, reason: "이미 올해 보류명단·은퇴 예우 점검을 완료했습니다." };
      const allP = userTeam.getAllPlayers ? userTeam.getAllPlayers() : [...(userTeam.roster1G || []), ...(userTeam.roster2G || [])];
      const vets = allP.filter((p) => p && p.nationality === "KOR" && (p.age || 0) >= 36);
      const rgm = ensureRealisticGMState(userTeam);
      userTeam._reserveRetireReviewYear = year;
      if (vets.length > 0) {
        userTeam.fanRatio = clamp(+((userTeam.fanRatio || 60) + 2.5).toFixed(1), 0, 100);
        rgm.clubTrustScore = clamp((rgm.clubTrustScore || 75) + 3, 0, 100);
        (userTeam.roster1G || []).forEach((p) => {
          if (p) p.morale = clamp((p.morale ?? 75) + 3, 0, 100);
        });
        return {
          ok: true,
          summary: `[보류명단 · 은퇴 예우 완료] ${vets[0].name} 등 베테랑 ${vets.length}명의 은퇴식·코치 연수 예우와 35인 보호명단 점검을 마쳤습니다! (팬심 +2.5 · 선수단 신뢰 +3 · 사기 +3)`
        };
      }
      rgm.clubTrustScore = clamp((rgm.clubTrustScore || 75) + 2, 0, 100);
      return {
        ok: true,
        summary: `[보류명단 · 35인 보호 점검 완료] ${year} 시즌 보류선수 명단과 2차 드래프트 35인 보호 구성을 최종 확인했습니다! (선수단 신뢰 +2)`
      };
    }

    return { ok: false, reason: "처리할 항목이 없거나 이미 완료되었습니다." };
  }

  const Assistant = {
    generateDailyBriefing,
    getTodayTasks,
    getTodaysTasks,
    checkMustDoBlocking,
    executeAssistantQuickAction
  };

  /* ═══════════════════════════════════════════════════════════════════════
   * [PART 2 & PART 3] KBO_GM.Auditor — 1,000회 기능 실행 단속 감사 모듈
   *    - 단순 무충돌(No Crash)을 넘어, 정의된 6대 핵심 메카닉이 주간/일간 루프에서
   *      실제 호출·발동(Feature Fire Assertion)되는지 1,000회(1,000시즌 = 52,000주) 단속
   * ═══════════════════════════════════════════════════════════════════════ */
  // [위생·감사6] 갈등 계열 pendingEvents 청소 — 표시 잔재(MGR_CRISIS_*/USAGE_REFUSAL_*/MANAGER_TRADE_DIRECTIVE/
  // TRADE_DIRECTIVE_VETO/PROTECTION_MANDATE)가 resolved 또는 과년도 id로 무한 누적(소비처 0 실측 — 모달은 st.* 상태 구동).
  // 당해 연도 미해결분은 보존. 모든 갈등 이벤트 id·date에 연도 토큰이 있다(생성부 실측).
  const CONFLICT_EVENT_TYPES = new Set(["MANAGER_TRADE_DIRECTIVE", "TRADE_DIRECTIVE_VETO", "PROTECTION_MANDATE"]);
  function isConflictFamilyEvent(e) {
    if (!e) return false;
    if (CONFLICT_EVENT_TYPES.has(e.type)) return true;
    return /^MGR_CRISIS_|^USAGE_REFUSAL_/.test(String(e.type || "")) || /^MGR_CRISIS_|^USAGE_REFUSAL_/.test(String(e.id || ""));
  }
  function pruneStaleConflictEvents(context) {
    if (!context || !Array.isArray(context.pendingEvents)) return 0;
    const curYear = String(context.currentYear || 2025);
    const before = context.pendingEvents.length;
    context.pendingEvents = context.pendingEvents.filter((e) => {
      if (!isConflictFamilyEvent(e)) return true;
      if (e.resolved) return false;
      const tagged = String(e.id || "") + " " + String(e.date || "");
      return tagged.indexOf(curYear) >= 0;
    });
    return before - context.pendingEvents.length;
  }

  function runWiringAudit1000(options = {}) {
    const gm = getGM();
    if (!gm || typeof gm.advanceOneWeek !== "function") {
      throw new Error("KBO_GM 코어 모듈(advanceOneWeek)이 로드되지 않았습니다.");
    }

    const totalRuns = Number(options.runs) || 1000;
    const weeksPerRun = 52;
    const startMs = Date.now();

    // 시뮬레이션 컨텍스트 생성 및 초기 R&D 시설/보호명단 세팅
    let context = null;
    if (gm.Setup && typeof gm.Setup.createGameContextSync === "function") {
      context = gm.Setup.createGameContextSync({ userTeamId: options.userTeamId || "KW", autoSave: false });
    } else if (typeof gm.createDefaultContext === "function") {
      context = gm.createDefaultContext(options.userTeamId || "KW", 2025);
    } else if (typeof gm.createNewGameContext === "function") {
      context = gm.createNewGameContext({ userTeamId: options.userTeamId || "KW", initialYear: 2025 });
    }
    if (!context) {
      throw new Error("GMGameContext 생성에 실패했습니다.");
    }
    const audit = ensureAuditMetrics(context);

    // 1) R&D 시설 투자(바이오메카닉스/재활센터 Lv.3)가 주간 TP 획득 및 부상 확률 공식에 실제 곱해지는지 검증하기 위해 업그레이드 적용
    const userTeam = context.getUserTeam();
    if (userTeam) {
      upgradeTeamFacility(context, userTeam.id, "biomechLab");
      upgradeTeamFacility(context, userTeam.id, "rehabCenter");
    }

    // 2) 비FA 다년 계약 체결 및 샐러리캡(137.12억) 초과 구단 발생 시나리오 세팅
    const extCandidates = getNonFAExtensionCandidates(userTeam);
    if (extCandidates.length > 0) {
      offerNonFAMultiYearExtension(context, userTeam.id, extCandidates[0].playerId);
    }

    // 3) 필수 오늘의 할 일(Must-Do) 미처리 시 진행 블로킹 동작 사전 검증
    context.currentDate = "2025-09-23";
    context.currentWeek = 21;
    context.draftState = null;
    const blockingProbe = gm.advanceOneWeek(context, {
      enforceMustDoBlocking: true,
      fastSimMode: true,
      skipMacroPools: true
    });
    const mustDoBlockingVerified = Boolean(blockingProbe && blockingProbe.blocked === true);

    // 감사 카운터 초기화 (정확히 1,000시즌 × 52주 = 52,000주 측정)
    audit.draftFiredCount = 0;
    audit.secondaryDraftFiredCount = 0;
    audit.injury6WeekEventFired = 0;
    audit.facilityEffectAppliedCount = 0;
    audit.toDoListGeneratedCount = 0;
    audit.militaryEnlistedCount = 0;
    audit.militaryReturnsCount = 0;
    audit.luxuryTaxEvaluatedCount = 0;
    audit.luxuryTaxPenalizedCount = 0;
    audit.nonFAMultiYearSignedCount = 0;

    // 비FA 다년 연장 계약 체결 검증 (감사 카운터 반영)
    const extCandidatesAfterReset = getNonFAExtensionCandidates(userTeam);
    if (extCandidatesAfterReset.length > 0) {
      offerNonFAMultiYearExtension(context, userTeam.id, extCandidatesAfterReset[0].playerId);
    } else if (userTeam && userTeam.roster1G[0]) {
      userTeam.roster1G[0].faYears = 6;
      userTeam.roster1G[0].contractYears = 1;
      userTeam.roster1G[0].isMultiYearExtended = false;
      offerNonFAMultiYearExtension(context, userTeam.id, userTeam.roster1G[0].id);
    }

    context.currentYear = 2025;
    context.currentWeek = 1;
    context.currentDate = "2025-03-22";
    context._fastAuditMode = true;
    const reserveProspectPool = (context.draftPool || []).slice();

    // 1,000회(1,000시즌 × 52주 = 52,000주) 주간 루프 실행
    for (let runIdx = 0; runIdx < totalRuns; runIdx++) {
      context.currentWeek = 1;
      context.draftState = null;
      if (!Array.isArray(context.draftPool) || context.draftPool.length < 110) {
        context.draftPool = reserveProspectPool.slice();
      }

      // 샐러리캡(137.12억 상한) 초과 구단이 최소 1개 이상 존재하도록 1개 구단 상위 연봉 보정
      const capTestTeam = context.kboTeams[runIdx % context.kboTeams.length];
      if (capTestTeam && capTestTeam.roster1G.length > 0) {
        capTestTeam.roster1G[0].salary = 450000;
        if (capTestTeam.roster1G[1]) capTestTeam.roster1G[1].salary = 420000;
        if (capTestTeam.roster1G[2]) capTestTeam.roster1G[2].salary = 380000;
      }

      for (let w = 1; w <= weeksPerRun; w++) {
        context.currentWeek = w;
        gm.advanceOneWeek(context, {
          fastSimMode: true,
          skipMacroPools: true,
          autoExecuteDraftOnSchedule: true,
          autoResolveCalendarEvents: false,
          fullYear52Cycle: false
        });
      }

      if (runIdx % 25 === 0) {
        context.kboTeams.forEach((t) => {
          t.getAllPlayers().forEach((p) => {
            if (p.age < 25) p.age += 1;
            else if (p.age >= 26) p.age = 20;
            if (p.militaryStatus === "COMPLETED") {
              p.militaryStatus = "UNFULFILLED";
            }
          });
        });
      }
      if (Array.isArray(context.weeklyLogs) && context.weeklyLogs.length > 104) {
        context.weeklyLogs.length = 0;
      }
      if (Array.isArray(context.pendingEvents) && context.pendingEvents.length > 80) {
        context.pendingEvents.splice(0, context.pendingEvents.length - 20);
      }
      pruneStaleConflictEvents(context); // [위생·감사6] 갈등 계열 연말 청소 — resolved·과년도 잔재 제거
      context.currentYear += 1;
    }
    context._fastAuditMode = false;

    const assert = (cond, msg) => {
      if (!cond) {
        throw new Error(`[KBO_GM.Auditor Assertion Failed] ${msg}`);
      }
    };

    // [필수 어설션 1~5 검증]
    const draftFiredCount = audit.draftFiredCount;
    const injury6WeekEventFired = audit.injury6WeekEventFired;
    const facilityEffectAppliedCount = audit.facilityEffectAppliedCount;
    const toDoListGeneratedCount = audit.toDoListGeneratedCount;
    const militaryReturnsCount = audit.militaryReturnsCount;

    assert(
      draftFiredCount === 1000,
      `assert(draftFiredCount === 1000) 실패: 실제 실행 횟수 = ${draftFiredCount}`
    );
    assert(
      injury6WeekEventFired > 0,
      `assert(injury6WeekEventFired > 0) 실패: 실제 발생 횟수 = ${injury6WeekEventFired}`
    );
    assert(
      facilityEffectAppliedCount > 0,
      `assert(facilityEffectAppliedCount > 0) 실패: 실제 적용 횟수 = ${facilityEffectAppliedCount}`
    );
    assert(
      toDoListGeneratedCount === 1000 * 52,
      `assert(toDoListGeneratedCount === 1000 * 52) 실패: 실제 생성 횟수 = ${toDoListGeneratedCount}`
    );
    assert(
      militaryReturnsCount > 0,
      `assert(militaryReturnsCount > 0) 실패: 실제 상무 제대 복귀 횟수 = ${militaryReturnsCount}`
    );
    assert(
      mustDoBlockingVerified === true,
      `assert(mustDoBlockingVerified === true) 실패: 필수 할 일 미처리 시 진행 블로킹이 작동하지 않았습니다.`
    );

    // ── [재정·전력 평준화 어설션 6~11] KBO_GM.Economy / 경쟁균형세 / 스토브리그 마감 자동 처리 ──
    const economy = gm.Economy;
    const economyWeeklySettledCount = audit.economyWeeklySettledCount || 0;
    assert(
      economyWeeklySettledCount > 0,
      `assert(economyWeeklySettledCount > 0) 실패: 주간 재정 정산(수입 - 운영비)이 한 번도 실행되지 않았습니다.`
    );

    // (7) 모기업 지원금은 직전 순위 역순으로 엄격히 증가해야 한다 (1위 < 2위 < ... < 10위)
    const probeAiTeam = context.kboTeams.find((t) => t.id !== context.userTeamId) || context.kboTeams[0];
    const subsidyByRank = economy
      ? Array.from({ length: 10 }, (_, i) => economy.computeSeasonSubsidy(context, probeAiTeam, i + 1))
      : [];
    const subsidyReverseOrderVerified =
      subsidyByRank.length === 10 && subsidyByRank.every((v, i) => i === 0 || v > subsidyByRank[i - 1]);
    assert(
      subsidyReverseOrderVerified,
      `assert(subsidyReverseOrderVerified) 실패: 모기업 지원금이 순위 역순으로 증가하지 않습니다 (${subsidyByRank.join(", ")}).`
    );

    // (8) 10개 구단 예산이 유효한 수치이며 재정 안전 범위 안에 있어야 한다
    const budgetMin = economy ? economy.BUDGET_MIN : -7500000;
    const budgetMax = economy ? economy.BUDGET_MAX : 10000000;
    const budgetIntegrityVerified = context.kboTeams.every(
      (t) => Number.isFinite(t.budget) && t.budget >= budgetMin && t.budget <= budgetMax
    );
    assert(budgetIntegrityVerified, `assert(budgetIntegrityVerified) 실패: 예산이 NaN이거나 재정 안전 범위를 벗어난 구단이 있습니다.`);

    // (9) 경쟁균형세 제재 단계(2025-09 개정): 2회 연속 초과 → 초과분 50%·지명권 하락 없음 / 3회 연속 → 100% + 다음 1R 9단계 하락
    const taxProbeYear = context.currentYear;
    const taxProbeTeam = context.kboTeams[0];
    const taxProbeOverage = 100000;
    const taxProbeRound100 = (v) => Math.round(v / 100) * 100;
    const taxProbeRun = (priorOverYears) => {
      taxProbeTeam.luxuryTaxHistory = priorOverYears.map(
        (d) => ({ year: taxProbeYear - d, teamId: taxProbeTeam.id, isOverCap: true })
      );
      taxProbeTeam
        .getAllPlayers()
        .filter((p) => !p.nationality || p.nationality === "KOR")
        .slice(0, 5)
        .forEach((p) => {
          p.salary = 500000;
        });
      // 감사 루프의 연봉 보정으로 리그 평균이 부풀어 있으므로, 프로브 구단 기준 10억 초과가 되도록 상한을 명시한다
      const cap = getTop40DomesticPayroll(taxProbeTeam, context) - taxProbeOverage;
      const res = evaluateLuxuryTaxAndPenalties(context, { capLimit: cap });
      return (res.reports || []).find((r) => r.teamId === taxProbeTeam.id) || {};
    };
    const taxProbe2 = taxProbeRun([1]);
    const taxProbe3 = taxProbeRun([2, 1]);
    const luxuryTaxEscalationVerified =
      taxProbe2.isOverCap === true &&
      taxProbe2.overCapStreak === 2 &&
      taxProbe2.draftPickDrop === 0 &&
      taxProbe2.luxuryTaxFineManwon === taxProbeRound100(taxProbe2.overageManwon * 0.5) &&
      taxProbe3.isOverCap === true &&
      taxProbe3.overCapStreak === 3 &&
      taxProbe3.draftPickDrop === 9 &&
      taxProbe3.luxuryTaxFineManwon === taxProbeRound100(taxProbe3.overageManwon * 1.0);
    assert(
      luxuryTaxEscalationVerified,
      `assert(luxuryTaxEscalationVerified) 실패: 경쟁균형세 제재 단계(2회 50%·하락 없음 / 3회 100%·1R 9단계 하락)가 적용되지 않았습니다. (${JSON.stringify({ s2: { streak: taxProbe2.overCapStreak, drop: taxProbe2.draftPickDrop, fine: taxProbe2.luxuryTaxFineManwon, overage: taxProbe2.overageManwon }, s3: { streak: taxProbe3.overCapStreak, drop: taxProbe3.draftPickDrop, fine: taxProbe3.luxuryTaxFineManwon, overage: taxProbe3.overageManwon } })})`
    );
    let round1PickDropVerified = true;
    if (gm.Draft && typeof gm.Draft.getDraftOrder === "function") {
      // 프로브 구단 단독 제재로 격리해 1라운드 순서 이동만 검증 (2라운드 이후는 원래 순서 유지)
      const savedPenalties = context.luxuryTaxPenalties;
      context.luxuryTaxPenalties = { ...savedPenalties, pickDropByTeam: { [taxProbeTeam.id]: 9 } };
      const baseOrder = gm.Draft.getDraftOrder(context);
      const r1Order = gm.Draft.getDraftOrder(context, { round: 1 });
      context.luxuryTaxPenalties = savedPenalties;
      const baseIdx = baseOrder.indexOf(taxProbeTeam.id);
      const r1Idx = r1Order.indexOf(taxProbeTeam.id);
      round1PickDropVerified = r1Idx === Math.min(baseOrder.length - 1, baseIdx + 9);
    }
    assert(round1PickDropVerified, `assert(round1PickDropVerified) 실패: 1라운드 지명 순서에 9단계 하락이 반영되지 않았습니다.`);

    // (10) 방출 시 현금 환급 없음: 예산은 그대로, 연봉총액만 감소 (방출-환급 반복 예산 증식 차단)
    //  [규약] 예외 — 정규시즌 중 웨이버 클레임 시에만 이적료 300 수령 - 이사비 100 지출 = +200 정산
    let releaseNoCashRefundVerified = true;
    if (gm.Setup && typeof gm.Setup.releaseDomesticPlayer === "function") {
      const relTeam = context.getUserTeam();
      const relTarget = [...relTeam.roster2G, ...relTeam.rosterDev].find((p) => !p.nationality || p.nationality === "KOR");
      if (relTarget) {
        const budgetBefore = relTeam.budget;
        const payrollBefore = relTeam.getTotalPayroll();
        const relRes = gm.Setup.releaseDomesticPlayer(context, relTeam.id, relTarget.id);
        const expectedBudget = relRes && relRes.waiverClaim ? budgetBefore + 200 : budgetBefore;
        releaseNoCashRefundVerified =
          Boolean(relRes && relRes.ok) &&
          relTeam.budget === expectedBudget &&
          relTeam.getTotalPayroll() === payrollBefore - (relTarget.salary || 0);
      }
    }
    assert(releaseNoCashRefundVerified, `assert(releaseNoCashRefundVerified) 실패: 선수 방출 시 예산 정산이 규정(무클레임 0 / 웨이버 클레임 +200)과 다릅니다.`);

    // (11) 스토브리그 마감일 자동 처리 (일간 진행 엔진): 12/1 연봉 재계약·FA 공시 → 1/15 FA 시장 마감 → 1/31 외국인 계약
    let stoveAutomationVerified = true;
    if (gm.Setup && typeof gm.Setup.advanceDays === "function" && gm.Offseason && gm.Offseason.isStoveStepDone) {
      const stoveCtx = gm.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
      stoveCtx.currentDate = "2025-11-25";
      stoveCtx.currentYear = 2025;
      for (let i = 0; i < 12; i++) gm.Setup.advanceDays(stoveCtx, 7);
      const stoveKey = 2026;
      // [수정·감사3] 기존 `미계약 FA 0명` 강제는 무음 소멸(감사4: 한도 초과 낙찰 소실)을 정상 상태로 굳힌 검사였다 —
      //  잔류(감봉 거부·한도 초과 낙찰 복귀)는 "다음 겨울 재도전"이라는 정상 설계. 대신 '1/15 마감 세션이 실제로 돌았는가'를 본다.
      stoveAutomationVerified =
        gm.Offseason.isStoveStepDone(stoveCtx, "salary", stoveKey) &&
        gm.Offseason.isStoveStepDone(stoveCtx, "declared", stoveKey) &&
        gm.Offseason.isStoveStepDone(stoveCtx, "foreign", stoveKey) &&
        gm.Offseason.isStoveStepDone(stoveCtx, "faMarket", stoveKey);
    }
    assert(
      stoveAutomationVerified,
      `assert(stoveAutomationVerified) 실패: 스토브리그 마감일(연봉·FA 공시·FA 시장·외국인) 자동 처리가 완료되지 않았습니다.`
    );

    // ── [성장·포스팅·회고 어설션 12~14] ──
    const probeCtx = gm.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
    const probeTeam = probeCtx.getUserTeam();
    const domesticProbe = probeTeam.getAllPlayers().filter((p) => !p.nationality || p.nationality === "KOR");

    // (12) 포스팅: 포스팅 기간 + OVR 90+ 이어도 KBO 6시즌이면 제안 없음, 7시즌이면 제안
    probeCtx.currentDate = `${probeCtx.currentYear}-11-10`;
    const starProbe = domesticProbe[0];
    Object.keys(starProbe.st).forEach((k) => {
      starProbe.st[k] = 99;
    });
    starProbe.age = 27;
    starProbe.status = "1GUN";
    starProbe.kboSeasons = POSTING_MIN_SEASONS - 1;
    const offersAt6 = getMLBPostingCandidates(probeCtx, probeTeam.id).some((c) => c.playerId === starProbe.id);
    starProbe.kboSeasons = POSTING_MIN_SEASONS;
    const offersAt7 = getMLBPostingCandidates(probeCtx, probeTeam.id).some((c) => c.playerId === starProbe.id);
    const postingSeasonRuleVerified = !offersAt6 && offersAt7;
    assert(postingSeasonRuleVerified, `assert(postingSeasonRuleVerified) 실패: 포스팅 7시즌 요건이 적용되지 않았습니다.`);

    // (13) 연간 성장: 잠재력 여유가 큰 21세 1군 주전은 성장, 32세는 성장 없음
    const youngProbe = domesticProbe[1];
    const oldProbe = domesticProbe[2];
    const fixedRng = () => 0.5;
    youngProbe.age = 21;
    youngProbe.potential = 100;
    youngProbe.status = "1GUN";
    youngProbe.rec = youngProbe.type === "pitcher" ? { ip: 120 } : { pa: 450 };
    oldProbe.age = 32;
    oldProbe.potential = 100;
    const youngDev = youngProbe.applyYearlyDevelopment(fixedRng);
    const oldDev = oldProbe.applyYearlyDevelopment(fixedRng);
    const yearlyDevelopmentVerified = youngDev.gain > 0 && oldDev.gain === 0;
    assert(
      yearlyDevelopmentVerified,
      `assert(yearlyDevelopmentVerified) 실패: 연간 성장 (21세 +${youngDev.gain} / 32세 +${oldDev.gain})이 기대와 다릅니다.`
    );

    // (14) 시즌 회고: 스냅샷 이후 떠난 선수는 '이탈', 새로 합류한 선수는 영입 경로와 함께 '영입'으로 집계
    let seasonRetroVerified = true;
    if (gm.Retro) {
      gm.Retro.takeRosterSnapshot(probeCtx);
      const leaving = probeTeam.roster2G[0];
      const otherTeam = probeCtx.kboTeams.find((t) => t.id !== probeTeam.id);
      const joining = otherTeam.roster2G[0];
      probeTeam.roster2G = probeTeam.roster2G.filter((p) => p.id !== leaving.id);
      otherTeam.roster2G.push(leaving);
      otherTeam.roster2G = otherTeam.roster2G.filter((p) => p.id !== joining.id);
      joining.acquiredVia = { type: "TRADE", date: probeCtx.currentDate };
      joining.teamSinceYear = context.currentYear || 2025; // 소속 구단 연속 시즌 (프랜차이즈 예외)
      probeTeam.roster2G.push(joining);
      const retro = gm.Retro.buildSeasonRetrospective(probeCtx);
      seasonRetroVerified =
        Boolean(retro) &&
        retro.departed.some((d) => d.id === leaving.id) &&
        retro.acquired.some((a) => a.id === joining.id && a.route === "TRADE") &&
        Number.isFinite(retro.netDecisionWins) &&
        Number.isFinite(retro.luckWins);
    }
    assert(seasonRetroVerified, `assert(seasonRetroVerified) 실패: 시즌 회고 리포트의 영입/이탈 분류가 올바르지 않습니다.`);

    // (15) 비FA 다년계약: 계약금 없음 · 요구액 미달 제시는 거절 · 체결 시 연봉표대로 예산·FA 차단 · 프랜차이즈 예외 50%
    let nonFAContractVerified = true;
    if (gm.NonFA) {
      const nfCtx = gm.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
      nfCtx.currentDate = `${nfCtx.currentYear}-06-01`;
      const nfTeam = nfCtx.getUserTeam();
      const cand = gm.NonFA.getCandidates(nfCtx, nfTeam.id)[0];
      const nfPlayer = cand && nfTeam.getAllPlayers().find((p) => p.id === cand.playerId);
      const budgetBefore = nfTeam.budget;
      const lowball = cand ? gm.NonFA.signContract(nfCtx, nfTeam.id, cand.playerId, { years: cand.desiredYears, aav: Math.round(cand.demandAAV * 0.7) }) : null;
      const fair = cand ? gm.NonFA.signContract(nfCtx, nfTeam.id, cand.playerId, { years: cand.desiredYears, aav: cand.demandAAV, structure: "BACK" }) : null;
      const sched = nfPlayer && nfPlayer.nonFAContract ? nfPlayer.nonFAContract.schedule : [];
      const franchise = gm.NonFA.getFranchiseEligible(nfCtx, nfTeam.id)[0];
      const capBefore = getTop40DomesticPayroll(nfTeam, nfCtx);
      if (franchise) gm.NonFA.setFranchisePlayer(nfCtx, nfTeam.id, franchise.playerId);
      const capAfter = getTop40DomesticPayroll(nfTeam, nfCtx);
      nonFAContractVerified =
        Boolean(cand && lowball && !lowball.ok && fair && fair.ok) &&
        nfTeam.budget === budgetBefore &&
        sched.length === cand.desiredYears &&
        sched[sched.length - 1].salary > sched[0].salary &&
        nfPlayer.contractYears > 1 &&
        (!franchise || capAfter < capBefore);
    }
    assert(nonFAContractVerified, `assert(nonFAContractVerified) 실패: 비FA 다년계약(계약금 없음·요구액 협상·연봉표·프랜차이즈 예외) 검증 실패`);

    const elapsedMs = Date.now() - startMs;
    const report = {
      ok: true,
      allAssertionsPassed: true,
      totalRuns,
      totalWeeksSimulated: totalRuns * weeksPerRun,
      elapsedMs,
      metrics: {
        draftFiredCount,
        injury6WeekEventFired,
        facilityEffectAppliedCount,
        toDoListGeneratedCount,
        militaryReturnsCount,
        militaryEnlistedCount: audit.militaryEnlistedCount,
        secondaryDraftFiredCount: audit.secondaryDraftFiredCount,
        luxuryTaxEvaluatedCount: audit.luxuryTaxEvaluatedCount,
        luxuryTaxPenalizedCount: audit.luxuryTaxPenalizedCount,
        nonFAMultiYearSignedCount: audit.nonFAMultiYearSignedCount,
        mustDoBlockedCount: audit.mustDoBlockedCount,
        mustDoBlockingVerified,
        economyWeeklySettledCount,
        subsidyByRankEok: subsidyByRank.map((v) => +(v / 10000).toFixed(1)),
        luxuryTaxPickDropCount: audit.luxuryTaxPickDropCount || 0
      },
      assertions: [
        { expr: "assert(draftFiredCount === 1000)", actual: draftFiredCount, expected: 1000, passed: draftFiredCount === 1000 },
        { expr: "assert(injury6WeekEventFired > 0)", actual: injury6WeekEventFired, expected: "> 0", passed: injury6WeekEventFired > 0 },
        { expr: "assert(facilityEffectAppliedCount > 0)", actual: facilityEffectAppliedCount, expected: "> 0", passed: facilityEffectAppliedCount > 0 },
        { expr: "assert(toDoListGeneratedCount === 1000 * 52)", actual: toDoListGeneratedCount, expected: 52000, passed: toDoListGeneratedCount === 52000 },
        { expr: "assert(militaryReturnsCount > 0)", actual: militaryReturnsCount, expected: "> 0", passed: militaryReturnsCount > 0 },
        { expr: "assert(mustDoBlockingVerified)", actual: mustDoBlockingVerified, expected: true, passed: mustDoBlockingVerified === true },
        { expr: "assert(economyWeeklySettledCount > 0)", actual: economyWeeklySettledCount, expected: "> 0", passed: economyWeeklySettledCount > 0 },
        { expr: "assert(subsidyReverseOrderVerified)", actual: subsidyReverseOrderVerified, expected: true, passed: subsidyReverseOrderVerified },
        { expr: "assert(budgetIntegrityVerified)", actual: budgetIntegrityVerified, expected: true, passed: budgetIntegrityVerified },
        { expr: "assert(luxuryTaxEscalationVerified)", actual: luxuryTaxEscalationVerified, expected: true, passed: luxuryTaxEscalationVerified },
        { expr: "assert(round1PickDropVerified)", actual: round1PickDropVerified, expected: true, passed: round1PickDropVerified },
        { expr: "assert(releaseNoCashRefundVerified)", actual: releaseNoCashRefundVerified, expected: true, passed: releaseNoCashRefundVerified },
        { expr: "assert(stoveAutomationVerified)", actual: stoveAutomationVerified, expected: true, passed: stoveAutomationVerified },
        { expr: "assert(postingSeasonRuleVerified)", actual: postingSeasonRuleVerified, expected: true, passed: postingSeasonRuleVerified },
        { expr: "assert(yearlyDevelopmentVerified)", actual: yearlyDevelopmentVerified, expected: true, passed: yearlyDevelopmentVerified },
        { expr: "assert(seasonRetroVerified)", actual: seasonRetroVerified, expected: true, passed: seasonRetroVerified },
        { expr: "assert(nonFAContractVerified)", actual: nonFAContractVerified, expected: true, passed: nonFAContractVerified }
      ]
    };

    return report;
  }

  const Auditor = {
    ensureAuditMetrics,
    runWiringAudit1000
  };

  const Advanced = {
    PARK_REMODEL_PRESETS,
    FUTURES_TRAINING_PROGRAMS,
    PROTECTION_MODE_LIMITS,
    getMLBPostingCandidates,
    executeMLBPosting,
    remodelHomePark,
    setPlayerFuturesTraining,
    autoAssignFuturesTraining,
    ensurePlayerMorale,
    updateWeeklyTeamMorale,
    getMoraleIssuePlayers,
    resolvePlayerMoraleIssue,
    getTeamProtectionState,
    toggleProtectedPlayer,
    autoFillProtectedPlayers
  };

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
    POSTSEASON_REWARDS,
    SECONDARY_DRAFT_FEES,
    SANGMU_SERVICE_DAYS,
    SANGMU_MAX_PER_TEAM,
    assignInitialMilitaryStatus,
    FACILITY_SPECS,
    KBO_SALARY_CAP_LIMIT,
    POSTING_MIN_OVR,
    POSTING_ELITE_STAT,
    POSTING_MIN_SEASONS,
    POSTING_WINDOW,
    isPostingWindowOpen,
    runAIPostingDecisions,
    SALARY_CAP_RATIO,
    SALARY_CAP_FLOOR_LIMIT,
    getSalaryCapFloor,
    LUXURY_TAX_TIERS,
    getSalaryCapLimit,
    PARK_REMODEL_PRESETS,
    FUTURES_TRAINING_PROGRAMS,
    PROTECTION_MODE_LIMITS,
    REPLACEMENT_MANAGER_CANDIDATES,
    ensureAuditMetrics,
    preparePostseasonRotation,
    simulatePostseasonSeries,
    runPostseasonTournament,
    startPostseasonLive,
    playPostseasonNextGame,
    finishPostseasonLive,
    // [규약 제12조] 국가대표 포상 포인트제 · 차출 라이프사이클 · 병역 특례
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
    runNationalTeamTournament,
    isBiennialDraftYear,
    buildTeam35ManProtection,
    getSecondaryDraftExposedCandidates,
    runBiennialSecondaryDraft,
    lockSecondaryDraftProtection,
    getSecondaryDraftCoachRecommendations,
    getCoachingStaffProposals,
    respondCoachingStaffProposal,
    startSecondaryDraftLive,
    getSecondaryDraftLiveStatus,
    stepSecondaryDraftPick,
    finishSecondaryDraftAuto,
    processSecondaryDraftObligations,
    accumulateFAServiceDays,
    ensurePlayerMilitaryStatus,
    getEligibleSangmuCandidates,
    enlistPlayerToSangmu,
    processDailyMilitaryService,
    autoManageDecemberSangmuEnlistment,
    ensureTeamFacilities,
    getTeamFacilityEffects,
    upgradeTeamFacility,
    STADIUM_PROJECTS,
    ensureStadiumProjects,
    startStadiumProject,
    advanceStadiumProjects,
    getScoutDispatchCap, // [수정·감사] 파견 정원 정본(시설 Lv 기준 3~7명) — 표기·엔진·초기 배정 공용
    getNonFAExtensionCandidates,
    offerNonFAMultiYearExtension,
    getTop40DomesticPayroll,
    evaluateLuxuryTaxAndPenalties,
    getMLBPostingCandidates,
    executeMLBPosting,
    ensurePostingState,
    startMLBPosting,
    advanceActivePostings,
    settleMLBPosting,
    updateMLBAlumniSeasons,
    remodelHomePark,
    STAFF_AUTONOMY_MODES,
    getStaffAutonomy,
    adjustStaffTrust,
    setStaffAutonomyMode,
    stepWeeklyStaffAutonomy,
    setPlayerFuturesTraining,
    autoAssignFuturesTraining,
    getAllowedConversionTargets,
    startPositionConversion,
    cancelPositionConversion,
    stepWeeklyPositionConversions,
    MENTORSHIP_MAX_PAIRS,
    getMentorshipPairs,
    assignMentorship,
    removeMentorship,
    stepWeeklyMentorship,
    getStaffRecommendations,
    applyStaffRecommendation,
    getCallupReadinessList,
    getCoachingSynergyReport,
    ensurePlayerMorale,
    updateWeeklyTeamMorale,
    getMoraleIssuePlayers,
    resolvePlayerMoraleIssue,
    getTeamProtectionState,
    toggleProtectedPlayer,
    autoFillProtectedPlayers,
    isFAProtectionExcluded,
    isDraft35AutoExempt,
    getFAAutoProtectReason,
    ensureManagerConflictState,
    evaluateConflictCrisis,
    triggerProtectionMandate,
    resolveProtectionMandate,
    checkManagerTradeVeto,
    resolveTradeVeto,
    expireStaleTradeDirectives,
    generateMidseasonTradeDirective,
    fulfillTradeDirective,
    resolveTradeDirectiveAction,
    resolveBoardHearing,
    fireManagerWithSeverance,
    MANAGER_ARCHETYPES,
    SALARY_AGENDA_OPTIONS,
    ensureRealisticGMState,
    setManagerArchetype,
    checkPlayerUsageRefusal,
    resolveUsageRefusalDilemma,
    negotiateMultiIssueSalary,
    runSalaryArbitrationHearing,
    getPreemptiveFABumpCandidates,
    applyPreemptiveFASalaryBump,
    evaluateDeadlineMarketStances,
    getCurrentDeadlineProposals,
    generateDeadlineTradeProposals,
    executeDeadlineStanceDeal,
    evaluateSquadRebellion,
    handleRebellionMediaResponse,
    ManagerConflict,
    RealisticGM,
    Assistant,
    Auditor,
    Advanced
  };
});

