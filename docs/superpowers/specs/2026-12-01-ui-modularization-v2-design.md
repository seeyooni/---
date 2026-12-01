# `src/gm-ui.js` 추가 모듈화 v2 설계 스펙

- **작성일:** 2026-12-01
- **브랜치:** `feat/ui-modularization-v2`
- **목적:** 14,830줄 규모의 `src/gm-ui.js`에서 독립성이 높은 시장·스토브리그 및 오프시즌 렌더러(~2,928줄)를 기존 `KBO_GM.UIBridge` 패턴으로 2개 서브모듈(`src/gm-ui-market.js`, `src/gm-ui-offseason.js`)에 분리하여 유지보수성을 높인다.
- **핵심 원칙:** 기능·DOM·CSS·이벤트 동작 **변경 0% 순수 리팩터링**, 외부 의존성 0개, `src/gm-match-sim.js` 및 게임 엔진 무수정, 레거시 세이브 100% 호환.

---

## 1. 모듈 구조 변경 (22 → 24모듈)

### 1.1 스크립트 로드 순서 (`index.html`)
기존 UI 서브모듈 3개 바로 뒤에 2개를 추가하여 `gm-ui.js` 직전에 로드한다.

```html
<script src="src/gm-ui-records.js"></script>
<script src="src/gm-ui-career.js"></script>
<script src="src/gm-ui-facilities.js"></script>
<script src="src/gm-ui-market.js"></script>
<script src="src/gm-ui-offseason.js"></script>
<script src="src/gm-ui.js"></script>
```

### 1.2 신규 모듈 1: `src/gm-ui-market.js` (`KBO_GM.UIMarket`, ~1,900줄)
- **역할:** 포스팅·FA·외국인·트레이드·해외진출 서브패널 렌더링 및 인센티브/스카우트 보조 헬퍼.
- **패턴:** `(function (root) { "use strict"; const GM = (root.KBO_GM = root.KBO_GM || {}); const B = () => GM.UIBridge || {}; ... GM.UIMarket = { ... }; })(window);`
- **이동 대상 함수 (13개, `KBO_GM.UIMarket`에 모두 export):**
  1. `renderPostingSubPanel`
  2. `faWindowOpenNow`
  3. `readIncentiveClauses`
  4. `mountIncentiveClauseBuilder`
  5. `renderFAProposalEval`
  6. `renderFASubPanel`
  7. `foreignReportSummary`
  8. `addDaysISO`
  9. `applyNpbScoutProgress`
  10. `resolveForeignScoutRequests`
  11. `renderForeignSubPanel`
  12. `renderTradeSubPanel`
  13. `renderOverseasBox`

### 1.3 신규 모듈 2: `src/gm-ui-offseason.js` (`KBO_GM.UIOffseason`, ~1,030줄)
- **역할:** 신인 드래프트·연봉협상·스프링캠프 서브패널 렌더링 및 드래프트 보드/차트 보조 헬퍼.
- **패턴:** `KBO_GM.UIMarket`과 동일한 IIFE + `GM.UIBridge` 참조 패턴.
- **이동 대상 함수 (12개, `KBO_GM.UIOffseason`에 모두 export):**
  1. `renderYouthViewingBoxHtml`
  2. `getUserEstOverallPick`
  3. `formatDraftAvailBadge`
  4. `formatDraftValueBadge`
  5. `renderMyDraftBoardHtml`
  6. `renderDraftPoolTableHtml`
  7. `renderDraftMyPicksLogHtml`
  8. `renderDraftSubPanel`
  9. `salaryGapBarHtml`
  10. `renderSalarySubPanel`
  11. `renderCampSubPanel`
  12. `campResultChartHtml`
- **교차 호출:** `renderCampSubPanel` 내부의 `renderOverseasBox(el, mode)` 호출은 `GM.UIMarket.renderOverseasBox(el, mode)`(또는 `B().renderOverseasBox`)로 위임한다.

---

## 2. `src/gm-ui.js` 브리지 및 위임 계약

### 2.1 `KBO_GM.UIBridge` 확장 (12개 공용 헬퍼 추가)
기존 19개 항목을 유지하면서, 분리된 2개 모듈이 실행 시점에 참조하는 12개 헬퍼를 `GM.UIBridge`에 추가한다.

- 포맷/수치: `fmtRange`, `toEokNum`, `fromEokInput`
- 테마 페이스: `applyFaFace`, `applyForeignFace`, `applyDraftFace`, `applySalaryFace`
- 공용 HTML 빌더: `renderOfferListHtml`, `renderReleasedMarketHtml`, `renderTradeHistoryLogHtml`, `buildAmateurRankingHtml`, `buildNpbPoolHtml`

### 2.2 1줄 위임 래퍼 유지 (`src/gm-ui.js`)
`src/gm-ui.js`의 `bindEvents` 및 `renderOffseasonTab` 등 기존 호출부를 일절 수정하지 않기 위해, 이동된 함수 자리에 1줄 위임 래퍼를 둔다.

```js
const renderPostingSubPanel = (...a) => GM.UIMarket.renderPostingSubPanel(...a);
// ... (나머지 24개 함수 동일 패턴)
```

---

## 3. 빌드·동기화·테스트 계약

1. **`tools/build.mjs` & `tools/sync-tests.mjs`**:
   - 스크립트 모듈 수 가드 `count !== 22` → `count !== 24` 및 에러 메시지 갱신.
   - `node tools/build.mjs` & `node tools/sync-tests.mjs` 실행 후 `npm run build:check`, `npm run sync-tests:check` 통과 필수.
2. **`tests/ui-modules-test.js`**:
   - Test 1: 24개 `gm-*.js` 로드 및 마지막 6개 순서(`gm-ui-records.js`, `gm-ui-career.js`, `gm-ui-facilities.js`, `gm-ui-market.js`, `gm-ui-offseason.js`, `gm-ui.js`) 검증.
   - Test 2: 5개 UI 서브모듈이 DOM 없이 VM 샌드박스에서 등록됨을 검증.
   - Test 3: `build.mjs`·`sync-tests.mjs`의 `count !== 24` 가드 검증.
   - Test 8·9·10: 렌더 마크업/함수 검사를 `src/gm-ui-market.js`로, 이벤트 핸들러 및 `ECHO_TARGET` 검사는 `src/gm-ui.js`로 분리.
   - Test 11 (신규): `KBO_GM.UIMarket` 13개 export 함수 검증.
   - Test 12 (신규): `KBO_GM.UIOffseason` 12개 export 함수 검증 및 `src/gm-ui.js` `UIBridge` 12개 추가 키 존재 검증.
3. **회귀 검증**:
   - 전체 11개 단위/통합 테스트 스위트 PASS (`TOTAL FAILED SUITES: 0`).
   - `node --check`로 `src/gm-ui-market.js`, `src/gm-ui-offseason.js`, `src/gm-ui.js` 문법 검증.
   - Playwright 실브라우저 3-뷰포트(`1440×900`, `768×1024`, `375×812`)에서 FA·트레이드·외국인·드래프트·연봉·캠프 탭 전환 시 콘솔 에러 0건 및 가로 오버플로 0px 확인.

---

## 4. 범위 외 (YAGNI)
- `bindEvents` 내부 클릭 핸들러 분리, CSS/HTML 구조 변경, 신규 게임플레이 기능 추가는 이번 리팩터링 범위에서 제외한다.
