/**
 * KBO 단장 모드 — 기록실 · 시즌 회고 · 명예의 전당 UI 서브모듈 (KBO_GM.UIRecords)
 * 공용 헬퍼는 실행 시점에 window.KBO_GM.UIBridge를 통해 참조한다.
 */
(function (root) {
  "use strict";
  const GM = (root.KBO_GM = root.KBO_GM || {});
  GM.UIRecords = {};
})(typeof window !== "undefined" ? window : globalThis);
