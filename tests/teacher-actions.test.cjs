/* 老師控制台每一顆按鈕、欄位「按下去做了什麼」（js/teacher-actions.js 的動作表，和 js/teacher.js 的 input／change 處理）。
   6-8 要把 click 的 switch 改成動作表、之後拆檔；這裡把原本沒有測試保護的動作逐一補上，改寫前後都要全過。
   每一條看：送出的請求和參數（或改到的課堂狀態）、畫面上看得到的結果、失敗時的提示。
   已經有測試的動作不重複寫：開放／結束／公布／換頁／步驟（teacher-console、teacher-write-retry）、出缺席（attendance）、
   重設與封存（teacher-quick-wins、teacher-data-overview）、補課與補交（makeup-teacher）、學習紀錄（records）。
   newform、create（含 data-bind="form"）、regroup 這幾個舊動作畫面上已經沒有按鈕，用 env.act 直接送，只確認結果不變。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { classroom, openTeacher, deferred } = require("./helpers/env.cjs");

const SERVER = { ok: false, error: "SERVER" };
/* 開一間課堂和老師控制台。預設第 11 節（新版第 1 節）、6 個座號兩組。t.rpc 從畫面畫好之後才開始記 */
async function open({ room, mode, search, before, random, localStorage, ...o } = {}) {
  room = room || classroom({ lesson: 11, page: "1-6", pageState: {}, seats: 6, ...o });
  const t = await openTeacher({ room, mode, search, random, localStorage, before });
  t.rpc.clear();
  return {
    room, t,
    state: () => room.session.state,
    page: (id = room.session.state.page) => room.session.state.pages[id],
    writes: () => t.rpc.of("lesson_teacher_update").filter(a => a.p_state),
    tab: v => t.click(`.t-tabs [data-act="tab"][data-v="${v}"]`),
    // 底部固定列按完要隔一下才收下一次
    dock: async sel => { await t.tick(700); await t.click(".nb-dock " + sel); }
  };
}
const btn = (act, v) => `[data-act="${act}"]` + (v === undefined ? "" : `[data-v="${v}"]`);
const pressed = (t, sel) => t.$(sel).getAttribute("aria-pressed");
const lastToast = t => t.toasts().at(-1);
// 班級清單（網址沒帶課堂編號）
const openList = (o = {}) => open({ search: "", ...o });
// 還沒登入的這台電腦
const openLogin = (o = {}) => openList({ localStorage: { "lesson-teacher-token": null }, ...o });
// 下載的檔案內容
const catchFiles = t => { const files = []; t.window.URL = class extends URL { static createObjectURL(blob) { files.push(blob); return "blob:test"; } static revokeObjectURL() {} }; return files; };

/* ---------- 上課流程 ---------- */
test("上課計時：開始、重新計時、停止", async () => {
  const { t, state, writes } = await open();
  await t.click({ text: "開始上課計時" });
  assert.equal(state().classStart, t.now());
  assert.match(t.text(), /已上 0 分/);
  await t.tick(90000);
  await t.click({ text: "從現在重新計時" });
  assert.equal(state().classStart, t.now());
  await t.click({ text: "停止計時" });
  assert.equal(state().classStart, null);
  assert.ok(t.button("開始上課計時"));
  assert.equal(writes().length, 3);
});

test("學生網址接在別堂：按「改接到這堂」一定改接，成功後提示不見", async () => {
  const room = classroom({ lesson: 11, page: "1-6", state: { classKey: "班級代號" } });
  room.handlers.lesson_teacher_live = a => a.p_mode === "force"
    ? { ok: true, key: "班級代號", active: true, claimed: true, mine: true, code: "1234", lesson: 11, busy: false, online: 0 }
    : { ok: true, key: "班級代號", active: true, claimed: false, mine: false, code: "9999", lesson: 12, busy: true, online: 3 };
  const { t } = await open({ room });
  assert.match(t.text(), /學生網址現在接到另一堂/);
  await t.click({ text: "改接到這堂" });
  assert.deepEqual(t.rpc.last("lesson_teacher_live"), { p_token: "teacher-token", p_id: "session-test", p_mode: "force" });
  assert.equal(lastToast(t), "學生網址已改接到這堂課");
  assert.doesNotMatch(t.text(), /學生網址現在接到另一堂/);
});

test("看圖的哪一格：存成數字，按到的那一格標成已選", async () => {
  const { t, page, dock } = await open({ page: "1-1a" });
  assert.equal(pressed(t, btn("panel", 0)), "true");
  await dock(btn("panel", 1));
  assert.deepEqual(page(), { panel: 1 });
  assert.equal(pressed(t, btn("panel", 1)), "true");
  assert.equal(pressed(t, btn("panel", 0)), "false");
});

test("換圖：按一下顯示、再按一下換回原本的圖", async () => {
  const { t, page, dock } = await open({ page: "1-1d" });
  const normal = t.text(btn("reveal2"));
  assert.match(normal, /^顯示/);
  await dock(btn("reveal2"));
  assert.equal(page().reveal2, true);
  assert.equal(t.text(btn("reveal2")), "換回原本的圖");
  await dock(btn("reveal2"));
  assert.equal(page().reveal2, false);
  assert.equal(t.text(btn("reveal2")), normal);
});

test("倒數：設定、清除後關掉面板；沒有成功就留著面板並提示", async () => {
  const { t, state } = await open();
  const sheet = () => t.click(btn("sheet", "timer"));
  await sheet();
  await t.click(btn("timer", 60));
  assert.deepEqual(state().timer, { end: t.now() + 60000, total: 60 });
  assert.equal(t.$(".nb-sheet"), null);
  await sheet();
  t.rpc.once("lesson_teacher_update", SERVER);
  await t.click(btn("timer", 0));
  assert.equal(lastToast(t), "沒有成功，請再按一次（SERVER）");
  assert.ok(t.$(".nb-sheet"), "面板還開著，可以再按一次");
  assert.equal(state().timer.total, 60);
  await t.click(btn("timer", 0));
  assert.equal(state().timer, null);
  assert.equal(t.$(".nb-sheet"), null);
});

test("加時間：從原本的截止時間往後加並關掉面板；沒有成功就留著面板", async () => {
  const { t, state } = await open();
  await t.click(btn("sheet", "timer"));
  t.rpc.once("lesson_teacher_update", SERVER);
  await t.click(btn("extend", 30));
  assert.ok(t.$(".nb-sheet"));
  assert.equal(state().timer, undefined);
  await t.click(btn("extend", 30));
  assert.equal(t.$(".nb-sheet"), null);
  const { end } = state().timer;
  assert.equal(end, t.now() + 30000);
  await t.tick(5000);
  await t.click(btn("sheet", "timer"));
  await t.click(btn("extend", 60));
  assert.deepEqual(state().timer, { end: end + 60000, total: 90 });
});

test("角色卡：切到第二段，再切回第一段", async () => {
  const { t, page, dock } = await open({ lesson: 12, page: "2-7" });
  assert.equal(pressed(t, btn("seg", 1)), "true");
  await dock(btn("seg", 2));
  assert.equal(page().seg, 2);
  assert.equal(pressed(t, btn("seg", 2)), "true");
  await dock(btn("seg", 1));
  assert.equal(page().seg, 1);
});

test("放大某一組到投影：按一下放大、換一組、再按同一組就收回", async () => {
  const { t, page, dock } = await open({ page: "1-8" });
  await dock(btn("focus", 2));
  assert.equal(page().focus, 2);
  assert.equal(pressed(t, btn("focus", 2)), "true");
  await dock(btn("focus", 1));
  assert.equal(page().focus, 1);
  await dock(btn("focus", 1));
  assert.equal(page().focus, null);
  assert.equal(pressed(t, btn("focus", 1)), "false");
});

