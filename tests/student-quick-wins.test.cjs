/* 學生頁的小改動（里程碑 1 的 1-5 到 1-8）：
   草稿存檔失敗的說明與自動補送、草稿存好不多查一次、下課畫面、學生做得到的錯誤指示。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function active({ seat = 1, group = 1, id = "lesson-a", open = true, text } = {}) {
  const state = { focus: { off: true }, page: "1-2", pages: { "1-2": open ? { open: true } : { ended: true } } };
  const r = { ok: true, status: "active", seat, group, session: { id, lesson: 1, label: "七年一班", state, seats: 3 } };
  if (text !== undefined) r.mine = [{ page: "1-2", data: { text } }];
  return r;
}
const seat = (id = "lesson-a") => ({ ...active({ id }), status: "seat" });
const NET = { ok: false, error: "NETWORK" };
function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}
const flush = () => new Promise(resolve => setImmediate(resolve));

// 和 tests/student-drafts.test.cjs 同一種替身，多接了 window 的事件（online）、剪貼簿、選取文字與重新整理。
function tablet(store = new Map()) {
  const events = {}, winEvents = {}, timers = new Map(), calls = [], replies = [], toasts = [], els = {};
  const app = { contains: () => true };
  const sel = { ranges: [], removeAllRanges() { this.ranges = []; }, addRange(r) { this.ranges.push(r); } };
  const document = {
    hasFocus: () => true,
    getElementById: id => id === "app" ? app : els[id] || null,
    addEventListener: (name, cb) => { (events[name] ||= []).push(cb); },
    querySelector: () => null, querySelectorAll: () => [],
    createElement: () => ({ querySelectorAll: () => [] }),
    createRange: () => ({ selectNodeContents(el) { this.el = el; } })
  };
  const location = { search: "", reloads: 0, reload() { this.reloads++; } };
  const context = vm.createContext({
    document, URLSearchParams, location, Image: class {}, navigator: {},
    window: { scrollTo() {}, addEventListener: (name, cb) => { (winEvents[name] ||= []).push(cb); } }, ART: {},
    getSelection: () => sel,
    localStorage: {
      getItem: k => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k)
    },
    setInterval() {}, clearTimeout: id => timers.delete(id),
    setTimeout: (cb, ms) => { timers.set(cb, ms); return cb; }
  });
  const run = source => vm.runInContext(source, context);
  for (const file of ["content", "catalog", "common", "tools", "focus", "student"]) {
    run(fs.readFileSync(path.join(__dirname, "../js", file + ".js"), "utf8"));
  }
  context.rpc = (fn, args) => {
    calls.push({ fn, args });
    assert.ok(replies.length, "未預期的 RPC " + fn);
    return replies.shift();
  };
  context.toast = msg => { toasts.push(msg); };
  run('CODE = "1234"; Math.random = () => 0.5'); // 退避時間固定：2000、4000、8000、10000
  return {
    app, calls, document, run, store, replies, toasts, els, sel, location, context,
    poll(reply) { replies.push(reply); return run("poll()"); },
    type(value) { events.input.forEach(cb => cb({ target: { dataset: { bind: "wall" }, value } })); },
    click(act, button = { dataset: { act } }) { return Promise.all(events.click.map(cb => cb({ target: { closest: q => q === "[data-act]" ? button : null } }))); },
    online() { (winEvents.online || []).forEach(cb => cb()); },
    count(ms) { return [...timers.values()].filter(v => v === ms).length; },
    hasTimer(ms) { return [...timers.values()].includes(ms); },
    fire(ms) {
      const timer = [...timers.keys()].find(t => timers.get(t) === ms);
      assert.ok(timer, "沒有 " + ms + " 毫秒的計時器");
      timers.delete(timer);
      timer();
    },
    saves() { return calls.filter(c => c.fn === "lesson_save").map(c => c.args); },
    fns() { return calls.map(c => c.fn); },
    status() { return run("S.status[dkey(curPage())]"); },
    line() { return run("statusHTML(curPage())"); }
  };
}
/* 打一段字，草稿存檔遇到網路錯誤；接著那一次補查照 pollReply 回 */
async function failedDraft(t, text, pollReply) {
  t.type(text);
  t.replies.push(NET, pollReply);
  t.fire(900);
  await flush();
}

