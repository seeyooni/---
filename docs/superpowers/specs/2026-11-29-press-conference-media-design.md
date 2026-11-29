# 기자회견 · 여론/팬심 대응 이벤트 설계서

- 작성일: 2026-11-29
- 목표: FC 26 · Football Manager · NBA 2K MyGM의 장점(상황 인지형 이벤트 · 4대 지표 트레이드오프 · 공개 공약 · 홍보팀장 위임)을 KBO 단장 모드에 녹이되, FC 26/FM 유저가 가장 불만인 "매 경기 같은 질문·무조건 1번 클릭 노가다"를 피한다.
- 대상 모듈: `src/gm-frontoffice.js`(엔진), `src/gm-ui.js`(모달·홍보실 탭), `index.html`(CSS·모달 컨테이너), `src/gm-setup.js`(주간/일일 훅 연결). **18모듈 빌드 계약·무외부의존·100% 구세이브 호환 유지.**
- 테스트: `tests/press-conference-test.js` + `npm run verify:fast` + `build:check`/`sync-tests:check` + Playwright 실화면 QA.

## 1. 벤치마크에서 취할 것·버릴 것
| 게임 | 취할 장점 | 버릴 함정 |
|---|---|---|
| FC 26 (Unexpected Events) | 결정적 순간에만 발생하는 이벤트, 보드/핵심 선수와의 짧은 결정 | 매 경기 반복되는 동일 질문, 사실상 사기 버프용 1번 클릭 |
| Football Manager | 질문별 톤 선택, 선수단 반응(사기), 공약(Promise) 추적, 홍보팀장 위임 | 긍정만 고르면 항상 이득인 단조로움 |
| NBA 2K MyGM | 구단주/팬/선수단/언론 4대 지표 트레이드오프, 단장 성향·평판 | 지표만 오륂고 실제 플레이에 영향 없는 수치 |

## 2. 구조 (18모듈 유지)
- `src/gm-frontoffice.js`의 기존 IIFE 반환 직후에 **두 번째 IIFE**로 `KBO_GM.Press` 네임스페이스를 추가한다. 기존 `FrontOffice`의 `seededRoll`은 export되어 있으므로 `gm().FrontOffice.seededRoll`로 재사용.
- `tools/build.mjs`·`tools/sync-tests.mjs`는 `<script src="src/gm-*.js">` 18개를 세므로, 같은 파일에 네임스페이스를 추가해도 계약이 깨지지 않는다.
- 상태는 **`team.pressState`**에 저장(구세이브는 `ensurePressState(team)`가 자동 생성):
  ```js
  {
    version: 1,
    lastEventDate: null,          // 마지막 돌발 브리핑 날짜 (쿨다운 3주)
    pendingBriefing: null,        // 진행 중 기자회견 (모달 데이터)
    queue: [],                    // 돌발 브리핑 대기열 (최대 2개)
    cooldowns: {},                // triggerKey → 마지막 발생 날짜
    promises: [],                 // 진행 중 공개 공약 [{ id, label, kind, target, deadline, reward, penalty, status }]
    history: [],                  // 최근 40건 { date, trigger, tone, summary, deltas }
    mediaDayDone: {},             // `${year}:${key}` → true (정기 미디어데이 중복 방지)
    prDelegate: { style: "BALANCED" } // 홍보팀장 위임 성향 BALANCED|FRIENDLY|STRICT
  }
  ```
- 기존 지표는 그대로 사용: `team.fanRatio`, `team.ownerTrust`, `team.realisticGMState.mediaSentiment`, 1군 선수 `p.morale`.

## 3. 콘텐츠 (상황 인지형)
### 3-1. 정기 미디어데이 (연 4회 · 직접 참석/위임/걸너뛰기)
| 키 | 시기 | 질문 수 | 주제 |
|---|---|---|---|
| `OPENING` | 3월 22일 전후(개막 주) | 3 | 시즌 목표·전력 평가·젊은 선수 기용 |
| `MIDSEASON` | 7월 16일(올스타 브레이크) | 3 | 상반기 결산·하반기 전략·보강 방향 |
| `DEADLINE` | 7월 31일(트레이드 마감) | 2 | 매수/매도 스탠스·영입 실패 질문 |
| `POSTSEASON` | 포스트시즌 진출 확정 시(10월) | 3 | 우승 각오·로스터 운용·베테랑/유망주 기용 |

