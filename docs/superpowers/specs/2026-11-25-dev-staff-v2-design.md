# 선수 육성 플랜 & 코칭스태프 v2 설계 스펙

- **작성일:** 2026-11-25
- **브랜치:** `feat/dev-staff-v2`
- **목표:** KBO GM(단장 전용 커리어)에서 **감독·코치의 현장 자율성을 신뢰할지, 단장이 직접 개입해 육성·인사를 주도할지** 트레이드오프를 고민하게 만들고, 포지션·보직 전환 훈련, 베테랑 멘토링, 코치 유출·유입(이적시장), 내부 승격·인사 이동, 은퇴 선수 코치 연수 제안까지 하나의 프랜차이즈 육성·인사 루프로 연결한다.

---

## 1. 아키텍처 및 불변 제약

### 1.1 접근법 (접근법 A — 기존 모듈 최소 침습 확장)
새 모듈·빌드 로더를 신설하지 않고 기존 책임 경계에 맞춰 확장한다:
- **`src/gm-schema.js`**: `coachTraitsOf`에 해외 연수 수료 보너스(`coach.overseasTrained === true` → 주 특성 `+1.5%p`) 1줄 추가.
- **`src/gm-extensions.js`**: 현장 자율 vs 개입 기조·신뢰도, 포지션·보직 전환 훈련, 베테랑 멘토링, 현장 추천안, 2군 콜업 준비도, 코치 시너지 진단 API 추가.
- **`src/gm-spring-camp.js`**: 코치 유출(타 구단 스카우트 오퍼·신뢰도 마찰 이탈), 코치 유입(FA/외부·타 구단 현직 스카우트·은퇴 레전드·연수 복귀), 구단 내 보직 이동·승격·강등, 내부 감독 승격 후보, 은퇴 선수 코치 연수 제안/수료, 신뢰도 `< 35` 선임 비용 `+15%` 저항 추가.
- **`src/gm-weekly-sim.js`**: `runFuturesWeeklySim` 내부에 **유저 구단 한정** 얇은 주간 훅 연결(현장 신뢰도·기조 육성 배율, `AUTONOMOUS` 미지정 자동 과제, 포지션 전환 주간 진척, 베테랑 멘토링 주간 성장 가속·사기 안정, 주간 신뢰도 드리프트).
- **`src/gm-ui.js`**: 기존 2군·육성 면(`#futuresTrainingBox`, 2군/육성군 표), 오프시즌 캠프·코칭스태프 면(`renderCampSubPanel`), 자구단 선수 모달(`openPlayerModal`) 확장 (`index.html` 새 탭 추가 없음).

### 1.2 전역 불변 제약
1. **기준선 무회귀 (`docs/baseline.json`)**:
   - 기본 기조는 `COLLABORATIVE`(협의 운영), 기본 현장 신뢰도는 `65`(중립 구간 `×1.00`).
   - 모든 v2 주간 훅·유출 오퍼·신뢰도 배율은 **유저 구단 한정**으로 동작하며 AI 구단 시뮬레이션·AI↔AI 시즌 밸런스에는 영향을 주지 않는다.
2. **기존 자가점검 불변**:
   - `getCoachSlotCandidates`의 시드 결정론·3명 후보 수·`selfCheckCoachAppoint` / `selfCheckCoachTraits`를 깨뜨리지 않는다.
   - `appointCoachToSlot`의 신뢰도 `< 35` 비용 저항(`+15%`)은 `context.staffAutonomy`가 있고 `trust < 35`일 때만 적용되어, `selfCheckCoachAppoint`의 기본 목(`staffAutonomy` 없음 → 기본 `65`)은 기존과 100% 동일하게 통과한다.
3. **구세이브 하위호환**:
   - `context.staffAutonomy`, `context.mentorshipPairs`, `context.coachMarket`, `context.coachTrainees`, `player.posConversion`, `coach.overseasTrained`가 모두 `undefined`인 기존 세이브를 로드해도 모든 읽기/실행 API가 예외 없이 중립 기본값으로 동작한다.
4. **보안·접근성**:
   - UI에 삽입되는 모든 동적 문자열은 `esc()`로 이스케이프하고, 기존 CSS 변수·클래스를 사용해 `uicheck` 6케이스(구조·콘솔·AA 대비·aria 0)를 유지한다.

---

