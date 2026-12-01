import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadPress() {
  const sandbox = { console };
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;
  sandbox.KBO_GM = {};
  vm.createContext(sandbox);
  const code = fs.readFileSync(path.join(__dirname, "..", "src", "gm-frontoffice.js"), "utf8");
  vm.runInContext(code, sandbox, { filename: "src/gm-frontoffice.js" });
  return sandbox.KBO_GM.Press;
}

function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

function makeTeam(overrides = {}) {
  return {
    id: "KIA",
    name: "KIA 타이거즈",
    fanRatio: 50,
    ownerTrust: 50,
    realisticGMState: { mediaSentiment: 50 },
    roster1G: [
      { id: "P1", name: "김단장", morale: 50 },
      { id: "P2", name: "박선수", morale: 60 }
    ],
    ...overrides
  };
}

function makeContext(overrides = {}) {
  return {
    currentYear: 2026,
    currentWeek: 7,
    currentDate: "2026-05-10",
    userTeamId: "KIA",
    ...overrides
  };
}

function pressContext(team, overrides = {}) {
  return makeContext({ ...overrides, getUserTeam: () => team });
}

let failures = 0;
function check(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    failures += 1;
    console.error(`FAIL ${name} — ${error.message}`);
  }
}

check("T1 구세이브·부분 상태를 보존하며 누락된 기본값만 채운다", () => {
  const Press = loadPress();
  assert(Press, "KBO_GM.Press 네임스페이스가 필요합니다");

  const fresh = makeTeam();
  const state = Press.ensurePressState(fresh);
  assert.strictEqual(state, fresh.pressState);
  assert.deepStrictEqual(
    plain({
      version: state.version,
      lastEventDate: state.lastEventDate,
      pendingBriefing: state.pendingBriefing,
      queue: state.queue,
      cooldowns: state.cooldowns,
      promises: state.promises,
      history: state.history,
      mediaDayDone: state.mediaDayDone,
      prDelegate: state.prDelegate
    }),
    {
      version: 1,
      lastEventDate: null,
      pendingBriefing: null,
      queue: [],
      cooldowns: {},
      promises: [],
      history: [],
      mediaDayDone: {},
      prDelegate: { enabled: false, style: "BALANCED" }
    }
  );

  const queue = [{ id: "queued" }];
  const history = [{ tone: "VISION" }];
  const pendingBriefing = { id: "saved", responses: { Q1: { tone: "PROTECT" } } };
  const partial = makeTeam({
    pressState: {
      version: 3,
      lastEventDate: "2026-04-01",
      pendingBriefing,
      queue,
      promises: [{ id: "promise" }],
      history,
      mediaDayDone: { "2026:OPENING": true },
      prDelegate: { enabled: true }
    }
  });
  const restored = Press.ensurePressState(partial);
  assert.strictEqual(restored.version, 3);
  assert.strictEqual(restored.lastEventDate, "2026-04-01");
  assert.strictEqual(restored.pendingBriefing, pendingBriefing);
  assert.strictEqual(restored.queue, queue);
  assert.strictEqual(restored.history, history);
  assert.deepStrictEqual(plain(restored.cooldowns), {});
  assert.deepStrictEqual(plain(restored.prDelegate), { enabled: true, style: "BALANCED" });
  assert.strictEqual(partial.pressState.prDelegate.enabled, true);
});

check("T2 열 가지 트리거가 상황별 2~3개 질문과 3~4개 톤 선택지를 만든다", () => {
  const Press = loadPress();
  const expectedQuestions = {
    OPENING: 3,
    MIDSEASON: 3,
    DEADLINE: 2,
    POSTSEASON: 3,
    BIG_SIGNING: 2,
    WIN_STREAK: 2,
    LOSE_STREAK: 2,
    STAR_INJURY: 2,
    MANAGER_CONFLICT: 2,
    PROMISE_DEADLINE: 2
  };
  assert.deepStrictEqual(Object.keys(Press.TONES).sort(), ["CONFIDENT", "PRINCIPLE", "PROTECT", "VISION"]);
  Object.values(Press.TONES).forEach((tone) => {
    assert(/[가-힣]/.test(tone.label));
    assert(/[가-힣]/.test(tone.description));
  });

  Object.entries(expectedQuestions).forEach(([trigger, questionCount]) => {
    const briefing = Press.buildBriefing(makeContext(), makeTeam(), trigger);
    assert(briefing && briefing.id, `${trigger}: 브리핑 ID 필요`);
    assert.strictEqual(briefing.trigger, trigger);
    assert(/[가-힣]/.test(briefing.title));
    assert.strictEqual(briefing.questions.length, questionCount, `${trigger}: 질문 수`);
    briefing.questions.forEach((question) => {
      assert(question.id && question.reporter && question.outlet && question.text);
      assert(question.options.length >= 3 && question.options.length <= 4);
      assert.strictEqual(new Set(question.options.map((option) => option.tone)).size, question.options.length);
      question.options.forEach((option) => {
        assert(Press.TONES[option.tone]);
        assert(/[가-힣]/.test(option.text));
        assert.deepStrictEqual(Object.keys(option.effects).sort(), ["fan", "media", "morale", "trust"]);
        Object.values(option.effects).forEach((value) => assert(Number.isFinite(value)));
      });
    });
  });
});

