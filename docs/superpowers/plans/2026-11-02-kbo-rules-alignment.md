# KBO 규약 정합 + 코칭스태프 확장 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 게임 엔진의 규정 수치를 실제 KBO 규약(경쟁균형세 30/50/100%·외국인 $4M/$1M/+$10만·엔트리 29→30→34·FA 145일+IL 30일·지명권 3년)에 정합하고, 2026 실제 코칭스태프(10개 구단 실명)를 신규 직책 체계·효과와 함께 반영한다.

**Architecture:** 기존 모듈 경계 유지 — 재정(gm-extensions·gm-offseason·gm-setup), 로스터(gm-schema·gm-setup·gm-weekly-sim), 코치(gm-setup 시드 → gm-schema 배열 → gm-match-sim·weekly-sim·spring-camp 효과 → gm-ui 표시). 각 조각은 기존 검증 파이프라인(EGO + uicheck + verify + build/sync/codemap)을 독립 통과하며 1조각=1커밋.

**Tech Stack:** 순수 JS(ES 모듈, KBO_GM 네임스페이스) · node 빌드(tools/build.mjs) · EGO 검증 라운드(SPACE `kbo-gm-legacy1`, round-45부터) · uicheck(tools/uicheck.mjs) · verify(npm run verify).

**Spec:** `docs/superpowers/specs/2026-11-02-kbo-rules-alignment-design.md` (+ 데이터 `docs/research/extracted/kbo_coaches_2026.md`)

## Global Constraints

- `npm` 출력 **파이프 금지**(EPIPE — 인수인계 13 §6 규칙 1).
- 한글 UI 앵커를 node 스크립트로 치환 금지 — 코드 구조 앵커 사용, 직후 `node --check` + grep(규칙 2).
- uicheck update/no-update 라운드 파일 분리(규칙 3). 375는 정보 전용, 하드 게이트는 768·1280.
- `docs/baseline-ui.json` — 의도 diff가 있을 때만 update 라운드로 갱신. `docs/baseline.json` — 2-B(FA 145일)·3-A(피치클락) 등 시뮬 결과 이동 시에만 사유 기록 후 갱신.
- 단위: 만원. 환율 1달러=1,350원 (외국인 규약 기존 주석 유지) — $1M=135,000만원, $4M=540,000만원, $10만=13,500만원.
- 순수 데이터·문구 외 로직 변경은 해당 조각의 EGO 라운드로 실측 증명.
- 생성물(`dist/kbo-gm.html`·`docs/CODE-MAP.md`·`tests/verify.html`)은 커밋 동봉.
- 저작권 주석(`gm-schema.js`·`gm-spring-camp.js` "100% 가상 이름")은 실명 반영 사유(사용자 지시 2026-11-02)로 갱신.

## Review Focus

1. **외국인 유저 제시액이 상한을 넘을 때** — 계약 총액이 조용히 축소되고 합산 잔여가 음수가 되어선 안 된다. (Task 2 probe: 상한 초과 제시 → 클램프 + 결과 문서 금액 일치)
2. **엔트리 경계일(8/24↔8/25, 올스타 브레이크 종료일)** — 전환일 정확히 한도가 바뀌고, 확대 기간 초과 인원은 강등 보정된다. (Task 3 probe)
3. **FA 자격 144/145일 경계 + IL 31일** — 145 미만은 +1시즌 불가, IL은 30일까지만 소급. (Task 4 probe)
4. **지명권 연도(당해+2년 밖)** — 3년 초과 지명권 양도 차단, 과거 양도 기록과 충돌 없음. (Task 5 probe)
5. **미확인 코치 공석** — 기아 1군 QC·2군 감독 등 공석에서도 기본 보너스로 크래시 없이 동작. (Task 7 probe)

---

### Task 1: 경쟁균형세 제재율 30/50/100% 정정 (1-A)

**Files:**
- Modify: `src/gm-extensions.js` — `LUXURY_TAX_TIERS`, `evaluateLuxuryTaxAndPenalties` 주석, 자가검증 어설션 "(9) 경쟁균형세 2회 연속 초과…"
- Modify: `src/gm-ui.js` — 도움말 "3-2. 전력 평준화 제도" 문구, CBT 심사 소식 문구
- Modify: `src/gm-setup.js` — 12/10 심사 완료 메시지
- Modify: `src/gm-frontoffice.js` — 캘린더 "경쟁균형세 심사" 행·12월 조언 문구
- Modify: `src/gm-ai-gm.js` — 제재 관련 주석

