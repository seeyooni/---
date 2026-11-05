# 부서 팀장(프런트 부서장) 위임·보고 시스템 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 매 시즌 첫 업무를 "프런트 부서장 인선"으로 만들고(최상단 필수 · 미처리 시 자동), 핵심 3부서(계약·연봉 / 스카우팅 / 트레이드) 팀장에게 반복 업무의 기본안을 위임해 단장은 예외만 판단하게 한다. 시즌 중 교체를 허용하고, 구단주 목표(성향)에 따라 첫 화면의 보고·추천이 달라지게 한다.

**Architecture:** 새 모듈 `src/gm-dept-heads.js`(순수 로직)를 `KBO_GM.DeptHeads`로 노출하고, 기존 장치에 얹는다 — `Extensions.Assistant.executeAssistantQuickAction`(기본안 실행기), `Extensions.Assistant.generateDailyBriefing`(브리핑), `FrontOffice.organizeBriefing`·`seededRoll`(보고 큐·결정론), `team.ownerExpectation`(구단주 성향). **새 시뮬 루프·새 난수원을 만들지 않는다.** 위임 실행은 UI 진행 경로(`advanceDaysUI`)에서만 일어나므로 헤드리스 검증(verify/배선감사/밸런스)의 궤적을 바꾸지 않는다.

**Tech Stack:** 순수 JS(ES 모듈, `KBO_GM` 네임스페이스, UMD 팩토리 패턴) · node 빌드(`tools/build.mjs`) · `node --check` · `node tools/verify.mjs` · `node tools/build.mjs`/`sync-tests.mjs`/`code-map.mjs` · 브라우저(chrome-devtools, `http://127.0.0.1:8645/index.html`).

**Spec:** `docs/superpowers/specs/2026-11-05-dept-heads-design.md`

## Global Constraints

- **모듈 개수 하드코딩:** `tools/build.mjs`는 `<script src="src/gm-*.js">` 태그가 정확히 **17개**임을 검사한다(`if (count !== 17)`). `gm-dept-heads.js`를 추가하면 **18**로 바꾼다. `tools/sync-tests.mjs`·`tools/verify.mjs`는 index.html에서 태그를 자동 수집하므로 수정 불필요.
- **생성물 동봉:** `src/`·`index.html` 수정 후 반드시 `node tools/build.mjs` → `dist/kbo-gm.html`, `node tools/sync-tests.mjs` → `tests/verify.html`, `node tools/code-map.mjs` → `docs/CODE-MAP.md`. 커밋에 생성물을 포함한다.
- **PowerShell은 `&&` 미지원** — 명령을 분리하거나 `;`로 잇는다.
- **결정론 불변:** 후보 생성·예외 판정에 **`Math.random` 금지**. `GM.FrontOffice.seededRoll`(FNV-1a 순수 해시)만 사용한다. 위임 자동 실행은 UI 진행 경로에서만 호출한다.
- **소프트락 금지:** `APPOINT_HEADS`를 mustDo에 넣되 `enforceMustDoBlocking`은 UI 경로에서 켜지 않는다(현재 기본 OFF — 그대로 유지). 미임명이어도 진행은 막히지 않는다.
- **되돌릴 수 없는 행동 자동 금지:** `AI_TRADE_OFFER`(트레이드 성사)는 `AUTO_IDS`에 넣지 않는다.
- 스타일: 기존 모듈의 UMD 팩토리 헤더를 그대로 복제한다(`gm-frontoffice.js` 9~20행). `esc()`·`fmtMoney()` 등 UI 헬퍼는 `gm-ui.js` 내부 것이므로 모듈에서 재정의하지 않는다.
- 검증 최소선(각 Task): `node --check` 변경 파일 → `node tools/verify.mjs --fast`(필수 3스위트 PASS · 기준선 판정 OK) → build/sync/codemap → 브라우저 확인.

## Review Focus