check("T3 브리핑 생성은 결정적이며 기존 4대 지표를 변경하지 않는다", () => {
  const Press = loadPress();
  const team = makeTeam();
  const context = makeContext();
  const before = JSON.stringify(team);
  const first = Press.buildBriefing(context, team, "LOSE_STREAK");
  const second = Press.buildBriefing(context, team, "LOSE_STREAK");
  assert.deepStrictEqual(second, first);
  assert.strictEqual(JSON.stringify(team), before);

  const variants = ["2026-05-11", "2026-05-12", "2026-05-13", "2026-05-14", "2026-05-15"]
    .map((currentDate) => Press.buildBriefing(makeContext({ currentDate }), team, "STAR_INJURY"));
  assert(new Set(variants.map((briefing) => briefing.questions[0].outlet)).size > 1, "매체 선택이 시드로 변해야 함");
  assert(new Set(variants.map((briefing) => briefing.questions[0].aggression)).size > 1, "질문 공격성이 시드로 변해야 함");
});

check("T4 응답은 팬심·여론·구단주 신임·1군 사기를 0~100으로 제한한다", () => {
  const Press = loadPress();
  const team = makeTeam({
    fanRatio: 95,
    ownerTrust: 95,
    realisticGMState: { mediaSentiment: 5 },
    roster1G: [{ id: "P1", morale: 10 }, { id: "P2", morale: 5 }]
  });
  const briefing = {
    id: "clamp",
    trigger: "OPENING",
    title: "경계값 점검",
    questions: [{
      id: "clamp-q1",
      reporter: "김기자",
      outlet: "연합뉴스",
      text: "질문",
      options: [{ tone: "CONFIDENT", text: "답변", effects: { fan: 20, media: -20, trust: 20, morale: -20 } }]
    }]
  };
  Press.ensurePressState(team).pendingBriefing = briefing;
  const result = Press.answerQuestion(makeContext(), team, "clamp", "clamp-q1", "CONFIDENT");
  assert.strictEqual(result.ok, true);
  assert.deepStrictEqual(plain(Press.getMetrics(team)), { fan: 100, media: 0, trust: 100, morale: 0 });
  assert.deepStrictEqual(plain(result.deltas), { fan: 5, media: -5, trust: 5, morale: -7.5 });
  team.roster1G.forEach((player) => assert.strictEqual(player.moraleReason, "단장 기자회견 발언"));
});

check("T5 연패의 자신감 답변은 팬심은 키우고 선수단 사기는 낮춘다", () => {
  const Press = loadPress();
  const team = makeTeam();
  const briefing = Press.buildBriefing(makeContext(), team, "LOSE_STREAK");
  Press.ensurePressState(team).pendingBriefing = briefing;
  const option = briefing.questions[0].options.find((item) => item.tone === "CONFIDENT");
  const result = Press.answerQuestion(makeContext(), team, briefing.id, briefing.questions[0].id, "CONFIDENT");
  assert.strictEqual(result.ok, true);
  assert(result.deltas.fan > option.effects.fan, "연패 중 자신감에는 팬심 가중치가 필요함");
  assert(result.deltas.morale < 0, "연패 중 자신감에는 사기 감점이 필요함");
});

check("T6 핵심 선수 부상 때 선수 보호 답변은 여론과 사기를 추가 회복한다", () => {
  const Press = loadPress();
  const team = makeTeam();
  const briefing = Press.buildBriefing(makeContext(), team, "STAR_INJURY");
  Press.ensurePressState(team).pendingBriefing = briefing;
  const option = briefing.questions[0].options.find((item) => item.tone === "PROTECT");
  const result = Press.answerQuestion(makeContext(), team, briefing.id, briefing.questions[0].id, "PROTECT");
  assert.strictEqual(result.ok, true);
  assert(result.deltas.media > option.effects.media);
  assert(result.deltas.morale > option.effects.morale);
});

check("T7 같은 톤을 세 번 선택하면 네 번째부터 효과가 50%로 감소한다", () => {
  const Press = loadPress();
  const team = makeTeam();
  Press.ensurePressState(team);
  const results = [];
  for (let index = 0; index < 4; index += 1) {
    const context = makeContext({ currentDate: `2026-05-1${index}` });
    const briefing = Press.buildBriefing(context, team, "OPENING");
    team.pressState.pendingBriefing = briefing;
    const result = Press.answerQuestion(context, team, briefing.id, briefing.questions[0].id, "CONFIDENT");
    assert.strictEqual(result.ok, true);
    results.push(result);
  }
  assert.strictEqual(results[3].deltas.fan, results[0].deltas.fan * 0.5);
  assert(results[3].headline.includes("형식적 답변"));
  assert(!results[2].headline.includes("형식적 답변"));
});

