/* 5-8 老師端：換頁時「留著補交」、「資料」分頁的補交中清單與補課區塊、CSV 標補交。
   開關（js/makeup.js 的 MAKEUP）預設都是關的，關著時畫面、狀態、送出的請求都要和原本一模一樣。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { classroom, openTeacher, deferred, read } = require("./helpers/env.cjs");

const DAY = 86400000;
/* 第 1 節停在 1-6（投票，個人）；第 2 節的 2-8 是教材標 linger 的頁。on＝要打開的開關 */
async function open({ on = [], room, before, ...o } = {}) {
  room = room || classroom({ lesson: 1, page: "1-6", pageState: { open: true }, seats: 6, ...o });
  const t = await openTeacher({ room, before });
  for (const k of on) t.run(`MAKEUP.${k} = true`);
  t.run("render(true)");
  const pages = () => room.session.state.pages;
  const tab = v => t.click(`[data-act="tab"][data-v="${v}"]`);
  const acts = (sel = "#app") => t.$$(sel + " [data-act]").map(b => b.dataset.act);
  const updates = () => t.rpc.of("lesson_teacher_update").filter(a => a.p_state); // 改課堂狀態的；一開課補代表的那次不算
  return { room, t, pages, tab, acts, updates };
}
const next = t => t.click('.nb-dock .nb-side[aria-label^="下一頁"]'); // 作答中時，旁邊那顆「下一頁」
const settle = t => t.tick(700); // 底部固定列按完要隔一下才收下一次
const csv = t => JSON.parse(t.run('JSON.stringify(csvRows("", T))'));
const issue = a => ({ ok: true, list: a.p_seats.map(seat => ({ seat, key: "鑰匙" + seat, code: "CODE" + seat })) });

/* ---------- 開關關著 ---------- */
test("開關關：換頁面板只有原本兩顆，文字和現在一樣", async () => {
  const { t } = await open();
  await next(t);
  assert.equal(t.html(".nb-sheet .nb-body").replace(/[ \n]+/g, " "), '<p>請先結束本頁投票。6 人未投票，已收到的內容會保留，結果不會自動公布。</p> <p>將前往 1-7　' + t.run('esc(L().pages.find(p => p.id === "1-7").title)') + '</p><button class="btn" data-act="endgo" data-v="1-7">收票並換頁</button> <button class="btn primary" data-act="dismiss">留在本頁</button>');
});

test("開關關：收票換頁、重新開放、公布，寫進狀態的內容沒有任何新欄位", async () => {
  const { t, room, pages, updates } = await open();
  await next(t);
  await t.click('[data-act="endgo"]');
  assert.deepEqual(room.session.state, { focus: { off: true }, page: "1-7", pages: { "1-6": { open: false, ended: true } } });
  assert.equal(updates().length, 1, "收票和換頁是同一次寫入");
  await settle(t);
  await t.run("act.go('1-6')");
  await t.run("act.publish('1-6')");
  assert.deepEqual(pages()["1-6"], { open: false, ended: true, published: true });
  await t.run("act.reopen('1-6')");
  assert.deepEqual(Object.keys(pages()["1-6"]).sort(), ["ended", "open", "openedAt", "published"]);
});

test("開關關：2-8 離開時照舊不收卷，也不記補交", async () => {
  const { t, pages } = await open({ lesson: 2, page: "2-8" });
  await t.click(".nb-linger");
  assert.deepEqual(pages(), { "2-8": { open: true } });
});

test("開關關：資料分頁沒有補交中、補課區塊，也不多送請求；有人留著補交也一樣", async () => {
  const { t, tab } = await open({ lesson: 2, page: "2-13", state: { pages: { "2-8": { open: true } } } });
  t.rpc.clear();
  await tab("data");
  assert.doesNotMatch(t.text(), /補交|補課|回看/);
  assert.equal(t.$$('[data-act^="mk"], [data-act="lateend"], [data-bind="mkall"]').length, 0);
  assert.deepEqual(t.rpc.names(), ["lesson_teacher_sessions"], "只有學習紀錄原本就會送的那一個");
});

test("開關關：CSV 的狀態欄只有「已送出」和「草稿」", async () => {
  const { t, room } = await open();
  room.answer("p1", "1-6", { choice: "甲" });
  room.answer("p2", "1-6", { choice: "乙" }, { sent: false });
  await t.run("refresh()");
  assert.deepEqual(csv(t).slice(1).map(r => r[3]), ["已送出", "草稿"]);
});