- 정기 미디어데이는 `mediaDayDone`으로 연도·키 중복을 막고, 기한(7일) 내 미응답 시 자동으로 "묵묵히 준비" 처리(효과 0, 여론 소폭 -1).

### 3-2. 돌발 브리핑 (시즌 3~5회 · 우선순위 큐 · 쿨다운)
| 트리거 | 조건 | 우선순위 |
|---|---|---|
| `BIG_SIGNING` | 빅 FA/대형 트레이드 영입·방출(연봉 10억+ 또는 OVR 82+ 이적) | 높음 |
| `WIN_STREAK` | 5연승 이상 또는 1위 탈환 | 중 |
| `LOSE_STREAK` | 5연패 이상 | 높음 |
| `STAR_INJURY` | OVR 82+ 핵심 선수 6주+ 부상 | 중 |
| `MANAGER_CONFLICT` | 감독 갈등·선수단 루머(`managerConflict.crisisStage>=1` 또는 `mediaLeakProb>=0.25`) | 높음 |
| `PROMISE_DEADLINE` | 공약 기한 임박(7일 전) | 중 |

- 돌발 브리핑은 **같은 `triggerKey` 재발 쿨다운 6주**, **전역 쿨다운 3주**, 동시 대기열 최대 2개.
- **질문 변형**: 같은 트리거라도 `seededRoll`로 기자 매체(스포츠서울/일간스포츠/연합뉴스/지역지/야구 전문지), 취지, 공격성(순한말/직설/도발)을 다르게 뽑아 문장이 반복되지 않게 한다.
- **"첫 옵션 반복" 페널티**: 최근 3회 연속 같은 톤만 선택하면 4회째부터 효과 50% 감소 + 여론 "형식적 답변" 헤드라인.

## 4. 답변 톤 & 4대 지표 트레이드오프
- 톤 4종(상황에 따라 3~4개 노출): `CONFIDENT`(자신감·공격적) / `PROTECT`(선수 보호·유화) / `VISION`(데이터·장기 비전) / `PRINCIPLE`(구단주·원칙론).
- 각 선택지는 `{ tone, text, effects, promise? }` 구조:
  ```js
  effects: { fan, media, trust, morale }   // ±값 (팬심/여론/구단주/사기)
  promise: { kind, label, target, weeks, reward, penalty } | undefined
  ```
- **상황 적합도 배율**: `situationFit(trigger, tone)` — 연패 중 `CONFIDENT`는 팬심↑지만 사기↓·역풍 위험, 부상 시 `PROTECT`는 사기·여론↑, `PRINCIPLE`은 구단주↑지만 여론↓.
- 효과 적용: `fanRatio`/`mediaSentiment`/`ownerTrust`는 clamp 0~100, `morale`은 1군 전원에 `moraleDelta`를 더하고 `moraleReason`을 "단장 기자회견 발언"으로 갱신.

## 5. 공개 공약(Promise) & 여론 실전 연동
- 공약 종류:
  - `WIN_PCT`: "N주 내 5할 복귀" — 기간 내 승률 ≥ 0.5 달성.
  - `POSTSEASON`: "가을야구 진출" — 시즌 종료 시 5위 이내.
  - `YOUTH`: "유망주 1군 기용 확대" — 4주 내 U25 선수 1군 등록 일수 비율 ≥ 목표.
  - `STREAK_END`: "연패 탈출" — 다음 7경기 내 연패 종료.
