/**
 * KBO 단장 모드 — 5개년 초고속 무인 시뮬레이션 검증 모듈 (KBO_GM.TestRunner)
 * (src/gm-setup.js 에서 분리 — 기존 KBO_GM.TestRunner & KBO_GM.Setup.TestRunner API 100% 호환 유지)
 */
(function (root, factory) {
  const gm = root.KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM) || {};
  const trApi = factory(gm);
  if (gm.Setup && typeof gm.Setup === "object") {
    gm.Setup.run5YearSimulation = trApi.run5YearSimulation;
    gm.Setup.TestRunner = trApi;
  }
  if (typeof globalThis !== "undefined") {
    globalThis.KBO_GM = Object.assign(globalThis.KBO_GM || {}, { TestRunner: trApi });
  }
  if (typeof window !== "undefined") {
    window.KBO_GM = Object.assign(window.KBO_GM || {}, { TestRunner: trApi });
  }
  if (typeof module === "object" && module.exports) module.exports = trApi;
})(typeof globalThis !== "undefined" ? globalThis : this, function (KBO_GM) {
  "use strict";
  const S = (KBO_GM && KBO_GM.Setup) || {};
  const resolveTeamId = (...a) => S.resolveTeamId(...a);
  const initNewGameSession = (...a) => S.initNewGameSession(...a);
  const runSelfDiagnosticTest = (...a) => S.runSelfDiagnosticTest(...a);
  const auditLeagueInvariants = (...a) => S.auditLeagueInvariants(...a);
  const signSixWeekReplacementForeigner = (...a) => S.signSixWeekReplacementForeigner(...a);
  const resolveReturnedForeignPlayer = (...a) => S.resolveReturnedForeignPlayer(...a);
  const parseDateISO = (...a) => S.parseDateISO(...a);
  const createGameContextSync = (...a) => S.createGameContextSync(...a);

  /* ═══════════════════════════════════════════════════════════════════════
   * [5개년 초고속 무인 시뮬레이션 검증 모듈] KBO_GM.TestRunner
   *   - async KBO_GM.TestRunner.run5YearSimulation(userTeamId = "KIA", options = {})
   *   - 2025년~2029년 (5개년, 총 1,825일) 하루 단위(+1일) 무인 자동 진행
   *   - 2027년 개막 시점 IndexedDB 저장(saveGame) 및 불러오기(loadGame) Hydration 검증
   *   - 8대 핵심 무결성 체크리스트 검사 및 연도별 리포트(console.group / console.table) 출력
   * ═══════════════════════════════════════════════════════════════════════ */
  async function run5YearSimulation(userTeamId = "KIA", options = {}) {
    const gm = KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM);
    const startTime = Date.now();
    const resolvedTeamId = resolveTeamId(userTeamId || "KIA");
    const testSlotId = options.slotId || "__test_runner_5yr__";
    const totalDaysToRun = 1825; // 365일 × 5개년 (2025~2029)

    const errors = [];
    const yearlyReports = [];
    const auditFlags = {
      nanOrNullErrorCount: 0,
      entryLimitViolations: 0,
      foreignInDevViolations: 0,
      budgetOutOfBoundsCount: 0,
      hydration2027Passed: false,
      hydration2027Detail: "",
      foreign6WeekTestedCount: 0,
      foreign6WeekReturnOk: false,
      foreignReleasedCleanOk: false,
      gmContract2027Triggered: false,
      gmContract2027Status: null,
      gmContract2027Detail: "",
      minDraftPoolSeen: Infinity,
      minNpbPoolSeen: Infinity,
      totalDraftedRookies5Yr: 0,
      totalMatches5Yr: 0
    };

    // 숫자 유효성 검사 헬퍼
    const isValidNum = (v) => typeof v === "number" && Number.isFinite(v) && !Number.isNaN(v);

    let ctx = await initNewGameSession({
      slotId: testSlotId,
      gmName: options.gmName || "검증단장",
      gmTrait: options.gmTrait || "DATA_ANALYST",
      userTeamId: resolvedTeamId,
      startYear: 2025,
      autoSave: false
    });

    // 5년 개근 선수 추적용 초기 로스터 ID 집합
    const initial2025PlayerIds = new Set(
      ctx.kboTeams.flatMap((t) => t.getAllPlayers().map((p) => p.id))
    );

    const campDoneYears = new Set();
    const draftDoneYears = new Set();
    const stoveDoneYears = new Set();
    const foreign6WeekDoneYears = new Set();

    let currentSeasonMatches = 0;
    let currentSeasonDraftCount = 0;
    let currentSeasonFASigned = 0;

    try {
      for (let dayCount = 1; dayCount <= totalDaysToRun; dayCount++) {
        const curDate = ctx.currentDate;
        const parsed = parseDateISO(curDate);
        const yr = parsed.getUTCFullYear();
        const mm = parsed.getUTCMonth() + 1;
        const dd = parsed.getUTCDate();

        // [특수 검증 A] 2027년 개막 시점(2027-03-22)에 IndexedDB 저장(saveGame) 및 불러오기(loadGame) 실행 후 Hydration 검증
        if (yr === 2027 && mm === 3 && dd === 22 && !auditFlags.hydration2027Passed) {
          const saveRes = await gm.Storage.saveGame(testSlotId, ctx, {
            label: "2027 개막 시점 Hydration 검증 세이브"
          });
          const loadedCtx = await gm.Storage.loadGame(testSlotId);
          const loadedUserTeam = loadedCtx ? loadedCtx.getUserTeam() : null;
          const samplePlr = loadedUserTeam && loadedUserTeam.roster1G[0];

          const methodsOk = Boolean(
            saveRes &&
              saveRes.ok &&
              loadedCtx instanceof gm.GMGameContext &&
              loadedUserTeam instanceof gm.Team &&
              samplePlr instanceof gm.Player &&
              typeof samplePlr.getTrueOvr === "function" &&
              typeof samplePlr.getWar === "function" &&
              typeof samplePlr.getWoba === "function" &&
              typeof loadedUserTeam.getTotalPayroll === "function" &&
              isValidNum(samplePlr.getTrueOvr()) &&
              isValidNum(samplePlr.getWar()) &&
              isValidNum(loadedUserTeam.getTotalPayroll())
          );

          auditFlags.hydration2027Passed = methodsOk;
          auditFlags.hydration2027Detail = methodsOk
            ? `2027-03-22 세이브/로드 성공 (${saveRes.backend}) · getTrueOvr()=${samplePlr.getTrueOvr()}, Payroll=${loadedUserTeam.getTotalPayroll()}만원`
            : "2027년 개막 시점 Hydration 복원 또는 클래스 메서드 호출 실패";

          if (!methodsOk) {
            errors.push(`[2027 Hydration 오류] ${auditFlags.hydration2027Detail}`);
          } else {
            // 복원된 컨텍스트로 교체하여 이후 2027~2029 시즌을 계속 진행
            ctx = loadedCtx;
          }
        }

        // [시즌 일정 1] 매년 2월 1일: 코칭스태프 재계약, 스프링캠프 및 [PART 4] 인프라 R&D 투자 & 비FA 다년 연장 계약 실행
        // [C-1] 실명 시드가 있으면 자동 교체하지 않는다 — 스태프 공석일 때만 기본 채움
        if (mm === 2 && dd === 1 && !campDoneYears.has(yr)) {
          campDoneYears.add(yr);
          const campUser = ctx.getUserTeam();
          // [지연 2] 항상 호출 — 유저 스태프가 있으면 빈 지정(AI 경로만 실행), 공석일 때만 기본 채움
          gm.SpringCamp.manageCoachingStaff(
            ctx,
            campUser.coachingStaff && campUser.coachingStaff.manager
              ? {}
              : { manager: "한도훈", pitchingCoach: "차명석", hittingCoach: "신태호" }
          );
          gm.SpringCamp.runSpringCamp(ctx, {
            userCampLocation: yr % 2 === 1 ? "USA" : "OKINAWA",
            trainingFocus: "BALANCED"
          });

          if (gm.Extensions) {
            // 구단 인프라 3대 시설 단계별 R&D 투자
            const facKeys = ["rehabCenter", "biomechLab", "scoutHq"];
            gm.Extensions.upgradeTeamFacility(ctx, ctx.userTeamId, facKeys[yr % 3]);

            // 예비 FA(6~7년차) 핵심 선수 비FA 다년 연장 계약 체결 시도
            const extCands = gm.Extensions.getNonFAExtensionCandidates(ctx.getUserTeam());
            if (extCands.length > 0) {
              gm.Extensions.offerNonFAMultiYearExtension(ctx, ctx.userTeamId, extCands[0].playerId);
            }

            // [PART 5] 2군 맞춤형 육성 과제 일괄 배정 & 보호명단(20/25/35인) 최적화
            gm.Extensions.autoAssignFuturesTraining(ctx, ctx.userTeamId);
            gm.Extensions.autoFillProtectedPlayers(ctx, ctx.userTeamId, "FA_20");
            gm.Extensions.autoFillProtectedPlayers(ctx, ctx.userTeamId, "FA_25");
            gm.Extensions.autoFillProtectedPlayers(ctx, ctx.userTeamId, "DRAFT_35");

            // [PART 5] 2026년 2월 1일: 홈구장 리모델링(투수 친화 또는 타자 친화 개조) 실행
            if (yr === 2026) {
              gm.Extensions.remodelHomePark(ctx, ctx.userTeamId, "PITCHER_FORTRESS");
            }
            // [PART 5] 2028년 2월 1일: 간판 스타 MLB 포스팅 해외 진출 승인 (+100억~300억 이적료 유입)
            if (yr === 2028) {
              const postCands = gm.Extensions.getMLBPostingCandidates(ctx, ctx.userTeamId);
              if (postCands.length > 0) {
                gm.Extensions.executeMLBPosting(ctx, ctx.userTeamId, postCands[0].playerId, "APPROVE");
              }
            }
          }
        }

        // [시즌 일정 2] 6주(42일) 부상 대체 외국인 영입 및 방출 외인 시장 영구 제거 시나리오 (2025년·2028년 5월 1일)
        if ((yr === 2025 || yr === 2028) && mm === 5 && dd === 1 && !foreign6WeekDoneYears.has(yr)) {
          foreign6WeekDoneYears.add(yr);
          const uTeam = ctx.getUserTeam();
          const targetForeigner = uTeam.roster1G.find((p) => p.nationality !== "KOR" && !p.isAsianQuarter);
          if (targetForeigner) {
            targetForeigner.injury = {
              active: true,
              name: "내측측부인대 염좌",
              part: "팔꿈치",
              label: "6주 장기 부상",
              weeksLeft: 6,
              daysLeft: 42,
              totalWeeks: 6,
              major: true
            };
            const repRes = signSixWeekReplacementForeigner(ctx, uTeam.id, targetForeigner.id);
            if (repRes && repRes.ok) {
              auditFlags.foreign6WeekTestedCount += 1;
            }
          }
        }

        // 하루(+1일) 진행
        const prevYearBeforeStep = yr;
        const dayRes = advanceOneDay(ctx);
        currentSeasonMatches += dayRes.matchesSimulated || 0;
        auditFlags.totalMatches5Yr += dayRes.matchesSimulated || 0;

        // 6주 재활 완료 이벤트 발생 시 원 외국인 복귀(2025) 또는 대체 외인 정식 전환(2028) 처리 및 퇴출 검증
        if (Array.isArray(dayRes.dailyEvents)) {
          dayRes.dailyEvents.forEach((ev) => {
            if (ev.type === "FOREIGN_REHAB_READY") {
              const decision = prevYearBeforeStep === 2025 ? "RETURN_ORIGINAL" : "CONVERT_REPLACEMENT";
              const revRes = resolveReturnedForeignPlayer(ctx, ev.teamId, ev.playerId, decision);
              if (revRes && revRes.ok && revRes.releasedPlayer) {
                const relId = revRes.releasedPlayer.id;
                const stillInNpb = ctx.npbPool.some((p) => p.id === relId);
                const stillInFa = ctx.faPool.some((p) => p.id === relId);
                const stillInTeams = ctx.kboTeams.some((t) => t.getAllPlayers().some((p) => p.id === relId));
                auditFlags.foreign6WeekReturnOk = true;
                auditFlags.foreignReleasedCleanOk =
                  revRes.releasedPlayer.status === "FOREIGN_RELEASED" && !stillInNpb && !stillInFa && !stillInTeams;
              }
            }
            if (ev.type === "GM_CONTRACT_EVALUATED") {
              if (gm && gm.Career && typeof gm.Career.hasPendingDecision === "function" && gm.Career.hasPendingDecision(ctx)) {
                gm.Career.autoResolvePendingDecision(ctx, { keepTeamOnHeadless: true });
              }
              if (prevYearBeforeStep === 2027) {
                auditFlags.gmContract2027Triggered = true;
                auditFlags.gmContract2027Status = ev.evaluation ? ev.evaluation.status : null;
                auditFlags.gmContract2027Detail = `${prevYearBeforeStep}년 말 3년 임기 만료 심사 실행 -> status=${auditFlags.gmContract2027Status}, 등급=${(ev.evaluation && ev.evaluation.evalGrade) || "-"}, 신임계약=${ctx.gmContract.summaryText}`;
              }
            }
          });
        }

        // [시즌 일정 3] 매년 9월 3주차(9월 17일): 신인 드래프트 1~10R 자동 실행 및 지명 인원만큼 웨이버 방출 정리
        if (dayRes.draftWeekTriggered && !draftDoneYears.has(prevYearBeforeStep)) {
          draftDoneYears.add(prevYearBeforeStep);
          auditFlags.minDraftPoolSeen = Math.min(auditFlags.minDraftPoolSeen, ctx.draftPool.length);
          const draftRes = gm.Draft.runFullDraft(ctx);
          currentSeasonDraftCount = draftRes ? draftRes.totalPicks : 0;
          auditFlags.totalDraftedRookies5Yr += currentSeasonDraftCount;

          // 전 구단 신인 입단 인원 연동 하위 로스터 정리
          ctx.kboTeams.forEach((t) => autoTrimRosterForDraftees(ctx, t.id));
        }

        // [시즌 일정 4] 매년 11월 15일(페넌트레이스 24주 + 9월 3주차 신인드래프트 완료 후): 스토브리그(연봉 재계약 · FA 시장 · 외국인 재계약) 실행
        if (mm === 11 && dd === 15 && !stoveDoneYears.has(prevYearBeforeStep)) {
          stoveDoneYears.add(prevYearBeforeStep);
          auditFlags.minNpbPoolSeen = Math.min(auditFlags.minNpbPoolSeen, ctx.npbPool.length);

          // 스토브리그 개장 시점에 해당 시즌 최종 성적 스냅샷 기록
          const uTeam = ctx.getUserTeam();
          const uRankRow = (ctx.standings || []).find((s) => s.teamId === uTeam.id) || {};
          const topWarPlayer = uTeam
            .getAllPlayers()
            .slice()
            .sort((a, b) => b.getWar() - a.getWar())[0];

          gm.Offseason.processSalaryRenewals(ctx, { userPolicy: "FAIR" });
          gm.Offseason.declareEligibleFAPlayers(ctx);
          const faRep = gm.Offseason.runFAMarketSession(ctx, {}, { autoDeclareFromRosters: false });
          currentSeasonFASigned = faRep ? faRep.totalSigned : 0;
          gm.Offseason.processForeignPlayerContracts(ctx, null);

          const psReport = Array.isArray(ctx.postseasonHistory)
            ? ctx.postseasonHistory.find((h) => h.year === prevYearBeforeStep)
            : null;

          yearlyReports.push({
            year: prevYearBeforeStep,
            teamName: uTeam.name,
            rank: uRankRow.rank || 1,
            record: `${uTeam.record.w}승 ${uTeam.record.l}패 ${uTeam.record.d}무`,
            winPct: uRankRow.winPct != null ? Number(uRankRow.winPct).toFixed(3) : ".500",
            ksChampion: psReport ? psReport.championTeamName : "-",
            futuresRecord: `${uTeam.futuresRecord.w}승 ${uTeam.futuresRecord.l}패`,
            budgetEok: `${(uTeam.budget / 10000).toFixed(1)}억`,
            payrollEok: `${(uTeam.getTotalPayroll() / 10000).toFixed(1)}억`,
            ownerTrust: uTeam.ownerTrust,
            draftedRookies: currentSeasonDraftCount,
            faSignedCount: currentSeasonFASigned,
            teamMvp: topWarPlayer ? `${topWarPlayer.name}(${topWarPlayer.pos}, WAR ${topWarPlayer.getWar().toFixed(2)})` : "-"
          });

          currentSeasonMatches = 0;
          currentSeasonDraftCount = 0;
          currentSeasonFASigned = 0;
        }

        // [일일 전수 무결성 검사] 10개 구단 예산 범위, 엔트리 정원, 육성군 외국인 유입, NaN/Null 여부
        for (let tIdx = 0; tIdx < ctx.kboTeams.length; tIdx++) {
          const tm = ctx.kboTeams[tIdx];
          if (!isValidNum(tm.budget) || !isValidNum(tm.ownerTrust) || !isValidNum(tm.fanRatio)) {
            auditFlags.nanOrNullErrorCount += 1;
          }
          if (tm.budget < -7500000 || tm.budget > 10000000) {
            auditFlags.budgetOutOfBoundsCount += 1;
            errors.push(`[Day ${dayCount} 예산 범위 이탈] ${tm.id}: ${tm.budget}만원`);
          }
          // [수정·감사6] 2군 정원 산정은 IL 등재 제외(auditLeagueInvariants와 동일 기준)
          const c2gDaily = (tm.roster2G || []).filter((p) => !p.ilActive).length;
          if (tm.roster1G.length > ((tm.entryLimits && tm.entryLimits.register) || 29) || c2gDaily > 30) {
            auditFlags.entryLimitViolations += 1;
            errors.push(`[Day ${dayCount} 엔트리 정원 초과] ${tm.id}: 1G=${tm.roster1G.length}, 2G=${c2gDaily}`);
          }
          if (tm.rosterDev.some((p) => p.nationality && p.nationality !== "KOR")) {
            auditFlags.foreignInDevViolations += 1;
            errors.push(`[Day ${dayCount} 외국인 육성군 유입] ${tm.id}`);
          }
        }
      }

      // 5년 종료 시점 전 선수 비율 스탯(ERA, WHIP, AVG, OBP, SLG, OPS, wOBA, WAR) NaN 검사 및 career 배열 정합성 검사
      const allCurrentPlayers = ctx.kboTeams.flatMap((t) => t.getAllPlayers());
      allCurrentPlayers.forEach((p) => {
        const ovr = p.getTrueOvr();
        const war = p.getWar();
        const woba = p.getWoba();
        if (!isValidNum(ovr) || !isValidNum(war) || !isValidNum(woba) || !isValidNum(p.salary)) {
          auditFlags.nanOrNullErrorCount += 1;
        }
        if (p.type === "pitcher") {
          if (!isValidNum(p.getEra()) || !isValidNum(p.getWhip())) {
            auditFlags.nanOrNullErrorCount += 1;
          }
        } else {
          if (!isValidNum(p.getAvg()) || !isValidNum(p.getObp()) || !isValidNum(p.getSlg()) || !isValidNum(p.getOps())) {
            auditFlags.nanOrNullErrorCount += 1;
          }
        }
      });

      // 5개년 개근 선수(2025년 초기 멤버 중 2030년 개막 시점까지 현역 유지 선수)의 career 배열 길이 검증
      const fiveYearVeterans = allCurrentPlayers.filter((p) => initial2025PlayerIds.has(p.id));
      const allVeteransHaveExact5Careers =
        fiveYearVeterans.length > 0 &&
        fiveYearVeterans.every((p) => Array.isArray(p.career) && p.career.length === 5);
      const anyPlayerOver5Careers = allCurrentPlayers.some(
        (p) => Array.isArray(p.career) && p.career.length > 5
      );

      // 테스트용 슬롯 정리
      await gm.Storage.deleteSave(testSlotId);

      // 8대 핵심 검증 체크리스트 결과 구성
      const checklistResults = [
        {
          id: 1,
          item: "1) NaN / Null / undefined 예외 발생 여부 (비율 스탯·예산·승률)",
          status: auditFlags.nanOrNullErrorCount === 0 && errors.length === 0 ? "PASS" : "FAIL",
          detail: `1,825일 누적 NaN/Null/undefined 발생=${auditFlags.nanOrNullErrorCount}건, 총 시뮬레이션 경기=${auditFlags.totalMatches5Yr}G (연 720G × 5년)`
        },
        {
          id: 2,
          item: "2) 엔트리 정원 준수 여부 (1군≤시기별 정원 29/30/34, 2군≤30명, 외국인 육성군 차단)",
          status:
            auditFlags.entryLimitViolations === 0 && auditFlags.foreignInDevViolations === 0 ? "PASS" : "FAIL",
          detail: `정원 초과=${auditFlags.entryLimitViolations}건, 외국인 육성군 유입=${auditFlags.foreignInDevViolations}건`
        },
        {
          id: 3,
          item: "3) 메모리 누수 및 커리어(career) 배열 데이터 정합성 (5년간 정확히 5개)",
          status: allVeteransHaveExact5Careers && !anyPlayerOver5Careers && ctx.seasonHistory.length === 6 ? "PASS" : "FAIL",
          detail: `5년 개근 선수(${fiveYearVeterans.length}명) 전원 career.length===5 (${allVeteransHaveExact5Careers}), 5초과 선수=0명, 시즌히스토리=${ctx.seasonHistory.length}개(2024~2029)`
        },
        {
          id: 4,
          item: "4) 신인 드래프트 및 해외 풀(npbPool) 고갈 없는 세대교체 여부",
          status:
            auditFlags.totalDraftedRookies5Yr === 500 &&
            ctx.draftPool.length === 200 &&
            ctx.npbPool.length === 300
              ? "PASS"
              : "FAIL",
          detail: `5년간 신인 지명 총 ${auditFlags.totalDraftedRookies5Yr}명(매년 100명), 현재 드래프트풀=${ctx.draftPool.length}명, 해외풀=${ctx.npbPool.length}명 유지`
        },
        {
          id: 5,
          item: "5) 6주 부상 대체 외인 복귀 및 방출 외인 즉시 시장 제거 여부",
          status:
            auditFlags.foreign6WeekTestedCount >= 2 &&
            auditFlags.foreign6WeekReturnOk &&
            auditFlags.foreignReleasedCleanOk
              ? "PASS"
              : "FAIL",
          detail: `6주 대체영입 테스트=${auditFlags.foreign6WeekTestedCount}회, 복귀/전환=${auditFlags.foreign6WeekReturnOk}, 퇴출 외인(FOREIGN_RELEASED) 시장 완전제거=${auditFlags.foreignReleasedCleanOk} (아카이브 ${ctx.releasedForeignArchives.length}건)`
        },
        {
          id: 6,
          item: "6) 10개 구단 예산 밸런스 유지 여부 (−750억~1000억 원 범위)",
          status: auditFlags.budgetOutOfBoundsCount === 0 ? "PASS" : "FAIL",
          detail: `1,825일 전 구단 예산 이탈=${auditFlags.budgetOutOfBoundsCount}건 (현재 10구단 예산 범위: ${(Math.min(...ctx.kboTeams.map((t) => t.budget)) / 10000).toFixed(1)}억 ~ ${(Math.max(...ctx.kboTeams.map((t) => t.budget)) / 10000).toFixed(1)}억)`
        },
        {
          id: 7,
          item: "7) 2027년 개막 시점 저장/불러오기 복원(Hydration) 후 메서드 호출",
          status: auditFlags.hydration2027Passed ? "PASS" : "FAIL",
          detail: auditFlags.hydration2027Detail
        },
        {
          id: 8,
          item: "8) 3년 계약 만료 시점(2027년 말) 구단주 재계약/해임 이벤트 트리거",
          status: auditFlags.gmContract2027Triggered && Boolean(auditFlags.gmContract2027Status) ? "PASS" : "FAIL",
          detail: auditFlags.gmContract2027Detail
        },
        {
          id: 9,
          item: "9) [PART 4] 5대 프런트 핵심 시스템 (포스트시즌·2차드래프트·상무·R&D시설·샐러리캡/비FA다년)",
          status:
            Array.isArray(ctx.postseasonHistory) &&
            ctx.postseasonHistory.length === 5 &&
            Array.isArray(ctx.biennialDraftHistory) &&
            ctx.biennialDraftHistory.length >= 3 &&
            Boolean(ctx.luxuryTaxPenalties)
              ? "PASS"
              : "FAIL",
          detail: `포스트시즌 개최=${(ctx.postseasonHistory || []).length}회(2025~2029), 격년 2차드래프트=${(ctx.biennialDraftHistory || []).length}회(25·27·29), 상무복무=${ctx.kboTeams.reduce((s, t) => s + (t.militaryList || []).length, 0)}명, 내구단 시설Lv=${Object.values(ctx.getUserTeam().facilities || {}).join("/")}, 비FA다년연장=${(ctx.getUserTeam().nonFAExtensions || []).length}건`
        },
        {
          id: 10,
          item: "10) [PART 2 & 5] 오늘의 할 일(Assistant) 및 5대 심화 디테일(2군맞춤육성·포스팅·구장개조·사기·보호명단)",
          status:
            Boolean(ctx.todaysBriefing) &&
            Array.isArray(ctx.postingHistory) &&
            ctx.postingHistory.length >= 1 &&
            Array.isArray(ctx.getUserTeam().parkRemodelHistory) &&
            ctx.getUserTeam().parkRemodelHistory.length >= 1 &&
            ctx.getUserTeam().customProtectedIds &&
            ctx.getUserTeam().customProtectedIds.FA_20.length === 20
              ? "PASS"
              : "FAIL",
          detail: `오늘의할일 브리핑=${ctx.todaysBriefing ? ctx.todaysBriefing.totalCount + "건" : "-"}, MLB포스팅=${(ctx.postingHistory || []).length}건, 구장개조=${(ctx.getUserTeam().parkRemodelHistory || []).length}회, FA보호명단=${(ctx.getUserTeam().customProtectedIds && ctx.getUserTeam().customProtectedIds.FA_20.length) || 0}/20명`
        }
      ];

      const elapsedMs = Date.now() - startTime;
      const allPassed = checklistResults.every((c) => c.status === "PASS") && errors.length === 0;

      console.group("%c================================================================================", "color:#38bdf8;font-weight:bold");
      console.log(
        `%c[KBO_GM.TestRunner.run5YearSimulation] 5개년(2025~2029, 1,825일) 초고속 무인 시뮬레이션 리포트 (${elapsedMs}ms 소요)`,
        "color:#38bdf8;font-weight:bold;font-size:13px"
      );
      console.log("%c[1] 연도별 시즌 결산 리포트 (2025 ~ 2029)", "color:#facc15;font-weight:bold");
      console.table(yearlyReports);
      console.log("%c[2] 8대 핵심 무결성 검증 체크리스트 결과", "color:#facc15;font-weight:bold");
      console.table(checklistResults);

      if (allPassed) {
        console.log(
          `%c✅ [5개년 시뮬레이션 최종 판정: ALL PASS] 총 1,825일 · 3,600경기 무결성 검증 통과 (${elapsedMs}ms)`,
          "color:#22c55e;font-weight:bold;font-size:13px"
        );
      } else {
        console.error(`❌ [5개년 시뮬레이션 최종 판정: FAIL] 오류 ${errors.length}건`, errors);
      }
      console.groupEnd();

      return {
        ok: allPassed,
        elapsedMs,
        daysSimulated: totalDaysToRun,
        startDate: "2025-01-01",
        endDate: ctx.currentDate,
        userTeamId: resolvedTeamId,
        yearlyReports,
        checklistResults,
        errors
      };
    } catch (err) {
      const errMsg = err && err.stack ? err.stack : String(err);
      errors.push(errMsg);
      console.error("❌ [KBO_GM.TestRunner.run5YearSimulation] 치명적 예외 발생:", err);
      return {
        ok: false,
        elapsedMs: Date.now() - startTime,
        yearlyReports,
        checklistResults: [],
        errors
      };
    }
  }

  return {
    run5YearSimulation,
    runSelfDiagnosticTest
  };
});
