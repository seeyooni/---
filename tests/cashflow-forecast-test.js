import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tests = [];
const test = (name, fn) => tests.push({ name, fn });

function loadGM() {
  const sandbox = { window: {}, globalThis: null, console };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  for (const file of [
    "gm-schema.js", "gm-match-sim.js", "gm-weekly-sim.js", "gm-draft.js",
    "gm-offseason.js", "gm-spring-camp.js", "gm-extensions.js", "gm-national-team.js",
    "gm-setup.js", "gm-economy.js", "gm-frontoffice.js", "gm-dept-heads.js", "gm-retro.js"
  ]) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, "src", file), "utf8"), sandbox, { filename: file });
  }
  return sandbox.KBO_GM;
}

test("1. 12개월 전망은 실제 24주 운영비·고정 이벤트·중계권을 반영하고 상태를 바꾸지 않는다", () => {
  const GM = loadGM();
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  const team = ctx.getUserTeam();
  ctx.currentDate = "2027-01-01";
  ctx.currentYear = 2027;
  const before = team.budget;
  const forecast = GM.Economy.buildMonthlyCashflowForecast(ctx, team);
  assert.equal(team.budget, before);
  assert.equal(forecast.months.length, 12);
  assert.equal(forecast.months.reduce((sum, m) => sum + m.weeks, 0), 24);
  assert.equal(forecast.months[1].items.find((x) => x.label.includes("스프링캠프")).amount, 22000);
  assert.ok(forecast.months[8].items.some((x) => x.label.includes("신인 계약금")));
  assert.equal(forecast.months[2].mediaRevenue, 360000, "2027년 중계권 144억의 1/4");
  assert.ok(forecast.months.every((m) => Number.isFinite(m.available)));
});

test("2. 시즌 중간에는 지나간 정산을 제외하고 UI는 월별 지출·수입·잔액을 표시한다", () => {
  const GM = loadGM();
  const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", autoSave: false });
  ctx.currentDate = "2027-04-10";
  ctx.currentYear = 2027;
  GM.Extensions.processDailyMilitaryService(ctx, 160); // 12/7 입대 예정 3명 포함 — 개막 후 실제 상무 인원 반영
  const forecast = GM.Economy.buildMonthlyCashflowForecast(ctx, ctx.getUserTeam());
  assert.equal(forecast.months[0].key, "2027-04");
  assert.equal(forecast.months[0].weeks, 3, "4/11·18·25 정산만 남음");
  // KIA 실제 상무 4명 × 군보류수당 월 상한 1,200만원 = 4,800만원
  assert.equal(forecast.months[0].expense, 3 * Math.round(3060000 / 24) + 4800);
  const ui = fs.readFileSync(path.join(ROOT, "src", "gm-ui.js"), "utf8");
  assert.ok(ui.includes("향후 12개월 자금 수지 전망"));
  assert.ok(ui.includes("monthlyCashflowHtml(cashflow)"));
});

let failed = 0;
for (const { name, fn } of tests) {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`FAIL ${name}\n${error.stack || error}`);
  }
}
if (failed) process.exitCode = 1;
