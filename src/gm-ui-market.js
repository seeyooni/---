/**
 * KBO 단장 모드 — 시장 · 이적 · FA · 트레이드 · 외국인 · 포스팅 UI 서브모듈 (KBO_GM.UIMarket)
 * 공용 헬퍼는 실행 시점에 window.KBO_GM.UIBridge를 통해 참조한다.
 */
(function (root) {
  "use strict";
  const GM = (root.KBO_GM = root.KBO_GM || {});
  const B = () => GM.UIBridge || {};
  const $ = (id) => B().$(id);
  const esc = (s) => B().esc(s);
  const fmtMoney = (m) => B().fmtMoney(m);
  const fmtHand = (p) => B().fmtHand(p);
  const fmtMascot = (m) => B().fmtMascot(m);
  const fmtRange = (...a) => B().fmtRange(...a);
  const toEokNum = (...a) => B().toEokNum(...a);
  const fromEokInput = (...a) => B().fromEokInput(...a);
  const clamp = (v, lo, hi) => B().clamp(v, lo, hi);
  const statusLabel = (s) => B().statusLabel(s);
  const applyFaFace = (...a) => B().applyFaFace && B().applyFaFace(...a);
  const applyForeignFace = (...a) => B().applyForeignFace && B().applyForeignFace(...a);
  const pushNotif = (...a) => B().pushNotif(...a);
  const showToast = (...a) => B().showToast(...a);
  const showMoment = (...a) => B().showMoment(...a);
  const renderAll = (...a) => B().renderAll(...a);
  const openPlayerModal = (...a) => B().openPlayerModal(...a);
  const renderOfferListHtml = (...a) => B().renderOfferListHtml(...a);
  const renderReleasedMarketHtml = (...a) => B().renderReleasedMarketHtml(...a);
  const renderTradeHistoryLogHtml = (...a) => B().renderTradeHistoryLogHtml(...a);
  function renderPostingSubPanel() {
    const STATE = B().STATE;
    const container = $("postingContainer");
    const ctx = STATE.ctx;
    if (!container || !ctx || !GM.Extensions) return;
    const userTeam = ctx.getUserTeam();
    const ext = GM.Extensions;
    if (typeof ext.ensurePostingState === "function") ext.ensurePostingState(ctx);
    const activeList = (ctx.activePostings || []).filter((ap) => ap && ap.status === "BIDDING");
    const curIso = String(ctx.currentDate || `${ctx.currentYear || 2025}-11-01`).slice(0, 10);
    const daysBetween = (a, b) => {
      const pa = String(a || "").split("-").map(Number);
      const pb = String(b || "").split("-").map(Number);
      return Math.round((Date.UTC(pb[0] || 2025, (pb[1] || 1) - 1, pb[2] || 1) - Date.UTC(pa[0] || 2025, (pa[1] || 1) - 1, pa[2] || 1)) / 86400000);
    };

    const activeBoardHtml = activeList.length
      ? `
        <div class="posting-bid-board">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
            <strong>진행 중인 30일 MLB 포스팅 입찰전 (${activeList.length}건)</strong>
            <span class="tiny muted">10일차 1차 중간 입찰 · 20일차 막판 경쟁 · 30일차 자동 타결/결렬</span>
          </div>
          <div class="posting-bid-grid">
            ${activeList
              .map((ap) => {
                const remDays = Math.max(0, daysBetween(curIso, ap.deadlineDate));
                const suitorsHtml = (ap.suitors || [])
                  .map(
                    (s, idx) => `
                    <div class="posting-suitor-row${idx === 0 ? " leader" : ""}">
                      <span>${idx === 0 ? "★ " : ""}${esc(s.team)}</span>
                      <strong class="tnum">$${Number(s.bidM) || 0}M</strong>
                    </div>`
                  )
                  .join("");
                const latestLog = Array.isArray(ap.log) && ap.log.length ? ap.log[ap.log.length - 1] : null;
                return `
                  <div class="posting-bid-card">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
                      <div>
                        <span class="pos-code">${esc(ap.pos)}</span>
                        <strong>${esc(ap.playerName)}</strong>
                        <span class="tiny muted">(${esc(ap.teamName)} · OVR ${ap.trueOvr})</span>
                      </div>
                      <span class="scout-rank-tag tnum">D-${remDays} (마감 ${esc(ap.deadlineDate)})</span>
                    </div>
                    <div class="tiny tnum">
                      현재 선두 <strong>${esc(ap.leadingTeam)}</strong> · 최고 입찰 <strong>$${Number(ap.currentBidM) || 0}M</strong> · 예상 이적료 <strong class="text-good">+${Number(ap.estFeeEok || 0).toFixed(1)}억</strong>
                    </div>
                    <div style="display:grid;gap:4px">${suitorsHtml}</div>
                    ${latestLog ? `<div class="tiny muted">${esc(latestLog.date)} · ${esc(latestLog.text)}</div>` : ""}
                  </div>`;
              })
              .join("")}
          </div>
        </div>`
      : "";

    const historyList = Array.isArray(ctx.postingHistory) ? ctx.postingHistory.slice().reverse() : [];
    const alumniHtml = historyList.length
      ? `
        <div class="panel" style="margin-top:12px;margin-bottom:0">
          <div class="panel-head">
            <div>
              <h3 class="panel-title">역대 MLB 포스팅 진출 동문 &amp; 해외 활약 근황 (${historyList.length}명)</h3>
              <div class="tiny">포스팅으로 메이저리그에 진출한 선수들의 계약 규모·이적료 및 매년 시즌 종료 후 해외 성적이 누적 기록됩니다.</div>
            </div>
          </div>
          <div class="posting-alumni-grid">
            ${historyList
              .map((h) => {
                const seasons = Array.isArray(h.mlbSeasons) ? h.mlbSeasons : [];
                const latest = seasons.length ? seasons[seasons.length - 1] : null;
                const recentRows = seasons
                  .slice(-3)
                  .reverse()
                  .map(
                    (s) =>
                      `<div class="tiny tnum"><strong>${s.year}</strong> (${esc(s.team || h.mlbTeam)}): ${esc(s.summary)} <span class="muted">· ${esc(s.highlight)}</span></div>`
                  )
                  .join("");
                return `
                  <div class="posting-alumni-card">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
                      <div>
                        <span class="pos-code">${esc(h.pos || "-")}</span>
                        <strong>${esc(h.playerName)}</strong>
                        <span class="tiny muted">${h.year}년 · ${esc(h.teamName || "")}</span>
                      </div>
                      ${latest ? `<span class="scout-rank-tag">${esc(latest.highlight)}</span>` : `<span class="tiny muted">첫 MLB 시즌 대기</span>`}
                    </div>
                    <div class="tiny tnum">
                      진출 구단 <strong>${esc(h.mlbTeam)}</strong>${h.mlbContractTotalM ? ` · 계약 <strong>$${h.mlbContractTotalM}M</strong>` : ""} · 이적료 <strong class="text-good">+${Number(h.postingFeeEok || 0).toFixed(1)}억</strong>
                    </div>
                    ${recentRows || `<div class="tiny muted">시즌 종료 후 첫 빅리그 성적이 도착합니다.</div>`}
                  </div>`;
              })
              .join("")}
          </div>
        </div>`
      : "";

    const retPool = Array.isArray(ctx.mlbReturnPool) ? ctx.mlbReturnPool : [];
    const retHtml = retPool.length
      ? `
        <div class="panel" style="margin:10px 0 0">
          <div class="panel-head">
            <div>
              <h3 class="panel-title">MLB 방출(DFA) 후 KBO 복귀 대기 (${retPool.length}명)</h3>
              <div class="tiny">원소속 구단이 우선 협상권을 갖습니다. 우선권 구단만 계약할 수 있고, 선수가 복귀를 확정하면 후보에서 빠집니다.</div>
            </div>
          </div>
          <div class="scout-grid">
            ${retPool
              .map((r) => {
                const mine = r.priorityTeamId === userTeam.id;
                return `
                <div class="scout-card">
                  <div class="scout-card-head">
                    <span class="pos-code">${esc(r.pos)}</span>
                    <strong>${esc(r.playerName)}</strong>
                    <span class="tiny muted">${esc(r.mlbTeam)} 출신 · ${r.age}세 · OVR ${r.trueOvr}</span>
                  </div>
                  <div class="tiny tnum">요구 연봉 <strong>${((Number(r.demandSalaryManwon) || 0) / 10000).toFixed(1)}억</strong> · 우선권 <strong>${esc(r.priorityTeamName || r.priorityTeamId || "-")}</strong></div>
                  <div class="scout-actions">
                    <button type="button" class="btn-xs primary" data-mlb-return-sign="${esc(r.playerId)}" ${mine ? "" : "disabled"}>${mine ? "복귀 계약" : "우선권 없음"}</button>
                  </div>
                </div>`;
              })
              .join("")}
          </div>
        </div>`
      : "";

    container.innerHTML = `
        <div class="panel" style="margin-bottom:0">
          <div class="panel-head">
            <div>
              <h3 class="panel-title">해외 구단 이적 시스템 (MLB 포스팅 v2 · 30일 다구단 입찰전)</h3>
              <div class="tiny">포스팅 기간(11월 1일~12월 5일)에 KBO ${ext.POSTING_MIN_SEASONS || 7}시즌 이상 뛴 만 31세 이하 국내 스타(OVR ${ext.POSTING_MIN_OVR || 90}+ 또는 단일 능력치 ${ext.POSTING_ELITE_STAT || 95}+)에게 MLB 제안이 도착합니다. 공시 개시 시 2~4개 구단이 30일간 입찰전을 벌여 누진 포스팅 이적료(20%·17.5%·15%)를 확정합니다.</div>
            </div>
          </div>
          ${activeBoardHtml}
          ${retHtml}
          <div class="scout-grid">
            ${
              ext.getMLBPostingCandidates(ctx, userTeam.id).map(
                (pc) => `
                <div class="scout-card">
                  <div class="scout-card-head">
                    <span class="pos-code">${esc(pc.pos)}</span>
                    <strong>${esc(pc.name)}</strong>
                    <span class="muted">(${pc.age}세 · OVR ${pc.trueOvr} · WAR ${pc.war.toFixed(2)})</span>
                  </div>
                  <div class="scout-metrics tnum">
                    <span>MLB 유력 구단: <strong>${esc(pc.mlbSuitor)}</strong></span>
                    <span class="sep">·</span>
                    <span>초기 예상 이적료: <strong class="text-good">+${pc.postingFeeEok}억 원</strong></span>
                  </div>
                  <div class="tiny muted" style="margin:4px 0">제안 사유: ${esc(pc.offerReason || "-")}</div>
                  <div class="scout-actions" style="display:flex;gap:6px;flex-wrap:wrap">
                    <button type="button" class="btn-xs primary" data-start-mlb-posting="${esc(pc.playerId)}">
                      30일 포스팅 공시 개시
                    </button>
                    <button type="button" class="btn-xs ghost" data-exec-mlb-posting="${esc(pc.playerId)}" data-posting-decision="REJECT">
                      잔류 설득(불허)
                    </button>
                  </div>
                </div>
              `
              ).join("") ||
              `<div class="empty-box">${
                ext.isPostingWindowOpen && !ext.isPostingWindowOpen(ctx)
                  ? "해외 구단 이적 제안은 11월 1일~12월 5일에만 들어옵니다."
                  : activeList.length
                    ? "추가 포스팅 후보가 없습니다. 위 30일 입찰전 현황을 확인하세요."
                    : `현재 해외 구단의 이적 제안을 받은 선수가 없습니다. (KBO ${ext.POSTING_MIN_SEASONS || 7}시즌+ · OVR ${ext.POSTING_MIN_OVR || 90}+ 또는 단일 능력치 ${ext.POSTING_ELITE_STAT || 95}+ 필요)`
              }</div>`
            }
          </div>
        </div>
        ${alumniHtml}
    `;
  }

  function faWindowOpenNow() {
    const STATE = B().STATE;
    const ctx = STATE.ctx;
    if (!ctx || !GM.FrontOffice || typeof GM.FrontOffice.getStovePhases !== "function") return true;
    const w = GM.FrontOffice.getStovePhases(ctx).filter((ph) => ph.key === "faPriority" || ph.key === "faOpen");
    return !w.length || w.some((ph) => ph.status === "OPEN");
  }

  function readIncentiveClauses(containerEl) {
    return containerEl && Array.isArray(containerEl._incentiveClauses)
      ? containerEl._incentiveClauses.slice()
      : [];
  }

  function mountIncentiveClauseBuilder(containerEl, player, options = {}) {
    if (!containerEl || !player || !GM.FA || typeof GM.FA.getIncentiveMetricsForPlayer !== "function") return;
    const metrics = GM.FA.getIncentiveMetricsForPlayer(player);
    const presets = typeof GM.FA.getIncentivePresetsForPlayer === "function"
      ? GM.FA.getIncentivePresetsForPlayer(player, options.defaultAnnualBudget || 10000)
      : [];
    const maxClauses = GM.FA.INCENTIVE_MAX_CLAUSES || 4;
    let clauses = Array.isArray(options.initialClauses) ? options.initialClauses.map((c) => ({ ...c })) : [];

    const syncAndNotify = () => {
      containerEl._incentiveClauses = clauses.map((c) => ({ ...c }));
      if (typeof options.onChange === "function") options.onChange(containerEl._incentiveClauses);
    };

    const draw = () => {
      const ev = clauses.length && typeof GM.FA.evaluateIncentiveClauses === "function"
        ? GM.FA.evaluateIncentiveClauses(player, clauses, 0.6)
        : null;
      containerEl.innerHTML = `
        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px">
          <span class="tiny" style="font-weight:700">세부 인센티브 조항 <span class="muted">(선택 · 최대 ${maxClauses}건 · 미지정 시 단일 옵션)</span></span>
          <div style="display:flex;flex-wrap:wrap;gap:4px">
            ${presets
              .map(
                (pr) =>
                  `<button type="button" class="btn-xs ghost" data-inc-preset="${esc(pr.key)}">${esc(pr.label)}</button>`
              )
              .join("")}
            <button type="button" class="btn-xs" data-inc-add="1" ${clauses.length >= maxClauses ? "disabled" : ""}>+ 조항 추가</button>
          </div>
        </div>
        ${
          clauses.length
            ? `<div style="margin-top:6px;display:flex;flex-direction:column;gap:4px">
                ${clauses
                  .map((c, idx) => {
                    const def = (GM.FA.INCENTIVE_METRICS && GM.FA.INCENTIVE_METRICS[c.metric]) || metrics[0];
                    const det = ev && ev.details && ev.details[idx];
                    const achPct = det ? Math.round((det.achievability || 0) * 100) : 60;
                    const achCls = achPct >= 60 ? "text-good" : achPct <= 35 ? "text-bad" : "muted";
                    return `<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:4px 6px;border-radius:6px;background:var(--surface-2)">
                      <select class="gm-select" data-inc-metric="${idx}" aria-label="인센티브 지표 ${idx + 1}" style="width:auto;min-width:86px;padding:2px 6px;font-size:12px">
                        ${metrics
                          .map((m) => `<option value="${esc(m.key)}" ${m.key === c.metric ? "selected" : ""}>${esc(m.label)}</option>`)
                          .join("")}
                      </select>
                      <input type="number" class="num-input tnum" data-inc-th="${idx}" aria-label="달성 기준치 ${idx + 1}" min="${def.min}" max="${def.max}" step="${def.step}" value="${c.threshold}" style="width:72px;padding:2px 6px;font-size:12px">
                      <span class="tiny muted">${esc(def.unit)}+</span>
                      <input type="number" class="num-input tnum" data-inc-amt="${idx}" aria-label="연간 지급액(만원) ${idx + 1}" min="500" step="500" value="${c.amountManwon}" style="width:88px;padding:2px 6px;font-size:12px">
                      <span class="tiny muted">만원/년</span>
                      <span class="tiny tnum ${achCls}" data-inc-ach="${idx}" style="margin-left:auto">체감 ${achPct}%</span>
                      <button type="button" class="btn-xs ghost" data-inc-del="${idx}" aria-label="조항 삭제">×</button>
                    </div>`;
                  })
                  .join("")}
                ${
                  ev
                    ? `<div class="tiny muted tnum" data-inc-summary="1" style="margin-top:2px" title="선수가 실제로 달성 가능성을 반영해 체감하는 연간 옵션 가치입니다">연간 옵션 합계 <strong>${fmtMoney(ev.annualTotalManwon)}</strong> · 선수 체감 가치 <strong>${fmtMoney(ev.effectiveAnnualManwon)}</strong> (체감 반영률 ${Math.round((Number(ev.effectiveAlpha) || 0) * 100)}%)</div>`
                    : ""
                }
              </div>`
            : `<div class="tiny muted" style="margin-top:4px">프리셋을 고르거나 [+ 조항 추가]로 이닝·승리·세이브·홀드·WAR 등 세부 조건을 조합할 수 있습니다.</div>`
        }
      `;

      containerEl.querySelectorAll("[data-inc-preset]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const pr = presets.find((x) => x.key === btn.dataset.incPreset);
          if (!pr) return;
          clauses = pr.clauses.map((c) => ({ ...c }));
          draw();
          syncAndNotify();
        });
      });
      const addBtn = containerEl.querySelector("[data-inc-add]");
      if (addBtn) {
        addBtn.addEventListener("click", () => {
          if (clauses.length >= maxClauses) return;
          const used = new Set(clauses.map((c) => c.metric));
          const nextDef = metrics.find((m) => !used.has(m.key)) || metrics[0];
          const defaultAmt = Math.max(1000, Math.round(((options.defaultAnnualBudget || 10000) / 2) / 500) * 500);
          clauses.push({ metric: nextDef.key, threshold: nextDef.defaultThreshold, amountManwon: defaultAmt });
          draw();
          syncAndNotify();
        });
      }
      containerEl.querySelectorAll("[data-inc-del]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const i = Number(btn.dataset.incDel);
          clauses.splice(i, 1);
          draw();
          syncAndNotify();
        });
      });
      containerEl.querySelectorAll("[data-inc-metric]").forEach((sel) => {
        sel.addEventListener("change", () => {
          const i = Number(sel.dataset.incMetric);
          const def = GM.FA.INCENTIVE_METRICS && GM.FA.INCENTIVE_METRICS[sel.value];
          if (!def || !clauses[i]) return;
          clauses[i].metric = def.key;
          clauses[i].threshold = def.defaultThreshold;
          draw();
          syncAndNotify();
        });
      });
      const refreshSummaryOnly = () => {
        const evNow = clauses.length && typeof GM.FA.evaluateIncentiveClauses === "function"
          ? GM.FA.evaluateIncentiveClauses(player, clauses, 0.6)
          : null;
        clauses.forEach((_, idx) => {
          const el = containerEl.querySelector(`[data-inc-ach="${idx}"]`);
          const det = evNow && evNow.details && evNow.details[idx];
          if (!el) return;
          const pct = det ? Math.round((det.achievability || 0) * 100) : 60;
          el.className = `tiny tnum ${pct >= 60 ? "text-good" : pct <= 35 ? "text-bad" : "muted"}`;
          el.textContent = `체감 ${pct}%`;
        });
        const sumEl = containerEl.querySelector("[data-inc-summary]");
        if (sumEl && evNow) {
          sumEl.innerHTML = `연간 옵션 합계 <strong>${fmtMoney(evNow.annualTotalManwon)}</strong> · 선수 체감 가치 <strong>${fmtMoney(evNow.effectiveAnnualManwon)}</strong> (체감 반영률 ${Math.round((Number(evNow.effectiveAlpha) || 0) * 100)}%)`;
        }
      };
      containerEl.querySelectorAll("[data-inc-th]").forEach((inp) => {
        inp.addEventListener("change", () => {
          const i = Number(inp.dataset.incTh);
          if (!clauses[i]) return;
          const def = GM.FA.INCENTIVE_METRICS && GM.FA.INCENTIVE_METRICS[clauses[i].metric];
          const v = Number(inp.value);
          if (def && Number.isFinite(v)) {
            clauses[i].threshold = clamp(def.key === "WAR" ? +v.toFixed(1) : Math.round(v), def.min, def.max);
            inp.value = String(clauses[i].threshold);
          }
          refreshSummaryOnly();
          syncAndNotify();
        });
      });
      containerEl.querySelectorAll("[data-inc-amt]").forEach((inp) => {
        inp.addEventListener("change", () => {
          const i = Number(inp.dataset.incAmt);
          if (!clauses[i]) return;
          const v = Math.max(500, Math.round((Number(inp.value) || 500) / 100) * 100);
          clauses[i].amountManwon = v;
          inp.value = String(v);
          refreshSummaryOnly();
          syncAndNotify();
        });
      });
    };

    draw();
    syncAndNotify();
  }

  function renderFAProposalEval(pid) {
    const STATE = B().STATE;
    const ctx = STATE.ctx;
    const box = $("faModEvalBox");
    if (!ctx || !box || !GM.FA) return;
    const p = (ctx.faPool || []).find((x) => x.id === pid);
    if (!p) return;
    const prof = p.faProfile || GM.Offseason.evaluateFAPlayerMarketProfile(p, ctx);
    const bd = prof.breakdown || GM.FA.breakdownContract(prof.demandTotal, prof.faGrade, prof.demandYears);
    const Y = clamp(Number($("faModY") && $("faModY").value) || 4, 1, 6);
    const DP = fromEokInput($("faModDP") && $("faModDP").value, 0);
    const BS = fromEokInput($("faModBS") && $("faModBS").value, 3000 * Y);
    const incentiveClauses = readIncentiveClauses($("faIncentiveBuilder"));
    const optEl = $("faModOpt");
    let Opt = fromEokInput(optEl && optEl.value, 0);
    if (incentiveClauses.length) {
      const annualSum = incentiveClauses.reduce((s, c) => s + (Number(c.amountManwon) || 0), 0);
      Opt = annualSum * Y;
      if (optEl) optEl.value = toEokNum(Opt);
    }
    const clauses = {
      noTrade: Boolean($("faClauseNoTrade") && $("faClauseNoTrade").checked),
      optOutAfter: Number($("faClauseOptOut") && $("faClauseOptOut").value) || null,
      teamOption: Number($("faClauseTeamOption") && $("faClauseTeamOption").value) || null
    };
    const persona =
      GM.Offseason && typeof GM.Offseason.getNegotiationPersona === "function"
        ? GM.Offseason.getNegotiationPersona(p)
        : null;
    const r = GM.FA.evaluateOfferAcceptance(p, { Y, DP, BS, Opt, clauses, incentiveClauses }, bd, {
      isHomeTeam: p.formerTeamId === ctx.userTeamId,
      isPriorityPhase: (ctx.faMarketPhase || "PRIORITY") === "PRIORITY",
      context: ctx,
      persona
    });
    const propTotal = $("faPropTotal");
    if (propTotal) propTotal.textContent = toEokNum(r.offer.totalOfferManwon).toLocaleString("ko-KR");
    const grade = r.probabilityPct >= 80 ? "text-good" : r.probabilityPct <= 20 ? "text-bad" : "";
    const neg = p.faNegotiationState || null;
    const counter = neg && neg.lastCounterOffer;
    const lastHist = neg && Array.isArray(neg.history) && neg.history.length ? neg.history[neg.history.length - 1] : null;
    const feedbackHints = lastHist && lastHist.feedback && Array.isArray(lastHist.feedback.hints) ? lastHist.feedback.hints : [];
    const clauseNote =
      r.clauseUtilityManwon
        ? `<div class="tiny" style="margin-top:4px">조항 효용 반영: <strong class="tnum ${r.clauseUtilityManwon > 0 ? "text-good" : "text-bad"}">${r.clauseUtilityManwon > 0 ? "+" : ""}${fmtMoney(r.clauseUtilityManwon)}</strong></div>`
        : "";
    // 결렬된 협상은 확률을 보여주지 않는다 — "95% 수용" 처럼 보이면 이미 끝난 협상에 미련을 갖게 된다
    if (neg && neg.status === "WALKED_AWAY") {
      box.innerHTML = `
        <div style="border-left:4px solid var(--bad);padding-left:10px">
          <strong class="text-bad">협상 종결</strong> — 에이전트가 협상 테이블을 떠났습니다.
          <div class="tiny muted" style="margin-top:4px">이 선수와는 이번 겨울에 더 협상할 수 없습니다. 다른 FA로 방향을 돌리거나 다음 시즌을 기다리세요.</div>
        </div>`;
      return;
    }
    box.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;gap:16px;align-items:baseline">
        <div><span class="tiny muted">제안 총액</span> <strong class="tnum">${fmtMoney(r.offer.totalOfferManwon)}</strong> <span class="tiny muted">연평균 보장 ${fmtMoney(r.offer.annualBaseSalaryManwon)}</span></div>
        <div><span class="tiny muted">요구 대비</span> <strong class="tnum">${(r.ratio * 100).toFixed(1)}%</strong></div>
        <div><span class="tiny muted">예상 수용 확률</span> <strong class="tnum ${grade}">${r.probabilityPct}%</strong> <span class="tiny muted">${esc(r.status)}</span></div>
      </div>
      ${clauseNote}
      <div class="tiny" style="margin-top:6px">에이전트 소견: ${esc(r.playerComment)}</div>
      ${
        feedbackHints.length
          ? `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px">${feedbackHints
              .map((h) => `<span class="tiny" style="padding:2px 8px;border-radius:999px;background:var(--warn-soft);color:var(--warn);font-weight:600">${esc(h)}</span>`)
              .join("")}</div>`
          : ""
      }
      ${
        counter
          ? `<div class="tiny" style="margin-top:8px;padding:6px 8px;background:var(--warn-soft);border-radius:6px;color:var(--warn)">
              <strong>직전 역제안:</strong> ${counter.Y}년 총액 ${fmtMoney(counter.totalManwon)} (계약금 ${fmtMoney(counter.DP)} · 연봉총액 ${fmtMoney(counter.BS)} · 옵션 ${fmtMoney(counter.Opt)})
             </div>`
          : ""
      }
    `;
  }

  function renderFASubPanel() {
    const STATE = B().STATE;
    applyFaFace();
    const ctx = STATE.ctx;
    const faOpenNow = faWindowOpenNow();
    // 공시는 스토브리그 연봉 재계약 기간(11/5~)부터 직접 할 수 있고, 시장 마감은 FA 기간 안에서만
    const stovePh = GM.FrontOffice && typeof GM.FrontOffice.getStovePhases === "function" ? GM.FrontOffice.getStovePhases(ctx) : [];
    const salaryOpen = stovePh.some((ph) => ph.key === "salary" && ph.status === "OPEN");
    // 이미 이번 겨울에 공시를 마쳤으면 버튼을 잠근다 — 같은 공시를 반복할 수 없게
    const faDeclared = typeof GM.Offseason.isStoveStepDone === "function" && GM.Offseason.isStoveStepDone(ctx, "declared");
    [
      ["btnDeclareFA", (faOpenNow || salaryOpen) && !faDeclared, faDeclared ? "이미 FA 공시가 완료되었습니다." : "FA 공시는 비시즌(11월 5일~12월 1일)에 할 수 있습니다."],
      ["btnRunFAMarket", faOpenNow, "FA 시장은 공시 후 1월 15일까지 열립니다."]
    ].forEach(([id, ok, why]) => {
      const b = $(id);
      if (b) {
        b.disabled = !ok;
        b.title = ok ? "" : why;
      }
    });
    // [수정] 우선협상 기간에도 타 구단 FA를 목록에 표시한다(협상만 기간 종료 후) — 과거 '비공개' 주석 대체
    // [요청] 타구단 FA도 자팀 FA와 동시에 공개 — 우선협상(PRIORITY) 기간에도 faPool 전체를 목록에 표시한다.
    //   (협상은 여전히 자유협상(1/8) 개시 전까지 원소속 구단만 가능 — 타구단 행은 '우선협상 종료 후 영입 가능'으로 표기)
    const rawFaList = (ctx.faPool || []).slice();
    const tbody = $("faMarketTableBody");

    // [요청 3 & 4] 우선협상 기간 단계 컨트롤 + A/B/C 등급별 & 포지션별 세분화 필터 바 렌더링
    const phaseInfo =
      GM.Offseason && typeof GM.Offseason.getFAMarketPhaseStatus === "function"
        ? GM.Offseason.getFAMarketPhaseStatus(ctx)
        : {
            phase: ctx.faMarketPhase || "PRIORITY",
            phaseLabel: "1단계: 원소속구단 우선협상 기간",
            canNegotiateExternal: false,
            homeFACount: rawFaList.filter((p) => p.formerTeamId === ctx.userTeamId).length,
            externalFACount: rawFaList.filter((p) => p.formerTeamId !== ctx.userTeamId).length,
            totalFACount: rawFaList.length
          };

    const grouped =
      GM.Offseason && typeof GM.Offseason.filterAndGroupFAPlayers === "function"
        ? GM.Offseason.filterAndGroupFAPlayers(
            rawFaList,
            {
              grade: STATE.faGradeFilter || "ALL",
              posGroup: STATE.faPosFilter || "ALL",
              affiliation: STATE.faAffiliationFilter || "ALL",
              sortBy: STATE.faSortBy || "DEMAND"
            },
            ctx
          )
        : {
            players: rawFaList,
            totalCount: rawFaList.length,
            filteredCount: rawFaList.length,
            gradeCounts: { ALL: rawFaList.length, A: 0, B: 0, C: 0 },
            posCounts: { ALL: rawFaList.length, PITCHER: 0, SP: 0, RP: 0, CL: 0, C: 0, IF: 0, "1B": 0, "2B": 0, "3B": 0, SS: 0, OF: 0, DH: 0 },
            affiliationCounts: { ALL: rawFaList.length, HOME: phaseInfo.homeFACount, EXTERNAL: phaseInfo.externalFACount }
          };

    const faList = grouped.players;

    // [요청 34] FA 시장 규모 요약: 선발/불펜/마무리 + 포지션별 인원과 요구 총액(평균)
    const faSumEl = $("faMarketSummary");
    if (faSumEl) {
      const roleOf = (p) =>
        p.type === "pitcher"
          ? p.pos === "SP"
            ? "선발"
            : p.pos === "CP"
              ? "마무리"
              : "불펜"
          : p.pos === "C"
            ? "포수"
            : ["1B", "2B", "3B", "SS", "DH"].includes(p.pos)
              ? "내야"
              : "외야";
      const buckets = {};
      rawFaList.forEach((p) => {
        const prof =
          p.faProfile ||
          (GM.Offseason && typeof GM.Offseason.evaluateFAPlayerMarketProfile === "function"
            ? GM.Offseason.evaluateFAPlayerMarketProfile(p, ctx)
            : null);
        const demand = (prof && (prof.demandTotal || 0)) || 0;
        const k = roleOf(p);
        if (!buckets[k]) buckets[k] = { n: 0, sum: 0 };
        buckets[k].n += 1;
        buckets[k].sum += demand;
      });
      const roleOrder = ["선발", "불펜", "마무리", "포수", "내야", "외야"];
      const pendingComps = Array.isArray(ctx.pendingFACompensations) ? ctx.pendingFACompensations : [];
      const pendingCompHtml = pendingComps.length
        ? `<div class="report-box" style="margin-bottom:10px;border-left:4px solid var(--warn)">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
              <strong>[FA 보상 선택 대기 ${pendingComps.length}건] 우리 구단 FA 이적 — 20/25인 외 보상선수 직접 지명 또는 전액 금전보상 선택</strong>
            </div>
            <div style="display:grid;gap:6px;margin-top:8px">
              ${pendingComps
                .map(
                  (rec) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding:6px 8px;border-radius:6px;background:var(--surface-subtle)">
                    <span class="tiny"><strong>${esc(rec.faPlayerName)}</strong> (${esc(rec.faGrade)}등급 → ${esc(rec.signingTeamName)}) · ${rec.protectedCount}인 외 1명 + ${fmtMoney(rec.cashWithPlayer)} 또는 전액 금전 ${fmtMoney(rec.cashOnly)}</span>
                    <button type="button" class="btn-xs primary" data-open-fa-comp="${esc(rec.id)}">보상선수 명단 확인·선택</button>
                  </div>`
                )
                .join("")}
            </div>
          </div>`
        : "";
      faSumEl.innerHTML =
        pendingCompHtml +
        (rawFaList.length
          ? `<div class="weekly-summary-banner"><strong>FA 시장 규모</strong>${roleOrder
              .filter((k) => buckets[k])
              .map(
                (k) =>
                  `<span class="tiny">${k} <strong>${buckets[k].n}명</strong> · 요구 총액 <strong>${fmtMoney(buckets[k].sum)}</strong> (평균 ${fmtMoney(Math.round(buckets[k].sum / buckets[k].n))})</span>`
              )
              .join('<span class="sep">·</span>')}</div>`
          : "");
    }

    if (tbody) {
      const phaseBar = $("faMarketPhaseBar"); // [T3 조각 7] 시장 면: 단계 배너
      const negBar = $("faNegotiationBar");   // [T3 조각 7] 협상함 면: 세분화 필터 바
      if (phaseBar || negBar) {
        const isPriority = phaseInfo.phase === "PRIORITY";
        const gc = grouped.gradeCounts;
        const pc = grouped.posCounts;
        const ac = grouped.affiliationCounts;

        const gradeTabs = [
          { key: "ALL", label: `전체 등급 (${gc.ALL})` },
          { key: "A", label: `A A등급 (${gc.A})` },
          { key: "B", label: `B B등급 (${gc.B})` },
          { key: "C", label: `C C등급 (${gc.C})` }
        ];
        const affTabs = [
          { key: "ALL", label: `전체 소속 (${ac.ALL})` },
          { key: "HOME", label: `내 구단 원소속·우선협상 (${ac.HOME})` },
          { key: "EXTERNAL", label: `타 구단 외부 FA (${ac.EXTERNAL})` } // [요청] 우선협상 기간에도 타구단 FA 표시 — 개수 노출
        ];
        const posTabs = [
          { key: "ALL", label: `전 포지션 (${pc.ALL})` },
          { key: "PITCHER", label: `투수 전체 (${pc.PITCHER})` },
          { key: "SP", label: `선발 SP (${pc.SP})` },
          { key: "RP", label: `불펜 RP (${pc.RP})` },
          { key: "CL", label: `마무리 CL (${pc.CL || 0})` },
          { key: "C", label: `포수 C (${pc.C})` },
          { key: "IF", label: `내야 전체 (${pc.IF})` },
          { key: "1B", label: `1B (${pc["1B"]})` },
          { key: "2B", label: `2B (${pc["2B"]})` },
          { key: "3B", label: `3B (${pc["3B"]})` },
          { key: "SS", label: `SS (${pc.SS})` },
          { key: "OF", label: `외야 전체 (${pc.OF})` },
          { key: "DH", label: `지명타자 DH (${pc.DH})` }
        ];

        // 지금이 FA 기간인지: 스토브리그 단계 표시와 같은 기준 (기간 밖이면 지난 겨울 단계 문구를 보여주지 않는다)
        const faPhases = GM.FrontOffice && typeof GM.FrontOffice.getStovePhases === "function" ? GM.FrontOffice.getStovePhases(ctx) : [];
        const faWindow = faPhases.filter((ph) => ph.key === "faPriority" || ph.key === "faOpen");
        const faWindowOpen = faWindowOpenNow();
        const nextFaStart = faWindow.find((ph) => ph.status === "UPCOMING");
        // [요청] 스토브 FA 총액 — 2026년 사상 첫 1,000억 시대(역대 1위 2021년 989억)
        const faT = GM.Offseason && typeof GM.Offseason.getStoveFaTotals === "function" ? GM.Offseason.getStoveFaTotals(ctx) : null;
        const faTotalNote =
          faT && faT.count > 0
            ? `<div style="margin-top:3px" class="tiny">리그 FA 총액: <strong>${(faT.totalManwon / 10000).toFixed(1)}억</strong> (${faT.count}건) · ${faT.isRecord ? `<span class="text-good">역대 최고(989억) 경신!</span>` : `역대 최고 989억까지 ${(faT.gapManwon / 10000).toFixed(1)}억`}</div>`
            : "";
        const md = (d) => `${Number(String(d).slice(5, 7))}월 ${Number(String(d).slice(8, 10))}일`;
        const phaseHtml = (faWindowOpen ? `
          <!-- [요청 3] FA 협상 단계 (원소속 우선협상 기간 ↔ 전 구단 완전 개방 기간) -->
          <div class="weekly-summary-banner" style="margin-bottom:10px;border-left:4px solid ${isPriority ? "var(--warn)" : "var(--good)"};display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px">
            <div>
              <div style="font-size:14.5px">
                <strong>${isPriority ? "[1단계: 원소속구단 우선협상 기간]" : "[2단계: 전 구단 완전 개방 (Open Market) 기간]"}</strong>
                <span class="sep">·</span>
                <span class="tiny">${esc(phaseInfo.phaseLabel)}</span>
              </div>
              <div class="tiny muted" style="margin-top:3px">
                내 구단 원소속 FA: <strong>${phaseInfo.homeFACount}명</strong> · 외부 구단 FA: <strong>${phaseInfo.externalFACount}명</strong> (${isPriority ? "표시 중 · 협상은 종료 후" : "전 구단 협상 가능"}) · 금년 실시간 타결 누적: <strong>${GM.Offseason && typeof GM.Offseason.countUserFASignsThisStove === "function" ? GM.Offseason.countUserFASignsThisStove(ctx) : (ctx.faSignedHistory || []).length}건</strong>
                ${faTotalNote}
              </div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
              ${
                isPriority
                  ? `<span class="scout-rank-tag tnum">우선협상 종료 ${esc(phaseInfo.priorityEndsDate || "-")} (D-${phaseInfo.priorityDaysLeft || 0}) · 타 구단 FA도 표시 중(협상은 종료 후)</span>`
                  : `<span class="scout-rank-tag tnum">자유협상 진행 중 · 1월 15일 FA 시장 마감</span>`
              }
            </div>
          </div>` : `
          <div class="weekly-summary-banner" style="margin-bottom:10px;border-left:4px solid var(--border-strong)">
            <strong>FA 시장 닫힘</strong>
            <span class="sep">·</span>
            <span>${nextFaStart ? `다음 FA 공시 ${md(nextFaStart.start)} (D-${nextFaStart.dDay})` : "다음 겨울 FA 공시를 기다리는 중"}</span>
            <span class="sep">·</span>
            <span class="tiny muted">지난 겨울 타결 ${GM.Offseason && typeof GM.Offseason.countUserFASignsThisStove === "function" ? GM.Offseason.countUserFASignsThisStove(ctx) : (ctx.faSignedHistory || []).length}건. 아래 목록은 남아 있는 미계약 FA입니다.</span>
            ${faTotalNote}
          </div>`);
        const buildWeakPosText = (team) => {
          const r1 = (team && team.roster1G) || [];
          const buckets = [
            { k: "선발", list: r1.filter((p) => p.pos === "SP") },
            { k: "불펜", list: r1.filter((p) => p.pos === "RP" || p.pos === "CP") },
            { k: "포수", list: r1.filter((p) => p.pos === "C") },
            { k: "내야", list: r1.filter((p) => ["1B", "2B", "3B", "SS"].includes(p.pos)) },
            { k: "외야", list: r1.filter((p) => ["LF", "CF", "RF", "OF"].includes(p.pos)) }
          ].map((b) => {
            const top = b.list.slice().sort((a, b2) => b2.getTrueOvr() - a.getTrueOvr()).slice(0, b.k === "포수" ? 1 : 2);
            const avg = top.length ? Math.round(top.reduce((s, p) => s + p.getTrueOvr(), 0) / top.length) : 0;
            return { k: b.k, avg };
          }).sort((a, b) => a.avg - b.avg).slice(0, 2);
          return buckets.map((b) => `${b.k}(${b.avg || "-"})`).join(" · ");
        };
        const faBudgetAvail = userTeam.getAvailableBudget();
        const faCapLimit = GM.getSalaryCap ? GM.getSalaryCap(ctx.currentYear) : 1371165;
        const faCapUsed = typeof userTeam.getSalaryCapTotal === "function" ? userTeam.getSalaryCapTotal() : userTeam.getTotalPayroll();
        const faCapRem = faCapLimit - faCapUsed;
        const faFinanceBar = `
          <div class="tiny tnum" style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;padding:8px 12px;margin-bottom:10px;border-radius:8px;background:var(--surface-subtle);border:1px solid var(--border)">
            <span>여유 예산 <strong class="${faBudgetAvail < 0 ? "text-bad" : ""}">${fmtMoney(faBudgetAvail)}</strong></span>
            <span class="sep">·</span>
            <span>샐러리캡(상위 40인) <strong>${fmtMoney(faCapUsed)}</strong> / ${fmtMoney(faCapLimit)}</span>
            <span class="sep">·</span>
            <span>잔여 캡 <strong class="${faCapRem < 0 ? "text-bad" : "text-good"}">${faCapRem >= 0 ? fmtMoney(faCapRem) : `-${fmtMoney(Math.abs(faCapRem))} 초과`}</strong></span>
            <span class="sep">·</span>
            <span>보강 우선: <strong>${esc(buildWeakPosText(userTeam))}</strong></span>
          </div>`;
        if (phaseBar) phaseBar.innerHTML = phaseHtml + faFinanceBar;
        if (negBar) negBar.innerHTML = `
          <!-- [복잡도 1차] FA 세분화 필터 — 상시 버튼 20+셀렉트 1(2줄)을 1줄 7컨트롤로: 등급 4버튼 + 소속·포지션·정렬 셀렉트 3.
               필터 키·카운트·로직(filterAndGroupFAPlayers 입력)은 그대로 — 진입 UI만 셀렉트로 교체. -->
          <div class="report-box" style="padding:10px 12px">
            <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px">
              <strong class="tiny" style="min-width:56px">FA 등급:</strong>
              ${gradeTabs
                .map(
                  (t) =>
                    `<button type="button" class="btn-xs ${STATE.faGradeFilter === t.key ? "primary" : "ghost"}" data-fa-grade-filter="${t.key}">${t.label}</button>`
                )
                .join("")}
              <select id="faAffSelect" class="gm-select" style="padding:3px 8px;font-size:13px" title="소속 구분">
                ${affTabs
                  .map(
                    (t) =>
                      `<option value="${t.key}" ${STATE.faAffiliationFilter === t.key ? "selected" : ""}>${esc(t.label)}</option>`
                  )
                  .join("")}
              </select>
              <select id="faPosSelect" class="gm-select" style="padding:3px 8px;font-size:13px" title="포지션">
                ${posTabs
                  .map(
                    (t) =>
                      `<option value="${t.key}" ${STATE.faPosFilter === t.key ? "selected" : ""}>${esc(t.label)}</option>`
                  )
                  .join("")}
              </select>
              <select id="faSortSelect" class="gm-select" style="padding:3px 8px;font-size:13px" aria-label="FA 명단 정렬">
                <option value="DEMAND" ${STATE.faSortBy === "DEMAND" ? "selected" : ""}>정렬: 요구총액 높은순</option>
                <option value="OVR" ${STATE.faSortBy === "OVR" ? "selected" : ""}>정렬: OVR 능력치순</option>
                <option value="WAR" ${STATE.faSortBy === "WAR" ? "selected" : ""}>정렬: 3년 가중 WAR순</option>
                <option value="AGE" ${STATE.faSortBy === "AGE" ? "selected" : ""}>정렬: 나이 젊은순</option>
              </select>
            </div>
          </div>
        `;
      }

      if (!rawFaList.length) {
        tbody.innerHTML = `<tr><td colspan="7" class="empty-cell">현재 공시된 FA 선수가 없습니다. 상단의 <strong>'FA 자격 선수 공시'</strong> 버튼을 눌러 시장을 개장하세요.</td></tr>`;
      } else if (!faList.length) {
        tbody.innerHTML = `<tr><td colspan="7" class="empty-cell">선택한 필터 조건(등급: ${STATE.faGradeFilter} / 포지션: ${STATE.faPosFilter} / 소속: ${STATE.faAffiliationFilter})에 해당하는 FA 선수가 없습니다. 필터를 '전체'로 변경해 보세요.</td></tr>`;
      } else {
        tbody.innerHTML = faList
          .map((p) => {
            const prof = p.faProfile || GM.Offseason.evaluateFAPlayerMarketProfile(p, ctx);
            const bd =
              prof.breakdown ||
              (GM.FA && GM.FA.breakdownContract
                ? GM.FA.breakdownContract(prof.demandTotal, prof.faGrade, prof.demandYears)
                : {
                    DP: prof.demandSigningBonus || 0,
                    BS: (prof.demandAnnual || 0) * (prof.demandYears || 4),
                    Opt: 0,
                    guaranteedRatio: 0.85
                  });
            const existingBid = STATE.userFABids[p.id];
            const bidYrs = existingBid ? existingBid.years : prof.demandYears;
            const bidTot = existingBid ? existingBid.totalAmount : prof.demandTotal;
            const st = p.st || {};
            const isHomeFA = p.formerTeamId === ctx.userTeamId;
            const isPriorityRestricted = phaseInfo.phase === "PRIORITY" && !isHomeFA;
            const negState = p.faNegotiationState || null;

            // [요청 10] FA 선수 이름 옆에 핵심 능력치(OVR, 잠재력, 투타 5대 세부 스탯) 상세 표시
            const statDetailStr =
              p.type === "pitcher"
                ? `제구 <strong>${st.ctrl || 70}</strong> · 구위 <strong>${st.stuff || 70}</strong> · 구속 <strong>${GM.kmh(st.velo || 70)}km</strong> · 체력 <strong>${st.stam || 65}</strong> · 변화 <strong>${st.brk || 70}</strong>`
                : `컨택 <strong>${st.con || 70}</strong> · 파워 <strong>${st.pow || 70}</strong> · 주력 <strong>${st.spd || 65}</strong> · 수비 <strong>${st.def || 68}</strong> · 선구 <strong>${st.eye || 68}</strong>`;

            const evalPreview =
              GM.FA && typeof GM.FA.evaluateOfferAcceptance === "function"
                ? GM.FA.evaluateOfferAcceptance(
                    p,
                    existingBid && existingBid.DP != null
                      ? existingBid
                      : { years: bidYrs, totalAmount: bidTot },
                    bd,
                    {
                      isHomeTeam: isHomeFA,
                      isPriorityPhase: phaseInfo.phase === "PRIORITY",
                      context: ctx
                    }
                  )
                : null;

            const negBadgeHtml = negState
              ? negState.status === "WALKED_AWAY"
                ? `<div class="tiny text-bad font-bold" style="margin-top:2px">협상 결렬 (${negState.round}/${negState.maxRounds}차)</div>`
                : negState.status === "COUNTERED" && negState.lastCounterOffer
                ? `<div class="tiny" style="margin-top:2px;color:var(--warn);font-weight:700">${negState.round}/${negState.maxRounds}차 역제안: ${negState.lastCounterOffer.Y}년 ${fmtMoney(negState.lastCounterOffer.totalManwon)}</div>`
                : `<div class="tiny text-good" style="margin-top:2px">협상 진행중 (${negState.round}/${negState.maxRounds}차)</div>`
              : "";

            const compInfo =
              GM.FA && typeof GM.FA.getFAMarketCompetition === "function"
                ? GM.FA.getFAMarketCompetition(ctx, p)
                : null;
            const compBadgeHtml =
              compInfo && compInfo.rivals && compInfo.rivals.length
                ? (() => {
                    const cls = compInfo.heat === "HOT" ? "text-bad font-bold" : "text-warn";
                    const names = compInfo.rivals.map((r) => (r.teamName || r.teamId).split(" ")[0]).join("·");
                    const tip = compInfo.rivals
                      .map((r) => `${r.teamName}(${r.reason}) 예상 ${r.Y}년 ${(r.totalManwon / 10000).toFixed(1)}억`)
                      .join(" / ");
                    return `<div class="tiny ${cls}" style="margin-top:2px" title="${esc(tip)}">${esc(compInfo.heatLabel)} · ${esc(names)}</div>`;
                  })()
                : `<div class="tiny muted" style="margin-top:2px">단독 협상 예상</div>`;

            // [복잡도 2차-6·승인] 표 밀도 9열→7열 — ① 등급·순위를 선수명 셀로 ② WAR을 능력치 셀로 병합
            //  ③ 보상 규약 전문은 title 툴팁(리스크 금액만 본문) ④ 나이/등급계수 소문자 행 제거(FA 모달 '산출 근거'에 존재).
            return `
              <tr>
                <td>
                  <span class="fa-grade grade-${prof.faGrade}" style="margin-right:4px">${prof.faGrade}</span>
                  <span class="pos-code pos-${p.type}">${esc(p.pos)}</span>
                  <strong>${esc(p.name)}</strong> (${p.age}세 · ${esc(fmtHand(p))})
                  <div class="tiny muted" style="margin-top:2px">구단${prof.clubSalaryRank || "-"}위/리그${prof.leagueSalaryRank || "-"}위</div>
                </td>
                <td>
                  <div>${esc(p.formerTeamName || p.formerTeamId)} (${esc(fmtMascot(p.formerTeamId))})</div>
                  <div class="tiny ${isHomeFA ? "text-good font-bold" : "muted"}" style="margin-top:2px">
                    ${isHomeFA ? "내 구단 원소속 (우선협상 우대)" : isPriorityRestricted ? "우선협상 종료 후 영입 가능" : "외부 FA 영입 가능"}
                  </div>
                  ${compBadgeHtml}
                </td>
                <td class="tnum">
                  <div><strong class="text-good">OVR ${p.getTrueOvr()}</strong> <span class="tiny muted">(잠재 ${p.potential})</span> · <strong>${(prof.WAR_3yr || p.getWar()).toFixed(2)}</strong> <span class="tiny muted">3년가중WAR</span></div>
                  <div class="tiny" style="margin-top:2px">${statDetailStr}</div>
                </td>
                <td class="tnum">
                  <div><strong>${prof.demandYears}년 / 총액 ${fmtMoney(prof.demandTotal)}</strong></div>
                  <div class="tiny muted">계약금 ${fmtMoney(bd.DP)} · 연봉총액 ${fmtMoney(bd.BS)} · 옵션 ${fmtMoney(bd.Opt)}</div>
                  ${negBadgeHtml}
                </td>
                <td class="tiny">
                  <div class="${isHomeFA ? "text-good" : "text-bad"} tnum" ${isHomeFA ? "" : `title="${esc(prof.rule.desc)}"`}>
                    보상리스크: <strong>${isHomeFA ? "0원 (면제)" : fmtMoney(prof.Penalty_comp || 0)}</strong>${isHomeFA ? "" : ` <span class="muted" aria-hidden="true">ⓘ</span>`}
                  </div>
                </td>
                <td>
                  <input type="number" class="num-input-xs tnum" id="faYrs_${p.id}" min="1" max="6" value="${bidYrs}">년
                  <input type="number" class="num-input tnum" id="faTot_${p.id}" step="0.5" min="0.5" value="${toEokNum(bidTot)}">억
                  ${
                    evalPreview
                      ? `<div class="tiny tnum" style="margin-top:3px" title="선수 요구 총액 대비 구단 제시액 비율에 따른 예상 수락 확률입니다">예상 수락률: <strong class="${evalPreview.probabilityPct >= 75 ? "text-good" : evalPreview.probabilityPct <= 25 ? "text-bad" : ""}">${evalPreview.probabilityPct}%</strong> (요구 대비 ${Math.round((evalPreview.ratio || 0) * 100)}%)</div>`
                      : ""
                  }
                </td>
                <td>
                  <div style="display:flex;flex-direction:column;gap:4px">
                    <button type="button" class="btn-xs primary" data-fa-logistic-modal="${p.id}">
                      실전 협상 테이블 (${negState ? `${negState.round}/${negState.maxRounds}차` : "1~3차"})
                    </button>
                    <button type="button" class="btn-xs ${existingBid ? "primary" : "ghost"}" data-fa-bid="${p.id}">
                      ${existingBid ? "✓ 입찰서 등록됨" : "일괄입찰 등록"}
                    </button>
                  </div>
                </td>
              </tr>
            `;
          })
          .join("");
      }
    }

    const repEl = $("faResultReport");
    if (repEl) {
      const rep = STATE.lastFAReport;
      const directHist = ctx.faSignedHistory || [];
      if (!rep && !directHist.length) {
        repEl.innerHTML = `<div class="empty-box"><strong>[우선협상 기간 &amp; 실전 협상 안내]</strong> 1단계 <strong>원소속구단 우선협상 기간</strong>에는 내 구단 소속 FA 선수와 독점 협상을 진행할 수 있으며, <strong>'전 구단 자유협상(Open Market) 전환'</strong> 후에는 모든 구단 FA 선수와 최대 3라운드 실시간 줄다리기 협상(즉시 타결 가능) 또는 일괄 경쟁 입찰을 진행할 수 있습니다.</div>`;
      } else {
        const directHtml = directHist.length
          ? `<div style="margin-bottom:8px">
              <strong>${faWindowOpenNow() ? "이번 겨울" : "지난 겨울"} 직접 협상 · 우선협상 타결 내역 (${directHist.length}건):</strong>
              ${directHist
                .slice(-8)
                .reverse()
                .map(
                  (c) =>
                    `<div class="tiny" style="margin-top:3px">· [${c.phase === "PRIORITY" ? "우선협상" : "오픈마켓"} · ${c.faGrade}등급] <strong>${esc(c.playerName)}</strong>(${c.pos}) → <strong>${esc(c.newTeamName)}</strong> (${c.years}년 총액 ${fmtMoney(c.totalAmount)} · 계약금 ${fmtMoney(c.signingBonus)}) ${c.compensation ? `| ${esc(c.compensation.summary)}` : " (원소속 잔류)"}</div>`
                )
                .join("")}
            </div>`
          : "";
        const batchHtml = rep
          ? `<div><strong>FA 시장 일괄 마감 결과:</strong> 총 ${rep.totalSigned}명 계약 성사 · 내 구단 영입 ${rep.userTeamSignings.length}명</div>
            ${rep.signedContracts
              .slice(0, 8)
              .map(
                (c) =>
                  `<div class="tiny" style="margin-top:4px">· [${c.faGrade}등급] <strong>${esc(c.playerName)}</strong>(${c.pos}) → <strong>${esc(c.newTeamName)}</strong> (${c.years}년 총액 ${fmtMoney(c.totalAmount)}) ${c.compensation ? `| ${esc(c.compensation.summary)}` : " (잔류)"}</div>`
              )
              .join("")}
            ${
              (rep.rejectedUserBids || []).length
                ? `<div class="tiny text-bad" style="margin-top:6px"><strong>무효 처리된 내 입찰 ${rep.rejectedUserBids.length}건:</strong> ${rep.rejectedUserBids
                    .map((r) => `${esc(r.playerName)} — ${esc(r.reason)}`)
                    .join(" · ")}</div>`
                : ""
            }`
          : "";
        // [복잡도·감사6] 동시 노출 최대 17줄(직접 8+일괄 8+무효) → details 접힘, summary에 건수 상시 1줄 —
        //  행 생성·slice 한도·정렬·딥링크 그대로(펼치면 전량 도달 — 접힘≠은닉)
        repEl.innerHTML = `<div class="report-box">
          <details class="front-deep">
            <summary><span class="tiny">FA 타결 내역 — 직접 협상 <strong>${directHist.length}건</strong>${rep ? ` · 일괄 마감 <strong>${rep.totalSigned}명</strong> (내 구단 ${rep.userTeamSignings.length}명)` : ""}${rep && (rep.rejectedUserBids || []).length ? ` · 무효 입찰 ${rep.rejectedUserBids.length}건` : ""}</span></summary>
            <div style="margin-top:8px">${directHtml}${batchHtml}</div>
          </details>
        </div>`;
      }
      if (
        GM.NonFA &&
        typeof GM.NonFA.getReleasedMarket === "function" &&
        (GM.NonFA.getReleasedMarket(ctx).length > 0 || (Array.isArray(ctx.waiverPool) && ctx.waiverPool.length > 0))
      ) {
        repEl.innerHTML += renderReleasedMarketHtml(ctx, ctx.getUserTeam(), "fa");
      }
    }
  }

  function foreignReportSummary(rep) {
    const us = rep && (rep.userTeamSummary || rep.userTeamReport);
    if (!us) return null;
    return {
      kept: us.kept || us.reSigned || [],
      released: us.released || [],
      departed: us.departedToUpperLeague || us.departedUpperLeague || [],
      signed: us.signed || us.newlySigned || []
    };
  }

  function addDaysISO(dateStr, n) {
    const d = new Date(Date.parse(dateStr) + n * 86400000);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
  }

  function applyNpbScoutProgress(pObj, amount) {
    pObj.scoutProgress = Math.min(100, (Number(pObj.scoutProgress) || 0) + amount);
    const trueOvr = typeof pObj.getTrueOvr === "function" ? pObj.getTrueOvr() : null;
    const progress = pObj.scoutProgress;
    const isExact = progress >= GM.SCOUT_EXACT_PCT; // [복잡도·감사7] 정밀 임계 단일 출처
    const remain = 1 - progress / 100;
    // [복잡도·감사7] OVR 반폭도 표준 산식(scoutSpreadOf)으로 — 제4공식(6−floor(p/20)) 분열 해소.
    //  일부 구간에서 폭이 달라진다(예: 30% ±5→±8)지만 파견 검증·정원·오차 계수는 불변.
    const spread = isExact ? 0 : GM.scoutSpreadOf(progress);
    // 추정 중심(중간값) — 진행도↑ → 참값 쪽으로 수렴 (참값을 알 수 없으면 기존 중심 유지)
    const se = pObj.scoutError;
    const prevMid = se ? (Number(se.ovrMin) + Number(se.ovrMax)) / 2 : 60;
    const mid = trueOvr != null ? Math.round(trueOvr + (prevMid - trueOvr) * remain) : Math.round(prevMid);
    if (se) {
      se.scoutProgress = progress; // ① 표시 정본 동기화
      se.ovrMin = isExact && trueOvr != null ? trueOvr : clamp(mid - spread, 20, 110);
      se.ovrMax = isExact && trueOvr != null ? trueOvr : clamp(mid + spread, 20, 110);
      if (isExact && trueOvr != null) se.isExact = true;
      // ② 5스탯 범위 — 중심을 참값 쪽으로 수렴 + 폭을 진행도에 비례해 축소 (90%+ = 참값)
      // [복잡도·감사7] 반폭 산식은 gm-schema.scoutSpreadOf 단일 출처
      const halfTarget = isExact ? 0 : GM.scoutSpreadOf(progress);
      const sr = se.statRanges;
      if (sr && typeof sr === "object") {
        Object.keys(sr).forEach((k) => {
          const r = sr[k];
          if (!Array.isArray(r)) return;
          const c = (Number(r[0]) + Number(r[1])) / 2;
          const tv = pObj.st && pObj.st[k] != null ? Number(pObj.st[k]) : null;
          const convC = tv != null ? Math.round(tv + (c - tv) * remain) : Math.round(c);
          sr[k] = isExact && tv != null ? [tv, tv] : [clamp(convC - halfTarget, 20, 110), clamp(convC + halfTarget, 20, 110)];
        });
      }
    }
    return { mid, spread };
  }

  function resolveForeignScoutRequests(ctx) {
    const reqs = ctx && ctx.foreignScoutRequests;
    if (!reqs || typeof reqs !== "object") return;
    Object.keys(reqs).forEach((id) => {
      const req = reqs[id];
      if (!req || !req.dueDate || String(req.dueDate) > String(ctx.currentDate || "")) return;
      delete reqs[id];
      const pObj = (ctx.npbPool || []).find((x) => x.id === id);
      if (!pObj) return;
      const isPrecise = req.kind === "PRECISE";
      const r = applyNpbScoutProgress(pObj, isPrecise ? 25 : 30);
      // [복잡도 1차] 정밀 어휘 통일 — '정밀 조사 완료'(상태)는 조직 표·리포트의 상태 이름으로만 쓰고,
      //  파견 액션의 회신은 '보고 도착' 계열로 분리(같은 문구가 상태와 액션 두 뜻이던 충돌 해소).
      const label = isPrecise ? "정밀 조사 보고 도착" : "추가 조사 보고 도착";
      pushNotif(`[해외 스카우트] ${label} — ${pObj.name} 조사도 ${Math.round(pObj.scoutProgress)}% · 추정 OVR ${r.mid - r.spread}~${r.mid + r.spread}`, "info", { tab: "scouting", sub: "foreign" });
      showToast(`${label} — ${pObj.name} 조사도 ${Math.round(pObj.scoutProgress)}%`, "good");
    });
  }

  function renderForeignSubPanel() {
    const STATE = B().STATE;
    applyForeignFace();
    const ctx = STATE.ctx;
    const userTeam = ctx.getUserTeam();
    const currentForeigns = userTeam.getAllPlayers().filter((p) => p.nationality !== "KOR" && !p.isAsianQuarter);
    const currentAsianQ = userTeam.getAllPlayers().find((p) => p.isAsianQuarter);

    // [요청 3 해결] 초기 기본값은 시즌당 딱 1회만 설정! 유저가 3명을 모두 체크 해제(0명)해도 다시 리셋되지 않음
    if (STATE.foreignKeepInitializedYear !== ctx.currentYear && currentForeigns.length > 0) {
      STATE.foreignKeepInitializedYear = ctx.currentYear;
      STATE.userForeignKeepIds.clear();
      currentForeigns.forEach((fp) => {
        if (fp.getTrueOvr() >= 80 || fp.getWar() >= 2.0) {
          STATE.userForeignKeepIds.add(fp.id);
        }
      });
    }

    // [요청 3 해결] 외국인 선수별 MLB / NPB 상위리그 오퍼 및 요구 연봉 산출
    if (GM.Offseason && typeof GM.Offseason.evaluateForeignPlayerRenewalMarket === "function") {
      GM.Offseason.evaluateForeignPlayerRenewalMarket(ctx, userTeam.id);
    }

    const repEl = $("foreignResultReport");
    if (repEl) {
      const rep = STATE.lastForeignReport;
      const us = foreignReportSummary(rep);
      if (us) {
        // 상위리그 이적은 released와 departed 양쪽에 기록된다 — playerId 합집합으로 센다
        const movedCount = new Set([...us.released.map((r) => r.playerId), ...us.departed.map((d) => d.playerId)]).size;
        repEl.innerHTML = `
          <div class="report-box">
            <div>
              <strong>외국인 재계약 및 영입 결과:</strong>
              유지 <strong>${us.kept.length}명</strong> ·
              방출/이적 <strong>${movedCount}명</strong> ·
              신규 영입 <strong>${us.signed.length}명</strong>
            </div>
            ${
              us.departed.length
                ? us.departed
                    .map(
                      (d) =>
                        `<div class="tiny text-bad" style="margin-top:4px">· <strong>${esc(d.name)}</strong>(${d.pos}): 우리 구단 제시액(${fmtMoney(d.offeredByUser)})이 상위리그 경쟁 오퍼(${fmtMoney(d.competingOffer)})에 밀려 <strong>${esc(d.suitorLeague)} ${esc(d.suitorClub)}</strong>(으)로 이적했습니다!</div>`
                    )
                    .join("")
                : ""
            }
            ${
              us.signed.length
                ? `<div class="tiny text-good" style="margin-top:4px">· 신규 외국인 합류: ${us.signed
                    .map((s) => {
                      const pl = userTeam.getAllPlayers().find((x) => x.id === s.playerId || x.name === s.name);
                      const jd = pl && pl.joinDate ? ` · 합류 예정 ${pl.joinDate}` : "";
                      return `${esc(s.name)}(${s.pos}, OVR ${s.trueOvr}, ${fmtMoney(s.salary)}${jd})`;
                    })
                    .join(", ")}</div>`
                : ""
            }
          </div>
        `;
      } else {
        repEl.innerHTML = "";
      }
    }

    const curEl = $("foreignCurrentList");
    if (curEl) {
      // [규약] 외국인 합산 총액 상한 표시 ($4M + 재계약 연차당 $10만 · 신규 1년차 $1M)
      const foreignCapManwon =
        GM.Offseason && typeof GM.Offseason.getForeignCapLimit === "function"
          ? GM.Offseason.getForeignCapLimit(userTeam, ctx)
          : 540000;
      const foreignUsedManwon = currentForeigns.reduce((s, p) => s + (p.salary || 0) + (p.foreignAcquiredFee || 0), 0);
      const curReplYear = (ctx && ctx.currentYear) || 2025;
      const replRec =
        userTeam.seasonForeignRepl && userTeam.seasonForeignRepl.year === curReplYear
          ? userTeam.seasonForeignRepl
          : { foreign: 0, asianQuarter: 0 };
      const foreignReplLeft = Math.max(0, 2 - (replRec.foreign || 0));
      const foreignCapBanner = `<div class="report-box tnum" style="margin-bottom:8px">[규약] 외국인 3인 합산 총액 상한 <strong>${fmtMoney(foreignCapManwon)}</strong> · 현재 <strong>${fmtMoney(foreignUsedManwon)}</strong> · 잔여 <strong>${fmtMoney(Math.max(0, foreignCapManwon - foreignUsedManwon))}</strong> · 시즌 교체 잔여 <strong>${foreignReplLeft}/2회</strong><span class="tiny"> · 신규 영입 1년차 총액 상한 13.5억($1M) · 재계약 연차당 +1.35억</span></div>`;
      const stoveYearNow =
        GM.Offseason && typeof GM.Offseason.getStoveSeasonKey === "function" ? GM.Offseason.getStoveSeasonKey(ctx) : (ctx && ctx.currentYear) || 2026;
      const voteRec = ctx.foreignRuleVote && ctx.foreignRuleVote.stoveYear === stoveYearNow ? ctx.foreignRuleVote : null;
      const ruleVoteHtml = `<div class="tiny" style="margin:-2px 0 8px;display:flex;gap:6px;align-items:center;flex-wrap:wrap">
        <span>외인 제도 개편 표결</span>
        ${
          voteRec
            ? `<span class="tnum" style="font-weight:700;color:${voteRec.passed ? "var(--good)" : "var(--bad)"}">${voteRec.passed ? "가결" : "부결"} · 찬성 ${voteRec.yesVotes} / 반대 ${voteRec.noVotes}</span>`
            : `<button type="button" class="btn-xs ghost" data-foreign-rule-vote="EXPAND" title="외인 3인 합산 상한을 $4.5M로 올리는 안">상한 $4.5M 상향 찬성</button>
               <button type="button" class="btn-xs ghost" data-foreign-rule-vote="KEEP" title="현행 $4.0M 유지">현행($4M) 유지</button>`
        }
      </div>`;
      const foreignCapBlock = foreignCapBanner + ruleVoteHtml;
      const rehabList = userTeam.foreignRehabList || [];
      const rehabBannerHtml = rehabList.length
        ? rehabList
            .map(
              (rp) => `
              <div class="scout-card" style="border-color: var(--warn);">
                <div class="scout-card-head">
                  <span class="pos-code">${esc(rp.pos)}</span>
                  <strong>[6주 부상 재활 명단] ${esc(rp.name)}</strong>
                  <span class="muted">(${rp.nationality} · 잔여 재활 ${rp.injury && rp.injury.daysLeft ? `${rp.injury.daysLeft}일` : "완료"})</span>
                </div>
                <div class="scout-reason">원 외국인 복귀 시 대체 외국인은 계약 종료되며, 대체 외국인을 정식 전환하면 원 외국인은 웨이버 방출(영구 퇴출)됩니다.</div>
                <div class="scout-actions">
                  <button type="button" class="btn-xs primary" data-resolve-rehab="${rp.id}" data-rehab-decision="RETURN_ORIGINAL">원 외국인 1군 복귀</button>
                  <button type="button" class="btn-xs" data-resolve-rehab="${rp.id}" data-rehab-decision="CONVERT_REPLACEMENT">대체 외국인 정식 전환</button>
                </div>
              </div>
            `
            )
            .join("")
        : "";

      curEl.innerHTML =
        foreignCapBlock +
        (currentForeigns.length
          ? currentForeigns
              .map((fp) => {
                const keep = STATE.userForeignKeepIds.has(fp.id);
                const isLongInj = fp.injury && fp.injury.active && ((fp.injury.weeksLeft || 0) >= 6 || (fp.injury.daysLeft || 0) >= 42);
                const prof = fp.renewalMarketProfile || {
                  hasUpperLeagueOffer: false,
                  offerNote: "KBO 잔류 우선 협상 가능",
                  recommendedOfferSalary: Math.round(fp.salary * 1.15),
                  minAcceptSalary: Math.round(fp.salary * 1.05),
                  negotiationStatus: "PENDING"
                };
                const defaultOffer =
                  STATE.userForeignSalaryOffers[fp.id] != null
                    ? STATE.userForeignSalaryOffers[fp.id]
                    : prof.agreedSalary || prof.recommendedOfferSalary || fp.salary;
                const statusBadge =
                  prof.negotiationStatus === "AGREED"
                    ? `<span class="text-good font-bold">재계약 합의 완료 (${fmtMoney(prof.agreedSalary || defaultOffer)})</span>`
                    : prof.negotiationStatus === "REJECTED_WARNING"
                      ? `<span class="text-bad font-bold">협상 난항 (최소 ${fmtMoney(prof.minAcceptSalary)} 요구)</span>`
                      : prof.hasUpperLeagueOffer
                        ? `<span style="color:var(--warn);font-weight:700">상위리그 오퍼 경쟁 중 (${esc(prof.suitorLeague)} ${esc(prof.suitorClub)})</span>`
                        : `<span class="muted">단독 재계약 협상 대기</span>`;

                const adaptInfo =
                  GM.Offseason && typeof GM.Offseason.getForeignAdaptationStatus === "function"
                    ? GM.Offseason.getForeignAdaptationStatus(fp)
                    : null;
                const adaptScore = adaptInfo ? Math.max(0, Math.min(100, Number(adaptInfo.adaptationScore) || 0)) : 100;
                const adaptFillCls =
                  adaptInfo && adaptInfo.replaceSignal === "URGENT"
                    ? "is-urgent"
                    : !adaptInfo || adaptInfo.adapted
                      ? "is-adapted"
                      : "";
                const pressureMeta =
                  adaptInfo && adaptInfo.replaceSignal === "URGENT"
                    ? { label: "교체 압박", color: "var(--bad)" }
                    : adaptInfo && adaptInfo.replaceSignal === "WATCH"
                      ? { label: "관찰", color: "var(--warn)" }
                      : { label: "안정", color: "var(--good)" };
                const medWatchBadgeHtml =
                  fp.medicalFlag === "MINOR_WATCH" || (adaptInfo && adaptInfo.medicalFlag === "MINOR_WATCH")
                    ? `<span class="tiny" style="margin-left:6px;padding:1px 6px;border-radius:4px;background:rgba(245,158,11,0.18);color:var(--warn);font-weight:700">메디컬 관찰</span>`
                    : "";
                const adaptGaugeHtml = adaptInfo
                  ? `
                    <div class="foreign-adapt-wrap">
                      <div class="foreign-adapt-head tnum">
                        <span>KBO 적응도 <strong>${adaptScore}%</strong> · <span style="color:${
                          adaptInfo.adapted ? "var(--good)" : "var(--warn)"
                        }">${adaptInfo.adapted ? "적응 완료" : `적응 중 (${Math.round(adaptInfo.currentExp)}/${adaptInfo.threshold}${esc(adaptInfo.unit)})`}</span> <span class="muted">(${esc(adaptInfo.label)})</span></span>
                        <span class="tiny" style="padding:1px 6px;border-radius:4px;background:var(--surface-subtle);color:${pressureMeta.color};font-weight:700">${pressureMeta.label}</span>
                      </div>
                      <div class="foreign-adapt-bar">
                        <span class="foreign-adapt-fill ${adaptFillCls}" style="width:${adaptScore}%"></span>
                      </div>
                    </div>
                  `
                  : "";
                const replaceSignalHtml =
                  adaptInfo && adaptInfo.replaceSignal !== "OK"
                    ? `<div class="tiny ${adaptInfo.replaceSignal === "URGENT" ? "text-bad" : ""}" style="margin-top:4px;font-weight:700">${
                        adaptInfo.replaceSignal === "URGENT" ? "교체 검토: " : "주의: "
                      }${esc(adaptInfo.replaceReason)}</div>`
                    : "";

                return `
                  <div class="scout-card" style="border-left:4px solid ${keep ? "var(--good)" : "var(--border)"}">
                    <div class="scout-card-head">
                      <span class="pos-code">${esc(fp.pos)}</span>
                      <strong>${esc(fp.name)}</strong>
                      <span class="muted">(${esc(fp.nationality)} · ${fp.age}세 · ${esc(fmtHand(fp))}${fp.isTempForeignReplacement ? " · 6주 대체외국인" : ""})</span>
                      ${medWatchBadgeHtml}
                      <span class="scout-rank-tag">${keep ? "유지 대상" : "방출(교체) 예정"}</span>
                    </div>
                    <div class="scout-metrics tnum">
                      <span>실제 OVR: <strong>${fp.getTrueOvr()}</strong></span>
                      <span class="sep">·</span>
                      <span>시즌 WAR: <strong>${fp.getWar().toFixed(2)}</strong></span>
                      <span class="sep">·</span>
                      <span>현 연봉: <strong>${fmtMoney(fp.salary)}</strong></span>
                    </div>
                    ${adaptGaugeHtml}
                    ${replaceSignalHtml}
                    <div class="tiny" style="margin:6px 0;padding:6px 8px;background:var(--surface-subtle);border-radius:6px">
                      <div>${statusBadge}</div>
                      <div style="margin-top:3px">${esc(prof.offerNote)}</div>
                      <div class="tnum" style="margin-top:4px;display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                        <span>제시 연봉:</span>
                        <input type="number" class="num-input tnum" id="foreignOffer_${fp.id}" data-foreign-offer-input="${fp.id}" step="0.5" min="3.0" max="50.0" value="${toEokNum(defaultOffer)}" style="width:95px"> 억
                        <button type="button" class="btn-xs primary" data-negotiate-foreign="${fp.id}">재계약 조건 제시 협상</button>
                        <button type="button" class="btn-xs ghost" data-foreign-paycut="${fp.id}" title="합산 상한 확보를 위한 자진 삭감 양보 요청(최대 15%)">삭감 양보(-10%)</button>
                      </div>
                    </div>
                    <div class="scout-actions">
                      <button type="button" class="btn-sm ${keep ? "primary" : "ghost"}" data-toggle-foreign-keep="${fp.id}">
                        ${keep ? "✓ 재계약 유지 선택됨 (클릭 시 제외)" : "✕ 재계약 제외됨 (클릭 시 유지)"}
                      </button>
                      <button type="button" class="btn-xs ghost text-bad" data-release-foreign="${fp.id}">즉시 웨이버 퇴출</button>
                      ${
                        isLongInj
                          ? `<button type="button" class="btn-xs primary" data-sign-6wk-foreign="${fp.id}">6주 대체 외국인 영입</button>`
                          : GM.isDebugMode && GM.isDebugMode()
                            ? `<button type="button" class="btn-xs ghost" data-sim-6wk-injury="${fp.id}" title="6주 장기부상 대체외국인 제도 테스트">6주 부상 발생(테스트)</button>`
                            : ""
                      }
                    </div>
                  </div>
                `;
              })
              .join("")
          : `<div class="empty-box">현재 보유 중인 일반 외국인 선수가 없습니다.</div>`) + rehabBannerHtml;
    }

    // [신규 요청 11] KBO 아시아 쿼터제 (구단당 1명 별도 영입 가능 — 일본 NPB / 대만 CPBL / 호주 ABL)
    const aqBox = $("asianQuarterSectionBox");
    if (aqBox && GM.Setup && typeof GM.Setup.getAsianQuarterCandidates === "function") {
      const aqCands = GM.Setup.getAsianQuarterCandidates(ctx, 6);
      const curAqHtml = currentAsianQ
        ? `
          <div class="weekly-summary-banner" style="margin-bottom:10px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px">
            <div>
              <strong>현재 보유 아시아 쿼터 선수:</strong>
              <span class="pos-code">${esc(currentAsianQ.pos)}</span>
              <strong>${esc(currentAsianQ.name)}</strong> (${esc(currentAsianQ.nationality)} · ${currentAsianQ.age}세 · ${esc(fmtHand(currentAsianQ))})
              <span class="sep">·</span>
              <span class="tnum">OVR <strong>${currentAsianQ.getTrueOvr()}</strong> · WAR <strong>${currentAsianQ.getWar().toFixed(2)}</strong> · 연봉 <strong>${fmtMoney(currentAsianQ.salary)}</strong></span>
            </div>
            <button type="button" class="btn-xs ghost text-bad" data-release-foreign="${currentAsianQ.id}">아시아 쿼터 웨이버 방출</button>
          </div>
        `
        : `<div class="weekly-summary-banner" style="margin-bottom:10px"><strong>현재 아시아 쿼터 슬롯 공석 (0 / 1명)</strong> — 아래 아시아 쿼터 후보(일본 독립/2군, 대만 CPBL, 호주 ABL) 중 1명을 기존 외국인 3인 외에 별도로 영입할 수 있습니다.</div>`;

      const aqReplYear = (ctx && ctx.currentYear) || 2025;
      const aqReplUsed =
        userTeam.seasonForeignRepl && userTeam.seasonForeignRepl.year === aqReplYear
          ? userTeam.seasonForeignRepl.asianQuarter || 0
          : 0;
      const aqReplLeft = Math.max(0, 1 - aqReplUsed);

      aqBox.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px">
          <div>
            <h3 style="font-size:14.5px;margin:0;color:var(--est)">KBO 아시아 쿼터제 특별 영입 (구단당 1명 별도 보유 · 가성비 즉시전력)</h3>
            <div class="tiny tnum">기존 외국인 3인 외 별도 1명 등록 · 신규 상한 <strong>2.7억($20만)</strong> · 시즌 중 교체 잔여 <strong>${aqReplLeft}/1회</strong></div>
          </div>
        </div>
        ${curAqHtml}
        ${
          // [복잡도 2차-12·승인] 슬롯 보유 중엔 후보 카드 6장(버튼 12개 전부 disabled) 대신 1줄 안내 — 방출하면 자동 복귀
          currentAsianQ
            ? `<div class="tiny muted" style="margin-bottom:8px">아시아쿼터 보유 중 — 방출하면 후보가 다시 열립니다.</div>`
            : `<div class="scout-grid">
          ${aqCands
            .map(
              (c) => `
              <div class="scout-card">
                <div class="scout-card-head">
                  <span class="pos-code">${esc(c.pos)}</span>
                  <strong>${esc(c.name)}</strong>
                  <span class="muted">(${esc(c.leagueLabel)} · ${c.age}세 · ${esc(c.handedness)})</span>
                </div>
                <div class="scout-metrics tnum">
                  <span><span class="it it-est">추정</span> OVR <strong class="est-val">${esc(fmtRange(c.ovrRange))}</strong></span>
                  <span class="sep">·</span>
                  <span>영입 총액: <strong>${fmtMoney(c.expectedCost)}</strong></span>
                </div>
                <div class="tiny" style="margin:4px 0">${esc(c.statSummary)}</div>
                <div class="scout-actions">
                  <button type="button" class="btn-xs primary" data-sign-asian-quarter="${c.playerId}" ${currentAsianQ ? "disabled" : ""}>
                    ${currentAsianQ ? "아시아쿼터 보유중(방출 후 영입가능)" : "아시아 쿼터 즉시 영입"}
                  </button>
                  <button type="button" class="btn-xs ghost" data-player-modal="${c.playerId}" data-pool="npb">상세 스탯</button>
                </div>
              </div>
            `
            )
            .join("")}</div>`
        }
      `;
    }

    const flt = STATE.foreignPoolFilter || { role: "ALL", tier: "ALL", faOnly: false };
    const capLimit = GM.Offseason && typeof GM.Offseason.getForeignCapLimit === "function" ? GM.Offseason.getForeignCapLimit(userTeam, ctx) : 540000;
    const capUsed = GM.Offseason && typeof GM.Offseason.getForeignCapUsed === "function" ? GM.Offseason.getForeignCapUsed(userTeam) : 0;
    const capRemain = Math.max(0, capLimit - capUsed);

    const filterBarEl = $("foreignPoolFilterBar");
    if (filterBarEl) {
      filterBarEl.innerHTML = `
        <div class="weekly-summary-banner" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px">
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px">
            <label class="tiny">보직
              <select id="foreignFilterRole" class="num-input-xs" style="width:auto;margin-left:4px" aria-label="해외 후보 보직 필터">
                <option value="ALL" ${flt.role === "ALL" ? "selected" : ""}>전체</option>
                <option value="pitcher" ${flt.role === "pitcher" ? "selected" : ""}>투수</option>
                <option value="batter" ${flt.role === "batter" ? "selected" : ""}>타자</option>
              </select>
            </label>
            <label class="tiny">리그
              <select id="foreignFilterTier" class="num-input-xs" style="width:auto;margin-left:4px" aria-label="해외 후보 리그 필터">
                <option value="ALL" ${flt.tier === "ALL" ? "selected" : ""}>전체 리그</option>
                <option value="MLB_OPT" ${flt.tier === "MLB_OPT" ? "selected" : ""}>MLB 40인 경계</option>
                <option value="AAA" ${flt.tier === "AAA" ? "selected" : ""}>트리플A</option>
                <option value="NPB" ${flt.tier === "NPB" ? "selected" : ""}>NPB</option>
                <option value="CPBL_LATIN" ${flt.tier === "CPBL_LATIN" ? "selected" : ""}>대만·중남미</option>
                <option value="KBO_VET" ${flt.tier === "KBO_VET" ? "selected" : ""}>KBO 경력직</option>
              </select>
            </label>
            <label class="tiny" style="display:inline-flex;align-items:center;gap:4px;cursor:pointer">
              <input type="checkbox" id="foreignFilterFaOnly" ${flt.faOnly ? "checked" : ""}>
              <span>FA(바이아웃 0원)만</span>
            </label>
          </div>
          <div class="tiny tnum">
            외국인 3인 캡: <strong>${fmtMoney(capUsed)}</strong> / ${fmtMoney(capLimit)}
            <span class="sep">·</span>
            잔여 캡 <strong class="${capRemain < 50000 ? "text-bad" : "text-good"}">${fmtMoney(capRemain)}</strong>
          </div>
        </div>
      `;
    }

    const filterOpts = { leagueTier: flt.tier || "ALL", faOnly: Boolean(flt.faOnly) };
    const candList =
      flt.role === "pitcher"
        ? GM.Offseason.getRecommendedForeignCandidates(ctx, "pitcher", 14, filterOpts)
        : flt.role === "batter"
          ? GM.Offseason.getRecommendedForeignCandidates(ctx, "batter", 14, filterOpts)
          : [
              ...GM.Offseason.getRecommendedForeignCandidates(ctx, "pitcher", 7, filterOpts),
              ...GM.Offseason.getRecommendedForeignCandidates(ctx, "batter", 7, filterOpts)
            ];

    const poolBody = $("foreignPoolTableBody");
    if (poolBody) {
      poolBody.innerHTML = candList.length
        ? candList
            .map((c) => {
              const pObj = ctx.npbPool.find((x) => x.id === c.playerId);
              const view =
                GM.Offseason && typeof GM.Offseason.getForeignCandidateView === "function"
                  ? GM.Offseason.getForeignCandidateView(ctx, pObj || c.playerId)
                  : null;
              const negSt =
                GM.Offseason && typeof GM.Offseason.getForeignNegotiationState === "function"
                  ? GM.Offseason.getForeignNegotiationState(ctx, c.playerId)
                  : null;
              const statStr =
                c.metrics && c.type === "pitcher"
                  ? `ERA ${(c.metrics.era || 0).toFixed(2)} · ${c.metrics.w || 0}승 · ${c.metrics.k || 0}K`
                  : c.metrics
                    ? `타율 ${(c.metrics.avg || 0).toFixed(3)} · ${c.metrics.hr || 0}홈런 · OPS ${(c.metrics.ops || 0).toFixed(3)}`
                    : "스카우트 관찰 중";
              const stageTag = view
                ? `<span class="tiny" style="padding:1px 5px;border-radius:4px;background:var(--surface-subtle);color:${
                    view.scoutStage >= 2 ? "var(--good)" : view.scoutStage === 1 ? "var(--est)" : "var(--muted)"
                  }">${esc(view.scoutStageLabel)}</span>`
                : "";
              const tierTag = view
                ? `<span class="tiny" style="padding:1px 5px;border-radius:4px;background:rgba(56,189,248,0.16);color:var(--est)">${esc(view.leagueTierLabel)}</span>`
                : "";
              const scoutPct = pObj ? Number(pObj.scoutProgress) || 0 : 0;
              const medRisk =
                scoutPct >= 60 && pObj && GM.Offseason && typeof GM.Offseason.getForeignMedicalRisk === "function"
                  ? GM.Offseason.getForeignMedicalRisk(pObj)
                  : null;
              const medRiskBadge = medRisk
                ? `<span class="tiny" style="padding:1px 5px;border-radius:4px;background:var(--surface-subtle);color:${
                    medRisk.level === "HIGH" ? "var(--bad)" : medRisk.level === "MEDIUM" ? "var(--warn)" : "var(--good)"
                  };font-weight:700">메디컬 ${esc(medRisk.label)}</span>`
                : `<span class="tiny muted">메디컬 미확인</span>`;
              const fogSummary = view
                ? `<div class="tiny muted" style="margin-top:3px">적응: <strong>${esc(view.adaptTraitLabel)}</strong> · 내구: <strong>${esc(view.durabilityDisplay)}</strong> · 성향: ${esc(view.agentStyleDisplay)} · ${medRiskBadge}${
                    view.competingKnown && view.competingClub ? ` · <span class="text-bad">경쟁: ${esc(view.competingClub)}</span>` : ""
                  }</div>`
                : `<div class="tiny muted" style="margin-top:3px">${medRiskBadge}</div>`;
              const buyoutHtml = view
                ? view.buyoutKnown
                  ? `<div class="tiny muted">${esc(view.contractStatusLabel)}${
                      view.expectedBuyout > 0 ? ` · 바이아웃 ${fmtMoney(view.expectedBuyout)}` : " · 바이아웃 0원"
                    }</div>`
                  : `<div class="tiny muted">바이아웃: <strong>???</strong> (현장 조사로 확인)</div>`
                : "";
              const negBadge =
                negSt && negSt.status === "MEDICAL_HOLD"
                  ? `<span class="tiny" style="color:var(--warn);font-weight:700">메디컬 보류</span>`
                  : negSt && negSt.status === "COUNTER"
                    ? `<span class="tiny" style="color:var(--warn)">협상 ${negSt.round}/${negSt.maxRounds}R</span>`
                    : negSt && negSt.status === "WALKOUT"
                      ? `<span class="tiny text-bad">결렬(~${esc(negSt.cooldownUntil || "")})</span>`
                      : "";

              return `
                <tr>
                  <td><span class="pos-code pos-${c.type}">${esc(c.pos)}</span></td>
                  <td>
                    <div><strong>${esc(c.name)}</strong> ${tierTag} ${stageTag}</div>
                    <div class="tiny muted">${esc(c.origin)}/${esc(c.nationality)} · ${pObj ? esc(fmtHand(pObj)) : ""}</div>
                  </td>
                  <td class="tnum">${c.age}세</td>
                  <td class="tnum font-bold est-val">${esc(fmtRange(c.ovrRange))}</td>
                  <td class="tnum"><div>${statStr}</div>${fogSummary}</td>
                  <td class="tnum"><div>${fmtMoney(c.expectedSalary)}</div>${buyoutHtml}</td>
                  <td>
                    <div style="display:flex;flex-direction:column;gap:4px;min-width:230px">
                      <div style="display:flex;gap:4px;flex-wrap:wrap">
                        ${(() => {
                          const req = ctx.foreignScoutRequests && ctx.foreignScoutRequests[c.playerId];
                          if (req) {
                            const left = Math.max(0, Math.round((Date.parse(req.dueDate) - Date.parse(ctx.currentDate)) / 86400000));
                            return `<button type="button" class="btn-xs ghost" disabled title="파견 ${esc(req.requestedDate)} · 보고 예정 ${esc(req.dueDate)}">${req.kind === "PRECISE" ? "현장 조사" : "정밀 실사"} 진행 중 (D-${left})</button>`;
                          }
                          return `<button type="button" class="btn-xs ${pObj && Number(pObj.scoutProgress) >= GM.SCOUT_EXACT_PCT ? "ghost" : "primary"}" data-npb-scout="${c.playerId}" title="현장 리포트(3일) — 바이아웃·내구성 공개 + 조사도 +25%p">현장 조사 ${pObj ? `${Math.round(Number(pObj.scoutProgress) || 0)}%` : ""}</button>
                            <button type="button" class="btn-xs ghost" data-npb-scout-request="${c.playerId}" title="정밀 실사(1주) — 적응 성향·에이전트·경쟁구단 공개 + 조사도 +30%p">정밀 실사(1주)</button>`;
                        })()}
                      </div>
                      <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap">
                        <button type="button" class="btn-xs primary" data-foreign-neg-open="${c.playerId}">멀티라운드 협상</button>
                        ${(() => {
                          const isTargeted = Boolean(STATE.userForeignSignIds && STATE.userForeignSignIds.has(c.playerId));
                          return `<button type="button" class="btn-xs ${isTargeted ? "primary" : "ghost"}" data-toggle-foreign-sign="${c.playerId}" title="오프시즌 일괄 처리(외국인 계약 확정)에 포함">${isTargeted ? "★ 타겟 지정됨" : "☆ 타겟"}</button>`;
                        })()}
                        ${negBadge}
                      </div>
                    </div>
                  </td>
                </tr>
              `;
            })
            .join("")
        : `<tr><td colspan="7" class="muted" style="text-align:center;padding:16px">필터 조건에 맞는 해외 후보가 없습니다.</td></tr>`;
    }

    // 멀티라운드 협상 모달 렌더링
    const modalSlot = $("foreignNegModalSlot");
    if (modalSlot) {
      const pid = STATE.foreignNegModalPlayerId;
      const candObj = pid ? ctx.npbPool.find((x) => x.id === pid) : null;
      if (!pid || !candObj) {
        modalSlot.innerHTML = "";
      } else {
        const view = GM.Offseason.getForeignCandidateView(ctx, candObj);
        const neg = GM.Offseason.getForeignNegotiationState(ctx, pid);
        const askSal = neg ? neg.askSalary : view.expectedSalary;
        const askInc = neg ? neg.askIncentive : Math.round((askSal * 0.1) / 100) * 100;
        const askBuy = neg ? neg.askBuyout : view.expectedBuyout || 0;
        const histHtml =
          neg && neg.history && neg.history.length
            ? neg.history
                .map(
                  (h) =>
                    `<div class="tiny" style="padding:5px 8px;border-left:3px solid ${
                      h.response === "SIGNED" ? "var(--good)" : h.response === "WALKOUT" ? "var(--bad)" : "var(--warn)"
                    };background:var(--surface-subtle);margin-bottom:4px"><strong>${h.round}R</strong> · ${esc(h.note)}</div>`
                )
                .join("")
            : `<div class="tiny muted">아직 제안 기록이 없습니다. 연봉·인센티브·바이아웃을 설정해 1라운드 오퍼를 보내세요.</div>`;

        const isMedHold = Boolean(neg && neg.status === "MEDICAL_HOLD" && neg.pendingDeal);
        const medFindingText = (neg && neg.medicalResult && neg.medicalResult.finding) || "경미한 메디컬 소견이 발견되었습니다.";
        const medHoldCardHtml = isMedHold
          ? `
            <div class="foreign-med-card">
              <div style="font-weight:700;color:var(--warn);margin-bottom:4px">메디컬 테스트 경미 소견 — 조건부 영입 결정 필요</div>
              <div class="tiny" style="margin-bottom:6px">${esc(medFindingText)}</div>
              <div class="tiny tnum" style="margin-bottom:8px">
                기존 연봉 <strong>${fmtMoney(neg.pendingDeal.salary)}</strong> →
                -15% 할인 연봉 <strong class="text-good">${fmtMoney(neg.pendingDeal.discountedSalary)}</strong>
                ${neg.pendingDeal.incentive > 0 ? ` · 인센티브 ${fmtMoney(neg.pendingDeal.incentive)}` : ""}
                ${neg.pendingDeal.buyout > 0 ? ` · 바이아웃 ${fmtMoney(neg.pendingDeal.buyout)}` : ""}
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                <button type="button" class="btn-xs primary" data-foreign-medical-decision="ACCEPT_DISCOUNT" data-player-id="${esc(pid)}">연봉 -15% 조건부 영입</button>
                <button type="button" class="btn-xs ghost text-bad" data-foreign-medical-decision="CANCEL" data-player-id="${esc(pid)}">계약 철회 (위약금 0)</button>
              </div>
            </div>
          `
          : "";
        const offerFormHtml = isMedHold
          ? ""
          : `
              <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-bottom:10px">
                <label class="tiny">보장 연봉 (억)
                  <input type="number" id="fNegSalary" class="num-input tnum" step="0.5" min="3" value="${toEokNum(askSal)}" style="width:100%;margin-top:3px">
                </label>
                <label class="tiny">인센티브 (억, 최대 30%)
                  <input type="number" id="fNegIncentive" class="num-input tnum" step="0.2" min="0" value="${toEokNum(askInc)}" style="width:100%;margin-top:3px">
                </label>
                <label class="tiny">바이아웃 (억)
                  <input type="number" id="fNegBuyout" class="num-input tnum" step="0.2" min="0" value="${toEokNum(askBuy)}" ${askBuy === 0 ? "readonly" : ""} style="width:100%;margin-top:3px">
                </label>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">
                <button type="button" class="btn-xs ghost" data-foreign-neg-preset="match">요구액 맞추기</button>
                <button type="button" class="btn-xs ghost" data-foreign-neg-preset="incentive">연봉↓ 인센티브↑</button>
                <button type="button" class="btn-xs primary" data-foreign-neg-submit="${esc(pid)}" style="margin-left:auto">오퍼 제출</button>
              </div>
          `;

        modalSlot.innerHTML = `
          <div id="foreignNegBackdrop" style="position:fixed;inset:0;background:rgba(2,6,23,0.78);z-index:1200;display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box" role="dialog" aria-modal="true" aria-label="신규 외국인 멀티라운드 협상">
            <div style="background:var(--surface);color:var(--text-main);border:1px solid var(--accent);border-radius:12px;max-width:560px;width:100%;padding:18px;box-sizing:border-box;box-shadow:0 20px 50px rgba(0,0,0,0.55)">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px">
                <div>
                  <span class="pos-code pos-${candObj.type}">${esc(candObj.pos)}</span>
                  <strong style="font-size:16px">${esc(candObj.name)}</strong>
                  <span class="tiny muted">(${esc(view.leagueTierLabel)} · ${candObj.age}세 · 추정 OVR ${esc(view.ovrRange)})</span>
                </div>
                <button type="button" class="btn-xs ghost" data-foreign-neg-close="1" aria-label="협상창 닫기">✕</button>
              </div>
              <div class="tiny tnum" style="padding:8px 10px;background:var(--surface-subtle);border-radius:8px;margin-bottom:10px">
                <div>계약 상태: <strong>${esc(view.contractStatusLabel)}</strong> · 적응: <strong>${esc(view.adaptTraitLabel)}</strong> · 내구: <strong>${esc(view.durabilityDisplay)}</strong> · 성향: <strong>${esc(view.agentStyleDisplay)}</strong></div>
                <div style="margin-top:4px">에이전트 요구: 연봉 <strong>${fmtMoney(askSal)}</strong> · 인센티브 <strong>${fmtMoney(askInc)}</strong> · 바이아웃 <strong>${fmtMoney(askBuy)}</strong></div>
                <div id="fNegCapStatus" style="margin-top:4px">잔여 외국인 캡: <strong class="${capRemain < askSal + askInc + askBuy ? "text-bad" : "text-good"}">${fmtMoney(capRemain)}</strong> · 제안 총액: <strong class="${capRemain < askSal + askInc + askBuy ? "text-bad" : ""}">${fmtMoney(askSal + askInc + askBuy)}</strong> · 여유 예산: <strong>${fmtMoney(userTeam.getAvailableBudget())}</strong> · 진행: <strong>${neg ? `${neg.round}/${neg.maxRounds}R` : "0/3R"}</strong></div>
              </div>
              ${medHoldCardHtml}
              ${offerFormHtml}
              <div style="max-height:140px;overflow-y:auto">${histHtml}</div>
            </div>
          </div>
        `;
        const fBackdrop = $("foreignNegBackdrop");
        if (fBackdrop) {
          const updateCapPreview = () => {
            const st = $("fNegCapStatus");
            const sEl = $("fNegSalary"), iEl = $("fNegIncentive"), bEl = $("fNegBuyout");
            if (!st || !sEl) return;
            const total = Math.round(((Number(sEl.value) || 0) + (Number(iEl && iEl.value) || 0) + (Number(bEl && bEl.value) || 0)) * 10000);
            const over = total > capRemain;
            st.innerHTML = `잔여 외국인 캡: <strong class="${over ? "text-bad" : "text-good"}">${fmtMoney(capRemain)}</strong> · 제안 총액: <strong class="${over ? "text-bad" : ""}">${fmtMoney(total)}</strong>${over ? ` <span class="text-bad">(캡 초과)</span>` : ""} · 여유 예산: <strong>${fmtMoney(userTeam.getAvailableBudget())}</strong> · 진행: <strong>${neg ? `${neg.round}/${neg.maxRounds}R` : "0/3R"}</strong>`;
          };
          ["fNegSalary", "fNegIncentive", "fNegBuyout"].forEach((id) => {
            const el = $(id);
            if (el) el.addEventListener("input", updateCapPreview);
          });
          fBackdrop.addEventListener("keydown", (ev) => {
            if (ev.key === "Escape") {
              ev.preventDefault();
              const closeBtn = fBackdrop.querySelector("[data-foreign-neg-close]");
              if (closeBtn) closeBtn.click();
              return;
            }
            if (ev.key !== "Tab") return;
            const focusables = Array.from(
              fBackdrop.querySelectorAll('button:not([disabled]), input:not([disabled]):not([readonly]), select:not([disabled]), [tabindex]:not([tabindex="-1"])')
            ).filter((el) => el.offsetParent !== null);
            if (!focusables.length) return;
            const first = focusables[0], last = focusables[focusables.length - 1];
            if (ev.shiftKey && (document.activeElement === first || !fBackdrop.contains(document.activeElement))) {
              ev.preventDefault();
              last.focus();
            } else if (!ev.shiftKey && (document.activeElement === last || !fBackdrop.contains(document.activeElement))) {
              ev.preventDefault();
              first.focus();
            }
          });
          const initFocus = $("fNegSalary") || fBackdrop.querySelector("[data-foreign-neg-close]");
          if (initFocus && typeof initFocus.focus === "function") initFocus.focus({ preventScroll: true });
        }
      }
    }
  }

  function renderTradeSubPanel() {
    const STATE = B().STATE;
    const ctx = STATE.ctx;
    if (!ctx || !GM.Setup) return;
    const userTeam = ctx.getUserTeam();
    const otherTeams = ctx.kboTeams.filter((t) => t.id !== userTeam.id);

    if (!STATE.tradePartnerTeamId || STATE.tradePartnerTeamId === userTeam.id) {
      STATE.tradePartnerTeamId = otherTeams[0] ? otherTeams[0].id : "SAM";
    }
    const partnerTeam = ctx.getTeam(STATE.tradePartnerTeamId) || otherTeams[0];

    // 1) KBO 트레이드 마감 시한(7월 31일) 상태 배너 — §구 트랙 A-2: 시장 동향 한 줄(PSI·데드라인 열기) 포함
    const dlInfo = GM.Setup.checkKBOTradeDeadline(ctx);
    const mktText = GM.Economy && typeof GM.Economy.marketStatusText === "function" ? GM.Economy.marketStatusText(ctx) : null;
    // [복잡도 2차-3·승인] 마감 스탠스 딜(④)은 단장실 심화 패널(접힘)에서 체결 — 대기 딜이 있으면 협상실 배너에 딥링크 1줄(b안).
    const mgrModForBanner = GM.ManagerConflict || GM.RealisticGM || GM.Extensions;
    const rgmForBanner =
      mgrModForBanner && typeof mgrModForBanner.ensureRealisticGMState === "function" ? mgrModForBanner.ensureRealisticGMState(userTeam) : userTeam.realisticGMState;
    // [수정·감사5] 당해 연도만 카운트 — 익년 1월에 지난 시즌 제안이 "딜 N건" 배너로 남던 허수 제거(엔진 체결은 이미 연도 차단)
    const pendingDeadlineDeals = (GM.RealisticGM || GM.Extensions).getCurrentDeadlineProposals(ctx, rgmForBanner).length;
    const dlBanner = $("tradeDeadlineBanner");
    if (dlBanner) {
      const aigmMod = GM.AIGM;
      const tdlStatus = aigmMod && typeof aigmMod.getTDLStatus === "function" ? aigmMod.getTDLStatus(ctx) : null;
      const tdlState = aigmMod && typeof aigmMod.ensureTDLState === "function" ? aigmMod.ensureTDLState(ctx) : null;
      const bigDeals = (tdlState && Array.isArray(tdlState.bigDeals)) ? tdlState.bigDeals : [];
      const hasSummary = Boolean(tdlState && tdlState.summaryReport);
      let tickerHtml = "";
      if ((tdlStatus && tdlStatus.active) || bigDeals.length > 0) {
        const itemsHtml = bigDeals.length
          ? bigDeals.slice(-3).reverse().map((d) =>
              `<div class="tdl-ticker-item"><span class="tdl-phase-pill">빅딜</span> <strong>${esc(d.headline || `${d.toTeamName}, ${d.starName} 영입`)}</strong> <span class="tiny muted">(${esc(d.date)} · 반대급부: ${esc(d.returnSummary || "-")})</span></div>`
            ).join("")
          : `<div class="tdl-ticker-item"><span class="tdl-phase-pill">${esc(tdlStatus ? tdlStatus.label : "TDL")}</span> <span class="tiny muted">트레이드 마감 러시 진행 중 — 구단 간 대형 트레이드 협상이 활발해지고 있습니다.</span></div>`;
        tickerHtml = `<div class="tdl-ticker" aria-label="트레이드 마감 속보">${itemsHtml}</div>`;
      }
      // [단순화] 한 줄 요약 — 기간 상태 · 현재/마감일 · 시장 동향 (긴 안내문은 패널 헤더와 중복이라 제거)
      dlBanner.innerHTML = `
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;width:100%">
          <strong class="${dlInfo.allowed ? "text-good" : "text-bad"}">${esc(dlInfo.label)}</strong>
          ${dlInfo.allowed ? `<span class="tiny tnum">현재 ${esc(GM.Setup.formatKoreanDate(ctx.currentDate))} · 마감 ${esc(dlInfo.deadlineDateStr)}</span>` : `<span class="tiny">${esc(dlInfo.reason)}</span>`}
          ${mktText ? `<span class="tiny tnum muted">시장 동향 · ${esc(mktText)}</span>` : ""}
          ${
            pendingDeadlineDeals > 0
              ? `<button type="button" class="btn-xs ghost" data-goto-tab="pennant" data-goto-sub="home" title="단장실 홈 › 프런트 심화 운영(접힘)의 ④ 마감일 스탠스에서 체결합니다">마감 스탠스 딜 ${pendingDeadlineDeals}건 — 단장실에서 체결 →</button>`
              : ""
          }
          ${
            hasSummary
              ? `<button type="button" class="btn-xs ghost" data-open-tdl-summary="1">7/31 마감 결산 보기</button>`
              : ""
          }
        </div>
        ${tickerHtml}
      `;
    }

    // 2) 패키지 실시간 가치 평가
    const evalRes = GM.Setup.evaluateTradePackage(ctx, {
      partnerTeamId: partnerTeam.id,
      myPlayerIds: STATE.tradeMyPlayerIds,
      targetPlayerIds: STATE.tradeTargetPlayerIds,
      myPickRounds: STATE.tradeMyPickRounds,
      myPickYears: STATE.tradeMyPickYears,
      targetPickRounds: STATE.tradeTargetPickRounds,
      targetPickYears: STATE.tradeTargetPickYears,
      cashToPartner: STATE.tradeCashToPartner,
      cashFromPartner: STATE.tradeCashFromPartner
    });

    // [복잡도 1차] 판정 박스 축약용 — 카드가 하나라도 선택됐는가(미선택 시 안내문을 숨긴다)
    const hasAnyTradeCard =
      STATE.tradeMyPlayerIds.length > 0 ||
      STATE.tradeTargetPlayerIds.length > 0 ||
      STATE.tradeMyPickRounds.length > 0 ||
      STATE.tradeTargetPickRounds.length > 0 ||
      Number(STATE.tradeCashToPartner) !== 0 ||
      Number(STATE.tradeCashFromPartner) !== 0;

    const counterRes =
      !evalRes.isAcceptable && hasAnyTradeCard && GM.Setup && typeof GM.Setup.buildTradeCounterOffers === "function"
        ? GM.Setup.buildTradeCounterOffers(ctx, {
            targetTeamId: partnerTeam.id,
            myPlayerIds: STATE.tradeMyPlayerIds,
            targetPlayerIds: STATE.tradeTargetPlayerIds,
            myPickRounds: STATE.tradeMyPickRounds,
            myPickYears: STATE.tradeMyPickYears,
            targetPickRounds: STATE.tradeTargetPickRounds,
            targetPickYears: STATE.tradeTargetPickYears,
            cashToPartner: STATE.tradeCashToPartner,
            cashFromPartner: STATE.tradeCashFromPartner
          })
        : { offers: [] };
    STATE.tradeCounterOffers = Array.isArray(counterRes.offers) ? counterRes.offers : [];

    const isForeignTrack = STATE.tradeNationalityMode === "FOREIGN";
    const filterByNatTrack = (p) => {
      const isFor = Boolean(p && ((p.nationality && p.nationality !== "KOR") || p.isAsianQuarter));
      return isForeignTrack ? isFor : !isFor;
    };

    const allMyRoster = [...userTeam.roster1G, ...userTeam.roster2G].sort((a, b) => b.getTrueOvr() - a.getTrueOvr());
    const allPartnerRoster = [...partnerTeam.roster1G, ...partnerTeam.roster2G].sort((a, b) => b.getTrueOvr() - a.getTrueOvr());

    const myRoster = allMyRoster.filter(filterByNatTrack);
    const partnerRoster = allPartnerRoster.filter(filterByNatTrack);

    // [요청] 포지션 필터 (포수/내야/외야/투수) — 선택은 유지하고 보기만 좁힌다.
    const TRADE_POS_FILTERS = [["ALL", "전체"], ["C", "포수"], ["IF", "내야"], ["OF", "외야"], ["P", "투수"]];
    const tradePosGroup = (p) => {
      if (p.type === "pitcher") return "P";
      return { C: "C", "1B": "IF", "2B": "IF", "3B": "IF", SS: "IF", DH: "IF", LF: "OF", CF: "OF", RF: "OF" }[p.pos] || "IF";
    };
    // [복잡도 2차-11·승인] 포지션 필터 버튼 5개 → 목록별 셀렉트 1개(상시 버튼 10→2) — 값 매핑·체크 선택 유지 동작 불변(FA 필터 이관과 같은 패턴)
    const tradePosRow = (cur, attr) =>
      `<select class="gm-select" style="font-size:13px;margin-bottom:6px" ${attr} aria-label="포지션 필터">${TRADE_POS_FILTERS.map(
        ([k, label]) => `<option value="${k}" ${cur === k ? "selected" : ""}>${label}</option>`
      ).join("")}</select>`;
    const myRosterView = myRoster.filter((p) => STATE.tradeMyPosFilter === "ALL" || tradePosGroup(p) === STATE.tradeMyPosFilter);
    const partnerRosterView = partnerRoster.filter((p) => STATE.tradeTargetPosFilter === "ALL" || tradePosGroup(p) === STATE.tradeTargetPosFilter);

    const renderPlayerSelectRows = (players, selectedIds, attrName) =>
      players
        .map((p) => {
          const checked = selectedIds.includes(p.id);
          const lockedNTC = Boolean(GM.Setup && typeof GM.Setup.hasNoTradeClause === "function" && GM.Setup.hasNoTradeClause(p));
          // [복잡도 1차] 국적 태그는 '아시아쿼터'만 — 기본 트랙(내국인끼리)의 전 행 `내국인(KOR)` 반복(≤64개)을 제거.
          //  일반 외국인은 트랙 버튼·규정 줄이 담당(외국인 트랙 진입 자체가 국적 필터).
          const natTag = p.isAsianQuarter
            ? `<span class="inline-tag" style="background:var(--warn-soft);color:var(--warn)">아시아쿼터(${esc(p.nationality)})</span>`
            : "";
          const ntcTag = lockedNTC
            ? `<span class="inline-tag" style="background:var(--bad-soft,var(--warn-soft));color:var(--bad)">🔒 노트레이드</span>`
            : "";
          return `
            <label class="trade-pick-row" style="display:flex;align-items:center;justify-content:space-between;padding:5px 8px;border-bottom:1px solid var(--surface-subtle);cursor:${lockedNTC ? "not-allowed" : "pointer"};opacity:${lockedNTC ? "0.55" : "1"};background:${checked ? "var(--accent-soft)" : "transparent"}">
              <span>
                <input type="checkbox" ${attrName}="${esc(p.id)}" ${checked ? "checked" : ""} ${lockedNTC ? "disabled" : ""}>
                <span class="pos-code pos-${p.type}">${esc(p.pos)}</span>
                <strong>${esc(p.name)}</strong>
                ${natTag}${ntcTag}
                <span class="tiny muted">(${p.age}세 · ${esc(fmtHand(p))})</span>
              </span>
              <span class="tnum tiny">
                <strong>OVR ${p.getTrueOvr()}</strong> · WAR ${p.getWar().toFixed(1)} · ${fmtMoney(p.salary)}
              </span>
            </label>
          `;
        })
        .join("");

    const renderPickCheckboxes = (teamId, selectedRounds, attrName, yearsMap, offerYear) =>
      [1, 2, 3, 4, 5]
        .map((r) => {
          // [수정·감사6] 미체크 라운드도 선택 중 제공 연도(offerYear)로 판정 — currentYear 고정이면
          //  2027 제공 선택 시 '양도됨' 표시가 당해 연도 기준으로 어긋났다.
          const pickYear = Number((yearsMap || {})[r] || offerYear || ctx.currentYear);
          // [수정·감사5] 엔진(pickOwnedBy)과 동일한 현소유 기준 — 고유권이 양도됐어도 같은 (연도·라운드) 양수분을
          //  보유 중이면 양도 가능. (기존: 원소속 기록만 검사해 B7 이 허용한 재양도를 UI 가 '양도됨'으로 계속 차단)
          const pickRecs = (ctx.tradedPicks || []).filter((tp) => Number(tp.year) === pickYear && Number(tp.round) === r);
          const ownRec = pickRecs.find((tp) => tp.originalTeamId === teamId);
          const alreadyTraded = Boolean(ownRec && ownRec.currentOwnerTeamId !== teamId && !pickRecs.some((tp) => tp.currentOwnerTeamId === teamId));
          const checked = selectedRounds.includes(r);
          const yearTag = pickYear !== Number(ctx.currentYear) ? ` (${pickYear}년)` : "";
          return `
            <label class="btn-xs ${checked ? "primary" : "ghost"}" style="cursor:${alreadyTraded ? "not-allowed" : "pointer"};opacity:${alreadyTraded ? "0.4" : "1"}">
              <input type="checkbox" ${attrName}="${r}" ${checked ? "checked" : ""} ${alreadyTraded ? "disabled" : ""} style="margin-right:4px">
              ${r}R${yearTag} ${alreadyTraded ? "(양도됨)" : ""}
            </label>
          `;
        })
        .join(" ");

    const boxEl = $("tradeNegotiationTableBox");
    if (boxEl) {
      const mySelectedNames = STATE.tradeMyPlayerIds
        .map((id) => myRoster.find((p) => p.id === id))
        .filter(Boolean)
        .map((p) => `${p.name}(${p.pos}, OVR ${p.getTrueOvr()})`);
      const targetSelectedNames = STATE.tradeTargetPlayerIds
        .map((id) => partnerRoster.find((p) => p.id === id))
        .filter(Boolean)
        .map((p) => `${p.name}(${p.pos}, OVR ${p.getTrueOvr()})`);

      const myPkgSummary =
        [
          ...mySelectedNames,
          ...STATE.tradeMyPickRounds.map((r) => `${STATE.tradeMyPickYears[r] && STATE.tradeMyPickYears[r] !== ctx.currentYear ? `${STATE.tradeMyPickYears[r]}년 ` : ""}${r}R 지명권`),
          STATE.tradeCashToPartner > 0 ? `현금 ${fmtMoney(STATE.tradeCashToPartner)}` : ""
        ]
          .filter(Boolean)
          .join(" + ") || "선택된 카드 없음";

      const targetPkgSummary =
        [
          ...targetSelectedNames,
          ...STATE.tradeTargetPickRounds.map((r) => `${STATE.tradeTargetPickYears[r] && STATE.tradeTargetPickYears[r] !== ctx.currentYear ? `${STATE.tradeTargetPickYears[r]}년 ` : ""}${r}R 지명권`),
          STATE.tradeCashFromPartner > 0 ? `현금 ${fmtMoney(STATE.tradeCashFromPartner)}` : ""
        ]
          .filter(Boolean)
          .join(" + ") || "선택된 카드 없음";

      const mgrConflictMod = GM.ManagerConflict || GM.RealisticGM || GM.Extensions;
      const mgrState =
        mgrConflictMod && typeof mgrConflictMod.ensureManagerConflictState === "function"
          ? mgrConflictMod.ensureManagerConflictState(userTeam)
          : null;
      // [수정·감사5] 당해 연도 PENDING 만 — 익년에 지난해 만료 문서가 '요청 도착'으로 남던 표시 허수 제거(엔진 조회도 연도 필터)
      const pendingDirectives = mgrState
        ? (mgrState.activeTradeDirectives || []).filter((d) => d.status === "PENDING" && String(d.id || "").indexOf(`DIRECTIVE_${ctx.currentYear || 2025}_`) === 0)
        : [];
      const activeDirective = pendingDirectives[0] || null;

      // [복잡도·감사6] 죽은 자리표시자 분기(if(false)/else) 제거 — 카드 빌더가 항상 렌더된다(런타임 도달 불가 분기)
      {
        boxEl.innerHTML = `
        <!-- [복잡도 2차-2·승인] 감독 트레이드 요청 — 대기 문서가 있을 때만 표시(빈 박스 숨김, ac786f5 원칙 연장).
             [복잡도 2차-15·승인] 실행(이행/기각)은 문서 전문·타임라인이 있는 감독 탭 › 외압·파국 면 1곳으로 단일화 — 협상실은 상태 1줄 + 딥링크. -->
        ${
          activeDirective
            ? `<div class="report-box" style="margin-bottom:10px;border-left:4px solid var(--warn);display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px">
          <span class="tiny" style="font-size:13.5px">
            <strong>감독 트레이드 요청 도착</strong> — ${esc(activeDirective.docNumber)} ${esc(activeDirective.title)} · 현 감독 <strong>${esc(mgrState ? mgrState.managerName : "감독")}</strong> (신임도 ${mgrState ? mgrState.managerTrust : 65})
          </span>
          <button type="button" class="btn-xs primary" data-goto-tab="manager" data-goto-sub="tower">외압·파국 면에서 이행/기각 →</button>
        </div>`
            : ""
        }

        <!-- [단순화] 상대 구단 & 국가 트랙 — 드롭다운 단일화(구단 버튼 벽 제거) + 규정 한 줄 -->
        <div class="weekly-summary-banner" style="margin-bottom:10px;display:flex;flex-wrap:wrap;align-items:center;gap:8px">
          <strong style="font-size:14px">상대 구단</strong>
          <select id="tradePartnerSelect" class="gm-select" aria-label="트레이드 상대 구단 선택">
            ${otherTeams
              .map(
                (t) =>
                  `<option value="${esc(t.id)}" ${t.id === partnerTeam.id ? "selected" : ""}>${esc(t.name)} (예산 ${fmtMoney(t.budget)})</option>`
              )
              .join("")}
          </select>
          <button type="button" class="btn-xs ${!isForeignTrack ? "primary" : "ghost"}" data-trade-nat-mode="DOMESTIC" title="내국인은 내국인끼리만 교환할 수 있습니다">
            내국인끼리 (${allMyRoster.filter((p) => p.nationality === "KOR" && !p.isAsianQuarter).length} ↔ ${allPartnerRoster.filter((p) => p.nationality === "KOR" && !p.isAsianQuarter).length})
          </button>
          <button type="button" class="btn-xs ${isForeignTrack ? "primary" : "ghost"}" data-trade-nat-mode="FOREIGN" title="외국인(아시아쿼터 포함)은 외국인끼리만 교환할 수 있습니다">
            외국인끼리 (${allMyRoster.filter((p) => (p.nationality && p.nationality !== "KOR") || p.isAsianQuarter).length} ↔ ${allPartnerRoster.filter((p) => (p.nationality && p.nationality !== "KOR") || p.isAsianQuarter).length})
          </button>
          <button type="button" class="btn-xs ghost" id="btnResetTradeCards">초기화</button>
          <span class="tiny muted" style="width:100%">규정 — 내국인↔내국인 · 외국인↔외국인(동수) 교환 · 상대 취약 포지션: <strong class="text-good">${evalRes.partnerNeeds ? evalRes.partnerNeeds.join(", ") : "-"}</strong></span>
        </div>

        <!-- [요청 5 해결] 내가 구성한 트레이드 카드 실시간 요약 및 직접 제안 실행 바 -->
        <div class="report-box" style="margin-bottom:14px;border-left:4px solid ${evalRes.isAcceptable ? "var(--good)" : "var(--warn)"}">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px">
            <div>
              <div style="font-size:14.5px">
                <strong>[내가 구성한 직접 트레이드 제안서]</strong>
                <span class="sep">·</span>
                <span>우리 제시: <strong class="text-good">${esc(myPkgSummary)}</strong></span>
                <span style="margin:0 6px">⇄</span>
                <span>상대 요구(${esc(partnerTeam.name)}): <strong style="color:var(--est)">${esc(targetPkgSummary)}</strong></span>
              </div>
              <div class="tnum tiny" style="margin-top:4px">
                <strong>[AI 단장 판정: ${esc(evalRes.reactionLabel || "카드 선택 대기")}]</strong>
                <span class="sep">·</span>
                밸런스 격차: <strong class="${(evalRes.diff || 0) >= -10000 ? "text-good" : "text-bad"}">${(evalRes.diff || 0) > 0 ? "+" : ""}${fmtMoney(evalRes.diff || 0)}</strong>
                <!-- [복잡도 1차] 가치 2숫자는 파생 중복(격차 = 우리 − 상대) — 툴팁 보조로 강등(은닉 아님) -->
                <span class="muted" style="margin-left:4px" title="우리 제시 가치 ${fmtMoney(evalRes.myTotalValue || 0)} vs 상대 요구 가치 ${fmtMoney(evalRes.targetTotalValue || 0)}">가치 상세 ⓘ</span>
                ${!evalRes.isAcceptable && evalRes.aiComment && hasAnyTradeCard ? `<br/><span class="muted">${esc(evalRes.aiComment)}</span>` : ""}
              </div>
              ${
                STATE.tradeCounterOffers.length
                  ? `<div style="margin-top:8px;display:flex;flex-wrap:wrap;align-items:center;gap:6px">
                      <span class="tiny" style="font-weight:700;color:var(--warn)">AI 역제안</span>
                      ${STATE.tradeCounterOffers
                        .map(
                          (o, i) =>
                            `<button type="button" class="btn-xs ghost" data-trade-counter="${i}" title="적용 시 예상 격차 ${fmtMoney((o.projected && o.projected.diff) || 0)}">${esc(o.label)} 적용</button>`
                        )
                        .join("")}
                    </div>`
                  : counterRes.hint
                  ? `<div class="tiny muted" style="margin-top:6px">AI 역제안 불가: ${esc(counterRes.hint)}</div>`
                  : ""
              }
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <button type="button" class="btn-sm ghost" data-action-auto-balance="1">AI 조건 자동 조율</button>
              <button type="button" class="btn-sm primary" data-action-propose-trade="1" ${!dlInfo.allowed ? "disabled" : ""}>
                ${esc(partnerTeam.name)}에 직접 트레이드 제안하기
              </button>
            </div>
          </div>
        </div>

        <div class="grid-2col">
          <!-- 좌측: 우리 구단 제시 카드 — [단순화] 지명권·현금은 접힌 고급 옵션 -->
          <div class="panel" style="margin-bottom:0">
            <h3 style="font-size:15px;margin:0 0 6px">보낼 선수 — ${esc(userTeam.name)}</h3>
            <div class="tiny muted" style="margin-bottom:6px">체크 최대 3명 (현재 ${STATE.tradeMyPlayerIds.length}명)</div>
            ${tradePosRow(STATE.tradeMyPosFilter, "data-trade-my-pos")}
            <div style="max-height:220px;overflow-y:auto;border:1px solid var(--surface-subtle);border-radius:8px;margin-bottom:6px">
              ${renderPlayerSelectRows(myRosterView, STATE.tradeMyPlayerIds, "data-trade-my-player")}
            </div>

            <details class="front-deep">
              <summary>지명권 · 현금 추가 (선택)${STATE.tradeMyPickRounds.length || STATE.tradeCashToPartner > 0 ? ` <span class="tiny text-good">· 반영됨</span>` : ""}</summary>
              <div class="tiny muted" style="margin:8px 0 4px">신인 드래프트 지명권 양도 (최대 3년 이내) — 연도:${[0, 1, 2]
                .map(
                  (d) =>
                    `<button type="button" class="btn-xs ${Number(STATE.tradeMyPickOfferYear || ctx.currentYear) === ctx.currentYear + d ? "primary" : "ghost"}" data-trade-my-pick-year="${ctx.currentYear + d}">${ctx.currentYear + d}</button>`
                )
                .join("")}</div>
              <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px">
                ${renderPickCheckboxes(userTeam.id, STATE.tradeMyPickRounds, "data-trade-my-pick", STATE.tradeMyPickYears, STATE.tradeMyPickOfferYear)}
              </div>
              <div class="tiny muted" style="margin-bottom:4px">현금 지급 (보유 예산: ${fmtMoney(userTeam.budget)})</div>
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                <input type="number" id="tradeCashOfferInput" aria-label="상대에게 보낼 현금(억)" class="num-input tnum" step="0.5" min="0" max="30" value="${toEokNum(STATE.tradeCashToPartner)}"> 억
                <button type="button" class="btn-xs ghost" data-trade-quick-cash="20000">+2억</button>
                <button type="button" class="btn-xs ghost" data-trade-quick-cash="50000">+5억</button>
                <button type="button" class="btn-xs ghost" data-trade-quick-cash="0">리셋</button>
              </div>
            </details>
          </div>

          <!-- 우측: 상대 구단 요구 카드 — [단순화] 지명권·현금은 접힌 고급 옵션 -->
          <div class="panel" style="margin-bottom:0">
            <h3 style="font-size:15px;margin:0 0 6px">데려올 선수 — ${esc(partnerTeam.name)}</h3>
            <div class="tiny muted" style="margin-bottom:6px">체크 최대 3명 (현재 ${STATE.tradeTargetPlayerIds.length}명)</div>
            ${tradePosRow(STATE.tradeTargetPosFilter, "data-trade-target-pos")}
            <div style="max-height:220px;overflow-y:auto;border:1px solid var(--surface-subtle);border-radius:8px;margin-bottom:6px">
              ${renderPlayerSelectRows(partnerRosterView, STATE.tradeTargetPlayerIds, "data-trade-target-player")}
            </div>

            <details class="front-deep">
              <summary>지명권 · 현금 요구 (선택)${STATE.tradeTargetPickRounds.length || STATE.tradeCashFromPartner > 0 ? ` <span class="tiny text-good">· 반영됨</span>` : ""}</summary>
              <div class="tiny muted" style="margin:8px 0 4px">신인 드래프트 지명권 요구 (최대 3년 이내) — 연도:${[0, 1, 2]
                .map(
                  (d) =>
                    `<button type="button" class="btn-xs ${Number(STATE.tradeTargetPickOfferYear || ctx.currentYear) === ctx.currentYear + d ? "primary" : "ghost"}" data-trade-target-pick-year="${ctx.currentYear + d}">${ctx.currentYear + d}</button>`
                )
                .join("")}</div>
              <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px">
                ${renderPickCheckboxes(partnerTeam.id, STATE.tradeTargetPickRounds, "data-trade-target-pick", STATE.tradeTargetPickYears, STATE.tradeTargetPickOfferYear)}
              </div>
              <div class="tiny muted" style="margin-bottom:4px">상대에 현금 요구 (상대 예산: ${fmtMoney(partnerTeam.budget)})</div>
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                <input type="number" id="tradeCashReqInput" aria-label="상대에게 요구할 현금(억)" class="num-input tnum" step="0.5" min="0" max="20" value="${toEokNum(STATE.tradeCashFromPartner)}"> 억
              </div>
            </details>
          </div>
        </div>
      `;
      }
    }
    // [복잡도 2차-11] 포지션 필터는 셀렉트로 이관 — 컨테이너 클릭 위임 제거(change 리스너 배선은 아래 문서 위임 1곳, 이중 위임 소멸)

    // 2-B-2) [활성 AI 단장] AI 구단이 먼저 제안한 트레이드 오퍼 렌더링 (수락/거절)
    // [복잡도·감사6] AI 오퍼·탐색 결과 박스가 동일 마크업(헤더+카드+액션 2버튼) 32줄×2 복제 — 1개 빌더로
    const aiOfferEl = $("aiTradeOffersBox");
    if (aiOfferEl) {
      const offers = (ctx.pendingEvents || []).filter(
        (e) => e && e.type === "AI_TRADE_OFFER" && !e.resolved && e.teamId === ctx.userTeamId
      );
      renderOfferListHtml(aiOfferEl, {
        borderVar: "var(--accent)",
        title: `🔥 도착한 AI 단장 트레이드 오퍼 (${offers.length}건)`,
        hint: "AI 구단이 먼저 제안했습니다 — 유효 기간 내에 수락/거절하세요.",
        cards: offers.map((of) => ({
          head: `${esc(of.fromTeamName)} 단장 제안`,
          tag: `${esc(of.fromObjectiveLabel || "전력 보강")} · ~${Math.max(0, of.expiresWeek - (ctx.currentWeek || 1))}주 남음`,
          l1: `원하는 선수: <strong class="text-bad">${esc(of.wantPlayerName)} (${esc(of.wantPlayerPos)}, OVR ${of.wantPlayerOvr})</strong>`,
          l2: `제시 카드: <strong class="text-good">${of.givePlayerName ? `${esc(of.givePlayerName)} (${esc(of.givePlayerPos)}, OVR ${of.givePlayerOvr})` : "없음"}${of.cashGiveManwon > 0 ? ` + 현금 ${fmtMoney(of.cashGiveManwon)}` : ""}</strong>`,
          actions: `<button type="button" class="btn-xs primary" data-ai-offer="${esc(of.id)}" data-ai-offer-action="accept">오퍼 수락 (트레이드 단행)</button>
                      <button type="button" class="btn-xs ghost" data-ai-offer="${esc(of.id)}" data-ai-offer-action="reject">거절</button>`
        }))
      });
    }

    // 타구단 트레이드 역제안(오퍼 탐색) 결과 렌더링
    const expEl = $("tradeOffersExplorerBox");
    if (expEl) {
      const offers = STATE.exploredTradeOffers || [];
      renderOfferListHtml(expEl, {
        borderVar: "var(--est)",
        title: `타구단 단장 역제안(트레이드 오퍼) 탐색 결과 (${offers.length}건)`,
        hint: "마음에 드는 제안을 선택해 협상 테이블에 불러오거나 즉시 수락할 수 있습니다.",
        cards: offers.map((of, idx) => ({
          head: `${esc(of.partnerTeamName)} 단장 역제안`,
          tag: `가치차 ${fmtMoney(of.diff)}`,
          l1: `우리 제시: <strong>${esc(of.myDesc)}</strong>`,
          l2: `상대 제시: <strong class="text-good">${esc(of.targetDesc)}</strong>`,
          actions: `<button type="button" class="btn-xs primary" data-accept-explored-trade="${idx}">즉시 제안 수락 (트레이드 단행)</button>
                      <button type="button" class="btn-xs ghost" data-load-explored-trade="${idx}">협상 테이블로 불러오기</button>`
        }))
      });
    }

    // 트레이드 성사 내역 및 양도된 지명권 현황 로그
    renderTradeHistoryLogHtml(ctx);
  }

  function renderOverseasBox(el, mode = "OFFSEASON") {
    const STATE = B().STATE;
    if (!el || !STATE.ctx || !GM.SpringCamp || typeof GM.SpringCamp.ensureOverseasState !== "function") return;
    const ctx = STATE.ctx;
    const team = ctx.getUserTeam();
    if (!team) return;

    const isMid = mode === "MIDSEASON";
    const st = GM.SpringCamp.ensureOverseasState(ctx);
    const progs = GM.SpringCamp.OVERSEAS_PROGRAMS || {};
    const progList = Object.values(progs);
    const maxSlots = isMid ? GM.SpringCamp.OVERSEAS_MIDSEASON_MAX || 3 : GM.SpringCamp.OVERSEAS_OFFSEASON_MAX || 4;

    const activeList = isMid
      ? (st.activeDispatches || []).filter((x) => x.teamId === team.id)
      : (st.offseasonQueue || []).filter((x) => x.teamId === team.id);
    const usedCount = isMid ? st.midseasonUsedCount || 0 : activeList.length;
    const remainSlots = Math.max(0, maxSlots - usedCount);

    const recs = GM.SpringCamp.getOverseasRecommendations(ctx, team.id, mode, Math.max(1, remainSlots || maxSlots));
    const recTotalCost = recs.slice(0, remainSlots).reduce((s, r) => s + (Number(r.cost) || 0), 0);

    // 직접 지정 후보 풀
    const queuedSet = new Set([
      ...(st.offseasonQueue || []).filter((x) => x.teamId === team.id).map((x) => x.playerId),
      ...(st.activeDispatches || []).filter((x) => x.teamId === team.id).map((x) => x.playerId)
    ]);
    const manualPool = (isMid ? [...(team.roster2G || []), ...(team.rosterDev || [])] : team.getAllPlayers())
      .filter(
        (p) =>
          p &&
          p.nationality === "KOR" &&
          !(p.injury && p.injury.active) &&
          !(p.discipline && p.discipline.active) &&
          !p.militaryService &&
          p.status !== "MILITARY" &&
          !(p.overseasDispatch && p.overseasDispatch.active) &&
          !(p.nationalTeamDuty && p.nationalTeamDuty.active) &&
          !queuedSet.has(p.id)
      )
      .sort((a, b) => (b.focusTrain ? 1 : 0) - (a.focusTrain ? 1 : 0) || (b.potential || 0) - (a.potential || 0));

    const curMonth = Number(String(ctx.currentDate || "2025-05-01").slice(5, 7)) || 5;
    const campDone =
      ctx.activeSpringCamp &&
      Number(ctx.activeSpringCamp.year) === Number(ctx.currentYear) &&
      ctx.activeSpringCamp.status === "COMPLETED";
    const isOffMonth = curMonth === 11 || curMonth === 12 || curMonth === 1 || curMonth === 2;
    const windowOpen = isMid ? curMonth >= 4 && curMonth <= 8 : isOffMonth && !campDone;
    const windowClosedMsg = isMid
      ? "시즌 중 단기 파견은 4월~8월 사이에만 신청할 수 있습니다."
      : campDone
        ? "이번 시즌 스프링캠프가 완료되어 비시즌 유학연수 신청이 마감되었습니다."
        : "비시즌 해외 유학연수는 비시즌(11~2월, 스프링캠프 완료 전)에만 신청할 수 있습니다.";

    const progCardsHtml = progList
      .map((pr) => {
        const cost = isMid ? pr.midseasonCost : pr.offseasonCost;
        return `<div style="border:1px solid var(--border);border-radius:8px;padding:8px 10px;background:var(--surface-2, rgba(148,163,184,0.1))">
          <div style="font-weight:700;font-size:13px">${esc(pr.name)}</div>
          <div class="tiny tnum" style="margin-top:2px;color:var(--est)">비용 ${fmtMoney(cost)} · 부상위험 ${Math.round(pr.injuryRisk * 100)}%</div>
          <div class="tiny muted" style="margin-top:3px">${esc(pr.summary)}</div>
        </div>`;
      })
      .join("");

    const activeHtml = activeList.length
      ? activeList
          .map((item) => {
            const dDay =
              isMid && item.returnDate && ctx.currentDate
                ? Math.max(0, Math.round((Date.parse(item.returnDate) - Date.parse(ctx.currentDate)) / 86400000))
                : null;
            return `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;border:1px solid var(--border);border-left:3px solid var(--team, var(--accent));border-radius:8px;background:var(--surface-2, rgba(148,163,184,0.1))">
              <div class="tiny">
                <span class="pos-code">${esc(item.pos)}</span>
                <strong>${esc(item.playerName)}</strong>
                · <span style="color:var(--est)">${esc(item.programName)}</span>
                · <span class="tnum">${fmtMoney(item.cost)}</span>
                ${isMid ? ` · 귀국 예정 <strong>${esc(item.returnDate)}</strong> (D-${dDay})` : ` · 스프링캠프 합류 시 정산`}
                ${item.source === "COACH_REC" ? ` <span class="muted">(코치 추천)</span>` : ` <span class="muted">(단장 지정)</span>`}
              </div>
              ${!isMid ? `<button type="button" class="btn-xs ghost" data-overseas-cancel="${esc(item.playerId)}">취소(환불)</button>` : `<span class="tiny text-good">파견 중</span>`}
            </div>`;
          })
          .join("")
      : `<div class="tiny muted">${isMid ? "현재 시즌 중 해외 단기 파견 선수가 없습니다." : "아직 비시즌 해외 유학연수 신청자가 없습니다."}</div>`;

    const recsHtml = recs.length
      ? recs
          .map(
            (r) => `<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;padding:5px 8px;border:1px solid var(--border);border-radius:6px">
              <div class="tiny">
                <span class="pos-code">${esc(r.pos)}</span>
                <strong>${esc(r.name)}</strong>
                <span class="muted">(${r.age}세 · OVR ${r.ovr} / 잠재 ${r.potential}${r.focusTrain ? " · ★집중육성" : ""})</span>
                → <strong style="color:var(--est)">${esc(r.programName)}</strong>
                <span class="tnum muted">(${fmtMoney(r.cost)})</span>
                <div class="tiny muted">${esc(r.rationale)}</div>
              </div>
              <button type="button" class="btn-xs ghost" data-overseas-apply-single="${esc(mode)}:${esc(r.playerId)}:${esc(r.programId)}" ${!windowOpen || remainSlots <= 0 ? "disabled" : ""}>단독 파견</button>
            </div>`
          )
          .join("")
      : `<div class="tiny muted">추천 가능한 국내 유망주가 없습니다.</div>`;

    const recentHist = (st.history || []).filter((h) => h.mode === mode).slice(0, 6);
    const histHtml = recentHist.length
      ? `<div class="report-box" style="margin-top:10px">
          <div style="font-weight:700;font-size:13px;margin-bottom:4px">최근 ${isMid ? "시즌 중 단기 파견" : "비시즌 유학연수"} 정산 결과</div>
          ${recentHist
            .map(
              (h) => `<div class="tiny" style="margin-top:3px">
                <span class="tnum muted">[${esc(h.settledDate || "-")}]</span>
                <strong>${esc(h.playerName)}</strong>(${esc(h.pos)}) · ${esc(h.programName)}
                → <span class="${h.outcome === "INJURED" ? "text-bad" : h.outcome === "STALLED" ? "" : "text-good"}">${esc(h.note)}</span>
                <span class="tnum muted">(OVR ${h.beforeOvr}→${h.afterOvr})</span>
              </div>`
            )
            .join("")}
        </div>`
      : "";

    const selPrefix = isMid ? "ovsMid" : "ovsOff";
    el.innerHTML = `
      <div class="panel" style="margin-bottom:0">
        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px">
          <div>
            <h3 style="font-size:14.5px;margin:0">${isMid ? "시즌 중 해외 단기 파견 (6주 · 2군/육성군)" : "3. 해외 유학·연수 신청 (일본 · 호주 ABL · 미국 드라이브라인)"}</h3>
            <div class="tiny muted">${isMid ? "4~8월 중 2군·육성군 선수를 6주(42일) 단기 파견합니다. 파견 중 경기 출전·1군 콜업이 제한됩니다." : "비시즌 신청 → 스프링캠프 합류 시 일괄 정산됩니다. 집중육성(★) 선수가 코치 추천 최우선으로 반영됩니다."}</div>
          </div>
          <div class="tiny tnum">
            정원: <strong>${usedCount} / ${maxSlots}명</strong> · 여유 예산: <strong>${fmtMoney(team.getAvailableBudget())}</strong>
          </div>
        </div>

        <div class="grid-3col" style="gap:8px;margin-bottom:10px">${progCardsHtml}</div>

        <div style="margin-bottom:10px">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px">
            <strong style="font-size:13.5px">감독·코치 추천안 (${recs.length}명)</strong>
            <button type="button" class="btn-xs primary" data-overseas-apply-rec="${esc(mode)}" ${!windowOpen || remainSlots <= 0 || recs.length === 0 ? "disabled" : ""}>추천안 원클릭 채택${remainSlots > 0 && recs.length ? ` (${Math.min(remainSlots, recs.length)}명 · ${fmtMoney(recTotalCost)})` : ""}</button>
          </div>
          ${!windowOpen ? `<div class="tiny text-bad" style="margin-bottom:6px">${esc(windowClosedMsg)}</div>` : ""}
          <div style="display:grid;gap:6px">${recsHtml}</div>
        </div>

        <div style="padding:8px 10px;border:1px solid var(--border);border-radius:8px;margin-bottom:10px;display:flex;flex-wrap:wrap;align-items:center;gap:8px">
          <strong class="tiny">단장 직접 지정</strong>
          <select id="${selPrefix}PlayerSel" class="gm-select" style="min-width:190px;max-width:260px" aria-label="해외 유학 선수 선택">
            ${manualPool
              .map(
                (p) => `<option value="${esc(p.id)}">${p.focusTrain ? "★ " : ""}${esc(p.name)} (${esc(p.pos)} · ${p.age}세 · OVR ${p.getTrueOvr()}/${p.potential || 75})</option>`
              )
              .join("")}
          </select>
          <select id="${selPrefix}ProgSel" class="gm-select" style="min-width:190px" aria-label="해외 유학 프로그램 선택">
            ${progList
              .map((pr) => `<option value="${esc(pr.id)}">${esc(pr.name)} (${fmtMoney(isMid ? pr.midseasonCost : pr.offseasonCost)})</option>`)
              .join("")}
          </select>
          <button type="button" class="btn-xs primary" data-overseas-apply-manual="${esc(mode)}" ${!windowOpen || remainSlots <= 0 || manualPool.length === 0 ? "disabled" : ""}>직접 지정 확정</button>
        </div>

        <div>
          <div class="tiny muted" style="font-weight:700;margin-bottom:4px">${isMid ? "현재 해외 단기 파견 중" : "비시즌 유학연수 신청 명단"} (${activeList.length}명)</div>
          <div style="display:grid;gap:6px">${activeHtml}</div>
        </div>

        ${histHtml}
      </div>
    `;
  }
  GM.UIMarket = {
    renderPostingSubPanel,
    faWindowOpenNow,
    readIncentiveClauses,
    mountIncentiveClauseBuilder,
    renderFAProposalEval,
    renderFASubPanel,
    foreignReportSummary,
    addDaysISO,
    applyNpbScoutProgress,
    resolveForeignScoutRequests,
    renderForeignSubPanel,
    renderTradeSubPanel,
    renderOverseasBox
  };
})(typeof window !== "undefined" ? window : globalThis);
