/**
 * KBO 단장 모드 (v1.0) — 프런트 부서장(팀장) 위임·보고 모듈 (KBO_GM.DeptHeads)
 *
 *   배경: 매 시즌 되풀이되는 정형 운영 업무(연봉 재계약·보호명단·스카우트 파견·드래프트)를
 *         단장이 전부 손으로 누르던 것을, 부서 팀장에게 위임한다.
 *   원칙(예외 관리형): 팀장이 담당 부서의 '기본안'을 자동 처리하고, 되돌릴 수 없거나 큰 가치의
 *         결정은 예외로 단장에게 올린다. 팀장은 단장이 직접 선임한다(시즌 첫 업무).
 *
 *   설계 근거: docs/superpowers/specs/2026-11-05-dept-heads-design.md
 *   재사용: FrontOffice.seededRoll(결정론) · Assistant.executeAssistantQuickAction(기본안 실행기)
 *           · Assistant.generateDailyBriefing(브리핑) · team.ownerExpectation(구단주 성향)
 *   새 난수원·새 시뮬 루프를 만들지 않는다. 후보 생성/판정은 순수 해시(seededRoll)만 쓴다.
 *   위임 실행(runDelegatedWeek)은 UI 진행 경로에서만 호출된다 → 헤드리스 검증 궤적 불변.
 */