1. **중복 처리 금지 (최우선)** — 위임이 `STOVE_LEAGUE_RENEWAL_FA`를 실행한 뒤 같은 해 week-30 자동 마감(`gm-weekly-sim.js` 1440~1457)이 재실행되면 연봉/FA가 두 번 처리된다. 위임은 **현재 브리핑에 떠 있는(=아직 처리 안 된) 태스크만** 실행하고, 처리되면 그 태스크는 브리핑 조건(`context._lastOffseasonProcessedYear`)에서 사라지므로 백스톱이 자동으로 스킵된다. Task 3 Step 6 probe로 "두 번 안 됨"을 실측한다.
2. **헤드리스 궤적 불변** — `_fastAuditMode`(배선감사 52,000주)는 `generateDailyBriefing`이 조기 반환(4553~4565행)하므로 `APPOINT_HEADS` 주입과 `TEAM_STATE_BRIEF` 생성이 모두 스킵되어야 한다. 주입 코드는 반드시 정상 반환 직전에 둔다. Task 2 Step 5에서 `verify --fast`가 기준선 OK인지 확인한다.
3. **세이브 호환** — `team.frontOffice`가 없는 구세이브에서 `ensureFrontOffice`가 지연 생성해야 한다. `hydrateTeam`(`gm-storage.js` 101~112행)이 임의 키를 보존하므로 저장/복원 코드는 손대지 않는다. Task 1 Step 7 probe: `frontOffice` 없는 팀으로 `ensureFrontOffice` 1회 호출 → 예외 0 · heads 3개 null · 후보 9명.
4. **시즌 갱신이 매 렌더마다 실행되지 않음** — `ensureFrontOffice`는 `fo.season !== context.currentYear`일 때만 계약을 만료·후보를 갱신한다. 같은 해 재호출은 멱등(선임 유지). Task 1 Step 7 probe에 멱등 검사를 포함.
5. **교체 시 잔여 계약 위약금** — `dismissHead`는 잔여 계약(1년 고정) 기준 `round(salary × 0.5)`을 예산에서 차감하고 구단주 신임을 −3(0 클램프)한다. Task 1 Step 7 probe로 부호·클램프를 확인.

---

### Task 1: `KBO_GM.DeptHeads` 모듈 신설 — 데이터·후보·선임/교체·시즌갱신·보고·selfCheck

**Files:**
- Create: `src/gm-dept-heads.js`
- Modify: `index.html` — `<script src="src/gm-dept-heads.js"></script>`를 `gm-frontoffice.js`(4198행)와 `gm-ai-gm.js`(4199행) 사이에 삽입
- Modify: `tools/build.mjs` — 34행 `count !== 17` → `count !== 18`
- Modify: `tests/suites.js` — selfCheck를 검증 줄로 추가

**Interfaces:**
- Produces (전부 `KBO_GM.DeptHeads`로 노출):
  - `DEPTS = ["contracts","scouting","trade"]`
  - `DEPT_META` — 아래 표 그대로
  - `AUTO_IDS = new Set(["STOVE_LEAGUE_RENEWAL_FA","PROTECTION_LIST_SUBMIT","DRAFT_WEEK","SCOUT_DISPATCH_CHECK","FOREIGN_6WK_ACTION"])`
  - `ensureFrontOffice(context, team?) -> fo` — 지연 생성·시즌 만료·후보 갱신(멱등)
  - `getHeads(team) -> { contracts, scouting, trade }`
  - `refreshCandidates(context, team) -> { contracts:[Head×3], scouting:[…], trade:[…] }` (결정론)
  - `appointHead(context, team, dept, candidateId) -> { ok, summary|reason }` (기존 팀장 있으면 위약금 후 교체)
  - `dismissHead(context, team, dept) -> { ok, summary|reason }`
  - `buildAppointTask(context, team) -> task|null` — 미임명 부서가 있으면 `APPOINT_HEADS` 태스크
  - `autoAppointDefaults(context) -> { ok, summary, appointed:[dept] }`
  - `runDelegatedWeek(context) -> { totalHandled, handledIds, exceptions, rows }`
  - `getDeptReport(context) -> rows`
  - `buildTeamStateAdvice(context, team) -> task|null` — 구단주 성향별 추천 1줄
  - `selfCheck(context) -> { ok, errors:[] }`

