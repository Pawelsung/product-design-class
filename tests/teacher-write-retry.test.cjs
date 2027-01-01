/* 老師控制台的兩件事（js/teacher.js）：
   一、按鈕的寫入（patchState → lesson_teacher_update）遇到連線中斷或逾時（NETWORK）：不知道有沒有送到。
       做法：把「一模一樣的那一筆」（同一個版號、同一份內容）立刻再送一次，不重新套用動作。
       伺服器只收版號對得上的寫入，前一筆若已經送到（或晚一點才到），重送的那一筆會被擋下來（CONFLICT），不會做兩次。
         重送成功 → 照一般成功處理；
         重送不成功 → 最多重抓兩次課堂狀態：內容已經是要寫的那一份 → 當成成功；
                      拿到新版號而內容不是要寫的 → 停止；最後提示（重送是 CONFLICT：「課堂狀態已更新，請確認後再操作」，
                      其他：「沒有成功，請再按一次（錯誤）」）。這條路不會再套用一次動作。
       第一次就 CONFLICT 的流程不變（重抓、確認頁與階段沒變後重新套用再送）。
       寫入只等 7 秒（WRITE_MS），一般查詢仍等 12 秒。
   二、下拉選單：游標停在上面時，只有最近 8 秒內有操作才暫停重畫；選完（change）立刻恢復。
       文字輸入框、textarea、改提詞／便條時的保護不變。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { classroom, openTeacher, createEnv, deferred, NETWORK } = require("./helpers/env.cjs");

const plain = v => JSON.parse(JSON.stringify(v));
/* 假的課堂伺服器（classroom）本來就照版號收寫入：p_rev 不等於目前版號回 CONFLICT、不存；對得上才存下 p_state、版號加一。
   這裡再包一層：記下伺服器「處理過」的每一筆和它的結果（room.served），
   測試才能直接數「伺服器上生效了幾次」，不是只看平板送了幾次。 */
function serve(room) {
  const real = room.handlers.lesson_teacher_update;
  room.served = [];
  room.handlers.lesson_teacher_update = a => {
    const args = plain(a), reply = real(plain(a));
    if (reply.ok && a.p_seats) room.session.seats = a.p_seats;
    room.served.push({ args, reply });
    return reply;
  };
  return room;
}
// 伺服器上真的生效的寫入（帶課堂狀態的）／被版號擋掉的寫入
const applied = room => room.served.filter(x => x.reply.ok && x.args.p_state);
const blocked = room => room.served.filter(x => x.reply.error === "CONFLICT");

/* 第 1 節：1-3 是逐列揭曉的講解頁（六列），1-7 是小組作答頁（有「送出代表」下拉選單）。 */
async function open({ page = "1-3", pageState = {}, ...more } = {}) {
  const room = classroom({ lesson: 1, page, pageState, seats: 6, ...more });
  const t = await openTeacher({ room });
  serve(room);
  // 打開控制台時可能會自動補一次代表（不帶 p_state），之後的版號才是這個測試的起點
  return { room, t, rev0: room.session.rev };
}
// 老師按鈕送出的寫入（帶課堂狀態的那種）
const writes = t => t.rpc.of("lesson_teacher_update").filter(a => a.p_state);
const polls = t => t.rpc.of("lesson_teacher_poll").length;
/* 第一筆寫入在路上的幾種遭遇（給 t.rpc.once 用）：
   lost(room)：伺服器收到並存好了，但回覆在路上不見（平板看到的是 NETWORK）
   NETWORK：根本沒送到
   held(box)：平板等到逾時（NETWORK），那一筆還在路上，之後由測試決定什麼時候才到伺服器（room.handlers…(box[0])） */
const lost = room => a => { room.handlers.lesson_teacher_update(a); return NETWORK; };
const held = box => a => { box.push(a); return NETWORK; };
const CONFIRM = "課堂狀態已更新，請確認後再操作", AGAIN = "沒有成功，請再按一次（NETWORK）";
const failed = t => t.toasts().filter(m => /沒有成功|請確認/.test(m));
function idle(t) {
  assert.equal(t.run("T.busy"), false, "寫入結束後 T.busy 要放開");
  assert.equal(t.document.body.classList.contains("busy"), false, "寫入結束後 body 的 busy 要拿掉");
}
const busy = t => [t.run("T.busy"), t.document.body.classList.contains("busy")];
const timerSheet = t => t.click('[data-act="sheet"][data-v="timer"]');
const add30 = t => t.click({ text: "加 30 秒" });
const mainBtn = t => t.$(".nb-go .nb-action");
// 按下去但不等它做完（要在中途動手腳的測試用）
const press = async (t, el) => { t.document._click(el); await t.flush(); };

/* 四顆真的按鈕。effect：這個動作在伺服器的課堂狀態上留下的結果；once：只做一次時應該是多少（做兩次會不一樣，換頁除外）。
   shown：控制台畫面跟上了。 */
const BUTTONS = [
  { name: "加 30 秒", prepare: timerSheet, el: t => t.button("加 30 秒"), effect: s => s.timer && s.timer.total, once: 30,
    shown: t => assert.equal(t.text(".nb-timer [data-timer]"), "00:30") },
  { name: "逐步揭曉的下一步", el: mainBtn, effect: s => (s.pages["1-3"] || {}).step, once: 1,
    shown: t => assert.match(t.text(), /已揭曉 1 \/ 6/) },
  { name: "投影往後翻", opts: { pageState: { paged: true } }, el: t => t.$('[data-act="pager"][data-v="1"]'), effect: s => (s.pages["1-3"] || {}).pager, once: { hold: true, move: 1 },
    shown: t => assert.equal(t.run('PS("1-3").pager.move'), 1) },
  { name: "換頁", el: t => t.$('.nb-go [data-act="go"][data-v="1-4"]'), effect: s => s.page, once: "1-4",
    shown: t => assert.equal(t.run("curP().id"), "1-4") }
];
async function ready(b) {
  const c = await open(b.opts);
  if (b.prepare) await b.prepare(c.t);
  return c;
}
/* 「送了兩筆一模一樣的，伺服器上只生效一次，控制台當成成功」 */
function onceOnly({ room, t, rev0 }, b, note) {
  const w = writes(t);
  assert.equal(w.length, 2, note + "：第一筆加重送，共兩筆");
  assert.deepEqual(w[1], w[0], note + "：重送的是一模一樣的那一筆（同一個版號、同一份內容），不是重新算的");
  assert.equal(w[0].p_rev, rev0, note);
  assert.equal(applied(room).length, 1, note + "：伺服器上只生效一次");
  assert.equal(room.session.rev, rev0 + 1, note + "：版號只加一");
  assert.deepEqual(plain(b.effect(room.session.state)), b.once, note + "：動作只做了一次");
  assert.deepEqual(failed(t), [], note + "：不出錯誤提示");
  assert.equal(t.run("T.session.rev"), rev0 + 1, note + "：控制台手上的版號跟上了");
  assert.deepEqual(plain(b.effect(t.run("T.session.state"))), b.once, note + "：控制台手上的內容跟上了");
  b.shown(t);
  idle(t);
}