## 2. 데이터 모델 (`context`, `player`, `coach`)

모두 plain JSON 호환 구조로 `src/gm-storage.js` 자동 직렬화/복원과 호환된다.

```js
// 1) 현장 자율 vs 개입 상태 (context.staffAutonomy)
context.staffAutonomy = {
  mode: "COLLABORATIVE", // "AUTONOMOUS" | "COLLABORATIVE" | "INTERVENTION"
  trust: 65,             // 0~100 (기본 65)
  lastModeChangeDate: null,
  recentLog: []          // 최대 6건: { date, delta, reason }
};

// 2) 베테랑 멘토링 (context.mentorshipPairs — 최대 3쌍)
context.mentorshipPairs = [
  { id: "mentorId->menteeId", mentorId, menteeId, focusStat, assignedDate }
];

// 3) 포지션·보직 전환 훈련 (player.posConversion)
player.posConversion = {
  targetPos: "3B",       // 목표 포지션 또는 보직 ("SP"|"RP"|"1B"|"2B"|"3B"|"SS"|"LF"|"CF"|"RF"|"DH")
  kind: "SUB",           // "SUB" (부포지션 습득) | "PRIMARY" (주포지션 전환)
  progress: 0,           // 0~100
  startedDate: "2025-04-01"
};

// 4) 코치 유출·유입 상태 (context.coachMarket)
context.coachMarket = {
  year: 2025,
  pendingOutflows: [     // 오프시즌 연 1회 생성 (유저 구단, 최대 2건)
    {
      id, coachIndex, coachName, role, title, group,
      currentSalary, offeredSalary, retainSalary,
      targetTeamId, targetTeamName,
      reasonType,        // "POACH" (타 구단 스카우트) | "FRICTION" (신뢰도 <35 불화 이탈)
      unretainable,      // boolean (FRICTION && trust < 20)
      resolved: false
    }
  ],
  history: []            // 최대 12건: { year, date, type: "OUTFLOW"|"INFLOW"|"INTERNAL"|"TRAINEE", summary }
};

// 5) 은퇴 선수 코치 연수 (context.coachTrainees)
context.coachTrainees = [
  {
    playerId, name, pos, type, retiredYear, careerWAR, legend,
    track: "DOMESTIC",   // "DOMESTIC" (3,000만) | "OVERSEAS" (8,000만, 특성 +1.5%p)
    cost: 3000,
    startedYear: 2025,
    returnYear: 2026,
    status: "TRAINING"   // "TRAINING" | "GRADUATED" | "HIRED"
  }
];
```

---

## 3. 엔진 상세 명세

### 3.1 현장 자율 vs 단장 개입 (`src/gm-extensions.js`)

- **상수:**
  - `STAFF_AUTONOMY_MODES`:
    - `AUTONOMOUS`: `{ key: "AUTONOMOUS", label: "현장 자율", weeklyTrustDelta: 2, directOrderPenalty: -6, coachEffMul: 1.08, convSpeedMul: 1.0, maxConversions: 2, mentorBonusProb: 0.15 }`
    - `COLLABORATIVE`: `{ key: "COLLABORATIVE", label: "협의 운영", weeklyTrustDelta: 0, directOrderPenalty: -2, coachEffMul: 1.00, convSpeedMul: 1.0, maxConversions: 2, mentorBonusProb: 0.15 }`
    - `INTERVENTION`: `{ key: "INTERVENTION", label: "프런트 주도", weeklyTrustDelta: -2, directOrderPenalty: -2, coachEffMul: 0.95, convSpeedMul: 1.25, maxConversions: 3, mentorBonusProb: 0.20 }`