- `DEPT_META` (그대로 쓴다):

```
const DEPT_META = {
  contracts: {
    label: "계약·연봉", skillKey: "negotiation", skillLabel: "협상력",
    taskIds: ["STOVE_LEAGUE_RENEWAL_FA", "PROTECTION_LIST_SUBMIT"],
    archetypes: [
      { key: "AGGRESSIVE_FA", label: "공격적 FA",    desc: "즉전력 보강에 과감히 지출" },
      { key: "FISCAL",        label: "합리 재무",    desc: "예산 안에서 균형 있게 재계약" },
      { key: "MONEYBALL",     label: "데이터 가성비", desc: "효율 대비 계약, 오버페이 억제" }
    ],
    recByArchetype: { PRESTIGE: "AGGRESSIVE_FA", MONEYBALL: "MONEYBALL", REBUILD: "FISCAL" },
    noteByArchetype: {
      PRESTIGE:  "즉전력 FA 보강에 자원을 집중",
      MONEYBALL: "고액 연봉 정리와 효율 재계약 우선",
      REBUILD:   "고연봉 정리 후 저비용 재계약"
    }
  },
  scouting: {
    label: "스카우팅", skillKey: "eye", skillLabel: "안목",
    taskIds: ["DRAFT_WEEK", "SCOUT_DISPATCH_CHECK", "FOREIGN_6WK_ACTION"],
    archetypes: [
      { key: "ALL_ROUND",  label: "전방위",   desc: "전 포지션 고르게 조사" },
      { key: "HIDDEN_GEM", label: "숨은 보석", desc: "저평가 유망주 발굴" },
      { key: "SAFE_PICK",  label: "안전 지명", desc: "실패 확률 낮은 지명" }
    ],
    recByArchetype: { PRESTIGE: "ALL_ROUND", MONEYBALL: "SAFE_PICK", REBUILD: "HIDDEN_GEM" },
    noteByArchetype: {
      PRESTIGE:  "지명권 가치 극대화, 즉시전력 유망주 우선",
      MONEYBALL: "실패 위험 낮은 지명으로 효율 확보",
      REBUILD:   "유망주 발굴·드래프트 우선"
    }
  },
  trade: {
    label: "트레이드", skillKey: "network", skillLabel: "네트워크",
    taskIds: ["AI_TRADE_OFFER"],
    archetypes: [
      { key: "WIN_NOW",  label: "윈나우",    desc: "즉전력 영입 지향" },
      { key: "ASSET",    label: "자산·지명권", desc: "미래 자산 축적" },
      { key: "BALANCED", label: "균형",      desc: "전력과 자산의 균형" }
    ],
    recByArchetype: { PRESTIGE: "WIN_NOW", MONEYBALL: "BALANCED", REBUILD: "ASSET" },
    noteByArchetype: {
      PRESTIGE:  "윈나우 보강 트레이드 검토",
      MONEYBALL: "연봉 효율 중심으로 협상",
      REBUILD:   "자산·지명권 축적 우선"
    }
  }
};
```

- 후보 생성 공식(결정론 — 그대로 쓴다):

```
key       = `${context.currentYear}:${team.id}:${dept}:${i}`   // i = 0,1,2
archetype = meta.archetypes[Math.floor(seededRoll(key+":arch")  * 3)].key
skill     = 58 + Math.floor(seededRoll(key+":skill") * 35)        // 58~92
name      = SURNAMES[Math.floor(seededRoll(key+":s")  * SURNAMES.length)]
          + GIVEN   [Math.floor(seededRoll(key+":g")  * GIVEN.length)]
salaryManwon = Math.round((5000 + skill * 180) / 100) * 100      // 58→15400(~1.5억), 92→21500(~2.2억)
```

