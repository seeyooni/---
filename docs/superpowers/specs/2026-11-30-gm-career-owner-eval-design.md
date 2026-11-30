# 구단주 연말 평가 · 단장 재계약 / 경질 · 타 구단 이직 (GM 커리어) 설계 스펙

- **작성일**: 2026-11-30
- **대상 프로젝트**: KBO 단장 모드 (Vanilla JS, 18모듈 `<script src="src/gm-*.js">` 계약, Zero Dependencies)
- **범위**: 서브프로젝트 1 — 구단주 연말 종합 평가, GM 명성/커리어 누적, 단장 계약 만료 재계약 협상, 경질 및 재취업 시장, 타 구단 이직(`userTeamId` 전환)

---

## 1. 목적 및 성공 기준

기존 게임에는 `team.ownerTrust`(0~100), `team.ownerExpectation`(구단주 성향 3종·목표 순위), `context.gmContract`(3년 계약·만기 자동 재계약/해임)와 `showFiredEnding`(해임 시 로비 복귀) 기반이 존재한다. 그러나 연말 구단주 종합 성적표가 없고, 만기 시 자동 재계약만 이뤄지며, 경질 시 곧바로 게임오버되어 단장으로서의 장기 커리어·이직 서사가 단절되어 있었다.

**성공 기준**:
1. 매년 시즌 종료 시 구단주 성향(`PRESTIGE` / `MONEYBALL` / `REBUILD`)별 가중치를 반영한 5항목 100점 만점 성적표(등급 `S~F` + 코멘트)가 산출되고, `ownerTrust`와 `gmCareer.reputation`(GM 명성)이 갱신된다.
2. 3년(또는 갱신 계약) 만기 시 **현 구단 재계약 오퍼 + 타 구단 영입 오퍼(0~3건)** 중 단장이 직접 선택할 수 있다.
3. 경질 조건(신임도 ≤ 0, 2시즌 연속 `F`, 만기 신임도 < 25) 발동 시 즉시 게임오버 대신 **재취업 시장**이 열려 타 구단 오퍼로 재기할 수 있으며, 오퍼가 0건이거나 단장이 은퇴를 선택할 때만 로비 복귀로 종결된다.
4. 타 구단 이직 시 `userTeamId`, `gmContract`, `gmCareer.stints`, `ownerTrust` 및 UI 구단 필터가 원자적으로 전환되며, 기존 18모듈 빌드 계약·구버전 세이브·헤드리스 검증(`verify:fast` 및 `gmContract2027Triggered` 배선감사)이 100% 호환된다.

---

## 2. 아키텍처 (Approach A)

신규 파일 추가 없이 기존 **`src/gm-frontoffice.js`**에 **`KBO_GM.Career`** 네임스페이스를 추가한다(`KBO_GM.Press`와 나란히 배치).

| 파일 | 역할 |
|---|---|
| `src/gm-frontoffice.js` | `KBO_GM.Career` 핵심 엔진: 상태 보정, 연말 5항목 평가, 등급/신임도/명성 갱신, 오퍼 생성, 오퍼 수락(이직/재계약), 단장 은퇴, 헤드리스 자동 해결 |
| `src/gm-setup.js` | `evaluateGMContractRenewal()`을 `KBO_GM.Career.evaluateSeasonEnd()`로 위임(미로드 시 기존 폴백 유지). `advanceDays`의 `GM_CONTRACT_EVALUATED` 이벤트에 성적표·대기 오퍼 포함 |
| `src/gm-spring-camp.js` | `finalizeOffseasonAndStartSeason()`에서 `setupOwnerExpectations()` 호출 **직전**에 직전 시즌 성적·재정·팬심·육성·공약이 살아 있는 시점으로 `evaluateGMContractRenewal()`을 실행(현 위치 `1921행` 유지) 및 다음 시즌 `ownerTrust` 리셋 시 연말 평가 결과를 존중 |
| `src/gm-ui.js` | `단장실 > 구단주·커리어(career)` 서브탭 렌더링, 연말 성적표/계약 결정 모달, 단장실 홈 미결정 배너(`#careerNoticeBanner`), 시간 진행 게이트(결정 대기 시 모달 오픈), 리그 뉴스(`gm_renew` / `gm_fired` / `gm_transfer`) 반영 |
| `index.html` | `단장실` 서브탭 버튼(`data-pennant-sub="career"`), `#pennantPanel_career`, `#careerNoticeBanner`, 커리어/성적표/오퍼 카드 CSS |
| `tests/gm-career-test.js` | 단위·통합 테스트 (성향별 채점, 경질 3종, 명성별 오퍼 생성, 이직 원자성, Press 공약 연동, 구버전 세이브, 헤드리스 자동 해결) |

