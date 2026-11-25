// 스카우팅·드래프트 v2 — 정성 리포트 & 핵심 타겟 워크아웃 단위 테스트 (TDD)
import assert from "node:assert";
import { loadGM } from "./_lib.js";
const GM = loadGM();

let fails = 0;
const check = (name, fn) => {
  try { fn(); console.log(`PASS ${name}`); }
  catch (e) { fails += 1; console.log(`FAIL ${name}: ${String((e && e.message) || e).slice(0, 240)}`); }
};

check("T1 getProspectScoutProfile 3단계 공개·성장형·특성·잠재력범위·이견", () => {
  const ctx = { currentYear: 2025 };

  // 1) BASIC (progress < 50): 성장형·강약점·이견 비공개, 특성 잠금
  const pBasic = {
    id: "PROS_BASIC_1",
    type: "pitcher",
    ovr: 60,
    potential: 80,
    scoutProgress: 30,
    iron: true,
    lateBloom: true,
    st: { control: 45, stuff: 68, velo: 78, stamina: 60, movement: 62 },
    getTrueOvr: () => 60
  };
  const profBasic = GM.Draft.getProspectScoutProfile(pBasic, ctx);
  const profBasic2 = GM.Draft.getProspectScoutProfile(pBasic, ctx);
  assert.strictEqual(profBasic.stage, "BASIC");
  assert.strictEqual(profBasic.archetype, null);
  assert.strictEqual(profBasic.strength, null);
  assert.strictEqual(profBasic.weakness, null);
  assert.strictEqual(profBasic.traits.length, 0);
  assert.strictEqual(profBasic.traitsLocked, true);
  assert.strictEqual(profBasic.opinion, null);
  assert.strictEqual(profBasic.potentialRange.exact, false);
  assert.strictEqual(profBasic.potentialRange.low, profBasic2.potentialRange.low);
  assert.strictEqual(profBasic.potentialRange.high, profBasic2.potentialRange.high);
  assert.strictEqual(profBasic.potentialRange.high - profBasic.potentialRange.low, 20);

  // 2) MID (50 <= progress < 80): 성장형·강약점 공개, 특성 잠금, 이견 비공개
  const pMidPitcher = {
    id: "PROS_MID_P",
    type: "pitcher",
    ovr: 60,
    potential: 78, // headroom 18 >= 16 -> RAW_UPSIDE
    scoutProgress: 65,
    iron: true,
    st: { control: 48, stuff: 66, velo: 82, stamina: 58, movement: 61 },
    getTrueOvr: () => 60
  };
  const profMidP = GM.Draft.getProspectScoutProfile(pMidPitcher, ctx);
  assert.strictEqual(profMidP.stage, "MID");
  assert.strictEqual(profMidP.archetype.code, "RAW_UPSIDE");
  assert.strictEqual(profMidP.archetype.label, "원석 · 고천장");
  assert.strictEqual(profMidP.strength.key, "velo");
  assert.strictEqual(profMidP.strength.label, "구속");
  assert(profMidP.strength.text.includes("구속"));
  assert.strictEqual(profMidP.weakness.key, "control");
  assert.strictEqual(profMidP.weakness.label, "제구");
  assert(profMidP.weakness.text.includes("제구"));
  assert.strictEqual(profMidP.traits.length, 0);
  assert.strictEqual(profMidP.traitsLocked, true);
  assert.strictEqual(profMidP.opinion, null);
  assert.strictEqual(profMidP.potentialRange.exact, false);
  assert.strictEqual(profMidP.potentialRange.high - profMidP.potentialRange.low, 12);

  // 성장형 경계: PRO_READY (headroom <= 7), BALANCED (8..15) + 타자 강약점
  const pReady = {
    id: "PROS_READY",
    type: "batter",
    ovr: 68,
    potential: 75, // headroom 7 -> PRO_READY
    scoutProgress: 50,
    st: { contact: 76, power: 55, speed: 64, defense: 62, eye: 70 },
    getTrueOvr: () => 68
  };
  const profReady = GM.Draft.getProspectScoutProfile(pReady, ctx);
  assert.strictEqual(profReady.stage, "MID");
  assert.strictEqual(profReady.archetype.code, "PRO_READY");
  assert.strictEqual(profReady.archetype.label, "즉시전력형");
  assert.strictEqual(profReady.strength.key, "contact");
  assert.strictEqual(profReady.weakness.key, "power");

  const pBal = {
    id: "PROS_BAL",
    type: "batter",
    ovr: 65,
    potential: 75, // headroom 10 -> BALANCED
    scoutProgress: 80,
    st: { contact: 65, power: 74, speed: 60, defense: 58, eye: 68 },
    getTrueOvr: () => 65
  };
  const profBal = GM.Draft.getProspectScoutProfile(pBal, ctx);
  assert.strictEqual(profBal.stage, "DEEP");
  assert.strictEqual(profBal.archetype.code, "BALANCED");
  assert.strictEqual(profBal.archetype.label, "균형 성장형");
  assert.strictEqual(profBal.traitsLocked, false);
  assert.strictEqual(profBal.traits.length, 0);
  assert.strictEqual(profBal.opinion.split, false);
  assert.strictEqual(profBal.opinion.label, "스카우트팀 일치");
  assert(typeof profBal.opinion.bull === "string" && profBal.opinion.bull.length > 0);
  assert.strictEqual(profBal.opinion.bear, null);
  assert.strictEqual(profBal.potentialRange.exact, false);
  assert.strictEqual(profBal.potentialRange.high - profBal.potentialRange.low, 6);

  // 3) DEEP (progress >= 90 & workoutDone): 숨은 특성 공개 + 이견 충돌 + 정밀폭
  const pDeepSplit = {
    id: "PROS_DEEP_SPLIT",
    type: "pitcher",
    ovr: 58,
    potential: 80, // headroom 22 >= 18 -> split
    scoutProgress: 90,
    iron: true,
    lateBloom: true,
    st: { control: 49, stuff: 70, velo: 76, stamina: 65, movement: 60 },
    getTrueOvr: () => 58
  };
  const profDeep = GM.Draft.getProspectScoutProfile(pDeepSplit, ctx);
  assert.strictEqual(profDeep.stage, "DEEP");
  assert.strictEqual(profDeep.traitsLocked, false);
  assert.strictEqual(profDeep.traits.length, 2);
  assert.strictEqual(profDeep.traits[0].code, "IRON");
  assert.strictEqual(profDeep.traits[1].code, "LATE_BLOOM");
  assert.strictEqual(profDeep.opinion.split, true);
  assert.strictEqual(profDeep.opinion.label, "스카우트 의견 충돌");
  assert(typeof profDeep.opinion.bull === "string" && profDeep.opinion.bull.length > 0);
  assert(typeof profDeep.opinion.bear === "string" && profDeep.opinion.bear.length > 0);
  assert.strictEqual(profDeep.potentialRange.exact, true);
  assert.strictEqual(profDeep.potentialRange.low, 78);
  assert.strictEqual(profDeep.potentialRange.high, 82);

  // 워크아웃 완료 시 progress 낮아도 DEEP + half=1 + exact=true
  const pWorkout = {
    id: "PROS_WO",
    type: "batter",
    ovr: 62,
    potential: 76,
    scoutProgress: 20,
    workoutDoneYear: 2025,
    st: { contact: 65, power: 72, speed: 60, defense: 58, eye: 64 },
    getTrueOvr: () => 62
  };
  const profWo = GM.Draft.getProspectScoutProfile(pWorkout, ctx);
  assert.strictEqual(profWo.stage, "DEEP");
  assert.strictEqual(profWo.potentialRange.exact, true);
  assert.strictEqual(profWo.potentialRange.low, 75);
  assert.strictEqual(profWo.potentialRange.high, 77);
  // 연도가 다르면 올해 워크아웃으로 취급하지 않음
  const profWoOldYear = GM.Draft.getProspectScoutProfile(pWorkout, { currentYear: 2026 });
  assert.strictEqual(profWoOldYear.stage, "BASIC");
});

