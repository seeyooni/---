# 협상 엔진 v2 — 설계 스펙

- 날짜: 2026-11-25
- 상태: 설계(구현 전). 사용자 승인 후 `writing-plans`로 구현 계획 작성.
- 관련 파일: `src/gm-offseason.js`, `src/gm-setup.js`, `src/gm-ai-gm.js`, `src/gm-spring-camp.js`, `src/gm-ui.js`, (신설) `tests/negotiation-v2-test.js`
- 선행 승인: 설계 A(세션 모델 + 흐름별 어댑터) — 2026-11-25 사용자 승인.

## 0. 배경 / 문제

유저가 꼽은 협상의 답답함 5개(전부):

1. 역제안이 없음 — 트레이드는 AI가 수락/거절만 한다.
2. 계약 조항이 없음 — 금액만 올리는 단조로움. 옵션·인센티브·노트레이드 같은 카드가 없다.
3. 상대 성향이 안 느껴짐 — 에이전트·단장이 누구든 같은 반응.
4. 과정이 화면에 안 보임 — 라운드 이력·경쟁 입찰·인내심이 화면에 없다.
5. 결과만 통보됨 — 왜 거절됐고 얼마가 부족한지 피드백이 없다.

코드 조사 결과 **백엔드는 이미 절반 이상 있다**:

| 흐름 | 현재 구현 | 부족한 것 |
|---|---|---|
| FA | `negotiateFAPlayerDirect` — 3라운드 역제안·인내심·경쟁 입찰·결렬 | 조항, 피드백 코드, 에이전트 성향, 라운드 이력 표시 |
| 트레이드 | `evaluateTradePackage` — 수락/거절 + 가치 차이 문구 | 역제안, 조항, 라운드 |
| 연봉 재계약 | `negotiateMultiIssueSalary` — 출전 보장·인센티브·다년 전환 3종 패키지 | 거절 사유 피드백 |
| 계약 조항 | `guaranteedUsageClause`·`incentiveOptionKey`만 존재(연봉 패키지 전용) | 노트레이드·FA 옵트아웃·2+1 |

따라서 새 엔진을 만들지 않는다. **기존 평가 함수 위에 대화 상태·조항·성향·화면을 얹는다.**

## 1. 목표 / 성공 기준

1. **모든 협상 응답에 이유가 있다** — 거절 시 부족분(금액·연수·조항)이 수치로 표시된다.
2. **역제안이 모든 흐름에 있다** — FA는 기존 역제안을 유지, 트레이드는 거절 시 수정안 카드 3개를 제시한다.
3. **조항이 협상 카드가 된다** — KBO에서 실제 쓰는 4종(성과 인센티브·노트레이드·FA 옵트아웃·2+1 팀옵션)만.
4. **상대가 인격을 가진다** — 에이전트/단장 성향 4종이 요구액·인내심·경쟁 입찰·선호 조항을 바꾼다.
5. **과정이 한 화면에 보인다** — 라운드 타임라인·인내심 게이지·경쟁 입찰·피드백 칩.
6. **회귀 없음** — 조항·성향이 없는 기존 경로는 지금과 완전히 동일. `verify:fast` PASS · `docs/baseline.json` 회귀 없음 · 3시즌 소크 크래시 0.

## 2. 범위 / 비범위

### 범위

- FA 협상: 성향·조항·피드백·라운드 타임라인.
- 트레이드: 거절 시 역제안 카드 3종(현금 추가·지명권 보강·선수 교체)과 적용 버튼.
- 연봉 재계약: 거절 시 부족분 피드백 1줄.
- 조항 집행: 노트레이드(트레이드 차단), FA 옵트아웃(조기 FA), 2+1 팀옵션(자동 행사/포기), 인센티브(기존 정산 경로 연결).
- 저장 호환: 기존 세이브에 새 필드가 없어도 동작.

### 비범위 (명시적으로 안 함)

- 새 협상 엔진/모듈 신설. 기존 함수 확장만.
- MLB식 플레이어 옵션·바이아웃·트레이드 요청권.
- 트레이드 협상 라운드 상태 저장(역제안 카드는 stateless 계산).
- 시즌 중 계약 재협상, 사인 앤 트레이드.
- 사운드·연출·애니메이션(UI 폴리시 서브프로젝트에서).
- 시뮬 코어(`gm-match-sim`, `gm-weekly-sim`) 변경.

