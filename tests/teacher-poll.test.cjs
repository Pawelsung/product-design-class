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
  ["content", "catalog", "common", "tools", "makeup", "focus", "class-manager"].forEach(load);
  context.rpc = (fn, args) => {
    // 這幾個和主要輪詢分開抓，失敗也不影響課堂
    if (/^lesson_(teacher_focus|teacher_live|course_names)$/.test(fn)) return Promise.resolve({ ok: false });
    calls.push({ fn, args });
    assert.ok(replies.length, "未預期的 RPC " + fn);
    return replies.shift();
  };
  require("./helpers/env.cjs").partNames("teacher").forEach(load);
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

test("控制台與投影只沿用同堂作答，裝置與私人教材仍更新，重設空陣列清掉舊答案", async () => {
  for (const mode of ["screen","console"]) {
    const t = teacher(lesson(1),mode);
    await flush();
    t.run("CLASSROOM_SYNC.compact = true");
    const etag = "a".repeat(64);
    await t.fire({...lesson(2), compact:true, etag});
    assert.equal(t.calls.at(-1).fn,"lesson_teacher_poll_v2");
    assert.equal(t.calls.at(-1).args.p_etag,null);
    const {responses,...meta} = lesson(3);
    await t.fire({...meta, devices:[], compact:true, unchanged:true, etag});
    assert.equal(t.calls.at(-1).args.p_etag,etag);
    assert.equal(t.state.responses[0].rev,2);
    assert.equal(t.state.session.rev,3);
    assert.equal(t.state.priv.rev,3);
    assert.equal(t.state.devices.length,0);
    await t.fire({...lesson(4),compact:true,etag:"b".repeat(64),responses:[]});
    assert.equal(t.state.responses.length,0);
    t.run("responseCache.at -= 60001");
    await t.fire({...lesson(5),compact:true,etag});
    assert.equal(t.calls.at(-1).args.p_etag,null);
  }
});

test("不匹配的作答指紋或服務不可用時當次回退，失效權限直接登出", async () => {
  for (const reply of [fail("NETWORK"), { ...lesson(2), compact:true, etag:"a".repeat(64), unchanged:true, responses:undefined }]) {
    const t = teacher(lesson(1));
    await flush();
    t.run("CLASSROOM_SYNC.compact = true");
    await t.fire(reply,lesson(3));
    assert.equal(t.calls.at(-1).fn,"lesson_teacher_poll");
    assert.equal(t.state.responses[0].rev,3);
    await t.fire(lesson(4));
    assert.equal(t.calls.at(-1).fn,"lesson_teacher_poll");
    t.run("compactRetryAt = 0");
    await t.fire(fail("TEACHER_AUTH"));
    assert.equal(t.state.phase,"login");
    assert.equal(t.state.responses.length,0);
    assert.equal(t.timers.size,0);
  }
});

test("連續整批更新時暫停計算指紋，恢復後先取完整作答", async () => {
  const t = teacher(lesson(1));
  await flush();
  t.run("CLASSROOM_SYNC.compact = true");
  for (const rev of [2,3,4]) {
    await t.fire({...lesson(rev),compact:true,etag:String(rev).repeat(64)});
    assert.equal(t.calls.at(-1).fn,"lesson_teacher_poll_v2");
  }
  await t.fire(lesson(5));
  assert.equal(t.calls.at(-1).fn,"lesson_teacher_poll");
  assert.equal(t.state.responses[0].rev,5);
  t.run("compactRetryAt = 0");
  await t.fire({...lesson(6),compact:true,etag:"6".repeat(64)});
  assert.equal(t.calls.at(-1).args.p_etag,null);
  assert.equal(t.state.responses[0].rev,6);
});

test("教材下載中老師登出，舊課不能恢復控制台", async () => {
  const t = teacher(lesson(1));
  t.run("let finish; const CourseLoader = { ready: () => false, ensure: () => new Promise(r => finish = r) }");
  await flush();
  t.run("logout(); finish(true)");
  await flush();
  assert.equal(t.state.session, null);
  assert.equal(t.state.phase, "login");
  assert.equal(t.timers.size, 0);
});

/* 接著上下一節：上一節的狀態出現 nextSession 記號，投影和老師其他裝置自己換過去 */
const marked = rev => { const r = lesson(rev); r.session.state = { nextSession: { id: "B", lesson: 2 } }; return r; };
const watchJump = t => t.run("globalThis.went = []; location.replace = u => { went.push(u); }; went");

test("分頁開著時才出現「下一節」記號，就換到新的一節並停止輪詢", async () => {
  for (const [mode, url] of [["console", "?s=B"], ["screen", "?s=B&mode=screen"]]) {
    const t = teacher(lesson(1), mode), went = watchJump(t);
    await flush();
    await t.fire(lesson(2));
    assert.equal(went.length, 0);
    await t.fire(marked(3));
    assert.deepEqual([...went], [url]);
    assert.equal(t.timers.size, 0);
  }
});

test("作答沿用快取時，一樣看得到新的記號；中間斷線再連上也會跳", async () => {
  const t = teacher(lesson(1), "screen"), went = watchJump(t);
  await flush();
  t.run("CLASSROOM_SYNC.compact = true");
  const etag = "a".repeat(64);
  await t.fire({ ...lesson(2), compact: true, etag });
  const { responses, ...same } = lesson(3);
  await t.fire({ ...same, compact: true, unchanged: true, etag });
  assert.equal(went.length, 0);
  await t.fire(fail("NETWORK"), fail("NETWORK"));
  t.run("compactRetryAt = 0");
  const { responses: _, ...meta } = marked(4);
  await t.fire({ ...meta, responses: [], compact: true, etag });
  assert.deepEqual([...went], ["?s=B&mode=screen"]);
});

test("打開早就接過的舊課不跳走；登出再登入、從新一節按上一頁回來也不跳", async () => {
  const t = teacher(marked(1)), went = watchJump(t);
  await flush();
  await t.fire(marked(2));
  assert.equal(went.length, 0);
  assert.equal(t.timers.size, 1);
  const back = teacher(lesson(1)), went2 = watchJump(back);
  await flush();
  back.run("CM.launching = true; T.sheet = 'nextperiod'");
  back.events.pageshow({ persisted: true });
  assert.equal(back.run("CM.launching"), false);
  assert.equal(back.state.sheet, null);
  await back.fire(marked(2));
  assert.equal(went2.length, 0);
  const again = teacher(lesson(1)), went3 = watchJump(again);
  await flush();
  again.run("logout()");
  again.replies.push(marked(2));
  await again.run('T.token = "token"; boot()');
  assert.equal(went3.length, 0);
});

test("自己按「開始第 N 節」的那一台不搶著跳；提詞編輯到一半等存好再跳", async () => {
  const t = teacher(lesson(1)), went = watchJump(t);
  await flush();
  t.run("CM.launching = true");
  await t.fire(marked(2));
  assert.equal(went.length, 0);
  assert.equal(t.timers.size, 1);
  t.run("CM.launching = false; T.noteEdit = { page: '1-1', lines: [] }");
  await t.fire(marked(3));
  assert.equal(went.length, 0);
  t.run("T.noteEdit = null");
  await t.fire(marked(4));
  assert.deepEqual([...went], ["?s=B"]);
});