check("T2 runProspectWorkout 정밀화·연 5회 한도·중복 방지·연도 리셋", () => {
  assert.strictEqual(GM.Draft.WORKOUT_LIMIT_PER_YEAR, 5);

  const c = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  c.currentYear = 2025;
  c.currentDate = "2025-07-10";
  delete c.draftWorkouts;

  // 구세이브/미초기화 상태 읽기 — mutate 금지
  const st0 = GM.Draft.getWorkoutStatus(c);
  assert.strictEqual(st0.year, 2025);
  assert.strictEqual(st0.used, 0);
  assert.strictEqual(st0.limit, 5);
  assert.strictEqual(st0.remaining, 5);
  assert.strictEqual(st0.playerIds.length, 0);
  assert.strictEqual(c.draftWorkouts, undefined);

  // 존재하지 않는 선수 및 비자격 선수 차단
  const resMissing = GM.Draft.runProspectWorkout(c, "NO_SUCH_ID");
  assert.strictEqual(resMissing.ok, false);
  const ineligible = c.draftPool.find((p) => !GM.Draft.isProspectDraftEligible(p));
  if (ineligible) {
    const resInel = GM.Draft.runProspectWorkout(c, ineligible.id);
    assert.strictEqual(resInel.ok, false);
  }
  assert.strictEqual(GM.Draft.getWorkoutStatus(c).used, 0);

  // 자격 유망주 6명 확보
  const eligibles = c.draftPool.filter((p) => GM.Draft.isProspectDraftEligible(p));
  assert(eligibles.length >= 6, `자격 유망주 부족: ${eligibles.length}`);

  const p0 = eligibles[0];
  p0.scoutProgress = 25;
  p0.needsRecheck = true;
  const beforeOvr = p0.getTrueOvr();
  const beforePot = p0.potential;

  const r1 = GM.Draft.runProspectWorkout(c, p0.id);
  assert.strictEqual(r1.ok, true, r1.reason);
  assert.strictEqual(r1.remaining, 4);
  assert.strictEqual(p0.workoutDoneYear, 2025);
  assert(p0.scoutProgress >= 92, `scoutProgress=${p0.scoutProgress}`);
  assert.strictEqual(p0.needsRecheck, undefined);
  assert.strictEqual(p0.scoutedAt, "2025-07-10");
  assert.strictEqual(p0.scoutError.isExact, true);
  assert.strictEqual(p0.scoutError.scoutProgress, p0.scoutProgress);
  assert.strictEqual(r1.profile.stage, "DEEP");
  assert.strictEqual(r1.profile.potentialRange.exact, true);
  assert.strictEqual(r1.profile.traitsLocked, false);
  // 능력치·잠재력 무변경 확인
  assert.strictEqual(p0.getTrueOvr(), beforeOvr);
  assert.strictEqual(p0.potential, beforePot);

  // 같은 선수 중복 워크아웃 차단 (횟수 미차감)
  const rDup = GM.Draft.runProspectWorkout(c, p0.id);
  assert.strictEqual(rDup.ok, false);
  assert(/이미 올해 워크아웃/.test(rDup.reason), rDup.reason);
  assert.strictEqual(GM.Draft.getWorkoutStatus(c).remaining, 4);

  // 나머지 4명 채워 한도(5명) 도달
  for (let i = 1; i < 5; i++) {
    const r = GM.Draft.runProspectWorkout(c, eligibles[i].id);
    assert.strictEqual(r.ok, true, r.reason);
    assert.strictEqual(r.remaining, 4 - i);
  }
  assert.strictEqual(GM.Draft.getWorkoutStatus(c).used, 5);
  assert.strictEqual(GM.Draft.getWorkoutStatus(c).remaining, 0);

  // 6번째 시도 차단
  const rOver = GM.Draft.runProspectWorkout(c, eligibles[5].id);
  assert.strictEqual(rOver.ok, false);
  assert(/한도\(5명\)/.test(rOver.reason), rOver.reason);

  // 연도 변경 시 자동 리셋
  c.currentYear = 2026;
  c.currentDate = "2026-04-01";
  const stNext = GM.Draft.getWorkoutStatus(c);
  assert.strictEqual(stNext.year, 2026);
  assert.strictEqual(stNext.used, 0);
  assert.strictEqual(stNext.remaining, 5);
  // 읽기 함수는 기존 연도 데이터를 mutate 하지 않음
  assert.strictEqual(c.draftWorkouts.year, 2025);

  const rNext = GM.Draft.runProspectWorkout(c, eligibles[5].id);
  assert.strictEqual(rNext.ok, true, rNext.reason);
  assert.strictEqual(rNext.remaining, 4);
  assert.strictEqual(c.draftWorkouts.year, 2026);
  assert.strictEqual(eligibles[5].workoutDoneYear, 2026);
});