> **세이브 복원**: `src/gm-storage.js`의 `hydrateContext`는 `rawContext`의 확장 속성을 자동 보존하므로 `context.gmCareer` 추가를 위한 스토리지 수정이 필요 없다.

---

## 3. 데이터 스키마 (`context.gmCareer`)

`KBO_GM.Career.ensureCareerState(context)`가 구버전 세이브를 포함해 모든 컨텍스트에서 아래 구조를 보장한다.

```js
context.gmCareer = {
  reputation: 50,              // GM 명성 (0~100, 초기 50)
  status: "ACTIVE",            // "ACTIVE" | "CONTRACT_EXPIRED" | "JOB_MARKET" | "RETIRED"
  consecutiveF: 0,             // 연속 F등급 카운터 (2 이상이면 중도 경질)
  totalWins: 0,                // 통산 승
  totalLosses: 0,              // 통산 패
  totalDraws: 0,               // 통산 무
  championships: 0,            // 한국시리즈 우승 횟수
  postseasons: 0,              // 가을야구 진출 횟수
  currentStint: {              // 현재 구단 재임 정보
    teamId: "LG",
    teamName: "LG 트윈스",
    startYear: 2025,
    seasons: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    championships: 0,
    bestRank: null
  },
  stints: [],                  // 종료된 이전 구단 재임 이력 [{ teamId, teamName, startYear, endYear, seasons, wins, losses, draws, championships, bestRank, endReason }]
  reviews: [],                 // 연도별 구단주 성적표 (최대 40건, 최신순 또는 연도순)
  pendingDecision: null,       // 결정 대기 객체 (없으면 null)
  careerNews: []               // 리그 뉴스용 커리어 이벤트 [{ year, type, teamId, fromTeamId, text }]
};
```

### 3.1 `reviews[i]` (연말 성적표 레코드)
```js
{
  year: 2025,
  teamId: "LG",
  teamName: "LG 트윈스",
  archetype: "PRESTIGE",       // "PRESTIGE" | "MONEYBALL" | "REBUILD"
  archetypeLabel: "명문 구단",
  rank: 2,
  targetRank: 3,
  wins: 82,
  losses: 59,
  draws: 3,
  champion: false,
  postseason: true,
  scores: {
    performance: 38,           // 각 항목은 해당 성향의 만점 기준 획득 점수
    finance: 12,
    popularity: 16,
    development: 7,
    pledge: 8
  },
  weights: { performance: 45, finance: 15, popularity: 20, development: 10, pledge: 10 },
  totalScore: 81,              // 0~100 정수
  grade: "A",                  // "S" | "A" | "B" | "C" | "D" | "F"
  trustBefore: 60,
  trustDelta: 8,
  trustAfter: 68,
  repBefore: 50,
  repDelta: 6,
  repAfter: 56,
  comment: "목표를 초과 달성하며 명문 구단의 위상을 지켜냈습니다."
}
```

