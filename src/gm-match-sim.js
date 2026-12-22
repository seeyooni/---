/**
 * KBO 단장 모드 (v1.0) — Step 1-2: Pure 경기 시뮬레이터 모듈 (simulateMatch)
 * 기반 엔진: 나만의 야구 선수 만들기 v16.8 투타 확률 연산 · 파크팩터 · 날씨 · 체력/불펜 교체 공식
 * 실행 환경: Client-Side Standalone (window.KBO_GM.simulateMatch) & Node/CommonJS 호환
 */

(function (root, factory) {
  const simApi = factory(root.KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM));
  if (typeof globalThis !== "undefined") {
    globalThis.KBO_GM = Object.assign(globalThis.KBO_GM || {}, simApi);
  }
  if (typeof window !== "undefined") {
    window.KBO_GM = Object.assign(window.KBO_GM || {}, simApi);
  }
  if (typeof module === "object" && module.exports) {
    module.exports = simApi;
  }
})(typeof globalThis !== "undefined" ? globalThis : typeof self !== "undefined" ? self : this, function (KBO_GM) {
  "use strict";

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  // 홈 어드밴티지 — 홈팀 공격·투구 효율에만 소폭 보정 (동일 전력 홈 승률 53~55% 목표)
  const HOME_FIELD_BONUS = { hitMul: 1.045, pitMul: 1.06 };
  const DEFENSE_WEIGHTS = { C: 1.4, SS: 1.3, CF: 1.2, "2B": 1.1, "3B": 1.0, LF: 0.8, RF: 0.8, "1B": 0.6 };
  // 감독 플레이 스타일별 전술 성향 — 스몰볼은 번트·도루·대주자 적극, 데이터는 대타 매치업, 육성은 작전·교체 보수적
  const MANAGER_STYLE_TACTICS = {
    스몰볼: { buntMul: 1.5, stealMul: 1.4, prInning: 6, phGain: 6 },
    데이터: { buntMul: 0.85, stealMul: 1.25, prInning: 7, phGain: 5 },
    육성: { buntMul: 0.75, stealMul: 0.8, prInning: 8, phGain: 9 },
    윈나우: { buntMul: 1.05, stealMul: 1.0, prInning: 7, phGain: 5 },
    균형: { buntMul: 1.0, stealMul: 1.0, prInning: 7, phGain: 7 }
  };
  const managerTacticsOf = (team) => {
    const style = team && team.coachingStaff && team.coachingStaff.manager && team.coachingStaff.manager.style;
    return MANAGER_STYLE_TACTICS[style] || MANAGER_STYLE_TACTICS.균형;
  };
  // 땅볼 아웃 시 주자 진루 — 1루 주자는 보통 2루로, 일부는 선행 주자만 아웃되는 필더초이스
  function advanceRunnersOnGroundOut(bases, runnerSelf, rng = Math.random) {
    const next = [null, null, bases[2] || null];
    let fieldersChoice = false;
    if (bases[0]) {
      if (rng() < 0.12) {
        fieldersChoice = true;
        next[0] = runnerSelf; // 타자는 1루 생존, 1루 주자만 포스아웃
        next[1] = bases[1] || null;
        return { bases: next, fieldersChoice };
      }
      next[1] = bases[0];
    }
    if (bases[1] && !next[2] && rng() < 0.55) next[2] = bases[1];
    return { bases: next, fieldersChoice };
  }

  // 느린 1루 주자일수록 견제사에 걸릴 위험이 커진다(빠른 주자는 사실상 0)
  function pickoffChance(speed) {
    return clamp((65 - (Number(speed) || 50)) * 0.0005, 0, 0.012);
  }

  // 뜬공 아웃 시 2루 주자의 태그업 — 3루가 비어 있을 때만 주력에 따라 3루 진루
  function advanceRunnerOnFlyOut(bases, rng = Math.random) {
    const next = [bases[0] || null, bases[1] || null, bases[2] || null];
    if (next[1] && !next[2]) {
      const st = next[1].batterBox && next[1].batterBox.playerRef && next[1].batterBox.playerRef.st;
      const speed = (st && st.speed) || 50;
      if (rng() < clamp(0.25 + (speed - 55) * 0.008, 0.08, 0.65)) {
        next[2] = next[1];
        next[1] = null;
      }
    }
    return next;
  }

  // 고의사구 선택 확률 — 후반 접전·2아웃 전·1루 공백·득점권·다음 타자가 확실히 약할 때만
  function intentionalWalkChance({ inning, outs, bases, scoreDiff, batterScore, nextBatterScore }) {
    if (inning < 7 || outs >= 2 || Math.abs(scoreDiff) > 2) return 0;
    if (!bases || bases[0] || (!bases[1] && !bases[2])) return 0;
    const gap = batterScore - nextBatterScore;
    if (gap < 8) return 0;
    return gap >= 14 ? 0.6 : 0.4;
  }

  // 히트앤런 시도 확률 — 2아웃 전 1루 주자만 있을 때 빠른 주자·접촉 좋은 타자
  function hitAndRunChance({ outs, bases, runnerSpeed, batterContact, stealMul }) {
    if (outs >= 2) return 0;
    if (!bases || !bases[0] || bases[1] || bases[2]) return 0;
    const speed = Number(runnerSpeed) || 50;
    const contact = Number(batterContact) || 50;
    if (speed < 65 || contact < 55) return 0;
    return clamp((0.03 + (speed - 65) * 0.0012 + (contact - 55) * 0.0006) * (Number(stealMul) || 1), 0, 0.12);
  }

  // 스퀴즈 시도 확률 — 6회 이후 ±1점·2아웃 전·3루 주자(2루 공백)에서 약한 타자
  function squeezeChance({ inning, outs, bases, scoreDiff, batterContact, batterPower, buntMul }) {
    if (inning < 6 || outs >= 2 || Math.abs(scoreDiff) > 1) return 0;
    if (!bases || !bases[2] || bases[1]) return 0;
    const contact = Number(batterContact) || 50;
    const power = Number(batterPower) || 50;
    if (contact >= 75 && power >= 68) return 0;
    return clamp(0.12 * (Number(buntMul) || 1), 0.04, 0.3);
  }

  // 경기 중 부상 확률 — 피로가 높을수록 커지고, 투수는 타자보다 낮다
  function inGameInjuryChance({ fatigue, isPitcher = false } = {}) {
    const fat = Math.max(0, Number(fatigue) || 0);
    const base = isPitcher ? 0.00016 : 0.0005;
    const slope = isPitcher ? 0.000004 : 0.000018;
    return clamp(base + Math.max(0, fat - 50) * slope, 0.0001, 0.004);
  }

  const kmh = (veloStat) => Math.round(120 + (veloStat || 50) * 0.4);
  const fmtIP = (outs) => `${Math.floor(outs / 3)}.${outs % 3}`;

  // v16.8 날씨 테이블
  const WEATHER_PRESETS = {
    clear: { k: "clear", n: "맑음",        hr: 1.00, ctrl: 0,  fat: 1.00 },
    hot:   { k: "hot",   n: "폭염",        hr: 1.08, ctrl: 0,  fat: 1.35 },
    cold:  { k: "cold",  n: "쌀쌀함",      hr: 0.92, ctrl: -2, fat: 1.00 },
    tail:  { k: "tail",  n: "외야 뒷바람", hr: 1.14, ctrl: 0,  fat: 1.00 },
    head:  { k: "head",  n: "홈 맞바람",   hr: 0.86, ctrl: 0,  fat: 1.00 },
    rain:  { k: "rain",  n: "이슬비",      hr: 0.94, ctrl: -5, fat: 1.10 },
    dome:  { k: "dome",  n: "돔구장",      hr: 1.00, ctrl: 0,  fat: 1.00 }
  };

  const FIELD_POSITIONS = ["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF", "DH"];

  /**
   * 1군 로스터에서 선발 라인업(1~9번 타순)과 투수진(SP 1명 + RP/CP 불펜)을 자동 구성
   */
  function buildMatchLineup(team, todayISO = "", rosterControl = null) {
    // [수정·감사] 합류 예정(joinDate) 게이트 — 해외 영입 후 입국·검진 대기(+10일) 중인 선수가 라인업에 즉시 출전하던 문제.
    const available = (p) =>
      !(p.injury && p.injury.active) &&
      !(p.discipline && p.discipline.active) && // [규약 §151]
      !(p.joinDate && todayISO && String(p.joinDate) > todayISO) &&
      !(p.overseasDispatch && p.overseasDispatch.active) &&
      !(p.nationalTeamDuty && p.nationalTeamDuty.active && p.nationalTeamDuty.inSeason !== false);
    let roster = (team.roster1G && team.roster1G.length ? team.roster1G : team.getAllPlayers()).filter(available);

    // 장기 세이브에서 1군 가용 투수가 0명이 되면(부상·출장정지 누적) 선발이 undefined 가 되어 시뮬이 멈춘다.
    //   구단 전체(2군·육성 포함)에서 가용 투수를 끌어와 경기를 편성한다 — 긴급 등판 개념.
    let pitchers = roster.filter((p) => p.type === "pitcher");
    if (!pitchers.length) {
      roster = team.getAllPlayers().filter(available);
      pitchers = roster.filter((p) => p.type === "pitcher");
    }
    const batters = roster.filter((p) => p.type === "batter");

    // 1. 야수 9명 포지션 배정 (C, 1B, 2B, 3B, SS, LF, CF, RF, DH)
    // 감독·코치가 피로 누적으로 휴식 지시(restGamesLeft > 0)한 선수는 대체 자원이 있으면 벤치 휴식(9명 미만 시 비상 출전)
    const activeBatters = batters.filter((p) => !((p.restGamesLeft || 0) > 0));
    const batterPoolForLineup = activeBatters.length >= 9 ? activeBatters : batters;
    const usedIds = new Set();
    const assigned = [];

    FIELD_POSITIONS.forEach((pos) => {
      // DH는 남은 야수 중 최고 타자 자유 배치, 수비 8포지션은 주포지션 + 부포지션(subPos) 후보를 함께 경쟁시킨다.
      let candidates =
        pos === "DH"
          ? batterPoolForLineup.filter((p) => !usedIds.has(p.id))
          : batterPoolForLineup.filter((p) => !usedIds.has(p.id) && (p.pos === pos || (p.subPos || []).includes(pos)));
      if (!candidates.length) {
        candidates = batterPoolForLineup.filter((p) => !usedIds.has(p.id));
      }
      if (!candidates.length) {
        candidates = batters.filter((p) => !usedIds.has(p.id));
      }
      // [요청] 스타팅/백업 지정 반영 — 지정 전(자동)에는 OVR 정렬 그대로(밸런스 무이동).
      //  주전 지정자는 같은 포지션에서 OVR이 조금 낮아도 우선 배정되고, 백업 지정자는 뒤로 밀린다.
      // [요청·권한] 라인업 선발을 '감독·코치진 위임'으로 설정하면 프런트의 주전/백업 지정을 무시하고 전원 자동 배치.
      // [요청] 포지션 숙련 우선 — 폴백 배정(어느 누구도 그 포지션 보유 없음)에서도 숙련 선수를 먼저 쓴다.
      const rc = rosterControl !== null && rosterControl !== undefined
        ? rosterControl
        : (KBO_GM && KBO_GM.context && KBO_GM.context.rosterControl);
      const coachAutoLineup = Boolean(rc && rc.lineup === "COACH");
      const lineupRank = (p) => (coachAutoLineup ? 1 : p.lineupRole === "STARTER" ? 2 : p.lineupRole === "BACKUP" ? 0 : 1);
      const restPenalty = (p) => ((p.restGamesLeft || 0) > 0 ? 1 : 0);
      candidates.sort(
        (a, b) =>
          restPenalty(a) - restPenalty(b) ||
          posFamOf(b, pos) - posFamOf(a, pos) ||
          lineupRank(b) - lineupRank(a) ||
          b.getTrueOvr() - a.getTrueOvr()
      );
      // [감사] 가용 타자 9명 미만일 때 이미 배정된 선수를 재사용하면 타석·기록이 중복 계상된다 — 미사용 선수만 폴백
      const chosen = candidates[0] || batters.find((p) => !usedIds.has(p.id));
      if (chosen) {
        usedIds.add(chosen.id);
        assigned.push({ player: chosen, fieldPos: pos });
      }
    });

    // 2. v16.8 타순(1~9번) 배치 알고리즘
    // 1번(출루+주력) · 2번(강한2번) · 3번(종합타격) · 4번(장타해결사) · 5번(중심타선) · 6~9번(하위타선)
    const pool = assigned.slice();
    const takeBest = (scoreFn) => {
      pool.sort((a, b) => scoreFn(b.player) - scoreFn(a.player));
      return pool.shift();
    };

    const s1 = takeBest((p) => p.st.contact * 0.35 + p.st.eye * 0.30 + p.st.speed * 0.35);
    const s4 = takeBest((p) => p.st.power * 0.52 + p.st.contact * 0.28 + p.st.eye * 0.20);
    const s3 = takeBest((p) => p.st.contact * 0.38 + p.st.power * 0.38 + p.st.eye * 0.24);
    const s2 = takeBest((p) => p.st.contact * 0.38 + p.st.eye * 0.32 + p.st.speed * 0.18 + p.st.power * 0.12);
    const s5 = takeBest((p) => p.st.power * 0.42 + p.st.contact * 0.35 + p.st.eye * 0.23);

    // 나머지 6~9번은 타격 점수 순
    pool.sort(
      (a, b) =>
        b.player.st.contact * 0.4 + b.player.st.power * 0.35 + b.player.st.eye * 0.25 -
        (a.player.st.contact * 0.4 + a.player.st.power * 0.35 + a.player.st.eye * 0.25)
    );
    const orderedLineup = [s1, s2, s3, s4, s5, ...pool].filter(Boolean);

    // [요청] 미숙련 수비 페널티 — 유틸리티 세트 외 포지션에 선 만큼 상대 안타 확률이 오른다(수비 부실 → 실점).
    //  선수당 (1-숙련도)×1.8%p, 팀 총량 상한 +3.5%p. 숙련(1.0)이면 기여 0.
    const fieldPenalty = Math.min(
      0.035,
      assigned.reduce(
        (s, a) => (a.player.type === "pitcher" || a.fieldPos === "DH" ? s : s + (1 - posFamOf(a.player, a.fieldPos)) * 0.018),
        0
      )
    );

    // 팀 수비 — 포수 외 야수도 인플레이 안타 억제에 기여한다. 센터라인 가중치를 높게 둔다.
    const defenseTotal = assigned.reduce((acc, item) => {
      const w = DEFENSE_WEIGHTS[item.fieldPos] || 0;
      if (!w || item.player.type === "pitcher") return acc;
      acc.sum += (item.player.st.defense || 50) * w;
      acc.weight += w;
      return acc;
    }, { sum: 0, weight: 0 });
    const teamDefense = defenseTotal.weight ? defenseTotal.sum / defenseTotal.weight : 65;

    // 주전 포수 추출 (포수 블로킹 및 도루 저지 연산용) — 미숙련 포수는 도루 저지도 떨어진다
    const catcherEntry = orderedLineup.find((x) => x.fieldPos === "C") || orderedLineup[0];
    const catcherDef = catcherEntry ? (catcherEntry.player.st.defense || 65) * posFamOf(catcherEntry.player, "C") : 65;

    // 3. 투수진 구성: 선발(SP) 1명 + 마무리(CP) 1명 + 셋업/추격조(RP)
    const spPool = pitchers.filter((p) => p.pos === "SP");
    spPool.sort((a, b) => (b.getTrueOvr() - (b.fatigue || 0) * 0.45) - (a.getTrueOvr() - (a.fatigue || 0) * 0.45));
    const starter = spPool[0] || pitchers[0];

    const relievers = pitchers.filter((p) => p.pos !== "SP" && p.id !== (starter && starter.id));
    const bullpenPool = relievers.length ? relievers : pitchers.filter((p) => p.id !== (starter && starter.id));
    const penRestPenalty = (p) => ((p.restGamesLeft || 0) > 0 ? 1 : 0);
    const cpCandidate =
      bullpenPool
        .filter((p) => p.pos === "CP")
        .sort((a, b) => penRestPenalty(a) - penRestPenalty(b) || b.getTrueOvr() - a.getTrueOvr())[0] ||
      bullpenPool
        .slice()
        .sort((a, b) => penRestPenalty(a) - penRestPenalty(b) || (b.st.stuff + b.st.velo) - (a.st.stuff + a.st.velo))[0] ||
      null;

    // [요청] 불펜 역할 반영 — 필승조 지정은 셋업 상위(승리조), 패전조는 중간/추격으로 밀린다.
    //  지정 전(자동)에는 전원 동순위 → 기존 OVR 정렬 그대로(밸런스 무이동). 휴식 지시 투수는 후순위.
    const penRank = (p) => (p.bullpenRole === "HIGH_LEVERAGE" ? 2 : p.bullpenRole === "MOP_UP" ? 0 : 1);
    const restBullpen = bullpenPool
      .filter((p) => !cpCandidate || p.id !== cpCandidate.id)
      .sort(
        (a, b) =>
          penRestPenalty(a) - penRestPenalty(b) ||
          penRank(b) - penRank(a) ||
          (b.getTrueOvr() - (b.fatigue || 0) * 0.3) - (a.getTrueOvr() - (a.fatigue || 0) * 0.3)
      );

    const setupMen = restBullpen.slice(0, 2);
    // [규약] 경기 출석 인원(27/28/32) — 9명 야수 + 투수진(SP1+CP1+셋업2+중간)으로 환산해 불펜 풀 제한
    const playLimit = (team.entryLimits && team.entryLimits.play) || 27;
    const maxPitchers = Math.max(4, playLimit - 9);
    const middleRelievers = restBullpen.slice(2, Math.max(2, maxPitchers - 4));

    return {
      lineup: orderedLineup,
      bench: activeBatters.filter((p) => !usedIds.has(p.id)),
      catcherDef,
      teamDefense,
      fieldPenalty,
      starter,
      closer: cpCandidate,
      setupMen,
      middleRelievers
    };
  }

  /**
   * 출전 선수별 경기 박스스코어 엔트리 초기화
   */
  // [kbo_simdata C4] 퓨처스→1군 적응 페널티: 1군 통산 첫 50타석(타자)·30이닝(투수) 동안 능력치 할인
  //  (목표 스탯 환산: 2군 성적 → 1군 OPS×0.81 / ERA×1.65. 계수는 2026-10-22 실측 튜닝 —
  //   300경기/계수 스윍으로 배율 확인: 타자 0.82 → OPS×0.81 · 투수 0.80 → ERA×1.66. 이전 0.85/0.72는
  //   타자 미작동(죽은 코드)+투수 과잉(×2.0)이었다)
  const FOREIGN_ADAPT_CURVE = {
    PROVEN: { pa: 0,   ip: 0,  low: 1.00, high: 1.00 },
    FAST:   { pa: 25,  ip: 15, low: 0.90, high: 1.00 },
    NORMAL: { pa: 50,  ip: 30, low: 0.84, high: 1.00 },
    SLOW:   { pa: 90,  ip: 50, low: 0.78, high: 1.00 },
    RISK:   { pa: 120, ip: 65, low: 0.74, high: 0.94 }
  };

  function lgAdaptMul(player, type) {
    if (!player) return 1;
    const isPitcher = type === "pitcher";
    const isForeign = Boolean(player.nationality && player.nationality !== "KOR" && !player.isAsianQuarter);
    if (isForeign) {
      if (player.kboAdapted) return 1;
      const prof =
        (player.foreignProfile && player.foreignProfile.adaptTrait)
          ? player.foreignProfile
          : (KBO_GM && KBO_GM.Offseason && typeof KBO_GM.Offseason.ensureForeignProfile === "function"
              ? KBO_GM.Offseason.ensureForeignProfile(player)
              : null);
      const trait = (prof && prof.adaptTrait) || "NORMAL";
      const spec = FOREIGN_ADAPT_CURVE[trait] || FOREIGN_ADAPT_CURVE.NORMAL;
      const threshold = isPitcher ? spec.ip : spec.pa;
      if (threshold <= 0) return spec.high;
      let exp = 0;
      (player.career || []).forEach((c) => {
        const r = (c && c.rec) || {};
        exp += Number(isPitcher ? r.ip : r.pa) || 0;
      });
      const cur = Number((player.rec && (isPitcher ? player.rec.ip : player.rec.pa)) || 0) || 0;
      return exp + cur < threshold ? spec.low : spec.high;
    }

    if (player.kboAdapted) return 1; // [R9] 원년 로스터 선적응 선수 — career 기록이 없어 기록 기반 판정을 쓸 수 없다
    const threshold = isPitcher ? 30 : 50; // 30이닝 / 50타석
    // 커리어 시즌 기록은 career[].rec 안에 중첩 저장된다
    let exp = 0;
    (player.career || []).forEach((c) => {
      const r = (c && c.rec) || {};
      exp += Number(isPitcher ? r.ip : r.pa) || 0;
    });
    if (exp >= threshold) return 1; // 이미 1군 적응 완료
    const cur = Number((player.rec && (isPitcher ? player.rec.ip : player.rec.pa)) || 0) || 0;
    const credit = Number((player.overseasAdaptCredit && (isPitcher ? player.overseasAdaptCredit.ip : player.overseasAdaptCredit.pa)) || 0) || 0;
    return exp + cur + credit < threshold ? (isPitcher ? 0.80 : 0.82) : 1;
  }

  /**
   * [요청] 포지션 숙련도(0~1) — 유틸리티 세트(subPos)·posFam 기록 포지션은 그 값(1.0=숙련),
   *  세트 외 기용은 0.15에서 출장(훈련)으로 성장. posFam 기록이 없는 포지션 중 생성 시 주 포지션만
   *  암묵적 숙련(1) — 전환 이력은 convertPlayerRole이 posFam에 기록하므로 순서가 중요하다.
   */
  function posFamOf(player, pos) {
    if (!player || !pos || player.type === "pitcher") return 1;
    if (Array.isArray(player.subPos) && player.subPos.includes(pos)) return 1;
    const v = Number(player.posFam && player.posFam[pos]);
    if (Number.isFinite(v)) return clamp(v, 0.15, 1);
    return pos === player.pos ? 1 : 0.15;
  }

  /** [요청] 미숙련 포지션 선발 출전 1경기당 숙련도 +1.5%p — simulateMatch 종료 시 호출(풀출전 ~2.5개월 숙련) */
  function applyPositionFamGrowth(plan) {
    (plan.lineup || []).forEach((item) => {
      if (!item.player || item.player.type === "pitcher" || item.fieldPos === "DH") return;
      if (posFamOf(item.player, item.fieldPos) >= 1) return;
      item.player.posFam = item.player.posFam || {};
      item.player.posFam[item.fieldPos] = Math.round(clamp((Number(item.player.posFam[item.fieldPos]) || 0.15) + 0.015, 0.15, 1) * 1000) / 1000;
    });
  }

  function createBatterBox(player, fieldPos, batOrder) {
    return {
      playerId: player.id,
      name: player.name,
      pos: fieldPos,
      role: "batter",
      batOrder,
      adaptMul: lgAdaptMul(player, "batter"),
      pa: 0,
      ab: 0,
      h: 0,
      d: 0,
      t: 0,
      hr: 0,
      rbi: 0,
      r: 0,
      bb: 0,
      ibb: 0,
      hbp: 0,
      sf: 0,
      sh: 0,
      k: 0,
      sb: 0,
      cs: 0,
      sb2: 0,
      sb3: 0,
      ds: 0,
      pb: 0,
      e: 0,
      po: 0,
      a: 0,
      csDef: 0,
      sbAllowed: 0,
      gidp: 0,
      hnr: 0,
      sq: 0,
      defInnGame: 0,
      playerRef: player
    };
  }

  function createPitcherBox(player, isStarter) {
    // 최후 방어선: 투수 풀이 완전히 빈 구단이라도 경기가 편성되게 한다(크래시로 세이브가 멈추는 것보다 낫다)
    const stamina = (player && player.st && player.st.stamina) || 50;
    if (!player) {
      player = { id: "__emergency_pitcher__", name: "(긴급 등판)", pos: "RP", type: "pitcher", st: { stamina, stuff: 45, velo: 45, control: 45 }, rec: {} };
    }
    // 선발 한계 투구 수: 체력 70 -> 90구, 체력 90 -> 99구 수준 / 불펜: 25~35구
    const pitchLimit = isStarter ? Math.round(58 + stamina * 0.45) : Math.round(18 + stamina * 0.18);
    return {
      playerId: player.id,
      name: player.name,
      pos: player.pos,
      role: "pitcher",
      isStarter,
      outs: 0,
      ip: "0.0",
      er: 0,
      rAllowed: 0,
      h: 0,
      hr: 0,
      bb: 0,
      ibb: 0,
      hbp: 0,
      wp: 0,
      bk: 0,
      pk: 0,
      k: 0,
      pitchCount: 0,
      pitchLimit,
      maxV: 0,
      decision: null, // 'W' | 'L' | 'SV' | 'HLD' | null
      bs: 0,
      qs: false,
      cg: false,
      sho: false,
      enteredInSaveSit: false,
      adaptMul: lgAdaptMul(player, "pitcher"),
      playerRef: player
    };
  }

  /**
   * 세이브 상황 판정 (공식 야구 규칙 기준)
   */
  function isSaveSituation(inning, lead, basesOccupiedCount) {
    if (inning < 7 || lead <= 0) return false;
    if (lead <= 3) return true;
    // 주자 + 타자 + 대기타자가 동점 주자가 되는 경우
    if (basesOccupiedCount + 2 >= lead) return true;
    return false;
  }

  /**
   * 투수 교체 판단 및 구원투수 선택
   */
  function maybeChangePitcher(defState, inning, half, scoreDiffForDef, outs, bases, wxFatMul, forceInjury = false) {
    const curP = defState.currentPitcherBox;
    if (!curP) return false;

    const effLimit = curP.pitchLimit / (wxFatMul || 1.0);
    const basesOccupied = (bases[0] ? 1 : 0) + (bases[1] ? 1 : 0) + (bases[2] ? 1 : 0);

    let shouldChange = forceInjury;
    if (!forceInjury && curP.isStarter) {
      // 완투 도전: 6이닝 이상을 2자책 이하로 막고 리드/동점이면 감독이 한계 투구 수를 늘려 맡긴다
      const cgPush = curP.er <= 2 && curP.outs >= 18 && scoreDiffForDef >= 0 && inning >= 7;
      const effMax = cgPush ? Math.round(effLimit * 1.35) : effLimit;
      // 9회 세이브 상황이고 전문 마무리가 대기 중이면 교체
      if (inning >= 9 && !cgPush && scoreDiffForDef >= 1 && scoreDiffForDef <= 3 && defState.closer && !defState.usedPitcherIds.has(defState.closer.id) && curP.pitchCount >= effLimit * 0.85) {
        shouldChange = true;
      } else if (curP.pitchCount >= effMax) {
        shouldChange = true;
      } else if (curP.er >= 5 && inning >= 4) {
        shouldChange = true;
      } else if (inning >= 7 && curP.pitchCount >= effLimit * 0.82 && basesOccupied >= 2 && Math.abs(scoreDiffForDef) <= 3) {
        shouldChange = true;
      }
    } else if (!forceInjury) {
      // 구원투수 교체 조건
      // [요청] 롱릴리프 지정 투수는 더 긴 이닝 소화(자동·그 외는 기존과 동일한 5아웃 기준 — 밸런스 무이동)
      const stintOuts = curP.playerRef && curP.playerRef.bullpenRole === "LONG" ? 8 : 5;
      if (curP.pitchCount >= effLimit || curP.outs >= stintOuts) {
        shouldChange = true;
      } else if (inning >= 9 && scoreDiffForDef >= 1 && scoreDiffForDef <= 3 && defState.closer && curP.playerId !== defState.closer.id && !defState.usedPitcherIds.has(defState.closer.id) && outs === 0) {
        shouldChange = true;
      }
    }

    if (!shouldChange) return false;

    // 등판 가능한 불펜 후보 탐색
    let nextPitcher = null;
    const saveSit = isSaveSituation(inning, scoreDiffForDef, basesOccupied);

    if (inning >= 9 && saveSit && defState.closer && !defState.usedPitcherIds.has(defState.closer.id)) {
      nextPitcher = defState.closer;
    } else if (inning >= 7 && Math.abs(scoreDiffForDef) <= 3) {
      nextPitcher = defState.setupMen.find((p) => !defState.usedPitcherIds.has(p.id)) ||
                    defState.middleRelievers.find((p) => !defState.usedPitcherIds.has(p.id)) ||
                    (defState.closer && !defState.usedPitcherIds.has(defState.closer.id) ? defState.closer : null);
    } else {
      // [요청] 불펜 역할 반영 — 접전 아닌 중간 이닝은 롱릴리프 우선, 대차(±5점) 상황은 패전조 우선.
      //  지정 전에는 두 번째 find 가 전원 통과 → 기존 단순 순서와 동일(밸런스 무이동).
      const blowout = Math.abs(scoreDiffForDef) >= 5;
      nextPitcher = defState.middleRelievers.find((p) => !defState.usedPitcherIds.has(p.id) && p.bullpenRole === (blowout ? "MOP_UP" : "LONG")) ||
                    defState.middleRelievers.find((p) => !defState.usedPitcherIds.has(p.id) && (blowout || p.bullpenRole !== "MOP_UP")) ||
                    defState.middleRelievers.find((p) => !defState.usedPitcherIds.has(p.id)) ||
                    defState.setupMen.find((p) => !defState.usedPitcherIds.has(p.id));
    }

    if (!nextPitcher) return false;

    // 이전 투수가 세이브 상황에서 등판해 리드를 지킨 채 내려가면 홀드 후보 등록
    if (!curP.isStarter && curP.enteredInSaveSit && curP.outs >= 1 && scoreDiffForDef > 0) {
      defState.holdCandidates.push(curP);
    }

    defState.usedPitcherIds.add(nextPitcher.id);
    const newBox = createPitcherBox(nextPitcher, false);
    newBox.fieldPenalty = defState.fieldPenalty || 0; // [요청] 교체 투수도 같은 팀 수비 페널티 승계
    newBox.teamDefense = defState.teamDefense || 65;
    newBox.enteredInSaveSit = saveSit;
    defState.pitcherBoxes.push(newBox);
    defState.currentPitcherBox = newBox;
    return true;
  }

  /**
   * v16.8 공식 기반 단일 타석(PA) 결과 판정
   * @returns {{ outcome: string, pitchesUsed: number, topVelo: number }}
   * outcome: 'BB' | 'HBP' | 'K' | 'HR' | '3B' | '2B' | '1B' | 'GIDP' | 'E' | 'SF' | 'OUT'
   */
  function resolvePlateAppearance(batter, pitcherBox, park, weather, bases, outs, staffBonus, rng) {
    const pitcher = pitcherBox.playerRef;
    const pSt = pitcher.st || {};
    const bSt = batter.st || {};

    // v16.8 투구 수 누적에 따른 체력 저하(af): 한계 투구 수의 60% 이후부터 구위·제구·구속 감소
    const limit = pitcherBox.pitchLimit || 80;
    const overRatio = Math.max(0, pitcherBox.pitchCount - limit * 0.65) / Math.max(1, limit * 0.8);
    const staminaFactor = clamp(1 - overRatio * 0.20 - (pitcher.fatigue || 0) * 0.0012, 0.78, 1.0);

    // 좌우 투타 상성 및 스위치히터('S') 보정 (v16.8 계승)
    const pHand = pitcher.throws || "R";
    const bHand = batter.bats === "S" ? (pHand === "R" ? "L" : "R") : (batter.bats || "R");
    const switchPenalty = batter.bats === "S" && bHand !== (batter.throws || "R") ? -2.5 : 0;
    const platoonBonus = pHand !== bHand ? 2.0 : -1.5;

    // [수정] 컨디션(p.cond) 소생 — 출전 선수의 당일 컨디션(0.72~1.15, 기본 1.0)을 투·타 유효 능력치에 반영.
    //  (기존엔 시설·이벤트가 수치를 바꿔도 경기 판정에서 아무 곳도 읽지 않는 죽은 필드였다)
    const pCond = clamp(Number(pitcher.cond == null ? 1 : pitcher.cond), 0.72, 1.15);
    const bCond = clamp(Number(batter.cond == null ? 1 : batter.cond), 0.72, 1.15);

    // 투수 유효 능력치 ([C4] 신인 투수 적응 페널티 반영)
    const pAdapt = pitcherBox.adaptMul || 1;
    const ctrl = ((pSt.control || 50) * staminaFactor + (weather.ctrl || 0)) * pAdapt * pCond;
    const stuff = (pSt.stuff || 50) * staminaFactor * (staffBonus.pitBonus || 1.0) * pAdapt * pCond;
    const velo = (pSt.velo || 50) * staminaFactor * pAdapt * pCond;
    const mov = (pSt.movement || 50) * staminaFactor * pAdapt * pCond;
    const pitches = pitcher.pitches && pitcher.pitches.length ? pitcher.pitches : [{ k: "FF", m: 55 }];
    const pAvg = pitches.reduce((acc, x) => acc + (x.m || 50), 0) / pitches.length;

    // 타자 유효 능력치 ([C4] 신인 타자 적응 페널티 반영)
    const bAdapt = batter.adaptMul || 1;
    const con = ((bSt.contact || 50) + platoonBonus + switchPenalty) * (staffBonus.hitBonus || 1.0) * bAdapt * bCond;
    const pow = ((bSt.power || 50) + platoonBonus * 0.8 + switchPenalty) * (staffBonus.hitBonus || 1.0) * bAdapt * bCond;
    const eye = ((bSt.eye || 50) + platoonBonus * 0.5) * bAdapt * bCond;
    const spd = bSt.speed || 50;

    // 이번 타석 소요 투구 수 (3~6구) 및 최고 구속
    const pitchesUsed = 3 + Math.floor(rng() * 4);
    const topVelo = Math.max(98, Math.round(kmh(velo) - (1 - staminaFactor) * 9 + (rng() * 3 - 1)));

    // 1. 사사구(BB) 판정
    const bbProb = clamp(0.082 + (eye - ctrl) * 0.0018, 0.025, 0.220);
    if (rng() < bbProb) {
      return { outcome: "BB", pitchesUsed: Math.max(4, pitchesUsed), topVelo };
    }

    // 1-B. 사구(HBP) 판정 — 제구가 나쁠수록 잦다. 타수 미산입·볼넷과 같은 진루
    const hbpProb = clamp(0.0125 + (65 - ctrl) * 0.00016, 0.004, 0.026);
    if (rng() < hbpProb) {
      return { outcome: "HBP", pitchesUsed: Math.max(1, pitchesUsed - 1), topVelo };
    }

    // 2. 삼진(K) 판정
    const pitStrikeDom = stuff * 0.38 + velo * 0.26 + pAvg * 0.22 + mov * 0.14;
    const batWhiffRes = con * 0.65 + eye * 0.35;
    const kProb = clamp(0.209 + (pitStrikeDom - batWhiffRes) * 0.0023, 0.065, 0.400);
    if (rng() < kProb) {
      return { outcome: "K", pitchesUsed: Math.max(3, pitchesUsed), topVelo };
    }

    // 3. 인플레이 타구 안타 판정 (BB/K 이후 인플레이 타구 기준, 파크팩터 hit 반영 -> 리그 평균 타율 .270 내외)
    //  [요청] 수비측 미숙련 수비 페널티(fieldPenalty)만큼 상대 안타 확률 상승
    const pitSuppress = ctrl * 0.35 + stuff * 0.35 + mov * 0.30;
    const hitProb = clamp(
      (0.312 + (con - pitSuppress) * 0.0031 + (70 - (pitcherBox.teamDefense || 70)) * 0.0006) *
        (park.hit || 1.0) * (1 + (pitcherBox.fieldPenalty || 0)),
      0.190,
      0.450
    );

    if (rng() < hitProb) {
      // 안타 중 장타(홈런 / 3루타 / 2루타 / 단타) 분기
      const hrProb = clamp(
        (0.060 + (pow - (stuff * 0.55 + ctrl * 0.45)) * 0.0050) * (park.hr || 1.0) * (weather.hr || 1.0),
        0.008,
        0.292
      );
      const xbhProb = clamp(
        (0.206 + (pow * 0.6 + spd * 0.4 - pitSuppress) * 0.0022) * (park.xbh || 1.0),
        0.105,
        0.350
      );

      const r = rng();
      if (r < hrProb) {
        return { outcome: "HR", pitchesUsed, topVelo };
      }
      if (r < hrProb + xbhProb) {
        // v16.8 3루타 분기: 주력과 구장 xbh에 비례
        const tripleChance = clamp(0.06 + Math.max(0, spd - 62) * 0.0055 * (park.xbh || 1.0), 0.03, 0.24);
        return { outcome: rng() < tripleChance ? "3B" : "2B", pitchesUsed, topVelo };
      }
      return { outcome: "1B", pitchesUsed, topVelo };
    }

    // 4. 범타: 실책(E) 판정 후, 1루 주자 있고 2아웃 미만일 때 병살타(GIDP) 판정
    // 실책 확률 — 팀 수비가 낮을수록 높다 (평균 ~0.6개/팀경기)
    const errorProb = clamp(0.032 + (70 - (pitcherBox.teamDefense || 70)) * 0.0007, 0.006, 0.080);
    if (rng() < errorProb) {
      return { outcome: "E", pitchesUsed, topVelo };
    }
    if (bases[0] && outs < 2) {
      const gidpProb = clamp(0.115 + (mov - spd) * 0.0018, 0.045, 0.220);
      if (rng() < gidpProb) {
        return { outcome: "GIDP", pitchesUsed, topVelo };
      }
    }

    // 희생플라이(SF) — 3루 주자·2아웃 미만의 범타 일부. 나머지 생산적 범타 득점률과 합쳐 기존 수준 유지
    if (bases[2] && outs < 2 && rng() < 0.12) {
      return { outcome: "SF", pitchesUsed, topVelo };
    }
    return { outcome: "OUT", pitchesUsed, topVelo };
  }

  /**
   * 1경기 즉시 시뮬레이션 함수
   * @param {Object} homeTeam - Step 1-1 Team 인스턴스
   * @param {Object} awayTeam - Step 1-1 Team 인스턴스
   * @param {Object} options - { park, weather, rng, updateSeasonRecord = true, isPostseason = false, maxInnings }
   */
  function simulateMatch(homeTeam, awayTeam, options = {}) {
    const rng = options.rng || Math.random;
    const updateSeasonRecord = options.updateSeasonRecord !== false;

    const park = options.park || homeTeam.park || { name: "기본구장", hr: 1.0, xbh: 1.0, hit: 1.0, dome: false };
    const weatherKey = park.dome
      ? "dome"
      : typeof options.weather === "string"
        ? options.weather
        : options.weather && options.weather.k
          ? options.weather.k
          : rng() < 0.60
            ? "clear"
            : ["hot", "cold", "tail", "head", "rain"][Math.floor(rng() * 5)];
    const weather =
      (typeof options.weather === "object" && options.weather && options.weather.hr != null)
        ? options.weather
        : WEATHER_PRESETS[weatherKey] || WEATHER_PRESETS.clear;

    // 양 팀 라인업 및 투수진 구성 — joinDate 게이트용 현재 날짜(options.currentDate 우선, 전역 컨텍스트 폴백)
    const todayISO = String(
      options.currentDate || (KBO_GM && KBO_GM.context && KBO_GM.context.currentDate) || ""
    );
    const rcOpt = options.rosterControl !== undefined
      ? options.rosterControl
      : (options.context && options.context.rosterControl !== undefined ? options.context.rosterControl : null);
    const homePlan = buildMatchLineup(homeTeam, todayISO, rcOpt);
    const awayPlan = buildMatchLineup(awayTeam, todayISO, rcOpt);

    const createTeamMatchState = (team, plan, isHome = false) => {
      const batterBoxes = plan.lineup.map((item, idx) => createBatterBox(item.player, item.fieldPos, idx + 1));
      const starterBox = createPitcherBox(plan.starter, true);
      // [요청] 자기 팀 미숙련 수비 페널티 — 상대 타석 판정(수비측 투수박스)에서 소비
      starterBox.fieldPenalty = plan.fieldPenalty || 0;
      starterBox.teamDefense = plan.teamDefense || 65;
      const staff = team.coachingStaff || {};
      // [E-8 D] 감독 교체 효과: 교체 후 30경기 동안 팀 공격·투구 효율 +5% (승률 +0.038 상당)
      // [논문 반영 2026-11-03] 박지현 외(2017): 시즌 중 감독 교체는 그 시즌 성적 악화(β=−0.560).
      //   구 +5% 신임 감독 버프(E-8 D)를 시즌 중 혼란 −2%로 대체. 시즌 간 교체는 부여 없음(희생양 이론).
      const mgrBuff = team._managerShockGamesLeft > 0 ? 0.98 : 1.0;
      const homeHit = isHome ? HOME_FIELD_BONUS.hitMul : 1.0;
      const homePit = isHome ? HOME_FIELD_BONUS.pitMul : 1.0;
      return {
        team,
        batterBoxes,
        benchBatters: (plan.bench || []).slice(),
        usedBenchIds: new Set(),
        retiredBatterBoxes: [],
        batIdx: 0,
        catcherDef: plan.catcherDef,
        teamDefense: plan.teamDefense || 65,
        fieldPenalty: plan.fieldPenalty || 0, // [요청] 미숙련 수비 페널티 — 교체 투수 박스에 승계용
        closer: plan.closer,
        setupMen: plan.setupMen,
        middleRelievers: plan.middleRelievers,
        tactics: managerTacticsOf(team),
        pitcherBoxes: [starterBox],
        currentPitcherBox: starterBox,
        usedPitcherIds: new Set([starterBox.playerId]), // 긴급 등판(plan.starter 없음)도 안전하게
        holdCandidates: [],
        staffBonus: {
          hitBonus:
            ((staff.hittingCoach && staff.hittingCoach.clutchBonus) || 1.0) *
            ((staff.manager && staff.manager.tacticsBonus) || 1.0) * // [수정] 감독 전술보정 소생 — 감독 스타일의 '전술 +n%'가 경기 효율에 실제 반영되게
            mgrBuff *
            (team.getCoachEffect ? team.getCoachEffect("benchMul") : 1.0) * // [C-3] 수석코치 전체 보너스 곱
            homeHit,
          pitBonus:
            ((staff.pitchingCoach && staff.pitchingCoach.tacticsBonus) || 1.0) *
            ((staff.manager && staff.manager.tacticsBonus) || 1.0) * // [수정] 감독 전술보정 소생
            mgrBuff *
            (team.getCoachEffect ? team.getCoachEffect("benchMul") : 1.0) * // [C-3] 수석코치 전체 보너스 곱
            homePit
        },
        score: 0,
        errors: 0,
        inningScores: []
      };
    };

    const home = createTeamMatchState(homeTeam, homePlan, true);
    const away = createTeamMatchState(awayTeam, awayPlan, false);
    // 경기 중 부상 교체 기록 — 박스스코어·UI 표시 및 회귀 검증용
    const inGameInjuries = [];

    // 벤치 교체 — 원래 타자의 박스는 기록 보존용으로 퇴장 목록에 남긴다
    const replaceBatter = (state, oldBox, player, kind) => {
      const idx = state.batterBoxes.indexOf(oldBox);
      if (idx < 0 || !player || state.usedBenchIds.has(player.id)) return oldBox;
      const newBox = createBatterBox(player, oldBox.pos, oldBox.batOrder);
      newBox.subIn = kind;
      oldBox.replaced = true;
      state.batterBoxes[idx] = newBox;
      state.retiredBatterBoxes.push(oldBox);
      state.usedBenchIds.add(player.id);
      recalcTeamDefense(state);
      return newBox;
    };
    const battingScore = (player, pitcherBox) => {
      const st = player.st || {};
      const pHand = (pitcherBox.playerRef && pitcherBox.playerRef.throws) || "R";
      const bHand = player.bats === "S" ? (pHand === "R" ? "L" : "R") : (player.bats || "R");
      return (st.contact || 50) * 0.5 + (st.power || 50) * 0.3 + (st.eye || 50) * 0.2 + (pHand !== bHand ? 5 : -3);
    };

    const recalcTeamDefense = (state) => {
      let sum = 0, weight = 0;
      state.batterBoxes.forEach((b) => {
        const w = DEFENSE_WEIGHTS[b.pos] || 0;
        if (!w || b.playerRef.type === "pitcher") return;
        sum += (b.playerRef.st.defense || 50) * w;
        weight += w;
      });
      state.teamDefense = weight ? sum / weight : 65;
      const catcher = state.batterBoxes.find((b) => b.pos === "C");
      state.catcherDef = catcher ? (catcher.playerRef.st.defense || 65) * posFamOf(catcher.playerRef, "C") : 65;
      state.fieldPenalty = Math.min(0.035, state.batterBoxes.reduce((s, b) => {
        if (b.playerRef.type === "pitcher" || b.pos === "DH") return s;
        return s + (1 - posFamOf(b.playerRef, b.pos)) * 0.018;
      }, 0));
      state.pitcherBoxes.forEach((p) => {
        p.teamDefense = state.teamDefense;
        p.fieldPenalty = state.fieldPenalty;
      });
    };

    // ── 개인 수비 기록 — 난수 스트림을 소비하지 않는 결정론적 가중 배정 ──
    let fieldingSeq = 0;
    const fieldingHash = (s) => {
      let h = 2166136261;
      for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return h >>> 0;
    };
    const fieldSalt = (tag, state) =>
      `${tag}:${++fieldingSeq}:${(state && state.team && state.team.id) || ""}`;
    const activeFielders = (state) =>
      state.batterBoxes.filter((b) => b && b.pos !== "DH" && b.playerRef && b.playerRef.type !== "pitcher");
    const pickFielderFrom = (boxes, weights, salt) => {
      if (!boxes.length) return null;
      const list = boxes.map((b) => ({ b, w: Math.max(0, Math.round((weights[b.pos] || 0) * 100)) }));
      const total = list.reduce((s, x) => s + x.w, 0);
      if (total <= 0) return boxes[0];
      let roll = fieldingHash(salt) % total;
      for (const x of list) {
        if (roll < x.w) return x.b;
        roll -= x.w;
      }
      return boxes[boxes.length - 1];
    };
    const pickFielder = (state, weights, salt) => pickFielderFrom(activeFielders(state), weights, salt);
    const catcherBoxOf = (state) =>
      state.batterBoxes.find((b) => b && b.pos === "C" && b.playerRef && b.playerRef.type !== "pitcher") || null;
    const ERROR_WEIGHTS = { C: 0.4, "1B": 0.6, "2B": 1.1, "3B": 1.2, SS: 1.5, LF: 0.8, CF: 0.8, RF: 0.8 };
    const OUTFIELD_WEIGHTS = { LF: 0.32, CF: 0.36, RF: 0.32 };
    const INFIELD_ASSIST_WEIGHTS = { SS: 0.32, "2B": 0.26, "3B": 0.22, "1B": 0.15, C: 0.05 };
    const ANY_FIELD_WEIGHTS = { C: 1, "1B": 1, "2B": 1, "3B": 1, SS: 1, LF: 1, CF: 1, RF: 1 };
    const chargeFieldingError = (state, salt) => {
      const f = pickFielder(state, ERROR_WEIGHTS, `E:${salt}`);
      if (f) f.e += 1;
    };
    const recordStrikeoutPutout = (state, salt) => {
      const c = catcherBoxOf(state) || pickFielder(state, ANY_FIELD_WEIGHTS, `K:${salt}`);
      if (c) c.po += 1;
    };
    const recordFlyPutout = (state, salt) => {
      const f = pickFielder(state, OUTFIELD_WEIGHTS, `F:${salt}`) || pickFielder(state, ANY_FIELD_WEIGHTS, `F2:${salt}`);
      if (f) f.po += 1;
    };
    const recordGroundOut = (state, salt) => {
      const fielders = activeFielders(state);
      const infielders = fielders.filter((b) => ["1B", "2B", "3B", "SS", "C"].includes(b.pos));
      const pool = infielders.length ? infielders : fielders;
      const firstBase = pool.find((b) => b.pos === "1B") || null;
      const assistantPool = pool.filter((b) => b !== firstBase);
      const assistant = pickFielderFrom(assistantPool, INFIELD_ASSIST_WEIGHTS, `GA:${salt}`);
      const putoutBox = firstBase || assistant || pool[0] || null;
      if (!putoutBox) return;
      if (assistant && assistant !== putoutBox) assistant.a += 1;
      putoutBox.po += 1;
    };
    const recordBuntOut = (state, salt) => {
      const fielders = activeFielders(state);
      const infielders = fielders.filter((b) => ["1B", "2B", "3B", "SS", "C"].includes(b.pos));
      const pool = infielders.length ? infielders : fielders;
      const putoutBox = pool.find((b) => b.pos === "1B") || pickFielderFrom(pool, ANY_FIELD_WEIGHTS, `SHB:${salt}`);
      if (!putoutBox) return;
      const assistant = pickFielderFrom(
        pool.filter((b) => b !== putoutBox),
        { "3B": 1, "2B": 0.8, SS: 0.8, C: 0.4, "1B": 0.2 },
        `SHA:${salt}`
      );
      if (assistant) assistant.a += 1;
      putoutBox.po += 1;
    };
    const recordDoublePlayPutouts = (state, count, salt) => {
      const fielders = activeFielders(state);
      if (!fielders.length || count <= 0) return;
      const middle = fielders.filter((b) => b.pos === "2B" || b.pos === "SS");
      const pivotPool = middle.length ? middle : fielders;
      const p1 = pickFielderFrom(pivotPool, { "2B": 1, SS: 1, "3B": 1, C: 1, "1B": 1, LF: 1, CF: 1, RF: 1 }, `DP1:${salt}`);
      if (!p1) return;
      p1.po += 1;
      const firstBase = fielders.find((b) => b.pos === "1B" && b !== p1) || null;
      const p2 = count >= 2 ? (firstBase || fielders.find((b) => b !== p1) || null) : null;
      if (p2) p2.po += 1;
      const assister =
        pivotPool.find((b) => b !== p1 && b !== p2) ||
        fielders.find((b) => b !== p1 && b !== p2) ||
        null;
      if (assister) assister.a += 1;
    };
    const recordStolenBaseAllowed = (state) => {
      const c = catcherBoxOf(state);
      if (c) c.sbAllowed += 1;
    };
    const recordCaughtStealing = (state, targetPos, salt) => {
      const c = catcherBoxOf(state);
      const fielders = activeFielders(state);
      let target = null;
      if (targetPos === "3B") {
        target = fielders.find((b) => b.pos === "3B") || pickFielderFrom(fielders.filter((b) => b.pos !== "C"), ANY_FIELD_WEIGHTS, `CS3:${salt}`);
      } else {
        const middle = fielders.filter((b) => b.pos === "2B" || b.pos === "SS");
        target = pickFielderFrom(middle, { "2B": 1, SS: 1 }, `CS2:${salt}`) ||
          pickFielderFrom(fielders.filter((b) => b.pos !== "C"), ANY_FIELD_WEIGHTS, `CSX:${salt}`);
      }
      if (c) c.csDef += 1;
      if (c && target && target !== c) c.a += 1;
      if (target) target.po += 1;
    };

    // 승리/패전 투수 추적용 리드 변경 기록
    let currentLeader = null; // 'home' | 'away' | null
    let pitcherOfRecord = {
      winCandidate: null,
      loseCandidate: null
    };

    /**
     * 득점 발생 시 주자 득점·투수 실점/자책점 및 승리·패전 책임투수 갱신
     */
    function scoreRunner(runnerObj, offSide, offState, defState, batterBox, creditRbi = true) {
      const prevDiff = offState.score - defState.score;
      offState.score += 1;
      offState.inningScores[offState.inningScores.length - 1] += 1;

      if (runnerObj && runnerObj.batterBox) {
        runnerObj.batterBox.r += 1;
      }
      if (creditRbi && batterBox) {
        batterBox.rbi += 1;
      }
      const respPitcher = (runnerObj && runnerObj.responsiblePitcherBox) || defState.currentPitcherBox;
      if (respPitcher) {
        respPitcher.rAllowed += 1;
        // 실책으로 출루·진루한 주자의 득점은 비자책 (실점에는 포함)
        if (!(runnerObj && runnerObj.unearned)) respPitcher.er += 1;
      }

      // 동점에서 앞서가는 결승점(Go-ahead run)이 나온 순간 책임 투수 기록
      const newDiff = offState.score - defState.score;
      if (prevDiff === 0 && newDiff === 1) {
        currentLeader = offSide;
        pitcherOfRecord.winCandidate = offState.currentPitcherBox;
        pitcherOfRecord.loseCandidate = respPitcher;
      }
      // 블론세이브 — 세이브 상황에 등판한 구원투수가 리드를 동점/역전으로 넘겨준 순간
      const curDefPitcher = defState.currentPitcherBox;
      if (
        prevDiff < 0 && newDiff >= 0 &&
        curDefPitcher && !curDefPitcher.isStarter && curDefPitcher.enteredInSaveSit && !curDefPitcher.bs
      ) {
        curDefPitcher.bs = 1;
      }
    }

    /**
     * 반이닝(Half-Inning) 진행
     */
    function playHalfInning(inning, isBottom) {
      const offSide = isBottom ? "home" : "away";
      const offState = isBottom ? home : away;
      const defState = isBottom ? away : home;

      // ── 대수비(DR): 8회 이후 리드 중이면 외야·1루의 수비를 한 자리 강화 ──
      if (inning >= 8 && defState.score > offState.score) {
        let best = null;
        defState.batterBoxes.forEach((box) => {
          if (!["LF", "CF", "RF", "1B"].includes(box.pos)) return;
          const curDef = (box.playerRef.st.defense || 50) * posFamOf(box.playerRef, box.pos);
          defState.benchBatters.forEach((p) => {
            if (defState.usedBenchIds.has(p.id)) return;
            const nextDef = (p.st.defense || 50) * posFamOf(p, box.pos);
            if (nextDef > curDef + 5 && (!best || nextDef - curDef > best.gain)) best = { box, p, gain: nextDef - curDef };
          });
        });
        if (best) {
          replaceBatter(defState, best.box, best.p, "DR");
          recalcTeamDefense(defState);
        }
      }

      // 실제 수비 라인업의 이닝만 누적 — 교체 전 선수는 이전 반 이닝까지만 가져간다
      defState.batterBoxes.forEach((b) => {
        if (b.pos !== "DH") b.defInnGame = (b.defInnGame || 0) + 1;
      });

      offState.inningScores.push(0);
      let outs = 0;
      // bases: [1루, 2루, 3루], 각 원소는 null 또는 { batterBox, responsiblePitcherBox }
      let bases = [null, null, null];

      // 가용 야수가 0명이면 공격을 구성할 수 없다 — 반이닝을 0점으로 닫고 진행(시뮬 중단 방지)
      if (!offState.batterBoxes.length) return;

      // 끝내기 득점 판정 — 비홈런 타구는 승리점이 들어온 순간 뒤 주자 득점을 멈춘다
      const walkOffNow = () => isBottom && inning >= 9 && home.score > away.score;

      while (outs < 3) {
        // 9회말 이후 홈팀이 리드 잡으면 즉시 끝내기(Walk-off) 종료
        if (isBottom && inning >= 9 && home.score > away.score) {
          break;
        }

        // 투수 교체 체크 + 경기 중 투수 부상 교체
        const defLead = defState.score - offState.score;
        let pitcherInjuredNow = false;
        const preInjuryPitcher = defState.currentPitcherBox;
        if (preInjuryPitcher && !preInjuryPitcher.replaced) {
          const pInjChance = inGameInjuryChance({ fatigue: preInjuryPitcher.playerRef.fatigue, isPitcher: true });
          const pInjSalt = fieldSalt(`PINJ:${inning}:${offState.batIdx}:${outs}`, defState);
          if (fieldingHash(pInjSalt) / 4294967296 < pInjChance) {
            const changed = maybeChangePitcher(defState, inning, isBottom ? "말" : "초", defLead, outs, bases, weather.fat, true);
            if (changed && defState.currentPitcherBox !== preInjuryPitcher) {
              const newBox = defState.currentPitcherBox;
              preInjuryPitcher.replaced = true;
              preInjuryPitcher.subOut = "INJ";
              newBox.subIn = "INJ";
              const gamesOut = 1 + (fieldingHash(fieldSalt("INJD", defState)) % 3);
              inGameInjuries.push({
                teamId: defState.team.id,
                teamName: defState.team.name,
                playerId: preInjuryPitcher.playerId,
                playerName: preInjuryPitcher.name,
                pos: preInjuryPitcher.pos || "P",
                isPitcher: true,
                inning,
                replacementId: newBox.playerId,
                replacementName: newBox.name,
                gamesOut
              });
              if (updateSeasonRecord) {
                preInjuryPitcher.playerRef.restGamesLeft = Math.max(preInjuryPitcher.playerRef.restGamesLeft || 0, gamesOut);
              }
              pitcherInjuredNow = true;
            }
          }
        }
        if (!pitcherInjuredNow) {
          maybeChangePitcher(defState, inning, isBottom ? "말" : "초", defLead, outs, bases, weather.fat);
        }

        const curPitcherBox = defState.currentPitcherBox;
        let curBatterBox = offState.batterBoxes[offState.batIdx % offState.batterBoxes.length];

        // ── 대주자(PR): 후반 동점·1점차 1루에서 느린 주자를 빠른 벤치 선수로 교체 ──
        if (inning >= offState.tactics.prInning && Math.abs(offState.score - defState.score) <= 1 && bases[0] && !bases[1] && !bases[2]) {
          const runnerBox = bases[0].batterBox;
          const runnerSpeed = (runnerBox.playerRef.st && runnerBox.playerRef.st.speed) || 50;
          if (runnerSpeed < 65) {
            const candidate = offState.benchBatters
              .filter((p) => !offState.usedBenchIds.has(p.id) && (p.st.speed || 50) >= runnerSpeed + 12 && (p.st.speed || 50) >= 72)
              .sort((a, b) => (b.st.speed || 50) - (a.st.speed || 50))[0];
            if (candidate) bases[0].batterBox = replaceBatter(offState, runnerBox, candidate, "PR");
          }
        }

        // ── 대타(PH): 후반 3점 이내에서 타격·좌우 상성이 확실히 좋은 벤치 타자로 교체 ──
        let batterSubbedThisPA = false;
        if (inning >= 7 && Math.abs(offState.score - defState.score) <= 3) {
          const curScore = battingScore(curBatterBox.playerRef, curPitcherBox);
          const candidate = offState.benchBatters
            .filter((p) => !offState.usedBenchIds.has(p.id))
            .map((p) => ({ p, score: battingScore(p, curPitcherBox) }))
            .sort((a, b) => b.score - a.score)[0];
          if (candidate && candidate.score > curScore + offState.tactics.phGain) {
            curBatterBox = replaceBatter(offState, curBatterBox, candidate.p, "PH");
            batterSubbedThisPA = true;
          }
        }

        // ── 경기 중 타자 부상 교체: 부상 시 같은 포지션의 벤치 선수로 교체하고 1~3경기 휴식 ──
        if (!batterSubbedThisPA) {
          const injChance = inGameInjuryChance({ fatigue: curBatterBox.playerRef.fatigue, isPitcher: false });
          const injSalt = fieldSalt(`INJ:${inning}:${offState.batIdx}:${outs}`, offState);
          if (fieldingHash(injSalt) / 4294967296 < injChance) {
            const candidate = offState.benchBatters
              .filter((p) => !offState.usedBenchIds.has(p.id) && !(p.injury && p.injury.active))
              .map((p) => ({ p, score: ((p.st && p.st.defense) || 50) * posFamOf(p, curBatterBox.pos) }))
              .sort((a, b) => b.score - a.score)[0];
            if (candidate) {
              const oldBox = curBatterBox;
              const newBox = replaceBatter(offState, oldBox, candidate.p, "INJ");
              if (newBox !== oldBox) {
                curBatterBox = newBox;
                oldBox.subOut = "INJ";
                const gamesOut = 1 + (fieldingHash(fieldSalt("INJD", offState)) % 3);
                inGameInjuries.push({
                  teamId: offState.team.id,
                  teamName: offState.team.name,
                  playerId: oldBox.playerId,
                  playerName: oldBox.name,
                  pos: oldBox.pos,
                  isPitcher: false,
                  inning,
                  replacementId: newBox.playerId,
                  replacementName: newBox.name,
                  gamesOut
                });
                if (updateSeasonRecord) {
                  oldBox.playerRef.restGamesLeft = Math.max(oldBox.playerRef.restGamesLeft || 0, gamesOut);
                }
              }
            }
          }
        }

        // ── 견제사(PK): 느린 1루 주자는 낮은 확률로 픽오프 — 타석은 계속된다 ──
        if (bases[0] && !bases[1]) {
          const runnerSpeed = (bases[0].batterBox.playerRef.st && bases[0].batterBox.playerRef.st.speed) || 50;
          // 기존 난수 스트림을 소비하지 않는 결정론 롤 — 경기 후반 부상·운영 난수 순서를 보존한다
          const pkSalt = fieldSalt(`PKR:${inning}:${offState.batIdx}:${outs}`, defState);
          if (fieldingHash(pkSalt) / 4294967296 < pickoffChance(runnerSpeed)) {
            bases[0] = null;
            outs += 1;
            curPitcherBox.outs += 1;
            curPitcherBox.pk += 1;
            recordGroundOut(defState, fieldSalt("PK", defState));
            if (outs >= 3) break;
          }
        }

        // ── 폭투(WP)·포일(PB)·보크(BK): 주자가 있을 때만, 전 주자 1루 진루 ──
        if (bases[0] || bases[1] || bases[2]) {
          const ctrl = (curPitcherBox.playerRef.st && curPitcherBox.playerRef.st.control) || 50;
          const wpProb = clamp(0.008 + (60 - ctrl) * 0.00015, 0.003, 0.018);
          const pbProb = clamp(0.0025 + (65 - defState.catcherDef) * 0.00012, 0.0008, 0.008);
          const bkProb = 0.0012;
          const roll = rng();
          const event = roll < bkProb ? "BK" : roll < bkProb + pbProb ? "PB" : roll < bkProb + pbProb + wpProb ? "WP" : null;
          if (event) {
            if (event !== "BK") curPitcherBox.pitchCount += 1; // 보크는 투구 수에 포함되지 않는다
            if (event === "BK") curPitcherBox.bk += 1;
            else if (event === "WP") curPitcherBox.wp += 1;
            else {
              const catcherBox = defState.batterBoxes.find((b) => b.pos === "C");
              if (catcherBox) catcherBox.pb += 1;
            }
            if (bases[2]) scoreRunner(bases[2], offSide, offState, defState, curBatterBox, false);
            bases = [null, bases[0], bases[1]];
            // 폭투·포일·보크가 끝내기 득점이면 현재 타석을 더 진행하지 않는다
            if (isBottom && inning >= 9 && home.score > away.score) break;
          }
        }

        // ── 희생번트(SH): 후반 ±1점·무아웃 1루에서 약한 타자만 선택 ──
        const buntScoreDiff = offState.score - defState.score;
        if (inning >= 7 && Math.abs(buntScoreDiff) <= 1 && outs === 0 && bases[0] && !bases[1] && !bases[2]) {
          const bSt = curBatterBox.playerRef.st || {};
          if (((bSt.contact || 50) < 75 || (bSt.power || 50) < 68) && rng() < clamp(0.22 * offState.tactics.buntMul, 0.05, 0.6)) {
            curBatterBox.pa += 1;
            curBatterBox.sh += 1;
            curPitcherBox.pitchCount += 2;
            curPitcherBox.outs += 1;
            outs += 1;
            recordBuntOut(defState, fieldSalt("SH", defState));
            bases = [null, bases[0], null];
            offState.batIdx += 1;
            continue;
          }
        }

        // ── 스퀴즈: 6회 이후 ±1점·3루 주자에서 약한 타자가 번트로 홈을 노린다 ──
        if (bases[2] && !bases[1] && outs < 2) {
          const bSt = curBatterBox.playerRef.st || {};
          const sqChance = squeezeChance({
            inning,
            outs,
            bases,
            scoreDiff: offState.score - defState.score,
            batterContact: bSt.contact,
            batterPower: bSt.power,
            buntMul: offState.tactics.buntMul
          });
          if (sqChance > 0) {
            const sqSalt = fieldSalt(`SQ:${inning}:${offState.batIdx}:${outs}`, defState);
            if (fieldingHash(sqSalt) / 4294967296 < sqChance) {
              curBatterBox.pa += 1;
              curBatterBox.sq += 1;
              curPitcherBox.pitchCount += 2;
              const sqSuccess = clamp(0.68 + ((Number(bSt.contact) || 50) - 50) * 0.004, 0.5, 0.9);
              if (fieldingHash(fieldSalt("SQR", defState)) / 4294967296 < sqSuccess) {
                // 성공: 3루 주자 득점, 타자는 1루 땅볼 아웃(희생번트), 1루 주자는 2루로
                curBatterBox.sh += 1;
                curPitcherBox.outs += 1;
                outs += 1;
                recordBuntOut(defState, fieldSalt("SQ", defState));
                scoreRunner(bases[2], offSide, offState, defState, curBatterBox, true);
                bases = [null, bases[0] || null, null];
              } else {
                // 실패: 3루 주자 홈에서 아웃, 타자는 필더초이스로 1루 생존
                curBatterBox.ab += 1;
                curPitcherBox.outs += 1;
                outs += 1;
                const catcher = catcherBoxOf(defState);
                if (catcher) catcher.po += 1;
                const sqRunner = { batterBox: curBatterBox, responsiblePitcherBox: curPitcherBox };
                bases = [sqRunner, bases[0] || null, null];
              }
              offState.batIdx += 1;
              if (isBottom && inning >= 9 && home.score > away.score) break;
              continue;
            }
          }
        }

        // ── 히트앤런: 1루 주자가 뛰는 가운데 타자가 공을 맞히는 작전 ──
        let hitAndRun = false;
        if (bases[0] && !bases[1] && !bases[2]) {
          const rSt = bases[0].batterBox.playerRef.st || {};
          const bSt = curBatterBox.playerRef.st || {};
          const hnrChance = hitAndRunChance({
            outs,
            bases,
            runnerSpeed: rSt.speed,
            batterContact: bSt.contact,
            stealMul: offState.tactics.stealMul
          });
          if (hnrChance > 0) {
            const hnrSalt = fieldSalt(`HNR:${inning}:${offState.batIdx}:${outs}`, defState);
            hitAndRun = fieldingHash(hnrSalt) / 4294967296 < hnrChance;
          }
        }
        if (hitAndRun) curBatterBox.hnr += 1;

        // ── 도루(Stolen Base) 시도 판정 (v16.8 공식) ──
        if (!hitAndRun && bases[0] && !bases[1]) {
          const runnerPlayer = bases[0].batterBox.playerRef;
          const rSpd = (runnerPlayer.st && runnerPlayer.st.speed) || 50;
          if (rSpd >= 62 && rng() < clamp((0.08 + (rSpd - 60) * 0.007) * offState.tactics.stealMul, 0.03, 0.4)) {
            // v16.8 2루 도루 성공률: 주력 50 -> 40%, 70 -> 65%, 90 -> 90%, 포수 어깨 보정 ±6%p
            // [C-3] 작전·주루코치(주루사 -3%)·배터리코치(도루저지 +3%) 반영 — 수비 측 효과만 곱한다
            const catAdj = (defState.catcherDef - 70) * 0.003;
            const leftyAdj = curPitcherBox.playerRef.throws === "L" ? -0.05 : 0;
            const coachStealMul =
              (defState.team && defState.team.getCoachEffect
                ? defState.team.getCoachEffect("stealErrorMul") / defState.team.getCoachEffect("csBoost")
                : 1.0);
            const sbSuccessProb = clamp(0.40 + (rSpd - 50) * 0.0125 - catAdj + leftyAdj, 0.25, 0.93) * coachStealMul;

            if (rng() < sbSuccessProb) {
              bases[0].batterBox.sb += 1;
              bases[0].batterBox.sb2 += 1;
              recordStolenBaseAllowed(defState);
              bases[1] = bases[0];
              bases[0] = null;
            } else {
              bases[0].batterBox.cs += 1;
              recordCaughtStealing(defState, "2B", fieldSalt("CS2B", defState));
              bases[0] = null;
              outs += 1;
              curPitcherBox.outs += 1;
              if (outs >= 3) break;
            }
          }
        } else if (bases[0] && bases[1] && !bases[2]) {
          // 더블스틸 — 1·2루에서 후행 주자 기준으로 판정, 실패 시 후행 주자만 아웃
          const trail = bases[0], lead = bases[1];
          const trailSpd = (trail.batterBox.playerRef.st && trail.batterBox.playerRef.st.speed) || 50;
          const leadSpd = (lead.batterBox.playerRef.st && lead.batterBox.playerRef.st.speed) || 50;
          if (trailSpd >= 65 && rng() < clamp((0.015 + (trailSpd - 65) * 0.002) * offState.tactics.stealMul, 0.005, 0.1)) {
            const catAdj = (defState.catcherDef - 70) * 0.003;
            const success = clamp(0.50 + (Math.min(trailSpd, leadSpd) - 60) * 0.008 - catAdj, 0.30, 0.88);
            if (rng() < success) {
              trail.batterBox.sb += 1;
              trail.batterBox.sb2 += 1;
              trail.batterBox.ds += 1;
              lead.batterBox.sb += 1;
              lead.batterBox.sb3 += 1;
              recordStolenBaseAllowed(defState);
              recordStolenBaseAllowed(defState);
              bases[1] = trail;
              bases[2] = lead;
              bases[0] = null;
            } else {
              trail.batterBox.cs += 1;
              recordCaughtStealing(defState, "2B", fieldSalt("CSDS", defState));
              bases[0] = null;
              outs += 1;
              curPitcherBox.outs += 1;
              if (outs >= 3) break;
            }
          }
        } else if (!bases[0] && bases[1] && !bases[2]) {
          // 3루 도루 — 2루 도루보다 시도·성공률을 낮춤
          const runner = bases[1];
          const rSpd = (runner.batterBox.playerRef.st && runner.batterBox.playerRef.st.speed) || 50;
          if (rSpd >= 68 && rng() < clamp((0.025 + (rSpd - 65) * 0.003) * offState.tactics.stealMul, 0.007, 0.16)) {
            const catAdj = (defState.catcherDef - 70) * 0.003;
            const success = clamp(0.45 + (rSpd - 60) * 0.009 - catAdj, 0.25, 0.88);
            if (rng() < success) {
              runner.batterBox.sb += 1;
              runner.batterBox.sb3 += 1;
              recordStolenBaseAllowed(defState);
              bases[2] = runner;
              bases[1] = null;
            } else {
              runner.batterBox.cs += 1;
              recordCaughtStealing(defState, "3B", fieldSalt("CS3B", defState));
              bases[1] = null;
              outs += 1;
              curPitcherBox.outs += 1;
              if (outs >= 3) break;
            }
          }
        }

        // ── 고의사구(IBB): 1루를 비워 강타자를 거르고 병살·포스아웃을 노린다 ──
        const nextBatterBox = offState.batterBoxes[(offState.batIdx + 1) % offState.batterBoxes.length];
        const ibbChance = nextBatterBox && nextBatterBox !== curBatterBox
          ? intentionalWalkChance({
              inning,
              outs,
              bases,
              scoreDiff: defState.score - offState.score,
              batterScore: battingScore(curBatterBox.playerRef, curPitcherBox),
              nextBatterScore: battingScore(nextBatterBox.playerRef, curPitcherBox)
            })
          : 0;

        // ── 타석(PA) 승부 판정 ──
        // 타석이 실제로 시작될 때만 타순을 진행 — 도루 실패로 3아웃이 나면 다음 이닝에도 같은 타자가 들어간다
        offState.batIdx += 1;
        // [R7] createBatterBox 가 계산한 적응 계수를 선수 객체에 노출한다 — resolvePlateAppearance 가
        //  선수 객체에서 batter.adaptMul 을 읽도록 되어 있어, 노출하지 않으면 타자 페널티가 작동하지 않았다(죽은 코드).
        curBatterBox.playerRef.adaptMul = curBatterBox.adaptMul;
        if (ibbChance > 0 && rng() < ibbChance) {
          // 자동 고의사구 — 볼넷과 동일한 공식 기록(타수·투구 수 미산입)
          curBatterBox.pa += 1;
          curBatterBox.bb += 1;
          curBatterBox.ibb += 1;
          curPitcherBox.bb += 1;
          curPitcherBox.ibb += 1;
          bases[0] = { batterBox: curBatterBox, responsiblePitcherBox: curPitcherBox };
          continue;
        }
        const paRes = resolvePlateAppearance(
          curBatterBox.playerRef,
          curPitcherBox,
          park,
          weather,
          bases,
          outs,
          { hitBonus: offState.staffBonus.hitBonus, pitBonus: defState.staffBonus.pitBonus },
          rng
        );

        curPitcherBox.pitchCount += paRes.pitchesUsed;
        if (paRes.topVelo > curPitcherBox.maxV) curPitcherBox.maxV = paRes.topVelo;
        curBatterBox.pa += 1;

        const runnerSelf = { batterBox: curBatterBox, responsiblePitcherBox: curPitcherBox };

        if (paRes.outcome === "BB") {
          curBatterBox.bb += 1;
          curPitcherBox.bb += 1;
          if (bases[0] && bases[1] && bases[2]) {
            scoreRunner(bases[2], offSide, offState, defState, curBatterBox, true);
          }
          if (bases[0] && bases[1]) bases[2] = bases[1];
          if (bases[0]) bases[1] = bases[0];
          bases[0] = runnerSelf;
        } else if (paRes.outcome === "HBP") {
          curBatterBox.hbp += 1;
          curPitcherBox.hbp += 1;
          if (bases[0] && bases[1] && bases[2]) {
            scoreRunner(bases[2], offSide, offState, defState, curBatterBox, true);
          }
          if (bases[0] && bases[1]) bases[2] = bases[1];
          if (bases[0]) bases[1] = bases[0];
          bases[0] = runnerSelf;
        } else if (paRes.outcome === "K") {
          curBatterBox.ab += 1;
          curBatterBox.k += 1;
          curPitcherBox.k += 1;
          curPitcherBox.outs += 1;
          outs += 1;
          recordStrikeoutPutout(defState, fieldSalt("K", defState));
          if (hitAndRun && bases[0] && outs < 3) {
            // 히트앤런 실패 — 주자가 2루에서 아웃
            bases[0].batterBox.cs += 1;
            recordCaughtStealing(defState, "2B", fieldSalt("CSHNR", defState));
            bases[0] = null;
            outs += 1;
            curPitcherBox.outs += 1;
          }
        } else if (paRes.outcome === "HR") {
          curBatterBox.ab += 1;
          curBatterBox.h += 1;
          curBatterBox.hr += 1;
          curPitcherBox.h += 1;
          curPitcherBox.hr += 1;

          if (bases[2]) scoreRunner(bases[2], offSide, offState, defState, curBatterBox, true);
          if (bases[1]) scoreRunner(bases[1], offSide, offState, defState, curBatterBox, true);
          if (bases[0]) scoreRunner(bases[0], offSide, offState, defState, curBatterBox, true);
          scoreRunner(runnerSelf, offSide, offState, defState, curBatterBox, true);
          bases = [null, null, null];
        } else if (paRes.outcome === "3B") {
          curBatterBox.ab += 1;
          curBatterBox.h += 1;
          curBatterBox.t += 1;
          curPitcherBox.h += 1;

          if (bases[2]) scoreRunner(bases[2], offSide, offState, defState, curBatterBox, true);
          if (!walkOffNow() && bases[1]) scoreRunner(bases[1], offSide, offState, defState, curBatterBox, true);
          if (!walkOffNow() && bases[0]) scoreRunner(bases[0], offSide, offState, defState, curBatterBox, true);
          bases = [null, null, runnerSelf];
        } else if (paRes.outcome === "2B") {
          curBatterBox.ab += 1;
          curBatterBox.h += 1;
          curBatterBox.d += 1;
          curPitcherBox.h += 1;

          if (bases[2]) scoreRunner(bases[2], offSide, offState, defState, curBatterBox, true);
          if (!walkOffNow() && bases[1]) scoreRunner(bases[1], offSide, offState, defState, curBatterBox, true);
          let nextB3 = null;
          if (!walkOffNow() && bases[0]) {
            const r1Spd = (bases[0].batterBox.playerRef.st && bases[0].batterBox.playerRef.st.speed) || 50;
            if (hitAndRun || rng() < clamp(0.35 + (r1Spd - 55) * 0.01, 0.20, 0.75)) {
              scoreRunner(bases[0], offSide, offState, defState, curBatterBox, true);
            } else {
              nextB3 = bases[0];
            }
          }
          bases = [null, runnerSelf, nextB3];
        } else if (paRes.outcome === "1B") {
          curBatterBox.ab += 1;
          curBatterBox.h += 1;
          curPitcherBox.h += 1;

          if (bases[2]) scoreRunner(bases[2], offSide, offState, defState, curBatterBox, true);
          let nextB3 = null;
          let nextB2 = null;
          if (!walkOffNow() && bases[1]) {
            const r2Spd = (bases[1].batterBox.playerRef.st && bases[1].batterBox.playerRef.st.speed) || 50;
            if (rng() < clamp(0.58 + (r2Spd - 55) * 0.008, 0.35, 0.85)) {
              scoreRunner(bases[1], offSide, offState, defState, curBatterBox, true);
            } else {
              nextB3 = bases[1];
            }
          }
          if (!walkOffNow() && bases[0]) {
            if (hitAndRun) nextB3 = bases[0];
            else if (!nextB3 && rng() < 0.22) nextB3 = bases[0];
            else nextB2 = bases[0];
          }
          bases = [runnerSelf, nextB2, nextB3];
        } else if (paRes.outcome === "GIDP") {
          curBatterBox.ab += 1;
          if (hitAndRun) {
            // 히트앤런: 병살 저지 — 타자만 1루에서 아웃, 주자는 2루 안착
            outs += 1;
            curPitcherBox.outs += 1;
            recordGroundOut(defState, fieldSalt("HNRG", defState));
            bases = [null, bases[0] || null, bases[2] || null];
          } else {
            curBatterBox.gidp += 1;
            const addedOuts = Math.min(3 - outs, 2);
            outs += addedOuts;
            curPitcherBox.outs += addedOuts;
            recordDoublePlayPutouts(defState, addedOuts, fieldSalt("DP", defState));
            if (outs < 3 && bases[2]) {
              // 노아웃 1·3루 병살타 시 3루 주자 득점(타점 없음)
              scoreRunner(bases[2], offSide, offState, defState, curBatterBox, false);
            }
            bases = [null, bases[1], null];
          }
        } else if (paRes.outcome === "E") {
          // 실책 출루 — 타수 1, 안타 아님. 주자·타자 모두 1루 진루, 이후 득점은 비자책
          curBatterBox.ab += 1;
          defState.errors = (defState.errors || 0) + 1;
          chargeFieldingError(defState, fieldSalt("E", defState));
          const errRunner = { batterBox: curBatterBox, responsiblePitcherBox: curPitcherBox, unearned: true };
          if (bases[0] && bases[1] && bases[2]) {
            bases[2].unearned = true;
            scoreRunner(bases[2], offSide, offState, defState, curBatterBox, false);
          }
          if (bases[0] && bases[1]) { bases[2] = bases[1]; bases[2].unearned = true; }
          if (bases[0]) { bases[1] = bases[0]; bases[1].unearned = true; }
          bases[0] = errRunner;
        } else if (paRes.outcome === "SF") {
          // 희생플라이 — 타수 미산입, 1아웃·타점·3루 주자 득점. 다른 주자는 제자리
          curBatterBox.sf += 1;
          outs += 1;
          curPitcherBox.outs += 1;
          recordFlyPutout(defState, fieldSalt("SF", defState));
          scoreRunner(bases[2], offSide, offState, defState, curBatterBox, true);
          bases[2] = null;
        } else {
          // 일반 범타(OUT) 및 내야 땅볼 3루 주자 홈인
          curBatterBox.ab += 1;
          outs += 1;
          curPitcherBox.outs += 1;
          const outSalt = fieldSalt("OUT", defState);
          const isGroundOut = fieldingHash(outSalt) % 100 >= 58;
          if (!isGroundOut) recordFlyPutout(defState, outSalt);
          else recordGroundOut(defState, outSalt);
          if (outs < 3 && bases[2] && rng() < 0.34) {
            scoreRunner(bases[2], offSide, offState, defState, curBatterBox, true);
            bases[2] = null;
          }
          if (outs < 3 && hitAndRun && bases[0] && !walkOffNow()) {
            if (isGroundOut) {
              // 히트앤런 땅볼: 주자는 2루 안착
              bases = [null, bases[0], bases[2] || null];
            } else {
              // 히트앤런 뜬공: 귀루 못한 1루 주자 아웃
              bases[0].batterBox.cs += 1;
              recordCaughtStealing(defState, "2B", fieldSalt("CSHNRF", defState));
              bases[0] = null;
              outs += 1;
              curPitcherBox.outs += 1;
            }
          } else {
            if (outs < 3 && !isGroundOut && !walkOffNow()) {
              bases = advanceRunnerOnFlyOut(bases, () => fieldingHash(fieldSalt("TU", defState)) / 4294967296);
            }
            if (outs < 3 && isGroundOut && !walkOffNow()) {
              bases = advanceRunnersOnGroundOut(bases, runnerSelf, rng).bases;
            }
          }
        }

        // 동점이 되면 기존 승리/패전 투수 후보 초기화
        if (home.score === away.score) {
          currentLeader = null;
          pitcherOfRecord.winCandidate = null;
          pitcherOfRecord.loseCandidate = null;
          // 블론세이브 발생 시 이전 홀드 후보 무효화
          defState.holdCandidates = [];
        }
      }
    }

    // ── 9이닝 + 연장 루프 ── [규약] 정규시즌 11회(무승부 가능) · 포스트시즌 15회
    const MAX_INNINGS =
      Number.isFinite(options.maxInnings) && options.maxInnings >= 9
        ? Math.floor(options.maxInnings)
        : options.isPostseason
          ? 15
          : 11;
    let totalInnings = 9;
    for (let inn = 1; inn <= MAX_INNINGS; inn++) {
      if (inn > 9 && home.score !== away.score) break;
      totalInnings = inn;

      // 초 공격 (원정팀)
      playHalfInning(inn, false);

      // 9회말 시작 전 이미 홈팀이 앞서 있으면 9회말 생략
      if (inn >= 9 && home.score > away.score) {
        break;
      }

      // 말 공격 (홈팀)
      playHalfInning(inn, true);
    }

    // ── 승/패/세이브/홀드 투수 최종 확정 ──
    let winPitcher = null;
    let losePitcher = null;
    let savePitcher = null;

    if (home.score !== away.score) {
      const winState = home.score > away.score ? home : away;
      const loseState = home.score > away.score ? away : home;

      let wCand = pitcherOfRecord.winCandidate;
      if (!wCand || !winState.pitcherBoxes.includes(wCand)) {
        wCand = winState.pitcherBoxes[winState.pitcherBoxes.length - 1];
      }
      // 선발 투수가 5이닝(15아웃) 미만 투구 시 가장 효과적인 구원투수에게 승리 부여 (야구 공식 규칙)
      if (wCand && wCand.isStarter && wCand.outs < 15 && winState.pitcherBoxes.length > 1) {
        const relievers = winState.pitcherBoxes.slice(1);
        relievers.sort((a, b) => (b.outs - b.er * 3) - (a.outs - a.er * 3));
        wCand = relievers[0];
      }
      winPitcher = wCand;
      if (winPitcher) winPitcher.decision = "W";

      losePitcher =
        pitcherOfRecord.loseCandidate && loseState.pitcherBoxes.includes(pitcherOfRecord.loseCandidate)
          ? pitcherOfRecord.loseCandidate
          : loseState.pitcherBoxes[loseState.pitcherBoxes.length - 1];
      if (losePitcher) losePitcher.decision = "L";

      // 세이브 판정: 승리팀 마지막 투수가 승리투수가 아니고, 세이브 상황 등판(또는 3이닝 소화) + 1아웃 이상
      const lastWinPitcher = winState.pitcherBoxes[winState.pitcherBoxes.length - 1];
      if (
        lastWinPitcher &&
        lastWinPitcher !== winPitcher &&
        lastWinPitcher.outs >= 1 &&
        (lastWinPitcher.enteredInSaveSit || lastWinPitcher.outs >= 9)
      ) {
        savePitcher = lastWinPitcher;
        savePitcher.decision = "SV";
      }

      // 홀드 부여
      winState.holdCandidates.forEach((hBox) => {
        if (hBox !== winPitcher && hBox !== savePitcher && !hBox.decision) {
          hBox.decision = "HLD";
        }
      });
    }

    // ── 출전 선수 Season Record (Player.rec) 및 구단 전적(Team.record) 누적 ──
    const finalizeTeamBoxes = (state) => {
      const runsAgainst = state === home ? away.score : home.score;
      const onlyOnePitcher = state.pitcherBoxes.length === 1;
      state.pitcherBoxes.forEach((pBox) => {
        pBox.ip = fmtIP(pBox.outs);
        pBox.qs = Boolean(pBox.isStarter && pBox.outs >= 18 && pBox.er <= 3);
        pBox.cg = Boolean(pBox.isStarter && onlyOnePitcher && pBox.outs >= 24);
        pBox.sho = Boolean(pBox.cg && runsAgainst === 0);
      });

      const allBatterBoxes = [...state.batterBoxes, ...state.retiredBatterBoxes];
      if (updateSeasonRecord) {
        // [T2 조각 1] 수비 이닝 추적 — 실제 수비 라인업에 있던 반 이닝만 포지션별로 누적.
        allBatterBoxes.forEach((b) => {
          if (!b || b.pos === "DH") return;
          const rec = b.playerRef.rec;
          if (!rec.fldInn) rec.fldInn = {};
          rec.fldInn[b.pos] = (rec.fldInn[b.pos] || 0) + (b.defInnGame || 0);
        });

        allBatterBoxes.forEach((b) => {
          const rec = b.playerRef.rec;
          rec.g = (rec.g || 0) + 1;
          rec.pa = (rec.pa || 0) + b.pa;
          rec.ab = (rec.ab || 0) + b.ab;
          rec.h = (rec.h || 0) + b.h;
          rec.d = (rec.d || 0) + b.d;
          rec.t = (rec.t || 0) + b.t;
          rec.hr = (rec.hr || 0) + b.hr;
          rec.bb = (rec.bb || 0) + b.bb;
          rec.hbp = (rec.hbp || 0) + b.hbp;
          rec.sf = (rec.sf || 0) + b.sf;
          rec.sh = (rec.sh || 0) + b.sh;
          rec.k = (rec.k || 0) + b.k;
          rec.rbi = (rec.rbi || 0) + b.rbi;
          rec.r = (rec.r || 0) + b.r;
          rec.sb = (rec.sb || 0) + b.sb;
          rec.sb2 = (rec.sb2 || 0) + b.sb2;
          rec.sb3 = (rec.sb3 || 0) + b.sb3;
          rec.ds = (rec.ds || 0) + b.ds;
          rec.cs = (rec.cs || 0) + b.cs;
          rec.pb = (rec.pb || 0) + b.pb;
          rec.e = (rec.e || 0) + (b.e || 0);
          rec.po = (rec.po || 0) + (b.po || 0);
          rec.a = (rec.a || 0) + (b.a || 0);
          rec.csDef = (rec.csDef || 0) + (b.csDef || 0);
          rec.sbAllowed = (rec.sbAllowed || 0) + (b.sbAllowed || 0);
          rec.gidp = (rec.gidp || 0) + b.gidp;
          // [요청 25] 야수 피로도 현실화: 연속 선발 출전 시 누적, 포수는 더 무겁게
          const batterFatigueGain = b.playerRef.pos === "C" ? 9 : 6;
          b.playerRef.fatigue = clamp((b.playerRef.fatigue || 0) + batterFatigueGain, 0, 100);
          // 감독·코치 판단: 피로 누적 임계치 도달 시 1~3경기 휴식 지시 (포수·34세+는 조기 휴식, 철인은 여유)
          const restTh =
            (b.playerRef.pos === "C" ? 72 : 78) +
            (b.playerRef.iron ? 10 : 0) -
            ((b.playerRef.age || 26) >= 34 ? 6 : 0);
          if (b.playerRef.fatigue >= restTh) {
            const wantRest = b.playerRef.fatigue >= 90 ? 3 : b.playerRef.fatigue >= 82 ? 2 : 1;
            b.playerRef.restGamesLeft = Math.max(b.playerRef.restGamesLeft || 0, wantRest);
          }
        });

        state.pitcherBoxes.forEach((p) => {
          if (p.pitchCount <= 0 && p.outs <= 0) return;
          const rec = p.playerRef.rec;
          rec.g = (rec.g || 0) + 1;
          if (p.isStarter) rec.gs = (rec.gs || 0) + 1;
          rec.ip = +((rec.ip || 0) + p.outs / 3).toFixed(4);
          rec.er = (rec.er || 0) + p.er;
          rec.k = (rec.k || 0) + p.k;
          rec.bb = (rec.bb || 0) + p.bb;
          rec.hbp = (rec.hbp || 0) + p.hbp;
          rec.wp = (rec.wp || 0) + p.wp;
          rec.bk = (rec.bk || 0) + p.bk;
          rec.h = (rec.h || 0) + p.h;
          rec.hr = (rec.hr || 0) + p.hr;
          if (p.maxV > (rec.maxV || 0)) rec.maxV = p.maxV;
          if (p.decision === "W") rec.w = (rec.w || 0) + 1;
          if (p.decision === "L") rec.l = (rec.l || 0) + 1;
          if (p.decision === "SV") rec.sv = (rec.sv || 0) + 1;
          if (p.decision === "HLD") rec.hld = (rec.hld || 0) + 1;
          rec.bs = (rec.bs || 0) + (p.bs || 0);
          if (p.qs) rec.qs = (rec.qs || 0) + 1;
          if (p.cg) rec.cg = (rec.cg || 0) + 1;
          if (p.sho) rec.sho = (rec.sho || 0) + 1;

          const fatGain = p.isStarter ? 50 : Math.max(10, Math.round(p.pitchCount * 0.75));
          p.playerRef.fatigue = clamp((p.playerRef.fatigue || 0) + fatGain, 0, 100);
          // 감독·코치 판단: 불펜 연투/피로 누적 시 1~2경기 휴식 지시 (선발은 5선발 로테이션 정렬이 관리)
          if (!p.isStarter) {
            const penTh = 52 + (p.playerRef.iron ? 10 : 0);
            if (p.playerRef.fatigue >= penTh) {
              const wantRest = p.playerRef.fatigue >= 68 ? 2 : 1;
              p.playerRef.restGamesLeft = Math.max(p.playerRef.restGamesLeft || 0, wantRest);
            }
          }
        });

        // 미출전 투수/야수 휴식 회복 (5선발 로테이션·불펜 순환 + 야수 벤치 휴식) 및 휴식 잔여 경기 차감
        const pitchedIds = new Set(state.pitcherBoxes.map((p) => p.playerId));
        const battedIds = new Set(allBatterBoxes.map((b) => b.playerId));
        (state.team.roster1G || []).forEach((plr) => {
          if (plr.type === "pitcher" && !pitchedIds.has(plr.id)) {
            plr.fatigue = clamp((plr.fatigue || 0) - 14, 0, 100);
            if ((plr.restGamesLeft || 0) > 0) plr.restGamesLeft = Math.max(0, plr.restGamesLeft - 1);
          } else if (plr.type === "batter" && !battedIds.has(plr.id)) {
            plr.fatigue = clamp((plr.fatigue || 0) - 22, 0, 100);
            if ((plr.restGamesLeft || 0) > 0) plr.restGamesLeft = Math.max(0, plr.restGamesLeft - 1);
          }
        });
      }

      // 순수 직렬화 가능한 BoxScore 배열 생성 (타자 + 투수 통합 배열 및 .batters / .pitchers 서브 프로퍼티 동시 제공)
      const cleanBatters = allBatterBoxes.map(({ playerRef, ...rest }) => rest);
      const cleanPitchers = state.pitcherBoxes.map(({ playerRef, ...rest }) => rest);
      const combined = [...cleanBatters, ...cleanPitchers];
      Object.defineProperty(combined, "batters", { value: cleanBatters, enumerable: false });
      Object.defineProperty(combined, "pitchers", { value: cleanPitchers, enumerable: false });
      return combined;
    };

    const homeBoxScore = finalizeTeamBoxes(home);
    const awayBoxScore = finalizeTeamBoxes(away);

    if (updateSeasonRecord) {
      homeTeam.record = homeTeam.record || { w: 0, l: 0, d: 0, rs: 0, ra: 0 };
      awayTeam.record = awayTeam.record || { w: 0, l: 0, d: 0, rs: 0, ra: 0 };
      homeTeam.record.rs += home.score;
      homeTeam.record.ra += away.score;
      awayTeam.record.rs += away.score;
      awayTeam.record.ra += home.score;

      if (home.score > away.score) {
        homeTeam.record.w += 1;
        awayTeam.record.l += 1;
      } else if (away.score > home.score) {
        awayTeam.record.w += 1;
        homeTeam.record.l += 1;
      } else {
        homeTeam.record.d += 1;
        awayTeam.record.d += 1;
      }
      if (KBO_GM && typeof KBO_GM.recordHeadToHeadResult === "function") {
        KBO_GM.recordHeadToHeadResult(homeTeam.record, awayTeam.id, home.score, away.score);
        KBO_GM.recordHeadToHeadResult(awayTeam.record, homeTeam.id, away.score, home.score);
      }
    }

    const formatDecisionPitcher = (pBox) =>
      pBox
        ? {
            playerId: pBox.playerId,
            name: pBox.name,
            ip: pBox.ip,
            er: pBox.er,
            k: pBox.k,
            bb: pBox.bb,
            pitchCount: pBox.pitchCount
          }
        : null;

    // [요청] 미숙련 포지션 선발 출전 — 경기 1회 소화로 숙련도 +1.5%p (풀출전 ~2.5개월 숙련)
    applyPositionFamGrowth(homePlan);
    applyPositionFamGrowth(awayPlan);

    return {
      homeTeamId: homeTeam.id,
      awayTeamId: awayTeam.id,
      homeScore: home.score,
      awayScore: away.score,
      homeErrors: home.errors || 0,
      awayErrors: away.errors || 0,
      innings: {
        total: totalInnings,
        away: away.inningScores,
        home: home.inningScores
      },
      park: park.name,
      weather: weather.n,
      winPitcher: formatDecisionPitcher(winPitcher),
      losePitcher: formatDecisionPitcher(losePitcher),
      savePitcher: formatDecisionPitcher(savePitcher),
      injuryExits: inGameInjuries,
      homeBoxScore,
      awayBoxScore
    };
  }

  return {
    WEATHER_PRESETS,
    buildMatchLineup,
    simulateMatch,
    advanceRunnersOnGroundOut,
    advanceRunnerOnFlyOut,
    pickoffChance,
    hitAndRunChance,
    squeezeChance,
    inGameInjuryChance,
    intentionalWalkChance,
    lgAdaptMul,
    posFamOf,
    applyPositionFamGrowth
  };
});

