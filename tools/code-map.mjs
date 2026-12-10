#!/usr/bin/env node
/**
 * 코드 지도 생성기 — 의존성 0
 *
 *   node tools/code-map.mjs        docs/CODE-MAP.md 생성
 *
 * src/*.js 를 스캔해 모듈별 (줄 수 · KBO_GM 네임스페이스 · 최상위 심볼 목록)을 뽑는다.
 * 목적: 인수인계 문서가 파일·함수를 **심볼로** 가리킬 수 있게 한다.
 * (과거 인수인계가 줄 번호를 써서 파일이 바뀌자 즉시 무효가 된 문제를 없앤다)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "docs", "CODE-MAP.md");

// index.html 의 script 순서 = 로드 순서 = 모듈 간 의존 순서
const indexHtml = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const order = [...indexHtml.matchAll(/<script src="src\/(gm-[a-z0-9-]+\.js)"><\/script>/g)].map((m) => m[1]);

/**
 * 모듈이 KBO_GM 아래 어디에 붙는지. 실제 부착문만 보고 판단한다(추측하지 않는다).
 *  - Object.assign(..., api/simApi/weeklyApi)  → KBO_GM.* (root)
 *  - { X: xModule } / { X: xApi }              → KBO_GM.X
 *  - KBO_GM.X = Object.assign(...)              → KBO_GM.X
 */
function detectNamespace(code) {
  const parts = [];
  if (
    /Object\.assign\([^\n]*KBO_GM[^\n]*\|\|[ \t]*\{\}[ \t]*,[ \t]*\w+Api/.test(code) ||
    /globalThis\.KBO_GM[ \t]*=[ \t]*api\b/.test(code)
  ) {
    parts.push("KBO_GM.*");
  }
  // { X: xModule } 형태 (gm-setup 처럼 여러 키가 섞여도 '모듈값' 키만 잡는다)
  for (const m of code.matchAll(/([A-Za-z_$][\w$]*)[ \t]*:[ \t]*\w+Module[ \t]*[,}]/g)) parts.push("KBO_GM." + m[1]);
  for (const m of code.matchAll(/\{[ \t]*([A-Za-z_$][\w$]*)[ \t]*:[ \t]*\w+Api[ \t]*\}/g)) parts.push("KBO_GM." + m[1]);
  // UMD 방식: Object.assign(globalThis.KBO_GM || {}, { AIGM: mod })
  for (const m of code.matchAll(/Object\.assign\([^\n]*KBO_GM[^\n]*,[ \t]*\{[ \t]*([A-Za-z_$][\w$]*)[ \t]*:[ \t]*\w+[ \t]*\}\)/g)) parts.push("KBO_GM." + m[1]);
  for (const m of code.matchAll(/KBO_GM\.([A-Za-z_$][\w$]*)[ \t]*=[ \t]*(?:Object\.assign|\{)/g)) parts.push("KBO_GM." + m[1]);
  // 별칭 방식: const GM = window.KBO_GM; / const GM = (root.KBO_GM = ...); ... GM.UI = { ... }
  const alias = code.match(/(?:const|let|var)[ \t]+([A-Za-z_$][\w$]*)[ \t]*=[ \t]*\(?(?:window|global|globalThis|root)\.KBO_GM\b/);
  if (alias) {
    const re = new RegExp("\\b" + alias[1] + "\\.([A-Za-z_$][\\w$]*)[ \\t]*=[ \\t]*(?:Object\\.assign|\\{)", "g");
    for (const m of code.matchAll(re)) parts.push("KBO_GM." + m[1]);
  }
  return parts.length ? [...new Set(parts)].join(" + ") : "— (전역 노출 없음)";
}

/** 최상위(들여쓰기 2칸) 선언만 심볼로 본다. async function 도 포함한다. */
function detectSymbols(code) {
  const re = /^ {2}(?:async\s+)?(function|class|const|let)\s+([A-Za-z_$][\w$]*)/gm;
  const out = [];
  let m;
  while ((m = re.exec(code))) out.push({ kind: m[1], name: m[2] });
  return out;
}

const modules = order.map((name) => {
  const code = fs.readFileSync(path.join(ROOT, "src", name), "utf8");
  return { name, lines: code.split("\n").length, ns: detectNamespace(code), symbols: detectSymbols(code) };
});

const totalLines = modules.reduce((s, m) => s + m.lines, 0);
const totalSymbols = modules.reduce((s, m) => s + m.symbols.length, 0);

const md = [];
md.push("# 코드 지도 (CODE-MAP)");
md.push("");
md.push("> ⚠️ **자동 생성 파일입니다. 직접 편집하지 마세요.** — `npm run codemap` 으로 갱신합니다.");
md.push("> 문서에서 코드를 가리킬 때는 **줄 번호 대신 `모듈 › 심볼`** 을 쓰세요. 줄 번호는 금방 무효가 됩니다.");
md.push("");
md.push(`로드 순서는 \`index.html\` 의 script 태그 순서와 같습니다. 총 **${modules.length}개 모듈 / ${totalLines.toLocaleString()}줄 / ${totalSymbols}개 최상위 심볼**.`);
md.push("");
md.push("## 요약");
md.push("");
md.push("| # | 모듈 | 줄 수 | KBO_GM 네임스페이스 | 심볼 수 |");
md.push("|---|---|---|---|---|");
modules.forEach((m, i) => md.push(`| ${i + 1} | \`src/${m.name}\` | ${m.lines.toLocaleString()} | \`${m.ns}\` | ${m.symbols.length} |`));
md.push("");
md.push("## 모듈별 심볼");
md.push("");
for (const m of modules) {
  md.push(`### \`src/${m.name}\`  (${m.lines.toLocaleString()}줄 · \`${m.ns}\`)`);
  md.push("");
  const byKind = { function: [], class: [], const: [], let: [] };
  m.symbols.forEach((s) => byKind[s.kind].push(s.name));
  if (byKind.class.length) md.push(`- **class**: ${byKind.class.map((n) => `\`${n}\``).join(", ")}`);
  if (byKind.function.length) md.push(`- **function**: ${byKind.function.map((n) => `\`${n}\``).join(", ")}`);
  if (byKind.const.length) md.push(`- **const**: ${byKind.const.map((n) => `\`${n}\``).join(", ")}`);
  if (byKind.let.length) md.push(`- **let**: ${byKind.let.map((n) => `\`${n}\``).join(", ")}`);
  md.push("");
}

fs.writeFileSync(OUT, md.join("\n"), "utf8");
console.log(`code-map: docs/CODE-MAP.md 생성 — ${modules.length}개 모듈 / ${totalLines.toLocaleString()}줄 / ${totalSymbols}개 심볼`);
for (const m of modules) console.log(`  ${m.name.padEnd(20)} ${String(m.lines).padStart(6)}줄  ${String(m.symbols.length).padStart(4)}심볼  ${m.ns}`);
