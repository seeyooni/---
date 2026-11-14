/**
 * KBO 단장 모드 (v1.0) — 선수 서사·레거시 모듈 (KBO_GM.Legacy)
 * 선수의 시간 축(통산·은퇴·수상·마일스톤·개명)을 한 곳에서 다룬다. (T1 트랙 — docs/착수브리프_선수서사.md)
 *
 *   - careerTotals: career[].rec(시즌별 아카이브) + 현재 rec 합산 = 통산 성적 (표시 전용 — 시뮬 무관)
 *   - 이후 조각(같은 브리프): 은퇴 아카이브 + 소식 · 시즌 어워드 · 마일스톤 줄 · 개명 이벤트
 *
 * 의존: gm-schema.js (createEmptySeasonRecord / Player.getWar·getWoba)
 */

(function (root, factory) {
  const legacyModule = factory(root.KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM));
  if (typeof globalThis !== "undefined") {
    globalThis.KBO_GM = Object.assign(globalThis.KBO_GM || {}, { Legacy: legacyModule });
  }
  if (typeof window !== "undefined") {
    window.KBO_GM = Object.assign(window.KBO_GM || {}, { Legacy: legacyModule });
  }
  if (typeof module === "object" && module.exports) {
    module.exports = legacyModule;
  }
})(typeof globalThis !== "undefined" ? globalThis : typeof self !== "undefined" ? self : this, function (KBO_GM) {
  "use strict";

  const RETIRED_ARCHIVE_CAP = 600; // 은퇴 스냅샷 상한 — 초과 시 오래된 비(非)레전드부터 정리
  const RETIRE_HISTORY_CAP = 200;  // 뉴스 피드용 이력 상한
  const LEGEND_WAR = 25;           // [초기값 — 실측 후 조정] 통산 WAR 레전드 기준

  // ── 시즌 어워드 (KBO 표창규정 — docs/리서치요약_KBO시상제도.md) ──
  const QUAL_PA = 446; // 규정타석 (144경기 × 3.1 = 446.4 → 446)
  const QUAL_IP = 144; // 규정이닝 (144경기 × 1.0)

  // ── 골든글러브 (T2 조각 2 — 리서치요약 §1: 후보 정량 기준) ──
  const GG_POSITIONS = ["P", "C", "1B", "2B", "3B", "SS", "LF", "CF", "RF", "DH"];
  const GG_FIELD_INN = 720; // 포수·야수: 해당 포지션 수비 720이닝
  const GG_DH_PA = 297;     // 지명타자: 297타석 (규정타석 446의 2/3)

  // ── KBO 수비상 (T2 조각 3 — 리서치요약 §1: 현장 투표 75% + 수비 기록 25%의 결정적 재현) ──
  const KDA_POSITIONS = ["P", "C", "1B", "2B", "3B", "SS", "LF", "CF", "RF", "UTIL"];
  const KDA_P_IP = 48;       // 투수: 48이닝 (팀 경기 144의 1/3)
  const KDA_C_INN = 648;     // 포수: 72경기 [프록시 — 경기 단위 미추적이라 72×9이닝]
  const KDA_FIELD_INN = 720; // 내·외야수: 720이닝
  const KDA_UTIL_INN = 540;  // 유틸리티: 총 540이닝 + 3개 이상 포지션 각 50이닝

  // 개인 타이틀 14부문 — rate: 비율 기록(규정 충족 필수) · count: 개수 기록(0이면 수상자 없음) · lowerBetter: 낮을수록 우위(ERA)
  const AWARD_TITLES = [
    { key: "avg",  label: "타율왕",    type: "batter",  rate: true,  value: (r) => ((r.ab || 0) > 0 ? (r.h || 0) / r.ab : 0), fmt: (v) => v.toFixed(3) },
    { key: "hits", label: "최다안타",  type: "batter",  count: true, value: (r) => r.h || 0,   fmt: (v) => String(v) },
    { key: "hr",   label: "홈런왕",    type: "batter",  count: true, value: (r) => r.hr || 0,  fmt: (v) => String(v) },
    { key: "rbi",  label: "타점왕",    type: "batter",  count: true, value: (r) => r.rbi || 0, fmt: (v) => String(v) },
    { key: "runs", label: "득점왕",    type: "batter",  count: true, value: (r) => r.r || 0,   fmt: (v) => String(v) },
    { key: "sb",   label: "도루왕",    type: "batter",  count: true, value: (r) => r.sb || 0,  fmt: (v) => String(v) },
    { key: "obp",  label: "출루율왕",  type: "batter",  rate: true,  value: (r) => ((r.pa || 0) > 0 ? ((r.h || 0) + (r.bb || 0)) / r.pa : 0), fmt: (v) => v.toFixed(3) },
    { key: "slg",  label: "장타율왕",  type: "batter",  rate: true,  value: (r) => { const ab = r.ab || 0; if (ab <= 0) return 0; const singles = Math.max(0, (r.h || 0) - (r.d || 0) - (r.t || 0) - (r.hr || 0)); return (singles + (r.d || 0) * 2 + (r.t || 0) * 3 + (r.hr || 0) * 4) / ab; }, fmt: (v) => v.toFixed(3) },
    { key: "wins", label: "다승왕",    type: "pitcher", count: true, value: (r) => r.w || 0,   fmt: (v) => String(v) },
    { key: "era",  label: "평균자책왕", type: "pitcher", rate: true, lowerBetter: true, value: (r) => ((r.ip || 0) > 0 ? ((r.er || 0) * 9) / r.ip : 99), fmt: (v) => v.toFixed(2) },
    { key: "so",   label: "탈삼진왕",  type: "pitcher", count: true, value: (r) => r.k || 0,   fmt: (v) => String(v) },
    { key: "sv",   label: "세이브왕",  type: "pitcher", count: true, value: (r) => r.sv || 0,  fmt: (v) => String(v) },
    { key: "hld",  label: "홀드왕",    type: "pitcher", count: true, value: (r) => r.hld || 0, fmt: (v) => String(v) },
    { key: "wpct", label: "승률왕",    type: "pitcher", rate: true,  value: (r) => ((r.w || 0) + (r.l || 0) > 0 ? (r.w || 0) / ((r.w || 0) + (r.l || 0)) : 0), fmt: (v) => v.toFixed(3) }
  ];
  const TITLE_LABEL = {};
  AWARD_TITLES.forEach((s) => { TITLE_LABEL[s.key] = s.label; });

  // ── 마일스톤 (조각 5) — 통산 임계 카탈로그 15종 (열거 스펙: 안타 1000/2000 · 홈런 100~400 · 도루 300 · 승 50/100/150 · 세이브 100~300 · 탈삼진 1000/2000) ──
  const MILESTONE_CATALOG = [
    { key: "hit1000", type: "batter", stat: "h", n: 1000, label: "안타" },
    { key: "hit2000", type: "batter", stat: "h", n: 2000, label: "안타" },
    { key: "hr100", type: "batter", stat: "hr", n: 100, label: "홈런" },
    { key: "hr200", type: "batter", stat: "hr", n: 200, label: "홈런" },
    { key: "hr300", type: "batter", stat: "hr", n: 300, label: "홈런" },
    { key: "hr400", type: "batter", stat: "hr", n: 400, label: "홈런" },
    { key: "sb300", type: "batter", stat: "sb", n: 300, label: "도루" },
    { key: "win50", type: "pitcher", stat: "w", n: 50, label: "승" },
    { key: "win100", type: "pitcher", stat: "w", n: 100, label: "승" },
    { key: "win150", type: "pitcher", stat: "w", n: 150, label: "승" },
    { key: "sv100", type: "pitcher", stat: "sv", n: 100, label: "세이브" },
    { key: "sv200", type: "pitcher", stat: "sv", n: 200, label: "세이브" },
    { key: "sv300", type: "pitcher", stat: "sv", n: 300, label: "세이브" },
    { key: "k1000", type: "pitcher", stat: "k", n: 1000, label: "탈삼진" },
    { key: "k2000", type: "pitcher", stat: "k", n: 2000, label: "탈삼진" }
  ];
  const MILESTONE_HISTORY_CAP = 500; // 발화 이력 상한 (중복 차단용)

  // ── 개명 이벤트 (조각 6) — 리서치 스펙: docs/research/extracted/kbo_names.txt §5.4 ──
  const RENAME_CHANCE = 0.05;     // 조건 충족 선수별 시즌 확률
  const RENAME_LIMIT = 3;         // 리그 시즌 상한
  const RENAME_HISTORY_CAP = 200; // 뉴스 피드용 이력 상한

  /** 이름 분해 — 생성기(성+이름) 기준: 3자 이상 = 마지막 2음절이 이름 / 2자 = 성 1 + 이름 1(외자) */
  const splitKoreanName = (full) => {
    const s = String(full || "");
    if (s.length < 2) return { surname: s, given: "" };
    return s.length === 2 ? { surname: s.slice(0, 1), given: s.slice(1) } : { surname: s.slice(0, s.length - 2), given: s.slice(-2) };
  };

  const emptyRec = (type) =>
    KBO_GM && typeof KBO_GM.createEmptySeasonRecord === "function"
      ? KBO_GM.createEmptySeasonRecord(type)
      : type === "pitcher"
        ? { g: 0, gs: 0, ip: 0, er: 0, k: 0, bb: 0, h: 0, hr: 0, w: 0, l: 0, sv: 0, hld: 0, maxV: 0 }
        : { g: 0, pa: 0, ab: 0, h: 0, d: 0, t: 0, hr: 0, bb: 0, k: 0, rbi: 0, r: 0, sb: 0, cs: 0, gidp: 0 };

  const hasActivity = (rec) => Boolean(rec && ((rec.g || 0) > 0 || (rec.pa || 0) > 0 || (rec.ip || 0) > 0));

  /**
   * 통산 성적 — career[](완료 시즌 아카이브)의 rec 합산 + (옵션)현재 시즌 rec.
   * 시즌 기반 파생 비율(avg·obp·slg·ops·era·whip·k9)은 gm-weekly-sim.js › updatePlayerMetrics와 동일 공식으로 합산 기록에서 재계산.
   * WAR는 시즌별 아카이브 값의 합(비선형 보정 포함이라 합산 기록에서 재계산하지 않는다).
   * @returns {{ type, seasons, seasonsCount, firstYear, lastYear, currentIncluded, war, bat, pit }}
   */
  function careerTotals(player, options = {}) {
    const includeCurrent = options.includeCurrent !== false;
    const entries = Array.isArray(player && player.career) ? player.career : [];
    const rec = emptyRec(player ? player.type : null);
    const seasons = [];
    let war = 0;
    let firstYear = null;
    let lastYear = null;

    entries.forEach((c) => {
      if (!c) return;
      seasons.push(c);
      war += Number(c.war) || 0;
      if (c.year != null) {
        if (firstYear == null) firstYear = c.year;
        lastYear = c.year;
      }
      if (c.rec) {
        Object.keys(rec).forEach((k) => {
          rec[k] += Number(c.rec[k]) || 0;
        });
      }
    });

    let currentIncluded = false;
    if (includeCurrent && player && hasActivity(player.rec)) {
      Object.keys(rec).forEach((k) => {
        rec[k] += Number(player.rec[k]) || 0;
      });
      war += Number(typeof player.getWar === "function" ? player.getWar(player.rec) : 0) || 0;
      currentIncluded = true;
    }

    if (player && player.type === "pitcher") {
      const ip = rec.ip || 0;
      rec.ip = +ip.toFixed(1);
      return {
        type: "pitcher",
        seasons,
        seasonsCount: seasons.length,
        firstYear,
        lastYear,
        currentIncluded,
        war: +war.toFixed(2),
        bat: null,
        pit: {
          ...rec,
          era: ip > 0 ? +((rec.er * 9) / ip).toFixed(2) : 0.0,
          whip: ip > 0 ? +((rec.h + rec.bb) / ip).toFixed(2) : 0.0,
          k9: ip > 0 ? +((rec.k * 9) / ip).toFixed(2) : 0.0
        }
      };
    }

    const ab = rec.ab || 0;
    const pa = rec.pa || 0;
    const bb = rec.bb || 0;
    const h = rec.h || 0;
    const singles = Math.max(0, h - (rec.d || 0) - (rec.t || 0) - (rec.hr || 0));
    const tb = singles + (rec.d || 0) * 2 + (rec.t || 0) * 3 + (rec.hr || 0) * 4;
    const obp = pa > 0 ? +((h + bb) / pa).toFixed(3) : 0.0;
    const slg = ab > 0 ? +(tb / ab).toFixed(3) : 0.0;
    const woba =
      player && typeof player.getWoba === "function" && pa > 0 && ab > 0
        ? player.getWoba(rec)
        : +((1.8 * obp + slg) / 3).toFixed(3);
    return {
      type: "batter",
      seasons,
      seasonsCount: seasons.length,
      firstYear,
      lastYear,
      currentIncluded,
      war: +war.toFixed(2),
      bat: {
        ...rec,
        avg: ab > 0 ? +(h / ab).toFixed(3) : 0.0,
        obp,
        slg,
        ops: +(obp + slg).toFixed(3),
        woba
      },
      pit: null
    };
  }

  /** 레거시 상태 필드 보장 (구세이브 가드 — 필드 없으면 생성) */
  function ensureLegacyState(context) {
    if (!context) return null;
    if (!Array.isArray(context.retiredArchive)) context.retiredArchive = [];
    if (!Array.isArray(context.retireHistory)) context.retireHistory = [];
    if (!Array.isArray(context.awardsHistory)) context.awardsHistory = [];
    if (!Array.isArray(context.milestoneHistory)) context.milestoneHistory = [];
    if (!Array.isArray(context.renameHistory)) context.renameHistory = [];
    return context;
  }

  /** 선수 1명의 수상 요약 (awardsHistory 스캔 — 모달·아카이브 스냅샷 공용, 최근 60건 상한) */
  function awardsSummaryOf(context, playerId) {
    const out = [];
    ((context && context.awardsHistory) || []).forEach((a) => {
      if (!a) return;
      if (a.mvp && a.mvp.playerId === playerId) out.push({ year: a.year, label: "MVP" });
      if (a.rookie && a.rookie.playerId === playerId) out.push({ year: a.year, label: "신인왕" });
      Object.keys(a.titles || {}).forEach((k) => {
        const t = a.titles[k];
        if (t && t.playerId === playerId) out.push({ year: a.year, label: TITLE_LABEL[k] || k });
      });
      Object.keys(a.goldGlove || {}).forEach((k) => {
        const g = a.goldGlove[k];
        if (g && g.playerId === playerId) out.push({ year: a.year, label: `골든글러브 ${k}` });
      });
      Object.keys(a.defenseAward || {}).forEach((k) => {
        const g = a.defenseAward[k];
        if (g && g.playerId === playerId) out.push({ year: a.year, label: `KBO 수비상 ${k}` });
      });
    });
    return out.slice(-60);
  }

  /**
   * 시즌 어워드 산정 — 정규시즌 MVP·신인왕 + 개인 타이틀 14부문. (KBO 표창규정 반영 — docs/리서치요약_KBO시상제도.md)
   * - 호출 지점: gm-spring-camp.js › finalizeOffseasonAndStartSeason **전환 루프 전** (rec=완료 시즌 · kboSeasons·career=직전까지).
   * - MVP 후보 = 규정타석/이닝 충족자 ∪ 타이틀 부문 10위 이내 → 후보 중 시즌 WAR 최댓값 [투표제 단순화 — 결정적].
   * - 신인왕 = 국내 신인 경로(HS/UNIV/IND) + kboSeasons≤5 + career[] 누적 ≤30이닝/≤60타석 [근사].
   * - 시뮬 무관: rng 0회 · 값 읽기 + 기록만. 보상 0(밸런스 불변).
   */
  /** [수정·감사] 시즌 시상 공통 후보 풀 — 로스터 + 군보류 + 외국인 재활 + 겨울 이탈 풀(FA 공시·방출).
   *  기존엔 12/1 FA 공시·방출로 로스터를 뗀 선수가 1/1 시상에서 통째로 빠져 MVP·타이틀·GG 가 비었다(실측 MVP=null). */
  function seasonAwardRows(context, withWar = true) {
    const rows = [];
    const push = (p, team) => {
      const rec = p && p.rec;
      if (!rec || (rec.g || 0) <= 0) return;
      rows.push(withWar ? { p, team, rec, war: typeof p.getWar === "function" ? p.getWar(rec) : 0 } : { p, team, rec });
    };
    (context.kboTeams || []).forEach((t) => {
      [...t.getAllPlayers(), ...(t.militaryList || []), ...(t.foreignRehabList || [])].forEach((p) => push(p, t));
    });
    const poolSide = (arr) =>
      (arr || []).forEach((p) =>
        push(
          p,
          (p.formerTeamId && typeof context.getTeam === "function" && context.getTeam(p.formerTeamId)) ||
            (p.postingFromTeamId && typeof context.getTeam === "function" && context.getTeam(p.postingFromTeamId)) ||
            null
        )
      );
    poolSide(context.faPool);
    poolSide(context.releasedPool);
    // [감사3] MLB 포스팅 진출자도 그 시즌 KBO 기록(rec)으로 시상 후보에 포함 — 기존엔 로스터·FA·방출 풀 어디에도 없어
    //  GG·타이틀 수상자가 포스팅 승인 뒤 2관 소멸했다(감사9 실측). executeMLBPosting 이 postingPool 에 남긴다.
    poolSide(context.postingPool);
    return rows;
  }

  function computeSeasonAwards(context) {
    if (!context || !Array.isArray(context.kboTeams)) return null;
    ensureLegacyState(context);
    const year = context.currentYear;
    const rows = seasonAwardRows(context, true);
    const poolOf = (type) => rows.filter((x) => (x.p.type || "batter") === type);
    const qualOf = (x) => ((x.p.type || "batter") === "pitcher" ? (x.rec.ip || 0) >= QUAL_IP : (x.rec.pa || 0) >= QUAL_PA);

    const titles = {};
    const top10 = [];
    AWARD_TITLES.forEach((spec) => {
      const pool = poolOf(spec.type).filter((x) => (spec.rate ? qualOf(x) : true));
      const sorted = pool
        .slice()
        .sort((a, b) => (spec.lowerBetter ? spec.value(a.rec) - spec.value(b.rec) : spec.value(b.rec) - spec.value(a.rec)));
      top10.push(sorted.slice(0, 10));
      const best = sorted[0] || null;
      const bestVal = best ? spec.value(best.rec) : 0;
      titles[spec.key] =
        best && (!spec.count || bestVal > 0)
          ? {
              playerId: best.p.id,
              name: best.p.name,
              pos: best.p.pos,
              teamId: best.team ? best.team.id : null,
              teamName: best.team ? best.team.name : "FA/방출",
              value: +Number(bestVal).toFixed(4)
            }
          : null;
    });

    // MVP 후보 — 규정 충족자 ∪ 타이틀 부문 10위 이내 (KBO 표창규정)
    const candMap = new Map();
    rows.forEach((x) => { if (qualOf(x)) candMap.set(x.p.id, x); });
    top10.forEach((arr) => arr.forEach((x) => candMap.set(x.p.id, x)));
    const mvpRow = Array.from(candMap.values()).sort((a, b) => b.war - a.war)[0] || null;

    // 신인왕 — 국내 신인 경로 + kboSeasons ≤5 + 이전 시즌 누적 ≤30이닝/≤60타석 (해외·기존 프로 제외)
    const rookies = rows.filter((x) => {
      const p = x.p;
      if ((p.nationality || "KOR") !== "KOR") return false;
      const origin = p.origin || "KBO";
      if (origin !== "HS" && origin !== "UNIV" && origin !== "IND") return false;
      if ((Number(p.kboSeasons) || 0) > 5) return false;
      let priorPa = 0;
      let priorIp = 0;
      (p.career || []).forEach((c) => {
        if (c && c.rec) {
          priorPa += Number(c.rec.pa) || 0;
          priorIp += Number(c.rec.ip) || 0;
        }
      });
      return priorPa <= 60 && priorIp <= 30;
    });
    const rookieRow = rookies.slice().sort((a, b) => b.war - a.war)[0] || null;

    // [감사3] 팀 미해석 풀 선수(포스팅 진출 등 — formerTeamId 해석 실패)에서도 크래시하지 않게 널 허용(감사9 [참고] 잠복 버그).
    const brief = (x) => ({ playerId: x.p.id, name: x.p.name, pos: x.p.pos, teamId: x.team ? x.team.id : x.p.postingFromTeamId || null, teamName: x.team ? x.team.name : x.p.postingFromTeamName || "해외 진출", war: x.war });
    const entry = {
      year,
      mvp: mvpRow ? brief(mvpRow) : null,
      rookie: rookieRow ? brief(rookieRow) : null,
      titles
    };
    context.awardsHistory = context.awardsHistory.filter((a) => !a || a.year !== year);
    context.awardsHistory.push(entry);
    if (context.awardsHistory.length > 60) context.awardsHistory.splice(0, context.awardsHistory.length - 60);
    return entry;
  }

  /** 시상 소식 1줄 — 메아리/알림함용 (기록실 history로 딥링크) */
  function buildAwardsNotice(context, entry) {
    if (!entry) return null;
    const part = (x, label) => (x ? `${label} ${x.name}(${x.teamName})` : `${label} -`);
    const titleCount = Object.values(entry.titles || {}).filter(Boolean).length;
    const ggCount = Object.values(entry.goldGlove || {}).filter(Boolean).length;
    const daCount = Object.values(entry.defenseAward || {}).filter(Boolean).length;
    return `[시상] ${entry.year} 정규시즌 — ${part(entry.mvp, "MVP")} · ${part(entry.rookie, "신인왕")} · 타이틀 ${titleCount}부문${ggCount ? ` · 골든글러브 ${ggCount}명` : ""}${daCount ? ` · KBO 수비상 ${daCount}명` : ""}`;
  }

  /**
   * 골든글러브 산정 — 포지션별 베스트 11의 게임 재현. (T2 조각 2 — 발행 전용 · rng 0회 · 보상 0)
   * - 호출: gm-spring-camp.js › finalize — computeSeasonAwards 직후(rec=완료 시즌 · fldInn 생존 · 같은 awardsHistory 엔트리에 병합).
   * - 후보(리서치 후보 정량 기준 + 타이틀 홀더 예외): P=규정이닝 144 또는 10승/30세이브/30홀드 · C~RF=해당 포지션 수비 720이닝
   *   · DH=297타석 · 해당 시즌 타이틀 홀더는 자기 포지션(P=투수 전체) 후보 자동 등재.
   * - 선정 = [단순화: 미디어 투표 대신] 후보 중 시즌 WAR 최고 — 부문 순서 고정(P→…→DH)·중복 수상 배제(결정적).
   * @returns {{ [pos]: {playerId, name, pos, teamId, teamName, war} | null }}
   */
  function computeGoldenGlove(context) {
    if (!context || !Array.isArray(context.kboTeams)) return null;
    const entry = (context.awardsHistory || []).find((a) => a && a.year === context.currentYear) || null;
    const titleHolders = new Set();
    Object.values((entry && entry.titles) || {}).forEach((t) => { if (t) titleHolders.add(t.playerId); });
    // [수정·감사] 군 복무·외국인 재활·FA/방출 풀까지 후보 풀 통일(기존엔 로스터만)
    const rows = seasonAwardRows(context, true);
    const picked = new Set();
    const out = {};
    GG_POSITIONS.forEach((pos) => {
      let pool;
      if (pos === "P") {
        pool = rows.filter((x) => (x.p.type || "batter") === "pitcher" && ((x.rec.ip || 0) >= QUAL_IP || (x.rec.w || 0) >= 10 || (x.rec.sv || 0) >= 30 || (x.rec.hld || 0) >= 30));
        titleHolders.forEach((id) => {
          const x = rows.find((r) => r.p.id === id && (r.p.type || "batter") === "pitcher");
          if (x && !pool.includes(x)) pool.push(x);
        });
      } else if (pos === "DH") {
        pool = rows.filter((x) => (x.p.type || "batter") !== "pitcher" && x.p.pos === "DH" && (x.rec.pa || 0) >= GG_DH_PA);
        titleHolders.forEach((id) => {
          const x = rows.find((r) => r.p.id === id && (r.p.type || "batter") !== "pitcher" && r.p.pos === "DH");
          if (x && !pool.includes(x)) pool.push(x);
        });
      } else {
        pool = rows.filter((x) => (x.p.type || "batter") !== "pitcher" && x.rec.fldInn && (x.rec.fldInn[pos] || 0) >= GG_FIELD_INN);
        titleHolders.forEach((id) => {
          const x = rows.find((r) => r.p.id === id && (r.p.type || "batter") !== "pitcher" && r.p.pos === pos);
          if (x && !pool.includes(x)) pool.push(x);
        });
      }
      const best = pool.filter((x) => !picked.has(x.p.id)).sort((a, b) => b.war - a.war)[0] || null;
      if (best) picked.add(best.p.id);
      out[pos] = best
        ? {
            playerId: best.p.id,
            name: best.p.name,
            pos,
            teamId: best.team ? best.team.id : null,
            teamName: best.team ? best.team.name : "FA/방출",
            war: best.war
          }
        : null;
    });
    return out;
  }

  /**
   * KBO 수비상 산정 — "현장 투표 75% + 수비 기록 25%"의 결정적 재현. (T2 조각 3 — 발행 전용 · rng 0회 · 보상 0)
   * - 호출: finalize — computeGoldenGlove 직후 (같은 awardsHistory 엔트리에 병합).
   * - 부문 10: P·C·1B·2B·3B·SS·LF·CF·RF·UTIL. 후보 자격(리서치): P=48이닝 · C=72경기[프록시 648이닝] ·
   *   내외야=720이닝 · UTIL=총 540이닝+3개 포지션 각 50이닝.
   * - 점수 = 0.75 × 수비 능력치 [단순화: P는 control 프록시] + 0.25 × (이닝 ÷ 부문 후보 최다 이닝 × 100).
   *   동점 = 이닝 → playerId(결정적). 부문 순서 고정·중복 수상 배제.
   * @returns {{ [pos]: {playerId, name, pos, teamId, teamName, score, inn, def} | null }}
   */
  function computeDefenseAward(context) {
    if (!context || !Array.isArray(context.kboTeams)) return null;
    // [수정·감사] 후보 풀 통일(군 복무·외국인 재활·FA/방출 포함)
    const rows = seasonAwardRows(context, false);
    const picked = new Set();
    const out = {};
    KDA_POSITIONS.forEach((pos) => {
      let pool;
      if (pos === "P") {
        pool = rows
          .filter((x) => (x.p.type || "batter") === "pitcher" && (x.rec.ip || 0) >= KDA_P_IP)
          .map((x) => ({ p: x.p, team: x.team, inn: x.rec.ip || 0, def: (x.p.st && x.p.st.control) || 50 }));
      } else if (pos === "UTIL") {
        pool = rows
          .filter((x) => {
            if ((x.p.type || "batter") === "pitcher") return false;
            const vals = Object.values(x.rec.fldInn || {});
            return vals.reduce((s, v) => s + v, 0) >= KDA_UTIL_INN && vals.filter((v) => v >= 50).length >= 3;
          })
          .map((x) => ({ p: x.p, team: x.team, inn: Object.values(x.rec.fldInn || {}).reduce((s, v) => s + v, 0), def: (x.p.st && x.p.st.defense) || 50 }));
      } else if (pos === "C") {
        pool = rows
          .filter((x) => (x.p.type || "batter") !== "pitcher" && ((x.rec.fldInn && x.rec.fldInn.C) || 0) >= KDA_C_INN)
          .map((x) => ({ p: x.p, team: x.team, inn: x.rec.fldInn.C, def: (x.p.st && x.p.st.defense) || 50 }));
      } else {
        pool = rows
          .filter((x) => (x.p.type || "batter") !== "pitcher" && ((x.rec.fldInn && x.rec.fldInn[pos]) || 0) >= KDA_FIELD_INN)
          .map((x) => ({ p: x.p, team: x.team, inn: x.rec.fldInn[pos], def: (x.p.st && x.p.st.defense) || 50 }));
      }
      pool = pool.filter((x) => !picked.has(x.p.id));
      const maxInn = pool.reduce((m, x) => Math.max(m, x.inn), 0);
      pool.forEach((x) => {
        x.score = 0.75 * x.def + 0.25 * (maxInn > 0 ? (x.inn / maxInn) * 100 : 0);
      });
      const best = pool.slice().sort((a, b) => b.score - a.score || b.inn - a.inn || String(a.p.id).localeCompare(String(b.p.id)))[0] || null;
      if (best) picked.add(best.p.id);
      out[pos] = best
        ? {
            playerId: best.p.id,
            name: best.p.name,
            pos,
            teamId: best.team ? best.team.id : null,
            teamName: best.team ? best.team.name : "FA/방출",
            score: +best.score.toFixed(1),
            inn: best.inn,
            def: best.def
          }
        : null;
    });
    return out;
  }

  /**
   * 주간 마일스톤 감지 — 통산 합산이 **이번 주** 임계를 돌파한 선수만 발화한다. (발행 전용 — 시뮬 무관 · rng 0회)
   * - 호출 지점: gm-weekly-sim.js › advanceOneWeek 끝(주간 경기 시뮬 직후). 반환 notice 는 gm-setup 이 MILESTONE 이벤트로 발행.
   * - 돌파 판정: 통산(커리어+현재) ≥ 임계 AND (통산 − 이번 주 획득분) < 임계 — 주간 획득분은 박스스코어 합산
   *   (finalizeTeamBoxes 의 rec 누적과 동일 필드). 지나간 임계는 획득분이 있어도 발화하지 않는다(구세이브 대량 발화 방지).
   * - 중복 차단: milestoneHistory(캡 500)의 (playerId, key). 메아리는 주당 최대 1건 — 유저 구단 우선, 같은 조건이면 높은 임계 우선.
   * @param weeklyReport advanceOneWeek 의 kbo 리포트(matchResults 박스스코어 포함)
   * @returns {{ fired: entry[], notice: string|null }}
   */
  function checkMilestones(context, weeklyReport) {
    if (!context || !Array.isArray(context.kboTeams)) return { fired: [], notice: null };
    ensureLegacyState(context);
    const firedSet = new Set(context.milestoneHistory.map((e) => (e ? `${e.playerId}:${e.key}` : "")));

    // 이번 주 획득분 — 박스스코어 합산 (h·hr·sb / k·승·세이브)
    const gains = new Map();
    ((weeklyReport && weeklyReport.matchResults) || []).forEach((m) => {
      if (!m) return;
      [m.homeBoxScore, m.awayBoxScore].forEach((box) => {
        if (!Array.isArray(box)) return;
        box.forEach((b) => {
          if (!b || !b.playerId) return;
          const g = gains.get(b.playerId) || { h: 0, hr: 0, sb: 0, w: 0, sv: 0, k: 0 };
          if (b.role === "batter") {
            g.h += b.h || 0;
            g.hr += b.hr || 0;
            g.sb += b.sb || 0;
          } else if (b.role === "pitcher") {
            g.k += b.k || 0;
            if (b.decision === "W") g.w += 1;
            else if (b.decision === "SV") g.sv += 1;
          }
          gains.set(b.playerId, g);
        });
      });
    });

    const year = context.currentYear;
    const week = context.currentWeek;
    const fired = [];
    context.kboTeams.forEach((team) => {
      team.getAllPlayers().forEach((p) => {
        const gain = gains.get(p.id);
        if (!gain) return; // 이번 주 출전·기록 없음 → 돌파 불가
        const tot = careerTotals(p, { includeCurrent: true });
        const src = (p.type || "batter") === "pitcher" ? tot.pit : tot.bat;
        MILESTONE_CATALOG.forEach((spec) => {
          if (spec.type !== (p.type || "batter")) return;
          const key = `${p.id}:${spec.key}`;
          if (firedSet.has(key)) return;
          const cur = Number(src[spec.stat]) || 0;
          const g = Number(gain[spec.stat]) || 0;
          if (cur >= spec.n && cur - g < spec.n) {
            firedSet.add(key);
            fired.push({
              playerId: p.id, key: spec.key, stat: spec.stat, n: spec.n, label: spec.label,
              name: p.name, pos: p.pos, teamId: team.id, teamName: team.name, year, week, total: cur
            });
          }
        });
      });
    });
    if (!fired.length) return { fired, notice: null };

    fired.forEach((e) => context.milestoneHistory.push(e));
    if (context.milestoneHistory.length > MILESTONE_HISTORY_CAP) {
      context.milestoneHistory.splice(0, context.milestoneHistory.length - MILESTONE_HISTORY_CAP);
    }

    const userTeamId = context.userTeamId;
    const headline = fired
      .slice()
      .sort((a, b) => (a.teamId === userTeamId ? -1 : 0) - (b.teamId === userTeamId ? -1 : 0) || b.n - a.n)[0];
    const rest = fired.length > 1 ? ` 외 ${fired.length - 1}명` : "";
    const head = headline.teamId === userTeamId ? "우리 구단 " : `${headline.teamName} `;
    return { fired, notice: `[마일스톤] ${head}${headline.name}(${headline.pos}) — 통산 ${headline.n}${headline.label} 돌파${rest}` };
  }

  /**
   * 개명 이벤트 — 시즌 종료 시 확률 발화, 성(姓) 유지·이름만 재생성. (표시·발행 전용 — 시뮬 무관)
   * - 호출 지점: gm-spring-camp.js › finalizeOffseasonAndStartSeason — 시즌 전환·풀 재생성 뒤(연도 +1 전).
   *   이 시점 rec 는 리셋되어 "지난 시즌" 기록은 career[year=완료 연도](isKboRoster 전원 보유). 이탈자(은퇴·방출)는 로스터 밖이라 제외된다.
   * - 조건(리서치 스펙 §5.4 — 연속 저성적·부상 대신 [단순화]: 지난 시즌 WAR<0.5): ①내국인 ②26세+ ③지난 시즌 WAR<0.5 ④개명 이력 없음 → 각 5% · 리그 상한 3명.
   * - 새 이름: genKoreanName 음절 풀 재사용(성 유지 목적이라 이름부만 취함) · EXCLUDED_NAMES 회피 · 동일명 재시도(8회 후 포기).
   * - rng: finalize 의 options.rng (고정 시드 재현성).
   * @returns 발화 목록 [{ year, playerId, oldName, newName, pos, teamId, teamName }]
   */
  function maybeRenamePlayers(context, rng = Math.random) {
    const fired = [];
    if (!context || !Array.isArray(context.kboTeams)) return fired;
    ensureLegacyState(context);
    const year = context.currentYear;
    const excluded = KBO_GM && KBO_GM.EXCLUDED_NAMES instanceof Set ? KBO_GM.EXCLUDED_NAMES : null;
    context.kboTeams.forEach((team) => {
      team.getAllPlayers().forEach((p) => {
        if (fired.length >= RENAME_LIMIT) return;
        if (!p || p.renamedFrom || (p.nationality || "KOR") !== "KOR") return;
        if ((Number(p.age) || 0) < 26) return;
        let lastWar = 0;
        (p.career || []).forEach((c) => { if (c && c.year === year) lastWar = Number(c.war) || 0; });
        if (lastWar >= 0.5) return;
        if (rng() >= RENAME_CHANCE) return;
        const oldName = String(p.name || "");
        const baseName = oldName.replace(/[0-9]+$/, ""); // 초기 세팅의 같은 구단 동명이인 순번(김민준53)을 제거한 원이름
        const surname = splitKoreanName(baseName).surname;
        let newName = null;
        for (let i = 0; i < 8 && !newName; i++) {
          const gen = typeof KBO_GM.genKoreanName === "function" ? KBO_GM.genKoreanName(Number(p.age) || 26, rng) : null;
          if (!gen || gen.length < 2) break;
          const candidate = surname + splitKoreanName(gen).given;
          if (candidate.length >= 2 && candidate !== baseName && !(excluded && excluded.has(candidate))) newName = candidate;
        }
        if (!newName) return;
        p.renamedFrom = oldName;
        p.name = newName;
        const entry = { year, playerId: p.id, oldName, newName, pos: p.pos, teamId: team.id, teamName: team.name };
        context.renameHistory.push(entry);
        fired.push(entry);
      });
    });
    if (context.renameHistory.length > RENAME_HISTORY_CAP) {
      context.renameHistory.splice(0, context.renameHistory.length - RENAME_HISTORY_CAP);
    }
    return fired;
  }

  /**
   * 리그를 영구 이탈한 선수(은퇴·정리 방출)의 커리어 스냅샷을 보관한다 — "무음 소멸" 방지.
   * - 호출 지점: gm-spring-camp.js › finalizeOffseasonAndStartSeason, 시즌 전환 직후(팀 루프 뒤).
   *   전환 헬퍼가 career[]를 마감한 뒤이므로 최종 시즌이 포함된다. 이 시점 age 는 이미 +1된 값이라 -1 보정(퇴역 시즌 나이).
   * - 1군 실적(합산 PA/IP > 0) 보유 선수만 기록 — 무실적 정리 방출은 제외(캡 보호).
   * - 시뮬 무관: rng 0회, 값 읽기 + 아카이브 기록만.
   * @param departures [{ player, teamId, reason: "RETIRE"|"ROSTER_TRIM" }]
   * @param options.midSeason 시즌 중 즉시 호출(방출·캡 정리) — 현재 시즌 rec 를 실적 판정·스냅샷에 포함하고
   *   나이 보정(-1, 최종화 경로가 +1 이후 호출이라는 전제)을 끈다. [감사3] career 빈 1년차 외국인이
   *   실적(110이닝)이 있어도 아카이브에서 통째로 빠지던 문제(감사9 N1·N2) 수정.
   * @returns {{ total, archived, entries }} — entries 는 이번에 보관된 아카이브 항목
   */
  function archiveDepartures(context, departures, options = {}) {
    ensureLegacyState(context);
    const midSeason = Boolean(options.midSeason);
    const summary = { total: Array.isArray(departures) ? departures.length : 0, archived: 0, entries: [] };
    if (!Array.isArray(departures) || !departures.length) return summary;

    departures.forEach((d) => {
      const p = d && d.player;
      if (!p) return;
      const tot = careerTotals(p, { includeCurrent: midSeason });
      const hasRecord = tot.type === "pitcher" ? (tot.pit.ip || 0) > 0 : (tot.bat.pa || 0) > 0;
      if (!hasRecord) return;

      const team = typeof context.getTeam === "function" ? context.getTeam(d.teamId) : null;
      const entry = {
        id: p.id,
        name: p.name,
        pos: p.pos,
        type: p.type,
        nationality: p.nationality || "KOR",
        age: Math.max(0, (Number(p.age) || 0) - (midSeason ? 0 : 1)), // [감사3] 즉시 호출은 현재 나이 — 기존 -1은 최종화(+1) 경로 전제였다(감사9 N2)
        teamId: d.teamId || null,
        teamName: team ? team.name : null,
        // [수정] 지명 정보·평가 스냅샷 보존 — 리그를 떠난 뒤에도 드래프트 클래스 성적(gm-retro buildDraftClassSummary)에 남는다
        draftInfo: p.draftInfo ? { ...p.draftInfo } : null,
        trueOvr: typeof p.getTrueOvr === "function" ? p.getTrueOvr() : Number(p.ovr) || null,
        firstYear: tot.firstYear,
        lastYear: tot.lastYear,
        seasons: tot.seasonsCount,
        war: tot.war,
        legend: tot.war >= LEGEND_WAR,
        retiredYear: context.currentYear || null,
        reason: d.reason || "RETIRE",
        bat: tot.bat
          ? { g: tot.bat.g, pa: tot.bat.pa, ab: tot.bat.ab, h: tot.bat.h, hr: tot.bat.hr, rbi: tot.bat.rbi, sb: tot.bat.sb, avg: tot.bat.avg, ops: tot.bat.ops }
          : null,
        pit: tot.pit
          ? { g: tot.pit.g, ip: tot.pit.ip, w: tot.pit.w, l: tot.pit.l, sv: tot.pit.sv, k: tot.pit.k, era: tot.pit.era }
          : null,
        awards: awardsSummaryOf(context, p.id) // 수상 스냅샷 (awardsHistory 스캔 — 조각 4)
      };
      // [T2 조각 5] 레전드 은퇴 = 배번 영구결번 등록 (번호 보유 선수만 · 구단 내 번호 중복 가드)
      entry.retiredNumber = null;
      if (entry.legend && Number.isInteger(p.number) && team) {
        if (!Array.isArray(team.retiredNumbers)) team.retiredNumbers = [];
        if (!team.retiredNumbers.some((r) => r && r.number === p.number)) {
          team.retiredNumbers.push({ number: p.number, playerId: p.id, name: p.name, year: entry.retiredYear });
          entry.retiredNumber = p.number;
        }
      }
      context.retiredArchive.push(entry);
      context.retireHistory.push({
        year: entry.retiredYear,
        playerId: p.id,
        name: p.name,
        pos: p.pos,
        type: p.type,
        teamId: entry.teamId,
        seasons: entry.seasons,
        firstYear: entry.firstYear,
        lastYear: entry.lastYear,
        war: entry.war,
        legend: entry.legend,
        reason: entry.reason
      });
      summary.archived += 1;
      summary.entries.push(entry);
    });

    // 캡 — 최근성 우선, 레전드 예외 보존
    while (context.retiredArchive.length > RETIRED_ARCHIVE_CAP) {
      const idx = context.retiredArchive.findIndex((e) => !e.legend);
      context.retiredArchive.splice(idx === -1 ? 0 : idx, 1);
    }
    if (context.retireHistory.length > RETIRE_HISTORY_CAP) {
      context.retireHistory.splice(0, context.retireHistory.length - RETIRE_HISTORY_CAP);
    }
    return summary;
  }

  /**
   * 은퇴 소식 1줄 — 메아리/알림함용. 화면은 선별: 유저 구단 레전드 > 유저 구단 > 리그 레전드 > 리그 최고 (WAR 기준).
   * 헤드라인은 경력자(3시즌+ 또는 27세+) 우선 — 19세 미정착 방출이 얼굴이 되지 않게. 없으면 전체로 폴백.
   * 자연 은퇴(RETIRE)는 [은퇴], 미정착·정리 방출은 [방출] 문구.
   * @returns string|null — 보관된 선수가 없으면 null(조용한 주)
   */
  function buildRetirementNotice(context, summary) {
    if (!summary || !summary.archived || !summary.entries.length) return null;
    const userTeamId = context && context.userTeamId;
    const entries = summary.entries;
    const established = (e) => e.seasons >= 3 || e.age >= 27;
    const pool = (arr) => {
      const est = arr.filter(established);
      return est.length ? est : arr;
    };
    const pickMax = (arr) => arr.slice().sort((a, b) => b.war - a.war)[0];
    const userEntries = entries.filter((e) => e.teamId === userTeamId);
    const headline =
      pickMax(pool(userEntries.filter((e) => e.legend))) ||
      pickMax(pool(userEntries)) ||
      pickMax(pool(entries.filter((e) => e.legend))) ||
      pickMax(pool(entries));
    const isOwn = Boolean(headline) && headline.teamId === userTeamId;
    const desc = `${headline.name}(${headline.pos}·${headline.age}세)`;
    const rest = entries.length > 1 ? ` 외 ${entries.length - 1}명` : "";
    if (headline.reason !== "RETIRE") {
      return `[방출] ${isOwn ? "우리 구단 " : ""}${desc} — ${headline.seasons}시즌${rest}`;
    }
    const retiredNum = headline.retiredNumber ? ` · 영구결번 ${headline.retiredNumber}번` : "";
    return `[은퇴] ${isOwn ? "우리 구단 " : ""}${headline.legend ? "레전드 " : ""}${desc} — ${headline.seasons}시즌 통산 ${headline.war.toFixed(1)}WAR${retiredNum}${rest}`;
  }

  /**
   * 통산 기록실 데이터 — 현역(careerTotals 실시간) + 은퇴 아카이브(저장 스냅샷) 통합. (표시 전용 — 시뮬 무관)
   * 기록실 서브탭 '통산 기록'의 단일 데이터 출처. 정렬·표시는 UI가 담당한다.
   * @returns {{ bat: rows[], pit: rows[], retired: rows[] }}
   *   bat/pit rows: { id, name, pos, teamId, teamName, live, war, seasons, g, ...요약 스탯 }
   *   retired rows: { name, pos, teamName, firstYear, lastYear, seasons, war, legend, retiredYear, reason }
   */
  function collectCareerRows(context) {
    const bat = [];
    const pit = [];
    const teams = context && Array.isArray(context.kboTeams) ? context.kboTeams : [];
    teams.forEach((t) => {
      // [수정] 통산 기록 포함 범위에 군 복무(상무) 선수도 — 복무 18개월간 기록실에서 통째로 사라지던 3중 소멸 중 1곳
      [...t.getAllPlayers(), ...(t.militaryList || [])].forEach((p) => {
        const tot = careerTotals(p, { includeCurrent: true });
        if (tot.type === "pitcher") {
          if ((tot.pit.ip || 0) <= 0) return;
          pit.push({
            id: p.id, name: p.name, pos: p.pos, teamId: p.teamId || t.id, teamName: t.name, live: true,
            war: tot.war, seasons: tot.seasonsCount,
            g: tot.pit.g, ip: tot.pit.ip, w: tot.pit.w, l: tot.pit.l, sv: tot.pit.sv, k: tot.pit.k, era: tot.pit.era
          });
        } else {
          if ((tot.bat.pa || 0) <= 0) return;
          bat.push({
            id: p.id, name: p.name, pos: p.pos, teamId: p.teamId || t.id, teamName: t.name, live: true,
            war: tot.war, seasons: tot.seasonsCount,
            g: tot.bat.g, h: tot.bat.h, hr: tot.bat.hr, rbi: tot.bat.rbi, avg: tot.bat.avg, ops: tot.bat.ops
          });
        }
      });
    });
    const archive = context && Array.isArray(context.retiredArchive) ? context.retiredArchive : [];
    const retired = [];
    archive.forEach((e) => {
      retired.push({
        name: e.name, pos: e.pos, teamName: e.teamName, firstYear: e.firstYear, lastYear: e.lastYear,
        seasons: e.seasons, war: e.war, legend: e.legend, retiredYear: e.retiredYear, reason: e.reason,
        retiredNumber: e.retiredNumber || null,
        awards: Array.isArray(e.awards) ? e.awards.length : 0
      });
      if (e.type === "pitcher") {
        if (!e.pit) return;
        pit.push({
          id: e.id, name: e.name, pos: e.pos, teamId: null, teamName: e.teamName, live: false,
          war: e.war, seasons: e.seasons,
          g: e.pit.g, ip: e.pit.ip, w: e.pit.w, l: e.pit.l, sv: e.pit.sv, k: e.pit.k, era: e.pit.era
        });
      } else {
        if (!e.bat) return;
        bat.push({
          id: e.id, name: e.name, pos: e.pos, teamId: null, teamName: e.teamName, live: false,
          war: e.war, seasons: e.seasons,
          g: e.bat.g, h: e.bat.h, hr: e.bat.hr, rbi: e.bat.rbi, avg: e.bat.avg, ops: e.bat.ops
        });
      }
    });
    return { bat, pit, retired };
  }

  return {
    careerTotals,
    ensureLegacyState,
    archiveDepartures,
    buildRetirementNotice,
    collectCareerRows,
    computeSeasonAwards,
    computeGoldenGlove,
    GG_POSITIONS,
    computeDefenseAward,
    KDA_POSITIONS,
    buildAwardsNotice,
    awardsSummaryOf,
    AWARD_TITLES,
    checkMilestones,
    MILESTONE_CATALOG,
    maybeRenamePlayers
  };
});
