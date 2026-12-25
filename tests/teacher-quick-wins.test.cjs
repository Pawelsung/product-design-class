/* 里程碑 1 老師端的四個小改動：
   1-1「再按一次確定」不被重畫洗掉；1-2 忙碌時按按鈕有提示；
   1-3 簡報筆與鍵盤在所有逐行揭曉的頁都能用，揭曉完只提示不換頁；1-4 離開提醒約 3 秒（投影 5 秒）抓一次、不重疊、舊回應不蓋新資料。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");

const flush = () => new Promise(done => setImmediate(done));

function classroom(page = "1-6", x = {}, { mode = "console" } = {}) {
  const handlers = { click: [], keydown: [], change: [] }, timers = [], calls = [];
  const empty = { querySelector: () => null, querySelectorAll: () => [], addEventListener() {} };
  const app = { ...empty }, window = { scrollY: 0, scrollTo() {}, addEventListener() {} };
  const document = {
    ...empty, hasFocus: () => true, body: { classList: { add() {}, remove() {} }, appendChild() {} }, head: { appendChild() {} },
    createElement: () => ({ dataset: {}, setAttribute() {}, remove() {}, click() {}, style: {}, classList: { add() {} } }), // click：重設前下載備份用的連結
    addEventListener(type, fn, capture) { if (handlers[type] && !capture) handlers[type].push(fn); },
    getElementById: id => id === "app" ? app : null
  };
  const context = vm.createContext({
    document, window, URL, Blob, URLSearchParams, console, navigator: {},
    location: { search: mode === "screen" ? "?s=test&mode=screen" : "", hostname: "example.invalid", pathname: "/teacher.html", href: "https://example.invalid/teacher.html" },
    setInterval() {}, clearTimeout() {}, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }),
    setTimeout(fn, ms) { timers.push({ fn, ms }); return timers.length; }
  });
  const run = src => vm.runInContext(src, context);
  require("./course-fixture.cjs").allCourses(run);
  // 時間由測試控制
  run("globalThis.NOW = 1000000; Date.now = () => NOW; globalThis.told = []; toast = m => told.push(m);");
  const pending = [];
  context.rpc = (fn, args) => {
    calls.push({ fn, args });
    if (fn === "lesson_teacher_update") return context.HOLD ? new Promise(done => pending.push(() => done({ ok: true, rev: args.p_rev + 1 }))) : { ok: true, rev: args.p_rev + 1 };
    if (fn === "lesson_teacher_focus") return new Promise((done, fail) => pending.push(r => r instanceof Error ? fail(r) : done(r)));
    return { ok: true };
  };
  const T = run("T");
  Object.assign(T, {
    token: "token", sid: "test", phase: mode, mode,
    session: { lesson: +page[0], code: "1234", rev: 1, seats: 3, active: true, class_label: "測試班", groups: { 1: 1, 4: 1, 7: 2 }, reps: {}, state: { page, pages: { [page]: x }, focus: {} } },
    priv: { notes: {} }
  });
  run("render(true)");
  const fire = async (type, ev) => { for (const fn of handlers[type]) await fn(ev); };
  return {
    app, run, T, calls, pending, timers,
    told: () => [...run("told")],
    tick: ms => { context.NOW += ms; },
    // 按畫面上的按鈕：el 是測試自己拿著的那一顆（重畫後就換一顆新的）
    press: (el, { dock = false } = {}) => fire("click", { preventDefault() {}, target: { closest: q => q === "[data-act]" ? el : q === ".nb-dock" && dock ? {} : null } }),
    key: (key, target = { tagName: "BODY" }, more = {}) => { const e = { key, target, prevented: false, preventDefault() { this.prevented = true; }, ...more }; return fire("keydown", e).then(() => e); },
    writes: () => calls.filter(c => c.fn === "lesson_teacher_update").map(c => c.args.p_state),
    hold: on => { context.HOLD = on; }
  };
}
const btn = (act, text, more = {}) => ({ dataset: { act, ...more }, textContent: text });
const label = (html, act) => (new RegExp(`data-act="${act}"[^>]*>([^<]*)<`).exec(html) || [])[1];

/* ---------- 1-1 再按一次確定 ---------- */
test("1-1 重設這一頁：第一下之後畫面被輪詢重畫，新換上來的按鈕仍是「再按一次確定」，第二下就成立", async () => {
  const c = classroom("1-6", { open: true });
  assert.equal(label(c.app.innerHTML, "resetpage"), "重設 1-6");
  const first = btn("resetpage", "重設 1-6");
  await c.press(first);
  assert.equal(first.textContent, "再按一次確定");
  assert.equal(c.calls.length, 0, "第一下不送出");
  // 學生交卷，輪詢回來整塊重畫：按鈕換成新的一顆
  c.T.responses.push({ page: "1-6", owner: "p1", sent: {} });
  c.run("render()");
  assert.equal(label(c.app.innerHTML, "resetpage"), "再按一次確定", "重畫後文字還在");
  c.tick(1500);
  await c.press(btn("resetpage", "再按一次確定"));
  assert.equal(c.calls[0].fn, "lesson_teacher_reset", "第二下按在新按鈕上也成立");
  assert.equal(c.calls[0].args.p_page, "1-6");
  assert.equal(c.T.confirm, null);
});