test("假的課堂伺服器照版號收寫入：版號不對回 CONFLICT、什麼都不存；對得上才存、版號加一", async () => {
  const { room, rev0 } = await open();
  const base = { p_token: room.token, p_id: room.session.id };
  const a = { ...base, p_rev: rev0, p_state: { page: "1-3", pages: {}, mark: "a" } };
  assert.deepEqual(room.handlers.lesson_teacher_update(a), { ok: true, rev: rev0 + 1 });
  assert.deepEqual(room.handlers.lesson_teacher_update(a), { ok: false, error: "CONFLICT" }, "同一筆再來一次：版號已經不是那個了");
  assert.deepEqual(room.handlers.lesson_teacher_update({ ...base, p_rev: rev0 + 5, p_state: { page: "1-4", pages: {} } }), { ok: false, error: "CONFLICT" });
  assert.equal(room.session.state.mark, "a");
  assert.equal(room.session.rev, rev0 + 1);
  assert.equal(applied(room).length, 1);
  assert.equal(blocked(room).length, 2);
});

/* ---------- 時序 1：第一筆送到了，只是回覆遺失 → 重送被版號擋下 → 重抓看到內容已經是要寫的 ---------- */
test("加 30 秒：第一筆送到但回覆遺失，重送被伺服器擋下，重抓後當成成功；只加 30 秒（不是 60）、不出錯誤提示", async () => {
  const b = BUTTONS[0], c = await ready(b), { room, t, rev0 } = c;
  t.rpc.once("lesson_teacher_update", lost(room));
  const p0 = polls(t);
  await add30(t);
  onceOnly(c, b, "加 30 秒");
  assert.equal(blocked(room).length, 1, "重送的那一筆被版號擋下");
  assert.equal(polls(t), p0 + 1, "重抓一次就看到了，不多抓");
  assert.equal(room.session.state.timer.total, 30);
  assert.equal(room.session.state.timer.end, t.now() + 30000);
  assert.equal(t.$('[data-act="extend"]'), null, "和平常成功一樣收起倒數面板");
  // 之後再按一次，是在 30 秒上再加 30 秒，而且直接用新版號送（不用先撞一次版本衝突）
  await t.tick(600);
  await timerSheet(t);
  await add30(t);
  assert.equal(room.session.state.timer.total, 60);
  assert.deepEqual(writes(t).map(a => a.p_rev), [rev0, rev0, rev0 + 1]);
  assert.equal(applied(room).length, 2);
});

test("逐步揭曉的「下一步」：第一筆送到但回覆遺失，只揭曉一列；再按一下才是第二列", async () => {
  const b = BUTTONS[1], c = await ready(b), { room, t, rev0 } = c;
  assert.equal(mainBtn(t).textContent.trim(), "揭曉下一列");
  t.rpc.once("lesson_teacher_update", lost(room));
  await t.click(mainBtn(t));
  onceOnly(c, b, "下一步");
  await t.tick(1000);
  await t.click(mainBtn(t));
  assert.equal(room.session.state.pages["1-3"].step, 2);
  assert.equal(room.session.rev, rev0 + 2);
  assert.equal(applied(room).length, 2);
});

test("投影「往後翻」：第一筆送到但回覆遺失，只翻一頁（累計次數是 1 不是 2）", async () => {
  const b = BUTTONS[2], c = await ready(b);
  c.t.rpc.once("lesson_teacher_update", lost(c.room));
  await c.t.click(b.el(c.t));
  onceOnly(c, b, "往後翻");
});

test("換頁：第一筆送到但回覆遺失，控制台跟著到下一頁，伺服器只寫一次、不出錯誤提示", async () => {
  const b = BUTTONS[3], c = await ready(b);
  c.t.rpc.once("lesson_teacher_update", lost(c.room));
  await c.t.click(b.el(c.t));
  onceOnly(c, b, "換頁");
  assert.match(c.t.text(".nb-pageid, .t-wrap"), /1-4/);
});

/* ---------- 時序 2、3、4：四顆按鈕各跑一次 ---------- */
test("時序 2｜第一筆真的沒送到：重送成功，老師不用再按；四顆按鈕都只生效一次，之後再按直接用新版號", async () => {
  for (const b of BUTTONS) {
    const c = await ready(b), { room, t } = c;
    t.rpc.once("lesson_teacher_update", NETWORK);
    const p0 = polls(t);
    await t.click(b.el(t));
    onceOnly(c, b, b.name);
    assert.equal(blocked(room).length, 0, b.name + "：沒有哪一筆被擋");
    assert.equal(polls(t), p0, b.name + "：重送成功就不用重抓");
    assert.deepEqual(plain(room.session.state), writes(t)[0].p_state, b.name + "：伺服器存的就是送出的那一份");
  }
  // 成功後控制台手上的版號是新的：下一次寫入不會先撞版本衝突
  const c = await ready(BUTTONS[1]);
  c.t.rpc.once("lesson_teacher_update", NETWORK);
  await c.t.click(mainBtn(c.t));
  c.t.rpc.once("lesson_teacher_poll", NETWORK); // 這段時間的輪詢沒連上：版號只能是寫入成功時自己記下的
  await c.t.tick(1000);
  await c.t.click(mainBtn(c.t));
  assert.deepEqual(writes(c.t).map(a => a.p_rev), [c.rev0, c.rev0, c.rev0 + 1]);
  assert.equal(c.room.session.state.pages["1-3"].step, 2);
  assert.equal(blocked(c.room).length, 0);
});

