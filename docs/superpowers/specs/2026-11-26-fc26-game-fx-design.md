# FC26 스타일 게임 이펙트 & 단장 몰입감 연출 설계

- **작성일**: 2026-11-26
- **대상 코드베이스**: KBO 단장 모드 (`index.html`, `src/gm-ui.js`, `tests/game-fx-test.js`)
- **핵심 목표**: FC26 커리어 모드 수준의 **구단 컬러 방송 테마 · 핵심 순간 워크아웃/리빌 카드 & 컨페티 · Web Audio 신디사이저 효과음 · 마이크로 모션**을 의존성 0·18모듈 구조 그대로 통합하여, 144경기와 다년 시즌을 쾌적하게 즐기는 진짜 단장 게임 몰입감을 구현한다.

---

## 1. 아키텍처 선택: `src/gm-ui.js` 내 `KBO_GM.Fx` 서브시스템

- `tools/build.mjs`와 `tools/sync-tests.mjs`가 **18개 모듈 계약**을 검증하므로, 신규 파일 추가 없이 `src/gm-ui.js` 상단에 독립적인 `createFxEngine()` 서브시스템을 구축하고 `KBO_GM.Fx`로 노출한다.
- 모든 브라우저 API(`AudioContext`, `requestAnimationFrame`, `localStorage`, `document`, `matchMedia`)는 존재 여부를 검사해 Node/헤드리스 환경에서도 예외 없이 안전하게 동작(no-op)한다.

---

## 2. 설정 & 상단 헤더 제어 (`GM.Fx` Prefs)

- **영속 저장 키**: `localStorage["kbo_gm_fx_prefs_v1"]` → `{ sound: true, intensity: "full" | "lite" }`
  - 기본값: `{ sound: true, intensity: "full" }` (단, `window.matchMedia("(prefers-reduced-motion: reduce)").matches`가 `true`이고 저장된 사용자 설정이 없으면 초기 강도를 `"lite"`로 존중).
- **UI 컨트롤 (`index.html`, `src/gm-ui.js`)**:
  1. `.top-actions` 헤더 우측에 컴팩트한 사운드 토글 버튼 `#btnFxSound` (`.icon-btn`) 추가 — ON/OFF 아이콘·`aria-pressed`·라벨 갱신, ON 전환 시 확인 `click` SFX 재생.
  2. `#systemMenu` 설정 메뉴(`#btnThemeToggle` 아래)에 연출 강도 토글 `#btnFxIntensity` 추가 (`연출 강도: 기본` ↔ `연출 강도: 간소`).
  3. `document.documentElement.dataset.fx = prefs.intensity` (`"full"` | `"lite"`)로 CSS 레벨에서 즉시 애니메이션 강도 전환.

---

## 3. 구단 컬러 방송 테마 & 연승/연패 오라 (`index.html`, `renderHeader`)

- 기존 `html[data-team]`의 `--team`, `--team-deep`에 더해 `--team-glow`(구단색 반투명 글로우), `--fx-gold`(`#f59e0b`), `--fx-platinum`(`#38bdf8`) CSS 토큰을 활용한다.
- `.top-bar` 하단 미세 팀컬러 방송 라인과 핵심 카드 호버 팀컬러 엣지 글로우를 적용한다.
- **팀 분위기/연승 오라 (`GM.Fx.getStreakMood(streak)`)**:
  - `+3` 이상(3연승+): `"hot"` → `html[data-streak="hot"]` (상단바/엠블럼에 은은한 팀컬러·골드 오라).
  - `-3` 이하(3연패+): `"cold"` → `html[data-streak="cold"]` (차분한 냉각 톤).
  - 그 외: `"neutral"`.
- `html[data-fx="lite"]` 및 `@media (prefers-reduced-motion: reduce)`에서는 모든 장식 키프레임과 전환을 0ms로 축소한다.

---

## 4. FC26 워크아웃 · 리빌 카드 오버레이 & 캔버스 컨페티

- **DOM (`index.html`)**: `#gmToast` 아래에 단일 오버레이 배치:
  - `#fxRevealOverlay` (`role="dialog"`, `aria-live="polite"`, `hidden`)
  - `<canvas id="fxConfettiCanvas" aria-hidden="true"></canvas>`
  - `#fxRevealCard` (등급 클래스 `fx-tier-gold` / `fx-tier-team` / `fx-tier-alert`)
- **카드 등급 자동 분류 (`GM.Fx.classifyRevealTier(payload)`)**:
  - `GOLD`: `kind === "CHAMPION"` 또는 `kind === "POSTSEASON"` 또는 `ovr >= 80` 또는 (`kind === "DRAFT"` && `round === 1`).
  - `TEAM`: 일반 FA 영입, 외국인 영입 타결, 드래프트 2~3R, 트레이드 성사, 해외 연수 돌파.
  - `ALERT`: 핵심 주전 부상 등 경고성 알림 (오버레이를 띄우지 않고 토스트 + `alert` SFX로만 처리해 작업 흐름 방해 방지).
- **스마트 템포 & 스킵 규칙**:
  - `intensity === "full"`: 기본 2,200ms (`CHAMPION`은 2,800ms) 자동 페이드아웃.
  - **클릭 / `Escape` / `Space`** 입력 시 즉시 닫힘(`GM.Fx.dismissReveal()`).
  - 기존 오버레이가 표시 중일 때 새 리빌이 호출되면 큐에 쌓지 않고 타이머를 정리한 뒤 최신 카드로 즉시 교체.
  - `intensity === "lite"` (간소 모드): 풀스크린 오버레이/컨페티를 생략하고 기존 `showToast` + 해당 SFX만 재생.