check("T8 공약은 기한과 성패 효과를 저장하고 같은 질문의 중복 응답을 거부한다", () => {
  const Press = loadPress();
  const team = makeTeam();
  const context = makeContext();
  const briefing = Press.buildBriefing(context, team, "LOSE_STREAK");
  Press.ensurePressState(team).pendingBriefing = briefing;
  const question = briefing.questions.find((item) => item.options.some((option) => option.promise));
  assert(question, "공약 선택지가 필요합니다");
  const option = question.options.find((item) => item.promise);
  const first = Press.answerQuestion(context, team, briefing.id, question.id, option.tone);
  assert.strictEqual(first.ok, true);
  assert(first.promise && first.promise.id);
  assert.strictEqual(first.promise.kind, "STREAK_END");
  assert.strictEqual(first.promise.deadline, "2026-05-17");
  assert.strictEqual(first.promise.status, "ACTIVE");
  assert(first.promise.reward && first.promise.penalty);
  assert.strictEqual(team.pressState.promises.length, 1);

  const metricsBefore = Press.getMetrics(team);
  const historyBefore = team.pressState.history.length;
  const duplicate = Press.answerQuestion(context, team, briefing.id, question.id, option.tone);
  assert.strictEqual(duplicate.ok, false);
  assert.deepStrictEqual(Press.getMetrics(team), metricsBefore);
  assert.strictEqual(team.pressState.history.length, historyBefore);
  assert.strictEqual(team.pressState.promises.length, 1);
  assert(briefing.responses && briefing.responses[question.id], "응답 상태가 브리핑에 저장되어야 함");
});

check("T9 잘못된 응답은 상태를 바꾸지 않고 히스토리는 최근 40 건의 기록만 유지한다", () => {
  const Press = loadPress();
  const team = makeTeam();
  const state = Press.ensurePressState(team);
  state.history = Array.from({ length: 40 }, (_, index) => ({ tone: index % 2 ? "VISION" : "PROTECT", summary: `기록 ${index}` }));
  const briefing = Press.buildBriefing(makeContext(), team, "MIDSEASON");
  state.pendingBriefing = briefing;

  const invalid = Press.answerQuestion(makeContext(), team, briefing.id, "missing", "VISION");
  assert.strictEqual(invalid.ok, false);
  assert.strictEqual(state.history.length, 40);
  const result = Press.answerQuestion(makeContext(), team, briefing.id, briefing.questions[0].id, "VISION");
  assert.strictEqual(result.ok, true);
  assert.strictEqual(state.history.length, 40);
  assert.strictEqual(state.history[0].summary, "기록 1");
  assert.strictEqual(state.history.at(-1).tone, "VISION");
  assert.strictEqual(state.history.at(-1).trigger, "MIDSEASON");
  assert.strictEqual(state.history.at(-1).date, "2026-05-10");
});

check("T10 정기 질문 선택지는 설계된 네 가지 공약 유형을 모두 제공한다", () => {
  const Press = loadPress();
  const kinds = new Set();
  ["OPENING", "MIDSEASON", "LOSE_STREAK"].forEach((trigger) => {
    const briefing = Press.buildBriefing(makeContext(), makeTeam(), trigger);
    briefing.questions.forEach((question) => question.options.forEach((option) => {
      if (option.promise) kinds.add(option.promise.kind);
    }));
  });
  assert.deepStrictEqual([...kinds].sort(), ["POSTSEASON", "STREAK_END", "WIN_PCT", "YOUTH"]);
});

check("T11 세 정기 미디어데이가 날짜에 한 번만 생성되고 7일 기한을 갖는다", () => {
  const Press = loadPress();
  assert.deepStrictEqual(plain(Press.MEDIA_DAYS), { OPENING: "03-22", MIDSEASON: "07-16", DEADLINE: "07-31" });
  Object.entries(Press.MEDIA_DAYS).forEach(([trigger, monthDay]) => {
    const team = makeTeam();
    const context = pressContext(team, { currentDate: `2026-${monthDay}` });
    const result = Press.processDaily(context);
    assert.deepStrictEqual(plain(result.settled), []);
    assert.strictEqual(result.created.length, 1);
    assert.strictEqual(result.created[0].trigger, trigger);
    assert.strictEqual(team.pressState.pendingBriefing, result.created[0]);
    assert.strictEqual(team.pressState.pendingBriefing.deadline, `2026-${monthDay === "03-22" ? "03-29" : monthDay === "07-16" ? "07-23" : "08-07"}`);
    assert.strictEqual(team.pressState.mediaDayDone[`2026:${trigger}`], true);
    assert.deepStrictEqual(plain(Press.processDaily(context).created), []);
    assert.strictEqual(team.pressState.pendingBriefing, result.created[0]);
  });
});

check("T12 다른 브리핑이 있어도 정기 미디어데이를 대기시키고 중복 없이 승격한다", () => {
  const Press = loadPress();
  const team = makeTeam();
  Press.ensurePressState(team).pendingBriefing = Press.buildBriefing(makeContext({ currentDate: "2026-03-20" }), team, "LOSE_STREAK");
  const first = Press.processDaily(pressContext(team, { currentDate: "2026-03-22" }));
  assert.strictEqual(first.created[0].trigger, "OPENING");
  assert.strictEqual(team.pressState.pendingBriefing.trigger, "LOSE_STREAK");
  assert.deepStrictEqual(plain(team.pressState.queue.map((item) => item.trigger)), ["OPENING"]);
  assert.strictEqual(team.pressState.mediaDayDone["2026:OPENING"], true);

  team.pressState.pendingBriefing = null;
  const second = Press.processDaily(pressContext(team, { currentDate: "2026-03-23" }));
  assert.deepStrictEqual(plain(second.created), []);
  assert.strictEqual(team.pressState.pendingBriefing.trigger, "OPENING");
  assert.strictEqual(team.pressState.pendingBriefing.deadline, "2026-03-30");
  assert.deepStrictEqual(plain(team.pressState.queue), []);
});

