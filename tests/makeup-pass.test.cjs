/* 課後頁的轉接層（js/pass.js）：把 student.js 的輪詢、存檔換成課後的函式，並把課堂狀態改成「一個人在家看」。
   這裡直接呼叫 rpc()，不載 student.js；畫面在 tests/makeup-student.test.cjs。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { createEnv, deferred, DEFAULT_NOW, NETWORK } = require("./helpers/env.cjs");

const plain = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v)); // 分頁裡的物件換成一般物件，才能 deepEqual
const HOUR = 3600000;
/* 伺服器的回應（外形和 lesson_poll 一樣，另外有 until、writable、pages、absent） */
function reply(o = {}) {
  const { state, session, ...rest } = o;
  return { ok: true, now: DEFAULT_NOW + 5000, status: "active", seat: 3, group: 2, absent: false, until: DEFAULT_NOW + HOUR, writable: ["1-1d", "1-6", "1-9"], pages: null, mine: [], grp: [], voices: [], ...rest,
    session: { lesson: 1, label: "測試班", seats: 6, groups: { 3: 2, 4: 2 }, reps: {}, ai_ops: {}, rev: 7, ...session, state: { draftId: "d1", page: "1-9", pages: {}, ...state } } };
}
/* 開一個課後頁的分頁。on: false 表示開關關著（正式網站的預設） */
function open({ body = reply(), search = "#p=測試鑰匙", on = true } = {}) {
  const env = createEnv({
    page: "student", search,
    scripts: { until: "js/pass.js", transform: (file, src) => on && file === "js/makeup.js" ? src.replace("pass: false", "pass: true") : src },
    before(e) { e.rpc.on("lesson_pass_open", body); }
  });
  env.call = async (fn, args) => plain(await env.run("rpc")(fn, args));
  env.poll = () => env.call("lesson_poll", { p_code: "pass", p_device: "d" });
  env.pass = env.run("PASS");
  env.opens = () => env.rpc.of("lesson_pass_open").length;
  return env;
}
const saveArgs = (o = {}) => ({ p_code: "pass", p_device: "d", p_page: "1-6", p_kind: "p", p_part: null, p_value: { choice: "A" }, p_send: true, p_req: "r1", p_slot: null, ...o });
const opened = r => Object.keys(r.session.state.pages).filter(id => r.session.state.pages[id].open);
const sentRow = (page, data = { choice: "A" }) => ({ page, owner: "p3", data, sent: data, sent_ms: 1 });

/* ---------- 什麼時候才進課後模式 ---------- */
test("沒有 #p= 或是空的：PASS 是 null，rpc 沒有被包住", () => {
  for (const search of ["", "?c=1234", "#p=", "#x=1", "?p=abc"]) {
    const env = open({ search });
    assert.equal(env.pass, null, search);
    assert.equal(env.run("rpc"), env.rpc.impl, search);
  }
});

test("開關關著（正式網站的預設）：網址有 #p= 也當作沒看到，一次都不查", () => {
  const env = open({ on: false });
  assert.equal(env.pass, null);
  assert.equal(env.run("rpc"), env.rpc.impl);
  assert.deepEqual(env.rpc.calls, []);
});

test("鑰匙照網址解碼；網址截斷解不開就照原樣送，不會當掉", async () => {
  const a = open(); await a.poll();
  assert.deepEqual(a.rpc.last("lesson_pass_open"), { p_key: "測試鑰匙", p_code: null, p_client: null });
  assert.equal(open({ search: "#p=abc%E6" }).pass.key, "abc%E6");
  assert.equal(open({ search: "#p=abc&x=1" }).pass.key, "abc");
});

/* ---------- 快取 ---------- */
test("30 秒內翻頁不重抓，換到的頁和時間都是新的；過了 30 秒才重抓", async () => {
  const env = open(), first = await env.poll();
  assert.equal(first.session.state.page, "1-0");
  assert.equal(first.now, DEFAULT_NOW + 5000);
  await env.tick(20000);
  assert.equal(env.pass.go("1-6"), true);
  const second = await env.poll();
  assert.equal(second.session.state.page, "1-6");
  assert.equal(second.now, DEFAULT_NOW + 25000);
  assert.equal(env.opens(), 1);
  await env.tick(10000);
  assert.equal((await env.poll()).session.state.page, "1-6", "重抓之後留在原本那一頁");
  assert.equal(env.opens(), 2);
});

