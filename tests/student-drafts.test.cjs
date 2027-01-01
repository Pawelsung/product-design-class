const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function active({ seat = 1, group = 1, id = "lesson-a", draftId, resetAt, pageReset } = {}) {
  const state = { focus: { off: true }, draftId, resetAt, page: "1-2", pages: { "1-2": { open: true, resetAt: pageReset } } };
  return { ok: true, status: "active", seat, group, session: { id, lesson: 1, state, seats: 3 } };
}
function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}
const flush = () => new Promise(resolve => setImmediate(resolve));

// 直接載入學生端，以本機儲存、計時器、RPC 替身測試輪詢與實際產生的 HTML。
/* recoveredSaves：重新整理（或 recover()）之後、測試沒有另外排回應時，這台自己補存的草稿。
   這些存檔一律當成成功、也不進 calls，所以用到重新整理的測試結尾都要斷言它的內容：
   該補存的寫出存了什麼，不該補存的（例如伺服器已經是別台寫的內容）要是空陣列。 */
const savedTexts = t => t.recoveredSaves.map(a => [a.p_value.text, a.p_send]);
function tablet(store) {
  let reloaded = !!store; // 同一台沒重新整理、但登出再登入或收票後重開也會救回草稿：測試自己呼叫 recover() 打開
  const recoveredSaves = [];
  store = store || new Map();
  const events = {}, timers = new Map(), calls = [], replies = [];
  const app = { contains: () => true };
  const document = {
    hasFocus: () => true,
    getElementById: id => id === "app" ? app : null,
    addEventListener: (name, cb) => { (events[name] ||= []).push(cb); }, // focus.js 也監聽 click
    querySelector: () => null, querySelectorAll: () => [],
    createElement: () => ({ querySelectorAll: () => [] })
  };
  const context = vm.createContext({
    document, URLSearchParams, location: { search: "" }, Image: class {}, navigator: {},
    window: { scrollTo() {}, addEventListener() {} }, ART: {},
    localStorage: {
      getItem: k => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k)
    },
    setInterval() {}, clearTimeout: id => timers.delete(id),
    setTimeout: (cb, ms) => { timers.set(cb, ms); return cb; }
  });
  const run = source => vm.runInContext(source, context);
  for (const file of ["content", "catalog", "common", "tools", "makeup", "focus", ...require("./helpers/env.cjs").partNames("student")]) {
    run(fs.readFileSync(path.join(__dirname, "../js", file + ".js"), "utf8"));
  }
  context.rpc = (fn, args) => {
    // 重新整理後救回的草稿會自己補存一次（不是送出）。沒有特別排回應的測試，這一筆當作存成功，也不列入 calls。
    if (!replies.length && fn === "lesson_save" && args.p_send === false && reloaded) { recoveredSaves.push(args); return { ok: true }; }
    calls.push({ fn, args });
    assert.ok(replies.length, "未預期的 RPC " + fn);
    return replies.shift();
  };
  run('CODE = "1234"');
  return {
    app, calls, document, run, store, replies, recoveredSaves, recover() { reloaded = true; },
    poll(reply) { replies.push(reply); return run("poll()"); },
    type(value) { events.input.forEach(cb => cb({ target: { dataset: { bind: "wall" }, value } })); },
    click(act, button = { dataset: { act } }) { return Promise.all(events.click.map(cb => cb({ target: { closest: q => q === "[data-act]" ? button : null } }))); },
    hasTimer(ms) { return [...timers.values()].includes(ms); },
    fire(ms) {
      const timer = [...timers.keys()].find(t => timers.get(t) === ms);
      assert.ok(timer);
      timers.delete(timer);
      timer();
    }
  };
}

