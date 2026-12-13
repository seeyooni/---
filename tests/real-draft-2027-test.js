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
  [5, 47, "차유주", "RP", 19, 7000],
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
assert(byName("김민훈").st.velo <= 66, "김민훈은 최고 148km지만 150km대 파워암은 아님");
assert(byName("임영주").st.velo >= 70, "임영주 최고 150km 구속이 반영돼야 함");
assert(byName("김용휘").st.contact >= 60 && byName("김용휘").st.power <= 45, "김용휘는 컨택형(88타수 삼진 1개)·비파워");
assert(byName("김우경").st.contact >= 60 && byName("김우경").st.defense >= 58, "김우경은 콘택트+안정 수비 유격수");
assert(byName("조승우").st.power >= 55, "조승우는 파워형 포수");
assert.strictEqual(byName("김민훈").potential, 90, "1R 김민훈 잠재력");
assert.strictEqual(byName("김용휘").potential, 84, "4R 김용휘 잠재력");
assert(drafted.every((p) => p.potential >= p.getTrueOvr()), "잠재력은 현재 전력 이상이어야 함");
assert(byName("차유주").pitches.some((x) => x.k === "CH"), "차유주 체인지업 보유");

// 뉴스 재조사(구단 계약 발표·총평·프로필)로 확정된 수치
assert(byName("황우영").st.velo >= 62, "황우영 최고 146km 구속이 반영돼야 함");
assert(byName("김다운").st.stuff >= 60 && byName("김다운").st.control <= 52, "김다운 11K/9 구위 vs WHIP 1.38 제구");
assert(byName("원상윤").st.eye >= 56 && byName("원상윤").st.contact <= 52, "원상윤 .279·8볼넷(출루형, 컨택 아님)");
assert(byName("조승우").st.defense <= 50, "조승우 포수 수비 평가는 공개되지 않아 낮게 둔다");
assert(byName("서승환").st.eye <= 42, "서승환 24% 삼진율 — 선구안은 낮다");
assert(byName("김민훈").st.movement >= 62, "김민훈 수직 무브먼트 평균 이상 평가");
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
assert(ktByName("김지민").st.velo >= 62, "김지민 최고 149km 파이어볼러");
assert(ktByName("이승원").potential >= 86, "1R 이승원 잠재력");
assert(ktByName("김지율").potential >= 84, "3R 김지율은 2라운드급 잠재력");
assert(ktDrafted.every((p) => p.potential >= p.getTrueOvr()), "kt 잠재력은 현재 전력 이상");
assert(ktByName("이승원").pitches.length >= 4, "이승원은 직구·슬라이더·커브·체인지업 4구종");
assert(ktByName("김지율").pitches.some((x) => x.k === "SL"), "김지율 슬라이더 보유");

assert(KT.roster2G.length <= 30, `kt 2군 정원 초과: ${KT.roster2G.length}명`);
assert(KT.rosterDev.length <= 8, `kt 육성 정원 초과: ${KT.rosterDev.length}명`);
assert((ctx.releasedPool || []).some((p) => p.formerTeamId === "KT"), "kt 정리 하위 전력이 방출 시장에 등재돼야 함");

console.log("PASS 2027 실제 신인드래프트(kt) 11명 반영");

// ─────────────────────────── KIA 타이거즈 11명 ───────────────────────────
// KIA는 2026-10-07 전원 계약 완료(계약금 총 10억) · 투수 6·내야수 3·포수 2
const KIA_EXPECTED = [
  [1, 3, "이호민", "3B", 18, 35000],
  [2, 13, "곽병진", "SP", 20, 16000],
  [3, 23, "노민혁", "SS", 18, 12000],
  [4, 33, "이종걸", "SP", 20, 9000],
  [5, 43, "김선빈(B)", "C", 19, 7000],
  [6, 53, "김영준", "RP", 18, 6000],
  [7, 63, "이세민", "RP", 19, 5000],
  [8, 73, "소재휘", "2B", 18, 4000],
  [9, 83, "지민혁", "SP", 18, 4000],
  [10, 93, "이진관", "SP", 18, 3000],
  [11, 103, "유제민", "C", 18, 3000]
];
const KIA = ctx.getTeam("KIA");
assert(KIA, "KIA 구단이 없습니다");
const kiaAll = KIA.getAllPlayers();
const kiaDrafted = kiaAll.filter((p) => p.draftInfo && Number(p.draftInfo.year) === 2027);
assert.strictEqual(kiaDrafted.length, 11, `KIA 2027 지명자 11명이어야 함 (현재 ${kiaDrafted.length}명)`);
assert.strictEqual(kiaDrafted.reduce((s, p) => s + (p.signingBonus || 0), 0), 104000, "KIA 계약금 총액 10억 4천만 원");
assert.strictEqual(KIA.roster1G.some((p) => p.draftInfo && Number(p.draftInfo.year) === 2027), false, "KIA 신인도 1군이 아닌 2군/육성군 배정");

for (const [round, overall, name, pos, age, bonus] of KIA_EXPECTED) {
  const p = kiaAll.find((x) => x.name === name);
  assert(p, `KIA ${round}R ${name} 선수가 로스터에 없습니다`);
  assert.strictEqual(p.draftInfo.round, round, `KIA ${name} 라운드`);
  assert.strictEqual(p.draftInfo.overallPick, overall, `KIA ${name} 전체순번`);
  assert.strictEqual(p.pos, pos, `KIA ${name} 포지션`);
  assert.strictEqual(p.age, age, `KIA ${name} 나이`);
  assert.strictEqual(p.signingBonus, bonus, `KIA ${name} 계약금`);
  assert.strictEqual(p.status, round <= 3 ? "2GUN" : "YUKSEONG", `KIA ${name} 배정`);
}

// 동명이인 — 5R 포수 김선빈은 1군 주전 내야수(37세)와 별개 선수로 공존해야 한다
const catchers = kiaAll.filter((p) => p.name === "김선빈(B)");
assert.strictEqual(catchers.length, 1, "포수 김선빈(B)은 1명");
assert.strictEqual(catchers[0].draftInfo.year, 2027, "김선빈(B)은 2027 지명자");
assert(kiaAll.some((p) => p.name === "김선빈" && p.pos === "2B"), "기존 주전 2루수 김선빈이 그대로 남아야 함");

