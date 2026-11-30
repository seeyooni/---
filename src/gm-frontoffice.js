/**
 * KBO 단장 모드 (v1.0) — 프런트오피스 정보 모듈 (KBO_GM.FrontOffice)
 * 단장실 화면에 필요한 '판단용 정보'를 한곳에서 만든다.
 *   - 일정·마감 캘린더: 앞으로 N일 안의 마감·행사 (드래프트, 청소년 대표 직관, FA 우선협상 종료, 스토브리그 마감,
 *     포스팅 기간, 경쟁균형세 심사, 포스트시즌, 시즌 회고 리포트, 2차 드래프트)
 *   - 정보 유형 분류: 확정(FACT) · 추정(ESTIMATE) · 의견(OPINION) · 결정 필요(ACTION)
 */

(function (root, factory) {
  const foModule = factory(root.KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM));
  if (typeof globalThis !== "undefined") {
    globalThis.KBO_GM = Object.assign(globalThis.KBO_GM || {}, { FrontOffice: foModule });
  }
  if (typeof window !== "undefined") {
    window.KBO_GM = Object.assign(window.KBO_GM || {}, { FrontOffice: foModule });
  }
  if (typeof module === "object" && module.exports) {
    module.exports = foModule;
  }
})(typeof globalThis !== "undefined" ? globalThis : typeof self !== "undefined" ? self : this, function (KBO_GM) {
  "use strict";

  // [복잡도·감사6] INFO_TYPES(정보 유형 분류) 삭제 — src 소비처 0(정의+export뿐 실측)

  function gm() {
    return KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM) || {};
  }

  const dayDiff = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 86400000);

  /**
   * 앞으로 horizonDays 일 안의 일정·마감
   * 반환: [{ date, dDay, title, detail, kind: 'DEADLINE'|'WINDOW'|'EVENT', tab, subTab, urgent }]
   */
  function getUpcomingCalendar(context, horizonDays = 60) {
    if (!context) return [];
    const g = gm();
    const today = context.currentDate;
    const y = context.currentYear;
    const items = [];
    // [T3 조각 11] f5(프런트 심화 섹션 번호) 파라미터 제거 — 프런트 심화 패널 해체(조각 6)로 미사용
    const add = (date, title, detail, kind, tab, subTab) => {
      const d = dayDiff(date, today);
      if (d < 0 || d > horizonDays) return;
      items.push({ date, dDay: d, title, detail, kind, tab, subTab, urgent: d <= 7 });
    };
    // 올해와 내년 날짜 모두 검사 (연말 → 연초 마감)
    [y, y + 1].forEach((yr) => {
      const off = g.Offseason;
      add(`${yr}-03-22`, "정규시즌 개막", "144경기 페넌트레이스 시작", "EVENT", "pennant");
      // [요청] 올스타 브레이크 — 전반기 종료 휴식(7/16) · 올스타전(7/17) · 후반기 개시(7/20, 엔트리 확대 규칙과 동일 기준일)
      add(`${yr}-07-16`, "올스타 브레이크 개막", "전반기 종료 — 리그 휴식 · 선수 피로 회복", "EVENT", "pennant", "schedule");
      add(`${yr}-07-17`, "KBO 올스타전", "드림 올스타 vs 나눔 올스타", "EVENT", "pennant", "schedule");
      add(`${yr}-07-20`, "후반기 개시", "시즌 재개 · 1군 엔트리 확대(등록 30 · 출전 28명)", "EVENT", "pennant", "schedule");
      // [수정] 신인 드래프트는 9월 23일 당일 개최 — 잘못된 '9/30 마감' 항목을 제거하고 9/23 단일 마감으로 정정.
      add(`${yr}-09-23`, "신인 드래프트 마감", "9월 23일 당일 1~3R 직접 지명 · 4R부터 스카우트팀 위임 · 미지명 시 마무리", "DEADLINE", "offseason", "draft");
      add(`${yr}-10-10`, "포스트시즌 개막", "와일드카드 → 준PO → PO → 한국시리즈", "EVENT", "pennant", "rank");
      add(`${yr}-11-04`, "시즌 회고 리포트 도착", "결정 순효과·운·트레이드 장부·드래프트 성과", "EVENT", "records");
      if (g.Extensions && g.Extensions.isBiennialDraftYear && g.Extensions.isBiennialDraftYear(yr)) {
        add(`${yr}-11-05`, "2차 드래프트", "35인 보호명단 외 지명 (11/14 마감)", "WINDOW", "offseason", "draft2");
      }
      // [요청·규정] FA 시즌 캘린더 — 11/1 스토브리그 개시(한국시리즈 종료) · 11/5 공시 · 11/6 협상 개시
      add(`${yr}-11-01`, "스토브리그 개시 · FA 시즌 오픈", "한국시리즈 종료 — FA 시장 준비 기간", "EVENT", "offseason", "fa");
      add(`${yr}-11-05`, "FA 공시", "자격 취득 선수 전원 명단 공표 · 시즌 정산(연봉 재계약·FA 연차)", "DEADLINE", "offseason", "fa");
      add(`${yr}-11-06`, "FA 협상 개시", "원소속구단 우선협상(공시 후 7일) — 이후 전 구단 자유협상", "WINDOW", "offseason", "fa");
      add(`${yr}-11-01`, "MLB 포스팅 기간 시작", "12/5까지 · OVR 90+ 또는 능력치 95+ · 7시즌+", "WINDOW", "offseason", "posting");
      if (!(off && off.isStoveStepDone && off.isStoveStepDone(context, "salary", yr + 1))) {
        add(`${yr}-12-01`, "연봉 재계약 마감 (폴백 자동 처리)", "직접 처리하지 않으면 '적정 협상'으로 자동 체결", "DEADLINE", "offseason", "salary");
      }
      add(`${yr}-12-10`, "예산 상한 심사 · 상무 정기 입대", "상한 초과 시 제재금 · 3회 연속 초과 시 1R 지명권 하락", "DEADLINE", "offseason", "nonfa"); // [복잡도 1차] 구용어 통일
      add(`${yr}-01-15`, "FA 시장 마감", "미계약 FA는 AI 구단 입찰로 정리", "DEADLINE", "offseason", "fa");
      if (!(off && off.isStoveStepDone && off.isStoveStepDone(context, "salary", yr))) {
        add(`${yr}-01-31`, "연봉 재계약 마감", "직접 처리하지 않으면 '적정 협상'으로 자동 체결", "DEADLINE", "offseason", "salary");
      }
      if (!(off && off.isStoveStepDone && off.isStoveStepDone(context, "foreign", yr))) {
        add(`${yr}-01-31`, "외국인 계약 마감", "재계약·신규 영입을 하지 않으면 자동 처리", "DEADLINE", "offseason", "foreign");
      }
    });

    // FA 원소속 우선협상 종료
    if (context.faMarketPhase === "PRIORITY" && context.faPriorityEndsDate) {
      add(context.faPriorityEndsDate, "FA 우선협상 종료", "타 구단 FA 공개 · 전 구단 자유협상 시작", "DEADLINE", "offseason", "fa");
    }

    // 청소년 국가대표 직관
    if (g.Draft && typeof g.Draft.getYouthViewingEvents === "function") {
      g.Draft.getYouthViewingEvents(context).forEach((ev) => {
        if (ev.status === "UPCOMING" || ev.status === "OPEN") {
          add(ev.date, `${ev.name}`, ev.status === "OPEN" ? `지금 직관 가능 (남은 ${ev.remaining}회)` : `행사 10일 전부터 직관 가능`, "EVENT", "offseason", "draft");
        }
      });
    }

    return items.sort((a, b) => a.dDay - b.dDay || a.title.localeCompare(b.title));
  }

  /**
   * 스토브리그 단계: 연봉 재계약 → FA 우선협상 → FA 자유협상 → 외국인 계약 → 스프링캠프
   * 반환: [{ key, label, start, end, status: 'DONE'|'OPEN'|'UPCOMING'|'CLOSED', dDay, target }]
   *   시즌 중(3/22~9/30)에는 다가오는 겨울 기준으로 '예정'을 보여준다.
   */
  function getStovePhases(context) {
    if (!context) return [];
    const g = gm();
    const off = g.Offseason;
    const today = context.currentDate;
    const y = context.currentYear;
    const month = Number(String(today).slice(5, 7));
    const inSeason = (month > 3 && month < 10) || (month === 3 && String(today).slice(8) >= "22");
    const K = inSeason ? y + 1 : off && typeof off.getStoveSeasonKey === "function" ? off.getStoveSeasonKey(context) : month >= 10 ? y + 1 : y;
    const prevY = K - 1;
    // [요청] 첫 스토브 여부 — firstPlayedSeason(2024-11-01 시작이면 2025)까지가 첫 스토브. 구세이브는 startYear 폴백.
    const firstYear = K <= ((context && (context.firstPlayedSeason || context.startYear)) || 2025);
    const done = (step) => Boolean(off && typeof off.isStoveStepDone === "function" && off.isStoveStepDone(context, step, K));
    const declaredThisCycle = done("declared");
    const priorityEnd = declaredThisCycle && context.faPriorityEndsDate ? context.faPriorityEndsDate : `${prevY}-11-13`;
    const faOpenNow = declaredThisCycle && context.faMarketPhase && context.faMarketPhase !== "PRIORITY";
    const phases = [
      // [요청·규정] FA 시즌 캘린더: 11/5 시즌 정산·공시 → 11/6 우선협상 개시(7일) → 이후 자유협상(1/15 마감)
      { key: "salary", label: "시즌 정산 · 연봉 재계약", start: `${prevY}-11-05`, end: firstYear ? `${K}-01-31` : `${prevY}-12-01`, isDone: done("salary"), target: { tab: "offseason", sub: "salary" } },
      { key: "faPriority", label: "FA 원소속 우선협상", start: `${prevY}-11-06`, end: priorityEnd, isDone: faOpenNow, target: { tab: "offseason", sub: "fa" } },
      { key: "faOpen", label: "FA 자유협상", start: priorityEnd, end: `${K}-01-15`, isDone: false, target: { tab: "offseason", sub: "fa" } },
      { key: "foreign", label: "외국인 · 아시아쿼터 계약", start: `${prevY}-11-05`, end: `${K}-01-31`, isDone: done("foreign"), target: { tab: "offseason", sub: "foreign" } },
      { key: "foreignIntent", label: "외국인 재계약 의사 통보(11/25 마감)", start: `${prevY}-11-20`, end: `${prevY}-11-25`, isDone: done("foreign"), target: { tab: "offseason", sub: "foreign" } },
      { key: "camp", label: "코치진 · 스프링캠프", start: `${K}-02-01`, end: `${K}-03-21`, isDone: false, target: { tab: "offseason", sub: "camp" } }
    ];
    return phases.map((ph) => {
      let status;
      if (ph.isDone) status = "DONE";
      else if (today < ph.start) status = "UPCOMING";
      else if (today <= ph.end) status = "OPEN";
      else status = "CLOSED";
      const dDay = status === "UPCOMING" ? dayDiff(ph.start, today) : status === "OPEN" ? dayDiff(ph.end, today) : null;
      return { key: ph.key, label: ph.label, start: ph.start, end: ph.end, status, dDay, target: ph.target };
    });
  }

  /* ───────────────────────────────────────────────────────────────
   * §3-16 스토브리그 다이내믹스 (2026-10-27 사용자 승인 C안 — A: 루머 발행)
   *   "서사는 상태에서 생성": 새 시뮬 없이 기존 상태(AI 목표·니즈·매물, FA 풀)를 루머로 발행한다.
   *   가드레일: ①밸런스 불변(리드 전용) ②결정 생성 0 ③표면은 기존 화면(뉴스·메아리·동향 패널) ④함수 제거 = 완전 롤백.
   * ─────────────────────────────────────────────────────────────── */
  const NEED_LABEL = { C: "포수", IF: "내야진", OF: "외야진", DH: "지명타자", SP: "선발진", BP: "불펜" };

  function isStovePeriod(dateStr) {
    const m = Number(String(dateStr || "").slice(5, 7));
    return m === 11 || m === 12 || m === 1;
  }

  /** 스토브리그 루머 — 결정적 생성(같은 상태 = 같은 루머). limit 기본 4.
      선별 규칙: ⑤반응형 AI 카운터(우선 노출) ①복수 구단 FA 경쟁 ②구단 동향(윈나우/리빌딩) ③단일 구단 FA ④니즈 기반 겨울 리스트(폴백).
      단일 구단 줄은 그 구단이 아직 안 쓰였을 때만 — 같은 구단 반복 방지. 스토브 기간이면 최소 1줄(폴백 덕분). */
  /* ── [요청] KBO 올스타전 — 전반기 종료(7월 중순) 드림 vs 나눔.
     선발: 리그 전 구단(부상자 제외) 포지션 그룹별 상위(C2·IF8·OF6·P6 = 22인) → WAR 순 교차 배정.
     결과·MVP 는 연도 시드 결정론(seededRoll) — rng 스트림·밸런스 무관(표시·기록 전용). ── */
  function buildAllStarGame(context) {
    if (!context || !Array.isArray(context.kboTeams)) return null;
    const year = Number(context.currentYear) || 2025;
    const roll = (k) => seededRoll(`${year}:allstar:${k}`);
    const pool = [];
    context.kboTeams.forEach((t) => {
      (typeof t.getAllPlayers === "function" ? t.getAllPlayers() : []).forEach((p) => {
        if (p.injury && p.injury.active) return;
        pool.push({ p, team: t, war: (typeof p.getWar === "function" ? Number(p.getWar()) : 0) || 0, ovr: p.getTrueOvr() });
      });
    });
    if (pool.length < 22) return null;
    const grp = (p) => (p.type === "pitcher" ? "P" : p.pos === "C" ? "C" : ["1B", "2B", "3B", "SS", "DH"].includes(p.pos) ? "IF" : "OF");
    const need = { C: 2, IF: 8, OF: 6, P: 6 };
    const picked = [];
    Object.keys(need).forEach((g) => {
      pool
        .filter((x) => grp(x.p) === g)
        .sort((a, b) => b.war - a.war || b.ovr - a.ovr || String(a.p.id).localeCompare(String(b.p.id)))
        .slice(0, need[g])
        .forEach((x) => picked.push(x));
    });
    picked.sort((a, b) => b.war - a.war || b.ovr - a.ovr || String(a.p.id).localeCompare(String(b.p.id)));
    const dream = picked.filter((_, i) => i % 2 === 0);
    const nanum = picked.filter((_, i) => i % 2 === 1);
    const avgOvr = (arr) => (arr.length ? arr.reduce((s, x) => s + x.ovr, 0) / arr.length : 70);
    const gap = (avgOvr(dream) - avgOvr(nanum)) * 0.35;
    let ds = Math.max(0, Math.round(5 + gap + (roll("ds") * 6 - 3)));
    let ns = Math.max(0, Math.round(5 - gap + (roll("ns") * 6 - 3)));
    if (ds === ns) (roll("tb") < 0.5 ? (ds += 1) : (ns += 1));
    const winnerArr = ds > ns ? dream : nanum;
    const mvp =
      winnerArr
        .slice()
        .sort((a, b) => b.war - a.war || b.ovr - a.ovr || String(a.p.id).localeCompare(String(b.p.id)))[0] || null;
    const mySelections = picked
      .filter((x) => x.team.id === context.userTeamId)
      .map((x) => ({ name: x.p.name, pos: x.p.pos, side: dream.indexOf(x) >= 0 ? "드림" : "나눔" }));
    return {
      year,
      dreamScore: ds,
      nanumScore: ns,
      winner: ds > ns ? "드림" : "나눔",
      mvp: mvp ? { name: mvp.p.name, pos: mvp.p.pos, teamName: mvp.team.name, war: Math.round(mvp.war * 10) / 10 } : null,
      mySelections,
      squadSize: picked.length
    };
  }

  function buildStoveRumors(context, options = {}) {
    if (!context || !isStovePeriod(context.currentDate)) return [];
    const g = gm();
    const AIGM = g.AIGM;
    if (!AIGM || typeof AIGM.teamNeeds !== "function" || typeof AIGM.groupOfPos !== "function") return [];
    const limit = options.limit || 4;
    const aiTeams = (context.kboTeams || []).filter((t) => t && t.id !== context.userTeamId);
    const needsOf = new Map(aiTeams.map((t) => [t.id, AIGM.teamNeeds(t) || []]));
    const candidates = [];

    // 1) FA 영입전 관심 — 니즈 매칭 구단 수 (요구액 상위 8명까지 검사 — 선별)
    const faPool = Array.isArray(context.faPool) ? context.faPool : [];
    faPool
      .map((p) => ({ p, demand: (p.faProfile && p.faProfile.demandTotal) || 0 }))
      .sort((a, b) => b.demand - a.demand)
      .slice(0, 8)
      .forEach(({ p }) => {
        const group = AIGM.groupOfPos(p.pos, p.type);
        const interested = aiTeams.filter((t) => needsOf.get(t.id).includes(group));
        if (interested.length >= 2) {
          // 어떤 구단인지 바로 알 수 있게 구단명을 앞세운다
          const names = interested.map((t) => t.name).join("·");
          candidates.push({
            text: `${names} ${interested.length}개 구단이 FA ${p.name}(${p.pos}) 영입전에 참전할 전망입니다`,
            teamIds: interested.map((t) => t.id),
            weight: 4 + interested.length,
            target: { tab: "offseason", sub: "fa" }
          });
        } else if (interested.length === 1) {
          candidates.push({
            text: `${interested[0].name}가 FA ${p.name}(${p.pos}) 영입에 관심을 보이고 있습니다`,
            teamIds: [interested[0].id],
            weight: 2.6,
            target: { tab: "offseason", sub: "fa" }
          });
        }
      });

    // 2) 구단 동향 — AI 목표(윈나우 보강 / 리빌딩 매물)
    aiTeams.forEach((t) => {
      const obj = t.aiGmObjective;
      const needs = needsOf.get(t.id);
      if (obj === "WIN_NOW" && needs.length) {
        candidates.push({
          text: `${t.name}, ${NEED_LABEL[needs[0]] || needs[0]} 보강 의지를 보이고 있습니다`,
          teamIds: [t.id],
          weight: 3,
          target: { tab: "offseason", sub: "trade" }
        });
      } else if (obj === "REBUILD" && typeof AIGM.sellList === "function") {
        const sells = AIGM.sellList(t);
        if (sells.length) {
          candidates.push({
            text: `${t.name}, 베테랑 ${sells[0].name}(${sells[0].pos})를 매물로 검토 중이라는 소문입니다`,
            teamIds: [t.id],
            weight: 2.8,
            target: { tab: "offseason", sub: "trade" }
          });
        }
      }
      // 4) 폴백 — 니즈는 항상 존재한다: 겨울 보강 리스트 (낮은 가중치, 스토브 기간 최소 1줄 보장)
      if (needs.length) {
        candidates.push({
          text: `${t.name}, ${NEED_LABEL[needs[0]] || needs[0]} 보강을 위해 겨울 리스트를 추리고 있습니다`,
          teamIds: [t.id],
          weight: 1.5,
          target: { tab: "offseason", sub: "fa" }
        });
      }
    });

    // 5) §구 트랙 B R1 — 유저 영입/방출에 자극받은 구단의 반응(상태에서 생성, 새 시뮬 없음)
    const reactions = typeof AIGM.activeReactions === "function" ? AIGM.activeReactions(context) : [];
    const userTeamName = context.getUserTeam ? (context.getUserTeam() || {}).name : null;
    if (reactions.length && userTeamName) {
      reactions.forEach((r) => {
        const t = aiTeams.find((x) => x.id === r.teamId);
        if (!t) return;
        const label = NEED_LABEL[r.pos] || r.pos;
        // R2-A(2026-10-29): 비대칭 보강 슬롯(origin=X)은 유저 강화 그룹과 자기 니즈가 다른 팀 — 자기 니즈 기준 문구로 분기
        const originLabel = r.origin ? NEED_LABEL[r.origin] || r.origin : null;
        // priority: 그 외 후보(FA 경쟁 등)가 이 구단 id를 선점해도 반응 줄은 노출(가드레일 ③ 텔레그래핑)
        candidates.push({
          text:
            r.kind === "WATCH"
              ? `${t.name}, ${userTeamName}의 전력 공백을 겨냥해 매물 시장을 살피고 있습니다`
              : originLabel
                ? `${t.name}, ${userTeamName}의 ${originLabel} 보강에 자극받아 자기 ${label} 보강 카드를 물색 중입니다`
                : `${t.name}, ${userTeamName}의 ${label} 보강에 자극받아 대응 카드를 물색 중입니다`,
          teamIds: [t.id],
          weight: 3.2,
          priority: true,
          target: r.kind === "WATCH" ? { tab: "offseason", sub: "trade" } : { tab: "offseason", sub: "fa" }
        });
      });
    }

    // 선별: 반응(priority) 먼저 → 가중치 desc(동률 텍스트순) → 단일 구단 줄은 그 구단 첫 등장만
    const picked = [];
    const usedTeams = new Set();
    candidates
      .sort((a, b) => (b.priority ? 1 : 0) - (a.priority ? 1 : 0) || b.weight - a.weight || a.text.localeCompare(b.text))
      .forEach((r) => {
        if (r.teamIds.length === 1 && usedTeams.has(r.teamIds[0])) return;
        r.teamIds.forEach((id) => usedTeams.add(id));
        picked.push(r);
      });
    return picked.slice(0, limit);
  }

  /** [수정] 스토브 루머 발행 주기 키 — 비시즌엔 currentWeek 가 고정(25/1)이라 '월 내 주차'로 회전한다 (예: 2026-12-W2) */
  function stoveRumorWeekKey(context) {
    const d = String((context && context.currentDate) || "");
    if (d.length >= 10) {
      const weekOfMonth = Math.floor((Number(d.slice(8, 10)) - 1) / 7);
      return `${d.slice(0, 7)}-W${weekOfMonth}`;
    }
    return `${(context && context.currentYear) || ""}-W${(context && context.currentWeek) || 1}`;
  }

  /** 주간 메아리용 — 결정적 회전(같은 주기 = 같은 루머, 주기가 바뀌면 다음 루머). 비시즌 week 고정 문제 해소 */
  function pickStoveRumorForWeek(context) {
    const pool = buildStoveRumors(context, { limit: 12 });
    if (!pool.length) return null;
    const key = stoveRumorWeekKey(context);
    let h = 5381;
    for (let i = 0; i < key.length; i++) h = ((h * 33) ^ key.charCodeAt(i)) >>> 0;
    return pool[h % pool.length];
  }

  /* ───────────────────────────────────────────────────────────────
   * 단장실 정리: '한 번 처리하면 끝나는 일' vs '계속 지켜볼 지표' vs '비서 추천'
   *   - 한 번 처리하면 끝: 마감이 있는 결정 (드래프트, 스토브리그 계약, 6주 대체 외인, 시기별 보호명단)
   *   - 계속 지켜볼 지표: 상태가 계속 바뀌는 것 (엔트리·부상, 예산, 신임도, 경쟁균형세, 2군 육성, 스카우트 배정, 사기)
   *   - 비서 추천: 지표에서 나온 제안 + 시기별 조언. 보류(14일)할 수 있고, 오래 떠 있던 추천은 뒤로 밀려 다른 추천이 올라온다
   * ─────────────────────────────────────────────────────────────── */
  const ONE_OFF_TASKS = new Set(["DRAFT_WEEK", "STOVE_LEAGUE_RENEWAL_FA", "FOREIGN_6WK_ACTION", "PROTECTION_LIST_SUBMIT", "AI_TRADE_OFFER", "APPOINT_HEADS"]);
  const SNOOZE_DAYS = 14;

  function addDays(dateStr, n) {
    const d = new Date(Date.parse(dateStr) + n * 86400000);
    return d.toISOString().slice(0, 10);
  }

  function ensureFOState(context) {
    if (!context.foState || typeof context.foState !== "object") context.foState = { snoozed: {}, firstSeen: {} };
    if (!context.foState.snoozed) context.foState.snoozed = {};
    if (!context.foState.firstSeen) context.foState.firstSeen = {};
    return context.foState;
  }

  function isSnoozed(context, id) {
    const st = ensureFOState(context);
    const until = st.snoozed[id];
    return Boolean(until && String(context.currentDate) < until);
  }

  /** 추천·지표를 SNOOZE_DAYS 동안 숨긴다 */
  function snooze(context, id, days = SNOOZE_DAYS) {
    const st = ensureFOState(context);
    st.snoozed[id] = addDays(context.currentDate, days);
    return st.snoozed[id];
  }

  // 계속 지켜볼 지표 (상태: ok · warn · bad)
  function buildWatchlist(context) {
    const g = gm();
    const team = context.getUserTeam();
    if (!team) return [];
    const items = [];
    const push = (id, label, value, status, note, target) => items.push({ id, label, value, status, note, target });
    const eok = (m) => `${(m / 10000).toFixed(1)}억`;

    const inj1 = team.roster1G.filter((p) => p.injury && p.injury.active).length;
    const r1 = team.roster1G.length;
    const entryLim = (team.entryLimits && team.entryLimits.register) || 29; // 시기별 29/30/34
    push("WATCH_ENTRY", "1군 엔트리 · 부상", `${r1}/${entryLim}명 · 부상 ${inj1}명`, r1 < entryLim || inj1 >= 3 ? "bad" : inj1 > 0 ? "warn" : "ok",
      inj1 ? "부상자가 있으면 2군 선수를 1군으로 승격시켜 빈자리를 메우세요." : "정상 가동 중", { tab: "roster", sub: "1GUN" });

    const room = team.budget - team.getTotalPayroll();
    push("WATCH_BUDGET", "여유 예산", room < 0 ? `−${eok(-room)}` : eok(room), room < 0 ? "bad" : room < 125000 ? "warn" : "ok",
      room < 0 ? "적자 상태로 주간 정산을 맞으면 구단주 신임이 떨어집니다." : "FA 계약금·시설 투자·현금 트레이드에 쓸 수 있는 돈", { tab: "pennant" });

    const trust = Math.round(team.ownerTrust ?? 80);
    push("WATCH_OWNER", "구단주 신임", `${trust}`, trust < 40 ? "bad" : trust < 55 ? "warn" : "ok", trust < 55 ? "계약 만료 때 재계약이 위험해집니다." : "안정", { tab: "pennant" });

    const ext = g.Extensions;
    if (ext && typeof ext.getTop40DomesticPayroll === "function" && typeof ext.getSalaryCapLimit === "function") {
      const top40 = ext.getTop40DomesticPayroll(team, context);
      const cap = ext.getSalaryCapLimit(context);
      const pct = cap > 0 ? Math.round((top40 / cap) * 100) : 0;
      push("WATCH_CAP", "예산 상한 대비", `${pct}%`, pct > 100 ? "bad" : pct >= 92 ? "warn" : "ok",
        pct > 100 ? "12월 10일 심사에서 제재금이 나옵니다." : `상한 ${eok(cap)}`, { tab: "offseason", sub: "nonfa" });
    }

    const futures = [...(team.roster2G || []), ...(team.rosterDev || [])];
    const unassigned = futures.filter((p) => !p.trainingFocus).length;
    push("WATCH_FUTURES", "2군 육성 과제 미지정", `${unassigned}/${futures.length}명`, unassigned > futures.length * 0.5 ? "warn" : "ok",
      "과제를 정하면 2군 성장 속도가 빨라집니다.", { tab: "facilities" });

    const morale = ext && typeof ext.getMoraleIssuePlayers === "function" ? ext.getMoraleIssuePlayers(team) : [];
    push("WATCH_MORALE", "사기 저하 · 트레이드 요구", `${morale.length}명`, morale.length >= 3 ? "bad" : morale.length > 0 ? "warn" : "ok",
      morale.length ? `${morale[0].name} 사기 ${morale[0].morale}` : "문제 없음", { tab: "manager" });

    const disp = context.scoutDispatch || {};
    const alloc = disp.allocation || {};
    // [복잡도·감사6] 배정합·폴백 정원 단일 출처(scoutAllocTotal·getScoutDispatchCap) — 기존 4 하드코딩은
    //  시설 Lv1 정원 3과 어긋났다
    const used = KBO_GM.scoutAllocTotal(alloc);
    const max = disp.maxScouts || (ext && typeof ext.getScoutDispatchCap === "function" ? ext.getScoutDispatchCap(context) : 3);
    push("WATCH_SCOUT", "아마추어 스카우트 배정", `${used}/${max}명`, used < max ? "warn" : "ok", used < max ? "남는 스카우트가 있습니다." : "모두 배정됨", { tab: "offseason", sub: "draft" });

    return items;
  }

  // 시기별 조언 (달력 기준, 같은 시기에는 같은 조언이 나오지만 날짜가 지나면 바뀐다)
  function seasonalAdvice(context) {
    const d = String(context.currentDate);
    const m = Number(d.slice(5, 7));
    const day = Number(d.slice(8, 10));
    const out = [];
    const add = (id, title, desc, target) => out.push({ id, title, desc, target, kind: "SEASONAL" });
    if (m === 1 || m === 2) add("ADV_CAMP", "스프링캠프 전 코치진과 캠프 장소를 정하세요", "캠프 장소·훈련 방향에 따라 시즌 초 컨디션과 성장이 달라집니다.", { tab: "offseason", sub: "camp" });
    if (m === 3 && day < 22) add("ADV_OPENING", "개막 엔트리를 점검하세요", "29명 엔트리와 선발 로테이션을 개막 전에 확정하세요.", { tab: "roster", sub: "1GUN" });
    if (m >= 4 && m <= 6) add("ADV_EARLY", "시즌 초 기록을 보고 1군 승격 후보를 고르세요", "2군 성적이 좋은 유망주는 1군 경험으로 더 빨리 큽니다.", { tab: "roster", sub: "2GUN" });
    if (m === 7) add("ADV_TRADE_DEADLINE", "7월 말 트레이드 마감 전 보강을 검토하세요", "순위 경쟁 중이라면 부족한 포지션을, 처졌다면 유망주 확보를 노릴 때입니다.", { tab: "offseason", sub: "trade" });
    if (m === 8 || (m === 9 && day < 23)) add("ADV_DRAFT_PREP", "드래프트 방침과 스카우트 파견을 점검하세요", "청소년 대표 직관과 스카우트 조사도가 지명 정확도를 좌우합니다.", { tab: "offseason", sub: "draft" });
    if (m === 10) add("ADV_POSTSEASON", "포스트시즌 결과에 따라 겨울 예산을 계획하세요", "배당금과 구단주 신임이 다음 시즌 예산에 반영됩니다.", { tab: "pennant", sub: "rank" });
    if (m === 11) add("ADV_NONFA", "FA 직전 핵심 선수와 비FA 다년계약을 검토하세요", "12월 1일 공시 전에 묶지 않으면 다른 구단과 경쟁해야 합니다.", { tab: "offseason", sub: "nonfa" });
    if (m === 12) add("ADV_CAP", "12월 10일 예산 상한 심사 전에 상한을 확인하세요", "상한을 넘으면 제재금, 3회 연속 초과면 1라운드 지명권이 밀립니다.", { tab: "offseason", sub: "nonfa" });
    return out;
  }

  /**
   * 브리핑(업무 비서) + 지표 + 시기별 조언을 단장실 3구역으로 나눈다
   * 반환: { oneOff: [task], watch: [item], advice: [rec] }
   */
  function organizeBriefing(context, briefing) {
    const st = ensureFOState(context);
    const all = [...((briefing && briefing.mustDo) || []), ...((briefing && briefing.recommended) || [])];
    const oneOff = all.filter((t) => ONE_OFF_TASKS.has(t.id));
    const recs = all.filter((t) => !ONE_OFF_TASKS.has(t.id)).map((t) => ({ ...t, kind: "ASSISTANT" }));
    const advicePool = [...recs, ...seasonalAdvice(context)].filter((r) => !isSnoozed(context, r.id));
    // 노출 시간 기준 순환: 화면에 실제로 보인 날부터 세고, 21일 넘게 보였는데 손대지 않은 추천은 14일 쉬고,
    // 그 사이 기다리던 추천이 올라온다 (같은 추천이 계속 고정되지 않도록). 비서 추천은 한 번에 2개까지.
    const today = String(context.currentDate);
    const ROTATE_AFTER = 21;
    const MAX_ASSISTANT = 2;
    const shownAge = (r) => (st.firstSeen[r.id] ? Math.max(0, Math.round((Date.parse(today) - Date.parse(st.firstSeen[r.id])) / 86400000)) : null);
    advicePool.forEach((r) => {
      const a = shownAge(r);
      if (r.kind === "ASSISTANT" && a != null && a >= ROTATE_AFTER) {
        snooze(context, r.id, SNOOZE_DAYS);
        delete st.firstSeen[r.id];
      }
    });
    const fresh = advicePool.filter((r) => !isSnoozed(context, r.id));
    const seasonal = fresh.filter((r) => r.kind === "SEASONAL").slice(0, 1);
    // 이미 보이던 추천 먼저(순서 유지), 그다음 기다리던 추천
    const assistant = fresh
      .filter((r) => r.kind === "ASSISTANT")
      .sort((x, y) => {
        const ax = shownAge(x), ay = shownAge(y);
        if ((ax == null) !== (ay == null)) return ax == null ? 1 : -1;
        return (ay || 0) - (ax || 0);
      })
      .slice(0, MAX_ASSISTANT);
    const advice = [...seasonal, ...assistant].map((r) => {
      if (!st.firstSeen[r.id]) st.firstSeen[r.id] = today;
      return { ...r, ageDays: shownAge(r) || 0 };
    });
    // 조건이 사라진 추천의 기록 정리
    Object.keys(st.firstSeen).forEach((id) => {
      if (!advicePool.some((r) => r.id === id)) delete st.firstSeen[id];
    });
    const watch = buildWatchlist(context).map((w) => ({ ...w, snoozed: isSnoozed(context, w.id) }));
    return { oneOff, watch, advice, hiddenCount: Math.max(0, fresh.length - advice.length) };
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * [규약] 품위손상행위 제재 (규정 제151조 표) — 도박·폭력·음주운전·도핑 등
   *  - 출장정지(경기 수) / 실격처분(기간·영구) / 제재금. 동일 유형 재범은 가중.
   *  - 사건 발생은 결정론적 해시 롤(연도·날짜·선수 ID)로 확률을 재현 가능하게 유지 —
   *    baseline·자가진단이 난수에 흔들리지 않도록 한다.
   * ═══════════════════════════════════════════════════════════════════════ */
  const DISCIPLINE_RULES = {
    GAMBLING:          { label: "도박",           kind: "SUSPENSION", games: 30, fine: 300 },
    VIOLENCE:          { label: "폭력",           kind: "SUSPENSION", games: 50, fine: 500 },
    SEXUAL_HARASSMENT: { label: "성희롱",         kind: "SUSPENSION", games: 20, fine: 200 },
    SEXUAL_ASSAULT:    { label: "성폭력",         kind: "DISQUALIFICATION", years: 1 },
    DRUG:              { label: "마약류 범죄",     kind: "DISQUALIFICATION", years: 1 },
    MILITARY_FRAUD:    { label: "병역 비리",       kind: "DISQUALIFICATION", permanent: true },
    DRUNK_DRIVING:     { label: "음주운전",        kind: "SUSPENSION", games: 70 },
    ECONOMIC_CRIME:    { label: "경제범죄",        kind: "SUSPENSION", games: 30, fine: 300 },
    DOPING:            { label: "도핑",           kind: "DISQUALIFICATION", years: 1 },
    FAN_MISCONDUCT:    { label: "관중 비신사",     kind: "SUSPENSION", games: 20, fine: 200 },
    DISCRIMINATION:    { label: "차별 행위",       kind: "SUSPENSION", games: 5, fine: 50 },
    LEAGUE_DEFAMATION: { label: "리그 비방",       kind: "SUSPENSION", games: 10, fine: 100 },
    SNS_DEFAMATION:    { label: "SNS 명예훼손",    kind: "SUSPENSION", games: 5, fine: 50 }
  };

  // 리그 전체 시즌 ~1건 수준의 발생률(10구단 × 1·2군 × 180일 기준)
  const INCIDENT_DAILY_CHANCE = 0.000005;
  const INCIDENT_WEIGHTS = [
    ["DRUNK_DRIVING", 30], ["GAMBLING", 20], ["VIOLENCE", 12], ["DOPING", 8],
    ["SEXUAL_HARASSMENT", 8], ["ECONOMIC_CRIME", 8], ["SNS_DEFAMATION", 5],
    ["FAN_MISCONDUCT", 5], ["DRUG", 4], ["DISCRIMINATION", 3], ["LEAGUE_DEFAMATION", 2],
    ["SEXUAL_ASSAULT", 2], ["MILITARY_FRAUD", 1]
  ];

  // FNV-1a — 같은 키는 항상 같은 값(재현 가능한 사건 롤)
  function seededRoll(key) {
    let h = 2166136261;
    const s = String(key);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0) / 4294967296;
  }

  function addPeriod(dateISO, years = 0, months = 0) {
    const d = new Date(`${dateISO}T00:00:00Z`);
    d.setUTCFullYear(d.getUTCFullYear() + years);
    d.setUTCMonth(d.getUTCMonth() + months);
    return d.toISOString().slice(0, 10);
  }

  function penaltyText(rec) {
    if (rec.permanent) return "영구 실격";
    if (rec.kind === "DISQUALIFICATION") return `${rec.years}년 실격`;
    return `출장정지 ${rec.gamesLeft}경기${rec.fine ? ` + 제재금 ${rec.fine}만원` : ""}`;
  }

  /**
   * 제재 부과 — 제151조 표 기준. 음주운전·도핑은 전력(displineHistory)으로 가중한다.
   *  options: { teamId, playerId, type, severity? (음주운전 1=면허정지 70경기 / 2=면허취소 1년) }
   */
  function applyDiscipline(context, options = {}) {
    const rule = DISCIPLINE_RULES[options.type];
    const team = context && context.getTeam ? context.getTeam(options.teamId) : null;
    if (!rule || !team) return { ok: false, reason: "유효하지 않은 제재 유형 또는 구단입니다." };
    const p = team.getAllPlayers().find((x) => x.id === options.playerId);
    if (!p) return { ok: false, reason: "선수를 찾을 수 없습니다." };
    if (p.discipline && p.discipline.active) return { ok: false, reason: "이미 제재 중인 선수입니다." };

    const date = context.currentDate || `${context.currentYear}-01-01`;
    const history = Array.isArray(p.disciplineHistory) ? p.disciplineHistory : [];
    const priorSame = history.filter((h) => h.type === options.type).length;
    const rec = {
      type: options.type,
      label: rule.label,
      kind: rule.kind,
      fine: rule.fine || 0,
      season: context.currentYear,
      startDate: date,
      active: true
    };

    if (options.type === "DRUNK_DRIVING") {
      // ① 면허정지 70경기 ② 면허취소 1년 실격 ③ 2회 5년 ④ 3회 이상 영구
      if (priorSame === 1) {
        rec.kind = "DISQUALIFICATION";
        rec.years = 5;
      } else if (priorSame >= 2) {
        rec.kind = "DISQUALIFICATION";
        rec.permanent = true;
      } else if (options.severity === 2) {
        rec.kind = "DISQUALIFICATION";
        rec.years = 1;
      } else {
        rec.gamesLeft = rule.games;
      }
    } else if (options.type === "DOPING") {
      // 1회 1년 실격(+개인 기록 무효화·표창/올스타 제외) · 2회 이상 영구 실격
      if (priorSame >= 1) rec.permanent = true;
      else {
        rec.years = rule.years;
        // 도핑이 발생한 시즌 개인 기록 무효화(팀 기록은 유지) + 개인 표창 대상 제외
        if (p.rec) Object.keys(p.rec).forEach((k) => (p.rec[k] = 0));
        p.awardIneligible = { season: context.currentYear, reason: "DOPING" };
      }
    } else if (rule.kind === "SUSPENSION") {
      rec.gamesLeft = rule.games;
    } else {
      if (rule.permanent) rec.permanent = true;
      else rec.years = rule.years;
    }

    if (rec.kind === "DISQUALIFICATION" && !rec.permanent) rec.untilDate = addPeriod(date, rec.years || 1);
    history.push({
      type: options.type,
      date,
      season: context.currentYear,
      penalty: penaltyText(rec)
    });
    p.disciplineHistory = history;
    p.discipline = rec;
    return { ok: true, player: p, teamId: team.id, record: rec, message: `[품위손상 제재] ${team.name} ${p.name} — ${rule.label}: ${penaltyText(rec)}` };
  }

  /**
   * 구단 1경기 소화 — 출장정지 1경기씩 차감. 만료된 선수 목록을 반환한다.
   */
  function consumeDisciplineGame(team) {
    const served = [];
    if (!team) return served;
    [...(team.roster1G || []), ...(team.roster2G || []), ...(team.rosterDev || [])].forEach((p) => {
      const d = p.discipline;
      if (!d || !d.active || d.kind !== "SUSPENSION") return;
      d.gamesLeft = Math.max(0, (d.gamesLeft || 0) - 1);
      if (d.gamesLeft === 0) {
        d.active = false;
        served.push(p);
      }
    });
    return served;
  }

  /**
   * 일일 처리 — ① 실격 기간 만료 복귀 ② 결정론적 롤로 신규 사건 발생
   *  반환: { expired: [...], incidents: [...] } — 호출부가 dailyEvents로 변환한다.
   */
  function processDailyDiscipline(context) {
    const result = { expired: [], incidents: [] };
    if (!context || !Array.isArray(context.kboTeams)) return result;
    const date = context.currentDate;
    // 1) 실격 기간 만료
    context.kboTeams.forEach((team) => {
      team.getAllPlayers().forEach((p) => {
        const d = p.discipline;
        if (!d || !d.active || d.kind !== "DISQUALIFICATION" || d.permanent) return;
        if (d.untilDate && d.untilDate <= date) {
          d.active = false;
          result.expired.push({
            type: "DISCIPLINE_EXPIRED",
            message: `[징계 만료] ${team.name} ${p.name} — ${d.label} 실격 기간 종료, 복귀 가능`
          });
        }
      });
    });
    // 2) 신규 사건 (재현 가능한 해시 롤)
    context.kboTeams.forEach((team) => {
      [...(team.roster1G || []), ...(team.roster2G || []), ...(team.rosterDev || [])].forEach((p) => {
        if (p.discipline && p.discipline.active) return;
        if (p.status === "MILITARY") return;
        const roll = seededRoll(`${context.currentYear}|${date}|${p.id}`);
        if (roll >= INCIDENT_DAILY_CHANCE) return;
        const total = INCIDENT_WEIGHTS.reduce((s, w) => s + w[1], 0);
        let pick = Math.floor(seededRoll(`T|${p.id}|${date}`) * total);
        let typeKey = INCIDENT_WEIGHTS[0][0];
        for (const [key, weight] of INCIDENT_WEIGHTS) {
          if (pick < weight) {
            typeKey = key;
            break;
          }
          pick -= weight;
        }
        if (typeKey === "MILITARY_FRAUD" && (p.nationality !== "KOR" || p.age < 19 || p.age > 27)) return;
        const severity = typeKey === "DRUNK_DRIVING" ? (seededRoll(`S|${p.id}|${date}`) < 0.8 ? 1 : 2) : undefined;
        const applied = applyDiscipline(context, { teamId: team.id, playerId: p.id, type: typeKey, severity });
        if (applied.ok) {
          result.incidents.push({
            type: "DISCIPLINE_INCIDENT",
            message: applied.message,
            playerId: p.id,
            teamId: team.id,
            disciplineType: typeKey
          });
        }
      });
    });
    return result;
  }

  function isPlayerSuspended(player) {
    return Boolean(player && player.discipline && player.discipline.active);
  }

  return {
    getUpcomingCalendar,
    getStovePhases,
    // §3-16 스토브 다이내믹스 (2026-10-27 — A: 루머 발행)
    isStovePeriod,
    buildStoveRumors,
    pickStoveRumorForWeek,
    stoveRumorWeekKey, // [수정] 발행 주기 키 — gm-ui 중복 방지와 공용
    buildAllStarGame, // [요청] 올스타전(전반기 종료) — 결과·MVP 연도 시드 결정론
    organizeBriefing,
    buildWatchlist,
    snooze,
    isSnoozed,
    // [규약 §151] 품위손상 제재
    DISCIPLINE_RULES,
    applyDiscipline,
    consumeDisciplineGame,
    processDailyDiscipline,
    isPlayerSuspended,
    // 결정론 해시 롤 — 국가대표 성정 등 재현 가능한 확률 판정에 재사용
    seededRoll
  };
});