test("手套挑戰的「活動操作」：直接按第二輪，換人、換階段、開始倒數", async () => {
  const { t, page, state } = await open({ lesson: 12, page: "2-2" });
  await t.click(".nb-extra " + btn("glove", "r2"));
  const x = page();
  assert.deepEqual([x.open, x.ended, x.round, x.phase, x.published], [true, false, 2, "r2", false]);
  assert.deepEqual(Object.keys(x.ops[2]), ["1", "2"]);
  assert.deepEqual(state().timer, { end: t.now() + 45000, total: 45 });
});

test("工具頁自己的按鈕交給那個工具處理，其他頁按了不做事", async () => {
  const { t, page } = await open({ lesson: 801, page: "e1-sort", pageState: { open: true } });
  t.run('globalThis.__got = []; toolOf(curP()).teacherClick = async (p, el, api) => { __got.push([p.id, el.dataset.op, api === TAPI]); await api.patchState(s => { api.pg(s, p.id).mark = 1; }); };');
  await t.act("tool", null, { data: { op: "試按" } });
  assert.deepEqual(JSON.parse(t.run("JSON.stringify(__got)")), [["e1-sort", "試按", true]]);
  assert.equal(page().mark, 1);
  const other = await open();
  await other.t.act("tool");
  assert.deepEqual(other.t.rpc.calls, []);
});

test("面板的關閉、分頁、提詞下一句都只在這台，不送出東西", async () => {
  const { t } = await open({ priv: { notes: { "1-6": ["第一句", "第二句"] } } });
  await t.click(btn("sheet", "menu"));
  assert.match(t.text(".nb-sheet"), /課程目錄/);
  await t.click('.nb-sheet [aria-label="關閉"]');
  assert.equal(t.$(".nb-sheet"), null);
  await t.click(btn("cue", 1));
  assert.equal(t.text(".nb-cue"), "第二句");
  await t.click(btn("sheet", "timer"));
  await t.click('.t-tabs [data-act="tab"][data-v="groups"]');
  assert.equal(pressed(t, '.t-tabs [data-v="groups"]'), "true");
  assert.equal(t.$(".nb-sheet"), null, "換分頁時面板一起收起來");
  await t.click('.t-tabs [data-act="tab"][data-v="class"]');
  assert.equal(t.$(".nb-sheet"), null);
  assert.deepEqual(t.rpc.calls, []);
});

test("作答中要換頁的面板按「留在本頁」：之後不能再用舊的那顆收票換頁", async () => {
  const { t, state } = await open({ pageState: { open: true } });
  await t.click(btn("sheet", "menu"));
  await t.click(".nb-sheet .plist " + btn("go", "1-7"));
  assert.match(t.text(".nb-sheet"), /將前往 1-7/);
  await t.click({ text: "留在本頁" });
  assert.equal(t.$(".nb-sheet"), null);
  await t.act("endgo", "1-7");
  assert.equal(state().page, "1-6");
  assert.equal(state().pages["1-6"].open, true);
});

/* ---------- 會不會等伺服器回應 ----------
   原本不等的（按了就算處理完）和會等的，改寫後都要一樣：多等或少等，後面接著做的事順序就變了 */
test("哪些動作會等回應、哪些不等，和原本一樣", async () => {
  const { t } = await open({ lesson: 12, page: "2-8", pageState: { open: true }, state: { sketch: null, pages: { "2-8": { open: true }, "sk-1": { title: "舊的" } } } });
  const held = async (act, v, opt = {}) => {
    const wait = deferred(); let done = false;
    t.rpc.clear(); t.rpc.once(opt.rpc || "lesson_teacher_update", wait.promise);
    const job = t.act(act, v, opt).then(() => { done = true; });
    await t.flush(); await t.flush();
    const early = done;
    assert.equal(t.rpc.calls.length, 1, act + " 要送出一次");
    wait.resolve(SERVER); await job; await t.flush();
    return early;
  };
  const noWait = [["classstart", "1"], ["step", "1"], ["pager", "1"], ["panel", "1"], ["reveal2"], ["glove", "r1"], ["seg", "2"], ["focus", "1"],
    ["pick", null, { data: { g: "1" } }], ["pickhelp"], ["pickclear"], ["qfocus", "題"], ["qdone", "題"], ["hold", null, { data: { g: "1" } }],
    ["focusfree"], ["focusshow", "seat"], ["focusoff", "1"], ["focuslog", null, { rpc: "lesson_teacher_focus" }], ["memoshow", "1"]];
  for (const [act, v, opt] of noWait) assert.equal(await held(act, v, opt), true, act + " 不等回應");
  const waits = [["open"], ["confirmend"], ["reopen"], ["publish"], ["timer", "30"], ["extend", "30"], ["skopen"], ["skshow", "sk-1"],
    ["setatt", "1", { data: { on: "" } }], ["hide", "1", { data: { o: "p1" }, rpc: "lesson_teacher_write" }]];
  t.rpc.on("lesson_teacher_write", SERVER);
  for (const [act, v, opt] of waits) assert.equal(await held(act, v, opt), false, act + " 要等回應");
  // 換頁：不在作答中才會直接換
  t.run('T.session.state.pages["2-8"].open = false');
  assert.equal(await held("go", "2-9a"), false, "go 要等回應");
  t.run('T.session.state.pages["2-8"].open = true; T.jumpTo = "2-9a"');
  assert.equal(await held("endgo", "2-9a"), false, "endgo 要等回應");
});

/* ---------- 帳號與課堂清單 ---------- */
test("老師登入：送出 PIN 和這台的資料，成功就記住並打開課堂清單", async () => {
  const { t } = await openLogin();
  await t.type("#pin", "24681357");
  await t.click({ text: "登入" });
  const sent = t.rpc.last("lesson_teacher_login");
  assert.deepEqual(sent, { p_pin: "24681357", p_label: "Chromebook・Chrome", p_shared: false, p_device: t.storage.local.getJSON("lesson-teacher-device") });
  assert.equal(t.storage.local.getJSON("lesson-teacher-token"), "teacher-token");
  assert.equal(t.storage.session.getItem("lesson-teacher-token"), null);
  assert.match(t.text(), /我的班級/);
  assert.doesNotMatch(t.text(), /PIN 不到 8 碼/);
  await t.click({ text: "登出" });
  assert.equal(t.$("#pin").value, "", "PIN 不留在畫面上");
});

test("登入時勾「教室公用電腦」：只存在這次開的瀏覽器；PIN 太短會提醒", async () => {
  const { t } = await openLogin();
  t.rpc.on("lesson_teacher_login", { ok: true, token: "teacher-token", weak: true });
  await t.check('[data-bind="sharedpc"]');
  assert.equal(t.storage.local.getJSON("lesson-shared-pc"), true);
  await t.type("#pin", "2468");
  await t.click({ text: "登入" });
  assert.equal(t.rpc.last("lesson_teacher_login").p_shared, true);
  assert.equal(t.storage.local.getItem("lesson-teacher-token"), null);
  assert.equal(t.storage.session.getJSON("lesson-teacher-token"), "teacher-token");
  assert.equal(t.storage.local.getJSON("lesson-weak-pin"), true);
  assert.match(t.text(), /目前的 PIN 不到 8 碼/);
  await t.click({ text: "登出" });
  assert.equal(t.$('[data-bind="sharedpc"]').checked, true, "下次登入還是勾著");
  await t.check('[data-bind="sharedpc"]', false);
  assert.equal(t.storage.local.getJSON("lesson-shared-pc"), false);
});