- **API:**
  1. `getStaffAutonomy(context)` *(순수 읽기 — context 미변경)*:
     - `staffAutonomy` 미존재 시 `{ mode: "COLLABORATIVE", trust: 65, tier: "STABLE", tierLabel: "안정", trustEffMul: 1.0, effectiveDevMul: 1.0, coachHireCostMul: 1.0, modeSpec, recentLog: [] }` 반환.
     - 신뢰도 구간:
       - `trust >= 75`: `tier: "HIGH"`, `tierLabel: "강한 신뢰"`, `trustEffMul: 1.08`, `coachHireCostMul: 1.0`
       - `trust >= 35`: `tier: "STABLE"`, `tierLabel: "안정"`, `trustEffMul: 1.00`, `coachHireCostMul: 1.0`
       - `trust < 35`: `tier: "FRICTION"`, `tierLabel: "현장 마찰"`, `trustEffMul: 0.90`, `coachHireCostMul: 1.15`
     - `effectiveDevMul = round3(modeSpec.coachEffMul * trustEffMul)`.
  2. `adjustStaffTrust(context, delta, reason)`:
     - `context.staffAutonomy` 지연 초기화 후 `trust = clamp(trust + delta, 0, 100)`, `delta !== 0`이면 `recentLog` 맨 앞에 `{ date: context.currentDate || null, delta, reason }` 추가(최대 6건 유지).
  3. `setStaffAutonomyMode(context, modeKey)`:
     - 유효한 3종 모드 외에는 `{ ok: false, reason }`.
     - 동일 모드면 `{ ok: true, already: true, state }`.
     - 같은 날(`lastModeChangeDate === context.currentDate`) 재전환이 아니면: `INTERVENTION` 전환 `-3`, `AUTONOMOUS` 전환 `+3`, `COLLABORATIVE` 전환 `0`.
     - `lastModeChangeDate = context.currentDate || null`.
  4. `setPlayerFuturesTraining(context, teamId, playerId, programKey, options = {})` 확장:
     - 기존 시그니처·반환 형식 100% 호환.
     - `teamId === context.userTeamId`이고 신규/변경 지정(`!already`)이며 `!options.silent && !options.fromStaffRecommendation && !options.autoAssign`이면:
       - `modeSpec.directOrderPenalty`만큼 `adjustStaffTrust` 적용 (`AUTONOMOUS` `-6`, 그 외 `-2`).
       - `options.fromStaffRecommendation === true`이면 `+2` 적용.
  5. `stepWeeklyStaffAutonomy(context)` *(주간 훅 — 유저 구단 한정)*:
     - `AUTONOMOUS`: `trust +2` + 2군/육성군 미지정 선수에 `autoAssignFuturesTraining(context, context.userTeamId, { overwrite: false, silent: true })` 자동 배정.
     - `COLLABORATIVE`: `trust > 65`이면 `-1`, `trust < 65`이면 `+1`, `65`면 `0` (로그 미기록, 조용한 수렴).
     - `INTERVENTION`: `trust -2`.

### 3.2 포지션 · 보직 전환 훈련 (`src/gm-extensions.js`)

- **허용 경로 (`getAllowedConversionTargets(player)`):**
  - 투수: `SP` → `["RP"]`, `RP`/`CP` → `["SP"]`
  - 타자:
    - `C` → `["1B", "DH"]` (야수→포수 전환은 금지)
    - `1B` → `["3B", "LF", "RF", "DH"]`
    - `2B` → `["SS", "3B", "1B", "LF", "CF", "RF"]`
    - `SS` → `["2B", "3B", "1B", "LF", "CF", "RF"]`
    - `3B` → `["1B", "2B", "SS", "LF", "RF", "DH"]`
    - `LF`/`RF` → `["CF", "LF", "RF", "1B", "DH"]` (자기 주포지션 제외)
    - `CF` → `["LF", "RF", "2B", "DH"]`
    - `DH` → `["1B", "LF", "RF"]`
- **API:**
  1. `startPositionConversion(context, teamId, playerId, targetPos, kind = "SUB", options = {})`:
     - 검증: 유저/대상 구단 소속, 부상(`injuryWeeks > 0`)·군복무(`militaryStatus`) 불가, `targetPos`가 허용 목록에 포함, `kind === "SUB"`인데 이미 `subPos`에 보유 중이면 차단.
     - 동시 한도: `getStaffAutonomy(context).modeSpec.maxConversions` (`2`명 / `INTERVENTION` `3`명, 이미 진행 중인 선수를 덮어쓰는 경우 제외).
     - 설정: `player.posConversion = { targetPos, kind: kind === "PRIMARY" ? "PRIMARY" : "SUB", progress: 0, startedDate: context.currentDate || null }`.
     - 신뢰도: 유저 구단이고 `!options.silent`이면 `modeSpec.directOrderPenalty` 적용.
  2. `cancelPositionConversion(context, teamId, playerId)`: `delete player.posConversion`.
  3. `stepWeeklyPositionConversions(context, team)` *(주간 훅 — 유저 구단)*:
     - 부상/군복무 중이면 일시정지.
     - 기본 주간 진척: `SUB` `+14`, `PRIMARY` `+9`.
     - 배율: `modeSpec.convSpeedMul` (`1.0` 또는 `1.25`) × `(player.age <= 25 ? 1.15 : 1.0)` × `(team.getCoachEffect ? team.getCoachEffect("defGrowthMul") : 1.0)`.
     - `progress >= 100` 도달 시 완료:
       - `SUB`: `player.subPos`에 `targetPos` 추가(중복 방지).
       - `PRIMARY`: 기존 `player.pos`를 `player.subPos`에 보존(투수 `SP↔RP`는 `pos`·`role` 교체), `player.pos = targetPos`.
       - `delete player.posConversion`, 완료 이벤트 반환(`{ playerId, playerName, targetPos, kind }`).

