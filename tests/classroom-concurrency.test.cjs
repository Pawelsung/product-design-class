const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const scripts = ["content", "catalog", "common", "tools", "focus", "student"].map(name => {
  const filename = path.join(__dirname, "../js", name + ".js");
  return new vm.Script(fs.readFileSync(filename, "utf8"), { filename });
});
const flush = () => new Promise(resolve => setImmediate(resolve));

// 每台平板有自己的全域變數、裝置識別碼、草稿與畫面。共用模擬時鐘和 RPC。
function tablet(seat, clock, rpc) {
  const app = {}, events = {}, store = new Map();
  const context = vm.createContext({
    ...clock, setInterval() {}, URLSearchParams, location: { search: "" },
    window: { scrollTo() {}, addEventListener() {} }, Image: class {}, navigator: {}, ART: {},
    document: {
      hasFocus: () => true,
      getElementById: id => id === "app" ? app : null,
      addEventListener: (name, cb) => { (events[name] ||= []).push(cb); }, // focus.js 也監聽 click
      querySelector: () => null, querySelectorAll: () => [],
      createElement: () => ({ querySelectorAll: () => [] })
    },
    localStorage: {
      getItem: key => store.get(key) ?? null,
      setItem: (key, value) => store.set(key, value),
      removeItem: key => store.delete(key)
    }
  });
  const run = source => vm.runInContext(source, context);
  for (const script of scripts) script.runInContext(context);
  context.rpc = rpc;
  run('CODE = "1234"');
  const answer = "虛構回答[" + seat + "]";
  return {
    seat, answer, app, run, device: run("DEVICE"),
    send() {
      events.input.forEach(cb => cb({ target: { dataset: { bind: "wall" }, value: answer } }));
      return Promise.all(events.click.map(cb => cb({ target: { closest: q => q === "[data-act]" ? { dataset: { act: "send" } } : null } })));
    }
  };
}

test("30 台平板同時送出，斷線與回應遺失後重試沿用原請求，恢復後只顯示本人作答", async t => {
  let now = 0;
  const timers = new Map();
  const clock = {
    setTimeout(cb, ms) {
      const id = Symbol();
      timers.set(id, { cb, at: now + ms });
      return id;
    },
    clearTimeout: id => timers.delete(id)
  };
  async function tick(at) {
    now = at;
    for (const [id, timer] of timers) {
      assert.ok(timer.at >= now, "不可跳過已到期的計時器");
      if (timer.at !== now) continue;
      timers.delete(id);
      timer.cb();
    }
    await flush();
  }

  const calls = [], rows = new Map(), receipts = new Map();
  async function rpc(fn, input) {
    const args = structuredClone(input);
    const seat = seats.get(args.p_device);
    assert.ok(seat);
    assert.equal(args.p_code, "1234");
    calls.push({ fn, args, seat, at: now });
    // 同一批請求全數進入後才回覆，包含 30 筆尚未收到確認的送出。
    await Promise.resolve();
    const network = { ok: false, error: "NETWORK" };
    if (seat <= 3 && offline) return network;
    if (fn === "lesson_poll") {
      return {
        ok: true, status: "active", seat, group: Math.ceil(seat / 5),
        session: { id: "local-test", lesson: 1, seats: 30,
          state: { focus: { off: true }, page: "1-2", pages: { "1-2": { open: true } } } },
        mine: rows.has(seat) ? [structuredClone(rows.get(seat))] : []
      };
    }
    assert.equal(fn, "lesson_save");
    assert.equal(args.p_kind, "p");
    assert.equal(args.p_page, "1-2");
    assert.equal(args.p_send, true);
    assert.ok(args.p_req);
    if (receipts.has(args.p_req)) return receipts.get(args.p_req);
    const receipt = { ok: true, sent_ms: 10000 + now };
    receipts.set(args.p_req, receipt);
    rows.set(seat, { page: args.p_page, owner: "p" + seat, data: args.p_value, sent: args.p_value, sent_ms: receipt.sent_ms });
    // 4–6 號第一次已寫入但沒收到確認，重送時靠請求編號取得原收據。
    return seat >= 4 && seat <= 6 && now === 0 ? network : receipt;
  }

  let offline = false;
  const students = Array.from({ length: 30 }, (_, i) => tablet(i + 1, clock, rpc));
  const seats = new Map(students.map(s => [s.device, s.seat]));
  assert.equal(seats.size, 30);
  await Promise.all(students.map(s => s.run("poll()")));
  offline = true;
  const sending = students.map(s => s.send());
  assert.equal(calls.filter(c => c.fn === "lesson_save").length, 30);
  assert.equal(rows.size, 0);
  await Promise.all(sending);
  await flush();
  assert.equal(rows.size, 27);
  await tick(1200);
  await tick(1500);
  for (const s of students) {
    assert.equal(s.run("S.net"), s.seat > 3);
    assert.equal(s.run("val(curPage()).text"), s.answer);
  }
  offline = false;
  await tick(2400);

  const saves = calls.filter(c => c.fn === "lesson_save");
  const polls = calls.filter(c => c.fn === "lesson_poll");
  assert.equal(saves.length, 39);
  assert.equal(polls.length, 87); // 30 次初始輪詢、30 次送出後更新、27 次前景輪詢。
  assert.equal(rows.size, 30);
  assert.equal(receipts.size, 30);
  for (const s of students) {
    const attempts = saves.filter(c => c.seat === s.seat);
    assert.deepEqual(attempts.map(c => c.at), s.seat <= 3 ? [0, 1200, 2400] : s.seat <= 6 ? [0, 1200] : [0]);
    for (const attempt of attempts) assert.deepEqual(attempt.args, attempts[0].args);
    assert.equal(rows.get(s.seat).sent.text, s.answer);
    assert.equal(s.run("S.net"), true);
    assert.equal(s.run("S.seat"), s.seat);
    assert.equal(s.run("pendingSaves.size"), 0);
    assert.equal(s.run("S.status[dkey(curPage())]"), "sent");
    assert.equal(s.run("S.mine.length"), 1);
    assert.equal(s.run("S.mine[0].owner"), "p" + s.seat); // 確認已讀回伺服器資料。
    assert.equal(s.run("S.mine[0].sent.text"), s.answer);
    assert.deepEqual(s.app.innerHTML.match(/虛構回答\[\d+\]/g), [s.answer]);
    assert.match(s.app.innerHTML, /已送出/);
  }
  t.diagnostic(`模擬 2.4 秒內共 ${calls.length} 次本機 RPC，輪詢 ${polls.length} 次，送出 ${saves.length} 次（含重試 ${saves.length - receipts.size} 次）`);
});