### 3.2 `pendingDecision` (계약 만료 / 재취업 시장 대기 객체)
```js
{
  year: 2027,
  kind: "CONTRACT_EXPIRED",    // "CONTRACT_EXPIRED" | "JOB_MARKET"
  reason: "3년 계약이 만료되었습니다. 재계약 또는 타 구단 이직을 선택해 주세요.",
  review: { /* 해당 연도 성적표 스냅샷 */ },
  offers: [
    {
      offerId: "offer_2027_LG_RENEW",
      teamId: "LG",
      teamName: "LG 트윈스",
      isCurrentTeam: true,
      offerType: "RENEWAL",    // "RENEWAL" | "TRANSFER" | "REHIRE"
      archetype: "PRESTIGE",
      archetypeLabel: "명문 구단",
      prevRank: 2,
      targetRank: 2,
      estimatedBudget: 4200000,
      years: 3,
      signingBonus: 30000,
      annualSalary: 30000,
      totalAmount: 120000,
      pitch: "안정적인 성과를 인정해 3년 재계약을 제안합니다."
    }
    // ... 타 구단 영입 오퍼 0~3건
  ]
}
```

---

## 4. 구단주 연말 평가 공식

### 4.1 구단주 성향별 가중치 (합계 100)
| 항목 | `PRESTIGE` (명문) | `MONEYBALL` (가성비) | `REBUILD` (리빌딩) |
|---|---:|---:|---:|
| `performance` (성적·목표) | 45 | 30 | 20 |
| `finance` (재정·효율) | 15 | 35 | 20 |
| `popularity` (팬심·여론) | 20 | 15 | 15 |
| `development` (육성·미래) | 10 | 10 | 35 |
| `pledge` (공약·신뢰) | 10 | 10 | 10 |

*(미지정 성향은 `MONEYBALL` 가중치로 폴백한다.)*

### 4.2 각 항목 정규화 점수 (0.0 ~ 1.0 → `Math.round(ratio * weight)`)
1. **성적·목표 (`performance`)**:
   - `diff = targetRank - rank` (목표 달성 시 ≥ 0, 미달 시 < 0)
   - 기본비율: `clamp(0.60 + diff * 0.12, 0.05, 0.92)`
   - 한국시리즈 우승(`champion`): `1.00` 보장
   - 포스트시즌 진출(`rank <= 5`): `+0.08` (최대 1.0)
   - 10위(최하위): `PRESTIGE`는 상한 `0.25`, 그 외는 `0.40`
2. **재정·효율 (`finance`)**:
   - 시즌 말 가용 예산 `budget`과 시즌 총 연봉 `payroll = team.getTotalPayroll ? team.getTotalPayroll() : 0` 기준
   - 예산 건전성(60%): `budget < 0` → `0.10`, `0 ~ 15억(150000)` → `0.45`, `15억 ~ 50억(500000)` → `0.78`, `50억+` → `0.95`
   - 승당 효율(40%): `winPct = wins / Math.max(1, wins + losses)`. 리그 평균 연봉 대비 팀 연봉 비율 `payRatio = payroll / Math.max(1, leagueAvgPayroll)`. `efficiency = clamp(0.55 + (winPct - 0.5) * 1.1 + (1 - payRatio) * 0.45, 0.10, 1.00)`.
   - 합산: `clamp(budgetScore * 0.6 + efficiency * 0.4, 0.05, 1.00)`
3. **팬심·여론 (`popularity`)**:
   - `fan = clamp(Number(team.fanRatio) ?? 55, 0, 100) / 100`
   - `media = clamp(Number(team.realisticGMState && team.realisticGMState.mediaSentiment) ?? 50, 0, 100) / 100`
   - 합산: `clamp(fan * 0.65 + media * 0.35, 0.05, 1.00)`
