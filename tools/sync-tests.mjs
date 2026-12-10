#!/usr/bin/env node
/**
 * index.html + tests/suites.js -> tests/verify.html (브라우저 검증 페이지, 생성물)
 *
 * 사용:
 *   node tools/sync-tests.mjs           갱신
 *   node tools/sync-tests.mjs --check   최신 여부 검사 (CI)
 *
 * 왜 생성물인가: verify.html 을 index.html 의 수기 복제본으로 두면 UI 변경(반응형·aria·모듈 추가)이
 * 따라오지 않아 "거짓 화면"을 검증하게 된다. 실측 드리프트(2026-10-23): @media 761~980px 누락,
 * aria-label 추가 이전 body, gm-ai-gm.js 미로드.
 *
 * 변환(딱 3가지):
 *   1) src/gm-*.js  -> ../src/gm-*.js        (tests/ 기준 상대경로)
 *   2) <!doctype html> 뒤에 [생성물] 주석 삽입
 *   3) </body> 직전에 <script src="suites.js"></script> 삽입
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const indexPath = path.join(ROOT, "index.html");
const outPath = path.join(ROOT, "tests", "verify.html");
const tagRe = /<script src="src\/(gm-[a-z0-9-]+\.js)"><\/script>/g;
const MARKER = "<!-- [생성물] index.html + tests/suites.js 에서 생성 (node tools/sync-tests.mjs). 직접 편집 금지. -->\n";

function generate() {
  const html = fs.readFileSync(indexPath, "utf8");
  let count = 0;
  let out = html.replace(tagRe, (_full, name) => {
    const filePath = path.join(ROOT, "src", name);
    if (!fs.existsSync(filePath)) {
      console.error(`참조된 모듈이 없습니다: src/${name}`);
      process.exit(1);
    }
    count += 1;
    return `<script src="../src/${name}"></script>`;
  });
  if (count === 0) {
    console.error("src/gm-*.js script 태그를 찾지 못했습니다. index.html 을 확인하세요.");
    process.exit(1);
  }
  out = out.replace(/^<!doctype html>\n/i, (m) => m + MARKER);
  if ((out.match(/<\/body>/g) || []).length !== 1) {
    console.error("</body> 가 정확히 1개가 아닙니다. index.html 을 확인하세요.");
    process.exit(1);
  }
  out = out.replace("</body>", '  <script src="suites.js"></script>\n</body>');
  return { out, count };
}

const { out, count } = generate();
if (process.argv.includes("--check")) {
  const current = fs.existsSync(outPath) ? fs.readFileSync(outPath, "utf8") : null;
  if (current === out) {
    console.log(`check: tests/verify.html 이 index.html·suites.js 와 일치합니다 (${Buffer.byteLength(out)} bytes, ${count} modules)`);
  } else {
    console.error("check: tests/verify.html 이 오래됐습니다. `node tools/sync-tests.mjs` 로 갱신하세요.");
    process.exit(2);
  }
} else {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, out, "utf8");
  console.log(`synced tests/verify.html (${Buffer.byteLength(out)} bytes, ${count} modules)`);
}
