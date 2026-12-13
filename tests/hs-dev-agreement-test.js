// 고졸 육성선수 신사협정 — 10개 구단 합의, 파기, 9개 구단 반발 단위 테스트 (TDD)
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

function makeProspect(id, origin, name) {
  return {
    id,
    name,
    origin,
    pos: "SS",
    type: "batter",
    age: origin === "HS" ? 18 : 22,
    status: "DRAFT_POOL",
    teamId: null,
    st: { con: 55 },
    getTrueOvr: () => 50
  };
}

function makeCtx(date = "2026-11-01") {
  const teams = [
    { id: "KIA", name: "광주 고양이즈", rosterDev: [] },
    { id: "LG", name: "서울 쌍둥이즈", rosterDev: [] },
    { id: "DOO", name: "잠실 판다즈", rosterDev: [] },
    { id: "KT", name: "수원 도깨비즈", rosterDev: [] },
    { id: "SSG", name: "인천 물범즈", rosterDev: [] }
  ];
  return {
    currentYear: 2026,
    currentDate: date,
    userTeamId: "KIA",
    scoutLevel: 2,
    kboTeams: teams,
    leagueNews: [],
    gmCareer: { reputation: 50 },
    devSigningPool: [makeProspect("hs1", "HS", "고졸A"), makeProspect("univ1", "UNIV", "대졸B"), makeProspect("ind1", "IND", "독립C")],
    _devSigningPoolYear: 2026,
    getTeam(id) {
      return teams.find((t) => t.id === id) || null;
    }
  };
}

check("T1 신사협정 중 고졸 육성선수 계약은 거부되고 지망생은 풀에 남는다", () => {
  const ctx = makeCtx();
  const res = GM.Draft.signDevPlayer(ctx, "KIA", "hs1");
  assert.strictEqual(res.ok, false);
  assert.match(res.reason, /신사협정/);
  assert(ctx.devSigningPool.some((p) => p.id === "hs1"), "거부된 고졸 지망생이 풀에서 사라졌습니다");
  assert.strictEqual(ctx.getTeam("KIA").rosterDev.length, 0);
});

check("T2 신사협정 중에도 대졸·독립리그 지망생은 계약할 수 있다", () => {
  const ctx = makeCtx();
  assert.strictEqual(GM.Draft.signDevPlayer(ctx, "KIA", "univ1").ok, true);
  assert.strictEqual(GM.Draft.signDevPlayer(ctx, "KIA", "ind1").ok, true);
  assert.strictEqual(ctx.getTeam("KIA").rosterDev.length, 2);
});

check("T3 파기 시 9개 구단 반발 헤드라인이 1회 발행되고 멱등하다", () => {
  const ctx = makeCtx();
  const res = GM.Draft.breakHsDevAgreement(ctx, "LG");
  assert.strictEqual(res.ok, true);
  assert.match(res.headline, /고졸 육성선수/);
  assert.match(res.headline, /9개 구단/);
  assert.strictEqual(ctx.hsDevAgreement.active, false);
  assert.strictEqual(ctx.hsDevAgreement.brokenBy, "LG");
  assert.strictEqual(ctx.leagueNews.length, 1);
  const again = GM.Draft.breakHsDevAgreement(ctx, "LG");
  assert.strictEqual(again.ok, false);
  assert.strictEqual(ctx.leagueNews.length, 1, "파기 소식이 중복 발행됐습니다");
});

check("T4 파기 후에는 고졸 육성선수도 계약할 수 있다", () => {
  const ctx = makeCtx();
  GM.Draft.breakHsDevAgreement(ctx, "LG");
  const res = GM.Draft.signDevPlayer(ctx, "KIA", "hs1");
  assert.strictEqual(res.ok, true);
  assert.strictEqual(ctx.getTeam("KIA").rosterDev.length, 1);
});

check("T5 12월 1일 전에는 자동 파기가 없다", () => {
  const ctx = makeCtx("2026-11-30");
  assert.strictEqual(GM.Draft.processHsDevAgreement(ctx), null);
  assert.strictEqual(ctx.hsDevAgreement.active, true);
  assert.strictEqual(ctx.leagueNews.length, 0);
});

check("T6 12월 1일 이후 수도권 AI 구단이 1회 자동 파기한다", () => {
  const ctx = makeCtx("2026-12-01");
  const ev = GM.Draft.processHsDevAgreement(ctx);
  assert(ev, "자동 파기 이벤트가 없습니다");
  assert(["LG", "DOO", "KT", "SSG"].includes(ev.teamId), `수도권 구단이 아닙니다: ${ev.teamId}`);
  assert.notStrictEqual(ev.teamId, ctx.userTeamId);
  assert.strictEqual(ctx.hsDevAgreement.active, false);
  assert.strictEqual(ctx.leagueNews.length, 1);
  assert.strictEqual(GM.Draft.processHsDevAgreement(ctx), null);
  assert.strictEqual(ctx.leagueNews.length, 1, "자동 파기 소식이 중복 발행됐습니다");
});

check("T7 유저 구단이 수도권이어도 자동 파기 주체로 지목되지 않는다", () => {
  const ctx = makeCtx("2026-12-05");
  ctx.userTeamId = "LG";
  const ev = GM.Draft.processHsDevAgreement(ctx);
  assert(ev, "자동 파기 이벤트가 없습니다");
  assert.notStrictEqual(ev.teamId, "LG");
});

check("T8 유저가 협정을 깨면 단장 평판이 3 하락한다", () => {
  const ctx = makeCtx();
  const res = GM.Draft.breakHsDevAgreement(ctx, "KIA");
  assert.strictEqual(res.ok, true);
  assert.strictEqual(ctx.gmCareer.reputation, 47);
  assert.strictEqual(ctx.hsDevAgreement.brokenBy, "KIA");
});

check("T9 기존 육성선수 풀 자가점검이 신사협정 규칙 아래에서도 통과한다", () => {
  const res = GM.Draft.selfCheckDevSigningPool();
  assert.strictEqual(res.ok, true, res.errors.join(" · "));
});

if (fails) {
  console.error(`hs-dev-agreement: ${fails} failed`);
  process.exit(1);
}
console.log("hs-dev-agreement: all passed");