## 3. 설계 A — 세션 모델 (승인됨, 요약)

새 엔진 없이 기존 상태를 확장한다.

- FA: `player.faNegotiationState` (이미 존재) — `round, maxRounds, status, patience, competingBid, lastCounterOffer, history`.
- 트레이드: 상태 없음. `evaluateTradePackage`의 반환값 + `buildTradeCounterOffers`(신설, 순수 계산).
- 연봉 재계약: 상태 없음(연 1회 단발). 기존 `negotiateMultiIssueSalary` 유지.
- 하위 호환: 세션/조항/성향이 없으면 기존 함수 동작 불변.

## 4. 설계 B — 계약 조항 + 상대 성향

### 4.1 조항 4종 (KBO 실사용 한정)

| 조항 | 의미 | 선수 효용 | 구단 비용/리스크 | 집행 지점 |
|---|---|---|---|---|
| 성과 인센티브 | WAR 기준 달성 시 추가 지급 | 기존 `alpha_player` 할인 반영 | 달성 시 예산 차감 | `gm-spring-camp.js` 정산(기존) |
| 노트레이드 | 계약 기간 중 트레이드 거부 | +총액 1.5% (A등급 ×1.6) | 해당 선수 카드 사용 불가 | `executePackageTrade`, `executeTeamTrade`, UI 목록 |
| FA 옵트아웃 | N년 후 FA 재진입 | +연봉 ×0.15 (1년 후) / ×0.08 (2년 후) | 조기 이탈 | `processSalaryRenewals` |
| 2+1 팀옵션 | 2년 보장 + 3년차 구단 행사 | −연봉 ×0.10 | 옵션 연봉 지출 | `processSalaryRenewals` |

**설계 원칙**

- 조항 효용은 `evaluateOfferAcceptance`의 `U_offer`에 가산한다(만원 단위). 조항이 없으면 0 — 기존 계산과 비트 단위 동일.
- 인센티브는 새 계산을 만들지 않고 기존 `Opt` 필드를 그대로 쓴다.
- 입력 API: `offerSpec.clauses = { noTrade, optOutAfter, teamOption }`, 평가: `evaluateOfferAcceptance(..., { persona })`. 둘 다 선택 필드.
- 조항은 **FA 계약에만** 넣는다. 연봉 패키지 계약은 기존 3종 아젠다(출전 보장·인센티브·다년 전환)를 유지한다.

**데이터 모델** (전부 선택 필드, 세이브 마이그레이션 불필요)

```js
player.faContract = {
  years, signingBonus,
  startSeason,                      // 조항 경과 계산 기준
  clauses: {
    noTrade: true,                  // 없으면 미설정
    optOutAfter: 1,                 // 1|2, 없으면 미설정
    teamOption: { year: 3, salaryManwon: 12000 }  // 없으면 미설정
  }
}
```

기존 `player.incentiveOptionKey` / `incentiveClauseManwon`은 그대로 사용한다.

### 4.2 조항 집행 규칙

**노트레이드**

- `hasNoTradeClause(p)` 헬퍼 1개.
- `executePackageTrade`(유저 트레이드)와 `executeTeamTrade`(AI 트레이드) 진입부에서 차단하고 사유 반환.
- UI 선수 목록에 🔒 배지 + 체크 비활성.

**FA 옵트아웃**

- `processSalaryRenewals`에서 다년 계약 조기 반환 **전에** 검사.
- `stoveKey - startSeason >= optOutAfter`이면:
  - `p.contractYears = 1`
  - `p.faYears = max(p.faYears, 요구 연차)`  ← 서비스 타임과 무관하게 FA 자격 부여
  - `p.underContractFor = null`
  - 조항 로그 1줄.
- 이후 기존 `declareEligibleFAPlayers` 경로가 그대로 FA 공시한다(신규 경로 없음).

**2+1 팀옵션**

- 계약 2년차 종료 시점(`stoveKey - startSeason >= 2`)에 판정, `deterministic`:
  - 행사: `calculateFairSalary(p) > optionSalary` → `salary = optionSalary`, `contractYears = 1`, `underContractFor = stoveKey`, 해당 선수 루프 종료(연봉 재계약 미실시).
  - 포기: 조항만 제거하고 기존 FA 자격/재계약 경로로 진행.
