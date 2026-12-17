// 땅볼 진루·필더초이스 회귀 테스트 — 일반 땅볼 아웃에서 주자가 진루하고, 선행 주자만 아웃되는 선택을 반영한다.
import assert from "node:assert";
import { loadGM } from "./_lib.js";

const GM = loadGM();
const advance = GM.advanceRunnersOnGroundOut;
assert.strictEqual(typeof advance, "function", "땅볼 주자 진루 함수가 없음");

const runner = (name) => ({ batterBox: { name } });
const self = runner("타자");

// 1) 필더초이스: 1루 주자만 아웃되고 타자가 1루에 남는다
{
  const r1 = runner("1루주자");
  const r2 = runner("2루주자");
  const out = advance([r1, r2, null], self, () => 0.05);
  assert.strictEqual(out.fieldersChoice, true);
  assert.strictEqual(out.bases[0], self);
  assert.strictEqual(out.bases[1], r2, "필더초이스와 무관한 2루 주자가 사라짐");
  assert.strictEqual(out.bases[2], null);
}

// 2) 일반 땅볼 아웃: 타자는 아웃, 1루→2루·2루→3루 진루
{
  const r1 = runner("1루주자");
  const r2 = runner("2루주자");
  const rolls = [0.5, 0.4]; // 필더초이스 아님, 2루→3루 성공
  const out = advance([r1, r2, null], self, () => rolls.shift());
  assert.strictEqual(out.fieldersChoice, false);
  assert.strictEqual(out.bases[0], null, "타자가 1루에 남아 있음");
  assert.strictEqual(out.bases[1], r1);
  assert.strictEqual(out.bases[2], r2);
}

// 3) 3루가 비어 있지 않으면 2루 주자는 제자리, 기존 3루 주자는 보존
{
  const r1 = runner("1루주자");
  const r2 = runner("2루주자");
  const r3 = runner("3루주자");
  const out = advance([r1, r2, r3], self, () => 0.5);
  assert.strictEqual(out.bases[1], r1);
  assert.strictEqual(out.bases[2], r3, "3루 점유 상태에서 2루 주자가 3루를 덮어씀");
}

// 4) 1루 주자가 없으면 필더초이스 판정 없이 2루→3루만 시도
{
  const r2 = runner("2루주자");
  let calls = 0;
  const out = advance([null, r2, null], self, () => { calls++; return 0.4; });
  assert.strictEqual(out.fieldersChoice, false);
  assert.strictEqual(out.bases[2], r2);
  assert.strictEqual(calls, 1, "불필요한 난수 소비");
}

// 5) 주자가 없으면 아무 일도 일어나지 않는다
{
  let calls = 0;
  const out = advance([null, null, null], self, () => { calls++; return 0.1; });
  assert.strictEqual(out.bases.length, 3);
  assert(out.bases.every((b) => b === null));
  assert.strictEqual(out.fieldersChoice, false);
  assert.strictEqual(calls, 0);
}

console.log("ALL PASS");
