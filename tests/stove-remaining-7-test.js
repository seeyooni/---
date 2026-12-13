// 2026-12 스토브리그 나머지 7종 (2+2 팀옵션 · 외인 삭감 양보 · 외인 제도 표결 · MLB DFA 복귀 · 미계약 FA 분기 · 보상선수 서사 · 주장 선수단 투표)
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

check("T1 2+2 팀옵션은 2년 뒤 행사 시 잔여 계약이 2년으로 연장된다", () => {
  const ctx = { currentYear: 2028, currentDate: "2028-11-05", contractClauseLog: [] };
  const team = { id: "HAN", name: "대전 독수리즈" };
  const p = {
    id: "p_opt",
    name: "박상원",
    pos: "RP",
    type: "pitcher",
    age: 31,
    salary: 15000,
    contractYears: 1,
    faContract: { startSeason: 2027, years: 2, clauses: { teamOption: { year: 3, extraYears: 2, salaryManwon: 15000 } } },
    getTrueOvr: () => 84,
    rec: { g: 65, ip: 65, era: 2.4 },
    getWar: () => 2.5
  };
  const res = GM.Offseason.processContractClauses(ctx, team, p, 2029);
  assert(res && res.type === "TEAM_OPTION_EXERCISED", "팀옵션이 행사되지 않았습니다");
  assert.strictEqual(p.contractYears, 2, "2+2 팀옵션 행사 시 계약 연수가 2년이어야 합니다");
  assert.match(res.message, /2\+2 팀옵션 행사/);
});

check("T2 외인 삭감 양보 — 적정 폭(10%)은 수락, 과도한 삭감(30%)은 거절", () => {
  const ctx = { currentYear: 2026, currentDate: "2026-12-10", leagueNews: [], foreignConcessionLog: [] };
  const fp = { id: "f1", name: "네일", nationality: "USA", isAsianQuarter: false, teamId: "KIA", teamSinceYear: 2024, salary: 270000, morale: 78 };
  const team = { id: "KIA", name: "광주 고양이즈", getAllPlayers: () => [fp] };

  const bad = GM.Offseason.requestForeignPayCut(ctx, team, "f1", 0.30);
  assert.strictEqual(bad.ok, false, "30% 삭감은 거절돼야 합니다");
  assert(fp.morale < 78, "거절 시 사기가 떨어져야 합니다");

  fp.morale = 80;
  const ok = GM.Offseason.requestForeignPayCut(ctx, team, "f1", 0.10);
  assert.strictEqual(ok.ok, true, "10% 삭감 양보는 수락돼야 합니다");
  assert.strictEqual(fp.salary, 243000);
  assert.strictEqual(ctx.foreignConcessionLog.length, 1);
});

check("T3 외인 제도 개편 표결 — 통과 시 $4.5M 상한 반영, 스토브당 1회", () => {
  const makeTeam = (id, budget) => ({ id, name: id, budget, getAllPlayers: () => [] });
  const teams = [
    makeTeam("KIA", 5000000), makeTeam("LG", 5000000), makeTeam("SAM", 5000000),
    makeTeam("SSG", 5000000), makeTeam("HAN", 4800000), makeTeam("KT", 4600000),
    makeTeam("LOT", 4500000), makeTeam("DOO", 3500000), makeTeam("NC", 3400000), makeTeam("KIW", 3000000)
  ];
  const ctx = { currentYear: 2026, currentDate: "2026-12-12", userTeamId: "KIA", kboTeams: teams, leagueNews: [] };
  const before = GM.Offseason.getForeignCapLimit(teams[0], ctx);
  assert.strictEqual(before, 540000);

  const vote = GM.Offseason.runForeignRuleVote(ctx, "EXPAND");
  assert.strictEqual(vote.ok, true);
  assert.strictEqual(vote.yesVotes + vote.noVotes, 10);
  assert.strictEqual(vote.passed, true, `찬성표 부족: ${vote.yesVotes}`);
  assert.strictEqual(GM.Offseason.getForeignCapLimit(teams[0], ctx), 607500);

  const dup = GM.Offseason.runForeignRuleVote(ctx, "KEEP");
  assert.strictEqual(dup.ok, false, "같은 스토브에서 중복 표결을 막아야 합니다");
});

check("T4 MLB 방출(DFA) 후 KBO 복귀 — 후보 생성 및 원소속 구단 복귀", () => {
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIW", autoSave: false });
  ctx.currentYear = 2028;
  ctx.currentDate = "2028-12-10";
  ctx.postingHistory = [{
    year: 2026,
    teamId: "KIW",
    teamName: "서울 영웅즈",
    playerId: "mlb_khs",
    playerName: "김혜성",
    pos: "2B",
    type: "batter",
    age: 27,
    trueOvr: 84,
    mlbTeam: "LA 다저스",
    mlbContractTotalM: 12.5
  }];
  const found = GM.Extensions.checkMlbDfaReturns(ctx, { force: true });
  assert(found.length >= 1, "DFA 복귀 후보가 생성돼야 합니다");
  assert.strictEqual(found[0].priorityTeamId, "KIW");

  const signed = GM.Extensions.signMlbReturnee(ctx, "KIW", "mlb_khs");
  assert.strictEqual(signed.ok, true, signed.reason || "복귀 계약 실패");
  assert.strictEqual(signed.player.name, "김혜성");
  assert.strictEqual(signed.player.teamId, "KIW");
  assert.strictEqual((ctx.mlbReturnLog || []).length, 1);
});