test("平板的時鐘被往回調：不會一直以為剛抓過，馬上重抓", async () => {
  const env = open(); await env.poll();
  env.run("(back => { Date.now = () => back; })")(DEFAULT_NOW - HOUR);
  await env.poll();
  assert.equal(env.opens(), 2);
});

test("每次給的都是新的一份：學生頁改了手上的資料，不會弄髒下一次的", async () => {
  const env = open({ body: reply({ mine: [sentRow("1-9", { a: "原本" })] }) }), rpc = env.run("rpc");
  const a = await rpc("lesson_poll"); a.mine[0].data.a = "改過"; a.session.state.pages["1-6"].open = false; a.session.groups[9] = 1;
  const b = await env.poll();
  assert.equal(b.mine[0].data.a, "原本");
  assert.equal(b.session.state.pages["1-6"].open, true);
  assert.deepEqual(b.session.groups, { 3: 2, 4: 2 });
  assert.equal(env.opens(), 1);
});

test("存檔後下一次輪詢一定重抓；refresh() 也是", async () => {
  const env = open(); env.rpc.on("lesson_pass_save", { ok: true, sent_ms: 9 });
  await env.poll();
  assert.deepEqual(await env.call("lesson_save", saveArgs()), { ok: true, sent_ms: 9 });
  assert.deepEqual(env.rpc.last("lesson_pass_save"), { p_key: "測試鑰匙", p_page: "1-6", p_part: null, p_value: { choice: "A" }, p_send: true, p_req: "r1", p_seen: null });
  await env.call("lesson_save", saveArgs({ p_seen: 77 })); assert.equal(env.rpc.last("lesson_pass_save").p_seen, 77, "手上那一份的時間照樣帶過去");
  await env.poll(); assert.equal(env.opens(), 2);
  await env.poll(); assert.equal(env.opens(), 2);
  env.pass.refresh(); await env.poll(); assert.equal(env.opens(), 3);
});

test("存檔被拒收或斷線：錯誤照原樣給學生頁，而且也會重抓", async () => {
  const env = open(); await env.poll();
  for (const error of ["IN_CLASS", "CLOSED", "READ_ONLY", "NETWORK"]) {
    const n = env.opens();
    env.rpc.once("lesson_pass_save", { ok: false, error });
    assert.equal((await env.call("lesson_save", saveArgs())).error, error);
    await env.poll(); assert.equal(env.opens(), n + 1, error);
  }
});

test("查詢途中存了檔：先回來的那一份可能是舊的，下一次輪詢再抓", async () => {
  const env = open(), slow = deferred();
  env.rpc.once("lesson_pass_open", slow.promise).on("lesson_pass_save", { ok: true });
  const flying = env.poll();
  await env.call("lesson_save", saveArgs());
  slow.resolve(reply());
  assert.equal((await flying).ok, true);
  await env.poll();
  assert.equal(env.opens(), 2);
});

/* ---------- 不送出的 ---------- */
test("小組作答、登入、搶答、抽卡這些都擋下來，不送出；離開提醒當作成功", async () => {
  const env = open();
  assert.deepEqual(await env.call("lesson_save", saveArgs({ p_kind: "g" })), { ok: false, error: "READ_ONLY" });
  for (const fn of ["lesson_join", "lesson_find", "lesson_sort_submit", "lesson_draw_cards", "lesson_teacher_poll"]) assert.deepEqual(await env.call(fn, {}), { ok: false, error: "READ_ONLY" }, fn);
  assert.deepEqual(await env.call("lesson_poll_v2", {}), { ok: false, error: "SERVER" });
  assert.deepEqual(await env.call("lesson_focus", { p_away: true }), { ok: true });
  assert.deepEqual(env.rpc.calls, []);
});

