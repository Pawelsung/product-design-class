// node tests/sim/poll-baseline.cjs。只量虛擬排程，不連線、不量瀏覽器繪製。
const assert = require("node:assert/strict");
const { tablet } = require("./tablet.cjs");

async function simulate({ n = 30, rounds = 50, rtt = 50, seed = 1218, notifyDelay = null, loss = 0 } = {}) {
  let now = 0, serial = 0, rev = 0, polls = 0;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  // 提示遺失使用獨立亂數，確保 A/B 的換頁時間與裝置起始相位完全相同。
  let deliverySeed = seed ^ 0x5a5a5a5a;
  const lost = () => ((deliverySeed = (Math.imul(deliverySeed, 1664525) + 1013904223) >>> 0) / 2 ** 32) < loss;
  const queue = new Map();
  const clock = {
    Date: class extends Date { static now() { return now; } },
    setTimeout(fn, ms) {
      queue.set(++serial, { at: now + ms, fn });
      return serial;
    },
    clearTimeout(id) { queue.delete(id); }
  };
  const later = clock.setTimeout;
  const period = 1500 + rtt + 5;
  const clicks = [], results = Array.from({ length: rounds }, () => []);
  let end = period * 2;
  for (let i = 0; i < rounds; i++) {
    end += 3000 + Math.floor(random() * 4001);
    clicks.push(end);
    later(() => { rev++; }, end + rtt / 2 + 10);
  }
  for (let seat = 1; seat <= n; seat++) {
    let lastStart, seen = 0, previousHTML;
    const student = tablet(seat, clock, fn => {
      assert.equal(fn, "lesson_poll");
      if (lastStart !== undefined && notifyDelay === null) assert.equal(now - lastStart, period);
      lastStart = now;
      polls++;
      return new Promise(resolve => later(() => {
        // 伺服器讀取當下決定回應，傳回途中可能又換頁。
        const version = rev, page = version % 2 ? "1-3" : "1-2";
        later(() => {
          resolve({ ok: true, now, status: "active", seat, group: Math.ceil(seat / 5),
            session: { lesson: 1, seats: n, rev: version,
              state: { draftId: "sim", focus: {off:true}, page, pages: {} } } });
          later(() => {
            assert.equal(student.run("S.lastPage"), page);
            if (version !== seen) {
              assert.equal(version, seen + 1);
              assert.notEqual(student.app.innerHTML, previousHTML);
              results[version - 1].push(now - clicks[version - 1]);
              seen = version;
            }
            previousHTML = student.app.innerHTML;
          }, 0);
        }, 5 + rtt / 2);
      }, rtt / 2));
    });
    later(() => student.run("poll()"), Math.floor(random() * period));
    // 僅測試提示到達後重新抓取的排程。未連接任何真實通道。
    if (notifyDelay !== null) clicks.forEach((click, index) => {
      if (lost()) return;
      later(() => {
        if (seen < index + 1) student.run("poll()");
      }, click + rtt + 10 + notifyDelay);
    });
  }
  while (queue.size) {
    let next;
    for (const [id, job] of queue) if (!next || job.at < next.at) next = { id, ...job };
    if (next.at > end + period * 2) break;
    now = next.at;
    queue.delete(next.id);
    next.fn();
    await new Promise(done => setImmediate(done));
  }
  for (const row of results) assert.equal(row.length, n);
  function median(values) {
    const sorted = [...values].sort((a,b) => a-b);
    return (sorted[Math.floor((sorted.length-1)/2)] + sorted[Math.floor(sorted.length/2)]) / 2;
  }
  const samples = results.flat().sort((a,b) => a-b);
  return { n, rounds, rtt, notifyDelay, loss, polls, samples: samples.length, medianMs: median(results.map(median)),
    p95Ms: samples[Math.ceil(samples.length * .95)-1], maxMs: samples.at(-1) };
}
module.exports = { simulate };
if (require.main === module) (async () => {
  console.log("模擬按下換頁到邏輯頁更新（毫秒），不含實體網路及繪製");
  for (const rtt of [30,50,100,200]) console.log(JSON.stringify(await simulate({ rtt })));
  if (process.argv.includes("--hints")) {
    for (const notifyDelay of [0,50,200]) {
      for (const loss of [0,0.05,1]) console.log(JSON.stringify(await simulate({ notifyDelay, loss })));
    }
  }
})();