// 스카우팅 평가 — 구단 지명 코멘트의 강점이 능력치에 남아야 한다
const kiaByName = (n) => kiaAll.find((p) => p.name === n);
assert(kiaByName("이호민").st.power >= 64 && kiaByName("이호민").st.contact >= 64, "이호민은 파워+콘택트를 겸비한 우타 거포 평가");
assert.strictEqual(kiaByName("이호민").potential, 90, "1R 이호민 잠재력은 구단 최상위");
assert.strictEqual(kiaByName("이호민").bats, "R", "이호민 우타");
assert(kiaByName("곽병진").st.velo >= 70, "곽병진 140km 후반대 직구가 반영돼야 함");
assert(kiaByName("곽병진").st.control >= 60, "곽병진은 제구·경기운영까지 갖춘 즉시전력 평가");
assert(kiaByName("곽병진").pitches.some((x) => x.k === "SL" && x.m >= 64), "곽병진 주무기 예리한 슬라이더");
assert(kiaByName("노민혁").st.speed >= 64 && kiaByName("노민혁").st.contact >= 58, "노민혁은 39도루·청룡기 5관왕(주력은 최상위가 아닌 도루센스형)");
assert(kiaByName("노민혁").bats === "L", "노민혁 좌타");
assert(kiaByName("김영준").pos === "RP" && kiaByName("김영준").st.stuff >= 54, "김영준은 구위형 불펜");
assert(kiaByName("지민혁").st.stamina >= 56, "지민혁은 67이닝을 던진 선발 자원");
assert(kiaByName("이진관").st.control <= 45, "이진관은 ERA 5.26 — 제구가 미완(팔 스피드형)");
assert(kiaByName("유제민").pos === "C" && kiaByName("유제민").st.defense >= 56, "유제민은 수비·송구형 포수");

// KIA 스카우트 리포트(오준형 그룹장)에서 확인된 구속·구종 — 미확인 밴드값을 실제 값으로 대체
assert(kiaByName("김영준").st.velo >= 62, "김영준 최고 147~148km·평균 143~144km");
assert(kiaByName("이세민").st.velo >= 64 && kiaByName("이세민").st.control <= 46, "이세민 최고 150km 구위형 + 제구 보강 필요");
assert(kiaByName("지민혁").st.velo <= 58, "지민혁은 140km대 초반(구위보다 제구·변화구)");
assert(kiaByName("이진관").pitches.some((x) => x.k === "SP"), "이진관 주무기 스플리터");
assert(kiaByName("지민혁").pitches.map((x) => x.k).includes("CB"), "지민혁 커브 보유");
assert(kiaByName("소재휘").st.speed >= 62, "소재휘는 대주자·유틸리티(18도루)");
assert(kiaByName("이호민").st.defense <= 54, "이호민 3루 수비는 프로 빌드업 전제(스카우트 평가)");
assert(kiaDrafted.every((p) => p.potential >= p.getTrueOvr()), "KIA 잠재력은 현재 전력 이상");

assert(KIA.roster2G.length <= 30, `KIA 2군 정원 초과: ${KIA.roster2G.length}명`);
assert(KIA.rosterDev.length <= 8, `KIA 육성 정원 초과: ${KIA.rosterDev.length}명`);
assert((ctx.releasedPool || []).some((p) => p.formerTeamId === "KIA"), "KIA 정리 하위 전력이 방출 시장에 등재돼야 함");

console.log("PASS 2027 실제 신인드래프트(KIA) 11명 반영");

// ─────────────────────────── 두산 베어스 11명 ───────────────────────────
// 두산은 매 라운드 2번째 지명권을 행사 · 2026-10-13 전원 계약 완료 · 계약금 총 12억 원
const DOO_EXPECTED = [
  [1, 2, "김지우", "3B", 18, 50000],
  [2, 12, "설재민", "C", 18, 17000],
  [3, 22, "정현우", "RP", 20, 12000],
  [4, 32, "이석영", "SP", 21, 9000],
  [5, 42, "조한결", "SP", 19, 7000],
  [6, 52, "김도윤", "SP", 18, 6000],
  [7, 62, "박준서", "3B", 18, 5000],
  [8, 72, "김동환", "RP", 19, 4000],
  [9, 82, "이민준", "CF", 20, 4000],
  [10, 92, "김준우", "RF", 22, 3000],
  [11, 102, "이승민", "SP", 19, 3000]
];
const DOO = ctx.getTeam("DOO");
assert(DOO, "두산 구단이 없습니다");
const dooAll = DOO.getAllPlayers();
const dooDrafted = dooAll.filter((p) => p.draftInfo && Number(p.draftInfo.year) === 2027);
assert.strictEqual(dooDrafted.length, 11, `두산 2027 지명자 11명이어야 함 (현재 ${dooDrafted.length}명)`);
assert.strictEqual(dooDrafted.reduce((s, p) => s + (p.signingBonus || 0), 0), 120000, "두산 계약금 총액 12억 원");
assert.strictEqual(DOO.roster1G.some((p) => p.draftInfo && Number(p.draftInfo.year) === 2027), false, "두산 신인도 1군이 아닌 2군/육성군 배정");

for (const [round, overall, name, pos, age, bonus] of DOO_EXPECTED) {
  const p = dooAll.find((x) => x.name === name && x.draftInfo && x.draftInfo.year === 2027);
  assert(p, `두산 ${round}R ${name} 선수가 로스터에 없습니다`);
  assert.strictEqual(p.draftInfo.round, round, `두산 ${name} 라운드`);
  assert.strictEqual(p.draftInfo.overallPick, overall, `두산 ${name} 전체순번`);
  assert.strictEqual(p.pos, pos, `두산 ${name} 포지션`);
  assert.strictEqual(p.age, age, `두산 ${name} 나이`);
  assert.strictEqual(p.signingBonus, bonus, `두산 ${name} 계약금`);
  assert.strictEqual(p.status, round <= 3 ? "2GUN" : "YUKSEONG", `두산 ${name} 배정`);
}