test("撤銷或等待核准時清空身分與計時器，下一人無法看到上一人的草稿", async () => {
  for (const status of ["revoked", "pending"]) {
    const t = tablet();
    await t.poll(active());
    t.type("sample A");
    t.run('S.seatInput = "1"; S.linger = "1-2"; S.voices = [{a:["sample A"]}]');
    assert.ok(t.hasTimer(900));
    await t.poll({ ...active(), status });
    assert.equal(t.hasTimer(900), false);
    assert.equal(t.run('S.seatInput === "" && !S.group && !S.linger && !S.voices.length'), true);
    assert.equal(t.run("Object.keys(S.local).length + Object.keys(S.status).length"), 0);
    await t.poll(active({ seat: 2 }));
    assert.match(t.app.innerHTML, /2 號/);
    assert.equal(t.run("val(curPage()).text"), undefined);
    assert.doesNotMatch(t.app.innerHTML, /sample A/);
  }
});

test("同一頁直接換人、換組、四碼重用或重設時，即使正在輸入也要清除欄位", async () => {
  for (const changes of [{ seat: 2 }, { group: 2 }, { id: "lesson-b" }, { resetAt: 2 }, { pageReset: 2 }]) {
    const t = tablet();
    await t.poll(active());
    t.type("sample A");
    t.run("render(true)");
    assert.match(t.app.innerHTML, /sample A/);
    t.document.activeElement = { tagName: "TEXTAREA" };
    await t.poll(active(changes));
    assert.doesNotMatch(t.app.innerHTML, /sample A/);
    assert.equal(t.hasTimer(900), false);
    assert.equal(t.run("val(curPage()).text"), undefined);
    const reload = tablet(t.store);
    await reload.poll(active(changes));
    assert.doesNotMatch(reload.app.innerHTML, /sample A/);
    await flush();
    assert.deepEqual(savedTexts(reload), [], "換了人、換了組或重設過：上一位的草稿不能存到新的身分底下");
  }
});

test("同人同堂重整可復原，優先採用伺服器作答，沒有唯一識別碼時不讀寫磁碟草稿", async () => {
  for (const ids of [{}, { id: null, draftId: "unique" }, { id: null }]) {
    const t = tablet();
    await t.poll(active(ids));
    t.type("sample A");
    await t.poll(active(ids));
    assert.match(t.app.innerHTML, /sample A/);
    const kept = ids.id !== null || !!ids.draftId;
    assert.equal([...t.store.keys()].some(k => /^pending:/.test(k)), kept, "有唯一識別碼才把草稿寫進這台");
    // 兩台各拿一份當時的儲存內容：補存成功會把草稿清掉，共用同一份的話後面那一台就沒有東西可以救、測不到
    const reload = tablet(new Map(t.store));
    await reload.poll(active(ids));
    await flush();
    assert.equal(reload.app.innerHTML.includes("sample A"), kept);
    assert.deepEqual(savedTexts(reload), kept ? [["sample A", false]] : [], "救回來的補存一次（不是送出）；沒救回就不存");
    const online = tablet(new Map(t.store));
    await online.poll({ ...active(ids), mine: [{ page: "1-2", data: { text: "server" } }] });
    await flush();
    assert.match(online.app.innerHTML, /server/);
    assert.doesNotMatch(online.app.innerHTML, /sample A/);
    assert.deepEqual(savedTexts(online), [], "伺服器已經有別的內容：這台的草稿不能存上去");
  }
});

test("較早的輪詢及已撤銷登入的送出回應都不能改動重新登入的狀態", async () => {
  const t = tablet(), stale = deferred(), save = deferred();
  await t.poll(active());
  t.type("sample A");
  t.replies.push(save.promise);
  const sending = t.run("save(curPage(), null, true)");
  // 在排程器外注入舊請求，獨立驗證身分失效，即使傳輸層有遲到回應。
  t.replies.push(stale.promise);
  const polling = t.run("readStudent()");
  await t.poll({ ...active(), status: "revoked" });
  t.recover(); // 重新登入同一座號：留在這台的 sample A 會救回並補存一次
  await t.poll(active());
  assert.deepEqual(t.recoveredSaves.map(a => a.p_value.text), ["sample A"]);
  t.type("sample B");
  const count = t.calls.length, mine = t.run("JSON.stringify(S.mine)");
  stale.resolve(active({ seat: 2 }));
  save.resolve({ ok: true });
  await Promise.all([polling, sending]);
  assert.equal(t.calls.length, count);
  assert.equal(t.run("S.seat"), 1);
  assert.equal(t.run("val(curPage()).text"), "sample B");
  assert.equal(t.run("JSON.stringify(S.mine)"), mine, "只有補存的 sample A，遲到的回應沒有改到");
  assert.equal(JSON.parse(mine).map(r => r.data.text).join(), "sample A");
  assert.equal(t.run("S.status[dkey(curPage())]"), "draft");
});

