# KBO 단장 모드 — 나만의 야구 단장 만들기

KBO 구단 단장(GM)이 되어 **드래프트 · FA · 연봉 재계약 · 트레이드 · 외국인 영입 · 육성 · 재정**을 결정하는
프런트 오피스 시뮬레이션 게임입니다. 브라우저만 있으면 동작하는 **의존성 없는 단일 HTML 게임**입니다.

- 시즌 시뮬레이션: 정규시즌 144경기 + 포스트시즌 + 스토브리그 + 스프링캠프(52주 사이클)
- 규정 기반 시스템: 신인 드래프트(11R), 2차 드래프트(격년), 경쟁균형세(CBT), FA 등급/보상선수,
  아시아쿼터, 6주 대체 외국인, 상무 병역, 비FA 다년계약, 연봉조정위원회
- 리그 읽기: 순위표 탭의 **리그 건강도** 패널(리그 타율·OPS·ERA·K/9·팀 격차·스타 수·적자 구단·CBT 초과)
- 저장: 브라우저 `IndexedDB` (슬롯 3 + 빠른 저장) — 서버·설치 필요 없음

---

## 플레이 방법

| 방법 | 실행 파일 | 설명 |
|---|---|---|
| 개발/최신 소스 | `index.html` | `src/*.js` 15개 모듈을 그대로 로드. **더블클릭으로 실행 가능**(classic script). |
| 오프라인 배포판 | `dist/kbo-gm.html` | 모든 모듈을 한 파일로 합친 결과. 메일·USB·웹 호스팅 어디든 이 파일 하나만 있으면 동작. |

> 로컬 파일을 그냥 열기(`file://`)도 되지만, 브라우저 자동화 도구나 일부 보안 정책에서는 차단될 수 있습니다.
> 그 경우 저장소 폴더에서 `python -m http.server 8645 --bind 127.0.0.1` 를 실행한 뒤
> `http://127.0.0.1:8645/index.html` 로 접속하세요.

---

## 폴더 구조

```
.
├─ index.html                 게임 진입점 — src/*.js 를 순서대로 로드
├─ src/                       게임 소스 (15개 모듈, 전역 네임스페이스 KBO_GM 공유)
│   ├─ gm-schema.js           도메인 코어(Player·Team·POSITIONS·성장/노쇠·이름 생성)      1,208 lines
│   ├─ gm-match-sim.js        1경기 시뮬레이터(타석 단위 결과 생성·라인업 구성)             837 lines
│   ├─ gm-weekly-sim.js       주간 진행(일정·팬심·군 복무·6주 대체 외인·드래프트 트리거)   1,518 lines
│   ├─ gm-storage.js          IndexedDB 저장/불러오기 · 세이브 마이그레이션                 621 lines
│   ├─ gm-draft.js            신인 드래프트(11R) · 순위 역순 지명 · 계약금표                   881 lines
│   ├─ gm-offseason.js        FA 시장(등급/보상/잔류) · 연봉 재계약 · 외국인 계약             3,005 lines
│   ├─ gm-spring-camp.js      스프링캠프(장소·훈련 방향·성장/부상)                           918 lines
│   ├─ gm-extensions.js       포스트시즌 · CBT · 상무 · 2차 드래프트 · 시설 · 보호명단       5,314 lines
│   ├─ gm-setup.js            게임 초기 생성(10구단·각종 풀) · 2026 실제 초기 로스터          4,497 lines
│   ├─ gm-economy.js          구단 재정(수익·운영비·주간 정산·장부 마감)                      330 lines
│   ├─ gm-nonfa.js            비FA 다년계약 · 프랜차이즈 예외 · CBT 산정액                    508 lines
│   ├─ gm-retro.js            트레이드 장부 · 시즌 회고 · 트레이드 시즌 상한                   386 lines
│   ├─ gm-balance.js          8시즌 밸런스/검증 스위트                                      315 lines
│   ├─ gm-frontoffice.js      오늘의 할 일 · 리그 진단 지표 등 프런트 편의 기능               291 lines
│   └─ gm-ui.js               화면 렌더링·이벤트 배선(전체 코드의 약 1/4)                   8,085 lines
├─ dist/
│   └─ kbo-gm.html            ⚠️ 생성물 — `node tools/build.mjs` 로 재생성 (직접 편집 금지)
├─ tests/
│   ├─ verify.html            ⚠️ 생성물 — index.html + suites.js 에서 `node tools/sync-tests.mjs` 로 재생성
│   └─ suites.js              브라우저 4개 검증 스위트 러너 (수정은 이 파일에서)
├─ tools/
│   ├─ build.mjs              src + index.html → dist/kbo-gm.html (Node 내장 모듈만 사용)
│   ├─ sync-tests.mjs         index.html + tests/suites.js → tests/verify.html (--check 로 드리프트 검사)
│   ├─ verify.mjs             회귀 게이트 — 15개 모듈을 Node에서 실행 + 기준선 대조
│   ├─ uicheck.mjs            EGO 브라우저 축소 UI 계기판 (구조·대비·console·aria → docs/baseline-ui.json)
│   └─ code-map.mjs           docs/CODE-MAP.md 자동 생성 (모듈 · 줄 수 · 심볼 600+)
├─ package.json               npm run build / verify / codemap / check (의존성 0)
├─ docs/
│   ├─ STATE.md                         ★ 현재 검증 기준선 · 열린 리스크 · 세션 절차
│   ├─ CODE-MAP.md                      ⚙️ 자동 생성 코드 지도 (직접 편집 금지)
│   ├─ baseline.json                    회귀 판정 기준선 (verify 가 생성/대조)
│   ├─ 인수인계_다음세션.md / _2.md     작업 인수인계 — 단일 파일 시절 기준(상단에 안내 있음)
│   ├─ 작업계획_경제스케일업.md          경제 스케일업 트랙별 이력(E-1 ~ E-13)
│   └─ research/                        게임에 반영한 KBO 실측 자료
│       ├─ extracted/                    조사 문서에서 뽑은 텍스트(코드 반영의 직접 근거)
│       └─ raw/                          원본 PDF/DOCX (출처 보존용)
└─ legacy/                    (gitignore) 분리 이전 단일 파일·백업 — 로컬에만 보관
```