/* ---------- 1-5 草稿存檔失敗：說明改對，網路恢復自動補送 ---------- */

test("草稿存檔遇到網路錯誤：顯示先存在這台，不叫學生再按一次；照 retryDelay 的間隔自己補送", async () => {
  const t = tablet();
  await t.poll(active());
  await failedDraft(t, "寫到一半", active());
  assert.equal(t.status(), "local");
  assert.match(t.line(), /先存在這台，連上網後會再試著同步/);
  assert.doesNotMatch(t.line(), /再按一次/);
  assert.deepEqual(t.fns(), ["lesson_poll", "lesson_save", "lesson_poll"], "存檔失敗照原本補查一次");
  assert.equal(t.count(2000), 1, "排了第一次補送（約 2 秒）");
  // 第一次補送又失敗：間隔拉長
  t.replies.push(NET, active());
  t.fire(2000);
  await flush();
  assert.equal(t.status(), "local");
  assert.equal(t.count(4000), 1, "第二次補送約 4 秒後");
  // 第二次補送成功
  t.replies.push({ ok: true });
  t.fire(4000);
  await flush();
  assert.equal(t.status(), "saved");
  assert.equal(t.run("unsynced.size"), 0);
  const saves = t.saves();
  assert.deepEqual(saves.map(s => [s.p_value.text, s.p_send, s.p_req]), [["寫到一半", false, null], ["寫到一半", false, null], ["寫到一半", false, null]]);
  assert.equal(t.count(2000) + t.count(4000) + t.count(8000), 0, "存好後不再排補送");
});

test("補送用的是當下最新的內容；學生又開始打字時，原本排的補送讓給那一次存檔", async () => {
  const t = tablet();
  await t.poll(active());
  await failedDraft(t, "第一段", active());
  assert.equal(t.count(2000), 1);
  t.type("第一段加第二段");
  assert.equal(t.count(2000), 0, "排好的補送先停，不會和新的存檔搶");
  assert.equal(t.status(), "draft");
  t.replies.push({ ok: true });
  t.fire(900);
  await flush();
  assert.deepEqual(t.saves().map(s => s.p_value.text), ["第一段", "第一段加第二段"]);
  assert.equal(t.status(), "saved");
  assert.equal(t.run("unsynced.size"), 0);
});

test("按送出遇到網路錯誤：才顯示請再按一次，不會在背後自己重送", async () => {
  const t = tablet();
  await t.poll(active());
  t.type("正式作答");
  t.replies.push(NET, NET, NET, NET, active());
  const sending = t.run("save(curPage(), null, true)");
  for (let i = 0; i < 3; i++) { await flush(); t.fire(1200); }
  await sending;
  assert.equal(t.status(), "error:NETWORK");
  assert.match(t.line(), /網路不穩，還沒送出，請再按一次。/);
  assert.equal(t.run("unsynced.size"), 0);
  t.replies.push(active());
  t.online();
  await flush();
  assert.equal(t.saves().length, 4, "送出失敗後不自動重送");
});

test("草稿存檔失敗後學生改按送出：不再另外補送草稿", async () => {
  const t = tablet();
  await t.poll(active());
  await failedDraft(t, "要交了", active());
  t.replies.push({ ok: true, sent_ms: 5 }, active({ text: "要交了" }));
  await t.run("save(curPage(), null, true)");
  assert.equal(t.status(), "sent");
  assert.equal(t.run("unsynced.size"), 0);
  assert.equal(t.count(2000), 0);
});

test("草稿被伺服器拒絕（不是網路問題）：說明內容留在這台，不叫學生再按一次，也不重送", async () => {
  const t = tablet();
  await t.poll(active());
  t.type("寫到一半");
  t.replies.push({ ok: false, error: "SERVER" }, active());
  t.fire(900);
  await flush();
  assert.equal(t.status(), "unsaved");
  assert.match(t.line(), /草稿還沒同步，內容先留在這台。/);
  assert.doesNotMatch(t.line(), /再按一次/);
  assert.equal(t.run("unsynced.size"), 0);
  // 老師已收票這類有明確原因的，照原本的說明
  const c = tablet();
  await c.poll(active());
  c.type("太晚了");
  c.replies.push({ ok: false, error: "CLOSED" }, active());
  c.fire(900);
  await flush();
  assert.equal(c.status(), "error:CLOSED");
  assert.match(c.line(), /老師已經結束作答/);
});