test("換課堂中止網路重試，遲到的班級查詢與登入回應不能切回舊課堂", async () => {
  const t = tablet();
  await t.poll(active());
  t.type("sample A");
  t.replies.push({ ok: false, error: "NETWORK" });
  const sending = t.run("save(curPage(), null, true)");
  await flush();
  assert.ok(t.hasTimer(1200));
  await t.poll({ ok: false, error: "NO_SESSION" });
  await sending;
  assert.equal(t.hasTimer(1200), false);
  assert.equal(t.run("S.phase"), "code");
  const find = deferred(), join = deferred();
  t.run('CODE = "1234"; KEY = "class"; lastFind = Date.now()');
  await t.poll({ ...active(), status: "seat" });
  t.replies.push(find.promise, join.promise);
  const finding = t.run("findClass()");
  const joining = t.click("join");
  await t.click("changecode");
  const count = t.calls.length;
  find.resolve({ ok: true, code: "5678" });
  join.resolve({ ok: true });
  await Promise.all([finding, joining]);
  assert.equal(t.calls.length, count);
  assert.equal(t.run("CODE"), "");
  assert.equal(t.run("S.phase"), "code");
});

test("同題草稿與送出依序儲存，網路重試沿用送出時的內容與請求編號", async () => {
  const t = tablet(), draft = deferred();
  await t.poll(active());
  t.type("draft");
  t.replies.push(draft.promise, { ok: false, error: "NETWORK" }, { ok: true });
  t.fire(900);
  t.type("submit");
  const sending = t.run("save(curPage(), null, true)");
  t.type("new draft");
  assert.equal(t.calls.at(-1).args.p_value.text, "draft");
  draft.resolve({ ok: true });
  await flush();
  t.fire(1200);
  await sending;
  const saves = t.calls.filter(c => c.fn === "lesson_save").map(c => c.args);
  assert.deepEqual(saves.map(s => s.p_value.text), ["draft", "submit", "submit"]);
  assert.ok(saves[1].p_req);
  assert.equal(saves[1].p_req, saves[2].p_req);
  assert.equal(t.run("val(curPage()).text"), "new draft");
});

test("固定班級 QR 切課時清空前一堂的草稿，忽略尚未結束的舊輪詢", async () => {
  const t = tablet(), old = deferred();
  await t.poll(active());
  t.type("sample A");
  t.run('KEY = "class"');
  const polling = t.poll(old.promise);
  t.replies.push({ ok: true, code: "5678" }, active({ id: "lesson-b" }));
  await t.run("findClass()");
  old.resolve({ ...active(), mine: [{ page: "1-2", data: { text: "sample A" } }] });
  await polling;
  assert.equal(t.run("CODE"), "5678");
  assert.equal(t.run("S.session.id"), "lesson-b");
  assert.equal(t.run("S.mine.length"), 0);
  assert.equal(t.hasTimer(900), false);
  assert.doesNotMatch(t.app.innerHTML, /sample A/);
  t.type("sample B");
  t.replies.push({ ok: true, code: null });
  await t.run("findClass()");
  assert.equal(t.run("S.phase"), "waitclass");
  assert.equal(t.hasTimer(900), false);
  assert.equal(t.hasTimer(3000), true);
});

test("斷線與不完整輪詢保留作答，延長重試間隔，恢復後回到正常頻率", async () => {
  const t = tablet();
  t.run("Math.random = () => 0.5");
  await t.poll(active());
  t.type("離線內容");
  for (const [reply, delay] of [[{ok:false,error:"NETWORK"},2000],["空白閘道頁",4000],[{status:"active"},8000],[null,10000]]) {
    await t.poll(reply);
    assert.ok(t.hasTimer(delay));
    assert.equal(t.run("S.net"), false);
    assert.equal(t.run("val(curPage()).text"), "離線內容");
  }
  t.replies.push(active());
  t.run("reconnect()");
  await flush();
  assert.equal(t.run("S.net"), true);
  assert.ok(t.hasTimer(1500));
  await t.poll(null);
  assert.ok(t.hasTimer(2000));
});