- 선언 즉시 `fan +4~8`, `media +5~10`, 기한 내 **성공 시** `fan +6, media +8, trust +4, morale +5` + 축하 리빌 / **실패 시** `fan -8, media -10, trust -6, morale -4` + 역풍 헤드라인.
- `mediaSentiment` 실전 연동(주간 `applyWeeklyMediaInfluence`):
  - 팬심 자연 회복: `(mediaSentiment - 50) / 100 * 0.4` (여론 좋으면 +, 나쁘면 -).
  - 위기(연패 3+ 또는 감독 갈등) 시 팬심 하락 완충: 여론 ≥ 70이면 하락폭 ×0.7, ≤ 35이면 ×1.3.
  - 돌발 브리핑 발생 확률에도 반영(여론 낮을수록 위기형 브리핑 빈도 ↑).
- **홍보팀장(PR) 위임**: `prDelegate.style`에 따라 자동 응답(직접 응답 대비 효과 60%, 공약은 걸지 않음). 위임 결과도 뉴스·기록에 남음.

## 6. UI (`src/gm-ui.js`, `index.html`)
- **단장실 → 홍보실 탭**(`press`): 대기 중 브리핑 카드, 진행 중 공약 진행률, 여론/팬심/구단주/사기 4대 지표 바, 기자회견 히스토리, PR 위임 성향 선택.
- **기자회견장 모달**(`#pressConfModal`): 방송 침대 스타일 — 상단 `LIVE` 배지·구단 로고·기자 매첨명, 중앙 질문 카드, 하단 3~4개 톤 버튼 + 각 버튼에 예상 효과 힌트(↑/↓ 아이콘). `role="dialog" aria-modal="true"` + ESC/배경 클릭은 "나중에 응답"으로만 닫힘(미응답 유지).
- 응답 완료 시 `Fx.reveal({ kind: "SIGN", badge: "기자회견 완료", title: 선택한 발언 요약, chips: ["팬심 +3", "여론 +5", ...] })`.
- 결과는 `context.leagueNews`/`dailyEvents`에 `[기자회견]` 헤드라인으로 추가(모든 문자열 `esc()`).

## 7. 훅 연결 (`src/gm-setup.js`)
- 일일 루프(`advanceDays`) 끝에서 `GM.Press.processDaily(ctx)`:
  1) 정기 미디어데이 날짜 도달 시 `pendingBriefing` 생성.
  2) 돌발 트리거 평가(연승/연패/1위/부상/갈등/공약 기한) → 큐 추가.
  3) 공약 기한 체크 → 성공/실패 정산.
  4) `pendingBriefing`이 있고 PR 위임이 켜져 있으면 자동 응답.
- 주간 정산(`simulateKBOWeek`) 끝에서 `GM.Press.applyWeeklyMediaInfluence(ctx, team)`로 여론→팬심 보정.
- FA/트레이드 성사 지점에서 `GM.Press.notifyBigSigning(ctx, team, player, kind)` 호출(최소 침습: 기존 이벤트 생성부에 1~2줄).

## 8. 검증 계획
- `tests/press-conference-test.js`:
  1. `ensurePressState` 구세이브 초기화·필드 보강.
  2. 정기 미디어데이 생성·중복 방지·기한 미응답 처리.
  3. 돌발 트리거(연패/연승/빅사이닝/부상/갈등) 생성·쿨다운·대기열 상한.
  4. 4톤 효과 트레이드오프 + 상황 적합도 배율 + 동일 톤 반복 페널티.
  5. 공약 생성·성공/실패 정산·역풍 헤드라인.
  6. PR 위임 자동 응답(효과 60%, 공약 없음).
  7. `applyWeeklyMediaInfluence` 여론→팬심 보정.
  8. UI 문자열 `esc()` XSS 방어.
- `npm run verify:fast` 필수 3스위트 + 9지표 기준선 회귀 없음.
- `npm run build`/`build:check`, `npm run sync-tests`/`sync-tests:check`.
- Playwright 실화면 QA: 개막 미디어데이 모달 → 톤 선택 → 지표 변동·뉴스·리빌 확인, 콘솔 에러 0건.
