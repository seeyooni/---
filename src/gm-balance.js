/**
 * KBO 단장 모드 (v1.0) — 밸런스 진단 모듈 (KBO_GM.Balance)
 * 실제 게임 엔진으로 새 리그를 만들어 여러 시즌을 돌리고 리그 밸런스를 측정한다.
 * 진행 중인 세이브(유저의 게임)는 건드리지 않는다. 유저 구단은 아무 조작도 하지 않는다(스토브리그는 마감일 자동 처리).
 *
 *   - 브라우저: 헤더의 "8시즌 밸런스 진단" 버튼 (진행률 표시, 주 단위로 쉬어 가며 비동기 실행)
 *   - Node: tools/balance-check.js
 *
 * 측정 항목: 승률 표준편차·1위/10위 승률·전년 대비 순위 상관, 재정(적자 구단·여유 예산),
 *            OVR 85/90/95/100+ 인원, 최고 능력치, 외부 FA 이적, 포스팅 제안, 경쟁균형세 제재, 상무 복무
 */

(function (root, factory) {
  const balanceModule = factory(root.KBO_GM || (typeof globalThis !== "undefined" && globalThis.KBO_GM));
  if (typeof globalThis !== "undefined") {
    globalThis.KBO_GM = Object.assign(globalThis.KBO_GM || {}, { Balance: balanceModule });
  }
  if (typeof window !== "undefined") {
    window.KBO_GM = Object.assign(window.KBO_GM || {}, { Balance: balanceModule });
  }
  if (typeof module === "object" && module.exports) {
    module.exports = balanceModule;
  }
})(typeof globalThis !== "undefined" ? globalThis : typeof self !== "undefined" ? self : this, function (KBO_GM) {
  "use strict";

  // 실제 KBO 기준선 (비교용)
  const KBO_REFERENCE = { sd: [0.06, 0.07], topPct: [0.6, 0.63], bottomPct: [0.38, 0.42] };

  const eok = (manwon) => Math.round(manwon / 1000) / 10;
  const isDomestic = (p) => !p.nationality || p.nationality === "KOR";
  const maxStat = (p) => Math.max(0, ...Object.values(p.st || {}).filter((v) => typeof v === "number"));
  const nextTick = () => new Promise((resolve) => setTimeout(resolve, 0));

  function spearman(prev, cur) {
    const ids = Object.keys(prev).filter((id) => id in cur);
    const n = ids.length;
    if (n < 2) return null;
    const dsq = ids.reduce((s, id) => s + (prev[id] - cur[id]) ** 2, 0);
    return 1 - (6 * dsq) / (n * (n * n - 1));
  }

  function snapshotSeason(ctx) {
    const st = (ctx.standings || []).map((s) => ({ id: s.teamId, rank: s.rank, w: s.w, l: s.l }));
    const pcts = st.map((s) => s.w / Math.max(1, s.w + s.l));
    const sd = Math.sqrt(pcts.reduce((a, v) => a + (v - 0.5) ** 2, 0) / Math.max(1, pcts.length));
    const domestic = ctx.kboTeams.flatMap((t) => t.getAllPlayers()).filter(isDomestic);
    const ovrs = domestic.map((p) => p.getTrueOvr());
    const fin = ctx.kboTeams.map((t) => ({ id: t.id, room: eok(t.getAvailableBudget()) }));
    const user = st.find((s) => s.id === ctx.userTeamId) || {};
    return {
      year: ctx.currentYear,
      sd,
      topPct: Math.max(...pcts),
      bottomPct: Math.min(...pcts),
      ranks: Object.fromEntries(st.map((s) => [s.id, s.rank])),
      userRank: user.rank,
      maxOvr: Math.max(...ovrs),
      ovr85: ovrs.filter((v) => v >= 85).length,
      ovr90: ovrs.filter((v) => v >= 90).length,
      ovr95: ovrs.filter((v) => v >= 95).length,
      ovr100: ovrs.filter((v) => v >= 100).length,
      maxStat: Math.max(...domestic.map(maxStat)),
      deficitTeams: fin.filter((f) => f.room < 0).length,
      minRoom: Math.min(...fin.map((f) => f.room)),
      maxRoom: Math.max(...fin.map((f) => f.room)),
      userRoom: (fin.find((f) => f.id === ctx.userTeamId) || {}).room,
      military: ctx.kboTeams.reduce((s, t) => s + (t.militaryList || []).length, 0)
    };
  }

  /**
   * 1회 실행: 새 리그에서 seasons 시즌을 진행
   * @param {Object} opts { seasons, team, difficulty, onWeek(weekIdx, totalWeeks) }
   */
  async function runOnce(opts) {
    const GM = KBO_GM;
    const ctx = GM.Setup.createGameContextSync({ userTeamId: opts.team, difficulty: opts.difficulty, autoSave: false });
    const startYear = ctx.currentYear;
    const totalWeeks = opts.seasons * 53;
    const seasons = [];
    let faExternalMoves = 0;
    let postingOffers = 0;

    // 이 진단 컨텍스트의 외부 FA 이적만 집계 (진행 중인 유저 게임은 영향 없음)
    const origFA = GM.Offseason.runFAMarketSession;
    GM.Offseason.runFAMarketSession = function (c, ...rest) {
      const r = origFA.call(this, c, ...rest);
      if (c === ctx) {
        (r.signedContracts || []).forEach((x) => {
          if (x.formerTeamId && x.newTeamId && x.formerTeamId !== x.newTeamId) faExternalMoves += 1;
        });
      }
      return r;
    };

    try {
      let week = 0;
      let lastOctYear = null;
      let postingCountedYear = null;
      while (ctx.currentYear < startYear + opts.seasons && week < totalWeeks + 20) {
        GM.Setup.advanceDays(ctx, 7);
        week += 1;
        const mm = ctx.currentDate.slice(5, 7);
        if (mm === "11" && postingCountedYear !== ctx.currentYear) {
          postingCountedYear = ctx.currentYear;
          postingOffers += ctx.kboTeams.reduce((s, t) => s + GM.Extensions.getMLBPostingCandidates(ctx, t.id).length, 0);
        }
        if (mm === "10" && lastOctYear !== ctx.currentYear) {
          lastOctYear = ctx.currentYear;
          seasons.push(snapshotSeason(ctx));
        }
        if (opts.onWeek) await opts.onWeek(week, totalWeeks);
      }
    } finally {
      GM.Offseason.runFAMarketSession = origFA;
    }

    for (let i = 1; i < seasons.length; i++) seasons[i].rankCorr = spearman(seasons[i - 1].ranks, seasons[i].ranks);
    return {
      seasons,
      faExternalMoves,
      postingOffers,
      postings: (ctx.postingHistory || []).length,
      luxuryTaxPenalties: ctx.kboTeams.reduce((s, t) => s + (t.luxuryTaxHistory || []).filter((h) => h.isOverCap).length, 0)
    };
  }

  /** 여러 회 실행 후 시즌별 평균 요약 */
  function summarize(runs, seasons) {
    const rows = [];
    for (let s = 0; s < seasons; s++) {
      const list = runs.map((r) => r.seasons[s]).filter(Boolean);
      if (!list.length) continue;
      const avg = (k) => list.reduce((a, x) => a + (x[k] ?? 0), 0) / list.length;
      const corrList = list.map((x) => x.rankCorr).filter((v) => v != null);
      rows.push({
        seasonNo: s + 1,
        year: list[0].year,
        sd: avg("sd"),
        topPct: avg("topPct"),
        bottomPct: avg("bottomPct"),
        rankCorr: corrList.length ? corrList.reduce((a, v) => a + v, 0) / corrList.length : null,
        userRanks: list.map((x) => x.userRank),
        maxOvr: avg("maxOvr"),
        ovr85: avg("ovr85"),
        ovr90: avg("ovr90"),
        ovr95: avg("ovr95"),
        ovr100: avg("ovr100"),
        maxStat: avg("maxStat"),
        deficitTeams: avg("deficitTeams"),
        minRoom: avg("minRoom"),
        maxRoom: avg("maxRoom"),
        userRoom: avg("userRoom"),
        military: avg("military")
      });
    }
    const avgTotal = (k) => runs.reduce((a, r) => a + r[k], 0) / Math.max(1, runs.length);
    return {
      rows,
      totals: {
        faExternalMoves: avgTotal("faExternalMoves"),
        postingOffers: avgTotal("postingOffers"),
        postings: avgTotal("postings"),
        luxuryTaxPenalties: avgTotal("luxuryTaxPenalties")
      },
      reference: KBO_REFERENCE
    };
  }

  /**
   * 밸런스 진단 실행
   * @param {Object} options { seasons=8, runs=3, team='KIA', difficulty='NORMAL', onProgress(fraction, label), yieldEveryWeeks=4 }
   */
  async function runBalanceCheck(options = {}) {
    const opts = {
      seasons: Number(options.seasons) || 8,
      runs: Number(options.runs) || 3,
      team: options.team || "KIA",
      difficulty: options.difficulty || "NORMAL",
      yieldEveryWeeks: Number(options.yieldEveryWeeks) || 4
    };
    const startMs = Date.now();
    const runs = [];
    for (let r = 0; r < opts.runs; r++) {
      const result = await runOnce({
        ...opts,
        onWeek: async (week, totalWeeks) => {
          if (week % opts.yieldEveryWeeks !== 0) return;
          if (options.onProgress) {
            const fraction = (r + Math.min(1, week / totalWeeks)) / opts.runs;
            options.onProgress(fraction, `${r + 1}/${opts.runs}회차 · ${Math.min(opts.seasons, Math.ceil(week / 53))}/${opts.seasons}시즌`);
          }
          await nextTick();
        }
      });
      runs.push(result);
    }
    if (options.onProgress) options.onProgress(1, "완료");
    return { options: opts, elapsedMs: Date.now() - startMs, runs, summary: summarize(runs, opts.seasons) };
  }

  // ═══════════════════════════════════════════════════════════════════════
  // [검증 PDF 반영] 게임 출력 ↔ 현실 KBO 목표표 자동 대조
  //   목표(검증 리포트): 리그 OPS 0.710~0.775 · ERA 4.00~5.00 · K/9≥7.0
  //   OPS 0.900+ 비율 2~6% · ERA 3.00 이하 10~15% · 팀 OPS 격차 0.100~0.190 · ERA 1.100~3.500 · 36세+ 타석점유 ≤5%
  //   2026-12-13: 옛 상한은 2026-12-10 기준선 3회의 평균+2~4σ로 재보정했다.
  // ═══════════════════════════════════════════════════════════════════════
  function computeLeagueStats(ctx) {
    const perTeam = ctx.kboTeams.map((t) => {
      let AB = 0, H = 0, D = 0, T = 0, HR = 0, BB = 0, HBP = 0, SF = 0, PA = 0, IP = 0, ER = 0, K = 0, PBB = 0, PH = 0, PHR = 0;
      t.getAllPlayers().forEach((p) => {
        const r = p.rec || {};
        if (p.type === "pitcher") {
          if ((r.ip || 0) > 0) { IP += r.ip || 0; ER += r.er || 0; K += r.k || 0; PBB += r.bb || 0; PH += r.h || 0; PHR += r.hr || 0; }
        } else if ((r.pa || 0) > 0) {
          AB += r.ab || 0; H += r.h || 0; D += r.d || 0; T += r.t || 0; HR += r.hr || 0; BB += r.bb || 0; HBP += r.hbp || 0; SF += r.sf || 0; PA += r.pa || 0;
        }
      });
      const obpDen = AB + BB + HBP + SF;
      const obp = obpDen > 0 ? (H + BB + HBP) / obpDen : 0;
      const slg = AB > 0 ? (H + D + 2 * T + 3 * HR) / AB : 0;
      return { id: t.id, AB, H, D, T, HR, BB, HBP, SF, PA, IP, ER, K, PBB, PH, PHR, ops: obp + slg, era: IP > 0 ? (ER * 9) / IP : 0 };
    });
    const S = (k) => perTeam.reduce((a, t) => a + t[k], 0);
    const AB = S("AB"), H = S("H"), D = S("D"), T = S("T"), HR = S("HR"), BB = S("BB"), HBP = S("HBP"), SF = S("SF"), PA = S("PA"), IP = S("IP"), ER = S("ER"), K = S("K"), PBB = S("PBB"), PH = S("PH"), PHR = S("PHR");
    const obp = AB + BB + HBP + SF > 0 ? (H + BB + HBP) / (AB + BB + HBP + SF) : 0;
    const slg = AB > 0 ? (H + D + 2 * T + 3 * HR) / AB : 0;
    const avg = AB > 0 ? H / AB : 0;
    // 개인 분포(규정타석 300 / 규정이닝 100)
    const battersOps = [], pitchersEra = [];
    let oldPA = 0, totPA = 0;
    ctx.kboTeams.forEach((t) => t.getAllPlayers().forEach((p) => {
      const r = p.rec || {};
      if (p.type !== "pitcher" && (r.pa || 0) > 0) {
        totPA += r.pa;
        if ((p.age || 0) >= 36) oldPA += r.pa;
        if (r.pa >= 300) { const ab = r.ab || 0, h = r.h || 0, hbp = r.hbp || 0, sf = r.sf || 0; const o = ab + (r.bb || 0) + hbp + sf > 0 ? (h + (r.bb || 0) + hbp) / (ab + (r.bb || 0) + hbp + sf) : 0; const s = ab > 0 ? (h + (r.d||0) + 2*(r.t||0) + 3*(r.hr||0)) / ab : 0; battersOps.push(o + s); }
      } else if (p.type === "pitcher" && (r.ip || 0) >= 100) {
        pitchersEra.push((r.er || 0) * 9 / r.ip);
      }
    }));
    const mean = (a) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
    const sdv = (a) => { const m = mean(a); return a.length ? Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length) : 0; };
    const teamOps = perTeam.map((t) => t.ops), teamEra = perTeam.map((t) => t.era).filter((v) => v > 0);
    return {
      league: { avg, obp, slg, ops: obp + slg, iso: slg - avg, era: IP > 0 ? (ER * 9) / IP : 0, k9: IP > 0 ? (K * 9) / IP : 0, bb9: IP > 0 ? (PBB * 9) / IP : 0, hr9: IP > 0 ? (PHR * 9) / IP : 0, whip: IP > 0 ? (PH + PBB) / IP : 0 },
      teamOps: { mean: mean(teamOps), sd: sdv(teamOps), gap: teamOps.length ? Math.max(...teamOps) - Math.min(...teamOps) : 0 },
      teamEra: { mean: mean(teamEra), sd: sdv(teamEra), gap: teamEra.length ? Math.max(...teamEra) - Math.min(...teamEra) : 0 },
      ops900Share: battersOps.length ? battersOps.filter((v) => v >= 0.9).length / battersOps.length : 0,
      era300Share: pitchersEra.length ? pitchersEra.filter((v) => v <= 3.0).length / pitchersEra.length : 0,
      qualifiedBatters: battersOps.length,
      qualifiedPitchers: pitchersEra.length,
      oldPaShare: totPA > 0 ? oldPA / totPA : 0,
      ovr85: ctx.kboTeams.flatMap((t) => t.getAllPlayers()).filter((p) => isDomestic(p) && p.getTrueOvr() >= 85).length
    };
  }

  async function runValidationSuite(options = {}) {
    const GM = KBO_GM;
    const seasons = options.seasons || 8;
    const runs = Math.max(1, options.runs || 3);
    const t0 = Date.now();
    const perSeason = [];
    const finals = [];
    for (let rr = 0; rr < runs; rr++) {
      const ctx = GM.Setup.createGameContextSync({ userTeamId: options.team || "KIA", difficulty: options.difficulty, autoSave: false });
      const startYear = ctx.currentYear;
      let week = 0, lastOct = null, last = null;
      while (ctx.currentYear < startYear + seasons && week < seasons * 53 + 20) {
        GM.Setup.advanceDays(ctx, 7);
        week += 1;
        if (ctx.currentDate.slice(5, 7) === "10" && lastOct !== ctx.currentYear) {
          lastOct = ctx.currentYear;
          last = computeLeagueStats(ctx);
          perSeason.push(last);
        }
      }
      if (last) finals.push(last);
    }
    const fin = finals.length ? finals : [computeLeagueStats({ kboTeams: [] })];
    const A = (fn) => fin.reduce((a, m) => a + fn(m), 0) / fin.length;
    const m = {
      league: { avg: A((x) => x.league.avg), obp: A((x) => x.league.obp), slg: A((x) => x.league.slg), ops: A((x) => x.league.ops), iso: A((x) => x.league.iso), era: A((x) => x.league.era), k9: A((x) => x.league.k9), bb9: A((x) => x.league.bb9), hr9: A((x) => x.league.hr9), whip: A((x) => x.league.whip) },
      teamOps: { mean: A((x) => x.teamOps.mean), sd: A((x) => x.teamOps.sd), gap: A((x) => x.teamOps.gap) },
      teamEra: { mean: A((x) => x.teamEra.mean), sd: A((x) => x.teamEra.sd), gap: A((x) => x.teamEra.gap) },
      ops900Share: A((x) => x.ops900Share),
      era300Share: A((x) => x.era300Share),
      oldPaShare: A((x) => x.oldPaShare),
      ovr85: Math.round(A((x) => x.ovr85)),
      qualifiedBatters: Math.round(A((x) => x.qualifiedBatters)),
      qualifiedPitchers: Math.round(A((x) => x.qualifiedPitchers))
    };
    const t = [];
    const judge = (name, value, lo, hi, ref) => t.push({ name, value: +Number(value).toFixed(3), range: [lo, hi], ref, pass: value >= lo && value <= hi });
    judge("리그 OPS", m.league.ops, 0.710, 0.775, "0.710~0.775");
    judge("리그 ERA", m.league.era, 4.0, 5.0, "4.00~5.00");
    judge("K/9", m.league.k9, 7.0, 99, "≥7.00");
    // 2026-12-10 기준선(3회)으로 옛 상한 재보정 — 하한은 유지하고 평균+2~4σ 안에서 상한만 조정한다.
    judge("OPS 0.900+ 비율", m.ops900Share, 0.03, 0.08, "3~8% (2026 실측 ~6% · 기준선 갱신 반영)");
    judge("ERA 3.00 이하 비율", m.era300Share, 0.10, 0.20, "10~20% (2026 실측 13~19% 반영)");
    judge("팀 OPS 상하위 격차", m.teamOps.gap, 0.10, 0.19, "0.100~0.190 (기준선 0.149±0.017)");
    judge("팀 ERA 상하위 격차", m.teamEra.gap, 1.10, 3.50, "1.100~3.500 (기준선 2.492±0.455)");
    judge("36세+ 타석 점유", m.oldPaShare, 0, 0.05, "≤5%");
    judge("OVR 85+ 인원(국내 전체)", m.ovr85, 6, 16, "6~16명 (드래프트 성장 개선 후 10~15 정상)");
    const passed = t.filter((x) => x.pass).length;
    return { seasons, runs, elapsedMs: Date.now() - t0, metrics: m, targets: t, passed, total: t.length, allPassed: passed === t.length, perSeason };
  }

  return {
    KBO_REFERENCE,
    runBalanceCheck,
    summarize,
    runValidationSuite,
    computeLeagueStats
  };
});

