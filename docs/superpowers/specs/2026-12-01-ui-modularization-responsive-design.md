# UI 모듈 분해(3개 도메인) & 모바일·태블릿 반응형 폴리싱 설계서

- **작성일**: 2026-12-01
- **대상 브랜치**: `feat/ui-modular-responsive`
- **목표**:
  1. 16,211줄로 비대해진 `src/gm-ui.js`에서 결합도가 낮고 독립적인 3개 도메인 UI(~2,700줄)를 전용 모듈(`gm-ui-records.js`, `gm-ui-career.js`, `gm-ui-facilities.js`)로 분리해 유지보수성과 후속 기능(라이벌전·올스타전, 구장·시설·포스팅, TDL) 확장 기반을 마련한다.
  2. Playwright 실측(375×812 모바일 · 768×1024 태블릿 · 1440×900 데스크톱)을 바탕으로 핵심 탭·신규 모달·글로벌 배너의 반응형 레이아웃 깨짐과 가로 오버플로우를 해소한다.

---

## 1. 제약 조건 및 불변 계약

- **외부 의존성 0**: 순수 바닐라 JS(IIFE + `window.KBO_GM` 네임스페이스)와 단일 HTML 번들(`dist/kbo-gm.html`) 구조를 유지한다.
- **순수 이동 원칙**: 모듈 분리 대상 함수의 시뮬레이션 로직, 판정, 한국어 문구, DOM ID, `data-*` 속성, `esc()` XSS 이스케이프는 변경하지 않는다.
- **레거시 세이브 100% 호환**: 저장 데이터 스키마 무변경.
- **빌드·검증 동기화**: `npm run build:check` 및 `npm run sync-tests:check`가 `21 modules` 기준으로 통과해야 한다.
- **단위 테스트 무회귀**: 기존 `national-team`, `gm-career`, `hall-of-fame`, `press-conference`, `game-fx` 테스트가 전부 통과해야 한다.

---

## 2. 아키텍처 — UI 모듈 분해 (`18 → 21` 모듈)

### 2.1 스크립트 로드 순서 (`index.html`)

기존 17개 시뮬레이션·데이터 모듈 뒤에 3개 UI 서브모듈을 로드하고, 마지막에 `src/gm-ui.js`가 부트스트랩한다.

```html
<!-- 기존 17개 코어 모듈 ... -->
<script src="src/gm-ui-records.js"></script>
<script src="src/gm-ui-career.js"></script>
<script src="src/gm-ui-facilities.js"></script>
<script src="src/gm-ui.js"></script>
```

### 2.2 공유 브리지 (`KBO_GM.UIBridge`)

- `src/gm-ui.js` 초기화 시점에 `KBO_GM.UIBridge` 객체를 등록한다.
- 각 서브모듈은 로드 시점이 아니라 **함수 호출 시점**에 `KBO_GM.UIBridge`를 읽어 실행하므로, 로드 순서나 순환 참조 문제가 발생하지 않는다.
- 브리지에는 이동된 함수들이 실제로 참조하는 공용 헬퍼만 최소한으로 노출한다:
  - 상태·DOM: `STATE`, `$`, `esc`, `getContext`
  - 포맷·알림: `fmtEok`, `fmtNum`, `pushNotif`, `showToast`, `renderNotifBadge` (실제 참조 확인 후 최소 집합으로 확정)
  - 화면 전환·렌더: `renderAll`, `switchTab`, `switchArea`, `setSubtab`, `openPlayerModal`
- `src/gm-ui.js`에는 기존 함수명(`renderRecordsTab`, `renderCareerPanel`, `renderFacilitiesTab`, `openNationalTeamCallupModal` 등)의 **얇은 위임 래퍼**를 유지해 기존 이벤트 리스너, 딥링크, `tests/game-fx-test.js` 등 호출부를 변경 없이 보호한다.

### 2.3 분리 대상 3개 모듈

| 신규 파일 | 네임스페이스 | 이동 대상 (기존 `src/gm-ui.js`) | 예상 규모 |
|---|---|---|---|
| `src/gm-ui-records.js` | `KBO_GM.UIRecords` | `renderHonorNoticeBanner`, `renderSeasonRetroHtml`, `renderRecordsTab`, `renderHallOfFameSubtab` 및 전용 로컬 헬퍼 | ~1,330줄 |
| `src/gm-ui-career.js` | `KBO_GM.UICareer` | `renderCareerGlobalBar`, `renderCareerNoticeBanner`, `renderCareerPanel`, 커리어 이직/부임/은퇴 모달, `renderNationalTeamGlobalBar`, `openNationalTeamCallupModal`, `openNationalTeamResultModal` 및 전용 로컬 헬퍼 | ~670줄 |
| `src/gm-ui-facilities.js` | `KBO_GM.UIFacilities` | `renderFacilitiesTab`, `renderManagerTab`, `renderDeptHeadsPanel` 및 전용 로컬 헬퍼 | ~740줄 |