test("1-1 超過 4 秒沒按第二下就恢復原本的字，之後要重新按兩下", async () => {
  const c = classroom("1-6", { open: true });
  const el = btn("resetpage", "重設 1-6");
  await c.press(el);
  const timer = c.timers.find(t => t.ms === 4000);
  assert.ok(timer, "沿用 4 秒");
  c.tick(4001); timer.fn();
  assert.equal(el.textContent, "重設 1-6");
  assert.equal(c.T.confirm, null);
  assert.equal(label(c.app.innerHTML, "resetpage"), "重設 1-6");
  await c.press(el);
  assert.equal(el.textContent, "再按一次確定");
  assert.equal(c.calls.length, 0, "逾時後的那一下只算第一下");
});

test("1-1 計時器沒醒來也不會超過 4 秒；舊計時器不會洗掉後來重新按的第一下", async () => {
  const c = classroom("1-6", { open: true });
  await c.press(btn("resetpage", "重設 1-6"));
  const old = c.timers.find(t => t.ms === 4000);
  c.tick(4500);
  c.run("render(true)");
  assert.equal(label(c.app.innerHTML, "resetpage"), "重設 1-6", "過期就照平常的字畫");
  const again = btn("resetpage", "重設 1-6");
  await c.press(again);
  assert.equal(c.calls.length, 0);
  old.fn(); // 第一次的計時器這時才醒
  assert.equal(again.textContent, "再按一次確定");
  assert.ok(c.T.confirm);
});

test("1-1 第一下之後改按別顆、換分頁或換頁，都不算同一次確認", async () => {
  const c = classroom("1-6", { open: true });
  c.T.tab = "login"; c.run("render(true)");
  assert.equal(label(c.app.innerHTML, "resetall"), "整堂課重來");
  assert.equal(label(c.app.innerHTML, "close"), "結束這堂課（學生不能再登入）");
  await c.press(btn("resetall", "整堂課重來"));
  c.run("render(true)");
  assert.equal(label(c.app.innerHTML, "resetall"), "再按一次確定");
  assert.equal(label(c.app.innerHTML, "close"), "結束這堂課（學生不能再登入）", "旁邊那顆不受影響");
  // 改按「結束這堂課」：只算它的第一下，而且整堂課重來的確認取消
  const close = btn("close", "結束這堂課（學生不能再登入）");
  await c.press(close);
  assert.equal(close.textContent, "再按一次確定結束");
  assert.equal(c.calls.length, 0);
  c.run("render(true)");
  assert.equal(label(c.app.innerHTML, "resetall"), "整堂課重來");
  assert.equal(label(c.app.innerHTML, "close"), "再按一次確定結束");
  // 換到別的分頁再回來：要重新按
  c.T.tab = "groups"; c.run("render(true)");
  assert.equal(label(c.app.innerHTML, "rerole"), "重新排代表");
  await c.press(btn("rerole", "重新排代表"));
  c.run("render(true)");
  assert.equal(label(c.app.innerHTML, "rerole"), "再按一次確定重排");
  c.T.tab = "login"; c.run("render(true)");
  assert.equal(label(c.app.innerHTML, "close"), "結束這堂課（學生不能再登入）");
  assert.equal(c.calls.length, 0);
});