test("撤銷通知缺少課堂資料時仍立即清除畫面與排程中的草稿", async () => {
  const t = tablet();
  await t.poll(active());
  t.type("上一人作答");
  await t.poll({status:"revoked"});
  assert.equal(t.run("S.seat"),null);
  assert.equal(t.hasTimer(900),false);
  assert.doesNotMatch(t.app.innerHTML,/上一人作答/);
  assert.ok(t.hasTimer(1500));
});

test("換人登入時，工具頁只存在這台平板的進度和錄音也要清掉", async () => {
  const t = tablet();
  await t.poll(active());
  t.run('stopped = 0; G1 = toolLocal({ "5-3": { score: 8 } }); R1 = toolLocal({ k: { stop() { stopped++; } } }); toolLocal(() => { stopped++; })');
  await t.poll(active());
  assert.equal(t.run('G1["5-3"].score'), 8); // 同一人繼續玩，不清
  await t.poll(active({ seat: 2 }));
  assert.equal(t.run("Object.keys(G1).length + Object.keys(R1).length"), 0);
  assert.equal(t.run("stopped"), 2);
});

test("老師收票時已經按下送出的作答，要讓學生看到送出結果", async () => {
  const t = tablet(), save = deferred();
  await t.poll(active());
  t.type("趕在最後送出");
  t.replies.push(save.promise);
  const sending = t.run("save(curPage(), null, true)");
  const closed = active(); closed.session.state.pages["1-2"] = { open: false, ended: true };
  await t.poll(closed);
  t.replies.push(closed);
  save.resolve({ ok: false, error: "CLOSED" });
  await sending;
  assert.equal(t.run("S.status[dkey(curPage())]"), "error:CLOSED");
  assert.equal(t.run("pendingSaves.size"), 0);
});

function withAnswer(text) {
  return { ...active({ id: null, draftId: "class-a" }), mine: [{ page: "1-2", data: { text } }] };
}

test("舊稿已同步，離線修改後重整只在伺服器仍為舊稿時復原，復原後自動補存一次", async () => {
  const t = tablet();
  await t.poll(withAnswer("舊稿"));
  t.type("離線修改");
  t.replies.push({ ok: false, error: "NETWORK" }, withAnswer("舊稿"));
  t.fire(900);
  await flush();
  // 伺服器已經是別台寫的新稿：不復原，也不補存
  const changed = tablet(new Map(t.store));
  await changed.poll(withAnswer("另一台新稿"));
  assert.equal(changed.run("val(curPage()).text"), "另一台新稿");
  assert.equal(changed.calls.length, 1);
  assert.deepEqual(changed.recoveredSaves, [], "別台已經改過：這台的舊稿不能存上去");
  // 伺服器還是舊稿：復原，畫面畫好後自己補存（不是送出），存好就不再留在這台
  const reload = tablet(t.store);
  reload.replies.push(withAnswer("舊稿"), { ok: true });
  await reload.run("poll()");
  await flush();
  assert.match(reload.app.innerHTML, /離線修改/);
  assert.deepEqual(reload.calls.map(c => c.fn), ["lesson_poll", "lesson_save"]);
  const saved = reload.calls[1].args;
  assert.equal(saved.p_value.text, "離線修改");
  assert.equal(saved.p_send, false);
  assert.equal(saved.p_req, null);
  assert.equal(reload.run("S.status[dkey(curPage())]"), "saved");
  assert.equal([...t.store.keys()].some(k => /^pending:/.test(k)), false);
  assert.deepEqual(savedTexts(reload), [], "補存的那一筆排了回應、在 calls 裡，之後沒有再多存");
});