/* ---------- 錯誤 ---------- */
test("打不開的原因照原樣給；課堂找不到算連結失效；不完整的回應當成連線問題", async () => {
  const env = open();
  for (const error of ["NOT_FOUND", "CLOSED", "SERVER", "NETWORK"]) { env.rpc.once("lesson_pass_open", { ok: false, error }); assert.deepEqual(await env.poll(), { ok: false, error }); }
  for (const error of ["NO_SESSION", "NOT_ACTIVE"]) { env.rpc.once("lesson_pass_open", { ok: false, error }); assert.equal((await env.poll()).error, "NOT_FOUND", error); }
  for (const bad of ["<html>請先登入無線網路</html>", null, {}, { ok: true }, { ok: true, seat: 3, session: {} }]) { env.rpc.once("lesson_pass_open", bad); assert.deepEqual(await env.poll(), plain(NETWORK), JSON.stringify(bad)); }
  assert.equal(env.pass.info(), null, "還沒抓到");
  assert.deepEqual(plain(env.pass.pages()), []);
  assert.equal(env.pass.go("1-6"), false);
  assert.equal((await env.poll()).ok, true, "錯誤不會被記住，再試就好");
});

/* ---------- 改寫課堂狀態 ---------- */
test("只有老師開放、而且可以一個人做的頁是開的；上課留下的開放狀態、倒數、點名、畫板都不算", async () => {
  const env = open({ body: reply({
    writable: ["1-6", "1-9", "1-8", "1-4"], // 1-8 是小組題、1-4 是講解：就算清單裡有也不能開
    state: { timer: { end: 1 }, pick: { seat: 3 }, sketch: "sk-1", hold: { 2: "1-3" }, focus: { off: false }, pages: { "1-8": { open: true }, "1-5": { open: true }, "1-1a": { open: true } } }
  }) });
  const r = await env.poll(), st = r.session.state;
  assert.deepEqual(opened(r), ["1-6", "1-9"]);
  assert.equal(st.pages["1-6"].ended, false);
  assert.equal(st.pages["1-8"].ended, true);
  for (const k of ["timer", "pick", "sketch", "hold"]) assert.equal(k in st, false, k);
  assert.deepEqual(st.focus, { off: true });
  assert.deepEqual(plain(env.pass.info().writable), ["1-6", "1-9"]);
});

test("上課留下的對戰、上台、分數、補交記號都清掉，不會卡住畫面", async () => {
  const x = { late: true, duel: { id: "x" }, now: "2", scores: { 1: {} }, openedAt: 5 };
  const r = await open({ body: reply({ state: { pages: { "1-6": x, "1-7": x } } }) }).poll();
  for (const id of ["1-6", "1-7"]) { for (const k of ["late", "duel", "now", "scores"]) assert.equal(k in r.session.state.pages[id], false, id + " " + k); assert.equal(r.session.state.pages[id].openedAt, 5); }
});

test("過了截止時間全部只能看，不必重抓就會關；沒有截止時間當作已截止", async () => {
  const env = open({ body: reply({ until: DEFAULT_NOW + 15000 }) }); // 伺服器比平板快 5 秒，所以是 10 秒後
  assert.equal(opened(await env.poll()).length, 3);
  assert.equal(env.pass.info().closed, false);
  await env.tick(10000);
  assert.deepEqual(opened(await env.poll()), []);
  assert.equal(env.pass.info().closed, true);
  assert.equal(env.opens(), 1);
  assert.deepEqual(opened(await open({ body: reply({ until: null }) }).poll()), []);
});

test("交出去而且答案公布了就鎖住；交了還沒公布可以再改", async () => {
  const r = await open({ body: reply({ mine: [sentRow("1-6"), sentRow("1-9", { a: "x" })], state: { pages: { "1-6": { published: true, answer: "A" } } } }) }).poll();
  assert.deepEqual(opened(r), ["1-1d", "1-9"]);
  assert.equal(r.session.state.pages["1-6"].answer, "A");
});

