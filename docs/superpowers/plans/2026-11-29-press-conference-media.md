# 기자회견 · 여론/팬심 대응 이벤트 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** FC 26 · FM · NBA 2K MyGM 스타일의 상황 인지형 기자회견·여론/팬심 대응 시스템을 KBO 단장 모드에 추가한다.

**Architecture:** `src/gm-frontoffice.js`에 두 번째 IIFE로 `KBO_GM.Press` 엔진을 추가(18모듈 계약 유지). 상태는 `team.pressState`, 지표는 기존 `fanRatio`/`ownerTrust`/`realisticGMState.mediaSentiment`/`p.morale`을 그대로 읽고 쓴다. UI는 `src/gm-ui.js`의 기존 탭/모달 패턴을 따른다.

**Tech Stack:** 순수 JavaScript(외부 의존 0), Node 내장 `assert`/`vm` 테스트, Playwright 실화면 QA.

**Spec:** `docs/superpowers/specs/2026-11-29-press-conference-media-design.md`

## Global Constraints

- 18모듈 빌드 계약 유지: `index.html`의 `<script src="src/gm-*.js">` 개수는 18개 그대로(새 파일 추가 금지, `gm-frontoffice.js` 낸드에 IIFE 추가).
- 외부 의존 0, 한국어 UI 카피, 모든 동적 문자열 `esc()` 이스케이프.
- 100% 구세이브 호환: `ensurePressState(team)`가 없는 필드만 기본값으로 채운다.
- `야구 규칙 PDF/`와 `.playwright-mcp/`는 건드리지 않는다.
- `npm run verify:fast`는 timeout ≥ 300000으로 실행.

## Review Focus

1. **구세이브에 `pressState`가 없거나 부분 객체** → `ensurePressState`가 기본값을 채우고 기존 필드는 보존해야 함 (Task 1 Step 1).
2. **같은 트리거가 매주 반복 발동** → 전역 쿨다운 3주 + 트리거별 6주 + 대기열 최대 2개로 제한 (Task 2 Step 1).
3. **"첫 옵션 반복" 노가다** → 최근 3회 동일 톤이면 4회째 효과 50% + "형식적 답변" 헤드라인 (Task 2 Step 1).
4. **공약 기한이 지났는데 미정산** → `processDaily`에서 기한 도달 시 성공/실패 자동 정산 (Task 3 Step 1).
5. **PR 위임 시에도 공약이 걸리는 문제** → 위임 응답은 효과 60%·공약 미설정 (Task 3 Step 1).

---

### Task 1: `KBO_GM.Press` 코어 — 상태·질문 생성·응답 적용

**Files:**
- Modify: `src/gm-frontoffice.js` (707행 IIFE 이후에 두 번째 IIFE 추가)
- Test: `tests/press-conference-test.js` (신규)

**Interfaces:**
- Consumes: `KBO_GM.FrontOffice.seededRoll(key)`, `team.fanRatio`, `team.ownerTrust`, `team.realisticGMState.mediaSentiment`, `team.roster1G[].morale`.
- Produces:
  - `Press.ensurePressState(team)` → `team.pressState`
  - `Press.TONES` → `{ CONFIDENT, PROTECT, VISION, PRINCIPLE }` (라벨·설명)
  - `Press.buildBriefing(context, team, triggerKey)` → `{ id, trigger, title, questions: [{ id, reporter, outlet, text, options: [{ tone, text, effects, promise? }] }] }`
  - `Press.answerQuestion(context, team, briefingId, questionId, toneKey)` → `{ ok, deltas, headline, promise? }`
  - `Press.getMetrics(team)` → `{ fan, media, trust, morale }`

- [ ] **Step 1: 실패하는 테스트 작성**

`tests/press-conference-test.js`에 `ensurePressState` 구세이브 초기화, `buildBriefing`이 트리거별 2~3개 질문·3~4개 톤 옵션 생성, `answerQuestion`이 4대 지표를 clamp 0~100으로 변동, 동일 톤 3회 반복 시 4회째 효과 50%를 검증하는 테스트를 작성한다.

- [ ] **Step 2: 테스트 실패 확인**

Run: `node tests/press-conference-test.js`
Expected: FAIL — `Press` 네임스페이스 없음.

- [ ] **Step 3: `src/gm-frontoffice.js`에 `KBO_GM.Press` IIFE 구현**

- `ensurePressState`: `version/lastEventDate/pendingBriefing/queue/cooldowns/promises/history/mediaDayDone/prDelegate` 기본값.
- `TRIGGER_DEFS`: `OPENING/MIDSEASON/DEADLINE/POSTSEASON/BIG_SIGNING/WIN_STREAK/LOSE_STREAK/STAR_INJURY/MANAGER_CONFLICT/PROMISE_DEADLINE` 정의(질문 2~3개, 기자 매체·공격성은 `seededRoll`로 변형).
- `situationFit(trigger, tone)`: 연패 중 `CONFIDENT`는 fan+·morale-, 부상 시 `PROTECT`는 media+·morale+ 등 배율 반환.
- `answerQuestion`: 효과 적용, `history`에 기록(최근 40건), 동일 톤 연속 카운트로 50% 페널티, `promise`가 있으면 `promises`에 추가.
- `getMetrics`: 4대 지표 현재값 반환.

