/* 按鈕「按下去之前」的檢查（js/teacher.js、js/student.js 的 click／input 監聽最前面那一段）。
   6-8 要把後面的 switch 改成動作表，這一段的先後順序不能變；改寫前後都要全過。
   老師端：停用的按鈕、底部固定列的防連按（650／500 毫秒）、忙碌鎖、再按一次確定（askTwice）、按下當時的頁和登入、不認得的動作。
   學生端：停用的按鈕、沒在上課中只收登入前的動作、換人或換題後的舊回應、不認得的動作與欄位、fillDefaults。
   各動作本身做了什麼：老師在 teacher-actions，學生在 student-actions、student-submit。寫入中斷與重送在 teacher-write-retry。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { classroom, openStudent, openTeacher, createEnv, deferred, NETWORK } = require("./helpers/env.cjs");

const btn = (act, v) => `[data-act="${act}"]` + (v === undefined ? "" : `[data-v="${v}"]`);
const DOCK = ".nb-dock ", MAIN = ".nb-go .nb-action";
const SERVER = { ok: false, error: "SERVER" }, BUSY = "上一個動作還在送出，請稍等";
// 物件本來就有的名稱也要當成「不認得」，查動作表時不能誤認
const STRANGE = ["沒有這個動作", "constructor", "toString", "hasOwnProperty", "__proto__", "skw", ""];

async function teacher({ room, mode, search, ...o } = {}) {
  room = room || classroom({ lesson: 1, page: "1-3", pageState: {}, seats: 6, ...o });
  const t = await openTeacher({ room, mode, search });
  t.rpc.clear();
  return { room, t, state: () => room.session.state, writes: () => t.rpc.of("lesson_teacher_update").filter(a => a.p_state) };
}
// 按下去，不等它做完（伺服器的回應由測試決定什麼時候來）
const press = (t, sel) => { const out = t.document._click(typeof sel === "string" ? t.$(sel) : sel); return Promise.all(out.results); };
// 讓下一次寫入停在路上，回傳放行的函式。預設放行＝伺服器照常存好
function hold(room, t, fn = "lesson_teacher_update") {
  const wait = deferred(); let args;
  t.rpc.once(fn, a => { args = a; return wait.promise; });
  return reply => { wait.resolve(reply === undefined ? room.handlers[fn](args) : reply); return t.flush(); };
}

/* ========== 老師：底部固定列的防連按 ========== */
test("老師・底部固定列：按過之後 650 毫秒內再按都不算，也不提示；滿 650 毫秒就算", async () => {
  const { t, state, writes } = await teacher();
  const step = () => state().pages["1-3"].step;
  await t.click(MAIN);
  assert.equal(step(), 1);
  await t.click(MAIN);
  await t.tick(649);
  await t.click(MAIN); await t.click(DOCK + btn("step", 6)); // 換按別顆也一樣
  assert.equal(writes().length, 1);
  assert.deepEqual(t.toasts(), []);
  await t.tick(1);
  await t.click(MAIN);
  assert.equal(step(), 2);
});

test("老師・底部固定列：動作成功後 500 毫秒內不收下一下（從回應到的時候算）", async () => {
  const { room, t, state } = await teacher({ page: "1-6" });
  const release = hold(room, t);
  const job = press(t, MAIN);
  await t.tick(400); await release(); await job;
  assert.equal(state().pages["1-6"].open, true);
  assert.equal(t.text(MAIN), "結束投票");
  await t.tick(499); // 離按下去已經 899 毫秒，離成功只有 499
  await t.click(MAIN);
  assert.equal(t.$("dialog"), null);
  await t.tick(1);
  await t.click(MAIN);
  assert.match(t.text("dialog"), /確定結束投票？/);
});

test("老師・底部固定列：動作失敗不延長，滿 650 毫秒就能再按", async () => {
  const { room, t, state, writes } = await teacher({ page: "1-6" });
  const release = hold(room, t);
  const job = press(t, MAIN);
  await t.tick(400); await release(SERVER); await job;
  assert.deepEqual(t.toasts(), ["沒有成功，請再按一次（SERVER）"]);
  await t.tick(249);
  await t.click(MAIN);
  assert.equal(writes().length, 1);
  await t.tick(1);
  await t.click(MAIN);
  assert.equal(writes().length, 2);
  assert.equal(state().pages["1-6"].open, true);
});