`SURNAMES`·`GIVEN`은 모듈 상단에 두는 한국식 이름 풀(각 12개 이상, 기존 `gm-setup.js` 인선 후보와 겹치지 않게 새로 나열). 후보 객체는 `{ id, name, dept, archetype, skill, salaryManwon }`(계약 필드 없음).

- `Head`(선임 후) = 후보 + `{ years: 1, appointedDate: context.currentDate, stats: { handled: 0, exceptions: 0 } }`.

**Steps:**
- [ ] **Step 1:** 모듈 헤더 + 상수(`DEPTS`·`DEPT_META`·`AUTO_IDS`·`SURNAMES`·`GIVEN`) + `seededRoll` 위임 래퍼(`(k) => (KBO_GM.FrontOffice && KBO_GM.FrontOffice.seededRoll ? KBO_GM.FrontOffice.seededRoll(k) : 0)`) 작성. UMD 팩토리(`gm-frontoffice.js` 9~20행 복제, 노출 키 `{ DeptHeads: dhModule }`).
- [ ] **Step 2:** `ensureFrontOffice` — 없으면 `{ heads:{contracts:null,scouting:null,trade:null}, candidates:{}, season:null }` 생성. `fo.season !== context.currentYear`이면 heads 전부 null + `refreshCandidates` + `fo.season = currentYear`. 같은 해 재호출은 무변경(멱등).
- [ ] **Step 3:** `refreshCandidates`(위 공식) · `getHeads` · `appointHead`(후보 id 유효성 → 기존 팀장이면 `dismissHead` 선행 → `team.budget -= salaryManwon` → head 대입) · `dismissHead`(`penalty = round(salary×0.5)`, `team.budget -= penalty`, `team.ownerTrust = clamp(ownerTrust-3, 0, 100)`, head=null).
- [ ] **Step 4:** `buildAppointTask`(미임명 부서 있으면 태스크 반환, 없으면 null) · `autoAppointDefaults`(부서별 `recByArchetype[team.ownerExpectation.archetype]` 후보를 선임, 없으면 0번 후보). 태스크 형태:
  ```
  { id:"APPOINT_HEADS", priority:"MUST_DO", badge:"🔴 필수",
    title:`[시즌 첫 업무] 프런트 부서장 인선 — 미임명 ${open.length}개 부서`,
    desc:`${open.map(d=>DEPT_META[d].label).join(" / ")} 팀장을 선임하세요. 선임한 부서의 반복 업무는 팀장이 기본안으로 처리하고, 예외만 단장에게 보고합니다.`,
    targetTab:"manager", targetSubTab:"heads", quickActionLabel:"기본 인선 자동 임명" }
  ```
- [ ] **Step 5:** `buildTeamStateAdvice` — `team.ownerExpectation.archetype`로 성향 라벨·문구 선택, 반환:
  ```
  { id:"TEAM_STATE_BRIEF", priority:"RECOMMENDED", badge:"🟡 추천",
    title:`[${archetypeLabel}] ${noteByArchetype 계열 첫 줄}`,
    desc:"부서 팀장을 선임하면 이 부서의 반복 업무는 기본안으로 자동 처리되고, 예외만 보고됩니다.",
    targetTab:"pennant", targetSubTab:"home", quickActionLabel:null }
  ```
  PRESTIGE/MONEYBALL/REBUILD 3종 문구를 상수로 고정한다.