### 3.3 베테랑 멘토링 (`src/gm-extensions.js`)

- **상수:** `MENTORSHIP_MAX_PAIRS = 3`, `MENTOR_MIN_AGE = 29`, `MENTOR_MIN_OVR = 68`, `MENTEE_MAX_AGE = 24`.
- **API:**
  1. `getMentorshipPairs(context)` *(순수 읽기)*:
     - `context.mentorshipPairs` 중 현재 유저 구단 소속으로 멘토·멘티가 모두 남아 있는 유효 페어만 조인해 반환(`{ id, mentorId, menteeId, mentorName, menteeName, focusStat, focusLabel, assignedDate }`).
  2. `assignMentorship(context, mentorId, menteeId, options = {})`:
     - 검증: 유저 구단 소속, `mentorId !== menteeId`, 동일 타입(`pitcher`/`batter`), 멘토 `age >= 29 && getTrueOvr() >= 68`, 멘티 `age <= 24`, 이미 멘토/멘티로 참여 중이면 차단, 유효 페어 수 `>= 3`이면 차단.
     - `focusStat`: 멘토 `st`의 최상위 스탯 키 자동 선정(투수: `control/stuff/velo/stamina/movement`, 타자: `contact/power/speed/defense/eye`).
     - 저장 및 신뢰도: `options.fromStaffRecommendation`이면 `+2`, 아니면 `!options.silent`일 때 `modeSpec.directOrderPenalty` 적용.
  3. `removeMentorship(context, mentorId, menteeId)`: 해당 페어 제거.
  4. `stepWeeklyMentorship(context, team)` *(주간 훅 — 유저 구단)*:
     - 유효하지 않은 페어(이적·은퇴) 자동 정리.
     - 활성 멘티에게 사기 안정(`morale = Math.min(85, (morale || 70) + 1)`) 및 `runFuturesWeeklySim`에서 사용할 멘토링 보너스 맵(`{ [menteeId]: { bonusProb, focusStat } }`) 제공(`bonusProb`: 기본 `0.15`, `INTERVENTION` `0.20`).

### 3.4 현장 추천안 · 2군 콜업 준비도 · 코치 시너지 진단 (`src/gm-extensions.js`, 순수 읽기)

1. `getStaffRecommendations(context)` → 최대 3건의 추천 배열:
   - 2군/육성군 미지정 유망주 상위 2명 대상 과제 추천(`type: "TRAINING"`, `playerId`, `programKey`, `label`, `reason` — 감독 성향·선수 약점 기반).
   - 멘토링 여석이 있고 적격 멘토·멘티가 있으면 1건 추가(`type: "MENTORSHIP"`, `mentorId`, `menteeId`, `label`, `reason`).
   - `applyStaffRecommendation(context, rec)` 실행 시 해당 과제/멘토링을 `fromStaffRecommendation: true`로 적용하고 현장 신뢰도 `+2`.
2. `getCallupReadinessList(context, teamId)`:
   - 2군·육성군 선수별 1군 동 포지션 최저 주전 OVR 대비 `readiness`:
     - `READY` (`즉시 콜업 가능`): 1군 동 포지션 기준선 `-2` 이상 & 컨디션 `>= 60` & 부상 없음
     - `CLOSE` (`근접`): 기준선 `-7` 이상 & 부상 없음
     - `DEVELOPING` (`육성 필요`): 그 외