test("老師・底部固定列：打開面板（倒數、進度）和下一句提詞不受連按限制，也不會擋到後面的主按鈕", async () => {
  const notes = { notes: { "1-3": [["第一句", "green"], ["第二句", "red"], ["第三句", "blue"]] } };
  const { t, writes } = await teacher({ priv: notes });
  const cue = () => t.run("T.cue");
  await t.click(btn("cue")); await t.click(btn("cue"));
  assert.equal(cue(), 2, "連按兩下就跳兩句");
  await t.click(MAIN);
  assert.equal(writes().length, 1, "剛按過提詞，主按鈕照樣算");
  await t.click(btn("cue"));
  assert.equal(cue(), 0, "剛按過主按鈕，提詞照樣算");
  await t.click(DOCK + btn("sheet", "timer"));
  assert.match(t.text("dialog"), /倒數計時/);
});

test("老師・頁面中間和面板裡的按鈕不受連按限制，按了也不會擋到底部固定列", async () => {
  const { t, state, writes } = await teacher();
  await t.click("#d-clock " + btn("classstart", 1));
  await t.click("#d-clock " + btn("classstart", 0));
  assert.equal(writes().length, 2, "頁面中間");
  for (let i = 0; i < 2; i++) { await t.click(btn("sheet", "timer")); await t.click("dialog " + btn("extend", 30)); }
  assert.equal(state().timer.total, 60, "面板裡");
  await t.click(MAIN);
  assert.equal(state().pages["1-3"].step, 1);
  await t.click("#d-clock " + btn("classstart", 1));
  assert.equal(writes().length, 6, "剛按過底部主按鈕，頁面中間照樣算");
});

/* ========== 老師：忙碌鎖 ========== */
test("老師・上一個動作還在送出：底部固定列的按鈕整顆不做，只提示一次；面板、分頁照常", async () => {
  // 停在作答中、還有人沒交的頁：平常按「結束」會打開面板，那一步不必寫入，忙碌時也不能做
  const { room, t, writes } = await teacher({ page: "1-6", pageState: { open: true } });
  const release = hold(room, t);
  const job = press(t, "#d-clock " + btn("classstart", 1));
  await t.flush();
  assert.equal(t.run("T.busy"), true);
  await t.click(MAIN);
  assert.equal(t.$("dialog"), null, "沒有打開「確定結束」");
  assert.deepEqual(t.toasts(), [BUSY]);
  await t.click(MAIN);
  assert.equal(t.toasts().length, 1, "3 秒內不重複提示");
  await t.click(DOCK + btn("sheet", "timer"));
  assert.match(t.text("dialog"), /倒數計時/);
  await t.click("dialog " + btn("dismiss"));
  await t.click(".t-tabs " + btn("tab", "data"));
  assert.equal(t.run("T.tab"), "data");
  await t.click(".t-tabs " + btn("tab", "class"));
  assert.equal(writes().length, 1);
  await release(); await job;
  // 忙碌時按的那一下不算數，也不會重設 650 毫秒：馬上再按就算
  await t.click(MAIN);
  assert.match(t.text("dialog"), /確定結束投票？/);
});

test("老師・忙碌時按頁面中間要寫入的按鈕：不送第二筆，出一行提示", async () => {
  const { room, t, writes } = await teacher();
  const release = hold(room, t);
  const job = press(t, MAIN);
  await t.flush();
  await t.click("#d-clock " + btn("classstart", 1));
  assert.deepEqual(t.toasts(), [BUSY]);
  assert.equal(writes().length, 1);
  await release(); await job;
  await t.click("#d-clock " + btn("classstart", 1));
  assert.equal(writes().length, 2);
});

/* ========== 老師：結束作答 ========== */
test("老師・結束作答：還有人沒交先列出來、不收票；都交了直接收；面板開著時別台先收了，按確定只關面板", async () => {
  const { room, t, state, writes } = await teacher({ page: "1-6", pageState: { open: true }, seats: 3 });
  room.answer("p1", "1-6", { choice: "x" }); room.answer("p3", "1-6", { choice: "x" });
  await t.tick(1100);
  await t.click(MAIN);
  assert.match(t.text("dialog"), /1 人未投票 ?2 號/);
  assert.equal(writes().length, 0);
  await t.click(btn("confirmend"));
  assert.deepEqual([state().pages["1-6"].open, state().pages["1-6"].ended, t.$("dialog")], [false, true, null]);
  assert.equal(writes().length, 1);

  const all = await teacher({ page: "1-6", pageState: { open: true }, seats: 1, responses: [{ page: "1-6", owner: "p1", data: {}, sent: { choice: "x" } }] });
  await all.t.click(MAIN);
  assert.equal(all.t.$("dialog"), null);
  assert.equal(all.state().pages["1-6"].ended, true);

  const late = await teacher({ page: "1-6", pageState: { open: true } });
  await late.t.click(MAIN);
  const sure = late.t.$(btn("confirmend"));
  late.t.run('T.session.state.pages["1-6"] = { ended: true }');
  await late.t.click(sure);
  assert.equal(late.t.$("dialog"), null);
  assert.equal(late.writes().length, 0);
});

