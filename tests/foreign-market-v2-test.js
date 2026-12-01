// 외국인 선수 스카우팅·교체 시장 v2 단위 테스트 (TDD)
import assert from "node:assert";
import { loadGM } from "./_lib.js";

const GM = loadGM();

let fails = 0;
function check(name, fn) {
  try {
    fn();
    console.log("PASS", name);
  } catch (e) {
    fails += 1;
    console.error("FAIL", name, "—", e.message);
  }
}

check("T1 ensureForeignProfile 결정론적 생성 + 리그/바이아웃/성향 유효값 + npbPool 300명", () => {
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  assert.strictEqual(ctx.npbPool.length, 300, `npbPool 정원은 300명이어야 함 (${ctx.npbPool.length})`);

  const tiers = new Set(["MLB_OPT", "AAA", "NPB", "CPBL_LATIN", "KBO_VET"]);
  const statuses = new Set(["FA", "MINOR_OPT", "NPB_UNDER_CONTRACT"]);
  const traits = new Set(["PROVEN", "FAST", "NORMAL", "SLOW", "RISK"]);
  const grades = new Set(["A", "B", "C"]);
  const styles = new Set(["MONEY", "INCENTIVE", "STAGE"]);

  const sample = ctx.npbPool.find((p) => !p.isAsianQuarter);
  assert(sample, "비아시아쿼터 해외 후보 누락");
  delete sample.foreignProfile;
  const p1 = GM.Offseason.ensureForeignProfile(sample);
  delete sample.foreignProfile;
  const p2 = GM.Offseason.ensureForeignProfile(sample);
  assert.deepStrictEqual(p1, p2, "동일 선수에 대해 결정론적으로 동일한 foreignProfile이 생성되어야 함");

  let faCount = 0;
  let paidCount = 0;
  ctx.npbPool.filter((p) => !p.isAsianQuarter).forEach((p) => {
    const prof = GM.Offseason.ensureForeignProfile(p);
    assert(tiers.has(prof.leagueTier), `유효하지 않은 leagueTier: ${prof.leagueTier}`);
    assert(statuses.has(prof.contractStatus), `유효하지 않은 contractStatus: ${prof.contractStatus}`);
    assert(traits.has(prof.adaptTrait), `유효하지 않은 adaptTrait: ${prof.adaptTrait}`);
    assert(grades.has(prof.durabilityGrade), `유효하지 않은 durabilityGrade: ${prof.durabilityGrade}`);
    assert(styles.has(prof.agentStyle), `유효하지 않은 agentStyle: ${prof.agentStyle}`);
    if (prof.contractStatus === "FA") {
      assert.strictEqual(prof.buyoutRate, 0, "FA 계약 상태는 buyoutRate === 0 이어야 함");
      faCount += 1;
    } else if (prof.contractStatus === "MINOR_OPT") {
      assert(prof.buyoutRate >= 0.10 && prof.buyoutRate <= 0.18, `MINOR_OPT buyoutRate 범위 이탈: ${prof.buyoutRate}`);
      paidCount += 1;
    } else {
      assert(prof.buyoutRate >= 0.22 && prof.buyoutRate <= 0.35, `NPB_UNDER_CONTRACT buyoutRate 범위 이탈: ${prof.buyoutRate}`);
      paidCount += 1;
    }
  });
  assert(faCount > 0 && paidCount > 0, `FA(${faCount})와 유상 바이아웃(${paidCount}) 후보가 모두 분포해야 함`);

  // 필터 동작 확인 (faOnly / leagueTier)
  const faCands = GM.Offseason.getRecommendedForeignCandidates(ctx, null, 20, { faOnly: true });
  assert(faCands.length > 0, "faOnly 필터 결과가 1명 이상이어야 함");
  faCands.forEach((c) => {
    assert.strictEqual(c.contractStatus, "FA", `faOnly 결과에 비FA 후보 혼입: ${c.contractStatus}`);
  });
});