test("1-1 結束這堂課：重畫後第二下才真的結束", async () => {
  const c = classroom("1-6", {});
  c.T.tab = "login"; c.run("render(true)");
  await c.press(btn("close", "結束這堂課（學生不能再登入）"));
  c.T.devices = [{ seat: 1, status: "active" }]; c.run("render()"); // 學生登入，座號格變了
  assert.equal(label(c.app.innerHTML, "close"), "再按一次確定結束");
  await c.press(btn("close", "再按一次確定結束"));
  assert.deepEqual(c.calls.map(x => x.fn), ["lesson_teacher_close"]);
  assert.equal(c.T.session.active, false);
});

test("1-1 程式裡不再把確認狀態記在按鈕上", () => {
  const src = require("./course-fixture.cjs").read("js/teacher.js");
  assert.doesNotMatch(src, /dataset\.confirm/);
  assert.equal(src.match(/askTwice\(t\)/g).length, 8, "nextfrom、lateend、rerole、resetpage／resetall／archive、close、notereset、memodel 共用同一個函式");
});

/* ---------- 1-2 忙碌時按按鈕 ---------- */
test("1-2 上一個動作還在送出時再按：出一行提示，不送第二筆；連按不洗版", async () => {
  const c = classroom("2-2p", {});
  c.hold(true);
  const job = c.press(btn("step", "下一行", { v: "1" }), { dock: true }); await flush();
  assert.equal(c.T.busy, true);
  // 連點的第二下（650 毫秒內）：安靜，不叫老師再按
  c.tick(200); await c.press(btn("step", "下一行", { v: "2" }), { dock: true });
  assert.deepEqual(c.told(), [], "連點的第二下不出提示");
  // 過了防連按的時間還在忙，老師又按：才提示
  c.tick(700); await c.press(btn("step", "下一行", { v: "2" }), { dock: true });
  assert.deepEqual(c.told(), ["上一個動作還在送出，請稍等"]);
  c.tick(500); await c.press(btn("step", "下一行", { v: "2" }), { dock: true });
  c.tick(500); await c.press(btn("focusoff", "關閉", { v: "1" }));
  assert.equal(c.told().length, 1, "3 秒內不重複");
  assert.equal(c.writes().length, 1, "忙碌時的那幾下沒有送出");
  c.tick(3000); await c.press(btn("focusoff", "關閉", { v: "1" }));
  assert.equal(c.told().length, 2, "過了 3 秒還在忙，再提示一次");
  c.pending.shift()(); await job; await flush();
  assert.equal(c.T.busy, false);
  c.hold(false); c.T.actionAfter = 0;
  await c.press(btn("step", "下一行", { v: "2" }), { dock: true });
  assert.equal(c.told().length, 2, "不忙就不提示");
  assert.equal(c.writes().length, 2);
});

test("1-2 不是老師按的（自動翻頁、輪詢帶出的寫入）遇到忙碌不跳提示", async () => {
  const c = classroom("2-2p", {});
  c.hold(true);
  const job = c.press(btn("step", "下一行", { v: "1" }), { dock: true }); await flush();
  c.tick(2000); // 老師那一下已經過了一陣子
  assert.equal(await c.run("patchState(s => { s.auto = 1; })"), false);
  assert.deepEqual(c.told(), []);
  c.pending.shift()(); await job; await flush();
});

test("1-2 底部固定列的 650 毫秒防連按還在，而且不跳忙碌提示", async () => {
  const c = classroom("2-2p", {});
  await c.press(btn("step", "下一行", { v: "1" }), { dock: true });
  await c.press(btn("step", "下一行", { v: "2" }), { dock: true });
  assert.equal(c.writes().length, 1);
  assert.deepEqual(c.told(), []);
});