/* 기자회견 코어 — 기존 18개 스크립트 구성을 유지하기 위해 같은 파일의 독립 네임스페이스로 둔다. */
(function (root, factory) {
  const pressModule = factory(root.KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM));
  if (typeof globalThis !== "undefined") {
    globalThis.KBO_GM = Object.assign(globalThis.KBO_GM || {}, { Press: pressModule });
  }
  if (typeof window !== "undefined") {
    window.KBO_GM = Object.assign(window.KBO_GM || {}, { Press: pressModule });
  }
})(typeof globalThis !== "undefined" ? globalThis : typeof self !== "undefined" ? self : this, function (KBO_GM) {
  "use strict";

  function gm() {
    return KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM) || {};
  }

  const TONES = {
    CONFIDENT: { label: "자신감", description: "목표와 결과에 대한 자신감을 분명하게 밝힙니다." },
    PROTECT: { label: "선수 보호", description: "선수와 코치진을 감싸며 회복과 준비를 강조합니다." },
    VISION: { label: "장기 비전", description: "데이터와 육성, 장기적인 전력 방향을 설명합니다." },
    PRINCIPLE: { label: "원칙", description: "구단의 원칙과 단장의 책임을 우선해 답합니다." }
  };

  const TRIGGER_DEFS = {
    OPENING: {
      title: "개막 미디어데이",
      goal: "새 시즌 목표 달성을",
      questions: [
        "이번 시즌 구단의 목표를 무엇으로 설정했습니까?",
        "현재 전력에서 가장 기대하는 부분과 보완할 점은 무엇입니까?",
        "젊은 선수들의 1군 기용을 어느 정도로 확대할 계획입니까?"
      ]
    },
    MIDSEASON: {
      title: "올스타 브레이크 미디어데이",
      goal: "후반기 전력 안정화를",
      questions: [
        "상반기 성적을 어떻게 평가하십니까?",
        "하반기 순위 경쟁을 위한 핵심 전략은 무엇입니까?",
        "남은 시즌에 필요한 전력 보강 방향은 무엇입니까?"
      ]
    },
    DEADLINE: {
      title: "트레이드 마감 기자회견",
      goal: "구단의 전력 보강 방향을",
      questions: [
        "트레이드 마감까지 매수와 매도 중 어느 쪽에 무게를 두겠습니까?",
        "추가 영입이 없다면 현재 전력으로 목표를 달성할 수 있습니까?"
      ]
    },
    POSTSEASON: {
      title: "포스트시즌 진출 기자회견",
      goal: "가을야구 우승 도전을",
      questions: [
        "포스트시즌에서 가을야구 우승을 기대할 수 있습니까?",
        "단기전 로스터와 투수 운용은 어떻게 준비하겠습니까?",
        "베테랑과 유망주의 기용 원칙은 무엇입니까?"
      ]
    },
    BIG_SIGNING: {
      title: "대형 영입 브리핑",
      goal: "새 전력의 빠른 적응을",
      questions: [
        "대형 영입이 팀 전력과 라인업 구조에 어떤 변화를 줄까요?",
        "큰 투자에 걸맞은 성과를 기대할 수 있습니까?"
      ]
    },
    WIN_STREAK: {
      title: "연승 행진 브리핑",
      goal: "현재의 상승세 유지를",
      questions: [
        "연승의 원동력을 무엇이라고 평가합니까?",
        "상승세가 순위 목표에 대한 기대를 바꾸었습니까?"
      ]
    },
    LOSE_STREAK: {
      title: "연패 위기 브리핑",
      goal: "연패 탈출과 경기력 회복을",
      questions: [
        "긴 연패에 대한 단장의 책임과 해결책은 무엇입니까?",
        "선수단이 받을 압박과 비판을 어떻게 관리하겠습니까?"
      ]
    },
    STAR_INJURY: {
      title: "핵심 선수 부상 브리핑",
      goal: "선수 보호와 공백 최소화를",
      questions: [
        "핵심 선수의 부상 공백을 어떻게 메울 계획입니까?",
        "복귀 시점을 앞당기기보다 선수 보호가 우선입니까?"
      ]
    },
    MANAGER_CONFLICT: {
      title: "감독 갈등 관련 브리핑",
      goal: "선수단 신뢰 회복을",
      questions: [
        "감독과 선수단의 불화설에 대한 구단의 입장은 무엇입니까?",
        "갈등을 해결하지 못하면 단장이 책임지고 인사 변화를 단행합니까?"
      ]
    },
    PROMISE_DEADLINE: {
      title: "공개 공약 이행 브리핑",
      goal: "팬과의 약속 이행을",
      questions: [
        "공개 공약의 기한이 다가오는데 목표를 달성할 수 있습니까?",
        "공약을 지키지 못한다면 어떤 책임을 지겠습니까?"
      ]
    }
  };

  const MEDIA_DAYS = { OPENING: "03-22", MIDSEASON: "07-16", DEADLINE: "07-31" };

  const BASE_EFFECTS = {
    CONFIDENT: { fan: 4, media: 2, trust: 1, morale: 1 },
    PROTECT: { fan: 0, media: 3, trust: -1, morale: 3 },
    VISION: { fan: 1, media: 4, trust: 2, morale: 0 },
    PRINCIPLE: { fan: -1, media: -2, trust: 4, morale: -1 }
  };
  const METRIC_KEYS = ["fan", "media", "trust", "morale"];
  const OUTLETS = ["스포츠서울", "일간스포츠", "연합뉴스", "지역지", "야구 전문지"];
  const REPORTERS = ["김민준", "이서연", "박지훈", "최수진", "정도현", "한지민"];
  const AGGRESSION = [
    { key: "MILD", ending: " 구단의 판단을 차분히 설명해 주십시오." },
    { key: "DIRECT", ending: " 명확하고 솔직한 답변을 부탁드립니다." },
    { key: "SHARP", ending: " 비판 여론이 납득할 구체적인 답이 필요하지 않겠습니까?" }
  ];

  function ensurePressState(team) {
    if (!team || typeof team !== "object") return null;
    if (!team.pressState || typeof team.pressState !== "object" || Array.isArray(team.pressState)) team.pressState = {};
    const state = team.pressState;
    if (state.version === undefined) state.version = 1;
    if (state.lastEventDate === undefined) state.lastEventDate = null;
    if (state.pendingBriefing === undefined) state.pendingBriefing = null;
    if (state.queue === undefined) state.queue = [];
    if (state.cooldowns === undefined) state.cooldowns = {};
    if (state.promises === undefined) state.promises = [];
    if (state.history === undefined) state.history = [];
    if (state.mediaDayDone === undefined) state.mediaDayDone = {};
    if (state.prDelegate === undefined) state.prDelegate = { enabled: false, style: "BALANCED" };
    else if (state.prDelegate && typeof state.prDelegate === "object") {
      if (state.prDelegate.enabled === undefined) state.prDelegate.enabled = false;
      if (state.prDelegate.style === undefined) state.prDelegate.style = "BALANCED";
    }
    return state;
  }

  function roll(key) {
    return gm().FrontOffice.seededRoll(key);
  }

  function situationFit(trigger, tone) {
    const fit = { fan: 1, media: 1, trust: 1, morale: 1 };
    if (trigger === "LOSE_STREAK") {
      if (tone === "CONFIDENT") return { fan: 1.5, media: 0.75, trust: 0.75, morale: -1.5 };
      if (tone === "PROTECT") return { ...fit, media: 1.25, morale: 1.25 };
      if (tone === "PRINCIPLE") return { ...fit, media: 1.25, trust: 1.25 };
    }
    if (trigger === "STAR_INJURY") {
      if (tone === "PROTECT") return { ...fit, media: 1.5, morale: 1.5 };
      if (tone === "CONFIDENT") return { ...fit, media: 0.75, morale: 0.75 };
      if (tone === "PRINCIPLE") return { ...fit, media: 1.25, trust: 1.25 };
    }
    if (trigger === "MANAGER_CONFLICT") {
      if (tone === "PROTECT") return { ...fit, media: 1.25, morale: 1.5 };
      if (tone === "PRINCIPLE") return { ...fit, media: 1.25, trust: 1.25 };
    }
    return fit;
  }

  function promiseFor(trigger, tone, questionIndex) {
    if (questionIndex !== 0) return undefined;
    const reward = { fan: 6, media: 8, trust: 4, morale: 5 };
    const penalty = { fan: -8, media: -10, trust: -6, morale: -4 };
    if (trigger === "LOSE_STREAK" && tone === "CONFIDENT") {
      return { kind: "STREAK_END", label: "다음 7경기 내 연패 탈출", target: 1, weeks: 1, reward, penalty };
    }
    if (trigger === "MIDSEASON" && tone === "CONFIDENT") {
      return { kind: "WIN_PCT", label: "4주 내 5할 승률 복귀", target: 0.5, weeks: 4, reward, penalty };
    }
    if (trigger === "OPENING" && tone === "CONFIDENT") {
      return { kind: "POSTSEASON", label: "가을야구 진출", target: 5, weeks: 30, reward, penalty };
    }
    if (trigger === "OPENING" && tone === "VISION") {
      return { kind: "YOUTH", label: "4주 내 유망주 1군 기용 확대", target: 0.3, weeks: 4, reward, penalty };
    }
    return undefined;
  }

  function answerText(def, tone) {
    if (tone === "CONFIDENT") return `목표는 분명합니다. ${def.goal} 위해 결과로 답하겠습니다.`;
    if (tone === "PROTECT") return `선수와 코치진을 믿습니다. 비난보다 ${def.goal} 위한 회복과 준비가 먼저입니다.`;
    if (tone === "VISION") return `단기 결과에 흔들리지 않고 데이터와 육성을 바탕으로 ${def.goal} 준비하겠습니다.`;
    return `구단의 원칙에 따라 ${def.goal} 위한 결정을 내리고 그 결과는 단장이 책임지겠습니다.`;
  }

  function buildBriefing(context, team, triggerKey) {
    const def = TRIGGER_DEFS[triggerKey];
    if (!def) return null;
    const date = String((context && context.currentDate) || `${(context && context.currentYear) || "0000"}-01-01`);
    const teamId = String((team && team.id) || "TEAM");
    const id = `${date}:${teamId}:${triggerKey}`;
    const questions = def.questions.map((questionText, index) => {
      const outlet = OUTLETS[Math.floor(roll(`${id}:Q${index + 1}:outlet`) * OUTLETS.length)];
      const reporter = REPORTERS[Math.floor(roll(`${id}:Q${index + 1}:reporter`) * REPORTERS.length)];
      const aggression = AGGRESSION[Math.floor(roll(`${id}:Q${index + 1}:aggression`) * AGGRESSION.length)];
      const options = Object.keys(TONES).map((tone) => {
        const promise = promiseFor(triggerKey, tone, index);
        const effects = { ...BASE_EFFECTS[tone] };
        if (promise) {
          effects.fan = Math.max(effects.fan, 4);
          effects.media = Math.max(effects.media, 5);
        }
        const option = { tone, text: answerText(def, tone), effects };
        if (promise) option.promise = promise;
        return option;
      });
      return {
        id: `${id}:Q${index + 1}`,
        reporter,
        outlet,
        aggression: aggression.key,
        text: `${questionText}${aggression.ending}`,
        options
      };
    });
    return { id, date, teamId, trigger: triggerKey, title: def.title, responses: {}, questions };
  }

  function clamp(value) {
    return Math.max(0, Math.min(100, value));
  }

  function roundDelta(value) {
    const rounded = Math.round(value * 100) / 100;
    return Object.is(rounded, -0) ? 0 : rounded;
  }

  function numeric(value, fallback = 50) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  function getMetrics(team) {
    const roster = (team && Array.isArray(team.roster1G) ? team.roster1G : []).filter(Boolean);
    const morale = roster.length ? roster.reduce((sum, player) => sum + numeric(player.morale), 0) / roster.length : 50;
    return {
      fan: numeric(team && team.fanRatio),
      media: numeric(team && team.realisticGMState && team.realisticGMState.mediaSentiment),
      trust: numeric(team && team.ownerTrust),
      morale: roundDelta(morale)
    };
  }

  function failedAnswer(reason) {
    return { ok: false, reason, deltas: { fan: 0, media: 0, trust: 0, morale: 0 }, headline: "" };
  }

  function findBriefing(state, briefingId) {
    if (state.pendingBriefing && state.pendingBriefing.id === briefingId) return state.pendingBriefing;
    return (Array.isArray(state.queue) ? state.queue : []).find((briefing) => briefing && briefing.id === briefingId) || null;
  }

  function addDays(date, days) {
    const parsed = new Date(`${date}T00:00:00Z`);
    if (!Number.isFinite(parsed.getTime())) return null;
    parsed.setUTCDate(parsed.getUTCDate() + days);
    return parsed.toISOString().slice(0, 10);
  }

  function daysBetween(fromDate, toDate) {
    const from = new Date(`${fromDate}T00:00:00Z`).getTime();
    const to = new Date(`${toDate}T00:00:00Z`).getTime();
    return Number.isFinite(from) && Number.isFinite(to) ? Math.round((to - from) / 86400000) : NaN;
  }

  function playerOvr(player) {
    if (player && typeof player.getTrueOvr === "function") return numeric(player.getTrueOvr(), 0);
    return numeric(player && (player.ovr ?? player.trueOvr), 0);
  }

  function hasBriefing(state, triggerKey) {
    if (state.pendingBriefing && state.pendingBriefing.trigger === triggerKey) return true;
    return state.queue.some((briefing) => briefing && briefing.trigger === triggerKey);
  }

  function promoteNextBriefing(state, date) {
    if (state.pendingBriefing || !state.queue.length) return;
    const briefing = state.queue.shift();
    if (!briefing) return promoteNextBriefing(state, date);
    briefing.deadline = addDays(date, 7);
    state.pendingBriefing = briefing;
  }

  function scheduleBriefing(context, team, triggerKey) {
    const state = ensurePressState(team);
    if (hasBriefing(state, triggerKey) || (state.pendingBriefing && state.queue.length >= 2)) return null;
    const briefing = buildBriefing(context, team, triggerKey);
    if (!briefing) return null;
    if (state.pendingBriefing) state.queue.push(briefing);
    else {
      briefing.deadline = addDays(briefing.date, 7);
      state.pendingBriefing = briefing;
    }
    return briefing;
  }

  const CRISIS_TRIGGERS = { LOSE_STREAK: true, STAR_INJURY: true, MANAGER_CONFLICT: true };

  function previewOptionEffects(triggerKey, option) {
    if (!option || !option.effects) return { fan: 0, media: 0, trust: 0, morale: 0 };
    const fit = situationFit(triggerKey, option.tone);
    const out = {};
    METRIC_KEYS.forEach((key) => {
      out[key] = roundDelta(numeric(option.effects[key], 0) * fit[key]);
    });
    return out;
  }

  function scheduleSuddenBriefing(context, team, triggerKey) {
    const state = ensurePressState(team);
    const date = String(context.currentDate || "");
    if (hasBriefing(state, triggerKey)) return null;
    const media = numeric(team && team.realisticGMState && team.realisticGMState.mediaSentiment, 50);
    const globalCooldown = CRISIS_TRIGGERS[triggerKey] ? (media <= 35 ? 14 : media >= 70 ? 28 : 21) : 21;
    if (state.lastEventDate && daysBetween(state.lastEventDate, date) < globalCooldown) return null;
    if (state.cooldowns[triggerKey] && daysBetween(state.cooldowns[triggerKey], date) < 42) return null;
    const briefing = scheduleBriefing(context, team, triggerKey);
    if (!briefing) return null;
    state.lastEventDate = date;
    state.cooldowns[triggerKey] = date;
    return briefing;
  }

  function isBriefingComplete(briefing) {
    const questions = (briefing && Array.isArray(briefing.questions)) ? briefing.questions : [];
    const responses = (briefing && briefing.responses) || {};
    return questions.length > 0 && questions.every((question) => Boolean(responses[question.id]));
  }

  function expirePendingBriefing(context, team) {
    const state = ensurePressState(team);
    const briefing = state.pendingBriefing;
    if (!briefing) return;
    if (isBriefingComplete(briefing)) {
      state.pendingBriefing = null;
      return;
    }
    const date = String(context.currentDate || "");
    const deadline = briefing.deadline || addDays(briefing.date, 7);
    if (!deadline || date < deadline) return;

    const before = getMetrics(team);
    if (!team.realisticGMState || typeof team.realisticGMState !== "object") team.realisticGMState = {};
    team.realisticGMState.mediaSentiment = clamp(before.media - 1);
    const after = getMetrics(team);
    const deltas = {
      fan: roundDelta(after.fan - before.fan),
      media: roundDelta(after.media - before.media),
      trust: roundDelta(after.trust - before.trust),
      morale: roundDelta(after.morale - before.morale)
    };
    state.pendingBriefing = null;
    state.history.push({
      date,
      briefingId: briefing.id,
      trigger: briefing.trigger,
      tone: "묵묵히 준비",
      summary: "묵묵히 준비",
      deltas
    });
    if (state.history.length > 40) state.history = state.history.slice(-40);
  }

  function postseasonClinched(context, team) {
    if (team.postseasonClinched || team.postseasonQualified || context.postseasonClinched) return true;
    const ids = context.postseasonIds || (context.seasonOutcome && context.seasonOutcome.postseasonIds);
    if (Array.isArray(ids) && ids.includes(team.id)) return true;
    const report = (context.postseasonHistory || []).find((item) => item && Number(item.year) === Number(context.currentYear));
    if (report && Array.isArray(report.seeds) && report.seeds.some((seed) => seed && seed.teamId === team.id)) return true;
    return Boolean(report && Array.isArray(report.postseasonIds) && report.postseasonIds.includes(team.id));
  }

  function processMediaDays(context, team, created) {
    const state = ensurePressState(team);
    const date = String(context.currentDate || "");
    const year = String(context.currentYear || date.slice(0, 4));
    Object.entries(MEDIA_DAYS).forEach(([triggerKey, monthDay]) => {
      const eventDate = `${year}-${monthDay}`;
      const doneKey = `${year}:${triggerKey}`;
      if (state.mediaDayDone[doneKey] || date < eventDate || date > addDays(eventDate, 7)) return;
      const briefing = scheduleBriefing(context, team, triggerKey);
      if (!briefing) return;
      state.mediaDayDone[doneKey] = true;
      created.push(briefing);
    });
    const postseasonKey = `${year}:POSTSEASON`;
    if (date.slice(5, 7) === "10" && !state.mediaDayDone[postseasonKey] && postseasonClinched(context, team)) {
      const briefing = scheduleBriefing(context, team, "POSTSEASON");
      if (briefing) {
        state.mediaDayDone[postseasonKey] = true;
        created.push(briefing);
      }
    }
  }

  function recentStreak(results, won) {
    if (!Array.isArray(results) || results.length < 5) return false;
    return results.slice(-5).every((result) => {
      const value = result && typeof result === "object" ? result.result : result;
      return won ? value === 1 || value === "W" || value === "WIN" || value === "승"
        : value === 0 || value === "L" || value === "LOSS" || value === "패";
    });
  }

  function currentRank(context, team) {
    const row = (context.standings || []).find((item) => item && item.teamId === team.id);
    return { row, rank: Number(row ? row.rank : team.rank) };
  }

  function processSuddenTriggers(context, team, created) {
    const state = ensurePressState(team);
    const date = String(context.currentDate || "");
    const { row, rank } = currentRank(context, team);
    const previousValue = state.lastRank != null
      ? state.lastRank
      : row && (row.previousRank ?? row.prevRank) != null
        ? (row.previousRank ?? row.prevRank)
        : team.previousRank ?? team.prevRank;
    const previousRank = Number(previousValue);
    const retookFirst = rank === 1 && previousRank > 1;
    if (Number.isFinite(rank)) state.lastRank = rank;

    const conflict = team.managerConflict || team.managerConflictState || {};
    const starInjured = (team.roster1G || []).some((player) => {
      const injury = player && player.injury;
      if (!injury || !injury.active || playerOvr(player) < 82) return false;
      return Math.max(numeric(injury.weeksLeft, 0), numeric(injury.totalWeeks, 0), numeric(injury.daysLeft, 0) / 7) >= 6;
    });
    const promiseDue = state.promises.some((promise) => {
      const days = promise && promise.status === "ACTIVE" ? daysBetween(date, promise.deadline) : NaN;
      return days >= 0 && days <= 7;
    });
    const triggers = [];
    if (numeric(conflict.crisisStage, 0) >= 1 || numeric(conflict.mediaLeakProb, 0) >= 0.25) triggers.push("MANAGER_CONFLICT");
    if (recentStreak(team._recentResults, false)) triggers.push("LOSE_STREAK");
    if (starInjured) triggers.push("STAR_INJURY");
    if (recentStreak(team._recentResults, true) || retookFirst) triggers.push("WIN_STREAK");
    if (promiseDue) triggers.push("PROMISE_DEADLINE");

    for (const triggerKey of triggers) {
      const briefing = scheduleSuddenBriefing(context, team, triggerKey);
      if (briefing) {
        created.push(briefing);
        break;
      }
    }
  }

  function processDaily(context) {
    const result = { created: [], settled: [] };
    if (!context) return result;
    const team = typeof context.getUserTeam === "function"
      ? context.getUserTeam()
      : (context.kboTeams || []).find((item) => item && item.id === context.userTeamId);
    if (!team) return result;
    const state = ensurePressState(team);
    const date = String(context.currentDate || "");

    expirePendingBriefing(context, team);
    promoteNextBriefing(state, date);
    processMediaDays(context, team, result.created);
    processSuddenTriggers(context, team, result.created);

    if (typeof settlePromises === "function") {
      const settlement = settlePromises(context, team);
      if (settlement && Array.isArray(settlement.settled)) result.settled = settlement.settled;
    }
    if (state.prDelegate.enabled && state.pendingBriefing && typeof delegateBriefing === "function") {
      delegateBriefing(context, team, state.pendingBriefing.id);
    }
    promoteNextBriefing(state, date);
    return result;
  }

  function notifyBigSigning(context, team, player, kind) {
    const state = ensurePressState(team);
    if (!state || !context || !player) return { ok: false };
    const salary = numeric(player.salary ?? player.annualSalaryManwon ?? (player.contract && player.contract.annualSalaryManwon), 0);
    if (salary < 100000 && playerOvr(player) < 82) return { ok: false };
    const briefing = scheduleSuddenBriefing(context, team, "BIG_SIGNING");
    if (!briefing) return { ok: false };
    briefing.playerId = player.id || null;
    briefing.playerName = player.name || null;
    briefing.signingKind = kind || null;
    return { ok: true, briefing };
  }

  function answerQuestion(context, team, briefingId, questionId, toneKey) {
    const state = ensurePressState(team);
    if (!state) return failedAnswer("구단 정보를 찾을 수 없습니다.");
    const briefing = findBriefing(state, briefingId);
    if (!briefing) return failedAnswer("진행 중인 기자회견을 찾을 수 없습니다.");
    const question = (briefing.questions || []).find((item) => item.id === questionId);
    const option = question && (question.options || []).find((item) => item.tone === toneKey);
    if (!question || !option || !TONES[toneKey]) return failedAnswer("유효하지 않은 질문 또는 답변입니다.");
    if (briefing.responses && briefing.responses[questionId]) return failedAnswer("이미 응답한 질문입니다.");

    const fit = situationFit(briefing.trigger, toneKey);
    const recent = Array.isArray(state.history) ? state.history.slice(-3) : [];
    const repeated = recent.length === 3 && recent.every((item) => item.tone === toneKey);
    const fitted = {};
    METRIC_KEYS.forEach((key) => {
      fitted[key] = roundDelta(numeric(option.effects[key], 0) * fit[key] * (repeated ? 0.5 : 1));
    });

    const before = getMetrics(team);
    team.fanRatio = clamp(before.fan + fitted.fan);
    team.ownerTrust = clamp(before.trust + fitted.trust);
    if (!team.realisticGMState || typeof team.realisticGMState !== "object") team.realisticGMState = {};
    team.realisticGMState.mediaSentiment = clamp(before.media + fitted.media);
    const roster = Array.isArray(team.roster1G) ? team.roster1G : [];
    roster.forEach((player) => {
      player.morale = clamp(numeric(player.morale) + fitted.morale);
      player.moraleReason = "단장 기자회견 발언";
    });
    const after = getMetrics(team);
    const deltas = {
      fan: roundDelta(after.fan - before.fan),
      media: roundDelta(after.media - before.media),
      trust: roundDelta(after.trust - before.trust),
      morale: roundDelta(after.morale - before.morale)
    };
    const headline = `[기자회견] ${briefing.title} — ${TONES[toneKey].label}${repeated ? " · 형식적 답변" : ""}`;
    const date = String((context && context.currentDate) || briefing.date || `${(context && context.currentYear) || "0000"}-01-01`);

    let promise;
    if (option.promise) {
      promise = {
        ...option.promise,
        id: `${briefingId}:${questionId}:${toneKey}:PROMISE`,
        deadline: addDays(date, numeric(option.promise.weeks, 0) * 7),
        reward: { ...option.promise.reward },
        penalty: { ...option.promise.penalty },
        status: "ACTIVE"
      };
      state.promises.push(promise);
    }
    if (!briefing.responses || typeof briefing.responses !== "object") briefing.responses = {};
    briefing.responses[questionId] = { tone: toneKey, deltas, headline, promise };
    if (isBriefingComplete(briefing)) {
      if (state.pendingBriefing === briefing) state.pendingBriefing = null;
      else state.queue = state.queue.filter((item) => item !== briefing);
    }
    state.history.push({ date, trigger: briefing.trigger, tone: toneKey, summary: option.text, deltas });
    if (state.history.length > 40) state.history = state.history.slice(-40);
    return { ok: true, deltas, headline, promise };
  }

  const PR_STYLE_TONE_ORDER = {
    BALANCED: ["VISION", "PROTECT", "PRINCIPLE", "CONFIDENT"],
    FRIENDLY: ["PROTECT", "CONFIDENT", "VISION", "PRINCIPLE"],
    STRICT: ["PRINCIPLE", "VISION", "CONFIDENT", "PROTECT"]
  };
  const DEFAULT_PROMISE_REWARD = { fan: 6, media: 8, trust: 4, morale: 5 };
  const DEFAULT_PROMISE_PENALTY = { fan: -8, media: -10, trust: -6, morale: -4 };

  function isWinResult(result) {
    const value = result && typeof result === "object" ? (result.result ?? result.win) : result;
    return value === true || value === 1 || value === "W" || value === "WIN" || value === "승";
  }

  function isLossResult(result) {
    const value = result && typeof result === "object" ? (result.result ?? result.win) : result;
    return value === false || value === 0 || value === "L" || value === "LOSS" || value === "패";
  }

  function hasStreak(results, won, length) {
    if (!Array.isArray(results) || results.length < length) return false;
    return results.slice(-length).every((item) => (won ? isWinResult(item) : isLossResult(item)));
  }

  function applyMetricDeltas(team, deltas, moraleReason) {
    const before = getMetrics(team);
    team.fanRatio = clamp(before.fan + numeric(deltas.fan, 0));
    team.ownerTrust = clamp(before.trust + numeric(deltas.trust, 0));
    if (!team.realisticGMState || typeof team.realisticGMState !== "object") team.realisticGMState = {};
    team.realisticGMState.mediaSentiment = clamp(before.media + numeric(deltas.media, 0));
    const moraleDelta = numeric(deltas.morale, 0);
    if (moraleDelta !== 0) {
      const roster = Array.isArray(team.roster1G) ? team.roster1G : [];
      roster.forEach((player) => {
        player.morale = clamp(numeric(player.morale) + moraleDelta);
        if (moraleReason) player.moraleReason = moraleReason;
      });
    }
    const after = getMetrics(team);
    return {
      fan: roundDelta(after.fan - before.fan),
      media: roundDelta(after.media - before.media),
      trust: roundDelta(after.trust - before.trust),
      morale: roundDelta(after.morale - before.morale)
    };
  }

  function pushLeagueNews(context, date, headline, type) {
    if (!context || !Array.isArray(context.leagueNews)) return;
    context.leagueNews.unshift({ date, type: type || "PRESS", headline, text: headline });
    if (context.leagueNews.length > 200) context.leagueNews.length = 200;
  }

  function evaluatePromise(context, team, promise) {
    const { row, rank } = currentRank(context, team);
    const target = Number(promise.target);
    if (promise.kind === "WIN_PCT") {
      const wins = numeric(team.wins ?? (team.record && team.record.w), 0);
      const losses = numeric(team.losses ?? (team.record && team.record.l), 0);
      const winPct = row && Number.isFinite(Number(row.winPct))
        ? Number(row.winPct)
        : (wins + losses > 0 ? wins / (wins + losses) : 0);
      return winPct >= (Number.isFinite(target) && target > 0 ? target : 0.5);
    }
    if (promise.kind === "POSTSEASON") {
      if (postseasonClinched(context, team)) return true;
      return Number.isFinite(rank) && rank > 0 && rank <= (Number.isFinite(target) && target > 0 ? target : 5);
    }
    if (promise.kind === "YOUTH") {
      const roster = (Array.isArray(team.roster1G) ? team.roster1G : []).filter(Boolean);
      const u25Count = roster.filter((p) => Number(p.age) > 0 && Number(p.age) <= 25).length;
      const ratio = roster.length ? u25Count / roster.length : 0;
      return ratio >= (Number.isFinite(target) && target > 0 ? target : 0.25);
    }
    if (promise.kind === "STREAK_END") {
      const recent = Array.isArray(team._recentResults) ? team._recentResults.slice(-7) : [];
      return recent.some((item) => isWinResult(item));
    }
    return false;
  }

  function settlePromises(context, team) {
    const result = { settled: [] };
    if (!context || !team) return result;
    const state = ensurePressState(team);
    const date = String(context.currentDate || "");
    if (!date) return result;

    state.promises.forEach((promise) => {
      if (!promise || promise.status !== "ACTIVE") return;
      if (!promise.deadline || date < promise.deadline) return;
      const ok = evaluatePromise(context, team, promise);
      const base = ok ? (promise.reward || DEFAULT_PROMISE_REWARD) : (promise.penalty || DEFAULT_PROMISE_PENALTY);
      const deltas = applyMetricDeltas(team, base, ok ? "단장 공개 공약 달성" : "단장 공개 공약 실패");
      promise.status = ok ? "FULFILLED" : "FAILED";
      promise.settledDate = date;
      const headline = ok
        ? `[기자회견] 공개 공약 달성 — ${promise.label}`
        : `[기자회견] 공개 공약 실패 역풍 — ${promise.label}`;
      state.history.push({ date, trigger: "PROMISE_SETTLED", tone: ok ? "FULFILLED" : "FAILED", summary: headline, deltas });
      if (state.history.length > 40) state.history = state.history.slice(-40);
      pushLeagueNews(context, date, headline, "PRESS_PROMISE");
      result.settled.push({ id: promise.id, ok, deltas, headline });
    });
    return result;
  }

  function delegateBriefing(context, team, briefingId) {
    const state = ensurePressState(team);
    if (!state) return failedAnswer("구단 정보를 찾을 수 없습니다.");
    const briefing = findBriefing(state, briefingId);
    if (!briefing) return failedAnswer("진행 중인 기자회견을 찾을 수 없습니다.");
    const style = PR_STYLE_TONE_ORDER[state.prDelegate && state.prDelegate.style] ? state.prDelegate.style : "BALANCED";
    const order = PR_STYLE_TONE_ORDER[style];
    const date = String((context && context.currentDate) || briefing.date || "");
    if (!briefing.responses || typeof briefing.responses !== "object") briefing.responses = {};

    const totalRaw = { fan: 0, media: 0, trust: 0, morale: 0 };
    let answeredCount = 0;
    (briefing.questions || []).forEach((question) => {
      if (!question || briefing.responses[question.id]) return;
      const options = Array.isArray(question.options) ? question.options : [];
      if (!options.length) return;
      let chosen = null;
      for (const toneKey of order) {
        chosen = options.find((opt) => opt.tone === toneKey);
        if (chosen) break;
      }
      if (!chosen) chosen = options[0];
      const fit = situationFit(briefing.trigger, chosen.tone);
      const qDelta = {};
      METRIC_KEYS.forEach((key) => {
        const val = roundDelta(numeric(chosen.effects[key], 0) * fit[key] * 0.6);
        qDelta[key] = val;
        totalRaw[key] = roundDelta(totalRaw[key] + val);
      });
      briefing.responses[question.id] = { tone: chosen.tone, delegated: true, deltas: qDelta };
      answeredCount += 1;
    });
    if (!answeredCount) return failedAnswer("이미 완료된 기자회견입니다.");

    const deltas = applyMetricDeltas(team, totalRaw, "홍보팀장 대리 브리핑");
    if (isBriefingComplete(briefing)) {
      if (state.pendingBriefing === briefing) state.pendingBriefing = null;
      else state.queue = state.queue.filter((item) => item !== briefing);
    }
    const headline = `[기자회견] 홍보팀장 대리 브리핑 (${style}) — ${briefing.title}`;
    state.history.push({ date, trigger: briefing.trigger, tone: `PR:${style}`, summary: headline, deltas });
    if (state.history.length > 40) state.history = state.history.slice(-40);
    pushLeagueNews(context, date, headline, "PRESS_DELEGATE");
    return { ok: true, deltas, headline };
  }

  function applyWeeklyMediaInfluence(context, team) {
    if (!team) return { fanDelta: 0, crisisMultiplier: 1 };
    const media = numeric(team.realisticGMState && team.realisticGMState.mediaSentiment, 50);
    const baseDelta = ((media - 50) / 100) * 0.4;
    const conflict = team.managerConflict || team.managerConflictState || {};
    const inCrisis = hasStreak(team._recentResults, false, 3) || numeric(conflict.crisisStage, 0) >= 1;
    const crisisMultiplier = !inCrisis ? 1 : (media >= 70 ? 0.7 : media <= 35 ? 1.3 : 1);
    const crisisDrag = inCrisis ? -1 * crisisMultiplier : 0;
    const totalDelta = roundDelta(baseDelta + crisisDrag);
    const before = numeric(team.fanRatio, 50);
    team.fanRatio = roundDelta(clamp(before + totalDelta));
    return { fanDelta: roundDelta(team.fanRatio - before), crisisMultiplier };
  }

  return {
    ensurePressState,
    TONES,
    MEDIA_DAYS,
    buildBriefing,
    answerQuestion,
    getMetrics,
    processDaily,
    notifyBigSigning,
    settlePromises,
    delegateBriefing,
    applyWeeklyMediaInfluence,
    previewOptionEffects
  };
});