**Interfaces:**
- Produces: `LUXURY_TAX_TIERS = [{streak:1,rate:0.3,pickDrop:0},{streak:2,rate:0.5,pickDrop:0},{streak:3,rate:1.0,pickDrop:9}]` — `getDraftOrder`(gm-draft)와 `runFAMarketSession`(Task 8)가 소비.
- 근거 주석: "2025-09-24 제2차 이사회 개정(조선일보): 1회 30% · 2회 연속 50%(지명권 하락 폐지) · 3회 연속 100% + 다음 1R 9단계 하락".

- [ ] **Step 1:** `LUXURY_TAX_TIERS` 3단계 교체 + 주석 갱신 (기존 30/100/100·2회 drop9 제거)
- [ ] **Step 2:** 자가검증 어설션 갱신 — 2회 연속 초과: `fine = overage*0.5`, `pickDrop === 0` / 3회: `fine = overage*1.0`, `pickDrop === 9` (gm-extensions 자가검증 (9))
- [ ] **Step 3:** 문구 전파 — "2회 연속 100%" 표기 전부 "2회 연속 50% · 3회 이상 100% + 1R 9단계 하락"으로 (`grep "2회" src`로 전수 확인: gm-ui 2곳·gm-setup 1곳·gm-frontoffice 2곳)
- [ ] **Step 4:** EGO round-45 probe — 테스트 구단 페이롤을 상한+100억으로 세팅, `evaluateLuxuryTaxAndPenalties`를 streak 1/2/3으로 3회 호출: fine 비율 0.3/0.5/1.0, pickDrop 0/0/9, `luxuryTaxHistory` streak 누적 확인
- [ ] **Step 5:** `node --check` 변경 파일 전부 + `npm run verify`(기준선 대조 전 항목 OK) + `npm run build` + `node tools/sync-tests.mjs` + `npm run codemap` (파이프 금지)
- [ ] **Step 6:** uicheck no-update 라운드(별도 파일) — 변화 0
- [ ] **Step 7:** Commit `feat(rules): 경쟁균형세 제재율 2025-09 개정 반영 — 30/50/100%·3회부터 1R 9단계 하락`

### Task 2: 외국인 비용 규약 — 합산 $4M·신규 $1M·재계약 연차당 +$10만 (1-B + 1-C)

**Files:**
- Modify: `src/gm-schema.js` — Player `foreignAcquiredFee` (init ?? 0)
- Modify: `src/gm-offseason.js` — `processForeignPlayerContracts`(재계약 블록·`signFromNPBPool`·정식 교체 브랜치), 신규 함수 `getForeignCapLimit(team, context)`
- Modify: `src/gm-setup.js` — [시스템 7] 6주 대체 외인 단기 계약 총액 상한
- Modify: `src/gm-ui.js` — 외국인 계약 면: 상한·잔여 한도 표시

**Interfaces:**
- Produces: `getForeignCapLimit(team, context) -> number(만원)` = `540000 + 13500 × Σ max(0, (currentYear − teamSinceYear + 1) − 1)` (재계약 보유 외국인만, 아시아쿼터 제외). `KBO_GM.Offseason`에 노출(UI 소비).
- 외국인 연간 비용 = `p.salary + (p.foreignAcquiredFee || 0)`; 신규 영입 시 `foreignAcquiredFee = buyoutFee` 기록.
- 신규(1년차) 게이트: `contractSalary + buyoutFee ≤ min(135000, 합산 잔여)` — 초과 시 salary 기준 비율 축소(1년차 풀 가격 cap).
- 6주 대체: 단기 계약 총액 = `min(기존 산식, 202500)` ($150k).

