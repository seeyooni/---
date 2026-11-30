# 구단주 연말 평가 · 단장 재계약 / 경질 · 타 구단 이직 (GM 커리어) 설계 스펙

- **작성일**: 2026-11-30 (v2 — 시스템·코드베이스·UX 3인 독립 검증 반영)
- **대상 프로젝트**: KBO 단장 모드 (Vanilla JS, 18모듈 `<script src="src/gm-*.js">` 계약, Zero Dependencies)
- **범위**: 서브프로젝트 1 — 구단주 연말 종합 평가, GM 명성/커리어 누적, 단장 계약 만료 재계약 협상, 경질 및 재취업 시장, 타 구단 이직(`userTeamId` 전환)

---

## 1. 목적 및 성공 기준

기존 게임에는 `team.ownerTrust`(0~100), `team.ownerExpectation`(구단주 성향 3종·목표 순위), `context.gmContract`(3년 계약·만기 자동 재계약/해임)와 `showFiredEnding`(해임 시 로비 복귀) 기반이 존재한다. 그러나 연말 구단주 종합 성적표가 없고, 만기 시 자동 재계약만 이뤄지며, 경질 시 곧바로 게임오버되어 단장으로서의 장기 커리어·이직 서사가 단절되어 있었다.

**성공 기준**:
1. 매년 시즌 종료 시 구단주 성향(`PRESTIGE` / `MONEYBALL` / `REBUILD`)별 가중치를 반영한 5항목 100점 만점 성적표(등급 `S~F` + 코멘트)가 산출되고, `ownerTrust`와 `gmCareer.reputation`(GM 명성)이 갱신된다.
2. 3년(또는 갱신 계약) 만기 시 **현 구단 재계약 오퍼 + 타 구단 영입 오퍼(0~3건)** 중 단장이 직접 선택할 수 있다(오퍼 수락 전 타 구단 1군/2군 전력 탐색 가능).
3. 경질 조건(신임도 ≤ 0, 2시즌 연속 `F`, 만기 신임도 < 25) 발동 시 즉시 게임오버 대신 **재취업 시장**이 열려 타 구단 오퍼로 재기할 수 있으며, 오퍼가 0건이거나 단장이 은퇴를 선택할 때만 로비 복귀로 종결된다.
4. 타 구단 이직 시 `userTeamId`, `gmContract`, `gmCareer.stints`, `ownerTrust`, 스카우팅(`scoutLevel`·안개), 부서장 캐시, DOM 테마(`dataset.team`), UI 상태가 원자적으로 전환되며, 기존 18모듈 빌드 계약·구버전 세이브·헤드리스 검증(`verify:fast` 및 `gmContract2027Triggered` 배선감사)이 100% 호환된다.

---

## 2. 아키텍처 (Approach A)

신규 파일 추가 없이 기존 **`src/gm-frontoffice.js`**에 **`KBO_GM.Career`** 네임스페이스를 추가한다(`KBO_GM.Press`와 나란히 배치). 모든 연말 평가·오퍼 선정은 **결정론적 연산(`Math.random()` 미사용)**으로 구현해 기존 시뮬레이션 RNG 스트림(`gm-balance.js`)에 영향을 주지 않는다.