/* ========== 老師：再按一次確定 ========== */
test("老師・會丟東西的按鈕：第一下只變成「再按一次確定…」、什麼都不送；第二下才送", async () => {
  const console12 = o => teacher({ lesson: 12, page: "2-8", pageState: { ended: true }, priv: { notes: {} }, ...o });
  // nextfrom（接著上下一節）在 teacher-console
  const cases = [
    ["resetpage", "再按一次確定", "lesson_teacher_reset", () => console12()],
    ["resetall", "再按一次確定", "lesson_teacher_reset", () => console12(), "login"],
    ["close", "再按一次確定結束", "lesson_teacher_close", () => console12(), "login"],
    ["rerole", "再按一次確定重排", "lesson_teacher_update", () => console12(), "groups"],
    ["lateend", "再按一次確定收件", "lesson_teacher_update", async () => { // 留著補交的開關打開時才有
      const c = await console12({ page: "2-9a", state: { pages: { "2-8": { open: true, late: true, lateAt: 1 } } } }); c.t.run("MAKEUP.late = true"); return c;
    }, "data"],
    ["archive", "再按一次確定", "lesson_teacher_archive", () => teacher({ search: "" })],
    ["notereset", "再按一次確定還原", "lesson_teacher_set_notes", async () => {
      const room = classroom({ lesson: 12, page: "2-8", priv: { notes: {} } }); room.notes = { "v2-2-8": [{ t: "自己寫的", c: "" }] };
      const c = await teacher({ room }); await c.t.click(btn("noteedit")); return c;
    }],
    ["memodel", "再按一次確定刪除", "lesson_teacher_set_notes", async () => {
      const room = classroom({ lesson: 12, page: "2-8", priv: { notes: {} } }); room.notes = { "v2-memo-2-8": [{ t: "便條", c: "" }] };
      const c = await teacher({ room }); await c.t.click(btn("memoedit")); return c;
    }]
  ];
  for (const [act, armed, fn, open, tab] of cases) {
    const { t } = await open();
    if (tab) await t.click(".t-tabs " + btn("tab", tab));
    for (const name of ["lesson_teacher_reset", "lesson_teacher_close", "lesson_teacher_archive"]) t.rpc.on(name, { ok: true });
    t.rpc.clear();
    const normal = t.text(btn(act));
    await t.click(btn(act));
    assert.deepEqual(t.rpc.names(), [], act + "：第一下不送");
    assert.deepEqual(t.toasts(), [], act);
    assert.equal(t.text(btn(act)), armed, act);
    // 等太久就恢復原本的字，要重新按兩下
    await t.tick(4000); t.rpc.clear();
    assert.equal(t.text(btn(act)), normal, act + "：4 秒後恢復");
    await t.click(btn(act));
    assert.deepEqual(t.rpc.names(), [], act + "：逾時後的一下只算第一下");
    await t.click(btn(act));
    assert.equal(t.rpc.of(fn).length, 1, act + "：第二下才送");
  }
});

test("老師・再按一次確定要按同一顆：清單上換按另一堂課的，算那一堂的第一下", async () => {
  const room = classroom({ lesson: 1, page: "1-3" });
  room.handlers.lesson_teacher_sessions = () => ["a", "b"].map(id => ({ id, code: "1000", lesson: 1, label: id + " 班", created_at: "2026-01-05T02:00:00.000Z", active: false }));
  const { t } = await teacher({ room, search: "" });
  t.rpc.on("lesson_teacher_archive", { ok: true });
  const row = id => `[data-act="archive"][data-id="${id}"]`;
  await t.click(row("a")); await t.click(row("b"));
  assert.deepEqual(t.rpc.of("lesson_teacher_archive"), []);
  await t.click(row("b"));
  assert.deepEqual(t.rpc.of("lesson_teacher_archive").map(a => a.p_id), ["b"]);
});

