# 프로젝트 상태 (STATE)

> 이 파일은 **줄 번호를 쓰지 않습니다.** 근거는 `모듈 › 함수/심볼` 로 적습니다.
> 줄 번호는 코드가 바뀌면 즉시 무효가 되기 때문입니다(과거 인수인계 문서의 실패 원인).

최종 갱신: 2026-10-21

---

## 1. 검증 기준선 (실측)

| 항목 | 값 | 근거 |
|---|---|---|
| 자가진단(365일) | PASS · errors 0 | `npm run verify` |
| 배선감사(1,000회 = 52,000주) | allAssertionsPassed | `gm-balance.js › runWiringAudit1000` (Auditor) |
| 밸런스(8시즌×3) | err:null | `gm-balance.js › runBalanceCheck` |
| 검증 스위트 | 평균 **6/9**, 실행별 **3~8** | `docs/baseline.json` |
| **FA 원소속 잔류율** | **62.9~69.8%** 관측 (목표 65~70% · 판정 허용 55~78%) | `npm run verify` 게임플레이 지표 |
| 분리 무결성 | `dist` 가 `src` 와 동기 | `npm run build:check` |

**검증 스위트가 흔들리는 이유:** 9개 항목의 목표 구간이 전부 경계값이라 각 항목이 사실상 동전던지기입니다.
단일 실행의 통과 수로 판단하지 말고 분포로 판단하세요.

---

## 2. Node ↔ 브라우저 관계 (실측)

- **초기 컨텍스트 생성: 양쪽 완전 동일** — 선수명·OVR·연봉·로스터 27명·외국인·아시아쿼터까지 일치.
- **시즌 진행 집계: 서로 다름.** 양쪽 모두 고정 시드에서 각각 완벽 재현(난수 문제 아님).
- 배제한 원인: 저장소(IndexedDB/localStorage), 전역 `KBO_GM.context`, 부팅 워밍(컨텍스트 선생성), `gm-ui.js` 로드 여부.
- 남은 설명(*추정*): 확률을 임계값 비교로 판정하는 카오스적 시뮬레이션이라, 엔진별로 마지막 비트가 다른
  초월함수(`Math.pow` 등) 값 하나로도 궤적이 갈라진다. ECMAScript는 초월함수의 정확도를 규정하지 않는다.
- **운영 규칙:** `docs/baseline.json` 기준선은 **Node 대 Node** 비교 전용. 브라우저 실플레이 수치와 섞지 말 것.
  브라우저 경로는 `tests/verify.html` 로 확인.

---

## 3. 코드 지도

**심볼 목록은 `docs/CODE-MAP.md` 가 자동 생성합니다** — `npm run codemap`.
손으로 관리하지 않으므로 코드와 어긋나지 않습니다(모듈 수·줄 수·심볼 577개 + KBO_GM 네임스페이스).

아래는 코드에서 유추할 수 없는 **책임 요약**만 남긴다.

| 모듈 | 책임 |
|---|---|
| `gm-schema.js` | 도메인 코어(Player·Team·성장/노쇠·이름), `SALARY_SCALE`/`BUDGET_SCALE` 전역 |
| `gm-match-sim.js` | 1경기 시뮬레이터(타석 결과·라인업), 퓨처스→1군 적응 페널티 |
| `gm-weekly-sim.js` | 주간 진행(일정·팬심·부상·군 복무·6주 대체 외인·각종 트리거) |
| `gm-storage.js` | IndexedDB 저장/복원 + 구세이브 스케일 마이그레이션 |
| `gm-draft.js` | 신인 드래프트(11R)·순위 역순 지명·계약금표 |
| `gm-offseason.js` | FA 시장(등급·보상·잔류)·연봉 재계약·외국인 계약 |
| `gm-spring-camp.js` | 스프링캠프 장소/훈련 방향 |
| `gm-extensions.js` | 포스트시즌·CBT·상무·2차 드래프트·시설·보호명단 |
| `gm-setup.js` | 게임 초기 생성 + **2026 실제 초기 로스터**(유일한 부트스트랩) |
| `gm-economy.js` | 구단 재정(수익·운영비·주간 정산·장부 마감) |
| `gm-nonfa.js` | 비FA 다년계약·프랜차이즈 예외·CBT 산정액 |
| `gm-retro.js` | 트레이드 장부·시즌 회고·트레이드 시즌 상한 |
| `gm-balance.js` | 밸런스/검증 스위트(**Node 검증 러너의 데이터 원천**) |
| `gm-frontoffice.js` | 오늘의 할 일·리그 진단 지표 |
| `gm-ui.js` | 화면 렌더링·이벤트 배선 (**Node 검증에서 제외되는 유일한 모듈**) |