**모듈 의존 규칙:** 각 모듈은 즉시실행함수(IIFE)이며, `window.KBO_GM` 하나에 API를 붙여 공유합니다.
서로를 직접 `import` 하지 않고 전역 네임스페이스로만 통신합니다(빌드 시 단순 연결이 성립하는 이유).

---

## 개발

```bash
# 1) 소스를 수정한다:  src/*.js
# 2) 단일 파일 배포판을 다시 만든다
npm run build

# 3) dist 가 src 와 동기인지 확인 (갱신 없이 검사)
npm run build:check
```

- `build.mjs` 는 `index.html` 의 `<script src="src/...">` 태그를 원래의 인라인 형태로 되돌려
  순서대로 연결합니다. 즉 **빌드는 단순 연결**이라 동작이 바뀔 여지가 없습니다.
- `--check`: `dist/kbo-gm.html` 이 `src` 와 일치하는지 검사(불일치 시 exit 2).
- `--check-legacy`: 분리 이전 모놀리스(`legacy/kbo-gm.monolith.html`)와 **바이트 동일성** 검사.
  소스 분리가 기능을 바꾸지 않았음을 증명하는 1회성 검사이며, 이후 `src` 를 고치면 다르게 나오는 것이 정상입니다.

> `dist/kbo-gm.html` 은 생성물입니다. 반드시 `src/` 를 고치고 빌드하세요.
> `src/*.js` 는 후행 공백까지 그대로 보존되어야 하므로 `.editorconfig` 의
> `trim_trailing_whitespace = false` 설정을 끄지 마세요.

---

## 검증 (변경할 때마다)

검증은 **두 층**입니다.

| 도구 | 대상 | 용도 |
|---|---|---|
| `npm run verify` — Node, **의존성 0** | 시뮬레이션 15개 모듈 | 커밋 전 **회귀 감지 게이트**. 결정론적 |
| `tests/verify.html` — 브라우저 (생성물) | 실플레이 경로 전체(UI 포함) | 실브라우저 최종 확인 |
| `tools/uicheck.mjs` — EGO 브라우저 | UI(구조·대비·console·aria) | 디자인/레이아웃 변경 시 기준선 수치 대조 |

### 1) Node 회귀 게이트

```bash
npm run verify              # 기본: 필수 3스위트 + 검증 스위트 3회 (약 2분)
npm run verify:fast         # 빠른 확인: 검증 1회 (약 1분)
npm run verify:update       # 현재 결과를 기준선으로 기록 (의도한 변경일 때만)
```