check("T3 드래프트 보드 추가/제거/비자격 차단/이동/20명 상한/풀 제거 자동 제외", () => {
  assert.strictEqual(GM.Draft.DRAFT_BOARD_MAX, 20);

  const c = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  delete c.draftBoard;

  // 구세이브/미초기화 상태 읽기 — mutate 금지
  const initBoard = GM.Draft.getDraftBoard(c);
  assert.strictEqual(initBoard.length, 0);
  assert.strictEqual(c.draftBoard, undefined);

  // 컨텍스트 누락·미존재·비자격 차단
  assert.strictEqual(GM.Draft.toggleDraftBoard(null, "X").ok, false);
  assert.strictEqual(GM.Draft.toggleDraftBoard(c, "NO_SUCH_ID").ok, false);
  const ineligible = c.draftPool.find((p) => !GM.Draft.isProspectDraftEligible(p));
  if (ineligible) {
    const rInel = GM.Draft.toggleDraftBoard(c, ineligible.id);
    assert.strictEqual(rInel.ok, false);
  }
  assert.strictEqual(GM.Draft.getDraftBoard(c).length, 0);

  // 자격 유망주 21명 확보
  const eligibles = c.draftPool.filter((p) => GM.Draft.isProspectDraftEligible(p));
  assert(eligibles.length >= 21, `자격 유망주 부족: ${eligibles.length}`);

  // 추가 3명
  const rA = GM.Draft.toggleDraftBoard(c, eligibles[0].id);
  const rB = GM.Draft.toggleDraftBoard(c, eligibles[1].id);
  const rC = GM.Draft.toggleDraftBoard(c, eligibles[2].id);
  assert.strictEqual(rA.ok, true);
  assert.strictEqual(rA.added, true);
  assert.strictEqual(rB.ok, true);
  assert.strictEqual(rC.ok, true);
  assert.strictEqual(rC.boardIds.length, 3);
  assert.strictEqual(rC.boardIds[0], eligibles[0].id);
  assert.strictEqual(rC.boardIds[1], eligibles[1].id);
  assert.strictEqual(rC.boardIds[2], eligibles[2].id);

  // 중복 ID가 원본에 있어도 getDraftBoard는 중복 제거 및 무변이
  c.draftBoard.push(eligibles[0].id);
  const deduped = GM.Draft.getDraftBoard(c);
  assert.strictEqual(deduped.length, 3);
  assert.strictEqual(c.draftBoard.length, 4);
  c.draftBoard.pop();

  // 순서 이동 (위로/아래로/경계/없는 ID)
  assert.strictEqual(GM.Draft.moveDraftBoard(null, eligibles[0].id, -1).ok, false);
  assert.strictEqual(GM.Draft.moveDraftBoard(c, "NO_SUCH_ID", -1).ok, false);
  const mvUp = GM.Draft.moveDraftBoard(c, eligibles[2].id, -1);
  assert.strictEqual(mvUp.ok, true);
  assert.strictEqual(mvUp.boardIds[0], eligibles[0].id);
  assert.strictEqual(mvUp.boardIds[1], eligibles[2].id);
  assert.strictEqual(mvUp.boardIds[2], eligibles[1].id);
  const mvTopClamp = GM.Draft.moveDraftBoard(c, eligibles[0].id, -1);
  assert.strictEqual(mvTopClamp.ok, true);
  assert.strictEqual(mvTopClamp.boardIds[0], eligibles[0].id);
  const mvDown = GM.Draft.moveDraftBoard(c, eligibles[0].id, 1);
  assert.strictEqual(mvDown.ok, true);
  assert.strictEqual(mvDown.boardIds[0], eligibles[2].id);
  assert.strictEqual(mvDown.boardIds[1], eligibles[0].id);

  // 토글 제거
  const rRem = GM.Draft.toggleDraftBoard(c, eligibles[2].id);
  assert.strictEqual(rRem.ok, true);
  assert.strictEqual(rRem.added, false);
  assert.strictEqual(rRem.boardIds.length, 2);
  assert.strictEqual(rRem.boardIds[0], eligibles[0].id);
  assert.strictEqual(rRem.boardIds[1], eligibles[1].id);

  // 풀에서 타구단이 지명해 제거된 선수는 getDraftBoard에서 자동 제외 + 다음 추가 시 죽은 ID 정리
  const removedId = eligibles[0].id;
  c.draftPool = c.draftPool.filter((p) => p.id !== removedId);
  const afterPoolRem = GM.Draft.getDraftBoard(c);
  assert.strictEqual(afterPoolRem.length, 1);
  assert.strictEqual(afterPoolRem[0].id, eligibles[1].id);
  assert.strictEqual(c.draftBoard.length, 2); // getDraftBoard는 mutate 금지

  const rAfterDead = GM.Draft.toggleDraftBoard(c, eligibles[3].id);
  assert.strictEqual(rAfterDead.ok, true);
  assert.strictEqual(rAfterDead.added, true);
  assert.strictEqual(rAfterDead.boardIds.length, 2); // 죽은 removedId 정리됨
  assert.strictEqual(rAfterDead.boardIds[0], eligibles[1].id);
  assert.strictEqual(rAfterDead.boardIds[1], eligibles[3].id);

  // 20명 상한 검증 (현재 2명: eligibles[1], eligibles[3])
  const remainingPool = c.draftPool.filter((p) => GM.Draft.isProspectDraftEligible(p) && p.id !== eligibles[1].id && p.id !== eligibles[3].id);
  assert(remainingPool.length >= 19, `상한 테스트용 유망주 부족: ${remainingPool.length}`);
  for (let i = 0; i < 18; i++) {
    const rFill = GM.Draft.toggleDraftBoard(c, remainingPool[i].id);
    assert.strictEqual(rFill.ok, true, rFill.reason);
  }
  assert.strictEqual(GM.Draft.getDraftBoard(c).length, 20);
  const rCap = GM.Draft.toggleDraftBoard(c, remainingPool[18].id);
  assert.strictEqual(rCap.ok, false);
  assert(/최대 20명/.test(rCap.reason), rCap.reason);
  assert.strictEqual(GM.Draft.getDraftBoard(c).length, 20);
});

