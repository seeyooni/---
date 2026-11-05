# 부서 팀장(프런트 부서장) 위임·보고 시스템 — 설계 스펙

- 날짜: 2026-11-05
- 상태: 설계(구현 전). 사용자 승인 후 구현 계획(writing-plans)으로 이행.
- 관련 파일: `index.html`, `src/gm-ui.js`, `src/gm-extensions.js`, `src/gm-frontoffice.js`, `src/gm-spring-camp.js`, `src/gm-schema.js`, `src/gm-storage.js`, (신설) `src/gm-dept-heads.js`

## 0. 배경 / 문제

- "한 눈에 파악"은 개선됐으나, **초기 브리핑이 팀 상태를 반영하지 않는다** — 5개 팀 표본에서 결정 대기함·비서 추천이 날짜(1/1)로만 생성되어 전 팀 동일했다. 구단주 목표(우승/상위권/리빌딩)가 달라도 첫 화면이 같다.
- 반복 클릭 부담이 크다 — 연봉 재계약(60명)·FA 입찰(20명)·드래프트 지명(11R) 등 매 시즌 되풀이되는 운영 업무를 단장이 전부 손으로 눌러야 한다.
- 단장의 "인선"이라는 정체성이 약하다 — 감독/코치 선임은 있으나, 프런트 부서장(실무 책임자) 계층이 없다.

## 1. 목표 / 성공 기준

1. **매 시즌 첫 업무 = 관련 부서 팀장 임명.** 결정 대기함 최상단에 필수로 뜬다.
2. **인선이 전략이 된다** — 팀장의 성향·핵심능력치가 담당 부서 결과를 바꾼다.
3. **부담 감소** — 위임된 부서는 기본안이 자동 처리되고, 단장은 **예외만** 판단한다(예외 관리형).
4. **시즌 중 교체 가능** — 언제든 해임/재선임.
5. **소프트락 없음 유지** — 팀장을 임명하지 않아도 진행은 막히지 않는다(미처리 시 기본 인선 자동).
6. **회귀 불변** — `npm run verify`(3회)·`docs/baseline.json` 대조를 흔들지 않는다(결정론 유지).

## 2. 범위

- **핵심 3부서:** `contracts`(계약·연봉) · `scouting`(스카우팅) · `trade`(트레이드).
- **제외(후속 확장):** 육성·2군, 구단 운영·시설, 전력분석. 각 부서는 이후 같은 패턴으로 추가한다.
- 기존 "비서에게 맡기기"(태스크 단위)는 그대로 두고, 팀장은 이를 **부서 단위로 일반화**한다.

## 3. 기존 장치 (재사용 대상 — 탐색 결과)

- `GM.Assistant.executeAssistantQuickAction(context, taskId)` — 태스크별 **기본안 실행기**. `gm-ui.js`의 `data-assistant-quick-task` 핸들러가 호출.
- `Extensions.generateDailyBriefing(context)`(`getTodayTasks` 래퍼) — `{ mustDo, recommended, totalCount }` 생성. 태스크 필드: `id, priority, badge, title, desc, targetTab, targetSubTab, quickActionLabel`.
- `FrontOffice.organizeBriefing(context, briefing)` → `{ oneOff, watch, advice, hiddenCount }`. `ONE_OFF_TASKS`, `snooze`/`firstSeen` 회전.
- 태스크 id(부서 매핑 대상):
  - 계약·연봉: `STOVE_LEAGUE_RENEWAL_FA`, `PROTECTION_LIST_SUBMIT`
  - 스카우팅: `DRAFT_WEEK`, `SCOUT_DISPATCH_CHECK`, `FOREIGN_6WK_ACTION`
  - 트레이드: `AI_TRADE_OFFER`
  - (범위 밖, 후속) `CALLUP_RECOMMENDATION`, `FUTURES_DEV_ASSIGN`, `FACILITY_INVEST_REC`, `MORALE_TRADE_DEMAND`