check("T5 미계약 FA 분기 — 사인앤트레이드 · 헐값 잔류 · 은퇴/독립리그", () => {
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  ctx.currentDate = "2027-01-18";
  const kia = ctx.getTeam("KIA");
  const mkFa = (id, name, age, ovr, sal) => ({
    id, name, pos: "OF", type: "batter", nationality: "KOR", age,
    formerTeamId: "KIA", salary: sal, contractYears: 0,
    getTrueOvr: () => ovr
  });
  ctx.faPool = [
    mkFa("fa_snt", "중견타자", 31, 77, 40000),
    mkFa("fa_cut", "백업외야", 33, 70, 20000),
    mkFa("fa_ret", "노장야수", 38, 63, 15000)
  ];
  const res = GM.Offseason.resolveUnsignedFaPaths(ctx);
  assert.strictEqual(res.processed.length, 3);
  const byId = Object.fromEntries(res.processed.map((r) => [r.playerId, r.path]));
  assert.strictEqual(byId.fa_snt, "SIGN_AND_TRADE");
  assert.strictEqual(byId.fa_cut, "CUT_RETAIN");
  assert.strictEqual(byId.fa_ret, "RETIRE_OR_INDIE");
  assert.strictEqual((ctx.unsignedFaLog || []).length, 3);
  assert(kia.getAllPlayers().some((p) => p.id === "fa_cut"), "헐값 잔류 선수가 원소속 구단에 복귀해야 합니다");
});

check("T6 보상선수 이후 서사 — 시즌 WAR에 따라 대박/적응 서사와 팬심 반영", () => {
  const ctx = {
    currentYear: 2027,
    currentDate: "2027-10-10",
    leagueNews: [],
    faCompNarratives: [],
    kboTeams: [
      {
        id: "SAM",
        name: "대구 표범즈",
        fanRatio: 60,
        getAllPlayers: () => [{ id: "comp_1", name: "박시후", pos: "RP", stats: { war: 2.1 } }]
      },
      {
        id: "SSG",
        name: "인천 물범즈",
        fanRatio: 55,
        getAllPlayers: () => [{ id: "comp_2", name: "유망주", pos: "SP", stats: { war: 0.1 } }]
      }
    ]
  };
  GM.Offseason.recordCompNarrative(ctx, { playerId: "comp_1", playerName: "박시후", fromTeamId: "SSG", toTeamId: "SAM", forPlayerName: "구자욱" });
  GM.Offseason.recordCompNarrative(ctx, { playerId: "comp_2", playerName: "유망주", fromTeamId: "SAM", toTeamId: "SSG", forPlayerName: "타자A" });
  const evals = GM.Offseason.evaluateCompPlayerNarratives(ctx);
  assert.strictEqual(evals.length, 2);
  const big = evals.find((e) => e.playerId === "comp_1");
  const low = evals.find((e) => e.playerId === "comp_2");
  assert.strictEqual(big.verdict, "HIT");
  assert.strictEqual(low.verdict, "SLOW");
  assert.strictEqual(ctx.kboTeams[0].fanRatio, 62, "보상선수 대박 시 영입 구단 팬심 +2");
});

check("T7 주장 선수단 투표 — 투표 선출(사기+5)과 단장 지명(APPOINT)", () => {
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  ctx.currentYear = 2027;
  const kia = ctx.getTeam("KIA");
  const resVote = GM.Extensions.electTeamCaptain(ctx, "KIA", { mode: "VOTE" });
  assert.strictEqual(resVote.ok, true);
  assert.strictEqual(kia.captainId, resVote.winner.id);
  assert.strictEqual(kia.captainMethod, "VOTE");
  assert(Array.isArray(resVote.ballots) && resVote.ballots.length >= 2, "후보 투표 집계표가 필요합니다");

  // 다음 시즌 단장 지명 테스트
  ctx.currentYear = 2028;
  const target = kia.roster1G.find((p) => p && p.nationality === "KOR" && p.id !== resVote.winner.id);
  const resApp = GM.Extensions.electTeamCaptain(ctx, "KIA", { mode: "APPOINT", candidateId: target.id });
  assert.strictEqual(resApp.ok, true);
  assert.strictEqual(kia.captainId, target.id);
  assert.strictEqual(kia.captainMethod, "APPOINT");
});

if (fails) {
  console.error(`stove-remaining-7: ${fails} failed`);
  process.exit(1);
}
console.log("stove-remaining-7: all passed");