- **종료 코드** `0` 통과 / `1` 필수 스위트 실패 / `2` 기준선 대비 회귀
- 기준선은 `docs/baseline.json` 에 저장하고, 현재값이 `평균 ± max(4×sd, 평균의 6%)` 를 벗어나면 `DRIFT` 로 보고합니다.
- **게임플레이 지표 게이트**: `FA 원소속 잔류율` — 4시즌 컨텍스트 **3표본 pooled**(2026-10-23~). 목표 65~70%(판정 허용 55~78%, pooled sd ≈4pp).
  `--fast` 에서는 시간 관계로 건너뜁니다.
  - 단일 표본은 sd ≈7pp(실측 55.6~74.8%)라 판정에 부적합해 pooled 로 전환했습니다. 수정 전 값(49.6%)과 기록 버그 재발(100%)은 여전히 걸립니다.
- **`--fast` 는 회귀 판정에 쓰지 마세요.** 검증 1회로는 지표 이탈이 회귀인지 실행 분산인지 구분할 수 없어,
  1회 실행에서는 **총체적 이탈(±15% 이상)** 만 실패로 처리하고 나머지는 경고로 남깁니다.
  확정 판정은 `npm run verify`(3회)로 하세요.
- 결과 상세는 `docs/verify-report.json` 에 기록됩니다(git 제외).

> ⚠️ **Node 와 브라우저 수치는 서로 다릅니다.** 실측 결과 —
> 초기 컨텍스트 생성은 양쪽이 **완전히 동일**하지만(선수명·OVR·연봉·로스터까지 일치),
> 시즌 진행 집계는 다릅니다. 양쪽 모두 고정 시드에서 각각 완벽히 재현되므로 난수 문제가 아니고,
> 확률 판정이 임계값 비교로 이뤄지는 카오스적 시뮬레이션이라 엔진별로 마지막 비트가 다른
> 초월함수 값 하나로도 궤적이 갈라지기 때문입니다(*추정* — 저장소·전역 컨텍스트·부팅 워밍·
> `gm-ui.js` 로드 여부는 모두 원인이 아님을 확인).
> 따라서 **기준선은 "Node 대 Node" 회귀 감지용**이며, 브라우저 실플레이의 절대 수치와 비교하면 안 됩니다.

### 1-B) CI (GitHub Actions)

`.github/workflows/verify.yml` 이 push/PR 마다 세 가지를 검사합니다.

1. **의존성 0 유지** — `package.json` 에 dependencies/devDependencies 가 생기면 실패
2. **`dist` 가 `src` 와 동기인가** — `node tools/build.mjs --check`
3. **하드 게이트 + 총체적 회귀** — `node tools/verify.mjs --fast`
4. **`docs/CODE-MAP.md` 가 최신인가** — `npm run codemap` 후 diff 가 없어야 함

> CI 는 `--fast`(1회)를 씁니다. `docs/baseline.json` 은 Node 24 / Windows 에서 기록됐고,
> 이 시뮬레이션은 엔진·플랫폼이 다르면 같은 시드에서도 지표가 갈라지기 때문입니다
> (Node ↔ 브라우저도 마찬가지 — `docs/STATE.md §2`).
> **회귀의 최종 판정은 로컬 `npm run verify`(3회)로 하세요.** CI 는 하드 실패와 ±15% 이상 이탈만 잡습니다.

같은 검사를 로컬에서 한 번에: `npm run ci`

### 2) 브라우저 확인

**`tests/verify.html` 을 브라우저로 열면**(index.html·suites.js 에서 생성되는 페이지) 아래 4개 스위트가 자동 실행되고 결과가 화면·콘솔에 출력됩니다.

| 스위트 | 내용 | 통과 기준 |
|---|---|---|
| `KBO_GM.TestRunner.runSelfDiagnosticTest()` | 365일 무인 시뮬레이션 | `ok:true`, `errors:[]` |
| `KBO_GM.Auditor.runWiringAudit1000()` | 1,000회(52,000주) 배선 감사 | `allAssertionsPassed:true` |
| `KBO_GM.Balance.runBalanceCheck()` | 8시즌 × 3회 밸런스 | `err:null` |
| `KBO_GM.Balance.runValidationSuite({seasons:8, runs:3})` | 실제 KBO 지표 목표표 대조 | 9항목 중 8항목 이상 |

추가로 브라우저 콘솔 에러 0건(favicon 404만 허용)을 확인합니다.

### 현재 검증 상태 (실측 · Node 5회 + 브라우저)

