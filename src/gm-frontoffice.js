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
        add(`${yr}-11-05`, "2차 드래프트 보호명단 제출", "35인 보호선수 명단 최종 확정 기간 (11/5~11/10)", "WINDOW", "offseason", "draft2");
        add(`${yr}-11-11`, "2차 드래프트 본 지명", "1~3R 순번제 지명 개막 (11/14 마감)", "DEADLINE", "offseason", "draft2");
      }
      // [요청·규정] FA 시즌 캘린더 — 11/1 스토브리그 개시(한국시리즈 종료) · 11/5 공시 · 11/6 협상 개시
      add(`${yr}-11-01`, "스토브리그 개시 · FA 시즌 오픈", "한국시리즈 종료 — FA 시장 준비 기간", "EVENT", "offseason", "fa");
      add(`${yr}-11-05`, "FA 공시", "자격 취득 선수 전원 명단 공표 · 시즌 정산(FA 연차·계약연수 반영)", "DEADLINE", "offseason", "fa");
      add(`${yr}-11-06`, "FA 협상 개시", "원소속구단 우선협상(공시 후 7일) — 이후 전 구단 자유협상", "WINDOW", "offseason", "fa");
      add(`${yr}-11-01`, "MLB 포스팅 기간 시작", "12/5까지 · OVR 90+ 또는 능력치 95+ · 7시즌+", "WINDOW", "offseason", "posting");
      add(`${yr}-11-18`, "보류선수 명단 제출 마감", "2027 개정 KBO 규약 제56조 (11/25→11/18) · 11/24 비활동기간 개시", "DEADLINE", "offseason", "salary");
      add(`${yr}-12-10`, "예산 상한 심사 · 상무 정기 입대", "상한 초과 시 제재금 · 3회 연속 초과 시 1R 지명권 하락", "DEADLINE", "offseason", "nonfa"); // [복잡도 1차] 구용어 통일
      if (!(off && off.isStoveStepDone && off.isStoveStepDone(context, "salary", yr))) {
        add(`${yr}-01-10`, "연봉 중재 신청 마감 (18:00)", "KBO 규약 제75조 · 3년차 이상 미합의 보류선수 중재 신청 기한", "DEADLINE", "offseason", "salary");
      }
      add(`${yr}-01-15`, "FA 시장 마감", "미계약 FA는 AI 구단 입찰로 정리", "DEADLINE", "offseason", "fa");
      if (Array.isArray(context.pendingArbitrationCases) && context.pendingArbitrationCases.length > 0) {
        add(`${yr}-01-23`, "연봉 중재위원회 판정 마감", "2027 개정 KBO 규약 (1/30→1/23) · 중재 접수 건 최종 판정", "DEADLINE", "offseason", "salary");
      }
      if (!(off && off.isStoveStepDone && off.isStoveStepDone(context, "salary", yr))) {
        add(`${yr}-01-24`, "연봉 협상 최종 확정 마감 (선수계약 승인)", "2027 개정 KBO 규약 제44조 (1/31→1/24) · 미계약 시 1/25부터 보류수당 · 미처리 시 자동 체결", "DEADLINE", "offseason", "salary");
      }
      if (!(off && off.isStoveStepDone && off.isStoveStepDone(context, "foreign", yr))) {
        add(`${yr}-01-24`, "외국인 계약 마감", "2027 개정 규약 (1/31→1/24) · 1/25 참가활동기간 개시 전 마무리", "DEADLINE", "offseason", "foreign");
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
      // [2027 개정 KBO 규약] 11/5 FA 공시 → 11/18 보류명단 마감 → 1/10 중재 신청 → 1/23 중재 판정 → 1/24 연봉·외국인 최종 확정 → 1/25 활동 개시
      { key: "salary", label: "연봉 재계약 · 선수계약 승인 (1/24 마감)", start: `${prevY}-11-05`, end: `${K}-01-24`, isDone: done("salary"), target: { tab: "offseason", sub: "salary" } },
      { key: "faPriority", label: "FA 원소속 우선협상", start: `${prevY}-11-06`, end: priorityEnd, isDone: faOpenNow, target: { tab: "offseason", sub: "fa" } },
      { key: "faOpen", label: "FA 자유협상", start: priorityEnd, end: `${K}-01-15`, isDone: false, target: { tab: "offseason", sub: "fa" } },
      { key: "foreign", label: "외국인 · 아시아쿼터 계약 (1/24 마감)", start: `${prevY}-11-05`, end: `${K}-01-24`, isDone: done("foreign"), target: { tab: "offseason", sub: "foreign" } },
      { key: "foreignIntent", label: "외국인 재계약 의사 · 보류명단 (11/18 마감)", start: `${prevY}-11-12`, end: `${prevY}-11-18`, isDone: done("foreign"), target: { tab: "offseason", sub: "foreign" } },
      { key: "camp", label: "참가활동기간 · 스프링캠프 (1/25 개시)", start: `${K}-01-25`, end: `${K}-03-21`, isDone: false, target: { tab: "offseason", sub: "camp" } }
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
    const g = gm();
    if (g && g.Events && typeof g.Events.buildAllStarGame === "function") {
      return g.Events.buildAllStarGame(context);
    }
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
  const ONE_OFF_TASKS = new Set(["DRAFT_WEEK", "STOVE_LEAGUE_RENEWAL_FA", "FOREIGN_6WK_ACTION", "PROTECTION_LIST_SUBMIT", "FA_COMPENSATION_CHOICE", "WAIVER_CLAIM_AVAILABLE", "AI_TRADE_OFFER", "APPOINT_HEADS"]);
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

  // 시기별 조언 (달력 기준, 같은 시기에는 같은 조언이 나오지만 날짜가 지나면 바뀐다 — 스프링캠프 시즌은 실제 KBO 단장 의무 체크리스트 연동)
  function seasonalAdvice(context) {
    const d = String(context.currentDate);
    const m = Number(d.slice(5, 7));
    const day = Number(d.slice(8, 10));
    const g = (typeof KBO_GM !== "undefined" && KBO_GM) || (typeof globalThis !== "undefined" && globalThis.KBO_GM) || {};
    const team = context && context.getUserTeam ? context.getUserTeam() : null;
    const out = [];
    const add = (id, title, desc, target, badge, quickActionLabel, extra) =>
      out.push({ id, title, desc, target, kind: "SEASONAL", badge: badge || "", quickActionLabel: quickActionLabel || "", ...(extra || {}) });
    const isSpringSeason = m === 1 || m === 2 || (m === 3 && day < 22);

    // 0) 대기 중인 기자회견 최우선 노출 (홍보실 서브탭에 숨지 않도록 단장실 첫 화면으로 끌어올림)
    if (team && team.pressState && team.pressState.pendingBriefing) {
      const pb = team.pressState.pendingBriefing;
      add(
        "ADV_PRESS_BRIEFING",
        `[기자회견 대기] ${pb.title || "언론 브리핑"} (마감 ${pb.deadline || "-"})`,
        "취재진이 단장의 공식 입장을 기다리고 있습니다. 답변 톤에 따라 팬심·언론 여론·구단주·감독 신임이 움직입니다.",
        { tab: "pennant", pennantSub: "press" },
        "긴급 언론 대응",
        "기자회견장 입장",
        { briefingId: pb.id }
      );
    }

    // 0-b) 사기 저하 · 트레이드 요구 · FA 임박 주전 선수 1:1 면담 권유
    if (team) {
      const allOwn = team.getAllPlayers ? team.getAllPlayers() : [...(team.roster1G || []), ...(team.roster2G || [])];
      const dh = g.DeptHeads;
      const canTalk = (p) => !dh || typeof dh.getPlayerOneOnOneCooldown !== "function" || Boolean(dh.getPlayerOneOnOneCooldown(context, p.id).canMeet);
      const toFaOf = (p) => Math.max(0, 8 - (Number(p.faYears) || 0));
      const ovrOf = (p) => (typeof p.getTrueOvr === "function" ? p.getTrueOvr() : Number(p.ovr || 0));
      let pick = null;
      let pickReason = "";
      let pickScore = 0;
      for (const p of allOwn) {
        if (!p || !canTalk(p)) continue;
        const mor = Number(p.morale ?? 75);
        const isDom = p.nationality === "KOR";
        const toFa = toFaOf(p);
        const ovr = ovrOf(p);
        let score = 0;
        let reason = "";
        if (p.tradeDemand) {
          score = 100 + ovr;
          reason = "트레이드 요구 중";
        } else if (mor <= 52) {
          score = 70 + (55 - mor) + (p.status === "1GUN" ? 15 : 0);
          reason = `사기 저하 (${Math.round(mor)})`;
        } else if (isDom && toFa <= 1 && ovr >= 75 && !p._faLoyaltyBonus && !p.isMultiYearExtended) {
          score = 50 + ovr * 0.4;
          reason = "FA 임박 주전 · 잔류 호감 확보";
        }
        if (score > pickScore) {
          pickScore = score;
          pick = p;
          pickReason = reason;
        }
      }
      if (pick) {
        add(
          "ADV_PLAYER_ONEONONE",
          `선수 1:1 면담 권유 — ${pick.name}(${pick.pos}) · ${pickReason}`,
          pick.tradeDemand
            ? "트레이드 요구 중인 선수를 단장실로 불러 신뢰를 표명하면 불만을 진정시킬 수 있습니다."
            : pickReason.includes("FA")
              ? "FA 직전 주전 선수와 1:1 면담으로 신뢰를 전하면 재계약·비FA 협상 시 잔류 호감 보너스가 적용됩니다."
              : "사기가 떨어진 선수를 단장실로 불러 멘탈 케어 또는 역할 신뢰를 전달하세요.",
          { tab: "roster", sub: pick.status === "2GUN" ? "2GUN" : "1GUN" },
          "선수단 관리",
          "1:1 면담 열기",
          { playerId: pick.id }
        );
      }
    }

    if (isSpringSeason && team) {
      const allP = team.getAllPlayers ? team.getAllPlayers() : [...(team.roster1G || []), ...(team.roster2G || [])];
      const mkt = g.Economy && typeof g.Economy.getMarketingSummary === "function" ? g.Economy.getMarketingSummary(context, team) : null;

      // 1) 1월 연봉중재위원회 & 미계약 선수 · 연봉 협상 최종 확정 마감(1/24)
      const arbPlayers = allP.filter((p) => p && p.arbitrationPending);
      if (m === 1 && arbPlayers.length > 0) {
        add(
          "ADV_SPRING_ARBITRATION",
          `1월 연봉중재위원회 · 미계약 선수 ${arbPlayers.length}명 정리 (${arbPlayers[0].name} 등)`,
          "1월 10일 중재 신청 마감 · 1월 23일 연봉중재위 판정 · 1월 24일 선수계약 승인 마감 전까지 정리해 보류수당(1/25 기준)·캠프 불참을 막으세요.",
          { tab: "manager", managerFace: "archetype" },
          "스프링캠프 의무"
        );
      }
      if (m === 1 && day <= 24 && !(g.Offseason && g.Offseason.isStoveStepDone && g.Offseason.isStoveStepDone(context, "salary", context.currentYear))) {
        const beforeLen = out.length;
        add(
          "ADV_SALARY_DEADLINE",
          `연봉 협상 최종 확정 마감 D-${Math.max(0, 24 - day)} (1월 24일 · 선수계약 승인)`,
          "2027 개정 KBO 규약 제44조에 따라 1월 24일까지 연봉 계약을 확정해야 합니다. 미처리 시 1/24 자동 체결, 미계약 보류선수는 1/25부터 보류수당이 발생합니다.",
          { tab: "offseason", sub: "salary" },
          "규약 마감"
        );
        if (out.length > beforeLen) out.unshift(out.pop());
      }

      // 1-b) 시즌 개막 공약 선언 (2~3월 개막 전, 당해 미선언 시)
      const pledge = team.seasonPledge && team.seasonPledge.year === context.currentYear ? team.seasonPledge : null;
      if ((m === 2 || (m === 3 && day < 22)) && !pledge) {
        add(
          "ADV_SPRING_PLEDGE",
          `${context.currentYear} 시즌 개막 공약 선언 (가을야구 · 5할 승률 · 유망주 육성)`,
          "구단주·팬 앞에서 올 시즌 목표를 공약하세요. 올스타 중간 평가와 시즌 말 결산에서 달성 여부에 따라 예산·신임도가 갈립니다.",
          { tab: "pennant", sub: "career" },
          "스프링캠프 의무"
        );
      }

      // 2) 메인 스폰서 · 구장 광고 계약 (미확정 시)
      if (!mkt || !mkt.sponsorLocked) {
        add(
          "ADV_SPRING_SPONSOR",
          "메인 스폰서 · 구장 광고 계약 체결",
          "개막 전 메인 스폰서(안정형·성적 연동형·흥행 연동형)와 구장 펜스·전광판 광고 계약을 확정하세요. 정규시즌 4주차 이후엔 변경할 수 없습니다.",
          { tab: "facilities", facFace: "stadium" },
          "스프링캠프 의무"
        );
      }

      // 3) 코칭스태프 보직 점검 & 현장 보강 요청 합의 (해당 시즌 응답 전)
      const rgm = team.realisticGMState;
      const seasonKey = String(context.currentYear || 2026);
      const responded = rgm && rgm.staffProposalResponses && rgm.staffProposalResponses[seasonKey];
      if (!responded || Object.keys(responded).length === 0) {
        add(
          "ADV_SPRING_COACHING",
          "코칭스태프 보직 점검 · 현장 보강 요청 합의",
          "스프링캠프 합류 전 1·2군 코칭스태프 구성과 감독·투수·타격코치의 보강 요청(수락/보류)을 정리해 시즌 중 현장 갈등을 예방하세요.",
          { tab: "manager", managerFace: "archetype" },
          "스프링캠프 의무"
        );
      }

      // 4) 스프링캠프 장소 · 훈련 방향 확정 (1~2월, 당해 캠프 미확정 시)
      const campSt = context.springCampState || context.activeSpringCamp;
      const campReady = Boolean(campSt && (campSt.year === context.currentYear || campSt.isActive || campSt.completed));
      if ((m === 1 || m === 2) && !campReady) {
        add(
          "ADV_CAMP",
          "스프링캠프 장소 · 훈련 방향 확정 (참가활동기간 1/25~)",
          "KBO 참가활동기간(1월 25일 개시)에 맞춰 1·2차 스프링캠프 장소(해외/국내)와 팀 중점 훈련 과제를 확정하세요.",
          { tab: "offseason", sub: "camp" },
          "스프링캠프 의무"
        );
      }

      // 5) 주장(캡틴) 선임 & 선수단 캠프 미팅 (당해 미선임 시)
      if (team.captainYear !== context.currentYear) {
        add(
          "ADV_SPRING_CAPTAIN",
          `${context.currentYear} 시즌 주장(캡틴) 선임 · 선수단 캠프 미팅`,
          "스프링캠프 출국 전 베테랑 주장을 선임하고 선수단 미팅을 열어 1군 사기(+4)와 프런트 신뢰도(+3)를 결집하세요.",
          { tab: "roster", sub: "1GUN" },
          "스프링캠프 의무",
          "주장 선임 & 미팅"
        );
      }

      // 6) 외국인 선수 3명 · 아시아쿼터 계약 및 캠프 합류 점검 (슬롯 미달 시)
      const foreignCnt = allP.filter((p) => p && p.nationality !== "KOR" && !p.isAsianQuarter).length;
      const asianCnt = allP.filter((p) => p && p.isAsianQuarter).length;
      if (foreignCnt < 3 || asianCnt < 1) {
        add(
          "ADV_SPRING_FOREIGN",
          `외국인 선수(${foreignCnt}/3) · 아시아쿼터(${asianCnt}/1) 캠프 합류 점검`,
          "스프링캠프 출국 전 외국인 선수 3명과 아시아쿼터 1명의 계약·메디컬·비자 절차를 마무리해 개막 로스터 공백을 막으세요.",
          { tab: "offseason", sub: "foreign" },
          "스프링캠프 의무"
        );
      }

      // 7) 소속선수 정원(65명) · 육성선수 등록 점검 (당해 미점검 시)
      const regCnt = (team.roster1G ? team.roster1G.length : 0) + (team.roster2G ? team.roster2G.length : 0);
      const devCnt = team.rosterDev ? team.rosterDev.length : 0;
      if (team._roster65CheckedYear !== context.currentYear) {
        add(
          "ADV_SPRING_ROSTER65",
          `소속선수 정원(${regCnt}/65명) · 육성선수(${devCnt}명) 등록 점검`,
          regCnt > 65
            ? `KBO 소속선수 정원(65명)을 ${regCnt - 65}명 초과했습니다. 개막 전 2군 일부를 육성선수로 전환해 등록 규정을 맞추세요.`
            : `현재 소속선수 ${regCnt}/65명(육성 ${devCnt}명)입니다. 개막 전 KBO 선수단 등록 명단을 최종 확정하세요.`,
          { tab: "roster", sub: "2GUN" },
          "스프링캠프 의무",
          regCnt > 65 ? "65명 정원 자동 조정" : "등록 점검 완료"
        );
      }

      // 8) 신인·2군 유망주 캠프 맞춤 훈련 과제 지정 (1~2월, 미지정자 있을 때)
      const fPool = [...(team.roster2G || []), ...(team.rosterDev || [])];
      const unassignedDev = fPool.filter((p) => p && !p.trainingFocus).length;
      if ((m === 1 || m === 2) && unassignedDev > 0) {
        add(
          "ADV_SPRING_DEV_CAMP",
          `신인·2군 유망주 캠프 맞춤 훈련 과제 지정 (${unassignedDev}명 미지정)`,
          "캠프 기간 유망주별 핵심 과제(구속·제구·신구종·선구안·파워)를 배정하면 시즌 성장 속도가 +25% 빨라집니다.",
          { tab: "roster", sub: "2GUN" },
          "스프링캠프 의무",
          "맞춤훈련 일괄 배정"
        );
      }

      // 9) 동계 R&D 인프라(재활센터·바이오메카닉스 랩) 증축 점검 (1~2월)
      const fac = g.Extensions && typeof g.Extensions.ensureTeamFacilities === "function" ? g.Extensions.ensureTeamFacilities(team) : team.facilities;
      const canUpFac = fac && (fac.rehabCenter < 5 || fac.biomechLab < 5 || fac.scoutHq < 5);
      if ((m === 1 || m === 2) && canUpFac && team.getAvailableBudget && team.getAvailableBudget() >= 375000) {
        add(
          "ADV_SPRING_FACILITIES",
          "동계 R&D 인프라(재활센터·바이오메카닉스) 증축 점검",
          `여유 예산(${(team.getAvailableBudget() / 10000).toFixed(1)}억)으로 개막 전 시설을 증축해 부상 예방과 성장 버프를 확보하세요.`,
          { tab: "facilities", facFace: "rnd" },
          "스프링캠프 의무"
        );
      }

      // 10) 개막 티켓 가격 정책 · 유니폼 스토어/스페셜 유니폼 확정 (2~3월 개막 전)
      if ((m === 2 || (m === 3 && day < 22)) && mkt && (!mkt.directStore || (mkt.specialRemaining || 0) > 0) && team._springTicketCheckedYear !== context.currentYear) {
        add(
          "ADV_SPRING_TICKET_MD",
          "개막 티켓 가격 정책 · 유니폼 스토어/스페셜 유니폼 확정",
          "시범경기 전 홈 티켓 정책과 직영 스토어(수익률 15%→28%)·개막 스페셜 유니폼 출시 여부를 결정하세요.",
          { tab: "facilities", facFace: "stadium" },
          "스프링캠프 의무",
          "마케팅 점검 완료"
        );
      }

      // 11) 구단 출정식 · 팬 페스트 개최 (2~3월 개막 전, 당해 미개최 시)
      if ((m === 2 || (m === 3 && day < 22)) && team._fanFestYear !== context.currentYear) {
        add(
          "ADV_SPRING_FANFEST",
          `${context.currentYear} 시즌 구단 출정식 · 팬 페스트 개최`,
          "개막 직전 팬 출정식을 개최(0.5억)해 팬심(+3.5)과 구단주 신임도(+2), 개막전 흥행 열기를 끌어올리세요.",
          { tab: "facilities", facFace: "stadium" },
          "스프링캠프 의무",
          "출정식 개최 (0.5억)"
        );
      }

      // 12) 개막 29인 엔트리 · 5선발 로테이션 최종 확정 (3월 1일~21일)
      if (m === 3 && day < 22) {
        add(
          "ADV_OPENING",
          "개막 29인 엔트리 · 5선발 로테이션 최종 확정",
          "시범경기 결과를 바탕으로 개막전 29명 엔트리와 선발 로테이션·필승조 보직을 최종 확정하세요.",
          { tab: "roster", sub: "1GUN" },
          "스프링캠프 의무"
        );
      }

      // [UX·온보딩] 1~3월 스프링캠프 의무 항목이 한꺼번에 최대 12종 쏟아지는 인지 부하 완화:
      // 시기별 핵심 순서를 유지하면서 동시에 노출되는 '스프링캠프 의무' 카드는 상위 4건으로 압축한다.
      // (1건을 처리하면 다음 항목이 자동으로 올라오며, '규약 마감' 카드는 상한에서 제외)
      const SPRING_MAX_VISIBLE = 4;
      let springShown = 0;
      const compacted = [];
      for (let i = 0; i < out.length; i++) {
        const item = out[i];
        if (item && item.priority === "스프링캠프 의무") {
          if (springShown < SPRING_MAX_VISIBLE) {
            springShown += 1;
            compacted.push(item);
          }
        } else {
          compacted.push(item);
        }
      }
      out.length = 0;
      compacted.forEach((item) => out.push(item));
    } else if (m === 1 || m === 2) {
      add("ADV_CAMP", "스프링캠프 전 코치진과 캠프 장소를 정하세요", "캠프 장소·훈련 방향에 따라 시즌 초 컨디션과 성장이 달라집니다.", { tab: "offseason", sub: "camp" });
    } else if (m === 3 && day < 22) {
      add("ADV_OPENING", "개막 엔트리를 점검하세요", "29명 엔트리와 선발 로테이션을 개막 전에 확정하세요.", { tab: "roster", sub: "1GUN" });
    }

    // ── [시즌 중 · 스토브리그 단장 직접 결재 7종] ──
    if (team) {
      const year = context.currentYear || Number(String(context.currentDate || "2027").slice(0, 4));
      const allP = team.getAllPlayers ? team.getAllPlayers() : [...(team.roster1G || []), ...(team.roster2G || [])];
      const r1 = team.roster1G || [];
      const rgm = team.realisticGMState || {};

      // 1) 시즌 중 외국인 선수 교체 결단 (4~9월: 부진 URGENT · 성적 부진 · 14일 이상 부상 시, 스카우트 대체 후보 3인 추천)
      if (m >= 4 && m <= 9) {
        const isStrugglingForeign = (p) => {
          if (!p || p.nationality === "KOR" || p.isAsianQuarter) return false;
          if (p.foreignStatus && p.foreignStatus.replaceSignal === "URGENT") return true;
          if (p.injury && (p.injury.daysLeft || 0) >= 14) return true;
          const rec = p.rec || {};
          if (p.type === "pitcher" && (rec.ip || 0) >= 35) {
            const era = ((rec.er || 0) * 9) / Math.max(1, rec.ip);
            if (era >= 5.8) return true;
          }
          if (p.type === "batter" && (rec.pa || 0) >= 120) {
            const avg = (rec.h || 0) / Math.max(1, rec.ab || 1);
            if (avg <= 0.215) return true;
          }
          return false;
        };
        const fIssues = allP.filter(isStrugglingForeign);
        if (fIssues.length > 0) {
          const targetF = fIssues[0];
          const usedRepl =
            team.seasonForeignRepl && Number(team.seasonForeignRepl.year) === year
              ? Number(team.seasonForeignRepl.foreign) || 0
              : 0;
          const remainRepl = Math.max(0, 2 - usedRepl);
          const is6Wk = Boolean(targetF.injury && targetF.injury.active && (targetF.injury.daysLeft || 0) >= 42);
          const cands =
            g.Offseason && typeof g.Offseason.getRecommendedForeignCandidates === "function"
              ? g.Offseason.getRecommendedForeignCandidates(context, targetF.type, 3)
              : [];
          const candTxt = cands.length
            ? `스카우트 추천 대체: ${cands.map((c, i) => `${i + 1}) ${c.name}(${c.pos}·추정 ${c.ovrRange})`).join(" / ")} · 잔여 교체권 ${remainRepl}/2`
            : `부진 또는 장기 부상 외국인 선수에 대해 웨이버 공시 후 대체 외국인 영입을 결정하세요. (잔여 교체권 ${remainRepl}/2)`;
          const beforeLen = out.length;
          add(
            "ADV_SEASON_FOREIGN_REPLACE",
            `외국인 교체 긴급 결재 — ${targetF.name}(${targetF.pos})${fIssues.length > 1 ? ` 외 ${fIssues.length - 1}명` : ""}`,
            candTxt,
            { tab: "scouting", sub: "foreign" },
            "스카우트 긴급",
            is6Wk ? "6주 부상 대체 영입" : remainRepl > 0 && cands.length > 0 ? "1순위 대체 외국인 교체" : ""
          );
          if (out.length > beforeLen) out.unshift(out.pop());
        }
      }

      // 2) 트레이드 데드라인(7월 31일) 노선 선언 (6~7월)
      if ((m === 6 || m === 7) && team._deadlineStanceYear !== year) {
        add(
          "ADV_TRADE_DEADLINE_STANCE",
          "7/31 트레이드 데드라인 노선 선언 (바이어 · 유지 · 셀러)",
          "현재 순위에 맞춰 윈나우(바이어)/유지/리빌딩(셀러) 노선을 공식 선언해 트레이드팀·스카우팅팀과 구단주 기대치를 정렬하세요.",
          { tab: "offseason", sub: "trade" },
          "단장 직결",
          "순위 기준 노선 선언"
        );
      }

      // 2-b) 올스타 브레이크 구단주 공약 중간 평가 (7/15~8/31, 당해 공약 선언 시)
      const curPledge = team.seasonPledge && team.seasonPledge.year === year ? team.seasonPledge : null;
      if (curPledge && !curPledge.midReviewDone && ((m === 7 && day >= 15) || m === 8)) {
        add(
          "ADV_MIDSEASON_PLEDGE_REVIEW",
          `올스타 브레이크 구단주 중간 평가 — '${curPledge.label}' 점검`,
          "전반기 성적과 공약 이행 진척도를 구단주에게 보고하세요. 순항 중이면 후반기 보강 지원금과 신임 보너스를 받습니다.",
          { tab: "pennant", sub: "career" },
          "단장 직결",
          "중간 평가 보고"
        );
      }

      // 3) 핵심 주력 부상 복귀 · 투구수/이닝 관리 최종 결정 (4~9월, 월 1회)
      const ymKey = `${year}-${m}`;
      if (m >= 4 && m <= 9 && team._medicalReviewMonth !== ymKey) {
        const injuredKey = r1.filter((p) => p && p.injury && (p.injury.daysLeft || 0) > 0);
        const heavyPitchers = r1.filter((p) => p && p.type === "pitcher" && p.seasonStats && (p.seasonStats.ip || 0) >= 95);
        if (injuredKey.length > 0 || heavyPitchers.length > 0) {
          const targetName = injuredKey[0] ? injuredKey[0].name : heavyPitchers[0].name;
          add(
            "ADV_SEASON_MEDICAL_LOAD",
            `핵심 주력 부상 복귀 · 이닝/투구수 관리 결정 (${targetName} 등)`,
            "현장은 조기 복귀·연투를 원하고 메디컬은 휴식을 권고합니다. 단장 직권으로 보호 프로토콜을 결재해 큰 부상을 예방하세요.",
            { tab: "roster", sub: "1GUN" },
            "단장 직결",
            "메디컬 보호 결재"
          );
        }
      }

      // 4) 시즌 중 비FA 다년계약 선제 협상 (5~11월: FA 임박 핵심 국내 스타 있을 때)
      if (m >= 5 && m <= 11) {
        const isLocked = (p) => Boolean(p && ((p.contractYears || 1) > 1 || (p.nonFAContract && p.nonFAContract.active)));
        const nonFaCands = r1
          .filter(
            (p) =>
              p &&
              p.nationality === "KOR" &&
              !isLocked(p) &&
              typeof p.getTrueOvr === "function" &&
              p.getTrueOvr() >= 76 &&
              ((p.faYearsLeft != null && p.faYearsLeft <= 1) || p.fa2026Grade)
          )
          .sort((a, b) => b.getTrueOvr() - a.getTrueOvr());
        if (nonFaCands.length > 0) {
          add(
            "ADV_SEASON_NONFA_EXT",
            `비FA 다년계약 선제 협상 (${nonFaCands[0].name} 등 ${nonFaCands.length}명)`,
            "핵심 예비 FA 선수가 시장에 나가기 전 비FA 다년계약으로 선제 잔류를 추진하세요.",
            { tab: "offseason", sub: "nonfa" },
            "단장 직결"
          );
        }
      }

      // 5) 포스트시즌 종료 직후 구단주 시즌 결산 보고 & 내년 예산 협상 (10~11월, 실제 시즌 경기 소화 후)
      const myStanding = Array.isArray(context.standings) ? context.standings.find((s) => s && s.teamId === team.id) : null;
      const playedSeason = Boolean(year > 2026 || (myStanding && ((myStanding.w || 0) + (myStanding.l || 0) + (myStanding.d || 0)) > 0));
      if ((m === 10 || m === 11) && playedSeason && team._ownerBudgetReviewYear !== year) {
        add(
          "ADV_OFFSEASON_OWNER_BUDGET",
          `${year} 시즌 구단주 결산 보고 · 내년 예산 협상`,
          "올 시즌 성적과 흥행 결과를 구단주에게 보고하고 내년 스토브리그·FA 운영 예산을 직접 확보하세요.",
          { tab: "pennant", sub: "career" },
          "스토브리그 직결",
          "결산 보고 & 예산 협상"
        );
      }

      // 6) 감독·수석코치 재신임 / 경질 및 새 사령탑 면접 (10~12월, 실제 시즌 경기 소화 후)
      if ((m === 10 || m === 11 || m === 12) && playedSeason && team._managerReviewYear !== year) {
        const mgrName = (team.coachingStaff && team.coachingStaff.manager && team.coachingStaff.manager.name) || "1군 감독";
        const mgrTrust = (team.managerConflictState && team.managerConflictState.managerTrust) ?? 65;
        add(
          "ADV_OFFSEASON_MANAGER_REVIEW",
          `${mgrName} 감독 재신임 / 경질 · 차기 사령탑 철학 점검`,
          mgrTrust <= 20
            ? "감독 신임도가 위기 수준입니다. 코칭스태프 면에서 경질 및 새 사령탑 철학 선임을 결정하세요."
            : "시즌을 마감하며 현 감독의 재신임 또는 야구 철학(육성·윈나우·데이터) 재정립을 확정하세요.",
          { tab: "manager", managerFace: "archetype" },
          "스토브리그 직결",
          mgrTrust <= 20 ? "" : "현 감독 재신임 확정"
        );
      }

      // 7) 보류선수 명단(11월 18일 · 2027 개정) · 2차 드래프트 35인 보호 · 은퇴 선수 예우 확정 (11월)
      if (m === 11 && team._reserveRetireReviewYear !== year) {
        const vets = allP.filter((p) => p && p.nationality === "KOR" && (p.age || 0) >= 36);
        add(
          "ADV_OFFSEASON_RESERVE_RETIRE",
          `보류선수 명단(11/18 마감) · 35인 보호 · 은퇴 예우 확정${vets.length ? ` (베테랑 ${vets.length}명)` : ""}`,
          "2027 개정 규약(11/25→11/18)에 맞춰 보류선수 명단, 2차 드래프트 35인 보호명단, 베테랑 은퇴식·코치 연수 예우를 최종 확정하세요.",
          { tab: "offseason", sub: "nonfa" },
          "스토브리그 직결",
          "은퇴 예우 · 명단 확정"
        );
      }
    }

    if (m >= 4 && m <= 6) add("ADV_EARLY", "시즌 초 기록을 보고 1군 승격 후보를 고르세요", "2군 성적이 좋은 유망주는 1군 경험으로 더 빨리 큽니다.", { tab: "roster", sub: "2GUN" });
    if (m === 7 && (!team || team._deadlineStanceYear === (context.currentYear || 2027))) {
      add("ADV_TRADE_DEADLINE", "7월 말 트레이드 마감 전 보강을 검토하세요", "순위 경쟁 중이라면 부족한 포지션을, 처졌다면 유망주 확보를 노릴 때입니다.", { tab: "offseason", sub: "trade" });
    }
    if (m === 8 || (m === 9 && day < 23)) {
      const top3 =
        team && g.Draft && typeof g.Draft.getRecommendedPicks === "function"
          ? g.Draft.getRecommendedPicks(context, team.id, 3, 1)
          : [];
      if (top3.length > 0) {
        const summary3 = top3
          .map((c, idx) => `${idx + 1}순위 ${c.name}(${c.pos}·추정 ${c.ovrRange || c.perceivedOvr})`)
          .join(" / ");
        // 9월 드래프트 직전에는 1R 후보 브리핑을 최상단에 노출
        const beforeLen = out.length;
        add(
          "ADV_DRAFT_PREP",
          `신인 드래프트 1R 유력 후보 3인 브리핑 (${m === 9 ? `D-${23 - day}` : "사전 점검"})`,
          `${summary3} — 워룸에서 최종 조사도와 지명 방침을 확정하세요.`,
          { tab: "offseason", sub: "draft" },
          m === 9 && day >= 10 ? "드래프트 직전" : "스카우트 브리핑"
        );
        if (m === 9 && out.length > beforeLen) out.unshift(out.pop());
      } else {
        add("ADV_DRAFT_PREP", "드래프트 방침과 스카우트 파견을 점검하세요", "청소년 대표 직관과 스카우트 조사도가 지명 정확도를 좌우합니다.", { tab: "offseason", sub: "draft" });
      }
    }
    const curYear = Number(context.currentYear) || 2027;
    // 가을야구(포스트시즌) 단장실 집중 연출 — 1) 진출 시 엔트리 최종 결재 / 2) 종료 후 우승 보너스·결산 보고
    if (team && (m === 10 || m === 11)) {
      const psReport = (Array.isArray(context.postseasonHistory) ? context.postseasonHistory : []).find(
        (h) => h && Number(h.year) === curYear
      );
      if (psReport && psReport.userTeamPayout && team._psResultSettledYear !== curYear) {
        const isChamp = psReport.championTeamId === team.id;
        const pay = psReport.userTeamPayout;
        const beforeLen = out.length;
        add(
          "ADV_PS_RESULT_SETTLE",
          isChamp
            ? `한국시리즈 통합 우승 포상 · 단장실 결산${psReport.ksMvp ? ` (MVP ${psReport.ksMvp.name})` : ""}`
            : `가을야구 결산 보고 — ${pay.finalStage} (배당 +${pay.dividendEok}억)`,
          isChamp
            ? `포스트시즌 배당금 +${pay.dividendEok}억 반영 완료! 구단주 우승 보너스(+15억)·명성(+6)·팬 축승회 효과를 최종 수령하세요.`
            : `가을야구 여정을 마쳤습니다. 구단주에게 단기전 리뷰를 보고하고 차기 시즌 보강 지원금(+5억)과 팬 감사 인사를 마무리하세요.`,
          { tab: "pennant", sub: "career" },
          isChamp ? "우승 포상" : "가을야구 결산",
          isChamp ? "우승 보너스 수령" : "가을야구 결산 보고"
        );
        if (out.length > beforeLen) out.unshift(out.pop());
      } else if (m === 10 && !psReport && team._psEntryApprovedYear !== curYear) {
        const stRow = (Array.isArray(context.standings) ? context.standings : []).find((s) => s && s.teamId === team.id);
        const rankNow = stRow ? Number(stRow.rank) || 10 : 10;
        const inLivePS = Boolean(
          context.postseasonLive &&
            Array.isArray(context.postseasonLive.seeds) &&
            context.postseasonLive.seeds.some((s) => s && s.teamId === team.id)
        );
        if (inLivePS || rankNow <= 5 || team.postseasonClinched || team.postseasonQualified) {
          const beforeLen = out.length;
          add(
            "ADV_PS_ENTRY_LOCK",
            `가을야구 포스트시즌 엔트리 최종 결재 (${rankNow <= 5 ? `${rankNow}위 시드` : "진출 확정"})`,
            "1군 출장 엔트리와 단기전 투수·대타 운용을 최종 승인하세요. (결재 시 1군 체력 +6 · 사기 +5 · 감독 신임 +3)",
            { tab: "roster", sub: "1GUN" },
            "가을야구 직결",
            "PS 엔트리 최종 승인"
          );
          if (out.length > beforeLen) out.unshift(out.pop());
        }
      }
    }
    if (
      team &&
      m === 11 &&
      day <= 14 &&
      g.Extensions &&
      typeof g.Extensions.isBiennialDraftYear === "function" &&
      g.Extensions.isBiennialDraftYear(curYear) &&
      Number(context.secondaryDraftProtectLockedYear) !== curYear &&
      team._draft2RiskReviewedYear !== curYear &&
      typeof g.Extensions.buildTeam35ManProtection === "function"
    ) {
      const prot = g.Extensions.buildTeam35ManProtection(context, team);
      const riskList = (prot.exposedPool || [])
        .filter((p) => p && (Number(p.age) || 30) <= 26 && ((Number(p.potential) || 0) >= 70 || (typeof p.getTrueOvr === "function" ? p.getTrueOvr() : 0) >= 64))
        .sort((a, b) => {
          const sA = (Number(a.potential) || 70) * 0.55 + (typeof a.getTrueOvr === "function" ? a.getTrueOvr() : 60) * 0.45;
          const sB = (Number(b.potential) || 70) * 0.55 + (typeof b.getTrueOvr === "function" ? b.getTrueOvr() : 60) * 0.45;
          return sB - sA;
        })
        .slice(0, 3);
      const beforeLen = out.length;
      if (riskList.length > 0) {
        const riskTxt = riskList.map((p) => `${p.name}(${p.pos}·${p.age}세·잠재${p.potential || "-"})`).join(", ");
        add(
          "ADV_DRAFT2_LEAK_RISK",
          `2차 드래프트 35인 보호 경고 — 유출 위험 유망주 ${riskList.length}명`,
          `현재 비보호 위험: ${riskTxt} — 마감 전 보호명단을 조정하거나 유망주 우선 보호를 적용하세요.`,
          { tab: "offseason", sub: "draft2" },
          "2차 드래프트 경고",
          "유망주 우선 35인 보호"
        );
      } else {
        add(
          "ADV_DRAFT2_LEAK_RISK",
          `2차 드래프트 35인 보호명단 최종 점검 (${day <= 10 ? `D-${Math.max(0, 10 - day)}` : "진행 중"})`,
          "핵심 유망주 유출 위험은 낮습니다. 2차 드래프트 탭에서 35인 보호명단을 최종 확인하세요.",
          { tab: "offseason", sub: "draft2" },
          "2차 드래프트"
        );
      }
      if (out.length > beforeLen) out.unshift(out.pop());
    }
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
    const curM = Number(today.slice(5, 7));
    const curD = Number(today.slice(8, 10));
    const seasonalLimit = curM === 1 || curM === 2 || (curM === 3 && curD < 22) ? 6 : 4;
    const seasonal = fresh.filter((r) => r.kind === "SEASONAL").slice(0, seasonalLimit);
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
    },
    GM_BRIEFING: {
      title: "단장 긴급 언론 브리핑",
      goal: "구단 운영 방향과 현장 신뢰 확립을",
      questions: [
        "최근 구단 행보와 선수단 운영 기조에 대해 팬들과 취재진에게 직접 설명해 주시겠습니까?",
        "현장 코칭스태프와 프런트의 소통, 그리고 남은 시즌 방향성은 어떻게 잡아가고 있습니까?"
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
    // 감독 신임도 연동: 현장 감싸기(PROTECT)는 감독 신임 상승, 갈등 중 원칙론(PRINCIPLE)은 하락
    let managerTrustDelta = 0;
    const rawMgrDelta =
      toneKey === "PROTECT"
        ? (briefing.trigger === "MANAGER_CONFLICT" ? 4 : 2)
        : toneKey === "PRINCIPLE" && briefing.trigger === "MANAGER_CONFLICT"
          ? -2
          : 0;
    if (rawMgrDelta !== 0 && team.managerConflictState && typeof team.managerConflictState === "object") {
      const prevMgr = numeric(team.managerConflictState.managerTrust, 65);
      const nextMgr = clamp(prevMgr + (repeated ? Math.round(rawMgrDelta * 0.5) : rawMgrDelta));
      team.managerConflictState.managerTrust = nextMgr;
      managerTrustDelta = roundDelta(nextMgr - prevMgr);
    }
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
    briefing.responses[questionId] = { tone: toneKey, deltas, managerTrustDelta, headline, promise };
    if (isBriefingComplete(briefing)) {
      if (state.pendingBriefing === briefing) state.pendingBriefing = null;
      else state.queue = state.queue.filter((item) => item !== briefing);
    }
    state.history.push({ date, trigger: briefing.trigger, tone: toneKey, summary: option.text, deltas, managerTrustDelta });
    if (state.history.length > 40) state.history = state.history.slice(-40);
    return { ok: true, deltas, managerTrustDelta, headline, promise };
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

  const EMERGENCY_COOLDOWN_DAYS = 30;

  function getEmergencyBriefingCooldown(context, team) {
    const state = ensurePressState(team);
    if (!state || !state.cooldowns.GM_BRIEFING) return 0;
    const date = String((context && context.currentDate) || "");
    const diff = daysBetween(state.cooldowns.GM_BRIEFING, date);
    if (!Number.isFinite(diff) || diff < 0) return 0;
    return Math.max(0, EMERGENCY_COOLDOWN_DAYS - diff);
  }

  function callEmergencyBriefing(context, team) {
    const state = ensurePressState(team);
    if (!state) return { ok: false, reason: "구단 정보를 찾을 수 없습니다." };
    if (state.pendingBriefing) return { ok: false, reason: "이미 대기 중인 기자회견이 있습니다. 먼저 진행해 주세요." };
    const cd = getEmergencyBriefingCooldown(context, team);
    if (cd > 0) return { ok: false, reason: `긴급 언론 브리핑은 ${cd}일 후 다시 소집할 수 있습니다.` };
    const briefing = scheduleBriefing(context, team, "GM_BRIEFING");
    if (!briefing) return { ok: false, reason: "기자회견을 소집할 수 없습니다." };
    state.cooldowns.GM_BRIEFING = String((context && context.currentDate) || "");
    return { ok: true, briefing };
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
    previewOptionEffects,
    callEmergencyBriefing,
    getEmergencyBriefingCooldown
  };
});