- `team.ownerExpectation = { archetype: PRESTIGE|MONEYBALL|REBUILD, archetypeLabel, goalTitle, targetRank }` — `gm-setup.js`(초기), `gm-spring-camp.js`(시즌 갱신).
- `team.coachingStaff` + `Extensions.MANAGER_ARCHETYPES` — 선임 UI·데이터 모델의 본보기.
- `FrontOffice.seededRoll(key)` — 재현 가능한 해시 롤(후보 생성·예외 판정에 사용 → 결정론 유지).
- `Extended.generateDailyBriefing` 내 `mustDoBlockingVerified` — 필수 태스크 블로킹 능력(참고).
- `gm-spring-camp.js` 시즌 리셋 구간(구단주 신임/목표 갱신) — **시즌 시작 트리거** 지점.

## 4. 데이터 모델

`team.frontOffice` (신설, 세이브 마이그레이션 필요):

```
team.frontOffice = {
  heads: {
    contracts: Head | null,
    scouting:  Head | null,
    trade:     Head | null
  },
  candidates: { contracts: [Head], scouting: [Head], trade: [Head] }, // 시즌마다 갱신
  season: <number> // 후보/계약이 갱신된 시즌 키 (재생성 판단)
}

Head = {
  id, name, dept,
  archetype,          // 성향 키
  skill,              // 핵심능력치 (예: negotiation/eye/network), 0~100
  salaryManwon,       // 연봉(운영비 반영)
  years, appointedDate,
  stats: { handled: 0, exceptions: 0 } // 보고용 누적
}
```

**성향·능력치 (부서별)**

| 부서 | 성향(archetype) | 핵심능력치(skill) | 효과 |
|---|---|---|---|
| 계약·연봉 | 공격적 FA / 합리 재무 / 데이터 가성비 | 협상력(negotiation) | 기본안의 방향 + 오버페이 억제 |
| 스카우팅 | 전방위 / 숨은 보석 / 안전 지명 | 안목(eye) | 지명·파견 정확도(오차 축소) |
| 트레이드 | 윈나우 / 자산·지명권 / 균형 | 네트워크(network) | 트레이드 조건·오퍼 품질 |

## 5. 선임 / 교체

- **계약 = 시즌 단위(1년).** 매 시즌 초 `gm-spring-camp.js`의 시즌 리셋에서 `frontOffice.heads` 계약이 만료되고 후보 풀이 갱신된다.
- **시즌 첫 필수 업무:** 태스크 id `APPOINT_HEADS`(신설) — 결정 대기함 **최상단 필수**. `quickActionLabel = "기본 인선 자동 임명"`.
  - 강제도(합의): **최상단 필수 + 미처리 시 자동.** 진행은 막지 않는다. 시즌 첫 주를 넘기면 시스템이 기본 인선으로 자동 임명(기존 "마감 자동처리"와 일관).
- **후보 풀:** 부서별 3명. `seededRoll` 기반 결정론 생성(연도·시즌·부서 키) → 매 시즌 갱신.
- **선임:** 즉시 적용. 팀장 연봉은 운영비로 예산에서 차감.
- **교체(해임):** 잔여계약 기반 위약금(= 잔여계약 × 연봉 × 근사비율) 차감 + 구단주 신임 소폭 하락. 시즌 중 언제든 가능.
- **화면 위치:** `코칭스태프` 탭에 **"프런트 부서장" 면** 신설(성향/능력/연봉/계약/후보 카드). 부서별 [선임/교체] 버튼.

## 6. 위임 동작 (예외 관리형)