test("備課試上和正式網站的示範模式都不會露出新按鈕", async () => {
  const { t, tab } = await open();
  t.window.DEMO = true; // 網址是 class.test，不是本機
  await next(t);
  assert.equal(t.$('[data-act="golate"]'), null);
  await t.click(".nb-sheet .btn.primary");
  await tab("data");
  assert.equal(t.$('[data-act="mkopen"]'), null);
});

/* 換頁的共同動作（goState，不受開關保護）：從 act.go 抽出來的時候，原本做的事一樣都不能少 */
test("換頁：離開登入頁開始計時、進 2-2 指定第一輪操作者、投影回到自動翻頁、收掉臨時畫板", async () => {
  const a = await open({ page: "1-0", pageState: {} });
  await a.t.run("act.go('1-1')");
  const start = a.room.session.state.classStart;
  assert.equal(start, a.t.now());
  await a.t.tick(5000); await a.t.run("act.go('1-0')"); await a.t.run("act.go('1-1')");
  assert.equal(a.room.session.state.classStart, start, "只記第一次");

  const b = await open({ lesson: 2, page: "2-1", pageState: {} });
  await b.t.run("act.go('2-2')");
  assert.deepEqual(Object.keys(b.pages()["2-2"].ops[1]), ["1", "2"]);

  const c = await open({ pageState: {}, state: { pages: { "1-7": { pager: { hold: true, move: 2 } } } } });
  await c.t.run("act.go('1-7')");
  assert.ok(!("pager" in c.pages()["1-7"]));

  const d = await open({ pageState: {}, state: { sketch: "sk-1", pages: { "sk-1": { open: true, title: "畫" } } } });
  await d.t.run("act.go('1-7')");
  assert.equal(d.room.session.state.sketch, null);
  assert.equal(d.pages()["sk-1"].open, false);
});

/* ---------- 留著補交 ---------- */
test("留著補交：面板多一顆、收票仍在最前面；底部固定列不變", async () => {
  const off = await open(), { t, acts } = await open({ on: ["late", "pass"] });
  assert.equal(t.html(".nb-dock"), off.t.html(".nb-dock"));
  await next(t);
  assert.deepEqual(acts(".nb-sheet .nb-body"), ["endgo", "golate", "dismiss"]);
  assert.equal(t.text('[data-act="golate"]'), "留著讓沒交的人補交，換到下一頁");
  assert.match(t.text(".nb-sheet"), /本頁還在投票。6 人未投票/);
  assert.doesNotMatch(t.text(".nb-sheet"), /請先結束/);
});

test("從課程目錄跳到別頁：按鈕寫清楚換到哪一頁", async () => {
  const { t } = await open({ on: ["late"] });
  await t.click(".nb-menu");
  await t.click('.nb-sheet .plist [data-v="1-2"]');
  assert.equal(t.text('[data-act="golate"]'), "留著讓沒交的人補交，換到 1-2");
  await t.click('[data-act="golate"]');
  assert.equal(t.run("st().page"), "1-2");
});

test("留著補交：同一次寫入就換頁，舊頁還開著並記下時間；之後送出的才標補交", async () => {
  const { t, room, pages, updates } = await open({ on: ["late"] });
  room.answer("p1", "1-6", { choice: "甲" });
  await t.tick(1000);
  await next(t);
  await t.click('[data-act="golate"]');
  assert.equal(updates().length, 1);
  assert.equal(room.session.state.page, "1-7");
  assert.deepEqual(pages(), { "1-6": { open: true, late: true, lateAt: t.now() } });
  await t.tick(1000);
  room.answer("p2", "1-6", { choice: "乙" });
  room.answer("p3", "1-6", { choice: "乙" }, { sent: false });
  await t.run("refresh()");
  assert.deepEqual(csv(t).slice(1).map(r => [r[2], r[3]]), [["1 號", "已送出"], ["2 號", "已送出（補交）"], ["3 號", "草稿"]]);
});

test("版號衝突：重抓之後再寫一次，結果只換一次頁、別台寫的內容還在", async () => {
  const { t, room, pages, updates } = await open({ on: ["late"] });
  await next(t);
  room.patch(s => { s.products = { 1: "檯燈" }; });
  const { rev } = room.session;
  await t.click('[data-act="golate"]');
  assert.equal(updates().length, 2, "第一次被擋、第二次成功");
  assert.equal(room.session.rev, rev + 1);
  assert.equal(pages()["1-6"].late, true);
  assert.deepEqual(room.session.state.products, { 1: "檯燈" });
});