// 구단 계약 발표·드래프트 총평·아마추어 기록에서 확인된 강점과 보완점
const dooByName = (n) => dooAll.find((p) => p.name === n && p.draftInfo && p.draftInfo.year === 2027);
assert(dooByName("김지우").st.power >= 68 && dooByName("김지우").st.contact >= 64, "김지우는 최대 타구속도 175km·3학년 OPS 1.133의 거포 내야수");
assert(dooByName("김지우").st.defense >= 56 && dooByName("김지우").potential >= 90, "김지우는 3루 수비 가능 평가를 받은 전체 2순위");
assert(dooByName("설재민").st.contact >= 64 && dooByName("설재민").st.power >= 56, "설재민은 3학년 .438·4홈런의 공격형 포수");
assert(dooByName("설재민").st.defense <= 52, "설재민은 송구 동작 교정이 필요한 포수");
assert(dooByName("정현우").st.velo >= 62 && dooByName("정현우").st.movement >= 62, "정현우는 평균 143~146km·수직 무브먼트 우수");
assert(dooByName("정현우").pitches.some((x) => x.k === "CB" && x.m >= 60), "정현우 주무기는 각도 큰 커브");
assert(dooByName("이석영").st.control >= 58, "이석영은 컷패스트볼·커브 제구형");
assert(dooByName("이석영").pitches.some((x) => x.k === "FC"), "이석영 컷패스트볼 보유");
assert(dooByName("조한결").st.velo >= 64 && dooByName("조한결").st.movement >= 66, "조한결은 최고 149~151km·리그 최상급 싱커");
assert(dooByName("조한결").st.control <= 46, "조한결은 44⅔이닝 19볼넷·16사구로 제구 미완");
assert(dooByName("조한결").pitches.some((x) => x.k === "FT"), "조한결 투심 계열 구종 보유");
assert(dooByName("김도윤").st.stuff >= 56 && dooByName("김도윤").st.control <= 50, "김도윤은 40⅓이닝 45K·22볼넷");
assert(dooByName("박준서").st.speed >= 62 && dooByName("박준서").st.contact <= 46 && dooByName("박준서").st.power <= 34, "박준서는 16도루 주력형이지만 3학년 .190·장타율 .190");
assert(dooByName("김동환").st.velo >= 72 && dooByName("김동환").st.control <= 30, "김동환은 최고 153km 좌완 파이어볼러지만 12⅓이닝 33사사구");
assert.strictEqual(dooByName("김동환").throws, "L", "김동환 좌완");
assert(dooByName("김동환").pitches.some((x) => x.k === "SL") && dooByName("김동환").pitches.some((x) => x.k === "FK"), "김동환 슬라이더·포크볼 보유");
assert(dooByName("이민준").st.contact >= 58 && dooByName("이민준").st.speed >= 62 && dooByName("이민준").st.eye >= 60, "이민준은 대학 .392·출루율 .537·17도루 중견수");
assert.strictEqual(dooByName("이민준").bats, "L", "이민준 좌타");
assert(dooByName("김준우").st.eye >= 54 && dooByName("김준우").st.contact <= 52, "김준우는 통산 35BB/19K 선구안과 4학년 .190 부진을 함께 반영");
assert(dooByName("이승민").st.stamina >= 54 && dooByName("이승민").st.control <= 50, "이승민은 3학년 45이닝 36K·22볼넷 선발 자원");
assert(dooDrafted.every((p) => p.potential >= p.getTrueOvr()), "두산 잠재력은 현재 전력 이상");

assert(DOO.roster2G.length <= 30, `두산 2군 정원 초과: ${DOO.roster2G.length}명`);
assert(DOO.rosterDev.length <= 8, `두산 육성 정원 초과: ${DOO.rosterDev.length}명`);
assert((ctx.releasedPool || []).some((p) => p.formerTeamId === "DOO"), "두산 정리 하위 전력이 방출 시장에 등재돼야 함");

console.log("PASS 2027 실제 신인드래프트(두산) 11명 반영");

// ─────────────────────────── SSG 랜더스 11명 ───────────────────────────
// SSG는 매 라운드 8번째 지명권을 행사 · 2026-10-06 전원 계약 완료 · 계약금 총 9억 원
const SSG_EXPECTED = [
  [1, 8, "이윤성", "SP", 18, 25000],
  [2, 18, "곽도현", "SP", 18, 15000],
  [3, 28, "용석민", "SP", 18, 10000],
  [4, 38, "신형승", "SP", 18, 8000],
  [5, 48, "장민제", "CF", 18, 7000],
  [6, 58, "유은종", "SS", 20, 6000],
  [7, 68, "조용준", "SP", 19, 5000],
  [8, 78, "신동현", "RP", 19, 4000],
  [9, 88, "이시언", "CF", 20, 4000],
  [10, 98, "왕지훈", "C", 20, 3000],
  [11, 108, "방재상", "SP", 18, 3000]
];
const SSG = ctx.getTeam("SSG");
assert(SSG, "SSG 구단이 없습니다");
const ssgAll = SSG.getAllPlayers();
const ssgDrafted = ssgAll.filter((p) => p.draftInfo && Number(p.draftInfo.year) === 2027);
assert.strictEqual(ssgDrafted.length, 11, `SSG 2027 지명자 11명이어야 함 (현재 ${ssgDrafted.length}명)`);
assert.strictEqual(ssgDrafted.reduce((s, p) => s + (p.signingBonus || 0), 0), 90000, "SSG 계약금 총액 9억 원");
assert.strictEqual(SSG.roster1G.some((p) => p.draftInfo && Number(p.draftInfo.year) === 2027), false, "SSG 신인도 1군이 아닌 2군/육성군 배정");

for (const [round, overall, name, pos, age, bonus] of SSG_EXPECTED) {
  const p = ssgAll.find((x) => x.name === name && x.draftInfo && x.draftInfo.year === 2027);
  assert(p, `SSG ${round}R ${name} 선수가 로스터에 없습니다`);
  assert.strictEqual(p.draftInfo.round, round, `SSG ${name} 라운드`);
  assert.strictEqual(p.draftInfo.overallPick, overall, `SSG ${name} 전체순번`);
  assert.strictEqual(p.pos, pos, `SSG ${name} 포지션`);
  assert.strictEqual(p.age, age, `SSG ${name} 나이`);
  assert.strictEqual(p.signingBonus, bonus, `SSG ${name} 계약금`);
  assert.strictEqual(p.status, round <= 3 ? "2GUN" : "YUKSEONG", `SSG ${name} 배정`);
}

// 구단 계약 발표·스카우트 총평·아마추어 기록에서 확인된 강점과 보완점
const ssgByName = (n) => ssgAll.find((p) => p.name === n && p.draftInfo && p.draftInfo.year === 2027);
assert(ssgByName("이윤성").st.velo >= 70 && ssgByName("이윤성").st.stamina >= 62, "이윤성은 최고 150km 좌완");
assert.strictEqual(ssgByName("이윤성").throws, "L", "이윤성 좌완");
assert(ssgByName("이윤성").pitches.some((x) => x.k === "SP"), "이윤성 스플리터 보유");
assert(ssgByName("곽도현").st.velo >= 68 && ssgByName("곽도현").st.control >= 56, "곽도현은 195cm·최고 148km에 제구도 갖춘 투수");
assert(ssgByName("곽도현").pitches.some((x) => x.k === "SL" && x.m >= 64) && ssgByName("곽도현").pitches.some((x) => x.k === "FK"), "곽도현 슬라이더·포크볼 보유");
assert(ssgByName("용석민").st.control >= 66 && ssgByName("용석민").st.velo >= 60, "용석민은 41⅓이닝 7볼넷·최고 145km의 고교 최상위 제구 좌완");
assert(ssgByName("용석민").pitches.some((x) => x.k === "CH"), "용석민 체인지업 보유");
assert(ssgByName("신형승").st.stuff >= 62 && ssgByName("신형승").st.stamina >= 66, "신형승은 62⅔이닝 90K·100구 이후에도 구속 유지");
assert(ssgByName("신형승").st.control <= 56, "신형승은 62⅔이닝 29볼넷·9사구라 제구를 후하게 보지 않음");
assert(ssgByName("장민제").st.contact >= 60 && ssgByName("장민제").st.speed >= 60 && ssgByName("장민제").st.defense >= 58, "장민제는 통산 .332·14도루의 중장거리 중견수");
assert(ssgByName("유은종").st.defense >= 64 && ssgByName("유은종").st.contact <= 50, "유은종은 최상위 유격수 수비지만 대학 .242·39삼진");
assert(ssgByName("조용준").st.control >= 56 && ssgByName("조용준").st.stamina >= 58, "조용준은 제구·경기 운영이 검증된 53⅔이닝 선발");
assert(ssgByName("신동현").st.velo >= 66 && ssgByName("신동현").st.stuff >= 58 && ssgByName("신동현").st.control <= 46, "신동현은 140km 후반대 묵직한 구위지만 경험·제구 미완");
assert(ssgByName("이시언").st.contact >= 62 && ssgByName("이시언").st.speed >= 62 && ssgByName("이시언").st.power >= 52, "이시언은 대학 .429·4홈런·13도루, 펀치력과 빠른 발");
assert(ssgByName("왕지훈").st.power >= 50 && ssgByName("왕지훈").st.defense >= 56, "왕지훈은 장타력과 안정적 블로킹을 갖춘 공격형 포수");
assert(ssgByName("방재상").st.stuff >= 62 && ssgByName("방재상").st.control <= 50, "방재상은 52⅓이닝 80K지만 31볼넷·11사구");
assert(ssgDrafted.every((p) => p.potential >= p.getTrueOvr()), "SSG 잠재력은 현재 전력 이상");