check("T13 연승·연패·1위 탈환·스타 부상·감독 갈등·공약 임박을 감지한다", () => {
  const Press = loadPress();
  const cases = [
    { trigger: "WIN_STREAK", team: makeTeam({ _recentResults: [0, 1, 1, 1, 1, 1] }) },
    { trigger: "LOSE_STREAK", team: makeTeam({ _recentResults: [1, 0, 0, 0, 0, 0] }) },
    { trigger: "WIN_STREAK", team: makeTeam(), context: { standings: [{ teamId: "KIA", rank: 1, previousRank: 2 }] } },
    { trigger: "STAR_INJURY", team: makeTeam({ roster1G: [{ id: "STAR", ovr: 84, morale: 50, injury: { active: true, weeksLeft: 6 } }] }) },
    { trigger: "MANAGER_CONFLICT", team: makeTeam({ managerConflictState: { crisisStage: 1, mediaLeakProb: 0.05 } }) },
    { trigger: "MANAGER_CONFLICT", team: makeTeam({ managerConflict: { crisisStage: 0, mediaLeakProb: 0.25 } }) }
  ];
  const promiseTeam = makeTeam();
  Press.ensurePressState(promiseTeam).promises.push({ id: "P", kind: "WIN_PCT", deadline: "2026-05-15", status: "ACTIVE" });
  cases.push({ trigger: "PROMISE_DEADLINE", team: promiseTeam });

  cases.forEach(({ trigger, team, context = {} }) => {
    const result = Press.processDaily(pressContext(team, context));
    assert.strictEqual(result.created.length, 1, `${trigger}: 생성 수`);
    assert.strictEqual(team.pressState.pendingBriefing.trigger, trigger);
  });
});

check("T14 빅사이닝은 10억 또는 OVR 82 기준을 적용한다", () => {
  const Press = loadPress();
  const smallTeam = makeTeam();
  assert.strictEqual(Press.notifyBigSigning(pressContext(smallTeam), smallTeam, { salary: 99999, ovr: 81 }, "FA").ok, false);
  assert.strictEqual(smallTeam.pressState.pendingBriefing, null);

  const salaryTeam = makeTeam();
  const salaryResult = Press.notifyBigSigning(pressContext(salaryTeam), salaryTeam, { id: "FA1", salary: 100000, ovr: 70 }, "FA");
  assert.strictEqual(salaryResult.ok, true);
  assert.strictEqual(salaryTeam.pressState.pendingBriefing.trigger, "BIG_SIGNING");

  const ovrTeam = makeTeam();
  const ovrResult = Press.notifyBigSigning(pressContext(ovrTeam), ovrTeam, { id: "T1", salary: 1000, getTrueOvr: () => 82 }, "TRADE");
  assert.strictEqual(ovrResult.ok, true);
  assert.strictEqual(ovrTeam.pressState.pendingBriefing.trigger, "BIG_SIGNING");
});

check("T15 전역 21일·트리거별 42일 쿨다운 경계를 지킨다", () => {
  const Press = loadPress();
  const globalTeam = makeTeam({ _recentResults: [0, 0, 0, 0, 0] });
  Press.processDaily(pressContext(globalTeam, { currentDate: "2026-05-10" }));
  globalTeam.pressState.pendingBriefing = null;
  globalTeam._recentResults = [];
  globalTeam.managerConflictState = { crisisStage: 1, mediaLeakProb: 0.05 };
  assert.deepStrictEqual(plain(Press.processDaily(pressContext(globalTeam, { currentDate: "2026-05-30" })).created), []);
  const globalAllowed = Press.processDaily(pressContext(globalTeam, { currentDate: "2026-05-31" }));
  assert.strictEqual(globalAllowed.created[0].trigger, "MANAGER_CONFLICT");

  const triggerTeam = makeTeam({ _recentResults: [0, 0, 0, 0, 0] });
  Press.processDaily(pressContext(triggerTeam, { currentDate: "2026-05-10" }));
  triggerTeam.pressState.pendingBriefing = null;
  assert.deepStrictEqual(plain(Press.processDaily(pressContext(triggerTeam, { currentDate: "2026-06-20" })).created), []);
  const triggerAllowed = Press.processDaily(pressContext(triggerTeam, { currentDate: "2026-06-21" }));
  assert.strictEqual(triggerAllowed.created[0].trigger, "LOSE_STREAK");
});