/* 구단주 연말 평가 · 단장 재계약 / 경질 · 타 구단 이직 (GM 커리어) 코어 — 18모듈 계약 유지를 위해 동일 파일에 독립 네임스페이스로 배치. */
(function (root, factory) {
  const careerModule = factory(root.KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM));
  if (typeof globalThis !== "undefined") {
    globalThis.KBO_GM = Object.assign(globalThis.KBO_GM || {}, { Career: careerModule });
  }
  if (typeof window !== "undefined") {
    window.KBO_GM = Object.assign(window.KBO_GM || {}, { Career: careerModule });
  }
})(typeof globalThis !== "undefined" ? globalThis : typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const ARCHETYPE_WEIGHTS = {
    PRESTIGE: { performance: 45, finance: 15, popularity: 20, development: 10, pledge: 10 },
    MONEYBALL: { performance: 30, finance: 35, popularity: 15, development: 10, pledge: 10 },
    REBUILD: { performance: 20, finance: 20, popularity: 15, development: 35, pledge: 10 }
  };

  const ARCHETYPE_LABELS = {
    PRESTIGE: "명문 구단",
    MONEYBALL: "가성비 구단",
    REBUILD: "리빌딩 구단"
  };

  const BASE_SALARY_BY_ARCHETYPE = {
    PRESTIGE: 30000,
    MONEYBALL: 22000,
    REBUILD: 20000
  };

  const GRADE_TABLE = [
    { grade: "S", minScore: 84, trustDelta: 14, repDelta: 8 },
    { grade: "A", minScore: 70, trustDelta: 8, repDelta: 5 },
    { grade: "B", minScore: 55, trustDelta: 2, repDelta: 1 },
    { grade: "C", minScore: 40, trustDelta: -6, repDelta: -4 },
    { grade: "D", minScore: 28, trustDelta: -14, repDelta: -9 },
    { grade: "F", minScore: 0, trustDelta: -22, repDelta: -15 }
  ];

  function clamp(v, lo, hi) {
    const n = Number(v);
    if (!Number.isFinite(n)) return lo;
    return Math.max(lo, Math.min(hi, n));
  }

  function round1000(v) {
    return Math.max(10000, Math.round((Number(v) || 0) / 1000) * 1000);
  }

  function hashCode(str) {
    let h = 2166136261;
    const s = String(str || "");
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function normalizeArchetype(raw) {
    const key = String(raw || "").trim().toUpperCase();
    if (key === "PRESTIGE") return "PRESTIGE";
    if (key === "REBUILD" || key === "REBUILDING") return "REBUILD";
    return "MONEYBALL";
  }

  function getArchetypeLabel(archetype) {
    return ARCHETYPE_LABELS[normalizeArchetype(archetype)] || "가성비 구단";
  }

  function getTeamById(context, teamId) {
    if (!context || !teamId) return null;
    if (typeof context.getTeam === "function") return context.getTeam(teamId);
    const teams = Array.isArray(context.kboTeams) ? context.kboTeams : [];
    return teams.find((t) => t && t.id === teamId) || null;
  }

  function getUserTeam(context) {
    if (!context) return null;
    if (typeof context.getUserTeam === "function") return context.getUserTeam();
    return getTeamById(context, context.userTeamId);
  }

  function ensureCareerState(context) {
    if (!context) return null;
    const team = getUserTeam(context);
    const teamId = (team && team.id) || context.userTeamId || "LG";
    const teamName = (team && team.name) || teamId;
    const startYear = Number(context.currentYear) || 2025;

    if (!context.gmCareer || typeof context.gmCareer !== "object") {
      context.gmCareer = {};
    }
    const c = context.gmCareer;
    if (!Number.isFinite(Number(c.reputation))) c.reputation = 50;
    c.reputation = clamp(Math.round(Number(c.reputation)), 0, 100);
    if (!c.status) c.status = "ACTIVE";
    if (!Number.isFinite(Number(c.consecutiveF))) c.consecutiveF = 0;
    if (!Number.isFinite(Number(c.totalWins))) c.totalWins = 0;
    if (!Number.isFinite(Number(c.totalLosses))) c.totalLosses = 0;
    if (!Number.isFinite(Number(c.totalDraws))) c.totalDraws = 0;
    if (!Number.isFinite(Number(c.championships))) c.championships = 0;
    if (!Number.isFinite(Number(c.postseasons))) c.postseasons = 0;
    if (!c.currentStint || typeof c.currentStint !== "object") {
      c.currentStint = {
        teamId,
        teamName,
        startYear,
        seasons: 0,
        wins: 0,
        losses: 0,
        draws: 0,
        championships: 0,
        bestRank: null
      };
    }
    if (!Array.isArray(c.stints)) c.stints = [];
    if (!Array.isArray(c.reviews)) c.reviews = [];
    if (c.pendingDecision === undefined) c.pendingDecision = null;
    if (!Array.isArray(c.careerNews)) c.careerNews = [];
    return c;
  }

  function hasPendingDecision(context) {
    const c = context && context.gmCareer;
    return Boolean(c && c.pendingDecision && Array.isArray(c.pendingDecision.offers) && c.pendingDecision.offers.length > 0);
  }

  function getTeamStanding(context, teamId) {
    const list = Array.isArray(context && context.standings) ? context.standings : [];
    const idx = list.findIndex((r) => r && r.teamId === teamId);
    if (idx >= 0) {
      const row = list[idx];
      return {
        rank: Number(row.rank) || idx + 1,
        wins: Number(row.w ?? row.wins ?? 0) || 0,
        losses: Number(row.l ?? row.losses ?? 0) || 0,
        draws: Number(row.d ?? row.draws ?? 0) || 0
      };
    }
    const team = getTeamById(context, teamId);
    const rec = (team && team.record) || {};
    return {
      rank: 5,
      wins: Number(rec.w) || 0,
      losses: Number(rec.l) || 0,
      draws: Number(rec.d) || 0
    };
  }

  function isChampionForYear(context, teamId, year) {
    const hist = Array.isArray(context && context.postseasonHistory) ? context.postseasonHistory : [];
    return hist.some((h) => h && Number(h.year) === Number(year) && h.championTeamId === teamId);
  }

  function getPlayerOvr(p) {
    if (!p) return 0;
    if (typeof p.getTrueOvr === "function") return Number(p.getTrueOvr()) || 0;
    return Number(p.ovr) || 0;
  }

  function getTeamPlayers(team) {
    if (!team) return [];
    if (typeof team.getAllPlayers === "function") return team.getAllPlayers() || [];
    return [...(team.roster1G || []), ...(team.roster2G || []), ...(team.rosterDev || [])];
  }

  function getTeamPayroll(team) {
    if (!team) return 0;
    if (typeof team.getTotalPayroll === "function") return Number(team.getTotalPayroll()) || 0;
    return getTeamPlayers(team).reduce((acc, p) => acc + (Number(p && p.salary) || 0), 0);
  }

  function getLeagueAvgPayroll(context) {
    const teams = Array.isArray(context && context.kboTeams) ? context.kboTeams : [];
    if (!teams.length) return 3000000;
    const sum = teams.reduce((acc, t) => acc + getTeamPayroll(t), 0);
    return sum > 0 ? sum / teams.length : 3000000;
  }

  function getTeamScoutingSnapshot(team) {
    const r1 = Array.isArray(team && team.roster1G) ? team.roster1G : [];
    const avgOvr1G = r1.length
      ? Math.round((r1.reduce((acc, p) => acc + getPlayerOvr(p), 0) / r1.length) * 10) / 10
      : 0;
    const all = getTeamPlayers(team);
    const youngCoreCount = all.filter((p) => (Number(p && p.age) || 99) <= 25 && getPlayerOvr(p) >= 72).length;
    const payroll = getTeamPayroll(team);
    const estimatedBudget = Number(team && team.budget) || 0;
    const availableBudget = typeof (team && team.getAvailableBudget) === "function"
      ? Number(team.getAvailableBudget()) || 0
      : estimatedBudget - payroll;
    return { avgOvr1G, youngCoreCount, estimatedBudget, availableBudget };
  }

  function computeFinanceRatio(team, year, wins, losses, leagueAvgPayroll) {
    const payroll = getTeamPayroll(team);
    const fin = team && team.finance && Number(team.finance.year) === Number(year) && team.finance.booksClosed
      ? team.finance
      : null;
    const avail = fin && Number.isFinite(Number(fin.closingAvailable))
      ? Number(fin.closingAvailable)
      : (typeof (team && team.getAvailableBudget) === "function"
        ? Number(team.getAvailableBudget()) || 0
        : (Number(team && team.budget) || 0) - payroll);

    let budgetScore;
    if (avail <= -300000) budgetScore = 0.0;
    else if (avail < 0) budgetScore = ((avail + 300000) / 300000) * 0.40;
    else if (avail < 250000) budgetScore = 0.40 + (avail / 250000) * 0.35;
    else if (avail < 500000) budgetScore = 0.75 + ((avail - 250000) / 250000) * 0.25;
    else budgetScore = 1.0;

    const winPct = wins / Math.max(1, wins + losses);
    const payRatio = payroll / Math.max(1, leagueAvgPayroll);
    const efficiency = clamp(0.55 + (winPct - 0.5) * 1.2 + (1 - payRatio) * 0.50, 0.0, 1.0);
    return clamp(budgetScore * 0.6 + efficiency * 0.4, 0.0, 1.0);
  }

  function computeDevelopmentRatio(team, completedYear) {
    const players = getTeamPlayers(team);
    let youngActive = 0;
    let youngCore = 0;
    for (const p of players) {
      if (!p) continue;
      const careerEntry = Array.isArray(p.career)
        ? p.career.find((x) => x && Number(x.year) === Number(completedYear))
        : null;
      const age = careerEntry && Number.isFinite(Number(careerEntry.age))
        ? Number(careerEntry.age)
        : Number(p.age) || 99;
      if (age > 25) continue;

      const rec = (careerEntry && careerEntry.rec) || p.rec || {};
      const g = Number(rec.g) || 0;
      const pa = Number(rec.pa) || 0;
      const ip = Number(rec.ip) || 0;
      if (g >= 20 || pa >= 80 || ip >= 50) {
        youngActive += 1;
      }
      if (getPlayerOvr(p) >= 72) {
        youngCore += 1;
      }
    }
    const youngActiveRatio = Math.min(1, youngActive / 5);
    const youngCoreRatio = Math.min(1, youngCore / 4);
    return clamp(youngActiveRatio * 0.55 + youngCoreRatio * 0.45, 0.0, 1.0);
  }

  function computePledgeStats(team, completedYear) {
    const promises = (team && team.pressState && Array.isArray(team.pressState.promises))
      ? team.pressState.promises
      : [];
    const yrPrefix = String(completedYear);
    const settled = promises.filter((p) => {
      if (!p || (p.status !== "FULFILLED" && p.status !== "FAILED")) return false;
      const dateStr = String(p.settledDate || p.deadline || "");
      return dateStr.startsWith(yrPrefix);
    });
    const total = settled.length;
    const fulfilled = settled.filter((p) => p.status === "FULFILLED").length;
    return { total, fulfilled, ratio: total > 0 ? clamp(fulfilled / total, 0.0, 1.0) : null };
  }

  function gradeFromScore(score) {
    for (const row of GRADE_TABLE) {
      if (score >= row.minScore) return row;
    }
    return GRADE_TABLE[GRADE_TABLE.length - 1];
  }

  function buildReviewComment(archetype, grade, champion, rank, targetRank) {
    if (champion) return "한국시리즈 우승이라는 최고의 결실을 맺었습니다. 구단주와 팬 모두가 찬사를 보냅니다.";
    if (grade === "S") return `기대치를 훌쩍 뛰어넘는 시즌(${rank}위)으로 ${getArchetypeLabel(archetype)}의 모범을 보였습니다.`;
    if (grade === "A") return `목표(${targetRank}위)를 안정적으로 완수하며 구단 운영 능력을 확실히 입증했습니다.`;
    if (grade === "B") return `무난한 시즌(${rank}위)을 보냈습니다. 다음 시즌 한 단계 도약을 기대합니다.`;
    if (grade === "C") return `아쉬움이 남는 시즌(${rank}위)입니다. 구단주 요구에 맞는 개선이 필요합니다.`;
    if (grade === "D") return `목표(${targetRank}위)에서 크게 벗어난 부진(${rank}위)으로 구단주의 불만이 커졌습니다.`;
    return `총체적 부진(${rank}위)으로 구단주의 신뢰가 심각하게 훼손되었습니다.`;
  }

  function computeAnnualReview(context, completedYear) {
    const career = ensureCareerState(context);
    const team = getUserTeam(context);
    const year = Number(completedYear) || ((Number(context.currentYear) || 2026) - 1);
    const rawArch = team && team.ownerExpectation && team.ownerExpectation.archetype;
    const archetype = normalizeArchetype(rawArch);
    const weights = ARCHETYPE_WEIGHTS[archetype];
    const targetRank = Number(team && team.ownerExpectation && team.ownerExpectation.targetRank) || 5;

    const standing = getTeamStanding(context, team ? team.id : context.userTeamId);
    const rank = standing.rank;
    const wins = standing.wins;
    const losses = standing.losses;
    const draws = standing.draws;
    const champion = isChampionForYear(context, team ? team.id : context.userTeamId, year);
    const postseason = champion || rank <= 5;

    // 1) 성적·목표
    const diff = targetRank - rank;
    let perfRatio = clamp(0.65 + diff * 0.14, 0.0, 0.95);
    if (rank === 1) perfRatio = Math.max(perfRatio, 0.85);
    if (rank <= 5) perfRatio = Math.min(0.95, perfRatio + 0.08);
    if (champion) perfRatio = 1.0;
    if (rank >= 10) {
      const cap10 = archetype === "PRESTIGE" ? 0.10 : archetype === "MONEYBALL" ? 0.20 : 0.30;
      perfRatio = Math.min(perfRatio, cap10);
    }

    // 2) 재정·효율
    const finRatio = computeFinanceRatio(team, year, wins, losses, getLeagueAvgPayroll(context));

    // 3) 팬심·여론
    const fanVal = team && Number.isFinite(Number(team.fanRatio)) ? Number(team.fanRatio) : 55;
    const mediaVal = team && team.realisticGMState && Number.isFinite(Number(team.realisticGMState.mediaSentiment))
      ? Number(team.realisticGMState.mediaSentiment)
      : 50;
    const fanNorm = clamp((fanVal - 25) / 65, 0.0, 1.0);
    const mediaNorm = clamp((mediaVal - 20) / 70, 0.0, 1.0);
    const popRatio = clamp(fanNorm * 0.65 + mediaNorm * 0.35, 0.0, 1.0);

    // 4) 육성·미래
    const devRatio = computeDevelopmentRatio(team, year);

    // 5) 공약·신뢰
    const pledgeStats = computePledgeStats(team, year);

    const perfScore = Math.round(perfRatio * weights.performance);
    const finScore = Math.round(finRatio * weights.finance);
    const popScore = Math.round(popRatio * weights.popularity);
    const devScore = Math.round(devRatio * weights.development);
    const pledgeScore = pledgeStats.total > 0 ? Math.round(pledgeStats.ratio * weights.pledge) : null;

    const sum4 = perfScore + finScore + popScore + devScore;
    let totalScore = pledgeStats.total > 0
      ? clamp(sum4 + pledgeScore, 0, 100)
      : clamp(Math.round((sum4 / 90) * 100), 0, 100);

    if (champion) {
      totalScore = clamp(Math.max(85, totalScore + 6), 0, 100);
    }

    const gradeInfo = gradeFromScore(totalScore);
    const trustBefore = clamp(Math.round(Number(team && team.ownerTrust !== undefined ? team.ownerTrust : 60)), 0, 100);
    const trustDelta = gradeInfo.trustDelta;
    const trustAfter = clamp(trustBefore + trustDelta, 0, 100);

    const repBefore = career.reputation;
    let repDelta = gradeInfo.repDelta;
    if (repDelta > 0) {
      repDelta = Math.max(1, Math.round(repDelta * (1 - repBefore / 140)));
    }
    if (champion) {
      repDelta += Math.max(1, Math.round(5 * (1 - repBefore / 140)));
    }
    const repAfter = clamp(repBefore + repDelta, 0, 100);

    // 구단 연말 어워드(MVP·영건) 및 1군 세대교체 지표 스냅샷
    let clubReport = null;
    if (team) {
      const r1 = Array.isArray(team.roster1G) ? team.roster1G.filter(Boolean) : [];
      const r2 = Array.isArray(team.roster2G) ? team.roster2G.filter(Boolean) : [];
      const allP = [...r1, ...r2];
      const warOf = (p) => {
        if (p.metrics && Number.isFinite(Number(p.metrics.war))) return Number(p.metrics.war);
        if (Array.isArray(p.career) && p.career.length) {
          const yrRec = p.career.find((c) => c && Number(c.year) === year) || p.career[p.career.length - 1];
          if (yrRec && Number.isFinite(Number(yrRec.war))) return Number(yrRec.war);
        }
        return Number((p.seasonStats && p.seasonStats.war) || 0);
      };
      const ovrOf = (p) => (typeof p.getTrueOvr === "function" ? p.getTrueOvr() : Number(p.ovr || 0));
      const mvpP = [...allP].sort((a, b) => warOf(b) - warOf(a) || ovrOf(b) - ovrOf(a))[0] || null;
      const royP = allP
        .filter((p) => (Number(p.age) || 30) <= 23 && !p.isForeign)
        .sort((a, b) => warOf(b) - warOf(a) || ovrOf(b) - ovrOf(a))[0] || null;
      const avgAge1G = r1.length
        ? Math.round((r1.reduce((s, p) => s + (Number(p.age) || 27), 0) / r1.length) * 10) / 10
        : 0;
      const prevRev = career.reviews && career.reviews.length ? career.reviews[career.reviews.length - 1] : null;
      const prevAge = prevRev && prevRev.clubReport && Number(prevRev.clubReport.avgAge1G);
      clubReport = {
        mvp: mvpP ? { name: mvpP.name, pos: mvpP.pos, age: mvpP.age, war: Math.round(warOf(mvpP) * 100) / 100, ovr: ovrOf(mvpP) } : null,
        roy: royP ? { name: royP.name, pos: royP.pos, age: royP.age, war: Math.round(warOf(royP) * 100) / 100, ovr: ovrOf(royP) } : null,
        avgAge1G,
        ageDelta: prevAge ? Math.round((avgAge1G - prevAge) * 10) / 10 : null,
        u24Count1G: r1.filter((p) => (Number(p.age) || 30) <= 24).length,
        vetCount1G: r1.filter((p) => (Number(p.age) || 0) >= 32).length
      };
    }

    return {
      year,
      teamId: (team && team.id) || context.userTeamId,
      teamName: (team && team.name) || context.userTeamId,
      archetype,
      archetypeLabel: getArchetypeLabel(archetype),
      rank,
      targetRank,
      wins,
      losses,
      draws,
      champion,
      postseason,
      pledgeCount: pledgeStats.total,
      scores: {
        performance: perfScore,
        finance: finScore,
        popularity: popScore,
        development: devScore,
        pledge: pledgeScore
      },
      weights: { ...weights },
      totalScore,
      grade: gradeInfo.grade,
      trustBefore,
      trustDelta,
      trustAfter,
      repBefore,
      repDelta: repAfter - repBefore,
      repAfter,
      clubReport,
      comment: buildReviewComment(archetype, gradeInfo.grade, champion, rank, targetRank)
    };
  }

  function formatContractSummary(years, signingBonus, annualSalary, totalAmount) {
    return `${years}년 총액 ${(totalAmount / 10000).toFixed(1)}억 원 (계약금 ${(signingBonus / 10000).toFixed(1)}억 · 연봉 ${(annualSalary / 10000).toFixed(1)}억)`;
  }

  function buildRenewalOffer(context, review, trustAfter, completedYear) {
    const career = ensureCareerState(context);
    const team = getUserTeam(context);
    const year = Number(completedYear) || (review && review.year) || ((Number(context.currentYear) || 2026) - 1);
    const arch = normalizeArchetype(team && team.ownerExpectation && team.ownerExpectation.archetype);
    const baseSalary = BASE_SALARY_BY_ARCHETYPE[arch] || 22000;
    const rep = career.reputation;
    const years = trustAfter >= 80 ? 4 : trustAfter >= 60 ? 3 : trustAfter >= 40 ? 2 : 1;
    const annualSalary = round1000(baseSalary * (0.85 + rep / 250) * (0.90 + trustAfter / 500));
    const signingBonus = annualSalary;
    const totalAmount = signingBonus + annualSalary * years;
    const snap = getTeamScoutingSnapshot(team);
    const st = getTeamStanding(context, team ? team.id : context.userTeamId);

    return {
      offerId: `offer_${year}_${team ? team.id : context.userTeamId}_RENEW`,
      teamId: team ? team.id : context.userTeamId,
      teamName: (team && team.name) || context.userTeamId,
      isCurrentTeam: true,
      offerType: "RENEWAL",
      archetype: arch,
      archetypeLabel: getArchetypeLabel(arch),
      prevRank: st.rank,
      targetRank: Number(team && team.ownerExpectation && team.ownerExpectation.targetRank) || 5,
      estimatedBudget: snap.estimatedBudget,
      availableBudget: snap.availableBudget,
      avgOvr1G: snap.avgOvr1G,
      youngCoreCount: snap.youngCoreCount,
      years,
      signingBonus,
      annualSalary,
      totalAmount,
      summaryText: formatContractSummary(years, signingBonus, annualSalary, totalAmount),
      pitch: trustAfter >= 70
        ? `구단의 방향성을 성공적으로 이끌어 준 공로를 인정해 ${years}년 재계약을 제안합니다.`
        : `안정적인 연속성을 바탕으로 다음 임기를 함께할 ${years}년 재계약을 제안합니다.`
    };
  }

  function generateJobOffers(context, options = {}) {
    const career = ensureCareerState(context);
    const rep = career.reputation;
    if (rep < 15) return [];

    const mode = options.mode === "REHIRE" ? "REHIRE" : "TRANSFER";
    const year = Number(options.year) || ((Number(context.currentYear) || 2026) - 1);
    const maxOffers = rep >= 75 ? 3 : rep >= 55 ? 2 : rep >= 30 ? (mode === "REHIRE" ? 1 : 2) : 1;

    const allOthers = (Array.isArray(context.kboTeams) ? context.kboTeams : [])
      .filter((t) => t && t.id !== context.userTeamId);
    if (!allOthers.length) return [];

    const scoreTeam = (t) => {
      const arch = normalizeArchetype(t.ownerExpectation && t.ownerExpectation.archetype);
      const targetRank = Number(t.ownerExpectation && t.ownerExpectation.targetRank) || 5;
      const st = getTeamStanding(context, t.id);
      let demand = Math.max(0, st.rank - targetRank) * 15;
      if (st.rank >= 7) demand += 20;
      if (arch === "REBUILD") demand += 10;
      if (mode === "TRANSFER" && rep >= 75 && arch === "PRESTIGE" && st.rank > targetRank) {
        demand += 25;
      }
      if (rep < 30 && (arch === "REBUILD" || st.rank >= 8)) {
        demand += 15;
      }
      const tieBreak = hashCode(`${year}_${t.id}`) % 7;
      return { team: t, arch, targetRank, prevRank: st.rank, demand, tieBreak };
    };

    const scoredAll = allOthers.map(scoreTeam);
    let pool = scoredAll;
    if (mode === "REHIRE" && rep < 70) {
      const filtered = scoredAll.filter((s) => !(s.arch === "PRESTIGE" && s.prevRank <= 4));
      if (filtered.length > 0) pool = filtered;
    }

    pool.sort((a, b) => (b.demand - a.demand) || (b.tieBreak - a.tieBreak) || a.team.id.localeCompare(b.team.id));

    const chosen = pool.slice(0, maxOffers);
    // 고명성(75+) 이직 시장에서 목표 미달 명문 구단이 있다면 최소 1자리에 포함 보장
    if (mode === "TRANSFER" && rep >= 75 && !chosen.some((c) => c.arch === "PRESTIGE")) {
      const prestigeCandidate = pool.find((c) => c.arch === "PRESTIGE" && c.prevRank > c.targetRank);
      if (prestigeCandidate && chosen.length > 0) {
        chosen[chosen.length - 1] = prestigeCandidate;
      }
    }

    return chosen.map((item) => {
      const baseSalary = BASE_SALARY_BY_ARCHETYPE[item.arch] || 22000;
      const years = (mode === "REHIRE" && rep < 35) ? 1 : rep >= 75 ? 4 : rep >= 55 ? 3 : 2;
      const annualSalary = round1000(baseSalary * (0.85 + rep / 250));
      const signingBonus = annualSalary;
      const totalAmount = signingBonus + annualSalary * years;
      const snap = getTeamScoutingSnapshot(item.team);

      const pitch = mode === "REHIRE"
        ? `경험 있는 단장의 재도약을 믿고 ${item.team.name}의 반등을 맡기고자 합니다.`
        : item.arch === "PRESTIGE"
          ? `우승 도전을 이끌 검증된 리더십이 필요합니다. ${item.team.name}의 새 단장으로 모시고 싶습니다.`
          : item.arch === "REBUILD"
            ? `젊은 전력의 잠재력을 터뜨려 줄 단장님을 찾고 있습니다. 장기적인 리빌딩을 함께해 주십시오.`
            : `효율적인 전력 구성으로 가을야구 도약을 노리는 ${item.team.name}에서 새 도전을 제안합니다.`;

      return {
        offerId: `offer_${year}_${item.team.id}_${mode}`,
        teamId: item.team.id,
        teamName: item.team.name || item.team.id,
        isCurrentTeam: false,
        offerType: mode === "REHIRE" ? "REHIRE" : "TRANSFER",
        archetype: item.arch,
        archetypeLabel: getArchetypeLabel(item.arch),
        prevRank: item.prevRank,
        targetRank: item.targetRank,
        estimatedBudget: snap.estimatedBudget,
        availableBudget: snap.availableBudget,
        avgOvr1G: snap.avgOvr1G,
        youngCoreCount: snap.youngCoreCount,
        years,
        signingBonus,
        annualSalary,
        totalAmount,
        summaryText: formatContractSummary(years, signingBonus, annualSalary, totalAmount),
        pitch
      };
    });
  }

  function pushCareerNews(career, entry) {
    career.careerNews.push(entry);
    if (career.careerNews.length > 40) {
      career.careerNews = career.careerNews.slice(-40);
    }
  }

  function syncTeamSwitchContext(context, oldTeamId, newTeam) {
    const scoutHq = clamp(Number(newTeam && newTeam.facilities && newTeam.facilities.scoutHq) || 1, 1, 5);
    context.scoutLevel = scoutHq;
    if (context.scoutDispatch && typeof context.scoutDispatch === "object") {
      const maxScouts = clamp(scoutHq + 2, 3, 7);
      context.scoutDispatch.maxScouts = maxScouts;
      if (context.scoutDispatch.allocation && typeof context.scoutDispatch.allocation === "object") {
        const assigned = Object.values(context.scoutDispatch.allocation).reduce((a, b) => a + (Number(b) || 0), 0);
        if (assigned > maxScouts) {
          context.scoutDispatch.allocation = { domestic: 1, amateur: 1, foreign: Math.max(0, maxScouts - 2) };
        }
      }
    }
    if (typeof context.refreshAllScoutingReports === "function") {
      context.refreshAllScoutingReports();
    }
    context.deptDelegation = {};
    context.deptEscalationRejects = {};
    context.deptReports = [];
    context.todaysBriefing = null;
    if (Array.isArray(context.pendingEvents)) {
      context.pendingEvents = context.pendingEvents.filter((ev) => !ev || !ev.teamId || ev.teamId !== oldTeamId);
    }
  }

  function acceptJobOffer(context, offerId) {
    const career = ensureCareerState(context);
    const pending = career && career.pendingDecision;
    if (!pending || !Array.isArray(pending.offers) || !pending.offers.length) {
      return { ok: false, message: "현재 수락할 수 있는 계약 오퍼가 없습니다." };
    }
    const offer = pending.offers.find((o) => o && o.offerId === offerId);
    if (!offer) {
      return { ok: false, message: "유효하지 않은 오퍼입니다." };
    }

    const oldTeamId = context.userTeamId;
    const oldTeam = getUserTeam(context);
    if (!context.gmContract || typeof context.gmContract !== "object") {
      context.gmContract = { yearsLeft: 0, totalYears: 3, history: [] };
    }
    if (!Array.isArray(context.gmContract.history)) context.gmContract.history = [];

    const switchedTeam = !offer.isCurrentTeam && offer.teamId !== oldTeamId;

    if (!switchedTeam) {
      // 현 구단 재계약
      if (oldTeam) {
        const curTrust = Number.isFinite(Number(oldTeam.ownerTrust)) ? Number(oldTeam.ownerTrust) : 60;
        oldTeam.ownerTrust = clamp(Math.round(55 + (curTrust - 55) * 0.5), 40, 80);
      }
      const startYr = Number(context.currentYear) || (pending.year + 1);
      context.gmContract.yearsLeft = offer.years;
      context.gmContract.totalYears = offer.years;
      context.gmContract.yearsTotal = offer.years;
      context.gmContract.startYear = startYr;
      context.gmContract.endYear = startYr + offer.years - 1;
      context.gmContract.signingBonus = offer.signingBonus;
      context.gmContract.annualSalary = offer.annualSalary;
      context.gmContract.totalAmount = offer.totalAmount;
      context.gmContract.cumulativeEarnings = (Number(context.gmContract.cumulativeEarnings) || 0) + offer.signingBonus + offer.annualSalary;
      context.gmContract.summaryText = offer.summaryText;
      context.gmContract.status = "ACTIVE";
      context.gmContract.history.push({
        year: pending.year,
        type: "RENEWAL",
        teamId: offer.teamId,
        years: offer.years,
        signingBonus: offer.signingBonus,
        annualSalary: offer.annualSalary,
        totalAmount: offer.totalAmount,
        grade: pending.review ? pending.review.grade : "B"
      });
      pushCareerNews(career, {
        year: pending.year,
        type: "gm_renew",
        teamId: offer.teamId,
        fromTeamId: offer.teamId,
        text: `${offer.teamName}, 현 단장과 ${offer.summaryText} 조건으로 재계약 체결`
      });
    } else {
      // 타 구단 이직 / 재취업 — 원자적 전환
      const newTeam = getTeamById(context, offer.teamId);
      if (!newTeam) {
        return { ok: false, message: "대상 구단을 찾을 수 없습니다." };
      }
      const endReason = pending.kind === "JOB_MARKET" ? "FIRED" : "EXPIRED_TRANSFER";
      career.stints.push({
        ...career.currentStint,
        endYear: pending.year,
        endReason
      });
      const startYr = Number(context.currentYear) || (pending.year + 1);
      context.userTeamId = offer.teamId;
      career.currentStint = {
        teamId: offer.teamId,
        teamName: newTeam.name || offer.teamName,
        startYear: startYr,
        seasons: 0,
        wins: 0,
        losses: 0,
        draws: 0,
        championships: 0,
        bestRank: null
      };
      career.consecutiveF = 0;
      newTeam.ownerTrust = offer.offerType === "REHIRE" ? 52 : 62;

      context.gmContract.yearsLeft = offer.years;
      context.gmContract.totalYears = offer.years;
      context.gmContract.yearsTotal = offer.years;
      context.gmContract.startYear = startYr;
      context.gmContract.endYear = startYr + offer.years - 1;
      context.gmContract.signingBonus = offer.signingBonus;
      context.gmContract.annualSalary = offer.annualSalary;
      context.gmContract.totalAmount = offer.totalAmount;
      context.gmContract.cumulativeEarnings = (Number(context.gmContract.cumulativeEarnings) || 0) + offer.signingBonus + offer.annualSalary;
      context.gmContract.summaryText = offer.summaryText;
      context.gmContract.status = "ACTIVE";
      context.gmContract.history.push({
        year: pending.year,
        type: offer.offerType,
        teamId: offer.teamId,
        fromTeamId: oldTeamId,
        years: offer.years,
        signingBonus: offer.signingBonus,
        annualSalary: offer.annualSalary,
        totalAmount: offer.totalAmount,
        grade: pending.review ? pending.review.grade : "B"
      });

      syncTeamSwitchContext(context, oldTeamId, newTeam);

      pushCareerNews(career, {
        year: pending.year,
        type: "gm_transfer",
        teamId: offer.teamId,
        fromTeamId: oldTeamId,
        text: `${newTeam.name}, 전 ${(oldTeam && oldTeam.name) || oldTeamId} 단장 전격 선임 (${offer.summaryText})`
      });
    }

    career.status = "ACTIVE";
    career.pendingDecision = null;

    return {
      ok: true,
      switchedTeam,
      teamId: offer.teamId,
      offer,
      contract: context.gmContract,
      message: switchedTeam
        ? `${offer.teamName} 신임 단장으로 부임했습니다! (${offer.summaryText})`
        : `${offer.teamName}과(와) 재계약을 체결했습니다! (${offer.summaryText})`
    };
  }

  function retireGM(context) {
    const career = ensureCareerState(context);
    const endYear = (career.pendingDecision && career.pendingDecision.year) || ((Number(context.currentYear) || 2026) - 1);
    if (career.currentStint && career.status !== "RETIRED") {
      career.stints.push({
        ...career.currentStint,
        endYear,
        endReason: "RETIRED"
      });
    }
    career.status = "RETIRED";
    career.pendingDecision = null;
    if (context.gmContract) {
      context.gmContract.status = "FIRED";
    }
    return {
      ok: true,
      status: "FIRED",
      message: "단장직에서 은퇴하여 커리어를 마무리했습니다.",
      summary: {
        reputation: career.reputation,
        totalWins: career.totalWins,
        totalLosses: career.totalLosses,
        totalDraws: career.totalDraws,
        championships: career.championships,
        postseasons: career.postseasons,
        stintsCount: career.stints.length
      }
    };
  }

  function autoResolvePendingDecision(context, options = {}) {
    const career = ensureCareerState(context);
    if (!hasPendingDecision(context)) return null;
    const offers = career.pendingDecision.offers;
    const renewal = offers.find((o) => o && o.isCurrentTeam);
    if (renewal) return acceptJobOffer(context, renewal.offerId);
    if (options.keepTeamOnHeadless) {
      // 헤드리스 5년 시뮬 등 구단 고정이 필요한 모드에서 현 구단 유지 안전망
      const userTeam = getUserTeam(context);
      if (userTeam) userTeam.ownerTrust = 55;
      if (context.gmContract) {
        context.gmContract.yearsLeft = 2;
        context.gmContract.totalYears = 2;
        context.gmContract.status = "ACTIVE";
      }
      career.status = "ACTIVE";
      career.pendingDecision = null;
      return { ok: true, switchedTeam: false, teamId: context.userTeamId };
    }
    return acceptJobOffer(context, offers[0].offerId);
  }

  function evaluateSeasonEnd(context, options = {}) {
    const career = ensureCareerState(context);
    if (hasPendingDecision(context)) {
      autoResolvePendingDecision(context, options);
    }

    const team = getUserTeam(context);
    const completedYear = Number(options.completedYear) || ((Number(context.currentYear) || 2026) - 1);
    const review = computeAnnualReview(context, completedYear);

    // 신임도·명성·통산/재임 누적 갱신
    if (team) team.ownerTrust = review.trustAfter;
    career.reputation = review.repAfter;
    career.consecutiveF = review.grade === "F" ? (career.consecutiveF + 1) : 0;

    career.totalWins += review.wins;
    career.totalLosses += review.losses;
    career.totalDraws += review.draws;
    if (review.champion) career.championships += 1;
    if (review.postseason) career.postseasons += 1;

    const st = career.currentStint;
    if (st) {
      st.teamId = review.teamId;
      st.teamName = review.teamName;
      st.seasons += 1;
      st.wins += review.wins;
      st.losses += review.losses;
      st.draws += review.draws;
      if (review.champion) st.championships += 1;
      if (st.bestRank === null || review.rank < st.bestRank) st.bestRank = review.rank;
    }

    career.reviews.push(review);
    if (career.reviews.length > 40) {
      career.reviews = career.reviews.slice(-40);
    }

    if (!context.gmContract || typeof context.gmContract !== "object") {
      context.gmContract = {
        yearsLeft: 3,
        totalYears: 3,
        signingBonus: 30000,
        annualSalary: 30000,
        totalAmount: 120000,
        status: "ACTIVE",
        history: []
      };
    }
    if (options.decrementYear !== false) {
      context.gmContract.yearsLeft = Math.max(0, (Number(context.gmContract.yearsLeft) || 0) - 1);
    }

    const yearsLeft = context.gmContract.yearsLeft;
    const trustAfter = review.trustAfter;

    // 1) 경질 판정 (우선 검사)
    let firedReason = null;
    if (trustAfter <= 0) {
      firedReason = "구단주 신임도가 바닥으로 추락하여 단장직에서 해임되었습니다.";
    } else if (career.consecutiveF >= 2) {
      firedReason = "2시즌 연속 최하위 평가(F등급)로 단장직에서 해임되었습니다.";
    } else if (yearsLeft <= 0 && trustAfter < 25) {
      firedReason = "임기 만료 심사 결과 구단주 신임도 미달로 재계약이 불발(해임)되었습니다.";
    }

    if (firedReason) {
      career.reputation = clamp(career.reputation - 12, 0, 100);
      pushCareerNews(career, {
        year: completedYear,
        type: "gm_fired",
        teamId: review.teamId,
        fromTeamId: review.teamId,
        text: `${review.teamName}, 시즌 성적 부진(${review.rank}위 · ${review.grade}등급)으로 단장 경질 결정`
      });

      const rehireOffers = generateJobOffers(context, { mode: "REHIRE", year: completedYear });
      if (rehireOffers.length > 0) {
        const pending = {
          year: completedYear,
          kind: "JOB_MARKET",
          reason: firedReason,
          review,
          offers: rehireOffers
        };
        career.status = "JOB_MARKET";
        career.pendingDecision = pending;
        context.gmContract.status = "JOB_MARKET";
        return {
          ok: false,
          status: "JOB_MARKET",
          evalGrade: review.grade,
          ownerTrust: trustAfter,
          review,
          pendingDecision: pending,
          reason: firedReason,
          message: firedReason
        };
      }

      // 오퍼 0건 -> 커리어 종료
      career.stints.push({
        ...career.currentStint,
        endYear: completedYear,
        endReason: "FIRED"
      });
      career.status = "RETIRED";
      career.pendingDecision = null;
      context.gmContract.status = "FIRED";
      return {
        ok: false,
        status: "FIRED",
        evalGrade: review.grade,
        ownerTrust: trustAfter,
        review,
        pendingDecision: null,
        reason: `${firedReason} 타 구단의 영입 제안이 없어 단장 커리어가 종료되었습니다.`,
        message: `${firedReason} 타 구단의 영입 제안이 없어 단장 커리어가 종료되었습니다.`
      };
    }

    // 2) 계약 만료 판정
    if (yearsLeft <= 0) {
      const renewalOffer = buildRenewalOffer(context, review, trustAfter, completedYear);
      const rivalOffers = generateJobOffers(context, { mode: "TRANSFER", year: completedYear });
      const offers = [renewalOffer, ...rivalOffers];
      const reason = "단장 계약 임기가 만료되었습니다. 현 구단 재계약 또는 타 구단 이직을 선택해 주세요.";
      const pending = {
        year: completedYear,
        kind: "CONTRACT_EXPIRED",
        reason,
        review,
        offers
      };
      career.status = "CONTRACT_EXPIRED";
      career.pendingDecision = pending;
      context.gmContract.status = "PENDING_DECISION";

      if (options.autoResolve === true) {
        const accepted = acceptJobOffer(context, renewalOffer.offerId);
        return {
          ok: true,
          status: "RENEWED",
          evalGrade: review.grade,
          ownerTrust: team ? team.ownerTrust : trustAfter,
          review,
          pendingDecision: null,
          contract: accepted.contract,
          message: accepted.message
        };
      }

      return {
        ok: true,
        status: "PENDING_DECISION",
        evalGrade: review.grade,
        ownerTrust: trustAfter,
        review,
        pendingDecision: pending,
        message: reason
      };
    }

    // 3) 임기 유지
    career.status = "ACTIVE";
    career.pendingDecision = null;
    context.gmContract.status = "ACTIVE";
    return {
      ok: true,
      status: "ACTIVE",
      evalGrade: review.grade,
      yearsLeft,
      ownerTrust: trustAfter,
      review,
      pendingDecision: null,
      message: `${completedYear}시즌 구단주 평가: ${review.grade}등급 (${review.totalScore}점) · 잔여 임기 ${yearsLeft}년`
    };
  }

  /* ── 개막 시즌 목표 공약 · 올스타 중간 평가 · 시즌 말 정산 ── */
  const SEASON_PLEDGES = {
    POSTSEASON: {
      id: "POSTSEASON",
      label: "가을야구 진출 (5위 이내)",
      desc: "정규시즌 5위 이내 진입을 목표로 합니다. 올스타 6위 이내 순항 · 최종 5위 이내 달성.",
      rewardBudget: 100000, // 10억
      rewardTrust: 6,
      rewardFan: 5,
      penaltyTrust: -6,
      penaltyFan: -4
    },
    WIN500: {
      id: "WIN500",
      label: "5할 승률 달성 (.500 이상)",
      desc: "정규시즌 승률 .500 이상을 목표로 합니다. 올스타 .480 이상 순항 · 최종 .500 이상 달성.",
      rewardBudget: 60000, // 6억
      rewardTrust: 4,
      rewardFan: 3,
      penaltyTrust: -4,
      penaltyFan: -2
    },
    YOUTH: {
      id: "YOUTH",
      label: "유망주 육성 (U-25 1군 5명 이상)",
      desc: "25세 이하 선수 5명 이상에게 1군 출장 기회(20G+/80PA+/50IP+)를 부여합니다. 올스타 3명 이상 순항.",
      rewardBudget: 50000, // 5억
      rewardTrust: 4,
      rewardFan: 2,
      penaltyTrust: -3,
      penaltyFan: -1
    }
  };

  function getSeasonPledgeProgress(context, team, pledgeId) {
    const standings = Array.isArray(context && context.standings) ? context.standings : [];
    const row = standings.find((s) => s && team && s.teamId === team.id) || {};
    const rank = Number(row.rank) || 0;
    const wins = Number(row.w) || 0;
    const losses = Number(row.l) || 0;
    const games = wins + losses + (Number(row.d) || 0);
    const winPct = wins + losses > 0 ? wins / (wins + losses) : 0;

    const allP = team && typeof team.getAllPlayers === "function" ? team.getAllPlayers() : [...((team && team.roster1G) || []), ...((team && team.roster2G) || [])];
    let youngMid = 0;
    let youngFinal = 0;
    for (const p of allP) {
      if (!p || (Number(p.age) || 99) > 25) continue;
      const rec = p.rec || {};
      const g = Number(rec.g) || 0;
      const pa = Number(rec.pa) || 0;
      const ip = Number(rec.ip) || 0;
      if (g >= 10 || pa >= 30 || ip >= 15) youngMid += 1;
      if (g >= 20 || pa >= 80 || ip >= 50) youngFinal += 1;
    }

    if (pledgeId === "POSTSEASON") {
      return {
        games,
        midOnTrack: rank > 0 && rank <= 6,
        finalAchieved: rank > 0 && rank <= 5,
        summaryText: rank > 0 ? `현재 ${rank}위 (${wins}승 ${losses}패)` : "정규시즌 개막 전"
      };
    }
    if (pledgeId === "WIN500") {
      return {
        games,
        midOnTrack: wins + losses > 0 && winPct >= 0.48,
        finalAchieved: wins + losses > 0 && winPct >= 0.5,
        summaryText: wins + losses > 0 ? `현재 승률 ${winPct.toFixed(3)} (${wins}승 ${losses}패)` : "정규시즌 개막 전"
      };
    }
    return {
      games,
      midOnTrack: youngMid >= 3,
      finalAchieved: youngFinal >= 5,
      summaryText: `U-25 1군 출장 — 중간 기준 ${youngMid}/3명 · 최종 기준 ${youngFinal}/5명`
    };
  }

  function declareSeasonPledge(context, team, pledgeId) {
    const def = SEASON_PLEDGES[pledgeId];
    if (!team || !def) return { ok: false, reason: "유효하지 않은 공약입니다." };
    const year = Number((context && context.currentYear) || 2027);
    const curM = Number(String((context && context.currentDate) || "").slice(5, 7)) || 3;
    if (curM >= 10 || curM < 1) {
      return { ok: false, reason: "시즌 개막 공약은 새해(1~4월, 정규시즌 20경기 전)에 선언할 수 있습니다." };
    }
    if (team.seasonPledge && team.seasonPledge.year === year) {
      return { ok: false, reason: `${year} 시즌 공약('${team.seasonPledge.label}')은 이미 선언했습니다.` };
    }
    const prog = getSeasonPledgeProgress(context, team, pledgeId);
    if (prog.games >= 20) {
      return { ok: false, reason: "정규시즌 20경기 이후에는 개막 공약을 새로 선언할 수 없습니다." };
    }
    team.seasonPledge = {
      year,
      id: def.id,
      label: def.label,
      declaredDate: String((context && context.currentDate) || `${year}-03-01`),
      midReviewDone: false,
      midResult: null,
      finalSettled: false,
      finalResult: null
    };
    team.ownerTrust = clamp((Number(team.ownerTrust) || 65) + 1, 0, 100);
    team.fanRatio = clamp(+((Number(team.fanRatio) || 55) + 1).toFixed(1), 0, 100);
    if (Array.isArray(context && context.leagueNews)) {
      context.leagueNews.unshift({
        date: team.seasonPledge.declaredDate,
        type: "OWNER",
        headline: `[개막 공약] ${team.name}, ${year} 시즌 목표 '${def.label}' 공식 선언!`,
        text: `단장이 구단주와 팬 앞에서 '${def.label}' 공약을 내걸었습니다.`
      });
    }
    return {
      ok: true,
      pledge: team.seasonPledge,
      summary: `[개막 공약 선언] '${def.label}' 목표를 확정했습니다! (구단주 신임 +1 · 팬심 +1)`
    };
  }

  function evaluateMidseasonPledge(context, team) {
    const year = Number((context && context.currentYear) || 2027);
    const pledge = team && team.seasonPledge && team.seasonPledge.year === year ? team.seasonPledge : null;
    if (!pledge) return { ok: false, reason: "선언된 올해 시즌 공약이 없습니다." };
    if (pledge.midReviewDone) return { ok: false, reason: "이미 올스타 중간 평가를 마쳤습니다." };
    const prog = getSeasonPledgeProgress(context, team, pledge.id);
    const onTrack = Boolean(prog.midOnTrack);
    pledge.midReviewDone = true;
    pledge.midResult = {
      date: String((context && context.currentDate) || `${year}-07-16`),
      onTrack,
      statusText: prog.summaryText
    };
    if (onTrack) {
      const bonus = 30000; // 3억
      team.budget = (Number(team.budget) || 0) + bonus;
      team.ownerTrust = clamp((Number(team.ownerTrust) || 65) + 3, 0, 100);
      team.fanRatio = clamp(+((Number(team.fanRatio) || 55) + 2).toFixed(1), 0, 100);
      return {
        ok: true,
        onTrack: true,
        summary: `[구단주 중간 평가 · 순항] '${pledge.label}' (${prog.summaryText}) — 구단주가 후반기 보강 지원금 3.0억 원을 지급했습니다! (신임 +3 · 팬심 +2)`
      };
    }
    team.ownerTrust = clamp((Number(team.ownerTrust) || 65) - 2, 0, 100);
    return {
      ok: true,
      onTrack: false,
      summary: `[구단주 중간 평가 · 분발 필요] '${pledge.label}' (${prog.summaryText}) — 구단주가 후반기 반등을 주문했습니다. (구단주 신임 -2)`
    };
  }

  function settleSeasonPledge(context, team) {
    const year = Number((context && context.currentYear) || 2027);
    const pledge = team && team.seasonPledge && team.seasonPledge.year === year ? team.seasonPledge : null;
    if (!pledge || pledge.finalSettled) return { ok: false, skipped: true };
    const def = SEASON_PLEDGES[pledge.id];
    if (!def) return { ok: false, skipped: true };
    const prog = getSeasonPledgeProgress(context, team, pledge.id);
    const achieved = Boolean(prog.finalAchieved);
    pledge.finalSettled = true;
    pledge.finalResult = {
      date: String((context && context.currentDate) || `${year}-11-01`),
      achieved,
      statusText: prog.summaryText
    };
    if (achieved) {
      team.budget = (Number(team.budget) || 0) + def.rewardBudget;
      team.ownerTrust = clamp((Number(team.ownerTrust) || 65) + def.rewardTrust, 0, 100);
      team.fanRatio = clamp(+((Number(team.fanRatio) || 55) + def.rewardFan).toFixed(1), 0, 100);
      return {
        ok: true,
        achieved: true,
        budgetDelta: def.rewardBudget,
        trustDelta: def.rewardTrust,
        summary: `개막 공약 '${def.label}' 달성! (+${(def.rewardBudget / 10000).toFixed(1)}억 · 신임 +${def.rewardTrust} · 팬심 +${def.rewardFan})`
      };
    }
    team.ownerTrust = clamp((Number(team.ownerTrust) || 65) + def.penaltyTrust, 0, 100);
    team.fanRatio = clamp(+((Number(team.fanRatio) || 55) + def.penaltyFan).toFixed(1), 0, 100);
    return {
      ok: true,
      achieved: false,
      budgetDelta: 0,
      trustDelta: def.penaltyTrust,
      summary: `개막 공약 '${def.label}' 미달 (${prog.summaryText} · 신임 ${def.penaltyTrust} · 팬심 ${def.penaltyFan})`
    };
  }

  return {
    ARCHETYPE_WEIGHTS,
    ARCHETYPE_LABELS,
    GRADE_TABLE,
    BASE_SALARY_BY_ARCHETYPE,
    SEASON_PLEDGES,
    normalizeArchetype,
    getArchetypeLabel,
    ensureCareerState,
    hasPendingDecision,
    computeAnnualReview,
    buildRenewalOffer,
    generateJobOffers,
    evaluateSeasonEnd,
    acceptJobOffer,
    retireGM,
    autoResolvePendingDecision,
    getSeasonPledgeProgress,
    declareSeasonPledge,
    evaluateMidseasonPledge,
    settleSeasonPledge
  };
});

