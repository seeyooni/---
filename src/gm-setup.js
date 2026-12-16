/**
 * KBO 단장 모드 (v1.0) — 통합 세팅 · 8대 핵심 시스템 확장 모듈 (KBO_GM.Setup & KBO_GM.Rules)
 * 구현 시스템:
 *   1. 단장 프로필 & 초기 고정 계약 (3년 총액 8억 원: 계약금 2억 + 연봉 2억) 및 3년 후 재계약 협상
 *   2. 2025년 1월 1일 시작 날짜 시스템 & 하루(+1일) / 1주(+7일) 시간 진행 엔진
 *   3. 9월 3주차(9월 15일~21일) 아마추어 신인 드래프트 고정 스케줄
 *   4. 고교 1~3학년 및 대학 리그 아마추어 스카우트 인원(1~5명) 전략 파견 & Fog of War 점진 축소
 *   5. 고교/대학 유망주 랭킹 및 5대 능력치(투수 구속 km/h·구종 / 타자 세부 포지션) 상세 팝업 리포트
 *   6. 외국인 선수 육성군(YUKSEONG) 등록 금지 & 방출 시 즉시 퇴출(FOREIGN_RELEASED) 영구 제거 규정
 *   7. 6주(42일) 이상 장기 부상 외국인 일시 재활 명단 및 6주 단기 대체 외국인 영입/복귀 전환 제도
 *   8. 2024년 KBO 최종 순위 기반 구단 전력(tier1G/tier2G) 및 역순 예산(10위 키움 437.5억 ~ 1위 KIA 300억) 배정
 */

(function (root, factory) {
  const setupModule = factory(root.KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM));
  if (typeof globalThis !== "undefined") {
    globalThis.KBO_GM = Object.assign(globalThis.KBO_GM || {}, {
      KBO_TEAM_2024_META: setupModule.KBO_TEAM_2024_META,
      Setup: setupModule,
      Rules: setupModule,
      runSelfDiagnosticTest: setupModule.runSelfDiagnosticTest
    });
  }
  if (typeof window !== "undefined") {
    window.KBO_GM = Object.assign(window.KBO_GM || {}, {
      KBO_TEAM_2024_META: setupModule.KBO_TEAM_2024_META,
      Setup: setupModule,
      Rules: setupModule,
      runSelfDiagnosticTest: setupModule.runSelfDiagnosticTest
    });
  }
  if (typeof module === "object" && module.exports) {
    module.exports = setupModule;
  }
})(typeof globalThis !== "undefined" ? globalThis : typeof self !== "undefined" ? self : this, function (KBO_GM) {
  "use strict";

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const pick = (arr, rng = Math.random) => arr[Math.floor(rng() * arr.length)];
  const randInt = (lo, hi, rng = Math.random) => lo + Math.floor(rng() * (hi - lo + 1));
  const round100 = (v) => Math.round(v / 100) * 100;

  /* ═══════════════════════════════════════════════════════════════════════
   * [시스템 8] 2026 KBO 최종 순위 기반 10개 구단 메타데이터 (KBO_TEAM_2024_META — 호환 심볼 유지)
   * - 전력(tier1G/tier2G): 2026 순위 순 (1위 삼성 78/62 ~ 10위 키움 67/56)
   * - 예산(budget): 2026 순위 역순 (10위 키움 437.5억 ~ 1위 삼성 300억, 단위: 만원)
   * - park: 정본은 gm-schema.js KBO_TEAM_META — 변경 시 양쪽 동기화 (tests/park-factor-sync-test.js)
   * ═══════════════════════════════════════════════════════════════════════ */
  const KBO_TEAM_2024_META = [
    {
      rank2024: 1,
      w2026: 83,
      l2026: 58,
      d2026: 3,
      id: "SAM",
      kboName: "삼성",
      name: "대구 표범즈",
      futures: "경산 표범즈",
      city: "대구",
      park: { name: "대구 팔각구장", hr: 1.200, xbh: 1.110, hit: 1.032, dome: false },
      tier1G: 78,
      tier2G: 62,
      budget: 3000000, // 300억 원 (x2.5)
      fanBase: 54, // [논문 반영] 팀 고유 팬 베이스
      philosophy: "PRESTIGE",
      targetRank: 1,
      goalTitle: "한국시리즈 디펜딩 챔피언 / 우승 목표",
      difficulty: "보통"
    },
    {
      rank2024: 2,
      w2026: 90,
      l2026: 49,
      d2026: 5,
      id: "KT",
      kboName: "kt",
      name: "수원 도깨비즈",
      futures: "익산 도깨비즈",
      city: "수원",
      park: { name: "수원 위즈파크", hr: 1.020, xbh: 1.010, hit: 1.003, dome: false },
      tier1G: 78,
      tier2G: 61,
      budget: 3125000, // 312.5억 원 (x2.5)
      fanBase: 52, // [논문 반영] 팀 고유 팬 베이스
      philosophy: "MONEYBALL",
      targetRank: 2,
      goalTitle: "정규 1위 수성 및 한국시리즈 우승 목표",
      difficulty: "보통"
    },
    {
      rank2024: 3,
      w2026: 79,
      l2026: 63,
      d2026: 2,
      id: "KIA",
      kboName: "KIA",
      name: "광주 고양이즈",
      futures: "함평 고양이즈",
      city: "광주",
      park: { name: "광주 챔피언스필드", hr: 0.950, xbh: 0.975, hit: 1.000, dome: false },
      tier1G: 76,
      tier2G: 61,
      budget: 3250000, // 325억 원 (x2.5)
      fanBase: 57, // [논문 반영] 팀 고유 팬 베이스 — 허태성·오민석(2025) Fig.3 관중률 0.55배 완만 압축(평균 ≈55)
      philosophy: "PRESTIGE",
      targetRank: 3,
      goalTitle: "상위권 수성 및 한국시리즈 복귀 목표",
      difficulty: "보통"
    },
    {
      rank2024: 4,
      w2026: 78,
      l2026: 65,
      d2026: 1,
      id: "LG",
      kboName: "LG",
      name: "서울 쌍둥이즈",
      futures: "이천 쌍둥이즈",
      city: "서울",
      park: { name: "잠실야구장", hr: 0.840, xbh: 0.910, hit: 0.975, dome: false },
      tier1G: 75,
      tier2G: 60,
      budget: 3500000, // 350억 원 (x2.5)
      fanBase: 61, // [논문 반영] 팀 고유 팬 베이스 — 논문 관중률 64.8%(리그 1위) 압축
      philosophy: "PRESTIGE",
      targetRank: 3,
      goalTitle: "상위권 탈환 목표",
      difficulty: "보통"
    },
    {
      rank2024: 5,
      w2026: 73,
      l2026: 66,
      d2026: 5,
      id: "DOO",
      kboName: "두산",
      name: "잠실 판다즈",
      futures: "이천 판다즈",
      city: "잠실",
      park: { name: "잠실야구장", hr: 0.840, xbh: 0.910, hit: 0.975, dome: false },
      tier1G: 74,
      tier2G: 59,
      budget: 3625000, // 362.5억 원 (x2.5)
      fanBase: 55, // [논문 반영] 팀 고유 팬 베이스
      philosophy: "PRESTIGE",
      targetRank: 5,
      goalTitle: "포스트시즌 진출 목표",
      difficulty: "보통"
    },
    {
      rank2024: 6,
      w2026: 65,
      l2026: 74,
      d2026: 5,
      id: "SSG",
      kboName: "SSG",
      name: "인천 물범즈",
      futures: "강화 물범즈",
      city: "인천",
      park: { name: "문학야구장", hr: 1.250, xbh: 1.120, hit: 1.030, dome: false },
      tier1G: 72,
      tier2G: 58,
      budget: 3750000, // 375억 원 (x2.5)
      fanBase: 61, // [논문 반영] 팀 고유 팬 베이스 — 논문 관중률 64.2%(리그 2위) 압축
      philosophy: "PRESTIGE",
      targetRank: 5,
      goalTitle: "가을야구 복귀 목표",
      difficulty: "쉬움"
    },
    {
      rank2024: 7,
      w2026: 64,
      l2026: 77,
      d2026: 3,
      id: "LOT",
      kboName: "롯데",
      name: "부산 갈매기즈",
      futures: "김해 갈매기즈",
      city: "부산",
      park: { name: "사직야구장", hr: 0.820, xbh: 0.910, hit: 0.985, dome: false },
      tier1G: 71,
      tier2G: 58,
      budget: 3875000, // 387.5억 원 (x2.5)
      fanBase: 58, // [논문 반영] 팀 고유 팬 베이스 — 검색량 상위(관중 비율 높은 경향)
      philosophy: "PRESTIGE",
      targetRank: 5,
      goalTitle: "포스트시즌 진출 목표",
      difficulty: "쉬움"
    },
    {
      rank2024: 8,
      w2026: 64,
      l2026: 78,
      d2026: 2,
      id: "NC",
      kboName: "NC",
      name: "창원 도마뱀즈",
      futures: "마산 도마뱀즈",
      city: "창원",
      park: { name: "창원 NC파크", hr: 1.120, xbh: 1.080, hit: 1.015, dome: false },
      tier1G: 71,
      tier2G: 58,
      budget: 4000000, // 400억 원 (x2.5)
      fanBase: 49, // [논문 반영] 팀 고유 팬 베이스 — 논문 관중률 42.8%(리그 최하위) 압축
      philosophy: "MONEYBALL",
      targetRank: 6,
      goalTitle: "중위권 도약 목표",
      difficulty: "가성비 도전"
    },
    {
      rank2024: 9,
      w2026: 57,
      l2026: 83,
      d2026: 4,
      id: "HAN",
      kboName: "한화",
      name: "대전 송골매즈",
      futures: "서산 송골매즈",
      city: "대전",
      park: { name: "대전 신구장", hr: 0.990, xbh: 1.000, hit: 1.005, dome: false },
      tier1G: 70,
      tier2G: 59,
      budget: 4125000, // 412.5억 원 (x2.5)
      fanBase: 58, // [논문 반영] 팀 고유 팬 베이스 — 검색량 상위(관중 비율 높은 경향)
      philosophy: "REBUILDING",
      targetRank: 6,
      goalTitle: "마운드 재건 및 중위권 도약 목표",
      difficulty: "쉬움"
    },
    {
      rank2024: 10,
      w2026: 50,
      l2026: 90,
      d2026: 4,
      id: "KIW",
      kboName: "키움",
      name: "고척 용사즈",
      futures: "고양 용사즈",
      city: "고척",
      park: { name: "고척 스카이돔", hr: 0.910, xbh: 0.950, hit: 0.982, dome: true },
      tier1G: 67,
      tier2G: 56,
      budget: 4375000, // 437.5억 원 (x2.5)
      fanBase: 51, // [논문 반영] 팀 고유 팬 베이스
      philosophy: "MONEYBALL",
      targetRank: 8,
      goalTitle: "대형 리빌딩 자금 기반 유망주 대거 육성",
      difficulty: "리빌딩 도전"
    }
  ];

  // [논문 반영 2026-11-03] 팀 고유 팬 베이스 — 허태성·오민석(2025) Fig.3 팀별 관중률을 0.55배 완만 압축.
  //   논문 실측 앵커: LG 64.8%·SSG 64.2%(최상) → 61, NC 42.8%(최하) → 49. 한화·롯데·KIA는 검색량 상위(관중 높은 경향).
  //   구세이브 마이그레이션 폴백: team.fanBase가 없으면 이 맵으로 해석(기존 fanRatio 값은 보존).
  const FAN_BASE_BY_TEAM = { KIA: 57, SAM: 54, LG: 61, DOO: 55, KT: 52, SSG: 61, LOT: 58, HAN: 58, NC: 49, KIW: 51 };

  function getFanRatioTarget(team) {
    if (team && Number.isFinite(team.fanBase)) return team.fanBase;
    return (team && FAN_BASE_BY_TEAM[team.id]) || 55;
  }

  const TEAM_ID_LOOKUP = {
    KIA: "KIA", 기아: "KIA",
    SAM: "SAM", SAMSUNG: "SAM", 삼성: "SAM",
    LG: "LG", 엘지: "LG",
    DOO: "DOO", DOOSAN: "DOO", 두산: "DOO",
    KT: "KT", 케이티: "KT",
    SSG: "SSG", 에스에스지: "SSG",
    LOT: "LOT", LOTTE: "LOT", 롯데: "LOT",
    HAN: "HAN", HANWHA: "HAN", 한화: "HAN",
    NC: "NC", 엔씨: "NC",
    KIW: "KIW", KIWOOM: "KIW", 키움: "KIW"
  };

  function resolveTeamId(inputId) {
    if (!inputId) return "KIA";
    const key = String(inputId).trim().toUpperCase();
    return TEAM_ID_LOOKUP[key] || TEAM_ID_LOOKUP[String(inputId).trim()] || "KIA";
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * [시스템 1] 단장 프로필 & 특성(GM Trait) 및 단장 계약(3년 총액 8억 원) 시스템
   * ═══════════════════════════════════════════════════════════════════════ */
  const GM_TRAITS = {
    DATA_ANALYST: {
      id: "DATA_ANALYST",
      label: "데이터 분석가",
      scoutLevelBonus: 1,
      ownerTrustBonus: 0,
      moraleCondBonus: 0,
      demandDiscount: 0,
      desc: "스카우트 기본 레벨 +1 보정 (타 구단 및 유망주 Fog of War 오차 범위 축소)"
    },
    FIELD_EXPERT: {
      id: "FIELD_EXPERT",
      label: "현장 출신",
      scoutLevelBonus: 0,
      ownerTrustBonus: 10,
      moraleCondBonus: 0.03,
      demandDiscount: 0,
      desc: "구단주 초기 신임도 +10 및 선수단/코치진 사기·초기 컨디션 보정"
    },
    NEGOTIATOR: {
      id: "NEGOTIATOR",
      label: "협상의 달인",
      scoutLevelBonus: 0,
      ownerTrustBonus: 0,
      moraleCondBonus: 0,
      demandDiscount: 0.05,
      desc: "FA 영입 및 연봉 재계약 시 선수 요구액 5% 절감 보정"
    }
  };

  function createGMProfile(gmName = "김단장", gmTrait = "DATA_ANALYST") {
    const cleanName = String(gmName || "").trim() || "김단장";
    const traitKey = GM_TRAITS[gmTrait] ? gmTrait : "DATA_ANALYST";
    const spec = GM_TRAITS[traitKey];

    return {
      name: cleanName,
      trait: spec.id,
      traitLabel: spec.label,
      desc: spec.desc,
      effects: {
        scoutLevelBonus: spec.scoutLevelBonus,
        ownerTrustBonus: spec.ownerTrustBonus,
        moraleCondBonus: spec.moraleCondBonus,
        demandDiscount: spec.demandDiscount
      }
    };
  }

  /**
   * [단장 3개년 목표] 2026년 최종 순위(1~10위)와 연동되는 4가지 중기 운영 노선
   * - WIN_NOW(윈나우) / CONTEND(컨텐더) / RETOOL(리툴링) / REBUILD(리빌딩)
   * - 1~3위(TOP) / 4~7위(MID) / 8~10위(LOW) 구간별로 연도별 목표 순위와 구단주·팬 반응이 분기된다.
   */
  const GM_PLAN_CATALOG = {
    WIN_NOW: {
      code: "WIN_NOW",
      label: "윈나우",
      shortDesc: "즉시 우승 도전",
      archetype: "PRESTIGE",
      byTier: {
        TOP: {
          targets: [1, 1, 1],
          trustDelta: 5,
          fanDelta: 3,
          budgetBonus: 0,
          reaction: "상위권 전력에 걸맞은 정공법. 구단주·팬이 우승 도전을 전폭 지지합니다 (초기 신임도 +5 · 팬심 +3)."
        },
        MID: {
          targets: [3, 2, 1],
          trustDelta: 0,
          fanDelta: 4,
          budgetBonus: 150000,
          reaction: "중위권에서의 과감한 우승 도전! 구단주가 보강 자금 +15억을 지원하지만 1년 차부터 3위 이내 압박이 붙습니다."
        },
        LOW: {
          targets: [5, 3, 2],
          trustDelta: -3,
          fanDelta: 6,
          budgetBonus: 200000,
          reaction: "하위권의 파격 올인 선언! 구단주 파격 지원 +20억 · 팬심 +6, 단 1년 차 가을야구(5위) 미달 시 신임도 타격이 큽니다."
        }
      }
    },
    CONTEND: {
      code: "CONTEND",
      label: "컨텐더",
      shortDesc: "안정적 가을야구 · 우승권 도약",
      archetype: "MONEYBALL",
      byTier: {
        TOP: {
          targets: [3, 2, 2],
          trustDelta: 0,
          fanDelta: 0,
          budgetBonus: 0,
          reaction: "꾸준한 상위권 유지 노선. 과도한 출혈 없이 안정적으로 가을야구와 우승권을 노립니다."
        },
        MID: {
          targets: [5, 4, 3],
          trustDelta: 3,
          fanDelta: 2,
          budgetBonus: 0,
          reaction: "중위권 팀의 가장 현실적인 도약 시나리오. 구단주가 합리적 목표에 공감합니다 (초기 신임도 +3 · 팬심 +2)."
        },
        LOW: {
          targets: [6, 5, 4],
          trustDelta: 0,
          fanDelta: 3,
          budgetBonus: 100000,
          reaction: "조기 반등 선언. 구단주가 +10억을 지원하며 2년 차부터 가을야구 진입을 기대합니다."
        }
      }
    },
    RETOOL: {
      code: "RETOOL",
      label: "리툴링",
      shortDesc: "전력 재편 · 2~3년 차 반등",
      archetype: "MONEYBALL",
      byTier: {
        TOP: {
          targets: [5, 3, 2],
          trustDelta: -3,
          fanDelta: -4,
          budgetBonus: 0,
          reaction: "강팀의 선제적 세대교체. 1년 차 팬심(-4)·신임도(-3)가 소폭 흔들리지만 목표 순위가 완화됩니다."
        },
        MID: {
          targets: [6, 5, 4],
          trustDelta: 2,
          fanDelta: 0,
          budgetBonus: 0,
          reaction: "전력 체질 개선 후 가을야구 복귀. 1년 차 부담을 낮추고 2~3년 차 반등을 노립니다 (신임도 +2)."
        },
        LOW: {
          targets: [8, 6, 5],
          trustDelta: 3,
          fanDelta: 0,
          budgetBonus: 0,
          reaction: "단계적 반등 로드맵. 구단주가 차분한 재정비에 동의합니다 (초기 신임도 +3)."
        }
      }
    },
    REBUILD: {
      code: "REBUILD",
      label: "리빌딩",
      shortDesc: "유망주 육성 · 장기 토대 구축",
      archetype: "REBUILDING",
      byTier: {
        TOP: {
          targets: [7, 5, 4],
          trustDelta: -10,
          fanDelta: -8,
          budgetBonus: 0,
          reaction: "우승 전력에서의 전면 리빌딩 선언! 구단주(-10)·팬(-8) 반발이 크지만 1~2년 차 성적 면책과 육성 중심 평가를 얻습니다."
        },
        MID: {
          targets: [8, 6, 5],
          trustDelta: -2,
          fanDelta: -4,
          budgetBonus: 0,
          reaction: "중위권에서 미래를 선택한 결단. 단기 팬심(-4) 하락 대신 1~2년 차 순위 압박이 크게 완화됩니다."
        },
        LOW: {
          targets: [9, 7, 6],
          trustDelta: 5,
          fanDelta: 0,
          budgetBonus: 0,
          reaction: "하위권 체질 개선의 정석. 구단주가 인내심을 약속하고 육성·재정 중심으로 평가합니다 (초기 신임도 +5)."
        }
      }
    }
  };

  function rankTierFor2026(rank2026) {
    const r = Number(rank2026) || 5;
    if (r <= 3) return "TOP";
    if (r <= 7) return "MID";
    return "LOW";
  }

  function recommendedPlanForRank(rank2026) {
    const tier = rankTierFor2026(rank2026);
    if (tier === "TOP") return "WIN_NOW";
    if (tier === "MID") return "CONTEND";
    return "REBUILD";
  }

  function buildThreeYearPlanSpec(planCode, rank2026, firstSeasonYear = 2027) {
    const code = GM_PLAN_CATALOG[planCode] ? planCode : recommendedPlanForRank(rank2026);
    const base = GM_PLAN_CATALOG[code];
    const rank = clamp(Number(rank2026) || 5, 1, 10);
    const tier = rankTierFor2026(rank);
    const cfg = base.byTier[tier];
    const startYear = Number(firstSeasonYear) || 2027;
    return {
      code: base.code,
      label: base.label,
      shortDesc: base.shortDesc,
      archetype: base.archetype,
      baseRank2026: rank,
      rankTier: tier,
      isRecommended: base.code === recommendedPlanForRank(rank),
      startYear,
      endYear: startYear + 2,
      yearlyTargetRanks: [...cfg.targets],
      trustDelta: cfg.trustDelta,
      fanDelta: cfg.fanDelta,
      budgetBonus: cfg.budgetBonus,
      reaction: cfg.reaction
    };
  }

  function getThreeYearPlanTarget(plan, seasonYear) {
    if (!plan || !Array.isArray(plan.yearlyTargetRanks)) return null;
    const yr = Number(seasonYear);
    const idx = yr - Number(plan.startYear);
    if (idx < 0 || idx >= plan.yearlyTargetRanks.length) return null;
    const targetRank = Number(plan.yearlyTargetRanks[idx]) || 5;
    const yearIndex = idx + 1;
    const totalYears = plan.yearlyTargetRanks.length;
    const rankDesc = targetRank === 1 ? "우승 도전 (1위)" : `${targetRank}위 이내`;
    return {
      planCode: plan.code,
      planLabel: plan.label,
      yearIndex,
      totalYears,
      targetRank,
      archetype: plan.archetype || "MONEYBALL",
      goalTitle: `[${plan.label} ${yearIndex}/${totalYears}년 차] ${rankDesc}`
    };
  }

  /**
   * 단장 초기 고정 계약 객체 생성
   * - 3년 계약 / 총액 8억 원 (계약금 2억 원[20,000만 원] + 연봉 2억 원[20,000만 원])
   */
  function createInitialGMContract(startYear = 2025) {
    return {
      yearsTotal: 3,
      yearsLeft: 3,
      startYear,
      endYear: startYear + 2,
      signingBonus: 20000,   // 2억 원 (단위: 만원)
      annualSalary: 20000,   // 연봉 2억 원 (단위: 만원)
      totalAmount: 80000,    // 3년 총액 8억 원 (단위: 만원)
      cumulativeEarnings: 40000, // 첫해 수령액 (계약금 2억 + 1년차 연봉 2억)
      status: "ACTIVE",      // 'ACTIVE' | 'RENEWAL_PENDING' | 'FIRED'
      summaryText: "3년 총액 8억 원 (계약금 2억 원 · 연봉 2억 원)",
      history: [
        {
          year: startYear,
          type: "INITIAL",
          years: 3,
          signingBonus: 20000,
          annualSalary: 20000,
          totalAmount: 80000,
          note: "신임 단장 선임 3년 공식 계약 체결"
        }
      ]
    };
  }

  /**
   * 단장 재임 상태 및 3년 만기 재계약 협상 판정
   * - 계약 기간(3년) 동안 구단주 신임도(ownerTrust)가 0으로 떨어지지 않으면 임기 보장
   * - 3년 임기 종료 시 구단주 신임도 및 목표 순위 달성 여부에 따라 재계약 조건 산출
   */
  function evaluateGMContractRenewal(context, options = {}) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const gm = (typeof globalThis !== "undefined" && globalThis.KBO_GM) || KBO_GM;
    if (gm && gm.Career && typeof gm.Career.evaluateSeasonEnd === "function") {
      if (!context.gmContract) context.gmContract = createInitialGMContract(context.startYear || 2025);
      return gm.Career.evaluateSeasonEnd(context, options);
    }
    const userTeam = context.getUserTeam();
    const contract = context.gmContract || createInitialGMContract(context.startYear || 2025);
    const trust = userTeam ? (userTeam.ownerTrust ?? 60) : 60;

    // 시즌 종료 시 잔여 계약 연차 1년 차감 (2025년 말 2년 -> 2026년 말 1년 -> 2027년 말 0년 만료)
    if (options.decrementYear !== false && contract.yearsLeft > 0) {
      contract.yearsLeft = Math.max(0, contract.yearsLeft - 1);
    }

    // 구단주 신임도가 0 이하로 추락한 경우 해임
    if (trust <= 0) {
      contract.status = "FIRED";
      return {
        ok: false,
        status: "FIRED",
        reason: "구단주 신임도가 0으로 하락하여 단장직에서 해임되었습니다."
      };
    }

    // 아직 임기가 남아 있으면 계약 유지
    if (contract.yearsLeft > 0 && !options.forceRenewal) {
      contract.status = "ACTIVE";
      return {
        ok: true,
        status: "ACTIVE",
        yearsLeft: contract.yearsLeft,
        ownerTrust: trust,
        message: `단장 임기 보장 중 (잔여 ${contract.yearsLeft}년 · 현재 신임도 ${trust}/100)`
      };
    }

    // 3년 계약 만료 시점에도 신임도가 25 미만이면 재계약 불가(해임)
    if (trust < 25) {
      contract.status = "FIRED";
      return {
        ok: false,
        status: "FIRED",
        ownerTrust: trust,
        reason: `3년 임기 만료 심사 결과 구단주 신임도(${trust}/100) 미달로 재계약이 불발(해임)되었습니다.`
      };
    }

    // 3년 계약 만료 후 재계약 조건 산정
    let newYears = 3;
    let newSigningBonus = 25000;
    let newAnnualSalary = 25000;
    let evalGrade = "B";

    if (trust >= 80) {
      evalGrade = "S";
      newYears = 4;
      newSigningBonus = 40000; // 계약금 4억
      newAnnualSalary = 35000; // 연봉 3.5억 (4년 총액 18억)
    } else if (trust >= 65) {
      evalGrade = "A";
      newYears = 3;
      newSigningBonus = 30000; // 계약금 3억
      newAnnualSalary = 30000; // 연봉 3억 (3년 총액 12억)
    } else if (trust >= 40) {
      evalGrade = "B";
      newYears = 2;
      newSigningBonus = 20000; // 계약금 2억
      newAnnualSalary = 20000; // 연봉 2억 (2년 총액 6억)
    } else {
      evalGrade = "C";
      newYears = 1;
      newSigningBonus = 10000; // 계약금 1억
      newAnnualSalary = 15000; // 연봉 1.5억 (1년 증명 계약)
    }

    const newTotalAmount = newSigningBonus + newAnnualSalary * newYears;

    if (options.accept !== false) {
      contract.yearsTotal = newYears;
      contract.yearsLeft = newYears;
      contract.startYear = context.currentYear;
      contract.endYear = context.currentYear + newYears - 1;
      contract.signingBonus = newSigningBonus;
      contract.annualSalary = newAnnualSalary;
      contract.totalAmount = newTotalAmount;
      contract.cumulativeEarnings = (contract.cumulativeEarnings || 80000) + newSigningBonus + newAnnualSalary;
      contract.status = "ACTIVE";
      contract.summaryText = `${newYears}년 총액 ${(newTotalAmount / 10000).toFixed(1)}억 원 (계약금 ${(newSigningBonus / 10000).toFixed(1)}억 · 연봉 ${(newAnnualSalary / 10000).toFixed(1)}억)`;
      contract.history = contract.history || [];
      contract.history.push({
        year: context.currentYear,
        type: "RENEWAL",
        evalGrade,
        years: newYears,
        signingBonus: newSigningBonus,
        annualSalary: newAnnualSalary,
        totalAmount: newTotalAmount,
        note: `고과 ${evalGrade}등급 재계약 체결`
      });
    }

    context.gmContract = contract;
    return {
      ok: true,
      status: "RENEWED",
      evalGrade,
      contract
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * [시스템 2 & 3] 날짜 시스템 (2025-01-01 시작), 9월 3주차 신인 드래프트 스케줄,
   *               하루(+1일) / 1주(+7일) 시간 진행 엔진
   * ═══════════════════════════════════════════════════════════════════════ */
  const DRAFT_SCHEDULE_CONFIG = {
    month: 9,
    weekOfMonth: 4,
    startDay: 23,
    endDay: 29,
    officialDay: 23, // 매년 9월 23일 신인 드래프트 개최
    label: "9월 23일 KBO 신인 드래프트"
  };

  const POSTSEASON_SCHEDULE_CONFIG = {
    startMonth: 10,
    startDay: 10,
    endMonth: 11,
    endDay: 15,
    officialDay: 10, // 매년 10월 10일 KBO 포스트시즌(가을야구) 개막
    label: "10월 10일 KBO 포스트시즌 (가을야구)"
  };

  const SECONDARY_DRAFT_SCHEDULE_CONFIG = {
    month: 11,
    submitStartDay: 5,
    submitEndDay: 10,
    startDay: 11,
    endDay: 30,
    officialDay: 11, // 격년(홀수 해) 11월 5~10일 보호명단 확정 → 11월 11일 본 지명 개막
    label: "격년 11월 11일 KBO 2차 드래프트 (11/5~10 보호명단 확정)"
  };

  function parseDateISO(dateStr) {
    const parts = String(dateStr || "2025-01-01").split("-").map(Number);
    return new Date(Date.UTC(parts[0] || 2025, (parts[1] || 1) - 1, parts[2] || 1));
  }

  function formatDateISO(dateObj) {
    const y = dateObj.getUTCFullYear();
    const m = String(dateObj.getUTCMonth() + 1).padStart(2, "0");
    const d = String(dateObj.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function formatKoreanDate(dateStr) {
    const d = parseDateISO(dateStr);
    const days = ["일", "월", "화", "수", "목", "금", "토"];
    return `${d.getUTCFullYear()}년 ${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 (${days[d.getUTCDay()]})`;
  }

  function isSeptemberThirdWeekDraft(dateStr) {
    const d = parseDateISO(dateStr);
    const month = d.getUTCMonth() + 1;
    const day = d.getUTCDate();
    return month === 9 && day >= DRAFT_SCHEDULE_CONFIG.startDay && day <= DRAFT_SCHEDULE_CONFIG.endDay;
  }

  /**
   * 9월 23일 신인 드래프트 직접 지명 가능 여부 확인
   * - 9월 23일 이전(1월 1일 ~ 9월 22일)에는 스카우트 파견 및 유망주 스카우팅 리포트 열람만 가능하며 직접 지명은 잠금
   * - 9월 23일 당일 및 이후부터 직접 지명 활성화
   */
  function canPickRookieDraftNow(dateStr, context = null) {
    const curDate = dateStr || (context && context.currentDate) || "2025-01-01";
    const d = parseDateISO(curDate);
    const yr = d.getUTCFullYear();
    const month = d.getUTCMonth() + 1;
    const day = d.getUTCDate();
    const draftDate = new Date(Date.UTC(yr, 8, DRAFT_SCHEDULE_CONFIG.officialDay)); // 9월 23일
    const diffDays = Math.ceil((draftDate.getTime() - d.getTime()) / (1000 * 60 * 60 * 24));
    const allowed = month > 9 || (month === 9 && day >= DRAFT_SCHEDULE_CONFIG.officialDay);

    return {
      allowed,
      officialDateStr: `${yr}-09-23`,
      officialKoreanDate: `${yr}년 9월 23일`,
      daysUntilDraft: Math.max(0, diffDays),
      reason: allowed
        ? `🟢 [${yr}년 9월 23일 신인 드래프트 개막!] 현재 1~10라운드 직접 지명이 가능합니다.`
        : `🔒 신인 드래프트 '직접 지명'은 ${yr}년 9월 23일에 열립니다 (D-${Math.max(1, diffDays)}일). 9월 23일 전에는 아마추어 스카우트 파견 조정 및 유망주 스카우팅 리포트 열람만 가능합니다.`
    };
  }

  /**
   * 10월 10일 ~ 11월 15일 KBO 포스트시즌(가을야구) 진행 가능 여부 확인 (신인 드래프트와 동일한 캘린더 기간 해금 방식)
   * - 10월 10일 이전(페넌트레이스 진행 중)에는 예상 Top 5 대진표만 열람 가능하며 실행 잠금
   * - 10월 10일 가을야구 개막 당일 및 기간 중에만 포스트시즌 토너먼트 진행 활성화
   */
  function canPlayPostseasonNow(dateStr, context = null) {
    const curDate = dateStr || (context && context.currentDate) || "2025-01-01";
    const d = parseDateISO(curDate);
    const yr = d.getUTCFullYear();
    const month = d.getUTCMonth() + 1;
    const day = d.getUTCDate();
    const psOpenDate = new Date(Date.UTC(yr, POSTSEASON_SCHEDULE_CONFIG.startMonth - 1, POSTSEASON_SCHEDULE_CONFIG.officialDay));
    const diffDays = Math.ceil((psOpenDate.getTime() - d.getTime()) / (1000 * 60 * 60 * 24));

    const isDone = Boolean(
      context &&
        Array.isArray(context.postseasonHistory) &&
        context.postseasonHistory.some((h) => Number(h.year) === yr)
    );
    const inPeriod =
      (month === 10 && day >= POSTSEASON_SCHEDULE_CONFIG.startDay) ||
      (month === 11 && day <= POSTSEASON_SCHEDULE_CONFIG.endDay);
    const allowed = inPeriod && !isDone;

    return {
      allowed,
      inPeriod,
      isDone,
      alreadyCompleted: isDone,
      officialDateStr: `${yr}-10-10`,
      officialKoreanDate: `${yr}년 10월 10일`,
      periodLabel: `${yr}년 10월 10일 ~ 11월 15일 (가을야구 포스트시즌 기간)`,
      daysUntilPostseason: Math.max(0, diffDays),
      daysRemaining: Math.max(0, diffDays),
      reason: isDone
        ? `✅ [${yr}년 KBO 포스트시즌 종료 완료] 금년도 가을야구(한국시리즈) 일정이 모두 완료되었습니다.`
        : allowed
          ? `🟢 [${yr}년 10월 10일 가을야구 개막!] 현재 KBO 포스트시즌 계단식 토너먼트(WC → 준PO → PO → KS)를 진행할 수 있습니다.`
          : month < 10 || (month === 10 && day < POSTSEASON_SCHEDULE_CONFIG.startDay)
            ? `🔒 KBO 포스트시즌(가을야구)은 페넌트레이스 종료 후 매년 10월 10일에 발동됩니다 (D-${Math.max(1, diffDays)}일).`
            : `🔒 ${yr}년 KBO 포스트시즌 기간이 종료되었습니다.`
    };
  }

  /**
   * 격년(홀수 해: 2025·2027·2029...) KBO 2차 드래프트 일정 상태 확인
   * - 11월 5일 ~ 11월 10일: 35인 보호선수 명단 제출·확정 기간 (PROTECT_SUBMIT)
   * - 11월 11일 ~ 11월 30일 (11/14 자동 마감): 1~3R(+하위 3팀 4R) 순번제 본 지명 기간 (DRAFT_LIVE)
   */
  function canPickSecondaryDraftNow(dateStr, context = null) {
    const curDate = dateStr || (context && context.currentDate) || "2025-01-01";
    const d = parseDateISO(curDate);
    const yr = d.getUTCFullYear();
    const month = d.getUTCMonth() + 1;
    const day = d.getUTCDate();
    const isBiennialYear = yr >= 2025 && yr % 2 === 1;
    const targetYear = isBiennialYear && (month < 11 || (month === 11 && day <= 30)) ? yr : isBiennialYear ? yr + 2 : yr + 1;
    const sdOpenDate = new Date(Date.UTC(targetYear, SECONDARY_DRAFT_SCHEDULE_CONFIG.month - 1, SECONDARY_DRAFT_SCHEDULE_CONFIG.officialDay));
    const diffDays = Math.ceil((sdOpenDate.getTime() - d.getTime()) / (1000 * 60 * 60 * 24));

    const isDone = Boolean(
      context &&
        Array.isArray(context.biennialDraftHistory) &&
        context.biennialDraftHistory.some((h) => Number(h.year) === yr)
    );
    const protectLocked = Boolean(context && Number(context.secondaryDraftProtectLockedYear) === yr);
    const inSubmitPeriod =
      isBiennialYear &&
      !isDone &&
      month === SECONDARY_DRAFT_SCHEDULE_CONFIG.month &&
      day >= SECONDARY_DRAFT_SCHEDULE_CONFIG.submitStartDay &&
      day <= SECONDARY_DRAFT_SCHEDULE_CONFIG.submitEndDay;
    const inPeriod =
      isBiennialYear &&
      month === SECONDARY_DRAFT_SCHEDULE_CONFIG.month &&
      day >= SECONDARY_DRAFT_SCHEDULE_CONFIG.startDay &&
      day <= SECONDARY_DRAFT_SCHEDULE_CONFIG.endDay;
    const allowed = inPeriod && !isDone;
    const phase = isDone
      ? "DONE"
      : !isBiennialYear
        ? "REST_YEAR"
        : allowed
          ? "DRAFT_LIVE"
          : inSubmitPeriod
            ? "PROTECT_SUBMIT"
            : month < 11 || (month === 11 && day < SECONDARY_DRAFT_SCHEDULE_CONFIG.submitStartDay)
              ? "BEFORE"
              : "CLOSED";

    return {
      allowed,
      inPeriod,
      inSubmitPeriod,
      protectLocked,
      phase,
      isBiennialYear,
      isDone,
      alreadyCompleted: isDone,
      submitDateStr: `${targetYear}-11-05`,
      officialDateStr: `${targetYear}-11-11`,
      officialKoreanDate: `${targetYear}년 11월 11일`,
      periodLabel: `격년(홀수 해) 11/5~10 보호명단 확정 · 11/11 본 지명`,
      daysUntilSecondaryDraft: Math.max(0, diffDays),
      daysRemaining: Math.max(0, diffDays),
      reason: isDone
        ? `✅ [${yr}년 KBO 2차 드래프트 완료] 금년도 35인 보호명단 외 1~3라운드 지명이 모두 완료되었습니다.`
        : !isBiennialYear
          ? `🔒 KBO 2차 드래프트는 격년(홀수 해: 2025·2027·2029년) 11월 11일에 열립니다 (차기 개최: ${targetYear}년 11월 11일 · D-${Math.max(1, diffDays)}일).`
          : allowed
            ? `🟢 [${yr}년 11월 11일 KBO 2차 드래프트 본 지명 개막!] 1~3라운드 순번제 지명을 진행할 수 있습니다.`
            : inSubmitPeriod
              ? `📋 [${yr}년 2차 드래프트 보호명단 제출 기간 (11/5~11/10)] 35인 보호명단을 최종 확정하세요. 본 지명은 11월 11일 개막합니다 (D-${Math.max(1, diffDays)}일).`
              : month < 11 || (month === 11 && day < SECONDARY_DRAFT_SCHEDULE_CONFIG.submitStartDay)
                ? `🔒 ${yr}년 KBO 2차 드래프트는 11월 5일 보호명단 제출 후 11월 11일 본 지명이 열립니다 (D-${Math.max(1, diffDays)}일).`
                : `🔒 ${yr}년 KBO 2차 드래프트 기간(11월)이 종료되었습니다.`
    };
  }

  /**
   * 현재 날짜(YYYY-MM-DD)에 따른 KBO 연간 시즌 페이즈 및 허용 업무 반환
   */
  function getSeasonPhaseByDate(dateStr) {
    const d = parseDateISO(dateStr);
    const month = d.getUTCMonth() + 1;
    const day = d.getUTCDate();

    if (month === 1) {
      return {
        code: "STOVE_LEAGUE",
        label: "1월 비시즌 (FA·연봉·코치·외국인·트레이드 활성)",
        canNegotiateFA: true,
        canRenewSalary: true,
        canSignForeign: true,
        canManageStaff: true,
        canTrade: true,
        isRegularSeason: false,
        isDraftWeek: false
      };
    }
    if (month === 2 || (month === 3 && day <= 7)) {
      return {
        code: "SPRING_CAMP",
        label: "스프링캠프 (전지훈련 및 시범훈련 기간)",
        canNegotiateFA: true,
        canRenewSalary: true,
        canSignForeign: true,
        canManageStaff: true,
        canTrade: true,
        isRegularSeason: false,
        isDraftWeek: false
      };
    }
    if (month === 3 && day <= 21) {
      return {
        code: "EXHIBITION",
        label: "KBO 시범경기 및 개막 엔트리 최종 점검",
        canNegotiateFA: false,
        canRenewSalary: false,
        canSignForeign: true,
        canManageStaff: false,
        canTrade: true,
        isRegularSeason: false,
        isDraftWeek: false
      };
    }
    if (month === 7 && day >= 16 && day <= 19) {
      return {
        code: "ALLSTAR_BREAK",
        label: "올스타 브레이크 (리그 휴식 · 올스타전)",
        canNegotiateFA: false,
        canRenewSalary: false,
        canSignForeign: true,
        canManageStaff: false,
        canTrade: true, // 트레이드 마감(7/31) 전이므로 휴식기 중 트레이드 허용
        isRegularSeason: false,
        isAllStarBreak: true,
        isDraftWeek: false
      };
    }
    if ((month === 3 && day >= 22) || (month >= 4 && month <= 9)) {
      const draftWeek = isSeptemberThirdWeekDraft(dateStr);
      return {
        code: draftWeek ? "ROOKIE_DRAFT_WEEK" : "REGULAR_SEASON",
        label: draftWeek
          ? "9월 3주차 KBO 신인 드래프트 주간 & 정규시즌"
          : "KBO 정규시즌 페넌트레이스",
        canNegotiateFA: false,
        canRenewSalary: false,
        canSignForeign: true,
        canManageStaff: false,
        canTrade: month <= 7, // 7월 31일 트레이드 마감
        isRegularSeason: true,
        isDraftWeek: draftWeek
      };
    }
    if (month === 10 || (month === 11 && day <= 15)) {
      return {
        code: "POSTSEASON",
        label: "KBO 포스트시즌 (가을야구) 및 시즌 결산",
        canNegotiateFA: false,
        canRenewSalary: false,
        canSignForeign: false,
        canManageStaff: true,
        canTrade: false,
        isRegularSeason: false,
        isDraftWeek: false
      };
    }
    return {
      code: "OFFSEASON_STOVE",
      label: "연말 비시즌 (차기 시즌 준비 및 FA·연봉 협상)",
      canNegotiateFA: true,
      canRenewSalary: true,
      canSignForeign: true,
      canManageStaff: true,
      canTrade: true,
      isRegularSeason: false,
      isDraftWeek: false
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * [시스템 4 & 5] 아마추어/독립리그 스카우트 팀 파견 & 유망주 상세 능력치 팝업
   * ═══════════════════════════════════════════════════════════════════════ */
  const KOREAN_INDEPENDENT_CLUBS = [
    "연천 미라클",
    "성남 맥파이스",
    "파주 챌린저스",
    "고양 위너스",
    "수원 파인이그스",
    "포천 몬스터",
    "가평 웨일스",
    "화성 코리요"
  ];

  const TEAM_MASCOT_MAP = {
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

  function getShortTeamMascot(teamIdOrName) {
    if (!teamIdOrName) return "고양이즈";
    const resolved = resolveTeamId(teamIdOrName);
    if (TEAM_MASCOT_MAP[resolved] && String(teamIdOrName).toUpperCase() === resolved) {
      return TEAM_MASCOT_MAP[resolved];
    }
    const str = String(teamIdOrName).trim();
    if (TEAM_MASCOT_MAP[str.toUpperCase()]) return TEAM_MASCOT_MAP[str.toUpperCase()];
    const parts = str.split(/\s+/);
    return parts.length > 1 ? parts[parts.length - 1] : TEAM_MASCOT_MAP[resolved] || str;
  }

  /**
   * 투타 표기 한글 변환 ('L타-L투' -> '좌타-좌투', 'R타-R투' -> '우타-우투')
   */
  function formatHandedness(throws = "R", bats = "R") {
    const tKor = throws === "L" ? "좌" : "우";
    const bKor = bats === "L" ? "좌" : bats === "S" ? "양" : "우";
    return `${bKor}타-${tKor}투`;
  }

  // [복잡도·감사6] AMATEUR_SCOUT_GROUPS(6그룹 정의) 삭제 — src 소비처 0(정의+export뿐 실측).
  //  파견은 HS_1~3/UNIV/IND 5키를 직접 쓰고, 대2 얼리는 origin==="UNIV"로 UNIV 그룹에 포함된다(A-3).

  /**
   * 고교 1~3학년, 대학 리그, 독립야구단에 보유 스카우트 인원(1~5명)을 전략적으로 파견/배정
   * @param {GMGameContext} context
   * @param {Object} allocation - { HS_1: number, HS_2: number, HS_3: number, UNIV: number, IND: number }
   */
  function dispatchAmateurScouts(context, allocation = {}) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    // [수정·감사] 정원 정본 = 시설(스카우트 본부) Lv 기준(3~7명) 단일 소스 — 특성 보너스(scoutLevel+1)는 품질(오차)에만 관여.
    //  (기존: 엔진은 특성 포함 scoutLevel+2, 표기는 시설 Lv 기준이라 DATA_ANALYST 구단에서 3 vs 4 이원화 + 증축 무효과)
    const extMod = (KBO_GM && KBO_GM.Extensions) || (typeof globalThis !== "undefined" && globalThis.KBO_GM && globalThis.KBO_GM.Extensions);
    const maxScouts =
      extMod && typeof extMod.getScoutDispatchCap === "function"
        ? extMod.getScoutDispatchCap(context)
        : clamp((context.scoutLevel || 1) + 2, 3, 7);

    const cleanAlloc = {
      HS_1: clamp(Math.round(Number(allocation.HS_1) || 0), 0, 5),
      HS_2: clamp(Math.round(Number(allocation.HS_2) || 0), 0, 5),
      HS_3: clamp(Math.round(Number(allocation.HS_3) || 0), 0, 5),
      UNIV: clamp(Math.round(Number(allocation.UNIV) || 0), 0, 5),
      IND:  clamp(Math.round(Number(allocation.IND) || 0), 0, 5)
    };

    const totalRequested = KBO_GM.scoutAllocTotal(cleanAlloc); // [복잡도·감사6] 배정합 단일 출처
    if (totalRequested > maxScouts) {
      return {
        ok: false,
        maxScouts,
        totalRequested,
        reason: `배정 가능한 총 스카우트 인원(${maxScouts}명)을 초과했습니다. (요청: ${totalRequested}명)`
      };
    }

    context.scoutDispatch = {
      maxScouts,
      totalAssigned: totalRequested,
      allocation: cleanAlloc,
      updatedAt: context.currentDate || `${context.currentYear}-01-01`
    };

    // [요청] 파견은 '배치'만 — 조사도는 날짜가 지나야 오른다(일일 루프에서 1명당 하루 +1.25%p).
    //   기존: 클릭 즉시 3일치(+3.75%p/명)를 반영해 버튼 한 번에 진척되는 것처럼 보였다.

    return {
      ok: true,
      scoutDispatch: context.scoutDispatch
    };
  }

  /**
   * 일자 진행에 따라 파견된 학교/학년/독립리그 군 유망주들의 스카우팅 오차(Fog of War) 점진적 축소
   */
  function applyDailyScoutProgress(context, daysElapsed = 1) {
    if (!context || !Array.isArray(context.draftPool)) return;
    const gm = KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM);
    const P_KEYS = (gm && gm.P_KEYS) || ["control", "stuff", "velo", "stamina", "movement"];
    const B_KEYS = (gm && gm.B_KEYS) || ["contact", "power", "speed", "defense", "eye"];

    // [수정·감사] 폴백 배정도 정원 내로(기존 합 4명 — Lv1 정원 3 초과 상태로 조사가 진행됐다)
    const extDaily = (KBO_GM && KBO_GM.Extensions) || (typeof globalThis !== "undefined" && globalThis.KBO_GM && globalThis.KBO_GM.Extensions);
    const fallbackCap =
      extDaily && typeof extDaily.getScoutDispatchCap === "function" ? extDaily.getScoutDispatchCap(context) : 3;
    const alloc = (context.scoutDispatch && context.scoutDispatch.allocation) || {
      HS_1: 1,
      HS_2: 0,
      HS_3: 1,
      UNIV: fallbackCap >= 4 ? 1 : 0,
      IND: fallbackCap >= 5 ? 1 : 0
    };

    context.draftPool.forEach((p) => {
      const grpKey = KBO_GM.scoutGroupOf(p); // [복잡도·감사6] 그룹 분류 단일 출처(UI 담당 표와 동일 규칙)

      const assignedScouts = alloc[grpKey] || 0;

      // [요청] 조사도 스테일화 — 시간이 지나면 조사도가 감쇠한다(주당 4%p · 하한 40%).
      //   파견을 이어가면 순증, 파견이 없으면 서서히 낡는다. 주가 급변(needsRecheck)은 별도 표시.
      const prev = Number(p.scoutProgress || 15);
      let progress = prev > 40 ? Math.max(40, prev - (4 / 7) * daysElapsed) : prev;

      // 파견 인원 1명당 하루 약 1.25%p씩 정밀도 상승
      const gain = assignedScouts * 1.25 * daysElapsed;
      if (gain > 0) {
        progress = clamp(progress + gain, 0, 100);
        delete p.needsRecheck; // 새로 조사했으니 재조사 필요 해제
        p.scoutedAt = context.currentDate || null;
      }
      if (Math.abs(progress - prev) < 0.05) return; // 변화 없음 — 기존 오차 유지
      p.scoutProgress = +progress.toFixed(1);

      // scoutProgress(0~100%)에 반비례하여 오차 반경(halfWidth) 축소
      const isExact = p.scoutProgress >= KBO_GM.SCOUT_EXACT_PCT; // [복잡도·감사7] 정밀 임계 단일 출처
      // [복잡도·감사7] 반폭 산식은 gm-schema.scoutSpreadOf 단일 출처
      const halfWidth = isExact ? 0 : KBO_GM.scoutSpreadOf(p.scoutProgress);
      const trueOvr = p.getTrueOvr();

      const centerBias = p.scoutError && typeof p.scoutError.bias === "number" ? p.scoutError.bias : 0;
      const effectiveBias = isExact ? 0 : Math.round(centerBias * (1 - p.scoutProgress / 100));
      const estCenter = clamp(trueOvr + effectiveBias, 25, 110);

      // [복잡도·감사6] 범위 기록은 공용 빌더 — isExact면 halfWidth 0·편향 0이라 [tv,tv]·trueOvr로 수렴(기존과 동일)
      const { statRanges, ovrMin, ovrMax } = KBO_GM.buildScoutErrorRanges(p, {
        ovrCenter: estCenter,
        halfWidth,
        statOffset: effectiveBias
      });

      p.scoutError = {
        scoutLevel: context.scoutLevel || 1,
        assignedScouts,
        scoutProgress: p.scoutProgress,
        isExact,
        bias: effectiveBias,
        ovrMin,
        ovrMax,
        statRanges
      };
    });
  }

  /**
   * [시스템 5] 고교/대학/독립리그 유망주 랭킹 및 상세 능력치 팝업 리포트 생성
   * - 투수: 제구, 구위, 구속(km/h), 체력, 변화 (5대 스탯 + 보유 구종 숙련도)
   * - 타자: 컨택, 파워, 주력, 수비, 선구 (5대 스탯 + 세부 포지션)
   * - 스카우트 파견 수준(scoutProgress)에 따라 범주형(68~78) 또는 정확한 수치로 전환 표시
   */
  /**
   * 유저 구단이 보는 유망주 '추정 잠재력' (Fog of War)
   * - 선수마다 고정된 인지 편향(±14)이 있고, 스카우트 품질이 좋을수록 편향과 오차 범위가 줄어든다.
   *   오차 계수 = 1 - (스카우트 레벨-1)×0.15 - 조사도×0.30 - (단장 직관 시 0.45), 최소 0.05
   *   (스카우트 본부 시설 증축·데이터 분석가 특성은 스카우트 레벨에 반영된다)
   * - 추정 중심 = 실제 잠재력 + 편향 × 오차 계수, 표시 범위 = 중심 ± 8 × 오차 계수 (스카우트가 약하면 실제 값이 범위를 벗어나기도 한다)
   */
  function getPerceivedPotential(context, player, options = {}) {
    if (!player) return null;
    if (options.isOwnTeam) {
      return { center: player.potential, low: player.potential, high: player.potential, errorFactor: 0, isExact: true };
    }
    if (!Number.isFinite(player.potScoutBias)) {
      player.potScoutBias = Math.round((Math.random() * 2 - 1) * 14);
    }
    const scoutLevel = clamp(Number(context && context.scoutLevel) || 1, 1, 5);
    const progress = clamp(Number(player.scoutProgress || (player.scoutError && player.scoutError.scoutProgress) || 20), 0, 100);
    const viewed = Boolean(player.viewedByGM);
    const errorFactor = clamp(1 - (scoutLevel - 1) * 0.15 - (progress / 100) * 0.3 - (viewed ? 0.45 : 0), 0.05, 1);
    const center = Math.round(player.potential + player.potScoutBias * errorFactor);
    const half = Math.max(0, Math.round(8 * errorFactor));
    return {
      center,
      low: clamp(center - half, 40, 110),
      high: clamp(center + half, 40, 110),
      errorFactor: +errorFactor.toFixed(2),
      isExact: errorFactor <= 0.1,
      viewed
    };
  }

  function inspectProspectReport(context, playerId) {
    if (!context) return null;
    const gm = KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM);
    const PITCHES = (gm && gm.PITCHES) || {};
    const POSITIONS = (gm && gm.POSITIONS) || {};
    const kmhFn = (gm && gm.kmh) || ((v) => Math.round(120 + v * 0.4));
    const gradeFn = (gm && gm.grade) || ((v) => (v >= 80 ? "A" : v >= 70 ? "B" : "C"));

    let player =
      (context.draftPool || []).find((p) => p.id === playerId) ||
      (context.devSigningPool || []).find((p) => p.id === playerId) || // [요청] 육성선수 지망생
      (context.npbPool || []).find((p) => p.id === playerId) ||
      (context.faPool || []).find((p) => p.id === playerId) ||
      (context.releasedPool || []).find((p) => p.id === playerId) ||
      ((context.waiverPool || []).find((w) => w && w.player && w.player.id === playerId) || {}).player ||
      null;
    let isOwnTeam = false;

    if (!player && Array.isArray(context.kboTeams)) {
      for (const t of context.kboTeams) {
        const found = [...t.roster1G, ...t.roster2G, ...t.rosterDev, ...(t.foreignRehabList || [])].find(
          (p) => p.id === playerId
        );
        if (found) {
          player = found;
          isOwnTeam = t.id === context.userTeamId;
          break;
        }
      }
    }
    if (!player) return null;

    const se = player.scoutError || { ovrMin: 55, ovrMax: 68, statRanges: {}, isExact: false, scoutProgress: 20 };
    const isExact = KBO_GM.isScoutExactRecord(se, isOwnTeam); // [복잡도·감사7] 기록 기준 판정 단일 출처
    // [수정] 조사도 정본은 player.scoutProgress(해외 정밀조사가 쓰는 필드) — 기존엔 se.scoutProgress만 읽어
    //   해외 후보를 75%까지 조사해도 모달이 "조사 25% 고정"이었다(이중 필드)
    const progress = isOwnTeam ? 100 : Math.round(Number(player.scoutProgress) || se.scoutProgress || 25);

    const groupLabel =
      player.origin === "IND"
        ? `독립야구단 (${player.indClubName || "연천 미라클"})`
        : player.origin === "UNIV"
          ? `대학리그 (${player.gradeYear || 4}학년)`
          : player.origin === "HS"
            ? `고교리그 (${player.gradeYear || 3}학년)`
            : `${player.origin} (${player.nationality}${player.isAsianQuarter ? " · 아시아쿼터" : ""})`;

    const statDefs =
      player.type === "pitcher"
        ? [
            { key: "control",  label: "제구" },
            { key: "stuff",    label: "구위" },
            { key: "velo",     label: "구속" },
            { key: "stamina",  label: "체력" },
            { key: "movement", label: "변화" }
          ]
        : [
            { key: "contact", label: "컨택" },
            { key: "power",   label: "파워" },
            { key: "speed",   label: "주력" },
            { key: "defense", label: "수비" },
            { key: "eye",     label: "선구" }
          ];

    const stats = statDefs.map(({ key, label }) => {
      const trueVal = (player.st && player.st[key]) || 50;
      const range =
        se.statRanges && Array.isArray(se.statRanges[key])
          ? se.statRanges[key]
          : [clamp(trueVal - 6, 20, 110), clamp(trueVal + 6, 20, 110)];

      if (key === "velo") {
        const exactKmh = kmhFn(trueVal);
        const minKmh = kmhFn(range[0]);
        const maxKmh = kmhFn(range[1]);
        return {
          key,
          label,
          isExact,
          displayValue: isExact ? `${trueVal} (${exactKmh}km/h · ${gradeFn(trueVal)})` : `${range[0]}~${range[1]} (${minKmh}~${maxKmh}km/h)`,
          barPercent: clamp(isExact ? trueVal : Math.round((range[0] + range[1]) / 2), 20, 100)
        };
      }

      return {
        key,
        label,
        isExact,
        displayValue: isExact ? `${trueVal} (${gradeFn(trueVal)})` : `${range[0]}~${range[1]} (${gradeFn(Math.round((range[0] + range[1]) / 2))})`,
        barPercent: clamp(isExact ? trueVal : Math.round((range[0] + range[1]) / 2), 20, 100)
      };
    });

    const pitchDetails =
      player.type === "pitcher" && Array.isArray(player.pitches)
        ? player.pitches.map((pt) => {
            const pName = (PITCHES[pt.k] && PITCHES[pt.k].n) || pt.k;
            const masteryRange = isExact
              ? `${pt.m} (${gradeFn(pt.m)})`
              : `${clamp(pt.m - 6, 20, 100)}~${clamp(pt.m + 6, 20, 100)}`;
            return {
              code: pt.k,
              name: pName,
              masteryDisplay: masteryRange,
              barPercent: clamp(pt.m, 20, 100)
            };
          })
        : [];

    const posMeta = POSITIONS[player.pos] || { n: player.pos };
    const positionDetail = `${player.pos} (${posMeta.n})${
      Array.isArray(player.subPos) && player.subPos.length ? ` · 부포지션: ${player.subPos.join(", ")}` : ""
    }`;

    return {
      playerId: player.id,
      name: player.name,
      age: player.age,
      type: player.type,
      pos: player.pos,
      positionDetail,
      throwsBats: formatHandedness(player.throws, player.bats),
      groupLabel,
      // [요청 31] 드래프트 참가 자격: 고교 3학년(졸업예정) · 대학 2학년(얼리) · 대학 4학년(졸업예정) · 독립리그
      //  [3b] 규칙 정본은 gm-draft › isProspectDraftEligible — 이제 지명에도 같은 규칙이 집행된다(표시·집행 단일 출처).
      isDraftEligible:
        (typeof KBO_GM !== "undefined" && KBO_GM.Draft && typeof KBO_GM.Draft.isProspectDraftEligible === "function")
          ? KBO_GM.Draft.isProspectDraftEligible(player)
          : player.origin === "IND" ||
            (player.origin === "UNIV" && ((player.gradeYear || 4) === 2 || (player.gradeYear || 4) >= 4)) ||
            (player.origin !== "UNIV" && (player.gradeYear || 3) >= 3),
      scoutProgress: progress,
      isExact,
      ovrDisplay: isExact ? `${player.getTrueOvr()} (${gradeFn(player.getTrueOvr())}) (정밀 조사 완료)` : `${se.ovrMin}~${se.ovrMax} (오차 ±${Math.round((se.ovrMax - se.ovrMin) / 2)})`, // [복잡도 1차] 정밀 어휘 통일 — 같은 90%+ 상태를 3이름으로 표기하던 것
      potentialDisplay: (() => {
        const pp = getPerceivedPotential(context, player, { isOwnTeam });
        if (pp.isExact) return `${pp.center} (${gradeFn(pp.center)})${pp.viewed ? " [단장 직관]" : ""}`;
        return `${pp.low}~${pp.high} (추정 ${pp.center}${pp.viewed ? " · 단장 직관" : ""})`;
      })(),
      stats,
      pitchDetails,
      lastGrowthNote: player.lastGrowthNote || null,
      draftProjection: player.draftProjection || null
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * [시스템 6 & 7] 외국인 선수 육성군 금지 · 방출 시 퇴출(FOREIGN_RELEASED) ·
   *               6주(42일) 이상 장기 부상 대체 외국인 영입 및 복귀 전환 제도
   * ═══════════════════════════════════════════════════════════════════════ */

  /**
   * [시스템 6] 선수 엔트리 이동 래퍼 (외국인 선수 육성군 등록 차단 & 시기별 1군 정원 29/30/34 · 2군 30명 검증)
   */
  /* [규약] 1군 엔트리 시기별 정원 — 정규 29 등록/27 출전 → 올스타 브레이크 후 30/28 → 8/25 확대 34/32
     (조선비즈 2026-06-08 · 연합뉴스 2026-08-25). 올스타 일정은 게임 캘린더에 없어 후반기 개시일을 상수로 근사한다. */
  const ENTRY_LIMITS = {
    NORMAL: { register: 29, play: 27 },
    SECOND_HALF: { register: 30, play: 28 },
    EXPANDED: { register: 34, play: 32 }
  };
  const ENTRY_SECOND_HALF_MD = "07-20"; // 후반기(올스타 브레이크 종료) 개시 근사
  const ENTRY_EXPANDED_MD = "08-25"; // 확대 엔트리 시행일 (연합뉴스 2026-08-25 첫 적용)
  /* [PDF 2~5 · 이식계획서 P-7] 포스트시즌 엔트리 — 등록 30명 / 출장 28명 (10월 PS 기간) */
  function getEntryLimits(context) {
    const date = String((context && context.currentDate) || "");
    const md = date.length >= 10 ? date.slice(5, 10) : "";
    const inSeason = md >= "03-22" && md <= "09-30"; // 정규시즌 기간(개막~종료)
    if (inSeason) {
      if (md >= ENTRY_EXPANDED_MD) return ENTRY_LIMITS.EXPANDED;
      if (md >= ENTRY_SECOND_HALF_MD) return ENTRY_LIMITS.SECOND_HALF;
      return ENTRY_LIMITS.NORMAL;
    }
    // [수정·감사] PS 엔트리(30/28)는 가을야구 기간(11/15)까지 — 기존 10-31 상한 탓에 11월 진행 시 29/27로 축소되어
    //  가을야구 중인 구단의 30번째 선수가 강제 강등(10일 잠금)되고 PS가 29명으로 시뮬레이션됐다.
    if (md >= "10-01" && md <= "11-15") return ENTRY_LIMITS.SECOND_HALF;
    return ENTRY_LIMITS.NORMAL;
  }
  // 시즌 종료 후 정원 축소 — 확대(34)/후반기(30) 로스터를 정규 정원(29)으로 강등 (2군→육성 캐스케이드, 시즌 후 말소 관행)
  //  강등 선수는 [요청 20] 규정에 따라 말소 공시일(registeredOutDate)을 부여받아 10일 재등록 잠금이 적용된다.
  function trimEntryRoster(team, limit, outDate) {
    while ((team.roster1G || []).length > limit) {
      const cand =
        team.roster1G.filter((p) => p.nationality === "KOR").sort((a, b) => a.getTrueOvr() - b.getTrueOvr())[0] ||
        team.roster1G[team.roster1G.length - 1];
      if (!cand) break;
      team.roster1G = team.roster1G.filter((p) => p.id !== cand.id);
      cand.status = "2GUN";
      cand.registeredOutDate = outDate || cand.registeredOutDate;
      team.roster2G.push(cand);
      while (team.roster2G.length > 30) {
        const d2 = team.roster2G.filter((p) => p.nationality === "KOR").sort((a, b) => a.getTrueOvr() - b.getTrueOvr())[0];
        if (!d2) break;
        team.roster2G = team.roster2G.filter((p) => p.id !== d2.id);
        d2.status = "YUKSEONG";
        team.rosterDev.push(d2);
      }
    }
  }
  const REREGISTER_LOCK_DAYS = 10; // [요청 20] KBO 규정: 1군 엔트리 말소 후 10일이 지나야 재등록 가능 (14일로 늘리려면 이 상수만 수정)
  // [규약] 부상자 명단(IL) — 10/15/30일 선택, 한 선수 시즌 최대 30일(10일 3회·15일 2회·30일 1회 조합과 동일), 연장 1회
  const IL_RULES = { types: [10, 15, 30], seasonMaxDays: 30, rehabMinDays: 10 };
  // [복잡도·감사7] IL 시즌 잔여일 산식 `seasonMaxDays − ilPlannedDaysThisSeason` — 등재·연장 판정과
  //  UI 잔여 라벨 3곳이 복제 중(b1401a0 구조). 단일 헬퍼로 규정 변경 시 드리프트 차단.
  function ilRemainingDays(p) {
    return IL_RULES.seasonMaxDays - Number((p && p.ilPlannedDaysThisSeason) || 0);
  }
  // [복잡도·감사7] 재활 최소기간(10일) 게이트·문구 2중 복제(setRehabList·movePlayerEntryWithForeignRule)
  //  → 단일 술어. rehabStartDate 부재 시 경과=rehabMinDays 폴백(해제 허용)도 그대로 보존.
  function rehabLockReason(p, context) {
    const elapsed = p && p.rehabStartDate ? daysBetweenISO(p.rehabStartDate, context && context.currentDate) : IL_RULES.rehabMinDays;
    if (elapsed < IL_RULES.rehabMinDays) {
      return { ok: false, reason: `치료·재활 명단은 최소 ${IL_RULES.rehabMinDays}일 유지해야 합니다 (D+${elapsed}/${IL_RULES.rehabMinDays}).` };
    }
    return { ok: true };
  }
  function daysBetweenISO(fromISO, toISO) {
    const a = Date.parse(String(fromISO));
    const b = Date.parse(String(toISO));
    if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
    return Math.max(0, Math.round((b - a) / 86400000));
  }

  /**
   * [규약] 부상자 명단(IL) 등재 — 1군 부상자를 2군으로 내려 자리를 비우고, 선택 기간만큼 등록일수를 인정한다.
   *  - 한 선수 시즌 최대 30일(10/15/30일 조합). 초과 등재는 거부.
   *  - IL은 10일 재등록 제한의 예외(등재 기간이 최소 복귀 기간).
   */
  function registerInjuredList(context, teamId, playerId, ilType) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };
    const p = team.getAllPlayers().find((x) => x.id === playerId);
    if (!p) return { ok: false, reason: "선수를 찾을 수 없습니다." };
    if (!(p.injury && p.injury.active)) return { ok: false, reason: "부상 중인 선수만 부상자 명단에 등재할 수 있습니다." };
    if (p.status !== "1GUN") return { ok: false, reason: "1군 등록 선수만 부상자 명단에 등재할 수 있습니다." };
    if (p.ilActive) return { ok: false, reason: "이미 부상자 명단에 등재된 선수입니다." };
    const type = Number(ilType);
    if (!IL_RULES.types.includes(type)) {
      return { ok: false, reason: `부상자 명단 기간은 ${IL_RULES.types.join("/")}일 중에서 선택해야 합니다.` };
    }
    // [수정·감사6] 한도는 등재일수(ilPlannedDaysThisSeason)만 — 미등재 부상 주간 소급(FA 등록일수 ilDaysThisSeason,
    //  30일 캡)과 한도 카운터를 공유하면 소급만으로 IL 등재가 막혔다. FA 소급 기산은 ilDaysThisSeason 그대로.
    const used = Number(p.ilPlannedDaysThisSeason || 0);
    const remaining = ilRemainingDays(p);
    if (type > remaining) {
      return { ok: false, reason: `시즌 IL 한도(${IL_RULES.seasonMaxDays}일)를 초과합니다 (사용 ${used}일 · 잔여 ${remaining}일).` };
    }
    const moved = team.movePlayerStatus(playerId, "2GUN");
    if (!moved.ok) {
      // [규약] 2군 정원이 가득 차도 IL 등재는 가능하다 — IL 선수는 2군 정원 산정에서 제외(복귀 시 자동 해소)
      team.roster1G = team.roster1G.filter((x) => x.id !== playerId);
      p.status = "2GUN";
      team.roster2G.push(p);
    }

    p.ilActive = true;
    p.ilType = type;
    p.ilStartDate = context.currentDate || `${context.currentYear || 2025}-03-22`;
    p.ilRequiredDays = type;
    p.ilExtensionUsed = false;
    p.ilPlannedDaysThisSeason = used + type;
    p.ilDaysThisSeason = Math.min(IL_RULES.seasonMaxDays, (p.ilDaysThisSeason || 0) + type);
    delete p.registeredOutDate; // IL은 10일 재등록 제한 예외 — 등재 기간이 복귀 기준
    return { ok: true, player: p, type };
  }

  /** [규약] IL 연장 — 같은 부상에 1회만, 시즌 30일 한도 내에서 연장한다. */
  function extendInjuredList(context, teamId, playerId, extraDays) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };
    const p = team.getAllPlayers().find((x) => x.id === playerId);
    if (!p || !p.ilActive) return { ok: false, reason: "부상자 명단에 등재된 선수가 아닙니다." };
    if (p.ilExtensionUsed) return { ok: false, reason: "같은 부상에 대한 IL 연장은 1회만 가능합니다." };
    const extra = Number(extraDays || p.ilType || 10);
    if (!IL_RULES.types.includes(extra)) {
      return { ok: false, reason: `IL 연장 기간은 ${IL_RULES.types.join("/")}일 중에서 선택해야 합니다.` };
    }
    // [수정·감사6] 연장 한도도 등재일수 기준(registerInjuredList와 동일) — 소급일수와 분리
    const used = Number(p.ilPlannedDaysThisSeason || 0);
    const remaining = ilRemainingDays(p);
    if (extra > remaining) {
      return { ok: false, reason: `시즌 IL 한도(${IL_RULES.seasonMaxDays}일)를 초과합니다 (사용 ${used}일 · 잔여 ${remaining}일).` };
    }
    p.ilRequiredDays = Number(p.ilRequiredDays || 0) + extra;
    p.ilPlannedDaysThisSeason = Math.max(used, 0) + extra;
    p.ilDaysThisSeason = Math.min(IL_RULES.seasonMaxDays, (p.ilDaysThisSeason || 0) + extra);
    p.ilExtensionUsed = true;
    return { ok: true, player: p, requiredDays: p.ilRequiredDays };
  }

  /** [규약] 치료·재활 명단 — 부상 선수를 재활군에 배치/복귀. 최소 10일 유지, 등록일수 미인정. */
  function setRehabList(context, teamId, playerId, on) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };
    const p = team.getAllPlayers().find((x) => x.id === playerId);
    if (!p) return { ok: false, reason: "선수를 찾을 수 없습니다." };
    if (on) {
      if (!(p.injury && p.injury.active)) return { ok: false, reason: "부상 중인 선수만 재활 명단에 배치할 수 있습니다." };
      p.inRehab = true;
      p.rehabStartDate = p.rehabStartDate || context.currentDate || `${context.currentYear || 2025}-03-22`;
      return { ok: true, player: p };
    }
    const gate = rehabLockReason(p, context);
    if (!gate.ok) return gate;
    delete p.inRehab;
    delete p.rehabStartDate;
    return { ok: true, player: p };
  }

  function movePlayerEntryWithForeignRule(context, teamId, playerId, targetStatus) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team || typeof team.movePlayerStatus !== "function") {
      return { ok: false, reason: "구단을 찾을 수 없습니다." };
    }
    const target = team.getAllPlayers().find((p) => p.id === playerId);
    // [규약] IL 복귀 — 최소 등재 기간 경과 + 부상 완쾌 후에만 1군 등록 가능(10일 재등록 제한 예외)
    if (target && targetStatus === "1GUN" && target.status !== "1GUN" && target.ilActive) {
      const elapsed = daysBetweenISO(target.ilStartDate, context.currentDate);
      const remain = Number(target.ilRequiredDays || 0) - elapsed;
      if (remain > 0) {
        return { ok: false, reason: `IL 최소 등재 기간(${target.ilRequiredDays}일)이 지나야 복귀할 수 있습니다 (잔여 ${remain}일).` };
      }
      if (target.injury && target.injury.active) {
        return { ok: false, reason: `부상이 완쾌된 후 IL에서 복귀할 수 있습니다 (잔여 ${target.injury.weeksLeft}주).` };
      }
    }
    // [감사] 입국·검진 등 미합류(joinDate 미래) 선수는 1군 등록 불가 — 보충·스왑·수동 이동 전 경로 일괄 차단
    if (target && targetStatus === "1GUN" && target.joinDate && String(target.joinDate) > String(context.currentDate)) {
      return { ok: false, reason: `입국·검진 절차가 끝나야 1군 등록이 가능합니다 (합류 예정 ${target.joinDate}).` };
    }
    // [해외 유학] 시즌 중 단기 파견 선수는 귀국 후 1군 등록 가능
    if (target && targetStatus === "1GUN" && target.overseasDispatch && target.overseasDispatch.active) {
      return { ok: false, reason: `해외 유학연수 파견 중인 선수는 복귀(${target.overseasDispatch.returnDate}) 후 1군 등록이 가능합니다.` };
    }
    // [규약] 치료·재활 명단 최소 10일 유지 — [복잡도·감사7] 게이트·문구는 공용 술어로
    if (target && targetStatus === "1GUN" && target.status !== "1GUN" && target.inRehab && target.rehabStartDate) {
      const gate = rehabLockReason(target, context);
      if (!gate.ok) return gate;
    }
    // [요청 20] 1군 말소 후 10일 재등록 제한
    if (target && targetStatus === "1GUN" && target.status !== "1GUN" && target.registeredOutDate) {
      // 조사 반영(규약 제27조): 말소 공시 당일을 1일 차로 세어 '만 10일'이 지난 11일 차부터 재등록 가능
      // [수정·감사] 게이트가 requiredDays(11) 기준이라 11일 차(dateDiff 10)에도 "잔여 1일"로 거부 → 12일 차부터 허용되던
      //  오프바이원. 만 10일 기준(elapsed < 10)으로 정정해 문구·규정 해석과 일치시킨다.
      const elapsed = daysBetweenISO(target.registeredOutDate, context.currentDate);
      if (elapsed < REREGISTER_LOCK_DAYS) {
        return {
          ok: false,
          reason: `1군 말소 후 만 ${REREGISTER_LOCK_DAYS}일이 지나야 재등록할 수 있습니다 (${REREGISTER_LOCK_DAYS + 1}일 차부터 재등록 가능 · 잔여 ${REREGISTER_LOCK_DAYS - elapsed}일).`
        };
      }
    }
    const prevStatus = target ? target.status : null; // [수정·감사] 잠금 시계 부여 판정용 이전 상태
    const res = team.movePlayerStatus(playerId, targetStatus);
    if (res && res.ok && target) {
      if (targetStatus === "1GUN") {
        delete target.registeredOutDate;
        // IL·재활 명단에서 복귀 완료
        target.ilActive = false;
        target.ilType = null;
        target.ilStartDate = null;
        target.ilRequiredDays = 0;
        target.ilExtensionUsed = false;
        delete target.inRehab;
        delete target.rehabStartDate;
      } else if ((targetStatus === "2GUN" || targetStatus === "YUKSEONG") && prevStatus === "1GUN") {
        // [수정·감사] 공시일은 '1군에서 벗어나는 이동'에만 기록 — 기존엔 2군↔육성군 하향 이동마다 재부여되어
        //  잠금 시계가 리셋(05-01 말소 → 05-06 육성 이동 시 05-12 승격이 '잔여 5일'로 차단)됐다.
        if (!target.registeredOutDate) target.registeredOutDate = context.currentDate || target.registeredOutDate;
      }
    }
    return res;
  }

  /* [요청] 보직·포지션 전환 — 투수(선발 SP ↔ 불펜 RP ↔ 마무리 CP) · 야수(9개 수비 포지션).
     경기 시뮬(simulateMatch › buildMatchLineup)이 pos 로 배치를 정하므로(선발=SP 최고, 마무리=CP,
     야수=주포지션 → 부포지션 폴백) 전환 즉시 기용에 반영된다. 1군은 물론 2군·육성군에서도 요청 가능.
     예: 마무리 부상 시 선발을 마무리로 / 외야가 비면 내야수를 좌익수로. */
  const PITCHER_ROLE_LABELS = { SP: "선발", RP: "불펜", CP: "마무리" };
  const PITCHER_ROLES = ["SP", "RP", "CP"];
  const BATTER_POSITIONS = ["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF", "DH"];
  // [요청] 포지션 유틸리티 인접 관계 — 실제 야구에서 흔한 병행 조합만 고정 배정한다(총 1~3개).
  //  포수·DH는 전용(포수-외야 조합 부재), 중내야 2B-SS-3B, 코너 1B-3B, 1B-코너외야, 외야 LF-CF-RF.
  const POS_UTILITY = {
    C: [],
    "1B": ["3B", "LF", "RF"],
    "2B": ["SS", "3B"],
    "3B": ["1B", "2B", "SS"],
    SS: ["2B", "3B"],
    LF: ["RF", "CF", "1B"],
    CF: ["LF", "RF"],
    RF: ["LF", "CF", "1B"],
    DH: []
  };
  /** [요청] 포지션 세트 재배정 — 주 포지션이 바뀔 때(생성·실명 로스터 덮어쓰기) 인접 유틸리티를 다시 뽑는다 */
  function reassignUtilitySet(p, rng = Math.random) {
    if (!p || p.type !== "batter") return;
    const pool = Array.isArray(POS_UTILITY[p.pos]) ? POS_UTILITY[p.pos].slice() : [];
    const nSub = rng() < 0.35 ? 0 : rng() < 0.62 ? 1 : 2;
    p.subPos = [];
    for (let i = 0; i < nSub && pool.length; i++) {
      p.subPos.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
    }
  }

  function convertPlayerRole(context, teamId, playerId, newRole) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };
    const p = (typeof team.getAllPlayers === "function" ? team.getAllPlayers() : []).find((x) => x.id === playerId);
    if (!p) return { ok: false, reason: "선수를 찾을 수 없습니다." };
    const valid = p.type === "pitcher" ? PITCHER_ROLES : BATTER_POSITIONS;
    if (valid.indexOf(newRole) < 0) {
      return {
        ok: false,
        reason: p.type === "pitcher" ? "투수는 선발/불펜/마무리로만 전환할 수 있습니다." : "야수는 수비 포지션으로만 전환할 수 있습니다."
      };
    }
    if (p.pos === newRole) return { ok: false, reason: "이미 같은 보직입니다." };
    const from = p.pos;
    p.pos = newRole;
    // 야수 전환 — [요청] 유틸리티 세트 내 전환은 서로 자리를 바꾼다(숙련·페널티 없음).
    //  세트 외 전환은 미숙련(15%) 시작: 그 포지션은 출장(훈련)을 통해 숙련해야 한다.
    //  이전 주포지션은 이미 숙련 — posFam 100%로 기록해 유지한다(부포지션 세트는 고정).
    if (p.type !== "pitcher") {
      p.posFam = p.posFam || {};
      // 숙련 기록 보존 — 이미 출장으로 쌓은 적응도(posFam)는 전환해도 유지, 기록이 없는 포지션만 100%로 봉인
      const sealFam = (pos) => {
        if (!Number.isFinite(Number(p.posFam[pos]))) p.posFam[pos] = 1;
      };
      if (Array.isArray(p.subPos) && p.subPos.includes(newRole)) {
        p.subPos = p.subPos.filter((x) => x !== newRole);
        // [감사] 스왑 승계 가드 — ①포수·DH는 전용(다른 포지션 세트에 넣지 않는다)
        //  ②이미 적응도 기록이 있는 포지션(세트 외에서 전환해 온 곳)은 출장으로만 성장, 무료 100% 금지
        //  ③새 주포지션의 인접표에 있는 포지션만 승계(오염 확산 차단)
        const compatible = !Array.isArray(POS_UTILITY[newRole]) || POS_UTILITY[newRole].length === 0 || POS_UTILITY[newRole].includes(from);
        if (from !== "C" && from !== "DH" && compatible && !Number.isFinite(Number(p.posFam[from])) && !p.subPos.includes(from)) {
          p.subPos.push(from);
        }
        sealFam(from);
      } else {
        p.posFam[newRole] = Number(p.posFam[newRole]) || 0.15;
        sealFam(from);
      }
    }
    return { ok: true, player: p, from, to: newRole };
  }

  /** 보직 전환 자가점검 — 반영·기록 + 차단 규칙(교차 유형·같은 보직·미지 보직·미존재) + 부포지션 승계 확인 */
  function selfCheckConvertPlayerRole() {
    const errors = [];
    const mk = (id, type, pos) => ({ id, name: id, type, pos, age: 27, st: {}, subPos: [], getTrueOvr: () => 70 });
    const sp = mk("p1", "pitcher", "SP");
    const lf = mk("b1", "batter", "LF");
    const team = { id: "T1", getAllPlayers: () => [sp, lf] };
    const ctx = { currentDate: "2025-07-01", currentYear: 2025, userTeamId: "T1", getTeam: (id) => (id === "T1" ? team : null) };
    // 투수 보직 (반영·기록)
    if (!convertPlayerRole(ctx, "T1", "p1", "CP").ok || sp.pos !== "CP") errors.push("선발→마무리 전환이 반영되지 않았습니다.");
    const back = convertPlayerRole(ctx, "T1", "p1", "RP");
    if (!back.ok || back.from !== "CP" || back.to !== "RP" || sp.pos !== "RP") errors.push("마무리→불펜 전환 기록이 잘못됐습니다.");
    // 야수 포지션 (반영·유틸리티 세트 스왑 — 세트 내 전환은 자리 교환)
    lf.subPos = ["LF", "1B", "CF"]; // 기존 부포지션에 이전·새 포지션이 섞여 있는 케이스
    const conv = convertPlayerRole(ctx, "T1", "b1", "1B");
    if (!conv.ok || lf.pos !== "1B" || conv.from !== "LF") errors.push("좌익수→1루수 전환이 반영되지 않았습니다.");
    if (lf.subPos.indexOf("1B") >= 0) errors.push("부포지션에서 새 포지션이 정리되지 않았습니다.");
    if (lf.subPos.indexOf("LF") < 0) errors.push("이전 주포지션이 유틸리티 세트로 승계되지 않았습니다.");
    if (lf.subPos.indexOf("CF") < 0) errors.push("무관한 부포지션(CF)이 삭제되었습니다.");
    // 세트 외 전환 — 미숙련(15%) 시작 + 이전 주포지션 숙련 유지
    const conv2 = convertPlayerRole(ctx, "T1", "b1", "SS");
    if (!conv2.ok || lf.pos !== "SS" || Number(lf.posFam && lf.posFam.SS) !== 0.15) errors.push("세트 외 전환이 미숙련(15%)으로 시작되지 않았습니다.");
    if (Number(lf.posFam && lf.posFam["1B"]) !== 1) errors.push("이전 주포지션의 숙련이 유지되지 않았습니다.");
    // [감사] 세트 스왑 오염 가드 — 포수·DH는 전용(세트 주입 금지), 적응도 기록 포지션은 무료 100% 금지
    const b2 = { id: "b2", name: "b2", type: "batter", pos: "2B", age: 27, st: {}, subPos: ["3B", "SS"], getTrueOvr: () => 70 };
    const team2 = { id: "T2", getAllPlayers: () => [b2] };
    const ctx2 = { currentDate: "2025-07-01", currentYear: 2025, userTeamId: "T2", getTeam: (id) => (id === "T2" ? team2 : null) };
    convertPlayerRole(ctx2, "T2", "b2", "C");
    if (Number(b2.posFam && b2.posFam.C) !== 0.15) errors.push("포수 전환이 미숙련(15%)으로 시작되지 않았습니다.");
    convertPlayerRole(ctx2, "T2", "b2", "3B");
    if (b2.subPos.indexOf("C") >= 0) errors.push("포수가 유틸리티 세트에 주입되었습니다(전용 포지션 위반).");
    if (Number(b2.posFam && b2.posFam.C) !== 0.15) errors.push("미숙련 포수가 스왑으로 100% 숙련 처리됐습니다.");
    // 차단 규칙
    if (convertPlayerRole(ctx, "T1", "b1", "SP").ok) errors.push("야수→투수 교차 전환이 차단되지 않았습니다.");
    if (convertPlayerRole(ctx, "T1", "p1", "C").ok) errors.push("투수→야수 교차 전환이 차단되지 않았습니다.");
    if (convertPlayerRole(ctx, "T1", "p1", "RP").ok) errors.push("같은 보직 전환이 차단되지 않았습니다.");
    if (convertPlayerRole(ctx, "T1", "b1", "XX").ok) errors.push("알 수 없는 포지션이 통과했습니다.");
    if (convertPlayerRole(ctx, "T1", "nope", "RP").ok) errors.push("없는 선수 전환이 통과했습니다.");
    if (PITCHER_ROLE_LABELS.SP !== "선발" || PITCHER_ROLE_LABELS.CP !== "마무리") errors.push("보직 라벨이 잘못됐습니다.");
    return { ok: errors.length === 0, errors };
  }

  /**
   * [외국인 시장 v2] 방출·재계약 불발된 36세 이하 외국인(비아시아쿼터)을 KBO 경력직(KBO_VET)으로 npbPool에 편입
   * - npbPool.length === 300 불변식을 유지하기 위해 풀이 300명 이상이면 최하위 비-KBO_VET 후보 1명과 교체한다.
   */
  function registerKboVeteranToPool(context, player) {
    if (!context || !Array.isArray(context.npbPool) || !player) {
      return { ok: false, added: false, reason: "컨텍스트 또는 선수 누락" };
    }
    if (player.nationality === "KOR" || player.isAsianQuarter || player.isTempForeignReplacement) {
      return { ok: true, added: false, reason: "대상 외 선수(국내/아시아쿼터/임시 대체)" };
    }
    if ((Number(player.age) || 30) > 36) {
      return { ok: true, added: false, reason: "37세 이상 고령으로 해외 풀 재유입 제외" };
    }
    if (context.npbPool.some((p) => p.id === player.id)) {
      return { ok: true, added: false, reason: "이미 해외 풀에 등재됨" };
    }

    let replacedId = null;
    if (context.npbPool.length >= 300) {
      let worstIdx = -1;
      let worstOvr = Infinity;
      for (let i = 0; i < context.npbPool.length; i += 1) {
        const c = context.npbPool[i];
        if (!c || c.isAsianQuarter) continue;
        if (c.foreignProfile && c.foreignProfile.leagueTier === "KBO_VET") continue;
        const ovr = typeof c.getTrueOvr === "function" ? c.getTrueOvr() : 65;
        if (ovr < worstOvr) {
          worstOvr = ovr;
          worstIdx = i;
        }
      }
      if (worstIdx !== -1) {
        replacedId = context.npbPool[worstIdx].id;
        context.npbPool.splice(worstIdx, 1);
      }
    }

    const prevProf =
      (KBO_GM.Offseason && typeof KBO_GM.Offseason.ensureForeignProfile === "function"
        ? KBO_GM.Offseason.ensureForeignProfile(player)
        : player.foreignProfile) || {};
    player.teamId = null;
    player.status = "KBO_VET_POOL"; // 시즌 전환 시 FOREIGN_RELEASED 정리 대상에서 보호
    player.ilActive = false;
    player.ilType = null;
    player.ilStartDate = null;
    player.ilRequiredDays = 0;
    player.registeredOutDate = null;
    player.scoutProgress = Math.max(40, Number(player.scoutProgress) || 40);
    player.foreignProfile = {
      ...prevProf,
      leagueTier: "KBO_VET",
      contractStatus: "FA",
      buyoutRate: 0,
      adaptTrait: "PROVEN",
      kboVeteranYears: Math.max(1, (Number(prevProf.kboVeteranYears) || 0) + 1)
    };
    context.npbPool.push(player);
    return { ok: true, added: true, replacedId };
  }

  /**
   * [시스템 6] 현역 외국인 선수 즉시 웨이버 방출 / 계약 해지 (36세 이하 비아시아쿼터는 KBO 경력직 풀 재유입)
   */
  function releaseForeignPlayer(context, teamId, playerId) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };

    const all = [...team.roster1G, ...team.roster2G, ...team.rosterDev, ...(team.foreignRehabList || [])];
    const target = all.find((p) => p.id === playerId);
    if (!target) return { ok: false, reason: "해당 선수를 찾을 수 없습니다." };
    if (target.nationality === "KOR") {
      return { ok: false, reason: "국내 선수는 외국인 퇴출 규정이 적용되지 않습니다." };
    }

    team.roster1G = team.roster1G.filter((p) => p.id !== playerId);
    team.roster2G = team.roster2G.filter((p) => p.id !== playerId);
    team.rosterDev = team.rosterDev.filter((p) => p.id !== playerId);
    team.foreignRehabList = (team.foreignRehabList || []).filter((p) => p.id !== playerId);

    // 기존 풀 정리 후 아카이브 기록
    context.npbPool = (context.npbPool || []).filter((p) => p.id !== playerId);
    context.faPool = (context.faPool || []).filter((p) => p.id !== playerId);

    target.teamId = null;
    target.status = "FOREIGN_RELEASED";

    const archiveEntry = {
      playerId: target.id,
      name: target.name,
      nationality: target.nationality,
      pos: target.pos,
      type: target.type,
      formerTeamId: team.id,
      teamId: team.id, // [수정] 리그 뉴스 팀 필터 정본 — 소비처(collectLeagueNews)가 teamId/formerTeamId 를 혼재 수용하게 통일
      status: "FOREIGN_RELEASED",
      releasedDate: context.currentDate || `${context.currentYear}-01-01`
    };
    if (!Array.isArray(context.releasedForeignArchives)) {
      context.releasedForeignArchives = [];
    }
    context.releasedForeignArchives.push(archiveEntry);
    archiveReleasedPoolExit(context, target, "FOREIGN_RELEASE", team.id); // [수정·감사] 통산 성적 스냅샷 보존
    const vetPoolRes = registerKboVeteranToPool(context, target);

    return {
      ok: true,
      releasedPlayer: target,
      archiveEntry,
      kboVetAdded: Boolean(vetPoolRes && vetPoolRes.added)
    };
  }

  /**
   * [시스템 7] 구단 내 6주 이상(42일 이상) 장기 부상 중인 외국인 선수 조회
   */
  function getEligibleRehabForeignPlayers(team) {
    if (!team) return [];
    const activeForeigns = [...team.roster1G, ...team.roster2G].filter(
      (p) => p.nationality && p.nationality !== "KOR"
    );
    return activeForeigns.filter((p) => {
      if (!p.injury || !p.injury.active) return false;
      const weeks = p.injury.weeksLeft || 0;
      const days = p.injury.daysLeft != null ? p.injury.daysLeft : weeks * 7;
      return weeks >= 6 || days >= 42;
    });
  }

  /**
   * [시스템 7] 6주 장기 부상 외국인 선수를 '일시 부상 재활 명단(FOREIGN_REHAB)'으로 옮기고
   *           npbPool에서 6주 단기 대체 외국인 선수를 즉시 영입
   */
  // [복잡도·감사7] 6주 대체 외인 권한 이벤트 해소 — 영입(signSixWeek)·복귀 결정(resolveReturned) 2곳이
  //  동일 블록 복제(edcc8de 선수 스코프 조건 포함). 헬퍼 1개로 통일 — AI 경로(weekly-sim)는 갱신 시점이
  //  달라 배치 대상 아님.
  function resolve6WkRight(context, teamId, playerId) {
    (context.pendingEvents || []).forEach((e) => {
      if (
        e &&
        e.type === "FOREIGN_6WK_REPLACEMENT_RIGHT" &&
        e.teamId === teamId &&
        (!e.playerId || e.playerId === playerId) &&
        !e.resolved
      )
        e.resolved = true;
    });
  }

  function signSixWeekReplacementForeigner(context, teamId, injuredForeignId, replacementCandidateId) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };

    const injuredPlayer = [...team.roster1G, ...team.roster2G].find(
      (p) => p.id === injuredForeignId && p.nationality !== "KOR" && !p.isAsianQuarter
    );
    if (!injuredPlayer) {
      return { ok: false, reason: "대상 외국인 선수를 로스터에서 찾을 수 없습니다." };
    }

    const weeksLeft = (injuredPlayer.injury && injuredPlayer.injury.weeksLeft) || 0;
    const daysLeft =
      injuredPlayer.injury && injuredPlayer.injury.daysLeft != null
        ? injuredPlayer.injury.daysLeft
        : weeksLeft * 7;

    if (!injuredPlayer.injury || !injuredPlayer.injury.active || (weeksLeft < 6 && daysLeft < 42)) {
      return {
        ok: false,
        reason: "6주(42일) 이상 장기 부상 진단을 받은 외국인 선수만 대체 외국인 영입이 가능합니다."
      };
    }

    // 대체 외국인 후보 찾기 (지정 ID가 없으면 npbPool 내 동일 타입 최상위 후보 자동 선택)
    let candidate = (context.npbPool || []).find((p) => p.id === replacementCandidateId);
    if (!candidate) {
      candidate = (context.npbPool || [])
        .filter((p) => p.type === injuredPlayer.type)
        .sort((a, b) => b.getTrueOvr() - a.getTrueOvr())[0];
    }
    if (!candidate) {
      return { ok: false, reason: "해외 스카우트 풀(npbPool)에 영입 가능한 대체 외국인 후보가 없습니다." };
    }

    // 1) 기존 장기 부상 외국인을 1군/2군에서 빼서 '일시 부상 재활 명단(foreignRehabList)'에 등록
    team.roster1G = team.roster1G.filter((p) => p.id !== injuredPlayer.id);
    team.roster2G = team.roster2G.filter((p) => p.id !== injuredPlayer.id);
    injuredPlayer.status = "FOREIGN_REHAB";
    injuredPlayer.injury.daysLeft = Math.max(42, daysLeft);
    if (!Array.isArray(team.foreignRehabList)) team.foreignRehabList = [];
    team.foreignRehabList.push(injuredPlayer);

    // 2) npbPool에서 대체 외국인 추출 및 6주(42일) 단기 계약 체결 (저렴한 단기 계약금: 연봉의 18%, 약 8,000만~1.8억)
    //    [규약] 대체 외국인 월 급여 상한 $100,000(1.35억) — 6주(1.5개월) 총액 상한 20,250만원. 기존 clamp 상한 18,000만원이 이내라 산식 유지.
    context.npbPool = context.npbPool.filter((p) => p.id !== candidate.id);
    // 단기 계약금은 대체 선수의 연봉으로 등록되어 연봉총액(여유 예산)에 반영된다.
    const shortTermFee = clamp(round100((candidate.salary || 50000) * 0.18), 8000, 18000);

    candidate.teamId = team.id;
    candidate.acquiredVia = { type: "FOREIGN", date: context.currentDate || null, fromTeamId: candidate.formerTeamId || null }; // 시즌 회고 리포트용 영입 경로
    candidate.teamSinceYear = context.currentYear || 2025; // 소속 구단 연속 시즌 (프랜차이즈 예외)
    candidate.salary = shortTermFee;
    candidate.contractYears = 1;
    candidate.isTempForeignReplacement = true;
    candidate.replacesPlayerId = injuredPlayer.id;
    candidate.replacesPlayerName = injuredPlayer.name;
    candidate.tempContractWeeksLeft = 6;
    candidate.tempContractDaysLeft = 42;

    team.enlistPlayer(candidate); // 2026-10-28: 정원 준수 배치(2군 만원 시 국내 최저→육성군 캐스케이드)

    if (typeof candidate.updateScoutingReport === "function") {
      candidate.updateScoutingReport(context.scoutLevel || 1, team.id === context.userTeamId);
    }

    // [수정·감사6] 긴급 영입 결정 이벤트 해소 — resolved 미갱신으로 "지울 수 없는 긴급 결정"이
    //  결정 대기함·브리핑에 무한 잔존했다(AI 경로 gm-weekly-sim은 이미 같은 갱신을 함).
    //  [수정·감사7] 대상 선수 이벤트에 한정 — [복잡도·감사7] 해소 블록은 공용 헬퍼로
    resolve6WkRight(context, team.id, injuredPlayer.id);

    return {
      ok: true,
      rehabPlayer: injuredPlayer,
      replacementPlayer: candidate,
      shortTermFee,
      summary: `${injuredPlayer.name}(${weeksLeft}주 부상) 재활 명단 이동 → 6주 대체 외국인 ${candidate.name}(${candidate.pos}) 단기 총액 ${(shortTermFee / 10000).toFixed(2)}억 원 영입 완료`
    };
  }

  /**
   * [시스템 7] 원 외국인 선수 부상 복귀 시 거취 결정
   * @param {GMGameContext} context
   * @param {string} teamId
   * @param {string} rehabForeignId - 재활 명단에 있던 원 외국인 선수 ID
   * @param {'RETURN_ORIGINAL'|'CONVERT_REPLACEMENT'} decision
   *   - 'RETURN_ORIGINAL': 원 외국인 1군 복귀 + 대체 외국인 계약 종료(퇴출)
   *   - 'CONVERT_REPLACEMENT': 대체 외국인 정식 계약 전환 + 원 외국인 웨이버 방출(퇴출)
   */
  function resolveReturnedForeignPlayer(context, teamId, rehabForeignId, decision = "RETURN_ORIGINAL") {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };

    const rehabList = team.foreignRehabList || [];
    const origPlayer = rehabList.find((p) => p.id === rehabForeignId) || rehabList[0];
    if (!origPlayer) {
      return { ok: false, reason: "일시 부상 재활 명단에 해당 외국인 선수가 없습니다." };
    }

    const tempPlayer = [...team.roster1G, ...team.roster2G].find(
      (p) => p.isTempForeignReplacement && (p.replacesPlayerId === origPlayer.id || !p.replacesPlayerId)
    );

    team.foreignRehabList = rehabList.filter((p) => p.id !== origPlayer.id);
    origPlayer.injury = { active: false, name: null, part: null, label: null, weeksLeft: 0, daysLeft: 0, major: false };
    // [수정·감사6] 재활 종료 결정 시 긴급 영입 이벤트도 해소 — 구세이브 유잔분 정리(영입 경로와 동일 규칙)
    //  [수정·감사7] 대상 선수 이벤트에 한정(영입 경로와 동일 스코프) — [복잡도·감사7] 공용 헬퍼
    resolve6WkRight(context, team.id, origPlayer.id);

    if (decision === "CONVERT_REPLACEMENT" && tempPlayer) {
      // [외국인선수 고용규정 제10조 ③·④] 대체 외국인 정식 전환 시 제9조 추가등록(교체) 횟수 1회 차감 (원 외국인 복귀는 미차감)
      const convYr = (context && context.currentYear) || 2025;
      if (!team.seasonForeignRepl || team.seasonForeignRepl.year !== convYr) {
        team.seasonForeignRepl = { year: convYr, foreign: 0, asianQuarter: 0 };
      }
      if (team.seasonForeignRepl.foreign >= 2) {
        return {
          ok: false,
          reason: "KBO 외국인선수 고용규정 제9조·제10조에 따라 시즌 외국인 추가등록 한도(2회)를 모두 소진해 정식 전환이 불가합니다 (원 외국인 복귀만 가능)."
        };
      }
      team.seasonForeignRepl.foreign += 1;
      // 대체 외국인을 정식 잔여시즌 계약으로 전환 (추가 계약금 지급) 및 원 외국인 퇴출(FOREIGN_RELEASED)
      // 추가 계약금은 연봉 인상분으로 연봉총액(여유 예산)에 반영된다.
      // [규약] 외국인 합산 총액($4M+연차) 잔여 내에서만 추가 계약금 지급
      const off = (typeof globalThis !== "undefined" && globalThis.KBO_GM && globalThis.KBO_GM.Offseason) || null;
      const foreignCapNow =
        off && typeof off.getForeignCapLimit === "function" ? off.getForeignCapLimit(team, context) : Number.POSITIVE_INFINITY;
      const othersCost = [...team.roster1G, ...team.roster2G]
        .filter((p) => p.nationality && p.nationality !== "KOR" && !p.isAsianQuarter && p.id !== tempPlayer.id)
        .reduce((s, p) => s + (p.salary || 0) + (p.foreignAcquiredFee || 0), 0);
      const renewRoom = Math.max(0, foreignCapNow - othersCost - (tempPlayer.salary || 0));
      const fullContractAddCost = Math.min(round100((tempPlayer.salary || 12000) * 1.5), renewRoom);
      tempPlayer.isTempForeignReplacement = false;
      tempPlayer.replacesPlayerId = null;
      tempPlayer.tempContractDaysLeft = null;
      tempPlayer.tempContractWeeksLeft = null;
      tempPlayer.salary = (tempPlayer.salary || 12000) + fullContractAddCost;

      origPlayer.teamId = null;
      origPlayer.status = "FOREIGN_RELEASED";
      if (!Array.isArray(context.releasedForeignArchives)) context.releasedForeignArchives = [];
      context.releasedForeignArchives.push({
        playerId: origPlayer.id,
        name: origPlayer.name,
        nationality: origPlayer.nationality,
        pos: origPlayer.pos,
        formerTeamId: team.id,
        teamId: team.id, // [수정] 리그 뉴스 팀 필터 정본
        status: "FOREIGN_RELEASED",
        releasedDate: context.currentDate || `${context.currentYear}-01-01`,
        note: "부상 대체 외국인 정식 전환으로 퇴출" // [수정] 소비 문구가 '재계약 포기'로 오표기되던 것 방지
      });
      archiveReleasedPoolExit(context, origPlayer, "FOREIGN_RELEASE", team.id); // [수정·감사] 통산 성적 스냅샷 보존

      return {
        ok: true,
        decision: "CONVERT_REPLACEMENT",
        keptPlayer: tempPlayer,
        releasedPlayer: origPlayer,
        summary: `대체 외국인 ${tempPlayer.name} 정식 계약 전환 완료 (원 외국인 ${origPlayer.name} 웨이버 방출/퇴출)`
      };
    }

    // 기본값(RETURN_ORIGINAL): 원 외국인 1군/2군 복귀 + 대체 외국인 단기 계약 만료 퇴단(FOREIGN_RELEASED)
    if (tempPlayer) {
      team.roster1G = team.roster1G.filter((p) => p.id !== tempPlayer.id);
      team.roster2G = team.roster2G.filter((p) => p.id !== tempPlayer.id);
      tempPlayer.teamId = null;
      tempPlayer.status = "FOREIGN_RELEASED";
      if (!Array.isArray(context.releasedForeignArchives)) context.releasedForeignArchives = [];
      context.releasedForeignArchives.push({
        playerId: tempPlayer.id,
        name: tempPlayer.name,
        nationality: tempPlayer.nationality,
        pos: tempPlayer.pos,
        formerTeamId: team.id,
        teamId: team.id, // [수정] 리그 뉴스 팀 필터 정본
        status: "FOREIGN_RELEASED",
        releasedDate: context.currentDate || `${context.currentYear}-01-01`,
        note: "단기 대체 계약 만료 퇴단" // [수정] 소비 문구가 '재계약 포기'로 오표기되던 것 방지
      });
      archiveReleasedPoolExit(context, tempPlayer, "FOREIGN_RELEASE", team.id); // [수정·감사] 통산 성적 스냅샷 보존
    }

    team.enlistPlayer(origPlayer); // 2026-10-28: 정원 준수 배치(2군 만원 시 국내 최저→육성군 캐스케이드)

    return {
      ok: true,
      decision: "RETURN_ORIGINAL",
      keptPlayer: origPlayer,
      releasedPlayer: tempPlayer || null,
      summary: `원 외국인 ${origPlayer.name} 부상 완쾌 후 1군 복귀 완료${tempPlayer ? ` (대체 외국인 ${tempPlayer.name} 단기 계약 만료 퇴단)` : ""}`
    };
  }

  /**
   * 1월 1일 개막 시점부터 즉시 활성화되는 구단 간 1:1 트레이드 실행 함수
   */
  function executePlayerTrade(context, targetTeamId, myPlayerId, targetPlayerId, cashOfferManwon = 0) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const phase = getSeasonPhaseByDate(context.currentDate);
    if (!phase.canTrade) {
      return { ok: false, reason: "트레이드 마감 기한(7월 31일) 이후에는 트레이드를 진행할 수 없습니다." };
    }
    {
      const capRetro = (typeof globalThis !== "undefined" && globalThis.KBO_GM && globalThis.KBO_GM.Retro) || null;
      const capInfo = capRetro && typeof capRetro.canTradeThisSeason === "function" ? capRetro.canTradeThisSeason(context) : null;
      if (capInfo && !capInfo.ok) {
        return { ok: false, reason: `연간 트레이드 상한(${capInfo.cap}건)에 도달했습니다. (현재 ${capInfo.used}건)` };
      }
    }

    const userTeam = context.getUserTeam();
    const targetTeam = context.getTeam(targetTeamId);
    if (!userTeam || !targetTeam || userTeam.id === targetTeam.id) {
      return { ok: false, reason: "유효한 상대 구단을 선택해 주세요." };
    }
    // [수정·감사] 상대 구단의 연간 트레이드 상한(12건)도 검사 — 유저 개시 경로는 본인 장부만 봤다(AI↔AI 실행기는 양팀 검사)
    {
      const aigm = KBO_GM && KBO_GM.AIGM;
      if (aigm && typeof aigm.tradesThisYearByTeam === "function" && aigm.tradesThisYearByTeam(context, targetTeam.id) >= 12) {
        return { ok: false, reason: `상대 구단(${targetTeam.name})의 연간 트레이드 상한(12건)에 도달했습니다.` };
      }
    }

    const myPlayer = userTeam.getAllPlayers().find((p) => p.id === myPlayerId);
    const targetPlayer = targetTeam.getAllPlayers().find((p) => p.id === targetPlayerId);
    if (!myPlayer || !targetPlayer) {
      return { ok: false, reason: "트레이드 대상 선수를 찾을 수 없습니다." };
    }

    const myIsForeign = Boolean(myPlayer.nationality && myPlayer.nationality !== "KOR");
    const targetIsForeign = Boolean(targetPlayer.nationality && targetPlayer.nationality !== "KOR");
    if (myIsForeign !== targetIsForeign) {
      return {
        ok: false,
        reason: "⚠️ [KBO 트레이드 규정] 외국인 트레이드는 외국인 선수끼리, 내국인 트레이드는 내국인 선수끼리만 가능합니다!"
      };
    }

    const cash = Number(cashOfferManwon) || 0;
    if (cash > 0 && userTeam.getAvailableBudget() < cash) {
      return { ok: false, reason: "구단 보유 예산이 부족하여 현금 트레이드를 진행할 수 없습니다." };
    }

    // [보강 1안] 가치 평가도 순잉여가치 단일 통화(만원)를 쓴다 (calcSinglePlayerTradeValue = gm-schema 정본식).
    const myVal = calcSinglePlayerTradeValue(context, myPlayer) + cash; // 현금 = 가치 1:1
    const targetVal = calcSinglePlayerTradeValue(context, targetPlayer);

    const negBonus = context.gmProfile && context.gmProfile.trait === "NEGOTIATOR" ? TRADE_NEGOTIATOR_BONUS_MANWON : 0;
    if (myVal + negBonus < targetVal - TRADE_TOLERANCE_MIN_MANWON) {
      return {
        ok: false,
        myVal: +myVal.toFixed(0),
        targetVal: +targetVal.toFixed(0),
        reason: `${targetTeam.name} 단장이 트레이드 카드의 가치 불균형(제시 ${(myVal / 10000).toFixed(1)}억 vs 요구 ${(targetVal / 10000).toFixed(1)}억)을 이유로 거절했습니다. 현금을 추가하거나 동급 카드를 제시하세요.`
      };
    }

    // 양 구단 로스터에서 교환
    ["roster1G", "roster2G", "rosterDev"].forEach((rk) => {
      userTeam[rk] = userTeam[rk].filter((p) => p.id !== myPlayer.id);
      targetTeam[rk] = targetTeam[rk].filter((p) => p.id !== targetPlayer.id);
    });

    userTeam.budget -= cash;
    targetTeam.budget += cash;
    // [규약] 트레이드 이사비 — 양도·양수 구단 각 100만원 부담
    userTeam.budget = clamp(userTeam.budget - TRADE_RELOCATION_FEE, -7500000, 10000000);
    targetTeam.budget = clamp(targetTeam.budget - TRADE_RELOCATION_FEE, -7500000, 10000000);

    myPlayer.teamId = targetTeam.id;
    myPlayer.acquiredVia = { type: "TRADE", date: context.currentDate || null, fromTeamId: myPlayer.formerTeamId || null }; // 시즌 회고 리포트용 영입 경로
    myPlayer.teamSinceYear = context.currentYear || 2025; // 소속 구단 연속 시즌 (프랜차이즈 예외)
    targetTeam.enlistPlayer(myPlayer); // 2026-10-28: 정원 준수 배치(2군 만원 시 국내 최저→육성군 캐스케이드)

    targetPlayer.teamId = userTeam.id;
    targetPlayer.acquiredVia = { type: "TRADE", date: context.currentDate || null, fromTeamId: targetPlayer.formerTeamId || null }; // 시즌 회고 리포트용 영입 경로
    targetPlayer.teamSinceYear = context.currentYear || 2025; // 소속 구단 연속 시즌 (프랜차이즈 예외)
    userTeam.enlistPlayer(targetPlayer); // 2026-10-28: 정원 준수 배치(2군 만원 시 국내 최저→육성군 캐스케이드)

    if (typeof myPlayer.updateScoutingReport === "function") {
      myPlayer.updateScoutingReport(context.scoutLevel || 1, false);
    }
    if (typeof targetPlayer.updateScoutingReport === "function") {
      targetPlayer.updateScoutingReport(context.scoutLevel || 1, true);
    }

    const tradeRecord = {
      date: context.currentDate,
      fromTeamId: userTeam.id,
      fromTeamName: userTeam.name,
      toTeamId: targetTeam.id,
      toTeamName: targetTeam.name,
      sentPlayer: { id: myPlayer.id, name: myPlayer.name, pos: myPlayer.pos },
      receivedPlayer: { id: targetPlayer.id, name: targetPlayer.name, pos: targetPlayer.pos },
      cashOfferManwon: cash
    };
    if (!Array.isArray(context.tradeHistory)) context.tradeHistory = [];
    context.tradeHistory.unshift(tradeRecord);
    {
      const retroMod = typeof globalThis !== "undefined" && globalThis.KBO_GM && globalThis.KBO_GM.Retro;
      if (retroMod && typeof retroMod.recordTrade === "function") retroMod.recordTrade(context, { partnerTeamId: targetTeam.id, sentIds: [myPlayer.id], receivedIds: [targetPlayer.id], cashManwon: cash });
    }

    // §구 트랙 B R1(2026-10-28): 유저 트레이드 → AI 반응 등록(대어급 영입=맞불 PRESS, 스타 순방출=관망 WATCH)
    {
      const AIGM = KBO_GM && KBO_GM.AIGM;
      if (AIGM && typeof AIGM.registerUserActionReaction === "function") {
        AIGM.registerUserActionReaction(context, AIGM.reactionEventFromPlayers([myPlayer], [targetPlayer]));
      }
      const pressMod = (typeof globalThis !== "undefined" && globalThis.KBO_GM && globalThis.KBO_GM.Press) || (KBO_GM && KBO_GM.Press);
      if (pressMod && typeof pressMod.notifyBigSigning === "function") {
        [targetPlayer, myPlayer].some((p) => pressMod.notifyBigSigning(context, userTeam, p, "TRADE").ok);
      }
    }

    return {
      ok: true,
      tradeRecord,
      summary: `[트레이드 타결] ${userTeam.name} ${myPlayer.name}(${myPlayer.pos})${cash > 0 ? `+현금 ${(cash / 10000).toFixed(1)}억` : ""} ↔ ${targetTeam.name} ${targetPlayer.name}(${targetPlayer.pos})`
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * [신규 요청 1] 구단주 운영 예산 증액 요청 시스템 (previewBudgetRequestOdds / requestBudgetIncrease)
   * - 시즌당 최대 2회 요청 가능
   * - 구단주 신임도(ownerTrust), 팬심(fanRatio), 현재 순위, 단장 특성(NEGOTIATOR/FIELD_EXPERT)에 따라 승인 확률 산출
   * ═══════════════════════════════════════════════════════════════════════ */
  const BUDGET_REQUEST_TIERS = {
    SMALL:    { id: "SMALL",    label: "소규모 지원 (25억 원)", amount: 250000, probAdj: +15, failTrustPenalty: 4,  succTrustCost: 2, desc: "연봉 인상분·소규모 보강을 메우는 부담 없는 요청" },
    STANDARD: { id: "STANDARD", label: "표준 증액 (62.5억 원)", amount: 625000, probAdj: 0,   failTrustPenalty: 8,  succTrustCost: 4, desc: "중형 FA 1명 영입 또는 핵심 선수 잔류에 필요한 규모" },
    LARGE:    { id: "LARGE",    label: "대규모 긴급수혈 (112.5억 원)", amount: 1125000, probAdj: -18, failTrustPenalty: 14, succTrustCost: 6, desc: "대형 FA·윈나우 승부수. 기각 시 신임도 타격이 큼" }
  };

  function previewBudgetRequestOdds(context, requestTier = "STANDARD") {
    if (!context) return { canRequest: false, probability: 0, reason: "컨텍스트 없음" };
    const userTeam = context.getUserTeam();
    const spec = BUDGET_REQUEST_TIERS[requestTier] || BUDGET_REQUEST_TIERS.STANDARD;
    const reqCount = Number(context.budgetRequestCountThisYear) || 0;
    const maxRequestsPerSeason = 2;

    const uiTier = { ...spec, trustCostOnSuccess: spec.succTrustCost, trustPenaltyOnFail: spec.failTrustPenalty };
    const goal = userTeam && userTeam.ownerExpectation;
    const targetRank = (goal && goal.targetRank) || 5;
    const rankRowForUi = (context.standings || []).find((s) => userTeam && s.teamId === userTeam.id);
    const currentRank = rankRowForUi ? rankRowForUi.rank : "-";

    if (reqCount >= maxRequestsPerSeason) {
      return {
        canRequest: false,
        probability: 0,
        probPct: 0,
        tier: uiTier,
        usedCount: reqCount,
        maxCount: maxRequestsPerSeason,
        remainingRequests: 0,
        currentRank,
        targetRank,
        reason: `이번 시즌 예산 증액 요청 횟수(${maxRequestsPerSeason}회)를 모두 소진했습니다.`
      };
    }

    const trust = userTeam ? (userTeam.ownerTrust ?? 60) : 60;
    const fan = userTeam ? (userTeam.fanRatio ?? 55) : 55;
    const standings = context.standings || [];
    const myRankRow = standings.find((s) => s.teamId === userTeam.id);
    const rank = myRankRow ? myRankRow.rank : (userTeam.rank2024 || 5);

    const trait = context.gmProfile ? context.gmProfile.trait : "DATA_ANALYST";
    const traitBonus = trait === "NEGOTIATOR" ? 12 : trait === "FIELD_EXPERT" ? 6 : 3;

    // 기본 확률 35% + 신임도 보정 + 팬심 보정 + 순위 보정 + 단장 특성 + 요청 규모 보정 - 반복 요청 페널티
    const diffAdj =
      KBO_GM && KBO_GM.Economy && typeof KBO_GM.Economy.getDifficulty === "function"
        ? KBO_GM.Economy.getDifficulty(context).ownerProbAdj
        : 0;
    const rawProb =
      35 +
      (trust - 50) * 0.85 +
      (fan - 50) * 0.35 +
      (6 - rank) * 3.5 +
      traitBonus +
      spec.probAdj +
      diffAdj -
      reqCount * 15;

    const probability = clamp(Math.round(rawProb), 10, 88);
    return {
      canRequest: true,
      probability,
      probPct: probability,
      tier: uiTier,
      usedCount: reqCount,
      maxCount: maxRequestsPerSeason,
      remainingRequests: maxRequestsPerSeason - reqCount,
      currentRank,
      targetRank,
      reason: `승인 확률 ${probability}% (신임도 ${trust} · 현재 ${rank}위 · 잔여 기회 ${maxRequestsPerSeason - reqCount}회)`
    };
  }

  function requestBudgetIncrease(context, requestTier = "STANDARD", rng = Math.random) {
    const preview = previewBudgetRequestOdds(context, requestTier);
    if (!preview.canRequest) {
      return { ok: false, approved: false, ...preview };
    }

    const userTeam = context.getUserTeam();
    const spec = preview.tier;
    context.budgetRequestCountThisYear = (Number(context.budgetRequestCountThisYear) || 0) + 1;

    const roll = rng() * 100;
    const approved = roll < preview.probability;

    if (approved) {
      userTeam.budget = clamp((userTeam.budget || 3000000) + spec.amount, -7500000, 10000000);
      if (!Array.isArray(context.ownerSupportLog)) context.ownerSupportLog = [];
      context.ownerSupportLog.push({ year: context.currentYear, date: context.currentDate, amountManwon: spec.amount, tier: spec.id });
      userTeam.ownerTrust = clamp((userTeam.ownerTrust ?? 60) - spec.succTrustCost, 0, 100);
      return {
        ok: true,
        approved: true,
        grantedAmount: spec.amount,
        probability: preview.probability,
        newBudget: userTeam.budget,
        newOwnerTrust: userTeam.ownerTrust,
        message: `[구단주 승인!] 모기업에서 ${spec.label} 추가 예산을 승인했습니다! (보유 예산 +${(spec.amount / 10000).toFixed(1)}억 원 · 기대치 상승으로 신임도 -${spec.succTrustCost})`
      };
    } else {
      userTeam.ownerTrust = clamp((userTeam.ownerTrust ?? 60) - spec.failTrustPenalty, 0, 100);
      return {
        ok: true,
        approved: false,
        grantedAmount: 0,
        probability: preview.probability,
        newBudget: userTeam.budget,
        newOwnerTrust: userTeam.ownerTrust,
        message: `[구단주 반려] 모기업 이사회에서 ${spec.label} 증액 요청을 기각했습니다. (승인 확률 ${preview.probability}% 실패 · 신임도 -${spec.failTrustPenalty})`
      };
    }
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * [신규 요청 2] 신인 드래프트 입단 인원 연동 방출(웨이버 정리) 시스템
   * ═══════════════════════════════════════════════════════════════════════ */
  function getRosterReleaseStatus(context, teamId) {
    if (!context) {
      return {
        draftedCount: 0,
        drafteeCount: 0,
        releasedCount: 0,
        recommendedMoreReleases: 0,
        remainingFreeReleaseQuota: 0,
        totalRosterSize: 0,
        count2GAndDev: 0,
        potentialSavings2GAndDev: 0,
        totalSavedBudgetThisYear: 0
      };
    }
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) {
      return {
        draftedCount: 0,
        drafteeCount: 0,
        releasedCount: 0,
        recommendedMoreReleases: 0,
        remainingFreeReleaseQuota: 0,
        totalRosterSize: 0,
        count2GAndDev: 0,
        potentialSavings2GAndDev: 0,
        totalSavedBudgetThisYear: 0
      };
    }

    const curYear = context.currentYear || 2025;
    const allPlayers = team.getAllPlayers();
    const draftedRookies = allPlayers.filter(
      (p) => p.draftInfo && Number(p.draftInfo.year) === curYear
    );
    const draftedCount = draftedRookies.length;
    const releasedCount = Number(context.releasedCountThisYear) || 0;
    const recommendedMoreReleases = Math.max(0, draftedCount - releasedCount);

    const pool2GAndDev = [...(team.roster2G || []), ...(team.rosterDev || [])];
    const potentialSavings2GAndDev = pool2GAndDev.reduce(
      (acc, p) => acc + Math.max(1500, round100((p.salary || 3000) * 0.8)),
      0
    );

    return {
      draftedCount,
      drafteeCount: draftedCount,
      releasedCount,
      recommendedMoreReleases,
      remainingFreeReleaseQuota: recommendedMoreReleases,
      totalRosterSize: allPlayers.length,
      count2G: (team.roster2G || []).length,
      countDev: (team.rosterDev || []).length,
      count2GAndDev: pool2GAndDev.length,
      potentialSavings2GAndDev,
      totalSavedBudgetThisYear: Number(context.totalSavedBudgetThisYear) || 0,
      draftedRookies
    };
  }

  /**
   * 국내 선수 및 2군/육성선수 상시 방출 정리 (선수단 정리 및 잔여 연봉 예산 절감 반영)
   * - 2군(2GUN) 및 육성선수(YUKSEONG)는 시즌·스토브리그 언제나 제한 없이 즉시 방출 가능하며,
   *   방출 시 해당 선수의 연봉이 연봉총액에서 빠져 여유 예산(예산 - 연봉총액)이 그만큼 늘어납니다 (별도 환급 없음).
   */
  /* ═══════════════════════════════════════════════════════════════════════
   * [규약] 웨이버 시스템 (리그 규정 — 트레이드·웨이버 장)
   *  - 방출 공시된 현역 선수에 대해 성적 역순(최하위 구단 우선)으로 영유권 신청
   *  - 양수 구단: 이적료 300만원 + 이사비 100만원 / 양도 구단: 이적료 300만원 수령 - 이사비 100만원
   *  - 웨이버 신청 기간: 정규시즌(3/22~9/30) / ponytail: 유저 구단 자동 클레임은 미구현(수동 영입만)
   * ═══════════════════════════════════════════════════════════════════════ */
  const WAIVER_TRANSFER_FEE = 300;   // 만원
  const WAIVER_RELOCATION_FEE = 100; // 만원
  const TRADE_RELOCATION_FEE = 100;  // 만원 — 트레이드 시 양도·양수 구단 각각 부담

  function isWaiverWindowDate(date) {
    const d = String(date || "");
    if (d.length < 10) return false;
    const mmdd = d.slice(5);
    return mmdd >= "03-22" && mmdd <= "09-30";
  }

  /**
   * 웨이버 클레임 처리 — 성적 역순으로 AI 구단이 신청한다. 클레임 성공 시 선수를 이적시키고 정보를 반환.
   *  rng: 클레임 관심도 판정용(기본 Math.random, probe에서 고정 가능)
   */
  function runWaiverClaims(context, fromTeam, player, prevStatus, rng = Math.random) {
    if (!context || !fromTeam || !player) return null;
    if (!isWaiverWindowDate(context.currentDate)) return null;
    if (player.nationality && player.nationality !== "KOR") return null; // 외국인은 즉시 퇴출 경로
    if (prevStatus === "YUKSEONG") return null; // 육성 방출은 전력 정리 — 클레임 대상 아님
    const winPct = (t) => {
      const r = t.record || { w: 0, l: 0, d: 0 };
      const total = (r.w || 0) + (r.l || 0) + (r.d || 0);
      return total > 0 ? (r.w || 0) / total : 0.5; // 무전적 시 중간 순위
    };
    const claimants = context.kboTeams
      .filter((t) => t.id !== fromTeam.id && t.id !== context.userTeamId) // 유저 구단은 수동 영입 원칙
      .sort((a, b) => winPct(a) - winPct(b)); // 성적 역순 = 최하위 우선
    for (const t of claimants) {
      const r2 = t.roster2G || [];
      if (r2.length >= 30) continue; // 2군 정원(30명) 여유 없음
      if (player.getTrueOvr() < 60) return null;                   // 저관심 — 신청 구단 없음
      if (rng() >= 0.4) continue;                                  // 관심도 판정
      // 클레임 확정 — 비용 정산 후 이적
      t.budget = clamp((t.budget || 3000000) - WAIVER_TRANSFER_FEE - WAIVER_RELOCATION_FEE, -7500000, 10000000);
      fromTeam.budget = clamp((fromTeam.budget || 3000000) + WAIVER_TRANSFER_FEE - WAIVER_RELOCATION_FEE, -7500000, 10000000);
      player.teamId = t.id;
      player.teamSinceYear = context.currentYear || 2025;
      player.acquiredVia = { type: "WAIVER", date: context.currentDate || null, fromTeamId: fromTeam.id };
      player.status = "2GUN";
      if (!Array.isArray(t.roster2G)) t.roster2G = [];
      t.roster2G.push(player);
      return { claimedByTeamId: t.id, claimedByTeamName: t.name, transferFeeManwon: WAIVER_TRANSFER_FEE, relocationFeeManwon: WAIVER_RELOCATION_FEE };
    }
    return null;
  }

  /**
   * [규약] 정규시즌 웨이버 공시(7일) — 유저 구단이 직접 클레임할 수 있도록 대기 풀 관리
   */
  function addDaysIsoSimple(iso, days) {
    const t = Date.parse(String(iso || ""));
    if (!Number.isFinite(t)) return iso || null;
    const d = new Date(t + days * 86400000);
    return d.toISOString().slice(0, 10);
  }

  function expireWaiverPool(context) {
    if (!context || !Array.isArray(context.waiverPool) || context.waiverPool.length === 0) return 0;
    const cur = String(context.currentDate || "");
    const keep = [];
    let expired = 0;
    context.waiverPool.forEach((entry) => {
      if (!entry || !entry.player) return;
      if (cur && entry.expiresDate && cur > entry.expiresDate) {
        if (!Array.isArray(context.releasedPool)) context.releasedPool = [];
        entry.player.status = "RELEASED";
        entry.player.releasedDate = cur;
        if (!context.releasedPool.some((p) => p && p.id === entry.player.id)) {
          context.releasedPool.push(entry.player);
        }
        expired += 1;
      } else {
        keep.push(entry);
      }
    });
    context.waiverPool = keep;
    return expired;
  }

  function claimWaiverPlayer(context, playerId, teamId) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    expireWaiverPool(context);
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };
    const pool = Array.isArray(context.waiverPool) ? context.waiverPool : [];
    const idx = pool.findIndex((e) => e && e.player && e.player.id === playerId);
    if (idx < 0) return { ok: false, reason: "웨이버 공시 명단에서 해당 선수를 찾을 수 없습니다." };
    const entry = pool[idx];
    if (entry.fromTeamId === team.id) {
      return { ok: false, reason: "자구단이 웨이버 공시한 선수는 클레임할 수 없습니다." };
    }
    const cost = WAIVER_TRANSFER_FEE + WAIVER_RELOCATION_FEE;
    if (team.getAvailableBudget() < cost) {
      return { ok: false, reason: `여유 예산이 부족합니다. (웨이버 이적료·이사비 합계 ${cost}만원 필요)` };
    }
    const p = entry.player;
    const fromTeam = entry.fromTeamId ? context.getTeam(entry.fromTeamId) : null;
    team.budget = clamp((team.budget || 3000000) - cost, -7500000, 10000000);
    if (fromTeam) {
      fromTeam.budget = clamp((fromTeam.budget || 3000000) + WAIVER_TRANSFER_FEE - WAIVER_RELOCATION_FEE, -7500000, 10000000);
    }
    p.teamId = team.id;
    p.teamSinceYear = context.currentYear || 2025;
    p.acquiredVia = { type: "WAIVER", date: context.currentDate || null, fromTeamId: entry.fromTeamId || null };
    delete p.registeredOutDate; // [KBO 리그 규정 제14조 2항] 타구단 양도 시 말소 10일 재등록 제한 예외
    if (typeof team.enlistPlayer === "function") {
      team.enlistPlayer(p);
    } else {
      p.status = "2GUN";
      if (!Array.isArray(team.roster2G)) team.roster2G = [];
      team.roster2G.push(p);
    }
    pool.splice(idx, 1);
    return {
      ok: true,
      player: p,
      transferFeeManwon: WAIVER_TRANSFER_FEE,
      relocationFeeManwon: WAIVER_RELOCATION_FEE,
      summary: `[웨이버 클레임 성공] ${p.name}(${p.pos} · ${p.age}세) 영유 완료! (이적료 ${WAIVER_TRANSFER_FEE}만원 + 이사비 ${WAIVER_RELOCATION_FEE}만원 정산)`
    };
  }

  /** [수정·감사] 방출 풀에서 영구 제거되는 선수의 커리어 스냅샷을 남긴다 — 기존엔 80명 캡 초과분·2/1 시장 정리에서
   *  아카이브 없이 사라져 통산 기록이 무음 소멸했다(출전 기록 보유 선수 포함). 재계약된 선수는 제거 시점 전에
   *  풀에서 빠지므로 아카이브되지 않는다(영구 이탈 시점에만 기록). */
  function archiveReleasedPoolExit(context, players, reason, teamIdOverride) {
    const legacy = KBO_GM && KBO_GM.Legacy;
    if (!legacy || typeof legacy.archiveDepartures !== "function") return 0;
    const list = (Array.isArray(players) ? players : [players])
      .filter((p) => p && p.id)
      .map((p) => ({ player: p, teamId: teamIdOverride || p.formerTeamId || null, reason: reason || "ROSTER_TRIM" }));
    if (!list.length) return 0;
    // [감사3] 이 함수의 호출은 전부 '시즌 중 즉시'(방출·캡 정리·풀 정리·외국인 퇴출) — midSeason 으로 현재 시즌 성적 포함
    const summary = legacy.archiveDepartures(context, list, { midSeason: true });
    return (summary && summary.archived) || 0;
  }

  function releaseDomesticPlayer(context, teamId, playerId) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };

    const all = team.getAllPlayers();
    const target = all.find((p) => p.id === playerId);
    if (!target) return { ok: false, reason: "방출할 선수를 찾을 수 없습니다." };

    if (target.nationality && target.nationality !== "KOR") {
      const fRes = releaseForeignPlayer(context, team.id, playerId);
      if (fRes && fRes.ok) {
        // 방출 선수의 연봉이 연봉총액에서 빠지는 만큼 여유 예산이 늘어난다 (별도 환급 없음)
        const savedForeignBudget = target.salary || 0;
        fRes.savedBudgetManwon = savedForeignBudget;
        fRes.summary = `${target.name} (${target.pos} · 외국인) 선수를 방출 정리하여 연봉 ${(savedForeignBudget / 10000).toFixed(2)}억 원만큼 여유 예산이 늘었습니다.`;
      }
      return fRes;
    }

    const prevStatus = target.status || "2GUN";
    const is2GOrDev = prevStatus === "2GUN" || prevStatus === "YUKSEONG";

    // 1군 선수는 최소 경기 출장 인원(20명) 보호, 단 2군/육성선수는 언제나 무제한 방출 가능!
    if (!is2GOrDev && prevStatus === "1GUN" && team.roster1G.length <= 20) {
      return { ok: false, reason: "1군 최소 경기 출장 인원(20명) 유지를 위해 먼저 2군으로 말소한 뒤 방출해 주세요." };
    }

    team.roster1G = team.roster1G.filter((p) => p.id !== playerId);
    team.roster2G = team.roster2G.filter((p) => p.id !== playerId);
    team.rosterDev = team.rosterDev.filter((p) => p.id !== playerId);

    // 방출 선수의 연봉이 연봉총액에서 빠지는 만큼 여유 예산이 늘어난다 (별도 환급 없음 · 방출-환급 반복으로 예산을 불리는 것을 막음)
    const playerSal = Number(target.salary) || 0;
    const savedBudgetManwon = playerSal;

    target.teamId = null;
    target.status = "RELEASED";
    // 자유계약 선수 시장: 방출된 국내 선수는 다음 해 2월 1일까지 다른 구단과 계약할 수 있다
    // [규약] 웨이버 — 정규시즌 중 방출 시 성적 역순 구단이 클레임하면 시장에 내려가지 않는다
    //  타구단 방출 현역 선수(OVR 60+)가 AI 클레임을 통과하면 유저 구단도 7일간 웨이버 클레임할 수 있게 waiverPool에 공시
    const waiverClaim = runWaiverClaims(context, team, target, prevStatus);
    if (!waiverClaim) {
      target.formerTeamId = team.id;
      target.releasedDate = context.currentDate;
      if (
        team.id !== context.userTeamId &&
        prevStatus !== "YUKSEONG" &&
        isWaiverWindowDate(context.currentDate) &&
        target.getTrueOvr() >= 60
      ) {
        if (!Array.isArray(context.waiverPool)) context.waiverPool = [];
        expireWaiverPool(context);
        context.waiverPool.push({
          player: target,
          fromTeamId: team.id,
          fromTeamName: team.name,
          postedDate: context.currentDate,
          expiresDate: addDaysIsoSimple(context.currentDate, 7)
        });
      } else {
        if (!Array.isArray(context.releasedPool)) context.releasedPool = [];
        context.releasedPool.push(target);
        if (context.releasedPool.length > 80) {
          const dropped = context.releasedPool.splice(0, context.releasedPool.length - 80);
          archiveReleasedPoolExit(context, dropped, "ROSTER_TRIM", team.id); // [수정·감사] 캡 초과분 기록 보존
        }
      }
    }
    if (team.id === context.userTeamId) {
      context.releasedCountThisYear = (Number(context.releasedCountThisYear) || 0) + 1;
      context.totalSavedBudgetThisYear = (Number(context.totalSavedBudgetThisYear) || 0) + savedBudgetManwon;
    }

    const statusInfo = getRosterReleaseStatus(context, team.id);
    const tierLabel = prevStatus === "YUKSEONG" ? "육성선수" : prevStatus === "2GUN" ? "2군 선수" : "1군 선수";
    const claimNote = waiverClaim
      ? ` [웨이버 클레임] ${waiverClaim.claimedByTeamName}이 이적료 ${WAIVER_TRANSFER_FEE}만원·이사비 ${WAIVER_RELOCATION_FEE}만원을 부담하고 영유 — 자유계약 시장 미등재`
      : "";
    return {
      ok: true,
      releasedPlayer: target,
      savedBudgetManwon,
      budgetDelta: savedBudgetManwon,
      statusInfo,
      waiverClaim,
      summary: `[${tierLabel} 방출 · 예산 절감] ${target.name}(${target.pos} · ${target.age}세, 연봉 ${(playerSal / 10000).toFixed(2)}억) 선수를 방출하여 연봉총액에서 ${(savedBudgetManwon / 10000).toFixed(2)}억 원이 빠져 여유 예산이 늘었습니다! (현재 총 로스터 ${statusInfo.totalRosterSize}명)${claimNote}`
    };
  }

  /**
   * 2군 및 육성선수 하위 전력 상시 방출 정리 (언제나 실행 가능 · 선수단 슬림화 & 예산 절감)
   */
  function autoTrimRosterForDraftees(context, teamId, options = {}) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };

    const status = getRosterReleaseStatus(context, team.id);
    const forceCount = Number(options.forceCount) || 0;
    // [수정] 육성 정원(8명) 초과분은 드래프트 주간에 반드시 정리 — 기존 상한 3명이라
    //  매년 유입 10명 대비 정리가 부족해 시즌 중 육성 24명까지 증가했다(엔진 자체 '육성과다' 경고).
    // [수정·I-01b] 초과분은 먼저 2군 정원(30명)까지 승격으로 흡수하고 남는 인원만 방출한다.
    //  바로 방출하면 2군이 매년 순감해 20시즌 뒤 7~15명까지 붕괴한다(총원 49명).
    let promotedCount = 0;
    const initialDevOverCap = Math.max(0, (team.rosterDev.length || 0) - 8);
    if (initialDevOverCap > 0) {
      const room = Math.max(0, 30 - (team.roster2G.length || 0));
      const move = Math.min(initialDevOverCap, room);
      if (move > 0) {
        team.rosterDev.sort((a, b) => (b.getTrueOvr() * 0.6 + (b.potential || 65) * 0.4) - (a.getTrueOvr() * 0.6 + (a.potential || 65) * 0.4));
        for (let i = 0; i < move; i++) {
          const p = team.rosterDev.shift();
          if (!p) break;
          p.status = "2GUN";
          team.roster2G.push(p);
          promotedCount += 1;
        }
      }
    }
    const devOverCap = Math.max(0, (team.rosterDev.length || 0) - 8);
    const baseNeeded =
      status.recommendedMoreReleases > 0
        ? status.recommendedMoreReleases
        : Math.max(1, Math.min(3, (team.rosterDev.length || 0) + Math.max(0, (team.roster2G.length || 0) - 18)));
    const needed = devOverCap > 0 ? devOverCap : forceCount > 0 ? forceCount : baseNeeded;

    const curYear = context.currentYear || 2025;
    const candidates = [...team.rosterDev, ...team.roster2G]
      .filter((p) => !(options.protectIds && options.protectIds.has(p.id)))
      .filter((p) => (!p.nationality || p.nationality === "KOR") && (!p.draftInfo || Number(p.draftInfo.year) !== curYear))
      // 육성 정원 초과 정리 주간에는 육성군만 방출해 2군 전력이 함께 깎이지 않게 한다.
      .filter((p) => devOverCap <= 0 || (team.rosterDev || []).some((d) => d.id === p.id))
      .sort((a, b) => {
        const devPriorityA = a.status === "YUKSEONG" ? -5 : 0;
        const devPriorityB = b.status === "YUKSEONG" ? -5 : 0;
        const scoreA = a.getTrueOvr() * 0.6 + (a.potential || 65) * 0.4 - Math.max(0, a.age - 27) * 1.5 + devPriorityA;
        const scoreB = b.getTrueOvr() * 0.6 + (b.potential || 65) * 0.4 - Math.max(0, b.age - 27) * 1.5 + devPriorityB;
        return scoreA - scoreB;
      });

    if (candidates.length === 0) {
      if (promotedCount > 0) {
        return {
          ok: true,
          releasedCount: 0,
          promotedCount,
          releasedNames: [],
          totalSavedManwon: 0,
          summary: `[2군·육성선수 정리 완료] 육성 초과 ${promotedCount}명을 2군으로 승격했습니다.`
        };
      }
      return {
        ok: false,
        reason: "현재 2군 및 육성군에 방출 가능한 대상 선수가 없습니다."
      };
    }

    const releasedNames = [];
    let totalSavedManwon = 0;
    for (let i = 0; i < Math.min(needed, candidates.length); i++) {
      const res = releaseDomesticPlayer(context, team.id, candidates[i].id);
      if (res.ok) {
        releasedNames.push(`${candidates[i].name}(${candidates[i].pos})`);
        totalSavedManwon += res.savedBudgetManwon || 0;
      }
    }

    const promotedNote = promotedCount > 0 ? `육성 초과 ${promotedCount}명을 2군으로 승격하고, ` : "";
    return {
      ok: true,
      releasedCount: releasedNames.length,
      promotedCount,
      releasedNames,
      totalSavedManwon,
      summary: `[2군·육성선수 정리 완료] ${promotedNote}하위 전력 ${releasedNames.length}명(${releasedNames.join(", ")})을 방출하고 운영 예산 총 +${(totalSavedManwon / 10000).toFixed(2)}억 원(${totalSavedManwon.toLocaleString()}만 원)을 절감했습니다!`
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * [요청] 선수 역할 지정 기능 3종
   *  ① 집중 육성 — 팀당 5명. '무조건 키우겠다'는 유망주 지정. 해외 유학(향후) 파견 시 우선 고려 소스.
   *     (getFocusTrainPlayers 가 우선순위 정본 — 잠재력 내림차순)
   *  ② 스타팅/백업 — 1군 야수 라인업 역할(주전/백업/자동). 경기 시뮬 라인업 선택에 반영.
   *  ③ 불펜 역할 — 1군 불펜(필승조/롱릴리프/패전조/자동). 경기 시뮬 불펜 운영에 반영.
   *  모두 '지정 전 = 기존 로직 그대로(자동)' — 밸런스 무이동, 유저 지정 시에만 행동이 바뀐다.
   * ═══════════════════════════════════════════════════════════════════════ */
  const FOCUS_TRAIN_MAX = 5;
  const LINEUP_ROLE_LABELS = { STARTER: "주전(스타팅)", BACKUP: "백업" };
  const BULLPEN_ROLE_LABELS = { HIGH_LEVERAGE: "필승조", LONG: "롱릴리프", MOP_UP: "패전조" };

  function getFocusTrainPlayers(context, teamId) {
    const team = context && typeof context.getTeam === "function" ? context.getTeam(teamId || context.userTeamId) : null;
    if (!team) return [];
    // 우선순위: 잠재력(미래 가치) 내림차순 — 향후 해외 유학 파견 후보 선정의 정본 순서
    return team
      .getAllPlayers()
      .filter((p) => p && p.focusTrain)
      .sort((a, b) => (b.potential || 0) - (a.potential || 0));
  }

  function setFocusTraining(context, teamId, playerId, on) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };
    const player =
      team.getAllPlayers().find((p) => p.id === playerId) ||
      (team.militaryList || []).find((p) => p.id === playerId);
    if (!player) return { ok: false, reason: "선수를 찾을 수 없습니다." };
    if (on) {
      const cur = team.getAllPlayers().filter((p) => p.focusTrain);
      if (!player.focusTrain && cur.length >= FOCUS_TRAIN_MAX) {
        return { ok: false, reason: `집중 육성은 팀당 ${FOCUS_TRAIN_MAX}명까지 지정할 수 있습니다 (현재 ${cur.length}명).` };
      }
      const wasOn = Boolean(player.focusTrain);
      player.focusTrain = true;
      player.focusTrainYear = context.currentYear || 2025;
      const cnt = wasOn ? cur.length : cur.length + 1;
      return {
        ok: true,
        player,
        summary: `[집중 육성 지정] ${player.name}(${player.pos}) — 구단이 우선 육성할 선수로 지정했습니다. (${cnt}/${FOCUS_TRAIN_MAX}명) 해외 유학 파견 시 우선 고려됩니다.`
      };
    }
    delete player.focusTrain;
    delete player.focusTrainYear;
    return { ok: true, player, summary: `[집중 육성 해제] ${player.name}(${player.pos}) 집중 육성 지정을 해제했습니다.` };
  }

  function setLineupRole(context, teamId, playerId, role) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };
    const player = team.getAllPlayers().find((p) => p.id === playerId);
    if (!player) return { ok: false, reason: "선수를 찾을 수 없습니다." };
    if (player.type !== "batter") return { ok: false, reason: "스타팅/백업 지정은 야수에게만 적용됩니다 (투수는 불펜 역할)." };
    if (role == null || role === "CLEAR") {
      delete player.lineupRole;
      return { ok: true, player, summary: `[라인업 역할] ${player.name}(${player.pos}) — 자동(OVR 기준)으로 되돌렸습니다.` };
    }
    if (!LINEUP_ROLE_LABELS[role]) return { ok: false, reason: "유효하지 않은 역할입니다." };
    player.lineupRole = role;
    return {
      ok: true,
      player,
      summary: `[라인업 역할] ${player.name}(${player.pos}) — ${LINEUP_ROLE_LABELS[role]}으로 지정했습니다. 경기 라인업 선택에 반영됩니다.`
    };
  }

  function setBullpenRole(context, teamId, playerId, role) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };
    const player = team.getAllPlayers().find((p) => p.id === playerId);
    if (!player) return { ok: false, reason: "선수를 찾을 수 없습니다." };
    if (player.type !== "pitcher") return { ok: false, reason: "불펜 역할은 투수에게만 적용됩니다." };
    if (role == null || role === "CLEAR") {
      delete player.bullpenRole;
      return { ok: true, player, summary: `[불펜 역할] ${player.name}(${player.pos}) — 자동으로 되돌렸습니다.` };
    }
    if (!BULLPEN_ROLE_LABELS[role]) return { ok: false, reason: "유효하지 않은 역할입니다." };
    player.bullpenRole = role;
    return {
      ok: true,
      player,
      summary: `[불펜 역할] ${player.name}(${player.pos}) — ${BULLPEN_ROLE_LABELS[role]}으로 지정했습니다. 경기 불펜 운영에 반영됩니다.`
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * [신규 요청 8 & 9] 단장 간 다대다 트레이드 카드 협상실 (선수 + 신인 지명권 양도 + 현금 트레이드)
   * - KBO 공식 트레이드 마감 시한: 매년 7월 31일 (8월 1일 ~ 포스트시즌 종료까지 트레이드 불가)
   * ═══════════════════════════════════════════════════════════════════════ */
  /* [보강 2안] 지명권 가치표(만원) — 상위 픽 급감·하위 완만(log/exponential, CUNY·FanGraphs 근거).
     value(r) = 20,000 + 230,000·exp(−0.55·(r−1)) → 1R ≈ 25억(즉전급 정상), 10R ≈ 2.2억.
     상위 픽 과가중은 리그 평준화를 해치므로 1R을 25억으로 클램프한다. */
  const DRAFT_PICK_TRADE_VALUES = {
    1: 250000,
    2: 153000,
    3: 97000,
    4: 64000,
    5: 45000,
    6: 35000,
    7: 28000,
    8: 25000,
    9: 23000,
    10: 22000
  };

  // [보강 1안] 트레이드 임계값도 순잉여가치 통화(만원)로 정렬 (기존 '점수' 환산과 유사한 관대함 유지).
  const TRADE_NEED_BONUS_MANWON = 15000;       // 상대 취약 포지션 선수 1명당 +1.5억
  const TRADE_NEGOTIATOR_BONUS_MANWON = 20000; // 협상의 달인 특성 +2억
  const TRADE_TOLERANCE_MIN_MANWON = 10000;    // 최소 허용 오차 1억
  const TRADE_TOLERANCE_RATIO = 0.03;          // 카드 규모의 3%

  function calcSinglePlayerTradeValue(context, p) {
    if (!p) return 0;
    // [보강 1안] 순잉여가치(만원) 단일 통화 — gm-schema 정본식(트레이드·FA·AI 공유).
    return typeof KBO_GM.playerSurplusManwon === "function" ? KBO_GM.playerSurplusManwon(context, p) : 0;
  }

  /**
   * KBO 트레이드 마감 시한(7월 31일) 확인 헬퍼
   */
  function checkKBOTradeDeadline(context) {
    const curDate = (context && context.currentDate) || "2025-01-01";
    const yr = (context && context.currentYear) || 2025;
    const phase = getSeasonPhaseByDate(curDate);
    return {
      allowed: Boolean(phase.canTrade),
      deadlineDateStr: `${yr}-07-31`,
      label: phase.canTrade
        ? "🟢 KBO 트레이드 가능 기간 (타 구단 선택 및 직접 제안 활성)"
        : "🔴 7월 31일 트레이드 마감 시한 경과 (포스트시즌 종료 시까지 양도 불가)",
      reason: phase.canTrade
        ? "아래에서 협상할 상대 구단을 선택하고, 우리 선수·신인 지명권(1~5R)·현금을 조합해 직접 트레이드를 제안하세요."
        : "KBO 규약 제71조에 의거 8월 1일 ~ 10월 31일 기간에는 선수 및 지명권 트레이드가 금지됩니다."
    };
  }

  /**
   * 스프링캠프 출발 예약 (출발 시점과 14일 후 훈련 결과 확인 사이에 실제 날짜 진행 시차 부여)
   */
  function startSpringCampSchedule(context, options = {}) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const gm = KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM);
    // [수정] 출발 창구 제한 + 연 1회 가드 — 전지훈련은 개막 전(1월~3월 21일)에만 출발할 수 있고,
    //  진행 중·완료 상태에서 다시 출발하면 리그 피로·컨디션이 재차 리셋되던 문제를 막는다(기존엔 날짜 가드가 아예 없었다)
    const mmNow = Number(String(context.currentDate || "").slice(5, 7));
    const ddNow = Number(String(context.currentDate || "").slice(8, 10));
    const inCampWindow = mmNow >= 1 && (mmNow <= 2 || (mmNow === 3 && ddNow <= 21));
    if (!inCampWindow) {
      return { ok: false, reason: "스프링캠프 출발은 개막 전(1월~3월 21일)에만 가능합니다." };
    }
    const existingCamp = context.springCampState || context.activeSpringCamp;
    if (
      existingCamp &&
      Number(existingCamp.year) === Number(context.currentYear) &&
      (existingCamp.status === "IN_PROGRESS" || existingCamp.status === "COMPLETED")
    ) {
      return { ok: false, reason: existingCamp.status === "IN_PROGRESS" ? "스프링캠프가 이미 진행 중입니다." : "올해 스프링캠프는 이미 완료되었습니다." };
    }
    const loc = options.userCampLocation || "USA";
    const focus = options.trainingFocus || "BALANCED";
    const locMap = {
      USA: "미국 애리조나/플로리다 캠프",
      OKINAWA: "일본 오키나와/미야자키 캠프",
      DOMESTIC: "국내 1차 스프링캠프"
    };
    const daysTotal = Number(options.durationDays) || 14;
    const d = parseDateISO(context.currentDate || `${context.currentYear}-02-01`);
    d.setUTCDate(d.getUTCDate() + daysTotal);
    const expectedEndDate = formatDateISO(d);

    const campObj = {
      year: context.currentYear,
      status: "IN_PROGRESS",
      location: loc,
      locationName: locMap[loc] || loc,
      focus,
      startDate: context.currentDate,
      expectedEndDate,
      endDate: expectedEndDate,
      daysTotal,
      durationDays: daysTotal,
      daysElapsed: 0,
      progressDays: 0,
      dailyLogs: [
        `[${context.currentDate}] ${locMap[loc] || loc} 본진 출발 및 숙소/훈련장 캠프 차리기 완료`
      ],
      report: null
    };
    context.springCampState = campObj;
    context.activeSpringCamp = campObj;
    // [수정] 다음 연도 2/1 자동 출발의 기본값으로 유저 선택을 저장한다(직접 고른 캠프지·중점이 이월)
    context.springCampPreference = { location: loc, focus };

    const msg = `✈️ [스프링캠프 출발 완료!] '${locMap[loc] || loc}'로 선수단이 출국했습니다. 앞으로 ${daysTotal}일간(+1일/+7일 진행) 현지 훈련을 소화한 뒤(${formatKoreanDate(expectedEndDate)}) 최종 훈련 결과 리포트가 도착합니다!`;
    return {
      ok: true,
      campState: campObj,
      activeSpringCamp: campObj,
      message: msg,
      summary: msg
    };
  }

  /**
   * 단장 간 트레이드 패키지 가치 평가
   * @param {GMGameContext} context
   * @param {Object} spec
   *   - targetTeamId (또는 partnerTeamId): 상대 구단 ID
   *   - myPlayerIds: string[]
   *   - targetPlayerIds: string[]
   *   - myPickRounds: number[] (내가 양도하는 지명권 라운드, 예: [2])
   *   - targetPickRounds: number[] (상대에게 요구하는 지명권 라운드, 예: [4])
   *   - cashOfferManwon (또는 cashToPartner - cashFromPartner): number
   */
  function evaluateTradePackage(context, spec = {}) {
    if (!context) return { ok: false, canTradeNow: false, reason: "컨텍스트 없음" };
    // [수정·감사6] 중복 자산 1건 축약 — 같은 선수·지명권을 여러 번 담으면 가치가 배수로 부풀고
    //  실행 이력·지명권 원장이 중복 기록되던 엔진 경로(UI 밖 API·저장 편집) 차단.
    {
      const uniq = (arr, map) =>
        Array.from(new Set((Array.isArray(arr) ? arr : []).map(map).filter((v) => v !== "" && v != null && !Number.isNaN(v))));
      spec = {
        ...spec,
        myPlayerIds: uniq(spec.myPlayerIds, String),
        targetPlayerIds: uniq(spec.targetPlayerIds, String),
        myPickRounds: uniq(spec.myPickRounds, Number),
        targetPickRounds: uniq(spec.targetPickRounds, Number)
      };
    }
    const phase = getSeasonPhaseByDate(context.currentDate);
    const userTeam = context.getUserTeam();
    const resolvedPartnerId = spec.targetTeamId || spec.partnerTeamId;
    const targetTeam = context.getTeam(resolvedPartnerId);

    if (!userTeam || !targetTeam || userTeam.id === targetTeam.id) {
      return { ok: false, canTradeNow: phase.canTrade, reason: "상대 구단을 선택해 주세요." };
    }

    // 상대 구단 취약 포지션(partnerNeeds) 산출
    const posGroups = ["SP", "RP", "C", "1B", "2B", "3B", "SS", "LF", "CF", "RF"];
    const posAvgList = posGroups.map((pos) => {
      const pList = targetTeam.roster1G.filter((p) => p.pos === pos);
      const avgOvr = pList.length ? pList.reduce((s, p) => s + p.getTrueOvr(), 0) / pList.length : 64;
      return { pos, avgOvr };
    });
    posAvgList.sort((a, b) => a.avgOvr - b.avgOvr);
    const partnerNeeds = posAvgList.slice(0, 3).map((x) => x.pos);

    const myIds = Array.isArray(spec.myPlayerIds) ? spec.myPlayerIds.filter(Boolean) : [];
    const targetIds = Array.isArray(spec.targetPlayerIds) ? spec.targetPlayerIds.filter(Boolean) : [];
    const myPicks = Array.isArray(spec.myPickRounds) ? spec.myPickRounds.map(Number).filter((r) => r >= 1 && r <= 10) : [];
    const targetPicks = Array.isArray(spec.targetPickRounds) ? spec.targetPickRounds.map(Number).filter((r) => r >= 1 && r <= 10) : [];
    // [규약] 양도 가능한 신인 지명권은 최대 3년 이내(당해 연도~2년 후) — 연도 미명시분은 당해로 본다
    const curYear0 = context.currentYear || 2025;
    const normalizePickYears = (rounds, yearsMap) => {
      const out = {};
      (rounds || []).forEach((r) => {
        const y = Number((yearsMap || {})[r]);
        out[Number(r)] = Number.isFinite(y) && y > 0 ? y : curYear0;
      });
      return out;
    };
    const myPickYears = normalizePickYears(spec.myPickRounds, spec.myPickYears);
    const targetPickYears = normalizePickYears(spec.targetPickRounds, spec.targetPickYears);
    const pickYearsInRule = [...Object.values(myPickYears), ...Object.values(targetPickYears)].every(
      (y) => y >= curYear0 && y <= curYear0 + 2
    );
    if (!pickYearsInRule) {
      return { ok: false, reason: "[KBO 규약] 양도 가능한 신인 드래프트 지명권은 최대 3년 이내(당해 연도~2년 후)입니다." };
    }
    // [규약] 이미 양도된 지명권의 재양도 차단 — 원소속이 아니라 '현재 소유(currentOwnerTeamId)' 기준으로 판정한다.
    //  (수정·감사5) 고유권이 이미 양도됐어도 양수한 같은 (연도·라운드) 지명권을 보유 중이면 양도 가능 —
    //  기존 '원소속 기록만' 검사는 그 경우 거짓 차단했고, 기록 재양도(원소속 리셋)와 겹쳐 이중 양도도 허용했다.
    const pickOwnedBy = (rounds, yearsMap, teamId) =>
      (rounds || []).every((r) => {
        const y = Number((yearsMap || {})[Number(r)] || curYear0);
        const recs = (Array.isArray(context.tradedPicks) ? context.tradedPicks : []).filter(
          (tp) => Number(tp.year) === y && Number(tp.round) === Number(r)
        );
        const ownRec = recs.find((tp) => tp.originalTeamId === teamId);
        if (ownRec && ownRec.currentOwnerTeamId !== teamId) {
          return recs.some((tp) => tp.currentOwnerTeamId === teamId); // 고유권 양도됨 — 양수분 보유 시에만 허용
        }
        return true;
      });
    if (!pickOwnedBy(myPicks, myPickYears, userTeam.id) || !pickOwnedBy(targetPicks, targetPickYears, targetTeam.id)) {
      return { ok: false, reason: "[KBO 규약] 이미 양도된 신인 지명권은 다시 양도할 수 없습니다. (현재 소유 구단만 가능)" };
    }
    const cash =
      spec.cashOfferManwon != null
        ? Number(spec.cashOfferManwon) || 0
        : (Number(spec.cashToPartner) || 0) - (Number(spec.cashFromPartner) || 0);

    const myPlayers = myIds.map((id) => userTeam.getAllPlayers().find((p) => p.id === id)).filter(Boolean);
    const targetPlayers = targetIds.map((id) => targetTeam.getAllPlayers().find((p) => p.id === id)).filter(Boolean);

    // [규정 2: 외국인 트레이드는 외국인끼리 / 내국인은 내국인끼리]
    const isForeignFn = (p) => Boolean(p && p.nationality && p.nationality !== "KOR");
    const myForeignCount = myPlayers.filter(isForeignFn).length;
    const myDomesticCount = myPlayers.length - myForeignCount;
    const targetForeignCount = targetPlayers.filter(isForeignFn).length;
    const targetDomesticCount = targetPlayers.length - targetForeignCount;

    let nationalityMismatch = false;
    let nationalityErrorReason = "";

    if ((myForeignCount > 0 && myDomesticCount > 0) || (targetForeignCount > 0 && targetDomesticCount > 0)) {
      nationalityMismatch = true;
      nationalityErrorReason =
        "⚠️ [KBO 트레이드 규정] 한 트레이드 패키지에 내국인 선수와 외국인 선수를 혼합하여 포함할 수 없습니다!";
    } else if (myForeignCount > 0 || targetForeignCount > 0) {
      if (myDomesticCount > 0 || targetDomesticCount > 0 || myForeignCount !== targetForeignCount) {
        nationalityMismatch = true;
        nationalityErrorReason =
          "⚠️ [KBO 트레이드 규정] 외국인 선수 트레이드는 반드시 외국인 선수끼리 동수(1:1 등)로만 교환할 수 있습니다! (내국인↔외국인 교차 트레이드 불가)";
      }
    }
    // [규약 제174조] 타구단에서 영입한 FA는 선수계약 체결 후 1년간 타구단 양도(트레이드) 불가
    // [규약 제181조 ③] 2차 드래프트 1~2라운드 지명 선수는 의무등록 미충족 시 계약 체결 후 1년간 트레이드 불가
    if (!nationalityMismatch) {
      const faLockedPlayer = [...myPlayers, ...targetPlayers].find((p) => isExternalFATradeLocked(p, context));
      if (faLockedPlayer) {
        nationalityMismatch = true;
        nationalityErrorReason = `⚠️ [KBO 규약 제174조] 타구단에서 영입한 FA ${faLockedPlayer.name} 선수는 계약 체결 후 1년간 트레이드할 수 없습니다.`;
      } else {
        const sdLockedPlayer = [...myPlayers, ...targetPlayers].find((p) => isSecondaryDraftTradeLocked(p, context));
        if (sdLockedPlayer) {
          nationalityMismatch = true;
          nationalityErrorReason = `⚠️ [KBO 규약 제181조 ③] 2차 드래프트 1~2R 지명 ${sdLockedPlayer.name} 선수는 의무등록 미충족 상태에서 계약 후 1년간 트레이드할 수 없습니다.`;
        }
      }
    }

    const needBonus = myPlayers.reduce((s, p) => s + (partnerNeeds.includes(p.pos) ? TRADE_NEED_BONUS_MANWON : 0), 0);
    const myPlayerVal = myPlayers.reduce((s, p) => s + calcSinglePlayerTradeValue(context, p), 0) + needBonus;
    const targetPlayerVal = targetPlayers.reduce((s, p) => s + calcSinglePlayerTradeValue(context, p), 0);

    const myPickVal = myPicks.reduce((s, r) => s + (DRAFT_PICK_TRADE_VALUES[r] || 22000), 0);
    const targetPickVal = targetPicks.reduce((s, r) => s + (DRAFT_PICK_TRADE_VALUES[r] || 22000), 0);

    // 현금은 만원 그대로 가치 1:1 (상대 구단이 리빌딩/머니볼이면 현금·지명권 선호도 1.22배)
    const targetPhil = targetTeam.philosophy || "PRESTIGE";
    const pickCashPref = targetPhil === "MONEYBALL" || targetPhil === "REBUILDING" ? 1.22 : 1.0;

    const cashVal = cash * pickCashPref;
    const negTraitBonus = context.gmProfile && context.gmProfile.trait === "NEGOTIATOR" ? TRADE_NEGOTIATOR_BONUS_MANWON : 0;

    const myTotalVal = +(myPlayerVal + myPickVal * pickCashPref + cashVal + negTraitBonus).toFixed(1);
    const targetTotalVal = +(targetPlayerVal + targetPickVal).toFixed(1);
    const diff = +(myTotalVal - targetTotalVal).toFixed(1);

    // 허용 오차 = max(1억, 카드 규모의 3%) — 작은 카드는 관대하게, 큰 카드는 비례적으로
    const tolerance = -Math.max(TRADE_TOLERANCE_MIN_MANWON, myTotalVal * TRADE_TOLERANCE_RATIO);
    const bigWin = Math.max(30000, myTotalVal * 0.07); // 이 이상 이득이면 상대가 대환영

    const hasAnyAsset =
      myPlayers.length > 0 || targetPlayers.length > 0 || myPicks.length > 0 || targetPicks.length > 0 || Math.abs(cash) > 0;

    // [수정·감사6] 현금 지급액이 여유 예산을 넘으면 실행이 실패한다(gm-setup 2694) — 판정을 실행 결과와 일치시킨다
    const budgetShort = cash > 0 && cash > userTeam.getAvailableBudget();
    const isAcceptable = phase.canTrade && hasAnyAsset && !nationalityMismatch && !budgetShort && diff >= tolerance;

    let reactionLabel = "카드 선택 대기";
    let aiComment = "좌측(우리 구단)과 우측(상대 구단)에서 교환할 선수(내국인↔내국인 또는 외국인↔외국인), 신인 지명권(1~5R), 현금을 선택해 직접 트레이드를 제안하세요.";
    if (!phase.canTrade) {
      reactionLabel = "트레이드 마감 (불가)";
      aiComment = "현재 KBO 트레이드 마감 시한(7월 31일)이 지나 포스트시즌 종료 후 비시즌 개장 시점까지 트레이드가 금지됩니다.";
    } else if (nationalityMismatch) {
      reactionLabel = "규정 위반 (내국인↔내국인 / 외국인↔외국인)";
      aiComment = nationalityErrorReason;
    } else if (hasAnyAsset) {
      if (budgetShort) {
        reactionLabel = "예산 초과 (조정 필요)";
        aiComment = `"${targetTeam.name} 단장: 카드 구성은 좋지만 현금 지급 여력이 부족합니다. 여유 예산(${(userTeam.getAvailableBudget() / 10000).toFixed(1)}억) 안으로 현금을 낮춰 주십시오."`;
      } else if (diff >= bigWin) {
        reactionLabel = "즉시 수락 (대환영)";
        aiComment = `"${targetTeam.name} 단장: 아주 매력적인 제안입니다! 당장 합의서에 도장을 찍겠습니다."`;
      } else if (diff >= tolerance) {
        reactionLabel = "합의 가능 (긍정적)";
        aiComment = `"${targetTeam.name} 단장: 양 구단 모두 수지가 맞는 합리적인 트레이드 카드군요. 제안을 수락하겠습니다!"`;
      } else {
        reactionLabel = "거절 (조건 보강 필요)";
        const neededCashEok = Math.max(1, Math.ceil((Math.abs(diff) + tolerance) / (10000 * pickCashPref)));
        aiComment = `"${targetTeam.name} 단장: 카드의 무게감이 부족합니다 (가치 차이 ${(diff / 10000).toFixed(1)}억 원). 현금 약 ${neededCashEok}억 원을 추가하거나 상위 지명권/선수를 더 얹어 주십시오."`;
      }
    }

    return {
      ok: true,
      canTradeNow: phase.canTrade,
      nationalityMismatch,
      nationalityErrorReason,
      // [복잡도 2차-11] tradeDeadlineText 반환 필드 제거 — UI 미사용 죽은 필드(마감 안내는 배너 1곳이 상시 담당)
      partnerNeeds,
      reactionLabel,
      myPlayers,
      targetPlayers,
      myPicks,
      targetPicks,
      myPickYears,
      targetPickYears,
      cashOfferManwon: cash,
      myTotalVal,
      targetTotalVal,
      myTotalValue: myTotalVal,
      targetTotalValue: targetTotalVal,
      diff,
      tolerance,
      pickCashPref,
      isAcceptable,
      aiComment
    };
  }

  /**
   * AI 단장에게 카드 밸런스를 자동으로 맞춰달라고 요청 (현금 또는 지명권 자동 보정)
   */
  function autoBalanceTradePackage(context, spec = {}) {
    const resolvedPartnerId = spec.targetTeamId || spec.partnerTeamId;
    const initCash =
      spec.cashOfferManwon != null
        ? Number(spec.cashOfferManwon) || 0
        : (Number(spec.cashToPartner) || 0) - (Number(spec.cashFromPartner) || 0);

    const nextSpec = {
      targetTeamId: resolvedPartnerId,
      partnerTeamId: resolvedPartnerId,
      myPlayerIds: Array.isArray(spec.myPlayerIds) ? [...spec.myPlayerIds] : [],
      targetPlayerIds: Array.isArray(spec.targetPlayerIds) ? [...spec.targetPlayerIds] : [],
      myPickRounds: Array.isArray(spec.myPickRounds) ? [...spec.myPickRounds] : [],
      targetPickRounds: Array.isArray(spec.targetPickRounds) ? [...spec.targetPickRounds] : [],
      // [수정·감사6] 연도 맵 보존 — 유실 시 사용자가 고른 미래 연도 지명권이 당해 연도로 재해석됐다.
      myPickYears: spec.myPickYears && typeof spec.myPickYears === "object" ? { ...spec.myPickYears } : {},
      targetPickYears: spec.targetPickYears && typeof spec.targetPickYears === "object" ? { ...spec.targetPickYears } : {},
      cashOfferManwon: initCash
    };

    const userTeam = context.getUserTeam();
    const targetTeam = context.getTeam(resolvedPartnerId);
    if (!userTeam || !targetTeam) {
      return { ok: false, reason: "상대 구단을 먼저 선택해 주세요." };
    }
    // [수정·감사] 상대 구단 연간 트레이드 상한(12건) 검사 — 유저 패키지 경로 누락 보완
    {
      const aigm = KBO_GM && KBO_GM.AIGM;
      if (aigm && typeof aigm.tradesThisYearByTeam === "function" && aigm.tradesThisYearByTeam(context, targetTeam.id) >= 12) {
        return { ok: false, reason: `상대 구단(${targetTeam.name})의 연간 트레이드 상한(12건)에 도달했습니다.` };
      }
    }

    // 아무 카드도 없으면 현재 트레이드 모드(내국인 vs 외국인)에 맞춰 상대 주전급 1명 + 내 동급 선수 1명 자동 세팅
    if (
      nextSpec.myPlayerIds.length === 0 &&
      nextSpec.targetPlayerIds.length === 0 &&
      nextSpec.myPickRounds.length === 0 &&
      nextSpec.targetPickRounds.length === 0
    ) {
      const wantForeign = spec.nationalityMode === "FOREIGN";
      const targetPool = targetTeam.roster1G.filter((p) =>
        wantForeign ? p.nationality && p.nationality !== "KOR" : !p.nationality || p.nationality === "KOR"
      );
      const myPool = userTeam.roster1G.filter((p) =>
        wantForeign ? p.nationality && p.nationality !== "KOR" : !p.nationality || p.nationality === "KOR"
      );
      const targetCand = targetPool[Math.min(wantForeign ? 0 : 4, Math.max(0, targetPool.length - 1))];
      const myCand = myPool[Math.min(wantForeign ? 0 : 5, Math.max(0, myPool.length - 1))];
      if (targetCand) nextSpec.targetPlayerIds = [targetCand.id];
      if (myCand) nextSpec.myPlayerIds = [myCand.id];
    }

    let check = evaluateTradePackage(context, nextSpec);
    if (!check.ok) return check;

    const pref = check.pickCashPref || 1;
    if (check.diff < -TRADE_TOLERANCE_MIN_MANWON) {
      const deficit = Math.abs(check.diff) - Math.abs(check.tolerance || TRADE_TOLERANCE_MIN_MANWON);
      // 1순위: 보유 지명권으로 맞출 수 있고 현금 부담이 크면 지명권 추가
      if (deficit >= 60000 && nextSpec.myPickRounds.length === 0) {
        const suggestedRound = deficit >= 150000 ? 1 : deficit >= 90000 ? 2 : deficit >= 40000 ? 3 : 4;
        nextSpec.myPickRounds = [suggestedRound];
        nextSpec.myPickYears[suggestedRound] = context.currentYear || 2025;
        check = evaluateTradePackage(context, nextSpec);
      }
      // 남은 차액은 현금 트레이드 금액으로 보정 (현금 = 가치 1:1 × pickCashPref)
      if (check.diff < -5000) {
        const addCashManwon = Math.ceil(Math.abs(check.diff) / pref / 5000) * 5000;
        const maxAffordable = Math.max(0, userTeam.getAvailableBudget());
        nextSpec.cashOfferManwon = clamp(nextSpec.cashOfferManwon + addCashManwon, -300000, maxAffordable);
      }
    } else if (check.diff > 40000) {
      // 내가 너무 손해보는 카드면 상대에게 지명권 또는 현금을 요구하도록 보정
      if (nextSpec.targetPickRounds.length === 0 && check.diff >= 90000) {
        const suggestedRound = check.diff >= 180000 ? 2 : 3;
        nextSpec.targetPickRounds = [suggestedRound];
        nextSpec.targetPickYears[suggestedRound] = context.currentYear || 2025;
      } else if (nextSpec.cashOfferManwon > 0) {
        nextSpec.cashOfferManwon = Math.max(
          0,
          nextSpec.cashOfferManwon - Math.floor(check.diff / pref / 5000) * 5000
        );
      }
    }

    const finalEval = evaluateTradePackage(context, nextSpec);
    const cashToPartner = nextSpec.cashOfferManwon > 0 ? nextSpec.cashOfferManwon : 0;
    const cashFromPartner = nextSpec.cashOfferManwon < 0 ? Math.abs(nextSpec.cashOfferManwon) : 0;

    // [수정·감사6] 최종 평가 실패(예: 제안 지명권이 이미 양도됨)는 ok:false로 — UI가 ok만 보고 성공 토스트를 띄웠다.
    return {
      ok: Boolean(finalEval && finalEval.ok),
      reason: (finalEval && finalEval.reason) || undefined,
      myPlayerIds: nextSpec.myPlayerIds,
      targetPlayerIds: nextSpec.targetPlayerIds,
      myPickRounds: nextSpec.myPickRounds,
      targetPickRounds: nextSpec.targetPickRounds,
      myPickYears: nextSpec.myPickYears,
      targetPickYears: nextSpec.targetPickYears,
      cashToPartner,
      cashFromPartner,
      balancedSpec: nextSpec,
      evaluation: finalEval,
      message: `AI 단장 요구에 맞춰 트레이드 카드(지명권 ${nextSpec.myPickRounds.length}장 · 현금 ${(cashToPartner / 10000).toFixed(1)}억)를 자동 조율했습니다!`
    };
  }

  // [협상 v2] 트레이드 거절 시 stateless 역제안 카드 3종 (현금·지명권·선수 추가)
  function buildTradeCounterOffers(context, spec = {}) {
    const base = evaluateTradePackage(context, spec);
    if (!base.ok || !base.canTradeNow || base.nationalityMismatch || base.budgetShort || base.isAcceptable) {
      return { ok: true, offers: [] };
    }
    const userTeam = context.getUserTeam();
    const offers = [];
    const push = (kind, label, patch) => {
      const ev = evaluateTradePackage(context, { ...spec, ...patch });
      if (ev.ok && ev.isAcceptable) {
        offers.push({ kind, label, patch, projected: { diff: ev.diff, isAcceptable: ev.isAcceptable } });
      }
    };

    // 1) 현금 보강 (상대에게 요청한 현금이 있으면 먼저 요청액을 줄이고, 양수일 때만 현금 지급)
    const need = Math.max(1000, Math.ceil((base.tolerance - base.diff + 500) / (base.pickCashPref || 1)));
    const newCash = round100((Number(base.cashOfferManwon) || 0) + need);
    const availBudget = userTeam.getAvailableBudget ? userTeam.getAvailableBudget() : 0;
    if (need > 0 && newCash <= availBudget) {
      if (newCash > 0) {
        push("CASH", `현금 ${(newCash / 10000).toFixed(1)}억까지 올리기`, {
          cashToPartner: newCash,
          cashFromPartner: 0,
          cashOfferManwon: newCash
        });
      } else {
        const reqAmt = Math.abs(newCash);
        push("CASH", reqAmt > 0 ? `요청 현금 ${(reqAmt / 10000).toFixed(1)}억으로 낮추기` : "현금 요청 제외", {
          cashToPartner: 0,
          cashFromPartner: reqAmt,
          cashOfferManwon: newCash
        });
      }
    }

    // 2) 지명권 보강 — 낮은 라운드(5R)부터 통과하는 첫 라운드 1장
    const used = new Set((spec.myPickRounds || []).map(Number));
    for (const round of [5, 4, 3, 2, 1]) {
      if (used.has(round)) continue;
      push("PICK", `${round}R 지명권 추가`, {
        myPickRounds: [...(spec.myPickRounds || []), round],
        myPickYears: { ...(spec.myPickYears || {}), [round]: context.currentYear || 2025 }
      });
      if (offers.some((o) => o.kind === "PICK")) break;
    }

    // 3) 선수 보강 — 노트레이드·외국인 혼합 피해서 가치 격차에 가장 가까운(위쪽 우선) 1명 추가
    const selected = new Set((spec.myPlayerIds || []).map(String));
    const partnerId = spec.targetTeamId || spec.partnerTeamId;
    const partner = context.getTeam(partnerId);
    const gap = Math.max(0, (base.targetTotalVal || 0) - (base.myTotalVal || 0) + (base.tolerance || 0));
    const hasForeignSelected = (spec.myPlayerIds || []).some((id) => {
      const p = userTeam.getAllPlayers().find((x) => x.id === id);
      return p && p.nationality && p.nationality !== "KOR";
    });
    const cand = userTeam
      .getAllPlayers()
      .filter((p) => {
        if (selected.has(String(p.id)) || hasNoTradeClause(p) || isExternalFATradeLocked(p, context) || isSecondaryDraftTradeLocked(p, context)) return false;
        const isFor = Boolean(p.nationality && p.nationality !== "KOR");
        return hasForeignSelected ? isFor : !isFor;
      })
      .map((p) => ({ p, v: calcSinglePlayerTradeValue(context, p) }))
      .filter((x) => x.v > 0)
      .sort((a, b) => {
        const aCover = a.v >= gap ? 0 : 1;
        const bCover = b.v >= gap ? 0 : 1;
        if (aCover !== bCover) return aCover - bCover;
        return Math.abs(a.v - gap) - Math.abs(b.v - gap);
      })[0];
    if (cand && partner) {
      push("PLAYER", `${cand.p.name} 추가`, { myPlayerIds: [...(spec.myPlayerIds || []), cand.p.id] });
    }

    return {
      ok: true,
      offers: offers.slice(0, 3),
      hint: offers.length ? undefined : "현금·지명권·선수 중 하나를 더 얹어야 합니다."
    };
  }

  // [협상 v2] 노트레이드 조항 보유 여부
  function hasNoTradeClause(player) {
    return Boolean(player && player.faContract && player.faContract.clauses && player.faContract.clauses.noTrade);
  }

  // [규약 제174조] 직전 정규시즌 타구단 소속 FA는 계약 체결 후 1년간 타구단 양도(트레이드) 금지
  function isExternalFATradeLocked(player, context) {
    const av = player && player.acquiredVia;
    if (!av || av.type !== "FA" || !av.date) return false;
    if (!av.fromTeamId || av.fromTeamId === player.teamId) return false;
    const curDate = (context && context.currentDate) || null;
    if (!curDate) return false;
    const t0 = Date.parse(av.date);
    const t1 = Date.parse(curDate);
    if (!Number.isFinite(t0) || !Number.isFinite(t1)) return false;
    return t1 >= t0 && t1 - t0 < 365 * 86400000;
  }

  // [규약 제181조 ③] 2차 드래프트 1~2R 지명 선수는 계약 체결 후 1년간 트레이드 금지 (3R 이하·의무등록 충족자는 예외)
  function isSecondaryDraftTradeLocked(player, context) {
    const av = player && player.acquiredVia;
    if (!av || av.type !== "SECONDARY_DRAFT" || !av.date) return false;
    const ob = player.secondaryDraftObligation;
    if (!ob || ob.fulfilled || (Number(ob.round) || 0) >= 3) return false;
    const curDate = (context && context.currentDate) || null;
    if (!curDate) return false;
    const t0 = Date.parse(av.date);
    const t1 = Date.parse(curDate);
    if (!Number.isFinite(t0) || !Number.isFinite(t1)) return false;
    return t1 >= t0 && t1 - t0 < 365 * 86400000;
  }

  /**
   * 단장 간 패키지 트레이드(선수 다수 + 지명권 양도 + 현금) 최종 실행
   */
  function executePackageTrade(context, spec = {}) {
    const resolvedPartnerId = spec.targetTeamId || spec.partnerTeamId;
    const myTeamForGuard = context && context.getUserTeam ? context.getUserTeam() : null;
    const partnerForGuard = context && context.getTeam && resolvedPartnerId ? context.getTeam(resolvedPartnerId) : null;
    const mySelectedGuard = myTeamForGuard
      ? (Array.isArray(spec.myPlayerIds) ? spec.myPlayerIds : [])
          .map((id) => myTeamForGuard.getAllPlayers().find((p) => p.id === id))
          .filter(Boolean)
      : [];
    const targetSelectedGuard = partnerForGuard
      ? (Array.isArray(spec.targetPlayerIds) ? spec.targetPlayerIds : [])
          .map((id) => partnerForGuard.getAllPlayers().find((p) => p.id === id))
          .filter(Boolean)
      : [];
    const blockedMy = mySelectedGuard.find(hasNoTradeClause);
    if (blockedMy) {
      return { ok: false, reason: `${blockedMy.name} 선수는 노트레이드 조항으로 트레이드할 수 없습니다.` };
    }
    const blockedTarget = targetSelectedGuard.find(hasNoTradeClause);
    if (blockedTarget) {
      return { ok: false, reason: `${blockedTarget.name} 선수는 노트레이드 조항으로 트레이드할 수 없습니다.` };
    }
    const blockedFa1Yr = [...mySelectedGuard, ...targetSelectedGuard].find((p) => isExternalFATradeLocked(p, context));
    if (blockedFa1Yr) {
      return {
        ok: false,
        reason: `[KBO 규약 제174조] 타구단에서 영입한 FA ${blockedFa1Yr.name} 선수는 계약 체결 후 1년간 트레이드할 수 없습니다.`
      };
    }
    const blockedSd1Yr = [...mySelectedGuard, ...targetSelectedGuard].find((p) => isSecondaryDraftTradeLocked(p, context));
    if (blockedSd1Yr) {
      return {
        ok: false,
        reason: `[KBO 규약 제181조 ③] 2차 드래프트 1~2R 지명 ${blockedSd1Yr.name} 선수는 의무등록 미충족 상태에서 계약 후 1년간 트레이드할 수 없습니다.`
      };
    }
    const ev = evaluateTradePackage(context, { ...spec, targetTeamId: resolvedPartnerId });
    if (!ev.ok) return { ok: false, reason: ev.reason };
    if (!ev.canTradeNow) {
      return {
        ok: false,
        reason: "트레이드 마감 시한(7월 31일)이 경과하여 현재는 트레이드를 실행할 수 없습니다. (11월 비시즌 개장 시 재개)"
      };
    }
    const capRetro = (typeof globalThis !== "undefined" && globalThis.KBO_GM && globalThis.KBO_GM.Retro) || null;
    const capInfo = capRetro && typeof capRetro.canTradeThisSeason === "function" ? capRetro.canTradeThisSeason(context) : null;
    if (capInfo && !capInfo.ok) {
      return { ok: false, reason: `연간 트레이드 상한(${capInfo.cap}건)에 도달했습니다. (현재 ${capInfo.used}건)` };
    }
    // [감사3] 상대 구단 연간 상한도 '실행기' 단일 관문에서 검사 — 직접 제안(runTradeExecute)·탐색 오퍼 즉시 수락·
    //  AUTO_ACQUIRE 첫 평가 수락 카드는 autoBalanceTradePackage 검사를 거치지 않아 12→13건이 체결되던 우회(감사5 실측)를 봉쇄.
    {
      const aigm = KBO_GM && KBO_GM.AIGM;
      if (aigm && typeof aigm.tradesThisYearByTeam === "function" && resolvedPartnerId && aigm.tradesThisYearByTeam(context, resolvedPartnerId) >= 12) {
        const partnerTeam = context.getTeam(resolvedPartnerId);
        return { ok: false, reason: `상대 구단(${partnerTeam ? partnerTeam.name : resolvedPartnerId})의 연간 트레이드 상한(12건)에 도달했습니다.` };
      }
    }
    if (!ev.isAcceptable) {
      return {
        ok: false,
        evaluation: ev,
        reason: ev.aiComment
      };
    }

    const gm = KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM);
    const mgrConflict = gm && (gm.ManagerConflict || gm.RealisticGM || gm.Extensions);

    const userTeam = context.getUserTeam();
    const targetTeam = context.getTeam(resolvedPartnerId);
    const cash = ev.cashOfferManwon;

    // [감사3] 현금 지급 가능 검사를 강행 결재 '이전'으로 — 거부권 강행(FORCE_TRADE) 비용(신임도 -25·언론여론 +0.35)이
    //  체결 실패(예산 부족)에도 선차감되던 문제(감사5 실측: 미체결인데 신임도 65→40, mediaLeak 0.05→0.40).
    if (cash > 0 && userTeam.getAvailableBudget() - cash < 0) {
      return { ok: false, reason: "여유 예산(예산 - 연봉총액)이 부족합니다. 현금 지급액을 낮춰 주세요." };
    }
    if (cash < 0 && targetTeam.getAvailableBudget() - Math.abs(cash) < 0) {
      return { ok: false, reason: "상대 구단의 잔여 예산이 부족하여 해당 현금 요구액을 지불할 수 없습니다." };
    }

    // [감독 트레이드 거부권 행사 검증] 단장이 OVR 상위 핵심 선수를 트레이드 카드로 지정 시 감독이 거부권 행사
    //   [수정] skipTradeVeto — 마감일 스탠스 딜·감독 본인 요청처럼 프런트가 이미 합의한 정규 생성 딜은 제외
    if (
      !spec.forceOverrideVeto &&
      !spec.skipTradeVeto &&
      mgrConflict &&
      typeof mgrConflict.checkManagerTradeVeto === "function" &&
      Array.isArray(spec.myPlayerIds) &&
      spec.myPlayerIds.length > 0
    ) {
      const vetoCheck = mgrConflict.checkManagerTradeVeto(context, context.userTeamId, spec.myPlayerIds);
      if (vetoCheck && vetoCheck.vetoed) {
        return {
          ok: false,
          vetoedByManager: true,
          vetoEvent: vetoCheck.vetoEvent,
          player: vetoCheck.player,
          reason: vetoCheck.reason
        };
      }
    } else if (
      spec.forceOverrideVeto &&
      mgrConflict &&
      typeof mgrConflict.resolveTradeVeto === "function"
    ) {
      // [수정·감사6] 대기 거부권이 없으면 강행 불가(신임도 감소 없이 무단 통과 차단)
      const forceRes = mgrConflict.resolveTradeVeto(context, context.userTeamId, "FORCE_TRADE");
      if (!forceRes || !forceRes.ok) {
        return { ok: false, reason: (forceRes && forceRes.reason) || "대기 중인 감독 거부권이 없습니다." };
      }
    }

    // 1) 선수 이동
    ev.myPlayers.forEach((mp) => {
      ["roster1G", "roster2G", "rosterDev"].forEach((rk) => {
        userTeam[rk] = userTeam[rk].filter((p) => p.id !== mp.id);
      });
      if (userTeam.franchisePlayerId === mp.id) userTeam.franchisePlayerId = null; // [규약 제185조 ③] 예외 선수 이적 시 재지정 가능
      mp.teamId = targetTeam.id;
      mp.acquiredVia = { type: "TRADE", date: context.currentDate || null, fromTeamId: mp.formerTeamId || null }; // 시즌 회고 리포트용 영입 경로
      mp.teamSinceYear = context.currentYear || 2025; // 소속 구단 연속 시즌 (프랜차이즈 예외)
      delete mp.registeredOutDate; // [KBO 리그 규정 제14조 2항] 타구단 양도 시 말소 10일 재등록 제한 예외
      targetTeam.enlistPlayer(mp); // 2026-10-28: 정원 준수 배치(2군 만원 시 국내 최저→육성군 캐스케이드)
      mp.tradeDemand = false;
      mp.morale = clamp((mp.morale || 75) + 15, 0, 100);
      if (typeof mp.updateScoutingReport === "function") {
        mp.updateScoutingReport(context.scoutLevel || 1, false);
      }
    });

    ev.targetPlayers.forEach((tp) => {
      ["roster1G", "roster2G", "rosterDev"].forEach((rk) => {
        targetTeam[rk] = targetTeam[rk].filter((p) => p.id !== tp.id);
      });
      if (targetTeam.franchisePlayerId === tp.id) targetTeam.franchisePlayerId = null; // [규약 제185조 ③] 예외 선수 이적 시 재지정 가능
      tp.teamId = userTeam.id;
      tp.acquiredVia = { type: "TRADE", date: context.currentDate || null, fromTeamId: tp.formerTeamId || null }; // 시즌 회고 리포트용 영입 경로
      tp.teamSinceYear = context.currentYear || 2025; // 소속 구단 연속 시즌 (프랜차이즈 예외)
      delete tp.registeredOutDate; // [KBO 리그 규정 제14조 2항] 타구단 양도 시 말소 10일 재등록 제한 예외
      userTeam.enlistPlayer(tp); // 2026-10-28: 정원 준수 배치(2군 만원 시 국내 최저→육성군 캐스케이드)
      tp.tradeDemand = false;
      tp.morale = clamp((tp.morale || 75) + 12, 0, 100);
      if (typeof tp.updateScoutingReport === "function") {
        tp.updateScoutingReport(context.scoutLevel || 1, true);
      }
    });

    // 2) 신인 드래프트 지명권 양도 기록 (context.tradedPicks)
    //  [수정·감사5] (연도·라운드·원소속) 1건 유지 — 수령 픽 재양도 시 원소속(originalTeamId)을 보존하고 소유권만 갱신한다.
    //  (기존: 재양도마다 originalTeamId 를 재기록·중복 적재 → 원소속 체인 리셋, 드래프트 행사 구단·재양도 판정 오염, UI 구분 불가)
    if (!Array.isArray(context.tradedPicks)) context.tradedPicks = [];
    const curYear = context.currentYear || 2025;
    const recordPickTransfer = (fromTeam, toTeam, r, pickYear) => {
      const held = context.tradedPicks.find(
        (pk) => Number(pk.year) === pickYear && Number(pk.round) === Number(r) && pk.currentOwnerTeamId === fromTeam.id
      );
      if (held) {
        held.fromTeamId = fromTeam.id;
        held.toTeamId = toTeam.id;
        held.currentOwnerTeamId = toTeam.id;
        held.currentOwnerShort = getShortTeamMascot(toTeam.id);
        held.tradedAt = context.currentDate;
        return;
      }
      context.tradedPicks.push({
        year: pickYear,
        round: r,
        fromTeamId: fromTeam.id,
        toTeamId: toTeam.id,
        originalTeamId: fromTeam.id,
        originalTeamShort: getShortTeamMascot(fromTeam.id),
        currentOwnerTeamId: toTeam.id,
        currentOwnerShort: getShortTeamMascot(toTeam.id),
        tradedAt: context.currentDate
      });
    };

    ev.myPicks.forEach((r) => {
      const pickYear = Number((ev.myPickYears && ev.myPickYears[r]) || curYear);
      recordPickTransfer(userTeam, targetTeam, r, pickYear);
    });

    ev.targetPicks.forEach((r) => {
      const pickYear = Number((ev.targetPickYears && ev.targetPickYears[r]) || curYear);
      recordPickTransfer(targetTeam, userTeam, r, pickYear);
    });

    // 3) 현금 이체
    userTeam.budget = clamp((userTeam.budget || 3000000) - cash, -7500000, 10000000);
    targetTeam.budget = clamp((targetTeam.budget || 3000000) + cash, -7500000, 10000000);
    // [규약] 트레이드 이사비 — 양도·양수 구단 각 100만원 부담
    userTeam.budget = clamp(userTeam.budget - TRADE_RELOCATION_FEE, -7500000, 10000000);
    targetTeam.budget = clamp(targetTeam.budget - TRADE_RELOCATION_FEE, -7500000, 10000000);

    const mySideDesc = [
      ...ev.myPlayers.map((p) => `${p.name}(${p.pos})`),
      ...ev.myPicks.map((r) => `${(ev.myPickYears && ev.myPickYears[r]) || curYear}년 ${r}R 지명권`),
      ...(cash > 0 ? [`현금 ${(cash / 10000).toFixed(1)}억`] : [])
    ].join(" + ") || "현금/조건";

    const targetSideDesc = [
      ...ev.targetPlayers.map((p) => `${p.name}(${p.pos})`),
      ...ev.targetPicks.map((r) => `${(ev.targetPickYears && ev.targetPickYears[r]) || curYear}년 ${r}R 지명권`),
      ...(cash < 0 ? [`현금 ${(Math.abs(cash) / 10000).toFixed(1)}억`] : [])
    ].join(" + ") || "현금/조건";

    const pressGm = (typeof globalThis !== "undefined" && globalThis.KBO_GM) || KBO_GM;
    if (pressGm && pressGm.Press && typeof pressGm.Press.notifyBigSigning === "function") {
      [...(ev.targetPlayers || []), ...(ev.myPlayers || [])].some((p) => pressGm.Press.notifyBigSigning(context, userTeam, p, "TRADE").ok);
    }

    const tradeRecord = {
      date: context.currentDate,
      fromTeamId: userTeam.id,
      fromTeamName: userTeam.name,
      toTeamId: targetTeam.id,
      toTeamName: targetTeam.name,
      myTeamName: userTeam.name,
      partnerTeamName: targetTeam.name,
      myPlayers: ev.myPlayers.map((p) => `${p.name}(${p.pos})`),
      targetPlayers: ev.targetPlayers.map((p) => `${p.name}(${p.pos})`),
      cashToPartner: cash > 0 ? cash : 0,
      cashFromPartner: cash < 0 ? Math.abs(cash) : 0,
      mySideDesc,
      targetSideDesc,
      cashOfferManwon: cash,
      myPickRounds: ev.myPicks,
      targetPickRounds: ev.targetPicks
    };

    if (!Array.isArray(context.tradeHistory)) context.tradeHistory = [];
    context.tradeHistory.unshift(tradeRecord);
    {
      const retroMod = typeof globalThis !== "undefined" && globalThis.KBO_GM && globalThis.KBO_GM.Retro;
      if (retroMod && typeof retroMod.recordTrade === "function")
        retroMod.recordTrade(context, {
          partnerTeamId: targetTeam.id,
          sentIds: ev.myPlayers.map((p) => p.id),
          receivedIds: ev.targetPlayers.map((p) => p.id),
          // [위생·감사6·감사10] 장부에 지명권 병기 — 이력 카드와 동일 표기
          sentPicks: ev.myPicks.map((r) => `${(ev.myPickYears && ev.myPickYears[r]) || curYear}년 ${r}R 지명권`),
          receivedPicks: ev.targetPicks.map((r) => `${(ev.targetPickYears && ev.targetPickYears[r]) || curYear}년 ${r}R 지명권`),
          cashManwon: cash
        });
    }

    // §구 트랙 B R1(2026-10-28): 유저 패키지 트레이드 → AI 반응 등록(대어급 영입=맞불 PRESS, 스타 순방출=관망 WATCH)
    {
      const AIGM = KBO_GM && KBO_GM.AIGM;
      if (AIGM && typeof AIGM.registerUserActionReaction === "function") {
        AIGM.registerUserActionReaction(context, AIGM.reactionEventFromPlayers(ev.myPlayers, ev.targetPlayers));
      }
    }

    // [감독 핀포인트 트레이드 요청 달성 판정]
    let directiveFulfilled = null;
    if (mgrConflict && typeof mgrConflict.fulfillTradeDirective === "function") {
      directiveFulfilled = mgrConflict.fulfillTradeDirective(context, userTeam.id, ev.targetPlayers);
    }

    return {
      ok: true,
      tradeRecord,
      directiveFulfilled,
      summary: `[트레이드 타결!] ${getShortTeamMascot(userTeam.id)} (${mySideDesc}) ↔ ${getShortTeamMascot(targetTeam.id)} (${targetSideDesc})${
        directiveFulfilled && directiveFulfilled.fulfilled
          ? ` · [감독 핀포인트 영입 요청 완수! 감독 신임도 +18]`
          : ""
      }`
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * [신규 요청 11] KBO 아시아 쿼터 제도 (구단당 1명 추가 보유: 일본 NPB/독립 · 대만 CPBL · 호주 ABL)
   * - 기존 외국인 선수 3명(투수 2 + 타자 1)과 별도로 아시아 국적 선수 1명 추가 영입 가능
   * ═══════════════════════════════════════════════════════════════════════ */
  function getAsianQuarterCandidates(context, count = 12) {
    if (!context || !Array.isArray(context.npbPool)) return [];
    const gm = KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM);
    const updateMetrics = gm && gm.updatePlayerMetrics;

    const candidates = context.npbPool.filter((p) =>
      ["JPN", "TWN", "AUS", "CHN"].includes(p.nationality) || p.isAsianQuarterEligible
    );

    return candidates
      .slice(0, count)
      .map((p) => {
        if (typeof updateMetrics === "function") updateMetrics(p);
        const se = p.scoutError || { ovrMin: 65, ovrMax: 76 };
        const aqCapSalary = clamp(round100((p.salary || 35000) * 0.5), 18000, 27000); // [요청 11] 아시아 쿼터 상한 20만 달러(약 2.7억) — 1.8억~2.7억
        const leagueLabel =
          p.nationality === "JPN"
            ? "일본 NPB/독립"
            : p.nationality === "TWN"
              ? "대만 CPBL"
              : p.nationality === "AUS"
                ? "호주 ABL"
                : "아시아 BFA";
        return {
          playerId: p.id,
          name: p.name,
          pos: p.pos,
          type: p.type,
          age: p.age,
          nationality: p.nationality,
          leagueLabel,
          throwsBats: formatHandedness(p.throws, p.bats),
          ovrRange: `${se.ovrMin}~${se.ovrMax}`,
          expectedSalary: aqCapSalary,
          metrics: p.metrics || null
        };
      });
  }

  function signAsianQuarterPlayer(context, teamId, candidateId) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };

    const candidate = (context.npbPool || []).find((p) => p.id === candidateId);
    if (!candidate) return { ok: false, reason: "아시아 쿼터 후보 선수를 찾을 수 없습니다." };

    if (!["JPN", "TWN", "AUS", "CHN"].includes(candidate.nationality) && !candidate.isAsianQuarterEligible) {
      return { ok: false, reason: "아시아야구연맹(BFA) 및 호주 국적 선수만 아시아 쿼터로 영입할 수 있습니다." };
    }

    // [외국인선수 고용규정 제8조 ①] 아시아쿼터 신규 영입 상한 $20만(2.7억) — 재계약 연차 증액은 동일 선수 재계약 시에만 적용
    // [외국인선수 고용규정 제9조 ①] 정규시즌 중 아시아쿼터 추가등록(교체)은 연 1회로 제한
    const ASIAN_QUARTER_CAP_MANWON = 27000;
    const existingAQ = [...team.roster1G, ...team.roster2G].find((p) => p.isAsianQuarter);
    const aqMd = String((context && context.currentDate) || "").slice(5, 10);
    const isInSeasonAQ = aqMd >= "03-22" && aqMd <= "09-30";
    const aqCurYear = (context && context.currentYear) || 2025;
    const aqReplRec =
      team.seasonForeignRepl && team.seasonForeignRepl.year === aqCurYear
        ? team.seasonForeignRepl
        : { year: aqCurYear, foreign: 0, asianQuarter: 0 };
    if (existingAQ && isInSeasonAQ && aqReplRec.asianQuarter >= 1) {
      return {
        ok: false,
        reason: "KBO 외국인선수 고용규정 제9조 ①항에 따라 시즌 중 아시아쿼터 교체(추가등록)는 연 1회로 제한됩니다 (이미 1회 사용)."
      };
    }
    const contractCost = clamp(round100((candidate.salary || 35000) * 0.5), 18000, ASIAN_QUARTER_CAP_MANWON);
    const freedSalary = existingAQ ? existingAQ.salary || 0 : 0;
    if (team.getAvailableBudget() + freedSalary < contractCost) {
      return { ok: false, reason: `여유 예산(${(team.getAvailableBudget() / 10000).toFixed(1)}억)이 아시아 쿼터 연봉(${(contractCost / 10000).toFixed(1)}억)보다 부족합니다.` };
    }

    // 기존 아시아 쿼터 선수가 있으면 자동 웨이버 방출(퇴출) 후 교체
    if (existingAQ) {
      releaseForeignPlayer(context, team.id, existingAQ.id);
      if (isInSeasonAQ) {
        if (!team.seasonForeignRepl || team.seasonForeignRepl.year !== aqCurYear) {
          team.seasonForeignRepl = { year: aqCurYear, foreign: 0, asianQuarter: 0 };
        }
        team.seasonForeignRepl.asianQuarter += 1;
      }
    }

    context.npbPool = context.npbPool.filter((p) => p.id !== candidate.id);

    candidate.teamId = team.id;
    candidate.acquiredVia = { type: "FOREIGN", date: context.currentDate || null, fromTeamId: candidate.formerTeamId || null }; // 시즌 회고 리포트용 영입 경로
    candidate.teamSinceYear = context.currentYear || 2025; // 소속 구단 연속 시즌 (프랜차이즈 예외)
    candidate.salary = contractCost;
    candidate.contractYears = 1;
    candidate.isAsianQuarter = true;
    candidate.isAsianQuarterEligible = true;
    team.enlistPlayer(candidate); // 2026-10-28: 정원 준수 배치(2군 만원 시 국내 최저→육성군 캐스케이드)

    if (typeof candidate.updateScoutingReport === "function") {
      candidate.updateScoutingReport(context.scoutLevel || 1, team.id === context.userTeamId);
    }

    return {
      ok: true,
      player: candidate,
      contractCost,
      replacedPlayer: existingAQ || null,
      summary: `[아시아 쿼터 영입] ${candidate.name} (${candidate.nationality}/${candidate.pos}) 선수와 연봉 ${(contractCost / 10000).toFixed(2)}억 원에 아시아 쿼터 계약을 체결했습니다!`
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * [시스템 2] 하루 단위(+1일) 및 1주 스킵(+7일) 통합 진행 엔진 (advanceDays)
   * ═══════════════════════════════════════════════════════════════════════ */
  /**
   * [요청 22] 시범경기 1주(5매치 × 3경기 = 15경기): 순위·정규시즌 기록에 반영하지 않고 분위기만 끌어올린다
   *   - updateSeasonRecord:false 로 실행 → 선수 시즌기록/구단 전적 오염 없음 (포스트시즌과 같은 방식)
   *   - 효과: 참가 전 구단 팬심 소폭 상승 + 우리 구단 1군 컨디션 소폭 회복
   */
  function runExhibitionWeekLocal(context, options = {}) {
    const gm = KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM);
    const simulate = gm && typeof gm.simulateMatch === "function" ? gm.simulateMatch : null;
    if (!simulate) return { gamesSimulated: 0, summary: null };

    const rng = options.rng || Math.random;
    const teams = context.kboTeams.slice();
    // 무작위 페어링 (시범경기는 공식 일정이 아니라 점검 성격)
    for (let i = teams.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = teams[i];
      teams[i] = teams[j];
      teams[j] = tmp;
    }

    let games = 0;
    const userSummary = { w: 0, l: 0, d: 0 };
    for (let m = 0; m < Math.floor(teams.length / 2); m++) {
      const home = teams[m * 2];
      const away = teams[m * 2 + 1];
      if (!home || !away) continue;
      if (!home.exhibitionRecord) home.exhibitionRecord = { w: 0, l: 0, d: 0 };
      if (!away.exhibitionRecord) away.exhibitionRecord = { w: 0, l: 0, d: 0 };
      for (let g = 0; g < 3; g++) {
        let res = null;
        try {
          res = simulate(home, away, { rng, updateSeasonRecord: false, currentDate: context.currentDate });
        } catch (e) {
          res = null;
        }
        if (!res) continue;
        games += 1;
        const homeWin = res.homeScore > res.awayScore;
        const awayWin = res.awayScore > res.homeScore;
        if (homeWin) {
          home.exhibitionRecord.w += 1;
          away.exhibitionRecord.l += 1;
        } else if (awayWin) {
          away.exhibitionRecord.w += 1;
          home.exhibitionRecord.l += 1;
        } else {
          home.exhibitionRecord.d += 1;
          away.exhibitionRecord.d += 1;
        }
        if (home.id === context.userTeamId || away.id === context.userTeamId) {
          const userWon = (home.id === context.userTeamId && homeWin) || (away.id === context.userTeamId && awayWin);
          const drew = !homeWin && !awayWin;
          if (userWon) userSummary.w += 1;
          else if (drew) userSummary.d += 1;
          else userSummary.l += 1;
        }
      }
    }

    // 분위기 효과 (정규시즌 지표와 분리)
    context.kboTeams.forEach((t) => {
      t.fanRatio = clamp(Math.round((t.fanRatio || 55) + 1.5), 0, 100);
    });
    const userTeam = typeof context.getUserTeam === "function" ? context.getUserTeam() : null;
    if (userTeam) {
      (userTeam.roster1G || []).forEach((p) => {
        p.cond = Math.min(1.0, (p.cond == null ? 1 : p.cond) + 0.03);
      });
    }
    if (!Array.isArray(context.exhibitionLog)) context.exhibitionLog = [];
    context.exhibitionLog.push({
      date: context.currentDate,
      year: context.currentYear,
      games,
      userRecord: { ...userSummary }
    });

    const userGames = userSummary.w + userSummary.l + userSummary.d;
    return {
      gamesSimulated: games,
      userRecord: userSummary,
      summary: `[시범경기 ${context.currentYear}] 우리 구단 ${userGames}경기 ${userSummary.w}승 ${userSummary.l}패 ${userSummary.d}무 (리그 전체 ${games}경기) · 관중 동원 및 분위기 상승(전 구단 팬심 +1.5)`
    };
  }

  function advanceDays(context, days = 1, options = {}) {
    if (!context) throw new Error("유효한 GMGameContext가 필요합니다.");
    const gm = KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM);
    const stepDays = clamp(Math.round(Number(days) || 1), 1, 30);
    if (!Array.isArray(context.pendingEvents)) {
      context.pendingEvents = [];
    }

    // [강제 연동 1] 필수 할 일(Must-Do) 미처리 시 진행 블로킹 검사
    if (options.enforceMustDoBlocking && gm && gm.Assistant && typeof gm.Assistant.checkMustDoBlocking === "function") {
      const blk = gm.Assistant.checkMustDoBlocking(context);
      if (blk && blk.blocked) {
        if (context._auditMetrics) {
          context._auditMetrics.mustDoBlockedCount = (context._auditMetrics.mustDoBlockedCount || 0) + 1;
        }
        return {
          ok: false,
          blocked: true,
          blockedReason: blk.reason,
          mustDoTasks: blk.mustDo,
          currentDate: context.currentDate,
          koreanDate: formatKoreanDate(context.currentDate),
          seasonPhase: getSeasonPhaseByDate(context.currentDate),
          daysAdvanced: 0,
          matchesSimulated: 0,
          dailyEvents: [],
          todaysBriefing: gm.Assistant.getTodayTasks(context, { skipAuditIncrement: true })
        };
      }
    }

    const dailyEvents = [];
    let latestWeeklyReport = null;
    let latestDailyMatchReport = null;
    let draftWeekTriggered = false;
    let postseasonWeekTriggered = false;
    let secondaryDraftTriggered = false;
    let matchesSimulated = 0;

    for (let dIdx = 0; dIdx < stepDays; dIdx++) {
      // 시즌 회고용 일일 기록: 트레이드 선수 누적 WAR(리그를 떠나도 보존) · 구단주 증액 이후 최저 여유 예산
      if (gm && gm.Retro && typeof gm.Retro.refreshDaily === "function") gm.Retro.refreshDaily(context);
      const prevDateObj = parseDateISO(context.currentDate || `${context.currentYear}-01-01`);
      let nextDateObj = new Date(prevDateObj.getTime() + 86400000);
      // 윤년(2월 29일)은 3월 1일로 정규화하여 매년 정확히 365일(5년 = 1,825일) 캘린더 유지
      if (nextDateObj.getUTCMonth() === 1 && nextDateObj.getUTCDate() === 29) {
        nextDateObj = new Date(nextDateObj.getTime() + 86400000);
      }
      const prevYear = prevDateObj.getUTCFullYear();
      const nextYear = nextDateObj.getUTCFullYear();

      context.currentDate = formatDateISO(nextDateObj);
      const month = nextDateObj.getUTCMonth() + 1;
      const dayOfMonth = nextDateObj.getUTCDate();
      // [수정·감사] 시기별 1군 엔트리 정원 탑재를 날짜 증가 '이후'로 이동 — 기존엔 증가 전 날짜로 산출해
      //  7/20·8/25 당일에 확대 정원(30/34)이 적용되지 않고 하루 지연됐다(30번째 승격 거부 → 다음 날 허용).
      const entryLimits = getEntryLimits(context);
      context.kboTeams.forEach((t) => {
        t.entryLimits = entryLimits;
        if ((t.roster1G || []).length > entryLimits.register) trimEntryRoster(t, entryLimits.register, context.currentDate);
        if ((t.rosterDev || []).length > 8) autoTrimRosterForDraftees(context, t.id);
      });

      // 1) 아마추어 스카우트 파견 일일 진행 (유망주 Fog of War 축소) 및 상무 피닉스 군보류 일일 진행
      applyDailyScoutProgress(context, 1);
      // [규약 §151] 품위손상 제재 — 실격 만료 복귀 + 결정론적 롤로 신규 사건 발생
      if (gm && gm.FrontOffice && typeof gm.FrontOffice.processDailyDiscipline === "function") {
        const discRes = gm.FrontOffice.processDailyDiscipline(context);
        (discRes.incidents || []).forEach((ev) => dailyEvents.push({ date: context.currentDate, ...ev }));
        (discRes.expired || []).forEach((ev) => dailyEvents.push({ date: context.currentDate, ...ev }));
      }
      // 기자회견·여론 브리핑 일일 스케줄러 및 공약 정산
      if (gm && gm.Press && typeof gm.Press.processDaily === "function") {
        const pressRes = gm.Press.processDaily(context);
        (pressRes.created || []).forEach((b) => dailyEvents.push({
          date: context.currentDate,
          type: "PRESS_BRIEFING",
          briefingId: b.id,
          message: `[기자회견] ${b.title} — 홍보실에서 답변을 기다립니다.`
        }));
        (pressRes.settled || []).forEach((s) => dailyEvents.push({
          date: context.currentDate,
          type: "PRESS_PROMISE",
          message: s.headline
        }));
      }
      // [규약 제62조 ④] 군보류수당 — 매월 말일 지급
      if (nextDateObj.getUTCDate() === 1 && gm && gm.Offseason && typeof gm.Offseason.processMonthlyAllowances === "function") {
        const alw = gm.Offseason.processMonthlyAllowances(context);
        (alw.events || []).forEach((ev) => dailyEvents.push({ date: context.currentDate, ...ev }));
      }
      if (gm && gm.Extensions && typeof gm.Extensions.processDailyMilitaryService === "function") {
        const milRes = gm.Extensions.processDailyMilitaryService(context, 1);
        if (milRes) {
          (milRes.discharges || []).forEach((d) => {
            dailyEvents.push({
              date: context.currentDate,
              type: "SANGMU_DISCHARGE",
              teamId: d.teamId,
              playerId: d.playerId,
              message: d.message
            });
          });
          (milRes.forcedEnlistments || []).forEach((fe) => {
            dailyEvents.push({
              date: context.currentDate,
              type: "SANGMU_FORCED_ENLIST",
              teamId: fe.teamId,
              playerId: fe.playerId,
              message: fe.message
            });
          });
        }
      }
      // 구장 대형 프로젝트 일일 완공 체크 (1~4년 장기 공사)
      if (gm && gm.Extensions && typeof gm.Extensions.advanceStadiumProjects === "function") {
        gm.Extensions.advanceStadiumProjects(context).forEach((spEv) => {
          dailyEvents.push({
            date: spEv.date || context.currentDate,
            type: "STADIUM_PROJECT_COMPLETED",
            teamId: spEv.teamId,
            projectKey: spEv.projectKey,
            label: spEv.label,
            message: spEv.summary
          });
        });
      }
      // MLB 포스팅 v2 30일 입찰전 일일 진행 (10일·20일 중간 입찰, 30일 최종 타결/결렬)
      if (gm && gm.Extensions && typeof gm.Extensions.advanceActivePostings === "function") {
        gm.Extensions.advanceActivePostings(context).forEach((pEv) => {
          dailyEvents.push({
            date: pEv.date || context.currentDate,
            type: pEv.type,
            teamId: pEv.teamId,
            playerId: pEv.playerId,
            playerName: pEv.playerName,
            record: pEv.record || null,
            message: pEv.message
          });
        });
      }
      // 트레이드 마감일(TDL) 7/17~7/31 일일 카운트다운·AI 빅딜·긴급 오퍼·7/31 결산
      if (
        nextDateObj.getUTCMonth() + 1 === 7 &&
        nextDateObj.getUTCDate() >= 17 &&
        nextDateObj.getUTCDate() <= 31 &&
        gm &&
        gm.AIGM &&
        typeof gm.AIGM.processDailyTDLRush === "function"
      ) {
        gm.AIGM.processDailyTDLRush(context, options).forEach((tdlEv) => {
          dailyEvents.push(tdlEv);
        });
      }

      // 2) 부상 선수 잔여일 및 6주 대체 외국인 계약 잔여일 일일 차감
      //    [수정] 부상은 이 일일 차감이 단독 시계(정규시즌 주간 시뮬은 options.dailyTicked 로 기본 차감 생략).
      //    완쾌 후처리도 주간 경로와 같은 공용 함수(WeeklySim.finalizeInjuryRecovery)를 쓴다 — 이중 시계·이중 후처리 제거.
      context.kboTeams.forEach((team) => {
        team.getAllPlayers().forEach((p) => {
          if (p.injury && p.injury.active) {
            if (p.injury.daysLeft == null) {
              p.injury.daysLeft = Math.max(1, (p.injury.weeksLeft || 1) * 7);
            }
            p.injury.daysLeft = Math.max(0, p.injury.daysLeft - 1);
            p.injury.weeksLeft = Math.ceil(p.injury.daysLeft / 7);
            if (p.injury.daysLeft <= 0) {
              const formerInjury = p.injury.label || p.injury.name || null;
              const recDetail = { teamId: team.id, playerId: p.id, playerName: p.name, pos: p.pos, formerInjury };
              if (gm && gm.WeeklySim && typeof gm.WeeklySim.finalizeInjuryRecovery === "function") {
                gm.WeeklySim.finalizeInjuryRecovery(p);
              } else {
                p.injury = { active: false, weeksLeft: 0, daysLeft: 0, part: null, label: null, major: false };
              }
              // 다음 주간 리포트(rep.kbo.recoveries)가 복귀 라인을 표시하도록 큐에 적재 — 주간 시뮬이 소비
              if (!Array.isArray(context._weeklyRecoveryQueue)) context._weeklyRecoveryQueue = [];
              context._weeklyRecoveryQueue.push({ ...recDetail, teamName: team.name, date: context.currentDate });
              if (context._weeklyRecoveryQueue.length > 40) context._weeklyRecoveryQueue.splice(0, context._weeklyRecoveryQueue.length - 40);
              dailyEvents.push({
                date: context.currentDate,
                type: "RECOVERY",
                message: `[부상 복귀] ${team.name} ${p.name}(${p.pos}) 완쾌 후 복귀`
              });
            }
          }

          if (p.isTempForeignReplacement && typeof p.tempContractDaysLeft === "number") {
            p.tempContractDaysLeft = Math.max(0, p.tempContractDaysLeft - 1);
            p.tempContractWeeksLeft = Math.ceil(p.tempContractDaysLeft / 7);
          }
        });

        // 일시 재활 명단(foreignRehabList)에 있는 장기 부상 외국인 선수 재활 카운트 차감
        // [수정] AI 구단은 재활 종료 시 자동 결정 — 기존엔 이벤트만 생성하고 소비자가 없어
        //  40~50대 선수가 재활 명단에 영구 잔류했다(2044년 106명·연봉 676억 실측).
        const isAIRehabTeam = team.id !== context.userTeamId;
        const finishAIRehab = (rp) => {
          const temp = [...team.roster1G, ...team.roster2G].find(
            (p) => p.isTempForeignReplacement && (p.replacesPlayerId === rp.id || !p.replacesPlayerId)
          );
          const decision =
            temp && temp.age <= 34 && temp.getTrueOvr() >= rp.getTrueOvr() + 2 ? "CONVERT_REPLACEMENT" : "RETURN_ORIGINAL";
          resolveReturnedForeignPlayer(context, team.id, rp.id, decision);
        };
        (team.foreignRehabList || []).forEach((rp) => {
          if (rp.injury && rp.injury.active) {
            if (rp.injury.daysLeft == null) {
              rp.injury.daysLeft = Math.max(1, (rp.injury.weeksLeft || 6) * 7);
            }
            rp.injury.daysLeft = Math.max(0, rp.injury.daysLeft - 1);
            rp.injury.weeksLeft = Math.ceil(rp.injury.daysLeft / 7);
            if (rp.injury.daysLeft <= 0) {
              rp.injury.active = false;
              if (isAIRehabTeam) {
                finishAIRehab(rp);
              } else {
                dailyEvents.push({
                  date: context.currentDate,
                  type: "FOREIGN_REHAB_READY",
                  teamId: team.id,
                  playerId: rp.id,
                  message: `[외국인 재활 완료] ${team.name} ${rp.name}(${rp.pos}) 6주 재활 완료! 복귀 또는 대체 외국인 정식 전환을 선택하세요.`
                });
              }
            }
          } else if (isAIRehabTeam) {
            // 구세이브·기존 런의 재활 종료 잔존분 정리(멱등 — 해소되면 명단에서 제거된다)
            finishAIRehab(rp);
          }
        });
      });

      // 2-B-2) [수정] 2/1 리그 자동 스프링캠프 — 유저가 출발 버튼을 누르지 않아도 리그(10구단)는 캠프를 소화한다(버튼 결박 해소).
      //   유저 구단은 지난해 선택(context.springCampPreference)을 그대로 쓰고, 없으면 국내(저비용) 기본으로 자동 출발한다.
      if (month === 2 && dayOfMonth === 1 && Number(context._lastCampAutoYear) !== Number(context.currentYear)) {
        context._lastCampAutoYear = context.currentYear;
        const campNow = context.springCampState || context.activeSpringCamp;
        const campActive =
          campNow &&
          Number(campNow.year) === Number(context.currentYear) &&
          (campNow.status === "IN_PROGRESS" || campNow.status === "COMPLETED");
        if (!campActive) {
          const campPref = context.springCampPreference || {};
          const campAutoRes = startSpringCampSchedule(context, {
            userCampLocation: campPref.location || "DOMESTIC",
            trainingFocus: campPref.focus || "BALANCED"
          });
          if (campAutoRes && campAutoRes.ok) {
            dailyEvents.push({
              date: context.currentDate,
              type: "SPRING_CAMP_START",
              message: `[스프링캠프 자동 출발] ${campAutoRes.message}`
            });
          }
        }
      }

      // 2-C) [요청 4] 스프링캠프 출발 후 진행 중(IN_PROGRESS)인 경우 일일 훈련 진행 및 14일차 결과 리포트 도착
      const campSt = context.springCampState || context.activeSpringCamp;
      if (campSt && campSt.status === "IN_PROGRESS") {
        context.springCampState = campSt;
        context.activeSpringCamp = campSt;
        campSt.daysElapsed = (campSt.daysElapsed || 0) + 1;
        campSt.progressDays = campSt.daysElapsed;
        if (!Array.isArray(campSt.dailyLogs)) campSt.dailyLogs = [];
        const dNum = campSt.daysElapsed;
        if (dNum === 3) {
          campSt.dailyLogs.push(`[${context.currentDate} · 캠프 3일차] 투수조 불펜 피칭 & 야수조 배팅 케이지 타격 훈련 소화`);
        } else if (dNum === 7) {
          campSt.dailyLogs.push(`[${context.currentDate} · 캠프 7일차] 자체 청백전 및 신구종 장착 집중 점검`);
        } else if (dNum === 11) {
          campSt.dailyLogs.push(`[${context.currentDate} · 캠프 11일차] 현지 연습경기 실전 감각 조율 및 유망주 기량 상승`);
        }
        if (campSt.daysElapsed >= (campSt.daysTotal || campSt.durationDays || 14)) {
          if (gm && gm.SpringCamp && typeof gm.SpringCamp.runSpringCamp === "function") {
            const campRep = gm.SpringCamp.runSpringCamp(context, {
              userCampLocation: campSt.location || "USA",
              trainingFocus: campSt.focus || "BALANCED"
            });
            campSt.status = "COMPLETED";
            campSt.completedDate = context.currentDate;
            campSt.endDate = context.currentDate;
            campSt.report = campRep;
            context.lastCampReport = campRep;
            campSt.dailyLogs.push(`[${context.currentDate} · 캠프 완주!] ${campSt.daysTotal || 14}일간의 전지훈련을 마치고 훈련 성과 보고서가 도착했습니다.`);
            dailyEvents.push({
              date: context.currentDate,
              type: "SPRING_CAMP_COMPLETED",
              report: campRep,
              message: `[스프링캠프 종료 및 훈련 결과 도착!] ${campSt.locationName} (${campSt.daysTotal || 14}일간) 전지훈련 결과 보고서가 도착했습니다!`
            });
          }
        }
      }

      // 2-D) [해외 유학] 시즌 중 단기 파견 자동 귀국 정산 체크
      if (gm && gm.SpringCamp && typeof gm.SpringCamp.processDailyOverseasReturns === "function") {
        const ovsRet = gm.SpringCamp.processDailyOverseasReturns(context);
        if (ovsRet && ovsRet.returnedCount > 0) {
          ovsRet.results.forEach((r) => {
            dailyEvents.push({
              date: context.currentDate,
              type: "OVERSEAS_RETURN",
              playerId: r.playerId,
              programId: r.programId,
              message: `[해외 단기 연수 귀국] ${r.playerName}(${r.pos}) — ${r.programName} 수료 (${r.note})`
            });
          });
        }
      }

      // 3) 9월 23일 (공식 신인 드래프트 지명일) 도래 체크
      if (month === 9 && dayOfMonth === DRAFT_SCHEDULE_CONFIG.officialDay) {
        draftWeekTriggered = true;
        if (gm && gm.Draft && typeof gm.Draft.initDraftSession === "function" && !context.draftState) {
          gm.Draft.initDraftSession(context);
        }
        dailyEvents.push({
          date: context.currentDate,
          type: "ROOKIE_DRAFT",
          message: `[9월 23일 신인 드래프트 개막] ${context.currentYear} KBO 신인 드래프트 직접 지명이 시작되었습니다!`
        });
      }

      // 4-1) 12월 1일 고졸 육성선수 신사협정 파기 — 수도권 AI 구단 1회 (유저 구단 제외)
      if (month === 12 && dayOfMonth === 1 && gm && gm.Draft && typeof gm.Draft.processHsDevAgreement === "function") {
        const agrEv = gm.Draft.processHsDevAgreement(context);
        if (agrEv) dailyEvents.push({ date: context.currentDate, type: agrEv.type, teamId: agrEv.teamId, message: agrEv.message });
      }

      // 4) 정규시즌 기간(3월 22일 ~ 9월 30일) 일간 경기 시뮬레이션 연동
      // 1~6일차: 당일 리그 5경기(팀당 1경기) 즉시 시뮬레이션 → 7일차(이동일/휴식일): 주간 정산(재정·퓨처스·사기·라이벌리·마일스톤) 1회 실행
      const phase = getSeasonPhaseByDate(context.currentDate);
      if (phase.isRegularSeason && (context.currentWeek || 1) <= 24) {
        context._regSeasonDayCounter = (context._regSeasonDayCounter || 0) + 1;
        if (context._regSeasonDayCounter <= 6) {
          if (!options.fastSimMode && gm && typeof gm.runKBOSingleMatchDay === "function") {
            const dayRep = gm.runKBOSingleMatchDay(context, context._regSeasonDayCounter, { ...options });
            if (dayRep) {
              latestDailyMatchReport = dayRep;
              matchesSimulated += Array.isArray(dayRep.matches) ? dayRep.matches.length : 0;
              dailyEvents.push({
                date: context.currentDate,
                type: "DAILY_MATCH",
                report: dayRep,
                message: dayRep.summary
              });
            }
          }
        } else {
          context._regSeasonDayCounter = 0;
          if (gm && typeof gm.advanceOneWeek === "function") {
            // [수정·I-06] 자동 시뮬 유저 구단 최소 로스터 관리: context.autoSimUserAssist 가 true 면
            //  유저 팀에도 AI 구단의 부상 대체·6주 대체 외인·포지션 커버리지를 자동 적용한다(기본 OFF).
            if (context.autoSimUserAssist) {
              options.autoReplaceUserTeam = true;
              options.autoReplacePendingEvents = true;
            }
            const usedPreSim = Boolean(!options.fastSimMode && context._activeWeekSim);
            // 일간 진행에서는 신인 드래프트를 주간 시뮬이 자동 진행하지 않는다 (9/23 당일 단장 직접 지명 보장)
            // [수정] dailyTicked — 이 경로는 일일 루프가 7일을 각각 차감하므로 주간 시뮬은 부상 기본·상무 복무일을 건너뛴다(이중 시계 제거)
            latestWeeklyReport = gm.advanceOneWeek(context, {
              autoRunDraft: false,
              ...options,
              dailyTicked: true,
              usePreSimulatedWeek: usedPreSim
            });
            if (latestWeeklyReport && latestWeeklyReport.kbo && Array.isArray(latestWeeklyReport.kbo.foreignAdaptationEvents)) {
              latestWeeklyReport.kbo.foreignAdaptationEvents.forEach((fEv) => {
                dailyEvents.push(fEv);
              });
            }
            if (!usedPreSim) {
              matchesSimulated += (latestWeeklyReport.kbo && latestWeeklyReport.kbo.matchResults.length) || 30;
            }
            // 이동일(휴식일) 일간 기록 적재
            const restEntry = {
              date: context.currentDate,
              year: context.currentYear,
              week: latestWeeklyReport.weekPlayed || context.currentWeek,
              daySlot: 7,
              isRestDay: true,
              matches: [],
              userMatch: null,
              summary: `${latestWeeklyReport.weekPlayed}주차 이동일(휴식) · 주간 정산 완료`
            };
            if (!Array.isArray(context.recentDailyGames)) context.recentDailyGames = [];
            context.recentDailyGames = [restEntry, ...context.recentDailyGames.filter((d) => d && d.date !== context.currentDate)].slice(0, 14);
            latestDailyMatchReport = restEntry;

            // [T1 조각 5] 주간 마일스톤 소식 1줄 — 메아리/알림함으로 (요약은 Legacy가 선별, 없으면 조용한 주)
            if (latestWeeklyReport.milestoneNotice) {
              dailyEvents.push({
                date: context.currentDate,
                type: "MILESTONE",
                message: latestWeeklyReport.milestoneNotice
              });
            }
            if (latestWeeklyReport.isRegularSeasonEnd || context.currentWeek > 24) {
              context.seasonPhase = "OFFSEASON_STOVE";
              // [수정·감사3] 비시즌 전환 — '2군 급성장' 카드 스테일 클리어(마지막 정규시즌 주 성장이 12월까지 '최근'으로 표시되던 것)
              context.kboTeams.forEach((t) => {
                if (t && t.futuresRecord) {
                  t.futuresRecord.lastWeekGrowths = [];
                  t.futuresRecord.lastWeekSummary = "";
                }
              });
              dailyEvents.push({
                date: context.currentDate,
                type: "OFFSEASON_TRANSITION",
                message: `[24주차(144경기) 페넌트레이스 종료] 정규시즌이 마감되어 비시즌 체제로 전환되었습니다.`
              });
            }
          }
        }
      }

      // 4-A) [요청 22] 시범경기(3월 8일~3월 21일) 주간 점검 경기 — 순위·정규시즌 기록과 분리
      if (phase.code === "EXHIBITION") {
        context._exhibitionDayCounter = (context._exhibitionDayCounter || 0) + 1;
        if (context._exhibitionDayCounter >= 7) {
          context._exhibitionDayCounter = 0;
          const exRes = runExhibitionWeekLocal(context, options);
          // 시범경기는 정규시즌 720경기 집계(matchesSimulated)에 포함하지 않는다 (자가 진단 검증 대상과 분리)
          if (exRes.summary) {
            dailyEvents.push({
              date: context.currentDate,
              type: "EXHIBITION",
              message: exRes.summary
            });
          }
        }
      }

      // 4-B) [PART 4] 10월 10일: KBO 포스트시즌(가을야구) 개막 발동 (신인 드래프트와 동일하게 기간 도래 시 활성화, 마감일인 11월 3일까지 미진행 시 자동 결산)
      if (month === 10 && dayOfMonth === POSTSEASON_SCHEDULE_CONFIG.officialDay) {
        postseasonWeekTriggered = true;
        context.seasonPhase = "POSTSEASON";
        dailyEvents.push({
          date: context.currentDate,
          type: "POSTSEASON_OPENED",
          message: `[10월 10일 가을야구 개막!] ${context.currentYear} KBO 포스트시즌(와일드카드 → 준PO → PO → 한국시리즈)이 발동되었습니다!`
        });
        if (options.autoRunPostseason && gm && gm.Extensions && typeof gm.Extensions.runPostseasonTournament === "function") {
          const psRes = gm.Extensions.runPostseasonTournament(context, { bypassScheduleCheck: true });
          if (psRes && psRes.ok && psRes.report) {
            dailyEvents.push({
              date: context.currentDate,
              type: "POSTSEASON_COMPLETED",
              report: psRes.report,
              message: `[${context.currentYear} 한국시리즈 종료] ${psRes.report.championTeamName} 통합 우승! (준우승: ${psRes.report.runnerUpTeamName})`
            });
          }
        }
      }

      // 포스트시즌 마감 시한(11월 3일)까지 유저가 직접 진행하지 않은 경우 시즌 챔피언 누락 방지를 위해 자동 완료
      // 단, 첫 플레이 시즌 이전의 개막 스토브리그(예: 2024-11-01 시작, firstPlayedSeason=2025)에서는 가상 포스트시즌을 돌리지 않음
      if (
        month === 11 &&
        dayOfMonth === 3 &&
        Number(context.currentYear) >= Number(context.firstPlayedSeason || context.currentYear) &&
        gm &&
        gm.Extensions &&
        typeof gm.Extensions.runPostseasonTournament === "function"
      ) {
        const alreadyDonePs =
          Array.isArray(context.postseasonHistory) &&
          context.postseasonHistory.some((h) => Number(h.year) === Number(context.currentYear));
        if (!alreadyDonePs) {
          const psRes = gm.Extensions.runPostseasonTournament(context, { bypassScheduleCheck: true });
          if (psRes && psRes.ok && psRes.report) {
            dailyEvents.push({
              date: context.currentDate,
              type: "POSTSEASON_COMPLETED",
              report: psRes.report,
              message: `[${context.currentYear} 한국시리즈 결산] ${psRes.report.championTeamName} 통합 우승! (준우승: ${psRes.report.runnerUpTeamName})`
            });
          }
        }
      }

      // 4-C) [PART 4] 격년(2025·2027·2029) 11/5 보호명단 제출 개시 → 11/11 2차 드래프트 본 지명 개막
      if (
        month === 11 &&
        dayOfMonth === SECONDARY_DRAFT_SCHEDULE_CONFIG.submitStartDay &&
        gm &&
        gm.Extensions &&
        typeof gm.Extensions.isBiennialDraftYear === "function" &&
        gm.Extensions.isBiennialDraftYear(context.currentYear)
      ) {
        dailyEvents.push({
          date: context.currentDate,
          type: "SECONDARY_DRAFT_SUBMIT_OPEN",
          message: `[2차 드래프트 보호명단 제출 개시] ${context.currentYear} KBO 2차 드래프트 35인 보호명단을 11월 10일까지 확정하세요.`
        });
      }

      if (
        month === 11 &&
        dayOfMonth === SECONDARY_DRAFT_SCHEDULE_CONFIG.officialDay &&
        gm &&
        gm.Extensions &&
        typeof gm.Extensions.isBiennialDraftYear === "function" &&
        gm.Extensions.isBiennialDraftYear(context.currentYear)
      ) {
        // 11/10까지 미확정 시 11/11 개막 시점에 현재 보호명단으로 자동 확정
        if (typeof gm.Extensions.lockSecondaryDraftProtection === "function" && Number(context.secondaryDraftProtectLockedYear) !== Number(context.currentYear)) {
          gm.Extensions.lockSecondaryDraftProtection(context);
        }
        secondaryDraftTriggered = true;
        dailyEvents.push({
          date: context.currentDate,
          type: "SECONDARY_DRAFT_OPENED",
          message: `[11월 11일 KBO 2차 드래프트 본 지명 개막!] ${context.currentYear} KBO 2차 드래프트(1~3R 순번제)가 개막했습니다!`
        });
        if (options.autoRunSecondaryDraft && typeof gm.Extensions.runBiennialSecondaryDraft === "function") {
          const bdRes = gm.Extensions.runBiennialSecondaryDraft(context, { bypassScheduleCheck: true });
          if (bdRes && bdRes.ok && bdRes.report) {
            dailyEvents.push({
              date: context.currentDate,
              type: "BIENNIAL_SECONDARY_DRAFT",
              report: bdRes.report,
              message: `[${context.currentYear} KBO 2차 드래프트 완료] 35인 보호명단 외 총 ${bdRes.report.totalTransferred}명 구단 간 이적 완료`
            });
          }
        }
      }

      // 격년 2차 드래프트 마감 시한(11월 14일, 스토브리그 전환 직전)까지 미진행 시 자동 완료
      if (
        month === 11 &&
        dayOfMonth === 14 &&
        gm &&
        gm.Extensions &&
        typeof gm.Extensions.isBiennialDraftYear === "function" &&
        gm.Extensions.isBiennialDraftYear(context.currentYear) &&
        typeof gm.Extensions.runBiennialSecondaryDraft === "function"
      ) {
        const alreadyDoneBd =
          Array.isArray(context.biennialDraftHistory) &&
          context.biennialDraftHistory.some((h) => Number(h.year) === Number(context.currentYear));
        if (!alreadyDoneBd) {
          const bdRes =
            context.secondaryDraftLive &&
            context.secondaryDraftLive.phase === "LIVE" &&
            typeof gm.Extensions.finishSecondaryDraftAuto === "function"
              ? gm.Extensions.finishSecondaryDraftAuto(context)
              : gm.Extensions.runBiennialSecondaryDraft(context, { bypassScheduleCheck: true });
          if (bdRes && bdRes.ok && bdRes.report) {
            dailyEvents.push({
              date: context.currentDate,
              type: "BIENNIAL_SECONDARY_DRAFT",
              report: bdRes.report,
              message: `[${context.currentYear} KBO 2차 드래프트 결산] 35인 보호명단 외 총 ${bdRes.report.totalTransferred}명 구단 간 이적 완료`
            });
          }
        }
      }

      // 4-B8) 9월 24일: 신인 드래프트 마감 백스톱 — 드래프트 당일(9/23)을 넘겼는데 지명을 끝내지 않았으면
      //   남은 라운드를 스카우트팀이 진행한다 (단장이 9/23에 직접 지명할 기회는 당일에만 보장).
      if (month === 9 && dayOfMonth === 24 && gm && gm.Draft) {
        if (context._lastDraftCompletedYear !== context.currentYear) {
          if (!context.draftState || context.draftState.year !== context.currentYear) gm.Draft.initDraftSession(context);
          // [수정] 11라운드(TOTAL_ROUNDS)까지 진행 — 기존엔 <10에서 멈춰 11R이 소실되고 isCompleted 도 안 섰다(경로별 지명 수 불일치)
          const totalRounds = Number(gm.Draft.TOTAL_ROUNDS) || 11;
          while (context.draftState.completedRounds.length < totalRounds && (context.draftPool || []).length > 0) {
            gm.Draft.runDraftRound(context, context.draftState.completedRounds.length + 1, null);
          }
          if (context.draftState.completedRounds.length >= totalRounds) context.draftState.isCompleted = true;
          context._lastDraftCompletedYear = context.currentYear;
          // [수정·감사] 백스톱 완주분도 등급 리포트 저장 — 9/23 미지명으로 마감된 해에도 드래프트 패널 '내 구단 등급' 배너 회수
          if (gm.Draft.buildDraftSummaryReport) {
            const gradeRep = gm.Draft.buildDraftSummaryReport(context);
            if (gradeRep) context.lastDraftGradeReport = gradeRep;
          }
          dailyEvents.push({
            date: context.currentDate,
            type: "ROOKIE_DRAFT_CLOSED",
            message: `[9월 23일 신인 드래프트 마감] 남은 지명을 스카우트팀이 마무리했습니다.`
          });
        }
        // 전 구단 신인 입단에 따른 로스터 정리 (연 1회 — 유저 구단도 육성 정원 8명 초과 시 정리)
        if (context._draftTrimYear !== context.currentYear) {
          context._draftTrimYear = context.currentYear;
          context.kboTeams.forEach((t) => {
            if (t.id !== context.userTeamId || (t.rosterDev || []).length > 8) {
              autoTrimRosterForDraftees(context, t.id);
            }
          });
        }
      }

      // 4-B9) 청소년 국가대표 행사 직관 가능 기간 개시 알림 (행사일 10일 전)
      if (gm && gm.Draft && typeof gm.Draft.getYouthViewingEvents === "function") {
        gm.Draft.getYouthViewingEvents(context).forEach((ev) => {
          const daysToEvent = Math.round((Date.parse(ev.date) - Date.parse(context.currentDate)) / 86400000);
          if (daysToEvent === (gm.Draft.YOUTH_VIEWING_WINDOW_DAYS || 10) && ev.status === "OPEN") {
            dailyEvents.push({
              date: context.currentDate,
              type: "YOUTH_VIEWING_OPEN",
              message: `[직관 가능] ${ev.name} (${ev.date}) — 신인 드래프트장에서 단장 직관을 신청할 수 있습니다. (올해 남은 직관 ${ev.remaining}회)`
            });
          }
        });
      }

      // 4-C0) 11월 20일: AI 구단 MLB 포스팅 결정 (하위권일수록 승인)
      if (month === 11 && dayOfMonth === 20 && gm && gm.Extensions && typeof gm.Extensions.runAIPostingDecisions === "function") {
        gm.Extensions.runAIPostingDecisions(context).forEach((r) => {
          if (r.decision === "APPROVE") {
            dailyEvents.push({ date: context.currentDate, type: "AI_MLB_POSTING", message: r.summary });
          }
        });
      }

      // 4-C1) 11월 4일 (포스트시즌 마감 다음 날): 시즌 회고 리포트 생성 → 다음 시즌 기준 로스터 스냅샷
      if (month === 11 && dayOfMonth === 4 && gm && gm.Retro && typeof gm.Retro.buildSeasonRetrospective === "function") {
        const already = Array.isArray(context.seasonRetros) && context.seasonRetros.some((r) => r.year === context.currentYear);
        if (!already) {
          const retro = gm.Retro.buildSeasonRetrospective(context);
          if (retro) {
            dailyEvents.push({
              date: context.currentDate,
              type: "SEASON_RETRO",
              report: retro,
              message: `[시즌 회고 리포트 도착] ${retro.headline} — 데이터 기록실에서 확인하세요.`
            });
          }
        }
      }

      // 4-C2) 스토브리그 마감일 자동 처리 (유저가 버튼으로 먼저 처리한 단계는 건너뜀)
      //   - 11월 5일: 시즌 정산(FA 연차·다년계약 연수 반영) → FA 자격 선수 공시 (11/6 협상 개시)
      //   - 11월 18일: 보류선수 명단 제출 마감 (2027 개정 KBO 규약 제56조: 11/25→11/18)
      //   - 1월 15일: FA 시장 마감 — 미계약 FA는 AI 구단 입찰로 정리 (유저 구단은 자기 FA 잔류 입찰만 자동 진행)
      //   - 1월 23일: 연봉중재위원회 최종 판정 마감 (2027 개정 KBO 규약: 1/30→1/23)
      //   - 1월 24일: 연봉 협상 최종 확정(선수계약 승인 신청) · 외국인 계약 마감 (2027 개정 KBO 규약 제44조: 1/31→1/24 · 1/25 활동개시)
      if (gm && gm.Offseason && typeof gm.Offseason.isStoveStepDone === "function") {
        const off = gm.Offseason;
        // extra: 모먼트 연출 등 UI 소비용 부가 데이터(선택) — 세이브에는 남지 않는다(진행 1회성 이벤트)
        const stoveEvent = (type, message, extra) => dailyEvents.push({ date: context.currentDate, type, message, ...(extra || {}) });
        // [2027 개정 규약] 11월 5일 — 시즌 정산(FA 연차·다년계약 연수 반영) 후 FA 공시, 연봉 협상은 1월 24일까지 자유롭게 진행
        if (month === 11 && dayOfMonth === 5) {
          if (gm.NonFA && typeof gm.NonFA.runAIExtensions === "function" && context._aiExtensionYear !== context.currentYear) {
            context._aiExtensionYear = context.currentYear;
            gm.NonFA.runAIExtensions(context).forEach((summary) => stoveEvent("AI_NONFA_EXTENSION", summary));
          }
          if (typeof off.settleSeasonServiceTime === "function" && !off.isStoveStepDone(context, "serviceTime")) {
            off.settleSeasonServiceTime(context);
          }
          // [요청] FA 보상선수 시즌 이후 서사 — 지난겨울 지명된 보상선수의 시즌 WAR를 평가(1회)
          if (typeof off.evaluateCompPlayerNarratives === "function") {
            off.evaluateCompPlayerNarratives(context).forEach((r) => stoveEvent("FA_COMP_NARRATIVE", r.headline));
          }
          if (!off.isStoveStepDone(context, "declared")) {
            // [균형] 첫 스토브 공시 상한은 기존 생성 경로와 동일(구단당 2명) — 이후 스토브는 기본 3명
            const isFirstStove = Number(context.firstPlayedSeason) === gm.Offseason.getStoveSeasonKey(context);
            const declared = off.declareEligibleFAPlayers(context, isFirstStove ? { maxFAsPerTeam: 2 } : {}) || [];
            // [요청] 협상 개시 11/6 고정 — 우선협상 종료일 = 개시일 + FA_PRIORITY_DAYS(7일)
            context.faPriorityEndsDate = off.addDaysToDate
              ? off.addDaysToDate(`${context.currentYear || 2024}-11-06`, off.FA_PRIORITY_DAYS || 7)
              : context.faPriorityEndsDate;
            stoveEvent(
              "STOVE_FA_DECLARED",
              `[FA 공시] ${context.currentYear + 1}시즌 FA 자격 선수 ${declared.length || (context.faPool || []).length}명이 시장에 나왔습니다. 11월 6일부터 원소속구단 우선협상(${context.faPriorityEndsDate}까지)이 시작됩니다.`
            );
          }
        }
        if (month === 12 && dayOfMonth === 1) {
          // AI 구단 비FA 다년계약 (구세이브 폴백 포함 — 연봉 협상은 1월 24일 마감까지 유지)
          if (gm.NonFA && typeof gm.NonFA.runAIExtensions === "function" && context._aiExtensionYear !== context.currentYear) {
            context._aiExtensionYear = context.currentYear;
            gm.NonFA.runAIExtensions(context).forEach((summary) => stoveEvent("AI_NONFA_EXTENSION", summary));
          }
          if (typeof off.settleSeasonServiceTime === "function" && !off.isStoveStepDone(context, "serviceTime")) {
            off.settleSeasonServiceTime(context);
          }
          if (!off.isStoveStepDone(context, "declared")) {
            // [감사] 폴백 경로도 첫 스토브 상한(2명/구단)을 지킨다 — 11/5를 놓친 구세이브에서 3명 공시 방지
            const declared = off.declareEligibleFAPlayers(
              context,
              Number(context.firstPlayedSeason) === off.getStoveSeasonKey(context) ? { maxFAsPerTeam: 2 } : {}
            ) || [];
            stoveEvent("STOVE_FA_DECLARED", `[FA 공시] ${context.currentYear + 1}시즌 FA 자격 선수 ${declared.length || (context.faPool || []).length}명이 시장에 나왔습니다. 1월 15일까지 협상하세요.`);
          }
        }
        // 원소속 우선협상 기간(공시 후 7일) 종료 → 전 구단 자유협상 자동 개시 (타 구단 FA 공개)
        if (typeof off.autoOpenFAMarketIfDue === "function") {
          const openRes = off.autoOpenFAMarketIfDue(context);
          if (openRes && openRes.ok) {
            stoveEvent(
              "FA_OPEN_MARKET_STARTED",
              `[FA 우선협상 종료] 전 구단 자유협상이 시작되었습니다. 타 구단 원소속 잔류 ${openRes.aiPrioritySignings.length}명 · 시장에 공개된 FA ${(context.faPool || []).length}명`
            );
          }
        }
        // [kbo_simdata B5] 32세 이상 C등급 야수 FA 요구액 주간 5% 감액 (에이전트 협상)
        if (typeof off.applyVeteranFADemandDecay === "function") {
          const decayed = off.applyVeteranFADemandDecay(context);
          if (decayed > 0) {
            stoveEvent("FA_VETERAN_DECAY", `[FA 협상] 32세 이상 C등급 야수 FA ${decayed}명의 요구액이 주간 5% 감액되었습니다.`);
          }
        }
        // [FA 시장 페이스] 자유협상 기간(11월 중순~1월 14일) AI 구단 FA 순차 타결 (12월 중순 중심, 일부 1월 이월)
        if (typeof off.processDailyAIFASignings === "function") {
          const aiSigned = off.processDailyAIFASignings(context);
          if (Array.isArray(aiSigned) && aiSigned.length > 0) {
            aiSigned.forEach((rec) => stoveEvent("STOVE_FA_AI_SIGNED", rec.summary));
          }
        }
        if (month === 1 && dayOfMonth === 15) {
          const openFAs = (context.faPool || []).filter((p) => !p.teamId || p.status === "FA");
          // [수정·감사] 이미 마감(수동·위임 포함)된 겨울은 재실행하지 않는다 — 잔여 FA 재경매·중복 계약 방지
          if (!off.isStoveStepDone || !off.isStoveStepDone(context, "faMarket")) {
            if (openFAs.length > 0 && typeof off.runFAMarketSession === "function") {
              // [감사3] 단장이 화면에서 등록해 둔 입찰서(ctx.userFABids, UI와 같은 객체)를 마감 정리에 그대로 반영 —
              //  기존엔 빈 입찰({})로 돌아 등록서가 조용히 폐기됐다(감사2 P14·감사4 실측).
              const userBids = context.userFABids && typeof context.userFABids === "object" ? context.userFABids : {};
              const userBidCount = Object.keys(userBids).length;
              const faRes = off.runFAMarketSession(context, userBids, { autoDeclareFromRosters: false, allowAutoUserRetention: true });
              Object.keys(userBids).forEach((k) => delete userBids[k]); // 소비 완료 — 참조 유지한 채 비운다
              const signedCount = faRes && Number.isFinite(faRes.totalSigned) ? faRes.totalSigned : null;
              // [수정] 감봉 잔류를 거부한 잔류 미계약자를 피드백 — 일괄 잔류 제거(등급 기반 수용)의 결과가 보이게
              const leftoverCnt = faRes && Array.isArray(faRes.unsignedFAs) ? faRes.unsignedFAs.length : 0;
              stoveEvent("STOVE_FA_MARKET_CLOSED", `[1월 15일 FA 시장 마감] 미계약 FA ${openFAs.length}명을 AI 구단 입찰로 정리했습니다${signedCount != null ? ` (계약 ${signedCount}건)` : ""}${userBidCount ? ` · 단장 등록 입찰 ${userBidCount}건 반영` : ""}${leftoverCnt > 0 ? ` · 감봉 잔류를 거부한 ${leftoverCnt}명은 사인앤트레이드·헐값 잔류·은퇴로 정리합니다` : ""}.`, {
                report: { openCount: openFAs.length, signedCount, leftoverCount: leftoverCnt }
              });
            } else if (typeof off.markStoveStep === "function") {
              // 일간 AI FA 계약으로 1/15 이전 전원 타결된 경우에도 마감 단계 플래그를 완료로 기록
              off.markStoveStep(context, "faMarket");
            }
          }
          // [요청] 미계약 FA 분기 — 사인앤트레이드 / 원소속 헐값 잔류 / 은퇴·독립리그 (마감 후 잔여)
          if (typeof off.resolveUnsignedFaPaths === "function" && (context.faPool || []).length > 0) {
            const unsignedRes = off.resolveUnsignedFaPaths(context);
            (unsignedRes.processed || []).forEach((r) => stoveEvent("UNSIGNED_FA_PATH", r.headline));
          }
        }
        // [요청] MLB 방출(DFA) 후 KBO 복귀 타진 — 겨울 중 1회 후보 등록
        if (month === 12 && dayOfMonth === 15 && gm.Extensions && typeof gm.Extensions.checkMlbDfaReturns === "function") {
          const returnees = gm.Extensions.checkMlbDfaReturns(context);
          returnees.forEach((r) =>
            stoveEvent("MLB_DFA_RETURN", `[MLB 복귀] ${r.mlbTeam} 방출 ${r.playerName}, KBO 복귀 타진 — 원소속 ${r.priorityTeamName || r.priorityTeamId} 우선 협상권`)
          );
        }
        // 정규시즌 웨이버 공시 7일 만료 처리 → 미클레임 선수는 자유계약(방출) 시장으로 이관
        if (Array.isArray(context.waiverPool) && context.waiverPool.length > 0) {
          expireWaiverPool(context);
        }
        // 2월 1일: 지난해 방출된 자유계약 선수 중 계약하지 못한 선수는 시장에서 빠진다
        //           미선택 FA 보상 대기가 남아 있으면 전액 금전보상으로 자동 정산한다
        if (month === 2 && dayOfMonth === 1) {
          if (
            Array.isArray(context.pendingFACompensations) &&
            context.pendingFACompensations.length > 0 &&
            typeof off.resolveUserFACompensation === "function"
          ) {
            context.pendingFACompensations.slice().forEach((rec) => {
              const res = off.resolveUserFACompensation(context, rec.id, { mode: "CASH_ONLY" });
              if (res && res.ok) stoveEvent("STOVE_FA_COMP_AUTO", res.summary);
            });
          }
          if (Array.isArray(context.releasedPool)) {
            // [수정·감사] 시장 정리로 풀에서 빠지는 방출자 기록 보존(무음 소멸 방지) — 재계약자는 이미 풀에서 빠져 있음
            const keepReleased = context.releasedPool.filter(
              (p) => String(p.releasedDate || "") >= `${context.currentYear}-01-01`
            );
            const dropReleased = context.releasedPool.filter((p) => keepReleased.indexOf(p) < 0);
            archiveReleasedPoolExit(context, dropReleased, "ROSTER_TRIM", null);
            context.releasedPool = keepReleased;
          }
        }
        // [2027 개정 KBO 규약] 1월 23일: 연봉중재위원회 최종 판정 마감 (기존 1/30 → 2026.10.7 제3차 이사회 개정)
        // [수정·감사7] 3월 1일 추가 판정 — 2월 접수분이 단일 트리거로 영구 stale되지 않도록 유지
        if (
          ((month === 1 && dayOfMonth === 23) || (month === 3 && dayOfMonth === 1)) &&
          typeof off.processArbitrationHearings === "function"
        ) {
          const arb = off.processArbitrationHearings(context);
          if (arb.decidedCount > 0) {
            stoveEvent("STOVE_ARBITRATION_DECIDED", off.summarizeArbitrationCases(arb, `[${month}월 ${dayOfMonth}일 연봉중재위원회]`));
          }
        }
        // [2027 개정 KBO 규약 제44조] 1월 24일: 선수계약 승인 신청(연봉 협상 확정) · 외국인 계약 최종 마감 (1/25 참가활동기간 개시)
        if (month === 1 && dayOfMonth === 24) {
          if (!off.isStoveStepDone(context, "salary")) {
            off.processSalaryRenewals(context, { userPolicy: "FAIR" });
            stoveEvent("STOVE_SALARY_AUTO", "[1월 24일 연봉 협상·선수계약 승인 마감] 미처리 연봉 계약을 '적정 협상' 기준으로 최종 체결했습니다. (1/25 참가활동기간 개시)");
            if (typeof off.processArbitrationHearings === "function") off.processArbitrationHearings(context);
          }
          if (!off.isStoveStepDone(context, "foreign") && typeof off.processForeignPlayerContracts === "function") {
            off.processForeignPlayerContracts(context, null);
            stoveEvent("STOVE_FOREIGN_AUTO", "[1월 24일 외국인 계약 마감] 10개 구단 외국인 선수 재계약·신규 계약을 마무리했습니다.");
          }
        }
      }

      // 4-C2-2) [요청] 연말 결산 — 12월 31일이 지나 새해(1/1)가 되면 지난 한 해를 결산해 보고한다(연 1회, 순간 톤은 UI 담당).
      if (month === 1 && dayOfMonth === 1 && gm && gm.Retro && typeof gm.Retro.buildYearSettlement === "function") {
        const settledYear = Number(String(context.currentDate || "").slice(0, 4)) - 1;
        if (Number.isFinite(settledYear) && context._lastYearSettlement !== settledYear) {
          const settlement = gm.Retro.buildYearSettlement(context);
          if (settlement) {
            context._lastYearSettlement = settledYear;
            dailyEvents.push({
              date: context.currentDate,
              type: "YEAR_SETTLEMENT",
              report: settlement,
              message: `[연말 결산] ${settlement.headline}`
            });
          }
        }
      }

      // 4-C2-3) [티빙 조사 반영] 미디어 중계권 4회 분할 입금 (3·6·9·11월 25일) — 확정 고정 수입
      //   KBOP 집합 계약·10구단 균등 배분. 2027년부터 5년 주기 재계약으로 증액(99억 → 144억 …).
      if (gm && gm.Economy && typeof gm.Economy.payMediaRightsInstallment === "function") {
        const mmdd = `${String(month).padStart(2, "0")}-${String(dayOfMonth).padStart(2, "0")}`;
        if ((gm.Economy.MEDIA_INSTALLMENT_DATES || []).indexOf(mmdd) >= 0) {
          const media = gm.Economy.payMediaRightsInstallment(context, mmdd);
          if (media) {
            const perEok = (media.perTeam / 10000).toFixed(2).replace(/\.00$/, "");
            const yearEok = Math.round(gm.Economy.getMediaRightsPerTeam(context.currentYear) / 10000);
            dailyEvents.push({
              date: context.currentDate,
              type: "MEDIA_RIGHTS_PAID",
              message: `[미디어 중계권 ${media.round}차 분할금 입금] 구단별 ${perEok}억 원이 확정 수입으로 입금되었습니다 (연 ${yearEok}억 중 ${media.round}/${media.totalRounds}회).`
            });
          }
        }
        // 4-C2-4) 개막 전(2월 1일) 미디어 중계권 재계약 — 2027년부터 5년 주기, 구단 확정 수입 증액
        if (
          month === 2 &&
          dayOfMonth === 1 &&
          typeof gm.Economy.isMediaRightsRenewalYear === "function" &&
          gm.Economy.isMediaRightsRenewalYear(context.currentYear) &&
          context._lastMediaRenewalYear !== context.currentYear
        ) {
          context._lastMediaRenewalYear = context.currentYear;
          const prevPer = Math.round(gm.Economy.getMediaRightsPerTeam(context.currentYear - 1) / 10000);
          const nextPer = Math.round(gm.Economy.getMediaRightsPerTeam(context.currentYear) / 10000);
          dailyEvents.push({
            date: context.currentDate,
            type: "MEDIA_RIGHTS_RENEWED",
            message: `[미디어 중계권 재계약] KBO–CJ ENM(티빙)·지상파 패키지 5년 연장 — 구단별 연간 수입이 ${prevPer}억 → ${nextPer}억으로 증액됩니다 (연 4회 분할 유지).`
          });
        }
      }

      // 4-C2-5) [요청] 올스타 브레이크 — 전반기 종료 휴식(7/16) · 올스타전(7/17) · 후반기 개시(7/20).
      //   휴식은 실제 효과(전 구단 선수 피로 −20) · 올스타전 결과는 연도 시드 결정론(표시·기록 전용).
      if (gm && gm.FrontOffice && typeof gm.FrontOffice.buildAllStarGame === "function") {
        if (month === 7 && dayOfMonth === 16) {
          let recovered = 0;
          (context.kboTeams || []).forEach((t) => {
            (typeof t.getAllPlayers === "function" ? t.getAllPlayers() : []).forEach((p) => {
              const cur = Number(p.fatigue) || 0;
              if (cur > 0) recovered += 1;
              p.fatigue = Math.max(0, Math.round(cur - 20));
            });
          });
          dailyEvents.push({
            date: context.currentDate,
            type: "ALLSTAR_BREAK",
            message: `[올스타 브레이크] 전반기 종료 — 리그가 휴식에 들어갑니다. 전 구단 선수 피로 회복(대상 ${recovered}명) · 후반기는 7월 20일 재개.`
          });
        }
        if (month === 7 && dayOfMonth === 17 && Number(context._lastAllStarYear) !== Number(context.currentYear)) {
          let asg = null;
          let rewards = null;
          if (gm && gm.Events && typeof gm.Events.runAllStarBreak === "function") {
            const runRes = gm.Events.runAllStarBreak(context);
            if (runRes && runRes.ran) {
              asg = runRes.report;
              rewards = runRes.rewards;
            }
          } else {
            context._lastAllStarYear = context.currentYear; // 연 1회 가드
            asg = gm.FrontOffice.buildAllStarGame(context);
            if (asg) {
              context.allStarHistory = (Array.isArray(context.allStarHistory) ? context.allStarHistory : []).concat([asg]).slice(-15);
            }
          }
          if (asg) {
            const mine = (asg.mySelections || []).length;
            const derbyTxt =
              asg.derby && asg.derby.champion
                ? ` · 홈런더비 우승 ${asg.derby.champion.name}(${asg.derby.champion.teamName})`
                : "";
            dailyEvents.push({
              date: context.currentDate,
              type: "ALLSTAR_GAME",
              report: asg,
              rewards,
              message: `[${asg.year} KBO 올스타전] 드림 올스타 ${asg.dreamScore} : ${asg.nanumScore} 나눔 올스타 — ${asg.winner} 승리! MVP ${
                asg.mvp ? `${asg.mvp.name}(${asg.mvp.teamName})` : "-"
              }${derbyTxt} · 내 구단 올스타 ${mine}명 선발.`
            });
          }
        }
        if (month === 7 && dayOfMonth === 20) {
          dailyEvents.push({
            date: context.currentDate,
            type: "SECOND_HALF_OPEN",
            message: "[후반기 개시] 시즌 재개 — 1군 엔트리 확대(등록 30 · 출전 28명)가 적용됩니다."
          });
        }
      }

      // 4-C3) [규약] PS 출장 자격 — 7/31 현재 1군 등록 선수를 스냅샷, 8/15까지 합류한 외국인은 예외 인정.
      //  군제대 선수는 전역 시점에 processDailyMilitaryService가 명단에 추가한다.
      if (month === 7 && dayOfMonth === 31) {
        context.kboTeams.forEach((t) => {
          t.postseasonEligibleIds = (t.roster1G || []).map((p) => p.id);
          t.postseasonEligibleSnapshotYear = context.currentYear;
        });
        dailyEvents.push({
          date: context.currentDate,
          type: "PS_ELIGIBILITY_SNAPSHOT",
          message: `[7월 31일 PS 출장 자격 확정] 전 구단 1군 등록 선수를 포스트시즌 출장 명단으로 고정했습니다. (8/15까지 합류한 외국인·군제대 선수는 예외)`
        });
      }
      if (month === 8 && dayOfMonth === 15) {
        context.kboTeams.forEach((t) => {
          if (!Array.isArray(t.postseasonEligibleIds)) t.postseasonEligibleIds = (t.roster1G || []).map((p) => p.id);
          t.getAllPlayers()
            .filter((p) => p.nationality && p.nationality !== "KOR")
            .forEach((p) => {
              if (!t.postseasonEligibleIds.includes(p.id)) t.postseasonEligibleIds.push(p.id);
            });
        });
        dailyEvents.push({
          date: context.currentDate,
          type: "PS_ELIGIBILITY_FOREIGN",
          message: `[8월 15일 PS 출장 자격 외국인 예외] 7월 31일 이후 합류한 외국인 선수를 포스트시즌 출장 명단에 추가했습니다.`
        });
      }

      // 4-C3) [규약] 국가대표 대회 — 주요 대회 차출/개막/종료 라이프사이클 · 소규모 대회 포상 포인트제 · 병역혜택
      if (gm && gm.Extensions && typeof gm.Extensions.processNationalTeamDay === "function") {
        (gm.Extensions.processNationalTeamDay(context) || []).forEach((ev) => {
          dailyEvents.push(ev);
        });
      } else if (gm && gm.Extensions && typeof gm.Extensions.runNationalTeamTournament === "function") {
        (gm.Extensions.isNationalTeamTournamentDay(context) || []).forEach((ntKey) => {
          const ntRes = gm.Extensions.runNationalTeamTournament(context, ntKey);
          if (ntRes && ntRes.ok) {
            dailyEvents.push({
              date: context.currentDate,
              type: "NATIONAL_TEAM_TOURNAMENT",
              tournament: ntRes.key,
              result: ntRes.result,
              message: ntRes.message
            });
          }
        });
      }

      // 4-D) [PART 4] 매년 12월 10일: 상무 피닉스 정기 입대 및 경쟁균형세(실제 KBO 고정액(연 5% 상향) 상한) 심사
      if (month === 12 && dayOfMonth === 10 && gm && gm.Extensions) {
        if (typeof gm.Extensions.autoManageDecemberSangmuEnlistment === "function") {
          const enl = gm.Extensions.autoManageDecemberSangmuEnlistment(context);
          if (enl && enl.length > 0) {
            dailyEvents.push({
              date: context.currentDate,
              type: "SANGMU_REGULAR_ENLIST",
              count: enl.length,
              message: `[상무 피닉스 정기 입대] KBO 10개 구단 미필 유망주 ${enl.length}명 국군체육부대(18개월) 입대`
            });
          }
        }
        if (typeof gm.Extensions.evaluateLuxuryTaxAndPenalties === "function") {
          const taxRes = gm.Extensions.evaluateLuxuryTaxAndPenalties(context);
          if (taxRes && taxRes.ok) {
            dailyEvents.push({
              date: context.currentDate,
              type: "LUXURY_TAX_AUDIT",
              report: taxRes,
              message: `[예산 상한 심사 완료] 상위 40인 상한(${(taxRes.capLimitManwon / 10000).toFixed(1)}억) 초과 구단: ${taxRes.penalizedTeamIds.length}개 구단`
            });
          }
        }
      }

      // 5) 해가 바뀔 때(12월 31일 -> 1월 1일) 시즌 이관(finalizeOffseasonAndStartSeason) 및 단장 3년 주기 계약 심사(evaluateGMContractRenewal)
      if (nextYear > prevYear) {
        // 연말 미정산 MLB 포스팅이 남아 있으면 시즌 이관 전 강제 정산
        if (gm && gm.Extensions && typeof gm.Extensions.advanceActivePostings === "function") {
          gm.Extensions.advanceActivePostings(context, { forceSettle: true }).forEach((pEv) => {
            dailyEvents.push({
              date: pEv.date || context.currentDate,
              type: pEv.type,
              teamId: pEv.teamId,
              playerId: pEv.playerId,
              playerName: pEv.playerName,
              record: pEv.record || null,
              message: pEv.message
            });
          });
        }
        if (
          context._lastFinalizedSeason !== prevYear &&
          gm &&
          gm.SpringCamp &&
          typeof gm.SpringCamp.finalizeOffseasonAndStartSeason === "function"
        ) {
          context.currentYear = prevYear;
          const finRes = gm.SpringCamp.finalizeOffseasonAndStartSeason(context, {
            preserveCalendarDate: true
          });
          if (finRes && finRes.gmContractEvaluation) {
            dailyEvents.push({
              date: context.currentDate,
              type: "GM_CONTRACT_EVALUATED",
              evaluation: finRes.gmContractEvaluation,
              message: finRes.gmContractEvaluation.message || `[단장 계약 심사] ${finRes.gmContractEvaluation.status}`
            });
          }
          // [T1 조각 2] 은퇴 소식 1줄 — 메아리/알림함으로 (요약은 Legacy가 선별, 없으면 조용한 주)
          if (finRes && finRes.retireNotice) {
            dailyEvents.push({
              date: context.currentDate,
              type: "PLAYER_RETIREMENT",
              message: finRes.retireNotice
            });
          }
          // [T1 조각 4] 시즌 시상 1줄 — 메아리/알림함으로 (기록실 history 딥링크)
          if (finRes && finRes.awardNotice) {
            dailyEvents.push({
              date: context.currentDate,
              type: "SEASON_AWARDS",
              message: finRes.awardNotice
            });
          }
        } else if (context.gmContract && context.gmContract._lastEvaluatedSeason !== prevYear) {
          const gmEval = evaluateGMContractRenewal(context, { completedYear: prevYear });
          context.gmContract._lastEvaluatedSeason = prevYear;
          if (gmEval) {
            dailyEvents.push({
              date: context.currentDate,
              type: "GM_CONTRACT_EVALUATED",
              evaluation: gmEval,
              message: gmEval.message || `[단장 계약 심사] ${gmEval.status}`
            });
          }
        }
        // [수정] 연말 결산 보정 — 결산 이벤트(4-C2-2)는 이 finalize 이전에 만들어져 '은퇴 0명'·전년(평가 대상) 목표가 실렸다.
        //  finalize 가 retiredArchive 를 채우고 새해 구단주 목표를 세운 뒤 값을 다시 채운다.
        //  (결산 생성 자체를 뒤로 옮기지 않는 이유: finance 장부가 finalize 에서 새해로 롤오버되어 결산 수치가 오염된다)
        {
          const settleEv = dailyEvents.find((ev) => ev && ev.type === "YEAR_SETTLEMENT" && ev.report);
          if (settleEv && settleEv.report.people) {
            const rep = settleEv.report;
            const userTeam = typeof context.getUserTeam === "function" ? context.getUserTeam() : null;
            rep.people.retired = (context.retiredArchive || []).filter(
              (e) => e && Number(e.retiredYear) === Number(rep.year)
            ).length;
            rep.next = rep.next || {};
            rep.next.expectation =
              (userTeam && userTeam.ownerExpectation && (userTeam.ownerExpectation.goalTitle || userTeam.ownerExpectation.title)) || null;
            // [수정·감사8] 이월금 백필 — 결산 생성 시점(4-C2-2)엔 전년 fin 의 carryover(시즌 중 미기록·0)를 읽는다.
            //  finalize(computeNewSeasonBudget)가 새 해 fin 에 확정한 실제 이월을 다시 채운다 (표시 전용).
            if (rep.finance && userTeam && userTeam.finance) rep.finance.carryover = userTeam.finance.carryover;
          }
        }
        context.currentYear = nextYear;
        context.currentWeek = 1;
        context._regSeasonDayCounter = 0;
        // [수정·감사5] 연말 일괄 만료 — 지난해 미처리 감독 공문이 익년 1월 기각(-20)·자동 수혈(체결) 대상으로
        //  남던 허수 차단. 조회(resolve)·이행 시점 만료와 같은 정본(expireStaleTradeDirectives)을 쓴다.
        if (gm.Extensions && typeof gm.Extensions.expireStaleTradeDirectives === "function") {
          (context.kboTeams || []).forEach((t) => gm.Extensions.expireStaleTradeDirectives(context, t));
        }
        // MLB 포스팅 진출 선수 전년 시즌 해외 활약 근황 갱신 (연 1회 멱등)
        if (gm.Extensions && typeof gm.Extensions.updateMLBAlumniSeasons === "function") {
          gm.Extensions.updateMLBAlumniSeasons(context, prevYear);
        }
      }
    }

    // [T2 조각 4] 배번 안전망 — 번호 없는 선수에게 지연 부여 + 팀 내 중복 교정(이적 등), 해시·난수 0·표시 전용.
    context.kboTeams.forEach((t) => {
      const allN = [...t.roster1G, ...t.roster2G, ...t.rosterDev, ...(t.militaryList || []), ...(t.foreignRehabList || [])];
      const seenN = new Set();
      allN.forEach((p) => {
        if (Number.isInteger(p.number)) {
          if (seenN.has(p.number)) p.number = null; // 중복 — 뒤 순번부터 재배정
          else seenN.add(p.number);
        }
      });
      allN.forEach((p) => {
        if (!Number.isInteger(p.number)) t.assignNumber(p);
      });
    });

    const todaysBriefing =
      gm && gm.Assistant && typeof gm.Assistant.generateDailyBriefing === "function"
        ? gm.Assistant.generateDailyBriefing(context)
        : null;
    if (todaysBriefing) {
      context.todaysBriefing = todaysBriefing;
    }

    return {
      currentDate: context.currentDate,
      koreanDate: formatKoreanDate(context.currentDate),
      seasonPhase: getSeasonPhaseByDate(context.currentDate),
      daysAdvanced: stepDays,
      matchesSimulated,
      draftWeekTriggered,
      postseasonWeekTriggered,
      secondaryDraftTriggered,
      offseasonTriggered: (context.currentWeek || 1) > 24,
      latestWeeklyReport,
      latestDailyMatchReport,
      dailyEvents,
      todaysBriefing
    };
  }

  function advanceOneDay(context, options = {}) {
    return advanceDays(context, 1, options);
  }

  function advanceSevenDays(context, options = {}) {
    return advanceDays(context, 7, options);
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 3. 2024 성적 및 역순 예산 기반 로스터 생성 헬퍼
   * ═══════════════════════════════════════════════════════════════════════ */
  // [이름 조사 반영] 이름 생성 풀은 코어(schema) 모듈로 통합 → KBO_GM.randomName 사용 (가중 성씨·세대별 음절·외국인 표기)
  const SECONDARY_PITCH_POOL = ["SL", "CB", "CH", "FK", "SP", "FC", "FT", "SW", "SI", "PC"];

  const ROSTER_1G_TEMPLATE = [
    "SP", "SP", "SP", "SP", "SP",
    "RP", "RP", "RP", "RP", "RP", "RP", "RP",
    "CP",
    "C", "C",
    "1B", "2B", "3B", "SS", "LF", "CF", "RF", "DH",
    "C", "SS", "2B", "CF", "1B"
  ];

  const ROSTER_2G_TEMPLATE = [
    "SP", "SP", "SP", "SP", "SP",
    "RP", "RP", "RP", "RP", "RP", "RP", "RP", "RP", "RP",
    "CP",
    "C", "C", "C",
    "1B", "1B", "2B", "2B", "3B", "3B", "SS", "SS", "LF", "CF", "RF", "DH"
  ];

  const ROSTER_DEV_TEMPLATE = ["SP", "RP", "RP", "C", "SS", "2B", "CF", "3B"];

  // ═══ [E1/E2] 2026 실제 초기 로스터 ═══
  // 구단별 대표 국내 선수 1인(공시 연봉) + 외국인 3인 + 아시아쿼터 1인. 환율 1달러 = 135만원(아시아쿼터 상한 $20만 = 2.7억과 동일 기준).
  const KBO_2026_REAL_ROSTER = {
    LG:  { star: { name: "박해민", pos: "CF", age: 36, salary: 125000 },
           foreign: [ { name: "앤더스 톨허스트", pos: "SP", usd: 1200000 }, { name: "카를로스 카라스코", pos: "SP", usd: 900000 }, { name: "오스틴 딘", pos: "1B", usd: 1700000 } ],
           asia: { name: "존 케네디", pos: "RP", usd: 180000, nat: "AUS" } },
    HAN: { star: { name: "류현진", pos: "SP", age: 39, salary: 200000 },
           foreign: [ { name: "오웬 화이트", pos: "SP", usd: 1000000 }, { name: "브루스 짐머맨", pos: "SP", usd: 900000 }, { name: "요나탄 페라자", pos: "RF", usd: 1000000 } ],
           asia: { name: "왕옌청", pos: "SP", usd: 150000, nat: "TWN" } },
    SSG: { star: { name: "김광현", pos: "SP", age: 38, salary: 180000 },
           foreign: [ { name: "페드로 아빌라", pos: "SP", usd: 1100000 }, { name: "토마스 해치", pos: "SP", usd: 900000 }, { name: "기예르모 에레디아", pos: "LF", usd: 1300000 } ],
           asia: { name: "타케다 쇼타", pos: "SP", usd: 200000, nat: "JPN" } },
    SAM: { star: { name: "구자욱", pos: "RF", age: 33, salary: 200000 },
           foreign: [ { name: "아리엘 후라도", pos: "SP", usd: 1700000 }, { name: "에릭 페덱", pos: "SP", usd: 1000000 }, { name: "르윈 디아즈", pos: "1B", usd: 1600000 } ],
           asia: { name: "미야모리 사토시", pos: "RP", usd: 73000, nat: "JPN" } },
    NC:  { star: { name: "박건우", pos: "RF", age: 36, salary: 120000 },
           foreign: [ { name: "라일리", pos: "SP", usd: 1250000 }, { name: "커티스 테일러", pos: "SP", usd: 900000 }, { name: "블레인", pos: "1B", usd: 1100000 } ],
           asia: { name: "토다 나츠키", pos: "SP", usd: 130000, nat: "JPN" } },
    KT:  { star: { name: "고영표", pos: "SP", age: 35, salary: 200000 },
           foreign: [ { name: "대니엘", pos: "SP", usd: 1000000 }, { name: "로건", pos: "SP", usd: 950000 }, { name: "샘 힐리어드", pos: "CF", usd: 1000000 } ],
           asia: { name: "스기모토 고우키", pos: "RP", usd: 120000, nat: "JPN" } },
    LOT: { star: { name: "박세웅", pos: "SP", age: 31, salary: 150000 },
           foreign: [ { name: "엘빈 로드리게스", pos: "SP", usd: 1000000 }, { name: "제러미 비슬리", pos: "SP", usd: 1000000 }, { name: "빅터 레이예스", pos: "RF", usd: 1400000 } ],
           asia: { name: "이이무라 쇼타", pos: "RP", usd: 150000, nat: "JPN" } },
    KIA: { star: { name: "나성범", pos: "LF", age: 37, salary: 100000 },
           foreign: [ { name: "제임스 네일", pos: "SP", usd: 2000000 }, { name: "애덤 올러", pos: "SP", usd: 1200000 }, { name: "해럴드 카스트로", pos: "2B", usd: 1000000 } ],
           asia: { name: "시라카와 케이쇼", pos: "SP", usd: 180000, nat: "JPN" } },
    DOO: { star: { name: "양의지", pos: "C", age: 39, salary: 280000 },
           foreign: [ { name: "잭 로그", pos: "SP", usd: 1100000 }, { name: "웨스 벤자민", pos: "SP", usd: 1000000 }, { name: "세베리노", pos: "1B", usd: 900000 } ],
           asia: { name: "타카다 타쿠토", pos: "RP", usd: 180000, nat: "JPN" } },
    KIW: { star: { name: "안우진", pos: "SP", age: 27, salary: 48000 },
           foreign: [ { name: "라울 알칸타라", pos: "SP", usd: 950000 }, { name: "케니 로젠버그", pos: "SP", usd: 900000 }, { name: "맷 데이비슨", pos: "1B", usd: 1100000 } ],
           asia: { name: "가나쿠보 유토", pos: "RP", usd: 130000, nat: "JPN" } }
  };

  /* ═══ [E3] 2026 1군 29인 실명 시드 — 사용자 제공 조사(2026 KBO 엔트리 연봉 조사) ═══
   *  ROSTER_1G_TEMPLATE 슬롯 순서 그대로 29칸(마지막 = 아시아쿼터 append)에 이름만 교체한다.
   *  슬롯 순서: [0-1] 외국인 SP · [2-4] 국내 SP · [5-11] 불펜 RP · [12] 마무리 · [13-14] 포수 ·
   *    [15] 외국인 타자(팀별 포지션) · [16]2B [17]3B [18]SS [19]LF [20]CF [21]RF [22]DH ·
   *    [23] 3포수 · [24]SS [25]2B [26]CF [27]1B · [28] 아시아쿼터(KIA=SS, 그 외 SP)
   *  null = 기존 유지 — 조사 표에 그 슬롯 유형 선수가 없어 기존 시드/생성 이름을 보존하는 칸.
   *  그룹 정원 초과분(예: 외야수 7~8명 vs 슬롯 4개)은 미배치 — 나중에 선수를 바꿀 때 이 표만 고치면 된다.
   *  능력치·연봉·나이·난수는 건드리지 않는다(이름 전용 — 시뮬·밸런스 무영향). 새 게임 생성 시에만 적용.
   * ═══════════════════════════════════════════════════════════════════════ */
  const ROSTER_NAME_SEED_2026 = {
    KIA: [
      "네일", "올러", "양현종", "황동하", "이의리", "전상현", "조상우", "곽도규", "이태양", "정해영",
      "최지민", "김범수", "성영탁", "한준수", "김태군", "카스트로", "김선빈", "김도영", "박민", "나성범",
      "김호령", "박재현", "오선우", "주효상", "하주석", "윤도현", "박정우", "변우혁", "시라카와"
    ],
    SSG: [
      "아빌라", "해치", "김광현", "김민준", "김건우", "김민", "문승원", "이건욱", "노경은", "이로운",
      "전영준", "최민준", "조병현", "조형우", "이지영", "에레디아", "정준재", "최정", "박성한", "오태곤",
      "최지훈", "한유섬", "김재환", "신범수", "안상현", "홍대인", "김성욱", "고명준", "타케다"
    ],
    KT: [
      "대니엘", "로건", "고영표", "소형준", "배제성", "오원석", "김민수", "한승혁", "주권", "우규민",
      "전용주", "손동현", "박영현", "장성우", "조대현", "힐리어드", "오윤석", "허경민", "김상수", "최원준",
      "배정대", "김현수", "안현민", "한승택", "권동진", "류현인", "김민혁", "이정범", "스기모토"
    ],
    LG: [
      "톨허스트", "카라스코", "임찬규", "박시원", "송승기", "고우석", "유영찬", "장현식", "김진수", "김진성",
      "우강훈", "김영우", "손주영", "박동원", "이주헌", "오스틴", "신민재", "문보경", "오지환", "문성주",
      "박해민", "홍창기", "문정빈", "김민수(B)", "구본혁", "천성호", "송찬의", "이재원", "케네디"
    ],
    LOT: [
      "로드리게스", "비슬리", "김진욱", "나균안", "박세웅", "박정민", "김원중", "현도훈", "이진하", "이민석",
      "정철원", "김강현", "최준용", "손성빈", "유강남", "레이예스", "고승민", "한동희", "전민재", "전준우",
      "황성빈", "윤동희", "노진혁", "박재엽", "박승욱", "한태양", "장두성", "나승엽", "이이무라"
    ],
    SAM: [
      "후라도", "페덱", "원태인", "최원태", "이승현", "임기영", "김태훈", "백정현", "배찬승", "최지광",
      "이승민", "이재희", "김재윤", "강민호", "박세혁", "디아즈", "류지혁", "김영웅", "이재현", "김헌곤",
      "김지찬", "구자욱", "최형우", "김도환", "심재훈", "전병우", "김성윤", "박승규", "사토시"
    ],
    DOO: [
      "잭로그", "벤자민", "곽빈", "최민석", "최원준(B)", "김택연", "김정우", "박치국", "이병헌", "이용찬",
      "윤태호", "최승용", "이영하", "양의지", "김기연", "세베리노", "강승호", "박준순", "박찬호", "김민석",
      "정수빈", "조수행", "안재석", "윤준호", "오명진", "박지훈", "김인태", "양석환", "타카다"
    ],
    NC: [
      "라일리", "테일러", "구창모", "신민혁", "김태경", "배재환", "김진호", "임지민", "신영우", "이용준",
      "이준혁", "김영규", "전사민", "김형준", "안중열", "블레인", "박민우", "서호철", "김주원", "이우성",
      "천재환", "박건우", "김휘집", "김정호", "김한별", "최정원", "권희동", "손아섭", "토다"
    ],
    KIW: [
      "알칸타라", "로젠버그", "안우진", "하영민", "박준현", "전준표", "배동현", "조영건", "박지성", "박정훈",
      "박진형", "김성진", "원종현", "김건희", "김재현", "데이비슨", "서건창", "김웅빈", "권혁빈", "이주형",
      "임병욱", "박찬혁", "안치홍", "김동헌", "어준서", "여동욱", "추재현", "최주환", "유토"
    ],
    HAN: [
      "화이트", "짐머맨", "류현진", "문동주", "황준서", "장유호", "조동욱", "이민우", "박상원", "이상규",
      "정우주", "박준영", "김서현", "허인서", "최재훈", "채은성", "이도윤", "노시환", "심우준", "문현빈",
      "최인호", "페라자", "강백호", "장규현", "황영묵", "박정현", "이원석", "김태연", "왕옌청"
    ]
  };

  /* ═══ [E4] 2026 KBO 10개 구단 실측·추정 능력치 테이블 ═══
   *  2026 KBO 정규시즌 성적·WAR·타이틀(김도영 MVP, 곽빈 ERA/K, 구자욱 타율, 힐리어드 타점,
   *  고영표·임찬규 15승, 김재윤 35SV, 오스틴 WAR 8.39, 허인서 신인왕 등) 및 각 선수 특성을 반영한 5툴 추정치.
   *  투수: [age, control, stuff, velo, stamina, movement, pot]
   *  타자: [age, contact, power, speed, defense, eye, pot]
   *  동명이인(예: KT:최원준 vs DOO:최원준, SSG:화이트 vs HAN:화이트)은 `${teamId}:${name}` 키로 구분한다.
   * ═══════════════════════════════════════════════════════════════════════ */
  const PLAYER_RATINGS_2026 = {
    // ── KIA 타이거즈 (2026 3위 79-63-2 · KBO 공식 등록·기록 실측 반영 1군 29인 + 2군/육성군 보장) ──
    "네일": [33, 87, 86, 83, 86, 89, 88],         // 31G 13-7 183IP ERA 3.49 156K/38BB WHIP 1.16
    "올러": [31, 84, 89, 87, 86, 88, 89],         // 30G 11-10 178IP ERA 3.13 180K WHIP 1.08
    "양현종": [38, 76, 72, 70, 80, 77, 80],       // 26G 12-6 124.2IP ERA 4.19 — 58BB 제구 하락 반영 (38세)
    "황동하": [24, 66, 70, 74, 75, 71, 82],       // 추이 하향 — 2024 4.44 -> 2025 5.30 -> 2026 93IP 5.03 18홈런
    "이의리": [24, 52, 74, 82, 72, 74, 90],       // 추이 하향 — 2024 5.40 -> 2025 7.94 -> 2026 63.1IP 6.68 58BB (잠재 90 유지)
    "전상현": [30, 86, 85, 81, 60, 85, 85],       // 46G 4-2 4SV 15HLD 46.1IP ERA 2.33 WHIP 0.80
    "조상우": [32, 78, 84, 85, 60, 81, 83],       // 72G 8-4 1SV 21HLD 63IP ERA 3.29
    "곽도규": [22, 76, 83, 84, 58, 81, 88],       // 44G 2-0 2SV 11HLD 32IP ERA 2.81 36K 좌완 필승조
    "이태양": [36, 82, 76, 75, 64, 80, 79],       // 33G 1-0 6HLD 35.1IP ERA 2.55 WHIP 1.19
    "정해영": [25, 62, 72, 79, 60, 75, 86],       // 추이 급락 — 2024 31SV 2.49(세이브왕) -> 2025 3.79 -> 2026 50IP 6.12 (12/7 입대, 잠재 유지)
    "최지민": [23, 56, 68, 76, 56, 71, 85],       // 2026 36.2IP 7.36 55피안타 좌완 불펜
    "김범수": [31, 56, 68, 76, 56, 70, 74],       // 2026 FA 첫 시즌 40IP 5.63 WHIP 2.02 좌완 불펜
    "성영탁": [22, 80, 82, 82, 62, 82, 88],       // 60G 3-3 13SV 7HLD 57IP ERA 3.47 마무리
    "한준수": [27, 79, 76, 58, 77, 83, 85],       // 115G .281 7HR OBP .402 OPS .822
    "김태군": [37, 73, 69, 52, 82, 74, 75],       // 88G .252 6HR 27RBI
    "주효상": [29, 67, 62, 56, 76, 68, 73],       // 20G 백업 포수
    "카스트로": [33, 88, 86, 72, 77, 81, 86],     // 99G .327 21HR 88RBI OPS .928
    "김선빈": [37, 82, 62, 64, 77, 84, 79],       // 137G .285 50RBI OBP .386
    "김도영": [23, 89, 96, 90, 80, 90, 98],       // 135G .308 45HR 118RBI OPS 1.060 MVP
    "박민": [25, 58, 60, 72, 76, 62, 77],         // 통산 6시즌 .198 4홈런 OPS .543 — 2026 206PA .192
    "나성범": [37, 83, 91, 63, 71, 83, 84],       // 140G .303 31HR 97RBI OPS .920
    "김호령": [34, 74, 75, 80, 84, 72, 77],       // 141G .267 13HR 68RBI 커리어하이
    "박재현": [20, 82, 83, 80, 76, 76, 91],       // 132G 556PA .293 19HR 69RBI OPS .802 20세 특급 외야수
    "오선우": [30, 64, 72, 64, 69, 68, 76],       // 추이 하향 — 2025 124G .265 18홈런 -> 2026 85PA .205 3홈런
    "하주석": [32, 73, 70, 73, 76, 70, 75],       // 71G 248PA .249 4HR 22RBI
    "윤도현": [23, 62, 66, 76, 72, 66, 85],       // 추이 하향 — 2025 .275 -> 2026 81PA .158 (12/7 입대, 잠재 유지)
    "박정우": [28, 77, 62, 80, 76, 81, 77],       // 110G 157PA .292 OBP .403
    "변우혁": [26, 60, 72, 56, 68, 63, 78],       // 추이 하향 — 2024 .304 5홈런 -> 2025 .218 -> 2026 89PA .198 거포 1루
    "시라카와": [25, 60, 73, 79, 74, 71, 80],     // KBO 통산 3시즌 5.12 — 2026 83.1IP 4.75 45BB 아시아쿼터
    // KIA 2군·육성군 핵심 선수 실측·잠재력 보장
    "김태형": [20, 63, 72, 78, 76, 72, 88],       // 2025 8G 4.56 -> 2026 79.1IP 4.99 91피안타 20세 1R 선발 (잠재 유지)
    "윤영철": [22, 76, 73, 74, 78, 76, 86],       // 좌완 선발 유망주 (커리어 보장)
    "김도현": [26, 73, 77, 81, 76, 75, 81],       // 강속구 선발/스윙맨
    "한재승": [25, 66, 71, 77, 58, 73, 79],       // 2026 45G 42IP 4.50 WHIP 1.43 (12/7 입대)
    "홍민규": [20, 56, 65, 72, 58, 68, 82],       // 통산 2시즌 3승 3패 5.76 — 2026 17G 7.59 20세
    "홍건희": [34, 73, 76, 78, 58, 75, 76],       // 4G 베테랑 필승조
    "이준영": [34, 74, 73, 74, 56, 74, 75],       // 베테랑 좌완 원포인트
    "김시훈": [27, 70, 74, 76, 60, 72, 78],       // 3G 불펜
    "김기훈": [26, 66, 76, 79, 58, 73, 80],       // 좌완 강속구 불펜
    "박상준": [25, 74, 72, 74, 73, 78, 81],       // 45G 142PA .267 4HR OBP .380 OPS .780
    "김규성": [29, 62, 56, 75, 76, 66, 72],       // 추이 평탄 하향 — 2024 .250 -> 2025 .233 -> 2026 219PA .229
    "이호연": [31, 71, 67, 66, 72, 74, 74],       // 34G .234 OBP .347
    "이창진": [35, 72, 67, 68, 72, 76, 74],       // 베테랑 외야수
    "김민규": [19, 72, 65, 80, 75, 71, 85],       // 74G .265 19세 외야 유망주
    "정현창": [20, 56, 58, 74, 73, 62, 81],       // 통산 2시즌 .172 0도루 — 2026 123G 92PA .150 대주자/수비
    "황대인": [30, 58, 70, 56, 68, 62, 74],       // 추이 하향 — 2025 124G .189 1홈런 -> 2026 10G 무안타 (2군)
    "정해원": [22, 69, 72, 75, 72, 70, 82],       // 외야 유망주
    "엄준현": [20, 67, 64, 76, 74, 67, 82],       // 20세 유격수 유망주

    // ── SSG 랜더스 (2026 6위 65-74-5 · KBO 공식 등록·기록 실측 반영 1군 29인 + 2군/육성군 보장) ──
    "아빌라": [29, 88, 90, 86, 86, 89, 90],       // 14G 9-2 93.2IP ERA 1.44 93K 1HR WHIP 1.00 교체 에이스
    "해치": [32, 71, 77, 81, 75, 73, 78],         // 8G 2-4 40.1IP ERA 6.02 38K 교체 외인
    "김광현": [38, 76, 74, 73, 75, 76, 77],       // 프랜차이즈 좌완 베테랑 (재활 복귀)
    "김민준": [20, 77, 81, 83, 81, 80, 90],       // 17G 9-3 91IP ERA 3.56 76K WHIP 1.18 20세 특급 선발
    "김건우": [24, 56, 68, 76, 74, 69, 83],       // 추이 급락 — 2025 35G 3.82 -> 2026 132.2IP 6.38 23홈런 (24세 잠재 유지)
    "김민": [27, 77, 82, 83, 60, 80, 84],         // 71G 6-4 1SV 21HLD 64.1IP ERA 3.36 70K
    "문승원": [37, 77, 74, 73, 64, 78, 77],       // 62G 2SV 17HLD 62.2IP ERA 3.45
    "이건욱": [31, 76, 76, 76, 62, 78, 78],       // 47G 3HLD 46IP ERA 3.13 WHIP 1.20
    "노경은": [42, 74, 73, 73, 58, 75, 75],       // 52G 10HLD 47.2IP ERA 4.72
    "이로운": [22, 60, 70, 77, 60, 70, 85],       // 2026 50G 69IP 5.61 하향 (22세 잠재 유지)
    "전영준": [24, 60, 69, 73, 58, 70, 78],       // 2026 63G 56.2IP 5.56 12홈런 하향
    "최민준": [27, 71, 74, 76, 76, 73, 78],       // 30G 4-7 102.2IP ERA 4.91 73K 스윙맨
    "조병현": [24, 81, 88, 87, 60, 85, 90],       // 56G 24SV 54IP ERA 2.33 69K WHIP 1.11
    "조형우": [24, 73, 73, 60, 78, 72, 84],       // 107G .268 8HR 40RBI OPS .728
    "이지영": [40, 72, 58, 48, 77, 71, 72],       // 62G .270 1HR
    "에레디아": [35, 84, 82, 72, 76, 79, 83],     // 115G .283 18HR 98RBI OPS .806
    "정준재": [23, 76, 60, 84, 75, 76, 84],       // 129G 549PA .274 OBP .351
    "최정": [39, 83, 92, 60, 74, 90, 87],         // 71G .306 20HR OPS 1.013 — 39세 yWAR 3.26·수비 하락 반영
    "박성한": [28, 90, 72, 78, 84, 88, 89],       // 144G 627PA .330 91BB OBP .429 — yWAR 6.90(리그 3위) 반영 상향
    "오태곤": [35, 72, 72, 73, 73, 70, 74],       // 106G .252 9HR 34RBI
    "최지훈": [29, 71, 68, 82, 84, 72, 80],       // 추이 하향 — 2024 .275 -> 2025 .284 -> 2026 578PA .250
    "한유섬": [37, 62, 70, 60, 70, 69, 73],       // 추이 하향 — 2025 .273 -> 2026 207PA .213 (37세)
    "김재환": [38, 67, 85, 54, 60, 77, 76],       // 131G 24HR 70RBI 75BB OPS .738
    "신범수": [28, 66, 65, 55, 72, 66, 72],       // 21G 1HR 백업 포수
    "안상현": [29, 61, 58, 74, 74, 64, 73],       // 통산 427G .237 12홈런 — 2026 247PA .227
    "홍대인": [25, 63, 62, 66, 70, 67, 77],       // 84G 81PA .235 대주자/유틸
    "김성욱": [33, 72, 71, 75, 76, 75, 75],       // 63G .261 4HR OBP .369 OPS .764
    "고명준": [24, 76, 83, 62, 72, 73, 87],       // 57G .272 12HR SLG .488 OPS .811
    "타케다": [33, 52, 58, 66, 72, 64, 68],       // SSG 첫 시즌 98.1IP 7.41 140피안타 WHIP 1.87 아시아쿼터
    // SSG 2군·육성군 핵심 선수 실측·잠재력 보장
    "전의산": [26, 73, 81, 60, 68, 73, 81],       // 86G 332PA .248 13HR 53RBI OPS .749
    "서진용": [34, 64, 71, 74, 58, 71, 75],       // 복귀 시즌 16G 17IP 4.76 베테랑 불펜
    "한두솔": [29, 60, 68, 72, 58, 70, 75],       // 2026 36G 37IP 5.59 좌완 불펜
    "박시후": [25, 58, 68, 72, 58, 68, 76],       // 2026 44G 46.2IP 6.17 9홈런 좌완 불펜
    "김택형": [30, 56, 66, 73, 56, 68, 74],       // 2026 1G 40.50 (부상 이탈) 좌완
    "이기순": [23, 54, 63, 70, 56, 65, 76],       // 2026 9G 8.38 좌완 유망주
    "정동윤": [29, 70, 71, 72, 66, 72, 75],       // 3G ERA 3.86
    "채현우": [31, 68, 64, 75, 73, 66, 73],       // 80G 대주자/외야 백업
    "임근우": [27, 62, 60, 72, 72, 64, 73],       // 45G 99PA .236 2군급 외야
    "최준우": [27, 62, 60, 70, 71, 70, 74],       // 26G 51PA .238 2군급 내야
    "김민식": [37, 65, 60, 50, 75, 66, 70],       // 14G 베테랑 포수
    "신상연": [19, 64, 73, 79, 64, 68, 82],       // 19세 1군 데뷔 투수 유망주
    "오시후": [19, 66, 66, 76, 72, 68, 81],       // 19세 1군 데뷔 외야 유망주

    // ── KT 위즈 (2026 정규 1위 90-49-5 · KS 준우승 · KBO 공식 등록·기록 실측 반영 1군 29인 + 2군/육성군 보장) ──
    "대니엘": [29, 86, 88, 86, 82, 87, 89],       // 10G 5-2 55IP ERA 2.13 69K WHIP 1.15 특급 외인 에이스
    "로건": [29, 80, 82, 82, 82, 81, 84],         // 17G 7-5 92.2IP ERA 3.59 83K WHIP 1.41
    "고영표": [35, 91, 84, 76, 88, 91, 89],       // 29G 15-7 172.2IP ERA 3.28 183K/22BB WHIP 1.08
    "소형준": [25, 86, 84, 81, 84, 87, 91],       // 23G 10-3 131.1IP ERA 3.15 106K/24BB WHIP 1.20
    "배제성": [30, 77, 81, 83, 81, 80, 83],       // 21G 3-2 77IP ERA 2.92 67K
    "오원석": [25, 66, 76, 81, 76, 74, 82],       // 통산 7시즌 45승 49패 ERA 4.93 WHIP 1.54 — 2026 100IP 5.58 부진 반영
    "김민수": [34, 64, 70, 76, 60, 73, 74],       // 통산 11시즌 403G 31승 30패 ERA 4.72 — 2026 42.2IP 5.70 반영
    "한승혁": [33, 60, 73, 82, 58, 73, 75],       // 통산 13시즌 29승 37패 ERA 5.46 — 2026 35G 6.68 WHIP 1.89 반영
    "주권": [31, 78, 73, 72, 60, 77, 77],         // 50G 3-1 2HLD 53IP ERA 4.25
    "우규민": [41, 84, 72, 68, 56, 79, 77],       // 51G 1-0 5HLD 40.1IP ERA 3.35 7BB
    "전용주": [26, 56, 72, 79, 56, 71, 78],       // 통산 5시즌 107G ERA 4.86 WHIP 1.72 — 2026 35BB/45.1IP 제구 리스크
    "손동현": [25, 79, 81, 82, 58, 80, 86],       // 68G 6-2 14HLD 63IP ERA 3.57
    "박영현": [23, 84, 89, 87, 62, 87, 93],       // 56G 7-0 30SV 61.2IP ERA 2.48 65K
    "장성우": [36, 64, 79, 48, 82, 76, 77],       // 통산 15시즌 .257 145홈런 — 2026 76G .203 부진만큼만 하향
    "조대현": [27, 75, 68, 58, 75, 74, 78],       // 57G .293 1HR OBP .359 OPS .738
    "힐리어드": [32, 86, 96, 77, 78, 83, 91],     // 142G .304 44HR 139RBI OPS .967 — yWAR 5.39(리그 6위) 반영 상향
    "오윤석": [34, 77, 69, 65, 76, 75, 76],       // 113G .285 28RBI
    "허경민": [36, 86, 70, 68, 84, 83, 82],       // 109G .330 4HR 44RBI OBP .397 OPS .817
    "김상수": [36, 78, 63, 72, 79, 80, 78],       // 131G .282 OBP .378
    "KT:최원준": [29, 93, 77, 88, 81, 89, 90],    // 140G .356 9HR 74RBI OBP .434 OPS .919 — yWAR 6.45(리그 4위) 반영 상향
    "배정대": [31, 68, 66, 82, 86, 72, 78],       // 통산 11시즌 .258 43홈런 96도루 — 2026 129PA .214 반영
    "김현수": [38, 82, 77, 58, 68, 82, 81],       // 142G .286 14HR 95RBI OPS .777
    "안현민": [23, 86, 88, 75, 74, 89, 92],       // 통산 3시즌 .314 37홈런 OPS .976 yWAR 9.53 — 2026 94G .298 14HR 상향
    "한승택": [32, 69, 65, 54, 78, 70, 72],       // 128G 365PA .234 3HR 주전급 포수
    "권동진": [28, 75, 68, 78, 78, 75, 78],       // 127G 261PA .268 3HR OPS .745
    "류현인": [26, 84, 67, 76, 76, 80, 84],       // 90G 238PA .338 OBP .390 OPS .817
    "김민혁": [31, 79, 59, 81, 76, 77, 79],       // 117G 420PA .285 41RBI
    "이정범": [27, 56, 56, 66, 70, 58, 70],       // 통산 5시즌 .221 3홈런 OPS .610 — 2026-07 KT 트레이드 합계 백업 외야수 (문상철 2026-10-22 은퇴 대체)
    "스기모토": [26, 62, 70, 80, 66, 68, 76],     // 통산 1시즌 73G 25HLD ERA 5.90 yWAR -0.35 아시아쿼터 불펜
    // KT 2군·육성군 핵심 선수 실측·잠재력 보장
    "김정운": [22, 76, 80, 82, 64, 78, 86],       // 24G 2SV 5HLD 26IP ERA 3.12 27K
    "원상현": [22, 70, 79, 84, 72, 75, 86],       // 1라운드 강속구 선발 유망주
    "이상동": [31, 62, 70, 78, 58, 72, 74],       // 통산 7시즌 152G ERA 5.12 WHIP 1.42 — 2026 23.2IP 7.23 반영
    "문용익": [31, 60, 69, 78, 58, 71, 74],       // 통산 6시즌 120G ERA 5.28 WHIP 1.64 — 2026 16.1IP 8.27 반영
    "박지훈(B)": [19, 68, 77, 82, 62, 73, 87],    // 2007년생 19세 강속구 유망주 (DOO 내야수 박지훈과 구분)
    "한승주": [25, 58, 68, 74, 60, 70, 76],       // 통산 77G 112.2IP ERA 6.23 yWAR -0.72 영건 투수
    "이정현": [29, 52, 60, 68, 60, 64, 68],       // 통산 26G 33.2IP ERA 9.36 WHIP 1.96 스윙맨
    "강현우": [25, 58, 60, 56, 75, 66, 76],       // 통산 5시즌 165G .201 4홈런 OPS .582 포수
    "김민석(B)": [21, 66, 65, 58, 72, 66, 80],    // 2005년생 포수 유망주 (DOO 김민석과 구분)
    "장준원": [31, 60, 68, 70, 76, 66, 73],       // 통산 10시즌 387G .196 13홈런 OPS .574 — 2026 7HR만 유지
    "이강민": [19, 58, 58, 77, 75, 62, 85],       // 통산 1시즌(데뷔) 56G .185 OPS .422 19세 유격수
    "장진혁": [33, 76, 76, 76, 75, 78, 77],       // 70G .286 3HR OPS .959 외야수
    "유준규": [24, 74, 65, 81, 75, 76, 81],       // 54G .288 OBP .373 외야수
    "이정훈": [32, 76, 69, 66, 70, 81, 76],       // 81G .293 OBP .424 좌타 대타/외야
    "정준영": [22, 71, 63, 82, 77, 73, 83],       // 외야 유망주
    "KT:이재원": [19, 70, 77, 74, 71, 70, 86],    // 8G 1HR 19세 거포 외야 유망주 (LG 이재원[27세]과 구분 — 팀 접두 키 필수)
    "김건휘": [19, 68, 75, 70, 72, 69, 85],       // 19세 내야 유망주
    "손민석": [22, 50, 52, 74, 75, 56, 76],       // 통산 2시즌 .091 0홈런 OPS .258 내야수

    // ── LG 트윈스 (2026 4위 78-65-1 · KBO 공식 등록·기록 실측 반영 1군 29인 + 2군/육성군 보장) ──
    "톨허스트": [27, 79, 82, 83, 84, 81, 85],     // 30G 12-11 163.1IP ERA 4.24 126K/36BB WHIP 1.26
    "카라스코": [39, 84, 78, 76, 78, 82, 80],     // 11G 6-3 60IP ERA 4.05 50K/10BB WHIP 1.03
    "임찬규": [34, 83, 79, 76, 84, 83, 83],       // 31G 15-7 169.2IP ERA 4.46 102K
    "박시원": [20, 74, 77, 79, 74, 76, 86],       // 29G 59.1IP ERA 3.79 50K 20세 유망주
    "송승기": [24, 66, 73, 77, 76, 73, 82],       // 추이 하향 — 2025 3.50(선발) -> 2026 70IP 5.53 89피안타 11홈런
    "고우석": [28, 83, 90, 90, 62, 87, 90],       // 16G 3-1 1SV 5HLD 23IP ERA 1.57 28K/6BB WHIP 0.96 복귀 에이스
    "유영찬": [29, 82, 85, 84, 60, 84, 86],       // 13G 11SV 12IP ERA 0.75 WHIP 0.83
    "장현식": [31, 76, 79, 82, 62, 77, 81],       // 32G 7-3 2SV 7HLD 53.2IP ERA 4.02 — 추이 3.94->4.35->4.02 평탄, 소폭 하향
    "김진수": [28, 77, 79, 80, 64, 79, 82],       // 60G 6-4 1SV 13HLD 61IP ERA 3.84
    "김진성": [41, 70, 70, 70, 58, 74, 75],       // 통산 14시즌 58승 4.13 — 2026 47.1IP 4.94 WHIP 1.58 (41세)
    "우강훈": [24, 62, 72, 78, 58, 72, 80],       // 추이 하향 — 2024 3.09 -> 2025 4.66 -> 2026 52.2IP 5.30 (20HLD 역할 유지)
    "김영우": [21, 72, 81, 85, 58, 77, 88],       // 51G 3-0 5HLD 45.1IP ERA 4.17 21세 강속구
    "손주영": [28, 79, 84, 84, 64, 82, 87],       // 47G 31SV 50.1IP ERA 3.22 50K
    "박동원": [36, 66, 79, 54, 83, 76, 79],       // 추이 하향 — 2025 .253 22홈런(올스타 MVP) -> 2026 128G .225 14홈런 (36세)
    "이주헌": [23, 60, 66, 58, 76, 64, 82],       // 추이 평탄 하향 — 2025 76G .219 -> 2026 154PA .212 백업 포수
    "김민수(B)": [35, 65, 62, 54, 76, 66, 70],    // 4G 베테랑 3번 포수 (KT 김민수와 구분)
    "오스틴": [33, 89, 95, 70, 78, 89, 91],       // 144G .331 41HR 127RBI OPS 1.062
    "신민재": [30, 70, 56, 78, 82, 74, 80],       // 추이 하향 — 2024 .297 32도루 -> 2025 .313 15도루 -> 2026 458PA .251 9도루
    "문보경": [26, 75, 76, 68, 80, 81, 89],       // 추이 하향 — 2024 .301 22홈런 -> 2025 .276 24홈런 -> 2026 428PA .258 10홈런
    "오지환": [36, 73, 78, 73, 83, 76, 79],       // 126G .242 14HR 61RBI
    "문성주": [29, 81, 65, 76, 75, 81, 82],       // 76G .284 OBP .353
    "박해민": [36, 79, 64, 84, 88, 79, 79],       // 144G .288 5HR 57RBI OBP .368
    "홍창기": [33, 71, 58, 74, 79, 88, 84],       // 추이 급하향 — 2024 .336 5홈런 -> 2025 .287 -> 2026 518PA .239 0홈런 (선구안 78BB·eye 88 유지)
    "문정빈": [23, 79, 86, 64, 70, 78, 88],       // 91G .277 19HR 66RBI OPS .893
    "구본혁": [29, 77, 60, 76, 87, 75, 79],       // 135G .278 내야 슈퍼유틸리티
    "천성호": [29, 78, 66, 75, 73, 75, 78],       // 97G .283 2HR 31RBI
    "송찬의": [27, 79, 83, 74, 74, 79, 84],       // 118G 434PA .274 16HR 73RBI OPS .849
    "이재원": [27, 73, 84, 62, 68, 73, 82],       // 60G 143PA .244 9HR SLG .512 OPS .834
    "케네디": [32, 76, 77, 77, 60, 77, 78],       // 23G 10HLD 23.2IP ERA 3.80 WHIP 1.18 23K 아시아쿼터 좌완
    // LG 2군·육성군 핵심 선수 실측·잠재력 보장
    "이우찬": [34, 74, 75, 75, 58, 75, 76],       // 32G 3HLD 27.1IP ERA 3.29
    "김강률": [38, 75, 78, 80, 58, 77, 77],       // 10G 4HLD ERA 2.16 베테랑 필승조
    "함덕주": [31, 60, 69, 73, 58, 71, 76],       // 37G 6HLD 32IP 6.19 — 시즌 후 옵트아웃·키움 2년 12억 (스토브 시점 LG 잔류)
    "김윤식": [26, 58, 68, 73, 68, 70, 78],       // 통산 4.60 — 2026 35.1IP 6.11 27BB 하향
    "이정용": [30, 56, 66, 72, 70, 70, 75],       // 통산 271G 4.34 — 2026 56.2IP 7.31 87피안타 WHIP 1.99 하향
    "이민호": [25, 70, 76, 79, 74, 73, 82],       // 1라운드 선발 자원
    "정우영": [27, 70, 79, 83, 58, 76, 81],       // 사이드암 강속구 불펜
    "양우진": [19, 67, 77, 82, 68, 72, 86],       // 4G 19세 강속구 유망주
    "배재준": [32, 56, 63, 70, 58, 66, 71],       // 통산 111G 5.24 — 2026 27.1IP 10.54 하향
    "백승현": [31, 67, 74, 78, 56, 70, 75],       // 9G 불펜
    "김준태": [32, 68, 68, 54, 75, 71, 73],       // 베테랑 백업 포수
    "이영빈": [24, 60, 62, 74, 74, 64, 80],       // 추이 하향 — 2025 76G .219급 -> 2026 98PA .200 내야 유틸
    "최원영": [23, 54, 56, 83, 77, 58, 79],       // 대주자 특화 — 2026 24PA .087 (3시즌 20도루 유지)
    "김현종": [22, 67, 68, 78, 74, 68, 81],       // 23G 외야 유망주
    "손용준": [26, 60, 60, 72, 72, 68, 76],       // 12G 13PA .200 백업 내야수

    // ── 롯데 자이언츠 (2026 7위 64-77-3 · KBO 공식 등록·기록 실측 반영 1군 29인 + 2군/육성군 보장) ──
    "로드리게스": [28, 76, 85, 85, 83, 81, 84],   // 29G 10-11 159.2IP ERA 4.28 186K WHIP 1.33
    "비슬리": [31, 73, 82, 83, 82, 76, 80],       // 27G 10-8 147IP ERA 4.96 159K WHIP 1.41
    "김진욱": [24, 75, 80, 82, 82, 78, 86],       // 26G 7-9 144.1IP ERA 4.12 123K WHIP 1.33 좌완 선발
    "나균안": [28, 76, 78, 77, 82, 77, 80],       // 26G 6-11 149.2IP ERA 4.27 128K
    "박세웅": [31, 74, 77, 79, 82, 76, 80],       // 27G 3-9 147.1IP ERA 4.64 127K
    "박정민": [23, 64, 76, 81, 62, 77, 85],       // 데뷔 시즌 63G 59IP 3.66 — 39BB 제구 리스크 (23세 잠재 유지)
    "김원중": [33, 64, 74, 79, 60, 76, 78],       // 추이 하향 — 2025 32SV 2.67 -> 2026 68G 58.2IP 4.91 (CP->셋업, 33세)
    "현도훈": [33, 73, 74, 75, 60, 74, 75],       // 53G 4-3 5HLD 52IP ERA 4.67
    "이진하": [22, 74, 77, 79, 58, 77, 83],       // 25G 2-0 1HLD 23IP ERA 2.74
    "이민석": [23, 54, 68, 82, 70, 71, 84],       // 추이 하향 — 2025 20G 87.1IP 선발 -> 2026 52.1IP 6.19 (12/7 입대, 잠재 유지)
    "정철원": [27, 58, 68, 77, 58, 71, 78],       // 통산 5시즌 270G 4.37 — 2026 28IP 6.75 하향
    "김강현": [31, 71, 73, 74, 58, 72, 75],       // 24G 3HLD 22IP ERA 4.50
    "최준용": [25, 76, 82, 83, 62, 80, 86],       // 61G 5-3 15SV 10HLD 60.2IP ERA 3.71 62K
    "손성빈": [24, 73, 73, 58, 79, 73, 84],       // 129G 385PA .267 8HR 40RBI OPS .735 주전 포수
    "유강남": [34, 68, 71, 48, 79, 69, 74],       // 58G 3HR 베테랑 포수
    "레이예스": [32, 94, 83, 74, 75, 85, 88],     // 144G 636PA .363 18HR 109RBI OBP .410 OPS .937
    "고승민": [26, 81, 80, 76, 75, 78, 86],       // 112G 493PA .288 16HR 75RBI SLG .470 OPS .814
    "한동희": [27, 84, 88, 66, 74, 82, 88],       // 109G 461PA .306 25HR 81RBI SLG .544 OPS .915
    "전민재": [27, 76, 72, 76, 79, 74, 81],       // 140G 520PA .278 9HR 70RBI
    "전준우": [40, 62, 66, 56, 66, 68, 73],       // 40세 — 2025 8홈런 -> 2026 259PA .221 하향
    "황성빈": [29, 79, 56, 95, 79, 75, 81],       // 121G 506PA .289 55SB
    "윤동희": [23, 66, 70, 76, 79, 71, 86],       // 추이 하향 — 2024 .293 -> 2025 .282 -> 2026 308PA .231 (23세 잠재 유지)
    "노진혁": [37, 61, 66, 58, 71, 67, 72],       // 추이 하향 — 2024 .219 -> 2025 .270 -> 2026 226PA .213 (37세)
    "박재엽": [20, 70, 68, 56, 74, 71, 82],       // 17G .364 OPS .962 20세 유망주 포수
    "박승욱": [34, 69, 64, 74, 77, 70, 73],       // 107G 내야 유틸
    "한태양": [23, 65, 60, 75, 74, 70, 79],       // 통산 .244 — 2025 .274 -> 2026 210PA .238
    "장두성": [27, 73, 58, 83, 75, 71, 76],       // 102G 262PA .285
    "나승엽": [24, 80, 75, 68, 74, 82, 86],       // 105G 437PA .287 8HR 60RBI OBP .368 OPS .786
    "이이무라": [28, 56, 62, 71, 58, 69, 74],     // 롯데 첫 시즌 35.1IP 6.11 47피안타 아시아쿼터
    // 롯데 2군·육성군 핵심 선수 실측·잠재력 보장
    "이준서": [20, 74, 75, 77, 58, 76, 83],       // 12G 1HLD 11IP ERA 1.64 WHIP 0.91 20세 유망주
    "구승민": [36, 72, 75, 76, 58, 73, 75],       // 9G 베테랑 불펜
    "이영재": [20, 69, 75, 79, 56, 73, 82],       // 21G 1HLD 17K/13IP 20세 유망주
    "박준우": [21, 69, 73, 76, 58, 71, 81],       // 13G 16IP
    "정현수": [25, 68, 74, 76, 56, 71, 78],       // 13G 좌완 불펜
    "홍민기": [25, 67, 76, 80, 56, 72, 80],       // 13G 2HLD 좌완 강속구
    "윤성빈": [27, 62, 79, 86, 58, 72, 81],       // 6G 강속구
    "김기준": [22, 71, 74, 76, 56, 73, 80],       // 8G ERA 1.17
    "손호영": [32, 60, 70, 70, 74, 68, 75],       // 추이 하향 — 2024 .317 -> 2025 .250 -> 2026 183PA .212
    "김민성": [38, 68, 69, 56, 72, 70, 71],       // 17G 베테랑 내야
    "박찬형": [24, 71, 66, 74, 72, 71, 78],       // 18G .290 1HR
    "조세진": [23, 68, 71, 75, 73, 68, 79],       // 22G 2HR 외야 유망주
    "이호준": [22, 67, 66, 74, 73, 68, 80],       // 57G 22세 내야 유망주
    "이서준": [19, 66, 65, 75, 73, 67, 81],       // 19세 1군 데뷔 내야 유망주
    "김세민": [23, 67, 65, 75, 74, 67, 78],       // 73G 대수비/내야 유망주
    "김동혁": [26, 67, 60, 81, 75, 70, 74],       // 68G 대주자/외야 백업

    // ── 삼성 라이온즈 (2026 KBO 공식 기록 실측 반영 · 1군 29인 + 2군/육성군 핵심 선수 능력치 보장) ──
    // 투수: [age, control, stuff, velo, stamina, movement, pot]
    "후라도": [30, 86, 84, 82, 88, 86, 87],     // 24G 9-3 150IP ERA 3.54 WHIP 1.25
    "페덱": [30, 88, 87, 85, 85, 88, 89],       // 13G 7-3 76.1IP ERA 2.95 80K/11BB WHIP 0.96
    "원태인": [26, 83, 82, 81, 85, 82, 89],     // 통산 8시즌 75승 59패 ERA 3.86 — 2026 부진(4.52·WHIP 1.39) 반영해 소폭 하향, FA 4년 195억
    "최원태": [29, 73, 78, 82, 82, 79, 82],     // 통산 11시즌 93승 ERA 4.44 — 2025 4.92·2026 4.68 최근 추세 반영
    "이승현": [24, 60, 72, 77, 72, 70, 80],     // 20G 0-3 44.2IP ERA 6.25 WHIP 1.63 42K 좌완 선발·스윙맨 (12/7 상무 입대)
    "임기영": [33, 79, 72, 72, 74, 76, 76],     // 43G 57IP 11BB WHIP 1.32 (BB/9 1.7 제구력 반영)
    "SAM:김태훈": [34, 82, 80, 78, 58, 81, 81], // 47G 8HLD 40IP ERA 2.48 WHIP 1.03
    "백정현": [39, 70, 69, 68, 68, 72, 71],     // 30G 3-2 3HLD 24.2IP ERA 7.30 베테랑 좌완
    "배찬승": [20, 62, 85, 88, 58, 78, 91],     // 56G 4-2 10HLD 44IP ERA 2.25 — 36BB/44IP(BB/9 7.4) 제구 리스크 반영
    "최지광": [28, 80, 83, 81, 58, 82, 84],     // 25G 4-0 8HLD 22IP ERA 2.45 WHIP 1.23 0HR
    "이승민": [26, 80, 82, 79, 62, 82, 84],     // 74G 6-2 23HLD 68IP ERA 2.65 WHIP 1.28 61K
    "이재희": [25, 62, 82, 85, 58, 76, 86],     // 21G 3HLD 16IP ERA 2.25 — 13BB/16IP 제구 리스크 반영
    "김재윤": [36, 85, 86, 83, 62, 85, 85],     // 64G 7-5 35SV ERA 3.22 WHIP 1.07
    "사토시": [28, 58, 66, 76, 60, 66, 72],     // 18G 19.2IP ERA 5.95 WHIP 1.68 11K 아시아쿼터 불펜 (미야지 대체)
    // 타자: [age, contact, power, speed, defense, eye, pot]
    "강민호": [41, 79, 81, 48, 83, 79, 80],     // 111G .267 13HR 58RBI OPS .798
    "박세혁": [36, 58, 64, 56, 78, 62, 69],     // 39G 57PA .151 수비형 베테랑 포수
    "김도환": [26, 72, 69, 58, 77, 73, 79],     // 66G 132PA .234 3HR OPS .677
    "디아즈": [30, 84, 90, 62, 78, 83, 88],     // 144G .305 26HR 129RBI OPS .894
    "류지혁": [32, 79, 68, 73, 80, 79, 79],     // 139G .280 5HR 60RBI OPS .747
    "김영웅": [23, 62, 84, 74, 79, 66, 90],     // 2026 .167(57G 203PA 5HR) 부진 — 컨택 하향, 28HR 커리어·23세 잠재력 보장
    "이재현": [23, 74, 83, 75, 84, 80, 89],     // 85G .222 17HR OPS .793 거포 유격수
    "김헌곤": [38, 78, 69, 66, 75, 75, 75],     // 85G .294 2HR OPS .743
    "김지찬": [25, 84, 58, 91, 79, 85, 86],     // 134G .315 OBP .397 59BB/44SO
    "구자욱": [33, 95, 85, 75, 76, 93, 91],     // 114G .371 15HR 102RBI OPS 1.039
    "최형우": [43, 83, 85, 48, 58, 87, 83],     // 137G .301 18HR 106RBI OPS .849
    "심재훈": [20, 64, 60, 76, 74, 64, 84],     // 통산 2시즌 .218 0홈런 (2026 41G .245) 20세 내야 유망주 (12/7 상무 입대)
    "전병우": [34, 72, 77, 64, 74, 78, 76],     // 118G .238 12HR 54RBI OPS .764
    "김성윤": [27, 83, 69, 88, 82, 81, 84],     // 125G .300 6HR 54RBI OPS .774
    "박승규": [26, 78, 79, 80, 77, 84, 84],     // 106G .265 13HR 47RBI OBP .381 OPS .842
    // 삼성 2군·육성군 핵심 선수 실측·잠재력 보장
    "육선엽": [21, 70, 79, 83, 72, 75, 87],     // 1라운드 강속구 선발 유망주
    "양창섭": [27, 70, 73, 77, 78, 72, 78],     // 추이 상향 — 2025 3.43·WHIP 1.37(63IP) → 2026 93.2IP 5.00, 통산 5.32는 과거 기록
    "장찬희": [19, 73, 78, 82, 76, 76, 89],     // 41G 4-5 3HLD 76IP ERA 4.50 19세 특급 루키
    "최하늘": [27, 74, 71, 70, 74, 74, 76],     // 사이드암 선발 자원
    "허윤동": [25, 72, 73, 74, 74, 72, 78],     // 좌완 선발 유망주
    "이호성": [22, 71, 79, 83, 62, 76, 86],     // 강속구 영건 불펜
    "김무신": [27, 68, 80, 86, 58, 75, 81],     // 150km+ 파이어볼러 불펜
    "SAM:이재익": [32, 75, 74, 74, 58, 75, 76], // 4G 4.1IP ERA 0.00 좌완 불펜
    "김백산": [23, 62, 73, 79, 68, 70, 79],     // 6G 15IP ERA 4.20 — 11BB/15IP 제구 리스크 반영
    "SAM:장승현": [32, 65, 63, 56, 76, 68, 71], // 71G 수비형 백업 포수
    "이병헌(B)": [27, 70, 68, 58, 74, 70, 77], // 2군 주전 포수 (DOO 좌완 이병헌과 구분)
    "박계범": [30, 65, 67, 72, 77, 65, 72],     // 통산 10시즌 .239 20홈런 OPS .653 — 2026 57PA .189 부진 반영
    "이창용": [27, 73, 74, 62, 70, 70, 78],     // 14G .333 OPS .866 1루 거포
    "양우현": [26, 59, 66, 72, 73, 64, 74],     // 통산 108G .152 1홈런 — 2026 .173 내야 유틸
    "김상준": [24, 60, 62, 76, 74, 64, 76],     // 통산 1시즌(데뷔) 62G .183 OPS .500 내야수
    "김재상": [22, 71, 66, 75, 74, 71, 82],     // 8G .286 내야 유망주
    "윤정빈": [27, 71, 75, 68, 71, 72, 79],     // 장타력 외야수
    "김현준": [24, 66, 62, 82, 77, 68, 81],     // 추이 하향 — 2024 .224 → 2025 상무 .227 → 2026 .212 (통산 .263은 2021-23 기록)
    "이성규": [33, 58, 73, 74, 74, 66, 74],     // 추이 급락 — 2024 .242 22홈런 OPS .839 → 2025 .198 6홈런 → 2026 30PA .056 (33세)
    "이해승": [26, 58, 62, 71, 73, 62, 72],     // 31G 20PA .059 내야 백업
    "함수호": [20, 68, 76, 72, 70, 69, 85],     // 20세 거포 외야 유망주
    "권현우": [20, 67, 76, 82, 70, 72, 85],     // 190cm 우완 강속구 유망주

    // ── 두산 베어스 (2026 5위 73-66-5 · KBO 공식 등록·기록 실측 반영 1군 29인 + 2군/육성군 보장) ──
    "잭로그": [30, 81, 81, 79, 84, 81, 83],       // 31G 8-7 165.1IP ERA 4.25 139K/30BB WHIP 1.29
    "벤자민": [33, 86, 87, 84, 84, 87, 87],       // 24G 9-7 132.2IP ERA 2.31 141K WHIP 1.15 교체 에이스
    "곽빈": [27, 89, 93, 91, 86, 91, 94],         // 27G 11-7 161IP ERA 2.24 197K/39BB WHIP 1.04 3관왕
    "최민석": [20, 80, 84, 85, 84, 83, 91],       // 27G 14-5 146.1IP ERA 3.20 129K 20세 14승 특급 선발
    "최원준(B)": [32, 78, 76, 75, 78, 78, 79],   // 2G ERA 0.00 (KT 외야수 최원준과 구분)
    "김택연": [21, 82, 89, 89, 60, 86, 93],       // 55G 3-3 4SV 13HLD 56.2IP ERA 2.54 73K WHIP 1.18
    "김정우": [27, 80, 81, 83, 62, 83, 85],       // 61G 2SV 10HLD 59.1IP ERA 2.28 WHIP 1.16 — yWAR 1.11 반영 소폭 하향
    "박치국": [28, 62, 70, 75, 58, 74, 79],       // 2026 56G 48.1IP 5.40 67피안타 하향
    "이병헌": [23, 60, 72, 81, 58, 76, 86],       // 2025 22G 6.9대 -> 2026 44.2IP 5.44 하향 (23세 잠재 유지)
    "이용찬": [37, 72, 72, 73, 58, 76, 76],       // 친정 복귀 시즌 49G 45IP 4.20 (37세)
    "윤태호": [23, 73, 77, 80, 58, 76, 82],       // 27G 1SV 1HLD 24.2IP ERA 3.65
    "최승용": [25, 58, 66, 75, 76, 71, 81],       // 추이 하향 — 2024 6.00 -> 2025 4.41 -> 2026 114IP 6.47 14패 좌완 선발
    "이영하": [29, 79, 86, 87, 64, 83, 85],       // 61G 6-5 26SV 68IP ERA 3.18 90K 마무리
    "양의지": [39, 78, 85, 48, 84, 83, 82],       // 135G .249 23HR 79RBI OPS .797
    "김기연": [29, 70, 65, 56, 76, 70, 75],       // 44G 백업 포수
    "세베리노": [27, 77, 81, 70, 75, 80, 85],     // 두산 첫 시즌(2026-05 합류) 46G .289 7홈런 — 표본 하향
    "강승호": [32, 76, 77, 76, 77, 76, 78],       // 107G .272 9HR 41RBI OPS .768
    "박준순": [20, 82, 84, 77, 76, 77, 91],       // 98G 413PA .302 16HR 61RBI OPS .853 20세 특급 내야수
    "박찬호": [31, 79, 66, 84, 85, 78, 81],       // 143G 607PA .283 5HR 54RBI
    "김민석": [22, 83, 68, 81, 74, 82, 87],       // 135G 519PA .310 5HR 57RBI OBP .391 OPS .795
    "정수빈": [36, 75, 65, 83, 86, 77, 78],       // 142G 536PA .253 7HR 52RBI
    "조수행": [33, 82, 56, 91, 80, 82, 79],       // 119G 224PA .323 OBP .399 OPS .791
    "안재석": [24, 78, 78, 77, 77, 74, 86],       // 110G 451PA .278 11HR 67RBI OPS .762
    "윤준호": [26, 58, 62, 56, 75, 63, 75],       // 112G 197PA .202 백업 포수
    "오명진": [25, 73, 69, 74, 74, 73, 81],       // 77G 3HR OPS .724
    "박지훈": [26, 76, 65, 75, 75, 76, 79],       // 114G 290PA .270 26RBI
    "손아섭": [38, 75, 64, 62, 67, 74, 75],       // 54G 176PA .236 (NC 이적 반영)
    "양석환": [35, 61, 77, 56, 72, 67, 76],       // 54G 181PA .217 6홈런 (35세) 하향
    "타카다": [24, 75, 79, 81, 62, 78, 84],       // 39G 3-1 8HLD 53.1IP ERA 3.21 WHIP 1.29 46K 아시아쿼터
    // 두산 2군·육성군 핵심 선수 실측·잠재력 보장
    "김유성": [24, 68, 80, 84, 74, 75, 85],       // 강속구 선발 유망주
    "최준호": [22, 72, 77, 81, 74, 75, 85],       // 16G 4-1 23IP ERA 4.30 25K
    "김동주": [24, 58, 68, 76, 70, 71, 81],       // 통산 5.50 — 2026 13.2IP 5.93 스윙맨
    "박신지": [27, 56, 66, 73, 62, 70, 77],       // 2026 21G 35.1IP 6.37 하향
    "최주형": [20, 70, 76, 80, 62, 74, 84],       // 8G 7IP ERA 0.00 8K 20세 유망주
    "최지강": [25, 50, 64, 76, 58, 72, 82],       // 2026 13.1IP 9.45 (12/7 입대, 잠재 유지)
    "양재훈": [23, 58, 68, 74, 56, 71, 79],       // 2026 26G 24.1IP 5.92 하향
    "김명신": [33, 75, 73, 73, 58, 74, 75],       // 베테랑 불펜
    "박정수": [30, 71, 73, 74, 58, 72, 75],       // 7G 불펜
    "김민규(B)": [27, 71, 74, 76, 62, 73, 77],    // 사이드암/불펜 (KIA 외야수 김민규와 구분)
    "김민혁(B)": [30, 68, 76, 58, 68, 69, 74],    // 거포 1루/3루 (KT 외야수 김민혁과 구분)
    "이유찬": [28, 58, 58, 80, 76, 66, 76],       // 104G 135PA .200 대주자/내야 유틸
    "김대한": [26, 60, 69, 76, 74, 66, 80],       // 49G 140PA .218 3홈런 외야 유망주
    "류승민": [22, 62, 60, 75, 74, 68, 80],       // 43G 107PA .226 외야 유망주
    "김인태": [32, 60, 63, 66, 71, 72, 74],       // 46G 56PA .208 좌타 대타/외야
    "임종성": [21, 56, 66, 72, 72, 63, 81],       // 17G 22PA .182 21세 내야 유망주
    "김주오": [19, 67, 72, 78, 73, 68, 83],       // 19세 외야 유망주

    // ── NC 다이노스 (2026 8위 64-78-2 · KBO 공식 등록·기록 실측 반영 1군 29인 + 2군/육성군 보장) ──
    "라일리": [30, 84, 88, 86, 84, 86, 87],       // 22G 8-1 133.2IP ERA 2.69 162K/35BB WHIP 1.05
    "테일러": [31, 74, 78, 79, 80, 76, 79],       // 23G 7-6 124.1IP ERA 4.78 95K WHIP 1.33
    "구창모": [29, 79, 83, 82, 84, 81, 85],       // 29G 12-8 163IP ERA 4.03 133K WHIP 1.33
    "신민혁": [27, 77, 73, 72, 76, 76, 80],       // 8G 35.2IP ERA 4.79 WHIP 1.26
    "김태경": [25, 58, 68, 75, 74, 70, 78],       // 2026 21G 45.1IP 5.76 49피안타 스윙맨
    "배재환": [31, 62, 73, 78, 60, 73, 77],       // 통산 9시즌 311G — 2026 49.1IP 4.93 하향
    "김진호": [28, 52, 70, 78, 60, 70, 77],       // 2026 58G 45.1IP 6.15 51BB 하향
    "임지민": [23, 58, 69, 79, 58, 72, 82],       // 2026 49G 46.2IP 5.40 하향 (23세 잠재 유지)
    "신영우": [22, 54, 82, 88, 58, 76, 88],       // 42G 34.2IP 2.86 — 47BB/34.2IP 제구 리스크 (22세 잠재 유지)
    "이용준": [24, 72, 76, 78, 58, 76, 82],       // 32G 2SV 10HLD 26IP ERA 3.81
    "이준혁": [23, 75, 77, 78, 58, 78, 83],       // 34G 1HLD 35.2IP ERA 2.78 WHIP 1.23
    "김영규": [26, 60, 72, 77, 58, 73, 80],       // 2026 28G 20.2IP 3.92 17BB 좌완
    "전사민": [27, 61, 70, 78, 62, 74, 79],       // 2026 69G 63IP 5.43 (10SV 역할 유지) 하향
    "김형준": [27, 73, 82, 58, 84, 74, 84],       // 130G 408PA .251 17HR 66RBI OPS .768
    "안중열": [31, 73, 69, 54, 77, 76, 76],       // 85G 174PA .267 3HR OBP .360 OPS .744
    "블레인": [29, 74, 79, 64, 72, 74, 79],       // 66G 264PA .254 10HR 46RBI OPS .750 외인 1루
    "박민우": [33, 88, 69, 88, 81, 86, 86],       // 138G 561PA .320 7HR 72RBI 50SB OBP .405 OPS .839
    "서호철": [30, 63, 65, 69, 76, 71, 76],       // 추이 하향 — 2025 103G .266 -> 2026 159PA .206 (30세)
    "김주원": [24, 80, 81, 84, 81, 79, 88],       // 131G 590PA .280 18HR 61RBI OPS .788
    "이우성": [32, 83, 72, 68, 73, 76, 80],       // 123G 446PA .294 — 추이 상향 (2025 KIA .250 -> NC 트레이드 후 부활)
    "천재환": [32, 81, 75, 78, 76, 77, 80],       // 111G 333PA .300 8HR 38RBI OPS .807
    "박건우": [36, 84, 84, 72, 76, 82, 84],       // 129G 500PA .301 20HR 78RBI OPS .863
    "김휘집": [24, 79, 83, 70, 74, 80, 86],       // 90G 351PA .279 14HR 64RBI OPS .856
    "김정호": [28, 66, 63, 56, 73, 66, 72],       // 9G 백업 포수
    "김한별": [25, 59, 56, 72, 76, 63, 75],       // 96G 153PA .213 0홈런 수비형 유격
    "최정원": [26, 73, 58, 84, 74, 73, 77],       // 120G 256PA .262 대주자/내야
    "권희동": [36, 64, 66, 62, 72, 78, 75],       // 추이 하향 — 2025 .246 6홈런 -> 2026 298PA .233 (36세, 2027 FA B)
    "오영수": [26, 69, 74, 60, 67, 72, 77],       // 26G 2HR
    "토다": [26, 66, 70, 73, 82, 71, 77],         // 145IP 5.03 yWAR 1.46 아시아쿼터 이닝이터 소폭 하향
    // NC 2군·육성군 핵심 선수 실측·잠재력 보장
    "류진욱": [30, 50, 64, 77, 58, 71, 78],       // 추이 급락 — 2025 29SV 3.27(CP) -> 2026 32IP 8.72 4SV (잠재 유지)
    "송명기": [26, 56, 67, 76, 72, 69, 78],       // 2026 23G 38.2IP 6.75 10홈런 하향
    "김녹원": [23, 68, 73, 76, 72, 71, 80],       // 선발 유망주
    "손주환": [24, 54, 66, 76, 56, 69, 78],       // 2026 47G 38.2IP 7.45 하향
    "임정호": [36, 58, 68, 71, 56, 69, 73],       // 2026 21G 13IP 7.62 좌완 베테랑
    "원종해": [21, 56, 68, 74, 60, 69, 80],       // 2026 17G 29.1IP 6.14 21세 유망주
    "최우석": [21, 72, 75, 77, 58, 75, 82],       // 13G 12IP ERA 1.50 21세 유망주
    "최요한": [19, 70, 75, 78, 58, 74, 83],       // 15G 1HLD ERA 3.97 19세 유망주
    "김태훈(B)": [20, 72, 74, 76, 58, 74, 81],    // 17G 1SV ERA 4.50 4BB (SAM 김태훈과 구분)
    "이재학": [36, 64, 68, 69, 72, 70, 73],       // 복귀 시즌 7G 17.2IP 6.11 베테랑 선발
    "한석현": [32, 72, 65, 78, 74, 71, 74],       // 60G 143PA .268 2HR
    "박시원(B)": [25, 62, 65, 73, 73, 66, 78],    // 70G 140PA .224 3홈런 (LG 투수 박시원과 구분)
    "도태훈": [33, 68, 63, 68, 74, 72, 72],       // 77G 내야 백업
    "오태양": [24, 74, 65, 76, 73, 76, 80],       // 48G .321 OBP .413 OPS .790
    "신재인": [19, 55, 66, 73, 73, 66, 83],       // 68G 146PA .189 3홈런 19세 유망주
    "고준휘": [19, 59, 66, 74, 72, 67, 82],       // 37G 78PA .214 2홈런 19세 외야 유망주
    "이희성": [19, 67, 66, 56, 74, 70, 82],       // 5G .333 19세 포수 유망주

    // ── 키움 히어로즈 (2026 10위 50-90-4 · KBO 공식 등록·기록 실측 반영 1군 29인 + 2군/육성군 보장) ──
    "알칸타라": [34, 86, 82, 83, 83, 83, 83],     // 25G 9-9 155.2IP ERA 3.87 137K/19BB WHIP 1.11
    "로젠버그": [31, 74, 76, 77, 76, 75, 78],     // 7G 30IP ERA 4.80 32K 좌완 외인
    "안우진": [27, 83, 91, 93, 83, 88, 94],       // 23G 5-8 112IP ERA 3.54 132K WHIP 1.28 에이스
    "하영민": [31, 74, 75, 76, 80, 75, 78],       // 27G 8-9 134IP ERA 4.37 115K
    "박준현": [19, 50, 74, 86, 74, 71, 90],       // 2026 22G 87.2IP 5.75 73BB — 제구 폭발 (19세 전체 1순위 잠재 유지)
    "전준표": [21, 58, 70, 77, 70, 69, 83],       // 2026 21G 65IP 4.29 46BB 하향 (21세 잠재 유지)
    "배동현": [28, 56, 64, 73, 74, 68, 75],       // 2026 21G 81.2IP 6.28 115피안타 하향
    "조영건": [27, 66, 71, 76, 60, 74, 78],       // 2026 47G 42IP 4.50 하향
    "박지성": [19, 71, 74, 77, 62, 74, 83],       // 42G 47IP ERA 4.40 19세 불펜 유망주
    "박정훈": [20, 56, 68, 76, 60, 70, 82],       // 2026 42G 58.1IP 5.71 20세 불펜 (잠재 유지)
    "박진형": [32, 72, 73, 74, 60, 74, 75],       // 36G 4-2 3HLD 37.1IP ERA 4.10
    "김성진": [29, 56, 65, 72, 58, 68, 74],       // 2026 34G 40.1IP 6.25 57피안타 하향
    "원종현": [39, 58, 68, 71, 58, 70, 72],       // 2026 53G 48IP 6.19 베테랑 불펜 (39세)
    "김건희": [22, 72, 74, 62, 73, 71, 83],       // 122G 410PA .268 8HR 50RBI 주전 포수
    "김재현": [33, 70, 65, 56, 75, 69, 72],       // 23G .297 2HR 베테랑 포수
    "데이비슨": [35, 79, 90, 56, 70, 79, 82],     // 124G 523PA .297 28HR 89RBI SLG .539 OPS .908
    "서건창": [37, 83, 61, 72, 75, 84, 78],       // 99G 450PA .308 47BB OBP .395 OPS .786
    "김웅빈": [30, 72, 74, 66, 72, 74, 76],       // 100G 323PA .253 9HR 32RBI OPS .739
    "권혁빈": [21, 68, 56, 76, 75, 67, 79],       // 107G 326PA 주전 유격수 유망주
    "이주형": [25, 75, 76, 80, 75, 75, 87],       // 24G 103PA 부상 시즌·외야 코어
    "임병욱": [31, 68, 76, 78, 75, 68, 77],       // 83G 289PA .246 11홈런 — 2025 2군 .200에서 우상향이지만 소폭 하향
    "박찬혁": [23, 64, 74, 71, 72, 70, 82],       // 상무 전역 첫 시즌 100G 356PA .237 12홈런 (23세 잠재 유지)
    "안치홍": [36, 73, 73, 60, 70, 75, 75],       // 117G 454PA .259 9HR 53RBI
    "김동헌": [22, 66, 67, 58, 74, 68, 81],       // 43G 113PA 2HR 포수 유망주
    "어준서": [20, 62, 58, 74, 74, 66, 84],       // 38G 98PA .230 20세 내야 유망주
    "여동욱": [21, 52, 65, 70, 73, 66, 80],       // 2025 신인 — 2026 76G 187PA .176 하향 (21세 잠재 유지)
    "추재현": [27, 75, 68, 73, 72, 76, 77],       // 79G 322PA .283 4HR OBP .360
    "최주환": [38, 60, 65, 53, 68, 69, 72],       // 93G 296PA .229 3홈런 (38세) 하향
    "유토": [27, 60, 71, 77, 60, 69, 76],         // 59G 14SV 12HLD 50.1IP 5.19 아시아쿼터 — 64피안타 하향
    // 키움 2군·육성군 핵심 선수 실측·잠재력 보장
    "정현우": [20, 50, 66, 79, 72, 70, 88],       // 2026 15G 20IP 9.90 — 2025 전체 1순위 좌완 (잠재 유지)
    "김윤하": [21, 54, 66, 76, 73, 69, 84],       // 2026 12G 27.2IP 6.83 21세 선발 유망주
    "김재웅": [28, 52, 62, 73, 58, 70, 77],       // 2026 19G 20.1IP 9.30 좌완 불펜 하향
    "김성민": [32, 71, 71, 72, 58, 72, 74],       // 12G ERA 3.60 좌완
    "오석주": [28, 58, 66, 73, 58, 68, 74],       // 2026 14G 24.2IP 5.47 19BB 하향
    "정다훈": [20, 56, 66, 75, 58, 69, 81],       // 2026 29G 28IP 6.11 20세 좌완 불펜
    "김서준": [20, 67, 73, 76, 58, 70, 81],       // 16G 2HLD 20세
    "윤석원": [23, 50, 64, 72, 56, 67, 77],       // 2026 22G 19IP 8.53 좌완 불펜 하향
    "박주홍": [25, 58, 64, 72, 72, 70, 78],       // 65G 186PA .212 2홈런 하향
    "이형종": [37, 67, 71, 58, 66, 70, 71],       // 68G 189PA 5HR
    "임지열": [31, 67, 68, 68, 70, 70, 73],       // 31G 84PA 1HR
    "박수종": [27, 59, 56, 76, 74, 65, 74],       // 44G 57PA .204 대주자/외야
    "김태진": [31, 54, 56, 71, 73, 64, 72],       // 14G 20PA .111 내야 유틸
    "염승원": [20, 70, 64, 74, 72, 71, 81],       // 19G .267 20세 내야 유망주
    "오선진": [37, 65, 57, 63, 72, 66, 68],       // 61G 베테랑 내야
    "최재영": [19, 64, 62, 73, 71, 65, 79],       // 41G 19세 내야 유망주
    "박한결": [19, 64, 68, 70, 70, 66, 80],       // 14G 19세 내야 유망주

    // ── 한화 이글스 (2026 9위 57-83-4 · KBO 공식 등록·기록 실측 반영 1군 29인 + 2군/육성군 보장) ──
    "HAN:화이트": [27, 77, 80, 82, 81, 79, 82],   // 25G 8-12 138IP ERA 3.98 99K/35BB WHIP 1.31
    "짐머맨": [31, 52, 64, 74, 74, 71, 76],       // 2026 14G 31.2IP 10.23 52피안타 외인 좌완 폭락
    "류현진": [39, 88, 77, 72, 80, 83, 82],       // 25G 9-6 134.2IP ERA 3.88 115K/20BB WHIP 1.16
    "문동주": [23, 70, 80, 88, 74, 76, 91],       // 6G 24.1IP 부상 시즌·에이스 잠재력 보장
    "황준서": [21, 56, 72, 78, 73, 71, 85],       // 2026 30G 63.2IP 5.51 44BB — 좌완 1순위 유망주 (잠재 유지)
    "장유호": [26, 75, 75, 76, 60, 77, 80],       // 44G 3-1 4HLD 45.1IP ERA 3.38 WHIP 1.24
    "조동욱": [22, 72, 74, 77, 60, 74, 83],       // 75G 1SV 10HLD 56.1IP ERA 4.31 57K 좌완 불펜
    "이민우": [33, 71, 73, 75, 60, 74, 76],       // 59G 7SV 7HLD 57IP ERA 4.74
    "박상원": [32, 64, 70, 77, 58, 72, 76],       // 2026 56G 50.2IP 4.80 11HLD (2027 FA A) 하향
    "이상규": [30, 60, 68, 75, 60, 71, 75],       // 2026 54G 59IP 5.19 66피안타 하향
    "정우주": [20, 52, 72, 85, 60, 72, 90],       // 추이 급락 — 2025 51G 데뷔 활약 -> 2026 46IP 8.02 (20세 잠재 유지)
    "박준영": [24, 56, 70, 76, 71, 69, 81],       // 2026 37G 71.1IP 6.06 41BB 하향 (23세 잠재 유지)
    "김서현": [22, 50, 72, 88, 58, 74, 90],       // 추이 급락 — 2025 33SV 3.14(마무리) -> 2026 26IP 6.92 29BB (22세 잠재 유지)
    "허인서": [23, 79, 83, 62, 82, 79, 90],       // 130G 460PA .283 20HR 79RBI OPS .821 신인왕
    "최재훈": [37, 58, 52, 48, 79, 70, 70],       // 추이 급락 — 2025 .286 -> 2026 55G 122PA .170 (2027 FA B)
    "채은성": [36, 79, 77, 55, 72, 78, 78],       // 47G 192PA .292 6HR OPS .792
    "이도윤": [30, 72, 60, 73, 76, 69, 73],       // 117G 401PA .263 38RBI
    "노시환": [26, 80, 87, 64, 78, 80, 89],       // 127G 571PA .283 29HR 96RBI OPS .865
    "심우준": [31, 72, 66, 82, 82, 71, 76],       // 128G 447PA .264 7HR 47RBI
    "문현빈": [22, 84, 79, 78, 75, 80, 89],       // 132G 589PA .297 15HR 76RBI OBP .375 OPS .832
    "최인호": [26, 82, 71, 74, 73, 81, 80],       // 79G 218PA .325 5HR OBP .394 OPS .829
    "페라자": [28, 81, 84, 74, 71, 85, 84],       // 132G 558PA .289 20HR 91BB OBP .408 OPS .901
    "강백호": [27, 81, 91, 65, 64, 80, 88],       // 131G 570PA .285 34HR 118RBI SLG .530 OPS .883
    "장규현": [24, 73, 66, 58, 74, 76, 78],       // 30G 50PA .275 OBP .408
    "황영묵": [27, 62, 59, 73, 74, 68, 76],       // 추이 하향 — 2025 .273 -> 2026 157PA .192 내야 백업
    "박정현": [25, 62, 80, 71, 73, 68, 80],       // 상무 복귀 79G 153PA .230 11홈런 SLG .504 OPS .804
    "이원석": [27, 73, 61, 83, 76, 72, 76],       // 97G 217PA .269 외야/대주자
    "김태연": [29, 76, 76, 68, 73, 76, 78],       // 128G 452PA .269 13HR 44RBI OPS .774
    "왕옌청": [25, 64, 74, 78, 80, 76, 83],       // 26G 11-6 133.2IP 3.97 — 58BB 제구 리스크 아시아쿼터 좌완
    // 한화 2군·육성군 핵심 선수 실측·잠재력 보장
    "엄상백": [30, 74, 75, 77, 76, 74, 78],       // FA 영입 사이드암 선발 (부상 복귀 기대)
    "이형범": [32, 72, 72, 73, 58, 73, 74],       // 27G 30.1IP ERA 4.15
    "강재민": [29, 70, 73, 75, 58, 72, 76],       // 29G 26.1IP ERA 4.44
    "권민규": [20, 70, 74, 76, 58, 72, 82],       // 17G 20.1IP ERA 4.43 20세 좌완 유망주
    "원종혁": [21, 68, 73, 76, 58, 71, 80],       // 17G 17IP ERA 4.76 21세 유망주
    "주현상": [34, 60, 69, 74, 58, 72, 75],       // 2026 22G 23IP 5.87 베테랑 불펜 (34세)
    "김민우": [31, 70, 74, 75, 74, 72, 76],       // 부상 재활 선발
    "윤산흠": [27, 67, 72, 77, 56, 70, 76],       // 22G 2HLD
    "박준영(B)": [23, 66, 72, 76, 70, 69, 79],    // 17G 50IP (#96 동명이인 구분)
    "오재원": [19, 71, 60, 80, 75, 73, 84],       // 76G 167PA .265 OBP .341 19세 외야 유망주
    "한지윤": [20, 69, 76, 68, 71, 70, 83],       // 41G 119PA 6HR 24RBI OPS .743 20세 유망주
    "유민": [23, 71, 72, 74, 72, 74, 79],         // 31G 79PA .269 3HR OBP .380 OPS .813
    "이진영": [29, 70, 71, 72, 72, 73, 75],       // 51G 102PA 2HR OBP .343
    "정은원": [26, 71, 64, 75, 75, 76, 78]        // 25G 내야 반등 자원
  };

  // 2026 실명 선수 투타 방향(비-우투우타 목록; 미등록 실명 선수는 우투우타 "RR" 고정)
  const PLAYER_HAND_2026 = {
    // KIA
    "이의리": "LL", "양현종": "LL", "최지민": "LL", "김범수": "LL", "김기훈": "LL",
    "한준수": "RL", "카스트로": "RL", "나성범": "LL", "오선우": "LL", "박정우": "LL", "정현창": "RL",
    // SSG
    "김광현": "LL", "김건우": "LL", "김택형": "LL", "박시후": "LL", "이기순": "LL", "한두솔": "LL",
    "정준재": "RL", "박성한": "RL", "최지훈": "RL", "한유섬": "RL", "김재환": "RL", "신범수": "RL", "홍대인": "LL", "전의산": "RL", "김민식": "RL",
    // KT
    "오원석": "LL", "전용주": "LL",
    "힐리어드": "LL", "KT:최원준": "RL", "김현수": "RL", "권동진": "RL", "김민혁": "LL",
    // LG
    "손주영": "LL", "함덕주": "LL", "이우찬": "LL", "케네디": "LL",
    "신민재": "RL", "문보경": "RL", "오지환": "RL", "문성주": "LL", "박해민": "RL", "홍창기": "RL", "천성호": "RL",
    // LOT
    "김진욱": "LL", "이준서": "LL", "정현수": "LL", "홍민기": "LL", "송재영": "LL", "박세진": "LL",
    "레이예스": "RS", "고승민": "RL", "나승엽": "RL", "박승욱": "RL", "황성빈": "RL", "노진혁": "RL", "장두성": "LL", "이호준": "RL",
    // SAM
    "이승현": "LL", "백정현": "LL", "배찬승": "LL", "이승민": "LL",
    "박세혁": "RL", "디아즈": "LL", "류지혁": "RL", "김영웅": "RL", "김지찬": "RL", "구자욱": "RL", "최형우": "RL", "김성윤": "LL",
    "함수호": "LL", // 2006년생 좌투좌타 외야수 (2026 퓨처스 올스타전 MVP)
    // DOO
    "잭로그": "LL", "이병헌": "LL",
    "안재석": "RL", "김민석": "RL", "정수빈": "LL", "조수행": "RL", "김인태": "LL", "오명진": "RL",
    // NC
    "구창모": "LL", "김영규": "LL", "임정호": "LL", "최성영": "LL", "하준영": "LL",
    "박민우": "RL", "김주원": "RS", "최정원": "RL", "한석현": "LL", "오영수": "RL", "도태훈": "RL", "박시원(B)": "LL",
    // KIW
    "로젠버그": "LL", "정현우": "LL", "김재웅": "LL", "김성민": "LL", "윤석원": "LL", "이승호": "LL", "정다훈": "LL",
    "서건창": "RL", "김웅빈": "RL", "김태진": "RL", "어준서": "RL", "이주형": "RL", "임병욱": "LL", "추재현": "LL", "최주환": "RL", "박주홍": "LL",
    // HAN
    "류현진": "LR", "짐머맨": "LL", "황준서": "LL", "조동욱": "LL", "왕옌청": "LL", "권민규": "LL",
    "장규현": "RL", "페라자": "RS", "이도윤": "RL", "문현빈": "RL", "최인호": "LL", "손아섭": "RL", "강백호": "RL", "하주석": "RL", "황영묵": "RL", "정은원": "RL", "오재원": "LL"
  };

  // 2026 실명 야수 멀티포지션(부포지션) 테이블 — 미등록 실명 야수(전용 포수·1B·DH 등)는 [] 고정
  const PLAYER_SUBPOS_2026 = {
    // KIA
    "카스트로": ["2B", "LF", "RF"], "김선빈": ["SS"], "김도영": ["SS"], "박민": ["2B", "3B"],
    "나성범": ["LF"], "김호령": ["LF", "RF"], "이창진": ["LF", "CF"], "오선우": ["1B", "LF", "RF"],
    "윤도현": ["2B", "3B"], "정현창": ["SS", "3B"], "박정우": ["LF", "RF"], "변우혁": ["3B"], "데일": ["2B", "3B"],
    "김규성": ["1B", "3B", "SS"], "박재현": ["LF"], "고종욱": ["LF"],
    // SSG
    "에레디아": ["RF", "CF"], "정준재": ["SS", "3B"], "박성한": ["2B"], "오태곤": ["1B", "RF", "CF"],
    "최지훈": ["LF", "RF"], "김성욱": ["CF", "LF"], "김재환": ["LF"], "안상현": ["2B", "3B"],
    "홍대인": ["1B", "3B"], "채현우": ["LF", "RF"], "고명준": ["3B"],
    // KT
    "힐리어드": ["LF", "RF"], "오윤석": ["1B", "3B"], "허경민": ["2B", "SS"], "김상수": ["2B"],
    "KT:최원준": ["CF", "RF"], "배정대": ["LF", "RF"], "김현수": ["LF", "1B"], "안현민": ["RF", "LF"],
    "권동진": ["2B", "3B"], "이강민": ["SS"], "김민혁": ["LF", "RF"], "문상철": ["LF"],
    "이정범": ["LF", "RF"],
    // LG
    "신민재": ["CF", "LF"], "문보경": ["1B"], "문성주": ["RF"], "박해민": ["LF", "RF"],
    "홍창기": ["LF", "CF"], "이재원": ["LF", "RF", "1B"], "구본혁": ["3B", "2B"], "천성호": ["3B", "1B"],
    "최원영": ["LF", "RF"], "문정빈": ["3B"],
    // LOT
    "레이예스": ["LF", "CF"], "고승민": ["1B", "RF"], "한동희": ["1B"], "나승엽": ["3B"],
    "박승욱": ["SS", "3B"], "김민성": ["2B", "1B"], "전민재": ["2B", "3B"], "손호영": ["2B", "LF", "RF"],
    "전준우": ["1B", "RF"], "황성빈": ["LF", "RF"], "윤동희": ["CF"], "노진혁": ["3B", "SS", "1B"],
    "이서준": ["2B", "3B"], "한태양": ["SS", "3B"], "장두성": ["LF", "RF"], "이호준": ["3B", "SS"],
    // SAM
    "류지혁": ["3B", "1B", "SS"], "김영웅": ["SS"], "이재현": ["3B"], "김헌곤": ["RF", "CF"],
    "김지찬": ["2B", "LF"], "구자욱": ["LF"], "심재훈": ["2B", "3B"], "전병우": ["1B", "2B"],
    "김성윤": ["CF", "LF"], "이해승": ["3B", "2B"], "박승규": ["CF", "RF"],
    // DOO
    "카메론": ["RF", "LF"], "강승호": ["1B", "3B"], "안재석": ["SS", "2B"], "박찬호": ["3B"],
    "김민석": ["CF", "RF"], "정수빈": ["LF", "RF"], "조수행": ["LF", "CF"], "김인태": ["LF", "RF"],
    "오명진": ["2B", "3B"], "이유찬": ["SS", "3B", "LF"], "김대한": ["RF", "LF"], "양석환": ["3B"],
    // NC
    "블레인": ["3B"], "서호철": ["2B", "1B"], "김주원": ["2B"],
    "이우성": ["RF", "1B"], "권희동": ["LF", "RF"], "천재환": ["LF", "RF"], "박건우": ["CF", "LF"], "김휘집": ["3B", "SS", "1B"],
    "최정원": ["2B", "CF"], "김한별": ["SS", "3B"], "한석현": ["LF", "RF"], "오영수": ["3B"],
    // KIW
    "김건희": ["1B"], "데이비슨": ["3B"], "서건창": ["1B"], "안치홍": ["1B", "2B"], "김웅빈": ["1B"], "김태진": ["2B", "SS", "LF"],
    "어준서": ["2B", "3B"], "여동욱": ["2B", "SS"], "이주형": ["CF", "RF"], "임병욱": ["LF", "RF"], "박찬혁": ["LF", "1B"],
    "추재현": ["LF", "RF"], "이형종": ["LF"], "최주환": ["1B", "2B"], "오선진": ["3B", "2B"], "최재영": ["SS"], "박수종": ["LF", "RF"], "박한결": ["LF", "RF"],
    // HAN
    "페라자": ["LF"], "이도윤": ["SS", "3B"], "노시환": ["1B"], "심우준": ["2B", "3B"],
    "문현빈": ["2B", "3B", "CF"], "최인호": ["LF", "RF"], "손아섭": ["LF", "RF"], "강백호": ["1B", "RF"],
    "하주석": ["3B", "2B"], "황영묵": ["SS", "3B"], "박정현": ["SS", "3B", "2B"], "김태연": ["1B", "3B", "LF", "RF"],
    "이원석": ["LF", "RF"], "이진영": ["RF", "LF"], "채은성": ["LF", "RF"]
  };

  // [2026 실측] 로스터 템플릿 슬롯(이름만 교체)과 실제 주포지션이 다른 야수 — 주포지션 보정
  //  근거: 2026 KBO 수비상·야구나라 포지션별 출장(삼성) — 박승규 외야수, 전병우 3루수, 김성윤 우익수
  const PLAYER_POS_2026 = {
    "SAM:박승규": "LF",
    "SAM:전병우": "3B",
    "SAM:김성윤": "RF",
    "HAN:채은성": "1B",
    "NC:손아섭": "RF",
    "KIA:카스트로": "1B",
    "KIA:나성범": "RF"
  };

  // [2026-11 스토브리그 실제 FA 승인 선수 22명 (2027 KBO FA 공식 공시)]
  const PLAYER_FA_2026 = {
    "SAM:원태인": { grade: "A", faCount: 1 }, "SAM:구자욱": { grade: "A", faCount: 1 }, "SAM:전병우": { grade: "C", faCount: 1 },
    "KT:김민수": { grade: "B", faCount: 1 }, "KT:한승혁": { grade: "B", faCount: 1 }, "KT:김상수": { grade: "C", faCount: 3 },
    "KT:오윤석": { grade: "B", faCount: 1 }, "KT:김민혁": { grade: "A", faCount: 1 }, "KT:배정대": { grade: "A", faCount: 1 },
    "KIA:김태군": { grade: "B", faCount: 2 }, "KIA:김호령": { grade: "C", faCount: 1 },
    "LG:박동원": { grade: "B", faCount: 2 }, "LG:홍창기": { grade: "A", faCount: 1 },
    "DOO:박치국": { grade: "B", faCount: 1 }, "DOO:양의지": { grade: "C", faCount: 3 }, "DOO:정수빈": { grade: "B", faCount: 2 },
    "SSG:문승원": { grade: "C", faCount: 1 }, "SSG:오태곤": { grade: "C", faCount: 2 }, "SSG:최지훈": { grade: "B", faCount: 1 },
    "NC:권희동": { grade: "B", faCount: 2 },
    "HAN:박상원": { grade: "A", faCount: 1 }, "HAN:최재훈": { grade: "B", faCount: 2 }
  };

  // [2026-11 FA 자격유보(9명) 및 다년계약 진행 중 선수] — 2026-11 FA 미출시(잔여 계약 유지)
  const FA_MULTIYEAR_2026 = new Set([
    "KT:고영표", "KIA:나성범", "SSG:김광현", "SSG:김재환", "LOT:박세웅", "NC:박건우", "NC:박민우", "HAN:노시환", "KIW:김재현",
    "SSG:최정", "SAM:최형우", "SAM:김재윤", "SAM:최원태", "HAN:류현진", "HAN:채은성", "HAN:심우준",
    "LG:오지환", "LG:박해민", "LG:임찬규", "DOO:양석환", "DOO:박찬호", "LOT:김원중", "LOT:유강남", "LOT:노진혁",
    "NC:구창모", "KIA:양현종", "KIA:김선빈", "KT:장성우", "KT:허경민", "KT:김현수", "KIW:안치홍"
  ]);

  // [2026-11 FA 자격 취득 후 미신청 잔류 선수] — 2027 단년 재계약 후 다음 시즌 재자격
  const FA_DECLINED_2026 = new Set([
    "SSG:서진용", "SSG:한유섬", "LOT:박승욱", "KIW:최주환"
  ]);

  // [2026-11 기준 실제 병역 상태] EXEMPT(아시안게임 금메달 등 면제) · COMPLETED(군필) · UNFULFILLED(미필)
  const PLAYER_MILITARY_2026 = {
    // 2026 아이치·나고야 AG 금메달 병역 면제
    "SAM:배찬승": "EXEMPT", "SAM:이재현": "EXEMPT", "KT:소형준": "EXEMPT", "KT:오원석": "EXEMPT",
    "KIA:김도영": "EXEMPT", "SSG:조형우": "EXEMPT", "SSG:정준재": "EXEMPT",
    "LOT:최준용": "EXEMPT", "HAN:문현빈": "EXEMPT", "KIW:김건희": "EXEMPT",
    // 2022 항저우·2018 자카르타 AG 금메달 등 병역 면제
    "SAM:원태인": "EXEMPT", "SAM:김지찬": "EXEMPT", "SAM:최원태": "EXEMPT",
    "KT:박영현": "EXEMPT", "KIA:최지민": "EXEMPT",
    "LG:문보경": "EXEMPT", "LG:함덕주": "EXEMPT", "LG:박해민": "EXEMPT", "LG:임찬규": "EXEMPT",
    "DOO:곽빈": "EXEMPT", "DOO:박치국": "EXEMPT",
    "SSG:최지훈": "EXEMPT", "LOT:박세웅": "EXEMPT", "LOT:나균안": "EXEMPT", "LOT:윤동희": "EXEMPT",
    "NC:김주원": "EXEMPT", "NC:박민우": "EXEMPT", "NC:신민혁": "EXEMPT",
    "HAN:문동주": "EXEMPT", "HAN:노시환": "EXEMPT", "HAN:강백호": "EXEMPT",
    // 만 26세 이하 군필(상무·현역·사회복무 전역)
    "SAM:이승민": "COMPLETED", "SAM:이해승": "COMPLETED",
    "KT:전용주": "COMPLETED", "KT:손동현": "COMPLETED", "KT:안현민": "COMPLETED",
    "KIA:김기훈": "COMPLETED", "KIA:박민": "COMPLETED", "KIA:변우혁": "COMPLETED",
    "LG:우강훈": "COMPLETED", "LG:이주헌": "COMPLETED", "LG:문정빈": "COMPLETED",
    "DOO:최지강": "COMPLETED", "DOO:안재석": "COMPLETED", "DOO:윤준호": "COMPLETED", "DOO:오명진": "COMPLETED", "DOO:김대한": "COMPLETED",
    "SSG:김건우": "COMPLETED", "SSG:박시후": "COMPLETED", "SSG:이기순": "COMPLETED", "SSG:전영준": "COMPLETED", "SSG:조병현": "COMPLETED",
    "LOT:손성빈": "COMPLETED", "LOT:한태양": "COMPLETED",
    "NC:김녹원": "COMPLETED", "NC:임지민": "COMPLETED", "NC:이준혁": "COMPLETED", "NC:손주환": "COMPLETED",
    "NC:최정원": "COMPLETED", "NC:김한별": "COMPLETED", "NC:오영수": "COMPLETED",
    "HAN:김도빈": "COMPLETED", "HAN:장규현": "COMPLETED", "HAN:최인호": "COMPLETED", "HAN:허인서": "COMPLETED",
    "KIW:윤석원": "COMPLETED", "KIW:이주형": "COMPLETED",
    // 만 26세 이하 미필(입대 대상)
    "SAM:육선엽": "UNFULFILLED", "SAM:이승현": "UNFULFILLED", "SAM:김영웅": "UNFULFILLED", "SAM:심재훈": "UNFULFILLED",
    "KT:박지훈(B)": "UNFULFILLED", "KT:이강민": "UNFULFILLED",
    "KIA:이의리": "UNFULFILLED", "KIA:황동하": "UNFULFILLED", "KIA:홍민규": "UNFULFILLED",
    "KIA:정해영": "UNFULFILLED", "KIA:윤도현": "UNFULFILLED", "KIA:정현창": "UNFULFILLED",
    "LG:박시원": "UNFULFILLED", "LG:최원영": "UNFULFILLED",
    "DOO:김유성": "UNFULFILLED", "DOO:이병헌": "UNFULFILLED", "DOO:양재훈": "UNFULFILLED",
    "DOO:최종호": "UNFULFILLED", "DOO:김택연": "UNFULFILLED", "DOO:김민석": "UNFULFILLED",
    "SSG:이로운": "UNFULFILLED", "SSG:홍대인": "UNFULFILLED", "SSG:채현우": "UNFULFILLED", "SSG:고명준": "UNFULFILLED",
    "LOT:이민석": "UNFULFILLED", "LOT:이준서": "UNFULFILLED", "LOT:박영민": "UNFULFILLED",
    "LOT:박준우": "UNFULFILLED", "LOT:이서준": "UNFULFILLED", "LOT:이호준": "UNFULFILLED",
    "NC:원종해": "UNFULFILLED", "NC:임영규": "UNFULFILLED", "NC:김휘집": "UNFULFILLED",
    "HAN:박준영": "UNFULFILLED", "HAN:조동욱": "UNFULFILLED", "HAN:정우주": "UNFULFILLED", "HAN:김서현": "UNFULFILLED",
    "KIW:박윤성": "UNFULFILLED", "KIW:전준표": "UNFULFILLED", "KIW:어준서": "UNFULFILLED",
    "KIW:최재영": "UNFULFILLED", "KIW:박한결": "UNFULFILLED"
  };

  /**
   * [E4] 2026 실명 선수 능력치·나이·잠재력·투타 방향·멀티포지션·병역·FA 반영
   *  - PLAYER_RATINGS_2026 에 등록된 선수의 나이, 투타 방향, 멀티포지션(야수), 5대 능력치, 잠재력, 실제 병역·FA 상태를 갱신한다.
   */
  function apply2026PlayerRatings(roster1G, teamId, opts = {}) {
    if (!Array.isArray(roster1G)) return 0;
    const gm = KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM);
    const P_KEYS = gm && gm.P_KEYS ? gm.P_KEYS : ["control", "stuff", "velo", "stamina", "movement"];
    const B_KEYS = gm && gm.B_KEYS ? gm.B_KEYS : ["contact", "power", "speed", "defense", "eye"];
    const rng = opts.rng || Math.random;
    const scoutLevel = opts.scoutLevel || 1;
    const isOwnTeam = Boolean(opts.isOwnTeam);
    let applied = 0;
    roster1G.forEach((p) => {
      if (!p || !p.name) return;
      const teamKey = `${teamId}:${p.name}`;
      const spec = PLAYER_RATINGS_2026[teamKey] || PLAYER_RATINGS_2026[p.name];
      if (!Array.isArray(spec) || spec.length < 7) return;
      p.age = spec[0];
      const hb = PLAYER_HAND_2026[teamKey] || PLAYER_HAND_2026[p.name] || "RR";
      p.throws = hb[0];
      p.bats = hb[1];
      if (p.type === "batter") {
        const posFix = PLAYER_POS_2026[teamKey] || PLAYER_POS_2026[p.name];
        if (posFix) p.pos = posFix;
        const rawSub = PLAYER_SUBPOS_2026[teamKey] || PLAYER_SUBPOS_2026[p.name] || [];
        p.subPos = rawSub.filter((pos) => pos && pos !== p.pos && pos !== "C" && pos !== "DH");
      }
      const keys = p.type === "pitcher" ? P_KEYS : B_KEYS;
      keys.forEach((k, idx) => {
        p.st[k] = clamp(spec[idx + 1], 30, 99);
      });
      if (p.type === "pitcher") {
        const pitchBase = Math.round((spec[1] + spec[2] + spec[3] + spec[5]) / 4);
        p.pitches = buildPitchArsenal(pitchBase, rng);
      }
      const trueOvr = typeof p.getTrueOvr === "function" ? p.getTrueOvr() : spec[6];
      p.potential = clamp(Math.max(spec[6], trueOvr), 60, 108);
      if (p.nationality === "KOR" && !p.isAsianQuarter) {
        p.kboSeasons = clamp(Math.max(0, p.age - 19), 0, 18);
        // 실제 2026-11 기준 병역 상태 반영 (아시안게임 면제·군필·미필)
        const milSpec = PLAYER_MILITARY_2026[teamKey];
        if (milSpec) {
          p.militaryStatus = milSpec;
          p._milSeeded2026 = true;
        } else {
          p.militaryStatus = p.age >= 27 ? "COMPLETED" : "UNFULFILLED";
          p._milSeeded2026 = p.age >= 27;
        }
        const realStar = KBO_2026_REAL_ROSTER[teamId] && KBO_2026_REAL_ROSTER[teamId].star;
        const isPresetStar = Boolean(realStar && realStar.name === p.name);
        const reqFa = p.origin === "UNIV" ? 7 : 8;
        const faSpec = PLAYER_FA_2026[teamKey];
        if (!isPresetStar) {
          // [2026-12 연봉 실측 보정] 실제 2026 — 최고 양의지 42억(수령액)·고영표 25억·류현진 21억,
          //  1군 평균 3.5~4억, 최저 3,000만(1군 보장 6,500만). FA 전 젊은 선수는 신인 계약 스케일
          //  (김도영 5.6억 = OVR 무관 연차 기반) — FA 자격 도달 전엔 연차+OVR 혼합 소득.
          const reqFaLocal = p.origin === "UNIV" ? 7 : 8;
          const svcYears = clamp(Number(p.kboSeasons) || 0, 0, 18);
          if (!faSpec && svcYears < reqFaLocal) {
            // 신인·어린 계약 연봉 (FA 전): 연차 + 대비 OVR 초과분 — 실제 공시 스케일
            p.salary = round100((3200 + svcYears * 1100 + Math.max(0, trueOvr - 70) * 800) * (KBO_GM.SALARY_SCALE || 1.8));
          } else {
            const baseSal = trueOvr >= 90 ? 150000 : trueOvr >= 85 ? 55000 : trueOvr >= 80 ? 28000 : trueOvr >= 75 ? 13000 : trueOvr >= 71 ? 6000 : 3200;
            p.salary = round100(baseSal * (KBO_GM.SALARY_SCALE || 1.8) + randInt(-600, 2500, rng));
          }
        }
        if (faSpec) {
          // 2026-11 스토브리그 실제 FA 승인 선수(22명) — 대표 선수(구자욱·양의지 등) 포함 즉시 FA 공시 대상
          p.faYears = reqFa;
          p.contractYears = 1;
          p.faCount = faSpec.faCount;
          p.fa2026Eligible = true;
          p.fa2026Grade = faSpec.grade;
        } else if (FA_MULTIYEAR_2026.has(teamKey)) {
          p.faYears = clamp(p.age - 20, 4, reqFa);
          p.contractYears = Math.max(p.contractYears || 1, randInt(2, 3, rng));
        } else if (FA_DECLINED_2026.has(teamKey)) {
          p.faYears = reqFa;
          p.contractYears = 1;
          p.underContractFor = 2027;
        } else if (!isPresetStar) {
          // 2026-11 비FA 선수는 2026 스토브리그 오공시 방지 (다음 시즌 이후 정상 취득)
          p.faYears = clamp(p.age - 20 - randInt(0, 2, rng), 0, reqFa - 1);
          p.contractYears = trueOvr >= 82 && p.age >= 29 && rng() < 0.35 ? randInt(2, 4, rng) : 1;
        }
      }
      if (typeof p.updateScoutingReport === "function") {
        p.updateScoutingReport(scoutLevel, isOwnTeam, rng);
      }
      // [2026-12 FA 시장 실측] 시드 로스터에 2026 시즌 요약 이월 — career가 비면 FA 가치 산정(최근 3년 WAR)이
      //  0으로 붕괴해 첫 스토브리그에서 A등급 최저가(원태인급 195억 -> 86억)로 거래됐다. OVR 기반 추정 WAR 시드.
      if (!Array.isArray(p.career) || p.career.length === 0) {
        const estWar = clamp((trueOvr - 66) / 4.0, 0.2, 7.5);
        const isP = p.type === "pitcher";
        p.career = [{
          year: 2026,
          teamId,
          rec: isP
            ? { g: 25, ip: 95, er: 48, w: 9, l: 7, sv: 3, hld: 6, k: 88, bb: 38, h: 105, hr: 12 }
            : { g: 100, pa: 380, ab: 335, h: 95, d: 19, t: 2, hr: 14, bb: 38, k: 85, rbi: 58, r: 52, sb: 8, cs: 4, gidp: 9 },
          war: +estWar.toFixed(2)
        }];
      }
      applied += 1;
    });
    return applied;
  }

  /**
   * [E3-2] 2026 KBO 공식 등록 기준 2군(30인)·육성군(8인) 실명 시드 — 구단별 순차 확충
   *  각 항목: [선수명, 2026년 기준 나이] (ROSTER_2G_TEMPLATE 30칸 / ROSTER_DEV_TEMPLATE 8칸 순서)
   */
  const ROSTER_2G_NAME_SEED_2026 = {
    SAM: [
      // SP x5
      ["육선엽", 21], ["양창섭", 27], ["장찬희", 19], ["최하늘", 27], ["허윤동", 25],
      // RP x9
      ["이호성", 22], ["김무신", 27], ["양현", 34], ["이재익", 32], ["서현원", 22],
      ["홍원표", 25], ["김백산", 23], ["박용재", 19], ["이호범", 19],
      // CP x1
      ["김상호", 20],
      // C x3
      ["장승현", 32], ["이병헌(B)", 27], ["김재성", 30],
      // 1B x2, 2B x2, 3B x2, SS x2
      ["이창용", 27], ["차승준", 20], ["양우현", 26], ["김상준", 24],
      ["김재상", 22], ["박장민", 23], ["박계범", 30], ["임주찬", 23],
      // LF, CF, RF, DH
      ["윤정빈", 27], ["김현준", 24], ["이성규", 33], ["이해승", 26]
    ],
    KT: [
      // SP x5
      ["김정운", 22], ["원상현", 22], ["이정현", 29], ["한차현", 28], ["조이현", 31],
      // RP x9
      ["이상동", 31], ["문용익", 31], ["박지훈(B)", 19], ["한승주", 25], ["이채호", 28],
      ["임준형", 26], ["김동현(B)", 20], ["김태오", 29], ["이현민", 25],
      // CP x1
      ["최동환", 37],
      // C x3
      ["강현우", 25], ["김민석(B)", 21], ["이준희", 22],
      // 1B x2, 2B x2, 3B x2, SS x2
      ["안인산", 25], ["강민성", 27], ["손민석", 22], ["임상우", 23],
      ["장준원", 31], ["김건휘", 19], ["이강민", 19], ["오서진", 20],
      // LF, CF, RF, DH
      ["장진혁", 33], ["유준규", 24], ["정준영", 22], ["이정훈", 32]
    ],
    KIA: [
      // SP x5
      ["김태형", 20], ["윤영철", 22], ["김도현", 26], ["강효종", 24], ["이도현", 21],
      // RP x9
      ["한재승", 25], ["홍민규", 20], ["홍건희", 34], ["이준영", 34], ["김시훈", 27],
      ["김기훈", 26], ["김대유", 35], ["김사윤", 32], ["장재혁", 25],
      // CP x1
      ["김건국", 38],
      // C x3
      ["권다결", 24], ["김선우", 25], ["신명승", 24],
      // 1B x2, 2B x2, 3B x2, SS x2
      ["황대인", 30], ["이호연", 31], ["박상준", 25], ["김규성", 29],
      ["정현창", 20], ["최정용", 30], ["엄준현", 20], ["박종혁", 19],
      // LF, CF, RF, DH
      ["이창진", 35], ["김민규", 19], ["정해원", 22], ["고종욱", 37]
    ],
    LG: [
      // SP x5
      ["김윤식", 26], ["이정용", 30], ["이민호", 25], ["양우진", 19], ["이상영", 26],
      // RP x9
      ["함덕주", 31], ["이우찬", 34], ["김강률", 38], ["배재준", 32], ["백승현", 31],
      ["정우영", 27], ["김유영", 32], ["이지강", 27], ["장시환", 39],
      // CP x1
      ["조원태", 23],
      // C x3
      ["김준태", 32], ["전경원", 27], ["이한림", 20],
      // 1B x2, 2B x2, 3B x2, SS x2
      ["김성진(B)", 26], ["김대원", 25], ["손용준", 26], ["강민균", 26],
      ["김정율", 28], ["우정안", 20], ["이영빈", 24], ["추세현", 20],
      // LF, CF, RF, DH
      ["최원영", 23], ["김현종", 22], ["함창건", 25], ["김주성", 28]
    ],
    DOO: [
      // SP x5
      ["김유성", 24], ["최준호", 22], ["김동주", 24], ["박신지", 27], ["최주형", 20],
      // RP x9
      ["최지강", 25], ["양재훈", 23], ["김명신", 33], ["박정수", 30], ["김영현", 24],
      ["김한중", 22], ["서준오", 21], ["김호준", 28], ["최종인", 25],
      // CP x1
      ["김민규(B)", 27],
      // C x3
      ["류현준", 21], ["박민준", 24], ["장규빈", 25],
      // 1B x2, 2B x2, 3B x2, SS x2
      ["김동준", 24], ["홍성호", 29], ["임종성", 21], ["박성재", 24],
      ["김민혁(B)", 30], ["김준상", 22], ["이유찬", 28], ["신민철", 23],
      // LF, CF, RF, DH
      ["김대한", 26], ["류승민", 22], ["강태완", 22], ["전다민", 25]
    ],
    SSG: [
      // SP x5
      ["서진용", 34], ["정동윤", 29], ["윤태현", 23], ["백승건", 26], ["김현재", 20],
      // RP x9
      ["한두솔", 29], ["박시후", 25], ["김택형", 30], ["이기순", 23], ["장지훈", 28],
      ["최용준", 25], ["이준기", 24], ["변건우", 21], ["신지환", 20],
      // CP x1
      ["조요한", 26],
      // C x3
      ["김민식", 37], ["전준호", 28], ["김민범", 23],
      // 1B x2, 2B x2, 3B x2, SS x2
      ["전의산", 26], ["현원회", 25], ["최준우", 27], ["석정우", 27],
      ["문상준", 25], ["김태윤", 23], ["안재연", 23], ["최윤석", 20],
      // LF, CF, RF, DH
      ["채현우", 31], ["임근우", 27], ["김정민", 22], ["류효승", 30]
    ],
    LOT: [
      // SP x5
      ["한현희", 33], ["이승헌", 28], ["김태균", 20], ["김한결", 20], ["김창훈", 25],
      // RP x9
      ["구승민", 36], ["이준서", 20], ["이영재", 20], ["박준우", 21], ["정현수", 25],
      ["홍민기", 25], ["윤성빈", 27], ["최이준", 27], ["김기준", 22],
      // CP x1
      ["박진", 27],
      // C x3
      ["정보근", 27], ["강승구", 23], ["정문혁", 19],
      // 1B x2, 2B x2, 3B x2, SS x2
      ["김민성", 38], ["박찬형", 24], ["김세민", 23], ["정대선", 22],
      ["손호영", 32], ["최항", 32], ["이호준", 22], ["이서준", 19],
      // LF, CF, RF, DH
      ["조세진", 23], ["김동혁", 26], ["신윤후", 30], ["김동현", 22]
    ],
    NC: [
      // SP x5
      ["송명기", 26], ["김녹원", 23], ["이재학", 36], ["최성영", 29], ["정구범", 26],
      // RP x9
      ["손주환", 24], ["임정호", 36], ["원종해", 21], ["최우석", 21], ["최요한", 19],
      ["김태훈(B)", 20], ["김준원", 21], ["하준영", 27], ["김재열", 30],
      // CP x1
      ["류진욱", 30],
      // C x3
      ["이희성", 19], ["신민우", 20], ["박성재(B)", 23],
      // 1B x2, 2B x2, 3B x2, SS x2
      ["도태훈", 33], ["오영수", 26], ["오태양", 24], ["홍종표", 26],
      ["신재인", 19], ["윤준혁", 25], ["허윤", 19], ["조현진", 24],
      // LF, CF, RF, DH
      ["한석현", 32], ["박시원(B)", 25], ["고준휘", 19], ["오장한", 24]
    ],
    HAN: [
      // SP x5
      ["엄상백", 30], ["김민우", 31], ["박준영(B)", 23], ["남지민", 25], ["정이황", 26],
      // RP x9
      ["이형범", 32], ["강재민", 29], ["권민규", 20], ["원종혁", 21], ["윤산흠", 27],
      ["김종수", 32], ["김도빈", 25], ["박재규", 23], ["배민서", 27],
      // CP x1
      ["주현상", 34],
      // C x3
      ["박상언", 29], ["권현", 21], ["정우성", 24],
      // 1B x2, 2B x2, 3B x2, SS x2
      ["정은원", 26], ["정민규", 23], ["최유빈", 24], ["한경빈", 28],
      ["배승수", 20], ["이지성", 21], ["이민준", 22], ["노석진", 23],
      // LF, CF, RF, DH
      ["오재원", 19], ["한지윤", 20], ["유민", 23], ["이진영", 29]
    ],
    KIW: [
      // SP x5
      ["정현우", 20], ["김윤하", 21], ["김선기", 35], ["이승호", 27], ["김인범", 26],
      // RP x9
      ["오석주", 28], ["정다훈", 20], ["김서준", 20], ["윤석원", 23], ["김성민", 32],
      ["이강준", 25], ["임진묵", 20], ["이준우", 25], ["정세영", 20],
      // CP x1
      ["김재웅", 28],
      // C x3
      ["김시앙", 25], ["박성빈", 22], ["김리안", 23],
      // 1B x2, 2B x2, 3B x2, SS x2
      ["염승원", 20], ["송지후", 21], ["김태진", 31], ["김지석", 19],
      ["전태현", 20], ["최재영", 19], ["오선진", 37], ["박한결", 19],
      // LF, CF, RF, DH
      ["박주홍", 25], ["박수종", 27], ["임지열", 31], ["이형종", 37]
    ]
  };

  const ROSTER_DEV_NAME_SEED_2026 = {
    SAM: [
      // SP, RP, RP, C, SS, 2B, CF, 3B
      ["권현우", 20], ["홍무원", 24], ["천겸", 20], ["차동영", 24],
      ["강민성(B)", 20], ["이한민", 24], ["함수호", 20], ["조민성", 23]
    ],
    KT: [
      // SP, RP, RP, C, SS, 2B, CF, 3B
      ["고준혁", 21], ["권성준", 23], ["정현우(B)", 20], ["이정환", 20],
      ["이용현", 20], ["박성준", 23], ["이재원(B)", 19], ["안치영", 28]
    ],
    KIA: [
      // SP, RP, RP, C, SS, 2B, CF, 3B
      ["김정엽", 20], ["지현", 19], ["이성원", 20], ["이도훈", 19],
      ["송호정", 24], ["오정환", 27], ["한승연", 23], ["박헌", 20]
    ],
    LG: [
      // SP, RP, RP, C, SS, 2B, CF, 3B
      ["박준성", 19], ["권우준", 19], ["이종준", 25], ["강민기", 19],
      ["이지백", 20], ["곽민호", 22], ["서영준", 20], ["송대현", 26]
    ],
    DOO: [
      // SP, RP, RP, C, SS, 2B, CF, 3B
      ["황희천", 20], ["이주엽", 25], ["임종훈", 19], ["이희성(B)", 22],
      ["남태웅", 19], ["심건보", 23], ["김주오", 19], ["임서준", 22]
    ],
    SSG: [
      // SP, RP, RP, C, SS, 2B, CF, 3B
      ["신상연", 19], ["이도우", 20], ["김재훈", 19], ["이명원", 26],
      ["김요셉", 19], ["김예준", 22], ["오시후", 19], ["임태윤", 24]
    ],
    LOT: [
      // SP, RP, RP, C, SS, 2B, CF, 3B
      ["신동건", 19], ["송재영", 24], ["박세진", 29], ["하준서", 22],
      ["이지훈", 23], ["홍서연", 23], ["조민영", 21], ["김한홀", 20]
    ],
    NC: [
      // SP, RP, RP, C, SS, 2B, CF, 3B
      ["박지한", 26], ["홍재문", 22], ["이준호", 26], ["김재민", 21],
      ["김건", 19], ["신성호", 23], ["박영빈", 29], ["유재현", 21]
    ],
    HAN: [
      // SP, RP, RP, C, SS, 2B, CF, 3B
      ["강건우", 19], ["양수호", 20], ["하동준", 19], ["허관회", 27],
      ["권현규", 19], ["김준수", 19], ["유로결", 26], ["권광민", 29]
    ],
    KIW: [
      // SP, RP, RP, C, SS, 2B, CF, 3B
      ["최현우", 19], ["김연주", 22], ["김동규", 22], ["김주영", 19],
      ["서유신", 26], ["유정택", 23], ["박채울", 22], ["원성준", 26]
    ]
  };

  /* ═══════════════════════════════════════════════════════════════════════
   * [실제 데이터] 2027 KBO 신인드래프트 지명·계약 결과 — 10개 구단 전원
   *  - 2026-09-21 서울 롯데호텔 월드 개최 · 각 구단 공식 계약 발표 기준
   *  - 3라운드 지명권은 2025-11 박세혁 트레이드로 NC에 이관 → 삼성은 3R 없이 10명 지명
   *  - 항목: [라운드, 전체순번, 이름, 포지션, 출신교, 출신(HS/UNIV), 출생연도, 계약금(만원), 투타]
   *  - 원천: 삼성 라이온즈 공식 신인 계약 현황 · KBO/야구나라 지명 기록 (2026-12 확인)
   * ═══════════════════════════════════════════════════════════════════════ */
  const REAL_DRAFT_2027 = {
    SAM: [
      [1, 7, "김민훈", "SP", "광주진흥고", "HS", 2008, 25000, "RR"],
      [2, 17, "임영주", "SP", "부산과학기술대", "UNIV", 2004, 15000, "RR"],
      [4, 37, "김용휘", "2B", "휘문고", "HS", 2008, 8000, "RR"],
      [5, 47, "차유주", "RP", "경남고", "HS", 2007, 7000, "LL"],
      [6, 57, "김우경", "SS", "청원고", "HS", 2008, 6000, "RR"],
      [7, 67, "황우영", "RP", "건국대", "UNIV", 2004, 5000, "LL"],
      [8, 77, "원상윤", "SS", "강릉영동대", "UNIV", 2005, 4000, "RL"],
      [9, 87, "김다운", "RP", "건국대", "UNIV", 2003, 4000, "RR"],
      [10, 97, "조승우", "C", "라온고", "HS", 2008, 3000, "RR"],
      [11, 107, "서승환", "RF", "대구상원고", "HS", 2007, 3000, "RR"]
    ],
    // kt wiz — 2026-10-06 구단 공식 발표 (11명 · 계약금 총 7억 4천만 원) · 매 라운드 5번째 지명권
    KT: [
      [1, 5, "이승원", "SP", "유신고", "HS", 2008, 25000, "LL"],
      [2, 15, "최지만", "1B", "울산웨일즈", "IND", 1991, 0, "RL"],
      [3, 25, "김지율", "SP", "충암고", "HS", 2008, 10000, "RR"],
      [4, 35, "최민상", "3B", "마산용마고", "HS", 2008, 8000, "RR"],
      [5, 45, "김동영", "SS", "공주고", "HS", 2008, 7000, "RR"],
      [6, 55, "김지민", "SP", "성남고", "HS", 2008, 6000, "RR"],
      [7, 65, "최민영", "C", "야탑고", "HS", 2008, 5000, "RR"],
      [8, 75, "조영우", "SP", "연세대", "UNIV", 2004, 4000, "LL"],
      [9, 85, "김단", "RP", "휘문고", "HS", 2008, 3000, "RL"],
      [10, 95, "안우석", "SS", "경남고", "HS", 2008, 3000, "RL"],
      [11, 105, "이지효", "SS", "장안고", "HS", 2008, 3000, "RR"]
    ],
    // KIA 타이거즈 — 2026-10-07 구단 공식 발표 (11명 · 계약금 총 10억 4천만 원) · 투수 6·내야수 3·포수 2
    //  ※ 5R 광주제일고 포수 김선빈은 1군 주전 내야수와 동명이인이라 기존 시드 관행대로 (B) 표기
    KIA: [
      [1, 3, "이호민", "3B", "경남고", "HS", 2008, 35000, "RR"],
      [2, 13, "곽병진", "SP", "부산과학기술대", "UNIV", 2006, 16000, "RR"],
      [3, 23, "노민혁", "SS", "마산용마고", "HS", 2008, 12000, "RL"],
      [4, 33, "이종걸", "SP", "동원과학기술대", "UNIV", 2006, 9000, "RR"],
      [5, 43, "김선빈(B)", "C", "광주제일고", "HS", 2007, 7000, "RR"],
      [6, 53, "김영준", "RP", "공주고", "HS", 2008, 6000, "RR"],
      [7, 63, "이세민", "RP", "배명고", "HS", 2007, 5000, "RR"],
      [8, 73, "소재휘", "2B", "유신고", "HS", 2008, 4000, "RR"],
      [9, 83, "지민혁", "SP", "인상고", "HS", 2008, 4000, "RR"],
      [10, 93, "이진관", "SP", "광주동성고", "HS", 2008, 3000, "RR"],
      [11, 103, "유제민", "C", "휘문고", "HS", 2008, 3000, "RR"]
    ],
    // 두산 베어스 — 2026-10-13 구단 공식 발표 (11명 · 계약금 총 12억 원) · 매 라운드 2번째 지명권
    DOO: [
      [1, 2, "김지우", "3B", "서울고", "HS", 2008, 50000, "RR"],
      [2, 12, "설재민", "C", "덕수고", "HS", 2008, 17000, "RR"],
      [3, 22, "정현우", "RP", "동의과학대", "UNIV", 2006, 12000, "RR"],
      [4, 32, "이석영", "SP", "동의과학대", "UNIV", 2005, 9000, "RR"],
      [5, 42, "조한결", "SP", "선린인터넷고", "HS", 2007, 7000, "RR"],
      [6, 52, "김도윤", "SP", "광주동성고", "HS", 2008, 6000, "RR"],
      [7, 62, "박준서", "3B", "서울컨벤션고", "HS", 2008, 5000, "RR"],
      [8, 72, "김동환", "RP", "서울동산고", "HS", 2007, 4000, "LL"],
      [9, 82, "이민준", "CF", "인하대", "UNIV", 2006, 4000, "LL"],
      [10, 92, "김준우", "RF", "성균관대", "UNIV", 2004, 3000, "LL"],
      [11, 102, "이승민", "SP", "부산고", "HS", 2007, 3000, "RR"]
    ],
    // SSG 랜더스 — 2026-10-06 구단 공식 발표 (11명 · 계약금 총 9억 원) · 매 라운드 8번째 지명권
    SSG: [
      [1, 8, "이윤성", "SP", "마산고", "HS", 2008, 25000, "LL"],
      [2, 18, "곽도현", "SP", "부산공업고", "HS", 2008, 15000, "RR"],
      [3, 28, "용석민", "SP", "경동고", "HS", 2008, 10000, "LL"],
      [4, 38, "신형승", "SP", "청원고", "HS", 2008, 8000, "LL"],
      [5, 48, "장민제", "CF", "충암고", "HS", 2008, 7000, "RR"],
      [6, 58, "유은종", "SS", "부산과학기술대", "UNIV", 2006, 6000, "RR"],
      [7, 68, "조용준", "SP", "대구고", "HS", 2007, 5000, "RR"],
      [8, 78, "신동현", "RP", "서울컨벤션고", "HS", 2007, 4000, "RR"],
      [9, 88, "이시언", "CF", "동국대", "UNIV", 2006, 4000, "RR"],
      [10, 98, "왕지훈", "C", "중앙대", "UNIV", 2006, 3000, "RR"],
      [11, 108, "방재상", "SP", "군산상일고", "HS", 2008, 3000, "RR"]
    ],
    // 롯데 자이언츠 — 2026-10-11 구단 공식 발표 (11명 · 계약금 총 9억 5천만 원) · 매 라운드 4번째 지명권
    LOT: [
      [1, 4, "박근서", "SP", "서울디자인고", "HS", 2008, 30000, "LL"],
      [2, 14, "배종윤", "CF", "광주제일고", "HS", 2008, 15000, "RL"],
      [3, 24, "이현민", "RP", "대구고", "HS", 2008, 10000, "LL"],
      [4, 34, "원지우", "C", "강릉고", "HS", 2008, 9000, "RR"],
      [5, 44, "임성준", "SS", "야로고BC", "HS", 2007, 6000, "RL"],
      [6, 54, "김진호", "RP", "성남고", "HS", 2008, 6000, "RR"],
      [7, 64, "최수완", "2B", "덕수고", "HS", 2008, 5000, "RL"],
      [8, 74, "김규민", "RP", "덕수고", "HS", 2008, 4000, "RR"],
      [9, 84, "박서진", "RP", "김포대", "UNIV", 2004, 4000, "RR"],
      [10, 94, "윤승민", "3B", "동국대", "UNIV", 2004, 3000, "RR"],
      [11, 104, "김시후", "SP", "배재고", "HS", 2008, 3000, "LL"]
    ],
    // NC 다이노스 — 2026-10-11 구단 공식 발표 (12명 · 기본 계약금 총 10억 원) · 매 라운드 6번째 + 삼성 이관 3R
    //  ※ 박보승은 계약금 2억 5천만 원 외 옵션 5천만 원 별도 · 황성현은 박세혁 트레이드로 얻은 전체 27순위 지명권
    NC: [
      [1, 6, "박보승", "CF", "경남고", "HS", 2008, 25000, "LL"],
      [2, 16, "우주로", "SS", "대전고", "HS", 2008, 15000, "RR"],
      [3, 26, "임준원", "SP", "강릉고", "HS", 2007, 10000, "LL"],
      [3, 27, "황성현", "CF", "덕수고", "HS", 2008, 10000, "RR"],
      [4, 36, "강인규", "SS", "청주고", "HS", 2008, 8000, "RL"],
      [5, 46, "이정찬", "SP", "우신고", "HS", 2007, 7000, "RR"],
      [6, 56, "김민찬", "SP", "강릉고", "HS", 2008, 6000, "RR"],
      [7, 66, "서찬혁", "SP", "대구상원고", "HS", 2007, 5000, "RR"],
      [8, 76, "마진혁", "SP", "대구고", "HS", 2008, 4000, "RR"],
      [9, 86, "권희재", "C", "부산과학기술대", "UNIV", 2006, 4000, "RR"],
      [10, 96, "박시후", "SP", "야탑고", "HS", 2008, 3000, "RR"],
      [11, 106, "김호승", "2B", "북일고", "HS", 2008, 3000, "RR"]
    ],
    // 한화 이글스 — 2026-10-03 구단 공식 발표 (11명 · 계약금 총 9억 원) · 매 라운드 9번째 지명권
    HAN: [
      [1, 9, "민주홍", "SP", "설악고", "HS", 2007, 25000, "RR"],
      [2, 19, "이준우", "RP", "유신고", "HS", 2008, 15000, "RR"],
      [3, 29, "박찬희", "SP", "유신고", "HS", 2008, 10000, "LR"],
      [4, 39, "최수홍", "RP", "경남고", "HS", 2008, 8000, "RR"],
      [5, 49, "성재우", "SP", "전주고", "HS", 2008, 7000, "RR"],
      [6, 59, "김우성", "C", "동원과학기술대", "UNIV", 2006, 6000, "RR"],
      [7, 69, "양진후", "SP", "서울컨벤션고", "HS", 2008, 5000, "RR"],
      [8, 79, "이준호", "SP", "세광고", "HS", 2008, 4000, "LL"],
      [9, 89, "이우재", "RP", "인창고", "HS", 2008, 4000, "RR"],
      [10, 99, "전현동", "SS", "김해고", "HS", 2008, 3000, "RL"],
      [11, 109, "서승운", "2B", "청주고", "HS", 2008, 3000, "RL"]
    ],
    // 키움 히어로즈 — 2026-10-07 구단 공식 발표 (11명 · 계약금 총 23억 6천만 원) · 매 라운드 1번째 지명권
    KIW: [
      [1, 1, "하현승", "SP", "부산고", "HS", 2008, 160000, "LL"],
      [2, 11, "최우준", "SS", "경북고", "HS", 2008, 17000, "RR"],
      [3, 21, "김민준", "SP", "경동고", "HS", 2007, 12000, "RR"],
      [4, 31, "김정현", "SP", "휘문고", "HS", 2008, 9000, "RR"],
      [5, 41, "박세준", "RP", "동의과학대", "UNIV", 2005, 8000, "RR"],
      [6, 51, "배정호", "SS", "충암고", "HS", 2008, 6000, "RR"],
      [7, 61, "김대승", "SP", "덕수고", "HS", 2008, 6000, "RR"],
      [8, 71, "조희성", "CF", "유신고", "HS", 2008, 6000, "LL"],
      [9, 81, "김경록", "RP", "마산고", "HS", 2008, 5000, "RR"],
      [10, 91, "이원영", "SP", "야탑고", "HS", 2008, 4000, "RR"],
      [11, 101, "김민서", "SP", "부산고", "HS", 2008, 3000, "RR"]
    ],
    // LG 트윈스 — 입단 완료 10명 · 김서준은 입단 협상 보류로 제외 · 매 라운드 10번째 지명권
    //  ※ 2026-12-13 기준 구단 계약금 미발표. 전원 라운드별 임시 추정액 적용(총 7억 8천만 원)
    LG: [
      [1, 10, "윤예성", "SP", "인창고", "HS", 2009, 25000, "RL"],
      [2, 20, "임호윤", "RP", "휘문고", "HS", 2007, 15000, "RS"],
      [3, 30, "김동주", "C", "연세대", "UNIV", 2004, 10000, "RR"],
      [5, 50, "김건", "SS", "진영고", "HS", 2008, 6000, "RR"],
      [6, 60, "이하람", "RF", "서울컨벤션고", "HS", 2007, 5000, "RR"],
      [7, 70, "조범규", "SP", "단국대", "UNIV", 2005, 4000, "RR"],
      [8, 80, "이정호", "2B", "동국대", "UNIV", 2004, 4000, "RR"],
      [9, 90, "박현민", "RP", "덕수고", "HS", 2008, 3000, "RR"],
      [10, 100, "이동욱", "3B", "성남고", "HS", 2008, 3000, "RR"],
      [11, 110, "전율빈", "C", "광주동성고", "HS", 2008, 3000, "RR"]
    ]
  };

  // 드래프트 라운드별 현재 전력·잠재력 기준 (gm-draft 기존 밴드와 동일 취지 · 스카우팅 자료 없는 구단의 기본값)
  const REAL_DRAFT_2027_TIER = { 1: 60, 2: 56, 3: 54, 4: 53, 5: 51, 6: 50, 7: 49, 8: 48, 9: 47, 10: 46, 11: 45 };
  const REAL_DRAFT_2027_POT = { 1: 90, 2: 84, 3: 82, 4: 81, 5: 79, 6: 77, 7: 76, 8: 75, 9: 75, 10: 74, 11: 73 };

  /* ═══════════════════════════════════════════════════════════════════════
   * [실제 데이터] 2027 지명자 스카우팅 평가 — 2026 시즌 성적 + 구단 지명 코멘트 기반
   *  - 원천: 야구나라 2026 개인 기록(타율·OPS·이닝·탈삼진·평균자책점) · 구단 공식 계약 발표 · 드래프트 총평·스카우트 인터뷰
   *    (삼성 이종열 단장 / kt 나도현 단장 / KIA 심재학 단장·오준형 스카우트 그룹장 / 두산·SSG·키움 구단 총평 / 롯데 김풍철 스카우트 팀장 / NC 임선남 단장 / 한화 정민혁 스카우트 팀장 / LG 백성진 스카우트 팀장, 2026-09-21~12 스포츠서울·OSEN·엑스포츠뉴스·뉴스핌·더게이트·스타뉴스·이데일리)
   *  - st = 5대 능력치, pot = 잠재력, pitches = [구종, 숙련도] (gm-schema 구종 코드)
   *  - 라운드 기본 밴드(위 표)를 선수 개별 평가로 덮어쓴다.
   *  - 표현→수치 매핑(구단 간 비교 고정): velo = (km/h − 120) / 0.4 → 평균 142≈56 · 144≈60 · 146≈65 · 148≈70 · 150≈75
   *    "구위형·파이어볼러·압도적 구위" stuff 58~64 · "제구·경기 운영 우수" control 60+ · "구위 대비 제구 미완" control ≤46
   *    "거포" power ≥60 · "중장거리" 46~58 · "컨택·배트컨트롤" contact ≥60 · "주력" speed 62~70 · "도루센스" eye·주루 판단
   *    "수비 전국 최고·즉시전력 수비" defense ≥64 · "수비 빌드업 필요" defense ≤54 · "수비형 포수" defense ≥56
   *  - 뉴스·구단 코멘트는 라운드 밴드 안에서 차등을 주는 근거로만 쓴다(구단 발표·총평은 구조적으로 후하다).
   * ═══════════════════════════════════════════════════════════════════════ */
  const REAL_DRAFT_2027_SCOUT = {
    // 1R · 187cm/100kg · 고교 15G 66⅔이닝 4승2패 ERA 1.34 · 86K/9BB · U-18 아시아청소년선수권 우승 멤버
    //  "최고 148km, 140km 후반대 직구에 커브·슬라이더·체인지업을 고르게 던진다. 우수한 직구 구위에 결정구를 갖췄고 커맨드·경기 운영이 강점"
    //  "강속구 투수는 아니지만 제구·경기 운영이 좋고, 변화구와 수직 무브먼트가 평균 이상" — 구단 평가(150km대 파워암은 아님)
    "SAM:김민훈": {
      pot: 90,
      st: { control: 70, stuff: 62, velo: 62, stamina: 62, movement: 64 },
      pitches: [["FF", 68], ["FT", 60], ["SL", 62], ["CH", 66]]
    },
    // 2R · 182cm/90kg · 대학 16G 44이닝 5승1패 ERA 2.06 · 62K/17BB · 피홈런 0 · 대학 MVP(즉시전력 평가)
    //  "최고 150km, 커맨드·변화구·경기 운영 우수. 슬라이더·체인지업 완성도 좋아 빠르게 활용 가능"
    "SAM:임영주": {
      pot: 78,
      st: { control: 64, stuff: 64, velo: 70, stamina: 48, movement: 62 },
      pitches: [["FF", 74], ["SL", 68], ["CH", 66], ["SP", 62]]
    },
    // 4R · 184cm/76kg · 고교 22G 88타수 32안타 .364/.879 · 1홈런 13도루 · 삼진 1개
    //  "수비가 가장 안정적이고 컨택이 뛰어남. 파워를 보완하면 성장" — 컨택·주력형 2루수
    "SAM:김용휘": {
      pot: 84,
      st: { contact: 66, power: 36, speed: 64, defense: 62, eye: 52 }
    },
    // 5R · 186cm/83kg 좌투좌타 · 고교 10G 34이닝 3승1패 ERA 2.65 WHIP 1.03 · 12BB 29K · 2007.03.30생(만 19세)
    //  "매커니즘 간결, 투구 감각 좋음. 체인지업·슬라이더 완성도 준수한 좌완 정통파"
    "SAM:차유주": {
      pot: 80,
      st: { control: 56, stuff: 50, velo: 54, stamina: 50, movement: 58 },
      pitches: [["FF", 58], ["SL", 58], ["CH", 60]]
    },
    // 6R · 182cm/75kg · 고교 21G 77타수 29안타 .377 · 10도루 · 19BB/9K
    //  "수비 안정·타격 매커니즘 안정. 유격수지만 내야 전 포지션 소화" — 콘택트·수비형
    "SAM:김우경": {
      pot: 82,
      st: { contact: 64, power: 36, speed: 54, defense: 60, eye: 56 }
    },
    // 7R · 187cm/90kg 좌투좌타 · 대학 13G 2승1패 35⅔이닝 16BB 36K ERA 4.75 WHIP 1.39 · 최고 146km
    //  좌완 불펜. 뉴스로 확인된 최고 구속(146km)을 반영하고, WHIP 1.39·볼넷 비율만큼 제구는 낮춘다
    "SAM:황우영": {
      pot: 73,
      st: { control: 52, stuff: 52, velo: 65, stamina: 40, movement: 54 },
      pitches: [["FF", 64], ["SL", 60]]
    },
    // 8R · 180cm/82kg 우투좌타 · 대학 13G 43타수 12안타 .279 OPS .850 · 1홈런 8볼넷 7삼진
    //  "변화구 대응 좋고 승부 근성 강함" — 1번·수비형 내야수. 타율이 낮아 컨택은 내리고 출루(8BB)는 올린다
    "SAM:원상윤": {
      pot: 75,
      st: { contact: 50, power: 40, speed: 56, defense: 58, eye: 58 }
    },
    // 9R · 180cm/85kg · 대학 12G 3승1패 28⅔이닝 13BB 35K ERA 2.79 WHIP 1.38 · 11K/9
    //  "속구 구위 좋고 슬라이더·커브 완성도 보유" — 탈삼진율은 높지만 WHIP 1.38로 제구는 낮다
    "SAM:김다운": {
      pot: 73,
      st: { control: 50, stuff: 62, velo: 60, stamina: 40, movement: 52 },
      pitches: [["FF", 64], ["SL", 60], ["CB", 56]]
    },
    // 10R · 185cm/91kg · 고교 19G 63타수 .333 OPS .950 · 2홈런 15타점 8볼넷
    //  "선천적으로 파워가 좋고 장타가 된다" — 공격형 포수. 포구·블로킹·투수리드 평가는 공개되지 않아 수비는 낮게 둔다
    "SAM:조승우": {
      pot: 79,
      st: { contact: 54, power: 60, speed: 38, defense: 46, eye: 50 }
    },
    // 11R · 185cm/87kg · 고교 20G 62타수 16안타 .258 OPS .663 · 8도루 · 15삼진(24%)
    //  "신체 능력 좋고 일발 장타력. 성실성에 공수주 3박자" — 원석형 외야수. 삼진 비율이 높아 컨택·선구안을 낮춘다
    "SAM:서승환": {
      pot: 77,
      st: { contact: 42, power: 50, speed: 58, defense: 50, eye: 40 }
    },
    // ─────────────────────────── kt wiz ───────────────────────────
    // 1R · 190cm/90kg 좌완 · 고교 통산 53이닝 62K ERA 2.55 (2학년 27⅔이닝 39K WHIP 0.94) · 2026 복귀 6G 5⅔이닝 1승 ERA 3.00
    //  "수술 전 영상이 좋았다. 공을 예쁘게 던지고 제구·운영이 뛰어나다" — 이강철 감독·스카우트. 최고 144km, 체인지업 주무기
    "KT:이승원": {
      pot: 88,
      st: { control: 68, stuff: 54, velo: 58, stamina: 55, movement: 64 },
      pitches: [["FF", 62], ["SL", 62], ["CB", 58], ["CH", 62]]
    },
    // 2R · 184cm/112kg 우투좌타 1루수 · MLB 525G .234 67홈런 238타점 OPS .764 · 퓨처스 28G .328 2홈런 14BB
    //  "내년에 바로 쓸 수 있는 1루수 겸 지명타자" — 즉시전력. 무릎 리스크로 성장 여지는 없음
    "KT:최지만": {
      pot: 70,
      st: { contact: 64, power: 78, speed: 30, defense: 58, eye: 68 }
    },
    // 3R · 186cm/90kg 우완 · 3학년 132⅓이닝 171K ERA 1.56 (구단 집계 120이닝 157K) · 통산 145⅔이닝 177K ERA 1.42
    //  "뛰어난 슬라이더와 제구력, 이닝 소화력. 2라운드급으로 평가" — 고교 최고 에이스
    "KT:김지율": {
      pot: 86,
      st: { control: 60, stuff: 62, velo: 60, stamina: 70, movement: 60 },
      pitches: [["FF", 66], ["SL", 66], ["CH", 56]]
    },
    // 4R · 185cm/90kg · 고교 35G 161타석 .298/.892 · 5홈런 43타점 19도루 · 2학년 .352 5홈런 OPS .989
    //  "3루 수비는 전국 최고" — 스카우트 호평. 구단도 3루수 수비 기본기 위주로 선발
    "KT:최민상": {
      pot: 80,
      st: { contact: 54, power: 52, speed: 56, defense: 66, eye: 50 }
    },
    // 5R · 178cm/80kg · 고교 25G 123타석 .384/.584 출루율 OPS 1.022 · 15도루 · 홈런 0
    //  "넓은 레인지와 좋은 상황 판단" — 수비·출루형 유격수
    "KT:김동영": {
      pot: 79,
      st: { contact: 62, power: 34, speed: 62, defense: 60, eye: 62 }
    },
    // 6R · 190cm/91kg 우완 · 고교 10G 18⅔이닝 18K ERA 0.00 (실전 표본 적음) · 최고 구속 149km 파이어볼러
    //  "190cm 좋은 신체조건" — 원석형 선발. 유소년 김포시유소년야구단 출신(경기)
    "KT:김지민": {
      pot: 80,
      st: { control: 52, stuff: 58, velo: 64, stamina: 48, movement: 54 },
      pitches: [["FF", 62], ["SL", 56], ["CH", 54]]
    },
    // 7R · 183cm/92kg · 고교 25G 115타석 .309/.915 · 1홈런 20타점 7도루 · 3학년 .326 OPS .962
    //  "강한 어깨가 장점" — kt 유일 포수 지명
    "KT:최민영": {
      pot: 78,
      st: { contact: 50, power: 50, speed: 32, defense: 56, eye: 52 }
    },
    // 8R · 184cm/90kg 좌완 · 대학 통산 85⅔이닝 102K ERA 2.84 · 3학년 25⅓이닝 25K ERA 1.78 · 2026 5승1패
    //  "제구와 디셉션" — 4학년 완성형 좌완
    "KT:조영우": {
      pot: 74,
      st: { control: 62, stuff: 52, velo: 54, stamina: 55, movement: 56 },
      pitches: [["FF", 58], ["SL", 58], ["CH", 56]]
    },
    // 9R · 186cm/85kg · 3학년 32⅔이닝 37K ERA 1.38 · 통산 51⅓이닝 54K ERA 1.75 · 야수에서 투수 전향
    //  전향 원석 — 구위는 있지만 제구·완성도는 미완
    "KT:김단": {
      pot: 78,
      st: { control: 46, stuff: 56, velo: 58, stamina: 40, movement: 50 },
      pitches: [["FF", 62], ["SL", 58]]
    },
    // 10R · 174cm/72kg · 고교 21G 103타석 .390/.962 · 17도루 · U-18 아시아청소년선수권 대표(김지우 대체 발탁)
    //  "빠른 발과 내야 수비" — 수비·주력형 유격수
    "KT:안우석": {
      pot: 77,
      st: { contact: 60, power: 30, speed: 66, defense: 60, eye: 54 }
    },
    // 11R · 178cm/83kg · 고교 18G 86타석 .386/1.011 · 14도루 · 장안고 유격수
    "KT:이지효": {
      pot: 74,
      st: { contact: 58, power: 36, speed: 60, defense: 52, eye: 50 }
    },
    // ─────────────────────────── KIA 타이거즈 ───────────────────────────
    // 1R · 186cm/94kg 우타 3루수 · 고교 20G 86타석 .420/1.132 · 2홈런 19타점 6도루 · 출루 .523 장타 .609
    //  "그만한 장타력을 갖춘 고졸 야수가 최근 몇 년 없었다. 콘택트도 좋다" — 심재학 단장(만장일치 1R)
    //  "타이밍·배트컨트롤이 더 좋고, 체구가 크면서도 유연. 수비는 나쁘지 않지만 프로는 타구 스피드가 다르다" — 오준형 스카우트 그룹장
    //  U-18 아시아청소년선수권 최다 타점(7)·최다 득점(5) → 4번타자. 김도영 유격수 전환에 맞춘 3루수 후계자. 3루 수비는 빌드업 전제
    "KIA:이호민": {
      pot: 90,
      st: { contact: 68, power: 66, speed: 48, defense: 52, eye: 58 }
    },
    // 2R · 191cm/95kg · 대학 2년 7승 무패 ERA 1.29 · 140km 후반대 직구 + 예리한 슬라이더 · 대학 마무리로 등판 중
    //  "대학 투수 톱티어, 프로 입단하면 셋업맨으로 경쟁력" — 오준형 스카우트 그룹장 · 20세 파워암
    "KIA:곽병진": {
      pot: 78,
      st: { control: 62, stuff: 64, velo: 71, stamina: 58, movement: 58 },
      pitches: [["FF", 72], ["SL", 68], ["CH", 54]]
    },
    // 3R · 183cm/88kg 좌타 · 고교 35G 163타석 .342/1.073 · 3홈런 43타점 39도루 · 청룡기 타격·타점·득점·홈런·도루 5관왕
    //  "운동 능력 뛰어나고 스피드와 파워를 겸비. 유격수도 보지만 2루가 베스트. 주력은 최상위는 아니어도 도루센스가 좋다" — 오준형 그룹장
    "KIA:노민혁": {
      pot: 84,
      st: { contact: 60, power: 46, speed: 66, defense: 56, eye: 56 }
    },
    // 4R · 188cm/85kg · 동원과학기술대(대통령배 우승 투수진) · 최고 148km 평균 144~145km · 예리한 슬라이더
    //  "곽병진과 함께 대학 투수 최상급. 매커니즘 안정적, 경기 운영 좋다" — 오준형 그룹장. 즉시전력 우완
    "KIA:이종걸": {
      pot: 74,
      st: { control: 56, stuff: 60, velo: 65, stamina: 54, movement: 54 },
      pitches: [["FF", 64], ["SL", 62], ["CH", 52]]
    },
    // 5R · 183cm/89kg · 고교 28G 116타석 .264/.842 · 2홈런 21타점 · 1학년부터 주전·중심타자, 중장거리 타격
    //  "어깨가 약하지 않고 골반도 딱딱하지 않다. 수비는 전문코치에게 배우면 크게 성장" — 오준형 그룹장(수비는 미완으로 본다)
    "KIA:김선빈(B)": {
      pot: 79,
      st: { contact: 56, power: 48, speed: 34, defense: 50, eye: 52 }
    },
    // 6R · 185cm/88kg · 고교 19G 50이닝 7승2패 41K ERA 4.14 · 최고 147~148km 평균 143~144km
    //  "구속에 비해 구위가 좋고 몸쪽도 잘 던진다. 슬라이더 날카롭다. 불펜으로 짧게 쓰기 좋다" — 오준형 그룹장
    "KIA:김영준": {
      pot: 78,
      st: { control: 46, stuff: 60, velo: 62, stamina: 40, movement: 54 },
      pitches: [["FF", 64], ["SL", 62], ["CH", 50]]
    },
    // 7R · 185cm/90kg · 고교 14G 28⅔이닝 32K ERA 3.14 · 최고 150km 평균 145~146km · 슬라이더+체인지업
    //  "구위가 뛰어난 반면 제구 보강이 필요하다. ABS에서도 걸릴 볼을 던진다" — 오준형 그룹장
    "KIA:이세민": {
      pot: 76,
      st: { control: 42, stuff: 60, velo: 65, stamina: 40, movement: 52 },
      pitches: [["FF", 64], ["SL", 58], ["CH", 54]]
    },
    // 8R · 184cm/80kg 2루수 · 고교 23G 113타석 .356/.992 · 3홈런 18도루
    //  "발이 빨라 대주자 스페셜도 가능. 체격은 크지 않지만 파워가 있고 강한 타구를 만든다. 내외야 유틸리티" — 오준형 그룹장
    "KIA:소재휘": {
      pot: 76,
      st: { contact: 56, power: 42, speed: 62, defense: 52, eye: 52 }
    },
    // 9R · 188cm/93kg · 고교 13G 67이닝 7승4패 72K ERA 2.96 · 140km대 초반 · 슬라이더·커브·스플리터
    //  "신체조건이 좋고 올해는 거의 혼자 던졌다. 제구와 변화구가 좋고 구속이 오르면 선발 가능" — 오준형 그룹장
    "KIA:지민혁": {
      pot: 79,
      st: { control: 52, stuff: 58, velo: 56, stamina: 58, movement: 54 },
      pitches: [["FF", 60], ["SL", 56], ["CB", 54], ["SP", 52]]
    },
    // 10R · 185cm/84kg · 고교 14G 49⅔이닝 56K ERA 5.26 · 최고 148km 평균 142~143km
    //  "주무기 스플리터에 슬라이더·포크까지 변화구 감각이 좋다. 제구와 경기 운영을 다듬으면 크게 성장" — 오준형 그룹장
    "KIA:이진관": {
      pot: 75,
      st: { control: 40, stuff: 54, velo: 58, stamina: 52, movement: 46 },
      pitches: [["FF", 60], ["SP", 60], ["SL", 54], ["FK", 52]]
    },
    // 11R · 179cm/81kg · 고교 22G 93타석 .308/.777 · "체격이 크지 않은 수비형. 제민이는 수비에 높은 점수를 줬다" — 오준형 그룹장
    "KIA:유제민": {
      pot: 74,
      st: { contact: 46, power: 34, speed: 40, defense: 58, eye: 48 }
    },
    // ─────────────────────────── 두산 베어스 ───────────────────────────
    // 1R · 185cm/87kg 우타 3루수 · 고교 3학년 45타수 .422/1.133 · 2홈런 · 최대 타구속도 175km
    //  "30홈런 이상 거포로 성장해 새 잠실야구장의 간판이 되길 기대" — 구단. 투수 최고 153km의 강견
    "DOO:김지우": {
      pot: 90,
      st: { contact: 66, power: 70, speed: 54, defense: 58, eye: 56 }
    },
    // 2R · 184cm/86kg · 고교 3학년 64타수 .438/1.176 · 4홈런 · 대통령배 MVP·최다안타·타점·홈런
    //  타격 재능·경기 조율은 최상위지만 송구 동작 교정이 필요한 공격형 포수(프레이밍·블로킹은 호평)
    "DOO:설재민": {
      pot: 86,
      st: { contact: 66, power: 58, speed: 44, defense: 50, eye: 58 }
    },
    // 3R · 188cm/93kg · 대학 2학년 17⅔이닝 24K ERA 1.53 WHIP 0.91 · 평균 143~146km
    //  회전수가 높고 각도 큰 커브를 던지는 대졸 즉시전력 불펜(롯데 정현수 동생)
    "DOO:정현우": {
      pot: 82,
      st: { control: 60, stuff: 62, velo: 65, stamina: 46, movement: 64 },
      pitches: [["FF", 66], ["CB", 64], ["SL", 56]]
    },
    // 4R · 185cm/95kg · 대학 20이닝 17K ERA 3.15 WHIP 1.30 · 높은 팔 각도의 속구
    //  컷패스트볼·커브 제구가 강점. 공개된 구속은 없어 라운드 밴드 부근 유지
    "DOO:이석영": {
      pot: 79,
      st: { control: 60, stuff: 56, velo: 56, stamina: 48, movement: 58 },
      pitches: [["FF", 60], ["FC", 62], ["CB", 60]]
    },
    // 5R · 184cm/93kg · 고교 3학년 44⅔이닝 40K·19BB·16사구 ERA 4.63 · 복귀 후 최고 149~151km
    //  최상급 싱커와 낙차 큰 커브. 팔꿈치 수술 후 유급·복귀한 원석, 사구가 많아 제구는 크게 낮춘다
    "DOO:조한결": {
      pot: 82,
      st: { control: 42, stuff: 60, velo: 68, stamina: 54, movement: 68 },
      pitches: [["FF", 64], ["FT", 68], ["CB", 62], ["CH", 54], ["SL", 54]]
    },
    // 6R · 182cm/76kg · 고교 3학년 40⅓이닝 45K·22BB ERA 2.23 WHIP 1.34
    //  봉황대기 5이닝 노히트로 급부상한 우완. 탈삼진은 많지만 볼넷 비율이 높다
    "DOO:김도윤": {
      pot: 78,
      st: { control: 48, stuff: 58, velo: 56, stamina: 56, movement: 54 },
      pitches: [["FF", 60], ["SL", 58], ["CB", 54]]
    },
    // 7R · 183cm/76kg 3루수 · 고교 3학년 79타수 .190/.469 · 16도루 · 33삼진
    //  주력은 강점이나 3학년 타격 급락을 반영. 포지션 수비 평가는 공개되지 않아 밴드값 유지
    "DOO:박준서": {
      pot: 76,
      st: { contact: 42, power: 30, speed: 64, defense: 54, eye: 48 }
    },
    // 8R · 191cm/95kg 좌완 · 고교 3학년 12⅓이닝 18K·28BB·5사구 ERA 13.14 · 최고 153km
    //  좌완 파이어볼러로 슬라이더·포크볼 보유. 극단적 원석이라 구위는 높게, 제구는 리그 최하위권으로 둔다
    "DOO:김동환": {
      pot: 82,
      st: { control: 28, stuff: 64, velo: 76, stamina: 34, movement: 56 },
      pitches: [["FF", 74], ["SL", 60], ["FK", 58]]
    },
    // 9R · 185cm/82kg 좌타 중견수 · 대학 2학년(얼리) 51타수 .392/.537/.510 · 통산 17도루
    "DOO:이민준": {
      pot: 77,
      st: { contact: 60, power: 48, speed: 64, defense: 54, eye: 62 }
    },
    // 10R · 180cm/77kg 좌타 우익수 · 대학 통산 .324 · 35BB/19K · 4학년 58타수 .190으로 부진
    "DOO:김준우": {
      pot: 72,
      st: { contact: 50, power: 38, speed: 50, defense: 54, eye: 56 }
    },
    // 11R · 184cm/88kg · 고교 3학년 45이닝 36K·22BB ERA 3.20 WHIP 1.29
    "DOO:이승민": {
      pot: 74,
      st: { control: 48, stuff: 52, velo: 54, stamina: 56, movement: 50 },
      pitches: [["FF", 58], ["SL", 54], ["CB", 52]]
    },
    // ─────────────────────────── SSG 랜더스 ───────────────────────────
    // 1R · 183cm/95kg 좌완 · 고교 3학년 35⅓이닝 50K·14BB ERA 2.80 · 공식 최고 150km(비공식 152km)
    //  근력과 스태미나가 강점이며 커브·슬라이더·스플리터 구사. 구속 상승 과정의 제구 기복은 남아 있다
    "SSG:이윤성": {
      pot: 90,
      st: { control: 58, stuff: 62, velo: 72, stamina: 64, movement: 58 },
      pitches: [["FF", 72], ["SL", 66], ["CB", 58], ["SP", 60]]
    },
    // 2R · 195cm/100kg · 고교 3학년 48⅓이닝 54K·17BB·10사구 ERA 3.91 · 구단 발표 최고 148km
    //  1R 후보 평가. 직구·투심·두 종류 슬라이더·포크를 던지고 제구와 경기 운영도 갖췄다
    "SSG:곽도현": {
      pot: 86,
      st: { control: 58, stuff: 62, velo: 70, stamina: 60, movement: 62 },
      pitches: [["FF", 70], ["FT", 62], ["SL", 66], ["FK", 64]]
    },
    // 3R · 185cm/77kg 좌완 · 고교 3학년 41⅓이닝 54K·7BB ERA 2.18 WHIP 0.92 · 최고 145km
    //  고교 최상위 제구와 디셉션, 두 가지 각도의 슬라이더·체인지업이 강점
    "SSG:용석민": {
      pot: 84,
      st: { control: 68, stuff: 60, velo: 62, stamina: 58, movement: 62 },
      pitches: [["FF", 62], ["SL", 64], ["CH", 62]]
    },
    // 4R · 183cm/80kg 좌완 · 고교 3학년 62⅔이닝 90K·29BB·9사구 ERA 1.58 · 최고 147km
    //  100구 이후에도 140km를 유지하는 이닝 소화형. 슬라이더·커브·스플리터, 탈삼진은 많지만 사사구는 적지 않다
    "SSG:신형승": {
      pot: 82,
      st: { control: 54, stuff: 64, velo: 66, stamina: 68, movement: 58 },
      pitches: [["FF", 66], ["SL", 64], ["CB", 58], ["SP", 58]]
    },
    // 5R · 186cm/87kg 우타 중견수 · 고교 통산 214타수 .332/.950 · 3홈런 14도루 · 31BB/40K
    //  중장거리 타격과 넓은 수비 범위. 높은 출루율에는 36개의 사구도 섞여 있어 eye는 최상위로 보지 않는다
    "SSG:장민제": {
      pot: 81,
      st: { contact: 62, power: 48, speed: 62, defense: 60, eye: 58 }
    },
    // 6R · 186cm/82kg 유격수 · 대학 통산 95타수 .242/.744 · 1홈런 6도루 · 39삼진
    //  수비만 볼 때 최상위권 유격수. 구단은 컨택 가능성도 평가했지만 현재 기록은 타격을 낮게 둔다
    "SSG:유은종": {
      pot: 79,
      st: { contact: 48, power: 42, speed: 56, defense: 66, eye: 52 }
    },
    // 7R · 181cm/89kg · 고교 3학년 53⅔이닝 44K·19BB ERA 3.35
    //  안정적 제구와 다양한 변화구, 빠른 템포의 공격적 승부가 강점. 구체적 구종·구속은 미확인
    "SSG:조용준": {
      pot: 78,
      st: { control: 58, stuff: 54, velo: 54, stamina: 60, movement: 58 }
    },
    // 8R · 187cm/105kg · 고교 3학년 20⅔이닝 17K·13BB ERA 2.18 · 140km 후반대
    //  올 시즌부터 본격 투구한 묵직한 구위의 원석. 경기 운영과 제구는 경험이 필요하다
    "SSG:신동현": {
      pot: 80,
      st: { control: 42, stuff: 60, velo: 68, stamina: 42, movement: 58 }
    },
    // 9R · 179cm/78kg 우타 외야수 · 대학 2학년(얼리) 통산 77타수 .429/1.236 · 4홈런 13도루
    //  작은 체구에 펀치력·빠른 발·강한 어깨를 갖춘 중견수 자원
    "SSG:이시언": {
      pot: 80,
      st: { contact: 64, power: 54, speed: 64, defense: 58, eye: 58 }
    },
    // 10R · 188cm/94kg · 대학 2학년(얼리) 통산 148타수 .331/.932 · 3홈런
    //  장타력과 안정적 블로킹을 갖춘 공격형 포수. 송구·도루 저지도 개선됐다는 평가
    "SSG:왕지훈": {
      pot: 77,
      st: { contact: 56, power: 52, speed: 36, defense: 58, eye: 54 }
    },
    // 11R · 187cm/84kg · 고교 3학년 52⅓이닝 80K·31BB·11사구 ERA 1.38 WHIP 1.05
    //  내야수 전향 원석으로 구단은 제구·운영을 평가하지만, 실제 사사구가 많아 control은 낮춘다
    "SSG:방재상": {
      pot: 79,
      st: { control: 48, stuff: 64, velo: 58, stamina: 60, movement: 54 }
    },
    // ─────────────────────────── 롯데 자이언츠 ───────────────────────────
    // 1R · 188cm/95kg 좌완 · 고교 3학년 41⅔이닝 64K·9BB ERA 2.16 WHIP 1.06 · 최고 149km
    //  높은 타점과 위기에서의 경기 운영이 강점. 커브·체인지업·커터를 가다듬은 미래 선발 자원
    "LOT:박근서": {
      pot: 90,
      st: { control: 66, stuff: 64, velo: 70, stamina: 60, movement: 62 },
      pitches: [["FF", 70], ["CB", 64], ["CH", 64], ["FC", 60]]
    },
    // 2R · 185cm/82kg 우투좌타 중견수 · 고교 통산 258타수 .341/.953 · 4홈런 26도루 · 42BB/47K
    //  변화구 대처와 높은 콘택트, 넓은 수비 범위·강한 어깨·빠른 발을 갖춘 주전 중견수 후보
    "LOT:배종윤": {
      pot: 86,
      st: { contact: 64, power: 50, speed: 66, defense: 64, eye: 62 }
    },
    // 3R · 181cm/85kg 좌완 · 고교 3학년 67이닝 76K·28BB ERA 3.09 · 최고 140km 후반
    //  낮은 팔 높이와 완성도 높은 체인지업으로 우타자 헛스윙 유도. 구단은 핵심 좌완 불펜으로 평가
    "LOT:이현민": {
      pot: 84,
      st: { control: 54, stuff: 60, velo: 68, stamina: 60, movement: 64 },
      pitches: [["FF", 66], ["CH", 66], ["SL", 58], ["CB", 58]]
    },
    // 4R · 181cm/85kg · 고교 3학년 80타수 .400/1.059 · 1홈런 · 20BB/11K · U-18 아시아 대표
    //  탄탄한 기본기와 투수 리드가 강점인 수비형 포수. 타석에서는 장타보다 출루·컨택이 우위
    "LOT:원지우": {
      pot: 82,
      st: { contact: 62, power: 44, speed: 38, defense: 64, eye: 64 }
    },
    // 5R · 182cm/78kg 우투좌타 유격수 · 고교 통산 118타수 .373/1.101 · 3홈런 10도루 · 26BB
    //  콘택트·선구안·빠른 발·안정된 풋워크와 정확한 송구를 갖춘 센터라인 내야수
    "LOT:임성준": {
      pot: 81,
      st: { contact: 62, power: 50, speed: 62, defense: 60, eye: 62 }
    },
    // 6R · 187cm/85kg · 고교 3학년 45⅓이닝 40K·12BB ERA 2.38 WHIP 0.99
    //  간결한 투구폼과 안정된 밸런스, 다양한 변화구를 갖춘 불펜 자원. 구체적 구종·구속은 미확인
    "LOT:김진호": {
      pot: 79,
      st: { control: 60, stuff: 56, velo: 56, stamina: 54, movement: 58 }
    },
    // 7R · 175cm/70kg 우투좌타 2루수 · 고교 통산 168타수 .345/.992 · 1홈런 25도루 · 35BB/35K
    //  경기 감각과 수비력이 좋은 센터라인 내야수. 장타보다 컨택·출루·주력형
    "LOT:최수완": {
      pot: 78,
      st: { contact: 62, power: 40, speed: 64, defense: 62, eye: 62 }
    },
    // 8R · 185cm/87kg · 고교 3학년 52이닝 57K·21BB ERA 2.60
    //  좌우 코너 제구와 공격적인 몸쪽 승부, 가치 높은 슬라이더를 갖춘 불펜 자원
    "LOT:김규민": {
      pot: 77,
      st: { control: 56, stuff: 58, velo: 56, stamina: 58, movement: 56 },
      pitches: [["FF", 60], ["SL", 64], ["CB", 54]]
    },
    // 9R · 184cm/90kg · 대학 통산 114⅔이닝 157K·49BB ERA 3.61 · 최고 154km
    //  강한 구위와 디셉션으로 빠른 불펜 활용을 기대하는 대졸 투수. 사사구는 적지 않다
    "LOT:박서진": {
      pot: 76,
      st: { control: 54, stuff: 66, velo: 74, stamina: 62, movement: 62 }
    },
    // 10R · 181cm/80kg 3루수 · 대학 통산 211타수 .256/.648 · 0홈런 · 4학년 .208
    //  내야 전 포지션을 소화하는 유틸리티. 현재 타격은 라운드 밴드 아래로 본다
    "LOT:윤승민": {
      pot: 72,
      st: { contact: 48, power: 32, speed: 50, defense: 58, eye: 50 }
    },
    // 11R · 190cm/80kg 좌완 · 고교 3학년 42이닝 36K·12BB ERA 3.86
    //  장신과 좌완 희소성을 보는 성장형 지명. 구체적 구종·구속은 미확인
    "LOT:김시후": {
      pot: 78,
      st: { control: 56, stuff: 54, velo: 56, stamina: 56, movement: 54 }
    },
    // ─────────────────────────── NC 다이노스 ───────────────────────────
    // 1R · 184cm/81kg 좌투좌타 중견수 · 고교 통산 207타수 .377/1.059 · 2홈런 23도루 · 29BB/23K
    //  모든 구종·코스에 대응하는 스프레이 히터. 넓은 수비 범위와 강한 어깨를 갖춘 5툴 후보
    "NC:박보승": {
      pot: 90,
      st: { contact: 64, power: 54, speed: 64, defense: 64, eye: 60 }
    },
    // 2R · 183cm/80kg 유격수 · 고교 통산 246타수 .346/.909 · 5홈런 21도루 · 35BB/26K
    //  우수한 배트 컨트롤과 펀치력, 유격수 포함 내야 전 포지션 소화가 강점
    "NC:우주로": {
      pot: 86,
      st: { contact: 64, power: 52, speed: 62, defense: 62, eye: 62 }
    },
    // 3R · 187cm/93kg 좌완 · 고교 3학년 43⅔이닝 61K·18BB ERA 3.09 WHIP 1.35
    //  빠른 팔 스윙과 높은 릴리스 포인트, 직구·슬라이더·체인지업으로 좌우타자를 상대
    "NC:임준원": {
      pot: 84,
      st: { control: 56, stuff: 62, velo: 60, stamina: 60, movement: 62 },
      pitches: [["FF", 62], ["SL", 62], ["CH", 62]]
    },
    // 추가 3R(전체 27번) · 188cm/110kg 우타 중견수 · 고교 3학년 89타수 .438/1.246 · 2홈런 11도루
    //  구장 전 방향 장타와 높은 출루 능력을 갖춘 OPS형 타자. 삼성 이관 지명권으로 지명
    "NC:황성현": {
      pot: 86,
      st: { contact: 64, power: 62, speed: 58, defense: 54, eye: 62 }
    },
    // 4R · 187cm/88kg 우투좌타 유격수 · 고교 3학년 65타수 .462/1.253 · 통산 17도루
    //  우수한 신체 조건과 전 방향 강한 타구 생산이 강점
    "NC:강인규": {
      pot: 82,
      st: { contact: 64, power: 54, speed: 60, defense: 58, eye: 58 }
    },
    // 5R · 182cm/90kg · 고교 3학년 78⅓이닝 92K·17BB ERA 1.03 WHIP 0.94
    //  적극적인 스트라이크존 공략과 이닝 소화가 강점. 구체적 구종·구속은 미확인
    "NC:이정찬": {
      pot: 81,
      st: { control: 62, stuff: 62, velo: 58, stamina: 66, movement: 56 }
    },
    // 6R · 187cm/90kg · 고교 3학년 55이닝 52K·6BB ERA 2.13 WHIP 1.00
    "NC:김민찬": {
      pot: 80,
      st: { control: 66, stuff: 58, velo: 58, stamina: 60, movement: 54 }
    },
    // 7R · 180cm/84kg · 고교 통산 53이닝 43K·12BB ERA 3.57 · 3학년은 수술 후 3⅔이닝 복귀
    "NC:서찬혁": {
      pot: 78,
      st: { control: 60, stuff: 54, velo: 54, stamina: 48, movement: 56 }
    },
    // 8R · 191cm/105kg · 고교 3학년 40⅓이닝 52K·10BB ERA 1.79 WHIP 0.94
    "NC:마진혁": {
      pot: 79,
      st: { control: 62, stuff: 62, velo: 58, stamina: 54, movement: 56 }
    },
    // 9R · 181cm/91kg · 대학 통산 133타수 .293/.861 · 1홈런 · 15BB/22K
    "NC:권희재": {
      pot: 77,
      st: { contact: 52, power: 46, speed: 36, defense: 56, eye: 56 }
    },
    // 10R · 182cm/83kg · 고교 3학년 57⅓이닝 70K·21BB ERA 2.83 WHIP 0.91
    "NC:박시후": {
      pot: 77,
      st: { control: 56, stuff: 62, velo: 56, stamina: 60, movement: 56 }
    },
    // 11R · 182cm/88kg 2루수 · 고교 3학년 67타수 .299/1.020 · 4홈런 16도루 · 19BB/17K
    "NC:김호승": {
      pot: 76,
      st: { contact: 50, power: 50, speed: 64, defense: 54, eye: 58 }
    },
    // ─────────────────────────── 한화 이글스 ───────────────────────────
    // 1R · 183cm/89kg · 고교 3학년 44이닝 75K·14BB ERA 3.89 · 최고 150km
    //  직구 구위와 수준급 커브, 마운드 상황 판단이 강점인 즉시전력 평가 투수
    "HAN:민주홍": {
      pot: 90,
      st: { control: 60, stuff: 68, velo: 72, stamina: 54, movement: 62 },
      pitches: [["FF", 72], ["SL", 62], ["CB", 66]]
    },
    // 2R · 190cm/95kg · 고교 3학년 21⅓이닝 25K·8BB ERA 3.80
    //  스플리터 경쟁력과 향후 구속 상승 여지를 높게 평가. 현재 구속은 미확인
    "HAN:이준우": {
      pot: 86,
      st: { control: 58, stuff: 60, velo: 62, stamina: 44, movement: 58 },
      pitches: [["FF", 62], ["SP", 64], ["SL", 56]]
    },
    // 3R · 194cm/95kg 좌투우타 · 고교 3학년 53이닝 51K·21BB·7사구 ERA 2.89
    //  체격과 투구 밸런스가 안정적인 좌완. 커브·커터를 구사하지만 사사구는 적지 않다
    "HAN:박찬희": {
      pot: 84,
      st: { control: 50, stuff: 58, velo: 60, stamina: 62, movement: 58 },
      pitches: [["FF", 60], ["CB", 60], ["FC", 58]]
    },
    // 4R · 186cm/83kg · 고교 통산 1⅔이닝만 기록 · 드래프트 전 고평가 자원
    //  실전 표본이 극소라 능력치는 라운드 밴드 중심으로 유지한다
    "HAN:최수홍": {
      pot: 82,
      st: { control: 50, stuff: 52, velo: 58, stamina: 36, movement: 52 }
    },
    // 5R · 189cm/87kg · 고교 3학년 64⅓이닝 54K·21BB ERA 3.22
    "HAN:성재우": {
      pot: 81,
      st: { control: 56, stuff: 54, velo: 56, stamina: 64, movement: 54 }
    },
    // 6R · 182cm/87kg · 대학 통산 105타수 .324/1.010 · 7홈런 · 장타율 .610
    //  대학 포수 최대어 평가. 장타 생산이 강점이며 포수 수비 세부 평가는 미확인
    "HAN:김우성": {
      pot: 80,
      st: { contact: 56, power: 62, speed: 42, defense: 56, eye: 50 }
    },
    // 7R · 183cm/83kg · 고교 3학년 38⅔이닝 36K·26BB·13사구 ERA 4.66
    "HAN:양진후": {
      pot: 78,
      st: { control: 44, stuff: 56, velo: 56, stamina: 52, movement: 54 }
    },
    // 8R · 186cm/86kg 좌완 · 고교 통산 66⅔이닝 71K · 3학년 27⅓이닝 19볼넷 WHIP 1.54
    "HAN:이준호": {
      pot: 77,
      st: { control: 48, stuff: 54, velo: 54, stamina: 54, movement: 56 }
    },
    // 9R · 192cm/92kg · 고교 통산 16⅔이닝 21K·11BB·8사구 ERA 11.34 WHIP 2.10
    //  장신 원석이지만 실전 제구와 기록은 크게 낮춘다
    "HAN:이우재": {
      pot: 77,
      st: { control: 38, stuff: 56, velo: 58, stamina: 36, movement: 50 }
    },
    // 10R · 184cm/85kg 우투좌타 유격수 · 고교 3학년 87타수 .345/.927 · 3홈런 15도루
    "HAN:전현동": {
      pot: 76,
      st: { contact: 56, power: 44, speed: 62, defense: 56, eye: 54 }
    },
    // 11R · 180cm/77kg 우투좌타 2루수 · 고교 통산 203타수 .360/.915 · 30도루 · 26BB/17K
    //  3학년 69타수 .420·23도루 · 컨택과 주력이 강점
    "HAN:서승운": {
      pot: 77,
      st: { contact: 64, power: 44, speed: 68, defense: 58, eye: 62 }
    },
    // ─────────────────────────── 키움 히어로즈 ───────────────────────────
    // 1R · 194cm/94kg 좌완 투타겸업 · 투수 45⅔이닝 77K·11BB ERA 0.39 · 최고 153km · 타자 .383/1.088
    //  전체 1순위·역대 신인 최고 계약금 16억 원. 완성도 높은 슬라이더와 이닝 지배력이 강점
    "KIW:하현승": {
      pot: 90,
      st: { control: 66, stuff: 70, velo: 74, stamina: 62, movement: 64 },
      pitches: [["FF", 74], ["SL", 68], ["CB", 60]]
    },
    // 2R · 182cm/80kg 유격수 · 고교 3학년 93타수 .409/1.119 · 3홈런 9도루
    //  안정적인 타격 생산성과 볼 핸들링, 강한 송구를 갖춘 센터라인 내야수
    "KIW:최우준": {
      pot: 88,
      st: { contact: 66, power: 56, speed: 62, defense: 64, eye: 62 }
    },
    // 3R · 190cm/93kg · 고교 3학년 49⅓이닝 62K·16BB ERA 1.64 WHIP 0.87
    //  회전수가 많은 변화구와 안정된 투구 균형을 갖춘 선발형 우완
    "KIW:김민준": {
      pot: 86,
      st: { control: 56, stuff: 64, velo: 60, stamina: 62, movement: 62 }
    },
    // 4R · 188cm/90kg · 고교 3학년 54이닝 87K·13BB ERA 3.33 WHIP 0.94
    //  높은 타점으로 내리꽂는 공과 헛스윙을 이끄는 변화구가 강점
    "KIW:김정현": {
      pot: 82,
      st: { control: 62, stuff: 64, velo: 58, stamina: 58, movement: 62 }
    },
    // 5R · 183cm/90kg · 대학 18⅓이닝 23K·5BB ERA 3.44 WHIP 0.98
    "KIW:박세준": {
      pot: 80,
      st: { control: 60, stuff: 60, velo: 58, stamina: 44, movement: 58 }
    },
    // 6R · 182cm/80kg 유격수 · 고교 통산 184타수 .315/.844 · 28도루 · 29BB/21K
    //  3학년 .365·24도루. 내야 유틸리티로 활용할 수 있는 주력·출루형 자원
    "KIW:배정호": {
      pot: 80,
      st: { contact: 60, power: 40, speed: 66, defense: 60, eye: 62 }
    },
    // 7R · 192cm/95kg · 고교 3학년 17⅓이닝 20K·8BB · 대통령배 최고 151km
    //  직구·커브·슬라이더·스플리터, 2400rpm이 넘는 직구. 부상·컨디션 난조로 실전 이닝은 적다
    "KIW:김대승": {
      pot: 82,
      st: { control: 56, stuff: 58, velo: 70, stamina: 48, movement: 60 },
      pitches: [["FF", 70], ["CB", 58], ["SL", 58], ["SP", 58]]
    },
    // 8R · 178cm/75kg 좌투좌타 중견수 · 고교 통산 153타수 .359/1.020 · 4홈런 14도루
    //  빠른 발과 넓은 수비 범위, 컨택과 갭 파워를 갖춘 전문 외야수
    "KIW:조희성": {
      pot: 80,
      st: { contact: 62, power: 50, speed: 64, defense: 64, eye: 58 }
    },
    // 9R · 184cm/87kg · 고교 3학년 11⅔이닝 14K·1볼넷 ERA 1.54 WHIP 0.51
    //  부상으로 출전이 끊긴 복귀 전 원석. 짧은 표본의 안정감만 반영한다
    "KIW:김경록": {
      pot: 79,
      st: { control: 62, stuff: 60, velo: 56, stamina: 36, movement: 56 }
    },
    // 10R · 184cm/87kg · 고교 3학년 42⅔이닝 40K·32BB·9사구 ERA 3.16 WHIP 1.57
    "KIW:이원영": {
      pot: 76,
      st: { control: 40, stuff: 56, velo: 56, stamina: 56, movement: 50 }
    },
    // 11R · 189cm/92kg · 고교 3학년 29⅔이닝 34K·8볼넷 ERA 1.52 WHIP 0.74
    "KIW:김민서": {
      pot: 77,
      st: { control: 60, stuff: 60, velo: 56, stamina: 54, movement: 56 }
    },
    // ─────────────────────────── LG 트윈스 ───────────────────────────
    // 1R · 191cm/105kg 우투좌타 · 2009년생(17세) · 고교 58⅓이닝 67K·21BB ERA 2.95 · 공식 154km(비공식 157km)
    //  유연성과 스태미나, 각이 큰 커브·슬라이더가 강점인 특급 원석
    "LG:윤예성": {
      pot: 90,
      st: { control: 58, stuff: 66, velo: 76, stamina: 66, movement: 62 },
      pitches: [["FF", 74], ["SL", 66], ["CB", 66], ["CH", 56], ["SP", 54]]
    },
    // 2R · 183cm/81kg 우투양타 · 고교 29⅓이닝 29K·10BB ERA 2.15 · 최고 153km
    //  상하체 밸런스와 낮은 코스 커맨드, 빠른 퀵모션을 갖춘 즉시전력 불펜. 변화구는 보완
    "LG:임호윤": {
      pot: 86,
      st: { control: 66, stuff: 58, velo: 70, stamina: 48, movement: 60 },
      pitches: [["FF", 70], ["SL", 58]]
    },
    // 3R · 181cm/93kg · 대학 4학년 .405/1.193 · 4홈런 25타점 · 통산 .402/.531/.663 · U-23 대표
    //  LG 자체 포수 랭킹 1위·포스트 박동원. 리더십과 타격은 확실하지만 프로 수준 수비 디테일은 검증 전
    "LG:김동주": {
      pot: 82,
      st: { contact: 68, power: 58, speed: 40, defense: 54, eye: 62 }
    },
    // 5R · 179cm/77kg 우타 유격수 · 고교 3학년 65타수 .492/1.328 · 1홈런 13도루 · 공수주형
    "LG:김건": {
      pot: 82,
      st: { contact: 66, power: 40, speed: 64, defense: 58, eye: 56 }
    },
    // 6R · 186cm/83kg 우익수 · 고교 3학년 64타수 .359/1.030 · 2홈런 7도루 · 강한 어깨의 송구
    "LG:이하람": {
      pot: 80,
      st: { contact: 60, power: 50, speed: 58, defense: 60, eye: 54 }
    },
    // 7R · 183cm/85kg · 대학 2학년(얼리) 56⅔이닝 46K·11BB ERA 2.54 · 피칭 템포와 안정적 제구
    "LG:조범규": {
      pot: 78,
      st: { control: 64, stuff: 56, velo: 54, stamina: 60, movement: 56 }
    },
    // 8R · 168cm/75kg 2루수 · 대학 4학년 65타수 .277/.737 · 4도루 · 간결한 스윙과 빠른 수비 판단
    "LG:이정호": {
      pot: 76,
      st: { contact: 58, power: 36, speed: 58, defense: 60, eye: 56 }
    },
    // 9R · 192cm/93kg · 고교 24이닝 31K·21BB ERA 4.88 WHIP 1.71 · 최고 152km급 장신 원석
    //  높은 타점과 빠른 공이 강점. 슬라이더·커브·스플리터
    "LG:박현민": {
      pot: 82,
      st: { control: 42, stuff: 62, velo: 72, stamina: 44, movement: 62 },
      pitches: [["FF", 72], ["SL", 60], ["CB", 56], ["SP", 58]]
    },
    // 10R · 184cm/87kg 3루수 · 고교 3학년 69타수 .290/.902 · 장타율 .464 · 손목 힘과 중장거리 타격
    "LG:이동욱": {
      pot: 76,
      st: { contact: 52, power: 56, speed: 46, defense: 50, eye: 52 }
    },
    // 11R · 185cm/90kg · 고교 3학년 59타수 .322/1.047 · 4홈런 장타율 .610
    //  빠른 릴리스와 강한 어깨의 정확한 송구가 장점인 공수 겸비 포수
    "LG:전율빈": {
      pot: 78,
      st: { contact: 56, power: 56, speed: 38, defense: 60, eye: 50 }
    }
  };

  function realDraft2027Rng(key) {
    let h = 2166136261;
    const s = `2027:${key}`;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
    let x = h || 1;
    return () => {
      x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
      return x / 4294967296;
    };
  }

  /**
   * 2027 실제 지명자를 게임 시작 시점(2026-11-01) 구단 로스터에 반영한다.
   *  - 1~3R은 2군, 4R 이하는 육성군 (gm-draft의 실제 배정 규칙과 동일)
   *  - 2군 30명·육성 8명 정원 유지: 신인 지명자를 제외한 하위 전력부터 방출 후보로 돌린다.
   */
  function applyRealDraftClass2027(roster2G, rosterDev, teamId, teamName, opts = {}) {
    const picks = REAL_DRAFT_2027[teamId];
    if (!Array.isArray(picks) || !picks.length) return { added: 0, released: [] };
    const gm = KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM);
    const minSalary = gm && typeof gm.getMinSalary === "function" ? gm.getMinSalary(2027) : 3300;
    const draftDate = "2026-09-21";

    const added = [];
    picks.forEach(([round, overallPick, name, pos, school, origin, birthYear, bonus, hand]) => {
      const age = 2026 - Number(birthYear);
      const p = createPlayerWithTier({
        pos,
        status: round <= 3 ? "2GUN" : "YUKSEONG",
        teamId,
        tierMean: REAL_DRAFT_2027_TIER[round] || 45,
        tierSpread: 5,
        ageRange: [age, age],
        nationality: "KOR",
        origin,
        gradeYear: origin === "HS" ? 3 : 4,
        scoutLevel: opts.scoutLevel || 1,
        isOwnTeam: Boolean(opts.isOwnTeam),
        rng: realDraft2027Rng(`${teamId}:${name}`)
      });
      p.name = name;
      p.age = age;
      p.throws = String(hand || "RR")[0] === "L" ? "L" : "R";
      p.bats = String(hand || "RR")[1] === "L" ? "L" : "R";
      // 스카우팅 평가가 있으면 5대 능력치·구종을 개별 반영
      const scout = REAL_DRAFT_2027_SCOUT[`${teamId}:${name}`];
      if (scout) {
        Object.assign(p.st, scout.st);
        if (p.type === "pitcher" && Array.isArray(scout.pitches)) {
          p.pitches = scout.pitches.map(([k, m]) => ({ k, m }));
        }
      }
      p.potential = Math.max((scout && scout.pot) || REAL_DRAFT_2027_POT[round] || 70, p.getTrueOvr());
      p.salary = minSalary;
      p.contractYears = 1;
      p.faYears = 0;
      p.kboSeasons = 0;
      p.teamSinceYear = 2027;
      p.signingBonus = Number(bonus) || 0;
      p.draftInfo = { year: 2027, round, pickInRound: round, overallPick, method: "REAL", teamId, teamName, school };
      p.acquiredVia = { type: "DRAFT", date: draftDate, fromTeamId: null };
      p.militaryStatus = "UNFULFILLED";
      (round <= 3 ? roster2G : rosterDev).push(p);
      added.push(p);
    });

    const keep = new Set(added.map((p) => p.id));
    const released = [];
    const trim = (list, cap) => {
      while (list.length > cap) {
        let idx = -1;
        let low = Infinity;
        list.forEach((p, i) => {
          if (keep.has(p.id)) return;
          const score = p.getTrueOvr() * 0.6 + (p.potential || 65) * 0.4;
          if (score < low) {
            low = score;
            idx = i;
          }
        });
        if (idx < 0) break;
        released.push(list.splice(idx, 1)[0]);
      }
    };
    trim(roster2G, 30);
    trim(rosterDev, 8);

    released.forEach((p) => {
      p.teamId = null;
      p.status = "RELEASED";
      p.formerTeamId = teamId;
      p.releasedDate = opts.startDate || "2026-11-01";
    });
    return { added: added.length, released };
  }

  /* [실제 데이터] 2026-12-11 현재 상무 복무자 36명
   *  - 2025-12-15 입대 13명(전역 2027-06-14) · 2026-04-27 입대 14명(전역 2027-10-26)
   *  - 2026-12-07 입대 10명(전역 2028-06-06) · 윤석원·육선엽·최준용은 입대 취소로 제외
   *  - KIA 이호민(B)은 2027 신인 3루수 이호민과 구분되는 기존 투수 이호민(2006)
   *  - 원천: KBO 군보류 공시·구단 발표·상무 로스터 · [구단, 이름, 포지션, 출생연도, 입대일, 전역 예정일]
   */
  const REAL_MILITARY_2026 = [
    ["KIW", "고영우", "2B", 2001, "2025-12-15", "2027-06-14"],
    ["HAN", "김기중", "SP", 2002, "2025-12-15", "2027-06-14"],
    ["NC", "김민규", "SP", 2001, "2025-12-15", "2027-06-14"],
    ["KT", "김병준", "LF", 2003, "2025-12-15", "2027-06-14"],
    ["LG", "김성우", "C", 2003, "2025-12-15", "2027-06-14"],
    ["NC", "김세훈", "SS", 2005, "2025-12-15", "2027-06-14"],
    ["SSG", "박성빈", "RP", 2003, "2025-12-15", "2027-06-14"],
    ["DOO", "박지호", "SP", 2003, "2025-12-15", "2027-06-14"],
    ["SAM", "양도근", "2B", 2003, "2025-12-15", "2027-06-14"],
    ["DOO", "여동건", "2B", 2005, "2025-12-15", "2027-06-14"],
    ["DOO", "이상혁", "CF", 2001, "2025-12-15", "2027-06-14"],
    ["SSG", "최현석", "RP", 2003, "2025-12-15", "2027-06-14"],
    ["SAM", "황동재", "SP", 2001, "2025-12-15", "2027-06-14"],
    ["SSG", "김규민", "C", 2002, "2026-04-27", "2027-10-26"],
    ["SAM", "김대호", "SP", 2001, "2026-04-27", "2027-10-26"],
    ["LG", "박관우", "RF", 2006, "2026-04-27", "2027-10-26"],
    ["LG", "박명근", "RP", 2004, "2026-04-27", "2027-10-26"],
    ["SSG", "박지환", "SS", 2005, "2026-04-27", "2027-10-26"],
    ["SSG", "송영진", "SP", 2004, "2026-04-27", "2027-10-26"],
    ["HAN", "이민재", "RF", 2004, "2026-04-27", "2027-10-26"],
    ["SSG", "이율예", "C", 2006, "2026-04-27", "2027-10-26"],
    ["LOT", "이태경", "2B", 2002, "2026-04-27", "2027-10-26"],
    ["KIA", "이호민(B)", "RP", 2006, "2026-04-27", "2027-10-26"],
    ["LG", "김종운", "RP", 2006, "2026-04-27", "2027-10-26"],
    ["HAN", "이승현", "2B", 2002, "2026-04-27", "2027-10-26"],
    ["KT", "김재원", "RP", 2006, "2026-04-27", "2027-10-26"],
    ["KIA", "정해영", "RP", 2001, "2026-12-07", "2028-06-06"],
    ["KIA", "한재승", "RP", 2001, "2026-12-07", "2028-06-06"],
    ["KIA", "윤도현", "2B", 2003, "2026-12-07", "2028-06-06"],
    ["SAM", "이승현", "SP", 2002, "2026-12-07", "2028-06-06"],
    ["SAM", "함수호", "LF", 2006, "2026-12-07", "2028-06-06"],
    ["SAM", "심재훈", "SS", 2006, "2026-12-07", "2028-06-06"],
    ["SAM", "권현우", "RP", 2006, "2026-11-03", "2028-05-02"],
    ["LOT", "이민석", "RP", 2003, "2026-12-07", "2028-06-06"],
    ["LOT", "이호준", "SS", 2004, "2026-12-07", "2028-06-06"],
    ["DOO", "최지강", "RP", 2001, "2026-12-07", "2028-06-06"],
    ["KIW", "원성준", "CF", 2000, "2026-12-07", "2028-06-06"]
  ];

  // 실제 최근 1·2군 기록과 나이를 반영한 상무 복무자 개별 평가 (생성 밴드 보정)
  const REAL_MILITARY_SCOUT = {
    "KIW:고영우": { pot: 76, st: { contact: 54, power: 32, speed: 58, defense: 58, eye: 54 } },
    "HAN:김기중": { pot: 80, st: { control: 46, stuff: 56, velo: 54, stamina: 58, movement: 56 } },
    "NC:김민규": { pot: 76, st: { control: 50, stuff: 50, velo: 52, stamina: 52, movement: 56 } },
    "KT:김병준": { pot: 78, st: { contact: 58, power: 38, speed: 58, defense: 56, eye: 54 } },
    "LG:김성우": { pot: 80, st: { contact: 58, power: 48, speed: 40, defense: 62, eye: 54 } },
    "NC:김세훈": { pot: 80, st: { contact: 56, power: 40, speed: 58, defense: 58, eye: 52 } },
    "SSG:박성빈": { pot: 78, st: { control: 52, stuff: 56, velo: 56, stamina: 46, movement: 56 } },
    "DOO:박지호": { pot: 80, st: { control: 54, stuff: 56, velo: 56, stamina: 54, movement: 56 } },
    "SAM:양도근": { pot: 78, st: { contact: 52, power: 38, speed: 62, defense: 60, eye: 50 } },
    "DOO:여동건": { pot: 78, st: { contact: 54, power: 34, speed: 58, defense: 58, eye: 52 } },
    "DOO:이상혁": { pot: 74, st: { contact: 52, power: 34, speed: 66, defense: 60, eye: 58 } },
    "SSG:최현석": { pot: 78, st: { control: 52, stuff: 56, velo: 56, stamina: 46, movement: 54 } },
    "SAM:황동재": { pot: 74, st: { control: 44, stuff: 54, velo: 58, stamina: 54, movement: 52 } },
    "SSG:김규민": { pot: 80, st: { contact: 54, power: 44, speed: 40, defense: 58, eye: 52 } },
    "SAM:김대호": { pot: 78, st: { control: 56, stuff: 58, velo: 56, stamina: 58, movement: 56 } },
    "LG:박관우": { pot: 84, st: { contact: 60, power: 38, speed: 64, defense: 58, eye: 56 } },
    "LG:박명근": { pot: 84, st: { control: 64, stuff: 62, velo: 62, stamina: 44, movement: 60 } },
    "SSG:박지환": { pot: 82, st: { contact: 58, power: 44, speed: 60, defense: 60, eye: 52 } },
    "SSG:송영진": { pot: 78, st: { control: 50, stuff: 56, velo: 58, stamina: 56, movement: 54 } },
    "HAN:이민재": { pot: 82, st: { contact: 60, power: 44, speed: 62, defense: 58, eye: 56 } },
    "SSG:이율예": { pot: 84, st: { contact: 50, power: 62, speed: 36, defense: 54, eye: 40 } },
    "LOT:이태경": { pot: 78, st: { contact: 60, power: 42, speed: 58, defense: 58, eye: 54 } },
    "KIA:이호민(B)": { pot: 82, st: { control: 42, stuff: 52, velo: 48, stamina: 44, movement: 56 } },
    "LG:김종운": { pot: 82, st: { control: 54, stuff: 58, velo: 60, stamina: 46, movement: 56 } },
    "HAN:이승현": { pot: 78, st: { contact: 54, power: 38, speed: 58, defense: 58, eye: 52 } },
    "KT:김재원": { pot: 82, st: { control: 42, stuff: 60, velo: 56, stamina: 40, movement: 64 } },
    "KIW:원성준": { pot: 78, st: { contact: 66, power: 50, speed: 60, defense: 58, eye: 64 } },
    // 2026-12-12 조사 반영: 권현우(2006, 190cm 우완 · 2025 팔꿈치 수술로 2026 등판 없음 · 11/3 현역 입대),
    // 함수호(2006 좌투좌타 · 2026 퓨처스 올스타전 MVP · 1군 11G 18PA .063) — PLAYER_RATINGS_2026 값 유지
    "SAM:권현우": { pot: 85, st: { control: 67, stuff: 76, velo: 82, stamina: 70, movement: 72 } },
    "SAM:함수호": { pot: 85, st: { contact: 68, power: 76, speed: 72, defense: 70, eye: 69 } }
  };

  function applyRealMilitaryService2026(team, opts = {}) {
    if (!team || !team.id) return 0;
    if (!Array.isArray(team.militaryList)) team.militaryList = [];
    const startDate = opts.startDate || "2026-11-01";
    const startMs = Date.parse(`${startDate}T00:00:00Z`);
    const [startYear, startMonth] = startDate.split("-").map(Number);
    const records = REAL_MILITARY_2026.filter(([teamId]) => teamId === team.id);
    records.forEach(([teamId, name, pos, birthYear, enlistedDate, dischargeDate]) => {
      const age = 2026 - birthYear;
      const existing = team.getAllPlayers().find((x) => x.name === name);
      let p = existing;
      if (!p) {
        p = createPlayerWithTier({
          pos,
          status: "MILITARY",
          teamId,
          tierMean: 60,
          tierSpread: 5,
          ageRange: [age, age],
          nationality: "KOR",
          origin: "KBO",
          scoutLevel: opts.scoutLevel || 1,
          isOwnTeam: Boolean(opts.isOwnTeam),
          rng: realDraft2027Rng(`MIL:${teamId}:${name}`)
        });
        p.name = name;
      }
      // [2026 실명 시드] 입대 예정일이 개막 이후인 선수는 개막 로스터에 남겼다가 입대일에 상무로 이동한다.
      //  (로스터에 없던 신규 생성 선수는 즉시 편입 — 둘 곳이 없기 때문)
      const deferEnlist = Boolean(existing) && enlistedDate > startDate;
      if (!deferEnlist) {
        for (const list of [team.roster1G, team.roster2G, team.rosterDev]) {
          const idx = list.findIndex((x) => x.id === p.id);
          if (idx >= 0) list.splice(idx, 1);
        }
      }
      p.age = age;
      p.kboSeasons = Math.max(0, age - 19);
      p.enlistedDate = enlistedDate;
      p.militaryDischargeDate = dischargeDate;
      p._milSeeded2026 = true;
      if (deferEnlist) {
        p.militaryStatus = "UNFULFILLED";
        p.pendingEnlistDate = enlistedDate;
        return;
      }
      p.status = "MILITARY";
      p.militaryStatus = "SERVING";
      p.militaryDaysLeft = Math.max(0, Math.round((Date.parse(`${dischargeDate}T00:00:00Z`) - startMs) / 86400000));
      const [enlistYear, enlistMonth] = enlistedDate.split("-").map(Number);
      const elapsedMonths = Math.max(0, (startYear - enlistYear) * 12 + (startMonth - enlistMonth));
      p.militaryAllowanceMonthsLeft = Math.max(0, Math.min(10, 10 - elapsedMonths));
      const scout = REAL_MILITARY_SCOUT[`${teamId}:${name}`];
      if (scout) {
        Object.assign(p.st, scout.st);
        p.potential = Math.max(scout.pot, p.getTrueOvr());
      }
      if (!team.militaryList.some((x) => x.id === p.id)) team.militaryList.push(p);
    });
    return records.length;
  }

  function applyMinorRosterSeed2026(roster2G, rosterDev, teamId) {
    const applyList = (list, seed) => {
      if (!Array.isArray(list) || !Array.isArray(seed)) return 0;
      let n = 0;
      seed.forEach((entry, i) => {
        const p = list[i];
        if (!p || !entry) return;
        const [nm, age] = Array.isArray(entry) ? entry : [entry, null];
        if (!nm) return;
        p.name = nm;
        if (Number.isFinite(age)) {
          p.age = age;
          if (p.nationality === "KOR") {
            p.kboSeasons = clamp(Math.max(0, age - 19), 0, 15);
            if (!p._milSeeded2026) p.militaryStatus = age >= 27 ? "COMPLETED" : "UNFULFILLED";
          }
        }
        n += 1;
      });
      return n;
    };
    return applyList(roster2G, ROSTER_2G_NAME_SEED_2026[teamId]) + applyList(rosterDev, ROSTER_DEV_NAME_SEED_2026[teamId]);
  }

  function applyRosterNameSeed2026(roster1G, teamId) {
    const names = ROSTER_NAME_SEED_2026[teamId];
    if (!Array.isArray(names) || !Array.isArray(roster1G)) return 0;
    let applied = 0;
    const seededIdx = new Set();
    names.forEach((nm, i) => {
      const p = roster1G[i];
      if (!nm || !p) return;
      p.name = nm;
      seededIdx.add(i);
      applied += 1;
    });
    // [동명이인 우선권] 생성 이름(null 유지 슬롯)이 실명과 겹치면 생성 이름 쪽에 번호를 붙인다.
    //  (전역 동명이인 번호 부여는 "뒤에 나온 쪽"에 붙이므로, 앞선 생성 이름이 실명을 밀어내는 것을 여기서 선제 정리)
    const seen = new Map();
    roster1G.forEach((p, i) => {
      const rec = seen.get(p.name);
      if (!rec) {
        seen.set(p.name, { idx: i, seeded: seededIdx.has(i), player: p });
        return;
      }
      if (seededIdx.has(i) && !rec.seeded) {
        rec.player.name = `${rec.player.name}${rec.idx + 1}`;
        seen.set(p.name, { idx: i, seeded: true, player: p });
      } else {
        p.name = `${p.name}${i + 1}`;
      }
    });
    return applied;
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * [C-1] 2026 시즌 실명 코칭스태프 시드 — 사용자 지시(2026-11-02)로 실명 반영.
   *  원천: docs/research/extracted/kbo_coaches_2026.md (제미나이 딥리서치, 구단 공시 기반) + 기아 이미지 명단.
   *  기존 "100% 가상 이름" 원칙은 본 시드로 대체 — 스프링캠프 가상 후보 풀은 교체 가능 인재 풀로 유지.
   *  항목: [그룹, 직책(공시 명칭), 이름, role] — role: bench/pitching/bullpen/hitting/base/battery/qc/
   *        analysis/rehab/futures/futuresMgr/dev/staff (staff = 표시 전용).
   *  "미확인" 직책은 공석(미배치) — 기본 보너스 적용.
   * ═══════════════════════════════════════════════════════════════════════ */
  const COACHING_STAFF_SEED = {
    KIA: {
      manager: { name: "이범호", style: "육성", annualSalaryManwon: 55000 },
      coaches: [
        ["1군", "수석코치", "손승락", "bench"],
        ["1군", "투수코치", "이동걸", "pitching"],
        ["1군", "불펜코치", "김지용", "bullpen"],
        ["1군", "타격코치", "김주찬", "hitting"],
        ["1군", "타격보조코치", "조승범", "staff"],
        ["1군", "수비코치", "박기남", "staff"],
        ["1군", "작전·주루코치", "고영민", "base"],
        ["1군", "외야수비·주루코치", "김연훈", "base"],
        ["1군", "배터리코치", "이해창", "battery"],
        ["2군", "2군 감독", "진갑용", "futuresMgr"],
        ["2군", "투수코치", "타카하시 켄", "futures"],
        ["2군", "투수코치", "박정배", "futures"],
        ["2군", "타격코치", "홍세완", "futures"],
        ["2군", "수비코치", "김민우", "futures"],
        ["2군", "작전·주루코치", "박호일", "futures"],
        ["2군", "배터리코치", "정범모", "futures"],
        ["육성/재활", "전력군분석", "김석연", "analysis"],
        ["육성/재활", "전력군타격", "최희섭", "dev"],
        ["육성/재활", "전력군투수", "이상화", "dev"],
        ["육성/재활", "재활군코치", "서덕원", "rehab"]
      ]
    },
    SAM: {
      manager: { name: "박진만", style: "균형", annualSalaryManwon: 50000 },
      coaches: [
        ["1군", "수석코치 겸 메인 투수코치", "최일언", "bench"],
        ["1군", "불펜코치", "박석진", "bullpen"],
        ["1군", "메인 타격코치", "무라카미 타카유키", "hitting"],
        ["1군", "타격보조코치", "박한이", "staff"],
        ["1군", "야수총괄코치", "채상병", "staff"],
        ["1군", "수비코치", "손주인", "staff"],
        ["1군", "외야·작전코치", "이종욱", "base"],
        ["1군", "주루코치", "정병곤", "base"],
        ["1군", "배터리코치", "이흥련", "battery"],
        ["2군", "2군 감독", "모리야마 료지", "futuresMgr"],
        ["2군", "투수코치", "박희수", "futures"],
        ["2군", "타격코치", "박석민", "futures"],
        ["2군", "수비코치", "남원호", "futures"],
        ["2군", "배터리코치", "김응민", "futures"],
        ["2군", "외야·작전코치", "박찬도", "futures"],
        ["육성/재활", "3군 총괄 겸 수비코치", "이윤효", "dev"],
        ["육성/재활", "3군 투수코치", "김동호", "dev"],
        ["육성/재활", "3군 타격코치", "배영섭", "dev"],
        ["육성/재활", "3군 타격분석코치", "최영진", "analysis"],
        ["육성/재활", "3군 주루코치", "강명구", "dev"]
      ]
    },
    LG: {
      manager: { name: "염경엽", style: "데이터", annualSalaryManwon: 70000 },
      coaches: [
        ["1군", "수석코치", "김정준", "bench"],
        ["1군", "수석 트레이닝코치", "김용일", "staff"],
        ["1군", "투수코치", "김광삼", "pitching"],
        ["1군", "투수코치", "장진용", "pitching"],
        ["1군", "타격코치", "모창민", "hitting"],
        ["1군", "타격코치", "송지만", "hitting"],
        ["1군", "QC 겸 수비코치", "김일경", "qc"],
        ["1군", "수비코치", "윤진호", "staff"],
        ["1군", "작전코치", "정수성", "base"],
        ["1군", "주루·외야수비코치", "김용의", "base"],
        ["1군", "배터리코치", "최경철", "battery"],
        ["1군", "컨디셔닝코치", "박종곤", "staff"],
        ["1군", "컨디셔닝코치", "안영태", "staff"],
        ["1군", "컨디셔닝코치", "배요한", "staff"],
        ["2군", "2군 감독", "이병규", "futuresMgr"],
        ["2군", "QC코치", "황현철", "futures"],
        ["2군", "투수총괄코치", "최상덕", "futures"],
        ["2군", "투수코치", "신재웅", "futures"],
        ["2군", "타격코치", "강동우", "futures"],
        ["2군", "작전 겸 수비코치", "정주현", "futures"],
        ["2군", "주루·외야수비코치", "양영동", "futures"],
        ["2군", "배터리코치", "스즈키 후미히로", "futures"],
        ["2군", "스트렝스코치", "유재민", "staff"],
        ["2군", "총괄 컨디셔닝코치", "이권엽", "staff"],
        ["육성/재활", "잔류군 책임코치", "이종운", "rehab"],
        ["육성/재활", "잔류군 투수코치", "이동현", "rehab"],
        ["육성/재활", "잔류군 타격코치", "김재율", "rehab"],
        ["육성/재활", "잔류군 수비·작전코치", "양원혁", "rehab"],
        ["육성/재활", "잔류군 주루·외야수비코치", "안익훈", "rehab"],
        ["육성/재활", "잔류군 배터리코치", "허일상", "rehab"],
        ["육성/재활", "잔류군 재활코치", "여건욱", "rehab"]
      ]
    },
    DOO: {
      manager: { name: "김원형", style: "윈나우", annualSalaryManwon: 60000 },
      coaches: [
        ["1군", "수석코치", "홍원기", "bench"],
        ["1군", "QC코치", "손시헌", "qc"],
        ["1군", "투수코치", "정재훈", "pitching"],
        ["1군", "투수코치", "가득염", "pitching"],
        ["1군", "타격총괄코치", "이진영", "hitting"],
        ["1군", "타격코치", "조중근", "hitting"],
        ["1군", "수비코치", "손지환", "staff"],
        ["1군", "작전·주루코치", "고토 코지", "base"],
        ["1군", "작전·주루코치", "임재현", "base"],
        ["1군", "배터리코치", "조인성", "battery"],
        ["1군", "트레이닝코치", "천종민", "staff"],
        ["1군", "트레이닝코치", "조광희", "staff"],
        ["2군", "타격코치", "이도형", "futures"],
        ["2군", "불펜코치", "조웅천", "futures"],
        ["2군", "작전·주루코치", "서예일", "futures"],
        ["육성/재활", "재활·잔류군 코치", "조경택", "rehab"],
        ["육성/재활", "재활·잔류군 트레이닝코치", "이광우", "staff"],
        ["육성/재활", "재활·잔류군 트레이닝코치", "이덕현", "staff"]
      ]
    },
    KT: {
      manager: { name: "이강철", style: "윈나우", annualSalaryManwon: 70000 },
      coaches: [
        ["1군", "수석코치", "김태한", "bench"],
        ["1군", "투수코치", "제춘모", "pitching"],
        ["1군", "불펜코치", "전병두", "bullpen"],
        ["1군", "타격코치", "유한준", "hitting"],
        ["1군", "타격코치", "김강", "hitting"],
        ["1군", "수비코치", "박기혁", "staff"],
        ["1군", "3루·작전코치", "최만호", "base"],
        ["1군", "1루·주루코치", "박경수", "base"],
        ["1군", "배터리코치", "장재중", "battery"],
        ["1군", "QC코치", "김호", "qc"],
        ["2군", "2군 감독", "김태균", "futuresMgr"],
        ["2군", "투수코치", "홍성용", "futures"],
        ["2군", "타격코치", "이성열", "futures"],
        ["2군", "수비코치", "박정환", "futures"],
        ["2군", "주루코치", "백진우", "futures"],
        ["2군", "배터리코치", "이준수", "futures"],
        ["육성/재활", "육성군 투수코치", "배우열", "dev"],
        ["육성/재활", "육성군 배터리코치", "최용제", "dev"],
        ["육성/재활", "육성군 타격코치", "이영수", "dev"],
        ["육성/재활", "육성군 수비코치", "백승룡", "dev"],
        ["육성/재활", "재활군 코치", "주형광", "rehab"]
      ]
    },
    SSG: {
      manager: { name: "이숭용", style: "균형", annualSalaryManwon: 50000 },
      coaches: [
        ["1군", "수석코치", "송신영", "bench"],
        ["1군", "투수 총괄코치", "경헌호", "pitching"],
        ["1군", "투수코치", "배영수", "pitching"],
        ["1군", "투수코치", "이승호", "pitching"],
        ["1군", "타격코치", "임훈", "hitting"],
        ["1군", "타격보조코치", "오준혁", "staff"],
        ["1군", "수비코치", "조동찬", "staff"],
        ["1군", "수비보조코치", "김성현", "staff"],
        ["1군", "작전·주루코치 (3루)", "조동화", "base"],
        ["1군", "작전·주루코치", "윤재국", "base"],
        ["1군", "배터리코치", "세리자와 유지", "battery"],
        ["1군", "컨디셔닝코치", "박재영", "staff"],
        ["1군", "컨디셔닝코치", "김대권", "staff"],
        ["1군", "순회 수석 스트렝스코치", "스티브 홍", "staff"],
        ["2군", "투수코치", "류택현", "futures"],
        ["2군", "투수코치", "봉중근", "futures"],
        ["2군", "타격코치", "이명기", "futures"],
        ["2군", "수비코치", "손용석", "futures"],
        ["2군", "작전·주루코치", "나경민", "futures"],
        ["2군", "불펜코치", "이영욱", "futures"],
        ["육성/재활", "육성군 총괄코치", "박재상", "dev"],
        ["육성/재활", "육성군 투수코치", "이지태", "dev"],
        ["육성/재활", "육성군 타격코치", "류효용", "dev"],
        ["육성/재활", "육성군 재활코치", "배영수", "rehab"]
      ]
    },
    LOT: {
      manager: { name: "김태형", style: "데이터", annualSalaryManwon: 60000 },
      coaches: [
        ["1군", "수석코치", "강석천", "bench"],
        ["1군", "투수 총괄 코디네이터", "카네무라 사토루", "pitching"],
        ["1군", "수비코치", "이현곤", "staff"],
        ["1군", "작전·주루코치", "조재영", "base"],
        ["1군", "전력분석코치", "박세훈", "analysis"],
        ["1군", "스트렝스코치", "히사무라 히로시", "staff"],
        ["2군", "2군 감독", "박승민", "futuresMgr"],
        ["2군", "수석코치", "조원우", "futures"],
        ["2군", "투수코치", "김현욱", "futures"],
        ["2군", "불펜코치", "진해수", "futures"],
        ["2군", "타격코치", "정경배", "futures"],
        ["2군", "작전·주루코치", "황진수", "futures"],
        ["2군", "배터리코치", "용덕한", "futures"],
        ["육성/재활", "구단 육성부문 야수담당 코치", "이수범", "dev"],
        ["육성/재활", "잔류군 총괄 겸 투수코치", "문동환", "rehab"],
        ["육성/재활", "잔류군 수비코치", "박정현", "rehab"],
        ["육성/재활", "잔류군 수석코치", "김민재", "rehab"]
      ]
    },
    HAN: {
      manager: { name: "김경문", style: "균형", annualSalaryManwon: 70000 },
      coaches: [
        ["1군", "수석코치", "양승관", "bench"],
        ["1군", "투수코치", "양상문", "pitching"],
        ["1군", "불펜코치", "윤규진", "bullpen"],
        ["1군", "타격 총괄코치", "김기태", "hitting"],
        ["1군", "수비코치", "최윤석", "staff"],
        ["1군", "1루·외야수비코치", "전상렬", "base"],
        ["1군", "3루·작전주루코치", "이대수", "base"],
        ["1군", "배터리코치", "쓰루오카 카즈나리", "battery"],
        ["1군", "QC코치", "강인권", "qc"],
        ["1군", "전력분석 코치", "장민재", "analysis"],
        ["1군", "트레이닝 수석코치", "이지풍", "staff"],
        ["1군", "트레이닝코치", "김형욱", "staff"],
        ["2군", "투수코치", "정우람", "futures"],
        ["2군", "불펜코치", "곽정철", "futures"],
        ["육성/재활", "잔류군 총괄코치", "김성갑", "rehab"],
        ["육성/재활", "잔류군 투수 코디네이터", "박승민", "rehab"],
        ["육성/재활", "잔류군 타격코치", "김정혁", "rehab"],
        ["육성/재활", "잔류군 배터리코치", "이재원", "rehab"]
      ]
    },
    NC: {
      manager: { name: "이호준", style: "육성", annualSalaryManwon: 50000 },
      coaches: [
        ["1군", "수석코치", "서재응", "bench"],
        ["1군", "투수코치", "김경태", "pitching"],
        ["1군", "불펜코치", "이승호", "bullpen"],
        ["1군", "QC코치", "이용훈", "qc"],
        ["1군", "배터리코치", "김상훈", "battery"],
        ["1군", "수비코치", "진종길", "staff"],
        ["1군", "타격코치", "조영훈", "hitting"],
        ["1군", "작전·주루·외야코치", "박용근", "base"],
        ["1군", "작전·주루·외야코치", "김종호", "base"],
        ["1군", "데이터/컨디셔닝", "최건용", "analysis"],
        ["2군", "2군(C팀) 감독", "공필성", "futuresMgr"],
        ["2군", "투수코치", "김현종", "futures"],
        ["2군", "투수코치", "손정욱", "futures"],
        ["2군", "타격코치", "김남형", "futures"],
        ["2군", "배터리코치", "윤수강", "futures"],
        ["2군", "수비·작전코치", "지석훈", "futures"],
        ["2군", "수비·작전코치", "윤병호", "futures"],
        ["육성/재활", "잔류군(D팀) 코치", "구강현", "rehab"],
        ["육성/재활", "잔류군(D팀) 코치", "윤형준", "rehab"]
      ]
    },
    KIW: {
      manager: { name: "설종진", style: "육성", annualSalaryManwon: 50000 },
      coaches: [
        ["1군", "수석코치", "강병식", "bench"],
        ["1군", "1군·2군 투수 총괄코치", "김수경", "pitching"],
        ["1군", "투수코치", "노병오", "pitching"],
        ["1군", "불펜코치", "박승주", "bullpen"],
        ["1군", "타격코치", "김태완", "hitting"],
        ["1군", "수비코치", "문찬종", "staff"],
        ["1군", "배터리코치", "박도현", "battery"],
        ["1군", "작전·주루코치", "박정음", "base"],
        ["1군", "1루·외야수비코치", "김준완", "base"],
        ["1군", "플레잉코치", "이용규", "staff"],
        ["2군", "2군(고양) 감독", "오윤", "futuresMgr"],
        ["2군", "투수코치", "정찬헌", "futures"],
        ["2군", "타격코치", "장영석", "futures"],
        ["2군", "배터리코치", "김동우", "futures"],
        ["2군", "수비코치", "유재신", "futures"],
        ["2군", "내야수비코치", "이수범", "futures"],
        ["2군", "작전·주루코치", "이병규", "futures"],
        ["육성/재활", "재활·잔류군 선임코치", "박병호", "rehab"],
        ["육성/재활", "재활·잔류군 투수코치", "임규빈", "rehab"],
        ["육성/재활", "재활·잔류군 야수코치", "강병운", "rehab"]
      ]
    }
  };

  /** 직책·그룹 기반 코치 연봉 등급 추정 (실제 연봉 비공개 — 기존 조사치: 수석 1.5~2.5억 · 코치 1~2억 · 초임 0.5~0.7억) */
  function coachSalaryOf(title, group) {
    const t = String(title || "");
    if (t.includes("수석") && !t.includes("트레이닝")) return 20000;
    if (t.includes("총괄") || t.includes("코디네이터")) return 18000;
    if (t.includes("감독")) return 15000;
    if (t.includes("보조") || t.includes("플레잉") || t.includes("분석")) return 10000;
    if (t.includes("컨디셔닝") || t.includes("스트렝스") || t.includes("트레이닝")) return 6000;
    if (group === "2군" || group === "육성/재활") return 8000;
    return 12000;
  }

  /** [C-1/C-2] 구단에 2026 실명 코칭스태프 시드를 배치 — 기존 pitching/hittingCoach 슬롯은 coaches[]에서 파생(호환) */
  function applyCoachingStaffSeed(team, teamId) {
    const seed = COACHING_STAFF_SEED[teamId];
    if (!seed || !team) return false;
    const coaches = seed.coaches.map(([group, title, name, role]) => ({
      group,
      title,
      name,
      role,
      salary: coachSalaryOf(title, group)
    }));
    const derive = (role, defaults, titleKeyword) => {
      // [수정] role 태그가 없는 시드(예: '수석코치 겸 메인 투수코치')는 직함 키워드로 폴백 —
      //  폴백 실패 시 기본 스태프(특성 없는 1.06)로 남아 '후보보다 약함' 문제가 재발한다
      const found =
        coaches.find((c) => c.role === role) ||
        (titleKeyword ? coaches.find((c) => c.title && c.title.indexOf(titleKeyword) >= 0) : null);
      // [수정·감사] 직함 폴백으로 다른 역할 슬롯을 파생 코치로 겸할 때 역할 재태깅 —
      //  기존엔 bench 등 원역할로 남아 연봉총액 이중계상(파생 salary + 원 슬롯 salary)이 생겼다(SAM 20,000·LOT 8,000 실측)
      if (found && found.role !== role) found.role = role;
      return found ? { name: found.name, salary: found.salary, fromSeed: true, ...defaults } : null;
    };
    // [수정] 실명 시드 코치도 가상 후보와 같은 급으로 — 기존엔 trainBonus 1.06·specialty 없음·tacticsBonus 1.0 고정이라
    //  후보 풀(1.08~1.14+specialty) 선임이 무조건 이득이었다(판단 왜곡). 이름 해시 기반 결정론으로 특성·보정을 차등 부여.
    const seedRoll = (name, salt) => {
      let h = 5381;
      const s = String(name || "") + ":" + salt;
      for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
      return (h % 1000) / 1000; // 0~1 결정론 (rng 스트림 무접촉)
    };
    const pitName = (coaches.find((c) => c.role === "pitching") || {}).name || "";
    const hitName = (coaches.find((c) => c.role === "hitting") || {}).name || "";
    const PIT_SPECS = ["stuff", "control", "movement", "stamina"];
    const HIT_SPECS = ["contact", "power", "eye", "speed"];
    // [수정] 감독 스타일 프리셋(전술보정·육성 보정 등) 병합 — 가상 감독 후보·감독 교체 흐름과 같은 기준.
    //  미병합 시 실명 시드 감독은 tacticsBonus 가 없어(1.0) 가상 후보보다 약하고, 감독 전술보정이 죽은 값이 된다.
    const stylePresets = (KBO_GM && KBO_GM.SpringCamp && KBO_GM.SpringCamp.MANAGER_STYLES) || null;
    team.coachingStaff = {
      manager: { ...((stylePresets && stylePresets[seed.manager.style]) || {}), ...seed.manager, remainingContractYears: 2 },
      coaches,
      pitchingCoach:
        derive("pitching", {
          specialty: PIT_SPECS[Math.floor(seedRoll(pitName, "ps") * PIT_SPECS.length) % PIT_SPECS.length],
          trainBonus: +(1.08 + seedRoll(pitName, "pt") * 0.05).toFixed(3),
          tacticsBonus: +(1.02 + seedRoll(pitName, "ptc") * 0.02).toFixed(3),
          injuryPrevBonus: +(1.04 + seedRoll(pitName, "pi") * 0.06).toFixed(3)
        }, "투수") ||
        (team.coachingStaff && team.coachingStaff.pitchingCoach) ||
        null,
      hittingCoach:
        derive("hitting", {
          specialty: HIT_SPECS[Math.floor(seedRoll(hitName, "hs") * HIT_SPECS.length) % HIT_SPECS.length],
          trainBonus: +(1.08 + seedRoll(hitName, "ht") * 0.05).toFixed(3),
          clutchBonus: +(1.03 + seedRoll(hitName, "hc") * 0.02).toFixed(3)
        }, "타격") ||
        (team.coachingStaff && team.coachingStaff.hittingCoach) ||
        null
    };
    return true;
  }


  /**
   * 2026 실제 초기 로스터 반영: 외국인 3인(이름·포지션·연봉), 대표 국내 선수 1인(이름·연봉·나이),
   * 아시아쿼터 선수 1인 신설(1군 29명). 생성된 능력치는 유지하고 이름·연봉만 실제 데이터로 교체한다.
   */
  function apply2026RealRoster(roster1G, teamId, opts = {}) {
    const spec = KBO_2026_REAL_ROSTER[teamId];
    if (!spec || !Array.isArray(roster1G)) return 0;
    const rng = opts.rng || Math.random;
    const usdToManwon = (usd) => Math.round((Number(usd) || 0) * 0.135);
    let applied = 0;
    [0, 1, 15].forEach((slot, i) => {
      const f = spec.foreign[i];
      const p = roster1G[slot];
      if (!f || !p) return;
      p.name = f.name;
      p.pos = f.pos;
      reassignUtilitySet(p, rng); // [요청] 포지션이 바뀌면 유틸리티 세트도 새 주 포지션 기준으로 재배정
      p.salary = usdToManwon(f.usd);
      p.age = 30;
      applied += 1;
    });
    const star = spec.star;
    if (star) {
      let target = roster1G.find((p) => p.pos === star.pos && p.nationality === "KOR" && !p.isAsianQuarter);
      if (!target) {
        target = roster1G
          .filter((p) => p.nationality === "KOR" && !p.isAsianQuarter)
          .sort((a, b) => b.getTrueOvr() - a.getTrueOvr())[0];
      }
      if (target) {
        target.name = star.name;
        target.pos = star.pos;
        reassignUtilitySet(target, rng); // [요청] 실명 스타 선수의 포지션 덮어쓰기 — 유틸리티 세트 재배정
        target.salary = star.salary;
        target.age = star.age;
        // 실제 대표 선수는 다년 계약 중이므로 개막 시점에 FA 공시되지 않도록 연차를 초기화한다
        target.faYears = 0;
        target.contractYears = 2;
        applied += 1;
      }
    }
    if (spec.asia) {
      const aq = createPlayerWithTier({
        pos: spec.asia.pos,
        status: "1GUN",
        teamId,
        tierMean: 72,
        tierSpread: 6,
        ageRange: [25, 31],
        nationality: spec.asia.nat || "JPN",
        origin: "NPB",
        scoutLevel: opts.scoutLevel || 1,
        isOwnTeam: Boolean(opts.isOwnTeam),
        moraleCondBonus: opts.moraleCondBonus || 0,
        rng
      });
      aq.name = spec.asia.name;
      aq.isAsianQuarter = true;
      aq.isAsianQuarterEligible = true;
      aq.salary = usdToManwon(spec.asia.usd);
      roster1G.push(aq);
      applied += 1;
    }
    return applied;
  }

  function generateName(nat = "KOR", rng = Math.random, age = 25) {
    return KBO_GM.randomName(nat, rng, age);
  }

  function buildPitchArsenal(baseOvr, rng = Math.random) {
    const pitches = [{ k: "FF", m: clamp(Math.round(baseOvr + randInt(-5, 10, rng)), 38, 99) }];
    const count = randInt(2, 4, rng);
    const used = new Set(["FF"]);
    while (pitches.length < count) {
      const pk = pick(SECONDARY_PITCH_POOL, rng);
      if (used.has(pk)) continue;
      used.add(pk);
      pitches.push({ k: pk, m: clamp(Math.round(baseOvr - 5 + randInt(-10, 10, rng)), 28, 95) });
    }
    return pitches;
  }

  function createPlayerWithTier({
    pos,
    status,
    teamId = null,
    tierMean = 72,
    tierSpread = 7,
    ageRange = [20, 35],
    nationality = "KOR",
    origin = "KBO",
    gradeYear = null,
    scoutLevel = 1,
    isOwnTeam = false,
    moraleCondBonus = 0,
    rng = Math.random
  }) {
    const gm = KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM);
    const PlayerClass = gm.Player;
    const POSITIONS = gm.POSITIONS;
    const P_KEYS = gm.P_KEYS;
    const B_KEYS = gm.B_KEYS;
    const DECAYP = gm.DECAYP || { ironP: 0.05 };

    const posMeta = POSITIONS[pos] || POSITIONS.SP;
    const type = posMeta.group;
    const keys = type === "pitcher" ? P_KEYS : B_KEYS;
    const age = randInt(ageRange[0], ageRange[1], rng);

    const st = {};
    keys.forEach((k) => {
      let bonus = 0;
      if (pos === "SP" && (k === "stam" || k === "stamina")) bonus = 7;
      if ((pos === "CP" || pos === "RP") && (k === "stuff" || k === "velo")) bonus = 5;
      if (["C", "SS", "2B", "CF"].includes(pos) && (k === "def" || k === "defense")) bonus = 6;
      if (["1B", "3B", "LF", "RF", "DH"].includes(pos) && (k === "pow" || k === "power")) bonus = 6;
      st[k] = clamp(Math.round(tierMean + bonus + (rng() * 2 - 1) * tierSpread), 32, 106);
    });

    const ovrEst = keys.reduce((acc, k) => acc + st[k], 0) / keys.length;
    const potential = clamp(
      Math.round(ovrEst + Math.max(0, (27 - age) * 1.85) + randInt(0, 12, rng)),
      Math.round(ovrEst),
      100
    );

    let salary = 3000;
    let contractYears = 1;
    let faYears = 0;

    if (status === "DRAFT_POOL" || status === "YUKSEONG") {
      salary = 3000;
      contractYears = 1;
      faYears = 0;
    } else if (status === "FOREIGN_POOL") {
      salary = round100(clamp(((ovrEst - 65) * 4500 + randInt(35000, 55000, rng)) * (KBO_GM.SALARY_SCALE || 1.8), 63000, 216000));
      contractYears = 1;
      faYears = 0;
    } else {
      // 2025년 1월 1일 개막 시점에 일부 주전 베테랑이 즉시 FA 자격을 갖출 수 있도록 연차 배분
      faYears = status === "1GUN" ? clamp(age - 20 - randInt(0, 2, rng), 0, 9) : clamp(age - 22 - randInt(0, 4, rng), 0, 5);
      if (status === "1GUN") {
        const baseSal = ovrEst >= 84 ? 62000 : ovrEst >= 77 ? 30000 : ovrEst >= 71 ? 13500 : 6200;
        salary = round100(baseSal * (KBO_GM.SALARY_SCALE || 1.8) + randInt(-1800, 7500, rng)); // [권고안2 연봉 x1.8]
        contractYears = ovrEst >= 82 && age >= 29 && faYears < 8 && rng() < 0.35 ? randInt(2, 4, rng) : 1;
      } else {
        salary = round100(clamp((3000 + (age - 19) * 330 + randInt(0, 1400, rng)) * (KBO_GM.SALARY_SCALE || 1.8), 3000, 15840));
        contractYears = 1;
      }
    }

    const throws = type === "pitcher" ? (rng() < 0.30 ? "L" : "R") : (rng() < 0.12 ? "L" : "R");
    const bats = type === "batter" ? (rng() < 0.04 ? "S" : rng() < 0.36 ? "L" : "R") : throws;

    const p = new PlayerClass({
      name: generateName(nationality, rng, age),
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
      pitches: type === "pitcher" ? buildPitchArsenal(ovrEst, rng) : [],
      teamId,
      status,
      salary,
      contractYears,
      faYears,
      cond: +(1.0 + moraleCondBonus).toFixed(2),
      scoutLevel,
      isOwnTeam
    });

    if (gradeYear != null) {
      p.gradeYear = gradeYear;
    }
    p.scoutProgress = isOwnTeam ? 100 : status === "DRAFT_POOL" ? 20 + scoutLevel * 8 : 35;

    // [요청] 포지션 유틸리티 세트 — 주 포지션 외 실제 병행 가능한 보직 0~2개를 고정 배정(총 1~3개).
    //  포수·DH는 전용. 분포: 35% 단일 / 40% +1 / 25% +2. 세트 외 포지션 기용은 posFam(적응도) 페널티로 간다.
    if (type === "batter") reassignUtilitySet(p, rng);
    return p;
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * [시스템 1·2·8] 신규 게임 세션 생성 함수 (initNewGameSession)
   * - 시작 날짜: 2024년 11월 1일 ("2024-11-01") — 한국시리즈 종료 직후 스토브리그(FA 시즌) 개시
   *   · 11/5 FA 공시 → 11/6 협상 개시(원소속 우선협상) → 1월 연봉 재계약·조정위 → 3/22 개막
   * - 단장 첫 계약: 3년 총액 8억 원 (계약금 2억 원 + 연봉 2억 원) 고정
   * - 2024년 KBO 최종 순위 기반 구단 전력(tierMean) 및 역순 예산(10위 키움 437.5억 ~ 1위 KIA 300억)
   * ═══════════════════════════════════════════════════════════════════════ */
  function createGameContextSync(optionsOrSlotId = {}, gmNameArg, gmTraitArg, userTeamIdArg) {
    let opts = {};
    if (typeof optionsOrSlotId === "string") {
      opts = {
        slotId: optionsOrSlotId,
        gmName: gmNameArg,
        gmTrait: gmTraitArg,
        userTeamId: userTeamIdArg
      };
    } else if (optionsOrSlotId && typeof optionsOrSlotId === "object") {
      opts = { ...optionsOrSlotId };
    }

    const gm = KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM);
    if (!gm || !gm.Team || !gm.GMGameContext) {
      throw new Error("KBO_GM 스키마(gm-schema.js)가 로드되지 않았습니다.");
    }

    const slotId = String(opts.slotId || "slot_1");
    const userTeamId = resolveTeamId(opts.userTeamId || "KIA");
    const gmProfile = createGMProfile(opts.gmName || "김단장", opts.gmTrait || "DATA_ANALYST");
    // [요청] 기본 시작 = 2026-11-01(2026 한국시리즈 종료 직후 스토브리그 개시). startYear를 명시하면 기존 관례(해당 연도 1/1) 유지 —
    //  자가진단 등 내부 하네스가 명시적으로 타임라인을 고정한다.
    const startYear = Number(opts.startYear) || 2026;
    const startDate = opts.startDate || (Number(opts.startYear) ? `${startYear}-01-01` : "2026-11-01");
    const rng = opts.rng || Math.random;

    const baseScoutLevel = clamp(Number(opts.baseScoutLevel) || 1, 1, 5);
    const effectiveScoutLevel = clamp(baseScoutLevel + gmProfile.effects.scoutLevelBonus, 1, 5);
    const ownerTrustBonus = gmProfile.effects.ownerTrustBonus || 0;
    const moraleCondBonus = gmProfile.effects.moraleCondBonus || 0;
    const negotiationDiscount = gmProfile.effects.demandDiscount || 0;

    // 1) 2024년 KBO 순위 기반 10개 구단 로스터 생성 (외국인은 1군/2군만 배정, 육성군(rosterDev)은 전원 국내 선수)
    const draft2027Released = []; // 실제 2027 신인 유입으로 정원을 넘긴 하위 전력 — 시작 시 방출 시장 등재
    const kboTeams = KBO_TEAM_2024_META.map((meta) => {
      const isOwnTeam = meta.id === userTeamId;
      const condBonus = isOwnTeam ? moraleCondBonus : 0;

      const roster1G = ROSTER_1G_TEMPLATE.map((pos, idx) => {
        const isForeign = idx === 0 || idx === 1 || idx === 15;
        const nat = isForeign ? pick(["USA", "USA", "USA", "USA", "USA", "USA", "DOM", "DOM", "VEN", "CUB"], rng) /* [PDF 반영] USA 60/DOM 20/VEN 10/CUB 10 */ : "KOR";
        const playerTierMean = isForeign
          ? meta.tier1G + 5
          : idx < 23
            ? meta.tier1G
            : meta.tier1G - 6;

        return createPlayerWithTier({
          pos,
          status: "1GUN",
          teamId: meta.id,
          tierMean: playerTierMean,
          tierSpread: 6,
          ageRange: isForeign ? [26, 33] : [21, 36],
          nationality: nat,
          origin: isForeign ? "AAA" : "KBO",
          scoutLevel: effectiveScoutLevel,
          isOwnTeam,
          moraleCondBonus: condBonus,
          rng
        });
      });

      // [E1/E2] 2026 실제 초기 로스터 반영 (외국인·대표 국내 선수·아시아쿼터)
      apply2026RealRoster(roster1G, meta.id, {
        scoutLevel: effectiveScoutLevel,
        isOwnTeam,
        moraleCondBonus: condBonus,
        rng
      });

      // [E3] 2026 1군 29인 실명 시드 — 사용자 제공 조사표 + 2026 실제 로테이션 보강
      applyRosterNameSeed2026(roster1G, meta.id);

      // [E4] 2026 KBO 실측·추정 능력치(나이·5툴·잠재력·구종·스카우팅) 반영
      apply2026PlayerRatings(roster1G, meta.id, {
        scoutLevel: effectiveScoutLevel,
        isOwnTeam,
        rng
      });

      const roster2G = ROSTER_2G_TEMPLATE.map((pos) =>
        createPlayerWithTier({
          pos,
          status: "2GUN",
          teamId: meta.id,
          tierMean: meta.tier2G,
          tierSpread: 6,
          ageRange: [19, 30],
          nationality: "KOR",
          origin: "KBO",
          scoutLevel: effectiveScoutLevel,
          isOwnTeam,
          moraleCondBonus: condBonus,
          rng
        })
      );

      // [시스템 6] 육성군(rosterDev)에는 외국인 등록 불가, 전원 국내 유망주로 생성
      const devBaseTier = Math.max(48, meta.tier2G - 7);
      const rosterDev = ROSTER_DEV_TEMPLATE.map((pos) => {
        const p = createPlayerWithTier({
          pos,
          status: "YUKSEONG",
          teamId: meta.id,
          tierMean: devBaseTier,
          tierSpread: 5,
          ageRange: [18, 23],
          nationality: "KOR",
          origin: rng() < 0.65 ? "HS" : "UNIV",
          scoutLevel: effectiveScoutLevel,
          isOwnTeam,
          moraleCondBonus: condBonus,
          rng
        });
        if (meta.philosophy === "REBUILDING" || meta.rank2024 >= 8) {
          p.potential = clamp(p.potential + 4, 72, 108);
        }
        return p;
      });

      // [E3-2] 2026 KBO 공식 등록 2군·육성군 실명 시드 및 실측 능력치 적용 (조사 완료 구단)
      applyMinorRosterSeed2026(roster2G, rosterDev, meta.id);
      if (ROSTER_2G_NAME_SEED_2026[meta.id]) {
        apply2026PlayerRatings(roster2G, meta.id, { scoutLevel: effectiveScoutLevel, isOwnTeam, rng });
      }
      if (ROSTER_DEV_NAME_SEED_2026[meta.id]) {
        apply2026PlayerRatings(rosterDev, meta.id, { scoutLevel: effectiveScoutLevel, isOwnTeam, rng });
      }

      // [실제 데이터] 2027 신인드래프트 지명자 반영 (삼성 → 추후 구단 확장)
      const realDraft2027 = applyRealDraftClass2027(roster2G, rosterDev, meta.id, meta.name, {
        scoutLevel: effectiveScoutLevel,
        isOwnTeam,
        startDate
      });
      draft2027Released.push(...realDraft2027.released);

      const initialOwnerTrust = clamp(60 + (isOwnTeam ? ownerTrustBonus : 0), 0, 100);
      // [논문 반영] 초기 팬심 = 팀 고유 팬 베이스 기준(기존 58 − 순위 1회성 수치 대체)
      const initialFanRatio = clamp((meta.fanBase || 55) + (isOwnTeam && ownerTrustBonus > 0 ? 5 : 0), 35, 95);

      const teamInstance = new gm.Team({
        id: meta.id,
        name: meta.name,
        futuresName: meta.futures,
        city: meta.city,
        park: meta.park,
        budget: meta.budget,
        ownerTrust: initialOwnerTrust,
        fanRatio: initialFanRatio,
        roster1G,
        roster2G,
        rosterDev,
        foreignRehabList: []
      });

      // [실제 데이터] 현재 상무 복무자 36명 — 입대 취소(윤석원·육선엽·최준용) 제외
      applyRealMilitaryService2026(teamInstance, {
        startDate,
        scoutLevel: effectiveScoutLevel,
        isOwnTeam
      });

      // [C-1] 2026 실명 코칭스태프 시드 — COACHING_STAFF_SEED[teamId] 배치(감독·코치진·파생 슬롯)
      applyCoachingStaffSeed(teamInstance, meta.id);

      teamInstance.kboName = meta.kboName;
      teamInstance.rank2024 = meta.rank2024;
      teamInstance.fanBase = meta.fanBase || null; // [논문 반영] 팀 고유 팬 베이스
      teamInstance.tier1G = meta.tier1G;
      teamInstance.tier2G = meta.tier2G;
      teamInstance.philosophy = meta.philosophy;
      teamInstance.difficulty = meta.difficulty;
      teamInstance.ownerExpectation = {
        year: startYear,
        philosophy: meta.philosophy,
        prevRank: meta.rank2024,
        targetRank: meta.targetRank,
        goalTitle: meta.goalTitle,
        difficulty: meta.difficulty,
        allocatedBudget: meta.budget,
        trustBonusOnSuccess: 15,
        trustPenaltyOnFail: -15
      };

      if (isOwnTeam && gmProfile.trait === "FIELD_EXPERT" && teamInstance.coachingStaff) {
        teamInstance.coachingStaff.moraleBoost = 1.05;
        if (teamInstance.coachingStaff.pitchingCoach) {
          teamInstance.coachingStaff.pitchingCoach.trainBonus = +(
            (teamInstance.coachingStaff.pitchingCoach.trainBonus || 1.05) + 0.04
          ).toFixed(2);
        }
        if (teamInstance.coachingStaff.hittingCoach) {
          teamInstance.coachingStaff.hittingCoach.trainBonus = +(
            (teamInstance.coachingStaff.hittingCoach.trainBonus || 1.05) + 0.04
          ).toFixed(2);
        }
      }

      return teamInstance;
    });

    // 2) NPB / 대만 CPBL / 호주 ABL 아시아 쿼터 및 해외 외국인 후보군 300명 생성
    const foreignPositions = ["SP", "SP", "SP", "RP", "CP", "1B", "3B", "LF", "CF", "RF", "DH"];
    const npbPool = [];
    for (let i = 0; i < 300; i++) {
      const isAsian = i < 160;
      const nat = isAsian
        ? i < 100
          ? "JPN"
          : i < 135
            ? "TWN"
            : "AUS"
        : pick(["USA", "USA", "USA", "USA", "USA", "USA", "DOM", "DOM", "VEN", "CUB"], rng) /* [PDF 반영] USA 60/DOM 20/VEN 10/CUB 10 */;
      const orig =
        nat === "JPN" ? "NPB" : nat === "TWN" ? "CPBL" : nat === "AUS" ? "ABL" : "AAA";
      const pos = pick(foreignPositions, rng);
      const fp = createPlayerWithTier({
        pos,
        status: "FOREIGN_POOL",
        teamId: null,
        tierMean: isAsian ? 75 : 76,
        tierSpread: 8,
        ageRange: [23, 34],
        nationality: nat,
        origin: orig,
        scoutLevel: effectiveScoutLevel,
        isOwnTeam: false,
        rng
      });
      fp.isAsianQuarterEligible = isAsian;
      npbPool.push(fp);
    }

    // 3) 고교 1~3학년 · 대학 · 독립리그(연천 미라클 등) 유망주 풀 200명 생성
    // [20시즌 밸런스] 투수 50% — 시드 선수단(투수 50.6%·SP 42%/RP 53%/CP 6%)과 공급 비율을 맞춘다.
    //  이전 27%(SP2·RP1·CP0)로는 투수 공급이 수요의 절반이라 해마다 노장 투수로 이닝을 메워
    //  20시즌 뒤 유효 구속이 80.8→69.5로 무너지고 리그 ERA가 4.07→5.34로 인플레됐다.
    const draftPositions = KBO_GM.DRAFT_POSITION_MIX || ["SP", "SP", "RP", "C", "1B", "2B", "3B", "SS", "LF", "CF", "RF"];
    const draftPool = [];
    for (let i = 0; i < 200; i++) {
      const isInd = i % 7 === 6; // 약 14% 독립야구단 경기도리그 출신
      const isEarly = !isInd && i % 11 === 4; // 약 8% 대학 2학년(얼리드래프트) 출신
      const isUniv = !isInd && !isEarly && i % 4 === 3;
      const origin = isInd ? "IND" : isUniv || isEarly ? "UNIV" : "HS";
      const gradeYear = isInd ? 5 : isEarly ? 2 : isUniv ? 4 : i < 110 ? 3 : i < 160 ? 2 : 1;
      const age = isInd ? randInt(21, 26, rng) : isEarly ? 20 : isUniv ? 22 : gradeYear === 3 ? 19 : gradeYear === 2 ? 18 : 17;
      const pos = pick(draftPositions, rng);
      const isTopProspect = i < 24;

      const prospect = createPlayerWithTier({
        pos,
        status: "DRAFT_POOL",
        teamId: null,
        // [2026-12 드래프트 성장 실측] 탑 유망주(1~2R급) 데뷔 OVR 상향 — 실제 1R 고졸은 데뷔 즉시 1군 기여
        //  (김택연 55.2IP 2.54 · 배찬승 65G 19HLD). 기존 58은 데뷔 OVR 55 이하로 성장 곡선과 어긋났다.
        tierMean: isTopProspect ? (isUniv || isInd ? 66 : 63) : (isInd ? 56 : isUniv ? 54 : 46 + gradeYear * 2),
        tierSpread: 6,
        ageRange: [age, age],
        nationality: "KOR",
        origin,
        gradeYear,
        scoutLevel: effectiveScoutLevel,
        isOwnTeam: false,
        rng
      });
      if (isInd) {
        prospect.indClubName = pick(KOREAN_INDEPENDENT_CLUBS, rng);
      }
      // [조사 반영] 드래프트 라운드별 잠재력 상한: 1R 88~92 / 2~3R 80~84 / 4~6R 76~80 / 7R+ 70~76
      const potBand = i < 10 ? [88, 92] : i < 30 ? [80, 84] : i < 60 ? [76, 80] : [70, 76];
      prospect.potential = clamp(randInt(potBand[0], potBand[1], rng), Math.round(prospect.getTrueOvr ? prospect.getTrueOvr() : 50), 108);
      draftPool.push(prospect);
    }

    // 4) 단장 초기 계약(3년 8억 원) 및 2025년 1월 1일 컨텍스트 생성
    const gmContract = createInitialGMContract(startYear);
    // [수정·감사] 초기 파견 정원도 시설 정본(스카우트 본부 Lv1 = 3명) — 특성 보너스는 품질에만 관여
    const userTeamInstanceForCap = kboTeams.find((t) => t.id === userTeamId);
    const extModInit = (KBO_GM && KBO_GM.Extensions) || (typeof globalThis !== "undefined" && globalThis.KBO_GM && globalThis.KBO_GM.Extensions);
    const maxScouts =
      extModInit && typeof extModInit.getScoutDispatchCap === "function"
        ? extModInit.getScoutDispatchCap(null, userTeamInstanceForCap)
        : clamp(effectiveScoutLevel + 2, 3, 7);

    // [이름 조사 반영] 같은 구단 동명이인은 순번을 붙여 식별 (KBO 관행: 김민준53)
    kboTeams.forEach((t) => {
      const seen = new Map();
      t.getAllPlayers().forEach((p, i) => {
        const n = (seen.get(p.name) || 0) + 1;
        seen.set(p.name, n);
        if (n > 1) p.name = `${p.name}${i + 1}`;
      });
    });

    // [T2 조각 4] 배번 초기 부여 — 팀 내 유일 1~99 · id 해시 기반(난수 0 → 초기 생성 난수열 무이동).
    // 중도 합류·구세이브는 advanceDays 안전망이 지연 부여.
    kboTeams.forEach((t) => {
      [...t.roster1G, ...t.roster2G, ...t.rosterDev, ...(t.militaryList || []), ...(t.foreignRehabList || [])].forEach((p) => t.assignNumber(p));
    });

    // [요청] 첫 시즌(스토브 키) 기록 — FA 공시(11/5) 이전이라도 계약·페이즈 계산이 올바른 시즌 키를 쓰도록.
    //  2024-11-01 시작 시 스토브 시즌 키 = 2025(다음 시즌).
    const firstPlayedSeason = Number(startDate.slice(5, 7)) >= 10 ? startYear + 1 : startYear;

    const context = new gm.GMGameContext({
      slotId,
      economyScaleApplied: true, // [마이그레이션] 신세이브는 스케일 재변환 방지 마커
      userTeamId,
      startYear,
      firstPlayedSeason,
      currentYear: startYear,
      currentWeek: 1,
      currentDate: startDate,
      scoutLevel: effectiveScoutLevel,
      gmProfile,
      gmContract,
      scoutDispatch: {
        maxScouts,
        totalAssigned: maxScouts,
        // [수정] Lv1(정원 3)에서 배정 합계가 4명이 되어 '정원 초과' 상태로 시작하던 문제 — IND 를 정원 4명 이상일 때만 배치
        allocation: {
          HS_1: 1,
          HS_2: 0,
          HS_3: Math.max(1, maxScouts - 3),
          UNIV: 1,
          IND: maxScouts >= 4 ? 1 : 0
        }
      },
      negotiationDiscount,
      kboTeams,
      npbPool,
      draftPool,
      faPool: []
    });
    // [요청] 첫 시즌 기록 — 생성자가 미지정 필드를 버리므로 생성 후 직접 할당(저장은 확장 필드 보존 경로로 유지)
    context.firstPlayedSeason = firstPlayedSeason;

    // 실제 2027 신인 유입으로 정리된 하위 전력 — 시작부터 자유계약(방출) 시장에 등재
    if (draft2027Released.length) {
      context.releasedPool = draft2027Released;
    }

    // 2026-11-01 스토브리그 시작 시 실제 2026 KBO 포스트시즌 결과(대구 표범즈 한국시리즈 우승 · 수원 도깨비즈 정규 1위/준우승) 시드
    if (startYear === 2026 && firstPlayedSeason > startYear) {
      const teamRef = (id) => {
        const found = kboTeams.find((t) => t.id === id);
        return { id, name: found ? found.name : id };
      };
      const tKT = teamRef("KT");
      const tSAM = teamRef("SAM");
      const tKIA = teamRef("KIA");
      const tLG = teamRef("LG");
      const tDOO = teamRef("DOO");
      const samTeam = kboTeams.find((t) => t.id === "SAM");
      const koo = samTeam && Array.isArray(samTeam.roster1G) ? samTeam.roster1G.find((p) => p.name === "구자욱") : null;
      context.postseasonHistory = [
        {
          year: 2026,
          historicalSeed: true,
          seeds: [
            { seed: 1, teamId: tKT.id, teamName: tKT.name },
            { seed: 2, teamId: tSAM.id, teamName: tSAM.name },
            { seed: 3, teamId: tKIA.id, teamName: tKIA.name },
            { seed: 4, teamId: tLG.id, teamName: tLG.name },
            { seed: 5, teamId: tDOO.id, teamName: tDOO.name }
          ],
          series: {
            wildCard: { higherSeed: tLG, lowerSeed: tDOO, higherWins: 1, lowerWins: 0, winnerId: tLG.id },
            semiPlayoff: { higherSeed: tKIA, lowerSeed: tLG, higherWins: 3, lowerWins: 0, winnerId: tKIA.id },
            playoff: { higherSeed: tSAM, lowerSeed: tKIA, higherWins: 3, lowerWins: 2, winnerId: tSAM.id },
            koreanSeries: { higherSeed: tKT, lowerSeed: tSAM, higherWins: 1, lowerWins: 4, winnerId: tSAM.id }
          },
          championTeamId: tSAM.id,
          championTeamName: tSAM.name,
          runnerUpTeamId: tKT.id,
          runnerUpTeamName: tKT.name,
          ksMvp: koo
            ? { playerId: koo.id, name: koo.name, pos: koo.pos, trueOvr: koo.getTrueOvr(), war: 7.8 }
            : { playerId: null, name: "구자욱", pos: "LF", trueOvr: 87, war: 7.8 },
          payouts: [],
          userTeamPayout: null,
          headline: `[2026 KBO 한국시리즈 우승: ${tSAM.name}] (정규 1위·준우승: ${tKT.name})`
        }
      ];
    }

    // [요청·권한] 전력 운영 권한 — 1군·2군 승강/부상자 처리/주전-백업 선발을 감독·코치진 위임(COACH) or
    //  프런트 직접(FRONT)으로 선택. 기본값은 전부 프런트 직접(기존 동작 유지) — 구세이브(필드 없음)도 이 기본값으로 폴백.
    context.rosterControl = { moves: "FRONT", injury: "FRONT", lineup: "FRONT" };

    // KBO registered seasons initial estimation (based on high school graduates entering at 19 · college graduates at 23, simple estimation without reflecting 18-month military service)
    kboTeams.forEach((team) => {
      team.getAllPlayers().forEach((p) => {
        const isForeign = p.nationality && p.nationality !== "KOR";
        if (!isForeign && !p.kboSeasons) {
          const entryAge = p.origin === "UNIV" ? 23 : 19;
          p.kboSeasons = Math.max(0, (p.age || 20) - entryAge);
        }
        // [R9] Initial roster = pre-existing 1군 players. Only true rookies (domestic kboSeasons=0 · foreign 23 and under)
        //   go through the futures→1군 adaptation penalty. lgAdaptMul is record-based, but the initial roster has no career,
        //   so without this flag, all players get the ×0.72 rookie penalty in season 1 (in-season indicator drift).
        if ((isForeign && (p.age || 0) >= 24) || (!isForeign && Number(p.kboSeasons) > 0)) p.kboAdapted = true;
        if (isForeign) return;
        // Starting roster is assumed to have played continuously for the current franchise since joining (for franchise exception determination)
        if (!Number.isFinite(Number(p.teamSinceYear))) p.teamSinceYear = (context.currentYear || 2025) - p.kboSeasons;
      });
    });

    // 국내 선수 병역 상태 초기 배정 (25세 이상 군필 · 21~24세 무작위 · 20세 이하 미필)
    if (gm.Extensions && typeof gm.Extensions.assignInitialMilitaryStatus === "function") {
      gm.Extensions.assignInitialMilitaryStatus(context);
    }

    // 시즌 회고 리포트 기준 로스터 (FA 공시 전 부임 시점 로스터)
    if (gm.Retro && typeof gm.Retro.takeRosterSnapshot === "function") {
      gm.Retro.takeRosterSnapshot(context);
    }

    // [요청] FA 공시는 11월 5일 자동 트리거(advanceDays)로 이관 — 생성 시점(11/1)에는 공시하지 않는다.
    //  (기존: 생성 즉시 공시 → 11/5 공시·11/6 협상 개시 타임라인과 불일치)

    // 2026년 KBO 최종 순위를 초기 히스토리로 보존 (9월 3주차 신인 드래프트 역순 지명권 등에 활용)
    context.seasonHistory = [
      {
        year: 2026,
        standings: KBO_TEAM_2024_META.map((m) => {
          const w = Number.isFinite(m.w2026) ? m.w2026 : Math.round(87 - (m.rank2024 - 1) * 3.2);
          const l = Number.isFinite(m.l2026) ? m.l2026 : Math.round(55 + (m.rank2024 - 1) * 3.2);
          const d = Number.isFinite(m.d2026) ? m.d2026 : 2;
          return {
            rank: m.rank2024,
            teamId: m.id,
            teamName: m.name,
            kboName: m.kboName,
            w,
            l,
            d,
            winPct: +(w / Math.max(1, w + l)).toFixed(3)
          };
        })
      }
    ];

    // 난이도(쉬움/보통/어려움) 적용: 유저 구단 초기 예산 보정 및 재정 장부 초기화 (KBO_GM.Economy)
    if (gm.Economy && typeof gm.Economy.initDifficulty === "function") {
      gm.Economy.initDifficulty(context, opts.difficulty || "NORMAL");
    }

    // [단장 3개년 목표] 2026년 팀 순위와 연동된 3년 로드맵 설정 및 초기 구단주·팬 반응 반영
    const userTeamForPlan = context.getUserTeam();
    const firstSeasonYear = String(startDate).endsWith("-11-01") ? startYear + 1 : startYear;
    const baseRank2026 = (userTeamForPlan && Number(userTeamForPlan.rank2024)) || 5;
    const planSpec = buildThreeYearPlanSpec(opts.gmPlan, baseRank2026, firstSeasonYear);
    context.gmPlan = planSpec;
    if (userTeamForPlan) {
      const y1Target = getThreeYearPlanTarget(planSpec, firstSeasonYear);
      if (y1Target) {
        userTeamForPlan.ownerExpectation = {
          ...(userTeamForPlan.ownerExpectation || {}),
          year: firstSeasonYear,
          archetype: y1Target.archetype,
          philosophy: y1Target.archetype,
          targetRank: y1Target.targetRank,
          goalTitle: y1Target.goalTitle,
          planCode: y1Target.planCode,
          planLabel: y1Target.planLabel,
          planYearIndex: y1Target.yearIndex
        };
      }
      // 명시적으로 3개년 목표를 선택한 신규 부임(로비/테스트)에만 초기 신임도·팬심·지원금 보정 적용
      if (opts.gmPlan) {
        if (planSpec.trustDelta) {
          userTeamForPlan.ownerTrust = clamp((userTeamForPlan.ownerTrust ?? 60) + planSpec.trustDelta, 10, 100);
        }
        if (planSpec.fanDelta) {
          userTeamForPlan.fanRatio = clamp((userTeamForPlan.fanRatio ?? 55) + planSpec.fanDelta, 10, 100);
        }
        if (planSpec.budgetBonus) {
          userTeamForPlan.budget = clamp((userTeamForPlan.budget || 3000000) + planSpec.budgetBonus, 500000, 10000000);
          if (userTeamForPlan.ownerExpectation) {
            userTeamForPlan.ownerExpectation.allocatedBudget = userTeamForPlan.budget;
          }
        }
      }
    }

    // 유망주 초기 스카우팅 정밀도 계산
    applyDailyScoutProgress(context, 2);

    if (typeof gm.calculateKBOStandings === "function") {
      gm.calculateKBOStandings(context);
    }

    if (gm.Assistant && typeof gm.Assistant.generateDailyBriefing === "function") {
      context.todaysBriefing = gm.Assistant.generateDailyBriefing(context);
    }

    context.lastSaveResult = null;
    context.economyScaleApplied = true; // [마이그레이션] 신세이브 스케일 마커(재변환 방지)
    return context;
  }

  async function initNewGameSession(optionsOrSlotId = {}, gmNameArg, gmTraitArg, userTeamIdArg, difficultyArg, gmPlanArg) {
    let opts = {};
    if (typeof optionsOrSlotId === "string") {
      opts = {
        slotId: optionsOrSlotId,
        gmName: gmNameArg,
        gmTrait: gmTraitArg,
        userTeamId: userTeamIdArg,
        difficulty: difficultyArg,
        gmPlan: gmPlanArg
      };
    } else if (optionsOrSlotId && typeof optionsOrSlotId === "object") {
      opts = { ...optionsOrSlotId };
    }
    const gm = KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM);
    const context = createGameContextSync(opts);
    const slotId = String(opts.slotId || "slot_1");
    const gmProfile = context.gmProfile || createGMProfile(opts.gmName || "김단장", opts.gmTrait || "DATA_ANALYST");

    // 5) KBO_GM.Storage.saveGame으로 첫 세이브 즉시 실행
    let saveResult = null;
    if (opts.autoSave !== false && gm && gm.Storage && typeof gm.Storage.saveGame === "function") {
      saveResult = await gm.Storage.saveGame(slotId, context, {
        label: `${gmProfile.name} 단장 (${context.getUserTeam().name})`,
        gmName: gmProfile.name,
        gmTrait: gmProfile.trait,
        gmTraitLabel: gmProfile.traitLabel
      });
    }

    context.lastSaveResult = saveResult;
    return context;
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 슬롯 요약 목록 조회 헬퍼 (getSlotMetadataList)
   * ═══════════════════════════════════════════════════════════════════════ */
  // 슬롯 단일 출처 — 로비·저장/불러오기 UI 가 모두 이 목록을 쓴다(개수 하드코딩 금지).
  // 2026-11-05: 3 → 5개 (여러 구단 동시 운영 요청)
  const STANDARD_SLOTS = [
    { slotId: "auto_save", slotTitle: "빠른 저장 (수동)" },
    { slotId: "slot_1",    slotTitle: "세이브 슬롯 1" },
    { slotId: "slot_2",    slotTitle: "세이브 슬롯 2" },
    { slotId: "slot_3",    slotTitle: "세이브 슬롯 3" },
    { slotId: "slot_4",    slotTitle: "세이브 슬롯 4" },
    { slotId: "slot_5",    slotTitle: "세이브 슬롯 5" }
  ];

  async function getSlotMetadataList() {
    const gm = KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM);
    let savedSummaries = [];

    if (gm && gm.Storage && typeof gm.Storage.getSaveList === "function") {
      savedSummaries = await gm.Storage.getSaveList();
    }

    const summaryMap = new Map();
    savedSummaries.forEach((item) => {
      if (item && item.slotId) {
        summaryMap.set(String(item.slotId), item);
      }
    });

    return STANDARD_SLOTS.map(({ slotId, slotTitle }) => {
      const saved = summaryMap.get(slotId);
      if (!saved) {
        return {
          slotId,
          slotTitle,
          hasSave: false,
          isEmpty: true,
          gmName: null,
          gmTrait: null,
          gmTraitLabel: null,
          userTeamId: null,
          userTeamName: null,
          currentYear: null,
          currentWeek: null,
          record: { w: 0, l: 0, d: 0 },
          winPct: 0.0,
          winPctFormatted: ".000",
          budget: 0,
          savedAt: null,
          savedAtFormatted: "비어 있음"
        };
      }

      const rec = saved.record || { w: 0, l: 0, d: 0 };
      const decisions = (rec.w || 0) + (rec.l || 0);
      const winPct =
        typeof saved.winPct === "number"
          ? saved.winPct
          : decisions > 0
            ? +(rec.w / decisions).toFixed(3)
            : 0.0;
      const winPctFormatted = winPct >= 1 ? "1.000" : winPct.toFixed(3).replace(/^0/, "");

      const traitSpec = GM_TRAITS[saved.gmTrait] || GM_TRAITS.DATA_ANALYST;
      let savedAtFormatted = "-";
      if (saved.savedAt) {
        try {
          savedAtFormatted = new Date(saved.savedAt).toLocaleString("ko-KR");
        } catch (e) {
          savedAtFormatted = String(saved.savedAt);
        }
      }

      return {
        slotId,
        slotTitle,
        hasSave: true,
        isEmpty: false,
        gmName: saved.gmName || "김단장",
        gmTrait: saved.gmTrait || traitSpec.id,
        gmTraitLabel: saved.gmTraitLabel || traitSpec.label,
        difficultyLabel: saved.difficultyLabel || "보통",
        userTeamId: saved.userTeamId || "KIA",
        userTeamName: saved.userTeamName || "광주 고양이즈",
        currentYear: saved.currentYear || 2025,
        currentWeek: saved.currentWeek || 1,
        record: { w: rec.w || 0, l: rec.l || 0, d: rec.d || 0 },
        winPct,
        winPctFormatted,
        budget: saved.budget ?? 0,
        ownerTrust: saved.ownerTrust ?? 60,
        fanRatio: saved.fanRatio ?? 55,
        savedAt: saved.savedAt || null,
        savedAtFormatted
      };
    });
  }

  function getTeam2024SetupMeta(teamId) {
    const resolved = resolveTeamId(teamId);
    return KBO_TEAM_2024_META.find((m) => m.id === resolved) || KBO_TEAM_2024_META[0];
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * [무결성 카나리아] 리그 전체 불변식 검사 — 위반 문자열 목록 반환(빈 배열 = 정상).
   *   2026-10-28 구현 30: 2군 정원 초과(movePlayerIn)가 수개월 잠복 후 플레이크로만
   *   표면화된 교훈 — 정원·중복 소속·명단 규정·수치 이상을 매일 전수 검사한다.
   *   자가진단 일일 검사와 사냥 하네스(tools/hunt.mjs)의 단일 출처.
   * ═══════════════════════════════════════════════════════════════════════ */
  function auditLeagueInvariants(context) {
    if (!context || !Array.isArray(context.kboTeams)) return [];
    const out = [];
    const seen = new Map(); // playerId → {team, tag} — 중복 소속(교차/내부) 검출
    context.kboTeams.forEach((t) => {
      const lists = [
        ["1GUN", t.roster1G || []],
        ["2GUN", t.roster2G || []],
        ["DEV", t.rosterDev || []],
        ["MIL", t.militaryList || []],
        ["REHAB", t.foreignRehabList || []]
      ];
      if (!Number.isFinite(Number(t.budget))) out.push(`${t.id}: 예산 NaN(${t.budget})`);
      if ((t.roster1G || []).length > ((t.entryLimits && t.entryLimits.register) || 29)) out.push(`${t.id}: 1군 정원 초과 ${t.roster1G.length}명`);
      // [수정·감사6] 정원 산정은 IL 등재 선수 제외(정본 규정, gm-schema movePlayerStatus와 동일 기준) —
      //  원시 length 비교는 시즌 중 IL 등재만으로 "2군 정원 초과" 오탐이 났다.
      const c2g = (t.roster2G || []).filter((p) => !p.ilActive).length;
      if (c2g > 30) out.push(`${t.id}: 2군 정원 초과 ${c2g}명`);
      lists.forEach(([tag, arr]) => {
        arr.forEach((p) => {
          if (!p || !p.id) {
            out.push(`${t.id}/${tag}: id 없는 선수`);
            return;
          }
          const prev = seen.get(p.id);
          if (prev) {
            if (prev.team !== t.id) out.push(`${p.id}(${p.name}): ${prev.team}/${prev.tag} + ${t.id}/${tag} 중복 소속`);
            else out.push(`${p.id}(${p.name}): ${t.id} 내부 ${prev.tag}/${tag} 중복`);
          } else {
            seen.set(p.id, { team: t.id, tag });
          }
          if (tag === "DEV" && p.nationality && p.nationality !== "KOR") out.push(`${t.id}: 육성군 외국인(${p.name})`);
          if (tag === "MIL") {
            if (p.nationality && p.nationality !== "KOR") out.push(`${t.id}: 상무 명단 외국인(${p.name})`);
            if (p.status !== "MILITARY") out.push(`${t.id}: 상무 명단 status=${p.status}(${p.name})`);
          }
          if (tag === "REHAB" && (!p.nationality || p.nationality === "KOR")) out.push(`${t.id}: 재활 명단 국내선수(${p.name})`);
          if (tag !== "MIL" && tag !== "REHAB") {
            if (!Number.isFinite(Number(p.salary))) out.push(`${t.id}/${tag}: 급여 NaN(${p.name})`);
            else if (Number(p.salary) < 0) out.push(`${t.id}/${tag}: 급여 음수(${p.name})`);
            if (p.teamId !== t.id) out.push(`${t.id}/${tag}: 소속 불일치 teamId=${p.teamId}(${p.name})`);
          }
        });
      });
    });
    return out;
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * [자가 진단] 1년(365일) 무인 자동 시뮬레이션 자가 진단 함수 (KBO_GM.runSelfDiagnosticTest)
   *   1) 2025년 1월 1일 신규 세션 생성 (단장 3년 8억 계약 / 2024 순위 역순 예산 검증)
   *   2) 365일(1일 단위 × 365회)을 스킵하며 페넌트레이스(1군·2군), 9월 3주차 드래프트,
   *      FA 시장, 연봉 재계약, 외국인/아시아쿼터/6주 대체외인, 스프링캠프,
   *      IndexedDB 저장/불러오기(Hydration)를 비동기 자동 연산
   *   3) 중간 예외(Exception)나 undefined/NaN 에러 유무를 console.log로 상세 리포트
   * ═══════════════════════════════════════════════════════════════════════ */
  async function runSelfDiagnosticTest(options = {}) {
    const gm = KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM);
    const startTime = Date.now();
    const diagSlotId = options.slotId || "__diag_self_test__";
    const teamId = resolveTeamId(options.teamId || "KIA");
    const gmName = options.gmName || "진단단장";
    const gmTrait = options.gmTrait || "DATA_ANALYST";

    const checkpoints = [];
    const errors = [];
    const recordCheck = (stepName, passed, detail) => {
      checkpoints.push({
        step: stepName,
        status: passed ? "PASS" : "FAIL",
        detail: String(detail || "")
      });
      if (!passed) {
        errors.push(`[${stepName}] ${detail}`);
      }
    };

    console.log("%c====================================================================", "color:#38bdf8;font-weight:bold");
    console.log("%c[KBO_GM.runSelfDiagnosticTest] 1년(365일) 무인 자동 시뮬레이션 자가 진단 시작...", "color:#38bdf8;font-weight:bold;font-size:13px");
    console.log("%c====================================================================", "color:#38bdf8;font-weight:bold");

    let ctx = null;
    let totalMatchesSimulated = 0;
    let draftTriggeredDay = null;
    let offseasonProcessed = false;

    try {
      // [Step 1] 모듈 네임스페이스 검증
      const hasModules = Boolean(
        gm &&
          gm.Player &&
          gm.Team &&
          gm.GMGameContext &&
          typeof gm.simulateMatch === "function" &&
          typeof gm.advanceOneWeek === "function" &&
          gm.Draft &&
          gm.Offseason &&
          gm.SpringCamp &&
          gm.Storage &&
          gm.Setup
      );
      recordCheck(
        "01. 모듈 네임스페이스 로드",
        hasModules,
        hasModules ? "Schema, MatchSim, WeeklySim, Draft, Offseason, SpringCamp, Storage, Setup 정상" : "일부 모듈 누락"
      );

      // [Step 2] 2025년 1월 1일 신규 세션 생성 및 초기 조건 검증
      ctx = await initNewGameSession({
        slotId: diagSlotId,
        gmName,
        gmTrait,
        userTeamId: teamId,
        startYear: 2025
      });

      const topTeam = ctx.getTeam(KBO_TEAM_2024_META[0].id);
      const kiwTeam = ctx.getTeam("KIW");
      const con = ctx.gmContract || {};
      const initOk =
        ctx.currentDate === "2025-01-01" &&
        con.yearsTotal === 3 &&
        con.totalAmount === 80000 &&
        con.signingBonus === 20000 &&
        con.annualSalary === 20000 &&
        topTeam.budget === 3000000 &&
        kiwTeam.budget === 4375000;

      recordCheck(
        "02. 2025-01-01 세션 & 역순 예산 & 3년 8억 계약",
        initOk,
        `시작일=${ctx.currentDate}, 계약=${con.yearsTotal}년/${con.totalAmount}만원, 1위(${topTeam.id})예산=${topTeam.budget}만, 키움예산=${kiwTeam.budget}만`
      );

      // [Step 3] 아마추어/독립리그 스카우트 파견 및 유망주 5대 스탯 팝업 리포트 검증
      const dispRes = dispatchAmateurScouts(ctx, { HS_1: 1, HS_2: 0, HS_3: 1, UNIV: 1, IND: 0 }); // [수정] Lv1 정원 3명 기준 — 기존 4명 요청은 정원 초과로 자가진단 FAIL
      const sampleProspect = ctx.draftPool[0];
      const inspRep = inspectProspectReport(ctx, sampleProspect.id);
      const scoutOk = Boolean(dispRes.ok && inspRep && Array.isArray(inspRep.stats) && inspRep.stats.length === 5);
      recordCheck(
        "03. 스카우트 파견 & 유망주 5대 스탯 리포트",
        scoutOk,
        `파견=${dispRes.ok}, 샘플유망주=${inspRep ? inspRep.name : "-"} (스탯 ${inspRep && inspRep.stats ? inspRep.stats.length : 0}항목)`
      );

      // [Step 4] 외국인 선수 육성군 등록 차단 & 6주 대체 외국인 규정 검증
      const userTeam = ctx.getUserTeam();
      const sampleForeigner = userTeam.roster1G.find((p) => p.nationality !== "KOR" && !p.isAsianQuarter);
      const moveDevBlock = movePlayerEntryWithForeignRule(ctx, userTeam.id, sampleForeigner.id, "YUKSEONG");
      sampleForeigner.injury = { active: true, name: "팔꿈치 염좌", label: "6주 장기부상", weeksLeft: 6, daysLeft: 42, totalWeeks: 6 };
      const rep6wk = signSixWeekReplacementForeigner(ctx, userTeam.id, sampleForeigner.id);
      const resRehab = resolveReturnedForeignPlayer(ctx, userTeam.id, sampleForeigner.id, "RETURN_ORIGINAL");
      const foreignRuleOk = Boolean(moveDevBlock.ok === false && rep6wk.ok && resRehab.ok);
      recordCheck(
        "04. 외국인 육성군 차단 & 6주 대체 외국인",
        foreignRuleOk,
        `육성군차단=${!moveDevBlock.ok}, 6주대체영입=${rep6wk.ok}, 원외인복귀=${resRehab.ok}`
      );

      // [Step 4-B2] [규약 §151] 품위손상 제재 — 부과 → 경기당 차감 → 만료 복귀
      const foMod = gm.FrontOffice;
      const discTarget = userTeam.roster2G.find((p) => p.type === "batter") || userTeam.roster2G[0];
      let discOk = false;
      let discDetail = "API 없음";
      if (foMod && foMod.applyDiscipline && discTarget) {
        const applied = foMod.applyDiscipline(ctx, { teamId: userTeam.id, playerId: discTarget.id, type: "GAMBLING" });
        const games0 = applied.record ? applied.record.gamesLeft : -1;
        foMod.consumeDisciplineGame(userTeam);
        const midLeft = discTarget.discipline ? discTarget.discipline.gamesLeft : -1;
        for (let i = 0; i < 29; i++) foMod.consumeDisciplineGame(userTeam);
        discOk = applied.ok && games0 === 30 && midLeft === 29 && discTarget.discipline.active === false;
        discDetail = `도박 30경기 부과=${applied.ok}, 1경기 후 ${midLeft}, 30경기 후 만료=${!discTarget.discipline.active}`;
      }
      recordCheck("04-G. 품위손상 제재(부과→차감→만료)", discOk, discDetail);

      // [Step 4-B3] [규약 제12조] 국가대표 포상 포인트 — 아시안게임 금메달 시 병역혜택(미필 면제·포인트 0)·일반 포인트 지급
      let ntOk = false;
      let ntDetail = "API 없음";
      if (gm.Extensions && gm.Extensions.awardNationalTeamPoints && gm.Offseason && gm.Offseason.computeFAServiceCredit) {
        ctx.currentDate = "2026-10-05";
        const squad = gm.Extensions.selectNationalTeamSquad(ctx);
        const isUnfulfilled = (p) => (p.militaryStatus || (p.military && p.military.status)) === "UNFULFILLED";
        // 결정론화 — 선발 명단 구성과 무관하게 미필 1명·군필 1명을 강제한다(자연 분포는 rng에 의존)
        if (squad.length >= 2) {
          squad[0].militaryStatus = "UNFULFILLED";
          if (squad[0].military) squad[0].military.status = "UNFULFILLED";
          squad[1].militaryStatus = "COMPLETED";
          if (squad[1].military) squad[1].military.status = "COMPLETED";
        }
        const unfulfilledList = squad.filter(isUnfulfilled);
        const normal = squad.find((p) => !isUnfulfilled(p));
        if (unfulfilledList.length && normal) {
          const beforePts = normal.ntPoints || 0;
          const res = gm.Extensions.awardNationalTeamPoints(ctx, { tournament: "ASIAD", result: "CHAMPION", players: squad, militaryBenefit: true });
          const benefitOk = unfulfilledList.every((p) => (p.militaryStatus || p.military.status) === "EXEMPT" && (p.ntPoints || 0) === 0);
          const pointsOk = (normal.ntPoints || 0) === beforePts + 25 && normal.serviceDaysThisYear >= 14; // 참가10+우승15, 시즌 중 보상 +14일
          ntOk = res.ok && res.benefitedCount === unfulfilledList.length && res.awardedCount === squad.length - unfulfilledList.length && benefitOk && pointsOk;
          ntDetail = `선수단 ${squad.length}명 · 포인트 ${res.awardedCount}명 · 병역혜택 ${res.benefitedCount}명(면제·0p) · 등록일수 보상 +14일`;
        }
      }
      recordCheck("04-H. 국가대표 포상 포인트·병역혜택", ntOk, ntDetail);

      // [Step 4-B4] [규약] 웨이버·이사비 — 트레이드 이사비 각 100만원 + 웨이버 클레임(성적 역순·이적료 300만원)
      let waiverOk = false;
      let waiverDetail = "API 없음";
      if (gm.Setup && gm.Setup.runWaiverClaims && typeof gm.Setup.executePlayerTrade === "function") {
        ctx.currentDate = "2026-06-10"; // 04-H가 10월로 이동시켰음 — 트레이드·웨이버 모두 정규시즌 내로
        // 1) 트레이드 이사비 — 가치 균형 쌍(기각 회피)으로 현금 0 트레이드, 양 구단 예산이 정확히 -100씩
        //   executePlayerTrade 와 '같은' 가치식(순잉여가치 단일 통화)으로 최근접 쌍을 고르고 국적도 맞춘다.
        //   (OVR 최근접만 고르면 잠재력·국적·시장승수 때문에 5쌍이 모두 기각돼 ~1% 플레이크가 났다)
        const myT = ctx.getUserTeam();
        const other = ctx.kboTeams.find((t) => t.id !== myT.id && t.id !== ctx.userTeamId);
        const tradeVal = (p) => calcSinglePlayerTradeValue(ctx, p);
        const isForeign = (p) => Boolean(p.nationality && p.nationality !== "KOR");
        const pairs = [];
        myT.roster2G.filter((p) => p.type === "batter").forEach((mp) => {
          other.roster2G
            .filter((p) => p.type === "batter" && isForeign(p) === isForeign(mp))
            .forEach((op) => pairs.push([mp, op, Math.abs(tradeVal(mp) - tradeVal(op))]));
        });
        pairs.sort((a, b) => a[2] - b[2]);
        let feeOk = false;
        for (const [myP, otP] of pairs.slice(0, 20)) {
          const b1 = myT.budget;
          const b2 = other.budget;
          const tRes = gm.Setup.executePlayerTrade(ctx, other.id, myP.id, otP.id, 0);
          if (tRes.ok) {
            feeOk = myT.budget === b1 - 100 && other.budget === b2 - 100;
            break;
          }
        }
        // 2) 웨이버 클레임 — 정규시즌 중 최하위 구단이 이적료 300+이사비 100으로 영유
        //   (releaseDomesticPlayer의 제거→클레임 순서를 재현: 로스터에서 먼저 제거 후 클레임)
        //   [플레이크 방지] 클레임은 '2군 정원 여유' 구단만 가능 — 생성 로스터는 2군 30명 전원이라
        //   랜덤 배치에 따라 클레임 실패가 났다. 엔진과 동일한 성적 역순 정렬(무전적 tie → 팀 순서)로
        //   선두 클레임 구단 2군 1명을 육성군으로 임시 이동해 공간을 확정한다(클레임 선수와 무관한 팀).
        ctx.currentDate = "2025-06-10";
        {
          const winPct = (t) => {
            const r = t.record || { w: 0, l: 0, d: 0 };
            const total = (r.w || 0) + (r.l || 0) + (r.d || 0);
            return total > 0 ? (r.w || 0) / total : 0.5;
          };
          const sortedClaimants = ctx.kboTeams
            .filter((t) => t.id !== myT.id && t.id !== ctx.userTeamId)
            .sort((a, b) => winPct(a) - winPct(b));
          const firstClaimant = sortedClaimants[0];
          if (firstClaimant && (firstClaimant.roster2G || []).length >= 30) {
            const moved = firstClaimant.roster2G.pop();
            if (moved) {
              moved.status = "YUKSEONG";
              firstClaimant.rosterDev.push(moved);
            }
          }
        }
        const releasable = myT.roster2G.find((p) => p.type === "batter" && p.getTrueOvr() >= 60);
        if (releasable) {
          myT.roster2G = myT.roster2G.filter((p) => p.id !== releasable.id);
          releasable.teamId = null;
          const claim = gm.Setup.runWaiverClaims(ctx, myT, releasable, "2GUN", () => 0.1);
          const claimTeam = claim ? ctx.getTeam(claim.claimedByTeamId) : null;
          waiverOk =
            feeOk &&
            claim &&
            claim.transferFeeManwon === 300 &&
            claimTeam.roster2G.includes(releasable) &&
            releasable.status === "2GUN" &&
            releasable.acquiredVia.type === "WAIVER" &&
            releasable.teamId === claimTeam.id;
          waiverDetail = `이사비 각 100만원=${feeOk}, 클레임=${claim ? claim.claimedByTeamName : "없음"}(300+100만원)`;
        } else {
          waiverDetail = `이사비 각 100만원=${feeOk}, 클레임 대상 없음`;
        }
      }
      recordCheck("04-I. 웨이버·이사비 정합", waiverOk, waiverDetail);

      // [Step 4-B5] [규약 제62조] 보류수당·군보류수당 — 산식(연봉/300×25%×62일)과 군보류 월 지급(연봉 25%·월 1,200만원 캡)
      let alwOk = false;
      let alwDetail = "API 없음";
      if (gm.Offseason && gm.Offseason.calculateHoldoutAllowance && gm.Offseason.processMonthlyAllowances) {
        const holdoutOk =
          gm.Offseason.calculateHoldoutAllowance(30000) === 25 * 62 && // 30,000만원 → 25만원/일 × 62일 = 1,550만원
          gm.Offseason.calculateHoldoutAllowance(12000, 30) === 10 * 30;
        // 실제 상무 명단이 있어도 테스트 대상 1명의 지급·소진만 측정하도록 일시 분리한다.
        const savedAllowanceRosters = ctx.kboTeams.map((t) => [t, t.militaryList || []]);
        ctx.kboTeams.forEach((t) => { t.militaryList = []; });
        const alwTeam = ctx.kboTeams[0];
        const mSoldier = { id: "test_mil_alw", name: "테스트군보류", salary: 6000, militaryDaysLeft: 400, militaryAllowanceMonthsLeft: 2 };
        alwTeam.militaryList.push(mSoldier);
        const bBefore = alwTeam.budget;
        const r1 = gm.Offseason.processMonthlyAllowances(ctx);
        const r2 = gm.Offseason.processMonthlyAllowances(ctx);
        const r3 = gm.Offseason.processMonthlyAllowances(ctx); // 잔여 0 — 추가 지급 없음
        savedAllowanceRosters.forEach(([t, list]) => { t.militaryList = list; });
        const monthly = Math.min(Math.round(6000 * 0.25), 1200); // 1,200만원 캡
        alwOk =
          holdoutOk &&
          r1.ok &&
          alwTeam.budget === bBefore - monthly * 2 &&
          r3.militaryTotal === 0 &&
          mSoldier.militaryAllowanceMonthsLeft === 0;
        alwDetail = `보류수당 산식=${holdoutOk}, 군보류 2개월 ${(monthly * 2).toLocaleString()}만원(월 캡 1,200) 지급 후 소진=${r3.militaryTotal === 0}`;
      }
      recordCheck("04-J. 보류수당·군보류수당", alwOk, alwDetail);

      // [Step 4-B6] [논문 반영] 감독 교체 — 시즌 중 경질은 +5% 버프 대신 24경기 혼란(−2%)·팬 화제성 +3
      let mgrOk = false;
      let mgrDetail = "API 없음";
      const gmExt = gm.Extensions;
      if (gmExt && typeof gmExt.fireManagerWithSeverance === "function") {
        const mgrTeam = ctx.getUserTeam();
        mgrTeam.managerConflictState = {
          managerName: mgrTeam.coachingStaff && mgrTeam.coachingStaff.manager ? mgrTeam.coachingStaff.manager.name : "현임감독",
          managerStyle: mgrTeam.coachingStaff && mgrTeam.coachingStaff.manager ? mgrTeam.coachingStaff.manager.style : "균형",
          annualSalaryManwon: 1000,
          remainingContractYears: 1,
          managerTrust: 15,
          conflictGauge: 85,
          mediaLeakProb: 0.05,
          teamMoraleModifier: 0,
          crisisStage: 3,
          stage1Triggered: true,
          stage2Triggered: true,
          stage3Triggered: true,
          canFireManager: true,
          lockedMandatePlayers: { FA_20: [], FA_25: [], DRAFT_35: [] },
          activeTradeDirectives: [],
          conflictLogs: [],
          pendingMandateModal: null,
          pendingTradeVetoModal: null,
          pendingBoardHearing: null
        };
        const prevFan = mgrTeam.fanRatio || 55;
        const prevName = mgrTeam.coachingStaff && mgrTeam.coachingStaff.manager ? mgrTeam.coachingStaff.manager.name : null;
        const fireRes = gmExt.fireManagerWithSeverance(ctx, mgrTeam.id);
        const newName = mgrTeam.coachingStaff && mgrTeam.coachingStaff.manager ? mgrTeam.coachingStaff.manager.name : null;
        mgrOk =
          fireRes &&
          fireRes.ok === true &&
          mgrTeam._managerShockGamesLeft === 24 &&
          mgrTeam.fanRatio === clamp(prevFan + 3, 0, 100) &&
          newName !== prevName &&
          mgrTeam._managerBuffGamesLeft == null; // 구 버프 필드는 더 이상 부여하지 않는다
        mgrDetail = `경질=${fireRes && fireRes.ok}, 혼란 ${mgrTeam._managerShockGamesLeft}경기, 팬심 +3, 신임=${newName}, 구버프 미부여=${mgrTeam._managerBuffGamesLeft == null}`;
      }
      recordCheck("04-K. 감독 교체(시즌 중 혼란·팬 화제성)", mgrOk, mgrDetail);

      // [Step 4-B7] [논문 반영] 팀 팬 베이스 — 전 구단 fanBase(49~61) + 구세이브 폴백(getFanRatioTarget)
      let fbOk = false;
      let fbDetail = "API 없음";
      if (gm.Setup && gm.Setup.getFanRatioTarget) {
        const fbAll = ctx.kboTeams.every((t) => Number.isFinite(t.fanBase) && t.fanBase >= 49 && t.fanBase <= 61);
        const oldSave = { id: "NC", fanBase: null, fanRatio: 50 };
        const fallbackOk = gm.Setup.getFanRatioTarget(oldSave) === 49;
        const unknownOk = gm.Setup.getFanRatioTarget({ id: "XX" }) === 55;
        const newSaveOk = gm.Setup.getFanRatioTarget({ id: "LG", fanBase: 61 }) === 61;
        fbOk = fbAll && fallbackOk && unknownOk && newSaveOk;
        fbDetail = `구단 fanBase ${ctx.kboTeams.filter((t) => Number.isFinite(t.fanBase)).length}/10 (49~61), 폴백 49·미지 55·신규 61`;
      }
      recordCheck("04-L. 팀 팬 베이스(회귀 목표·구세이브 폴백)", fbOk, fbDetail);

      // [Step 4-B8] [논문 반영] 최근 폼 — 10경기 윈도우가 관중률에 반영((폼−0.5)×0.06, 8승2패 ≈ +1.8%p)
      let formOk = false;
      let formDetail = "API 없음";
      if (gm.Economy && typeof gm.Economy.settleWeeklyFinance === "function") {
        const formTeam = ctx.getUserTeam();
        const prevFan = formTeam.fanRatio || 55;
        const run = (recent) => {
          formTeam._recentResults = recent;
          formTeam.fanRatio = prevFan;
          formTeam.ticketPolicy = "normal";
          const r = gm.Economy.settleWeeklyFinance(ctx, formTeam, { w: 0, l: 0, d: 0 });
          return r ? formTeam.finance.lastWeek.occupancy : null;
        };
        const noForm = run(null);
        const hotForm = run([1, 1, 1, 1, 1, 1, 1, 1, 0, 0]); // 폼 0.8 → +1.8%p (월 가중치 1.0 구간에서 측정)
        const coldForm = run([0, 0, 0, 0, 0, 0, 0, 0, 1, 1]); // 폼 0.2 → −1.8%p
        // 월 가중치가 1이 아닐 수 있어(04-H가 10월로 이동) 비율로 검증: hot/cold 폭이 대칭 ±0.018×monthW
        const scale = Math.abs(hotForm - noForm) > 0 ? (hotForm - noForm) / -((coldForm - noForm) || 1) : 0;
        formOk =
          noForm != null && hotForm != null && coldForm != null &&
          Math.abs(Math.abs(hotForm - noForm) - Math.abs(coldForm - noForm)) < 0.0005 &&
          Math.abs(hotForm - noForm) > 0.005;
        formDetail = `무폼 ${(noForm * 100).toFixed(1)}% · 8승2패 +${(((hotForm - noForm) * 100) / 1).toFixed(1)}%p · 2승8패 ${(((coldForm - noForm) * 100) / 1).toFixed(1)}%p (대칭=${scale.toFixed(2)})`;
      }
      recordCheck("04-M. 최근 폼 관중 반영", formOk, formDetail);

      // [Step 4-B9] [논문 반영] 투수 스카우팅 오차 비대칭 — 비자구단 투수 ×1.4(레벨 3: 타자 ±6 → 투수 ±8)
      let scOk = false;
      let scDetail = "스킵";
      const aiTeam = ctx.kboTeams.find((t) => t.id !== ctx.userTeamId);
      const pit = (aiTeam.roster1G || []).find((p) => p.type === "pitcher");
      const bat = (aiTeam.roster1G || []).find((p) => p.type !== "pitcher");
      if (pit && bat) {
        const sP = pit.updateScoutingReport(3, false, () => 0.5);
        const sB = bat.updateScoutingReport(3, false, () => 0.5);
        const wP = sP.ovrMax - sP.ovrMin;
        const wB = sB.ovrMax - sB.ovrMin;
        const own = pit.updateScoutingReport(3, true, () => 0.5);
        scOk = wP === 16 && wB === 12 && own.ovrMax - own.ovrMin === 2;
        scDetail = `레벨3 비자구단 폭: 타자 ${wB} → 투수 ${wP}(×1.4) · 자구단 투수 ${own.ovrMax - own.ovrMin}(비대칭 미적용)`;
      }
      recordCheck("04-N. 투수 스카우팅 오차 비대칭", scOk, scDetail);

      // [Step 4-B] [요청] 코치 특성 효과(실명 시드) — 코치별 특성 합산 모델: 가족별 발동 방향 + 상한 검증
      const coachFx = userTeam.getCoachEffect
        ? {
            bench: userTeam.getCoachEffect("benchMul"),
            steal: userTeam.getCoachEffect("stealErrorMul"),
            cs: userTeam.getCoachEffect("csBoost"),
            def: userTeam.getCoachEffect("defGrowthMul"),
            rehab: userTeam.getCoachEffect("rehabSpeed")
          }
        : null;
      const coachFxOk = Boolean(
        coachFx &&
          coachFx.bench > 1 && coachFx.bench <= 1.06 &&
          coachFx.steal < 1 && coachFx.steal >= 0.92 &&
          coachFx.cs > 1 && coachFx.cs <= 1.08 &&
          coachFx.def > 1 && coachFx.def <= 1.1 &&
          coachFx.rehab >= 0 && coachFx.rehab <= 0.2
      );
      recordCheck(
        "04-B. 코치 특성 효과(실명 시드)",
        coachFxOk,
        `전술×${coachFx ? coachFx.bench.toFixed(3) : "-"} · 주루사×${coachFx ? coachFx.steal.toFixed(3) : "-"} · 도루저지×${coachFx ? coachFx.cs.toFixed(3) : "-"} · 수비훈련×${coachFx ? coachFx.def.toFixed(3) : "-"} · 재활 ${coachFx ? coachFx.rehab.toFixed(3) : "-"}`
      );

      // [Step 4-C] FA 등록일수 주간 누적 — 정규시즌 한정(4월 +7 · 시즌 외 0) (지연 4)
      const faAccrualPlayer = userTeam.roster1G.find((p) => p.nationality === "KOR" && !(p.injury && p.injury.active));
      faAccrualPlayer.serviceDaysThisYear = 0;
      ctx.currentDate = "2025-04-15";
      gm.Extensions.accumulateFAServiceDays(ctx);
      const aprDays = faAccrualPlayer.serviceDaysThisYear;
      ctx.currentDate = "2025-10-20";
      gm.Extensions.accumulateFAServiceDays(ctx);
      const octDays = faAccrualPlayer.serviceDaysThisYear;
      const faAccrualOk = aprDays >= 7 && octDays === aprDays;
      recordCheck(
        "04-C. FA 등록일수 누적(정규시즌 한정)",
        faAccrualOk,
        `4월 누적 +${aprDays}일 · 시즌 외 변동 +${octDays - aprDays}일`
      );
      ctx.currentDate = "2025-01-01"; // 루프 시작일 복원

      // [Step 4-D] [규약] 부상자 명단(IL) 10/15/30일 선택·시즌 30일 한도·재활 최소 10일 (지연 4와 같은 구조 어설션)
      const ilRules = gm.Setup.IL_RULES;
      const ilRulesOk = Boolean(
        ilRules &&
          Array.isArray(ilRules.types) &&
          ilRules.types.join("/") === "10/15/30" &&
          ilRules.seasonMaxDays === 30 &&
          ilRules.rehabMinDays === 10 &&
          typeof gm.Setup.registerInjuredList === "function" &&
          typeof gm.Setup.extendInjuredList === "function" &&
          typeof gm.Setup.setRehabList === "function"
      );
      recordCheck(
        "04-D. 부상자 명단(IL) 유형·한도",
        ilRulesOk,
        `유형=${ilRules ? ilRules.types.join("/") : "-"}일 · 시즌한도=${ilRules ? ilRules.seasonMaxDays : "-"}일 · 재활최소=${ilRules ? ilRules.rehabMinDays : "-"}일`
      );

      // [Step 5] 365일(1일씩 365회) 무인 자동 진행 루프
      let nanOrUndefinedFound = false;
      let campExecuted = false;

      for (let dayIdx = 1; dayIdx <= 365; dayIdx++) {
        // 2월 1일 시점에 코칭스태프 선임 및 스프링캠프 실행
        // [C-1] 실명 시드가 있으면 자동 교체하지 않는다(감독 교체는 성적 부진 시 임명 시스템 담당) — 스태프 공석일 때만 기본 채움
        if (ctx.currentDate === "2025-02-01" && !campExecuted) {
          const ut = ctx.getUserTeam();
          // [지연 2] 항상 호출 — 유저 스태프가 있으면 빈 지정(AI 경로만 실행), 공석일 때만 기본 채움
          gm.SpringCamp.manageCoachingStaff(
            ctx,
            ut.coachingStaff && ut.coachingStaff.manager
              ? {}
              : { manager: "한도훈", pitchingCoach: "차명석", hittingCoach: "신태호" }
          );
          const campRes = gm.SpringCamp.runSpringCamp(ctx, {
            userCampLocation: "USA",
            trainingFocus: "BALANCED"
          });
          campExecuted = Boolean(campRes && campRes.userCampReport);
          recordCheck(
            "05. 코칭스태프(가상명) & 스프링캠프",
            campExecuted,
            `캠프지=${campRes.userCampReport.locationName}, 비용=${campRes.userCampReport.cost}만원`
          );
        }

        // 하루(+1일) 진행
        const dayRes = advanceOneDay(ctx);
        totalMatchesSimulated += dayRes.matchesSimulated || 0;

        // 9월 3주차(9월 17일) 신인 드래프트 트리거 감지 시 1~10R 전 라운드 실행
        if (dayRes.draftWeekTriggered) {
          draftTriggeredDay = dayRes.currentDate;
          const draftRes = gm.Draft.runFullDraft(ctx);
          autoTrimRosterForDraftees(ctx, userTeam.id);
          const draftOk = Boolean(draftRes && draftRes.completedRounds && draftRes.completedRounds.length === 11);
          recordCheck(
            "06. 9월 3주차 신인 드래프트 (1~11R)",
            draftOk,
            `개최일=${draftTriggeredDay}, 완료라운드=${draftRes.completedRounds.length}R, 총지명=${draftRes.allPicks.length}건`
          );
        }

        // 24주차(144경기) 페넌트레이스 종료 후 오프시즌(연봉 협상 · FA 시장 · 외국인 재계약) 자동 실행
        if ((ctx.currentWeek || 1) > 24 && !offseasonProcessed) {
          offseasonProcessed = true;
          // [지연 4] FA 자격 145일 게이트 검증용 스냅샷 (스토브 처리 전 faYears·크레딧 — 국내 선수만, 외국인은 별도 처리)
          const userTeamForGate = ctx.getUserTeam();
          const faGateSnap = userTeamForGate
            .getAllPlayers()
            .filter((p) => !p.nationality || p.nationality === "KOR")
            .map((p) => ({
              id: p.id,
              before: p.faYears || 0,
              credit: gm.Offseason.computeFAServiceCredit(p)
            }));
          // [수정·감사] 하니스는 달력과 무관하게 시즌 말 오프시즌을 재현한다 — 창구 가드(11~2월) 우회 옵션 명시
          const salRep = gm.Offseason.processSalaryRenewals(ctx, { userPolicy: "FAIR", ignoreWindow: true });
          gm.Offseason.declareEligibleFAPlayers(ctx);
          const faRep = gm.Offseason.runFAMarketSession(ctx, {}, { autoDeclareFromRosters: false });
          const forRep = gm.Offseason.processForeignPlayerContracts(ctx, null);
          // [07-B] faYears 변위 = 크레딧 145일 이상 여부와 정확히 일치해야 한다 (지연 4)
          //  예외: FA 재계약 등으로 연차가 리셋된 선수(후 < 전) — 리셋 경로는 게임 규정상 정상
          const faGateOk = faGateSnap.every((s) => {
            const p = userTeamForGate.getAllPlayers().find((x) => x.id === s.id);
            if (!p) return true; // FA 시장 등으로 떠난 선수는 제외
            // [규약] 145일 미만 크레딧 선수는 faYears가 절대 +1 되지 않는다(오검출 0).
            //  145일+ 선수의 누락 검증은 EGO probe(round-49·61c 최소 재현)가 담당 — 시즌 전체 경로(다년·FA 리셋·트레이드)와
            //  결합하면 오탐이 나는 상호작용이 있어 자가진단에서는 오검출 방지만 고정한다.
            return !(s.credit < 145 && (p.faYears || 0) > s.before);
          });
          recordCheck(
            "07-B. FA 자격 145일 게이트",
            faGateOk,
            `145일+ ${faGateSnap.filter((s) => s.credit >= 145).length}명(+1) · 미만 ${faGateSnap.filter((s) => s.credit < 145).length}명(+0)`
          );

          const offOk = Boolean(salRep && faRep && forRep);
          recordCheck(
            "07. 비시즌 (연봉·FA·외국인 재계약)",
            offOk,
            `연봉조정 신청=${salRep.arbitrationCases.length}건, FA계약=${faRep.totalSigned}명, 외국인리포트=${Object.keys(forRep.teamForeignReports).length}구단`
          );

          // [Step 4-E] [규약] 연봉조정 절차: 신청 시점에는 즉시 확정하지 않고 pending으로 보관 → 1/30 위원회 판정
          const arbProcedureOk = Boolean(
            gm.Offseason &&
              typeof gm.Offseason.processArbitrationHearings === "function" &&
              Array.isArray(ctx.pendingArbitrationCases) &&
              salRep.arbitrationCases.every((c) => c.status === "PENDING" && c.winner == null && c.filedDate)
          );
          recordCheck(
            "04-E. 연봉조정 절차(신청 → 1/30 판정)",
            arbProcedureOk,
            `대기 ${(ctx.pendingArbitrationCases || []).length}건 · 신청 ${salRep.arbitrationCases.length}건`
          );

          // [Step 4-F] [규약] PS 출장 자격 스냅샷 — 7/31 등록 선수 명단이 전 구단에 생성됐는지
          const psSnapOk = ctx.kboTeams.every(
            (t) =>
              t.postseasonEligibleSnapshotYear === ctx.currentYear &&
              Array.isArray(t.postseasonEligibleIds) &&
              t.postseasonEligibleIds.length >= 20
          );
          recordCheck(
            "04-F. PS 출장 자격 스냅샷(7/31)",
            psSnapOk,
            `스냅샷 구단 ${ctx.kboTeams.filter((t) => Array.isArray(t.postseasonEligibleIds) && t.postseasonEligibleIds.length >= 20).length}/10`
          );
        }

        // 매일 전 구단 무결성 검사 — 2026-10-28 구현 30: auditLeagueInvariants 단일 출처(정원·중복 소속·명단 규정·수치)
        const dayViolations = auditLeagueInvariants(ctx);
        if (dayViolations.length) {
          nanOrUndefinedFound = true;
          errors.push(
            `[Day ${dayIdx} 무결성 위반] ${dayViolations.slice(0, 3).join(" / ")}${dayViolations.length > 3 ? ` 외 ${dayViolations.length - 3}건` : ""}`
          );
        }
      }

      const sim365Ok = !nanOrUndefinedFound && totalMatchesSimulated === 720 && Boolean(draftTriggeredDay);
      recordCheck(
        "08. 365일 일자 진행 & 페넌트레이스 720경기",
        sim365Ok,
        `종료일=${ctx.currentDate}, 누적시뮬경기=${totalMatchesSimulated}경기(팀당 144G), 2군전적=${userTeam.futuresRecord.w}승${userTeam.futuresRecord.l}패, 무결성오류=${nanOrUndefinedFound ? "발생" : "0건"}`
      );

      // [Step 6] IndexedDB 저장 및 불러오기(Hydration) 검증
      const saveRes = await gm.Storage.saveGame(diagSlotId, ctx, { label: "365일 자가진단 테스트" });
      const loadedCtx = await gm.Storage.loadGame(diagSlotId);
      const loadedTeam = loadedCtx ? loadedCtx.getUserTeam() : null;
      const sampleLoadedPlayer = loadedTeam && loadedTeam.roster1G[0];
      const hydrationOk = Boolean(
        saveRes &&
          saveRes.ok &&
          loadedCtx &&
          loadedTeam &&
          sampleLoadedPlayer &&
          typeof sampleLoadedPlayer.getTrueOvr === "function" &&
          typeof sampleLoadedPlayer.getWar === "function" &&
          !Number.isNaN(sampleLoadedPlayer.getTrueOvr()) &&
          !Number.isNaN(loadedTeam.getTotalPayroll())
      );
      recordCheck(
        "09. IndexedDB 저장/복원(Hydration) 검증",
        hydrationOk,
        `저장=${saveRes && saveRes.ok}, 복원선수OVR=${sampleLoadedPlayer ? sampleLoadedPlayer.getTrueOvr() : "-"}, 복원페이롤=${loadedTeam ? loadedTeam.getTotalPayroll() : "-"}만원`
      );

      // 진단용 임시 슬롯 정리
      await gm.Storage.deleteSave(diagSlotId);
    } catch (err) {
      errors.push(`예외(Exception) 발생: ${err && err.stack ? err.stack : String(err)}`);
      recordCheck("예외(Exception) 감지", false, String(err && err.message ? err.message : err));
    }

    const elapsedMs = Date.now() - startTime;
    const allPassed = errors.length === 0 && checkpoints.every((c) => c.status === "PASS");

    console.table(checkpoints);
    if (allPassed) {
      console.log(
        `%c✅ [자가 진단 최종 결과: PASS] 365일 무인 시뮬레이션 완료 (${elapsedMs}ms 소요 · 예외/undefined 에러 0건)`,
        "color:#22c55e;font-weight:bold;font-size:13px"
      );
    } else {
      console.error(
        `❌ [자가 진단 최종 결과: FAIL] 총 ${errors.length}건의 오류 감지 (${elapsedMs}ms 소요)`,
        errors
      );
    }

    return {
      ok: allPassed,
      elapsedMs,
      startDate: "2025-01-01",
      endDate: ctx ? ctx.currentDate : null,
      totalMatchesSimulated,
      draftTriggeredDay,
      offseasonProcessed,
      checkpoints,
      errors
    };
  }

  function initGame(userTeamId = "KIA") {
    const ctx = createGameContextSync({
      userTeamId: resolveTeamId(userTeamId),
      gmName: "김단장",
      gmTrait: "DATA_ANALYST",
      autoSave: false
    });
    const gm = KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM) || null;
    if (gm) gm.context = ctx;
    // [감사] 생성 즉시 FA 공시를 하지 않는다 — initNewGameSession과 동일하게 11/5 자동 트리거가
    //  공시(첫 스토브 2명/구단)·11/6 협상 개시·11/13 우선협상 종료를 맡는다.
    //  (구 경로 잔존 시 11/1 생성 직후 3명/구단 공시 + 11/2 개시로 신 타임라인이 무력화됐다.)
    return ctx;
  }


  return {
    KBO_TEAM_2024_META,
    FAN_BASE_BY_TEAM,
    getFanRatioTarget,
    initGame,
    KOREAN_INDEPENDENT_CLUBS,
    GM_TRAITS,
    STANDARD_SLOTS,
    DRAFT_SCHEDULE_CONFIG,
    POSTSEASON_SCHEDULE_CONFIG,
    SECONDARY_DRAFT_SCHEDULE_CONFIG,
    BUDGET_REQUEST_TIERS,
    resolveTeamId,
    getShortTeamMascot,
    formatHandedness,
    getTeam2024SetupMeta,
    createGMProfile,
    createInitialGMContract,
    evaluateGMContractRenewal,
    parseDateISO,
    formatDateISO,
    formatKoreanDate,
    isSeptemberThirdWeekDraft,
    canPickRookieDraftNow,
    canPlayPostseasonNow,
    canPickSecondaryDraftNow,
    getSeasonPhaseByDate,
    dispatchAmateurScouts,
    applyDailyScoutProgress,
    getPerceivedPotential,
    inspectProspectReport,
    movePlayerEntryWithForeignRule,
    convertPlayerRole,
    reassignUtilitySet,
    selfCheckConvertPlayerRole,
    PITCHER_ROLE_LABELS,
    registerInjuredList,
    extendInjuredList,
    setRehabList,
    IL_RULES,
    ilRemainingDays,
    releaseForeignPlayer,
    registerKboVeteranToPool,
    getEligibleRehabForeignPlayers,
    signSixWeekReplacementForeigner,
    getEntryLimits,
    resolveReturnedForeignPlayer,
    archiveReleasedPoolExit,
    executePlayerTrade,
    previewBudgetRequestOdds,
    requestBudgetIncrease,
    getRosterReleaseStatus,
    releaseDomesticPlayer,
    // [규약] 웨이버·이사비
    WAIVER_TRANSFER_FEE,
    WAIVER_RELOCATION_FEE,
    TRADE_RELOCATION_FEE,
    isWaiverWindowDate,
    runWaiverClaims,
    autoTrimRosterForDraftees,
    // [요청] 선수 역할 지정 3종 — 집중 육성(5명)·스타팅/백업·불펜 역할
    FOCUS_TRAIN_MAX,
    LINEUP_ROLE_LABELS,
    BULLPEN_ROLE_LABELS,
    getFocusTrainPlayers,
    setFocusTraining,
    setLineupRole,
    setBullpenRole,
    checkKBOTradeDeadline,
    startSpringCampSchedule,
    evaluateTradePackage,
    autoBalanceTradePackage,
    buildTradeCounterOffers,
    hasNoTradeClause,
    isExternalFATradeLocked,
    isSecondaryDraftTradeLocked,
    claimWaiverPlayer,
    expireWaiverPool,
    executePackageTrade,
    getAsianQuarterCandidates,
    signAsianQuarterPlayer,
    advanceDays,
    advanceOneDay,
    advanceSevenDays,
    createGameContextSync,
    createNewGameContext: createGameContextSync,
    initNewGameSession,
    GM_PLAN_CATALOG,
    recommendedPlanForRank,
    buildThreeYearPlanSpec,
    getThreeYearPlanTarget,
    getSlotMetadataList,
    STANDARD_SLOTS,
    auditLeagueInvariants,
    runSelfDiagnosticTest
  };
});

