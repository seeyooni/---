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

console.log(fails === 0 ? "ALL PASS" : `${fails} FAIL`);
process.exit(fails === 0 ? 0 : 1);