test("登入失敗：PIN 不對、這台被鎖、全部被鎖，說明各不相同", async () => {
  const { t } = await openLogin();
  const tryPin = async reply => { t.rpc.once("lesson_teacher_login", reply); await t.type("#pin", "1111"); await t.click({ text: "登入" }); return t.text(".banner"); };
  assert.equal(await tryPin({ ok: false, error: "BAD_PIN" }), "PIN 不對。");
  assert.equal(await tryPin(undefined), "PIN 不對。");
  const until = new Date(t.now() + 150000).toISOString();
  assert.equal(await tryPin({ ok: false, error: "LOCKED", until }), "這台錯太多次，請約 3 分鐘後再試。");
  assert.equal(await tryPin({ ok: false, error: "LOCKED" }), "這台錯太多次，請約 5 分鐘後再試。");
  assert.equal(await tryPin({ ok: false, error: "LOCKED", until: new Date(t.now() - 1000).toISOString() }), "這台錯太多次，請約 1 分鐘後再試。");
  assert.match(await tryPin({ ok: false, error: "LOCKED", scope: "all", until }), /^有人一直打錯 PIN，登入暫停約 3 分鐘。/);
  assert.equal(t.storage.local.getJSON("lesson-teacher-token"), null);
  await t.type("#pin", "24681357");
  await t.click({ text: "登入" });
  await t.click({ text: "登出" });
  assert.equal(t.$(".banner"), null, "成功登入後，先前的說明不再出現");
});

test("登入成功後不等課堂清單讀完", async () => {
  const { t } = await openLogin();
  const wait = deferred();
  t.rpc.once("lesson_teacher_sessions", wait.promise);
  await t.type("#pin", "24681357");
  await t.click({ text: "登入" });
  assert.ok(t.$("#pin"));
  wait.resolve([]); await t.flush();
  assert.match(t.text(), /我的班級/);
});

test("登出：回到登入畫面、清掉登入憑證，不再輪詢", async () => {
  const { t } = await openList();
  await t.click({ text: "登出" });
  assert.ok(t.$("#pin"));
  assert.equal(t.storage.local.getItem("lesson-teacher-token"), null);
  t.rpc.clear();
  await t.tick(5000);
  assert.deepEqual(t.rpc.calls, []);
});

test("回課堂清單：換到不帶課堂編號的網址", async () => {
  const { t, tab } = await open();
  await tab("login");
  await t.click({ text: "回課堂清單" });
  assert.deepEqual(t.location.navigations, ["/teacher.html"]);
});

test("班級 QR Code：用完整的班級分組；舊課沒有班級代號就只提示", async () => {
  const { t, tab } = await open({ state: { classKey: "班級代號", baseGroups: { 1: 1, 2: 1, 3: 2, 4: 2, 5: 3, 6: 3 } } });
  await tab("login");
  await t.click(btn("classqr"));
  assert.match(t.text("#qr-dialog"), /測試班｜班級 QR Code/);
  assert.match(t.text("#qr-dialog"), /3 組 · 共 3 張/);
  assert.ok(t.$("#qr-dialog a").getAttribute("href").endsWith("/index.html?k=" + encodeURIComponent("班級代號")));

  const same = await open({ state: { classKey: "班級代號" } });
  await same.tab("login");
  await same.t.click(btn("classqr"));
  assert.match(same.t.text("#qr-dialog"), /2 組 · 共 2 張/);

  const old = await open();
  await old.tab("login");
  await old.t.click(btn("classqr"));
  assert.equal(old.t.$("#qr-dialog"), null);
  assert.equal(lastToast(old.t), "這堂舊課沒有固定班級代號。請回班級清單建立班級後產生桌卡。");
});

test("更改 PIN：送出新 PIN，成功後重讀裝置清單、拿掉提醒", async () => {
  const { t, tab } = await open({ localStorage: { "lesson-weak-pin": true } });
  await tab("login");
  const change = async (pin, reply) => { t.rpc.once("lesson_teacher_set_pin", reply); await t.type("#newpin", pin); await t.click(btn("setpin")); return lastToast(t); };
  assert.equal(await change("1234", { ok: false, error: "SHORT" }), "PIN 至少 8 碼");
  assert.equal(await change("12345678", { ok: false, error: "WEAK" }), "太好猜了（同一個數字或連號），請換一組");
  assert.equal(await change("24681357", { ok: false, error: "NETWORK" }), "沒有成功");
  assert.equal(await change("24681357", undefined), "沒有成功");
  assert.match(t.text("#d-pin"), /目前的 PIN 不到 8 碼/);
  assert.equal(t.rpc.of("lesson_teacher_tokens_list").length, 0);
  assert.equal(await change("24681357", { ok: true, revoked: 2 }), "已更改 PIN，其他 2 台裝置已登出");
  assert.deepEqual(t.rpc.last("lesson_teacher_set_pin"), { p_token: "teacher-token", p_new: "24681357", p_device: t.storage.local.getJSON("lesson-teacher-device") });
  assert.equal(t.rpc.of("lesson_teacher_tokens_list").length, 1);
  assert.equal(t.storage.local.getJSON("lesson-weak-pin"), false);
  assert.doesNotMatch(t.html(), /目前的 PIN 不到 8 碼/);
  assert.equal(await change("13572468", { ok: true, revoked: 0 }), "已更改 PIN");
});

test("登出其他裝置：一台、全部、自己這台", async () => {
  const room = classroom({ lesson: 11, page: "1-6" });
  room.handlers.lesson_teacher_tokens_list = () => ({ ok: true, items: [{ id: "t1", label: "這台電腦", me: true }, { id: "t2", label: "手機" }, { id: "t3", label: "平板" }] });
  const { t, tab } = await open({ room });
  await tab("login");
  await t.click("#d-devices summary");
  const revoke = async (sel, reply) => { t.rpc.once("lesson_teacher_tokens_revoke", reply); t.rpc.clear(); await t.click(`[data-act="tokrevoke"][data-id="${sel}"]`); return t.rpc.of("lesson_teacher_tokens_list").length; };
  assert.equal(await revoke("t2", { ok: false, error: "SERVER" }), 0);
  assert.equal(lastToast(t), "沒有成功，請再按一次");
  assert.equal(await revoke("t2", { ok: true, count: 1 }), 1, "成功後重讀清單");
  assert.deepEqual(t.rpc.last("lesson_teacher_tokens_revoke"), { p_token: "teacher-token", p_id: "t2" });
  assert.equal(lastToast(t), "已登出那台裝置");
  assert.equal(await revoke("", { ok: true, count: 2 }), 1);
  assert.equal(t.rpc.last("lesson_teacher_tokens_revoke").p_id, null);
  assert.equal(lastToast(t), "已登出其他 2 台裝置");
  assert.equal(await revoke("t1", { ok: true, count: 1 }), 0);
  assert.ok(t.$("#pin"), "登出自己這台就回到登入畫面");
  assert.equal(t.storage.local.getItem("lesson-teacher-token"), null);
});

test("建立班級：選節次會換課，按取消回到班級清單", async () => {
  const { t } = await openList();
  await t.click({ text: "＋ 建立新班級" });
  assert.match(t.text(), /建立班級/);
  assert.equal(pressed(t, btn("flesson", 1)), "true");
  await t.click(btn("flesson", 2));
  assert.equal(pressed(t, btn("flesson", 2)), "true");
  assert.match(t.text(), /帶入第 1 節的產品/);
  await t.click(btn("cancelform"));
  assert.match(t.text(), /我的班級/);
});

test("已儲存的班級改選節次：自動帶入這一班同一版的第 1 節；還沒儲存的班級不帶", async () => {
  const room = classroom({ lesson: 1, page: "1-6" }), mine = { label: "九年 1 班", classKey: "k9", profileId: "c9", active: false };
  room.handlers.lesson_teacher_sessions = () => [{ ...mine, id: "新版那堂", code: "1111", lesson: 11, created_at: "2026-01-04T02:00:00.000Z" }, { ...mine, id: "舊版那堂", code: "2222", lesson: 1, created_at: "2026-01-03T02:00:00.000Z" }];
  room.handlers.lesson_classes = () => [{ id: "c9", label: "九年 1 班", grade: 9, class_no: 1, max_seat: 3, rev: 1, class_key: "k9", roster: [1, 2, 3], groups: { 1: 1, 2: 1, 3: 2 } }];
  const { t } = await openList({ room });
  await t.click({ text: "設定／開課" });
  assert.equal(t.run("T.form.from"), "新版那堂");
  await t.act("flesson", "2");
  assert.deepEqual([t.run("T.form.lesson"), t.run("T.form.from")], [2, "舊版那堂"]);
  await t.act("flesson", "12");
  assert.deepEqual([t.run("T.form.lesson"), t.run("T.form.from")], [12, "新版那堂"]);
  const fresh = await openList({ room });
  await fresh.t.click({ text: "＋ 建立新班級" });
  fresh.t.run('T.form.from = "老師選的"');
  await fresh.t.act("flesson", "2");
  assert.equal(fresh.t.run("T.form.from"), "老師選的", "還沒儲存的班級不自動改");
});