test("面板開著時別台控制台已經收票：「留著補交」不動作", async () => {
  // 面板還沒重畫（畫面是舊的）
  const a = await open({ on: ["late"] });
  await next(a.t);
  a.t.run('T.session.state.pages["1-6"] = { open: false, ended: true }');
  await a.t.click('[data-act="golate"]');
  assert.equal(a.updates().length, 0);
  assert.equal(a.t.run("st().page"), "1-6");
  // 這台還不知道，寫的時候才發現
  const b = await open({ on: ["late"] });
  await next(b.t);
  b.room.patch(s => { s.pages["1-6"] = { open: false, ended: true }; });
  await b.t.click('[data-act="golate"]');
  assert.deepEqual(b.pages(), { "1-6": { open: false, ended: true } });
  assert.equal(b.room.session.state.page, "1-6");
});

test("要老師主持的頁、臨時畫板沒有「留著補交」", async () => {
  const { t, acts } = await open({ on: ["late"], page: "1-5" }); // 排序搶答
  await next(t);
  assert.deepEqual(acts(".nb-sheet .nb-body"), ["endgo", "dismiss"]);
  assert.match(t.text(".nb-sheet"), /請先結束本頁作答/);
});

test("2-8：從「保留補交並前往下一頁」和底部下一頁離開都記時間；翻回去再離開，時間不變", async () => {
  for (const leave of [t => t.click(".nb-linger"), next]) {
    const { t, room, pages } = await open({ on: ["late"], lesson: 2, page: "2-8" });
    await leave(t);
    const at = t.now();
    assert.notEqual(room.session.state.page, "2-8");
    assert.deepEqual(pages(), { "2-8": { open: true, late: true, lateAt: at } });
    await t.tick(60000);
    await t.click('.nb-dock .nb-side[aria-label^="上一頁"]');
    assert.deepEqual(pages()["2-8"], { open: true, lateAt: at }, "翻回去：不算補交中");
    await settle(t);
    await leave(t);
    assert.deepEqual(pages()["2-8"], { open: true, lateAt: at, late: true });
  }
});

test("2-8 已經結束作答才離開：不記補交", async () => {
  const { t, pages } = await open({ on: ["late"], lesson: 2, page: "2-8", pageState: { open: false, ended: true } });
  await t.run("act.go('2-9a')");
  assert.deepEqual(pages()["2-8"], { open: false, ended: true });
});

/* ---------- 補交中清單 ---------- */
const LATE = at => ({ open: true, late: true, lateAt: at });
async function lateRoom() {
  const now = Date.UTC(2026, 0, 5, 2, 0, 0);
  const c = await open({ on: ["late"], lesson: 1, page: "1-9", pageState: { open: true }, state: { pages: { "1-6": LATE(now), "1-8": LATE(now) } } });
  c.room.answer("p1", "1-6", { choice: "甲" });
  c.room.answer("g1", "1-8", { a: 1 });
  await c.t.run("refresh()");
  await c.tab("data");
  return c;
}
const endBtn = (t, id) => t.$(`[data-act="lateend"][data-id="${id}"]`);

test("補交中：一頁一列寫還差幾人或幾組，照課程順序；正在上的那一頁不列", async () => {
  const { t } = await lateRoom();
  const box = t.$$(".t-sec").find(el => el.querySelector("h3")?.textContent === "補交中");
  assert.deepEqual(box.querySelectorAll(".it").map(el => el.textContent.replace(/\s+/g, " ").trim().replace(/^(\S+).*(還有.*)$/, "$1 $2")), ["1-6 還有 5 人沒交收件", "1-8 還有 1 組沒交收件"]);
  const html = t.html();
  assert.ok(html.indexOf("<h3>補交中</h3>") < html.indexOf("<h3>各頁作答一覽</h3>"));
});

test("2-8 要交給 AI 操作員才算交了；全部交了就這樣寫", async () => {
  const { t, room, tab } = await open({ on: ["late"], lesson: 2, page: "2-13", seats: 3, state: { pages: { "2-8": LATE(1) } } });
  room.answer("g1", "2-8", { ai: { handed: false } });
  await t.run("refresh()"); await tab("data");
  assert.match(t.text(), /2-8.*還有 1 組沒交/);
  room.answer("g1", "2-8", { ai: { handed: true } });
  await t.run("refresh()");
  assert.match(t.text(), /2-8.*全部都交了/);
});

