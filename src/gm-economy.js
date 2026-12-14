/**
 * KBO 단장 모드 (v1.0) — 구단 재정 & 난이도 모듈 (KBO_GM.Economy)
 * 의존 모듈:
 *   - Step 1-1: gm-schema.js (Team.getAvailableBudget, GMGameContext)
 * 재정 모델 (단위: 만원, 10,000 = 1억원):
 *   - team.budget 은 '금년 운영 예산 봉투'이며, 연봉총액(payroll)이 이 봉투를 차지한다.
 *     여유 예산 = budget - payroll. 모든 재량 지출(FA 계약금·시설·현금 트레이드 등)은 여유 예산 안에서만 가능.
 *   - 새 시즌 예산 = 모기업 지원금(리그 평균 연봉 × 직전 순위 '역순' 배율) + 이월금(전 시즌 장부 마감 시점의 여유 예산, 상·하한 적용)
 *     - 스토브리그(장부 마감 이후)에 지출한 계약금·양도금 등 현금성 지출은 이월금에서 차감한다.
 *   - 정규시즌 매주: 자체 수입(입장·중계·상품) - 운영비(2군·육성군·프런트) 정산
 *   - 여유 예산이 마이너스(적자)인 상태로 주간 정산을 맞으면 유저 구단은 구단주 신임도가 깎인다.
 *   - 난이도(쉬움/보통/어려움)는 유저 구단에만 적용된다. AI 9개 구단은 항상 '보통' 규칙을 따른다.
 * 실행 환경: Client-Side Standalone (window.KBO_GM.Economy) & Node/CommonJS 호환
 */