test("時序 3｜第一筆逾時但晚到（重送之後才被伺服器處理）：重送先成功，晚到的那一筆被版號擋掉；四顆按鈕都只生效一次", async () => {
  for (const b of BUTTONS) {
    const c = await ready(b), { room, t, rev0 } = c, box = [];
    t.rpc.once("lesson_teacher_update", held(box));
    await t.click(b.el(t));
    onceOnly(c, b, b.name);
    const after = plain(room.session.state);
    // 晚到的那一筆現在才到
    assert.deepEqual(room.handlers.lesson_teacher_update(box[0]), { ok: false, error: "CONFLICT" }, b.name + "：晚到的被版號擋掉");
    assert.deepEqual(plain(room.session.state), after, b.name + "：課堂狀態沒有被晚到的那一筆動到");
    assert.equal(room.session.rev, rev0 + 1);
    assert.equal(applied(room).length, 1, b.name + "：還是只生效一次");
    await room.tick(1100);
    assert.equal(t.run("T.session.rev"), rev0 + 1, b.name + "（輪詢之後）");
    assert.deepEqual(plain(b.effect(t.run("T.session.state"))), b.once, b.name + "（輪詢之後）");
    assert.deepEqual(failed(t), [], b.name);
  }
});

test("時序 4｜第一筆逾時但晚到（搶在重送之前被伺服器處理）：重送被擋下，重抓後當成成功；四顆按鈕都只生效一次", async () => {
  for (const b of BUTTONS) {
    const c = await ready(b), { room, t } = c, box = [];
    t.rpc.once("lesson_teacher_update", held(box), a => { room.handlers.lesson_teacher_update(box[0]); return room.handlers.lesson_teacher_update(a); });
    const p0 = polls(t);
    await t.click(b.el(t));
    onceOnly(c, b, b.name);
    assert.equal(blocked(room).length, 1, b.name + "：重送的那一筆被擋");
    assert.equal(polls(t), p0 + 1, b.name);
  }
});

/* ---------- 時序 5：重送後的重抓被另一趟重抓蓋掉 ---------- */
test("時序 5｜重送被擋下後，重抓的那一趟被另一趟重抓（網路恢復、切回分頁）蓋掉：再抓一次，仍然只生效一次，最後狀態正確", async () => {
  for (const how of ["online", "切回分頁"]) {
    const b = BUTTONS[0], c = await ready(b), { room, t } = c;
    const r1 = deferred(), r2 = deferred();
    t.rpc.once("lesson_teacher_update", lost(room));
    t.rpc.once("lesson_teacher_poll",
      a => r1.promise.then(() => room.handlers.lesson_teacher_poll(a)),
      a => r2.promise.then(() => room.handlers.lesson_teacher_poll(a)));
    const p0 = polls(t);
    await press(t, b.el(t));         // 第一筆 NETWORK、重送被擋，第一趟重抓送出去了（還沒回來）
    assert.equal(writes(t).length, 2);
    assert.equal(polls(t), p0 + 1);
    if (how === "online") t.setOnline(true); else t.setHidden(false); // 另一趟重抓插進來（不等它，它要到 r2 才回來）
    await t.flush();
    assert.equal(polls(t), p0 + 2, how);
    assert.deepEqual(busy(t), [true, true], how);
    r1.resolve(); await t.flush();   // 第一趟回來：已經不是最新的一趟，被丟掉 → patchState 再抓一次（這一趟照常回來）
    assert.equal(polls(t), p0 + 3, how + "：第一趟被丟掉後再抓一次");
    onceOnly(c, b, how);
    assert.equal(t.$('[data-act="extend"]'), null, how + "：照成功處理，面板收起來");
    r2.resolve(); await t.flush(); await t.flush();
    onceOnly(c, b, how + "（插進來的那一趟也回來之後）");
    assert.equal(room.session.state.timer.total, 30, how + "：不是 60");
  }
});

/* 【已知時序，照目前的行為寫】重抓最多兩次；兩次都剛好被別的重抓蓋掉（例如先來網路恢復、再來切回分頁，各蓋掉一趟），
   patchState 手上還是舊的狀態，只好提示「課堂狀態已更新，請確認後再操作」。
   動作在伺服器上其實成功了一次（沒有做兩次），插進來的那一趟回來後畫面也是對的，只是多了一句提示、倒數面板沒自己收起來。 */
test("【已知時序】兩次重抓都被別的重抓蓋掉：動作只生效一次、畫面最後是對的，但會出「課堂狀態已更新，請確認後再操作」", async () => {
  const b = BUTTONS[0], { room, t, rev0 } = await ready(b);
  const d = [deferred(), deferred(), deferred(), deferred()];
  t.rpc.once("lesson_teacher_update", lost(room));
  t.rpc.once("lesson_teacher_poll", ...d.map(x => a => x.promise.then(() => room.handlers.lesson_teacher_poll(a))));
  await press(t, b.el(t));                       // 第 1 趟重抓（patchState）
  t.setOnline(true); await t.flush();            // 第 2 趟（網路恢復）蓋掉第 1 趟
  d[0].resolve(); await t.flush();               // 第 1 趟被丟掉 → 第 3 趟重抓（patchState）
  t.setHidden(false); await t.flush();           // 第 4 趟（切回分頁）蓋掉第 3 趟
  d[2].resolve(); await t.flush();               // 第 3 趟也被丟掉 → 不再抓
  assert.deepEqual(failed(t), [CONFIRM], "目前的行為：其實成功了，卻請老師確認");
  idle(t);
  assert.equal(writes(t).length, 2, "沒有再套用、再送");
  assert.equal(applied(room).length, 1);
  assert.equal(room.session.state.timer.total, 30);
  d[1].resolve(); d[3].resolve(); await t.flush(); await t.flush();
  assert.equal(t.run("T.session.rev"), rev0 + 1);
  assert.equal(t.text(".nb-timer [data-timer]"), "00:30", "畫面最後是對的");
  assert.equal(applied(room).length, 1);
});

/* ---------- 時序 6：重送被擋下，重抓發現是別台改的 ---------- */
test("時序 6｜第一筆沒送到、同時別台改了課堂：重送被擋下，重抓發現內容不是要寫的 → 提示「課堂狀態已更新，請確認後再操作」，沒有再套用動作", async () => {
  const { room, t, rev0 } = await ready(BUTTONS[0]);
  // 這一筆沒送到；同一時間另一台設了 45 秒倒數
  t.rpc.once("lesson_teacher_update", () => { room.patch(s => { s.timer = { end: room.now() + 45000, total: 45 }; }); return NETWORK; });
  const p0 = polls(t);
  await add30(t);
  assert.equal(writes(t).length, 2, "只有第一筆和一模一樣的重送，之後不再送");
  assert.deepEqual(writes(t)[1], writes(t)[0]);
  assert.deepEqual(failed(t), [CONFIRM]);
  assert.equal(applied(room).length, 0, "這台的動作一次都沒有生效");
  assert.equal(blocked(room).length, 1);
  assert.equal(room.session.state.timer.total, 45, "別台設的倒數沒有被多加 30 秒");
  assert.equal(room.session.rev, rev0 + 1);
  assert.equal(polls(t), p0 + 1, "已經拿到新的狀態就不用抓第二次");
  assert.ok(t.$('[data-act="extend"]'), "面板留著，老師看清楚再決定");
  assert.equal(t.run("T.session.state.timer.total"), 45, "控制台拿到別台改的內容");
  idle(t);
});