test("儲存期間繼續打字，前一筆成功後重整仍能取回最新修改", async () => {
  const t = tablet(), first = deferred();
  await t.poll(withAnswer("原稿"));
  t.type("第一筆");
  t.replies.push(first.promise);
  t.fire(900);
  t.type("第二筆");
  first.resolve({ ok: true });
  await flush();
  // 伺服器已經是別台寫的內容：不復原，也不補存
  const other = tablet(new Map(t.store));
  await other.poll(withAnswer("別台寫的"));
  await flush();
  assert.equal(other.run("val(curPage()).text"), "別台寫的");
  assert.deepEqual(savedTexts(other), []);
  const reload = tablet(t.store);
  await reload.poll(withAnswer("第一筆"));
  await flush();
  assert.equal(reload.run("val(curPage()).text"), "第二筆");
  assert.deepEqual(savedTexts(reload), [["第二筆", false]], "救回的最新修改補存一次");
});

test("老師收票時輸入框仍有焦點也要鎖定，重新開放可接續未同步內容", async () => {
  const t = tablet();
  await t.poll(withAnswer("原稿"));
  t.type("新稿");
  t.document.activeElement = { tagName: "TEXTAREA" };
  const closed = withAnswer("原稿");
  closed.session.state.pages["1-2"] = { ended: true };
  await t.poll(closed);
  assert.match(t.app.innerHTML, /<textarea[^>]*disabled/);
  assert.equal(t.hasTimer(900), false);
  assert.equal(t.calls.filter(c => c.fn === "lesson_save").length, 0, "收票期間不存");
  t.recover(); // 重新開放：接回沒同步的內容，並自己補存一次
  await t.poll(withAnswer("原稿"));
  assert.match(t.app.innerHTML, /新稿/);
  assert.deepEqual(t.recoveredSaves.map(a => [a.p_value.text, a.p_send]), [["新稿", false]]);
});

test("抽卡失敗且輪詢畫面相同時，原按鈕可再次操作", async () => {
  const t = tablet();
  const reply = active();
  reply.session.lesson = 2;
  reply.session.state.page = "2-7";
  reply.session.state.pages["2-7"] = { open: true };
  reply.session.reps = { "2-7a": { 1: 1 } };
  await t.poll(reply);
  assert.match(t.app.innerHTML, /data-act="draw"/);
  t.replies.push({ ok: false, error: "NETWORK" }, reply);
  t.run("toast = () => {}");
  const button = { dataset: { act: "draw" } };
  await t.click("draw", button);
  assert.equal(button.disabled, false);
});

test("排序送出後不再補寫舊草稿，連線中斷重試沿用同一次作答編號", async () => {
  const t = tablet(), reply = active();
  reply.session.state.page = "1-5";
  reply.session.state.pages["1-5"] = { open: true };
  reply.session.reps = { "1-5": { 1: 1 } };
  await t.poll(reply);
  t.run('toast = () => {}; setVal(curPage(), null, {order: STAGES.slice(), desc: DESC_ORDER.slice()}); queueDraft(curPage())');
  t.replies.push({ ok: false, error: "NETWORK" }, reply, { ok: true }, reply);
  await t.click("sortsend");
  assert.equal(t.hasTimer(900), false);
  await t.click("sortsend");
  const requests = t.calls.filter(c => c.fn === "lesson_sort_submit");
  assert.equal(requests.length, 2);
  assert.equal(requests[0].args.p_req, requests[1].args.p_req);
});

test("舊版草稿可讀，成功儲存後不會再把它當作未同步修改", async () => {
  const t = tablet();
  await t.poll(active());
  t.run('LS.set("draft:" + dkey(curPage()), { text: "舊版草稿" })');
  const reload = tablet(t.store);
  reload.replies.push(active(), { ok: true }); // 舊版草稿救回後也會自己補存一次
  await reload.run("poll()");
  await flush();
  assert.match(reload.app.innerHTML, /舊版草稿/);
  assert.equal(reload.calls[1].args.p_value.text, "舊版草稿");
  reload.type("更新");
  reload.replies.push({ ok: true }, { ...active(), mine: [{ page: "1-2", data: { text: "更新" } }] });
  reload.fire(900);
  await flush();
  assert.equal([...t.store.keys()].some(k => /^(draft|pending):/.test(k)), false);
  assert.deepEqual(savedTexts(reload), [], "每一筆存檔都排了回應、都在 calls 裡，沒有多存的");
});