assert(SSG.roster2G.length <= 30, `SSG 2군 정원 초과: ${SSG.roster2G.length}명`);
assert(SSG.rosterDev.length <= 8, `SSG 육성 정원 초과: ${SSG.rosterDev.length}명`);
assert((ctx.releasedPool || []).some((p) => p.formerTeamId === "SSG"), "SSG 정리 하위 전력이 방출 시장에 등재돼야 함");

console.log("PASS 2027 실제 신인드래프트(SSG) 11명 반영");

// ─────────────────────────── 롯데 자이언츠 11명 ───────────────────────────
// 롯데는 매 라운드 4번째 지명권을 행사 · 2026-10-11 전원 계약 완료 · 계약금 총 9억 5천만 원
const LOT_EXPECTED = [
  [1, 4, "박근서", "SP", 18, 30000],
  [2, 14, "배종윤", "CF", 18, 15000],
  [3, 24, "이현민", "RP", 18, 10000],
  [4, 34, "원지우", "C", 18, 9000],
  [5, 44, "임성준", "SS", 19, 6000],
  [6, 54, "김진호", "RP", 18, 6000],
  [7, 64, "최수완", "2B", 18, 5000],
  [8, 74, "김규민", "RP", 18, 4000],
  [9, 84, "박서진", "RP", 22, 4000],
  [10, 94, "윤승민", "3B", 22, 3000],
  [11, 104, "김시후", "SP", 18, 3000]
];
const LOT = ctx.getTeam("LOT");
assert(LOT, "롯데 구단이 없습니다");
const lotAll = LOT.getAllPlayers();
const lotDrafted = lotAll.filter((p) => p.draftInfo && Number(p.draftInfo.year) === 2027);
assert.strictEqual(lotDrafted.length, 11, `롯데 2027 지명자 11명이어야 함 (현재 ${lotDrafted.length}명)`);
assert.strictEqual(lotDrafted.reduce((s, p) => s + (p.signingBonus || 0), 0), 95000, "롯데 계약금 총액 9억 5천만 원");
assert.strictEqual(LOT.roster1G.some((p) => p.draftInfo && Number(p.draftInfo.year) === 2027), false, "롯데 신인도 1군이 아닌 2군/육성군 배정");

for (const [round, overall, name, pos, age, bonus] of LOT_EXPECTED) {
  const p = lotAll.find((x) => x.name === name && x.draftInfo && x.draftInfo.year === 2027);
  assert(p, `롯데 ${round}R ${name} 선수가 로스터에 없습니다`);
  assert.strictEqual(p.draftInfo.round, round, `롯데 ${name} 라운드`);
  assert.strictEqual(p.draftInfo.overallPick, overall, `롯데 ${name} 전체순번`);
  assert.strictEqual(p.pos, pos, `롯데 ${name} 포지션`);
  assert.strictEqual(p.age, age, `롯데 ${name} 나이`);
  assert.strictEqual(p.signingBonus, bonus, `롯데 ${name} 계약금`);
  assert.strictEqual(p.status, round <= 3 ? "2GUN" : "YUKSEONG", `롯데 ${name} 배정`);
}

// 김풍철 스카우트팀장 총평·구단 지명 코멘트·아마추어 기록에서 확인된 강점과 보완점
const lotByName = (n) => lotAll.find((p) => p.name === n && p.draftInfo && p.draftInfo.year === 2027);
assert(lotByName("박근서").st.velo >= 68 && lotByName("박근서").st.control >= 64, "박근서는 최고 149km·41⅔이닝 9볼넷의 좌완 선발 자원");
assert(lotByName("박근서").st.stuff >= 62, "박근서는 41⅔이닝 64탈삼진");
assert(lotByName("박근서").pitches.some((x) => x.k === "CB") && lotByName("박근서").pitches.some((x) => x.k === "CH") && lotByName("박근서").pitches.some((x) => x.k === "FC"), "박근서 커브·체인지업·커터 보유");
assert.strictEqual(lotByName("박근서").throws, "L", "박근서 좌완");
assert(lotByName("배종윤").st.contact >= 62 && lotByName("배종윤").st.speed >= 64 && lotByName("배종윤").st.defense >= 62, "배종윤은 통산 .341·26도루, 넓은 수비 범위와 강한 어깨의 중견수");
assert.strictEqual(lotByName("배종윤").bats, "L", "배종윤 좌타");
assert(lotByName("이현민").st.velo >= 66 && lotByName("이현민").st.movement >= 62, "이현민은 140km 후반 직구와 낮은 팔 높이가 강점");
assert(lotByName("이현민").pitches.some((x) => x.k === "CH" && x.m >= 64), "이현민 완성도 높은 체인지업 보유");
assert(lotByName("원지우").st.defense >= 62 && lotByName("원지우").st.eye >= 62, "원지우는 U-18 대표 수비형 포수, 3학년 출루율 .559");
assert(lotByName("원지우").st.contact >= 60, "원지우는 3학년 타율 .400");
assert(lotByName("임성준").st.contact >= 60 && lotByName("임성준").st.eye >= 60 && lotByName("임성준").st.speed >= 60, "임성준은 통산 .373·출루율 .516·10도루의 센터라인 내야수");
assert.strictEqual(lotByName("임성준").bats, "L", "임성준 좌타");
assert(lotByName("김진호").st.control >= 58 && lotByName("김진호").st.stuff >= 54, "김진호는 45⅓이닝 40K·12볼넷, 안정적 밸런스의 불펜 자원");
assert(lotByName("최수완").st.speed >= 62 && lotByName("최수완").st.defense >= 60 && lotByName("최수완").st.contact >= 60, "최수완은 통산 .345·25도루의 센터라인 2루수");
assert(lotByName("김규민").st.control >= 54 && lotByName("김규민").pitches.some((x) => x.k === "SL" && x.m >= 62), "김규민은 안정적 제구와 가치 높은 슬라이더를 갖춘 불펜");
assert(lotByName("박서진").st.velo >= 72 && lotByName("박서진").st.stuff >= 64, "박서진은 최고 154km·대학 114⅔이닝 157K의 강한 구위");
assert(lotByName("윤승민").st.defense >= 56 && lotByName("윤승민").st.contact <= 50 && lotByName("윤승민").st.power <= 36, "윤승민은 내야 유틸리티지만 대학 .256·0홈런");
assert(lotByName("김시후").potential >= 76 && lotByName("김시후").st.stamina >= 54, "김시후는 190cm 장신 좌완, 42이닝의 성장형 자원");
assert.strictEqual(lotByName("김시후").throws, "L", "김시후 좌완");
assert(lotDrafted.every((p) => p.potential >= p.getTrueOvr()), "롯데 잠재력은 현재 전력 이상");

