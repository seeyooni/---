/**
 * KBO 단장 모드 — 구단주 평가 · 단장 커리어 · 국가대표 UI 서브모듈 (KBO_GM.UICareer)
 * 공용 헬퍼는 실행 시점에 window.KBO_GM.UIBridge를 통해 참조한다.
 */
(function (root) {
  "use strict";
  const GM = (root.KBO_GM = root.KBO_GM || {});
  GM.UICareer = {};
})(typeof window !== "undefined" ? window : globalThis);