- [ ] **Step 6:** `runDelegatedWeek` — `context._fastAuditMode`면 `{ totalHandled:0, handledIds:[], exceptions:0, rows:[] }` 즉시 반환. 그 외: `brief = Assistant.generateDailyBriefing(context,{skipAuditIncrement:true})`, `due = [...mustDo, ...recommended]`. 부서별로 `mine = due.filter(t => DEPT_META[d].taskIds.includes(t.id))`; 팀장 있으면 `mine` 중 `AUTO_IDS`만 `Assistant.executeAssistantQuickAction` 실행 → 성공분 `handled++`·`handledIds.push(t.id)`; `exceptions = mine.length - handled`. 팀장 없으면 `exceptions = mine.length`. `head.stats` 누적. `getDeptReport`(실행 없이 같은 rows 계산, `note = noteByArchetype[archetype]`) 공유 헬퍼로 정리.
- [ ] **Step 7:** `selfCheck(context)` — 검사 7종: ①`ensureFrontOffice` 2회 호출 멱등 ②`refreshCandidates` 부서당 3명·재호출 동일 ③`appointHead` 후 head 설정·예산 감소분 == salary ④`dismissHead` 후 head null·예산 감소분 == round(salary×0.5)·신임 −3 ⑤미임명 있으면 `buildAppointTask` 비null, 전부 선임 시 null ⑥`AUTO_IDS.has("AI_TRADE_OFFER") === false` ⑦`_fastAuditMode:true` 컨텍스트의 `runDelegatedWeek` → totalHandled 0(즉시 반환 경로 — `Assistant` 호출 없이 안전). `{ ok, errors }` 반환.
- [ ] **Step 8:** `tests/suites.js` — 로드 핸들러에 selfCheck 줄 추가:
  ```
  try {
    var fakeTeam = { id:"TEST", budget:3000000, ownerTrust:60, ownerExpectation:{archetype:"REBUILD"} };
    var fakeCtx  = { currentYear:2025, currentDate:"2025-01-01", _fastAuditMode:true, getUserTeam:function(){return fakeTeam;} };
    var r5 = KBO_GM.DeptHeads.selfCheck(fakeCtx);
    out.push('부서 팀장 자가점검 : ' + (r5.ok ? 'PASS' : 'FAIL ' + r5.errors.join(' | ')));
  } catch (e) { out.push('부서 팀장 자가점검 : ERROR ' + e.message); }
  ```
- [ ] **Step 9:** `node --check src/gm-dept-heads.js`; `node tools/build.mjs`(18 modules); `node tools/sync-tests.mjs`; `node tools/code-map.mjs`; `node tools/verify.mjs --fast`(PASS · 기준선 OK)
- [ ] **Step 10:** 브라우저 — `http://127.0.0.1:8645/tests/verify.html`에서 "부서 팀장 자가점검 : PASS" 확인(개발자 콘솔 `[VERIFY]` 또는 화면).
- [ ] **Step 11:** Commit `feat(dept-heads): 프런트 부서장 모듈 — 후보·선임/교체·시즌갱신·위임 실행·자가점검`

### Task 2: 브리핑 통합 — 매 시즌 첫 업무 `APPOINT_HEADS` 최상단 필수 + 자동 인선 + 성향 추천

**Files:**
- Modify: `src/gm-extensions.js` — `generateDailyBriefing`(4547행)에 주입, `executeAssistantQuickAction`(4835행)에 분기
- Modify: `src/gm-frontoffice.js` — `ONE_OFF_TASKS`(273행)에 `"APPOINT_HEADS"` 추가

**Interfaces:**
- Consumes: `KBO_GM.DeptHeads.buildAppointTask` · `autoAppointDefaults` · `buildTeamStateAdvice`
- Produces: `executeAssistantQuickAction(context, "APPOINT_HEADS") -> { ok, summary }`

**Steps:**
- [ ] **Step 1:** `gm-frontoffice.js` 273행 `ONE_OFF_TASKS`에 `"APPOINT_HEADS"` 추가(결정 대기함 패널로 분류 — 비서 추천으로 새지 않게).
- [ ] **Step 2:** `generateDailyBriefing` 정상 반환 직전(4801행 `return {` 위)에 주입:
  ```
  if (gm && gm.DeptHeads) {
    const appointment = gm.DeptHeads.buildAppointTask(context, userTeam);
    if (appointment) mustDo.unshift(appointment);
    const stateAdvice = gm.DeptHeads.buildTeamStateAdvice(context, userTeam);
    if (stateAdvice) recommended.unshift(stateAdvice);
  }
  ```
  **반드시** `_fastAuditMode` 조기 반환(4553~4565행) **뒤**에 둔다(Review Focus 2).