assert(LOT.roster2G.length <= 30, `롯데 2군 정원 초과: ${LOT.roster2G.length}명`);
assert(LOT.rosterDev.length <= 8, `롯데 육성 정원 초과: ${LOT.rosterDev.length}명`);
assert((ctx.releasedPool || []).some((p) => p.formerTeamId === "LOT"), "롯데 정리 하위 전력이 방출 시장에 등재돼야 함");

console.log("PASS 2027 실제 신인드래프트(롯데) 11명 반영");

// ─────────────────────────── NC 다이노스 12명 ───────────────────────────
// NC는 매 라운드 6번째 지명권 + 삼성 이관 3R(전체 27번)을 행사 · 기본 계약금 총 10억 원
const NC_EXPECTED = [
  [1, 6, "박보승", "CF", 18, 25000],
  [2, 16, "우주로", "SS", 18, 15000],
  [3, 26, "임준원", "SP", 19, 10000],
  [3, 27, "황성현", "CF", 18, 10000],
  [4, 36, "강인규", "SS", 18, 8000],
  [5, 46, "이정찬", "SP", 19, 7000],
  [6, 56, "김민찬", "SP", 18, 6000],
  [7, 66, "서찬혁", "SP", 19, 5000],
  [8, 76, "마진혁", "SP", 18, 4000],
  [9, 86, "권희재", "C", 20, 4000],
  [10, 96, "박시후", "SP", 18, 3000],
  [11, 106, "김호승", "2B", 18, 3000]
];
const NC = ctx.getTeam("NC");
assert(NC, "NC 구단이 없습니다");
const ncAll = NC.getAllPlayers();
const ncDrafted = ncAll.filter((p) => p.draftInfo && Number(p.draftInfo.year) === 2027);
assert.strictEqual(ncDrafted.length, 12, `NC 2027 지명자 12명이어야 함 (현재 ${ncDrafted.length}명)`);
assert.strictEqual(ncDrafted.reduce((s, p) => s + (p.signingBonus || 0), 0), 100000, "NC 기본 계약금 총액 10억 원(박보승 옵션 5천만 원 제외)");
assert.strictEqual(ncDrafted.filter((p) => p.draftInfo.round === 3).length, 2, "NC는 3R 임준원·황성현 두 명을 지명");
assert.strictEqual(NC.roster1G.some((p) => p.draftInfo && Number(p.draftInfo.year) === 2027), false, "NC 신인도 1군이 아닌 2군/육성군 배정");

for (const [round, overall, name, pos, age, bonus] of NC_EXPECTED) {
  const p = ncAll.find((x) => x.name === name && x.draftInfo && x.draftInfo.year === 2027);
  assert(p, `NC ${overall}순위 ${name} 선수가 로스터에 없습니다`);
  assert.strictEqual(p.draftInfo.round, round, `NC ${name} 라운드`);
  assert.strictEqual(p.draftInfo.overallPick, overall, `NC ${name} 전체순번`);
  assert.strictEqual(p.pos, pos, `NC ${name} 포지션`);
  assert.strictEqual(p.age, age, `NC ${name} 나이`);
  assert.strictEqual(p.signingBonus, bonus, `NC ${name} 계약금`);
  assert.strictEqual(p.status, round <= 3 ? "2GUN" : "YUKSEONG", `NC ${name} 배정`);
}

// 임선남 단장 총평·구단 지명 코멘트·아마추어 기록에서 확인된 강점과 보완점
const ncByName = (n) => ncAll.find((p) => p.name === n && p.draftInfo && p.draftInfo.year === 2027);
assert(ncByName("박보승").st.contact >= 62 && ncByName("박보승").st.speed >= 62 && ncByName("박보승").st.defense >= 62, "박보승은 통산 .377·23도루의 5툴 중견수 후보");
assert.strictEqual(ncByName("박보승").bats, "L", "박보승 좌타");
assert(ncByName("우주로").st.contact >= 62 && ncByName("우주로").st.defense >= 60 && ncByName("우주로").st.eye >= 60, "우주로는 3학년 .380·내야 전 포지션·35BB/26K");
assert(ncByName("임준원").st.stuff >= 60 && ncByName("임준원").st.control >= 54, "임준원은 43⅔이닝 61K·18볼넷");
assert(ncByName("임준원").pitches.some((x) => x.k === "SL") && ncByName("임준원").pitches.some((x) => x.k === "CH"), "임준원 슬라이더·체인지업 보유");
assert.strictEqual(ncByName("임준원").throws, "L", "임준원 좌완");
assert(ncByName("황성현").st.contact >= 62 && ncByName("황성현").st.power >= 60 && ncByName("황성현").st.eye >= 60, "황성현은 3학년 .438·장타율 .697·출루율 .550의 OPS형 거포");
assert(ncByName("강인규").st.contact >= 62 && ncByName("강인규").st.speed >= 58, "강인규는 3학년 .462·통산 17도루 유격수");
assert.strictEqual(ncByName("강인규").bats, "L", "강인규 좌타");
assert(ncByName("이정찬").st.control >= 60 && ncByName("이정찬").st.stamina >= 64 && ncByName("이정찬").st.stuff >= 60, "이정찬은 78⅓이닝 92K·17볼넷 ERA 1.03");
assert(ncByName("김민찬").st.control >= 64 && ncByName("김민찬").st.stuff >= 56, "김민찬은 55이닝 52K·6볼넷");
assert(ncByName("서찬혁").st.control >= 58 && ncByName("서찬혁").st.stamina <= 50, "서찬혁은 수술·유급 후 3학년 3⅔이닝 복귀");
assert(ncByName("마진혁").st.stuff >= 60 && ncByName("마진혁").st.control >= 60, "마진혁은 40⅓이닝 52K·10볼넷 WHIP 0.94");
assert(ncByName("권희재").st.contact >= 50 && ncByName("권희재").st.eye >= 54 && ncByName("권희재").st.defense >= 54, "권희재는 대학 .293·출루율 .410의 포수");
assert(ncByName("박시후").st.stuff >= 60 && ncByName("박시후").st.stamina >= 58, "박시후는 57⅓이닝 70K의 선발 자원");
assert(ncByName("김호승").st.speed >= 62 && ncByName("김호승").st.power >= 48, "김호승은 3학년 4홈런·16도루");
assert(ncDrafted.every((p) => p.potential >= p.getTrueOvr()), "NC 잠재력은 현재 전력 이상");

