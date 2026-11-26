# 일본 연수 · 호주리그(ABL) · 미국 드라이브라인 유학연수 신청 설계

- **작성일**: 2026-11-26
- **대상 코드베이스**: KBO 단장 모드 (`src/gm-spring-camp.js`, `src/gm-setup.js`, `src/gm-match-sim.js`, `src/gm-ui.js`, `index.html`)
- **핵심 목표**: 국내 유망주·육성 선수를 **일본(NPB 교육리그)** · **호주(ABL 윈터리그)** · **미국(드라이브라인)** 3개 해외 연수 프로그램에 파견(비시즌 4명 + 시즌 중 2군/육성군 단기 3명)하여 능력치·신구종·1군 조기 적응력을 끌어올리는 단장 의사결정 시스템 구현.

---

## 1. 프로그램 카탈로그 (`OVERSEAS_PROGRAMS`)

| ID | 프로그램명 | 비시즌 비용 | 시즌 중 비용 (6주=42일) | 핵심 성장 능력치 | 부가 효과 | 리스크 |
|---|---|---|---|---|---|---|
| `JAPAN_NPB` | **일본 연수 (NPB 교육리그)** | 3,000만원 | 2,100만원 | 투수: `control`, `movement` / 타자: `contact`, `eye`, `defense` (+2~4, 시즌 중 70%) | 투수 신구종 습득 확률 +18%p(비시즌) / +12%p(시즌 중), 구종 숙련도 +3~6, 포지션 숙련도 소폭 상승 | 부상 2% (저위험) |
| `AUSTRALIA_ABL` | **호주리그 (ABL 윈터리그)** | 5,000만원 | 3,500만원 | 투수: `velo`, `stamina`, `control` / 타자: `power`, `contact`, `speed` (+2~5, 시즌 중 70%) | 1군 조기 적응 경험치(`overseasAdaptCredit`) +25 PA / +15 IP (시즌 중 +18 PA / +10 IP) | 부상 6%, 복귀 시 피로 +12 |
| `USA_DRIVELINE` | **미국 드라이브라인 (Driveline)** | 8,000만원 | 5,600만원 | 투수: `velo`, `stuff` / 타자: `power`, `contact` (+3~7, 시즌 중 70%) | 25세 이하 잠재력 상한 돌파(breakout) 확률 15%(비시즌) / 10%(시즌 중) → `potential` +2~4 | 부상 7%, 정체(성과 50%) 18% |

- 모든 능력치 상승은 기존 스프링캠프 상한 규칙(`clamp(val, 20, Math.min(108, (p.potential || 80) + 4))`)을 준수한다.
- 부상 발생 시 기존 부상 구조(`{ active: true, label, weeksLeft, severity }`)를 따르며 해당 선수의 연수 성장 보너스는 미적용된다.

---

## 2. 파견 시기 & 슬롯 규정

### 2.1 비시즌 유학연수 (`mode: "OFFSEASON"`)
- **신청 가능 기간**: 11월 ~ 2월 스프링캠프 완료 전 (비시즌/스토브리그).
- **구단당 정원**: 시즌당 최대 **4명**.
- **대상 자격**: 유저 구단 소속 국내 선수(`nationality === "KOR"`), 비부상, 비징계, 상무(군복무) 제외, 이미 파견 대기/진행 중이 아닌 선수.
- **비용 및 취소**: 신청 시 여유 예산에서 즉시 차감. 정산 전 취소 시 100% 환불.
- **정산 시점**: `runSpringCamp(context, options)` 완료 시 `settleOffseasonOverseasTraining(context, { rng })` 자동 호출 → 능력치·부가효과·부상 일괄 반영 및 리포트 저장.

### 2.2 시즌 중 단기 파견 (`mode: "MIDSEASON"`)
- **신청 가능 기간**: 정규시즌 개막 후 ~ 8월 31일 (4월~8월, 9월 이후에는 시즌 종료 전 귀국 불가하므로 차단).
- **구단당 정원**: 동시 파견 및 시즌당 최대 **3명** (6주 = **42일** 과정).
- **대상 자격**: 유저 구단 **2군(`roster2G`) 또는 육성군(`rosterDev`)** 소속 국내 선수(`nationality === "KOR"`), 비부상, 비징계, 상무 제외, 미파견 상태.
- **로스터·경기 보호 (불변식 유지)**:
  - 선수는 `roster2G` / `rosterDev` 배열에 그대로 남아 `selfCheck` 로스터 인원 불변식을 유지한다.
  - 파견 기간 중 `player.overseasDispatch = { active: true, mode: "MIDSEASON", programId, startDate, returnDate, teamId }` 설정.
  - `src/gm-match-sim.js` `buildMatchLineup`: `!(p.overseasDispatch && p.overseasDispatch.active)` 게이트로 경기 출전 차단.
  - `src/gm-setup.js` `movePlayerEntryWithForeignRule`: 파견 중인 선수의 1군 콜업 차단 (`"해외 유학연수 파견 중인 선수는 복귀 후 1군 등록이 가능합니다."`).
- **자동 귀국 정산**:
  - `src/gm-setup.js` `advanceDays` 일일 루프에서 `processDailyOverseasReturns(context)` 호출.
  - `context.currentDate >= dispatch.returnDate` 도달 시 자동 정산, `player.overseasDispatch = null` 해제, `OVERSEAS_RETURN` 일일 이벤트 및 히스토리 기록.