test("草稿已存進伺服器但回覆中斷，繼續打字後重整仍保留最新內容", async () => {
  const t = tablet();
  await t.poll(withAnswer("原稿"));
  // 兩次存檔都沒收到回覆，其實第一筆已經存進伺服器
  for (const text of ["第一筆", "第二筆"]) {
    t.type(text);
    t.replies.push({ ok: false, error: "NETWORK" }, { ok: false, error: "NETWORK" });
    t.fire(900);
    await flush();
  }
  t.type("第三筆");
  // 伺服器已經是別台寫的內容（不是這台送過的任何一筆）：不復原，也不補存
  const other = tablet(new Map(t.store));
  await other.poll(withAnswer("別台寫的"));
  await flush();
  assert.equal(other.run("val(curPage()).text"), "別台寫的");
  assert.deepEqual(savedTexts(other), []);
  const reload = tablet(t.store);
  await reload.poll(withAnswer("第一筆"));
  await flush();
  assert.equal(reload.run("val(curPage()).text"), "第三筆");
  assert.deepEqual(savedTexts(reload), [["第三筆", false]], "救回的最新修改補存一次");
});

test("草稿存檔成功但還沒輪詢就斷線，繼續打字後重整仍保留最新內容", async () => {
  const t = tablet(), first = deferred();
  await t.poll(withAnswer("原稿"));
  t.type("第一筆");
  t.replies.push(first.promise);
  t.fire(900);
  t.type("第二筆");
  first.resolve({ ok: true });
  await flush();
  t.replies.push({ ok: false, error: "NETWORK" }, { ok: false, error: "NETWORK" });
  t.fire(900);
  await flush();
  t.type("第三筆");
  // 伺服器已經是別台寫的內容（不是這台送過的任何一筆）：不復原，也不補存
  const other = tablet(new Map(t.store));
  await other.poll(withAnswer("別台寫的"));
  await flush();
  assert.equal(other.run("val(curPage()).text"), "別台寫的");
  assert.deepEqual(savedTexts(other), []);
  const reload = tablet(t.store);
  await reload.poll(withAnswer("第一筆"));
  await flush();
  assert.equal(reload.run("val(curPage()).text"), "第三筆");
  assert.deepEqual(savedTexts(reload), [["第三筆", false]], "救回的最新修改補存一次");
});

test("資料庫回傳的欄位順序不同，仍視為同一份內容", () => {
  const t = tablet();
  assert.equal(t.run('same({ why: "理由", c: "g", src: { b: 1, a: [2, 1] } }, { c: "g", src: { a: [2, 1], b: 1 }, why: "理由" })'), true);
  assert.equal(t.run("same({ a: [1, 2] }, { a: [2, 1] })"), false);
  assert.equal(t.run("same(undefined, null)"), true);
});

function snapshot(rev, page = "1-2", draftId = "lesson-a") {
  const r = active({ id: null, draftId });
  r.session.rev = rev;
  r.session.state.page = page;
  return r;
}

test("前景重連合併補查，後續斷網不吞掉在途的換頁，等待者等補查完成", async () => {
  const t = tablet(), first = deferred(), next = deferred();
  await t.poll(snapshot(1));
  const a = t.poll(first.promise);
  const b = t.poll(next.promise);
  let done = false;
  b.then(() => { done = true; });
  assert.equal(t.calls.length, 2);
  t.run("reconnect(); reconnect()");
  first.resolve(snapshot(2, "1-3"));
  await a;
  await flush();
  assert.equal(done, false);
  assert.equal(t.calls.length, 3);
  next.resolve({ ok: false, error: "NETWORK" });
  await b;
  assert.equal(t.run("S.lastPage"), "1-3");
  assert.equal(t.run("S.net"), false);
});