test("老師・底部以外的「再按一次確定」可以連著按：兩下之間不用等", async () => {
  const { t } = await teacher({ page: "1-6", pageState: { ended: true } });
  t.rpc.on("lesson_teacher_reset", { ok: true });
  await t.click(btn("resetpage")); await t.click(btn("resetpage"));
  assert.equal(t.rpc.of("lesson_teacher_reset").length, 1);
});

/* ========== 老師：按下當時的頁和登入 ========== */
test("老師・按下之後別台換頁：重設的還是按下當時那一頁，提示也寫那一頁", async () => {
  const { room, t } = await teacher({ page: "1-6", pageState: { ended: true } });
  await t.click(btn("resetpage"));
  const wait = deferred();
  t.rpc.once("lesson_teacher_reset", wait.promise);
  const job = press(t, btn("resetpage"));
  room.setPage("1-7"); await t.tick(1100);
  assert.equal(t.run("curP().id"), "1-7");
  wait.resolve({ ok: true }); await job; await t.flush();
  assert.equal(t.rpc.last("lesson_teacher_reset").p_page, "1-6");
  assert.match(t.toasts().at(-1), /1-6 已重設$/);
});

test("老師・按下之後重新登入過：舊的回應不改現在的畫面，也不提示", async () => {
  const cases = [["noteedit", "notesave", "lesson_teacher_set_notes", { ok: true, notes: { "v2-2-8": [{ t: "舊的", c: "" }] } }], ["memoedit", "memosave", "lesson_teacher_set_notes", { ok: true, notes: {} }]];
  for (const [edit, act, fn, reply] of cases) {
    const { t } = await teacher({ lesson: 12, page: "2-8", priv: { notes: {} } });
    await t.click(btn(edit));
    if (act === "memosave") await t.type("#memo-text", "便條");
    const wait = deferred(); t.rpc.once(fn, wait.promise);
    const job = press(t, btn(act));
    t.run('T.token = "另一次登入"'); t.rpc.clear();
    wait.resolve(reply); await job; await t.flush();
    assert.deepEqual([t.toasts(), t.rpc.names(), t.run("JSON.stringify(T.priv.my_notes)")], [[], [], "{}"], act);
    assert.equal(t.run("!!(T.noteEdit || T.memoEdit)"), true, act + "：正在編輯的還在");
  }
  // 沒有按鈕的舊動作 regroup：同樣用按下當時的登入比對
  const { t } = await teacher({ lesson: 1, page: "1-6" });
  t.run('document.body.insertAdjacentHTML("beforeend", \'<textarea id="regroup"></textarea>\')');
  t.$("#regroup").value = "1 2 3\n4 5 6";
  const release = hold(null, t);
  const job = t.act("regroup"); await t.flush();
  assert.equal(t.rpc.of("lesson_teacher_update").length, 1);
  t.run('T.token = "另一次登入"'); t.rpc.clear();
  await release({ ok: true, rev: 9 }); await job;
  assert.deepEqual([t.toasts(), t.rpc.names()], [[], []]);
});

test("老師・按下之後登出：寫入的回應回來不提示、不重抓，停在登入畫面", async () => {
  for (const reply of [undefined, SERVER, { ok: false, error: "CONFLICT" }, NETWORK]) {
    const { room, t } = await teacher({ page: "1-6" });
    const release = hold(room, t), job = press(t, MAIN);
    await t.flush();
    t.run("logout()"); t.rpc.clear();
    await release(reply); await job;
    assert.deepEqual([t.toasts(), t.rpc.names(), t.run("T.busy")], [[], [], false]);
    assert.ok(t.$("#pin"));
  }
});

/* ========== 老師：停用的、不認得的 ========== */
test("老師・停用的按鈕：就算點擊送到了也不做事，也不算按過", async () => {
  const { t, writes } = await teacher({ page: "1-1" });
  const prev = t.$(DOCK + '[aria-label^="上一頁"]');
  assert.equal(prev.disabled, true);
  prev.dataset.v = "1-3";
  await t.fire(prev, "click"); await t.fire(prev.querySelector("small"), "click");
  assert.equal(writes().length, 0);
  assert.equal(t.run("T.actionAfter"), 0);
});

test("老師・點到按鈕裡的圖示或文字，和點到按鈕一樣；點到空白處沒事", async () => {
  const { t, state, writes } = await teacher();
  await t.click(DOCK + ".nb-status strong"); await t.click(".nb-title h1");
  assert.equal(writes().length, 0);
  await t.click(MAIN + " i");
  assert.equal(state().pages["1-3"].step, 1);
  await t.click(MAIN + " span"); // 底部固定列的防連按也認得裡面的元素
  assert.equal(writes().length, 1);
});