- [ ] **Step 1:** `getForeignCapLimit` 구현 + `processForeignPlayerContracts` 합산 계산을 `salary + foreignAcquiredFee`로 교체 (기존 `FOREIGN_SALARY_CAP_MANWON` 상수는 함수 내부로 흡수, 규약 주석 유지)
- [ ] **Step 2:** `signFromNPBPool` — 신규 $1M 게이트 + `foreignAcquiredFee` 기록; 정식 교체 브랜치 동일 게이트 경유 확인
- [ ] **Step 3:** 재계약 블록 — 제시/자동 인상액이 `합산 잔여` 초과 시 클램프 + 결과 문서에 한도 표기
- [ ] **Step 4:** [시스템 7] 6주 대체 외인 — 단기 계약 총액 `min(기존 산식, 202500)` 상한
- [ ] **Step 5:** UI — 외국인 계약 면에 `상한(합산) / 현재 / 잔여` 한 줄 표시(`getForeignCapLimit` 경유, 포맷은 기존 fmtMoney)
- [ ] **Step 6:** EGO round-46 probe — ①풀 가격 후보($900k) 신규 영입 → salary+fee ≤ 135,000 ②재계약 2년차 1명 보유 → 한도 553,500 ③상한 초과 제시 → 클램프·잔여 ≥ 0 ④유저 구단 결과 문서 금액=실제 계약액 ⑤6주 대체 총액 ≤ 202,500
- [ ] **Step 7:** verify + build + sync + codemap + uicheck(외국인 면 구조 — 하드 게이트 0) + Commit `feat(rules): 외국인 비용 규약 — 합산 $4M(계약금·이적료 포함)·신규 $1M·재계약 연차당 +$10만`

### Task 3: 1군 엔트리 시기별 정원 29→30→34 (2-A)

**Files:**
- Modify: `src/gm-setup.js` — `getEntryLimits(context)` 신설([시스템 6] 인근), 이동 래퍼·자가진단([PART 검증] 엔트리 정원) 교체
- Modify: `src/gm-schema.js` — `Team` 엔트리 이동 setStatus 게이트
- Modify: `src/gm-extensions.js` — 드래프트 편입·콜업 보정·오늘의 할 일 콜업
- Modify: `src/gm-offseason.js` — FA/외국인/보상선수 1군 편입 정원 체크
- Modify: `src/gm-spring-camp.js` — 승격·강등 정원
- Modify: `src/gm-frontoffice.js` — `WATCH_ENTRY`·3월 조언 문구
- Modify: `src/gm-ui.js` — 재등록 카운트 등 정원 문구
- Modify: `src/gm-match-sim.js` — `buildMatchLineup` 투수 풀 `play − 9` 한도

**Interfaces:**
- Produces: `getEntryLimits(context) -> {register, play}` — 정규 `{29,27}` / 올스타 브레이크 종료일~8/24 `{30,28}` / 8/25~시즌 종료 `{34,32}`. 올스타 종료일은 `gm-frontoffice.js` 일정 테이블의 올스타 행 기준 산출(올스타 주 다음 월요일). 비정규 시즌(스토브 등)은 `{29,27}`.
- `KBO_GM.Setup.getEntryLimits` 노출(타 모듈 소비). 기존 매직넘버 28/29 체크 전부 교체, "28명" 문구는 "정원" 표기로.

- [ ] **Step 1:** `getEntryLimits` 구현 + 노출 (경계일 상수: `ENTRY_EXPANDED_START = "08-25"`)
- [ ] **Step 2:** 소비처 전파 — grep `roster1G.length` + `28명` 전수 순회, 정원 체크·문구 교체 (Task Files 목록이 체크리스트)
- [ ] **Step 3:** `buildMatchLineup` — 투수 풀 상한 `limits.play − 9`
- [ ] **Step 4:** 자가진단 어설션 — 고정 `≤29` → `≤ getEntryLimits(ctx).register` (시기별)
- [ ] **Step 5:** EGO round-47 probe — ①4월: 등록 29명 한도·30명 차단 ②브레이크 직후: 30명 허용 ③8/24: 30명·8/25: 34명 허용·35명 차단 ④확대 기간 34명 유지 중 시즌 종료 후 29명 복귀 ⑤match-sim 투수 수 ≤ play−9
- [ ] **Step 6:** verify + build + sync + codemap + uicheck(문구 변경 — no-update 변화 0 기대, 의도 diff 시 update) + Commit `feat(rules): 1군 엔트리 시기별 정원 — 29/27 → 30/28(브레이크 후) → 34/32(8/25 확대)`