test("時序 6｜第一筆送到了、別台緊接著又改了別的：重送被擋下，內容已經不只是要寫的那一份 → 請老師確認；動作只生效一次，沒有再套用", async () => {
  const b = BUTTONS[1], { room, t, rev0 } = await ready(b);
  t.rpc.once("lesson_teacher_update", a => { room.handlers.lesson_teacher_update(a); room.patch(s => { s.hold = { 1: "1-2" }; }); return NETWORK; });
  await t.click(mainBtn(t));
  assert.equal(writes(t).length, 2);
  assert.deepEqual(failed(t), [CONFIRM]);
  assert.equal(applied(room).length, 1);
  assert.equal(room.session.state.pages["1-3"].step, 1, "只揭曉一列");
  assert.deepEqual(room.session.state.hold, { 1: "1-2" }, "別台改的還在");
  assert.equal(room.session.rev, rev0 + 2);
  assert.match(t.text(), /已揭曉 1 \/ 6/, "畫面是伺服器現在的狀態");
  idle(t);
});

/* ---------- 時序 7：兩次都 NETWORK ---------- */
test("時序 7｜兩次都連不上、重抓兩次也連不上：提示「沒有成功，請再按一次（NETWORK）」，出現斷線橫幅；連線恢復後再按一次就成功，只加一次", async () => {
  const { room, t, rev0 } = await ready(BUTTONS[0]);
  t.rpc.once("lesson_teacher_update", NETWORK, NETWORK);
  t.rpc.once("lesson_teacher_poll", NETWORK, NETWORK);
  const p0 = polls(t);
  await add30(t);
  assert.equal(writes(t).length, 2, "只送兩筆（第一筆加一模一樣的重送）");
  assert.deepEqual(writes(t)[1], writes(t)[0]);
  assert.equal(polls(t), p0 + 2, "重抓最多兩次");
  assert.deepEqual(failed(t), [AGAIN]);
  assert.equal(room.session.rev, rev0);
  assert.equal(applied(room).length, 0);
  assert.equal(t.$("#netbar").hidden, false);
  assert.ok(t.$('[data-act="extend"]'), "面板留著");
  idle(t);
  // 連線恢復後再按一次就成功
  await t.tick(5200);
  assert.equal(t.$("#netbar").hidden, true);
  await add30(t);
  assert.equal(room.session.state.timer.total, 30);
  assert.equal(applied(room).length, 1);
});

test("時序 7｜兩次都連不上、重抓得到但真的沒送到（版號沒變）：重抓兩次後提示「沒有成功，請再按一次（NETWORK）」，不再送第三筆", async () => {
  const { room, t, rev0 } = await ready(BUTTONS[0]);
  t.rpc.once("lesson_teacher_update", NETWORK, NETWORK);
  const p0 = polls(t);
  await add30(t);
  assert.equal(writes(t).length, 2);
  assert.equal(polls(t), p0 + 2);
  assert.deepEqual(failed(t), [AGAIN]);
  assert.equal(applied(room).length, 0);
  assert.equal(room.session.rev, rev0);
  assert.equal(room.session.state.timer ?? null, null);
  idle(t);
});

test("時序 7｜兩次都回 NETWORK，但重抓發現其實已經送到（不管送到的是第一筆還是重送的那一筆、第一趟重抓有沒有連上）：當成成功，只生效一次", async () => {
  const cases = {
    "第一筆送到、重送沒到": r => [lost(r), NETWORK],
    "第一筆沒到、重送的送到": r => [NETWORK, lost(r)],
    "兩筆都到了伺服器（第二筆被擋）、回覆都遺失": r => [lost(r), lost(r)]
  };
  for (const [name, replies] of Object.entries(cases)) for (const firstPollFails of [false, true]) for (const b of BUTTONS) {
    const note = `${name}／${firstPollFails ? "第一趟重抓連不上" : "重抓一次就到"}／${b.name}`;
    const c = await ready(b), { room, t } = c;
    t.rpc.once("lesson_teacher_update", ...replies(room));
    if (firstPollFails) t.rpc.once("lesson_teacher_poll", NETWORK);
    const p0 = polls(t);
    await t.click(b.el(t));
    onceOnly(c, b, note);
    assert.equal(polls(t), p0 + (firstPollFails ? 2 : 1), note);
  }
});

test("重送被擋下（CONFLICT）但兩趟重抓都連不上：分不出是誰改的，提示「課堂狀態已更新，請確認後再操作」；連線恢復後畫面跟上，動作只生效一次", async () => {
  const b = BUTTONS[0], c = await ready(b), { room, t, rev0 } = c;
  t.rpc.once("lesson_teacher_update", lost(room));
  t.rpc.once("lesson_teacher_poll", NETWORK, NETWORK);
  await add30(t);
  assert.deepEqual(failed(t), [CONFIRM]);
  assert.equal(writes(t).length, 2);
  assert.equal(applied(room).length, 1);
  idle(t);
  await t.tick(5200);
  assert.equal(t.run("T.session.rev"), rev0 + 1);
  assert.equal(t.run("T.session.state.timer.total"), 30);
  assert.match(t.text(".nb-timer [data-timer]"), /^00:2\d$/, "倒數出現了（已經走了幾秒）");
  assert.equal(room.session.state.timer.total, 30);
});

/* ---------- 第一次就 CONFLICT 的既有流程 ---------- */
test("版本衝突（CONFLICT）照舊：重抓後用新版號重新套用再送一次；別台已經換了階段就提示、不送", async () => {
  const { room, t, rev0 } = await open();
  // 另一台剛改了別的東西（這台還沒輪詢到）
  room.patch(s => { s.hold = { 1: "1-2" }; });
  await timerSheet(t);
  await add30(t);
  assert.deepEqual(writes(t).map(a => a.p_rev), [rev0, rev0 + 1]);
  assert.equal(room.session.state.timer.total, 30);
  assert.deepEqual(room.session.state.hold, { 1: "1-2" }, "別台改的還在");
  assert.equal(applied(room).length, 1);
  assert.deepEqual(failed(t), []);
  idle(t);

  // 另一台把課換到別頁：舊按鈕的動作不能套到新的一頁
  const b = await open();
  b.room.setPage("1-4");
  await b.t.click(mainBtn(b.t));
  assert.equal(writes(b.t).length, 1);
  assert.deepEqual(failed(b.t), [CONFIRM]);
  assert.equal((b.room.session.state.pages["1-3"] || {}).step ?? 0, 0);
  idle(b.t);
});