test("還沒交的頁看不到揭曉的內容和答案，交出後才看得到；只看的頁直接到最後一段", async () => {
  const pages = { "2-4": { step: 5, reveal2: true, published: true, answer: "X", answers: [1], why: "因為" } };
  const lesson2 = o => open({ body: reply({ writable: ["2-4"], session: { lesson: 2 }, state: { page: "2-13", pages }, ...o }) }).poll();
  const before = (await lesson2()).session.state.pages;
  assert.deepEqual(before["2-4"], { open: true, ended: false, step: 3 }, "只有題目前面的三段說明");
  assert.equal(before["2-5"].step, 999);
  const draft = (await lesson2({ mine: [{ page: "2-4", owner: "p3", data: { choice: "X" }, sent: null }] })).session.state.pages;
  assert.equal(draft["2-4"].step, 3, "只有草稿不算交");
  const after = (await lesson2({ mine: [sentRow("2-4")] })).session.state.pages;
  assert.deepEqual([after["2-4"].step, after["2-4"].reveal2, after["2-4"].answer], [999, true, "X"]);
  const over = (await lesson2({ until: 1 })).session.state.pages;
  assert.deepEqual(over["2-4"], { open: false, ended: true, step: 3 }, "截止了也不會先看到，老師可能再延長");
});

test("還沒下載的課程先載教材；分段的講解頁停在工具自己算的最後一段", async () => {
  const env = open({ body: reply({ writable: ["r11-before"], session: { lesson: 7011 }, state: { page: "r11-after" } }) });
  assert.equal(env.run("CourseLoader.ready")(7011), false);
  const r = await env.poll();
  assert.deepEqual(opened(r), ["r11-before"]);
  assert.equal(r.session.state.pages["r11-what"].step, 10);
});

test("教材載不到：當成連線問題，再試時不重抓已經拿到的回應", async () => {
  const env = open({ body: reply({ session: { lesson: 7011 } }) });
  env.run("CourseLoader.ready = () => false; CourseLoader.ensure = async () => false;");
  assert.deepEqual(await env.poll(), plain(NETWORK));
  assert.deepEqual(await env.poll(), plain(NETWORK));
  assert.equal(env.opens(), 1);
});

/* ---------- 看得到哪些頁 ---------- */
test("只列上課教過的頁，第一頁一定在；整節都給看時全部列；舊課堂沒有記就列到上到的那一頁", async () => {
  const pages = async o => { const env = open({ body: reply(o) }); await env.poll(); return plain(env.pass.pages()); };
  assert.deepEqual(await pages({ pages: ["1-6", "1-4"] }), ["1-0", "1-4", "1-6"]);
  assert.equal((await pages({ pages: null })).length, open().run("LESSONS")[1].pages.length);
  assert.deepEqual(await pages({ pages: [], state: { page: "1-1b" } }), ["1-0", "1-1a", "1-1b"]);
  assert.deepEqual(await pages({ pages: undefined, state: { page: "1-1a" } }), ["1-0", "1-1a"]);
});

test("沒教過的頁不能翻過去，也不會是開的；正在看的頁被老師收回就回到第一頁", async () => {
  const env = open({ body: reply({ pages: ["1-6", "1-9"] }) });
  assert.deepEqual(opened(await env.poll()), ["1-6", "1-9"]);
  assert.equal(env.pass.go("1-1d"), false);
  assert.equal(env.pass.go("1-9"), true);
  assert.equal((await env.poll()).session.state.page, "1-9");
  env.rpc.on("lesson_pass_open", reply({ pages: ["1-6"] })); env.pass.refresh();
  assert.equal((await env.poll()).session.state.page, "1-0");
});

test("沒有組別、沒有名單的回應也打得開（缺席又找不到原本組別的人）", async () => {
  const env = open({ body: reply({ group: null, absent: true, mine: null, grp: null, voices: null, session: { groups: null, reps: null, ai_ops: null } }) });
  const r = await env.poll();
  assert.deepEqual([r.group, r.mine, r.grp, r.voices, r.session.groups, r.session.reps, r.session.ai_ops], [1, [], [], [], {}, {}, {}]);
});

test("info()：座號、截止、現在這一頁、能寫的和交了的", async () => {
  const env = open({ body: reply({ absent: true, mine: [sentRow("1-6"), { page: "1-9", owner: "p3", data: {}, sent: null }] }) });
  await env.poll(); env.pass.go("1-6");
  assert.deepEqual(plain(env.pass.info()), { seat: 3, group: 2, lesson: 1, label: "測試班", absent: true, until: DEFAULT_NOW + HOUR, closed: false, page: "1-6", writable: ["1-1d", "1-6", "1-9"], sent: ["1-6"] });
});