check("T16 돌발 브리핑 대기열은 최대 2개이고 막힌 트리거는 쿨다운을 소비하지 않는다", () => {
  const Press = loadPress();
  const team = makeTeam();
  Press.notifyBigSigning(pressContext(team, { currentDate: "2026-05-10" }), team, { ovr: 85 }, "FA");
  team.pressState.pendingBriefing.deadline = "2026-12-31";
  team.roster1G = [{ id: "STAR", ovr: 84, morale: 50, injury: { active: true, weeksLeft: 8 } }];
  assert.strictEqual(Press.processDaily(pressContext(team, { currentDate: "2026-05-31" })).created[0].trigger, "STAR_INJURY");
  team.roster1G[0].injury.active = false;
  team.managerConflictState = { crisisStage: 1 };
  assert.strictEqual(Press.processDaily(pressContext(team, { currentDate: "2026-06-21" })).created[0].trigger, "MANAGER_CONFLICT");
  team.managerConflictState.crisisStage = 0;
  team.managerConflictState.mediaLeakProb = 0;
  team._recentResults = [1, 1, 1, 1, 1];
  assert.deepStrictEqual(plain(Press.processDaily(pressContext(team, { currentDate: "2026-07-12" })).created), []);
  assert.strictEqual(team.pressState.queue.length, 2);
  assert.strictEqual(team.pressState.cooldowns.WIN_STREAK, undefined);
  assert.strictEqual(Press.notifyBigSigning(pressContext(team, { currentDate: "2026-08-02" }), team, { ovr: 86 }, "FA").ok, false);
  assert.strictEqual(team.pressState.queue.length, 2);
});

check("T17 미응답 브리핑은 7일에 묵묵히 준비로 한 번만 만료된다", () => {
  const Press = loadPress();
  const team = makeTeam();
  Press.ensurePressState(team).prDelegate.enabled = false;
  Press.processDaily(pressContext(team, { currentDate: "2026-03-22" }));
  assert(team.pressState.pendingBriefing, "직접 응답 모드에서는 브리핑을 유지해야 함");
  const before = Press.getMetrics(team);
  const result = Press.processDaily(pressContext(team, { currentDate: "2026-03-29" }));
  assert.strictEqual(team.pressState.pendingBriefing, null);
  assert.deepStrictEqual(plain(result.settled), []);
  assert.deepStrictEqual(plain(Press.getMetrics(team)), { ...before, media: before.media - 1 });
  const record = team.pressState.history.at(-1);
  assert.strictEqual(record.tone, "묵묵히 준비");
  assert.deepStrictEqual(plain(record.deltas), { fan: 0, media: -1, trust: 0, morale: 0 });
  Press.processDaily(pressContext(team, { currentDate: "2026-03-30" }));
  assert.strictEqual(Press.getMetrics(team).media, before.media - 1);
});

check("T18 포스트시즌 진출 확정 시에만 POSTSEASON 미디어데이를 만든다", () => {
  const Press = loadPress();
  const outsider = makeTeam();
  assert.deepStrictEqual(plain(Press.processDaily(pressContext(outsider, { currentDate: "2026-10-01", postseasonIds: [] })).created), []);
  assert.strictEqual(outsider.pressState.pendingBriefing, null);

  const team = makeTeam();
  const context = pressContext(team, {
    currentDate: "2026-10-01",
    postseasonHistory: [{ year: 2026, seeds: [{ seed: 1, teamId: "KIA", teamName: "KIA 타이거즈" }] }]
  });
  const result = Press.processDaily(context);
  assert.strictEqual(result.created[0].trigger, "POSTSEASON");
  assert.strictEqual(team.pressState.mediaDayDone["2026:POSTSEASON"], true);
  assert.deepStrictEqual(plain(Press.processDaily(context).created), []);
});

check("T19 모든 질문에 답한 브리핑은 종료되고 다음 대기 브리핑이 승격된다", () => {
  const Press = loadPress();
  const team = makeTeam();
  const state = Press.ensurePressState(team);
  const context = pressContext(team);
  const current = Press.buildBriefing(context, team, "DEADLINE");
  current.deadline = "2026-05-17";
  state.pendingBriefing = current;
  state.queue.push(Press.buildBriefing(context, team, "WIN_STREAK"));

  current.questions.forEach((question) => {
    const result = Press.answerQuestion(context, team, current.id, question.id, question.options[0].tone);
    assert.strictEqual(result.ok, true);
  });
  assert.strictEqual(state.pendingBriefing, null, "완료된 브리핑이 pending에 남으면 안 됨");
  const mediaBefore = Press.getMetrics(team).media;
  Press.processDaily(pressContext(team, { currentDate: "2026-05-17" }));
  assert.strictEqual(state.pendingBriefing.trigger, "WIN_STREAK");
  assert.strictEqual(Press.getMetrics(team).media, mediaBefore, "완료 브리핑에 미응답 페널티가 적용되면 안 됨");
});

