// tests/suites.js — 브라우저 검증 페이지(tests/verify.html)의 4스위트 러너.
// verify.html 은 생성물이므로 스위트를 고칠 때는 이 파일을 수정한다.
// (스위트는 로드 완료 후 자동 실행되어 결과를 <pre class="verify-line"> 로 화면에, 원문을 콘솔 [VERIFY] 로 출력한다)
(function () {
  function line(t) { var d = document.createElement('pre'); d.className = 'verify-line'; d.textContent = t; document.body.appendChild(d); }
  window.addEventListener('load', async function () {
    if (!window.KBO_GM) { line('KBO_GM 미로드 — src 경로를 확인하세요'); return; }
    var out = [];
    try { var r = await KBO_GM.TestRunner.runSelfDiagnosticTest(); out.push('자가진단(365일)      : ' + (r.ok ? 'PASS' : 'FAIL') + '  errors=' + (r.errors || []).length); }
    catch (e) { out.push('자가진단      : ERROR ' + e.message); }
    try { var r2 = await KBO_GM.Auditor.runWiringAudit1000(); out.push('배선감사(52,000주)   : ' + (r2.allAssertionsPassed ? 'PASS' : 'FAIL') + '  runs=' + r2.totalRuns); }
    catch (e) { out.push('배선감사      : ERROR ' + e.message); }
    try { var r3 = await KBO_GM.Balance.runBalanceCheck(); out.push('밸런스(8시즌x3)      : ' + (r3.err == null ? 'PASS' : 'FAIL')); }
    catch (e) { out.push('밸런스        : ERROR ' + e.message); }
    try {
      var r4 = await KBO_GM.Balance.runValidationSuite({ seasons: 8, runs: 3 });
      out.push('검증 스위트          : ' + r4.passed + '/' + r4.total + ' PASS');
      r4.targets.forEach(function (t) { out.push('    ' + (t.pass ? '[PASS]' : '[FAIL]') + ' ' + t.name + ' = ' + t.value + '  (목표 ' + t.ref + ')'); });
    } catch (e) { out.push('검증 스위트   : ERROR ' + e.message); }
    try {
      var r5 = KBO_GM.DeptHeads.selfCheck();
      out.push('부서 팀장 자가점검    : ' + (r5.ok ? 'PASS' : 'FAIL ' + r5.errors.join(' | ')));
    } catch (e) { out.push('부서 팀장 자가점검    : ERROR ' + e.message); }
    try {
      var r6 = KBO_GM.SpringCamp.selfCheckCoachAppoint();
      out.push('전 직책 임명 자가점검  : ' + (r6.ok ? 'PASS' : 'FAIL ' + r6.errors.join(' | ')));
    } catch (e) { out.push('전 직책 임명 자가점검  : ERROR ' + e.message); }
    try {
      var r7 = KBO_GM.Setup.selfCheckConvertPlayerRole();
      out.push('보직 전환 자가점검    : ' + (r7.ok ? 'PASS' : 'FAIL ' + r7.errors.join(' | ')));
    } catch (e) { out.push('보직 전환 자가점검    : ERROR ' + e.message); }
    try {
      var r8 = KBO_GM.Economy.selfCheckMediaRights();
      out.push('중계권 모델 자가점검  : ' + (r8.ok ? 'PASS' : 'FAIL ' + r8.errors.join(' | ')));
    } catch (e) { out.push('중계권 모델 자가점검  : ERROR ' + e.message); }
    try {
      var r9 = KBO_GM.Draft.selfCheckDevSigningPool();
      out.push('육성선수 풀 자가점검  : ' + (r9.ok ? 'PASS' : 'FAIL ' + r9.errors.join(' | ')));
    } catch (e) { out.push('육성선수 풀 자가점검  : ERROR ' + e.message); }
    try {
      var r10 = KBO_GM.SpringCamp.selfCheckCoachTraits();
      out.push('코치 특성 자가점검    : ' + (r10.ok ? 'PASS' : 'FAIL ' + r10.errors.join(' | ')));
    } catch (e) { out.push('코치 특성 자가점검    : ERROR ' + e.message); }
    out.forEach(line);
    console.log('[VERIFY]\n' + out.join('\n'));
  });
})();
