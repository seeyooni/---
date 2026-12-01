/**
 * KBO 단장 모드 — 구단 운영 · 구장 · 시설 · 감독/부서장 UI 서브모듈 (KBO_GM.UIFacilities)
 * 공용 헬퍼는 실행 시점에 window.KBO_GM.UIBridge를 통해 참조한다.
 */
(function (root) {
  "use strict";
  const GM = (root.KBO_GM = root.KBO_GM || {});
  GM.UIFacilities = {};
})(typeof window !== "undefined" ? window : globalThis);