check("T2 0→1→2단계 스카우팅 안개 해제 + KBO_VET 즉시 공개", () => {
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  const cand = ctx.npbPool.find((p) => !p.isAsianQuarter);
  assert(cand, "해외 후보 누락");
  GM.Offseason.ensureForeignProfile(cand);
  cand.foreignProfile.leagueTier = "AAA";
  cand.foreignProfile.contractStatus = "MINOR_OPT";
  cand.foreignProfile.buyoutRate = 0.15;
  cand.foreignProfile.adaptTrait = "SLOW";
  cand.foreignProfile.agentStyle = "INCENTIVE";

  // 0단계 (미조사)
  cand.scoutProgress = 10;
  assert.strictEqual(GM.Offseason.getForeignScoutStage(cand), 0);
  const v0 = GM.Offseason.getForeignCandidateView(ctx, cand);
  assert.strictEqual(v0.scoutStage, 0);
  assert.strictEqual(v0.buyoutKnown, false);
  assert.strictEqual(v0.durabilityDisplay, "???");
  assert.strictEqual(v0.adaptTraitKnown, false);
  assert.strictEqual(v0.agentStyleDisplay, "???");

  // 1단계 (현장 리포트: 35~64%)
  cand.scoutProgress = 45;
  assert.strictEqual(GM.Offseason.getForeignScoutStage(cand), 1);
  const v1 = GM.Offseason.getForeignCandidateView(ctx, cand);
  assert.strictEqual(v1.scoutStage, 1);
  assert.strictEqual(v1.buyoutKnown, true);
  assert(["A", "B", "C"].includes(v1.durabilityDisplay), `1단계 내구성 공개 누락: ${v1.durabilityDisplay}`);
  assert.strictEqual(v1.adaptTraitKnown, false);
  assert.strictEqual(v1.agentStyleDisplay, "???");

  // 2단계 (정밀 실사: 65%+)
  cand.scoutProgress = 70;
  assert.strictEqual(GM.Offseason.getForeignScoutStage(cand), 2);
  const v2 = GM.Offseason.getForeignCandidateView(ctx, cand);
  assert.strictEqual(v2.scoutStage, 2);
  assert.strictEqual(v2.adaptTraitKnown, true);
  assert.strictEqual(v2.adaptTrait, "SLOW");
  assert.notStrictEqual(v2.agentStyleDisplay, "???");

  // KBO_VET는 0단계에서도 PROVEN & FA 즉시 공개
  cand.scoutProgress = 0;
  cand.foreignProfile.leagueTier = "KBO_VET";
  cand.foreignProfile.contractStatus = "FA";
  cand.foreignProfile.buyoutRate = 0;
  cand.foreignProfile.adaptTrait = "PROVEN";
  const vVet = GM.Offseason.getForeignCandidateView(ctx, cand);
  assert.strictEqual(vVet.buyoutKnown, true);
  assert.strictEqual(vVet.adaptTraitKnown, true);
  assert.strictEqual(vVet.adaptTrait, "PROVEN");
});