### Task 4: FA 자격 145일 등록일수 + IL 30일 소급 (2-B)

**Files:**
- Modify: `src/gm-schema.js` — Player `ilDaysThisSeason` (init ?? 0)
- Modify: `src/gm-weekly-sim.js` — 주간 루프(2차 드래프트 의무등록 누적 호출 지점과 같은 주간 정산)에 FA 등록일수 누적
- Modify: `src/gm-offseason.js` — `processSalaryRenewals`의 faYears +1 지점에 145일 게이트
- Modify: `src/gm-spring-camp.js` — 리셋 지점에 `ilDaysThisSeason = 0` 동행
- Modify: `src/gm-extensions.js` — 자가검증 어설션 추가

**Interfaces:**
- Produces: 주간 정산 규칙 — `status === "1GUN"` → `serviceDaysThisYear += 7`; IL/재활(`p.injury.active` 또는 REHAB) → `ilDaysThisSeason += 7` (2군일 때 0).
- FA 연차 규칙: 시즌 종료 `faYears +1`은 `serviceDaysThisYear + min(30, ilDaysThisSeason) >= 145`일 때만. 고졸 8/대졸 7 구분은 기존 faYears 추정 관행 유지(신규 필드 없음).
- 리스크 핸들: verify FA 잔류율(목표 65~70% pooled) 측정 — 이동 시 사유 기록 후 `docs/baseline.json` 의도 갱신.

- [ ] **Step 1:** 필드·누적·게이트 구현 (schema → weekly-sim → offseason → spring-camp 순)
- [ ] **Step 2:** 자가검증 어설션 — 1군 상주 선수 시즌 후 faYears +1, 시즌 내내 2군 선수 +0, IL 30일 소급 반영(31일 초과분 미인정)
- [ ] **Step 3:** EGO round-48 probe — ①145일 경계(144 vs 145) ②IL 40일 선수 소급 30일 ③스프링캠프 리셋 후 0
- [ ] **Step 4:** verify 1런 — FA 지표 이동 여부 실측 기록(이동 시 baseline 의도 갱신 별도 커밋)
- [ ] **Step 5:** build + sync + codemap + Commit `feat(rules): FA 자격 1군 등록일수 145일 + IL 30일 소급 합산`

### Task 5: 신인 지명권 트레이드 3년 이내 제한 (2-C)

**Files:**
- Modify: `src/gm-setup.js` — 트레이드 협상실(다대다 카드) 라운드 선택·실행부, `tradedPicks` push에 `draftYear` 기록
- Modify: `src/gm-draft.js` — `getPickHolder`가 `draftYear` 기준으로 양도 반영
- Modify: `src/gm-ui.js` — 협상실 지명권 선택 UI에 연도 표기(당해~+2년만 선택 가능) + 규약 문구 1줄

**Interfaces:**
- Produces: `tradedPicks[]` 항목에 `draftYear`(양도 시점 기준 당해~+2년만 유효). `getPickHolder(context, year, round)`는 `tradedPicks`에서 `draftYear === year`인 레코드만 체인 따라감.
- 규약 문구: "양도 가능한 신인 지명권은 최대 3년 이내(당해~2년 후)입니다."

- [ ] **Step 1:** 협상실 — 라운드 → `draftYear` 매핑(당해 드래프트부터 +2년까지 3개 선택지), 초과 선택 차단 + 문구
- [ ] **Step 2:** 실행부·`tradedPicks`에 `draftYear` 기록, `getPickHolder` 연도 필터
- [ ] **Step 3:** EGO round-49 probe — ①양도 2R(당해) → 드래프트 반영 ②+2년 지명권 양도 → 3년 후 드래프트에서 원구단 행사 ③3년 초과 선택 차단
- [ ] **Step 4:** verify + build + sync + codemap + uicheck(협상실 구조) + Commit `feat(rules): 신인 지명권 트레이드 3년 이내 제한`

### Task 6: 2차 드래프트 의무등록 미이행 ↔ 감독 갈등 (2-D)