test("老師・不認得的動作：不做事、不報錯、不送請求（控制台、投影、清單、登入畫面都一樣）", async () => {
  const login = await teacher({ search: "" }); login.t.run("logout()"); login.t.rpc.clear();
  for (const { t } of [await teacher(), await teacher({ mode: "screen" }), await teacher({ search: "" }), login]) {
    const html = t.html();
    for (const act of STRANGE) { await t.act(act, "1"); await t.act(act, "1", { within: ".nb-dock" }); }
    assert.equal(t.html(), html);
    assert.deepEqual([t.rpc.names(), t.toasts(), t.dialogs], [[], [], []]);
  }
});

test("老師・示範工具（DEMO_TOOLS）只在本機預覽才有：沒有時照常畫、照常按；有的話畫在同一頁", async () => {
  const { t, state } = await teacher();
  assert.equal(t.run("typeof DEMO_TOOLS"), "undefined");
  await t.click(MAIN);
  assert.equal(state().pages["1-3"].step, 1);
  t.run('window.DEMO_TOOLS = { panel: p => `<p id="demo-here">${p.id}</p>` }; render(true)');
  assert.equal(t.text("#demo-here"), "1-3");
});

/* ========== 學生：停用的、連按 ========== */
const student = async ({ seat = 1, room, ...o } = {}) => { room = room || classroom({ seats: 6, pageState: { open: true }, ...o }); const s = await openStudent({ room, seat }); s.rpc.clear(); return { room, s }; };
const RUBRIC = { lesson: 11, page: "1-8r", reps: { "1-8r": { 1: 1 } } };
// 這一頁在這台上的作答稿（沒有就 undefined）
const local = (s, page, part = null) => { const hit = Object.entries(s.run("S.local")).find(([k]) => { const x = JSON.parse(k); return x[3] === page && x[4] === part; }); return hit && JSON.parse(JSON.stringify(hit[1])); };

test("學生・停用的按鈕：就算點擊送到了也不做事", async () => {
  const { s } = await student({ lesson: 1, page: "1-2" });
  assert.equal(s.$(btn("send")).disabled, true);
  await s.fire(btn("send"), "click");
  const seat = await openStudent({ lesson: 1, page: "1-2" }); seat.rpc.clear();
  assert.equal(seat.$(btn("join")).disabled, true);
  await seat.fire(btn("join"), "click");
  assert.deepEqual([s.rpc.names(), seat.rpc.names()], [[], []]);
});

test("學生・登入、抽卡、換卡、選產品、排序送出：按下去到有回應之前，再按不會多送", async () => {
  const CARDS = data => ({ lesson: 2, page: "2-7", pageState: { open: true, seg: 1 }, reps: { "2-7a": { 1: 1 } }, responses: data ? [{ page: "2-7", owner: "g1", data }] : [] });
  const sorted = { order: ["規劃", "概念發展", "系統整體設計", "細部設計", "測試修正", "試產量產"], desc: ["A", "B", "C", "D", "E", "F"] };
  const cases = [
    ["join", "lesson_join", async () => { const s = await openStudent({ lesson: 1, page: "1-2" }); await s.type("#seat-in", "2"); return s; }],
    ["draw", "lesson_draw_cards", async () => (await student(CARDS())).s],
    ["swap", "lesson_draw_cards", async () => { const { s } = await student(CARDS({ cards: [1, 2] })); await s.choose("#sw-card", "1"); await s.choose("#sw-reason", "這個情境不會用到這個產品"); return s; }],
    ["groupproduct", "lesson_save", async () => (await student({ lesson: 2, page: "2-6", reps: { "2-6": { 1: 1 } } })).s],
    ["sortsend", "lesson_sort_submit", async () => (await student({ lesson: 1, page: "1-5", reps: { "1-5": { 1: 1 } }, responses: [{ page: "1-5", owner: "g1", data: sorted }] })).s]
  ];
  for (const [act, fn, open] of cases) {
    const s = await open(), wait = deferred();
    s.rpc.once(fn, wait.promise);
    const el = s.$(btn(act)), job = press(s, el);
    await s.flush();
    assert.equal(s.rpc.of(fn).length, 1, act);
    if (act === "sortsend") { // 送出中整塊換成不能按的樣子，沒有送出鈕；另外記著「送出中」，不只靠按鈕
      assert.match(s.text(), /送出中…/); assert.equal(s.$(btn(act)), null);
      await s.act("sortsend");
    } else { assert.equal(s.$(btn(act)).disabled, true, act + "：按鈕先鎖住"); await s.fire(btn(act), "click"); }
    await s.fire(el, "click");
    assert.equal(s.rpc.of(fn).length, 1, act + "：再按不多送");
    wait.resolve(NETWORK); await job; await s.flush();
    assert.equal(s.$(btn(act)).disabled, false, act + "：失敗後可以再按");
  }
});