assert(NC.roster2G.length <= 30, `NC 2군 정원 초과: ${NC.roster2G.length}명`);
assert(NC.rosterDev.length <= 8, `NC 육성 정원 초과: ${NC.rosterDev.length}명`);
assert((ctx.releasedPool || []).some((p) => p.formerTeamId === "NC"), "NC 정리 하위 전력이 방출 시장에 등재돼야 함");

console.log("PASS 2027 실제 신인드래프트(NC) 12명 반영");

// ─────────────────────────── 한화 이글스 11명 ───────────────────────────
// 한화는 매 라운드 9번째 지명권을 행사 · 2026-10-03 전원 계약 완료 · 계약금 총 9억 원
const HAN_EXPECTED = [
  [1, 9, "민주홍", "SP", 19, 25000],
  [2, 19, "이준우", "RP", 18, 15000],
  [3, 29, "박찬희", "SP", 18, 10000],
  [4, 39, "최수홍", "RP", 18, 8000],
  [5, 49, "성재우", "SP", 18, 7000],
  [6, 59, "김우성", "C", 20, 6000],
  [7, 69, "양진후", "SP", 18, 5000],
  [8, 79, "이준호", "SP", 18, 4000],
  [9, 89, "이우재", "RP", 18, 4000],
  [10, 99, "전현동", "SS", 18, 3000],
  [11, 109, "서승운", "2B", 18, 3000]
];
const HAN = ctx.getTeam("HAN");
assert(HAN, "한화 구단이 없습니다");
const hanAll = HAN.getAllPlayers();
const hanDrafted = hanAll.filter((p) => p.draftInfo && Number(p.draftInfo.year) === 2027);
assert.strictEqual(hanDrafted.length, 11, `한화 2027 지명자 11명이어야 함 (현재 ${hanDrafted.length}명)`);
assert.strictEqual(hanDrafted.reduce((s, p) => s + (p.signingBonus || 0), 0), 90000, "한화 계약금 총액 9억 원");
assert.strictEqual(HAN.roster1G.some((p) => p.draftInfo && Number(p.draftInfo.year) === 2027), false, "한화 신인도 1군이 아닌 2군/육성군 배정");

for (const [round, overall, name, pos, age, bonus] of HAN_EXPECTED) {
  const p = hanAll.find((x) => x.name === name && x.draftInfo && x.draftInfo.year === 2027);
  assert(p, `한화 ${round}R ${name} 선수가 로스터에 없습니다`);
  assert.strictEqual(p.draftInfo.round, round, `한화 ${name} 라운드`);
  assert.strictEqual(p.draftInfo.overallPick, overall, `한화 ${name} 전체순번`);
  assert.strictEqual(p.pos, pos, `한화 ${name} 포지션`);
  assert.strictEqual(p.age, age, `한화 ${name} 나이`);
  assert.strictEqual(p.signingBonus, bonus, `한화 ${name} 계약금`);
  assert.strictEqual(p.status, round <= 3 ? "2GUN" : "YUKSEONG", `한화 ${name} 배정`);
}

// 구단 계약 발표·정민혁 스카우트팀장 평가·아마추어 기록에서 확인된 강점과 보완점
const hanByName = (n) => hanAll.find((p) => p.name === n && p.draftInfo && p.draftInfo.year === 2027);
assert(hanByName("민주홍").st.stuff >= 66 && hanByName("민주홍").st.velo >= 70, "민주홍은 최고 150km·44이닝 75K의 즉시전력 평가");
assert(hanByName("민주홍").st.control >= 58 && hanByName("민주홍").pitches.some((x) => x.k === "CB"), "민주홍은 14볼넷과 수준급 커브를 보유");
assert(hanByName("이준우").st.stuff >= 58 && hanByName("이준우").pitches.some((x) => x.k === "SP" && x.m >= 62), "이준우는 21⅓이닝 25K와 경쟁력 있는 스플리터 보유");
assert(hanByName("박찬희").st.stamina >= 60 && hanByName("박찬희").st.control <= 52, "박찬희는 53이닝 51K지만 21볼넷·7사구");
assert(hanByName("박찬희").pitches.some((x) => x.k === "CB") && hanByName("박찬희").pitches.some((x) => x.k === "FC"), "박찬희 커브·커터 보유");
assert.strictEqual(hanByName("박찬희").throws, "L", "박찬희 좌완");
assert.strictEqual(hanByName("박찬희").bats, "R", "박찬희 우타");
assert(hanByName("최수홍").potential >= 80 && hanByName("최수홍").st.stamina <= 40, "최수홍은 드래프트 전 고평가와 극소 이닝을 함께 반영");
assert(hanByName("성재우").st.stamina >= 62 && hanByName("성재우").st.control >= 54, "성재우는 64⅓이닝 54K·21볼넷");
assert(hanByName("김우성").st.power >= 60 && hanByName("김우성").st.contact >= 54, "김우성은 대학 105타수 7홈런·장타율 .610의 공격형 포수");
assert(hanByName("양진후").st.control <= 46 && hanByName("양진후").st.stuff >= 54, "양진후는 38⅔이닝 36K지만 26볼넷·13사구");
assert(hanByName("이준호").st.control <= 50 && hanByName("이준호").st.stuff >= 52, "이준호는 통산 71K지만 3학년 27⅓이닝 19볼넷");
assert.strictEqual(hanByName("이준호").throws, "L", "이준호 좌완");
assert(hanByName("이우재").st.control <= 40 && hanByName("이우재").st.stuff >= 54, "이우재는 16⅔이닝 21K지만 ERA 11.34·WHIP 2.10");
assert(hanByName("전현동").st.speed >= 60 && hanByName("전현동").st.contact >= 54, "전현동은 3학년 .345·15도루의 좌타 유격수");
assert.strictEqual(hanByName("전현동").bats, "L", "전현동 좌타");
assert(hanByName("서승운").st.contact >= 62 && hanByName("서승운").st.speed >= 66 && hanByName("서승운").st.eye >= 60, "서승운은 통산 .360·30도루, 3학년 .420·23도루");
assert(hanDrafted.every((p) => p.potential >= p.getTrueOvr()), "한화 잠재력은 현재 전력 이상");