test("沒有按鈕的舊動作 newform、create、data-bind=\"form\"：結果不變", async () => {
  const { t } = await openList();
  await t.act("create");
  assert.deepEqual(t.rpc.calls, [], "沒有開著表單就不做事");
  await t.act("newform");
  assert.match(t.text(), /建立班級/);
  // 舊表單的欄位：打字存進表單，分組不對時「開課」按鈕不能按；下拉選單改了就重畫
  t.run('document.body.insertAdjacentHTML("beforeend", \'<div id="old"><textarea data-bind="form" data-k="groupsText"></textarea><select data-bind="form" data-k="label"><option>甲班</option><option>乙班</option></select><button data-act="create">開課</button></div>\')');
  t.run("T.form.seats = 3");
  await t.type("#old textarea", "1, 2");
  assert.equal(t.run("T.form.groupsText"), "1, 2");
  assert.equal(t.$("#old button").disabled, true);
  await t.type("#old textarea", "1, 2\n3");
  assert.equal(t.$("#old button").disabled, false);
  t.run("globalThis.__mark = app.firstElementChild");
  await t.choose("#old select", "乙班");
  assert.equal(t.run("T.form.label"), "乙班");
  assert.equal(t.$("#cm-label").value, "乙班", "改下拉選單會重畫");
  t.rpc.on("lesson_class_save", SERVER);
  await t.click("#old button");
  assert.equal(t.rpc.last("lesson_class_save").p_profile.label, "乙班");
  assert.match(t.text(), /儲存班級失敗，請稍後再試。/);
});

test("舊動作 regroup：名單不對只提示；成功就更新分組並重新排代表", async () => {
  const { t, room } = await open();
  t.run('document.body.insertAdjacentHTML("beforeend", \'<textarea id="regroup"></textarea>\')');
  await t.type("#regroup", "1, 2\n3, 9");
  await t.act("regroup");
  assert.equal(lastToast(t), "第 2 組有不在班級名單內的座號：9");
  assert.deepEqual(t.rpc.calls, []);
  await t.type("#regroup", "1, 2\n3, 4\n5, 6");
  t.rpc.once("lesson_teacher_update", SERVER);
  await t.act("regroup");
  assert.equal(lastToast(t), "沒有成功");
  assert.equal(t.storage.local.getItem("lesson-roster"), null);
  await t.act("regroup");
  const sent = t.rpc.last("lesson_teacher_update"), groups = { 1: 1, 2: 1, 3: 2, 4: 2, 5: 3, 6: 3 };
  const roles = JSON.parse(t.run(`JSON.stringify(buildRoles(${JSON.stringify(groups)}, 11))`));
  assert.deepEqual(sent, { p_token: "teacher-token", p_id: "session-test", p_rev: null, p_state: null, p_reps: roles.reps, p_ai: roles.ai, p_groups: groups });
  assert.equal(lastToast(t), "已更新分組");
  assert.deepEqual(t.storage.local.getJSON("lesson-roster"), { seats: 6, text: "1, 2\n3, 4\n5, 6" });
  assert.deepEqual(room.session.groups, groups);
  assert.deepEqual(JSON.parse(t.run("JSON.stringify(groupsMap())")), groups, "馬上重讀，畫面用新的分組");
  // 等回應時登出：不提示、不重讀
  const wait = deferred(); t.rpc.once("lesson_teacher_update", wait.promise);
  const job = t.act("regroup"); await t.flush();
  t.run("logout()"); t.rpc.clear(); const n = t.toasts().length;
  wait.resolve({ ok: true, rev: 99 }); await job;
  assert.deepEqual([t.rpc.calls.length, t.toasts().length], [0, n]);
});

/* ---------- 臨時畫板 ---------- */
test("臨時畫板：填標題和題目就開始收，結束後回到原本那一頁，之後可以再拿出來看", async () => {
  const { t, state, page } = await open({ pageState: { open: true, step: 2 } });
  await t.click(btn("sheet", "sketch"));
  await t.type("#sk-title", " 畫電路 ");
  await t.type("#sk-prompt", "把剛剛看到的畫出來");
  t.rpc.once("lesson_teacher_update", SERVER);
  await t.click(btn("skopen"));
  assert.equal(state().sketch, undefined);
  t.run("render(true)");
  assert.equal(t.$("#sk-title").value, " 畫電路 ", "沒有成功時，打好的字還在");
  const at = t.now();
  await t.click(btn("skopen"));
  const id = state().sketch;
  assert.equal(id, "sk-" + at);
  assert.deepEqual([page(id).open, page(id).title, page(id).prompt, page(id).from], [true, "畫電路", "把剛剛看到的畫出來", "1-6"]);
  assert.deepEqual(page("1-6"), { open: true, step: 2 }, "原本那一頁不動");
  assert.equal(lastToast(t), "畫板開了，學生的平板會換成畫板");
  assert.match(t.text(), /臨時畫板 原本在 1-6/);
  // 開著的時候不能再開一張
  await t.act("skopen"); await t.act("skshow", id);
  assert.equal(state().sketch, id);
  await t.tick(700);
  await t.click(".nb-dock " + btn("skend"));
  assert.equal(state().sketch, null);
  assert.equal(page(id).open, false);
  assert.match(t.text(".nb-title"), /1-6/);
  await t.click(btn("sheet", "sketch"));
  assert.equal(t.$("#sk-title").value, "", "開成功之後欄位清空");
  await t.click({ text: "再拿出來看" });
  assert.equal(state().sketch, id);
  assert.equal(page(id).open, false, "再拿出來看不會重新收件");
});

test("沒填標題也能開畫板；登入頁不能開；沒有開著畫板時「結束」不做事", async () => {
  const { t, state, page, writes } = await open();
  await t.act("skend");
  assert.equal(writes().length, 0);
  await t.click(btn("sheet", "sketch"));
  await t.click(btn("skopen"));
  assert.equal(page(state().sketch).title, "手寫畫板");
  const login = await open({ page: "1-0", state: { pages: { "sk-1": { title: "舊的" } } } });
  await login.t.act("skopen"); await login.t.act("skshow", "sk-1");
  assert.equal(login.writes().length, 0);
});

test("Google 雲端硬碟：連結會帶到同意畫面；沒有工具時不做事", async () => {
  const { t, tab } = await open({ before(e) { e.fetch.on("/drive/status", { ok: true, connected: false }); } });
  await tab("data"); await t.flush();
  t.fetch.on("/drive/connect", { ok: true, url: "https://accounts.example.com/同意" });
  await t.click(btn("skdrive", "connect"));
  assert.equal(t.fetch.calls.at(-1).body.token, "teacher-token");
  assert.deepEqual(t.location.navigations, ["https://accounts.example.com/同意"]);
  const n = t.fetch.calls.length;
  t.run("delete TOOLS.sketch");
  await t.act("skdrive", "connect");
  assert.equal(t.fetch.calls.length, n);
});