check("T20 공개 공약 4종(WIN_PCT/POSTSEASON/YOUTH/STREAK_END) 성공·실패 정산 및 보상/역풍 적용", () => {
  const Press = loadPress();
  const team = makeTeam({
    wins: 30,
    losses: 20,
    _recentResults: [false, false, true],
    roster1G: [
      { id: "P1", name: "신인1", age: 21, morale: 50 },
      { id: "P2", name: "신인2", age: 23, morale: 50 },
      { id: "P3", name: "베테랑", age: 31, morale: 50 }
    ]
  });
  const state = Press.ensurePressState(team);
  state.promises.push(
    { id: "PR1", kind: "WIN_PCT", label: "5할 복귀", target: 0.5, deadline: "2026-06-01", reward: { fan: 6, media: 8, trust: 4, morale: 5 }, penalty: { fan: -8, media: -10, trust: -6, morale: -4 }, status: "ACTIVE" },
    { id: "PR2", kind: "POSTSEASON", label: "가을야구 진출", target: 5, deadline: "2026-06-01", reward: { fan: 6, media: 8, trust: 4, morale: 5 }, penalty: { fan: -8, media: -10, trust: -6, morale: -4 }, status: "ACTIVE" },
    { id: "PR3", kind: "YOUTH", label: "유망주 1군 기용", target: 0.3, deadline: "2026-06-01", reward: { fan: 6, media: 8, trust: 4, morale: 5 }, penalty: { fan: -8, media: -10, trust: -6, morale: -4 }, status: "ACTIVE" },
    { id: "PR4", kind: "STREAK_END", label: "연패 탈출", target: 1, deadline: "2026-06-01", reward: { fan: 6, media: 8, trust: 4, morale: 5 }, penalty: { fan: -8, media: -10, trust: -6, morale: -4 }, status: "ACTIVE" }
  );
  const ctx = pressContext(team, {
    currentDate: "2026-06-01",
    standings: [{ teamId: "KIA", rank: 3, winPct: 0.6 }],
    leagueNews: []
  });
  const res = Press.settlePromises(ctx, team);
  assert.strictEqual(res.settled.length, 4);
  assert.strictEqual(res.settled.every((item) => item.ok === true), true);
  assert.strictEqual(state.promises.every((p) => p.status === "FULFILLED"), true);
  assert.strictEqual(ctx.leagueNews.length, 4);

  // 실패 케이스 검증
  const failTeam = makeTeam({
    wins: 10,
    losses: 30,
    _recentResults: [false, false, false],
    roster1G: [{ id: "V1", name: "베테랑", age: 33, morale: 50 }]
  });
  const failState = Press.ensurePressState(failTeam);
  failState.promises.push(
    { id: "PF1", kind: "WIN_PCT", label: "5할 복귀", target: 0.5, deadline: "2026-06-01", reward: { fan: 6, media: 8, trust: 4, morale: 5 }, penalty: { fan: -8, media: -10, trust: -6, morale: -4 }, status: "ACTIVE" }
  );
  const failCtx = pressContext(failTeam, { currentDate: "2026-06-01", leagueNews: [] });
  const failRes = Press.settlePromises(failCtx, failTeam);
  assert.strictEqual(failRes.settled.length, 1);
  assert.strictEqual(failRes.settled[0].ok, false);
  assert.deepStrictEqual(plain(failRes.settled[0].deltas), { fan: -8, media: -10, trust: -6, morale: -4 });
  assert.strictEqual(failState.promises[0].status, "FAILED");
  assert.strictEqual(failCtx.leagueNews.length, 1);
});

check("T21 PR 위임(delegateBriefing)은 효과 60%만 적용하고 공약은 설정하지 않는다", () => {
  const Press = loadPress();
  const team = makeTeam();
  const state = Press.ensurePressState(team);
  state.prDelegate = { enabled: true, style: "FRIENDLY" };
  const ctx = pressContext(team, { currentDate: "2026-03-22", leagueNews: [] });
  const briefing = Press.buildBriefing(ctx, team, "OPENING");
  state.pendingBriefing = briefing;
  const res = Press.delegateBriefing(ctx, team, briefing.id);
  assert.strictEqual(res.ok, true);
  assert.strictEqual(state.pendingBriefing, null);
  assert.strictEqual(state.promises.length, 0, "PR 위임은 공약을 걸면 안 됨");
  assert.ok(res.headline.includes("[기자회견]"));
  assert.ok(ctx.leagueNews.length >= 1);

  // 직접 응답 대비 60% 스케일 확인 (단일 질문 기준)
  const directTeam = makeTeam();
  const delegateTeam = makeTeam();
  const dCtx = pressContext(directTeam, { currentDate: "2026-05-10" });
  const gCtx = pressContext(delegateTeam, { currentDate: "2026-05-10" });
  const bDirect = Press.buildBriefing(dCtx, directTeam, "DEADLINE");
  const bDel = Press.buildBriefing(gCtx, delegateTeam, "DEADLINE");
  bDirect.questions = [bDirect.questions[0]];
  bDel.questions = [bDel.questions[0]];
  Press.ensurePressState(directTeam).pendingBriefing = bDirect;
  const delState = Press.ensurePressState(delegateTeam);
  delState.prDelegate = { enabled: true, style: "STRICT" };
  delState.pendingBriefing = bDel;

  const preferredTone = bDirect.questions[0].options.some((o) => o.tone === "PRINCIPLE") ? "PRINCIPLE" : bDirect.questions[0].options[0].tone;
  const rDirect = Press.answerQuestion(dCtx, directTeam, bDirect.id, bDirect.questions[0].id, preferredTone);
  const rDel = Press.delegateBriefing(gCtx, delegateTeam, bDel.id);
  assert.strictEqual(rDel.deltas.fan, Math.round(rDirect.deltas.fan * 0.6 * 100) / 100);
  assert.strictEqual(rDel.deltas.trust, Math.round(rDirect.deltas.trust * 0.6 * 100) / 100);
});