| 파일 | 역할 |
|---|---|
| `src/gm-frontoffice.js` | `KBO_GM.Career` 핵심 엔진: 상태 보정, 연말 5항목 평가, 등급/신임도/명성 갱신, 오퍼 생성(스카우팅 칩 포함), 오퍼 수락(이직/재계약 원자적 전환), 단장 은퇴, 헤드리스 자동 해결 |
| `src/gm-setup.js` | `evaluateGMContractRenewal()`을 `KBO_GM.Career.evaluateSeasonEnd()`로 위임(미로드 시 기존 폴백 유지). `advanceDays`의 `GM_CONTRACT_EVALUATED` 이벤트에 성적표·대기 오퍼 포함 |
| `src/gm-spring-camp.js` | `finalizeOffseasonAndStartSeason()`에서 `evaluateGMContractRenewal()` 호출 시 `completedYear` 전달. `setupOwnerExpectations()`에서 유저 구단의 `ownerTrust`는 완만한 회귀(`0.85/0.15`)만 적용(AI 구단은 기존 `0.4/0.6` 유지) |
| `src/gm-weekly-sim.js` | 유저 구단의 주간 `ownerTrust` 스윙(`netWins * 1.2`)을 성향별(`PRESTIGE 0.50` / `MONEYBALL 0.35` / `REBUILD 0.20`)로 완화해 리빌딩 1년차 주간 누적 즉사 및 강팀 100점 고착 방지 |
| `src/gm-legacy.js` | `decideRetirementHonor()`에 `item.teamId === context.userTeamId` 가드 추가 (이직 후 구 구단 예산/결번 오조작 차단) |
| `src/gm-ui.js` | `단장실 > 구단주·커리어(career)` 서브탭, 연말 판정 모달(Beat 1) → 커리어 오퍼 화면(Beat 2) → 신임 부임 모먼트(Beat 3), 순차 모달 큐(`YEAR_SETTLEMENT` → `GM_CONTRACT_EVALUATED`), `btnStartNewSeason`/7일 루프 중단 및 진행·변조 게이트, 전역 복귀 바(`#careerGlobalBar`), 팀 전환 시 DOM/STATE/드롭다운 완전 리셋, `STATE._firedEndingShown` 리셋 |
| `index.html` | `단장실` 서브탭 버튼(`구단주·커리어`, 거버넌스 그룹 배치), `#pennantPanel_career`, `#careerNoticeBanner`, `#careerGlobalBar`, 커리어/성적표/오퍼 카드 CSS |
| `tests/gm-career-test.js` | 단위·통합 테스트 (성향별 채점·압축 해소, 우승자 S·최하위 F 도달성, 경질 3종, 명성별 오퍼, 이직 원자성 및 스카우팅/테마/캐시 동기화, Press 공약 연동, 구버전 세이브, 헤드리스 호환) |

> **세이브 복원**: `src/gm-storage.js`의 `hydrateContext`는 `rawContext`의 확장 속성을 자동 보존하므로 `context.gmCareer` 추가를 위한 스토리지 수정이 필요 없다.

---

## 3. 데이터 스키마 (`context.gmCareer`)

`KBO_GM.Career.ensureCareerState(context)`가 구버전 세이브를 포함해 모든 컨텍스트에서 아래 구조를 보장한다.

```js
context.gmCareer = {
  reputation: 50,              // GM 명성 (0~100, 초기 50)
  status: "ACTIVE",            // "ACTIVE" | "CONTRACT_EXPIRED" | "JOB_MARKET" | "RETIRED"
  consecutiveF: 0,             // 연속 F등급 카운터 (2 이상이면 중도 경질)
  totalWins: 0,
  totalLosses: 0,
  totalDraws: 0,
  championships: 0,
  postseasons: 0,
  currentStint: {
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
  stints: [],                  // 종료된 이전 구단 재임 이력
  reviews: [],                 // 연도별 구단주 성적표 (최대 40건)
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
  archetype: "PRESTIGE",       // 정규화된 값: "PRESTIGE" | "MONEYBALL" | "REBUILD"
  archetypeLabel: "명문 구단",
  rank: 2,
  targetRank: 3,
  wins: 82,
  losses: 59,
  draws: 3,
  champion: false,
  postseason: true,
  pledgeCount: 2,              // 해당 연도 정산 공약 수 (0이면 배점 비례 재분배)
  scores: {
    performance: 38,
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
  repDelta: 4,
  repAfter: 54,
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
      estimatedBudget: 4200000, // 총예산 (만원)
      availableBudget: 650000,  // 여유예산 = 예산 - 총연봉 (만원)
      avgOvr1G: 75.4,           // 1군 평균 OVR (스카우팅 칩)
      youngCoreCount: 4,        // U-25 OVR 72+ 인원 (스카우팅 칩)
      years: 3,
      signingBonus: 30000,      // 만원 단위 (3억)
      annualSalary: 30000,      // 만원 단위 (3억)
      totalAmount: 120000,      // 만원 단위 (12억)
      pitch: "안정적인 성과를 인정해 3년 재계약을 제안합니다."
    }
  ]
}
```

---

## 4. 구단주 연말 평가 공식