4. **육성·미래 (`development`)**:
   - 팀 전체 선수 중 `age <= 25` 유망주 대상:
     - 1군 실전 기여(`(rec.g || 0) >= 20` 또는 `career` 해당 연도 기록 존재) 인원수 `youngActive` (목표 5명 → `min(1, youngActive / 5)`)
     - OVR 72+ 젊은 핵심(`age <= 25 && ovr >= 72`) 인원수 `youngCore` (목표 4명 → `min(1, youngCore / 4)`)
   - 합산: `clamp(0.25 + youngActiveRatio * 0.40 + youngCoreRatio * 0.35, 0.15, 1.00)`
5. **공약·신뢰 (`pledge`)**:
   - `context.pressState && Array.isArray(context.pressState.promises)`에서 해당 연도(`year`)에 정산 완료된 공약(`status === "KEPT"` / `"BROKEN"`)을 집계:
     - 정산 공약 0건: 기본 `0.65` (중립)
     - 1건 이상: `clamp(0.20 + (kept / total) * 0.80, 0.10, 1.00)`

### 4.3 등급, 신임도 변동, GM 명성 변동
| 등급 | 점수 구간 | `ownerTrust` 변동 | `reputation` 변동 |
|---|---|---|---|
| **S** | 85 ~ 100 | `+14` | `+10` |
| **A** | 72 ~ 84 | `+8` | `+6` |
| **B** | 58 ~ 71 | `+2` | `+1` |
| **C** | 42 ~ 57 | `-6` | `-4` |
| **D** | 28 ~ 41 | `-14` | `-9` |
| **F** | 0 ~ 27 | `-22` | `-15` |

- 한국시리즈 우승 시 `reputation` 추가 `+8` (클램프 0~100).
- `grade === "F"`이면 `consecutiveF += 1`, 아니면 `consecutiveF = 0`.
- `team.ownerTrust = clamp(Math.round(trustBefore + trustDelta), 0, 100)`.
- **주의 (`src/gm-spring-camp.js:1382` 정합)**: 기존 `setupOwnerExpectations`가 유저 구단의 `ownerTrust`를 `62*0.6 + trust*0.4`로 강제 평균회귀시키면 연말 평가 보정과 경질 위기(`trust <= 25`)가 희석된다. 유저 구단은 `setupOwnerExpectations`에서 `ownerTrust`를 덮어쓰지 않고 연말 평가 결과를 그대로 유지(또는 계약 갱신/이직 시에만 초기화)한다. AI 구단은 기존 평균회귀를 유지한다.

---

## 5. 계약 만료 · 경질 · 타 구단 오퍼 상태 머신

### 5.1 시즌 종료 판정 순서 (`evaluateSeasonEnd(context, options)`)
1. `ensureCareerState(context)` 실행.
2. **헤드리스/미결정 안전망**: 만약 이전 시즌의 `pendingDecision`이 아직 미해결 상태(헤드리스 자동 시뮬레이션 등)라면, `autoResolvePendingDecision(context)`로 최상위 오퍼를 자동 수락해 커리어가 꼬이지 않게 정리한다.
3. 직전 시즌 성적표(`computeAnnualReview`) 계산 → `ownerTrust`·`reputation`·`currentStint`·누적 성적 갱신 → `reviews`에 저장.
4. `gmContract.yearsLeft` 1년 차감(`options.decrementYear !== false`).
5. **경질 판정 (우선 검사)**:
   - `trustAfter <= 0` → 사유: `"구단주 신임도가 바닥으로 추락하여 단장직에서 해임되었습니다."`
   - `consecutiveF >= 2` → 사유: `"2시즌 연속 최하위 평가(F등급)로 단장직에서 해임되었습니다."`
   - `gmContract.yearsLeft <= 0 && trustAfter < 25` → 사유: `"임기 만료 심사 결과 구단주 신임도 미달로 재계약이 불발(해임)되었습니다."`
   - 경질 확정 시:
     - `reputation = clamp(reputation - 12, 0, 100)`
     - `careerNews`에 `gm_fired` 추가
     - 타 구단 재취업 오퍼 생성(`generateJobOffers(context, { mode: "REHIRE" })`)
     - 오퍼 ≥ 1건: `gmCareer.status = "JOB_MARKET"`, `gmContract.status = "JOB_MARKET"`, `pendingDecision = { kind: "JOB_MARKET", ... }`
     - 오퍼 0건: `gmCareer.status = "RETIRED"`, `gmContract.status = "FIRED"`, `pendingDecision = null` (기존 `showFiredEnding` 로비 복귀 흐름)
     - **헤드리스 호환**: `options.autoResolve === true`이고 오퍼가 있으면 최상위 오퍼를 자동 수락하지 않고 `status: "FIRED"`를 반환하거나, 기존 배선감사(`gmContract2027Triggered`)가 `ev.evaluation.status`가 truthy인지 확인하므로 `status: "JOB_MARKET"` / `"FIRED"` 모두 PASS된다. 단, `verify:fast` 8시즌 시뮬레이션에서는 `finalizeOffseasonAndStartSeason`이 계속 돌므로 다음 시즌 시작 시 미결정 `JOB_MARKET`을 자동 수락(오퍼 있을 때)해 8시즌 완주를 보장한다.
