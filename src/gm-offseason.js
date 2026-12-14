/**
 * KBO 단장 모드 (v1.0) — Step 3-2: FA 시장, 연봉 재계약, 외국인 선수 계약 모듈 (KBO_GM.Offseason)
 * 의존 모듈:
 *   - Step 1-1: /public/gm-schema.js (Player, Team, GMGameContext)
 *   - Step 3-1: /public/gm-draft.js (analyzeTeamNeeds 참조 지원)
 * 실행 환경: Client-Side Standalone (window.KBO_GM.Offseason) & Node/CommonJS 호환
 */

(function (root, factory) {
  const offseasonModule = factory(root.KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM));
  if (typeof globalThis !== "undefined") {
    globalThis.KBO_GM = Object.assign(globalThis.KBO_GM || {}, { Offseason: offseasonModule });
  }
  if (typeof window !== "undefined") {
    window.KBO_GM = Object.assign(window.KBO_GM || {}, { Offseason: offseasonModule });
  }
  if (typeof module === "object" && module.exports) {
    module.exports = offseasonModule;
  }
})(typeof globalThis !== "undefined" ? globalThis : typeof self !== "undefined" ? self : this, function (KBO_GM) {
  "use strict";

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const round100 = (v) => Math.round(v / 100) * 100;
  const MIN_SALARY = 3000; // KBO 최저연봉 3,000만원 — [PDF 9~13] 2027 시즌부터 3,300만 원(KBO_GM.getMinSalary)
  // 연도 인식 최저연봉 폴백 — 계약 체결 지점에서 사용(평가용 상수는 MIN_SALARY 유지)
  const minSalaryOf = (context) =>
    (typeof globalThis !== "undefined" && globalThis.KBO_GM && globalThis.KBO_GM.getMinSalary
      ? globalThis.KBO_GM.getMinSalary(context && context.currentYear)
      : MIN_SALARY);
  const CAREER_SALARY_UNIT = 150; // [논문 반영 2026-10-29] 경력(서비스 타임) 1년당 연봉 프리미엄(만원) — docs/리서치요약_연봉결정요인.md

  // KBO FA 등급별 보상 규정 테이블
  const FA_GRADE_RULES = {
    A: {
      grade: "A",
      protectedCount: 20,      // 20인 보호선수 외 1명 지명
      cashMultiplierWithComp: 2.0, // 보상선수 지명 시 전년도 연봉 200%
      cashOnlyMultiplier: 3.0,     // 금전 보상만 선택 시 전년도 연봉 300%
      desc: "20인 보호선수 외 1명 + 전년도 연봉 200% (또는 연봉 300%)"
    },
    B: {
      grade: "B",
      protectedCount: 25,      // 25인 보호선수 외 1명 지명
      cashMultiplierWithComp: 1.0, // 보상선수 지명 시 전년도 연봉 100%
      cashOnlyMultiplier: 2.0,     // 금전 보상만 선택 시 전년도 연봉 200%
      desc: "25인 보호선수 외 1명 + 전년도 연봉 100% (또는 연봉 200%)"
    },
    C: {
      grade: "C",
      protectedCount: 999,     // 보상선수 없음
      cashMultiplierWithComp: 1.5,
      cashOnlyMultiplier: 1.5,     // 전년도 연봉 150% (보상선수 없음)
      desc: "보상선수 없음 · 전년도 연봉 150%"
    }
  };

  /* ── [요청] 스토브리그 기록 3종 (2026-12 실사례) ──
     · FA 총액 트래커: 사상 첫 단일 스토브 1,000억 시대 — 역대 1위는 2021년 989억
     · 연봉 기록: 같은 연차 최고 연봉 경신 (김도영 6년차 8억)
     · 입단식: 100억 이상 외부 FA 영입 시 팬 환영 이벤트 */
  const FA_STOVE_ALLTIME_RECORD_MANWON = 9890000;
  const FA_WELCOME_MIN_MANWON = 1000000; // 100억
  const SALARY_RECORD_MIN_MANWON = 30000; // 3억

  const stoveKeyOfDate = (dateStr) => {
    const d = String(dateStr || "");
    const y = Number(d.slice(0, 4));
    const m = Number(d.slice(5, 7));
    if (!y || !m) return null;
    return m >= 10 ? y + 1 : y;
  };

  /** 이번 스토브리그 FA 계약 총액 — 역대 기록(989억) 대조 */
  function getStoveFaTotals(context) {
    const stoveYear = getStoveSeasonKey(context);
    const rows = (context && Array.isArray(context.faSignedHistory) ? context.faSignedHistory : []).filter(
      (r) => r && stoveKeyOfDate(r.date) === stoveYear
    );
    const totalManwon = rows.reduce((sum, r) => sum + (Number(r.totalAmount) || 0), 0);
    return {
      stoveYear,
      count: rows.length,
      totalManwon,
      lastDate: rows.map((r) => r.date).filter(Boolean).sort().pop() || null,
      recordManwon: FA_STOVE_ALLTIME_RECORD_MANWON,
      gapManwon: Math.max(0, FA_STOVE_ALLTIME_RECORD_MANWON - totalManwon),
      isRecord: totalManwon > FA_STOVE_ALLTIME_RECORD_MANWON
    };
  }

  /** FA 타결 뒤 호출 — 역대 기록 경신 시 1회 소식 */
  function checkStoveFaRecord(context) {
    if (!context) return null;
    const totals = getStoveFaTotals(context);
    if (!totals.isRecord) return null;
    if (context.stoveFaRecord && context.stoveFaRecord.stoveYear === totals.stoveYear) {
      context.stoveFaRecord.totalManwon = totals.totalManwon;
      return null;
    }
    const headline = `[FA 시장] ${totals.stoveYear} 스토브 총액 ${(totals.totalManwon / 10000).toFixed(1)}억 — 역대 최고(2021년 989억) 경신! (${totals.count}건)`;
    context.stoveFaRecord = { stoveYear: totals.stoveYear, date: context.currentDate || null, totalManwon: totals.totalManwon };
    if (!Array.isArray(context.leagueNews)) context.leagueNews = [];
    context.leagueNews.unshift({ date: context.currentDate || null, type: "FA_STOVE_RECORD", headline, text: headline });
    if (context.leagueNews.length > 200) context.leagueNews.length = 200;
    return { type: "FA_STOVE_RECORD", headline, stoveYear: totals.stoveYear, totalManwon: totals.totalManwon };
  }

  /** 같은 연차 최고 연봉을 넘은 선수만 추린다 (직전 스냅샷 대조) */
  function findSalaryRecords(rows, prevMaxBySeasons) {
    const out = [];
    (rows || []).forEach((row) => {
      const p = row && row.player ? row.player : row;
      if (!p) return;
      const salary = Number(p.salary) || 0;
      const seasons = Number(p.kboSeasons) || 0;
      const prevMax = Number(prevMaxBySeasons && prevMaxBySeasons[seasons]) || 0;
      if (salary < SALARY_RECORD_MIN_MANWON || salary <= prevMax) return;
      out.push({
        playerId: p.id,
        name: p.name,
        pos: p.pos,
        teamName: (row && row.teamName) || "",
        teamId: (row && row.teamId) || null,
        seasons,
        salary,
        prevMax
      });
    });
    return out.sort((a, b) => b.salary - a.salary).slice(0, 3);
  }

  /** 100억 이상 외부 FA 영입 — 입단식·팬심 상승·소식 */
  function maybeHostFaWelcome(context, team, record) {
    if (!context || !team || !record) return null;
    if (record.isRetention) return null;
    const total = Number(record.totalAmount) || 0;
    if (total < FA_WELCOME_MIN_MANWON) return null;
    team.fanRatio = clamp((team.fanRatio || 50) + 3, 0, 100);
    const message = `[입단식] ${team.name}, ${record.playerName} 영입 — ${record.years}년 ${(total / 10000).toFixed(1)}억 · 팬 환영 행사 성료 (팬심 +3)`;
    if (!Array.isArray(context.faWelcomeEvents)) context.faWelcomeEvents = [];
    context.faWelcomeEvents.unshift({
      date: context.currentDate || null,
      teamId: team.id,
      teamName: team.name,
      playerId: record.playerId || null,
      playerName: record.playerName || "",
      totalManwon: total,
      message
    });
    if (context.faWelcomeEvents.length > 50) context.faWelcomeEvents.length = 50;
    if (!Array.isArray(context.leagueNews)) context.leagueNews = [];
    context.leagueNews.unshift({ date: context.currentDate || null, type: "FA_WELCOME", headline: message, text: message });
    if (context.leagueNews.length > 200) context.leagueNews.length = 200;
    return { type: "FA_WELCOME", teamId: team.id, message };
  }

  /* ── [요청] 2026-12 스토브리그 추가 4종 (외인 삭감 양보 · 외인 제도 표결 · 미계약 FA 분기 · 보상선수 서사) ── */

  /** 외인 에이스 자진 삭감 양보 (KIA 네일 200→180만 달러 사례) */
  function requestForeignPayCut(context, team, playerId, cutRatio = 0.1) {
    if (!context || !team) return { ok: false, reason: "구단 정보가 없습니다." };
    const all = typeof team.getAllPlayers === "function" ? team.getAllPlayers() : [];
    const fp = all.find((p) => p && p.id === playerId && p.nationality && p.nationality !== "KOR" && !p.isAsianQuarter);
    if (!fp) return { ok: false, reason: "대상 외국인 선수를 찾을 수 없습니다." };
    const ratio = Number(cutRatio) || 0;
    const year = context.currentYear || 2026;
    const tenure = Math.max(0, year - (fp.teamSinceYear || year));
    const morale = Number.isFinite(Number(fp.morale)) ? Number(fp.morale) : 75;
    if (ratio <= 0 || ratio > 0.15 || (morale < 65 && tenure < 1)) {
      fp.morale = clamp(morale - 8, 0, 100);
      return {
        ok: false,
        playerId: fp.id,
        reason: ratio > 0.15 ? `${fp.name} 선수가 과도한 삭감(${Math.round(ratio * 100)}%)을 거절했습니다. (사기 -8)` : `${fp.name} 선수가 삭감 요청에 난색을 표했습니다. (사기 -8)`
      };
    }
    const oldSalary = Number(fp.salary) || 0;
    const newSalary = Math.max(20000, round100(oldSalary * (1 - ratio)));
    const saved = Math.max(0, oldSalary - newSalary);
    fp.salary = newSalary;
    fp.agreedRenewalSalary = newSalary;
    fp.payCutConcededYear = year;
    const headline = `[외인 양보] ${team.name} ${fp.name}, 샐러리캡 확보 위해 ${(oldSalary / 10000).toFixed(2)}억 → ${(newSalary / 10000).toFixed(2)}억 자진 삭감 (${(saved / 10000).toFixed(2)}억 절감)`;
    if (!Array.isArray(context.foreignConcessionLog)) context.foreignConcessionLog = [];
    context.foreignConcessionLog.unshift({ date: context.currentDate || null, teamId: team.id, playerId: fp.id, playerName: fp.name, oldSalary, newSalary, saved, headline });
    if (context.foreignConcessionLog.length > 50) context.foreignConcessionLog.length = 50;
    if (!Array.isArray(context.leagueNews)) context.leagueNews = [];
    context.leagueNews.unshift({ date: context.currentDate || null, type: "FOREIGN_CONCESSION", headline, text: headline });
    if (context.leagueNews.length > 200) context.leagueNews.length = 200;
    return { ok: true, playerId: fp.id, oldSalary, newSalary, saved, headline };
  }

  /** KBO 이사회 외인 제도 개편 표결 ($4.0M 유지 vs $4.5M 상향) — 스토브 시즌당 1회 */
  function runForeignRuleVote(context, userVote = "EXPAND") {
    if (!context || !Array.isArray(context.kboTeams)) return { ok: false, reason: "리그 정보가 없습니다." };
    const stoveYear = getStoveSeasonKey(context);
    if (context.foreignRuleVote && context.foreignRuleVote.stoveYear === stoveYear) {
      return { ok: false, reason: `${stoveYear} 스토브 외인 제도 개편 표결은 이미 완료되었습니다.` };
    }
    const EXPANDED_CAP = 607500; // $4,500,000
    const BASE_CAP = 540000;     // $4,000,000
    let yesVotes = 0;
    let noVotes = 0;
    // 대형 구단 5곳은 상한 상향, 나머지 4곳은 현행 유지 — 유저 구단 표가 캐스팅 보트가 된다(6표 필요)
    const aiTeams = context.kboTeams
      .filter((t) => t && t.id !== context.userTeamId)
      .sort((a, b) => (Number(b.budget) || 0) - (Number(a.budget) || 0));
    const aiYesCount = Math.max(0, Math.round(aiTeams.length * 0.55));
    const ballots = context.kboTeams.map((t) => {
      const isUser = t.id === context.userTeamId;
      const aiIndex = aiTeams.findIndex((x) => x.id === t.id);
      const voteYes = isUser ? userVote === "EXPAND" : aiIndex >= 0 && aiIndex < aiYesCount;
      if (voteYes) yesVotes += 1;
      else noVotes += 1;
      return { teamId: t.id, teamName: t.name, vote: voteYes ? "EXPAND" : "KEEP" };
    });
    const passed = yesVotes >= Math.ceil(context.kboTeams.length / 2) + 1;
    const newCapManwon = passed ? EXPANDED_CAP : BASE_CAP;
    if (passed) context.foreignCapOverrideManwon = EXPANDED_CAP;
    const headline = passed
      ? `[제도 개편] KBO 이사회 외인 총액 상한 $4.5M(60.8억) 상향 통과 — 찬성 ${yesVotes} · 반대 ${noVotes}`
      : `[제도 개편] KBO 이사회 외인 총액 상한 개편안 부결($4.0M 유지) — 찬성 ${yesVotes} · 반대 ${noVotes}`;
    const result = { ok: true, stoveYear, date: context.currentDate || null, yesVotes, noVotes, passed, newCapManwon, ballots, headline };
    context.foreignRuleVote = result;
    if (!Array.isArray(context.leagueNews)) context.leagueNews = [];
    context.leagueNews.unshift({ date: context.currentDate || null, type: "FOREIGN_RULE_VOTE", headline, text: headline });
    if (context.leagueNews.length > 200) context.leagueNews.length = 200;
    return result;
  }

  /** 미계약 FA 분기 — 사인앤트레이드 / 원소속 헐값 잔류 / 은퇴·독립리그 (2026-12 미계약 13명 적체 사례) */
  function resolveUnsignedFaPaths(context) {
    if (!context || !Array.isArray(context.faPool)) return { ok: false, processed: [] };
    if (!Array.isArray(context.unsignedFaLog)) context.unsignedFaLog = [];
    if (!Array.isArray(context.leagueNews)) context.leagueNews = [];
    const processed = [];
    const pool = context.faPool.slice();
    context.faPool = [];
    pool.forEach((p) => {
      if (!p) return;
      const ovr = typeof p.getTrueOvr === "function" ? p.getTrueOvr() : Number(p.ovr) || 70;
      const age = Number(p.age) || 30;
      const formerTeam = typeof context.getTeam === "function" ? context.getTeam(p.formerTeamId) : (context.kboTeams || []).find((t) => t.id === p.formerTeamId);
      const baseSal = Number(p.salary) || 10000;
      let path = "RETIRE_OR_INDIE";
      let headline = "";
      if (formerTeam && ovr >= 74 && age <= 34) {
        path = "SIGN_AND_TRADE";
        p.teamId = formerTeam.id;
        p.salary = Math.max(minSalaryOf(context), round100(baseSal * 0.8));
        p.contractYears = 1;
        p.signAndTradeEligible = true;
        if (typeof formerTeam.enlistPlayer === "function") formerTeam.enlistPlayer(p);
        else (formerTeam.roster1G || []).push(p);
        headline = `[미계약 FA] ${p.name}(${p.pos}), ${formerTeam.name}과 단년 ${(p.salary / 10000).toFixed(1)}억 사인앤트레이드 추진`;
      } else if (formerTeam && ovr >= 68 && age < 37) {
        path = "CUT_RETAIN";
        p.teamId = formerTeam.id;
        p.salary = Math.max(minSalaryOf(context), round100(baseSal * 0.7));
        p.contractYears = 1;
        if (typeof formerTeam.enlistPlayer === "function") formerTeam.enlistPlayer(p);
        else (formerTeam.roster1G || []).push(p);
        headline = `[미계약 FA] ${p.name}(${p.pos}), 원소속 ${formerTeam.name}과 헐값 단년 ${(p.salary / 10000).toFixed(1)}억 잔류`;
      } else {
        path = "RETIRE_OR_INDIE";
        p.teamId = null;
        p.status = "RETIRED";
        headline = `[미계약 FA] ${p.name}(${p.pos}·${age}세), 끝내 행선지 못 찾아 현역 은퇴/독립리그행`;
      }
      const rec = { date: context.currentDate || null, playerId: p.id, playerName: p.name, teamId: formerTeam ? formerTeam.id : null, path, salary: p.salary || 0, headline };
      processed.push(rec);
      context.unsignedFaLog.unshift(rec);
      context.leagueNews.unshift({ date: context.currentDate || null, type: "UNSIGNED_FA_PATH", headline, text: headline });
    });
    if (context.unsignedFaLog.length > 60) context.unsignedFaLog.length = 60;
    if (context.leagueNews.length > 200) context.leagueNews.length = 200;
    return { ok: true, processed };
  }

  /** FA 보상선수 서사 등록 (지명 직후 호출) */
  function recordCompNarrative(context, info) {
    if (!context || !info || !info.playerId) return null;
    if (!Array.isArray(context.faCompNarratives)) context.faCompNarratives = [];
    const rec = {
      year: context.currentYear || 2026,
      date: context.currentDate || null,
      playerId: info.playerId,
      playerName: info.playerName || "",
      fromTeamId: info.fromTeamId || null,
      toTeamId: info.toTeamId || null,
      forPlayerName: info.forPlayerName || "",
      evaluated: false,
      verdict: null,
      war: null,
      headline: null
    };
    context.faCompNarratives.unshift(rec);
    if (context.faCompNarratives.length > 40) context.faCompNarratives.length = 40;
    return rec;
  }

  /** FA 보상선수 시즌 이후 서사 평가 — WAR 기준 대박/안착/적응 판정 */
  function evaluateCompPlayerNarratives(context) {
    if (!context || !Array.isArray(context.faCompNarratives)) return [];
    const teams = context.kboTeams || [];
    const findTeam = (id) => teams.find((t) => t && t.id === id) || null;
    const results = [];
    context.faCompNarratives.forEach((rec) => {
      if (!rec || rec.evaluated) return;
      const toTeam = findTeam(rec.toTeamId);
      const fromTeam = findTeam(rec.fromTeamId);
      const players = toTeam && typeof toTeam.getAllPlayers === "function" ? toTeam.getAllPlayers() : [];
      const p = players.find((x) => x && x.id === rec.playerId);
      if (!p) return;
      const war = Number((p.stats && p.stats.war) ?? (p.seasonStats && p.seasonStats.war) ?? 0);
      const verdict = war >= 1.5 ? "HIT" : war >= 0.5 ? "SOLID" : "SLOW";
      const label = verdict === "HIT" ? "보상선수 대박" : verdict === "SOLID" ? "즉시전력 안착" : "적응 과제";
      if (verdict === "HIT" && toTeam) {
        toTeam.fanRatio = clamp((toTeam.fanRatio || 50) + 2, 0, 100);
      }
      const headline = `[보상 서사] ${rec.forPlayerName} 보상선수 ${rec.playerName}, ${toTeam ? toTeam.name : rec.toTeamId}에서 WAR ${war.toFixed(1)} — ${label}${verdict === "HIT" && fromTeam ? ` (${fromTeam.name}에 부메랑)` : ""}`;
      rec.evaluated = true;
      rec.verdict = verdict;
      rec.war = +war.toFixed(2);
      rec.headline = headline;
      rec.evalDate = context.currentDate || null;
      if (!Array.isArray(context.leagueNews)) context.leagueNews = [];
      context.leagueNews.unshift({ date: context.currentDate || null, type: "FA_COMP_NARRATIVE", headline, text: headline });
      results.push(rec);
    });
    if (Array.isArray(context.leagueNews) && context.leagueNews.length > 200) context.leagueNews.length = 200;
    return results;
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 1. [요청 1] 기존 선수단 연봉 재계약 & 연봉 조정 위원회 (processSalaryRenewals)
   * ═══════════════════════════════════════════════════════════════════════ */

  /**
   * 선수의 당해 시즌 WAR, 출전 경기 수, 나이, 기존 연봉을 바탕으로 적정 희망 연봉(만원) 산출
   */
  function calculateFairSalary(player) {
    const prevSalary = player.salary || MIN_SALARY;
    // 시즌 전환이 rec 를 리셋한 뒤 1월 재계약이 돌기 때문에, 당해 기록이 비어 있으면 직전 시즌 커리어 기록을 사용한다
    const career = Array.isArray(player.career) ? player.career : [];
    const lastSeason = career.length ? career[career.length - 1] : null;
    const rec =
      (player.rec && (player.rec.g || 0) > 0) || !lastSeason || !lastSeason.rec
        ? player.rec || {}
        : lastSeason.rec;
    const war =
      typeof player.getWar === "function"
        ? rec === player.rec
          ? player.getWar(rec)
          : lastSeason.war != null
          ? lastSeason.war
          : player.getWar(rec)
        : 0;
    const ovr = typeof player.getTrueOvr === "function" ? player.getTrueOvr() : 65;
    const g = rec.g || 0;

    // 육성선수 및 2군 미출전 유망주는 최저연봉~소폭 인상 수준
    if (player.status === "YUKSEONG") {
      return MIN_SALARY;
    }
    if (g < 10 && player.status === "2GUN") {
      if (prevSalary <= 4500) {
        return clamp(round100(prevSalary + (ovr >= 65 ? 300 : 0)), MIN_SALARY, 6000);
      }
      // 고액 연봉자가 1군 출전이 전무하면 최대 25% 삭감 수용
      return Math.max(MIN_SALARY, round100(prevSalary * 0.78));
    }

    // 출전 기록·커리어 모두 없는 선수 — 고령일수록 연봉 동결보다는 감액 (노장 고연봉 방치 방지)
    if (g === 0 && !lastSeason) {
      const decay = player.age >= 33 ? 0.60 : player.age >= 29 ? 0.90 : 1.00;
      return clamp(round100(prevSalary * decay), MIN_SALARY, 720000);
    }

    // 1군 활약 기반 시장 가치 (1 WAR 당 약 7,200만원 + 기본 1군 풀타임 5,000만원)
    const playingTimeFactor = clamp(g / 100, 0.15, 1.15);
    const warBasedValue = Math.max(MIN_SALARY, 3500 + playingTimeFactor * 3500 + Math.max(-0.5, war) * 7200);

    // 누적 타이틀급 스탯 보너스 (타자 20홈런/3할, 투수 10승/20세이브 등)
    let statBonus = 0;
    if (player.type === "pitcher") {
      if ((rec.w || 0) >= 10) statBonus += (rec.w - 9) * 1500;
      if ((rec.sv || 0) >= 20) statBonus += (rec.sv - 18) * 900;
      if ((rec.hld || 0) >= 15) statBonus += (rec.hld - 14) * 500;
    } else {
      if ((rec.hr || 0) >= 20) statBonus += (rec.hr - 18) * 1200;
      if ((rec.rbi || 0) >= 80) statBonus += (rec.rbi - 75) * 250;
    }

    // 경력 프리미엄 [논문 반영 2026-10-29] — 「프로야구 선수의 가치 평가 요인 탐색」(서울대 2018) KBO 2012~16:
    // 경력(입단년수)이 연봉 결정요인(타자 +0.25**·투수 +0.42** 표준화). 서비스 타임 faYears 기반,
    // FA 자격 전 선수는 정확한 경력 · FA 재계약 리셋 케이스는 기존 연봉 관성·FA 프리미엄이 이미 커버(이중 계산 방지).
    // 초년차 2년은 제로섬 캘리브레이션으로 미적용(총액 변동 ≈+1.5% — verify 분포로 관리).
    const careerBonus = clamp((player.faYears || 0) - 2, 0, 10) * CAREER_SALARY_UNIT;

    // 슈퍼스타 프리미엄: OVR 88부터 1점당 +8% (90 → +24%, 95 → +64%) — 스타를 붙잡는 비용을 키워 전력 쏠림을 완화
    const starPremium = 1 + Math.max(0, ovr - 87) * 0.08;
    const rawTarget = (warBasedValue + statBonus + careerBonus) * starPremium * (KBO_GM.SALARY_SCALE || 1.8); // [권고안2 연봉 x1.8]

    // 기존 연봉 관성 반영 (성적이 좋아도 급격한 점프 완화, 성적이 부진하면 15~30% 삭감선 형성)
    let blended;
    if (rawTarget >= prevSalary) {
      blended = prevSalary * 0.42 + rawTarget * 0.58;
    } else {
      // 부진 시 에이징 커브 구간(33세 이상)은 삭감 폭이 더 큼
      const cutResistance = player.age >= 33 ? 0.45 : 0.60;
      // 연봉 대비 실력치가 크게 낮으면(인버션) 삭감 하한을 완화해 고연봉 저성과 방치 방지
      const cutFloor = rawTarget < prevSalary * 0.5 ? 0.50 : 0.68;
      blended = Math.max(prevSalary * cutFloor, prevSalary * cutResistance + rawTarget * (1 - cutResistance));
      // [조사 반영] KBO 규약 제46조 감액 상한: 전년 연봉 2억 이상 -40% / 1억~2억 -30% / 1억 미만 제한 없음
      const legalMaxCut = rawTarget < prevSalary * 0.5 ? 0.55 : prevSalary >= 20000 ? 0.4 : prevSalary >= 10000 ? 0.3 : 1.0; // [규약 46조] 1억 미만은 감액 제한 없음
      blended = Math.max(blended, prevSalary * (1 - legalMaxCut));
    }

    return clamp(round100(blended), MIN_SALARY, 720000);
  }

  /**
   * 전 구단(또는 지정 구단) 연봉 재계약 및 연봉 조정 위원회 일괄 처리
   * @param {GMGameContext} context
   * @param {Object} options
   *   - userOffers: { [playerId]: offeredSalary } (유저 구단 수동 연봉 제시액 맵)
   *   - userPolicy: 'GENEROUS'(후한 협상) | 'FAIR'(적정 협상) | 'AUSTERITY'(긴축 삭감)
   *   - advanceServiceTime: true (기본값, FA 연차 +1 및 다년계약 잔여연수 -1 처리)
   */
  /**
   * 스토브리그 처리 단계 기록 (연봉 재계약 / FA 공시 / 외국인 계약)
   * - 스토브리그 키 = 다가오는 시즌 연도 (10~12월이면 currentYear + 1, 1~9월이면 currentYear)
   * - 유저가 버튼으로 먼저 처리했으면, 일간 진행 엔진의 마감일 자동 처리가 같은 단계를 다시 돌리지 않는다.
   */
  function getStoveSeasonKey(context) {
    const month = Number(String((context && context.currentDate) || "").slice(5, 7)) || 1;
    const year = (context && context.currentYear) || 2025;
    return month >= 10 ? year + 1 : year;
  }

  /**
   * 계약 잔여 연수(contractYears) 규칙
   *   - 매년 연봉 재계약(12/1)이 '방금 끝난 시즌'을 하나 소화한 것으로 보고 1을 뺀다.
   *   - 재계약 직전 값이 1이면 계약 만료 → FA 공시 대상. 2 이상이면 1을 빼고 다음 시즌도 계약 중.
   *   - 게임 첫해 1월 재계약은 게임 시작 전 시즌(2024)을 닫는 것이라 계약 연수를 빼지 않는다.
   */
  function nextDecrementingRenewalKey(context) {
    const key = getStoveSeasonKey(context);
    const pending = isStoveStepDone(context, "serviceTime", key) || isStoveStepDone(context, "salary", key) ? key + 1 : key;
    // [요청] 첫 시즌(firstPlayedSeason — 2024-11-01 시작이면 2025) + 1부터 감차 재계약.
    //  구세이브(firstPlayedSeason 없음)는 기존 startYear 폴백 유지.
    const firstSeason = Number((context && (context.firstPlayedSeason || context.startYear)) || 2025) || 2025;
    return Math.max(pending, firstSeason + 1);
  }

  /** startYear 시즌부터 years 년 계약을 지금 체결할 때 넣어야 할 contractYears */
  function contractYearsFor(context, startYear, years) {
    return Math.max(1, 1 + (Number(startYear) + Number(years) - nextDecrementingRenewalKey(context)));
  }

  function markStoveStep(context, step) {
    if (!context) return;
    if (!context._stoveDone || typeof context._stoveDone !== "object") context._stoveDone = {};
    const key = getStoveSeasonKey(context);
    if (!context._stoveDone[key]) context._stoveDone[key] = {};
    context._stoveDone[key][step] = true;
  }

  function isStoveStepDone(context, step, seasonKey) {
    const key = seasonKey || getStoveSeasonKey(context);
    return Boolean(context && context._stoveDone && context._stoveDone[key] && context._stoveDone[key][step]);
  }

  /**
   * [규약 제12조 ②] FA 자격 크레딧 — 당해 1군 등록일수 + IL 소급(최대 30일)
   *  + 국가대표 포상 포인트(1포인트 = FA 등록일수 1일, 145일 부족분만 소진 — 잔여 포인트는 다음 시즌으로 이월)
   */
  function computeFAServiceCredit(p) {
    const base = (p.serviceDaysThisYear || 0) + Math.min(30, p.ilDaysThisSeason || 0);
    return base + Math.min(p.ntPoints || 0, Math.max(0, 145 - base));
  }

  /**
   * [수정·감사8] 이적 후 배번 중복 방지 — assignNumber는 기존 번호를 존중(멱등)하므로,
   *  새 구단에 같은 번호가 있으면 지우고 재배정한다.
   */
  function claimUniqueNumber(team, player) {
    if (!team || !player || typeof team.assignNumber !== "function") return;
    const roster = [
      ...(team.roster1G || []), ...(team.roster2G || []), ...(team.rosterDev || []),
      ...(team.militaryList || []), ...(team.foreignRehabList || [])
    ];
    if (roster.some((p) => p && p !== player && Number.isInteger(player.number) && p.number === player.number)) {
      delete player.number;
    }
    team.assignNumber(player);
  }

  /**
   * [규약] FA 연차 1시즌 적립 — 1군 등록일수 145일 이상(IL 최대 30일 소급, NT 포인트는 부족분만 소진)
   *  [수정·감사10] 적립 로직을 헬퍼로 분리 — 상무(militaryList)도 입대 전 누적일수로 적립한다.
   */
  function accrueFAYearCredit(p) {
    if (!p) return;
    const serviceCredit = computeFAServiceCredit(p);
    const baseDays = (p.serviceDaysThisYear || 0) + Math.min(30, p.ilDaysThisSeason || 0);
    p.ntPoints = Math.max(0, (p.ntPoints || 0) - Math.min(p.ntPoints || 0, Math.max(0, 145 - baseDays)));
    const reqFaYears = p.origin === "UNIV" ? 7 : 8;
    // [수정·I-04] FA 자격 취득 후(고졸 8 / 대졸 7)는 faYears를 더 이상 누적하지 않음.
    //  196일(28주×7일)로 매년 145일을 쉽게 초과해 faYears가 무제한 누적되던 버그 방지.
    if (serviceCredit >= 145 && (p.faYears || 0) < reqFaYears) p.faYears = (p.faYears || 0) + 1;
  }

  /**
   * [규약 제62조 ②] 보류수당 — 직전 연봉의 300분의 1 × 25% × 보류일수(기본 62일 = 12/1 갱신 마감~1/31 보류기간 종료)
   */
  function calculateHoldoutAllowance(prevSalary, days = 62) {
    return Math.round((prevSalary / 300) * 0.25) * days;
  }

  /**
   * [규약 제62조 ④] 군보류수당 — 매월 말일 지급. 복무 중 선수에게 연봉의 25%(월 최대 1,200만원)를 10개월간 지급한다.
   */
  function processMonthlyAllowances(context) {
    const events = [];
    let militaryTotal = 0;
    if (!context || !Array.isArray(context.kboTeams)) return { ok: false, militaryTotal, events };
    context.kboTeams.forEach((team) => {
      let teamTotal = 0;
      let payers = 0;
      (team.militaryList || []).forEach((mp) => {
        if ((mp.militaryAllowanceMonthsLeft || 0) > 0) {
          const monthly = Math.min(Math.round((mp.salary || 0) * 0.25), 1200);
          teamTotal += monthly;
          mp.militaryAllowanceMonthsLeft -= 1;
          payers += 1;
        }
      });
      if (teamTotal > 0) {
        team.budget = clamp((team.budget || 3000000) - teamTotal, -7500000, 10000000);
        militaryTotal += teamTotal;
        events.push({
          type: "MILITARY_ALLOWANCE",
          message: `[군보류수당] ${team.name} — 복무 중 ${payers}명에게 월 ${(teamTotal / 10000).toFixed(2)}억 원 지급 (연봉 25% · 월 최대 1,200만원 · 10개월)`
        });
      }
    });
    return { ok: true, militaryTotal, events };
  }

  // [협상 v2] FA 옵트아웃·2+1 팀옵션 집행 — faContract.clauses가 있을 때만 분기한다.
  function processContractClauses(context, team, player, stoveKey) {
    const fc = player && player.faContract;
    if (!fc || !fc.clauses) return null;
    const startSeason = Number(fc.startSeason);
    if (!startSeason) return null;
    const elapsed = Number(stoveKey) - startSeason;
    const log = (type, message) => {
      if (!Array.isArray(context.contractClauseLog)) context.contractClauseLog = [];
      context.contractClauseLog.unshift({
        date: context.currentDate || null,
        teamId: team ? team.id : null,
        playerId: player.id,
        playerName: player.name,
        type,
        message
      });
      if (context.contractClauseLog.length > 50) context.contractClauseLog.length = 50;
      return { type, message };
    };

    if (fc.clauses.optOutAfter && elapsed >= fc.clauses.optOutAfter) {
      player.contractYears = 1;
      player.faYears = Math.max(player.faYears || 0, player.origin === "UNIV" ? 7 : 8);
      player.underContractFor = null;
      fc.clauses.optOutAfter = null;
      return log("FA_OPT_OUT", `${player.name} FA 옵트아웃 행사 — 이번 겨울 FA 시장에 나옵니다.`);
    }

    if (fc.clauses.teamOption && elapsed >= 2 && (player.contractYears || 1) <= 1) {
      const fair = calculateFairSalary(player);
      const current = Number(player.salary) || 0;
      const extraYears = fc.clauses.teamOption.extraYears === 2 ? 2 : 1;
      const optionSalary = Math.min(Number(fc.clauses.teamOption.salaryManwon) || current, Math.round(current * 1.1));
      fc.clauses.teamOption = null;
      if (fair > optionSalary) {
        player.salary = optionSalary;
        player.contractYears = extraYears;
        player.underContractFor = stoveKey;
        if (!fc.clauses.noTrade) player.faContract = null;
        return log(
          "TEAM_OPTION_EXERCISED",
          `${player.name} 2+${extraYears} 팀옵션 행사 — 연봉 ${(optionSalary / 10000).toFixed(1)}억으로 ${extraYears}년 더.`
        );
      }
      return log("TEAM_OPTION_DECLINED", `${player.name} 2+${extraYears} 팀옵션 포기 — FA/재계약 절차로 넘깁니다.`);
    }
    return null;
  }

  /**
   * [2027 KBO 규약 분리] 11월 5일 시즌 정산(FA 자격 연차 누적 · 다년계약 연수 차감 · 옵트아웃/팀옵션 판정)
   *  - 연봉 재계약 최종 확정(1월 24일, 규약 제44조)과 분리해 11~1월 연봉 협상 기간을 온전히 보장한다.
   */
  function settleSeasonServiceTime(context, options = {}) {
    if (!context || !Array.isArray(context.kboTeams)) return { ok: false, alreadyDone: false };
    if (isStoveStepDone(context, "serviceTime")) return { ok: true, alreadyDone: true };
    markStoveStep(context, "serviceTime");
    const advanceServiceTime = options.advanceServiceTime !== false;
    const stoveKey = getStoveSeasonKey(context);
    const firstSeason = Number((context && (context.firstPlayedSeason || context.startYear)) || 2025) || 2025;
    const closesPlayedSeason = stoveKey - 1 >= firstSeason;

    context.kboTeams.forEach((team) => {
      const allPlayers = team.getAllPlayers();
      allPlayers.forEach((p) => {
        if (p.nationality && p.nationality !== "KOR") return;
        if (advanceServiceTime) accrueFAYearCredit(p);
        const clauseResult = processContractClauses(context, team, p, stoveKey);
        if (clauseResult && clauseResult.type === "TEAM_OPTION_EXERCISED") return;
        if ((p.contractYears || 1) > 1) {
          if (advanceServiceTime && closesPlayedSeason) {
            p.contractYears -= 1;
          }
          p.underContractFor = stoveKey;
          return;
        }
        p.faContract = null;
      });
    });
    return { ok: true, alreadyDone: false, stoveKey };
  }

  function processSalaryRenewals(context, options = {}) {
    if (!context || !Array.isArray(context.kboTeams)) {
      throw new Error("유효한 GMGameContext 인스턴스가 필요합니다.");
    }
    // [수정·감사] 스토브 창구 가드(비시즌 11~2월만) — 8월 실행이 2025 스토브키를 소모한 뒤 12/1(2026 키)이 재실행되어
    //  한 시즌에 FA 연차가 2회 누적되던 문제를 원천 차단한다(연차 증가·감액 판정은 그 해 비시즌 1회만).
    const mmNow = Number(String(context.currentDate || "").slice(5, 7)) || 12;
    if (!options.ignoreWindow && mmNow >= 3 && mmNow <= 10) {
      return {
        ok: false,
        alreadyDone: false,
        outOfWindow: true,
        reason: "연봉 재계약은 비시즌(11월~1월)에만 일괄 실행할 수 있습니다."
      };
    }
    // 같은 스토브리그에서 이미 처리된 단계면 재실행하지 않는다 (버튼 반복 클릭 시 연봉이 계속 깎이는 문제 방지)
    if (isStoveStepDone(context, "salary")) {
      return {
        year: context.currentYear,
        alreadyDone: true,
        teamRenewalSummaries: {},
        userTeamRenewal: null,
        arbitrationCases: [],
        holdoutEvents: []
      };
    }
    markStoveStep(context, "salary");
    const rng = options.rng || Math.random;
    const userOffers = options.userOffers || {};
    const userPolicy = options.userPolicy || "FAIR";
    const advanceServiceTime = options.advanceServiceTime !== false;
    const stoveKey = getStoveSeasonKey(context);
    // 11월 5일 시즌 정산(serviceTime)이 아직 돌지 않은 경로(조기 일괄 실행·단위 테스트)는 여기서 1회만 정산한다.
    if (!isStoveStepDone(context, "serviceTime")) {
      settleSeasonServiceTime(context, { advanceServiceTime });
    }

    const arbitrationCases = [];
    const holdoutEvents = [];
    const teamRenewalSummaries = {};

    // [요청] 연봉 기록 대조용 직전 스냅샷 — 재계약 후 같은 연차 최고 연봉을 넘었는지 본다
    const salaryPrevMax = {};
    const salaryRows = [];
    context.kboTeams.forEach((t2) => {
      (t2.getAllPlayers ? t2.getAllPlayers() : []).forEach((p2) => {
        if (p2.nationality && p2.nationality !== "KOR") return;
        const seasons = Number(p2.kboSeasons) || 0;
        salaryPrevMax[seasons] = Math.max(salaryPrevMax[seasons] || 0, Number(p2.salary) || 0);
        salaryRows.push({ player: p2, teamName: t2.name, teamId: t2.id });
      });
    });

    context.kboTeams.forEach((team) => {
      const isUserTeam = team.id === context.userTeamId;
      const allPlayers = team.getAllPlayers();

      let prevTotalPayroll = 0;
      let newTotalPayroll = 0;
      let renewedCount = 0;
      let multiYearLockedCount = 0;
      const playerResults = [];

      allPlayers.forEach((p) => {
        prevTotalPayroll += p.salary || MIN_SALARY;

        // 외국인 선수는 processForeignPlayerContracts에서 별도 처리하므로 스킵
        if (p.nationality && p.nationality !== "KOR") {
          newTotalPayroll += p.salary || MIN_SALARY;
          return;
        }

        // 1~2) 다년 계약(FA 잔여 계약·비FA 다년·팀옵션 행사 포함) 중인 선수는 연봉 동결
        if (p.underContractFor === stoveKey || (p.contractYears || 1) > 1) {
          multiYearLockedCount += 1;
          newTotalPayroll += p.salary || MIN_SALARY;
          return;
        }

        // 3) FA 자격 취득 대상자는 연봉 재계약 대신 FA 시장 단계에서 처리
        const reqFaYears = p.origin === "UNIV" ? 7 : 8;
        if ((p.faYears || 0) >= reqFaYears) {
          newTotalPayroll += p.salary || MIN_SALARY;
          return;
        }

        // 4) 일반 단년 계약 대상자 적정 연봉 산출 및 구단 제시액 결정
        // 단장 특성 'NEGOTIATOR'(협상의 달인) 보유 시 유저 구단 선수 요구액 5% 절감 보정
        const oldSalary = p.salary || MIN_SALARY;
        const rawFairSalary = calculateFairSalary(p);
        // 부서 팀장 위임 시엔 팀장 협상력 계수(options.negotiationDiscount)를 우선한다(스펙 §93) — 없으면 기존 경로 그대로
        const negDiscount =
          isUserTeam && options.negotiationDiscount > 0
            ? options.negotiationDiscount
            : isUserTeam &&
                ((context.gmProfile && context.gmProfile.trait === "NEGOTIATOR") || context.negotiationDiscount > 0)
              ? context.negotiationDiscount || 0.05
              : 0;
        const fairSalary =
          negDiscount > 0 ? Math.max(minSalaryOf(context), round100(rawFairSalary * (1 - negDiscount))) : rawFairSalary;

        let clubOffer = fairSalary;
        if (isUserTeam && userOffers[p.id] != null) {
          clubOffer = Math.max(minSalaryOf(context), round100(Number(userOffers[p.id])));
        } else if (isUserTeam) {
          if (userPolicy === "GENEROUS") clubOffer = round100(fairSalary * 1.06);
          else if (userPolicy === "AUSTERITY") clubOffer = Math.max(minSalaryOf(context), round100(fairSalary * 0.80));
        } else {
          // AI 구단은 예산 여유에 따라 적정가의 94% ~ 103% 제시
          const budgetRatio = team.budget > 3500000 ? 1.01 : 0.96; // [스케일업 x2.5]
          clubOffer = Math.max(minSalaryOf(context), round100(fairSalary * budgetRatio));
        }

        const offerRatio = clubOffer / Math.max(1, fairSalary);
        let finalSalary = clubOffer;
        let statusNote = "원만 타결";

        // 과도한 삭감 제시 시 (적정 요구액의 84% 미만 제시): 불만 폭증 & 연봉 조정 위원회 회부 또는 캠프 불참
        if (offerRatio < 0.84 && fairSalary >= 5000) {
          const playerDemand = round100(fairSalary * 1.05);
          p.discontent = clamp((p.discontent || 0) + Math.round((1 - offerRatio) * 100), 0, 100);

          // [2027 개정 규약] 연봉중재 절차 — 1/10 18:00 신청 마감 후 1/23 위원회 최종 판정 마감. 신청 시점에는 잠정 연봉(구단 제시액)만 적용한다.
          if (p.faYears >= 3 && rng() < 0.65) {
            finalSalary = clubOffer;
            statusNote = "연봉중재 신청(1월 23일 판정 마감)";
            p.arbitrationPending = true;
            if (!Array.isArray(context.pendingArbitrationCases)) context.pendingArbitrationCases = [];
            const pendingCase = makeArbitrationCase({
              context,
              team,
              player: p,
              oldSalary,
              fairSalary,
              clubOffer,
              playerDemand
            });
            context.pendingArbitrationCases.push(pendingCase);
            arbitrationCases.push(pendingCase);
          } else {
            // 연봉조정 미신청 시 스프링캠프 불참(Holdout) 이벤트 발생
            finalSalary = round100((clubOffer + fairSalary) / 2);
            statusNote = "협상 난항(스프링캠프 지각 합류)";
            // [규약 제62조] 보류수당 — 직전 연봉의 300분의 1 × 25% × 보류일수.
            //  보류기간 12/1(갱신 마감)~1/31 = 62일. 매월 말일 지급(12·1월)을 갱신 시점 일괄 정산으로 단순화하고,
            //  재계약 약정 연봉에서 기지급 보류수당을 공제한다(제62조 ⑤).
            const holdoutAllowance = calculateHoldoutAllowance(oldSalary);
            team.budget = clamp((team.budget || 3000000) - holdoutAllowance, -7500000, 10000000);
            finalSalary = Math.max(minSalaryOf(context), finalSalary - holdoutAllowance);
            // [수정·감사] 규약 제46조 감액 상한(하한)을 최종 타결액에도 적용 — 기존엔 적정가 산정에만 적용돼
            //  Holdout 타결액이 법정 하한(prev×(1−상한))을 밑돌 수 있었다(실측 -42.8% vs 상한 -40%).
            const holdoutCutCap = oldSalary >= 20000 ? 0.4 : oldSalary >= 10000 ? 0.3 : 1.0;
            finalSalary = Math.max(finalSalary, round100(oldSalary * (1 - holdoutCutCap)));
            p.cond = 0.90;
            p.fatigue = clamp((p.fatigue || 0) + 22, 0, 100);

            holdoutEvents.push({
              teamId: team.id,
              teamName: team.name,
              playerId: p.id,
              playerName: p.name,
              pos: p.pos,
              oldSalary,
              clubOffer,
              settledSalary: finalSalary,
              allowanceManwon: holdoutAllowance,
              holdoutDays: 62,
              effect: `스프링캠프 불참으로 시즌 초반 컨디션 저하(0.90) 및 피로도(+22) · 보류수당 ${holdoutAllowance}만원 지급(약정 연봉 공제)`
            });
          }
        }

        p.salary = Math.max(minSalaryOf(context), finalSalary);
        p.contractYears = 1;
        renewedCount += 1;
        newTotalPayroll += p.salary;

        playerResults.push({
          playerId: p.id,
          name: p.name,
          pos: p.pos,
          war: typeof p.getWar === "function" ? p.getWar() : 0,
          oldSalary,
          newSalary: p.salary,
          diff: p.salary - oldSalary,
          statusNote
        });
      });

      // [수정·감사10] 상무(militaryList) FA 연차 적립 — getAllPlayers()에 없어 입대 당해 시즌 연차가 누락됐다.
      //  복무 연도(등록일수 0)만 제외 — 12월 입대자도 당해 등록일수·NT 포인트로 정상 적립한다.
      if (advanceServiceTime) {
        const processedIds = new Set(allPlayers.map((p) => p.id));
        (team.militaryList || []).forEach((p) => {
          if (!p || processedIds.has(p.id)) return;
          const baseDays = (p.serviceDaysThisYear || 0) + Math.min(30, p.ilDaysThisSeason || 0);
          if (baseDays > 0) accrueFAYearCredit(p);
        });
      }

      // 과도한 연봉 삭감으로 분쟁이 많으면 팬 민심 소폭 하락 및 선수단 집단 항명(SQUAD_REBELLION) 판정
      if (isUserTeam && holdoutEvents.filter((h) => h.teamId === team.id).length >= 3) {
        team.fanRatio = clamp(team.fanRatio - 4, 0, 100);
      }

      let squadRebellionReport = null;
      const gmRoot =
        KBO_GM ||
        (typeof globalThis !== "undefined" && globalThis.KBO_GM) ||
        (typeof window !== "undefined" && window.KBO_GM);
      if (
        isUserTeam &&
        gmRoot &&
        gmRoot.RealisticGM &&
        typeof gmRoot.RealisticGM.evaluateSquadRebellion === "function"
      ) {
        squadRebellionReport = gmRoot.RealisticGM.evaluateSquadRebellion(context, team.id, {
          prevTotalPayroll,
          newTotalPayroll,
          playerResults,
          userPolicy
        });
      }

      teamRenewalSummaries[team.id] = {
        teamId: team.id,
        teamName: team.name,
        renewedCount,
        multiYearLockedCount,
        prevTotalPayroll,
        newTotalPayroll,
        payrollDelta: newTotalPayroll - prevTotalPayroll,
        topRaises: playerResults.slice().sort((a, b) => b.diff - a.diff).slice(0, 5),
        topCuts: playerResults.slice().sort((a, b) => a.diff - b.diff).slice(0, 5),
        squadRebellionReport
      };
    });

    // [요청] 같은 연차 최고 연봉 경신 소식 (2026 실사례: 김도영 6년차 8억)
    const salaryRecords = findSalaryRecords(salaryRows, salaryPrevMax);
    if (salaryRecords.length) {
      if (!Array.isArray(context.salaryRecordLog)) context.salaryRecordLog = [];
      if (!Array.isArray(context.leagueNews)) context.leagueNews = [];
      salaryRecords.forEach((r) => {
        const headline = `[연봉 기록] ${r.teamName} ${r.name}, ${r.seasons}년차 최고 연봉 ${(r.salary / 10000).toFixed(2)}억 — 종전 ${(r.prevMax / 10000).toFixed(2)}억 경신`;
        context.salaryRecordLog.unshift({ ...r, date: context.currentDate || null, headline });
        context.leagueNews.unshift({ date: context.currentDate || null, type: "SALARY_RECORD", headline, text: headline });
      });
      if (context.salaryRecordLog.length > 50) context.salaryRecordLog.length = 50;
      if (context.leagueNews.length > 200) context.leagueNews.length = 200;
    }

    return {
      year: context.currentYear,
      teamRenewalSummaries,
      userTeamRenewal: teamRenewalSummaries[context.userTeamId] || null,
      arbitrationCases,
      holdoutEvents,
      salaryRecords
    };
  }

  /**
   * [규약] 1월 30일 연봉조정위원회 판정 — 12월에 접수된 중재 케이스를 일괄 심사한다.
   *  - 신청 시점에는 잠정 연봉(구단 제시액)만 적용하고, 판정일에 최종 연봉과 구단 승소 후유증을 반영한다.
   *  - 적정가(fairSalary)에 더 가까운 쪽의 손을 들어주며, 구단 제시액이 적정가의 75% 미만이면 선수 승.
   */
  function processArbitrationHearings(context) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const pending = Array.isArray(context.pendingArbitrationCases) ? context.pendingArbitrationCases.slice() : [];
    const decidedCases = [];
    pending.forEach((c) => {
      const team = context.getTeam(c.teamId);
      const p = team && team.getAllPlayers().find((x) => x.id === c.playerId);
      if (!p) return;
      // [수정·감사6] 접수 후 다년계약으로 전환된 선수(비FA 재계약 등)는 무효 — 판결이 계약을 1년으로 붕괴시켰다.
      if (isMultiYearLocked(p)) {
        delete p.arbitrationPending;
        decidedCases.push({
          ...c,
          status: "INVALID_MULTIYEAR",
          decidedDate: context.currentDate,
          winner: null
        });
        return;
      }
      const clubGap = Math.abs(c.fairSalary - c.clubOffer);
      const playerGap = Math.abs(c.playerDemand - c.fairSalary);
      const playerWon = playerGap <= clubGap || c.clubOffer / Math.max(1, c.fairSalary) < 0.75;
      const finalSalary = Math.max(minSalaryOf(context), playerWon ? c.playerDemand : c.clubOffer);
      p.salary = finalSalary;
      p.contractYears = 1;
      delete p.arbitrationPending;
      if (!playerWon) {
        // 구단이 이겼더라도 선수 사기 저하 및 스프링캠프 지각 합류(피로도/컨디션 페널티)
        p.cond = 0.92;
        p.fatigue = clamp((p.fatigue || 0) + 18, 0, 100);
      }
      decidedCases.push({
        ...c,
        status: "DECIDED",
        decidedDate: context.currentDate,
        finalSalary,
        winner: playerWon ? "PLAYER" : "CLUB"
      });
    });
    context.pendingArbitrationCases = [];
    if (!Array.isArray(context.arbitrationResults)) context.arbitrationResults = [];
    context.arbitrationResults = decidedCases.concat(context.arbitrationResults).slice(0, 100);
    return { ok: true, decidedCount: decidedCases.length, cases: decidedCases };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 2. [KBO_GM.FA] KBO FA 계약 전수조사 연구 보고서 기반 정량 산정 & 로지스틱 협상 모듈
   * ───────────────────────────────────────────────────────────────────────
   * - PART 1. FA 등급 판정 및 보상 리스크 산정 (KBO_GM.FA.determineGrade)
   * - PART 2. FA 선수의 요구 가치 산정 방정식 (KBO_GM.FA.calculateTargetValuation)
   * - PART 3. 계약금(Down Payment) 및 보장/옵션 분할 알고리즘 (KBO_GM.FA.breakdownContract)
   * - PART 4. AI 선수의 오퍼 수용 확률 로지스틱 모델 (KBO_GM.FA.evaluateOfferAcceptance)
   * ═══════════════════════════════════════════════════════════════════════ */

  // [보강 1안] FA도 트레이드·AI와 같은 순잉여가치 단일 통화 상수를 공유한다 (gm-schema 정본, pre-scale 70,000만원).
  const WAR_UNIT_VALUE_MANWON = (KBO_GM && KBO_GM.WAR_VALUE_MANWON) || 70000 * (KBO_GM.SALARY_SCALE || 1.8);

  const GRADE_PREMIUM_FACTORS = {
    A: 1.20, // A등급: 1.20 (프리미엄, 30억~150억 캡)
    B: 0.70, // B등급: 0.70 (B등급 할인, 10억~60억 캡)
    C: 0.30  // C등급: 0.30 (C등급 대폭 할인, 2억~15억 하드 캡)
  };

  /**
   * 선수의 최근 3개년 평균 연봉 산출 (만원 단위)
   */
  function get3YearAverageSalaryManwon(player) {
    if (!player) return 10000;
    if (Array.isArray(player.salaryHistory3Yr) && player.salaryHistory3Yr.length >= 3) {
      const s = player.salaryHistory3Yr.slice(0, 3).map((x) => Number(x) || 18000);
      return round100((s[0] + s[1] + s[2]) / 3);
    }
    const s1 = Number(player.salary_t1 || player.salary) || 21600;
    const s2 = Number(player.salary_t2) || round100(s1 * 0.92);
    const s3 = Number(player.salary_t3) || round100(s1 * 0.85);
    return round100((s1 + s2 + s3) / 3);
  }

  /**
   * 유망주/후보 선수 1인의 OVR/Potential 기반 재정 환산 가치(만원) 산출
   * (영입 구단 팜 내 21위 또는 26위 보상선수 유출 페널티 가치 계산용)
   */
  function convertProspectToManwonValue(player) {
    if (!player) return 35000;
    const ovr = typeof player.getTrueOvr === "function" ? player.getTrueOvr() : Number(player.ovr) || 68;
    const pot = Number(player.potential) || ovr + 5;
    const age = Number(player.age) || 24;
    const compositeScore = ovr * 0.55 + pot * 0.45 + Math.max(0, 27 - age) * 1.35;
    // OVR/Potential 환산액 (만원 단위): 예) 21위급 유망주(점수 ~76) → 약 6.5억~11억 원, 26위급 후보(점수 ~71) → 약 3.5억~6억 원
    const estimatedValue = Math.max(27000, round100((compositeScore - 58) * 7560));
    return estimatedValue;
  }

  /**
   * 외부 영입 시 보상선수 + 보상금 합산 페널티 가치(Penalty_comp, 만원 단위) 연산
   * - A등급: 원소속 구단 보상금(200%) + 영입 구단 팜 내 21위 유망주 가치(OVR/Potential 환산액)
   * - B등급: 원소속 구단 보상금(100%) + 영입 구단 팜 내 26위 후보 자원 가치
   * - C등급: 원소속 구단 보상금(150%) 단독
   */
  function calculateCompensationPenalty(player, faGrade = "B", signingTeamOrContext = null) {
    const prevSalary = Number(player && (player.salary || (player.faProfile && player.faProfile.prevSalary))) || 36000;
    const grade = ["A", "B", "C"].includes(faGrade) ? faGrade : "B";

    let signingTeam = null;
    if (signingTeamOrContext) {
      if (typeof signingTeamOrContext.getAllPlayers === "function" || Array.isArray(signingTeamOrContext.roster1G)) {
        signingTeam = signingTeamOrContext;
      } else if (typeof signingTeamOrContext.getUserTeam === "function") {
        signingTeam = signingTeamOrContext.getUserTeam();
      }
    }

    // 원소속 구단 재계약(잔류)인 경우 보상 페널티 0
    if (signingTeam && player && player.formerTeamId && signingTeam.id === player.formerTeamId) {
      return {
        faGrade: grade,
        isRetention: true,
        prevSalaryManwon: prevSalary,
        cashMultiplier: 0,
        cashCompensationManwon: 0,
        targetRosterRank: null,
        exposedProspect: null,
        prospectValueManwon: 0,
        totalPenaltyManwon: 0
      };
    }

    let rankedRoster = [];
    if (signingTeam) {
      const pool = (
        typeof signingTeam.getAllPlayers === "function"
          ? signingTeam.getAllPlayers()
          : [...(signingTeam.roster1G || []), ...(signingTeam.roster2G || [])]
      ).filter((p) => !p.nationality || p.nationality === "KOR");

      rankedRoster = pool.slice().sort((a, b) => {
        const ovrA = typeof a.getTrueOvr === "function" ? a.getTrueOvr() : a.ovr || 68;
        const ovrB = typeof b.getTrueOvr === "function" ? b.getTrueOvr() : b.ovr || 68;
        const scoreA = ovrA * 0.60 + (a.potential || 72) * 0.40 - Math.max(0, (a.age || 26) - 30) * 1.5;
        const scoreB = ovrB * 0.60 + (b.potential || 72) * 0.40 - Math.max(0, (b.age || 26) - 30) * 1.5;
        return scoreB - scoreA;
      });
    }

    if (grade === "A") {
      const cashComp = round100(prevSalary * 2.0); // 전년도 연봉 200%
      const rank21Player = rankedRoster[20] || rankedRoster[rankedRoster.length - 1] || null;
      const prospectVal = rank21Player ? convertProspectToManwonValue(rank21Player) : 135000; // 21위 유망주 기본 환산가 7.5억
      return {
        faGrade: "A",
        isRetention: false,
        prevSalaryManwon: prevSalary,
        cashMultiplier: 2.0,
        cashCompensationManwon: cashComp,
        targetRosterRank: 21,
        exposedProspect: rank21Player
          ? {
              playerId: rank21Player.id,
              name: rank21Player.name,
              pos: rank21Player.pos,
              age: rank21Player.age,
              ovr: typeof rank21Player.getTrueOvr === "function" ? rank21Player.getTrueOvr() : rank21Player.ovr || 72,
              potential: rank21Player.potential || 80
            }
          : { name: "팜 내 21위 유망주", pos: "P/IF", age: 22, ovr: 72, potential: 82 },
        prospectValueManwon: prospectVal,
        totalPenaltyManwon: cashComp + prospectVal
      };
    }

    if (grade === "B") {
      const cashComp = round100(prevSalary * 1.0); // 전년도 연봉 100%
      const rank26Player = rankedRoster[25] || rankedRoster[rankedRoster.length - 1] || null;
      const prospectVal = rank26Player ? convertProspectToManwonValue(rank26Player) : 75600; // 26위 후보 자원 기본 환산가 4.2억
      return {
        faGrade: "B",
        isRetention: false,
        prevSalaryManwon: prevSalary,
        cashMultiplier: 1.0,
        cashCompensationManwon: cashComp,
        targetRosterRank: 26,
        exposedProspect: rank26Player
          ? {
              playerId: rank26Player.id,
              name: rank26Player.name,
              pos: rank26Player.pos,
              age: rank26Player.age,
              ovr: typeof rank26Player.getTrueOvr === "function" ? rank26Player.getTrueOvr() : rank26Player.ovr || 69,
              potential: rank26Player.potential || 76
            }
          : { name: "팜 내 26위 후보 자원", pos: "RP/OF", age: 25, ovr: 69, potential: 75 },
        prospectValueManwon: prospectVal,
        totalPenaltyManwon: cashComp + prospectVal
      };
    }

    // C등급: 보상선수 없음 + 원소속 구단 보상금(150%) 단독
    const cashCompC = round100(prevSalary * 1.5);
    return {
      faGrade: "C",
      isRetention: false,
      prevSalaryManwon: prevSalary,
      cashMultiplier: 1.5,
      cashCompensationManwon: cashCompC,
      targetRosterRank: null,
      exposedProspect: null,
      prospectValueManwon: 0,
      totalPenaltyManwon: cashCompC
    };
  }

  /**
   * [PART 1] FA 등급 판정 및 보상 리스크 산정 (KBO_GM.FA.determineGrade)
   * 1. 3개년 평균 연봉 및 리그/구단 순위에 따라 A, B, C 등급을 정밀 판정:
   *    - A등급: 최초 취득(faCount === 1) AND 구단 1~3위 AND 리그 1~30위. (보상: 20인 외 1명 + 연봉 200%)
   *    - B등급: 최초 취득(구단 4~10위 AND 리그 31~60위) OR 재취득(직전 A/B등급). (보상: 25인 외 1명 + 연봉 100%)
   *    - C등급: 구단 11위 이하 OR 리그 61위 이하 OR 만 35세 이상 신규 OR 3회차 이상. (보상: 보상선수 없음 + 연봉 150%)
   * 2. 외부 영입 시 보상선수 페널티 가치(Penalty_comp) 연산 포함
   */
  function hasActiveNonFA(p) {
    return Boolean(p && p.nonFAContract && p.nonFAContract.active);
  }
  function hasActiveFA(p) {
    return Boolean(p && p.faContract && Number(p.contractYears || 0) > 1);
  }

  // [복잡도·감사7] 다년 잠김 판정 — 조정위 소비처 3곳(여기·gm-extensions·gm-ui)이 동일식 복제 중.
  //  단일 술어로 통일해 규정 변경 시 3곳 드리프트 원천 차단(판정 결과 비트 단위 동일).
  function isMultiYearLocked(p) {
    return Boolean(p && ((p.contractYears || 1) > 1 || (p.nonFAContract && p.nonFAContract.active)));
  }

  // [복잡도·감사7] 조정위 일괄 판정 요약 — 2곳(advanceDays·단장실 위임)이 승패 산식을 복제하며
  //  winner:null(무효)을 구단 승으로 흡수했다. PLAYER/CLUB만 승패로 집계, 무효는 별도 한 줄(정보 증가).
  function summarizeArbitrationCases(rep, header) {
    const cases = Array.isArray(rep && rep.cases) ? rep.cases : [];
    const n = rep && rep.decidedCount != null ? rep.decidedCount : cases.length;
    const playerWins = cases.filter((c) => c && c.winner === "PLAYER").length;
    const invalidN = cases.filter((c) => c && c.status === "INVALID_MULTIYEAR").length;
    return `${header} 접수 ${n}건 판정 — 선수 승 ${playerWins}건 · 구단 승 ${n - playerWins - invalidN}건${
      invalidN ? ` · 무효(다년 전환) ${invalidN}건` : ""
    }`;
  }

  // [복잡도·감사7] 조정위 접수 케이스 리터럴 14필드 ×2(12월 접수·패키지 협상 결렬) → 팩토리 1개.
  //  source가 있을 때만 키를 넣어 기존 저장 형태를 비트 단위로 유지.
  function makeArbitrationCase({ context, team, player, oldSalary, fairSalary, clubOffer, playerDemand, source }) {
    const c = {
      status: "PENDING",
      filedDate: context && context.currentDate,
      teamId: team && team.id,
      teamName: team && team.name,
      playerId: player && player.id,
      playerName: player && player.name,
      pos: player && player.pos,
      oldSalary,
      fairSalary,
      clubOffer,
      playerDemand,
      finalSalary: null,
      winner: null
    };
    if (source) c.source = source;
    return c;
  }

  function determineGrade(player, contextOrOptions = {}) {
    if (!player) {
      throw new Error("FA 등급 판정을 위해 유효한 player 객체가 필요합니다.");
    }

    const opts = contextOrOptions || {};
    const isContext = Array.isArray(opts.kboTeams);
    const context = isContext ? opts : opts.context || null;

    const age = Number(player.age) || 29;
    const avgSalary3Yr = Number(opts.avgSalary3Yr) || get3YearAverageSalaryManwon(player);
    const faCount = Math.max(1, Number(opts.faCount || player.faCount || (age >= 34 ? 2 : 1)));
    const prevGrade = String(opts.prevGrade || player.prevFaGrade || "B").toUpperCase();

    // 구단 내 연봉 순위(clubSalaryRank) 및 리그 전체 연봉 순위(leagueSalaryRank) 계산
    let clubSalaryRank = opts.clubSalaryRank != null ? Number(opts.clubSalaryRank) : null;
    let leagueSalaryRank = opts.leagueSalaryRank != null ? Number(opts.leagueSalaryRank) : null;

    if ((clubSalaryRank == null || leagueSalaryRank == null) && context && Array.isArray(context.kboTeams)) {
      const homeTeamId = player.formerTeamId || player.teamId || context.userTeamId;
      const homeTeam = context.kboTeams.find((t) => t.id === homeTeamId);

      if (clubSalaryRank == null && homeTeam) {
        const clubDomestics = [
          ...(homeTeam.roster1G || []),
          ...(homeTeam.roster2G || []),
          player
        ]
          // [규약 제172조 ①] 기존 FA계약선수·비FA 다년계약 선수의 연봉은 등급 산정 순위에서 제외
          .filter((p, idx, arr) => (!p.nationality || p.nationality === "KOR") && arr.findIndex((x) => x.id === p.id) === idx && (p.id === player.id || (!hasActiveNonFA(p) && !hasActiveFA(p))))
          .sort((a, b) => get3YearAverageSalaryManwon(b) - get3YearAverageSalaryManwon(a));
        const cIdx = clubDomestics.findIndex((p) => p.id === player.id);
        clubSalaryRank = cIdx >= 0 ? cIdx + 1 : 6;
      }

      if (leagueSalaryRank == null) {
        const leagueDomestics = [];
        context.kboTeams.forEach((t) => {
          [...(t.roster1G || []), ...(t.roster2G || [])].forEach((p) => {
            if ((!p.nationality || p.nationality === "KOR") && (p.id === player.id || (!hasActiveNonFA(p) && !hasActiveFA(p)))) leagueDomestics.push(p);
          });
        });
        if (!leagueDomestics.some((p) => p.id === player.id)) {
          leagueDomestics.push(player);
        }
        leagueDomestics.sort((a, b) => get3YearAverageSalaryManwon(b) - get3YearAverageSalaryManwon(a));
        const lIdx = leagueDomestics.findIndex((p) => p.id === player.id);
        leagueSalaryRank = lIdx >= 0 ? lIdx + 1 : 35;
      }
    }

    // context 없이 단독 호출된 경우 3년 평균 연봉 및 OVR 기반으로 구단/리그 연봉 순위 정밀 추정
    if (clubSalaryRank == null || leagueSalaryRank == null) {
      const ovr = typeof player.getTrueOvr === "function" ? player.getTrueOvr() : Number(player.ovr) || 74;
      if (avgSalary3Yr >= 75600 || ovr >= 81) {
        if (clubSalaryRank == null) clubSalaryRank = 2;
        if (leagueSalaryRank == null) leagueSalaryRank = 15;
      } else if (avgSalary3Yr >= 18000 || ovr >= 73) {
        if (clubSalaryRank == null) clubSalaryRank = 6;
        if (leagueSalaryRank == null) leagueSalaryRank = 42;
      } else {
        if (clubSalaryRank == null) clubSalaryRank = 13;
        if (leagueSalaryRank == null) leagueSalaryRank = 72;
      }
    }

    let grade = "B";
    let gradeReason = "";

    // [2026-11 실제 FA 공시 등급] 2027 KBO FA 공식 등급(A/B/C) 우선 적용 (2027년 1월 스토브리그 연장 포함)
    if (player.fa2026Grade && (!context || getStoveSeasonKey(context) === 2027)) {
      grade = String(player.fa2026Grade).toUpperCase();
      gradeReason = `2027 KBO FA 공식 공시 ${grade}등급`;
    } else if (faCount >= 3) {
      grade = "C";
      gradeReason = `FA ${faCount}회차 이상 다회 취득자 (자동 C등급)`;
    } else if (faCount === 2) {
      if (prevGrade === "C") {
        grade = "C";
        gradeReason = `재취득(2회차)이나 직전 FA C등급 해당자 → C등급 유지`;
      } else {
        grade = "B";
        gradeReason = `FA 재취득(2회차, 직전 ${prevGrade}등급) → B등급`;
      }
    } else if (age >= 35) {
      grade = "C";
      gradeReason = `만 35세 이상(${age}세) 신규 FA 자격 취득자 (자동 C등급)`;
    } else {
      // 3) 신규 FA: 구단 순위·전체 순위 요건 모두 충족 시 해당 등급, 불일치 시 한 단계 하향. 단, A순위+C순위 조합은 B등급
      const clubTier = clubSalaryRank <= 3 ? "A" : clubSalaryRank <= 10 ? "B" : "C";
      const leagueTier = leagueSalaryRank <= 30 ? "A" : leagueSalaryRank <= 60 ? "B" : "C";
      if (clubTier === "A" && leagueTier === "A") {
        grade = "A";
        gradeReason = `최초 FA 취득 & 3개년 평균연봉 구단 ${clubSalaryRank}위(1~3위)·리그 ${leagueSalaryRank}위(1~30위) → A등급`;
      } else if (
        (clubTier === "A" && leagueTier === "C") ||
        (clubTier === "C" && leagueTier === "A")
      ) {
        grade = "B";
        gradeReason = `최초 FA 취득 & 구단 ${clubSalaryRank}위(${clubTier}순위)·리그 ${leagueSalaryRank}위(${leagueTier}순위) — A+C 예외 적용 → B등급`;
      } else if (clubTier === "C" || leagueTier === "C") {
        grade = "C";
        gradeReason = `3개년 평균연봉 구단 ${clubSalaryRank}위(${clubTier}순위) / 리그 ${leagueSalaryRank}위(${leagueTier}순위) → C등급`;
      } else {
        grade = "B";
        gradeReason = `최초 FA 취득 & 3개년 평균연봉 구단 ${clubSalaryRank}위(${clubTier}순위)·리그 ${leagueSalaryRank}위(${leagueTier}순위) → B등급`;
      }
    }

    const signingTeamRef = opts.signingTeam || context || null;
    const penaltyComp = calculateCompensationPenalty(player, grade, signingTeamRef);

    return {
      grade,
      faGrade: grade,
      faCount,
      prevGrade,
      age,
      avgSalary3YrManwon: avgSalary3Yr,
      clubSalaryRank,
      leagueSalaryRank,
      rule: FA_GRADE_RULES[grade],
      gradeReason,
      Penalty_comp: penaltyComp.totalPenaltyManwon,
      compensationPenalty: penaltyComp
    };
  }

  /**
   * FA 요구 가치 산정 (C등급 70억 버그 수정판)
   * 단위: 만원 (100억 = 1,000,000만 원)
   */
  function calculateTargetValuation(player, gradeOrOptions = null, context = null) {
    if (!player) {
      throw new Error("유효한 player 객체가 필요합니다.");
    }

    const opts = typeof gradeOrOptions === "object" && gradeOrOptions !== null ? gradeOrOptions : {};
    const resolvedGrade =
      typeof gradeOrOptions === "string"
        ? gradeOrOptions.toUpperCase()
        : opts.grade
        ? String(opts.grade).toUpperCase()
        : determineGrade(player, context || opts).grade;

    const faGrade = ["A", "B", "C"].includes(resolvedGrade) ? resolvedGrade : "C";

    const recs = player.career || [];
    const lastRec = recs.length > 0 ? recs[recs.length - 1] : null;
    const prevRec1 = recs.length > 1 ? recs[recs.length - 2] : null;
    const prevRec2 = recs.length > 2 ? recs[recs.length - 3] : null;

    const fallbackWar =
      typeof player.getWar === "function" && player.getWar() > 0
        ? player.getWar()
        : Number(player.war) > 0
        ? Number(player.war)
        : 1.0;

    const t1 =
      opts.WAR_t1 != null
        ? Number(opts.WAR_t1)
        : lastRec && lastRec.war != null
        ? Number(lastRec.war)
        : Array.isArray(player.warHistory) && player.warHistory[0] != null
        ? Number(player.warHistory[0])
        : fallbackWar;
    const t2 =
      opts.WAR_t2 != null
        ? Number(opts.WAR_t2)
        : prevRec1 && prevRec1.war != null
        ? Number(prevRec1.war)
        : Array.isArray(player.warHistory) && player.warHistory[1] != null
        ? Number(player.warHistory[1])
        : t1;
    const t3 =
      opts.WAR_t3 != null
        ? Number(opts.WAR_t3)
        : prevRec2 && prevRec2.war != null
        ? Number(prevRec2.war)
        : Array.isArray(player.warHistory) && player.warHistory[2] != null
        ? Number(player.warHistory[2])
        : t2;

    // 1. 최근 3년 가중 WAR
    const war3yr = Math.max(0.1, t1 * 0.5 + t2 * 0.3 + t3 * 0.2);

    // 2. 연령 감가상각 (만 31세 초과 시 연당 7% 감가)
    const age = Number(player.age) || 32;
    const ageDiscount = age > 31 ? Math.max(0.35, 1.0 - (age - 31) * 0.07) : 1.0;

    // 3. 등급별 계약 기간, 계수, 하드 캡(Hard Cap) 설정
    let years = 4;
    let pGrade = 1.0;
    let minTotal = 54000;   // 5.4억 (x1.8)
    let maxTotal = 2700000; // 270억 (x1.8)

    if (faGrade === "A") {
      years = age <= 30 ? 6 : age <= 33 ? 5 : 4;
      pGrade = 1.20; // 프리미엄
      minTotal = 540000;  // 54억 (x1.8)
      maxTotal = 2000000; // 200억 (x1.8) — 역대 FA 최대 규모(연평균 50억 x 4년) 상한 [2026-12 실측 보정]
    } else if (faGrade === "B") {
      years = age <= 32 ? 4 : age <= 34 ? 3 : 2;
      pGrade = 0.70; // B등급 할인
      minTotal = 180000; // 18억 (x1.8)
      maxTotal = 1080000; // 108억 캡 (x1.8)
    } else {
      // C등급
      years = age >= 36 ? 1 : 2; // C등급은 최대 2년 (베테랑 1~2년)
      pGrade = 0.30; // C등급 대폭 할인
      minTotal = 36000;  // 3.6억 (x1.8)
      maxTotal = 270000; // ★ C등급 상한선: 27억 원 (x1.8)
    }

    if (opts.years != null) {
      years = clamp(Math.round(Number(opts.years)), 1, faGrade === "C" ? 2 : 6);
    }

    // 4. 총액 계산 (1 WAR당 기본 = WAR_UNIT_VALUE_MANWON, 연봉 x1.8 반영)
    const rawAnnual = war3yr * WAR_UNIT_VALUE_MANWON * ageDiscount * pGrade;
    let totalValuation = Math.round(rawAnnual * years);

    // 5. 등급별 하드 캡(Hard Cap) 강제 적용
    totalValuation = Math.max(minTotal, Math.min(maxTotal, totalValuation));
    const annualAverage = Math.round(totalValuation / years);

    return {
      grade: faGrade,
      years: years,
      totalValuation: totalValuation, // 만원 단위
      annualAverage: annualAverage,
      // 기존 엔진/UI 호환 필드
      age,
      WAR_t1: +t1.toFixed(2),
      WAR_t2: +t2.toFixed(2),
      WAR_t3: +t3.toFixed(2),
      WAR_3yr: +war3yr.toFixed(3),
      warUnitValueManwon: WAR_UNIT_VALUE_MANWON,
      D_age: +ageDiscount.toFixed(4),
      P_grade: pGrade,
      annualRequiredManwon: annualAverage,
      V_req: totalValuation,
      targetTotalManwon: totalValuation
    };
  }

  /**
   * FA 계약 구조 분할 (계약금, 연봉, 옵션)
   * - breakdownContract(targetValuationObj, faGrade) 및 breakdownContract(totalManwon, faGrade, years) 모두 지원
   */
  function breakdownContract(targetValuationOrTotal, faGrade = "B", yearsArg = null) {
    let total = 80000;
    let years = 2;
    let resolvedGrade = faGrade;

    if (typeof targetValuationOrTotal === "object" && targetValuationOrTotal !== null) {
      total = Number(
        targetValuationOrTotal.totalValuation != null
          ? targetValuationOrTotal.totalValuation
          : targetValuationOrTotal.V_req != null
          ? targetValuationOrTotal.V_req
          : targetValuationOrTotal.total != null
          ? targetValuationOrTotal.total
          : 80000
      );
      years = Number(targetValuationOrTotal.years || yearsArg || 2);
      if (!faGrade && targetValuationOrTotal.grade) {
        resolvedGrade = targetValuationOrTotal.grade;
      }
    } else {
      total = Number(targetValuationOrTotal) || 80000;
      const gUpper = String(faGrade || "B").toUpperCase();
      years = Number(yearsArg) || (gUpper === "A" ? 4 : gUpper === "B" ? 3 : 2);
    }

    const grade = ["A", "B", "C"].includes(String(resolvedGrade).toUpperCase())
      ? String(resolvedGrade).toUpperCase()
      : "C";
    years = Math.max(1, Math.round(years));
    total = Math.max(minSalaryOf(null) * years, Math.round(total)); // breakdownContract는 컨텍스트 미보유 — 세션 연도 폴백

    let guaranteeRatio = 0.90; // 순수 보장 비율
    let dpRatioOfGuarantee = 0.45; // 보장액 중 계약금 비율
    let optionClauseDesc = "";

    if (grade === "A") {
      guaranteeRatio = 0.90; // 보장 90%, 옵션 10%
      dpRatioOfGuarantee = 0.45; // 계약금 45%
      optionClauseDesc = "출장 경기 수(125G+)·규정타석/이닝 및 한국시리즈 우승 옵션";
    } else if (grade === "B") {
      guaranteeRatio = 0.75; // 보장 75%, 옵션 25%
      dpRatioOfGuarantee = 0.35; // 계약금 35%
      optionClauseDesc = "타석/이닝 수 달성, 퀄리티스타트(QS), 홀드/세이브 달성 옵션";
    } else {
      // C등급
      guaranteeRatio = 0.50; // ★ C등급은 보장 50%, 옵션 50%
      dpRatioOfGuarantee = 0.25; // 계약금 25%
      optionClauseDesc = "1군 등록일수(100일+) 및 출전 경기 수 연동 옵션 (보장 50% / 옵션 50%)";
    }

    const guaranteeTotal = Math.round(total * guaranteeRatio);
    const optionTotal = total - guaranteeTotal;

    // 계약금 (Down Payment)
    const downPayment = Math.round(guaranteeTotal * dpRatioOfGuarantee);
    // 잔여 보장액 -> 연분할 연봉
    const totalBaseSalary = guaranteeTotal - downPayment;
    const annualBaseSalary = Math.round(totalBaseSalary / years);
    const annualOption = Math.round(optionTotal / years);

    return {
      grade,
      years: years,
      total: total,                       // 총액 (예: C등급 8억 = 80,000만)
      downPayment: downPayment,           // 계약금 (예: 1억)
      annualBaseSalary: annualBaseSalary, // 연봉 (예: 1.5억)
      annualOption: annualOption,         // 연 옵션 (예: 2억)
      guaranteeTotal: guaranteeTotal,     // 보장 총액
      optionTotal: optionTotal,           // 옵션 총액
      // 기존 엔진/UI 완벽 호환 별칭
      totalManwon: total,
      guaranteedRatio: guaranteeRatio,
      optionRatio: +(1 - guaranteeRatio).toFixed(2),
      downPaymentShareOfGuaranteed: dpRatioOfGuarantee,
      guaranteedTotalManwon: guaranteeTotal,
      downPaymentManwon: downPayment,
      baseSalaryTotalManwon: totalBaseSalary,
      annualBaseSalaryManwon: annualBaseSalary,
      incentivesManwon: optionTotal,
      annualIncentiveManwon: annualOption,
      optionClauseDesc,
      Y: years,
      DP: downPayment,
      BS: totalBaseSalary,
      Opt: optionTotal
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * [세부 인센티브 옵션] FA · 비FA 다년계약 공통 조항 카탈로그·체감 가치·정산 엔진
   * ═══════════════════════════════════════════════════════════════════════ */
  const INCENTIVE_MAX_CLAUSES = 4;
  const INCENTIVE_METRICS = Object.freeze({
    IP:  { key: "IP",  type: "pitcher", label: "이닝",   unit: "이닝",   defaultThreshold: 144, min: 30,  max: 220, step: 10,  presets: [60, 100, 120, 144, 160, 180] },
    W:   { key: "W",   type: "pitcher", label: "승리",   unit: "승",     defaultThreshold: 10,  min: 3,   max: 20,  step: 1,   presets: [8, 10, 12, 15] },
    SV:  { key: "SV",  type: "pitcher", label: "세이브", unit: "세이브", defaultThreshold: 25,  min: 5,   max: 45,  step: 5,   presets: [15, 20, 25, 30] },
    HLD: { key: "HLD", type: "pitcher", label: "홀드",   unit: "홀드",   defaultThreshold: 20,  min: 5,   max: 40,  step: 5,   presets: [15, 20, 25, 30] },
    PA:  { key: "PA",  type: "batter",  label: "타석",   unit: "타석",   defaultThreshold: 446, min: 150, max: 650, step: 50,  presets: [350, 446, 500, 550] },
    HR:  { key: "HR",  type: "batter",  label: "홈런",   unit: "홈런",   defaultThreshold: 20,  min: 5,   max: 50,  step: 5,   presets: [10, 15, 20, 25, 30] },
    RBI: { key: "RBI", type: "batter",  label: "타점",   unit: "타점",   defaultThreshold: 80,  min: 30,  max: 140, step: 10,  presets: [60, 80, 100] },
    SB:  { key: "SB",  type: "batter",  label: "도루",   unit: "도루",   defaultThreshold: 20,  min: 5,   max: 60,  step: 5,   presets: [15, 20, 30] },
    WAR: { key: "WAR", type: "both",    label: "WAR",    unit: "WAR",    defaultThreshold: 2.5, min: 0.5, max: 8.0, step: 0.5, presets: [1.5, 2.0, 3.0, 4.0, 5.0] }
  });

  function getIncentiveMetricsForPlayer(player) {
    const isPitcher = player && player.type === "pitcher";
    return Object.values(INCENTIVE_METRICS).filter((m) => m.type === "both" || (isPitcher ? m.type === "pitcher" : m.type === "batter"));
  }

  function getIncentivePresetsForPlayer(player, annualBudgetManwon = 10000) {
    const unit = Math.max(1000, round100(Number(annualBudgetManwon) || 10000));
    const share = (r) => Math.max(500, round100(unit * r));
    if (player && player.type === "pitcher") {
      return [
        { key: "SP", label: "선발형 (이닝·승·WAR)", clauses: [{ metric: "IP", threshold: 144, amountManwon: share(0.4) }, { metric: "W", threshold: 10, amountManwon: share(0.3) }, { metric: "WAR", threshold: 3.0, amountManwon: share(0.3) }] },
        { key: "RP", label: "필승조형 (이닝·홀드·WAR)", clauses: [{ metric: "IP", threshold: 60, amountManwon: share(0.3) }, { metric: "HLD", threshold: 20, amountManwon: share(0.45) }, { metric: "WAR", threshold: 1.5, amountManwon: share(0.25) }] },
        { key: "CP", label: "마무리형 (세이브·WAR)", clauses: [{ metric: "SV", threshold: 25, amountManwon: share(0.65) }, { metric: "WAR", threshold: 2.0, amountManwon: share(0.35) }] }
      ];
    }
    return [
      { key: "SLUGGER", label: "중심타자형 (타석·홈런·타점)", clauses: [{ metric: "PA", threshold: 446, amountManwon: share(0.3) }, { metric: "HR", threshold: 20, amountManwon: share(0.4) }, { metric: "RBI", threshold: 80, amountManwon: share(0.3) }] },
      { key: "SPEED", label: "테이블세터형 (타석·도루·WAR)", clauses: [{ metric: "PA", threshold: 446, amountManwon: share(0.35) }, { metric: "SB", threshold: 20, amountManwon: share(0.35) }, { metric: "WAR", threshold: 2.5, amountManwon: share(0.3) }] },
      { key: "WAR", label: "종합 WAR형 (타석·WAR)", clauses: [{ metric: "PA", threshold: 446, amountManwon: share(0.4) }, { metric: "WAR", threshold: 3.0, amountManwon: share(0.6) }] }
    ];
  }

  function normalizeIncentiveClauses(player, clauses) {
    if (!Array.isArray(clauses) || !clauses.length) return [];
    const isPitcher = player && player.type === "pitcher";
    const out = [];
    for (let i = 0; i < clauses.length && out.length < INCENTIVE_MAX_CLAUSES; i++) {
      const c = clauses[i];
      if (!c || typeof c !== "object") continue;
      const def = INCENTIVE_METRICS[String(c.metric || "").toUpperCase()];
      if (!def) continue;
      if (player && def.type !== "both" && (isPitcher ? def.type !== "pitcher" : def.type !== "batter")) continue;
      const amt = round100(Number(c.amountManwon) || 0);
      if (amt < 100) continue;
      const rawTh = Number(c.threshold);
      const th = Number.isFinite(rawTh) ? clamp(def.key === "WAR" ? +rawTh.toFixed(1) : Math.round(rawTh), def.min, def.max) : def.defaultThreshold;
      out.push({ metric: def.key, threshold: th, amountManwon: amt });
    }
    return out;
  }

  function estimateExpectedMetric(player, metricKey) {
    const ovr = player && typeof player.getTrueOvr === "function" ? player.getTrueOvr() : 70;
    const scale = clamp(0.65 + (ovr - 60) * 0.015, 0.55, 1.35);
    const pos = String((player && player.pos) || "").toUpperCase();
    const st = (player && player.st) || {};
    if (metricKey === "WAR") return +(2.2 * scale).toFixed(2);
    if (player && player.type === "pitcher") {
      if (metricKey === "IP") return pos === "SP" ? Math.round(150 * scale) : Math.round(58 * scale);
      if (metricKey === "W") return pos === "SP" ? Math.round(10.5 * scale) : Math.round(3.5 * scale);
      if (metricKey === "SV") return pos === "CP" ? Math.round(26 * scale) : pos === "RP" ? 3 : 0;
      if (metricKey === "HLD") return pos === "RP" ? Math.round(20 * scale) : pos === "CP" ? 3 : 0;
    } else {
      if (metricKey === "PA") return Math.round(480 * clamp(scale, 0.75, 1.15));
      if (metricKey === "HR") return Math.round(((Number(st.power) || 65) - 35) * 0.45 * scale);
      if (metricKey === "RBI") return Math.round(68 * scale);
      if (metricKey === "SB") return Math.round(((Number(st.speed) || 60) - 35) * 0.45);
    }
    return 1;
  }

  function evaluateIncentiveClauses(player, clauses, baseAlpha = 0.6) {
    const norm = normalizeIncentiveClauses(player, clauses);
    if (!norm.length) {
      return { clauses: [], annualTotalManwon: 0, effectiveAnnualManwon: 0, effectiveAlpha: baseAlpha, details: [] };
    }
    const pos = String((player && player.pos) || "").toUpperCase();
    let annualTotalManwon = 0;
    let effectiveAnnualManwon = 0;
    const details = norm.map((c) => {
      const def = INCENTIVE_METRICS[c.metric];
      const expected = estimateExpectedMetric(player, c.metric);
      let achievability;
      // 보직 불일치 가드: 선발→세이브/홀드, 불펜→규정이닝/10승 등은 달성 불가로 낮게 평가
      const roleMismatch =
        player &&
        player.type === "pitcher" &&
        ((pos === "SP" && (c.metric === "SV" || c.metric === "HLD")) ||
          (pos === "CP" && ((c.metric === "IP" && c.threshold >= 90) || (c.metric === "W" && c.threshold >= 8) || (c.metric === "HLD" && c.threshold >= 10))) ||
          (pos === "RP" && ((c.metric === "IP" && c.threshold >= 90) || (c.metric === "W" && c.threshold >= 8) || (c.metric === "SV" && c.threshold >= 15))));
      if (roleMismatch || expected <= 0) {
        achievability = 0.25;
      } else {
        const ratio = expected / Math.max(0.1, c.threshold);
        achievability = clamp(baseAlpha * clamp(0.45 + ratio * 0.55, 0.42, 1.35), 0.25, 0.90);
      }
      achievability = +achievability.toFixed(3);
      const eff = Math.round(c.amountManwon * achievability);
      annualTotalManwon += c.amountManwon;
      effectiveAnnualManwon += eff;
      return { ...c, label: `${def.label} ${c.threshold}${def.unit}+`, achievability, effectiveManwon: eff };
    });
    const effectiveAlpha = annualTotalManwon > 0 ? +(effectiveAnnualManwon / annualTotalManwon).toFixed(3) : baseAlpha;
    return { clauses: norm, annualTotalManwon, effectiveAnnualManwon, effectiveAlpha, details };
  }

  function settleIncentiveClauses(player, clauses, rec) {
    const norm = normalizeIncentiveClauses(player, clauses);
    const stats = rec || (player && player.rec) || {};
    let paidManwon = 0;
    let totalPossibleManwon = 0;
    let achievedCount = 0;
    const items = norm.map((c) => {
      const def = INCENTIVE_METRICS[c.metric];
      let actual = 0;
      if (c.metric === "WAR") {
        actual = player && typeof player.getWar === "function" ? +(Number(player.getWar(stats)) || 0).toFixed(2) : 0;
      } else {
        const field = c.metric.toLowerCase();
        actual = Number(stats[field]) || 0;
      }
      const achieved = actual >= c.threshold;
      totalPossibleManwon += c.amountManwon;
      if (achieved) {
        paidManwon += c.amountManwon;
        achievedCount += 1;
      }
      return {
        metric: c.metric,
        label: def.label,
        unit: def.unit,
        threshold: c.threshold,
        actual: c.metric === "IP" || c.metric === "WAR" ? +actual.toFixed(1) : Math.round(actual),
        achieved,
        amountManwon: c.amountManwon
      };
    });
    const summary = items.length
      ? `${items.map((x) => `${x.label} ${x.threshold}${x.unit}${x.achieved ? "✓" : "✗"}`).join(" · ")} → ${(paidManwon / 10000).toFixed(2)}억 지급`
      : "";
    return { paidManwon, totalPossibleManwon, achievedCount, totalCount: items.length, items, summary };
  }

  /**
   * [PART 4] AI 선수의 오퍼 수용 확률 로지스틱 모델 (KBO_GM.FA.evaluateOfferAcceptance)
   * 1. 선수의 제안 효용 평가 (U_offer):
   *    - U_offer = (DP * 1.15) + BS + (Opt * alpha_player) + (Y * Year_Bonus)
   *    - 계약금(DP)은 일시금 프리미엄 가중치 1.15배 적용.
   *    - alpha_player = Math.max(0.25, 0.8 - (age - 30) * 0.04)
   * 2. 목표 효용 (U_target) 대비 충족률에 따른 로지스틱 수용 확률:
   *    - ratio = U_offer / U_target
   *    - P(Accept) = 1 / (1 + Math.exp(-12 * (ratio - 0.95)))
   *    - ratio >= 1.05 이면 수용 확률 95% 이상 (즉시 계약 성사)
   *    - ratio < 0.85 이면 수용 확률 5% 이하 (즉시 거절)
   */
  // [협상 v2] 상대 성향 — 저장하지 않고 player.id 해시로 결정론 계산한다(세이브 스키마 무변경).
  const NEGOTIATION_ARCHETYPES = {
    HARDBALL: { label: "강경파 에이전트", line: "한 번 물러서면 끝이라고 봅니다", greed: [0.7, 0.9], patience: [0.2, 0.4], leakRisk: 0.5, wants: "NO_TRADE" },
    DEAL_MAKER: { label: "실리파 에이전트", line: "숫자보다 구조를 봅니다", greed: [0.4, 0.6], patience: [0.7, 0.9], leakRisk: 0.2, wants: "FA_OPT_OUT" },
    PROFESSIONAL: { label: "원칙파 에이전트", line: "시장가만 봅니다", greed: [0.5, 0.5], patience: [0.6, 0.6], leakRisk: 0.1, wants: null },
    GLORY_HUNTER: { label: "명예형 에이전트", line: "기록과 타이틀을 원합니다", greed: [0.6, 0.8], patience: [0.4, 0.6], leakRisk: 0.4, wants: "INCENTIVE" }
  };

  function getNegotiationPersona(player) {
    if (!player) return null;
    const roll =
      (KBO_GM && KBO_GM.FrontOffice && KBO_GM.FrontOffice.seededRoll) ||
      (typeof globalThis !== "undefined" && globalThis.KBO_GM && globalThis.KBO_GM.FrontOffice && globalThis.KBO_GM.FrontOffice.seededRoll) ||
      (() => 0.5);
    const keys = Object.keys(NEGOTIATION_ARCHETYPES);
    const key = keys[Math.floor(roll(`${player.id}:persona`) * keys.length) % keys.length];
    const spec = NEGOTIATION_ARCHETYPES[key];
    const t = roll(`${player.id}:persona2`);
    const mix = ([lo, hi]) => +(lo + (hi - lo) * t).toFixed(3);
    return {
      archetype: key,
      label: spec.label,
      line: spec.line,
      greed: mix(spec.greed),
      patience: mix(spec.patience),
      leakRisk: spec.leakRisk,
      wants: spec.wants
    };
  }

  function evaluateOfferAcceptance(player, offer = {}, targetRef = null, options = {}) {
    if (!player) {
      throw new Error("오퍼 수용 확률 계산을 위해 유효한 player 객체가 필요합니다.");
    }

    const age = Number(player.age) || 30;
    const rng = options.rng || Math.random;

    // 1. alpha_player (선수의 인센티브 옵션 가치 평가 계수): 나이가 많을수록 옵션 가치를 낮게 평가
    // 수식: alpha = 0.8 - (나이 - 30) * 0.04 (최소 0.25, 최대 0.95)
    const rawAlpha = 0.8 - (age - 30) * 0.04;
    const alpha_player = +clamp(rawAlpha, 0.25, 0.95).toFixed(4);

    // 2. 선수의 목표 가치(Target Valuation) 및 목표 분할(Target Breakdown) 산출
    const gradeInfo =
      targetRef && targetRef.grade
        ? { grade: targetRef.grade }
        : player.faProfile && player.faProfile.faGrade
        ? { grade: player.faProfile.faGrade }
        : determineGrade(player, options.context || options);

    // [수정] 표시-판정 단일 소스 — 타깃이 없을 때 원래 가치로 되돌리지 않고 '현재 요구액'(감쇠·프리미엄 반영)을 쓴다.
    //  기존엔 감쇠된 베테랑(breakdown=null)이 원 요구액 기준으로 판정돼, 표시 요구액과 수용 결과가 갈렸다.
    const demandRef =
      player.faProfile && Number(player.faProfile.demandTotal) > 0
        ? {
            V_req: player.faProfile.demandTotal,
            grade: player.faProfile.faGrade || gradeInfo.grade,
            years: player.faProfile.demandYears || 4,
            annualRequiredManwon: player.faProfile.demandAnnual
          }
        : null;

    const valuation =
      targetRef && targetRef.V_req != null
        ? targetRef
        : demandRef || calculateTargetValuation(player, gradeInfo.grade, options.context || null);

    const targetBreakdown =
      targetRef && targetRef.DP != null && targetRef.BS != null
        ? targetRef
        : player.faProfile && Number(player.faProfile.demandTotal) > 0
        ? {
            DP: player.faProfile.demandSigningBonus || 0,
            BS: player.faProfile.demandBaseSalaryTotal || 0,
            Opt: player.faProfile.demandOption || 0,
            Y: player.faProfile.demandYears || 4
          }
        : breakdownContract(valuation.V_req, valuation.grade, valuation.years, {
            competitionLevel: options.competitionLevel != null ? options.competitionLevel : 0.5
          });

    // Year_Bonus (계약 기간 1년당 안정성 효용 보너스: 기준 연간 요구액의 5%)
    const Year_Bonus =
      options.yearBonusManwon != null
        ? Number(options.yearBonusManwon)
        : round100((valuation.annualRequiredManwon || 30000) * 0.05);

    // 3. 목표 효용 (U_target) 계산
    const targetY = Number(targetBreakdown.Y || targetBreakdown.years || valuation.years || 4);
    const targetDP = Number(targetBreakdown.DP != null ? targetBreakdown.DP : targetBreakdown.downPaymentManwon || 0);
    const targetBS = Number(
      targetBreakdown.BS != null ? targetBreakdown.BS : targetBreakdown.baseSalaryTotalManwon || 0
    );
    const targetOpt = Number(
      targetBreakdown.Opt != null ? targetBreakdown.Opt : targetBreakdown.incentivesManwon || 0
    );

    const U_target = Math.round(
      Math.max(
        10000,
        Math.round(targetDP * 1.15 + targetBS + targetOpt * alpha_player + targetY * Year_Bonus)
      ) * (options.persona ? 0.97 + Number(options.persona.greed || 0.5) * 0.06 : 1)
    );

    // 4. 구단 제안 조건 (Y, DP, BS, Opt) 파싱 및 제안 효용 (U_offer) 계산
    const offerY = clamp(Math.round(Number(offer.Y || offer.years || targetY)), 1, 6);
    let offerDP = Number(
      offer.DP != null
        ? offer.DP
        : offer.downPaymentManwon != null
        ? offer.downPaymentManwon
        : offer.signingBonus != null
        ? offer.signingBonus
        : 0
    );
    let offerBS = Number(
      offer.BS != null
        ? offer.BS
        : offer.baseSalaryTotalManwon != null
        ? offer.baseSalaryTotalManwon
        : offer.annualSalary != null
        ? Number(offer.annualSalary) * offerY
        : 0
    );
    let offerOpt = Number(
      offer.Opt != null
        ? offer.Opt
        : offer.incentivesManwon != null
        ? offer.incentivesManwon
        : offer.optionsManwon != null
        ? offer.optionsManwon
        : 0
    );

    // 총액(totalAmount)만 넘어온 경우 해당 등급 표준 비율로 DP/BS/Opt 자동 분해
    if (offerDP === 0 && offerBS === 0 && offer.totalAmount != null) {
      const autoSplit = breakdownContract(Number(offer.totalAmount), valuation.grade, offerY);
      offerDP = autoSplit.DP;
      offerBS = autoSplit.BS;
      offerOpt = autoSplit.Opt;
    }

    // 세부 인센티브 조항이 지정된 경우: 연간 합계 × 계약 기간 = 총 옵션, 체감 가치는 조항별 달성 난이도 반영
    const rawIncClauses = offer.incentiveClauses || (offer.clauses && offer.clauses.incentiveClauses) || null;
    const incentiveEval = Array.isArray(rawIncClauses) && rawIncClauses.length
      ? evaluateIncentiveClauses(player, rawIncClauses, alpha_player)
      : null;
    if (incentiveEval && incentiveEval.clauses.length) {
      offerOpt = incentiveEval.annualTotalManwon * offerY;
    }

    // 포스팅 불허 등으로 시장 평가를 원하게 된 선수는 원소속팀 프리미엄이 사라진다
    const loyaltyHomeBoost = options.isHomeTeam && player._faLoyaltyBonus && !player.wantsMarketTest ? 0.04 : 0;
    const homeTeamBonus =
      (options.isHomeTeam && !player.wantsMarketTest ? (options.isPriorityPhase ? 1.07 : 1.03) : options.isHomeTeam ? 0.97 : 1.0) +
      loyaltyHomeBoost;
    const negotiatorBonus = options.hasNegotiatorTrait ? 1.05 : 1.0;

    const optUtilityManwon =
      incentiveEval && incentiveEval.clauses.length
        ? incentiveEval.effectiveAnnualManwon * offerY
        : offerOpt * alpha_player;
    const rawUOffer = offerDP * 1.15 + offerBS + optUtilityManwon + offerY * Year_Bonus;
    // 조항 효용 — 없으면 0, 기존 계산 불변
    const clauses = offer.clauses || {};
    const annualSalary = offerY > 0 ? offerBS / offerY : 0;
    let clauseUtilityManwon = 0;
    if (clauses.noTrade) {
      clauseUtilityManwon += Math.round((offerDP + offerBS + offerOpt) * 0.015 * (gradeInfo.grade === "A" ? 1.6 : 1));
    }
    if (clauses.optOutAfter === 1) clauseUtilityManwon += Math.round(annualSalary * 0.15);
    else if (clauses.optOutAfter === 2) clauseUtilityManwon += Math.round(annualSalary * 0.08);
    if (clauses.teamOption) {
      const isTwoPlusTwo = clauses.teamOption === 2 || clauses.teamOption === "2+2" || clauses.teamOption.extraYears === 2;
      clauseUtilityManwon -= Math.round(annualSalary * (isTwoPlusTwo ? 0.15 : 0.1));
    }

    const U_offer = Math.round(rawUOffer * homeTeamBonus * negotiatorBonus) + clauseUtilityManwon;

    // 5. 충족률(ratio) 및 로지스틱 수용 확률 P(Accept) 산출
    const ratio = +(U_offer / U_target).toFixed(4);
    const logisticProb = 1 / (1 + Math.exp(-12 * (ratio - 0.95)));

    let probability = +logisticProb.toFixed(4);
    let status = "NEGOTIABLE";
    let accepted = false;
    let playerComment = "";

    if (ratio >= 1.05) {
      // ratio >= 1.05 이면 수용 확률 95% 이상 (즉시 계약 성사)
      probability = +Math.max(0.95, logisticProb).toFixed(4);
      status = "INSTANT_ACCEPT";
      accepted = true;
      playerComment = `"구단이 계약금(${(offerDP / 10000).toFixed(1)}억)과 보장 조건에서 최고의 예우를 해주셨습니다. 망설임 없이 도장을 찍겠습니다!"`;
    } else if (ratio < 0.85) {
      // ratio < 0.85 이면 수용 확률 5% 이하 (즉시 거절)
      probability = +Math.min(0.05, logisticProb).toFixed(4);
      status = "INSTANT_REJECT";
      accepted = false;
      playerComment = `"제 시장 가치(요구 총액 ${(valuation.V_req / 10000).toFixed(1)}억 원)에 비해 보장 금액과 계약금이 턱없이 부족합니다. 이 조건으로는 협상 테이블에 앉을 수 없습니다."`;
    } else {
      // 0.85 <= ratio < 1.05: 로지스틱 확률 P(Accept) 판정
      accepted = rng() < probability;
      status = accepted ? "LOGISTIC_ACCEPTED" : "LOGISTIC_REJECTED";
      playerComment = accepted
        ? `"세부 옵션과 계약금 비중에서 고민이 있었지만, 구단의 진정성을 믿고 계약을 수락하겠습니다!"`
        : `"조건이 제 기준치(충족률 ${(ratio * 100).toFixed(1)}%)에 약간 못 미칩니다. 계약금(일시금)이나 보장 연봉을 조금만 더 높여주십시오."`;
    }

    return {
      grade: valuation.grade,
      age,
      alpha_player,
      Year_Bonus,
      offer: {
        Y: offerY,
        DP: offerDP,
        BS: offerBS,
        Opt: offerOpt,
        annualBaseSalaryManwon: round100(offerBS / offerY),
        totalOfferManwon: offerDP + offerBS + offerOpt
      },
      target: {
        Y: targetY,
        DP: targetDP,
        BS: targetBS,
        Opt: targetOpt,
        V_req: valuation.V_req
      },
      U_offer,
      U_target,
      clauseUtilityManwon,
      incentiveEval,
      personaLabel: options.persona ? options.persona.label : null,
      ratio,
      probability,
      probabilityPct: +(probability * 100).toFixed(1),
      status,
      accepted,
      playerComment
    };
  }

  const FA_MODULE = {
    WAR_UNIT_VALUE_MANWON,
    GRADE_PREMIUM_FACTORS,
    FA_GRADE_RULES,
    INCENTIVE_METRICS,
    INCENTIVE_MAX_CLAUSES,
    getIncentiveMetricsForPlayer,
    getIncentivePresetsForPlayer,
    normalizeIncentiveClauses,
    evaluateIncentiveClauses,
    settleIncentiveClauses,
    get3YearAverageSalaryManwon,
    convertProspectToManwonValue,
    calculateCompensationPenalty,
    determineGrade,
    calculateTargetValuation,
    breakdownContract,
    evaluateOfferAcceptance
  };

  if (KBO_GM) {
    KBO_GM.FA = Object.assign(KBO_GM.FA || {}, FA_MODULE);
  }

  /**
   * FA 자격 선수의 등급(A / B / C) 및 시장 요구 계약 조건(연수, 계약금, 보장연봉, 옵션, 총액) 통합 산정
   */
  function evaluateFAPlayerMarketProfile(player, context = null) {
    const prevSalary = player.salary || 18000;
    const gradeInfo = determineGrade(player, context || {});
    const faGrade = gradeInfo.grade;
    const valuation = calculateTargetValuation(player, faGrade, context);
    const breakdown = breakdownContract(valuation.V_req, faGrade, valuation.years, {
      competitionLevel: faGrade === "A" ? 0.65 : faGrade === "B" ? 0.50 : 0.35
    });

    // 슈퍼스타 FA 프리미엄: OVR 88부터 1점당 +6%
    const starOvr = typeof player.getTrueOvr === "function" ? player.getTrueOvr() : 70;
    const starMul = 1 + Math.max(0, starOvr - 87) * 0.06;
    const demandYears = breakdown.years;
    const demandSigningBonus = round100(breakdown.downPaymentManwon * starMul);
    const demandBaseSalaryTotal = round100(breakdown.baseSalaryTotalManwon * starMul);
    const demandAnnual = round100(breakdown.annualBaseSalaryManwon * starMul);
    const demandOption = round100(breakdown.incentivesManwon * starMul);
    const demandTotal = round100(breakdown.totalManwon * starMul);

    // [수정] 표시·판정 단일 소스 — 별 프리미엄(starMul)을 breakdown 자체에 반영한다.
    //  기존엔 표시 요구액(demand*)만 증폭되고 breakdown(표준 분할·수용확률 판정 타깃)은 미증폭이라
    //  화면의 요구 총액과 프리뷰/제출/AI 입찰의 실제 협상 기준이 서로 달랐다.
    breakdown.DP = demandSigningBonus;
    breakdown.BS = demandBaseSalaryTotal;
    breakdown.Opt = demandOption;
    breakdown.Y = demandYears;
    breakdown.years = demandYears;
    breakdown.totalManwon = demandTotal;
    breakdown.total = demandTotal;
    breakdown.downPayment = demandSigningBonus;
    breakdown.downPaymentManwon = demandSigningBonus;
    breakdown.baseSalaryTotalManwon = demandBaseSalaryTotal;
    breakdown.annualBaseSalaryManwon = demandAnnual;
    breakdown.annualBaseSalary = demandAnnual;
    breakdown.incentivesManwon = demandOption;
    breakdown.annualRequiredManwon = demandAnnual;
    breakdown.V_req = demandTotal;

    return {
      faGrade,
      gradeReason: gradeInfo.gradeReason,
      clubSalaryRank: gradeInfo.clubSalaryRank,
      leagueSalaryRank: gradeInfo.leagueSalaryRank,
      avgSalary3YrManwon: gradeInfo.avgSalary3YrManwon,
      Penalty_comp: gradeInfo.Penalty_comp,
      compensationPenalty: gradeInfo.compensationPenalty,
      WAR_3yr: valuation.WAR_3yr,
      D_age: valuation.D_age,
      P_grade: valuation.P_grade,
      annualRequiredManwon: valuation.annualRequiredManwon,
      rule: FA_GRADE_RULES[faGrade],
      prevSalary,
      demandYears,
      demandAnnual,
      demandSigningBonus,
      demandBaseSalaryTotal,
      demandOption,
      demandTotal,
      breakdown
    };
  }

  /**
   * 10개 구단에서 당해 FA 권리 행사 선수(구단별 최대 2~3명, 리그 전체 약 20~28명) 추출 및 공시
   */
  // 원소속구단 우선협상 기간 (FA 공시일로부터 7일). 기간이 끝나면 타 구단 FA가 시장에 공개된다.
  const FA_PRIORITY_DAYS = 7;

  function addDaysToDate(dateStr, days) {
    const [y, m, d] = String(dateStr || "2025-01-01").split("-").map(Number);
    return new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + days)).toISOString().slice(0, 10);
  }

  function declareEligibleFAPlayers(context, options = {}) {
    markStoveStep(context, "declared");
    context.faMarketPhase = "PRIORITY";
    context.faPriorityEndsDate = addDaysToDate(context.currentDate, FA_PRIORITY_DAYS);
    // [요청·규정] FA 공시 다음 날부터 협상 개시 — 공시일 당일 협상은 불가(11/5 공시 → 11/6 협상 개시)
    context.faNegotiationOpenDate = addDaysToDate(context.currentDate, 1);
    const maxPerTeam = options.maxFAsPerTeam || 3;
    const newlyDeclared = [];
    const stoveKeyNow = getStoveSeasonKey(context);
    const activePostingIds = new Set(
      (Array.isArray(context.activePostings) ? context.activePostings : [])
        .filter((ap) => ap && ap.status === "BIDDING")
        .map((ap) => ap.playerId)
    );

    context.kboTeams.forEach((team) => {
      const candidates = [];
      team.roster1G.forEach((p) => {
        if (activePostingIds.has(p.id)) return;
        const reqYears = p.origin === "UNIV" ? 7 : 8;
        if (p.nationality === "KOR" && (p.contractYears || 1) <= 1 && p.underContractFor !== stoveKeyNow && (p.faYears || 0) >= reqYears) {
          candidates.push(p);
        }
      });
      team.roster2G.forEach((p) => {
        if (activePostingIds.has(p.id)) return;
        const reqYears = p.origin === "UNIV" ? 7 : 8;
        if (p.nationality === "KOR" && (p.contractYears || 1) <= 1 && p.underContractFor !== stoveKeyNow && (p.faYears || 0) >= reqYears && p.getTrueOvr() >= 73) {
          candidates.push(p);
        }
      });

      // 시장 가치가 높은 상위 maxPerTeam명만 실제 FA 권리 신청 (나머지는 구단 단년 재계약 잔류)
      // 단, 2026-11 실제 FA 승인 선수(fa2026Eligible)는 전원 공시(kt 6명 포함)
      candidates.sort((a, b) => (b.getTrueOvr() + b.getWar() * 3) - (a.getTrueOvr() + a.getWar() * 3));
      const exercisingList = stoveKeyNow === 2027 ? candidates.filter((p) => p.fa2026Eligible) : candidates.slice(0, maxPerTeam);
      const exercisingIds = new Set(exercisingList.map((p) => p.id));

      // 미신청 FA 유자격자는 연봉 재계약(적정 연봉) 처리
      candidates.filter((p) => !exercisingIds.has(p.id)).forEach((stayer) => {
        stayer.salary = calculateFairSalary(stayer);
        stayer.contractYears = 1;
        // 이번 겨울 재계약을 마쳤다는 표시 — 같은 겨울에 다시 공시를 돌려도 이 선수가 또 FA 로 나가지 않는다(멱등).
        //   (자격 판정이 underContractFor !== 이번 스토브 시즌키 를 보므로, 재스캔 시 후보에서 제외된다)
        stayer.underContractFor = stoveKeyNow;
      });

      const moveToFAPool = (p) => {
        p.formerTeamId = team.id;
        p.formerTeamName = team.name;
        p.status = "FA";
        if (p.nonFAContract && p.nonFAContract.active) p.nonFAContract.active = false; // 계약 종료 후 FA 공시
        p.teamId = null;
        p.faProfile = evaluateFAPlayerMarketProfile(p, context);
        p.fa2026Eligible = false;
        // fa2026Grade는 2026-11 스토브리그 기간(stoveKey === 2027) 보상/등급 재조회 시 유지 (2027-11 이후엔 determineGrade 가드로 자동 무시)
        context.faPool.push(p);
        newlyDeclared.push(p);
      };

      team.roster1G = team.roster1G.filter((p) => {
        if (exercisingIds.has(p.id)) {
          moveToFAPool(p);
          return false;
        }
        return true;
      });

      team.roster2G = team.roster2G.filter((p) => {
        if (exercisingIds.has(p.id)) {
          moveToFAPool(p);
          return false;
        }
        return true;
      });
    });

    // 기존 context.faPool에 있던 선수들도 faProfile 보장
    context.faPool.forEach((p) => {
      if (!p.faProfile || !p.faProfile.breakdown) {
        p.faProfile = evaluateFAPlayerMarketProfile(p, context);
      }
      if (!p.formerTeamId) {
        p.formerTeamId = "KIA";
        p.formerTeamName = "광주 고양이즈";
      }
    });

    if (!context.faMarketPhase) {
      context.faMarketPhase = "PRIORITY";
    }
    if (!Array.isArray(context.faSignedHistory)) {
      context.faSignedHistory = [];
    }

    return newlyDeclared;
  }

  /**
   * [요청 3] FA 시장 협상 단계 조회 (PRIORITY: 원소속구단 우선협상 기간 / OPEN: 전 구단 완전 개방 기간)
   */
  function getFAMarketPhaseStatus(context) {
    if (!context) {
      return {
        phase: "PRIORITY",
        phaseLabel: "1단계: 원소속구단 우선협상 기간",
        canNegotiateExternal: false,
        homeFACount: 0,
        externalFACount: 0,
        totalFACount: 0
      };
    }
    if (!context.faMarketPhase) {
      context.faMarketPhase = "PRIORITY";
    }
    const faPool = Array.isArray(context.faPool) ? context.faPool : [];
    const userTeamId = context.userTeamId;
    const homeFAs = faPool.filter((p) => p.formerTeamId === userTeamId);
    const externalFAs = faPool.filter((p) => p.formerTeamId !== userTeamId);
    const isPriority = context.faMarketPhase === "PRIORITY";

    if (isPriority && !context.faPriorityEndsDate) {
      context.faPriorityEndsDate = addDaysToDate(context.currentDate, FA_PRIORITY_DAYS);
    }
    const priorityEndsDate = isPriority ? context.faPriorityEndsDate : null;
    const priorityDaysLeft = priorityEndsDate
      ? Math.max(0, Math.round((Date.parse(priorityEndsDate) - Date.parse(context.currentDate || priorityEndsDate)) / 86400000))
      : 0;

    return {
      phase: context.faMarketPhase,
      priorityEndsDate,
      priorityDaysLeft,
      phaseLabel: isPriority
        ? "1단계: 원소속구단 우선협상 기간 (독점 협상 · 보상금/보상선수 면제 · 충성도 보너스 +7%)"
        : "2단계: 전 구단 완전 개방 기간 (Open Market · 타 구단 AI 실시간 경쟁 입찰 및 A/B/C 보상규정 적용)",
      canNegotiateExternal: !isPriority,
      homeFACount: homeFAs.length,
      externalFACount: externalFAs.length,
      totalFACount: faPool.length,
      // [수정·감사6] 금년 스토브 타결분 — 누적 전체 길이는 "금년 실시간 타결 누적"과 어긋나서(실측 13 vs 5)
      //  countUserFASignsThisStove와 같은 기준(개장일 이후)으로 센다.
      signedHistoryCount: countUserFASignsThisStove(context)
    };
  }

  /**
   * [요청 3] 원소속구단 우선협상 기간 종료 -> 전 구단 자유협상(OPEN) 시장 전환 (또는 단계 직접 전환)
   * - PRIORITY -> OPEN 전환 시 타 AI 구단들도 자팀 핵심 FA 중 일부와 우선협상 재계약을 시도하여 현실성 부여
   */
  /**
   * 우선협상 기간 종료일이 지나면 전 구단 자유협상(Open Market)으로 자동 전환 (AI 원소속 잔류 협상 포함)
   */
  function autoOpenFAMarketIfDue(context) {
    if (!context || context.faMarketPhase !== "PRIORITY") return null;
    if (!context.faPriorityEndsDate) {
      context.faPriorityEndsDate = addDaysToDate(context.currentDate, FA_PRIORITY_DAYS);
      return null;
    }
    if (String(context.currentDate) < String(context.faPriorityEndsDate)) return null;
    return advanceToOpenFAMarket(context, { targetPhase: "OPEN" });
  }

  /**
   * [kbo_simdata B5] 32세 이상 C등급 야수 FA: FA 시장이 열린 뒤 시간이 지날수록 에이전트가 요구액을 매주 5% 감액
   * (시장 냉각 시 최초 요구액 대비 -30% 이상 삭감 사례. 7일마다 1회, 스토브 최대 ~6주 → 약 -26~-30%)
   */
  function applyVeteranFADemandDecay(context) {
    if (!context || context.faMarketPhase !== "OPEN") return 0;
    const today = String(context.currentDate || "");
    if (!today) return 0;
    const prev = context._faDemandDecayDate;
    if (prev) {
      const elapsed = Math.round((Date.parse(today) - Date.parse(prev)) / 86400000);
      if (!Number.isFinite(elapsed) || elapsed < 7) return 0;
    }
    context._faDemandDecayDate = today;
    const cut = (v) => round100((Number(v) || 0) * 0.95);
    let count = 0;
    (context.faPool || []).forEach((p) => {
      const prof = p.faProfile;
      if (!prof || prof.faGrade !== "C" || p.age < 32 || p.type !== "batter") return;
      prof.demandTotal = cut(prof.demandTotal);
      prof.demandSigningBonus = cut(prof.demandSigningBonus);
      prof.demandAnnual = cut(prof.demandAnnual);
      prof.demandBaseSalaryTotal = cut(prof.demandBaseSalaryTotal);
      prof.demandOption = cut(prof.demandOption);
      prof.breakdown = null; // 총액 변경 → 계약 구조는 최신 요구액 기준으로 재계산 (호출부에서 재생성)
      count += 1;
    });
    return count;
  }

  /* [규약 제173조] FA 획득 제한 — 직전 정규시즌 타구단 소속(외부) FA에 한해 10명 이하 1명, 11~20명 2명, 21~30명 3명, 31명 이상 4명 */
  function faSignLimitFromMarketSize(totalFAMarket) {
    return totalFAMarket >= 31 ? 4 : totalFAMarket >= 21 ? 3 : totalFAMarket >= 11 ? 2 : 1;
  }
  function countUserFASignsThisStove(context) {
    // 시장 개장일 이후의 외부 FA 유저 계약 수(원소속 잔류 제외) — 겨울이 바뀌면 개장일이 갱신되어 자동 리셋된다
    const openDate = String((context && context.faMarketOpenDate) || "");
    if (!openDate) return 0;
    return (context.faSignedHistory || []).filter(
      (h) =>
        h &&
        h.newTeamId === context.userTeamId &&
        h.formerTeamId &&
        h.formerTeamId !== h.newTeamId &&
        h.phase === "OPEN" &&
        String(h.date || "") >= openDate
    ).length;
  }

  function advanceToOpenFAMarket(context, options = {}) {
    if (!context) return { ok: false, message: "유효한 게임 컨텍스트가 없습니다." };
    const targetPhase = options.targetPhase || "OPEN";
    const rng = options.rng || Math.random;

    if (!Array.isArray(context.faSignedHistory)) {
      context.faSignedHistory = [];
    }

    const aiPrioritySignings = [];
    if (context.faMarketPhase === "PRIORITY" && targetPhase === "OPEN" && options.simulateAIPriority !== false) {
      const remainingPool = [];
      (context.faPool || []).forEach((faPlayer) => {
        const prof = faPlayer.faProfile || evaluateFAPlayerMarketProfile(faPlayer, context);
        faPlayer.faProfile = prof;

        // 유저 구단 소속 FA거나 원소속구단이 없는 경우 그대로 오픈 마켓 진출
        if (!faPlayer.formerTeamId || faPlayer.formerTeamId === context.userTeamId) {
          remainingPool.push(faPlayer);
          return;
        }

        const formerTeam = context.getTeam ? context.getTeam(faPlayer.formerTeamId) : null;
        if (!formerTeam) {
          remainingPool.push(faPlayer);
          return;
        }

        // AI 원소속구단이 우선협상 기간에 잔류 계약을 성사시킬 확률 (A급/B급 프랜차이즈 중 예산 여유 시)
        // FA 공시 선수는 로스터(연봉총액)에서 빠져 있으므로, 여유 예산으로 계약금 + 첫해 연봉을 모두 감당해야 잔류 가능
        const retainAnnual = Math.round(((prof.demandTotal || 0) - (prof.demandSigningBonus || 0)) / Math.max(1, prof.demandYears || 1));
        const canAfford = formerTeam.getAvailableBudget() >= (prof.demandSigningBonus || 0) + retainAnnual;
        // [kbo_simdata B4] FA 원소속 잔류율 목표 65~70% (타 구단 이적 30~35%).
        //  실측(4시즌 113건, 이력 기록 수정 후): 잔류 49.6% / 이적 50.4% → 이적이 과했다.
        //  유효 잔류율은 이 확률보다 낮게 나온다(예산 부족 canAfford·OVR90+ 감쇄·시장평가 희망 감쇄로 감쇠).
        //  실측 유효값 0.265 → 목표 0.52 가 되도록 약 1.96배로 올렸다.
        const baseRetainProb = !canAfford
          ? 0.0
          : prof.faGrade === "A"
          ? 0.82
          : prof.faGrade === "B"
          ? 0.69
          : 0.49;
        // 슈퍼스타(OVR 90+)·시장 평가를 원하는 선수는 원소속팀 잔류 확률이 낮다
        // 우선협상 7일 동안은 빠른 원소속 타결(약 25~30%)만 선반영하고, 나머지는 11월 하순~1월 중순 자유협상에서 순차 타결된다
        const retainProb =
          baseRetainProb * 0.45 * (faPlayer.getTrueOvr() >= 90 ? 0.6 : 1) * (faPlayer.wantsMarketTest ? 0.5 : 1);

        if (rng() < retainProb) {
          const years = prof.demandYears;
          const totalAmount = round100(prof.demandTotal * (0.96 + rng() * 0.08));
          const split = breakdownContract(totalAmount, prof.faGrade, years);
          formerTeam.budget = clamp((formerTeam.budget || 3000000) - split.DP, -7500000, 10000000);
          faPlayer.teamId = formerTeam.id;
          faPlayer.acquiredVia = { type: "FA", date: context.currentDate || null, fromTeamId: faPlayer.formerTeamId || null }; // 시즌 회고 리포트용 영입 경로
          // [수정·감사] 원소속 잔류는 구단 연속 시즌(teamSinceYear) 유지 — 기존엔 매 잔류마다 리셋되어
          //  프랜차이즈 예외(7시즌, CBT 산정 50% 제외) 자격이 소멸했다.
          faPlayer.wantsMarketTest = false; // 새 계약 체결로 시장 평가 욕구 해소
          faPlayer.salary = split.annualBaseSalaryManwon;
          faPlayer.contractYears = contractYearsFor(context, getStoveSeasonKey(context), years);
          faPlayer.faYears = 0;
          faPlayer.faCount = (Number(faPlayer.faCount) || 0) + 1;
          faPlayer.prevFaGrade = (prof && prof.faGrade) || faPlayer.prevFaGrade || "B";
          faPlayer.faContract = { years, signingBonus: split.DP }; // [요청 12] 계약금 안분용
          formerTeam.enlistPlayer(faPlayer); // 2026-10-28: 정원 준수 배치(2군 만원 시 국내 최저→육성군 캐스케이드)
          const rec = {
            playerId: faPlayer.id,
            playerName: faPlayer.name,
            pos: faPlayer.pos,
            age: faPlayer.age,
            faGrade: prof.faGrade,
            formerTeamId: formerTeam.id,
            newTeamId: formerTeam.id,
            newTeamName: formerTeam.name,
            isRetention: true,
            years,
            annualSalary: split.annualBaseSalaryManwon,
            signingBonus: split.DP,
            incentives: split.Opt,
            totalAmount,
            phase: "PRIORITY",
            compensation: null,
            date: context.currentDate || null, // [리그 뉴스] 정렬용
            note: "원소속구단 우선협상 기간 잔류 타결"
          };
          aiPrioritySignings.push(rec);
          context.faSignedHistory.push(rec);
        } else {
          remainingPool.push(faPlayer);
        }
      });
      context.faPool = remainingPool;
    }

    context.faMarketPhase = targetPhase;
    // [수정] 시장 개장 규모·개장일 스냅샷 — 직접 협상 경로의 구단당 영입 한도가 같은 기준을 쓰고,
    //  '이번 겨울 성사 수' 카운트가 개장일 기준이라 겨울이 바뀌면 자동 리셋된다
    if (targetPhase === "OPEN") {
      // 원소속 우선협상 잔류 인원 포함 전체 FA 공시 규모로 구단당 외부 영입 한도(규약 173조) 스냅샷
      context.faMarketSizeAtOpen = (context.faPool || []).length + aiPrioritySignings.length;
      context.faMarketOpenDate = context.currentDate || context.faMarketOpenDate || null;
    }
    // [요청] 우선협상 잔류(구자욱 308억 같은 대어)만으로도 역대 총액 기록을 넘을 수 있다
    if (aiPrioritySignings.length) checkStoveFaRecord(context);
    return {
      ok: true,
      phase: context.faMarketPhase,
      aiPrioritySignings,
      status: getFAMarketPhaseStatus(context),
      message:
        targetPhase === "OPEN"
          ? `전 구단 자유협상(Open Market) 기간이 개시되었습니다! (타 구단 우선협상 잔류 ${aiPrioritySignings.length}명 / 시장 잔여 FA ${(context.faPool || []).length}명)`
          : `원소속구단 우선협상 기간(PRIORITY)으로 전환되었습니다.`
    };
  }

  /**
   * [FA 시장 페이스] 자유협상 기간(11월 중순~1월 14일) 동안 AI 구단 FA 계약을 하루 단위로 순차 타결한다.
   * - A등급: 주로 11월 하순~12월 중순, B등급: 12월 초~하순, C등급/베테랑/시장평가 희망자는 12월 중순~1월 중순까지 자연스럽게 연장
   * - 유저가 입찰서를 등록했거나 실전 협상 중인 선수는 AI가 가로채지 않고 보호한다
   */
  function processDailyAIFASignings(context, options = {}) {
    if (!context || context.faMarketPhase !== "OPEN") return [];
    if (!Array.isArray(context.faPool) || context.faPool.length === 0) return [];
    if (typeof isStoveStepDone === "function" && isStoveStepDone(context, "faMarket")) return [];

    const today = String(context.currentDate || "");
    if (!today) return [];
    const month = Number(today.slice(5, 7)) || 0;
    const dayOfMonth = Number(today.slice(8, 10)) || 0;
    if (!(month === 11 || month === 12 || (month === 1 && dayOfMonth < 15))) return [];

    const rng = options.rng || Math.random;
    const openDate = String(context.faMarketOpenDate || today);
    const stoveYear = getStoveSeasonKey(context);
    const maxTargetDate = `${stoveYear}-01-14`;
    const userBids = context.userFABids && typeof context.userFABids === "object" ? context.userFABids : {};
    const signedEvents = [];
    const stillOpen = [];

    if (!Array.isArray(context.faSignedHistory)) context.faSignedHistory = [];

    context.faPool.forEach((faPlayer) => {
      const prof = faPlayer.faProfile || evaluateFAPlayerMarketProfile(faPlayer, context);
      faPlayer.faProfile = prof;

      // 최초 1회 목표 타결일 배정 (12월 중순 중심, 일부 C등급·베테랑·시장평가 희망자는 1월로 이월)
      if (!faPlayer._faTargetDate) {
        let offsetDays =
          prof.faGrade === "A"
            ? 8 + Math.floor(rng() * 26)   // +8~33일 (11/21 ~ 12/16)
            : prof.faGrade === "B"
              ? 14 + Math.floor(rng() * 29) // +14~42일 (11/27 ~ 12/25)
              : 24 + Math.floor(rng() * 37); // +24~60일 (12/7 ~ 1/12)
        if ((faPlayer.wantsMarketTest || (faPlayer.age || 28) >= 33) && rng() < 0.30) {
          offsetDays += 10 + Math.floor(rng() * 14);
        }
        let target = addDaysToDate(openDate, offsetDays);
        if (String(target) > maxTargetDate) target = maxTargetDate;
        faPlayer._faTargetDate = target;
      }

      if (String(today) < String(faPlayer._faTargetDate)) {
        stillOpen.push(faPlayer);
        return;
      }

      // 유저가 입찰 등록했거나 실전 협상 중인 선수는 건드리지 않는다
      const neg = faPlayer.faNegotiationState;
      if (userBids[faPlayer.id] || (neg && neg.round > 0 && !neg.walkedAway)) {
        stillOpen.push(faPlayer);
        return;
      }
      // 유저 원소속 FA는 11월 중엔 타 구단이 선점하지 않도록 12월 5일 이후로 유예
      if (faPlayer.formerTeamId === context.userTeamId && month === 11) {
        faPlayer._faTargetDate = `${today.slice(0, 4)}-12-05`;
        stillOpen.push(faPlayer);
        return;
      }

      const formerTeam = faPlayer.formerTeamId && context.getTeam ? context.getTeam(faPlayer.formerTeamId) : null;
      const retainAnnual = Math.round(((prof.demandTotal || 0) - (prof.demandSigningBonus || 0)) / Math.max(1, prof.demandYears || 1));
      let winTeam = null;

      // 1) AI 원소속구단 잔류 판정 (우선협상분과 합산해 전체 잔류율 ~65~70% 유지)
      if (formerTeam && formerTeam.id !== context.userTeamId) {
        const canAfford = formerTeam.getAvailableBudget() >= (prof.demandSigningBonus || 0) + retainAnnual;
        const baseRetain = !canAfford ? 0 : prof.faGrade === "A" ? 0.72 : prof.faGrade === "B" ? 0.60 : 0.45;
        const retainProb = baseRetain * (faPlayer.getTrueOvr() >= 90 ? 0.65 : 1) * (faPlayer.wantsMarketTest ? 0.55 : 1);
        if (rng() < retainProb) {
          winTeam = formerTeam;
        }
      }

      // 2) 외부 AI 구단 경쟁 영입 판정 (구단별 외부 영입 상한 준수 + 상위 3개 구단 가중 선택으로 단일 부자 구단 독식 완화)
      if (!winTeam) {
        const comp = getFAMarketCompetition(context, faPlayer, { excludeTeamId: context.userTeamId });
        const compMultiplier = prof.faGrade === "A" ? 2.0 : prof.faGrade === "B" ? 1.0 : 1.5;
        const expectedCompCash = Math.round((prof.prevSalary || 10000) * compMultiplier);
        const minExternalRoom = (prof.demandSigningBonus || 0) + retainAnnual + expectedCompCash;
        const extLimit = faSignLimitFromMarketSize(context.faMarketSizeAtOpen || (context.faPool || []).length || 20);
        const openDate = context.faMarketOpenDate || "";
        const extCountByTeam = {};
        (context.faSignedHistory || []).forEach((rec) => {
          if (!rec || rec.isRetention || !rec.toTeamId) return;
          if (openDate && rec.date && String(rec.date) < String(openDate)) return;
          extCountByTeam[rec.toTeamId] = (extCountByTeam[rec.toTeamId] || 0) + 1;
        });
        const candidates = (comp && Array.isArray(comp.rivals) ? comp.rivals : [])
          .map((r) => (context.getTeam ? context.getTeam(r.teamId) : null))
          .filter(
            (t) =>
              t &&
              t.id !== context.userTeamId &&
              (extCountByTeam[t.id] || 0) < extLimit &&
              t.getAvailableBudget() >= minExternalRoom
          );
        if (candidates.length > 0) {
          const top3 = candidates.slice(0, 3);
          const weights = [0.55, 0.30, 0.15].slice(0, top3.length);
          const wSum = weights.reduce((s, w) => s + w, 0);
          let roll = rng() * wSum;
          winTeam = top3[0];
          for (let wi = 0; wi < top3.length; wi++) {
            roll -= weights[wi];
            if (roll <= 0) {
              winTeam = top3[wi];
              break;
            }
          }
        }
      }

      // 영입 구단이 아직 없으면 7일 뒤 재도전 (1월 이월·가격 조정 유도)
      if (!winTeam) {
        const nextTry = addDaysToDate(today, 7);
        faPlayer._faTargetDate = String(nextTry) > maxTargetDate ? maxTargetDate : nextTry;
        stillOpen.push(faPlayer);
        return;
      }

      const years = prof.demandYears;
      const isRetention = winTeam.id === faPlayer.formerTeamId;
      const totalAmount = Math.max(
        minSalaryOf(context) * years,
        round100(prof.demandTotal * (isRetention ? 0.94 + rng() * 0.08 : 0.96 + rng() * 0.12))
      );
      const split = breakdownContract(totalAmount, prof.faGrade, years);

      winTeam.budget = clamp((winTeam.budget || 3000000) - split.DP, -7500000, 10000000);
      faPlayer.teamId = winTeam.id;
      faPlayer.acquiredVia = { type: "FA", date: today, fromTeamId: faPlayer.formerTeamId || null };
      if (!isRetention) faPlayer.teamSinceYear = context.currentYear || 2025;
      faPlayer.wantsMarketTest = false;
      delete faPlayer._faTargetDate;
      faPlayer.salary = split.annualBaseSalaryManwon;
      faPlayer.contractYears = contractYearsFor(context, stoveYear, years);
      faPlayer.faYears = 0;
      faPlayer.faCount = (Number(faPlayer.faCount) || 0) + 1;
      faPlayer.prevFaGrade = prof.faGrade || faPlayer.prevFaGrade || "B";
      faPlayer.faContract = { years, signingBonus: split.DP };
      winTeam.enlistPlayer(faPlayer);

      let compResult = null;
      if (formerTeam && !isRetention) {
        compResult = executeFACompensation(context, winTeam, formerTeam, faPlayer, options);
      }

      const rec = {
        playerId: faPlayer.id,
        playerName: faPlayer.name,
        pos: faPlayer.pos,
        age: faPlayer.age,
        faGrade: prof.faGrade,
        formerTeamId: faPlayer.formerTeamId,
        newTeamId: winTeam.id,
        newTeamName: winTeam.name,
        isRetention,
        years,
        annualSalary: split.annualBaseSalaryManwon,
        signingBonus: split.DP,
        incentives: split.Opt,
        totalAmount,
        phase: "OPEN",
        compensation: compResult,
        date: today,
        note: isRetention ? "자유협상 원소속 잔류 타결" : "외부 FA 이적 계약"
      };
      context.faSignedHistory.push(rec);
      const eokStr = `${(totalAmount / 10000).toFixed(1)}억`;
      signedEvents.push({
        ...rec,
        summary: `[FA 타결] ${winTeam.name}, ${faPlayer.name}(${faPlayer.pos}, ${prof.faGrade}등급)과 ${years}년 총액 ${eokStr} ${isRetention ? "잔류 계약" : "FA 영입"}`
      });
    });

    context.faPool = stillOpen;
    // [요청] AI 구단 타결만으로 역대 FA 총액 기록을 넘을 수 있다 — 주간 1회 대신 타결일마다 확인(멱등)
    if (signedEvents.length) checkStoveFaRecord(context);
    return signedEvents;
  }

  /**
   * [요청 4] FA 선수 리스트 세분화 필터링 및 등급(A/B/C) · 포지션별 통계 집계
   * @param {Array} faPool
   * @param {Object} filterSpec - { grade: 'ALL'|'A'|'B'|'C', posGroup: 'ALL'|'PITCHER'|'SP'|'RP'|'CL'|'C'|'IF'|'1B'|'2B'|'3B'|'SS'|'OF'|'DH', affiliation: 'ALL'|'HOME'|'EXTERNAL', sortBy: 'OVR'|'WAR'|'DEMAND'|'AGE' }
   * @param {GMGameContext} context
   */
  function filterAndGroupFAPlayers(faPool = [], filterSpec = {}, context = null) {
    const list = Array.isArray(faPool) ? faPool : [];
    const userTeamId = context && context.userTeamId ? context.userTeamId : null;
    const gradeFilter = (filterSpec.grade || "ALL").toUpperCase();
    const posFilter = (filterSpec.posGroup || "ALL").toUpperCase();
    const affFilter = (filterSpec.affiliation || "ALL").toUpperCase();
    const sortBy = (filterSpec.sortBy || "DEMAND").toUpperCase();

    const gradeCounts = { ALL: list.length, A: 0, B: 0, C: 0 };
    const posCounts = {
      ALL: list.length,
      PITCHER: 0,
      SP: 0,
      RP: 0,
      CL: 0,
      C: 0,
      IF: 0,
      "1B": 0,
      "2B": 0,
      "3B": 0,
      SS: 0,
      OF: 0,
      LF: 0,
      CF: 0,
      RF: 0,
      DH: 0
    };
    const affiliationCounts = { ALL: list.length, HOME: 0, EXTERNAL: 0 };

    const enriched = list.map((p) => {
      const prof = p.faProfile || evaluateFAPlayerMarketProfile(p, context);
      p.faProfile = prof;
      const g = prof.faGrade || "C";
      if (gradeCounts[g] != null) gradeCounts[g] += 1;

      const pos = String(p.pos || "DH").toUpperCase();
      if (posCounts[pos] != null) posCounts[pos] += 1;
      if (pos === "SP" || pos === "RP" || pos === "CL" || p.type === "pitcher") {
        posCounts.PITCHER += 1;
      }
      if (pos === "1B" || pos === "2B" || pos === "3B" || pos === "SS") {
        posCounts.IF += 1;
      }
      if (pos === "LF" || pos === "CF" || pos === "RF" || pos === "OF") {
        posCounts.OF += 1;
      }

      const isHome = userTeamId && p.formerTeamId === userTeamId;
      if (isHome) affiliationCounts.HOME += 1;
      else affiliationCounts.EXTERNAL += 1;

      return p;
    });

    const filtered = enriched.filter((p) => {
      const prof = p.faProfile;
      const g = (prof && prof.faGrade) || "C";
      if (gradeFilter !== "ALL" && g !== gradeFilter) return false;

      const pos = String(p.pos || "DH").toUpperCase();
      if (posFilter !== "ALL") {
        if (posFilter === "PITCHER") {
          if (!(pos === "SP" || pos === "RP" || pos === "CL" || p.type === "pitcher")) return false;
        } else if (posFilter === "IF") {
          if (!(pos === "1B" || pos === "2B" || pos === "3B" || pos === "SS")) return false;
        } else if (posFilter === "OF") {
          if (!(pos === "LF" || pos === "CF" || pos === "RF" || pos === "OF")) return false;
        } else if (pos !== posFilter) {
          return false;
        }
      }

      if (affFilter === "HOME" && (!userTeamId || p.formerTeamId !== userTeamId)) return false;
      if (affFilter === "EXTERNAL" && userTeamId && p.formerTeamId === userTeamId) return false;

      return true;
    });

    filtered.sort((a, b) => {
      const pa = a.faProfile || {};
      const pb = b.faProfile || {};
      if (sortBy === "OVR") {
        const oa = typeof a.getTrueOvr === "function" ? a.getTrueOvr() : 70;
        const ob = typeof b.getTrueOvr === "function" ? b.getTrueOvr() : 70;
        return ob - oa;
      }
      if (sortBy === "WAR") {
        // [수정·감사] 프로파일 필드명은 WAR_3yr — 기존 pb.war3yr(미존재)로 항상 0 → 무정렬이었다
        return (pb.WAR_3yr || 0) - (pa.WAR_3yr || 0);
      }
      if (sortBy === "AGE") {
        return (a.age || 30) - (b.age || 30);
      }
      return (pb.demandTotal || 0) - (pa.demandTotal || 0);
    });

    return {
      players: filtered,
      totalCount: list.length,
      filteredCount: filtered.length,
      gradeCounts,
      posCounts,
      affiliationCounts
    };
  }

  // [협상 v2] FA 거절 피드백 — 부족 총액·조항·연수·경쟁 입찰·인내심 우선순위로 최대 2줄 힌트
  function buildFAFeedback({ evalResult, offer, persona, competingBid, patience }) {
    const hints = [];
    let code = null;
    const gapManwon = Math.max(0, Math.round((evalResult.target.V_req || 0) - (offer.totalManwon || 0)));
    const gapUtility = Math.max(0, evalResult.U_target - evalResult.U_offer);
    const wantsClause = persona && persona.wants;
    const hasWantedClause =
      wantsClause === "NO_TRADE"
        ? Boolean(offer.clauses && offer.clauses.noTrade)
        : wantsClause === "FA_OPT_OUT"
        ? Boolean(offer.clauses && offer.clauses.optOutAfter)
        : wantsClause === "INCENTIVE"
        ? (offer.Opt || 0) > 0
        : true;

    if (gapManwon > 0) {
      code = "SHORT_TOTAL";
      hints.push(`총액 ${(gapManwon / 10000).toFixed(1)}억 부족 (충족률 ${Math.round(evalResult.ratio * 100)}%)`);
    }
    if (wantsClause && !hasWantedClause) {
      code = code || "NEEDS_CLAUSE";
      hints.push(
        wantsClause === "NO_TRADE"
          ? "노트레이드 조항을 요구합니다"
          : wantsClause === "FA_OPT_OUT"
          ? "FA 옵트아웃 조항을 요구합니다"
          : "성과 인센티브를 요구합니다"
      );
    }
    if (offer.Y < evalResult.target.Y && evalResult.ratio < 1) {
      code = code || "NEEDS_YEARS";
      hints.push(`${evalResult.target.Y}년 계약을 원합니다 (현재 ${offer.Y}년)`);
    }
    const offerGuarantee = (offer.DP || 0) + (offer.BS || 0);
    const targetGuarantee = (evalResult.target.DP || 0) + (evalResult.target.BS || 0);
    if ((offer.Opt || 0) > 0 && offerGuarantee < targetGuarantee && evalResult.ratio < 1) {
      code = code || "SHORT_GUARANTEE";
      hints.push("옵션 비중이 높습니다 — 보장액(계약금·연봉)을 올려 주세요");
    }
    if (competingBid && evalResult.U_offer < competingBid.U_offer) {
      code = code || "RIVAL_BID";
      hints.push(`경쟁 구단이 ${((competingBid.U_offer - evalResult.U_offer) / 10000).toFixed(1)}억 더 제시했습니다`);
    }
    if (patience <= 30) {
      code = code || "PATIENCE_LOW";
      hints.push(`에이전트 인내심이 얼마 남지 않았습니다 (${patience}%)`);
    }
    return {
      code,
      gapManwon,
      gapUtility,
      requiredYears: evalResult.target.Y,
      requiredClause: wantsClause && !hasWantedClause ? wantsClause : null,
      hints: hints.slice(0, 2)
    };
  }

  /**
   * [요청 3] 실제 다회차(최대 3라운드) 양방향 FA 협상 및 즉시 계약 타결 엔진
   * - 우선협상 기간(PRIORITY)에는 원소속구단 선수와 독점 협상(타 구단 입찰 배제 + 충성도 보너스 +7%)
   * - 전 구단 개방 기간(OPEN)에는 타 AI 구단 경쟁 오퍼 생성 및 에이전트 역제안(Counter-Offer) 발생
   * - 타결 시 즉시 구단 로스터 편입 및 외부 A/B/C 등급 보상선수/보상금 정산
   */
  /**
   * [FA 팀별 경쟁구도] FA 선수 1명에 대해 실제 구단별 포지션 필요도·여유 예산·원소속 여부를 바탕으로
   * 관심 구단(최대 3팀)·참여 사유·예상 입찰액·최대 한도·시장 과열도(쟁탈전/경쟁/단독 협상)를 산출한다.
   */
  function getFAMarketCompetition(context, faPlayer, options = {}) {
    if (!context || !faPlayer) {
      return { heat: "COOL", heatLabel: "단독 협상", rivals: [], topRival: null };
    }
    const prof = faPlayer.faProfile || evaluateFAPlayerMarketProfile(faPlayer);
    const excludeTeamId = options.excludeTeamId != null ? options.excludeTeamId : context.userTeamId;
    const analyzeNeedsFn =
      (KBO_GM && KBO_GM.Draft && typeof KBO_GM.Draft.analyzeTeamNeeds === "function" && KBO_GM.Draft.analyzeTeamNeeds) ||
      (() => ({}));

    const compMultiplier = prof.faGrade === "A" ? 2.0 : prof.faGrade === "B" ? 1.0 : 1.5;
    const expectedCompCash = Math.round((prof.prevSalary || 10000) * compMultiplier);
    const demandYears = Math.max(1, prof.demandYears || 4);
    const demandAnnual = prof.demandTotal / demandYears;
    const demandBonus = prof.demandSigningBonus || prof.demandTotal * 0.35;
    const gradeBoost = prof.faGrade === "A" ? 12 : prof.faGrade === "B" ? 6 : 0;

    const rivals = [];
    (context.kboTeams || []).forEach((team) => {
      if (!team || team.id === excludeTeamId) return;
      const isFormerTeam = team.id === faPlayer.formerTeamId;
      // 스몰마켓(NC·키움) A급 외부 영입 자제 (runFAMarketSession과 동일 규칙)
      if (!isFormerTeam && prof.faGrade === "A" && ["NC", "KIW"].includes(team.id)) return;

      const minBudgetRequired = demandBonus + demandAnnual + (isFormerTeam ? 0 : expectedCompCash);
      const teamRoom = typeof team.getAvailableBudget === "function" ? team.getAvailableBudget() : 0;
      if (teamRoom < minBudgetRequired) return;

      const needs = analyzeNeedsFn(team) || {};
      const posNeed = Number(needs[faPlayer.pos] || 0);
      const roomBonus = clamp(((teamRoom - minBudgetRequired) / 600000) * 14, 0, 18);
      const interestScore = Math.round(
        (isFormerTeam ? 42 : 16) + Math.min(48, posNeed * 7) + roomBonus + gradeBoost
      );

      // 원소속이거나 실질 관심이 충분한 구단만 경쟁 후보에 포함
      if (!isFormerTeam && interestScore < 44) return;

      const reason = isFormerTeam
        ? "원소속 잔류 의지"
        : posNeed >= 6
          ? "포지션 급구"
          : teamRoom >= minBudgetRequired * 2.0
            ? "자금력 우위"
            : "전력 보강";

      const baseFactor = prof.faGrade === "A" ? 0.98 : prof.faGrade === "B" ? 0.95 : 0.91;
      const estFactor = clamp(baseFactor + (interestScore - 52) * 0.0018, 0.88, 1.07);
      const estTotal = Math.max(minSalaryOf(context) * demandYears, round100(prof.demandTotal * estFactor));
      const maxCeilingManwon = round100(
        estTotal * (isFormerTeam ? 1.12 : posNeed >= 6 ? 1.10 : 1.06)
      );
      const split = breakdownContract(estTotal, prof.faGrade, demandYears);
      const ev = evaluateOfferAcceptance(
        faPlayer,
        { Y: split.Y, DP: split.DP, BS: split.BS, Opt: split.Opt },
        prof.breakdown,
        { isHomeTeam: isFormerTeam, context }
      );

      rivals.push({
        teamId: team.id,
        teamName: team.name,
        isFormerTeam,
        reason,
        posNeed: +posNeed.toFixed(1),
        interestScore,
        Y: split.Y,
        DP: split.DP,
        BS: split.BS,
        Opt: split.Opt,
        annualBS: split.annualBaseSalaryManwon,
        totalManwon: split.totalManwon,
        maxCeilingManwon,
        U_offer: ev.U_offer,
        status: "ACTIVE",
        raised: false
      });
    });

    rivals.sort((a, b) => b.interestScore - a.interestScore || b.totalManwon - a.totalManwon);
    const topRivals = rivals.slice(0, 3);
    const count = topRivals.length;
    const heat = count >= 3 || (count >= 2 && prof.faGrade === "A") ? "HOT" : count >= 1 ? "WARM" : "COOL";
    const heatLabel = heat === "HOT" ? `쟁탈전 (${count}팀)` : heat === "WARM" ? `경쟁 (${count}팀)` : "단독 협상";
    return {
      heat,
      heatLabel,
      rivals: topRivals,
      topRival: topRivals[0] || null
    };
  }

  function negotiateFAPlayerDirect(context, playerId, offerSpec = {}, options = {}) {
    if (!context || !Array.isArray(context.faPool)) {
      return { ok: false, message: "유효한 FA 시장 컨텍스트가 없습니다." };
    }
    const userTeam = context.getUserTeam ? context.getUserTeam() : null;
    if (!userTeam) {
      return { ok: false, message: "유저 구단 정보를 찾을 수 없습니다." };
    }

    const faPlayer = context.faPool.find((p) => p.id === playerId);
    if (!faPlayer) {
      return { ok: false, message: "해당 선수는 이미 계약이 완료되었거나 FA 명단에 없습니다." };
    }

    // [요청·규정] 협상 개시일 가드 — 공시 다음 날부터 협상(11/5 공시 → 11/6 협상 개시)
    // [감사] 전년 스토브 날짜 잔존 가드 — 새 공시(11/5) 전에는 지난해 개시일이 남아 있어도 협상 불가
    const staleOpenYear = Number(String(context.faNegotiationOpenDate || "").slice(0, 4));
    const nowYear = Number(context.currentYear) || Number(String(context.currentDate || "").slice(0, 4));
    if (context.faNegotiationOpenDate && staleOpenYear && nowYear && staleOpenYear < nowYear) {
      return {
        ok: false,
        message: "[FA 협상 개시 전] 새 FA 공시(11월 5일) 후 11월 6일부터 협상할 수 있습니다."
      };
    }
    if (context.faNegotiationOpenDate && String(context.currentDate || "") < String(context.faNegotiationOpenDate)) {
      return {
        ok: false,
        message: `[FA 협상 개시 전] FA 공시 다음 날(${context.faNegotiationOpenDate})부터 협상할 수 있습니다.`
      };
    }

    const prof = faPlayer.faProfile || evaluateFAPlayerMarketProfile(faPlayer, context);
    faPlayer.faProfile = prof;

    if (!context.faMarketPhase) {
      context.faMarketPhase = "PRIORITY";
    }
    const phase = context.faMarketPhase;
    const isHomeTeam = faPlayer.formerTeamId === userTeam.id;

    // 1. 우선협상 기간(PRIORITY) 검증: 원소속구단 선수만 협상 가능
    if (phase === "PRIORITY" && !isHomeTeam && !options.allowExternalInPriority) {
      return {
        ok: false,
        code: "PRIORITY_WINDOW_RESTRICTED",
        phase,
        playerName: faPlayer.name,
        formerTeamName: faPlayer.formerTeamName || faPlayer.formerTeamId,
        message: `[우선협상 기간 제한] 현재 '원소속구단 우선협상 기간'입니다. 타 구단(${faPlayer.formerTeamName || faPlayer.formerTeamId}) 소속 FA ${faPlayer.name} 선수와는 ${context.faPriorityEndsDate || "우선협상 종료일"} 전 구단 자유협상 개시 후 협상할 수 있습니다.`
      };
    }

    const persona = getNegotiationPersona(faPlayer);
    const rng = options.rng || Math.random;
    const buildCompetitionSnapshot = () => getFAMarketCompetition(context, faPlayer, { excludeTeamId: userTeam.id });

    // 2. 선수별 다회차 협상 상태 초기화/조회
    if (!faPlayer.faNegotiationState) {
      const comp = phase === "OPEN" ? buildCompetitionSnapshot() : { heat: "COOL", heatLabel: "우선협상", rivals: [], topRival: null };
      faPlayer.faNegotiationState = {
        round: 0,
        maxRounds: persona && persona.patience >= 0.6 ? 4 : 3,
        status: "ACTIVE", // ACTIVE | COUNTERED | SIGNED | WALKED_AWAY
        patience: 100,
        competingBid: comp.topRival,
        rivals: comp.rivals,
        heat: comp.heat,
        heatLabel: comp.heatLabel,
        rivalEvents: [],
        lastCounterOffer: null,
        history: []
      };
    } else if (phase === "OPEN" && (!Array.isArray(faPlayer.faNegotiationState.rivals) || !faPlayer.faNegotiationState.rivals.length) && !faPlayer.faNegotiationState.competingBid) {
      // 우선협상에서 시작해 오픈마켓으로 넘어온 협상에도 팀별 경쟁구도 주입
      const comp = buildCompetitionSnapshot();
      faPlayer.faNegotiationState.rivals = comp.rivals;
      faPlayer.faNegotiationState.competingBid = comp.topRival;
      faPlayer.faNegotiationState.heat = comp.heat;
      faPlayer.faNegotiationState.heatLabel = comp.heatLabel;
    }

    const negState = faPlayer.faNegotiationState;
    if (negState.status === "WALKED_AWAY") {
      return {
        ok: false,
        code: "NEGOTIATION_BROKEN",
        negotiationState: negState,
        message: `${faPlayer.name} 선수 측 에이전트가 이미 협상 결렬을 선언하여 더 이상 개별 제안을 받지 않습니다.`
      };
    }

    // 3. 유저 제시 조건 정규화 (역제안 즉시 수락 옵션 지원)
    let offerY = clamp(Math.round(Number(offerSpec.Y || offerSpec.years || prof.demandYears || 4)), 1, 6);
    let offerDP = Math.max(0, round100(Number(offerSpec.DP != null ? offerSpec.DP : offerSpec.signingBonus || 0)));
    let offerBS = Math.max(
      minSalaryOf(context) * offerY,
      round100(
        Number(
          offerSpec.BS != null
            ? offerSpec.BS
            : offerSpec.annualBS != null
            ? Number(offerSpec.annualBS) * offerY
            : prof.demandBaseSalaryTotal
        )
      )
    );
    const normIncentiveClauses = normalizeIncentiveClauses(
      faPlayer,
      offerSpec.incentiveClauses || (offerSpec.clauses && offerSpec.clauses.incentiveClauses)
    );
    let offerOpt = normIncentiveClauses.length
      ? normIncentiveClauses.reduce((s, c) => s + c.amountManwon, 0) * offerY
      : Math.max(0, round100(Number(offerSpec.Opt != null ? offerSpec.Opt : offerSpec.incentives || 0)));

    if (options.acceptCounterOffer && negState.lastCounterOffer) {
      const co = negState.lastCounterOffer;
      offerY = co.Y;
      offerDP = co.DP;
      offerBS = co.BS;
      offerOpt = co.Opt;
    }

    const annualSalary = Math.max(minSalaryOf(context), round100(offerBS / offerY));
    const totalOfferManwon = offerDP + offerBS + offerOpt;

    // 예산 확인 (계약금 + 첫해 연봉 + 외부 영입 시 예상 현금보상금 지불 가능 여부)
    const expectedCompCash = isHomeTeam
      ? 0
      : Math.round((prof.prevSalary || 15000) * (prof.faGrade === "A" ? 2.0 : prof.faGrade === "B" ? 1.0 : 1.5));
    // 여유 예산(예산 - 연봉총액) 안에서 계약금 + 첫해 연봉 + 예상 보상금을 모두 감당해야 한다
    const userRoom = userTeam.getAvailableBudget();
    const userAnnualNeed = annualSalary; // FA 공시 선수는 연봉총액에서 빠져 있으므로 잔류든 영입이든 첫해 연봉 전액이 필요
    if (userRoom < offerDP + userAnnualNeed + expectedCompCash) {
      return {
        ok: false,
        code: "INSUFFICIENT_BUDGET",
        message: `여유 예산(${(userRoom / 10000).toFixed(2)}억)이 계약금(${(offerDP / 10000).toFixed(2)}억) + 연봉(${(userAnnualNeed / 10000).toFixed(2)}억) + 예상 보상금(${(expectedCompCash / 10000).toFixed(2)}억) 합계보다 부족합니다. 구단주 증액 요청을 검토하세요.`
      };
    }

    // [규약 제173조] 외부 FA 영입 한도는 타구단 소속 FA에만 적용(원소속 잔류는 제한 없음)
    const isOwnFADirect = faPlayer.formerTeamId === userTeam.id;
    if (phase === "OPEN" && !isOwnFADirect) {
      const directLimit = faSignLimitFromMarketSize(
        Number(context.faMarketSizeAtOpen) || (context.faPool || []).length + countUserFASignsThisStove(context)
      );
      if (countUserFASignsThisStove(context) >= directLimit) {
        return { ok: false, code: "FA_SIGN_LIMIT", message: `구단당 외부 FA 영입 한도(${directLimit}명)에 도달했습니다. 이번 겨울에는 더 이상 타구단 FA를 영입할 수 없습니다.` };
      }
    }
    {
      const deptHeads = KBO_GM && KBO_GM.DeptHeads;
      const appr =
        deptHeads && typeof deptHeads.ownerApproval === "function"
          ? deptHeads.ownerApproval(context, "BIG_CONTRACT", totalOfferManwon)
          : null;
      if (appr && appr.ok === false) {
        return { ok: false, code: "OWNER_DENIED", message: appr.reason };
      }
    }

    negState.round += 1;

    const hasNegotiator =
      (context.gmProfile && context.gmProfile.trait === "NEGOTIATOR") || (context.negotiationDiscount || 0) > 0;

    const evalResult = evaluateOfferAcceptance(
      faPlayer,
      {
        Y: offerY,
        DP: offerDP,
        BS: offerBS,
        Opt: offerOpt,
        clauses: offerSpec.clauses || {},
        incentiveClauses: normIncentiveClauses
      },
      prof.breakdown,
      {
        isHomeTeam,
        isPriorityPhase: phase === "PRIORITY",
        hasNegotiatorTrait: hasNegotiator,
        rng,
        context,
        persona
      }
    );

    // [FA 팀별 경쟁구도] 오픈 마켓에서 유저 제안에 따라 경쟁 구단이 상향 입찰하거나 한도 초과 시 철수
    if (phase === "OPEN") {
      if (!Array.isArray(negState.rivalEvents)) negState.rivalEvents = [];
      if ((!Array.isArray(negState.rivals) || !negState.rivals.length) && negState.round >= 2 && persona && rng() < persona.leakRisk) {
        const comp = buildCompetitionSnapshot();
        negState.rivals = comp.rivals;
        negState.heat = comp.heat;
        negState.heatLabel = comp.heatLabel;
      }
      if (Array.isArray(negState.rivals) && negState.rivals.length) {
        negState.rivals.forEach((rv) => {
          if (rv.status !== "ACTIVE") return;
          if (totalOfferManwon > rv.maxCeilingManwon) {
            rv.status = "DROPPED";
            negState.rivalEvents.push(`${rv.teamName} 철수 (한도 ${(rv.maxCeilingManwon / 10000).toFixed(1)}억 초과)`);
          } else if (
            negState.round >= 2 &&
            !rv.raised &&
            rv.interestScore >= 65 &&
            totalOfferManwon >= rv.totalManwon * 0.96 &&
            rv.maxCeilingManwon > totalOfferManwon
          ) {
            const raisedTotal = Math.min(rv.maxCeilingManwon, round100(totalOfferManwon * 1.03));
            if (raisedTotal > rv.totalManwon) {
              const raisedSplit = breakdownContract(raisedTotal, prof.faGrade, rv.Y);
              const raisedEval = evaluateOfferAcceptance(
                faPlayer,
                { Y: raisedSplit.Y, DP: raisedSplit.DP, BS: raisedSplit.BS, Opt: raisedSplit.Opt },
                prof.breakdown,
                { isHomeTeam: rv.isFormerTeam, context }
              );
              rv.DP = raisedSplit.DP;
              rv.BS = raisedSplit.BS;
              rv.Opt = raisedSplit.Opt;
              rv.annualBS = raisedSplit.annualBaseSalaryManwon;
              rv.totalManwon = raisedSplit.totalManwon;
              rv.U_offer = raisedEval.U_offer;
              rv.raised = true;
              const evTxt = `${rv.teamName} 상향 입찰 → ${rv.Y}년 ${(rv.totalManwon / 10000).toFixed(1)}억`;
              negState.rivalEvents.push(evTxt);
              if (context) {
                if (!Array.isArray(context.leagueNews)) context.leagueNews = [];
                context.leagueNews.unshift({
                  date: context.currentDate || "",
                  type: "FA",
                  headline: `[FA 영입전 속보] ${rv.teamName}, ${faPlayer.name}에 ${rv.Y}년 ${(rv.totalManwon / 10000).toFixed(1)}억 상향 베팅!`,
                  text: `${rv.teamName}이(가) FA ${faPlayer.name} 영입전에서 조건을 끌어올리며 경쟁에 불을 붙였습니다.`
                });
                if (context.leagueNews.length > 200) context.leagueNews.length = 200;
              }
            }
          }
        });
        const activeRivals = negState.rivals.filter((rv) => rv.status === "ACTIVE").sort((a, b) => b.U_offer - a.U_offer);
        negState.competingBid = activeRivals[0] || null;
      }
    }

    // 오픈 마켓에서 경쟁 구단 오퍼가 있을 경우 경쟁 오퍼 대비 경쟁력 체크 (1:1 면담 잔류 호감 시 매칭 문턱 완화)
    const competingBid = phase === "OPEN" ? negState.competingBid : null;
    const matchThreshold = isHomeTeam && faPlayer._faLoyaltyBonus && !faPlayer.wantsMarketTest ? 0.91 : 0.97;
    const beatsCompetingBid =
      !competingBid || evalResult.U_offer >= competingBid.U_offer * matchThreshold || options.acceptCounterOffer;

    const offerForFeedback = {
      Y: offerY,
      DP: offerDP,
      BS: offerBS,
      Opt: offerOpt,
      totalManwon: totalOfferManwon,
      clauses: offerSpec.clauses || {}
    };

    const isAccepted =
      Boolean(options.acceptCounterOffer) || (evalResult.accepted && beatsCompetingBid);

    if (isAccepted) {
      // 즉시 계약 체결 처리!
      negState.status = "SIGNED";
      userTeam.budget = clamp((userTeam.budget || 3000000) - offerDP, -7500000, 10000000);

      const formerTeam = context.getTeam ? context.getTeam(faPlayer.formerTeamId) : null;
      faPlayer.teamId = userTeam.id;
      claimUniqueNumber(userTeam, faPlayer); // [수정·감사8] 이적 후 배번 중복 방지
      faPlayer.acquiredVia = { type: "FA", date: context.currentDate || null, fromTeamId: faPlayer.formerTeamId || null }; // 시즌 회고 리포트용 영입 경로
      // [수정·감사] 잔류(원소속 재계약)는 연속 시즌 유지 — 타 구단 영입만 리셋(프랜차이즈 예외 자격 보존)
      if (faPlayer.formerTeamId !== userTeam.id) faPlayer.teamSinceYear = context.currentYear || 2025;
      faPlayer.wantsMarketTest = false; // 새 계약 체결로 시장 평가 욕구 해소
      faPlayer.salary = annualSalary;
      faPlayer.contractYears = contractYearsFor(context, getStoveSeasonKey(context), offerY);
      faPlayer.faYears = 0;
      faPlayer.faCount = (Number(faPlayer.faCount) || 0) + 1;
      faPlayer.prevFaGrade = (faPlayer.faProfile && faPlayer.faProfile.faGrade) || (negState && negState.faGrade) || faPlayer.prevFaGrade || "B";
      const offerClauses = offerSpec.clauses || {};
      const contractStartSeason = getStoveSeasonKey(context);
      faPlayer.faContract = {
        years: offerY,
        signingBonus: offerDP,
        startSeason: contractStartSeason,
        clauses: {
          noTrade: Boolean(offerClauses.noTrade),
          optOutAfter: offerClauses.optOutAfter === 1 || offerClauses.optOutAfter === 2 ? offerClauses.optOutAfter : null,
          teamOption: offerClauses.teamOption
            ? {
                year: 3,
                extraYears: offerClauses.teamOption === 2 || offerClauses.teamOption === "2+2" ? 2 : 1,
                salaryManwon: annualSalary
              }
            : null
        },
        incentiveClauses: normIncentiveClauses.length ? normIncentiveClauses : null
      }; // [요청 12 + 협상 v2 + 세부 인센티브] 계약금 안분·조항·세부 인센티브 기록
      if (offerOpt > 0 && !normIncentiveClauses.length) {
        faPlayer.incentiveOptionKey = offerOpt >= 3000 ? "MAJOR_OPT" : "MODEST_OPT";
        faPlayer.incentiveClauseManwon = offerOpt;
        faPlayer.incentiveStartSeason = contractStartSeason;
      }

      // FA 풀에서 제거하고 유저 구단 1군(정원 초과 시 백업 2군 강등)에 등록
      context.faPool = context.faPool.filter((p) => p.id !== faPlayer.id);
      if (userTeam.roster1G.length < entryRegLimit(userTeam)) {
        faPlayer.status = "1GUN";
        userTeam.roster1G.push(faPlayer);
      } else {
        const demote1G = userTeam.roster1G
          .filter((p) => p.nationality === "KOR")
          .sort((a, b) => a.getTrueOvr() - b.getTrueOvr())[0];
        if (demote1G) {
          userTeam.roster1G = userTeam.roster1G.filter((p) => p.id !== demote1G.id);
          userTeam.enlistPlayer(demote1G, "2GUN"); // 2026-10-28: 2군 만원 시 국내 최저→육성군 캐스케이드
        }
        faPlayer.status = "1GUN";
        userTeam.roster1G.push(faPlayer);
      }

      if (typeof faPlayer.updateScoutingReport === "function") {
        faPlayer.updateScoutingReport(context.scoutLevel || 1, true);
      }

      // 외부 FA 영입인 경우 즉시 보상금 및 20인/25인 외 보상선수 지명 실행
      let compResult = null;
      if (formerTeam && formerTeam.id !== userTeam.id) {
        compResult = executeFACompensation(context, userTeam, formerTeam, faPlayer, options);
      }

      if (prof.faGrade === "A") {
        userTeam.fanRatio = clamp((userTeam.fanRatio || 50) + 6, 0, 100);
      } else if (prof.faGrade === "B") {
        userTeam.fanRatio = clamp((userTeam.fanRatio || 50) + 3, 0, 100);
      }
      if (KBO_GM && KBO_GM.Press && typeof KBO_GM.Press.notifyBigSigning === "function") {
        KBO_GM.Press.notifyBigSigning(context, userTeam, faPlayer, "FA");
      }
      delete faPlayer._faLoyaltyBonus;

      const signedRecord = {
        playerId: faPlayer.id,
        playerName: faPlayer.name,
        pos: faPlayer.pos,
        age: faPlayer.age,
        faGrade: prof.faGrade,
        formerTeamId: faPlayer.formerTeamId,
        newTeamId: userTeam.id,
        newTeamName: userTeam.name,
        isRetention: isHomeTeam,
        phase,
        round: negState.round,
        years: offerY,
        annualSalary,
        signingBonus: offerDP,
        baseSalaryTotal: offerBS,
        incentives: offerOpt,
        totalAmount: totalOfferManwon,
        clauses: faPlayer.faContract.clauses,
        compensation: compResult,
        date: context.currentDate || null // [리그 뉴스] 정렬용
      };

      if (!Array.isArray(context.faSignedHistory)) {
        context.faSignedHistory = [];
      }
      context.faSignedHistory.push(signedRecord);

      // [요청] 100억 이상 외부 FA 영입 — 입단식·팬심·소식 (2026 실사례: 구자욱 308억)
      const welcomeEvent = maybeHostFaWelcome(context, userTeam, signedRecord);
      checkStoveFaRecord(context);

      negState.history.push({
        round: negState.round,
        phase,
        offer: { Y: offerY, DP: offerDP, BS: offerBS, Opt: offerOpt, totalManwon: totalOfferManwon },
        outcome: "SIGNED",
        ratio: evalResult.ratio,
        feedback: null,
        comment: evalResult.playerComment
      });

      return {
        ok: true,
        outcome: "SIGNED",
        phase,
        round: negState.round,
        maxRounds: negState.maxRounds,
        signedContract: signedRecord,
        compensation: compResult,
        evalResult,
        feedback: null,
        negotiationState: negState,
        welcomeEvent,
        message: `🎉 [${faPlayer.name} FA 계약 타결!] ${offerY}년 총액 ${(totalOfferManwon / 10000).toFixed(2)}억 원 (계약금 ${(offerDP / 10000).toFixed(2)}억 · 연봉 ${(annualSalary / 10000).toFixed(2)}억 · 옵션 ${(offerOpt / 10000).toFixed(2)}억)${compResult ? ` | 보상: ${compResult.summary}` : " (원소속 잔류 · 보상 없음)"}${welcomeEvent ? ` · ${welcomeEvent.message}` : ""}`
      };
    }

    // 4. 미타결 시: 성향 기반 인내심 감소(20 + greed*20). 헐값 오퍼(ratio < 0.76)이거나 라운드/인내심 소진 시 결렬
    const patienceLoss = persona ? Math.round(20 + Number(persona.greed || 0.5) * 20) : evalResult.ratio < 0.85 ? 45 : 25;
    negState.patience = Math.max(0, negState.patience - patienceLoss);
    const feedback = buildFAFeedback({
      evalResult,
      offer: offerForFeedback,
      persona,
      competingBid,
      patience: negState.patience
    });

    if (evalResult.ratio < 0.76 || negState.round >= negState.maxRounds || negState.patience <= 0) {
      negState.status = "WALKED_AWAY";
      const walkReason =
        evalResult.ratio < 0.76
          ? `"구단이 제시한 총액 ${(totalOfferManwon / 10000).toFixed(1)}억 원(충족률 ${(evalResult.ratio * 100).toFixed(1)}%)은 제 자존심을 짓밟는 조건입니다. 협상 테이블을 접겠습니다!"`
          : `"${negState.maxRounds}차례 협상에도 불구하고 구단과의 시각차를 좁히지 못했습니다. 다른 구단의 오퍼를 알아보겠습니다."`;

      negState.history.push({
        round: negState.round,
        phase,
        offer: { Y: offerY, DP: offerDP, BS: offerBS, Opt: offerOpt, totalManwon: totalOfferManwon },
        outcome: "WALKED_AWAY",
        ratio: evalResult.ratio,
        feedback,
        comment: walkReason
      });

      return {
        ok: true,
        outcome: "WALKED_AWAY",
        phase,
        round: negState.round,
        maxRounds: negState.maxRounds,
        evalResult,
        feedback,
        negotiationState: negState,
        message: `❌ [${faPlayer.name} 협상 최종 결렬 (${negState.round}/${negState.maxRounds}차)] ${walkReason}`
      };
    }

    // 5. 에이전트 역제안(Counter-Offer) 산출 (1~2라운드 미타결 시)
    negState.status = "COUNTERED";
    const targetBD = prof.breakdown || breakdownContract(prof.demandTotal, prof.faGrade, prof.demandYears);
    const concessionRate = isHomeTeam ? (phase === "PRIORITY" ? 0.95 : 0.98) : 1.02;
    const baseTargetTotal = competingBid
      ? Math.max(targetBD.totalManwon * concessionRate, competingBid.totalManwon * 1.02)
      : targetBD.totalManwon * concessionRate;

    // 유저 제안과 에이전트 목표치 사이에서 현실적인 역제안(가중평균 72:28) 생성
    const counterY = clamp(Math.round((targetBD.Y * 0.65 + offerY * 0.35)), 1, 6);
    const counterTotal = Math.max(
      totalOfferManwon + 5000,
      round100(baseTargetTotal * 0.72 + totalOfferManwon * 0.28)
    );
    const counterSplit = breakdownContract(counterTotal, prof.faGrade, counterY, {
      competitionLevel: phase === "OPEN" ? 0.75 : 0.45
    });

    const counterOffer = {
      Y: counterY,
      DP: counterSplit.DP,
      BS: counterSplit.BS,
      Opt: counterSplit.Opt,
      annualBS: counterSplit.annualBaseSalaryManwon,
      totalManwon: counterSplit.totalManwon
    };
    negState.lastCounterOffer = counterOffer;

    const rivalMsg = competingBid
      ? ` 현재 [${competingBid.teamName}] 측에서 ${competingBid.Y}년 총액 ${(competingBid.totalManwon / 10000).toFixed(1)}억 원 오퍼를 제시한 상태입니다.`
      : phase === "PRIORITY"
      ? ` 원소속구단 예우를 감안해 요구액을 일부 조정했습니다.`
      : "";

    const agentComment = `"${evalResult.playerComment}${rivalMsg} 에이전트 측 수정 역제안은 [${counterOffer.Y}년 총액 ${(counterOffer.totalManwon / 10000).toFixed(2)}억 원 (계약금 ${(counterOffer.DP / 10000).toFixed(2)}억 / 연봉 ${(counterOffer.annualBS / 10000).toFixed(2)}억 / 옵션 ${(counterOffer.Opt / 10000).toFixed(2)}억)] 입니다."`;

    negState.history.push({
      round: negState.round,
      phase,
      offer: { Y: offerY, DP: offerDP, BS: offerBS, Opt: offerOpt, totalManwon: totalOfferManwon },
      counterOffer,
      outcome: "COUNTER_OFFER",
      ratio: evalResult.ratio,
      feedback,
      comment: agentComment
    });

    return {
      ok: true,
      outcome: "COUNTER_OFFER",
      phase,
      round: negState.round,
      maxRounds: negState.maxRounds,
      counterOffer,
      competingBid,
      evalResult,
      feedback,
      negotiationState: negState,
      message: `💬 [${faPlayer.name} ${negState.round}/${negState.maxRounds}차 협상 — 에이전트 역제안] ${agentComment}`
    };
  }

  /**
   * 타구단 FA 영입 시 보호선수(A등급 20인 / B등급 25인) 외 보상선수 1명 자동 지명 및 보상금 정산
   */
  function executeFACompensation(context, signingTeam, formerTeam, signedFAPlayer, options = {}) {
    const profile = signedFAPlayer.faProfile || evaluateFAPlayerMarketProfile(signedFAPlayer);
    const gradeRule = FA_GRADE_RULES[profile.faGrade] || FA_GRADE_RULES.C;
    const prevSalary = profile.prevSalary || signedFAPlayer.salary || 15000;

    // 원소속구단 재계약(잔류)이거나 C등급이면 보상선수 없음
    if (!formerTeam || signingTeam.id === formerTeam.id) {
      return null;
    }

    if (profile.faGrade === "C") {
      const cashComp = Math.round(prevSalary * gradeRule.cashOnlyMultiplier);
      // [수정·감사] 예산 공통 클램프(-75억~1000억) — 기존 C등급 경로만 무클램프로 하한을 이탈할 수 있었다
      signingTeam.budget = clamp((signingTeam.budget || 0) - cashComp, -7500000, 10000000);
      formerTeam.budget = clamp((formerTeam.budget || 0) + cashComp, -7500000, 10000000);
      return {
        faGrade: "C",
        fromTeamId: signingTeam.id,
        toTeamId: formerTeam.id,
        cashCompensation: cashComp,
        compensatedPlayer: null,
        summary: `C등급 보상금 ${(cashComp / 10000).toFixed(2)}억원 지급 (보상선수 없음)`
      };
    }

    // A등급(20인 보호) 또는 B등급(25인 보호) 보호선수 명단 작성
    // [요청 13] FA 보상선수 지명 제외(자동 보호) 범위 — 실제 KBO 규정 기준
    //   육성선수 · 외국인/아시아쿼터 · 당해 FA 계약/신분 · 당해 신인 · 군 복무 중(군보류) ·
    //   당해 2차 드래프트 지명자 · 당해 FA 보상선수로 이적한 선수
    const extMod = (KBO_GM && KBO_GM.Extensions) || (typeof globalThis !== "undefined" && globalThis.KBO_GM && globalThis.KBO_GM.Extensions);
    const stoveKeyNow = getStoveSeasonKey(context);
    const stoveKeyOfIso = (iso) => {
      const s = String(iso || "");
      const y = Number(s.slice(0, 4)) || Number(context.currentYear || 2026);
      const m = Number(s.slice(5, 7)) || 1;
      return m >= 10 ? y + 1 : y;
    };
    const eligiblePool = signingTeam.getAllPlayers().filter((p) => {
      if (p.id === signedFAPlayer.id) return false;
      if (extMod && typeof extMod.isFAProtectionExcluded === "function") {
        return !extMod.isFAProtectionExcluded(p, context);
      }
      if (p.nationality && p.nationality !== "KOR") return false;
      if (p.isAsianQuarter) return false;
      if (p.status === "YUKSEONG") return false;
      if (p.status === "MILITARY" || p.militaryStatus === "SERVING") return false;
      if (p.status === "FA_POOL" || p.status === "FA") return false;
      if (p.draftInfo && Number(p.draftInfo.year) >= Number(context.currentYear || 2026)) return false;
      const acquired = p.acquiredVia || null;
      if (
        acquired &&
        acquired.date &&
        stoveKeyOfIso(acquired.date) === stoveKeyNow &&
        (acquired.type === "FA" || acquired.type === "SECONDARY_DRAFT" || acquired.type === "FA_COMPENSATION")
      ) {
        return false;
      }
      return true;
    });

    const protectedCount = gradeRule.protectedCount; // A: 20, B: 25
    let protectedIds = new Set();

    // 유저 구단이 직접 지정한 보호선수 명단(options.userProtectedIds 또는 signingTeam.customProtectedIds)이 있으면 우선 적용
    const customModeKey = profile.faGrade === "A" ? "FA_20" : "FA_25";
    const savedCustomList =
      signingTeam.customProtectedIds && Array.isArray(signingTeam.customProtectedIds[customModeKey])
        ? signingTeam.customProtectedIds[customModeKey]
        : [];
    const eligibleIdSet = new Set(eligiblePool.map((p) => p.id));
    const effectiveUserProtected = (
      Array.isArray(options.userProtectedIds) && options.userProtectedIds.length > 0
        ? options.userProtectedIds
        : savedCustomList
    ).filter((id) => eligibleIdSet.has(id));

    if (signingTeam.id === context.userTeamId && effectiveUserProtected.length > 0) {
      effectiveUserProtected.slice(0, protectedCount).forEach((id) => protectedIds.add(id));
    } else {
      // 자동 보호 알고리즘: 현재 능력치(OVR) + 유망주 잠재력 가치가 높은 상위 N명 보호
      const rankedForProtection = eligiblePool.slice().sort((a, b) => {
        const valA = a.getTrueOvr() * 0.62 + (a.potential || 70) * 0.38 - Math.max(0, a.age - 31) * 1.8;
        const valB = b.getTrueOvr() * 0.62 + (b.potential || 70) * 0.38 - Math.max(0, b.age - 31) * 1.8;
        return valB - valA;
      });
      rankedForProtection.slice(0, protectedCount).forEach((p) => protectedIds.add(p.id));
    }

    // 보호선수 명단에서 풀린 선수들 중 원소속구단이 가장 가치 높은 선수(젊은 유망주/즉시전력) 1명 지명
    const unprotectedPool = eligiblePool.filter((p) => !protectedIds.has(p.id));
    unprotectedPool.sort((a, b) => {
      const scoreA = a.getTrueOvr() * 0.55 + (a.potential || 70) * 0.45 + Math.max(0, 26 - a.age) * 1.2;
      const scoreB = b.getTrueOvr() * 0.55 + (b.potential || 70) * 0.45 + Math.max(0, 26 - b.age) * 1.2;
      return scoreB - scoreA;
    });

    // [유저 직접 선택] 우리 구단(유저)의 A/B등급 FA가 타구단으로 이적한 경우,
    //  상대 구단 20/25인 외 명단을 받아 유저가 직접 '보상선수+현금' 또는 '전액 금전보상'을 선택하도록 대기열에 등록
    if (
      formerTeam.id === context.userTeamId &&
      signingTeam.id !== context.userTeamId &&
      !options.autoResolveUserCompensation &&
      unprotectedPool.length > 0
    ) {
      if (!Array.isArray(context.pendingFACompensations)) context.pendingFACompensations = [];
      const pendingId = `FACOMP_${context.currentYear || 2025}_${signedFAPlayer.id}_${signingTeam.id}`;
      const cashWithPlayer = Math.round(prevSalary * gradeRule.cashMultiplierWithComp);
      const cashOnly = Math.round(prevSalary * gradeRule.cashOnlyMultiplier);
      const pendingRec = {
        id: pendingId,
        date: context.currentDate || null,
        faPlayerId: signedFAPlayer.id,
        faPlayerName: signedFAPlayer.name,
        faGrade: profile.faGrade,
        prevSalary,
        signingTeamId: signingTeam.id,
        signingTeamName: signingTeam.name,
        formerTeamId: formerTeam.id,
        formerTeamName: formerTeam.name,
        protectedCount,
        cashWithPlayer,
        cashOnly,
        protectedIds: Array.from(protectedIds),
        exposedPlayerIds: unprotectedPool.map((p) => p.id)
      };
      context.pendingFACompensations = context.pendingFACompensations.filter((x) => x && x.id !== pendingId);
      context.pendingFACompensations.push(pendingRec);
      return {
        pendingUserChoice: true,
        pendingId,
        faGrade: profile.faGrade,
        protectedLimit: protectedCount,
        fromTeamId: signingTeam.id,
        fromTeamName: signingTeam.name,
        toTeamId: formerTeam.id,
        toTeamName: formerTeam.name,
        cashCompensation: 0,
        compensatedPlayer: null,
        summary: `${profile.faGrade}등급 보상 선택 대기 — ${signingTeam.name} ${protectedCount}인 외 명단(${unprotectedPool.length}명) 수령 완료 · 직접 지명 또는 전액 금전보상(${(cashOnly / 10000).toFixed(2)}억) 선택`
      };
    }

    // [kbo_simdata B4] 실제 보상선수는 지명 건수의 약 75%가 투수(20대 투수 유망주·즉시전력 불펜) → 75% 확률로 투수 우선 지명
    const compRng = options.rng || Math.random;
    const pitcherPool = unprotectedPool.filter((p) => p.type === "pitcher");
    const pickPool = pitcherPool.length > 0 && compRng() < 0.75 ? pitcherPool : unprotectedPool;
    const chosenCompPlayer = pickPool[0] || null;
    if (!chosenCompPlayer) {
      const cashOnly = Math.round(prevSalary * gradeRule.cashOnlyMultiplier);
      signingTeam.budget = clamp((signingTeam.budget || 3000000) - cashOnly, -7500000, 10000000);
      formerTeam.budget = clamp((formerTeam.budget || 3000000) + cashOnly, -7500000, 10000000);
      return {
        faGrade: profile.faGrade,
        fromTeamId: signingTeam.id,
        toTeamId: formerTeam.id,
        cashCompensation: cashOnly,
        compensatedPlayer: null,
        summary: `${profile.faGrade}등급 전액 금전보상 ${(cashOnly / 10000).toFixed(2)}억원 지급`
      };
    }

    // 영입 구단 로스터에서 보상선수 제거 후 원소속구단 로스터로 이동
    signingTeam.roster1G = signingTeam.roster1G.filter((p) => p.id !== chosenCompPlayer.id);
    signingTeam.roster2G = signingTeam.roster2G.filter((p) => p.id !== chosenCompPlayer.id);
    signingTeam.rosterDev = signingTeam.rosterDev.filter((p) => p.id !== chosenCompPlayer.id);

    chosenCompPlayer.teamId = formerTeam.id;
    chosenCompPlayer.acquiredVia = { type: "FA_COMPENSATION", date: context.currentDate || null, fromTeamId: signingTeam.id }; // 시즌 회고 리포트용 영입 경로
    chosenCompPlayer.teamSinceYear = context.currentYear || 2025; // 소속 구단 연속 시즌 (프랜차이즈 예외)
    if (formerTeam.roster1G.length < entryRegLimit(formerTeam)) {
      chosenCompPlayer.status = "1GUN";
      formerTeam.roster1G.push(chosenCompPlayer);
    } else if (formerTeam.roster2G.length < 30) {
      chosenCompPlayer.status = "2GUN";
      formerTeam.roster2G.push(chosenCompPlayer);
    } else {
      chosenCompPlayer.status = "YUKSEONG";
      formerTeam.rosterDev.push(chosenCompPlayer);
    }

    const cashComp = Math.round(prevSalary * gradeRule.cashMultiplierWithComp);
    signingTeam.budget = clamp((signingTeam.budget || 3000000) - cashComp, -7500000, 10000000);
    formerTeam.budget = clamp((formerTeam.budget || 3000000) + cashComp, -7500000, 10000000);

    recordCompNarrative(context, {
      playerId: chosenCompPlayer.id,
      playerName: chosenCompPlayer.name,
      fromTeamId: signingTeam.id,
      toTeamId: formerTeam.id,
      forPlayerName: signedFAPlayer.name
    });

    return {
      faGrade: profile.faGrade,
      protectedLimit: protectedCount,
      fromTeamId: signingTeam.id,
      fromTeamName: signingTeam.name,
      toTeamId: formerTeam.id,
      toTeamName: formerTeam.name,
      cashCompensation: cashComp,
      compensatedPlayer: {
        playerId: chosenCompPlayer.id,
        name: chosenCompPlayer.name,
        pos: chosenCompPlayer.pos,
        age: chosenCompPlayer.age,
        trueOvr: chosenCompPlayer.getTrueOvr(),
        potential: chosenCompPlayer.potential
      },
      summary: `${profile.faGrade}등급 ${protectedCount}인 외 보상선수 [${chosenCompPlayer.name}(${chosenCompPlayer.pos}, ${chosenCompPlayer.age}세)] 지명 + 보상금 ${(cashComp / 10000).toFixed(2)}억원`
    };
  }

  /**
   * [유저 직접 선택] 대기 중인 우리 구단 FA 보상(보상선수+현금 vs 전액 금전보상)을 최종 확정한다.
   */
  function resolveUserFACompensation(context, pendingId, choice = { mode: "CASH_ONLY" }) {
    if (!context || !Array.isArray(context.pendingFACompensations)) {
      return { ok: false, reason: "대기 중인 FA 보상 내역이 없습니다." };
    }
    const idx = context.pendingFACompensations.findIndex((x) => x && x.id === pendingId);
    if (idx < 0) return { ok: false, reason: "해당 FA 보상 대기 항목을 찾을 수 없습니다." };
    const rec = context.pendingFACompensations[idx];
    const signingTeam = context.getTeam ? context.getTeam(rec.signingTeamId) : null;
    const formerTeam = context.getTeam ? context.getTeam(rec.formerTeamId) : null;
    if (!signingTeam || !formerTeam) {
      context.pendingFACompensations.splice(idx, 1);
      return { ok: false, reason: "보상 정산 대상 구단을 찾을 수 없습니다." };
    }

    const mode = String((choice && choice.mode) || "CASH_ONLY").toUpperCase();
    if (mode === "PLAYER" && choice && choice.playerId) {
      if (!Array.isArray(rec.exposedPlayerIds) || !rec.exposedPlayerIds.includes(choice.playerId)) {
        return { ok: false, reason: "상대 구단의 보호명단 외 노출 선수 목록에 없는 선수입니다." };
      }
      const chosen = signingTeam.getAllPlayers().find((p) => p.id === choice.playerId);
      if (!chosen) {
        return { ok: false, reason: "해당 선수가 상대 구단 로스터에 더 이상 존재하지 않습니다." };
      }
      signingTeam.roster1G = signingTeam.roster1G.filter((p) => p.id !== chosen.id);
      signingTeam.roster2G = signingTeam.roster2G.filter((p) => p.id !== chosen.id);
      signingTeam.rosterDev = signingTeam.rosterDev.filter((p) => p.id !== chosen.id);

      chosen.teamId = formerTeam.id;
      chosen.acquiredVia = { type: "FA_COMPENSATION", date: context.currentDate || null, fromTeamId: signingTeam.id };
      chosen.teamSinceYear = context.currentYear || 2025;
      claimUniqueNumber(formerTeam, chosen);
      if (formerTeam.roster1G.length < entryRegLimit(formerTeam)) {
        chosen.status = "1GUN";
        formerTeam.roster1G.push(chosen);
      } else if (formerTeam.roster2G.length < 30) {
        chosen.status = "2GUN";
        formerTeam.roster2G.push(chosen);
      } else {
        chosen.status = "YUKSEONG";
        formerTeam.rosterDev.push(chosen);
      }

      const cashComp = Number(rec.cashWithPlayer) || 0;
      signingTeam.budget = clamp((signingTeam.budget || 3000000) - cashComp, -7500000, 10000000);
      formerTeam.budget = clamp((formerTeam.budget || 3000000) + cashComp, -7500000, 10000000);
      context.pendingFACompensations.splice(idx, 1);

      const summary = `[FA 보상 확정] ${rec.faPlayerName}(${rec.faGrade}등급) 보상 — ${signingTeam.name} ${rec.protectedCount}인 외 [${chosen.name}(${chosen.pos}, ${chosen.age}세)] 지명 + 보상금 ${(cashComp / 10000).toFixed(2)}억원 수령`;
      if (Array.isArray(context.news)) {
        context.news.unshift({ date: context.currentDate || "", headline: summary, category: "FA" });
      }
      return {
        ok: true,
        mode: "PLAYER",
        faGrade: rec.faGrade,
        cashCompensation: cashComp,
        compensatedPlayer: { playerId: chosen.id, name: chosen.name, pos: chosen.pos, age: chosen.age, trueOvr: chosen.getTrueOvr() },
        summary
      };
    }

    const cashOnly = Number(rec.cashOnly) || 0;
    signingTeam.budget = clamp((signingTeam.budget || 3000000) - cashOnly, -7500000, 10000000);
    formerTeam.budget = clamp((formerTeam.budget || 3000000) + cashOnly, -7500000, 10000000);
    context.pendingFACompensations.splice(idx, 1);

    const summary = `[FA 보상 확정] ${rec.faPlayerName}(${rec.faGrade}등급) 보상 — 전액 금전보상 ${(cashOnly / 10000).toFixed(2)}억원 수령 (보상선수 미지명)`;
    if (Array.isArray(context.news)) {
      context.news.unshift({ date: context.currentDate || "", headline: summary, category: "FA" });
    }
    return {
      ok: true,
      mode: "CASH_ONLY",
      faGrade: rec.faGrade,
      cashCompensation: cashOnly,
      compensatedPlayer: null,
      summary
    };
  }

  /**
   * KBO FA 시장 개장 및 비공개 경쟁 입찰 시뮬레이션
   * @param {GMGameContext} context
   * @param {Object} userBids
   *   - { [playerId]: { years: 4, annualSalary: 80000, signingBonus: 100000 } } 또는 { [playerId]: { years: 4, totalAmount: 420000 } }
   * @param {Object} options
   *   - autoDeclareFromRosters: true (기본값, 자격 충족 선수 자동 FA 공시)
   *   - userProtectedIds: Array<string> (유저 구단 A/B급 외부 FA 영입 시 20인 보호명단)
   */
  function runFAMarketSession(context, userBids = {}, options = {}) {
    if (!context || !Array.isArray(context.kboTeams)) {
      throw new Error("유효한 GMGameContext 인스턴스가 필요합니다.");
    }
    const rng = options.rng || Math.random;
    markStoveStep(context, "faMarket"); // [수정·감사] 1/15 자동 마감·위임·비서 경로의 재실행(잔여 FA 재경매) 방지 단계 플래그

    if (options.autoDeclareFromRosters !== false) {
      declareEligibleFAPlayers(context);
    }

    const analyzeNeedsFn =
      (KBO_GM && KBO_GM.Draft && KBO_GM.Draft.analyzeTeamNeeds) ||
      function () {
        return {};
      };

    // 구단별 포지션 필요도 캐싱
    const teamNeedsMap = {};
    context.kboTeams.forEach((t) => {
      teamNeedsMap[t.id] = analyzeNeedsFn(t);
    });

    const signedContracts = [];
    const unsignedFAs = [];
    const compensationLogs = [];
    const userBidWins = []; // [R1-2 §구 트랙 B] 유저 대어급 FA 영입 — 풀 루프 종료 후 반응 등록(같은 세션 오염 방지)
    const faSignCountByTeam = {}; // [PDF 14 · 계획서 P-2] 구단당 FA 영입 수 카운트
    const rejectedUserBids = []; // [수정] 일괄입찰 게이트(예산·구단주 승인)로 무효 처리된 유저 입찰 — 결과 리포트로 피드백

    // FA 시장의 모든 선수를 대상으로 비공개 경쟁 입찰 진행 (A→B→C 등급·대형 매물 우선 처리로 자팀 핵심 예산 선소진 방지)
    const gradeOrder = { A: 0, B: 1, C: 2 };
    const poolSnapshot = context.faPool.slice().sort((a, b) => {
      const pa = a.faProfile || evaluateFAPlayerMarketProfile(a, context);
      const pb = b.faProfile || evaluateFAPlayerMarketProfile(b, context);
      const ga = gradeOrder[pa.faGrade || pa.grade] ?? 2;
      const gb = gradeOrder[pb.faGrade || pb.grade] ?? 2;
      if (ga !== gb) return ga - gb;
      return (pb.demandTotal || 0) - (pa.demandTotal || 0);
    });
    context.faPool = [];
    // [PDF 14 · 계획서 P-2] FA 획득 구단 제한 — 리그 FA 권리 행사 선수 수에 따라 구단당 1~4명
    //  [단계 추정: 1~9명 1명 · 10~19명 2명 · 20~29명 3명 · 30명 이상 4명 — 규약 세부 단계 비공개]
    //  [수정] 규칙을 공용 헬퍼로 — 직접 협상(negotiateFAPlayerDirect)도 같은 한도를 쓴다
    const faSignLimit = faSignLimitFromMarketSize(poolSnapshot.length);

    poolSnapshot.forEach((faPlayer) => {
      const profile = faPlayer.faProfile || evaluateFAPlayerMarketProfile(faPlayer);
      faPlayer.faProfile = profile;

      const bids = [];

      // 1) 플레이어(유저) 구단 입찰 확인 (KBO_GM.FA.evaluateOfferAcceptance 로지스틱 효용 평가 연동)
      const uBid = userBids && userBids[faPlayer.id];
      if (uBid) {
        const userTeam = context.getUserTeam();
        const years = clamp(uBid.years || uBid.Y || profile.demandYears || 4, 1, 6);
        const isHomeTeam = faPlayer.formerTeamId === userTeam.id;
        const hasNegotiator =
          (context.gmProfile && context.gmProfile.trait === "NEGOTIATOR") || (context.negotiationDiscount || 0) > 0;

        let signingBonus = 0;
        let baseSalaryTotal = 0;
        let incentives = 0;
        let totalAmount = 0;

        if (uBid.DP != null || uBid.downPaymentManwon != null) {
          signingBonus = Math.max(0, round100(Number(uBid.DP != null ? uBid.DP : uBid.downPaymentManwon)));
          baseSalaryTotal = Math.max(
            minSalaryOf(context) * years,
            round100(Number(uBid.BS != null ? uBid.BS : uBid.baseSalaryTotalManwon || profile.demandBaseSalaryTotal))
          );
          incentives = Math.max(0, round100(Number(uBid.Opt != null ? uBid.Opt : uBid.incentivesManwon || 0)));
          totalAmount = signingBonus + baseSalaryTotal + incentives;
        } else {
          totalAmount =
            uBid.totalAmount != null
              ? Number(uBid.totalAmount)
              : (Number(uBid.signingBonus) || 0) + (Number(uBid.annualSalary) || profile.demandAnnual) * years;
          const split = breakdownContract(totalAmount, profile.faGrade, years);
          signingBonus = uBid.signingBonus != null ? Number(uBid.signingBonus) : split.DP;
          baseSalaryTotal = split.BS;
          incentives = split.Opt;
        }

        const annualSalary = Math.max(minSalaryOf(context), round100(baseSalaryTotal / years));
        const evalAccept = evaluateOfferAcceptance(
          faPlayer,
          { Y: years, DP: signingBonus, BS: baseSalaryTotal, Opt: incentives },
          profile.breakdown,
          { isHomeTeam, hasNegotiatorTrait: hasNegotiator, rng, context }
        );

        const effectiveValue = evalAccept.U_offer;

        if (evalAccept.accepted || evalAccept.ratio >= 0.85) {
          // [수정] 일괄입찰도 직접 협상과 같은 게이트(잔여 예산 + 30억+ 구단주 승인)를 통과해야 유효하다 — 무검사 성사 옆문 제거
          const expComp = isHomeTeam
            ? 0
            : Math.round((profile.prevSalary || 15000) * (profile.faGrade === "A" ? 2.0 : profile.faGrade === "B" ? 1.0 : 1.5));
          const needBudget = signingBonus + annualSalary + expComp;
          const deptHeads = KBO_GM && KBO_GM.DeptHeads;
          const appr =
            deptHeads && typeof deptHeads.ownerApproval === "function"
              ? deptHeads.ownerApproval(context, "BIG_CONTRACT", totalAmount)
              : null;
          if (userTeam.getAvailableBudget() < needBudget) {
            rejectedUserBids.push({
              playerId: faPlayer.id,
              playerName: faPlayer.name,
              reason: `여유 예산 부족 — 계약금+첫해 연봉+예상 보상금 ${(needBudget / 10000).toFixed(1)}억 필요`
            });
          } else if (appr && appr.ok === false) {
            rejectedUserBids.push({ playerId: faPlayer.id, playerName: faPlayer.name, reason: appr.reason });
          } else {
            bids.push({
              teamId: userTeam.id,
              teamName: userTeam.name,
              isUserBid: true,
              years,
              annualSalary,
              signingBonus,
              baseSalaryTotal,
              incentives,
              totalAmount,
              effectiveValue,
              logisticEval: evalAccept
            });
          }
        }
      }

      // 2) AI 9개 구단(유저 무입찰 시 유저 구단 원소속 잔류 입찰 포함 가능) 경쟁 입찰 생성
      context.kboTeams.forEach((team) => {
        if (team.id === context.userTeamId && uBid) return;
        if (team.id === context.userTeamId && !options.allowAutoUserRetention) return;

        const isFormerTeam = team.id === faPlayer.formerTeamId;
        if (team.id === context.userTeamId && !isFormerTeam) return;
        const posNeed = (teamNeedsMap[team.id] && teamNeedsMap[team.id][faPlayer.pos]) || 0;

        // A등급 외부 영입은 20인 외 보상선수 + 연봉 200~300% 리스크가 크므로 포지션 구멍이 크고 예산이 넉넉할 때만 입찰
        const compRiskThreshold = profile.faGrade === "A" ? 5.5 : profile.faGrade === "B" ? 3.0 : 1.5;
        const compMultiplier = profile.faGrade === "A" ? 2.0 : profile.faGrade === "B" ? 1.0 : 1.5;
        const expectedCompCash = Math.round((profile.prevSalary || 10000) * compMultiplier);
        // 여유 예산(예산 - 연봉총액) 기준: 계약금 + 첫해 연봉 + (외부 영입 시) 보상금을 모두 감당할 수 있어야 입찰
        const demandAnnual = profile.demandTotal / Math.max(1, profile.demandYears || 1);
        const demandBonus = profile.demandSigningBonus || profile.demandTotal * 0.35;
        const minBudgetRequired = demandBonus + demandAnnual + (isFormerTeam ? 0 : expectedCompCash);
        const teamRoom = team.getAvailableBudget();

        if (teamRoom < minBudgetRequired) return;
        // [PDF F1] 마켓타입: 스몰마켓(NC·키움)은 A급 외부 FA 오퍼 자제 (육성·2차드래프트 중심)
        if (!isFormerTeam && profile.faGrade === "A" && ["NC", "KIW"].includes(team.id)) return;

        let bidInterestProb = isFormerTeam ? 0.72 : 0.18 + posNeed * 0.045;
        // 여유 예산이 넉넉한(모기업 역순 지원금을 받은 하위권) 구단일수록 외부 FA 영입에 적극적
        if (!isFormerTeam) {
          bidInterestProb *= clamp(1 + (teamRoom - minBudgetRequired) / 1000000, 1, 1.6);
        }
        if (!isFormerTeam && posNeed < compRiskThreshold && profile.faGrade === "A") {
          bidInterestProb *= 0.25;
        }
        // [FA_PREEMPTIVE_BUMP 연동] 원소속구단이 예비 FA 연봉을 150~200% 전략적 인상한 경우 타 구단 AI가 보상금(200~300%) 폭탄에 부담을 느껴 입찰 확률 대폭 축소
        if (!isFormerTeam && (faPlayer.preemptiveBumpApplied || expectedCompCash >= 126000)) {
          const bumpFactor = Number(faPlayer.preemptiveBumpFactor) || 1.75;
          const deterrenceMul = clamp(1 / (bumpFactor * 2.2), 0.10, 0.35);
          bidInterestProb *= deterrenceMul;
        }

        if (rng() < bidInterestProb) {
          const years = profile.demandYears;
          // [R1-2 §구 트랙 B] 반응 팀의 동일 그룹 플랜B 오버페이 — 예산 관문(페이롤 계획 훼손 시 미적용) 통과 시에만
          const AIGM = KBO_GM && KBO_GM.AIGM;
          const reactOv =
            AIGM && typeof AIGM.reactionOverpayFor === "function" && typeof AIGM.groupOfPos === "function"
              ? AIGM.reactionOverpayFor(context, team, AIGM.groupOfPos(faPlayer.pos, faPlayer.type))
              : 0;
          const overpayMul = reactOv > 0 && teamRoom >= minBudgetRequired * (1 + reactOv) ? 1 + reactOv : 1;
          const aggression = (0.88 + rng() * 0.22 + (posNeed >= 6 ? 0.06 : 0)) * overpayMul;
          const totalAmount = Math.max(minSalaryOf(context) * years, round100(profile.demandTotal * aggression));
          const aiSplit = breakdownContract(totalAmount, profile.faGrade, years, {
            competitionLevel: clamp(posNeed / 8, 0.2, 0.9)
          });
          const signingBonus = aiSplit.DP;
          const baseSalaryTotal = aiSplit.BS;
          const incentives = aiSplit.Opt;
          const annualSalary = aiSplit.annualBaseSalaryManwon;
          const aiEval = evaluateOfferAcceptance(
            faPlayer,
            { Y: years, DP: signingBonus, BS: baseSalaryTotal, Opt: incentives },
            profile.breakdown,
            { isHomeTeam: isFormerTeam, rng, context }
          );
          const effectiveValue = aiEval.U_offer;

          bids.push({
            teamId: team.id,
            teamName: team.name,
            isUserBid: false,
            years,
            annualSalary,
            signingBonus,
            baseSalaryTotal,
            incentives,
            totalAmount,
            effectiveValue,
            logisticEval: aiEval
          });

          // 반응은 오버페이 입찰 1회로 소비(다음 FA 세션 재적용 방지)
          if (overpayMul > 1) AIGM.consumeReaction(team);
        }
      });

      // 최고 입찰 구단 선정 (단, 선수 최소 기대치의 82% 이상이어야 계약 성사)
      bids.sort((a, b) => b.effectiveValue - a.effectiveValue);
      const winningBid = bids[0];

      if (winningBid && winningBid.totalAmount >= profile.demandTotal * 0.82) {
        const winTeam = context.getTeam(winningBid.teamId);
        const formerTeam = context.getTeam(faPlayer.formerTeamId);

        // [수정] 유저 일괄입찰 낙찰 시점에도 잔여 예산 재검증(복수 낙찰 누적) — 부족하면 낙찰 무효 처리
        if (winningBid.isUserBid) {
          const expComp2 =
            faPlayer.formerTeamId === winTeam.id
              ? 0
              : Math.round((profile.prevSalary || 15000) * (profile.faGrade === "A" ? 2.0 : profile.faGrade === "B" ? 1.0 : 1.5));
          if (winTeam.getAvailableBudget() < winningBid.signingBonus + winningBid.annualSalary + expComp2) {
            rejectedUserBids.push({ playerId: faPlayer.id, playerName: faPlayer.name, reason: "여유 예산 부족으로 낙찰 무효" });
            // [감사3] 낙찰 무효 선수를 풀에 복귀 — 이 return 이 그대로 빠져나가 선수가 어디에도 없이 소멸했다(감사4 실측: 1겨울 6명 무음 소멸)
            context.faPool.push(faPlayer);
            unsignedFAs.push({ playerId: faPlayer.id, name: faPlayer.name, pos: faPlayer.pos, faGrade: profile.faGrade, demandTotal: profile.demandTotal, note: "낙찰 무효(여유 예산 부족)" });
            return;
          }
        }

        // [규약 제173조] 구단당 외부 FA 영입 한도 — 원소속 잔류는 한도에서 제외
        const isExternalFABid = Boolean(faPlayer.formerTeamId && faPlayer.formerTeamId !== winTeam.id);
        const effectiveFASigns =
          (faSignCountByTeam[winTeam.id] || 0) +
          (winTeam.id === context.userTeamId ? countUserFASignsThisStove(context) : 0);
        if (isExternalFABid && effectiveFASigns >= faSignLimit) {
          // [감사3] 한도 초과 낙찰도 '무소속 FA 잔류' 주석대로 풀에 복귀 — 기존 return 은 선수를 무음 소멸시켰다(감사4 실측)
          context.faPool.push(faPlayer);
          unsignedFAs.push({ playerId: faPlayer.id, name: faPlayer.name, pos: faPlayer.pos, faGrade: profile.faGrade, demandTotal: profile.demandTotal, note: "구단당 외부 FA 영입 한도 초과(낙찰 무효)" });
          return;
        }

        // [R1-2 §구 트랙 B] 유저가 입찰로 A급 FA를 외부 영입한 경우 = 대어급 강화 트리거(잔류는 제외)
        if (winningBid.isUserBid && profile.faGrade === "A" && faPlayer.formerTeamId !== winTeam.id) {
          userBidWins.push(faPlayer);
        }

        // 계약금 + 첫해 연봉 구단 예산 반영 (250억~625억 원 밸런스 범위 유지)
        winTeam.budget = clamp((winTeam.budget || 3000000) - winningBid.signingBonus, -7500000, 10000000);

        faPlayer.teamId = winTeam.id;
        claimUniqueNumber(winTeam, faPlayer); // [수정·감사8] 이적 후 배번 중복 방지
        faPlayer.acquiredVia = { type: "FA", date: context.currentDate || null, fromTeamId: faPlayer.formerTeamId || null }; // 시즌 회고 리포트용 영입 경로
        // [수정·감사] 원소속 잔류(낙찰 포함)는 연속 시즌 유지 — 타 구단 이적만 리셋
        if (faPlayer.formerTeamId !== winTeam.id) faPlayer.teamSinceYear = context.currentYear || 2025;
        faPlayer.wantsMarketTest = false; // 새 계약 체결로 시장 평가 욕구 해소
        faPlayer.salary = winningBid.annualSalary;
        faPlayer.contractYears = contractYearsFor(context, getStoveSeasonKey(context), winningBid.years);
        faPlayer.faYears = 0; // FA 계약 체결 시 FA 연차 리셋(4년 뒤 재취득 자격)
        faPlayer.faCount = (Number(faPlayer.faCount) || 0) + 1;
        faPlayer.prevFaGrade = (profile && profile.faGrade) || faPlayer.prevFaGrade || "B";
        faPlayer.faContract = { years: winningBid.years, signingBonus: winningBid.signingBonus }; // [요청 12] 계약금 안분용

        if (winTeam.roster1G.length < entryRegLimit(winTeam)) {
          faPlayer.status = "1GUN";
          winTeam.roster1G.push(faPlayer);
        } else {
          // 1군 정원(시기별 29/30/34) 초과 시 1군 최하위 백업을 2군으로 내리고 FA 영입 선수를 1군 등록 (2군도 30명 초과 시 육성군 이동)
          const demote1G = winTeam.roster1G
            .filter((p) => p.nationality === "KOR")
            .sort((a, b) => a.getTrueOvr() - b.getTrueOvr())[0];
          if (demote1G) {
            winTeam.roster1G = winTeam.roster1G.filter((p) => p.id !== demote1G.id);
            if (winTeam.roster2G.length >= 30) {
              const demote2G = winTeam.roster2G
                .filter((p) => p.nationality === "KOR")
                .sort((a, b) => a.getTrueOvr() - b.getTrueOvr())[0];
              if (demote2G) {
                winTeam.roster2G = winTeam.roster2G.filter((p) => p.id !== demote2G.id);
                demote2G.status = "YUKSEONG";
                winTeam.rosterDev.push(demote2G);
              }
            }
            demote1G.status = "2GUN";
            winTeam.roster2G.push(demote1G);
            faPlayer.status = "1GUN";
            winTeam.roster1G.push(faPlayer);
          } else if (winTeam.roster2G.length < 30) {
            faPlayer.status = "2GUN";
            winTeam.roster2G.push(faPlayer);
          } else {
            faPlayer.status = "YUKSEONG";
            winTeam.rosterDev.push(faPlayer);
          }
        }

        if (typeof faPlayer.updateScoutingReport === "function") {
          faPlayer.updateScoutingReport(context.scoutLevel || 1, winTeam.id === context.userTeamId);
        }

        // 타구단 이적 시 A/B/C 등급별 보상선수 지명 및 보상금 집행
        let compResult = null;
        if (formerTeam && formerTeam.id !== winTeam.id) {
          compResult = executeFACompensation(context, winTeam, formerTeam, faPlayer, options);
          if (compResult) {
            compensationLogs.push(compResult);
          }
        }
        if (isExternalFABid) {
          faSignCountByTeam[winTeam.id] = (faSignCountByTeam[winTeam.id] || 0) + 1;
        }

        // 대형 FA 영입 시 팬 민심 상승
        if (profile.faGrade === "A") {
          winTeam.fanRatio = clamp(winTeam.fanRatio + 6, 0, 100);
        } else if (profile.faGrade === "B") {
          winTeam.fanRatio = clamp(winTeam.fanRatio + 3, 0, 100);
        }

        signedContracts.push({
          playerId: faPlayer.id,
          playerName: faPlayer.name,
          pos: faPlayer.pos,
          age: faPlayer.age,
          faGrade: profile.faGrade,
          formerTeamId: faPlayer.formerTeamId,
          newTeamId: winTeam.id,
          newTeamName: winTeam.name,
          isRetention: faPlayer.formerTeamId === winTeam.id,
          years: winningBid.years,
          annualSalary: winningBid.annualSalary,
          signingBonus: winningBid.signingBonus,
          totalAmount: winningBid.totalAmount,
          competingBidsCount: bids.length,
          compensation: compResult
        });
      } else {
        // 미계약(FA 미아) -> 원소속구단 단년 삭감 계약 또는 FA 풀 잔류
        // [수정] 등급·가치 기반 수용 판정 — 누구든 ×0.75 단년 계약으로 일괄 잔류하던 것을 없앤다(감사: A급 스타도 불만 없이 25% 삭감).
        //  상위 등급일수록 감봉을 거부하고 시장(FA 풀)에 남아 다음 겨울 재도전한다.
        const fallbackTeam = context.getTeam(faPlayer.formerTeamId);
        const gradeAcceptP = profile.faGrade === "A" ? 0.30 : profile.faGrade === "B" ? 0.70 : 0.90;
        const acceptsCutDeal = rng() < gradeAcceptP;
        if (fallbackTeam && options.autoSignLeftoverFAs !== false && acceptsCutDeal) {
          faPlayer.teamId = fallbackTeam.id;
          claimUniqueNumber(fallbackTeam, faPlayer); // [수정·감사8] 잔류 계약도 배번 중복 방지
          faPlayer.acquiredVia = { type: "FA", date: context.currentDate || null, fromTeamId: faPlayer.formerTeamId || null }; // 시즌 회고 리포트용 영입 경로
          // [수정·감사] 원소속 단년 잔류 — 연속 시즌 유지(프랜차이즈 예외 자격 보존)
          faPlayer.wantsMarketTest = false; // 새 계약 체결로 시장 평가 욕구 해소
          faPlayer.salary = Math.max(minSalaryOf(context), round100(profile.prevSalary * 0.75));
          faPlayer.contractYears = 1;
          faPlayer.faYears = 0;
          faPlayer.faCount = (Number(faPlayer.faCount) || 0) + 1;
          faPlayer.prevFaGrade = (profile && profile.faGrade) || faPlayer.prevFaGrade || "B";
          if (fallbackTeam.roster1G.length < entryRegLimit(fallbackTeam)) {
            faPlayer.status = "1GUN";
            fallbackTeam.roster1G.push(faPlayer);
          } else if (fallbackTeam.roster2G.length < 30) {
            faPlayer.status = "2GUN";
            fallbackTeam.roster2G.push(faPlayer);
          } else {
            faPlayer.status = "YUKSEONG";
            fallbackTeam.rosterDev.push(faPlayer);
          }

          signedContracts.push({
            playerId: faPlayer.id,
            playerName: faPlayer.name,
            pos: faPlayer.pos,
            age: faPlayer.age,
            faGrade: profile.faGrade,
            formerTeamId: faPlayer.formerTeamId,
            newTeamId: fallbackTeam.id,
            newTeamName: fallbackTeam.name,
            isRetention: true,
            years: 1,
            annualSalary: faPlayer.salary,
            signingBonus: 0,
            totalAmount: faPlayer.salary,
            competingBidsCount: bids.length,
            compensation: null,
            note: "시장 미계약 후 원소속구단 단년 잔류"
          });
        } else {
          context.faPool.push(faPlayer);
          unsignedFAs.push({
            playerId: faPlayer.id,
            name: faPlayer.name,
            pos: faPlayer.pos,
            faGrade: profile.faGrade,
            demandTotal: profile.demandTotal
          });
        }
      }
    });

    // [R1-2 §구 트랙 B] 유저의 대어급 FA 영입 → AI 반응 등록 — 풀 루프 종료 후(같은 세션 입찰에 미적용 보장)
    if (userBidWins.length) {
      const AIGM = KBO_GM && KBO_GM.AIGM;
      if (AIGM && typeof AIGM.registerUserActionReaction === "function") {
        userBidWins.forEach((p) => AIGM.registerUserActionReaction(context, { kind: "PRESS", pos: AIGM.groupOfPos(p.pos, p.type) }));
      }
    }

    // [R1] 개장시장 타결을 이력에 남긴다.
    // 예전에는 반환값(signedContracts)에만 담겨 UI 토스트로 한 번 쓰이고 사라졌다.
    // 그래서 context.faSignedHistory 에는 우선협상 기간 잔류만 쌓였고,
    // "FA 이적 0건 / 잔류율 100%"라는 잘못된 측정이 나왔다(실제로는 매 시즌 수십 명이 계약한다).
    if (!Array.isArray(context.faSignedHistory)) context.faSignedHistory = [];
    signedContracts.forEach((c) => {
      context.faSignedHistory.push({ ...c, phase: "OPEN", date: context.currentDate || null }); // [리그 뉴스] 정렬용
    });
    // [요청] 100억+ 외부 FA 영입 = 유저 구단 입단식 / 타결 누적이 역대 기록(989억) 넘으면 소식
    const userTeamRef = (context.kboTeams || []).find((t) => t.id === context.userTeamId) || null;
    signedContracts
      .filter((c) => c.newTeamId === context.userTeamId && !c.isRetention)
      .forEach((c) => maybeHostFaWelcome(context, userTeamRef, c));
    if (signedContracts.length) checkStoveFaRecord(context);

    return {
      year: context.currentYear,
      totalSigned: signedContracts.length,
      signedContracts,
      compensationLogs,
      unsignedFAs,
      rejectedUserBids, // [수정] 게이트로 무효 처리된 내 입찰 — 결과 리포트가 표시한다
      userTeamSignings: signedContracts.filter((c) => c.newTeamId === context.userTeamId),
      userTeamCompensations: compensationLogs.filter(
        (c) => c.fromTeamId === context.userTeamId || c.toTeamId === context.userTeamId
      )
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * 3. [요청 3] 외국인 선수 3명(투2/타1) 재계약 & NPB/해외 풀 영입 (processForeignPlayerContracts)
   * ═══════════════════════════════════════════════════════════════════════ */

  /* ═══════════════════════════════════════════════════════════════════════
   * 3-0. 외국인 시장 v2 — 해외 풀 프로파일링 & 단계별 스카우팅 안개
   * ═══════════════════════════════════════════════════════════════════════ */
  const FOREIGN_TIER_LABELS = {
    MLB_OPT: "MLB 40인 경계",
    AAA: "트리플A",
    NPB: "NPB",
    CPBL_LATIN: "대만·중남미",
    KBO_VET: "KBO 경력직"
  };

  const FOREIGN_ADAPT_LABELS = {
    PROVEN: "KBO 검증완료",
    FAST: "빠른 적응",
    NORMAL: "보통",
    SLOW: "슬로우스타터",
    RISK: "적응 난항"
  };

  const FOREIGN_AGENT_LABELS = {
    MONEY: "연봉 최우선",
    INCENTIVE: "인센티브 선호",
    STAGE: "우승·출전 중시"
  };

  const FOREIGN_CONTRACT_LABELS = {
    FA: "FA (바이아웃 없음)",
    MINOR_OPT: "마이너 계약",
    NPB_UNDER_CONTRACT: "원소속 계약 중"
  };

  function hashForeignSeed(str) {
    let h = 2166136261;
    const s = String(str || "F0");
    for (let i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h;
  }

  /**
   * 해외/외국인 선수의 foreignProfile을 ID 해시 기반으로 결정론적 지연 보강 (구세이브 100% 호환)
   */
  function ensureForeignProfile(player) {
    if (!player) return null;
    if (player.foreignProfile && typeof player.foreignProfile === "object" && player.foreignProfile.leagueTier) {
      return player.foreignProfile;
    }

    const h = hashForeignSeed(player.id || `${player.name}_${player.nationality}`);
    const ovr = typeof player.getTrueOvr === "function" ? player.getTrueOvr() : 74;
    const origin = String(player.origin || "").toUpperCase();
    const nat = String(player.nationality || "").toUpperCase();

    let leagueTier = "AAA";
    if (origin === "NPB" || nat === "JPN") {
      leagueTier = "NPB";
    } else if (origin === "CPBL" || origin === "LMB" || nat === "TPE" || nat === "MEX" || nat === "CUB" || (h % 100) < 16) {
      leagueTier = "CPBL_LATIN";
    } else if (ovr >= 78 || (h % 100) < 34) {
      leagueTier = "MLB_OPT";
    }

    // 계약 상태 & 바이아웃율 차등화
    let contractStatus = "MINOR_OPT";
    let buyoutRate = 0.14;
    const csRoll = (h >>> 4) % 100;
    if (leagueTier === "NPB") {
      if (csRoll < 30) {
        contractStatus = "FA";
        buyoutRate = 0;
      } else if (csRoll < 55) {
        contractStatus = "MINOR_OPT";
        buyoutRate = +(0.10 + ((h >>> 8) % 9) * 0.01).toFixed(2);
      } else {
        contractStatus = "NPB_UNDER_CONTRACT";
        buyoutRate = +(0.22 + ((h >>> 8) % 14) * 0.01).toFixed(2);
      }
    } else if (leagueTier === "CPBL_LATIN") {
      if (csRoll < 55) {
        contractStatus = "FA";
        buyoutRate = 0;
      } else {
        contractStatus = "MINOR_OPT";
        buyoutRate = +(0.10 + ((h >>> 8) % 9) * 0.01).toFixed(2);
      }
    } else {
      if (csRoll < 35) {
        contractStatus = "FA";
        buyoutRate = 0;
      } else if (csRoll < 80) {
        contractStatus = "MINOR_OPT";
        buyoutRate = +(0.10 + ((h >>> 8) % 9) * 0.01).toFixed(2);
      } else {
        contractStatus = "NPB_UNDER_CONTRACT";
        buyoutRate = +(0.22 + ((h >>> 8) % 14) * 0.01).toFixed(2);
      }
    }

    // KBO 적응 성향 분포: FAST ~22%, NORMAL ~45%, SLOW ~21%, RISK ~12%
    const adRoll = (h >>> 12) % 100;
    const adaptTrait = adRoll < 22 ? "FAST" : adRoll < 67 ? "NORMAL" : adRoll < 88 ? "SLOW" : "RISK";

    // 내구성 등급
    const age = Number(player.age) || 28;
    const durRoll = (h >>> 16) % 100;
    const durabilityGrade = player.iron
      ? "A"
      : age >= 33
        ? durRoll < 55 ? "B" : "C"
        : durRoll < 35 ? "A" : durRoll < 82 ? "B" : "C";

    // 에이전트 협상 성향
    const agRoll = (h >>> 20) % 3;
    const agentStyle = agRoll === 0 ? "MONEY" : agRoll === 1 ? "INCENTIVE" : "STAGE";

    // 경쟁 구단 입찰 여부 (상위 후보 OVR 78+ 또는 해시 확률)
    const compRoll = (h >>> 24) % 100;
    const hasComp = ovr >= 78 ? compRoll < 60 : compRoll < 18;
    const competingClub = hasComp
      ? UPPER_LEAGUE_SUITORS[h % UPPER_LEAGUE_SUITORS.length].club
      : null;

    player.foreignProfile = {
      leagueTier,
      contractStatus,
      buyoutRate,
      adaptTrait,
      durabilityGrade,
      agentStyle,
      competingClub,
      kboVeteranYears: 0
    };
    return player.foreignProfile;
  }

  /**
   * 기존 scoutProgress(0~100)를 단계별 스카우팅(0=미조사, 1=현장 35%+, 2=정밀 65%+)으로 매핑
   */
  function getForeignScoutStage(player) {
    const p = Number(player && player.scoutProgress) || 0;
    if (p >= 65) return 2;
    if (p >= 35) return 1;
    return 0;
  }

  /**
   * 단계별 스카우팅 안개(Fog of War)를 적용한 해외 후보 뷰 객체 반환
   */
  function getForeignCandidateView(context, playerOrId) {
    const player =
      typeof playerOrId === "string"
        ? ((context && context.npbPool) || []).find((p) => p.id === playerOrId)
        : playerOrId;
    if (!player) return null;

    const prof = ensureForeignProfile(player);
    const stage = getForeignScoutStage(player);
    const isVet = prof.leagueTier === "KBO_VET";
    const se = player.scoutError || { ovrMin: 68, ovrMax: 80 };
    const expectedSalary = Math.max(30000, Number(player.salary) || 55000);
    const expectedBuyout = round100(expectedSalary * (prof.buyoutRate || 0));

    const buyoutKnown = isVet || stage >= 1;
    const durabilityKnown = stage >= 1;
    const adaptTraitKnown = isVet || stage >= 2;
    const agentKnown = stage >= 2;
    const competingKnown = stage >= 2;

    return {
      playerId: player.id,
      name: player.name,
      nationality: player.nationality,
      origin: player.origin,
      pos: player.pos,
      type: player.type,
      age: player.age,
      scoutProgress: Math.round(Number(player.scoutProgress) || 0),
      scoutStage: stage,
      scoutStageLabel: stage >= 2 ? "정밀" : stage === 1 ? "현장" : "미조사",
      ovrRange: `${se.ovrMin}~${se.ovrMax}`,
      expectedSalary,
      expectedBuyout: buyoutKnown ? expectedBuyout : null,
      leagueTier: prof.leagueTier,
      leagueTierLabel: FOREIGN_TIER_LABELS[prof.leagueTier] || prof.leagueTier,
      contractStatus: buyoutKnown ? prof.contractStatus : null,
      contractStatusLabel: buyoutKnown ? (FOREIGN_CONTRACT_LABELS[prof.contractStatus] || prof.contractStatus) : "???",
      buyoutRate: buyoutKnown ? prof.buyoutRate : null,
      buyoutKnown,
      durabilityGrade: durabilityKnown ? prof.durabilityGrade : null,
      durabilityDisplay: durabilityKnown ? prof.durabilityGrade : "???",
      adaptTrait: adaptTraitKnown ? prof.adaptTrait : null,
      adaptTraitLabel: adaptTraitKnown ? (FOREIGN_ADAPT_LABELS[prof.adaptTrait] || prof.adaptTrait) : "???",
      adaptTraitKnown,
      agentStyle: agentKnown ? prof.agentStyle : null,
      agentStyleDisplay: agentKnown ? (FOREIGN_AGENT_LABELS[prof.agentStyle] || prof.agentStyle) : "???",
      competingClub: competingKnown ? prof.competingClub : null,
      competingKnown,
      kboVeteranYears: prof.kboVeteranYears || 0,
      metrics: player.metrics || null
    };
  }

  /**
   * NPB/해외 스카우트 풀(`context.npbPool`)에서 구단 조건에 맞는 추천 외국인 후보 리스트 반환
   * @param {GMGameContext} context
   * @param {'pitcher'|'batter'|null} roleFilter
   * @param {number} count
   * @param {{ leagueTier?: string, faOnly?: boolean }} [options]
   */
  function getRecommendedForeignCandidates(context, roleFilter = null, count = 8, options = {}) {
    if (!context || !Array.isArray(context.npbPool)) return [];
    const opts = options && typeof options === "object" ? options : {};

    let pool = roleFilter
      ? context.npbPool.filter((p) => p.type === roleFilter && !p.isAsianQuarter)
      : context.npbPool.filter((p) => !p.isAsianQuarter);

    pool.forEach((p) => ensureForeignProfile(p));

    if (opts.leagueTier && opts.leagueTier !== "ALL") {
      pool = pool.filter((p) => ensureForeignProfile(p).leagueTier === opts.leagueTier);
    }
    if (opts.faOnly) {
      pool = pool.filter((p) => ensureForeignProfile(p).contractStatus === "FA");
    }

    const scored = pool.map((p) => {
      const prof = ensureForeignProfile(p);
      const se = p.scoutError || { ovrMin: 68, ovrMax: 80 };
      const perceivedMid = ((se.ovrMin || 68) + (se.ovrMax || 80)) / 2;
      const war = typeof p.getWar === "function" ? p.getWar() : 0;
      const agePenalty = Math.max(0, (p.age || 28) - 31) * 1.5;
      const vetBonus = prof.leagueTier === "KBO_VET" ? 2.5 : 0;
      const scoutScore = +(perceivedMid * 0.75 + war * 4.5 - agePenalty + vetBonus).toFixed(2);

      return {
        playerId: p.id,
        name: p.name,
        nationality: p.nationality,
        origin: p.origin,
        pos: p.pos,
        type: p.type,
        age: p.age,
        ovrRange: `${se.ovrMin}~${se.ovrMax}`,
        expectedSalary: p.salary || 55000,
        leagueTier: prof.leagueTier,
        leagueTierLabel: FOREIGN_TIER_LABELS[prof.leagueTier] || prof.leagueTier,
        contractStatus: prof.contractStatus,
        buyoutRate: prof.buyoutRate,
        scoutStage: getForeignScoutStage(p),
        metrics: p.metrics || null,
        scoutScore
      };
    });

    scored.sort((a, b) => b.scoutScore - a.scoutScore);
    return scored.slice(0, count);
  }

  const UPPER_LEAGUE_SUITORS = [
    { league: "MLB", club: "샌디에이고 파드리스" },
    { league: "MLB", club: "세인트루이스 카디널스" },
    { league: "MLB", club: "밀워키 브루어스" },
    { league: "MLB", club: "애리조나 다이아몬드백스" },
    { league: "NPB", club: "요미우리 자이언츠" },
    { league: "NPB", club: "소프트뱅크 호크스" },
    { league: "NPB", club: "한신 타이거스" }
  ];

  /**
   * 보유 외국인 선수의 MLB/NPB 등 상위리그 오퍼 유무 및 재계약 협상 요구액 산출
   * - 단일 선수(fp, context) 호출과 구단 전체(context, teamId) 호출 모두 지원
   */
  function evaluateForeignPlayerRenewalMarket(fpOrContext, contextOrTeamId = null) {
    if (!fpOrContext) return null;

    // 구단 전체 컨텍스트 호출인 경우: evaluateForeignPlayerRenewalMarket(ctx, teamId)
    if (Array.isArray(fpOrContext.kboTeams) || typeof fpOrContext.getUserTeam === "function") {
      const ctx = fpOrContext;
      const tid = typeof contextOrTeamId === "string" ? contextOrTeamId : ctx.userTeamId;
      const team = ctx.getTeam ? ctx.getTeam(tid) : ctx.getUserTeam();
      if (!team) return { ok: false, profiles: [] };
      const foreigns = team.getAllPlayers().filter((p) => p.nationality !== "KOR" && !p.isAsianQuarter);
      const profiles = foreigns.map((fp) => {
        const prof = evaluateForeignPlayerRenewalMarket(fp, ctx);
        fp.renewalMarketProfile = prof;
        return prof;
      });
      return { ok: true, teamId: team.id, profiles };
    }

    const fp = fpOrContext;
    const context = contextOrTeamId && typeof contextOrTeamId === "object" ? contextOrTeamId : null;
    const ovr = typeof fp.getTrueOvr === "function" ? fp.getTrueOvr() : 75;
    const war = typeof fp.getWar === "function" ? fp.getWar() : 0;
    const curSal = fp.salary || 60000;
    const discount =
      context && context.gmProfile && context.gmProfile.trait === "NEGOTIATOR" ? 0.95 : 1.0;

    // OVR 79 이상이거나 WAR 2.5 이상이면 MLB/NPB 상위리그 오퍼 발생 (또는 이름 해시로 최소 1명 이상 오퍼 발생 보장)
    const hashSeed = String(fp.id || fp.name || "A")
      .split("")
      .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    const hasUpperLeagueOffer = ovr >= 79 || war >= 2.5 || hashSeed % 2 === 0;
    const suitor = UPPER_LEAGUE_SUITORS[hashSeed % UPPER_LEAGUE_SUITORS.length];

    const baseRaise = clamp(1.08 + Math.max(0, war - 1.5) * 0.06 + Math.max(0, ovr - 76) * 0.025, 1.05, 1.45);
    const competingMul = hasUpperLeagueOffer ? clamp(baseRaise + 0.18, 1.25, 1.55) : baseRaise;
    const competingOfferSalary = round100(curSal * competingMul);
    const minAcceptSalary = round100(
      (hasUpperLeagueOffer ? competingOfferSalary * 0.94 : curSal * baseRaise * 0.96) * discount
    );
    const recommendedOfferSalary = round100(Math.max(minAcceptSalary, competingOfferSalary));

    const prof = {
      playerId: fp.id,
      name: fp.name,
      hasUpperLeagueOffer,
      suitorLeague: hasUpperLeagueOffer ? suitor.league : null,
      suitorClub: hasUpperLeagueOffer ? suitor.club : null,
      currentSalary: curSal,
      competingOfferSalary,
      competingOfferManwon: competingOfferSalary,
      minAcceptSalary,
      recommendedOfferSalary,
      negotiationStatus:
        fp.renewalNegotiationStatus === "COUNTERED"
          ? "REJECTED_WARNING"
          : fp.renewalNegotiationStatus || "PENDING",
      agreedSalary: fp.agreedRenewalSalary || null,
      offerNote: hasUpperLeagueOffer
        ? `🚨 [${suitor.league} '${suitor.club}' 영입 오퍼 수신!] 경쟁 제시액 ${(competingOfferSalary / 10000).toFixed(2)}억 원 (KBO 잔류 최소 요구액: ${(minAcceptSalary / 10000).toFixed(2)}억 원)`
        : `상위리그 오퍼 없음 · 적정 재계약 요구액 ${(minAcceptSalary / 10000).toFixed(2)}억 원`
    };
    fp.renewalMarketProfile = prof;
    return prof;
  }

  /**
   * 개별 외국인 선수 1:1 재계약 연봉 협상 실행
   * - (context, playerId, offeredSalary) 또는 (context, teamId, playerId, offeredSalary) 모두 지원
   */
  function negotiateSingleForeignPlayer(context, arg2, arg3, arg4) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    let teamId = context.userTeamId;
    let playerId = arg2;
    let offeredSalaryManwon = arg3;
    if (arg4 !== undefined) {
      teamId = arg2 || context.userTeamId;
      playerId = arg3;
      offeredSalaryManwon = arg4;
    }

    const userTeam = (context.getTeam && context.getTeam(teamId)) || context.getUserTeam();
    if (!userTeam) return { ok: false, reason: "구단을 찾을 수 없습니다." };
    const fp = userTeam.getAllPlayers().find((p) => p.id === playerId && p.nationality !== "KOR");
    if (!fp) return { ok: false, reason: "해당 외국인 선수를 찾을 수 없습니다." };

    const mkt = evaluateForeignPlayerRenewalMarket(fp, context);
    const offer = round100(Math.max(30000, Number(offeredSalaryManwon) || mkt.recommendedOfferSalary));

    if (offer >= mkt.minAcceptSalary) {
      fp.renewalNegotiationStatus = "AGREED";
      fp.agreedRenewalSalary = offer;
      const updatedMkt = evaluateForeignPlayerRenewalMarket(fp, context);
      return {
        ok: true,
        accepted: true,
        offeredSalary: offer,
        minAcceptSalary: mkt.minAcceptSalary,
        market: updatedMkt,
        message: mkt.hasUpperLeagueOffer
          ? `[외국인 재계약 합의!] ${fp.name} 선수가 ${mkt.suitorLeague} '${mkt.suitorClub}' 오퍼를 거절하고 연봉 ${(offer / 10000).toFixed(2)}억 원에 우리 구단 잔류를 수락했습니다!`
          : `[외국인 재계약 합의!] ${fp.name} 선수와 연봉 ${(offer / 10000).toFixed(2)}억 원에 재계약 조건 합의를 마쳤습니다!`
      };
    } else {
      fp.renewalNegotiationStatus = "COUNTERED";
      const updatedMkt = evaluateForeignPlayerRenewalMarket(fp, context);
      return {
        ok: true,
        accepted: false,
        offeredSalary: offer,
        requiredSalary: mkt.minAcceptSalary,
        minAcceptSalary: mkt.minAcceptSalary,
        market: updatedMkt,
        message: mkt.hasUpperLeagueOffer
          ? `[협상 결렬 경고] ${fp.name} 에이전트: "${mkt.suitorLeague} ${mkt.suitorClub}에서 ${(mkt.competingOfferSalary / 10000).toFixed(2)}억 원을 제시받았습니다. 최소 ${(mkt.minAcceptSalary / 10000).toFixed(2)}억 원 이상 맞춰주지 않으면 상위리그로 떠나겠습니다!"`
          : `[협상 난항] ${fp.name} 에이전트: "제시액(${(offer / 10000).toFixed(2)}억)이 기대치보다 낮습니다. 최소 ${(mkt.minAcceptSalary / 10000).toFixed(2)}억 원은 맞춰주십시오."`
      };
    }
  }

  /**
   * 10개 구단 외국인 선수(최대 3인: 투수 2 + 야수 1) 재계약/방출 및 NPB/해외 풀 신규 영입 일괄 처리
   * @param {GMGameContext} context
   * @param {Object|null} userForeignAction
   *   - keepIds: Array<string> (유저 구단 재계약 유지할 기존 외국인 ID 배열)
   *   - releaseIds: Array<string> (유저 구단 방출할 기존 외국인 ID 배열)
   *   - signIds: Array<string> (context.npbPool에서 영입할 신규 외국인 ID 배열)
   *   - 생략(null) 시 유저 구단도 성적/스카우트 기준 최적 자동 처리
   * @param {Object} options
   */
  /* ═══════════════════════════════════════════════════════════════════════
   * 3-1. [요청 14] 해외 스카우트 3단계 루트: 조사 → 협상 → 영입
   *   - 조사: scoutProgress 상승 → 추정 OVR 오차(Fog of War) 축소
   *   - 협상: 제시액/요구액 비율(ratio)에 따른 로지스틱 수용 확률
   *   - 영입: 확정 시 연봉·이적료 지출 + 합류 예정일(입국·검진 10일) 부여
   * ═══════════════════════════════════════════════════════════════════════ */
  function getNpbCandidateReport(context, candidateId) {
    const candidate = ((context && context.npbPool) || []).find((p) => p.id === candidateId);
    if (!candidate) return null;
    const expected = Math.max(30000, Number(candidate.salary) || 55000);
    return {
      playerId: candidate.id,
      name: candidate.name,
      pos: candidate.pos,
      nationality: candidate.nationality,
      age: candidate.age,
      scoutProgress: Math.round(Number(candidate.scoutProgress) || 0),
      ovrMin: candidate.scoutError ? candidate.scoutError.ovrMin : null,
      ovrMax: candidate.scoutError ? candidate.scoutError.ovrMax : null,
      expectedSalaryManwon: expected
    };
  }

  function signNpbFreeAgent(context, teamId, candidateId, offerManwon) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam(teamId || context.userTeamId);
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };
    const candidate = (context.npbPool || []).find((p) => p.id === candidateId);
    if (!candidate) return { ok: false, reason: "후보를 찾을 수 없습니다 (이미 영입되었거나 목록에서 제외되었습니다)." };

    const expected = Math.max(30000, Number(candidate.salary) || 55000);
    const pay = Math.max(20000, round100(Number(offerManwon) || expected));
    const ratio = pay / expected;
    if (ratio < 0.9) {
      return { ok: false, reason: `제시액(${(pay / 10000).toFixed(2)}억)이 요구액(${(expected / 10000).toFixed(2)}억)의 90% 미만이라 협상이 결렬되었습니다.` };
    }
    const prof = ensureForeignProfile(candidate);
    const buyoutRate = prof && typeof prof.buyoutRate === "number" ? prof.buyoutRate : 0.25;
    const buyout = round100(pay * buyoutRate); // 원소속 계약 상태별 차등 이적료/바이아웃
    if (team.getAvailableBudget() < buyout) {
      return {
        ok: false,
        reason: `여유 예산(${(team.getAvailableBudget() / 10000).toFixed(1)}억)이 이적료·계약금(${(buyout / 10000).toFixed(1)}억)보다 부족합니다.`
      };
    }

    context.npbPool = (context.npbPool || []).filter((p) => p.id !== candidate.id);
    team.budget = clamp((team.budget || 3000000) - buyout, -7500000, 10000000);

    candidate.teamId = team.id;
    candidate.acquiredVia = { type: "FOREIGN", date: context.currentDate || null, fromTeamId: candidate.formerTeamId || null };
    candidate.teamSinceYear = context.currentYear || 2025;
    candidate.salary = pay;
    candidate.contractYears = 1;
    candidate.faYears = 0;
    candidate.joinDate = addDaysToDate(context.currentDate || `${context.currentYear || 2025}-01-01`, 10); // 입국·검진 후 합류
    team.enlistPlayer(candidate); // 2026-10-28: 정원 준수 배치(2군 만원 시 국내 최저→육성군 캐스케이드)
    if (typeof candidate.updateScoutingReport === "function") {
      candidate.updateScoutingReport(context.scoutLevel || 1, team.id === context.userTeamId);
    }

    return {
      ok: true,
      player: candidate,
      salary: pay,
      buyoutManwon: buyout,
      summary: `[해외 스카우트 영입] ${candidate.name}(${candidate.pos} · ${candidate.nationality}) — 연봉 ${(pay / 10000).toFixed(2)}억 · 이적료 ${(buyout / 10000).toFixed(2)}억 · 합류 예정 ${candidate.joinDate}`
    };
  }

  // [규약] 시기별 1군 엔트리 정원(29/30/34) — advanceDays가 구단에 탑재한 entryLimits 소비(없으면 정규 29)
  function entryRegLimit(team) {
    return (team && team.entryLimits && team.entryLimits.register) || 29;
  }

  /**
   * [규약] 외국인 3인 합산 총액(연봉+계약금+이적료+옵션) 상한 $4,000,000 — 재계약 보유 연차당 +$100,000 증액.
   * 환율 1달러=1,350원(아시아쿼터 상한과 동일). 연차 = currentYear − teamSinceYear (아시아쿼터 제외).
   */
  function getForeignCapLimit(team, context) {
    const FOREIGN_SALARY_CAP_MANWON = (context && Number(context.foreignCapOverrideManwon)) || 540000; // 기본 $4,000,000 (이사회 개편 시 $4.5M=607,500만)
    const FOREIGN_RENEWAL_STEP_MANWON = 13500; // 재계약 연차당 +$100,000
    const year = (context && context.currentYear) || 2025;
    if (!team) return FOREIGN_SALARY_CAP_MANWON;
    const extraYears = team
      .getAllPlayers()
      .filter((p) => p.nationality && p.nationality !== "KOR" && !p.isAsianQuarter && p.teamId === team.id)
      .reduce((s, p) => s + Math.max(0, year - (p.teamSinceYear || year)), 0);
    return FOREIGN_SALARY_CAP_MANWON + FOREIGN_RENEWAL_STEP_MANWON * extraYears;
  }

  /**
   * 보유 외국인 선수의 KBO 적응 진행도 및 시즌 중 교체 판단 시그널 반환
   */
  function getForeignAdaptationStatus(player) {
    if (!player) return null;
    const prof = ensureForeignProfile(player);
    const trait = (prof && prof.adaptTrait) || "NORMAL";
    const isPitcher = player.type === "pitcher";
    const thresholds = {
      PROVEN: { pa: 0, ip: 0, low: 1.0, high: 1.0 },
      FAST:   { pa: 25, ip: 15, low: 0.90, high: 1.0 },
      NORMAL: { pa: 50, ip: 30, low: 0.84, high: 1.0 },
      SLOW:   { pa: 90, ip: 50, low: 0.78, high: 1.0 },
      RISK:   { pa: 120, ip: 65, low: 0.74, high: 0.94 }
    };
    const spec = thresholds[trait] || thresholds.NORMAL;
    const threshold = isPitcher ? spec.ip : spec.pa;
    let careerExp = 0;
    (player.career || []).forEach((c) => {
      const r = (c && c.rec) || {};
      careerExp += Number(isPitcher ? r.ip : r.pa) || 0;
    });
    const curExp = Number((player.rec && (isPitcher ? player.rec.ip : player.rec.pa)) || 0) || 0;
    const totalExp = +(careerExp + curExp).toFixed(1);
    const adapted = Boolean(player.kboAdapted) || threshold <= 0 || totalExp >= threshold;
    const adaptMul = adapted ? (player.kboAdapted ? 1.0 : spec.high) : spec.low;
    const war = typeof player.getWar === "function" ? Number(player.getWar()) || 0 : 0;
    const majorInj = Boolean(player.injury && player.injury.active && (player.injury.weeksLeft || 0) >= 6);

    let replaceSignal = "OK";
    let replaceReason = "정상 기용";
    if (majorInj) {
      replaceSignal = "URGENT";
      replaceReason = `6주+ 장기 부상(${player.injury.weeksLeft}주) — 대체 외국인 검토`;
    } else if (trait === "RISK" && curExp >= (isPitcher ? 25 : 40) && war < 0.2) {
      replaceSignal = "URGENT";
      replaceReason = `KBO 적응 난항 · WAR ${war.toFixed(2)} — 교체 검토 권장`;
    } else if (curExp >= (isPitcher ? 35 : 60) && war < 0.5) {
      replaceSignal = "WATCH";
      replaceReason = `시즌 성적 부진(WAR ${war.toFixed(2)}) — 교체 후보 탐색 권장`;
    } else if (!adapted && trait === "SLOW") {
      replaceSignal = "WATCH";
      replaceReason = `슬로우스타터 적응 진행 중 (${Math.round(totalExp)}/${threshold} ${isPitcher ? "IP" : "PA"})`;
    }

    const adaptationScore =
      adapted || threshold <= 0 || (prof && prof.leagueTier === "KBO_VET")
        ? 100
        : clamp(Math.round((totalExp / threshold) * 100), 0, 99);

    return {
      trait,
      label: FOREIGN_ADAPT_LABELS[trait] || trait,
      currentExp: totalExp,
      threshold,
      unit: isPitcher ? "IP" : "PA",
      adapted,
      adaptMul,
      adaptationScore,
      medicalFlag: player.medicalFlag || null,
      replaceSignal,
      replaceReason
    };
  }

  /** 결정론적 [0, 1) 해시 난수 (Math.random 미사용) */
  function seededRollForeign(seedStr) {
    if (KBO_GM && KBO_GM.Events && typeof KBO_GM.Events.seededRoll === "function") {
      return KBO_GM.Events.seededRoll(seedStr);
    }
    const s = String(seedStr || "");
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return (h >>> 0) / 4294967296;
  }

  /**
   * 외국인 후보의 내구성 등급·나이 기반 메디컬 위험도 평가
   */
  function getForeignMedicalRisk(player) {
    if (!player) return null;
    const prof = ensureForeignProfile(player);
    const durabilityGrade = (prof && prof.durabilityGrade) || "B";
    const age = Number(player.age) || 28;
    const table = {
      A: { failProb: 0.01, minorProb: 0.08 },
      B: { failProb: 0.03, minorProb: 0.13 },
      C: { failProb: 0.07, minorProb: 0.18 },
      D: { failProb: 0.12, minorProb: 0.22 }
    };
    const base = table[durabilityGrade] || table.B;
    let failProb = base.failProb;
    let minorProb = base.minorProb;
    if (age >= 33) {
      failProb += 0.03;
      minorProb += 0.04;
    }
    failProb = +failProb.toFixed(4);
    minorProb = +minorProb.toFixed(4);
    const level = failProb >= 0.08 ? "HIGH" : failProb >= 0.04 ? "MEDIUM" : "LOW";
    const label = level === "HIGH" ? "고위험" : level === "MEDIUM" ? "주의" : "안정";
    return { level, label, failProb, minorProb, durabilityGrade };
  }

  /**
   * 결정론적 시드 기반 외국인 메디컬 체크 판정
   */
  function evaluateForeignMedicalCheck(context, candidate, options = {}) {
    const risk = getForeignMedicalRisk(candidate);
    const opts = options && typeof options === "object" ? options : {};
    const seedStr = `FOREIGN_MED|${(context && context.seed) || 1}|${(context && context.currentYear) || 2025}|${candidate && candidate.id}`;
    const roll = typeof opts.medicalRoll === "number" ? opts.medicalRoll : seededRollForeign(seedStr);
    const isPitcher = candidate && candidate.type === "pitcher";

    if (roll < risk.failProb) {
      const finding = isPitcher
        ? "우측 팔꿈치 인대 손상 및 회전근개 이상 소견 (장기 결장 위험)"
        : "좌측 어깨 관절와순 손상 및 무릎 인대 불안정 소견 (수술 검토 필요)";
      return { outcome: "FAILED", finding, discountRate: 0, risk };
    }
    if (roll < risk.failProb + risk.minorProb) {
      const finding = isPitcher
        ? "팔꿈치 경미한 염증 소견 (투구 수 관리 필요)"
        : "햄스트링 경미한 긴장 소견 (주기적 컨디션 관리 필요)";
      return { outcome: "MINOR_FINDING", finding, discountRate: 0.15, risk };
    }
    return { outcome: "PASS", finding: "특이 소견 없음 (메디컬 정상 통과)", discountRate: 0, risk };
  }

  /**
   * 주간 KBO 적응 졸업(+4 사기, 1회 알림) 및 교체 압박 알림(시즌당 선수별 1회) 처리
   */
  function processWeeklyForeignAdaptation(context, options = {}) {
    if (!context || !Array.isArray(context.kboTeams)) return [];
    const events = [];
    const today = context.currentDate || `${context.currentYear || 2025}-01-01`;
    const curYear = context.currentYear || 2025;

    context.kboTeams.forEach((team) => {
      if (!team || typeof team.getAllPlayers !== "function") return;
      const isUser = team.id === context.userTeamId;
      const foreigns = team
        .getAllPlayers()
        .filter((p) => p && p.nationality && p.nationality !== "KOR" && !p.isAsianQuarter);

      foreigns.forEach((p) => {
        const st = getForeignAdaptationStatus(p);
        if (!st) return;

        if (!p.kboAdapted && st.adapted) {
          p.kboAdapted = true;
          p.morale = clamp((p.morale || 70) + 4, 0, 100);
          if (isUser) {
            events.push({
              type: "FOREIGN_ADAPTED",
              date: today,
              teamId: team.id,
              playerId: p.id,
              playerName: p.name,
              message: `[외국인 적응 완료] ${p.name} 선수가 KBO 리그 적응을 마쳤습니다! (사기 +4 · 정상 기량 발휘)`
            });
          }
        }

        if (isUser && st.replaceSignal === "URGENT" && p._foreignPressureAlertYear !== curYear) {
          p._foreignPressureAlertYear = curYear;
          events.push({
            type: "FOREIGN_REPLACE_PRESSURE",
            date: today,
            teamId: team.id,
            playerId: p.id,
            playerName: p.name,
            reason: st.replaceReason,
            message: `[외국인 교체 압박] ${p.name} — ${st.replaceReason}`
          });
        }
      });
    });

    return events;
  }

  function getForeignCapUsed(team, excludePlayerId = null) {
    if (!team || typeof team.getAllPlayers !== "function") return 0;
    return team
      .getAllPlayers()
      .filter(
        (p) =>
          p.nationality &&
          p.nationality !== "KOR" &&
          !p.isAsianQuarter &&
          !p.isTempForeignReplacement &&
          (!excludePlayerId || p.id !== excludePlayerId)
      )
      .reduce((s, p) => s + (Number(p.salary) || 0) + (Number(p.foreignAcquiredFee) || 0), 0);
  }

  function ensureForeignNegotiationsMap(context) {
    if (!context) return {};
    if (!context.foreignNegotiations || typeof context.foreignNegotiations !== "object") {
      context.foreignNegotiations = {};
    }
    return context.foreignNegotiations;
  }

  function getForeignNegotiationState(context, candidateId) {
    if (!context || !candidateId) return null;
    const map = ensureForeignNegotiationsMap(context);
    return map[candidateId] || null;
  }

  /**
   * 신규 외국인 영입 멀티라운드 협상 세션 시작 또는 기존 세션 조회
   */
  function startForeignNegotiation(context, teamId, candidateId) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam ? context.getTeam(teamId || context.userTeamId) : context.getUserTeam();
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };
    const candidate = (context.npbPool || []).find((p) => p.id === candidateId && !p.isAsianQuarter);
    if (!candidate) {
      return { ok: false, reason: "후보를 찾을 수 없습니다 (이미 영입되었거나 풀에서 이탈했습니다)." };
    }

    const today = context.currentDate || `${context.currentYear || 2025}-01-01`;
    const map = ensureForeignNegotiationsMap(context);
    const existing = map[candidateId];
    if (existing && existing.status === "WALKOUT" && existing.cooldownUntil && String(today) <= String(existing.cooldownUntil)) {
      const left = Math.max(1, Math.round((Date.parse(existing.cooldownUntil) - Date.parse(today)) / 86400000));
      return {
        ok: false,
        reason: `최근 협상 결렬로 ${existing.cooldownUntil}까지 재협상이 불가합니다 (잔여 ${left}일).`,
        cooldownDaysLeft: left,
        session: existing
      };
    }
    if (existing && (existing.status === "OPEN" || existing.status === "COUNTER" || existing.status === "MEDICAL_HOLD") && existing.teamId === team.id) {
      return { ok: true, session: existing };
    }

    const prof = ensureForeignProfile(candidate);
    const baseSalary = Math.max(30000, round100(Number(candidate.salary) || 55000));
    const compMul = prof.competingClub ? 1.12 : 1.0;
    const askSalary = round100(baseSalary * compMul);
    const askIncentive = prof.agentStyle === "INCENTIVE" ? round100(askSalary * 0.15) : round100(askSalary * 0.08);
    const askBuyout = round100(askSalary * (prof.buyoutRate || 0));

    const session = {
      playerId: candidate.id,
      playerName: candidate.name,
      teamId: team.id,
      round: 0,
      maxRounds: 3,
      status: "OPEN",
      cooldownUntil: null,
      askSalary,
      askIncentive,
      askBuyout,
      competingClub: prof.competingClub || null,
      agentStyle: prof.agentStyle,
      contractStatus: prof.contractStatus,
      buyoutRate: prof.buyoutRate || 0,
      history: []
    };
    map[candidateId] = session;
    return { ok: true, session };
  }

  /**
   * 신규 외국인 멀티라운드 협상 오퍼 제출 (보장 연봉 + 인센티브 + 바이아웃)
   */
  function submitForeignNegotiationOffer(context, teamId, candidateId, offer = {}, options = {}) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam ? context.getTeam(teamId || context.userTeamId) : context.getUserTeam();
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };
    const candidate = (context.npbPool || []).find((p) => p.id === candidateId && !p.isAsianQuarter);
    if (!candidate) {
      return { ok: false, reason: "후보를 찾을 수 없습니다 (이미 영입되었거나 풀에서 이탈했습니다)." };
    }

    const started = startForeignNegotiation(context, team.id, candidateId);
    if (!started.ok) return started;
    const session = started.session;
    if (session.status === "SIGNED") {
      return { ok: false, reason: "이미 영입이 완료된 선수입니다.", session };
    }
    if (session.status === "MEDICAL_HOLD") {
      return { ok: false, reason: "메디컬 조건부 보류 상태입니다. 조건부 영입 또는 취소를 먼저 결정하세요.", session };
    }

    // 1) 외국인 슬롯(총 3인, 투수 최대 2 / 야수 최대 1) 사전 검증 — 라운드 미소모
    const activeForeigns = team
      .getAllPlayers()
      .filter((p) => p.nationality && p.nationality !== "KOR" && !p.isAsianQuarter && !p.isTempForeignReplacement);
    const curPitchers = activeForeigns.filter((p) => p.type === "pitcher").length;
    const curBatters = activeForeigns.filter((p) => p.type === "batter").length;
    if (activeForeigns.length >= 3) {
      return { ok: false, reason: "외국인 보유 한도(3명)가 가득 찼습니다. 기존 외국인을 방출한 뒤 영입하세요.", session };
    }
    if (candidate.type === "pitcher" && curPitchers >= 2) {
      return { ok: false, reason: "외국인 투수 한도(최대 2명)가 가득 찼습니다.", session };
    }
    if (candidate.type === "batter" && curBatters >= 1) {
      return { ok: false, reason: "외국인 타자 한도(최대 1명)가 가득 찼습니다.", session };
    }

    // 2) 금액 정규화 및 캡·예산 사전 검증 — 라운드 미소모
    const salary = round100(Number(offer.salaryManwon) || 0);
    const incentive = Math.max(0, round100(Number(offer.incentiveManwon) || 0));
    const buyout = Math.max(0, round100(Number(offer.buyoutManwon) || 0));
    if (salary < 30000) {
      return { ok: false, reason: "신규 외국인 보장 연봉은 최소 3.00억 원 이상이어야 합니다.", session };
    }
    if (incentive > round100(salary * 0.30)) {
      return { ok: false, reason: "인센티브는 보장 연봉의 30% 이내로만 제시할 수 있습니다.", session };
    }

    const capLimit = getForeignCapLimit(team, context);
    const capUsed = getForeignCapUsed(team);
    const offerTotal = salary + incentive + buyout;
    // [외국인선수 고용규정 제8조 ①] 신규 외국인선수 1인 최대 총액 $1,000,000 (13.5억 원)
    const FOREIGN_ROOKIE_CAP_MANWON = 135000;
    if (offerTotal > FOREIGN_ROOKIE_CAP_MANWON) {
      return {
        ok: false,
        reason: `신규 외국인선수 1인 총액 상한($100만 · 13.50억)을 초과했습니다 (제시 총액 ${(offerTotal / 10000).toFixed(2)}억).`,
        session
      };
    }
    // [외국인선수 고용규정 제9조 ①] 정규시즌 중 외국인 추가등록(교체) 연 2회 한도
    const curMd = String((context && context.currentDate) || "").slice(5, 10);
    const isInSeasonForRepl = curMd >= "03-22" && curMd <= "09-30";
    const curYr = (context && context.currentYear) || 2025;
    const replRec = team.seasonForeignRepl && team.seasonForeignRepl.year === curYr ? team.seasonForeignRepl : { year: curYr, foreign: 0, asianQuarter: 0 };
    if (isInSeasonForRepl && replRec.foreign >= 2) {
      return {
        ok: false,
        reason: "KBO 외국인선수 고용규정 제9조 ①항에 따라 시즌 중 외국인 추가등록은 연 2회로 제한됩니다 (이미 2회 사용).",
        session
      };
    }
    if (capUsed + offerTotal > capLimit) {
      const remainCap = Math.max(0, capLimit - capUsed);
      return {
        ok: false,
        reason: `외국인 3인 합산 캡 초과! 잔여 캡 ${(remainCap / 10000).toFixed(2)}억 (제시 총액 ${(offerTotal / 10000).toFixed(2)}억).`,
        session
      };
    }
    if (team.getAvailableBudget() < buyout) {
      return {
        ok: false,
        reason: `여유 예산(${(team.getAvailableBudget() / 10000).toFixed(1)}억)이 제시 바이아웃(${(buyout / 10000).toFixed(2)}억)보다 부족합니다.`,
        session
      };
    }

    // 3) 라운드 진행
    const rng = options.rng || Math.random;
    const today = context.currentDate || `${context.currentYear || 2025}-01-01`;
    const prof = ensureForeignProfile(candidate);
    session.round += 1;

    // 3-a) 원소속팀 바이아웃 판정
    let buyoutApproved = true;
    if (session.askBuyout > 0) {
      if (buyout >= session.askBuyout) {
        buyoutApproved = true;
      } else if (buyout >= session.askBuyout * 0.85) {
        const prob = clamp((buyout / session.askBuyout - 0.80) / 0.20, 0.15, 0.90);
        buyoutApproved = rng() < prob;
      } else {
        buyoutApproved = false;
      }
    }

    // 3-b) 에이전트 총가치 평가
    const incWeight = prof.agentStyle === "INCENTIVE" ? 0.85 : prof.agentStyle === "MONEY" ? 0.45 : 0.65;
    let stageMod = 1.0;
    if (prof.agentStyle === "STAGE") {
      const rec = team.record || { w: 0, l: 0 };
      const games = (rec.w || 0) + (rec.l || 0);
      if (games >= 10) {
        const winPct = (rec.w || 0) / games;
        if (winPct >= 0.500) stageMod = 0.95;
        else if (winPct < 0.420) stageMod = 1.05;
      }
    }
    const gmDiscount = context.gmProfile && context.gmProfile.trait === "NEGOTIATOR" ? 0.95 : 1.0;
    const effectiveValue = salary + incentive * incWeight;
    const targetValue = (session.askSalary + session.askIncentive * incWeight) * stageMod * gmDiscount;
    const ratio = targetValue > 0 ? effectiveValue / targetValue : 1;

    // 타결 분기
    if (buyoutApproved && effectiveValue >= targetValue) {
      if (options && options.skipMedical === true) {
        session.status = "SIGNED";
        const note = `타결! 보장 ${(salary / 10000).toFixed(2)}억 + 인센티브 ${(incentive / 10000).toFixed(2)}억 + 바이아웃 ${(buyout / 10000).toFixed(2)}억`;
        session.history.push({ round: session.round, offer: { salary, incentive, buyout }, response: "SIGNED", note });
        finalizeForeignSigning(context, team, candidate, { salary, incentive, buyout, today, medicalFlag: null });
        return {
          ok: true,
          outcome: "SIGNED",
          session,
          player: candidate,
          summary: `[외국인 영입 타결] ${candidate.name}(${candidate.pos}) — 연봉 ${(salary / 10000).toFixed(2)}억 · 인센티브 ${(incentive / 10000).toFixed(2)}억 · 바이아웃 ${(buyout / 10000).toFixed(2)}억 · 합류 ${candidate.joinDate}`
        };
      }

      const medRes = evaluateForeignMedicalCheck(context, candidate, options);
      if (medRes.outcome === "FAILED") {
        session.status = "MEDICAL_FAILED";
        session.medicalResult = medRes;
        context.npbPool = (context.npbPool || []).filter((p) => p.id !== candidate.id);
        candidate.medicalFailed = true;
        const reason = `메디컬 테스트 불합격 — ${medRes.finding} (계약 자동 파기 · 예산 미차감)`;
        session.history.push({ round: session.round, offer: { salary, incentive, buyout }, response: "MEDICAL_FAILED", note: reason });
        return {
          ok: true,
          outcome: "MEDICAL_FAILED",
          session,
          medicalResult: medRes,
          candidate,
          reason
        };
      }

      if (medRes.outcome === "MINOR_FINDING") {
        const discountedSalary = Math.max(30000, round100(salary * 0.85));
        session.status = "MEDICAL_HOLD";
        session.medicalResult = medRes;
        session.pendingDeal = { salary, incentive, buyout, discountedSalary };
        const message = `메디컬 경미 소견(${medRes.finding}) — 연봉 15% 할인(${(discountedSalary / 10000).toFixed(2)}억) 조건부 영입 또는 취소 결정 필요`;
        session.history.push({ round: session.round, offer: { salary, incentive, buyout }, response: "MEDICAL_HOLD", note: message });
        return {
          ok: true,
          outcome: "MEDICAL_HOLD",
          session,
          medicalResult: medRes,
          candidate,
          message
        };
      }

      session.status = "SIGNED";
      session.medicalResult = medRes;
      const note = `타결(메디컬 통과)! 보장 ${(salary / 10000).toFixed(2)}억 + 인센티브 ${(incentive / 10000).toFixed(2)}억 + 바이아웃 ${(buyout / 10000).toFixed(2)}억`;
      session.history.push({ round: session.round, offer: { salary, incentive, buyout }, response: "SIGNED", note });
      finalizeForeignSigning(context, team, candidate, { salary, incentive, buyout, today, medicalFlag: "PASSED" });

      return {
        ok: true,
        outcome: "SIGNED",
        medicalResult: medRes,
        session,
        player: candidate,
        summary: `[외국인 영입 타결] ${candidate.name}(${candidate.pos}) — 연봉 ${(salary / 10000).toFixed(2)}억 · 인센티브 ${(incentive / 10000).toFixed(2)}억 · 바이아웃 ${(buyout / 10000).toFixed(2)}억 · 합류 ${candidate.joinDate}`
      };
    }

    // 결렬(WALKOUT) 분기: 저가 제시(<88%) 또는 최대 라운드 소진
    const severelyLow = ratio < 0.88 && buyoutApproved;
    if (severelyLow || session.round >= session.maxRounds) {
      session.status = "WALKOUT";
      session.cooldownUntil = addDaysToDate(today, 30);
      const reasonText = !buyoutApproved
        ? `원소속 구단이 바이아웃(${(buyout / 10000).toFixed(2)}억)을 최종 거절하며 협상이 결렬되었습니다.`
        : `제시 조건이 요구 수준에 크게 못 미쳐 에이전트가 협상 테이블을 떠났습니다 (30일 쿨다운).`;
      session.history.push({ round: session.round, offer: { salary, incentive, buyout }, response: "WALKOUT", note: reasonText });

      // 경쟁 구단이 있고 2라운드 이상 결렬이면 타 구단 선점 가능
      let snatchedBy = null;
      if (prof.competingClub && session.round >= 2 && rng() < 0.45) {
        snatchedBy = prof.competingClub;
        context.npbPool = (context.npbPool || []).filter((p) => p.id !== candidate.id);
      }
      return {
        ok: true,
        outcome: "WALKOUT",
        session,
        snatchedBy,
        reason: snatchedBy ? `${reasonText} (${snatchedBy} 선점)` : reasonText
      };
    }

    // 역제안(COUNTER) 분기
    session.status = "COUNTER";
    if (buyoutApproved) {
      // 에이전트가 소폭 양보(-2.5%)
      session.askSalary = Math.max(30000, round100(session.askSalary * 0.975));
      session.askIncentive = round100(session.askIncentive * 0.95);
    }
    const counterNote = !buyoutApproved
      ? `원소속 구단 거절: 바이아웃 최소 ${(session.askBuyout / 10000).toFixed(2)}억 원 수준이 필요합니다.`
      : `에이전트 역제안: 보장 ${(session.askSalary / 10000).toFixed(2)}억 + 인센티브 ${(session.askIncentive / 10000).toFixed(2)}억 수준을 원합니다.`;
    session.history.push({ round: session.round, offer: { salary, incentive, buyout }, response: "COUNTER", note: counterNote });

    return {
      ok: true,
      outcome: "COUNTER",
      session,
      message: counterNote
    };
  }

  function finalizeForeignSigning(context, team, candidate, { salary, incentive, buyout, today, medicalFlag }) {
    const prof = ensureForeignProfile(candidate);
    context.npbPool = (context.npbPool || []).filter((p) => p.id !== candidate.id);
    team.budget = clamp((team.budget || 3000000) - buyout, -7500000, 10000000);
    candidate.teamId = team.id;
    candidate.acquiredVia = { type: "FOREIGN", date: today, fromTeamId: candidate.formerTeamId || null };
    candidate.teamSinceYear = context.currentYear || 2025;
    candidate.salary = salary;
    candidate.foreignIncentive = incentive;
    candidate.foreignAcquiredFee = buyout + incentive;
    candidate.contractYears = 1;
    candidate.faYears = 0;
    if (medicalFlag) candidate.medicalFlag = medicalFlag;
    const joinDays = prof && prof.leagueTier === "KBO_VET" ? 5 : 10;
    candidate.joinDate = addDaysToDate(today, joinDays);
    team.enlistPlayer(candidate);
    // [외국인선수 고용규정 제9조 ①] 정규시즌 중 추가등록(교체) 횟수 카운트
    const signMd = String(today || "").slice(5, 10);
    if (signMd >= "03-22" && signMd <= "09-30") {
      const yr = (context && context.currentYear) || 2025;
      if (!team.seasonForeignRepl || team.seasonForeignRepl.year !== yr) {
        team.seasonForeignRepl = { year: yr, foreign: 0, asianQuarter: 0 };
      }
      team.seasonForeignRepl.foreign += 1;
    }
    if (typeof candidate.updateScoutingReport === "function") {
      candidate.updateScoutingReport(context.scoutLevel || 1, team.id === context.userTeamId);
    }
  }

  /**
   * 메디컬 경미 소견(MEDICAL_HOLD) 상태의 최종 결정 처리 (ACCEPT_DISCOUNT | CANCEL)
   */
  function resolveForeignMedicalDecision(context, teamId, candidateId, decision) {
    if (!context) return { ok: false, reason: "컨텍스트가 없습니다." };
    const team = context.getTeam ? context.getTeam(teamId || context.userTeamId) : context.getUserTeam();
    if (!team) return { ok: false, reason: "구단을 찾을 수 없습니다." };
    const session = getForeignNegotiationState(context, candidateId);
    if (!session || session.status !== "MEDICAL_HOLD" || !session.pendingDeal) {
      return { ok: false, reason: "메디컬 보류 중인 협상 건이 없습니다.", session: session || null };
    }
    if (session.teamId && session.teamId !== team.id) {
      return { ok: false, reason: "해당 구단의 협상 세션이 아닙니다.", session };
    }

    if (decision === "CANCEL") {
      session.status = "MEDICAL_VOIDED";
      session.pendingDeal = null;
      const message = `메디컬 소견으로 ${session.playerName} 영입을 취소했습니다 (예산 미차감 · 쿨다운 없음).`;
      session.history.push({ round: session.round, offer: null, response: "MEDICAL_VOIDED", note: message });
      return { ok: true, outcome: "MEDICAL_VOIDED", session, message };
    }

    if (decision !== "ACCEPT_DISCOUNT") {
      return { ok: false, reason: "유효하지 않은 메디컬 결정입니다 (ACCEPT_DISCOUNT 또는 CANCEL).", session };
    }

    const candidate = (context.npbPool || []).find((p) => p.id === candidateId && !p.isAsianQuarter);
    if (!candidate) {
      return { ok: false, reason: "후보를 찾을 수 없습니다 (이미 영입되었거나 풀에서 이탈했습니다).", session };
    }

    // 외국인 슬롯 재검증 (총 3명, 투수 최대 2 / 야수 최대 1)
    const activeForeigns = team
      .getAllPlayers()
      .filter((p) => p.nationality && p.nationality !== "KOR" && !p.isAsianQuarter && !p.isTempForeignReplacement);
    const curPitchers = activeForeigns.filter((p) => p.type === "pitcher").length;
    const curBatters = activeForeigns.filter((p) => p.type === "batter").length;
    if (activeForeigns.length >= 3) {
      return { ok: false, reason: "외국인 보유 한도(3명)가 가득 찼습니다.", session };
    }
    if (candidate.type === "pitcher" && curPitchers >= 2) {
      return { ok: false, reason: "외국인 투수 한도(최대 2명)가 가득 찼습니다.", session };
    }
    if (candidate.type === "batter" && curBatters >= 1) {
      return { ok: false, reason: "외국인 타자 한도(최대 1명)가 가득 찼습니다.", session };
    }

    const pending = session.pendingDeal;
    const discountedSalary = pending.discountedSalary;
    const incentive = pending.incentive;
    const buyout = pending.buyout;
    const originalSalary = pending.salary;

    // 캡 및 예산 재검증
    const capLimit = getForeignCapLimit(team, context);
    const capUsed = getForeignCapUsed(team);
    const offerTotal = discountedSalary + incentive + buyout;
    if (capUsed + offerTotal > capLimit) {
      const remainCap = Math.max(0, capLimit - capUsed);
      return {
        ok: false,
        reason: `외국인 3인 합산 캡 초과! 잔여 캡 ${(remainCap / 10000).toFixed(2)}억 (할인 총액 ${(offerTotal / 10000).toFixed(2)}억).`,
        session
      };
    }
    if (team.getAvailableBudget() < buyout) {
      return {
        ok: false,
        reason: `여유 예산(${(team.getAvailableBudget() / 10000).toFixed(1)}억)이 바이아웃(${(buyout / 10000).toFixed(2)}억)보다 부족합니다.`,
        session
      };
    }

    const today = context.currentDate || `${context.currentYear || 2025}-01-01`;
    finalizeForeignSigning(context, team, candidate, {
      salary: discountedSalary,
      incentive,
      buyout,
      today,
      medicalFlag: "MINOR_WATCH"
    });
    session.status = "SIGNED";
    session.pendingDeal = null;
    const summary = `[외국인 조건부 영입] ${candidate.name}(${candidate.pos}) — 할인 연봉 ${(discountedSalary / 10000).toFixed(2)}억(기존 ${(originalSalary / 10000).toFixed(2)}억, -15%) · 인센티브 ${(incentive / 10000).toFixed(2)}억 · 바이아웃 ${(buyout / 10000).toFixed(2)}억 · 합류 ${candidate.joinDate}`;
    session.history.push({ round: session.round, offer: { salary: discountedSalary, incentive, buyout }, response: "SIGNED", note: summary });

    return {
      ok: true,
      outcome: "SIGNED",
      conditional: true,
      discountedSalary,
      originalSalary,
      player: candidate,
      session,
      summary
    };
  }

  function processForeignPlayerContracts(context, userForeignAction = null, options = {}) {
    if (!context || !Array.isArray(context.kboTeams)) {
      throw new Error("유효한 GMGameContext 인스턴스가 필요합니다.");
    }
    // [감사3] 같은 비시즌 확정 멱등 가드 — 수동 확정 버튼 재클릭·연타가 전 구단 외국인 재계약을 다시 돌려
    //  연봉을 15%씩 복리 인상(40,000→43,200→46,700 실측)하고 수수료를 재차감하던 문제(감사4). 연도 키(_stoveDone)라 다음 비시즌엔 정상 실행.
    if (isStoveStepDone(context, "foreign")) {
      return {
        year: context.currentYear,
        alreadyDone: true,
        teamForeignReports: {},
        userTeamReport: null,
        remainingNPBPoolCount: (context.npbPool || []).length
      };
    }
    markStoveStep(context, "foreign");
    const rng = options.rng || Math.random;

    const teamForeignReports = {};
    const pendingKboVets = [];

    // 전력 평준화: 해외 풀 공용 후보를 직전 순위 '역순'(10위 → 1위)으로 영입한다 (신인 드래프트와 동일 원칙)
    // 새해에는 순위표가 0승 0패로 초기화되므로, 경기 기록이 없으면 직전 완료 시즌 순위를 사용한다
    const rankOf = {};
    const curStandings = context.standings || [];
    const curHasGames = curStandings.some((s) => (s.w || 0) + (s.l || 0) > 0);
    const history = Array.isArray(context.seasonHistory) ? context.seasonHistory : [];
    const rankSource = curHasGames
      ? curStandings
      : (history.length && history[history.length - 1].standings) || curStandings;
    rankSource.forEach((s) => {
      rankOf[s.teamId] = s.rank;
    });
    const orderedTeams = context.kboTeams.slice().sort((a, b) => (rankOf[b.id] || 5) - (rankOf[a.id] || 5));

    orderedTeams.forEach((team) => {
      const isUserTeam = team.id === context.userTeamId;
      const allPlayers = team.getAllPlayers();
      const currentForeigners = allPlayers.filter((p) => p.nationality && p.nationality !== "KOR" && !p.isAsianQuarter);

      const reSigned = [];
      const released = [];
      const newlySigned = [];
      const departedUpperLeague = [];
      // [KBO 외국인 선수 수칙 제8조] 시즌 정식 외국인 교체 한도 2회. 6주 대체 외인은 별도 함수(대체 외인 영입)라 여기서 차감되지 않음.
      const FOREIGN_SWAP_LIMIT = 2;
      let swapUsed = 0;

      // 1) 기존 외국인 선수 재계약 vs 방출 (상위리그 MLB/NPB 오퍼 경합 반영)
      currentForeigners.forEach((fp) => {
        const war = typeof fp.getWar === "function" ? fp.getWar() : 0;
        const ovr = fp.getTrueOvr();
        const gPlayed = (fp.rec && fp.rec.g) || 0;
        const mkt = evaluateForeignPlayerRenewalMarket(fp, context);

        let shouldKeep = false;
        if (isUserTeam && userForeignAction) {
          if (Array.isArray(userForeignAction.releaseIds) && userForeignAction.releaseIds.includes(fp.id)) {
            shouldKeep = false;
          } else if (Array.isArray(userForeignAction.keepIds) && userForeignAction.keepIds.includes(fp.id)) {
            shouldKeep = true;
          } else if (Array.isArray(userForeignAction.keepIds)) {
            // keepIds 배열이 명시적으로 전달되었고 그 안에 없으면 제외 처리
            shouldKeep = false;
          } else {
            shouldKeep = gPlayed > 0 ? war >= 2.2 && fp.age <= 34 : ovr >= 80 && fp.age <= 34;
          }
        } else {
          // 시즌 성적이 있으면 WAR 2.2 이상(또는 투수 ERA 3.60 이하, 타자 OPS 0.850 이상), 시즌 전이면 OVR 80 이상일 때 재계약
          shouldKeep = gPlayed >= 10 ? war >= 2.2 && fp.age <= 34 : ovr >= 80 && fp.age <= 34;
        }

        // 유저 구단에서 재계약 유지를 선택했으나 상위리그(MLB/NPB) 오퍼 대비 제시액이 현저히 부족한 경우 상위리그 이적 발생
        const userOfferedSal =
          isUserTeam && userForeignAction && userForeignAction.salaryOffers && userForeignAction.salaryOffers[fp.id]
            ? round100(Number(userForeignAction.salaryOffers[fp.id]))
            : fp.agreedRenewalSalary || (mkt ? mkt.recommendedOfferSalary : round100((fp.salary || 60000) * 1.15));

        if (
          shouldKeep &&
          isUserTeam &&
          userForeignAction &&
          userForeignAction.salaryOffers &&
          userForeignAction.salaryOffers[fp.id] != null &&
          mkt &&
          mkt.hasUpperLeagueOffer &&
          userOfferedSal < mkt.minAcceptSalary &&
          fp.renewalNegotiationStatus !== "AGREED"
        ) {
          // 상위리그 오퍼를 택해 KBO를 떠남
          team.roster1G = team.roster1G.filter((p) => p.id !== fp.id);
          team.roster2G = team.roster2G.filter((p) => p.id !== fp.id);
          team.rosterDev = team.rosterDev.filter((p) => p.id !== fp.id);
          fp.teamId = null;
          fp.status = "FOREIGN_RELEASED";
          const depRec = {
            playerId: fp.id,
            name: fp.name,
            pos: fp.pos,
            suitorLeague: mkt.suitorLeague,
            suitorClub: mkt.suitorClub,
            offeredByUser: userOfferedSal,
            competingOffer: mkt.competingOfferSalary
          };
          departedUpperLeague.push(depRec);
          released.push({
            playerId: fp.id,
            name: fp.name,
            nationality: fp.nationality,
            pos: fp.pos,
            type: fp.type,
            age: fp.age,
            war,
            prevSalary: fp.salary,
            status: "FOREIGN_RELEASED",
            note: `${mkt.suitorLeague} ${mkt.suitorClub} 역수출 이적`
          });
          if (!Array.isArray(context.releasedForeignArchives)) {
            context.releasedForeignArchives = [];
          }
          context.releasedForeignArchives.push({
            playerId: fp.id,
            name: fp.name,
            nationality: fp.nationality,
            pos: fp.pos,
            type: fp.type,
            age: fp.age,
            war,
            prevSalary: fp.salary,
            status: "FOREIGN_RELEASED",
            teamId: team.id, // [리그 뉴스] 팀별 필터용
            releasedDate: context.currentDate || `${context.currentYear}-01-01`,
            // [수정] 기존엔 name 이 없어 collectLeagueNews 가 레코드를 통째로 건너뛰었다(상위리그 이적 소식 누락)
            note: `${mkt.suitorLeague} ${mkt.suitorClub} 역수출(상위리그) 이적`
          });
          // [감사3] 역수출도 리그 영구 이탈 — 통산 스냅샷 보존(기존엔 이름 한 줄만 남고 retiredArchive 미등록, 감사9 치명)
          if (KBO_GM && KBO_GM.Setup && typeof KBO_GM.Setup.archiveReleasedPoolExit === "function") {
            KBO_GM.Setup.archiveReleasedPoolExit(context, fp, "FOREIGN_RELEASED", team.id);
          }
          return;
        }

        // [KBO 외국인 선수 수칙 제8조] 정식 교체 카드 소진 시 강제 재계약 (6주 대체 외인은 미차감)
        if (!shouldKeep && swapUsed >= FOREIGN_SWAP_LIMIT) {
          shouldKeep = true;
        }
        if (!shouldKeep) swapUsed += 1;

        if (shouldKeep) {
          const oldSal = fp.salary || 60000;
          const raiseRate = clamp(1.08 + Math.max(0, war - 2.0) * 0.06, 1.05, 1.35);
          // 유저가 직접 제시했거나 협상으로 합의한 금액이 있을 때만 그 금액, 아니면 AI 구단과 같은 성과 연동 인상률
          // (예전에는 방치 시에도 시장 권장액(매년 약 +45%)으로 자동 재계약되어 외국인 연봉이 복리로 불어났다)
          const userChoseSalary =
            isUserTeam &&
            ((userForeignAction && userForeignAction.salaryOffers && userForeignAction.salaryOffers[fp.id] != null) || fp.agreedRenewalSalary);
          const desiredSalary = userChoseSalary ? userOfferedSal : round100(oldSal * raiseRate);
          // [규약] 재계약 연차당 합산 한도 증액 — 잔여 한도 내에서만 인상(감봉 없음: 기존 계약은 유지).
          //  초과 제시분은 클램프되며 이 상태는 외국인 합산 규약 위반으로 남는다(CBT는 국내만 산입) —
          //  차기 신규 영입 여력이 줄어드는 형태로 규제되고 유저 구단에는 소식으로 안내된다.
          fp.foreignAcquiredFee = 0; // 재계약은 새 이적료·계약금 없음(신규 계약 연도에만 산입)
          const renewCap = getForeignCapLimit(team, context);
          const othersCost = team
            .getAllPlayers()
            .filter((p) => p.nationality && p.nationality !== "KOR" && !p.isAsianQuarter && p.teamId === team.id && p.id !== fp.id)
            .reduce((s, p) => s + (p.salary || 0) + (p.foreignAcquiredFee || 0), 0);
          const renewRoom = Math.max(0, renewCap - othersCost);
          const cappedByForeignCap = desiredSalary > renewRoom;
          fp.salary = cappedByForeignCap ? Math.max(oldSal, Math.min(desiredSalary, renewRoom)) : desiredSalary;
          fp.contractYears = 1;
          fp.renewalNegotiationStatus = "AGREED";
          team.budget = clamp((team.budget || 3000000) - Math.round(fp.salary * 0.15), -7500000, 10000000); // 재계약 인센티브/계약금 차감

          reSigned.push({
            playerId: fp.id,
            name: fp.name,
            nationality: fp.nationality,
            pos: fp.pos,
            type: fp.type,
            age: fp.age,
            war,
            oldSalary: oldSal,
            newSalary: fp.salary,
            foreignCapLimited: cappedByForeignCap,
            beatUpperLeague: mkt && mkt.hasUpperLeagueOffer ? `${mkt.suitorLeague} ${mkt.suitorClub} 오퍼 방어 성공` : null
          });

          // [규약] 유저 구단 재계약이 합산 한도로 클램프되면 소식으로 안내 (지연 1 — 무경고 해소)
          if (isUserTeam && cappedByForeignCap && Array.isArray(context.pendingEvents)) {
            context.pendingEvents.push({
              id: `FOREIGN_CAP_LIMITED_${fp.id}_${context.currentYear || ""}`,
              type: "FOREIGN_CAP_LIMITED",
              year: context.currentYear,
              playerId: fp.id,
              playerName: fp.name,
              message: `[외국인 총액 한도] ${fp.name} 재계약 인상이 외국인 3인 합산 상한($4M+연차)에 막혀 ${Math.max(0, renewRoom)}만 원까지 인상했습니다. (차기 신규 영입 여력 확인)`
            });
          }
        } else {
          // [규정 6] 웨이버 공시 / 재계약 포기 방출 시 즉시 FOREIGN_RELEASED 처리 및 시장에서 영구 퇴출
          team.roster1G = team.roster1G.filter((p) => p.id !== fp.id);
          team.roster2G = team.roster2G.filter((p) => p.id !== fp.id);
          team.rosterDev = team.rosterDev.filter((p) => p.id !== fp.id);
          fp.teamId = null;
          fp.status = "FOREIGN_RELEASED";

          const releaseRecord = {
            playerId: fp.id,
            name: fp.name,
            nationality: fp.nationality,
            pos: fp.pos,
            type: fp.type,
            age: fp.age,
            war,
            prevSalary: fp.salary,
            status: "FOREIGN_RELEASED",
            teamId: team.id, // [리그 뉴스] 팀별 필터용
            releasedDate: context.currentDate || `${context.currentYear}-01-01`
          };
          released.push(releaseRecord);
          if (!Array.isArray(context.releasedForeignArchives)) {
            context.releasedForeignArchives = [];
          }
          context.releasedForeignArchives.push(releaseRecord);
          // [감사3] 재계약 포기 방출도 리그 영구 이탈 — 통산 스냅샷 보존(경로별로 아카이브가 빠져 통산이 소멸하던 문제, 감사9 치명)
          if (KBO_GM && KBO_GM.Setup && typeof KBO_GM.Setup.archiveReleasedPoolExit === "function") {
            KBO_GM.Setup.archiveReleasedPoolExit(context, fp, "FOREIGN_RELEASED", team.id);
          }
          pendingKboVets.push(fp);
        }
      });

      // 2) 빈 외국인 슬롯 확인 (표준 쿼터: 투수 2명 + 타자 1명 = 총 3명)
      let currentPitcherCount = reSigned.filter((x) => x.type === "pitcher").length;
      let currentBatterCount = reSigned.filter((x) => x.type === "batter").length;

      const signFromNPBPool = (candidate) => {
        if (!candidate) return null;

        // [규약] 외국인 선수 3인 합산 총액(연봉+계약금+이적료) 상한 $4,000,000 + 재계약 연차당 +$100,000 (국내 경쟁균형세와 분리)
        // 신규(1년차) 총액 상한 $1,000,000 — 환율 1달러=1,350원(아시아쿼터 상한과 동일)
        const foreignCap = getForeignCapLimit(team, context);
        const foreignCostOf = (p) => (p.salary || 0) + (p.foreignAcquiredFee || 0);
        const foreignPayrollOthers = team
          .getAllPlayers()
          .filter((p) => p.nationality && p.nationality !== "KOR" && !p.isAsianQuarter && p.id !== candidate.id)
          .reduce((s, p) => s + foreignCostOf(p), 0);
        const maxTotal = Math.min(135000, foreignCap - foreignPayrollOthers); // 신규(1년차) 총액 상한 $1,000,000
        if (maxTotal < 20000) return null; // 잔여 상한이 최저 수준 미만이면 신규 외국인 영입 불가 (후보는 풀에 유지)

        const poolIdx = context.npbPool.findIndex((p) => p.id === candidate.id);
        if (poolIdx !== -1) {
          context.npbPool.splice(poolIdx, 1);
        }

        const candProf = ensureForeignProfile(candidate);
        const candBuyoutRate = candProf && typeof candProf.buyoutRate === "number" ? candProf.buyoutRate : 0.25;
        const contractSalary = Math.min(candidate.salary || 55000, Math.floor(maxTotal / (1 + candBuyoutRate) / 100) * 100);
        const buyoutFee = Math.max(0, Math.min(round100(contractSalary * candBuyoutRate), maxTotal - contractSalary)); // 계약 상태별 차등 바이아웃
        team.budget = clamp((team.budget || 3000000) - buyoutFee, -7500000, 10000000);

        candidate.teamId = team.id;
        candidate.acquiredVia = { type: "FOREIGN", date: context.currentDate || null, fromTeamId: candidate.formerTeamId || null }; // 시즌 회고 리포트용 영입 경로
        candidate.joinDate = addDaysToDate(context.currentDate || `${context.currentYear || 2025}-01-01`, 10); // [요청 23] 입국·검진·몸풀기 후 합류 예정일
        candidate.teamSinceYear = context.currentYear || 2025; // 소속 구단 연속 시즌 (프랜차이즈 예외)
        candidate.salary = contractSalary;
        candidate.foreignAcquiredFee = buyoutFee; // [규약] 합산 캡 산입 — 이적료·계약금
        candidate.contractYears = 1;
        candidate.faYears = 0;

        // 1군 정원(시기별 29/30/34) 초과 시 1군 최하위 국내 백업 선수를 2군으로 내리고 외국인 선수를 1군 등록 (2군도 30명 초과 시 육성군 이동)
        if (team.roster1G.length >= entryRegLimit(team)) {
          const demoteCand = team.roster1G
            .filter((p) => p.nationality === "KOR" && p.type === candidate.type)
            .sort((a, b) => a.getTrueOvr() - b.getTrueOvr())[0] ||
            team.roster1G.filter((p) => p.nationality === "KOR").sort((a, b) => a.getTrueOvr() - b.getTrueOvr())[0];
          if (demoteCand) {
            team.roster1G = team.roster1G.filter((p) => p.id !== demoteCand.id);
            if (team.roster2G.length >= 30) {
              const demote2G = team.roster2G
                .filter((p) => p.nationality === "KOR")
                .sort((a, b) => a.getTrueOvr() - b.getTrueOvr())[0];
              if (demote2G) {
                team.roster2G = team.roster2G.filter((p) => p.id !== demote2G.id);
                demote2G.status = "YUKSEONG";
                team.rosterDev.push(demote2G);
              }
            }
            demoteCand.status = "2GUN";
            team.roster2G.push(demoteCand);
          }
        }
        candidate.status = "1GUN";
        team.roster1G.push(candidate);

        if (typeof candidate.updateScoutingReport === "function") {
          candidate.updateScoutingReport(context.scoutLevel || 1, isUserTeam);
        }

        const record = {
          playerId: candidate.id,
          name: candidate.name,
          nationality: candidate.nationality,
          origin: candidate.origin,
          pos: candidate.pos,
          type: candidate.type,
          age: candidate.age,
          salary: candidate.salary,
          buyoutFee,
          ovrRange: `${candidate.scoutError.ovrMin}~${candidate.scoutError.ovrMax}`,
          trueOvr: isUserTeam ? candidate.getTrueOvr() : undefined
        };
        newlySigned.push(record);
        return record;
      };

      // 유저가 직접 지정한 영입 대상(userForeignAction.signIds) 먼저 처리
      if (isUserTeam && userForeignAction && Array.isArray(userForeignAction.signIds)) {
        userForeignAction.signIds.forEach((targetId) => {
          if (currentPitcherCount + currentBatterCount >= 3) return;
          const cand = context.npbPool.find((p) => p.id === targetId && !p.isAsianQuarter);
          if (!cand) return;
          if (cand.type === "pitcher" && currentPitcherCount < 2) {
            signFromNPBPool(cand);
            currentPitcherCount += 1;
          } else if (cand.type === "batter" && currentBatterCount < 1) {
            signFromNPBPool(cand);
            currentBatterCount += 1;
          }
        });
      }

      // 부족한 외국인 투수 슬롯(최대 2명)을 NPB/해외 풀에서 스카우팅 점수로 영입
      while (currentPitcherCount < 2) {
        const pitcherPool = context.npbPool.filter((p) => p.type === "pitcher" && !p.isAsianQuarter);
        if (!pitcherPool.length) break;

        pitcherPool.sort((a, b) => {
          const midA = ((a.scoutError.ovrMin || 65) + (a.scoutError.ovrMax || 75)) / 2 + (a.pos === "SP" ? 5 : 0);
          const midB = ((b.scoutError.ovrMin || 65) + (b.scoutError.ovrMax || 75)) / 2 + (b.pos === "SP" ? 5 : 0);
          const noise = isUserTeam ? 0 : (rng() * 4 - 2);
          return midB + noise - midA;
        });

        const chosen = pitcherPool[0];
        if (chosen.pos !== "SP") chosen.pos = "SP"; // 외국인 투수는 선발 보직 기본 부여
        if (!signFromNPBPool(chosen)) break; // [규약] 잔여 한도 소진 시 추가 영입 중단(후보 풀 유지)
        currentPitcherCount += 1;
      }

      // 부족한 외국인 타자 슬롯(최대 1명)을 NPB/해외 풀에서 영입
      while (currentBatterCount < 1) {
        const batterPool = context.npbPool.filter((p) => p.type === "batter" && !p.isAsianQuarter);
        if (!batterPool.length) break;

        batterPool.sort((a, b) => {
          const midA = ((a.scoutError.ovrMin || 65) + (a.scoutError.ovrMax || 75)) / 2 + ((a.st && (a.st.pow || a.st.power)) || 70) * 0.2;
          const midB = ((b.scoutError.ovrMin || 65) + (b.scoutError.ovrMax || 75)) / 2 + ((b.st && (b.st.pow || b.st.power)) || 70) * 0.2;
          const noise = isUserTeam ? 0 : (rng() * 4 - 2);
          return midB + noise - midA;
        });

        if (!signFromNPBPool(batterPool[0])) break; // [규약] 잔여 한도 소진 시 추가 영입 중단(후보 풀 유지)
        currentBatterCount += 1;
      }

      teamForeignReports[team.id] = {
        teamId: team.id,
        teamName: team.name,
        reSigned,
        released,
        departedUpperLeague,
        newlySigned,
        activeForeignCount: currentPitcherCount + currentBatterCount
      };
    });

    // 전 구단 오프시즌 신규 영입이 끝난 뒤 방출 외국인을 KBO_VET 풀에 일괄 편입 (동일 오프시즌 즉시 재영입 방지)
    if (KBO_GM && KBO_GM.Setup && typeof KBO_GM.Setup.registerKboVeteranToPool === "function") {
      pendingKboVets.forEach((fp) => KBO_GM.Setup.registerKboVeteranToPool(context, fp));
    }

    return {
      year: context.currentYear,
      teamForeignReports,
      userTeamReport: teamForeignReports[context.userTeamId] || null,
      remainingNPBPoolCount: context.npbPool.length
    };
  }

  FA_MODULE.getFAMarketPhaseStatus = getFAMarketPhaseStatus;
  FA_MODULE.advanceToOpenFAMarket = advanceToOpenFAMarket;
  FA_MODULE.filterAndGroupFAPlayers = filterAndGroupFAPlayers;
  FA_MODULE.getFAMarketCompetition = getFAMarketCompetition;
  FA_MODULE.negotiateFAPlayerDirect = negotiateFAPlayerDirect;

  if (KBO_GM) {
    KBO_GM.FA = Object.assign(KBO_GM.FA || {}, FA_MODULE);
  }

  return {
    MIN_SALARY,
    FA_GRADE_RULES,
    FA: FA_MODULE,
    determineGrade,
    calculateCompensationPenalty,
    calculateTargetValuation,
    breakdownContract,
    evaluateOfferAcceptance,
    getNegotiationPersona,
    getFAMarketPhaseStatus,
    advanceToOpenFAMarket,
    autoOpenFAMarketIfDue,
    applyVeteranFADemandDecay,
    processDailyAIFASignings,
    FA_PRIORITY_DAYS,
    filterAndGroupFAPlayers,
    negotiateFAPlayerDirect,
    calculateFairSalary,
    isMultiYearLocked,
    summarizeArbitrationCases,
    makeArbitrationCase,
    processContractClauses,
    settleSeasonServiceTime,
    processSalaryRenewals,
    // [요청] 스토브리그 기록 3종 (FA 총액 · 연봉 기록 · 입단식)
    FA_STOVE_ALLTIME_RECORD_MANWON,
    FA_WELCOME_MIN_MANWON,
    getStoveFaTotals,
    checkStoveFaRecord,
    findSalaryRecords,
    maybeHostFaWelcome,
    requestForeignPayCut,
    runForeignRuleVote,
    resolveUnsignedFaPaths,
    recordCompNarrative,
    evaluateCompPlayerNarratives,
    calculateHoldoutAllowance,
    processMonthlyAllowances,
    computeFAServiceCredit,
    accrueFAYearCredit,
    processArbitrationHearings,
    getStoveSeasonKey,
    contractYearsFor,
    markStoveStep,
    isStoveStepDone,
    evaluateFAPlayerMarketProfile,
    declareEligibleFAPlayers,
    executeFACompensation,
    resolveUserFACompensation,
    runFAMarketSession,
    getRecommendedForeignCandidates,
    ensureForeignProfile,
    getForeignScoutStage,
    getForeignCandidateView,
    getForeignAdaptationStatus,
    getForeignMedicalRisk,
    evaluateForeignMedicalCheck,
    resolveForeignMedicalDecision,
    processWeeklyForeignAdaptation,
    evaluateForeignPlayerRenewalMarket,
    negotiateSingleForeignPlayer,
    processForeignPlayerContracts,
    getForeignCapLimit,
    getForeignCapUsed,
    getForeignNegotiationState,
    startForeignNegotiation,
    submitForeignNegotiationOffer,
    getNpbCandidateReport,
    signNpbFreeAgent,
    addDaysToDate
  };
});