assert(HAN.roster2G.length <= 30, `한화 2군 정원 초과: ${HAN.roster2G.length}명`);
assert(HAN.rosterDev.length <= 8, `한화 육성 정원 초과: ${HAN.rosterDev.length}명`);
assert((ctx.releasedPool || []).some((p) => p.formerTeamId === "HAN"), "한화 정리 하위 전력이 방출 시장에 등재돼야 함");

console.log("PASS 2027 실제 신인드래프트(한화) 11명 반영");

// ─────────────────────────── 키움 히어로즈 11명 ───────────────────────────
// 키움은 매 라운드 1번째 지명권을 행사 · 2026-10-07 전원 계약 완료 · 계약금 총 23억 6천만 원
const KIW_EXPECTED = [
  [1, 1, "하현승", "SP", 18, 160000],
  [2, 11, "최우준", "SS", 18, 17000],
  [3, 21, "김민준", "SP", 19, 12000],
  [4, 31, "김정현", "SP", 18, 9000],
  [5, 41, "박세준", "RP", 21, 8000],
  [6, 51, "배정호", "SS", 18, 6000],
  [7, 61, "김대승", "SP", 18, 6000],
  [8, 71, "조희성", "CF", 18, 6000],
  [9, 81, "김경록", "RP", 18, 5000],
  [10, 91, "이원영", "SP", 18, 4000],
  [11, 101, "김민서", "SP", 18, 3000]
];
const KIW = ctx.getTeam("KIW");
assert(KIW, "키움 구단이 없습니다");
const kiwAll = KIW.getAllPlayers();
const kiwDrafted = kiwAll.filter((p) => p.draftInfo && Number(p.draftInfo.year) === 2027);
assert.strictEqual(kiwDrafted.length, 11, `키움 2027 지명자 11명이어야 함 (현재 ${kiwDrafted.length}명)`);
assert.strictEqual(kiwDrafted.reduce((s, p) => s + (p.signingBonus || 0), 0), 236000, "키움 계약금 총액 23억 6천만 원");
assert.strictEqual(KIW.roster1G.some((p) => p.draftInfo && Number(p.draftInfo.year) === 2027), false, "키움 신인도 1군이 아닌 2군/육성군 배정");

for (const [round, overall, name, pos, age, bonus] of KIW_EXPECTED) {
  const p = kiwAll.find((x) => x.name === name && x.draftInfo && x.draftInfo.year === 2027);
  assert(p, `키움 ${round}R ${name} 선수가 로스터에 없습니다`);
  assert.strictEqual(p.draftInfo.round, round, `키움 ${name} 라운드`);
  assert.strictEqual(p.draftInfo.overallPick, overall, `키움 ${name} 전체순번`);
  assert.strictEqual(p.pos, pos, `키움 ${name} 포지션`);
  assert.strictEqual(p.age, age, `키움 ${name} 나이`);
  assert.strictEqual(p.signingBonus, bonus, `키움 ${name} 계약금`);
  assert.strictEqual(p.status, round <= 3 ? "2GUN" : "YUKSEONG", `키움 ${name} 배정`);
}

// 구단 계약 발표·지명 코멘트·아마추어 기록에서 확인된 강점과 보완점
const kiwByName = (n) => kiwAll.find((p) => p.name === n && p.draftInfo && p.draftInfo.year === 2027);
assert(kiwByName("하현승").st.stuff >= 68 && kiwByName("하현승").st.velo >= 72 && kiwByName("하현승").st.control >= 64, "하현승은 최고 153km·45⅔이닝 77K·11볼넷의 전체 1순위");
assert.strictEqual(kiwByName("하현승").signingBonus, 160000, "하현승은 KBO 신인 역대 최고 계약금 16억 원");
assert.strictEqual(kiwByName("하현승").throws, "L", "하현승 좌완");
assert(kiwByName("하현승").pitches.some((x) => x.k === "SL" && x.m >= 66), "하현승 완성도 높은 슬라이더 보유");
assert(kiwByName("최우준").st.contact >= 64 && kiwByName("최우준").st.defense >= 62 && kiwByName("최우준").st.power >= 54, "최우준은 3학년 .409·3홈런, 볼 핸들링과 강한 송구의 유격수");
assert(kiwByName("김민준").st.stuff >= 62 && kiwByName("김민준").st.stamina >= 60, "김민준은 49⅓이닝 62K·WHIP 0.87의 선발형 우완");
assert(kiwByName("김정현").st.stuff >= 62 && kiwByName("김정현").st.control >= 60, "김정현은 54이닝 87K·13볼넷, 높은 타점과 변화구");
assert(kiwByName("박세준").st.stuff >= 58 && kiwByName("박세준").st.control >= 58, "박세준은 대학 18⅓이닝 23K·5볼넷");
assert(kiwByName("배정호").st.speed >= 64 && kiwByName("배정호").st.eye >= 60 && kiwByName("배정호").st.defense >= 58, "배정호는 통산 28도루·29볼넷의 유틸리티 유격수");
assert(kiwByName("김대승").st.velo >= 68 && kiwByName("김대승").st.stamina <= 50, "김대승은 최고 151km지만 부상·컨디션 난조로 실전 이닝이 적다");
assert(kiwByName("김대승").pitches.some((x) => x.k === "SP"), "김대승 스플리터 보유");
assert(kiwByName("조희성").st.contact >= 60 && kiwByName("조희성").st.defense >= 62 && kiwByName("조희성").st.speed >= 62, "조희성은 통산 .359·14도루의 전문 중견수");
assert.strictEqual(kiwByName("조희성").bats, "L", "조희성 좌타");
assert(kiwByName("김경록").st.control >= 60 && kiwByName("김경록").st.stamina <= 40, "김경록은 11⅔이닝 14K·1볼넷이지만 부상 복귀 전");
assert(kiwByName("이원영").st.control <= 42 && kiwByName("이원영").st.stuff >= 54, "이원영은 42⅔이닝 40K지만 32볼넷·9사구");
assert(kiwByName("김민서").st.stuff >= 58 && kiwByName("김민서").st.control >= 58, "김민서는 3학년 29⅔이닝 34K·8볼넷 ERA 1.52");
assert(kiwDrafted.every((p) => p.potential >= p.getTrueOvr()), "키움 잠재력은 현재 전력 이상");

assert(KIW.roster2G.length <= 30, `키움 2군 정원 초과: ${KIW.roster2G.length}명`);
assert(KIW.rosterDev.length <= 8, `키움 육성 정원 초과: ${KIW.rosterDev.length}명`);
assert((ctx.releasedPool || []).some((p) => p.formerTeamId === "KIW"), "키움 정리 하위 전력이 방출 시장에 등재돼야 함");

console.log("PASS 2027 실제 신인드래프트(키움) 11명 반영");