test("網路恢復（online 事件）：存檔失敗的草稿馬上補送一次，不重複送", async () => {
  const t = tablet();
  await t.poll(active());
  await failedDraft(t, "斷線時寫的", NET);
  assert.equal(t.run("S.net"), false);
  const before = t.calls.length;
  t.replies.push(active(), { ok: true });
  t.online();
  await flush();
  assert.deepEqual(t.fns().slice(before), ["lesson_poll", "lesson_save"], "重抓一次、補送一次");
  assert.equal(t.saves().at(-1).p_value.text, "斷線時寫的");
  assert.equal(t.saves().at(-1).p_send, false);
  assert.equal(t.status(), "saved");
  assert.equal(t.run("S.net"), true);
  // 就算那一次重抓還沒成功，online 事件本身也會補送
  const u = tablet();
  await u.poll(active());
  await failedDraft(u, "斷線時寫的", NET);
  u.replies.push(NET, { ok: true });
  u.online();
  await flush();
  assert.deepEqual(u.saves().map(x => x.p_value.text), ["斷線時寫的", "斷線時寫的"]);
  assert.equal(u.status(), "saved");
});

test("輪詢恢復成功：不用等退避時間，存檔失敗的草稿跟著補送", async () => {
  const t = tablet();
  await t.poll(active());
  await failedDraft(t, "斷線時寫的", NET);
  await t.poll(NET);
  assert.equal(t.status(), "local", "還在斷線：內容留著，狀態不變");
  const before = t.calls.length;
  t.replies.push(active(), { ok: true });
  await t.run("poll()");
  await flush();
  assert.deepEqual(t.fns().slice(before), ["lesson_poll", "lesson_save"]);
  assert.equal(t.status(), "saved");
  // 平常的輪詢（沒有斷過線）不會觸發補送
  const before2 = t.calls.length;
  await t.poll(active({ text: "斷線時寫的" }));
  assert.deepEqual(t.fns().slice(before2), ["lesson_poll"]);
});

test("老師已經收票：存檔失敗的草稿不補送，網路恢復也不送", async () => {
  // 兩種情況：補查也斷線、補查其實有通（只有存檔那一下沒過）
  for (const after of [NET, active()]) {
    const t = tablet();
    await t.poll(active());
    await failedDraft(t, "來不及存", after);
    assert.equal(t.status(), "local");
    await t.poll(active({ open: false }));
    assert.equal(t.run("unsynced.size"), 0);
    assert.notEqual(t.status(), "local", "收票當下就不再顯示會自動同步");
    assert.doesNotMatch(t.line(), /自動同步/);
    assert.equal(t.count(2000), 0, "排好的補送也取消");
    const before = t.calls.length;
    t.replies.push(active({ open: false }));
    t.online();
    await flush();
    assert.deepEqual(t.fns().slice(before), ["lesson_poll"]);
    assert.equal(t.saves().length, 1);
  }
});

test("換人登入或換課堂：上一位存檔失敗的草稿不會被補送出去", async () => {
  for (const next of [active({ seat: 2 }), active({ id: "lesson-b" }), { ...active(), status: "revoked" }]) {
    const t = tablet();
    await t.poll(active());
    await failedDraft(t, "上一位的草稿", NET);
    await t.poll(next);
    assert.equal(t.run("unsynced.size"), 0);
    const before = t.calls.length;
    t.replies.push(next);
    t.online();
    await flush();
    assert.deepEqual(t.fns().slice(before), ["lesson_poll"]);
  }
});

test("重新整理後救回、狀態是 draft 的草稿：網路恢復也不自動補同步（刻意保留）", async () => {
  const first = tablet();
  const answered = () => active({ text: "舊稿" });
  await first.poll(answered());
  await failedDraft(first, "離線修改", answered());
  const t = tablet(first.store);
  await t.poll(answered());
  assert.equal(t.status(), "draft");
  assert.match(t.app.innerHTML, /離線修改/);
  await t.poll(NET);
  await t.poll(answered());
  t.replies.push(answered());
  t.online();
  await flush();
  assert.deepEqual(t.fns(), ["lesson_poll", "lesson_poll", "lesson_poll", "lesson_poll"]);
  assert.equal(t.status(), "draft");
});