/* ---------- 點將、Q 牆 ---------- */
const seatIn = (room, ...seats) => { for (const n of seats) room.join("d" + n, n); return room; };
test("點將：只從那一組已登入的人抽，連續抽不會同一位；投影看得到", async () => {
  const room = seatIn(classroom({ lesson: 11, page: "1-3", pageState: {} }), 2, 4, 6);
  const { t, state } = await open({ room, random: 0 });
  await t.click(btn("sheet", "pick"));
  const draw = async g => { await t.click(`[data-act="pick"][data-g="${g}"]`); return state().pick; };
  assert.deepEqual(await draw(2), { page: "1-3", g: 2, seat: 4, at: t.now(), color: null });
  assert.match(t.text(".nb-sheet"), /抽到：第 2 組 4 號/);
  assert.equal((await draw(2)).seat, 6);
  assert.deepEqual([(await draw(1)).seat, state().pick.g], [2, 1]);
  assert.equal((await draw(1)).seat, 2, "那一組只有一個人登入就還是他");
  assert.equal((await draw(0)).seat, 4, "全班也不會連續抽到同一位");
  const s = await openTeacher({ room, mode: "screen" });
  assert.match(s.text(".sc-pick"), /隨機點將\s*第 2 組 4 號/);
});

test("點將：那一組沒有人登入時從整組抽；換頁後可以再抽到同一位", async () => {
  const room = seatIn(classroom({ lesson: 11, page: "1-3", pageState: {}, state: { pick: { page: "1-4", g: 1, seat: 1, at: 1 } } }), 5);
  const { t, state } = await open({ room, random: 0 });
  await t.click(btn("sheet", "pick"));
  assert.ok(!t.$(btn("pickclear")), "別頁抽到的不算這一頁的");
  await t.click('[data-act="pick"][data-g="1"]');
  assert.equal(state().pick.seat, 1);
});

test("點將：公布後可以從選某個顏色、排錯過、一次就對的人抽；沒有人就提示", async () => {
  const room = seatIn(classroom({ lesson: 12, page: "2-9a", pageState: { ended: true, published: true } }), 1, 2, 3);
  room.answer("p2", "2-9a", { c: "red", why: "" }); room.answer("p5", "2-9a", { c: "green", why: "" }); room.answer("p1", "2-9a", { c: "red" }, { sent: false });
  const { t, state, writes } = await open({ room, random: 0 });
  await t.click(btn("sheet", "pick"));
  const colors = t.$$('.nb-sheet [data-act="pick"][data-c]').map(b => b.dataset.c);
  await t.click('[data-act="pick"][data-c="red"]');
  assert.deepEqual([state().pick.seat, state().pick.color], [2, "red"]);
  await t.click('[data-act="pick"][data-c="green"]');
  assert.deepEqual([state().pick.seat, state().pick.g], [5, 2], "選那個顏色的人沒登入，還是抽得到");
  const none = colors.find(c => c !== "red" && c !== "green"), n = writes().length;
  await t.click(`[data-act="pick"][data-c="${none}"]`);
  assert.equal(lastToast(t), "沒有符合的人可以抽");
  assert.equal(writes().length, n);

  const sort = seatIn(classroom({ lesson: 11, page: "1-5", pageState: { ended: true, published: true } }), 1, 4);
  sort.answer("g1", "1-5", {}).attempts = [{ n: 1, orderOk: true, descOk: true, ms: 1000 }];
  sort.answer("g2", "1-5", {}).attempts = [{ n: 1, orderOk: false, descOk: true, ms: 1000 }, { n: 2, orderOk: true, descOk: true, ms: 2000 }];
  const b = await open({ room: sort, random: 0 });
  await b.t.click(btn("sheet", "pick"));
  await b.t.click('[data-act="pick"][data-f="right"]');
  assert.equal(b.state().pick.seat, 1);
  await b.t.click('[data-act="pick"][data-f="wrong"]');
  assert.equal(b.state().pick.seat, 4);
});

test("點將求救：標成求救並倒數 30 秒，已經在倒數就不重設；收起來就從投影拿掉", async () => {
  const { t, state } = await open({ page: "1-3", state: { pick: { page: "1-3", g: 1, seat: 2, at: 1 } } });
  await t.click(btn("sheet", "pick"));
  await t.click(btn("pickhelp"));
  assert.equal(state().pick.help, true);
  assert.deepEqual(state().timer, { end: t.now() + 30000, total: 30 });
  assert.match(t.text(".nb-sheet"), /2 號（求救中）/);
  assert.equal(t.$(btn("pickhelp")).disabled, true);
  await t.click(btn("pickclear"));
  assert.equal(state().pick, null);
  assert.equal(t.$(btn("pickclear")), null);

  const timer = { end: t.now() + 60000, total: 60 };
  const run = await open({ page: "1-3", state: { timer, pick: { page: "1-3", g: 1, seat: 2, at: 1 } } });
  await run.t.click(btn("sheet", "pick"));
  await run.t.click(btn("pickhelp"));
  assert.deepEqual(run.state().timer, timer);
  // 別台剛收起點將：不會出錯，也不會無中生有
  const gone = await open({ page: "1-3" });
  await gone.t.act("pickhelp");
  assert.equal(gone.state().pick, undefined);
});

test("Q 牆：放大一題到投影、再按收回；回答過的打勾、可以取消", async () => {
  const room = classroom({ lesson: 11, page: "1-6q", pageState: {} });
  room.answer("p1", "1-3w", { q1: "為什麼要試產？" }); room.answer("p2", "1-3w", { q1: "量產要多久？" }); room.answer("p3", "1-3w", { q1: "為什麼要試產" });
  const { t, page } = await open({ room });
  const s = await openTeacher({ room, mode: "screen" });
  const row = text => t.$$(".t-sec .it").find(el => el.textContent.includes(text));
  const press = (text, act) => t.click(row(text).querySelector(btn(act)));
  const [a, b] = [row("為什麼要試產").querySelector(btn("qfocus")).dataset.v, row("量產要多久").querySelector(btn("qfocus")).dataset.v];
  await press("為什麼要試產", "qfocus");
  assert.equal(page().focusQ, a);
  assert.equal(row("為什麼要試產").querySelector(btn("qfocus")).textContent, "收回");
  await s.tick(1500);
  assert.match(s.text(".sc-qfocus"), /大家想問\s*為什麼要試產？/);
  await press("量產要多久", "qfocus");
  assert.equal(page().focusQ, b);
  await press("量產要多久", "qfocus");
  assert.equal(page().focusQ, null);
  await press("量產要多久", "qdone");
  await press("為什麼要試產", "qdone");
  assert.deepEqual(page().done, [b, a]);
  assert.equal(row("量產要多久").querySelector(btn("qdone")).textContent, "取消打勾");
  await press("量產要多久", "qdone");
  assert.deepEqual(page().done, [a]);
});

/* ---------- 2-8 的 AI、分組、產品、隱藏不當內容 ---------- */
const AI = { lesson: 12, page: "2-8", pageState: { open: true }, ai: { 1: 1, 2: 4 }, priv: { "2-8": { backup: { 水壺: [["很重", "原因"], ["會漏"]], 書包: [["肩膀痛"]] } } } };
const inGroup = (act, g) => `[data-act="${act}"][data-g="${g}"]`;
test("讓這組暫留在 2-8，再按一次取消", async () => {
  const { t, state } = await open(AI);
  await t.click(inGroup("hold", 2));
  assert.deepEqual(state().hold, { 2: "2-8" });
  assert.equal(t.text(inGroup("hold", 2)), "取消暫留");
  await t.click(inGroup("hold", 1));
  await t.click(inGroup("hold", 2));
  assert.deepEqual(state().hold, { 1: "2-8" });
  assert.equal(t.text(inGroup("hold", 2)), "讓這組暫留在這一頁");
});