- **시즌 전환 안전망**:
  - `finalizeOffseasonAndStartSeason(context)` 시작 시 미귀국 잔여 파견이 남아 있으면 강제 귀국 정산(`forceAll: true`)하여 다음 시즌 오염 방지.

---

## 3. 감독·코치 추천 엔진 (`getOverseasRecommendations`)

- **입력**: `(context, teamId, mode = "OFFSEASON", limit = 4)`
- **추천 점수 산정**:
  - **집중 육성(`player.focusTrain`) 지정 선수**: **+25점** (최우선 반영)
  - **나이 가중치**: 24세 이하 +18, 25~27세 +10, 28~30세 +2, 31세 이상 -12
  - **성장 여력**: `Math.max(0, (player.potential || 75) - player.getTrueOvr()) * 1.5`
  - **프로그램별 적합도 보너스**:
    - `JAPAN_NPB`: 투수는 제구(`control`) < OVR 또는 구종 3개 미만(+12), 타자는 선구안(`eye`)·수비(`defense`) 취약 시(+10)
    - `AUSTRALIA_ABL`: 1군 적응 미완료(`exp + credit < 50PA/30IP`) 유망주(+14), 2군 상위 실전 유망주(+6)
    - `USA_DRIVELINE`: 25세 이하 고잠재력(`potential >= 76`) 강속구/거포형(+15)
- **결과 반환**:
  - 상위 `limit`명(비시즌 4명, 시즌 중 3명)에 대해 가장 적합한 프로그램 1종을 자동 매칭하고, 코치 한 줄 추천 사유(`rationale`)와 예상 비용(`cost`)을 함께 반환.
  - 단장은 **"추천안 원클릭 채택"**(`applyRecommendedOverseasPlan`)으로 일괄 신청하거나, 개별 선수·프로그램을 직접 지정/교체(`applyOverseasTraining`, `cancelOverseasTraining`)해 최종 확정 가능.

---

## 4. 1군 조기 적응 연동 (`src/gm-match-sim.js`)

- `lgAdaptMul(player, type)`의 국내 선수 경험치 계산에 `overseasAdaptCredit`을 합산:
  - `const credit = Number((player.overseasAdaptCredit && (isPitcher ? player.overseasAdaptCredit.ip : player.overseasAdaptCredit.pa)) || 0) || 0;`
  - `return exp + cur + credit < threshold ? (isPitcher ? 0.80 : 0.82) : 1;`
- 기존 선수(`overseasAdaptCredit` 없음)는 `credit === 0`이므로 기존 공식 100% 불변.

---

## 5. 데이터 모델 & 구세이브 하위호환

- `context.overseasTraining` 지연 초기화(`ensureOverseasState(context)`):
  ```js
  {
    seasonYear: context.currentYear,
    offseasonQueue: [],   // { id, playerId, playerName, pos, teamId, programId, cost, appliedDate, source: "COACH_REC"|"GM_MANUAL" }
    activeDispatches: [], // { id, playerId, playerName, pos, teamId, programId, mode: "MIDSEASON", cost, startDate, returnDate, source }
    midseasonUsedCount: 0,
    lastReport: null,     // 최근 비시즌 정산 리포트
    history: []           // 누적 정산 이력 (최대 60건)
  }
  ```
- `gm-storage.js`는 컨텍스트/선수 커스텀 프로퍼티를 그대로 직렬화/복원하므로 구세이브 로드 시에도 `ensureOverseasState`만으로 무예외 호환.

---

## 6. UI 배치 (`index.html`, `src/gm-ui.js`)

1. **비시즌 (`#offPanel_camp`)**: `#campResultReport` 위에 `<div id="offseasonOverseasBox" style="margin-top:14px"></div>` 추가.
   - 프로그램 3종 요약 카드(비용·효과·리스크), 감독·코치 추천안 리스트 + **"추천안 원클릭 채택"** 버튼, 단장 직접 지정(선수·프로그램 선택) 폼, 신청 현황(취소 가능) 및 스프링캠프 정산 결과 리포트 표시.
2. **시즌 중 (`#tab_roster2g` — 선수단 2군·육성 탭)**: 2군·육성 목록 하단에 `<div id="midseasonOverseasBox" style="margin-top:14px"></div>` 추가.
   - 현재 파견 중 선수 카드(프로그램명·귀국 예정일·D-day), 2군/육성군 코치 추천안 + **"추천안 원클릭 파견"** 및 단장 직접 지정(최대 3명) 폼, 최근 귀국 리포트 표시.
3. **보안**: 모든 선수명·사유·리포트 텍스트에 `esc()` 적용.

---

## 7. TDD 테스트 계획 (`tests/overseas-training-test.js`)

- **T1**: 감독·코치 추천 엔진 (`focusTrain` 최우선, 프로그램별 적합도·사유, 부상/외국인/시즌 중 1군 제외).
- **T2**: 비시즌 신청·취소 환불·4명 한도·예산 부족 차단 & `runSpringCamp` 자동 정산(일본 신구종/제구, 호주 `overseasAdaptCredit` → `lgAdaptMul` 반영, 드라이브라인 고점 돌파).
- **T3**: 시즌 중 단기 파견(2군/육성군 전용, 3명 한도, 9월 이후 차단) → 파견 중 `buildMatchLineup` 출전 차단 & 1군 콜업 차단 → `advanceDays` 42일 경과 시 자동 귀국 정산 및 플래그 해제.
- **T4**: 시즌 전환 안전망(미귀국 강제 정산) 및 구세이브 하위호환(`overseasTraining` 미존재 컨텍스트 무예외 동작).
