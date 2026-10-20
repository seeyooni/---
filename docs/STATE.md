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
| 검증 스위트 | 평균 **5.6/9**, 실행별 **3~8** | `docs/baseline.json` (Node 5회) |
| 분리 무결성 | 원본 모놀리스와 **바이트 동일** | `npm run build:check` |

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

## 3. 코드 지도 (심볼 기반)

| 모듈 | 책임 | 주요 심볼 |
|---|---|---|
| `gm-schema.js` | 도메인 코어 | `Player`, `Team`, `GMGameContext`, `generatePlayer`, `randomName`, `SALARY_SCALE`, `BUDGET_SCALE` |
| `gm-match-sim.js` | 1경기 시뮬 | `simulateMatch`, `resolvePlateAppearance`, `buildMatchLineup`, `lgAdaptMul` |
| `gm-weekly-sim.js` | 주간 진행 | `advanceOneWeek`, `runKBOWeeklySim`, `processWeeklyInjuriesAndFatigue` |
| `gm-storage.js` | 저장 | `saveGame`, `loadGame`, `hydrateContext`(스케일 마이그레이션 마커) |
| `gm-draft.js` | 신인 드래프트 | `runDraft`, 지명권 트레이드 반영 |
| `gm-offseason.js` | FA · 연봉 | `advanceToOpenFAMarket`, `applyVeteranFADemandDecay`, `processForeignPlayerContracts`, `executeFACompensation` |
| `gm-spring-camp.js` | 스프링캠프 | 캠프 장소/훈련 방향 처리 |
| `gm-extensions.js` | 제도 | `runPostseasonTournament`, `POSTSEASON_REWARDS`, `runBiennialSecondaryDraft`, `processSecondaryDraftObligations`, `assignInitialMilitaryStatus`, `processDailyMilitaryService`, `fireManagerWithSeverance` |
| `gm-setup.js` | 초기 생성 | `createGameContextSync`, `apply2026RealRoster`, `KBO_2026_REAL_ROSTER`, `createPlayerWithTier` |
| `gm-economy.js` | 재정 | 주간 수익/운영비 정산, `closeSeasonBooks` |
| `gm-nonfa.js` | 비FA 다년 | `capSalaryOf`(옵션 50% 선산입), `signContract`, 프랜차이즈 예외 |
| `gm-retro.js` | 회고/장부 | `recordTrade`, `canTradeThisSeason`(시즌 12건 상한), 시즌 회고 |
| `gm-balance.js` | 검증 | `runBalanceCheck`, `runValidationSuite`, `computeLeagueStats` |
| `gm-frontoffice.js` | 편의 기능 | 오늘의 할 일, 리그 진단 지표 |
| `gm-ui.js` | 화면 | 렌더링·이벤트 배선 (Node 검증에서 제외되는 유일한 모듈) |

---

## 4. 열린 리스크 (우선순위)

| # | 항목 | 심볼 | 상태 |
|---|---|---|---|
| R1 | **FA 개장시장 이적 0건** — 기록된 타결이 전부 원소속 잔류. FA·보상선수·CBT 제도가 사실상 죽어 있음 | `gm-offseason.js › runFAMarketSession`, `advanceToOpenFAMarket` | 미해결 (확률 상향은 역효과) |
| R2 | **OVR 85+ ↔ OPS 0.900+ 구조적 결합** — 함께 움직여 동시 충족 불가 | `gm-schema.js › GROWTH`, 드래프트 잠재력 밴드 | 미해결 (목표치 재정의 필요) |
| R3 | **부트스트랩 2개** — 로비 배경은 구버전 경로를 타서 최신 기능(2026 실제 로스터 등)이 빠짐 | `gm-schema.js › initGMGameContext` vs `gm-setup.js › createGameContextSync` | 미해결 (`gm-ui.js` 부팅에서 호출) |
| R4 | **중복 템플릿** — `ROSTER_1G_TEMPLATE`, `ROSTER_2G_TEMPLATE` 가 schema/setup 양쪽에 존재 | `gm-schema.js`, `gm-setup.js` | 미해결 |
| R5 | §3-4 **FA 계약금 균등 안분** 미구현 (계약금 저장 필드 없음) | `gm-nonfa.js › capSalaryOf` | 코드에 `ponytail:` 주석으로 표기 |
| R6 | §3-2 **양도금 최초구단 반환** 미구현 (의무등록 승계만 구현) | `gm-extensions.js › processSecondaryDraftObligations` | 부분 구현 |
| R7 | **퓨처스→1군 할인 계수**(0.85 / 0.72)는 목표 스탯의 근사값, 별도 튜닝 안 됨 | `gm-match-sim.js › lgAdaptMul` | 근사 |
| R8 | **CI 없음** — 회귀 게이트가 로컬 수동 실행 | `tools/verify.mjs` | 미착수 |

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
