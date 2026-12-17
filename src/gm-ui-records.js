/**
 * KBO 단장 모드 — 기록실 · 시즌 회고 · 명예의 전당 UI 서브모듈 (KBO_GM.UIRecords)
 * 공용 헬퍼는 실행 시점에 window.KBO_GM.UIBridge를 통해 참조한다.
 */
(function (root) {
  "use strict";
  const GM = (root.KBO_GM = root.KBO_GM || {});
  const B = () => GM.UIBridge || {};
  const $ = (id) => B().$(id);
  const esc = (s) => B().esc(s);
  const fmtMoney = (m) => B().fmtMoney(m);
  const recordSortHeadHtml = (key, label) => B().recordSortHeadHtml(key, label);
  const archiveBestWeek = (ctx, year) => (B().archiveBestWeek ? B().archiveBestWeek(ctx, year) : null);
  const archiveMilestones = (ctx, year, limit) => (B().archiveMilestones ? B().archiveMilestones(ctx, year, limit) : []);

  /** [영구결번·명예의 전당] 단장실 홈 비차단 알림 배너 */
  function renderHonorNoticeBanner() {
    const STATE = B().STATE;
    const el = $("honorNoticeBanner");
    const ctx = STATE.ctx;
    if (!el || !ctx || !GM.Legacy) return;
    const pending = (Array.isArray(ctx.pendingHonors) ? ctx.pendingHonors : []).filter(
      (h) => h && (!h.teamId || h.teamId === ctx.userTeamId)
    );
    const cands = typeof GM.Legacy.getHofCandidates === "function" ? GM.Legacy.getHofCandidates(ctx, ctx.userTeamId) : { inductable: [] };
    const inductable = cands.inductable || [];
    if (!pending.length && !inductable.length) {
      el.hidden = true;
      el.innerHTML = "";
      return;
    }
    const parts = [];
    if (pending.length) {
      const first = pending[0];
      const numTxt = Number.isInteger(first.number) ? `(#${first.number})` : "";
      const rest = pending.length > 1 ? ` 외 ${pending.length - 1}명` : "";
      parts.push(`<strong>[은퇴 예우 대기]</strong> ${esc(first.name)}${numTxt}${rest} — 영구결번·은퇴식 결정 필요`);
    }
    if (inductable.length) {
      parts.push(`<strong>[명예의 전당]</strong> 헌액 가능 레전드 ${inductable.length}명`);
    }
    el.hidden = false;
    el.innerHTML = `
      <div>${parts.join(" &nbsp;·&nbsp; ")}</div>
      <button type="button" class="btn btn-sm btn-primary" data-goto-hall="1">명예의 전당 이동 →</button>
    `;
  }

  /** 시즌 회고 카드 — '이번 시즌의 순간들' (스트립 아카이브 선별 ≤3·날짜순). 아카이브가 비면 숨김(구세이브 호환) */
  function seasonMomentsHtml(ctx, r) {
    const items = [];
    const best = archiveBestWeek(ctx, r.year);
    if (best) items.push({ d: best.date, t: `최고의 한 주 ${best.wins}승 ${best.losses}패` });
    archiveMilestones(ctx, r.year, 2).forEach((e) => items.push({ d: e.d, t: e.t }));
    if (!items.length) return "";
    items.sort((a, b) => String(a.d).localeCompare(String(b.d)));
    return `
        <div class="retro-moments">
          <strong class="tiny">이번 시즌의 순간들</strong>
          <ul>${items.slice(0, 3).map((x) => `<li><span class="tnum tiny muted">${esc(String(x.d || "").slice(5).replace("-", "/"))}</span> ${esc(x.t)}</li>`).join("")}</ul>
        </div>`;
  }

  function renderSeasonRetroHtml(ctx) {
    const reports = Array.isArray(ctx.seasonRetros) ? ctx.seasonRetros : [];
    const intro = `
      <div class="weekly-summary-banner" style="margin-bottom:12px">
        <strong>시즌 회고 리포트</strong> · 매년 11월 4일(포스트시즌 종료 후) 자동 작성됩니다.
        직전 시즌 종료 시점 로스터와 비교해 <strong>영입한 선수의 WAR − 떠난 선수의 WAR = 결정 순효과</strong>(1 WAR ≈ 1승)를 계산하고,
        득실점 기대 승수와 실제 승수의 차이(운)를 따로 보여줍니다.
      </div>`;
    if (!reports.length) {
      return `${intro}<div class="empty-box">아직 작성된 리포트가 없습니다. 첫 리포트는 ${ctx.currentYear}년 11월 4일에 도착합니다.</div>`;
    }
    const sign = (v) => `${v >= 0 ? "+" : ""}${v}`;
    const card = (r, open) => `
      <details class="report-box" style="margin-bottom:12px" ${open ? "open" : ""}>
        <summary style="cursor:pointer;font-weight:700;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
          <span>${esc(r.headline)}</span>
          <button type="button" class="btn-xs ghost" data-open-season-review-year="${r.year}">결산 특집호 보기</button>
        </summary>
        ${seasonMomentsHtml(ctx, r)}
        <div class="grid-3col" style="margin-top:10px">
          <div class="scout-card">
            <strong>결정 순효과</strong>
            <div class="metric-block-val tnum ${r.netDecisionWins >= 0 ? "text-good" : "text-bad"}">${sign(r.netDecisionWins)}승</div>
            <div class="tiny muted">영입 ${sign(r.acquiredWar)} · 이탈 -${r.departedWar}</div>
          </div>
          <div class="scout-card">
            <strong>운 (득실점 기대 대비)</strong>
            <div class="metric-block-val tnum ${r.luckWins >= 0 ? "text-good" : "text-bad"}">${sign(r.luckWins)}승</div>
            <div class="tiny muted">기대 ${r.expectedWins}승 · 실제 ${r.record.w}승 (득점 ${r.record.rs} / 실점 ${r.record.ra})</div>
          </div>
          <div class="scout-card">
            <strong>구단주 목표</strong>
            <div class="metric-block-val tnum ${r.goal && r.goal.achieved ? "text-good" : "text-bad"}">${r.rank || "-"}위 / 목표 ${r.goal ? r.goal.targetRank : "-"}위</div>
            <div class="tiny muted">${esc((r.goal && r.goal.title) || "-")}</div>
          </div>
        </div>
        <div class="grid-2col" style="margin-top:10px">
          <div>
            <strong class="tiny">영입 경로별 WAR</strong>
            <table class="gm-table compact"><tbody>
              ${(r.byRoute || []).map((b) => `<tr><td>${esc(b.label)}</td><td class="tnum">${b.count}명</td><td class="tnum">${sign(b.war)}</td></tr>`).join("") || `<tr><td colspan="3" class="muted">영입 없음</td></tr>`}
            </tbody></table>
            <strong class="tiny" style="display:block;margin-top:8px">주요 영입</strong>
            <table class="gm-table compact"><tbody>
              ${(r.acquired || []).slice(0, 6).map((a) => `<tr><td>${esc(a.name)} <span class="muted">${esc(a.pos)}</span></td><td>${esc(a.routeLabel)}</td><td class="tnum">${sign(a.war)}</td></tr>`).join("") || `<tr><td class="muted">-</td></tr>`}
            </tbody></table>
          </div>
          <div>
            <strong class="tiny">떠난 선수 (이번 시즌 다른 곳에서의 WAR)</strong>
            <table class="gm-table compact"><tbody>
              ${(r.departed || []).slice(0, 6).map((d) => `<tr><td>${esc(d.name)} <span class="muted">${esc(d.pos)}</span></td><td>${esc(d.destination)}</td><td class="tnum">${d.war}${d.estimated ? "*" : ""}</td></tr>`).join("") || `<tr><td class="muted">이탈 없음</td></tr>`}
            </tbody></table>
            <div class="tiny muted">* KBO를 떠난 선수는 직전 시즌 WAR로 추정</div>
            <strong class="tiny" style="display:block;margin-top:8px">성장 / 하락 (잔류 선수 OVR)</strong>
            <div class="tiny">${(r.topGrowth || []).map((x) => `${esc(x.name)} ${x.ovrBefore}→<strong class="text-good">${x.ovrNow}</strong>`).join(" · ") || "-"}</div>
            <div class="tiny">${(r.topDecline || []).map((x) => `${esc(x.name)} ${x.ovrBefore}→<strong class="text-bad">${x.ovrNow}</strong>`).join(" · ") || ""}</div>
          </div>
        </div>
        <div class="grid-3col" style="margin-top:10px">
          <div>
            <strong class="tiny">트레이드 장부 (트레이드 연도부터 누적 WAR)</strong>
            <table class="gm-table compact"><tbody>
              ${(r.tradeLedger || [])
                .slice()
                .reverse()
                .slice(0, 6)
                .map(
                  (t) => `<tr title="받음: ${esc(t.receivedNames.join(", "))} / 보냄: ${esc(t.sentNames.join(", "))}">
                    <td class="tnum">${esc(t.date || String(t.year))}</td>
                    <td>${esc(t.partnerTeamName)}<div class="tiny muted">받음 ${esc(t.receivedNames.join(", "))}</div></td>
                    <td class="tnum ${t.netWar >= 0 ? "text-good" : "text-bad"}">${sign(t.netWar)}<div class="tiny muted">+${t.gainedWar} / -${t.lostWar}${t.departedCount ? ` · 리그 이탈 ${t.departedCount}명(이탈 전 기록 포함)` : ""}</div></td>
                  </tr>`
                )
                .join("") || `<tr><td class="muted">아직 트레이드가 없습니다.</td></tr>`}
            </tbody></table>
          </div>
          <div>
            <strong class="tiny">드래프트 성과 (지명 연도별 누적 WAR)</strong>
            <table class="gm-table compact"><tbody>
              ${(r.draftClasses || [])
                .slice(0, 6)
                .map(
                  (c) => `<tr>
                    <td class="tnum">${c.year}</td>
                    <td class="tnum">${c.picks}명 (잔류 ${c.withUs})</td>
                    <td class="tnum">${sign(c.war)}<div class="tiny muted">직접 ${sign(c.directWar || 0)} · 위임 ${sign(c.delegatedWar || 0)}</div></td>
                    <td class="tiny">${c.best ? `${esc(c.best.name)} ${c.best.round}R · OVR ${c.best.ovr}` : "-"}</td>
                  </tr>`
                )
                .join("") || `<tr><td class="muted">아직 지명한 신인이 없습니다.</td></tr>`}
            </tbody></table>
          </div>
          <div>
            <strong class="tiny">구단주 증액 효과 (올해)</strong>
            ${
              r.ownerSupport && r.ownerSupport.grantsThisYear
                ? (() => {
                    const os = r.ownerSupport;
                    const hasNeed = typeof os.neededManwon === "number";
                    return `<div class="tiny" style="margin-top:4px">승인 ${os.grantsThisYear}회 · ${fmtMoney(os.amountManwon)}${
                      hasNeed
                        ? ` · 증액 이후 최저 여유 예산 ${fmtMoney(os.minRoomManwon)} → <strong>실제로 필요했던 증액 ${fmtMoney(os.neededManwon)}</strong>`
                        : ""
                    }</div>
                    <div class="tiny" style="margin-top:2px">증액 덕분으로 보는 WAR <strong class="${os.acquiredWar >= 0 ? "text-good" : "text-bad"}">${sign(os.acquiredWar)}</strong>${
                      hasNeed ? ` <span class="muted">(증액 이후 영입 선수 WAR ${sign(os.rawAcquiredWar)} × 기여 비율 ${os.attributionShare}%)</span>` : ""
                    }${os.warPerEok != null ? ` · 필요 증액 1억당 ${os.warPerEok}승` : ""}</div>
                    ${hasNeed && os.neededManwon === 0 ? `<div class="tiny muted">여유 예산이 한 번도 증액액 아래로 내려가지 않았습니다 — 증액 없이도 같은 영입이 가능했으므로 효과 0으로 봅니다.</div>` : ""}
                    <div class="tiny muted">${os.acquiredAfter.map((a) => `${esc(a.name)} ${sign(a.war)}`).join(" · ") || "증액 이후 영입 없음"}</div>`;
                  })()
                : `<div class="tiny muted" style="margin-top:4px">올해 승인된 증액 없음${r.ownerSupport && r.ownerSupport.allTimeManwon ? ` (누적 ${fmtMoney(r.ownerSupport.allTimeManwon)})` : ""}</div>`
            }
          </div>
        </div>
        ${
          r.finance
            ? `<div class="tiny muted" style="margin-top:8px">재정: 모기업 지원금 ${fmtMoney(r.finance.subsidy)} · 이월금 ${fmtMoney(r.finance.carryover)} · 시즌 자체 수입 ${fmtMoney(r.finance.revenue)} · 연봉총액 ${fmtMoney(r.finance.payroll)} · 시즌 종료 여유 예산 ${fmtMoney(r.finance.available)}${r.finance.deficitWeeks ? ` · 적자 정산 ${r.finance.deficitWeeks}주` : ""}<br><span class="tiny">※ 다음 시즌 예산은 <strong>모기업 지원금(순위 역순 배율)</strong> + <strong>이월금(난이도별 상한: 쉬움 100억 / 보통 50억 / 어려움 25억)</strong>으로 재산정되므로, 시즌 종료 여유 예산이 그대로 넘어가지 않습니다.</span></div>`
            : ""
        }
      </details>`;
    return intro + reports.map((r, i) => card(r, i === 0)).join("");
  }

  function renderRecordsTab() {
    const STATE = B().STATE;
    const ctx = STATE.ctx;
    if (!ctx) return;

    let sub = STATE.recordsSubTab;
    document.querySelectorAll("[data-rec-sub]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.recSub === sub);
    });

    const container = $("recordsContentBox");
    if (!container) return;

    // [요청 24] 기록실 정렬: 헤더 클릭으로 지표 기준 오름/내림 정렬
    // [복잡도·감사6] 헤더 빌더는 recordSortHeadHtml(보드 공용) 단일 출처 — 동일 문자열 생성 복제 제거
    const rKey = STATE.recordsSortKey || "war";
    const rDir = STATE.recordsSortAsc ? 1 : -1;

    // 모든 KBO 선수 수집
    // [수정] 군 복무(상무) 선수도 기록실에 보인다 — getAllPlayers()는 3개 로스터만 담아 순위·어워드·통산에서 3중 소멸했다
    const allKBOPlayers = [];
    ctx.kboTeams.forEach((t) => {
      [...t.getAllPlayers(), ...(t.militaryList || [])].forEach((p) => {
        GM.updatePlayerMetrics(p);
        allKBOPlayers.push({ player: p, teamName: t.name, teamId: t.id });
      });
    });

    if (sub === "hall") {
      renderHallOfFameSubtab(ctx, container);
      return;
    }
    if (sub === "rivalryAllStar") {
      renderRivalryAllStarSubtab(ctx, container);
      return;
    }

    // [복잡도 2차-17·승인] WAR 2면 → 1면(타자/투수 토글) — 통산 3면 패턴 재사용, 직전 선택 기억.
    // [복잡도·감사6] 구 딥링크 값(kboBat/kboPit) 흡수 분기 제거 — 유입 0건 실측, index.html 서브탭에 구 값 없음.
    if (sub === "kboWar") {
      const warFace = STATE.recordsWarFace === "pit" ? "pit" : "bat";
      const faceBar = `
        <div class="subtab-bar" role="group" aria-label="타자/투수 전환" style="margin-bottom:12px">
          <button type="button" class="subtab-btn ${warFace === "bat" ? "active" : ""}" data-rec-war-face="bat">타자 WAR</button>
          <button type="button" class="subtab-btn ${warFace === "pit" ? "active" : ""}" data-rec-war-face="pit">투수 WAR</button>
        </div>`;
      if (warFace === "pit") {
        // ERA·WHIP은 낮을수록 좋으므로 부호를 뒤집어 비교한다
        const pitGet = { war: (m) => m.war || 0, era: (m) => -(m.era || 0), whip: (m) => -(m.whip || 0), k: (m) => m.k || 0 };
        const pk = pitGet[rKey] ? rKey : "war";
        const pitchers = allKBOPlayers
          .filter((x) => x.player.type === "pitcher" && (x.player.rec.ip || 0) > 0)
          .slice()
          .sort((a, b) => (pitGet[pk](a.player.metrics) - pitGet[pk](b.player.metrics)) * rDir)
          .slice(0, 25);

        container.innerHTML =
          faceBar +
          `
        <div class="table-wrap">
          <table class="gm-table">
            <thead>
              <tr>
                <th>순위</th><th>선수명</th><th>소속</th><th>보직</th><th>경기</th><th>이닝</th><th>승-패-세-홀</th>${recordSortHeadHtml("era", "ERA")}${recordSortHeadHtml("whip", "WHIP")}${recordSortHeadHtml("k", "탈삼진")}${recordSortHeadHtml("war", "WAR")}
              </tr>
            </thead>
            <tbody>
              ${
                pitchers.length
                  ? pitchers
                      .map(({ player: p, teamName }, i) => {
                        const m = p.metrics;
                        return `
                        <tr class="player-row" data-player-modal="${p.id}" data-team-id="${p.teamId}">
                          <td class="tnum num font-bold">${i + 1}</td>
                          <td><button type="button" class="player-link" data-player-modal="${p.id}" data-team-id="${p.teamId}">${esc(p.name)}</button></td>
                          <td>${esc(teamName)}</td>
                          <td>${p.pos}</td>
                          <td class="tnum num">${m.g}</td>
                          <td class="tnum num">${m.ip}</td>
                          <td class="tnum num">${m.w}승 ${m.l}패 ${m.sv}세 ${m.hld}홀<br><span class="tiny muted">${m.bs || 0}BS · ${m.qs || 0}QS · ${m.cg || 0}CG</span></td>
                          <td class="tnum num font-bold">${m.era.toFixed(2)}</td>
                          <td class="tnum num">${m.whip.toFixed(2)}</td>
                          <td class="tnum num">${m.k}</td>
                          <td class="tnum num font-bold text-good">${m.war.toFixed(2)}</td>
                        </tr>
                      `;
                      })
                      .join("")
                  : `<tr><td colspan="11" class="empty-cell">진행된 경기가 없어 집계된 투수 기록이 없습니다.</td></tr>`
              }
            </tbody>
          </table>
        </div>
      `;
      } else {
        const batKeys = { war: 1, avg: 1, hr: 1, rbi: 1, ops: 1, sb: 1 };
        const bk = batKeys[rKey] ? rKey : "war";
        const batters = allKBOPlayers
          .filter((x) => x.player.type === "batter" && (x.player.rec.pa || 0) > 0)
          .slice()
          .sort((a, b) => ((a.player.metrics[bk] || 0) - (b.player.metrics[bk] || 0)) * rDir)
          .slice(0, 25);

        container.innerHTML =
          faceBar +
          `
        <div class="table-wrap">
          <table class="gm-table">
            <thead>
              <tr>
                <th>순위</th><th>선수명</th><th>소속</th><th>포지션</th><th>경기</th>${recordSortHeadHtml("avg", "타율")}${recordSortHeadHtml("hr", "홈런")}${recordSortHeadHtml("rbi", "타점")}${recordSortHeadHtml("sb", "도루")}${recordSortHeadHtml("ops", "OPS")}${recordSortHeadHtml("war", "WAR")}
              </tr>
            </thead>
            <tbody>
              ${
                batters.length
                  ? batters
                      .map(({ player: p, teamName }, i) => {
                        const m = p.metrics;
                        return `
                        <tr class="player-row" data-player-modal="${p.id}" data-team-id="${p.teamId}">
                          <td class="tnum num font-bold">${i + 1}</td>
                          <td><button type="button" class="player-link" data-player-modal="${p.id}" data-team-id="${p.teamId}">${esc(p.name)}</button></td>
                          <td>${esc(teamName)}</td>
                          <td>${p.pos}</td>
                          <td class="tnum num">${m.g}</td>
                          <td class="tnum num font-bold">${m.avg.toFixed(3)}</td>
                          <td class="tnum num">${m.hr}</td>
                          <td class="tnum num">${m.rbi}</td>
                          <td class="tnum num">${m.sb}</td>
                          <td class="tnum num">${m.ops.toFixed(3)}</td>
                          <td class="tnum num font-bold text-good">${m.war.toFixed(2)}</td>
                        </tr>
                      `;
                      })
                      .join("")
                  : `<tr><td colspan="11" class="empty-cell">진행된 경기가 없어 집계된 타자 기록이 없습니다.</td></tr>`
              }
            </tbody>
          </table>
        </div>
      `;
      }
    } else if (sub === "career") {
      // [T1 조각 3] 통산 기록 — 현역(careerTotals 실시간)+은퇴 아카이브 통합 (데이터 출처: gm-legacy.js › collectCareerRows)
      // [T3 조각 10] 3면 분할 — 통산 타자 / 통산 투수 / 은퇴·레전드
      // [복잡도·감사6] 3면 동시 렌더(최대 110행 중 2/3 비노출) → 선택 면 1개만 생성(kboWar 토글 패턴과 동일)
      const board =
        GM.Legacy && typeof GM.Legacy.collectCareerRows === "function"
          ? GM.Legacy.collectCareerRows(ctx)
          : { bat: [], pit: [], retired: [] };
      const cBatGet = { war: (x) => x.war || 0, h: (x) => x.h || 0, hr: (x) => x.hr || 0, rbi: (x) => x.rbi || 0, avg: (x) => x.avg || 0, ops: (x) => x.ops || 0 };
      const cPitGet = { war: (x) => x.war || 0, w: (x) => x.w || 0, sv: (x) => x.sv || 0, k: (x) => x.k || 0, era: (x) => -(x.era || 0) };
      const cbk = cBatGet[rKey] ? rKey : "war";
      const cpk = cPitGet[rKey] ? rKey : "war";
      const liveRowAttrs = (x) => (x.live ? ` class="player-row" data-player-modal="${x.id}" data-team-id="${x.teamId}"` : "");
      const retireMark = (x) => (x.live ? "" : ` <span class="tiny muted">은퇴</span>`);
      const careerFace = STATE.careerFace === "pit" || STATE.careerFace === "retired" ? STATE.careerFace : "bat";
      const faceBtn = (key, label) =>
        `<button type="button" class="subtab-btn ${careerFace === key ? "active" : ""}" data-career-face="${key}">${label}</button>`;
      let faceHtml = "";
      if (careerFace === "bat") {
        const batTop = board.bat.slice().sort((a, b) => (cBatGet[cbk](a) - cBatGet[cbk](b)) * rDir).slice(0, 25);
        faceHtml = `
        <div style="margin:10px 0 6px"><strong>통산 타자 TOP 25</strong> <span class="tiny muted">(${board.bat.length}명 중)</span></div>
        <div class="table-wrap">
          <table class="gm-table">
            <thead><tr><th>순위</th><th>선수명</th><th>소속</th><th>포지션</th><th>시즌</th>${recordSortHeadHtml("h", "안타")}${recordSortHeadHtml("hr", "홈런")}${recordSortHeadHtml("rbi", "타점")}${recordSortHeadHtml("avg", "타율")}${recordSortHeadHtml("ops", "OPS")}${recordSortHeadHtml("war", "WAR")}</tr></thead>
            <tbody>
              ${
                batTop.length
                  ? batTop
                      .map(
                        (x, i) => `<tr${liveRowAttrs(x)}>
                          <td class="tnum num font-bold">${i + 1}</td>
                          <td>${x.live ? `<button type="button" class="player-link" data-player-modal="${x.id}" data-team-id="${x.teamId}">${esc(x.name)}</button>` : `<strong>${esc(x.name)}</strong>`}${retireMark(x)}</td>
                          <td>${esc(x.teamName || "-")}</td>
                          <td>${esc(x.pos)}</td>
                          <td class="tnum num">${x.seasons || 0}</td>
                          <td class="tnum num">${x.h || 0}</td>
                          <td class="tnum num">${x.hr || 0}</td>
                          <td class="tnum num">${x.rbi || 0}</td>
                          <td class="tnum num">${(x.avg || 0).toFixed(3)}</td>
                          <td class="tnum num">${(x.ops || 0).toFixed(3)}</td>
                          <td class="tnum num font-bold text-good">${(x.war || 0).toFixed(2)}</td>
                        </tr>`
                      )
                      .join("")
                  : `<tr><td colspan="11" class="empty-cell">아직 통산 타자 기록이 없습니다 — 시즌이 쌓이면 채워집니다.</td></tr>`
              }
            </tbody>
          </table>
        </div>`;
      } else if (careerFace === "pit") {
        const pitTop = board.pit.slice().sort((a, b) => (cPitGet[cpk](a) - cPitGet[cpk](b)) * rDir).slice(0, 25);
        faceHtml = `
        <div style="margin:10px 0 6px"><strong>통산 투수 TOP 25</strong> <span class="tiny muted">(${board.pit.length}명 중)</span></div>
        <div class="table-wrap">
          <table class="gm-table">
            <thead><tr><th>순위</th><th>선수명</th><th>소속</th><th>보직</th><th>시즌</th><th>이닝</th>${recordSortHeadHtml("w", "승")}${recordSortHeadHtml("sv", "세")}${recordSortHeadHtml("k", "탈삼진")}${recordSortHeadHtml("era", "ERA")}${recordSortHeadHtml("war", "WAR")}</tr></thead>
            <tbody>
              ${
                pitTop.length
                  ? pitTop
                      .map(
                        (x, i) => `<tr${liveRowAttrs(x)}>
                          <td class="tnum num font-bold">${i + 1}</td>
                          <td>${x.live ? `<button type="button" class="player-link" data-player-modal="${x.id}" data-team-id="${x.teamId}">${esc(x.name)}</button>` : `<strong>${esc(x.name)}</strong>`}${retireMark(x)}</td>
                          <td>${esc(x.teamName || "-")}</td>
                          <td>${esc(x.pos)}</td>
                          <td class="tnum num">${x.seasons || 0}</td>
                          <td class="tnum num">${(x.ip || 0).toFixed(1)}</td>
                          <td class="tnum num">${x.w || 0}</td>
                          <td class="tnum num">${x.sv || 0}</td>
                          <td class="tnum num">${x.k || 0}</td>
                          <td class="tnum num">${(x.era || 0).toFixed(2)}</td>
                          <td class="tnum num font-bold text-good">${(x.war || 0).toFixed(2)}</td>
                        </tr>`
                      )
                      .join("")
                  : `<tr><td colspan="11" class="empty-cell">아직 통산 투수 기록이 없습니다 — 시즌이 쌓이면 채워집니다.</td></tr>`
              }
            </tbody>
          </table>
        </div>`;
      } else {
        const retiredList = board.retired
          .slice()
          .sort((a, b) =>
            a.legend !== b.legend
              ? (a.legend ? -1 : 1)
              : a.legend
                ? b.war - a.war
                : (b.retiredYear || 0) - (a.retiredYear || 0) || b.war - a.war
          )
          .slice(0, 60);
        faceHtml = `
        <div style="margin:10px 0 6px"><strong>은퇴·레전드</strong> <span class="tiny muted">(아카이브 ${board.retired.length}명${board.retired.length > 60 ? ` · 상위 ${retiredList.length}명 표시` : ""} · 레전드 우선)</span></div>
        ${
          retiredList.length
            ? `<div class="table-wrap">
          <table class="gm-table">
            <thead><tr><th>순위</th><th>선수명</th><th>포지션</th><th>소속</th><th>활동 기간</th><th>시즌</th><th>통산 WAR</th><th>구분</th></tr></thead>
            <tbody>
              ${retiredList
                .map(
                  (e, i) => `<tr>
                    <td class="tnum">${i + 1}</td>
                    <td><strong>${esc(e.name)}</strong>${e.retiredNumber ? ` <span class="tiny">영구결번 ${e.retiredNumber}</span>` : ""}${e.awards ? ` <span class="tiny muted">수상 ${e.awards}</span>` : ""}</td><!-- [복잡도 2차-17] '레전드' 텍스트 칩 제거 — 구분 열이 동일 정보 보존(2중 표기 해소) -->
                    <td>${esc(e.pos || "-")}</td>
                    <td>${esc(e.teamName || "-")}</td>
                    <td class="tnum">${e.firstYear || "-"}~${e.lastYear || "-"}</td>
                    <td class="tnum">${e.seasons || 0}</td>
                    <td class="tnum font-bold ${e.legend ? "text-good" : ""}">${Number(e.war || 0).toFixed(2)}</td>
                    <td>${e.legend ? "레전드" : e.reason === "RETIRE" ? "은퇴" : e.reason === "MLB_POSTING" ? "MLB 진출" : "방출"}</td>
                  </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>`
            : `<div class="empty-box">아직 리그를 떠난 선수가 없습니다 — 시즌이 넘어가며 은퇴가 쌓이면 여기에 남습니다.</div>`
        }`;
      }
      container.innerHTML = `
        <div class="tiny muted" style="margin-bottom:8px">통산 = 게임 개시(2025) 이후 기록 합산 · 현역+은퇴 통합. 현역 행을 누르면 선수 상세가 열립니다.</div>
        <div class="subtab-bar" role="group" aria-label="통산 기록 화면 전환" style="margin-bottom:12px">
          ${faceBtn("bat", "통산 타자")}${faceBtn("pit", "통산 투수")}${faceBtn("retired", "은퇴 · 레전드")}
        </div>
        ${faceHtml}
      `;
    } else if (sub === "retro") {
      container.innerHTML = renderSeasonRetroHtml(ctx);
    } else {
      const hist = ctx.seasonHistory || [];
      // [T1 조각 4] 연도별 수상 블록 — KBO 표창규정 14부문 (없는 해는 자동 생략)
      const awardsByYear = new Map(((GM.Legacy && ctx.awardsHistory) || []).map((a) => [a && a.year, a]));
      const awardTitles = (GM.Legacy && GM.Legacy.AWARD_TITLES) || [];
      const awardsBlock = (year) => {
        const aw = awardsByYear.get(year);
        if (!aw) return "";
        const mvp = aw.mvp ? `MVP ${esc(aw.mvp.name)}(${esc(aw.mvp.teamName)})` : "MVP -";
        const rookie = aw.rookie ? `신인왕 ${esc(aw.rookie.name)}(${esc(aw.rookie.teamName)})` : "신인왕 -";
        const titleLine = awardTitles
          .map((s) => {
            const t = aw.titles && aw.titles[s.key];
            return t ? `${s.label} ${s.fmt(t.value)} ${esc(t.name)}(${esc(t.teamName)})` : null;
          })
          .filter(Boolean)
          .join(" · ");
        // [T2 조각 2·3] 골든글러브·KBO 수비상 블록 — 부문별 수상자
        const ggLine = aw.goldGlove
          ? Object.keys(aw.goldGlove)
              .filter((k) => aw.goldGlove[k])
              .map((k) => `${k} ${esc(aw.goldGlove[k].name)}`)
              .join(" · ")
          : "";
        const daLine = aw.defenseAward
          ? Object.keys(aw.defenseAward)
              .filter((k) => aw.defenseAward[k])
              .map((k) => `${k} ${esc(aw.defenseAward[k].name)}`)
              .join(" · ")
          : "";
        return `
                <div style="margin-top:8px"><strong>${aw.year} 수상</strong> <span class="tiny">· ${mvp} · ${rookie}</span></div>
                ${titleLine ? `<div class="tiny" style="margin-top:4px">${titleLine}</div>` : ""}
                ${ggLine ? `<div class="tiny" style="margin-top:4px"><strong>골든글러브</strong> · ${ggLine}</div>` : ""}
                ${daLine ? `<div class="tiny" style="margin-top:4px"><strong>KBO 수비상</strong> · ${daLine}</div>` : ""}`;
      };
      container.innerHTML = hist.length
        ? hist
            // [복잡도 1차] 연도별 접힘 — 30시즌 세이브에서 박스 30개가 평면 나열되던 것(순위 10팀+수상 ≤36라벨).
            //  요약 1줄(1위 구단 전적) 상시 · 최신 시즌만 열림(헌법 ③ — 접힘≠은닉).
            .map((h, hIdx) => {
              const champ = (h.standings || []).find((s) => Number(s.rank) === 1) || (h.standings || [])[0] || null;
              return `
              <details class="report-box" style="margin-bottom:12px" ${hIdx === hist.length - 1 ? "open" : ""}>
                <summary style="cursor:pointer"><strong>${h.year}시즌 최종 순위</strong>${champ ? ` <span class="tiny muted">— 1위 ${esc(champ.teamName)}(${champ.w}승 ${champ.l}패)</span>` : ""}</summary>
                <div class="tiny" style="margin-top:6px">
                  ${(h.standings || []).map((s) => `${s.rank}위 ${esc(s.teamName)}(${s.w}승 ${s.l}패)`).join(" · ")}
                </div>
                ${awardsBlock(h.year)}
              </details>
            `;
            })
            .join("")
        : `<div class="empty-box">아직 완주한 이전 시즌 기록이 없습니다.</div>`;
    }
  }

  /** [영구결번·명예의 전당] 기록실 5번째 서브탭 렌더링 */
  function renderHallOfFameSubtab(ctx, container) {
    const STATE = B().STATE;
    const leg = GM.Legacy;
    if (!leg) {
      container.innerHTML = `<div class="empty-box">레거시 모듈을 불러올 수 없습니다.</div>`;
      return;
    }
    if (typeof leg.ensureLegacyState === "function") leg.ensureLegacyState(ctx);
    const userTeam = ctx.getUserTeam ? ctx.getUserTeam() : ctx.getTeam(ctx.userTeamId);
    const prestige = leg.getClubPrestigeBonus(ctx, userTeam);
    const pending = (Array.isArray(ctx.pendingHonors) ? ctx.pendingHonors : []).filter(
      (h) => h && (!h.teamId || h.teamId === ctx.userTeamId)
    );
    const cands = leg.getHofCandidates(ctx, userTeam ? userTeam.id : ctx.userTeamId);

    const fmtStatLine = (e) => {
      if (e.type === "pitcher" && e.pit) {
        return `${e.pit.g || 0}G · ${e.pit.w || 0}승 ${e.pit.l || 0}패 ${e.pit.sv || 0}세이브 · ${e.pit.k || 0}K · ERA ${(Number(e.pit.era) || 0).toFixed(2)}`;
      }
      if (e.bat) {
        return `${e.bat.g || 0}G · 타율 ${(Number(e.bat.avg) || 0).toFixed(3)} · ${e.bat.h || 0}안타 · ${e.bat.hr || 0}홈런 · ${e.bat.rbi || 0}타점 · OPS ${(Number(e.bat.ops) || 0).toFixed(3)}`;
      }
      return `${e.seasons || 0}시즌 · 통산 WAR ${(Number(e.war) || 0).toFixed(1)}`;
    };

    // 1) 구단 프레스티지 요약 바
    const boostTxt = prestige.activeBoost
      ? `${esc(prestige.activeBoost.label || "은퇴식 부스트")} (${prestige.activeBoost.weeksLeft}주 남음 · 관중 +${Math.round((prestige.activeBoost.attBonus || 0) * 100)}%p · 유니폼 +${Math.round((prestige.activeBoost.uniformBoost || 0) * 100)}%)`
      : "없음";
    const prestigeBarHtml = `
      <div class="hof-prestige-bar">
        <div class="hof-prestige-kpi">
          <div class="k">우리 구단 영구결번</div>
          <div class="v tnum">${prestige.retiredCount}명</div>
        </div>
        <div class="hof-prestige-kpi">
          <div class="k">우리 구단 명예의 전당</div>
          <div class="v tnum">${prestige.hofCount}명</div>
        </div>
        <div class="hof-prestige-kpi">
          <div class="k">레전드 유니폼 보너스</div>
          <div class="v tnum">+${Math.round(prestige.uniformBonus * 100)}%</div>
        </div>
        <div class="hof-prestige-kpi">
          <div class="k">구장 관중률 / 충성 팬 하한</div>
          <div class="v tnum">+${(prestige.attBonus * 100).toFixed(1)}%p · 하한 ${prestige.fanFloorBonus > 0 ? 25 + prestige.fanFloorBonus : "기본"}</div>
        </div>
      </div>
      <div class="tiny muted" style="margin-bottom:10px">활성 은퇴식 부스트: ${boostTxt}</div>
    `;

    // 2) 은퇴 예우 결정 대기열
    const userRetiredNums = new Set(((userTeam && userTeam.retiredNumbers) || []).map((r) => r && r.number));
    const pendingHtml = pending.length
      ? `
        <div class="hof-section-head">
          <h3>은퇴 예우 결정 대기열 (${pending.length}명)</h3>
          <span class="tiny muted">결정하지 않고 2시즌 경과 시 자동 보류(추후 사후 지정 가능)</span>
        </div>
        <div class="hof-pending-list">
          ${pending
            .map((h) => {
              const validNum = Number.isInteger(h.number) && h.number >= 0 && h.number <= 99;
              const dupNum = validNum && userRetiredNums.has(h.number);
              const retireDisabled = !validNum || dupNum;
              const disableReason = !validNum ? "유효 배번 없음" : dupNum ? `#${h.number} 이미 결번` : "";
              const numLabel = validNum ? `#${h.number}` : "배번 없음";
              const awardTxt = (h.awards || []).length ? ` · 수상 ${(h.awards || []).length}회` : "";
              return `
                <div class="hof-pending-card">
                  <div>
                    <div>
                      <strong>${esc(h.name)}</strong>
                      <span class="hof-chip">${esc(h.pos)} · ${esc(numLabel)}</span>
                      ${h.oneClubMan ? `<span class="hof-chip hof-chip-gold">원클럽맨</span>` : ""}
                      <span class="hof-score-badge">HoF ${h.hofScore || 0}점</span>
                    </div>
                    <div class="tiny muted tnum" style="margin-top:4px">
                      ${h.retiredYear || ""}년 은퇴 · ${h.seasons || 0}시즌(우리 구단 ${h.teamSeasons || 0}시즌) · WAR ${(Number(h.war) || 0).toFixed(1)}${awardTxt}
                    </div>
                    <div class="tiny tnum" style="margin-top:2px">${esc(fmtStatLine(h))}</div>
                  </div>
                  <div class="hof-actions">
                    <button type="button" class="btn btn-sm btn-primary" data-honor-decide="RETIRE_NUMBER" data-player-id="${esc(h.playerId)}" ${retireDisabled ? `disabled title="${esc(disableReason)}"` : ""}>
                      영구결번+은퇴식 (3억)${disableReason ? ` · ${esc(disableReason)}` : ""}
                    </button>
                    <button type="button" class="btn btn-sm" data-honor-decide="CEREMONY_ONLY" data-player-id="${esc(h.playerId)}">은퇴식만 (1억)</button>
                    <button type="button" class="btn btn-sm" data-honor-decide="DEFER" data-player-id="${esc(h.playerId)}">보류</button>
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
      `
      : "";

    // 3) 영구결번 월 (구단 선택 필터)
    const selectedTeamId = STATE.hallTeamFilter === "USER" || !ctx.getTeam(STATE.hallTeamFilter) ? (userTeam ? userTeam.id : ctx.userTeamId) : STATE.hallTeamFilter;
    const viewTeam = ctx.getTeam(selectedTeamId) || userTeam;
    const retiredList = ((viewTeam && viewTeam.retiredNumbers) || []).slice().sort((a, b) => (a.number ?? 999) - (b.number ?? 999));
    const teamOptions = (ctx.kboTeams || [])
      .map((t) => `<option value="${esc(t.id)}" ${t.id === (viewTeam && viewTeam.id) ? "selected" : ""}>${esc(t.name)}${t.id === ctx.userTeamId ? " (우리 구단)" : ""}</option>`)
      .join("");

    const wallHtml = `
      <div class="hof-section-head">
        <h3>영구결번 월 (${esc(viewTeam ? viewTeam.name : "")} · ${retiredList.length}명)</h3>
        <select id="hallTeamSelect" class="input" style="width:auto;min-width:170px" aria-label="영구결번 조회 구단 선택">${teamOptions}</select>
      </div>
      ${
        retiredList.length
          ? `<div class="retired-wall-grid">${retiredList
              .map((r) => {
                const warTxt = Number.isFinite(Number(r.war)) ? `WAR ${Number(r.war).toFixed(1)}` : "";
                const seasonsTxt = r.seasons ? `${r.seasons}시즌` : "";
                const meta = [r.pos || "", seasonsTxt, warTxt, r.year ? `${r.year}년 지정` : ""].filter(Boolean).join(" · ");
                return `
                  <div class="retired-jersey-card">
                    <div class="retired-jersey-num">${Number.isInteger(r.number) ? r.number : "-"}</div>
                    <div class="retired-jersey-name">${esc(r.name || "레전드")}</div>
                    <div class="retired-jersey-meta">${esc(meta)}</div>
                    ${r.oneClubMan ? `<div style="margin-top:4px"><span class="hof-chip hof-chip-gold">원클럽맨</span></div>` : ""}
                    ${r.tribute ? `<div class="retired-jersey-tribute">${esc(r.tribute)}</div>` : ""}
                  </div>
                `;
              })
              .join("")}</div>`
          : `<div class="empty-box">아직 지정된 영구결번이 없습니다. 프랜차이즈 스타가 은퇴하면 단장이 직접 영구결번을 지정할 수 있습니다.</div>`
      }
    `;

    // 4) 명예의 전당 갤러리
    const scope = STATE.hallScope === "USER" ? "USER" : "ALL";
    const hofList = (ctx.hallOfFame || [])
      .filter((h) => h && (scope === "ALL" || h.teamId === ctx.userTeamId))
      .slice()
      .sort((a, b) => (b.hofScore || 0) - (a.hofScore || 0) || (b.war || 0) - (a.war || 0));

    const galleryHtml = `
      <div class="hof-section-head">
        <h3>명예의 전당 갤러리 (${hofList.length}명)</h3>
        <div class="subtab-bar" role="group" aria-label="명예의 전당 조회 범위">
          <button type="button" class="subtab-btn ${scope === "ALL" ? "active" : ""}" data-hall-scope="ALL">전체 리그</button>
          <button type="button" class="subtab-btn ${scope === "USER" ? "active" : ""}" data-hall-scope="USER">우리 구단</button>
        </div>
      </div>
      ${
        hofList.length
          ? `<div class="hof-gallery-grid">${hofList
              .map((h) => {
                const bd = h.hofBreakdown || (leg.computeHofScore ? leg.computeHofScore(h).breakdown : null);
                const bdTxt = bd ? `WAR ${bd.warPts} · 수상 ${bd.awardPts} · 충성 ${bd.loyaltyPts} · 결번 ${bd.retiredPts}` : "";
                const numTxt = Number.isInteger(h.number) ? `#${h.number}` : "";
                const period = h.firstYear && h.lastYear ? `${h.firstYear}~${h.lastYear}` : `${h.seasons || 0}시즌`;
                const awardsChips = (h.awards || []).slice(0, 6).map((a) => `<span class="hof-chip">${esc(a.year ? `${a.year} ` : "")}${esc(a.label)}</span>`).join("");
                return `
                  <div class="hof-card">
                    <div class="hof-card-top">
                      <div>
                        <strong>${esc(h.name)}</strong>
                        <span class="tiny muted">${esc(h.pos || "")} ${esc(numTxt)} · ${esc(h.teamName || "")}</span>
                      </div>
                      <span class="hof-score-badge tnum">HoF ${h.hofScore || 0}점</span>
                    </div>
                    <div class="tiny muted tnum">${esc(period)} · 헌액 ${h.inductedYear || h.retiredYear || ""}년 · 통산 WAR ${(Number(h.war) || 0).toFixed(1)}</div>
                    <div class="tiny tnum">${esc(fmtStatLine(h))}</div>
                    ${bdTxt ? `<div class="tiny muted tnum">${esc(bdTxt)}</div>` : ""}
                    <div class="hof-chip-row">
                      ${h.oneClubMan ? `<span class="hof-chip hof-chip-gold">원클럽맨</span>` : ""}
                      ${h.retiredNumber ? `<span class="hof-chip hof-chip-gold">영구결번</span>` : ""}
                      ${awardsChips}
                    </div>
                    ${h.tribute ? `<div class="tiny" style="margin-top:4px;font-style:italic">"${esc(h.tribute)}"</div>` : ""}
                  </div>
                `;
              })
              .join("")}</div>`
          : `<div class="empty-box">아직 명예의 전당에 헌액된 선수가 없습니다. HoF 점수 ${leg.HOF_USER_THRESHOLD || 60}점 이상 은퇴 레전드를 헌액할 수 있습니다.</div>`
      }
    `;

    // 5) 헌액 가능 & 사후 영구결번 후보
    const inductHtml = cands.inductable.length
      ? `
        <div class="hof-section-head">
          <h3>명예의 전당 헌액 가능 후보 (${cands.inductable.length}명)</h3>
          <span class="tiny muted">기준: HoF 점수 ${leg.HOF_USER_THRESHOLD || 60}점 이상 · 헌액식 비용 2억 · 팬심 +2.5</span>
        </div>
        <div class="hof-pending-list">
          ${cands.inductable
            .map((e) => `
              <div class="hof-pending-card">
                <div>
                  <strong>${esc(e.name)}</strong> <span class="hof-chip">${esc(e.pos)}</span>
                  <span class="hof-score-badge tnum">HoF ${e.hofScore}점</span>
                  <div class="tiny muted tnum" style="margin-top:3px">${e.retiredYear || ""}년 은퇴 · ${e.seasons || 0}시즌 · WAR ${(Number(e.war) || 0).toFixed(1)}</div>
                </div>
                <button type="button" class="btn btn-sm btn-primary" data-hof-induct="${esc(e.id)}">명예의 전당 헌액 (2억)</button>
              </div>
            `)
            .join("")}
        </div>
      `
      : "";

    const postHtml = cands.posthumousEligible.length
      ? `
        <div class="hof-section-head">
          <h3>사후 영구결번 지정 가능 (${cands.posthumousEligible.length}명)</h3>
          <span class="tiny muted">보류·이전 은퇴 선수 대상 · 비용 3억 · 팬심 +2.0 · HoF +8점</span>
        </div>
        <div class="hof-pending-list">
          ${cands.posthumousEligible
            .slice(0, 12)
            .map((e) => {
              const dup = userRetiredNums.has(e.number);
              return `
                <div class="hof-pending-card">
                  <div>
                    <strong>${esc(e.name)}</strong> <span class="hof-chip">${esc(e.pos)} · #${e.number}</span>
                    <span class="hof-score-badge tnum">HoF ${e.hofScore}점</span>
                    <div class="tiny muted tnum" style="margin-top:3px">${e.retiredYear || ""}년 은퇴 · ${e.seasons || 0}시즌 · WAR ${(Number(e.war) || 0).toFixed(1)}</div>
                  </div>
                  <button type="button" class="btn btn-sm" data-hof-posthumous="${esc(e.id)}" ${dup ? `disabled title="#${e.number} 이미 결번"` : ""}>
                    사후 영구결번 (3억)${dup ? ` · #${e.number} 중복` : ""}
                  </button>
                </div>
              `;
            })
            .join("")}
        </div>
      `
      : "";

    container.innerHTML = prestigeBarHtml + pendingHtml + wallHtml + galleryHtml + inductHtml + postHtml;
  }

  /** 기록실 › 라이벌·올스타 아카이브 서브탭 */
  function renderRivalryAllStarSubtab(ctx, container) {
    if (!ctx || !container) return;
    const evMod = GM.Events || null;
    if (evMod && typeof evMod.ensureEventState === "function") evMod.ensureEventState(ctx);
    const st = ctx.rivalryState || { seasonRecords: {}, allTimeRecords: {}, recentHighlights: [], lastKsPair: null };
    const userTeam = typeof ctx.getUserTeam === "function" ? ctx.getUserTeam() : (ctx.kboTeams || []).find((t) => t.id === ctx.userTeamId);
    const myId = userTeam ? userTeam.id : ctx.userTeamId;
    const teamName = (id) => {
      const t = (ctx.kboTeams || []).find((x) => x.id === id);
      return t ? t.name : id;
    };

    // 1) 내 구단 라이벌 매치업 목록 (고정 더비 + 동적 라이벌)
    const rivalRows = [];
    (ctx.kboTeams || []).forEach((opp) => {
      if (!opp || opp.id === myId) return;
      const info = evMod && typeof evMod.getRivalryInfo === "function"
        ? evMod.getRivalryInfo(ctx, myId, opp.id)
        : { isRivalry: false };
      if (!info.isRivalry) return;
      const sRec = (st.seasonRecords && st.seasonRecords[info.pairKey]) || null;
      const aRec = (st.allTimeRecords && st.allTimeRecords[info.pairKey]) || null;
      const getWLD = (rec) => {
        if (!rec) return { w: 0, l: 0, d: 0 };
        return rec.teamA === myId ? { w: rec.wA || 0, l: rec.wB || 0, d: rec.d || 0 } : { w: rec.wB || 0, l: rec.wA || 0, d: rec.d || 0 };
      };
      rivalRows.push({
        opp,
        info,
        season: getWLD(sRec),
        allTime: getWLD(aRec)
      });
    });

    const rivalTableHtml = `
      <div class="hof-section-head">
        <h3>내 구단 라이벌 전적 (${esc(userTeam ? userTeam.name : myId)})</h3>
        <span class="tiny muted">고정 KBO 더비 · KS 리매치 · 후반기 선두 쟁탈전</span>
      </div>
      ${
        rivalRows.length
          ? `
        <div class="table-wrap" style="margin-bottom:18px">
          <table class="gm-table">
            <thead>
              <tr>
                <th>더비명</th><th>상대 구단</th><th>강도</th><th>${ctx.currentYear || ""} 시즌 전적</th><th>통산 전적</th>
              </tr>
            </thead>
            <tbody>
              ${rivalRows
                .map(
                  (r) => `
                <tr>
                  <td><span class="rivalry-badge ${r.info.intensity === "HIGH" ? "rivalry-badge-high" : ""}">${esc(r.info.name)}</span></td>
                  <td><strong>${esc(r.opp.name)}</strong></td>
                  <td>${r.info.intensity === "HIGH" ? "특급 더비" : "라이벌전"}</td>
                  <td class="tnum">${r.season.w}승 ${r.season.l}패${r.season.d ? ` ${r.season.d}무` : ""}</td>
                  <td class="tnum"><strong>${r.allTime.w}승 ${r.allTime.l}패${r.allTime.d ? ` ${r.allTime.d}무` : ""}</strong></td>
                </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>`
          : `<div class="empty-box" style="margin-bottom:16px">등록된 라이벌 매치업이 없습니다.</div>`
      }
    `;

    // 2) 최근 라이벌전 하이라이트
    const recent = (st.recentHighlights || []).slice().reverse().slice(0, 6);
    const recentHtml = recent.length
      ? `
        <div class="hof-section-head">
          <h3>최근 라이벌전 하이라이트</h3>
        </div>
        <div class="hof-pending-list" style="margin-bottom:18px">
          ${recent
            .map((h) => {
              const scoreTxt = `${esc(teamName(h.teamA))} ${h.wA} - ${h.wB} ${esc(teamName(h.teamB))}${h.d ? ` (${h.d}무)` : ""}`;
              return `
                <div class="hof-pending-card">
                  <div>
                    <span class="rivalry-badge ${h.intensity === "HIGH" ? "rivalry-badge-high" : ""}">${esc(h.name)}</span>
                    ${h.sweep ? `<span class="hof-chip hof-chip-gold">스윕!</span>` : ""}
                    <div style="margin-top:4px;font-weight:700">${scoreTxt}</div>
                    <div class="tiny muted tnum">${h.year}년 ${h.week}주차${h.revenueBonus ? ` · 흥행 수익 +${fmtMoney(h.revenueBonus)}` : ""}</div>
                  </div>
                </div>`;
            })
            .join("")}
        </div>`
      : "";

    // 3) 역대 KBO 올스타전 아카이브
    const asgList = (ctx.allStarHistory || []).slice().reverse();
    const asgHtml = `
      <div class="hof-section-head">
        <h3>역대 KBO 올스타전 (${asgList.length}회)</h3>
        <span class="tiny muted">드림(삼성·두산·KT·SSG·롯데) vs 나눔(KIA·LG·한화·NC·키움)</span>
      </div>
      ${
        asgList.length
          ? `<div class="hof-pending-list">
              ${asgList
                .map((h) => {
                  const mvpTxt = h.mvp ? `${esc(h.mvp.name)}(${esc(h.mvp.teamName)})` : "-";
                  const derbyTxt = h.derby && h.derby.champion ? `${esc(h.derby.champion.name)}(${esc(h.derby.champion.teamName)})` : "-";
                  const mineCnt = (h.mySelections || []).length;
                  return `
                    <div class="hof-pending-card">
                      <div>
                        <strong>${h.year} KBO 올스타전</strong>
                        <span class="hof-chip hof-chip-gold">${esc(h.winner)} 승리 (${h.dreamScore} : ${h.nanumScore})</span>
                        <div class="tiny muted" style="margin-top:4px">
                          미스터 올스타: <strong>${mvpTxt}</strong> · 홈런더비 우승: <strong>${derbyTxt}</strong> · 내 구단 선발 ${mineCnt}명
                        </div>
                      </div>
                      <button type="button" class="btn btn-sm btn-primary" data-open-allstar-year="${h.year}">상세 보기</button>
                    </div>`;
                })
                .join("")}
            </div>`
          : `<div class="empty-box">아직 올스타전 기록이 없습니다. 정규시즌 7월 17일 올스타 브레이크에 자동 개최됩니다.</div>`
      }
    `;

    container.innerHTML = rivalTableHtml + recentHtml + asgHtml;
  }

  /** 올스타전 v2 결과 모달 (#gmModalBackdrop 프레임 재사용) */
  function openAllStarModal(ctx, report) {
    if (!report) return;
    const bd = $("gmModalBackdrop");
    const titleEl = $("gmModalTitle");
    const bodyEl = $("gmModalBody");
    if (!bd || !titleEl || !bodyEl) return;

    const dreamInn = (report.innings && Array.isArray(report.innings.dream)) ? report.innings.dream : [];
    const nanumInn = (report.innings && Array.isArray(report.innings.nanum)) ? report.innings.nanum : [];
    const innCount = Math.max(dreamInn.length, nanumInn.length);
    const scoreboardHtml = innCount
      ? `
        <div class="table-wrap" style="margin-bottom:12px">
          <table class="gm-table asg-scoreboard">
            <thead>
              <tr>
                <th>진영</th>
                ${Array.from({ length: innCount }, (_, i) => `<th>${i + 1}</th>`).join("")}
                <th>R</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>드림 올스타</td>
                ${Array.from({ length: innCount }, (_, i) => `<td class="tnum">${dreamInn[i] ?? 0}</td>`).join("")}
                <td class="tnum"><strong>${report.dreamScore}</strong></td>
              </tr>
              <tr>
                <td>나눔 올스타</td>
                ${Array.from({ length: innCount }, (_, i) => `<td class="tnum">${nanumInn[i] ?? 0}</td>`).join("")}
                <td class="tnum"><strong>${report.nanumScore}</strong></td>
              </tr>
            </tbody>
          </table>
        </div>`
      : `<div style="font-size:15px;font-weight:800;margin-bottom:10px">드림 ${report.dreamScore} : ${report.nanumScore} 나눔 (${esc(report.winner)} 승리)</div>`;

    const mvpHtml = report.mvp
      ? `<div class="asg-hi-card">
           <div class="k">미스터 올스타 (MVP)</div>
           <div class="v">${esc(report.mvp.name)} (${esc(report.mvp.pos)})</div>
           <div class="s">${esc(report.mvp.teamName)}${report.mvp.line ? ` · ${esc(report.mvp.line)}` : ""}</div>
         </div>`
      : "";
    const derbyHtml = report.derby && report.derby.champion
      ? `<div class="asg-hi-card">
           <div class="k">홈런 더비 우승</div>
           <div class="v">${esc(report.derby.champion.name)} (${esc(report.derby.champion.pos)})</div>
           <div class="s">${esc(report.derby.champion.teamName)} · 결승 ${report.derby.final ? `${report.derby.final.hrA}:${report.derby.final.hrB}` : ""}</div>
         </div>`
      : "";
    const fanVoteHtml = report.fanVoteLeader
      ? `<div class="asg-hi-card">
           <div class="k">팬 투표 전체 1위</div>
           <div class="v">${esc(report.fanVoteLeader.name)} (${esc(report.fanVoteLeader.pos)})</div>
           <div class="s">${esc(report.fanVoteLeader.teamName)} · ${Number(report.fanVoteLeader.votes || 0).toLocaleString()}표</div>
         </div>`
      : "";

    const rewardLines = (report.rewards && Array.isArray(report.rewards.summaryLines)) ? report.rewards.summaryLines : [];
    const rewardsBoxHtml = rewardLines.length
      ? `<div class="rivalry-summary-card">
           <div style="font-weight:800;font-size:12.5px;margin-bottom:4px">내 구단 올스타전 보상</div>
           <ul style="margin:0;padding-left:18px;font-size:12.5px">
             ${rewardLines.map((ln) => `<li>${esc(ln)}</li>`).join("")}
           </ul>
         </div>`
      : "";

    const mySel = Array.isArray(report.mySelections) ? report.mySelections : [];
    const renderMineTab = () =>
      mySel.length
        ? `<div class="table-wrap"><table class="gm-table">
            <thead><tr><th>선수명</th><th>포지션</th><th>진영</th><th>선발 구분</th><th>득표수</th></tr></thead>
            <tbody>
              ${mySel
                .map(
                  (m) => `<tr>
                    <td><strong>${esc(m.name)}</strong></td>
                    <td>${esc(m.pos)}</td>
                    <td>${esc(m.side)}</td>
                    <td>${m.selectionType === "BEST12" ? "베스트12" : "감독 추천"}</td>
                    <td class="tnum">${m.votes ? `${Number(m.votes).toLocaleString()}표` : "-"}</td>
                  </tr>`
                )
                .join("")}
            </tbody>
          </table></div>`
        : `<div class="empty-box">이번 올스타전에 선발된 내 구단 선수가 없습니다.</div>`;

    const renderDuelList = (title, duels) => `
      <div>
        <div style="font-weight:800;font-size:12.5px;margin-bottom:6px">${esc(title)}</div>
        ${(duels || [])
          .map(
            (d) => `<div class="asg-derby-duel">
              <span style="${d.winnerId === d.playerA.playerId ? "font-weight:800" : ""}">${esc(d.playerA.name)} (${esc(d.playerA.side)})</span>
              <span class="tnum"><strong>${d.hrA}</strong> : <strong>${d.hrB}</strong></span>
              <span style="${d.winnerId === d.playerB.playerId ? "font-weight:800" : ""}">${esc(d.playerB.name)} (${esc(d.playerB.side)})</span>
            </div>`
          )
          .join("")}
      </div>`;

    const renderDerbyTab = () =>
      report.derby
        ? `<div class="asg-derby-grid">
             ${renderDuelList("8강전", report.derby.quarterfinals)}
             <div>
               ${renderDuelList("4강전", report.derby.semifinals)}
               ${renderDuelList("결승전", report.derby.final ? [report.derby.final] : [])}
             </div>
           </div>`
        : `<div class="empty-box">홈런 더비 기록이 없습니다.</div>`;

    const renderRosterCol = (title, list) => `
      <div>
        <div style="font-weight:800;font-size:13px;margin-bottom:6px">${esc(title)} (${(list || []).length}명)</div>
        <div class="table-wrap"><table class="gm-table">
          <thead><tr><th>구분</th><th>포지션</th><th>선수</th><th>구단</th><th>WAR</th></tr></thead>
          <tbody>
            ${(list || [])
              .map(
                (m) => `<tr>
                  <td>${m.selectionType === "BEST12" ? "베스트12" : "추천"}</td>
                  <td>${esc(m.slot || m.pos)}</td>
                  <td><strong>${esc(m.name)}</strong></td>
                  <td>${esc(m.teamName)}</td>
                  <td class="tnum">${Number(m.war || 0).toFixed(1)}</td>
                </tr>`
              )
              .join("")}
          </tbody>
        </table></div>
      </div>`;

    const renderRostersTab = () => `
      <div class="asg-roster-grid">
        ${renderRosterCol("드림 올스타", report.dreamRoster)}
        ${renderRosterCol("나눔 올스타", report.nanumRoster)}
      </div>`;

    titleEl.textContent = `${report.year} KBO 올스타전 — ${report.winner} 올스타 승리 (${report.dreamScore} : ${report.nanumScore})`;
    bodyEl.innerHTML = `
      ${scoreboardHtml}
      <div class="asg-highlight-grid">${mvpHtml}${derbyHtml}${fanVoteHtml}</div>
      ${rewardsBoxHtml}
      <div class="subtab-bar" role="tablist" style="margin:12px 0 8px">
        <button type="button" class="subtab-btn active" data-asg-tab="mine">내 구단 선발 (${mySel.length})</button>
        <button type="button" class="subtab-btn" data-asg-tab="derby">홈런 더비</button>
        <button type="button" class="subtab-btn" data-asg-tab="rosters">드림 vs 나눔 로스터</button>
      </div>
      <div id="asgModalTabBody">${renderMineTab()}</div>
      <div style="display:flex;justify-content:flex-end;margin-top:14px">
        <button type="button" class="btn btn-primary" id="btnCloseAsgModal">확인</button>
      </div>
    `;

    bodyEl.querySelectorAll("[data-asg-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        bodyEl.querySelectorAll("[data-asg-tab]").forEach((b) => b.classList.toggle("active", b === btn));
        const tb = $("asgModalTabBody");
        if (!tb) return;
        const tab = btn.dataset.asgTab;
        tb.innerHTML = tab === "derby" ? renderDerbyTab() : tab === "rosters" ? renderRostersTab() : renderMineTab();
      });
    });

    const closeBtn = $("btnCloseAsgModal");
    if (closeBtn) {
      closeBtn.addEventListener("click", () => {
        bd.hidden = true;
      });
    }
    bd.hidden = false;
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * [시즌 결산 특집호 · 구단 납회 브리핑 모달]
   *   - 4장 스텝 슬라이드 + 1클릭 '한눈에 보기' 하이브리드
   *   - 기존 #gmModalBackdrop 재사용 (포커스 트랩 · Esc · --ui-zoom · 다크/라이트 테마 상속)
   * ═══════════════════════════════════════════════════════════════════════ */
  let _srKeyHandler = null;
  function openSeasonReviewModal(ctx, yearOrReport) {
    const bd = $("gmModalBackdrop");
    const titleEl = $("gmModalTitle");
    const bodyEl = $("gmModalBody");
    if (!bd || !titleEl || !bodyEl || !ctx || !GM.Retro || typeof GM.Retro.buildSeasonReviewPayload !== "function") return;

    const p = GM.Retro.buildSeasonReviewPayload(ctx, yearOrReport);
    if (!p) return;

    const sign = (v) => `${Number(v) >= 0 ? "+" : ""}${v}`;
    const toneClass = `sr-tone-${String(p.tone || "REBUILD").toLowerCase()}`;
    const slideTitles = ["1면 호외 · 시즌 총평", "올해의 주역 & 납회식", "단장 성적표 & 재정", "스토브리그 예고"];
    let step = 0;
    let overviewMode = false;

    const renderSlide0 = () => `
      <div class="sr-masthead ${toneClass}">
        <div class="sr-kicker">${esc(p.bannerTag)}</div>
        <h3 class="sr-headline">${esc(p.frontHeadline)}</h3>
        <div class="sr-hero-row">
          <div class="sr-hero-rank tnum">${p.rank}<span>위</span></div>
          <div class="sr-hero-meta">
            <div class="sr-hero-rec tnum">${p.record.w}승 ${p.record.l}패${p.record.d ? ` ${p.record.d}무` : ""}</div>
            <div class="tiny muted tnum">득점 ${p.record.rs} · 실점 ${p.record.ra} · 기대 승수 ${p.expectedWins}승 (운 ${sign(p.luckWins)}승)</div>
            <div class="sr-chips">
              ${p.postseason.isChamp ? `<span class="sr-chip gold">한국시리즈 우승</span>` : p.rank <= 5 ? `<span class="sr-chip">가을야구 진출</span>` : `<span class="sr-chip muted">정규시즌 마감</span>`}
              ${p.planProgress ? `<span class="sr-chip ${p.planProgress.achieved === true ? "good" : p.planProgress.achieved === false ? "bad" : ""}">3개년 목표: ${esc(p.planProgress.label)} ${p.planProgress.yearIndex}/${p.planProgress.totalYears}년 차 (목표 ${p.planProgress.targetRank}위${p.planProgress.achieved === true ? " 달성" : p.planProgress.achieved === false ? " 미달" : ""})</span>` : (p.goal ? `<span class="sr-chip ${p.goal.achieved ? "good" : "bad"}">구단주 목표(${p.goal.targetRank}위) ${p.goal.achieved ? "달성" : "미달"}</span>` : "")}
              ${p.postseason.championName && !p.postseason.isChamp ? `<span class="sr-chip muted">${p.year} KS 우승: ${esc(p.postseason.championName)}${p.postseason.ksMvpName ? ` (MVP ${esc(p.postseason.ksMvpName)})` : ""}</span>` : ""}
            </div>
          </div>
        </div>
        ${p.luckNote ? `<div class="sr-note">${esc(p.luckNote)}</div>` : ""}
      </div>`;

    const renderSlide1 = () => {
      const mBat = p.teamMvps && p.teamMvps.batter;
      const mPit = p.teamMvps && p.teamMvps.pitcher;
      return `
        <div class="sr-section">
          <div class="grid-2col">
            <div class="scout-card">
              <div class="tiny muted">올해의 팀 타자 MVP</div>
              ${mBat ? `<strong>${esc(mBat.name)} <span class="muted">${esc(mBat.pos)}</span></strong><div class="tiny tnum">WAR <strong>${mBat.war}</strong> · OVR ${mBat.ovr}</div><div class="tiny muted">${esc(mBat.line)}</div>` : `<div class="tiny muted">-</div>`}
            </div>
            <div class="scout-card">
              <div class="tiny muted">올해의 팀 투수 MVP</div>
              ${mPit ? `<strong>${esc(mPit.name)} <span class="muted">${esc(mPit.pos)}</span></strong><div class="tiny tnum">WAR <strong>${mPit.war}</strong> · OVR ${mPit.ovr}</div><div class="tiny muted">${esc(mPit.line)}</div>` : `<div class="tiny muted">-</div>`}
            </div>
          </div>
          ${p.teamAwards && p.teamAwards.length ? `<div class="sr-chips" style="margin-top:8px">${p.teamAwards.map((a) => `<span class="sr-chip gold">🏆 ${esc(a)}</span>`).join("")}</div>` : ""}
          <div class="sr-growth-row tiny">
            <span><strong>성장 TOP</strong>: ${(p.topGrowth || []).map((x) => `${esc(x.name)} ${x.ovrBefore}→<strong class="text-good">${x.ovrNow}</strong>`).join(" · ") || "해당 없음"}</span>
            ${(p.topDecline || []).length ? `<span><strong>하락</strong>: ${p.topDecline.map((x) => `${esc(x.name)} ${x.ovrBefore}→<strong class="text-bad">${x.ovrNow}</strong>`).join(" · ")}</span>` : ""}
          </div>
          ${p.farewell ? `<div class="sr-farewell tiny"><strong>작별 인사 · ${esc(p.farewell.name)}</strong>${p.farewell.pos ? ` (${esc(p.farewell.pos)})` : ""} — ${esc(p.farewell.note)}</div>` : ""}
          <div class="sr-voices">
            <div class="sr-voice"><span class="sr-voice-who">구단주</span><p>"${esc(p.voices.owner)}"</p></div>
            <div class="sr-voice"><span class="sr-voice-who">주장 · ${esc(p.voices.captainName)}</span><p>"${esc(p.voices.captain)}"</p></div>
            <div class="sr-voice"><span class="sr-voice-who">팬 여론 (팬심 ${p.voices.fanRatio})</span><p>"${esc(p.voices.fans)}"</p></div>
          </div>
        </div>`;
    };

    const renderSlide2 = () => {
      const rv = p.review;
      const fin = p.finance;
      const best = p.decisions.bestAcquisition;
      const dep = p.decisions.biggestDeparture;
      return `
        <div class="sr-section">
          <div class="sr-grade-banner">
            <div class="sr-stamp ${rv && (rv.grade === "S" || rv.grade === "A") ? "good" : rv && (rv.grade === "D" || rv.grade === "F") ? "bad" : ""}">${esc(rv ? rv.grade : "-")}</div>
            <div>
              <div class="tiny muted">${esc((rv && rv.archetypeLabel) || "구단주")} 연말 공식 평결${rv ? ` · 종합 ${rv.totalScore}점` : ""}</div>
              <strong>${esc((rv && rv.comment) || p.voices.owner)}</strong>
              ${p.pledge ? `<div class="tiny" style="margin-top:4px">개막 공약 '${esc(p.pledge.label)}' — <strong class="${p.pledge.achieved ? "text-good" : "text-bad"}">${p.pledge.achieved ? "달성" : "미달"}</strong></div>` : ""}
            </div>
          </div>
          <div class="grid-3col" style="margin-top:10px">
            <div class="scout-card">
              <div class="tiny muted">프런트 결정 순효과</div>
              <div class="metric-block-val tnum ${p.decisions.netDecisionWins >= 0 ? "text-good" : "text-bad"}">${sign(p.decisions.netDecisionWins)}승</div>
              <div class="tiny muted tnum">영입 +${p.decisions.acquiredWar} / 이탈 -${p.decisions.departedWar}</div>
            </div>
            <div class="scout-card">
              <div class="tiny muted">최고의 영입</div>
              ${best ? `<strong>${esc(best.name)}</strong><div class="tiny muted">${esc(best.routeLabel)} · WAR <strong class="text-good">${sign(best.war)}</strong></div>` : `<div class="tiny muted">해당 없음</div>`}
            </div>
            <div class="scout-card">
              <div class="tiny muted">가장 아쉬운 이탈</div>
              ${dep ? `<strong>${esc(dep.name)}</strong><div class="tiny muted">${esc(dep.destination)} · WAR ${dep.war}${dep.estimated ? "*" : ""}</div>` : `<div class="tiny muted">이탈 없음</div>`}
            </div>
          </div>
          ${fin ? `
            <div class="sr-fin-strip tiny tnum">
              <span>시즌 수익 <strong>${fmtMoney(fin.revenue)}</strong></span>
              <span>연봉 총액 <strong>${fmtMoney(fin.payroll)}</strong></span>
              <span>이월금 <strong>${fmtMoney(fin.carryover)}</strong></span>
              ${p.postseason.payout > 0 ? `<span>PS 배당 <strong class="text-good">+${fmtMoney(p.postseason.payout)}</strong></span>` : ""}
              ${fin.deficitWeeks > 0 ? `<span class="text-bad">적자 ${fin.deficitWeeks}주</span>` : `<span class="text-good">건전 흑자 마감</span>`}
            </div>` : ""}
        </div>`;
    };

    const renderSlide3 = () => `
      <div class="sr-section">
        <div class="scout-card" style="margin-bottom:10px">
          <strong class="tiny" style="display:block;margin-bottom:6px">내년 스토브리그 최우선 과제</strong>
          <ul class="sr-priority-list">
            ${(p.priorities || []).map((pr) => `<li>${esc(pr)}</li>`).join("")}
          </ul>
        </div>
        <div class="scout-card">
          <strong class="tiny" style="display:block;margin-bottom:6px">11월 5일 FA 공시 예정 · 우리 구단 핵심 선수</strong>
          ${(p.upcomingFA || []).length
            ? `<div class="sr-fa-list">${p.upcomingFA.map((f) => `<div class="sr-fa-item"><strong>${esc(f.name)}</strong> <span class="tiny muted">${esc(f.pos)} · ${f.age}세 · OVR ${f.ovr}</span> <span class="tiny tnum">올해 WAR <strong>${f.war}</strong></span></div>`).join("")}</div>`
            : `<div class="tiny muted">주요 내부 FA 이탈 대상이 없습니다. 외부 영입·육성에 집중할 수 있습니다.</div>`}
        </div>
        <div class="sr-closing-note tiny muted">
          ${p.year}년 시즌의 모든 기록이 구단 연감에 봉인되었습니다. 이제 스토브리그에서 새 시즌을 설계할 차례입니다.
        </div>
      </div>`;

    const slides = [renderSlide0, renderSlide1, renderSlide2, renderSlide3];

    const cleanup = () => {
      if (_srKeyHandler) {
        document.removeEventListener("keydown", _srKeyHandler);
        _srKeyHandler = null;
      }
    };

    const closeModal = (goRecords = false) => {
      cleanup();
      bd.hidden = true;
      if (goRecords && B().STATE && B().renderAll) {
        B().STATE.activeTab = "records";
        B().STATE.recordsSubTab = "retro";
        B().renderAll();
      } else if (!goRecords && B().showToast) {
        B().showToast("기록실 > 시즌 회고에서 언제든 결산 특집호를 다시 볼 수 있습니다.", "info");
      }
    };

    const paint = () => {
      titleEl.textContent = `${p.year} ${p.teamName} 시즌 결산 특집호`;
      bodyEl.innerHTML = `
        <div class="sr-wrap">
          <div class="sr-topbar">
            <span class="tiny muted">${overviewMode ? "전체 요약 보기" : `${step + 1} / ${slides.length}장 · ${slideTitles[step]}`}</span>
            <div style="display:flex;gap:6px">
              <button type="button" class="btn-xs ghost" id="srToggleOverview">${overviewMode ? "슬라이드 보기" : "한눈에 보기"}</button>
              <button type="button" class="btn-xs ghost" id="srSkipBtn">건너뛰기</button>
            </div>
          </div>
          <div class="sr-stage" aria-live="polite">
            ${overviewMode ? slides.map((fn, idx) => `<div class="sr-overview-block"><div class="sr-overview-label">${idx + 1}. ${slideTitles[idx]}</div>${fn()}</div>`).join("") : slides[step]()}
          </div>
          <div class="sr-nav">
            ${overviewMode
              ? `<button type="button" class="btn ghost" id="srGoRecordsBtn">기록실 상세 보기</button>
                 <button type="button" class="btn primary" id="srFinishBtn">${esc(p.ctaLabel)}</button>`
              : `<button type="button" class="btn ghost" id="srPrevBtn" ${step === 0 ? "disabled" : ""}>← 이전</button>
                 <div class="sr-dots" role="tablist" aria-label="시즌 결산 페이지">
                   ${slideTitles.map((t, i) => `<button type="button" class="sr-dot ${i === step ? "active" : ""}" data-sr-step="${i}" aria-label="${i + 1}/4장: ${esc(t)}" ${i === step ? 'aria-current="step"' : ""}></button>`).join("")}
                 </div>
                 ${step < slides.length - 1
                   ? `<button type="button" class="btn primary" id="srNextBtn">다음 →</button>`
                   : `<div style="display:flex;gap:6px"><button type="button" class="btn ghost" id="srGoRecordsBtn">기록실 상세</button><button type="button" class="btn primary" id="srFinishBtn">${esc(p.ctaLabel)}</button></div>`}`}
          </div>
        </div>`;

      const tog = $("srToggleOverview");
      if (tog) tog.addEventListener("click", () => { overviewMode = !overviewMode; paint(); });
      const skip = $("srSkipBtn");
      if (skip) skip.addEventListener("click", () => closeModal(false));
      const prev = $("srPrevBtn");
      if (prev) prev.addEventListener("click", () => { if (step > 0) { step -= 1; paint(); } });
      const next = $("srNextBtn");
      if (next) next.addEventListener("click", () => { if (step < slides.length - 1) { step += 1; paint(); } });
      const fin = $("srFinishBtn");
      if (fin) fin.addEventListener("click", () => closeModal(false));
      const recBtn = $("srGoRecordsBtn");
      if (recBtn) recBtn.addEventListener("click", () => closeModal(true));
      bodyEl.querySelectorAll("[data-sr-step]").forEach((dot) => {
        dot.addEventListener("click", () => {
          step = Number(dot.dataset.srStep) || 0;
          paint();
        });
      });
    };

    cleanup();
    _srKeyHandler = (ev) => {
      if (bd.hidden) { cleanup(); return; }
      if (ev.key === "Escape") { cleanup(); return; }
      if (overviewMode) return;
      if (ev.key === "ArrowRight") {
        ev.preventDefault();
        if (step < slides.length - 1) { step += 1; paint(); }
      } else if (ev.key === "ArrowLeft") {
        ev.preventDefault();
        if (step > 0) { step -= 1; paint(); }
      } else if (ev.key >= "1" && ev.key <= "4") {
        step = Number(ev.key) - 1;
        paint();
      } else if (ev.key === "Enter" && document.activeElement && !document.activeElement.closest("button")) {
        ev.preventDefault();
        if (step < slides.length - 1) { step += 1; paint(); } else { closeModal(false); }
      }
    };
    document.addEventListener("keydown", _srKeyHandler);
    paint();
    bd.hidden = false;
  }

  GM.UIRecords = {
    renderHonorNoticeBanner,
    renderSeasonRetroHtml,
    renderRecordsTab,
    renderHallOfFameSubtab,
    renderRivalryAllStarSubtab,
    openAllStarModal,
    openSeasonReviewModal
  };
})(typeof window !== "undefined" ? window : globalThis);