- 판정 결과는 조항 로그 + 리그 뉴스 1줄.

**인센티브**

- FA 계약에서 `Opt > 0`이면 서명 시 `incentiveOptionKey`를 금액 구간으로 매핑(3,000만 미만 `MODEST_OPT`, 이상 `MAJOR_OPT`)하고 `incentiveClauseManwon = Opt`.
- `gm-spring-camp.js` 정산이 하드코딩 금액 대신 `incentiveClauseManwon`을 지급하도록 1줄 수정(기존 연봉 패키지 계약도 실제 금액대로 지급 — 버그 수정 성격).

### 4.3 상대 성향 (persona)

저장하지 않고 **결정론적으로 계산**한다. `FrontOffice.seededRoll(player.id + "persona")` 재사용.

```js
getNegotiationPersona(player, context) => {
  archetype: "HARDBALL" | "DEAL_MAKER" | "PROFESSIONAL" | "GLORY_HUNTER",
  label,                  // "강경파 에이전트"
  greed: 0~1,             // 요구액 배수
  patience: 0~1,          // 라운드 수·인내심 감소
  leakRisk: 0~1,          // 경쟁 입찰/언론 누설 확률
  wants: null | "NO_TRADE" | "FA_OPT_OUT" | "INCENTIVE"
}
```

| 유형 | greed | patience | leakRisk | wants | 화면 문구 |
|---|---|---|---|---|---|
| HARDBALL | 0.70~0.90 | 0.20~0.40 | 0.50 | NO_TRADE | "한 번 물러서면 끝이라고 봅니다" |
| DEAL_MAKER | 0.40~0.60 | 0.70~0.90 | 0.20 | FA_OPT_OUT | "숫자보다 구조를 봅니다" |
| PROFESSIONAL | 0.50 | 0.60 | 0.10 | — | "시장가만 봅니다" |
| GLORY_HUNTER | 0.60~0.80 | 0.40~0.60 | 0.40 | INCENTIVE | "기록과 타이틀을 원합니다" |

**적용 범위 — 회귀 방지의 핵심**

- 성향은 **유저 협상(`negotiateFAPlayerDirect`)에서만** 적용한다. 저장하지 않고 매 호출 `player.id` 해시로 계산하므로 세이브 스키마가 변하지 않는다.
- AI↔AI FA 시장(`runFAMarketSession`)과 AI 트레이드는 성향을 넘기지 않으므로 기존과 동일 → `docs/baseline.json` 영향 0.
- 효과:
  - 요구액: `U_target × (0.97 + greed × 0.06)` (±3%).
  - `maxRounds`: patience ≥ 0.6이면 4, 아니면 3.
  - 라운드당 인내심 감소: `20 + greed × 20` (기존 25/45 고정값 대체).
  - `leakRisk`: 오픈 마켓에서 경쟁 입찰이 없을 때 2라운드부터 `rng < leakRisk`이면 경쟁 구단 오퍼 생성.

## 5. 피드백 모델

`negotiateFAPlayerDirect` 반환에 `feedback` 추가. 트레이드는 `evaluateTradePackage` 반환을 그대로 가공.

```js
feedback = {
  code: "SHORT_TOTAL" | "SHORT_GUARANTEE" | "NEEDS_YEARS" | "NEEDS_CLAUSE"
      | "RIVAL_BID" | "PATIENCE_LOW",
  gapManwon,        // 부족 총액 (표시용)
  gapUtility,       // U_target - U_offer
  requiredYears,    // 요구 연수
  requiredClause,   // 요구 조항 키
  hints: []         // 최대 2줄, UI 그대로 출력
}
```

우선순위: `SHORT_TOTAL` → `NEEDS_CLAUSE` → `NEEDS_YEARS` → `SHORT_GUARANTEE` → `RIVAL_BID` → `PATIENCE_LOW`.

- `SHORT_TOTAL`: `target.V_req - offer.totalOfferManwon > 0`이고 충족률이 가장 낮을 때.
- `SHORT_GUARANTEE`: 총액은 비슷하나 보장액(DP+BS) 비중이 요구 분할보다 낮고 옵션 비중이 높을 때.
- `gapManwon = max(0, target.V_req - offer.totalOfferManwon)` (표시용).

