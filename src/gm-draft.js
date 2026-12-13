/**
 * KBO 단장 모드 (v1.0) — Step 3-1: 고교/대학 아마추어 신인 드래프트 시뮬레이션 모듈 (KBO_GM.Draft)
 * 의존 모듈:
 *   - Step 1-1: /public/gm-schema.js (Player, Team, GMGameContext)
 *   - Phase 2:  /public/gm-weekly-sim.js (calculateKBOStandings)
 * 실행 환경: Client-Side Standalone (window.KBO_GM.Draft) & Node/CommonJS 호환
 */

(function (root, factory) {
  const draftModule = factory(root.KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM));
  if (typeof globalThis !== "undefined") {
    globalThis.KBO_GM = Object.assign(globalThis.KBO_GM || {}, { Draft: draftModule });
  }
  if (typeof window !== "undefined") {
    window.KBO_GM = Object.assign(window.KBO_GM || {}, { Draft: draftModule });
  }
  if (typeof module === "object" && module.exports) {
    module.exports = draftModule;
  }
})(typeof globalThis !== "undefined" ? globalThis : typeof self !== "undefined" ? self : this, function (KBO_GM) {
  "use strict";

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const TOTAL_ROUNDS = 11; // 실제 KBO 신인 드래프트는 11라운드까지 지명
  // 1~3라운드는 단장이 직접 지명, 4라운드부터는 스카우트팀 위임 (단장 거부권 없음)
  const DELEGATE_FROM_ROUND = 4;

  // 위임 지명 방침 (단장이 정하고 스카우트팀이 따른다)
  const DRAFT_POLICY_OPTIONS = {
    focus: { BALANCED: "균형", UPSIDE: "잠재력 우선", READY: "즉시전력 우선" },
    origin: { ANY: "출신 무관", HS: "고졸 선호", UNIV: "대졸 선호" },
    posGroups: { SP: "선발투수", RP: "불펜투수", C: "포수", IF: "내야수", OF: "외야수" }
  };
  const POS_GROUP_OF = { SP: "SP", RP: "RP", CL: "RP", CP: "RP", C: "C", "1B": "IF", "2B": "IF", "3B": "IF", SS: "IF", LF: "OF", CF: "OF", RF: "OF", DH: "IF" };

  function getDraftPolicy(context) {
    const p = (context && context.draftPolicy) || {};
    return {
      focus: DRAFT_POLICY_OPTIONS.focus[p.focus] ? p.focus : "BALANCED",
      origin: DRAFT_POLICY_OPTIONS.origin[p.origin] ? p.origin : "ANY",
      positions: Array.isArray(p.positions) ? p.positions.filter((x) => DRAFT_POLICY_OPTIONS.posGroups[x]).slice(0, 3) : [],
      preferBoard: p.preferBoard !== false
    };
  }

  function setDraftPolicy(context, policy = {}) {
    context.draftPolicy = getDraftPolicy({ draftPolicy: policy });
    return context.draftPolicy;
  }

  /** 방침에 따른 가산점 (스카우트팀 추정치 기준) */
  function policyBonus(policy, rec, prospect) {
    let bonus = 0;
    if (policy.focus === "UPSIDE") bonus += (rec.perceivedPot || 0) * 0.25 - (rec.perceivedOvr || 0) * 0.15;
    if (policy.focus === "READY") bonus += (rec.perceivedOvr || 0) * 0.25 - (rec.perceivedPot || 0) * 0.15;
    if (policy.origin !== "ANY" && prospect.origin === policy.origin) bonus += 4;
    const idx = policy.positions.indexOf(POS_GROUP_OF[prospect.pos] || prospect.pos);
    if (idx >= 0) bonus += [5, 3.5, 2][idx];
    return bonus;
  }

  // 라운드별 표준 계약금 테이블 (단위: 만원, 10,000 = 1억원)
  // [조사 반영] 실제 KBO 신인 계약금 분포(2024~2026): 1R 2.5~7억 · 2R 1.3~2억 · 3R 0.9~1.2억 · 4~6R 5~8천만 · 7~11R 3~4천만 (최저 3,000만원 보장)
  const ROUND_BONUS_TABLE = {
    1:  { min: 25000, max: 70000 },
    2:  { min: 13000, max: 20000 },
    3:  { min: 9000,  max: 12000 },
    4:  { min: 5000,  max: 8000  },
    5:  { min: 5000,  max: 6500  },
    6:  { min: 5000,  max: 6000  },
    7:  { min: 3000,  max: 4000  },
    8:  { min: 3000,  max: 3500  },
    9:  { min: 3000,  max: 3300  },
    10: { min: 3000,  max: 3000  },
    11: { min: 3000,  max: 3000  }
  };

  // 구단별 적정 보유 목표 인원 (1군+2군+육성 합산 기준)
  const TARGET_POS_DEPTH = {
    SP: 12,
    RP: 16,
    CP: 3,
    C:  6,
    "1B": 4,
    "2B": 5,
    "3B": 4,
    SS: 5,
    LF: 4,
    CF: 5,
    RF: 4,
    DH: 2
  };

  /* ═══════════════════════════════════════════════════════════════════════
   * 1. 지명 순서(전년도/현재 순위 역순) 및 계약금 산출
   * ═══════════════════════════════════════════════════════════════════════ */
  /**
   * 전년도/현재 성적 역순(10위 -> 1위)으로 10개 구단 지명 순서 반환
   * - options.useLottery === true 설정 시 하위 3개 구단 확률 추첨(로터리) 지원
   */
  function getDraftOrder(context, options = {}) {
    if (!context || !Array.isArray(context.kboTeams)) return [];
    const rng = options.rng || Math.random;

    // 순위표가 이미 있으면 활용, 없으면 팀 승률/득실차 기준으로 계산
    const teamsWithStats = context.kboTeams.map((team, idx) => {
      const rec = team.record || { w: 0, l: 0, d: 0, rs: 0, ra: 0 };
      const dec = (rec.w || 0) + (rec.l || 0);
      const winPct = dec > 0 ? (rec.w || 0) / dec : 0.5;
      const runDiff = (rec.rs || 0) - (rec.ra || 0);
      return {
        teamId: team.id,
        teamName: team.name,
        winPct,
        w: rec.w || 0,
        runDiff,
        initialIdx: idx
      };
    });

    // 성적 역순 정렬 (승률 오름차순 -> 다승 오름차순 -> 득실차 오름차순)
    teamsWithStats.sort(
      (a, b) => a.winPct - b.winPct || a.w - b.w || a.runDiff - b.runDiff || b.initialIdx - a.initialIdx
    );

    const orderIds = teamsWithStats.map((x) => x.teamId);

    // [PART 4-5] 경쟁균형세 3회 이상 연속 초과 구단: 1라운드 지명 순위 9단계 하락 (options.round === 1 일 때만)
    const pickDrops = (context.luxuryTaxPenalties && context.luxuryTaxPenalties.pickDropByTeam) || {};
    if (options.round === 1 && Object.keys(pickDrops).length > 0) {
      Object.keys(pickDrops).forEach((penTeamId) => {
        const curIdx = orderIds.indexOf(penTeamId);
        if (curIdx !== -1 && curIdx < orderIds.length - 1) {
          orderIds.splice(curIdx, 1);
          const targetIdx = Math.min(orderIds.length, curIdx + (Number(pickDrops[penTeamId]) || 0));
          orderIds.splice(targetIdx, 0, penTeamId);
        }
      });
    }

    // 로터리 옵션 활성화 시 하위 3개 팀(1~3순위) 가중 추첨
    if (options.useLottery && orderIds.length >= 3) {
      const bottom3 = orderIds.slice(0, 3);
      const weights = [0.50, 0.33, 0.17];
      const lotteryOrder = [];
      while (bottom3.length > 0) {
        const totalW = weights.reduce((a, b) => a + b, 0);
        let r = rng() * totalW;
        let chosenIdx = 0;
        for (let i = 0; i < bottom3.length; i++) {
          r -= weights[i];
          if (r <= 0) {
            chosenIdx = i;
            break;
          }
        }
        lotteryOrder.push(bottom3.splice(chosenIdx, 1)[0]);
        weights.splice(chosenIdx, 1);
      }
      return [...lotteryOrder, ...orderIds.slice(3)];
    }

    return orderIds;
  }

  /**
   * 구단명에서 뒤의 마스코트 이름만 추출 (예: '대구 표범즈' -> '표범즈', '광주 고양이즈' -> '고양이즈')
   */
  const MASCOT_FALLBACK_MAP = {
    KIA: "고양이즈",
    SAM: "표범즈",
    LG:  "쌍둥이즈",
    DOO: "판다즈",
    KT:  "도깨비즈",
    SSG: "물범즈",
    LOT: "갈매기즈",
    HAN: "송골매즈",
    NC:  "도마뱀즈",
    KIW: "용사즈"
  };

  function getTeamShortName(context, teamId) {
    if (MASCOT_FALLBACK_MAP[teamId]) return MASCOT_FALLBACK_MAP[teamId];
    const team = context && context.getTeam ? context.getTeam(teamId) : null;
    if (team && team.name) {
      const parts = String(team.name).trim().split(/\s+/);
      return parts.length > 1 ? parts[parts.length - 1] : team.name;
    }
    return teamId;
  }

  /**
   * 특정 라운드·슬롯의 실제 지명권 행사 구단 조회 (지명권 트레이드 양도 반영 — [규약] 최대 3년 이내 양도, 기록 연도에 도래하면 적용)
   */
  function getPickOwnerTeamId(context, roundNumber, originalTeamId) {
    if (!context || !Array.isArray(context.tradedPicks)) return originalTeamId;
    const curYear = context.currentYear || 2025;
    const traded = context.tradedPicks.find(
      (tp) =>
        Number(tp.round) === Number(roundNumber) &&
        tp.originalTeamId === originalTeamId &&
        (!tp.year || Number(tp.year) === curYear)
    );
    return traded ? traded.currentOwnerTeamId : originalTeamId;
  }

  /**
   * 라운드 및 라운드 내 순번(1~10순위)에 따른 신인 계약금(만원 단위) 산출
   */
  function calculateSigningBonus(roundNumber, pickInRound, player = null) {
    const tier = ROUND_BONUS_TABLE[clamp(roundNumber, 1, 10)] || { min: 3000, max: 3000 };
    // pickInRound: 1(전체 1순위 쪽) -> max, 10(라운드 마지막 픽) -> min
    const ratio = clamp((10 - pickInRound) / 9, 0, 1);
    let bonus = tier.min + (tier.max - tier.min) * ratio;

    // 1라운드 초특급 유망주(잠재력 92 이상) 소폭 프리미엄
    if (roundNumber === 1 && player && (player.potential || 0) >= 92) {
      bonus += 2000;
    }
    return Math.round(bonus / 500) * 500;
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 2. 구단별 포지션 약점(Need) 분석 및 AI 유망주 평가(BPA + Need + Fog of War)
   * ═══════════════════════════════════════════════════════════════════════ */
  /**
   * 특정 구단의 포지션별 뎁스·평균 능력치·고령화도를 분석하여 포지션별 보강 필요도(Need Score: 0~40) 산출
   * - 40점 만점: 머릿수 15점 + 능력치 열세 15점 + 고령화 10점 (단일 포지션 기준)
   */
  function analyzeTeamNeeds(team) {
    const allPlayers = team.getAllPlayers ? team.getAllPlayers() : [...(team.roster1G || []), ...(team.roster2G || []), ...(team.rosterDev || [])];
    const needs = {};

    Object.keys(TARGET_POS_DEPTH).forEach((pos) => {
      const targetCount = TARGET_POS_DEPTH[pos];
      const group = allPlayers.filter((p) => (pos === "RP" ? (p.pos === "RP" || p.pos === "CP") : p.pos === pos));
      const count = group.length;

      // 상위 주전급(1~2명, 선발투수는 4명) 평균 능력치 및 연령 확인
      const topSliceCount = pos === "SP" ? 4 : pos === "RP" ? 4 : 2;
      const sorted = group.slice().sort((a, b) => b.getTrueOvr() - a.getTrueOvr());
      const topGroup = sorted.slice(0, topSliceCount);

      const avgTopOvr = topGroup.length
        ? topGroup.reduce((sum, p) => sum + p.getTrueOvr(), 0) / topGroup.length
        : 55;
      const avgTopAge = topGroup.length
        ? topGroup.reduce((sum, p) => sum + (p.age || 26), 0) / topGroup.length
        : 30;

      // 1) 머릿수 부족분 점수 (40점 만점 중 15점)
      const depthShortage = Math.min(Math.max(0, targetCount - count) * 5.0, 15.0);
      // 2) 주전 능력치 열세 점수 (40점 만점 중 15점, 기준 74점 대비)
      const qualityGap = Math.min(Math.max(0, 74 - avgTopOvr) * 1.0, 15.0);
      // 3) 주전 고령화 점수 (40점 만점 중 10점, 평균 30세 초과 시 세대교체 필요)
      const agingUrgency = Math.min(Math.max(0, avgTopAge - 30) * 1.0, 10.0);
      // 4) 핵심 미필(만 24세 이하 제외 or 1군급 미필) 입대 리스크 가점 (최대 4점)
      const unfulfilledCore = topGroup.filter(
        (p) => p.nationality === "KOR" && !p.isAsianQuarter && p.militaryStatus === "UNFULFILLED" && (p.age || 0) >= 24
      ).length;
      const militaryUrgency = Math.min(unfulfilledCore * 2.0, 4.0);

      needs[pos] = +(depthShortage + qualityGap + agingUrgency + militaryUrgency).toFixed(2);
    });

    return needs;
  }

  /**
   * 특정 구단 관점에서 드래프트 후보 유망주 1명의 지명 매력도(Draft Value Score) 계산
   * - 40점 만점: BPA(체감 능력치+잠재력) 30점 + 포지션 필요도(Need) 10점
   * - Fog of War(스카우팅 오차) 반영
   * - 라운드별 BPA(최고 유망주) vs 포지션 보강(Need) 가중치 차등 적용
   */
  function evaluateProspectForTeam(team, prospect, context, roundNumber = 1, teamNeeds = null, rng = Math.random) {
    const needs = teamNeeds || analyzeTeamNeeds(team);
    const isUserTeam = context && team.id === context.userTeamId;

    // 1. 스카우팅 오차(Fog of War)가 반영된 체감 현재 능력치(perceivedOvr) 및 체감 잠재력
    const se = prospect.scoutError || { ovrMin: 50, ovrMax: 65 };
    const scoutMidOvr = ((se.ovrMin || 50) + (se.ovrMax || 65)) / 2;

    let perceivedOvr = scoutMidOvr;
    let perceivedPot = prospect.potential || 75;

    if (!isUserTeam) {
      // AI 구단별 자체 스카우팅 시각차 (±3.5 오차)
      const aiNoise = (rng() * 2 - 1) * 3.5;
      perceivedOvr = scoutMidOvr + aiNoise;
      perceivedPot = (prospect.potential || 75) + aiNoise * 0.8;
    } else {
      // 유저 구단 추천 점수는 스카우트 품질(레벨·조사도·단장 직관)에 따른 추정 잠재력만 사용 (실제 잠재력은 알 수 없음)
      const setup = KBO_GM && KBO_GM.Setup;
      const pp = setup && typeof setup.getPerceivedPotential === "function" ? setup.getPerceivedPotential(context, prospect) : null;
      perceivedPot = pp ? pp.center : prospect.potential || 75;
    }

    // 2. 감독 스타일('육성' | '윈나우' | '데이터' | '균형') 반영
    const mgrStyle = (team.coachingStaff && team.coachingStaff.manager && team.coachingStaff.manager.style) || "균형";
    let ovrWeight = 0.52;
    let potWeight = 0.48;
    if (mgrStyle === "육성") {
      ovrWeight = 0.42;
      potWeight = 0.58;
    } else if (mgrStyle === "윈나우") {
      ovrWeight = 0.62;
      potWeight = 0.38;
    }

    // 고졸(HS) 유망주는 성장 기간 가산점, 대졸(UNIV)은 즉시전력감(4R 이후) 가산점
    const originBonus =
      prospect.origin === "HS"
        ? (roundNumber <= 4 ? 4.5 : 2.0)
        : (roundNumber >= 4 ? 3.0 : 1.0);

    // 전국대회 활약도(Phase 2 draftProjection 순위) 보너스
    const projRank = (prospect.draftProjection && prospect.draftProjection.rank) || 100;
    const tourneyMomentum = clamp((100 - projRank) * 0.06, 0, 6.0);

    const bpaScore = (perceivedOvr * ovrWeight + perceivedPot * potWeight) * 0.30 + originBonus * 0.4 + tourneyMomentum * 0.4;

    // 3. 라운드별 포지션 보강(Need) 반영 비율: 1~2R은 BPA 중심(45%), 중하위 라운드는 포지션 구멍 보강(110%)
    const needMultiplier = roundNumber <= 2 ? 0.45 : roundNumber <= 5 ? 0.80 : 1.15;
    const posNeedScore = (needs[prospect.pos] || 0) * needMultiplier * 0.25;

    const totalScore = +(bpaScore + posNeedScore).toFixed(2);

    return {
      playerId: prospect.id,
      name: prospect.name,
      pos: prospect.pos,
      origin: prospect.origin,
      age: prospect.age,
      ovrRange: `${se.ovrMin}~${se.ovrMax}`,
      perceivedOvr: Math.round(perceivedOvr),
      perceivedPot: Math.round(perceivedPot),
      bpaScore: +bpaScore.toFixed(2),
      posNeedScore: +posNeedScore.toFixed(2),
      totalScore,
      draftProjection: prospect.draftProjection || null
    };
  }

  /**
   * [규약·감사 3b] 드래프트 참가 자격 — 고3(졸업예정)·대2(얼리)·대4(졸업예정)·독립리그.
   *  고1·2/대1·3은 다음 해 대상. inspectProspectReport(스카우팅 리포트)와 같은 규칙의 단일 정본 —
   *  기존엔 리포트에만 표시되고 지명(유저 선택·추천·AI)에 전혀 집행되지 않아 비자격 유망주가 실제로 지명됐다.
   */
  function isProspectDraftEligible(p) {
    if (!p) return false;
    if (p.origin === "IND") return true;
    if (p.origin === "UNIV") return (p.gradeYear || 4) === 2 || (p.gradeYear || 4) >= 4;
    return (p.gradeYear || 3) >= 3;
  }

  /**
   * 특정 구단(특히 플레이어 구단) 차례에 지명 추천 유망주 Top N 리스트 반환
   */
  function getRecommendedPicks(context, teamId = null, count = 5, roundNumber = 1) {
    const targetTeamId = teamId || context.userTeamId;
    const team = context.getTeam ? context.getTeam(targetTeamId) : context.kboTeams.find((t) => t.id === targetTeamId);
    if (!team || !Array.isArray(context.draftPool)) return [];

    const needs = analyzeTeamNeeds(team);
    const evaluated = context.draftPool.filter((p) => isProspectDraftEligible(p)).map((p) => {
      // [요청 26] 조사도(정밀도)가 낮을수록 추정치 흔들림이 커져 추천 순위가 실제로 바뀐다 (정밀 조사 후 고정)
      const precision = Math.max(0, Math.min(1, ((p.scoutProgress != null ? p.scoutProgress : 40) || 40) / 100));
      const seedNum = Number(String(p.id).replace(/\D/g, "")) || 0;
      const jitterRng = () => {
        const wobble = ((Math.sin(seedNum + (context.currentWeek || 1) * 1.7) + 1) / 2) * (1 - precision);
        return 1 - wobble * 0.35;
      };
      const ev = evaluateProspectForTeam(team, p, context, roundNumber, needs, jitterRng);
      return {
        ...ev,
        // [복잡도 2차-14] reason의 '스카우트 추정 OVR n~m' 구절 제거 — 카드 상단 추정 OVR과 중복
        reason: ev.posNeedScore >= 3 ? `팀 ${p.pos} 포지션 보강 1순위` : `현 시점 최고 유망주(BPA)`,
        playerRef: p
      };
    });

    evaluated.sort((a, b) => b.totalScore - a.totalScore);
    return evaluated.slice(0, count).map(({ playerRef, ...rest }) => rest);
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 3. 단일 픽 지명 확정 및 계약/로스터 배정 (Draft Finalization)
   * ═══════════════════════════════════════════════════════════════════════ */
  function executeSinglePick(context, team, prospect, roundNumber, pickInRound, overallPick, selectionMethod = "AI") {
    // 1. 드래프트 풀에서 제거
    const idx = context.draftPool.findIndex((p) => p.id === prospect.id);
    if (idx !== -1) {
      context.draftPool.splice(idx, 1);
    }

    // 2. 계약금 산출 및 구단 예산 차감 (구단 최소 운영예산 250억~625억 밸런스 유지)
    const signingBonus = calculateSigningBonus(roundNumber, pickInRound, prospect);
    team.budget = clamp((team.budget || 3000000) - signingBonus, -7500000, 10000000);

    // [수정] 아마추어(고교/대학) 주간 시뮬이 누적한 시즌 기록(rec)을 리셋 —
    //  미리셋 시 프로 첫 시즌 기록·연말 커리어에 아마추어 성적이 유입됐다.
    const createEmptyRec =
      (typeof KBO_GM !== "undefined" && KBO_GM && KBO_GM.createEmptySeasonRecord) ||
      function (type) {
        return type === "pitcher"
          ? { g: 0, gs: 0, ip: 0, er: 0, k: 0, bb: 0, h: 0, hr: 0, w: 0, l: 0, sv: 0, hld: 0, maxV: 0 }
          : { g: 0, pa: 0, ab: 0, h: 0, d: 0, t: 0, hr: 0, bb: 0, k: 0, rbi: 0, r: 0, sb: 0, cs: 0, gidp: 0 };
      };
    prospect.rec = createEmptyRec(prospect.type);

    // 3. 선수 소속/계약 정보 갱신
    prospect.teamId = team.id;
    prospect.acquiredVia = { type: "DRAFT", date: context.currentDate || null, fromTeamId: prospect.formerTeamId || null }; // 시즌 회고 리포트용 영입 경로
    prospect.teamSinceYear = context.currentYear || 2025; // 소속 구단 연속 시즌 (프랜차이즈 예외)
    prospect.salary = (globalThis.KBO_GM && globalThis.KBO_GM.getMinSalary ? globalThis.KBO_GM.getMinSalary(context.currentYear) : 3000); // [PDF 9~13] 최저연봉(2027~ 3,300만)
    prospect.contractYears = 1;
    prospect.faYears = 0;
    prospect.signingBonus = signingBonus;
    prospect.draftInfo = {
      year: context.currentYear || 2026,
      round: roundNumber,
      pickInRound,
      overallPick,
      // 단장이 직접 고른 지명만 DIRECT, 스카우트 추천·위임 자동 지명은 DELEGATED
      method: selectionMethod === "USER_MANUAL" ? "DIRECT" : selectionMethod === "AI" ? "AI" : "DELEGATED",
      teamId: team.id,
      teamName: team.name
    };

    // 4. 2군(roster2G) 또는 육성군(rosterDev) 자동 배정
    // 상위 라운드(1~3R) 지명자는 정식 2군('2GUN') 등록 (활성 2군 30명 정원 초과 시 2군 최하위 선수를 육성군으로 전환)
    const active2GCount = () => team.roster2G.filter((x) => !x.ilActive).length;
    if (roundNumber <= 3) {
      if (active2GCount() >= 30) {
        const demoteTarget = team.roster2G
          // [수정·감사] 육성군은 국내 전용 — 국적 필터가 없어 2군 최저 전력이 외국인이면(6주 대체·복귀 외인)
          //  그를 육성군으로 강등하던 위반 경로 차단(다른 강등 캐스케이드는 모두 KOR 필터 보유).
          .filter((p) => p.nationality === "KOR" && !p.ilActive && (!p.draftInfo || p.draftInfo.year !== (context.currentYear || 2026)))
          .sort((a, b) => a.getTrueOvr() - b.getTrueOvr())[0];
        if (demoteTarget) {
          team.roster2G = team.roster2G.filter((p) => p.id !== demoteTarget.id);
          demoteTarget.status = "YUKSEONG";
          team.rosterDev.push(demoteTarget);
        }
      }
      if (active2GCount() < 30) {
        prospect.status = "2GUN";
        team.roster2G.push(prospect);
      } else {
        prospect.status = "YUKSEONG";
        team.rosterDev.push(prospect);
      }
    } else {
      prospect.status = "YUKSEONG";
      team.rosterDev.push(prospect);
    }

    // 5. 플레이어 구단이 지명한 선수는 자구단 소속이 되었으므로 스카우팅 오차(Fog of War) 즉시 축소
    const isUserTeam = team.id === context.userTeamId;
    if (typeof prospect.updateScoutingReport === "function") {
      prospect.updateScoutingReport(context.scoutLevel || 1, isUserTeam);
    }

    return {
      overallPick,
      round: roundNumber,
      pickInRound,
      teamId: team.id,
      teamName: team.name,
      passed: false,
      selectionMethod,
      playerId: prospect.id,
      playerName: prospect.name,
      pos: prospect.pos,
      origin: prospect.origin,
      age: prospect.age,
      assignedStatus: prospect.status,
      signingBonus,
      scoutReport: {
        ovrMin: prospect.scoutError ? prospect.scoutError.ovrMin : prospect.getTrueOvr(),
        ovrMax: prospect.scoutError ? prospect.scoutError.ovrMax : prospect.getTrueOvr(),
        statRanges: prospect.scoutError ? prospect.scoutError.statRanges : {},
        trueOvr: isUserTeam ? prospect.getTrueOvr() : undefined,
        potential: isUserTeam ? prospect.potential : undefined
      }
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 4. [요청 1~3] 라운드별 시뮬레이션 (runDraftRound) & 전체 드래프트 (runFullDraft)
   * ═══════════════════════════════════════════════════════════════════════ */
  /**
   * 드래프트 세션 상태 초기화
   */
  function initDraftSession(context, options = {}) {
    const draftOrder = options.draftOrder ? options.draftOrder.slice() : getDraftOrder(context, options);
    // 로터리 1회 추첨 결과를 1~10R 공통 기준으로 삼고, 1라운드에만 경쟁균형세 지명권 하락을 덧씌운다
    let round1Order = draftOrder.slice();
    if (!options.draftOrder) {
      const pickDrops = (context && context.luxuryTaxPenalties && context.luxuryTaxPenalties.pickDropByTeam) || {};
      Object.keys(pickDrops).forEach((penTeamId) => {
        const curIdx = round1Order.indexOf(penTeamId);
        if (curIdx !== -1 && curIdx < round1Order.length - 1) {
          round1Order.splice(curIdx, 1);
          const targetIdx = Math.min(round1Order.length, curIdx + (Number(pickDrops[penTeamId]) || 0));
          round1Order.splice(targetIdx, 0, penTeamId);
        }
      });
    }
    context.draftState = {
      year: context.currentYear || 2026,
      draftOrder,
      round1Order,
      completedRounds: [],
      allPicks: [],
      isCompleted: false
    };
    return context.draftState;
  }

  /**
   * 특정 라운드(1~10R)의 10개 구단 지명을 일괄 진행
   * @param {GMGameContext} context
   * @param {number} roundNumber - 1 ~ 10
   * @param {string|Function|Object|null} userChoice
   *   - 문자열(playerId): 해당 유망주 수동 지명
   *   - "PASS" 또는 { pass: true }: 해당 라운드 지명권 포기
   *   - 함수 (ctx, team, round, pickInRound, recommendations) => playerId | "PASS": 동적 콜백
   *   - null / 생략: 스카우트 추천 1순위 유망주 자동 지명
   * @param {Object} options
   */
  function runDraftRound(context, roundNumber = 1, userChoice = null, options = {}) {
    if (!context || !Array.isArray(context.kboTeams)) {
      throw new Error("유효한 GMGameContext 인스턴스가 필요합니다.");
    }
    const rng = options.rng || Math.random;
    const round = clamp(roundNumber, 1, TOTAL_ROUNDS);

    if (!context.draftState || !Array.isArray(context.draftState.draftOrder)) {
      initDraftSession(context, options);
    }

    // 1라운드만 경쟁균형세 지명권 하락이 반영된 순서를 사용
    if (round === TOTAL_ROUNDS) context._lastDraftCompletedYear = context.currentYear || 2025;
    const draftOrder =
      round === 1 && Array.isArray(context.draftState.round1Order)
        ? context.draftState.round1Order
        : context.draftState.draftOrder;
    // 단장 차례에서 멈춰 있던 라운드면 그 지점부터 이어서 진행
    const pending = context.draftState.pending && context.draftState.pending.round === round ? context.draftState.pending : null;
    const roundPicks = pending ? pending.picks.slice() : [];
    if (pending) context.draftState.pending = null;

    for (let i = pending ? pending.index : 0; i < draftOrder.length; i++) {
      const slotOriginalTeamId = draftOrder[i];
      const teamId = getPickOwnerTeamId(context, round, slotOriginalTeamId);
      const team = context.getTeam ? context.getTeam(teamId) : context.kboTeams.find((t) => t.id === teamId);
      const pickInRound = i + 1;
      const overallPick = (round - 1) * draftOrder.length + pickInRound;
      const isTradedPick = teamId !== slotOriginalTeamId;

      if (!team || !context.draftPool.length) {
        roundPicks.push({
          overallPick,
          round,
          pickInRound,
          teamId,
          teamName: team ? team.name : teamId,
          passed: true,
          selectionMethod: "PASS",
          reason: "드래프트 풀 소진"
        });
        continue;
      }

      const isUserTeam = team.id === context.userTeamId;
      // 단장 직접 지명 라운드: 앞 순번 구단들의 지명이 끝난 뒤 단장 차례에서 멈춘다 (남은 선수를 보고 고를 수 있게)
      if (isUserTeam && options.stopBeforeUser && round < DELEGATE_FROM_ROUND && !(pending && pending.index === i)) {
        context.draftState.pending = { round, index: i, picks: roundPicks };
        return { round, paused: true, awaitingUser: true, picks: roundPicks, userPick: null, remainingPoolCount: context.draftPool.length };
      }
      let chosenProspect = null;
      let selectionMethod = isUserTeam ? "USER_AUTO" : "AI";
      let isPass = false;

      if (isUserTeam && round >= DELEGATE_FROM_ROUND) {
        // 스카우트팀 위임 지명: 보드 우선 옵션이 켜져 있으면 보드 최상위 자격 유망주, 아니면 단장 방침 가산점 최고 평가 유망주
        const policy = getDraftPolicy(context);
        const boardFirst = policy.preferBoard ? getDraftBoard(context)[0] || null : null;
        if (boardFirst) {
          chosenProspect = boardFirst;
          selectionMethod = "USER_BOARD_DELEGATED";
        } else {
          const recs = getRecommendedPicks(context, team.id, 25, round)
            .map((r) => {
              const pr = context.draftPool.find((p) => p.id === r.playerId);
              return { ...r, policyScore: r.totalScore + (pr ? policyBonus(policy, r, pr) : 0) };
            })
            .sort((a, b) => b.policyScore - a.policyScore);
          const topRecId = recs[0] && recs[0].playerId;
          // [3b] 폴백도 자격자 한정 — 비자격(고1·2/대1·3)만 남으면 지명 없이 PASS 로 흐른다
          chosenProspect = context.draftPool.find((p) => p.id === topRecId) || context.draftPool.find((p) => isProspectDraftEligible(p)) || null;
          selectionMethod = "SCOUT_DELEGATED";
        }
      } else if (isUserTeam) {
        const recs = getRecommendedPicks(context, team.id, 5, round);
        let resolvedChoice = userChoice;
        if (typeof userChoice === "function") {
          resolvedChoice = userChoice(context, team, round, pickInRound, recs);
        } else if (userChoice && typeof userChoice === "object" && !Array.isArray(userChoice)) {
          if (userChoice.pass) resolvedChoice = "PASS";
          else if (userChoice.playerId) resolvedChoice = userChoice.playerId;
          else if (userChoice[round]) resolvedChoice = userChoice[round];
        }

        if (resolvedChoice === "PASS" || (resolvedChoice && resolvedChoice.pass)) {
          isPass = true;
          selectionMethod = "USER_PASS";
        } else if (typeof resolvedChoice === "string") {
          // [3b] 유저 선택도 자격 집행 — 비자격 유망주는 지명되지 않는다(추천 1순위 자동 지명으로 폴백)
          const manualCand = context.draftPool.find((p) => p.id === resolvedChoice) || null;
          if (manualCand && isProspectDraftEligible(manualCand)) {
            chosenProspect = manualCand;
            selectionMethod = "USER_MANUAL";
          }
        }

        // 수동 지명 선수가 없거나 유효하지 않으면 추천 1순위 자동 지명 ([3b] 폴백도 자격자 한정)
        if (!isPass && !chosenProspect) {
          const topRecId = recs[0] && recs[0].playerId;
          chosenProspect = context.draftPool.find((p) => p.id === topRecId) || context.draftPool.find((p) => isProspectDraftEligible(p)) || null;
          selectionMethod = "USER_AUTO";
        }
      } else {
        // AI 구단 지명: BPA + 포지션 약점(Need) + 스카우팅 오차(Fog of War) 종합 최고점 유망주 선택
        //  [3b] 비자격(고1·2/대1·3)은 후보에서 제외 — HS1/2 가 2~4R 에 뽑히던 실측(감사6)을 막는다
        const needs = analyzeTeamNeeds(team);
        let bestScore = -Infinity;
        for (let pIdx = 0; pIdx < context.draftPool.length; pIdx++) {
          const cand = context.draftPool[pIdx];
          if (!isProspectDraftEligible(cand)) continue;
          const ev = evaluateProspectForTeam(team, cand, context, round, needs, rng);
          if (ev.totalScore > bestScore) {
            bestScore = ev.totalScore;
            chosenProspect = cand;
          }
        }
      }

      if (isPass || !chosenProspect) {
        const passRecord = {
          overallPick,
          round,
          pickInRound,
          teamId: team.id,
          teamName: team.name,
          passed: true,
          selectionMethod,
          signingBonus: 0
        };
        roundPicks.push(passRecord);
        context.draftState.allPicks.push(passRecord);
      } else {
        const pickRecord = executeSinglePick(
          context,
          team,
          chosenProspect,
          round,
          pickInRound,
          overallPick,
          selectionMethod
        );
        roundPicks.push(pickRecord);
        context.draftState.allPicks.push(pickRecord);
      }
    }

    context.draftState.completedRounds.push(round);
    if (context.draftState.completedRounds.length >= TOTAL_ROUNDS) {
      context.draftState.isCompleted = true;
    }

    return {
      round,
      picks: roundPicks,
      userPick: roundPicks.find((p) => p.teamId === context.userTeamId) || null,
      remainingPoolCount: context.draftPool.length
    };
  }

  /**
   * 1픽 단위 라이브 드래프트용 결정론적 시드 PRNG (FNV-1a + Mulberry32, Math.random() 미사용)
   */
  function createDraftPickRng(year, round, overallPick) {
    const key = `${Number(year) || 2025}:draft:r${Number(round) || 1}:p${Number(overallPick) || 1}`;
    let h = 2166136261 >>> 0;
    for (let i = 0; i < key.length; i++) {
      h ^= key.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    let a = h >>> 0;
    return function nextRoll() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * 1픽 단위 순수 라이브 진행 — 앞 순위 AI 지명을 한 픽씩 공개하고 유저 차례에서 정지
   * @param {GMGameContext} context
   * @param {string|Object|null} userChoice - playerId | "AUTO" | "PASS" | { pass: true } | null
   * @param {Object} options - { rng, enableManualOverride, forceManual }
   */
  function stepSingleDraftPick(context, userChoice = null, options = {}) {
    if (!context || !Array.isArray(context.kboTeams)) {
      throw new Error("유효한 GMGameContext 인스턴스가 필요합니다.");
    }
    if (!context.draftState || !Array.isArray(context.draftState.draftOrder)) {
      initDraftSession(context, options);
    }
    const ds = context.draftState;
    if (!Array.isArray(ds.completedRounds)) ds.completedRounds = [];
    if (!Array.isArray(ds.allPicks)) ds.allPicks = [];

    if (ds.isCompleted || ds.completedRounds.length >= TOTAL_ROUNDS) {
      ds.isCompleted = true;
      return {
        ok: true,
        status: "COMPLETED",
        pick: null,
        snipedFromUserBoard: false,
        nextTurn: null,
        roundCompleted: false,
        isCompleted: true
      };
    }

    const activePending = ds.pending && Number(ds.pending.round) >= 1 ? ds.pending : null;
    const round = clamp(activePending ? activePending.round : ds.completedRounds.length + 1, 1, TOTAL_ROUNDS);
    const index = activePending ? Number(activePending.index) || 0 : 0;
    const roundPicks = activePending && Array.isArray(activePending.picks) ? activePending.picks.slice() : [];
    const draftOrder =
      round === 1 && Array.isArray(ds.round1Order) && ds.round1Order.length
        ? ds.round1Order
        : ds.draftOrder;

    const buildTurnInfo = (rNum, idx) => {
      if (rNum > TOTAL_ROUNDS) return null;
      const ord = rNum === 1 && Array.isArray(ds.round1Order) && ds.round1Order.length ? ds.round1Order : ds.draftOrder;
      if (!ord || idx < 0 || idx >= ord.length) return null;
      const origId = ord[idx];
      const ownerId = getPickOwnerTeamId(context, rNum, origId);
      return {
        round: rNum,
        pickInRound: idx + 1,
        overallPick: (rNum - 1) * ord.length + idx + 1,
        teamId: ownerId,
        originalTeamId: origId,
        isTradedPick: ownerId !== origId,
        isUserTurn: ownerId === context.userTeamId
      };
    };

    if (options.enableManualOverride === true) {
      ds.manualRoundsOverride = true;
    }

    // 4R+ 위임 경계: 수동 연장 미선택 시 4R 진입 지점에서 정지하여 위임/계속 지명 선택 제공
    if (round >= DELEGATE_FROM_ROUND && !ds.manualRoundsOverride && options.forceManual !== true && userChoice == null) {
      return {
        ok: true,
        status: "DELEGATE_READY",
        pick: null,
        snipedFromUserBoard: false,
        nextTurn: buildTurnInfo(round, index),
        roundCompleted: false,
        isCompleted: false
      };
    }

    const slotOriginalTeamId = draftOrder[index];
    const teamId = getPickOwnerTeamId(context, round, slotOriginalTeamId);
    const team = context.getTeam ? context.getTeam(teamId) : context.kboTeams.find((t) => t.id === teamId);
    const pickInRound = index + 1;
    const overallPick = (round - 1) * draftOrder.length + pickInRound;
    const isUserSlot = teamId === context.userTeamId;

    // 유저 차례인데 선택이 전달되지 않았으면 상태를 변경하지 않고 정지
    if (isUserSlot && userChoice == null) {
      ds.pending = { round, index, picks: roundPicks };
      return {
        ok: true,
        status: "AWAITING_USER",
        pick: null,
        snipedFromUserBoard: false,
        nextTurn: buildTurnInfo(round, index),
        roundCompleted: false,
        isCompleted: false
      };
    }

    const rng = options.rng || createDraftPickRng(context.currentYear || ds.year || 2025, round, overallPick);
    const pool = Array.isArray(context.draftPool) ? context.draftPool : [];
    let chosenProspect = null;
    let selectionMethod = "AI";
    let isPass = false;

    if (!team || !pool.length) {
      isPass = true;
      selectionMethod = isUserSlot ? "USER_PASS" : "EMPTY_POOL";
    } else if (isUserSlot) {
      const recs = getRecommendedPicks(context, team.id, 5, round);
      if (userChoice === "PASS" || (userChoice && userChoice.pass === true)) {
        isPass = true;
        selectionMethod = "USER_PASS";
      } else if (typeof userChoice === "string" && userChoice !== "AUTO") {
        const manualCand = pool.find((p) => p && p.id === userChoice) || null;
        if (manualCand && isProspectDraftEligible(manualCand)) {
          chosenProspect = manualCand;
          selectionMethod = "USER_MANUAL";
        }
      }
      if (!isPass && !chosenProspect) {
        const topRecId = recs[0] && recs[0].playerId;
        chosenProspect = pool.find((p) => p && p.id === topRecId) || pool.find((p) => isProspectDraftEligible(p)) || null;
        selectionMethod = "USER_AUTO";
      }
    } else {
      const needs = analyzeTeamNeeds(team);
      let bestScore = -Infinity;
      for (let pIdx = 0; pIdx < pool.length; pIdx++) {
        const cand = pool[pIdx];
        if (!isProspectDraftEligible(cand)) continue;
        const ev = evaluateProspectForTeam(team, cand, context, round, needs, rng);
        if (ev.totalScore > bestScore) {
          bestScore = ev.totalScore;
          chosenProspect = cand;
        }
      }
    }

    const userBoardIds = Array.isArray(context.draftBoard)
      ? context.draftBoard
      : Array.isArray(context.myDraftBoard)
        ? context.myDraftBoard
        : [];
    const snipedFromUserBoard = Boolean(!isUserSlot && chosenProspect && userBoardIds.includes(chosenProspect.id));

    let pickRecord = null;
    if (isPass || !chosenProspect) {
      pickRecord = {
        overallPick,
        round,
        pickInRound,
        teamId,
        teamName: team ? team.name : teamId,
        passed: true,
        selectionMethod,
        signingBonus: 0
      };
    } else {
      pickRecord = executeSinglePick(context, team, chosenProspect, round, pickInRound, overallPick, selectionMethod);
    }

    roundPicks.push(pickRecord);
    ds.allPicks.push(pickRecord);

    let roundCompleted = false;
    let isCompleted = false;
    let nextTurn = null;
    if (index + 1 < draftOrder.length) {
      ds.pending = { round, index: index + 1, picks: roundPicks };
      nextTurn = buildTurnInfo(round, index + 1);
    } else {
      ds.pending = null;
      if (!ds.completedRounds.includes(round)) ds.completedRounds.push(round);
      roundCompleted = true;
      if (round >= TOTAL_ROUNDS || ds.completedRounds.length >= TOTAL_ROUNDS) {
        ds.isCompleted = true;
        isCompleted = true;
        context._lastDraftCompletedYear = context.currentYear || 2025;
      } else {
        nextTurn = buildTurnInfo(round + 1, 0);
      }
    }

    return {
      ok: true,
      status: isCompleted ? "COMPLETED" : "PICKED",
      pick: pickRecord,
      snipedFromUserBoard,
      nextTurn,
      roundCompleted,
      isCompleted
    };
  }

  /**
   * 라이브 드래프트 워룸용 읽기 전용 스냅샷 (컨텍스트 미변경 · 레거시 세이브 호환)
   */
  function getLiveDraftStatus(context) {
    const ds = context && context.draftState ? context.draftState : null;
    const completedRounds = ds && Array.isArray(ds.completedRounds) ? ds.completedRounds : [];
    const allPicks = ds && Array.isArray(ds.allPicks) ? ds.allPicks.slice() : [];
    const isCompleted = Boolean((ds && ds.isCompleted) || completedRounds.length >= TOTAL_ROUNDS);
    const activePending = ds && ds.pending && Number(ds.pending.round) >= 1 ? ds.pending : null;
    const currentRound = isCompleted
      ? TOTAL_ROUNDS
      : clamp(activePending ? activePending.round : completedRounds.length + 1, 1, TOTAL_ROUNDS);
    const currentIndex = isCompleted ? -1 : activePending ? Number(activePending.index) || 0 : 0;
    const manualRoundsOverride = Boolean(ds && ds.manualRoundsOverride);
    const isDelegateBoundary = Boolean(!isCompleted && currentRound >= DELEGATE_FROM_ROUND && !manualRoundsOverride);

    let order = null;
    if (ds) {
      order =
        currentRound === 1 && Array.isArray(ds.round1Order) && ds.round1Order.length
          ? ds.round1Order
          : Array.isArray(ds.draftOrder) && ds.draftOrder.length
            ? ds.draftOrder
            : null;
    }
    if (!order) {
      order = getDraftOrder(context, { round: currentRound });
    }

    const roundPicksBySlot = new Map();
    for (let i = 0; i < allPicks.length; i++) {
      const pk = allPicks[i];
      if (pk && pk.round === currentRound && pk.pickInRound >= 1) {
        roundPicksBySlot.set(pk.pickInRound, pk);
      }
    }

    const slots = order.map((origId, idx) => {
      const pickInRound = idx + 1;
      const overallPick = (currentRound - 1) * order.length + pickInRound;
      const teamId = getPickOwnerTeamId(context, currentRound, origId);
      const existingPick = roundPicksBySlot.get(pickInRound) || null;
      let state = "UPCOMING";
      if (isCompleted || existingPick) state = "DONE";
      else if (idx === currentIndex) state = "CURRENT";
      return {
        pickInRound,
        overallPick,
        teamId,
        originalTeamId: origId,
        isTradedPick: teamId !== origId,
        isUserSlot: Boolean(context && teamId === context.userTeamId),
        state,
        pick: existingPick
      };
    });

    const curSlot = slots.find((s) => s.state === "CURRENT") || null;
    const currentTurn = curSlot
      ? {
          round: currentRound,
          pickInRound: curSlot.pickInRound,
          overallPick: curSlot.overallPick,
          teamId: curSlot.teamId,
          originalTeamId: curSlot.originalTeamId,
          isTradedPick: curSlot.isTradedPick,
          isUserTurn: curSlot.isUserSlot
        }
      : null;

    return {
      isCompleted,
      currentRound,
      delegateFromRound: DELEGATE_FROM_ROUND,
      manualRoundsOverride,
      isDelegateBoundary,
      slots,
      currentTurn,
      isUserOnTheClock: Boolean(currentTurn && currentTurn.isUserTurn && !isDelegateBoundary),
      allPicks,
      totalPicksMade: allPicks.length
    };
  }

  /**
   * 드래프트 종료 후 미지명 유망주 중 육성선수(신고선수, 계약금 0원 / 연봉 3,000만원) 추가 계약 헬퍼
   */
  function signUndraftedProspect(context, teamId, playerId) {
    const team = context.getTeam ? context.getTeam(teamId) : context.kboTeams.find((t) => t.id === teamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };

    const idx = context.draftPool.findIndex((p) => p.id === playerId);
    if (idx === -1) return { ok: false, reason: "해당 유망주가 드래프트 풀에 없습니다." };

    // [감사3] 미지명 육성 영입도 지명 자격을 따른다 — 고1·2/대1·3(재학생) 무제한 영입 차단(감사6 실측: 잔여 풀 상위 20명 중 14~19명이 비자격)
    const undraftedEligibleCheck = context.draftPool[idx];
    if (!isProspectDraftEligible(undraftedEligibleCheck)) {
      return {
        ok: false,
        reason: `${undraftedEligibleCheck.name} 선수는 올해 영입 대상이 아닙니다 (고3·대2 얼리·대4·독립리그만 계약 가능).`
      };
    }

    const prospect = context.draftPool.splice(idx, 1)[0];
    prospect.teamId = team.id;
    prospect.acquiredVia = { type: "DRAFT", date: context.currentDate || null, fromTeamId: prospect.formerTeamId || null }; // 시즌 회고 리포트용 영입 경로
    prospect.teamSinceYear = context.currentYear || 2025; // 소속 구단 연속 시즌 (프랜차이즈 예외)
    prospect.status = "YUKSEONG";
    prospect.salary = KBO_GM && KBO_GM.getMinSalary ? KBO_GM.getMinSalary(context.currentYear) : 3000;
    prospect.contractYears = 1;
    prospect.faYears = 0;
    prospect.signingBonus = 0;
    prospect.draftInfo = {
      year: context.currentYear || 2026,
      round: "UNDRAFTED",
      pickInRound: null,
      overallPick: null,
      teamId: team.id,
      teamName: team.name
    };

    team.rosterDev.push(prospect);
    if (typeof prospect.updateScoutingReport === "function") {
      prospect.updateScoutingReport(context.scoutLevel || 1, team.id === context.userTeamId);
    }

    return { ok: true, player: prospect };
  }

  /* ── [요청] 육성선수(신고선수) 계약 — 게임 시작부터 연중 상시 영입할 수 있는 지망생 풀.
     고졸 탈락·대졸 미지명·독립리그 지망생을 지명 없이 계약금 0원·연봉 3,000만원으로 육성군에 받는다.
     풀은 연도 기준으로 지연 생성·보충된다(시뮬 rng 시퀀스에 관여하지 않게 UI 진입 시점에만 생성). */
  const DEV_SIGNING_POOL_MIN = 36;
  function ensureDevSigningPool(context, rng = Math.random) {
    if (!context) return [];
    if (!Array.isArray(context.devSigningPool)) context.devSigningPool = [];
    const year = context.currentYear || 2025;
    if (context._devSigningPoolYear === year) return context.devSigningPool;
    context._devSigningPoolYear = year;
    const gen = KBO_GM && typeof KBO_GM.generatePlayer === "function" ? KBO_GM.generatePlayer : null;
    const missing = DEV_SIGNING_POOL_MIN - context.devSigningPool.length;
    if (!gen || missing <= 0) return context.devSigningPool;
    const posKeys = Object.keys((KBO_GM && KBO_GM.POSITIONS) || {});
    const indClubs = ["연천 미라클", "성남 맥파이스", "파주 챌린저스", "고양 위너스", "수원 파인이그스", "포천 몬스터"];
    for (let i = 0; i < missing; i++) {
      const pos = posKeys[i % posKeys.length];
      const r = rng();
      const isInd = r < 0.4;
      const isUniv = !isInd && r < 0.75;
      const origin = isInd ? "IND" : isUniv ? "UNIV" : "HS";
      const p = gen({
        pos,
        status: "DRAFT_POOL", // 미소속 지망생 — 계약 시 YUKSEONG 으로 전환된다
        teamId: null,
        tierMean: isInd ? 54 : isUniv ? 52 : 48,
        tierSpread: 8,
        ageRange: isInd ? [21, 27] : isUniv ? [22, 24] : [18, 19],
        nationality: "KOR",
        origin,
        scoutLevel: context.scoutLevel || 1,
        isOwnTeam: false,
        rng
      });
      if (isInd) p.indClubName = indClubs[Math.floor(rng() * indClubs.length)];
      if (typeof p.updateScoutingReport === "function") p.updateScoutingReport(context.scoutLevel || 1, false);
      context.devSigningPool.push(p);
    }
    return context.devSigningPool;
  }

  /* ── [요청] 고졸 육성선수 영입 제한 신사협정 ──
     대학 야구 공존을 위해 10개 구단이 고졸 지망생 육성선수 영입을 자제하기로 한 합의.
     한 구단이 깨면 나머지 9개 구단이 반발하고, 이후에는 전 구단이 고졸 영입을 할 수 있다. */
  const HS_DEV_AGREEMENT_PROTEST_COUNT = 9;
  const HS_DEV_AGREEMENT_YEAR = 2026; // 대학 야구 공존 합의가 발표된 시즌
  const HS_DEV_METRO_TEAM_IDS = ["LG", "DOO", "KT", "SSG"]; // 수도권 연고 구단

  function ensureHsDevAgreement(context) {
    if (!context) return null;
    if (!context.hsDevAgreement || typeof context.hsDevAgreement !== "object") {
      context.hsDevAgreement = {
        active: true,
        year: HS_DEV_AGREEMENT_YEAR,
        brokenBy: null,
        brokenTeamName: "",
        brokenDate: null,
        headline: ""
      };
    }
    return context.hsDevAgreement;
  }

  /** 협정 파기 — 파기 구단·헤드라인을 남기고 9개 구단 반발 소식을 1회 발행한다 */
  function breakHsDevAgreement(context, teamId) {
    const st = ensureHsDevAgreement(context);
    if (!st) return { ok: false, reason: "컨텍스트가 없습니다." };
    if (!st.active) return { ok: false, reason: st.headline || "이미 신사협정이 깨졌습니다." };
    const team = context.getTeam ? context.getTeam(teamId) : (context.kboTeams || []).find((t) => t.id === teamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };
    st.active = false;
    st.brokenBy = team.id;
    st.brokenTeamName = team.name;
    st.brokenDate = context.currentDate || null;
    st.headline = `[신사협정 파기] ${team.name}, 고졸 육성선수 영입 강행 — 나머지 ${HS_DEV_AGREEMENT_PROTEST_COUNT}개 구단 반발`;
    if (!Array.isArray(context.leagueNews)) context.leagueNews = [];
    context.leagueNews.unshift({ date: st.brokenDate, type: "HS_DEV_AGREEMENT", headline: st.headline, text: st.headline });
    if (context.leagueNews.length > 200) context.leagueNews.length = 200;
    // 협정을 깬 구단이 유저 구단이면 공개 반발로 단장 평판이 하락한다(영입 이득과 별개).
    if (team.id === context.userTeamId && context.gmCareer && Number.isFinite(Number(context.gmCareer.reputation))) {
      context.gmCareer.reputation = clamp(Number(context.gmCareer.reputation) - 3, 0, 100);
    }
    return { ok: true, headline: st.headline, teamId: team.id };
  }

  /** 주간 진행 훅 — 12월 1일이 지나면 수도권 AI 구단이 협정을 깬다(유저 구단 제외, 1회) */
  function processHsDevAgreement(context) {
    const st = ensureHsDevAgreement(context);
    if (!st || !st.active) return null;
    if (String(context.currentDate || "") < `${st.year}-12-01`) return null;
    const teams = Array.isArray(context.kboTeams) ? context.kboTeams : [];
    const candidates = HS_DEV_METRO_TEAM_IDS.filter((id) => id !== context.userTeamId && teams.some((t) => t.id === id));
    const fallback = teams.filter((t) => t.id !== context.userTeamId).map((t) => t.id);
    const teamId = candidates[0] || fallback[0];
    if (!teamId) return null;
    const res = breakHsDevAgreement(context, teamId);
    return res.ok ? { type: "HS_DEV_AGREEMENT", date: st.brokenDate, teamId: res.teamId, message: res.headline } : null;
  }

  /** 지망생 풀에서 육성선수 계약 — 계약금 0원 · 연봉 3,000만원 · 육성군 등록 */
  function signDevPlayer(context, teamId, playerId) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    ensureDevSigningPool(context);
    const pool = context.devSigningPool || [];
    const idx = pool.findIndex((p) => p.id === playerId);
    if (idx === -1) return { ok: false, reason: "해당 지망생이 영입 풀에 없습니다." };
    const team = context.getTeam ? context.getTeam(teamId || context.userTeamId) : null;
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };
    const prospect = pool[idx];
    const agreement = ensureHsDevAgreement(context);
    if (agreement && agreement.active && prospect.origin === "HS") {
      return { ok: false, reason: "10개 구단 신사협정으로 고졸 육성선수 영입이 제한됩니다 — 대졸·독립리그 지망생만 계약할 수 있습니다." };
    }
    pool.splice(idx, 1);
    prospect.teamId = team.id;
    prospect.acquiredVia = { type: "DEV", date: context.currentDate || null, fromTeamId: null };
    prospect.teamSinceYear = context.currentYear || 2025;
    prospect.status = "YUKSEONG";
    prospect.salary = KBO_GM && KBO_GM.getMinSalary ? KBO_GM.getMinSalary(context.currentYear) : 3000;
    prospect.contractYears = 1;
    prospect.faYears = 0;
    prospect.signingBonus = 0;
    prospect.draftInfo = {
      year: context.currentYear || 2025,
      round: "DEV",
      pickInRound: null,
      overallPick: null,
      teamId: team.id,
      teamName: team.name
    };
    team.rosterDev.push(prospect);
    if (typeof prospect.updateScoutingReport === "function") {
      prospect.updateScoutingReport(context.scoutLevel || 1, team.id === context.userTeamId);
    }
    return { ok: true, player: prospect };
  }

  /** 육성선수 풀 자가점검 — 생성·연도 보충·계약(스플라이스·육성군 등록)·차단 규칙 */
  function selfCheckDevSigningPool() {
    const errors = [];
    let seed = 42;
    const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    const team = { id: "T1", rosterDev: [] };
    const ctx = { currentYear: 2025, currentDate: "2025-03-01", userTeamId: "T1", scoutLevel: 2, getTeam: () => team };
    const pool = ensureDevSigningPool(ctx, rng);
    if (pool.length !== DEV_SIGNING_POOL_MIN) errors.push("풀 생성 수가 " + DEV_SIGNING_POOL_MIN + "이 아닙니다 (" + pool.length + ").");
    if (new Set(pool.map((p) => p.id)).size !== pool.length) errors.push("지망생 id 가 중복됩니다.");
    if (pool.some((p) => !p.st || typeof p.getTrueOvr !== "function")) errors.push("플레이어 객체가 아닌 항목이 있습니다.");
    // 신사협정 검증은 고졸이 아닌 지망생으로 계약 경로를 확인한다(고졸 차단은 별도 단위 테스트).
    const target = pool.find((p) => p.origin !== "HS") || pool[0];
    const res = signDevPlayer(ctx, "T1", target.id);
    if (!res.ok || team.rosterDev.length !== 1) errors.push("육성선수 계약이 육성군에 등록되지 않았습니다.");
    const expectedMinSal = KBO_GM && KBO_GM.getMinSalary ? KBO_GM.getMinSalary(ctx.currentYear) : 3000;
    if (res.ok && (target.status !== "YUKSEONG" || target.salary !== expectedMinSal || target.acquiredVia.type !== "DEV")) errors.push("계약 조건(신고선수·최저연봉)이 잘못됐습니다.");
    if (ensureDevSigningPool(ctx, rng).length !== DEV_SIGNING_POOL_MIN - 1) errors.push("같은 해 재진입 시 풀이 보충되었습니다(연 1회 보충이어야).");
    if (signDevPlayer(ctx, "T1", target.id).ok) errors.push("이미 영입한 지망생이 다시 통과했습니다.");
    ctx.currentYear = 2026;
    if (ensureDevSigningPool(ctx, rng).length !== DEV_SIGNING_POOL_MIN) errors.push("새해 풀 보충이 되지 않았습니다.");
    return { ok: errors.length === 0, errors };
  }

  /**
   * 구단별 드래프트 결과 성적표(Grade: S / A / B / C) 및 요약 리포트 생성
   */
  function buildDraftSummaryReport(context) {
    const state = context.draftState || { year: context.currentYear, draftOrder: [], allPicks: [] };
    const allPicks = state.allPicks || [];

    const teamSummaries = {};
    context.kboTeams.forEach((team) => {
      const tPicks = allPicks.filter((p) => p.teamId === team.id && !p.passed);
      const totalBonus = tPicks.reduce((sum, p) => sum + (p.signingBonus || 0), 0);

      // 지명 선수들의 평균 잠재력/능력치로 드래프트 등급 산출
      let avgVal = 70;
      if (tPicks.length > 0) {
        const draftedPlayers = team.getAllPlayers().filter((plr) => tPicks.some((pk) => pk.playerId === plr.id));
        if (draftedPlayers.length > 0) {
          avgVal =
            draftedPlayers.reduce((sum, plr) => sum + plr.getTrueOvr() * 0.45 + (plr.potential || 75) * 0.55, 0) /
            draftedPlayers.length;
        }
      }
      const grade = avgVal >= 76 ? "S" : avgVal >= 72.5 ? "A" : avgVal >= 69 ? "B" : "C";

      teamSummaries[team.id] = {
        teamId: team.id,
        teamName: team.name,
        draftedCount: tPicks.length,
        passedCount: allPicks.filter((p) => p.teamId === team.id && p.passed).length,
        totalSigningBonus: totalBonus,
        remainingBudget: team.budget,
        grade,
        picks: tPicks
      };
    });

    const userTeamSummary = teamSummaries[context.userTeamId] || null;

    return {
      year: state.year,
      draftOrder: state.draftOrder,
      totalPicks: allPicks.filter((p) => !p.passed).length,
      allPicks,
      teamSummaries,
      userTeamSummary
    };
  }

  /**
   * 1~10라운드(총 100픽) 전체 신인 드래프트를 일괄 시뮬레이션
   * @param {GMGameContext} context
   * @param {Function|Object|null} userPickHandler
   *   - 라운드별 수동 지명 콜백 `(context, team, round, pickInRound, recommendations) => playerId | "PASS"`
   *   - 또는 라운드별 매핑 객체 `{ 1: "plr_xxx", 2: "plr_yyy", 10: "PASS" }`
   *   - 생략(null) 시 전 라운드 최적 유망주 자동 지명
   * @param {Object} options
   */
  /* ═══════════════════════════════════════════════════════════════════════
   * 청소년 국가대표 경기 단장 직관 (연 3회)
   * - 대표팀은 실제 최상위 유망주로 구성된다 → 직관한 선수는 잠재력 추정 오차가 크게 줄어든다 (viewedByGM)
   * - 행사일 ±10일 안에만 직관 가능, 한 해 4개 행사 중 3회까지
   * ═══════════════════════════════════════════════════════════════════════ */
  const YOUTH_VIEWING_LIMIT = 3;
  const YOUTH_VIEWING_WINDOW_DAYS = 10;
  const YOUTH_EVENTS = [
    { id: "UNIV_NT", mmdd: "06-14", name: "대학야구 국가대표 선발전", pick: (p) => p.origin === "UNIV", size: 12 },
    { id: "U18_TRIAL", mmdd: "07-19", name: "U-18 청소년 대표팀 평가전", pick: (p) => p.origin === "HS" && (p.gradeYear || 3) >= 3, size: 20 },
    { id: "U18_ASIA", mmdd: "08-30", name: "U-18 아시아 청소년 선수권", pick: (p) => p.origin === "HS" && (p.gradeYear || 3) >= 2, size: 20 },
    { id: "U16_CUP", mmdd: "10-25", name: "U-16 유소년 대표팀 대회", pick: (p) => p.origin === "HS" && (p.gradeYear || 3) <= 2, size: 15 }
  ];

  function dayDiff(a, b) {
    return Math.round((Date.parse(a) - Date.parse(b)) / 86400000);
  }

  function ensureYouthViewingState(context) {
    const year = context.currentYear || 2025;
    if (!context.youthViewing || context.youthViewing.year !== year) {
      context.youthViewing = { year, attended: [], seenPlayerIds: [] };
    }
    return context.youthViewing;
  }

  /** 올해 청소년 대표 행사 목록과 상태 (UPCOMING / OPEN / ATTENDED / MISSED) */
  function getYouthViewingEvents(context) {
    if (!context) return [];
    const st = ensureYouthViewingState(context);
    const year = context.currentYear || 2025;
    const remaining = YOUTH_VIEWING_LIMIT - st.attended.length;
    return YOUTH_EVENTS.map((ev) => {
      const date = `${year}-${ev.mmdd}`;
      const diff = dayDiff(context.currentDate, date);
      let status = "UPCOMING";
      if (st.attended.includes(ev.id)) status = "ATTENDED";
      else if (diff > YOUTH_VIEWING_WINDOW_DAYS) status = "MISSED";
      else if (diff >= -YOUTH_VIEWING_WINDOW_DAYS) status = remaining > 0 ? "OPEN" : "LIMIT_REACHED";
      // [수정·감사6·승인] U16(차세대)은 직관 효과가 다음 시즌 풀 사전 직관으로 이월된다 — 카드에 안내 1줄
      const note = ev.id === "U16_CUP" ? "차세대(고1·2) 대회 — 직관 시 다음 시즌 새 풀 사전 직관으로 이월" : null;
      return { id: ev.id, name: ev.name, date, status, size: ev.size, remaining, note };
    });
  }

  function attendYouthEvent(context, eventId) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const ev = YOUTH_EVENTS.find((e) => e.id === eventId);
    if (!ev) return { ok: false, reason: "알 수 없는 행사입니다." };
    const status = (getYouthViewingEvents(context).find((e) => e.id === eventId) || {}).status;
    if (status !== "OPEN") {
      const msg = {
        ATTENDED: "이미 직관한 행사입니다.",
        MISSED: "행사가 이미 끝났습니다.",
        UPCOMING: `행사일 ${YOUTH_VIEWING_WINDOW_DAYS}일 전부터 직관할 수 있습니다.`,
        LIMIT_REACHED: `올해 직관 가능 횟수(${YOUTH_VIEWING_LIMIT}회)를 모두 사용했습니다.`
      };
      return { ok: false, reason: msg[status] || "지금은 직관할 수 없습니다." };
    }
    const st = ensureYouthViewingState(context);
    // 대표팀은 실제 기량(현재 OVR + 잠재력) 상위 선수로 선발된다
    const roster = (context.draftPool || [])
      .filter(ev.pick)
      .sort((a, b) => b.getTrueOvr() + (b.potential || 70) - (a.getTrueOvr() + (a.potential || 70)))
      .slice(0, ev.size);
    roster.forEach((p) => {
      p.viewedByGM = true;
      if (!st.seenPlayerIds.includes(p.id)) st.seenPlayerIds.push(p.id);
    });
    st.attended.push(ev.id);
    // [수정·감사6·승인] U16(고1·2 차세대) 직관은 다음 시즌 풀 사전 직관으로 이월 — 연말 풀 재생성(gm-spring-camp)이
    //  같은 규모의 상위 고1·2에 viewedByGM 을 자동 적용한다. (기존: 풀 전면 재생성으로 직관 효과가 무음 소멸, 한도만 소모)
    if (ev.id === "U16_CUP") st.preViewNextPoolSize = ev.size;
    const setup = KBO_GM && KBO_GM.Setup;
    const seen = roster.map((p) => {
      const pp = setup && setup.getPerceivedPotential ? setup.getPerceivedPotential(context, p) : null;
      return { playerId: p.id, name: p.name, pos: p.pos, origin: p.origin, gradeYear: p.gradeYear, potentialLow: pp ? pp.low : null, potentialHigh: pp ? pp.high : null };
    });
    return {
      ok: true,
      event: { id: ev.id, name: ev.name },
      seen,
      remaining: YOUTH_VIEWING_LIMIT - st.attended.length,
      summary: `[단장 직관] ${ev.name} — 대표 선수 ${seen.length}명의 잠재력을 직접 확인했습니다. (올해 남은 직관 ${YOUTH_VIEWING_LIMIT - st.attended.length}회)${
        ev.id === "U16_CUP" ? " 다음 시즌 새 풀의 차세대 유망주 사전 직관으로 이어집니다." : ""
      }`
    };
  }

  /**
   * 단장 직접 지명 라운드(1~3R)에서 앞 순번 구단들의 지명을 먼저 진행하고 단장 차례에서 멈춘다.
   * 반환: { round, picksBefore } — 이미 멈춰 있으면 그대로 반환
   */
  function prepareUserDraftTurn(context) {
    if (!context || !context.draftState) return null;
    const st = context.draftState;
    const nextRound = st.completedRounds.length + 1;
    if (nextRound >= DELEGATE_FROM_ROUND || nextRound > TOTAL_ROUNDS) return null;
    if (st.pending && st.pending.round === nextRound) return { round: nextRound, picksBefore: st.pending.picks };
    const res = runDraftRound(context, nextRound, null, { stopBeforeUser: true });
    return res && res.paused ? { round: nextRound, picksBefore: res.picks } : null;
  }

  /** 단장 직접 지명(1~3R)이 끝나면 남은 라운드를 스카우트팀이 일괄 위임 지명 */
  function runDelegatedRounds(context, options = {}) {
    if (!context || !context.draftState) return [];
    const results = [];
    while (context.draftState.completedRounds.length < TOTAL_ROUNDS) {
      const nextRound = context.draftState.completedRounds.length + 1;
      if (nextRound < DELEGATE_FROM_ROUND) break;
      results.push(runDraftRound(context, nextRound, null, options));
    }
    return results;
  }

  function runFullDraft(context, userPickHandler = null, options = {}) {
    // [버그 수정] 같은 연도의 진행 중 세션은 리셋하지 않고 이어받는다 — 단장이 직접 지명한 라운드·기록이 보존된다.
    //   (기존: 호출 때마다 initDraftSession 이 completedRounds·allPicks 를 지워, 마무리 위임이 겹치면 중복 지명·기록 소실)
    const sameYearSession =
      context.draftState && Number(context.draftState.year) === Number(context.currentYear || context.draftState.year);
    if (!sameYearSession) initDraftSession(context, options);

    // 이미 완료된 라운드는 다시 돌리지 않는다 — 부분 진행 후 마무리(위임·마감 백스톱)가 겹쳐도 중복 지명이 없게.
    const done = new Set(Array.isArray(context.draftState.completedRounds) ? context.draftState.completedRounds : []);
    const roundResults = [];
    for (let r = 1; r <= TOTAL_ROUNDS; r++) {
      if (done.has(r)) continue;
      const roundRes = runDraftRound(context, r, userPickHandler, options);
      roundResults.push(roundRes);
    }

    const summary = buildDraftSummaryReport(context);
    return {
      ...summary,
      completedRounds: context.draftState ? context.draftState.completedRounds : roundResults.map((r) => r.round),
      roundResults
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 정성 스카우팅 리포트 & 핵심 타겟 워크아웃 (Scouting v2)
   * ═══════════════════════════════════════════════════════════════════════ */
  const WORKOUT_LIMIT_PER_YEAR = 5;
  const PITCHER_STAT_LABELS = { control: "제구", stuff: "구위", velo: "구속", stamina: "체력", movement: "무브먼트" };
  const BATTER_STAT_LABELS = { contact: "컨택", power: "파워", speed: "주력", defense: "수비", eye: "선구안" };

  function hashStringUint(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  /** 유망주 정성 스카우팅 프로필 (순수 함수 — 상태 변경·난수 호출 없음) */
  function getProspectScoutProfile(prospect, context) {
    if (!prospect) return null;
    const trueOvr = typeof prospect.getTrueOvr === "function" ? prospect.getTrueOvr() : (Number(prospect.ovr) || 60);
    const workoutDone = Boolean(prospect.workoutDoneYear && (!context || prospect.workoutDoneYear === context.currentYear));
    const progress = clamp(Number(prospect.scoutProgress) || 0, 0, 100);
    const stage = workoutDone || progress >= 80 ? "DEEP" : progress >= 50 ? "MID" : "BASIC";

    const headroom = (prospect.potential || trueOvr) - trueOvr;
    const archetype = stage === "BASIC"
      ? null
      : headroom >= 16
        ? { code: "RAW_UPSIDE", label: "원석 · 고천장" }
        : headroom <= 7
          ? { code: "PRO_READY", label: "즉시전력형" }
          : { code: "BALANCED", label: "균형 성장형" };

    let strength = null;
    let weakness = null;
    if (stage !== "BASIC" && prospect.st) {
      const labelMap = prospect.type === "pitcher" ? PITCHER_STAT_LABELS : BATTER_STAT_LABELS;
      const entries = Object.keys(labelMap)
        .filter((k) => prospect.st[k] != null && Number.isFinite(Number(prospect.st[k])))
        .map((k) => ({ key: k, label: labelMap[k], val: Number(prospect.st[k]) }));
      if (entries.length > 0) {
        let best = entries[0];
        let worst = entries[0];
        for (let i = 1; i < entries.length; i++) {
          if (entries[i].val > best.val) best = entries[i];
          if (entries[i].val < worst.val) worst = entries[i];
        }
        strength = { key: best.key, label: best.label, text: `${best.label} 강점` };
        weakness = { key: worst.key, label: worst.label, text: `${worst.label} 보완 필요` };
      }
    }

    const traitsLocked = stage !== "DEEP";
    const traits = [];
    if (!traitsLocked) {
      if (prospect.iron === true) {
        traits.push({ code: "IRON", label: "철완 · 내구 우수", note: "35세 이후 노쇠가 크게 느립니다." });
      }
      if (prospect.lateBloom === true) {
        traits.push({ code: "LATE_BLOOM", label: "대기만성형", note: "초반 성장 속도는 느리나 중반 이후 폭발력이 큽니다." });
      }
    }

    const truePot = clamp(Math.round(prospect.potential || 75), 50, 108);
    const half = workoutDone ? 1 : progress >= 90 ? 2 : progress >= 80 ? 3 : progress >= 50 ? 6 : 10;
    const exact = workoutDone || progress >= 90;
    const maxBias = Math.floor(half / 2);
    const bias = exact || maxBias <= 0 ? 0 : (hashStringUint(String(prospect.id || "")) % (maxBias * 2 + 1)) - maxBias;
    const center = clamp(truePot + bias, 50, 108);
    const potentialRange = { low: clamp(center - half, 50, 108), high: clamp(center + half, 50, 108), exact };

    let opinion = null;
    if (stage === "DEEP") {
      const lowControl = prospect.type === "pitcher" && (prospect.st && prospect.st.control != null ? prospect.st.control : 60) < 52;
      const isSplit = headroom >= 18 || lowControl || Boolean(prospect.lateBloom);
      if (isSplit) {
        const bull = headroom >= 18
          ? "천장이 높아 상위 라운드 승부수로 손색없다는 고평가 의견."
          : lowControl
            ? "구위와 잠재력이 뛰어나 제구만 잡히면 주축감이 된다는 의견."
            : "후반 폭발력이 커 장기 육성 시 핵심 전력이 될 것이라는 의견.";
        const bear = lowControl
          ? "제구 기복이 커 1군 안착까지 시간이 오래 걸릴 수 있다는 신중론."
          : prospect.lateBloom
            ? "초반 성장 정체 구간이 길어 인내심이 필요하다는 신중론."
            : "현재 완성도와 천장 사이 격차가 커 육성 리스크가 크다는 신중론.";
        opinion = { split: true, label: "스카우트 의견 충돌", bull, bear };
      } else {
        const bull = archetype && archetype.code === "PRO_READY"
          ? "완성도가 안정적이라 빠른 1군 전력화가 가능하다는 공통 평가."
          : "기량과 성장 곡선이 균형 잡혀 무난한 전력 보강이라는 공통 평가.";
        opinion = { split: false, label: "스카우트팀 일치", bull, bear: null };
      }
    }

    return { stage, progress, workoutDone, archetype, strength, weakness, traits, traitsLocked, potentialRange, opinion };
  }

  /** 올해 핵심 타겟 워크아웃 사용 현황 조회 (컨텍스트를 변경하지 않는다) */
  function getWorkoutStatus(context) {
    const year = (context && context.currentYear) || 2025;
    const raw =
      context && context.draftWorkouts && context.draftWorkouts.year === year && Array.isArray(context.draftWorkouts.playerIds)
        ? context.draftWorkouts.playerIds
        : [];
    const playerIds = raw.slice();
    const used = playerIds.length;
    return { year, used, limit: WORKOUT_LIMIT_PER_YEAR, remaining: Math.max(0, WORKOUT_LIMIT_PER_YEAR - used), playerIds };
  }

  /** 핵심 타겟 워크아웃 실행 (연 5회 한도, 정보 공개 정밀화 전용) */
  function runProspectWorkout(context, playerId) {
    if (!context || !Array.isArray(context.draftPool)) {
      return { ok: false, reason: "드래프트 풀을 찾을 수 없습니다." };
    }
    const p = context.draftPool.find((x) => x && x.id === playerId);
    if (!p) return { ok: false, reason: "해당 유망주가 드래프트 풀에 없습니다." };
    if (!isProspectDraftEligible(p)) {
      return { ok: false, reason: "올해 드래프트 대상 유망주만 워크아웃할 수 있습니다." };
    }

    const year = context.currentYear || 2025;
    if (!context.draftWorkouts || context.draftWorkouts.year !== year || !Array.isArray(context.draftWorkouts.playerIds)) {
      context.draftWorkouts = { year, playerIds: [] };
    }
    const playerIds = context.draftWorkouts.playerIds;
    if (playerIds.includes(p.id)) {
      return { ok: false, reason: "이미 올해 워크아웃을 완료한 유망주입니다." };
    }
    if (playerIds.length >= WORKOUT_LIMIT_PER_YEAR) {
      return { ok: false, reason: "올해 워크아웃 한도(5명)를 모두 사용했습니다." };
    }

    playerIds.push(p.id);
    p.workoutDoneYear = year;
    p.scoutProgress = Math.max(Number(p.scoutProgress) || 0, 92);
    delete p.needsRecheck;
    p.scoutedAt = context.currentDate || null;
    if (typeof p.updateScoutingReport === "function") p.updateScoutingReport(context.scoutLevel || 1, false);
    if (p.scoutError) {
      p.scoutError.isExact = true;
      p.scoutError.scoutProgress = p.scoutProgress;
    }

    return {
      ok: true,
      player: p,
      profile: getProspectScoutProfile(p, context),
      remaining: WORKOUT_LIMIT_PER_YEAR - playerIds.length
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 나만의 드래프트 보드 (Scouting v2 — 유저 구단 전용, 최대 20명)
   * ═══════════════════════════════════════════════════════════════════════ */
  const DRAFT_BOARD_MAX = 20;

  /** 나만의 드래프트 보드 조회 (유효·자격 유망주만 순서대로 반환, 컨텍스트 미변경) */
  function getDraftBoard(context) {
    const ids = Array.isArray(context && context.draftBoard) ? context.draftBoard : [];
    const pool = Array.isArray(context && context.draftPool) ? context.draftPool : [];
    if (!ids.length || !pool.length) return [];
    const byId = new Map();
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      if (p && p.id) byId.set(p.id, p);
    }
    const seen = new Set();
    const list = [];
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      if (seen.has(id)) continue;
      seen.add(id);
      const p = byId.get(id);
      if (p && isProspectDraftEligible(p)) list.push(p);
    }
    return list;
  }

  /** 드래프트 보드 추가/제거 토글 (최대 20명, 올해 자격자 한정) */
  function toggleDraftBoard(context, playerId) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    if (!Array.isArray(context.draftBoard)) context.draftBoard = [];
    if (context.draftBoard.includes(playerId)) {
      context.draftBoard = context.draftBoard.filter((id) => id !== playerId);
      return { ok: true, added: false, boardIds: context.draftBoard.slice() };
    }
    const pool = Array.isArray(context.draftPool) ? context.draftPool : [];
    const alive = new Set();
    context.draftBoard = context.draftBoard.filter((id) => {
      if (alive.has(id)) return false;
      const cand = pool.find((x) => x && x.id === id);
      if (cand && isProspectDraftEligible(cand)) {
        alive.add(id);
        return true;
      }
      return false;
    });
    const p = pool.find((x) => x && x.id === playerId);
    if (!p) return { ok: false, reason: "해당 유망주가 드래프트 풀에 없습니다." };
    if (!isProspectDraftEligible(p)) {
      return { ok: false, reason: "올해 드래프트 대상 유망주만 보드에 담을 수 있습니다." };
    }
    if (context.draftBoard.length >= DRAFT_BOARD_MAX) {
      return { ok: false, reason: "드래프트 보드는 최대 20명까지 담을 수 있습니다." };
    }
    context.draftBoard.push(p.id);
    return { ok: true, added: true, boardIds: context.draftBoard.slice() };
  }

  /** 드래프트 보드 내 순서 이동 (delta < 0: 위, delta >= 0: 아래) */
  function moveDraftBoard(context, playerId, delta) {
    if (!context || !Array.isArray(context.draftBoard)) return { ok: false, boardIds: [] };
    const idx = context.draftBoard.indexOf(playerId);
    if (idx === -1) return { ok: false, boardIds: context.draftBoard.slice() };
    const nextIdx = clamp(idx + (delta < 0 ? -1 : 1), 0, context.draftBoard.length - 1);
    if (idx !== nextIdx) {
      const tmp = context.draftBoard[idx];
      context.draftBoard[idx] = context.draftBoard[nextIdx];
      context.draftBoard[nextIdx] = tmp;
    }
    return { ok: true, boardIds: context.draftBoard.slice() };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 당일 소진 예측 & 스틸/리치 가치 태그 (Scouting v2 — 순수 읽기/계산)
   * ═══════════════════════════════════════════════════════════════════════ */
  /** 내 픽 차례 전 해당 유망주 소진 위험도 예측 (컨텍스트·AI 로직 불변) */
  function estimatePickAvailability(context, playerId, roundNumber = 1) {
    if (!context) {
      return { status: "NO_PICK", label: "이번 라운드 지명권 없음", picksBeforeUser: 0, threats: [] };
    }
    const round = clamp(Number(roundNumber) || 1, 1, TOTAL_ROUNDS);
    const stateOrder = context.draftState
      ? (round === 1 && Array.isArray(context.draftState.round1Order)
          ? context.draftState.round1Order
          : context.draftState.draftOrder)
      : null;
    const baseOrder = Array.isArray(stateOrder) ? stateOrder : getDraftOrder(context, { round });
    const owners = baseOrder.map((origId) => getPickOwnerTeamId(context, round, origId));
    const pending =
      context.draftState && context.draftState.pending && context.draftState.pending.round === round
        ? context.draftState.pending
        : null;
    const startIdx = pending ? pending.index : 0;
    const userIdx = owners.findIndex((tid, idx) => idx >= startIdx && tid === context.userTeamId);

    if (userIdx === -1) {
      return { status: "NO_PICK", label: "이번 라운드 지명권 없음", picksBeforeUser: 0, threats: [] };
    }
    if (userIdx === startIdx) {
      return { status: "ON_CLOCK", label: "지금 지명 가능", picksBeforeUser: 0, threats: [] };
    }

    const picksBeforeUser = userIdx - startIdx;
    const recsCache = new Map();
    const top2Threats = [];
    const top3Threats = [];
    for (let i = startIdx; i < userIdx; i++) {
      const ownerId = owners[i];
      let recs = recsCache.get(ownerId);
      if (!recs) {
        recs = getRecommendedPicks(context, ownerId, 5, round);
        recsCache.set(ownerId, recs);
      }
      const rank = recs.findIndex((r) => r.playerId === playerId);
      if (rank < 0 || rank > 2) continue;
      const teamName = getTeamShortName(context, ownerId);
      if (rank <= 1 && !top2Threats.includes(teamName)) top2Threats.push(teamName);
      if (!top3Threats.includes(teamName)) top3Threats.push(teamName);
    }

    if (top2Threats.length >= 1) {
      return { status: "LIKELY_GONE", label: "소진 유력", picksBeforeUser, threats: top2Threats.slice(0, 2) };
    }
    if (top3Threats.length >= 1) {
      return { status: "CONTESTED", label: "경합 주의", picksBeforeUser, threats: top3Threats.slice(0, 2) };
    }
    return { status: "SAFE", label: "잔류 유력", picksBeforeUser, threats: [] };
  }

  /** 예상 순위(draftProjection.rank) 대비 지명 순번 스틸/적정/리치 판정 */
  function getDraftValueTag(prospect, overallPick) {
    const projRank = Number(prospect && prospect.draftProjection && prospect.draftProjection.rank) || null;
    const pick = Number(overallPick) || null;
    if (!projRank || !pick) return null;
    const diff = pick - projRank;
    if (diff >= 6) return { code: "STEAL", label: "스틸", diff };
    if (diff <= -8) return { code: "REACH", label: "리치", diff };
    return { code: "FAIR", label: "적정", diff };
  }

  return {
    TOTAL_ROUNDS,
    DELEGATE_FROM_ROUND,
    DRAFT_POLICY_OPTIONS,
    getDraftPolicy,
    setDraftPolicy,
    YOUTH_VIEWING_LIMIT,
    YOUTH_VIEWING_WINDOW_DAYS,
    getYouthViewingEvents,
    attendYouthEvent,
    WORKOUT_LIMIT_PER_YEAR,
    getProspectScoutProfile,
    getWorkoutStatus,
    runProspectWorkout,
    DRAFT_BOARD_MAX,
    getDraftBoard,
    toggleDraftBoard,
    moveDraftBoard,
    estimatePickAvailability,
    getDraftValueTag,
    ROUND_BONUS_TABLE,
    runDelegatedRounds,
    prepareUserDraftTurn,
    getDraftOrder,
    getTeamShortName,
    getPickOwnerTeamId,
    calculateSigningBonus,
    analyzeTeamNeeds,
    evaluateProspectForTeam,
    getRecommendedPicks,
    isProspectDraftEligible,
    initDraftSession,
    runDraftRound,
    stepSingleDraftPick,
    getLiveDraftStatus,
    runFullDraft,
    signUndraftedProspect,
    // [요청] 육성선수(신고선수) 상시 영입 — 지망생 풀
    ensureDevSigningPool,
    signDevPlayer,
    selfCheckDevSigningPool,
    // [요청] 고졸 육성선수 영입 제한 신사협정
    ensureHsDevAgreement,
    breakHsDevAgreement,
    processHsDevAgreement,
    HS_DEV_AGREEMENT_PROTEST_COUNT,
    DEV_SIGNING_POOL_MIN,
    buildDraftSummaryReport
  };
});

