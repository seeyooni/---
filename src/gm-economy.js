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
  //   1위 ×1.67 → 10위 ×2.29 (순위당 +0.0694, 연봉·예산 스케일 보정). 리그 연봉 수준이 오르면 지원금도 함께 오른다.
  // [권고안2 경제 스케일업] 지원금은 '리그 평균 연봉총액'의 파생값이라 연봉 스케일(×1.8)만큼 이미 함께
  //   오르므로, 예산 스케일과의 비(2.5/1.8≈1.389)만큼 배율만 추가 보정해 예산 ×2.5를 맞춘다.
  const SUBSIDY_MULT_TOP = 1.2 * ((KBO_GM.BUDGET_SCALE || 2.5) / (KBO_GM.SALARY_SCALE || 1.8));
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
  const STADIUM_CAPACITY = { KIA: 20500, SAM: 24000, LG: 25000, DOO: 25000, KT: 20000, SSG: 23000, LOT: 23500, HAN: 20007, NC: 22000, KIW: 17000 };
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
  const MD_SEASON = 450000;          // MD·광고 45억
  const TICKET_PRICE = 14000;        // 평균 티켓 단가(원) — 표준 정책 기준값

  // [§3-14] 구장 운영 정책(티켓 3단계): 가격·관중·팬심의 상태 트레이드오프.
  //  고가(프리미엄)는 지금 수입을 가져가고 팬심이 서서히 깎이며, 저가(할인)는 수입을 낮추고 팬심을 쌓는다.
  const TICKET_POLICY = {
    budget:  { key: "budget",  label: "할인",     price: 11200, occAdj: 0.04,  fanAdj: 0.15 },
    normal:  { key: "normal",  label: "표준",     price: TICKET_PRICE, occAdj: 0, fanAdj: 0 },
    premium: { key: "premium", label: "프리미엄", price: 17500, occAdj: -0.05, fanAdj: -0.35 }
  };
  const HOME_GAMES_PER_WEEK = 3;     // 주 6경기 중 홈 3경기
  const OPERATING_SEASON = 2860000;  // 2군·육성 30 + 코칭 25 + 구장 22 + 선수단 활동비 등 ≈ 286억
  // [수정·3b] 정규시즌 실주수 24주(144경기÷6) — 기존 26으로 나누면 연 운영비 286억 중 본전산 264억만 청구되고
  //  MD 45억 중 41.5억만 들어와 구단 전원에 시즌당 ≈+18.5억이 일방적으로 남았다(감사8 실측: 정산 24회 고정).
  const WEEKS_REGULAR = 24;          // 정규시즌 주수 = 정산 주수(isRegularSeasonEnd 24주차와 일치)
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
    const perfAdj = seasonAdj + rankAdj;
    const occupancy = clamp((0.30 + (team.fanRatio || 55) / 100 * 0.45 + wins * 0.02 + occAdj + formAdj + perfAdj) * monthW, 0.10, 1.0);
    const attendance = Math.round(cap * occupancy * HOME_GAMES_PER_WEEK);
    const gate = Math.round((attendance * policy.price) / 10000);
    // 티켓 정책의 팬심 압력(주간): 프리미엄 -0.35 · 할인 +0.15 — 평균 회귀(weekly-sim)와 함께 장기 트레이드오프를 만든다
    if (policy.fanAdj) team.fanRatio = clamp((team.fanRatio || 55) + policy.fanAdj, 0, 100);
    // [티빙 조사 반영] 중계권은 4회 분할 입금(payMediaRightsInstallment)으로 분리 — 주간 수입은 MD·입장만.
    //   현금 흐름: 분기 입금이 분기 운영비를 받치고, 사이 주간은 예산 완충으로 버티는 구조(조사 권고).
    const revenue =
      Math.round((MD_SEASON / WEEKS_REGULAR) * preset.revenueMul) +
      gate +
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
    fin.lastWeek = { attendance, gate, net, policy: policy.key, policyLabel: policy.label, capacity: cap, occupancy, form: recent ? +form.toFixed(2) : null, season: +seasonWinPct.toFixed(3), rank, perfAdj: +perfAdj.toFixed(4) }; // [§3-14] 재정 요약 노출용 + [논문 반영] 폼 + [요청] 성적(승률·순위) 보정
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
    return { revenue, cost, net, trustPenalty, attendance, gate, policy: policy.key };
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
  function closeSeasonBooks(context) {
    if (!context || !Array.isArray(context.kboTeams)) return null;
    const year = context.currentYear || 2025;
    const closed = [];
    context.kboTeams.forEach((team) => {
      const fin = ensureFinance(team, year);
      if (fin.booksClosed) return;
      fin.booksClosed = true;
      fin.closingAvailable = availableBudget(team);
      fin.closingBudget = team.budget;
      closed.push({ teamId: team.id, closingAvailable: fin.closingAvailable });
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
      // [복잡도·감사6] 지원금 표 — 소비처(증액 모달)가 1·3·5·8·10위만 표시하므로 5개만 산출(기존 10회 호출)
      subsidyTable: [1, 3, 5, 8, 10].map((rank) => ({
        rank,
        subsidy: computeSeasonSubsidy(context, team, rank)
      }))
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
    // §구 트랙 A — 트레이드 밸류 시장 (2026-10-27)
    ensureMarketCaches,
    deadlineHeat,
    rebuildProspectPremium,
    marketValueMultiplier,
    marketStatusText
  };
});

