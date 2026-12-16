const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const flush = () => new Promise(done => setImmediate(done));
const fail = error => ({ ok: false, error });
const lesson = rev => ({
  ok: true, session: { id: "A", rev, code: "1234", lesson: 1, seats: 1, state: {}, groups: {}, reps: { "1-5": {}, "1-7": {}, "1-8": {} } },
  private: { rev }, devices: [{ seat: 1, status: "active" }], responses: [{ rev }]
});

function teacher(first, mode = "console") {
  const timers = new Map(), events = {}, calls = [], replies = [first];
  const empty = { querySelector: () => null, querySelectorAll: () => [] };
  const app = { ...empty }, bar = {};
  const on = (event, fn) => { events[event] = fn; };
  const document = {
    ...empty, addEventListener: on, body: { classList: { add() {}, remove() {} } },
    getElementById: id => id === "app" ? app : id === "netbar" ? bar : null
  };
  const context = vm.createContext({
    document, addEventListener: on, URLSearchParams, URL, ART: {},
    location: { search: "?s=A&mode=" + mode, href: "https://example.invalid/teacher.html" },
    window: { scrollTo() {}, addEventListener: on }, localStorage: { getItem: () => '"token"', removeItem() {} },
    setInterval() {}, clearTimeout: id => timers.delete(id),
    setTimeout: (fn, ms) => { timers.set(fn, ms); return fn; }
  });
  const run = src => vm.runInContext(src, context);
  const load = file => run(fs.readFileSync(path.join(__dirname, "../js", file + ".js"), "utf8"));
  ["content", "catalog", "common", "tools", "focus", "class-manager"].forEach(load);
  context.rpc = (fn, args) => {
    // 這幾個和主要輪詢分開抓，失敗也不影響課堂
    if (/^lesson_(teacher_focus|teacher_live|course_names)$/.test(fn)) return Promise.resolve({ ok: false });
    calls.push({ fn, args });
    assert.ok(replies.length, "未預期的 RPC " + fn);
    return replies.shift();
  };
  load("teacher");
  run('Math.random = () => 0.5; toast = () => {}');
  run('T.tab = "login"');
  return {
    app, bar, document, events, calls, replies, run, timers, state: run("T"),
    fire(...results) {
      replies.push(...results);
      assert.equal(timers.size, 1);
      const fn = timers.keys().next().value;
      timers.delete(fn);
      return fn();
    }
  };
}

test("初次驗證失效或找不到課堂，停止排程且切回前景不再呼叫", async () => {
  for (const error of ["TEACHER_AUTH", "NO_SESSION"]) {
    const t = teacher(fail(error));
    if (error === "NO_SESSION") t.replies.push([], []);
    await flush();
    assert.equal(t.state.phase, error === "NO_SESSION" ? "sessions" : "login");
    assert.equal(t.timers.size, 0);
    t.events.visibilitychange();
    t.events.online();
    assert.equal(t.calls.filter(c => c.fn === "lesson_teacher_poll").length, 1);
  }
});

test("使用中失去登入或課堂，即使正在編輯也清空舊畫面與資料", async () => {
  for (const error of ["TEACHER_AUTH", "NO_SESSION"]) {
    const t = teacher(lesson(1));
    await flush();
    t.document.activeElement = { tagName: "TEXTAREA" };
    await t.fire(fail(error), [], []);
    assert.match(t.app.innerHTML, error === "NO_SESSION" ? /最近的課堂/ : /老師登入/);
    assert.equal(t.state.session, null);
    assert.equal(t.state.priv, null);
    assert.equal(t.state.responses.length + t.state.devices.length, 0);
    assert.equal(t.timers.size, 0);
  }
});

test("登出後收到舊回應，重新登入同一堂也不能覆蓋新資料", async () => {
  let resolve;
  const t = teacher(new Promise(done => { resolve = done; }));
  t.run("logout()");
  t.replies.push(lesson(2));
  await t.run('T.token = "token"; T.tab = "login"; boot()');
  resolve(lesson(3));
  await flush();
  assert.equal(t.state.session.rev, 2);
  assert.equal(t.timers.size, 1);
  t.run("logout()");
  assert.equal(t.timers.size, 0);
});