test("先版本衝突、重新套用後那一筆又遇到回覆遺失：重送的是重新套用後的那一筆（新版號），被擋下後重抓當成成功；只加一次、別台改的還在", async () => {
  const { room, t, rev0 } = await ready(BUTTONS[0]);
  room.patch(s => { s.hold = { 1: "1-2" }; });
  t.rpc.once("lesson_teacher_update", a => room.handlers.lesson_teacher_update(a), lost(room));
  await add30(t);
  const w = writes(t);
  assert.deepEqual(w.map(a => a.p_rev), [rev0, rev0 + 1, rev0 + 1]);
  assert.deepEqual(w[2], w[1]);
  assert.equal(applied(room).length, 1);
  assert.equal(room.session.state.timer.total, 30);
  assert.deepEqual(room.session.state.hold, { 1: "1-2" });
  assert.equal(room.session.rev, rev0 + 2);
  assert.deepEqual(failed(t), []);
  idle(t);
});

/* ---------- 時序 8：途中課堂已結束、登入過期 ---------- */
test("時序 8｜重送被擋下後重抓，發現課堂已經不在（NO_SESSION）或登入過期（TEACHER_AUTH）：不丟錯、不提示「沒有成功」「請確認」，按鈕放開", async () => {
  for (const [error, phase] of [["NO_SESSION", "sessions"], ["TEACHER_AUTH", "login"]]) for (const replies of [r => [lost(r)], () => [NETWORK, NETWORK]]) {
    const { room, t } = await ready(BUTTONS[0]);
    t.rpc.once("lesson_teacher_update", ...replies(room));
    t.rpc.once("lesson_teacher_poll", { ok: false, error });
    await add30(t);                 // 丟錯的話這裡就會失敗
    assert.equal(writes(t).length, 2, error);
    assert.deepEqual(failed(t), [], error + "：課堂都不在了，不出寫入失敗的提示");
    assert.equal(t.run("T.phase"), phase, error);
    assert.equal(t.run("T.session"), null, error);
    idle(t);
  }
});

test("時序 8｜等重送回覆的期間，輪詢發現課堂已經不在：重送的回覆（不管成功或失敗）回來時不丟錯、不提示、不再重抓", async () => {
  for (const reply of [r => a => r.handlers.lesson_teacher_update(a), () => () => NETWORK, () => () => ({ ok: false, error: "CONFLICT" })]) {
    const { room, t } = await ready(BUTTONS[0]);
    const again = deferred();
    let second = null;
    t.rpc.once("lesson_teacher_update", NETWORK, a => { second = a; return again.promise; });
    await press(t, t.button("加 30 秒"));
    assert.equal(writes(t).length, 2);
    t.rpc.once("lesson_teacher_poll", { ok: false, error: "NO_SESSION" });
    await t.tick(1100);             // 平常的輪詢：課堂不在了，回到課堂清單
    assert.equal(t.run("T.phase"), "sessions");
    const p0 = polls(t);
    again.resolve(reply(room)(second));
    await t.flush();
    assert.deepEqual(failed(t), []);
    assert.equal(polls(t), p0);
    assert.equal(writes(t).length, 2);
    idle(t);
  }
});

/* ---------- 時序 9：整段鎖著 ---------- */
test("時序 9｜第一筆、重送、重抓整段都鎖著（T.busy、body.busy）：這時再按不會多送，出「上一個動作還在送出，請稍等」；結束才放開", async () => {
  const b = BUTTONS[0], c = await ready(b), { room, t } = c;
  const first = deferred(), again = deferred(), poll = deferred();
  const got = [];
  t.rpc.once("lesson_teacher_update", a => { got.push(a); return first.promise; }, a => { got.push(a); return again.promise; });
  t.rpc.once("lesson_teacher_poll", a => poll.promise.then(() => room.handlers.lesson_teacher_poll(a)));
  const p0 = polls(t);
  await press(t, b.el(t));
  assert.deepEqual(busy(t), [true, true], "等第一筆的回覆");
  assert.equal(writes(t).length, 1);
  await press(t, t.button("加 1 分")); // 忙碌中老師又按了別顆
  assert.equal(writes(t).length, 1, "忙碌中按的不送");
  assert.ok(t.toasts().includes("上一個動作還在送出，請稍等"), t.toasts().join("／"));
  // 第一筆其實存好了，回覆遺失 → 重送中
  room.handlers.lesson_teacher_update(got[0]);
  first.resolve(NETWORK);
  await t.flush();
  assert.equal(writes(t).length, 2);
  assert.deepEqual(busy(t), [true, true], "重送時還是鎖著");
  await press(t, t.button("加 30 秒"));
  await press(t, mainBtn(t));
  assert.equal(writes(t).length, 2, "重送中按的也不送");
  // 重送被擋下 → 重抓中（還沒回來）
  again.resolve(room.handlers.lesson_teacher_update(got[1]));
  await t.flush();
  assert.equal(polls(t), p0 + 1);
  assert.deepEqual(busy(t), [true, true], "重抓課堂狀態時還是鎖著");
  await press(t, t.button("加 30 秒"));
  assert.equal(writes(t).length, 2, "重抓中按的也不送");
  poll.resolve();
  await t.flush();
  onceOnly(c, b, "鎖住期間多按了三下");
});

test("時序 9｜每一種結局都會放開：重送成功、重抓後成功、請確認、請再按一次，結束後都能馬上再按、而且送得出去", async () => {
  const ends = {
    "重送成功": r => [NETWORK],
    "重抓後成功": r => [lost(r)],
    "請確認": r => [() => { r.patch(s => { s.hold = { 2: "1-2" }; }); return NETWORK; }],
    "請再按一次": () => [NETWORK, NETWORK]
  };
  for (const [name, replies] of Object.entries(ends)) {
    const { room, t } = await ready(BUTTONS[1]);
    t.rpc.once("lesson_teacher_update", ...replies(room));
    await t.click(mainBtn(t));
    idle(t);
    const n = writes(t).length, done = applied(room).length;
    await t.tick(1100);
    await t.click(mainBtn(t));
    assert.equal(writes(t).length, n + 1, name + "：放開後按得下去");
    assert.equal(applied(room).length, done + 1, name);
    assert.equal(room.session.state.pages["1-3"].step, done + 1, name + "：每成功一次揭曉一列，沒有多做");
    idle(t);
  }
});

