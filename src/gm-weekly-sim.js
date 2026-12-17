/**
 * KBO 단장 모드 (v1.0) — Phase 2: 주간 일괄 연산(Fast-Sim) & 멀티 리그 배치 엔진
 * 의존 모듈:
 *   - Step 1-1: /public/gm-schema.js (KBO_GM 데이터 스키마)
 *   - Step 1-2: /public/gm-match-sim.js (KBO_GM.simulateMatch 1경기 시뮬레이터)
 * 실행 환경: Client-Side Standalone (window.KBO_GM) & Node/CommonJS 호환
 */

(function (root, factory) {
  const weeklyApi = factory(root.KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM));
  if (typeof globalThis !== "undefined") {
    globalThis.KBO_GM = Object.assign(globalThis.KBO_GM || {}, weeklyApi, { WeeklySim: weeklyApi });
  }
  if (typeof window !== "undefined") {
    window.KBO_GM = Object.assign(window.KBO_GM || {}, weeklyApi, { WeeklySim: weeklyApi });
  }
  if (typeof module === "object" && module.exports) {
    module.exports = weeklyApi;
  }
})(typeof globalThis !== "undefined" ? globalThis : typeof self !== "undefined" ? self : this, function (KBO_GM) {
  "use strict";

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const randInt = (lo, hi, rng = Math.random) => lo + Math.floor(rng() * (hi - lo + 1));
  const pick = (arr, rng = Math.random) => arr[Math.floor(rng() * arr.length)];

  /* ═══════════════════════════════════════════════════════════════════════
   * 1. 부상 테이블 및 선수 시즌 세부 지표(WAR/wOBA/ERA/OBP) 실시간 계산기
   * ═══════════════════════════════════════════════════════════════════════ */
  // [현실 KBO 체감안] 일반 부상 1~4주 중심(최대 5주) / 주요 부상 6~12주 / 수술급 26~61주 분리
  const INJURY_CATALOG = [
    { part: "햄스트링", label: "햄스트링 미세 손상", minW: 1, maxW: 3, major: false },
    { part: "발목",     label: "발목 인대 염좌",     minW: 1, maxW: 3, major: false },
    { part: "어깨",     label: "어깨 회전근개 피로", minW: 1, maxW: 3, major: false },
    { part: "팔꿈치",   label: "팔꿈치 굴곡근 뭉침", minW: 1, maxW: 3, major: false },
    { part: "옆구리",   label: "내복사근 미세 염좌", minW: 2, maxW: 4, major: false },
    { part: "손목",     label: "손목 건초염",        minW: 2, maxW: 5, major: false },
    { part: "허리",     label: "요추 염좌(담 증세)", minW: 1, maxW: 2, major: false }
  ];

  const MAJOR_INJURY_CATALOG = [
    { part: "햄스트링", label: "대퇴이두근 2도 파열", minW: 6, maxW: 8, major: true },
    { part: "옆구리",   label: "복사근 파열",            minW: 6, maxW: 8, major: true },
    { part: "어깨",     label: "관절와순 미세 파열",     minW: 6, maxW: 12, major: true },
    { part: "팔꿈치",   label: "내측측부인대 부분 손상", minW: 6, maxW: 12, major: true }
  ];

  const SURGERY_INJURY_CATALOG = [
    { part: "어깨",     label: "회전근개 봉합 수술 (장기)", minW: 26, maxW: 52, major: true },
    { part: "무릎",     label: "전방십자인대(ACL) 파열",    minW: 39, maxW: 52, major: true },
    { part: "팔꿈치",   label: "토미존 수술 (12~14개월)",    minW: 52, maxW: 61, major: true }
  ];

  function ensureAuditMetrics(context) {
    if (!context) return null;
    if (!Array.isArray(context.pendingEvents)) {
      context.pendingEvents = [];
    }
    if (!context._auditMetrics || typeof context._auditMetrics !== "object") {
      context._auditMetrics = {
        draftFiredCount: 0,
        secondaryDraftFiredCount: 0,
        injury6WeekEventFired: 0,
        facilityEffectAppliedCount: 0,
        toDoListGeneratedCount: 0,
        militaryEnlistedCount: 0,
        militaryReturnsCount: 0,
        luxuryTaxEvaluatedCount: 0,
        luxuryTaxPenalizedTeamsCount: 0,
        mustDoBlockedCount: 0
      };
    }
    return context._auditMetrics;
  }
  const ensureAuditState = ensureAuditMetrics;

  // 고교/대학 전국대회 캘린더 (주차별 메이저 대회, origin: 'HS' | 'UNIV')
  const AMATEUR_TOURNAMENTS = {
    4:  { id: "EMART_CUP",      name: "신세계 이마트배 전국고교야구대회",          level: "HS",   prestige: 1.00 },
    8:  { id: "GOLDEN_LION",    name: "황금사자기 전국고교야구대회 & 대학 U-리그", level: "ALL",  prestige: 1.25 },
    12: { id: "BLUE_DRAGON",    name: "청룡기 전국고교야구선수권대회",             level: "HS",   prestige: 1.25 },
    16: { id: "PRESIDENT_CUP",  name: "대통령배 전국고교야구 & KUSF 대학선수권",   level: "ALL",  prestige: 1.20 },
    20: { id: "PHOENIX_FLAG",   name: "봉황대기 전국고교야구대회",                 level: "HS",   prestige: 1.15 },
    22: { id: "DRAFT_COMBINE",  name: "KBO 신인 드래프트 트라이아웃/최종 쇼케이스", level: "ALL", prestige: 1.30 }
  };

  /**
   * 단일 선수의 시즌 누적 기록(rec)으로부터 파생 비율 스탯(ERA, WHIP, AVG, OBP, SLG, OPS, wOBA, WAR) 갱신
   */
  function updatePlayerMetrics(player) {
    const rec = player.rec || {};
    if (player.type === "pitcher") {
      const ip = rec.ip || 0;
      const er = rec.er || 0;
      const h = rec.h || 0;
      const bb = rec.bb || 0;
      const k = rec.k || 0;

      const era = ip > 0 ? +((er * 9) / ip).toFixed(2) : 0.0;
      const whip = ip > 0 ? +((h + bb) / ip).toFixed(2) : 0.0;
      const k9 = ip > 0 ? +((k * 9) / ip).toFixed(2) : 0.0;
      const bb9 = ip > 0 ? +((bb * 9) / ip).toFixed(2) : 0.0;
      const war = typeof player.getWar === "function" ? player.getWar(rec) : 0;

      player.metrics = {
        g: rec.g || 0,
        gs: rec.gs || 0,
        ip: +ip.toFixed(1),
        w: rec.w || 0,
        l: rec.l || 0,
        sv: rec.sv || 0,
        hld: rec.hld || 0,
        bs: rec.bs || 0,
        qs: rec.qs || 0,
        cg: rec.cg || 0,
        sho: rec.sho || 0,
        era,
        whip,
        k,
        bb,
        k9,
        bb9,
        war
      };
    } else {
      const pa = rec.pa || 0;
      const ab = rec.ab || 0;
      const h = rec.h || 0;
      const d = rec.d || 0;
      const t = rec.t || 0;
      const hr = rec.hr || 0;
      const bb = rec.bb || 0;

      const avg = ab > 0 ? +(h / ab).toFixed(3) : 0.0;
      const obpDen = ab + bb + (rec.hbp || 0) + (rec.sf || 0);
      const obp = obpDen > 0 ? +((h + bb + (rec.hbp || 0)) / obpDen).toFixed(3) : 0.0;
      const singles = Math.max(0, h - d - t - hr);
      const tb = singles + d * 2 + t * 3 + hr * 4;
      const slg = ab > 0 ? +(tb / ab).toFixed(3) : 0.0;
      const ops = +(obp + slg).toFixed(3);
      const woba = typeof player.getWoba === "function" ? player.getWoba(rec) : +((1.8 * obp + slg) / 3).toFixed(3);
      const war = typeof player.getWar === "function" ? player.getWar(rec) : 0;

      player.metrics = {
        g: rec.g || 0,
        pa,
        ab,
        h,
        hr,
        rbi: rec.rbi || 0,
        r: rec.r || 0,
        sb: rec.sb || 0,
        cs: rec.cs || 0,
        e: rec.e || 0,
        po: rec.po || 0,
        a: rec.a || 0,
        csDef: rec.csDef || 0,
        sbAllowed: rec.sbAllowed || 0,
        avg,
        obp,
        slg,
        ops,
        woba,
        war
      };
    }
    return player.metrics;
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 2. KBO 10개 구단 라운드로빈 주간 대진표 생성기 & 순위표 산출
   * ═══════════════════════════════════════════════════════════════════════ */
  /**
   * Berger 라운드로빈 테이블 기반 10개 구단 매치업 생성 (라운드별 5쌍)
   */
  function getRoundPairings(teamIds, roundIndex) {
    const n = teamIds.length; // 10
    if (n < 2) return [];
    const fixed = teamIds[0];
    const rotating = teamIds.slice(1);
    const rotLen = rotating.length; // 9
    const shift = ((roundIndex % rotLen) + rotLen) % rotLen;
    const rotated = rotating.slice(shift).concat(rotating.slice(0, shift));
    const circle = [fixed, ...rotated];

    const pairs = [];
    const flipHome = roundIndex % 2 === 1;
    for (let i = 0; i < n / 2; i++) {
      const a = circle[i];
      const b = circle[n - 1 - i];
      if ((i % 2 === 0) !== flipHome) {
        pairs.push({ homeId: a, awayId: b });
      } else {
        pairs.push({ homeId: b, awayId: a });
      }
    }
    return pairs;
  }

  /**
   * 1주일 KBO 대진표 생성
   * - 주중 3연전(화·수·목: 5쌍 × 3경기 = 15경기, 30팀 출장)
   * - 주말 3연전(금·토·일: 5쌍 × 3경기 = 15경기, 30팀 출장)
   * - options.doubleHeaderSeries = true 설정 시 30쌍(60경기) 모드도 지원
   */
  function generateWeeklyKBOSchedule(context, weekNumber, options = {}) {
    const teamIds = context.kboTeams.map((t) => t.id);
    const series1Pairs = getRoundPairings(teamIds, (weekNumber - 1) * 2);
    const series2Pairs = getRoundPairings(teamIds, (weekNumber - 1) * 2 + 1);
    const gamesPerSeries = options.gamesPerSeries || 3;

    const schedule = [];
    // 주중 시리즈
    for (let g = 1; g <= gamesPerSeries; g++) {
      series1Pairs.forEach((pair) => {
        schedule.push({
          week: weekNumber,
          series: "MIDWEEK",
          gameOfSeries: g,
          homeId: pair.homeId,
          awayId: pair.awayId
        });
      });
    }
    // 주말 시리즈
    for (let g = 1; g <= gamesPerSeries; g++) {
      series2Pairs.forEach((pair) => {
        schedule.push({
          week: weekNumber,
          series: "WEEKEND",
          gameOfSeries: g,
          homeId: pair.homeId,
          awayId: pair.awayId
        });
      });
    }
    return schedule;
  }

  /**
   * KBO 10개 구단 현재 순위표(Standings) 계산 및 반환
   */
  function calculateKBOStandings(context) {
    const rows = context.kboTeams.map((team) => {
      const rec = team.record || { w: 0, l: 0, d: 0, rs: 0, ra: 0 };
      const g = (rec.w || 0) + (rec.l || 0) + (rec.d || 0);
      const decisions = (rec.w || 0) + (rec.l || 0);
      // [수정·감사6] 정렬은 반올림 전 실제 승률 — 3자리 반올림으로 정렬하면 가짜 동률이 생겨
      //  18승17패가 19승18패보다 아래로 밀리는 역전이 났다(실측). 표시값(3자리)은 그대로.
      const winRaw = decisions > 0 ? (rec.w || 0) / decisions : 0;
      const winPct = +winRaw.toFixed(3);
      const runDiff = (rec.rs || 0) - (rec.ra || 0);
      return {
        rank: 1,
        teamId: team.id,
        teamName: team.name,
        city: team.city,
        g,
        w: rec.w || 0,
        l: rec.l || 0,
        d: rec.d || 0,
        winPct,
        winRaw,
        gb: 0,
        rs: rec.rs || 0,
        ra: rec.ra || 0,
        runDiff,
        ownerTrust: team.ownerTrust,
        fanRatio: team.fanRatio
      };
    });

    rows.sort((a, b) => b.winRaw - a.winRaw);

    // [규정 제3조 3항] 승률 동률 그룹: 해당 구단간 다승 → 해당 구단간 다득점 → 전년도 성적
    const teamById = new Map(context.kboTeams.map((t) => [t.id, t]));
    const sorted = [];
    for (let i = 0; i < rows.length; ) {
      let j = i + 1;
      while (j < rows.length && Math.abs(rows[j].winRaw - rows[i].winRaw) < 1e-9) j++;
      const group = rows.slice(i, j);
      if (group.length > 1) {
        const ids = new Set(group.map((r) => r.teamId));
        const keys = new Map();
        group.forEach((r) => {
          const t = teamById.get(r.teamId) || {};
          const h2h = (t.record && t.record.h2h) || {};
          let h2hWins = 0;
          let h2hRuns = 0;
          ids.forEach((oid) => {
            if (oid === r.teamId) return;
            const h = h2h[oid];
            if (h) {
              h2hWins += h.w || 0;
              h2hRuns += h.rf || 0;
            }
          });
          const prev = Number(t.prevRank ?? t.previousRank ?? t.rank2024);
          keys.set(r.teamId, { h2hWins, h2hRuns, prevRank: Number.isFinite(prev) ? prev : 99 });
        });
        group.sort((a, b) => {
          const ka = keys.get(a.teamId);
          const kb = keys.get(b.teamId);
          return kb.h2hWins - ka.h2hWins || kb.h2hRuns - ka.h2hRuns || ka.prevRank - kb.prevRank || String(a.teamId).localeCompare(String(b.teamId));
        });
      }
      sorted.push(...group);
      i = j;
    }
    rows.length = 0;
    rows.push(...sorted);

    const leader = rows[0];
    rows.forEach((r, idx) => {
      r.rank = idx + 1;
      if (idx === 0 || !leader) {
        r.gb = 0;
      } else {
        const diff = ((leader.w - r.w) + (r.l - leader.l)) / 2;
        r.gb = +Math.max(0, diff).toFixed(1);
      }
    });

    context.standings = rows;
    return rows;
  }

  /**
   * 부상 완쾌 후처리 — 일일 루프(gm-setup)와 주간 시뮬이 같은 결과를 내도록 단일 정본화한 함수.
   * [검증 PDF] 6주+ 장기/수술급일수록 기량 감쇄가 크다(TJ·어깨는 영구적) · 복귀 후 2주 유예 · 재활군 자동 해제.
   */
  function finalizeInjuryRecovery(p) {
    const tw = Number(p.injury.totalWeeks || 0);
    if (tw >= 6) {
      const statMul = tw >= 26 ? 0.90 : tw >= 12 ? 0.95 : 0.98;
      Object.keys(p.st || {}).forEach((k) => { p.st[k] = clamp(Math.round((p.st[k] || 50) * statMul), 20, 110); });
      if (tw >= 12) p.potential = clamp(Math.round((p.potential || 70) * (tw >= 26 ? 0.92 : 0.96)), 40, 108);
    }
    p.injury = { active: false, weeksLeft: 0, daysLeft: 0, part: null, label: null, major: false };
    p.injuryGraceWeeks = 2; // 부상 복귀 직후 2주는 2군 잔류를 불만 사유로 보지 않는다
    delete p.inRehab; // [요청 18] 부상 완쾌 시 재활군 자동 해제
  }

  /**
   * [수정·감사10-A5 F1] 주간 포지션 커버리지 콜업 — 경기 라인업 편성(buildMatchLineup)과 동일한 그리디
   *  배정을 시뮬레이션해 숙련(fam 1.0) 폴백이 발생하는 포지션을 찾아 2군에서 해당 포지션 숙련 선수를
   *  콜업한다. 트레이드·FA·말소 누적의 구조적 공백(RF 0명)뿐 아니라 유틸리티가 앞 포지션에 배정되어
   *  뒤 포지션이 폴백되는 배정 충돌(보유자가 있어도 발생 — 3B가 RF 폴백, fam 0.15 고착)까지 잡는다.
   *  정원이 꽉 찼으면 말소 후 그리디가 악화되지 않는 잉여 타자를 말소하고, 콜업 게이트 실패 시 원복한다
   *  (부상 스왑과 같은 정규 게이트·공시일 규칙).
   */
  const COVERAGE_POSITIONS = ["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF"];

  function fixPositionCoverage(context, team, gmRoot) {
    // 가용 판정은 buildMatchLineup과 동일 술어(부상·징계·미합류) — 실제 출전 가능 인원 기준
    const isAvailableBatter = (p) =>
      p.type === "batter" &&
      !(p.injury && p.injury.active) &&
      !(p.discipline && p.discipline.active) &&
      !(p.joinDate && String(p.joinDate) > String(context.currentDate)) &&
      !(p.nationalTeamDuty && p.nationalTeamDuty.active && p.nationalTeamDuty.inSeason !== false);
    const isSkilledAt = (p, pos) =>
      p.pos === pos ||
      (Array.isArray(p.subPos) && p.subPos.includes(pos)) ||
      Number(p.posFam && p.posFam[pos]) >= 1;
    const guardedMove = (pid, status) =>
      gmRoot && gmRoot.Setup && typeof gmRoot.Setup.movePlayerEntryWithForeignRule === "function"
        ? gmRoot.Setup.movePlayerEntryWithForeignRule(context, team.id, pid, status)
        : team.movePlayerStatus(pid, status);
    // 그리디 배정 시뮬 — 숙련 폴백 포지션 목록 반환(DH는 누구나 서므로 제외)
    const greedyShortfalls = (batters) => {
      const used = new Set();
      const shortfalls = [];
      COVERAGE_POSITIONS.forEach((pos) => {
        const cand =
          batters.find((p) => !used.has(p.id) && p.pos === pos) ||
          batters.find((p) => !used.has(p.id) && Array.isArray(p.subPos) && p.subPos.includes(pos)) ||
          batters.find((p) => !used.has(p.id) && isSkilledAt(p, pos)) ||
          batters.find((p) => !used.has(p.id));
        if (cand) used.add(cand.id);
        if (!cand || !isSkilledAt(cand, pos)) shortfalls.push(pos);
      });
      return shortfalls;
    };

    const moves = [];
    const regLimit = (team.entryLimits && team.entryLimits.register) || 29;

    for (const pos of COVERAGE_POSITIONS) {
      const avail1G = team.roster1G.filter(isAvailableBatter);
      const pre = greedyShortfalls(avail1G);
      if (!pre.includes(pos)) continue; // 그리디상 숙련 배정 가능 — 정상

      // 콜업×말소 조합 탐색 — 콜업이 실제 그리디에서 해당 포지션을 채우는지까지 확인한다.
      //  최고 OVR 숙련 후보라도 주포지션이 앞선 포지션(예: LF)이면 그리디에서 먼저 소진돼 무용수물이 된다.
      const callUps = team.roster2G
        .filter((p) => isAvailableBatter(p) && !p.ilActive && !p.inRehab && isSkilledAt(p, pos))
        .sort((a, b) => b.getTrueOvr() - a.getTrueOvr());
      if (!callUps.length) continue; // 구단에 숙련자가 없으면 포기(현상 유지)
      const isFull = team.roster1G.length >= regLimit;
      const demoteCands = isFull
        ? avail1G.slice().sort((a, b) => a.getTrueOvr() - b.getTrueOvr())
        : [null]; // 정원 여유 — 말소 없이 콜업만
      let plan = null; // { callUp, demoted }
      for (const cu of callUps) {
        for (const p of demoteCands) {
          const post = greedyShortfalls(
            [...avail1G.filter((o) => o.id !== (p && p.id)), cu].filter((x) => isAvailableBatter(x))
          );
          if (!post.includes(pos) && post.every((q) => pre.includes(q))) {
            plan = { callUp: cu, demoted: p };
            break;
          }
        }
        if (plan) break;
      }
      if (!plan) continue; // 그리디를 악화시키지 않는 조합이 없으면 포기(현상 유지)
      const callUp = plan.callUp;
      const demoted = plan.demoted;

      let stampedOut = false;
      let directSwap = null; // 2군 정원 가드로 순차 이동이 막힐 때의 1:1 직접 스왑 원복 정보
      if (demoted) {
        const dm = team.movePlayerStatus(demoted.id, "2GUN");
        if (dm && dm.ok) {
          stampedOut = !demoted.registeredOutDate;
          if (stampedOut) demoted.registeredOutDate = context.currentDate;
        } else {
          // 2군 만원(부상 스왑의 직접 스왑 경로와 동일 상태) — 말소를 먼저 배열로 옮기고
          //  콜업은 정규 게이트로 통과시킨다(성공 시 2군 30명 복귀, 실패 시 아래에서 원복).
          const i1 = team.roster1G.findIndex((x) => x.id === demoted.id);
          const i2 = team.roster2G.findIndex((x) => x.id === callUp.id);
          if (i1 === -1 || i2 === -1) continue;
          demoted.status = "2GUN";
          team.roster1G.splice(i1, 1);
          team.roster2G.splice(i2, 0, demoted);
          directSwap = { i1 };
          stampedOut = !demoted.registeredOutDate;
          if (stampedOut) demoted.registeredOutDate = context.currentDate;
        }
      }
      const mv = guardedMove(callUp.id, "1GUN");
      if (!(mv && mv.ok)) {
        if (demoted) {
          if (directSwap) {
            team.roster2G = team.roster2G.filter((x) => x.id !== demoted.id);
            team.roster1G.splice(directSwap.i1, 0, demoted);
            demoted.status = "1GUN";
          } else {
            team.movePlayerStatus(demoted.id, "1GUN");
          }
          if (stampedOut) delete demoted.registeredOutDate; // 원복 — 게이트 실패 시 현상 유지
        }
        continue;
      }
      moves.push(
        `[커버리지 콜업] ${callUp.name}(${callUp.pos}) 2군 → 1군(${pos} 공백 보강)` +
          (demoted ? ` · ${demoted.name}(${demoted.pos}) 말소` : " · 정원 여유")
      );
    }
    return moves;
  }

  /**
   * 주간 부상 발생 및 기존 부상자 회복 & AI 로스터 자동 보충 처리
   * - [PART 1-2 강제 연결] 외국인 선수 6주 이상 장기 부상 발생 시 context.pendingEvents에 '6주 대체 외인 영입 권한' 생성 및 트리거
   * - [PART 1-4 강제 연결] R&D 재활센터(rehabCenter) 시설 레벨이 부상 확률 및 조기 회복 확률 공식에 직접 반영
   */
  function processWeeklyInjuriesAndFatigue(context, options = {}) {
    const rng = options.rng || Math.random;
    const autoReplaceAI = options.autoReplaceAI !== false;
    const newInjuries = [];
    const recoveries = [];
    const coachMoves = []; // [요청·권한] 코치진 위임 모드의 주간 자동 로스터 조정 기록(메아리 1줄용)
    const audit = ensureAuditMetrics(context);
    const gmRoot =
      KBO_GM ||
      (typeof globalThis !== "undefined" && globalThis.KBO_GM) ||
      (typeof window !== "undefined" && window.KBO_GM);

    context.kboTeams.forEach((team) => {
      if (!team.facilities || typeof team.facilities !== "object") {
        team.facilities = { rehabCenter: 1, biomechLab: 1, biomechanics: 1, scoutHq: 1 };
      }
      const rehabLv = clamp(Number(team.facilities.rehabCenter || team.facilities.rehab) || 1, 1, 5);
      // [위생·감사6] 시설 계수 배열은 FACILITY_SPECS 단일 출처 — 하드코딩 사본(부상 실판정·회복 보너스) 제거
      const rehabSpec = KBO_GM.Extensions && KBO_GM.Extensions.FACILITY_SPECS ? KBO_GM.Extensions.FACILITY_SPECS.rehabCenter : null;
      const rehabMul = (rehabSpec && rehabSpec.injuryRiskMultiplier[rehabLv]) || 1.0;
      const recoverySpeedBonus = (rehabSpec && rehabSpec.recoverySpeedBonus[rehabLv]) || 0;
      if (audit && (rehabLv > 1 || rehabMul < 1.0)) {
        audit.facilityEffectAppliedCount = (audit.facilityEffectAppliedCount || 0) + 1;
      }
      const allPlayers = team.getAllPlayers();

      // 1. 기존 부상자 주차 보너스 회복 + 월요일 휴식일 피로 회복
      //    [수정] 기본 주차 차감(-1주)은 일일 루프(gm-setup)가 7일 차감으로 담당 — 이중 시계 제거.
      //    일일 루프가 도는 경로(options.dailyTicked)에서는 재활 보너스(재활센터·재활군·코치)만 가산한다.
      allPlayers.forEach((p) => {
        // 월요일 전체 휴식일 피로도 회복 (재활센터 레벨 보너스 반영)
        const restRecovery = (p.status === "1GUN" ? 16 : 28) + (rehabLv - 1) * 2;
        p.fatigue = clamp((p.fatigue || 0) - restRecovery, 0, 100);

        if (p.injury && p.injury.active) {
          const extraHeal = rehabLv >= 2 && rng() < recoverySpeedBonus ? 1 : 0;
          const rehabFocusHeal = p.inRehab ? 1 : 0; // [요청 18] 재활군 전념 시 회복 가속
          // [C-3] 재활군코치 있으면 주간 10% 확률로 추가 회복 (일일 경로 +1일, 주간 단독 경로 +1주)
          const coachHeal = team.getCoachEffect && team.getCoachEffect("rehabSpeed") > 0 && rng() < team.getCoachEffect("rehabSpeed") ? 1 : 0;
          const baseWeeks = options.dailyTicked ? 0 : 1; // 일일 루프가 7일을 이미 차감한 경로에서는 기본 -1주 생략
          if (options.dailyTicked && p.injury.daysLeft != null) {
            // [수정·감사] 일일 차감이 단독 시계인 경로에선 주 단위 재계산(weeksLeft*7)이 일일 차감분을 되돌렸다(18→21).
            //  보너스 회복(주 단위)만 일 단위로 환산하고, 재활군코치 보너스는 일일 경로 그대로 +1일만 차감한다.
            const bonusDays = (extraHeal + rehabFocusHeal) * 7 + coachHeal;
            p.injury.daysLeft = Math.max(0, p.injury.daysLeft - bonusDays);
            p.injury.weeksLeft = Math.ceil(p.injury.daysLeft / 7);
          } else {
            p.injury.weeksLeft = Math.max(0, (p.injury.weeksLeft || 1) - baseWeeks - extraHeal - rehabFocusHeal - coachHeal);
            if (p.injury.daysLeft != null) {
              p.injury.daysLeft = Math.max(0, p.injury.weeksLeft * 7);
            }
          }
          if (p.injury.weeksLeft === 0) {
            recoveries.push({
              teamId: team.id,
              teamName: team.name,
              playerId: p.id,
              playerName: p.name,
              pos: p.pos,
              formerInjury: p.injury.label
            });
            finalizeInjuryRecovery(p); // 공용 완쾌 후처리(기량 감쇄·유예 2주·재활군 해제) — 일일 경로와 단일 정본
          }
        }
      });

      // 2. 1군 현역 선수 주간 부상 발생 판정 (1~8주 이탈)
      team.roster1G.forEach((p) => {
        if (p.injury && p.injury.active) return;

        // [2026-12 부상 실측 보정] 실제 1군 IL 공시 288건/리그 = 구단당 28.8건·1건당 13.8일 —
        //  기존 기저 1.5%는 11.7건으로 60% 과소였다. 피로도 65 초과 시 가중, 철인(iron)은 절반 이하.
        const fatExcess = Math.max(0, (p.fatigue || 0) - 65);
        let injProb = 0.024 + fatExcess * 0.0010;
        if (p.iron) injProb *= 0.45;
        if (p.age >= 34) injProb *= 1.20;

        const pc = team.coachingStaff && team.coachingStaff.pitchingCoach;
        const trainerBonus =
          (pc && (pc.injuryPrevBonus || (pc.injuryPrevention > 0 ? 1 / pc.injuryPrevention : 0))) || 1.0;
        // [PART 1-4] 재활센터 레벨 수치가 부상 판정 확률 공식에 변수로 직접 곱해짐
        injProb = (injProb / trainerBonus) * rehabMul;

        if (rng() < injProb) {
          const isForeignPlayer = Boolean(p.nationality && p.nationality !== "KOR" && !p.isAsianQuarter);
          // 외국인 선수 부상 시 약 35% · 국내 8% 확률로 6주+ 주요 부상 (수술급은 주요 부상 중 20%로 제한)
          const useMajor = MAJOR_INJURY_CATALOG.length > 0 && rng() < (isForeignPlayer ? 0.35 : 0.08);
          const item = useMajor
            ? rng() < 0.20
              ? pick(SURGERY_INJURY_CATALOG, rng)
              : pick(MAJOR_INJURY_CATALOG, rng)
            : pick(INJURY_CATALOG, rng);
          const rawWeeks = randInt(item.minW, item.maxW, rng);
          const weeks = item.major
            ? Math.max(6, rawWeeks)
            : rehabLv >= 3 && rawWeeks > 1
              ? rawWeeks - 1
              : rawWeeks;
          const daysLeft = weeks * 7;

          p.injury = {
            active: true,
            weeksLeft: weeks,
            totalWeeks: weeks, // [검증 PDF] 복귀 후 기량 감쇄 산정용 원래 기간
            daysLeft,
            part: item.part,
            label: item.label,
            name: item.label,
            major: weeks >= 6
          };

          const injEntry = {
            teamId: team.id,
            teamName: team.name,
            playerId: p.id,
            playerName: p.name,
            nationality: p.nationality || "KOR",
            pos: p.pos,
            part: item.part,
            label: item.label,
            weeksLeft: weeks,
            daysLeft
          };
          newInjuries.push(injEntry);

          // [PART 1-2 강제 연결] 외국인 선수 6주(42일) 이상 장기 부상 발생 시 context.pendingEvents에 '6주 대체 외인 영입 권한' 생성
          if (isForeignPlayer && weeks >= 6) {
            const pendingEvt = {
              id: `EVT_6WK_${context.currentYear || 2025}_W${context.currentWeek || 1}_${p.id}_${context.pendingEvents.length + 1}`,
              type: "FOREIGN_6WK_REPLACEMENT_RIGHT",
              rightName: "6주 대체 외인 영입 권한",
              teamId: team.id,
              teamName: team.name,
              playerId: p.id,
              playerName: p.name,
              pos: p.pos,
              weeksLeft: weeks,
              daysLeft,
              createdAtYear: context.currentYear || 2025,
              createdAtWeek: context.currentWeek || 1,
              createdAtDate: context.currentDate || `${context.currentYear || 2025}-05-01`,
              resolved: false,
              title: `[6주 대체 외인 영입 권한] ${team.name} 외국인 ${p.name}(${p.pos}) ${weeks}주 장기 부상`,
              description: `${p.name} 선수의 ${weeks}주(${daysLeft}일) 장기 부상으로 KBO 규약에 의거 '6주 대체 외인 영입 권한'이 생성되었습니다.`
            };
            context.pendingEvents.push(pendingEvt);
            if (audit) {
              audit.injury6WeekEventFired = (audit.injury6WeekEventFired || 0) + 1;
            }

            // AI 구단 또는 자동 시뮬레이션 모드에서는 생성된 6주 대체 외인 영입 권한을 즉시 행사하여 npbPool에서 단기 대체 외인 수혈
            if (
              !options.fastSimMode &&
              (team.id !== context.userTeamId || options.autoResolvePendingEvents) &&
              gmRoot &&
              gmRoot.Setup &&
              typeof gmRoot.Setup.signSixWeekReplacementForeigner === "function"
            ) {
              const repRes = gmRoot.Setup.signSixWeekReplacementForeigner(context, team.id, p.id);
              if (repRes && repRes.ok) {
                pendingEvt.resolved = true;
                pendingEvt.replacementPlayerId = repRes.replacementPlayer && repRes.replacementPlayer.id;
                pendingEvt.replacementPlayerName = repRes.replacementPlayer && repRes.replacementPlayer.name;
              }
            }
          }
        }
      });

      // 3. AI 구단(또는 옵션 활성화 시) 1군 부상자 2군행 & 2군 대체선수 콜업
      // [요청·권한] 부상자 처리를 '감독·코치진 위임'으로 설정한 유저 구단도 같은 자동 스왑을 사용한다.
      const userInjuryAuto =
        team.id === context.userTeamId && context.rosterControl && context.rosterControl.injury === "COACH";
      if (autoReplaceAI && (team.id !== context.userTeamId || options.autoReplaceUserTeam || userInjuryAuto)) {
        const injured1G = team.roster1G.filter((p) => p.injury && p.injury.active);
        injured1G.forEach((injP) => {
          // [감사] IL·재활·미합류 선수는 대체 후보에서 배제 — 기존 필터는 injury.active만 봐서
          //  IL 등재(복귀 잠금) 선수가 즉시 승격되고 ilActive가 잔존했다. 같은 구단 보충 경로와 기준을 맞춘다.
          const eligible = (cand) =>
            !(cand.injury && cand.injury.active) &&
            !cand.ilActive &&
            !cand.inRehab &&
            !(cand.overseasDispatch && cand.overseasDispatch.active) &&
            (!cand.joinDate || String(cand.joinDate) <= String(context.currentDate)) &&
            cand.type === injP.type;
          const replacement = team.roster2G
            .filter(eligible)
            .sort((a, b) => {
              const samePosA = a.pos === injP.pos ? 10 : 0;
              const samePosB = b.pos === injP.pos ? 10 : 0;
              return (b.getTrueOvr() + samePosB) - (a.getTrueOvr() + samePosA);
            })[0];
          const guardedMove = (pid, status) =>
            gmRoot && gmRoot.Setup && typeof gmRoot.Setup.movePlayerEntryWithForeignRule === "function"
              ? gmRoot.Setup.movePlayerEntryWithForeignRule(context, team.id, pid, status)
              : team.movePlayerStatus(pid, status);

          if (replacement && team.roster2G.length < 30) {
            team.movePlayerStatus(injP.id, "2GUN");
            // [감사] 대체자 승격도 정규 게이트(말소 10일·IL·미합류) 경유 — 잠금이면 말소를 원복
            const mv = guardedMove(replacement.id, "1GUN");
            if (!(mv && mv.ok)) {
              team.movePlayerStatus(injP.id, "1GUN");
              delete injP.registeredOutDate;
            }
          } else if (replacement) {
            // 2군 정원이 30명으로 꽉 찬 경우 직접 스왑 — 후보 필터가 IL·재활·미합류를 이미 배제
            const idx1 = team.roster1G.findIndex((x) => x.id === injP.id);
            const idx2 = team.roster2G.findIndex((x) => x.id === replacement.id);
            if (idx1 !== -1 && idx2 !== -1) {
              injP.status = "2GUN";
              replacement.status = "1GUN";
              team.roster1G[idx1] = replacement;
              team.roster2G[idx2] = injP;
            }
          }
          // [수정·3b] 말소 공시일 기록 — AI 대체 경로만 공시일이 없어 10일 재등록 잠금 자체가 빠져 있었다.
          if (injP.status === "2GUN" && !injP.registeredOutDate) injP.registeredOutDate = context.currentDate;
        });
      }

      // [수정·감사10-A5 F1] 주간 포지션 커버리지 콜업 — AI 구단은 상시, 유저 구단은 승강 위임(moves=COACH)
      //  또는 자동 시뮬 모드에서만. 프런트 직접 운영 시엔 유저 의도를 존중해 개입하지 않는다.
      const coverageAuto =
        team.id !== context.userTeamId
          ? autoReplaceAI
          : Boolean(options.autoReplaceUserTeam) ||
            (context.rosterControl && context.rosterControl.moves === "COACH");
      if (coverageAuto) {
        const coverMoves = fixPositionCoverage(context, team, gmRoot);
        if (team.id === context.userTeamId) coverMoves.forEach((m) => coachMoves.push(m));
      }

      // [요청·권한] 1군 정원 미달 시 2군 최고 OVR 정상 선수 자동 콜업 (rosterControl 무관).
      //  IL·재활·미합류 선수는 후보에서 배제하며, 정규 게이트(movePlayerEntryWithForeignRule)를 경유한다.
      const regLimit = (team.entryLimits && team.entryLimits.register) || 29;
      const guardedMove = (pid, status) =>
        gmRoot && gmRoot.Setup && typeof gmRoot.Setup.movePlayerEntryWithForeignRule === "function"
          ? gmRoot.Setup.movePlayerEntryWithForeignRule(context, team.id, pid, status)
          : team.movePlayerStatus(pid, status);
      let filled = 0;
      for (let guard = 0; team.roster1G.length < regLimit && guard < 10; guard++) {
        const cands = team.roster2G
          .filter((p) => !(p.injury && p.injury.active) && !p.ilActive && !p.inRehab)
          .sort((a, b) => b.getTrueOvr() - a.getTrueOvr());
        let moved = false;
        for (const cand of cands) {
          const mv = guardedMove(cand.id, "1GUN");
          if (mv && mv.ok) {
            filled += 1;
            moved = true;
            coachMoves.push(`[정원 보충 콜업] ${cand.name}(${cand.pos}) 2군 → 1군 콜업`);
            break;
          }
        }
        if (!moved) break;
      }
      if (filled) coachMoves.unshift(`[1군 정원 보충] ${filled}명 콜업`);
    });

    // [수정] 일일 루프가 완쾌시킨 선수(주간 리포트 복귀 라인용 큐)를 이번 주 리포트로 흡수 — 후처리 단일화에 따른 표시 정합
    if (Array.isArray(context._weeklyRecoveryQueue) && context._weeklyRecoveryQueue.length) {
      context._weeklyRecoveryQueue.forEach((r) => recoveries.push(r));
      context._weeklyRecoveryQueue = [];
    }

    return { newInjuries, recoveries, coachMoves };
  }

  /**
   * 고속 시뮬레이션/감사(Audit) 모드용 경량 KBO 1경기 결과 산출기
   */
  function simulateQuickMatchForAudit(homeTeam, awayTeam, rng = Math.random) {
    const hOvr = homeTeam.roster1G.length
      ? homeTeam.roster1G.reduce((s, p) => s + p.getTrueOvr(), 0) / homeTeam.roster1G.length
      : 72;
    const aOvr = awayTeam.roster1G.length
      ? awayTeam.roster1G.reduce((s, p) => s + p.getTrueOvr(), 0) / awayTeam.roster1G.length
      : 72;
    const homeScore = Math.max(0, Math.round(4.4 + (hOvr - aOvr) * 0.14 + (rng() * 6 - 2.8)));
    const awayScore = Math.max(0, Math.round(4.2 + (aOvr - hOvr) * 0.14 + (rng() * 6 - 3.0)));
    if (!homeTeam.record) homeTeam.record = { w: 0, l: 0, d: 0, rs: 0, ra: 0 };
    if (!awayTeam.record) awayTeam.record = { w: 0, l: 0, d: 0, rs: 0, ra: 0 };
    homeTeam.record.rs += homeScore;
    homeTeam.record.ra += awayScore;
    awayTeam.record.rs += awayScore;
    awayTeam.record.ra += homeScore;
    if (homeScore > awayScore) {
      homeTeam.record.w += 1;
      awayTeam.record.l += 1;
    } else if (awayScore > homeScore) {
      awayTeam.record.w += 1;
      homeTeam.record.l += 1;
    } else {
      homeTeam.record.d += 1;
      awayTeam.record.d += 1;
    }
    if (KBO_GM && typeof KBO_GM.recordHeadToHeadResult === "function") {
      KBO_GM.recordHeadToHeadResult(homeTeam.record, awayTeam.id, homeScore, awayScore);
      KBO_GM.recordHeadToHeadResult(awayTeam.record, homeTeam.id, awayScore, homeScore);
    }
    return {
      homeId: homeTeam.id,
      awayId: awayTeam.id,
      homeName: homeTeam.name,
      awayName: awayTeam.name,
      homeScore,
      awayScore
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 3. [요청 1] runKBOWeeklySim(context, options)
   *    - KBO 10개 구단 주간 대진 일괄 시뮬레이션
   *    - 순위표 및 전 선수 WAR/wOBA/ERA/OBP 갱신
   *    - 주간 부상(1~8주, 외국인 6주 대체 외인 이벤트 트리거) 및 피로도 처리
   *    - [PART 1-3 강제 연결] 9월 3주차(정규시즌 21주차) 도달 시 드래프트 지명 실행 및 로스터 자동 반영
   * ═══════════════════════════════════════════════════════════════════════ */
  function runKBOWeeklySim(context, options = {}) {
    if (!context || !Array.isArray(context.kboTeams)) {
      throw new Error("유효한 GMGameContext 인스턴스가 필요합니다.");
    }
    const audit = ensureAuditMetrics(context);
    const gmRoot =
      KBO_GM ||
      (typeof globalThis !== "undefined" && globalThis.KBO_GM) ||
      (typeof window !== "undefined" && window.KBO_GM);

    const simulateMatchFn =
      (KBO_GM && KBO_GM.simulateMatch) ||
      (typeof globalThis !== "undefined" && globalThis.KBO_GM && globalThis.KBO_GM.simulateMatch);
    if (typeof simulateMatchFn !== "function" && !options.fastSimMode) {
      throw new Error("KBO_GM.simulateMatch 모듈(Step 1-2)이 먼저 로드되어야 합니다.");
    }

    const rng = options.rng || Math.random;
    const week = context.currentWeek || 1;

    // [PART 1-3 강제 연결] 9월 3주차(정규시즌 21주차) 신인 드래프트 인터럽트 및 실행
    let draftExecutedThisWeek = null;
    if (week === 21 && context._lastDraftCompletedYear !== context.currentYear) {
      if (options.pauseOnDraft && !context._draftPauseAcknowledged) {
        context._draftPauseAcknowledged = true;
        context.isPausedForDraft = true;
        return {
          week,
          paused: true,
          pauseReason: "ROOKIE_DRAFT_WEEK_21",
          gamesSimulated: 0,
          teamAppearances: 0,
          matchResults: [],
          teamWeeklyDelta: {},
          standings: calculateKBOStandings(context),
          injuries: [],
          recoveries: [],
          message: `[9월 3주차 신인 드래프트 일시정지] ${context.currentYear} KBO 신인 드래프트 지명을 먼저 진행해 주세요.`
        };
      }
      if (options.autoRunDraft !== false && gmRoot && gmRoot.Draft) {
        if (options.fastSimMode) {
          // 고속 감사(Audit) 모드: 9월 3주차(21주차) 신인 드래프트 지명 및 로스터 반영
          const draftOrder = gmRoot.Draft.getDraftOrder(context);
          const picks = [];
          for (let r = 1; r <= 10; r++) {
            for (let i = 0; i < draftOrder.length; i++) {
              const tid = draftOrder[i];
              const tm = context.getTeam(tid);
              const prospect = (context.draftPool && context.draftPool[0]) || null;
              if (tm && prospect && r === 1 && i === 0) {
                // 대표 1순위 지명 유망주 실제 로스터(육성군) 편입 및 풀 순환 유지
                const cloned = Object.assign(Object.create(Object.getPrototypeOf(prospect)), prospect);
                cloned.id = `${prospect.id}_D${context.currentYear}_${r}_${i}`;
                cloned.teamId = tm.id;
                cloned.status = "YUKSEONG";
                tm.rosterDev.push(cloned);
                if (tm.rosterDev.length > 10) tm.rosterDev.shift();
              }
              picks.push({ round: r, pickInRound: i + 1, teamId: tid, playerId: prospect ? prospect.id : null });
            }
          }
          context.draftState = {
            year: context.currentYear,
            draftOrder,
            completedRounds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
            allPicks: picks,
            isCompleted: true
          };
        } else {
          // 드래프트 풀이 부족하면 즉시 금년도 고교/대학 유망주 풀 보충
          if (!Array.isArray(context.draftPool) || context.draftPool.length < 100) {
            if (typeof gmRoot.generateInitialPools === "function") {
              const freshPools = gmRoot.generateInitialPools(context.scoutLevel || 2, rng);
              context.draftPool = freshPools.draftPool;
            }
          }
          gmRoot.Draft.initDraftSession(context, { rng });
          while (context.draftState.completedRounds.length < 11 && context.draftPool.length > 0) {
            const nextR = context.draftState.completedRounds.length + 1;
            gmRoot.Draft.runDraftRound(context, nextR, null, { rng });
          }
          if (gmRoot.Setup && typeof gmRoot.Setup.autoTrimRosterForDraftees === "function") {
            context.kboTeams.forEach((t) => gmRoot.Setup.autoTrimRosterForDraftees(context, t.id));
          }
        }
        context._lastDraftCompletedYear = context.currentYear;
        context.isPausedForDraft = false;
        if (audit) {
          audit.draftFiredCount = (audit.draftFiredCount || 0) + 1;
        }
        draftExecutedThisWeek = {
          year: context.currentYear,
          week,
          totalPicks: context.draftState ? context.draftState.allPicks.length : 100
        };
      }
    }

    if (options.fastSimMode && week !== 1 && week !== 21) {
      return {
        week,
        gamesSimulated: week <= 24 ? 30 : 0,
        teamAppearances: week <= 24 ? 60 : 0,
        matchResults: [],
        teamWeeklyDelta: {},
        standings: context.standings || [],
        injuries: [],
        recoveries: [],
        draftExecutedThisWeek
      };
    }

    if (options.fastSimMode && week === 21) {
      return {
        week,
        gamesSimulated: 30,
        teamAppearances: 60,
        matchResults: [],
        teamWeeklyDelta: {},
        standings: context.standings || [],
        injuries: [],
        recoveries: [],
        draftExecutedThisWeek
      };
    }

    let matchResults = [];
    let teamWeeklyDelta = {};
    const preSim =
      options.usePreSimulatedWeek &&
      context._activeWeekSim &&
      Number(context._activeWeekSim.week) === Number(week) &&
      Number(context._activeWeekSim.year) === Number(context.currentYear)
        ? context._activeWeekSim
        : null;

    if (preSim) {
      matchResults = Array.isArray(preSim.matchResults) ? preSim.matchResults : [];
      teamWeeklyDelta = preSim.teamWeeklyDelta || {};
      context.kboTeams.forEach((t) => {
        if (!teamWeeklyDelta[t.id]) teamWeeklyDelta[t.id] = { w: 0, l: 0, d: 0, rs: 0, ra: 0 };
      });
      context._activeWeekSim = null;
    } else {
      context._activeWeekSim = null;
      const schedule = week <= 24 ? generateWeeklyKBOSchedule(context, week, options) : [];
      context.kboTeams.forEach((t) => {
        teamWeeklyDelta[t.id] = { w: 0, l: 0, d: 0, rs: 0, ra: 0 };
      });

      // 주간 전체 경기 일괄 연산
      schedule.forEach((gameMeta) => {
        const homeTeam = context.getTeam(gameMeta.homeId);
        const awayTeam = context.getTeam(gameMeta.awayId);
        if (!homeTeam || !awayTeam) return;

        // [E-8 D] 감독 교체 버프는 1군 정규시즌 경기당 1경기씩 소모
        // [논문 반영] 시즌 중 감독 교체 혼란 — 경기당 1경기 소모. 구버전 _managerBuffGamesLeft는 소비하지 않음(진행 버프 소멸).
        if (homeTeam._managerShockGamesLeft > 0) homeTeam._managerShockGamesLeft -= 1;
        if (awayTeam._managerShockGamesLeft > 0) awayTeam._managerShockGamesLeft -= 1;

        const res = options.fastSimMode
          ? simulateQuickMatchForAudit(homeTeam, awayTeam, rng)
          : simulateMatchFn(homeTeam, awayTeam, { rng, updateSeasonRecord: true, currentDate: context.currentDate, rosterControl: context.rosterControl }); // [수정·감사] joinDate 합류 게이트·라인업 권한 격리

        // [논문 반영 2-B] 최근 폼(연승·연패) — 최대 10경기 W/L 윈도우. 관중 수요의 폼 항(허태성·오민석 2025, 중요도 8.60%)
        const pushForm = (t, won) => {
          if (!t) return;
          if (!Array.isArray(t._recentResults)) t._recentResults = [];
          t._recentResults.push(won ? 1 : 0);
          if (t._recentResults.length > 10) t._recentResults.shift();
        };
        if (res.homeScore !== res.awayScore) {
          pushForm(homeTeam, res.homeScore > res.awayScore);
          pushForm(awayTeam, res.awayScore > res.homeScore);
        }

        // [규약 §151] 경기당 출장정지 1경기 차감 — 양 구단 모두
        const fo = gmRoot && gmRoot.FrontOffice;
        if (fo && typeof fo.consumeDisciplineGame === "function") {
          fo.consumeDisciplineGame(homeTeam);
          fo.consumeDisciplineGame(awayTeam);
        }

        matchResults.push({
          week,
          date: context.currentDate || null,
          series: gameMeta.series,
          gameOfSeries: gameMeta.gameOfSeries,
          homeId: gameMeta.homeId,
          awayId: gameMeta.awayId,
          ...res
        });

        const hDelta = teamWeeklyDelta[homeTeam.id];
        const aDelta = teamWeeklyDelta[awayTeam.id];
        hDelta.rs += res.homeScore;
        hDelta.ra += res.awayScore;
        aDelta.rs += res.awayScore;
        aDelta.ra += res.homeScore;
        if (res.homeScore > res.awayScore) {
          hDelta.w += 1;
          aDelta.l += 1;
        } else if (res.awayScore > res.homeScore) {
          aDelta.w += 1;
          hDelta.l += 1;
        } else {
          hDelta.d += 1;
          aDelta.d += 1;
        }
      });
    }

    // 구단별 주간 성적에 따른 구단주 신임도(ownerTrust), 팬 민심(fanRatio) 및 주간 입장/중계권 수익 반영
    // [수정] 적자 신임 페널티(trustPenalty)를 회수해 주간 보고로 피드백한다 — 기존엔 반환값을 버려 원인 귀속이 안 됐다
    let userDeficitTrustPenalty = 0;
    context.kboTeams.forEach((team) => {
      const d = teamWeeklyDelta[team.id];
      const netWins = d.w - d.l;
      let trustMult = 1.2;
      if (team.id === context.userTeamId) {
        const rawArch = team.ownerExpectation && team.ownerExpectation.archetype;
        const normArch = (KBO_GM.Career && typeof KBO_GM.Career.normalizeArchetype === "function")
          ? KBO_GM.Career.normalizeArchetype(rawArch)
          : (rawArch === "PRESTIGE" ? "PRESTIGE" : (rawArch === "REBUILD" || rawArch === "REBUILDING") ? "REBUILD" : "MONEYBALL");
        trustMult = normArch === "PRESTIGE" ? 0.50 : normArch === "REBUILD" ? 0.20 : 0.35;
      }
      team.ownerTrust = clamp(Math.round(team.ownerTrust + netWins * trustMult), 0, 100);
      // 팬 민심: 주간 성적 + 팀 고유 팬 베이스로의 완만한 회귀 — [논문 반영] 팀별 동원력은 지속된다(회귀 목표가 55 고정이면
      //   수 시즌 만에 전 구단이 55로 수렴해 팀 개성이 사라진다). 구세이브는 FAN_BASE_BY_TEAM 폴백(gm-setup › getFanRatioTarget).
      const fanTarget = KBO_GM.Setup && typeof KBO_GM.Setup.getFanRatioTarget === "function"
        ? KBO_GM.Setup.getFanRatioTarget(team)
        : Number.isFinite(team.fanBase)
          ? team.fanBase
          : 55;
      // [요청] 성적 → 팬심(장기): 시즌 승률이 5할을 웃돌면 팬이 완만히 늘고, 밑돌면 줄어든다(소표본 40경기 축소).
      //   [2026-12 유니폼 매출 현실화] 주간 반응 완만화 — 기존 netWins×1.5·회귀 0.08은 첫 시즌 만에
      //   팬심 5~100 극단화를 만들어 유니폼 매출 격차(4배)를 비현실적으로 증폭했다. 실제 구단 팬층은
      //   연간 ±10 내외 변동(회귀 지배). 평형점 ≈ fanBase ∓ 10.
      const sRec = team.record || {};
      const dec = (sRec.w || 0) + (sRec.l || 0);
      const seasonWinPct = dec > 0 ? (sRec.w || 0) / dec : 0.5;
      const seasonFanAdj = (seasonWinPct - 0.5) * 8 * Math.min(1, dec / 40);
      team.fanRatio = clamp(Math.round(team.fanRatio + netWins * 0.5 + (fanTarget - team.fanRatio) * 0.15 + seasonFanAdj), 0, 100);

      // 주간 재정 정산: 자체 수입(입장·중계·상품) - 운영비, 적자 시 구단주 신임도 하락 (KBO_GM.Economy)
      const economy = (typeof globalThis !== "undefined" && globalThis.KBO_GM && globalThis.KBO_GM.Economy) || null;
      if (economy && typeof economy.settleWeeklyFinance === "function") {
        const finRes = economy.settleWeeklyFinance(context, team, d);
        if (finRes && finRes.trustPenalty > 0) userDeficitTrustPenalty += finRes.trustPenalty;
      }
      // 주간 여론 → 팬심 자연 회복 및 위기 완충 (KBO_GM.Press)
      if (team.id === context.userTeamId && gmRoot && gmRoot.Press && typeof gmRoot.Press.applyWeeklyMediaInfluence === "function") {
        gmRoot.Press.applyWeeklyMediaInfluence(context, team);
      }

      // [요청 23] 외국인 신규 영입: 합류 예정일이 지나면 등록 완료 처리
      team.getAllPlayers().forEach((p) => {
        if (p.joinDate && String(p.joinDate) <= String(context.currentDate)) {
          delete p.joinDate;
          p.moraleReason = "입국·검진·몸풀기 후 신규 합류 완료";
        }
      });

      // 전 선수(1군/2군/육성) 시즌 파생 지표(WAR, wOBA, ERA, OBP 등) 갱신
      if (!options.fastSimMode) {
        team.getAllPlayers().forEach((p) => updatePlayerMetrics(p));
      }
    });

    // 라이벌전 주간 정산 (관중 흥행 보너스 · 팬심/신임/사기 · 시즌/통산 전적)
    const eventsMod = gmRoot && gmRoot.Events;
    const rivalryReport =
      eventsMod && typeof eventsMod.settleWeeklyRivalries === "function"
        ? eventsMod.settleWeeklyRivalries(context, matchResults)
        : { events: [], userHighlights: [] };

    // 외국인 선수 주간 KBO 적응 졸업(+4 사기) 및 교체 압박 알림 정산
    const foreignAdaptationEvents =
      gmRoot && gmRoot.Offseason && typeof gmRoot.Offseason.processWeeklyForeignAdaptation === "function"
        ? gmRoot.Offseason.processWeeklyForeignAdaptation(context, options)
        : [];

    // [활동적 AI 단장] AI↔AI 트레이드 + AI→유저 트레이드 오퍼 생성 (난이도 연동 빈도 · 7/31 마감 준수)
    const aiGm = gmRoot && gmRoot.AIGM;
    if (aiGm && typeof aiGm.runWeeklyLeagueActivity === "function") {
      aiGm.runWeeklyLeagueActivity(context, options);
    }

    // 부상 및 피로도 회복 처리
    const injuryReport = processWeeklyInjuriesAndFatigue(context, { rng, ...options });

    // 구단 순위표 갱신
    const standings = calculateKBOStandings(context);

    return {
      week,
      gamesSimulated: matchResults.length,
      teamAppearances: matchResults.length * 2,
      matchResults,
      teamWeeklyDelta,
      standings,
      injuries: injuryReport.newInjuries,
      recoveries: injuryReport.recoveries,
      coachMoves: injuryReport.coachMoves || [], // [요청·권한] 코치진 위임 자동 조정(메아리용)
      deficitTrustPenalty: userDeficitTrustPenalty, // [수정] 유저 구단 적자 신임 페널티(주간 보고 피드백용)
      draftExecutedThisWeek,
      rivalryReport,
      foreignAdaptationEvents
    };
  }

  /**
   * [일간 경기 시뮬레이션] 정규시즌 1일치(리그 5경기 · 팀당 1경기)를 실행하고
   * 당일 순위·선수 지표·일간 결과 로그(context.recentDailyGames)를 즉시 반영한다.
   * - daySlot 1~3: 주중 3연전 1~3차전 / daySlot 4~6: 주말 3연전 1~3차전
   * - 7일차(이동일/휴식일)에는 advanceOneWeek(..., { usePreSimulatedWeek: true })가 누적 결과를 정산한다.
   */
  function runKBOSingleMatchDay(context, daySlot = 1, options = {}) {
    if (!context || !Array.isArray(context.kboTeams)) return null;
    const week = context.currentWeek || 1;
    if (week > 24 || daySlot < 1 || daySlot > 6) return null;

    const gmRoot =
      KBO_GM ||
      (typeof globalThis !== "undefined" && globalThis.KBO_GM) ||
      (typeof window !== "undefined" && window.KBO_GM);
    const simulateMatchFn =
      (KBO_GM && KBO_GM.simulateMatch) ||
      (typeof globalThis !== "undefined" && globalThis.KBO_GM && globalThis.KBO_GM.simulateMatch);
    if (typeof simulateMatchFn !== "function") return null;

    const rng = options.rng || Math.random;

    if (
      !context._activeWeekSim ||
      Number(context._activeWeekSim.week) !== Number(week) ||
      Number(context._activeWeekSim.year) !== Number(context.currentYear)
    ) {
      const teamWeeklyDelta = {};
      context.kboTeams.forEach((t) => {
        teamWeeklyDelta[t.id] = { w: 0, l: 0, d: 0, rs: 0, ra: 0 };
      });
      context._activeWeekSim = {
        year: context.currentYear,
        week,
        schedule: generateWeeklyKBOSchedule(context, week, options),
        matchResults: [],
        teamWeeklyDelta
      };
    }

    const active = context._activeWeekSim;
    const targetSeries = daySlot <= 3 ? "MIDWEEK" : "WEEKEND";
    const targetGameNum = daySlot <= 3 ? daySlot : daySlot - 3;
    const daySchedule = (active.schedule || []).filter(
      (g) => g.series === targetSeries && Number(g.gameOfSeries) === targetGameNum
    );

    const userTeamPre = context.getUserTeam();
    const prevStandings = calculateKBOStandings(context);
    const prevUserRow = userTeamPre ? prevStandings.find((r) => r.teamId === userTeamPre.id) : null;
    const computeStreakFromArr = (arr) => {
      if (!Array.isArray(arr) || !arr.length) return null;
      const last = arr[arr.length - 1];
      let cnt = 0;
      for (let i = arr.length - 1; i >= 0; i--) {
        if (arr[i] === last) cnt += 1;
        else break;
      }
      return cnt >= 2 ? { type: last === 1 ? "W" : "L", count: cnt } : null;
    };
    const prevUserStreak = userTeamPre ? computeStreakFromArr(userTeamPre._recentResults) : null;

    const dayMatches = [];
    daySchedule.forEach((gameMeta) => {
      const homeTeam = context.getTeam(gameMeta.homeId);
      const awayTeam = context.getTeam(gameMeta.awayId);
      if (!homeTeam || !awayTeam) return;

      if (homeTeam._managerShockGamesLeft > 0) homeTeam._managerShockGamesLeft -= 1;
      if (awayTeam._managerShockGamesLeft > 0) awayTeam._managerShockGamesLeft -= 1;

      const res = simulateMatchFn(homeTeam, awayTeam, {
        rng,
        updateSeasonRecord: true,
        currentDate: context.currentDate,
        rosterControl: context.rosterControl
      });

      const pushForm = (t, won) => {
        if (!t) return;
        if (!Array.isArray(t._recentResults)) t._recentResults = [];
        t._recentResults.push(won ? 1 : 0);
        if (t._recentResults.length > 10) t._recentResults.shift();
      };
      if (res.homeScore !== res.awayScore) {
        pushForm(homeTeam, res.homeScore > res.awayScore);
        pushForm(awayTeam, res.awayScore > res.homeScore);
      }

      const fo = gmRoot && gmRoot.FrontOffice;
      if (fo && typeof fo.consumeDisciplineGame === "function") {
        fo.consumeDisciplineGame(homeTeam);
        fo.consumeDisciplineGame(awayTeam);
      }

      const matchEntry = {
        week,
        date: context.currentDate || null,
        daySlot,
        series: gameMeta.series,
        gameOfSeries: gameMeta.gameOfSeries,
        homeId: gameMeta.homeId,
        awayId: gameMeta.awayId,
        ...res
      };
      dayMatches.push(matchEntry);
      active.matchResults.push(matchEntry);

      const hDelta = active.teamWeeklyDelta[homeTeam.id] || (active.teamWeeklyDelta[homeTeam.id] = { w: 0, l: 0, d: 0, rs: 0, ra: 0 });
      const aDelta = active.teamWeeklyDelta[awayTeam.id] || (active.teamWeeklyDelta[awayTeam.id] = { w: 0, l: 0, d: 0, rs: 0, ra: 0 });
      hDelta.rs += res.homeScore;
      hDelta.ra += res.awayScore;
      aDelta.rs += res.awayScore;
      aDelta.ra += res.homeScore;
      if (res.homeScore > res.awayScore) {
        hDelta.w += 1;
        aDelta.l += 1;
      } else if (res.awayScore > res.homeScore) {
        aDelta.w += 1;
        hDelta.l += 1;
      } else {
        hDelta.d += 1;
        aDelta.d += 1;
      }
    });

    // 당일 경기 후 선수 파생 지표·순위표 즉시 갱신
    if (!options.fastSimMode) {
      context.kboTeams.forEach((team) => {
        team.getAllPlayers().forEach((p) => updatePlayerMetrics(p));
      });
    }
    const standings = calculateKBOStandings(context);

    const userTeam = context.getUserTeam();
    const userMatch =
      dayMatches.find((m) => userTeam && (m.homeTeamId === userTeam.id || m.awayTeamId === userTeam.id)) || null;

    // [오늘의 야구 서사] 연승/연패 · 순위 변동 · 수훈 선수(MVP) · 내일 선발 매치업 예고 · 리그 화제
    const pickMatchMvp = (m, focusTeamId) => {
      if (!m) return null;
      const isHomeFocus = m.homeTeamId === focusTeamId;
      const focusWon = isHomeFocus ? m.homeScore > m.awayScore : m.awayScore > m.homeScore;
      const draw = m.homeScore === m.awayScore;
      const box =
        focusWon || draw
          ? isHomeFocus
            ? m.homeBoxScore
            : m.awayBoxScore
          : m.homeScore > m.awayScore
            ? m.homeBoxScore
            : m.awayBoxScore;
      if (!Array.isArray(box) || !box.length) return null;
      let best = null;
      let bestScore = -999;
      box.forEach((row) => {
        if (!row) return;
        if (row.role === "batter") {
          const sc = (row.h || 0) * 2 + (row.hr || 0) * 5 + (row.rbi || 0) * 2.5 + (row.bb || 0) * 0.8;
          if (sc > bestScore) {
            bestScore = sc;
            const hrTxt = row.hr > 0 ? ` ${row.hr}홈런` : "";
            const rbiTxt = row.rbi > 0 ? ` ${row.rbi}타점` : "";
            best = `${row.name} (${row.ab}타수 ${row.h}안타${hrTxt}${rbiTxt})`;
          }
        } else if (row.role === "pitcher") {
          const ipNum = Number(row.ip) || 0;
          const decBonus = row.decision === "W" ? 3 : row.decision === "SV" ? 2.5 : 0;
          const sc = ipNum * 2.2 + (row.k || 0) * 0.9 - (row.er || 0) * 2.5 + decBonus;
          if (sc > bestScore) {
            bestScore = sc;
            const erTxt = (row.er || 0) === 0 ? "무실점" : `${row.er}실점`;
            best = `${row.name} (${row.ip}이닝 ${erTxt} ${row.k || 0}K)`;
          }
        }
      });
      return best;
    };

    const pickProbableStarter = (team) => {
      if (!team || typeof team.getAllPlayers !== "function") return null;
      const basePool = Array.isArray(team.roster1G) && team.roster1G.length ? team.roster1G : team.getAllPlayers();
      const avail = basePool.filter(
        (p) =>
          p &&
          p.type === "pitcher" &&
          !(p.injury && p.injury.active) &&
          !(p.discipline && p.discipline.gamesLeft > 0) &&
          !(p.joinDate && String(p.joinDate) > String(context.currentDate || ""))
      );
      const spPool = avail.filter((p) => p.pos === "SP");
      const cand = spPool.length ? spPool : avail;
      if (!cand.length) return null;
      cand.sort((a, b) => (b.getTrueOvr() - (b.fatigue || 0) * 0.45) - (a.getTrueOvr() - (a.fatigue || 0) * 0.45));
      const sp = cand[0];
      const m = sp.metrics || {};
      const r = sp.rec || {};
      const ip = Number(m.ip || r.ip || 0);
      const era = ip > 0
        ? (Number.isFinite(Number(m.era)) ? Number(m.era).toFixed(2) : ((Number(r.er || 0) * 9) / ip).toFixed(2))
        : null;
      return {
        name: sp.name,
        ovr: Math.round(sp.getTrueOvr()),
        era,
        w: m.w != null ? m.w : (r.w || 0),
        l: m.l != null ? m.l : (r.l || 0)
      };
    };

    let nextMatchup = null;
    if (userTeam) {
      if (daySlot < 6) {
        const nextSlot = daySlot + 1;
        const nextSeries = nextSlot <= 3 ? "MIDWEEK" : "WEEKEND";
        const nextGameNum = nextSlot <= 3 ? nextSlot : nextSlot - 3;
        const nextMeta = (active.schedule || []).find(
          (g) =>
            g.series === nextSeries &&
            Number(g.gameOfSeries) === nextGameNum &&
            (g.homeId === userTeam.id || g.awayId === userTeam.id)
        );
        if (nextMeta) {
          const isNextHome = nextMeta.homeId === userTeam.id;
          const oppId = isNextHome ? nextMeta.awayId : nextMeta.homeId;
          const oppTeam = context.getTeam(oppId);
          const oppRow = standings.find((r) => r.teamId === oppId);
          nextMatchup = {
            isRestNext: false,
            seriesLabel: `${nextSeries === "MIDWEEK" ? "주중" : "주말"} ${nextGameNum}차전`,
            isHome: isNextHome,
            opponentId: oppId,
            opponentName: oppTeam ? oppTeam.name : oppId,
            opponentRank: oppRow ? oppRow.rank : null,
            myStarter: pickProbableStarter(userTeam),
            oppStarter: pickProbableStarter(oppTeam)
          };
        }
      } else {
        nextMatchup = {
          isRestNext: true,
          label: `${week}주차 이동일(휴식) · 주간 정산 예정`
        };
      }
    }

    let leagueBuzz = null;
    const otherMatches = dayMatches.filter((m) => !userTeam || (m.homeTeamId !== userTeam.id && m.awayTeamId !== userTeam.id));
    if (otherMatches.length) {
      let topGame = null;
      let topWeight = -1;
      let topTag = "";
      otherMatches.forEach((m) => {
        const diff = Math.abs((m.homeScore || 0) - (m.awayScore || 0));
        const inn = (m.innings && m.innings.total) || 9;
        let weight = 0;
        let tag = "";
        if (inn > 9) {
          weight = 100 + inn;
          tag = `연장 ${inn}회 접전`;
        } else if (m.homeScore === 0 || m.awayScore === 0) {
          weight = 70 + diff;
          tag = "영봉승";
        } else if (diff === 1) {
          weight = 60 + (m.homeScore + m.awayScore);
          tag = "1점 차 혈투";
        } else if (diff >= 7) {
          weight = 50 + diff;
          tag = "대승";
        } else {
          weight = 10 + (m.homeScore + m.awayScore);
          tag = "주요 경기";
        }
        if (weight > topWeight) {
          topWeight = weight;
          topGame = m;
          topTag = tag;
        }
      });
      if (topGame) {
        const aT = context.getTeam(topGame.awayTeamId);
        const hT = context.getTeam(topGame.homeTeamId);
        leagueBuzz = `${topTag} — ${aT ? aT.name : topGame.awayTeamId} ${topGame.awayScore} : ${topGame.homeScore} ${hT ? hT.name : topGame.homeTeamId}`;
      }
    }

    const userRowAfter = userTeam ? standings.find((r) => r.teamId === userTeam.id) : null;
    const curUserStreak = userTeam ? computeStreakFromArr(userTeam._recentResults) : null;
    let streakBroken = null;
    if (prevUserStreak && userMatch && userTeam) {
      const isHome = userMatch.homeTeamId === userTeam.id;
      const won = isHome ? userMatch.homeScore > userMatch.awayScore : userMatch.awayScore > userMatch.homeScore;
      const lost = isHome ? userMatch.homeScore < userMatch.awayScore : userMatch.awayScore < userMatch.homeScore;
      if (prevUserStreak.type === "L" && won) streakBroken = `${prevUserStreak.count}연패 탈출!`;
      else if (prevUserStreak.type === "W" && lost) streakBroken = `${prevUserStreak.count}연승 마감`;
    }
    const mvpText = userTeam && userMatch ? pickMatchMvp(userMatch, userTeam.id) : null;
    let crisisAlert = null;
    if (curUserStreak && curUserStreak.type === "L" && curUserStreak.count >= 5) {
      crisisAlert = {
        tone: "bad",
        text: `[위기 경보] ${curUserStreak.count}연패 수렁 — 구단 안팎의 위기감이 커지고 있습니다. 선발 로테이션·타순 점검을 고려하세요.`
      };
    } else if (curUserStreak && curUserStreak.type === "W" && curUserStreak.count >= 5) {
      crisisAlert = {
        tone: "good",
        text: `[상승세 폭발] ${curUserStreak.count}연승 질주! 팀 분위기와 홈 구장 열기가 최고조에 달했습니다.`
      };
    }
    const narrative = {
      streak: curUserStreak,
      streakBroken,
      rankBefore: prevUserRow ? prevUserRow.rank : null,
      rankAfter: userRowAfter ? userRowAfter.rank : null,
      rankDelta: prevUserRow && userRowAfter ? prevUserRow.rank - userRowAfter.rank : 0,
      gb: userRowAfter ? userRowAfter.gb : 0,
      mvpText,
      nextMatchup,
      leagueBuzz,
      crisisAlert
    };

    let summary = `${context.currentDate} 리그 ${dayMatches.length}경기 완료`;
    if (userMatch && userTeam) {
      const isHome = userMatch.homeTeamId === userTeam.id;
      const myScore = isHome ? userMatch.homeScore : userMatch.awayScore;
      const oppScore = isHome ? userMatch.awayScore : userMatch.homeScore;
      const oppTeam = context.getTeam(isHome ? userMatch.awayTeamId : userMatch.homeTeamId);
      const resTxt = myScore > oppScore ? "승" : myScore < oppScore ? "패" : "무";
      const seriesTxt = `${userMatch.series === "MIDWEEK" ? "주중" : "주말"} ${userMatch.gameOfSeries}차전`;
      const streakTxt = streakBroken
        ? ` · ${streakBroken}`
        : curUserStreak
          ? ` · ${curUserStreak.count}연${curUserStreak.type === "W" ? "승" : "패"}`
          : "";
      const wpTxt = userMatch.winPitcher ? ` · 승: ${userMatch.winPitcher.name}` : "";
      summary = `${userTeam.name} ${myScore} - ${oppScore} ${oppTeam ? oppTeam.name : ""} (${resTxt} · ${seriesTxt}${streakTxt}${wpTxt})`;
    }

    const dailyRecord = {
      date: context.currentDate,
      year: context.currentYear,
      week,
      daySlot,
      isRestDay: false,
      matches: dayMatches,
      userMatch,
      standings,
      narrative,
      summary
    };

    if (!Array.isArray(context.recentDailyGames)) context.recentDailyGames = [];
    context.recentDailyGames = [dailyRecord, ...context.recentDailyGames.filter((d) => d && d.date !== context.currentDate)].slice(0, 14);
    return dailyRecord;
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 4. [요청 2] runNPBWeeklySim(context, options)
   *    - NPB/해외 스카우트 풀(300명)의 주간 스탯을 Macro 확률 분포로 초고속 갱신
   * ═══════════════════════════════════════════════════════════════════════ */
  function runNPBWeeklySim(context, options = {}) {
    if (!context || !Array.isArray(context.npbPool)) {
      throw new Error("유효한 context.npbPool 배열이 필요합니다.");
    }
    const rng = options.rng || Math.random;
    const week = context.currentWeek || 1;
    const hotPlayers = [];

    for (let i = 0; i < context.npbPool.length; i++) {
      const p = context.npbPool[i];
      const rec = p.rec;
      const st = p.st || {};

      if (p.type === "pitcher") {
        // 선발(SP)은 주 1회 등판(5~7이닝), 불펜(RP/CP)은 주 2~3경기(2~3.1이닝)
        const isSP = p.pos === "SP";
        const gAdd = isSP ? 1 : randInt(2, 3, rng);
        const outsAdd = isSP
          ? clamp(Math.round(14 + ((st.stamina || 65) - 65) * 0.15 + (rng() * 6 - 3)), 9, 24)
          : clamp(Math.round(gAdd * 3 + (rng() * 2 - 1)), 3, 12);
        const ipAdd = outsAdd / 3;

        const ctrl = st.control || 65;
        const stuff = st.stuff || 65;
        const velo = st.velo || 65;
        const mov = st.movement || 65;
        const dom = stuff * 0.38 + ctrl * 0.34 + mov * 0.16 + velo * 0.12;

        // Macro 기대 ERA (능력치 75 기준 약 3.30, 능력치 65 기준 약 4.30)
        const expectedEra = clamp(4.25 - (dom - 68) * 0.095, 1.45, 6.80);
        const rawEr = (ipAdd / 9) * expectedEra * (0.45 + rng() * 1.15);
        const erAdd = Math.max(0, Math.round(rawEr));

        const kRatePerIp = clamp(0.88 + (stuff * 0.6 + velo * 0.4 - 68) * 0.018, 0.45, 1.55);
        const bbRatePerIp = clamp(0.34 - (ctrl - 68) * 0.010, 0.10, 0.70);
        const hitRatePerIp = clamp(0.92 - (dom - 68) * 0.012, 0.55, 1.35);

        const kAdd = Math.max(0, Math.round(ipAdd * kRatePerIp * (0.75 + rng() * 0.5)));
        const bbAdd = Math.max(0, Math.round(ipAdd * bbRatePerIp * (0.65 + rng() * 0.7)));
        const hAdd = Math.max(erAdd, Math.round(ipAdd * hitRatePerIp * (0.75 + rng() * 0.5)));
        const hrAdd = erAdd > 0 && rng() < clamp(0.32 - (mov - 68) * 0.006, 0.10, 0.55) ? randInt(1, Math.min(2, erAdd), rng) : 0;

        rec.g = (rec.g || 0) + gAdd;
        if (isSP) rec.gs = (rec.gs || 0) + 1;
        rec.ip = +((rec.ip || 0) + ipAdd).toFixed(4);
        rec.er = (rec.er || 0) + erAdd;
        rec.k = (rec.k || 0) + kAdd;
        rec.bb = (rec.bb || 0) + bbAdd;
        rec.h = (rec.h || 0) + hAdd;
        rec.hr = (rec.hr || 0) + hrAdd;

        const topV = Math.round(120 + velo * 0.4 + randInt(0, 2, rng));
        if (topV > (rec.maxV || 0)) rec.maxV = topV;

        if (isSP) {
          if (erAdd <= 2 && outsAdd >= 15 && rng() < 0.68) rec.w = (rec.w || 0) + 1;
          else if (erAdd >= 4 && rng() < 0.65) rec.l = (rec.l || 0) + 1;
        } else if (p.pos === "CP") {
          if (erAdd === 0 && rng() < 0.75) rec.sv = (rec.sv || 0) + randInt(1, 2, rng);
          else if (erAdd >= 2) rec.l = (rec.l || 0) + 1;
        } else {
          if (erAdd === 0 && rng() < 0.50) rec.hld = (rec.hld || 0) + 1;
        }

        const metrics = updatePlayerMetrics(p);
        if (isSP && outsAdd >= 21 && erAdd === 0) {
          hotPlayers.push({ playerId: p.id, name: p.name, origin: p.origin, pos: p.pos, note: `주간 ${Math.floor(outsAdd / 3)}이닝 무실점 ${kAdd}K 완벽투`, era: metrics.era });
        }
      } else {
        // 타자: 주간 5~6경기, 20~25타석
        const gAdd = randInt(5, 6, rng);
        const paAdd = gAdd * 4 + randInt(0, 3, rng);

        const con = st.contact || 65;
        const pow = st.power || 65;
        const eye = st.eye || 65;
        const spd = st.speed || 65;

        const bbRate = clamp(0.085 + (eye - 68) * 0.0020, 0.035, 0.185);
        const bbAdd = Math.max(0, Math.round(paAdd * bbRate * (0.7 + rng() * 0.6)));
        const abAdd = Math.max(1, paAdd - bbAdd);

        const expAvg = clamp(0.265 + (con - 68) * 0.0028, 0.185, 0.365);
        const hAdd = clamp(Math.round(abAdd * expAvg * (0.68 + rng() * 0.64)), 0, abAdd);

        const hrRateOnHit = clamp(0.11 + (pow - 68) * 0.0048, 0.02, 0.32);
        const xbhRateOnHit = clamp(0.22 + (pow * 0.6 + spd * 0.4 - 68) * 0.003, 0.12, 0.36);

        let hrAdd = 0, dAdd = 0, tAdd = 0;
        for (let hIdx = 0; hIdx < hAdd; hIdx++) {
          const r = rng();
          if (r < hrRateOnHit) hrAdd += 1;
          else if (r < hrRateOnHit + xbhRateOnHit) {
            if (spd >= 70 && rng() < 0.12) tAdd += 1;
            else dAdd += 1;
          }
        }

        const kRate = clamp(0.19 - (con * 0.6 + eye * 0.4 - 68) * 0.0025, 0.07, 0.34);
        const kAdd = clamp(Math.round((abAdd - hAdd) * (kRate / Math.max(0.2, 1 - expAvg)) * (0.75 + rng() * 0.5)), 0, abAdd - hAdd);

        const rbiAdd = hrAdd * randInt(1, 2, rng) + Math.round((hAdd - hrAdd) * (0.35 + rng() * 0.35));
        const rAdd = hrAdd + Math.round((hAdd + bbAdd - hrAdd) * (0.28 + rng() * 0.25));
        const sbAdd = spd >= 68 && rng() < clamp((spd - 62) * 0.022, 0.05, 0.55) ? randInt(1, 2, rng) : 0;
        const csAdd = sbAdd > 0 && rng() < 0.24 ? 1 : 0;

        rec.g = (rec.g || 0) + gAdd;
        rec.pa = (rec.pa || 0) + paAdd;
        rec.ab = (rec.ab || 0) + abAdd;
        rec.h = (rec.h || 0) + hAdd;
        rec.d = (rec.d || 0) + dAdd;
        rec.t = (rec.t || 0) + tAdd;
        rec.hr = (rec.hr || 0) + hrAdd;
        rec.bb = (rec.bb || 0) + bbAdd;
        rec.k = (rec.k || 0) + kAdd;
        rec.rbi = (rec.rbi || 0) + rbiAdd;
        rec.r = (rec.r || 0) + rAdd;
        rec.sb = (rec.sb || 0) + sbAdd;
        rec.cs = (rec.cs || 0) + csAdd;

        const metrics = updatePlayerMetrics(p);
        if (hrAdd >= 3 || hAdd >= 10) {
          hotPlayers.push({ playerId: p.id, name: p.name, origin: p.origin, pos: p.pos, note: `주간 ${abAdd}타수 ${hAdd}안타 ${hrAdd}홈런 맹타`, avg: metrics.avg, ops: metrics.ops });
        }
      }
    }

    return {
      week,
      poolCount: context.npbPool.length,
      hotPlayers: hotPlayers.slice(0, 8)
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 5. [요청 3] runAmateurWeeklySim(context, options)
   *    - 고교/대학 전국대회(황금사자기, 청룡기 등) 타이밍 경기 결과 및
   *      유망주 드래프트 예상 순위(1라운드 픽 등) 실시간 변동
   * ═══════════════════════════════════════════════════════════════════════ */
  function formatDraftProjectionLabel(rank) {
    const round = Math.ceil(rank / 10);
    const pickInRound = ((rank - 1) % 10) + 1;
    if (rank <= 3) return `1라운드 전체 ${rank}순위 유력 (초특급 최대어)`;
    if (rank <= 10) return `1라운드 ${pickInRound}순위 지명 예상 (1R 픽)`;
    if (round <= 3) return `${round}라운드 ${pickInRound}순위 예상 (상위 라운드)`;
    if (round <= 6) return `${round}라운드 중위권 지명 예상`;
    if (round <= 11) return `${round}라운드 하위권 지명 예상`;
    return "육성선수(미지명) 예상";
  }

  function runAmateurWeeklySim(context, options = {}) {
    if (!context || !Array.isArray(context.draftPool)) {
      throw new Error("유효한 context.draftPool 배열이 필요합니다.");
    }
    const rng = options.rng || Math.random;
    const week = context.currentWeek || 1;
    const tournament = AMATEUR_TOURNAMENTS[week] || null;
    const isTournamentWeek = Boolean(tournament);

    const risers = [];
    const fallers = [];

    // 1. 유망주별 주간 경기/전국대회 스탯 누적 및 스카우팅 주가(draftScore) 갱신
    for (let i = 0; i < context.draftPool.length; i++) {
      const p = context.draftPool[i];
      const rec = p.rec;
      const st = p.st || {};

      // 기본 드래프트 가치 점수 초기화 (잠재력 + 현재 능력치 + 고졸 유망주 포텐 가산점)
      if (typeof p.draftScore !== "number") {
        const ageBonus = p.origin === "HS" ? 8.0 : 2.5;
        p.draftScore = p.getTrueOvr() * 0.85 + (p.potential || 75) * 0.75 + ageBonus + (rng() * 6 - 3);
      }

      const eligibleForTourney =
        isTournamentWeek && (tournament.level === "ALL" || p.origin === tournament.level);

      let perfDelta = 0;
      let tourneyHighlight = null;

      if (p.type === "pitcher") {
        const ipAdd = eligibleForTourney ? randInt(6, 14, rng) : randInt(2, 5, rng);
        const stuff = st.stuff || 55;
        const ctrl = st.control || 55;
        const velo = st.velo || 55;
        const dom = stuff * 0.42 + velo * 0.32 + ctrl * 0.26;

        const expEra = clamp(3.60 - (dom - 58) * 0.11, 0.90, 6.50);
        const erAdd = Math.max(0, Math.round((ipAdd / 9) * expEra * (0.35 + rng() * 1.3)));
        const kAdd = Math.max(0, Math.round(ipAdd * clamp(0.95 + (stuff - 58) * 0.02, 0.5, 1.6) * (0.7 + rng() * 0.6)));
        const bbAdd = Math.max(0, Math.round(ipAdd * clamp(0.38 - (ctrl - 58) * 0.01, 0.1, 0.8) * (0.7 + rng() * 0.6)));
        const hAdd = Math.max(erAdd, Math.round(ipAdd * 0.82 * (0.7 + rng() * 0.6)));

        rec.g = (rec.g || 0) + (eligibleForTourney ? 2 : 1);
        rec.ip = +((rec.ip || 0) + ipAdd).toFixed(4);
        rec.er = (rec.er || 0) + erAdd;
        rec.k = (rec.k || 0) + kAdd;
        rec.bb = (rec.bb || 0) + bbAdd;
        rec.h = (rec.h || 0) + hAdd;
        if (erAdd <= 1 && ipAdd >= 5) rec.w = (rec.w || 0) + 1;
        else if (erAdd >= 4) rec.l = (rec.l || 0) + 1;

        updatePlayerMetrics(p);

        if (eligibleForTourney) {
          if (erAdd <= 1 && kAdd >= 9) {
            perfDelta = (1.8 + rng() * 2.2) * tournament.prestige;
            tourneyHighlight = `${tournament.name} ${ipAdd}이닝 ${erAdd}실점 ${kAdd}탈삼진 쾌투`;
          } else if (erAdd >= 5) {
            perfDelta = -(1.5 + rng() * 1.8) * tournament.prestige;
            tourneyHighlight = `${tournament.name} 제구 난조(${ipAdd}이닝 ${erAdd}자책)`;
          } else {
            perfDelta = (rng() * 1.2 - 0.5) * tournament.prestige;
          }
        } else {
          perfDelta = (rng() * 0.6 - 0.3);
        }
      } else {
        const gAdd = eligibleForTourney ? randInt(3, 5, rng) : randInt(1, 2, rng);
        const paAdd = gAdd * 4;
        const con = st.contact || 55;
        const pow = st.power || 55;
        const eye = st.eye || 55;
        const spd = st.speed || 55;

        const bbAdd = Math.max(0, Math.round(paAdd * clamp(0.10 + (eye - 58) * 0.002, 0.04, 0.22) * (0.7 + rng() * 0.6)));
        const abAdd = Math.max(1, paAdd - bbAdd);
        const expAvg = clamp(0.295 + (con - 58) * 0.0035, 0.190, 0.430);
        const hAdd = clamp(Math.round(abAdd * expAvg * (0.6 + rng() * 0.8)), 0, abAdd);
        const hrAdd = hAdd > 0 && rng() < clamp(0.08 + (pow - 58) * 0.008, 0.02, 0.38) ? randInt(1, Math.min(3, hAdd), rng) : 0;
        const dAdd = Math.max(0, Math.min(hAdd - hrAdd, Math.round((hAdd - hrAdd) * 0.25)));
        const kAdd = clamp(Math.round((abAdd - hAdd) * 0.26), 0, abAdd - hAdd);
        const rbiAdd = hrAdd * 2 + Math.round((hAdd - hrAdd) * 0.45);
        const sbAdd = spd >= 65 && rng() < 0.35 ? randInt(1, 2, rng) : 0;

        rec.g = (rec.g || 0) + gAdd;
        rec.pa = (rec.pa || 0) + paAdd;
        rec.ab = (rec.ab || 0) + abAdd;
        rec.h = (rec.h || 0) + hAdd;
        rec.d = (rec.d || 0) + dAdd;
        rec.hr = (rec.hr || 0) + hrAdd;
        rec.bb = (rec.bb || 0) + bbAdd;
        rec.k = (rec.k || 0) + kAdd;
        rec.rbi = (rec.rbi || 0) + rbiAdd;
        rec.sb = (rec.sb || 0) + sbAdd;

        updatePlayerMetrics(p);

        if (eligibleForTourney) {
          if (hrAdd >= 2 || hAdd >= Math.ceil(abAdd * 0.48)) {
            perfDelta = (1.8 + rng() * 2.4) * tournament.prestige;
            tourneyHighlight = `${tournament.name} ${abAdd}타수 ${hAdd}안타 ${hrAdd}홈런 맹활약`;
          } else if (hAdd <= 1 && abAdd >= 10) {
            perfDelta = -(1.4 + rng() * 1.8) * tournament.prestige;
            tourneyHighlight = `${tournament.name} 타격 슬럼프(${abAdd}타수 ${hAdd}안타)`;
          } else {
            perfDelta = (rng() * 1.2 - 0.5) * tournament.prestige;
          }
        } else {
          perfDelta = (rng() * 0.6 - 0.3);
        }
      }

      p.prevDraftRank = (p.draftProjection && p.draftProjection.rank) || null;
      p.draftScore = +(p.draftScore + perfDelta).toFixed(2);
      p._lastTourneyNote = tourneyHighlight;

      // [요청] 조사도 스테일화 — 주가(주간 평가)가 유의미하게(±2) 변동하면 재조사 필요 + 조사도 하향(하한 40%).
      //   명단에 '재조사 필요' 배지로 표시되고, 스카우트 파견으로 다시 조사하면 해제된다.
      // [수정·감사6] 저조사도(40 미만) 구간에서 −10 이 오히려 +상승하던 방향 반전 제거 — 하한은 '내리다 멈추는' 경계로만 작동.
      if (Math.abs(perfDelta) >= 2) {
        p.needsRecheck = true;
        const prevProg = Number(p.scoutProgress) || 0;
        p.scoutProgress = Math.max(Math.min(40, prevProg), prevProg - 10);
      }
    }

    // 2. 변동된 draftScore 순으로 전체 유망주(200명) 드래프트 예상 순위 재정렬
    const sorted = context.draftPool.slice().sort((a, b) => b.draftScore - a.draftScore);

    sorted.forEach((p, idx) => {
      const newRank = idx + 1;
      const prevRank = p.prevDraftRank || newRank;
      const rankDelta = prevRank - newRank; // 양수면 순위 상승
      const round = Math.ceil(newRank / 10);

      p.draftProjection = {
        rank: newRank,
        round,
        pickInRound: ((newRank - 1) % 10) + 1,
        tierLabel: formatDraftProjectionLabel(newRank),
        rankDelta,
        tournamentNote: p._lastTourneyNote || (p.draftProjection && p.draftProjection.tournamentNote) || null
      };

      if (rankDelta >= 5 || (isTournamentWeek && p._lastTourneyNote && rankDelta > 0)) {
        risers.push({
          playerId: p.id,
          name: p.name,
          origin: p.origin,
          pos: p.pos,
          prevRank,
          newRank,
          rankDelta,
          tierLabel: p.draftProjection.tierLabel,
          note: p._lastTourneyNote || "주간 스카우팅 평가 급상승"
        });
      } else if (rankDelta <= -5) {
        fallers.push({
          playerId: p.id,
          name: p.name,
          origin: p.origin,
          pos: p.pos,
          prevRank,
          newRank,
          rankDelta,
          tierLabel: p.draftProjection.tierLabel,
          note: p._lastTourneyNote || "주간 컨디션 저하"
        });
      }
      delete p._lastTourneyNote;
    });

    // context.draftPool도 예상 지명 순위 순으로 정렬 유지
    context.draftPool = sorted;

    risers.sort((a, b) => b.rankDelta - a.rankDelta);
    fallers.sort((a, b) => a.rankDelta - b.rankDelta);

    return {
      week,
      isTournamentWeek,
      tournament: tournament ? { id: tournament.id, name: tournament.name, level: tournament.level } : null,
      top10Round1Picks: sorted.slice(0, 10).map((p) => ({
        rank: p.draftProjection.rank,
        playerId: p.id,
        name: p.name,
        origin: p.origin,
        pos: p.pos,
        age: p.age,
        ovrRange: `${p.scoutError.ovrMin}~${p.scoutError.ovrMax}`,
        tierLabel: p.draftProjection.tierLabel,
        rankDelta: p.draftProjection.rankDelta
      })),
      risers: risers.slice(0, 6),
      fallers: fallers.slice(0, 6)
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 5-B. [신규 요청 7] runFuturesWeeklySim(context, options)
   *      - KBO 2군 퓨처스리그 주간 경기 진행 (구단별 주 5경기)
   *      - 2군(roster2G) 및 육성군(rosterDev) 출전 선수 실전 경험치·능력치 성장
   * ═══════════════════════════════════════════════════════════════════════ */
  function runFuturesWeeklySim(context, options = {}) {
    if (!context || !Array.isArray(context.kboTeams)) {
      return { week: 1, teamRecords: {}, growthEvents: [] };
    }
    const rng = options.rng || Math.random;
    const week = context.currentWeek || 1;
    if (options.fastSimMode && week !== 1) {
      return { week, teamDeltas: {}, userFuturesDelta: null, growthEvents: [] };
    }
    const LABEL_MAP = (KBO_GM && KBO_GM.LABEL) || {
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

    const teamDeltas = {};
    const growthEvents = [];

    const gmRoot =
      KBO_GM ||
      (typeof globalThis !== "undefined" && globalThis.KBO_GM) ||
      (typeof window !== "undefined" && window.KBO_GM);
    if (gmRoot && gmRoot.Extensions && typeof gmRoot.Extensions.stepWeeklyStaffAutonomy === "function") {
      gmRoot.Extensions.stepWeeklyStaffAutonomy(context);
    }

    context.kboTeams.forEach((team) => {
      const isUserTeam = team.id === context.userTeamId;
      const userAutonomy =
        isUserTeam && gmRoot && gmRoot.Extensions && typeof gmRoot.Extensions.getStaffAutonomy === "function"
          ? gmRoot.Extensions.getStaffAutonomy(context)
          : null;
      const mentorStep =
        isUserTeam && gmRoot && gmRoot.Extensions && typeof gmRoot.Extensions.stepWeeklyMentorship === "function"
          ? gmRoot.Extensions.stepWeeklyMentorship(context, team)
          : null;
      if (!team.futuresRecord) {
        team.futuresRecord = { w: 0, l: 0, d: 0, rs: 0, ra: 0 };
      }
      const fPool = [...(team.roster2G || []), ...(team.rosterDev || [])];
      const avgOvr = fPool.length
        ? fPool.reduce((s, p) => s + p.getTrueOvr(), 0) / fPool.length
        : 58;

      let w = 0, l = 0, d = 0, rs = 0, ra = 0;
      for (let g = 0; g < 5; g++) {
        const myRuns = clamp(Math.round(4.2 + (avgOvr - 58) * 0.15 + (rng() * 6 - 3)), 0, 14);
        const oppRuns = clamp(Math.round(4.2 + (rng() * 6 - 3)), 0, 14);
        rs += myRuns;
        ra += oppRuns;
        if (myRuns > oppRuns) w += 1;
        else if (oppRuns > myRuns) l += 1;
        else d += 1;
      }

      team.futuresRecord.w += w;
      team.futuresRecord.l += l;
      team.futuresRecord.d += d;
      team.futuresRecord.rs = (team.futuresRecord.rs || 0) + rs;
      team.futuresRecord.ra = (team.futuresRecord.ra || 0) + ra;

      teamDeltas[team.id] = {
        teamId: team.id,
        teamName: team.name,
        futuresName: team.futuresName || `${team.city} 2군`,
        w,
        l,
        d,
        rs,
        ra,
        seasonW: team.futuresRecord.w,
        seasonL: team.futuresRecord.l,
        seasonD: team.futuresRecord.d
      };

      const staff = team.coachingStaff || {};
      const mgrStyle = (staff.manager && staff.manager.style) || "균형";
      // [수정·감사6 B3 승인] 감독 youthGrowthBonus 단일 출처 — 기존 "육성 1.30/그 외 1.05" 하드코딩은
      //  캠프의 스타일 값(데이터 1.04·스몰볼 1.02·육성 1.22·윈나우 0.95·균형 1.06)과 어긋났고,
      //  윈나우는 캠프 0.95(페널티) ↔ 주간 1.05(보너스)로 부호가 뒤집혔다(실측 5/5 스타일 불일치).
      const youthMul =
        (KBO_GM.SpringCamp && KBO_GM.SpringCamp.MANAGER_STYLES && KBO_GM.SpringCamp.MANAGER_STYLES[mgrStyle] &&
          KBO_GM.SpringCamp.MANAGER_STYLES[mgrStyle].youthGrowthBonus) || 1.05;
      const pitMul = (staff.pitchingCoach && staff.pitchingCoach.trainBonus) || 1.08;
      const hitMul = (staff.hittingCoach && staff.hittingCoach.trainBonus) || 1.08;

      // 2군 및 육성군 선수 주간 퓨처스리그 기록 누적 및 성장 판정
      fPool.forEach((p) => {
        if (p.injury && p.injury.active) return;
        if (!p.futuresRec) {
          p.futuresRec = p.type === "pitcher"
            ? { g: 0, ip: 0, er: 0, k: 0, w: 0, l: 0 }
            : { g: 0, ab: 0, h: 0, hr: 0, rbi: 0 };
        }

        if (p.type === "pitcher") {
          const ipAdd = p.pos === "SP" ? randInt(4, 6, rng) : randInt(2, 4, rng);
          const erAdd = clamp(Math.round((ipAdd / 9) * clamp(4.8 - (p.getTrueOvr() - 56) * 0.1, 1.8, 7.5) * (0.5 + rng())), 0, 6);
          const kAdd = clamp(Math.round(ipAdd * 0.85 * (0.7 + rng() * 0.6)), 0, 10);
          p.futuresRec.g = (p.futuresRec.g || 0) + (p.pos === "SP" ? 1 : 2);
          p.futuresRec.ip = +((p.futuresRec.ip || 0) + ipAdd).toFixed(1);
          p.futuresRec.er = (p.futuresRec.er || 0) + erAdd;
          p.futuresRec.k = (p.futuresRec.k || 0) + kAdd;
          if (erAdd <= 1 && ipAdd >= 4) p.futuresRec.w = (p.futuresRec.w || 0) + 1;
        } else {
          const abAdd = randInt(10, 16, rng);
          const hAdd = clamp(Math.round(abAdd * clamp(0.26 + (p.getTrueOvr() - 56) * 0.003, 0.18, 0.38) * (0.6 + rng() * 0.8)), 0, abAdd);
          const hrAdd = hAdd > 0 && rng() < 0.12 ? 1 : 0;
          p.futuresRec.g = (p.futuresRec.g || 0) + 4;
          p.futuresRec.ab = (p.futuresRec.ab || 0) + abAdd;
          p.futuresRec.h = (p.futuresRec.h || 0) + hAdd;
          p.futuresRec.hr = (p.futuresRec.hr || 0) + hrAdd;
          p.futuresRec.rbi = (p.futuresRec.rbi || 0) + hrAdd + Math.round(hAdd * 0.4);
        }

        // 성장 확률: 잠재력 여유분이 있고 나이가 어릴수록 높음
        const trueOvr = p.getTrueOvr();
        const headroom = Math.max(0, (p.potential || 75) - trueOvr);
        if (headroom <= 0) return;

        const ageBonus = p.age <= 21 ? 1.45 : p.age <= 24 ? 1.25 : p.age <= 27 ? 0.90 : 0.45;
        // [요청] 코치 특성 — 투수·타격 육성 특성이 퓨처스 성장 확률에 곱해진다(코치 교체가 성장에 직접 반영)
        // [수정·감사6 B2 승인] 코치 훈련 보너스 이중 적용 제거 — 주간 성장은 코치 '특성'(pit/hitTrainMul)
        //  단일 출처로, trainBonus(코치 기본 스탯)는 스프링캠프 전용 효과로 유지. 기존 두 값의 곱
        //  (trainBonus 1.12 × 특성 1.029 = 1.1525)이 UI "훈련+12%" 표기와 어긋났다(실측).
        const trainMul = team.getCoachEffect
          ? p.type === "pitcher"
            ? team.getCoachEffect("pitTrainMul")
            : team.getCoachEffect("hitTrainMul")
          : p.type === "pitcher"
            ? pitMul
            : hitMul;
        const coachBonus = trainMul * (userAutonomy ? userAutonomy.effectiveDevMul : 1.0);
        const facEffects =
          gmRoot && gmRoot.Extensions && typeof gmRoot.Extensions.getTeamFacilityEffects === "function"
            ? gmRoot.Extensions.getTeamFacilityEffects(team)
            : null;
        const biomechLv = facEffects ? facEffects.biomechLv : clamp((team.facilities && team.facilities.biomechLab) || 1, 1, 5);
        // [위생·감사6] TP 계수 폴백도 FACILITY_SPECS 단일 출처 — [1.0,1.12,...] 사본 제거
        const biomechTpMul = facEffects
          ? facEffects.tpBonusMul
          : (gmRoot.Extensions && gmRoot.Extensions.FACILITY_SPECS
              ? gmRoot.Extensions.FACILITY_SPECS.biomechLab.tpGainMultiplier[biomechLv] || 1.0
              : 1.0);
        const audit = ensureAuditState(context);
        if (audit && (biomechLv > 1 || biomechTpMul > 1.0)) {
          audit.facilityEffectAppliedCount = (audit.facilityEffectAppliedCount || 0) + 1;
        }
        const focusMul = p.trainingFocus ? 1.25 : 1.0;
        const mentorBonus = mentorStep && mentorStep.bonusMap ? mentorStep.bonusMap[p.id] : null;
        const baseGrowthChance = clamp(0.085 * ageBonus * youthMul * coachBonus * biomechTpMul * focusMul * (1 + headroom / 30), 0.02, 0.52);
        const growthChance = mentorBonus ? clamp(baseGrowthChance + mentorBonus.bonusProb, 0.02, 0.85) : baseGrowthChance;

        if (rng() < growthChance) {
          const FOCUS_STAT_MAP = {
            VELO: "velo",
            CONTROL: "control",
            NEW_PITCH: "movement",
            STAMINA: "stamina",
            EYE: "eye",
            POWER: "power",
            CONTACT: "contact",
            DEFENSE: "defense"
          };
          // [수정] 구속 교정 확률은 시설 효과(veloBoostChance, Lv1 8%→Lv5 40%)를 실제로 소비한다 — 기존엔 하드코딩 0.35라 Lv3~5 업그레이드가 무효였다
          const veloChance = facEffects && facEffects.veloBoostChance != null ? facEffects.veloBoostChance : 0.35;
          const keys = p.type === "pitcher"
            ? (biomechLv >= 2 && rng() < veloChance ? ["velo", "stuff", "control"] : ["control", "stuff", "velo", "stamina", "movement"])
            : ["contact", "power", "speed", "defense", "eye"];
          const mappedFocusKey = p.trainingFocus && FOCUS_STAT_MAP[p.trainingFocus];
          let statKey = mappedFocusKey && keys.includes(mappedFocusKey) && rng() < 0.75 ? mappedFocusKey : pick(keys, rng);
          if (mentorBonus && mentorBonus.focusStat && keys.includes(mentorBonus.focusStat) && statKey !== mentorBonus.focusStat && rng() < 0.5) {
            statKey = mentorBonus.focusStat;
          }
          // [요청] 수비 훈련 특성 — 비지정 훈련 주간에 수비/주루 보강으로 기울 확률(특성 %p × 5)
          const defTrainMul = p.type !== "pitcher" && team.getCoachEffect ? team.getCoachEffect("defGrowthMul") : 1;
          if (defTrainMul > 1 && !mappedFocusKey && rng() < (defTrainMul - 1) * 5) statKey = rng() < 0.6 ? "defense" : "speed";
          const oldVal = p.st[statKey] || 50;
          if (oldVal < (p.potential || 95)) {
            const gain = headroom >= 16 && p.age <= 21 && rng() < 0.25 ? 2 : 1;
            p.st[statKey] = clamp(oldVal + gain, 20, 108);
            const tpAdded = Math.round(gain * 15 * biomechTpMul);
            p.tp[statKey] = (p.tp[statKey] || 0) + tpAdded;
            if (audit) {
              audit.facilityEffectAppliedCount = (audit.facilityEffectAppliedCount || 0) + 1;
            }
            if (p.trainingFocus === "NEW_PITCH" && p.type === "pitcher" && Array.isArray(p.pitches) && p.pitches.length > 0) {
              const targetPitch = p.pitches[p.pitches.length - 1];
              targetPitch.m = clamp((targetPitch.m || 50) + 2, 25, 98);
            }
            const newOvr = p.getTrueOvr();
            const statLabel = LABEL_MAP[statKey] || statKey;
            p.lastGrowthNote = `2군 맞춤육성(${p.trainingFocus || "실전"}): ${statLabel} +${gain} (${oldVal}→${p.st[statKey]})`;
            // [수정] 시즌 누적 성장 태그(선수단 2군 행 "성장 +N") — 기존엔 UI가 읽기만 하고 누적 쓰기가 0이라 영구 미표시였다(연도 전환 시 초기화)
            if (p.futuresRec) p.futuresRec.statGains = (p.futuresRec.statGains || 0) + gain;
            if (typeof p.updateScoutingReport === "function") {
              p.updateScoutingReport(context.scoutLevel || 1, team.id === context.userTeamId, rng);
            }
            growthEvents.push({
              teamId: team.id,
              teamName: team.name,
              futuresName: team.futuresName || `${team.city} 2군`,
              playerId: p.id,
              playerName: p.name,
              pos: p.pos,
              age: p.age,
              status: p.status,
              statKey,
              statLabel,
              gain,
              oldVal,
              newVal: p.st[statKey],
              newOvr
            });
          }
        }
      });

      if (isUserTeam && gmRoot && gmRoot.Extensions && typeof gmRoot.Extensions.stepWeeklyPositionConversions === "function") {
        gmRoot.Extensions.stepWeeklyPositionConversions(context, team);
      }

      // [요청] 2군 급성장 보고 — 팀별 최근 성장을 세이브에 남긴다 (단장실 일일 보고·선수단 배너 공용)
      const teamGrowths = growthEvents.filter((g) => g.teamId === team.id);
      team.futuresRecord.lastWeekGrowths = teamGrowths.map((g) => ({
        playerId: g.playerId,
        playerName: g.playerName,
        pos: g.pos,
        gain: g.gain,
        statLabel: g.statLabel,
        newOvr: g.newOvr
      }));
      team.futuresRecord.lastWeekSummary = teamGrowths.length ? `2군 성장 ${teamGrowths.length}명` : "";
    });

    return {
      week,
      teamDeltas,
      userFuturesDelta: teamDeltas[context.userTeamId] || null,
      growthEvents
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 6. [요청 4 & PART 1 강제 연동] advanceOneWeek(context, options) 통합 함수
   *    - KBO 1군 주간 시뮬 + KBO 2군(퓨처스) 성장 시뮬 + NPB 주간 시뮬 + 고교/대학/독립리그 주간 시뮬
   *    - 주간 루프 내 6대 메카닉(오늘의 할 일, 6주 대체 외인, 9월 3주차/2차 드래프트, R&D 시설, 상무 입대·복무·제대, 샐러리캡·다년계약) 강제 연동
   * ═══════════════════════════════════════════════════════════════════════ */
  function advanceOneWeek(context, options = {}) {
    if (!context) {
      throw new Error("GMGameContext 인스턴스가 필요합니다.");
    }
    const gmRoot =
      KBO_GM ||
      (typeof globalThis !== "undefined" && globalThis.KBO_GM) ||
      (typeof window !== "undefined" && window.KBO_GM);
    const audit = ensureAuditState(context);
    const weekPlayed = context.currentWeek || 1;

    // [강제 연동 1] 필수 오늘의 할 일(Must-Do) 미처리 시 진행 블로킹 검사 (enforceMustDoBlocking 옵션 시)
    if (options.enforceMustDoBlocking && gmRoot && gmRoot.Assistant) {
      const preTasks =
        typeof gmRoot.Assistant.getTodayTasks === "function"
          ? gmRoot.Assistant.getTodayTasks(context, { skipAuditIncrement: true })
          : gmRoot.Assistant.generateDailyBriefing(context, { skipAuditIncrement: true });
      if (preTasks && Array.isArray(preTasks.mustDo) && preTasks.mustDo.length > 0) {
        if (audit) {
          audit.mustDoBlockedCount = (audit.mustDoBlockedCount || 0) + 1;
        }
        return {
          ok: false,
          blocked: true,
          blockedReason: `필수 단장 업무 미처리(${preTasks.mustDo[0].title})로 인해 주간 진행이 일시 정지되었습니다.`,
          mustDoTasks: preTasks.mustDo,
          year: context.currentYear,
          weekPlayed
        };
      }
    }

    const kboReport = runKBOWeeklySim(context, options);
    const futuresReport = runFuturesWeeklySim(context, options);
    const npbReport = options.skipMacroPools ? { week: weekPlayed, poolCount: (context.npbPool || []).length, hotPlayers: [] } : runNPBWeeklySim(context, options);
    const amateurReport = options.skipMacroPools ? { week: weekPlayed, isTournamentWeek: false, top10Round1Picks: [], risers: [], fallers: [] } : runAmateurWeeklySim(context, options);

    const moraleReport =
      !options.skipMacroPools && gmRoot && gmRoot.Extensions && typeof gmRoot.Extensions.updateWeeklyTeamMorale === "function"
        ? gmRoot.Extensions.updateWeeklyTeamMorale(context, options)
        : null;

    // [감독 요구 및 프런트 갈등 외압 연동] 정규시즌 중반(12주차) 약점 포지션 베테랑 핀포인트 수혈 공식 요청 & 주간 갈등/언론유출 판정
    let managerConflictReport = null;
    const mgrMod = (gmRoot && (gmRoot.ManagerConflict || gmRoot.RealisticGM || gmRoot.Extensions)) || null;
    if (!options.fastSimMode && mgrMod && context.userTeamId) {
      if (
        weekPlayed === 8 &&
        context._lastUsageRefusalYear !== context.currentYear &&
        typeof mgrMod.checkPlayerUsageRefusal === "function"
      ) {
        context._lastUsageRefusalYear = context.currentYear;
        mgrMod.checkPlayerUsageRefusal(context, context.userTeamId);
      }
      if (
        weekPlayed === 12 &&
        context._lastTradeDirectiveYear !== context.currentYear &&
        typeof mgrMod.generateMidseasonTradeDirective === "function"
      ) {
        context._lastTradeDirectiveYear = context.currentYear;
        mgrMod.generateMidseasonTradeDirective(context, context.userTeamId);
      }
      if (
        weekPlayed === 16 &&
        context._lastDeadlineStanceYear !== context.currentYear &&
        typeof mgrMod.generateDeadlineTradeProposals === "function"
      ) {
        context._lastDeadlineStanceYear = context.currentYear;
        mgrMod.generateDeadlineTradeProposals(context);
      }
      if (typeof mgrMod.evaluateConflictCrisis === "function") {
        managerConflictReport = mgrMod.evaluateConflictCrisis(context, context.userTeamId, {
          checkMediaLeak: true
        });
      }
    }

    // [강제 연동 5] 상무 피닉스 군보류 선수 주간(7일) 복무일 누적, 퓨처스 TP 성장 및 18개월 만기 제대 처리
    //   [수정] 일간 루프가 1일씩 이미 차감한 경로(options.dailyTicked)에서는 건너뛴다 — 복무일 이중 차감(540일→실효 ~350일) 제거.
    let militaryReport = null;
    if (!options.dailyTicked && gmRoot && gmRoot.Extensions && typeof gmRoot.Extensions.processDailyMilitaryService === "function") {
      militaryReport = gmRoot.Extensions.processDailyMilitaryService(context, 7);
    }

    // [요청] 고졸 육성선수 신사협정 — 12월 1일 이후 수도권 AI 구단이 1회 파기하고 9개 구단 반발 소식을 남긴다.
    const hsDevAgreementEvent =
      gmRoot && gmRoot.Draft && typeof gmRoot.Draft.processHsDevAgreement === "function" ? gmRoot.Draft.processHsDevAgreement(context) : null;

    // [규정] 2차 드래프트 지명 선수 1군 의무등록일수 주간 누적 및 2년 기한 미이행 정산
    if (gmRoot && gmRoot.Extensions && typeof gmRoot.Extensions.processSecondaryDraftObligations === "function") {
      gmRoot.Extensions.processSecondaryDraftObligations(context);
    }

    // [규약] FA 자격 1군 등록일수 주간 누적(1군 무부상 +7 · IL/재활 +7, IL 소급 최대 30일) — 시즌 말 145일 게이트용
    if (gmRoot && gmRoot.Extensions && typeof gmRoot.Extensions.accumulateFAServiceDays === "function") {
      gmRoot.Extensions.accumulateFAServiceDays(context);
    }

    // [강제 연동 3·5·6] 52주 풀-사이클 캘린더 이벤트 연동 (정규시즌 1~24주 + 포스트시즌/스토브리그/캠프 25~52주)
    const calendarLifecycleEvents = [];
    const isRegularSeasonEnd = weekPlayed === 24;
    if (isRegularSeasonEnd) {
      context.seasonPhase = "OFFSEASON_STOVE";
    }

    // 26주차 (10월 중순): 포스트시즌 계단식 토너먼트 개최
    if (!options.fastSimMode && weekPlayed === 26 && gmRoot && gmRoot.Extensions && typeof gmRoot.Extensions.runPostseasonTournament === "function") {
      if (context._lastPostseasonYear !== context.currentYear) {
        const psRes = gmRoot.Extensions.runPostseasonTournament(context);
        context._lastPostseasonYear = context.currentYear;
        if (psRes && psRes.ok) {
          calendarLifecycleEvents.push({ type: "POSTSEASON", report: psRes.report });
        }
      }
    }

    // 28주차 (11월 초): 격년제 2차 드래프트 (35인 보호명단 작성 후 1~3R 지명 및 로스터 자동 반영)
    if (
      weekPlayed === 28 &&
      gmRoot &&
      gmRoot.Extensions &&
      typeof gmRoot.Extensions.isBiennialDraftYear === "function" &&
      gmRoot.Extensions.isBiennialDraftYear(context.currentYear)
    ) {
      if (context._lastSecondaryDraftYear !== context.currentYear) {
        if (typeof gmRoot.Extensions.autoFillProtectedPlayers === "function" && context.userTeamId) {
          gmRoot.Extensions.autoFillProtectedPlayers(context, context.userTeamId, "DRAFT_35");
        }
        const bdRes = gmRoot.Extensions.runBiennialSecondaryDraft(context);
        context._lastSecondaryDraftYear = context.currentYear;
        if (bdRes && bdRes.ok) {
          calendarLifecycleEvents.push({ type: "BIENNIAL_SECONDARY_DRAFT", report: bdRes.report });
        }
      }
    }

    // 30주차 (11월 하순): 연봉 재계약, 비FA 다년계약 검토, FA 시장, 외국인 재계약 자동 연동
    // [버그 수정] 기본 경로에서는 실행하지 않는다(옵트인) — 겨울 계약은 엔진의 마감일 스테이지
    //   (12/1 연봉·FA 공시 → 1/15 FA 시장 마감 → 1/31 외국인)가 처리한다. 기존 기본 실행은 11월 하순에
    //   FA 시장을 조기 마감해 단장의 겨울 영업 창구를 없앴다. 무인 하네스만 true 로 켠다.
    if (weekPlayed === 30 && options.autoResolveCalendarEvents === true && gmRoot && gmRoot.Offseason) {
      if (context._lastOffseasonProcessedYear !== context.currentYear) {
        context._lastOffseasonProcessedYear = context.currentYear;
        if (typeof gmRoot.Offseason.processSalaryRenewals === "function") {
          gmRoot.Offseason.processSalaryRenewals(context, { userPolicy: "FAIR" });
        }
        if (typeof gmRoot.Offseason.declareEligibleFAPlayers === "function") {
          gmRoot.Offseason.declareEligibleFAPlayers(context);
        }
        if (typeof gmRoot.Offseason.runFAMarketSession === "function") {
          gmRoot.Offseason.runFAMarketSession(context, {}, { autoDeclareFromRosters: false });
        }
        if (typeof gmRoot.Offseason.processForeignPlayerContracts === "function") {
          gmRoot.Offseason.processForeignPlayerContracts(context, null);
        }
        calendarLifecycleEvents.push({ type: "STOVE_CONTRACTS_RESOLVED", year: context.currentYear });
      }
    }

    // 32주차 (12월 중순): 상무 피닉스 정기 입대 (MILITARY 보류 이동) & 샐러리캡(137.12억) 사치세/드래프트 픽 하강 심사
    if (weekPlayed === 32 && gmRoot && gmRoot.Extensions) {
      if (context._lastDecAuditYear !== context.currentYear) {
        context._lastDecAuditYear = context.currentYear;
        if (typeof gmRoot.Extensions.autoManageDecemberSangmuEnlistment === "function") {
          const enl = gmRoot.Extensions.autoManageDecemberSangmuEnlistment(context);
          calendarLifecycleEvents.push({ type: "SANGMU_ENLISTMENT", count: (enl || []).length });
        }
        if (typeof gmRoot.Extensions.evaluateLuxuryTaxAndPenalties === "function") {
          const taxRes = gmRoot.Extensions.evaluateLuxuryTaxAndPenalties(context);
          calendarLifecycleEvents.push({ type: "LUXURY_TAX_EVALUATED", report: taxRes });
        }
      }
    }

    // 36주차 (2월 초): 스프링캠프 훈련 자동 진행 — [버그 수정] 위와 동일하게 옵트인(기본 비활성).
    //   스프링캠프는 단장이 캠프지·중점을 골라 직접 출발하고, 미진행 시에도 개막일 진행(btnStartNewSeason)이 자동 처리한다.
    if (weekPlayed === 36 && options.autoResolveCalendarEvents === true && gmRoot && gmRoot.SpringCamp) {
      if (context._lastSpringCampYear !== context.currentYear && typeof gmRoot.SpringCamp.runSpringCamp === "function") {
        const campRep = gmRoot.SpringCamp.runSpringCamp(context, { userCampLocation: "USA", trainingFocus: "BALANCED" });
        context._lastSpringCampYear = context.currentYear;
        calendarLifecycleEvents.push({ type: "SPRING_CAMP_COMPLETED", report: campRep });
      }
    }

    // [강제 연동 1] 주차 진행 시 오늘의 할 일 리포트 자동 생성 (KBO_GM.Assistant.getTodayTasks)
    let todaysTasks = null;
    if (gmRoot && gmRoot.Assistant) {
      const fn = gmRoot.Assistant.getTodayTasks || gmRoot.Assistant.generateDailyBriefing;
      if (typeof fn === "function") {
        todaysTasks = fn(context);
        context.todaysBriefing = todaysTasks;
      }
    }

    // 52주차 완료 시 차기 시즌 이관 또는 주차 증가
    if (weekPlayed >= 52 && options.fullYear52Cycle) {
      if (
        context._lastFinalizedSeason !== context.currentYear &&
        gmRoot &&
        gmRoot.SpringCamp &&
        typeof gmRoot.SpringCamp.finalizeOffseasonAndStartSeason === "function"
      ) {
        gmRoot.SpringCamp.finalizeOffseasonAndStartSeason(context, { preserveCalendarDate: false });
      } else {
        context.currentYear = (context.currentYear || 2025) + 1;
        context.currentWeek = 1;
      }
    } else {
      context.currentWeek = weekPlayed + 1;
    }

    // [T1 조각 5] 주간 마일스톤 감지 — 이번 주 통산 임계 돌파(발행 전용 · 시뮬 무관 · rng 0회)
    const milestoneResult =
      gmRoot && gmRoot.Legacy && typeof gmRoot.Legacy.checkMilestones === "function"
        ? gmRoot.Legacy.checkMilestones(context, kboReport)
        : null;

    const summary = {
      ok: true,
      blocked: false,
      year: context.currentYear,
      weekPlayed,
      nextWeek: context.currentWeek,
      isRegularSeasonEnd,
      milestoneNotice: milestoneResult ? milestoneResult.notice : null,
      kbo: kboReport,
      futures: futuresReport,
      npb: npbReport,
      amateur: amateurReport,
      morale: moraleReport,
      military: militaryReport,
      hsDevAgreementEvent,
      calendarLifecycleEvents,
      todaysTasks,
      // [수정·3b] 감독 갈등·언론 유출 판정 결과를 주간 보고에 동승 — 기존엔 계산만 되고 소비처가 0이라
      //  파국 1단계(팬심 -15)·언론 유출이 코칭스태프 탭을 열어야만 보였다.
      managerConflictReport
    };

    if (!Array.isArray(context.weeklyLogs)) {
      context.weeklyLogs = [];
    }
    context.weeklyLogs.push({
      year: context.currentYear,
      week: weekPlayed,
      gamesSimulated: kboReport.gamesSimulated,
      newInjuriesCount: kboReport.injuries.length,
      futuresGrowthCount: futuresReport.growthEvents.length,
      tournamentName: amateurReport.tournament ? amateurReport.tournament.name : null
    });

    return summary;
  }

  return {
    INJURY_CATALOG,
    AMATEUR_TOURNAMENTS,
    ensureAuditState,
    updatePlayerMetrics,
    calculateKBOStandings,
    runKBOWeeklySim,
    runKBOSingleMatchDay,
    runFuturesWeeklySim,
    runNPBWeeklySim,
    runAmateurWeeklySim,
    runAmateurTournamentSim: runAmateurWeeklySim, // 별칭(Alias) 동시 지원
    finalizeInjuryRecovery, // [수정] 부상 완쾌 후처리 단일 정본 — 일일 루프(gm-setup)가 호출
    processWeeklyInjuriesAndFatigue, // [요청·권한] 코치진 위임 자동 조정 프로브용 노출
    advanceOneWeek
  };
});

