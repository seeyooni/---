/**
 * KBO 단장 모드 (v1.0) — Step 1-1: 통합 데이터 스키마 및 초기화 모듈
 * 기반 엔진: 나만의 야구 선수 만들기 v16.8 연산 공식 (능력치, 구종, 노쇠화, wOBA/WAR, 파크팩터)
 * 실행 환경: Client-Side Standalone / ES Module & Global(window. KBO_GM) 겸용
 */

(function (root, factory) {
  const api = factory();
  if (typeof globalThis !== "undefined") {
    globalThis.KBO_GM = api;
  }
  if (typeof window !== "undefined") {
    window.KBO_GM = api;
  }
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // [권고안2 경제 스케일업] 시장 연봉 ×1.8 / 구단 예산 ×2.5 — 전 모듈 공용(KBO_GM.*)
  const SALARY_SCALE = 1.8;
  const BUDGET_SCALE = 2.5;

  /* ═══════════════════════════════════════════════════════════════════════
   * [보강 1안] 순잉여가치 단일 통화(만원) — 트레이드·FA·AI가 공유하는 정본.
   *   surplus = 기대WAR × 1 WAR 가치 × 시장승수 − 지급 연봉
   *   · 1 WAR 가치 = KBO 추정 7억 원(pre-scale 70,000만원) × SALARY_SCALE.
   *     MLB의 비선형 $/WAR(2WAR+ $12.8M 등)는 KBO에 이식하지 않는다 —
   *     KBO는 스타일수록 실질 단가가 낮은 평탄 구조(보강 자료 근거)라 단일 계수로 둔다.
   *   · 시장승수(PSI·데드라인·슈퍼스타·언터처블·덤핑)는 gm-economy 단일 출처에서 호출 시점에 조회한다.
   * ═══════════════════════════════════════════════════════════════════════ */
  const WAR_VALUE_MANWON = 70000 * SALARY_SCALE;

  /** 기대WAR — 실측 시즌 WAR(getWar>0) 우선, 없으면 OVR/잠재력/나이로 추정. */
  function expectedWar(p) {
    if (!p) return 0;
    const w = typeof p.getWar === "function" ? Number(p.getWar()) : 0;
    if (Number.isFinite(w) && w > 0) return w;
    const ovr = typeof p.getTrueOvr === "function" ? p.getTrueOvr() : Number(p.ovr) || 65;
    const pot = Number(p.potential) || ovr;
    const age = Number(p.age) || 25;
    // 계수(과하지 않게): 대체수준 OVR 62 위 OVR 1당 0.18 · 잠재력 여유 1당 0.06 · 30세 초과 1세당 −0.15
    const est = (ovr - 62) * 0.18 + Math.max(0, pot - ovr) * 0.06 - Math.max(0, age - 30) * 0.15;
    // 상한 8.0 = KBO 단일시즌 실측 WAR 최상위 근사 — 추정치 과대평가가 전력 쏠림·평준화 훼손으로 번지지 않게 클램프.
    return Math.max(0, Math.min(8.0, +est.toFixed(2)));
  }

  /** 순잉여가치(만원) — 음수면 지급 연봉이 기대가치를 초과(샐러리 덤프 대상). */
  function playerSurplusManwon(context, p) {
    if (!p) return 0;
    const eco = typeof globalThis !== "undefined" && globalThis.KBO_GM ? globalThis.KBO_GM.Economy : null;
    const mkt = context && eco && typeof eco.marketValueMultiplier === "function" ? eco.marketValueMultiplier(context, p) : 1;
    return Math.round(expectedWar(p) * WAR_VALUE_MANWON * mkt - (Number(p.salary) || 0));
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 1. v16.8 코어 상수 및 연산 테이블 (계승)
   * ═══════════════════════════════════════════════════════════════════════ */
  // 연간 성장 튜닝 값 — 난이도별로 리그 전체의 성장 환경이 달라진다 (tools/balance-check.js 로 OVR 분포를 확인하며 조정)
  //   목표: 7년차 리그 OVR 95+ 인원 쉬움 4명 · 보통 2명 · 어려움 1명
  const GROWTH_BY_DIFFICULTY = {
    EASY: {
      // [2026-12 드래프트 성장 실측] 탑 신인은 데뷔 2~4년차에 에이스급(배찬승 19세 풀타임·김서현 2년차 33SV·
      //  김도영 21세 MVP) — 연소 구간 성장률 상향. 24세 이후는 기존 프로파일 유지(리그 인플레 방지).
      rateByAge: [[19, 0.16], [21, 0.13], [23, 0.09], [25, 0.05], [27, 0.03], [29, 0.015]], // 26~29 꼬리 — 기존엔 26+ 성장 0으로 완전 정지(상위 고갈)
      breakoutMul: 1.55,
      eliteSlowdownAt: 85, // 이 OVR 이상은 성장 둔화 (0.45 — 88+ 도달은 가능하되 느리게)
      eliteSlowdownMul: 0.45,
      primePotential: 92, // 이 잠재력 이상은 슈퍼스타 재목 (2026 실명 로스터 잠재력 분포 보정)
      primeRateMul: 1.7
    },
    NORMAL: {
      // [2026-12 드래프트 성장 실측] EASY/HARD 동일 프로파일
      rateByAge: [[19, 0.16], [21, 0.13], [23, 0.09], [25, 0.05], [27, 0.03], [29, 0.015]], // 26~29 꼬리 — 기존엔 26+ 성장 0으로 완전 정지(상위 고갈)
      breakoutMul: 1.55,
      eliteSlowdownAt: 85,
      eliteSlowdownMul: 0.45,
      primePotential: 92, // 2026 실명 로스터 잠재력 분포 보정
      primeRateMul: 1.5
    },
    HARD: {
      rateByAge: [[19, 0.16], [21, 0.13], [23, 0.09], [25, 0.05], [27, 0.03], [29, 0.015]], // [2026-12 드래프트 성장 실측] EASY/HARD 동일 프로파일
      breakoutMul: 1.55,
      eliteSlowdownAt: 82, // [조사 반영: OVR 85+ 억제]
      eliteSlowdownMul: 0.16,
      primePotential: 92, // 2026 실명 로스터 잠재력 분포 보정
      primeRateMul: 1.35
    }
  };
  const GROWTH = GROWTH_BY_DIFFICULTY.NORMAL;

  function getGrowthPreset(difficulty) {
    return GROWTH_BY_DIFFICULTY[difficulty] || GROWTH_BY_DIFFICULTY.NORMAL;
  }

  // [20시즌 밸런스] 능력치별 성장 상한 편차 — 2026 시드 로스터의 특화 프로파일(강속구 투수·저파워 타자)을
  //  장기적으로도 유지한다. 전 항목을 균등 성장시키면 성장이 멈춘 뒤 타자 power 만 높게 남아
  //  20시즌쯤 리그 OPS·방어율이 인플레된다(실측: OPS .722→.804, ERA 4.07→5.23).
  const GROWTH_CAP_SHAPE = {
    pitcher: { control: -3, stuff: 0, velo: 6, stamina: -2, movement: -1 },
    batterCore: { contact: 1, power: -5, eye: 2, defense: 1, speed: 1 },
    batterUp: { contact: 1, power: -4, eye: 2, defense: 1, speed: 0 }
  };

  const P_KEYS = ["control", "stuff", "velo", "stamina", "movement"];
  const B_KEYS = ["contact", "power", "speed", "defense", "eye"];

  const LABEL = {
    control: "제구",
    stuff: "구위",
    velo: "구속",
    stamina: "체력",
    movement: "변화",
    contact: "컨택",
    power: "파워",
    speed: "주력",
    defense: "수비",
    eye: "선구"
  };

  // v16.8 17종 구종 테이블
  const PITCHES = {
    FF: { sp: 0,   n: "직구",         brk: 0.10, diff: 0, fam: "속구" },
    FT: { sp: -2,  n: "투심",         brk: 0.30, diff: 2, fam: "속구" },
    FC: { sp: -6,  n: "커터",         brk: 0.25, diff: 3, fam: "속구" },
    SL: { sp: -12, n: "슬라이더",     brk: 0.55, diff: 1, fam: "횡변화" },
    SW: { sp: -14, n: "스위퍼",       brk: 0.80, diff: 3, fam: "횡변화", from: ["SL"], fm: 60, keep: 0.60 },
    SV: { sp: -16, n: "슬러브",       brk: 0.65, diff: 2, fam: "횡변화", from: ["CB", "SL"], fm: 50, keep: 0.50 },
    CB: { sp: -22, n: "커브",         brk: 0.75, diff: 1, fam: "종변화" },
    PC: { sp: -16, n: "파워커브",     brk: 0.82, diff: 3, fam: "종변화", from: ["CB"], fm: 60, keep: 0.60 },
    NK: { sp: -20, n: "너클커브",     brk: 0.92, diff: 4, fam: "종변화", from: ["CB"], fm: 65, keep: 0.55 },
    SC: { sp: -32, n: "슬로우커브",   brk: 0.86, diff: 2, fam: "종변화", from: ["CB"], fm: 45, keep: 0.70 },
    FK: { sp: -13, n: "포크",         brk: 0.85, diff: 3, fam: "종변화" },
    SP: { sp: -7,  n: "스플리터",     brk: 0.70, diff: 2, fam: "종변화" },
    SI: { sp: -9,  n: "싱커",         brk: 0.60, diff: 3, fam: "종변화", from: ["FT"], fm: 65, keep: 0.60 },
    CH: { sp: -14, n: "체인지업",     brk: 0.50, diff: 2, fam: "감속" },
    CC: { sp: -15, n: "서클체인지업", brk: 0.62, diff: 3, fam: "감속", from: ["CH"], fm: 60, keep: 0.70 },
    KC: { sp: -12, n: "킥체인지업",   brk: 0.78, diff: 3, fam: "감속" },
    KN: { sp: -35, n: "너클볼",       brk: 0.95, diff: 4, fam: "특수" }
  };

  // 단장 모드 세부 포지션 (투수 3보직 + 야수 9포지션)
  const POSITIONS = {
    SP: { group: "pitcher", n: "선발투수", reqDef: 0,  reqSpd: 0,  warAdj: 0 },
    RP: { group: "pitcher", n: "구원투수", reqDef: 0,  reqSpd: 0,  warAdj: 0 },
    CP: { group: "pitcher", n: "마무리",   reqDef: 0,  reqSpd: 0,  warAdj: 0 },
    C:  { group: "batter",  n: "포수",     reqDef: 72, reqSpd: 0,  warAdj: 0.8 },
    SS: { group: "batter",  n: "유격수",   reqDef: 78, reqSpd: 56, warAdj: 0.5 },
    "2B": { group: "batter", n: "2루수",   reqDef: 70, reqSpd: 52, warAdj: 0.3 },
    CF: { group: "batter",  n: "중견수",   reqDef: 70, reqSpd: 62, warAdj: 0.3 },
    "3B": { group: "batter", n: "3루수",   reqDef: 64, reqSpd: 0,  warAdj: 0.1 },
    LF: { group: "batter",  n: "좌익수",   reqDef: 56, reqSpd: 0,  warAdj: -0.2 },
    RF: { group: "batter",  n: "우익수",   reqDef: 56, reqSpd: 0,  warAdj: -0.2 },
    "1B": { group: "batter", n: "1루수",   reqDef: 46, reqSpd: 0,  warAdj: -0.6 },
    DH: { group: "batter",  n: "지명타자", reqDef: 0,  reqSpd: 0,  warAdj: -0.9 }
  };

  // [20시즌 밸런스] 드래프트 지명 포지션 비율 — 시드 선수단(투수 50.6% · SP 42/RP 53/CP 6%)과
  //  공급 비율을 맞춘다. 투수 공급이 수요의 절반이면 해마다 노장 투수로 이닝을 메워
  //  20시즌 뒤 유효 구속이 80.8→69.5로 무너지고 리그 ERA가 4.07→5.34로 인플레된다(실측).
  const DRAFT_POSITION_MIX = [
    "SP", "SP", "SP", "RP", "RP", "RP", "RP", "CP",
    "C", "1B", "2B", "3B", "SS", "LF", "CF", "RF"
  ];

  /* ═══════════════════════════════════════════════════════════════════════
   * [요청] 코치 특성 — 코치마다 개별 특성(주 + 보조)을 갖고, 그 합이 실제 효과가 된다.
   *   교체·유임 판단용: 후보의 특성 %p 를 현 코치와 비교해 선택한다.
   *   시드는 이름+역할+직책 해시(FNV) — 같은 코치는 언제나 같은 특성(저장 불필요·결정론).
   * ═══════════════════════════════════════════════════════════════════════ */
  const COACH_TRAITS = {
    TACTICS: { label: "전술·경기운영", pct: [1.5, 3.5], desc: "경기 운영 보정(시뮬 전체 곱)" },
    DEFENSE: { label: "수비 훈련", pct: [1.5, 4], desc: "2군 수비·주루 훈련 집중" },
    STEAL: { label: "주루·작전", pct: [1.5, 3.5], desc: "주루사 감소" },
    BATTERY: { label: "배터리", pct: [1.5, 3.5], desc: "도루저지 강화" },
    PITCH: { label: "투수 육성", pct: [1.5, 3.5], desc: "퓨처스 투수 성장" },
    HIT: { label: "타격 육성", pct: [1.5, 3.5], desc: "퓨처스 타자 성장" },
    DEV: { label: "유망주 육성", pct: [1.5, 3], desc: "캠프·육성군 성장" },
    REHAB: { label: "재활 가속", pct: [4, 9], desc: "부상 회복 촉진 확률" },
    ANALYZE: { label: "전력분석", pct: [2, 5], desc: "스카우팅 오차 축소" }
  };
  function coachTraitRoll(key) {
    let h = 2166136261;
    const s = String(key);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0) / 4294967296;
  }
  /** 직책명 우선 → 역할 폴백으로 주 특성 가족을 정한다 (수비코치 → 수비 훈련 …) */
  function coachTraitFamily(title, role) {
    const t = String(title || "");
    if (t.indexOf("수석") >= 0) return "TACTICS";
    if (t.indexOf("배터리") >= 0) return "BATTERY";
    if (t.indexOf("불펜") >= 0) return "PITCH";
    if (t.indexOf("투수") >= 0) return "PITCH";
    if (t.indexOf("타격") >= 0) return "HIT";
    if (t.indexOf("수비") >= 0) return "DEFENSE";
    if (t.indexOf("주루") >= 0 || t.indexOf("작전") >= 0) return "STEAL";
    if (t.indexOf("재활") >= 0) return "REHAB";
    if (t.indexOf("분석") >= 0) return "ANALYZE";
    if (t.indexOf("감독") >= 0) return "DEV";
    const map = {
      bench: "TACTICS", base: "STEAL", battery: "BATTERY", rehab: "REHAB",
      analysis: "ANALYZE", qc: "ANALYZE", futuresMgr: "DEV", futures: "DEV", dev: "DEV",
      pitching: "PITCH", bullpen: "PITCH", hitting: "HIT", staff: "DEFENSE"
    };
    return map[role] || "DEV";
  }
  /** 코치 특성 산출 — { primary, secondary } (각 { key, label, pct, desc }) */
  function coachTraitsOf(coach) {
    if (!coach || !coach.name) return null;
    const seedBase = `${coach.name}|${coach.role || ""}|${coach.title || ""}`;
    const primaryKey = coachTraitFamily(coach.title, coach.role);
    const pDef = COACH_TRAITS[primaryKey] || COACH_TRAITS.DEV;
    const primaryPct = Math.round((pDef.pct[0] + coachTraitRoll(`${seedBase}|p`) * (pDef.pct[1] - pDef.pct[0]) + (coach.overseasTrained ? 1.5 : 0)) * 10) / 10;
    const others = Object.keys(COACH_TRAITS).filter((k) => k !== primaryKey);
    const secondaryKey = others[Math.floor(coachTraitRoll(`${seedBase}|s`) * others.length)] || others[0];
    const sDef = COACH_TRAITS[secondaryKey];
    const secondaryPct = Math.round((1 + coachTraitRoll(`${seedBase}|sv`)) * 10) / 10; // 1.0~2.0%
    return {
      primary: { key: primaryKey, label: pDef.label, pct: primaryPct, desc: pDef.desc },
      secondary: { key: secondaryKey, label: sDef.label, pct: secondaryPct, desc: sDef.desc }
    };
  }
  /** coaches[] 전체 → 효과 테이블. 주 특성 합(다수 슬롯 가족은 상위 2명) + 보조 특성 50% 가산, 키별 상한. */
  function computeCoachEffects(coaches) {
    const primaryLists = {};
    const sums = {};
    (coaches || []).forEach((c) => {
      const tr = coachTraitsOf(c);
      if (!tr) return;
      (primaryLists[tr.primary.key] = primaryLists[tr.primary.key] || []).push(tr.primary.pct);
      sums[tr.secondary.key] = (sums[tr.secondary.key] || 0) + tr.secondary.pct * 0.5;
    });
    // 슬롯이 많은 가족(투수·타격·수비·육성)은 상위 2명만 — 포화로 개별 교체가 묻히지 않게
    const TOP2 = { DEV: true, DEFENSE: true, PITCH: true, HIT: true };
    Object.keys(primaryLists).forEach((k) => {
      const arr = primaryLists[k].sort((a, b) => b - a);
      const use = TOP2[k] ? arr.slice(0, 2) : arr;
      sums[k] = (sums[k] || 0) + use.reduce((a, b) => a + b, 0);
    });
    const pct = (k) => (sums[k] || 0) / 100;
    return {
      benchMul: clamp(1 + pct("TACTICS"), 1, 1.06),
      stealErrorMul: clamp(1 - pct("STEAL"), 0.92, 1),
      csBoost: clamp(1 + pct("BATTERY"), 1, 1.08), // 상한 여유 — 슬롯 2명 합산이 캡에 붙어 교체 효과가 묻히지 않게
      rehabSpeed: clamp(pct("REHAB"), 0, 0.2),
      scoutErrorMul: clamp(1 - pct("ANALYZE"), 0.9, 1),
      devGrowthMul: clamp(1 + pct("DEV"), 1, 1.06),
      defGrowthMul: clamp(1 + pct("DEFENSE"), 1, 1.1), // [요청] 수비 훈련 특성 — 퓨처스 수비·주루 훈련 집중도
      pitTrainMul: clamp(1 + pct("PITCH"), 1, 1.08), // [요청] 투수 육성 특성 — 퓨처스 투수 성장
      hitTrainMul: clamp(1 + pct("HIT"), 1, 1.08) // [요청] 타격 육성 특성 — 퓨처스 타자 성장
    };
  }

  // v16.8 연령별 노쇠화(Decay) 파라미터
  const DECAY = {
    speed:    { from: 28, rate: 1.60 },
    velo:     { from: 29, rate: 1.50 },
    stamina:  { from: 30, rate: 1.30 },
    stuff:    { from: 31, rate: 1.15 },
    power:    { from: 30, rate: 1.25 },
    defense:  { from: 30, rate: 1.10 },
    movement: { from: 33, rate: 0.75 },
    contact:  { from: 31, rate: 1.05 },
    control:  { from: 35, rate: 0.45 },
    eye:      { from: 33, rate: 0.65 }
  };

  const DECAYP = {
    a: 0.30, b2: 0.02, b1: 0.03, knee: 44, s: 0,
    ironP: 0.05, ironMul: 0.40, a0: 30, b0: 35
  };

  // KBO 10개 구단 기본 메타데이터 (v16.8 구단명·연고지·파크팩터 연동, 예산 단위: 만원 [1,500,000 = 150억])
  // [2026-12-14 구장 특성 조사 반영] 각 파크팩터는 실측 근거 주석 참조 — hr=홈런·xbh=장타·hit=안타 배율
  const KBO_TEAM_META = [
    // 광주: 홈런 PF 약 0.953 (잠실·고척·사직보다 높고 대구·인천·창원·수원보다 낮은 중립~소폭 투수 우위)
    { id: "KIA", name: "광주 고양이즈", futures: "함평 고양이즈", city: "광주", park: { name: "광주 챔피언스필드", hr: 0.950, xbh: 0.975, hit: 1.000, dome: false }, baseBudget: 3875000 },
    // 대구: 팔각 구조·짧은 파울 지역으로 홈런 PF 리그 최상위 (좌우 99m·중앙 122m·펜스 3.6m, 입석 포함 최대 29,000명)
    { id: "SAM", name: "대구 표범즈",   futures: "경산 표범즈",   city: "대구", park: { name: "대구 팔각구장",     hr: 1.200, xbh: 1.110, hit: 1.032, dome: false }, baseBudget: 3750000 },
    // 잠실: 좌우 100m·중앙 125m·펜스 2.6m — KBO 대표 투수 친화 (폐장·신축 없이 계속 사용)
    { id: "LG",  name: "서울 쌍둥이즈", futures: "이천 쌍둥이즈", city: "서울", park: { name: "잠실야구장",       hr: 0.840, xbh: 0.910, hit: 0.975, dome: false }, baseBudget: 4250000 },
    { id: "DOO", name: "잠실 판다즈",   futures: "이천 판다즈",   city: "잠실", park: { name: "잠실야구장",       hr: 0.840, xbh: 0.910, hit: 0.975, dome: false }, baseBudget: 3625000 },
    // 수원: 득점 PF 약 105 / 홈런 PF 약 102 (2022~25 평균) — 중립~약 타자 친화
    { id: "KT",  name: "수원 도깨비즈", futures: "익산 도깨비즈", city: "수원", park: { name: "수원 위즈파크",     hr: 1.020, xbh: 1.010, hit: 1.003, dome: false }, baseBudget: 3500000 },
    // 문학: 좌우 95m·펜스 2.8m(리그 최저) — "홈런 공장" (홈런 PF 1.3~1.49 집계)
    { id: "SSG", name: "인천 물범즈",   futures: "강화 물범즈",   city: "인천", park: { name: "문학야구장",       hr: 1.250, xbh: 1.120, hit: 1.030, dome: false }, baseBudget: 4000000 },
    // 사직: 2022 펜스 4.8m 조정 후 홈런 PF 약 0.729 — 홈런 억제(투수 친화) 전환
    { id: "LOT", name: "부산 갈매기즈", futures: "김해 갈매기즈", city: "부산", park: { name: "사직야구장",       hr: 0.820, xbh: 0.910, hit: 0.985, dome: false }, baseBudget: 3950000 },
    // 대전 볼파크: 2025-03 개장, 누적 데이터 부족으로 중립 유지 (2028-03 증축 완공 시 20,000석)
    { id: "HAN", name: "대전 송골매즈", futures: "서산 송골매즈", city: "대전", park: { name: "대전 신구장",       hr: 0.990, xbh: 1.000, hit: 1.005, dome: false }, baseBudget: 3700000 },
    // 창원: 스탯티즈 홈런 PF 1085~1199 (2019~2025 평균 약 1.12) — 홈런 친화
    { id: "NC",  name: "창원 도마뱀즈", futures: "마산 도마뱀즈", city: "창원", park: { name: "창원 NC파크",      hr: 1.120, xbh: 1.080, hit: 1.015, dome: false }, baseBudget: 3450000 },
    // 고척: 인조잔디 돔 — 투수 친화 (홈런 PF 초기 0.643 집계, 잠실보다는 높음)
    { id: "KIW", name: "고척 용사즈",   futures: "고양 용사즈",   city: "고척", park: { name: "고척 스카이돔",     hr: 0.910, xbh: 0.950, hit: 0.982, dome: true  }, baseBudget: 2950000 }
  ];

  /* ═══════════════════════════════════════════════════════════════════════
   * 2. v16.8 코어 보조 연산 함수
   * ═══════════════════════════════════════════════════════════════════════ */
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const pick = (arr, rng = Math.random) => arr[Math.floor(rng() * arr.length)];
  const randInt = (lo, hi, rng = Math.random) => lo + Math.floor(rng() * (hi - lo + 1));

  function grade(v) {
    if (v >= 100) return "SS";
    if (v >= 90)  return "S";
    if (v >= 80)  return "A";
    if (v >= 70)  return "B";
    if (v >= 60)  return "C";
    if (v >= 50)  return "D";
    if (v >= 40)  return "E";
    return "F";
  }

  function kmh(veloStat) {
    return Math.round(120 + veloStat * 0.4);
  }

  function costFor(v) {
    if (v < 50)  return 10;
    if (v < 65)  return 20;
    if (v < 75)  return 40;
    if (v < 85)  return 80;
    if (v < 93)  return 160;
    if (v < 100) return 320;
    if (v < 105) return 500;
    return 800;
  }

  /**
   * [PDF 9~13 · 이식계획서 P-1] KBO 최저연봉 — 2026 시즌까지 3,000만 원, 2027 시즌부터 3,300만 원
   */
  function getMinSalary(year) {
    return Number(year) >= 2027 ? 3300 : 3000;
  }

  /**
   * [복잡도·감사7] 스카우트 정밀도 반폭 — 조사도(0~100)에 반비례하는 표준 반폭.
   * 일일 조사(gm-setup)·리프레시(gm-schema)·NPB 5스탯(gm-ui) 3곳 복제 + NPB OVR 제4공식
   * (6−floor(progress/20)) 분열을 단일 출처로 통일한다(오차 척도 하나).
   */
  function scoutSpreadOf(progress) {
    return Math.max(1, Math.round(11 * (1 - (Number(progress) || 0) / 95)));
  }

  /**
   * [복잡도·감사7] 정밀(Exact) 판정 단일화 — 조사도 임계 90%를 SCOUT_EXACT_PCT로, 기록 기준 판정
   * (se.isExact 또는 폭 0)을 isScoutExactRecord로. 스키마·셋업·UI 7곳 복제의 임계 드리프트 차단(결과 불변).
   */
  const SCOUT_EXACT_PCT = 90;
  function isScoutExactRecord(se, isOwnTeam) {
    return Boolean(isOwnTeam || (se && (se.isExact || (se.ovrMin != null && se.ovrMin === se.ovrMax))));
  }

  /**
   * [복잡도·감사6] 아마추어 스카우트 배정합 — 5키(HS_1~3·UNIV·IND) 합산이 셋업·UI·브리핑·워치리스트·
   * 스토리지 하이드레이트 5곳에서 복제되던 것을 단일 출처로.
   */
  const SCOUT_ALLOC_KEYS = ["HS_1", "HS_2", "HS_3", "UNIV", "IND"];
  function scoutAllocTotal(alloc) {
    return SCOUT_ALLOC_KEYS.reduce((s, k) => s + (Number(alloc && alloc[k]) || 0), 0);
  }

  /**
   * [복잡도·감사6] 아마추어 파견 그룹 분류(origin·gradeYear → 5키) — 엔진(일일 조사 진행)·UI(파견 담당 표)
   * 2중 복제 단일화. gradeYear 미기재는 HS_3(드래프트반) 폴백 — 양쪽 기존 규칙 동일.
   */
  function scoutGroupOf(p) {
    if (!p) return "HS_3";
    if (p.origin === "IND") return "IND";
    if (p.origin === "UNIV") return "UNIV";
    return p.gradeYear === 1 ? "HS_1" : p.gradeYear === 2 ? "HS_2" : "HS_3";
  }

  /**
   * [복잡도·감사6] scoutError 범위 기록 공용 빌더 — 일일 조사(applyDailyScoutProgress)·리프레시
   * (updateScoutingReport) 두 경로가 ovrMin/Max clamp + 5스탯 statRanges 루프를 복제하던 것 단일화.
   * 추정 모델(중심·반폭·산포)은 호출자가 그대로 넘긴다 — 계수·임계·값 불변(밸런스 이전 없음).
   * - statOffset: 숫자(모든 스탯 동일 오프셋 — 일일 조사의 유효 편향) | "random"(스탯별 난수 산포 — 리프레시)
   */
  function buildScoutErrorRanges(p, { ovrCenter, halfWidth, statOffset = 0, rng = Math.random }) {
    const hw = Number(halfWidth) || 0;
    const keys = p.type === "pitcher" ? P_KEYS : B_KEYS;
    const statRanges = {};
    keys.forEach((k) => {
      const tv = (p.st && p.st[k]) || 50;
      const sb = statOffset === "random" ? Math.round((rng() * 2 - 1) * (Math.max(1, hw) * 0.6)) : Number(statOffset) || 0;
      statRanges[k] = [clamp(tv + sb - hw, 20, 110), clamp(tv + sb + hw, 20, 110)];
    });
    return {
      statRanges,
      ovrMin: clamp(ovrCenter - hw, 20, 110),
      ovrMax: clamp(ovrCenter + hw, 20, 110)
    };
  }

  // v16.8 연령 성장 계수
  function ageCoef(age) {
    if (age <= 25) return +(1.60 - (age - 16) * 0.0667).toFixed(3);
    if (age <= 30) return +(1.00 - (age - 25) * 0.10).toFixed(3);
    if (age <= 34) return +(0.50 - (age - 30) * 0.07).toFixed(3);
    if (age <= 39) return +Math.max(0.10, 0.22 - (age - 34) * 0.024).toFixed(3);
    return +Math.max(0.06, 0.10 - (age - 39) * 0.008).toFixed(3);
  }

  // v16.8 노쇠화 가속 곡선
  function decayAccel(age) {
    const P = DECAYP;
    const A = (x) => {
      const a = Math.max(0, x - (P.a0 || 30));
      const b = Math.max(0, x - (P.b0 || 35));
      return 1 + a * P.a + b * b * P.b2 + b * P.b1;
    };
    if (P.s == null || age <= P.knee) return A(age);
    return A(P.knee) + (age - P.knee) * P.s;
  }

  function decayAt(statKey, age) {
    const d = DECAY[statKey];
    if (!d) return 0;
    const over = age - d.from;
    if (over <= 0) return 0;
    return d.rate * (1 + over * 0.20) * decayAccel(age);
  }

  function createEmptySeasonRecord(type) {
    return type === "pitcher"
      ? { g: 0, gs: 0, ip: 0, er: 0, k: 0, bb: 0, hbp: 0, wp: 0, bk: 0, h: 0, hr: 0, w: 0, l: 0, sv: 0, hld: 0, bs: 0, qs: 0, cg: 0, sho: 0, maxV: 0 }
      : { g: 0, pa: 0, ab: 0, h: 0, d: 0, t: 0, hr: 0, bb: 0, hbp: 0, sf: 0, sh: 0, pb: 0, k: 0, rbi: 0, r: 0, sb: 0, sb2: 0, sb3: 0, ds: 0, cs: 0, e: 0, po: 0, a: 0, csDef: 0, sbAllowed: 0, gidp: 0 };
  }

  // KBO 리그 규정 제3조 3항 타이브레이커(해당 구단간 다승·다득점) 원자료 — 팀 시즌 전적에 상대별 전적 누적
  function recordHeadToHeadResult(rec, oppId, rf, ra) {
    if (!rec || !oppId) return;
    if (!rec.h2h || typeof rec.h2h !== "object") rec.h2h = {};
    const h = rec.h2h[oppId] || (rec.h2h[oppId] = { w: 0, l: 0, d: 0, rf: 0, ra: 0 });
    h.rf += rf;
    h.ra += ra;
    if (rf > ra) h.w += 1;
    else if (rf < ra) h.l += 1;
    else h.d += 1;
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 3. Player 클래스 정의
   * ═══════════════════════════════════════════════════════════════════════ */
  class Player {
    /**
     * @param {Object} init
     */
    constructor(init = {}) {
      this.id = init.id || "plr_" + Math.random().toString(36).slice(2, 10);
      this.name = init.name || "무명선수";
      this.nationality = init.nationality || "KOR"; // 'KOR' | 'JPN' | 'USA' | 'DOM' | 'VEN' | 'TWN'
      this.origin = init.origin || "HS";            // 'HS' | 'UNIV' | 'KBO' | 'NPB' | 'AAA'

      // 포지션 및 투타 유형
      this.pos = init.pos || "SP";
      const posInfo = POSITIONS[this.pos] || POSITIONS.SP;
      this.type = init.type || posInfo.group;       // 'pitcher' | 'batter'
      this.subPos = Array.isArray(init.subPos) ? init.subPos : [];
      // [요청] 포지션 숙련도(0~1) — 주·부 포지션은 항상 100%, 세트 외 포지션 기용은 0.15부터 출장으로 성장
      this.posFam = init.posFam && typeof init.posFam === "object" ? { ...init.posFam } : {};
      this.throws = init.throws || "R";             // 'R' | 'L'
      this.bats = init.bats || "R";                 // 'R' | 'L' | 'S'(스위치)

      // 나이 및 신체/노쇠화 특성 (v16.8 계승)
      this.age = Number.isFinite(init.age) ? init.age : 20;
      this.potential = Number.isFinite(init.potential) ? init.potential : 75; // 잠재력 상한 (60~110)
      // KBO 1군·2군 등록 시즌 수 (포스팅 7시즌 요건 등). 게임 시작 시 Setup에서 나이·입단 경로로 추정해 채운다.
      this.kboSeasons = Number.isFinite(Number(init.kboSeasons)) ? Number(init.kboSeasons) : 0;
      this.iron = Boolean(init.iron);               // 늦게 늙는 몸 (5% 확률, 35세 이후 노쇠 ×0.4)
      this.lateBloom = Boolean(init.lateBloom);     // 대기만성 특성

      // 기본 능력치 (v16.8 5대 능력치 + TP 누적치)
      const keys = this.type === "pitcher" ? P_KEYS : B_KEYS;
      this.st = {};
      this.tp = {};
      keys.forEach((k) => {
        this.st[k] = clamp(Math.round((init.st && init.st[k]) ?? 50), 1, 110);
        this.tp[k] = (init.tp && init.tp[k]) ?? 0;
      });

      // 구종 배열 (투수 전용, v16.8 포맷: [{ k: "FF", m: 65 }, ...])
      this.pitches = this.type === "pitcher"
        ? (Array.isArray(init.pitches) && init.pitches.length
            ? init.pitches.map((p) => ({ k: p.k, m: clamp(Math.round(p.m), 1, 100) }))
            : [{ k: "FF", m: 55 }, { k: "SL", m: 45 }])
        : [];

      // 컨디션 및 피로도
      this.fatigue = clamp(init.fatigue ?? 0, 0, 100);
      this.cond = init.cond ?? 1.0;

      // ── 단장 모드 신규 속성 ──
      this.teamId = init.teamId || null;            // 소속 구단 ID (무소속/풀이면 null)
      this.status = init.status || "1GUN";          // '1GUN' | '2GUN' | 'YUKSEONG' | 'FOREIGN_POOL' | 'DRAFT_POOL' | 'FA'
      this.salary = init.salary ?? 3000;            // 연봉 (만원 단위, 최저연봉 3,000만원)
      this.contractYears = init.contractYears ?? 1; // 잔여 계약 연수 (1~6년)
      this.faYears = init.faYears ?? 0;             // 누적 FA 자격 연수 (고졸 8시즌 / 대졸 7시즌 시 FA 자격)
      this.serviceDaysThisYear = init.serviceDaysThisYear ?? 0; // 당해 1군 등록일수 (145일 이상 시 +1시즌)
      this.ilDaysThisSeason = init.ilDaysThisSeason ?? 0; // 당해 IL(부상자명단) 등재일수 — FA 자격 산정 시 최대 30일 소급 합산
      this.foreignAcquiredFee = init.foreignAcquiredFee ?? 0; // 외국인 계약 시 지급 이적료·계약금 (합산 캡 $4M/$1M 산입 — 신규 계약 연도에만)

      // 부상 상태 객체
      this.injury = init.injury
        ? {
            active: Boolean(init.injury.active),
            name: init.injury.name || init.injury.label || null,
            part: init.injury.part || null,
            label: init.injury.label || init.injury.name || null,
            weeksLeft: init.injury.weeksLeft || 0,
            major: Boolean(init.injury.major),
            // [수정·감사6] 세이브 라운드트립 보존 — daysLeft(일 단위 잔여)·totalWeeks(완쾌 감쇄 기준)가
            //  화이트리스트에서 빠져 로드 시 잔여일 재파생(+최대 6일)·감쇄 스킵·재활 배너 오표기가 났다.
            daysLeft: init.injury.daysLeft ?? null,
            totalWeeks: init.injury.totalWeeks ?? 0
          }
        : { active: false, name: null, part: null, label: null, weeksLeft: 0, major: false, daysLeft: null, totalWeeks: 0 };

      // 부상자 명단(IL) — 10/15/30일 선택, 시즌 최대 30일(한 선수), 연장 1회
      this.ilActive = Boolean(init.ilActive);
      this.ilType = init.ilType ?? null;
      this.ilStartDate = init.ilStartDate || null;
      this.ilRequiredDays = init.ilRequiredDays ?? 0;
      this.ilExtensionUsed = Boolean(init.ilExtensionUsed);
      this.ilPlannedDaysThisSeason = init.ilPlannedDaysThisSeason ?? 0;
      this.rehabStartDate = init.rehabStartDate || null; // 치료·재활 명단 최소 10일 유지 판정
      this.arbitrationPending = Boolean(init.arbitrationPending); // 연봉조정 신청 후 1월 30일 판정 대기

      // 스카우팅 오차 (Fog of War)
      this.scoutError = init.scoutError || {
        ovrMin: 0,
        ovrMax: 0,
        statRanges: {},
        scoutedAtLevel: 1
      };

      // 시즌 기록, 파생 지표 및 통산 기록
      this.rec = init.rec || createEmptySeasonRecord(this.type);
      this.metrics = init.metrics || null;
      this.career = Array.isArray(init.career) ? init.career : [];
      // 포스트시즌 개인 기록(연도별) — 정규시즌 rec와 분리 누적
      this.postseasonStats = init.postseasonStats && typeof init.postseasonStats === "object" ? init.postseasonStats : {};

      // 아마추어 드래프트 평가 속성 (Phase 2 연동) 및 독립리그·아시아쿼터·2군 기록 속성
      if (init.draftScore !== undefined) this.draftScore = init.draftScore;
      if (init.draftProjection !== undefined) this.draftProjection = init.draftProjection;
      if (init.prevDraftRank !== undefined) this.prevDraftRank = init.prevDraftRank;
      this.isAsianQuarter = Boolean(init.isAsianQuarter);
      this.isAsianQuarterEligible = Boolean(
        init.isAsianQuarterEligible || ["JPN", "TWN", "AUS", "CHN"].includes(this.nationality)
      );
      this.indClubName = init.indClubName || null;
      this.futuresRec = init.futuresRec || createEmptySeasonRecord(this.type);
      this.lastGrowthNote = init.lastGrowthNote || null;

      // [PART 4 & 5] 상무 피닉스 병역 상태, 비FA 다년 연장 계약, 2군 맞춤형 훈련 과제, 사기(Morale) 및 트레이드 요구 속성
      this.militaryStatus =
        init.militaryStatus ||
        (this.nationality !== "KOR" ? "EXEMPT" : this.age >= 27 ? "COMPLETED" : "UNFULFILLED");
      this.militaryDaysLeft = Number(init.militaryDaysLeft) || 0;
      this.enlistedDate = init.enlistedDate || null;
      // [복잡도 2차-13] isForcedEnlistment 필드 제거 — 전 저장소 읽기 0회(죽은 상태)
      this.isMultiYearExtended = Boolean(init.isMultiYearExtended);
      this.trainingFocus = init.trainingFocus || null; // 'VELO'|'CONTROL'|'NEW_PITCH'|'STAMINA'|'EYE'|'POWER'|'CONTACT'|'DEFENSE'
      this.morale = clamp(Number.isFinite(Number(init.morale)) ? Number(init.morale) : 78, 0, 100);
      this.tradeDemand = Boolean(init.tradeDemand);
      this.moraleReason = init.moraleReason || "구단 생활 및 출전 기회에 만족 중";

      // 초기 스카우팅 리포트 생성
      if (!init.scoutError) {
        this.updateScoutingReport(init.scoutLevel || 1);
      }
    }

    /**
     * 진정한(True) 종합 능력치(OVR) 산출 (포지션별 가중치 및 투수 구종 숙련도 반영)
     */
    getTrueOvr() {
      if (this.type === "pitcher") {
        const w = this.pos === "SP"
          ? { control: 0.26, stuff: 0.24, velo: 0.16, stamina: 0.22, movement: 0.12 }
          : { control: 0.22, stuff: 0.34, velo: 0.24, stamina: 0.06, movement: 0.14 };
        let s = 0;
        P_KEYS.forEach((k) => { s += (this.st[k] || 50) * w[k]; });
        if (this.pitches.length) {
          const top3 = this.pitches.slice().sort((a, b) => b.m - a.m).slice(0, 3);
          const pAvg = top3.reduce((acc, x) => acc + x.m, 0) / top3.length;
          s = s * 0.86 + pAvg * 0.14;
        }
        return Math.round(s);
      } else {
        const isCore = ["1B", "3B", "LF", "RF", "DH"].includes(this.pos);
        const w = isCore
          ? { contact: 0.28, power: 0.34, eye: 0.18, defense: 0.10, speed: 0.10 }
          : { contact: 0.28, power: 0.14, eye: 0.16, defense: 0.24, speed: 0.18 };
        let s = 0;
        B_KEYS.forEach((k) => { s += (this.st[k] || 50) * w[k]; });
        return Math.round(s);
      }
    }

    /**
     * 스카우트 레벨(1~5)에 따른 Fog of War(스카우팅 오차 범위) 갱신
     * - 자구단 소속('1GUN'|'2GUN'|'YUKSEONG')이고 isOwnTeam=true 이면 오차 대폭 축소
     */
    updateScoutingReport(scoutLevel = 1, isOwnTeam = false, rng = Math.random, errorMul = 1) {
      const trueOvr = this.getTrueOvr();
      // 레벨 1: ±10, 레벨 2: ±8, 레벨 3: ±6, 레벨 4: ±4, 레벨 5: ±2 (자구단은 ±1) — [C-3] 전력분석코치 있으면 폭 축소
      // [논문 반영 3-A] 비자구단 투수는 오차 ×1.4 — 김지완(2026): 투수는 리그 간 성적 전이 예측력이 낮음
      //   (2군→1군 WHIP R²≈0.11 vs 타자 OPS ≈0.94). 신규 필드·rng 호출 없음.
      const pitcherMul = !isOwnTeam && this.type === "pitcher" ? 1.4 : 1;
      const baseSpread = Math.max(1, Math.round((isOwnTeam ? 1 : Math.max(2, 12 - scoutLevel * 2)) * (errorMul || 1) * pitcherMul));
      // [수정·감사] 정밀 완료 리포트 보존 — 스카우트 파견 파이프라인(applyDailyScoutProgress)은 조사 90%+ 를
      //  isExact(정확값)로 판정하는데, 스카우트 본부 증축 재계산(refreshAllScoutingReports)이
      //  조사 96%·정밀(60~60) 리포트를 난수 범위(49~71)로 덮어써 표시(조사%)와 판정(오차범위)이 불일치했다.
      //  임계(90)는 파이프라인 isExact 와 단일 기준 — 그 미만은 기존 레벨 기반 오차 그대로(검증 04-N 계약 유지).
      const prog = clamp(Number(this.scoutProgress) || 0, 0, 100);
      const precise = !isOwnTeam && prog >= SCOUT_EXACT_PCT;
      // [수정·감사6] 조사도 기반 폭 보존 — 일일 조사(applyDailyScoutProgress)가 좁혀둔 폭을 시설 증축 등의
      //  리프레시가 레벨 폭으로 되돌려 "조사 81% / 오차 ±8" 모순·조사도 필드 소실이 났다(실측 폭 4→22).
      //  두 폭 중 작은 값을 쓰고 편향·조사도를 보존한다. 90+ 정밀 가드·투수 1.4 승수·레벨 계수는 불변.
      const prevErr = this.scoutError || null;
      const prevProg = clamp(Number(prevErr && prevErr.scoutProgress) || 0, 0, 100);
      const hasProgressRecord = prevProg > 0;
      // [수정·감사7] 기존 기록의 실제 반폭을 우선 — 아마추어(일일 조사)와 NPB(중심 고정식)가 공식이 달라도
      //  리프레시가 폭을 재확대·중심을 재추첨하지 않는다(NPB 조사 30% → ±5 유지, 실측).
      const prevHalf = prevErr && prevErr.ovrMin != null && prevErr.ovrMax != null
        ? Math.abs(Number(prevErr.ovrMax) - Number(prevErr.ovrMin)) / 2
        : null;
      const progressSpread = hasProgressRecord && !isOwnTeam
        ? Math.min(
            prevProg >= 90 ? 0 : scoutSpreadOf(prevProg),
            prevHalf != null ? Math.round(prevHalf) : 99
          )
        : null;
      const effectiveSpread = precise ? 0 : progressSpread != null ? Math.min(baseSpread, progressSpread) : baseSpread;
      // 폭 0(정밀)이면 중심도 참값으로 — 이중 필드 불일치(scoutProgress 80 vs 기록 96)에서 편향 잔존 방지
      const prevMid = prevErr && prevErr.ovrMin != null && prevErr.ovrMax != null
        ? (Number(prevErr.ovrMin) + Number(prevErr.ovrMax)) / 2
        : null;
      const bias =
        precise || effectiveSpread === 0
          ? 0
          : hasProgressRecord && prevMid != null
            ? Math.round(prevMid - trueOvr)
            : Math.round((rng() * 2 - 1) * (effectiveSpread * 0.6));
      const perceivedCenter = clamp(trueOvr + bias, 20, 110);

      // [복잡도·감사6] 범위 기록은 공용 빌더 — 스탯별 산포(precise면 0)·clamp 경계 단일 출처
      const { statRanges, ovrMin, ovrMax } = buildScoutErrorRanges(this, {
        ovrCenter: perceivedCenter,
        halfWidth: effectiveSpread,
        statOffset: precise ? 0 : "random",
        rng
      });

      this.scoutError = {
        // 조사도 기록부 필드 보존(다음 날 편향 재계산·정밀 판정 폴백이 읽음)
        ...(hasProgressRecord && prevErr ? prevErr : {}),
        bias, // [감사7] 항상 계산값 — 폭 0(정밀)이면 0으로 강제, prevErr.bias가 되살아나지 않는다
        ovrMin,
        ovrMax,
        statRanges,
        scoutedAtLevel: scoutLevel
      };
      return this.scoutError;
    }

    /**
     * 투수 ERA / WHIP 및 타자 AVG / OBP / SLG / OPS 산출 (0 나누기 NaN 방지 가드 포함)
     */
    getEra(rec = this.rec) {
      const ip = (rec && rec.ip) || 0;
      if (ip <= 0) return 0.0;
      return +(((rec.er || 0) * 9) / ip).toFixed(2);
    }

    getWhip(rec = this.rec) {
      const ip = (rec && rec.ip) || 0;
      if (ip <= 0) return 0.0;
      return +(((rec.h || 0) + (rec.bb || 0)) / ip).toFixed(2);
    }

    getAvg(rec = this.rec) {
      const ab = (rec && rec.ab) || 0;
      if (ab <= 0) return 0.0;
      return +((rec.h || 0) / ab).toFixed(3);
    }

    getObp(rec = this.rec) {
      const den = ((rec && rec.ab) || 0) + ((rec && rec.bb) || 0) + ((rec && rec.hbp) || 0) + ((rec && rec.sf) || 0);
      if (den <= 0) return 0.0;
      return +(((rec.h || 0) + (rec.bb || 0) + (rec.hbp || 0)) / den).toFixed(3);
    }

    getSlg(rec = this.rec) {
      const ab = (rec && rec.ab) || 0;
      if (ab <= 0) return 0.0;
      const h = rec.h || 0, d = rec.d || 0, t = rec.t || 0, hr = rec.hr || 0;
      const singles = Math.max(0, h - d - t - hr);
      const tb = singles + d * 2 + t * 3 + hr * 4;
      return +(tb / ab).toFixed(3);
    }

    getOps(rec = this.rec) {
      return +(this.getObp(rec) + this.getSlg(rec)).toFixed(3);
    }

    /**
     * v16.8 공식 기반 타자 wOBA식 가치 ((1.8 * OBP + SLG) / 3)
     */
    getWoba(rec = this.rec) {
      if (this.type !== "batter") return 0;
      const pa = rec.pa || 0;
      const ab = rec.ab || 0;
      if (pa <= 0 || ab <= 0) return 0;
      const h = rec.h || 0, d = rec.d || 0, t = rec.t || 0, hr = rec.hr || 0, bb = rec.bb || 0;
      const obp = (h + bb + (rec.hbp || 0)) / (ab + bb + (rec.hbp || 0) + (rec.sf || 0));
      const singles = Math.max(0, h - d - t - hr);
      const tb = singles + d * 2 + t * 3 + hr * 4;
      const slg = tb / ab;
      return +((1.8 * obp + slg) / 3).toFixed(3);
    }

    /**
     * v16.8 공식 기반 시즌 WAR 산출
     * - 투수: ((5.10 - ERA) * IP / 9) / 9.2 + (SV * 0.035 + HLD * 0.02)
     * - 타자: ((wOBA - 0.315) / 1.40) * (PA / 10) + 포지션 보정 + 수비 보정 + 도루 보정
     */
    getWar(rec = this.rec) {
      if (this.type === "pitcher") {
        const ip = rec.ip || 0;
        if (ip <= 0) return 0;
        const era = ((rec.er || 0) * 9) / ip;
        const replacementEra = 5.10;
        const w = ((replacementEra - era) * (ip / 9)) / 9.2 + (rec.sv || 0) * 0.035 + (rec.hld || 0) * 0.02;
        return +clamp(w, -2.0, 11.0).toFixed(2);
      } else {
        const pa = rec.pa || 0;
        const ab = rec.ab || 0;
        if (pa <= 0 || ab <= 0) return 0;
        const woba = this.getWoba(rec);
        const batRuns = ((woba - 0.315) / 1.40) * (pa / 10);
        const posMeta = POSITIONS[this.pos] || POSITIONS.DH;
        const posAdj = (posMeta.warAdj || 0) * (pa / 600);
        const defAdj = ((this.st.defense || 50) - (posMeta.reqDef || 50)) * 0.012 * (pa / 600);
        const sbAdj = (rec.sb || 0) * 0.018 - (rec.cs || 0) * 0.030;
        return +clamp(batRuns + posAdj + defAdj + sbAdj, -2.0, 12.0).toFixed(2);
      }
    }

    /**
     * 시즌 종료 후 연간 성장 (노쇠화 이전에 적용)
     * - 성장량(OVR) = (잠재력 - 현재 OVR) × 나이별 성장률(GROWTH.rateByAge) × 출전 보정 × 무작위(0.5~1.5)
     *   출전 보정: 1군 주전(타석 300+ / 투구 80이닝+) 1.25 · 1군 1.0 · 2군·상무 0.85 · 그 외 0.7
     * - 각성(breakout) 6% (25세 이하 9%): 성장량 ×GROWTH.breakoutMul / 정체(bust) 7%: 성장 없음
     * - GROWTH.eliteSlowdownAt 이상은 성장 둔화 (95는 드물게, 100은 기적)
     * - 능력치별 상한 = min(110, 잠재력 + 6). OVR 가중치가 큰 능력치부터 우선 성장
     */
    applyYearlyDevelopment(rng = Math.random, options = {}) {
      const age = this.age || 20;
      const G = options.growth || GROWTH;
      const rateRow = G.rateByAge.find(([maxAge]) => age <= maxAge);
      const rate = rateRow ? rateRow[1] : 0;
      const startOvr = this.getTrueOvr();
      const headroom = (this.potential || 75) - startOvr;
      if (rate <= 0 || headroom <= 0) return { gain: 0, breakout: false, bust: false };

      const rec = this.rec || {};
      const regular = this.type === "pitcher" ? (rec.ip || 0) >= 80 : (rec.pa || 0) >= 300;
      const status = options.status || this.status;
      const playMul = regular ? 1.25 : status === "1GUN" ? 1.0 : status === "2GUN" || status === "MILITARY" ? 0.85 : 0.7;

      const roll = rng();
      const breakoutP = age <= 25 ? 0.06 : 0.04;
      const bust = roll < 0.13;
      const breakout = !bust && roll < 0.13 + breakoutP;
      if (bust) return { gain: 0, breakout: false, bust: true };

      // 잠재력 최상위(슈퍼스타 재목)는 둔화 없이 더 빠르게 성장
      const isPrime = (this.potential || 0) >= (G.primePotential || 999);
      let gainTarget = headroom * rate * playMul * (0.5 + rng()) * (breakout ? G.breakoutMul : 1) * (isPrime ? G.primeRateMul || 1 : 1);
      if (startOvr >= G.eliteSlowdownAt + (isPrime ? 2 : 0)) gainTarget *= G.eliteSlowdownMul;
      const targetOvr = Math.min(this.potential, startOvr + Math.max(0, Math.round(gainTarget)));
      if (targetOvr <= startOvr) return { gain: 0, breakout, bust: false };

      const keys = this.type === "pitcher" ? P_KEYS : B_KEYS;
      const shape = GROWTH_CAP_SHAPE[this.type === "pitcher" ? "pitcher" : ["1B", "3B", "LF", "RF", "DH"].includes(this.pos) ? "batterCore" : "batterUp"] || {};
      const baseCap = (this.potential || 75) + 6;
      const capAt = (k) => Math.min(110, baseCap + (shape[k] || 0));
      let guard = 0;
      while (this.getTrueOvr() < targetOvr && guard++ < 80) {
        // 상한까지 여유가 큰 능력치일수록 우선 성장
        const room = keys.map((k) => Math.max(0, capAt(k) - (this.st[k] || 50)));
        const totalRoom = room.reduce((a, b) => a + b, 0);
        if (totalRoom <= 0) break;
        let r = rng() * totalRoom;
        let idx = 0;
        while (idx < keys.length - 1 && r >= room[idx]) {
          r -= room[idx];
          idx += 1;
        }
        this.st[keys[idx]] = clamp((this.st[keys[idx]] || 50) + 1, 20, capAt(keys[idx]));
        // 투수는 구종 숙련도도 함께 성장 (OVR의 14%)
        if (this.type === "pitcher" && Array.isArray(this.pitches) && this.pitches.length && guard % 2 === 0) {
          const top = this.pitches.slice().sort((a, b) => b.m - a.m)[0];
          top.m = clamp((top.m || 50) + 1, 20, 100);
        }
      }
      const gain = this.getTrueOvr() - startOvr;
      if (gain > 0) {
        this.lastGrowthNote = breakout ? `[각성 시즌] 연간 성장 OVR +${gain}` : `연간 성장 OVR +${gain}`;
      }
      return { gain, breakout, bust: false };
    }

    /**
     * v16.8 공식 기반 비시즌 연령별 노쇠화(Decay) 적용
     */
    applyAgingDecay(rng = Math.random) {
      const keys = this.type === "pitcher" ? P_KEYS : B_KEYS;
      const lateMul = this.lateBloom ? 0.35 : 1.0;
      const ironMul = this.iron && this.age >= 35 ? DECAYP.ironMul : 1.0;
      const drops = {};

      keys.forEach((k) => {
        const raw = decayAt(k, this.age) * lateMul * ironMul;
        if (raw <= 0) return;
        const roll = 0.55 + rng() * 0.90;
        const dec = Math.round(raw * roll);
        if (dec > 0) {
          this.st[k] = clamp(this.st[k] - dec, 20, 110);
          drops[k] = dec;
        }
      });
      // [요청 7] 33세 이후에는 잠재력도 현재 능력(OVR) 쪽으로 수렴하며 점점 떨어진다 (에이징 커브)
      if (this.age >= 33) {
        const ovrNow = typeof this.getTrueOvr === "function" ? this.getTrueOvr() : 70;
        const potDrop = Math.max(2, (this.age - 32) * 2);
        this.potential = clamp(Math.min(this.potential, Math.max(ovrNow, (this.potential || ovrNow) - potDrop)), 50, 108);
      }

      return drops;
    }
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 4. Team 클래스 정의 (KBO 10개 구단)
   * ═══════════════════════════════════════════════════════════════════════ */
  /** [T2 조각 4] 배번 배정용 결정적 해시(문자열 → 32bit) — 난수 대신 사용(초기 생성 난수열 무이동) */
  const hashCode = (s) => {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    return h;
  };

  class Team {
    /**
     * @param {Object} init
     */
    constructor(init = {}) {
      this.id = init.id || "KIA";
      this.name = init.name || "광주 고양이즈";
      this.futuresName = init.futuresName || "함평 고양이즈";
      this.city = init.city || "광주";
      this.park = init.park || { name: "광주 챔피언스필드", hr: 1.020, xbh: 1.020, hit: 1.015, dome: false };

      // 재정 및 구단 운영 지표
      this.budget = Number.isFinite(Number(init.budget)) ? Number(init.budget) : 3500000; // 구단 예산 (만원 단위: 3,500,000 = 350억)
      this.ownerTrust = clamp(init.ownerTrust ?? 60, 0, 100); // 구단주 신임도 (0~100)
      this.fanRatio = clamp(init.fanRatio ?? 55, 0, 100);     // 팬 민심 (0~100)
      // [논문 반영 2026-11-03] 팀 고유 팬 베이스(허태성·오민석 2025 Fig.3 압축) — 주간 팬심 회귀 목표.
      //   구세이브는 null — gm-setup › FAN_BASE_BY_TEAM 폴백으로 해석.
      this.fanBase = Number.isFinite(Number(init.fanBase)) ? Number(init.fanBase) : null;

      // 코칭스태프 (감독 + coaches[] 평면 배열 + 투수·타격 파생 슬롯) — 2026-11-02 사용자 지시로 2026 실명 시드 적용,
      // 기존 가상 기본값은 시드 미적용 구단·후보 풀용 폴백
      this.coachingStaff = init.coachingStaff || {
        manager: {
          name: "한도훈",
          style: "균형", // '육성' | '윈나우' | '데이터' | '균형'
          tacticsBonus: 1.02,
          salary: 5000
        },
        pitchingCoach: {
          name: "구태준",
          specialty: "control", // 중점 육성 능력치
          trainBonus: 1.08,
          injuryPrevention: 0.94,
          salary: 2200
        },
        hittingCoach: {
          name: "마동현",
          specialty: "contact",
          trainBonus: 1.08,
          clutchBonus: 1.03,
          salary: 2200
        }
      };

      // 로스터: 1군(시기별 29/30/34), 2군(30명), 육성선수(rosterDev), 6주 장기부상 외국인 재활명단(foreignRehabList), 상무 군보류 명단(militaryList)
      this.roster1G = Array.isArray(init.roster1G) ? init.roster1G.map((p) => (p instanceof Player ? p : new Player(p))) : [];
      this.roster2G = Array.isArray(init.roster2G) ? init.roster2G.map((p) => (p instanceof Player ? p : new Player(p))) : [];
      this.rosterDev = Array.isArray(init.rosterDev) ? init.rosterDev.map((p) => (p instanceof Player ? p : new Player(p))) : [];
      this.foreignRehabList = Array.isArray(init.foreignRehabList)
        ? init.foreignRehabList.map((p) => (p instanceof Player ? p : new Player(p)))
        : [];
      this.militaryList = Array.isArray(init.militaryList)
        ? init.militaryList.map((p) => (p instanceof Player ? p : new Player(p)))
        : [];

      // [PART 4 & 5] 구단 3대 인프라 시설 레벨(Lv.1~5), 비FA 다년 계약 내역, 경쟁균형세 내역, 보호선수 명단(20인/25인/35인), 구장 개조 내역
      this.facilities = init.facilities || {
        rehabCenter: 1,
        biomechLab: 1,
        scoutHq: 1
      };
      this.nonFAExtensions = Array.isArray(init.nonFAExtensions) ? init.nonFAExtensions : [];
      this.luxuryTaxHistory = Array.isArray(init.luxuryTaxHistory) ? init.luxuryTaxHistory : [];
      this.customProtectedIds = init.customProtectedIds || {
        FA_20: [],
        FA_25: [],
        DRAFT_35: []
      };
      this.parkRemodelHistory = Array.isArray(init.parkRemodelHistory) ? init.parkRemodelHistory : [];
      // [규약 제9조 ①] 시즌 중 외국인(2회)·아시아쿼터(1회) 추가등록 횟수 추적
      this.seasonForeignRepl = init.seasonForeignRepl && typeof init.seasonForeignRepl === "object" ? init.seasonForeignRepl : null;

      // 시즌 팀 성적 (1군 및 2군 퓨처스리그)
      this.record = init.record || { w: 0, l: 0, d: 0, rs: 0, ra: 0 };
      this.futuresRecord = init.futuresRecord || { w: 0, l: 0, d: 0, rs: 0, ra: 0 };

      // [T2 조각 4·5] 영구결번 — [{number, playerId, name, year}] (레전드 은퇴 시 등록 — 조각 5)
      this.retiredNumbers = Array.isArray(init.retiredNumbers) ? init.retiredNumbers : [];
    }

    /**
     * [T2 조각 4] 배번 부여 — 팀 내 유일 1~99. id 해시 기반(난수 0 — 초기 생성 난수열 무이동) + 선형 탐사.
     * 영구결번(this.retiredNumbers)은 건너뛴다. 이미 유효한 번호가 있으면 그대로(멱등).
     * 99석 소진 시 null(무번호 — 표시 생략, 결번 대상 아님).
     */
    assignNumber(player) {
      if (!player) return null;
      if (Number.isInteger(player.number) && player.number >= 1 && player.number <= 99) return player.number;
      const used = new Set();
      [...this.roster1G, ...this.roster2G, ...this.rosterDev, ...(this.militaryList || []), ...(this.foreignRehabList || [])].forEach((p) => {
        if (p && p !== player && Number.isInteger(p.number)) used.add(p.number);
      });
      (this.retiredNumbers || []).forEach((r) => {
        if (r && Number.isInteger(r.number)) used.add(r.number);
      });
      let n = (hashCode(String(player.id || player.name || "?")) % 99) + 1;
      for (let i = 0; i < 99 && used.has(n); i++) n = (n % 99) + 1;
      player.number = used.has(n) ? null : n;
      return player.number;
    }

    /**
     * 구단 전체 소속 선수 배열 반환
     */
    getAllPlayers() {
      return [...this.roster1G, ...this.roster2G, ...this.rosterDev];
    }

    /**
     * [C-3 → 요청] 코치 효과 배수 — 이제 '역할 존재=고정'이 아니라 각 코치의 개별 특성 합이다.
     *  benchMul(전술·경기운영) / stealErrorMul(주루·작전) / csBoost(배터리 도루저지) /
     *  rehabSpeed(재활 가속 확률) / scoutErrorMul(전력분석 오차 축소) / devGrowthMul(유망주 육성) /
     *  defGrowthMul(수비 훈련) / pitTrainMul·hitTrainMul(퓨처스 투수·타자 성장). 키별 상한 적용.
     */
    getCoachEffect(key) {
      const coaches = (this.coachingStaff && Array.isArray(this.coachingStaff.coaches)) ? this.coachingStaff.coaches : [];
      const table = computeCoachEffects(coaches);
      return table[key] != null ? table[key] : 1.0;
    }

    /**
     * 구단 선수단 + 코칭스태프 총 연봉(Payroll, 만원 단위) 계산
     */
    getTotalPayroll() {
      const playerPay = this.getAllPlayers().reduce((sum, p) => sum + (p.salary || 0), 0);
      const staff = this.coachingStaff || {};
      // [C-2] 감독 연봉은 salary(캠프 교체) 또는 annualSalaryManwon(실명 시드) 폴백.
      //      coaches[]의 pitching/hitting role은 파생 슬롯이 이미 대변하므로 이중 계산에서 제외.
      const hasSlots = Boolean(staff.pitchingCoach || staff.hittingCoach);
      const managerPay = staff.manager
        ? (staff.manager.salary != null ? staff.manager.salary : staff.manager.annualSalaryManwon) || 0
        : 0;
      const coachPay = (Array.isArray(staff.coaches) ? staff.coaches : [])
        .filter((c) => !(hasSlots && (c.role === "pitching" || c.role === "hitting")))
        .reduce((s, c) => s + (c.salary || 0), 0);
      const staffPay =
        managerPay +
        ((staff.pitchingCoach && staff.pitchingCoach.salary) || 0) +
        ((staff.hittingCoach && staff.hittingCoach.salary) || 0) +
        coachPay;
      return playerPay + staffPay;
    }

    /**
     * 가용 잔여 예산(만원 단위) 반환
     */
    getAvailableBudget() {
      return this.budget - this.getTotalPayroll();
    }

    /**
     * 선수 엔트리 이동 ('1GUN' | '2GUN' | 'YUKSEONG')
     * - [규정 6] 외국인 선수는 육성군(rosterDev / 'YUKSEONG')에 절대 등록할 수 없음 (1군 또는 2군만 가능)
     */
    movePlayerStatus(playerId, targetStatus) {
      const all = this.getAllPlayers();
      const target = all.find((p) => p.id === playerId);
      if (!target) return { ok: false, reason: "선수를 찾을 수 없습니다." };

      if (targetStatus === "YUKSEONG" && target.nationality && target.nationality !== "KOR") {
        return {
          ok: false,
          reason: "외국인 선수는 육성군(YUKSEONG)에 등록할 수 없습니다. (1군 또는 2군만 가능)"
        };
      }

      // [규약] 시기별 1군 정원(29/30/34) — advanceDays가 탑재한 entryLimits(없으면 정규 29)
      const entryLimit1G = (this.entryLimits && this.entryLimits.register) || 29;
      if (targetStatus === "1GUN" && this.roster1G.length >= entryLimit1G && target.status !== "1GUN") {
        return { ok: false, reason: `1군 엔트리 정원(${entryLimit1G}명)이 가득 찼습니다.` };
      }
      if (targetStatus === "2GUN" && this.roster2G.filter((x) => !x.ilActive).length >= 30 && target.status !== "2GUN") {
        return { ok: false, reason: "2군 엔트리 정원(30명)이 가득 찼습니다." };
      }

      this.roster1G = this.roster1G.filter((p) => p.id !== playerId);
      this.roster2G = this.roster2G.filter((p) => p.id !== playerId);
      this.rosterDev = this.rosterDev.filter((p) => p.id !== playerId);

      target.status = targetStatus;
      if (targetStatus === "1GUN") this.roster1G.push(target);
      else if (targetStatus === "2GUN") this.roster2G.push(target);
      else this.rosterDev.push(target);

      return { ok: true, player: target };
    }

    /**
     * 영입/이적 수용 배치 — 정원 규정(1군≤29·2군≤30·육성군 국내 전용)을 지키며 자리를 만든다.
     *   ①선호 레벨(1군 기본) 여유 → 배치  ②2군 여유 → 2군  ③2군 만원이면 국내 최저 OVR을 육성군으로 내림(FA 배치와 같은 캐스케이드)
     *   ④그래도 자리 없음(2군 전원 외국인 — 이론상)이면 국내는 육성군, 외국인은 기존 동작(2군) 유지.
     * preferred: "1GUN"(기본) | "2GUN" — 이적 칩처럼 합류 레벨이 고정된 경로용.
     * 2026-10-28: 자가진단 간헐 HARD_FAIL(2군 31명) 원인 = 각 영입 경로가 2군 정원을 검사하지 않던 것 — 단일 출처로 통합.
     */
    enlistPlayer(player, preferred = "1GUN") {
      if (!player) return { ok: false, reason: "선수 없음" };
      if (this.roster1G.some((p) => p.id === player.id) || this.roster2G.some((p) => p.id === player.id) || this.rosterDev.some((p) => p.id === player.id)) {
        return { ok: true, level: player.status || null, already: true };
      }
      // [T2 조각 4] 배번 — 미보유 시 부여 + 새 팀 내 중복이면 재배정(트레이드 등 이적은 번호가 따라온다)
      this.assignNumber(player);
      if (Number.isInteger(player.number)) {
        const allN = [...this.roster1G, ...this.roster2G, ...this.rosterDev, ...(this.militaryList || []), ...(this.foreignRehabList || [])];
        if (allN.some((p) => p !== player && p.number === player.number)) {
          player.number = null;
          this.assignNumber(player);
        }
      }
      // [수정·감사] 말소 10일 잠금(registeredOutDate)·IL 등재 선수는 1군 즉시 배치 금지 —
      //  트레이드·영입 공용 배치(enlistPlayer)가 잠금·IL 게이트를 우회하던 마지막 관문을 여기서 닫는다(2군/육성으로 배치).
      if (
        preferred === "1GUN" &&
        !player.registeredOutDate &&
        !player.ilActive &&
        this.roster1G.length < ((this.entryLimits && this.entryLimits.register) || 29)
      ) {
        player.status = "1GUN";
        this.roster1G.push(player);
        return { ok: true, level: "1GUN" };
      }
      if (this.roster2G.filter((x) => !x.ilActive).length < 30) {
        player.status = "2GUN";
        this.roster2G.push(player);
        return { ok: true, level: "2GUN" };
      }
      const demote = this.roster2G
        .filter((p) => p.nationality === "KOR" && !p.ilActive)
        .sort((a, b) => a.getTrueOvr() - b.getTrueOvr())[0];
      if (demote) {
        this.roster2G = this.roster2G.filter((p) => p.id !== demote.id);
        demote.status = "YUKSEONG";
        this.rosterDev.push(demote);
        player.status = "2GUN";
        this.roster2G.push(player);
        return { ok: true, level: "2GUN", demoted: demote.id };
      }
      if (player.nationality === "KOR") {
        player.status = "YUKSEONG";
        this.rosterDev.push(player);
        return { ok: true, level: "YUKSEONG" };
      }
      player.status = "2GUN";
      this.roster2G.push(player);
      return { ok: true, level: "2GUN", overflow: true };
    }
  }

  const TEAM_ID_ALIASES = {
    SAMSUNG: "SAM",
    DOOSAN: "DOO",
    LOTTE: "LOT",
    HANWHA: "HAN",
    KIWOOM: "KIW",
    HEROES: "KIW",
    BEARS: "DOO",
    LIONS: "SAM",
    GIANTS: "LOT",
    EAGLES: "HAN",
    TIGERS: "KIA",
    TWINS: "LG",
    WIZ: "KT",
    LANDERS: "SSG",
    DINOS: "NC"
  };

  function normalizeTeamId(id) {
    if (!id) return "KIA";
    const upper = String(id).trim().toUpperCase();
    return TEAM_ID_ALIASES[upper] || upper;
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 5. GMGameContext 클래스 정의 (전체 게임 상태)
   * ═══════════════════════════════════════════════════════════════════════ */
  class GMGameContext {
    /**
     * @param {Object} init
     */
    constructor(init = {}) {
      this.version = "1.0.0";
      this.slotId = init.slotId || "slot_1";
      this.userTeamId = normalizeTeamId(init.userTeamId || "KIA");
      this.startYear = init.startYear || 2025;
      this.currentYear = init.currentYear || this.startYear || 2025;
      this.currentWeek = init.currentWeek || 1;
      this.currentDate = init.currentDate || `${this.currentYear}-01-01`;
      this.scoutLevel = clamp(init.scoutLevel ?? 1, 1, 5); // 스카우트 팀 역량 (1~5단계)
      this.gmProfile = init.gmProfile || {
        name: "김단장",
        trait: "DATA_ANALYST",
        traitLabel: "데이터 분석가"
      };
      // [규정 1] 단장 초기 계약: 3년 총액 8억 원 (계약금 2억 원 + 연봉 2억 원) 고정
      this.gmContract = init.gmContract || {
        yearsTotal: 3,
        yearsLeft: 3,
        startYear: this.startYear,
        endYear: this.startYear + 2,
        signingBonus: 20000,   // 계약금 2억 원 (20,000만 원)
        annualSalary: 20000,   // 연봉 2억 원 (20,000만 원)
        totalAmount: 80000,    // 총액 8억 원 (80,000만 원)
        status: "ACTIVE"
      };
      // [규정 4] 고교 1~3학년 및 대학 리그 스카우트 파견 현황
      // [수정·감사] 기본 배정도 정원(시설 Lv1 = 3명) 정합 — 기존 기본 합 5 vs 정원 3~4 로 "5/3명" 과배정 표시가 있었다
      this.scoutDispatch = init.scoutDispatch || {
        maxScouts: 3,
        allocation: { HS_1: 1, HS_2: 0, HS_3: 1, UNIV: 1, IND: 0 }
      };
      this.releasedForeignArchives = Array.isArray(init.releasedForeignArchives)
        ? init.releasedForeignArchives
        : [];
      this.tradeHistory = Array.isArray(init.tradeHistory) ? init.tradeHistory : [];
      this.tradedPicks = Array.isArray(init.tradedPicks) ? init.tradedPicks : [];
      this.budgetRequestCountThisYear = Number(init.budgetRequestCountThisYear) || 0;
      this.releasedCountThisYear = Number(init.releasedCountThisYear) || 0;
      this.negotiationDiscount = Number.isFinite(init.negotiationDiscount)
        ? init.negotiationDiscount
        : this.gmProfile && this.gmProfile.trait === "NEGOTIATOR"
          ? 0.05
          : 0;

      this.kboTeams = Array.isArray(init.kboTeams)
        ? init.kboTeams.map((t) => (t instanceof Team ? t : new Team(t)))
        : [];
      this.npbPool = Array.isArray(init.npbPool)
        ? init.npbPool.map((p) => (p instanceof Player ? p : new Player(p)))
        : [];
      this.draftPool = Array.isArray(init.draftPool)
        ? init.draftPool.map((p) => (p instanceof Player ? p : new Player(p)))
        : [];
      this.faPool = Array.isArray(init.faPool)
        ? init.faPool.map((p) => (p instanceof Player ? p : new Player(p)))
        : [];
      // [감사3] MLB 포스팅 진출자 잔존 명단 — 시상 후보 풀(seasonAwardRows)용. 구세이브엔 필드가 없다(빈 배열 폴백).
      this.postingPool = Array.isArray(init.postingPool)
        ? init.postingPool.map((p) => (p instanceof Player ? p : new Player(p)))
        : [];
      this.standings = Array.isArray(init.standings) ? init.standings : [];
      this.weeklyLogs = Array.isArray(init.weeklyLogs) ? init.weeklyLogs : [];

      // [PART 4 & 5] 포스트시즌 히스토리, 격년 2차 드래프트 히스토리, 경쟁균형세 페널티, MLB 포스팅 히스토리, 오늘의 할 일 로그
      // [규약] 연봉조정 절차 — 12월 신청분은 pending으로 보관하고 1월 30일 위원회에서 일괄 판정한다.
      this.pendingArbitrationCases = Array.isArray(init.pendingArbitrationCases) ? init.pendingArbitrationCases : [];
      this.arbitrationResults = Array.isArray(init.arbitrationResults) ? init.arbitrationResults : [];
      this.postseasonHistory = Array.isArray(init.postseasonHistory) ? init.postseasonHistory : [];
      this.biennialDraftHistory = Array.isArray(init.biennialDraftHistory) ? init.biennialDraftHistory : [];
      this.secondaryDraftProtectLockedYear = init.secondaryDraftProtectLockedYear || null;
      this.secondaryDraftLive = init.secondaryDraftLive || null;
      this.postseasonLive = init.postseasonLive || null;
      this.recentDailyGames = Array.isArray(init.recentDailyGames) ? init.recentDailyGames : [];
      this._activeWeekSim = init._activeWeekSim || null;
      this.luxuryTaxPenalties = init.luxuryTaxPenalties || null;
      this.postingHistory = Array.isArray(init.postingHistory) ? init.postingHistory : [];
      this.assistantLogs = Array.isArray(init.assistantLogs) ? init.assistantLogs : [];
    }

    /**
     * 유저가 맡은 구단 객체 반환
     */
    getUserTeam() {
      const target = normalizeTeamId(this.userTeamId);
      return this.kboTeams.find((t) => t.id === target) || this.kboTeams[0] || null;
    }

    /**
     * 구단 ID로 특정 KBO 구단 객체 반환
     */
    getTeam(teamId) {
      const target = normalizeTeamId(teamId);
      return this.kboTeams.find((t) => t.id === target) || null;
    }

    /**
     * 스카우트 레벨 변경 시 전체 선수 스카우팅 오차(Fog of War) 일괄 재계산
     */
    refreshAllScoutingReports(rng = Math.random) {
      this.kboTeams.forEach((team) => {
        const isOwn = team.id === this.userTeamId;
        const errMul = team.getCoachEffect ? team.getCoachEffect("scoutErrorMul") : 1; // [C-3] 전력분석코치
        team.getAllPlayers().forEach((p) => p.updateScoutingReport(this.scoutLevel, isOwn, rng, errMul));
      });
      this.npbPool.forEach((p) => p.updateScoutingReport(this.scoutLevel, false, rng));
      this.draftPool.forEach((p) => p.updateScoutingReport(this.scoutLevel, false, rng));
      this.faPool.forEach((p) => p.updateScoutingReport(this.scoutLevel, false, rng));
    }

    /**
     * 브라우저 LocalStorage 저장 (Serverless Client-Side)
     */
    saveToStorage(storageKey = "kbo_gm_context_v1") {
      if (typeof localStorage === "undefined") return false;
      try {
        localStorage.setItem(storageKey, JSON.stringify(this));
        return true;
      } catch (e) {
        return false;
      }
    }
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 6. 초기 샘플 데이터 생성기 (Init Generator)
   *    - KBO 10개 구단 (구단별 1군 29명(시기별 29~34) + 2군 30명 + 육성 8명 = 67명, 총 670명)
   *    - NPB/해외 외국인 후보군 300명
   *    - 고교/대학 신인 드래프트 풀 200명
   * ═══════════════════════════════════════════════════════════════════════ */
  // [PDF 조사 반영] 성씨 비중(통계청 인구총조사 기준) + 희귀 성씨
  const KOR_SUR_W = [["김", 215], ["이", 147], ["박", 84], ["최", 47], ["정", 44], ["강", 24], ["조", 21], ["윤", 20], ["장", 20], ["임", 17], ["한", 16], ["오", 15], ["서", 15], ["신", 15], ["권", 14], ["황", 14], ["안", 14], ["송", 14], ["전", 11], ["홍", 11]];
  const KOR_SUR_RARE = ["구", "배", "백", "허", "남", "문", "손", "양", "노", "하", "곽", "성", "차", "주", "우", "민", "진", "지", "엄", "채", "원", "천", "방", "공", "현", "함", "변", "염", "여", "추", "도", "소", "석", "선", "설", "마", "길", "연", "위", "표", "명", "기", "반", "라", "왕", "금", "옥", "육", "인"];
  // [PDF 조사 반영] 세대별 남성 이름 목록 (1980/1990/2000년대생)
  const KOR_GIV = {
    old80: "지훈 현우 성민 정훈 동현 민석 준호 성현 영민 진우 재현 승현 영호 상훈 정민 준석 성진 민호 동욱 병철 태웅 용준 재용 철수 승원".split(" "),
    old90: "민수 지후 도현 민재 준영 성민 현우 건우 승현 우진 동현 재민 성현 지민 준서 정우 태현 민우 찬영 현준 태민 상민 재원 승민".split(" "),
    young00: "민준 서준 하준 도윤 시우 주원 하민 지호 준서 건우 예준 현우 우진 도현 지훈 성현 건호 지안 민재 시윤 유준 정우 승우 태윤 승현".split(" "),
    single: "호 훈 현 항".split(" "),
    compoundSur: ["황보", "선우", "남궁", "제갈"]
  };
  // [PDF 조사 반영] 실존 유명 선수 이름 조합은 생성 제외
  const EXCLUDED_NAMES = new Set(["선동열", "최동원", "이승엽", "박찬호", "류현진", "추신수", "이정후", "김하성", "양현종", "김광현", "최정", "양의지", "노시환", "원태인"]);
  const JPN_SUR = ["사토", "스즈키", "다카하시", "다나카", "와타나베", "이토", "야마모토", "나카무라", "고바야시", "가토", "요시다", "야마구치", "마쓰모토", "이노우에", "기무라"];
  const JPN_GIV = ["쇼타", "렌", "하루토", "유토", "소타", "유마", "다이키", "카이토", "리쿠", "겐타", "다쿠미", "료", "고키", "유키", "하야토"];
  const TWN_SUR = ["왕", "천", "린", "리", "장", "차오", "궈", "쉬", "황", "저우"];
  const TWN_GIV = ["옌청", "즈위안", "자하오", "보웨이", "천웨이", "하오위", "정위안", "이웨이", "쥔제", "밍위"];
  const WEST_FIRST = ["오스틴", "케이시", "에릭", "제임스", "카일", "타일러", "브랜든", "코디", "아리엘", "라울", "펠릭스", "요니", "길예르모", "멜", "빅터", "제이콥", "에런", "워커", "트레이", "밋치"];
  const WEST_LAST = ["딘", "켈리", "페디", "뷰캐넌", "알칸타라", "수아레즈", "미란다", "반즈", "산체스", "소크라테스", "에레디아", "로하스", "데이비슨", "위즈덤", "레이예스", "페라자", "후라도", "디아즈", "카스트로", "아빌라", "윌커슨", "페덱", "짐머맨", "벤자민", "네일", "로페스", "가르시아", "마르티네스", "에르난데스", "밀러", "곤살레스", "스미스", "존슨", "윌리엄스", "데이비스", "윌슨", "앤더슨", "테일러", "토마스", "무어", "잭슨", "마틴", "페레스", "톰슨", "화이트", "해리스", "클라크", "루이스", "로빈슨", "워커", "라이트", "킹", "그린", "애덤스", "넬슨", "로드리게스", "고메스", "페냐", "크루즈", "로사리오", "라미레스", "산토스", "플로레스", "산타나", "모랄레스", "카스티요", "히메네스", "게레로", "오르티스", "데라크루즈", "카브레라", "폴랑코", "블랑코", "실바", "토레스", "멘도사", "로메로", "구티에레스", "나바로", "바르가스", "수크레", "아쿠냐", "에스코바르", "마차도", "론돈", "구리엘", "아브레우", "몬카다", "로베르트", "아로사레나", "솔레르", "채프먼", "모레혼", "이글레시아스", "푸이그", "데스파이네", "알바레스", "메사", "이바녜스", "레온"];

  const SECONDARY_PITCH_POOL = ["SL", "CB", "CH", "FK", "SP", "FC", "FT", "SW", "SI", "PC"];

  function pickWeightedRng(pairs, rng) {
    let total = 0;
    for (const p of pairs) total += p[1];
    let r = rng() * total;
    for (const p of pairs) if ((r -= p[1]) < 0) return p[0];
    return pairs[0][0];
  }

  // [PDF 조사 반영] 한국인 이름: 가중 성씨 + 세대별 이름(2음절 98.6% · 외자 1.1% · 복성 0.3%)
  function genKoreanName(age = 25, rng = Math.random) {
    for (let attempt = 0; attempt < 8; attempt++) {
      const sur = rng() < 0.95 ? pickWeightedRng(KOR_SUR_W, rng) : pick(KOR_SUR_RARE, rng);
      const roll = rng();
      if (roll < 0.011) { const nm = `${sur}${pick(KOR_GIV.single, rng)}`; if (!EXCLUDED_NAMES.has(nm)) return nm; continue; }
      if (roll < 0.014) { const nm = `${pick(KOR_GIV.compoundSur, rng)}${pick(KOR_GIV.young00, rng)}`; if (!EXCLUDED_NAMES.has(nm)) return nm; continue; }
      const pool = age <= 25 ? KOR_GIV.young00 : age <= 33 ? KOR_GIV.old90 : KOR_GIV.old80;
      const nm = `${sur}${pick(pool, rng)}`;
      if (!EXCLUDED_NAMES.has(nm)) return nm;
    }
    return `${pick(KOR_SUR_W, rng)[0]}${pick(KOR_GIV.young00, rng)}`;
  }

  // [이름 조사 반영] KBO 등록명 관행: 한국=성+이름 / 일본·대만=풀네임 / 미주·중남미=성(Last)만
  function randomName(nat = "KOR", rng = Math.random, age = 25) {
    if (nat === "KOR") return genKoreanName(age, rng);
    if (nat === "JPN") return `${pick(JPN_SUR, rng)} ${pick(JPN_GIV, rng)}`;
    if (nat === "TWN") return `${pick(TWN_SUR, rng)}${pick(TWN_GIV, rng)}`;
    return pick(WEST_LAST, rng);
  }

  function generatePitches(baseOvr, rng = Math.random) {
    const pitches = [{ k: "FF", m: clamp(Math.round(baseOvr + randInt(-6, 10, rng)), 35, 98) }];
    const count = randInt(2, 4, rng);
    const used = new Set(["FF"]);
    while (pitches.length < count) {
      const pk = pick(SECONDARY_PITCH_POOL, rng);
      if (used.has(pk)) continue;
      used.add(pk);
      pitches.push({ k: pk, m: clamp(Math.round(baseOvr - 6 + randInt(-10, 10, rng)), 25, 95) });
    }
    return pitches;
  }

  function generatePlayer({
    pos,
    status,
    teamId = null,
    tierMean = 70,
    tierSpread = 8,
    ageRange = [20, 35],
    nationality = "KOR",
    origin = "KBO",
    scoutLevel = 1,
    isOwnTeam = false,
    rng = Math.random
  }) {
    const posMeta = POSITIONS[pos] || POSITIONS.SP;
    const type = posMeta.group;
    const keys = type === "pitcher" ? P_KEYS : B_KEYS;
    const age = randInt(ageRange[0], ageRange[1], rng);

    const st = {};
    keys.forEach((k) => {
      let bonus = 0;
      if (pos === "SP" && k === "stamina") bonus = 7;
      if ((pos === "CP" || pos === "RP") && (k === "stuff" || k === "velo")) bonus = 5;
      if (["C", "SS", "2B", "CF"].includes(pos) && k === "defense") bonus = 6;
      if (["1B", "3B", "LF", "RF", "DH"].includes(pos) && k === "power") bonus = 6;
      st[k] = clamp(Math.round(tierMean + bonus + (rng() * 2 - 1) * tierSpread), 32, 105);
    });

    const ovrEstimate = keys.reduce((a, k) => a + st[k], 0) / keys.length;
    const potential = clamp(Math.round(ovrEstimate + Math.max(0, (27 - age) * 1.8) + randInt(0, 12, rng)), Math.round(ovrEstimate), 100);

    // 연봉 및 FA 연차 계산
    let salary = 3000;
    let contractYears = 1;
    let faYears = 0;

    if (status === "DRAFT_POOL") {
      salary = 3000;
      contractYears = 1;
      faYears = 0;
    } else if (status === "YUKSEONG") {
      salary = 3000;
      contractYears = 1;
      faYears = 0;
    } else if (status === "FOREIGN_POOL") {
      // NPB/외국인 후보군: 희망 연봉 [권고안2 연봉 x1.8] 약 6.3억 ~ 21.6억 수준
      salary = Math.round(clamp(((ovrEstimate - 65) * 4500 + randInt(35000, 55000, rng)) * SALARY_SCALE, 63000, 216000) / 100) * 100;
      contractYears = 1;
      faYears = 0;
    } else {
      faYears = status === "1GUN" ? clamp(age - 20 - randInt(0, 3, rng), 0, 8) : clamp(age - 22 - randInt(0, 4, rng), 0, 5);
      if (status === "1GUN") {
        const baseSal = ovrEstimate >= 85 ? 65000 : ovrEstimate >= 78 ? 32000 : ovrEstimate >= 72 ? 14000 : 6500;
        salary = Math.round((baseSal * SALARY_SCALE + randInt(-2000, 8000, rng)) / 100) * 100;
        contractYears = ovrEstimate >= 82 && age >= 28 && rng() < 0.45 ? randInt(2, 4, rng) : 1;
      } else {
        salary = Math.round(clamp((3000 + (age - 19) * 350 + randInt(0, 1500, rng)) * SALARY_SCALE, 3000, 16200) / 100) * 100;
        contractYears = 1;
      }
    }

    const throws = type === "pitcher" ? (rng() < 0.30 ? "L" : "R") : (rng() < 0.12 ? "L" : "R");
    const bats = type === "batter" ? (rng() < 0.04 ? "S" : rng() < 0.36 ? "L" : "R") : throws;

    const player = new Player({
      name: randomName(nationality, rng, age),
      nationality,
      origin,
      pos,
      type,
      throws,
      bats,
      age,
      potential,
      iron: rng() < DECAYP.ironP,
      lateBloom: rng() < 0.08,
      st,
      pitches: type === "pitcher" ? generatePitches(ovrEstimate, rng) : [],
      teamId,
      status,
      salary,
      contractYears,
      faYears,
      scoutLevel,
      isOwnTeam
    });
    // [감사] 드래프트·NPB·외국인·대체외인 생성 경로도 포지션 유틸리티 세트를 배정 —
    //  누락 시 시즌이 지날수록 리그가 '세트 없는' 야수로 대체되어 전원 미숙련 페널티가 된다.
    if (type === "batter") {
      const setup = typeof globalThis !== "undefined" && globalThis.KBO_GM ? globalThis.KBO_GM.Setup : null;
      if (setup && typeof setup.reassignUtilitySet === "function") setup.reassignUtilitySet(player, rng);
    }
    return player;
  }

  // [R3] 부트스트랩 단일화 — 게임 생성 로직은 gm-setup.js 의 createGameContextSync 한 곳만 남긴다.
  // 예전에는 이 함수가 독자 로스터(tier 74/67, generatePlayer)를 만들어 실제 게임과 조용히 갈라졌다
  // (로비 배경 컨텍스트가 2026 실제 로스터·최신 제도를 반영하지 못한 원인).
  // [R4] ROSTER_1G/2G/DEV_TEMPLATE 사본도 여기서 제거했다(gm-setup.js 에만 존재).
  function initGMGameContext(options = {}) {
    const setup = typeof globalThis !== "undefined" && globalThis.KBO_GM ? globalThis.KBO_GM.Setup : null;
    if (!setup || typeof setup.createGameContextSync !== "function") {
      throw new Error("initGMGameContext: KBO_GM.Setup.createGameContextSync 가 먼저 로드되어야 합니다.");
    }
    return setup.createGameContextSync({
      ...options,
      baseScoutLevel: options.baseScoutLevel != null ? options.baseScoutLevel : options.scoutLevel,
      autoSave: false
    });
  }

  return {
    GROWTH,
    GROWTH_BY_DIFFICULTY,
    getGrowthPreset,
    P_KEYS,
    B_KEYS,
    LABEL,
    PITCHES,
    POSITIONS,
    // [요청] 코치 특성 — UI(선임 모달·명단)·효과 산출 공용
    COACH_TRAITS,
    coachTraitsOf,
    coachTraitFamily,
    computeCoachEffects,
    DECAY,
    DECAYP,
    KBO_TEAM_META,
    grade,
    getMinSalary,
    scoutSpreadOf,
    SCOUT_EXACT_PCT,
    isScoutExactRecord,
    SCOUT_ALLOC_KEYS,
    scoutAllocTotal,
    scoutGroupOf,
    buildScoutErrorRanges,
    kmh,
    costFor,
    ageCoef,
    decayAccel,
    decayAt,
    Player,
    Team,
    GMGameContext,
    DRAFT_POSITION_MIX,
    createEmptySeasonRecord,
    recordHeadToHeadResult,
    generatePlayer,
    initGMGameContext,
    // [권고안2 경제 스케일업] 전 모듈 공용 스케일 상수
    SALARY_SCALE,
    BUDGET_SCALE,
    // [보강 1안] 순잉여가치 단일 통화 정본 — 트레이드·FA·AI 공용
    WAR_VALUE_MANWON,
    expectedWar,
    playerSurplusManwon,
    // [이름 조사 반영] 전 모듈 공용 이름 생성기 (+ 개명 이벤트가 재사용하는 금지어 집합)
    randomName,
    genKoreanName,
    EXCLUDED_NAMES
  };
});