test("收件要按兩下，兩頁的確認互不影響；只收那一頁，老師停在原本的頁", async () => {
  const { t, room, pages, updates } = await lateRoom();
  await t.click(endBtn(t, "1-6"));
  assert.equal(endBtn(t, "1-6").textContent, "再按一次確定收件");
  assert.equal(endBtn(t, "1-8").textContent, "收件");
  await t.click(endBtn(t, "1-8")); // 改按另一頁：只算那一頁的第一下
  assert.equal(updates().length, 0);
  t.run("render(true)");
  assert.equal(endBtn(t, "1-6").textContent, "收件");
  await t.click(endBtn(t, "1-8"));
  assert.equal(pages()["1-8"].open, false);
  assert.equal(pages()["1-6"].open, true);
  assert.equal(room.session.state.page, "1-9");
  assert.equal(endBtn(t, "1-8"), null, "收完就不在清單裡");
});

test("收件之後公布，lateAt 還在，CSV 仍標補交；重新開放才清掉", async () => {
  const { t, room, pages } = await lateRoom();
  await t.tick(5000);
  room.answer("p2", "1-6", { choice: "乙" });
  await t.run("refresh()");
  await t.click(endBtn(t, "1-6")); await t.click(endBtn(t, "1-6"));
  const { lateAt } = pages()["1-6"];
  assert.deepEqual(pages()["1-6"], { open: false, ended: true, lateAt });
  await t.run("act.go('1-6')"); await t.run("act.publish('1-6')");
  assert.equal(pages()["1-6"].published, true);
  assert.equal(pages()["1-6"].lateAt, lateAt);
  assert.deepEqual(csv(t).filter(r => r[0] === "1-6").map(r => r[3]), ["已送出", "已送出（補交）"]);
  await t.run("act.reopen('1-6')");
  assert.ok(!("late" in pages()["1-6"]) && !("lateAt" in pages()["1-6"]));
});

test("別台控制台已經翻回那一頁：清單上的舊按鈕不會收掉正在作答的頁", async () => {
  const { t, pages } = await lateRoom();
  const btn = endBtn(t, "1-6");
  t.run('T.session.state.page = "1-6"');
  await t.click(btn); await t.act("lateend", null, { data: { id: "1-6" } });
  assert.equal(pages()["1-6"].open, true);
});

/* ---------- 補課與課後回看 ---------- */
// 3、6 號缺席：不在 groups，原本的組別在 baseGroups
const absentRoom = o => classroom({ lesson: 1, page: "1-6", pageState: {}, groups: { 1: 1, 2: 1, 4: 2, 5: 2 }, seats: 4,
  state: { roster: [1, 2, 3, 4, 5, 6], absent: [3, 6], baseGroups: { 1: 1, 2: 1, 3: 1, 4: 2, 5: 2, 6: 2 } }, ...o });
async function passRoom({ reply = issue, active = false, ...o } = {}) {
  const room = absentRoom(o); room.session.active = active;
  const c = await open({ on: ["pass"], room, before(e) { e.rpc.on("lesson_teacher_pass_issue", reply); } });
  await c.tab("data");
  c.t.rpc.clear();
  return c;
}
const makeup = c => c.room.session.state.makeup;

test("換頁記下第一次教到的時間，再翻回來不變；開關關著不記", async () => {
  const { t, pages } = await open({ on: ["pass"], page: "1-0", pageState: {} });
  await t.run("act.go('1-1')");
  const at = t.now();
  await t.tick(5000);
  await t.run("act.go('1-2')"); await t.run("act.go('1-1')");
  assert.deepEqual(pages(), { "1-0": {}, "1-1": { at }, "1-2": { at: at + 5000 } });
});

test("開放：先替整份名單（含缺席）拿連結，成功才寫狀態；已結束的課堂也可以", async () => {
  const c = await passRoom(), { t } = c;
  assert.match(t.text(), /缺席：3 號、6 號/);
  await t.click('[data-act="mkopen"]');
  assert.deepEqual(t.rpc.names().slice(0, 2), ["lesson_teacher_pass_issue", "lesson_teacher_update"]);
  assert.deepEqual(t.rpc.last("lesson_teacher_pass_issue"), { p_token: "teacher-token", p_id: "session-test", p_seats: [1, 2, 3, 4, 5, 6] });
  assert.deepEqual(makeup(c), { at: t.now(), until: t.now() + 7 * DAY, pages: JSON.parse(t.run("JSON.stringify(makeupPages(L()))")), review: true });
  assert.ok(makeup(c).pages.includes("1-6"));
});