(function (root, factory) {
  const economyModule = factory(root.KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM));
  if (typeof globalThis !== "undefined") {
    globalThis.KBO_GM = Object.assign(globalThis.KBO_GM || {}, { Economy: economyModule });
  }
  if (typeof window !== "undefined") {
    window.KBO_GM = Object.assign(window.KBO_GM || {}, { Economy: economyModule });
  }
  if (typeof module === "object" && module.exports) {
    module.exports = economyModule;
  }
})(typeof globalThis !== "undefined" ? globalThis : typeof self !== "undefined" ? self : this, function (KBO_GM) {
  "use strict";

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const round100 = (v) => Math.round(v / 100) * 100;

  /* ═══════════════════════════════════════════════════════════════════════
   * 1. 난이도 프리셋
   *    - subsidyAdj      : 모기업 지원금 가감 (만원)
   *    - initialBudgetAdj: 2025 부임 시 초기 예산 가감 (만원)
   *    - revenueMul      : 정규시즌 주간 자체 수입 배율
   *    - ownerProbAdj    : 구단주 증액 요청 승인 확률 가감 (%p)
   *    - deficitTrustPenalty: 적자 상태 주간 정산 시 구단주 신임도 감소폭
   *    - carryCap        : 흑자 이월 상한 (만원)
   * ═══════════════════════════════════════════════════════════════════════ */
  const DIFFICULTY_PRESETS = {
    EASY: {
      key: "EASY",
      label: "쉬움",
      desc: "모기업 지원 넉넉 · 적자에 관대 · 증액 요청 잘 통과",
      subsidyAdj: 375000,
      initialBudgetAdj: 250000,
      revenueMul: 1.25,
      ownerProbAdj: 15,
      deficitTrustPenalty: 0,
      carryCap: 1000000
    },
    NORMAL: {
      key: "NORMAL",
      label: "보통",
      desc: "상위권 유지에 구단주 추가 지원이 필요한 수준",
      subsidyAdj: 0,
      initialBudgetAdj: 0,
      revenueMul: 1.0,
      ownerProbAdj: 0,
      deficitTrustPenalty: 1,
      carryCap: 500000
    },
    HARD: {
      key: "HARD",
      label: "어려움",
      desc: "지원금 삭감 · 수입 감소 · 적자 시 신임도 급락",
      subsidyAdj: -250000,
      initialBudgetAdj: -200000,
      revenueMul: 0.8,
      ownerProbAdj: -12,
      deficitTrustPenalty: 2,
      carryCap: 250000
    }
  };

  // 모기업 지원금 = 리그 평균 연봉총액 × 순위별 배율 (직전 정규시즌 역순 지급)
  //   1위 ×1.46 → 10위 ×2.08 (순위당 +0.0694, 연봉·예산 스케일 보정 + 장기 흑자 누적 carryCap 수렴 완화)
  const SUBSIDY_MULT_TOP = 1.05 * ((KBO_GM.BUDGET_SCALE || 2.5) / (KBO_GM.SALARY_SCALE || 1.8));
  const SUBSIDY_MULT_STEP = 0.05 * ((KBO_GM.BUDGET_SCALE || 2.5) / (KBO_GM.SALARY_SCALE || 1.8));
  const SUBSIDY_FLOOR = 1500000; // 리그 평균 산출이 불가할 때의 하한 (150억 = 60억 × 2.5)
  // 적자 이월 하한: -75억 (= -30억 × 2.5; 그 이상의 결손은 모기업이 보전)
  const MAX_DEFICIT_CARRY = -750000;
  // 주간 정산 (정규시즌) [PDF 조사 반영: 실제 수익·비용 구조]
  const WEEKLY_REVENUE_BASE = 6500;
  const WEEKLY_REVENUE_PER_FAN = 55;
  const WEEKLY_REVENUE_PER_WIN = 375;
  const WEEKLY_OPERATING_COST = 8250;
  // [PDF 조사 반영] 구단 수익·비용 실측 (단위: 만원/시즌, 티켓단가 원)
  // [2026-12-14 구장 조사 반영] 수용인원 — 잠실 23,750(개보수 후) · 사직 23,200 · 수원 18,700(2026 기준)
  //  대전 볼파크 17,000(2025 개장, 2028-03 증축 후 20,000 목표) · 고척 16,000·NC 22,000(공식 표기, 좌석 표 18,128 혼재)
  const STADIUM_CAPACITY = { KIA: 20500, SAM: 24000, LG: 23750, DOO: 23750, KT: 18700, SSG: 23000, LOT: 23200, HAN: 17000, NC: 22000, KIW: 16000 };
  /* [티빙 조사 반영] KBO 미디어 중계권 (docs/research/reports/KBO 티빙 중계권 배분 조사.md)
     - KBOP 집합 계약 · 10개 구단 완전 균등 배분. 성적·관중과 무관한 확정 고정 수입.
     - 2024~2026: 지상파 54억 + 뉴미디어(티빙) 45억 = 구단당 99억/년 (3년 계약)
     - 2027~2031: 티빙 5년 재계약(리그 뉴미디어 900억/년) → 구단당 144억/년 (+45.5%)
     - 이후 5년 주기 재계약마다 +45억 (조사 범위 밖 외삽 — 새 계약 자료가 오면 이 표만 교체)
     - 지급: 연 4회 분할(3·6·9·11월 25일) — 분기 유동성 공급, 11월 말 회차는 스토브리그 자금 */
  const MEDIA_RIGHTS_BASE = 990000;
  const MEDIA_RIGHTS_RENEWED = 1440000;
  const MEDIA_RIGHTS_RENEWAL_STEP = 450000;
  const MEDIA_INSTALLMENT_DATES = ["03-25", "06-25", "09-25", "11-25"];
  function getMediaRightsPerTeam(year) {
    const y = Number(year) || 2025;
    if (y <= 2026) return MEDIA_RIGHTS_BASE;
    return MEDIA_RIGHTS_RENEWED + Math.floor((y - 2027) / 5) * MEDIA_RIGHTS_RENEWAL_STEP; // 2027~31=144억, 2032~36=189억 …
  }
  function isMediaRightsRenewalYear(year) {
    const y = Number(year) || 2025;
    return y >= 2027 && (y - 2027) % 5 === 0;
  }
  const MD_SEASON = 450000;          // (레거시 기준선 참고용) 기존 고정 MD·광고 45억 → 아래 동적 마케팅으로 대체
  const BASE_AD_SEASON = 120000;     // 기본 구장 펜스·전광판 광고 연 12억 (24주 분할)

  // [스폰서·유니폼 마케팅] 2024~2026 KBO 실측 반영:
  //   어센틱(마킹 포함) 15.9만 원 · 레플리카(마킹 포함) 11.1만 원 → 혼합 평균 13.5만 원
  //   위탁 판매 순수익률 15% · 구단 직영 스토어(3억 투자) 28% · 선수 마킹 로열티 5%
  const UNIFORM_CONFIG = {
    authenticMarkingPrice: 15.9,
    replicaMarkingPrice: 11.1,
    avgPrice: 11.5,                  // [2026-12 유니폼 매출 현실화] 레플리카 중심 판매 믹스 — 실현 단가 약 9.2만원
                                     //  (KIA 2024 12만 장·110억 실측)과 어센틱 혼합 중간값
    consignmentRate: 0.15,
    directRate: 0.28,
    royaltyRate: 0.05,
    directUpgradeCost: 30000,        // 직영 스토어 전환 투자비 3억
    maxSpecialsPerSeason: 2,
    baseWeeklyUnits: 2290,           // 평년 기준 주당 ~2,290장 (24주 ≈ 5.5만 장)
    maxWeeklyUnits: 8000             // 주당 상한 — 역대 최고 기록(삼성 2024 12만 장)급 상한 (시즌 최대 ~15만 장)
  };

  const SPONSOR_OFFERS = {
    STABLE: {
      key: "STABLE",
      label: "안정형 메인 스폰서",
      sector: "대기업 · 금융",
      fixedSeason: 200000,           // 고정 20억 (24주 분할)
      psBonus: 20000,                // 가을야구 +2억
      ksBonus: 0,
      popBonus: 0,
      desc: "고정 계약금 최상(연 20억) · 가을야구 진출 시 +2억"
    },
    PERFORMANCE: {
      key: "PERFORMANCE",
      label: "성적 연동형 스폰서",
      sector: "글로벌 · IT",
      fixedSeason: 140000,           // 고정 14억
      psBonus: 80000,                // 가을야구 +8억
      ksBonus: 150000,               // 한국시리즈 우승 추가 +15억
      popBonus: 0,
      desc: "연 14억 기본 · 가을야구 +8억 · 한국시리즈 우승 시 추가 +15억"
    },
    POPULARITY: {
      key: "POPULARITY",
      label: "흥행 연동형 스폰서",
      sector: "유통 · 식음료",
      fixedSeason: 150000,           // 고정 15억
      psBonus: 0,
      ksBonus: 0,
      popBonus: 100000,              // 유니폼 8만장 또는 홈 관중 90만명 달성 시 +10억
      targetUnits: 80000,
      targetAttendance: 900000,
      desc: "연 15억 기본 · 유니폼 8만 장 또는 홈 관중 90만 명 돌파 시 +10억"
    }
  };

  const SPECIAL_UNIFORMS = {
    COLLAB: {
      key: "COLLAB",
      label: "캐릭터 컬래버 에디션",
      cost: 20000,                   // 제작비 2억
      weeks: 8,
      boost: 0.30,
      fanBonus: 2.0,
      starFocus: false,
      desc: "8주간 유니폼 판매량 +30% · 즉시 팬심 +2.0"
    },
    HERITAGE: {
      key: "HERITAGE",
      label: "연고지 헤리티지 에디션",
      cost: 12000,                   // 제작비 1.2억
      weeks: 8,
      boost: 0.18,
      fanBonus: 1.5,
      starFocus: false,
      desc: "8주간 유니폼 판매량 +18% · 즉시 팬심 +1.5"
    },
    STAR_MILESTONE: {
      key: "STAR_MILESTONE",
      label: "슈퍼스타 기념 에디션",
      cost: 15000,                   // 제작비 1.5억
      weeks: 6,
      boost: 0.35,
      fanBonus: 1.5,
      starFocus: true,
      desc: "6주간 판매량 +35% · 팀 1위 스타 마킹 집중 · 즉시 팬심 +1.5"
    }
  };
  const TICKET_PRICE = 14000;        // 평균 티켓 단가(원) — 표준 정책 기준값

  // [§3-14] 구장 운영 정책(티켓 3단계): 가격·관중·팬심의 상태 트레이드오프.
  //  고가(프리미엄)는 지금 수입을 가져가고 팬심이 서서히 깎이며, 저가(할인)는 수입을 낮추고 팬심을 쌓는다.
  const TICKET_POLICY = {
    budget:  { key: "budget",  label: "할인",     price: 11200, occAdj: 0.04,  fanAdj: 0.15 },
    normal:  { key: "normal",  label: "표준",     price: TICKET_PRICE, occAdj: 0, fanAdj: 0 },
    premium: { key: "premium", label: "프리미엄", price: 17500, occAdj: -0.05, fanAdj: -0.35 }
  };
  const HOME_GAMES_PER_WEEK = 3;     // 주 6경기 중 홈 3경기
  const OPERATING_SEASON = 3060000;  // 2군·육성·코칭·구장·R&D·원정·선수단 활동비 등 ≈ 306억 (장기 흑자 편향 완화)
  // [수정·3b] 정규시즌 실주수 24주(144경기÷6) — 기존 26으로 나누면 연 운영비 286억 중 본전산 264억만 청구되고
  //  MD 45억 중 41.5억만 들어와 구단 전원에 시즌당 ≈+18.5억이 일방적으로 남았다(감사8 실측: 정산 24회 고정).
  const WEEKS_REGULAR = 24;          // 정규시즌 주수 = 정산 주수(isRegularSeasonEnd 24주차와 일치)
  const FORECAST_CAMP_STANDARD = 22000;   // 스프링캠프 표준(오키나와 2.2억 · 국내 0.5억~미국 3.5억)
  const FORECAST_DRAFT_MIDPOINT = 105000; // 신인 드래프트 1~10R 계약금 합계 중위 추정(약 10.5억)
  // 예산 수치 안전 범위 (적자 허용) [×2.5]
  const BUDGET_MIN = -7500000;
  const BUDGET_MAX = 10000000;

  function getDifficulty(context) {
    const key = (context && context.difficulty) || "NORMAL";
    return DIFFICULTY_PRESETS[key] || DIFFICULTY_PRESETS.NORMAL;
  }

  function presetForTeam(context, team) {
    if (context && team && team.id === context.userTeamId) return getDifficulty(context);
    return DIFFICULTY_PRESETS.NORMAL;
  }

  function availableBudget(team) {
    if (!team) return 0;
    return typeof team.getAvailableBudget === "function"
      ? team.getAvailableBudget()
      : (team.budget || 0) - (typeof team.getTotalPayroll === "function" ? team.getTotalPayroll() : 0);
  }

  /** 여유 예산(연봉총액 제외) 안에서 cost 만큼 지출 가능한지 */
  function canAfford(team, cost) {
    return availableBudget(team) - (Number(cost) || 0) >= 0;
  }

  function ensureFinance(team, year) {
    if (!team) return null;
    if (!team.finance || typeof team.finance !== "object" || team.finance.year !== year) {
      team.finance = {
        year,
        subsidy: 0,
        subsidyRank: null,
        carryover: 0,
        seasonRevenue: 0,
        seasonOperatingCost: 0,
        deficitWeeks: 0,
        booksClosed: false,
        closingAvailable: null,
        closingBudget: null
      };
    }
    return team.finance;
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 1-B. 스폰서 · 유니폼 마케팅 상태 초기화 및 운영 API
   *   - 구세이브 호환: team.marketing 이 없으면 ensureMarketing 이 자동 생성
   *   - 직영 스토어(directStore)는 시즌이 바뀌어도 영구 유지
   * ═══════════════════════════════════════════════════════════════════════ */
  function ensureMarketing(team, year) {
    const y = Number(year) || 2025;
    const prev = team.marketing && typeof team.marketing === "object" ? team.marketing : null;
    if (!prev || prev.year !== y) {
      team.marketing = {
        year: y,
        directStore: Boolean(prev && prev.directStore),
        sponsorKey: "STABLE",
        sponsorLocked: false,
        sponsorBonusSettled: false,
        sponsorBonusPaid: 0,
        seasonUnits: 0,
        seasonGross: 0,
        seasonNet: 0,
        seasonRoyalty: 0,
        seasonAttendance: 0,
        seasonSponsorFixed: 0,
        seasonBaseAd: 0,
        specialLaunches: [],
        activeBoosts: [],
        playerSales: {},
        lastWeek: null
      };
    }
    if (!SPONSOR_OFFERS[team.marketing.sponsorKey]) team.marketing.sponsorKey = "STABLE";
    if (!Array.isArray(team.marketing.specialLaunches)) team.marketing.specialLaunches = [];
    if (!Array.isArray(team.marketing.activeBoosts)) team.marketing.activeBoosts = [];
    if (!team.marketing.playerSales || typeof team.marketing.playerSales !== "object") team.marketing.playerSales = {};
    return team.marketing;
  }

  /** 팬심(fanRatio 0~100) 기반 유니폼 판매 배율 — 팬심이 올라갈수록 구매력이 뚜렷하게 확대된다 */
  function computeFanUniformMultiplier(fanRatio) {
    const f = clamp(Number(fanRatio ?? 55), 0, 100);
    // [2026-12 유니폼 매출 현실화] 곡선 완만화 — 실제 구단별 유니폼 판매 격차는 상하위 2~3배
    //  (삼성 2024 12만 장 vs 하위 2~4만 장). 이전 곡선(0.45~2.05×)은 팬심 극단화를 4배 격차로 증폭했다.
    // 팬심 25 → 0.76× · 55(기준) → 1.00× · 75 → 1.16× · 100 → 1.65×
    return clamp(0.55 + (f / 55) * 0.45 + Math.max(0, f - 65) * 0.010, 0.55, 1.65);
  }

  function selectSponsor(context, team, sponsorKey) {
    if (!context || !team) return { ok: false, message: "구단 정보가 없습니다." };
    const offer = SPONSOR_OFFERS[sponsorKey];
    if (!offer) return { ok: false, message: "유효하지 않은 스폰서 유형입니다." };
    const mkt = ensureMarketing(team, context.currentYear || 2025);
    if (mkt.sponsorLocked) {
      return { ok: false, message: "이미 이번 시즌 메인 스폰서 계약이 체결되어 있습니다." };
    }
    if ((context.currentWeek || 0) > 4) {
      return { ok: false, message: "정규시즌 4주차 이후에는 메인 스폰서를 변경할 수 없습니다." };
    }
    mkt.sponsorKey = offer.key;
    mkt.sponsorLocked = true;
    return { ok: true, offer, message: `'${offer.label}'(${offer.sector})과 시즌 메인 스폰서 계약을 체결했습니다.` };
  }

  function upgradeDirectStore(context, team) {
    if (!context || !team) return { ok: false, message: "구단 정보가 없습니다." };
    const mkt = ensureMarketing(team, context.currentYear || 2025);
    if (mkt.directStore) return { ok: false, message: "이미 구단 직영 스토어를 운영 중입니다." };
    const cost = UNIFORM_CONFIG.directUpgradeCost;
    if (!canAfford(team, cost)) {
      return { ok: false, message: `여유 예산이 부족합니다. (필요: ${(cost / 10000).toFixed(1)}억 원)` };
    }
    team.budget = clamp(Math.round((team.budget || 0) - cost), BUDGET_MIN, BUDGET_MAX);
    mkt.directStore = true;
    return {
      ok: true,
      cost,
      message: "구단 직영 스토어를 개장했습니다! 이제 유니폼 구단 순수익률이 15% → 28%로 영구 상승합니다."
    };
  }

  function launchSpecialUniform(context, team, specialKey) {
    if (!context || !team) return { ok: false, message: "구단 정보가 없습니다." };
    const spec = SPECIAL_UNIFORMS[specialKey];
    if (!spec) return { ok: false, message: "유효하지 않은 스페셜 유니폼 유형입니다." };
    const mkt = ensureMarketing(team, context.currentYear || 2025);
    if (mkt.specialLaunches.length >= UNIFORM_CONFIG.maxSpecialsPerSeason) {
      return { ok: false, message: `스페셜·컬래버 유니폼은 시즌 최대 ${UNIFORM_CONFIG.maxSpecialsPerSeason}회까지 출시할 수 있습니다.` };
    }
    if (mkt.activeBoosts.some((b) => b && b.key === spec.key)) {
      return { ok: false, message: `'${spec.label}' 행사가 이미 진행 중입니다.` };
    }
    if (!canAfford(team, spec.cost)) {
      return { ok: false, message: `제작비 여유 예산이 부족합니다. (필요: ${(spec.cost / 10000).toFixed(1)}억 원)` };
    }
    team.budget = clamp(Math.round((team.budget || 0) - spec.cost), BUDGET_MIN, BUDGET_MAX);
    team.fanRatio = clamp((team.fanRatio || 55) + spec.fanBonus, 0, 100);
    mkt.specialLaunches.push({ key: spec.key, label: spec.label, week: context.currentWeek || 0, date: context.currentDate || null });
    mkt.activeBoosts.push({
      key: spec.key,
      label: spec.label,
      boost: spec.boost,
      starFocus: Boolean(spec.starFocus),
      weeksLeft: spec.weeks
    });
    return {
      ok: true,
      spec,
      message: `'${spec.label}' 출시! ${spec.weeks}주간 유니폼 판매량 +${Math.round(spec.boost * 100)}% · 팬심 +${spec.fanBonus}`
    };
  }

  function playerUniformWeight(p, year) {
    if (!p) return 1;
    const ovr = typeof p.getTrueOvr === "function" ? Number(p.getTrueOvr()) || 65 : Number(p.ovr) || 65;
    let w = Math.max(1, Math.pow(Math.max(1, ovr - 62), 1.65));
    const age = Number(p.age) || 28;
    if (age <= 25 && ovr >= 76) w *= 1.35;
    else if (age <= 23 && ovr >= 72) w *= 1.15;
    const st = p.stats || {};
    if (p.type === "pitcher") {
      if ((Number(st.w) || 0) >= 10) w *= 1.22;
      else if ((Number(st.sv) || 0) >= 20) w *= 1.18;
      if (Number(st.era) > 0 && Number(st.era) <= 3.0) w *= 1.12;
    } else {
      if ((Number(st.hr) || 0) >= 20) w *= 1.22;
      if ((Number(st.ops) || 0) >= 0.90) w *= 1.18;
    }
    if (Number(p.acquiredYear) === Number(year)) w *= 1.20;
    return w;
  }

  /** [영구결번·명예의 전당] 구단 프레스티지 보너스 조회 (gm-legacy.js 미로드 시 0 폴백) */
  function readClubPrestige(context, team) {
    const leg = (typeof globalThis !== "undefined" && globalThis.KBO_GM && globalThis.KBO_GM.Legacy) || null;
    if (leg && typeof leg.getClubPrestigeBonus === "function") {
      return leg.getClubPrestigeBonus(context, team);
    }
    return { retiredCount: 0, hofCount: 0, uniformBonus: 0, attBonus: 0, fanFloorBonus: 0, activeBoost: null };
  }

  function settleWeeklyMarketing(context, team, year, metrics) {
    const mkt = ensureMarketing(team, year);
    const offer = SPONSOR_OFFERS[mkt.sponsorKey] || SPONSOR_OFFERS.STABLE;
    const prestige = readClubPrestige(context, team);

    // 1) 팬심 기반 판매 배율 (사용자 요청: 팬심이 올라갈수록 더 많이 구매)
    const fanMul = computeFanUniformMultiplier(team.fanRatio);

    // 2) 성적·순위·폼·관중·스타 파워 배율
    const rank = metrics.rank || 5;
    const rankMul = rank === 1 ? 1.18 : rank <= 3 ? 1.10 : rank <= 5 ? 1.02 : rank <= 7 ? 0.96 : 0.90;
    const formMul = 1 + clamp((metrics.form - 0.5) * 0.28, -0.12, 0.16);
    const occMul = clamp(0.82 + (metrics.occupancy || 0.55) * 0.36, 0.84, 1.20);
    const roster = Array.isArray(team.roster1G) ? team.roster1G : [];
    const stars85 = roster.filter((p) => typeof p.getTrueOvr === "function" && p.getTrueOvr() >= 85).length;
    const youngStars = roster.filter((p) => (Number(p.age) || 30) <= 25 && typeof p.getTrueOvr === "function" && p.getTrueOvr() >= 78).length;
    const starMul = 1 + Math.min(stars85, 4) * 0.055 + Math.min(youngStars, 3) * 0.035;

    // 3) 활성 스페셜·컬래버 유니폼 부스트 + 레전드 프레스티지·은퇴식 부스트 합산
    const activeBoosts = mkt.activeBoosts.filter((b) => b && (Number(b.weeksLeft) || 0) > 0);
    const specialBoostSum = activeBoosts.reduce((s, b) => s + (Number(b.boost) || 0), 0);
    const hasStarFocus = activeBoosts.some((b) => b.starFocus);
    const specialMul = 1 + specialBoostSum;
    const legacyMul = 1 + (prestige.uniformBonus || 0) + (prestige.activeBoost ? Number(prestige.activeBoost.uniformBoost) || 0 : 0);

    const uniformUnits = clamp(
      Math.round(UNIFORM_CONFIG.baseWeeklyUnits * fanMul * rankMul * formMul * occMul * starMul * specialMul * legacyMul),
      400,
      UNIFORM_CONFIG.maxWeeklyUnits
    );
    const uniformGross = Math.round(uniformUnits * UNIFORM_CONFIG.avgPrice); // 만원
    const marginRate = mkt.directStore ? UNIFORM_CONFIG.directRate : UNIFORM_CONFIG.consignmentRate;
    const uniformNet = Math.round(uniformGross * marginRate);
    const uniformRoyalty = Math.round(uniformGross * UNIFORM_CONFIG.royaltyRate);

    // 4) 선수별 유니폼 판매 배분 (1군 로스터 인기 가중치 기반)
    if (roster.length > 0 && uniformUnits > 0) {
      const scored = roster.map((p) => ({ p, w: playerUniformWeight(p, year) }));
      scored.sort((a, b) => b.w - a.w);
      if (hasStarFocus && scored[0]) scored[0].w *= 1.25;
      const totalW = scored.reduce((s, x) => s + x.w, 0) || 1;
      let assigned = 0;
      scored.forEach((item, idx) => {
        const p = item.p;
        const pid = String(p.id || p.name || idx);
        const u = idx === scored.length - 1 ? Math.max(0, uniformUnits - assigned) : Math.round((uniformUnits * item.w) / totalW);
        assigned += u;
        if (u <= 0) return;
        const rev = Math.round(u * UNIFORM_CONFIG.avgPrice);
        const roy = Math.round(rev * UNIFORM_CONFIG.royaltyRate);
        const prev = mkt.playerSales[pid] || {
          id: pid,
          name: p.name || pid,
          pos: p.pos || "-",
          ovr: typeof p.getTrueOvr === "function" ? Math.round(p.getTrueOvr()) : Number(p.ovr) || 0,
          units: 0,
          revenueManwon: 0,
          royaltyManwon: 0
        };
        prev.name = p.name || prev.name;
        prev.pos = p.pos || prev.pos;
        prev.ovr = typeof p.getTrueOvr === "function" ? Math.round(p.getTrueOvr()) : prev.ovr;
        prev.units += u;
        prev.revenueManwon += rev;
        prev.royaltyManwon += roy;
        mkt.playerSales[pid] = prev;
      });
    }

    // 5) 활성 부스트 잔여 주차 차감
    mkt.activeBoosts = activeBoosts
      .map((b) => ({ ...b, weeksLeft: (Number(b.weeksLeft) || 1) - 1 }))
      .filter((b) => b.weeksLeft > 0);

    // 6) 기본 구장 광고 + 메인 스폰서 고정 주간금
    const weeklyBaseAd = Math.round(BASE_AD_SEASON / WEEKS_REGULAR);
    const weeklySponsorFixed = Math.round(offer.fixedSeason / WEEKS_REGULAR);
    const marketingRaw = weeklyBaseAd + weeklySponsorFixed + uniformNet;

    mkt.seasonUnits += uniformUnits;
    mkt.seasonGross += uniformGross;
    mkt.seasonNet += uniformNet;
    mkt.seasonRoyalty += uniformRoyalty;
    mkt.seasonAttendance += metrics.attendance || 0;
    mkt.seasonSponsorFixed += weeklySponsorFixed;
    mkt.seasonBaseAd += weeklyBaseAd;
    mkt.lastWeek = {
      uniformUnits,
      uniformGross,
      uniformNet,
      uniformRoyalty,
      fanMul: +fanMul.toFixed(2),
      sponsorFixed: weeklySponsorFixed,
      baseAd: weeklyBaseAd
    };

    return {
      marketingRaw,
      uniformUnits,
      uniformGross,
      uniformNet,
      uniformRoyalty,
      sponsorFixed: weeklySponsorFixed,
      baseAd: weeklyBaseAd,
      fanMul: +fanMul.toFixed(2)
    };
  }

  function settleSeasonSponsorBonus(context, team, year, seasonOutcome) {
    const mkt = ensureMarketing(team, year);
    if (mkt.sponsorBonusSettled) return 0;
    const offer = SPONSOR_OFFERS[mkt.sponsorKey] || SPONSOR_OFFERS.STABLE;
    const psIds = seasonOutcome && Array.isArray(seasonOutcome.postseasonIds) ? seasonOutcome.postseasonIds : null;
    let inPs = false;
    let isChamp = false;
    if (psIds) {
      inPs = psIds.includes(team.id);
      isChamp = seasonOutcome.championTeamId === team.id;
    } else {
      const psRec = (Array.isArray(context.postseasonHistory) ? context.postseasonHistory : []).find((h) => h && Number(h.year) === Number(year));
      if (psRec) {
        inPs = Array.isArray(psRec.seeds) && psRec.seeds.some((s) => s && s.teamId === team.id);
        isChamp = psRec.championTeamId === team.id;
      } else {
        const stRow = (Array.isArray(context.standings) ? context.standings : []).find((r) => r && r.teamId === team.id);
        inPs = Boolean(stRow && Number(stRow.rank) <= 5);
      }
    }
    let bonus = 0;
    if (inPs && offer.psBonus) bonus += offer.psBonus;
    if (isChamp && offer.ksBonus) bonus += offer.ksBonus;
    if (offer.popBonus && (mkt.seasonUnits >= (offer.targetUnits || 80000) || mkt.seasonAttendance >= (offer.targetAttendance || 900000))) {
      bonus += offer.popBonus;
    }
    mkt.sponsorBonusSettled = true;
    mkt.sponsorBonusPaid = bonus;
    if (bonus > 0) {
      const fin = ensureFinance(team, year);
      team.budget = clamp(Math.round((team.budget || 0) + bonus), BUDGET_MIN, BUDGET_MAX);
      fin.seasonRevenue += bonus;
    }
    return bonus;
  }

  function getUniformSalesRanking(team, limit = 5) {
    if (!team || !team.marketing || !team.marketing.playerSales) return [];
    const entries = Object.values(team.marketing.playerSales).filter((e) => e && (Number(e.units) || 0) > 0);
    const total = entries.reduce((s, e) => s + (Number(e.units) || 0), 0) || 1;
    return entries
      .slice()
      .sort((a, b) => (Number(b.units) || 0) - (Number(a.units) || 0))
      .slice(0, Math.max(1, Number(limit) || 5))
      .map((e, idx) => ({
        rank: idx + 1,
        id: e.id,
        name: e.name,
        pos: e.pos,
        ovr: e.ovr,
        units: Number(e.units) || 0,
        sharePct: +(((Number(e.units) || 0) / total) * 100).toFixed(1),
        revenueManwon: Number(e.revenueManwon) || 0,
        royaltyManwon: Number(e.royaltyManwon) || 0
      }));
  }

  function getMarketingSummary(context, team) {
    if (!team) return null;
    const year = (context && context.currentYear) || 2025;
    const mkt = ensureMarketing(team, year);
    const offer = SPONSOR_OFFERS[mkt.sponsorKey] || SPONSOR_OFFERS.STABLE;
    return {
      year,
      directStore: mkt.directStore,
      marginRate: mkt.directStore ? UNIFORM_CONFIG.directRate : UNIFORM_CONFIG.consignmentRate,
      fanMul: +computeFanUniformMultiplier(team.fanRatio).toFixed(2),
      sponsor: offer,
      sponsorLocked: mkt.sponsorLocked,
      canChangeSponsor: !mkt.sponsorLocked && ((context && context.currentWeek) || 0) <= 4,
      sponsorBonusPaid: mkt.sponsorBonusPaid,
      seasonUnits: mkt.seasonUnits,
      seasonGross: mkt.seasonGross,
      seasonNet: mkt.seasonNet,
      seasonRoyalty: mkt.seasonRoyalty,
      seasonAttendance: mkt.seasonAttendance,
      seasonSponsorFixed: mkt.seasonSponsorFixed,
      seasonBaseAd: mkt.seasonBaseAd,
      specialLaunches: mkt.specialLaunches.slice(),
      specialRemaining: Math.max(0, UNIFORM_CONFIG.maxSpecialsPerSeason - mkt.specialLaunches.length),
      activeBoosts: mkt.activeBoosts.slice(),
      lastWeek: mkt.lastWeek,
      topPlayers: getUniformSalesRanking(team, 5)
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 2. 난이도 초기화 (새 단장 부임 시 1회)
   * ═══════════════════════════════════════════════════════════════════════ */
  function initDifficulty(context, difficultyKey) {
    if (!context) return null;
    const key = DIFFICULTY_PRESETS[difficultyKey] ? difficultyKey : "NORMAL";
    context.difficulty = key;
    const preset = DIFFICULTY_PRESETS[key];
    const userTeam = typeof context.getUserTeam === "function" ? context.getUserTeam() : null;
    if (userTeam && !context._difficultyBudgetApplied) {
      userTeam.budget = clamp(round100((userTeam.budget || 3000000) + preset.initialBudgetAdj), BUDGET_MIN, BUDGET_MAX);
      context._difficultyBudgetApplied = true;
    }
    // 부임 첫해(2025)는 2024 순위 역순 초기 배정 예산이 곧 모기업 지원금이다.
    (context.kboTeams || []).forEach((team) => {
      const fin = ensureFinance(team, context.currentYear || 2025);
      if (!fin.subsidy) {
        fin.subsidy = team.budget;
        fin.subsidyRank = team.rank2024 || null;
      }
    });
    return preset;
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 3. 모기업 지원금 (직전 정규시즌 순위 역순)
   * ═══════════════════════════════════════════════════════════════════════ */
  function getLeagueAveragePayroll(context) {
    const teams = (context && context.kboTeams) || [];
    if (!teams.length) return SUBSIDY_FLOOR;
    const total = teams.reduce((s, t) => s + (typeof t.getTotalPayroll === "function" ? t.getTotalPayroll() : 0), 0);
    return Math.max(SUBSIDY_FLOOR / SUBSIDY_MULT_TOP, total / teams.length);
  }

  function computeSeasonSubsidy(context, team, prevRank) {
    const rank = clamp(Number(prevRank) || 5, 1, 10);
    const preset = presetForTeam(context, team);
    const mult = SUBSIDY_MULT_TOP + (rank - 1) * SUBSIDY_MULT_STEP;
    return round100(getLeagueAveragePayroll(context) * mult + preset.subsidyAdj);
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 4. 정규시즌 주간 재정 정산 (simulateKBOWeek 에서 구단별 호출)
   * ═══════════════════════════════════════════════════════════════════════ */
  function settleWeeklyFinance(context, team, weeklyDelta) {
    if (!context || !team) return null;
    const year = context.currentYear || 2025;
    const fin = ensureFinance(team, year);
    const preset = presetForTeam(context, team);
    const wins = (weeklyDelta && weeklyDelta.w) || 0;

    // [PDF 조사 반영] 실제 수익: 중계권(고정) + MD + 입장수입(구장 수용인원 × 관중률 × 티켓단가 × 홈경기)
    //   관중률 = 기본 + 팬심 + 최근 승수, 월별 가중치(4~5월 1.00 / 6월 0.92 / 7~8월 0.85 / 9~10월 1.15) 적용
    // [§3-14] 구장 운영 체감: 시설(구장 증설 → 수용인원·관중 만족) · 티켓 정책(가격↔관중·팬심) ·
    //   1군 스타(OVR 85+) 동원 효과가 입장수입에 직접 반영된다.
    const extApi = (typeof globalThis !== "undefined" && globalThis.KBO_GM && globalThis.KBO_GM.Extensions) || null;
    const facEff = extApi && typeof extApi.getTeamFacilityEffects === "function" ? extApi.getTeamFacilityEffects(team) : null;
    const policy = TICKET_POLICY[team.ticketPolicy] || TICKET_POLICY.normal;
    const cap = Math.round((STADIUM_CAPACITY[team.id] || 20000) * ((facEff && facEff.stadiumCapacityMul) || 1));
    const month = Number(String(context.currentDate || "").slice(5, 7)) || 5;
    const monthW = month <= 5 ? 1.0 : month === 6 ? 0.92 : month <= 8 ? 0.85 : 1.15;
    const stars85 = (team.roster1G || []).filter((p) => typeof p.getTrueOvr === "function" && p.getTrueOvr() >= 85).length;
    const occAdj = policy.occAdj + ((facEff && facEff.stadiumOccupancyBonus) || 0) + Math.min(stars85, 5) * 0.008;
    // [논문 반영 2-B] 최근 폼(연승·연패) — (폼−0.5)×0.06 (8승2패 ≈ +1.8%p). 구세이브(윈도우 없음)는 무영향.
    const recent = Array.isArray(team._recentResults) ? team._recentResults : null;
    const form = recent && recent.length ? recent.reduce((s, v) => s + v, 0) / recent.length : 0.5;
    const formAdj = recent ? (form - 0.5) * 0.06 : 0;
    // [요청] 성적 → 직관 → 수입: 시즌 승률·순위를 관중률에 직접 반영한다(상위권·고승률일수록 직관↑ → 입장수입↑).
    //   소표본 완충: 40경기 미만은 승률 편차를 (경기수/40)만큼 축소해 초반 급변을 막는다.
    const sRec = team.record || {};
    const decisions = (sRec.w || 0) + (sRec.l || 0);
    const seasonWinPct = decisions > 0 ? (sRec.w || 0) / decisions : 0.5;
    const winPctShrink = Math.min(1, decisions / 40);
    const seasonAdj = (seasonWinPct - 0.5) * 0.20 * winPctShrink; // 승률 6할 → +2%p · 7할 → +4%p (표본 충분 시)
    const stRow = (Array.isArray(context.standings) ? context.standings : []).find((r) => r && r.teamId === team.id);
    const rank = stRow ? Number(stRow.rank) || 5 : 5; // 직전 주 순위표 기준(주 단위 지연 허용)
    const rankAdj = rank <= 1 ? 0.03 : rank <= 3 ? 0.02 : rank <= 5 ? 0.01 : rank <= 7 ? 0 : -0.015; // 상위권 동원 · 하위권 이탈
    const prestige = readClubPrestige(context, team);
    const prestigeAttBonus = (prestige.attBonus || 0) + (prestige.activeBoost ? Number(prestige.activeBoost.attBonus) || 0 : 0);
    const perfAdj = seasonAdj + rankAdj;
    const occupancy = clamp((0.30 + (team.fanRatio || 55) / 100 * 0.45 + wins * 0.02 + occAdj + formAdj + perfAdj + prestigeAttBonus) * monthW, 0.10, 1.0);
    const attendance = Math.round(cap * occupancy * HOME_GAMES_PER_WEEK);
    const gate = Math.round((attendance * policy.price) / 10000);
    // 티켓 정책의 팬심 압력(주간): 프리미엄 -0.35 · 할인 +0.15 — 평균 회귀(weekly-sim)와 함께 장기 트레이드오프를 만든다
    if (policy.fanAdj) team.fanRatio = clamp((team.fanRatio || 55) + policy.fanAdj, 0, 100);
    // [영구결번·명예의 전당] 프레스티지 구단 충성 팬 하한선 보호 (0-프레스티지 구단은 미개입)
    if (prestige.fanFloorBonus > 0) {
      team.fanRatio = Math.max(Number(team.fanRatio) || 0, 25 + prestige.fanFloorBonus);
    }
    // [스폰서·유니폼 마케팅] 기존 고정 MD(45억) → 기본 구장 광고(12억) + 메인 스폰서 + 팬심·스타 연동 유니폼 순수익
    const mktRes = settleWeeklyMarketing(context, team, year, { attendance, occupancy, rank, form });
    // [영구결번·명예의 전당] 은퇴식 단기 부스트 주간 차감
    if (team.honorBoost && (Number(team.honorBoost.weeksLeft) || 0) > 0) {
      team.honorBoost.weeksLeft -= 1;
      if (team.honorBoost.weeksLeft <= 0) team.honorBoost = null;
    }
    const marketingRevenue = Math.round(mktRes.marketingRaw * preset.revenueMul);
    const stadiumPremium = (facEff && Number(facEff.premiumWeeklyRevenue)) || 0;
    // [티빙 조사 반영] 중계권은 4회 분할 입금(payMediaRightsInstallment)으로 분리 — 주간 수입은 마케팅·입장만.
    //   현금 흐름: 분기 입금이 분기 운영비를 받치고, 사이 주간은 예산 완충으로 버티는 구조(조사 권고).
    const revenue =
      marketingRevenue +
      gate +
      stadiumPremium +
      // [조사 반영] 저연봉(6,500만원 미만) 1군 등록 선수 보전액: (6,500만 − 연봉) ÷ 300 × 등록일수(주 7일)
      (team.roster1G || []).reduce((s, p) => {
        const sal = Number(p.salary) || 0;
        return sal < 6500 ? s + Math.round(((6500 - sal) / 300) * 7) : s;
      }, 0);
    const cost = Math.round(OPERATING_SEASON / WEEKS_REGULAR);
    const net = revenue - cost;
    team.budget = clamp(Math.round((team.budget || 0) + net), BUDGET_MIN, BUDGET_MAX);
    fin.seasonRevenue += revenue;
    fin.seasonOperatingCost += cost;
    fin.lastWeek = {
      attendance,
      gate,
      stadiumPremium,
      net,
      policy: policy.key,
      policyLabel: policy.label,
      capacity: cap,
      occupancy,
      form: recent ? +form.toFixed(2) : null,
      season: +seasonWinPct.toFixed(3),
      rank,
      perfAdj: +perfAdj.toFixed(4),
      marketingRevenue,
      uniformUnits: mktRes.uniformUnits,
      uniformNet: mktRes.uniformNet
    }; // [§3-14] 재정 요약 노출용 + [논문 반영] 폼 + [요청] 성적(승률·순위) 보정 + [마케팅] 주간 유니폼 실적
    // [§design 3개월-4 재정 스파크라인] 사용자 구단의 주간 시계열(≤20주) — lastWeek 은 매주 덮어써서 이력이 없다.
    // 구세이브 호환: fin.weekly 가 없으면 여기서 처음 만든다.
    if (team.id === context.userTeamId) {
      if (!Array.isArray(fin.weekly)) fin.weekly = [];
      fin.weekly.push({ week: context.currentWeek || 0, date: context.currentDate || null, attendance, gate, net });
      // [복잡도·감사6] 표시(스파크라인)가 12주뿐이므로 저장도 12주로 — ponytail: 13주+ 통계를 만들면 이 상수를 되돌릴 것
      if (fin.weekly.length > 12) fin.weekly.splice(0, fin.weekly.length - 12);
    }

    let trustPenalty = 0;
    if (availableBudget(team) < 0) {
      fin.deficitWeeks += 1;
      if (team.id === context.userTeamId && preset.deficitTrustPenalty > 0) {
        trustPenalty = preset.deficitTrustPenalty;
        team.ownerTrust = clamp((team.ownerTrust ?? 60) - trustPenalty, 0, 100);
      }
    }

    const audit = context._auditMetrics;
    if (audit) {
      audit.economyWeeklySettledCount = (audit.economyWeeklySettledCount || 0) + 1;
      if (trustPenalty > 0) audit.economyDeficitPenaltyCount = (audit.economyDeficitPenaltyCount || 0) + 1;
    }
    return {
      revenue,
      cost,
      net,
      trustPenalty,
      attendance,
      gate,
      stadiumPremium,
      policy: policy.key,
      marketingRevenue,
      uniformUnits: mktRes.uniformUnits,
      uniformGross: mktRes.uniformGross,
      uniformNet: mktRes.uniformNet,
      uniformRoyalty: mktRes.uniformRoyalty,
      sponsorFixed: mktRes.sponsorFixed
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 4-B. [티빙 조사 반영] 미디어 중계권 분할 입금 (3·6·9·11월 25일)
   *   - 10개 구단 전액 균등 지급(유저 난이도 배율만 적용) · 성적·관중 무관 확정 수입
   *   - fin.seasonRevenue 에 누적(연말 결산·재정 장부에 그대로 잡힘) + fin.mediaPaid 로 수령 추적
   * ═══════════════════════════════════════════════════════════════════════ */
  function payMediaRightsInstallment(context, mmdd) {
    if (!context || !Array.isArray(context.kboTeams)) return null;
    const year = context.currentYear || 2025;
    const round = MEDIA_INSTALLMENT_DATES.indexOf(mmdd) + 1;
    if (round <= 0) return null;
    // [수정·감사8] 회차·날짜 키 중복 차단 — 세이브 로드·갱신 등으로 같은 날짜 2회 호출 시 2배 입금(실측 247,500×2)
    if (!Array.isArray(context._mediaPaidKeys)) context._mediaPaidKeys = [];
    const paidKey = `${year}-${mmdd}`;
    if (context._mediaPaidKeys.indexOf(paidKey) >= 0) return null;
    const installment = Math.round(getMediaRightsPerTeam(year) / MEDIA_INSTALLMENT_DATES.length);
    let userPaid = 0;
    context.kboTeams.forEach((team) => {
      const preset = presetForTeam(context, team);
      const paid = Math.round(installment * preset.revenueMul);
      team.budget = clamp(Math.round((team.budget || 0) + paid), BUDGET_MIN, BUDGET_MAX);
      const fin = ensureFinance(team, year);
      fin.seasonRevenue += paid;
      fin.mediaPaid = (Number(fin.mediaPaid) || 0) + paid;
      if (team.id === context.userTeamId) userPaid = paid;
    });
    context._mediaPaidKeys.push(paidKey);
    const audit = context._auditMetrics;
    if (audit) audit.economyMediaPaidCount = (audit.economyMediaPaidCount || 0) + 1;
    return { year, round, totalRounds: MEDIA_INSTALLMENT_DATES.length, perTeam: installment, userPaid };
  }

  /** 다음 중계권 입금일(현재 날짜 기준, 연도 넘김 포함) — 재정 장부 표시용 */
  function nextMediaInstallmentDate(currentDate) {
    const d = String(currentDate || "");
    const y = Number(d.slice(0, 4)) || 2025;
    const mmdd = d.slice(5, 10);
    for (let i = 0; i < MEDIA_INSTALLMENT_DATES.length; i++) {
      if (mmdd <= MEDIA_INSTALLMENT_DATES[i]) return `${y}-${MEDIA_INSTALLMENT_DATES[i]}`;
    }
    return `${y + 1}-${MEDIA_INSTALLMENT_DATES[0]}`;
  }

  /** [티빙 조사] 중계권 모델 자가점검 — 계약 구간 금액·분할 정수성·재계약 연도·다음 입금일 */
  function selfCheckMediaRights() {
    const errors = [];
    if (getMediaRightsPerTeam(2025) !== 990000 || getMediaRightsPerTeam(2026) !== 990000) errors.push("2024~2026 구단당 99억이 아닙니다.");
    if (getMediaRightsPerTeam(2027) !== 1440000 || getMediaRightsPerTeam(2031) !== 1440000) errors.push("2027~2031 구단당 144억이 아닙니다.");
    if (getMediaRightsPerTeam(2032) !== 1890000) errors.push("2032 재계약(+45억) 반영이 잘못됐습니다.");
    if (isMediaRightsRenewalYear(2026) || !isMediaRightsRenewalYear(2027) || isMediaRightsRenewalYear(2030) || !isMediaRightsRenewalYear(2032)) errors.push("재계약 연도 판정이 잘못됐습니다.");
    [2025, 2027, 2032].forEach((y) => {
      const per = getMediaRightsPerTeam(y);
      if ((per / 4) !== Math.round(per / 4)) errors.push(y + "년 분할이 정수로 나뉘지 않습니다.");
    });
    if (nextMediaInstallmentDate("2025-01-10") !== "2025-03-25") errors.push("다음 입금일(1월)이 잘못됐습니다.");
    if (nextMediaInstallmentDate("2025-03-25") !== "2025-03-25") errors.push("입금 당일 판정이 잘못됐습니다.");
    if (nextMediaInstallmentDate("2025-11-26") !== "2026-03-25") errors.push("연말 넘김 입금일이 잘못됐습니다.");
    return { ok: errors.length === 0, errors };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 5. 시즌 장부 마감 (포스트시즌 종료 후 11월 초, 스토브리그 개장 전)
   *    - 이 시점의 여유 예산이 차기 시즌 이월금의 기준이 된다.
   * ═══════════════════════════════════════════════════════════════════════ */
  function closeSeasonBooks(context, seasonOutcome) {
    if (!context || !Array.isArray(context.kboTeams)) return null;
    const year = context.currentYear || 2025;
    const closed = [];
    context.kboTeams.forEach((team) => {
      const fin = ensureFinance(team, year);
      if (fin.booksClosed) return;
      // 장부 마감 직전 메인 스폰서 성적·흥행 결산 보너스 정산 (이월금 계산에 자연스럽게 반영)
      const sponsorBonus = settleSeasonSponsorBonus(context, team, year, seasonOutcome);
      fin.booksClosed = true;
      fin.closingAvailable = availableBudget(team);
      fin.closingBudget = team.budget;
      closed.push({ teamId: team.id, closingAvailable: fin.closingAvailable, sponsorBonus });
    });
    return { year, closed };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 6. 새 시즌 예산 책정 (setupOwnerExpectations 에서 구단별 호출)
   *    새 예산 = 모기업 지원금(역순) + 이월금
   *    이월금 = clamp(마감 여유 예산 - 마감 이후 현금성 지출, -75억, 난이도별 상한)
   * ═══════════════════════════════════════════════════════════════════════ */
  function computeNewSeasonBudget(context, team, prevRank) {
    const preset = presetForTeam(context, team);
    const prevYear = (context.currentYear || 2026) - 1;
    const prevFin = team.finance && team.finance.year === prevYear ? team.finance : null;

    let baseCarry;
    let stoveCashSpend = 0;
    if (prevFin && prevFin.booksClosed) {
      baseCarry = prevFin.closingAvailable;
      stoveCashSpend = (prevFin.closingBudget || 0) - (team.budget || 0);
    } else {
      baseCarry = availableBudget(team);
    }
    // [수정·3b] 상한(clamp)은 마감 후 증감을 합산한 뒤 마지막에 적용 — 기존엔 clamp 를 먼저 하고 지출을 빼서
    //  마감(11/3) 뒤 수입(11/25 중계권 4차·2차 드래프트 이적료)이 상한 밖으로 새어 나갔다
    //  (표시 '보통 50억' vs 실측 이월 74.75~81.75억). 이제 이월금은 항상 [−75억, 난이도 상한] 안에서 확정된다.
    const carryover = round100(clamp(baseCarry - stoveCashSpend, MAX_DEFICIT_CARRY, preset.carryCap));
    const subsidy = computeSeasonSubsidy(context, team, prevRank);
    const budget = clamp(round100(subsidy + carryover), BUDGET_MIN, BUDGET_MAX);

    const fin = ensureFinance(team, context.currentYear || prevYear + 1);
    fin.subsidy = subsidy;
    fin.subsidyRank = prevRank;
    fin.carryover = carryover;

    const audit = context._auditMetrics;
    if (audit) audit.economySubsidyIssuedCount = (audit.economySubsidyIssuedCount || 0) + 1;
    return { budget, subsidy, carryover, prevRank };
  }

  /** UI 표시용 재정 요약 */
  function getFinanceSummary(context, team) {
    const year = (context && context.currentYear) || 2025;
    const fin = ensureFinance(team, year);
    const preset = presetForTeam(context, team);
    return {
      year,
      difficulty: preset,
      budget: team.budget,
      payroll: typeof team.getTotalPayroll === "function" ? team.getTotalPayroll() : 0,
      available: availableBudget(team),
      subsidy: fin.subsidy,
      subsidyRank: fin.subsidyRank,
      carryover: fin.carryover,
      seasonRevenue: fin.seasonRevenue,
      seasonOperatingCost: fin.seasonOperatingCost,
      deficitWeeks: fin.deficitWeeks,
      // [티빙 조사 반영] 미디어 중계권 — 연간 확정액·수령 누계·다음 분할 입금일
      media: {
        season: getMediaRightsPerTeam(year),
        paid: Number(fin.mediaPaid) || 0,
        nextDate: nextMediaInstallmentDate(context.currentDate)
      },
      lastWeek: fin.lastWeek || null, // [§3-14] 지난주 관중·입장수입
      weekly: Array.isArray(fin.weekly) ? fin.weekly : [], // [§design 3개월-4] 주간 시계열(구세이브는 빈 배열)
      ticketPolicy: team.ticketPolicy || "normal",
      marketing: getMarketingSummary(context, team),
      // [복잡도·감사6] 지원금 표 — 소비처(증액 모달)가 1·3·5·8·10위만 표시하므로 5개만 산출(기존 10회 호출)
      subsidyTable: [1, 3, 5, 8, 10].map((rank) => ({
        rank,
        subsidy: computeSeasonSubsidy(context, team, rank)
      }))
    };
  }

  /** 향후 12개월 자금 수지 전망 — 표시 전용, 게임 상태를 바꾸지 않는다. */
  function buildMonthlyCashflowForecast(context, team) {
    if (!context || !team) return { months: [], payroll: 0, assumptions: [] };
    const api = (typeof globalThis !== "undefined" && globalThis.KBO_GM) || {};
    const currentDate = String(context.currentDate || `${context.currentYear || 2026}-01-01`);
    const startYear = Number(currentDate.slice(0, 4)) || context.currentYear || 2026;
    const startMonth = Number(currentDate.slice(5, 7)) || 1;
    const payroll = typeof team.getTotalPayroll === "function" ? team.getTotalPayroll() : 0;
    const weeklyCost = Math.round(OPERATING_SEASON / WEEKS_REGULAR);
    const lastWeek = team.finance && team.finance.lastWeek;
    // 최근 실정산이 있으면 그 수입을, 없으면 기존 기준 수입식을 사용한다.
    const weeklyRevenue = lastWeek && Number.isFinite(lastWeek.net)
      ? Math.max(0, Math.round(lastWeek.net + weeklyCost))
      : Math.round((WEEKLY_REVENUE_BASE + (team.fanRatio || 55) * WEEKLY_REVENUE_PER_FAN + 3 * WEEKLY_REVENUE_PER_WIN) * presetForTeam(context, team).revenueMul);
    const militaryAllowanceFor = (monthOffset) => (team.militaryList || []).reduce((sum, p) => {
      return (p.militaryAllowanceMonthsLeft || 0) > monthOffset ? sum + Math.min(Math.round((p.salary || 0) * 0.25), 1200) : sum;
    }, 0);
    const campTable = api.SpringCamp && api.SpringCamp.CAMP_LOCATIONS;
    const campCost = (campTable && campTable.OKINAWA && campTable.OKINAWA.cost) || FORECAST_CAMP_STANDARD;
    const bonusTable = api.Draft && api.Draft.ROUND_BONUS_TABLE;
    const draftCost = bonusTable
      ? Object.keys(bonusTable).reduce((sum, round) => {
          const tier = bonusTable[round];
          return sum + Math.round(((tier.min + tier.max) / 2) / 500) * 500;
        }, 0)
      : FORECAST_DRAFT_MIDPOINT;
    let decemberPenalty = 0;
    if (api.Extensions && typeof api.Extensions.evaluateLuxuryTaxAndPenalties === "function") {
      const preview = api.Extensions.evaluateLuxuryTaxAndPenalties(context, { manual: true });
      const report = preview && preview.userTeamReport;
      decemberPenalty = report ? (report.luxuryTaxFine || 0) + (report.floorFine || 0) : 0;
    }

    // 개막 3/22 후 6경기를 치른 첫 이동일(3/28)부터 24회, 7일 간격 정산.
    function regularWeeks(year, month) {
      let count = 0;
      for (let t = Date.UTC(year, 2, 28), n = 0; n < WEEKS_REGULAR; t += 7 * 86400000, n += 1) {
        const d = new Date(t);
        const iso = d.toISOString().slice(0, 10);
        if (d.getUTCMonth() + 1 === month && iso > currentDate) count += 1;
      }
      return count;
    }

    let running = availableBudget(team);
    const months = [];
    for (let i = 0; i < 12; i += 1) {
      const serial = startYear * 12 + startMonth - 1 + i;
      const year = Math.floor(serial / 12);
      const month = (serial % 12) + 1;
      const weeks = regularWeeks(year, month);
      const items = [];
      if (weeks) items.push({ label: `선수단 운영비 (${weeks}주)`, amount: weeks * weeklyCost });
      const military = militaryAllowanceFor(i);
      if (military) items.push({ label: "군보류수당", amount: military });
      if (month === 2 && `${year}-02-01` >= currentDate) items.push({ label: "스프링캠프 (표준)", amount: campCost });
      if (month === 9 && `${year}-09-23` >= currentDate) items.push({ label: "신인 계약금 (추정)", amount: draftCost });
      if (month === 12 && `${year}-12-10` >= currentDate && decemberPenalty) items.push({ label: "연봉 상·하한 제재금 (현재 기준)", amount: decemberPenalty });
      const expense = items.reduce((sum, item) => sum + item.amount, 0);
      const operatingRevenue = weeks * weeklyRevenue;
      const mediaKey = `${year}-${String(month).padStart(2, "0")}-25`;
      const mediaRevenue = MEDIA_INSTALLMENT_DATES.indexOf(mediaKey.slice(5)) >= 0 && mediaKey >= currentDate
        ? Math.round(getMediaRightsPerTeam(year) / MEDIA_INSTALLMENT_DATES.length * presetForTeam(context, team).revenueMul)
        : 0;
      const budgetReset = month === 1 && `${year}-01-01` > currentDate;
      const subsidy = budgetReset ? computeSeasonSubsidy(context, team, 5) : 0;
      const income = operatingRevenue + mediaRevenue + subsidy;
      running += income - expense;
      let carryover = null;
      if (budgetReset) {
        carryover = round100(clamp(running - subsidy, MAX_DEFICIT_CARRY, presetForTeam(context, team).carryCap));
        running = subsidy + carryover - payroll;
      }
      months.push({ year, month, key: `${year}-${String(month).padStart(2, "0")}`, weeks, items, expense, operatingRevenue, mediaRevenue, subsidy, income, net: income - expense, available: running, budgetReset, carryover });
    }
    const peak = months.reduce((a, b) => !a || b.expense > a.expense ? b : a, null);
    const crunch = months.reduce((a, b) => !a || b.available < a.available ? b : a, null);
    return {
      months, peak, crunch, payroll, weeklyRevenue, weeklyCost,
      assumptions: [
        "주간 입장·광고·상품 수입은 최근 정산(없으면 기준식)을 유지한다고 가정",
        "FA·외국인·트레이드·시설 투자 등 단장 재량 지출은 미포함",
        "연봉총액은 월별 현금 지출이 아니라 연간 예산에서 미리 확보하는 금액"
      ]
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * §구 트랙 A — 트레이드 밸류 시장 (2026-10-27 리서치 반영, 경량 축소판)
   *   기존 밸류 공식은 유지하고 '거시 지수'를 승수로만 얹는다.
   *   가드레일: ①PSI 클램프 [0.85,1.25]+EMA ②유저 구단 집계 제외(시장 조작 방지)
   *   ③언터처블(팀 POT 상위 3명 ×3) ④외국인 제외(기존 규정) ⑤지연 갱신(주 1회, 훅 0).
   * ═══════════════════════════════════════════════════════════════════════ */
  const MARKET_GROUPS = ["C", "IF", "OF", "DH", "SP", "BP"];
  const MARKET_GROUP_LABEL = { C: "포수", IF: "내야진", OF: "외야진", DH: "지명타자", SP: "선발진", BP: "불펜" };
  const PSI_MIN = 0.85;
  const PSI_MAX = 1.25;
  const PSI_EMA_NEW = 0.2; // 신규 지표 반영 비율(평활 — 변동 폭 억제)

  function gmAIGM() {
    return KBO_GM && KBO_GM.AIGM ? KBO_GM.AIGM : null;
  }

  function marketGroupOf(p) {
    const AIGM = gmAIGM();
    if (AIGM && typeof AIGM.groupOfPos === "function") return AIGM.groupOfPos(p.pos, p.type);
    if (p.type === "pitcher") return p.pos === "SP" ? "SP" : "BP";
    if (p.pos === "C") return "C";
    if (["1B", "2B", "3B", "SS"].includes(p.pos)) return "IF";
    if (["LF", "CF", "RF"].includes(p.pos)) return "OF";
    return "DH";
  }

  function teamPlayersAll(team) {
    return [...(team.roster1G || []), ...(team.roster2G || []), ...(team.rosterDev || []), ...(team.militaryList || [])];
  }

  /** 지연 갱신 캐시 — 주가 바뀔 때만 재계산한다(별도 훅 불필요, 밸류를 읽는 순간 1회). */
  function ensureMarketCaches(context) {
    const weekKey = `${(context && context.currentYear) || 0}-${(context && context.currentWeek) || 0}`;
    const c = context._marketCache;
    if (c && c.weekKey === weekKey) return c;

    const standings =
      Array.isArray(context.standings) && context.standings.length
        ? context.standings
        : KBO_GM && typeof KBO_GM.calculateKBOStandings === "function"
          ? KBO_GM.calculateKBOStandings(context)
          : [];
    const rankOf = new Map((standings || []).map((s) => [s.teamId, s.rank]));
    const aiTeams = (context.kboTeams || []).filter((t) => t.id !== context.userTeamId); // ★ 유저 구단은 집계 제외
    const AIGM = gmAIGM();

    // PSI — 수요: 상위 5위 팀의 약점 그룹(teamNeeds 재사용) / 공급: 하위 5위 팀의 '잔여 자원'(OVR 35위 밖·31세+)
    const demand = {};
    const supply = {};
    aiTeams.forEach((t) => {
      const rank = rankOf.get(t.id) || 0;
      if (rank >= 1 && rank <= 5 && AIGM && typeof AIGM.teamNeeds === "function") {
        (AIGM.teamNeeds(t) || []).forEach((g) => {
          demand[g] = (demand[g] || 0) + 1;
        });
      }
      if (rank >= 6) {
        const sorted = teamPlayersAll(t)
          .slice()
          .sort((a, b) => b.getTrueOvr() - a.getTrueOvr());
        sorted.slice(35).forEach((p) => {
          if ((p.age || 0) >= 31) {
            const g = marketGroupOf(p);
            supply[g] = (supply[g] || 0) + 1;
          }
        });
      }
    });
    const prevPsi = (c && c.psi) || {};
    const psi = {};
    MARKET_GROUPS.forEach((g) => {
      const newPsi = ((demand[g] || 0) + 1) / ((supply[g] || 0) + 1); // 0으로 나누기 방지
      const base = typeof prevPsi[g] === "number" ? prevPsi[g] : 1.0;
      psi[g] = clamp(base * (1 - PSI_EMA_NEW) + newPsi * PSI_EMA_NEW, PSI_MIN, PSI_MAX);
    });

    // 언터처블(팀별 POT 상위 3명) · 덤핑 후보(2차 드래프트 해 11월: 팀 OVR 35위 밖·30세+)
    const month = Number(String(context.currentDate || "").slice(5, 7));
    const ext = KBO_GM && KBO_GM.Extensions ? KBO_GM.Extensions : null;
    const dumpWindow = month === 11 && (!ext || typeof ext.isBiennialDraftYear !== "function" || ext.isBiennialDraftYear(context.currentYear || 0));
    const untouchableIds = [];
    const dumpIds = [];
    (context.kboTeams || []).forEach((t) => {
      const all = teamPlayersAll(t);
      all
        .slice()
        .sort((a, b) => (b.potential || 0) - (a.potential || 0))
        .slice(0, 3)
        .forEach((p) => {
          if (p && p.id) untouchableIds.push(p.id);
        });
      if (dumpWindow) {
        all
          .slice()
          .sort((a, b) => b.getTrueOvr() - a.getTrueOvr())
          .slice(35)
          .forEach((p) => {
            if (p && (p.age || 0) >= 30 && p.id) dumpIds.push(p.id);
          });
      }
    });

    const next = { weekKey, psi, untouchableIds, dumpIds, demand, supply, potTop10: null };
    context._marketCache = next;
    return next;
  }

  /** 7월 트레이드 데드라인 열기 — 날짜의 순수 함수 (7/1부터 주당 +0.03, 최대 1.15, 8월 자동 리셋) */
  function deadlineHeat(context) {
    const d = String((context && context.currentDate) || "");
    if (d.slice(5, 7) !== "07") return 1.0;
    const day = Number(d.slice(8, 10)) || 1;
    const weekIdx = Math.min(5, Math.floor((day - 1) / 7) + 1);
    return Math.min(1.15, +(1 + 0.03 * weekIdx).toFixed(2));
  }

  /** 리빌딩 구단의 유망주 프리미엄 — 기본 1.15, 리그 POT 상위 10%면 1.25, 군필·복무(EXEMPT 포함)면 ×1.1 */
  function rebuildProspectPremium(context, p) {
    if (!p) return 1.15;
    let m = 1.15;
    if (context) {
      const c = ensureMarketCaches(context);
      if (typeof c.potTop10 !== "number") {
        const pots = [];
        (context.kboTeams || []).forEach((t) =>
          teamPlayersAll(t).forEach((x) => {
            if (x.nationality === "KOR") pots.push(x.potential || 0);
          })
        );
        pots.sort((a, b) => b - a);
        c.potTop10 = pots.length ? pots[Math.max(0, Math.floor(pots.length * 0.1) - 1)] : 999;
      }
      if ((p.potential || 0) >= c.potTop10) m = 1.25;
    }
    if (p.militaryStatus && p.militaryStatus !== "UNFULFILLED") m *= 1.1;
    return m;
  }

  /** 트레이드 밸류 시장 승수 — 기존 공식에 곱하는 '시장 몫'만 (외국인 제외 — 기존 규정과 일치) */
  function marketValueMultiplier(context, p) {
    if (!context || !p) return 1;
    if (p.nationality && p.nationality !== "KOR") return 1;
    if (typeof p.getTrueOvr !== "function") return 1;
    const c = ensureMarketCaches(context);
    let m = 1;
    const ovr = p.getTrueOvr();
    if (ovr >= 85) m *= 1 + (ovr - 85) / 100; // 슈퍼스타 비선형 프리미엄
    m *= c.psi[marketGroupOf(p)] || 1; // 포지션 희소성 지수
    if (c.untouchableIds.indexOf(p.id) >= 0) m *= 3; // 미래 코어(POT 상위 3)는 사실상 비매품
    if (c.dumpIds.indexOf(p.id) >= 0) m *= 0.7; // 2차 드래프트 직전 '잉여 자원' 덤핑
    return m;
  }

  /** 협상실 표시용 시장 동향 한 줄 (특이사항 없으면 null) */
  function marketStatusText(context) {
    if (!context) return null;
    const c = ensureMarketCaches(context);
    const parts = [];
    const heat = deadlineHeat(context);
    if (heat > 1.0) parts.push(`데드라인 열기 ×${heat.toFixed(2)}`);
    const sorted = MARKET_GROUPS.map((g) => ({ g, v: c.psi[g] })).sort((a, b) => b.v - a.v);
    if (sorted[0] && sorted[0].v >= 1.03) parts.push(`희소: ${MARKET_GROUP_LABEL[sorted[0].g]} ×${sorted[0].v.toFixed(2)}`);
    const low = sorted[sorted.length - 1];
    if (low && low.v <= 0.97) parts.push(`공급 과잉: ${MARKET_GROUP_LABEL[low.g]} ×${low.v.toFixed(2)}`);
    // [복잡도 2차-11] 상위 2토큰 캡 — 배너 한 줄 밀도(호출처는 협상실 배너 1곳뿐, PSI·heat 수치는 불변)
    return parts.length ? parts.slice(0, 2).join(" · ") : null;
  }

  return {
    DIFFICULTY_PRESETS,
    STADIUM_CAPACITY,
    HOME_GAMES_PER_WEEK, // [복잡도·감사6] UI 티켓 예상수입이 같은 상수를 읽게 — 리터럴 3 이중 정의 제거
    TICKET_POLICY,
    BASE_AD_SEASON,
    UNIFORM_CONFIG,
    SPONSOR_OFFERS,
    SPECIAL_UNIFORMS,
    SUBSIDY_MULT_TOP,
    SUBSIDY_MULT_STEP,
    getLeagueAveragePayroll,
    MAX_DEFICIT_CARRY,
    BUDGET_MIN,
    BUDGET_MAX,
    getDifficulty,
    presetForTeam,
    availableBudget,
    canAfford,
    ensureFinance,
    ensureMarketing,
    computeFanUniformMultiplier,
    selectSponsor,
    upgradeDirectStore,
    launchSpecialUniform,
    getUniformSalesRanking,
    getMarketingSummary,
    initDifficulty,
    computeSeasonSubsidy,
    settleWeeklyFinance,
    // [티빙 조사 반영] 미디어 중계권 (2026-11-10)
    getMediaRightsPerTeam,
    isMediaRightsRenewalYear,
    payMediaRightsInstallment,
    nextMediaInstallmentDate,
    selfCheckMediaRights,
    MEDIA_INSTALLMENT_DATES,
    closeSeasonBooks,
    computeNewSeasonBudget,
    getFinanceSummary,
    buildMonthlyCashflowForecast,
    // §구 트랙 A — 트레이드 밸류 시장 (2026-10-27)
    ensureMarketCaches,
    deadlineHeat,
    rebuildProspectPremium,
    marketValueMultiplier,
    marketStatusText
  };
});