### 4.1 구단주 성향 정규화 및 가중치 (합계 100)
- **성향 정규화**: `"REBUILDING"`(예: `TEAM_OWNER_ARCHETYPE.HAN`) → `"REBUILD"`. 미지정 성향은 `"MONEYBALL"`로 폴백.

| 항목 | `PRESTIGE` (명문) | `MONEYBALL` (가성비) | `REBUILD` (리빌딩) |
|---|---:|---:|---:|
| `performance` (성적·목표) | 45 | 30 | 20 |
| `finance` (재정·효율) | 15 | 35 | 20 |
| `popularity` (팬심·여론) | 20 | 15 | 15 |
| `development` (육성·미래) | 10 | 10 | 35 |
| `pledge` (공약·신뢰) | 10 | 10 | 10 |

### 4.2 데이터 소스 정합 (시즌 전환 후 호출 안전성)
`finalizeOffseasonAndStartSeason()`(`src/gm-spring-camp.js:1921`) 시점에는 이미 `player.rec`/`team.record`가 0으로 초기화되고 `player.age`가 +1 되어 있다. 따라서 모든 평가 입력은 **초기화되지 않은 정확한 원천**에서 읽는다:
- **순위·승패 (`rank, wins, losses, draws`)**: `context.standings`에서 해당 팀 행 조회(미존재 시 `team.record` 폴백).
- **우승 여부 (`champion`)**: `context.postseasonHistory`에서 `h.year === completedYear && h.championTeamId === team.id` 조회.
- **가용 예산 (`avail`)**: `team.finance && team.finance.year === completedYear && team.finance.booksClosed`이면 `team.finance.closingAvailable`, 아니면 `team.getAvailableBudget ? team.getAvailableBudget() : (team.budget || 0) - payroll`.
- **육성 (`development`)**: 팀 전체 선수(`getAllPlayers()`)에 대해 `const c = (p.career || []).find((x) => x && x.year === completedYear)`를 조회해:
  - 기준 나이: `c ? c.age : p.age` (`<= 25`)
  - 실전 기여(`youngActive`): `rec = (c && c.rec) || p.rec || {}` 기준 `(rec.g || 0) >= 20 || (rec.pa || 0) >= 80 || (rec.ip || 0) >= 50` (단순 `career` 엔트리 존재 여부는 사용하지 않음)
  - 젊은 핵심(`youngCore`): `age <= 25`이면서 `(typeof p.getTrueOvr === "function" ? p.getTrueOvr() : Number(p.ovr) || 0) >= 72`
- **공약 (`pledge`)**: `(team.pressState && Array.isArray(team.pressState.promises) ? team.pressState.promises : [])`에서 `(p.status === "FULFILLED" || p.status === "FAILED") && String(p.settledDate || p.deadline || "").startsWith(String(completedYear))`로 필터링해 `status === "FULFILLED"` 비율 집계.

### 4.3 각 항목 정규화 점수 (`0.00 ~ 1.00`, 인위적 하한 제거)
1. **성적·목표 (`performance`)**:
   - `diff = targetRank - rank`
   - 기본: `clamp(0.65 + diff * 0.14, 0.00, 0.95)`
   - 정규시즌 1위(`rank === 1`): 최소 `0.85` 보장
   - 포스트시즌 진출(`rank <= 5`): `+0.08` (최대 `0.95`)
   - 한국시리즈 우승(`champion`): `1.00`
   - 10위(최하위) 상한: `PRESTIGE` `0.10` / `MONEYBALL` `0.20` / `REBUILD` `0.30`
2. **재정·효율 (`finance`)**:
   - 가용 예산 점수(60%, 구간 선형, 단위 만원):
     - `avail <= -300000` (-30억 이하) → `0.00`
     - `-300000 ~ 0` → `0.00 ~ 0.40` 선형
     - `0 ~ 250000` (0~25억) → `0.40 ~ 0.75` 선형
     - `250000 ~ 500000` (25~50억) → `0.75 ~ 1.00` 선형
     - `>= 500000` (50억 이상) → `1.00`
   - 승당 효율 점수(40%): `winPct = wins / Math.max(1, wins + losses)`, `payRatio = payroll / Math.max(1, leagueAvgPayroll)`. `efficiency = clamp(0.55 + (winPct - 0.5) * 1.2 + (1 - payRatio) * 0.50, 0.00, 1.00)`.
   - 합산: `clamp(budgetScore * 0.6 + efficiency * 0.4, 0.00, 1.00)`