6. **계약 만료 판정** (`gmContract.yearsLeft <= 0 && trustAfter >= 25`):
   - 현 구단 재계약 오퍼 1건(`buildRenewalOffer(context, review, trustAfter)`) + 타 구단 영입 오퍼 0~3건(`generateJobOffers(context, { mode: "TRANSFER" })`) 생성.
   - `gmCareer.status = "CONTRACT_EXPIRED"`, `gmContract.status = "PENDING_DECISION"`, `pendingDecision = { kind: "CONTRACT_EXPIRED", offers: [renewalOffer, ...otherOffers] }`.
   - `options.autoResolve === true`인 경우 즉시 현 구단 재계약 오퍼를 수락(`status: "RENEWED"`).
7. **임기 유지** (`gmContract.yearsLeft > 0`):
   - `gmCareer.status = "ACTIVE"`, `gmContract.status = "ACTIVE"`, `pendingDecision = null`.

### 5.2 타 구단 오퍼 생성 (`generateJobOffers(context, { mode })`)
- 대상: `context.kboTeams` 중 `t.id !== context.userTeamId`.
- 각 타 구단의 **단장 교체 수요 점수**:
  - 직전 시즌 순위가 목표 순위(`targetRank`)보다 낮으면 `+15 * (rank - targetRank)`
  - 하위권(`rank >= 7`) 추가 `+20`
  - 리빌딩(`REBUILD`) 성향 추가 `+10`
  - `mode === "REHIRE"`(경질 재취업)일 때는 명문 상위권(`PRESTIGE` && `rank <= 4`) 구단을 제외(단, `reputation >= 70`이면 허용).
- **GM 명성별 오퍼 수**:
  - `reputation >= 75`: 최대 3개 (상위·명문 구단 포함 가능)
  - `50 <= reputation < 75`: 최대 2개 (중·하위권 우선)
  - `30 <= reputation < 50`: 최대 2개 (`mode === "REHIRE"`는 1~2개, 하위·리빌딩 우선)
  - `15 <= reputation < 30`: 최대 1개 (최하위 리빌딩 구단)
  - `reputation < 15`: `0`개 (재취업 불가)
- **계약 조건 산정**:
  - `years`: `reputation >= 75 ? 4 : reputation >= 55 ? 3 : 2` (`mode === "REHIRE"`이고 명성 < 40이면 2년)
  - `annualSalary`: `PRESTIGE` 기본 3억 / `MONEYBALL` 2.2억 / `REBUILD` 2억 × `(0.85 + reputation / 250)` (1,000만 단위 반올림)
  - `signingBonus`: `annualSalary`와 동일 수준
  - `totalAmount = signingBonus + annualSalary * years`
  - `summaryText`: 기존 형식 `${years}년 총액 ${(totalAmount / 10000).toFixed(1)}억 원 (계약금 ... · 연봉 ...)` 유지.

