/**
 * KBO 단장 모드 (v1.0) — Step 3-3: 전지훈련(스프링캠프), 코치진 인선, 구단주 목표 설정 및 새 시즌 개막 모듈 (KBO_GM.SpringCamp)
 * 의존 모듈:
 *   - Step 1-1: /public/gm-schema.js (Player, Team, GMGameContext, KBO_TEAM_META, createEmptySeasonRecord, generatePlayer)
 *   - Phase 2:  /public/gm-weekly-sim.js (updatePlayerMetrics, calculateKBOStandings)
 * 실행 환경: Client-Side Standalone (window.KBO_GM.SpringCamp) & Node/CommonJS 호환
 */

(function (root, factory) {
  const springModule = factory(root.KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM));
  if (typeof globalThis !== "undefined") {
    globalThis.KBO_GM = Object.assign(globalThis.KBO_GM || {}, { SpringCamp: springModule });
  }
  if (typeof window !== "undefined") {
    window.KBO_GM = Object.assign(window.KBO_GM || {}, { SpringCamp: springModule });
  }
  if (typeof module === "object" && module.exports) {
    module.exports = springModule;
  }
})(typeof globalThis !== "undefined" ? globalThis : typeof self !== "undefined" ? self : this, function (KBO_GM) {
  "use strict";

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const randInt = (lo, hi, rng = Math.random) => lo + Math.floor(rng() * (hi - lo + 1));
  const pick = (arr, rng = Math.random) => arr[Math.floor(rng() * arr.length)];
  const round100 = (v) => Math.round(v / 100) * 100;

  /* ═══════════════════════════════════════════════════════════════════════
   * 1. 전지훈련(스프링캠프) 장소 프리셋 & 코칭스태프 풀 정의
   * ═══════════════════════════════════════════════════════════════════════ */
  const CAMP_LOCATIONS = {
    USA: {
      id: "USA",
      name: "미국 애리조나/플로리다 캠프",
      cost: 35000,              // 3억 5,000만원
      injuryRisk: 0.008,        // 따뜻한 기후로 부상 위험 최저 (0.8%)
      statGainMul: 1.35,        // 능력치/TP 상승 효율 최고
      pitchMasteryMul: 1.45,    // 구종 숙련도 및 신구종 장착 확률 최고
      newPitchChance: 0.28,
      openingCond: 1.06,        // 개막 컨디션 최상
      desc: "고비용 · 부상 위험 최소 · 능력치 및 신구종 완성도 대폭 증가"
    },
    OKINAWA: {
      id: "OKINAWA",
      name: "일본 오키나와/미야자키 캠프",
      cost: 22000,              // 2억 2,000만원
      injuryRisk: 0.013,        // 부상 위험 낮음 (1.3%)
      statGainMul: 1.20,        // 실전 연습경기 중심 고른 성장
      pitchMasteryMul: 1.25,
      newPitchChance: 0.20,
      openingCond: 1.03,
      desc: "중상 비용 · 부상 위험 감소 · 연습경기 실전 감각 및 구종 숙련도 증가"
    },
    DOMESTIC: {
      id: "DOMESTIC",
      name: "국내 1차 캠프 (거제/제주/서산/함평)",
      cost: 5000,               // 5,000만원 (저비용)
      injuryRisk: 0.032,        // 꽃샘추위로 근육/관절 부상 위험 상승 (3.2%)
      statGainMul: 0.82,        // 훈련 효율 낮음
      pitchMasteryMul: 0.80,
      newPitchChance: 0.08,
      openingCond: 0.94,        // 개막 초반 컨디션 난조
      desc: "저비용 · 꽃샘추위 부상 위험 상승 · 개막 초반 컨디션 난조"
    }
  };

  // 감독 스타일별 특성 프리셋
  const MANAGER_STYLES = {
    데이터: {
      style: "데이터",
      label: "데이터중심형",
      tacticsBonus: 1.04,
      youthGrowthBonus: 1.04,
      smallBallBonus: 1.00,
      desc: "세이버메트릭스·수비 시프트·불펜 매치업 최적화 (전술 +4%)"
    },
    스몰볼: {
      style: "스몰볼",
      label: "스몰볼형",
      tacticsBonus: 1.03,
      youthGrowthBonus: 1.02,
      smallBallBonus: 1.12,
      desc: "기동력·작전야구·수비 기본기 극대화 (주력/수비 훈련 +12%)"
    },
    육성: {
      style: "육성",
      label: "육성형",
      tacticsBonus: 1.00,
      youthGrowthBonus: 1.22,
      smallBallBonus: 1.02,
      desc: "24세 이하 유망주·신인 능력치 및 구종 성장 속도 대폭 가속 (+22%)"
    },
    윈나우: {
      style: "윈나우",
      label: "윈나우형",
      tacticsBonus: 1.05,
      youthGrowthBonus: 0.95,
      smallBallBonus: 1.00,
      desc: "주전·베테랑 중심 단기전 및 정규시즌 승률 극대화 (전술 +5%)"
    },
    균형: {
      style: "균형",
      label: "균형형",
      tacticsBonus: 1.02,
      youthGrowthBonus: 1.06,
      smallBallBonus: 1.03,
      desc: "성적과 육성의 조화를 추구하는 밸런스형 리더십"
    }
  };

  // 가상 코칭스태프 인재 풀 — 2026-11-02부터 초기 스태프는 2026 실명 시드(gm-setup › COACHING_STAFF_SEED)가 담당하며,
  // 이 풀은 캠프 화면에서 감독·코치를 교체할 때 쓰는 (가상) 후보 풀로 유지한다.
  // [조사 반영] 실제 KBO 지도자 연봉(2024~2026): 감독 연봉 5~7억(계약금 포함 연평균 7~10억) · 수석코치 1.5~2.5억 · 코치 1~2억 · 초임 5,000만~7,000만
  const MANAGER_CANDIDATES = [
    { name: "한도훈", style: "데이터", salary: 60000 },
    { name: "강태산", style: "윈나우", salary: 55000 },
    { name: "류진석", style: "윈나우", salary: 70000 },
    { name: "박세진", style: "육성",   salary: 55000 },
    { name: "윤성호", style: "스몰볼", salary: 50000 },
    { name: "최현민", style: "육성",   salary: 50000 },
    { name: "장석우", style: "스몰볼", salary: 52000 },
    { name: "오건태", style: "균형",   salary: 50000 },
    { name: "서정후", style: "데이터", salary: 50000 },
    { name: "문태영", style: "데이터", salary: 50000 },
    { name: "신유성", style: "육성",   salary: 50000 },
    { name: "배진호", style: "윈나우", salary: 65000 }
  ];

  // [보강 5안] 은퇴 선수 → 지도자 전환 — 은퇴 아카이브의 레전드/경력자를 감독 후보로 재활용한다(KBO 관행).
  function retiredLeaderCandidates(context, max = 4) {
    const arc = context && Array.isArray(context.retiredArchive) ? context.retiredArchive : [];
    return arc
      .filter((e) => e && e.name && (e.legend || (Number(e.war) || 0) >= 18))
      .sort((a, b) => (Number(b.war) || 0) - (Number(a.war) || 0))
      .slice(0, max)
      .map((e) => ({
        name: e.name,
        style: e.type === "pitcher" ? "데이터" : (Number(e.war) || 0) >= 40 ? "윈나우" : "균형",
        salary: 50000,
        formerPlayer: true,
        careerWAR: Number(e.war) || 0,
        retiredYear: e.retiredYear || null,
        fromTeamId: e.teamId || null
      }));
  }

  const PITCHING_COACH_CANDIDATES = [
    { name: "구태준", specialty: "stuff",    trainBonus: 1.12, tacticsBonus: 1.03, injuryPrevBonus: 1.05, salary: 20000 },
    { name: "민성재", specialty: "control",  trainBonus: 1.10, tacticsBonus: 1.02, injuryPrevBonus: 1.10, salary: 18000 },
    { name: "남궁현", specialty: "control",  trainBonus: 1.11, tacticsBonus: 1.03, injuryPrevBonus: 1.08, salary: 20000 },
    { name: "조태웅", specialty: "movement", trainBonus: 1.10, tacticsBonus: 1.04, injuryPrevBonus: 1.04, salary: 18000 },
    { name: "하진수", specialty: "stuff",    trainBonus: 1.13, tacticsBonus: 1.02, injuryPrevBonus: 1.03, salary: 17000 },
    { name: "권석주", specialty: "stamina",  trainBonus: 1.08, tacticsBonus: 1.02, injuryPrevBonus: 1.14, salary: 15000 }
  ];

  const HITTING_COACH_CANDIDATES = [
    { name: "마동현", specialty: "contact", trainBonus: 1.12, clutchBonus: 1.04, salary: 20000 },
    { name: "석진우", specialty: "power",   trainBonus: 1.14, clutchBonus: 1.05, salary: 22000 },
    { name: "황보성", specialty: "power",   trainBonus: 1.11, clutchBonus: 1.03, salary: 17000 },
    { name: "고태민", specialty: "contact", trainBonus: 1.11, clutchBonus: 1.03, salary: 18000 },
    { name: "노준혁", specialty: "eye",     trainBonus: 1.12, clutchBonus: 1.03, salary: 18000 },
    { name: "안성빈", specialty: "speed",   trainBonus: 1.10, clutchBonus: 1.02, salary: 15000 }
  ];

  // 구단별 기본 오너 성향 (명문 / 리빌딩 / 가성비)
  const TEAM_OWNER_ARCHETYPE = {
    KIA: "PRESTIGE",
    LG:  "PRESTIGE",
    SAM: "PRESTIGE",
    DOO: "PRESTIGE",
    LOT: "PRESTIGE",
    SSG: "PRESTIGE",
    KT:  "MONEYBALL",
    NC:  "MONEYBALL",
    HAN: "REBUILDING",
    KIW: "MONEYBALL"
  };

  const LEARNABLE_PITCHES = ["SL", "CB", "CH", "FK", "SP", "FC", "FT", "SW", "SI", "KC"];

  /* ═══════════════════════════════════════════════════════════════════════
   * 2. [요청 1] 전지훈련 진행 (runSpringCamp)
   *    - 미국 / 오키나와 / 국내 캠프 선택
   *    - 비용 차감, 능력치(TP/st) 상승, 투수 구종 숙련도 및 신구종 습득, 부상/컨디션 처리
   * ═══════════════════════════════════════════════════════════════════════ */
  function runSpringCamp(context, options = {}) {
    if (!context || !Array.isArray(context.kboTeams)) {
      throw new Error("유효한 GMGameContext 인스턴스가 필요합니다.");
    }
    const rng = options.rng || Math.random;
    const userCampKey = (options.userCampLocation || options.location || "OKINAWA").toUpperCase();
    const trainingFocus = (options.trainingFocus || "BALANCED").toUpperCase();

    const teamCampReports = {};

    context.kboTeams.forEach((team) => {
      const isUserTeam = team.id === context.userTeamId;

      // 1) 캠프지 결정 (유저 구단은 지정된 옵션, AI 구단은 잔여 예산 기준 자동 선택)
      let locKey = "OKINAWA";
      if (isUserTeam) {
        locKey = CAMP_LOCATIONS[userCampKey] ? userCampKey : "OKINAWA";
      } else {
        const avail = team.getAvailableBudget ? team.getAvailableBudget() : team.budget - 1750000; // [스케일업 x2.5]
        if (avail >= 1375000 && rng() < 0.65) locKey = "USA"; // [스케일업 x2.5]
        else if (avail >= 625000) locKey = "OKINAWA"; // [스케일업 x2.5]
        else locKey = "DOMESTIC";
      }

      const camp = CAMP_LOCATIONS[locKey];
      team.budget = clamp((team.budget || 3000000) - camp.cost, -7500000, 10000000);

      const staff = team.coachingStaff || {};
      const mgrStyleKey = (staff.manager && staff.manager.style) || "균형";
      const mgrProfile = MANAGER_STYLES[mgrStyleKey] || MANAGER_STYLES.균형;
      const pitCoachBonus = (staff.pitchingCoach && staff.pitchingCoach.trainBonus) || 1.06;
      const hitCoachBonus = (staff.hittingCoach && staff.hittingCoach.trainBonus) || 1.06;
      const pitSpec = (staff.pitchingCoach && staff.pitchingCoach.specialty) || "control";
      const hitSpec = (staff.hittingCoach && staff.hittingCoach.specialty) || "contact";

      const allPlayers = team.getAllPlayers();
      const campInjuries = [];
      const newPitchUnlocked = [];
      const growthLogs = [];

      allPlayers.forEach((p) => {
        // 기존 경미한 피로도 초기화 및 캠프 개막 컨디션 부여
        p.fatigue = locKey === "DOMESTIC" ? 12 : 4;
        p.cond = camp.openingCond;

        // 캠프 부상 판정 (국내 캠프는 꽃샘추위로 부상 확률 높음)
        let injProb = camp.injuryRisk;
        if (p.iron) injProb *= 0.45;
        if (p.age >= 33) injProb *= 1.30;
        const injuryPrev = (staff.pitchingCoach && staff.pitchingCoach.injuryPrevBonus) || 1.0;
        injProb /= injuryPrev;

        // [수정·감사] 기존 부상이 있으면 부상 판정으로 덮어쓰지 않는다(난수는 기존과 동일하게 소비 — 스트림 유지)
        const alreadyInjured = Boolean(p.injury && p.injury.active);
        if (rng() < injProb && !alreadyInjured) {
          const weeks = randInt(1, 3, rng);
          const label = locKey === "DOMESTIC" ? "꽃샘추위 근육 경직/염좌" : "스프링캠프 훈련 중 경미 염좌";
          p.injury = {
            active: true,
            name: label,
            part: p.type === "pitcher" ? "어깨" : "햄스트링",
            label,
            weeksLeft: weeks,
            major: false
          };
          p.cond = 0.88;
          campInjuries.push({
            playerId: p.id,
            name: p.name,
            pos: p.pos,
            label,
            weeksLeft: weeks
          });
          return; // 부상 시 캠프 성장 제외
        }
        if (alreadyInjured) return; // 이월된 부상 — 캠프 성장 제외(부상 시계 무접촉)

        // 연령 및 잠재력 여유분에 따른 성장 계수
        const trueOvr = p.getTrueOvr();
        const potHeadroom = Math.max(0, (p.potential || 75) - trueOvr);
        const ageFactor = p.age <= 24 ? 1.35 * mgrProfile.youthGrowthBonus : p.age <= 28 ? 1.0 : p.age <= 32 ? 0.55 : 0.25;
        // [밸런스 보정] 최상위권(OVR 79+/81+/83+) 선수의 캠프 TP 무한 누적 둔화 (2026 실명 로스터 85+ 과잉 팽창 억제)
        const eliteCampMul = trueOvr >= 83 ? 0.12 : trueOvr >= 81 ? 0.30 : trueOvr >= 79 ? 0.58 : 1.0;
        const coachMul = p.type === "pitcher" ? pitCoachBonus : hitCoachBonus;

        const keys = p.type === "pitcher"
          ? ["control", "stuff", "velo", "stamina", "movement"]
          : ["contact", "power", "eye", "defense", "speed"];

        let totalStatGain = 0;
        const statDiffs = {};

        keys.forEach((k) => {
          let specMul = 1.0;
          if (p.type === "pitcher" && k === pitSpec) specMul = 1.25;
          if (p.type === "batter" && k === hitSpec) specMul = 1.25;
          if (mgrProfile.style === "스몰볼" && (k === "speed" || k === "defense")) specMul *= mgrProfile.smallBallBonus;
          if (isUserTeam && trainingFocus === "PITCHING" && p.type === "pitcher") specMul *= 1.15;
          if (isUserTeam && trainingFocus === "HITTING" && p.type === "batter") specMul *= 1.15;
          if (isUserTeam && trainingFocus === "ROOKIE_DEV" && p.age <= 23) specMul *= 1.22;

          // 훈련 포인트(TP) 획득 및 능력치(st) 반영
          // [C-3] 퓨처스·전력군코치 — 1군 외(2군·육성) 선수 성장 +2%
          const devMul = p.status !== "1GUN" && team.getCoachEffect ? team.getCoachEffect("devGrowthMul") : 1.0;
          const rawTpGain = (18 + Math.min(14, potHeadroom * 0.7)) * camp.statGainMul * ageFactor * eliteCampMul * coachMul * specMul * devMul * (0.65 + rng() * 0.7);
          p.tp = p.tp || {};
          p.tp[k] = (p.tp[k] || 0) + Math.round(rawTpGain);

          // TP 45점당 능력치 +1 상승 (단, 잠재력 한계치 이내)
          let gained = 0;
          while (p.tp[k] >= 45 && p.st[k] < Math.min(105, (p.potential || 80) + 1)) {
            p.tp[k] -= 45;
            p.st[k] = clamp(p.st[k] + 1, 20, 110);
            gained += 1;
          }
          if (gained > 0) {
            statDiffs[k] = gained;
            totalStatGain += gained;
          }
        });

        // 투수 전용: 구종 숙련도(m) 상승 및 신구종 장착
        let pitchMasteryGain = 0;
        if (p.type === "pitcher" && Array.isArray(p.pitches)) {
          p.pitches.forEach((pt) => {
            const mAdd = Math.max(1, Math.round((1.5 + rng() * 2.5) * camp.pitchMasteryMul * (p.age <= 26 ? 1.25 : 0.85)));
            const prevM = pt.m || 50;
            pt.m = clamp(prevM + mAdd, 20, 100);
            pitchMasteryGain += pt.m - prevM;
          });

          // 보유 구종이 4개 미만인 젊은 투수는 캠프에서 신구종 습득 가능
          if (p.pitches.length < 4 && p.age <= 29 && rng() < camp.newPitchChance) {
            const owned = new Set(p.pitches.map((x) => x.k));
            const availPitches = LEARNABLE_PITCHES.filter((pk) => !owned.has(pk));
            if (availPitches.length > 0) {
              const newKey = pick(availPitches, rng);
              const initMastery = clamp(Math.round(42 + camp.pitchMasteryMul * 8 + randInt(0, 8, rng)), 40, 68);
              p.pitches.push({ k: newKey, m: initMastery });
              newPitchUnlocked.push({
                playerId: p.id,
                name: p.name,
                pos: p.pos,
                pitchKey: newKey,
                mastery: initMastery
              });
            }
          }
        }

        if (totalStatGain > 0 || pitchMasteryGain >= 5) {
          growthLogs.push({
            playerId: p.id,
            name: p.name,
            pos: p.pos,
            age: p.age,
            totalStatGain,
            statDiffs,
            pitchMasteryGain,
            newTrueOvr: p.getTrueOvr()
          });
        }
      });

      // 스카우팅 리포트 갱신
      allPlayers.forEach((p) => {
        if (typeof p.updateScoutingReport === "function") {
          p.updateScoutingReport(context.scoutLevel || 1, isUserTeam, rng);
        }
      });

      growthLogs.sort((a, b) => (b.totalStatGain * 2 + b.pitchMasteryGain * 0.5) - (a.totalStatGain * 2 + a.pitchMasteryGain * 0.5));
      const campMvp = growthLogs[0] || null;

      teamCampReports[team.id] = {
        teamId: team.id,
        teamName: team.name,
        locationId: camp.id,
        locationName: camp.name,
        cost: camp.cost,
        remainingBudget: team.budget,
        campMvp,
        topGrowers: growthLogs.slice(0, 6),
        newPitchUnlocked,
        campInjuries
      };
    });

    const overseasReport = settleOffseasonOverseasTraining(context, { rng });

    return {
      year: context.currentYear,
      teamCampReports,
      userCampReport: teamCampReports[context.userTeamId] || null,
      overseasReport
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 3. [요청 2] 감독 및 코치진 계약 (manageCoachingStaff)
   *    - 감독(데이터중심형, 스몰볼형, 육성형, 윈나우형), 투수코치, 타격코치 영입/재계약
   * ═══════════════════════════════════════════════════════════════════════ */
  function getCoachingCandidates(context) {
    const base = MANAGER_CANDIDATES.map((m) => ({ ...m, ...(MANAGER_STYLES[m.style] || MANAGER_STYLES.균형) }));
    // 은퇴 선수 → 감독 후보(있을 때만). context 미전달(구 호출)이면 기존과 동일.
    const retired = retiredLeaderCandidates(context).map((m) => ({ ...m, ...(MANAGER_STYLES[m.style] || MANAGER_STYLES.균형) }));
    const internal = [];
    const usedNames = new Set();
    const userTeam = findStaffTeam(context, context && context.userTeamId);
    const coaches = userTeam && userTeam.coachingStaff && Array.isArray(userTeam.coachingStaff.coaches)
      ? userTeam.coachingStaff.coaches
      : [];
    coaches.forEach((c) => {
      if (!c || c.vacant || !c.name) return;
      if (c.role !== "bench" && c.role !== "futuresMgr") return;
      if (usedNames.has(c.name)) return;
      usedNames.add(c.name);
      const styleKey = c.role === "futuresMgr" ? "육성" : "균형";
      internal.push({
        name: c.name,
        style: styleKey,
        ...(MANAGER_STYLES[styleKey] || MANAGER_STYLES.균형),
        salary: 45000,
        internalPromotion: true,
        fromTitle: `${c.group || ""} ${c.title || ""}`.trim()
      });
    });
    const merged = internal.slice();
    base.concat(retired).forEach((m) => {
      if (!usedNames.has(m.name)) {
        usedNames.add(m.name);
        merged.push(m);
      }
    });
    return {
      managers: merged,
      pitchingCoaches: PITCHING_COACH_CANDIDATES.slice(),
      hittingCoaches: HITTING_COACH_CANDIDATES.slice()
    };
  }

  /* ── [요청] 전 직책 코치 임명 — 1군·2군·육성 전 슬롯(coaches[])에 역할별 가상 후보(결정론) 부여 ── */
  const COACH_CAND_SURNAMES = ["강", "고", "남궁", "류", "문", "배", "서", "신", "양", "오", "유", "전", "차", "채", "하", "황"];
  const COACH_CAND_GIVENS = ["동현", "명수", "성훈", "재영", "주형", "태광", "현석", "기훈", "대성", "범준", "상혁", "영진"];
  const COACH_ROLE_FLAVOR = {
    bench: "전체 조율·작전 보정",
    pitching: "투수 훈련 지도",
    bullpen: "불펜 관리·이닝 배분",
    hitting: "타격 훈련 지도",
    base: "주루·작전 지도",
    battery: "배터리·도루저지 관리",
    qc: "데이터·QC 분석",
    analysis: "전력분석·스카우팅",
    rehab: "재활·복귀 관리",
    futuresMgr: "2군 총괄 지휘",
    futures: "2군 육성 지도",
    dev: "전력군 육성 지도",
    staff: "현장 지원 스태프"
  };
  // FNV-1a — 같은 키는 항상 같은 후보(시뮬 rng 스트림 무영향, 멱등)
  function coachRoll(key) {
    let h = 2166136261;
    const s = String(key);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0) / 4294967296;
  }
  function findStaffTeam(context, teamId) {
    if (!context) return null;
    if (typeof context.getTeam === "function") return context.getTeam(teamId);
    return (context.kboTeams || []).find((t) => t.id === teamId) || null;
  }
  /** 슬롯별 가상 후보 max명 — 연봉은 현 코치 기준 0.85~1.30배, 이름·특기는 시드 고정(재렌더 동일) */
  function getCoachSlotCandidates(context, teamId, coachIndex, max = 3) {
    const team = findStaffTeam(context, teamId);
    const slot = team && team.coachingStaff && Array.isArray(team.coachingStaff.coaches) ? team.coachingStaff.coaches[coachIndex] : null;
    if (!slot) return [];
    const seed = `${teamId}|${coachIndex}|${slot.group}|${slot.title}|${slot.name}|${(context && context.currentYear) || 0}`;
    const baseSalary = Number(slot.salary) || 10000;
    const out = [];
    const used = new Set();
    for (let i = 0; i < max; i++) {
      const r1 = coachRoll(`${seed}|n${i}`);
      const r2 = coachRoll(`${seed}|f${i}`);
      const r3 = coachRoll(`${seed}|s${i}`);
      const surname = COACH_CAND_SURNAMES[Math.floor(r1 * COACH_CAND_SURNAMES.length)];
      const givenIdx = Math.floor(r2 * COACH_CAND_GIVENS.length);
      let name = surname + COACH_CAND_GIVENS[givenIdx];
      for (let k = 1; used.has(name) && k <= COACH_CAND_GIVENS.length; k++) {
        name = surname + COACH_CAND_GIVENS[(givenIdx + k) % COACH_CAND_GIVENS.length]; // 같은 슬롯 후보 이름 고유화
      }
      used.add(name);
      out.push({
        name,
        role: slot.role, // [요청] 특성 산출용 (이름+역할+직책 시드 → 후보마다 다른 특성)
        title: slot.title,
        salary: round100(baseSalary * (0.85 + r3 * 0.45)),
        flavor: COACH_ROLE_FLAVOR[slot.role] || "코치"
      });
    }
    return out;
  }
  function getStaffTrustSafe(context) {
    if (KBO_GM && KBO_GM.Extensions && typeof KBO_GM.Extensions.getStaffAutonomy === "function") {
      return KBO_GM.Extensions.getStaffAutonomy(context).trust;
    }
    return context && context.staffAutonomy && Number.isFinite(Number(context.staffAutonomy.trust))
      ? Number(context.staffAutonomy.trust)
      : 65;
  }
  function adjustStaffTrustSafe(context, delta, reason) {
    if (KBO_GM && KBO_GM.Extensions && typeof KBO_GM.Extensions.adjustStaffTrust === "function") {
      return KBO_GM.Extensions.adjustStaffTrust(context, delta, reason);
    }
    return null;
  }
  function isDerivedCoachSlot(cs, slot) {
    return Boolean(slot && cs && ((slot.role === "pitching" && cs.pitchingCoach) || (slot.role === "hitting" && cs.hittingCoach)));
  }
  function coachPrimaryPctSafe(slot) {
    if (!slot || !KBO_GM || typeof KBO_GM.coachTraitsOf !== "function") return 0;
    const tr = KBO_GM.coachTraitsOf(slot);
    return tr && tr.primary ? Number(tr.primary.pct) || 0 : 0;
  }
  function ensureCoachMarket(context) {
    if (!context.coachMarket || typeof context.coachMarket !== "object") {
      context.coachMarket = { year: context.currentYear || 2025, pendingOutflows: [], history: [] };
    }
    if (!Array.isArray(context.coachMarket.pendingOutflows)) context.coachMarket.pendingOutflows = [];
    if (!Array.isArray(context.coachMarket.history)) context.coachMarket.history = [];
    return context.coachMarket;
  }
  function pushCoachHistory(context, type, summary) {
    if (!context) return;
    const market = ensureCoachMarket(context);
    market.history.unshift({
      year: context.currentYear || 2025,
      date: context.currentDate || null,
      type,
      summary
    });
    if (market.history.length > 12) market.history.length = 12;
  }
  /** 전 직책 임명 적용 — 슬롯 이름·연봉을 후보로 교체(증액분은 여유 예산 검사). 감독/파생 투수·타격 슬롯은 각 선임 폼 담당. */
  function appointCoachToSlot(context, teamId, coachIndex, candidateIndex) {
    const team = findStaffTeam(context, teamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };
    const cs = team.coachingStaff || {};
    const coaches = Array.isArray(cs.coaches) ? cs.coaches : [];
    const slot = coaches[coachIndex];
    if (!slot) return { ok: false, reason: "코치 슬롯을 찾을 수 없습니다." };
    // 파생 슬롯(투수/타격코치)은 위 선임 폼이 대변하고 연봉 계산에서도 제외된다 — 여기서 교체하면 장부가 어긋난다.
    if (isDerivedCoachSlot(cs, slot)) {
      return { ok: false, reason: "이 직책은 '감독 및 투수·타격 코치 선임' 폼에서 처리합니다." };
    }
    const cand = getCoachSlotCandidates(context, teamId, coachIndex)[candidateIndex];
    if (!cand) return { ok: false, reason: "후보를 찾을 수 없습니다." };
    const trustLow = Boolean(context && team.id === context.userTeamId && context.staffAutonomy && getStaffTrustSafe(context) < 35);
    const effectiveSalary = trustLow ? round100(cand.salary * 1.15) : cand.salary;
    const delta = effectiveSalary - (Number(slot.salary) || 0);
    if (delta > 0 && typeof team.getAvailableBudget === "function" && team.getAvailableBudget() < delta) {
      return { ok: false, reason: `여유 예산 부족 — 증액분 ${round100(delta)}만원 필요` };
    }
    const prevName = slot.name;
    slot.name = cand.name;
    slot.salary = effectiveSalary;
    slot.vacant = false;
    slot.overseasTrained = false;
    slot.appointedBy = "GM";
    slot.appointedDate = (context && context.currentDate) || null;
    return { ok: true, slot, prevName, candidate: cand, delta, summary: `${slot.group} ${slot.title} — ${prevName} → ${cand.name} (연봉 ${effectiveSalary}만원)` };
  }

  /* ── 코치 유출 · 유입 · 구단 내 인사 이동 · 은퇴 선수 코치 연수 (v2) ── */
  function generateCoachOutflowOffers(context, options = {}) {
    const team = findStaffTeam(context, context && context.userTeamId);
    if (!team) return [];
    const market = ensureCoachMarket(context);
    const curYear = context.currentYear || 2025;
    if (!options.force && market.year === curYear && market.generatedYear === curYear) {
      return market.pendingOutflows;
    }
    const cs = team.coachingStaff || {};
    const coaches = Array.isArray(cs.coaches) ? cs.coaches : [];
    const others = (context.kboTeams || []).filter((t) => t && t.id !== team.id);
    const candidates = coaches
      .map((slot, index) => ({ slot, index, pct: coachPrimaryPctSafe(slot) }))
      .filter(({ slot }) => slot && !slot.vacant && slot.name && !isDerivedCoachSlot(cs, slot))
      .sort((a, b) => b.pct - a.pct);

    const trust = getStaffTrustSafe(context);
    const offers = [];
    if (candidates.length >= 1 && others.length > 0) {
      const c0 = candidates[0];
      const t1 = others[Math.floor(coachRoll(`outflow|${curYear}|poach|${c0.slot.name}`) * others.length)];
      const curSalary = Number(c0.slot.salary) || 10000;
      const offeredSalary = round100(curSalary * 1.20);
      const retainSalary = trust >= 75 ? round100(curSalary * 1.10) : offeredSalary;
      offers.push({
        id: `OUT:${curYear}:POACH:${c0.index}`,
        coachIndex: c0.index,
        coachName: c0.slot.name,
        role: c0.slot.role,
        title: c0.slot.title,
        group: c0.slot.group,
        currentSalary: curSalary,
        offeredSalary,
        retainSalary,
        targetTeamId: t1.id,
        targetTeamName: t1.name,
        reasonType: "POACH",
        unretainable: false,
        resolved: false
      });
    }
    if (trust < 35 && candidates.length >= 2 && others.length > 0) {
      const c1 = candidates[1];
      const t2 = others[Math.floor(coachRoll(`outflow|${curYear}|friction|${c1.slot.name}`) * others.length)];
      const curSalary = Number(c1.slot.salary) || 10000;
      const offeredSalary = round100(curSalary * 1.15);
      const retainSalary = round100(curSalary * 1.25);
      offers.push({
        id: `OUT:${curYear}:FRICTION:${c1.index}`,
        coachIndex: c1.index,
        coachName: c1.slot.name,
        role: c1.slot.role,
        title: c1.slot.title,
        group: c1.slot.group,
        currentSalary: curSalary,
        offeredSalary,
        retainSalary,
        targetTeamId: t2.id,
        targetTeamName: t2.name,
        reasonType: "FRICTION",
        unretainable: trust < 20,
        resolved: false
      });
    }
    market.year = curYear;
    market.generatedYear = curYear;
    market.pendingOutflows = offers;
    return offers;
  }

  function resolveCoachOutflow(context, offerId, decision) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const market = ensureCoachMarket(context);
    const offer = market.pendingOutflows.find((o) => o && o.id === offerId && !o.resolved);
    if (!offer) return { ok: false, reason: "처리할 코치 유출 오퍼를 찾을 수 없습니다." };
    const team = findStaffTeam(context, context.userTeamId);
    const cs = team && team.coachingStaff ? team.coachingStaff : null;
    const slot = cs && Array.isArray(cs.coaches) ? cs.coaches[offer.coachIndex] : null;
    if (!team || !slot) return { ok: false, reason: "대상 코치 슬롯을 찾을 수 없습니다." };

    const dec = String(decision || "").toUpperCase();
    if (dec === "RETAIN") {
      if (offer.unretainable) {
        return { ok: false, reason: "현장 신뢰도가 바닥(20 미만)이라 잔류 설득이 불가능합니다." };
      }
      const delta = Math.max(0, offer.retainSalary - (Number(slot.salary) || 0));
      if (delta > 0 && typeof team.getAvailableBudget === "function" && team.getAvailableBudget() < delta) {
        return { ok: false, reason: `여유 예산 부족 — 잔류 증액분 ${round100(delta)}만원 필요` };
      }
      slot.salary = offer.retainSalary;
      offer.resolved = true;
      offer.resolution = "RETAINED";
      adjustStaffTrustSafe(context, 2, `${offer.coachName} 코치 잔류 설득`);
      const summary = `${offer.coachName} (${offer.title}) 연봉 ${offer.retainSalary}만원으로 잔류 확정`;
      pushCoachHistory(context, "OUTFLOW", summary);
      return { ok: true, offer, slot, summary };
    }

    if (dec === "ALLOW") {
      const targetTeam = findStaffTeam(context, offer.targetTeamId);
      const tCs = targetTeam && targetTeam.coachingStaff ? targetTeam.coachingStaff : null;
      if (tCs && Array.isArray(tCs.coaches)) {
        const tSlot =
          tCs.coaches.find((c) => c && c.role === offer.role && !isDerivedCoachSlot(tCs, c)) ||
          tCs.coaches.find((c) => c && !isDerivedCoachSlot(tCs, c));
        if (tSlot) {
          tSlot.name = offer.coachName;
          tSlot.salary = offer.offeredSalary;
          tSlot.vacant = false;
        }
      }
      slot.name = `${slot.title} 대행`;
      slot.salary = round100((Number(slot.salary) || 10000) * 0.7);
      slot.vacant = true;
      slot.overseasTrained = false;
      offer.resolved = true;
      offer.resolution = "ALLOWED";
      const summary = `${offer.coachName} (${offer.title}) → ${offer.targetTeamName} 이적 허용 (대행 체제)`;
      pushCoachHistory(context, "OUTFLOW", summary);
      if (!Array.isArray(context.leagueNews)) context.leagueNews = [];
      context.leagueNews.unshift({
        date: context.currentDate || null,
        category: "COACH",
        headline: `[코치 이동] ${team.name} ${offer.coachName} ${offer.title}, ${offer.targetTeamName} 합류`
      });
      return { ok: true, offer, slot, summary };
    }

    return { ok: false, reason: "유효하지 않은 결정입니다." };
  }

  function getCoachMarketPool(context) {
    if (!context) return [];
    const curYear = context.currentYear || 2025;
    const trust = getStaffTrustSafe(context);
    const frictionMul = context.staffAutonomy && trust < 35 ? 1.15 : 1.0;
    const pool = [];
    const userTeam = findStaffTeam(context, context.userTeamId);
    const existingNames = new Set(
      ((userTeam && userTeam.coachingStaff && userTeam.coachingStaff.coaches) || [])
        .map((c) => c && c.name)
        .filter(Boolean)
    );

    // 1) 구단 연수 복귀 (TRAINEE_RETURN)
    const trainees = Array.isArray(context.coachTrainees) ? context.coachTrainees : [];
    trainees.forEach((t) => {
      if (!t || t.status !== "GRADUATED") return;
      pool.push({
        id: `TR:${t.playerId}`,
        source: "TRAINEE_RETURN",
        sourceLabel: "구단 연수 복귀",
        name: t.name,
        roleHint: t.type === "pitcher" ? "pitching" : "hitting",
        salary: 12000,
        buyout: 0,
        overseasTrained: t.track === "OVERSEAS",
        playerId: t.playerId,
        flavor: t.track === "OVERSEAS" ? "해외 코치 연수 수료 (특성 강화)" : "국내 구단 코치 연수 수료"
      });
    });

    // 2) 자유계약·외부 코치 (FA, 연도 시드 4명)
    const faRoles = ["bullpen", "hitting", "staff", "futures"];
    const faBases = [11000, 12000, 10000, 10000];
    const usedFa = new Set();
    faRoles.forEach((role, i) => {
      const r1 = coachRoll(`fa|${curYear}|n|${i}`);
      const r2 = coachRoll(`fa|${curYear}|g|${i}`);
      const surname = COACH_CAND_SURNAMES[Math.floor(r1 * COACH_CAND_SURNAMES.length)];
      const givenIdx = Math.floor(r2 * COACH_CAND_GIVENS.length);
      let name = surname + COACH_CAND_GIVENS[givenIdx];
      for (let k = 1; usedFa.has(name) && k <= COACH_CAND_GIVENS.length; k++) {
        name = surname + COACH_CAND_GIVENS[(givenIdx + k) % COACH_CAND_GIVENS.length];
      }
      usedFa.add(name);
      if (existingNames.has(name)) return;
      pool.push({
        id: `FA:${curYear}:${i}`,
        source: "FA",
        sourceLabel: "자유계약 코치",
        name,
        roleHint: role,
        salary: round100(faBases[i] * frictionMul),
        buyout: 0,
        overseasTrained: false,
        flavor: COACH_ROLE_FLAVOR[role] || "외부 코치"
      });
    });

    // 3) 타 구단 현직 코치 스카우트 (POACH_TARGET, 주 특성 상위 3명)
    const poachCandidates = [];
    (context.kboTeams || []).forEach((other) => {
      if (!other || other.id === context.userTeamId) return;
      const oCs = other.coachingStaff || {};
      const oCoaches = Array.isArray(oCs.coaches) ? oCs.coaches : [];
      oCoaches.forEach((slot, idx) => {
        if (!slot || slot.vacant || !slot.name || isDerivedCoachSlot(oCs, slot)) return;
        poachCandidates.push({ other, slot, idx, pct: coachPrimaryPctSafe(slot) });
      });
    });
    poachCandidates
      .sort((a, b) => b.pct - a.pct)
      .slice(0, 3)
      .forEach(({ other, slot, idx }) => {
        const cur = Number(slot.salary) || 10000;
        pool.push({
          id: `POACH:${other.id}:${idx}`,
          source: "POACH_TARGET",
          sourceLabel: `${other.name} 스카우트`,
          name: slot.name,
          roleHint: slot.role,
          fromTeamId: other.id,
          fromTeamName: other.name,
          fromSlotIndex: idx,
          salary: round100(cur * 1.20 * frictionMul),
          buyout: 2000,
          overseasTrained: Boolean(slot.overseasTrained),
          flavor: `${other.name} ${slot.group || ""} ${slot.title || ""}`.trim()
        });
      });

    // 4) 은퇴 레전드 코치 (RETIRED_LEGEND, 상위 3명)
    const traineeIds = new Set(trainees.map((t) => t && t.playerId).filter(Boolean));
    const traineeNames = new Set(trainees.map((t) => t && t.name).filter(Boolean));
    const archive = Array.isArray(context.retiredArchive) ? context.retiredArchive : [];
    archive
      .filter(
        (e) =>
          e &&
          e.id &&
          e.name &&
          (e.legend || (Number(e.war) || 0) >= 18) &&
          !existingNames.has(e.name) &&
          !traineeIds.has(e.id) &&
          !traineeNames.has(e.name)
      )
      .sort((a, b) => (Number(b.war) || 0) - (Number(a.war) || 0))
      .slice(0, 3)
      .forEach((e) => {
        pool.push({
          id: `LEG:${e.id}`,
          source: "RETIRED_LEGEND",
          sourceLabel: "은퇴 레전드",
          name: e.name,
          roleHint: e.type === "pitcher" ? "pitching" : "hitting",
          salary: 14000,
          buyout: 0,
          overseasTrained: false,
          careerWAR: Number(e.war) || 0,
          flavor: `통산 WAR ${(Number(e.war) || 0).toFixed(1)} 출신`
        });
      });

    return pool;
  }

  function recruitCoachFromMarket(context, candidateId, targetSlotIndex) {
    const team = findStaffTeam(context, context && context.userTeamId);
    if (!team) return { ok: false, reason: "유저 구단을 찾을 수 없습니다." };
    const cand = getCoachMarketPool(context).find((c) => c && c.id === candidateId);
    if (!cand) return { ok: false, reason: "영입 후보를 찾을 수 없습니다." };
    const cs = team.coachingStaff || {};
    const coaches = Array.isArray(cs.coaches) ? cs.coaches : [];
    const slot = coaches[targetSlotIndex];
    if (!slot) return { ok: false, reason: "배치할 코치 슬롯을 찾을 수 없습니다." };
    if (isDerivedCoachSlot(cs, slot)) {
      return { ok: false, reason: "파생 투수/타격 코치 슬롯은 감독·코치 선임 폼에서 교체합니다." };
    }
    const salaryDelta = Math.max(0, cand.salary - (Number(slot.salary) || 0));
    const totalNeed = salaryDelta + (cand.buyout || 0);
    if (totalNeed > 0 && typeof team.getAvailableBudget === "function" && team.getAvailableBudget() < totalNeed) {
      return { ok: false, reason: `여유 예산 부족 — 총 ${round100(totalNeed)}만원 필요` };
    }
    if (cand.buyout > 0) {
      team.budget = clamp((team.budget || 0) - cand.buyout, -7500000, 10000000);
    }
    if (cand.source === "POACH_TARGET") {
      const other = findStaffTeam(context, cand.fromTeamId);
      const oSlot = other && other.coachingStaff && Array.isArray(other.coachingStaff.coaches)
        ? other.coachingStaff.coaches[cand.fromSlotIndex]
        : null;
      if (oSlot) {
        oSlot.name = `${oSlot.title} 대행`;
        oSlot.salary = round100((Number(oSlot.salary) || 10000) * 0.7);
        oSlot.vacant = true;
        oSlot.overseasTrained = false;
      }
    } else if (cand.source === "TRAINEE_RETURN") {
      const tItem = (context.coachTrainees || []).find((t) => t && t.playerId === cand.playerId);
      if (tItem) tItem.status = "HIRED";
      adjustStaffTrustSafe(context, 2, `${cand.name} 연수 코치 복귀 임명`);
    } else if (cand.source === "RETIRED_LEGEND") {
      adjustStaffTrustSafe(context, 3, `${cand.name} 레전드 코치 영입`);
    }

    slot.name = cand.name;
    slot.salary = cand.salary;
    slot.vacant = false;
    slot.overseasTrained = Boolean(cand.overseasTrained);
    slot.appointedBy = "GM";
    slot.appointedDate = (context && context.currentDate) || null;

    const summary = `${slot.group} ${slot.title}에 ${cand.name} (${cand.sourceLabel}) 영입 (연봉 ${cand.salary}만원)`;
    pushCoachHistory(context, "INFLOW", summary);
    return { ok: true, slot, candidate: cand, summary };
  }

  function transferCoachInternal(context, teamId, fromIndex, toIndex) {
    const team = findStaffTeam(context, teamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };
    const cs = team.coachingStaff || {};
    const coaches = Array.isArray(cs.coaches) ? cs.coaches : [];
    if (
      !Number.isInteger(fromIndex) ||
      !Number.isInteger(toIndex) ||
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= coaches.length ||
      toIndex >= coaches.length
    ) {
      return { ok: false, reason: "유효하지 않은 코치 슬롯 인덱스입니다." };
    }
    const fromSlot = coaches[fromIndex];
    const toSlot = coaches[toIndex];
    const groupLevel = (g) => (g === "1군" ? 2 : g === "2군" ? 1 : 0);
    const fromLevel = groupLevel(fromSlot.group);
    const toLevel = groupLevel(toSlot.group);
    const direction = toLevel > fromLevel ? "PROMOTE" : toLevel < fromLevel ? "DEMOTE" : "LATERAL";

    let promotedSalary = Number(fromSlot.salary) || 10000;
    if (direction === "PROMOTE") {
      promotedSalary = round100(promotedSalary * 1.10);
      const delta = Math.max(0, promotedSalary - (Number(fromSlot.salary) || 0));
      if (delta > 0 && typeof team.getAvailableBudget === "function" && team.getAvailableBudget() < delta) {
        return { ok: false, reason: `여유 예산 부족 — 승격 연봉 인상분 ${round100(delta)}만원 필요` };
      }
    }

    const keys = ["name", "salary", "vacant", "overseasTrained", "appointedBy", "appointedDate"];
    keys.forEach((k) => {
      const tmp = fromSlot[k];
      fromSlot[k] = toSlot[k];
      toSlot[k] = tmp;
    });
    if (direction === "PROMOTE") {
      toSlot.salary = promotedSalary;
    }

    // 파생 투수/타격 슬롯 동기화 — 장부 및 UI 정합성 유지
    [fromSlot, toSlot].forEach((s) => {
      if (s.role === "pitching" && cs.pitchingCoach) {
        cs.pitchingCoach.name = s.name;
        cs.pitchingCoach.salary = s.salary;
      }
      if (s.role === "hitting" && cs.hittingCoach) {
        cs.hittingCoach.name = s.name;
        cs.hittingCoach.salary = s.salary;
      }
    });

    const trustDelta = direction === "PROMOTE" ? 2 : direction === "DEMOTE" ? -3 : 0;
    const dirLabel = direction === "PROMOTE" ? "승격" : direction === "DEMOTE" ? "강등" : "보직 이동";
    const summary = `${toSlot.name} (${fromSlot.group} ${fromSlot.title} → ${toSlot.group} ${toSlot.title}, ${dirLabel})`;
    if (context && team.id === context.userTeamId) {
      if (trustDelta !== 0) adjustStaffTrustSafe(context, trustDelta, summary);
      pushCoachHistory(context, "INTERNAL", summary);
    }
    return { ok: true, direction, trustDelta, summary };
  }

  function getRetirementTraineeCandidates(context) {
    if (!context || !Array.isArray(context.retiredArchive)) return [];
    const curYear = context.currentYear || 2025;
    const trainees = Array.isArray(context.coachTrainees) ? context.coachTrainees : [];
    const traineeIds = new Set(trainees.map((t) => t && t.playerId).filter(Boolean));
    return context.retiredArchive
      .filter(
        (e) =>
          e &&
          e.id &&
          e.name &&
          e.teamId === context.userTeamId &&
          e.reason === "RETIRE" &&
          curYear - (Number(e.retiredYear) || curYear) <= 2 &&
          !traineeIds.has(e.id)
      )
      .sort((a, b) => (b.legend ? 1 : 0) - (a.legend ? 1 : 0) || (Number(b.war) || 0) - (Number(a.war) || 0))
      .slice(0, 5);
  }

  function offerCoachTraining(context, playerId, track = "DOMESTIC") {
    const team = findStaffTeam(context, context && context.userTeamId);
    if (!team) return { ok: false, reason: "유저 구단을 찾을 수 없습니다." };
    const trackKey = String(track || "DOMESTIC").toUpperCase() === "OVERSEAS" ? "OVERSEAS" : "DOMESTIC";
    const cost = trackKey === "OVERSEAS" ? 8000 : 3000;
    const trustDelta = trackKey === "OVERSEAS" ? 4 : 2;
    const existing = Array.isArray(context.coachTrainees) ? context.coachTrainees : [];
    if (existing.some((t) => t && t.playerId === playerId)) {
      return { ok: false, reason: "이미 코치 연수에 등록된 선수입니다." };
    }
    const arc = Array.isArray(context.retiredArchive) ? context.retiredArchive : [];
    const target = arc.find((e) => e && e.id === playerId && e.teamId === context.userTeamId && e.reason === "RETIRE");
    if (!target) return { ok: false, reason: "연수 대상 은퇴 선수를 찾을 수 없습니다." };
    if (typeof team.getAvailableBudget === "function" && team.getAvailableBudget() < cost) {
      return { ok: false, reason: `여유 예산 부족 — 연수 비용 ${cost}만원 필요` };
    }

    team.budget = clamp((team.budget || 0) - cost, -7500000, 10000000);
    if (!Array.isArray(context.coachTrainees)) context.coachTrainees = [];
    const curYear = context.currentYear || 2025;
    const trainee = {
      playerId: target.id,
      name: target.name,
      pos: target.pos,
      type: target.type || "batter",
      retiredYear: target.retiredYear || curYear,
      careerWAR: Number(target.war) || 0,
      legend: Boolean(target.legend),
      track: trackKey,
      cost,
      startedYear: curYear,
      returnYear: curYear + 1,
      status: "TRAINING"
    };
    context.coachTrainees.push(trainee);
    const summary = `${target.name} ${trackKey === "OVERSEAS" ? "해외" : "국내"} 코치 연수 파견 (비용 ${cost}만원)`;
    adjustStaffTrustSafe(context, trustDelta, summary);
    pushCoachHistory(context, "TRAINEE", summary);
    return { ok: true, trainee, summary };
  }

  function advanceCoachTraineesForYear(context) {
    if (!context || !Array.isArray(context.coachTrainees)) return [];
    const curYear = context.currentYear || 2025;
    const graduated = [];
    context.coachTrainees.forEach((t) => {
      if (t && t.status === "TRAINING" && (Number(t.returnYear) || 0) <= curYear) {
        t.status = "GRADUATED";
        graduated.push(t);
        pushCoachHistory(
          context,
          "TRAINEE",
          `${t.name} ${t.track === "OVERSEAS" ? "해외" : "국내"} 코치 연수 수료 — 코치 시장 복귀`
        );
      }
    });
    return graduated;
  }
  /** 전 직책 임명 자가점검 (assert 기반) */
  function selfCheckCoachAppoint() {
    const errors = [];
    const coach = { group: "2군", title: "수비코치", name: "원코치", role: "futures", salary: 10000 };
    let avail = 9000;
    const team = {
      id: "T1",
      budget: 1000000,
      coachingStaff: {
        manager: { name: "감독" },
        coaches: [coach, { group: "1군", title: "투수코치", name: "파생", role: "pitching", salary: 12000 }],
        pitchingCoach: { name: "파생", salary: 12000 }
      },
      getAllPlayers: () => [],
      getTotalPayroll: () => 22000,
      getAvailableBudget: () => avail
    };
    const ctx = { currentYear: 2025, currentDate: "2025-01-01", userTeamId: "T1", kboTeams: [team] };
    const c1 = getCoachSlotCandidates(ctx, "T1", 0);
    const c2 = getCoachSlotCandidates(ctx, "T1", 0);
    if (c1.length !== 3) errors.push("후보 수가 3이 아닙니다.");
    if (JSON.stringify(c1) !== JSON.stringify(c2)) errors.push("후보가 결정론이 아닙니다.");
    if (c1.some((c) => !(c.salary > 0))) errors.push("후보 연봉이 없습니다.");
    if (new Set(c1.map((c) => c.name)).size !== c1.length) errors.push("한 슬롯 후보 이름이 중복됩니다.");
    if (appointCoachToSlot(ctx, "T1", 1, 0).ok) errors.push("파생 투수코치 슬롯 교체가 차단되지 않았습니다.");
    const bestIdx = c1.reduce((a, c, i) => (c.salary > c1[a].salary ? i : a), 0);
    if (c1[bestIdx].salary > (Number(coach.salary) || 0)) {
      avail = 100; // 증액 후보는 여유 예산 부족으로 거부되어야 한다
      if (appointCoachToSlot(ctx, "T1", 0, bestIdx).ok) errors.push("예산 초과 선임이 통과했습니다.");
      avail = 9000;
    }
    const worstIdx = c1.reduce((a, c, i) => (c.salary < c1[a].salary ? i : a), 0);
    const okRes = appointCoachToSlot(ctx, "T1", 0, worstIdx); // 최저가 후보 — 증액이어도 ≤3000 < 9000 이라 항상 통과
    if (!okRes.ok) errors.push("후보 선임이 실패했습니다: " + (okRes.reason || ""));
    else if (coach.name !== okRes.candidate.name || coach.salary !== okRes.candidate.salary) errors.push("선임 후 슬롯이 갱신되지 않았습니다.");
    if (coach.appointedDate !== "2025-01-01") errors.push("선임일이 기록되지 않았습니다.");
    return { ok: errors.length === 0, errors };
  }
  /** [요청] 코치 특성 자가점검 — 결정론·가족 매핑·후보별 차이·효과 테이블·상한 */
  function selfCheckCoachTraits() {
    const errors = [];
    if (!KBO_GM || typeof KBO_GM.coachTraitsOf !== "function") return { ok: false, errors: ["coachTraitsOf 미로드(schema 필요)"] };
    const traitsOf = KBO_GM.coachTraitsOf;
    const effectsOf = KBO_GM.computeCoachEffects;
    const tr1 = traitsOf({ name: "박기남", role: "staff", title: "수비코치" });
    const tr2 = traitsOf({ name: "박기남", role: "staff", title: "수비코치" });
    if (JSON.stringify(tr1) !== JSON.stringify(tr2)) errors.push("같은 코치의 특성이 결정론이 아닙니다.");
    if (tr1.primary.key !== "DEFENSE") errors.push("수비코치의 주 특성이 수비 훈련이 아닙니다: " + tr1.primary.key);
    if (!(tr1.primary.pct >= 1.5 && tr1.primary.pct <= 4)) errors.push("주 특성 %가 범위를 벗어났습니다: " + tr1.primary.pct);
    const trBench = traitsOf({ name: "손승락", role: "bench", title: "수석코치" });
    if (trBench.primary.key !== "TACTICS") errors.push("수석코치의 주 특성이 전술이 아닙니다.");
    const trDiff = traitsOf({ name: "차대성", role: "staff", title: "수비코치" });
    if (tr1.primary.pct === trDiff.primary.pct && tr1.secondary.key === trDiff.secondary.key) errors.push("다른 코치의 특성이 같습니다(차이 없음).");
    // 효과 테이블: 코치 없음 → 전부 기본값
    const empty = effectsOf([]);
    if (empty.benchMul !== 1 || empty.stealErrorMul !== 1 || empty.rehabSpeed !== 0 || empty.defGrowthMul !== 1) errors.push("빈 코칭스태프의 기본값이 잘못됐습니다.");
    // 효과 테이블: 코치 있음 → 해당 가족 효과 발동 + 상한
    const withStaff = effectsOf([{ name: "박기남", role: "staff", title: "수비코치" }, { name: "손승락", role: "bench", title: "수석코치" }]);
    if (!(withStaff.defGrowthMul > 1)) errors.push("수비코치 특성이 defGrowthMul 로 반영되지 않았습니다.");
    if (!(withStaff.benchMul > 1 && withStaff.benchMul <= 1.06)) errors.push("benchMul 반영/상한이 잘못됐습니다: " + withStaff.benchMul);
    // 상한: 같은 가족 다수여도 캡 이하
    const many = effectsOf(Array.from({ length: 6 }, (_, i) => ({ name: "수비코치" + i, role: "staff", title: "수비코치" })));
    if (many.defGrowthMul > 1.1) errors.push("defGrowthMul 상한 초과: " + many.defGrowthMul);
    // 후보 특성: 후보마다 다른 특성 + role 태깅
    const team = { id: "T2", coachingStaff: { coaches: [{ group: "1군", title: "수비코치", name: "원코치", role: "staff", salary: 10000 }] }, getAllPlayers: () => [], budget: 100000, getTotalPayroll: () => 0, getAvailableBudget: () => 100000 };
    const ctx2 = { currentYear: 2025, currentDate: "2025-01-01", userTeamId: "T2", kboTeams: [team], getTeam: () => team };
    const cands = getCoachSlotCandidates(ctx2, "T2", 0);
    const traitSets = cands.map((c) => JSON.stringify(traitsOf(c)));
    if (new Set(traitSets).size !== cands.length) errors.push("후보 간 특성이 중복됩니다.");
    if (cands.some((c) => c.role !== "staff")) errors.push("후보 role 태깅이 누락됐습니다.");
    return { ok: errors.length === 0, errors };
  }

  /**
   * 구단 감독 및 코칭스태프 인선/재계약 및 예산 반영
   * @param {GMGameContext} context
   * @param {Object} userStaffAssignments
   *   - { manager: { name, style, salary } | string(style/name), pitchingCoach: {...}, hittingCoach: {...} }
   * @param {Object} options
   */
  function manageCoachingStaff(context, userStaffAssignments = {}, options = {}) {
    if (!context || !Array.isArray(context.kboTeams)) {
      throw new Error("유효한 GMGameContext 인스턴스가 필요합니다.");
    }
    const rng = options.rng || Math.random;
    const teamStaffReports = {};

    context.kboTeams.forEach((team) => {
      const isUserTeam = team.id === context.userTeamId;
      const curStaff = team.coachingStaff || {};

      let nextManager = curStaff.manager;
      let nextPitCoach = curStaff.pitchingCoach;
      let nextHitCoach = curStaff.hittingCoach;

      let managerChangeBlocked = false;
      if (isUserTeam && userStaffAssignments && Object.keys(userStaffAssignments).length > 0) {
        // [수정·감사] 시즌 중(4~10월) 감독 교체 금지 — 캠프 폼은 무비용·무검증이었고, 위약금/청문회 상태와 이원화됐다.
        //  시즌 중 교체는 코칭스태프 탭의 경질 절차(파국 3단계·위약금)로만 가능하다.
        const mmNow = Number(String(context.currentDate || "").slice(5, 7)) || 1;
        if (
          userStaffAssignments.manager &&
          curStaff.manager &&
          mmNow >= 4 &&
          mmNow <= 10 &&
          String(userStaffAssignments.manager) !== String(curStaff.manager.name)
        ) {
          userStaffAssignments = Object.assign({}, userStaffAssignments, { manager: null });
          managerChangeBlocked = true;
        }
        // 1) 감독 지정 처리 (이름, 스타일명, 또는 객체로 전달 지원)
        if (userStaffAssignments.manager) {
          const uMgr = userStaffAssignments.manager;
          if (typeof uMgr === "string") {
            // [수정] 은퇴 레전드 후보(getCoachingCandidates)까지 이름 조회에 병합 — 기존엔 MANAGER_CANDIDATES 만 찾아
            //  은퇴 후보를 선임하면 데이터형·0.55억 폴백으로 조용히 대체됐다(카드 표시와 계약 결과 불일치)
            const candPool = getCoachingCandidates(context).managers;
            const byName = candPool.find((c) => c.name === uMgr);
            const byStyle = MANAGER_CANDIDATES.find((c) => c.style === uMgr || (MANAGER_STYLES[c.style] && MANAGER_STYLES[c.style].label === uMgr));
            const base = byName || byStyle || { name: uMgr, style: MANAGER_STYLES[uMgr] ? uMgr : "데이터", salary: 5500 };
            const styleMeta = MANAGER_STYLES[base.style] || MANAGER_STYLES.데이터;
            nextManager = { ...base, ...styleMeta };
          } else if (typeof uMgr === "object") {
            const styleKey = uMgr.style || "데이터";
            const styleMeta = MANAGER_STYLES[styleKey] || MANAGER_STYLES.데이터;
            nextManager = {
              name: uMgr.name || "신임 감독",
              salary: uMgr.salary || 5500,
              ...styleMeta,
              ...uMgr
            };
          }
        }

        // 2) 투수코치 지정 처리
        if (userStaffAssignments.pitchingCoach) {
          const uPit = userStaffAssignments.pitchingCoach;
          if (typeof uPit === "string") {
            nextPitCoach =
              PITCHING_COACH_CANDIDATES.find((c) => c.name === uPit || c.specialty === uPit) || nextPitCoach;
          } else if (typeof uPit === "object") {
            nextPitCoach = { ...nextPitCoach, ...uPit };
          }
        }

        // 3) 타격코치 지정 처리
        if (userStaffAssignments.hittingCoach) {
          const uHit = userStaffAssignments.hittingCoach;
          if (typeof uHit === "string") {
            nextHitCoach =
              HITTING_COACH_CANDIDATES.find((c) => c.name === uHit || c.specialty === uHit) || nextHitCoach;
          } else if (typeof uHit === "object") {
            nextHitCoach = { ...nextHitCoach, ...uHit };
          }
        }
      } else if (!isUserTeam) {
        // AI 구단: 구단주 신임도가 낮으면(42 이하) 감독 경질 및 새 성향 감독 선임
        if ((team.ownerTrust || 60) <= 42 || !nextManager) {
          const chosen = pick(MANAGER_CANDIDATES, rng);
          const styleMeta = MANAGER_STYLES[chosen.style] || MANAGER_STYLES.균형;
          nextManager = { ...chosen, ...styleMeta };
        } else {
          const styleMeta = MANAGER_STYLES[nextManager.style] || MANAGER_STYLES.균형;
          nextManager = { ...styleMeta, ...nextManager };
        }
        if (!nextPitCoach) nextPitCoach = { ...pick(PITCHING_COACH_CANDIDATES, rng) };
        if (!nextHitCoach) nextHitCoach = { ...pick(HITTING_COACH_CANDIDATES, rng) };
      }

      // [논문 반영 2026-11-03] 시즌 간 감독 교체는 성적 효과 없음(희생양 이론) — 경기력 버프/혼란 부여 없음.
      //   팬 화제성만 +2 (교체 의식이 팬을 만족시킨다).
      if (curStaff.manager && nextManager && curStaff.manager.name !== nextManager.name) {
        team.fanRatio = clamp((team.fanRatio || 55) + 2, 0, 100);
        if (isUserTeam && nextManager.internalPromotion === true) {
          adjustStaffTrustSafe(context, 4, `${nextManager.name} 내부 감독 승격`);
          pushCoachHistory(context, "INTERNAL", `${nextManager.name} 감독 내부 승격 (${nextManager.fromTitle || "내부 코치"})`);
        }
        // [수정·감사] 감독 갈등 상태 동기화 — 기존엔 managerConflictState 의 연봉·잔여계약·청문회가 옛 감독 기준으로
        //  남아 타워 표시·경질 위약금(11억)이 신임 감독과 어긋났다. 새 감독 기준으로 재무·파국 상태를 리셋한다.
        const mgrMod = KBO_GM && (KBO_GM.ManagerConflict || KBO_GM.RealisticGM || KBO_GM.Extensions);
        if (mgrMod && typeof mgrMod.ensureManagerConflictState === "function") {
          const st = mgrMod.ensureManagerConflictState(team);
          st.managerName = nextManager.name;
          st.managerStyle = nextManager.style || st.managerStyle;
          st.annualSalaryManwon =
            Number(nextManager.salary != null ? nextManager.salary : nextManager.annualSalaryManwon) ||
            st.annualSalaryManwon ||
            5000;
          st.remainingContractYears = 2;
          st.managerTrust = 65;
          st.conflictGauge = 35;
          st.mediaLeakProb = 0.05;
          st.crisisStage = 0;
          st.stage1Triggered = false;
          st.stage2Triggered = false;
          st.stage3Triggered = false;
          st.canFireManager = false;
          st.pendingBoardHearing = null;
          st.pendingMandateModal = null;
          st.pendingTradeVetoModal = null;
        }
      }

      team.coachingStaff = {
        ...(team.coachingStaff || {}), // [C-2] 실명 시드 coaches[] 등 기존 직책 보존 — 감독·투수·타격 슬롯만 교체
        manager: nextManager,
        pitchingCoach: nextPitCoach,
        hittingCoach: nextHitCoach
      };

      // [수정·감사] 파생 투수·타격 코치를 coaches[] 슬롯과 동기화 — 기존엔 파생 객체만 교체되어
      //  코치 효과표(computeCoachEffects)가 옛 시드 코치를 계속 쓰고 감독 탭 명단과 이원화됐다.
      {
        const list = team.coachingStaff.coaches;
        if (!Array.isArray(list)) team.coachingStaff.coaches = [];
        const arr = team.coachingStaff.coaches;
        const syncDerivedSlot = (role, coach, fallbackTitle) => {
          if (!coach || !coach.name) return;
          const byRole = arr.findIndex((c) => c && c.role === role);
          if (byRole >= 0) {
            const slot = arr[byRole];
            if (slot.name !== coach.name) {
              slot.name = coach.name;
              slot.salary = coach.salary || slot.salary;
            }
            return;
          }
          const byName = arr.findIndex((c) => c && c.name === coach.name);
          if (byName >= 0) {
            // 직함 폴백으로 타 역할 슬롯이 파생 코치를 겸하던 경우 — 역할을 정본으로 재태깅(연봉 이중계상 방지)
            arr[byName].role = role;
            return;
          }
          arr.push({ group: "1군", title: fallbackTitle, role, name: coach.name, salary: coach.salary || 2000 });
        };
        syncDerivedSlot("pitching", team.coachingStaff.pitchingCoach, "투수코치");
        syncDerivedSlot("hitting", team.coachingStaff.hittingCoach, "타격코치");
      }

      const totalStaffSalary =
        ((nextManager && nextManager.salary) || 5000) +
        ((nextPitCoach && nextPitCoach.salary) || 2200) +
        ((nextHitCoach && nextHitCoach.salary) || 2200);

      // 코칭스태프 연봉은 연봉총액(getTotalPayroll)에 포함되어 여유 예산에 반영된다.

      teamStaffReports[team.id] = {
        teamId: team.id,
        teamName: team.name,
        manager: team.coachingStaff.manager,
        pitchingCoach: team.coachingStaff.pitchingCoach,
        hittingCoach: team.coachingStaff.hittingCoach,
        totalStaffSalary,
        remainingBudget: team.budget,
        managerChangeBlocked: isUserTeam ? managerChangeBlocked : false // [수정·감사] 시즌 중 교체 차단 여부(UI 안내용)
      };
    });

    return {
      year: context.currentYear,
      teamStaffReports,
      userStaffReport: teamStaffReports[context.userTeamId] || null
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 4. [요청 3] 구단주 예산 책정 및 시즌 목표 설정 (setupOwnerExpectations)
   *    - 구단 성향(명문/리빌딩/가성비) 및 직전 시즌 성적 기반 차년도 총예산·목표 순위 부여
   * ═══════════════════════════════════════════════════════════════════════ */
  function setupOwnerExpectations(context, options = {}) {
    if (!context || !Array.isArray(context.kboTeams)) {
      throw new Error("유효한 GMGameContext 인스턴스가 필요합니다.");
    }

    const metaList = (KBO_GM && KBO_GM.KBO_TEAM_META) || [];
    const standingsMap = {};
    if (Array.isArray(context.standings)) {
      context.standings.forEach((s) => {
        standingsMap[s.teamId] = s.rank;
      });
    }

    const expectations = {};

    context.kboTeams.forEach((team) => {
      const meta = metaList.find((m) => m.id === team.id) || { baseBudget: 3625000 };
      let archetype = TEAM_OWNER_ARCHETYPE[team.id] || "PRESTIGE";
      const prevRank = standingsMap[team.id] || 5;
      // [보강 5안] 구단주 세대 교체(은퇴·승계·매각) — 낮은 확률로 성향이 바뀐다(장기 세이브 연속성).
      //   순수 해시(FrontOffice.seededRoll)라 시뮬 rng 스트림을 건드리지 않는다 → 밸런스·verify 영향 없음.
      {
        const RF = KBO_GM && KBO_GM.FrontOffice;
        const hasRoll = RF && typeof RF.seededRoll === "function";
        const roll = hasRoll ? RF.seededRoll(`${context.currentYear}:${team.id}:ownerTurnover`) : 1;
        if (roll < 0.06) {
          const opts = ["PRESTIGE", "MONEYBALL", "REBUILD"];
          const rolled = opts[Math.min(opts.length - 1, Math.floor((hasRoll ? RF.seededRoll(`${context.currentYear}:${team.id}:ownerPick`) : 1) * opts.length))];
          if (rolled !== archetype) {
            if (!Array.isArray(context.ownerTurnoverHistory)) context.ownerTurnoverHistory = [];
            context.ownerTurnoverHistory.push({ year: context.currentYear, teamId: team.id, teamName: team.name, from: archetype, to: rolled });
            if (context.ownerTurnoverHistory.length > 40) context.ownerTurnoverHistory.splice(0, context.ownerTurnoverHistory.length - 40);
            archetype = rolled;
          }
        }
      }

      // 구단 전체 로스터 상위 15인 평균 OVR 측정 (전력 평가)
      const top15 = team
        .getAllPlayers()
        .slice()
        .sort((a, b) => b.getTrueOvr() - a.getTrueOvr())
        .slice(0, 15);
      const rosterPower = top15.length
        ? top15.reduce((s, p) => s + p.getTrueOvr(), 0) / top15.length
        : 74;

      // 1) 구단 성향 및 전력에 따른 시즌 목표(Mission & Target Rank) 부여
      let targetRank = 5;
      let goalTitle = "포스트시즌 진출 (5위 이내)";
      let goalCode = "POSTSEASON";

      if (archetype === "PRESTIGE") {
        if (rosterPower >= 78.5 || prevRank <= 2) {
          targetRank = 1;
          goalTitle = "한국시리즈 우승 (1위)";
          goalCode = "CHAMPIONSHIP";
        } else {
          targetRank = 3;
          goalTitle = "상위권 수성 (3위 이내)";
          goalCode = "TOP_3";
        }
      } else if (archetype === "MONEYBALL") {
        if (rosterPower >= 77 || prevRank <= 4) {
          targetRank = 5;
          goalTitle = "가성비 포스트시즌 진출 (5위 이내)";
          goalCode = "POSTSEASON";
        } else {
          targetRank = 6;
          goalTitle = "중위권 도약 및 흑자 경영 (6위 이내)";
          goalCode = "MID_TABLE";
        }
      } else {
        // REBUILDING
        if (rosterPower >= 77) {
          targetRank = 5;
          goalTitle = "리빌딩 완성 · 가을야구 복귀 (5위 이내)";
          goalCode = "POSTSEASON";
        } else {
          targetRank = 8;
          goalTitle = "신인 육성 및 탈꼴찌 (8위 이내)";
          goalCode = "REBUILD_YOUTH";
        }
      }

      // 2) 차년도 총예산(budget) 책정 (KBO_GM.Economy)
      // 모기업 지원금(직전 정규시즌 순위 역순: 1위 100억 ~ 10위 145억, 난이도 보정) + 이월금(흑자 상한 / 적자 -30억 하한)
      const economy = KBO_GM && KBO_GM.Economy;
      let nextBudget;
      if (economy && typeof economy.computeNewSeasonBudget === "function") {
        nextBudget = economy.computeNewSeasonBudget(context, team, prevRank).budget;
      } else {
        const carryover = clamp(Math.round(Math.max(0, team.budget - team.getTotalPayroll()) * 0.20), 0, 250000);
        nextBudget = round100(clamp((meta.baseBudget || 3625000) + carryover, 2625000, 5500000));
      }

      // [단장 3개년 목표] 1년 차(예: 2027) 개막 예산 전환 시 윈나우/컨텐더 초기 보강 지원금이 이월 상한에 잘리지 않도록 1회 보존
      if (
        team.id === context.userTeamId &&
        context.gmPlan &&
        Number(context.gmPlan.budgetBonus) > 0 &&
        Number(context.currentYear) === Number(context.gmPlan.startYear) &&
        !context.gmPlan._bonusAppliedOnStartYear
      ) {
        nextBudget = clamp(nextBudget + Number(context.gmPlan.budgetBonus), 500000, 10000000);
        context.gmPlan._bonusAppliedOnStartYear = true;
      }

      team.budget = nextBudget;

      // 3) 새 시즌 구단주 신임도 초기화
      // 유저 구단은 연말 종합 평가 결과를 존중해 완만한 회귀(0.85/0.15)만 적용, AI 구단은 기존 0.6/0.4 유지
      if (team.id === context.userTeamId) {
        const curTrust = Number.isFinite(Number(team.ownerTrust)) ? Number(team.ownerTrust) : 60;
        team.ownerTrust = clamp(Math.round(curTrust * 0.85 + 55 * 0.15), 0, 100);
      } else {
        team.ownerTrust = clamp(Math.round(62 * 0.6 + (team.ownerTrust || 60) * 0.4), 30, 85);
      }

      // [단장 3개년 목표] 유저 구단이 3개년 계획 기간(예: 2027~2029) 안이면 설정된 연도별 목표·평가 성향을 유지
      if (team.id === context.userTeamId && context.gmPlan && KBO_GM && KBO_GM.Setup && typeof KBO_GM.Setup.getThreeYearPlanTarget === "function") {
        const planTarget = KBO_GM.Setup.getThreeYearPlanTarget(context.gmPlan, context.currentYear);
        if (planTarget) {
          archetype = planTarget.archetype;
          targetRank = planTarget.targetRank;
          goalTitle = planTarget.goalTitle;
          goalCode = `GM_PLAN_${planTarget.planCode}`;
        }
      }

      team.ownerExpectation = {
        year: context.currentYear,
        archetype,
        archetypeLabel: archetype === "PRESTIGE" ? "명문 구단" : archetype === "MONEYBALL" ? "가성비 구단" : "리빌딩 구단",
        goalCode,
        goalTitle,
        targetRank,
        allocatedBudget: nextBudget,
        initialOwnerTrust: team.ownerTrust
      };

      expectations[team.id] = team.ownerExpectation;
    });

    return {
      year: context.currentYear,
      expectations,
      userExpectation: expectations[context.userTeamId] || null
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 5. [요청 4] 오프시즌 최종 마감 및 새 시즌 개막 전환 (finalizeOffseasonAndStartSeason)
   *    - currentYear +1, currentWeek = 1 초기화
   *    - 전 선수 나이 +1 및 노쇠화(applyAgingDecay) 적용
   *    - 직전 시즌 기록(rec)을 career 배열에 이관 후 rec 초기화
   *    - 신규 드래프트 풀(200명) 및 해외 풀(300명) 보충
   * ═══════════════════════════════════════════════════════════════════════ */
  function finalizeOffseasonAndStartSeason(context, options = {}) {
    if (!context || !Array.isArray(context.kboTeams)) {
      throw new Error("유효한 GMGameContext 인스턴스가 필요합니다.");
    }
    const rng = options.rng || Math.random;
    const completedYear = context.currentYear || 2026;
    const nextYear = completedYear + 1;

    // [해외 유학 안전망] 시즌 전환 시 미귀국 시즌 중 파견자가 남아 있으면 강제 귀국 정산
    processDailyOverseasReturns(context, { forceAll: true, rng });

    // [요청] 부임 전 시즌(팬텀 시즌) 장부 마감 — 2024-11-01 시작이면 12/31→1/1 연말 이관이 게임 시작 2개월 만에
    //  오지만, 2024 시즌은 게임 밖에서 이미 치러졌고 생성 로스터(이름 시드·나이·계약)는 '2025 시즌 기준'이다.
    //  팬텀 시즌에 전환(성장·노쇠·나이 +1·은퇴 롤)을 한 번 더 적용하면 로스터가 1년 더 나이 들어 기준선이 무너진다
    //  (verify 실측 OVR 85+ 18→12). 여기서는 연도 장부 마감만 하고 선수 전환·은퇴·풀 재생성은 건너뛴다.
    if (context.firstPlayedSeason != null && Number(completedYear) < Number(context.firstPlayedSeason)) {
      context.kboTeams.forEach((team) => {
        team.record = { w: 0, l: 0, d: 0, rs: 0, ra: 0 };
      });
      context.seasonPhase = "OFFSEASON_STOVE";
      return {
        ok: true,
        phantom: true,
        completedYear,
        nextYear,
        summary: `[부임 전 시즌 마감] ${completedYear}시즌은 게임 시작 전 기록으로 장부만 마감했습니다 (로스터 전환 생략).`
      };
    }

    const createEmptyRec =
      (KBO_GM && KBO_GM.createEmptySeasonRecord) ||
      function (type) {
        return type === "pitcher"
          ? { g: 0, gs: 0, ip: 0, er: 0, k: 0, bb: 0, h: 0, hr: 0, w: 0, l: 0, sv: 0, hld: 0, maxV: 0 }
          : { g: 0, pa: 0, ab: 0, h: 0, d: 0, t: 0, hr: 0, bb: 0, k: 0, rbi: 0, r: 0, sb: 0, cs: 0, gidp: 0 };
      };

    // 1. 완료된 시즌 팀 순위 기록 아카이빙
    if (!Array.isArray(context.seasonHistory)) {
      context.seasonHistory = [];
    }
    if (Array.isArray(context.standings) && context.standings.length > 0) {
      context.seasonHistory.push({
        year: completedYear,
        standings: JSON.parse(JSON.stringify(context.standings))
      });
    }

    // [T1 조각 4] 시즌 어워드 산정 — 전환 루프 **전**(rec=완료 시즌 · kboSeasons·career=직전 시즌까지).
    // KBO 표창규정 반영(타이틀 14부문·MVP 후보=규정∪top10·신인왕 자격) — docs/리서치요약_KBO시상제도.md.
    // rng 0회 · 보상 0(밸런스 불변).
    const seasonAwards =
      KBO_GM && KBO_GM.Legacy && typeof KBO_GM.Legacy.computeSeasonAwards === "function"
        ? KBO_GM.Legacy.computeSeasonAwards(context)
        : null;
    // [T2 조각 2] 골든글러브 산정 — 같은 엔트리에 병합 (rec=완료 시즌·fldInn 생존 · rng 0 · 보상 0)
    if (seasonAwards && KBO_GM && KBO_GM.Legacy && typeof KBO_GM.Legacy.computeGoldenGlove === "function") {
      seasonAwards.goldGlove = KBO_GM.Legacy.computeGoldenGlove(context);
    }
    // [T2 조각 3] KBO 수비상 산정 — 같은 엔트리에 병합 (rng 0 · 보상 0)
    if (seasonAwards && KBO_GM && KBO_GM.Legacy && typeof KBO_GM.Legacy.computeDefenseAward === "function") {
      seasonAwards.defenseAward = KBO_GM.Legacy.computeDefenseAward(context);
    }
    const awardNotice = seasonAwards ? KBO_GM.Legacy.buildAwardsNotice(context, seasonAwards) : null;

    let totalArchivedPlayers = 0;
    let totalAgingDecayedPlayers = 0;
    let totalDevelopedPlayers = 0;
    let totalBreakouts = 0;

    // 선수 1명의 시즌 전환 처리 헬퍼 (커리어 이관 + 나이 +1 + 노쇠화 + rec 초기화)
    const transitionPlayerToNewSeason = (player, isOwnTeam = false, isKboRoster = false) => {
      const rec = player.rec || {};
      const hasPlayed = isKboRoster || (rec.g || 0) > 0 || (rec.pa || 0) > 0 || (rec.ip || 0) > 0;

      if (hasPlayed) {
        if (!Array.isArray(player.career)) player.career = [];
        if (!player.career.some((c) => c.year === completedYear)) {
          player.career.push({
            year: completedYear,
            age: player.age,
            teamId: player.teamId,
            status: player.status,
            war: typeof player.getWar === "function" ? player.getWar(rec) : 0,
            woba: typeof player.getWoba === "function" ? player.getWoba(rec) : 0,
            rec: JSON.parse(JSON.stringify(rec))
          });
          totalArchivedPlayers += 1;
        }
      }

      // 비FA 다년계약: 지난 시즌 옵션 정산, 새 시즌 연봉표 반영, 리스크 이벤트 (시즌 기록 리셋 전)
      if (KBO_GM && KBO_GM.NonFA && player.nonFAContract && player.nonFAContract.active) {
        KBO_GM.NonFA.processSeasonTransition(context, context.getTeam(player.teamId), player, completedYear, rng);
      }

      // FA 세부 인센티브 조항 연간 정산 (시즌 기록 리셋 전)
      if (
        isKboRoster &&
        player.faContract &&
        Array.isArray(player.faContract.incentiveClauses) &&
        player.faContract.incentiveClauses.length &&
        KBO_GM &&
        KBO_GM.FA &&
        typeof KBO_GM.FA.settleIncentiveClauses === "function"
      ) {
        const fc = player.faContract;
        const startYr = Number(fc.startSeason) || completedYear;
        const endYr = startYr + (Number(fc.years) || 1) - 1;
        if (completedYear >= startYr && completedYear <= endYr) {
          const contractTeam = context.getTeam ? context.getTeam(player.teamId) : null;
          const settled = KBO_GM.FA.settleIncentiveClauses(player, fc.incentiveClauses, rec);
          if (settled.paidManwon > 0 && contractTeam) {
            contractTeam.budget = clamp((contractTeam.budget || 3000000) - settled.paidManwon, -7500000, 10000000);
            const m1 = Number.isFinite(Number(player.morale)) ? Number(player.morale) : 78;
            player.morale = clamp(Math.round(m1 + 5), 10, 100);
          }
          if (player.teamId === context.userTeamId && settled.summary) {
            if (!Array.isArray(context.leagueNews)) context.leagueNews = [];
            context.leagueNews.unshift(`[FA 인센티브 정산] ${player.name}: ${settled.summary}`);
            if (context.leagueNews.length > 60) context.leagueNews.length = 60;
          }
          if (completedYear >= endYr) {
            fc.incentiveClauses = null;
          }
        }
      }

      // [수정] BATNA 다안건(출전 보장·성과 옵션) 사후 정산 — 시즌 기록 리셋 전에 이행/위반과 옵션 지급을 정산한다.
      //  기존엔 guaranteedUsageClause·incentiveClauseManwon·incentiveOptionKey가 어디서도 읽히지 않는 죽은 쓰기였다.
      if (isKboRoster && (player.guaranteedUsageClause || player.incentiveOptionKey)) {
        const contractTeam = context.getTeam ? context.getTeam(player.teamId) : null;
        if (contractTeam) {
          if (player.guaranteedUsageClause === "FULL_STARTER" || player.guaranteedUsageClause === "SEMI_REGULAR") {
            const isPitcher = player.type === "pitcher";
            const need = player.guaranteedUsageClause === "FULL_STARTER" ? (isPitcher ? 140 : 450) : (isPitcher ? 70 : 300);
            const played = isPitcher ? Number(rec.ip || 0) : Number(rec.pa || 0);
            if (played < need) {
              const m0 = Number.isFinite(Number(player.morale)) ? Number(player.morale) : 78;
              player.morale = clamp(Math.round(m0 - 15), 10, 100);
              player.tradeDemand = true;
              player.moraleReason = `[출전 보장 조항 위반] 시즌 ${isPitcher ? `${played.toFixed(1)}이닝` : `${Math.round(played)}타석`} (약속 ${isPitcher ? `${need}이닝` : `${need}타석`}) 미달 — 구단 약속 불이행`;
            }
          }
          const deferIncentive = Boolean(player.incentiveStartSeason && completedYear < player.incentiveStartSeason);
          if (!deferIncentive && (player.incentiveOptionKey === "MODEST_OPT" || player.incentiveOptionKey === "MAJOR_OPT")) {
            const warThreshold = player.incentiveOptionKey === "MAJOR_OPT" ? 4.0 : 2.5;
            const bonusAmt =
              Number(player.incentiveClauseManwon) || (player.incentiveOptionKey === "MAJOR_OPT" ? 8000 : 3000);
            const war = typeof player.getWar === "function" ? Number(player.getWar(rec)) || 0 : 0;
            if (war >= warThreshold) {
              contractTeam.budget = clamp((contractTeam.budget || 3000000) - bonusAmt, -7500000, 10000000);
              const m1 = Number.isFinite(Number(player.morale)) ? Number(player.morale) : 78;
              player.morale = clamp(Math.round(m1 + 5), 10, 100); // 옵션 지급 성실 이행 — 선수 만족
            }
          }
        }
        player.guaranteedUsageClause = null;
        if (!(player.incentiveStartSeason && completedYear < player.incentiveStartSeason)) {
          player.incentiveOptionKey = null;
          player.incentiveClauseManwon = 0;
          player.incentiveStartSeason = null;
        }
      }

      // 연간 성장 (시즌 기록 리셋 전: 출전 시간 반영) 및 KBO 등록 시즌 +1
      if (typeof player.applyYearlyDevelopment === "function") {
        const growthPreset =
          KBO_GM && typeof KBO_GM.getGrowthPreset === "function" ? KBO_GM.getGrowthPreset(context.difficulty) : undefined;
        const dev = player.applyYearlyDevelopment(rng, { growth: growthPreset });
        if (dev && dev.gain > 0) totalDevelopedPlayers += 1;
        if (dev && dev.breakout) totalBreakouts += 1;
      }
      if (isKboRoster) {
        player.kboSeasons = (Number(player.kboSeasons) || 0) + 1;
      }

      // 시즌 누적 기록(1군/2군) 및 파생 지표 리셋
      player.rec = createEmptyRec(player.type);
      player.futuresRec = createEmptyRec(player.type);
      player.metrics = null;
      player.serviceDaysThisYear = 0;
      player.ilDaysThisSeason = 0; // [규약] IL 등재일수도 시즌 초 리셋
      player.ilActive = false;
      player.ilType = null;
      player.ilStartDate = null;
      player.ilRequiredDays = 0;
      player.ilExtensionUsed = false;
      player.ilPlannedDaysThisSeason = 0;
      player.rehabStartDate = null;
      player.restGamesLeft = 0;
      delete player.inRehab; // [수정·감사6] 시즌 전환에서 재활 플래그도 해제 — 신시즌 '재활 n' 라벨 잔존 방지
      // [수정] 시즌 전환 컨디션 정리 — 포스트시즌 총력전(+0.03 누적, 상한 1.15) 같은 상승분이 다음 시즌까지
      //  이월되면 팀별 cond 편차가 경기 판정에 그대로 곱해져 리그 균형이 무너진다(K/9↓·팀 격차 확대).
      //  상승분만 중립(1.0)으로 되돌리고 감소분(홀드아웃 0.90 등)은 유지한다.
      if ((player.cond || 1) > 1) player.cond = 1.0;

      // 나이 +1 증가 및 에이징 커브(applyAgingDecay) 적용
      player.age = (player.age || 20) + 1;
      if (typeof player.applyAgingDecay === "function") {
        const drops = player.applyAgingDecay(rng);
        if (drops && Object.keys(drops).length > 0) {
          totalAgingDecayedPlayers += 1;
        }
      }

      // 스카우팅 리포트 재산출
      if (typeof player.updateScoutingReport === "function") {
        player.updateScoutingReport(context.scoutLevel || 1, isOwnTeam, rng);
      }
    };

    // 전년도 최종 순위 — 다음 시즌 승률 동률 타이브레이커(규정 제3조 3항)의 최종 기준
    const prevSeasonRankMap = {};
    (Array.isArray(context.standings) ? context.standings : []).forEach((s) => {
      if (s && s.teamId && s.rank != null) prevSeasonRankMap[s.teamId] = s.rank;
    });

    // 2. KBO 10개 구단 전 선수 전환(상무 군보류 및 재활명단 포함), 세대교체 로스터 밸런싱 및 팀 전적 초기화
    // [T1 조각 2] 리그를 영구 이탈하는 선수 수집(은퇴·정리 방출) — 아래에서 아카이브로 보관. 수집만이라 시뮬 무관.
    const departures = [];
    context.kboTeams.forEach((team) => {
      const isOwn = team.id === context.userTeamId;
      if (prevSeasonRankMap[team.id] != null) team.prevRank = prevSeasonRankMap[team.id];
      team.getAllPlayers().forEach((p) => transitionPlayerToNewSeason(p, isOwn, true));
      (team.militaryList || []).forEach((p) => transitionPlayerToNewSeason(p, isOwn, true));
      (team.foreignRehabList || []).forEach((p) => transitionPlayerToNewSeason(p, isOwn, true));

      // 육성군에 외국인 선수가 섞여 들어갔을 경우 즉시 2군으로 이동
      const devForeigners = team.rosterDev.filter((p) => p.nationality && p.nationality !== "KOR");
      if (devForeigners.length > 0) {
        team.rosterDev = team.rosterDev.filter((p) => !p.nationality || p.nationality === "KOR");
        devForeigners.forEach((fp) => {
          fp.status = "2GUN";
          team.roster2G.push(fp);
        });
      }

      // [검증 PDF 반영] 연령별 은퇴 확률: 구단당 연 8~12명 목표. 24세↓ 미정착 방출, 35세↑ 자연 은퇴 (외국인 제외)
      //   은퇴 분포 목표: 24세↓35% / 25~29세25% / 30~34세20% / 35세↑20%
      //   [수정·I-01] 40세 이상은 은퇴 확률을 대폭 상향해 노장 선수 장기 잔류 방지 (51~53세 잔존 문제 해결)
      const retireProb = (age) => (age <= 24 ? 0.03 : age <= 29 ? 0.02 : age <= 33 ? 0.02 : age <= 35 ? 0.05 : age <= 38 ? 0.10 : age <= 44 ? 0.40 : 1.00);
      let retiredCount = 0;
      ["rosterDev", "roster2G", "roster1G"].forEach((key) => {
        team[key] = team[key].filter((p) => {
          if (retiredCount >= 11) return true; // 구단당 상한(로스터 순환 안전장치)
          // [수정·I-01] 외국인·아시아쿼터 모두 40세 이상이면 은퇴 로직 적용 — 40~50대 장기 잔류 방지
          if ((p.nationality && p.nationality !== "KOR") || p.isAsianQuarter) {
            if ((p.age || 25) >= 40) {
              p.teamId = null;
              p.status = "RELEASED";
              p.retiredYear = context.currentYear;
              retiredCount += 1;
              departures.push({ player: p, teamId: team.id, reason: "RETIRE" });
              return false;
            }
            return true;
          }
          if (rng() < retireProb(Number(p.age) || 25)) {
            p.teamId = null;
            p.status = "RELEASED";
            p.retiredYear = context.currentYear;
            retiredCount += 1;
            // 24세 이하(전환 +1 반영 후)는 "미정착 방출", 그 외는 자연 은퇴 — 소식 문구 분기용
            departures.push({ player: p, teamId: team.id, reason: (Number(p.age) || 25) <= 24 ? "YOUNG_RELEASE" : "RETIRE" });
            return false;
          }
          return true;
        });
      });

      // 구단 전체 인원이 68명을 초과하면 육성군/2군 하위 전력 노장부터 방출 정리 (메모리 누수 방지 및 세대교체)
      // [수정·I-01] 육성 정원 8명을 시즌 전환 때 엄격하게 적용 (총원 무관) — 기존 68명 초과 조건만 있으면
      //  총원 68명 이하 구단은 육성 8명 초과분이 정리되지 않아 정원 초과가 지속됐다.
      // [수정·I-01b] 초과분은 2군 정원(30명)까지 승격으로 흡수하고 남는 인원만 방출한다.
      while (team.rosterDev.length > 8 && team.roster2G.length < 30) {
        team.rosterDev.sort((a, b) => (b.getTrueOvr() * 0.6 + (b.potential || 65) * 0.4) - (a.getTrueOvr() * 0.6 + (a.potential || 65) * 0.4));
        const promoted = team.rosterDev.shift();
        if (!promoted) break;
        promoted.status = "2GUN";
        team.roster2G.push(promoted);
      }
      while (team.rosterDev.length > 8) {
        team.rosterDev.sort((a, b) => {
          const scoreA = a.getTrueOvr() * 0.6 + (a.potential || 65) * 0.4 - Math.max(0, a.age - 26) * 2.0;
          const scoreB = b.getTrueOvr() * 0.6 + (b.potential || 65) * 0.4 - Math.max(0, b.age - 26) * 2.0;
          return scoreA - scoreB;
        });
        const released = team.rosterDev.shift();
        if (released) {
          released.teamId = null;
          released.status = "RELEASED";
          departures.push({ player: released, teamId: team.id, reason: "ROSTER_TRIM" });
        }
      }

      // 육성군 상위 유망주 -> 2군 승격 및 2군 상위 전력 -> 1군 승격 (시기별 1군 정원 29/30/34 · 2군 30명 준수)
      // [수정·I-01] 육성 정원 8명을 하한으로 적용 — 기존 6명은 정원 8명에 미달해 육성 초과가 지속됐다.
      while (team.roster2G.length < 28 && team.rosterDev.length > 8) {
        team.rosterDev.sort((a, b) => b.getTrueOvr() - a.getTrueOvr());
        const promoted = team.rosterDev.shift();
        if (promoted) {
          promoted.status = "2GUN";
          team.roster2G.push(promoted);
        }
      }
      const campEntryLimit = (team.entryLimits && team.entryLimits.register) || 29; // 캠프는 정규 시즌 전 → 29
      // [밸런스·로스터 구성] 단순 OVR 정렬만 하면 다년차에 1군 투수 22명·선발 2명 등 극단 편중이 생겨 팀 ERA 격차가 폭증한다.
      //  KBO 표준 29인 구성(선발 5명+ · 투수 13~15명 · 야수 14~16명)을 우선 충족한 뒤 잔여 슬롯을 OVR 순으로 채운다.
      const promoteFrom2G = (pred) => {
        const idx = team.roster2G.findIndex(pred);
        if (idx < 0) return false;
        const [promoted] = team.roster2G.splice(idx, 1);
        promoted.status = "1GUN";
        team.roster1G.push(promoted);
        return true;
      };
      team.roster2G.sort((a, b) => b.getTrueOvr() - a.getTrueOvr());
      while (team.roster1G.length < campEntryLimit && team.roster2G.length > 18) {
        const curSp = team.roster1G.filter((p) => p.type === "pitcher" && p.pos === "SP").length;
        const curPit = team.roster1G.filter((p) => p.type === "pitcher").length;
        const curBat = team.roster1G.length - curPit;
        let moved = false;
        if (curSp < 5) moved = promoteFrom2G((p) => p.type === "pitcher" && p.pos === "SP");
        if (!moved && curPit < 13) moved = promoteFrom2G((p) => p.type === "pitcher");
        if (!moved && curBat < 14) moved = promoteFrom2G((p) => p.type !== "pitcher");
        if (!moved) moved = promoteFrom2G(() => true);
        if (!moved) break;
      }
      while (team.roster1G.length > campEntryLimit) {
        const curPit = team.roster1G.filter((p) => p.type === "pitcher").length;
        const curSp = team.roster1G.filter((p) => p.type === "pitcher" && p.pos === "SP").length;
        const kor1G = team.roster1G.filter((p) => p.nationality === "KOR");
        let pool = kor1G.length ? kor1G : team.roster1G;
        if (curPit > 15) {
          const excessPit = pool.filter((p) => p.type === "pitcher" && (p.pos !== "SP" || curSp > 5));
          if (excessPit.length) pool = excessPit;
        } else if (curPit < 13) {
          const excessBat = pool.filter((p) => p.type !== "pitcher");
          if (excessBat.length) pool = excessBat;
        } else {
          const safePool = pool.filter((p) => !(p.type === "pitcher" && p.pos === "SP" && curSp <= 5));
          if (safePool.length) pool = safePool;
        }
        const demote = pool.slice().sort((a, b) => a.getTrueOvr() - b.getTrueOvr())[0] || team.roster1G[team.roster1G.length - 1];
        team.roster1G = team.roster1G.filter((p) => p.id !== demote.id);
        demote.status = "2GUN";
        team.roster2G.push(demote);
      }
      while (team.roster2G.length > 30) {
        const demote = team.roster2G
          .filter((p) => p.nationality === "KOR")
          .sort((a, b) => a.getTrueOvr() - b.getTrueOvr())[0] || team.roster2G[team.roster2G.length - 1];
        team.roster2G = team.roster2G.filter((p) => p.id !== demote.id);
        if (demote.nationality && demote.nationality !== "KOR") {
          demote.teamId = null;
          demote.status = "FOREIGN_RELEASED";
        } else {
          demote.status = "YUKSEONG";
          team.rosterDev.push(demote);
        }
      }

      team.record = { w: 0, l: 0, d: 0, rs: 0, ra: 0 };
      team.postseasonEligibleIds = []; // [규약] PS 출장 자격 스냅샷은 7/31에 새로 고정
      team.postseasonEligibleSnapshotYear = null;
    });

    // [T1 조각 2] 리그를 떠난 선수 아카이브 + 은퇴 소식 1줄 (발행 전용 — rng 0회·시뮬 무관).
    // 이 시점 career[]는 전환 헬퍼가 마감했고 rec는 리셋된 상태 = 통산(커리어)만 집계된다.
    // 국내 미정착 방출(YOUNG_RELEASE)·로스터 정리(ROSTER_TRIM) 선수는 은퇴 아카이브 대신 자유계약(방출) 시장에 등재한다.
    const isMarketRelease = (d) =>
      d &&
      d.player &&
      (d.reason === "YOUNG_RELEASE" || d.reason === "ROSTER_TRIM") &&
      (!d.player.nationality || d.player.nationality === "KOR") &&
      !d.player.isAsianQuarter;
    const marketReleasedDepartures = departures.filter(isMarketRelease);
    const archivedDepartures = departures.filter((d) => !isMarketRelease(d));

    const retirementSummary =
      KBO_GM && KBO_GM.Legacy && typeof KBO_GM.Legacy.archiveDepartures === "function"
        ? KBO_GM.Legacy.archiveDepartures(context, archivedDepartures)
        : null;
    if (KBO_GM && KBO_GM.Legacy && typeof KBO_GM.Legacy.cleanupExpiredPendingHonors === "function") {
      KBO_GM.Legacy.cleanupExpiredPendingHonors(context);
    }
    const retireNotice = retirementSummary ? KBO_GM.Legacy.buildRetirementNotice(context, retirementSummary) : null;

    // 3. 해외 풀(npbPool) 전환 및 300명 정원 보충
    const genPlayerFn = KBO_GM && KBO_GM.generatePlayer;
    const posKeys = (KBO_GM && KBO_GM.DRAFT_POSITION_MIX) || (KBO_GM && KBO_GM.POSITIONS ? Object.keys(KBO_GM.POSITIONS) : ["SP", "RP", "CP", "C", "1B", "2B", "3B", "SS", "LF", "CF", "RF", "DH"]);

    context.npbPool = (context.npbPool || []).filter((p) => (p.age || 28) < 38 && p.status !== "FOREIGN_RELEASED");
    context.npbPool.forEach((p) => transitionPlayerToNewSeason(p, false, false));
    // [수정·감사] FA 풀·방출 풀도 시즌 이관 — 기존 누락으로 ①새 시즌이 지난 시즌 rec 으로 시작 ②career 시즌 누락
    //  ③나이 +1 영구 누락(영입 후에도 동료보다 1살 어림)이 생겼다. 계약 전이어도 마감·리셋·나이 증가는 필요하다.
    (context.faPool || []).forEach((p) => transitionPlayerToNewSeason(p, false, true));
    (context.releasedPool || []).forEach((p) => transitionPlayerToNewSeason(p, false, true));

    // 신규 방출 선수는 이미 transitionPlayerToNewSeason이 완료된 상태이므로 기존 풀 이관 뒤에 합류시켜 이중 노화를 방지한다.
    if (marketReleasedDepartures.length) {
      if (!Array.isArray(context.releasedPool)) context.releasedPool = [];
      const existingIds = new Set(context.releasedPool.map((p) => p.id));
      let otherTeamAdded = 0;
      marketReleasedDepartures.forEach((d) => {
        const p = d.player;
        if (!p || existingIds.has(p.id)) return;
        p.teamId = null;
        p.status = "RELEASED";
        p.formerTeamId = d.teamId || null;
        p.releasedDate = `${nextYear}-01-01`;
        delete p.retiredYear;
        context.releasedPool.push(p);
        existingIds.add(p.id);
        if (d.teamId && d.teamId !== context.userTeamId) otherTeamAdded += 1;
      });
      if (context.releasedPool.length > 80) {
        const dropped = context.releasedPool.splice(0, context.releasedPool.length - 80);
        if (KBO_GM && KBO_GM.Legacy && typeof KBO_GM.Legacy.archiveDepartures === "function" && dropped.length) {
          KBO_GM.Legacy.archiveDepartures(
            context,
            dropped.map((p) => ({ player: p, teamId: p.formerTeamId || null, reason: "ROSTER_TRIM" }))
          );
        }
      }
      if (otherTeamAdded > 0) {
        if (!Array.isArray(context.leagueNews)) context.leagueNews = [];
        context.leagueNews.unshift(
          `[방출 시장] 타 구단 방출 선수 ${otherTeamAdded}명이 자유계약(방출) 시장에 나왔습니다. (FA·비FA 시장에서 영입 가능)`
        );
        if (context.leagueNews.length > 60) context.leagueNews.length = 60;
      }
    }

    if (typeof genPlayerFn === "function") {
      while (context.npbPool.length < 300) {
        const idx = context.npbPool.length;
        const isPitcher = idx < 165;
        const pos = isPitcher ? pick(["SP", "SP", "RP", "CP"], rng) : pick(["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF", "DH"], rng);
        const isAsian = rng() < 0.52;
        const nat = isAsian ? pick(["JPN", "JPN", "JPN", "TWN", "AUS"], rng) /* [조사 반영] JPN 60/TWN 20/AUS 20 */ : pick(["USA", "USA", "USA", "USA", "USA", "USA", "DOM", "DOM", "VEN", "CUB"], rng) /* [PDF 반영] USA 60/DOM 20/VEN 10/CUB 10 */;
        const orig = nat === "JPN" ? "NPB" : nat === "TWN" ? "CPBL" : nat === "AUS" ? "ABL" : "AAA";
        const fp = genPlayerFn({
          pos,
          status: "FOREIGN_POOL",
          teamId: null,
          tierMean: 76,
          tierSpread: 9,
          ageRange: [24, 34],
          nationality: nat,
          origin: orig,
          scoutLevel: context.scoutLevel || 1,
          isOwnTeam: false,
          rng
        });
        fp.isAsianQuarterEligible = isAsian;
        context.npbPool.push(fp);
      }

      // 4. 새 시즌 고교/대학/독립리그 신인 드래프트 풀(200명) 신규 생성
      const indClubs = [
        "연천 미라클",
        "성남 맥파이스",
        "파주 챌린저스",
        "고양 위너스",
        "수원 파인이그스",
        "포천 몬스터",
        "가평 웨일스",
        "화성 코리요"
      ];
      context.draftPool = Array.from({ length: 200 }, (_, idx) => {
        const pos = posKeys[idx % posKeys.length];
        const rOrig = rng();
        const isInd = rOrig < 0.14;
        // [수정·감사6] 대학 2학년(얼리드래프트) 약 8% 복원 — 초기 풀(gm-setup i%11===4)과 동일 취지.
        //  이관 재생성에 분기가 없어 대2 얼리 자격(UNIV gradeYear===2)이 사장되고 구성이 초기와 달랐다.
        const isEarly = !isInd && rOrig < 0.22;
        const isUniv = !isInd && !isEarly && rOrig < 0.44;
        const origin = isInd ? "IND" : isUniv || isEarly ? "UNIV" : "HS";
        // [수정] 고교 학년(gradeYear) 부여 — 미부여 시 스카우팅 파견/대회 판정이 전원 '고3'으로 폴백돼
        //  고1·고2 필터/파견이 무효였다. 초기 풀(gm-setup)과 동일 분포(고3 110 · 고2 50 · 고1 40) + 학년별 나이.
        const gradeYear = isInd ? 5 : isEarly ? 2 : isUniv ? 4 : idx < 110 ? 3 : idx < 160 ? 2 : 1;
        const p = genPlayerFn({
          pos,
          status: "DRAFT_POOL",
          teamId: null,
          // [2026-12 드래프트 성장 실측] 초기 풀과 동일 — 탑 유망주(idx<10) 데뷔 OVR 상향 동기화
          tierMean: idx < 10 ? (isUniv ? 66 : 63) : isInd ? 57 : isUniv ? 60 : 57,
          tierSpread: 9,
          ageRange: isInd ? [21, 26] : isEarly ? [20, 20] : isUniv ? [22, 23] : gradeYear === 3 ? [19, 19] : gradeYear === 2 ? [18, 18] : [17, 17],
          nationality: "KOR",
          origin,
          gradeYear,
          scoutLevel: context.scoutLevel || 1,
          isOwnTeam: false,
          rng
        });
        if (p.gradeYear == null) p.gradeYear = gradeYear; // KBO_GM.generatePlayer 는 gradeYear 파라미터를 받지 않는다 — 명시 부여
        // [수정] 최초 풀(gm-setup 1R 88~92 / 2~3R 80~84 / 4~6R 76~80 / 7R+ 70~76)과 동일한 잠재력 밴드.
        //  밴드가 없으면 매년 풀 최고 잠재력이 ~87에 갇혀 20시즌 뒤 리그에서 85+ 선수가 소멸한다(실측).
        const potBand = idx < 10 ? [88, 92] : idx < 30 ? [80, 84] : idx < 60 ? [76, 80] : [70, 76];
        p.potential = clamp(randInt(potBand[0], potBand[1], rng), Math.round(p.getTrueOvr()), 108);
        if (isInd) {
          p.indClubName = pick(indClubs, rng);
        }
        return p;
      });

      // [수정·감사6·승인] U16 사전 직관 이월 소비 — 지난 시즌 U16(고1·2 차세대) 직관분을 새 풀의 같은 규모 상위 고1·2에
      //  viewedByGM 으로 자동 적용한다(잠재력 오차 축소). 기존엔 풀 전면 재생성으로 효과가 무음 소멸하고 한도만 소모됐다.
      {
        const preViewSize = Number(context.youthViewing && context.youthViewing.preViewNextPoolSize) || 0;
        if (preViewSize > 0) {
          const youth = context.draftPool
            .filter((p) => p.origin === "HS" && (p.gradeYear || 3) <= 2)
            .sort((a, b) => b.getTrueOvr() + (b.potential || 70) - (a.getTrueOvr() + (a.potential || 70)))
            .slice(0, preViewSize);
          youth.forEach((p) => {
            p.viewedByGM = true;
          });
          context.youthViewing.preViewNextPoolSize = 0;
        }
      }
    }

    // [T1 조각 6] 시즌 종료 개명 이벤트 — 조건(내국인·26세+·지난 시즌 WAR<0.5·1회 제한) 각 5%·리그 상한 3명.
    // 연도 +1 전(= currentYear=완료 연도 · career 마감 후)이라 "지난 시즌"은 career[완료 연도].war, 이탈자는 이미 로스터 밖.
    // rng 사용은 이 지점 이후가 없어 기존 시뮬 시퀀스가 밀리지 않는다. 발행 전용 — 보상 0(밸런스 불변).
    if (KBO_GM && KBO_GM.Legacy && typeof KBO_GM.Legacy.maybeRenamePlayers === "function") {
      KBO_GM.Legacy.maybeRenamePlayers(context, rng);
    }

    // 5. 연도 +1, 주차 1주차로 리셋, 단장 3년 주기 계약 심사 연동 및 구단주 새 시즌 예산/목표 자동 설정
    let gmContractEvaluation = null;
    if (
      KBO_GM &&
      KBO_GM.Setup &&
      typeof KBO_GM.Setup.evaluateGMContractRenewal === "function" &&
      context.gmContract &&
      context.gmContract._lastEvaluatedSeason !== completedYear
    ) {
      gmContractEvaluation = KBO_GM.Setup.evaluateGMContractRenewal(context, { completedYear });
      context.gmContract._lastEvaluatedSeason = completedYear;
    }

    context._lastFinalizedSeason = completedYear;
    context.currentYear = nextYear;
    context.currentWeek = 1;
    if (!options.preserveCalendarDate) {
      context.currentDate = `${nextYear}-03-22`;
      context.seasonPhase = "PENNANT_RACE";
    }
    context.weeklyLogs = [];
    context.draftState = null;
    context.budgetRequestCountThisYear = 0;
    context.releasedCountThisYear = 0;
    context.kboTeams.forEach((t) => {
      t.futuresRecord = { w: 0, l: 0, d: 0, rs: 0, ra: 0 };
    });

    if (options.setupExpectations !== false) {
      setupOwnerExpectations(context, options);
    }

    // [수정] AI 감독 경질·재선임을 연간 자동 이벤트로 — 기존엔 '코칭스태프 계약 확정' 버튼(manageCoachingStaff)을
    //  눌러야만 심사가 돌아 AI 감독이 영구 고정됐다. {} 전달 = AI 구단 전용 분기(유저 스태프는 불변, 반복 호출 멱등).
    try {
      manageCoachingStaff(context, {});
    } catch (e) {
      /* 코칭스태프 자동 심사 실패는 시즌 전환을 막지 않는다 */
    }
    try {
      advanceCoachTraineesForYear(context);
      generateCoachOutflowOffers(context);
    } catch (e) {
      /* 코치 연수 수료·유출 오퍼 생성 실패는 시즌 전환을 막지 않는다 */
    }

    if (KBO_GM && typeof KBO_GM.calculateKBOStandings === "function") {
      KBO_GM.calculateKBOStandings(context);
    }

    return {
      previousYear: completedYear,
      newYear: context.currentYear,
      currentWeek: context.currentWeek,
      currentDate: context.currentDate,
      gmContractEvaluation,
      totalArchivedPlayers,
      totalAgingDecayedPlayers,
      totalDevelopedPlayers,
      totalBreakouts,
      npbPoolCount: context.npbPool.length,
      draftPoolCount: context.draftPool.length,
      userTeamExpectation: context.getUserTeam() ? context.getUserTeam().ownerExpectation : null,
      retirements: retirementSummary,
      retireNotice,
      seasonAwards,
      awardNotice
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * [신규] 해외 유학·연수 프로그램 (일본 NPB 교육리그 · 호주 ABL · 미국 드라이브라인)
   *  - 비시즌 파견(최대 4명, 스프링캠프 시 일괄 정산) + 시즌 중 단기 파견(2군/육성군 최대 3명, 42일)
   *  - 감독·코치 추천안 제시(focusTrain 최우선) + 단장 원클릭 채택/직접 지정
   * ═══════════════════════════════════════════════════════════════════════ */
  const OVERSEAS_OFFSEASON_MAX = 4;
  const OVERSEAS_MIDSEASON_MAX = 3;
  const OVERSEAS_MIDSEASON_DAYS = 42;

  const OVERSEAS_PROGRAMS = {
    JAPAN_NPB: {
      id: "JAPAN_NPB",
      name: "일본 연수 (NPB 교육리그)",
      shortName: "일본 연수",
      offseasonCost: 3000,
      midseasonCost: 2100,
      injuryRisk: 0.02,
      fatigueAdd: 4,
      pitcherKeys: ["control", "movement"],
      batterKeys: ["contact", "eye", "defense"],
      gainMin: 2,
      gainMax: 4,
      newPitchBonusOff: 0.18,
      newPitchBonusMid: 0.12,
      adaptCreditOff: { pa: 0, ip: 0 },
      adaptCreditMid: { pa: 0, ip: 0 },
      breakoutChanceOff: 0,
      breakoutChanceMid: 0,
      stallChance: 0,
      summary: "제구·수비·선구안·신구종 습득 특화 · 저위험 안정 성장"
    },
    AUSTRALIA_ABL: {
      id: "AUSTRALIA_ABL",
      name: "호주리그 (ABL 윈터리그)",
      shortName: "호주 ABL",
      offseasonCost: 5000,
      midseasonCost: 3500,
      injuryRisk: 0.06,
      fatigueAdd: 12,
      pitcherKeys: ["velo", "stamina", "control"],
      batterKeys: ["power", "contact", "speed"],
      gainMin: 2,
      gainMax: 5,
      newPitchBonusOff: 0.05,
      newPitchBonusMid: 0.03,
      adaptCreditOff: { pa: 25, ip: 15 },
      adaptCreditMid: { pa: 18, ip: 10 },
      breakoutChanceOff: 0.04,
      breakoutChanceMid: 0.02,
      stallChance: 0,
      summary: "실전 경기력·파워/구속 + 1군 조기 적응 경험치 보너스"
    },
    USA_DRIVELINE: {
      id: "USA_DRIVELINE",
      name: "미국 드라이브라인 (Driveline)",
      shortName: "드라이브라인",
      offseasonCost: 8000,
      midseasonCost: 5600,
      injuryRisk: 0.07,
      fatigueAdd: 8,
      pitcherKeys: ["velo", "stuff"],
      batterKeys: ["power", "contact"],
      gainMin: 3,
      gainMax: 7,
      newPitchBonusOff: 0.08,
      newPitchBonusMid: 0.05,
      adaptCreditOff: { pa: 0, ip: 0 },
      adaptCreditMid: { pa: 0, ip: 0 },
      breakoutChanceOff: 0.15,
      breakoutChanceMid: 0.10,
      stallChance: 0.18,
      summary: "구속·구위/파워 고점 돌파 + 25세 이하 잠재력 돌파 (고비용·정체 위험)"
    }
  };

  function ensureOverseasState(context) {
    if (!context) return null;
    const yr = Number(context.currentYear) || 2025;
    if (!context.overseasTraining || typeof context.overseasTraining !== "object") {
      context.overseasTraining = {
        seasonYear: yr,
        offseasonQueue: [],
        activeDispatches: [],
        midseasonUsedCount: 0,
        lastReport: null,
        history: []
      };
    }
    const st = context.overseasTraining;
    if (!Array.isArray(st.offseasonQueue)) st.offseasonQueue = [];
    if (!Array.isArray(st.activeDispatches)) st.activeDispatches = [];
    if (!Array.isArray(st.history)) st.history = [];
    if (typeof st.midseasonUsedCount !== "number") st.midseasonUsedCount = 0;
    if (st.seasonYear !== yr) {
      st.seasonYear = yr;
      st.midseasonUsedCount = 0;
    }
    return st;
  }

  function isPlayerMilitaryLocked(player) {
    return Boolean(player && (player.militaryService || player.status === "MILITARY"));
  }

  function getPlayerFirstTeamExp(player) {
    const isPitcher = player && player.type === "pitcher";
    let exp = 0;
    ((player && player.career) || []).forEach((c) => {
      const r = (c && c.rec) || {};
      exp += Number(isPitcher ? r.ip : r.pa) || 0;
    });
    const cur = Number((player && player.rec && (isPitcher ? player.rec.ip : player.rec.pa)) || 0) || 0;
    const credit = Number((player && player.overseasAdaptCredit && (isPitcher ? player.overseasAdaptCredit.ip : player.overseasAdaptCredit.pa)) || 0) || 0;
    return exp + cur + credit;
  }

  function evaluateOverseasFit(player, mode) {
    const isPitcher = player.type === "pitcher";
    const ovr = typeof player.getTrueOvr === "function" ? player.getTrueOvr() : 65;
    const pot = Number(player.potential) || 75;
    const age = Number(player.age) || 24;
    const st = player.st || {};

    let baseScore = 0;
    if (player.focusTrain) baseScore += 25;
    if (age <= 24) baseScore += 18;
    else if (age <= 27) baseScore += 10;
    else if (age <= 30) baseScore += 2;
    else baseScore -= 12;
    baseScore += Math.max(0, pot - ovr) * 1.5;

    // 3개 프로그램별 적합도 가산점 & 사유
    const exp = getPlayerFirstTeamExp(player);
    const adaptThreshold = isPitcher ? 30 : 50;
    const needsAdapt = !player.kboAdapted && exp < adaptThreshold;

    let jpFit = 4;
    if (isPitcher && ((Number(st.control) || 60) < ovr || (Array.isArray(player.pitches) && player.pitches.length < 3))) {
      jpFit += 12;
    } else if (!isPitcher && ((Number(st.eye) || 60) < ovr || (Number(st.defense) || 60) < ovr)) {
      jpFit += 10;
    }

    let ablFit = 4;
    if (needsAdapt) ablFit += 14;
    if (player.status === "2GUN" && ovr >= 64) ablFit += 6;

    let dlFit = 3;
    if (age <= 25 && pot >= 76) dlFit += 15;
    if (isPitcher && (Number(st.velo) || 60) >= 68) dlFit += 5;
    if (!isPitcher && (Number(st.power) || 60) >= 68) dlFit += 5;

    let bestId = "JAPAN_NPB";
    let bestFit = jpFit;
    if (dlFit > bestFit) {
      bestId = "USA_DRIVELINE";
      bestFit = dlFit;
    }
    if (ablFit > bestFit) {
      bestId = "AUSTRALIA_ABL";
      bestFit = ablFit;
    }

    const prog = OVERSEAS_PROGRAMS[bestId];
    const reasons = [];
    if (player.focusTrain) reasons.push("집중육성 지정");
    if (bestId === "USA_DRIVELINE") {
      reasons.push(`고잠재력(${pot}) ${isPitcher ? "구속·구위" : "장타"} 고점 돌파 최적`);
    } else if (bestId === "AUSTRALIA_ABL") {
      reasons.push(needsAdapt ? `1군 적응 잔여 ${Math.max(1, Math.round(adaptThreshold - exp))}${isPitcher ? "이닝" : "타석"} 조기 해소` : "실전 경기력 강화");
    } else {
      reasons.push(isPitcher ? "제구 안정화·신구종 연마 적합" : "컨택·선구안·수비 기본기 강화");
    }

    return {
      programId: bestId,
      programName: prog.name,
      cost: mode === "MIDSEASON" ? prog.midseasonCost : prog.offseasonCost,
      score: +(baseScore + bestFit).toFixed(2),
      rationale: reasons.join(" · ")
    };
  }

  /**
   * 감독·코치진의 해외 유학연수 추천 명단 생성 (focusTrain 최우선)
   */
  function getOverseasRecommendations(context, teamId, mode = "OFFSEASON", limit = 4) {
    if (!context) return [];
    const team = context.getTeam ? context.getTeam(teamId || context.userTeamId) : context.getUserTeam();
    if (!team) return [];
    const st = ensureOverseasState(context);
    const queuedIds = new Set([
      ...(st.offseasonQueue || []).filter((x) => x.teamId === team.id).map((x) => x.playerId),
      ...(st.activeDispatches || []).filter((x) => x.teamId === team.id).map((x) => x.playerId)
    ]);

    const pool =
      mode === "MIDSEASON"
        ? [...(team.roster2G || []), ...(team.rosterDev || [])]
        : team.getAllPlayers();

    const eligible = pool.filter((p) => {
      if (!p || p.nationality !== "KOR") return false;
      if (p.injury && p.injury.active) return false;
      if (p.discipline && p.discipline.active) return false;
      if (isPlayerMilitaryLocked(p)) return false;
      if (p.overseasDispatch && p.overseasDispatch.active) return false;
      if (queuedIds.has(p.id)) return false;
      return true;
    });

    const scored = eligible.map((p) => {
      const fit = evaluateOverseasFit(p, mode);
      return {
        playerId: p.id,
        name: p.name,
        pos: p.pos,
        type: p.type,
        age: p.age,
        status: p.status,
        ovr: typeof p.getTrueOvr === "function" ? p.getTrueOvr() : 65,
        potential: Number(p.potential) || 75,
        focusTrain: Boolean(p.focusTrain),
        programId: fit.programId,
        programName: fit.programName,
        cost: fit.cost,
        score: fit.score,
        rationale: fit.rationale
      };
    });

    // 집중육성 지정은 가산점이 아니라 최우선 정렬 키로 강제한다(로스터 변동에도 1순위 유지)
    scored.sort((a, b) => (b.focusTrain - a.focusTrain) || (b.score - a.score));
    const maxCnt = Math.max(1, Number(limit) || (mode === "MIDSEASON" ? OVERSEAS_MIDSEASON_MAX : OVERSEAS_OFFSEASON_MAX));
    return scored.slice(0, maxCnt);
  }

  function addDaysIsoLocal(isoDate, addDays) {
    if (KBO_GM && KBO_GM.Offseason && typeof KBO_GM.Offseason.addDaysToDate === "function") {
      return KBO_GM.Offseason.addDaysToDate(isoDate, addDays);
    }
    const base = new Date(`${isoDate || "2025-04-01"}T00:00:00Z`);
    base.setUTCDate(base.getUTCDate() + (Number(addDays) || 0));
    return base.toISOString().slice(0, 10);
  }

  /**
   * 비시즌(또는 향후 시즌 중) 해외 유학연수 신청
   */
  function applyOverseasTraining(context, teamId, playerId, programId, options = {}) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam ? context.getTeam(teamId || context.userTeamId) : context.getUserTeam();
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };
    const prog = OVERSEAS_PROGRAMS[programId];
    if (!prog) return { ok: false, reason: "유효하지 않은 해외 연수 프로그램입니다." };

    const mode = (options.mode || "OFFSEASON").toUpperCase();
    if (mode !== "OFFSEASON" && mode !== "MIDSEASON") {
      return { ok: false, reason: "지원하지 않는 파견 모드입니다." };
    }

    const player = team.getAllPlayers().find((p) => p.id === playerId);
    if (!player) return { ok: false, reason: "해당 선수를 찾을 수 없습니다." };
    if (player.nationality !== "KOR") return { ok: false, reason: "해외 유학연수는 국내 선수만 신청할 수 있습니다." };
    if (player.injury && player.injury.active) return { ok: false, reason: "부상 중인 선수는 유학연수에 파견할 수 없습니다." };
    if (player.discipline && player.discipline.active) return { ok: false, reason: "징계 중인 선수는 유학연수에 파견할 수 없습니다." };
    if (isPlayerMilitaryLocked(player)) return { ok: false, reason: "군 복무(상무) 중인 선수는 파견할 수 없습니다." };
    if (player.overseasDispatch && player.overseasDispatch.active) return { ok: false, reason: "이미 해외 파견 중인 선수입니다." };

    const st = ensureOverseasState(context);
    if (mode === "MIDSEASON") {
      const isFutures = player.status === "2GUN" || player.status === "YUKSEONG";
      if (!isFutures) {
        return { ok: false, reason: "시즌 중 단기 파견은 2군 또는 육성군 선수만 보낼 수 있습니다." };
      }
      const curMonth = Number(String(context.currentDate || "2025-05-01").slice(5, 7)) || 5;
      if (curMonth < 4 || curMonth > 8) {
        return { ok: false, reason: "시즌 중 단기 파견은 4월~8월 사이에만 신청할 수 있습니다." };
      }
      if (st.midseasonUsedCount >= OVERSEAS_MIDSEASON_MAX || st.activeDispatches.filter((x) => x.teamId === team.id).length >= OVERSEAS_MIDSEASON_MAX) {
        return { ok: false, reason: `시즌 중 단기 파견은 시즌당 최대 ${OVERSEAS_MIDSEASON_MAX}명까지 가능합니다.` };
      }
      const cost = prog.midseasonCost;
      const avail = typeof team.getAvailableBudget === "function" ? team.getAvailableBudget() : team.budget;
      if (avail < cost) {
        return { ok: false, reason: `여유 예산(${avail}만원)이 단기 파견 비용(${cost}만원)보다 부족합니다.` };
      }
      team.budget = clamp((team.budget || 3000000) - cost, -7500000, 10000000);
      const startDate = context.currentDate || `${st.seasonYear}-05-01`;
      const returnDate = addDaysIsoLocal(startDate, OVERSEAS_MIDSEASON_DAYS);
      const dispatch = {
        id: `OVSM_${st.seasonYear}_${player.id}_${Date.now()}`,
        playerId: player.id,
        playerName: player.name,
        pos: player.pos,
        type: player.type,
        teamId: team.id,
        programId: prog.id,
        programName: prog.name,
        mode: "MIDSEASON",
        cost,
        startDate,
        returnDate,
        source: options.source || "GM_MANUAL"
      };
      st.activeDispatches.push(dispatch);
      st.midseasonUsedCount += 1;
      player.overseasDispatch = {
        active: true,
        mode: "MIDSEASON",
        programId: prog.id,
        programName: prog.name,
        startDate,
        returnDate,
        teamId: team.id
      };
      return {
        ok: true,
        entry: dispatch,
        cost,
        summary: `[시즌 중 해외 파견] ${player.name}(${player.pos}) → ${prog.name} (${cost}만원 · ${returnDate} 귀국 예정)`
      };
    }

    // 비시즌 유학연수 기간 및 스프링캠프 완료 여부 검증 (11~2월, 당해 스프링캠프 완료 전)
    const offMonth = Number(String(context.currentDate || "2025-11-15").slice(5, 7)) || 11;
    const isOffMonth = offMonth === 11 || offMonth === 12 || offMonth === 1 || offMonth === 2;
    const campDone =
      context.activeSpringCamp &&
      Number(context.activeSpringCamp.year) === Number(context.currentYear) &&
      context.activeSpringCamp.status === "COMPLETED";
    if (!isOffMonth || campDone) {
      return {
        ok: false,
        reason: campDone
          ? "이미 이번 시즌 스프링캠프가 완료되어 비시즌 유학연수를 신청할 수 없습니다."
          : "비시즌 해외 유학연수는 비시즌(11~2월, 스프링캠프 완료 전)에만 신청할 수 있습니다."
      };
    }

    const teamQueue = st.offseasonQueue.filter((x) => x.teamId === team.id);
    if (teamQueue.some((x) => x.playerId === player.id)) {
      return { ok: false, reason: "이미 비시즌 해외 유학연수 명단에 등록된 선수입니다." };
    }
    if (teamQueue.length >= OVERSEAS_OFFSEASON_MAX) {
      return { ok: false, reason: `비시즌 유학연수는 시즌당 최대 ${OVERSEAS_OFFSEASON_MAX}명까지 신청할 수 있습니다.` };
    }

    const cost = prog.offseasonCost;
    const avail = typeof team.getAvailableBudget === "function" ? team.getAvailableBudget() : team.budget;
    if (avail < cost) {
      return { ok: false, reason: `여유 예산(${avail}만원)이 연수 비용(${cost}만원)보다 부족합니다.` };
    }

    team.budget = clamp((team.budget || 3000000) - cost, -7500000, 10000000);
    const entry = {
      id: `OVS_${st.seasonYear}_${player.id}_${Date.now()}`,
      playerId: player.id,
      playerName: player.name,
      pos: player.pos,
      type: player.type,
      teamId: team.id,
      programId: prog.id,
      programName: prog.name,
      mode: "OFFSEASON",
      cost,
      appliedDate: context.currentDate || `${st.seasonYear}-11-15`,
      source: options.source || "GM_MANUAL"
    };
    st.offseasonQueue.push(entry);
    return { ok: true, entry, cost, summary: `[해외 유학 신청] ${player.name}(${player.pos}) → ${prog.name} (${cost}만원)` };
  }

  /**
   * 비시즌 유학연수 신청 취소 (정산 전 100% 환불)
   */
  function cancelOverseasTraining(context, teamId, playerId) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam ? context.getTeam(teamId || context.userTeamId) : context.getUserTeam();
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };
    const st = ensureOverseasState(context);
    const idx = st.offseasonQueue.findIndex((x) => x.teamId === team.id && x.playerId === playerId);
    if (idx === -1) return { ok: false, reason: "취소할 비시즌 유학 신청 내역이 없습니다." };

    const [removed] = st.offseasonQueue.splice(idx, 1);
    const refund = Number(removed.cost) || 0;
    team.budget = clamp((team.budget || 3000000) + refund, -7500000, 10000000);
    return {
      ok: true,
      refunded: refund,
      removed,
      summary: `[해외 유학 취소] ${removed.playerName} — ${removed.programName} 취소 (${refund}만원 환불)`
    };
  }

  /**
   * 감독·코치 추천안 원클릭 일괄 채택
   */
  function applyRecommendedOverseasPlan(context, teamId, mode = "OFFSEASON") {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다.", applied: [], skipped: [], totalCost: 0 };
    const team = context.getTeam ? context.getTeam(teamId || context.userTeamId) : context.getUserTeam();
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다.", applied: [], skipped: [], totalCost: 0 };

    const st = ensureOverseasState(context);
    const normMode = String(mode || "OFFSEASON").toUpperCase();
    const limit =
      normMode === "MIDSEASON"
        ? Math.max(0, OVERSEAS_MIDSEASON_MAX - st.midseasonUsedCount)
        : Math.max(0, OVERSEAS_OFFSEASON_MAX - st.offseasonQueue.filter((x) => x.teamId === team.id).length);
    if (limit <= 0) {
      return { ok: false, reason: "이미 이번 기간 파견 정원이 가득 찼습니다.", applied: [], skipped: [], totalCost: 0 };
    }

    const recs = getOverseasRecommendations(context, team.id, normMode, limit);
    const applied = [];
    const skipped = [];
    let totalCost = 0;

    recs.forEach((rec) => {
      const res = applyOverseasTraining(context, team.id, rec.playerId, rec.programId, {
        mode: normMode,
        source: "COACH_REC"
      });
      if (res.ok) {
        applied.push({ ...rec, entry: res.entry });
        totalCost += Number(res.cost) || 0;
      } else {
        skipped.push({ ...rec, reason: res.reason });
      }
    });

    if (applied.length === 0) {
      return {
        ok: false,
        reason: (skipped[0] && skipped[0].reason) || "추천 선수를 신청할 수 없습니다.",
        applied,
        skipped,
        totalCost
      };
    }

    return {
      ok: true,
      applied,
      skipped,
      totalCost,
      summary: `[코치 추천안 채택] ${applied.length}명 해외 유학연수 확정 (총 ${totalCost}만원)`
    };
  }

  /**
   * 단일 해외 유학연수 정산 (비시즌/시즌 중 공용)
   */
  function settleSingleOverseasEntry(context, entry, options = {}) {
    const rng = options.rng || Math.random;
    const team = context.getTeam ? context.getTeam(entry.teamId) : null;
    const player = team ? team.getAllPlayers().find((p) => p.id === entry.playerId) : null;
    const prog = OVERSEAS_PROGRAMS[entry.programId] || OVERSEAS_PROGRAMS.JAPAN_NPB;
    const isMid = entry.mode === "MIDSEASON";
    const scale = isMid ? 0.7 : 1.0;

    if (!player) {
      return {
        playerId: entry.playerId,
        playerName: entry.playerName,
        pos: entry.pos,
        programId: prog.id,
        programName: prog.name,
        mode: entry.mode,
        outcome: "SKIPPED",
        note: "구단 이탈로 정산 생략"
      };
    }

    const beforeOvr = typeof player.getTrueOvr === "function" ? player.getTrueOvr() : 65;

    // 1) 부상 판정
    let injProb = prog.injuryRisk;
    if (player.iron) injProb *= 0.45;
    if (rng() < injProb) {
      const weeks = randInt(2, 5, rng);
      const label = player.type === "pitcher" ? "어깨·팔꿈치 미세 염좌(해외 연수)" : "햄스트링·근육 긴장(해외 연수)";
      if (!(player.injury && player.injury.active)) {
        player.injury = { active: true, label, weeksLeft: weeks, severity: weeks >= 4 ? "MODERATE" : "MINOR" };
      }
      return {
        playerId: player.id,
        playerName: player.name,
        pos: player.pos,
        programId: prog.id,
        programName: prog.name,
        mode: entry.mode,
        outcome: "INJURED",
        statDiffs: {},
        beforeOvr,
        afterOvr: beforeOvr,
        note: `연수 중 부상(${label}, ${weeks}주)`
      };
    }

    // 2) 드라이브라인 정체(성과 절반) 판정
    const stalled = prog.stallChance > 0 && rng() < prog.stallChance;
    const stallMul = stalled ? 0.5 : 1.0;

    // 3) 핵심 능력치 성장
    const targetKeys = player.type === "pitcher" ? prog.pitcherKeys : prog.batterKeys;
    const statDiffs = {};
    let totalGain = 0;
    const capMax = Math.min(108, (Number(player.potential) || 80) + 4);
    player.st = player.st || {};

    targetKeys.forEach((k) => {
      const raw = (prog.gainMin + rng() * (prog.gainMax - prog.gainMin)) * scale * stallMul;
      const add = Math.max(1, Math.round(raw));
      const prev = Number(player.st[k]) || 50;
      const next = clamp(Math.min(capMax, prev + add), 20, 110);
      if (next > prev) {
        player.st[k] = next;
        statDiffs[k] = next - prev;
        totalGain += next - prev;
      }
    });

    // 4) 피로도 반영 (호주 ABL 등 실전 리그)
    if (prog.fatigueAdd > 0) {
      player.fatigue = clamp((Number(player.fatigue) || 0) + Math.round(prog.fatigueAdd * scale), 0, 100);
    }

    // 5) 프로그램별 특화 부가 효과
    const bonuses = [];
    // 5-a) 투수 신구종 습득 & 구종 숙련도 (일본 연수 특화)
    if (player.type === "pitcher" && Array.isArray(player.pitches)) {
      if (prog.id === "JAPAN_NPB") {
        player.pitches.forEach((pt) => {
          pt.m = clamp((Number(pt.m) || 50) + randInt(3, 6, rng), 20, 100);
        });
        bonuses.push("구종 숙련도 상승");
      }
      const npChance = isMid ? prog.newPitchBonusMid : prog.newPitchBonusOff;
      if (player.pitches.length < 4 && (Number(player.age) || 25) <= 29 && rng() < npChance) {
        const owned = new Set(player.pitches.map((x) => x.k));
        const availPitches = LEARNABLE_PITCHES.filter((pk) => !owned.has(pk));
        if (availPitches.length > 0) {
          const newKey = pick(availPitches, rng);
          const initM = clamp(randInt(48, 64, rng), 40, 70);
          player.pitches.push({ k: newKey, m: initM });
          bonuses.push(`신구종 ${newKey} 습득`);
        }
      }
    }

    // 5-b) 호주 ABL 1군 조기 적응 크레딧
    const adaptSpec = isMid ? prog.adaptCreditMid : prog.adaptCreditOff;
    if (adaptSpec && (adaptSpec.pa > 0 || adaptSpec.ip > 0)) {
      player.overseasAdaptCredit = player.overseasAdaptCredit || { pa: 0, ip: 0 };
      if (player.type === "pitcher") {
        player.overseasAdaptCredit.ip = (Number(player.overseasAdaptCredit.ip) || 0) + adaptSpec.ip;
        bonuses.push(`1군 적응 +${adaptSpec.ip}이닝`);
      } else {
        player.overseasAdaptCredit.pa = (Number(player.overseasAdaptCredit.pa) || 0) + adaptSpec.pa;
        bonuses.push(`1군 적응 +${adaptSpec.pa}타석`);
      }
    }

    // 5-c) 미국 드라이브라인 25세 이하 잠재력 돌파
    const brChance = isMid ? prog.breakoutChanceMid : prog.breakoutChanceOff;
    if (!stalled && brChance > 0 && (Number(player.age) || 26) <= 25 && rng() < brChance) {
      const potAdd = randInt(2, 4, rng);
      player.potential = clamp((Number(player.potential) || 75) + potAdd, 40, 99);
      bonuses.push(`잠재력 돌파 +${potAdd}`);
    }

    if (typeof player.updateScoutingReport === "function") {
      player.updateScoutingReport(context.scoutLevel || 1, team.id === context.userTeamId);
    }

    const afterOvr = typeof player.getTrueOvr === "function" ? player.getTrueOvr() : beforeOvr;
    const diffStr = Object.entries(statDiffs)
      .map(([k, v]) => `${k}+${v}`)
      .join(", ");
    const noteParts = [];
    if (stalled) noteParts.push("적응 정체(절반 성과)");
    if (diffStr) noteParts.push(diffStr);
    if (bonuses.length) noteParts.push(bonuses.join(" · "));

    return {
      playerId: player.id,
      playerName: player.name,
      pos: player.pos,
      programId: prog.id,
      programName: prog.name,
      mode: entry.mode,
      outcome: stalled ? "STALLED" : "SUCCESS",
      statDiffs,
      totalGain,
      bonuses,
      beforeOvr,
      afterOvr,
      settledDate: context.currentDate || `${context.currentYear || 2025}-02-15`,
      note: noteParts.join(" | ") || "기량 점검 완료"
    };
  }

  /**
   * 비시즌 해외 유학연수 일괄 정산 (runSpringCamp에서 자동 호출)
   */
  function settleOffseasonOverseasTraining(context, options = {}) {
    const st = ensureOverseasState(context);
    if (!st || st.offseasonQueue.length === 0) {
      return { settledCount: 0, results: [], summary: "비시즌 해외 유학 파견자 없음" };
    }
    const queue = st.offseasonQueue.splice(0, st.offseasonQueue.length);
    const results = queue.map((entry) => settleSingleOverseasEntry(context, entry, options));
    st.history = [...results, ...(st.history || [])].slice(0, 60);
    const report = {
      year: context.currentYear,
      settledCount: results.length,
      results,
      summary: `[비시즌 해외 유학 정산] ${results.length}명 귀국 완료 (성공 ${results.filter((r) => r.outcome === "SUCCESS").length} · 정체 ${results.filter((r) => r.outcome === "STALLED").length} · 부상 ${results.filter((r) => r.outcome === "INJURED").length})`
    };
    st.lastReport = report;
    return report;
  }

  /**
   * 시즌 중 단기 파견 일일 자동 귀국 체크 및 정산 (advanceDays 및 시즌 전환 안전망에서 호출)
   */
  function processDailyOverseasReturns(context, options = {}) {
    if (!context || !context.overseasTraining || !Array.isArray(context.overseasTraining.activeDispatches)) {
      return { returnedCount: 0, results: [] };
    }
    const st = context.overseasTraining;
    if (st.activeDispatches.length === 0) return { returnedCount: 0, results: [] };

    const today = String(context.currentDate || "");
    const forceAll = Boolean(options.forceAll);
    const stillActive = [];
    const due = [];

    st.activeDispatches.forEach((d) => {
      if (forceAll || (today && d.returnDate && today >= String(d.returnDate))) {
        due.push(d);
      } else {
        stillActive.push(d);
      }
    });

    if (due.length === 0) return { returnedCount: 0, results: [] };

    st.activeDispatches = stillActive;
    const results = due.map((entry) => {
      const team = context.getTeam ? context.getTeam(entry.teamId) : null;
      let player = team ? team.getAllPlayers().find((p) => p.id === entry.playerId) : null;
      if (!player && Array.isArray(context.kboTeams)) {
        for (let i = 0; i < context.kboTeams.length; i += 1) {
          const found = context.kboTeams[i].getAllPlayers().find((p) => p.id === entry.playerId);
          if (found) {
            player = found;
            break;
          }
        }
      }
      if (player) player.overseasDispatch = null;
      return settleSingleOverseasEntry(context, entry, options);
    });
    st.history = [...results, ...(st.history || [])].slice(0, 60);
    return { returnedCount: results.length, results };
  }

  return {
    CAMP_LOCATIONS,
    OVERSEAS_PROGRAMS,
    OVERSEAS_OFFSEASON_MAX,
    OVERSEAS_MIDSEASON_MAX,
    ensureOverseasState,
    getOverseasRecommendations,
    applyOverseasTraining,
    cancelOverseasTraining,
    applyRecommendedOverseasPlan,
    settleOffseasonOverseasTraining,
    processDailyOverseasReturns,
    MANAGER_STYLES,
    MANAGER_CANDIDATES,
    retiredLeaderCandidates,
    PITCHING_COACH_CANDIDATES,
    HITTING_COACH_CANDIDATES,
    getCoachingCandidates,
    getCoachSlotCandidates,
    appointCoachToSlot,
    generateCoachOutflowOffers,
    resolveCoachOutflow,
    getCoachMarketPool,
    recruitCoachFromMarket,
    transferCoachInternal,
    getRetirementTraineeCandidates,
    offerCoachTraining,
    advanceCoachTraineesForYear,
    selfCheckCoachAppoint,
    selfCheckCoachTraits,
    runSpringCamp,
    manageCoachingStaff,
    setupOwnerExpectations,
    finalizeOffseasonAndStartSeason
  };
});