3. **팬심·여론 (`popularity`)**:
   - `fanNorm = clamp(((Number.isFinite(Number(team.fanRatio)) ? Number(team.fanRatio) : 55) - 25) / 65, 0, 1)`
   - `mediaVal = team.realisticGMState && Number.isFinite(Number(team.realisticGMState.mediaSentiment)) ? Number(team.realisticGMState.mediaSentiment) : 50`
   - `mediaNorm = clamp((mediaVal - 20) / 70, 0, 1)`
   - 합산: `clamp(fanNorm * 0.65 + mediaNorm * 0.35, 0.00, 1.00)`
4. **육성·미래 (`development`)**:
   - `youngActiveRatio = Math.min(1, youngActive / 5)`
   - `youngCoreRatio = Math.min(1, youngCore / 4)`
   - 합산: `clamp(youngActiveRatio * 0.55 + youngCoreRatio * 0.45, 0.00, 1.00)`
5. **공약·신뢰 (`pledge`)**:
   - 정산 공약 `total >= 1`: `ratio = clamp(fulfilled / total, 0.00, 1.00)`, 획득 점수 `Math.round(ratio * 10)`.
   - 정산 공약 `total === 0`: `pledge` 10점 배점을 나머지 4개 항목 합계에 비례 재분배(`totalScore = Math.round((sum4 / 90) * 100)`), 표기용 `scores.pledge = null` ("해당 없음").
6. **한국시리즈 우승 보너스**: `champion === true`이면 `totalScore = clamp(Math.max(85, totalScore + 6), 0, 100)` (우승 시 어떤 성향에서도 최소 `S` 등급 보장).

### 4.4 등급, 신임도 변동, GM 명성 변동
| 등급 | 점수 구간 | `ownerTrust` 변동 | `reputation` 기본 변동 |
|---|---|---|---|
| **S** | 84 ~ 100 | `+14` | `+8` |
| **A** | 70 ~ 83 | `+8` | `+5` |
| **B** | 55 ~ 69 | `+2` | `+1` |
| **C** | 40 ~ 54 | `-6` | `-4` |
| **D** | 28 ~ 39 | `-14` | `-9` |
| **F** | 0 ~ 27 | `-22` | `-15` |

- **명성 천장 완충**: 양수 변동(`rawRepDelta > 0`)에는 `Math.max(1, Math.round(rawRepDelta * (1 - repBefore / 140)))`를 적용해 3시즌 만에 100에 포화되는 현상을 방지한다. 한국시리즈 우승 시 추가 `+5` (클램프 0~100).
- `grade === "F"`이면 `consecutiveF += 1`, 아니면 `consecutiveF = 0`.
- `team.ownerTrust = clamp(Math.round(trustBefore + trustDelta), 0, 100)`.
- **주간 신임도 스윙 완화 (`src/gm-weekly-sim.js:930`)**: 유저 구단은 `netWins * (PRESTIGE: 0.50, MONEYBALL: 0.35, REBUILD: 0.20)`으로 완화해 리빌딩 팀의 주간 누적 즉사 및 강팀 100점 고착을 방지한다(AI 구단은 기존 `1.2` 유지).
- **오프시즌 신임도 관성 (`src/gm-spring-camp.js:1382`)**: 유저 구단은 기존 `62*0.6 + trust*0.4` 대신 완만한 회귀 `Math.round(trust * 0.85 + 55 * 0.15)`만 적용(AI 구단은 기존 유지).

---

## 5. 계약 만료 · 경질 · 타 구단 오퍼 상태 머신

