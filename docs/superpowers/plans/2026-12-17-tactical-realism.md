# 경기 운용 현실화(대타·대주자·대수비·희생타·주루 이벤트) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** KBO 경기 시뮬레이션에 벤치 교체, 희생번트·희생플라이, 폭투·포일·보크·3루/더블 도루를 추가하고 기록을 공식 야구 규칙에 맞게 보정한다.

**Architecture:** 기존 `simulateMatch`/`playHalfInning` 상태(`batterBoxes`, `bases`, `outs`, `pitcherBoxes`)를 유지한 채 교체·작전·주루 판정을 같은 지점에 추가한다. 새 UI나 저장 형식은 만들지 않고, 박스스코어 필드와 기존 OBP 계산만 필요한 범위에서 확장한다.

**Tech Stack:** 순수 JavaScript UMD 모듈, Node `assert` 기반 테스트, 기존 `tools/run-tests.mjs`/`tools/verify.mjs`.

## Global Constraints

- 실제 선수 계약·연도별 결과를 하드코딩하지 않고 능력치와 난수로 결정한다.
- 공식 기록: `PA = AB + BB + HBP + SF + SH`, OBP 분모는 `AB + BB + HBP + SF`다.
- 기존 KBO 규칙(정규시즌 11회, 포스트시즌 15회)과 현재 잠실 파크팩터를 유지한다.
- `.gstack/`, `.impeccable/`, `.playwright-mcp/`, 사용자 문서·PDF는 커밋하지 않는다.
- 각 단계는 실패 테스트 확인 후 구현하고, 마지막에 전체 테스트·빌드·동기화·`verify:fast`·CI를 확인한다.

## Review Focus

- 교체 선수가 같은 경기에 중복 출전하거나 원래 선수의 이전 타석 기록이 사라지지 않아야 한다.
- SF/SH는 타수에서 빠지고, OBP가 희생번트 때문에 부당하게 하락하지 않아야 한다.
- 도루 실패·보크·폭투·포일·번트로 3아웃이 되면 즉시 반이닝이 끝나야 한다.
- 대수비 교체 뒤 현재 투수와 이후 등판 투수 모두 새 `teamDefense`를 사용해야 한다.
- 주자가 없을 때는 폭투·포일·보크·도루·번트가 발생하지 않아야 한다.

---

### Task 1: 희생플라이·희생번트와 공식 타석/OBP 기록

**Files:**
- Modify: `src/gm-match-sim.js` (`createBatterBox`, `resolvePlateAppearance`, `playHalfInning`, 시즌 기록 합산)
- Modify: `src/gm-schema.js`, `src/gm-weekly-sim.js`, `src/gm-legacy.js`, `src/gm-ui.js`, `src/gm-balance.js` (OBP 분모)
- Test: `tests/sacrifice-events-test.js`

**Interfaces:**
- 타자 박스에 `sf`, `sh`를 추가하고 시즌 `rec.sf`, `rec.sh`로 합산한다.
- `resolvePlateAppearance` 결과에 `'SF'`를 추가한다.
- 모든 OBP 계산은 `(H + BB + HBP) / (AB + BB + HBP + SF)`를 사용한다.

- [ ] **Step 1: 실패 테스트 작성** — 200경기에서 SF·SH가 발생하는지, `pa === ab + bb + hbp + sf + sh`, SF/SH의 `ab` 미증가를 검증한다.
- [ ] **Step 2: RED 확인** — `node tests/sacrifice-events-test.js`가 `sf` 필드 부재로 실패하는지 확인한다.
- [ ] **Step 3: SF 구현** — 3루 주자·2아웃 미만의 범타 일부를 SF로 분리하고 타수 없이 1아웃·타점·3루 주자 득점을 처리한다. 기존 생산적 범타 득점과 합쳐 전체 득점률이 급증하지 않게 OUT 득점 확률을 함께 조정한다.
- [ ] **Step 4: SH 구현** — 7회 이후 ±1점, 무아웃 1루, 약한 타자일 때만 낮은 확률로 번트를 선택한다. 1아웃·주자 1루 진루·타수 미산입으로 처리한다.
- [ ] **Step 5: OBP 분모 수정 및 GREEN 확인** — 위 5개 파일의 OBP 계산을 통일하고 테스트를 통과시킨다.
- [ ] **Step 6: Commit** — `feat(sim): add sacrifice flies and bunts`.

### Task 2: 대타·대주자

**Files:**
- Modify: `src/gm-match-sim.js` (`buildMatchLineup`, `createTeamMatchState`, `playHalfInning`, 박스스코어 마감)
- Test: `tests/bench-substitution-test.js`

**Interfaces:**
- `buildMatchLineup` 반환값에 `bench`를 추가한다.
- 팀 상태에 `benchBatters`, `usedBenchIds`, `retiredBatterBoxes`를 둔다.
- 교체 출전자도 기존 `createBatterBox(player, fieldPos, batOrder)`를 사용한다.