**Files:**
- Modify: `src/gm-extensions.js` — `processSecondaryDraftObligations` 원소속 복귀 분기에 갈등 이벤트 1건

**Interfaces:**
- Consumes: 기존 갈등 시스템(`buildManagerConflictTowerHtml` 데이터 소스 — gm-extensions 감독 갈등 상태)·`coachingStaff.manager.style === "윈나우"`.
- Produces: 유저 구단 의무등록 미이행 복귀 발생 + 윈나우 성향 감독 → 감독 신임(갈등) 수치 상승 + 소식 1건("단장이 데려온 선수를 왜 2군에 방치…"). AI 구단은 소식만.

- [ ] **Step 1:** 복귀 분기에 이벤트 추가(윈나우 감독일 때만 갈등 +, 타 성향은 소식만)
- [ ] **Step 2:** EGO round-50 probe — ①미이행 복귀 발생 → 윈나우 감독 구단 갈등 상승·소식 존재 ②데이터/육성 성향 → 갈등 0
- [ ] **Step 3:** verify + build + sync + codemap + Commit `feat(rules): 2차 드래프트 의무등록 미이행 시 윈나우 감독 갈등 연동`

### Task 7: 2026 실명 코칭스태프 시드 + 스키마·페이롤 (C-1 + C-2)

**Files:**
- Modify: `src/gm-setup.js` — `COACHING_STAFF_SEED` 테이블(10개 구단, `docs/research/extracted/kbo_coaches_2026.md` 전수 변환) + 초기화 적용 지점(구단 생성 후), 외국인 실명 테이블 인근 배치
- Modify: `src/gm-schema.js` — Team `coachingStaff.coaches[]`(group·title·name·role·salary), `pitchingCoach`/`hittingCoach` 파생, `getPayroll`에 coaches 합산 포함, 저작권 주석 갱신
- Modify: `src/gm-spring-camp.js` — 후보 풀 주석 갱신(가상 후보는 교체 가능 풀로 유지), manageCoachingStaff가 coaches[] 존중

**Interfaces:**
- Produces: `coachingStaff = { manager, coaches: [{group:"1군"|"2군"|"육성/재활", title:"공시 직책", name, role, salary}], pitchingCoach(파생), hittingCoach(파생) }`. role 키: `bench/pitching/bullpen/hitting/hitting2/defense/base/outfield/battery/qc/analysis/rehab/futuresMgr/futures/dev/rehab2/strength` (매칭 못한 직책은 role:"staff" — 표시 전용).
- 기아 시드(병합 확정): 이범호(감독)·손승락(수석)·이동걸(투수)·김지용(불펜)·김주찬(타격)·조승범(타격보조)·박기남(수비)·고영민(작전주루)·김연훈(외야·주루)·이해창(배터리)·진갑용(퓨처스 감독)·타카하시 켄·박정배(퓨처스 투수)·홍세완(퓨처스 타격)·김민우(퓨처스 수비)·박호일(퓨처스 작전주루)·정범모(퓨처스 배터리)·김석연(전력분석)·최희섭(전력군 타격)·이상화(전력군 투수)·서덕원(재활).
- "미확인" 직책 → 공석(채우지 않음). 컨디셔닝·스트렝스·트레이닝 → role:"staff"(표시 전용).
- 연봉 등급 추정: 감독 5~7억·수석 1.5~2.5억·코치 1~2억 — title 기반 `coachSalaryOf(title)`.

- [ ] **Step 1:** `COACHING_STAFF_SEED` 데이터 작성(10개 구단 전수 — 조사 문서 표 기반, teamId 매핑) + 구단 초기화에 적용
- [ ] **Step 2:** 스키마 — `coaches[]` 수용 + pitching/hitting 파생 + `getPayroll` 합산 + 주석 갱신
- [ ] **Step 3:** EGO round-51 probe — ①10개 구단 manager + coaches≥5 존재 ②기아 김지용 불펜코치·정범모 퓨처스 배터리 ③pitchingCoach/hittingCoach 파생 정합 ④getPayroll = 선수 + 코치 합산 ⑤미확인 공석 크래시 0(기본 보너스)
- [ ] **Step 4:** verify + build + sync + codemap + Commit `feat(coach): 2026 KBO 실명 코칭스태프 시드 — 10개 구단 + coaches[] 스키마·페이롤`