- `src/gm-ui.js`에서 약 2,740줄이 분리되어 ~13,470줄 수준으로 슬림화되며, 이후 2번(구장·시설)은 `gm-ui-facilities.js`, 1번(라이벌전·올스타전)은 신규 `gm-ui-events.js` 등 동일 브리지 패턴으로 확장한다.
- `esc()` 및 기자회견 UI(`openPressConf`, `renderPressRoom`)는 `tests/press-conference-test.js`의 정적 검사와의 호환을 위해 `src/gm-ui.js`에 유지한다.

---

## 3. 빌드·검증·테스트 도구 정합성

1. **모듈 카운트 가드 갱신 (`18 → 21`)**
   - `tools/build.mjs`: `count !== 21`
   - `tools/sync-tests.mjs`: `count !== 21`
2. **DOM 전용 UI 모듈 스킵 일반화 (`name === "gm-ui.js"` → `name.startsWith("gm-ui")`)**
   - `tools/verify.mjs`
   - `tools/hunt.mjs`
   - `tools/selfcheck-legacy.mjs`
   - `tests/press-conference-test.js`
   - `tests/soak-i02-i04-test.js`
   - `tests/spring-camp-elite-cap-test.js`
3. **신규 구조 회귀 테스트 (`tests/ui-modules-test.js`)**
   - `index.html`의 `gm-ui-*.js` 스크립트 순서 및 `gm-ui.js` 최종 로드 검증
   - `node --check` 수준의 구문 정합성 및 `KBO_GM.UIRecords` / `UICareer` / `UIFacilities` / `UIBridge` 등록 확인

---

## 4. 모바일(375×812) · 태블릿(768×1024) 반응형 폴리싱

### 4.1 실측 감사 대상

Playwright로 로컬 서버(`index.html`)를 열고 **375×812**, **768×1024**, **1440×900** 세 뷰포트에서 아래 7개 핵심 화면의 `scrollWidth > clientWidth`(가로 오버플로우), 버튼·텍스트 잘림, 모달 스크롤 불가 여부를 실측한다.

1. 단장실 홈 + 상단 헤더·날짜 진행 바
2. 단장실 › 구단주·커리어 (연말 성적표 + 이직 오퍼 카드 + 재임 이력 표) + `#careerGlobalBar`
3. 선수단 1군 로스터 표 + 선수 상세 모달
4. 기록실 › 명예의 전당 (대기열 카드 + 영구결번 월 + 갤러리)
5. 구단 운영 › 구장·시설·감독/부서장
6. 국가대표 D-7 차출 모달 + `#ntGlobalBar`
7. 국가대표 대회 결과 모달 (우리 구단 리포트 표)

### 4.2 표적 CSS 보강 (`index.html`)

실측에서 발견된 깨짐만 최소한의 `@media (max-width: 768px)` / `@media (max-width: 480px)` 규칙으로 수정한다:
- **글로벌 배너 (`#ntGlobalBar`, `#careerGlobalBar`)**: 768px 이하에서 세로 스택(`flex-direction: column; align-items: stretch; gap: 8px`) 및 CTA 버튼 전폭/줄바꿈 정리.
- **모달 컨테이너 & 내부 테이블**: 모달 본문 `max-height: 85dvh; overflow-y: auto` 및 내부 표에 `overflow-x: auto; -webkit-overflow-scrolling: touch` 래핑으로 375px에서 페이지 전체 가로 스크롤 방지.
- **서브탭 바 & KPI 카드 그리드**: 좁은 화면에서 줄바꿈/가로 스크롤 및 최소 폰트·패딩 보정으로 겹침 제거.
- **데스크톱 1440×900 불변**: 기존 데스크톱 레이아웃은 건드리지 않는다.

---

## 5. 검증 기준 (완료 조건)

1. `node --check src/gm-ui-records.js src/gm-ui-career.js src/gm-ui-facilities.js src/gm-ui.js` 에러 0.
2. `node tools/build.mjs && node tools/sync-tests.mjs && npm run build:check && npm run sync-tests:check` PASS (`21 modules`).
3. 단위 테스트 전체 PASS: `ui-modules-test.js`, `national-team-test.js`, `gm-career-test.js`, `hall-of-fame-test.js`, `press-conference-test.js`, `game-fx-test.js`.
4. Playwright 1440×900 · 768×1024 · 375×812 실측에서 7개 핵심 화면 **콘솔 에러 0건 · 가로 오버플로우 0건**.
