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
  const DEPTS = ["contracts", "scouting", "trade", "futures", "ops", "coaching"];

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
    },
    futures: {
      label: "육성·2군",
      skillKey: "development",
      skillLabel: "육성안목",
      taskIds: ["CALLUP_RECOMMENDATION", "FUTURES_DEV_ASSIGN"],
      archetypes: [
        { key: "AGGRESSIVE_PROMO", label: "과감 승격", desc: "성장한 유망주를 과감히 1군으로" },
        { key: "PATIENT_DEV", label: "인내 육성", desc: "2군에서 충분히 키워 승격" },
        { key: "DATA_DEV", label: "데이터 훈련", desc: "맞춤훈련·지표 기반 성장" }
      ],
      recByArchetype: { PRESTIGE: "AGGRESSIVE_PROMO", MONEYBALL: "DATA_DEV", REBUILD: "PATIENT_DEV" },
      noteByArchetype: {
        PRESTIGE: "즉시전력 유망주를 과감히 1군에 올린다",
        MONEYBALL: "맞춤훈련으로 저비용 성장 극대화",
        REBUILD: "2군에서 기량을 충분히 키워 승격"
      }
    },
    ops: {
      label: "구단 운영",
      skillKey: "management",
      skillLabel: "운영 감각",
      taskIds: ["FACILITY_INVEST_REC"],
      archetypes: [
        { key: "INVEST_FIRST", label: "선제 투자", desc: "인프라에 과감히 선투자" },
        { key: "FISCAL_OPS", label: "신중 재무", desc: "여유 예산을 지키며 검토" },
        { key: "BALANCED_OPS", label: "균형 운영", desc: "부문별 요구를 균형 배분" }
      ],
      recByArchetype: { PRESTIGE: "INVEST_FIRST", MONEYBALL: "FISCAL_OPS", REBUILD: "BALANCED_OPS" },
      noteByArchetype: {
        PRESTIGE: "인프라 선투자로 장기 경쟁력 확보",
        MONEYBALL: "지출 효율을 따져 시설 투자 검토",
        REBUILD: "재활·육성 인프라 우선 투자"
      }
    },
    coaching: {
      label: "코칭·사기",
      skillKey: "leadership",
      skillLabel: "지도력",
      taskIds: ["MORALE_TRADE_DEMAND"],
      archetypes: [
        { key: "PLAYER_COACH", label: "선수 밀착", desc: "면담으로 선수단 신뢰 회복" },
        { key: "DISCIPLINE", label: "엄정 단속", desc: "규율로 팀 기강 확립" },
        { key: "MOTIVATOR", label: "동기부여", desc: "동기 부여로 분위기 전환" }
      ],
      recByArchetype: { PRESTIGE: "MOTIVATOR", MONEYBALL: "DISCIPLINE", REBUILD: "PLAYER_COACH" },
      noteByArchetype: {
        PRESTIGE: "핵심 선수 사기를 최우선 관리",
        MONEYBALL: "사기 저하 신호를 조기 정리",
        REBUILD: "젊은 선수단 신뢰 구축"
      }
    }
  };

  // 팀장이 자동 처리하는 '기본안' 범위. 여기 없으면(= 되돌릴 수 없거나 큰 가치) 항상 예외로 보고한다.
  const AUTO_IDS = new Set([
    "STOVE_LEAGUE_RENEWAL_FA",
    "PROTECTION_LIST_SUBMIT",
    "DRAFT_WEEK",
    "SCOUT_DISPATCH_CHECK",
    "FOREIGN_6WK_ACTION",
    // 후속 확장: 육성·코칭의 정형 업무(가역·무지출). 시설 증축(FACILITY_INVEST_REC)은 대형 지출·불가역이라 제외 → 항상 예외.
    "CALLUP_RECOMMENDATION",
    "FUTURES_DEV_ASSIGN",
    "MORALE_TRADE_DEMAND"
  ]);

  /* ── [요청] 부서 위임 정책 — 팀장별로 '위임(자동 처리)' 또는 '승인(보고만·승인은 단장)' 선택.
     미설정 = AUTO(현행 유지 · 구세이브 호환). APPROVE 인 부서는 팀장이 기본안을 실행하지 않고,
     해당 업무는 단장의 결정 대기함에 그대로 남아 단장이 직접(또는 비서 실행으로) 처리한다. ── */
  function getDelegationPolicy(context, dept) {
    const d = context && context.deptDelegation;
    return d && d[dept] === "APPROVE" ? "APPROVE" : "AUTO";
  }
  function setDelegationPolicy(context, dept, policy) {
    if (!context || DEPTS.indexOf(dept) < 0) return { ok: false, reason: "알 수 없는 부서입니다." };
    if (!context.deptDelegation || typeof context.deptDelegation !== "object") context.deptDelegation = {};
    context.deptDelegation[dept] = policy === "APPROVE" ? "APPROVE" : "AUTO";
    return { ok: true, dept, policy: context.deptDelegation[dept] };
  }

  /* ── [요청] 팀장 예외 제안 결재 — 승인(팀장 기본안 즉시 실행) / 거부(제안 기각·단장 몫 유지).
     거부는 context.deptEscalationRejects 에 기록되어 부서 이슈 목록에서 내려가고, 태스크는 단장 할 일로 남는다. ── */
  function approveEscalatedTask(context, dept, taskId) {
    const team = context && typeof context.getUserTeam === "function" ? context.getUserTeam() : null;
    if (!team || !Array.isArray(DEPTS) || DEPTS.indexOf(dept) < 0) return { ok: false, reason: "부서를 찾을 수 없습니다." };
    const fo = ensureFrontOffice(context, team);
    const head = fo && fo.heads ? fo.heads[dept] : null;
    if (!head) return { ok: false, reason: "이 부서는 팀장이 없습니다 — 단장이 직접 처리하세요." };
    const A = gm().Assistant;
    // [수정·감사8] 중복 승인 차단 — isHandled 가드 없이 실행기 2회·handled 카운터 2증가(실측)
    if (isHandled(context, team, taskId)) {
      return { ok: true, already: true, taskId, summary: "이미 처리된 승인 항목입니다." };
    }
    if (!A || typeof A.executeAssistantQuickAction !== "function") return { ok: false, reason: "실행기를 찾을 수 없습니다." };
    // 위임 자동 처리와 동일한 가드(드래프트 당일은 단장 직접 지명 보장)를 결재에도 적용
    if (taskId === "DRAFT_WEEK" && String(context.currentDate || "") <= `${context.currentYear || 2025}-09-23`) {
      return { ok: false, reason: "신인 드래프트 당일(9/23)은 단장이 직접 지명합니다 — 9/24부터 승인할 수 있습니다." };
    }
    let res = null;
    try {
      res = A.executeAssistantQuickAction(context, taskId, {
        salaryPolicy: salaryPolicyFor(head),
        negotiationDiscount: contractDiscountFor(head),
        respectDeadlines: true
      });
    } catch (e) {
      res = null;
    }
    if (!res || !res.ok) return { ok: false, reason: (res && res.reason) || "승인 실행에 실패했습니다." };
    markHandled(context, team, taskId);
    applyHandledSideEffects(context, taskId);
    head.stats = head.stats || { handled: 0, exceptions: 0 };
    head.stats.handled += 1;
    if (context.deptEscalationRejects) delete context.deptEscalationRejects[taskId]; // 기각 기록 정리
    return { ok: true, taskId, summary: res.summary || "팀장 기본안을 승인·실행했습니다." };
  }

  function rejectEscalatedTask(context, dept, taskId) {
    if (!context || DEPTS.indexOf(dept) < 0 || !taskId) return { ok: false, reason: "부서·태스크를 찾을 수 없습니다." };
    if (!context.deptEscalationRejects || typeof context.deptEscalationRejects !== "object") context.deptEscalationRejects = {};
    context.deptEscalationRejects[taskId] = { dept, date: context.currentDate || null };
    return { ok: true, taskId };
  }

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
  /** 프런트 부서장 계약 시즌 키 — 11~12월 스토브리그 인선은 익년 시즌용(새해 1월 1일 해임 방지) */
  function frontOfficeSeasonOf(context) {
    const y = Number(context && context.currentYear) || 2025;
    const mm = Number(String((context && context.currentDate) || "").slice(5, 7)) || 1;
    return mm >= 11 ? y + 1 : y;
  }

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

    // 시즌이 바뀌면 계약 만료(전원 해임) + 후보 풀 갱신 + 처리 기록 초기화. 같은 시즌 재호출은 멱등.
    const curSeason = frontOfficeSeasonOf(context);
    if (Number(fo.season) !== curSeason) {
      DEPTS.forEach((d) => {
        const h = fo.heads[d];
        const appDate = h && typeof h.appointedDate === "string" ? h.appointedDate : "";
        const appY = Number(appDate.slice(0, 4)) || 0;
        const appM = Number(appDate.slice(5, 7)) || 0;
        // 구세이브 보호: 직전 해 11~12월 스토브리그에 임명된 부서장은 현 시즌(appY + 1)용 인선이므로 보존
        const appointedForThisSeason = appY > 0 && appM >= 11 && appY + 1 === curSeason;
        if (!appointedForThisSeason) fo.heads[d] = null;
      });
      refreshCandidates(context, team);
      fo.handled = {};
      fo.season = curSeason;
    } else if (!fo.candidates.contracts || DEPTS.some((d) => !(fo.candidates[d] || []).length)) {
      // 구세이브가 후속 확장 부서(futures·ops·coaching) 후보를 갖지 않으면 그 자리에서 채운다.
      //   후보는 (시즌·구단·부서) 결정론이라 기존 부서 후보는 그대로다.
      refreshCandidates(context, team);
    }
    return fo;
  }

  /* ── 시즌별 '이미 위임 처리한 태스크' 기록 ──
     위임이 처리한 태스크가 브리핑 조건상 계속 떠 있어 매주 재처리되는 것을 막는다. */
  function handledList(context, team) {
    const fo = team && team.frontOffice;
    if (!fo) return null;
    const y = frontOfficeSeasonOf(context);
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
    if (id === "STOVE_LEAGUE_RENEWAL_FA") {
      // [수정·감사6] 브리핑·백스톱과 같은 스토브 시즌 키로 기록(같은 겨울의 1월 재등장 방지)
      const off = gm().Offseason;
      context._lastOffseasonProcessedStoveKey =
        off && typeof off.getStoveSeasonKey === "function" ? off.getStoveSeasonKey(context) : context.currentYear;
    }
  }

  function refreshCandidates(context, team) {
    const fo = team.frontOffice || (team.frontOffice = { heads: {}, candidates: {}, season: null });
    if (!fo.candidates || typeof fo.candidates !== "object") fo.candidates = {};
    const year = frontOfficeSeasonOf(context);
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
    if (heads) return heads;
    const empty = {};
    DEPTS.forEach((d) => (empty[d] = null));
    return empty;
  }

  /* ── 선임 / 교체 ── */
  function appointHead(context, team, dept, candidateId) {
    if (!team || !DEPT_META[dept]) return { ok: false, reason: "유효하지 않은 부서입니다." };
    const fo = team.frontOffice;
    if (!fo || !fo.candidates) return { ok: false, reason: "프런트 정보가 없습니다." };
    const cand = (fo.candidates[dept] || []).find((c) => c.id === candidateId);
    if (!cand) return { ok: false, reason: "후보를 찾을 수 없습니다." };

    // [수정·감사] 같은 후보 재선임은 무동작 — 기존엔 해임(위약금 50%·신임 −3) 후 재선임으로 조용히 차감됐다(멱등성)
    if (fo.heads[dept] && fo.heads[dept].id === cand.id) {
      return { ok: true, already: true, summary: `${DEPT_META[dept].label} 팀장 ${cand.name} — 이미 선임되어 있습니다(변경 없음).` };
    }

    let replacedNote = "";
    if (fo.heads[dept]) {
      const dis = dismissHead(context, team, dept);
      if (dis && dis.ok) replacedNote = " · 이전 팀장 교체";
    }
    // [수정·감사] 예산 증감은 공통 하한(-750,000)으로 — 기존 Math.max(0,…)는 적자 예산을 0으로 소거했다
    team.budget = clamp(Math.round((Number(team.budget) || 0) - cand.salaryManwon), -750000, 10000000);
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
    team.budget = clamp(Math.round((Number(team.budget) || 0) - penalty), -750000, 10000000); // [수정·감사] 공통 하한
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
    // [수정·감사] 자동 기본 인선 유예용 — 카드가 처음 노출된 날을 기억한다(스펙 "시즌 첫 주를 넘기면 자동 임명" —
    //   기존엔 첫 진행 클릭의 pre-call에서 6부서가 일괄 자동 임명되어 단장이 고를 창구가 사라졌다)
    const seenKey = `_deptHeadsSeenDate_${context.currentYear || ""}`;
    if (!context[seenKey]) context[seenKey] = String(context.currentDate || "");
    return {
      id: "APPOINT_HEADS",
      priority: "MUST_DO",
      badge: "🔴 필수",
      title: `[시즌 첫 업무] 프런트 부서장 인선 — 미임명 ${open.length}개 부서`,
      desc: `${open
        .map((d) => DEPT_META[d].label)
        .join(" / ")} 팀장을 선임하세요. 선임한 부서의 반복 업무는 팀장이 기본안으로 처리하고, 예외만 단장에게 보고합니다.`,
      targetTab: "pennant",
      targetSubTab: "heads", // 단장실 › 프런트 부서장 면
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

  /* ── 예외 세분 규칙 — 기본안이라도 '지출·한도' 위험이 있으면 팀장이 결정하지 않고 단장에게 올린다 ── */
  function riskFlags(context, team) {
    const ext = gm().Extensions || {};
    const payroll = typeof team.getTotalPayroll === "function" ? team.getTotalPayroll() : 0;
    const room = (Number(team.budget) || 0) - payroll;
    let capPct = null;
    if (typeof ext.getTop40DomesticPayroll === "function" && typeof ext.getSalaryCapLimit === "function") {
      const cap = ext.getSalaryCapLimit(context);
      if (cap > 0) capPct = Math.round((ext.getTop40DomesticPayroll(team, context) / cap) * 100);
    }
    // 92%+는 '상한 임박'(관찰 지표) — 예외로 올리되, 고능력 팀장은 흡수한다(아래 규칙표)
    return {
      room,
      capPct,
      deficit: room < 0,
      capWarning: capPct != null && capPct > 100,
      capNear: capPct != null && capPct >= 92 && capPct <= 100
    };
  }

  /* 예외 규칙표 — (위험 플래그) → 단장에게 올릴 사유. minSkill 미만인 팀장만 올린다(높으면 흡수) → 스펙 §94.
     적자·상한 초과는 누구도 자동 지출할 수 없다(항상 예외). 92~100% 구간만 능력치로 흡수 여부가 갈린다. */
  const ESCALATION_RULES = [
    { flag: "deficit", minSkill: Infinity, reason: () => "여유 예산 적자 — 지출 규모는 단장이 판단" },
    { flag: "capWarning", minSkill: Infinity, reason: (r) => `예산 상한 초과(${r.capPct}%) — 제재 위험` },
    { flag: "capNear", minSkill: 80, reason: (r) => `예산 상한 임박(${r.capPct}%) — 고능력 팀장만 흡수` }
  ];

  function escalationReason(dept, taskId, risks, head) {
    // 지출 기본안(비시즌 연봉·FA 일괄)만 대상 — 다른 부서 기본안은 지출 위험이 없다
    if (dept !== "contracts" || taskId !== "STOVE_LEAGUE_RENEWAL_FA") return null;
    const skill = head && typeof head.skill === "number" ? head.skill : 0;
    const rule = ESCALATION_RULES.find((x) => risks[x.flag] && skill < x.minSkill);
    return rule ? rule.reason(risks) : null;
  }

  // 팀장의 협상력이 낮으면 '후한 제시'(오버페이), 높으면 '정가'(오버페이 억제) — 스펙 §6
  // [수정] 아키타입(공격적 FA/합리 재무/데이터 가성비)도 실행 파라미터에 반영 — 기존엔 skill 만 읽어 '팀장을 고른다'가 표시용 장식이었다
  function salaryPolicyFor(head) {
    if (!head || typeof head.skill !== "number") return "GENEROUS";
    const fairAt = head.archetype === "MONEYBALL" ? 58 : head.archetype === "AGGRESSIVE_FA" ? 78 : head.archetype === "FISCAL" ? 64 : 68;
    return head.skill >= fairAt ? "FAIR" : "GENEROUS";
  }

  // 협상력에 비례한 계약금 절감(0~5%). 엔진의 '협상의 달인' 할인 훅(context.negotiationDiscount)을 그대로 쓴다 — 스펙 §93.
  //   협상력 68 미만은 0(오버페이는 위 GENEROUS 정책이 담당), 68→0%, 92→5% 선형.
  function contractDiscountFor(head) {
    if (!head || typeof head.skill !== "number") return 0;
    const base = clamp(((head.skill - 68) / (92 - 68)) * 0.05, 0, 0.05);
    // [수정] 아키타입 가산 — 데이터 가성비 팀장은 교섭 +1%p, 공격적 FA 팀장은 정가/오버페이 경향(−1%p)
    const adj = head.archetype === "MONEYBALL" ? 0.01 : head.archetype === "AGGRESSIVE_FA" ? -0.01 : 0;
    return clamp(base + adj, 0, 0.06);
  }

  /* ── 사장·구단주 승인 게이트 (3안) — 되돌릴 수 없고 규모가 큰 결정은 상위 계층 결재가 필요하다.
        실제 KBO는 단장=실행, 사장·구단주=인선·대형 계약 승인(하향식). 승인 확률은 성향·신임으로 결정된다. ── */
  const CONTRACT_APPROVAL_THRESHOLD = 300000; // 30억 원 이상 = 대형 계약(구단주 승인 대상)
  function ownerApproval(context, kind, amountManwon) {
    const team = context && typeof context.getUserTeam === "function" ? context.getUserTeam() : null;
    if (!team) return { ok: true };
    // 감독·코치 인선은 '구단주 지목' 영역 — 낮은 확률로 구단주가 개입해 지목한다(하향식 인선 시나리오).
    if (kind === "MANAGER_HIRE") {
      const arch = ownerArchetype(team);
      const trust = Number(team.ownerTrust) || 60;
      const nomProb = clamp((arch === "PRESTIGE" ? 0.35 : arch === "MONEYBALL" ? 0.2 : 0.15) + (60 - trust) / 300, 0.05, 0.6);
      const roll = seededRoll(`${context.currentYear}:${context.currentDate}:${team.id}:nominateManager`);
      if (roll < nomProb) return { ok: true, nominated: true, reason: `구단주 지목(성향 ${arch} · 신임 ${trust})` };
      return { ok: true, nominated: false };
    }
    if (kind !== "BIG_CONTRACT") return { ok: true };
    const amt = Number(amountManwon) || 0;
    if (amt < CONTRACT_APPROVAL_THRESHOLD) return { ok: true };
    const trust = Number(team.ownerTrust) || 60;
    const arch = ownerArchetype(team);
    const base = arch === "PRESTIGE" ? 0.85 : arch === "MONEYBALL" ? 0.6 : 0.4; // 대형 영입 성향
    const pr = clamp(base + (trust - 60) / 200 - (amt - CONTRACT_APPROVAL_THRESHOLD) / 2000000, 0.05, 0.95);
    const roll = seededRoll(`${context.currentYear}:${context.currentDate}:${team.id}:approve:${Math.round(amt)}`);
    if (roll <= pr) return { ok: true, line: `구단주 승인 — 성향 ${arch} · 신임 ${trust}` };
    return {
      ok: false,
      reason: `구단주가 이 대형 계약(${(amt / 10000).toFixed(1)}억) 승인을 보류했습니다 — 성향 ${arch} · 신임 ${trust}. 규모를 줄이거나 신임을 올린 뒤 다시 요청하세요.`
    };
  }

  /* ── 트레이드 팀장: '성사'는 자동 결정하지 않는다(되돌릴 수 없는 행동 = 예외).
        대신 보류 오퍼의 손익을 계산해 검토 우선순위만 매긴다 — 단장의 판단 부담을 줄인다. ── */
  /* 선수 가치는 엔진과 같은 단일 출처를 쓴다 — AI 오퍼 생성기(KBO_GM.AIGM.playerVal)와
     같은 함수라 '우리 평가'와 '상대 평가'가 어긋나지 않는다. 없을 때만 같은 공식으로 폴백. */
  function tradePlayerValue(context, p) {
    if (!p) return 0;
    const AIGM = gm().AIGM;
    if (AIGM && typeof AIGM.playerVal === "function") {
      try {
        return AIGM.playerVal(context, p);
      } catch (e) {
        /* 폴백 */
      }
    }
    // AIGM 미로드 시 폴백 — 같은 순잉여가치 정본식(gm-schema › playerSurplusManwon)을 직접 호출한다.
    const schema = gm();
    if (schema && typeof schema.playerSurplusManwon === "function") return schema.playerSurplusManwon(context, p);
    const ovr = typeof p.getTrueOvr === "function" ? p.getTrueOvr() : Number(p.ovr) || 70;
    const pot = Number(p.potential) || 70;
    const age = Number(p.age) || 24;
    return ovr * 0.65 + pot * 0.35 - Math.max(0, age - 30) * 1.5;
  }

  function adviseTradeOffers(context, team, head) {
    if (!context || !team) return { offers: [], best: null };
    const pending = (context.pendingEvents || []).filter(
      (e) => e && e.type === "AI_TRADE_OFFER" && !e.resolved && e.teamId === team.id
    );
    const offers = pending
      .map((e) => {
        const want = team.getAllPlayers().find((p) => p.id === e.wantPlayerId) || null;
        const buyer = typeof context.getTeam === "function" ? context.getTeam(e.fromTeamId) : null;
        const give = buyer && e.givePlayerId ? buyer.getAllPlayers().find((p) => p.id === e.givePlayerId) || null : null;
        const resolveFailed = !want || Boolean(e.givePlayerId && !give);
        // [보강 1안] 현금 = 가치 1:1(만원) — 단일 통화(순잉여가치)로 손익 계산
        const netVal = resolveFailed
          ? null
          : tradePlayerValue(context, give) + (Number(e.cashGiveManwon) || 0) - tradePlayerValue(context, want);
        // 대상/제공 선수를 못 찾으면(이적·은퇴 등) 값을 0으로 눕혀 잘못된 판정을 내리지 않는다 — '판단 보류'
        const verdict = resolveFailed ? "판단 보류" : netVal >= 10000 ? "추천" : netVal <= -10000 ? "비추천" : "보통";
        return {
          id: e.id,
          fromTeamName: e.fromTeamName || (buyer && buyer.name) || e.fromTeamId,
          wantName: e.wantPlayerName,
          giveName: give ? give.name : e.givePlayerName || "현금",
          cash: Number(e.cashGiveManwon) || 0,
          netVal: resolveFailed ? null : Math.round(netVal * 10) / 10,
          verdict
        };
      })
      .sort((a, b) => (b.netVal == null ? -Infinity : b.netVal) - (a.netVal == null ? -Infinity : a.netVal));
    return { offers, best: offers[0] || null, network: head ? head.skill : null };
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

    // [요청] 기각(거부) 기록 GC — 부서별 pending 이 아니라 '전역 due' 기준으로 정리해야 한다.
    //   (부서 루프 안에서 다른 부서의 pending 을 기준으로 지우면 남의 기각이 소멸한다 — 실측 버그)
    //   브리핑에서 완전히 사라진(처리·소멸) 태스크의 기각 기록만 제거.
    if (context.deptEscalationRejects && typeof context.deptEscalationRejects === "object") {
      const dueIds = new Set(due.map((t) => t.id));
      Object.keys(context.deptEscalationRejects).forEach((id) => {
        if (!dueIds.has(id)) delete context.deptEscalationRejects[id];
      });
    }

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
      // [요청] 단장이 거부한 팀장 예외 제안은 부서 이슈에서 내린다 — 태스크 자체는 단장 할 일로 남는다.
      //   (기각 기록 GC 는 위에서 전역 due 기준으로 1회 수행)
      const rejects = context.deptEscalationRejects && typeof context.deptEscalationRejects === "object" ? context.deptEscalationRejects : {};
      const activePending = pending.filter((t) => !rejects[t.id]);
      // 예외로 올릴 기본안(지출 위험)을 먼저 가려낸다 — 팀장이 있어도 이건 단장이 판단한다
      const risks = riskFlags(context, team);
      const escalated = head
        ? activePending
            .filter((t) => AUTO_IDS.has(t.id))
            .map((t) => ({ id: t.id, title: stripTitle(t.title), reason: escalationReason(dept, t.id, risks, head) }))
            .filter((x) => x.reason)
        : [];
      const escalatedIds = new Set(escalated.map((x) => x.id));

      let handled = 0;
      const handledIds = [];
      const handledTitles = [];
      const policy = getDelegationPolicy(context, dept); // [요청] 위임 정책 — APPROVE 면 팀장은 보고만

      if (execute && head && policy === "AUTO" && A && typeof A.executeAssistantQuickAction === "function") {
        pending
          .filter((t) => {
            if (!AUTO_IDS.has(t.id) || escalatedIds.has(t.id)) return false;
            if (rejects[t.id]) return false; // [요청] 단장이 거부한 제안은 다음 진행에서도 자동 실행하지 않는다
            // [버그 수정] 신인 드래프트(9/23)는 당일 단장 직접 지명이 보장되어야 한다 —
            //   9/23 이전·당일에는 스카우트팀이 대신 지명하지 않고, 9/24부터(진행이 하루를 넘긴 뒤) 남은 라운드만 마무리한다.
            //   (위임이 9/23에 runFullDraft 를 실행해 단장의 1~3R 직접 지명 기회를 통째로 삼키던 문제)
            if (t.id === "DRAFT_WEEK" && String(context.currentDate || "") <= `${context.currentYear || 2025}-09-23`) return false;
            return true;
          })
          .forEach((t) => {
            let res = null;
            try {
              res = A.executeAssistantQuickAction(context, t.id, {
                salaryPolicy: salaryPolicyFor(head),
                negotiationDiscount: contractDiscountFor(head),
                respectDeadlines: true // [버그 수정] 위임 자동 처리는 아직 오지 않은 마감(FA 1/15·외국인 1/31)을 앞당기지 않는다
              });
            } catch (e) {
              res = null;
            }
            if (res && res.ok) {
              handled += 1;
              handledIds.push(t.id);
              handledTitles.push(stripTitle(t.title));
              markHandled(context, team, t.id);
              applyHandledSideEffects(context, t.id);
            }
          });
        head.stats = head.stats || { handled: 0, exceptions: 0 };
        head.stats.handled += handled;
      }

      // 미임명 부서는 그 부서의 반복 업무가 전부 단장 몫(=예외)이다. 예외로 올린 기본안도 예외에 포함된다.
      //   [요청] 거부(기각)된 제안은 부서 이슈 집계에서 제외 — 태스크는 단장의 결정 대기함에 그대로 남는다.
      const exceptions = head ? Math.max(0, activePending.length - handled) : activePending.length;
      if (execute && head) {
        // [수정] 진행 1회(같은 날짜)당 1번만 집계 — 진행 전/후 runDelegatedWeek 2회 호출로 예외 카운터가 배증되던 문제
        if (head.stats._lastExceptionCountDate !== context.currentDate) {
          head.stats._lastExceptionCountDate = context.currentDate;
          head.stats.exceptions += exceptions;
        }
      }

      // [수정] 소견은 실제 발신자(팀장) 아키타입 기준 — 기존엔 구단주 성향(arch) 문구라 발신자와 불일치했다
      let note = head && head.archetype
        ? ((meta.archetypes.find((a) => a.key === head.archetype) || {}).desc || meta.noteByArchetype[arch] || "")
        : meta.noteByArchetype[arch] || "";
      let offers = null;
      if (dept === "trade" && head) {
        const adv = adviseTradeOffers(context, team, head);
        offers = adv.offers;
        if (adv.best && adv.best.netVal != null) {
          note = `보류 오퍼 ${adv.offers.length}건 · 최우선 ${adv.best.fromTeamName} ${adv.best.netVal >= 0 ? "+" : ""}${adv.best.netVal} → ${adv.best.verdict} (성사는 단장 결정)`;
        } else if (adv.offers.length) {
          note = `보류 오퍼 ${adv.offers.length}건 — 선수 식별 불가로 손익 판단 보류 (성사는 단장 결정)`;
        }
      }

      // 이번 위임에서 실제로 쓴 계약 품질(능력치 계수) — 보고에 남긴다
      let quality = null;
      if (dept === "contracts" && head && handled > 0) {
        const d = contractDiscountFor(head);
        quality = d > 0 ? `협상력 ${head.skill} — 계약금 −${Math.round(d * 100)}% 교섭` : "정가 교섭";
      }

      return {
        dept,
        label: meta.label,
        head: head ? head.name : null,
        policy, // [요청] AUTO | APPROVE (UI 배지·안내용)
        handled,
        exceptions,
        handledIds,
        handledTitles,
        escalations: escalated,
        offers,
        quality,
        totalHandled: head && head.stats ? head.stats.handled : 0,
        note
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
  /* ── 부서 업무 보고 — 팀장이 일을 마치면 단장실로 보내는 '보고서' ──
     날짜 진행(=위임 실행)마다, 일이 있었던 부서만 보고를 한 건 남긴다. (하루씩 넘기면 일일, 주 단위로 넘기면 주간 보고) */
  const REPORT_CAP = 30;

  function stripTitle(title) {
    return String(title == null ? "" : title)
      .replace(/^\[[^\]]*\]\s*/, "")
      .trim();
  }

  function buildReportEntry(context, row) {
    const lines = [];
    if (row.handled > 0) {
      lines.push(`처리 ${row.handled}건${row.handledTitles && row.handledTitles.length ? ` — ${row.handledTitles.join(" · ")}` : ""}`);
    }
    if (row.exceptions > 0) {
      const why = (row.escalations || []).map((x) => x.reason).join(" / ");
      lines.push(`예외 ${row.exceptions}건 — ${why || "단장 판단 대기"}`);
    } else {
      lines.push("예외 없음");
    }
    if (row.quality) lines.push(`품질: ${row.quality}`);
    if (row.offers && row.offers.length) {
      const best = row.offers[0];
      lines.push(`보류 오퍼 ${row.offers.length}건 — 최우선 ${best.fromTeamName} ${best.netVal >= 0 ? "+" : ""}${best.netVal} (${best.verdict})`);
    } else if (row.note) {
      lines.push(`소견: ${row.note}`);
    }
    return {
      date: context.currentDate || null,
      year: Number(context.currentYear) || null,
      week: Number(context.currentWeek) || null,
      dept: row.dept,
      label: row.label,
      head: row.head,
      handled: row.handled,
      exceptions: row.exceptions,
      lines
    };
  }

  /** 시즌 첫 인선을 미처리로 넘겼으면 기본 인선으로 채운다 (스펙 §5: 최상단 필수 + 미처리 시 자동, 소프트락 없음).
      진행을 막지 않되, 방치하면 팀장이 없는 채로 시즌이 흘러가지 않게 한다. */
  function autoFillOpenHeads(context) {
    const team = context && typeof context.getUserTeam === "function" ? context.getUserTeam() : null;
    if (!team) return [];
    const fo = ensureFrontOffice(context, team);
    if (!fo) return [];
    if (!DEPTS.some((d) => !fo.heads[d])) return [];
    // [수정·감사] 카드 첫 노출 후 7일이 지나기 전에는 자동 인선을 보류 — 단장의 인선 선택 창구 보장(스펙 §5)
    const seen = context[`_deptHeadsSeenDate_${context.currentYear || ""}`];
    if (seen) {
      const elapsed = Math.round((Date.parse(context.currentDate) - Date.parse(seen)) / 86400000);
      if (Number.isFinite(elapsed) && elapsed < 7) return [];
    }
    const res = autoAppointDefaults(context);
    return res && res.ok && Array.isArray(res.appointed) ? res.appointed : [];
  }

  function runDelegatedWeek(context) {
    const empty = { totalHandled: 0, handledIds: [], exceptions: 0, rows: [], reports: [], appointed: [] };
    if (!context || context._fastAuditMode) return empty;
    // 미처리 인선 자동 보충 → 같은 진행에서 새 팀장이 바로 일을 맡는다
    const appointed = autoFillOpenHeads(context);
    const rows = deptRows(context, true);
    const handledIds = [];
    rows.forEach((r) => (r.handledIds || []).forEach((id) => handledIds.push(id)));

    // '일을 마친' 팀장만 보고한다 — 예외·보류 오퍼는 상시 상태라 매 진행마다 보고로 쌓이면 소음이 된다
    //   (그 상태는 단장실 '부서 보고' 스트립이 계속 보여준다)
    const reports = rows.filter((r) => r.handled > 0).map((r) => buildReportEntry(context, r));
    if (reports.length) {
      if (!Array.isArray(context.deptReports)) context.deptReports = [];
      context.deptReports = context.deptReports.concat(reports).slice(-REPORT_CAP);
    }

    return {
      totalHandled: handledIds.length,
      handledIds,
      exceptions: rows.reduce((s, r) => s + r.exceptions, 0),
      rows,
      reports,
      appointed
    };
  }

  /** 최근 부서 업무 보고 (최신순) */
  function getDeptReports(context, limit = 8) {
    const list = (context && Array.isArray(context.deptReports) ? context.deptReports : []).slice();
    return list.reverse().slice(0, limit);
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
      // 후속 확장: 육성·코칭의 정형 업무는 자동, 시설 증축(불가역 지출)은 예외 고정
      if (!AUTO_IDS.has("CALLUP_RECOMMENDATION") || !AUTO_IDS.has("FUTURES_DEV_ASSIGN") || !AUTO_IDS.has("MORALE_TRADE_DEMAND"))
        errors.push("육성·코칭 기본안이 자동 범위가 아닙니다.");
      if (AUTO_IDS.has("FACILITY_INVEST_REC")) errors.push("시설 증축(불가역 지출)이 자동 범위에 포함됐습니다.");
      if (DEPTS.length !== 6) errors.push("부서 수가 6이 아닙니다(후속 확장).");

      // 7) fast mode(헤드리스) 위임은 no-op
      if (runDelegatedWeek(ctx).totalHandled !== 0) errors.push("fast mode 에서 위임이 실행됐습니다.");

      // 7b) [요청] 부서 위임 정책 — 기본 AUTO · APPROVE 전환/복귀 · 부서 검증
      if (getDelegationPolicy(ctx, "contracts") !== "AUTO") errors.push("정책 기본값이 AUTO 가 아닙니다.");
      if (!setDelegationPolicy(ctx, "contracts", "APPROVE").ok || getDelegationPolicy(ctx, "contracts") !== "APPROVE")
        errors.push("APPROVE 전환이 반영되지 않았습니다.");
      if (setDelegationPolicy(ctx, "nope", "APPROVE").ok) errors.push("알 수 없는 부서가 통과했습니다.");
      if (!setDelegationPolicy(ctx, "contracts", "AUTO").ok || getDelegationPolicy(ctx, "contracts") !== "AUTO")
        errors.push("AUTO 복귀가 반영되지 않았습니다.");
      if (getDelegationPolicy({}, "scouting") !== "AUTO") errors.push("정책 미설정 ctx 에서 AUTO 기본이 아닙니다.");

      // 7c) [요청] 예외 결재 — 거부 저장·검증, 승인 실패 경로
      if (!rejectEscalatedTask(ctx, "contracts", "STOVE_LEAGUE_RENEWAL_FA").ok) errors.push("거부 기록이 실패했습니다.");
      if (!(ctx.deptEscalationRejects && ctx.deptEscalationRejects.STOVE_LEAGUE_RENEWAL_FA)) errors.push("거부가 저장되지 않았습니다.");
      if (rejectEscalatedTask(ctx, "nope", "X").ok) errors.push("알 수 없는 부서 거부가 통과했습니다.");
      if (approveEscalatedTask(ctx, "nope", "X").ok) errors.push("알 수 없는 부서 승인이 통과했습니다.");
      const teamNoHead = { id: "T5", budget: 3000000, ownerTrust: 60, ownerExpectation: { archetype: "REBUILD" }, frontOffice: { heads: {}, candidates: {} } };
      const ctxNoHead = { currentYear: 2025, currentDate: "2025-01-01", getUserTeam: () => teamNoHead };
      if (approveEscalatedTask(ctxNoHead, "contracts", "PROTECTION_LIST_SUBMIT").ok) errors.push("팀장 없는 부서 승인이 통과했습니다.");

      // 8) 협상력 → 계약 정책 (낮으면 후한 제시 = 오버페이, 높으면 정가)
      if (salaryPolicyFor({ skill: 90 }) !== "FAIR") errors.push("협상력 90 인데 정가(FAIR)가 아닙니다.");
      if (salaryPolicyFor({ skill: 40 }) !== "GENEROUS") errors.push("협상력 40 인데 후한 제시(GENEROUS)가 아닙니다.");

      // 9) 예외 세분 — 적자·상한 임박이면 기본안도 단장이 판단한다
      if (!escalationReason("contracts", "STOVE_LEAGUE_RENEWAL_FA", { deficit: true, capPct: 80, capWarning: false }))
        errors.push("여유 예산 적자인데 예외로 올리지 않았습니다.");
      if (!escalationReason("contracts", "STOVE_LEAGUE_RENEWAL_FA", { deficit: false, capPct: 104, capWarning: true }))
        errors.push("경쟁균형세 상한 초과인데 예외로 올리지 않았습니다.");
      if (escalationReason("contracts", "STOVE_LEAGUE_RENEWAL_FA", { deficit: false, capPct: 70, capWarning: false }))
        errors.push("위험이 없는데 예외로 올렸습니다.");
      if (escalationReason("scouting", "DRAFT_WEEK", { deficit: true, capWarning: true, capPct: 99 }))
        errors.push("스카우팅 기본안을 계약 예외 규칙으로 올렸습니다.");

      // 9b) 예외 임계값의 능력치 조건 — 92~100% 구간은 고능력 팀장(≥80)만 흡수한다(스펙 §94)
      const near = { deficit: false, capWarning: false, capNear: true, capPct: 95 };
      if (!escalationReason("contracts", "STOVE_LEAGUE_RENEWAL_FA", near, { skill: 60 }))
        errors.push("상한 임박(95%)인데 저능력 팀장이 예외로 올리지 않았습니다.");
      if (escalationReason("contracts", "STOVE_LEAGUE_RENEWAL_FA", near, { skill: 85 }))
        errors.push("상한 임박(95%)을 고능력 팀장이 흡수하지 못했습니다.");

      // 9c) 계약 품질 계수 — 협상력에 비례한 계약금 절감(0~5%, 68→0 / 92→5)
      if (Math.abs(contractDiscountFor({ skill: 92 }) - 0.05) > 1e-9) errors.push("협상력 92 계수가 5%가 아닙니다.");
      if (contractDiscountFor({ skill: 68 }) !== 0) errors.push("협상력 68 계수가 0이 아닙니다.");
      if (contractDiscountFor({ skill: 40 }) !== 0) errors.push("협상력 40(하위) 계수가 0이 아닙니다.");

      // 9d) 사장·구단주 승인 게이트 — 임계 미만은 통과, 초과는 성향·신임으로 판정(형태 확인)
      const apprTeam = { id: "T4", ownerTrust: 60, ownerExpectation: { archetype: "REBUILD" } };
      const apprCtx = { currentYear: 2025, currentDate: "2025-01-01", getUserTeam: () => apprTeam };
      if (ownerApproval(apprCtx, "BIG_CONTRACT", 100000).ok !== true) errors.push("임계 미만 계약을 승인 게이트가 막았습니다.");
      if (typeof ownerApproval(apprCtx, "BIG_CONTRACT", 800000).ok !== "boolean") errors.push("대형 계약 승인 판정 형식 오류.");
      if (typeof ownerApproval(apprCtx, "MANAGER_HIRE").nominated !== "boolean") errors.push("감독 인선 게이트 판정 형식 오류.");

      // 10) 오퍼가 없으면 트레이드 조언도 비어 있어야 한다
      if (adviseTradeOffers(ctx, team, null).offers.length !== 0) errors.push("보류 오퍼가 없는데 조언이 생성됐습니다.");

      // 11) 미처리 인선 자동 보충 (스펙 §5) — 방치해도 팀장 없는 시즌이 흘러가지 않는다
      const teamF = { id: "T2", budget: 3000000, ownerTrust: 60, ownerExpectation: { archetype: "REBUILD" } };
      const ctxF = { currentYear: 2025, currentDate: "2025-01-01", _fastAuditMode: true, getUserTeam: () => teamF };
      if (autoFillOpenHeads(ctxF).length !== DEPTS.length) errors.push("미임명 부서를 전부 자동 인선하지 않았습니다.");
      if (autoFillOpenHeads(ctxF).length !== 0) errors.push("이미 선임된 부서를 다시 인선했습니다.");

      // 12) 대상 선수를 찾지 못한 오퍼는 값을 0으로 눕히지 않고 '판단 보류'
      const teamG = { id: "T3", budget: 3000000, ownerTrust: 60, ownerExpectation: {}, getAllPlayers: () => [] };
      const ctxG = {
        currentYear: 2025,
        currentDate: "2025-01-01",
        _fastAuditMode: true,
        getUserTeam: () => teamG,
        getTeam: () => ({ getAllPlayers: () => [] }),
        pendingEvents: [{ id: "X", type: "AI_TRADE_OFFER", teamId: "T3", fromTeamId: "T9", wantPlayerId: "p1", givePlayerId: "p2", cashGiveManwon: 0, resolved: false }]
      };
      const advG = adviseTradeOffers(ctxG, teamG, null);
      if (!(advG.offers[0] && advG.offers[0].verdict === "판단 보류" && advG.offers[0].netVal === null))
        errors.push("선수 식별 실패 오퍼를 '판단 보류'로 처리하지 않았습니다.");

      // 13) 11월 스토브리그 인선은 새해(1/1)에도 유지되고, 다음 해 11월 스토브리그에 정상 만료
      const teamS = { id: "T4", budget: 3000000, ownerTrust: 60, ownerExpectation: {} };
      const ctxS = { currentYear: 2024, currentDate: "2024-11-05", _fastAuditMode: true, getUserTeam: () => teamS };
      const foS = ensureFrontOffice(ctxS, teamS);
      const cS = foS.candidates.contracts[0];
      appointHead(ctxS, teamS, "contracts", cS.id);
      ctxS.currentYear = 2025;
      ctxS.currentDate = "2025-01-01";
      ensureFrontOffice(ctxS, teamS);
      if (!getHeads(teamS).contracts || getHeads(teamS).contracts.id !== cS.id)
        errors.push("11월 스토브리그 인선 부서장이 새해 1월 1일에 해임됐습니다.");
      // 구세이브(fo.season=2024, appointedDate=2024-11-05)가 2025-01-01로 전환돼도 보존
      teamS.frontOffice.season = 2024;
      ensureFrontOffice(ctxS, teamS);
      if (!getHeads(teamS).contracts || getHeads(teamS).contracts.id !== cS.id)
        errors.push("구세이브 11월 인선 부서장이 새해 전환 시 보존되지 않았습니다.");
      // 다음 해 11월(2026 시즌 스토브리그) 도래 시 정상 만료
      ctxS.currentDate = "2025-11-01";
      ensureFrontOffice(ctxS, teamS);
      if (getHeads(teamS).contracts !== null)
        errors.push("다음 해 11월 스토브리그 전환 시 임기가 만료되지 않았습니다.");
    } catch (e) {
      errors.push("예외: " + (e && e.message ? e.message : String(e)));
    }
    return { ok: errors.length === 0, errors };
  }

  return {
    DEPTS,
    DEPT_META,
    AUTO_IDS,
    getDelegationPolicy,
    setDelegationPolicy,
    approveEscalatedTask,
    rejectEscalatedTask,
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
    getDeptReports,
    autoFillOpenHeads,
    runDelegatedWeek,
    handledIdsFor,
    isHandled,
    salaryPolicyFor,
    contractDiscountFor,
    ownerApproval,
    escalationReason,
    riskFlags,
    adviseTradeOffers,
    selfCheck
  };
});