test("切回前景後忽略較早發出的成功與錯誤回應，保留唯一的排程", async () => {
  for (const old of [lesson(1), fail("NETWORK"), fail("TEACHER_AUTH"), fail("NO_SESSION")]) {
    let resolve;
    const t = teacher(new Promise(done => { resolve = done; }));
    t.replies.push(lesson(2));
    t.events.visibilitychange();
    await flush();
    resolve(old);
    await flush();
    assert.equal(t.state.session.rev, 2);
    assert.equal(t.state.priv.rev, 2);
    assert.equal(t.state.net, true);
    assert.equal(t.timers.size, 1);
    await t.fire(lesson(1));
    assert.equal(t.state.session.rev, 2);
  }
});

test("控制台與投影首次斷線顯示重試，恢復後保留資料並依前背景調整頻率", async () => {
  for (const mode of ["console", "screen"]) {
    const t = teacher(fail("NETWORK"), mode);
    await flush();
    assert.match(t.app.innerHTML, /重新連線/);
    assert.deepEqual([...t.timers.values()], [2000]);
    t.document.hidden = true;
    await t.fire(lesson(1));
    assert.match(t.app.innerHTML, /1234/);
    assert.deepEqual([...t.timers.values()], [4000]);
    await t.fire(fail("NETWORK"));
    assert.equal(t.bar.hidden, false);
    assert.equal(t.state.session.rev, 1);
    t.document.hidden = false;
    t.replies.push(lesson(2));
    await t.events.online();
    assert.equal(t.bar.hidden, true);
    assert.equal(t.state.session.rev, 2);
    assert.deepEqual([...t.timers.values()], [1000]);
  }
});

test("寫入期間登入失效，遲到的成功回應不再操作已清空的課堂", async () => {
  const t = teacher(lesson(1));
  await flush();
  let resolve;
  t.replies.push(new Promise(done => { resolve = done; }));
  const write = t.run('patchState(s => { s.page = "1-2"; })');
  await t.fire(fail("TEACHER_AUTH"));
  resolve({ ok: true, rev: 2 });
  assert.equal(await write, false);
  assert.equal(t.state.session, null);
  assert.equal(t.state.busy, false);
  assert.equal(t.timers.size, 0);
});

test("作答中不能公布；收票後公布，重新開放或收起結果會拿掉答案", async () => {
  const t = teacher(lesson(1));
  await flush();
  let rev = 1;
  const step = async src => { t.replies.push({ ok: true, rev: ++rev }); await t.run(src); return t.run('PS("1-6")'); };
  t.run('T.priv = { "1-6": { answer: "規劃", why: "理由" } }');
  await step('act.open("1-6")');
  let x = await step('act.publish("1-6")');
  assert.equal(!!x.published, false);
  assert.equal(x.open, true);
  await step('act.end("1-6")');
  x = await step('act.publish("1-6")');
  assert.equal(x.published, true);
  assert.equal(x.answer, "規劃");
  x = await step('act.reopen("1-6")');
  assert.equal(x.answer, undefined);
  assert.equal(x.why, undefined);
});

test("另一台控制台已收票時，舊按鈕的動作不會套到新階段", async () => {
  const t = teacher(lesson(1));
  await flush();
  const newer = lesson(2);
  newer.session.state = { page: "1-6", pages: { "1-6": { open: false, ended: true } } };
  t.run('T.session.state = { page: "1-6", pages: { "1-6": { open: true } } }');
  t.replies.push(fail("CONFLICT"), newer);
  assert.equal(await t.run('act.end("1-6")'), false);
  assert.equal(t.calls.filter(c => c.fn === "lesson_teacher_update").length, 1);
  assert.equal(t.state.busy, false);
});