/* ---------- 1-6 草稿存好不再多查一次 ---------- */

test("自動存草稿成功：不立刻多打一次輪詢，原本排好的輪詢照常；0.9 秒的延遲不變", async () => {
  const t = tablet();
  await t.poll(active());
  t.type("草稿");
  assert.ok(t.hasTimer(900));
  t.replies.push({ ok: true });
  t.fire(900);
  await flush();
  assert.deepEqual(t.fns(), ["lesson_poll", "lesson_save"]);
  assert.equal(t.status(), "saved");
  assert.equal(t.run("S.mine[0].data.text"), "草稿", "本機已經先更新成剛存的內容");
  assert.equal(t.count(1500), 1, "原本排好的輪詢還在");
});

test("送出、存檔失敗、不是自動存的草稿（例如交給全組）：維持原本的補查", async () => {
  const t = tablet();
  await t.poll(active());
  t.type("送出");
  t.replies.push({ ok: true, sent_ms: 9 }, active({ text: "送出" }));
  await t.run("save(curPage(), null, true)");
  assert.deepEqual(t.fns(), ["lesson_poll", "lesson_save", "lesson_poll"]);
  t.type("失敗");
  t.replies.push({ ok: false, error: "SERVER" }, active({ text: "送出" }));
  t.fire(900);
  await flush();
  assert.deepEqual(t.fns().slice(3), ["lesson_save", "lesson_poll"]);
  t.replies.push({ ok: true }, active({ text: "失敗" }));
  await t.run("save(curPage(), null, false)");
  assert.deepEqual(t.fns().slice(5), ["lesson_save", "lesson_poll"]);
});

test("輪詢途中草稿存好：較早出發的輪詢回來不會把剛存的內容蓋回舊的，也不另外補查", async () => {
  const t = tablet(), old = deferred();
  await t.poll(active({ text: "舊稿" }));
  const reading = t.poll(old.promise);
  t.type("新稿");
  t.replies.push({ ok: true });
  t.fire(900);
  await flush();
  old.resolve(active({ text: "舊稿" }));
  await reading;
  await flush();
  assert.equal(t.run("S.mine[0].data.text"), "新稿");
  assert.equal(t.run("val(curPage()).text"), "新稿");
  assert.deepEqual(t.fns(), ["lesson_poll", "lesson_poll", "lesson_save"]);
  assert.equal(t.count(1500), 1, "下一次輪詢照原本的時間");
});

/* ---------- 1-7 課堂結束的畫面 ---------- */

test("這台登入上線過，之後課堂結束（NO_SESSION）：顯示這堂課結束了，不是找不到課堂代碼", async () => {
  const t = tablet();
  await t.poll(active());
  await t.poll({ ok: false, error: "NO_SESSION" });
  assert.equal(t.run("S.phase"), "code");
  assert.equal(t.run("CODE"), "");
  assert.match(t.app.innerHTML, /class="cover-card"[\s\S]*class="cv-ok">這堂課結束了<br><span>已經送出的作答都留在老師那邊。要再進課堂，請輸入投影上的代碼。<\/span>/);
  assert.match(t.app.innerHTML, /七年一班/, "封面卡還是這堂課的");
  assert.doesNotMatch(t.app.innerHTML, /找不到課堂代碼/);
  assert.doesNotMatch(t.app.innerHTML, /banner bad/);
  assert.match(t.app.innerHTML, /id="code-in"/, "下面照樣可以輸入下一堂的代碼");
  // 輸入下一堂的代碼後，下課的說明就收起來
  t.run('S.codeInput = "5678"');
  t.replies.push({ ok: false, error: "NO_SESSION" });
  await t.click("code");
  await flush();
  assert.doesNotMatch(t.app.innerHTML, /這堂課結束了/);
  assert.match(t.app.innerHTML, /找不到課堂代碼 5678，請確認投影上的代碼。/);
});

