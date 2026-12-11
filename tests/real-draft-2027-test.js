import assert from "node:assert";
import { loadGM, mulberry32 } from "./_lib.js";

// 2027 KBO 신인드래프트 실제 지명 결과(삼성) 반영 검증
const GM = loadGM();
const ctx = GM.Setup.createGameContextSync({ userTeamId: "KIA", rng: mulberry32(2027) });
const SAM = ctx.getTeam("SAM");
assert(SAM, "삼성 구단이 없습니다");

const EXPECTED = [
  [1, 7, "김민훈", "SP", 18, 25000],
  [2, 17, "임영주", "SP", 22, 15000],
  [4, 37, "김용휘", "2B", 18, 8000],
  [5, 47, "차유주", "RP", 18, 7000],
  [6, 57, "김우경", "SS", 18, 6000],
  [7, 67, "황우영", "RP", 22, 5000],
  [8, 77, "원상윤", "SS", 21, 4000],
  [9, 87, "김다운", "RP", 23, 4000],
  [10, 97, "조승우", "C", 18, 3000],
  [11, 107, "서승환", "RF", 19, 3000]
];

const all = SAM.getAllPlayers();
const drafted = all.filter((p) => p.draftInfo && Number(p.draftInfo.year) === 2027);
assert.strictEqual(drafted.length, 10, `2027 지명자 10명이어야 함 (현재 ${drafted.length}명)`);
assert.strictEqual(drafted.reduce((s, p) => s + (p.signingBonus || 0), 0), 80000, "계약금 총액 8억 원");
assert.strictEqual(SAM.roster1G.some((p) => p.draftInfo && Number(p.draftInfo.year) === 2027), false, "신인은 1군이 아닌 2군/육성군에 배정");
assert(drafted.every((p) => p.acquiredVia && p.acquiredVia.type === "DRAFT"), "영입 경로는 DRAFT");

for (const [round, overall, name, pos, age, bonus] of EXPECTED) {
  const p = all.find((x) => x.name === name);
  assert(p, `${round}R ${name} 선수가 로스터에 없습니다`);
  assert.strictEqual(p.draftInfo.year, 2027, `${name} 드래프트 연도`);
  assert.strictEqual(p.draftInfo.round, round, `${name} 라운드`);
  assert.strictEqual(p.draftInfo.overallPick, overall, `${name} 전체순번`);
  assert.strictEqual(p.pos, pos, `${name} 포지션`);
  assert.strictEqual(p.age, age, `${name} 나이`);
  assert.strictEqual(p.signingBonus, bonus, `${name} 계약금`);
  assert.strictEqual(p.status, round <= 3 ? "2GUN" : "YUKSEONG", `${name} 배정`);
}

// 3라운드 지명권은 NC 이관 — 삼성 3R 지명자는 없어야 한다
assert(!drafted.some((p) => p.draftInfo.round === 3), "삼성 3라운드 지명자가 있으면 안 됨");

// 스카우팅 평가 반영 — 2026 시즌 성적·구단 지명 코멘트에서 드러난 강점이 능력치에 남아야 한다
const byName = (n) => all.find((p) => p.name === n);
assert(byName("김민훈").st.control >= 65, "김민훈 제구(고교 86K/9BB·최상위 커맨드 평가)가 반영돼야 함");
assert(byName("김민훈").st.velo <= 60, "김민훈은 강속구형이 아님(평균 140km대)");
assert(byName("임영주").st.velo >= 70, "임영주 최고 150km 구속이 반영돼야 함");
assert(byName("김용휘").st.contact >= 60 && byName("김용휘").st.power <= 45, "김용휘는 컨택형(88타수 삼진 1개)·비파워");
assert(byName("김우경").st.contact >= 60 && byName("김우경").st.defense >= 58, "김우경은 콘택트+안정 수비 유격수");
assert(byName("조승우").st.power >= 55, "조승우는 파워형 포수");
assert.strictEqual(byName("김민훈").potential, 90, "1R 김민훈 잠재력");
assert.strictEqual(byName("김용휘").potential, 84, "4R 김용휘 잠재력");
assert(drafted.every((p) => p.potential >= p.getTrueOvr()), "잠재력은 현재 전력 이상이어야 함");
assert(byName("차유주").pitches.some((x) => x.k === "CH"), "차유주 체인지업 보유");
assert(byName("임영주").pitches.some((x) => x.k === "SP"), "임영주 스플리터 보유");

// 정원 유지 (2군 30명 · 육성 8명) 및 유입 인원은 방출 시장으로
assert(SAM.roster2G.length <= 30, `2군 정원 초과: ${SAM.roster2G.length}명`);
assert(SAM.rosterDev.length <= 8, `육성 정원 초과: ${SAM.rosterDev.length}명`);
assert((ctx.releasedPool || []).some((p) => p.formerTeamId === "SAM"), "정리된 하위 전력이 방출 시장에 등재돼야 함");

console.log("PASS 2027 실제 신인드래프트(삼성) 10명 반영");