/* ---------- 時序 10：帶 extra 的寫入（出缺席：課堂狀態和分組、代表、人數同一次寫入） ---------- */
const seatBtn = (t, n) => t.$(`.att [data-act="attend"][data-v="${n}"]`);
async function openAttendance() {
  const c = await open();
  await c.t.click('[data-act="tab"][data-v="login"]');
  assert.match(c.t.text(".att h3"), /出席 6 人/);
  return c;
}
function absent4({ room, t }, note) {
  assert.deepEqual(room.session.groups, { 1: 1, 2: 1, 3: 1, 5: 2, 6: 2 }, note + "：4 號移出分組");
  assert.equal(room.session.seats, 5, note);
  assert.deepEqual(room.session.state.absent, [4], note);
  assert.notEqual(+room.session.reps["1-5"][2], 4, note + "：缺席的代表換人了");
  assert.deepEqual(plain(t.run("T.session.groups")), room.session.groups, note);
  assert.deepEqual(plain(t.run("T.session.reps")), room.session.reps, note);
  assert.match(t.text(".att h3"), /出席 5 人/, note);
  assert.ok(t.toasts().includes("4 號已改成缺席"), note + "：" + t.toasts().join("／"));
  assert.deepEqual(failed(t), [], note);
  idle(t);
}
test("時序 10｜改出缺席（狀態和分組、代表、人數一起送）遇到回覆遺失、沒送到、晚到：重送的那一筆連分組代表都一模一樣，伺服器上只生效一次", async () => {
  const timings = {
    "第一筆送到但回覆遺失": (r) => [lost(r)],
    "第一筆沒送到": () => [NETWORK],
    "第一筆晚到（重送之後才到）": (r, box) => [held(box)],
    "兩次都回 NETWORK 但其實送到了": r => [lost(r), NETWORK]
  };
  for (const [name, replies] of Object.entries(timings)) {
    const c = await openAttendance(), { room, t, rev0 } = c, box = [];
    assert.equal(+room.session.reps["1-5"][2], 4, "4 號原本是第 2 組 1-5 的代表");
    t.rpc.once("lesson_teacher_update", ...replies(room, box));
    await t.click(seatBtn(t, 4));
    const w = writes(t);
    assert.equal(w.length, 2, name);
    assert.deepEqual(w[1], w[0], name + "：重送的那一筆一模一樣");
    assert.deepEqual([w[0].p_rev, w[0].p_seats, w[0].p_groups], [rev0, 5, { 1: 1, 2: 1, 3: 1, 5: 2, 6: 2 }], name);
    assert.ok(w[0].p_reps && w[0].p_ai, name);
    assert.equal(applied(room).length, 1, name + "：只生效一次");
    assert.equal(room.session.rev, rev0 + 1, name);
    absent4(c, name);
    if (box.length) {
      assert.deepEqual(room.handlers.lesson_teacher_update(box[0]), { ok: false, error: "CONFLICT" }, name);
      await room.tick(1100);
      absent4(c, name + "（晚到的那一筆之後）");
    }
  }
});

test("時序 10｜把缺席的人改回出席，第一筆沒送到、重送成功，接著的重抓剛好沒連上：控制台用送出的分組、代表、人數更新，只生效一次", async () => {
  const c = await openAttendance(), { room, t } = c;
  await t.click(seatBtn(t, 4));
  absent4(c, "先改成缺席");
  const rev1 = room.session.rev, n = writes(t).length, done = applied(room).length, p0 = polls(t);
  t.rpc.once("lesson_teacher_update", NETWORK);
  t.rpc.once("lesson_teacher_poll", NETWORK); // 改完出缺席固定會重抓一次；讓它連不上，畫面只能靠寫入成功時自己更新
  await t.click(seatBtn(t, 4));
  const w = writes(t).slice(n);
  assert.equal(w.length, 2);
  assert.deepEqual(w[1], w[0]);
  assert.equal(w[0].p_seats, 6);
  assert.equal(applied(room).length, done + 1);
  assert.equal(room.session.rev, rev1 + 1);
  assert.equal(polls(t), p0 + 1, "只有改完出缺席固定的那一次重抓（沒連上）");
  assert.ok(t.toasts().includes("4 號出席，在第 2 組，可以登入了"), t.toasts().join("／"));
  assert.deepEqual(room.session.groups, { 1: 1, 2: 1, 3: 1, 4: 2, 5: 2, 6: 2 }, "4 號回到原本的第 2 組");
  assert.deepEqual(plain(t.run("T.session.groups")), room.session.groups);
  assert.deepEqual(plain(t.run("T.session.reps")), room.session.reps);
  assert.equal(t.run("T.session.seats"), 6);
  assert.deepEqual(room.session.state.absent, []);
  assert.match(t.text(".att h3"), /出席 6 人/);
  assert.deepEqual(failed(t), []);
  idle(t);
});

/* ---------- 一、逾時：寫入 7 秒、一般查詢 12 秒 ---------- */
test("common.js 的 rpc(fn, args, ms)：有給毫秒數就等那麼久，沒給（或給 0）等 12 秒；逾時回 NETWORK", async () => {
  const cut = [];
  const env = createEnv({
    page: "teacher", scripts: { until: "js/common.js" }, realRpc: true,
    before(e) { e.fetch.on("/rest/v1/rpc/", (url, init) => new Promise((_, reject) => init.signal.addEventListener("abort", () => { cut.push([url.split("/rpc/")[1], e.now()]); reject(new Error("aborted")); }))); }
  });
  const t0 = env.now(), got = {};
  env.context.__got = got;
  env.run(`rpc("write", {}, 7000).then(r => { __got.write = r; }); rpc("plain", {}).then(r => { __got.plain = r; }); rpc("zero", {}, 0).then(r => { __got.zero = r; });`);
  await env.tick(6999);
  assert.deepEqual(cut, []);
  await env.tick(1);
  assert.deepEqual(cut, [["write", t0 + 7000]]);
  assert.deepEqual(JSON.parse(JSON.stringify(got)), { write: { ok: false, error: "NETWORK" } });
  await env.tick(4999);
  assert.equal(cut.length, 1, "沒給毫秒數的還在等");
  await env.tick(1);
  assert.deepEqual(cut.slice(1).sort(), [["plain", t0 + 12000], ["zero", t0 + 12000]]);
  assert.deepEqual(JSON.parse(JSON.stringify(got.plain)), { ok: false, error: "NETWORK" });
});

/* 用網站真的 rpc()（有逾時）：每一筆帶課堂狀態的寫入照 plan 排的走，沒排的照常送到、照常回。
     "存了沒回"：送到了、伺服器也存了，但回覆一直沒回來（平板等到逾時）
     "還在路上"：還沒到伺服器，平板等到逾時；之後由測試決定什麼時候才到（arrive(第幾筆)） */