문구 예:

- "총액 1.2억 부족 (충족률 91%)"
- "4년 계약을 원합니다 (현재 2년)"
- "노트레이드 조항을 요구합니다"
- "경쟁 구단이 0.8억 더 제시했습니다"

거절 시 `playerComment`는 유지하고, `history` 각 항목에 `feedback`을 함께 기록한다.

## 6. 트레이드 역제안 (stateless)

`GM.Setup.buildTradeCounterOffers(context, spec)` 신설. `evaluateTradePackage`만 호출한다.

- 트리거: `canTradeNow && !nationalityMismatch && !budgetShort && !isAcceptable`.
- 후보 3종, 각각 패치안을 평가해 **통과하는 것만** 반환(최대 3개):
  1. `CASH` — `ceil((|diff| + tolerance) / pickCashPref)` 만원. 여유 예산 초과 시 제외. patch: `{ cashToPartner: newCash }`
  2. `PICK` — 아직 안 넣은 내 지명권 중 가장 낮은 가치의 라운드 1장 추가. patch: `{ myPickRounds: [...기존, round], myPickYears: [...기존, year] }`
  3. `PLAYER` — 내 로스터에서 목표 선수 가치에 가장 가까운(위쪽) 1명 추가. patch: `{ myPlayerIds: [...기존, pid] }`
- 반환: `[{ kind, label, patch, projected: { diff, isAcceptable } }]`
- 통과 후보가 없으면 `{ ok: true, offers: [], hint: "현금 X억 이상 필요" }`.
- UI는 `patch`를 `STATE`에 통째로 대입하고 다시 렌더한다. 새로운 저장 상태 없음.

## 7. 설계 C — 화면

### 7.1 FA 협상실 (기존 모달 확장, 새 모달 없음)

기존 `gm-ui.js` FA 제안 모달에 3개 블록 추가:

1. **상대 카드** (제안 조건 위)
   - 에이전트 유형 뱃지 + 한 줄 성향 문구.
   - 인내심 게이지(숫자 → 막대, 20% 이하 경고색).
   - 라운드 `N / maxRounds`, 경쟁 입찰 카드(구단명·총액).
2. **라운드 타임라인** (접힘 아님, 3~4행)
   - `history`를 좌(우리 제안) → 우(에이전트 응답) 행으로.
   - 각 행: 라운드, 제안 총액, 응답(역제안 금액/수락/결렬), 충족률.
   - 기존에 데이터는 있는데 화면에 없던 것을 그대로 읽는다.
3. **조항 카드** (제안 조건 아래)
   - 노트레이드 / FA 옵트아웃(1년·2년) / 2+1 팀옵션 체크박스.
   - 각 항목에 "선수 효용 +X%" 또는 "구단 리스크" 1줄.
   - 체크 시 `renderFAProposalEval`이 즉시 재평가(기존 입력 리스너 패턴 재사용).

거절 후 **피드백 칩**을 평가 박스 아래에 표시(최대 2개, `feedback.hints`).

### 7.2 트레이드 화면

기존 판정 박스에 "AI 역제안" 영역 추가:

- 거절 시 카드 3개(라벨 + 예상 가치 차이).
- `적용` 버튼 → `STATE` 갱신 → 재평가. 한 번 더 눌러 제출하는 기존 흐름 유지.

### 7.3 연봉 패키지(재계약)

거절 시 평가 박스에 1줄: "선수 요구 대비 X만원 부족 — 보장 출전/인센티브/다년 전환으로 보완 가능". 기존 `effectiveOfferValue`와 `batnaReservationPrice` 차이를 그대로 쓴다.

### 7.4 접근성·반응형

- 체크박스는 `<label>`로 감싸 클릭 영역 확보, `aria-label` 부여.
- 타임라인은 `role="list"`, 각 행 `role="listitem"`.
- 375px는 기존 기준선과 동일하게 **정보 전용**(하드 게이트 아님). 다만 새 블록이 가로 오버플로를 만들지 않는지는 uicheck로 확인.

## 8. 테스트 전략