check("T22 applyWeeklyMediaInfluence는 여론 기반 팬심 회복과 위기 완충(0.7x/1.3x)을 적용한다", () => {
  const Press = loadPress();
  const goodTeam = makeTeam({ fanRatio: 50, realisticGMState: { mediaSentiment: 80 } });
  const goodRes = Press.applyWeeklyMediaInfluence(pressContext(goodTeam), goodTeam);
  assert.strictEqual(goodRes.fanDelta, 0.12);
  assert.strictEqual(goodTeam.fanRatio, 50.12);

  const badTeam = makeTeam({ fanRatio: 50, realisticGMState: { mediaSentiment: 20 } });
  const badRes = Press.applyWeeklyMediaInfluence(pressContext(badTeam), badTeam);
  assert.strictEqual(badRes.fanDelta, -0.12);
  assert.strictEqual(badTeam.fanRatio, 49.88);

  const crisisHigh = makeTeam({ fanRatio: 50, realisticGMState: { mediaSentiment: 75 }, _recentResults: [false, false, false] });
  const crisisMid = makeTeam({ fanRatio: 50, realisticGMState: { mediaSentiment: 50 }, _recentResults: [false, false, false] });
  const crisisLow = makeTeam({ fanRatio: 50, realisticGMState: { mediaSentiment: 30 }, _recentResults: [false, false, false] });
  const rHigh = Press.applyWeeklyMediaInfluence(pressContext(crisisHigh), crisisHigh);
  const rMid = Press.applyWeeklyMediaInfluence(pressContext(crisisMid), crisisMid);
  const rLow = Press.applyWeeklyMediaInfluence(pressContext(crisisLow), crisisLow);
  assert.strictEqual(rHigh.crisisMultiplier, 0.7);
  assert.strictEqual(rMid.crisisMultiplier, 1);
  assert.strictEqual(rLow.crisisMultiplier, 1.3);
  assert.ok(rHigh.fanDelta > rMid.fanDelta && rMid.fanDelta > rLow.fanDelta);
});

function loadFullGame() {
  const ROOT = path.join(__dirname, "..");
  const sandbox = {
    console, Math, Date, Number, String, Array, Object, Map, Set, JSON, Boolean, isNaN, isFinite,
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} }
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.document = undefined;
  const idx = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  for (const m of idx.matchAll(/<script src="src\/(gm-[a-z0-9-]+\.js)"><\/script>/g)) {
    if (m[1].startsWith("gm-ui")) continue;
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, "src", m[1]), "utf8"), sandbox, { filename: m[1] });
  }
  return sandbox.KBO_GM;
}

check("T23 advanceDays 일일 훅이 개막 미디어데이 브리핑과 [기자회견] dailyEvents를 생성한다", () => {
  const GM = loadFullGame();
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  const team = ctx.getUserTeam();
  const year = ctx.currentYear;
  ctx.currentDate = `${year}-03-21`;
  const res = GM.Setup.advanceDays(ctx, 1, { autoSave: false });
  const pressEvents = (res.dailyEvents || []).filter((ev) => ev && String(ev.message || "").includes("[기자회견]"));
  assert.ok(pressEvents.length >= 1, "개막일에 [기자회견] 일일 이벤트가 생성되어야 함");
  assert.strictEqual(team.pressState && team.pressState.pendingBriefing && team.pressState.pendingBriefing.trigger, "OPENING");
});

check("T24 주간 시뮬레이션(simulateKBOWeek)이 유저 구단에 applyWeeklyMediaInfluence를 적용한다", () => {
  const GM = loadFullGame();
  const ctxA = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  const ctxB = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  const teamA = ctxA.getUserTeam();
  const teamB = ctxB.getUserTeam();
  teamA.fanRatio = 50;
  teamB.fanRatio = 50;
  teamA.realisticGMState = { ...(teamA.realisticGMState || {}), mediaSentiment: 95 };
  teamB.realisticGMState = { ...(teamB.realisticGMState || {}), mediaSentiment: 5 };
  let resA = null;
  let resB = null;
  const origFn = GM.Press.applyWeeklyMediaInfluence;
  GM.Press.applyWeeklyMediaInfluence = function (c, t) {
    t._recentResults = [];
    const out = origFn(c, t);
    if (c === ctxA && t === teamA) resA = out;
    if (c === ctxB && t === teamB) resB = out;
    return out;
  };
  try {
    GM.WeeklySim.runKBOWeeklySim(ctxA, { seed: 42, fastSimMode: true });
    GM.WeeklySim.runKBOWeeklySim(ctxB, { seed: 42, fastSimMode: true });
  } finally {
    GM.Press.applyWeeklyMediaInfluence = origFn;
  }
  assert.ok(resA && resB, "simulateKBOWeek가 유저 구단에 applyWeeklyMediaInfluence를 호출해야 함");
  assert.ok(resA.fanDelta > 0 && resB.fanDelta < 0, `고여론(${resA.fanDelta})은 양수, 저여론(${resB.fanDelta})은 음수여야 함`);
});