check("T3 멀티라운드 협상: 바이아웃 차등 · 인센티브 성향 · 역제안→타결 · 캡/슬롯 차단 · 결렬 30일 쿨다운", () => {
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  const team = ctx.getTeam("KIA");
  // 기존 외국인 투수 1명 방출해 투수 슬롯 1개 확보
  const curForeignP = team.getAllPlayers().find((p) => p.nationality !== "KOR" && !p.isAsianQuarter && p.type === "pitcher");
  assert(curForeignP, "KIA 기존 외국인 투수 누락");
  GM.Setup.releaseForeignPlayer(ctx, "KIA", curForeignP.id);

  // 1) 유상 바이아웃 후보 테스트: 바이아웃 85% 미만 거절 → 역제안 → 상향 제시 타결
  const cand1 = ctx.npbPool.find((p) => !p.isAsianQuarter && p.type === "pitcher");
  assert(cand1, "해외 투수 후보 누락");
  GM.Offseason.ensureForeignProfile(cand1);
  cand1.salary = 80000;
  cand1.foreignProfile.contractStatus = "MINOR_OPT";
  cand1.foreignProfile.buyoutRate = 0.15;
  cand1.foreignProfile.agentStyle = "INCENTIVE";
  cand1.foreignProfile.competingClub = null;

  const s1 = GM.Offseason.startForeignNegotiation(ctx, "KIA", cand1.id);
  assert.strictEqual(s1.ok, true, `협상 시작 실패: ${s1.reason}`);
  assert(s1.session.askBuyout > 0, "MINOR_OPT 후보는 askBuyout > 0 이어야 함");

  // 1-a) 외국인 캡 초과 제안은 라운드 소모 없이 차단
  const capRes = GM.Offseason.submitForeignNegotiationOffer(ctx, "KIA", cand1.id, {
    salaryManwon: 600000,
    incentiveManwon: 0,
    buyoutManwon: s1.session.askBuyout
  });
  assert.strictEqual(capRes.ok, false, "외국인 3인 캡 초과 제안은 차단되어야 함");
  assert.strictEqual(s1.session.round, 0, "캡 초과 차단 시 라운드가 소모되면 안 됨");

  // 1-b) 바이아웃 85% 미만 제시 시 원소속팀 거절(COUNTER)
  const r1 = GM.Offseason.submitForeignNegotiationOffer(ctx, "KIA", cand1.id, {
    salaryManwon: s1.session.askSalary,
    incentiveManwon: s1.session.askIncentive,
    buyoutManwon: Math.round(s1.session.askBuyout * 0.5)
  });
  assert.strictEqual(r1.ok, true);
  assert.strictEqual(r1.outcome, "COUNTER", `바이아웃 50% 제시는 원소속팀 거절(COUNTER)이어야 함 (실제 ${r1.outcome})`);
  assert.strictEqual(r1.session.round, 1);

  // 1-c) 2라운드에서 적정 연봉 + 인센티브(INCENTIVE 성향 0.85 가중) + 바이아웃 100% 제시 → SIGNED
  const budgetBefore = team.budget;
  const r2 = GM.Offseason.submitForeignNegotiationOffer(ctx, "KIA", cand1.id, {
    salaryManwon: r1.session.askSalary,
    incentiveManwon: r1.session.askIncentive,
    buyoutManwon: r1.session.askBuyout
  }, { skipMedical: true });
  assert.strictEqual(r2.ok, true, `2라운드 타결 실패: ${r2.reason}`);
  assert.strictEqual(r2.outcome, "SIGNED", `요구액 충족 시 SIGNED여야 함 (실제 ${r2.outcome})`);
  assert.strictEqual(team.budget, budgetBefore - r1.session.askBuyout, "타결 시 예산에서 바이아웃이 차감되어야 함");
  assert(!ctx.npbPool.some((p) => p.id === cand1.id), "영입 완료 후 npbPool에서 제거되어야 함");
  assert(team.getAllPlayers().some((p) => p.id === cand1.id), "영입 완료 후 구단 로스터에 합류해야 함");

  // 2) 투수 2명 가득 찬 상태에서 추가 투수 영입 시도 차단
  const cand2 = ctx.npbPool.find((p) => !p.isAsianQuarter && p.type === "pitcher");
  GM.Offseason.ensureForeignProfile(cand2);
  cand2.foreignProfile.contractStatus = "FA";
  cand2.foreignProfile.buyoutRate = 0;
  const s2 = GM.Offseason.startForeignNegotiation(ctx, "KIA", cand2.id);
  const slotRes = GM.Offseason.submitForeignNegotiationOffer(ctx, "KIA", cand2.id, {
    salaryManwon: s2.session.askSalary,
    incentiveManwon: 0,
    buyoutManwon: 0
  });
  assert.strictEqual(slotRes.ok, false, "외국인 투수 2명 만석 상태에서 추가 투수 영입은 차단되어야 함");

  // 3) 결렬(WALKOUT) 및 30일 쿨다운 검증 (야수 슬롯 비운 뒤)
  const curForeignB = team.getAllPlayers().find((p) => p.nationality !== "KOR" && !p.isAsianQuarter && p.type === "batter");
  if (curForeignB) GM.Setup.releaseForeignPlayer(ctx, "KIA", curForeignB.id);
  const cand3 = ctx.npbPool.find((p) => !p.isAsianQuarter && p.type === "batter");
  GM.Offseason.ensureForeignProfile(cand3);
  cand3.salary = 90000;
  cand3.foreignProfile.contractStatus = "FA";
  cand3.foreignProfile.buyoutRate = 0;
  const s3 = GM.Offseason.startForeignNegotiation(ctx, "KIA", cand3.id);
  const lowRes = GM.Offseason.submitForeignNegotiationOffer(ctx, "KIA", cand3.id, {
    salaryManwon: 30000,
    incentiveManwon: 0,
    buyoutManwon: 0
  });
  assert.strictEqual(lowRes.ok, true);
  assert.strictEqual(lowRes.outcome, "WALKOUT", `요구액 88% 미만 저가 제시는 WALKOUT이어야 함 (실제 ${lowRes.outcome})`);
  assert(lowRes.session.cooldownUntil, "WALKOUT 시 cooldownUntil이 설정되어야 함");

  // 쿨다운 중 재협상 차단
  const retryEarly = GM.Offseason.startForeignNegotiation(ctx, "KIA", cand3.id);
  assert.strictEqual(retryEarly.ok, false, "쿨다운 중 재협상은 차단되어야 함");

  // 30일 경과 후 재협상 허용
  ctx.currentDate = GM.Offseason.addDaysToDate(lowRes.session.cooldownUntil, 1);
  const retryAfter = GM.Offseason.startForeignNegotiation(ctx, "KIA", cand3.id);
  assert.strictEqual(retryAfter.ok, true, `쿨다운 종료 후 재협상이 허용되어야 함: ${retryAfter.reason}`);
});