3. `getCoachingSynergyReport(context, teamId)`:
   - 코치 효과(`pitTrainMul`, `hitTrainMul`, `defGrowthMul`, `devGrowthMul`, `rehabSpeed`) + 운영 기조 + 신뢰도 배율을 합산한 실효 투수/타자/수비 육성 배율과 가장 낮은 파트(`weakestPart` + 보강 추천 직책명)를 반환.

### 3.5 코치 유출 · 유입 · 내부 승격/인사 이동 · 은퇴 코치 연수 (`src/gm-spring-camp.js`)

1. **신뢰도 `< 35` 코치 선임 비용 저항 (`appointCoachToSlot`)**:
   - 유저 구단이고 `context.staffAutonomy && context.staffAutonomy.trust < 35`이면 후보 요구 연봉을 `round100(cand.salary * 1.15)`로 산정해 예산 체크 및 슬롯 연봉 반영.
   - `context.staffAutonomy`가 없는 경우(구세이브·`selfCheckCoachAppoint`)는 `1.0`배로 기존과 동일.
2. **코치 유출 오퍼 생성 및 대응 (`generateCoachOutflowOffers`, `resolveCoachOutflow`)**:
   - `generateCoachOutflowOffers(context, options = {})` *(오프시즌 연 1회 — `finalizeOffseasonAndStartSeason` 후 또는 오프시즌 진입 시 `coachMarket.year !== currentYear`이면 1회 결정론 생성, 유저 구단 한정)*:
     - 일반 슬롯(`coaches[]` 중 파생 `pitching`/`hitting` 제외, `vacant` 제외)에서:
       - **우수 코치 스카우트(`POACH`)** 1건: 주 특성 `pct` 최상위 코치 대상. 타 KBO 구단 1곳이 `offeredSalary = round100(curSalary * 1.20)` 오퍼. 잔류 필요 연봉 `retainSalary = trust >= 75 ? round100(curSalary * 1.10) : offeredSalary`.
       - **현장 마찰 이탈(`FRICTION`)** 1건(추가): `trust < 35`일 때만 생성. 두 번째 후보 코치 대상, `offeredSalary = round100(curSalary * 1.15)`, `retainSalary = round100(curSalary * 1.25)`, `unretainable = trust < 20`.
   - `resolveCoachOutflow(context, offerId, decision)`:
     - `decision === "RETAIN"`: `unretainable`이면 차단. 증액분(`retainSalary - curSalary`) 여유 예산 확인 후 슬롯 연봉 인상 + `trust +2` + 이력 기록.
     - `decision === "ALLOW"`:
       - 해당 코치를 `targetTeamId`의 유사 역할 슬롯(있으면)에 실제 이동 반영.
       - 우리 팀 슬롯은 `{ name: `${slot.title} 대행`, salary: round100(curSalary * 0.7), vacant: true }`로 전환.
       - `coachMarket.history` 및 `context.leagueNews`에 이동 소식 기록.
3. **코치 유입 / 이적시장 (`getCoachMarketPool`, `recruitCoachFromMarket`)**:
   - `getCoachMarketPool(context)` *(순수 읽기)*: 3가지 경로 통합 리스트 반환:
     - **구단 연수 복귀 (`TRAINEE_RETURN`)**: `context.coachTrainees` 중 `status === "GRADUATED"`인 선수들 (연봉 표준 `12,000만원`, `overseasTrained: track === "OVERSEAS"`).
     - **자유계약·외부 코치 (`FA`)**: 연도 시드 기반 4명 (투수/타격/수비/육성 각 1명, 표준 연봉).
     - **타 구단 현직 코치 스카우트 (`POACH_TARGET`)**: 타 KBO 구단 일반 슬롯 코치 중 특성 상위 3명 (`salary = round100(cur * 1.20)`, `buyout = 2000`만원).
     - **은퇴 레전드 코치 (`RETIRED_LEGEND`)**: `context.retiredArchive` 상위 레전드/베테랑 중 아직 현직 코치/연수 중이 아닌 최대 3명.
     - `trust < 35`일 때 `FA`·`POACH_TARGET`의 표시/실제 연봉에 `+15%` 저항 반영.
   - `recruitCoachFromMarket(context, candidateId, targetSlotIndex)`:
     - 파생 투수/타격 슬롯은 차단(기존 원칙 준수).
     - 여유 예산 확인(연봉 증액분 + 타 구단 스카우트 시 `buyout`).
     - `POACH_TARGET`이면 상대 구단 슬롯을 대행 코치로 교체하고 실제 이동 반영.
     - `TRAINEE_RETURN`이면 `coachTrainees` 항목을 `status: "HIRED"`로 갱신 + `overseasTrained` 복사 + 신뢰도 `+2`.
     - `RETIRED_LEGEND`이면 신뢰도 `+3`.
     - 우리 구단 슬롯 갱신(`vacant: false`, `appointedBy: "GM"`), `coachMarket.history` 기록.
