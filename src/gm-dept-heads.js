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

  /* ── 사장·구단주 승인 게이트 — 한 번 단장을 임명하면 FA 계약·인선 등 프런트 결정에 전권 신뢰를 부여한다.
        정상 재임 중(신임도 20 이상)에는 구단주가 계약을 가로막지 않고 승인하며,
        해임 직전(신임도 20 미만)의 초대형 계약(80억+)·감독 인선에서만 제한적으로 개입한다. ── */
  const CONTRACT_APPROVAL_THRESHOLD = 300000; // 30억 원 이상 = 대형 계약(구단주 결재 기록 대상)
  const MEGA_CONTRACT_VETO_THRESHOLD = 800000; // 80억 원 이상 = 신임도 바닥 시 보류 검토 대상
  function ownerApproval(context, kind, amountManwon) {
    const team = context && typeof context.getUserTeam === "function" ? context.getUserTeam() : null;
    if (!team) return { ok: true };
    const trust = Number.isFinite(Number(team.ownerTrust)) ? Number(team.ownerTrust) : 60;
    const arch = ownerArchetype(team);

    // 감독·코치 인선: 단장 신임이 유지되는 한(신임도 30 이상) 단장의 인선권을 전폭 신뢰한다.
    if (kind === "MANAGER_HIRE") {
      if (trust >= 30) return { ok: true, nominated: false };
      const nomProb = clamp(0.15 + (30 - trust) / 150, 0.05, 0.35);
      const roll = seededRoll(`${context.currentYear}:${context.currentDate}:${team.id}:nominateManager`);
      if (roll < nomProb) return { ok: true, nominated: true, reason: `구단주 지목(신임 저하 ${trust})` };
      return { ok: true, nominated: false };
    }
    if (kind !== "BIG_CONTRACT") return { ok: true };
    const amt = Number(amountManwon) || 0;
    if (amt < CONTRACT_APPROVAL_THRESHOLD) return { ok: true };
    // 임명된 단장에 대한 최대한의 신뢰: 신임도 20 이상(정상 재임 중)이면 FA·다년계약을 전권 승인
    if (trust >= 20 || amt < MEGA_CONTRACT_VETO_THRESHOLD) {
      return { ok: true, line: `구단주 전권 신뢰 승인 — 신임 ${trust}` };
    }
    // 신임도 20 미만(해임 위기) + 80억 이상 초대형 계약일 때만 제한적 보류 가능
    const pr = clamp(0.65 + trust / 100 - (amt - MEGA_CONTRACT_VETO_THRESHOLD) / 3000000, 0.25, 0.85);
    const roll = seededRoll(`${context.currentYear}:${context.currentDate}:${team.id}:approve:${Math.round(amt)}`);
    if (roll <= pr) return { ok: true, line: `구단주 승인 — 성향 ${arch} · 신임 ${trust}` };
    return {
      ok: false,
      reason: `구단주 신임도가 크게 하락(${trust})한 상태여서 초대형 계약(${(amt / 10000).toFixed(1)}억) 승인이 보류되었습니다. 신임을 회복하거나 규모를 조정해 주세요.`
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

  /* ═══════════════════════════════════════════════════════════════════════
   * [프런트 전략회의] 16개 실전 시나리오 기반 대화형 팀장 회의 시스템
   *   - 실제 구단 데이터(선수명·OVR·연봉·예산·순위·연패·부상·외국인·2군 유망주)와
   *     선임된 부서장(이름·성향·능력치)을 결합해 발제 → 반론 → 중재 → 단장 질의(2종) → 3지선다 결재 → 반응까지 진행.
   *   - 100% 결정론/로컬 실행(외부 API·추가 모듈 0).
   * ═══════════════════════════════════════════════════════════════════════ */
  const MEETING_HISTORY_CAP = 30;
  const MEETING_COOLDOWN_DAYS = 21;
  const MEETING_CONVENE_COOLDOWN_DAYS = 7;

  function getWeeklyMeetingStatus(context) {
    const date = String((context && context.currentDate) || "");
    const ms = Date.parse(date);
    const isMonday = Number.isFinite(ms) && new Date(ms).getUTCDay() === 1;
    const hist = context && Array.isArray(context.deptMeetingHistory) ? context.deptMeetingHistory : [];
    const heldToday = isMonday && hist.some((h) => h && h.date === date);
    return { date, isMonday, heldToday, required: isMonday && !heldToday };
  }

  function getMeetingCooldown(context) {
    const hist = context && Array.isArray(context.deptMeetingHistory) ? context.deptMeetingHistory : [];
    const last = hist.length ? hist[hist.length - 1] : null;
    // 월요일 정례 회의는 의무 — 직전 회의 후 7일이 안 지났어도 그 주 월요일에는 열 수 있다
    if (getWeeklyMeetingStatus(context).required) {
      return { canConvene: true, daysLeft: 0, lastDate: last ? last.date : null, mandatoryMonday: true };
    }
    if (!last || !last.date || !context || !context.currentDate) {
      return { canConvene: true, daysLeft: 0, lastDate: last ? last.date : null };
    }
    const curMs = Date.parse(context.currentDate);
    const lastMs = Date.parse(last.date);
    if (!Number.isFinite(curMs) || !Number.isFinite(lastMs)) {
      return { canConvene: true, daysLeft: 0, lastDate: last.date };
    }
    const elapsed = Math.round((curMs - lastMs) / 86400000);
    if (elapsed >= 0 && elapsed < MEETING_CONVENE_COOLDOWN_DAYS) {
      return { canConvene: false, daysLeft: MEETING_CONVENE_COOLDOWN_DAYS - elapsed, lastDate: last.date };
    }
    return { canConvene: true, daysLeft: 0, lastDate: last.date };
  }

  function fmtEokShort(manwon) {
    const n = Number(manwon) || 0;
    return `${(n / 10000).toFixed(1)}억`;
  }

  function headSpeaker(heads, dept) {
    const meta = DEPT_META[dept] || { label: dept, archetypes: [] };
    const h = heads && heads[dept];
    const arch = h ? (meta.archetypes || []).find((a) => a.key === h.archetype) : null;
    return {
      dept,
      role: `${meta.label} 팀장`,
      speaker: h ? h.name : `${meta.label} 대행`,
      archKey: h ? h.archetype : "",
      archLabel: arch ? arch.label : "실무 대행",
      skill: h ? h.skill : 65
    };
  }

  /* ── 프런트·구단 4자 갈등 상태 및 부서별 마찰도 엔진 ── */
  const FRICTION_WARN = 65;
  const FRICTION_CRISIS = 80;

  function ensureConflictState(team) {
    if (!team) return { byDept: {}, leakCount: 0, lastConflictDate: null };
    if (!team.deptConflictState || typeof team.deptConflictState !== "object") {
      team.deptConflictState = { byDept: {}, leakCount: 0, lastConflictDate: null };
    }
    const st = team.deptConflictState;
    if (!st.byDept || typeof st.byDept !== "object") st.byDept = {};
    DEPTS.forEach((d) => {
      if (!st.byDept[d] || typeof st.byDept[d] !== "object") {
        st.byDept[d] = { friction: 18, overruledCount: 0 };
      } else {
        st.byDept[d].friction = clamp(Number(st.byDept[d].friction) || 0, 0, 100);
        st.byDept[d].overruledCount = Math.max(0, Number(st.byDept[d].overruledCount) || 0);
      }
    });
    st.leakCount = Math.max(0, Number(st.leakCount) || 0);
    return st;
  }

  function adjustDeptFriction(team, dept, delta, isOverruled) {
    if (!team || !DEPTS.includes(dept)) return 0;
    const st = ensureConflictState(team);
    const row = st.byDept[dept];
    row.friction = clamp((Number(row.friction) || 0) + (Number(delta) || 0), 0, 100);
    if (isOverruled) row.overruledCount += 1;
    return row.friction;
  }

  function conflictLevelOf(score) {
    if (score >= 70) return "위기";
    if (score >= 45) return "주의";
    return "안정";
  }

  function getClubConflictSummary(context) {
    const team = context && typeof context.getUserTeam === "function" ? context.getUserTeam() : null;
    if (!team) {
      return { overall: 0, level: "안정", headline: "구단 정보 없음", hotDept: null, hotFriction: 0, axes: [], byDept: {} };
    }
    const st = ensureConflictState(team);
    const heads = getHeads(team);

    // 1) 구단주 압박 축
    const ownerTrust = clamp(Number(team.ownerTrust ?? 60), 0, 100);
    const budget = Number(team.budget) || 0;
    const standings = Array.isArray(context && context.standings) ? context.standings : [];
    const myRow = standings.find((s) => s && s.teamId === team.id) || {};
    const rank = Number(myRow.rank) || 5;
    const ownerScore = clamp(
      Math.round((100 - ownerTrust) + (budget < 150000 ? 12 : 0) + (rank >= 8 ? 10 : 0)),
      0,
      100
    );

    // 2) 감독·현장 마찰 축
    const mgrTrust = clamp(
      Number((team.managerConflictState && team.managerConflictState.managerTrust) ?? team.managerTrust ?? 75),
      0,
      100
    );
    const mgrScore = clamp(
      Number(team.managerConflictState && team.managerConflictState.conflictGauge) || (100 - mgrTrust),
      0,
      100
    );

    // 3) 프런트 내부 마찰 축 (6개 부서 중 최고치 65% + 평균 35%)
    let maxF = 0;
    let sumF = 0;
    let hotDept = DEPTS[0];
    DEPTS.forEach((d) => {
      const f = Number(st.byDept[d].friction) || 0;
      sumF += f;
      if (f >= maxF) {
        maxF = f;
        hotDept = d;
      }
    });
    const avgF = sumF / DEPTS.length;
    const frontScore = clamp(Math.round(maxF * 0.65 + avgF * 0.35), 0, 100);

    // 4) 선수단 라커룸 갈등 축 (1군 평균 사기 저하 + 불만 선수 비율)
    const r1 = Array.isArray(team.roster1G) ? team.roster1G.filter(Boolean) : [];
    const avgMorale = r1.length
      ? r1.reduce((acc, p) => acc + (Number(p.morale) || 75), 0) / r1.length
      : 75;
    const unhappyCount = r1.filter((p) => (Number(p.morale) || 75) < 55).length;
    const streak = Array.isArray(team._recentResults)
      ? (() => {
          let s = 0;
          for (let i = team._recentResults.length - 1; i >= 0; i--) {
            if (team._recentResults[i] === "L") s += 1;
            else break;
          }
          return s;
        })()
      : 0;
    const lockerScore = clamp(
      Math.round((100 - avgMorale) + unhappyCount * 4 + (streak >= 3 ? streak * 3 : 0)),
      0,
      100
    );

    const axes = [
      {
        key: "owner",
        label: "구단주 압박",
        score: ownerScore,
        level: conflictLevelOf(ownerScore),
        detail: `신임 ${ownerTrust} · 예산 ${fmtEokShort(budget)}`
      },
      {
        key: "manager",
        label: "감독·현장 마찰",
        score: mgrScore,
        level: conflictLevelOf(mgrScore),
        detail: `감독 신임 ${mgrTrust}/100`
      },
      {
        key: "front",
        label: "프런트 내부 마찰",
        score: frontScore,
        level: conflictLevelOf(frontScore),
        detail: `${(DEPT_META[hotDept] && DEPT_META[hotDept].label) || hotDept} 마찰 ${maxF}`
      },
      {
        key: "locker",
        label: "선수단 라커룸",
        score: lockerScore,
        level: conflictLevelOf(lockerScore),
        detail: `1군 평균 사기 ${Math.round(avgMorale)}${unhappyCount ? ` · 불만 ${unhappyCount}명` : ""}`
      }
    ];

    const sortedAxes = axes.slice().sort((a, b) => b.score - a.score);
    const overall = clamp(
      Math.round(sortedAxes[0].score * 0.45 + (ownerScore + mgrScore + frontScore + lockerScore) * 0.1375),
      0,
      100
    );
    const topAxis = sortedAxes[0];
    const hotHeadName = heads[hotDept] ? heads[hotDept].name : `${(DEPT_META[hotDept] && DEPT_META[hotDept].label) || hotDept} 대행`;
    const headline =
      maxF >= FRICTION_CRISIS
        ? `${(DEPT_META[hotDept] && DEPT_META[hotDept].label) || hotDept}(${hotHeadName}) 마찰 ${maxF} — 사임·유출 위기`
        : topAxis.score >= 65
          ? `최대 갈등 요인: ${topAxis.label} (${topAxis.score}/100 · ${topAxis.detail})`
          : topAxis.score >= 45
            ? `주의 관찰: ${topAxis.label} (${topAxis.detail})`
            : "구단 4대 갈등 축 전반 안정 유지 중";

    return {
      overall,
      level: conflictLevelOf(overall),
      headline,
      hotDept,
      hotFriction: maxF,
      leakCount: st.leakCount,
      axes,
      byDept: st.byDept
    };
  }

  function applyReactionFriction(context, team, scenarioId, reactions) {
    if (!team || !Array.isArray(reactions)) return [];
    const st = ensureConflictState(team);
    const logs = [];
    const stanceDelta = { "찬성": -10, "수용": 4, "우려": 14, "반발": 22 };
    reactions.forEach((r) => {
      if (!r || !DEPTS.includes(r.dept)) return;
      const delta = stanceDelta[r.stance] ?? 0;
      if (!delta) return;
      const next = adjustDeptFriction(team, r.dept, delta, r.stance === "우려" || r.stance === "반발");
      const label = (DEPT_META[r.dept] && DEPT_META[r.dept].label) || r.dept;
      logs.push(`${label} 마찰 ${delta > 0 ? "+" : ""}${delta}(→${next})`);
    });
    // 위기 부서(마찰 80+)를 방치한 채 다른 일반 안건을 의결하면 언론 유출 파급
    const crisisDepts = DEPTS.filter((d) => (st.byDept[d].friction || 0) >= FRICTION_CRISIS);
    const isCrisisResolution = ["DEPT_HEAD_RESIGN_THREAT", "MEDIA_LEAK_SCANDAL", "FRONT_FACTION_CLASH"].includes(scenarioId);
    if (crisisDepts.length && !isCrisisResolution) {
      st.leakCount += 1;
      st.lastConflictDate = (context && context.currentDate) || null;
      team.fanRatio = clamp((Number(team.fanRatio) || 55) - 4, 0, 100);
      team.ownerTrust = clamp((Number(team.ownerTrust) || 60) - 3, 0, 100);
      const label = (DEPT_META[crisisDepts[0]] && DEPT_META[crisisDepts[0]].label) || crisisDepts[0];
      logs.push(`⚠ ${label} 내부 불만 언론 유출(팬심 -4 · 구단주 -3)`);
    }
    return logs;
  }

  function applyMeetingDeltas(context, team, d) {
    if (!team || !d) return [];
    const logs = [];
    if (d.budget) {
      team.budget = Math.max(0, Math.round((Number(team.budget) || 0) + d.budget));
      logs.push(`예산 ${d.budget > 0 ? "+" : ""}${fmtEokShort(d.budget)}`);
    }
    if (d.ownerTrust) {
      team.ownerTrust = clamp((Number(team.ownerTrust) || 60) + d.ownerTrust, 0, 100);
      logs.push(`구단주 ${d.ownerTrust > 0 ? "+" : ""}${d.ownerTrust}`);
    }
    if (d.managerTrust) {
      const cur = team.managerConflictState && Number.isFinite(team.managerConflictState.managerTrust)
        ? team.managerConflictState.managerTrust
        : Number(team.managerTrust ?? 75);
      const next = clamp(cur + d.managerTrust, 0, 100);
      team.managerTrust = next;
      if (team.managerConflictState) {
        team.managerConflictState.managerTrust = next;
        team.managerConflictState.conflictGauge = 100 - next;
      }
      logs.push(`감독 ${d.managerTrust > 0 ? "+" : ""}${d.managerTrust}`);
    }
    if (d.fanRatio) {
      team.fanRatio = clamp((Number(team.fanRatio) || 55) + d.fanRatio, 0, 100);
      logs.push(`팬심 ${d.fanRatio > 0 ? "+" : ""}${d.fanRatio}`);
    }
    if (d.morale && Array.isArray(team.roster1G)) {
      team.roster1G.forEach((p) => {
        if (p) p.morale = clamp((Number(p.morale) || 75) + d.morale, 15, 100);
      });
      logs.push(`1군 사기 ${d.morale > 0 ? "+" : ""}${d.morale}`);
    }
    if (d.fatigue && Array.isArray(team.roster1G)) {
      team.roster1G.forEach((p) => {
        if (p && (!d.pitchersOnly || p.type === "pitcher")) {
          p.fatigue = clamp((Number(p.fatigue) || 0) + d.fatigue, 0, 100);
        }
      });
      logs.push(`${d.pitchersOnly ? "투수진" : "1군"} 피로 ${d.fatigue > 0 ? "+" : ""}${d.fatigue}`);
    }
    if (d.prospectBoost && d.prospectPlayer) {
      const p = d.prospectPlayer;
      if (p.st) {
        Object.keys(p.st).forEach((k) => {
          p.st[k] = clamp(Math.round((Number(p.st[k]) || 50) + d.prospectBoost), 25, 105);
        });
      }
      p.morale = clamp((Number(p.morale) || 75) + 6, 15, 100);
      logs.push(`${p.name} 기량 +${d.prospectBoost}`);
    }
    if (d.callupPlayer && Array.isArray(team.roster2G) && Array.isArray(team.roster1G)) {
      const idx = team.roster2G.findIndex((p) => p && p.id === d.callupPlayer.id);
      if (idx >= 0) {
        const [moved] = team.roster2G.splice(idx, 1);
        moved.status = "1G";
        moved.morale = clamp((Number(moved.morale) || 75) + 8, 15, 100);
        team.roster1G.push(moved);
        logs.push(`${moved.name} 1군 즉시 콜업`);
      }
    }
    if (d.vetBoost && d.vetPlayer) {
      d.vetPlayer.morale = clamp((Number(d.vetPlayer.morale) || 75) + d.vetBoost, 15, 100);
      logs.push(`${d.vetPlayer.name} 사기 ${d.vetBoost > 0 ? "+" : ""}${d.vetBoost}`);
    }
    if (d.frictionAll) {
      DEPTS.forEach((dept) => adjustDeptFriction(team, dept, d.frictionAll, false));
      logs.push(`전 부서 마찰 ${d.frictionAll > 0 ? "+" : ""}${d.frictionAll}`);
    }
    if (d.frictionDept && d.frictionDept.dept && d.frictionDept.delta) {
      const next = adjustDeptFriction(team, d.frictionDept.dept, d.frictionDept.delta, false);
      const label = (DEPT_META[d.frictionDept.dept] && DEPT_META[d.frictionDept.dept].label) || d.frictionDept.dept;
      logs.push(`${label} 마찰 ${d.frictionDept.delta > 0 ? "+" : ""}${d.frictionDept.delta}(→${next})`);
    }
    return logs;
  }

  function extractMeetingContext(context, team) {
    const standings = Array.isArray(context && context.standings) ? context.standings : [];
    const myRow = standings.find((s) => s && s.teamId === team.id) || {};
    const rank = Number(myRow.rank) || 5;
    const w = Number(myRow.w ?? (team.record && team.record.w) ?? 0);
    const l = Number(myRow.l ?? (team.record && team.record.l) ?? 0);
    const d = Number(myRow.d ?? (team.record && team.record.d) ?? 0);
    const gamesPlayed = w + l + d;
    const dateStr = String((context && context.currentDate) || "2026-04-01");
    const month = Number(dateStr.slice(5, 7)) || 4;
    const phaseInfo = gm().Setup && typeof gm().Setup.getSeasonPhaseByDate === "function"
      ? gm().Setup.getSeasonPhaseByDate(dateStr)
      : { isRegularSeason: month >= 4 && month <= 10, label: "시즌" };

    // 연승/연패 추정
    let streak = 0;
    const daily = Array.isArray(context && context.recentDailyGames) ? context.recentDailyGames : [];
    for (let i = daily.length - 1; i >= 0; i--) {
      const day = daily[i];
      const matches = (day && day.matches) || [];
      const m = matches.find((x) => x && (x.homeTeamId === team.id || x.awayTeamId === team.id));
      if (!m) continue;
      const isHome = m.homeTeamId === team.id;
      const myS = isHome ? m.homeScore : m.awayScore;
      const opS = isHome ? m.awayScore : m.homeScore;
      if (myS === opS) break;
      const win = myS > opS;
      if (streak === 0) streak = win ? 1 : -1;
      else if ((streak > 0 && win) || (streak < 0 && !win)) streak += win ? 1 : -1;
      else break;
    }

    const r1 = Array.isArray(team.roster1G) ? team.roster1G.filter(Boolean) : [];
    const r2 = Array.isArray(team.roster2G) ? team.roster2G.filter(Boolean) : [];
    const ovrOf = (p) => (p && typeof p.getTrueOvr === "function" ? Math.round(p.getTrueOvr()) : 70);
    const batters1 = r1.filter((p) => p.type === "batter").sort((a, b) => ovrOf(b) - ovrOf(a));
    const pitchers1 = r1.filter((p) => p.type === "pitcher").sort((a, b) => ovrOf(b) - ovrOf(a));
    const topBatter = batters1[0] || r1[0] || { name: "주전 타자", pos: "3B", age: 27, salary: 30000, getTrueOvr: () => 80 };
    const topPitcher = pitchers1[0] || r1[0] || { name: "에이스 투수", pos: "SP", age: 28, salary: 40000, getTrueOvr: () => 82 };
    const topProspect = r2
      .slice()
      .sort((a, b) => (ovrOf(b) + (b.age <= 24 ? 6 : 0)) - (ovrOf(a) + (a.age <= 24 ? 6 : 0)))[0] || null;
    const agingVet = r1
      .filter((p) => (p.age || 25) >= 34)
      .sort((a, b) => (b.salary || 0) - (a.salary || 0))[0] || null;
    const tiredPitcher = pitchers1
      .slice()
      .sort((a, b) => (Number(b.fatigue) || 0) - (Number(a.fatigue) || 0))[0] || null;
    const injuredPlayer = r1.find((p) => p.injury && p.injury.active) || null;
    const foreignPlayers = r1.filter((p) => p.nationality && p.nationality !== "KOR" && !p.isAsianQuarter);
    const foreignPlayer = foreignPlayers.sort((a, b) => ovrOf(a) - ovrOf(b))[0] || null;
    const pendingOffers = Array.isArray(context && context.pendingTradeOffers)
      ? context.pendingTradeOffers.filter((o) => o && o.status === "PENDING")
      : [];
    const payroll = typeof team.getTotalPayroll === "function" ? team.getTotalPayroll() : 0;
    const budget = Number(team.budget) || 0;
    const payrollRatio = budget > 0 ? payroll / budget : 0.8;
    const gmName = (context && context.gmProfile && context.gmProfile.name) || "단장";
    const mgrName = (team.coachingStaff && team.coachingStaff.manager && team.coachingStaff.manager.name) || "감독";
    const conflictSummary = getClubConflictSummary(context);
    const avgMorale = r1.length
      ? Math.round(r1.reduce((acc, p) => acc + (Number(p.morale) || 75), 0) / r1.length)
      : 75;
    const unhappyVet = r1
      .filter((p) => (Number(p.age) || 26) >= 29)
      .sort((a, b) => (Number(a.morale) || 75) - (Number(b.morale) || 75))[0] || agingVet;

    const faPoolCount = Array.isArray(context && context.faPool) ? context.faPool.length : 0;
    const offMod = typeof KBO_GM !== "undefined" && KBO_GM && KBO_GM.Offseason ? KBO_GM.Offseason : null;
    const faStepDone =
      offMod && typeof offMod.isStoveStepDone === "function" ? Boolean(offMod.isStoveStepDone(context, "faMarket")) : false;
    const faMarketClosed = faStepDone || (context && context.faMarketPhase === "OPEN" && faPoolCount === 0);

    return {
      team,
      teamName: team.name || team.id,
      gmName,
      mgrName,
      dateStr,
      month,
      isRegularSeason: Boolean(phaseInfo.isRegularSeason),
      phaseLabel: phaseInfo.label || "시즌",
      faPoolCount,
      faMarketClosed,
      rank,
      w,
      l,
      d,
      gamesPlayed,
      streak,
      budget,
      payroll,
      payrollRatio,
      ownerTrust: Number(team.ownerTrust ?? 60),
      fanRatio: Number(team.fanRatio ?? 55),
      avgMorale,
      unhappyVet,
      conflictSummary,
      hotDept: conflictSummary.hotDept || "contracts",
      hotFriction: conflictSummary.hotFriction || 0,
      topBatter,
      topPitcher,
      topProspect,
      agingVet,
      tiredPitcher,
      injuredPlayer,
      foreignPlayer,
      pendingOffers,
      ovrOf
    };
  }

  function turn(h, stance, text) {
    return { dept: h.dept, speaker: h.speaker, role: h.role, archLabel: h.archLabel, skill: h.skill, stance, text };
  }

  const MEETING_SCENARIOS = [
    // 1. 연패 위기 긴급 대책 회의
    {
      id: "LOSING_STREAK_CRISIS",
      tag: "긴급 대책",
      priority: (m) => (m.isRegularSeason && m.streak <= -3 ? 100 + Math.abs(m.streak) * 5 : 0),
      build: (m, heads) => {
        const c = headSpeaker(heads, "coaching");
        const t = headSpeaker(heads, "trade");
        const o = headSpeaker(heads, "ops");
        const lossCnt = Math.abs(m.streak);
        return {
          id: "LOSING_STREAK_CRISIS",
          tag: "긴급 대책",
          urgency: "HIGH",
          title: `${lossCnt}연패 탈출 긴급 프런트 회의`,
          subtitle: `현재 ${m.rank}위 (${m.w}승 ${m.l}패) · 연패가 길어지며 라커룸과 팬 여론이 동요하고 있습니다.`,
          participants: ["coaching", "trade", "ops"],
          turns: [
            turn(c, "발제", `단장님, 벌써 ${lossCnt}연패입니다. ${m.mgrName} 감독도 타선 침체와 불펜 부담으로 고심이 깊습니다. 지금 흐름을 끊지 못하면 시즌 전체가 흔들립니다. 선수단 긴급 미팅과 기용 재정비가 시급합니다.`),
            turn(t, "반론", `내부 다독이기만으로는 한계가 뚜렷합니다. ${m.topBatter.name}(OVR ${m.ovrOf(m.topBatter)}) 혼자 끌고 가기엔 뎁스가 얇아요. 지금이라도 트레이드 시장에 매물을 내놓고 즉시전력 한 명을 데려와 분위기를 뒤집어야 합니다.`),
            turn(o, "중재", `두 분 말씀 다 일리 있지만, 현재 가용 예산이 ${fmtEokShort(m.budget)}이고 팬심도 ${m.fanRatio}까지 내려왔습니다. 패닉 바이로 미래 자산을 날리면 구단주 신임도(${m.ownerTrust})까지 타격을 입습니다.`)
          ],
          questions: [
            {
              id: "q_clubhouse",
              label: "현장 라커룸 분위기와 감독 입장은 어떤가?",
              replies: [
                turn(c, "답변", `${m.mgrName} 감독은 선수들이 위축돼 스윙이 작아졌다고 보고 있습니다. 단장님이 직접 신뢰 메시지를 주시거나, 2군에서 활력소 한두 명을 올려 경쟁 구도를 만들면 반등할 수 있다는 의견입니다.`)
              ]
            },
            {
              id: "q_trade_cost",
              label: "지금 외부 영입에 나서면 재정·자산 출혈이 어느 정도인가?",
              replies: [
                turn(t, "답변", `당장 주전급을 데려오려면 유망주나 현금 15~20억 규모는 각오해야 합니다. 다만 연패 중이라 상대 구단들이 우리를 급하게 보고 높은 값을 부를 가능성이 큽니다.`),
                turn(o, "보충", `맞습니다. 지금 무리한 지출보다는 코칭스태프 지원이나 선수단 컨디션 회복에 소액(3억)을 쓰는 편이 리스크가 적습니다.`)
              ]
            }
          ],
          decisions: [
            {
              id: "rally_team",
              label: "현장 신뢰 선언 + 선수단 격려금 집행",
              summary: "감독·선수단에 전폭 신뢰를 보내고 컨디션 회복·팀 미팅을 지원합니다.",
              effectsLabel: "예산 -3.0억 · 감독 +5 · 1군 사기 +7 · 피로 -5",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { budget: -30000, managerTrust: 5, morale: 7, fatigue: -5 }),
              reactions: [
                turn(c, "찬성", `감사합니다 단장님. ${m.mgrName} 감독과 선수단에 즉시 전달해 오늘 경기부터 분위기를 바꾸겠습니다.`),
                turn(t, "수용", `내부 반등을 우선하신다면 저도 트레이드 시장 동향만 조용히 모니터링하겠습니다.`)
              ]
            },
            {
              id: "aggressive_shakeup",
              label: "강도 높은 쇄신 주문 + 외부 영입 검토 지시",
              summary: "현장에 강한 위기의식을 전달하고 트레이드팀에 보강안 마련을 지시합니다.",
              effectsLabel: "구단주 +4 · 팬심 +4 · 감독 -4 · 1군 사기 -2",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { ownerTrust: 4, fanRatio: 4, managerTrust: -4, morale: -2 }),
              reactions: [
                turn(t, "찬성", `즉시 타 구단 단장들과 접촉해 보강 카드를 추려 올리겠습니다.`),
                turn(c, "우려", `현장 압박이 커지겠지만, 결과를 내야 하는 시기인 만큼 감독님께 잘 설명드리겠습니다.`)
              ]
            },
            {
              id: "hold_steady",
              label: "패닉 금지 — 기존 플랜·예산 원칙 고수",
              summary: "단기 연패에 흔들리지 않고 장기 페이스를 유지합니다.",
              effectsLabel: "구단주 +3 · 감독 +2 · 팬심 -3",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { ownerTrust: 3, managerTrust: 2, fanRatio: -3 }),
              reactions: [
                turn(o, "찬성", `현명한 판단입니다. 재무와 중장기 기조를 지키는 것이 결국 시즌 후반에 빛을 봅니다.`),
                turn(c, "수용", `조급해하지 않고 기본기부터 다시 다잡겠습니다.`)
              ]
            }
          ]
        };
      }
    },

    // 2. 상승세 / 우승 도전 가속 회의
    {
      id: "WIN_STREAK_PUSH",
      tag: "우승 전략",
      priority: (m) => (m.isRegularSeason && (m.streak >= 3 || (m.gamesPlayed >= 20 && m.rank <= 3)) ? 85 : 0),
      build: (m, heads) => {
        const t = headSpeaker(heads, "trade");
        const o = headSpeaker(heads, "ops");
        const k = headSpeaker(heads, "contracts");
        return {
          id: "WIN_STREAK_PUSH",
          tag: "우승 전략",
          urgency: "NORMAL",
          title: `상위권 질주(${m.rank}위) — 우승 승부수 논의`,
          subtitle: `${m.w}승 ${m.l}패로 흐름을 탔습니다. 지금 액셀을 밟을지, 가을까지 체력을 아낄지 결정합니다.`,
          participants: ["trade", "ops", "contracts"],
          turns: [
            turn(t, "발제", `단장님, 현재 ${m.rank}위입니다. ${m.topPitcher.name}(OVR ${m.ovrOf(m.topPitcher)})과 ${m.topBatter.name}이 제 몫을 해주고 있을 때 우승 창구를 열어야 합니다. 지금 과감히 치고 나가죠.`),
            turn(o, "반론", `분위기는 좋지만 시즌은 144경기 장기전입니다. 벌써 예산을 소진하거나 무리한 보너스를 풀면 8~9월 체력전과 내년 연봉 협상에서 발목 잡힙니다.`),
            turn(k, "중재", `예산(${fmtEokShort(m.budget)}) 여력을 보면 전면 올인까지는 아니더라도, 선수단 승리 수당이나 원정 지원 강화로 기세를 이어가는 절충안이 가능해 보입니다.`)
          ],
          questions: [
            {
              id: "q_fan_heat",
              label: "요즘 팬 반응과 구장 흥행 추이는 어떤가?",
              replies: [
                turn(o, "답변", `현재 팬심이 ${m.fanRatio}입니다. 연승 기세를 타면 주말 홈경기 매진과 굿즈 매출이 확 뛰는 구간이라, 팬 친화 이벤트를 얹으면 수익 회수도 가능합니다.`)
              ]
            },
            {
              id: "q_owner_mood",
              label: "구단주님은 올해 우승 투자를 어떻게 보시나?",
              replies: [
                turn(k, "답변", `구단주 신임도가 ${m.ownerTrust}입니다. 성적이 뒷받침될 때 명분 있는 투자를 제안하면 긍정적이지만, 적자 폭이 커지면 바로 제동을 거실 겁니다.`)
              ]
            }
          ],
          decisions: [
            {
              id: "bonus_push",
              label: "승리 격려금 & 원정 컨디셔닝 전폭 지원",
              summary: "상승세에 기름을 붓고 팬·선수단 결속을 극대화합니다.",
              effectsLabel: "예산 -5.0억 · 1군 사기 +8 · 팬심 +6 · 구단주 +2",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { budget: -50000, morale: 8, fanRatio: 6, ownerTrust: 2 }),
              reactions: [
                turn(t, "찬성", `좋습니다! 이 기세로 선두권 굳히기에 들어가겠습니다.`),
                turn(o, "수용", `집행 예산은 홈경기 흥행 마케팅으로 최대한 회수해 보겠습니다.`)
              ]
            },
            {
              id: "pace_control",
              label: "체력 안배 최우선 — 가을야구 대비 로테이션 관리",
              summary: "지출을 아끼고 주축 선수들의 피로를 미리 관리합니다.",
              effectsLabel: "1군 피로 -8 · 감독 +4 · 구단주 +3",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { fatigue: -8, managerTrust: 4, ownerTrust: 3 }),
              reactions: [
                turn(o, "찬성", `긴 호흡으로 보는 최고의 선택입니다.`),
                turn(t, "수용", `체력을 아껴두면 8월 이후 승부처에서 확실히 유리할 겁니다.`)
              ]
            },
            {
              id: "fan_festival",
              label: "흥행 우선 — 팬 감사 데이 & 마케팅 캠페인",
              summary: "상위권 성적을 구단 수익과 팬덤 확장으로 연결합니다.",
              effectsLabel: "예산 +4.0억 · 팬심 +8 · 1군 피로 +3",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { budget: 40000, fanRatio: 8, fatigue: 3 }),
              reactions: [
                turn(o, "찬성", `흥행 수익과 팬심을 동시에 잡는 알짜 기획입니다. 바로 추진하겠습니다.`),
                turn(k, "보충", `늘어난 수익은 시즌 후 내부 FA 단속 실탄으로 묶어두겠습니다.`)
              ]
            }
          ]
        };
      }
    },

    // 3. 2군 핵심 유망주 콜업 논쟁
    {
      id: "PROSPECT_CALLUP_DEBATE",
      tag: "육성·엔트리",
      priority: (m) => (m.topProspect ? (m.isRegularSeason ? 78 : 55) : 0),
      build: (m, heads) => {
        const f = headSpeaker(heads, "futures");
        const c = headSpeaker(heads, "coaching");
        const k = headSpeaker(heads, "contracts");
        const pr = m.topProspect;
        const prOvr = m.ovrOf(pr);
        return {
          id: "PROSPECT_CALLUP_DEBATE",
          tag: "육성·엔트리",
          urgency: "NORMAL",
          title: `2군 유망주 ${pr.name}(${pr.pos}, ${pr.age}세) 1군 콜업 논쟁`,
          subtitle: `2군 최고 기대주 ${pr.name}(OVR ${prOvr} / 포텐셜 ${pr.potential || prOvr + 8})의 승격 시점을 두고 의견이 갈립니다.`,
          participants: ["futures", "coaching", "contracts"],
          turns: [
            turn(f, "발제", `단장님, 2군에서 ${pr.name}(${pr.pos}, OVR ${prOvr})의 성장세가 눈부십니다. 이제 퓨처스 무대는 좁습니다. 1군에 올려 실전 경험을 먹여야 다음 단계로 올라섭니다.`),
            turn(c, "반론", `1군은 결과로 증명하는 곳입니다. 지금 1군에 올려놓고 벤치에만 앉혀두면 오히려 경기 감각이 떨어집니다. 확실한 자리가 날 때까지 2군에서 풀타임 출장시키는 게 낫습니다.`),
            turn(k, "중재", `구단 장기 자산 관점에서도 중요한 분기점입니다. 지금 올리면 팬들 기대감은 확 오르겠지만, 실패 시 자신감이 꺾일 위험도 고려해야 합니다.`)
          ],
          questions: [
            {
              id: "q_prospect_ready",
              label: `${pr.name}의 현재 완성도와 약점은 뭔가?`,
              replies: [
                turn(f, "답변", `현재 OVR ${prOvr}, 포텐셜 ${pr.potential || prOvr + 8}입니다. 기본 툴은 1군 백업 이상이고, 특히 1군 투수/타자들과 부딪혀 보며 템포만 적응하면 주전 경쟁도 가능합니다.`)
              ]
            },
            {
              id: "q_mgr_plan",
              label: `콜업하면 ${m.mgrName} 감독이 실제로 기용할 자리가 있나?`,
              replies: [
                turn(c, "답변", `단장님이 콜업을 지시하시면 대타·교체 혹은 로테이션 틈새로 기용은 가능합니다. 다만 기존 1군 베테랑들의 출전 시간이 줄어드는 점은 감수해야 합니다.`)
              ]
            }
          ],
          decisions: [
            {
              id: "callup_now",
              label: `${pr.name} 1군 즉시 콜업 실행`,
              summary: `${pr.name}을 실제로 2군에서 1군 엔트리로 즉시 승격시킵니다.`,
              effectsLabel: `${pr.name} 1군 콜업 · 팬심 +4 · 1군 사기 +2 · 감독 -2`,
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { callupPlayer: pr, fanRatio: 4, morale: 2, managerTrust: -2 }),
              reactions: [
                turn(f, "찬성", `과감한 결단 감사합니다! ${pr.name}에게 바로 1군 합류 통보하겠습니다.`),
                turn(c, "수용", `감독님께 잘 조율해 부담 덜한 상황부터 실전 투입하도록 하겠습니다.`)
              ]
            },
            {
              id: "intensive_dev",
              label: "2군 잔류 + 집중 맞춤 육성 프로그램 지원",
              summary: "조기 콜업 대신 2군에서 핵심 툴을 집중 끌어올립니다.",
              effectsLabel: `예산 -2.0억 · ${pr.name} 전 능력치 +2 · 감독 +3`,
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { budget: -20000, prospectPlayer: pr, prospectBoost: 2, managerTrust: 3 }),
              reactions: [
                turn(c, "찬성", `현장 입장에서도 준비된 상태로 올라오는 편이 훨씬 쓰기 좋습니다.`),
                turn(f, "수용", `아쉽지만 집중 코칭 예산이 붙었으니 한 달 안에 확실히 완성도를 끌어올리겠습니다.`)
              ]
            },
            {
              id: "defer_check",
              label: "2주 더 관찰 후 재보고 지시",
              summary: "성급한 결정을 미루고 2군 성적 추이를 조금 더 지켜봅니다.",
              effectsLabel: "구단주 +1 · 감독 +1",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { ownerTrust: 1, managerTrust: 1 }),
              reactions: [
                turn(k, "찬성", `신중한 접근입니다. 2주 뒤 리포트로 다시 올리겠습니다.`)
              ]
            }
          ]
        };
      }
    },

    // 4. 고연봉 베테랑 역할·세대교체 논쟁
    {
      id: "VETERAN_DECLINE_ROLE",
      tag: "세대교체",
      priority: (m) => (m.agingVet ? 72 : 0),
      build: (m, heads) => {
        const k = headSpeaker(heads, "contracts");
        const c = headSpeaker(heads, "coaching");
        const f = headSpeaker(heads, "futures");
        const vet = m.agingVet;
        const vetOvr = m.ovrOf(vet);
        return {
          id: "VETERAN_DECLINE_ROLE",
          tag: "세대교체",
          urgency: "NORMAL",
          title: `베테랑 ${vet.name}(${vet.age}세) 기용 비중과 세대교체`,
          subtitle: `연봉 ${fmtEokShort(vet.salary)} · OVR ${vetOvr} 베테랑의 체력 관리와 후배 육성 사이의 균형을 논의합니다.`,
          participants: ["contracts", "coaching", "futures"],
          turns: [
            turn(k, "발제", `단장님, ${vet.name}(${vet.age}세, 연봉 ${fmtEokShort(vet.salary)}) 선수의 고연봉 대비 향후 에이징 커브를 냉정히 봐야 합니다. 지금부터 차세대 주전에게 비중을 넘기지 않으면 절벽이 한꺼번에 옵니다.`),
            turn(c, "반론", `숫자만 보시면 안 됩니다. ${vet.name}은 라커룸의 중심이고 큰 경기 경험이 대체 불가입니다. 구단 프랜차이즈급 베테랑을 흔들면 선수단 전체 사기가 꺾입니다.`),
            turn(f, "중재", `전면 배제가 아니라 주 1~2회 휴식을 보장하면서 젊은 선수와 플래툰으로 돌리는 방식이면 ${vet.name}의 체력도 아끼고 세대교체도 자연스럽게 진행할 수 있습니다.`)
          ],
          questions: [
            {
              id: "q_vet_fans",
              label: `팬덤에서 ${vet.name} 선수의 상징성은 어느 정도인가?`,
              replies: [
                turn(c, "답변", `팬들이 가장 아끼는 선수 중 하나입니다. 예우 없는 교체는 팬심 하락으로 직결되니, 명분과 존중이 반드시 필요합니다.`)
              ]
            },
            {
              id: "q_vet_successor",
              label: `뒤를 이을 대체 자원은 준비되어 있나?`,
              replies: [
                turn(f, "답변", m.topProspect
                  ? `2군에 ${m.topProspect.name}(${m.topProspect.pos}, OVR ${m.ovrOf(m.topProspect)}) 등 젊은 자원들이 대기 중입니다. 조금씩 실전을 맡기면 내년부터 주전급으로 올라설 수 있습니다.`
                  : `아직 완벽한 대체자는 부족하지만, 지금부터 백업 자원을 키워두지 않으면 내년엔 아예 공백이 생깁니다.`)
              ]
            }
          ],
          decisions: [
            {
              id: "respect_veteran",
              label: "베테랑 리더십 존중 — 주전 지위 신뢰",
              summary: `${vet.name}의 경험과 팀 내 리더십을 공개적으로 지지합니다.`,
              effectsLabel: `${vet.name} 사기 +10 · 1군 사기 +4 · 팬심 +4 · 구단주 -1`,
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { vetPlayer: vet, vetBoost: 10, morale: 4, fanRatio: 4, ownerTrust: -1 }),
              reactions: [
                turn(c, "찬성", `라커룸이 크게 안정될 겁니다. ${vet.name} 선수도 책임감을 갖고 더 뛸 겁니다.`),
                turn(k, "수용", `알겠습니다. 다만 다음 시즌 연봉·계약 설계 시에는 에이징 리스크를 반드시 반영하겠습니다.`)
              ]
            },
            {
              id: "platoon_transition",
              label: "체력 안배형 플래툰 — 점진적 세대교체",
              summary: "베테랑의 체력을 아끼며 젊은 선수와 출전 시간을 나눕니다.",
              effectsLabel: "1군 피로 -4 · 감독 +3 · 구단주 +2",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { fatigue: -4, managerTrust: 3, ownerTrust: 2 }),
              reactions: [
                turn(f, "찬성", `가장 이상적인 연착륙입니다. 젊은 선수들에게도 확실한 동기부여가 됩니다.`),
                turn(c, "수용", `${vet.name} 선수에게도 '가을까지 뛰기 위한 관리'로 잘 설득하겠습니다.`)
              ]
            },
            {
              id: "hard_rebuild",
              label: "과감한 세대교체 선언 — 젊은 피 우선 기용",
              summary: "미래 전력을 위해 성적과 여론 부담을 감수하고 리빌딩 기조를 분명히 합니다.",
              effectsLabel: `구단주 +4 · ${vet.name} 사기 -8 · 팬심 -4 · 유망주 성장`,
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, {
                ownerTrust: 4,
                vetPlayer: vet,
                vetBoost: -8,
                fanRatio: -4,
                prospectPlayer: m.topProspect,
                prospectBoost: m.topProspect ? 1 : 0
              }),
              reactions: [
                turn(k, "찬성", `냉정하지만 구단의 3년 뒤를 살리는 결단입니다.`),
                turn(c, "우려", `선수단 동요가 없도록 면담을 꼼꼼히 챙기겠습니다.`)
              ]
            }
          ]
        };
      }
    },

    // 5. 불펜·투수진 과부하 회의
    {
      id: "BULLPEN_OVERWORK",
      tag: "투수 운용",
      priority: (m) => (m.isRegularSeason && m.tiredPitcher && (m.tiredPitcher.fatigue || 0) >= 35 ? 88 : (m.isRegularSeason ? 52 : 0)),
      build: (m, heads) => {
        const c = headSpeaker(heads, "coaching");
        const f = headSpeaker(heads, "futures");
        const o = headSpeaker(heads, "ops");
        const tp = m.tiredPitcher || m.topPitcher;
        const fat = Math.round(Number(tp.fatigue) || 35);
        return {
          id: "BULLPEN_OVERWORK",
          tag: "투수 운용",
          urgency: fat >= 55 ? "HIGH" : "NORMAL",
          title: `마운드 과부하 점검 — ${tp.name}(피로도 ${fat}) 관리 대책`,
          subtitle: "접전이 이어지며 1군 투수진 피로도가 누적되고 있습니다. 부상 위험과 승수 사이에서 결단이 필요합니다.",
          participants: ["coaching", "futures", "ops"],
          turns: [
            turn(c, "발제", `단장님, ${tp.name}(${tp.pos}, 피로도 ${fat})을 비롯해 1군 투수진 팔 상태가 경고등에 가까워졌습니다. 이대로 연투를 계속하면 여름 전에 장기 부상자가 나올 수 있습니다.`),
            turn(f, "보충", `2군에서 대기 중인 싱싱한 투수들을 엔트리 순환으로 돌려주면 1군 필승조가 숨을 돌릴 수 있습니다. 지금 바로 순환 가동을 건의드립니다.`),
            turn(o, "반론", `마운드 회복은 중요하지만, 당장 1~2경기 승수를 놓치면 순위 싸움(${m.rank}위)에서 밀립니다. 외부 스포츠과학 리커버리 장비를 긴급 지원하는 방법도 있습니다.`)
          ],
          questions: [
            {
              id: "q_injury_risk",
              label: "지금 페이스면 주축 투수 부상 위험이 어느 정도인가?",
              replies: [
                turn(c, "답변", `피로도가 60을 넘기면 부상 확률이 눈에 띄게 뜁니다. 특히 ${tp.name} 같은 핵심 투수가 4주 이상 빠지면 대체 불가입니다.`)
              ]
            },
            {
              id: "q_recovery_cost",
              label: "스포츠과학 회복 지원 비용과 효과는?",
              replies: [
                turn(o, "답변", `약 3.5억 규모로 전문 컨디셔닝·회복 세션을 가동하면 엔트리 손실 없이 1군 투수진 전체 피로를 확 낮출 수 있습니다.`)
              ]
            }
          ],
          decisions: [
            {
              id: "science_recovery",
              label: "긴급 리커버리·컨디셔닝 프로그램 투입",
              summary: "예산을 투입해 1군 투수진 전체의 피로를 즉시 크게 낮춥니다.",
              effectsLabel: "예산 -3.5억 · 투수진 피로 -14 · 1군 사기 +4 · 감독 +3",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { budget: -35000, fatigue: -14, pitchersOnly: true, morale: 4, managerTrust: 3 }),
              reactions: [
                turn(c, "찬성", `투수들이 가장 반길 지원입니다. 즉시 회복 스케줄을 가동하겠습니다.`),
                turn(o, "수용", `주축 투수 부상으로 날릴 손실에 비하면 충분히 남는 투자입니다.`)
              ]
            },
            {
              id: "bullpen_rest_order",
              label: "강제 휴식 지침 — 필승조 연투 금지령",
              summary: "비용 없이 단장 지침으로 투수진 피로를 줄이되, 단기 경기 운영 폭은 좁아집니다.",
              effectsLabel: "투수진 피로 -9 · 구단주 +2 · 감독 -2",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { fatigue: -9, pitchersOnly: true, ownerTrust: 2, managerTrust: -2 }),
              reactions: [
                turn(f, "찬성", `장기전에서는 결국 건강한 투수진이 이깁니다. 2군 투수들도 대기시키겠습니다.`),
                turn(c, "우려", `접전 때 감독님 운용 폭이 줄겠지만 부상 방지를 위해 철저히 따르겠습니다.`)
              ]
            },
            {
              id: "push_through",
              label: "현장 재량 일임 — 승부처 총력전 유지",
              summary: "감독의 마운드 운용을 전적으로 존중하고 당장의 승수에 집중합니다.",
              effectsLabel: "감독 +5 · 팬심 +2 · 투수진 피로 +4",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { managerTrust: 5, fanRatio: 2, fatigue: 4, pitchersOnly: true }),
              reactions: [
                turn(c, "수용", `감독님 재량을 믿어주셔서 감사합니다. 다만 무리하지 않도록 코치진과 밀착 체크하겠습니다.`)
              ]
            }
          ]
        };
      }
    },

    // 6. 주축 부상 비상 대책 회의
    {
      id: "INJURY_EMERGENCY",
      tag: "부상 비상",
      priority: (m) => (m.injuredPlayer ? 92 : 0),
      build: (m, heads) => {
        const c = headSpeaker(heads, "coaching");
        const t = headSpeaker(heads, "trade");
        const f = headSpeaker(heads, "futures");
        const inj = m.injuredPlayer;
        const days = (inj.injury && inj.injury.daysRemaining) || 14;
        return {
          id: "INJURY_EMERGENCY",
          tag: "부상 비상",
          urgency: "HIGH",
          title: `${inj.name}(${inj.pos}) 부상 이탈 — 대체 전력 긴급 회의`,
          subtitle: `${inj.name} 선수가 부상(잔여 약 ${days}일)으로 이탈했습니다. 공백 메우기 방향을 결정합니다.`,
          participants: ["coaching", "trade", "futures"],
          turns: [
            turn(c, "발제", `단장님, ${inj.name}(${inj.pos}, OVR ${m.ovrOf(inj)})의 이탈 공백이 큽니다. 메디컬 소견상 복귀까지 약 ${days}일 이상 필요합니다. 라인업 공백을 어떻게 메울지 방향을 정해주셔야 합니다.`),
            turn(f, "제안", `외부에서 급히 사올 필요 없습니다. 이럴 때를 대비해 2군에서 준비시킨 선수들에게 기회를 줘야 팀 뎁스가 단단해집니다.`),
            turn(t, "반론", `지금 순위(${m.rank}위)에서 2주 넘게 구멍을 뚫어놓으면 연패로 직결됩니다. 타 구단 백업이라도 빠르게 트레이드 타진하는 게 안전합니다.`)
          ],
          questions: [
            {
              id: "q_medical_fast",
              label: "추가 재활 투자를 하면 복귀를 앞당길 수 있나?",
              replies: [
                turn(c, "답변", `무리한 조기 복귀는 재발 위험이 크지만, 정밀 재활 지원(2.5억)을 붙이면 복귀 후 컨디션 저하를 막고 선수단 전체의 부상 불안도 줄일 수 있습니다.`)
              ]
            },
            {
              id: "q_internal_depth",
              label: "2군 내부 대체 자원은 어느 정도 수준인가?",
              replies: [
                turn(f, "답변", m.topProspect
                  ? `당장 ${m.topProspect.name}(${m.topProspect.pos}, OVR ${m.ovrOf(m.topProspect)}) 등이 준비되어 있습니다. 수비와 주루에서 활력을 불어넣을 수 있습니다.`
                  : `주전급에는 못 미치지만, 멀티포지션 조합으로 2주 정도는 충분히 버틸 수 있습니다.`)
              ]
            }
          ],
          decisions: [
            {
              id: "medical_care",
              label: "정밀 재활 지원 + 2군 내부 승격으로 공백 대응",
              summary: "부상 선수 회복을 최우선 지원하고 내부 자원으로 빈자리를 메웁니다.",
              effectsLabel: "예산 -2.5억 · 1군 사기 +5 · 감독 +3 · 피로 -4",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { budget: -25000, morale: 5, managerTrust: 3, fatigue: -4 }),
              reactions: [
                turn(c, "찬성", `선수도 구단의 배려를 크게 느낄 겁니다. 재활팀에 즉시 지시하겠습니다.`),
                turn(f, "찬성", `2군 대기 인원도 바로 1군 합류 준비를 마치겠습니다.`)
              ]
            },
            {
              id: "trade_hunt",
              label: "트레이드 시장 긴급 가동 — 즉시전력 수혈 추진",
              summary: "공백 최소화를 위해 외부 영입 의지를 분명히 밝힙니다.",
              effectsLabel: "팬심 +4 · 구단주 +2 · 1군 사기 +2 · 감독 -1",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { fanRatio: 4, ownerTrust: 2, morale: 2, managerTrust: -1 }),
              reactions: [
                turn(t, "찬성", `지금 바로 9개 구단 운영팀에 연락 돌려 매물 리스트를 정리하겠습니다.`),
                turn(f, "수용", `알겠습니다. 트레이드 협상 전까지는 2군 자원으로 버텨보겠습니다.`)
              ]
            },
            {
              id: "tighten_belt",
              label: "추가 지출 없이 기존 1군 멀티포지션으로 버티기",
              summary: "예산과 자산을 지키며 1군 내부 로테이션으로 대응합니다.",
              effectsLabel: "구단주 +3 · 1군 피로 +4",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { ownerTrust: 3, fatigue: 4 }),
              reactions: [
                turn(c, "수용", `쉽지 않겠지만 있는 전력으로 최대한 짜내 보겠습니다.`)
              ]
            }
          ]
        };
      }
    },

    // 7. 외국인 선수 평가 및 교체 검토
    {
      id: "FOREIGN_EVALUATION",
      tag: "외국인 전략",
      priority: (m) => (m.foreignPlayer ? 70 : 0),
      build: (m, heads) => {
        const s = headSpeaker(heads, "scouting");
        const o = headSpeaker(heads, "ops");
        const c = headSpeaker(heads, "coaching");
        const fp = m.foreignPlayer;
        const fpOvr = m.ovrOf(fp);
        return {
          id: "FOREIGN_EVALUATION",
          tag: "외국인 전략",
          urgency: "NORMAL",
          title: `외국인 ${fp.name}(${fp.pos}, OVR ${fpOvr}) 적응도 및 교체 검토`,
          subtitle: "외국인 선수 1명의 활약이 팀 승수 5~8승을 좌우합니다. 스카우팅팀과 현장의 시각이 엇갈립니다.",
          participants: ["scouting", "ops", "coaching"],
          turns: [
            turn(s, "발제", `단장님, ${fp.name}(${fp.pos}, OVR ${fpOvr})의 최근 투타 지표를 면밀히 추적 중입니다. 혹시 모를 부진·부상에 대비해 해외 AAA 대체 리스트를 지금 가동해 둘지 결정이 필요합니다.`),
            turn(c, "반론", `교체설이 새어나가면 외국인 선수가 심리적으로 크게 흔들립니다. KBO 스트라이크존과 환경에 적응할 시간을 주고 통역·생활 지원을 늘려주는 게 먼저입니다.`),
            turn(o, "중재", `교체 시 신규 계약금과 위약금 부담이 만만치 않습니다(현재 예산 ${fmtEokShort(m.budget)}). 다만 대체 리스트만 조용히 확보해 두는 건 보험 성격으로 나쁘지 않습니다.`)
          ],
          questions: [
            {
              id: "q_foreign_pool",
              label: "지금 해외 시장에 즉시 데려올 만한 대체 자원이 있나?",
              replies: [
                turn(s, "답변", `현재 해외 스카우트망 기준으로 빅리그 경력자 2~3명이 풀려 있습니다. 다만 비자·입국 검진까지 최소 열흘은 걸리므로 미리 움직여야 타이밍을 맞출 수 있습니다.`)
              ]
            },
            {
              id: "q_foreign_adapt",
              label: `${fp.name}의 한국 생활과 팀 융화는 어떤 편인가?`,
              replies: [
                turn(c, "답변", `성실하게 훈련하고 있고 동료들과도 잘 지냅니다. 단장님이 직접 신뢰를 보여주시면 퍼포먼스가 한 단계 올라올 타입입니다.`)
              ]
            }
          ],
          decisions: [
            {
              id: "scout_backup",
              label: "극비 대체 리스트 가동 — 스카우트 긴급 파견",
              summary: "언제든 교체할 수 있도록 해외 대체 후보 정밀 조사를 지시합니다.",
              effectsLabel: "예산 -2.0억 · 구단주 +3 · 팬심 +2 · 1군 사기 -1",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { budget: -20000, ownerTrust: 3, fanRatio: 2, morale: -1 }),
              reactions: [
                turn(s, "찬성", `비밀 유지 철저히 해서 1주일 안에 최우선 후보 3인 리포트를 올리겠습니다.`),
                turn(c, "우려", `선수 귀에 들어가지 않도록 보안에 각별히 신경 써 주십시오.`)
              ]
            },
            {
              id: "support_foreign",
              label: "교체설 차단 + 전담 적응 케어 지원",
              summary: `${fp.name}에 대한 전폭 신뢰를 선언하고 적응·훈련 지원을 강화합니다.`,
              effectsLabel: "예산 -1.5억 · 1군 사기 +5 · 감독 +4",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { budget: -15000, morale: 5, managerTrust: 4 }),
              reactions: [
                turn(c, "찬성", `현장에서 가장 원하던 결정입니다. ${fp.name} 선수에게 바로 전하겠습니다.`),
                turn(s, "수용", `알겠습니다. 교체 검토는 접고 기존 데이터 분석 지원에 집중하겠습니다.`)
              ]
            },
            {
              id: "two_week_deadline",
              label: "조건부 2주 유예 — 성적 미달 시 즉시 교체 원칙",
              summary: "명확한 기준을 세워 프런트 내부 의사결정 속도를 확보합니다.",
              effectsLabel: "구단주 +2 · 감독 +1",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { ownerTrust: 2, managerTrust: 1 }),
              reactions: [
                turn(o, "찬성", `가장 합리적인 기준입니다. 2주 뒤 지표로 다시 판단하시죠.`)
              ]
            }
          ]
        };
      }
    },

    // 8. 트레이드 마감 기조 결정 (6~7월)
    {
      id: "TRADE_DEADLINE_STANCE",
      tag: "트레이드 마감",
      priority: (m) => (m.month === 6 || m.month === 7 ? 95 : (m.pendingOffers.length ? 82 : 0)),
      build: (m, heads) => {
        const t = headSpeaker(heads, "trade");
        const f = headSpeaker(heads, "futures");
        const o = headSpeaker(heads, "ops");
        const offerTxt = m.pendingOffers.length ? `보류 중인 타 구단 오퍼가 ${m.pendingOffers.length}건 도착해 있습니다.` : "7월 31일 트레이드 마감이 다가오며 시장이 달아오르고 있습니다.";
        return {
          id: "TRADE_DEADLINE_STANCE",
          tag: "트레이드 마감",
          urgency: "HIGH",
          title: `트레이드 마감 전략 확정 — 바이어 vs 셀러 (${m.rank}위)`,
          subtitle: `${offerTxt} 구단의 공식 스탠스를 확정해야 협상력이 살아납니다.`,
          participants: ["trade", "futures", "ops"],
          turns: [
            turn(t, "발제", `단장님, 현재 ${m.rank}위(${m.w}승 ${m.l}패)입니다. 타 구단 단장들이 우리 의중을 떠보고 있습니다. 이번에 확실히 매수(바이어)로 갈지, 미래 자산 확보(셀러)로 갈지 노선을 정해주셔야 합니다.`),
            turn(f, "반론", `지금 1군 상위 유망주와 드래프트 지명권을 헐값에 넘기면 2년 뒤 팀이 텅 빕니다. 확실한 우승 전력이 아니라면 유망주 출혈은 절대 막아야 합니다.`),
            turn(o, "중재", `현재 예산 ${fmtEokShort(m.budget)}, 팬심 ${m.fanRatio}입니다. 팬들은 적극적인 보강을 원하지만, 구단주는 무리한 출혈 없는 효율적 거래를 선호합니다.`)
          ],
          questions: [
            {
              id: "q_tdl_market",
              label: "지금 트레이드 시장에서 가장 몸값이 비싼 포지션은?",
              replies: [
                turn(t, "답변", `어느 구단이나 불펜 필승조와 센터라인(유격수·포수·중견수)을 찾고 있습니다. 우리가 여유 있는 포지션을 카드로 쓰면 꽤 좋은 조건을 끌어낼 수 있습니다.`)
              ]
            },
            {
              id: "q_tdl_owner",
              label: "셀러로 돌아서면 구단주와 팬 반발은 감당할 수 있나?",
              replies: [
                turn(o, "답변", `상위권에서 셀러 선언을 하면 팬심이 크게 흔들립니다. 반면 중하위권이라면 '내년 재도약을 위한 리툴링'으로 명분을 세울 수 있습니다.`)
              ]
            }
          ],
          decisions: [
            {
              id: "declare_buyer",
              label: "공격적 바이어(매수) 선언 — 가을야구 총력 보강",
              summary: "즉전력 보강 의지를 천명해 선수단과 팬덤에 강한 우승 시그널을 보냅니다.",
              effectsLabel: "팬심 +6 · 1군 사기 +5 · 감독 +4 · 구단주 -2",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { fanRatio: 6, morale: 5, managerTrust: 4, ownerTrust: -2 }),
              reactions: [
                turn(t, "찬성", `좋습니다! 바로 트레이드 협상실에서 공격적으로 딜을 열겠습니다.`),
                turn(f, "우려", `핵심 유망주 1~2명만큼은 보호선을 지켜주시길 부탁드립니다.`)
              ]
            },
            {
              id: "declare_seller",
              label: "전략적 셀러(리툴링) — 미래 자산·예산 비축",
              summary: "단기 성적보다 내년 이후 유망주·재정 건전성 확보에 무게를 둡니다.",
              effectsLabel: "구단주 +5 · 예산 +3.0억 · 팬심 -5 · 1군 사기 -3",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { ownerTrust: 5, budget: 30000, fanRatio: -5, morale: -3 }),
              reactions: [
                turn(f, "찬성", `어려운 결단이지만 2~3년 뒤 최강 팀을 만드는 초석이 될 겁니다.`),
                turn(t, "수용", `만기 계약 자원 중심으로 최고의 반대급부를 받아오겠습니다.`)
              ]
            },
            {
              id: "stay_balanced",
              label: "기회주의적 균형 노선 — 손해 없는 딜만 검토",
              summary: "무리한 매수·매도를 피하고 가성비 좋은 스왑 딜만 열어둡니다.",
              effectsLabel: "구단주 +2 · 감독 +2",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { ownerTrust: 2, managerTrust: 2 }),
              reactions: [
                turn(o, "찬성", `가장 리스크가 적은 현실적 노선입니다.`)
              ]
            }
          ]
        };
      }
    },

    // 9. 예산 압박·긴축 경영 회의
    {
      id: "BUDGET_CRUNCH_AUDIT",
      tag: "재정·예산",
      priority: (m) => (m.payrollRatio >= 0.85 || m.budget < 500000 ? 84 : 38),
      build: (m, heads) => {
        const o = headSpeaker(heads, "ops");
        const k = headSpeaker(heads, "contracts");
        const s = headSpeaker(heads, "scouting");
        const pct = Math.round(m.payrollRatio * 100);
        return {
          id: "BUDGET_CRUNCH_AUDIT",
          tag: "재정·예산",
          urgency: pct >= 90 ? "HIGH" : "NORMAL",
          title: `구단 재정 점검 회의 — 연봉 비중 ${pct}% 긴축 여부`,
          subtitle: `현재 보유 예산 ${fmtEokShort(m.budget)} · 연봉총액 ${fmtEokShort(m.payroll)}. 향후 지출 우선순위를 조율합니다.`,
          participants: ["ops", "contracts", "scouting"],
          turns: [
            turn(o, "발제", `단장님, 재무표를 보시면 연봉 비중이 ${pct}%에 육박합니다. 지금처럼 지출하면 시즌 중 외국인 교체나 시설 유지비가 빠듯해지고 적자 시 구단주 신임도가 급락합니다.`),
            turn(k, "반론", `긴축만 외치면 주전 재계약과 FA 방어가 무너집니다. 당장 허리띠를 졸라매기보다 구단주님께 성적 비전을 보고하고 추가 지원금(증액)을 끌어내는 게 맞습니다.`),
            turn(s, "중재", `스카우팅·육성 예산만은 줄이면 안 됩니다. 저비용 고효율 구단으로 버티려면 오히려 신인 발굴과 데이터 분석에 집중 투자해야 합니다.`)
          ],
          questions: [
            {
              id: "q_owner_extra",
              label: "구단주에게 추가 예산을 요청할 명분이 충분한가?",
              replies: [
                turn(o, "답변", `현재 구단주 신임도가 ${m.ownerTrust}입니다. 신임도가 70 이상이면 설득 여지가 크지만, 낮다면 자구 노력(비용 절감안)을 먼저 보여드려야 합니다.`)
              ]
            },
            {
              id: "q_cut_where",
              label: "긴축에 들어가면 당장 어디서 비용을 아낄 수 있나?",
              replies: [
                turn(k, "답변", `2군·육성군 저효율 고연봉 정리와 비핵심 운영비 절감으로 약 5억 안팎의 숨통을 틔울 수 있습니다. 다만 선수단 복지 축소는 사기에 영향이 있습니다.`)
              ]
            }
          ],
          decisions: [
            {
              id: "cost_saving_plan",
              label: "운영 효율화 & 비핵심 경비 절감 실행",
              summary: "재무 건전성을 즉시 개선하고 구단주의 신뢰를 확보합니다.",
              effectsLabel: "예산 +5.0억 · 구단주 +5 · 1군 사기 -2",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { budget: 50000, ownerTrust: 5, morale: -2 }),
              reactions: [
                turn(o, "찬성", `재무 건전성이 크게 살아납니다. 구단주님 보고서에도 바로 반영하겠습니다.`),
                turn(k, "수용", `절감된 재원은 꼭 필요한 핵심 선수 재계약에만 쓰겠습니다.`)
              ]
            },
            {
              id: "sponsor_drive",
              label: "스폰서십·마케팅 총력전 (수익 확대 노선)",
              summary: "긴축 대신 프런트 영업력을 동원해 자체 수입과 팬 관심을 끌어올립니다.",
              effectsLabel: "예산 +3.5억 · 팬심 +4 · 구단주 +2",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { budget: 35000, fanRatio: 4, ownerTrust: 2 }),
              reactions: [
                turn(o, "찬성", `영업팀과 손잡고 지역 스폰서 유치전을 바로 시작하겠습니다.`),
                turn(s, "찬성", `육성 예산이 지켜져서 다행입니다.`)
              ]
            },
            {
              id: "protect_baseball_ops",
              label: "야구단 예산 절대 방어 — 현장·스카우팅 우선",
              summary: "재무 압박을 감수하더라도 전력과 선수단 대우를 최우선으로 둡니다.",
              effectsLabel: "1군 사기 +4 · 감독 +4 · 구단주 -3",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { morale: 4, managerTrust: 4, ownerTrust: -3 }),
              reactions: [
                turn(k, "찬성", `선수단과 현장이 단장님의 의지를 확실히 느낄 겁니다.`),
                turn(o, "우려", `재무 부담이 커지니 향후 대형 계약은 각별히 신중해야 합니다.`)
              ]
            }
          ]
        };
      }
    },

    // 10. 여유 예산 배분: 인프라 투자 vs FA 실탄 비축
    {
      id: "FACILITY_VS_FA_BUDGET",
      tag: "예산 배분",
      priority: (m) => (m.budget >= 700000 ? 68 : 30),
      build: (m, heads) => {
        const o = headSpeaker(heads, "ops");
        const k = headSpeaker(heads, "contracts");
        const f = headSpeaker(heads, "futures");
        return {
          id: "FACILITY_VS_FA_BUDGET",
          tag: "예산 배분",
          urgency: "NORMAL",
          title: `여유 예산(${fmtEokShort(m.budget)}) 전략 배분 — 인프라 vs FA 실탄`,
          subtitle: "자금 여력이 있을 때 구장·훈련 시설에 선투자할지, 대형 FA 영입 자금으로 묶어둘지 논의합니다.",
          participants: ["ops", "contracts", "futures"],
          turns: [
            turn(o, "발제", `단장님, 현재 가용 예산이 ${fmtEokShort(m.budget)}입니다. 구장 편의시설과 2군 메디컬·훈련 인프라에 지금 투자해 두면 매년 부상 감소와 관중 수익으로 돌아옵니다.`),
            turn(k, "반론", `시설은 천천히 올려도 되지만, 시장에 나오는 S급 FA와 핵심 내부 단속은 현금이 없으면 못 잡습니다. 지금 실탄을 묶어둬야 스토브리그에서 이깁니다.`),
            turn(f, "중재", `대형 토목 공사보다는 2군 훈련장·데이터 트래킹 같은 저비용 고효율 인프라에 일부만 쓰고, 나머지는 FA 자금으로 남기는 분산 투자가 좋습니다.`)
          ],
          questions: [
            {
              id: "q_infra_roi",
              label: "인프라 투자는 실제로 팬심과 선수단에 얼마나 체감되나?",
              replies: [
                turn(o, "답변", `구장 환경 개선은 팬심 상승과 홈 관중 증가로 바로 이어지고, 훈련·메디컬 시설은 선수들 피로 회복과 성장 속도에 꾸준히 보탬이 됩니다.`)
              ]
            },
            {
              id: "q_fa_warchest",
              label: "다음 스토브리그 FA 시장에서 큰돈이 들 만한 상황이 있나?",
              replies: [
                turn(k, "답변", `핵심 주전 1~2명만 잡아도 최소 30~50억대 계약이 필요합니다. 지금 여유가 있다고 다 써버리면 정작 결정적일 때 손이 묶입니다.`)
              ]
            }
          ],
          decisions: [
            {
              id: "invest_infra",
              label: "구장·컨디셔닝 인프라 선제 보강",
              summary: "여유 자금 일부를 즉시 선수단 환경과 팬 편의 개선에 투입합니다.",
              effectsLabel: "예산 -6.0억 · 팬심 +6 · 1군 피로 -6 · 1군 사기 +4",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { budget: -60000, fanRatio: 6, fatigue: -6, morale: 4 }),
              reactions: [
                turn(o, "찬성", `구단의 격이 한 단계 올라갈 겁니다. 바로 정비에 착수하겠습니다.`),
                turn(k, "수용", `남은 예산 한도 안에서 FA 전략을 정밀하게 짜두겠습니다.`)
              ]
            },
            {
              id: "reserve_fa_chest",
              label: "FA·재계약 실탄 전액 비축 선언",
              summary: "지출을 동결하고 구단주와 함께 다음 시장 승부수를 준비합니다.",
              effectsLabel: "구단주 +4 · 예산 +2.0억(이자/절감) · 팬심 -1",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { ownerTrust: 4, budget: 20000, fanRatio: -1 }),
              reactions: [
                turn(k, "찬성", `든든합니다! 다가올 협상 테이블에서 주도권을 쥐고 오겠습니다.`),
                turn(o, "수용", `시설 증축은 다음 분기 수익을 보고 다시 건의드리겠습니다.`)
              ]
            },
            {
              id: "balanced_2g_tech",
              label: "2군 데이터·육성 장비 소규모 핀포인트 투자",
              summary: "적은 예산으로 유망주 성장 환경만 알차게 개선합니다.",
              effectsLabel: `예산 -2.5억 · ${m.topProspect ? `${m.topProspect.name} 기량 +2` : "1군 사기 +3"} · 구단주 +2`,
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, {
                budget: -25000,
                ownerTrust: 2,
                prospectPlayer: m.topProspect,
                prospectBoost: m.topProspect ? 2 : 0,
                morale: m.topProspect ? 0 : 3
              }),
              reactions: [
                turn(f, "찬성", `가장 가성비 높은 투자입니다. 2군 선수들 성장 속도로 보답하겠습니다.`)
              ]
            }
          ]
        };
      }
    },

    // 11. 스토브리그 FA 시장 전략 (11~1월, FA 시장이 아직 열려 있을 때만)
    {
      id: "STOVE_FA_STRATEGY",
      tag: "스토브리그",
      priority: (m) => (!m.isRegularSeason && (m.month === 11 || m.month === 12 || m.month === 1) && !m.faMarketClosed ? 94 : 0),
      build: (m, heads) => {
        const k = headSpeaker(heads, "contracts");
        const o = headSpeaker(heads, "ops");
        const t = headSpeaker(heads, "trade");
        return {
          id: "STOVE_FA_STRATEGY",
          tag: "스토브리그",
          urgency: "HIGH",
          title: "스토브리그 FA · 전력 보강 기본 방침 회의",
          subtitle: `비시즌 핵심 협상기를 맞아 예산(${fmtEokShort(m.budget)}) 운용과 FA 공략 노선을 확정합니다.`,
          participants: ["contracts", "ops", "trade"],
          turns: [
            turn(k, "발제", `단장님, 스토브리그 개막입니다. 올해 시장에서 외부 대어급 FA를 과감히 노릴지, 내부 핵심 단속에 집중할지 첫 단추를 잘 끼워야 합니다.`),
            turn(o, "반론", `외부 FA는 보상선수와 보상금 출혈이 큽니다. 과열 경쟁에 말려 오버페이하면 앞으로 4년간 샐러리캡이 묶입니다. 철저히 상한선을 정해두고 들어가야 합니다.`),
            turn(t, "중재", `FA 가격이 너무 뛰면 트레이드나 2차 드래프트, 아시아쿼터로 우회하는 방법도 있습니다. 다만 팬들은 겨울에 확실한 전력 보강 소식을 기다리고 있습니다.`)
          ],
          questions: [
            {
              id: "q_stove_weakness",
              label: "우리 팀에서 이번 겨울 가장 시급한 보강 포인트는?",
              replies: [
                turn(t, "답변", `${m.topBatter.name}·${m.topPitcher.name} 같은 코어는 탄탄하지만, 시즌 144경기를 버틸 불펜 뎁스와 백업 야수층을 두텁게 만드는 게 승수를 가장 확실히 올려줍니다.`)
              ]
            },
            {
              id: "q_stove_cap",
              label: "오버페이 없이 영입할 수 있는 현실적 예산 한도는?",
              replies: [
                turn(o, "답변", `현재 예산 ${fmtEokShort(m.budget)} 기준으로, 시즌 운영 예비비를 빼고 나면 대형 계약은 최대 1~2건이 안전선입니다.`)
              ]
            }
          ],
          decisions: [
            {
              id: "fa_aggressive",
              label: "공격적 외부 보강 기조 — 팬심·전력 동시 사냥",
              summary: "적극적인 스토브리그 투자 의지를 천명하고 사전 에이전트 접촉을 강화합니다.",
              effectsLabel: "예산 -2.0억 · 팬심 +7 · 1군 사기 +4 · 구단주 -1",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { budget: -20000, fanRatio: 7, morale: 4, ownerTrust: -1 }),
              reactions: [
                turn(k, "찬성", `공격적으로 움직이겠습니다! 시장 최대어부터 접촉 리스트 올리겠습니다.`),
                turn(o, "수용", `무리한 장기 계약만 피할 수 있게 재무 가이드라인을 옆에서 챙기겠습니다.`)
              ]
            },
            {
              id: "fa_internal_first",
              label: "내부 FA 단속 최우선 — 집토끼 지키기 전략",
              summary: "팀 케미스트리와 기존 핵심 전력을 지키는 안정 노선을 택합니다.",
              effectsLabel: "1군 사기 +6 · 감독 +4 · 구단주 +3",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { morale: 6, managerTrust: 4, ownerTrust: 3 }),
              reactions: [
                turn(k, "찬성", `내부 선수들과 최우선으로 테이블을 열어 빠르게 도장을 받아내겠습니다.`),
                turn(t, "보충", `빈 포지션은 트레이드와 외국인 영입으로 메워보겠습니다.`)
              ]
            },
            {
              id: "fa_moneyball",
              label: "철저한 가성비·머니볼 노선 — 오버페이 금지",
              summary: "거품 낀 FA를 피하고 저평가 자원·육성에 집중합니다.",
              effectsLabel: "구단주 +6 · 예산 +3.0억 · 팬심 -3",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { ownerTrust: 6, budget: 30000, fanRatio: -3 }),
              reactions: [
                turn(o, "찬성", `구단주님이 가장 높이 평가하실 원칙입니다. 효율 지표로 승부하시죠.`),
                turn(k, "수용", `알겠습니다. 상한선을 넘는 선수에겐 미련 없이 철수하겠습니다.`)
              ]
            }
          ]
        };
      }
    },

    // 12. 스프링캠프 훈련 기조 회의 (2~3월)
    {
      id: "SPRING_CAMP_FOCUS",
      tag: "스프링캠프",
      priority: (m) => (m.month === 2 || m.month === 3 ? 92 : 0),
      build: (m, heads) => {
        const c = headSpeaker(heads, "coaching");
        const f = headSpeaker(heads, "futures");
        const o = headSpeaker(heads, "ops");
        return {
          id: "SPRING_CAMP_FOCUS",
          tag: "스프링캠프",
          urgency: "NORMAL",
          title: "스프링캠프 훈련 강도 및 개막 준비 기조 회의",
          subtitle: "개막을 앞두고 훈련 강도(기량 끌어올리기 vs 부상 예방)와 신예 테스트 비중을 정합니다.",
          participants: ["coaching", "futures", "ops"],
          turns: [
            turn(c, "발제", `단장님, ${m.mgrName} 감독님이 이번 캠프 훈련 강도에 대한 프런트 지침을 기다리고 있습니다. 초반부터 강훈련으로 몸을 끌어올려 개막전 승률을 잡자는 의견이 강합니다.`),
            turn(o, "반론", `캠프 초반 강훈련은 햄스트링·어깨 부상 위험이 높습니다. 개막 엔트리에서 주축 한 명만 빠져도 시즌 계산이 어그러지니 컨디셔닝 위주로 가야 합니다.`),
            turn(f, "중재", `주전 베테랑들은 자율·컨디셔닝으로 돌리고, 젊은 1.5군·유망주들만 집중 테스트하는 이원화 캠프가 가장 효율적입니다.`)
          ],
          questions: [
            {
              id: "q_camp_rookies",
              label: "이번 캠프에서 가장 눈여겨볼 신예는 누구인가?",
              replies: [
                turn(f, "답변", m.topProspect
                  ? `${m.topProspect.name}(${m.topProspect.pos}, OVR ${m.ovrOf(m.topProspect)})의 성장세가 제일 빠릅니다. 실전 청백전 기회를 많이 주면 개막 엔트리 다크호스가 될 겁니다.`
                  : `신인들과 2군 백업 투수들의 구속이 많이 올라왔습니다. 시범경기에서 꼭 테스트해 볼 만합니다.`)
              ]
            },
            {
              id: "q_camp_budget",
              label: "캠프 지원 인력이나 장비를 추가로 붙일 여력이 있나?",
              replies: [
                turn(o, "답변", `현재 예산 ${fmtEokShort(m.budget)} 중 2억 정도만 투자하면 투구 트래킹·회복 트레이너를 보강해 부상 위험을 크게 줄일 수 있습니다.`)
              ]
            }
          ],
          decisions: [
            {
              id: "camp_intense",
              label: "지옥 훈련 지시 — 초반 기선제압 & 사기 결집",
              summary: "강도 높은 팀 훈련으로 조직력과 개막전 집중력을 끌어올립니다.",
              effectsLabel: "감독 +5 · 1군 사기 +5 · 1군 피로 +8",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { managerTrust: 5, morale: 5, fatigue: 8 }),
              reactions: [
                turn(c, "찬성", `감독님이 원하던 방향입니다. 개막전부터 강하게 밀어붙이겠습니다.`),
                turn(o, "우려", `부상자 발생하지 않게 아이싱·트레이닝 파트를 바짝 붙이겠습니다.`)
              ]
            },
            {
              id: "camp_conditioning",
              label: "부상 제로 최우선 — 컨디셔닝·트래킹 장비 지원",
              summary: "최신 회복 지원으로 부상 위험을 낮추고 최상의 컨디션으로 개막합니다.",
              effectsLabel: "예산 -2.0억 · 1군 피로 -8 · 구단주 +3 · 1군 사기 +2",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { budget: -20000, fatigue: -8, ownerTrust: 3, morale: 2 }),
              reactions: [
                turn(o, "찬성", `건강한 1군 완전체로 개막하는 게 최고의 전력 보강입니다.`),
                turn(c, "수용", `선수들 컨디션을 최상으로 맞춰 개막전에 올리겠습니다.`)
              ]
            },
            {
              id: "camp_showcase",
              label: "유망주 쇼케이스 집중 — 이원화 캠프 운영",
              summary: "주전은 페이스를 조절하고 2군 기대주에게 집중 성장 기회를 줍니다.",
              effectsLabel: `${m.topProspect ? `${m.topProspect.name} 기량 +2` : "1군 사기 +3"} · 팬심 +3 · 감독 +1`,
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, {
                prospectPlayer: m.topProspect,
                prospectBoost: m.topProspect ? 2 : 0,
                fanRatio: 3,
                managerTrust: 1,
                morale: m.topProspect ? 0 : 3
              }),
              reactions: [
                turn(f, "찬성", `젊은 선수들 눈빛이 달라질 겁니다. 개막 전까지 확실히 키워 올리겠습니다.`)
              ]
            }
          ]
        };
      }
    },

    // 13. 신인 드래프트 지명 기조 회의 (8~9월)
    {
      id: "DRAFT_DIRECTION",
      tag: "신인 드래프트",
      priority: (m) => (m.month === 8 || m.month === 9 ? 90 : 0),
      build: (m, heads) => {
        const s = headSpeaker(heads, "scouting");
        const f = headSpeaker(heads, "futures");
        const c = headSpeaker(heads, "coaching");
        return {
          id: "DRAFT_DIRECTION",
          tag: "신인 드래프트",
          urgency: "NORMAL",
          title: "9월 신인 드래프트 지명 철학 최종 조율",
          subtitle: "9월 23일 드래프트를 앞두고 '고교 최대어(천장)' vs '즉시전력 대졸·투수' 노선을 확정합니다.",
          participants: ["scouting", "futures", "coaching"],
          turns: [
            turn(s, "발제", `단장님, 9월 드래프트 보드 최종 정리를 앞두고 있습니다. 포지션 불문 최고 천장(BPA)인 고교 유망주를 뽑아야 5년 뒤 팀의 간판이 됩니다.`),
            turn(c, "반론", `고교생은 1군 올라오기까지 3~4년 걸립니다. 당장 내년 불펜·백업으로 쓸 수 있는 완성형 대졸 투수나 내야수를 상위 라운드에 배치해야 현장에 숨통이 트입니다.`),
            turn(f, "중재", `1~2라운드는 구단 미래를 바꿀 최고 천장을 뽑고, 중위 라운드부터 즉시전력 대졸 자원으로 채우는 혼합 보드가 가장 실패가 적습니다.`)
          ],
          questions: [
            {
              id: "q_draft_pool",
              label: "올해 드래프트 풀의 투수·야수 뎁스는 어떤가?",
              replies: [
                turn(s, "답변", `상위권에 시속 150km를 던지는 강속구 고교 투수들이 몰려 있고, 야수 쪽은 포수·유격수 센터라인 자원이 귀한 편입니다.`)
              ]
            },
            {
              id: "q_draft_scout_extra",
              label: "드래프트 전 정밀 메디컬·영상 분석을 추가할 수 있나?",
              replies: [
                turn(s, "답변", `예산 1.5억만 추가 승인해 주시면 상위 후보군 팔꿈치·워크에식 정밀 검증을 마쳐 '폭탄 지명' 확률을 확 줄일 수 있습니다.`)
              ]
            }
          ],
          decisions: [
            {
              id: "draft_bpa_verify",
              label: "최고 천장(BPA) 기조 + 정밀 메디컬 검증 지원",
              summary: "장기 프랜차이즈 스타 발굴에 집중하고 리스크 검증 예산을 승인합니다.",
              effectsLabel: "예산 -1.5억 · 구단주 +4 · 팬심 +4",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { budget: -15000, ownerTrust: 4, fanRatio: 4 }),
              reactions: [
                turn(s, "찬성", `확실한 스카우팅 보드를 짜서 팬들이 환호할 1라운더를 데려오겠습니다.`),
                turn(f, "찬성", `좋은 원석만 뽑아주시면 2군에서 확실히 다듬어 놓겠습니다.`)
              ]
            },
            {
              id: "draft_win_now",
              label: "즉시전력 우선 기조 — 내년 1군 보탬 최우선",
              summary: "현장 요구를 반영해 완성도 높은 대졸·즉전력 중심으로 보드를 짭니다.",
              effectsLabel: "감독 +5 · 1군 사기 +2 · 구단주 -1",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { managerTrust: 5, morale: 2, ownerTrust: -1 }),
              reactions: [
                turn(c, "찬성", `내년 시즌 전력 계산이 한결 수월해질 겁니다. 감사합니다 단장님.`),
                turn(s, "수용", `대졸 상위권 리스트를 1순위로 재정렬하겠습니다.`)
              ]
            },
            {
              id: "draft_hybrid",
              label: "1~2R 천장 + 중위권 즉전력 혼합 보드 확정",
              summary: "미래와 현재의 균형을 잡는 표준 드래프트 전략을 채택합니다.",
              effectsLabel: "구단주 +2 · 감독 +2 · 팬심 +2",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { ownerTrust: 2, managerTrust: 2, fanRatio: 2 }),
              reactions: [
                turn(f, "찬성", `세 부서 모두 납득할 수 있는 깔끔한 기준입니다.`)
              ]
            }
          ]
        };
      }
    },

    // 14. 가을야구 엔트리·마운드 운용 회의 (9~10월 5위권)
    {
      id: "POSTSEASON_PREP",
      tag: "가을야구",
      priority: (m) => ((m.month === 9 || m.month === 10) && m.rank <= 6 ? 96 : 0),
      build: (m, heads) => {
        const c = headSpeaker(heads, "coaching");
        const o = headSpeaker(heads, "ops");
        const k = headSpeaker(heads, "contracts");
        return {
          id: "POSTSEASON_PREP",
          tag: "가을야구",
          urgency: "HIGH",
          title: `가을야구 대비 총력전 회의 (현재 ${m.rank}위)`,
          subtitle: "단기전은 정규시즌과 완전히 다른 야구입니다. 마운드 운용과 우승 보너스 공약을 조율합니다.",
          participants: ["coaching", "ops", "contracts"],
          turns: [
            turn(c, "발제", `단장님, 단기전 승부가 눈앞입니다. ${m.topPitcher.name}을 중심으로 3선발 압축 로테이션과 불펜 총력전을 펼칠지, 정석 4선발로 갈지 프런트와 합을 맞춰야 합니다.`),
            turn(k, "제안", `단기전은 기세와 집중력 싸움입니다. 가을야구 승리 수당·우승 보너스를 파격적으로 내걸면 선수단 눈빛이 완전히 달라집니다.`),
            turn(o, "반론", `보너스 취지는 좋지만 가을야구 입장 수익 배분과 예산을 따져봐야 합니다. 무리한 현금 공약보다는 컨디셔닝과 전력분석 지원에 집중하는 편이 실속 있습니다.`)
          ],
          questions: [
            {
              id: "q_ps_pitching",
              label: "우리 투수진의 현재 피로도로 3선발 총력전이 버텨지나?",
              replies: [
                turn(c, "답변", `${m.topPitcher.name}을 필두로 상위 선발진은 의지가 강합니다. 다만 피로도가 쌓여 있으면 4~5차전에서 구위가 떨어질 수 있어 회복 관리가 필수입니다.`)
              ]
            },
            {
              id: "q_ps_fan",
              label: "팬들의 가을야구 기대감은 어떤가?",
              replies: [
                turn(o, "답변", `현재 팬심 ${m.fanRatio}입니다. 구단 차원의 출정식과 응원 이벤트를 열면 홈 어드밴티지가 엄청나게 커집니다.`)
              ]
            }
          ],
          decisions: [
            {
              id: "ps_all_in_bonus",
              label: "파격 우승 보너스 공약 + 전력분석 풀가동",
              summary: "선수단 동기부여를 최고조로 끌어올리고 가을야구 올인을 선언합니다.",
              effectsLabel: "예산 -5.0억 · 1군 사기 +10 · 팬심 +7 · 감독 +4",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { budget: -50000, morale: 10, fanRatio: 7, managerTrust: 4 }),
              reactions: [
                turn(k, "찬성", `선수단 전체가 환호할 겁니다! 우승 트로피로 몇 배 돌려받겠습니다.`),
                turn(c, "찬성", `전력분석팀과 밤새 상대 약점을 파고들어 최고의 가을을 만들겠습니다.`)
              ]
            },
            {
              id: "ps_recovery_focus",
              label: "철저한 컨디셔닝 회복 + 정석 4선발 안정 운용",
              summary: "과부하를 피하고 부상 없는 최상의 컨디션으로 시리즈를 치릅니다.",
              effectsLabel: "예산 -2.0억 · 1군 피로 -10 · 감독 +3 · 구단주 +3",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { budget: -20000, fatigue: -10, managerTrust: 3, ownerTrust: 3 }),
              reactions: [
                turn(o, "찬성", `가장 탄탄하고 실속 있는 준비입니다.`),
                turn(c, "수용", `투수진 컨디션을 100%로 끌어올려 1차전 마운드에 올리겠습니다.`)
              ]
            },
            {
              id: "ps_calm_prep",
              label: "평정심 유지 — 추가 지출 없이 현장 일임",
              summary: "과도한 부담을 주지 않고 평소 리듬대로 가을야구에 임합니다.",
              effectsLabel: "구단주 +3 · 1군 사기 +3",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { ownerTrust: 3, morale: 3 }),
              reactions: [
                turn(c, "수용", `긴장 풀고 우리가 잘하는 야구 그대로 보여드리겠습니다.`)
              ]
            }
          ]
        };
      }
    },

    // 15. 팬심·흥행·여론 대응 회의
    {
      id: "FAN_PUBLIC_OPINION",
      tag: "팬심·여론",
      priority: (m) => (m.fanRatio <= 52 || m.rank >= 7 ? 76 : 42),
      build: (m, heads) => {
        const o = headSpeaker(heads, "ops");
        const c = headSpeaker(heads, "coaching");
        const t = headSpeaker(heads, "trade");
        return {
          id: "FAN_PUBLIC_OPINION",
          tag: "팬심·여론",
          urgency: m.fanRatio <= 45 ? "HIGH" : "NORMAL",
          title: `구단 여론·팬심(현재 ${m.fanRatio}) 반등 전략 회의`,
          subtitle: "커뮤니티와 관중석 여론이 구단 운영을 주시하고 있습니다. 소통과 성적 중 어디에 무게를 둘지 논의합니다.",
          participants: ["ops", "coaching", "trade"],
          turns: [
            turn(o, "발제", `단장님, 최근 팬심 지표가 ${m.fanRatio} 수준입니다. 홈 관중 동원과 굿즈 매출을 지키려면 팬 간담회나 티켓 프로모션 같은 적극적인 소통 제스처가 필요합니다.`),
            turn(c, "반론", `프로야구 최고의 팬 서비스는 결국 승리입니다. 선수들이 야구에 집중해야 할 시기에 외부 행사와 여론에 휘둘리면 경기력만 떨어집니다.`),
            turn(t, "중재", `성적과 소통은 둘 다 챙겨야 합니다. 단장님이 직접 구단의 중장기 비전을 투명하게 설명하시면 팬들도 당장의 흔들림을 어느 정도 이해해 줍니다.`)
          ],
          questions: [
            {
              id: "q_fan_complaints",
              label: "팬들이 지금 가장 아쉬워하는 포인트가 뭔가?",
              replies: [
                turn(o, "답변", `구단의 방향성이 안 보인다는 목소리가 가장 큽니다. 이기려는지 키우려는지 단장실의 명확한 메시지 하나만 나가도 여론이 훨씬 누그러집니다.`)
              ]
            },
            {
              id: "q_fan_promo_cost",
              label: "팬 감사 프로모션 비용과 효과는?",
              replies: [
                turn(o, "답변", `약 2.5억 투자로 팬 사인회·티켓 할인 이벤트를 진행하면 팬심이 즉각 반등하고 장기 충성 팬층을 붙잡을 수 있습니다.`)
              ]
            }
          ],
          decisions: [
            {
              id: "fan_event_invest",
              label: "팬 감사 페스티벌 & 구장 서비스 확대",
              summary: "적극적인 팬 친화 투자로 민심과 구단 이미지를 즉시 끌어올립니다.",
              effectsLabel: "예산 -2.5억 · 팬심 +9 · 구단주 +2",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { budget: -25000, fanRatio: 9, ownerTrust: 2 }),
              reactions: [
                turn(o, "찬성", `팬들이 가장 반길 소식입니다. 이번 주말 홈경기부터 바로 적용하겠습니다.`),
                turn(c, "수용", `선수들 훈련 일정에 무리 없도록 동선만 잘 맞춰주십시오.`)
              ]
            },
            {
              id: "gm_townhall",
              label: "단장 직접 브리핑 — 구단 비전 투명 공개",
              summary: "비용 없이 단장이 직접 나서 팬과 미디어의 신뢰를 구합니다.",
              effectsLabel: "팬심 +5 · 구단주 +3 · 감독 +1",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { fanRatio: 5, ownerTrust: 3, managerTrust: 1 }),
              reactions: [
                turn(t, "찬성", `단장님이 직접 책임 있게 말씀해 주시니 프런트 전체의 무게감이 살아납니다.`)
              ]
            },
            {
              id: "baseball_only",
              label: "외부 소음 차단 — 오직 경기력에만 집중",
              summary: "행사 일정을 최소화하고 선수단이 야구에만 몰입하게 보호합니다.",
              effectsLabel: "1군 사기 +5 · 1군 피로 -4 · 감독 +4 · 팬심 -3",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { morale: 5, fatigue: -4, managerTrust: 4, fanRatio: -3 }),
              reactions: [
                turn(c, "찬성", `선수들이 경기 외적인 부담 없이 그라운드에만 집중할 수 있겠습니다.`),
                turn(o, "수용", `이기는 경기가 나오면 팬심도 자연스레 돌아올 겁니다.`)
              ]
            }
          ]
        };
      }
    },

    // 16. 프런트 중장기 철학·부서 협업 점검 (상시 가능)
    {
      id: "FRONT_OFFICE_ALIGNMENT",
      tag: "구단 철학",
      priority: () => 45,
      build: (m, heads) => {
        const k = headSpeaker(heads, "contracts");
        const s = headSpeaker(heads, "scouting");
        const f = headSpeaker(heads, "futures");
        return {
          id: "FRONT_OFFICE_ALIGNMENT",
          tag: "구단 철학",
          urgency: "NORMAL",
          title: `${m.teamName} 중장기 운영 철학 및 부서 협업 회의`,
          subtitle: "계약·스카우팅·육성 부서가 서로 다른 방향으로 뛰지 않도록 단장실의 핵심 우선순위를 맞춥니다.",
          participants: ["contracts", "scouting", "futures"],
          turns: [
            turn(k, "발제", `단장님, 각 부서가 열심히 뛰고 있지만 방향을 하나로 묶을 시점입니다. 지금 ${m.teamName}의 1순위 목표는 당장의 1군 전력 극대화라고 봅니다.`),
            turn(s, "반론", `단기 전력만 쫓으면 매 시즌 FA 시장에 끌려다닙니다. 스카우팅과 데이터 분석을 중심으로 3년 연속 가을야구를 갈 수 있는 지속 가능한 파이프라인을 깔아야 합니다.`),
            turn(f, "보충", `2군 육성 시스템과 1군 기용 철학이 맞물려야 유망주가 큽니다. 오늘 단장님이 확실한 기조를 정해주시면 전 부서가 그 기준에 맞춰 움직이겠습니다.`)
          ],
          questions: [
            {
              id: "q_align_strength",
              label: "현재 우리 구단의 가장 큰 강점과 약점은 무엇인가?",
              replies: [
                turn(s, "답변", `${m.topBatter.name}(OVR ${m.ovrOf(m.topBatter)})과 ${m.topPitcher.name}(OVR ${m.ovrOf(m.topPitcher)})이 중심을 잡아주는 게 강점이고, 부상·체력 저하 시 1.5군 백업 뎁스가 관건입니다.`)
              ]
            },
            {
              id: "q_align_owner",
              label: "구단주님의 기대치와 우리 방향이 맞물려 있나?",
              replies: [
                turn(k, "답변", `현재 구단주 신임도는 ${m.ownerTrust}입니다. 구단 비전을 명확히 세우고 일관성 있게 밀고 나가면 단기 기복이 있어도 신뢰를 지킬 수 있습니다.`)
              ]
            }
          ],
          decisions: [
            {
              id: "philosophy_win_now",
              label: "윈나우(Win-Now) 기조 확정 — 당장의 우승 최우선",
              summary: "모든 부서의 역량을 1군 즉전력 지원과 승수 확보에 집중시킵니다.",
              effectsLabel: "1군 사기 +5 · 감독 +4 · 팬심 +3 · 구단주 +1",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { morale: 5, managerTrust: 4, fanRatio: 3, ownerTrust: 1 }),
              reactions: [
                turn(k, "찬성", `명확합니다! 1군 전력 강화에 모든 협상 역량을 집중하겠습니다.`),
                turn(f, "수용", `2군에서도 당장 1군에 보탬이 될 즉전력 위주로 끌어올리겠습니다.`)
              ]
            },
            {
              id: "philosophy_dynasty",
              label: "왕조 파이프라인 기조 — 육성·스카우팅 장기 투자",
              summary: "지속 가능한 강팀을 목표로 유망주 성장과 데이터 기반 운영을 최우선합니다.",
              effectsLabel: `구단주 +4 · ${m.topProspect ? `${m.topProspect.name} 기량 +2` : "1군 사기 +2"} · 예산 -1.5억`,
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, {
                ownerTrust: 4,
                budget: -15000,
                prospectPlayer: m.topProspect,
                prospectBoost: m.topProspect ? 2 : 0,
                morale: m.topProspect ? 0 : 2
              }),
              reactions: [
                turn(s, "찬성", `3년 뒤 리그를 지배할 수 있는 탄탄한 스카우팅 보드를 만들겠습니다.`),
                turn(f, "찬성", `육성팀 전체가 큰 힘을 얻었습니다. 결과로 증명하겠습니다.`)
              ]
            },
            {
              id: "philosophy_balanced",
              label: "균형 성장 기조 — 성적·재정·육성 3축 조화",
              summary: "극단적 쏠림 없이 안정적인 프런트 협업 체계를 다집니다.",
              effectsLabel: "구단주 +2 · 감독 +2 · 팬심 +2 · 1군 사기 +2",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { ownerTrust: 2, managerTrust: 2, fanRatio: 2, morale: 2 }),
              reactions: [
                turn(k, "찬성", `세 부서가 서로 견제와 균형을 이루며 안정적으로 굴러갈 겁니다.`)
              ]
            }
          ]
        };
      }
    },

    // 17. 감독 거취·재신임·경질 검토 회의
    {
      id: "MANAGER_CONFIDENCE_REVIEW",
      tag: "감독 거취",
      priority: (m) => {
        const mgrTrust = Number(
          (m.team.managerConflictState && m.team.managerConflictState.managerTrust) ?? m.team.managerTrust ?? 75
        );
        if (mgrTrust <= 55 || (m.isRegularSeason && m.rank >= 7)) return 91;
        return 34;
      },
      build: (m, heads) => {
        const c = headSpeaker(heads, "coaching");
        const o = headSpeaker(heads, "ops");
        const k = headSpeaker(heads, "contracts");
        const mgrTrust = Number(
          (m.team.managerConflictState && m.team.managerConflictState.managerTrust) ?? m.team.managerTrust ?? 75
        );
        const mgrStyle = (m.team.coachingStaff && m.team.coachingStaff.manager && m.team.coachingStaff.manager.style) || "균형";
        return {
          id: "MANAGER_CONFIDENCE_REVIEW",
          tag: "감독 거취",
          urgency: mgrTrust <= 55 ? "HIGH" : "NORMAL",
          title: `${m.mgrName} 감독(${mgrStyle}) 거취 및 재신임 검토 회의`,
          subtitle: `현재 감독 신임도 ${mgrTrust}/100 · 구단 순위 ${m.rank}위(${m.w}승 ${m.l}패). 현장 수장 체제를 유지할지 교체 수순을 밟을지 논의합니다.`,
          participants: ["coaching", "ops", "contracts"],
          turns: [
            turn(c, "발제", `단장님, ${m.mgrName} 감독(${mgrStyle} 성향) 체제에 대한 프런트 공식 입장을 정리할 시점입니다. 현재 감독 신임도는 ${mgrTrust}입니다. 현장 리더십에 힘을 실어줄지, 아니면 강한 경고를 보낼지 결정해 주셔야 합니다.`),
            turn(o, "반론", `중도 경질은 잔여 연봉 위약금과 구단 이미지 타격이 큽니다. 팬심(${m.fanRatio})과 성적이 바닥을 친 상황이 아니라면, 먼저 코칭스태프 보강이나 공개 재신임으로 안정을 찾는 편이 비용 대비 낫습니다.`),
            turn(k, "보충", `반대로 프런트와 감독의 방향성이 계속 어긋난다면 조기 결단이 빠를수록 좋습니다. 우측 '코칭스태프·감독 교체실'에서 언제든 후임 후보군과 위약금을 확인하실 수 있습니다.`)
          ],
          questions: [
            {
              id: "q_mgr_players",
              label: "선수단은 현재 감독 리더십을 어떻게 받아들이고 있나?",
              replies: [
                turn(c, "답변", mgrTrust >= 65
                  ? `대체로 감독님 지시를 잘 따르고 있습니다. 단장님이 공개 재신임만 해주셔도 라커룸 결속력이 한층 단단해질 분위기입니다.`
                  : `연패와 기용 불만이 겹치며 일부 주축 선수들 사이에서 동요가 감지됩니다. 명확한 교통정리가 없으면 시즌 내내 잡음이 이어집니다.`)
              ]
            },
            {
              id: "q_mgr_replace_cost",
              label: "감독 교체를 검토하면 외부 여론과 구단주 반응은?",
              replies: [
                turn(o, "답변", `성적이 부진할 때의 결단은 팬들에게 '변화 의지'로 읽히지만, 잦은 경질은 구단주 신임도(${m.ownerTrust})와 차기 감독 영입 협상에 부담이 됩니다.`)
              ]
            }
          ],
          decisions: [
            {
              id: "mgr_full_backing",
              label: `${m.mgrName} 감독 공개 재신임 선언`,
              summary: "흔들리는 경질설을 일축하고 감독에게 확고한 현장 신임을 부여합니다.",
              effectsLabel: "감독 +10 · 1군 사기 +4 · 구단주 -1",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { managerTrust: 10, morale: 4, ownerTrust: -1 }),
              reactions: [
                turn(c, "찬성", `감독님께 즉시 단장님의 확고한 신임 의사를 전달하겠습니다. 현장이 크게 안정을 찾을 겁니다.`),
                turn(o, "찬성", `불필요한 위약금과 혼란 없이 시즌에 집중할 수 있게 됐습니다.`)
              ]
            },
            {
              id: "mgr_ultimatum",
              label: "조건부 최후통첩 — 성적·기용 개선 기한 부여",
              summary: "감독에게 명확한 성과 기준을 통보하고 프런트 통제력을 높입니다.",
              effectsLabel: "구단주 +4 · 팬심 +3 · 감독 -5",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { ownerTrust: 4, fanRatio: 3, managerTrust: -5 }),
              reactions: [
                turn(k, "찬성", `프런트의 기준이 분명해졌습니다. 다음 달 성적표를 보고 거취를 재판단하시죠.`),
                turn(c, "우려", `현장 긴장감이 높아지겠지만, 단장님 요구사항을 정확히 전달하겠습니다.`)
              ]
            },
            {
              id: "mgr_prepare_replace",
              label: "감독 교체 검토 착수 (후임 리스트업 지시)",
              summary: "현 체제 한계를 인정하고 차기 감독 선임 준비에 들어갑니다. (실제 경질·선임은 우측 '감독 교체실'에서 실행)",
              effectsLabel: "구단주 +3 · 팬심 +4 · 감독 -10 · 1군 사기 -2",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { ownerTrust: 3, fanRatio: 4, managerTrust: -10, morale: -2 }),
              reactions: [
                turn(k, "찬성", `즉시 차기 감독 후보군과 조건을 정리하겠습니다. 우측 교체실 버튼으로 바로 확인하실 수 있습니다.`),
                turn(c, "우려", `선수단에 동요가 번지지 않도록 보안에 신경 쓰겠습니다.`)
              ]
            }
          ]
        };
      }
    },

    // 18. 감독 기용 철학 vs 프런트 데이터 노선 충돌 회의
    {
      id: "MANAGER_STYLE_CLASH",
      tag: "감독·기용",
      priority: () => 36,
      build: (m, heads) => {
        const c = headSpeaker(heads, "coaching");
        const f = headSpeaker(heads, "futures");
        const t = headSpeaker(heads, "trade");
        const mgrStyle = (m.team.coachingStaff && m.team.coachingStaff.manager && m.team.coachingStaff.manager.style) || "균형";
        return {
          id: "MANAGER_STYLE_CLASH",
          tag: "감독·기용",
          urgency: "NORMAL",
          title: `${m.mgrName} 감독(${mgrStyle}) 기용 철학 · 프런트 권한 조율`,
          subtitle: "1군 라인업·승강 권한을 현장 감독에게 맡길지, 프런트 데이터 기조를 관철할지 합의합니다.",
          participants: ["coaching", "futures", "trade"],
          turns: [
            turn(c, "발제", `단장님, ${m.mgrName} 감독님이 최근 엔트리 승강과 주전 기용에 있어 현장의 자율권을 좀 더 보장해 달라고 요청해 왔습니다. 감독 스타일(${mgrStyle})이 살려면 현장 재량이 필요합니다.`),
            turn(f, "반론", `전부 현장에 맡기면 당장 1승에 급급해 젊은 선수들이 기회를 못 받습니다. 프런트가 육성·데이터 기준을 잡아줘야 구단 자산이 지켜집니다.`),
            turn(t, "중재", `우측 '전력 운영 권한'에서 승강·부상·선발을 항목별로 단장 직접/코치 위임으로 나눌 수 있습니다. 오늘은 큰 원칙부터 정하고 세부 권한을 맞추는 게 좋겠습니다.`)
          ],
          questions: [
            {
              id: "q_style_conflict",
              label: "감독이 프런트 개입에서 가장 불편해하는 부분은 뭔가?",
              replies: [
                turn(c, "답변", `경기 직전 라인업이나 불펜 운용에 대한 간섭을 가장 민감하게 봅니다. 큰 틀의 로스터 구성은 단장이 하되, 경기 운영은 믿어주길 원합니다.`)
              ]
            },
            {
              id: "q_style_data",
              label: "프런트 데이터 분석팀과 현장의 협업 수준은?",
              replies: [
                turn(f, "답변", `소액(1억)을 들여 주간 합동 전력분석 회의를 정례화하면, 감독과 프런트가 같은 숫자를 보면서 갈등을 크게 줄일 수 있습니다.`)
              ]
            }
          ],
          decisions: [
            {
              id: "grant_field_autonomy",
              label: "현장 자율권 존중 — 감독 기용 재량 확대",
              summary: "감독의 경기 운영 자율성을 인정하고 프런트 간섭을 최소화합니다.",
              effectsLabel: "감독 +8 · 1군 사기 +3 · 구단주 -1",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { managerTrust: 8, morale: 3, ownerTrust: -1 }),
              reactions: [
                turn(c, "찬성", `감독님이 크게 고무되실 겁니다. 성적으로 보답하도록 최선을 다하겠습니다.`),
                turn(f, "수용", `2군 유망주 리포트만 꾸준히 현장에 올려 소통을 이어가겠습니다.`)
              ]
            },
            {
              id: "enforce_front_data",
              label: "프런트 데이터·육성 기조 관철",
              summary: "구단의 장기 육성·데이터 원칙을 현장 기용의 최우선 기준으로 못 박습니다.",
              effectsLabel: `구단주 +5 · ${m.topProspect ? `${m.topProspect.name} 기량 +1` : "1군 사기 +1"} · 감독 -6`,
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, {
                ownerTrust: 5,
                managerTrust: -6,
                prospectPlayer: m.topProspect,
                prospectBoost: m.topProspect ? 1 : 0,
                morale: m.topProspect ? 0 : 1
              }),
              reactions: [
                turn(f, "찬성", `확실한 기준이 섰습니다. 데이터 기반 구단 운영을 정착시키겠습니다.`),
                turn(c, "우려", `감독님 반발이 없도록 중간에서 부드럽게 조율해 보겠습니다.`)
              ]
            },
            {
              id: "joint_analytics_sync",
              label: "주간 합동 전력분석 정례화 (현장-프런트 절충)",
              summary: "프런트와 코칭스태프가 매주 데이터를 공유하며 합의점을 찾습니다.",
              effectsLabel: "예산 -1.0억 · 감독 +3 · 구단주 +3 · 1군 사기 +2",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { budget: -10000, managerTrust: 3, ownerTrust: 3, morale: 2 }),
              reactions: [
                turn(t, "찬성", `현장과 프런트가 같은 그림을 그리면 트레이드와 콜업 효율도 배로 오릅니다.`),
                turn(c, "찬성", `감독님도 데이터 지원을 반기실 겁니다.`)
              ]
            }
          ]
        };
      }
    },

    // 19. 프런트 내부 파벌 충돌 (마찰 누적 시 자동 최상단 점화)
    {
      id: "FRONT_FACTION_CLASH",
      tag: "내부 파벌",
      priority: (m) => (m.hotFriction >= 65 ? 96 : m.hotFriction >= 45 ? 58 : 28),
      build: (m, heads) => {
        const hotKey = m.hotDept || "contracts";
        const rivalMap = {
          contracts: "futures",
          scouting: "ops",
          trade: "futures",
          futures: "contracts",
          ops: "trade",
          coaching: "futures"
        };
        const rivalKey = rivalMap[hotKey] || "ops";
        const medKey = DEPTS.find((d) => d !== hotKey && d !== rivalKey) || "ops";
        const hot = headSpeaker(heads, hotKey);
        const rival = headSpeaker(heads, rivalKey);
        const med = headSpeaker(heads, medKey);
        return {
          id: "FRONT_FACTION_CLASH",
          tag: "내부 파벌",
          urgency: m.hotFriction >= 65 ? "HIGH" : "NORMAL",
          title: `${hot.role} vs ${rival.role} — 프런트 내부 노선 충돌`,
          subtitle: `${hot.speaker}(마찰 ${m.hotFriction}) 측의 누적된 불만이 폭발하며 부서 간 협조가 삐걱거리고 있습니다.`,
          participants: [hotKey, rivalKey, medKey],
          turns: [
            turn(hot, "발제", `단장님, 솔직히 말씀드리겠습니다. 최근 회의마다 저희 부서 의견이 뒷전으로 밀리면서 팀 내 사기가 바닥입니다(마찰 ${m.hotFriction}). ${rival.role} 쪽에 치우친 운영을 바로잡아 주셔야 합니다.`),
            turn(rival, "반론", `그건 부서 이기주의입니다. 지금 구단 성적(${m.rank}위)과 예산(${fmtEokShort(m.budget)})을 보면 저희 노선이 현실적입니다. 단장님 판단을 흔드는 건 조직 기강 문제입니다.`),
            turn(med, "중재", `두 부서 갈등이 더 깊어지면 실무 보고와 트레이드·육성 공조가 모두 지연됩니다. 오늘 단장님이 명확한 중재안을 내셔야 합니다.`)
          ],
          questions: [
            {
              id: "q_faction_root",
              label: "구체적으로 어느 업무에서 협조가 막히고 있나?",
              replies: [
                turn(med, "답변", `주간 의사결정 자료 공유가 늦어지고, 서로 다른 기준의 리포트를 올리는 일이 반복되고 있습니다. 방치하면 외부 언론까지 새어 나갈 위험이 큽니다.`)
              ]
            },
            {
              id: "q_faction_cost",
              label: "양쪽 다 달래는 절충안은 비용이나 부담이 얼마나 드나?",
              replies: [
                turn(hot, "답변", `부서별 권한 경계를 다시 긋고 실무 지원 예산(1.5억)만 배정해 주시면, 저희도 불만을 접고 원팀으로 협조하겠습니다.`)
              ]
            }
          ],
          decisions: [
            {
              id: "faction_mediate",
              label: "권한 경계 재정비 · 부서 간 화해 중재안 채택",
              summary: "소규모 조정 예산을 투입해 양측 입장을 절충하고 전 부서 마찰을 낮춥니다.",
              effectsLabel: "예산 -1.5억 · 전 부서 마찰 -18 · 구단주 +2",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { budget: -15000, frictionAll: -18, ownerTrust: 2 }),
              reactions: [
                turn(hot, "찬성", `단장님이 저희 입장을 경청해 주셨으니 다시 호흡을 맞춰보겠습니다.`),
                turn(rival, "찬성", `명확한 경계가 생겼으니 불필요한 충돌은 줄어들 겁니다.`)
              ]
            },
            {
              id: "faction_back_hot",
              label: `${hot.role} 의견 수용 — 누적 불만 우선 해소`,
              summary: "불만이 쌓인 부서에 힘을 실어주되 반대편 부서의 반발을 감수합니다.",
              effectsLabel: `${(DEPT_META[hotKey] || {}).label} 마찰 -28 · ${(DEPT_META[rivalKey] || {}).label} 반발 · 1군 사기 +1`,
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { frictionDept: { dept: hotKey, delta: -28 }, morale: 1 }),
              reactions: [
                turn(hot, "찬성", `감사합니다 단장님. 즉시 팀을 추슬러 성과로 보답하겠습니다.`),
                turn(rival, "반발", `원칙을 흔드는 결정입니다. 이러면 저희 부서는 무슨 기준으로 일합니까?`)
              ]
            },
            {
              id: "faction_strict_order",
              label: "단장 중심 기강 확립 — 파벌 경고 및 강경 통제",
              summary: "내부 이견을 강하게 누르고 구단주에게 단호한 리더십을 보입니다.",
              effectsLabel: `구단주 +4 · ${(DEPT_META[hotKey] || {}).label} 반발`,
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { ownerTrust: 4 }),
              reactions: [
                turn(rival, "수용", `단장님 뜻대로 따르겠습니다.`),
                turn(hot, "반발", `소통 없이 누르기만 하면 결국 누군가는 짐을 쌀 수밖에 없습니다.`)
              ]
            }
          ]
        };
      }
    },

    // 20. 구단 내부 갈등 언론 유출 사태
    {
      id: "MEDIA_LEAK_SCANDAL",
      tag: "언론 유출",
      priority: (m) => {
        const leaks = (m.conflictSummary && m.conflictSummary.leakCount) || 0;
        if (leaks >= 1 || m.hotFriction >= 75 || m.streak <= -4) return 94;
        return 26;
      },
      build: (m, heads) => {
        const o = headSpeaker(heads, "ops");
        const c = headSpeaker(heads, "coaching");
        const k = headSpeaker(heads, "contracts");
        return {
          id: "MEDIA_LEAK_SCANDAL",
          tag: "언론 유출",
          urgency: m.hotFriction >= 75 || ((m.conflictSummary && m.conflictSummary.leakCount) || 0) >= 1 ? "HIGH" : "NORMAL",
          title: "프런트·현장 불화설 언론 보도 긴급 대책 회의",
          subtitle: `익명 구단 관계자발 기사로 팬심(${m.fanRatio})과 라커룸 분위기가 술렁이고 있습니다.`,
          participants: ["ops", "coaching", "contracts"],
          turns: [
            turn(o, "발제", `단장님, 오늘 아침 스포츠지에 '프런트와 현장 간 노선 갈등 심각'이라는 기사가 떴습니다. 내부 회의 내용이 그대로 새어 나갔고, 구단주실에서도 경위를 묻고 있습니다.`),
            turn(c, "우려", `선수단도 기사를 다 봤습니다. 라커룸에 동요가 번지기 전에 단장님이 직접 진화해 주셔야 합니다.`),
            turn(k, "반론", `지금 내부 색출에 나서면 프런트 팀장들 간 불신만 폭발합니다. 먼저 공식 입장으로 여론을 잠재우고 내부 결속부터 다져야 합니다.`)
          ],
          questions: [
            {
              id: "q_leak_source",
              label: "구단주실과 팬 여론의 현재 온도는 어느 정도인가?",
              replies: [
                turn(o, "답변", `구단주 신임도는 ${m.ownerTrust}, 팬심은 ${m.fanRatio}입니다. 대응이 늦어지면 다음 홈 경기 관중과 스폰서 분위기에도 즉각 악영향이 옵니다.`)
              ]
            },
            {
              id: "q_leak_locker",
              label: "감독과 선수단은 누구에게 화살을 돌리고 있나?",
              replies: [
                turn(c, "답변", `${m.mgrName} 감독님은 프런트 내부에서 본인 흔들기가 시작된 것 아니냐며 경계하고 있습니다.`)
              ]
            }
          ],
          decisions: [
            {
              id: "leak_transparent_brief",
              label: "단장·감독 공동 입장문 발표 및 원팀 선언",
              summary: "투명한 소통과 홍보 대응으로 여론·감독·프런트를 동시에 안정시킵니다.",
              effectsLabel: "예산 -1.0억 · 팬심 +5 · 감독 +5 · 전 부서 마찰 -12",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { budget: -10000, fanRatio: 5, managerTrust: 5, frictionAll: -12 }),
              reactions: [
                turn(c, "찬성", `감독님도 오해를 푸실 겁니다. 선수단 분위기도 금세 가라앉겠습니다.`),
                turn(o, "찬성", `여론 진화에 가장 깔끔한 해법입니다.`)
              ]
            },
            {
              id: "leak_internal_audit",
              label: "내부 보안 감사 착수 — 유출 경위 강경 조사",
              summary: "구단주에게 기강 확립 의지를 보이지만 프런트 내부 긴장도가 높아집니다.",
              effectsLabel: "구단주 +6 · 팬심 +2 · 전 부서 마찰 +8",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { ownerTrust: 6, fanRatio: 2, frictionAll: 8 }),
              reactions: [
                turn(o, "수용", `구단주실은 반기겠지만 프런트 분위기가 한동안 얼어붙을 겁니다.`),
                turn(k, "우려", `팀장들이 서로를 의심하게 될까 걱정입니다.`)
              ]
            },
            {
              id: "leak_no_comment",
              label: "무대응 원칙 — 성적으로 증명하자며 회의 종결",
              summary: "비용은 들지 않지만 당분간 여론과 현장 불신을 감수해야 합니다.",
              effectsLabel: "팬심 -3 · 감독 -3 · 1군 사기 -2",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { fanRatio: -3, managerTrust: -3, morale: -2 }),
              reactions: [
                turn(c, "우려", `선수들이 구단이 아무 대응도 안 한다고 느낄 수 있습니다.`)
              ]
            }
          ]
        };
      }
    },

    // 21. 부서 팀장 사임 압박 위기 회의
    {
      id: "DEPT_HEAD_RESIGN_THREAT",
      tag: "팀장 사임",
      priority: (m) => (m.hotFriction >= 80 ? 99 : m.hotFriction >= 68 ? 72 : 20),
      build: (m, heads) => {
        const hotKey = m.hotDept || "contracts";
        const hot = headSpeaker(heads, hotKey);
        const o = headSpeaker(heads, hotKey === "ops" ? "contracts" : "ops");
        const c = headSpeaker(heads, hotKey === "coaching" ? "futures" : "coaching");
        return {
          id: "DEPT_HEAD_RESIGN_THREAT",
          tag: "팀장 사임",
          urgency: m.hotFriction >= 80 ? "HIGH" : "NORMAL",
          title: `${hot.speaker}(${hot.role}) 사임 의사 표명 — 긴급 면담`,
          subtitle: `누적 마찰도 ${m.hotFriction}/100. 핵심 실무 책임자의 이탈을 막을지, 교체 수순을 밟을지 결정해야 합니다.`,
          participants: [hotKey, o.dept, c.dept],
          turns: [
            turn(hot, "발제", `단장님, 더는 제 소신대로 부서를 이끌기 어렵습니다(마찰 ${m.hotFriction}). 구단 운영 방향에 신뢰가 서지 않는다면 지금 자리에서 물러나는 게 맞다고 봅니다.`),
            turn(o, "우려", `시즌 도중 핵심 팀장이 사임하면 업무 공백은 물론이고 구단 내부 난맥상이 외부에 그대로 노출됩니다. 한 번은 붙잡으시는 게 낫습니다.`),
            turn(c, "보충", `반대로 마음이 떠난 책임자를 억지로 앉혀두면 매주 회의가 파행됩니다. 전폭적 권한 보장이 어렵다면 깔끔하게 교체를 준비해야 합니다.`)
          ],
          questions: [
            {
              id: "q_resign_cond",
              label: "잔류를 위해 구체적으로 원하는 조건이 무엇인가?",
              replies: [
                turn(hot, "답변", `부서 운영 자율권 존중과 실무 인력 지원(2억 규모)만 약속해 주시면, 사표를 접고 끝까지 책임지겠습니다.`)
              ]
            },
            {
              id: "q_resign_impact",
              label: "지금 사임이 현실화되면 구단주와 다른 부서 반응은?",
              replies: [
                turn(o, "답변", `구단주 신임도(${m.ownerTrust})에 즉각 타격이 오고, 남은 팀장들도 위축될 수 있습니다.`)
              ]
            }
          ],
          decisions: [
            {
              id: "resign_retain_package",
              label: `${hot.speaker} 팀장 설득 · 권한 및 실무 지원 약속`,
              summary: "소규모 지원 예산으로 핵심 팀장을 잔류시키고 마찰도를 대폭 낮춥니다.",
              effectsLabel: `예산 -2.0억 · ${(DEPT_META[hotKey] || {}).label} 마찰 -45 · 구단주 +2`,
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { budget: -20000, frictionDept: { dept: hotKey, delta: -45 }, ownerTrust: 2 }),
              reactions: [
                turn(hot, "찬성", `단장님의 진심을 확인했습니다. 사표는 없던 일로 하고 다시 뛰겠습니다.`),
                turn(o, "찬성", `조직 안정이 지켜졌습니다.`)
              ]
            },
            {
              id: "resign_accept_clean",
              label: "사임 수용 및 후임 인선 착수 (갈등 리셋)",
              summary: "마찰이 한계에 달한 책임자와 결별하고 해당 부서를 새 판으로 짭니다.",
              effectsLabel: `${(DEPT_META[hotKey] || {}).label} 해임/마찰 초기화 · 구단주 -3 · 팬심 -2`,
              apply: (ctx, team) => {
                const logs = applyMeetingDeltas(ctx, team, { ownerTrust: -3, fanRatio: -2, frictionDept: { dept: hotKey, delta: -65 } });
                if (team.frontOffice && team.frontOffice.heads && team.frontOffice.heads[hotKey]) {
                  team.frontOffice.heads[hotKey] = null;
                  logs.push(`${(DEPT_META[hotKey] || {}).label} 팀장 공석 전환`);
                }
                return logs;
              },
              reactions: [
                turn(o, "수용", `아쉽지만 새 책임자를 빠르게 선임해 공백을 최소화하겠습니다.`)
              ]
            },
            {
              id: "resign_deny_hold",
              label: "사표 반려 — 시즌 종료까지 현 체제 강행",
              summary: "당장의 공백은 막지만 불만의 불씨는 남습니다.",
              effectsLabel: `구단주 +1 · ${(DEPT_META[hotKey] || {}).label} 마찰 -10 · 1군 사기 -2`,
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { ownerTrust: 1, frictionDept: { dept: hotKey, delta: -10 }, morale: -2 }),
              reactions: [
                turn(hot, "우려", `시즌 끝까지는 자리를 지키겠지만, 근본적인 변화 없이는 쉽지 않을 겁니다.`)
              ]
            }
          ]
        };
      }
    },

    // 22. 구단주 긴급 성적·재정 압박 회의
    {
      id: "OWNER_EMERGENCY_PRESSURE",
      tag: "구단주 압박",
      priority: (m) => (m.ownerTrust <= 50 || m.budget < 150000 ? 92 : 30),
      build: (m, heads) => {
        const o = headSpeaker(heads, "ops");
        const k = headSpeaker(heads, "contracts");
        const c = headSpeaker(heads, "coaching");
        return {
          id: "OWNER_EMERGENCY_PRESSURE",
          tag: "구단주 압박",
          urgency: m.ownerTrust <= 50 || m.budget < 150000 ? "HIGH" : "NORMAL",
          title: "구단주실 긴급 소명 요구 — 성적·재정 동시 압박",
          subtitle: `구단주 신임도 ${m.ownerTrust}/100 · 가용 예산 ${fmtEokShort(m.budget)} · 순위 ${m.rank}위. 모기업의 인내심이 시험대에 올랐습니다.`,
          participants: ["ops", "contracts", "coaching"],
          turns: [
            turn(o, "발제", `단장님, 모기업 구단주실에서 긴급 보고서를 요구해 왔습니다. 현재 구단주 신임도가 ${m.ownerTrust}이고 가용 예산은 ${fmtEokShort(m.budget)}입니다. 성적 반등과 재정 건전화 중 확실한 카드를 내밀어야 합니다.`),
            turn(k, "반론", `당장 지출을 동결하면 재무표는 예뻐지겠지만 전력 보강이 막혀 순위가 더 떨어집니다. 모기업을 설득할 중기 로드맵으로 시간을 벌어야 합니다.`),
            turn(c, "보충", `현장에서도 구단주 압박이 내려오는 걸 느끼고 있습니다. 프런트가 방패막이가 되어주지 않으면 선수단과 감독까지 위축됩니다.`)
          ],
          questions: [
            {
              id: "q_owner_goal",
              label: "구단주가 지금 가장 민감하게 보는 지표는 성적인가, 예산인가?",
              replies: [
                turn(o, "답변", m.budget < 200000
                  ? `지금은 적자 우려가 커서 예산 통제 의지를 가장 먼저 봅니다. 긴축 시그널만 줘도 신임도가 크게 반등합니다.`
                  : `예산 여유는 있으니 결국 ${m.rank}위인 순위를 끌어올릴 승부수를 기대하고 계십니다.`)
              ]
            },
            {
              id: "q_owner_shield",
              label: "단장이 직접 책임을 지고 현장을 감싸면 어떤 반응이 나올까?",
              replies: [
                turn(c, "답변", `${m.mgrName} 감독님과 선수단의 충성도가 크게 오릅니다. 다만 성적이 뒤따르지 않으면 단장님 입지가 좁아집니다.`)
              ]
            }
          ],
          decisions: [
            {
              id: "owner_austerity_pledge",
              label: "재정 긴축 · 효율 운영안 보고 (구단주 신뢰 회복)",
              summary: "불필요한 운영비를 절감해 모기업의 신뢰를 즉각 회복합니다.",
              effectsLabel: "예산 +2.5억 · 구단주 +10 · 팬심 -3 · 감독 -2",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { budget: 25000, ownerTrust: 10, fanRatio: -3, managerTrust: -2 }),
              reactions: [
                turn(o, "찬성", `모기업 재무팀이 가장 반길 보고서입니다. 구단주 신임이 크게 오를 겁니다.`),
                turn(c, "우려", `현장 지원이 줄어들까 감독님이 걱정하시겠네요.`)
              ]
            },
            {
              id: "owner_win_now_pitch",
              label: "성적 반등 승부수 보고 — 현장 전폭 지원 요청",
              summary: "단기 성적 반등에 배수진을 치고 현장과 팬심을 끌어올립니다.",
              effectsLabel: "구단주 +4 · 감독 +6 · 팬심 +4 · 1군 사기 +3",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { ownerTrust: 4, managerTrust: 6, fanRatio: 4, morale: 3 }),
              reactions: [
                turn(c, "찬성", `현장에 엄청난 힘이 됩니다. 결과로 증명하겠습니다.`),
                turn(o, "우려", `약속한 성적이 안 나오면 다음 보고가 훨씬 매서워질 겁니다.`)
              ]
            },
            {
              id: "owner_shield_club",
              label: "단장 책임제 선언 — 현장·프런트 전면 방어",
              summary: "외부 압력을 단장이 온몸으로 막아내며 내부 결속을 극대화합니다.",
              effectsLabel: "전 부서 마찰 -15 · 감독 +5 · 1군 사기 +4 · 구단주 -4",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { frictionAll: -15, managerTrust: 5, morale: 4, ownerTrust: -4 }),
              reactions: [
                turn(k, "찬성", `단장님이 이렇게 막아주시니 프런트 전체가 하나로 뭉칠 겁니다.`),
                turn(c, "찬성", `선수단도 단장님을 전적으로 신뢰할 겁니다.`)
              ]
            }
          ]
        };
      }
    },

    // 23. 베테랑·라커룸 출전 불만 회의
    {
      id: "VETERAN_PLAYING_TIME_REVOLT",
      tag: "라커룸 갈등",
      priority: (m) => (m.avgMorale <= 68 || (m.unhappyVet && (Number(m.unhappyVet.morale) || 75) <= 60) ? 88 : 29),
      build: (m, heads) => {
        const c = headSpeaker(heads, "coaching");
        const f = headSpeaker(heads, "futures");
        const k = headSpeaker(heads, "contracts");
        const vet = m.unhappyVet;
        const vetLabel = vet ? `${vet.name}(${vet.age}세, 사기 ${Math.round(Number(vet.morale) || 75)})` : "고참 베테랑 그룹";
        return {
          id: "VETERAN_PLAYING_TIME_REVOLT",
          tag: "라커룸 갈등",
          urgency: m.avgMorale <= 68 ? "HIGH" : "NORMAL",
          title: `${vetLabel} 출전 불만 · 라커룸 신구 갈등 조율`,
          subtitle: `1군 평균 사기 ${m.avgMorale}. 고참 선수단의 입지 불안과 젊은 선수 기용 사이에 긴장이 감돌고 있습니다.`,
          participants: ["coaching", "futures", "contracts"],
          turns: [
            turn(c, "발제", `단장님, 라커룸 분위기가 심상치 않습니다. ${vetLabel}을 중심으로 고참 선수들이 출전 기회와 역할 축소에 공개적으로 불만을 드러내고 있습니다.`),
            turn(f, "반론", `그렇다고 기량이 올라오는 젊은 선수들 자리를 다시 뺏을 순 없습니다. 세대교체 과정에서 겪는 진통이니 원칙대로 실력 경쟁을 밀고 가야 합니다.`),
            turn(k, "중재", `고연봉 베테랑이 라커룸에서 등 돌리면 팀 전체 경기력이 흔들립니다. 역할 재정의나 면담으로 출구를 열어줘야 합니다.`)
          ],
          questions: [
            {
              id: "q_vet_influence",
              label: "해당 베테랑의 라커룸 영향력은 어느 정도인가?",
              replies: [
                turn(c, "답변", `후배들이 따르는 핵심 고참입니다. 단장님이 직접 면담해 명예와 역할을 보장해 주면 오히려 젊은 선수 멘토로 돌아설 수 있습니다.`)
              ]
            },
            {
              id: "q_vet_young",
              label: "젊은 선수들은 지금 상황을 어떻게 보고 있나?",
              replies: [
                turn(f, "답변", `성적과 관계없이 이름값으로 주전이 정해지면 2군과 젊은 백업들의 동기부여가 크게 꺾입니다.`)
              ]
            }
          ],
          decisions: [
            {
              id: "vet_respect_role",
              label: "베테랑 직접 면담 · 클럽하우스 리더 역할 공식 부여",
              summary: "고참의 자존심을 세워주고 라커룸 결속을 즉각 회복합니다.",
              effectsLabel: `${vet ? `${vet.name} 사기 +14 · ` : ""}1군 사기 +5 · 감독 +4`,
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { vetPlayer: vet, vetBoost: vet ? 14 : 0, morale: 5, managerTrust: 4 }),
              reactions: [
                turn(c, "찬성", `라커룸이 금세 안정을 찾을 겁니다. 고참들도 팀을 위해 헌신하겠다고 나설 겁니다.`),
                turn(f, "수용", `젊은 선수들 출전 기회만 완전히 막히지 않도록 잘 조율하겠습니다.`)
              ]
            },
            {
              id: "vet_meritocracy",
              label: "실력 우선 원칙 천명 — 경쟁 탈락 시 역할 축소",
              summary: "세대교체와 공정 경쟁 원칙을 못 박아 유망주 성장을 가속합니다.",
              effectsLabel: `${m.topProspect ? `${m.topProspect.name} 기량 +1 · ` : ""}구단주 +4 · 팬심 +2 · 베테랑 반발`,
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, {
                ownerTrust: 4,
                fanRatio: 2,
                prospectPlayer: m.topProspect,
                prospectBoost: m.topProspect ? 1 : 0,
                vetPlayer: vet,
                vetBoost: vet ? -10 : 0
              }),
              reactions: [
                turn(f, "찬성", `젊은 선수들에게 확실한 동기부여가 됩니다.`),
                turn(c, "우려", `고참 선수들의 반발을 수습하는 데 시간이 좀 걸리겠습니다.`)
              ]
            },
            {
              id: "vet_team_dinner",
              label: "선수단 합동 워크숍 · 신구 화합 프로그램 진행",
              summary: "소규모 예산으로 세대 간 벽을 허물고 팀 사기를 끌어올립니다.",
              effectsLabel: "예산 -0.8억 · 1군 사기 +6 · 감독 +2 · 전 부서 마찰 -6",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { budget: -8000, morale: 6, managerTrust: 2, frictionAll: -6 }),
              reactions: [
                turn(k, "찬성", `적은 비용으로 팀 전체 케미스트리를 살리는 좋은 선택입니다.`),
                turn(c, "찬성", `신구 선수들이 터놓고 얘기할 자리가 꼭 필요했습니다.`)
              ]
            }
          ]
        };
      }
    },

    // 24. 2군 유망주 적체 · 콜업 충돌 회의
    {
      id: "PROSPECT_LOGJAM_DISPUTE",
      tag: "콜업 충돌",
      priority: (m) => (m.topProspect && m.isRegularSeason ? 76 : 34),
      build: (m, heads) => {
        const f = headSpeaker(heads, "futures");
        const c = headSpeaker(heads, "coaching");
        const t = headSpeaker(heads, "trade");
        const pr = m.topProspect;
        const prLabel = pr ? `${pr.name}(${pr.age}세, OVR ${m.ovrOf(pr)})` : "2군 핵심 유망주";
        return {
          id: "PROSPECT_LOGJAM_DISPUTE",
          tag: "콜업 충돌",
          urgency: "NORMAL",
          title: `${prLabel} 콜업 시기 · 2군 유망주 적체 충돌`,
          subtitle: "육성팀은 즉각 1군 콜업을 요구하고, 현장은 수비·경험 부족을 이유로 반대하고 있습니다.",
          participants: ["futures", "coaching", "trade"],
          turns: [
            turn(f, "발제", `단장님, ${prLabel} 선수는 2군에서 더 배울 게 없습니다. 지금 올려서 1군 실전을 뛰게 해야 잠재력이 터집니다. 계속 2군에 썩히면 육성팀 존재 이유가 없습니다.`),
            turn(c, "반론", `${m.mgrName} 감독님 판단은 다릅니다. 지금 1군 순위 싸움(${m.rank}위) 중에 수비와 경험이 덜 여문 선수를 올리면 실책 하나로 경기 흐름이 무너집니다.`),
            turn(t, "보충", `1군에 자리가 없다면 중복 포지션 유망주나 백업을 트레이드 카드로 활용해 교통정리를 하는 방법도 있습니다.`)
          ],
          questions: [
            {
              id: "q_logjam_ready",
              label: "지금 1군에 올리면 바로 전력에 보탬이 될 수준인가?",
              replies: [
                turn(f, "답변", `초반 시행착오는 있겠지만 한 달만 기회를 주면 1군 평균 이상으로 올라올 재목입니다. 팬들의 기대감도 큽니다.`)
              ]
            },
            {
              id: "q_logjam_mgr",
              label: "감독 의사를 거스르고 콜업하면 현장 마찰이 어느 정도인가?",
              replies: [
                turn(c, "답변", `감독 기용권 침해로 받아들일 수 있어 감독 신임이 떨어질 수 있습니다. 반대로 육성팀 요청을 또 거절하면 육성부서 불만이 쌓입니다.`)
              ]
            }
          ],
          decisions: [
            {
              id: "logjam_callup_now",
              label: `${pr ? pr.name : "유망주"} 즉시 1군 콜업 강행`,
              summary: "육성팀 손을 들어주며 유망주에게 1군 무대를 열어줍니다.",
              effectsLabel: `${pr ? `${pr.name} 1군 콜업 · 기량 +1 · ` : ""}팬심 +4 · 감독 -4`,
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, {
                callupPlayer: pr,
                prospectPlayer: pr,
                prospectBoost: pr ? 1 : 0,
                fanRatio: 4,
                managerTrust: -4
              }),
              reactions: [
                turn(f, "찬성", `과감한 결단 감사합니다! 1군에서 분명 존재감을 보여줄 겁니다.`),
                turn(c, "우려", `현장 감독님과 기용 방안을 잘 조율해야겠습니다.`)
              ]
            },
            {
              id: "logjam_keep_2g",
              label: "현장 판단 존중 — 2군 집중 완성 후 콜업",
              summary: "감독의 현장 권한을 지키고 유망주는 2군에서 더 다듬습니다.",
              effectsLabel: "감독 +5 · 1군 사기 +2 · 육성팀 반발",
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, { managerTrust: 5, morale: 2 }),
              reactions: [
                turn(c, "찬성", `현장 안정성이 지켜졌습니다. 준비가 끝나는 대로 올리겠습니다.`),
                turn(f, "반발", `매번 '조금만 더' 하다 보면 유망주 성장 골든타임을 놓칩니다.`)
              ]
            },
            {
              id: "logjam_trade_clear",
              label: "중복 자원 트레이드 정리 + 육성 프로그램 보강",
              summary: "트레이드팀과 육성팀이 공조해 엔트리 숨통을 트는 절충안입니다.",
              effectsLabel: `예산 -0.8억 · ${pr ? `${pr.name} 기량 +1 · ` : ""}구단주 +3 · 감독 +2`,
              apply: (ctx, team) => applyMeetingDeltas(ctx, team, {
                budget: -8000,
                prospectPlayer: pr,
                prospectBoost: pr ? 1 : 0,
                ownerTrust: 3,
                managerTrust: 2
              }),
              reactions: [
                turn(t, "찬성", `즉시 타 구단 수요를 파악해 효율적인 로스터 정리를 추진하겠습니다.`),
                turn(f, "찬성", `출구 전략이 생기니 선수단 동기부여도 살아납니다.`)
              ]
            }
          ]
        };
      }
    }
  ];

  function getMeetingHistory(context, limit = 10) {
    const list = (context && Array.isArray(context.deptMeetingHistory) ? context.deptMeetingHistory : []).slice();
    return list.reverse().slice(0, limit);
  }

  // 쿨다운(21일)이 지난 뒤 다음 회의에서 같은 안건이 반복되지 않도록 63일(3회차) 동안 최근 안건으로 간주
  const SCENARIO_REPEAT_DAYS = MEETING_COOLDOWN_DAYS * 3;

  function isRecentlyHeld(context, scenarioId) {
    const hist = context && Array.isArray(context.deptMeetingHistory) ? context.deptMeetingHistory : [];
    const curMs = Date.parse((context && context.currentDate) || "");
    if (!Number.isFinite(curMs)) return false;
    return hist.some((h) => {
      if (!h || h.scenarioId !== scenarioId) return false;
      const dMs = Date.parse(h.date || "");
      return Number.isFinite(dMs) && Math.abs(curMs - dMs) < SCENARIO_REPEAT_DAYS * 86400000;
    });
  }

  function getAvailableMeetings(context) {
    const team = context && typeof context.getUserTeam === "function" ? context.getUserTeam() : null;
    if (!team) return [];
    const mctx = extractMeetingContext(context, team);
    const heads = getHeads(team);
    const hist = Array.isArray(context.deptMeetingHistory) ? context.deptMeetingHistory : [];
    const lastScenarioId = hist.length ? hist[hist.length - 1].scenarioId : null;
    const scored = MEETING_SCENARIOS
      .map((sc) => {
        const base = sc.priority(mctx);
        if (base <= 0) return null;
        const recent = isRecentlyHeld(context, sc.id);
        const isLast = sc.id === lastScenarioId;
        const tie = seededRoll(`${context.currentDate || ""}:${team.id}:${sc.id}`) % 7;
        return { sc, score: base - (recent ? 60 : 0) - (isLast ? 30 : 0) + tie, recent };
      })
      .filter(Boolean)
      .sort((a, b) => b.score - a.score);
    return scored.map(({ sc, recent }) => {
      const built = sc.build(mctx, heads);
      return {
        id: built.id,
        tag: built.tag,
        title: built.title,
        subtitle: built.subtitle,
        urgency: built.urgency,
        recent,
        participants: built.participants
      };
    });
  }

  function createMeetingSession(context, scenarioId) {
    const team = context && typeof context.getUserTeam === "function" ? context.getUserTeam() : null;
    if (!team) return null;
    const mctx = extractMeetingContext(context, team);
    const heads = getHeads(team);
    let sc = scenarioId ? MEETING_SCENARIOS.find((x) => x.id === scenarioId) : null;
    if (!sc) {
      const avail = getAvailableMeetings(context);
      sc = avail.length ? MEETING_SCENARIOS.find((x) => x.id === avail[0].id) : MEETING_SCENARIOS[MEETING_SCENARIOS.length - 1];
    }
    if (!sc) return null;
    const session = sc.build(mctx, heads);
    session.meta = {
      date: mctx.dateStr,
      teamName: mctx.teamName,
      gmName: mctx.gmName,
      rank: mctx.rank,
      w: mctx.w,
      l: mctx.l,
      d: mctx.d,
      budgetText: fmtEokShort(mctx.budget),
      phaseLabel: mctx.phaseLabel
    };
    return session;
  }

  function resolveMeetingDecision(context, scenarioId, decisionId) {
    const team = context && typeof context.getUserTeam === "function" ? context.getUserTeam() : null;
    if (!team) return { ok: false, reason: "구단 정보를 찾을 수 없습니다." };
    const cd = getMeetingCooldown(context);
    if (!cd.canConvene) {
      return { ok: false, reason: `전략회의는 주 1회(7일 간격)만 소집할 수 있습니다. (${cd.daysLeft}일 후 가능)` };
    }
    const session = createMeetingSession(context, scenarioId);
    if (!session) return { ok: false, reason: "회의 안건을 찾을 수 없습니다." };
    const dec = (session.decisions || []).find((d) => d.id === decisionId);
    if (!dec) return { ok: false, reason: "선택한 의결안을 찾을 수 없습니다." };

    const effectsApplied = typeof dec.apply === "function" ? dec.apply(context, team) : [];
    const conflictLogs = applyReactionFriction(context, team, session.id, dec.reactions || []);
    const allEffects = effectsApplied.concat(conflictLogs);
    const entry = {
      date: context.currentDate || null,
      year: Number(context.currentYear) || null,
      scenarioId: session.id,
      tag: session.tag,
      title: session.title,
      decisionId: dec.id,
      decisionLabel: dec.label,
      effects: allEffects
    };
    if (!Array.isArray(context.deptMeetingHistory)) context.deptMeetingHistory = [];
    context.deptMeetingHistory.push(entry);
    if (context.deptMeetingHistory.length > MEETING_HISTORY_CAP) {
      context.deptMeetingHistory = context.deptMeetingHistory.slice(-MEETING_HISTORY_CAP);
    }

    // 오늘의 보고서에도 1줄 회의록 반영
    if (!Array.isArray(context.deptReports)) context.deptReports = [];
    context.deptReports.push({
      date: context.currentDate || null,
      year: Number(context.currentYear) || null,
      week: Number(context.currentWeek) || null,
      dept: "meeting",
      label: `전략회의 · ${session.tag}`,
      head: `${(context.gmProfile && context.gmProfile.name) || "단장"} 주재`,
      handled: 1,
      exceptions: 0,
      lines: [
        `안건: ${session.title}`,
        `의결: ${dec.label}${allEffects.length ? ` (${allEffects.join(" · ")})` : ""}`
      ]
    });
    if (context.deptReports.length > REPORT_CAP) {
      context.deptReports = context.deptReports.slice(-REPORT_CAP);
    }

    return {
      ok: true,
      title: session.title,
      decisionLabel: dec.label,
      effectsApplied: allEffects,
      reactions: dec.reactions || []
    };
  }

  /* ── 부서장 개별 1:1 면담 (부서별 14일 쿨다운 · 전략회의 쿨다운과 독립) ── */
  const ONE_ON_ONE_COOLDOWN_DAYS = 14;

  function getOneOnOneCooldown(context, dept) {
    const team = context && typeof context.getUserTeam === "function" ? context.getUserTeam() : null;
    if (!team || !DEPTS.includes(dept)) return { canMeet: false, daysLeft: ONE_ON_ONE_COOLDOWN_DAYS, lastDate: null };
    const map = team._deptOneOnOneLastDate || {};
    const lastDate = map[dept] || null;
    if (!lastDate || !context.currentDate) return { canMeet: true, daysLeft: 0, lastDate };
    const elapsed = Math.round((Date.parse(context.currentDate) - Date.parse(lastDate)) / 86400000);
    if (!Number.isFinite(elapsed) || elapsed >= ONE_ON_ONE_COOLDOWN_DAYS) return { canMeet: true, daysLeft: 0, lastDate };
    return { canMeet: false, daysLeft: Math.max(1, ONE_ON_ONE_COOLDOWN_DAYS - elapsed), lastDate };
  }

  function createOneOnOneSession(context, dept) {
    const team = context && typeof context.getUserTeam === "function" ? context.getUserTeam() : null;
    if (!team || !DEPTS.includes(dept)) return null;
    const heads = getHeads(team);
    const head = heads[dept];
    if (!head) return null;
    const meta = DEPT_META[dept];
    const arch = (meta.archetypes || []).find((a) => a.key === head.archetype) || { label: head.archetype, desc: "" };
    const policy = getDelegationPolicy(context, dept);
    const cState = ensureConflictState(team);
    const deptConflict = (cState.byDept && cState.byDept[dept]) || { friction: 18, overruledCount: 0 };
    const friction = Number(deptConflict.friction) || 0;
    const overruled = Number(deptConflict.overruledCount) || 0;
    const liveRow = (getDeptReport(context) || []).find((r) => r.dept === dept) || {};
    const recentReps = (getDeptReports(context, 30) || []).filter((r) => r.dept === dept).slice(0, 2);
    const handledTotal = (head.stats && head.stats.handled) || 0;
    const exTotal = (head.stats && head.stats.exceptions) || 0;
    const sp = { dept, speaker: head.name, role: `${meta.label} 팀장` };
    const gmName = (context.gmProfile && context.gmProfile.name) || "단장";

    const moodIntro =
      friction >= 70
        ? `단장님, 솔직히 요즘 부서 내부 분위기가 상당히 무겁습니다(마찰도 ${friction}). 오늘 허심탄회하게 방향을 맞추고 싶습니다.`
        : friction >= 45
          ? `단장님, 바쁘신데 자리 마련해 주셔서 감사합니다. 최근 업무 조율 과정에서 몇 가지 짚고 싶은 부분이 있습니다(마찰도 ${friction}).`
          : `단장님, 호출해 주셔서 감사합니다. ${meta.label} 파트는 현재 안정적으로 돌아가고 있습니다.`;

    const statusLine = `지금까지 누적 ${handledTotal}건 처리(예외 ${exTotal}건), 업무 방식은 '${policy === "AUTO" ? "위임(자동 처리)" : "승인(보고 후 대기)"}' 기준입니다.${
      liveRow.note ? ` 현재 핵심 현안은 "${liveRow.note}" 쪽입니다.` : ""
    }${liveRow.quality ? ` (${liveRow.quality})` : ""}`;

    const recentText = recentReps.length
      ? recentReps.map((r) => `[${r.date || "최근"}] ${(r.lines || []).join(" · ")}`).join(" / ")
      : "아직 누적된 정기 보고는 없으며, 다가오는 주간 업무를 준비 중입니다.";

    const supportAdvice = {
      contracts: "핵심 주력 재계약·FA 협상 시 상한선만 미리 잡아주시면 제가 조건을 깎아오겠습니다.",
      scouting: "드래프트·외국인 스카우팅 리포트를 신뢰하고 실사 예산을 꾸준히 유지해 주시면 발굴 정확도가 올라갑니다.",
      trade: "트레이드 데드라인 전 매물 기준(즉시전력 vs 유망주)만 명확히 정해주시면 상대 단장들과 빠르게 타진하겠습니다.",
      futures: "2군 유망주 맞춤훈련과 콜업 시기를 현장과 미리 조율해 주시면 육성 효율이 크게 오릅니다.",
      ops: "개막 전 스폰서·티켓·마케팅 일정을 선제 확정해 주시면 구단 수익과 팬심이 안정적으로 뒷받침됩니다.",
      coaching: "감독님과 프런트 사이의 보강 요청·출전 기조 이견만 단장님께서 중간에서 조율해 주시면 현장이 흔들리지 않습니다."
    };

    return {
      id: `ONE_ON_ONE_${dept}`,
      isOneOnOne: true,
      dept,
      tag: "1:1 면담",
      title: `${meta.label} 팀장 ${head.name} 1:1 면담`,
      subtitle: `${arch.label} · ${meta.skillLabel} ${head.skill} · 마찰도 ${friction}/100 (${conflictLevelOf(friction)})`,
      participants: [dept],
      turns: [
        turn(sp, "보고", moodIntro),
        turn(sp, "현황", `${statusLine} 최근 업무 기록: ${recentText}`)
      ],
      questions: [
        {
          id: "q_workload",
          label: "요즘 부서에서 가장 신경 쓰고 있는 현안과 애로사항이 뭔가?",
          replies: [
            turn(
              sp,
              "답변",
              liveRow.exceptions > 0
                ? `현재 단장님 판단이 필요한 예외 안건이 ${liveRow.exceptions}건 대기 중입니다. ${(liveRow.escalations || []).map((e) => e.reason).filter(Boolean).join(", ") || "중요 의사결정"} 건을 우선 정리해 주시면 부서 업무가 풀립니다.`
                : liveRow.note
                  ? `가장 신경 쓰는 건 "${liveRow.note}"입니다. 큰 돌발 변수는 없지만 선제적으로 챙기고 있습니다.`
                  : `현재 밀린 예외 안건은 없습니다. ${meta.label} 파트 일상 업무는 계획대로 진행되고 있습니다.`
            )
          ]
        },
        {
          id: "q_policy",
          label: "지금 위임 방식과 내 지시 스타일에 불편한 점은 없나?",
          replies: [
            turn(
              sp,
              friction >= 45 ? "우려" : "답변",
              policy === "APPROVE"
                ? `현재 '승인(보고만)' 방식이라 작은 안건도 단장님 결재를 기다려야 해 속도가 다소 느립니다.${overruled > 0 ? ` 그동안 제 의견이 ${overruled}차례 기각돼 팀원들도 눈치를 보는 편입니다.` : ""}`
                : `자동 위임으로 재량을 주셔서 업무 속도는 빠릅니다.${overruled > 0 ? ` 다만 과거 ${overruled}차례 방향이 엇갈렸던 만큼 큰 결정 전에는 사전 공유를 더 자주 드리겠습니다.` : " 현재 호흡에 만족합니다."}`
            )
          ]
        },
        {
          id: "q_support",
          label: "성과를 더 끌어올리려면 단장인 내가 무엇을 지원하면 좋겠나?",
          replies: [
            turn(sp, "제안", `${arch.desc ? `제 성향(${arch.label})을 살려 ` : ""}${supportAdvice[dept] || "명확한 목표만 공유해 주시면 최선을 다하겠습니다."}`)
          ]
        }
      ],
      decisions: [
        {
          id: "encourage_delegate",
          label: "격려 · 재량 신뢰 (자동 위임 강화)",
          summary: "팀장의 전문성을 신뢰하고 권한을 실어주어 부서 마찰을 크게 낮춥니다.",
          effectsLabel: `${meta.label} 마찰 -12 · 1군 사기 +1 · 위임(자동 처리) 설정`,
          apply: (ctx, tm) => {
            adjustDeptFriction(tm, dept, -12, false);
            setDelegationPolicy(ctx, dept, "AUTO");
            const out = applyMeetingDeltas(ctx, tm, { morale: 1 });
            return [`${meta.label} 마찰 -12`, "정책: 자동 위임"].concat(out);
          },
          reactions: [turn(sp, "찬성", "믿고 맡겨주셔서 감사합니다. 단장님 기대에 부응하도록 확실히 챙기겠습니다.")]
        },
        {
          id: "align_focus",
          label: "업무 기조 조율 · 핵심 과제 집중 지시",
          summary: "구단 목표와 부서 실행 방향을 맞추고 팀장의 집중 역량을 끌어올립니다(역량 향상은 시즌당 1회).",
          effectsLabel:
            head._oneOnOneSkillYear !== (context.currentYear || 2027)
              ? `${meta.label} 마찰 -8 · ${meta.skillLabel} +1 (시즌 1회)`
              : `${meta.label} 마찰 -8 · 업무 방향 정렬`,
          apply: (ctx, tm) => {
            const yr = ctx.currentYear || 2027;
            adjustDeptFriction(tm, dept, -8, false);
            const eff = [`${meta.label} 마찰 -8`];
            if (head._oneOnOneSkillYear !== yr) {
              head.skill = clamp((Number(head.skill) || 60) + 1, 1, 95);
              head._oneOnOneSkillYear = yr;
              eff.push(`${meta.skillLabel} +1 (${head.skill})`);
            }
            return eff;
          },
          reactions: [turn(sp, "찬성", "방향이 훨씬 명확해졌습니다. 핵심 과제부터 우선순위를 다시 잡겠습니다.")]
        },
        {
          id: "strict_review",
          label: "성과 점검 · 보고 체계 강화 (승인 모드 전환)",
          summary: "세부 보고를 요구하고 기강을 잡아 역량을 끌어올리되(시즌당 1회), 부서 마찰이 소폭 증가합니다.",
          effectsLabel:
            head._oneOnOneSkillYear !== (context.currentYear || 2027)
              ? `${meta.skillLabel} +2 (시즌 1회) · 승인(보고만) 전환 · ${meta.label} 마찰 +8`
              : `승인(보고만) 전환 · ${meta.label} 마찰 +8`,
          apply: (ctx, tm) => {
            const yr = ctx.currentYear || 2027;
            adjustDeptFriction(tm, dept, 8, false);
            setDelegationPolicy(ctx, dept, "APPROVE");
            const eff = ["정책: 승인(보고만)", `${meta.label} 마찰 +8`];
            if (head._oneOnOneSkillYear !== yr) {
              head.skill = clamp((Number(head.skill) || 60) + 2, 1, 95);
              head._oneOnOneSkillYear = yr;
              eff.unshift(`${meta.skillLabel} +2 (${head.skill})`);
            }
            return eff;
          },
          reactions: [turn(sp, "수용", "알겠습니다. 당분간 모든 주요 사안을 단장님께 직접 보고하고 승인받겠습니다.")]
        }
      ],
      meta: {
        teamName: team.name,
        gmName,
        date: context.currentDate || "",
        budgetText: fmtEokShort(team.budget || 0)
      }
    };
  }

  function resolveOneOnOneDecision(context, dept, decisionId) {
    const team = context && typeof context.getUserTeam === "function" ? context.getUserTeam() : null;
    if (!team || !DEPTS.includes(dept)) return { ok: false, reason: "부서 정보를 찾을 수 없습니다." };
    const cd = getOneOnOneCooldown(context, dept);
    if (!cd.canMeet) {
      return { ok: false, reason: `이 팀장과의 1:1 면담은 14일 간격으로 가능합니다. (${cd.daysLeft}일 후 가능)` };
    }
    const session = createOneOnOneSession(context, dept);
    if (!session) return { ok: false, reason: "임명된 팀장이 없습니다." };
    const dec = (session.decisions || []).find((d) => d.id === decisionId);
    if (!dec) return { ok: false, reason: "선택한 면담 지시를 찾을 수 없습니다." };

    const effectsApplied = typeof dec.apply === "function" ? dec.apply(context, team) : [];
    if (!team._deptOneOnOneLastDate || typeof team._deptOneOnOneLastDate !== "object") {
      team._deptOneOnOneLastDate = {};
    }
    team._deptOneOnOneLastDate[dept] = context.currentDate || "";

    const meta = DEPT_META[dept];
    const head = getHeads(team)[dept];
    if (!Array.isArray(context.deptReports)) context.deptReports = [];
    context.deptReports.push({
      date: context.currentDate || null,
      year: Number(context.currentYear) || null,
      week: Number(context.currentWeek) || null,
      dept,
      label: `${meta.label} · 1:1 면담`,
      head: head ? head.name : meta.label,
      handled: 1,
      exceptions: 0,
      lines: [`1:1 면담 완료: ${dec.label}${effectsApplied.length ? ` (${effectsApplied.join(" · ")})` : ""}`]
    });
    if (context.deptReports.length > REPORT_CAP) {
      context.deptReports = context.deptReports.slice(-REPORT_CAP);
    }

    return {
      ok: true,
      isOneOnOne: true,
      dept,
      title: session.title,
      decisionLabel: dec.label,
      effectsApplied,
      reactions: dec.reactions || []
    };
  }

  /* ── 선수 개별 1:1 면담 (라커룸 소통 · 선수당 21일 독립 쿨다운) ── */
  const PLAYER_ONE_ON_ONE_COOLDOWN_DAYS = 21;

  function findOwnPlayer(team, playerId) {
    if (!team || !playerId) return null;
    const pool = [
      ...(team.roster1G || []),
      ...(team.roster2G || []),
      ...(team.rosterDev || []),
      ...(team.foreignRehabList || [])
    ];
    return pool.find((p) => p && p.id === playerId) || null;
  }

  function getPlayerOneOnOneCooldown(context, playerId) {
    const team = context && typeof context.getUserTeam === "function" ? context.getUserTeam() : null;
    const p = findOwnPlayer(team, playerId);
    if (!p) return { canMeet: false, daysLeft: PLAYER_ONE_ON_ONE_COOLDOWN_DAYS, lastDate: null };
    const lastDate = p._lastGmOneOnOneDate || null;
    if (!lastDate || !context.currentDate) return { canMeet: true, daysLeft: 0, lastDate };
    const elapsed = Math.round((Date.parse(context.currentDate) - Date.parse(lastDate)) / 86400000);
    if (!Number.isFinite(elapsed) || elapsed >= PLAYER_ONE_ON_ONE_COOLDOWN_DAYS) return { canMeet: true, daysLeft: 0, lastDate };
    return { canMeet: false, daysLeft: Math.max(1, PLAYER_ONE_ON_ONE_COOLDOWN_DAYS - elapsed), lastDate };
  }

  function createPlayerOneOnOneSession(context, playerId) {
    const team = context && typeof context.getUserTeam === "function" ? context.getUserTeam() : null;
    const p = findOwnPlayer(team, playerId);
    if (!team || !p) return null;

    const morale = Math.round(Number(p.morale ?? 75));
    const fatigue = Math.round(Number(p.fatigue) || 0);
    const condPct = Math.round((Number(p.cond ?? 1) || 1) * 100);
    const ovr = typeof p.getTrueOvr === "function" ? p.getTrueOvr() : Number(p.ovr) || 70;
    const isDomestic = !p.nationality || p.nationality === "KOR";
    const reqFa = p.origin === "UNIV" ? 7 : 8;
    const toFa = Math.max(0, reqFa - (Number(p.faYears) || 0));
    const isCaptain = team.captainId === p.id;
    const hasInjury = Boolean(p.injury && (p.injury.active || (p.injury.daysLeft || 0) > 0));
    const roleLabel = `${p.pos || "선수"} · ${p.status === "1GUN" ? "1군" : p.status === "2GUN" ? "2군" : "육성"}`;
    const sp = { dept: "player", speaker: p.name, role: roleLabel };
    const gmName = (context.gmProfile && context.gmProfile.name) || "단장";

    const intro = p.tradeDemand
      ? `단장님, 솔직히 말씀드리겠습니다. 지금 상황에서는 제 역할을 찾기 어렵습니다. 트레이드든 기용 보장든 확실한 답을 듣고 싶습니다.`
      : morale <= 45
        ? `단장님, 부르셨습니까. 요즘 솔직히 야구가 잘 풀리지 않아 마음고생이 큽니다(사기 ${morale}).`
        : hasInjury
          ? `단장님, 부상으로 팀에 보탬이 되지 못해 죄송합니다. 하루빨리 완벽한 몸 상태로 돌아가고 싶습니다.`
          : isDomestic && toFa <= 1 && ovr >= 74
            ? `단장님, 자리 마련해 주셔서 감사합니다. 이제 FA 자격이 눈앞이라 저도 미래를 진지하게 고민하고 있습니다.`
            : p.status !== "1GUN" && (p.age || 25) <= 24
              ? `단장님, 불러주셔서 영광입니다! 2군에서 매일 이를 악물고 준비하고 있습니다. 1군 기회를 꼭 잡고 싶습니다.`
              : isCaptain
                ? `단장님, 주장으로서 선수단 분위기 잘 다잡고 있습니다. 오늘 편하게 말씀 나누시죠.`
                : `단장님, 호출해 주셔서 감사합니다. 시즌 준비와 경기력 끌어올리는 데 집중하고 있습니다.`;

    const statusBrief = `현재 OVR ${ovr} · 사기 ${morale}/100 · 컨디션 ${condPct}% · 피로도 ${fatigue}${
      hasInjury ? ` · 부상 재활 중(${p.injury.daysLeft || "치료"}일)` : ""
    }${isDomestic ? ` · FA까지 ${toFa === 0 ? "자격 충족" : `${toFa}시즌`}` : " · 외국인/아시아쿼터"}.`;

    const yr = context.currentYear || 2027;
    const canBoostTrust = p._oneOnOneTrustYear !== yr;
    const mgrBoostCapOk = (team._playerOneOnOneMgrBoostCountYear === yr ? team._playerOneOnOneMgrBoostCount || 0 : 0) < 3;

    return {
      id: `PLAYER_ONE_ON_ONE_${p.id}`,
      isOneOnOne: true,
      isPlayerOneOnOne: true,
      playerId: p.id,
      playerName: p.name,
      playerRole: roleLabel,
      tag: "선수 1:1 면담",
      title: `${p.name}(${p.pos}·${p.age}세) 단장실 1:1 면담`,
      subtitle: statusBrief,
      participants: ["player"],
      turns: [turn(sp, morale <= 45 || p.tradeDemand ? "우려" : "인사", intro)],
      questions: [
        {
          id: "pq_body",
          label: "요즘 몸 상태와 경기 감각, 라커룸 분위기는 어떤가?",
          replies: [
            turn(
              sp,
              fatigue >= 65 || hasInjury ? "우려" : "답변",
              hasInjury
                ? `재활은 계획대로 가고 있습니다만 무리하면 재발할까 걱정입니다. 구단 메디컬 일정에 맞춰 복귀하고 싶습니다.`
                : fatigue >= 65
                  ? `솔직히 피로가 꽤 쌓였습니다(피로도 ${fatigue}). 하루이틀 숨 고를 틈이 있으면 훨씬 나은 공/스윙이 나올 것 같습니다.`
                  : `몸 상태는 나쁘지 않습니다(컨디션 ${condPct}%). 동료들과 호흡도 잘 맞고 있습니다.`
            )
          ]
        },
        {
          id: "pq_future",
          label: "앞으로의 역할이나 계약(FA)에 대해 솔직하게 바라는 점이 있나?",
          replies: [
            turn(
              sp,
              "답변",
              isDomestic && toFa <= 1
                ? `저도 이 팀에서 팬들 사랑받으며 오래 뛰고 싶습니다. 구단이 제 가치를 인정해 준다면 다년계약이나 잔류를 최우선으로 생각하겠습니다.`
                : p.status !== "1GUN"
                  ? `단장님께서 저를 믿고 1군 콜업 기회만 한 번 주신다면 확실히 증명해 보이겠습니다.`
                  : `지금 맡은 보직에서 끝까지 팀 승리에 기여하고 싶습니다. 프런트에서 믿어주시면 흔들리지 않겠습니다.`
            )
          ]
        },
        {
          id: "pq_club",
          label: "현장 코칭스태프나 구단 지원에서 아쉬운 점이 있으면 말해 보게.",
          replies: [
            turn(
              sp,
              morale <= 50 ? "우려" : "답변",
              morale <= 50
                ? `출전 기조나 역할이 자주 흔들릴 때 선수들이 가장 불안해합니다. 방향만 명확히 잡아주시면 좋겠습니다.`
                : `트레이닝과 전력분석 지원에 만족합니다. 단장님께서 직접 불러 얘기 들어주신 것만으로도 큰 힘이 됩니다.`
            )
          ]
        }
      ],
      decisions: [
        {
          id: "trust_role",
          label: "신뢰 표명 · 핵심 역할 약속",
          summary: "구단의 신뢰를 직접 전하고 선수 사기를 크게 끌어올립니다. (트레이드 요구 완화 · FA 잔류 호감도 확보)",
          effectsLabel: `${p.name} 사기 +10${p.tradeDemand ? " · 트레이드 불만 진정" : ""}${isDomestic && toFa <= 1 ? " · FA 잔류 호감" : ""}${canBoostTrust ? " · 선수단 신뢰 +1" : ""}`,
          apply: (ctx, tm) => {
            p.morale = clamp((Number(p.morale ?? 75)) + 10, 0, 100);
            const eff = [`${p.name} 사기 +10 (${Math.round(p.morale)})`];
            if (p.tradeDemand && p.morale >= 55) {
              p.tradeDemand = false;
              eff.push("트레이드 요구 철회");
            }
            if (isDomestic && toFa <= 1) {
              p._faLoyaltyBonus = true;
              eff.push("FA 잔류 호감 확보");
            }
            if (canBoostTrust) {
              const ext = gm().Extensions;
              if (ext && typeof ext.ensureRealisticGMState === "function") {
                const rgm = ext.ensureRealisticGMState(tm);
                rgm.clubTrustScore = clamp((rgm.clubTrustScore || 75) + 1, 0, 100);
              }
              p._oneOnOneTrustYear = yr;
              eff.push("선수단 신뢰 +1");
            }
            return eff;
          },
          reactions: [turn(sp, "찬성", "단장님께서 직접 믿어주시니 마음이 확 놓입니다. 그라운드에서 결과로 보답하겠습니다!")]
        },
        {
          id: "mental_rest",
          label: "컨디션 케어 · 멘탈 재정비 지원",
          summary: "피로도를 낮추고 컨디션·회복 속도를 챙겨 부상 위험을 줄입니다.",
          effectsLabel: `${p.name} 피로 -18 · 체력 +10 · 사기 +6${hasInjury && (p.injury.daysLeft || 0) > 1 ? " · 재활 -1일" : ""}`,
          apply: () => {
            p.fatigue = clamp((Number(p.fatigue) || 0) - 18, 0, 100);
            p.stamina = clamp((Number(p.stamina ?? 80)) + 10, 0, 100);
            p.morale = clamp((Number(p.morale ?? 75)) + 6, 0, 100);
            const eff = [`${p.name} 피로 -18`, "체력 +10", "사기 +6"];
            if (hasInjury && (p.injury.daysLeft || 0) > 1) {
              p.injury.daysLeft = Math.max(1, p.injury.daysLeft - 1);
              eff.push(`재활 -1일 (${p.injury.daysLeft}일 남음)`);
            }
            return eff;
          },
          reactions: [turn(sp, "찬성", "몸 상태까지 세심하게 챙겨주셔서 감사합니다. 확실히 회복해서 좋은 컨디션으로 나서겠습니다.")]
        },
        {
          id: "challenge_pro",
          label: "경쟁 자극 · 프로 의식 강조",
          summary: "실력으로 증명하라는 분명한 메시지를 전해 경기 집중력(컨디션)과 현장 기강을 세웁니다.",
          effectsLabel: `${p.name} 컨디션 +5% · ${(p.age || 25) <= 24 ? "사기 +4 (유망주 분발)" : "사기 -4"}${mgrBoostCapOk ? " · 감독 신임 +2" : ""}`,
          apply: (ctx, tm) => {
            p.cond = clamp(+((Number(p.cond ?? 1) || 1) + 0.05).toFixed(2), 0.7, 1.15);
            const mDelta = (p.age || 25) <= 24 ? 4 : -4;
            p.morale = clamp((Number(p.morale ?? 75)) + mDelta, 0, 100);
            const eff = [`${p.name} 컨디션 +5%`, `사기 ${mDelta >= 0 ? "+" : ""}${mDelta}`];
            if (mgrBoostCapOk) {
              const out = applyMeetingDeltas(ctx, tm, { managerTrust: 2 });
              tm._playerOneOnOneMgrBoostCountYear = yr;
              tm._playerOneOnOneMgrBoostCount = (tm._playerOneOnOneMgrBoostCount || 0) + 1;
              eff.push(...out);
            }
            return eff;
          },
          reactions: [
            turn(
              sp,
              (p.age || 25) <= 24 ? "찬성" : "수용",
              (p.age || 25) <= 24
                ? "알겠습니다! 실력으로 반드시 1군 자리를 쟁취하겠습니다."
                : "단장님 뜻은 알겠습니다. 결국 그라운드 성적으로 보여드리겠습니다."
            )
          ]
        }
      ],
      meta: {
        teamName: team.name,
        gmName,
        date: context.currentDate || "",
        budgetText: fmtEokShort(team.budget || 0)
      }
    };
  }

  function resolvePlayerOneOnOneDecision(context, playerId, decisionId) {
    const team = context && typeof context.getUserTeam === "function" ? context.getUserTeam() : null;
    const p = findOwnPlayer(team, playerId);
    if (!team || !p) return { ok: false, reason: "선수를 찾을 수 없습니다." };
    const cd = getPlayerOneOnOneCooldown(context, playerId);
    if (!cd.canMeet) {
      return { ok: false, reason: `${p.name} 선수와의 1:1 면담은 21일 간격으로 가능합니다. (${cd.daysLeft}일 후 가능)` };
    }
    const session = createPlayerOneOnOneSession(context, playerId);
    if (!session) return { ok: false, reason: "면담 세션을 열 수 없습니다." };
    const dec = (session.decisions || []).find((d) => d.id === decisionId);
    if (!dec) return { ok: false, reason: "선택한 면담 지시를 찾을 수 없습니다." };

    const effectsApplied = typeof dec.apply === "function" ? dec.apply(context, team) : [];
    p._lastGmOneOnOneDate = context.currentDate || "";

    if (!Array.isArray(context.deptReports)) context.deptReports = [];
    context.deptReports.push({
      date: context.currentDate || null,
      year: Number(context.currentYear) || null,
      week: Number(context.currentWeek) || null,
      dept: "coaching",
      label: `라커룸 · ${p.name} 1:1 면담`,
      head: p.name,
      handled: 1,
      exceptions: 0,
      lines: [`선수 1:1 면담: ${dec.label}${effectsApplied.length ? ` (${effectsApplied.join(" · ")})` : ""}`]
    });
    if (context.deptReports.length > REPORT_CAP) {
      context.deptReports = context.deptReports.slice(-REPORT_CAP);
    }

    return {
      ok: true,
      isOneOnOne: true,
      isPlayerOneOnOne: true,
      playerId,
      title: session.title,
      decisionLabel: dec.label,
      effectsApplied,
      reactions: dec.reactions || []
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

      // 10) [전략회의] 24개 시나리오 · 4자 갈등 지수 · 마찰 누적/유출 · 7일 쿨다운 검증
      if (MEETING_SCENARIOS.length < 24) errors.push("전략회의 시나리오 수가 24개 미만입니다.");
      const cSum0 = getClubConflictSummary(ctx);
      if (!cSum0 || !Array.isArray(cSum0.axes) || cSum0.axes.length !== 4) {
        errors.push("구단 4자 갈등 지수 구조가 불완전합니다.");
      }
      const availM = getAvailableMeetings(ctx);
      if (!availM.length) errors.push("가용 전략회의 안건이 비어 있습니다.");
      const sessM = createMeetingSession(ctx, availM[0].id);
      if (!sessM || !sessM.turns.length || !sessM.questions.length || sessM.decisions.length !== 3)
        errors.push("전략회의 세션 구조가 불완전합니다.");
      const resM = resolveMeetingDecision(ctx, sessM.id, sessM.decisions[0].id);
      if (!resM.ok || !getMeetingHistory(ctx, 5).length) errors.push("전략회의 의결·회의록 저장 실패.");
      // 마찰 누적 및 위기(80+) 유출 검증
      const fBefore = ensureConflictState(team).byDept.contracts.friction;
      const fLogs = applyReactionFriction(ctx, team, "MANAGER_CONFIDENCE_REVIEW", [{ dept: "contracts", stance: "반발" }]);
      if (ensureConflictState(team).byDept.contracts.friction !== Math.min(100, fBefore + 22) || !fLogs.length) {
        errors.push("반발 반응에 따른 부서 마찰 누적이 동작하지 않았습니다.");
      }
      adjustDeptFriction(team, "contracts", 100, false);
      const fanBeforeLeak = Number(team.fanRatio ?? 55);
      const leakLogs = applyReactionFriction(ctx, team, "MANAGER_CONFIDENCE_REVIEW", [{ dept: "ops", stance: "수용" }]);
      if (!leakLogs.some((l) => l.includes("언론 유출")) || Number(team.fanRatio) !== Math.max(0, fanBeforeLeak - 4)) {
        errors.push("마찰 80+ 방치 시 언론 유출 파급이 동작하지 않았습니다.");
      }
      // 주 1회(7일) 쿨다운 검증
      const cdNow = getMeetingCooldown(ctx);
      if (cdNow.canConvene || cdNow.daysLeft !== 7) errors.push("전략회의 직후 7일 쿨다운이 적용되지 않았습니다.");
      if (resolveMeetingDecision(ctx, sessM.id, sessM.decisions[0].id).ok) errors.push("쿨다운 중 전략회의 중복 의결이 허용됐습니다.");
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
    MEETING_SCENARIO_COUNT: MEETING_SCENARIOS.length,
    ensureConflictState,
    getClubConflictSummary,
    getWeeklyMeetingStatus,
    getMeetingCooldown,
    getAvailableMeetings,
    createMeetingSession,
    resolveMeetingDecision,
    getMeetingHistory,
    getOneOnOneCooldown,
    createOneOnOneSession,
    resolveOneOnOneDecision,
    getPlayerOneOnOneCooldown,
    createPlayerOneOnOneSession,
    resolvePlayerOneOnOneDecision,
    selfCheck
  };
});
