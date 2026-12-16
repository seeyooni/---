#!/usr/bin/env node
/**
 * 단위 테스트 일괄 실행기 — 의존성 0
 *   npm test   /   node tools/run-tests.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TEST_DIR = path.join(ROOT, "tests");
const files = fs.readdirSync(TEST_DIR).filter((f) => f.endsWith("-test.js")).sort();

let passed = 0;
let failed = 0;
for (const f of files) {
  const res = spawnSync(process.execPath, [path.join(TEST_DIR, f)], { cwd: ROOT, encoding: "utf8" });
  if (res.status === 0) {
    passed += 1;
    console.log(`PASS: ${f}`);
  } else {
    failed += 1;
    console.error(`FAIL: ${f}`);
    const tail = `${res.stdout || ""}\n${res.stderr || ""}`.trim().split("\n").slice(-10).join("\n");
    if (tail) console.error(tail);
    if (process.env.GITHUB_ACTIONS && tail) {
      const detail = tail.split("\n").find((l) => /FAIL|AssertionError|Error:/.test(l)) || tail.split("\n")[0];
      console.log(`::error title=${f}::${detail.replace(/%/g, "%25")}`);
    }
  }
}

console.log(`\nUnit tests: ${passed} passed, ${failed} failed (total ${files.length})`);
process.exit(failed > 0 ? 1 : 0);