// ─────────────────────────── LG 트윈스 10명 ───────────────────────────
// LG는 매 라운드 10번째 지명권을 행사 · 김서준은 입단 협상 보류로 제외 · 계약금 전원 미공개(임시 추정액)
const LG_EXPECTED = [
  [1, 10, "윤예성", "SP", 17, 25000],
  [2, 20, "임호윤", "RP", 19, 15000],
  [3, 30, "김동주", "C", 22, 10000],
  [5, 50, "김건", "SS", 18, 6000],
  [6, 60, "이하람", "RF", 19, 5000],
  [7, 70, "조범규", "SP", 21, 4000],
  [8, 80, "이정호", "2B", 22, 4000],
  [9, 90, "박현민", "RP", 18, 3000],
  [10, 100, "이동욱", "3B", 18, 3000],
  [11, 110, "전율빈", "C", 18, 3000]
];
const LG = ctx.getTeam("LG");
assert(LG, "LG 구단이 없습니다");
const lgAll = LG.getAllPlayers();
const lgDrafted = lgAll.filter((p) => p.draftInfo && Number(p.draftInfo.year) === 2027);
assert.strictEqual(lgDrafted.length, 10, `LG 2027 실제 입단자 10명이어야 함 (현재 ${lgDrafted.length}명)`);
assert.strictEqual(lgDrafted.reduce((s, p) => s + (p.signingBonus || 0), 0), 78000, "LG 계약금 임시 추정 총액 7억 8천만 원(구단 미발표)");
assert.strictEqual(lgDrafted.some((p) => p.name === "김서준"), false, "김서준은 입단 협상 보류로 제외");
assert.strictEqual(LG.roster1G.some((p) => p.draftInfo && Number(p.draftInfo.year) === 2027), false, "LG 신인도 1군이 아닌 2군/육성군 배정");

for (const [round, overall, name, pos, age, bonus] of LG_EXPECTED) {
  const p = lgAll.find((x) => x.name === name && x.draftInfo && x.draftInfo.year === 2027);
  assert(p, `LG ${round}R ${name} 선수가 로스터에 없습니다`);
  assert.strictEqual(p.draftInfo.round, round, `LG ${name} 라운드`);
  assert.strictEqual(p.draftInfo.overallPick, overall, `LG ${name} 전체순번`);
  assert.strictEqual(p.pos, pos, `LG ${name} 포지션`);
  assert.strictEqual(p.age, age, `LG ${name} 나이`);
  assert.strictEqual(p.signingBonus, bonus, `LG ${name} 계약금`);
  assert.strictEqual(p.status, round <= 3 ? "2GUN" : "YUKSEONG", `LG ${name} 배정`);
}

// 백성진 스카우트팀장 총평·구단 지명 코멘트·아마추어 기록에서 확인된 강점과 보완점
const lgByName = (n) => lgAll.find((p) => p.name === n && p.draftInfo && p.draftInfo.year === 2027);
assert(lgByName("윤예성").st.velo >= 74 && lgByName("윤예성").st.stamina >= 64, "윤예성은 공식 154km·58⅓이닝의 장신 파이어볼러");
assert(lgByName("윤예성").st.stuff >= 64 && lgByName("윤예성").pitches.some((x) => x.k === "CB"), "윤예성은 각이 큰 커브를 카운트·결정구로 활용");
assert.strictEqual(lgByName("윤예성").bats, "L", "윤예성 좌타");
assert(lgByName("임호윤").st.control >= 64 && lgByName("임호윤").st.velo >= 68, "임호윤은 낮은 코스 커맨드와 최고 153km 속구");
assert(lgByName("김동주").st.contact >= 66 && lgByName("김동주").st.eye >= 60, "김동주는 대학 4학년 .405·U-23 대표 공격형 포수");
assert(lgByName("김동주").st.defense <= 56, "김동주 프로 수준 블로킹·팝타임은 검증 전");
assert(lgByName("김건").st.contact >= 64 && lgByName("김건").st.speed >= 62, "김건은 .492·13도루의 우타 유격수");
assert(lgByName("이하람").st.contact >= 58 && lgByName("이하람").st.defense >= 58, "이하람은 .359·강한 어깨의 외야수");
assert(lgByName("조범규").st.control >= 62 && lgByName("조범규").st.stamina >= 58, "조범규는 56⅔이닝 46K·11BB의 안정적 제구 투수");
assert(lgByName("이정호").st.contact >= 56 && lgByName("이정호").st.defense >= 58, "이정호는 간결한 스윙과 빠른 판단의 2루수");
assert(lgByName("박현민").st.velo >= 70 && lgByName("박현민").st.control <= 46, "박현민은 최고 152km급 원석이지만 24이닝 21볼넷");
assert(lgByName("박현민").pitches.some((x) => x.k === "SP"), "박현민 스플리터 보유");
assert(lgByName("이동욱").st.power >= 54 && lgByName("이동욱").st.contact <= 54, "이동욱은 손목 힘이 좋은 중장거리 내야수");
assert(lgByName("전율빈").st.power >= 54 && lgByName("전율빈").st.defense >= 58, "전율빈은 4홈런 타격과 빠른 송구의 포수");
assert(lgDrafted.every((p) => p.potential >= p.getTrueOvr()), "LG 잠재력은 현재 전력 이상");

assert(LG.roster2G.length <= 30, `LG 2군 정원 초과: ${LG.roster2G.length}명`);
assert(LG.rosterDev.length <= 8, `LG 육성 정원 초과: ${LG.rosterDev.length}명`);
assert((ctx.releasedPool || []).some((p) => p.formerTeamId === "LG"), "LG 정리 하위 전력이 방출 시장에 등재돼야 함");

console.log("PASS 2027 실제 신인드래프트(LG) 10명 반영");

// 10개 구단 통합 — 110명 중 김서준(입단 협상 보류)을 제외한 109명은 ID 기준 한 번만 존재해야 한다
const rookies2027 = ctx.kboTeams.flatMap((t) => t.getAllPlayers()
  .filter((p) => p.draftInfo && Number(p.draftInfo.year) === 2027)
  .map((p) => ({ teamId: t.id, p })));
assert.strictEqual(rookies2027.length, 109, "10개 구단 실제 입단 신인은 총 109명");
assert.strictEqual(new Set(rookies2027.map((x) => x.p.id)).size, 109, "신인 ID 중복 생성 금지");
for (const team of ctx.kboTeams) {
  const teamRookies = team.getAllPlayers().filter((p) => p.draftInfo && Number(p.draftInfo.year) === 2027);
  assert.strictEqual(new Set(teamRookies.map((p) => p.name)).size, teamRookies.length, `${team.id} 신인 이름 중복`);
  for (const rookie of teamRookies) {
    const sameName = [...team.getAllPlayers(), ...(team.militaryList || [])].filter((p) => p.name === rookie.name);
    assert.strictEqual(sameName.length, 1, `${team.id}:${rookie.name} 동명이인은 접미사로 구분해야 함`);
  }
}
console.log("PASS 2027 신인 109명 ID·동명이인 통합 검증");