(function (root, factory) {
  const dhModule = factory(root.KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM));
  if (typeof globalThis !== "undefined") {
    globalThis.KBO_GM = Object.assign(globalThis.KBO_GM || {}, { DeptHeads: dhModule });
  }
  if (typeof window !== "undefined") {
    window.KBO_GM = Object.assign(window.KBO_GM || {}, { DeptHeads: dhModule });
  }
  if (typeof module === "object" && module.exports) {
    module.exports = dhModule;
  }
})(typeof globalThis !== "undefined" ? globalThis : typeof self !== "undefined" ? self : this, function (KBO_GM) {
  "use strict";

  function gm() {
    return KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM) || {};
  }
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  // FNV-1a 순수 해시(FrontOffice) 위임 — 같은 키는 항상 같은 값 → 결정론 유지
  function seededRoll(key) {
    const fo = gm().FrontOffice;
    return fo && typeof fo.seededRoll === "function" ? fo.seededRoll(key) : 0;
  }

  /* ── 부서 정의 (확장 지점: 여기에 항목만 추가하면 같은 패턴으로 붙는다) ── */
  const DEPTS = ["contracts", "scouting", "trade"];

  const DEPT_META = {
    contracts: {
      label: "계약·연봉",
      skillKey: "negotiation",
      skillLabel: "협상력",
      taskIds: ["STOVE_LEAGUE_RENEWAL_FA", "PROTECTION_LIST_SUBMIT"],
      archetypes: [
        { key: "AGGRESSIVE_FA", label: "공격적 FA", desc: "즉전력 보강에 과감히 지출" },
        { key: "FISCAL", label: "합리 재무", desc: "예산 안에서 균형 있게 재계약" },
        { key: "MONEYBALL", label: "데이터 가성비", desc: "효율 대비 계약, 오버페이 억제" }
      ],
      recByArchetype: { PRESTIGE: "AGGRESSIVE_FA", MONEYBALL: "MONEYBALL", REBUILD: "FISCAL" },
      noteByArchetype: {
        PRESTIGE: "즉전력 FA 보강에 자원을 집중",
        MONEYBALL: "고액 연봉 정리와 효율 재계약 우선",
        REBUILD: "고연봉 정리 후 저비용 재계약"
      }
    },
    scouting: {
      label: "스카우팅",
      skillKey: "eye",
      skillLabel: "안목",
      taskIds: ["DRAFT_WEEK", "SCOUT_DISPATCH_CHECK", "FOREIGN_6WK_ACTION"],
      archetypes: [
        { key: "ALL_ROUND", label: "전방위", desc: "전 포지션 고르게 조사" },
        { key: "HIDDEN_GEM", label: "숨은 보석", desc: "저평가 유망주 발굴" },
        { key: "SAFE_PICK", label: "안전 지명", desc: "실패 확률 낮은 지명" }
      ],
      recByArchetype: { PRESTIGE: "ALL_ROUND", MONEYBALL: "SAFE_PICK", REBUILD: "HIDDEN_GEM" },
      noteByArchetype: {
        PRESTIGE: "지명권 가치 극대화, 즉시전력 유망주 우선",
        MONEYBALL: "실패 위험 낮은 지명으로 효율 확보",
        REBUILD: "유망주 발굴·드래프트 우선"
      }
    },
    trade: {
      label: "트레이드",
      skillKey: "network",
      skillLabel: "네트워크",
      taskIds: ["AI_TRADE_OFFER"],
      archetypes: [
        { key: "WIN_NOW", label: "윈나우", desc: "즉전력 영입 지향" },
        { key: "ASSET", label: "자산·지명권", desc: "미래 자산 축적" },
        { key: "BALANCED", label: "균형", desc: "전력과 자산의 균형" }
      ],
      recByArchetype: { PRESTIGE: "WIN_NOW", MONEYBALL: "BALANCED", REBUILD: "ASSET" },
      noteByArchetype: {
        PRESTIGE: "윈나우 보강 트레이드 검토",
        MONEYBALL: "연봉 효율 중심으로 협상",
        REBUILD: "자산·지명권 축적 우선"
      }
    }
  };

  // 팀장이 자동 처리하는 '기본안' 범위. 여기 없으면(= 되돌릴 수 없거나 큰 가치) 항상 예외로 보고한다.
  const AUTO_IDS = new Set([
    "STOVE_LEAGUE_RENEWAL_FA",
    "PROTECTION_LIST_SUBMIT",
    "DRAFT_WEEK",
    "SCOUT_DISPATCH_CHECK",
    "FOREIGN_6WK_ACTION"
  ]);

  const DISMISS_RATE = 0.5; // 잔여(1년) 계약 위약금 = 연봉 × 0.5
  const DISMISS_TRUST = 3; // 교체 시 구단주 신임 하락
  const SKILL_MIN = 58;
  const SKILL_SPAN = 35; // 58~92

  // 가상 프런트 실무자 이름 풀 (실존 인물 아님)
  const SURNAMES = ["김", "이", "박", "최", "정", "강", "조", "윤", "장", "임", "한", "오", "서", "신", "권", "황"];
  const GIVEN = [
    "민준", "서준", "도윤", "예준", "시우", "하준", "주원", "지호", "준우", "건우", "우진", "선우",
    "태윤", "성민", "재원", "현우", "지훈", "승현", "민재", "영호", "상우", "동현", "기범", "정환"
  ];

  // 구단주 성향 정규화 — 1시즌차는 philosophy(REBUILDING), 2시즌차+는 archetype(REBUILD)로 들어온다.
  //   단장에게 '보이는' 목표 문구가 숨은 성향과 어긋나면(예: 성향 MONEYBALL인데 목표는 대형 리빌딩)
  //   안내가 모순되지 않도록 목표 문구를 우선한다.
  function ownerArchetype(team) {
    const exp = (team && team.ownerExpectation) || {};
    const raw = exp.archetype || exp.philosophy || "PRESTIGE";
    const fallback = raw === "REBUILDING" ? "REBUILD" : raw;
    const goal = String(exp.goalTitle || "");
    if (goal.indexOf("리빌딩") >= 0 || goal.indexOf("육성") >= 0 || goal.indexOf("유망주") >= 0) return "REBUILD";
    if (goal.indexOf("우승") >= 0) return "PRESTIGE";
    if (goal.indexOf("가성비") >= 0 || goal.indexOf("흑자") >= 0) return "MONEYBALL";
    return fallback;
  }

  /* ── 데이터: team.frontOffice 지연 생성 · 시즌 만료 · 후보 갱신 ── */
  function ensureFrontOffice(context, team) {
    if (!context) return null;
    if (!team) team = typeof context.getUserTeam === "function" ? context.getUserTeam() : null;
    if (!team) return null;

    let fo = team.frontOffice;
    if (!fo || typeof fo !== "object") {
      fo = { heads: {}, candidates: {}, season: null };
      team.frontOffice = fo;
    }
    if (!fo.heads || typeof fo.heads !== "object") fo.heads = {};
    DEPTS.forEach((d) => {
      if (!(d in fo.heads)) fo.heads[d] = null;
    });
    if (!fo.candidates || typeof fo.candidates !== "object") fo.candidates = {};
    if (!fo.handled || typeof fo.handled !== "object") fo.handled = {};

    // 시즌이 바뀌면 계약 만료(전원 해임) + 후보 풀 갱신 + 처리 기록 초기화. 같은 해 재호출은 멱등.
    const curYear = Number(context.currentYear) || 2025;
    if (Number(fo.season) !== curYear) {
      DEPTS.forEach((d) => {
        fo.heads[d] = null;
      });
      refreshCandidates(context, team);
      fo.handled = {};
      fo.season = curYear;
    } else if (!fo.candidates.contracts) {
      refreshCandidates(context, team);
    }
    return fo;
  }

  /* ── 시즌별 '이미 위임 처리한 태스크' 기록 ──
     위임이 처리한 태스크가 브리핑 조건상 계속 떠 있어 매주 재처리되는 것을 막는다. */
  function handledList(context, team) {
    const fo = team && team.frontOffice;
    if (!fo) return null;
    const y = Number(context && context.currentYear) || 2025;
    if (!fo.handled || typeof fo.handled !== "object") fo.handled = {};
    if (!Array.isArray(fo.handled[y])) fo.handled[y] = [];
    return fo.handled[y];
  }
  function isHandled(context, team, id) {
    const list = handledList(context, team);
    return !!list && list.indexOf(id) >= 0;
  }
  function markHandled(context, team, id) {
    const list = handledList(context, team);
    if (list && list.indexOf(id) < 0) list.push(id);
  }
  function handledIdsFor(context, team) {
    if (!team) team = context && typeof context.getUserTeam === "function" ? context.getUserTeam() : null;
    const list = handledList(context, team);
    return new Set(list || []);
  }
  // 처리한 태스크의 엔진 측 부작용. STOVE 는 브리핑 조건과 12월 마감 자동처리(백스톱)가
  // 같은 플래그를 보므로, 위임이 처리했으면 백스톱이 재실행되지 않게 플래그를 세운다.
  function applyHandledSideEffects(context, id) {
    if (id === "STOVE_LEAGUE_RENEWAL_FA") context._lastOffseasonProcessedYear = context.currentYear;
  }

  function refreshCandidates(context, team) {
    const fo = team.frontOffice || (team.frontOffice = { heads: {}, candidates: {}, season: null });
    if (!fo.candidates || typeof fo.candidates !== "object") fo.candidates = {};
    const year = Number(context && context.currentYear) || 2025;
    const out = {};
    DEPTS.forEach((dept) => {
      const meta = DEPT_META[dept];
      const list = [];
      // 성향 3종을 '하나씩' 배정(결정론적 순열) — 후보가 서로 다른 전략을 제시하고, 추천 성향이 항상 존재한다
      const shuffleKey = `${year}:${team.id}:${dept}`;
      const order = meta.archetypes
        .map((_, i) => ({ i, r: seededRoll(`${shuffleKey}:ord:${i}`) }))
        .sort((a, b) => a.r - b.r)
        .map((x) => x.i);
      for (let i = 0; i < 3; i++) {
        const key = `${year}:${team.id}:${dept}:${i}`;
        const arch = meta.archetypes[order[i] % meta.archetypes.length];
        const skill = SKILL_MIN + Math.floor(seededRoll(key + ":skill") * SKILL_SPAN);
        const name =
          SURNAMES[Math.floor(seededRoll(key + ":s") * SURNAMES.length) % SURNAMES.length] +
          GIVEN[Math.floor(seededRoll(key + ":g") * GIVEN.length) % GIVEN.length];
        const salaryManwon = Math.round((5000 + skill * 180) / 100) * 100;
        list.push({ id: `${dept}_${year}_${i}`, name, dept, archetype: arch.key, skill, salaryManwon });
      }
      out[dept] = list;
    });
    fo.candidates = out;
    return out;
  }

  function getHeads(team) {
    const heads = team && team.frontOffice && team.frontOffice.heads;
    return heads || { contracts: null, scouting: null, trade: null };
  }

  /* ── 선임 / 교체 ── */
  function appointHead(context, team, dept, candidateId) {
    if (!team || !DEPT_META[dept]) return { ok: false, reason: "유효하지 않은 부서입니다." };
    const fo = team.frontOffice;
    if (!fo || !fo.candidates) return { ok: false, reason: "프런트 정보가 없습니다." };
    const cand = (fo.candidates[dept] || []).find((c) => c.id === candidateId);
    if (!cand) return { ok: false, reason: "후보를 찾을 수 없습니다." };

    let replacedNote = "";
    if (fo.heads[dept]) {
      const dis = dismissHead(context, team, dept);
      if (dis && dis.ok) replacedNote = " · 이전 팀장 교체";
    }
    team.budget = Math.max(0, Math.round((Number(team.budget) || 0) - cand.salaryManwon));
    fo.heads[dept] = Object.assign({}, cand, {
      years: 1,
      appointedDate: context && context.currentDate ? context.currentDate : null,
      stats: { handled: 0, exceptions: 0 }
    });
    const meta = DEPT_META[dept];
    return {
      ok: true,
      summary: `${meta.label} 팀장으로 ${cand.name} 선임 (${meta.skillLabel} ${cand.skill} · 연봉 ${(cand.salaryManwon / 10000).toFixed(1)}억)${replacedNote}`
    };
  }

  function dismissHead(context, team, dept) {
    if (!team || !DEPT_META[dept]) return { ok: false, reason: "유효하지 않은 부서입니다." };
    const fo = team.frontOffice;
    const head = fo && fo.heads ? fo.heads[dept] : null;
    if (!head) return { ok: false, reason: "해임할 팀장이 없습니다." };
    const penalty = Math.round((Number(head.salaryManwon) || 0) * DISMISS_RATE);
    team.budget = Math.max(0, Math.round((Number(team.budget) || 0) - penalty));
    team.ownerTrust = clamp(Math.round(Number(team.ownerTrust) || 0) - DISMISS_TRUST, 0, 100);
    fo.heads[dept] = null;
    return {
      ok: true,
      penalty,
      summary: `${DEPT_META[dept].label} 팀장 ${head.name} 해임 — 위약금 ${(penalty / 10000).toFixed(2)}억 차감 · 구단주 신임 −${DISMISS_TRUST}`
    };
  }

  /* ── 브리핑 통합: 시즌 첫 업무(최상단 필수) + 구단주 성향 추천 ── */
  function buildAppointTask(context, team) {
    if (!context || !team) return null;
    const fo = ensureFrontOffice(context, team);
    if (!fo) return null;
    const open = DEPTS.filter((d) => !fo.heads[d]);
    if (!open.length) return null;
    return {
      id: "APPOINT_HEADS",
      priority: "MUST_DO",
      badge: "🔴 필수",
      title: `[시즌 첫 업무] 프런트 부서장 인선 — 미임명 ${open.length}개 부서`,
      desc: `${open
        .map((d) => DEPT_META[d].label)
        .join(" / ")} 팀장을 선임하세요. 선임한 부서의 반복 업무는 팀장이 기본안으로 처리하고, 예외만 단장에게 보고합니다.`,
      targetTab: "manager",
      targetSubTab: "heads",
      quickActionLabel: "기본 인선 자동 임명"
    };
  }

  function autoAppointDefaults(context) {
    const team = context && typeof context.getUserTeam === "function" ? context.getUserTeam() : null;
    if (!team) return { ok: false, reason: "구단 정보가 없습니다." };
    const fo = ensureFrontOffice(context, team);
    if (!fo) return { ok: false, reason: "프런트 정보가 없습니다." };
    const arch = ownerArchetype(team);
    const appointed = [];
    DEPTS.forEach((dept) => {
      if (fo.heads[dept]) return;
      const meta = DEPT_META[dept];
      const want = meta.recByArchetype[arch];
      const list = fo.candidates[dept] || [];
      const cand = list.find((c) => c.archetype === want) || list[0];
      if (!cand) return;
      const res = appointHead(context, team, dept, cand.id);
      if (res.ok) appointed.push(dept);
    });
    if (!appointed.length) return { ok: false, reason: "이미 모든 부서에 팀장이 선임되어 있습니다." };
    return {
      ok: true,
      appointed,
      summary: `[오늘의 할 일 완료] 프런트 부서장 ${appointed.length}개 부서(${appointed
        .map((d) => DEPT_META[d].label)
        .join("·")}) 기본 인선을 완료했습니다!`
    };
  }

  const STATE_ADVICE = {
    PRESTIGE: {
      label: "우승 경쟁",
      title: "우승 경쟁 — 즉전력 보강(FA·트레이드)에 자원을 집중하세요",
      desc: "명문 구단의 목표는 우승입니다. 외국인·FA·코너 자원 보강을 우선하고 육성은 병행하세요."
    },
    MONEYBALL: {
      label: "가성비 운영",
      title: "가성비 운영 — 고액 연봉 정리와 효율 계약을 우선하세요",
      desc: "적은 비용으로 최대 효율을 냅니다. 재계약은 적정선에서, FA는 가성비 검증 후 접근하세요."
    },
    REBUILD: {
      label: "리빌딩",
      title: "리빌딩 — 드래프트·유망주 육성과 자산(지명권) 축적을 우선하세요",
      desc: "당장의 순위보다 미래 자산입니다. 유망주 발굴·2군 과제·지명권 확보에 자원을 배분하세요."
    }
  };

  function buildTeamStateAdvice(context, team) {
    if (!context || !team) return null;
    const adv = STATE_ADVICE[ownerArchetype(team)] || STATE_ADVICE.PRESTIGE;
    return {
      id: "TEAM_STATE_BRIEF",
      priority: "RECOMMENDED",
      badge: "🟡 추천",
      title: `[${adv.label}] ${adv.title}`,
      desc: adv.desc,
      targetTab: "pennant",
      targetSubTab: "home",
      quickActionLabel: null
    };
  }

  /* ── 위임 실행 / 보고 ── */
  function deptRows(context, execute) {
    const team = context && typeof context.getUserTeam === "function" ? context.getUserTeam() : null;
    if (!team) return [];
    const fo = ensureFrontOffice(context, team);
    if (!fo) return [];

    const A = gm().Assistant;
    const brief =
      A && typeof A.generateDailyBriefing === "function"
        ? A.generateDailyBriefing(context, { skipAuditIncrement: true })
        : { mustDo: [], recommended: [] };
    const due = [].concat(brief.mustDo || [], brief.recommended || []);
    const arch = ownerArchetype(team);

    return DEPTS.map((dept) => {
      const meta = DEPT_META[dept];
      const head = fo.heads[dept];
      // 이미 위임 처리한 태스크는 다시 세지 않고, 같은 주에 중복 실린 id(mustDo·recommended 양쪽)도 1회로 접는다
      const pending = [];
      const seenIds = new Set();
      due.forEach((t) => {
        if (meta.taskIds.indexOf(t.id) < 0 || seenIds.has(t.id) || isHandled(context, team, t.id)) return;
        seenIds.add(t.id);
        pending.push(t);
      });
      let handled = 0;
      const handledIds = [];

      if (execute && head && A && typeof A.executeAssistantQuickAction === "function") {
        pending
          .filter((t) => AUTO_IDS.has(t.id))
          .forEach((t) => {
            let res = null;
            try {
              res = A.executeAssistantQuickAction(context, t.id);
            } catch (e) {
              res = null;
            }
            if (res && res.ok) {
              handled += 1;
              handledIds.push(t.id);
              markHandled(context, team, t.id);
              applyHandledSideEffects(context, t.id);
            }
          });
        head.stats = head.stats || { handled: 0, exceptions: 0 };
        head.stats.handled += handled;
      }

      // 미임명 부서는 그 부서의 반복 업무가 전부 단장 몫(=예외)이다
      const exceptions = head ? Math.max(0, pending.length - handled) : pending.length;
      if (execute && head) head.stats.exceptions += exceptions;
      return {
        dept,
        label: meta.label,
        head: head ? head.name : null,
        handled,
        exceptions,
        handledIds,
        totalHandled: head && head.stats ? head.stats.handled : 0,
        note: meta.noteByArchetype[arch] || ""
      };
    });
  }

  function getDeptReport(context) {
    return deptRows(context, false);
  }

  /**
   * 주간 진행 시 팀장 위임 실행 — 지금 브리핑에 떠 있는(=아직 처리 안 된) 기본안 태스크만 처리한다.
   * 처리된 태스크는 브리핑 조건에서 사라지므로 마감 자동처리(백스톱)와 겹치지 않는다.
   * UI 진행 경로에서만 호출된다(헤드리스 검증 궤적 불변).
   */
  function runDelegatedWeek(context) {
    const empty = { totalHandled: 0, handledIds: [], exceptions: 0, rows: [] };
    if (!context || context._fastAuditMode) return empty;
    const rows = deptRows(context, true);
    const handledIds = [];
    rows.forEach((r) => (r.handledIds || []).forEach((id) => handledIds.push(id)));
    return {
      totalHandled: handledIds.length,
      handledIds,
      exceptions: rows.reduce((s, r) => s + r.exceptions, 0),
      rows
    };
  }

  /* ── 자가점검 (assert 기반 · 외부 프레임워크 없음) ── */
  function selfCheck() {
    const errors = [];
    const team = { id: "TEST", budget: 3000000, ownerTrust: 60, ownerExpectation: { archetype: "REBUILD" } };
    const ctx = { currentYear: 2025, currentDate: "2025-01-01", _fastAuditMode: true, getUserTeam: () => team };
    try {
      // 1) 지연 생성 + 멱등
      const fo1 = ensureFrontOffice(ctx, team);
      const snapshot = JSON.stringify(fo1.candidates);
      ensureFrontOffice(ctx, team);
      if (JSON.stringify(fo1.candidates) !== snapshot) errors.push("ensureFrontOffice 재호출이 후보를 바꿨습니다.");
      if (DEPTS.some((d) => fo1.heads[d] !== null)) errors.push("초기 heads 가 null 이 아닙니다.");

      // 2) 후보 3명 · 결정론
      const rc = refreshCandidates(ctx, team);
      DEPTS.forEach((d) => {
        if ((rc[d] || []).length !== 3) errors.push(d + " 후보 수가 3이 아닙니다.");
      });
      if (JSON.stringify(rc) !== JSON.stringify(refreshCandidates(ctx, team))) errors.push("refreshCandidates 가 결정론이 아닙니다.");

      // 3) 선임 → 예산 차감 · head 설정
      const cand = rc.contracts[0];
      const before = team.budget;
      const ap = appointHead(ctx, team, "contracts", cand.id);
      if (!ap.ok) errors.push("appointHead 실패: " + ap.reason);
      if (before - team.budget !== cand.salaryManwon) errors.push("선임 예산 차감이 연봉과 다릅니다.");
      if (!getHeads(team).contracts) errors.push("선임 후 head 가 없습니다.");

      // 4) 해임 → 위약금 · 신임 차감 · head 제거
      const b2 = team.budget;
      const t2 = team.ownerTrust;
      const dis = dismissHead(ctx, team, "contracts");
      if (!dis.ok) errors.push("dismissHead 실패: " + dis.reason);
      if (b2 - team.budget !== Math.round(cand.salaryManwon * DISMISS_RATE)) errors.push("해임 위약금이 다릅니다.");
      if (t2 - team.ownerTrust !== DISMISS_TRUST) errors.push("해임 신임 차감이 다릅니다.");
      if (getHeads(team).contracts !== null) errors.push("해임 후 head 가 남아 있습니다.");

      // 5) buildAppointTask — 미임명이면 non-null, 전부 선임이면 null
      if (!buildAppointTask(ctx, team)) errors.push("미임명 상태인데 buildAppointTask 가 null 입니다.");
      autoAppointDefaults(ctx);
      if (buildAppointTask(ctx, team)) errors.push("전부 선임 후 buildAppointTask 가 non-null 입니다.");

      // 6) 되돌릴 수 없는 트레이드는 자동 금지
      if (AUTO_IDS.has("AI_TRADE_OFFER")) errors.push("AI_TRADE_OFFER 가 AUTO_IDS 에 포함됐습니다.");

      // 7) fast mode(헤드리스) 위임은 no-op
      if (runDelegatedWeek(ctx).totalHandled !== 0) errors.push("fast mode 에서 위임이 실행됐습니다.");
    } catch (e) {
      errors.push("예외: " + (e && e.message ? e.message : String(e)));
    }
    return { ok: errors.length === 0, errors };
  }

  return {
    DEPTS,
    DEPT_META,
    AUTO_IDS,
    ownerArchetype,
    ensureFrontOffice,
    refreshCandidates,
    getHeads,
    appointHead,
    dismissHead,
    buildAppointTask,
    autoAppointDefaults,
    buildTeamStateAdvice,
    getDeptReport,
    runDelegatedWeek,
    handledIdsFor,
    isHandled,
    selfCheck
  };
});
