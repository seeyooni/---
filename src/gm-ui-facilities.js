/**
 * KBO 단장 모드 — 구단 운영 · 구장 · 시설 · 감독/부서장 UI 서브모듈 (KBO_GM.UIFacilities)
 * 공용 헬퍼는 실행 시점에 window.KBO_GM.UIBridge를 통해 참조한다.
 */
(function (root) {
  "use strict";
  const GM = (root.KBO_GM = root.KBO_GM || {});
  const B = () => GM.UIBridge || {};
  const $ = (id) => B().$(id);
  const esc = (s) => B().esc(s);
  const fmtMoney = (m) => B().fmtMoney(m);
  const clamp = (v, lo, hi) => B().clamp(v, lo, hi);
  const statusLabel = (s) => B().statusLabel(s);
  const coachTraitText = (c) => B().coachTraitText(c);
  const applyFacilitiesFace = () => B().applyFacilitiesFace && B().applyFacilitiesFace();
  const applyManagerFace = () => B().applyManagerFace && B().applyManagerFace();

  /* [§design 6개월 ED 델타 뷰] 시설 레벨 밴드 + 현재→다음 효과 — 투자 결정의 감각(밴드는 보조, 텍스트가 본체).
     계약·이적 › 샐러리캡·비FA 패널이 단일 사용처다(T3 조각 6 이전: front5·시설 탭 공유). */
  function facilityLevelBandHtml(fKey, curLv) {
    const spec = GM.Extensions && GM.Extensions.FACILITY_SPECS ? GM.Extensions.FACILITY_SPECS[fKey] : null;
    if (!spec) return "";
    const next = curLv + 1;
    const pick = (map) => (map && map[next] != null && map[curLv] != null ? { cur: map[curLv], nx: map[next] } : null);
    let delta = null;
    if (fKey === "rehabCenter") { const r = pick(spec.injuryRiskMultiplier); if (r) delta = `부상 위험 −${Math.round((1 - r.cur) * 100)}% → −${Math.round((1 - r.nx) * 100)}%`; }
    else if (fKey === "biomechLab") { const r = pick(spec.tpGainMultiplier); if (r) delta = `2군 성장 +${Math.round((r.cur - 1) * 100)}% → +${Math.round((r.nx - 1) * 100)}%`; }
    else if (fKey === "scoutHq") { const r = pick(spec.maxScoutsByLevel); if (r) delta = `파견 정원 ${r.cur}명 → ${r.nx}명`; }
    else if (fKey === "stadium") { const r = pick(spec.capacityMul); if (r) delta = `수용인원 +${Math.round((r.cur - 1) * 100)}% → +${Math.round((r.nx - 1) * 100)}%`; }
    const cells = Array.from({ length: 5 }, (_, i) => `<span class="fac-lv-cell${i < curLv ? " on" : ""}${i === curLv && curLv < 5 ? " next" : ""}"></span>`).join("");
    return `<div class="fac-lv">
                <span class="fac-lv-band" role="img" aria-label="시설 레벨 ${curLv} / 5">${cells}</span>
                <span class="tiny muted tnum" style="margin-top:4px;display:block">Lv.${curLv} / 5${delta ? ` · ${delta}` : " · 최고 단계"}</span>
              </div>`;
  }

  function renderFacilitiesTab() {
    const STATE = B().STATE;
    applyFacilitiesFace();
    const ctx = STATE.ctx;
    const container = $("facilitiesTabContainer");
    if (!ctx || !container || !GM.Extensions) return;

    const userTeam = ctx.getUserTeam();
    const ext = GM.Extensions;
    const fac = ext.ensureTeamFacilities(userTeam);
    const facEff = ext.getTeamFacilityEffects(userTeam);
    // [T3 조각 4] 상무·2군 육성·훈련 표는 선수단으로 일원화(중복 제거) — 시설 탭은 시설·구장만 담당
    const parkPresets = ext.PARK_REMODEL_PRESETS || {};
    const curParkPreset = userTeam.parkPresetKey || "NEUTRAL";

    const availBudget = userTeam.getAvailableBudget();
    const facCardsHtml = ["rehabCenter", "biomechLab", "scoutHq", "stadium"]
      .map((fKey) => {
        const spec = ext.FACILITY_SPECS[fKey];
        const curLv = fac[fKey] || 1;
        const nextLv = curLv + 1;
        const nextCost = spec.costsByNextLevel[nextLv] || 0;
        const isMax = curLv >= 5;
        const canAfford = availBudget >= nextCost;
        return `
          <div class="panel" style="margin-bottom:0">
            <div class="panel-head">
              <div>
                <h3 class="panel-title">${esc(spec.name)}</h3>
                ${facilityLevelBandHtml(fKey, curLv)}
              </div>
            </div>
            <!-- [복잡도 2차-16] 배너 흡수 — 스카우트 레벨(배너의 고유 항목)은 스카우트 본부 카드에 병기, 나머지 4수치는 아래 Lv 밴드가 담당 -->
            <p class="tiny" style="margin:8px 0 14px;line-height:1.55">${esc(spec.desc)}${fKey === "scoutHq" ? ` · 현재 스카우트 레벨 <strong class="tnum">Lv.${ctx.scoutLevel || 1}</strong>` : ""}</p>
            <button type="button" class="btn-primary" style="width:100%" data-upgrade-facility="${fKey}" ${isMax || !canAfford ? "disabled" : ""} title="${!isMax && !canAfford ? `여유 예산(${fmtMoney(availBudget)})이 부족합니다` : ""}">
              ${isMax ? "최고 단계 (Lv.5 완료)" : canAfford ? `Lv.${nextLv} 증축 투자 (${fmtMoney(nextCost)})` : `예산 부족 · 필요 ${fmtMoney(nextCost)} (여유 ${fmtMoney(availBudget)})`}
            </button>
          </div>
        `;
      })
      .join("");

    // [복잡도 2차-16·승인] "실시간 보너스" 배너 제거 — 5항목 중 4항목은 카드 Lv 밴드(현재값)와 동일, 고유분(스카우트 레벨)은 카드에 흡수.
    container.innerHTML = `
      <div style="display:grid;gap:16px">
        <div class="grid-2col">
          ${facCardsHtml}
        </div>
      </div>
    `;

    // [T3 조각 8] 펜스 리모델링은 구장 운영 면으로 분리(이동만) — 시설(R&D) 면은 배너+시설 카드만
    const parkBox = $("parkRemodelBox");
    if (parkBox) {
      const pkNow = userTeam.park || { name: `${userTeam.city || userTeam.name} 홈구장`, hr: 1.0, xbh: 1.0, hit: 1.0, dome: false };
      const pfRow = (label, val) => {
        const v = Number(val) || 1.0;
        const pct = clamp(((v - 0.7) / 0.6) * 100, 5, 100);
        const cls = v >= 1.04 ? "hitter" : v <= 0.96 ? "pitcher" : "";
        const tag = v >= 1.04 ? "타자 유리" : v <= 0.96 ? "투수 유리" : "중립";
        return `
          <div class="pf-row">
            <span class="muted">${esc(label)}</span>
            <div class="pf-track" title="${esc(label)} ${v.toFixed(2)} (${tag})">
              <span class="pf-mid"></span>
              <div class="pf-fill ${cls}" style="width:${pct.toFixed(1)}%"></div>
            </div>
            <strong class="tnum" style="text-align:right">${v.toFixed(2)}</strong>
          </div>`;
      };

      const sp = typeof ext.ensureStadiumProjects === "function" ? ext.ensureStadiumProjects(userTeam) : { completed: [], active: null };
      const projectsMap = ext.STADIUM_PROJECTS || {};
      const curDateIso = String(ctx.currentDate || `${ctx.currentYear || 2025}-01-01`).slice(0, 10);
      const dayDiff = (a, b) => {
        const pa = String(a || "").split("-").map(Number);
        const pb = String(b || "").split("-").map(Number);
        return Math.round((Date.UTC(pb[0] || 2025, (pb[1] || 1) - 1, pb[2] || 1) - Date.UTC(pa[0] || 2025, (pa[1] || 1) - 1, pa[2] || 1)) / 86400000);
      };

      let activeProjHtml = "";
      if (sp.active) {
        const totalD = Math.max(1, Number(sp.active.totalDays) || 365);
        const remD = Math.max(0, dayDiff(curDateIso, sp.active.endDate));
        const pct = clamp(Math.round(((totalD - remD) / totalD) * 100), 0, 100);
        const remY = Math.floor(remD / 365);
        const remM = Math.min(11, Math.floor((remD % 365) / 30));
        const remLabel =
          remY > 0
            ? remM > 0
              ? `약 ${remY}년 ${remM}개월 (${remD}일)`
              : `약 ${remY}년 (${remD}일)`
            : remM > 0
              ? `약 ${remM}개월 (${remD}일)`
              : `${remD}일`;
        activeProjHtml = `
          <div class="stadium-proj-progress">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
              <strong>공사 진행 중: ${esc(sp.active.label)}</strong>
              <span class="tiny tnum">진행률 <strong>${pct}%</strong> · 잔여 ${esc(remLabel)} · 완공 예정 ${esc(sp.active.endDate)}</span>
            </div>
            <div class="stadium-proj-bar"><span style="width:${pct}%"></span></div>
          </div>`;
      }

      const projCardsHtml = Object.values(projectsMap)
        .map((proj) => {
          const isDone = (sp.completed || []).includes(proj.key);
          const isActive = sp.active && sp.active.projectKey === proj.key;
          const busyOther = Boolean(sp.active && !isActive);
          const cardCls = isDone ? "done" : isActive ? "active" : "";
          const badge = isDone
            ? `<span class="scout-rank-tag">완공 보유</span>`
            : isActive
              ? `<span class="scout-rank-tag">공사 중</span>`
              : `<span class="tiny muted tnum">${esc(proj.durationLabel)}</span>`;
          const btnText = isDone
            ? "완공 보유 중"
            : isActive
              ? `공사 중 (완공 ${esc(sp.active.endDate)})`
              : busyOther
                ? "다른 공사 진행 중"
                : `착공 착수 (${fmtMoney(proj.costManwon)})`;
          return `
            <div class="stadium-proj-card ${cardCls}">
              <div>
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
                  <strong>${esc(proj.name)}</strong>
                  ${badge}
                </div>
                <div class="tiny muted" style="margin-top:6px;line-height:1.5">${esc(proj.desc)}</div>
              </div>
              <button type="button" class="btn-xs ${isDone || isActive || busyOther ? "ghost" : "primary"}" style="width:100%" data-start-stadium-project="${esc(proj.key)}" ${isDone || isActive || busyOther ? "disabled" : ""}>
                ${btnText}
              </button>
            </div>`;
        })
        .join("");

      parkBox.innerHTML = `
        <div style="display:grid;gap:14px">
          <div class="panel" style="margin-bottom:0">
            <div class="panel-head">
              <div>
                <h3 class="panel-title">홈구장 파크팩터 & 외야 펜스 리모델링</h3>
                <div class="tiny">현재 구장: <strong>${esc(pkNow.name || "홈구장")}</strong>${pkNow.dome ? " · <strong>돔 구장</strong>" : " · 야외 구장"} — 팀 컬러에 맞춰 외야 펜스 거리와 높이를 조정합니다.</div>
              </div>
            </div>
            <div class="park-factor-bars">
              ${pfRow("홈런 (HR)", pkNow.hr)}
              ${pfRow("장타 (XBH)", pkNow.xbh)}
              ${pfRow("안타 (HIT)", pkNow.hit)}
            </div>
            <div style="display:grid;gap:8px">
              ${Object.values(parkPresets)
                .map(
                  (pk) => `
                  <div class="scout-card" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                    <div>
                      <strong>${esc(pk.label)}</strong>
                      <div class="tiny muted">${esc(pk.desc)}</div>
                    </div>
                    <button type="button" class="btn-xs ${curParkPreset === pk.key ? "ghost" : "primary"}" data-remodel-park="${esc(pk.key)}" ${curParkPreset === pk.key ? "disabled" : ""}>
                      ${curParkPreset === pk.key ? "현재 적용 중" : `개조 (${fmtMoney(pk.costManwon)})`}
                    </button>
                  </div>
                `
                )
                .join("")}
            </div>
          </div>
          <div class="panel" style="margin-bottom:0">
            <div class="panel-head">
              <div>
                <h3 class="panel-title">구장 대형 프로젝트 (1~4년 장기 공사)</h3>
                <div class="tiny">구단당 1건씩 착공할 수 있으며, 완공 시 영구 보너스(돔 전환·스카이박스 주간 수익·아카데미 육성·부상 감소)가 적용됩니다.</div>
              </div>
            </div>
            ${activeProjHtml}
            <div class="stadium-proj-grid">
              ${projCardsHtml}
            </div>
          </div>
        </div>
      `;
    }

    // [§3-14] 구장 운영 정책 — 상태줄 갱신 + 셀렉트 현재값 동기화 (패널 본체는 index.html 정적 마크업)
    const opsStatus = $("stadiumOpsStatus");
    const ticketSel = $("ticketPolicySelect");
    const finOps = GM.Economy ? GM.Economy.getFinanceSummary(ctx, userTeam) : null;
    const stars85 = (userTeam.roster1G || []).filter((p) => typeof p.getTrueOvr === "function" && p.getTrueOvr() >= 85).length;
    if (opsStatus) {
      const lw = finOps && finOps.lastWeek;
      const capNow = Math.round(((GM.Economy && GM.Economy.STADIUM_CAPACITY && GM.Economy.STADIUM_CAPACITY[userTeam.id]) || 20000) * facEff.stadiumCapacityMul);
      // [요청] 성적 → 직관 → 수입의 체감 표시: 승률·순위가 관중률에 준 보정(%p)
      const perfTxt =
        lw && lw.season != null && lw.rank != null
          ? `성적(승률 ${(lw.season * 100).toFixed(1)}% · ${lw.rank}위) 관중률 <strong class="${lw.perfAdj >= 0 ? "text-good" : "text-bad"}">${lw.perfAdj >= 0 ? "+" : "−"}${Math.abs(lw.perfAdj * 100).toFixed(1)}%p</strong>`
          : null;
      opsStatus.innerHTML = `
        지난주 관중 <strong>${lw ? Number(lw.attendance).toLocaleString() + "명" : "—"}</strong> ·
        입장수입 <strong>${lw ? "+" + fmtMoney(lw.gate) : "—"}</strong> ·
        현재 수용 <strong>${capNow.toLocaleString()}석</strong> (구장 Lv.${facEff.stadiumLv} ×${facEff.stadiumCapacityMul.toFixed(2)}) ·
        ${facEff.premiumWeeklyRevenue > 0 ? `스카이박스 <strong>+${fmtMoney(facEff.premiumWeeklyRevenue)}/주</strong> · ` : ""}
        1군 스타(85+) <strong>${stars85}명</strong> (관중률 +${(Math.min(stars85, 5) * 0.8).toFixed(1)}%p)
        ${perfTxt ? ` · ${perfTxt} <span class="tiny muted">— 성적이 좋을수록 직관·수입이 늘어납니다</span>` : ""}
      `;
    }
    if (ticketSel) ticketSel.value = userTeam.ticketPolicy || "normal";

    // [§design 6개월 ED 델타 뷰-3] 티켓 3단계 비교 — 세 정책의 가격·관중·팬심·예상 입장수입을 나란히
    const cmpEl = $("ticketPolicyCompare");
    if (cmpEl && GM.Economy && GM.Economy.TICKET_POLICY) {
      const TP = GM.Economy.TICKET_POLICY;
      const curPolicy = userTeam.ticketPolicy || "normal";
      const lwCmp = finOps && finOps.lastWeek; // lw 는 위 opsStatus 블록 스코프 — 여기서 다시 꺼낸다
      cmpEl.innerHTML = Object.values(TP)
        .map((p) => {
          // [복잡도 1차·감사8 정합] 기존 `lwCmp.attendance × (1+p.occAdj)` 는 저장 관중이 이미 '현 정책 occAdj'를
          //  포함해 이중 가산(실정산 대비 −2.4~+3.3%). 실정산 구조 그대로 — 정책 간 occAdj 차이만 관중률에 가산해 재계산.
          const curOccAdj = (TP[curPolicy] || {}).occAdj || 0;
          const estOcc = lwCmp ? clamp((Number(lwCmp.occupancy) || 0) + (p.occAdj - curOccAdj), 0.1, 1.0) : null;
          const est = lwCmp
            ? Math.round((Math.round((Number(lwCmp.capacity) || 20000) * estOcc * (GM.Economy.HOME_GAMES_PER_WEEK || 3)) * p.price) / 10000) // 홈 경기 수 — gm-economy 상수 단일 출처
            : null;
          const occ = `${p.occAdj > 0 ? "+" : p.occAdj < 0 ? "−" : "±"}${Math.abs(p.occAdj * 100).toFixed(1)}%p`;
          const fan = p.fanAdj === 0 ? "변동 없음" : `${p.fanAdj > 0 ? "+" : "−"}${Math.abs(p.fanAdj).toFixed(2)}/주`;
          return `
          <div class="scout-card ticket-cmp ${p.key === curPolicy ? "cur" : ""}" data-select-ticket-policy="${esc(p.key)}" role="button" tabindex="0" aria-pressed="${p.key === curPolicy ? "true" : "false"}" title="클릭하여 ${esc(p.label)} 정책 즉시 적용">
            <div class="scout-card-head">
              <strong>${esc(p.label)}</strong>
              ${p.key === curPolicy ? `<span class="scout-rank-tag">현재 적용</span>` : ""}
            </div>
            <div class="tc-price">${p.price.toLocaleString()}원</div>
            <div class="tiny muted" style="margin-top:4px;line-height:1.6">
              관중률 <strong>${occ}</strong> · 팬심 <strong>${fan}</strong><br>
              ${est != null ? `지난주 관중 기준 예상 입장수입 <strong class="tnum">+${fmtMoney(est)}</strong>` : "예상 입장수입 — 주간 진행 후 표시"}
            </div>
          </div>`;
        })
        .join("");
    }

    // [스폰서·유니폼 마케팅 경영] 패널 렌더링
    const mktEl = $("marketingOpsPanel");
    if (mktEl && GM.Economy && typeof GM.Economy.getMarketingSummary === "function") {
      const mkt = GM.Economy.getMarketingSummary(ctx, userTeam);
      const cfg = GM.Economy.UNIFORM_CONFIG || {};
      const sponsors = Object.values(GM.Economy.SPONSOR_OFFERS || {});
      const specials = Object.values(GM.Economy.SPECIAL_UNIFORMS || {});
      const availNow = GM.Economy.availableBudget(userTeam);
      const storeBtnHtml = mkt.directStore
        ? `<span class="mkt-boost-chip">구단 직영 스토어 운영 중 · 순수익률 ${Math.round(mkt.marginRate * 100)}%</span>`
        : `<button type="button" class="btn-xs primary" data-mkt-action="upgrade-store" ${availNow < (cfg.directUpgradeCost || 30000) ? "disabled" : ""}>직영 스토어 전환 (${fmtMoney(cfg.directUpgradeCost || 30000)} · 순수익 15%→28%)</button>`;

      const activeBoostHtml = mkt.activeBoosts.length
        ? mkt.activeBoosts
            .map((b) => `<span class="mkt-boost-chip">${esc(b.label)} +${Math.round((b.boost || 0) * 100)}% (${esc(b.weeksLeft)}주 남음)</span>`)
            .join(" ")
        : `<span class="tiny muted">진행 중인 컬래버 부스트 없음</span>`;

      const sponsorCardsHtml = sponsors
        .map((sp) => {
          const isCur = mkt.sponsor && mkt.sponsor.key === sp.key;
          const btnHtml = isCur
            ? `<span class="scout-rank-tag">${mkt.sponsorLocked ? "계약 확정" : "현재 적용"}</span>`
            : mkt.canChangeSponsor
              ? `<button type="button" class="btn-xs primary" data-mkt-action="select-sponsor" data-mkt-key="${esc(sp.key)}">계약 체결</button>`
              : `<span class="tiny muted">${mkt.sponsorLocked ? "시즌 고정" : "5주차 마감"}</span>`;
          return `
            <div class="scout-card ticket-cmp ${isCur ? "cur" : ""}">
              <div class="scout-card-head">
                <strong>${esc(sp.label)}</strong>
                ${btnHtml}
              </div>
              <div class="tiny muted">${esc(sp.sector)}</div>
              <div class="tc-price tnum">고정 ${fmtMoney(sp.fixedSeason)}</div>
              <div class="tiny muted" style="margin-top:4px;line-height:1.5">${esc(sp.desc)}</div>
            </div>
          `;
        })
        .join("");

      const specialCardsHtml = specials
        .map((sp) => {
          const isRunning = mkt.activeBoosts.some((b) => b && b.key === sp.key);
          const canLaunch = !isRunning && mkt.specialRemaining > 0 && availNow >= sp.cost;
          const btnLabel = isRunning
            ? "진행 중"
            : mkt.specialRemaining <= 0
              ? "시즌 한도 소진"
              : `출시 (${fmtMoney(sp.cost)})`;
          return `
            <div class="scout-card">
              <div class="scout-card-head">
                <strong>${esc(sp.label)}</strong>
                <button type="button" class="btn-xs ${canLaunch ? "primary" : ""}" data-mkt-action="launch-special" data-mkt-key="${esc(sp.key)}" ${canLaunch ? "" : "disabled"}>${esc(btnLabel)}</button>
              </div>
              <div class="tiny muted" style="margin-top:4px;line-height:1.5">${esc(sp.desc)}</div>
            </div>
          `;
        })
        .join("");

      const rankRowsHtml = mkt.topPlayers.length
        ? `
          <table class="mkt-rank-table tnum">
            <thead>
              <tr>
                <th>순위</th>
                <th>선수</th>
                <th>포지션 · OVR</th>
                <th class="num">누적 판매량</th>
                <th class="num">점유율</th>
                <th class="num">추정 매출</th>
              </tr>
            </thead>
            <tbody>
              ${mkt.topPlayers
                .map(
                  (p) => `
                <tr>
                  <td><strong>${esc(p.rank)}위</strong></td>
                  <td><strong>${esc(p.name)}</strong></td>
                  <td class="muted">${esc(p.pos)} · ${esc(p.ovr)}</td>
                  <td class="num">${Number(p.units).toLocaleString()}장</td>
                  <td class="num">${Number(p.sharePct).toFixed(1)}%</td>
                  <td class="num">${fmtMoney(p.revenueManwon)}</td>
                </tr>
              `
                )
                .join("")}
            </tbody>
          </table>
        `
        : `<div class="empty-box" style="margin-top:6px">정규시즌 주간 경기가 진행되면 1군 선수별 유니폼 판매 TOP 5 랭킹이 집계됩니다.</div>`;

      mktEl.innerHTML = `
        <div class="panel-head">
          <div>
            <h3 class="panel-title">스폰서 · 유니폼 마케팅 경영</h3>
            <div class="tiny">어센틱(마킹 포함) ${cfg.authenticMarkingPrice || 15.9}만 · 레플리카 ${cfg.replicaMarkingPrice || 11.1}만 (혼합 평균 ${cfg.avgPrice || 13.5}만 원) · <strong>팬심(${Math.round(userTeam.fanRatio || 55)}%)이 오를수록 판매량 확대</strong></div>
          </div>
          <div>${storeBtnHtml}</div>
        </div>
        <div class="mkt-kpi-grid tnum">
          <div class="mkt-kpi-card">
            <div class="mkt-kpi-label">시즌 누적 유니폼 판매</div>
            <div class="mkt-kpi-val">${Number(mkt.seasonUnits).toLocaleString()}장</div>
            <div class="mkt-kpi-sub">팬심 판매 배율 <strong>×${Number(mkt.fanMul).toFixed(2)}</strong>${mkt.lastWeek ? ` · 지난주 ${Number(mkt.lastWeek.uniformUnits).toLocaleString()}장` : ""}</div>
          </div>
          <div class="mkt-kpi-card">
            <div class="mkt-kpi-label">유니폼 추정 총 매출</div>
            <div class="mkt-kpi-val">${fmtMoney(mkt.seasonGross)}</div>
            <div class="mkt-kpi-sub">선수 마킹 로열티(5%) ${fmtMoney(mkt.seasonRoyalty)}</div>
          </div>
          <div class="mkt-kpi-card">
            <div class="mkt-kpi-label">구단 유니폼 순수익</div>
            <div class="mkt-kpi-val text-good">+${fmtMoney(mkt.seasonNet)}</div>
            <div class="mkt-kpi-sub">${mkt.directStore ? "구단 직영 스토어 (28%)" : "공급사 위탁 판매 (15%)"}</div>
          </div>
          <div class="mkt-kpi-card">
            <div class="mkt-kpi-label">스폰서 · 기본 구장 광고</div>
            <div class="mkt-kpi-val text-good">+${fmtMoney(mkt.seasonSponsorFixed + mkt.seasonBaseAd + mkt.sponsorBonusPaid)}</div>
            <div class="mkt-kpi-sub">${esc(mkt.sponsor.label)}${mkt.sponsorBonusPaid > 0 ? ` · 보너스 +${fmtMoney(mkt.sponsorBonusPaid)}` : ""}</div>
          </div>
        </div>

        <div class="mkt-section-head">
          <span>메인 스폰서 계약 (시즌 1종 · 정규시즌 4주차까지 선택 가능)</span>
          <span class="tiny muted">${mkt.sponsorLocked ? "이번 시즌 계약 확정" : mkt.canChangeSponsor ? "계약 변경 가능" : "기본 계약 적용 중"}</span>
        </div>
        <div class="mkt-grid-3">${sponsorCardsHtml}</div>

        <div class="mkt-section-head">
          <span>스페셜 · 컬래버 유니폼 출시 (시즌 잔여 ${mkt.specialRemaining}/${cfg.maxSpecialsPerSeason || 2}회)</span>
          <div>${activeBoostHtml}</div>
        </div>
        <div class="mkt-grid-3">${specialCardsHtml}</div>

        <div class="mkt-section-head">
          <span>구단 유니폼 판매 TOP 5 랭킹</span>
          <span class="tiny muted">1군 OVR · 젊은 스타 · 시즌 활약 반영</span>
        </div>
        ${rankRowsHtml}
      `;
    }
  }

  // [T3 조각 5] 감독 외압·파국·공문 컨트롤 타워 — front5 섹션 11에서 감독 탭으로 이관(이동만)
  function buildManagerConflictTowerHtml(userTeam) {
    const STATE = B().STATE;
    const mc = GM.ManagerConflict || GM.RealisticGM || GM.Extensions;
    if (!mc || typeof mc.ensureManagerConflictState !== "function") return "";
    const st = mc.ensureManagerConflictState(userTeam);
    const severanceManwon = st.remainingContractYears * st.annualSalaryManwon;
    const stageLabels = [
      "정상 (협업 체제 유지)",
      "[1단계 파국] 감독 언론 인터뷰 프런트 야구 공개 비판 (팬 민심 -15)",
      "[2단계 파국] 감독 자진 사퇴 배수진 & 구단주 이사회 중재 청문회 개최",
      "[3단계 파국] 단장 직권 감독 경질 선택지 활성화 (잔여 계약 위약금 예산 차감)"
    ];
    // [수정·감사5] 당해 연도 PENDING 만 — 지난해 만료 문서가 버튼(이행/기각)까지 달고 남던 표시 허수 제거
    const pendingDirs = (st.activeTradeDirectives || []).filter(
      (d) => d.status === "PENDING" && String(d.id || "").indexOf(`DIRECTIVE_${(STATE.ctx && STATE.ctx.currentYear) || 2025}_`) === 0
    );
    const cands = mc.REPLACEMENT_MANAGER_CANDIDATES || [];

    return `
      <div class="panel" style="margin-bottom:0;border:1px solid ${st.managerTrust <= 20 ? "var(--bad)" : "var(--border)"}">
        <div class="panel-head">
          <div>
            <h3 class="panel-title">감독 요구 및 프런트 갈등 외압 시스템</h3>
            <div class="tiny">보호선수 명단 감독 외압 · 핵심선수 트레이드 거부권 및 핀포인트 수혈 요청 · 갈등 게이지 및 1~3단계 파국 처리</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="btn-xs primary" data-open-protection-mandate="${STATE.protectionMode || "FA_20"}">보호명단 감독 외압 모달</button>
            <button type="button" class="btn-xs" data-issue-trade-directive="1">약점포지션 수혈 공문 발행</button>
            ${GM.isDebugMode && GM.isDebugMode() ? `<button type="button" class="btn-xs ghost" data-sim-manager-crisis="1">갈등 파국(신임도≤20) 시뮬레이션</button>` : ""}
          </div>
        </div>

        <!-- 갈등 게이지 & 신임도 요약 배너 -->
        <div class="weekly-summary-banner" style="margin-bottom:10px">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px">
            <div>
              현 1군 감독: <strong>${esc(st.managerName)} (${esc(st.managerStyle)})</strong> ·
              잔여 계약: <strong>${st.remainingContractYears}년 (연봉 ${fmtMoney(st.annualSalaryManwon)} / 경질 위약금 ${fmtMoney(severanceManwon)})</strong>
            </div>
            <div>
              감독 신임도: <strong class="tnum ${st.managerTrust <= 20 ? "text-bad" : "text-good"}">${st.managerTrust} / 100</strong> ·
              언론 불만 유출 확률: <strong class="tnum">${Math.round(st.mediaLeakProb * 100)}%</strong> ·
              팬 민심: <strong class="tnum">${userTeam.fanRatio || 55}</strong>
            </div>
          </div>
          <div style="margin-top:8px;height:8px;background:var(--surface-subtle);border-radius:999px;overflow:hidden">
            <div style="width:${st.conflictGauge}%;height:100%;background:${st.managerTrust <= 20 ? "var(--bad)" : st.managerTrust <= 45 ? "var(--warn)" : "var(--good)"};transition:width 0.25s"></div>
          </div>
          <div class="tiny" style="margin-top:6px">
            <strong>현재 갈등 단계:</strong> <span class="${st.crisisStage >= 1 ? "text-bad font-bold" : "text-good"}">${esc(stageLabels[st.crisisStage] || stageLabels[0])}</span>
          </div>
        </div>

        <!-- [2단계 파국] 구단주 이사회 중재 청문회 박스 -->
        ${
          st.pendingBoardHearing || st.crisisStage === 2
            ? `
              <div class="report-box" style="margin-bottom:10px;border-left:4px solid var(--bad)">
                <div><strong class="text-bad">[파국 2단계 · 감독 자진 사퇴 배수진 &amp; 구단주 이사회 중재 청문회 개최]</strong></div>
                <div class="tiny" style="margin:6px 0">
                  ${esc(st.managerName)} 감독이 현장 기용 전권을 요구하며 자진 사퇴 배수진을 쳤습니다. 구단주 이사회 청문회에서 단장의 입장을 결정하십시오.
                </div>
                <!-- [복잡도 2차-15] 버튼 축약 — 효과는 본문 2줄 -->
                <div class="tiny" style="margin:0 0 8px;line-height:1.7">
                  <strong>수용</strong> — 현장 권한 보장 · 감독 신임도 +25 · 구단주 신임도 -5<br/>
                  <strong>고수</strong> — 3단계 [감독 경질 인사권] 즉시 활성화
                </div>
                <div style="display:flex;gap:8px;flex-wrap:wrap">
                  <button type="button" class="btn-xs primary" data-board-hearing-choice="COMPROMISE">
                    중재안 수용 — 신임도 +25
                  </button>
                  <button type="button" class="btn-xs text-bad" data-board-hearing-choice="ESCALATE_TO_STAGE_3">
                    프런트 원칙 고수 — 경질 인사권
                  </button>
                </div>
              </div>
            `
            : ""
        }

        <!-- [3단계 파국] 단장의 감독 경질 선택지 (잔여 계약 위약금 예산 차감) -->
        <div class="report-box" style="margin-bottom:10px;border-left:4px solid ${st.canFireManager ? "var(--bad)" : "var(--border)"}">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px">
            <div>
              <strong>[파국 3단계 · 단장 직권 감독 경질 및 신임 감독 선임]</strong>
              <div class="tiny muted" style="margin-top:2px">
                감독 신임도 20 이하 추락 또는 이사회 청문회 결렬 시 활성화됩니다. 경질 시 잔여 계약 위약금(상단 요약의 금액)이 구단 예산(${fmtMoney(userTeam.budget)})에서 즉시 차감됩니다.
                <span class="tiny" style="display:block;margin-top:2px">감독 교체만으로 반등은 없다. 다음 시즌은 선수단 재편이 답.</span>
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
              <select id="fireMgrReplacementSelect" class="gm-select" style="font-size:13px" aria-label="신임 감독 후보 선택">
                ${cands
                  .map(
                    (c) =>
                      `<option value="${esc(c.name)}">신임 후보: ${esc(c.name)} (${esc(c.style)} · 연봉 ${fmtMoney(c.annualSalaryManwon)})</option>`
                  )
                  .join("")}
              </select>
              <button type="button" class="btn-xs ${st.canFireManager ? "primary" : "ghost"}" data-fire-manager-now="1" ${!st.canFireManager ? "disabled" : ""}>
                ${st.canFireManager ? `감독 전격 경질 — 위약금 ${fmtMoney(severanceManwon)}` : "경질 비활성 (신임도 20 이하 시 해금)"}
              </button>
            </div>
          </div>
        </div>

        <!-- 핀포인트 수혈 공식 문서 & 최근 감독-프런트 갈등 일지 -->
        <div class="grid-2col">
          <div class="report-box">
            <strong>감독 공식 트레이드 수혈 요청 문서 (${pendingDirs.length}건 대기)</strong>
            ${
              pendingDirs.length
                ? pendingDirs
                    .map(
                      (d) => `
                      <div class="tiny" style="margin-top:6px">
                        <div><strong>${esc(d.docNumber)}</strong> — ${esc(d.weakPosLabel)}</div>
                        <div style="margin:3px 0">${esc(d.officialText)}</div>
                        <div style="display:flex;gap:6px;margin-top:4px">
                          <button type="button" class="btn-xs primary" data-directive-action="AUTO_ACQUIRE" data-directive-id="${esc(d.id)}">즉시 맞춤 트레이드 이행 (+18)</button>
                          <button type="button" class="btn-xs ghost" data-directive-action="REJECT_DIRECTIVE" data-directive-id="${esc(d.id)}">공식 기각 (-20)</button>
                        </div>
                      </div>
                    `
                    )
                    .join("")
                : `<div class="tiny muted" style="margin-top:4px">현재 대기 중인 감독 핀포인트 트레이드 요청 공문이 없습니다.</div>`
            }
          </div>
          <div class="report-box">
            <strong>감독-프런트 외압 및 갈등 타임라인 로그</strong>
            ${
              (st.conflictLogs || []).length
                ? st.conflictLogs
                    .slice(0, 5)
                    .map((lg) => `<div class="tiny" style="margin-top:4px">· [${esc(lg.date)}] ${esc(lg.message)}</div>`)
                    .join("")
                : `<div class="tiny muted" style="margin-top:4px">아직 발생한 감독 외압/갈등 이력이 없습니다.</div>`
            }
          </div>
        </div>
      </div>
    `;
  }

  /**
   * [C-4] 감독 면 코칭스태프 명단 표 — coaches[]를 1군/2군·퓨처스/육성·재활 그룹별로 (직책·이름·연봉·역할)
   */
  function buildCoachStaffTableHtml(team) {
    const STATE = B().STATE;
    const staff = (team && team.coachingStaff) || {};
    const coaches = Array.isArray(staff.coaches) ? staff.coaches : [];
    const ROLE_LABELS = {
      bench: "수석 · 전체 보정 +2%",
      pitching: "투수 코치",
      bullpen: "불펜 코치",
      hitting: "타격 코치",
      base: "작전·주루 · 주루사 -3%",
      battery: "배터리 · 도루저지 +3%",
      qc: "QC · 데이터",
      analysis: "전력분석 · 스카우팅 오차 -5%",
      rehab: "재활 · 복귀 가속 +10%p",
      futures: "2군 육성 · 성장 +2%",
      futuresMgr: "2군 감독",
      dev: "전력군 육성 · 성장 +2%",
      staff: "지원 스태프"
    };
    const GROUPS = [
      { key: "1군", label: "1군 코치진" },
      { key: "2군", label: "2군" },
      { key: "육성/재활", label: "육성 · 재활군" }
    ];
    const mgr = staff.manager || {};
    const mgrRow = mgr.name
      ? `<tr><td>감독</td><td><strong>${esc(mgr.name)}</strong></td><td class="num tnum">${fmtMoney(mgr.annualSalaryManwon || mgr.salary)}</td><td class="tiny muted">사령탑 (${esc(mgr.style || "균형")})</td><td class="tiny muted">${esc(mgr.style || "균형")} 성향 (감독 효과)</td></tr>`
      : `<tr><td>감독</td><td class="tiny muted">미정</td><td class="num tnum">-</td><td class="tiny muted">성적 부진 시 신임 감독 임명</td><td class="tiny muted">—</td></tr>`;
    const body = GROUPS.map((g) => {
      const list = coaches.filter((c) => c.group === g.key);
      if (!list.length) return "";
      return `
            <tr><td colspan="5" class="tiny muted" style="background:var(--surface-subtle);font-weight:700">${esc(g.label)} (${list.length}명)</td></tr>
            ${list
              .map(
                (c) =>
                  `<tr><td>${esc(c.title)}</td><td><strong>${esc(c.name)}</strong></td><td class="num tnum">${fmtMoney(c.salary)}</td><td class="tiny muted">${esc(ROLE_LABELS[c.role] || "지원 스태프")}</td><td class="tiny">${esc(coachTraitText(c))}</td></tr>`
              )
              .join("")}`;
    }).join("");
    const rows = `${mgrRow}${body}` || `<tr><td colspan="5" class="tiny muted">등록된 코칭스태프가 없습니다. (스프링캠프 패널에서 선임 가능)</td></tr>`;
    // [복잡도·감사6] 명단 표 접힘 — 요약 1줄(감독·코치 수·총 연봉) 상시, 스토브 캠프의 편집 카드와의
    //  이중 나열을 줄인다. 인 시즌 특성 조회는 펼침으로 100% 도달(은닉 아님).
    const totalSalary = coaches.reduce((s, c) => s + (Number(c.salary) || 0), 0) + (mgr.name ? Number(mgr.annualSalaryManwon || mgr.salary) || 0 : 0);
    return `
        <div class="panel" style="margin-bottom:0">
          <div class="panel-head">
            <div>
              <h2 class="panel-title">${(STATE.ctx && STATE.ctx.currentYear) || ""} 코칭스태프 명단 (감독 ${esc(mgr.name || "미정")} · 총 ${coaches.length + (mgr.name ? 1 : 0)}명)</h2>
              <div class="tiny">코치별 특성(주·보조)이 실제 효과로 반영됩니다 — 상한 내에서 %가 클수록 강합니다. 교체·유임은 스프링캠프 패널(코치진 인선)에서 결정하세요.</div>
            </div>
          </div>
          <details class="front-deep">
            <summary><span class="tiny">감독 ${esc(mgr.name || "미정")} · 코치 ${coaches.length}명 · 총 연봉 <strong class="tnum">${fmtMoney(totalSalary)}</strong> — 명단 펼치기</span></summary>
            <div class="table-wrap" style="margin-top:8px">
              <table class="gm-table compact">
                <thead><tr><th>직책</th><th>이름</th><th class="num">연봉(추정)</th><th>역할</th><th>특성</th></tr></thead>
                <tbody>${rows}</tbody>
              </table>
            </div>
          </details>
        </div>`;
  }

  function renderManagerTab() {
    const STATE = B().STATE;
    applyManagerFace();
    const ctx = STATE.ctx;
    const container = $("managerTabContainer");
    if (!ctx || !container || !GM.Extensions) return;

    const userTeam = ctx.getUserTeam();
    const ext = GM.Extensions;
    const mc = ext.ensureManagerConflictState(userTeam);
    const rgm = ext.ensureRealisticGMState(userTeam);
    const archMap = ext.MANAGER_ARCHETYPES || {};
    const curArch = archMap[rgm.managerArchetype] || { label: "베테랑 선호형", desc: "검증된 베테랑과 주전 기용 선호" };
    const moraleIssues = ext.getMoraleIssuePlayers(userTeam);
    // [수정·감사6] 조정위 버튼 대상은 단년 재계약 대상만 — 다년계약 선수는 조정 대상이 아님(엔진 가드와 동일 조건)
    // [감사7] 대기 접수 케이스가 있는 선수 제외 — 1/30 일괄 판정 대상이라 클릭해도 무반응이었다.
    // [복잡도·감사7] 다년 잠깐 판정은 공용 술어(gm-offseason.isMultiYearLocked)로 — 3소비처 동일식
    // [복잡도·감사7 A-4] 단년 적격 풀을 한 번 필터·정렬해 두 버튼이 공유 — 패키지 협상 버튼도 다년
    //  최고 OVR을 골라 엔진 거부로 무산되던 것(무산 컨트롤 2→0), roster1G 이중 정렬 제거.
    const singleYearRanked = userTeam.roster1G
      .filter((p) => !GM.Offseason.isMultiYearLocked(p))
      .sort((a, b) => b.getTrueOvr() - a.getTrueOvr());
    const topStarForSal = singleYearRanked[0];
    const arbTargetForSal = singleYearRanked.find(
      (p) => !((STATE.ctx.pendingArbitrationCases || []).some((pc) => pc && pc.playerId === p.id))
    );

    // [T3 조각 8] 감독 탭 3면 분리 — 사기 면·외압·파국 타워 면 컨테이너 (이동만)
    const moraleBox = $("managerMoraleBox");
    const towerBox = $("managerTowerBox");
    const towerHtml = buildManagerConflictTowerHtml(userTeam);
    const staffProp =
      typeof ext.getCoachingStaffProposals === "function"
        ? ext.getCoachingStaffProposals(ctx, userTeam.id)
        : null;
    const staffProposalHtml = staffProp
      ? `
        <div class="panel" style="margin-bottom:0">
          <div class="panel-head">
            <div>
              <h2 class="panel-title">감독·코치단 선수 영입 요청 &amp; 신인 드래프트 제안</h2>
              <div class="tiny">${esc(staffProp.managerName)} 감독 · ${esc(staffProp.pitchingCoachName)} 투수코치 · ${esc(staffProp.hittingCoachName)} 타격코치가 현재 로스터를 분석해 보강 대상과 드래프트 방향을 제안합니다.</div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <button type="button" class="btn-xs" data-goto-tab="contracts" data-goto-sub="fa">FA 시장 이동</button>
              <button type="button" class="btn-xs" data-goto-tab="trade">트레이드 협상실</button>
              <button type="button" class="btn-xs" data-goto-tab="offseason" data-goto-sub="draft" data-goto-draftface="warroom">신인 드래프트 이동</button>
            </div>
          </div>
          <div class="grid-2col">
            <div class="report-box">
              <strong>선수 영입 요청 (FA · 트레이드)</strong>
              ${staffProp.acquisitionRequests
                .map(
                  (req) => `
                  <div class="tiny" style="margin-top:8px;padding-top:6px;border-top:1px solid var(--line)">
                    <div style="display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap;align-items:center">
                      <div><span class="it ${req.urgency === "긴급" ? "it-bad" : "it-est"}">${esc(req.urgency)}</span> <strong>${esc(req.speaker)}</strong> — <strong>${esc(req.posLabel)}(${esc(req.pos)})</strong></div>
                      <div>
                        ${
                          req.decision === "ACCEPTED"
                            ? `<span class="it it-fact">약속 수락됨</span>`
                            : req.decision === "DEFERRED"
                              ? `<span class="inline-tag">의견 보류됨</span>`
                              : `<button type="button" class="btn-xs primary" data-staff-proposal-pos="${esc(req.pos)}" data-staff-proposal-decision="ACCEPTED">약속 수락 (+4)</button> <button type="button" class="btn-xs ghost" data-staff-proposal-pos="${esc(req.pos)}" data-staff-proposal-decision="DEFERRED">보류 (-3)</button>`
                        }
                      </div>
                    </div>
                    <div class="muted" style="margin-top:2px">사유: ${esc(req.reason)}</div>
                    <div style="margin-top:2px">요청 유형: ${esc(req.targetProfile)}</div>
                    ${
                      req.candidates && req.candidates.length
                        ? `<div class="muted" style="margin-top:3px">추천 후보: ${req.candidates
                            .map((c) => {
                              const modalAttr = c.source === "FA"
                                ? `data-player-modal="${esc(c.id)}" data-pool="fa"`
                                : `data-player-modal="${esc(c.id)}" data-team-id="${esc(c.teamId || "")}"`;
                              const tagText = c.tag && c.source === "트레이드" ? `·${esc(c.tag)}` : "";
                              const meta = `${c.age}세·OVR ${c.ovr}${c.grade ? `·${esc(c.grade)}등급` : ""}${c.teamName ? `·${esc(c.teamName)}` : `·${esc(c.source)}`}${tagText}`;
                              return `<button type="button" class="notif-inline-link" ${modalAttr} title="눌러서 선수 상세 보기">${esc(c.name)}(${meta})</button>`;
                            })
                            .join(" · ")}</div>`
                        : ""
                    }
                  </div>`
                )
                .join("")}
            </div>
            <div class="report-box">
              <strong>신인 드래프트 필요 선수 제안</strong>
              <div class="tiny" style="margin-top:6px"><strong>방향:</strong> ${esc(staffProp.draftProposal.headline)}</div>
              <div class="tiny" style="margin-top:6px">
                ${staffProp.draftProposal.roundPlan
                  .map((rp) => `<div style="margin-top:3px">• <strong>${esc(rp.round)}</strong>: ${esc(rp.plan)}</div>`)
                  .join("")}
              </div>
              <div class="tiny muted" style="margin-top:8px;padding-top:6px;border-top:1px solid var(--line)">
                ${staffProp.draftProposal.coachNotes
                  .map((n) => `<div style="margin-top:3px"><strong>${esc(n.speaker)}</strong>: "${esc(n.text)}"</div>`)
                  .join("")}
              </div>
            </div>
          </div>
        </div>`
      : "";

    container.innerHTML = `
      <div style="display:grid;gap:16px">
        <!-- [복잡도 2차-15] 순서 교체 — 성향·갈등 요약 먼저, 코치 명단 표는 아래로(표가 첫 뷰포트를 독점하던 것 해소) -->
        <div class="panel" style="margin-bottom:0">
          <div class="panel-head">
            <div>
              <h2 class="panel-title">현장 감독 성향 및 프런트 갈등 관리 (${esc(mc.managerName)} 감독 · ${esc(curArch.label)})</h2>
              <div class="tiny">감독 신임도: <strong>${mc.managerTrust} / 100</strong> · 위기 단계: <strong>${mc.crisisStage}단계</strong> · 언론 여론 지수: <strong>${rgm.mediaSentiment} / 100</strong></div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
              <select id="rgmArchetypeSelect" class="gm-select" style="font-size:13.5px" aria-label="감독 아키타입 선택">
                ${Object.values(archMap)
                  .map(
                    (a) =>
                      `<option value="${esc(a.key)}" ${rgm.managerArchetype === a.key ? "selected" : ""}>${esc(a.label)}</option>`
                  )
                  .join("")}
              </select>
              <button type="button" class="btn-xs ghost" data-rgm-set-archetype="1">철학·성향 면접 적용</button>
              ${
                userTeam._managerReviewYear !== ctx.currentYear && mc.managerTrust > 20
                  ? `<button type="button" class="btn-xs primary" data-assistant-quick-task="ADV_OFFSEASON_MANAGER_REVIEW">현 감독 재신임 확정</button>`
                  : ""
              }
              <button type="button" class="btn-xs ghost" data-rgm-open-usage-refusal="1">기용 거부(벤치 방치) 면담</button>
              <!-- [복잡도 2차-15] '보호선수 감독 외압 면담' 제거 — 외압·파국 면 헤더 + 보호명단 패널에 이미 존재(진입 3→2곳) -->
            </div>
          </div>

          <div class="weekly-summary-banner" style="margin-bottom:10px">
            <strong>현재 감독 운영 기조:</strong> ${esc(curArch.desc || "1군 즉시전력감 및 베테랑 중심 기용")} ·
            선수단 프런트 신뢰도 <strong>${rgm.clubTrustScore}</strong> · 미래 팜 시스템 건전성 <strong>${rgm.farmSystemHealth}</strong>
          </div>

          <div class="grid-2col">
            <div class="report-box" style="border-left:4px solid var(--bad)">
              <strong>과도한 감봉 시 선수단 집단 항명 &amp; 미디어 인터뷰 여론전</strong>
              <div class="tiny muted" style="margin:6px 0 10px">
                고강도 연봉 삭감 시 선수단 집단 항명(팀 컨디션 저하 · 팬심 하락)이 발생하며, 단장의 공식 미디어 인터뷰 스탠스에 따라 구단주 신임도와 언론 여론이 결정됩니다.
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                ${GM.isDebugMode && GM.isDebugMode() ? `<button type="button" class="btn-xs text-bad" data-rgm-trigger-rebellion="1">감봉 집단 항명 발생 시뮬레이션</button>` : ""}
                ${
                  rgm.activeSquadRebellion && !rgm.activeSquadRebellion.resolved
                    ? `<button type="button" class="btn-xs ghost" data-rgm-media-response="HARDLINE_PRINCIPLE">강경 원칙론 인터뷰 (구단주+10 / 여론-18)</button>
                <button type="button" class="btn-xs primary" data-rgm-media-response="CONCILIATORY_BONUS">유화책·보너스 신설 (여론+22 / 사기+20)</button>
                <button type="button" class="btn-xs" data-rgm-media-response="TRANSPARENT_REBUILD_PR">리빌딩 재투자 브리핑 (구단주+6 / 여론+16)</button>`
                    : `<span class="tiny muted">진행 중인 집단 항명 없음 — 사건이 터지면 대응 인터뷰가 열립니다</span>`
                }
              </div>
            </div>

            <details class="report-box" style="border-left:4px solid var(--est)">
              <summary style="cursor:pointer;font-weight:700">연봉 패키지 협상 &amp; 1월 말 연봉조정위원회 <span class="tiny muted">(계약 연동 · 펼쳐서 실행)</span></summary>
              <div class="tiny muted" style="margin:6px 0 10px">
                보장 출전 타석/이닝 + 성과 옵션 + 비FA 다년 전환 패키지 협상 또는 연봉조정위원회 회부를 결단합니다.
                <button type="button" class="notif-inline-link" data-goto-tab="contracts" data-goto-sub="salary" style="margin-left:4px">연봉 재계약 탭으로 이동</button>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
                <select id="batnaUsageSel" class="gm-select" style="font-size:13px" aria-label="출전 보장 조항">
                  <option value="FULL_STARTER" selected>풀타임 주전 보장 (450타석·140이닝)</option>
                  <option value="SEMI_REGULAR">준주전 보장 (300타석·70이닝)</option>
                  <option value="NONE">출전 보장 없음</option>
                </select>
                <select id="batnaIncentiveSel" class="gm-select" style="font-size:13px" aria-label="성과 옵션">
                  <option value="MAJOR_OPT" selected>대형 옵션 +8천만 (WAR 4.0+)</option>
                  <option value="MODEST_OPT">성과 옵션 +3천만 (WAR 2.5+)</option>
                  <option value="NONE">옵션 없음</option>
                </select>
                <select id="batnaMultiSel" class="gm-select" style="font-size:13px" aria-label="계약 기간">
                  <option value="EXTEND_2Y" selected>2년 다년 전환</option>
                  <option value="EXTEND_3Y">3년 다년 전환</option>
                  <option value="SINGLE_1Y">1년 단년 재계약</option>
                </select>
                <input id="batnaSalaryInput" class="num-input tnum" type="number" min="3000" step="100" placeholder="기본급(만원) — 비우면 표준 90%" style="width:190px" aria-label="기본급(만원)">
                <button type="button" class="btn-xs primary" data-rgm-multi-issue-neg="${topStarForSal ? topStarForSal.id : ""}" ${topStarForSal ? "" : "disabled"} title="${topStarForSal ? `${esc(topStarForSal.name)} (${esc(topStarForSal.pos)} · OVR ${topStarForSal.getTrueOvr()} · 현재 ${fmtMoney(topStarForSal.salary)})` : "단년 적격 선수 없음"}">
                  패키지 협상 제안${topStarForSal ? ` (${esc(topStarForSal.name)} · ${fmtMoney(topStarForSal.salary)})` : ""}
                </button>
                <button type="button" class="btn-xs text-bad" data-rgm-run-arbitration="${arbTargetForSal ? arbTargetForSal.id : ""}" ${arbTargetForSal ? "" : "disabled"} title="${arbTargetForSal ? `${esc(arbTargetForSal.name)} (${esc(arbTargetForSal.pos)} · OVR ${arbTargetForSal.getTrueOvr()} · 현재 ${fmtMoney(arbTargetForSal.salary)})` : "연봉조정 대상 선수 없음"}">
                  연봉조정 판결 실행${arbTargetForSal ? ` (${esc(arbTargetForSal.name)} · ${fmtMoney(arbTargetForSal.salary)})` : ""}
                </button>
              </div>
            </details>
          </div>
        </div>
        ${staffProposalHtml}
        ${buildCoachStaffTableHtml(userTeam)}
      </div>
    `;

    if (moraleBox) moraleBox.innerHTML = `
      <div style="display:grid;gap:16px">
        <div class="panel" style="margin-bottom:0">
          <div class="panel-head">
            <div>
              <h3 class="panel-title">선수단 사기 관리 &amp; 트레이드 요구 선수 1:1 단장 면담 (${moraleIssues.length}명)</h3>
              <div class="tiny">출전 기회 부족이나 2군 장기 체류로 불만이 쌓인 선수와 1:1 면담(격려금 지급) 또는 1군 승격 약속을 진행합니다.</div>
            </div>
          </div>
          <div class="scout-grid">
            ${
              moraleIssues
                .slice(0, 6)
                .map(
                  (p) => `
                  <div class="scout-card" style="border-left:4px solid ${p.tradeDemand ? "var(--bad)" : "var(--warn)"}">
                    <div class="scout-card-head">
                      <strong>${esc(p.name)} (${esc(p.pos)} · ${p.age}세 · ${esc(statusLabel(p.status))})</strong>
                      <span class="scout-rank-tag ${p.tradeDemand ? "text-bad" : ""}">사기 ${p.morale} ${p.tradeDemand ? "· 트레이드 요구" : ""}</span>
                    </div>
                    <div class="tiny" style="margin:6px 0">${esc(p.moraleReason || "출전 기회 및 입지 불만")}</div>
                    <div class="scout-actions" style="display:flex;gap:6px;flex-wrap:wrap">
                      <button type="button" class="btn-xs primary" data-resolve-morale="${p.id}" data-morale-action="PEP_TALK">단장 1:1 면담 (0.2억)</button>
                      <button type="button" class="btn-xs ghost" data-resolve-morale="${p.id}" data-morale-action="PROMOTE_1G">1군 기용 보장</button>
                      <button type="button" class="btn-xs ghost" data-morale-goto-trade="${p.id}">트레이드 협상실 올리기</button>
                    </div>
                  </div>
                `
                )
                .join("") || `<div class="empty-box">현재 트레이드 요구나 심각한 사기 저하 선수가 없습니다. 선수단 분위기가 안정적입니다!</div>`
            }
          </div>
        </div>
      </div>
    `;

    // [복잡도 1차] 이중 접힘 제거 — '외압·파국' 면 자체가 분리 장치(T3 조각 8)라 면 안의 details 래퍼를 걷는다(진입 1클릭화).
    if (towerBox) towerBox.innerHTML = towerHtml ? `<div style="display:grid;gap:16px">${towerHtml}</div>` : "";
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * [부서 팀장] 단장실 › 「프런트 부서장」 면 — 부서별 팀장 선임/교체 (KBO_GM.DeptHeads)
   * ═══════════════════════════════════════════════════════════════════════ */
  function renderDeptHeadsPanel() {
    const STATE = B().STATE;
    const box = $("deptHeadsBox");
    const ctx = STATE.ctx;
    if (!box || !ctx || !GM.DeptHeads) return;
    const team = ctx.getUserTeam();
    const DH = GM.DeptHeads;
    const fo = DH.ensureFrontOffice(ctx, team);
    if (!fo) {
      box.innerHTML = "";
      return;
    }
    const arch = DH.ownerArchetype(team);
    const heads = DH.getHeads(team);
    const availMeetings = typeof DH.getAvailableMeetings === "function" ? DH.getAvailableMeetings(ctx) : [];
    const recentMeetings = typeof DH.getMeetingHistory === "function" ? DH.getMeetingHistory(ctx, 6) : [];
    const meetingCd = typeof DH.getMeetingCooldown === "function" ? DH.getMeetingCooldown(ctx) : { canConvene: true, daysLeft: 0 };
    const topAgendas = availMeetings.slice(0, 3);

    const meetingBannerHtml = `
      <div class="panel" style="margin-bottom:0;border-left:4px solid var(--accent)">
        <div class="panel-head" style="margin-bottom:8px">
          <div>
            <h3 class="panel-title">프런트 전략회의실 <span class="it it-opinion" style="margin-left:4px">${DH.MEETING_SCENARIO_COUNT || 16}개 시나리오 · 주 1회</span></h3>
            <div class="tiny muted">실제 선수단·예산·성적 데이터를 바탕으로 부서 팀장들과 찬반 토론·추가 질의 후 단장이 최종 의결합니다.</div>
          </div>
          <button type="button" class="btn-xs ${meetingCd.canConvene ? "primary" : "ghost"}" data-open-dept-meeting="${esc(topAgendas[0] ? topAgendas[0].id : "")}">${
      meetingCd.canConvene ? "전략회의실 입장" : `회의실 입장 (안건 D-${meetingCd.daysLeft})`
    }</button>
        </div>
        ${
          topAgendas.length
            ? `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:${recentMeetings.length ? "8px" : "0"}">
                ${topAgendas
                  .map(
                    (ag) => `
                  <button type="button" class="btn-xs ghost" data-open-dept-meeting="${esc(ag.id)}" title="${esc(ag.subtitle)}" ${meetingCd.canConvene ? "" : "disabled"}>
                    <span class="it ${ag.urgency === "HIGH" ? "it-warn" : "it-opinion"}" style="margin-right:4px">${esc(ag.tag)}</span>${esc(ag.title)}
                  </button>`
                  )
                  .join("")}
              </div>`
            : ""
        }
        ${
          recentMeetings.length
            ? `<details class="front-deep">
                <summary>최근 회의록 ${recentMeetings.length}건 보기</summary>
                <ul class="decision-list" style="margin-top:6px">
                  ${recentMeetings
                    .map(
                      (h) => `
                    <li class="decision">
                      <span class="it it-opinion">${esc(h.tag || "회의")}</span>
                      <div>
                        <p class="decision-title"><strong>${esc(h.title)}</strong> <span class="tiny muted tnum">${esc(h.date || "")}</span></p>
                        <div class="decision-desc">의결: ${esc(h.decisionLabel)}${h.effects && h.effects.length ? ` · ${esc(h.effects.join(" · "))}` : ""}</div>
                      </div>
                    </li>`
                    )
                    .join("")}
                </ul>
              </details>`
            : ""
        }
      </div>`;

    const liveRows = typeof DH.getDeptReport === "function" ? DH.getDeptReport(ctx) : [];
    const liveByDept = {};
    liveRows.forEach((r) => {
      if (r && r.dept) liveByDept[r.dept] = r;
    });
    const allReports = typeof DH.getDeptReports === "function" ? DH.getDeptReports(ctx, 30) : [];
    const cState = typeof DH.ensureConflictState === "function" ? DH.ensureConflictState(team) : { byDept: {} };

    box.innerHTML = `
      <div style="display:grid;gap:12px">
        ${meetingBannerHtml}
        <div class="weekly-summary-banner">
          <strong>부서 팀장에게 반복 업무를 위임합니다.</strong> 선임한 부서의 정형 업무는 팀장이 기본안으로 자동 처리하고,
          되돌릴 수 없거나 큰 가치의 결정(트레이드 성사·선수 방출 등)만 단장에게 보고됩니다.
          각 팀장 카드에서 <strong>현재 업무 현황·최근 보고</strong>를 확인하고, <strong>1:1 면담</strong>으로 직접 소통·지시할 수 있습니다.
        </div>
        ${DH.DEPTS.map((dept) => {
          const meta = DH.DEPT_META[dept];
          const head = heads[dept];
          const policy = typeof DH.getDelegationPolicy === "function" ? DH.getDelegationPolicy(ctx, dept) : "AUTO";
          const cands = (fo.candidates && fo.candidates[dept]) || [];
          const recommendKey = meta.recByArchetype[arch];
          const headArch = head ? meta.archetypes.find((a) => a.key === head.archetype) || {} : null;
          const recLabel = ((meta.archetypes.find((a) => a.key === recommendKey) || {}).label) || "";
          const live = liveByDept[dept] || {};
          const fr = (cState.byDept && cState.byDept[dept] && Number(cState.byDept[dept].friction)) || 0;
          const frTag = fr >= 70 ? "위기" : fr >= 45 ? "주의" : "안정";
          const frCls = fr >= 70 ? "it-warn" : fr >= 45 ? "it-warn" : "it-good";
          const deptReps = allReports.filter((r) => r && r.dept === dept).slice(0, 2);
          const oneCd =
            head && typeof DH.getOneOnOneCooldown === "function"
              ? DH.getOneOnOneCooldown(ctx, dept)
              : { canMeet: false, daysLeft: 0 };
          const headLine = head
            ? `${esc(headArch.label || head.archetype)} · ${esc(meta.skillLabel)} <strong>${head.skill}</strong> · 연봉 ${fmtMoney(
                head.salaryManwon
              )} · 누적 처리 <strong>${(head.stats && head.stats.handled) || 0}</strong>건 · 누적 예외 <strong>${
                (head.stats && head.stats.exceptions) || 0
              }</strong>건 <span class="it ${frCls}" style="margin-left:4px">마찰 ${fr} (${frTag})</span>`
            : `이 부서의 반복 업무가 전부 단장에게 남아 있습니다. 구단 성향에는 <strong>${esc(recLabel)}</strong> 을 추천합니다.`;
          const workStatusHtml = head
            ? `<div style="margin-top:8px;padding:8px 10px;border:1px solid var(--border);border-radius:8px;background:var(--surface);display:grid;gap:4px">
                <div class="tiny">
                  <strong>현재 업무 현황:</strong>
                  ${
                    live.exceptions > 0
                      ? `<span class="text-bad">단장 판단 대기 ${live.exceptions}건</span>${live.note ? ` · ${esc(live.note)}` : ""}`
                      : live.offers && live.offers.length
                        ? `보류 오퍼 ${live.offers.length}건 검토 중 · 최우선 ${esc(live.offers[0].fromTeamName)} (${esc(live.offers[0].verdict)})`
                        : live.note
                          ? esc(live.note)
                          : "특이 예외 없음 · 정상 업무 수행 중"
                  }${live.quality ? ` <span class="muted">(${esc(live.quality)})</span>` : ""}
                </div>
                <div class="tiny muted">
                  <strong>최근 보고:</strong>
                  ${
                    deptReps.length
                      ? deptReps
                          .map((r) => `<span>[${esc(r.date || "최근")}] ${esc((r.lines || []).join(" · "))}</span>`)
                          .join(" / ")
                      : "아직 제출된 정기 보고가 없습니다. 날짜를 진행하면 팀장 업무 내역이 자동 기록됩니다."
                  }
                </div>
              </div>`
            : "";
          const cards = cands
            .map((c) => {
              const a = meta.archetypes.find((x) => x.key === c.archetype) || { label: c.archetype, desc: "" };
              const isRec = c.archetype === recommendKey;
              return `
                <div class="scout-card" style="border-left:4px solid ${isRec ? "var(--est)" : "var(--border)"}">
                  <div class="scout-card-head">
                    <strong>${esc(c.name)}</strong>
                    <span class="scout-rank-tag">${esc(a.label)}${isRec ? " · 추천" : ""}</span>
                  </div>
                  <div class="tiny" style="margin:6px 0">${esc(a.desc || "")}</div>
                  <div class="tiny">${esc(meta.skillLabel)} <strong>${c.skill}</strong> · 연봉 ${fmtMoney(c.salaryManwon)}</div>
                  <div class="scout-actions" style="display:flex;gap:6px;margin-top:8px">
                    <button type="button" class="btn-xs ${isRec ? "primary" : ""}" data-dept-appoint="${dept}:${c.id}">${
                head ? "교체 선임" : "선임"
              }</button>
                  </div>
                </div>`;
            })
            .join("");
          return `
            <div class="panel" style="margin-bottom:0">
              <div class="panel-head">
                <div>
                  <h3 class="panel-title">${esc(meta.label)} 팀장${head ? ` — ${esc(head.name)}` : " — 미임명"}</h3>
                  <div class="tiny">${headLine}</div>
                  ${
                    head
                      ? `<div class="tiny" style="margin-top:6px;display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                          <span class="muted">업무 정책:</span>
                          <button type="button" class="btn-xs ${policy === "AUTO" ? "primary" : "ghost"}" data-dept-policy="${dept}:AUTO" title="팀장이 기본안(가역·무지출 업무)을 자동 처리합니다">위임 — 자동 처리</button>
                          <button type="button" class="btn-xs ${policy === "APPROVE" ? "primary" : "ghost"}" data-dept-policy="${dept}:APPROVE" title="팀장은 보고만 — 처리는 단장이 결정 대기함에서 직접(또는 비서 실행)합니다">승인 — 보고만</button>
                        </div>`
                      : ""
                  }
                </div>
                ${
                  head
                    ? `<div style="display:flex;gap:6px;align-items:center;flex-shrink:0">
                        <button type="button" class="btn-xs ${oneCd.canMeet ? "primary" : "ghost"}" data-dept-oneonone="${dept}" title="${
                          oneCd.canMeet ? `${meta.label} 팀장과 1:1 면담을 진행합니다` : `다음 1:1 면담까지 ${oneCd.daysLeft}일 남았습니다`
                        }">${oneCd.canMeet ? "1:1 면담" : `면담 (${oneCd.daysLeft}일 후)`}</button>
                        <button type="button" class="btn-xs text-bad" data-dept-dismiss="${dept}">해임</button>
                      </div>`
                    : ""
                }
              </div>
              ${workStatusHtml}
              ${
                // [복잡도 1차] 임명 완료 부서는 후보 카드(3장×6부서=18장)를 접는다 — 요약줄·정책·해임은 상시 유지(헌법 ③).
                //  미임명 부서는 매년 첫 필수 결정이라 그대로 펼침.
                head
                  ? `<details class="front-deep" style="margin-top:8px"><summary>후보 ${cands.length}명 보기 · 교체 선임</summary><div class="scout-grid" style="margin-top:8px">${cards}</div></details>`
                  : `<div class="scout-grid">${cards}</div>`
              }
            </div>`;
        }).join("")}
      </div>`;
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * [프런트 전략회의 모달] 발제 → 반론 → 중재 → 단장 질의(대화) → 최종 의결 → 팀장 반응
   * ═══════════════════════════════════════════════════════════════════════ */
  let activeMeetingState = null;
  let activeMeetingTab = "stage";

  function speakerInitials(name, role) {
    const s = String(name || role || "?").trim();
    if (!s) return "?";
    return s.length >= 2 ? s.slice(0, 2) : s;
  }

  function renderMeetingTurnHtml(t) {
    const isGm = t.stance === "단장" || t.dept === "gm";
    const chipCls =
      t.stance === "반론" || t.stance === "우려" ? "it-warn" :
      t.stance === "찬성" ? "it-good" : "it-opinion";
    const initials = isGm ? "단장" : speakerInitials(t.speaker, t.role);
    return `
      <div class="meeting-turn${isGm ? " is-gm" : ""}">
        <div class="meeting-turn-avatar" aria-hidden="true">${esc(initials)}</div>
        <div class="meeting-turn-bubble">
          <div class="meeting-turn-head">
            <strong>${esc(t.speaker)}</strong>
            <span class="tiny muted">${esc(t.role)}</span>
            ${!isGm && t.stance ? `<span class="it ${chipCls}">${esc(t.stance)}</span>` : ""}
          </div>
          <div class="meeting-turn-text">${esc(t.text)}</div>
        </div>
      </div>`;
  }

  function renderMeetingSidebarHtml(ctx, team, DH, meetingCd) {
    const mgr = (team.coachingStaff && team.coachingStaff.manager) || { name: "감독", style: "균형" };
    const mgrTrust = Math.max(
      0,
      Math.min(100, Number((team.managerConflictState && team.managerConflictState.managerTrust) ?? team.managerTrust ?? 75))
    );
    const mgrColor = mgrTrust >= 65 ? "var(--good)" : mgrTrust >= 45 ? "var(--warn, #d97706)" : "var(--bad)";
    const rc = ctx.rosterControl || (ctx.rosterControl = { moves: "FRONT", injury: "FRONT", lineup: "FRONT" });
    const rcOpt = (key, val, label) => `<option value="${val}"${rc[key] === val ? " selected" : ""}>${label}</option>`;
    const heads = DH.getHeads(team);
    const conflict = typeof DH.getClubConflictSummary === "function"
      ? DH.getClubConflictSummary(ctx)
      : { overall: 0, level: "안정", headline: "", hotFriction: 0, axes: [], byDept: {} };
    const overallColor = conflict.overall >= 70 ? "var(--bad)" : conflict.overall >= 45 ? "var(--warn, #d97706)" : "var(--good)";
    const quickConflictId =
      conflict.hotFriction >= 80
        ? "DEPT_HEAD_RESIGN_THREAT"
        : conflict.hotFriction >= 65
          ? "FRONT_FACTION_CLASH"
          : (conflict.axes.find((a) => a.key === "owner") || {}).score >= 65
            ? "OWNER_EMERGENCY_PRESSURE"
            : (conflict.axes.find((a) => a.key === "locker") || {}).score >= 55
              ? "VETERAN_PLAYING_TIME_REVOLT"
              : "FRONT_FACTION_CLASH";

    return `
      <div class="meeting-sidebar-grid">
        <div class="meeting-side-card" style="border-left:4px solid ${overallColor}">
          <div class="meeting-side-title">
            <span>구단 갈등 현황 (4대 축)</span>
            <span class="tiny tnum" style="color:${overallColor};font-weight:700">${esc(conflict.level)} ${conflict.overall}/100</span>
          </div>
          <div class="tiny muted" style="margin-bottom:10px">${esc(conflict.headline)}</div>
          <div style="display:grid;gap:8px;margin-bottom:10px">
            ${(conflict.axes || [])
              .map((ax) => {
                const barColor = ax.score >= 70 ? "var(--bad)" : ax.score >= 45 ? "var(--warn, #d97706)" : "var(--good)";
                return `
                  <div class="meeting-conflict-row">
                    <div style="display:flex;justify-content:space-between;gap:6px">
                      <span><strong>${esc(ax.label)}</strong> <span class="muted">${esc(ax.detail)}</span></span>
                      <span class="tnum" style="color:${barColor};font-weight:700">${ax.score}</span>
                    </div>
                    <div class="meeting-conflict-bar"><div class="meeting-conflict-fill" style="width:${ax.score}%;background:${barColor}"></div></div>
                  </div>`;
              })
              .join("")}
          </div>
          <button type="button" class="btn-xs ${meetingCd.canConvene && conflict.overall >= 45 ? "primary" : "ghost"}" style="width:100%" data-meeting-switch="${quickConflictId}" ${meetingCd.canConvene ? "" : "disabled"}>핵심 갈등 조정 안건 바로 상정</button>
        </div>

        <div class="meeting-side-card" style="border-left:4px solid ${mgrColor}">
          <div class="meeting-side-title">
            <span>감독 거취 · 현장 지휘권</span>
            <span class="tiny tnum" style="color:${mgrColor};font-weight:700">신임도 ${mgrTrust}/100</span>
          </div>
          <div class="tiny" style="margin-bottom:10px">
            <strong>${esc(mgr.name)}</strong> 감독 <span class="muted">(${esc(mgr.style || "균형")} 스타일)</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:6px">
            <button type="button" class="btn-xs ${meetingCd.canConvene ? "primary" : "ghost"}" data-meeting-switch="MANAGER_CONFIDENCE_REVIEW" ${meetingCd.canConvene ? "" : "disabled"}>감독 재신임 · 경질 검토 안건 상정</button>
            <button type="button" class="btn-xs ghost" data-meeting-switch="MANAGER_STYLE_CLASH" ${meetingCd.canConvene ? "" : "disabled"}>감독 기용 철학 · 권한 조율 안건</button>
            <button type="button" class="btn-xs ghost" data-meeting-goto-manager="1">코칭스태프 · 감독 교체실로 이동 →</button>
          </div>
        </div>

        <div class="meeting-side-card">
          <div class="meeting-side-title">
            <span>전력 운영 권한 지침</span>
            <span class="tiny muted">즉시 적용</span>
          </div>
          <div style="display:grid;gap:8px">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
              <span class="tiny">1군·2군 승강</span>
              <select class="gm-select" style="font-size:12px;padding:4px 8px" data-roster-control="moves" aria-label="1군·2군 승강 권한">
                ${rcOpt("moves", "FRONT", "단장 직접")}
                ${rcOpt("moves", "COACH", "코치진 위임")}
              </select>
            </div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
              <span class="tiny">부상자 처리</span>
              <select class="gm-select" style="font-size:12px;padding:4px 8px" data-roster-control="injury" aria-label="부상자 처리 권한">
                ${rcOpt("injury", "FRONT", "단장 직접")}
                ${rcOpt("injury", "COACH", "코치진 위임")}
              </select>
            </div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
              <span class="tiny">주전-백업 선발</span>
              <select class="gm-select" style="font-size:12px;padding:4px 8px" data-roster-control="lineup" aria-label="주전-백업 선발 권한">
                ${rcOpt("lineup", "FRONT", "단장 직접")}
                ${rcOpt("lineup", "COACH", "코치진 위임")}
              </select>
            </div>
          </div>
        </div>

        <div class="meeting-side-card">
          <div class="meeting-side-title">
            <span>부서 팀장 위임 정책</span>
            <span class="tiny muted">자동 / 보고만</span>
          </div>
          <div style="display:grid;gap:6px">
            ${DH.DEPTS.map((dept) => {
              const meta = DH.DEPT_META[dept];
              const head = heads[dept];
              const pol = typeof DH.getDelegationPolicy === "function" ? DH.getDelegationPolicy(ctx, dept) : "AUTO";
              return `
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12.5px">
                  <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
                    <strong>${esc(meta.label)}</strong> <span class="muted">${head ? esc(head.name) : "미임명"}</span>
                  </span>
                  ${
                    head
                      ? `<span style="display:flex;gap:4px;flex-shrink:0">
                          <button type="button" class="btn-xs ${pol === "AUTO" ? "primary" : "ghost"}" style="padding:3px 8px;font-size:11.5px" data-dept-policy="${dept}:AUTO">위임</button>
                          <button type="button" class="btn-xs ${pol === "APPROVE" ? "primary" : "ghost"}" style="padding:3px 8px;font-size:11.5px" data-dept-policy="${dept}:APPROVE">보고</button>
                        </span>`
                      : `<span class="tiny muted">—</span>`
                  }
                </div>`;
            }).join("")}
          </div>
        </div>
      </div>
    `;
  }

  function renderDeptMeetingModal() {
    const room = $("deptMeetingRoom");
    const titleEl = $("deptMeetingTitle");
    const metaEl = $("deptMeetingHeaderMeta");
    const seatsEl = $("deptMeetingSeats");
    const stageEl = $("deptMeetingStage");
    const sideEl = $("deptMeetingSidebar");
    const ctx = B().STATE.ctx;
    const DH = GM.DeptHeads;
    if (!room || !titleEl || !stageEl || !sideEl || !ctx || !DH) return;

    const team = ctx.getUserTeam();
    const heads = DH.getHeads(team);
    const meetingCd = typeof DH.getMeetingCooldown === "function" ? DH.getMeetingCooldown(ctx) : { canConvene: true, daysLeft: 0 };
    const session = activeMeetingState && activeMeetingState.session;
    const resolved = activeMeetingState && activeMeetingState.resolved;
    const askedIds = (activeMeetingState && activeMeetingState.askedIds) || [];
    const transcript = (activeMeetingState && activeMeetingState.transcript) || [];
    const visibleCount = resolved
      ? transcript.length
      : Math.max(1, Math.min(transcript.length, Number((activeMeetingState && activeMeetingState.visibleCount) || 1)));
    const visibleTurns = transcript.slice(0, visibleCount);
    const lastTurn = visibleTurns.length ? visibleTurns[visibleTurns.length - 1] : null;
    const activeParts = new Set((session && session.participants) || []);
    const conflict = typeof DH.getClubConflictSummary === "function" ? DH.getClubConflictSummary(ctx) : { overall: 0 };

    // 탭 상태 동기화
    room.dataset.meetingView = activeMeetingTab === "policy" ? "policy" : "stage";
    room.querySelectorAll("[data-meeting-tab]").forEach((btn) => {
      const isAct = btn.dataset.meetingTab === room.dataset.meetingView;
      btn.classList.toggle("is-active", isAct);
      btn.setAttribute("aria-selected", isAct ? "true" : "false");
    });
    const policyTabBtn = $("deptMeetingPolicyTabBtn");
    if (policyTabBtn) {
      policyTabBtn.innerHTML =
        conflict.overall >= 45
          ? `권한 · 위임 지침<span class="meeting-tab-dot" title="구단 갈등 주의 (${conflict.overall}/100)"></span>`
          : "권한 · 위임 지침";
    }

    // 헤더
    const m = (session && session.meta) || {
      teamName: team.name,
      date: ctx.currentDate,
      budgetText: fmtMoney(team.budget)
    };
    titleEl.textContent = session ? session.title : `${team.name} 프런트 전략회의실`;
    if (metaEl) {
      metaEl.textContent = `${m.date || ctx.currentDate} · 가용 예산 ${m.budgetText || fmtMoney(team.budget)}${session && session.tag ? ` · ${session.tag}` : ""}`;
    }

    // 참석자 바: 현재 안건에 실제 참석한 팀장(또는 1:1 면담 선수)만 간결한 칩으로 표시
    if (seatsEl) {
      if (session && session.isPlayerOneOnOne) {
        const avatarText = speakerInitials(session.playerName, "선");
        seatsEl.innerHTML = `<span class="tiny muted" style="flex-shrink:0;margin-right:2px">면담</span>
          <div class="meeting-seat is-speaking" title="${esc(session.playerName)} · ${esc(session.playerRole || "")}">
            <span class="meeting-seat-avatar">${esc(avatarText)}</span>
            <span><strong>${esc(session.playerName)}</strong> <span class="muted">${esc(session.playerRole || "")}</span></span>
          </div>`;
      } else {
        const cState = typeof DH.ensureConflictState === "function" ? DH.ensureConflictState(team) : { byDept: {} };
        const shownDepts = session && activeParts.size ? DH.DEPTS.filter((d) => activeParts.has(d)) : DH.DEPTS;
        const seatChips = shownDepts.map((dept) => {
          const meta = DH.DEPT_META[dept];
          const h = heads[dept];
          const isSpk = Boolean(lastTurn && lastTurn.dept === dept);
          const fr = (cState.byDept && cState.byDept[dept] && Number(cState.byDept[dept].friction)) || 0;
          const frCls = fr >= 80 ? "is-crisis" : fr >= 65 ? "is-warn" : "";
          const name = h ? h.name : `${meta.label} 대행`;
          const avatarText = h ? speakerInitials(h.name, meta.label) : speakerInitials(meta.label, "대");
          return `
            <div class="meeting-seat ${isSpk ? "is-speaking" : ""} ${frCls}" title="${esc(meta.label)} · ${esc(name)}${fr >= 45 ? ` (마찰 ${fr})` : ""}">
              <span class="meeting-seat-avatar">${esc(avatarText)}</span>
              <span><strong>${esc(name)}</strong>${h ? ` <span class="muted">${esc(meta.label)}</span>` : ""}</span>
            </div>`;
        });
        seatsEl.innerHTML = `<span class="tiny muted" style="flex-shrink:0;margin-right:2px">참석</span>${seatChips.join("")}`;
      }
    }

    // 권한 · 위임 지침 탭 본문
    sideEl.innerHTML = renderMeetingSidebarHtml(ctx, team, DH, meetingCd);

    // 회의 토론 무대 (안건 진행 or 주간 쿨다운 상태의 최근 회의록)
    if (!session) {
      const recent = typeof DH.getMeetingHistory === "function" ? DH.getMeetingHistory(ctx, 8) : [];
      stageEl.innerHTML = `
        <div class="meeting-stage-inner">
          <div class="weekly-summary-banner" style="margin:0">
            <strong>이번 주 전략회의를 이미 마쳤습니다.</strong> 다음 공식 안건 상정은 <strong>${meetingCd.daysLeft}일 후</strong> 가능합니다.<br/>
            상단 <strong>권한 · 위임 지침</strong> 탭에서 감독 거취·전력 운영 권한·부서 위임 정책은 언제든 조정할 수 있습니다.
          </div>
          <div style="font-weight:700;font-size:14px">최근 전략회의 의결 기록</div>
          ${
            recent.length
              ? `<ul class="decision-list">${recent
                  .map(
                    (h) => `
                <li class="decision">
                  <span class="it it-opinion">${esc(h.tag || "회의")}</span>
                  <div>
                    <p class="decision-title"><strong>${esc(h.title)}</strong> <span class="tiny muted tnum">${esc(h.date || "")}</span></p>
                    <div class="decision-desc">의결: ${esc(h.decisionLabel)}${h.effects && h.effects.length ? ` · ${esc(h.effects.join(" · "))}` : ""}</div>
                  </div>
                </li>`
                  )
                  .join("")}</ul>`
              : `<div class="tiny muted">아직 기록된 전략회의가 없습니다.</div>`
          }
        </div>
      `;
      room.hidden = false;
      return;
    }

    const isOneOnOne = Boolean(session && session.isOneOnOne);
    const avail = !isOneOnOne && typeof DH.getAvailableMeetings === "function" ? DH.getAvailableMeetings(ctx).slice(0, 5) : [];
    const switcherHtml = !isOneOnOne && !resolved && avail.length > 1
      ? `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding-bottom:10px;border-bottom:1px solid var(--border)">
          <span class="tiny muted">다른 안건:</span>
          ${avail
            .map(
              (a) => `<button type="button" class="btn-xs ${a.id === session.id ? "primary" : "ghost"}" data-meeting-switch="${esc(a.id)}">${esc(a.tag)}</button>`
            )
            .join("")}
        </div>`
      : "";

    const allTurnsShown = resolved || visibleCount >= transcript.length;
    const stepBarHtml = !allTurnsShown
      ? `<div class="meeting-step-bar">
          <span class="tiny muted tnum">발언 ${visibleCount} / ${transcript.length}</span>
          <div style="display:flex;gap:8px;align-items:center">
            <button type="button" class="btn-xs ghost" data-meeting-show-all="1">전체 바로 보기</button>
            <button type="button" class="btn-xs primary" data-meeting-next="1">다음 발언 듣기 →</button>
          </div>
        </div>`
      : "";

    const questionsHtml = allTurnsShown && !resolved && Array.isArray(session.questions) && session.questions.length
      ? `<div style="padding:12px 14px;border:1px solid var(--border);border-radius:10px;background:var(--surface)">
          <div class="tiny muted" style="margin-bottom:8px"><strong>${isOneOnOne ? "1:1 면담 질의" : "단장 추가 질의"}</strong> — ${isOneOnOne ? "지시 전 팀장의 현재 애로사항과 의견을 직접 물어보세요." : "의결 전 팀장들에게 궁금한 점을 물어볼 수 있습니다."}</div>
          <div style="display:flex;flex-wrap:wrap;gap:6px">
            ${session.questions
              .map((q) => {
                const asked = askedIds.includes(q.id);
                return `<button type="button" class="btn-xs ${asked ? "ghost" : "primary"}" data-meeting-ask="${esc(q.id)}" ${asked ? "disabled" : ""}>${asked ? "✓ " : ""}${esc(q.label)}</button>`;
              })
              .join("")}
          </div>
        </div>`
      : "";

    const decisionHtml = !allTurnsShown
      ? ""
      : !resolved
        ? `<div style="padding-top:6px">
            <div style="font-weight:700;font-size:14.5px;margin-bottom:10px">${isOneOnOne ? "1:1 면담 마무리 지시" : "단장 최종 의결"}</div>
            <div style="display:grid;gap:8px">
              ${(session.decisions || [])
                .map(
                  (d, idx) => `
                <button type="button" class="meeting-decision-btn" data-meeting-decide="${esc(d.id)}">
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
                    <strong style="font-size:14px;color:var(--text-main)">${idx + 1}. ${esc(d.label)}</strong>
                    <span class="tiny" style="color:var(--accent);font-weight:600">${esc(d.effectsLabel || "")}</span>
                  </div>
                  <div class="tiny muted" style="margin-top:4px">${esc(d.summary || "")}</div>
                </button>`
                )
                .join("")}
            </div>
          </div>`
        : `<div style="padding:14px 16px;border:1px solid var(--good);border-radius:10px;background:var(--surface)">
            <div style="font-weight:700;color:var(--good);margin-bottom:4px">✓ ${isOneOnOne ? "1:1 면담 완료" : "의결 완료"} — ${esc(resolved.decisionLabel)}</div>
            <div class="tiny muted" style="margin-bottom:12px">${resolved.effectsApplied && resolved.effectsApplied.length ? `즉시 반영: <strong style="color:var(--text-main)">${esc(resolved.effectsApplied.join(" · "))}</strong>` : "회의록에 기록되었습니다."} · ${session.isPlayerOneOnOne ? "이 선수와의 다음 1:1 면담은 21일 후 가능합니다." : isOneOnOne ? "이 팀장과의 다음 1:1 면담은 14일 후 가능합니다." : "다음 전략회의는 7일 후 소집할 수 있습니다."}</div>
            <button type="button" class="btn-xs primary" data-meeting-close="1">${isOneOnOne ? "면담 마치기" : "회의실 나가기"}</button>
          </div>`;

    stageEl.innerHTML = `
      <div class="meeting-stage-inner">
        ${switcherHtml}
        ${session.subtitle ? `<div class="tiny muted">${esc(session.subtitle)}</div>` : ""}
        <div id="deptMeetingTranscript" style="display:flex;flex-direction:column;gap:14px">
          ${visibleTurns.map(renderMeetingTurnHtml).join("")}
        </div>
        ${stepBarHtml}
        ${questionsHtml}
        ${decisionHtml}
      </div>
    `;
    room.hidden = false;
  }

  function setDeptMeetingTab(tab) {
    activeMeetingTab = tab === "policy" ? "policy" : "stage";
    renderDeptMeetingModal();
  }

  function nextDeptMeetingTurn() {
    if (!activeMeetingState || !activeMeetingState.session) return;
    const total = (activeMeetingState.transcript || []).length;
    activeMeetingState.visibleCount = Math.min(total, (activeMeetingState.visibleCount || 1) + 1);
    renderDeptMeetingModal();
    const stageEl = $("deptMeetingStage");
    if (stageEl) stageEl.scrollTop = stageEl.scrollHeight;
  }

  function showAllDeptMeetingTurns() {
    if (!activeMeetingState || !activeMeetingState.session) return;
    activeMeetingState.visibleCount = (activeMeetingState.transcript || []).length;
    renderDeptMeetingModal();
    const stageEl = $("deptMeetingStage");
    if (stageEl) stageEl.scrollTop = stageEl.scrollHeight;
  }

  function closeDeptMeetingRoom() {
    const room = $("deptMeetingRoom");
    if (room) room.hidden = true;
  }

  function refreshDeptMeetingRoomIfOpen() {
    const room = $("deptMeetingRoom");
    if (room && !room.hidden) renderDeptMeetingModal();
  }

  function openDeptMeetingModal(scenarioId) {
    const ctx = B().STATE.ctx;
    const DH = GM.DeptHeads;
    if (!ctx || !DH || typeof DH.createMeetingSession !== "function") return;
    activeMeetingTab = "stage";
    const cd = typeof DH.getMeetingCooldown === "function" ? DH.getMeetingCooldown(ctx) : { canConvene: true, daysLeft: 0 };
    if (!cd.canConvene) {
      // 쿨다운 중이라도 회의실(감독 거취·권한·위임 정책 + 회의록 열람)은 입장 가능
      activeMeetingState = { session: null, askedIds: [], transcript: [], visibleCount: 0, resolved: null };
      renderDeptMeetingModal();
      return;
    }
    const session = DH.createMeetingSession(ctx, scenarioId || null);
    if (!session) {
      B().showToast("현재 소집할 수 있는 전략회의 안건이 없습니다.", "info");
      return;
    }
    activeMeetingState = {
      session,
      askedIds: [],
      transcript: (session.turns || []).slice(),
      visibleCount: 1,
      resolved: null
    };
    renderDeptMeetingModal();
    const stageEl = $("deptMeetingStage");
    if (stageEl) stageEl.scrollTop = 0;
  }

  function openDeptOneOnOneModal(dept) {
    const ctx = B().STATE.ctx;
    const DH = GM.DeptHeads;
    if (!ctx || !DH || typeof DH.createOneOnOneSession !== "function") return;
    const cd = typeof DH.getOneOnOneCooldown === "function" ? DH.getOneOnOneCooldown(ctx, dept) : { canMeet: true, daysLeft: 0 };
    if (!cd.canMeet) {
      B().showToast(`이 팀장과의 1:1 면담은 ${cd.daysLeft}일 후에 다시 진행할 수 있습니다.`, "info");
      return;
    }
    const session = DH.createOneOnOneSession(ctx, dept);
    if (!session) {
      B().showToast("임명된 팀장이 없어 1:1 면담을 열 수 없습니다.", "info");
      return;
    }
    activeMeetingTab = "stage";
    activeMeetingState = {
      session,
      askedIds: [],
      transcript: (session.turns || []).slice(),
      visibleCount: (session.turns || []).length,
      resolved: null
    };
    renderDeptMeetingModal();
    const stageEl = $("deptMeetingStage");
    if (stageEl) stageEl.scrollTop = 0;
  }

  function openPlayerOneOnOneModal(playerId) {
    const ctx = B().STATE.ctx;
    const DH = GM.DeptHeads;
    if (!ctx || !DH || typeof DH.createPlayerOneOnOneSession !== "function") return;
    const cd =
      typeof DH.getPlayerOneOnOneCooldown === "function"
        ? DH.getPlayerOneOnOneCooldown(ctx, playerId)
        : { canMeet: true, daysLeft: 0 };
    if (!cd.canMeet) {
      B().showToast(`이 선수와의 1:1 면담은 ${cd.daysLeft}일 후에 다시 진행할 수 있습니다.`, "info");
      return;
    }
    const session = DH.createPlayerOneOnOneSession(ctx, playerId);
    if (!session) {
      B().showToast("면담 가능한 소속 선수를 찾을 수 없습니다.", "info");
      return;
    }
    activeMeetingTab = "stage";
    activeMeetingState = {
      session,
      askedIds: [],
      transcript: (session.turns || []).slice(),
      visibleCount: (session.turns || []).length,
      resolved: null
    };
    renderDeptMeetingModal();
    const stageEl = $("deptMeetingStage");
    if (stageEl) stageEl.scrollTop = 0;
  }

  function askDeptMeetingQuestion(questionId) {
    if (!activeMeetingState || activeMeetingState.resolved || !activeMeetingState.session) return;
    const { session, askedIds, transcript } = activeMeetingState;
    if (askedIds.includes(questionId)) return;
    const q = (session.questions || []).find((x) => x.id === questionId);
    if (!q) return;
    askedIds.push(questionId);
    const gmName = (session.meta && session.meta.gmName) || "단장";
    transcript.push({ dept: "gm", speaker: gmName, role: "단장", stance: "단장", text: q.label });
    (q.replies || []).forEach((r) => transcript.push(r));
    activeMeetingState.visibleCount = transcript.length;
    renderDeptMeetingModal();
    const stageEl = $("deptMeetingStage");
    if (stageEl) stageEl.scrollTop = stageEl.scrollHeight;
  }

  function decideDeptMeeting(decisionId) {
    const ctx = B().STATE.ctx;
    const DH = GM.DeptHeads;
    if (!ctx || !DH || !activeMeetingState || activeMeetingState.resolved || !activeMeetingState.session) return;
    const { session, transcript } = activeMeetingState;
    const isOneOnOne = Boolean(session.isOneOnOne);
    const res = session.isPlayerOneOnOne
      ? DH.resolvePlayerOneOnOneDecision(ctx, session.playerId, decisionId)
      : isOneOnOne
        ? DH.resolveOneOnOneDecision(ctx, session.dept, decisionId)
        : DH.resolveMeetingDecision(ctx, session.id, decisionId);
    if (!res || !res.ok) {
      B().showToast((res && res.reason) || "의결 처리에 실패했습니다.", "bad");
      return;
    }
    const gmName = (session.meta && session.meta.gmName) || "단장";
    transcript.push({
      dept: "gm",
      speaker: gmName,
      role: "단장",
      stance: "단장",
      text: isOneOnOne ? `알겠습니다. 「${res.decisionLabel}」 방향으로 진행해 주십시오.` : `최종 의결합니다: 「${res.decisionLabel}」 안으로 진행하십시오.`
    });
    (res.reactions || []).forEach((r) => transcript.push(r));
    activeMeetingState.visibleCount = transcript.length;
    activeMeetingState.resolved = res;
    B().renderAll();
    renderDeptMeetingModal();
    const stageEl = $("deptMeetingStage");
    if (stageEl) stageEl.scrollTop = stageEl.scrollHeight;
    B().showToast(`${isOneOnOne ? "1:1 면담 완료" : "전략회의 의결 완료"}: ${res.decisionLabel}`, "good");
  }

  GM.UIFacilities = {
    renderFacilitiesTab,
    renderManagerTab,
    renderDeptHeadsPanel,
    openDeptMeetingModal,
    openDeptOneOnOneModal,
    openPlayerOneOnOneModal,
    closeDeptMeetingRoom,
    refreshDeptMeetingRoomIfOpen,
    setDeptMeetingTab,
    nextDeptMeetingTurn,
    showAllDeptMeetingTurns,
    askDeptMeetingQuestion,
    decideDeptMeeting
  };
})(typeof window !== "undefined" ? window : globalThis);