- **시점:** 주간 진행(`+1주`/`+4주`) 시, 팀장이 있는 부서의 미처리 태스크 중 **기본안 범위**인 것을 `executeAssistantQuickAction(ctx, id)`로 자동 처리.
- **기본안 범위(자동 허용):** 연봉 재계약, 스카우트 파견, 드래프트 위임 지명, 보호명단 기본 구성 등 **되돌릴 수 있는** 정형 업무.
- **자동 금지(항상 예외로 보고):** 선수 방출, 트레이드 성사, 스타/핵심선수 이적, 대형 계약금 지출 등 **되돌릴 수 없거나 큰 가치**의 결정.
- **능력치/성향의 영향(상한 있음):**
  - 기본안 품질: 오버페이 억제·지명 정확도·트레이드 조건을 소폭 개선(예: 협상력에 비례해 계약금 −0~5%).
  - 예외 임계값: 능력치가 높을수록 예외 보고가 적다(더 많이 자동 처리).
- **예외 규칙(계약 예시):** 여유예산 초과 · 경쟁균형세 상한 92%+ · 요구액 리그 상위 X% · 핵심선수 이탈 위험.
  - 예외로 올라온 항목은 결정 대기함에 표시되며, 단장이 직접 처리하거나 재위임한다.

## 7. 보고 표면

- **단장실 홈 "부서 보고" 스트립(3줄):** 부서 · 팀장 · 이번 주 처리 n건 · 예외 m건 · 상태 배지. 클릭 = 그 부서 화면.
- **알림함**에도 적재(주간 요약).
- **미임명 부서:** "미임명 — 이 부서의 반복 업무는 단장에게 그대로" 로 표시(위임 유인).

## 8. 팀 상태 기반 브리핑 (핵심 아이디어)

- 입력: `ownerExpectation.archetype`(PRESTIGE / MONEYBALL / REBUILD) × 전력 단계(1군 OVR·직전 순위).
- 출력: 부서별 첫 줄(팀장 보고)·결정 대기함 최상단·후보 추천.
  - PRESTIGE → FA 공격·즉전력 트레이드·베테랑 보강.
  - MONEYBALL → 가성비 재계약·방출 정리·효율 육성.
  - REBUILD → 드래프트/유망주·자산(지명권) 트레이드.
- 결과: 같은 날짜라도 구단마다 첫 화면이 달라진다("이 구단의 단장이 된" 감각).

## 9. 안전장치

- **결정론 유지:** 후보 생성·예외 판정·자동 처리는 `seededRoll` 기반. 새 난수원을 추가하지 않는다 → `verify`/baseline 불변.
- **되돌릴 수 없는 행동은 절대 자동 처리하지 않는다**(항상 예외).
- **소프트락 없음:** 미임명/미처리 시 자동 기본 인선·처리.
- **능력치 효과 상한:** 밸런스 영향이 소폭이 되도록 계수 상한을 둔다.

## 10. 검증 계획

- **단위/로직:**
  - 부서별 태스크 → 팀장 매핑.
  - 기본안 범위 판정(자동 vs 예외).
  - 시즌 리셋 시 계약 만료·후보 갱신·`APPOINT_HEADS` 생성.
- **브라우저(실플레이 경로):**
  - 시즌 초 결정 대기함 최상단에 `APPOINT_HEADS` 노출.
  - 선임 → 부서 보고에 처리/예외 표시.
  - 시즌 중 교체 → 위약금·신임 반영.
  - 미처리로 주 진행 → 자동 기본 인선.
- **회귀:** `node tools/verify.mjs`(3회) PASS, `docs/baseline.json` 대조, `uicheck`(구조·대비·console·aria).

## 11. 열린 리스크 / 후속

- **밸런스:** 능력치가 기본안을 개선하면 리그 균형에 미세 영향 → 계수 상한 + verify로 확인.
- **코드 크기:** `gm-extensions.js`(5.6k줄)·`gm-ui.js`(9.8k줄)가 이미 거대 → **새 모듈 `src/gm-dept-heads.js`로 분리**(IIFE + `KBO_GM.DeptHeads`).
- **세이브 마이그레이션:** `gm-storage.js` `hydrateContext`에 `frontOffice` 기본값 주입(구 세이브 호환).
- **후속 확장:** 육성/구단 운영/코칭 부서를 같은 패턴으로 추가.