// ─────────────────────────── kt wiz 11명 ───────────────────────────
// KT는 매 라운드 5번째 지명권을 행사(1R 전체 5번) · 2026-10-06 전원 계약 완료 · 계약금 총 7억 4천만 원
const KT_EXPECTED = [
  [1, 5, "이승원", "SP", 18, 25000],
  [2, 15, "최지만", "1B", 35, 0],
  [3, 25, "김지율", "SP", 18, 10000],
  [4, 35, "최민상", "3B", 18, 8000],
  [5, 45, "김동영", "SS", 18, 7000],
  [6, 55, "김지민", "SP", 18, 6000],
  [7, 65, "최민영", "C", 18, 5000],
  [8, 75, "조영우", "SP", 22, 4000],
  [9, 85, "김단", "RP", 18, 3000],
  [10, 95, "안우석", "SS", 18, 3000],
  [11, 105, "이지효", "SS", 18, 3000]
];
const KT = ctx.getTeam("KT");
assert(KT, "kt 구단이 없습니다");
const ktAll = KT.getAllPlayers();
const ktDrafted = ktAll.filter((p) => p.draftInfo && Number(p.draftInfo.year) === 2027);
assert.strictEqual(ktDrafted.length, 11, `kt 2027 지명자 11명이어야 함 (현재 ${ktDrafted.length}명)`);
assert.strictEqual(ktDrafted.reduce((s, p) => s + (p.signingBonus || 0), 0), 74000, "kt 계약금 총액 7억 4천만 원");
assert.strictEqual(KT.roster1G.some((p) => p.draftInfo && Number(p.draftInfo.year) === 2027), false, "kt 신인도 1군이 아닌 2군/육성군 배정");

for (const [round, overall, name, pos, age, bonus] of KT_EXPECTED) {
  const p = ktAll.find((x) => x.name === name);
  assert(p, `kt ${round}R ${name} 선수가 로스터에 없습니다`);
  assert.strictEqual(p.draftInfo.round, round, `kt ${name} 라운드`);
  assert.strictEqual(p.draftInfo.overallPick, overall, `kt ${name} 전체순번`);
  assert.strictEqual(p.pos, pos, `kt ${name} 포지션`);
  assert.strictEqual(p.age, age, `kt ${name} 나이`);
  assert.strictEqual(p.signingBonus, bonus, `kt ${name} 계약금`);
  assert.strictEqual(p.status, round <= 3 ? "2GUN" : "YUKSEONG", `kt ${name} 배정`);
}

// 해외 진출 선수 특례(야구규약 11장 107조) — 최지만은 계약금 0원
const choi = ktAll.find((p) => p.name === "최지만");
assert.strictEqual(choi.origin, "IND", "최지만 출신 구분은 독립리그");
assert.strictEqual(choi.bats, "L", "최지만 좌타");
assert(choi.getTrueOvr() >= 62, `최지만은 즉시전력 평가(2군 상위)여야 함: OVR ${choi.getTrueOvr()}`);
assert(choi.potential <= 72, "35세 베테랑의 성장 여지는 낮아야 함");

// 스카우팅 평가 — 2026 고교·대학 기록과 구단 지명 코멘트의 강점이 남아야 한다
const ktByName = (n) => ktAll.find((p) => p.name === n);
assert(ktByName("이승원").st.control >= 65, "이승원 제구·경기운영(최상위 평가)이 반영돼야 함");
assert(ktByName("이승원").st.velo <= 60, "이승원은 최고 144km(제구형 좌완)");
assert(ktByName("이승원").throws === "L", "이승원 좌완");
assert(ktByName("김지율").st.stamina >= 68, "김지율은 132⅓이닝을 던진 이닝 소화형 에이스");
assert(ktByName("김지율").st.stuff >= 60, "김지율 171탈삼진 구위가 반영돼야 함");
assert(ktByName("최민상").st.defense >= 64, "최민상은 '3루 수비 전국 최고' 평가");
assert(ktByName("김동영").st.eye >= 60 && ktByName("김동영").st.power <= 40, "김동영은 출루·수비형 유격수(0홈런)");
assert(ktByName("최민영").pos === "C" && ktByName("최민영").st.defense >= 54, "최민영은 수비형 포수");
assert(ktByName("조영우").throws === "L", "조영우 좌완");
assert(ktByName("안우석").st.speed >= 64, "안우석은 주력·수비형(17도루·U-18 대표)");
assert(ktByName("김단").st.stamina <= 45, "김단은 야수 전향 불펜(체력 낮음)");
assert(ktByName("이승원").potential >= 86, "1R 이승원 잠재력");
assert(ktByName("김지율").potential >= 84, "3R 김지율은 2라운드급 잠재력");
assert(ktDrafted.every((p) => p.potential >= p.getTrueOvr()), "kt 잠재력은 현재 전력 이상");
assert(ktByName("이승원").pitches.length >= 4, "이승원은 직구·슬라이더·커브·체인지업 4구종");
assert(ktByName("김지율").pitches.some((x) => x.k === "SL"), "김지율 슬라이더 보유");

assert(KT.roster2G.length <= 30, `kt 2군 정원 초과: ${KT.roster2G.length}명`);
assert(KT.rosterDev.length <= 8, `kt 육성 정원 초과: ${KT.rosterDev.length}명`);
assert((ctx.releasedPool || []).some((p) => p.formerTeamId === "KT"), "kt 정리 하위 전력이 방출 시장에 등재돼야 함");

console.log("PASS 2027 실제 신인드래프트(kt) 11명 반영");