### 5.1 시즌 종료 판정 순서 (`evaluateSeasonEnd(context, options)`)
1. `ensureCareerState(context)` 실행.
2. **헤드리스/미결정 안전망**: 이전 시즌 `pendingDecision`이 미해결 상태로 다음 시즌 결산에 도달한 경우 `autoResolvePendingDecision(context)` 실행(현 구단 재계약 오퍼가 있으면 현 구단 수락 우선, 없으면 최상위 오퍼 수락; `options.keepTeamOnHeadless` 시 현 구단 유지).
3. `computeAnnualReview(context, completedYear)` 계산 → `ownerTrust`·`reputation`·`currentStint`·누적 성적 갱신 → `reviews`에 저장(최대 40건).
4. `gmContract.yearsLeft` 1년 차감(`options.decrementYear !== false`).
5. **경질 판정 (우선 검사)**:
   - `trustAfter <= 0` → `"구단주 신임도가 바닥으로 추락하여 단장직에서 해임되었습니다."`
   - `consecutiveF >= 2` → `"2시즌 연속 최하위 평가(F등급)로 단장직에서 해임되었습니다."`
   - `gmContract.yearsLeft <= 0 && trustAfter < 25` → `"임기 만료 심사 결과 구단주 신임도 미달로 재계약이 불발(해임)되었습니다."`
   - 경질 확정 시:
     - `reputation = clamp(reputation - 12, 0, 100)`
     - `careerNews`에 `gm_fired` 추가
     - `offers = generateJobOffers(context, { mode: "REHIRE", year: completedYear })`
     - `offers.length >= 1`: `gmCareer.status = "JOB_MARKET"`, `gmContract.status = "JOB_MARKET"`, `pendingDecision = { year: completedYear, kind: "JOB_MARKET", reason, review, offers }`, 반환 `{ ok: false, status: "JOB_MARKET", evalGrade: review.grade, ownerTrust: trustAfter, review, pendingDecision, reason }`.
     - `offers.length === 0`: `gmCareer.status = "RETIRED"`, `gmContract.status = "FIRED"`, `pendingDecision = null`, 반환 `{ ok: false, status: "FIRED", evalGrade: review.grade, ownerTrust: trustAfter, review, reason }`.
6. **계약 만료 판정** (`gmContract.yearsLeft <= 0 && trustAfter >= 25`):
   - `renewalOffer = buildRenewalOffer(context, review, trustAfter, completedYear)`
   - `rivalOffers = generateJobOffers(context, { mode: "TRANSFER", year: completedYear })`
   - `offers = [renewalOffer, ...rivalOffers]`
   - `options.autoResolve === true`이면 즉시 `acceptJobOffer(context, renewalOffer.offerId)` 실행 후 `{ ok: true, status: "RENEWED", evalGrade: review.grade, review, contract }` 반환.
   - 그 외: `gmCareer.status = "CONTRACT_EXPIRED"`, `gmContract.status = "PENDING_DECISION"`, `pendingDecision = { year: completedYear, kind: "CONTRACT_EXPIRED", reason, review, offers }`, 반환 `{ ok: true, status: "PENDING_DECISION", evalGrade: review.grade, ownerTrust: trustAfter, review, pendingDecision }`.
7. **임기 유지** (`gmContract.yearsLeft > 0`):
   - `gmCareer.status = "ACTIVE"`, `gmContract.status = "ACTIVE"`, `pendingDecision = null`, 반환 `{ ok: true, status: "ACTIVE", evalGrade: review.grade, yearsLeft: gmContract.yearsLeft, ownerTrust: trustAfter, review }`.

### 5.2 오퍼 생성 공식 (`buildRenewalOffer` & `generateJobOffers`, 만원 단위)
- **기본 연봉 기준 (만원)**: `PRESTIGE: 30000` (3억) / `MONEYBALL: 22000` (2.2억) / `REBUILD: 20000` (2억).
- **현 구단 재계약 (`buildRenewalOffer`)**:
  - `years`: `trustAfter >= 80 ? 4 : trustAfter >= 60 ? 3 : trustAfter >= 40 ? 2 : 1`
  - `annualSalary`: `round1000(baseSalary * (0.85 + reputation / 250) * (0.90 + trustAfter / 500))`
  - `signingBonus`: `annualSalary`
  - `totalAmount = signingBonus + annualSalary * years`