- [ ] **Step 4: 테스트 통과 확인**

Run: `node tests/press-conference-test.js`
Expected: PASS

- [ ] **Step 5: 커밋**

```bash
git add src/gm-frontoffice.js tests/press-conference-test.js
git commit -m "feat(press): 기자회견 코어 엔진(상태·질문 생성·4대 지표 응답) 추가"
```

---

### Task 2: 트리거·쿨다운·대기열 — `processDaily` 스케줄러

**Files:**
- Modify: `src/gm-frontoffice.js`
- Test: `tests/press-conference-test.js`

**Interfaces:**
- Consumes: Task 1의 `buildBriefing`, `ensurePressState`.
- Produces:
  - `Press.processDaily(context)` → `{ created: [...], settled: [...] }`
  - `Press.notifyBigSigning(context, team, player, kind)` → `{ ok }`
  - `Press.MEDIA_DAYS` → `{ OPENING: "03-22", MIDSEASON: "07-16", DEADLINE: "07-31" }`

- [ ] **Step 1: 실패하는 테스트 추가**

정기 미디어데이 날짜 도달 시 `pendingBriefing` 생성·`mediaDayDone` 중복 방지, 돌발 트리거(연패 5/연승 5/빅사이닝/스타 부상/감독 갈등) 생성, 전역 쿨다운 3주·트리거별 6주·대기열 최대 2개, 기한 7일 미응답 시 자동 "묵묵히 준비" 처리를 검증한다.

- [ ] **Step 2: 테스트 실패 확인**

Run: `node tests/press-conference-test.js`
Expected: FAIL — `processDaily` 없음.

- [ ] **Step 3: `processDaily`·`notifyBigSigning` 구현**

- 정기 미디어데이: `MEDIA_DAYS` 날짜 매칭, `POSTSEASON`은 PS 진출 확정 시.
- 돌발 트리거: `team._recentResults` 연승/연패, 1위 탈환, OVR 82+ 6주+ 부상, `managerConflict.crisisStage>=1`/`mediaLeakProb>=0.25`, 공약 기한 7일 전.
- 쿨다운·대기열 상한·기한 미응답 자동 처리.

- [ ] **Step 4: 테스트 통과 확인**

Run: `node tests/press-conference-test.js`
Expected: PASS

- [ ] **Step 5: 커밋**

```bash
git add src/gm-frontoffice.js tests/press-conference-test.js
git commit -m "feat(press): 정기 미디어데이·돌발 브리핑 스케줄러(쿨다운·대기열) 추가"
```

---

### Task 3: 공약 정산·PR 위임·여론 주간 연동

**Files:**
- Modify: `src/gm-frontoffice.js`
- Test: `tests/press-conference-test.js`

**Interfaces:**
- Consumes: Task 1~2의 상태·브리핑.
- Produces:
  - `Press.settlePromises(context, team)` → `{ settled: [{ id, ok, deltas, headline }] }`
  - `Press.delegateBriefing(context, team, briefingId)` → `{ ok, deltas, headline }`
  - `Press.applyWeeklyMediaInfluence(context, team)` → `{ fanDelta }`

- [ ] **Step 1: 실패하는 테스트 추가**

공약 `WIN_PCT/POSTSEASON/YOUTH/STREAK_END` 성공·실패 정산(성공 fan+6/media+8/trust+4/morale+5, 실패 fan-8/media-10/trust-6/morale-4), PR 위임 효과 60%·공약 미설정, `applyWeeklyMediaInfluence`의 팬심 회복 `(mediaSentiment-50)/100*0.4` 및 위기 완충(여론≥70 ×0.7, ≤35 ×1.3)을 검증한다.

- [ ] **Step 2: 테스트 실패 확인**

Run: `node tests/press-conference-test.js`
Expected: FAIL — 해당 함수 없음.

- [ ] **Step 3: 공약 정산·PR 위임·주간 연동 구현**

- `settlePromises`: 기한 도달 공약을 조건 평가해 성공/실패 정산, `history`·뉴스에 기록.
- `delegateBriefing`: `prDelegate.style`별 톤 자동 선택, 효과 60%, 공약 미설정.
- `applyWeeklyMediaInfluence`: 위 수식대로 `fanRatio` 보정.

- [ ] **Step 4: 테스트 통과 확인**

Run: `node tests/press-conference-test.js`
Expected: PASS

- [ ] **Step 5: 커밋**

```bash
git add src/gm-frontoffice.js tests/press-conference-test.js
git commit -m "feat(press): 공개 공약 정산·PR 위임·여론 주간 연동 추가"
```

---

### Task 4: 시뮬레이션 훅 연결 (`gm-setup.js`)

