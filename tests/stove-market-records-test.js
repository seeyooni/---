// 스토브리그 기록 3종 — FA 총액 트래커 · 연봉 기록 · 대형 FA 입단식 (TDD)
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

const eok = (m) => (m / 10000).toFixed(1) + "억";

check("T1 스토브 FA 총액은 같은 스토브 시즌 레코드만 합산한다", () => {
  const ctx = {
    currentYear: 2026,
    currentDate: "2026-12-13",
    faSignedHistory: [
      { date: "2026-11-20", totalAmount: 1000000 },
      { date: "2026-12-10", totalAmount: 2000000 },
      { date: "2026-01-10", totalAmount: 9000000 }, // 지난 스토브(2026)
      { date: "2027-01-05", totalAmount: 500000 } // 같은 스토브(2027)
    ]
  };
  const t = GM.Offseason.getStoveFaTotals(ctx);
  assert.strictEqual(t.stoveYear, 2027);
  assert.strictEqual(t.count, 3);
  assert.strictEqual(t.totalManwon, 3500000);
  assert.strictEqual(t.lastDate, "2027-01-05");
  assert.strictEqual(t.isRecord, false);
  assert.strictEqual(t.gapManwon, 9890000 - 3500000);
});

check("T2 역대 기록(989억)을 넘으면 소식을 1회만 발행한다", () => {
  const ctx = { currentYear: 2026, currentDate: "2026-12-13", leagueNews: [], faSignedHistory: [] };
  const total = (m) => ctx.faSignedHistory.push({ date: "2026-12-01", totalAmount: m });
  total(9000000);
  assert.strictEqual(GM.Offseason.checkStoveFaRecord(ctx), null, "기록 미달인데 소식이 나왔습니다");
  total(1000000); // 1,000억 — 989억 경신
  const ev = GM.Offseason.checkStoveFaRecord(ctx);
  assert(ev, "기록 경신 이벤트가 없습니다");
  assert.match(ev.headline, /989억/);
  assert.match(ev.headline, new RegExp(eok(10000000)));
  assert.strictEqual(ctx.leagueNews.length, 1);
  assert.strictEqual(GM.Offseason.checkStoveFaRecord(ctx), null, "같은 스토브에서 중복 발행됐습니다");
  assert.strictEqual(ctx.leagueNews.length, 1);
});

check("T3 같은 연차 최고 연봉을 넘은 선수만 기록으로 잡는다", () => {
  const rows = [
    { player: { id: "a", name: "김도영", pos: "3B", kboSeasons: 6, salary: 80000 }, teamName: "광주 고양이즈" },
    { player: { id: "b", name: "경쟁자", pos: "SS", kboSeasons: 6, salary: 70000 }, teamName: "서울 쌍둥이즈" },
    { player: { id: "c", name: "베테랑", pos: "C", kboSeasons: 12, salary: 20000 }, teamName: "부산 갈매기즈" },
    { player: { id: "d", name: "동률", pos: "RF", kboSeasons: 6, salary: 75000 }, teamName: "수원 도깨비즈" }
  ];
  const rec = GM.Offseason.findSalaryRecords(rows, { 6: 75000, 12: 30000 });
  assert.strictEqual(rec.length, 1, `기록 2건 이상: ${rec.map((r) => r.name).join(",")}`);
  assert.strictEqual(rec[0].name, "김도영");
  assert.strictEqual(rec[0].seasons, 6);
  assert.strictEqual(rec[0].prevMax, 75000);
});

check("T4 3억 미만 연봉은 기록 소식으로 띄우지 않는다", () => {
  const rows = [{ player: { id: "x", name: "신인", pos: "CF", kboSeasons: 1, salary: 20000 }, teamName: "T" }];
  assert.strictEqual(GM.Offseason.findSalaryRecords(rows, { 1: 10000 }).length, 0);
});

check("T5 100억 이상 외부 FA 영입은 입단식·팬심·소식을 남긴다", () => {
  const ctx = { currentDate: "2026-12-10", leagueNews: [], faWelcomeEvents: [] };
  const team = { id: "SSG", name: "인천 물범즈", fanRatio: 50 };
  const ev = GM.Offseason.maybeHostFaWelcome(ctx, team, {
    playerId: "p1", playerName: "구자욱", pos: "RF", years: 8, totalAmount: 3080000, isRetention: false
  });
  assert(ev, "입단식 이벤트가 없습니다");
  assert.match(ev.message, /입단식/);
  assert.match(ev.message, /308\.0억/);
  assert.strictEqual(team.fanRatio, 53);
  assert.strictEqual(ctx.faWelcomeEvents.length, 1);
  assert.strictEqual(ctx.leagueNews.length, 1);
});

check("T6 잔류·소규모 계약은 입단식을 열지 않는다", () => {
  const ctx = { currentDate: "2026-12-10", leagueNews: [], faWelcomeEvents: [] };
  const team = { id: "SSG", name: "인천 물범즈", fanRatio: 50 };
  assert.strictEqual(
    GM.Offseason.maybeHostFaWelcome(ctx, team, { playerId: "p2", playerName: "잔류맨", years: 4, totalAmount: 3080000, isRetention: true }),
    null
  );
  assert.strictEqual(
    GM.Offseason.maybeHostFaWelcome(ctx, team, { playerId: "p3", playerName: "소규모", years: 2, totalAmount: 500000, isRetention: false }),
    null
  );
  assert.strictEqual(team.fanRatio, 50);
  assert.strictEqual(ctx.leagueNews.length, 0);
});

if (fails) {
  console.error(`stove-market-records: ${fails} failed`);
  process.exit(1);
}
console.log("stove-market-records: all passed");