test("貼上備用回答：用選到的產品，沒選就用那一組的產品；找不到就提示", async () => {
  const { t, room } = await open({ ...AI, state: { products: { 2: "書包" } } });
  await t.click(inGroup("backup", 2));
  assert.deepEqual(t.rpc.last("lesson_teacher_write"), { p_token: "teacher-token", p_id: "session-test", p_page: "2-8", p_owner: "g2", p_part: "ai",
    p_value: { raw: "肩膀痛", lines: ["肩膀痛"], handed: false, backup: "書包" }, p_set_sent: false, p_hidden: null });
  assert.equal(lastToast(t), "已把「書包」的備用回答貼到第 2 組");
  await t.choose('[data-bind="bkprod"][data-g="2"]', "水壺");
  await t.click(inGroup("backup", 2));
  assert.deepEqual(room.row("2-8", "g2").data.ai, { raw: "很重\n會漏", lines: ["很重", "會漏"], handed: false, backup: "水壺" });
  // 第 1 組沒有產品，用產品清單的第一個，而備用回答裡沒有它
  t.rpc.clear();
  await t.click(inGroup("backup", 1));
  assert.equal(lastToast(t), "找不到這個產品的備用回答");
  assert.deepEqual(t.rpc.calls, []);
  await t.choose('[data-bind="bkprod"][data-g="1"]', "水壺");
  t.rpc.once("lesson_teacher_write", SERVER);
  await t.click(inGroup("backup", 1));
  assert.equal(lastToast(t), "沒有成功，請再按一次");
});

test("老師限定資料還沒讀到時貼備用回答：只提示，不會出錯", async () => {
  const { t } = await open({ ...AI, priv: {} });
  await t.act("backup", null, { data: { g: "1" } });
  assert.equal(lastToast(t), "找不到這個產品的備用回答");
});

test("重新開放 AI 回答區：只把「已交給全組」拿掉，貼上的內容留著", async () => {
  const room = classroom({ seats: 6, ...AI });
  room.answer("g1", "2-8", { ai: { raw: "一\n二", lines: ["一", "二"], handed: true }, judge: { 0: { t: "x" } } }, { sent: false });
  const { t } = await open({ room });
  t.rpc.once("lesson_teacher_write", SERVER);
  await t.click(inGroup("aireopen", 1));
  assert.equal(lastToast(t), "沒有成功，請再按一次");
  await t.click(inGroup("aireopen", 1));
  assert.deepEqual(room.row("2-8", "g1").data, { ai: { raw: "一\n二", lines: ["一", "二"], handed: false }, judge: { 0: { t: "x" } } });
  assert.equal(lastToast(t), "第 1 組的 AI 回答區已重新開放");
  await t.act("aireopen", null, { data: { g: "2" } });
  assert.deepEqual(room.row("2-8", "g2").data.ai, { handed: false });
});

test("換 AI 操作員：只改那一組；沒有成功就提示", async () => {
  const { t, room } = await open(AI);
  await t.choose('[data-bind="aiop"][data-g="2"]', "5");
  assert.deepEqual(t.rpc.last("lesson_teacher_update"), { p_token: "teacher-token", p_id: "session-test", p_rev: null, p_state: null, p_ai: { 1: 1, 2: 5 } });
  assert.equal(lastToast(t), "第 2 組的 AI 操作員改成 5 號");
  assert.equal(JSON.parse(t.run("JSON.stringify(T.session.ai_ops)"))[2], 5);
  t.rpc.once("lesson_teacher_update", SERVER);
  await t.choose('[data-bind="aiop"][data-g="1"]', "3");
  assert.equal(lastToast(t), "沒有成功");
  assert.deepEqual(room.session.ai_ops, { 1: 1, 2: 5 });
});

test("換送出代表：只改那一個活動的那一組", async () => {
  const { t, room } = await open({ page: "1-7", reps: { "1-5": { 1: 2, 2: 5 }, "1-7": { 1: 1, 2: 4 }, "1-8": { 1: 3, 2: 6 }, "1-8r": { 1: 1, 2: 4 } } });
  await t.choose('[data-bind="rep"][data-slot="1-7"][data-g="2"]', "6");
  const reps = { "1-5": { 1: 2, 2: 5 }, "1-7": { 1: 1, 2: 6 }, "1-8": { 1: 3, 2: 6 }, "1-8r": { 1: 1, 2: 4 } };
  assert.deepEqual(t.rpc.last("lesson_teacher_update"), { p_token: "teacher-token", p_id: "session-test", p_rev: null, p_state: null, p_reps: reps });
  assert.equal(lastToast(t), "第 2 組改由 6 號送出");
  t.rpc.once("lesson_teacher_update", SERVER);
  await t.choose('[data-bind="rep"][data-slot="1-7"][data-g="2"]', "5");
  assert.equal(lastToast(t), "沒有成功");
  assert.deepEqual(room.session.reps, reps);
});

test("換手套挑戰操作者：記下是老師指定的，其他組照預覽的人選一起存", async () => {
  const { t, page } = await open({ lesson: 12, page: "2-2" });
  const pick = (g, r) => `[data-bind="gloveop"][data-g="${g}"][data-r="${r}"]`;
  const other = +t.$(pick(1, 1)).value;
  await t.choose(pick(2, 1), "6");
  assert.deepEqual(page().ops, { 1: { 1: other, 2: 6 } });
  assert.deepEqual(page().opsManual, { 1: { 2: true } });
  assert.equal(lastToast(t), "第 2 組第一輪改由 6 號操作");
  await t.choose(pick(1, 1), "3");
  assert.deepEqual(page().opsManual, { 1: { 1: true, 2: true } });
  assert.deepEqual(page().ops[1], { 1: 3, 2: 6 });
  await t.click(".nb-extra " + btn("glove", "reset"));
  await t.choose(pick(1, 2), "2");
  assert.equal(lastToast(t), "第 1 組第二輪改由 2 號操作");
  assert.equal(page().ops[2][1], 2);
  assert.deepEqual(page().opsManual, { 1: { 1: true, 2: true }, 2: { 1: true } });
  t.rpc.once("lesson_teacher_update", SERVER);
  await t.choose(pick(1, 2), "3");
  assert.equal(lastToast(t), "沒有成功");
});

test("隱藏不當內容、恢復顯示：只改要不要顯示，不動內容", async () => {
  const room = classroom({ lesson: 12, page: "2-1", pageState: { open: true } });
  room.answer("p3", "2-1", { text: "不該出現的話" });
  const { t } = await open({ room });
  const s = await openTeacher({ room, mode: "screen" });
  assert.match(s.text(), /不該出現的話/);
  await t.click('[data-act="hide"][data-o="p3"]');
  assert.deepEqual(t.rpc.last("lesson_teacher_write"), { p_token: "teacher-token", p_id: "session-test", p_page: "2-1", p_owner: "p3", p_part: null, p_value: null, p_set_sent: false, p_hidden: true });
  assert.equal(t.text('[data-act="hide"][data-o="p3"]'), "恢復顯示");
  await s.tick(1500);
  assert.doesNotMatch(s.text(), /不該出現的話/);
  await t.click('[data-act="hide"][data-o="p3"]');
  assert.equal(t.rpc.last("lesson_teacher_write").p_hidden, false);
  assert.equal(room.row("2-1", "p3").sent.text, "不該出現的話");
});

test("Gemini 連結：只收 Google 的網址，存進課堂並記在這台；留空就改回一般 Gemini", async () => {
  const { t, state, tab } = await open(AI);
  await tab("groups");
  const save = async url => { await t.type("#gemini-url", url); await t.click(btn("savegemini")); return lastToast(t); };
  assert.equal(await save("https://example.com/gem"), "請貼 gemini.google.com 或 classroom.google.com 開頭的網址");
  assert.deepEqual(t.rpc.calls, []);
  const url = "https://gemini.google.com/gem/abc";
  t.rpc.once("lesson_teacher_update", SERVER);
  assert.equal(await save(url), "沒有成功，請再按一次（SERVER）");
  assert.equal(await save(`  ${url} `), "已儲存 Gemini 連結");
  assert.equal(state().geminiUrl, url);
  assert.equal(t.storage.local.getItem("lesson-gemini-url"), url);
  await t.blur(); t.run("render(true)");
  assert.match(t.text("#d-gemini summary"), /已設定/);
  assert.equal(await save(""), "已改回一般 Gemini");
  assert.equal(state().geminiUrl, "");
});