- **타 구단 영입 오퍼 (`generateJobOffers`, 결정론적 정렬)**:
  - 후보: `context.kboTeams` 중 `t.id !== context.userTeamId`.
  - **교체 수요 점수**:
    - 목표 미달: `Math.max(0, rank - targetRank) * 15`
    - 하위권(`rank >= 7`): `+20`
    - 리빌딩 성향(`REBUILD`): `+10`
    - **명문 구단 오퍼 보정**: `mode === "TRANSFER" && reputation >= 75 && archetype === "PRESTIGE" && rank > targetRank`이면 `+25` (고명성 단장에게 명문 구단 오퍼가 실제로 도달하도록 보장).
    - 동점 타이브레이크: `hashCode(year + "_" + team.id) % 7`.
  - **명성별 최대 오퍼 수**:
    - `reputation >= 75`: `3`개
    - `55 <= reputation < 75`: `2`개
    - `30 <= reputation < 55`: `TRANSFER` 2개 / `REHIRE` 1개
    - `15 <= reputation < 30`: `1`개 (**반드시 1개 보장** — `REBUILD`/하위권은 정렬 우선순위이지 하드 필터가 아님)
    - `reputation < 15`: `0`개 (재취업 실패 → 커리어 종료)
  - `mode === "REHIRE"`이고 `reputation < 70`이면 상위권 명문(`PRESTIGE && rank <= 4`)을 제외하되, 제외 후 후보가 0개이고 `reputation >= 15`라면 전체 타 구단 중 최고 수요 1개 폴백.
  - **계약 기간 & 연봉**:
    - `years`: `mode === "REHIRE" && reputation < 35 ? 1 : reputation >= 75 ? 4 : reputation >= 55 ? 3 : 2`
    - `annualSalary`: `round1000(baseSalary * (0.85 + reputation / 250))`
    - `signingBonus`: `annualSalary`
    - `totalAmount = signingBonus + annualSalary * years`
  - 각 오퍼에 스카우팅 칩(`estimatedBudget`, `availableBudget`, `avgOvr1G`, `youngCoreCount`)을 함께 계산해 첨부한다.

### 5.3 오퍼 수락 (`acceptJobOffer(context, offerId)`) — 원자적 전환
1. `pendingDecision`과 `offerId` 검증(불일치 시 `{ ok: false, message }`).
2. `isCurrentTeam === true` (현 구단 재계약):
   - `gmContract` 갱신 (`status = "ACTIVE"`, `history.push({ type: "RENEWAL", ... })`)
   - `userTeam.ownerTrust = clamp(Math.round(55 + (userTeam.ownerTrust - 55) * 0.5), 40, 80)` 재앵커링
   - `careerNews`에 `gm_renew` 기록
3. `isCurrentTeam === false` (타 구단 이직 / 재취업):
   - `currentStint` 마감(`endYear`, `endReason: kind === "JOB_MARKET" ? "FIRED" : "EXPIRED_TRANSFER"`) → `gmCareer.stints.push(...)`
   - `context.userTeamId = offer.teamId` 전환
   - `gmCareer.currentStint` 새 구단으로 초기화(`startYear: context.currentYear`), `consecutiveF = 0`
   - 새 구단 `ownerTrust = offer.offerType === "REHIRE" ? 52 : 62`
   - `gmContract` 새 조건으로 갱신 (`status = "ACTIVE"`, `history.push({ type: offer.offerType, teamId: offer.teamId, ... })`)
   - **컨텍스트-레벨 구 구단 상태 정리 및 새 구단 동기화**:
     - 스카우팅 동기화: 새 구단 `facilities.scoutHq` 레벨로 `context.scoutLevel` & `context.scoutDispatch.maxScouts` 갱신 + `context.refreshAllScoutingReports()` 호출 (안개 전장 반전 방지).
     - `context.deptDelegation = {}`, `context.deptEscalationRejects = {}`, `context.deptReports = []` 초기화.
     - `context.pendingEvents`에서 이전 구단 대상 이벤트 정리, `context.todaysBriefing = null` 초기화.
     - `careerNews`에 `gm_transfer` 기록.
4. `gmCareer.status = "ACTIVE"`, `gmCareer.pendingDecision = null`.
5. 반환: `{ ok: true, switchedTeam: !offer.isCurrentTeam, teamId: offer.teamId, offer, message }`.

### 5.4 단장 은퇴 (`retireGM(context)`)
- `currentStint` 마감(`endReason: "RETIRED"`) → `stints.push(...)`
- `gmCareer.status = "RETIRED"`, `gmCareer.pendingDecision = null`, `gmContract.status = "FIRED"`
- UI는 커리어 통산 요약 종결 모먼트(`showFiredEnding`) → 로비 복귀.

---