---

## 4. 열린 리스크 (우선순위)

| # | 항목 | 심볼 | 상태 |
|---|---|---|---|
| ~~R1~~ | ~~FA 개장시장 이적 0건~~ | `gm-offseason.js › runFAMarketSession` | ✅ **해결** — 아래 "R1 해결 기록" 참고 |
| R2 | **OVR 85+ ↔ OPS 0.900+ 구조적 결합** — 함께 움직여 동시 충족 불가 | `gm-schema.js › GROWTH`, 드래프트 잠재력 밴드 | 미해결 (목표치 재정의 필요) |
| R3 | **부트스트랩 2개** — 로비 배경은 구버전 경로를 타서 최신 기능(2026 실제 로스터 등)이 빠짐 | `gm-schema.js › initGMGameContext` vs `gm-setup.js › createGameContextSync` | 미해결 (`gm-ui.js` 부팅에서 호출) |
| R4 | **중복 템플릿** — `ROSTER_1G_TEMPLATE`, `ROSTER_2G_TEMPLATE` 가 schema/setup 양쪽에 존재 | `gm-schema.js`, `gm-setup.js` | 미해결 |
| R5 | §3-4 **FA 계약금 균등 안분** 미구현 (계약금 저장 필드 없음) | `gm-nonfa.js › capSalaryOf` | 코드에 `ponytail:` 주석으로 표기 |
| R6 | §3-2 **양도금 최초구단 반환** 미구현 (의무등록 승계만 구현) | `gm-extensions.js › processSecondaryDraftObligations` | 부분 구현 |
| R7 | **퓨처스→1군 할인 계수**(0.85 / 0.72)는 목표 스탯의 근사값, 별도 튜닝 안 됨 | `gm-match-sim.js › lgAdaptMul` | 근사 |
| R8 | **CI 없음** — 회귀 게이트가 로컬 수동 실행 | `tools/verify.mjs` | 미착수 |
| R9 | **시즌 내 지표 드리프트** — 같은 시즌 안에서 ERA 가 초반 과열 후 하락한다(48G 7.38 → 114G 5.64 → 144G 5.11, OPS 0.919 → 0.811 → 0.781). 8시즌 평균 검증은 이 현상을 가린다 | `gm-balance.js › computeLeagueStats`, `gm-weekly-sim.js` | 신규 발견 (리그 건강도 패널 작업 중 실측) |

---

### R1 해결 기록 (2026-10-21)

**증상:** "기록된 FA 타결이 전부 원소속 잔류, 개장시장 이적 0건" → FA·보상선수·CBT 제도가 죽은 것처럼 보였다.

**실제 원인:** 이적이 없던 게 아니라 **기록이 안 됐다.** `runFAMarketSession` 이 타결을 반환값
`signedContracts` 에만 담고 `context.faSignedHistory` 에 push하지 않아, 이력에는 우선협상 기간
잔류만 쌓였다(실제로는 매 시즌 11~26명이 개장시장에서 계약).

**수정:**
1. `runFAMarketSession` 끝에서 `signedContracts` 를 `faSignedHistory` 에 `phase:"OPEN"` 으로 push.
2. 측정이 정확해진 뒤 목표(잔류 65~70%)에 맞춰 `advanceToOpenFAMarket` 의 `baseRetainProb` 를 조정.
   실측 유효 잔류율 0.265 → 목표 0.52 가 되도록 약 1.96배(A 0.42→0.82 / B 0.35→0.69 / C 0.25→0.49).

**검증:** 4시즌 2회 실측 **69.1% / 69.8%** (목표 65~70%). `npm run verify` 에 잔류율 게이트를 넣어
`60~75%` 를 벗어나면 REGRESSION 으로 잡는다.

> 교훈: "제도가 죽었다"는 판단 전에 **측정 경로 자체를 의심**한다. 이번엔 계측 버그가 제품 버그로 보였다.

---

## 5. 매 세션 표준 절차

```
1. npm run build:check     분리 무결성(원본과 바이트 동일)
2. npm run verify          변경 전 기준선 확정  ← 반드시 먼저
3. 항목 1개 구현
4. npm run verify          회귀 없음 확인
5. git commit -m "<type>: <항목> (검증 X/9)"
6. 다음 항목 → 2번
```

- 1항목 = 1커밋 = 1검증. "일괄 진행"하더라도 항목별로 커밋을 쪼갠다.
- 항목마다 **인수 조건**을 먼저 적는다(예: "FA 이적률 30~35% / 필수 3스위트 녹색 / 검증 평균 유지").
- 의도한 변경으로 기준선이 이동하면 `npm run verify:update` 로 갱신하고 커밋 메시지에 남긴다.