test("Gemini 連結：這台不能存記錄時，照樣存進課堂", async () => {
  const { t, state, tab } = await open(AI);
  await tab("groups");
  t.storage.local.full = true;
  await t.type("#gemini-url", "https://classroom.google.com/c/1");
  await t.click(btn("savegemini"));
  assert.equal(state().geminiUrl, "https://classroom.google.com/c/1");
});

test("各組產品：一次存所有組，前後空白去掉；沒有成功不說已儲存", async () => {
  const { t, state, tab } = await open({ ...AI, state: { products: { 1: "水壺", 9: "舊的" } } });
  await tab("groups");
  await t.type("#prod-2", " 自動鉛筆 ");
  t.rpc.once("lesson_teacher_update", SERVER);
  await t.click(btn("saveprod"));
  assert.equal(lastToast(t), "沒有成功，請再按一次（SERVER）");
  await t.click(btn("saveprod"));
  assert.deepEqual(state().products, { 1: "水壺", 2: "自動鉛筆", 9: "舊的" });
  assert.equal(lastToast(t), "已儲存產品");
});

/* ---------- 離開提醒 ---------- */
test("這一頁可以離開：只記這一頁，再按取消；勾選框等課堂狀態回來才變", async () => {
  const { t, state } = await open();
  await t.run('patchState(s => { s.focus = null; })');
  const wait = deferred();
  t.rpc.once("lesson_teacher_update", wait.promise);
  await t.click(btn("focusfree"));
  assert.equal(t.$(btn("focusfree")).checked, false, "還沒存好前不先打勾");
  wait.resolve(SERVER); await t.flush();
  assert.equal(t.$(btn("focusfree")).checked, false);
  await t.click(btn("focusfree"));
  assert.deepEqual(state().focus, { free: { "1-6": true } });
  assert.equal(t.$(btn("focusfree")).checked, true);
  await t.click(btn("focusfree"));
  assert.deepEqual(state().focus, { free: {} });
});

test("投影顯示誰離開：換設定、整堂課關閉、再打開", async () => {
  const { t, state } = await open({ state: { focus: null } });
  assert.equal(pressed(t, btn("focusshow", "count")), "true");
  await t.click(btn("focusshow", "seat"));
  assert.deepEqual(state().focus, { show: "seat" });
  assert.equal(pressed(t, btn("focusshow", "seat")), "true");
  await t.click({ text: "關閉這堂課的離開提醒" });
  assert.deepEqual(state().focus, { show: "seat", off: true });
  assert.match(t.text("#d-focus"), /離開提醒/);
  await t.click({ text: "打開離開提醒" });
  assert.deepEqual(state().focus, { show: "seat", off: false });
  const fresh = await open({ state: { focus: null } });
  await fresh.t.click({ text: "關閉這堂課的離開提醒" });
  assert.deepEqual(fresh.state().focus, { off: true });
});

test("離開紀錄：讀取、讀不到的提示、下載 CSV", async () => {
  const room = classroom({ lesson: 11, page: "1-6" });
  const { t, tab } = await open({ room });
  const files = catchFiles(t);
  await tab("data");
  t.rpc.once("lesson_teacher_focus", SERVER);
  await t.click(btn("focuslog"));
  assert.equal(lastToast(t), "讀不到離開紀錄，請再按一次");
  room.handlers.lesson_teacher_focus = () => ({ ok: true, now: t.now(), class_end_ms: null, away: [], log: [
    { seat: 3, page: "1-6", kind: "hidden", free: false, since_ms: t.now() - 60000, end_ms: t.now() - 30000 }] });
  await t.click(btn("focuslog"));
  assert.deepEqual(t.rpc.last("lesson_teacher_focus"), { p_token: "teacher-token", p_id: "session-test", p_log: true });
  assert.match(t.text(), /3 號 離開 1 次・共 30 秒/);
  await t.click(btn("focuscsv"));
  assert.equal(files.length, 1);
  const rows = (await files[0].text()).split("\r\n");
  assert.equal(rows.length, 2);
  assert.match(rows[1], /^3 號,.*,30,1-6,切到別的畫面,否$/);
});

/* ---------- 教師提詞 ---------- */
const NOTES = { priv: { notes: { "1-6": ["第一句", "第二句"] } } };
const noteTexts = t => t.$$('.nb-sheet [data-bind="note"]').map(el => el.value);
test("編輯提詞：改字、換顏色、加一句、刪一句，儲存時去掉空白和空的句子", async () => {
  const { t, room } = await open(NOTES);
  await t.click(btn("noteedit"));
  assert.deepEqual(noteTexts(t), ["第一句", "第二句"]);
  await t.type("#note-0", " 改過的第一句 ");
  await t.click('[data-act="notecolor"][data-i="1"][data-v="red"]');
  assert.deepEqual(noteTexts(t), [" 改過的第一句 ", "第二句"], "重畫後打好的字還在");
  assert.equal(pressed(t, '[data-act="notecolor"][data-i="1"][data-v="red"]'), "true");
  assert.equal(pressed(t, '[data-act="notecolor"][data-i="0"][data-v="red"]'), "false");
  await t.click(btn("noteadd"));
  assert.equal(t.document.activeElement.id, "note-2", "游標移到新的一句");
  await t.type("#note-2", "第三句");
  await t.click(btn("noteadd"));
  await t.type("#note-3", "   ");
  await t.click('[data-act="notedel"][data-i="1"]');
  assert.deepEqual(noteTexts(t), [" 改過的第一句 ", "第三句", "   "]);
  await t.click('[data-act="notecolor"][data-i="1"][data-v="blue"]');
  assert.deepEqual(t.rpc.calls, [], "按儲存之前都只在這台");
  const wait = deferred();
  t.rpc.once("lesson_teacher_set_notes", wait.promise.then(() => room.handlers.lesson_teacher_set_notes(t.rpc.last("lesson_teacher_set_notes"))));
  const job = t.click(btn("notesave")); await t.flush();
  assert.equal(t.$(btn("notesave")).disabled, true, "等回應時不能再按");
  wait.resolve(); await job;
  assert.deepEqual(t.rpc.last("lesson_teacher_set_notes"), { p_token: "teacher-token", p_page: "v2-1-6", p_lines: [{ t: "改過的第一句", c: "" }, { t: "第三句", c: "blue" }] });
  assert.equal(lastToast(t), "已儲存");
  assert.equal(t.$(".nb-sheet"), null);
  assert.equal(t.text(".nb-cue"), "改過的第一句");
});

test("儲存提詞沒有成功：說明原因，內容和面板都留著；取消就丟掉", async () => {
  const { t } = await open(NOTES);
  await t.click(btn("cue", 1));
  await t.click(btn("noteedit"));
  await t.type("#note-0", "很長的內容");
  t.rpc.once("lesson_teacher_set_notes", { ok: false, error: "TOO_LARGE" }, SERVER, undefined);
  for (const say of ["內容太長，請刪掉一些再儲存", "沒有存成功，請再按一次", "沒有存成功，請再按一次"]) {
    await t.click(btn("notesave"));
    assert.equal(lastToast(t), say);
    assert.deepEqual(noteTexts(t), ["很長的內容", "第二句"]);
    assert.equal(t.$(btn("notesave")).disabled, false);
  }
  await t.click(btn("notecancel"));
  assert.equal(t.$(".nb-sheet"), null);
  assert.equal(t.text(".nb-cue"), "第二句", "沒有存就不動原本的提詞");
  await t.click(btn("noteedit"));
  assert.deepEqual(noteTexts(t), ["第一句", "第二句"]);
  await t.type("#note-0", "存成功");
  await t.click(btn("notesave"));
  assert.equal(t.text(".nb-cue"), "存成功", "存好後提詞回到第一句");
});