test("在途撤銷優先清除前一人，取消同一登入排隊中的補查", async () => {
  for (const revoked of [{status:"revoked"}, { ...active(), status:"revoked" }]) {
    const t = tablet(), first = deferred();
    await t.poll(snapshot(1));
    t.type("不該留下");
    const a = t.poll(first.promise);
    const b = t.poll({ok:false, error:"NETWORK"});
    first.resolve(revoked);
    await Promise.all([a,b]);
    assert.notEqual(t.run("S.phase"), "active");
    assert.equal(t.run("S.seat"), null);
    assert.equal(t.calls.length, 2);
    assert.ok(t.hasTimer(1500));
    assert.ok(!t.hasTimer(900));
  }
});

test("同堂低版本不能倒退，等版本可以更新作答，四碼重用可接受新堂低版本", async () => {
  const t = tablet();
  await t.poll(snapshot(3,"1-3"));
  await t.poll(snapshot(2));
  assert.equal(t.run("S.lastPage"), "1-3");
  assert.ok(t.hasTimer(1500));
  await t.poll({ ...snapshot(3,"1-3"), mine:[{page:"1-2",data:{text:"更新"}}] });
  assert.equal(t.run("S.mine[0].data.text"), "更新");
  await t.poll(snapshot(1,"1-2","lesson-b"));
  assert.equal(t.run("S.lastPage"), "1-2");
  assert.equal(t.run("S.session.rev"), 1);
});

test("切班後舊請求結束不會清掉新班的補查", async () => {
  const t = tablet(), old = deferred(), fresh = deferred();
  await t.poll(snapshot(1));
  const a = t.poll(old.promise);
  t.run('switchClass("5678")');
  await t.poll(snapshot(1,"1-2","B"));
  const b = t.poll(fresh.promise);
  old.resolve({status:"revoked"});
  await a;
  const c = t.poll(snapshot(2,"1-3","B"));
  assert.equal(t.calls.length, 4);
  fresh.resolve(snapshot(1,"1-2","B"));
  await Promise.all([b,c]);
  assert.equal(t.run("S.lastPage"),"1-3");
  assert.equal(t.run("CODE"),"5678");
});

test("較早的讀取不能蓋掉剛確認的答案，補查斷網仍保留送出結果", async () => {
  const t = tablet(), old = deferred();
  await t.poll(snapshot(1));
  const reading = t.poll(old.promise);
  t.type("正式作答");
  t.replies.push({ok:true, sent_ms:12345}, {ok:false, error:"NETWORK"});
  await t.run("save(curPage(), null, true)");
  old.resolve({ ...snapshot(1), mine:[{page:"1-2",data:{text:"舊稿"}}] });
  await reading;
  await flush();
  assert.equal(t.run("S.net"), false);
  assert.equal(t.run("S.mine[0]?.sent?.text"), "正式作答");
  assert.equal(t.run("S.mine[0]?.sent_ms"), 12345);
  assert.equal(t.run("S.status[dkey(curPage())]"), "sent");
});

test("剛送出後若老師已重設該頁，不能保留重設前的作答", async () => {
  const t = tablet(), old = deferred();
  await t.poll(snapshot(1));
  const reading = t.poll(old.promise);
  t.type("舊答案");
  t.replies.push({ok:true}, {ok:false, error:"NETWORK"});
  await t.run("save(curPage(), null, true)");
  const reset = snapshot(2);
  reset.session.state.pages["1-2"].resetAt = 987;
  old.resolve(reset);
  await reading;
  await flush();
  assert.equal(t.run("S.mine.length"), 0);
  assert.equal(t.run("S.session.rev"), 2);
});

test("登入完成後舊輪詢的撤銷不能清除新座號", async () => {
  const t = tablet(), old = deferred();
  await t.poll({ ...active(), status:"seat" });
  const reading = t.poll(old.promise);
  t.replies.push({ok:true},active({seat:2}));
  await t.click("join");
  await flush();
  old.resolve({status:"revoked"});
  await reading;
  assert.equal(t.run("S.seat"),2);
  assert.ok(t.hasTimer(1500));
});