/* ========== 學生：沒在上課中 ========== */
const ANSWER_ACTS = ["linger", "passgo", "passkeep", "passtake", "unlinger", "copy", "tool", "vote", "send", "sendpart", "pick", "unpick", "sortsend", "jv", "prod", "glove", "glovec", "groupproduct",
  "unused", "draw", "swap", "addneed", "src", "aidel", "hand", "aij", "tri", "pickl", "pickc", "flip", "wsqc", "wsqo", "wsqou", "star", "ncpick", "ncchk", "svr", "svc", ...STRANGE];
const ANSWER_BINDS = ["swap", "wall", "sortdesc", "jbasis", "jto", "jrew", "f", "fb", "voice", "need", "airaw", "triwhy", "wsq", "wsqsp", "rsug", "svt", "fsrc", "ncsug", "pickwhy", "沒有這個欄位"];

test("學生・還沒進到課堂（輸入代碼、選座號、等老師確認、連線中、等開課）：作答的按鈕和欄位都不動", async () => {
  const phases = {
    code: async () => { const s = createEnv({ page: "student" }); await s.flush(); return s; },
    seat: () => openStudent({ lesson: 1, page: "1-2" }),
    pending: () => { const room = classroom({ lesson: 1, page: "1-2" }); room.join("device-2", 2, "pending"); return openStudent({ room, seat: 2, join: false }); },
    loading: async () => { const s = createEnv({ page: "student", search: "?c=1234", before(e) { e.rpc.on("lesson_poll", NETWORK); } }); await s.flush(); return s; },
    waitclass: async () => { const s = createEnv({ page: "student", search: "?k=7A", before(e) { e.rpc.on("lesson_find", { ok: true, code: null }); } }); await s.flush(); return s; }
  };
  for (const [phase, open] of Object.entries(phases)) {
    const s = await open();
    assert.equal(s.run("S.phase"), phase);
    s.rpc.clear();
    const html = s.html();
    s.run('document.body.insertAdjacentHTML("beforeend", \'<input id="loose">\')');
    for (const act of ANSWER_ACTS) await s.act(act, "1", { data: { i: "0", k: "x", page: "1-1", part: "needs", r: "1", n: "規劃", t: "glove" } });
    for (const bind of ANSWER_BINDS) { s.$("#loose").dataset.bind = bind; await s.type("#loose", "字"); }
    assert.equal(s.html(), html, phase);
    assert.deepEqual([s.rpc.names(), s.toasts(), s.dialogs, s.run("JSON.stringify([S.local, S.linger])")], [[], [], [], "[{},null]"], phase);
  }
});

test("學生・還沒進到課堂時，登入前的動作照常：下一步、換代碼、點座號、登入", async () => {
  const room = classroom({ lesson: 1, page: "1-2", seats: 6 });
  const s = await openStudent({ room, search: "" });
  assert.equal(s.run("S.phase"), "code");
  await s.type("#code-in", "12a34");
  assert.equal(s.$("#code-in").value, "1234");
  await s.click(btn("code"));
  assert.equal(s.run("S.phase"), "seat");
  await s.click(btn("changecode"));
  assert.equal(s.run("S.phase"), "code");
  await s.type("#code-in", "1234"); await s.click(btn("code"));
  await s.click(btn("chooseseat", 4));
  assert.equal(s.$("#seat-in").value, "4");
  await s.click(btn("join"));
  assert.deepEqual([s.run("S.phase"), s.run("S.seat")], ["active", 4]);
});

test("學生・「重新整理」任何時候都有反應；斷網時改成重新連一次，不整頁重整", async () => {
  const { s } = await student({ lesson: 1, page: "1-2" });
  await s.act("reload");
  assert.equal(s.location.reloads, 1);
  assert.deepEqual(s.rpc.names(), []);
  s.window.navigator.onLine = false;
  await s.act("reload");
  assert.equal(s.location.reloads, 1);
  assert.deepEqual(s.rpc.names(), ["lesson_poll"]);
});