### Task 8: 코치 효과 확장 (C-3)

**Files:**
- Modify: `src/gm-match-sim.js` — 수석 전체 곱(기존 `mgrBuff` 경로), 작전주루 주루사 감소, 배터리 도루저지 상승
- Modify: `src/gm-weekly-sim.js` — 재활코치 부상 복귀 주차 단축 확률
- Modify: `src/gm-schema.js` — 전력분석코치 `scoutError` 폭 축소(`updateScoutingReport` 경유)
- Modify: `src/gm-spring-camp.js` — 퓨처스·전력군 타격/투수 코치 성장 보정(기존 coachMul 경로 확장)
- Modify: `src/gm-extensions.js` — 자가검증 어설션

**Interfaces:**
- Produces: 보너스 헬퍼 `coachBonusOf(team, role) -> number`(없으면 1.0, 수석 있으면 ×1.02). 폭: 주루사 ×0.97·도루저지 ×1.03·복귀 주차 단축 확률 +10%p·scoutError 폭 ×0.95·2군 성장 ×1.02 — 전부 ±3% 내.
- 기존 `pitchingCoach.trainBonus` 등 소비처 무변경(파생 슬롯이 값 전달).

- [ ] **Step 1:** `coachBonusOf` 헬퍼(gm-schema Team 메서드) + 수석 곱
- [ ] **Step 2:** 5효과 적용(각 소비처 1~3줄) — anchor: 주루사/도루 판정(match-sim), 복귀 차감(weekly-sim 300번대), scoutError 산출(schema), coachMul(spring-camp)
- [ ] **Step 3:** 자가검증 — 코치 유무로 값 변위 확인
- [ ] **Step 4:** EGO round-52 probe — 효과별 A/B 실측(코치 제거 시 1.0 복귀)
- [ ] **Step 5:** verify(밸런스 8시즌 — 지표 이동 시 사유 기록) + build + sync + codemap + Commit `feat(coach): 코치 직책별 효과 확장 — ±3% 보너스`

### Task 9: 코칭스태프 UI (C-4)

**Files:**
- Modify: `src/gm-ui.js` — 감독 면("영향")에 코칭스태프 명단 표(group별: 1군/2군·퓨처스/육성·재활 — 직책·이름·연봉·역할 요약)
- Modify: `index.html` — 감독 면 패널 컨테이너(기존 구조 재사용, 신규 서브면 없음)

**Interfaces:**
- Consumes: `coachingStaff.coaches[]`(Task 7), `coachSalaryOf` 포맷 — 기존 fmtMoney.
- Produces: 표만 추가 — 인선 조작은 기존 스프링캠프 패널(`manageCoachingStaff`) 그대로.

- [ ] **Step 1:** 표 렌더러 추가 + 빈 면 문구(공석: "미확인")
- [ ] **Step 2:** EGO round-53 probe — 표 도착·그룹 분류·공석 표기·딥링크(스프링캠프→감독 면) 정합
- [ ] **Step 3:** verify + build + sync + codemap + uicheck(하드 게이트 0) + Commit `feat(coach): 감독 면 코칭스태프 명단 표`

### Task 10: 최종 리뷰 + 문서 마감

**Files:**
- Modify: `docs/STATE.md` — 구현 55~62 (조각별)
- Create: `docs/인수인계_다음세션_15.md`
- Review: `git diff <첫 조각 부모>..HEAD` 서브에이전트 리뷰 → Critical/Important 픽스

- [ ] **Step 1:** 서브에이전트 리뷰(규정 수치·게이트 누락·문구 잔존 "2회 연속 100%"/"28명" 검색 포함)
- [ ] **Step 2:** 픽스 커밋(있으면) + 재검증(verify + uicheck)
- [ ] **Step 3:** STATE·인수인계 15 작성 + 문서 커밋
- [ ] **Step 4:** 사용자 플레이 확인 요청 (①12/10 CBT 심사 문구 ②외국인 계약 한도 표시 ③8월 엔트리 확대 체감 ④감독 면 코칭스태프 표 ⑤FA 자격 공시 명단 크기)