check("T4 KBO 경력직(KBO_VET) 방출→npbPool 재유입 (300명 정원 유지 · 중복 방지 · 고령/아시아쿼터 제외)", () => {
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  const team = ctx.getTeam("KIA");
  assert.strictEqual(ctx.npbPool.length, 300);

  const fp = team.getAllPlayers().find((p) => p.nationality !== "KOR" && !p.isAsianQuarter);
  assert(fp, "KIA 외국인 선수 누락");
  fp.age = 30;
  const rel = GM.Setup.releaseForeignPlayer(ctx, "KIA", fp.id);
  assert.strictEqual(rel.ok, true);
  assert.strictEqual(ctx.npbPool.length, 300, `KBO_VET 재유입 후에도 npbPool.length === 300 유지되어야 함 (실제 ${ctx.npbPool.length})`);

  const inPool = ctx.npbPool.find((p) => p.id === fp.id);
  assert(inPool, "36세 이하 방출 외국인이 KBO_VET로 npbPool에 편입되어야 함");
  assert.strictEqual(inPool.foreignProfile.leagueTier, "KBO_VET");
  assert.strictEqual(inPool.foreignProfile.contractStatus, "FA");
  assert.strictEqual(inPool.foreignProfile.buyoutRate, 0);
  assert.strictEqual(inPool.foreignProfile.adaptTrait, "PROVEN");
  assert(inPool.foreignProfile.kboVeteranYears >= 1);

  // 중복 삽입 방지
  const dup = GM.Setup.registerKboVeteranToPool(ctx, fp);
  assert.strictEqual(dup.added, false, "이미 풀에 있는 선수는 중복 편입되지 않아야 함");
  assert.strictEqual(ctx.npbPool.filter((p) => p.id === fp.id).length, 1);

  // 37세 이상 노장 및 아시아쿼터는 재유입 제외
  const oldFp = team.getAllPlayers().find((p) => p.nationality !== "KOR" && !p.isAsianQuarter);
  if (oldFp) {
    oldFp.age = 38;
    GM.Setup.releaseForeignPlayer(ctx, "KIA", oldFp.id);
    assert(!ctx.npbPool.some((p) => p.id === oldFp.id), "37세 이상 방출 외국인은 KBO_VET 풀에 편입되지 않아야 함");
  }
});