### 5.3 오퍼 수락 (`acceptJobOffer(context, offerId)`) — 원자적 전환
1. `pendingDecision`과 일치하는 `offer` 검증(없으면 `{ ok: false, message }`).
2. `isCurrentTeam === true` (현 구단 재계약):
   - `gmContract`를 새 조건으로 갱신 (`status = "ACTIVE"`, `history.push({ type: "RENEWAL", ... })`)
   - `careerNews`에 `gm_renew` 기록
3. `isCurrentTeam === false` (타 구단 이직 / 재취업):
   - `currentStint`에 `endYear: pendingDecision.year`, `endReason: pendingDecision.kind === "JOB_MARKET" ? "FIRED" : "EXPIRED_TRANSFER"`를 기록해 `gmCareer.stints.push(...)`
   - `context.userTeamId = offer.teamId` 전환
   - `gmCareer.currentStint`를 새 구단으로 초기화(`startYear: context.currentYear`)
   - `gmCareer.consecutiveF = 0` 초기화
   - 새 구단 `ownerTrust = offer.offerType === "REHIRE" ? 52 : 62`
   - `gmContract`를 새 조건으로 갱신 (`status = "ACTIVE"`, `history.push({ type: offer.offerType, teamId: offer.teamId, ... })`)
   - `careerNews`에 `gm_transfer` 기록
4. `gmCareer.status = "ACTIVE"`, `gmCareer.pendingDecision = null`.
5. 반환: `{ ok: true, switchedTeam: !offer.isCurrentTeam, teamId: offer.teamId, offer, message }`.

### 5.4 단장 은퇴 (`retireGM(context)`)
- `currentStint` 마감(`endReason: "RETIRED"`) → `stints.push(...)`
- `gmCareer.status = "RETIRED"`, `gmCareer.pendingDecision = null`, `gmContract.status = "FIRED"`
- UI는 기존 `showFiredEnding`과 동일한 커리어 종결 모먼트(통산 재임·승패·우승·명성 칩 표시) 후 로비 복귀.

---

## 6. UI 설계 (`index.html`, `src/gm-ui.js`)

### 6.1 `단장실 > 구단주·커리어 (career)` 서브탭
- `index.html`의 `단장실` 서브탭 바에 `구단주·커리어` 버튼 추가 (`data-pennant-sub="career"`), `#pennantPanel_career` 패널 추가.
- `PENNANT_SUBS`에 `"career"` 추가.
- 패널 내부 4개 섹션:
  1. **GM 커리어 KPI 바**: GM 명성(`0~100`), 통산 전적(`W-L-D` · 승률), 한국시리즈 우승, 누적 연봉 수입, 현 계약 잔여 임기.
  2. **계약 협상 / 재취업 시장** (`pendingDecision`이 있을 때 최상단 강조):
     - 현 구단 재계약 카드(녹색 강조) + 타 구단 영입 오퍼 카드 그리드.
     - 각 카드: 구단명, 구단주 성향 배지, 직전 순위/목표 순위, 예상 예산, 계약 조건(년수·총액), 영입 사유, `[이 오퍼 수락]` 버튼.
     - 하단에 `[단장직 은퇴 (커리어 종료)]` 보조 버튼(확인 후 실행).
  3. **최근 구단주 연말 성적표**:
     - 큰 등급 배지(`S~F`), 총점(`/100`), 신임도 변화(`before → after`), 명성 변화(`before → after`), 구단주 코멘트.
     - 5개 항목(성적·재정·팬심/여론·육성·공약) 진행 바(`획득점수 / 성향별 배점`).
  4. **역대 재임 이력(`stints`) & 연도별 성적표 테이블(`reviews`)**.