test("從沒登入成功過（只到選座號或代碼打錯）：維持原本的找不到課堂代碼", async () => {
  const wrong = tablet();
  await wrong.poll({ ok: false, error: "NO_SESSION" });
  assert.match(wrong.app.innerHTML, /找不到課堂代碼 1234，請確認投影上的代碼。/);
  assert.doesNotMatch(wrong.app.innerHTML, /這堂課結束了/);
  const waiting = tablet();
  await waiting.poll(seat());
  assert.equal(waiting.run("S.phase"), "seat");
  await waiting.poll({ ok: false, error: "NO_SESSION" });
  assert.match(waiting.app.innerHTML, /找不到課堂代碼 1234/);
  assert.doesNotMatch(waiting.app.innerHTML, /這堂課結束了/);
});

test("四碼重用或自己換了代碼：不會把別堂課當成剛下課", async () => {
  const reused = tablet();
  await reused.poll(active());
  await reused.poll(seat("lesson-b")); // 同一個四碼換成另一堂，這台還沒登入
  await reused.poll({ ok: false, error: "NO_SESSION" });
  assert.match(reused.app.innerHTML, /找不到課堂代碼 1234/);
  assert.doesNotMatch(reused.app.innerHTML, /這堂課結束了/);
  const moved = tablet();
  await moved.poll(active());
  await moved.click("changecode");
  moved.run('S.codeInput = "5678"');
  moved.replies.push({ ok: false, error: "NO_SESSION" });
  await moved.click("code");
  await flush();
  assert.match(moved.app.innerHTML, /找不到課堂代碼 5678/);
  assert.doesNotMatch(moved.app.innerHTML, /這堂課結束了/);
});

test("掃班級 QR 的學生：課堂結束照舊回去等開課", async () => {
  const t = tablet();
  await t.poll(active());
  t.run('KEY = "class"');
  t.replies.push({ ok: false, error: "NO_SESSION" }, { ok: true, code: null });
  await t.run("poll()");
  await flush();
  assert.equal(t.run("S.phase"), "waitclass");
  assert.match(t.app.innerHTML, /等老師開課/);
  assert.doesNotMatch(t.app.innerHTML, /這堂課結束了/);
});

test("NOT_ACTIVE：一次是被登出，回到選座號；登入過又連續三次才當成下課", async () => {
  const out = tablet();
  await out.poll(active());
  await out.poll({ ok: false, error: "NOT_ACTIVE" });
  assert.equal(out.run("S.phase"), "loading");
  assert.ok(out.hasTimer(1500));
  await out.poll(seat());
  assert.equal(out.run("S.phase"), "seat");
  assert.doesNotMatch(out.app.innerHTML, /這堂課結束了/);
  // 中間有正常回應就重新數
  await out.poll(active());
  for (let i = 0; i < 2; i++) await out.poll({ ok: false, error: "NOT_ACTIVE" });
  assert.equal(out.run("S.phase"), "loading");
  await out.poll(active());
  for (let i = 0; i < 2; i++) await out.poll({ ok: false, error: "NOT_ACTIVE" });
  assert.equal(out.run("S.phase"), "loading");
  await out.poll({ ok: false, error: "NOT_ACTIVE" });
  assert.equal(out.run("S.phase"), "code");
  assert.match(out.app.innerHTML, /這堂課結束了/);
  assert.doesNotMatch(out.app.innerHTML, /找不到課堂代碼/);
  // 沒登入成功過：照原本一直重試
  const never = tablet();
  for (let i = 0; i < 5; i++) await never.poll({ ok: false, error: "NOT_ACTIVE" });
  assert.equal(never.run("S.phase"), "loading");
  assert.ok(never.hasTimer(1500));
  // 只有 revoked（被老師登出）不算
  const revoked = tablet();
  await revoked.poll(active());
  for (let i = 0; i < 5; i++) await revoked.poll({ status: "revoked" });
  assert.equal(revoked.run("S.phase"), "loading");
});

/* ---------- 1-8 學生做得到的指示 ---------- */