test("學生・課後頁沒有輸入代碼的畫面：「下一步」「換代碼」送到了也不做事", async () => {
  const s = createEnv({
    page: "student", search: "#p=KEY", localStorage: { "lesson-class": "7A" }, scripts: { transform: (file, src) => file === "js/makeup.js" ? src.replace("pass: false", "pass: true") : src },
    before(e) { e.rpc.on("lesson_pass_open", () => ({ ok: true, now: e.now(), seat: 5, group: 2, until: e.now() + 86400000, pages: null, writable: [], absent: true, mine: [], grp: [], voices: [],
      session: { lesson: 1, label: "測試班", seats: 6, groups: { 5: 2 }, state: { draftId: "d", page: "1-9", pages: {} }, rev: 1 } })); }
  });
  await s.flush(); await s.flush();
  assert.equal(s.run("S.phase"), "active");
  s.rpc.clear(); s.run('S.codeInput = "9999"');
  const html = s.html();
  await s.act("code"); await s.act("changecode");
  assert.deepEqual([s.run("S.phase"), s.run("CODE"), s.html() === html, s.rpc.names()], ["active", "pass", true, []]);
  assert.equal(s.storage.local.getJSON("lesson-class"), "7A", "平常上課用的班級代號還在");
});

/* ========== 學生：換人、換題後的舊回應 ========== */
test("學生・按了抽卡、換卡、選產品之後老師重設這一頁，或換人登入：失敗的回應不再提示，也不多查一次；只是換頁就照樣提示", async () => {
  const cards = data => ({ lesson: 2, page: "2-7", pageState: { open: true, seg: 1 }, reps: { "2-7a": { 1: 1 } }, responses: data ? [{ page: "2-7", owner: "g1", data }] : [] });
  const cases = [
    ["draw", "lesson_draw_cards", cards()], ["swap", "lesson_draw_cards", cards({ cards: [1, 2] })],
    ["groupproduct", "lesson_save", { lesson: 2, page: "2-6", reps: { "2-6": { 1: 1 } } }]
  ];
  const changes = {
    重設: async (room, s, page) => { room.patch(st => { st.pages[page].resetAt = 1; }); await s.tick(1500); },
    換人: async (room, s) => { room.devices.length = 0; await s.tick(1500); assert.equal(s.run("S.phase"), "seat"); }, // 老師把這台登出
    換頁: async (room, s) => { room.setPage("2-9a", { open: true }); await s.tick(1500); }
  };
  for (const [act, fn, o] of cases) for (const [name, change] of Object.entries(changes)) {
    const { room, s } = await student(o);
    if (act === "swap") { await s.choose("#sw-card", "1"); await s.choose("#sw-reason", "這個情境不會用到這個產品"); }
    const wait = deferred(); s.rpc.once(fn, wait.promise);
    const job = press(s, btn(act)); await s.flush();
    await change(room, s, o.page); s.rpc.clear();
    wait.resolve(NETWORK); await job; await s.flush();
    assert.deepEqual([s.toasts().length, s.rpc.names()], name === "換頁" ? [1, ["lesson_poll"]] : [0, []], act + "・" + name);
  }
});

test("學生・按了登入，回應還沒到就換一個課堂代碼：舊回應不會登入，也不顯示登入失敗", async () => {
  for (const reply of [{ ok: true, status: "active", seat: 2 }, NETWORK]) {
    const s = await openStudent({ lesson: 1, page: "1-2" });
    await s.type("#seat-in", "2"); await s.blur();
    const wait = deferred(); s.rpc.once("lesson_join", wait.promise);
    const job = press(s, btn("join")); await s.flush();
    await s.click(btn("changecode")); s.rpc.clear();
    wait.resolve(reply); await job; await s.flush();
    assert.deepEqual([s.run("S.phase"), s.run("S.msg"), s.rpc.names()], ["code", "", []]);
  }
});