test("沒有提詞的頁：編輯時先給一句空的", async () => {
  const { t } = await open();
  await t.click(btn("noteedit"));
  assert.deepEqual(noteTexts(t), [""]);
  await t.click(btn("notesave"));
  assert.deepEqual(t.rpc.last("lesson_teacher_set_notes").p_lines, []);
});

test("還原提詞：要按兩下，送出空的內容，畫面回到原本的提詞", async () => {
  const room = classroom({ lesson: 11, page: "1-6", ...NOTES });
  room.notes = { "v2-1-6": [{ t: "自己寫的", c: "green" }] };
  const { t } = await open({ room });
  assert.equal(t.text(".nb-cue"), "自己寫的");
  await t.click(btn("noteedit"));
  assert.equal(pressed(t, '[data-act="notecolor"][data-i="0"][data-v="green"]'), "true");
  await t.click(btn("notereset"));
  assert.deepEqual(t.rpc.calls, []);
  assert.equal(t.text(btn("notereset")), "再按一次確定還原");
  await t.click(btn("notereset"));
  assert.deepEqual(t.rpc.last("lesson_teacher_set_notes"), { p_token: "teacher-token", p_page: "v2-1-6", p_lines: null });
  assert.equal(lastToast(t), "已還原成原本內容");
  assert.equal(t.text(".nb-cue"), "第一句");
});

test("儲存提詞或便條時登出：回應回來不提示、不出錯", async () => {
  for (const [edit, save] of [["noteedit", "notesave"], ["memoedit", "memosave"]]) {
    const { t } = await open(NOTES), wait = deferred();
    await t.click(btn(edit));
    if (edit === "memoedit") await t.type("#memo-text", "便條");
    t.rpc.once("lesson_teacher_set_notes", wait.promise);
    const job = t.click(btn(save)); await t.flush();
    t.run("logout()"); t.rpc.clear();
    wait.resolve({ ok: true, notes: {} }); await job;
    assert.deepEqual(t.toasts(), [], save);
    assert.deepEqual(t.rpc.calls, [], save);
    assert.ok(t.$("#pin"));
  }
});

test("提詞和便條沒有在編輯時，留在畫面上的舊按鈕按了不做事", async () => {
  const { t } = await open(NOTES);
  for (const act of ["noteadd", "notedel", "notecolor", "notesave", "notereset", "memocolor", "memosave", "memodel"]) await t.act(act, "red", { data: { i: "0" } });
  assert.deepEqual(t.rpc.calls, []);
  assert.deepEqual(t.toasts(), []);
  assert.equal(t.run("T.confirm"), undefined, "也不會變成等人再按一次");
  await t.click(btn("noteedit"));
  await t.act("notecolor", "red", { data: { i: "9" } });
  t.run('document.body.insertAdjacentHTML("beforeend", \'<input id="stale" data-bind="note" data-i="9">\')');
  await t.type("#stale", "多的");
  assert.deepEqual(noteTexts(t), ["第一句", "第二句"]);
});

/* ---------- 投影便條 ---------- */
test("投影便條：寫字、選顏色，「儲存並顯示」投影馬上看得到；收起、再顯示", async () => {
  const room = classroom({ lesson: 11, page: "1-6", pageState: {} });
  const { t, page, state } = await open({ room });
  const s = await openTeacher({ room, mode: "screen" });
  await t.click(btn("memoedit"));
  assert.equal(t.document.activeElement.id, "memo-text");
  await t.type("#memo-text", " 記得帶尺 ");
  await t.click(btn("memocolor", "red"));
  assert.equal(pressed(t, btn("memocolor", "red")), "true");
  assert.equal(t.$("#memo-text").value, " 記得帶尺 ");
  await t.click({ text: "儲存並顯示" });
  assert.deepEqual(t.rpc.last("lesson_teacher_set_notes"), { p_token: "teacher-token", p_page: "v2-memo-1-6", p_lines: [{ t: "記得帶尺", c: "red" }] });
  assert.equal(page().memo, true);
  assert.equal(state().memoRev, t.now());
  assert.equal(lastToast(t), "已顯示在投影");
  assert.match(t.text(".t-memo"), /投影顯示中\s*記得帶尺/);
  await s.tick(1500);
  assert.equal(s.text(".sc-memo"), "記得帶尺");
  await t.click({ text: "從投影收起" });
  assert.equal(page().memo, false);
  await t.click({ text: "顯示在投影" });
  assert.equal(page().memo, true);
});

test("投影便條：只儲存不會顯示；再編輯帶出原本的字；取消不存", async () => {
  const { t, page } = await open();
  await t.click(btn("memoedit"));
  await t.type("#memo-text", "先放著");
  await t.click(btn("memocolor", "blue"));
  await t.click({ text: "只儲存" });
  assert.equal(page().memo, undefined);
  assert.equal(lastToast(t), "已儲存");
  assert.match(t.text(".t-memo"), /還沒顯示\s*先放著/);
  t.rpc.clear();
  await t.click(btn("memoedit"));
  assert.equal(t.$("#memo-text").value, "先放著");
  assert.equal(pressed(t, btn("memocolor", "blue")), "true");
  await t.type("#memo-text", "改到一半");
  await t.click(btn("memocancel"));
  assert.match(t.text(".t-memo"), /先放著/);
  assert.deepEqual(t.rpc.calls, []);
});

test("刪除便條：要按兩下，從投影一起收起；把字清空再儲存也算刪除", async () => {
  const start = async () => {
    const room = classroom({ lesson: 11, page: "1-6", pageState: { memo: true } });
    room.notes = { "v2-memo-1-6": [{ t: "舊便條", c: "" }] };
    const c = await open({ room });
    await c.t.click(btn("memoedit"));
    return c;
  };
  const a = await start();
  await a.t.click(btn("memodel"));
  assert.deepEqual(a.t.rpc.calls, []);
  assert.equal(a.t.text(btn("memodel")), "再按一次確定刪除");
  await a.t.click(btn("memodel"));
  assert.deepEqual(a.t.rpc.last("lesson_teacher_set_notes"), { p_token: "teacher-token", p_page: "v2-memo-1-6", p_lines: null });
  assert.equal(a.page().memo, false);
  assert.equal(lastToast(a.t), "已刪除便條");
  assert.ok(a.t.button("＋ 寫一張投影便條"));

  const b = await start();
  await b.t.type("#memo-text", "  ");
  await b.t.click({ text: "儲存並顯示" });
  assert.equal(b.t.rpc.last("lesson_teacher_set_notes").p_lines, null);
  assert.equal(b.page().memo, false);
  assert.equal(lastToast(b.t), "已刪除便條");
});

test("便條沒有存成功：打好的字留著；存好但投影沒更新：說清楚要再按一次顯示", async () => {
  const { t, page } = await open();
  await t.click(btn("memoedit"));
  await t.type("#memo-text", "便條");
  t.rpc.once("lesson_teacher_set_notes", SERVER, undefined);
  for (let i = 0; i < 2; i++) {
    await t.click({ text: "儲存並顯示" });
    assert.equal(lastToast(t), "沒有存成功，請再按一次");
    assert.equal(t.$("#memo-text").value, "便條");
    assert.equal(t.$(btn("memosave", 1)).disabled, false);
  }
  assert.equal(t.rpc.of("lesson_teacher_update").length, 0);
  t.rpc.once("lesson_teacher_update", SERVER);
  await t.click({ text: "儲存並顯示" });
  assert.equal(lastToast(t), "便條已儲存，但投影還沒更新，請再按一次顯示");
  assert.equal(page().memo, undefined);
  assert.ok(t.button("顯示在投影"));
});
