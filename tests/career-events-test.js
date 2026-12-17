// 통산 기록 집계 회귀 테스트 — 새 이벤트 기록이 시즌 아카이브 합산에서 소실되면 안 된다.
import assert from "node:assert";
import { loadGM, mulberry32 } from "./_lib.js";

const GM = loadGM();
const ctx = GM.Setup.createNewGameContext({ userTeamId: "KIA", rng: mulberry32(2026) });
const batter = ctx.getTeam("KIA").roster1G.find((p) => p.type === "batter");
batter.career = [{ year: 2025, rec: { g: 1, pa: 5, ab: 3, h: 1, bb: 0, hbp: 1, sf: 1, sh: 0, pb: 0, sb2: 1, sb3: 1, ds: 1, e: 2, po: 10, a: 3, csDef: 1, sbAllowed: 2 } }];
const bat = GM.Legacy.careerTotals(batter, { includeCurrent: false }).bat;
assert.strictEqual(bat.hbp, 1, "통산 HBP가 누락됨");
assert.strictEqual(bat.sf, 1, "통산 SF가 누락됨");
assert.strictEqual(bat.sb2, 1, "통산 2루 도루가 누락됨");
assert.strictEqual(bat.sb3, 1, "통산 3루 도루가 누락됨");
assert.strictEqual(bat.ds, 1, "통산 더블스틸이 누락됨");
assert.strictEqual(bat.e, 2, "통산 실책이 누락됨");
assert.strictEqual(bat.po, 10, "통산 자살이 누락됨");
assert.strictEqual(bat.a, 3, "통산 보살이 누락됨");
assert.strictEqual(bat.csDef, 1, "통산 도루 저지가 누락됨");
assert.strictEqual(bat.sbAllowed, 2, "통산 도루 허용이 누락됨");
assert.strictEqual(bat.obp, 0.4, `통산 OBP 계산 오류: ${bat.obp} (기대 0.400)`);

const pitcher = ctx.getTeam("KIA").roster1G.find((p) => p.type === "pitcher");
pitcher.career = [{ year: 2025, rec: { g: 1, ip: 1, hbp: 1, wp: 2, bk: 1, bs: 1, qs: 1, cg: 1, sho: 1 } }];
const pit = GM.Legacy.careerTotals(pitcher, { includeCurrent: false }).pit;
assert.strictEqual(pit.hbp, 1, "통산 투수 HBP가 누락됨");
assert.strictEqual(pit.wp, 2, "통산 WP가 누락됨");
assert.strictEqual(pit.bk, 1, "통산 BK가 누락됨");
assert.strictEqual(pit.bs, 1, "통산 블론세이브가 누락됨");
assert.strictEqual(pit.qs, 1, "통산 QS가 누락됨");
assert.strictEqual(pit.cg, 1, "통산 완투가 누락됨");
assert.strictEqual(pit.sho, 1, "통산 완봉이 누락됨");
console.log("ALL PASS");
