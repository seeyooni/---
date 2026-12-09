/**
 * KBO 단장 모드 — 구단주 평가 · 단장 커리어 · 국가대표 UI 서브모듈 (KBO_GM.UICareer)
 * 공용 헬퍼는 실행 시점에 window.KBO_GM.UIBridge를 통해 참조한다.
 */
(function (root) {
  "use strict";
  const GM = (root.KBO_GM = root.KBO_GM || {});
  const B = () => GM.UIBridge || {};
  const $ = (id) => B().$(id);
  const esc = (s) => B().esc(s);
  const showToast = (msg, type, opts) => B().showToast(msg, type, opts);
  const showMoment = (opts) => B().showMoment(opts);
  const pushNotif = (msg, type, target, when) => B().pushNotif(msg, type, target, when);
  const renderAll = () => B().renderAll();

  /* ── 구단주 연말 평가 · 단장 재계약 / 경질 · 타 구단 이직 (GM 커리어 UI) ── */
  function hasCareerPendingDecision(ctx) {
    return Boolean(ctx && GM.Career && typeof GM.Career.hasPendingDecision === "function" && GM.Career.hasPendingDecision(ctx));
  }

  function guardCareerMutation(ctx) {
    const STATE = B().STATE;
    if (!hasCareerPendingDecision(ctx)) return false;
    showToast("계약·이직 결정을 완료한 뒤 구단 업무를 진행할 수 있습니다.", "bad");
    STATE.activeTab = "pennant";
    STATE.pennantSubTab = "career";
    renderAll();
    return true;
  }

  function showInaugurationMoment(ctx, offer) {
    if (!offer) return;
    const team = ctx.getUserTeam ? ctx.getUserTeam() : null;
    const exp = team && team.ownerExpectation;
    const goalTxt = exp && (exp.goalTitle || exp.title) ? exp.goalTitle || exp.title : `${offer.targetRank}위 이내`;
    showMoment({
      label: "신임 단장 부임",
      kicker: `${ctx.currentYear || 2025}시즌 · ${offer.archetypeLabel}`,
      title: offer.teamName,
      sub: offer.offerType === "REHIRE" ? "재도약의 새 출발" : "새로운 구단에서의 도전",
      line: `${offer.summaryText} 조건으로 공식 부임했습니다. 구단주 목표: ${goalTxt}`,
      chips: [
        `목표 ${offer.targetRank}위`,
        `1군 평균 OVR ${offer.avgOvr1G || "-"}`,
        `초기 신임도 ${team ? team.ownerTrust : 62}/100`
      ],
      cta: "새 구단 업무 시작"
    });
  }

  function onTeamSwitchedUI(ctx, res) {
    const STATE = B().STATE;
    if (!ctx) return;
    document.documentElement.dataset.team = ctx.userTeamId;
    STATE.rosterViewTeamId = null;
    STATE.hallTeamFilter = "USER";
    STATE.pennantSubTab = "home";
    STATE.tradePartnerTeamId = null;
    STATE.tradeMyPlayerIds = [];
    STATE.tradeTargetPlayerIds = [];
    STATE.tradeMyPickRounds = [];
    STATE.tradeTargetPickRounds = [];
    STATE.tradeMyPickYears = {};
    STATE.tradeTargetPickYears = {};
    STATE.tradeMyPickOfferYear = null;
    STATE.tradeTargetPickOfferYear = null;
    STATE.tradeCashToPartner = 0;
    STATE.tradeCashFromPartner = 0;
    STATE.exploredTradeOffers = [];
    if (STATE.userFABids && typeof STATE.userFABids === "object") {
      Object.keys(STATE.userFABids).forEach((k) => delete STATE.userFABids[k]);
    } else {
      STATE.userFABids = {};
    }
    ctx.userFABids = STATE.userFABids;
    STATE.userSalaryOffers = {};
    STATE.userForeignKeepIds = null;
    STATE.foreignKeepInitializedYear = null;
    STATE.userForeignSalaryOffers = {};
    STATE.userForeignSignIds = [];
    STATE._lastHdrWins = null;
    STATE._lastHdrLosses = null;
    STATE.quickDoneIds = new Set();
    STATE.lastWeeklyReport = null;

    // 1군/2군 로스터 구단 셀렉터 라벨([내 구단]/[스카우팅]) 즉시 재빌드 유도
    document.querySelectorAll("#rosterTeamSelect").forEach((sel) => {
      sel.innerHTML = "";
      delete sel.dataset.userTeamId;
    });

    STATE.activeTab = "pennant";
    renderAll();
    if (res && res.switchedTeam && res.offer) {
      showInaugurationMoment(ctx, res.offer);
    }
  }

  function careerVerdictPayload(ctx, evaluation) {
    const rev = (evaluation && evaluation.review) || null;
    const pending = (evaluation && evaluation.pendingDecision) || null;
    const isJobMarket = evaluation && evaluation.status === "JOB_MARKET";
    const isExpired = evaluation && evaluation.status === "PENDING_DECISION";
    const offerCount = pending && Array.isArray(pending.offers) ? pending.offers.length : 0;
    const title = rev ? `${rev.grade}등급 (${rev.totalScore}점)` : (evaluation && evaluation.status) || "평가 완료";
    const sub = isJobMarket
      ? "단장 해임 · 타 구단 영입 제안 도착"
      : isExpired
        ? "계약 임기 만료 · 재계약 / 이직 협상"
        : `${rev ? rev.year : ctx.currentYear - 1}시즌 구단주 연말 평가`;
    const chips = [];
    if (rev) {
      chips.push(`${rev.rank}위 (목표 ${rev.targetRank}위)`);
      chips.push(`신임도 ${rev.trustBefore} → ${rev.trustAfter}`);
      chips.push(`GM 명성 ${rev.repBefore} → ${rev.repAfter}`);
    }
    const line = isJobMarket || isExpired
      ? `${(evaluation && evaluation.reason) || (rev && rev.comment) || ""} (${offerCount}건의 오퍼를 비교하고 구단 전력을 살펴본 뒤 결정하세요.)`
      : (rev && rev.comment) || (evaluation && evaluation.message) || "구단주 연말 평가가 완료되었습니다.";

    return {
      label: isJobMarket ? "구단주 해임 통보" : isExpired ? "단장 계약 만료" : "구단주 연말 성적표",
      kicker: rev ? `${rev.year}시즌 · ${rev.teamName} (${rev.archetypeLabel})` : `${ctx.currentYear - 1}시즌`,
      title,
      sub,
      line,
      chips,
      cta: isJobMarket || isExpired ? `재계약·이직 오퍼 검토하기 (${offerCount}건) →` : "확인",
      _goCareerOnClose: isJobMarket || isExpired
    };
  }

  function renderCareerGlobalBar() {
    const STATE = B().STATE;
    const bar = $("careerGlobalBar");
    const ctx = STATE.ctx;
    const pending = hasCareerPendingDecision(ctx) ? ctx.gmCareer.pendingDecision : null;
    const subBtn = document.querySelector('[data-pennant-sub="career"]');
    if (subBtn) {
      subBtn.innerHTML = pending
        ? `구단주·커리어<span class="subtab-badge-dot">결정</span>`
        : "구단주·커리어";
    }
    if (!bar) return;
    if (!pending) {
      bar.hidden = true;
      bar.innerHTML = "";
      return;
    }
    const label = pending.kind === "JOB_MARKET"
      ? `[재취업 시장] 타 구단 영입 오퍼 ${pending.offers.length}건이 대기 중입니다. (타 구단 1군/2군 로스터·순위 탐색 가능)`
      : `[계약 만료] 재계약·타 구단 이직 오퍼 ${pending.offers.length}건 결정 대기 중입니다.`;
    bar.hidden = false;
    bar.innerHTML = `
      <div>${esc(label)}</div>
      <button type="button" class="btn btn-sm btn-primary" data-goto-career="1">계약·오퍼 선택으로 돌아가기 →</button>
    `;
  }

  function hasNationalTeamPendingCallup(ctx) {
    const nt = ctx && ctx.nationalTeam;
    const pending = nt && nt.pendingCallup;
    return Boolean(pending && !pending.decided && Array.isArray(pending.userPlayers) && pending.userPlayers.length > 0);
  }

  function renderNationalTeamGlobalBar() {
    const STATE = B().STATE;
    const bar = $("ntGlobalBar");
    const ctx = STATE.ctx;
    if (!bar) return;
    if (hasNationalTeamPendingCallup(ctx)) {
      const p = ctx.nationalTeam.pendingCallup;
      const benefitNote = p.militaryBenefitRule === "MEDAL"
        ? "동메달 이상 병역 특례"
        : p.militaryBenefitRule === "GOLD"
          ? "금메달 병역 특례"
          : "FA 포상 포인트";
      bar.hidden = false;
      bar.innerHTML = `
        <div><strong>[국가대표 차출 통보]</strong> ${esc(String(p.year))} ${esc(p.label)} (${esc(p.startDate)} 개막 · ${esc(benefitNote)}) — 우리 구단 ${p.userPlayers.length}명 협조/불참 결정 대기</div>
        <button type="button" class="btn btn-sm btn-primary" data-open-nt-callup="1">차출 결정하기 →</button>
      `;
      return;
    }
    const active = ctx && ctx.nationalTeam && ctx.nationalTeam.activeTournament;
    if (active && active.inSeason !== false) {
      const myCount = Array.isArray(active.userPlayerIds) ? active.userPlayerIds.length : 0;
      bar.hidden = false;
      bar.innerHTML = `
        <div><strong>[국가대표 대회 진행 중]</strong> ${esc(String(active.year))} ${esc(active.label)} (${esc(active.startDate)} ~ ${esc(active.endDate)})${myCount > 0 ? ` — 우리 구단 ${myCount}명 차출 중 (1군 경기 제외)` : ""}</div>
      `;
      return;
    }
    bar.hidden = true;
    bar.innerHTML = "";
  }

  function openNationalTeamCallupModal(ctx, onClose) {
    if (!ctx || !hasNationalTeamPendingCallup(ctx)) {
      if (typeof onClose === "function") onClose();
      return;
    }
    const pending = ctx.nationalTeam.pendingCallup;
    const bd = $("gmModalBackdrop");
    if (!bd) return;
    const decisions = {};
    pending.userPlayers.forEach((u) => {
      decisions[u.playerId] = u.decision === "DECLINE" ? "DECLINE" : "ACCEPT";
    });

    const benefitBadge = pending.militaryBenefitRule === "MEDAL"
      ? `<span class="inline-tag" style="background:var(--good-soft);color:var(--good)">동메달 이상 병역 특례</span>`
      : pending.militaryBenefitRule === "GOLD"
        ? `<span class="inline-tag" style="background:var(--good-soft);color:var(--good)">금메달 병역 특례</span>`
        : `<span class="inline-tag">FA 포상 포인트</span>`;
    const seasonBadge = pending.inSeason
      ? `<span class="inline-tag" style="background:var(--bad-soft);color:var(--bad)">시즌 중 ${pending.days}일 이탈 (등록일수 보상)</span>`
      : `<span class="inline-tag">비시즌 대회 (${pending.days}일)</span>`;

    const renderBody = () => {
      const rowsHtml = pending.userPlayers.map((u) => {
        const dec = decisions[u.playerId] || "ACCEPT";
        const isUnfulfilled = u.militaryStatus === "UNFULFILLED";
        const milTag = isUnfulfilled
          ? `<span class="inline-tag" style="background:var(--warn-soft,#fef3c7);color:var(--warn,#b45309)">병역 미필</span>`
          : u.militaryStatus === "EXEMPT"
            ? `<span class="inline-tag">병역 면제</span>`
            : `<span class="inline-tag">군필</span>`;
        const condNote = u.injured
          ? `부상 중 (불참 시 정당한 사유 — 패널티 경감)`
          : u.fatigue >= 65
            ? `피로 ${u.fatigue} (불참 시 정당한 사유 — 패널티 경감)`
            : `피로 ${u.fatigue} · 건강`;
        const impactNote = dec === "ACCEPT"
          ? (pending.inSeason ? `협조 시 ${pending.days}일간 1군 경기 제외 + 피로 누적 · 대회 성적에 따라 사기/포인트/특례 보상` : `협조 시 비시즌 대표팀 합류 · 피로 누적 · 대회 성적에 따라 사기/포인트 보상`)
          : u.justified
            ? `정당한 사유(부상/피로) 불참 요청: 선수 사기 -3, 여론/신뢰도 패널티 없음 · 타 구단 대체 발탁`
            : (pending.militaryBenefit && isUnfulfilled
              ? `건강한 미필 선수 불참 요청: 병역 특례 기회 상실로 사기 -25, 팬 여론 -4, 구단주 신뢰 -2`
              : `건강한 주전 불참 요청: 선수 사기 -12, 팬 여론 -4, 구단주 신뢰 -2`);
        return `
          <div style="border:1px solid var(--border);border-radius:10px;padding:12px;margin-bottom:10px;background:var(--surface-2,transparent)">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
              <div>
                <strong>${esc(u.name)}</strong> <span class="tiny muted">${esc(u.pos)} · ${u.age}세 · OVR ${u.ovr}</span>
                ${milTag}
              </div>
              <div style="display:flex;gap:6px">
                <button type="button" class="btn-xs ${dec === "ACCEPT" ? "btn-primary" : "ghost"}" data-nt-choice="${esc(u.playerId)}" data-nt-val="ACCEPT">협조</button>
                <button type="button" class="btn-xs ${dec === "DECLINE" ? "btn-danger" : "ghost"}" data-nt-choice="${esc(u.playerId)}" data-nt-val="DECLINE">불참 요청</button>
              </div>
            </div>
            <div class="tiny muted" style="margin-top:6px">${esc(condNote)}</div>
            <div class="tiny" style="margin-top:4px;color:${dec === "DECLINE" && !u.justified ? "var(--bad)" : "var(--text-2)"}">${esc(impactNote)}</div>
          </div>
        `;
      }).join("");

      $("gmModalTitle").textContent = `[국가대표 차출 통보] ${pending.year} ${pending.label}`;
      $("gmModalBody").innerHTML = `
        <div style="margin-bottom:12px;display:flex;gap:6px;flex-wrap:wrap;align-items:center">
          ${benefitBadge} ${seasonBadge}
          <span class="tiny muted">일정: ${esc(pending.startDate)} ~ ${esc(pending.endDate)}</span>
        </div>
        <p class="tiny muted" style="margin:0 0 12px">우리 구단 소속 선수 ${pending.userPlayers.length}명이 대한민국 대표팀 24인 명단에 선발되었습니다. 선수별 차출 협조 여부를 결정해 주세요. (미결정 시 개막일 자동 협조 처리)</p>
        <div>${rowsHtml}</div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px">
          <button type="button" class="btn btn-sm ghost" id="btnNtCallupLater">나중에 결정</button>
          <button type="button" class="btn btn-sm btn-primary" id="btnNtCallupConfirm">차출 결정 확정</button>
        </div>
      `;

      $("gmModalBody").querySelectorAll("[data-nt-choice]").forEach((btn) => {
        btn.addEventListener("click", () => {
          decisions[btn.dataset.ntChoice] = btn.dataset.ntVal;
          renderBody();
        });
      });
      const laterBtn = $("btnNtCallupLater");
      if (laterBtn) laterBtn.addEventListener("click", () => { bd.hidden = true; renderNationalTeamGlobalBar(); if (typeof onClose === "function") onClose(); });
      const confirmBtn = $("btnNtCallupConfirm");
      if (confirmBtn) {
        confirmBtn.addEventListener("click", () => {
          const res = GM.Extensions.resolveNationalTeamCallup(ctx, decisions);
          bd.hidden = true;
          if (res && res.ok) {
            pushNotif(res.message, "info");
            showToast(res.message, "good");
          }
          renderAll();
          if (typeof onClose === "function") onClose();
        });
      }
    };

    renderBody();
    bd.hidden = false;
  }

  function openNationalTeamResultModal(ctx, report, onClose) {
    if (!report) {
      if (typeof onClose === "function") onClose();
      return;
    }
    const bd = $("gmModalBackdrop");
    if (!bd) return;
    const userRows = Array.isArray(report.userReports) ? report.userReports : [];
    const benefitBanner = (report.userBenefitedNames && report.userBenefitedNames.length)
      ? `<div style="padding:10px 12px;border-radius:10px;background:var(--good-soft);color:var(--good);font-weight:700;margin-bottom:12px">병역 특례 확정: ${esc(report.userBenefitedNames.join(", "))} — 병역 면제 처리 (시장가치 상승 · 사기 대폭 상승)</div>`
      : (report.benefitedNames && report.benefitedNames.length)
        ? `<div class="tiny muted" style="margin-bottom:10px">리그 병역 특례 수혜자(${report.benefitedCount}명): ${esc(report.benefitedNames.join(", "))}</div>`
        : "";
    const tableHtml = userRows.length
      ? `
        <table class="gm-table" style="width:100%;font-size:12.5px">
          <thead>
            <tr><th>선수</th><th>포지션</th><th>활약</th><th>피로</th><th>보상</th></tr>
          </thead>
          <tbody>
            ${userRows.map((u) => `
              <tr>
                <td><strong>${esc(u.name)}</strong></td>
                <td>${esc(u.pos)}</td>
                <td>${esc(u.performanceLabel || u.performance)}${u.injured ? ` <span class="text-bad">(경상 ${u.injuryDays}일)</span>` : ""}</td>
                <td>+${u.fatigueAdd} (현재 ${u.fatigueAfter})</td>
                <td>${u.militaryBenefit ? `<strong style="color:var(--good)">병역 면제 확정</strong>` : `FA 포인트 +${u.points}p`}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      `
      : `<div class="tiny muted">이번 대회에는 우리 구단 소속 차출 선수가 없었습니다.</div>`;

    $("gmModalTitle").textContent = `[국가대표 결과] ${report.year} ${report.label} — ${report.resultLabel}`;
    $("gmModalBody").innerHTML = `
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px">
        <span class="inline-tag" style="background:var(--accent-soft,var(--good-soft));font-weight:700">최종 성적: ${esc(report.resultLabel)}</span>
        <span class="inline-tag">대표팀 평균 OVR ${esc(String(report.avgOvr))}</span>
        <span class="tiny muted">${esc(report.startDate)} ~ ${esc(report.endDate)}</span>
      </div>
      ${benefitBanner}
      <div style="font-weight:700;font-size:13px;margin-bottom:6px">우리 구단 차출 선수 리포트 (${userRows.length}명)</div>
      ${tableHtml}
      <div style="display:flex;justify-content:flex-end;margin-top:14px">
        <button type="button" class="btn btn-sm btn-primary" id="btnNtResultClose">확인</button>
      </div>
    `;
    const closeBtn = $("btnNtResultClose");
    if (closeBtn) closeBtn.addEventListener("click", () => { bd.hidden = true; if (typeof onClose === "function") onClose(); });
    bd.hidden = false;
  }

  function findUpcomingMajorCallupNoticeDays(ctx, days) {
    if (!ctx || !ctx.currentDate || !GM.Extensions || !GM.Extensions.NATIONAL_TOURNAMENTS) return null;
    const cur = String(ctx.currentDate);
    const curMs = Date.parse(cur);
    const year = Number(cur.slice(0, 4));
    let earliest = null;
    Object.keys(GM.Extensions.NATIONAL_TOURNAMENTS).forEach((key) => {
      const t = GM.Extensions.NATIONAL_TOURNAMENTS[key];
      if (!t || !t.major) return;
      if (year < t.startYear || (year - t.startYear) % t.cycle !== 0) return;
      const startMs = Date.parse(`${year}-${t.when}`);
      const noticeMs = startMs - 7 * 86400000;
      const diff = Math.round((noticeMs - curMs) / 86400000);
      if (diff > 0 && diff < days) {
        if (!earliest || diff < earliest.diff) earliest = { diff, key, label: t.label };
      }
    });
    return earliest;
  }

  function renderCareerNoticeBanner() {
    const STATE = B().STATE;
    const el = $("careerNoticeBanner");
    const ctx = STATE.ctx;
    if (!el || !ctx) return;
    if (!hasCareerPendingDecision(ctx)) {
      el.hidden = true;
      el.innerHTML = "";
      return;
    }
    const pd = ctx.gmCareer.pendingDecision;
    const head = pd.kind === "JOB_MARKET" ? "[단장 재취업 시장]" : "[단장 계약 만료]";
    el.hidden = false;
    el.innerHTML = `
      <div><strong>${esc(head)}</strong> ${esc(pd.reason || "계약·이직 결정을 진행해 주세요.")} (오퍼 ${pd.offers.length}건)</div>
      <button type="button" class="btn btn-sm btn-primary" data-goto-career="1">계약·이직 결정하러 가기 →</button>
    `;
  }

  function renderCareerPanel() {
    const STATE = B().STATE;
    const box = $("gmCareerBox");
    const ctx = STATE.ctx;
    if (!box || !ctx || !GM.Career) return;
    const career = GM.Career.ensureCareerState(ctx);
    const team = ctx.getUserTeam ? ctx.getUserTeam() : null;
    const contract = ctx.gmContract || {};
    const totalDec = (career.totalWins || 0) + (career.totalLosses || 0);
    const winPct = totalDec > 0 ? (career.totalWins / totalDec).toFixed(3) : ".000";
    const earningsEok = ((Number(contract.cumulativeEarnings) || 40000) / 10000).toFixed(1);
    const latestReview = career.reviews.length ? career.reviews[career.reviews.length - 1] : null;
    const pending = hasCareerPendingDecision(ctx) ? career.pendingDecision : null;

    // 1) KPI 바
    const kpiHtml = `
      <div class="career-kpi-grid">
        <div class="career-kpi-card">
          <div class="career-kpi-label">GM 명성</div>
          <div class="career-kpi-val tnum">${career.reputation} <span class="tiny muted">/ 100</span></div>
        </div>
        <div class="career-kpi-card">
          <div class="career-kpi-label">통산 전적</div>
          <div class="career-kpi-val tnum">${career.totalWins}승 ${career.totalLosses}패 ${career.totalDraws}무 <span class="tiny muted">(${winPct})</span></div>
        </div>
        <div class="career-kpi-card">
          <div class="career-kpi-label">우승 / 가을야구</div>
          <div class="career-kpi-val tnum">${career.championships}회 <span class="tiny muted">/ ${career.postseasons}회</span></div>
        </div>
        <div class="career-kpi-card">
          <div class="career-kpi-label">누적 수입 · 잔여 임기</div>
          <div class="career-kpi-val tnum">${earningsEok}억 <span class="tiny muted">· 잔여 ${contract.yearsLeft ?? 0}년</span></div>
        </div>
        <div class="career-kpi-card">
          <div class="career-kpi-label">현재 구단 · 신임도</div>
          <div class="career-kpi-val tnum">${esc(team ? team.name : ctx.userTeamId)} <span class="tiny muted">(${team ? team.ownerTrust : "-"})</span></div>
        </div>
      </div>
    `;

    // 1-b) 시즌 개막 공약 · 올스타 중간 평가 카드
    let pledgeHtml = "";
    if (team && GM.Career && GM.Career.SEASON_PLEDGES) {
      const curYear = Number(ctx.currentYear) || 2027;
      const pledge = team.seasonPledge && team.seasonPledge.year === curYear ? team.seasonPledge : null;
      const dStr = String(ctx.currentDate || "");
      const m = Number(dStr.slice(5, 7));
      const day = Number(dStr.slice(8, 10));
      const canMidReview = Boolean(pledge && !pledge.midReviewDone && ((m === 7 && day >= 15) || m === 8));
      if (!pledge) {
        const prog0 = GM.Career.getSeasonPledgeProgress(ctx, team, "POSTSEASON");
        const canDeclare = m >= 1 && m <= 4 && prog0.games < 20;
        const cards = Object.values(GM.Career.SEASON_PLEDGES).map((def) => `
          <div class="career-offer-card" style="gap:6px">
            <strong>${esc(def.label)}</strong>
            <div class="tiny muted">${esc(def.desc)}</div>
            <div class="tiny">달성 보상: 예산 +${(def.rewardBudget / 10000).toFixed(0)}억 · 신임 +${def.rewardTrust} · 팬심 +${def.rewardFan}</div>
            <div class="tiny muted">미달 페널티: 신임 ${def.penaltyTrust} · 팬심 ${def.penaltyFan}</div>
            <button type="button" class="btn btn-sm btn-primary" data-pledge-declare="${esc(def.id)}" ${canDeclare ? "" : "disabled"}>${canDeclare ? "이 목표로 공약 선언" : (m >= 10 ? "새해 스프링캠프(1~4월) 선언 가능" : "선언 기간 종료 (20G 이후)")}</button>
          </div>
        `).join("");
        pledgeHtml = `
          <section class="fo-card" style="margin-bottom:14px">
            <div class="fo-card-head">
              <h2 class="fo-card-title">${curYear} 시즌 개막 공약 · 구단주 목표 설정</h2>
              <span class="fo-card-note">개막 전~20경기 전 선언 가능 · 올스타 중간 평가 & 시즌 말 결산 연동</span>
            </div>
            <div class="fo-grid" style="grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin-top:8px">${cards}</div>
          </section>
        `;
      } else {
        const prog = GM.Career.getSeasonPledgeProgress(ctx, team, pledge.id);
        const midStatus = pledge.midReviewDone
          ? (pledge.midResult && pledge.midResult.onTrack ? "순항 (+3억 · 신임 +3)" : "분발 필요 (신임 -2)")
          : (canMidReview ? "올스타 중간 평가 대기 중" : "올스타 브레이크(7/15~) 예정");
        const finalStatus = pledge.finalSettled
          ? (pledge.finalResult && pledge.finalResult.achieved ? "최종 달성 완료" : "최종 미달")
          : "시즌 종료 구단주 결산 시 정산";
        pledgeHtml = `
          <section class="fo-card" style="margin-bottom:14px">
            <div class="fo-card-head">
              <h2 class="fo-card-title">${curYear} 시즌 개막 공약: ${esc(pledge.label)}</h2>
              <span class="fo-card-note">선언일 ${esc(pledge.declaredDate || "-")}</span>
            </div>
            <div class="hof-chip-row" style="margin-top:6px">
              <span class="hof-chip">진척: ${esc(prog.summaryText)}</span>
              <span class="hof-chip">중간 평가: ${esc(midStatus)}</span>
              <span class="hof-chip">최종 정산: ${esc(finalStatus)}</span>
            </div>
            ${canMidReview ? `<div style="margin-top:8px"><button type="button" class="btn btn-sm btn-primary" data-pledge-midreview>올스타 중간 평가 보고</button></div>` : ""}
          </section>
        `;
      }
    }

    // 2) 계약 협상 / 재취업 시장 섹션
    let pendingHtml = "";
    if (pending) {
      const hasRival = pending.offers.some((o) => !o.isCurrentTeam);
      const cardsHtml = pending.offers.map((o) => {
        const badgeCls = o.isCurrentTeam ? "career-badge-renew" : o.offerType === "REHIRE" ? "career-badge-rehire" : "career-badge-transfer";
        const badgeTxt = o.isCurrentTeam ? "[현 구단 재계약]" : o.offerType === "REHIRE" ? "[재취업 영입]" : "[타 구단 이직]";
        const lastCode = String(o.teamName || "").slice(-1).charCodeAt(0);
        const roParticle = lastCode >= 0xAC00 && lastCode <= 0xD7A3 && (lastCode - 0xAC00) % 28 !== 0 && (lastCode - 0xAC00) % 28 !== 8 ? "으로" : "로";
        const acceptTxt = o.isCurrentTeam ? "현 구단 재계약 수락" : `${o.teamName}${roParticle} 이직`;
        const availEok = ((Number(o.availableBudget) || 0) / 10000).toFixed(1);
        const estEok = ((Number(o.estimatedBudget) || 0) / 10000).toFixed(1);
        return `
          <div class="career-offer-card ${o.isCurrentTeam ? "is-renewal" : ""}">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
              <strong>${esc(o.teamName)}</strong>
              <span class="career-badge ${badgeCls}">${esc(badgeTxt)}</span>
            </div>
            <div class="hof-chip-row">
              <span class="hof-chip">${esc(o.archetypeLabel)}</span>
              <span class="hof-chip">직전 ${o.prevRank}위 · 목표 ${o.targetRank}위</span>
              <span class="hof-chip">1군 평균 OVR ${o.avgOvr1G || "-"}</span>
              <span class="hof-chip">여유예산 ${availEok}억 (총 ${estEok}억)</span>
              <span class="hof-chip">U-25 핵심 ${o.youngCoreCount || 0}명</span>
            </div>
            <div style="font-size:13px;font-weight:700">${esc(o.summaryText)}</div>
            <div class="tiny muted">${esc(o.pitch)}</div>
            <div style="display:flex;gap:8px;margin-top:auto;padding-top:6px">
              <button type="button" class="btn btn-sm" data-career-scout="${esc(o.teamId)}">전력 보기</button>
              <button type="button" class="btn btn-sm btn-primary" style="flex:1" data-career-accept="${esc(o.offerId)}">${esc(acceptTxt)}</button>
            </div>
          </div>
        `;
      }).join("");

      const noRivalNote = pending.kind === "CONTRACT_EXPIRED" && !hasRival
        ? `<div class="tiny muted" style="margin-top:8px">타 구단 영입 제안 없음 — 현 구단 재계약 또는 은퇴를 선택해 주세요.</div>`
        : "";

      pendingHtml = `
        <section class="fo-card card-important" style="margin-bottom:14px">
          <div class="fo-card-head">
            <h2 class="fo-card-title">${pending.kind === "JOB_MARKET" ? "재취업 시장 · 타 구단 영입 오퍼" : "단장 계약 만료 · 재계약 / 이직 협상"}</h2>
            <span class="fo-card-note">${pending.year}시즌 종료</span>
          </div>
          <p style="margin:0 0 8px;font-size:13px">${esc(pending.reason)}</p>
          <div class="career-offer-grid">${cardsHtml}</div>
          ${noRivalNote}
          <div class="career-retire-zone">
            <span class="tiny muted">모든 제안을 거절하고 단장 커리어를 마무리할 수도 있습니다.</span>
            <button type="button" class="btn btn-sm" style="border-color:rgba(220,38,38,0.45);color:#dc2626" data-career-retire="1">단장직 은퇴 (커리어 종료)</button>
          </div>
        </section>
      `;
    }

    // 3) 최근 구단주 연말 성적표
    let reviewHtml = `
      <section class="fo-card" style="margin-bottom:14px">
        <div class="fo-card-head">
          <h2 class="fo-card-title">구단주 연말 성적표</h2>
          <span class="fo-card-note">매년 시즌 종료 시 산출</span>
        </div>
        <div class="empty-box">아직 완료된 시즌 평가가 없습니다. 첫 시즌을 마치면 구단주 5항목 종합 성적표가 발급됩니다.</div>
      </section>
    `;
    if (latestReview) {
      const r = latestReview;
      const barItems = [
        ["성적·목표", r.scores.performance, r.weights.performance],
        ["재정·효율", r.scores.finance, r.weights.finance],
        ["팬심·여론", r.scores.popularity, r.weights.popularity],
        ["육성·미래", r.scores.development, r.weights.development],
        ["공약·신뢰", r.scores.pledge, r.weights.pledge]
      ];
      const barsHtml = barItems.map(([label, sc, wt]) => {
        if (sc === null || sc === undefined) {
          return `
            <div class="career-bar-row">
              <span>${esc(label)}</span>
              <span class="tiny muted">해당 없음 (타 항목 비례 재분배)</span>
              <span class="tnum muted" style="text-align:right">- / ${wt}</span>
            </div>
          `;
        }
        const pct = wt > 0 ? Math.max(0, Math.min(100, Math.round((sc / wt) * 100))) : 0;
        return `
          <div class="career-bar-row">
            <span>${esc(label)}</span>
            <div class="career-bar-track"><div class="career-bar-fill" style="width:${pct}%"></div></div>
            <span class="tnum" style="text-align:right"><strong>${sc}</strong> / ${wt}</span>
          </div>
        `;
      }).join("");
      reviewHtml = `
        <section class="fo-card" style="margin-bottom:14px">
          <div class="fo-card-head">
            <h2 class="fo-card-title">${r.year}시즌 구단주 연말 성적표 — ${esc(r.teamName)}</h2>
            <span class="fo-card-note">${esc(r.archetypeLabel)} · ${r.rank}위 (목표 ${r.targetRank}위)</span>
          </div>
          <div style="display:flex;align-items:center;gap:14px;margin-bottom:10px;flex-wrap:wrap">
            <div class="career-grade-badge career-grade-${esc(r.grade)}">${esc(r.grade)}</div>
            <div style="flex:1;min-width:220px">
              <div style="font-size:16px;font-weight:800">종합 ${r.totalScore}점 / 100점 ${r.champion ? "🏆 한국시리즈 우승" : ""}</div>
              <div class="tiny muted" style="margin:3px 0">
                신임도 ${r.trustBefore} → <strong>${r.trustAfter}</strong> (${r.trustDelta >= 0 ? "+" : ""}${r.trustDelta}) ·
                GM 명성 ${r.repBefore} → <strong>${r.repAfter}</strong> (${r.repDelta >= 0 ? "+" : ""}${r.repDelta})
              </div>
              <div style="font-size:13px">${esc(r.comment)}</div>
            </div>
          </div>
          ${barsHtml}
          ${
            r.clubReport
              ? `<div class="tiny" style="margin-top:10px;padding:8px 10px;border-radius:8px;background:var(--surface-2);display:flex;flex-wrap:wrap;gap:12px;align-items:center">
                  ${r.clubReport.mvp ? `<span><strong>구단 MVP</strong> ${esc(r.clubReport.mvp.name)}(${esc(r.clubReport.mvp.pos)}·${r.clubReport.mvp.age}세) WAR ${Number(r.clubReport.mvp.war || 0).toFixed(2)}</span>` : ""}
                  ${r.clubReport.roy ? `<span><strong>영건(U23)</strong> ${esc(r.clubReport.roy.name)}(${esc(r.clubReport.roy.pos)}·${r.clubReport.roy.age}세) WAR ${Number(r.clubReport.roy.war || 0).toFixed(2)}</span>` : ""}
                  <span><strong>1군 세대교체</strong> 평균 ${r.clubReport.avgAge1G}세${r.clubReport.ageDelta !== null && r.clubReport.ageDelta !== undefined ? ` (${r.clubReport.ageDelta > 0 ? "+" : ""}${r.clubReport.ageDelta})` : ""} · U24 ${r.clubReport.u24Count1G}명 / 32세+ ${r.clubReport.vetCount1G}명</span>
                </div>`
              : ""
          }
        </section>
      `;
    }

    // 4) 역대 재임 이력 & 연도별 성적표 테이블
    const allStints = [
      ...career.stints,
      ...(career.status !== "RETIRED" && career.currentStint
        ? [{ ...career.currentStint, endYear: "재임 중", endReason: "ACTIVE" }]
        : [])
    ].reverse();
    const stintReasonMap = { ACTIVE: "재임 중", EXPIRED_TRANSFER: "계약 만료 이직", FIRED: "해임", RETIRED: "은퇴" };
    const stintsRows = allStints.map((s) => `
      <tr>
        <td><strong>${esc(s.teamName || s.teamId)}</strong></td>
        <td class="tnum">${esc(String(s.startYear || "-"))} ~ ${esc(String(s.endYear || "-"))}</td>
        <td class="tnum">${s.seasons || 0}시즌</td>
        <td class="tnum">${s.wins || 0}승 ${s.losses || 0}패 ${s.draws || 0}무</td>
        <td class="tnum">${s.bestRank ? `${s.bestRank}위` : "-"}</td>
        <td class="tnum">${s.championships || 0}회</td>
        <td>${esc(stintReasonMap[s.endReason] || s.endReason || "-")}</td>
      </tr>
    `).join("");

    const revRows = [...career.reviews].reverse().map((r) => `
      <tr>
        <td class="tnum">${r.year}</td>
        <td>${esc(r.teamName)}</td>
        <td>${esc(r.archetypeLabel)}</td>
        <td class="tnum">${r.rank}위 (${r.wins}-${r.losses}-${r.draws})</td>
        <td class="tnum"><strong>${r.totalScore}</strong></td>
        <td><strong>${esc(r.grade)}</strong></td>
        <td class="tnum">${r.trustBefore}→${r.trustAfter}</td>
        <td class="tnum">${r.repBefore}→${r.repAfter}</td>
      </tr>
    `).join("");

    const historyHtml = `
      <div class="fo-grid">
        <section class="fo-card">
          <div class="fo-card-head"><h2 class="fo-card-title">역대 구단 재임 이력</h2></div>
          <div style="overflow-x:auto">
            <table class="data-table">
              <thead><tr><th>구단</th><th>기간</th><th>시즌</th><th>전적</th><th>최고순위</th><th>우승</th><th>상태</th></tr></thead>
              <tbody>${stintsRows}</tbody>
            </table>
          </div>
        </section>
        <section class="fo-card">
          <div class="fo-card-head"><h2 class="fo-card-title">연도별 구단주 평가 기록</h2></div>
          <div style="overflow-x:auto">
            ${revRows
              ? `<table class="data-table">
                  <thead><tr><th>연도</th><th>구단</th><th>성향</th><th>성적</th><th>점수</th><th>등급</th><th>신임도</th><th>명성</th></tr></thead>
                  <tbody>${revRows}</tbody>
                </table>`
              : `<div class="empty-box">기록된 연말 평가가 없습니다.</div>`}
          </div>
        </section>
      </div>
    `;

    box.innerHTML = kpiHtml + pledgeHtml + pendingHtml + reviewHtml + historyHtml;
  }

  GM.UICareer = {
    hasCareerPendingDecision,
    guardCareerMutation,
    showInaugurationMoment,
    onTeamSwitchedUI,
    careerVerdictPayload,
    renderCareerGlobalBar,
    hasNationalTeamPendingCallup,
    renderNationalTeamGlobalBar,
    openNationalTeamCallupModal,
    openNationalTeamResultModal,
    findUpcomingMajorCallupNoticeDays,
    renderCareerNoticeBanner,
    renderCareerPanel
  };
})(typeof window !== "undefined" ? window : globalThis);
