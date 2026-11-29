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

console.log(failures === 0 ? "ALL PASS (10/10)" : `${failures} FAIL`);
process.exit(failures === 0 ? 0 : 1);