/* ---------- 1-3 簡報筆與鍵盤 ---------- */
test("1-3 沒有工具的逐行揭曉頁也能用 →／PageDown／空白鍵往下、←／PageUp 往回", async () => {
  const c = classroom("2-2p", {});
  assert.equal(c.run("!!(toolOf(curP()) && toolOf(curP()).steps)"), false, "這一頁沒有工具自己的步驟");
  const total = c.run("stepInfo(curP(), {}).total");
  assert.ok(total >= 2);
  const step = () => c.T.session.state.pages["2-2p"].step || 0;
  for (const [k, want] of [["ArrowRight", 1], ["PageDown", 2], ["ArrowLeft", 1], ["PageUp", 0]]) {
    const e = await c.key(k);
    assert.equal(e.prevented, true, k);
    assert.equal(step(), want, k);
  }
  // 控制台的空白鍵留給捲動：這類頁不收
  const sp = await c.key(" ");
  assert.equal(sp.prevented, false, "控制台不攔空白鍵");
  assert.equal(step(), 0, "控制台按空白鍵不揭曉");
  assert.equal(c.T.session.state.page, "2-2p");
  // 投影視窗沒有東西要捲，空白鍵照樣可以往下
  const s = classroom("2-2p", {}, { mode: "screen" });
  const e2 = await s.key(" ");
  assert.equal(e2.prevented, true, "投影收空白鍵");
  assert.equal(s.T.session.state.pages["2-2p"].step || 0, 1);
});

test("1-3 全部揭曉後再按：不換頁、不送出，只提示一次；往回還是可以", async () => {
  const c = classroom("2-2p", {});
  const total = c.run("stepInfo(curP(), {}).total");
  c.T.session.state.pages["2-2p"].step = total;
  await c.key("PageDown"); await c.key("ArrowRight"); await c.key(" ");
  assert.equal(c.writes().length, 0);
  assert.equal(c.T.session.state.page, "2-2p", "沒有被帶到下一頁");
  assert.deepEqual(c.told(), ["這一頁已經全部揭曉了。要換頁請在控制台按「下一頁」"]);
  c.tick(3100);
  await c.key("PageDown", { tagName: "BODY" }, { repeat: true });
  assert.equal(c.told().length, 1, "按住不放不提示");
  await c.key("PageDown");
  assert.equal(c.told().length, 2);
  await c.key("ArrowLeft");
  assert.equal(c.T.session.state.pages["2-2p"].step, total - 1);
  // 在開頭往回按：沒事，也不提示
  c.T.session.state.pages["2-2p"].step = 0;
  await c.key("PageUp");
  assert.equal(c.told().length, 2);
});

test("1-3 打字中、焦點在按鈕上按空白鍵、沒有逐行內容的頁、別的鍵，都不動", async () => {
  const c = classroom("2-2p", {});
  for (const tag of ["INPUT", "TEXTAREA", "SELECT"]) assert.equal((await c.key("ArrowRight", { tagName: tag })).prevented, false, tag);
  for (const tag of ["BUTTON", "A", "SUMMARY"]) assert.equal((await c.key(" ", { tagName: tag })).prevented, false, tag);
  assert.equal((await c.key("ArrowRight", { tagName: "BODY" }, { ctrlKey: true })).prevented, false);
  assert.equal((await c.key("Enter")).prevented, false, "沒有新增快捷鍵");
  assert.equal(c.writes().length, 0);
  // 焦點在按鈕上，方向鍵照樣翻
  await c.key("ArrowRight", { tagName: "BUTTON" });
  assert.equal(c.writes().length, 1);
  const d = classroom("2-4-kin", {});
  assert.equal(d.run("stepInfo(curP(), {})"), null);
  assert.equal((await d.key("ArrowRight")).prevented, false);
  assert.equal(d.writes().length, 0);
});

test("1-3 工具自己有步驟的頁照舊能翻", async () => {
  const c = classroom("1-6", {});
  const page = c.run(`(() => { for (const id of Object.keys(LESSONS)) for (const p of LESSONS[id].pages) { const t = toolOf(p); if (t && t.steps && t.steps(p, {})) return [+id, p.id]; } return null; })()`);
  assert.ok(page, "教材裡有工具步驟頁");
  Object.assign(c.T.session, { lesson: page[0], state: { page: page[1], pages: { [page[1]]: {} }, focus: {} } });
  c.run("render(true)");
  await c.key("ArrowRight");
  assert.equal(c.T.session.state.pages[page[1]].step, 1);
});

/* ---------- 1-4 離開提醒 ---------- */
const focusCalls = c => c.calls.filter(x => x.fn === "lesson_teacher_focus").length;
const away = seat => ({ ok: true, away: [{ seat, since_ms: 1, kind: "hidden", page: "1-6" }] });

