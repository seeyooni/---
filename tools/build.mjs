#!/usr/bin/env node
/**
 * src/*.js + index.html -> dist/kbo-gm.html (오프라인 배포용 단일 파일)
 *
 * 사용:
 *   node tools/build.mjs                  빌드 (dist/kbo-gm.html 갱신)
 *   node tools/build.mjs --check          갱신 없이 "dist 가 src 와 일치하는지" 검사
 *   node tools/build.mjs --check-legacy   분리 이전 모놀리스와 바이트 동일성 (분리 증명용, 1회성)
 *
 * 원리:
 *   index.html 의 classic script 태그(<script src="src/gm-x.js"></script>)를
 *   원래의 인라인 형태(<script> + 주석 + 본문 + </script>)로 되돌려 순서대로 연결한다.
 *   src 파일 끝의 개행 1개는 인라인 연결 시 제거한다(원본과 동일한 결과 보장).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const indexPath = path.join(ROOT, "index.html");
const outPath = path.join(ROOT, "dist", "kbo-gm.html");
const legacyPath = path.join(ROOT, "legacy", "kbo-gm.monolith.html");

const html = fs.readFileSync(indexPath, "utf8");
const tagRe = /<script src="src\/(gm-[a-z0-9-]+\.js)"><\/script>/g;

let count = 0;
const built = html.replace(tagRe, (_full, name) => {
  const code = fs.readFileSync(path.join(ROOT, "src", name), "utf8").replace(/\n$/, "");
  count += 1;
  return "<script>" + "/* " + name + " */" + "\n" + code + "\n" + "</script>";
});

if (count !== 22) {
  console.error(`script 태그를 ${count}개 찾았습니다 (22개 기대). index.html 을 확인하세요.`);
  process.exit(1);
}

// --check: 갱신하지 않고 "dist 가 src 와 동기인지"만 본다.
// (분리 이후에는 src 를 고치는 것이 정상이므로, 옛 모놀리스와의 비교는 --check-legacy 로 분리했다)
if (process.argv.includes("--check")) {
  const current = fs.existsSync(outPath) ? fs.readFileSync(outPath, "utf8") : null;
  if (current === built) {
    console.log(`check: dist/kbo-gm.html 이 src 와 일치합니다 (${Buffer.byteLength(built)} bytes, ${count} modules)`);
  } else {
    console.error("check: dist/kbo-gm.html 이 src 와 다릅니다. `node tools/build.mjs` 로 갱신하세요.");
    process.exit(2);
  }
} else {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, built, "utf8");
  console.log(`built ${path.relative(ROOT, outPath)} (${Buffer.byteLength(built)} bytes, ${count} modules)`);
}

if (process.argv.includes("--check-legacy") && fs.existsSync(legacyPath)) {
  const legacy = fs.readFileSync(legacyPath, "utf8");
  console.log(
    legacy === built
      ? "legacy check: 분리 이전 모놀리스와 바이트 동일"
      : "legacy check: 다름 (분리 이후 src 가 수정되었다면 정상)"
  );
}