test("開放失敗：說清楚原因，不寫狀態，還能再按", async () => {
  for (const [error, say] of [["SERVER", /可能是資料庫還沒裝好/], ["NETWORK", /網路連不上/], ["NO_SESSION", /NO_SESSION/]]) {
    const c = await passRoom({ reply: { ok: false, error } });
    await c.t.click('[data-act="mkopen"]');
    assert.match(c.t.text('[role="alert"]'), say);
    assert.equal(c.updates().length, 0, error);
    assert.equal(makeup(c), undefined);
    assert.equal(c.t.$('[data-act="mkopen"]').disabled, false);
  }
});

test("拿連結的時候按鈕停用；換到別堂課才回來就不寫", async () => {
  const wait = deferred(), c = await passRoom({ reply: () => wait.promise });
  const click = c.t.click('[data-act="mkopen"]');
  await c.t.flush();
  assert.equal(c.t.text('[data-act="mkopen"]'), "準備中…");
  assert.equal(c.t.$('[data-act="mkopen"]').disabled, true);
  c.t.run('T.sid = "other"');
  wait.resolve(issue({ p_seats: [1] }));
  await click;
  assert.equal(c.updates().length, 0);
});

test("名單超過 60 人分批拿", async () => {
  const groups = Object.fromEntries(Array.from({ length: 70 }, (_, i) => [i + 1, 1 + i % 10]));
  const c = await passRoom({ groups, seats: 70, state: {} });
  await c.t.click('[data-act="mkopen"]');
  assert.deepEqual(c.t.rpc.of("lesson_teacher_pass_issue").map(a => a.p_seats.length), [60, 10]);
  assert.equal(makeup(c).review, true);
});

test("開放之後：缺席的排在前面，寫組別、交了幾頁、任務碼和自己的連結；其他人收起來，點開才產生", async () => {
  const c = await passRoom(), { t, room } = c;
  await t.click('[data-act="mkopen"]');
  room.answer("p3", "1-6", { choice: "甲" });
  room.answer("p3", "1-9", { a: ["還沒寫完"] }, { sent: false });
  await t.run("refresh()");
  const n = makeup(c).pages.length, rows = () => t.$$(".t-sec .it").filter(el => /任務碼/.test(el.textContent));
  assert.deepEqual(rows().map(el => el.textContent.replace(/\s+/g, " ").trim().replace(/打開連結$/, "")), [`3 號　第 1 組已交 1 / ${n} 頁任務碼 CODE3`, `6 號　第 2 組已交 0 / ${n} 頁任務碼 CODE6`].map(x => x.replace(/　/g, " ")));
  assert.equal(rows()[0].querySelector("a").getAttribute("href"), "https://class.test/index.html#p=" + encodeURIComponent("鑰匙3"));
  assert.match(t.text("#d-mk-rest > summary"), /其他 4 位學生/);
  await t.click("#d-mk-rest > summary");
  assert.equal(rows().length, 6);
  assert.ok(csv(t).some(r => r[2] === "3 號" && r[3] === "已送出"), "和開放同一刻不算補交");
});

test("重新整理之後連結自動再拿一次；拿不到就停下來讓老師再按，不會一直重試", async () => {
  const at = Date.UTC(2026, 0, 5, 2, 0, 0), state = { roster: [1, 2, 3], absent: [3], baseGroups: { 3: 1 }, makeup: { at, until: at + DAY, pages: ["1-6"], review: true } };
  const room = absentRoom({ groups: { 1: 1, 2: 1 }, state });
  let ok = false;
  const { t, tab } = await open({ on: ["pass"], room, before(e) { e.rpc.on("lesson_teacher_pass_issue", a => ok ? issue(a) : { ok: false, error: "SERVER" }); } });
  await tab("data");
  await t.tick(10000);
  assert.equal(t.rpc.of("lesson_teacher_pass_issue").length, 1);
  assert.match(t.text('[role="alert"]'), /現在不能用/);
  ok = true;
  await t.click('[data-act="mkkeys"]');
  assert.match(t.text(), /任務碼 CODE3/);
  await t.tick(10000);
  assert.equal(t.rpc.of("lesson_teacher_pass_issue").length, 2);
});