check("T4 4R 위임 preferBoard true/false 분기 및 AI 구단 무영향", () => {
  const makeRng = (seed) => {
    let s = seed;
    return () => {
      s = (s * 1103515245 + 12345) % 2147483648;
      return s / 2147483648;
    };
  };

  // 구세이브 기본값 및 setDraftPolicy preferBoard 보존 확인
  const cPol = { draftPolicy: undefined };
  assert.strictEqual(GM.Draft.getDraftPolicy(cPol).preferBoard, true);
  GM.Draft.setDraftPolicy(cPol, { focus: "UPSIDE", origin: "HS", positions: ["SP"], preferBoard: false });
  assert.strictEqual(GM.Draft.getDraftPolicy(cPol).preferBoard, false);
  assert.strictEqual(GM.Draft.getDraftPolicy(cPol).focus, "UPSIDE");
  GM.Draft.setDraftPolicy(cPol, { focus: "READY" });
  assert.strictEqual(GM.Draft.getDraftPolicy(cPol).preferBoard, true);

  // 동일 초기 상태 복제 헬퍼 (유저 구단 KIA를 마지막 10순위로 배치해 앞선 9개 AI 픽 비교 가능)
  const cloneObj = (obj) => Object.assign(Object.create(Object.getPrototypeOf(obj)), obj);
  const baseSrc = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  baseSrc.draftPool.forEach((p) => { if (!Number.isFinite(p.potScoutBias)) p.potScoutBias = 0; });
  const cloneCtx = () => {
    const teams = baseSrc.kboTeams.map((t) => {
      const nt = cloneObj(t);
      nt.roster1G = t.roster1G.slice();
      nt.roster2G = t.roster2G.slice();
      nt.rosterDev = t.rosterDev.slice();
      return nt;
    });
    const byId = new Map(teams.map((t) => [t.id, t]));
    const nc = cloneObj(baseSrc);
    nc.kboTeams = teams;
    nc.getTeam = (id) => byId.get(id) || null;
    nc.draftPool = baseSrc.draftPool.map((p) => {
      const np = cloneObj(p);
      if (p.scoutError) np.scoutError = { ...p.scoutError };
      return np;
    });
    nc.draftBoard = [];
    nc.draftPolicy = undefined;
    nc.draftState = null;
    const order = teams.map((t) => t.id).filter((id) => id !== "KIA");
    order.push("KIA");
    GM.Draft.initDraftSession(nc, { draftOrder: order });
    nc.draftState.completedRounds = [1, 2, 3];
    return nc;
  };

  // 1) 기준 라운드(보드 없음) 먼저 실행해 AI 9개 픽 및 스카우트 기본 추천 확정 → 잔여 풀에서 타겟 선정 (비결정성 제거)
  const cBase = cloneCtx();
  const resBase = GM.Draft.runDraftRound(cBase, 4, null, { rng: makeRng(1234) });
  assert(resBase.userPick && !resBase.userPick.passed, "resBase.userPick missing");
  const leftoverEligible = cBase.draftPool.find((p) => GM.Draft.isProspectDraftEligible(p));
  assert(leftoverEligible, "4R 이후 잔여 자격 유망주 필요");
  const targetId = leftoverEligible.id;

  // 2) preferBoard: true + 보드에 targetId 등록 → USER_BOARD_DELEGATED + AI 픽 무영향
  const cBoard = cloneCtx();
  assert.strictEqual(GM.Draft.toggleDraftBoard(cBoard, targetId).ok, true);
  GM.Draft.setDraftPolicy(cBoard, { focus: "BALANCED", origin: "ANY", positions: [], preferBoard: true });

  const resBoard = GM.Draft.runDraftRound(cBoard, 4, null, { rng: makeRng(1234) });

  assert(resBoard.userPick && !resBoard.userPick.passed, "resBoard.userPick missing");
  assert.strictEqual(resBoard.userPick.playerId, targetId, "board #1 should be drafted");
  assert.strictEqual(resBoard.userPick.selectionMethod, "USER_BOARD_DELEGATED", "method should be USER_BOARD_DELEGATED");

  // AI 9개 구단의 픽은 유저 보드 유무와 완전히 동일해야 한다
  const aiPicksBoard = resBoard.picks.filter((p) => p.teamId !== "KIA");
  const aiPicksBase = resBase.picks.filter((p) => p.teamId !== "KIA");
  assert.strictEqual(aiPicksBoard.length, 9, "aiPicksBoard length");
  for (let i = 0; i < 9; i++) {
    assert.strictEqual(aiPicksBoard[i].teamId, aiPicksBase[i].teamId, `ai team ${i}`);
    assert.strictEqual(aiPicksBoard[i].playerId, aiPicksBase[i].playerId, `ai player ${i}`);
    assert.strictEqual(aiPicksBoard[i].selectionMethod, "AI", `ai method ${i}`);
  }

  // 3) preferBoard: false → 보드에 등록되어 있어도 SCOUT_DELEGATED로 추천 지명
  const cOff = cloneCtx();
  assert.strictEqual(GM.Draft.toggleDraftBoard(cOff, targetId).ok, true);
  GM.Draft.setDraftPolicy(cOff, { focus: "BALANCED", origin: "ANY", positions: [], preferBoard: false });
  const resOff = GM.Draft.runDraftRound(cOff, 4, null, { rng: makeRng(1234) });
  assert(resOff.userPick && !resOff.userPick.passed, "resOff.userPick missing");
  assert.strictEqual(resOff.userPick.selectionMethod, "SCOUT_DELEGATED", "method should be SCOUT_DELEGATED");
  assert.notStrictEqual(resOff.userPick.playerId, targetId, "should not pick board target when preferBoard=false");
  assert.strictEqual(resOff.userPick.playerId, resBase.userPick.playerId, "preferBoard=false should match base scout pick");
});

