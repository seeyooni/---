import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert";

const sandbox = {
  console, Math, Date, Number, String, Boolean, Array, Object, JSON, Map, Set, RegExp, Error,
  parseInt, parseFloat, isNaN, isFinite
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

for (const f of ["src/gm-schema.js", "src/gm-setup.js", "src/gm-match-sim.js", "src/gm-draft.js", "src/gm-extensions.js"]) {
  vm.runInContext(fs.readFileSync(f, "utf8"), sandbox, { filename: f });
}

const GM = sandbox.KBO_GM;
const ctx = GM.Setup.createNewGameContext({ userTeamId: "KIA", seed: 2026 });

// 1. 10개 구단 로스터 존재 및 평균 OVR 밸런스 범위(70~79) — 12/7 입대 예정자는 입대일까지 1군에 유지된다
const EXPECTED_1G = {};
assert.strictEqual(ctx.kboTeams.length, 10, "10 teams required");
for (const t of ctx.kboTeams) {
  assert.strictEqual(t.roster1G.length, EXPECTED_1G[t.id] || 29, `${t.id} 1군 인원이 실제 상무 차출과 맞지 않음`);
  const avg = t.roster1G.reduce((s, p) => s + p.getTrueOvr(), 0) / t.roster1G.length;
  assert(avg >= 70 && avg <= 79, `${t.id} avg OVR out of calibrated range: ${avg.toFixed(1)}`);
}

// 2. 2026 주요 타이틀홀더/스타 능력치 및 나이 검증
const findPlayer = (teamId, name) => ctx.getTeam(teamId).roster1G.find((p) => p.name === name);

const kimDoYoung = findPlayer("KIA", "김도영");
assert(kimDoYoung && kimDoYoung.age === 23 && kimDoYoung.getTrueOvr() >= 87, "KIA 김도영 MVP 스펙 오류");
const oller = findPlayer("KIA", "올러");
assert(oller && oller.age === 31 && oller.getTrueOvr() >= 82, "KIA 올러(윌러 오타 수정) 스펙 오류");

const gwakBin = findPlayer("DOO", "곽빈");
assert(gwakBin && gwakBin.age === 27 && gwakBin.getTrueOvr() >= 85, "DOO 곽빈 스펙 오류");

const guJaWook = findPlayer("SAM", "구자욱");
assert(guJaWook && guJaWook.age === 33 && guJaWook.getTrueOvr() >= 85, "SAM 구자욱 스펙 오류");
const wonTaeIn = findPlayer("SAM", "원태인");
assert(wonTaeIn && wonTaeIn.age === 26 && wonTaeIn.getTrueOvr() >= 80, "SAM 원태인 스펙 오류");

const austin = findPlayer("LG", "오스틴");
assert(austin && austin.age === 33 && austin.getTrueOvr() >= 85, "LG 오스틴 스펙 오류");
const sonJuYoung = findPlayer("LG", "손주영");
assert(sonJuYoung && sonJuYoung.age === 28 && sonJuYoung.getTrueOvr() >= 78, "LG 손주영 스펙 오류");

const koYoungPyo = findPlayer("KT", "고영표");
assert(koYoungPyo && koYoungPyo.age === 35 && koYoungPyo.getTrueOvr() >= 83, "KT 고영표 스펙 오류");
const hilliard = findPlayer("KT", "힐리어드");
assert(hilliard && hilliard.age === 32 && hilliard.getTrueOvr() >= 82, "KT 힐리어드 스펙 오류");

const heoInSeo = findPlayer("HAN", "허인서");
assert(heoInSeo && heoInSeo.age === 23 && heoInSeo.getTrueOvr() >= 76, "HAN 신인왕 허인서 스펙 오류");
const moonDongJu = findPlayer("HAN", "문동주");
assert(moonDongJu && moonDongJu.age === 23 && moonDongJu.getTrueOvr() >= 75 && moonDongJu.potential >= 90, "HAN 문동주 스펙 오류");

const anWooJin = findPlayer("KIW", "안우진");
assert(anWooJin && anWooJin.age === 27 && anWooJin.getTrueOvr() >= 85, "KIW 안우진 스펙 오류");

// 3. 동명이인 구분 검증 (KT 최원준 외야수 vs DOO 최원준(B) 선발투수, SSG 아빌라 vs HAN 화이트)
const ktChoi = findPlayer("KT", "최원준");
const dooChoi = findPlayer("DOO", "최원준(B)");
assert(ktChoi && ktChoi.type === "batter" && ktChoi.age === 29 && ktChoi.getTrueOvr() >= 79, "KT 최원준(타자) 오류");
assert(dooChoi && dooChoi.type === "pitcher" && dooChoi.age === 32 && dooChoi.getTrueOvr() >= 74, "DOO 최원준(B)(투수) 오류");

const ssgAvila = findPlayer("SSG", "아빌라");
const hanWhite = findPlayer("HAN", "화이트");
assert(ssgAvila && ssgAvila.age === 29 && ssgAvila.getTrueOvr() >= 85, "SSG 교체 에이스 아빌라 스펙 오류");
assert(hanWhite && hanWhite.age === 27, "HAN 화이트 스펙 오류");

// 4. 주요 선수 투타 방향(throws/bats) 실명 검증
const ryu = findPlayer("HAN", "류현진");
const kwang = findPlayer("SSG", "김광현");
const yang = findPlayer("KIA", "양현종");
const hong = findPlayer("LG", "홍창기");
const reyes = findPlayer("LOT", "레이예스");
const kimJuWon = findPlayer("NC", "김주원");
assert(ryu && ryu.throws === "L" && ryu.bats === "R", "HAN 류현진 좌투우타 오류");
assert(kwang && kwang.throws === "L" && kwang.bats === "L", "SSG 김광현 좌투좌타 오류");
assert(yang && yang.throws === "L" && yang.bats === "L", "KIA 양현종 좌투좌타 오류");
assert(guJaWook.throws === "R" && guJaWook.bats === "L", "SAM 구자욱 우투좌타 오류");
assert(hong && hong.throws === "R" && hong.bats === "L", "LG 홍창기 우투좌타 오류");
assert(reyes && reyes.throws === "R" && reyes.bats === "S", "LOT 레이예스 우투양타 오류");
assert(kimJuWon && kimJuWon.throws === "R" && kimJuWon.bats === "S", "NC 김주원 우투양타 오류");
assert(kimDoYoung.throws === "R" && kimDoYoung.bats === "R", "KIA 김도영 우투우타 오류");
assert(ktChoi.throws === "R" && ktChoi.bats === "L" && dooChoi.throws === "R" && dooChoi.bats === "R", "최원준 동명이인 투타 구분 오류");

// 5. 멀티포지션(subPos) 실명 반영 및 규약(주포지션/C/DH 제외) 검증
for (const t of ctx.kboTeams) {
  for (const p of t.roster1G) {
    if (p.type !== "batter") continue;
    assert(Array.isArray(p.subPos), `${t.id}:${p.name} subPos must be array`);
    assert(!p.subPos.includes(p.pos), `${t.id}:${p.name} subPos must not include primary pos`);
    assert(!p.subPos.includes("C") && !p.subPos.includes("DH"), `${t.id}:${p.name} subPos must not include C or DH`);
  }
}
const castro = findPlayer("KIA", "카스트로");
const guBonHyeok = findPlayer("LG", "구본혁");
const moonBoGyeong = findPlayer("LG", "문보경");
const kangBaekHo = findPlayer("HAN", "강백호");
const kimHwiJip = findPlayer("NC", "김휘집");
const choiJeong = findPlayer("SSG", "최정");
const choiHyeongWoo = findPlayer("SAM", "최형우");
assert(castro && castro.subPos.includes("2B") && castro.subPos.includes("LF") && castro.subPos.includes("RF"), "KIA 카스트로 멀티포지션(2B/LF/RF) 누락");
assert(guBonHyeok && guBonHyeok.subPos.includes("3B") && guBonHyeok.subPos.includes("2B"), "LG 구본혁 내야 유틸리티 누락");
assert(moonBoGyeong && moonBoGyeong.subPos.includes("1B"), "LG 문보경 1B 부포지션 누락");
assert(kimDoYoung.subPos.includes("SS"), "KIA 김도영 SS 부포지션 누락");
assert(kangBaekHo && kangBaekHo.subPos.includes("1B") && kangBaekHo.subPos.includes("RF"), "HAN 강백호 1B/RF 부포지션 누락");
assert(kimHwiJip && kimHwiJip.subPos.includes("3B") && kimHwiJip.subPos.includes("SS"), "NC 김휘집 3B/SS 부포지션 누락");
assert(choiJeong && choiJeong.subPos.length === 0, "SSG 최정 단일 3B 오류");
assert(choiHyeongWoo && choiHyeongWoo.subPos.length === 0, "SAM 최형우 단일 DH 오류");
assert(austin.subPos.length === 0, "LG 오스틴 단일 1B 오류");

// 5-1. [2026 실측] 템플릿 슬롯과 실제 주포지션이 다른 야수 보정값 고정
const posFixes = [
  ["SAM", "박승규", "LF"], ["SAM", "전병우", "3B"], ["SAM", "김성윤", "RF"],
  ["HAN", "채은성", "1B"], ["NC", "손아섭", "RF"],
  ["KIA", "카스트로", "1B"], ["KIA", "나성범", "RF"]
];
for (const [tid, nm, expected] of posFixes) {
  const p = findPlayer(tid, nm);
  assert(p && p.pos === expected, `${tid}:${nm} 실제 주포지션 ${expected} 반영 실패 (현재 ${p && p.pos})`);
}
const kimKyuSeong = ctx.kboTeams.find((x) => x.id === "KIA").roster2G.find((p) => p.name === "김규성");
assert(!kimKyuSeong || ["1B", "3B", "SS"].every((s) => kimKyuSeong.subPos.includes(s)), "KIA 김규성 내야 전 포지션 누락");

// 6. [A안] 영건 FA 이탈 방지 · 38+ 베테랑 군입대 방지 · 왕옌청 TWN 국적 · 6개 구단 국내 주전 선발 라인업 포함 검증
const youngStars = [
  ["KIA", "김도영"], ["HAN", "문동주"], ["DOO", "김택연"],
  ["HAN", "허인서"], ["KT", "박영현"], ["HAN", "김서현"]
];
for (const [tid, nm] of youngStars) {
  const p = findPlayer(tid, nm);
  assert(p && p.faYears <= 4, `${tid}:${nm} young star faYears too high: ${p && p.faYears}`);
}
for (const t of ctx.kboTeams) {
  for (const p of t.roster1G) {
    if (p.nationality === "KOR" && !p.isAsianQuarter && p.age >= 27) {
      assert(
        p.militaryStatus === "COMPLETED" || p.militaryStatus === "EXEMPT",
        `${t.id}:${p.name}(${p.age}세) must be military COMPLETED or EXEMPT, got ${p.militaryStatus}`
      );
    }
  }
}
// 2026-11 실제 병역(나고야·항저우 AG 면제 / 군필 / 미필) 및 2027 FA 승인 22명 검증
assert.strictEqual(findPlayer("KIA", "김도영").militaryStatus, "EXEMPT", "김도영 나고야AG 면제");
assert.strictEqual(findPlayer("SAM", "배찬승").militaryStatus, "EXEMPT", "배찬승 나고야AG 면제");
assert.strictEqual(findPlayer("KT", "소형준").militaryStatus, "EXEMPT", "소형준 나고야AG 면제");
assert.strictEqual(findPlayer("KT", "안현민").militaryStatus, "COMPLETED", "안현민 군필");
assert.strictEqual(findPlayer("HAN", "허인서").militaryStatus, "COMPLETED", "허인서 상무 전역 군필");
const jungHaeYoung = ctx.getTeam("KIA").getAllPlayers().find((p) => p.name === "정해영");
assert(jungHaeYoung && jungHaeYoung.pendingEnlistDate === "2026-12-07" && jungHaeYoung.militaryStatus === "UNFULFILLED", "정해영은 입대일(12/7) 전까지 로스터 유지");
assert.strictEqual(findPlayer("DOO", "김택연").militaryStatus, "UNFULFILLED", "김택연 미필");
const fa22 = ctx.kboTeams.flatMap((t) => t.roster1G.filter((p) => p.fa2026Eligible));
assert.strictEqual(fa22.length, 22, `2026-11 FA 승인 선수 22명이어야 함 (got ${fa22.length})`);
assert.strictEqual(findPlayer("SAM", "구자욱").fa2026Grade, "A", "구자욱 A등급");
assert.strictEqual(findPlayer("SAM", "원태인").fa2026Grade, "A", "원태인 A등급");
assert.strictEqual(findPlayer("DOO", "양의지").fa2026Grade, "C", "양의지 C등급");
assert.strictEqual(findPlayer("KT", "김민혁").fa2026Grade, "A", "KT 김민혁 A등급");
const wang = findPlayer("HAN", "왕옌청");
assert(wang && wang.nationality === "TWN", `HAN 왕옌청 nationality must be TWN, got ${wang && wang.nationality}`);

// 외국인 포지션 겹침 5개 구단 국내 주전 + HAN 핵심(강백호·페라자·문현빈)이 buildMatchLineup에 모두 포함되는지 검증
const starterChecks = [
  // 윤동희는 2024 .293 -> 2025 .282 -> 2026 308PA .231 하향 — 실제처럼 장두성(102G .285)이 라인업 선호
  ["LOT", "장두성"], ["KIA", "김선빈"], ["DOO", "정수빈"],
  // 배정대는 통산 .258이나 2026 129PA .214로 하향 — 실제처럼 4번째 외야수로 밀려나므로 김현수(142G .286)로 대체
  // 서호철은 2025 .266 -> 2026 159PA .206 하향 — 실제처럼 최정원(120G .262)이 3루 선호
  ["NC", "최정원"], ["KT", "김현수"], ["HAN", "강백호"], ["HAN", "문현빈"]
];
for (const [tid, nm] of starterChecks) {
  const team = ctx.getTeam(tid);
  const lineup = GM.buildMatchLineup(team, "2026-04-01");
  const names = (lineup.lineup || lineup.batters || []).map((x) => (x.player ? x.player.name : x.name));
  assert(names.includes(nm), `${tid} ${nm} must be in starting lineup (got: ${names.join(",")})`);
}

// 7. 감독·코치단 영입 요청 & 신인 드래프트 제안 검증
const staffProp = GM.Extensions.getCoachingStaffProposals(ctx, "SAM");
assert(staffProp && Array.isArray(staffProp.acquisitionRequests) && staffProp.acquisitionRequests.length === 3, "감독·투수코치·타격코치 영입 요청 3건이어야 함");
assert(staffProp.acquisitionRequests.every((r) => r.speaker && r.pos && r.targetProfile), "영입 요청 필수 필드 누락");
assert.strictEqual(new Set(staffProp.acquisitionRequests.map((r) => r.pos)).size, 3, "감독·투수코치·타격코치 영입 요청 포지션이 중복되면 안 됨");
assert(staffProp.draftProposal && staffProp.draftProposal.priorityPositions.length === 3, "신인 드래프트 우선 포지션 3건이어야 함");
assert(staffProp.draftProposal.roundPlan.length === 3 && staffProp.draftProposal.coachNotes.length === 3, "드래프트 라운드 계획·코치 코멘트 누락");
assert(staffProp.draftProposal.coachNotes.every((n) => !n.text.includes("타자을")), "조사 오타(타자을) 없어야 함");
const r1Pos = staffProp.acquisitionRequests[0].pos;
const resp1 = GM.Extensions.respondCoachingStaffProposal(ctx, "SAM", r1Pos, "ACCEPTED");
assert(resp1 && resp1.ok && resp1.decision === "ACCEPTED", "코치단 영입 요청 수락 응답 정상 처리되어야 함");
const respDup = GM.Extensions.respondCoachingStaffProposal(ctx, "SAM", r1Pos, "DEFERRED");
assert(respDup && !respDup.ok, "동일 포지션 중복 응답은 차단되어야 함");

console.log("ALL 2026 ROSTER & RATINGS TESTS PASSED (7/7)");