test("每個人的 QR code 真的畫得出來，不是只有文字連結", async () => {
  const room = absentRoom(), t = await openTeacher({ room, scripts: { all: true, skip: ["js/sw-register.js"] }, before(e) { e.rpc.on("lesson_teacher_pass_issue", issue); } });
  t.run("MAKEUP.pass = true; render(true)");
  await t.click('[data-act="tab"][data-v="data"]'); await t.click('[data-act="mkopen"]'); await t.click("#d-mk-rest > summary");
  const boxes = t.$$(".mk-qr");
  assert.equal(boxes.length, 6);
  for (const el of boxes) assert.ok(el.querySelector("svg path"), el.innerHTML.slice(0, 80));
  assert.equal(new Set(boxes.map(el => el.innerHTML)).size, 6, "每個人的都不一樣");
});

test("開放之後名單多了一個人：連結自動重拿，看得到新的座號", async () => {
  const c = await passRoom(), { t, room } = c, n = () => t.rpc.of("lesson_teacher_pass_issue").length;
  await t.click('[data-act="mkopen"]'); assert.equal(n(), 1);
  room.patch(s => { s.roster = [1, 2, 3, 4, 5, 6, 7]; s.absent = [3, 6, 7]; });
  await t.run("refresh()"); await t.tick(3000);
  assert.equal(n(), 2); assert.match(t.text(), /任務碼 CODE7/);
});

test("別台控制台剛把整堂課重來：這台還看得到舊按鈕，按了也不會憑空開放補課", async () => {
  for (const act of ["mkday", "mkend", "mkoff"]) {
    const c = await passRoom(); await c.t.click('[data-act="mkopen"]');
    c.room.patch(s => { delete s.makeup; });
    await c.t.click(`[data-act="${act}"]`);
    assert.equal(makeup(c), undefined, act);
  }
});

test("延長、現在截止、整節都給看、全部關閉再開放：第一次開放的時間一直留著", async () => {
  const c = await passRoom(), { t } = c;
  await t.click('[data-act="mkopen"]');
  const { at, until, pages } = makeup(c);
  await t.click('[data-act="mkday"]');
  assert.equal(makeup(c).until, until + DAY);
  await t.tick(60000);
  await t.click('[data-act="mkend"]');
  assert.equal(makeup(c).until, t.now());
  assert.match(t.text(), /補寫已經截止，學生只能看/);
  assert.equal(t.$('[data-act="mkend"]'), null);
  c.room.patch(s => { s.makeup.until = t.now() - 3 * DAY; }); await t.run("refresh()"); // 截止好幾天之後才再開放
  await t.click('[data-act="mkday"]');
  assert.equal(makeup(c).until, t.now() + DAY, "截止後再開放：從現在算一天");
  await t.check('[data-bind="mkall"]');
  assert.equal(makeup(c).all, true);
  await t.click('[data-act="mkoff"]');
  assert.equal(makeup(c).review, false);
  assert.doesNotMatch(t.text(), /任務碼/);
  await t.click('[data-act="mkopen"]');
  assert.deepEqual(makeup(c), { at, until: t.now() + 7 * DAY, pages, review: true, all: true });
  await t.check('[data-bind="mkall"]', false);
  assert.ok(!("all" in makeup(c)));
});

test("還在上課時提醒快下課再開放；課堂結束就不提醒", async () => {
  assert.match((await passRoom({ active: true })).t.text(), /建議快下課時再開放/);
  assert.doesNotMatch((await passRoom()).t.text(), /建議快下課時再開放/);
});

test("重設這一頁：教過的時間留著，補交的紀錄清掉；整堂課重來就不留補課設定", async () => {
  const c = await open({ on: ["late", "pass"], pageState: { open: true, at: 5, lateAt: 9 }, state: { makeup: { at: 1, until: 2, pages: [], review: true } } });
  const states = [];
  c.t.run("URL.createObjectURL = () => 'blob:x'; URL.revokeObjectURL = () => {};");
  c.t.rpc.on("lesson_teacher_pass_issue", issue).on("lesson_teacher_reset", a => { states.push(a.p_state); return { ok: true }; });
  await c.t.act("resetpage"); await c.t.act("resetpage");
  assert.deepEqual(states[0].pages["1-6"], { resetAt: c.t.now(), at: 5 });
  assert.equal(states[0].makeup.at, 1);
  await c.tab("login");
  await c.t.click('[data-act="resetall"]'); await c.t.click('[data-act="resetall"]');
  assert.ok(!("makeup" in states[1]));
  assert.deepEqual(states[1].pages, {});
});

test("補課的樣式只加自己的名字，不寫死字體", () => {
  const css = read("css/teacher-notebook.css"), mine = css.slice(css.indexOf("補課與課後回看"));
  assert.ok(mine.length > 10);
  assert.doesNotMatch(mine, /font-family|font:/);
});
