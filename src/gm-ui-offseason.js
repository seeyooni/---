/**
 * KBO 단장 모드 — 신인 드래프트 · 연봉협상 · 스프링캠프 UI 서브모듈 (KBO_GM.UIOffseason)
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
  const clamp = (v, lo, hi) => B().clamp(v, lo, hi);
  const statusLabel = (s) => B().statusLabel(s);
  const coachTraitText = (c) => B().coachTraitText(c);
  const applyDraftFace = (...a) => B().applyDraftFace && B().applyDraftFace(...a);
  const applySalaryFace = (...a) => B().applySalaryFace && B().applySalaryFace(...a);
  const openPlayerModal = (...a) => B().openPlayerModal(...a);
  const buildAmateurRankingHtml = (...a) => B().buildAmateurRankingHtml(...a);
  const buildNpbPoolHtml = (...a) => B().buildNpbPoolHtml(...a);
  function renderYouthViewingBoxHtml(ctx) {
    const STATE = B().STATE;
const youthEl = $("youthViewingBox");
if (youthEl && GM.Draft && typeof GM.Draft.getYouthViewingEvents === "function") {
  const evs = GM.Draft.getYouthViewingEvents(ctx);
  const statusLabel = { UPCOMING: "예정", OPEN: "직관 가능", ATTENDED: "직관 완료", MISSED: "지나감", LIMIT_REACHED: "횟수 소진" };
  const lastSeen = STATE.lastYouthViewing;
  youthEl.innerHTML = `
    <div class="report-box" style="margin:12px 0">
      <strong>청소년 국가대표 경기 단장 직관</strong>
      <span class="tiny muted"> · 올해 ${evs.length ? evs[0].remaining : 0} / ${GM.Draft.YOUTH_VIEWING_LIMIT || 3}회 남음 · 행사일 ±${GM.Draft.YOUTH_VIEWING_WINDOW_DAYS || 10}일 안에만 가능 · 직관한 선수는 잠재력 추정이 크게 정확해집니다</span>
      ${
        // [복잡도 2차-14·승인] OPEN 행사만 카드(직관 가능 창 ±10일) — 나머지 행사는 다음 행사 1줄(행사명·날짜·상태 유지)
        (() => {
          const openEvs = evs.filter((ev) => ev.status === "OPEN");
          if (openEvs.length) {
            return `<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px">${openEvs
              .map(
                (ev) => `
          <div class="scout-card" style="min-width:210px;flex:1">
            <strong style="font-size:14px">${esc(ev.name)}</strong>
            <div class="tiny muted">${esc(ev.date)} · 대표 ${ev.size}명 · ${statusLabel[ev.status] || ev.status}</div>
            ${ev.note ? `<div class="tiny muted" style="margin-top:2px">${esc(ev.note)}</div>` : ""}
            <button type="button" class="btn-xs primary" style="margin-top:6px" data-attend-youth="${esc(ev.id)}">단장 직관 가기</button>
          </div>`
              )
              .join("")}</div>`;
          }
          const nextEv = evs.find((ev) => ev.status === "UPCOMING");
          const limitOut = evs.some((ev) => ev.status === "LIMIT_REACHED");
          return `<div class="tiny muted" style="margin-top:6px">${
            nextEv
              ? `다음 행사: ${esc(nextEv.name)} · ${esc(nextEv.date)} (예정)${limitOut ? " — 올해 직관 횟수를 모두 사용했습니다" : ""}`
              : limitOut
                ? "올해 직관 횟수를 모두 사용했습니다. 다음 시즌에 다시 열립니다."
                : "올해 남은 직관 행사가 없습니다."
          }</div>`;
        })()
      }
      ${
        lastSeen && lastSeen.seen
          ? `<div class="tiny" style="margin-top:8px"><strong>최근 직관 (${esc(lastSeen.event.name)}):</strong> ${lastSeen.seen
              .slice(0, 20)
              .map((s) => `${esc(s.name)}(${esc(s.pos)} · 잠재력 ${s.potentialLow}~${s.potentialHigh})`)
              .join(" · ")}</div>`
          : ""
      }
    </div>`;
}
  }

  function getUserEstOverallPick(ctx, roundNumber) {
    const state = ctx && ctx.draftState;
    const round = Number(roundNumber) || 1;
    const stateOrder = state
      ? round === 1 && Array.isArray(state.round1Order)
        ? state.round1Order
        : state.draftOrder
      : null;
    const baseOrder = Array.isArray(stateOrder)
      ? stateOrder
      : GM.Draft && typeof GM.Draft.getDraftOrder === "function"
        ? GM.Draft.getDraftOrder(ctx, { round })
        : [];
    if (!baseOrder.length) return null;
    const owners = baseOrder.map((origId) =>
      GM.Draft && typeof GM.Draft.getPickOwnerTeamId === "function" ? GM.Draft.getPickOwnerTeamId(ctx, round, origId) : origId
    );
    const pending = state && state.pending && state.pending.round === round ? state.pending : null;
    const startIdx = pending ? pending.index : 0;
    const userIdx = owners.findIndex((tid, idx) => idx >= startIdx && tid === ctx.userTeamId);
    return userIdx >= 0 ? (round - 1) * baseOrder.length + (userIdx + 1) : null;
  }

  function formatDraftAvailBadge(av) {
    if (!av) return "";
    const threatsText = av.threats && av.threats.length ? av.threats.join(", ") : "";
    const threatSuffix = threatsText ? ` (${esc(threatsText)})` : "";
    const titleAttr = threatsText ? ` title="경합 구단: ${esc(threatsText)}"` : "";
    if (av.status === "ON_CLOCK") return `<span class="it it-fact">${esc(av.label)}</span>`;
    if (av.status === "SAFE") return `<span class="tiny text-good">${esc(av.label)}</span>`;
    if (av.status === "CONTESTED") return `<span class="tiny" style="color:var(--warn);font-weight:700"${titleAttr}>${esc(av.label)}${threatSuffix}</span>`;
    if (av.status === "LIKELY_GONE") return `<span class="tiny text-bad" style="font-weight:700"${titleAttr}>${esc(av.label)}${threatSuffix}</span>`;
    return `<span class="tiny muted">${esc(av.label)}</span>`;
  }

  function formatDraftValueBadge(vt) {
    if (!vt || vt.code === "FAIR") return "";
    if (vt.code === "STEAL") return `<span class="tiny text-good" style="font-weight:700" title="예상 순위 대비 유리한 지명">${esc(vt.label)}</span>`;
    if (vt.code === "REACH") return `<span class="tiny text-bad" style="font-weight:700" title="예상 순위 대비 이른 지명">${esc(vt.label)}</span>`;
    return "";
  }

  function renderMyDraftBoardHtml(ctx, { isDone, canPickNow, nextRound, isUserOnTheClock }) {
    const boxEl = $("myDraftBoardBox");
    if (!boxEl || !GM.Draft || typeof GM.Draft.getDraftBoard !== "function") return;
    const board = GM.Draft.getDraftBoard(ctx);
    const maxBoard = GM.Draft.DRAFT_BOARD_MAX || 20;
    const ws = typeof GM.Draft.getWorkoutStatus === "function" ? GM.Draft.getWorkoutStatus(ctx) : { remaining: 0, limit: 5 };
    const showDraftMeta = Boolean(canPickNow && !isDone);
    const estOverallPick = showDraftMeta ? getUserEstOverallPick(ctx, nextRound) : null;

    if (!board.length) {
      boxEl.innerHTML = `
        <div class="report-box" style="margin:0 0 12px">
          <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px">
            <strong>내 드래프트 보드</strong>
            <span class="tiny muted tnum">${board.length} / ${maxBoard}명 · 잔여 워크아웃 ${ws.remaining}/${ws.limit}</span>
          </div>
          <div class="tiny muted" style="margin-top:6px">유망주 목록의 ☆ 버튼 또는 스카우트 리포트에서 최대 20명까지 찜해두면, 라이브 드래프트 시 가로채기 알림 및 4~11R 위임 우선 지명에 활용됩니다.</div>
        </div>
      `;
      return;
    }

    const rowsHtml = board
      .map((p, idx) => {
        const se = p.scoutError || { ovrMin: 50, ovrMax: 65 };
        const progPct = Math.round(p.scoutProgress || 25);
        const ovrText = GM.isScoutExactRecord(se) ? `${p.getTrueOvr()} (정밀)` : `${se.ovrMin}~${se.ovrMax} (${progPct}%)`;
        const av =
          showDraftMeta && typeof GM.Draft.estimatePickAvailability === "function"
            ? GM.Draft.estimatePickAvailability(ctx, p.id, nextRound)
            : null;
        const vt =
          showDraftMeta && estOverallPick && typeof GM.Draft.getDraftValueTag === "function"
            ? GM.Draft.getDraftValueTag(p, estOverallPick)
            : null;
        const metaCell = showDraftMeta
          ? `<td>${[formatDraftAvailBadge(av), formatDraftValueBadge(vt)].filter(Boolean).join(" ") || '<span class="tiny muted">—</span>'}</td>`
          : "";
        const pickBtnHtml =
          canPickNow && !isDone
            ? isUserOnTheClock
              ? `<button type="button" class="btn-xs primary" data-draft-pick="${esc(p.id)}">${nextRound}R 지명</button> `
              : `<button type="button" class="btn-xs" disabled title="우리 구단 차례가 되면 활성화됩니다">대기</button> `
            : "";
        return `
          <tr>
            <td class="tnum">${idx + 1}</td>
            <td><span class="pos-code pos-${esc(p.type)}">${esc(p.pos)}</span></td>
            <td><button type="button" class="btn-xs ghost" data-player-modal="${esc(p.id)}" data-pool="draft">${esc(p.name)}</button></td>
            <td class="tnum ${GM.isScoutExactRecord(se) ? "" : "est-val"}">${esc(ovrText)}</td>
            ${metaCell}
            <td class="action-cell">
              ${pickBtnHtml}<button type="button" class="btn-xs" data-draft-board-move="${esc(p.id)}:-1" aria-label="위로 이동"${idx === 0 ? " disabled" : ""}>↑</button>
              <button type="button" class="btn-xs" data-draft-board-move="${esc(p.id)}:1" aria-label="아래로 이동"${idx === board.length - 1 ? " disabled" : ""}>↓</button>
              <button type="button" class="btn-xs" data-draft-board-toggle="${esc(p.id)}" aria-label="보드에서 제거">×</button>
            </td>
          </tr>
        `;
      })
      .join("");

    boxEl.innerHTML = `
      <div class="report-box" style="margin:10px 0 14px">
        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px">
          <strong>내 드래프트 보드</strong>
          <span class="tiny muted tnum">${board.length} / ${maxBoard}명 · 잔여 워크아웃 ${ws.remaining}/${ws.limit}</span>
        </div>
        <div class="table-wrap">
          <table class="gm-table compact">
            <thead>
              <tr>
                <th>순번</th>
                <th>포지션</th>
                <th>이름</th>
                <th>추정 OVR</th>
                ${showDraftMeta ? "<th>소진 예측 · 가치</th>" : ""}
                <th class="num">동작</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  function matchesDraftPosFilter(p, posFilter) {
    if (!posFilter || posFilter === "ALL") return true;
    const pos = String((p && p.pos) || "").toUpperCase();
    if (posFilter === "P") return p.type === "PITCHER" || pos === "SP" || pos === "RP" || pos === "CP" || pos === "P";
    if (posFilter === "C") return pos === "C";
    if (posFilter === "IF") return ["1B", "2B", "3B", "SS", "IF", "DH"].includes(pos);
    if (posFilter === "OF") return ["LF", "CF", "RF", "OF"].includes(pos);
    return true;
  }

  function renderDraftPoolTableHtml(ctx, { isDone, canPickNow, nextRound, isUserOnTheClock, posFilter }) {
    const poolBody = $("draftPoolTableBody");
    if (!poolBody) return;
    if (!ctx.draftPool || ctx.draftPool.length === 0) {
      poolBody.innerHTML = `<tr><td colspan="7" class="empty-cell">아직 스카우트한 유망주가 없습니다. 좌측 '파견 · 조사' 면에서 스카우트를 보내 유망주를 조사하세요.</td></tr>`;
      return;
    }
    const STATE = B().STATE;
    const searchQ = String((STATE && STATE.draftPoolSearch) || "").trim().toLowerCase();
    const filtered = ctx.draftPool.filter(
      (p) => matchesDraftPosFilter(p, posFilter) && (!searchQ || String(p.name || "").toLowerCase().includes(searchQ))
    );
    if (!filtered.length) {
      poolBody.innerHTML = `<tr><td colspan="7" class="empty-cell">선택한 포지션·검색 조건에 맞는 잔여 유망주가 없습니다.</td></tr>`;
      return;
    }
    const boardIdSet = new Set(
      GM.Draft && typeof GM.Draft.getDraftBoard === "function" ? GM.Draft.getDraftBoard(ctx).map((x) => x.id) : []
    );
    const workoutIdSet = new Set(
      GM.Draft && typeof GM.Draft.getWorkoutStatus === "function" ? GM.Draft.getWorkoutStatus(ctx).playerIds : []
    );
    poolBody.innerHTML = filtered
      .slice(0, 200)
      .map((p, idx) => {
        const se = p.scoutError || { ovrMin: 50, ovrMax: 65 };
        const proj = p.draftProjection ? p.draftProjection.tierLabel : `${idx + 1}순위권 유망주`;
        const grpText =
          p.origin === "IND"
            ? `<span style="color:var(--opinion);font-weight:700">독립(${esc(p.indClubName || "연천 미라클")}·${p.age}세)</span>`
            : p.origin === "UNIV"
              ? `대학(${p.gradeYear || 4}학년·${p.age}세)`
              : `고교(${p.gradeYear || 3}학년·${p.age}세)`;
        const dEligible = GM.Draft && typeof GM.Draft.isProspectDraftEligible === "function" ? GM.Draft.isProspectDraftEligible(p) : true;
        const progPct = Math.round(p.scoutProgress || 25);
        const recheckBadge = p.needsRecheck ? ` <span class="text-bad" title="주가가 크게 변동했습니다 — 스카우트를 다시 파견해 조사하세요">재조사 필요</span>` : "";
        const ovrText = `${GM.isScoutExactRecord(se) ? `${p.getTrueOvr()} (정밀 조사 완료)` : `${se.ovrMin}~${se.ovrMax} (조사 ${progPct}%)`}${recheckBadge}`;
        const profile =
          GM.Draft && typeof GM.Draft.getProspectScoutProfile === "function" ? GM.Draft.getProspectScoutProfile(p, ctx) : null;
        const workoutBadge = workoutIdSet.has(p.id) ? ` <span class="it it-fact">워크아웃</span>` : "";
        const splitBadge =
          profile && profile.stage === "DEEP" && profile.opinion && profile.opinion.split
            ? ` <span class="tiny text-bad" style="font-weight:700">의견충돌</span>`
            : "";
        const inBoard = boardIdSet.has(p.id);
        const boardToggleBtn =
          dEligible && !isDone
            ? `<button type="button" class="btn-xs" data-draft-board-toggle="${esc(p.id)}" aria-label="내 드래프트 보드 토글" title="${inBoard ? "내 보드에서 제거" : "내 보드에 추가"}">${inBoard ? "★" : "☆"}</button> `
            : "";
        return `
          <tr class="player-row" data-player-modal="${esc(p.id)}" data-pool="draft" title="눌러서 스카우트 리포트 보기">
            <td class="tnum">${idx + 1}</td>
            <td><span class="pos-code pos-${esc(p.type)}">${esc(p.pos)}</span></td>
            <td><button type="button" class="player-link" data-player-modal="${esc(p.id)}" data-pool="draft">${esc(p.name)}</button> <span class="tiny muted">(${esc(fmtHand(p))})</span>${workoutBadge}${splitBadge}</td>
            <td>${grpText}</td>
            <td class="tnum ${GM.isScoutExactRecord(se) ? "" : "est-val"}">${ovrText}</td>
            <td>${esc(proj)}</td>
            <td class="action-cell">
              ${boardToggleBtn}${
                !isDone
                  ? canPickNow
                    ? dEligible
                      ? isUserOnTheClock
                        ? `<button type="button" class="btn-xs primary" data-draft-pick="${esc(p.id)}">${nextRound}R 지명</button>`
                        : `<button type="button" class="btn-xs" disabled title="우리 구단 차례가 되면 활성화됩니다">차례 대기</button>`
                      : `<span class="tiny muted" title="고3·대2 얼리·대4·독립리그만 올해 지명 대상입니다">올해 지명 대상 아님</span>`
                    : `<span class="tiny muted">9/23부터</span>`
                  : dEligible
                    ? `<button type="button" class="btn-xs" data-sign-undrafted="${esc(p.id)}">육성 영입</button>`
                    : `<span class="tiny muted" title="고3·대2 얼리·대4·독립리그만 계약 가능합니다">영입 대상 아님</span>`
              }
            </td>
          </tr>
        `;
      })
      .join("");
  }

  function renderDraftMyPicksLogHtml(ctx, state) {
    const userTeam = ctx.getUserTeam();
const myPicks = (state.allPicks || []).filter((pk) => pk.teamId === userTeam.id);
const signedRookiesCount = myPicks.filter((pk) => !pk.passed).length;
const relStat = GM.Setup && GM.Setup.getRosterReleaseStatus ? GM.Setup.getRosterReleaseStatus(ctx, userTeam.id) : null;
const logEl = $("draftMyPicksLog");
if (logEl) {
  const releaseActionBox =
    signedRookiesCount > 0 && relStat
      ? `
        <div class="weekly-summary-banner" style="margin-bottom:10px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px">
          <div class="tiny">
            <strong>신인 ${signedRookiesCount}명 입단 완료!</strong>
            (방출 정리 잔여 쿼터: <strong>${relStat.remainingFreeReleaseQuota}명</strong>)
          </div>
          <button type="button" class="btn-xs primary" id="btnDraftAutoTrimNow" ${relStat.remainingFreeReleaseQuota <= 0 ? "disabled" : ""}>
            입단 신인 수만큼 하위 선수 자동 방출 정리 (${relStat.remainingFreeReleaseQuota}명)
          </button>
        </div>
      `
      : "";

  logEl.innerHTML =
    releaseActionBox +
    (myPicks.length
      ? myPicks
          .map((pk) =>
            pk.passed
              ? `<div class="log-row muted">${pk.round}라운드 (${pk.overallPick}순위 · ${esc(fmtMascot(pk.teamId))}): 지명권 포기 (PASS)</div>`
              : `<div class="log-row"><strong>${pk.round}R (#${pk.overallPick} · ${esc(fmtMascot(pk.teamId))})</strong> ${esc(pk.playerName)} (${pk.pos}/${pk.origin === "IND" ? "독립리그" : pk.origin === "HS" ? "고졸" : (pk.gradeYear || 4) === 2 ? "얼리(대2)" : "대졸"}) — 계약금 <span class="tnum">${fmtMoney(pk.signingBonus)}</span> · 배정: ${pk.assignedStatus}</div>`
          )
          .join("")
      : `<div class="empty-box">아직 지명한 신인 선수가 없습니다.</div>`);
}
  }

  function renderDraftSubPanel() {
    const STATE = B().STATE;
    const ctx = STATE.ctx;
    const userTeam = ctx.getUserTeam();
    applyDraftFace();
    if (!ctx.draftState) {
      GM.Draft.initDraftSession(ctx);
    }
    const state = ctx.draftState;
    const totalRounds = Number(GM.Draft && GM.Draft.TOTAL_ROUNDS) || 11;
    const nextRound = state.completedRounds.length + 1;
    const isDone = state.isCompleted || nextRound > totalRounds || ctx.draftPool.length === 0;

    // [요청 2] 신인드래프트 '직접 지명'은 매년 9월 23일부터 가능 (9월 23일 전에는 스카우트 파견 및 리포트 열람만 가능)
    const canPickRes =
      GM.Setup && typeof GM.Setup.canPickRookieDraftNow === "function"
        ? GM.Setup.canPickRookieDraftNow(ctx.currentDate, ctx)
        : { allowed: true, reason: "신인 드래프트 지명 가능" };
    const canPickNow = Boolean(canPickRes && canPickRes.allowed && !isDone);

    // 라이브 드래프트 워룸 읽기 전용 스냅샷 (렌더 중 AI 픽 자동 실행 없음)
    const live =
      GM.Draft && typeof GM.Draft.getLiveDraftStatus === "function"
        ? GM.Draft.getLiveDraftStatus(ctx)
        : {
            isCompleted: isDone,
            currentRound: nextRound,
            delegateFromRound: Number(GM.Draft && GM.Draft.DELEGATE_FROM_ROUND) || 4,
            manualRoundsOverride: false,
            isDelegateBoundary: false,
            slots: [],
            currentTurn: null,
            isUserOnTheClock: canPickNow,
            allPicks: state.allPicks || [],
            totalPicksMade: (state.allPicks || []).length
          };
    const activeRound = live.currentRound || nextRound;
    const isUserOnTheClock = Boolean(canPickNow && live.isUserOnTheClock);

    // 드래프트 등급 리포트
    const gradeRep =
      ctx.lastDraftGradeReport && Number(ctx.lastDraftGradeReport.year) === Number(ctx.currentYear)
        ? ctx.lastDraftGradeReport
        : STATE.lastDraftReport && Number(STATE.lastDraftReport.year) === Number(ctx.currentYear)
          ? STATE.lastDraftReport
          : null;
    const uGrade = gradeRep && gradeRep.userTeamSummary;
    const gradeReportHtml = uGrade
      ? `<div class="weekly-summary-banner" style="margin-top:8px;border-left:4px solid var(--accent)">
           <strong>[${gradeRep.year} 드래프트 등급 리포트] 내 구단 ${esc(uGrade.grade)}등급</strong>
           <span class="sep">·</span> 지명 ${uGrade.draftedCount}명${uGrade.passedCount ? ` (PASS ${uGrade.passedCount})` : ""} · 계약금 총 ${fmtMoney(uGrade.totalSigningBonus || 0)}${
             uGrade.picks && uGrade.picks.length
               ? ` · 1순위 ${esc(uGrade.picks[0].playerName || uGrade.picks[0].name || "?")}${uGrade.picks[0].pos ? `(${esc(uGrade.picks[0].pos)})` : ""}`
               : ""
           }
         </div>`
      : "";

    const dateStatusHtml = isDone
      ? `<span class="text-good font-bold">금년도 전 라운드(1~${totalRounds}R) 공식 지명 완료</span>`
      : canPickNow
        ? `<span class="text-good font-bold">[드래프트 개막] 현재 ${activeRound}라운드 진행 중 · 잔여 유망주 ${ctx.draftPool.length}명</span>`
        : `<span style="color:var(--warn);font-weight:700">[사전 스카우팅 기간] 공식 지명은 매년 <strong>9월 23일</strong> 오픈됩니다. 아래 워룸에서 내 드래프트 보드를 미리 구성하세요.</span>`;

    $("draftStatusBanner").innerHTML = `
      <div>
        <strong>${ctx.currentYear} KBO 신인 드래프트 워룸</strong>
        <span class="sep">·</span>
        ${dateStatusHtml}
      </div>
      ${gradeReportHtml}
    `;

    // 상단 라이브 드래프트 스테이지 (10구단 라운드 픽 트랙 + ON THE CLOCK / 라이브 컨트롤)
    const stageEl = $("draftLiveStage");
    if (stageEl) {
      const trackHtml = (live.slots || [])
        .map((sl) => {
          const cls = [
            "draft-slot-chip",
            sl.state === "DONE" ? "is-done" : "",
            sl.state === "CURRENT" && canPickNow && !live.isDelegateBoundary ? "is-current" : "",
            sl.isUserSlot ? "is-user" : ""
          ]
            .filter(Boolean)
            .join(" ");
          const teamLabel = sl.isTradedPick
            ? `${fmtMascot(sl.teamId)}(←${fmtMascot(sl.originalTeamId)})`
            : fmtMascot(sl.teamId);
          const subLine =
            sl.state === "DONE" && sl.pick
              ? sl.pick.passed
                ? `<span class="muted">PASS</span>`
                : `<strong>${esc(sl.pick.playerName || "")}</strong> <span class="muted">${esc(sl.pick.pos || "")}</span>`
              : sl.state === "CURRENT" && canPickNow && !live.isDelegateBoundary
                ? sl.isUserSlot
                  ? `<strong class="text-good">ON THE CLOCK</strong>`
                  : `<span class="text-good">${STATE._draftLiveRunning ? "지명 중..." : "대기 중"}</span>`
                : sl.isUserSlot
                  ? `<span style="color:var(--accent);font-weight:700">우리 차례</span>`
                  : `<span class="muted">대기</span>`;
          return `
            <div class="${cls}">
              <div class="tnum muted">#${sl.overallPick} · ${esc(teamLabel)}</div>
              <div>${subLine}</div>
            </div>
          `;
        })
        .join("");

      let barClass = "draft-live-bar";
      let barBody = "";
      if (isDone) {
        barBody = `
          <div><strong>${ctx.currentYear}년 신인 드래프트 종료</strong> <span class="tiny muted">· 총 ${live.totalPicksMade}픽 완료 · 미지명 유망주 육성 영입 가능</span></div>
        `;
      } else if (!canPickNow) {
        barBody = `
          <div class="tiny muted">9월 23일 드래프트 개막 시 이 자리에서 실시간 1픽 중계 및 직접 지명이 시작됩니다.</div>
        `;
      } else if (live.isDelegateBoundary) {
        barClass += " is-delegate";
        barBody = `
          <div>
            <strong>1~${live.delegateFromRound - 1}라운드 직접 지명 완료 — ${activeRound}~${totalRounds}R 스카우트팀 위임 구간</strong>
            <div class="tiny muted">스카우트팀에 남은 라운드를 위임하거나, 원하시면 ${activeRound}라운드도 계속 직접 지명할 수 있습니다.</div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn-primary" id="btnDraftDelegateRest">${activeRound}~${totalRounds}R 스카우트팀 위임 완료</button>
            <button type="button" class="btn-secondary" id="btnDraftContinueManual">${activeRound}R도 계속 직접 지명</button>
          </div>
        `;
      } else if (isUserOnTheClock && live.currentTurn) {
        barClass += " is-on-clock";
        barBody = `
          <div>
            <strong class="text-good">ON THE CLOCK — ${live.currentTurn.round}라운드 전체 ${live.currentTurn.overallPick}순위 우리 구단 지명 차례!</strong>
            <div class="tiny muted">아래 유망주 풀 · 내 보드 · 추천 카드에서 바로 지명 버튼을 눌러 호명하세요.</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="btn-primary" id="btnDraftAutoRound">스카우트 추천 1순위 지명</button>
            <button type="button" class="btn-secondary" id="btnDraftPassRound">지명권 포기 (PASS)</button>
            <button type="button" class="btn-secondary" id="btnDraftRunAll">남은 라운드 일괄 완료</button>
          </div>
        `;
      } else {
        const curTeamLabel = live.currentTurn ? fmtMascot(live.currentTurn.teamId) : "";
        const liveBtn = STATE._draftLiveRunning
          ? `<button type="button" class="btn-secondary" id="btnDraftLivePause">일시정지</button>`
          : `<button type="button" class="btn-primary" id="btnDraftLiveStart">${live.totalPicksMade === 0 ? "드래프트 라이브 입장" : "라이브 중계 재개"}</button>`;
        barBody = `
          <div>
            <strong>${activeRound}라운드 실시간 지명 ${STATE._draftLiveRunning ? "진행 중" : "대기 중"}</strong>
            ${live.currentTurn ? `<span class="sep">·</span><span class="tiny">현재 #${live.currentTurn.overallPick} ${esc(curTeamLabel)} 차례</span>` : ""}
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            ${liveBtn}
            <button type="button" class="btn-secondary" id="btnDraftSkipToTurn">내 차례까지 스킵</button>
            <button type="button" class="btn-secondary" id="btnDraftRunAll">1~${totalRounds}R 일괄 완료</button>
          </div>
        `;
      }

      const staffDraftProp =
        GM.Extensions && typeof GM.Extensions.getCoachingStaffProposals === "function"
          ? GM.Extensions.getCoachingStaffProposals(ctx, userTeam.id)
          : null;
      const dp = staffDraftProp && staffDraftProp.draftProposal;
      const isMidLiveDraft = Boolean(canPickNow && live && live.totalPicksMade > 0);
      const staffDraftHtml = dp && dp.priorityPositions && dp.priorityPositions.length
        ? `
        <details class="report-box" style="margin-top:8px;border-left:4px solid var(--accent)"${isMidLiveDraft ? "" : " open"}>
          <summary style="cursor:pointer;display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center">
            <strong>감독·코치단 신인 드래프트 제안</strong>
            <span class="tiny muted">${esc(dp.headline)}</span>
          </summary>
          <div class="tiny" style="margin-top:6px">
            ${dp.roundPlan.map((rp) => `<span style="margin-right:10px"><strong>${esc(rp.round)}</strong>: ${esc(rp.plan)}</span>`).join("")}
          </div>
          <div class="tiny muted" style="margin-top:4px">
            ${dp.coachNotes.map((n) => `<div><strong>${esc(n.speaker)}</strong> — ${esc(n.text)}</div>`).join("")}
          </div>
          ${
            dp.topProspects && dp.topProspects.length
              ? `<div class="tiny" style="margin-top:4px"><strong>코치단 관심 유망주:</strong> ${dp.topProspects
                  .map((p) => {
                    const inBoard = Array.isArray(ctx.draftBoard) && ctx.draftBoard.includes(p.id);
                    return `<button type="button" class="notif-inline-link" data-player-modal="${esc(p.id)}" data-pool="draft" title="눌러서 스카우트 리포트 보기">${esc(p.name)}(${esc(p.posLabel)}·${esc(p.origin)})</button><button type="button" class="btn-xs" style="margin-left:2px;padding:1px 4px" data-draft-board-toggle="${esc(p.id)}" aria-label="${esc(p.name)} 보드 토글" title="${inBoard ? "내 보드에서 제거" : "내 보드에 추가"}">${inBoard ? "★" : "☆"}</button>`;
                  })
                  .join(" · ")}</div>`
              : ""
          }
        </details>`
        : "";

      stageEl.innerHTML = `
        <div class="tiny muted" style="margin-top:6px"><strong>${activeRound}라운드 지명 순서</strong> (1~10순위)</div>
        <div class="draft-round-track">${trackHtml}</div>
        <div class="${barClass}">${barBody}</div>
        ${staffDraftHtml}
      `;
    }

    // 워룸 툴바 (보기 전환: 유망주 풀 / 내 보드 / 스카우트 추천 + 포지션 필터)
    const activeView = STATE.draftWarroomView || "pool";
    const activePos = STATE.draftPosFilter || "ALL";
    const myBoardCount = GM.Draft && typeof GM.Draft.getDraftBoard === "function" ? GM.Draft.getDraftBoard(ctx).length : 0;
    const toolbarEl = $("draftWarroomToolbar");
    if (toolbarEl) {
      const views = [
        { k: "pool", label: `유망주 풀 (${(ctx.draftPool || []).length})` },
        { k: "board", label: `내 보드 (${myBoardCount})` },
        { k: "rec", label: "스카우트 추천 TOP 6" }
      ];
      const posList = [
        { k: "ALL", label: "전체" },
        { k: "P", label: "투수" },
        { k: "C", label: "포수" },
        { k: "IF", label: "내야" },
        { k: "OF", label: "외야" }
      ];
      toolbarEl.innerHTML = `
        <div class="draft-toolbar-group" role="group" aria-label="워룸 보기 전환">
          ${views.map((v) => `<button type="button" class="btn-xs ${activeView === v.k ? "primary" : ""}" data-draft-view="${v.k}">${esc(v.label)}</button>`).join("")}
        </div>
        ${
          activeView === "pool"
            ? `<div class="draft-toolbar-group" role="group" aria-label="포지션 필터">
                 ${posList.map((pf) => `<button type="button" class="btn-xs ${activePos === pf.k ? "primary" : ""}" data-draft-pos="${pf.k}">${esc(pf.label)}</button>`).join("")}
                 <input type="text" id="draftPoolSearch" class="gm-select" style="width:120px;padding:3px 8px;font-size:12px" maxlength="20" value="${esc(STATE.draftPoolSearch || "")}" placeholder="유망주 이름 검색" aria-label="유망주 이름 검색">
               </div>`
            : ""
        }
      `;
      const dpSearch = $("draftPoolSearch");
      if (dpSearch) {
        dpSearch.addEventListener("input", () => {
          STATE.draftPoolSearch = dpSearch.value || "";
          renderDraftPoolTableHtml(ctx, {
            isDone,
            canPickNow,
            nextRound,
            isUserOnTheClock,
            posFilter: STATE.draftPosFilter || "ALL"
          });
        });
      }
    }
    const viewPoolEl = $("draftView_pool");
    const viewBoardEl = $("draftView_board");
    const viewRecEl = $("draftView_rec");
    if (viewPoolEl) viewPoolEl.hidden = activeView !== "pool";
    if (viewBoardEl) viewBoardEl.hidden = activeView !== "board";
    if (viewRecEl) viewRecEl.hidden = activeView !== "rec";

    // 실시간 전체 구단 지명 피드 (최신 픽 상단)
    const feedEl = $("draftLiveFeed");
    const feedCountEl = $("draftLiveFeedCount");
    const snipedSet = new Set(Array.isArray(STATE._draftSnipedIds) ? STATE._draftSnipedIds : []);
    if (feedCountEl) feedCountEl.textContent = `${live.totalPicksMade}픽`;
    if (feedEl) {
      const picksDesc = (live.allPicks || []).slice().reverse();
      if (!picksDesc.length) {
        feedEl.innerHTML = `<div class="tiny muted" style="padding:8px 4px">${canPickNow ? "아직 지명된 선수가 없습니다. 상단 '드래프트 라이브 입장'을 눌러 시작하세요." : "9월 23일 드래프트가 시작되면 전 구단의 지명이 실시간으로 여기에 기록됩니다."}</div>`;
      } else {
        feedEl.innerHTML = picksDesc
          .map((pk) => {
            const isUser = pk.teamId === userTeam.id;
            const isSniped = Boolean(!isUser && pk.playerId && snipedSet.has(pk.playerId));
            const rowCls = ["draft-feed-row", isUser ? "is-user-pick" : "", isSniped ? "is-sniped" : ""].filter(Boolean).join(" ");
            const snipeTag = isSniped ? `<span class="draft-snipe-badge">내 보드 가로채기</span>` : "";
            const detail = pk.passed
              ? `<span class="muted">지명권 포기 (PASS)</span>`
              : `<strong>${esc(pk.playerName || "")}</strong> <span class="muted">(${esc(pk.pos || "")})</span>${snipeTag}`;
            return `<div class="${rowCls}"><span class="tnum muted">${pk.round}R #${pk.overallPick}</span> <strong>${esc(fmtMascot(pk.teamId))}</strong> — ${detail}</div>`;
          })
          .join("");
      }
    }

    // [시스템 4 & 요청 3] 고교 1~3학년 · 대학 리그 · 독립야구단 스카우트 파견 컨트롤 렌더링
    // 위임 지명(4~10R) 방침
    const policyEl = $("draftPolicyBox");
    if (policyEl && GM.Draft && typeof GM.Draft.getDraftPolicy === "function") {
      const pol = GM.Draft.getDraftPolicy(ctx);
      const O = GM.Draft.DRAFT_POLICY_OPTIONS;
      const sel = (id, opts, cur) =>
        `<select id="${id}" class="gm-select">${Object.entries(opts).map(([k, v]) => `<option value="${k}" ${k === cur ? "selected" : ""}>${esc(v)}</option>`).join("")}</select>`;
      const posSel = (i) =>
        `<select id="draftPolicyPos${i}" class="gm-select"><option value="">—</option>${Object.entries(O.posGroups).map(([k, v]) => `<option value="${k}" ${pol.positions[i] === k ? "selected" : ""}>${esc(v)}</option>`).join("")}</select>`;
      policyEl.innerHTML = `
        <div class="report-box" style="margin:12px 0">
          <strong>스카우트팀 위임 지명 방침 (4~${Number(GM.Draft.TOTAL_ROUNDS) || 11}라운드)</strong>
          <span class="tiny muted"> · 스카우트팀은 자기 추정치에 이 방침을 더해 지명합니다. 지명 결과는 번복할 수 없습니다.</span>
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:8px">
            <label class="tiny">육성 방향 ${sel("draftPolicyFocus", O.focus, pol.focus)}</label>
            <label class="tiny">출신 ${sel("draftPolicyOrigin", O.origin, pol.origin)}</label>
            <label class="tiny">포지션 우선순위 ${posSel(0)} ${posSel(1)} ${posSel(2)}</label>
            <label class="tiny"><input type="checkbox" id="draftPreferBoardCheck" ${pol.preferBoard ? "checked" : ""}> 내 보드 우선 지명</label>
            <button type="button" class="btn-xs primary" data-save-draft-policy="1">방침 저장</button>
          </div>
        </div>`;
    }

    renderYouthViewingBoxHtml(ctx);

    const scoutDispEl = $("amateurScoutDispatchBox");
    if (scoutDispEl && GM.Setup) {
      // [수정·감사] 정원 정본 = 시설(스카우트 본부) Lv 기준 — 표기·엔진·초기 배정 단일 소스
      const capFn =
        GM.Extensions && typeof GM.Extensions.getScoutDispatchCap === "function"
          ? GM.Extensions.getScoutDispatchCap(ctx)
          : clamp((ctx.scoutLevel || 1) + 2, 3, 7);
      const disp = ctx.scoutDispatch || {
        maxScouts: capFn,
        allocation: { HS_1: 1, HS_2: 0, HS_3: 1, UNIV: 1, IND: 0 }
      };
      const alloc = disp.allocation || { HS_1: 1, HS_2: 0, HS_3: 1, UNIV: 1, IND: 0 };
      const maxS = disp.maxScouts || capFn;
      const totS = GM.scoutAllocTotal(alloc); // [복잡도·감사6] 배정합 단일 출처
      scoutDispEl.innerHTML = `
        <div class="weekly-summary-banner" style="margin-bottom:12px; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px;">
          <div>
            <strong>아마추어 &amp; 독립리그 스카우트 팀 파견 배정 (9월 23일 드래프트 전 상시 운영)</strong>
            <span class="sep">·</span>
            <span id="scoutAllocLiveStatus" class="tnum" data-max-scouts="${maxS}">배정 인원: <strong>${totS} / ${maxS}명</strong> (잔여 ${Math.max(0, maxS - totS)}명 · 스카우트 Lv.${ctx.scoutLevel})</span>
            <span class="sep">·</span>
            <span class="tiny muted" title="스카우트 조사도가 높을수록 능력치 추정 오차(Fog of War)가 좁아집니다">파견된 리그 유망주의 조사도(%)는 <strong>날짜가 지날 때마다</strong> 상승합니다 (스카우트 1명당 하루 +1.25%p) — 시간이 지나야 추정 오차가 줄어듭니다.</span>
          </div>
          <div style="display:flex; flex-wrap:wrap; align-items:center; gap:8px;">
            <label class="tiny">고교 1학년 <input type="number" id="scDisp_HS1" class="num-input-xs tnum" min="0" max="5" value="${alloc.HS_1 || 0}">명</label>
            <label class="tiny">고교 2학년 <input type="number" id="scDisp_HS2" class="num-input-xs tnum" min="0" max="5" value="${alloc.HS_2 || 0}">명</label>
            <label class="tiny">고교 3학년 <input type="number" id="scDisp_HS3" class="num-input-xs tnum" min="0" max="5" value="${alloc.HS_3 || 0}">명</label>
            <label class="tiny">대학 리그 <input type="number" id="scDisp_UNIV" class="num-input-xs tnum" min="0" max="5" value="${alloc.UNIV || 0}">명</label>
            <label class="tiny">독립리그 <input type="number" id="scDisp_IND" class="num-input-xs tnum" min="0" max="5" value="${alloc.IND || 0}">명</label>
            <button type="button" class="btn-xs primary" id="btnApplyScoutDispatch">스카우트 파견 확정</button>
          </div>
        </div>
        <div class="table-wrap" style="margin-bottom:14px">
          <table class="gm-table compact">
            <thead>
              <tr><th>스카우트 담당 조직</th><th class="num">배정 인원</th><th class="num">담당 유망주</th><th class="num">평균 조사도</th><th>상태</th></tr>
            </thead>
            <tbody>${(() => {
              // [요청 4] 스카우트 팀 조직 구조를 명시적으로 보여준다
              // [복잡도·감사6] 그룹 분류는 GM.scoutGroupOf 단일 출처(엔진 일일 조사와 동일 규칙)
              const groupDefs = [
                { key: "HS_1", label: "고교 1학년" },
                { key: "HS_2", label: "고교 2학년" },
                { key: "HS_3", label: "고교 3학년 (드래프트반)" },
                { key: "UNIV", label: "대학 리그 (대2 얼리 · 대4 졸업예정)" },
                { key: "IND", label: "독립야구단 경기도리그" }
              ];
              return groupDefs
                .map((g) => {
                  const pool = (ctx.draftPool || []).filter((p) => GM.scoutGroupOf(p) === g.key);
                  const prog = pool.length
                    ? Math.round(pool.reduce((s, p) => s + (Number(p.scoutProgress) || 0), 0) / pool.length)
                    : 0;
                  const scouts = Number(alloc[g.key]) || 0;
                  const state =
                    scouts === 0
                      ? '<span class="text-bad">미파견 (조사 진척 없음)</span>'
                      : prog >= GM.SCOUT_EXACT_PCT
                        ? '<span class="text-good">정밀 조사 완료</span>'
                        : prog >= 50
                          ? "조사 진행 중"
                          : "착수 단계";
                  return `<tr><td>${g.label}</td><td class="tnum num">${scouts}명</td><td class="tnum num">${pool.length}명</td><td class="tnum num">${prog}%</td><td>${state}</td></tr>`;
                })
                .join("");
            })()}</tbody>
          </table>
        </div>
      `;
      const dispIds = ["scDisp_HS1", "scDisp_HS2", "scDisp_HS3", "scDisp_UNIV", "scDisp_IND"];
      const updateLiveAlloc = () => {
        const stEl = $("scoutAllocLiveStatus");
        if (!stEl) return;
        const sum = dispIds.reduce((s, id) => s + Math.max(0, Number(($(id) || {}).value) || 0), 0);
        const rem = maxS - sum;
        stEl.innerHTML =
          rem < 0
            ? `<span class="text-bad">배정 인원: <strong>${sum} / ${maxS}명</strong> (${Math.abs(rem)}명 초과!)</span>`
            : `배정 인원: <strong>${sum} / ${maxS}명</strong> (잔여 ${rem}명 · 스카우트 Lv.${ctx.scoutLevel})`;
      };
      dispIds.forEach((id) => {
        const inp = $(id);
        if (inp) inp.addEventListener("input", updateLiveAlloc);
      });
    }

    // 스카우트 추천 Top 6 유망주
    const recs = isDone ? [] : GM.Draft.getRecommendedPicks(ctx, userTeam.id, 6, activeRound);
    const recEl = $("draftRecGrid");
    if (recEl) {
      if (isDone) {
        recEl.innerHTML = `<div class="empty-box">금년도 전 라운드(1~${totalRounds}R) 공식 지명이 모두 완료되었습니다. 아래에서 미지명 육성선수를 추가 영입하거나 신인 입단 수만큼 기존 선수를 방출 정리하세요.</div>`;
      } else {
        recEl.innerHTML = recs
          .map((r, idx) => {
            const pObj = ctx.draftPool.find((x) => x.id === r.playerId);
            const origLabel =
              r.origin === "IND"
                ? `독립리그(${(pObj && pObj.indClubName) || "연천 미라클"})`
                : r.origin === "UNIV"
                  ? "대졸 예정"
                  : "고졸 예정";
            return `
            <div class="scout-card">
              <div class="scout-card-head">
                <span class="pos-code">${esc(r.pos)}</span>
                <strong>${esc(r.name)}</strong>
                <span class="muted">(${esc(origLabel)} · ${r.age}세 · ${pObj ? fmtHand(pObj) : ""})</span>
                <span class="scout-rank-tag">추천 ${idx + 1}순위</span>
              </div>
              <div class="scout-metrics tnum">
                <span><span class="it it-est">추정</span> OVR <strong class="est-val">${esc(fmtRange(r.ovrRange))}</strong></span>
                <span class="sep">·</span>
                <span>포텐셜 <strong class="est-val">${r.perceivedPot}</strong></span>
                <span class="sep">·</span>
                <span>종합점수: <strong>${r.totalScore}</strong> / 40</span>
              </div>
              <div class="scout-reason">${esc(r.reason)}</div>
              <div class="scout-actions">
                ${
                  canPickNow
                    ? isUserOnTheClock
                      ? `<button type="button" class="btn-sm primary" data-draft-pick="${esc(r.playerId)}">${activeRound}라운드 직접 지명</button>`
                      : `<button type="button" class="btn-sm" disabled>우리 구단 차례 대기</button>`
                    : `<span class="tiny muted">9월 23일부터 지명 가능</span>`
                }
                <button type="button" class="btn-sm ghost" data-player-modal="${esc(r.playerId)}" data-pool="draft">스카우트 리포트</button>
              </div>
            </div>
          `;
          })
          .join("");
      }
    }

    renderMyDraftBoardHtml(ctx, { isDone, canPickNow, nextRound: activeRound, isUserOnTheClock });
    renderDraftPoolTableHtml(ctx, { isDone, canPickNow, nextRound: activeRound, isUserOnTheClock, posFilter: activePos });

    // [T3 조각 10] 유망주 보드 — 기록실에서 승격된 아마추어 랭킹·해외 풀 (공용 빌더 재사용 — 마크업 중복 0)
    const boardAmEl = $("boardAmateurBox");
    if (boardAmEl) boardAmEl.innerHTML = buildAmateurRankingHtml();
    const boardNpbEl = $("boardNpbBox");
    if (boardNpbEl) boardNpbEl.innerHTML = buildNpbPoolHtml();

    renderDraftMyPicksLogHtml(ctx, state);
  }

  function salaryGapBarHtml(salary, fair) {
    if (!fair) return "";
    const pct = Math.max(-100, Math.min(100, ((salary - fair) / fair) * 100));
    if (Math.abs(pct) < 1) return "";
    const w = Math.max(6, Math.min(50, Math.abs(pct) / 2));
    const over = pct >= 0;
    return `<span class="gap-bar" role="img" aria-label="연봉이 적정가보다 ${Math.abs(Math.round(pct))}% ${over ? "높음" : "낮음"}"><span class="gap-mid"></span><span class="gap-fill ${over ? "over" : "under"}" style="width:${w.toFixed(1)}%;${over ? "left:50%" : "right:50%"}"></span></span>`;
  }

  function renderSalarySubPanel() {
    const STATE = B().STATE;
    applySalaryFace();
    const ctx = STATE.ctx;
    const userTeam = ctx.getUserTeam();
    const winBanner = $("salaryWindowBanner");
    const m = Number(String(ctx.currentDate || "").slice(5, 7)) || 0;
    const inWin = m === 11 || m === 12 || m === 1;
    const done = Boolean(ctx.salaryRenewedYear === ctx.currentYear || (STATE.lastSalaryReport && STATE.lastSalaryReport.year === ctx.currentYear));
    const salRunBtn = $("btnRunSalaryRenewals");
    if (salRunBtn) salRunBtn.disabled = !inWin || done;
    if (winBanner) {
      const salBudget = userTeam.getAvailableBudget();
      const salCapLimit = GM.getSalaryCap ? GM.getSalaryCap(ctx.currentYear) : 1371165;
      const salCapUsed = typeof userTeam.getSalaryCapTotal === "function" ? userTeam.getSalaryCapTotal() : userTeam.getTotalPayroll();
      const salCapRem = salCapLimit - salCapUsed;
      const salFinStrip = `<div class="tiny tnum" style="margin-top:6px;padding-top:6px;border-top:1px solid var(--border);display:flex;flex-wrap:wrap;gap:10px"><span>여유 예산 <strong>${fmtMoney(salBudget)}</strong></span><span>샐러리캡 <strong>${fmtMoney(salCapUsed)}</strong> / ${fmtMoney(salCapLimit)}</span><span>잔여 캡 <strong class="${salCapRem < 0 ? "text-bad" : "text-good"}">${salCapRem >= 0 ? fmtMoney(salCapRem) : `-${fmtMoney(Math.abs(salCapRem))} 초과`}</strong></span></div>`;
      if (!inWin) {
        winBanner.innerHTML = `<div class="weekly-summary-banner" style="border-left:4px solid var(--warn)"><strong>비시즌 전용 (11월~1월)</strong> — 현재(${esc(ctx.currentDate)})는 정규시즌 중이라 적정 연봉을 미리 검토만 할 수 있습니다. 실제 연봉 재계약 일괄 실행은 비시즌에 열립니다.${salFinStrip}</div>`;
      } else if (done) {
        winBanner.innerHTML = `<div class="weekly-summary-banner"><strong>이번 비시즌 연봉 재계약 완료</strong> — 정책·일괄 면에서 결과 리포트를 다시 확인할 수 있습니다.${salFinStrip}</div>`;
      } else {
        winBanner.innerHTML = `<div class="weekly-summary-banner"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><span><strong>연봉 재계약 진행 중 (11월~1월)</strong> — 선수별 제시액을 조정한 뒤 <strong>정책 · 일괄</strong> 면에서 일괄 실행하세요.</span><button type="button" class="btn-xs primary" data-salary-face="policy">정책 · 일괄 실행으로 이동</button></div>${salFinStrip}</div>`;
      }
    }
    const domesticPlayers = userTeam
      .getAllPlayers()
      .filter((p) => p.nationality === "KOR" && (p.contractYears || 1) <= 1)
      .sort((a, b) => b.salary - a.salary);

    // [복잡도 2차-12·승인] 요약 면 재편 — 1군은 상시 표, 2군·육성·복무는 접힘(요약 1줄 상시 · 헌법③). 행·입력 id·엔진 경로 불변.
    const salaryRowHtml = (p) => {
      const rawFair = GM.Offseason.calculateFairSalary(p);
      // [수정·감사6] NEGOTIATOR 5% 할인(processSalaryRenewals와 동일식) 반영 — 프리필·표시·괴리 기준이 실제 적용액과 일치
      const negDisc =
        (ctx.gmProfile && ctx.gmProfile.trait === "NEGOTIATOR") || ctx.negotiationDiscount > 0
          ? ctx.negotiationDiscount || 0.05
          : 0;
      const minSal = GM.getMinSalary ? GM.getMinSalary(ctx.currentYear) : 3000;
      const fair = negDisc > 0 ? Math.max(minSal, Math.round((rawFair * (1 - negDisc)) / 100) * 100) : rawFair;
      const curOffer =
        STATE.userSalaryOffers[p.id] != null
          ? STATE.userSalaryOffers[p.id]
          : STATE.userSalaryPolicy === "GENEROUS"
            ? Math.round((fair * 1.06) / 100) * 100
            : STATE.userSalaryPolicy === "AUSTERITY"
              ? Math.max(minSal, Math.round((fair * 0.80) / 100) * 100)
              : fair;
      const diff = curOffer - p.salary;
      // [복잡도 2차-12] FA 자격(faYears ≥ 7/8)은 엔진(processSalaryRenewals 3단계)이 이 표를 건너뛴다 — 배지 1개로 표시 정합(입력 잠금은 하지 않음)
      const reqFa = p.origin === "UNIV" ? 7 : 8;
      const faBadge =
        (p.faYears || 0) >= reqFa
          ? ` <span class="inline-tag" title="FA 자격 취득 대상 — 이 표의 제시액은 반영되지 않습니다(FA 시장에서 처리)">FA 처리 대상</span>`
          : "";
      return `
        <tr>
          <td><span class="pos-code pos-${p.type}">${esc(p.pos)}</span></td>
          <td><strong>${esc(p.name)}</strong> (${p.age}세 · ${esc(fmtHand(p))} · ${esc(statusLabel(p.status))})${faBadge}</td>
          <td class="tnum font-bold">${p.getWar().toFixed(2)}</td>
          <td class="tnum">${fmtMoney(p.salary)}</td>
          <td class="tnum">${fmtMoney(fair)}</td>
          <td>
            <input type="number" class="num-input tnum" step="0.1" min="${minSal / 10000}" value="${toEokNum(curOffer)}" data-salary-input="${p.id}" id="salaryOffer_${esc(p.id)}" name="salaryOffer" aria-label="${esc(p.name)} 연봉 제시액(억)"> 억
          </td>
          <td class="tnum ${diff >= 0 ? "text-good" : "text-bad"}">${diff >= 0 ? "+" : ""}${fmtMoney(diff)}${salaryGapBarHtml(p.salary, fair)}</td>
        </tr>
      `;
    };
    const firstTeamPlayers = domesticPlayers.filter((p) => p.status === "1GUN");
    const futuresPlayers = domesticPlayers.filter((p) => p.status !== "1GUN");
    const tbody = $("salaryTableBody");
    if (tbody) tbody.innerHTML = firstTeamPlayers.map(salaryRowHtml).join("");
    const tbodyFutures = $("salaryTableBodyFutures");
    if (tbodyFutures) {
      tbodyFutures.innerHTML = futuresPlayers.map(salaryRowHtml).join("") || `<tr><td colspan="7" class="empty-cell">2군·육성·복무 국내 선수가 없습니다.</td></tr>`;
    }
    const futuresSummary = $("salaryFuturesSummary");
    if (futuresSummary) futuresSummary.textContent = `2군·육성·복무 ${futuresPlayers.length}명 — 정책 프리셋으로 일괄 처리`;

    const repEl = $("salaryResultReport");
    if (repEl) {
      const rep = STATE.lastSalaryReport;
      if (!rep) {
        repEl.innerHTML = `<div class="empty-box">제시액을 조정한 뒤 <strong>'전 구단 연봉 재계약 일괄 실행'</strong> 버튼을 누르세요. 과도한 삭감 시 연봉 조정 위원회 또는 스프링캠프 불참 이벤트가 발생합니다.</div>`;
      } else {
        const uSum = rep.userTeamRenewal || {};
        const arbResults = (STATE.ctx && STATE.ctx.arbitrationResults) || [];
        repEl.innerHTML = `
          <div class="report-box">
            <div><strong>연봉 재계약 완료:</strong> 총 ${uSum.renewedCount || 0}명 계약 갱신 · 페이롤 변동 <span class="tnum">${fmtMoney(uSum.payrollDelta || 0)}</span></div>
            <div><strong>연봉 중재 신청:</strong> ${rep.arbitrationCases.length}건 (신청 마감 1/10 · 1월 23일 판정 마감 · 1/24 연봉 확정 마감) · <strong>스프링캠프 불참:</strong> ${rep.holdoutEvents.length}건${rep.holdoutEvents.length ? ` · 보류수당 총 ${fmtMoney(rep.holdoutEvents.reduce((s, h) => s + (h.allowanceManwon || 0), 0))} (62일 · 약정 연봉 공제)` : ""}</div>
            ${
              // [복잡도·감사6] 조정 대기·판정 목록 최대 8줄 → details 접힘(요약 상시 2줄 유지, 행 텍스트 그대로)
              rep.arbitrationCases.length || arbResults.length
                ? `<details class="front-deep"><summary><span class="tiny">중재 대기 ${rep.arbitrationCases.length}건 · 1/23 판정 ${arbResults.length}건</span></summary><div style="margin-top:6px">
            ${rep.arbitrationCases
              .slice(0, 4)
              .map(
                (c) =>
                  `<div class="tiny" style="margin-top:4px">· [조정위/${esc(c.teamName)}] ${esc(c.playerName)}(${c.pos}): 구단 ${fmtMoney(c.clubOffer)} vs 요구 ${fmtMoney(c.playerDemand)} → <strong>판정 대기 (잠정 ${fmtMoney(c.clubOffer)})</strong></div>`
              )
              .join("")}
            ${arbResults
              .slice(0, 4)
              .map(
                (c) =>
                  `<div class="tiny" style="margin-top:4px">· [1/30 판정 · ${esc(c.teamName)}] ${esc(c.playerName)}(${c.pos}): <strong>${c.status === "INVALID_MULTIYEAR" ? `무효 (다년 전환)` : `${c.winner === "PLAYER" ? "선수 승" : "구단 승"} (${fmtMoney(c.finalSalary)})`}</strong></div>`
              )
              .join("")}
          </div></details>`
                : ""
            }
          </div>
        `;
      }
    }
  }

  function renderCampSubPanel() {
    const STATE = B().STATE;
    const ctx = STATE.ctx;
    const userTeam = ctx.getUserTeam();
    const staff = userTeam.coachingStaff || {};
    const cands = GM.SpringCamp.getCoachingCandidates(STATE.ctx); // [보강 5안] 은퇴 선수 지도자 후보 포함

    const mgrSel = $("campMgrSelect");
    const pitSel = $("campPitSelect");
    const hitSel = $("campHitSelect");

    // [수정] '현 스태프 유지' 기본 옵션 — 기존엔 후보 1번이 기본 선택이라, 폼을 만지지 않고 확정만 눌러도
    //  감독·코치가 후보로 교체됐다(실명 시드 감독이 통째로 갈아치워지는 사고).
    const keepOpt = (label) => {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = `— ${label} —`;
      return opt;
    };
    if (mgrSel) {
      const prevMgr = mgrSel.value;
      mgrSel.innerHTML = "";
      mgrSel.appendChild(keepOpt(`현 감독 유지${staff.manager ? ` (${staff.manager.name})` : ""}`));
      cands.managers.forEach((m) => {
        const opt = document.createElement("option");
        opt.value = m.name;
        // [복잡도 2차-15·승인] 옵션 축약(평균 58자→~35자) — 서술문 제거, 효과 수치(괄호)만 유지. desc 소비처는 이 셀렉트 1곳뿐.
        const eff = (String(m.desc || "").match(/\(([^)]+)\)\s*$/) || [])[1];
        const internalTag = m.internalPromotion === true ? "[내부 승격 · 신뢰 +4] " : "";
        opt.textContent = `${internalTag}${m.name} (${m.label} · 연봉 ${fmtMoney(m.salary)})${eff ? ` · ${eff}` : ""}`;
        mgrSel.appendChild(opt);
      });
      if (prevMgr && [...mgrSel.options].some((o) => o.value === prevMgr)) mgrSel.value = prevMgr;
    }
    if (pitSel) {
      const prevPit = pitSel.value;
      pitSel.innerHTML = "";
      pitSel.appendChild(keepOpt(`현 투수코치 유지${staff.pitchingCoach ? ` (${staff.pitchingCoach.name})` : ""}`));
      cands.pitchingCoaches.forEach((c) => {
        const opt = document.createElement("option");
        opt.value = c.name;
        opt.textContent = `${c.name} (중점: ${c.specialty} · 훈련+${Math.round((c.trainBonus - 1) * 100)}% · 연봉 ${fmtMoney(c.salary)})`;
        pitSel.appendChild(opt);
      });
      if (prevPit && [...pitSel.options].some((o) => o.value === prevPit)) pitSel.value = prevPit;
    }
    if (hitSel) {
      const prevHit = hitSel.value;
      hitSel.innerHTML = "";
      hitSel.appendChild(keepOpt(`현 타격코치 유지${staff.hittingCoach ? ` (${staff.hittingCoach.name})` : ""}`));
      cands.hittingCoaches.forEach((c) => {
        const opt = document.createElement("option");
        opt.value = c.name;
        opt.textContent = `${c.name} (중점: ${c.specialty} · 훈련+${Math.round((c.trainBonus - 1) * 100)}% · 연봉 ${fmtMoney(c.salary)})`;
        hitSel.appendChild(opt);
      });
      if (prevHit && [...hitSel.options].some((o) => o.value === prevHit)) hitSel.value = prevHit;
    }

    const syn = GM.Extensions && typeof GM.Extensions.getCoachingSynergyReport === "function"
      ? GM.Extensions.getCoachingSynergyReport(ctx, userTeam.id)
      : null;
    const aut = GM.Extensions && typeof GM.Extensions.getStaffAutonomy === "function"
      ? GM.Extensions.getStaffAutonomy(ctx)
      : null;
    const synTrust = aut ? Number(aut.trust) : null;
    const synTierLabel = aut ? aut.tierLabel : "";
    const synergyLine = syn
      ? `<div class="tiny" style="margin-top:6px">
          <span class="it it-fact">코치 시너지</span>
          투수 <strong class="tnum">×${syn.effectivePitchMul.toFixed(2)}</strong>
          · 타자 <strong class="tnum">×${syn.effectiveHitMul.toFixed(2)}</strong>
          · 수비 <strong class="tnum">×${syn.effectiveDefMul.toFixed(2)}</strong>
          <span class="sep">·</span>
          보강 추천: <strong>${esc(syn.recommendedRoleLabel || "-")}</strong>
          ${aut ? `<span class="sep">·</span> 현장 신뢰도 <strong class="tnum">${synTrust}/100</strong> (${esc(synTierLabel)})${synTrust < 35 ? ` <span class="it it-est">외부 코치 선임 비용 +15% 저항 중</span>` : ""}` : ""}
        </div>`
      : "";

    $("currentStaffSummary").innerHTML = `
      <div>
        <span>현 감독: <strong>${esc(staff.manager ? staff.manager.name : "-")}</strong> (${esc(staff.manager ? staff.manager.style : "-")})</span>
        <span class="sep">·</span>
        <span>투수코치: <strong>${esc(staff.pitchingCoach ? staff.pitchingCoach.name : "-")}</strong></span>
        <span class="sep">·</span>
        <span>타격코치: <strong>${esc(staff.hittingCoach ? staff.hittingCoach.name : "-")}</strong></span>
      </div>
      ${synergyLine}
    `;

    // [요청] 전 직책 코치 임명 — coaches[] 전 슬롯(감독·파생 투수/타격 제외) 교체 선임 + v2 코치 유출/유입/인사 이동/은퇴 연수 보드
    const fullStaffEl = $("fullStaffAppointBox");
    if (fullStaffEl) {
      const allCoaches = Array.isArray(staff.coaches) ? staff.coaches : [];
      const visible = allCoaches
        .map((c, i) => ({ c, i }))
        .filter(({ c }) => !((c.role === "pitching" && staff.pitchingCoach) || (c.role === "hitting" && staff.hittingCoach)));
      const STAFF_GROUPS = [["1군", "1군 코치진"], ["2군", "2군"], ["육성/재활", "육성 · 재활군"]];

      const pendingOutflows = (ctx.coachMarket && Array.isArray(ctx.coachMarket.pendingOutflows) ? ctx.coachMarket.pendingOutflows : [])
        .filter((o) => o && !o.resolved);
      const SOURCE_ORDER = { TRAINEE_RETURN: 0, RETIRED_LEGEND: 1, FA: 2, POACH_TARGET: 3 };
      const rawPool = GM.SpringCamp && typeof GM.SpringCamp.getCoachMarketPool === "function"
        ? GM.SpringCamp.getCoachMarketPool(ctx)
        : [];
      const marketPool = rawPool
        .slice()
        .sort((a, b) => (SOURCE_ORDER[a.source] ?? 9) - (SOURCE_ORDER[b.source] ?? 9))
        .slice(0, 8);
      const retCands = GM.SpringCamp && typeof GM.SpringCamp.getRetirementTraineeCandidates === "function"
        ? GM.SpringCamp.getRetirementTraineeCandidates(ctx)
        : [];
      const trainingList = (Array.isArray(ctx.coachTrainees) ? ctx.coachTrainees : []).filter((t) => t && t.status === "TRAINING");
      const coachHist = ctx.coachMarket && Array.isArray(ctx.coachMarket.history) ? ctx.coachMarket.history.slice(0, 4) : [];

      const outflowHtml = pendingOutflows.length
        ? `<div class="report-box" style="margin-top:10px;border-left:4px solid var(--est)">
            <div style="font-weight:700;font-size:13.5px;margin-bottom:6px">코치 유출 오퍼 대기 (${pendingOutflows.length}건)</div>
            <div style="display:grid;gap:6px">
              ${pendingOutflows
                .map((o) => {
                  const reasonLabel = o.reasonType === "FRICTION" ? "현장 마찰 이탈" : "스카우트 오퍼";
                  const retSal = Number(o.retainSalary) || 0;
                  return `
                    <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;border:1px solid var(--border);border-radius:8px;padding:6px 8px">
                      <div class="tiny">
                        <strong>${esc(o.coachName)}</strong> <span class="muted">(${esc(o.title || "-")})</span>
                        · 영입 구단: <strong>${esc(o.targetTeamName || "-")}</strong>
                        · 제안 연봉 <span class="tnum">${fmtMoney(o.offeredSalary)}</span>
                        · <span class="it it-est">${esc(reasonLabel)}</span>
                        ${o.unretainable ? ` <span class="muted">(신뢰 20 미만 · 잔류 불가)</span>` : ""}
                      </div>
                      <div style="display:flex;gap:6px;flex-wrap:wrap">
                        <button type="button" class="btn-xs ghost" data-resolve-coach-outflow="${esc(o.id)}:RETAIN" ${o.unretainable ? "disabled" : ""}>연봉 매칭 잔류 (${retSal}만)</button>
                        <button type="button" class="btn-xs ghost" data-resolve-coach-outflow="${esc(o.id)}:ALLOW">이적 허용</button>
                      </div>
                    </div>`;
                })
                .join("")}
            </div>
          </div>`
        : "";

      const internalMoveHtml = allCoaches.length >= 2
        ? `<div class="report-box" style="margin-top:10px">
            <div style="font-weight:700;font-size:13.5px;margin-bottom:6px">구단 내 보직 이동 · 승격</div>
            <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px">
              <select id="coachMoveFromSel" class="gm-select" aria-label="출발 코치 슬롯">
                ${allCoaches.map((c, i) => `<option value="${i}">${esc(c.group || "")} ${esc(c.title || "")} · ${esc(c.name || "-")}</option>`).join("")}
              </select>
              <span class="tiny muted">→</span>
              <select id="coachMoveToSel" class="gm-select" aria-label="도착 코치 슬롯">
                ${allCoaches.map((c, i) => `<option value="${i}"${i === 1 ? " selected" : ""}>${esc(c.group || "")} ${esc(c.title || "")} · ${esc(c.name || "-")}</option>`).join("")}
              </select>
              <button type="button" class="btn-xs ghost" data-transfer-coach-internal="1">인사 이동 실행</button>
            </div>
            <div class="tiny muted" style="margin-top:4px">2군/육성→1군 승격 +2 · 수평 0 · 1군→2군 강등 -3</div>
          </div>`
        : "";

      const slotOptsHtml = visible
        .map(({ c, i }) => `<option value="${i}">${esc(c.group || "")} ${esc(c.title || "")} (${esc(c.name || "-")})</option>`)
        .join("");

      const marketHtml = `
        <div class="report-box" style="margin-top:10px">
          <div style="font-weight:700;font-size:13.5px;margin-bottom:6px">코치 영입(유입) 이적시장 (${marketPool.length}명)</div>
          ${marketPool.length
            ? `<div style="display:grid;gap:6px">
                ${marketPool
                  .map((c, idx) => {
                    const tagClass = c.source === "TRAINEE_RETURN" || c.source === "RETIRED_LEGEND" ? "it-fact" : "it-est";
                    const buyoutText = c.buyout > 0 ? ` · 보상금 <span class="tnum">${fmtMoney(c.buyout)}</span>` : "";
                    return `
                      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;border:1px solid var(--border);border-radius:8px;padding:6px 8px">
                        <div class="tiny" style="min-width:0">
                          <span class="it ${tagClass}">${esc(c.sourceLabel || "-")}</span>
                          <strong>${esc(c.name)}</strong>
                          <span class="muted">· ${esc(c.flavor || "-")}${c.overseasTrained ? " · 해외연수" : ""} · 연봉 <span class="tnum">${fmtMoney(c.salary)}</span>${buyoutText}</span>
                        </div>
                        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                          <select id="coachRecruitSlot_${idx}" class="gm-select" aria-label="${esc(c.name)} 배치 슬롯">${slotOptsHtml}</select>
                          <button type="button" class="btn-xs ghost" data-recruit-coach-market="${esc(c.id)}:${idx}" ${!visible.length ? "disabled" : ""}>영입</button>
                        </div>
                      </div>`;
                  })
                  .join("")}
              </div>`
            : `<div class="tiny muted">현재 영입 가능한 시장 후보가 없습니다.</div>`}
        </div>`;

      const traineeHtml = retCands.length || trainingList.length
        ? `<div class="report-box" style="margin-top:10px">
            <div style="font-weight:700;font-size:13.5px;margin-bottom:6px">은퇴 선수 코치 연수</div>
            ${retCands.length
              ? `<div style="display:grid;gap:6px">
                  ${retCands
                    .map(
                      (r) => `
                        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;border:1px solid var(--border);border-radius:8px;padding:6px 8px">
                          <div class="tiny">
                            <strong>${esc(r.name)}</strong>
                            <span class="muted">(${esc(r.pos || "-")} · 통산 WAR <span class="tnum">${(Number(r.war) || 0).toFixed(1)}</span>)</span>
                          </div>
                          <div style="display:flex;gap:6px;flex-wrap:wrap">
                            <button type="button" class="btn-xs ghost" data-offer-coach-training="${esc(r.id)}:DOMESTIC">국내 연수 3천만 (+2)</button>
                            <button type="button" class="btn-xs ghost" data-offer-coach-training="${esc(r.id)}:OVERSEAS">해외 연수 8천만 (+4)</button>
                          </div>
                        </div>`
                    )
                    .join("")}
                </div>`
              : ""}
            ${trainingList.length
              ? `<div class="tiny muted" style="margin-top:${retCands.length ? "6px" : "0"}">연수 진행 중: ${trainingList
                  .map((t) => `${esc(t.name)} (${t.track === "OVERSEAS" ? "해외 연수" : "국내 연수"} · ${Number(t.returnYear) || "-"}년 복귀 예정)`)
                  .join(" · ")}</div>`
              : ""}
          </div>`
        : "";

      const historyHtml = coachHist.length
        ? `<div class="report-box" style="margin-top:10px">
            <div style="font-weight:700;font-size:13.5px;margin-bottom:4px">최근 코치 이동 이력</div>
            <div class="tiny muted">
              ${coachHist
                .map((h) => `<div style="margin-top:2px"><span class="tnum">[${esc(h.date || String(h.year || "-"))}]</span> ${esc(h.summary || "-")}</div>`)
                .join("")}
            </div>
          </div>`
        : "";

      fullStaffEl.innerHTML = `
        <div class="panel" style="margin-bottom:0">
          <h3 style="font-size:14.5px;margin:0 0 6px">1-2. 전 직책 코치 임명 — 1군 · 2군 · 육성 (${visible.length}개 직책)</h3>
          <div class="tiny muted" style="margin-bottom:4px">감독·투수/타격 코치는 위 1번 폼에서, 나머지 전 직책은 여기서 교체 선임합니다. 후보 연봉 증액분은 여유 예산에서 차감됩니다. (여유 예산: ${fmtMoney(userTeam.getAvailableBudget())})</div>
          ${STAFF_GROUPS.map(([key, label]) => {
            const list = visible.filter(({ c }) => c.group === key);
            if (!list.length) return "";
            return `
              <div class="tiny muted" style="margin:8px 0 4px;font-weight:700">${esc(label)} (${list.length})</div>
              <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:6px">
                ${list
                  .map(
                    ({ c, i }) => `
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;border:1px solid var(--border);border-radius:8px;padding:6px 8px">
                    <!-- [복잡도 2차-15] 카드 4줄→2줄 압축 — 직책·이름·연봉·특성 한 줄(말줄임 대신 title 병기), 버튼 우측 유지 -->
                    <div style="min-width:0;font-size:13.5px" title="${esc(c.title)} · 특성 ${esc(coachTraitText(c))}">
                      <strong>${esc(c.name)}</strong>
                      <span class="tiny muted">· ${esc(c.title)} · <span class="tnum">${fmtMoney(c.salary)}</span> · 특성 ${esc(coachTraitText(c))}</span>
                    </div>
                    <button type="button" class="btn-xs ghost" data-appoint-coach="${i}">교체 선임</button>
                  </div>`
                  )
                  .join("")}
              </div>`;
          }).join("")}
          ${outflowHtml}
          ${internalMoveHtml}
          ${marketHtml}
          ${traineeHtml}
          ${historyHtml}
        </div>`;
    }

    GM.UIMarket && GM.UIMarket.renderOverseasBox && GM.UIMarket.renderOverseasBox($("offseasonOverseasBox"), "OFFSEASON");

    const campRepEl = $("campResultReport");
    const btnRunCamp = $("btnRunSpringCamp");
    const activeCamp = ctx.activeSpringCamp && ctx.activeSpringCamp.year === ctx.currentYear ? ctx.activeSpringCamp : null;

    if (btnRunCamp) {
      if (activeCamp && activeCamp.status === "IN_PROGRESS") {
        btnRunCamp.disabled = true;
        btnRunCamp.textContent = `스프링캠프 진행 중 (${activeCamp.progressDays}/${activeCamp.durationDays}일차)`;
      } else if (activeCamp && activeCamp.status === "COMPLETED") {
        btnRunCamp.disabled = true;
        btnRunCamp.textContent = `${ctx.currentYear}시즌 스프링캠프 완료`;
      } else {
        btnRunCamp.disabled = false;
        btnRunCamp.textContent = "스프링캠프 출발 (14일 전지훈련 시작)";
      }
    }

    if (campRepEl) {
      if (activeCamp && activeCamp.status === "IN_PROGRESS") {
        const pct = Math.min(100, Math.round((activeCamp.progressDays / activeCamp.durationDays) * 100));
        const remDays = Math.max(1, activeCamp.durationDays - activeCamp.progressDays);
        campRepEl.innerHTML = `
          <div class="report-box" style="border-left:4px solid var(--est)">
            <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px">
              <div>
                <strong style="font-size:15px">[${esc(activeCamp.locationName)}] 스프링캠프 전지훈련 진행 중 (${activeCamp.progressDays} / ${activeCamp.durationDays}일차 · ${pct}%)</strong>
                <div class="tiny muted" style="margin-top:3px">
                  출발일: <strong>${esc(activeCamp.startDate)}</strong> · 귀국 및 결과 발표 예정일: <strong>${esc(activeCamp.endDate)}</strong> (잔여 ${remDays}일)
                </div>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                <button type="button" class="btn-xs ghost" data-camp-advance-days="1">캠프 +1일 진행</button>
                <button type="button" class="btn-xs primary" data-camp-advance-days="${remDays}">캠프 귀국일까지 진행 (+${remDays}일 · 훈련 결과 확인)</button>
              </div>
            </div>
            <div style="margin:10px 0;height:8px;background:var(--surface-subtle);border-radius:999px;overflow:hidden">
              <div style="width:${pct}%;height:100%;background:linear-gradient(90deg,var(--est),var(--good));transition:width 0.25s"></div>
            </div>
            <div class="tiny">
              ${(activeCamp.dailyLogs || [])
                .slice(-5)
                .map((lg) => `<div style="margin-top:3px">· ${esc(lg)}</div>`)
                .join("")}
            </div>
          </div>
        `;
      } else {
        // [감사] 작년 보고서가 새해 캠프 탭에 "최종 결과"로 남지 않게 연도 검사(알림함 1462행과 동일 기준)
        const rep =
          (activeCamp && activeCamp.report) ||
          (ctx.lastCampReport && Number(ctx.lastCampReport.year) === Number(ctx.currentYear) ? ctx.lastCampReport : null) ||
          (STATE.lastCampReport && Number(STATE.lastCampReport.year) === Number(ctx.currentYear) ? STATE.lastCampReport : null);
        if (!rep || !rep.userCampReport) {
          campRepEl.innerHTML = `<div class="empty-box">코치진 인선과 캠프지를 선택한 뒤 <strong>'스프링캠프 출발 (14일 전지훈련 시작)'</strong> 버튼을 누르세요. 출발 후 <strong>14일간의 캠프 일정</strong>이 진행된 뒤 최종 훈련 성과를 확인합니다.</div>`;
        } else {
          const u = rep.userCampReport;
          campRepEl.innerHTML = campResultChartHtml(u, activeCamp);
        }
      }
    }
  }

  function campResultChartHtml(u, activeCamp) {
    const growers = Array.isArray(u.topGrowers) ? u.topGrowers.slice(0, 6) : [];
    const maxGain = Math.max(1, ...growers.map((g) => g.totalStatGain || 0));
    const rows = growers
      .map((g, i) => {
        const pct = Math.max(4, Math.round(((g.totalStatGain || 0) / maxGain) * 100));
        return `
        <div class="camp-chart-row">
          <div class="camp-chart-label" title="${esc(g.name)} (${esc(g.pos)}, ${g.age ?? "-"}세) · 현 OVR ${g.newTrueOvr ?? "-"}${g.pitchMasteryGain ? ` · 구종숙련 +${g.pitchMasteryGain}` : ""}">${i === 0 ? `<span class="camp-chart-mvp-badge">MVP</span>` : ""}${esc(g.name)} <span class="tiny muted">${esc(g.pos)}</span></div>
          <div class="camp-chart-track"><div class="camp-chart-bar${i === 0 ? " mvp" : ""}" style="width:${pct}%"></div></div>
          <div class="camp-chart-val tnum">▲ +${g.totalStatGain || 0}</div>
        </div>`;
      })
      .join("");
    return `
      <div class="report-box" style="border-left:4px solid var(--good)">
        <strong>14일 스프링캠프 전지훈련 최종 결과</strong>
        <div class="tiny muted" style="margin-top:2px">${esc(u.locationName)} · 집행 비용 ${fmtMoney(u.cost)}${activeCamp ? ` · 기간 ${esc(activeCamp.startDate)} ~ ${esc(activeCamp.endDate)}` : ""}</div>
        <div class="tiny" style="margin-top:10px;font-weight:700;color:var(--text-main)">선수별 능력치 상승 TOP ${growers.length}</div>
        <div class="camp-chart">${rows || `<div class="tiny muted">이번 캠프에서 눈에 띄는 능력치 상승이 없었습니다.</div>`}</div>
        ${(u.newPitchUnlocked || []).length ? `<div style="margin-top:8px">· <strong>신구종 장착 투수:</strong> ${(u.newPitchUnlocked || []).map((np) => `${esc(np.name)}(${np.pitchKey} 숙련 ${np.mastery})`).join(", ")}</div>` : ""}
        ${(u.campInjuries || []).length ? `<div class="text-bad" style="margin-top:4px">· <strong>캠프 부상자:</strong> ${(u.campInjuries || []).map((ij) => `${esc(ij.name)}(${ij.label}, ${ij.weeksLeft}주)`).join(", ")}</div>` : `<div class="text-good" style="margin-top:4px">· 부상자 없이 전원 건강한 상태로 14일간의 캠프를 완주했습니다!</div>`}
      </div>`;
  }
  GM.UIOffseason = {
    renderYouthViewingBoxHtml,
    getUserEstOverallPick,
    formatDraftAvailBadge,
    formatDraftValueBadge,
    renderMyDraftBoardHtml,
    renderDraftPoolTableHtml,
    renderDraftMyPicksLogHtml,
    renderDraftSubPanel,
    salaryGapBarHtml,
    renderSalarySubPanel,
    renderCampSubPanel,
    campResultChartHtml
  };
})(typeof window !== "undefined" ? window : globalThis);