## 6. UI & UX 설계 (`index.html`, `src/gm-ui.js`)

### 6.1 `단장실 > 구단주·커리어 (career)` 서브탭
- `index.html`의 `단장실` 서브탭 바에서 거버넌스 그룹(`홈 · 프런트 부서장 · 구단주·커리어`)에 배치(`data-pennant-sub="career"`). `pendingDecision` 존재 시 서브탭 버튼 및 최상위 `단장실` 네비게이션에 결정 배지 표시.
- 패널 내부 4개 섹션:
  1. **GM 커리어 KPI 바**: GM 명성(`0~100`), 통산 전적(`W-L-D` · 승률), 한국시리즈 우승, 누적 연봉 수입, 현 계약 잔여 임기.
  2. **계약 협상 / 재취업 시장** (`pendingDecision` 활성 시 최상단 강조, 멀티컬럼 그리드):
     - 현 구단 재계약 카드(`[현 구단 재계약]` 텍스트 배지 + `[현 구단 재계약 수락]`)와 타 구단 오퍼 카드(`[타 구단 이직]` 텍스트 배지 + `[OO 구단으로 이직]`)를 색상 외 텍스트로도 명확히 구분.
     - 각 카드에 **구단주 성향 · 직전/목표 순위 · 예상/여유 예산 · 1군 평균 OVR · U-25 핵심 수 · 계약 조건 · 영입 사유**와 **`[전력 보기]`**(해당 구단 1군 로스터 즉시 이동) 버튼 제공.
     - 타 구단 오퍼가 0건인 `CONTRACT_EXPIRED` 시 `"타 구단 영입 제안 없음 — 현 구단 재계약 또는 은퇴를 선택해 주세요."` 안내 표시.
     - 하단 분리 푸터에 `[단장직 은퇴 (커리어 종료)]` 배치 — 클릭 시 비가역 경고 확인창 후 실행.
  3. **최근 구단주 연말 성적표**: 등급 배지(`S~F`), 총점(`/100`), 신임도/명성 변화, 구단주 코멘트, 5항목 진행 바(`공약 0건` 시 `"해당 없음 · 타 항목 재분배"` 표기).
  4. **역대 재임 이력(`stints`) & 연도별 성적표 테이블(`reviews`)**.

### 6.2 3-Beat 감정 흐름 · 모달 충돌 방지 · 게이트 & 팀 전환 리셋
- **순차 모달 큐 (`advanceDaysUI` & `btnStartNewSeason`)**:
  - 12/31 → 1/1 전환 시 `YEAR_SETTLEMENT` → `GM_CONTRACT_EVALUATED` 순서로 `onClose` 체인 실행(`#gmModalBackdrop` 덮어쓰기 방지).
  - `pendingDecision` 발생 시 7일 청크 루프와 `btnStartNewSeason` 루프를 즉시 중단하고 `openEchoDecisionSheet`를 억제한다.
- **3-Beat 흐름**:
  - **Beat 1 (판정 모달)**: 연말 성적표 요약 + 구단주 코멘트 + `ACTIVE`는 `[확인]`, `CONTRACT_EXPIRED`/`JOB_MARKET`는 `[재계약·이직 오퍼 검토하기 (N건) →]`(클릭 시 `단장실 > 구단주·커리어` 화면으로 이동).
  - **Beat 2 (오퍼 비교 & 전력 탐색)**: 전역 상단 복귀 바(`#careerGlobalBar`)가 모든 탭에 노출되어 타 구단 로스터·순위·기록을 자유롭게 탐색하고 `[계약·오퍼 선택으로 돌아가기 →]`로 복귀 가능. 단, `pendingDecision` 중에는 시간 진행(`advanceDaysUI`, `btnStartNewSeason`, 단축키)과 구단 변조(트레이드·FA·방출·연봉협상)를 게이트로 차단한다.
  - **Beat 3 (부임 모먼트)**: `acceptJobOffer`에서 `switchedTeam === true`이면 `showMoment()`로 **"신임 단장 부임"** 카드(새 구단 컬러·계약 조건·새 구단주 목표)를 띄운다.