- [ ] **Step 1: 실패 테스트 작성** — 후반 접전에서 대타·대주자 출전이 발생하고, 벤치 선수 중복 기용이 없으며, 원래 선수와 교체 선수의 PA가 각각 보존되는지 검증한다.
- [ ] **Step 2: RED 확인** — 현재 엔진에서는 교체 출전 기록이 없어 실패하는지 확인한다.
- [ ] **Step 3: 대타 구현** — 7회 이후 3점 이내에서 벤치 타자의 타격·좌우 상성이 현저히 좋을 때만 교체한다. 원래 박스는 `retiredBatterBoxes`로 옮기고 같은 타순에 새 박스를 놓는다.
- [ ] **Step 4: 대주자 구현** — 7회 이후 동점/1점차 1루에서 주력이 더 빠른 벤치 선수로 교체하고 같은 타순을 잇는다.
- [ ] **Step 5: GREEN 확인 및 Commit** — `node tests/bench-substitution-test.js` 통과 후 `feat(sim): add pinch hitters and runners`로 커밋한다.

### Task 3: 후반 대수비

**Files:**
- Modify: `src/gm-match-sim.js` (수비 반 이닝 시작, `teamDefense` 재계산, 투수 교체 승계)
- Test: `tests/bench-substitution-test.js`

**Interfaces:**
- 현재 라인업의 포지션 가중치로 `teamDefense`를 다시 계산하는 내부 함수를 둔다.
- 대수비는 Task 2의 `benchBatters`, `usedBenchIds`, `retiredBatterBoxes`를 공유한다.

- [ ] **Step 1: 실패 테스트 작성** — 8회 이후 리드 상황에서 수비 교체가 발생하고 교체 뒤 `currentPitcherBox.teamDefense`가 새 라인업 값으로 바뀌는지 검증한다.
- [ ] **Step 2: RED 확인** — 수비 교체 기록이 없어 실패하는지 확인한다.
- [ ] **Step 3: 대수비 구현** — 리드 중인 수비 팀이 8회 이후이고 벤치 선수의 수비·숙련도가 더 좋은 외야/1루에 한해 교체한다. 현재·이후 투수의 팀 수비 값을 갱신한다.
- [ ] **Step 4: GREEN 확인 및 Commit** — `feat(sim): add late defensive replacements`.

### Task 4: 폭투·포일·보크·3루/더블 도루

**Files:**
- Modify: `src/gm-match-sim.js` (`createPitcherBox`, `playHalfInning`, 시즌 기록 합산)
- Test: `tests/baserunning-events-test.js`

**Interfaces:**
- 투수 박스에 `wp`, `bk`, 타자 박스에 `pb`, `sb2`, `sb3`를 둔다.
- 주루 이벤트는 기존 `scoreRunner`를 사용해 득점·책임 투수·비자책 판정을 공유한다.

- [ ] **Step 1: 실패 테스트 작성** — 200경기에서 WP·PB·BK·3루 도루가 발생하고, 무주자에서는 해당 이벤트가 0건인지, CS/아웃 처리 뒤 아웃 수가 3을 넘지 않는지 검증한다.
- [ ] **Step 2: RED 확인** — 새 이벤트 필드가 없어 실패하는지 확인한다.
- [ ] **Step 3: WP/PB/BK 구현** — 주자 있는 타석에서 제구·포수 수비 기반의 낮은 확률로 판정하고 주자를 1루씩 진루시킨다. 득점은 타점 없이 처리한다.
- [ ] **Step 4: 3루/더블 도루 구현** — 기존 2루 도루 공식과 포수 어깨 보정을 재사용하되 시도·성공 확률을 낮춘다. 실패 시 지정 주자만 아웃 처리한다.
- [ ] **Step 5: GREEN 확인 및 Commit** — `feat(sim): add advanced baserunning events`.

### Task 5: 통합 검증과 배포

**Files:**
- Modify: `dist/kbo-gm.html`, `docs/CODE-MAP.md`
- Verify: `tests/*-test.js`, `tools/verify.mjs`, GitHub Actions

- [ ] **Step 1: 회귀 확인** — `node tools/run-tests.mjs` 전체 PASS.
- [ ] **Step 2: 생성물 갱신** — `node tools/build.mjs; node tools/sync-tests.mjs; node tools/code-map.mjs`.
- [ ] **Step 3: 밸런스 확인** — `npm run verify:fast`에서 리그 OPS·ERA·K/9가 목표 범위를 유지하는지 확인하고, 득점 인플레이션이 있으면 새 이벤트 확률만 보정한다.
- [ ] **Step 4: Commit·push·CI 확인** — 생성물을 포함해 푸시하고 최종 Actions run이 success인지 확인한다.