4. **구단 내 코치 승격 · 보직 이동 (`transferCoachInternal`) & 내부 감독 승격 (`getCoachingCandidates`)**:
   - `transferCoachInternal(context, teamId, fromIndex, toIndex)`:
     - 같은 구단 `coaches` 내 두 인덱스(`fromIndex !== toIndex`) 스왑/이동.
     - 그룹 레벨: `"1군" = 2`, `"2군" = 1`, `"육성" = 0`.
     - 이동 방향(`fromGroup → toGroup`):
       - **승격**(`toLevel > fromLevel`): 이동 코치 연봉 `+10%`(여유 예산 체크), 유저 구단이면 신뢰도 **`+2`**.
       - **수평 이동**(`toLevel === fromLevel`): 연봉·신뢰도 변동 `0`.
       - **강등**(`toLevel < fromLevel`): 연봉 유지, 유저 구단이면 신뢰도 **`-3`**.
     - 파생 슬롯(`role === "pitching"`/`"hitting"`)이 포함된 경우 `cs.pitchingCoach.name`/`cs.hittingCoach.name` 및 `salary`를 함께 동기화해 장부 정합성 유지.
     - `coachMarket.history`에 `type: "INTERNAL"` 기록.
   - `getCoachingCandidates(context)` 확장:
     - 유저 구단 `coaches`의 1군 수석코치(`role === "bench"`) 및 2군 감독(`role === "futuresMgr"`)을 `internalPromotion: true`, 합리적 연봉(`45,000만원`)으로 `managers` 후보 최상단에 포함.
     - `manageCoachingStaff`에서 `internalPromotion` 후보로 감독 선임 시 현장 신뢰도 **`+4`** 부여.
5. **은퇴 선수 코치 연수 제안 (`getRetirementTraineeCandidates`, `offerCoachTraining`, `advanceCoachTraineesForYear`)**:
   - `getRetirementTraineeCandidates(context)`: `context.retiredArchive`에서 `teamId === context.userTeamId && reason === "RETIRE"`이고 아직 `coachTrainees`에 등록되지 않은 최근 은퇴자(최근 2시즌 이내, 레전드·통산 WAR 순 최대 5명).
   - `offerCoachTraining(context, playerId, track = "DOMESTIC")`:
     - `DOMESTIC`: `cost = 3000`, `trustDelta = +2`
     - `OVERSEAS`: `cost = 8000`, `trustDelta = +4`
     - 여유 예산 확인 후 `team.budget -= cost`, `context.coachTrainees.push({ ..., returnYear: currentYear + 1, status: "TRAINING" })`, 신뢰도 반영, `coachMarket.history` 기록.
   - `advanceCoachTraineesForYear(context)` *(연도 전환 시 `finalizeOffseasonAndStartSeason` 내부에서 호출)*:
     - `status === "TRAINING" && returnYear <= context.currentYear`인 항목을 `status = "GRADUATED"`로 전환.

---

## 4. UI 통합 명세 (`src/gm-ui.js`)

기존 탭 구조(`index.html`)를 유지하고 3곳에 최소 침습 통합한다:

1. **선수단 › 2군·육성 면 (`renderFuturesTrainingBox` + 2군/육성군 표)**
   - **현장 운영 기조 & 신뢰도 바**: 3단계 기조 버튼(`data-autonomy-mode`), 신뢰도 수치/배지(`강한 신뢰`/`안정`/`현장 마찰`), 실효 육성 배율, 최근 로그 2줄.
   - **현장 추천안 카드**: 최대 3건, `[현장 추천 수락 (+2)]`(`data-accept-staff-rec`) 버튼.
   - **포지션 전환 & 베테랑 멘토링 2열 패널**:
     - 포지션 전환 목록(`진척도 %`, `[취소]` `data-cancel-pos-conv`) + 지정 폼(`선수`·`목표`·`부/주포지션` + `[전환 시작]` `data-start-pos-conv`).
     - 베테랑 멘토링 목록(최대 3쌍, `[해제]` `data-remove-mentorship`) + 지정 폼(`베테랑`·`유망주` + `[멘토링 지정]` `data-assign-mentorship`).
   - **2군·육성군 표**: 기존 열 수 그대로 유지, 선수명 셀에 `콜업 가능` / `근접` 배지 추가.