check("T25 홍보실 UI와 기자회견 모달이 존재하고 동적 문자열을 esc()로 이스케이프한다", () => {
  const ROOT = path.join(__dirname, "..");
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const ui = fs.readFileSync(path.join(ROOT, "src", "gm-ui.js"), "utf8");
  assert.ok(html.includes('data-pennant-sub="press"'), "단장실에 홍보실 서브탭 버튼이 있어야 함");
  assert.ok(html.includes('id="pennantPanel_press"'), "단장실에 홍보실 패널이 있어야 함");
  assert.ok(html.includes('id="pressConfModal"'), "방송 스타일 기자회견 모달이 있어야 함");
  assert.ok(/id="pressConfModal"[\s\S]{0,300}role="dialog"[\s\S]{0,120}aria-modal="true"/.test(html), "접근성 role/aria-modal 속성이 있어야 함");
  assert.ok(ui.includes("function renderPressRoom("), "renderPressRoom 렌더러가 있어야 함");
  assert.ok(ui.includes("function openPressConf("), "openPressConf 모달 함수가 있어야 함");

  // esc()가 악성 스크립트/이미지 태그를 안전하게 이스케이프하는지 검증
  const escMatch = ui.match(/const esc =[\s\S]*?;\n/);
  assert.ok(escMatch, "gm-ui.js에 esc() 함수가 있어야 함");
  const sb = {};
  vm.runInNewContext(`${escMatch[0]}; this.esc = esc;`, sb);
  const xss1 = sb.esc('<script>alert("xss")</script>');
  const xss2 = sb.esc('<img src=x onerror="alert(1)">');
  assert.ok(!xss1.includes("<script>") && xss1.includes("&lt;script&gt;"));
  assert.ok(!xss2.includes("<img") && xss2.includes("&lt;img"));
});

check("T26 previewOptionEffects는 상황 적합도를 반영해 연패+자신감의 사기 하락을 정확히 표시한다", () => {
  const Press = loadPress();
  const team = makeTeam();
  const briefing = Press.buildBriefing(pressContext(team), team, "LOSE_STREAK");
  const opt = briefing.questions[0].options.find((o) => o.tone === "CONFIDENT");
  const preview = Press.previewOptionEffects("LOSE_STREAK", opt);
  assert.ok(preview.fan > 0, "연패+자신감 팬심은 양수여야 함");
  assert.ok(preview.morale < 0, "연패+자신감 사기 미리보기는 음수여야 함");
});

check("T27 여론(mediaSentiment)이 낮으면(<=35) 위기 돌발 브리핑 쿨다운이 14일로 단축되고 높으면(>=70) 28일로 늘어난다", () => {
  const Press = loadPress();
  const hostile = makeTeam({
    realisticGMState: { mediaSentiment: 25 },
    _recentResults: [0, 0, 0, 0, 0]
  });
  const hState = Press.ensurePressState(hostile);
  hState.lastEventDate = "2026-05-01";
  const rHostile = Press.processDaily(pressContext(hostile, { currentDate: "2026-05-15" }));
  assert.strictEqual(rHostile.created.length, 1, "여론 25에서는 14일 만에 위기 브리핑이 재발해야 함");
  assert.strictEqual(rHostile.created[0].trigger, "LOSE_STREAK");

  const calm = makeTeam({
    realisticGMState: { mediaSentiment: 80 },
    _recentResults: [0, 0, 0, 0, 0]
  });
  const cState = Press.ensurePressState(calm);
  cState.lastEventDate = "2026-05-01";
  const rCalmEarly = Press.processDaily(pressContext(calm, { currentDate: "2026-05-22" }));
  assert.strictEqual(rCalmEarly.created.length, 0, "여론 80에서는 21일 시점에 위기 브리핑이 억제되어야 함");
  const rCalmReady = Press.processDaily(pressContext(calm, { currentDate: "2026-05-29" }));
  assert.strictEqual(rCalmReady.created.length, 1, "여론 80에서는 28일 경과 후 위기 브리핑이 발생해야 함");
});

check("T28 구형 1:1 트레이드(gm-setup)와 AI 오퍼 수락(gm-ai-gm)도 빅사이닝 알림을 호출한다", () => {
  const ROOT = path.join(__dirname, "..");
  const setupSrc = fs.readFileSync(path.join(ROOT, "src", "gm-setup.js"), "utf8");
  const aigmSrc = fs.readFileSync(path.join(ROOT, "src", "gm-ai-gm.js"), "utf8");
  const uiSrc = fs.readFileSync(path.join(ROOT, "src", "gm-ui.js"), "utf8");
  const oneToOneBlock = setupSrc.slice(setupSrc.indexOf("function executePlayerTrade("), setupSrc.indexOf("const BUDGET_REQUEST_TIERS"));
  assert.ok(oneToOneBlock.includes("notifyBigSigning("), "executePlayerTrade에 notifyBigSigning 훅이 있어야 함");
  assert.ok(aigmSrc.includes("notifyBigSigning("), "gm-ai-gm 오퍼 수락에 notifyBigSigning 훅이 있어야 함");
  assert.ok(uiSrc.includes("previewOptionEffects("), "openPressConf가 previewOptionEffects를 사용해야 함");
});

console.log(failures === 0 ? "ALL PASS (28/28)" : `${failures} FAIL`);
process.exit(failures === 0 ? 0 : 1);