- **보안**: 카드 내부에 렌더되는 모든 동적 텍스트(`badge`, `stamp`, `title`, `subtitle`, `meta`, `chips`)는 반드시 `esc()`로 이스케이프한다.
- **캔버스 컨페티**: `GOLD` 등급이거나 `confetti: true`일 때 최대 75개 파티클(구단색 + 골드 + 화이트)을 `requestAnimationFrame`으로 1.8초간 낙하 후 캔버스 자동 정리.

---

## 5. 의존성 0 Web Audio 신디사이저 (`GM.Fx.playSfx(type)`)

- 첫 사용자 제스처(`pointerdown` / `keydown`)에서 `AudioContext` / `webkitAudioContext`를 1회 지연 생성·`resume()`.
- `prefs.sound === false`이거나 `AudioContext` 미지원 환경에서는 즉시 `false`를 반환하고 무예외 종료.
- **8종 프리셋** (최대 게인 ≤ `0.16`, 장시간 플레이 피로 최소화):
  - `click`: 140Hz→85Hz 35ms 짧은 UI 틱
  - `sign`: 110Hz 저음 도장 임팩트 + C5→G5 맑은 2화음 차임
  - `draft`: 방송국 지명 벨 (C5→E5→G5→C6 상승 아르페지오)
  - `trade`: 깔끔한 더블 펄스 (E5→A5)
  - `win`: 경쾌한 승리 3화음 (C5→E5→G5)
  - `loss`: 짧고 차분한 하강 2음 (E4→C4)
  - `fanfare`: 우승/포스트시즌 5음 브라스풍 코드 (C5-E5-G5-C6-E6)
  - `alert`: 짧은 경고 더블 비프 (440Hz→330Hz)

---

## 6. 마이크로 모션 & 트리거 연결 맵

### 6.1 마이크로 모션 (`GM.Fx`)
- `animateNumber(el, fromVal, toVal, formatter, durationMs = 280)`: 숫자 카운트업 (`lite` 모드 또는 `rAF` 미지원 시 즉시 최종값 반영).
- `flashEl(el, tone = "good")`: 승/패·계약 반영 요소에 `fx-flash-good` / `fx-flash-bad` / `fx-flash-team` 450ms 엣지 플래시.

### 6.2 이벤트 트리거 연결 (`src/gm-ui.js`)
1. **외국인 선수 협상 타결 (`submitForeignNegotiationOffer` → `SIGNED`)**: `GM.Fx.reveal({ kind: "SIGNING", badge: "외국인 영입 확정", stamp: "OFFICIAL SIGNED", title: player.name, subtitle, ovr, chips })` + `sign` SFX.
2. **FA 계약 타결 (`signFaPlayer` / FA 계약 완료 핸들러)**: `GM.Fx.reveal({ kind: "SIGNING", badge: "FA 계약 타결", stamp: "OFFICIAL SIGNED", ... })` + `sign` SFX.
3. **신인 드래프트 1~3R 지명 (`[data-draft-pick]`)**: `GM.Fx.reveal({ kind: "DRAFT", round, badge: `제${round}라운드 지명`, stamp: "DRAFTED", ... })` + `draft` SFX.
4. **트레이드 성사 (유저 구단 트레이드 완료)**: `GM.Fx.reveal({ kind: "TRADE", badge: "트레이드 공식 발표", stamp: "TRADE OFFICIAL", ... })` + `trade` SFX.
5. **포스트시즌 진출 / 한국시리즈 우승 (`championMomentPayload` / `showMoment`)**: `GM.Fx.reveal({ kind: "CHAMPION", confetti: true, ... })` + `fanfare` SFX.
6. **헤더 렌더 (`renderHeader`)**: 현재 연승/연패 계산 → `GM.Fx.applyStreakMood(streak)` + 예산/승수 변경 시 미세 펄스.
7. **토스트 (`showToast`)**: `good` → `click`/`win` 경량 사운드(중복 방지), `bad` → `alert` 사운드(옵션 `silent`로 중복 억제).

---

## 7. TDD 테스트 계획 (`tests/game-fx-test.js`)

- **T1**: `GM.Fx` 설정 초기화·토글(`setSound`, `setIntensity`)·`localStorage` 저장/복원·`AudioContext`/DOM 미존재 환경 안전 no-op 검증.
- **T2**: `classifyRevealTier` 등급 분류(우승/포스트시즌/1R/OVR 80+ → `GOLD`, 일반 영입/2~3R/트레이드 → `TEAM`, 부상/경고 → `ALERT`) 및 `getStreakMood`(+3→`hot`, -3→`cold`, -2~+2→`neutral`).
- **T3**: 스마트 템포 & 스킵 동작 — `full` 모드 리빌 표시·교체(큐 미적체)·`dismissReveal()` 즉시 닫힘, `lite` 모드 풀스크린 차단(토스트 폴백), `buildRevealHtml`의 `esc()` XSS 방어 확인.
- **T4**: `animateNumber` 카운트업(`lite` 즉시 반영 포함) 및 `playSfx` 프리셋 8종 정상/음소거 반환값 검증.