test("複製失敗：幫學生把問法選起來，平板長按、有鍵盤按 Ctrl＋C 兩種做法都寫", async () => {
  const t = tablet();
  await t.poll(active());
  t.context.navigator.clipboard = { writeText: async () => { throw new Error("denied"); } };
  const prompt = { id: "ai-prompt" };
  t.els["ai-prompt"] = prompt;
  await t.click("copy", { dataset: { act: "copy", text: "請幫我列出三個點子" } });
  assert.equal(t.sel.ranges.length, 1);
  assert.equal(t.sel.ranges[0].el, prompt, "選起來的是畫面上的問法");
  assert.deepEqual(t.toasts, ["已經幫你選好文字。平板長按選起來的字再點「複製」；有鍵盤就按 Ctrl＋C。"]);
  // 沒辦法選取（找不到那一段）就不說「已經選好」
  delete t.els["ai-prompt"];
  await t.click("copy", { dataset: { act: "copy", text: "請幫我列出三個點子" } });
  assert.equal(t.toasts[1], "沒有複製成功。請把上面的問法選起來：平板長按再點「複製」，有鍵盤就按 Ctrl＋C。");
  assert.ok(t.toasts.every(m => /長按/.test(m) && /Ctrl＋C/.test(m)), "平板與有鍵盤的 Chromebook 兩種做法都要寫");
  // 複製成功照舊
  let copied;
  t.context.navigator.clipboard = { writeText: async text => { copied = text; } };
  await t.click("copy", { dataset: { act: "copy", text: "請幫我列出三個點子" } });
  assert.equal(copied, "請幫我列出三個點子");
  assert.equal(t.toasts[2], "已複製問法");
});

test("登入失敗：網路不穩叫學生再按一次，其他原因請找老師，座號不在名單照舊", async () => {
  for (const [reply, message] of [
    [NET, "網路不穩，還沒登入。等幾秒再按一次「登入」。"],
    [null, "網路不穩，還沒登入。等幾秒再按一次「登入」。"],
    [{ ok: false, error: "BAD_SEAT" }, "這個座號不在今天的出席名單，請確認或請老師協助。"],
    [{ ok: false, error: "SERVER" }, "登入沒有成功。再按一次「登入」，還是不行就舉手找老師。"]
  ]) {
    const t = tablet();
    await t.poll(seat());
    t.run('S.seatInput = "1"');
    t.replies.push(reply);
    await t.click("join");
    assert.equal(t.run("S.msg"), message);
    assert.ok(t.app.innerHTML.includes(message));
    assert.equal(t.run("S.phase"), "seat");
  }
});

test("「連線中…」超過約 8 秒：補一句網路比較慢，並給重新整理的按鈕；連上或重新連線就收起來", async () => {
  const t = tablet();
  t.run("var skew = 0; const realNow = Date.now; Date.now = () => realNow() + skew");
  t.run('switchClass("1234")');
  assert.match(t.app.innerHTML, /連線中…/);
  assert.doesNotMatch(t.app.innerHTML, /網路比較慢/);
  t.run("skew += 7000; renderLive()");
  assert.doesNotMatch(t.app.innerHTML, /網路比較慢/);
  t.run("skew += 1500; renderLive()");
  assert.match(t.app.innerHTML, /連線中…<\/p><p class="muted small">網路比較慢，還在試。可以先看看 Wi-Fi 有沒有連上，或按下面的「重新整理」。<\/p><button class="btn ghost sm" data-act="reload">重新整理<\/button>/);
  await t.click("reload");
  assert.equal(t.location.reloads, 1);
  // 連上了：提示消失；之後再回到「連線中」要重新計時
  await t.poll(seat());
  assert.doesNotMatch(t.app.innerHTML, /網路比較慢/);
  await t.poll({ status: "revoked" });
  assert.equal(t.run("S.phase"), "loading");
  assert.match(t.app.innerHTML, /連線中…/);
  assert.doesNotMatch(t.app.innerHTML, /網路比較慢/);
  // 中間經過輸入代碼的畫面也一樣重新計時
  t.run('switchClass("")');
  t.run("skew += 20000");
  t.run('switchClass("1234")');
  assert.doesNotMatch(t.app.innerHTML, /網路比較慢/);
  t.run("skew += 8500; renderLive()");
  assert.match(t.app.innerHTML, /網路比較慢/);
});