test("1-4 控制台約 3 秒抓一次；上一趟還沒回來不再發", async () => {
  const c = classroom("1-6", {});
  const poll = () => c.run("FocusTeacher.poll(T.token, T.sid)");
  assert.equal(poll(), true, "第一次馬上抓");
  c.tick(1000); assert.equal(poll(), false);
  c.tick(2500); assert.equal(poll(), false, "過了 3 秒但上一趟還沒回來");
  assert.equal(focusCalls(c), 1);
  c.pending.shift()(away(4)); await flush();
  assert.deepEqual(c.T.away.map(a => a.seat), [4]);
  assert.equal(poll(), true, "回來了，而且離上次已經超過 3 秒");
  c.pending.shift()(away(7)); await flush();
  c.tick(2900); assert.equal(poll(), false);
  c.tick(200); assert.equal(poll(), true);
  assert.equal(focusCalls(c), 3);
});

test("1-4 投影約 5 秒抓一次，頁尾人數照樣更新", async () => {
  const c = classroom("1-6", {}, { mode: "screen" });
  assert.equal(c.T.mode, "screen");
  const poll = () => c.run("FocusTeacher.poll(T.token, T.sid)");
  assert.equal(poll(), true);
  c.pending.shift()({ ok: true, away: [] }); await flush();
  c.tick(3500); assert.equal(poll(), false, "3 秒還不抓");
  c.tick(1600); assert.equal(poll(), true);
  c.pending.shift()({ ok: true, away: [{ seat: 4, since_ms: c.run("Clock.now()") - 60000, kind: "hidden", page: "1-6" }] }); await flush();
  assert.match(c.app.innerHTML, /sc-away/, "投影頁尾出現離開人數");
});

test("1-4 控制台：抓回來後紅框與標頭會更新", async () => {
  const c = classroom("1-6", {});
  assert.doesNotMatch(c.app.innerHTML, /focus-alert|t-away/);
  c.run("FocusTeacher.poll(T.token, T.sid)");
  c.pending.shift()({ ok: true, away: [{ seat: 4, since_ms: c.run("Clock.now()") - 60000, kind: "hidden", page: "1-6" }] }); await flush();
  assert.match(c.app.innerHTML, /focus-alert/);
  assert.match(c.app.innerHTML, /class="t-away"[^>]*>離開 1 人/);
});

test("1-4 卡住超過 15 秒就重發；晚回來的舊回應不蓋掉新資料；失敗當作沒人離開", async () => {
  const c = classroom("1-6", {});
  const poll = () => c.run("FocusTeacher.poll(T.token, T.sid)");
  poll(); const stale = c.pending.shift();
  c.tick(15001); assert.equal(poll(), true, "上一趟當它不會回來了");
  c.pending.shift()(away(7)); await flush();
  assert.deepEqual(c.T.away.map(a => a.seat), [7]);
  stale(away(4)); await flush();
  assert.deepEqual(c.T.away.map(a => a.seat), [7], "舊回應被丟掉");
  c.tick(3001); poll(); c.pending.shift()(new Error("斷線")); await flush();
  assert.equal(c.T.away.length, 0);
  c.tick(3001); assert.equal(poll(), true, "失敗後不會卡住");
});

test("1-4 換了一堂課馬上重抓，上一堂的回應不套到新課堂", async () => {
  const c = classroom("1-6", {});
  c.run("FocusTeacher.poll(T.token, T.sid)"); const old = c.pending.shift();
  c.T.sid = "other";
  assert.equal(c.run("FocusTeacher.poll(T.token, T.sid)"), true);
  old(away(4)); await flush();
  assert.equal((c.T.away || []).length, 0);
  c.pending.shift()(away(9)); await flush();
  assert.deepEqual(c.T.away.map(a => a.seat), [9]);
});

test("1-4 主要輪詢不再每次都打離開提醒，也沒有併進別的 RPC", () => {
  const src = require("./course-fixture.cjs").read("js/teacher.js");
  const body = src.slice(src.indexOf("async function refresh("), src.indexOf("async function refresh(") + 900);
  assert.match(body, /FocusTeacher\.poll\(token, sid\)/);
  assert.doesNotMatch(body, /rpc\("lesson_teacher_focus"/);
  assert.match(require("./course-fixture.cjs").read("js/focus.js"), /rpc\("lesson_teacher_focus", \{ p_token: token, p_id: sid \}\)/);
});