async function openReal() {
  const room = classroom({ lesson: 1, page: "1-3", pageState: {}, seats: 6 });
  const c = { room, sent: [], cut: [], plan: [], onTheWay: [], hangPoll: false };
  const hang = (fn, e, init) => new Promise((_, reject) => init.signal.addEventListener("abort", () => { c.cut.push([fn, e.now()]); reject(new Error("aborted")); }));
  c.t = await openTeacher({
    room, realRpc: true,
    before(e) {
      e.fetch.on("/rest/v1/rpc/", (url, init) => {
        const fn = url.split("/rpc/")[1], args = JSON.parse(init.body);
        c.sent.push({ fn, args, at: e.now() });
        if (fn === "lesson_teacher_poll" && c.hangPoll) return hang(fn, e, init);
        const mode = fn === "lesson_teacher_update" && args.p_state ? c.plan.shift() : null;
        if (!mode) return room.handlers[fn](args);
        if (mode === "存了沒回") room.handlers[fn](args); else c.onTheWay.push(args);
        return hang(fn, e, init);
      });
    }
  });
  serve(room);
  c.rev0 = room.session.rev;
  c.updates = () => c.sent.filter(x => x.fn === "lesson_teacher_update" && x.args.p_state);
  c.arrive = i => room.handlers.lesson_teacher_update(c.onTheWay[i]);
  return c;
}

test("用網站真的 rpc()：「加 30 秒」的寫入等 7 秒就逾時，馬上重送一模一樣的那一筆；第一筆其實存了 → 重送被擋、重抓後當成成功，只加 30 秒；輪詢這類查詢仍等 12 秒", async () => {
  const c = await openReal(), { room, t, sent, cut, rev0 } = c;
  await timerSheet(t);
  c.plan.push("存了沒回");
  const t0 = t.now();
  t.document._click(t.button("加 30 秒"));
  await room.tick(6999);
  assert.deepEqual(cut, [], "還沒到 7 秒，繼續等");
  assert.equal(t.run("T.busy"), true);
  assert.equal(c.updates().length, 1);
  await room.tick(1);
  assert.deepEqual(cut, [["lesson_teacher_update", t0 + 7000]], "7 秒就算逾時，不是 12 秒");
  await room.tick(50);
  assert.equal(c.updates().length, 2, "逾時後重送一次");
  assert.deepEqual(c.updates()[1].args, c.updates()[0].args, "一模一樣的那一筆（倒數的結束時間沒有因為晚了 7 秒重算）");
  assert.equal(c.updates()[1].at, t0 + 7000, "逾時當下就重送");
  assert.equal(applied(room).length, 1);
  assert.equal(blocked(room).length, 1);
  assert.equal(room.session.state.timer.total, 30);
  assert.equal(room.session.state.timer.end, t0 + 30000);
  assert.equal(room.session.rev, rev0 + 1);
  assert.deepEqual(failed(t), []);
  idle(t);

  // 一般查詢（輪詢）卡住：等滿 12 秒才放棄
  cut.length = 0;
  await room.tick(1000 - (t.now() - t0 - 7000) % 1000); // 走到下一次輪詢之前
  c.hangPoll = true;
  await room.tick(1100);
  const at = sent.filter(x => x.fn === "lesson_teacher_poll").at(-1).at;
  await room.tick(at + 11999 - t.now());
  assert.deepEqual(cut, []);
  await room.tick(1);
  assert.deepEqual(cut, [["lesson_teacher_poll", at + 12000]]);
});

test("用網站真的 rpc()：第一筆逾時還在路上，重送先到、成功；晚到的第一筆被版號擋掉，只加 30 秒", async () => {
  const c = await openReal(), { room, t, cut, rev0 } = c;
  await timerSheet(t);
  c.plan.push("還在路上");
  const t0 = t.now();
  t.document._click(t.button("加 30 秒"));
  await room.tick(7000);
  await room.tick(50);
  assert.deepEqual(cut, [["lesson_teacher_update", t0 + 7000]]);
  assert.equal(c.updates().length, 2);
  assert.deepEqual(c.updates()[1].args, c.updates()[0].args);
  assert.equal(room.session.state.timer.total, 30);
  assert.equal(room.session.state.timer.end, t0 + 30000, "存的是按下去那一刻算的結束時間");
  assert.equal(room.session.rev, rev0 + 1);
  assert.deepEqual(failed(t), []);
  assert.equal(t.$('[data-act="extend"]'), null);
  idle(t);
  await room.tick(3000);
  assert.deepEqual(c.arrive(0), { ok: false, error: "CONFLICT" }, "晚到的第一筆被擋掉");
  await room.tick(1100);
  assert.equal(room.session.state.timer.total, 30);
  assert.equal(applied(room).length, 1);
  assert.equal(t.run("T.session.state.timer.total"), 30);
});

test("用網站真的 rpc()：重送的那一筆也只等 7 秒；兩筆都逾時、重抓兩次版號都沒變 → 14 秒後提示「沒有成功，請再按一次（NETWORK）」", async () => {
  const c = await openReal(), { room, t, cut, sent, rev0 } = c;
  await timerSheet(t);
  c.plan.push("還在路上", "還在路上");
  const t0 = t.now();
  t.document._click(t.button("加 30 秒"));
  await room.tick(13999);
  assert.deepEqual(cut, [["lesson_teacher_update", t0 + 7000]]);
  assert.deepEqual(busy(t), [true, true], "重送還在等，整段鎖著");
  assert.deepEqual(failed(t), []);
  const p0 = sent.filter(x => x.fn === "lesson_teacher_poll").length;
  await room.tick(1);
  assert.deepEqual(cut, [["lesson_teacher_update", t0 + 7000], ["lesson_teacher_update", t0 + 14000]]);
  await room.tick(50);
  assert.equal(c.updates().length, 2);
  assert.equal(sent.filter(x => x.fn === "lesson_teacher_poll").length, p0 + 2, "重抓兩次");
  assert.deepEqual(failed(t), [AGAIN]);
  assert.equal(room.session.rev, rev0);
  assert.equal(applied(room).length, 0);
  idle(t);
});

/* 【已知時序，照目前的行為寫】兩筆都逾時（各等 7 秒）、兩次重抓也都看不到變化，控制台只能說「沒有成功，請再按一次」。
   如果那一筆其實還在路上、提示之後才到伺服器，它會生效（版號還對得上）：畫面在下一次輪詢補上 30 秒。
   這時老師若已經照提示再按一次，就會是 60 秒（兩次按鈕各生效一次；同一筆不會生效兩次，另一筆晚到的會被擋掉）。 */