- [ ] **Step 2b:** `totalCount`가 `mustDo.length + recommended.length`이므로(4806행) 추가분이 자동 반영됨을 확인(코드 변경 불필요).
- [ ] **Step 3:** `executeAssistantQuickAction`에 분기 추가(4958행 `return {ok:false…}` 앞):
  ```
  if (taskId === "APPOINT_HEADS") {
    if (gm && gm.DeptHeads) return gm.DeptHeads.autoAppointDefaults(context);
  }
  ```
- [ ] **Step 4:** `node --check src/gm-extensions.js; node --check src/gm-frontoffice.js`
- [ ] **Step 5:** `node tools/verify.mjs --fast` — 필수 3스위트 PASS · 기준선 판정 전 항목 OK (헤드리스 궤적 불변 실측, Review Focus 2). 배선감사의 `mustDoBlockingVerified`가 여전히 true인지 확인(주입 후에도 week-21 DRAFT_WEEK으로 blocked).
- [ ] **Step 6:** 브라우저 probe — 로비에서 새 팀 생성 → 단장실 홈 "결정 대기함" 맨 위에 `[시즌 첫 업무] 프런트 부서장 인선 — 미임명 3개 부서` 노출 · "비서 추천" 첫 줄에 `[리빌딩 구단]`류 성향 문구 노출. **리빌딩 팀(KIW)과 우승 팀(KIA)을 각각 생성해 두 화면의 추천 첫 줄이 다름을 확인**(핵심 회귀 = 팀 상태 기반 브리핑).
- [ ] **Step 7:** build/sync/codemap 재생성 → Commit `feat(dept-heads): 시즌 첫 업무로 부서장 인선(최상단 필수·자동 인선) + 구단주 성향별 추천`

### Task 3: 위임 실행 + 교체 UI — 주간 진행 시 팀장 자동 처리, 코칭스태프 "프런트 부서장" 면

**Files:**
- Modify: `src/gm-ui.js` — `advanceDaysUI`(6647행) 위임 호출 · `MANAGER_FACES`(2136행)에 `"heads"` · `resolveTaskTarget`(270행) `byId`에 `APPOINT_HEADS` · `renderManagerTab`(5977행)에 부서장 면 렌더 · 클릭 핸들러(7934행 `data-manager-face` 근처)에 선임/교체 버튼 처리
- Modify: `index.html` — 감독 탭 서브탭 버튼(4031행 뒤) + 면 컨테이너(4044행 뒤)

**Interfaces:**
- Consumes: `KBO_GM.DeptHeads.getHeads` · `refreshCandidates` · `appointHead` · `dismissHead` · `runDelegatedWeek`
- Produces: 코칭스태프 "프런트 부서장" 면(`#deptHeadsBox`) · 위임 실행 훅

**Steps:**
- [ ] **Step 1:** `advanceDaysUI` — `const res = GM.Setup.advanceDays(ctx, days);`(6656행) **직후**에 삽입:
  ```
  if (GM.DeptHeads && typeof GM.DeptHeads.runDelegatedWeek === "function") {
    const dh = GM.DeptHeads.runDelegatedWeek(ctx);
    if (dh && dh.handledIds) dh.handledIds.forEach((id) => STATE.quickDoneIds.add(id));
  }
  ```
  `STATE.quickDoneIds` 재사용이 곧 "팀장 처리 → 단장 카드에서 퇴장"이다(기존 '비서에게 맡기기'와 같은 메커니즘).
- [ ] **Step 2:** 6696행 새 결정 시트 필터에 `quickDoneIds` 제외 추가(팀장이 이미 처리한 항목이 시트로 되살아나지 않게):
  ```
  const newItems = afterBrief && Array.isArray(afterBrief.mustDo)
    ? afterBrief.mustDo.filter((t) => !beforeIds.has(t.id) && !STATE.quickDoneIds.has(t.id))
    : [];
  ```