### 6.2 단장실 홈 배너, 연말 자동 모달, 진행 게이트, 구단 전환 리셋
- **홈 배너 (`#careerNoticeBanner`)**: `pendingDecision` 존재 시 단장실 홈 최상단에 표시 (`[계약·이직 결정하러 가기 →]`).
- **연말 자동 모달**: `GM_CONTRACT_EVALUATED` 이벤트 처리 시:
  - 일반 시즌(`ACTIVE`): 연말 성적표 요약 모달 1회 표시(닫으면 계속 진행).
  - 만료/재취업(`CONTRACT_EXPIRED` / `JOB_MARKET`): 성적표 + 오퍼 선택이 가능한 모달 오픈(닫아도 `pendingDecision`은 유지되며, 시간 진행 버튼 클릭 시 결정 게이트가 `구단주·커리어` 탭 또는 결정 모달을 다시 열어 진행을 보류한다).
  - 오퍼 0건 경질(`RETIRED`/`FIRED`): 커리어 통산 요약 종결 모달 → 로비 복귀.
- **타 구단 이직 직후 UI 리셋**:
  - `STATE.rosterViewTeamId = null`, `STATE.hallTeamFilter = "USER"`, `STATE.pennantSubTab = "home"`으로 리셋 후 `renderAll()` 호출 + 토스트 알림.
- **리그 뉴스 피드**: `gmCareer.careerNews`를 뉴스 피드에 합류(`gm_renew`: 단장 재계약, `gm_fired`: 단장 해임, `gm_transfer`: 단장 이직).
- **XSS 방어**: 모든 동적 문자열(구단명, 코멘트, 영입 사유, 연도/등급)에 `esc()` 적용.

---

## 7. 테스트 & 검증 계획

### 7.1 신규 테스트 (`tests/gm-career-test.js`)
- **T1**: 구단주 3대 성향(`PRESTIGE` / `MONEYBALL` / `REBUILD`)별 가중치 합계 100 및 동일 성적/재정/육성 조건에서 성향별 점수 차이 검증.
- **T2**: 등급별(`S~F`) `ownerTrust`·`reputation` 변동, 한국시리즈 우승 명성 `+8` 보너스, 0~100 클램프 검증.
- **T3**: 경질 트리거 3종(`ownerTrust <= 0`, `2연속 F`, `만기 시 trust < 25`) 각각 `JOB_MARKET` 진입 및 명성 `-12` 적용 검증.
- **T4**: 임기 만료(`yearsLeft === 0 && trust >= 25`) 시 `CONTRACT_EXPIRED` 진입 및 현 구단 재계약 오퍼 + 타 구단 오퍼 생성 검증.
- **T5**: GM 명성 구간별(`80 / 60 / 35 / 20 / 10`) 오퍼 수·티어 검증 및 명성 `< 15` 시 오퍼 0건 → `RETIRED`/`FIRED` 종결 검증.
- **T6**: `acceptJobOffer` — 현 구단 재계약(`RENEWAL`) 및 타 구단 이직(`TRANSFER`/`REHIRE`) 시 `userTeamId`, `gmContract`, `stints`, `currentStint`, `ownerTrust`, `consecutiveF` 원자적 갱신 및 잘못된 `offerId` 가드 검증.
- **T7**: `KBO_GM.Press` 공약 이행률(전부 이행 vs 전부 불이행 vs 공약 0건)이 `pledge` 항목 점수에 반영되는지 검증.
- **T8**: 구버전 세이브(`gmCareer === undefined`)에서 `ensureCareerState` 무손실 초기화 및 헤드리스 자동 해결(`autoResolve` / 미결정 상태 다음 시즌 진입) 검증.

### 7.2 프로젝트 전체 회귀 검증
- `node tests/gm-career-test.js` 전체 PASS
- `npm run build` + `npm run build:check` (18모듈 계약 일치)
- `node tools/sync-tests.mjs` + `npm run sync-tests:check` (18모듈 계약 일치)
- `npm run verify:fast` PASS (자가진단 0 errors, 배선감사 `gmContract2027Triggered` PASS, 밸런스 PASS)
