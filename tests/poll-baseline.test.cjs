const test = require("node:test");
const assert = require("node:assert/strict");
const { simulate } = require("./sim/poll-baseline.cjs");

test("固定種子的輪詢排程可重播，每次換頁均套用且沒有跳過查詢週期", async () => {
  const config = { n: 3, rounds: 8, seed: 42 };
  const a = await simulate(config);
  assert.deepEqual(await simulate(config), a);
  assert.equal(a.samples, 24);
  assert.ok(a.maxMs <= 1500 + 2 * a.rtt + 20);
});

test("提示全部遺失時沿用例行輪詢，正常提示可提早更新", async () => {
  const config = { n: 3, rounds: 8, seed: 42 };
  const a = await simulate(config);
  const missing = await simulate({ ...config, notifyDelay: 50, loss: 1 });
  assert.deepEqual(missing, { ...a, notifyDelay: 50, loss: 1 });
  const b = await simulate({ ...config, notifyDelay: 50 });
  assert.equal(b.samples, a.samples);
  assert.ok(b.medianMs < a.medianMs);
});