- [ ] **Step 3:** `MANAGER_FACES = ["style","morale","tower","heads"]`(2136행). `resolveTaskTarget` `byId`에 `APPOINT_HEADS: { tab:"manager", managerFace:"heads" }` 추가(270~278행).
- [ ] **Step 4:** `index.html` 감독 탭 — 4031행 뒤 버튼 `<button type="button" class="subtab-btn" data-manager-face="heads">프런트 부서장</button>`, 4044행 뒤 `<div id="managerFace_heads" hidden><div id="deptHeadsBox"></div></div>`.
- [ ] **Step 5:** `gm-ui.js`에 `renderDeptHeadsPanel()` 추가 — `GM.DeptHeads.ensureFrontOffice(ctx, userTeam)` 경유. 부서 3개 × 카드: 부서 라벨 · 현재 팀장(성향/능력/연봉/누적 처리·예외) 또는 "미임명" · [선임] 후보 3명(성향/능력/연봉, 추천 성향은 `recByArchetype`으로 배지) · 선임된 부서엔 [교체] 버튼. `renderManagerTab()` 말미에서 `renderDeptHeadsPanel()` 호출.
- [ ] **Step 6:** 클릭 핸들러(7934행 `data-manager-face` 분기 근처)에 추가 — `data-dept-appoint="{dept}:{candId}"` → `GM.DeptHeads.appointHead(ctx, userTeam, dept, candId)` → 토스트 + `renderAll()`; `data-dept-dismiss="{dept}"` → 네이티브 `confirm()` → `dismissHead` → 토스트 + `renderAll()`.
- [ ] **Step 7:** `node --check src/gm-ui.js`; 브라우저 probe (Review Focus 1·3·5): ①새 팀 홈 → 부서장 면에서 3부서 선임 → 상태바 예산이 각 팀장 연봉만큼 감소 ②`+1주` 2~3회 → 단장실 홈 부서 보고에 처리 건수 표시 · 처리된 태스크는 결정 대기함에서 사라짐 ③시즌 중 [교체] → 예산이 위약금만큼 감소 · 신임 −3 ④미임명 상태로 `+1주` → 진행은 막히지 않음(소프트락 없음) ⑤`APPOINT_HEADS` 카드의 "비서에게 맡기기" → 3부서 자동 인선 토스트.
- [ ] **Step 8:** **중복 처리 probe (Review Focus 1):** 계약 팀장 선임 후, 비시즌에서 `STOVE_LEAGUE_RENEWAL_FA`가 브리핑에 뜨는 시점에 `+1주` → 연봉 재계약이 2회 처리되지 않는지 확인(`context._lastOffseasonProcessedYear` 값과 브리핑 재생성 후 항목 소멸로 판정).
- [ ] **Step 9:** build/sync/codemap → Commit `feat(dept-heads): 주간 진행 시 부서 위임 자동 처리 + 코칭스태프 프런트 부서장 면(선임/교체)`

### Task 4: 단장실 홈 "부서 보고" 스트립 + uicheck 기준선 갱신

**Files:**
- Modify: `index.html` — 단장실 홈(3406행 `</section>` 뒤 · 3408행 `fo-grid` 앞)에 보고 카드
- Modify: `src/gm-ui.js` — `renderDeptReportStrip()` 추가, `renderPennantTab`(1093행) home 분기(1099~1102행)에 호출
- Update: `docs/baseline-ui.json` (uicheck update 라운드)

**Interfaces:**
- Consumes: `KBO_GM.DeptHeads.getDeptReport(ctx)` → `[{ dept, label, head, handled, exceptions, note }]`

**Steps:**
- [ ] **Step 1:** `index.html` — 3406행 뒤에 삽입:
  ```
  <section class="fo-card" aria-labelledby="deptReportTitle" style="margin-bottom:var(--sp-4)">
    <div class="fo-card-head">
      <h2 class="fo-card-title" id="deptReportTitle">부서 보고 <span class="tiny muted">팀장이 처리한 일 · 예외만 단장에게</span></h2>
    </div>
    <ul id="deptReportStrip" class="decision-list"></ul>
  </section>
  ```