test("舊堂已關閉時，固定網址重新查班，不能把舊補查帶進新堂", async () => {
  const t = tablet(), old = deferred();
  await t.poll(snapshot(5));
  t.run('KEY = "fixed"; lastFind = Date.now()');
  const reading = t.poll(old.promise);
  const queued = t.run("poll()");
  t.replies.push({ok:true, code:"5678"}, snapshot(1,"1-2","B"));
  old.resolve({ok:false,error:"NO_SESSION"});
  await Promise.all([reading,queued]);
  await flush();
  assert.equal(t.run("CODE"), "5678");
  assert.equal(t.run("S.session.state.draftId"), "B");
  assert.deepEqual(t.calls.slice(2).map(c=>c.fn), ["lesson_find","lesson_poll"]);
  assert.ok(t.hasTimer(1500));
});

test("單純換頁連續直送，不補查也不延後輪詢，較慢的舊回應不能閃回", async () => {
  const t = tablet(), old = deferred();
  await t.poll(snapshot(1));
  t.run("CLASSROOM_SYNC.direct=true; const binding = pageBinding()");
  const reading = t.poll(old.promise);
  assert.equal(t.run('applyPageChange({rev:2,from:"1-2",page:"1-3"},binding)'), true);
  assert.match(t.app.innerHTML,/做一款遊戲/);
  old.resolve(snapshot(1));
  await reading;
  assert.equal(t.run("S.lastPage"),"1-3");
  assert.ok(t.hasTimer(1500));
  assert.equal(t.run('applyPageChange({rev:3,from:"1-3",page:"1-4"},binding)'),true);
  assert.equal(t.run("S.session.rev"),3);
  assert.ok(t.hasTimer(1500));
  assert.equal(t.calls.length,2);
});

test("直送拒絕錯身分、跳版、指定頁、未送草稿與可能揭露結果的情況", async () => {
  for (const guard of [
    'binding.draftId="other"', 'binding.seat=9', 'binding.group=2', 'binding.lesson=2',
    'frame.rev=1','frame.rev=3','frame.from="1-4"', 'frame.page="unknown"', 'frame.page="1-6"',
    'S.session.state.hold={1:"1-2"}','S.linger="1-2"', 'document.hidden=true','S.net=false',
    'S.session.state.pages["1-3"]={open:true}', 'S.session.state.pages["1-3"]={published:true}',
    'composing=true','CLASSROOM_SYNC.direct=false','S.phase="seat"', 'S.sortRequest={busy:true}'
  ]) {
    const t = tablet();
    await t.poll(snapshot(1));
    t.run('CLASSROOM_SYNC.direct=true; const binding=pageBinding(), frame={rev:2,from:"1-2",page:"1-3"};'+guard);
    assert.equal(t.run("applyPageChange(frame,binding)"),false,guard);
    assert.equal(t.run("S.session.rev"),1);
  }
  const t = tablet();
  await t.poll(snapshot(1));
  t.type("尚未送出");
  assert.equal(t.run('CLASSROOM_SYNC.direct=true; applyPageChange({rev:2,from:"1-2",page:"1-3"},pageBinding())'),false);
  assert.ok(t.hasTimer(900));
});

test("教材下載中學生換班，舊課不能恢復登入", async () => {
  const t = tablet();
  t.run("let finish; const CourseLoader = { ready: () => false, ensure: () => new Promise(r => finish = r) }");
  const pending = t.poll(active());
  await flush();
  t.run('switchClass(""); finish(true)');
  await pending;
  assert.equal(t.run("S.session"), null);
  assert.equal(t.run("S.seat"), null);
});

test("選座號時先顯示封面，教材背景下載完成才進入作答", async () => {
  const t = tablet();
  t.run("let finish, requested; const download = new Promise(r => finish = r); const CourseLoader = { ready: () => false, ensure: n => { requested = n; return download; }, sketchReady: () => true }");
  await t.poll({ status: "seat", session: active().session });
  assert.equal(t.run("S.phase"), "seat");
  assert.equal(t.run("requested"), 1);
  const pending = t.poll(active());
  await flush();
  assert.equal(t.run("S.phase"), "seat");
  t.run("finish(true)");
  await pending;
  assert.equal(t.run("S.phase"), "active");
});