/* ========== 學生：不認得的動作與欄位、作答稿的預設值 ========== */
test("學生・不認得的動作：不報錯、不送請求、畫面不變；但作答稿的預設值照樣補上（和認得的一樣）", async () => {
  for (const act of STRANGE) {
    const { s } = await student(RUBRIC);
    s.run("S.local = {}");
    const html = s.html();
    await s.act(act, "1", { data: { i: "0" } });
    assert.deepEqual(local(s, "1-8r"), { stars: [0, 0, 0] }, act);
    assert.equal(s.html(), html);
    await s.tick(900);
    assert.deepEqual(s.rpc.of("lesson_save"), [], act);
    assert.deepEqual(s.toasts(), []);
  }
  // 排順序、判斷計畫、心聲卡的預設值
  const cases = [
    [{ lesson: 11, page: "1-5p" }, { order: [null, null, null, null, null, null] }],
    [{ lesson: 1, page: "1-5", reps: { "1-5": { 1: 1 } } }, { order: [null, null, null, null, null, null], desc: ["", "", "", "", "", ""] }],
    [{ lesson: 1, page: "1-7", reps: { "1-7": { 1: 1 } } }, { rows: [{}, {}, {}, {}, {}, {}] }],
    [{ lesson: 2, page: "2-6", state: { products: { 1: "水壺" } } }, { product: "水壺", customProduct: false }]
  ];
  for (const [o, expected] of cases) {
    const { s } = await student(o);
    s.run("S.local = {}");
    await s.act("沒有這個動作");
    assert.deepEqual(local(s, o.page), expected, o.page);
  }
});

test("學生・回到補做的頁、複製、工具頁的按鈕：不碰作答稿", async () => {
  for (const act of ["linger", "unlinger", "copy", "tool"]) {
    const { s } = await student(RUBRIC);
    s.run("render = () => {}; S.local = {}"); // 重畫本來就會讀作答稿，這裡只看按鈕自己
    await s.act(act, null, { data: { page: "1-8r", text: "問法" } });
    assert.equal(local(s, "1-8r"), undefined, act);
    assert.deepEqual(s.rpc.of("lesson_save"), []);
  }
});

test("學生・不認得的欄位：不報錯，作答稿照樣排進自動存檔；沒有標欄位的輸入框不理", async () => {
  for (const bind of ["沒有這個欄位", "constructor", "toString", "__proto__"]) {
    const { s } = await student(RUBRIC);
    s.run('document.body.insertAdjacentHTML("beforeend", \'<input id="loose">\')');
    await s.type("#loose", "字"); await s.tick(900);
    assert.deepEqual(s.rpc.of("lesson_save"), [], "沒有標欄位");
    s.$("#loose").dataset.bind = bind;
    await s.type("#loose", "字"); await s.tick(900);
    assert.deepEqual(s.rpc.of("lesson_save").map(a => [a.p_page, a.p_part, a.p_value, a.p_send]), [["1-8r", null, { stars: [0, 0, 0] }, false]], bind);
  }
});

test("學生・需求、AI 回答、互診建議自己存自己那一部分：只存一次，不會又把整頁存一份", async () => {
  const cases = [
    ["need", { lesson: 2, page: "2-7", pageState: { open: true, seg: 2 }, reps: { "2-7a": { 1: 1 }, "2-7b": { 1: 1 } } }, "#n-0-who", "needs", [{ who: "字" }, {}, {}]],
    ["airaw", { lesson: 2, page: "2-8", ai: { 1: 1 }, reps: { "2-8": { 1: 1 } } }, "#ai-raw", "ai", { raw: "字", lines: ["字"] }],
    ["ncsug", { lesson: 12, page: "2-7x", reps: { "2-7x": { 1: 1 } } }, "#nc-sug", "check", { suggest: "字" }]
  ];
  for (const [bind, o, sel, part, value] of cases) {
    const { s } = await student(o);
    // 整頁那一份如果也被動到，會多排一個 0.9 秒的自動存檔
    await s.type(sel, "字");
    assert.equal(s.timers.count(900), 1, bind);
    await s.tick(900);
    assert.deepEqual(s.rpc.of("lesson_save").map(a => [a.p_part, a.p_value]), [[part, value]], bind);
  }
});

test("學生・打字時不換掉輸入框，只更新送出鈕；下拉選單選了就重畫", async () => {
  const { s } = await student({ lesson: 1, page: "1-2" });
  const box = s.$("#w-1-2");
  await s.type(box, "門把太滑");
  assert.equal(s.$("#w-1-2"), box);
  assert.equal(s.$(btn("send")).disabled, false);
  const form = (await student({ lesson: 12, page: "2-12", reps: { "2-12": { 1: 1 } } })).s;
  const list = form.$("#f-s0");
  await form.choose(list, "other");
  assert.notEqual(form.$("#f-s0"), list, "重畫過，換成新的下拉選單");
  assert.equal(form.$("#f-s0").value, "other");
});