- [ ] **Step 2:** `gm-ui.js` `renderDeptReportStrip()` — `getDeptReport` 3행을 `<li class="decision is-rec">`로 출력: `부서 · 팀장명(또는 미임명) · 처리 n건 · 예외 m건 · 성향 note`. 각 행은 `data-goto-tab="manager" data-goto-sub="heads"`(클릭 = 부서장 면). 미임명 부서는 `exceptions`를 "단장 몫"으로 표기(위임 유인).
- [ ] **Step 3:** `renderPennantTab` home 분기(1101행 `renderMyOfficeCards();` 뒤)에 `renderDeptReportStrip();` 추가.
- [ ] **Step 4:** `node --check src/gm-ui.js`; 브라우저 — 홈에 스트립 3줄 노출 · 클릭 시 부서장 면 이동 · 미임명 시 "미임명 — 단장 몫" 문구 · `+1주` 후 처리/예외 카운트 변화.
- [ ] **Step 5:** uicheck — 의도된 UI 추가이므로 **update 라운드**: `node tools/uicheck.mjs`(또는 npm 스크립트)로 새 라운드 파일 생성 → `docs/baseline-ui.json` 갱신 → 하드 게이트(768·1280) 통과 확인. 375는 정보 전용.
- [ ] **Step 6:** build/sync/codemap → Commit `feat(dept-heads): 단장실 홈 부서 보고 스트립 + uicheck 기준선 갱신`

---

## 최종 검증

- [ ] `node --check` — 변경한 모든 `src/*.js`
- [ ] `node tools/verify.mjs`(3회) — 필수 3스위트 PASS · `docs/baseline.json` 대조 전 항목 OK
- [ ] `node tools/build.mjs --check` · `node tools/sync-tests.mjs --check` — 생성물 동기
- [ ] 브라우저 실플레이 — 새 팀 생성 → 시즌 첫 업무 인선 → 위임 → 시즌 중 교체 → 다음 시즌 계약 만료 후 재인선까지 1회 통과
- [ ] (사용자 요청 후속) 5개 팀 재생성 + 100점 만점 전체 감사 재실행

## 열린 리스크 / 후속

- **예외 판정은 "AUTO_IDS 밖 = 예외"로 단순화** — 스펙 §6의 세분 규칙(여유예산 초과 · 경쟁균형세 상한 92%+ · FA 요구액 리그 상위)은 이번 범위에 넣지 않는다. 기본안 자동 실행 자체가 오버페이·한도 초과를 일으키지 않으므로 안전에는 영향이 없고, 판정만 거칠다(`ponytail:` — 세분 임계값은 계수 효과와 함께 후속 조각).
- **알림함 적재는 생략** — 스펙 §7의 "알림함에도 적재"는 단장실 홈 부서 보고 스트립 + 결정 대기함과 표면이 중복되어 넣지 않는다(`ponytail:` — 중복 알림 회피; 필요하면 `pushNotif` 한 줄).
- **트레이드 팀장은 자동 실행분이 없다** — 엔진에 "되돌릴 수 있는 트레이드" 자동안이 없어 `AI_TRADE_OFFER`는 항상 예외로 올라간다. 트레이드 팀장의 가치는 지금 **보고·예외 정리**에 한정된다(`ponytail:` — 자동 트레이드안은 엔진 신규 메커니즘이라 별도 스펙).
- **능력치(skill)가 기본안 품질을 아직 바꾸지 않는다** — 현재 skill은 표시·추천·연봉에만 반영된다. "협상력→오버페이 억제" 같은 계수 효과는 밸런스 영향이 있어 후속 조각으로 분리한다.
- **부서 확장** — 육성·2군 / 구단 운영·시설 / 전력분석은 `DEPT_META`에 항목만 추가하면 같은 패턴으로 붙는다(구조 변경 0).
- **시즌 만료는 지연 판정** — 정확한 시즌 전환 순간이 아니라 "새 시즌 첫 접근" 시점에 만료된다. UX상 동일(첫 화면에 인선 태스크가 뜸)하며 `gm-spring-camp.js` 결합을 없앤다.