check("T5 estimatePickAvailability 5가지 상태 + getDraftValueTag STEAL/FAIR/REACH/null", () => {
  const c = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  c.currentYear = 2025;
  c.tradedPicks = [];
  const otherIds = c.kboTeams.map((t) => t.id).filter((id) => id !== "KIA");
  const teamA = otherIds[0];
  const teamB = otherIds[1];
  const eligibles = c.draftPool.filter((p) => GM.Draft.isProspectDraftEligible(p));
  assert(eligibles.length >= 20, `자격 유망주 부족: ${eligibles.length}`);

  // 1) ON_CLOCK: 1순위 배치 및 pending.index 일치
  const orderFirst = ["KIA", ...otherIds];
  GM.Draft.initDraftSession(c, { draftOrder: orderFirst });
  const rOn1 = GM.Draft.estimatePickAvailability(c, eligibles[0].id, 1);
  assert.strictEqual(rOn1.status, "ON_CLOCK");
  assert.strictEqual(rOn1.label, "지금 지명 가능");
  assert.strictEqual(rOn1.picksBeforeUser, 0);
  assert.strictEqual(rOn1.threats.length, 0);

  const orderThird = [teamA, teamB, "KIA", ...otherIds.slice(2)];
  GM.Draft.initDraftSession(c, { draftOrder: orderThird });
  c.draftState.pending = { round: 1, index: 2, picks: [] };
  const rOn2 = GM.Draft.estimatePickAvailability(c, eligibles[0].id, 1);
  assert.strictEqual(rOn2.status, "ON_CLOCK");
  assert.strictEqual(rOn2.picksBeforeUser, 0);

  // 2) NO_PICK: pending.index가 유저 순번을 이미 지난 경우 + 지명권 트레이드로 상실한 경우
  c.draftState.pending = { round: 1, index: 3, picks: [] };
  const rNo1 = GM.Draft.estimatePickAvailability(c, eligibles[0].id, 1);
  assert.strictEqual(rNo1.status, "NO_PICK");
  assert.strictEqual(rNo1.label, "이번 라운드 지명권 없음");
  assert.strictEqual(rNo1.picksBeforeUser, 0);
  assert.strictEqual(rNo1.threats.length, 0);

  c.draftState.pending = null;
  c.tradedPicks = [{ year: 2025, round: 1, originalTeamId: "KIA", currentOwnerTeamId: teamA }];
  const rNo2 = GM.Draft.estimatePickAvailability(c, eligibles[0].id, 1);
  assert.strictEqual(rNo2.status, "NO_PICK");

  // 트레이드 양수로 1순위 확보 시 ON_CLOCK 반영 확인
  c.tradedPicks = [{ year: 2025, round: 1, originalTeamId: teamA, currentOwnerTeamId: "KIA" }];
  const rTradedOn = GM.Draft.estimatePickAvailability(c, eligibles[0].id, 1);
  assert.strictEqual(rTradedOn.status, "ON_CLOCK");
  c.tradedPicks = [];

  // 3) LIKELY_GONE / CONTESTED / SAFE (앞 순번 1팀: teamA, 유저: index 1)
  const orderSecond = [teamA, "KIA", ...otherIds.slice(1)];
  GM.Draft.initDraftSession(c, { draftOrder: orderSecond });
  const recsA = GM.Draft.getRecommendedPicks(c, teamA, 5, 1);
  assert(recsA.length >= 3, "teamA 추천 유망주 부족");
  const shortA = GM.Draft.getTeamShortName(c, teamA);

  // LIKELY_GONE (rank 0)
  const rGone = GM.Draft.estimatePickAvailability(c, recsA[0].playerId, 1);
  assert.strictEqual(rGone.status, "LIKELY_GONE");
  assert.strictEqual(rGone.label, "소진 유력");
  assert.strictEqual(rGone.picksBeforeUser, 1);
  assert.strictEqual(rGone.threats.length, 1);
  assert.strictEqual(rGone.threats[0], shortA);

  // CONTESTED (rank 2)
  const rCont = GM.Draft.estimatePickAvailability(c, recsA[2].playerId, 1);
  assert.strictEqual(rCont.status, "CONTESTED");
  assert.strictEqual(rCont.label, "경합 주의");
  assert.strictEqual(rCont.picksBeforeUser, 1);
  assert.strictEqual(rCont.threats.length, 1);
  assert.strictEqual(rCont.threats[0], shortA);

  // SAFE (rank > 2)
  const top3Ids = new Set(recsA.slice(0, 3).map((r) => r.playerId));
  const safeCand = eligibles.find((p) => !top3Ids.has(p.id));
  assert(safeCand, "SAFE 후보 유망주 필요");
  const rSafe = GM.Draft.estimatePickAvailability(c, safeCand.id, 1);
  assert.strictEqual(rSafe.status, "SAFE");
  assert.strictEqual(rSafe.label, "잔류 유력");
  assert.strictEqual(rSafe.picksBeforeUser, 1);
  assert.strictEqual(rSafe.threats.length, 0);

  // round1Order(CBT 페널티) 반영 확인: round1Order에서만 KIA가 1순위, draftOrder에서는 3순위
  c.draftState.round1Order = ["KIA", ...otherIds];
  c.draftState.draftOrder = [teamA, teamB, "KIA", ...otherIds.slice(2)];
  assert.strictEqual(GM.Draft.estimatePickAvailability(c, safeCand.id, 1).status, "ON_CLOCK");
  assert.strictEqual(GM.Draft.estimatePickAvailability(c, safeCand.id, 2).picksBeforeUser, 2);

  // 4) getDraftValueTag: STEAL / FAIR / REACH / null
  const steal = GM.Draft.getDraftValueTag({ draftProjection: { rank: 4 } }, 10);
  assert.strictEqual(steal.code, "STEAL");
  assert.strictEqual(steal.label, "스틸");
  assert.strictEqual(steal.diff, 6);

  const fairHi = GM.Draft.getDraftValueTag({ draftProjection: { rank: 5 } }, 10);
  assert.strictEqual(fairHi.code, "FAIR");
  assert.strictEqual(fairHi.label, "적정");
  assert.strictEqual(fairHi.diff, 5);

  const fairLo = GM.Draft.getDraftValueTag({ draftProjection: { rank: 17 } }, 10);
  assert.strictEqual(fairLo.code, "FAIR");
  assert.strictEqual(fairLo.diff, -7);

  const reach = GM.Draft.getDraftValueTag({ draftProjection: { rank: 18 } }, 10);
  assert.strictEqual(reach.code, "REACH");
  assert.strictEqual(reach.label, "리치");
  assert.strictEqual(reach.diff, -8);

  assert.strictEqual(GM.Draft.getDraftValueTag(null, 10), null);
  assert.strictEqual(GM.Draft.getDraftValueTag({}, 10), null);
  assert.strictEqual(GM.Draft.getDraftValueTag({ draftProjection: { rank: 5 } }, 0), null);
  assert.strictEqual(GM.Draft.getDraftValueTag({ draftProjection: { rank: 5 } }, null), null);
});