check("T5 KBO 5종 차등 적응 곡선(lgAdaptMul) + 교체 시그널 + 국내 선수 공식 불변", () => {
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  const team = ctx.getTeam("KIA");

  // 국내 신인 선수: 기존 공식(50PA/30IP, 0.82/0.80) 100% 불변
  const korBatter = { nationality: "KOR", type: "batter", career: [], rec: { pa: 10 } };
  const korPitcher = { nationality: "KOR", type: "pitcher", career: [], rec: { ip: 10 } };
  assert.strictEqual(GM.lgAdaptMul(korBatter, "batter"), 0.82);
  assert.strictEqual(GM.lgAdaptMul(korPitcher, "pitcher"), 0.80);
  assert.strictEqual(GM.lgAdaptMul({ nationality: "KOR", type: "batter", career: [], rec: { pa: 50 } }, "batter"), 1);

  // 외국인 5종 적응 성향 검증
  const cases = [
    { trait: "PROVEN", bLow: 1.0, bHigh: 1.0, pLow: 1.0, pHigh: 1.0, bAt: 10, pAt: 5 },
    { trait: "FAST",   bLow: 0.90, bHigh: 1.0, pLow: 0.90, pHigh: 1.0, bAt: 25, pAt: 15 },
    { trait: "NORMAL", bLow: 0.84, bHigh: 1.0, pLow: 0.84, pHigh: 1.0, bAt: 50, pAt: 30 },
    { trait: "SLOW",   bLow: 0.78, bHigh: 1.0, pLow: 0.78, pHigh: 1.0, bAt: 90, pAt: 50 },
    { trait: "RISK",   bLow: 0.74, bHigh: 0.94, pLow: 0.74, pHigh: 0.94, bAt: 120, pAt: 65 }
  ];
  cases.forEach((c) => {
    const fbLow = { id: `fb_${c.trait}`, nationality: "USA", type: "batter", career: [], rec: { pa: Math.max(0, c.bAt - 1) }, foreignProfile: { adaptTrait: c.trait } };
    const fbHigh = { id: `fb_${c.trait}`, nationality: "USA", type: "batter", career: [], rec: { pa: c.bAt }, foreignProfile: { adaptTrait: c.trait } };
    const fpLow = { id: `fp_${c.trait}`, nationality: "USA", type: "pitcher", career: [], rec: { ip: Math.max(0, c.pAt - 1) }, foreignProfile: { adaptTrait: c.trait } };
    const fpHigh = { id: `fp_${c.trait}`, nationality: "USA", type: "pitcher", career: [], rec: { ip: c.pAt }, foreignProfile: { adaptTrait: c.trait } };
    assert.strictEqual(GM.lgAdaptMul(fbLow, "batter"), c.bLow, `${c.trait} 타자 적응 중 배율 불일치`);
    assert.strictEqual(GM.lgAdaptMul(fbHigh, "batter"), c.bHigh, `${c.trait} 타자 적응 후 배율 불일치`);
    assert.strictEqual(GM.lgAdaptMul(fpLow, "pitcher"), c.pLow, `${c.trait} 투수 적응 중 배율 불일치`);
    assert.strictEqual(GM.lgAdaptMul(fpHigh, "pitcher"), c.pHigh, `${c.trait} 투수 적응 후 배율 불일치`);
  });

  // getForeignAdaptationStatus 교체 시그널 검증
  const fp = team.getAllPlayers().find((p) => p.nationality !== "KOR" && !p.isAsianQuarter);
  assert(fp, "외국인 선수 누락");
  GM.Offseason.ensureForeignProfile(fp);
  fp.foreignProfile.adaptTrait = "RISK";
  fp.rec.pa = 55;
  fp.rec.ip = 35;
  fp.career = [];
  fp.getWar = () => -0.3;
  const st = GM.Offseason.getForeignAdaptationStatus(fp);
  assert.strictEqual(st.trait, "RISK");
  assert.strictEqual(st.replaceSignal, "URGENT", `적응 난항 + WAR 부진은 URGENT 시그널이어야 함 (실제 ${st.replaceSignal})`);
});