**Files:**
- Modify: `src/gm-setup.js:3393-3397` (일일 루프), 주간 정산부, FA/트레이드 성사부
- Test: `tests/press-conference-test.js`

**Interfaces:**
- Consumes: `Press.processDaily`, `Press.applyWeeklyMediaInfluence`, `Press.notifyBigSigning`.
- Produces: 일일 `dailyEvents`에 `[기자회견]` 이벤트 추가.

- [ ] **Step 1: 통합 테스트 추가**

`GM.Setup.advanceDays(ctx, 1)` 호출 후 `dailyEvents`에 기자회견 이벤트가 포함되는지, 주간 정산 후 `fanRatio`가 여론에 따라 보정되는지 검증한다.

- [ ] **Step 2: 테스트 실패 확인**

Run: `node tests/press-conference-test.js`
Expected: FAIL — 훅 미연결.

- [ ] **Step 3: `gm-setup.js`에 훅 추가**

- 일일 루프의 `processDailyDiscipline` 호출 직후에 `gm.Press.processDaily(context)` 호출 → 반환 이벤트를 `dailyEvents`에 push.
- 주간 정산(`simulateKBOWeek`) 끝에서 유저 구단에 `applyWeeklyMediaInfluence` 호출.
- FA/트레이드 성사 시 `notifyBigSigning` 호출(연봉 10억+ 또는 OVR 82+ 이적만).

- [ ] **Step 4: 테스트 통과 확인**

Run: `node tests/press-conference-test.js`
Expected: PASS

- [ ] **Step 5: 커밋**

```bash
git add src/gm-setup.js tests/press-conference-test.js
git commit -m "feat(press): 일일/주간 시뮬레이션 훅·빅사이닝 알림 연결"
```

---

### Task 5: UI — 홍보실 탭·기자회견장 모달

**Files:**
- Modify: `src/gm-ui.js`, `index.html`
- Test: `tests/press-conference-test.js` (XSS), Playwright QA

**Interfaces:**
- Consumes: `Press.getMetrics`, `team.pressState`, `Press.answerQuestion`, `Press.delegateBriefing`.
- Produces: `#pressConfModal` 모달, 단장실 홍보실 탭 콘텐츠.

- [ ] **Step 1: XSS 방어 테스트 추가**

기자 이름·질문·선택지에 `<script>`/`<img onerror>`가 들어가도 `esc()`로 이스케이프되는지 검증한다.

- [ ] **Step 2: `index.html`에 모달 컨테이너·CSS 추가**

`#pressConfModal`(방송 침대 스타일: `LIVE` 배지·구단 로고·기자 매첨명·질문 카드·톤 버튼), `role="dialog" aria-modal="true"`.

- [ ] **Step 3: `src/gm-ui.js`에 렌더·이벤트 배선**

- `renderPressRoom()`: 대기 브리핑 카드, 공약 진행률, 4대 지표 바, 히스토리, PR 위임 성향 선택.
- `openPressConf(briefingId)`: 질문·톤 버튼 렌더, 응답 시 `answerQuestion` 호출 → `Fx.reveal` → 다음 질문/종료.
- ESC/배경 클릭은 "나중에 응답"으로만 닫힘.
- 단장실(`office`) 영역에 홍보실 서브 탭 추가.

- [ ] **Step 4: 빌드·동기화**

Run: `npm run build && npm run sync-tests && npm run build:check && npm run sync-tests:check`
Expected: 모두 PASS (18모듈)

- [ ] **Step 5: 커밋**

```bash
git add src/gm-ui.js index.html dist/kbo-gm.html tests/verify.html tests/press-conference-test.js
git commit -m "feat(press): 홍보실 탭·방송 스타일 기자회견장 모달 UI 추가"
```

---

### Task 6: 전체 검증·실화면 QA·최종 커밋

**Files:**
- Modify: 없음(검증만)

- [ ] **Step 1: 단위 테스트 전체**

Run: `node tests/press-conference-test.js && node tests/marketing-uniform-test.js && node tests/spring-camp-elite-cap-test.js`
Expected: ALL PASS

- [ ] **Step 2: 장기 시뮬레이션**

Run: `npm run verify:fast` (timeout ≥ 300000)
Expected: 필수 3스위트 PASS + 기준선 9/9 OK (특히 `OVR 85+ 인원` 18 유지)

- [ ] **Step 3: Playwright 실화면 QA**

개막 미디어데이 모달 → 톤 선택 → 지표 변동·뉴스·`Fx.reveal` 확인, 콘솔 에러 0건.

- [ ] **Step 4: 최종 커밋**

```bash
git add src/gm-frontoffice.js src/gm-setup.js src/gm-ui.js index.html dist/kbo-gm.html tests/verify.html tests/press-conference-test.js docs/STATE.md
git commit -m "test(press): 기자회견·여론 시스템 전체 검증 및 실화면 QA"
```
(검증에서 변경이 없으면 이 커밋은 생략하고 Task 5 커밋으로 마무리한다.)