check("T6 구세이브 하위호환: 신규 필드 전부 누락 시 모든 v2 API 예외 없이 기본값 반환", () => {
  const c = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  delete c.draftBoard;
  delete c.draftWorkouts;
  delete c.draftPolicy;
  delete c.draftState;

  const p = c.draftPool.find((x) => GM.Draft.isProspectDraftEligible(x));
  assert(p, "자격 유망주 필요");
  delete p.workoutDoneYear;
  delete p.draftProjection;

  const prof = GM.Draft.getProspectScoutProfile(p, c);
  assert(prof && typeof prof.stage === "string", "profile stage");
  assert.strictEqual(prof.workoutDone, false);

  const wo = GM.Draft.getWorkoutStatus(c);
  assert.strictEqual(wo.used, 0);
  assert.strictEqual(wo.remaining, 5);
  assert.strictEqual(wo.playerIds.length, 0);

  const board = GM.Draft.getDraftBoard(c);
  assert.strictEqual(board.length, 0);

  const mv = GM.Draft.moveDraftBoard(c, p.id, -1);
  assert.strictEqual(mv.ok, false);
  assert.strictEqual(mv.boardIds.length, 0);

  const pol = GM.Draft.getDraftPolicy(c);
  assert.strictEqual(pol.focus, "BALANCED");
  assert.strictEqual(pol.origin, "ANY");
  assert.strictEqual(pol.positions.length, 0);
  assert.strictEqual(pol.preferBoard, true);

  const avail = GM.Draft.estimatePickAvailability(c, p.id, 1);
  assert(["NO_PICK", "ON_CLOCK", "LIKELY_GONE", "CONTESTED", "SAFE"].includes(avail.status), `avail.status=${avail.status}`);
  assert(typeof avail.label === "string" && avail.label.length > 0);
  assert(Array.isArray(Array.from(avail.threats)));

  assert.strictEqual(GM.Draft.getDraftValueTag(p, 1), null);

  // 읽기 전용 API들이 구세이브 context를 변이하지 않았는지 확인
  assert.strictEqual(c.draftBoard, undefined);
  assert.strictEqual(c.draftWorkouts, undefined);
  assert.strictEqual(c.draftPolicy, undefined);
  assert.strictEqual(c.draftState, undefined);
});

console.log(fails === 0 ? "ALL PASS" : `${fails} FAIL`);
process.exit(fails === 0 ? 0 : 1);