- **타 구단 이직 직후 UI/DOM 완전 리셋**:
  - `document.documentElement.dataset.team = ctx.userTeamId` 테마 갱신.
  - 1군/2군 `#rosterTeamSelect` 옵션 재빌드(`dataset.userTeamId` 변경 감지 → `[내 구단]`/`[스카우팅]` 라벨 갱신).
  - `renderHonorNoticeBanner` 및 명예의 전당 대기열을 `item.teamId === ctx.userTeamId`로 필터링.
  - `STATE` 리셋: `rosterViewTeamId = null`, `hallTeamFilter = "USER"`, `pennantSubTab = "home"`, `tradePartnerTeamId = null`, `tradeMyPlayerIds = []`, `tradeTargetPlayerIds = []`, `tradeMyPickRounds = []`, `tradeTargetPickRounds = []`, `exploredTradeOffers = []`, `userFABids = {}` (`ctx.userFABids = STATE.userFABids`), `userSalaryOffers = {}`, `userForeignKeepIds = null`, `foreignKeepInitializedYear = null`, `userForeignSalaryOffers = {}`, `userForeignSignIds = []`, `_lastHdrWins = null`, `_lastHdrLosses = null`, `quickDoneIds = new Set()`, `lastWeeklyReport = null`.
  - `returnToLobby()` 및 새 게임/불러오기 시 `STATE._firedEndingShown = false` 리셋.
- **리그 뉴스 & XSS 방어**: `gmCareer.careerNews`를 뉴스 피드에 합류(`gm_renew` / `gm_fired` / `gm_transfer`), 모든 동적 텍스트에 `esc()` 적용.

---

## 7. 테스트 & 검증 계획

### 7.1 신규 단위·통합 테스트 (`tests/gm-career-test.js`)
- **T1**: 성향 정규화(`REBUILDING` → `REBUILD`) 및 3대 성향별 가중치 합계 100·점수 차별화 검증.
- **T2**: 점수 분포 검증 — 한국시리즈 우승팀 `S(84+)` 도달, 10위 참사 `F(<28)` 도달, `ownerTrust`·`reputation`(천장 완충 포함) 변동 및 0~100 클램프 검증.
- **T3**: 시즌 전환 후 데이터 소스 정합 — `player.rec`/`team.record` 초기화된 상태에서 `standings`·`postseasonHistory`·`closingAvailable`·`player.career(year/age/실전 기준)`·`p.getTrueOvr()`로 정확히 채점되는지 검증.
- **T4**: `team.pressState.promises` (`FULFILLED`/`FAILED` + `settledDate`) 연동 및 공약 0건 시 90점 → 100점 비례 재분배 검증.
- **T5**: 경질 트리거 3종(`ownerTrust <= 0`, `2연속 F`, `만기 trust < 25`) 각각 `JOB_MARKET` 진입 및 명성 `-12` 적용 검증.
- **T6**: 임기 만료(`yearsLeft === 0 && trust >= 25`) `CONTRACT_EXPIRED` 진입, `buildRenewalOffer` 조건, 명성 구간별(`80 / 60 / 40 / 20 / 10`) 타 구단 오퍼 수·명문 오퍼 도달성·명성 `< 15` 0건(`FIRED`/`RETIRED`) 검증.
- **T7**: `acceptJobOffer` — 현 구단 재계약(`ownerTrust` 재앵커링) 및 타 구단 이직 시 `userTeamId`·`gmContract`·`stints`·`scoutLevel`·`refreshAllScoutingReports`·`deptReports` 원자적 전환 및 잘못된 `offerId` 가드 검증.
- **T8**: 구버전 세이브(`gmCareer === undefined`) 무손실 초기화, 결정론(난수 미사용), 헤드리스 자동 해결(`autoResolve` 및 5년 시뮬 Check #10 호환) 검증.
- **T9**: `gm-legacy.js` `decideRetirementHonor`가 이직 후 구 구단 대기열 조작을 차단하는지 검증.

### 7.2 프로젝트 전체 회귀 검증
- `node tests/gm-career-test.js` 전체 PASS
- `node tests/hall-of-fame-test.js` 회귀 PASS
- `npm run build` + `npm run build:check` (18모듈 계약 일치)
- `node tools/sync-tests.mjs` + `npm run sync-tests:check` (18모듈 계약 일치)
- `npm run verify:fast` PASS (자가진단 0 errors, 배선감사 PASS, 밸런스 PASS)