2. **오프시즌 › 캠프·코칭스태프 면 (`renderCampSubPanel`)**
   - **코치 시너지 진단 배너**: 실효 투수/타자/수비 배율 + 보강 추천 파트 + 신뢰도 마찰 경고.
   - **코치 유출 · 유입 · 인사 이동 · 은퇴 연수 보드**:
     - 유출 오퍼 대기 카드: `[연봉 매칭 잔류]`(`data-resolve-coach-outflow="id:RETAIN"`) / `[이적 허용]`(`data-resolve-coach-outflow="id:ALLOW"`).
     - 구단 내 인사 이동/승격 1줄 컨트롤: 출발 슬롯 → 도착 슬롯 + `[인사 이동 실행]`(`data-transfer-coach-internal`).
     - 코치 영입(유입) 풀: `[연수 복귀]`/`[FA]`/`[타구단 스카우트]`/`[은퇴 레전드]` 배지 + 배치 슬롯 선택 + `[영입]`(`data-recruit-coach-market`).
     - 은퇴 선수 코치 연수 제안 카드: `[국내 연수 3천만 (+2)]` / `[해외 연수 8천만 (+4)]`(`data-offer-coach-training`) + 현재 연수 중 목록.
     - 최근 코치 이동 이력 4줄.
3. **자구단 선수 리포트 모달 (`openPlayerModal`, `isOwnTeam === true`)**
   - 진행 중인 포지션 전환(`목표 포지션 · 진척도 %`) 및 베테랑 멘토링 파트너 1줄 표시.

---

## 5. 검증 계획

### 5.1 단위 테스트 (`tests/dev-staff-v2-test.js`, `T1`~`T9`)
- `T1`: 운영 기조 3단계(`AUTONOMOUS`/`COLLABORATIVE`/`INTERVENTION`), 신뢰도 구간(`75+`/`35~74`/`<35`) 배율, 직접 지시 패널티, 주간 수렴
- `T2`: 2군 과제 직접 지정 vs `AUTONOMOUS` 주간 자동 배정 및 신뢰도 연동
- `T3`: 포지션·보직 전환 경로 검증(`SP↔RP`, 내야↔외야, `C→1B`, 야수→포수 차단), 동시 한도(`2` vs `3`), `SUB`/`PRIMARY` 100% 완료 갱신
- `T4`: 베테랑 멘토링 자격, 3쌍 상한, 주간 성장 가속 및 사기 안정
- `T5`: 현장 추천안 수락(`+2`), 2군 콜업 준비도 3단계, 코치 시너지 진단
- `T6`: 코치 유출(`POACH`·`FRICTION`·`unretainable`) 생성·잔류·이적 허용(타 구단 이동 + 대행 전환) 및 신뢰도 `< 35` 선임 비용 `+15%`
- `T7`: 코치 유입(`FA`·`POACH_TARGET`·`RETIRED_LEGEND`·`TRAINEE_RETURN`), 구단 내 승격(`+2`)·수평(`0`)·강등(`-3`) 및 파생 슬롯 동기화, 내부 감독 승격(`+4`)
- `T8`: 은퇴 선수 코치 연수 제안(`DOMESTIC`/`OVERSEAS`), 1년 뒤 수료 복귀, `overseasTrained` 특성 `+1.5%p` 반영
- `T9`: 구세이브 하위호환(신규 필드 전부 `undefined`), `selfCheckCoachAppoint`/`selfCheckCoachTraits` PASS, AI 구단 무영향

### 5.2 통합·회귀·브라우저 검증
- `node tests/dev-staff-v2-test.js` + `scouting-v2-test.js` + `negotiation-v2-test.js` + `soak-i01-i03-test.js`
- `npm run verify:fast` (`docs/baseline.json` 무회귀)
- `npm run build && npm run build:check`
- `tools/uicheck.mjs` 6케이스 PASS + dev-staff v2 브라우저 스모크 PASS (콘솔 에러 0)