check("T6 구세이브 하위호환: foreignProfile·foreignNegotiations 미존재 컨텍스트 무예외 동작", () => {
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  delete ctx.foreignNegotiations;
  ctx.npbPool.forEach((p) => { delete p.foreignProfile; });
  ctx.kboTeams.forEach((t) => t.getAllPlayers().forEach((p) => { delete p.foreignProfile; }));

  const list = GM.Offseason.getRecommendedForeignCandidates(ctx, null, 10);
  assert.strictEqual(list.length, 10);
  const view = GM.Offseason.getForeignCandidateView(ctx, list[0].playerId);
  assert(view && view.leagueTier, "구세이브 후보 뷰 보강 실패");
  const neg = GM.Offseason.startForeignNegotiation(ctx, "KIA", list[0].playerId);
  assert.strictEqual(neg.ok, true);
  const fp = ctx.getTeam("KIA").getAllPlayers().find((p) => p.nationality !== "KOR" && !p.isAsianQuarter);
  const adapt = GM.Offseason.getForeignAdaptationStatus(fp);
  assert(adapt && adapt.trait, "구세이브 외국인 적응 상태 보강 실패");
  const mul = GM.lgAdaptMul(fp, fp.type);
  assert(mul >= 0.74 && mul <= 1.0, `구세이브 lgAdaptMul 범위 이탈: ${mul}`);
});

check("T7 오프시즌 방출 외국인은 같은 처리에서 동일 구단에 재영입되지 않고 종료 후 KBO_VET 풀에 편입된다", () => {
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  const team = ctx.getTeam("KIA");
  const fp = team.getAllPlayers().find((p) => p.nationality !== "KOR" && !p.isAsianQuarter && p.type === "pitcher");
  assert(fp, "KIA 외국인 투수 누락");
  // 압도적 OVR을 부여해 풀에 즉시 들어가면 무조건 1순위로 재영입되는 조건 구성
  fp.age = 29;
  fp.scoutError = { ovrMin: 95, ovrMax: 99 };
  fp.st = { ...fp.st, velo: 99, stuff: 99, ctrl: 99, stam: 95 };

  const res = GM.Offseason.processForeignPlayerContracts(ctx, {
    keepIds: [],
    releaseIds: [fp.id],
    signIds: []
  });
  const kiaRep = res.teamForeignReports.KIA;
  assert(kiaRep, "KIA 리포트 누락");
  const resignedSame = (kiaRep.newlySigned || []).some((x) => x.playerId === fp.id || x.id === fp.id);
  assert.strictEqual(resignedSame, false, "방출한 외국인이 같은 오프시즌 처리에서 동일 구단에 즉시 재영입되면 안 됨");
  assert(ctx.npbPool.some((p) => p.id === fp.id && p.foreignProfile && p.foreignProfile.leagueTier === "KBO_VET"), "오프시즌 처리 후 KBO_VET로 풀에 편입되어야 함");
});

check("T8 KBO_VET 재유입 시 이전 소속의 IL·1군 말소 상태가 초기화된다", () => {
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  const team = ctx.getTeam("KIA");
  const fp = team.getAllPlayers().find((p) => p.nationality !== "KOR" && !p.isAsianQuarter);
  assert(fp, "KIA 외국인 누락");
  fp.age = 30;
  fp.ilActive = true;
  fp.ilType = "IL30";
  fp.ilStartDate = "2025-06-01";
  fp.ilRequiredDays = 30;
  fp.registeredOutDate = "2025-06-01";

  GM.Setup.releaseForeignPlayer(ctx, "KIA", fp.id);
  const inPool = ctx.npbPool.find((p) => p.id === fp.id);
  assert(inPool, "KBO_VET 풀 편입 누락");
  assert.strictEqual(inPool.ilActive, false, "ilActive가 초기화되어야 함");
  assert.strictEqual(inPool.ilType, null, "ilType이 초기화되어야 함");
  assert.strictEqual(inPool.registeredOutDate, null, "registeredOutDate가 초기화되어야 함");
});

console.log(fails === 0 ? "ALL PASS" : `${fails} FAIL`);
process.exit(fails === 0 ? 0 : 1);