- **필수 3스위트: 전부 PASS** — 자가진단(365일) · 배선감사(1,000회/52,000주) · 밸런스(8시즌×3) `err:null`
- **검증 스위트: 평균 7/9 내외, 실행별 6~8** (2026-10-23 최근 6회: 8 · 7.67 · 6.33 · 7.67 · 7.67 · 7)
  - 실행마다 크게 흔들립니다. **9개 항목의 목표 구간이 전부 경계값**이라 각 항목이 사실상 동전던지기입니다.
  - 자주 실패하는 항목: `팀 OPS 상하위 격차`(경계) · `K/9`(≥7.00 경계) · `ERA 3.00 이하 비율`(경계)
  - 자주 통과하는 항목: `리그 ERA` · `36세+ 타석 점유` · `OVR 85+ 인원`(목표 4~10 재정의 후)
- `OVR 85+` 목표는 2026-10-22에 실측 기반 **4~10** 으로 재정의됐습니다(`docs/STATE.md` R2 해결 기록).

> ⚠️ **과거 문서의 "검증 8/9 PASS" 는 단일 실행의 행운이었습니다.**
> 실측 분포는 3~8이며, 앞으로는 단일 실행이 아니라 **분포(평균/최소)** 로 판단해야 합니다.
> 이것이 회귀 게이트(`npm run verify`)를 기준선 기반으로 만든 이유입니다.

---

## 설계 메모

- **경제 스케일:** 예산 ×2.5 · 연봉 ×1.8 을 전역 상수(`SALARY_SCALE`, `BUDGET_SCALE`)로 공유합니다.
  한쪽만 바꾸면 경제가 붕괴합니다(예산만 올리면 FA 독식, 연봉만 올리면 전 구단 적자).
- **CBT(경쟁균형세):** 상한은 실제 고정액(2025년 137.12억 → 연 5% 상향)을 사용합니다.
  상한만 실제값으로 바꾸고 스케일업을 빼면 아무도 초과하지 않아 제도가 죽습니다.
- **로스터:** 1군 29명(템플릿 28 + 아시아쿼터 1) · 2군 30명 · 육성 8명.
- **세이브:** IndexedDB에 저장합니다. `hydrateContext` 에 스케일 마이그레이션 마커가 있어
  구버전 세이브의 예산·연봉이 1회 변환됩니다(이중 스케일 방지).
- **draft/FA/외국인 지명 순서:** 전력 평준화를 위해 직전 순위 **역순**으로 진행합니다.

KBO 실측 자료를 근거로 반영한 항목과 이력은 `docs/작업계획_경제스케일업.md`,
작업 환경·검증 루틴·남은 과제는 `docs/STATE.md` 와 최신 `docs/인수인계_다음세션_5.md` 를 참고하세요.

---

## 알려진 리스크 (인지 필요)

현재 열린 리스크의 정본은 **`docs/STATE.md` §4** 입니다. 대표적으로:

1. **시뮬 코어 민감 구간** — 퓨처스→1군 적응 페널티, 감독 교체 버프, 타석 결과 계수는
   리그 OPS/ERA에 직접 영향을 줍니다. 조정 후 반드시 `npm run verify` 3회를 다시 돌리세요.
2. **uicheck 커버리지 한계** — UI 계기판은 1280/라이트 1케이스(좁은 폭·다크 미검출, STATE.md R10).
3. **리그 뉴스 렌더 비용** — 10시즌+ 세이브에서 미실측(장기 세이브 확보 대기).

---

## GitHub에 올리기

```bash
cd "C:\Users\jusee\OneDrive\Desktop\야구단장모드"
git init -b main
git add .
git commit -m "feat: KBO 단장 모드 최초 공개 (모듈 분리 + 검증 스위트)"
git remote add origin https://github.com/<사용자>/<저장소>.git
git push -u origin main
```

- `.gitattributes` 에 `* text=auto eol=lf` 를 지정해 두었습니다. Windows 에서 클론/체크아웃해도
  LF 가 유지되어야 `node tools/build.mjs --check` 가 계속 통과합니다.
- 웹에서 바로 플레이하려면 **Settings → Pages → Deploy from a branch → `main` / `(root)`** 로 설정하세요.
  `index.html` 이 진입점이라 그대로 서빙됩니다.
- `legacy/` 는 `.gitignore` 로 제외됩니다(분리 이전 모놀리스·백업 보관용, 리포지터리에는 올라가지 않음).

---

## 라이선스

**All rights reserved.** 별도 라이선스를 부여하지 않습니다.
코드는 열람·학습 목적으로 공개되지만, 복제·배포·2차적 저작물 작성에는 저작권자의 허락이 필요합니다.

이 게임은 KBO 및 각 구단과 무관한 **비공식 팬 프로젝트**이며, 등장하는 선수·구단 명칭은
실제 데이터를 참고한 시뮬레이션 목적의 사용입니다.