### 8.1 단위 테스트 — `tests/negotiation-v2-test.js` (신설)

`tests/_lib.js`의 `loadGM()` + `mulberry32` 사용, assert 기반, `node tests/negotiation-v2-test.js`로 실행.

1. **성향 결정론** — 같은 선수는 항상 같은 persona, 값이 정의역 안.
2. **하위 호환** — 조항 없는 제안의 `U_offer`가 기존 공식과 동일.
3. **조항 효용** — 노트레이드 가산, 팀옵션 감산, 옵트아웃 가산.
4. **피드백** — 목표 대비 20% 부족 → `SHORT_TOTAL`, `gapManwon` 오차 ±1%.
5. **트레이드 역제안** — 저평가 패키지 → 후보 1개 이상이 `isAcceptable === true`.
6. **노트레이드 가드** — 조항 보유 선수를 포함한 `executePackageTrade` 실패.
7. **FA 옵트아웃** — 1년 후 `contractYears === 1`, `faYears >= 요구 연차`.
8. **2+1 팀옵션** — 공정가 > 옵션 연봉이면 행사, 아니면 FA 경로.
9. **인내심** — HARDBALL persona가 PROFESSIONAL보다 먼저 결렬(라운드 수 기준).

### 8.2 게이트

| 게이트 | 기준 |
|---|---|
| `node tests/negotiation-v2-test.js` | 전건 PASS |
| `npm run verify:fast` | PASS · baseline 회귀 없음 |
| `npm run verify` (1회) | FA 잔류율 55~78% 유지 |
| `npm run build:check` | dist = src |
| `node tests/soak-i01-i03-test.js` | 3건 PASS (로스터 파이프라인 무회귀) |
| 3시즌 소크 | 크래시 0 · 엔진 오류 0 · 조항 로그 정상(옵트아웃·팀옵션 각 1회 이상) |
| uicheck 6케이스 | 구조 0 · console 0 · AA 위반 0 · aria 0 |
| UI 수동 스모크 | FA 모달·트레이드 역제안 카드·재계약 피드백, 스크린샷 1장씩 |

### 8.3 결정론

- 새 로직에 `Math.random` 직접 사용 금지. 호출자가 넘긴 `rng` 또는 `seededRoll`만 사용.
- `leakRisk` 경쟁 입찰도 `options.rng`를 쓴다.

## 9. 위험과 완화

| 위험 | 완화 |
|---|---|
| `processSalaryRenewals`는 시즌 전환 핵심 경로 — 조항 집행이 로스터 파이프라인을 흔들 수 있음 | 조항이 있을 때만 분기. 전건에 조항이 없는 기본 게임은 코드 경로 동일. 2시즌 소크 + I-01 테스트로 확인 |
| 성향이 FA 잔류율을 바꿔 baseline 회귀 | 성향은 유저 협상에만 적용. AI↔AI 경로는 인자 미전달 |
| FA 옵트아웃이 FA 풀을 비정상적으로 키움 | 조항은 유저가 체결한 계약에만 존재(초기 로스터 0건), 최대 1명/계약 |
| 2+1 자동 판정이 예산을 흔듦 | 옵션 연봉은 현재 연봉의 1.1배 이내로 제한 |
| UI 블록 추가로 모바일 오버플로 | uicheck 375px 정보 수집 + 768/1280 하드 게이트 |
| 기존 세이브의 `faNegotiationState`에 persona 없음 | 없으면 계산, 쓰지 않음. 저장 스키마 변경 없음 |

## 10. 구현 순서 (개략 — 상세는 writing-plans)

1. 조항 효용·성향 계산 + 단위 테스트 (엔진, UI 없음).
2. 조항 집행 4종 + 테스트.
3. 피드백 모델 + 테스트.
4. 트레이드 역제안 + 테스트.
5. FA 협상실 UI(상대 카드·타임라인·조항) + 피드백 칩.
6. 트레이드 역제안 UI + 재계약 피드백 1줄.
7. 게이트 전체 실행 + 3시즌 소크 + uicheck + dist 재빌드.

## 11. 미해결 / 확인 필요

- 없음. 설계 A·B·C 모두 확정. 구현 계획에서 파일별 작업 순서와 커밋 단위를 정한다.