test("【已知時序】提示「沒有成功，請再按一次」之後，卡在路上的那一筆才到：它會生效一次（另一筆被擋）；老師照提示再按的那一下會再加 30 秒", async () => {
  const c = await openReal(), { room, t, rev0 } = c;
  await timerSheet(t);
  c.plan.push("還在路上", "還在路上");
  t.document._click(t.button("加 30 秒"));
  await room.tick(14050);
  assert.deepEqual(failed(t), [AGAIN]);
  assert.equal(applied(room).length, 0);
  // 提示之後兩筆才陸續到伺服器
  assert.deepEqual(c.arrive(1), { ok: true, rev: rev0 + 1 }, "目前的行為：提示失敗之後才生效");
  assert.deepEqual(c.arrive(0), { ok: false, error: "CONFLICT" }, "同一筆不會生效兩次");
  assert.equal(room.session.state.timer.total, 30);
  await room.tick(1100);
  assert.equal(t.run("T.session.state.timer.total"), 30, "輪詢後畫面補上");
  await add30(t);                 // 老師照提示再按一次
  assert.equal(room.session.state.timer.total, 60, "目前的行為：兩次按鈕各生效一次");
  assert.equal(applied(room).length, 2);
});

/* ---------- 二、下拉選單 ---------- */
const progressText = t => t.text('[data-act="sheet"][data-v="progress"]');
const repSelect = t => t.$('select[data-bind="rep"][data-g="1"]');
async function openReps() {
  const s = await open({ page: "1-7", pageState: { open: true } });
  assert.match(progressText(s.t), /0 \/ 2/);
  return s;
}

test("下拉選單：正在選的 8 秒內輪詢不重畫（選單不會被關掉）；超過 8 秒沒動，游標還停在上面也照常更新", async () => {
  const { room, t } = await openReps();
  const sel = repSelect(t);
  sel.focus();                                   // 用鍵盤移到選單上（focusin）
  room.answer("g1", "1-7", { a: 1 }, { sent: true });
  await room.tick(7500);
  assert.match(progressText(t), /0 \/ 2/, "8 秒內先不重畫");
  assert.equal(repSelect(t), sel, "選單還是原本那一個");
  assert.equal(t.document.activeElement, sel);
  await room.tick(1600);
  assert.match(progressText(t), /1 \/ 2/, "超過 8 秒就照常更新");
});

test("下拉選單：游標早就停在上面，之後每次點它或按鍵，都從那一刻起再保護 8 秒", async () => {
  for (const type of ["pointerdown", "keydown"]) {
    const { room, t } = await openReps();
    let sel = repSelect(t);
    sel.focus();
    await room.tick(9000);                       // 畫面沒有變化，選單還在、游標也還在
    assert.equal(t.document.activeElement, sel);
    await t.fire(sel, type, type === "keydown" ? { key: "ArrowDown" } : {});
    room.answer("g1", "1-7", { a: 1 }, { sent: true });
    await room.tick(7000);
    assert.match(progressText(t), /0 \/ 2/, type + " 之後 8 秒內不重畫");
    assert.equal(repSelect(t), sel);
    await room.tick(2100);
    assert.match(progressText(t), /1 \/ 2/, type + " 過了 8 秒照常更新");
  }
});

test("下拉選單：選完（change）立刻恢復重畫，新的代表馬上畫出來，接著輪詢帶來的作答人數也會更新", async () => {
  const { room, t } = await openReps();
  const sel = repSelect(t);
  sel.focus();
  await t.fire(sel, "pointerdown");
  await t.choose(sel, "3");
  assert.deepEqual(room.session.reps["1-7"]["1"], 3);
  assert.ok(t.toasts().includes("第 1 組改由 3 號送出"));
  assert.notEqual(repSelect(t), sel, "選完就重畫了（不用等 8 秒）");
  assert.equal(repSelect(t).querySelector("option[selected]").value, "3");
  room.answer("g1", "1-7", { a: 1 }, { sent: true });
  await room.tick(1500);
  assert.match(progressText(t), /1 \/ 2/);
});

test("文字輸入框與 textarea 的保護不變：游標在裡面時不管多久都不重畫，離開後才補上", async () => {
  // 輸入框：登入分頁的新 PIN
  const a = await openReps();
  await a.t.click('[data-act="tab"][data-v="login"]');
  const seats = () => a.t.text(".att h3");
  assert.match(seats(), /已登入 0 人/);
  await a.t.type("#newpin", "1234");
  a.room.join("device-1", 1);
  await a.room.tick(20000);
  assert.match(seats(), /已登入 0 人/, "打字時不重畫");
  assert.equal(a.t.$("#newpin").value, "1234");
  await a.t.blur();
  a.room.join("device-1", 1);   // 平板還在線上
  await a.room.tick(1100);
  assert.match(seats(), /已登入 1 人/, "離開輸入框後補畫");

  // textarea：投影便條
  const b = await openReps();
  await b.t.click('[data-act="memoedit"]');
  await b.t.type("#memo-text", "先看這裡");
  const box = b.t.$("#memo-text");
  b.room.answer("g1", "1-7", { a: 1 }, { sent: true });
  await b.room.tick(20000);
  assert.match(progressText(b.t), /0 \/ 2/);
  assert.equal(b.t.$("#memo-text"), box);
  await b.t.blur();
  await b.room.tick(1100);
  assert.match(progressText(b.t), /1 \/ 2/);
  assert.equal(b.t.$("#memo-text").value, "先看這裡", "重畫後打到一半的字還在");
});

test("改提詞或便條到一半（游標已經離開輸入框）：別台換頁也先不重畫，打的字不會不見", async () => {
  for (const kind of ["memo", "note"]) {
    const { room, t } = await openReps();
    await t.click(`[data-act="${kind}edit"]`);
    const id = kind === "memo" ? "#memo-text" : "#note-0";
    await t.type(id, "打到一半");
    await t.blur();
    room.setPage("1-8", { open: true });
    await room.tick(3000);
    assert.ok(t.$(id), kind + "：編輯畫面還在");
    assert.equal(t.$(id).value, "打到一半");
    assert.match(t.text(), /資料 1-7 12 \/ 14/, kind + "：畫面還停在原本那一頁");
    // 取消編輯後就跟上
    await t.click(`[data-act="${kind}cancel"]`);
    await room.tick(1100);
    assert.match(t.text(), /資料 1-8 13 \/ 14/);
  }
});
