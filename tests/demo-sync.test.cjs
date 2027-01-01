/* 示範模式：控制台、投影、學生分頁共用同一份資料。每次讀寫都要排隊，只是讀的輪詢不能寫回，
   不然慢一步的分頁會用舊資料蓋掉別人剛寫的，控制台會一直衝突。
   後半是示範模式照正式的規則回應：被登出、抽卡重送、老師登入裝置、改 PIN。欄位的比對在 rpc-contract.test.cjs。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const { createEnv, FakeStorage, pageScripts, read } = require("./helpers/env.cjs");
const { openDemo } = require("../tools/check-rpc-contract.cjs");

/* 一個瀏覽器：資料和鎖是共用的，每個 tab() 是一個分頁 */
function browser() {
  const data = {}, stat = { sets: 0, unlocked: 0 };
  let held = false, tail = Promise.resolve();
  const localStorage = {
    getItem: k => k in data ? data[k] : null, removeItem: k => { delete data[k]; },
    setItem(k, v) { if (k === "pdc-demo-db") { stat.sets++; if (!held) stat.unlocked++; } data[k] = String(v); }
  };
  const locks = { request(name, fn) {
    assert.equal(name, "pdc-demo-db");
    return tail = tail.then(async () => { held = true; try { return await fn(); } finally { held = false; } });
  } };
  const tab = (search = "", pathname = "/teacher.html") => {
    const box = {}, clicks = [];
    const ctx = vm.createContext({
      document: { addEventListener: (t, fn) => { if (t === "click") clicks.push(fn); }, getElementById: () => null }, window: {}, navigator: { locks },
      location: { search, hostname: "localhost", href: "http://localhost" + pathname, pathname }, console, URL, URLSearchParams, setTimeout, clearTimeout,
      addEventListener() {}, localStorage, sessionStorage: { getItem: k => k in box ? box[k] : null, setItem(k, v) { box[k] = v; }, removeItem(k) { delete box[k]; } },
      T: { token: "demo", sessions: [] }, toast() {}, refresh() {}
    });
    for (const f of ["content", "catalog", "common", "demo"]) vm.runInContext(fs.readFileSync(path.join(__dirname, "../js", f + ".js"), "utf8"), ctx);
    return { rpc: (fn, a) => { ctx.ARGS = [fn, a]; return vm.runInContext("rpc(...ARGS)", ctx); }, ctx,
      demo: async v => { for (const fn of clicks) await fn({ target: { closest: q => q === "[data-demo]" ? { dataset: { demo: v } } : null } }); } };
  };
  return { tab, stat };
}
const make = t => t.rpc("lesson_create", { p_lesson: 1, p_label: "示範班", p_seats: 3, p_groups: { 1: 1, 2: 1, 3: 2 }, p_state: { page: "1-0", pages: {} } });

test("老師輪詢只讀不寫，學生輪詢和老師更新都排隊寫", async () => {
  const { tab, stat } = browser(), desk = tab(), screen = tab(), s = await make(desk);
  const before = stat.sets;
  for (let i = 0; i < 3; i++) { await screen.rpc("lesson_teacher_poll", { p_id: s.id }); await screen.rpc("lesson_teacher_focus", { p_id: s.id }); }
  assert.equal(stat.sets, before);
  const r = await desk.rpc("lesson_teacher_update", { p_id: s.id, p_rev: 1, p_state: { page: "1-1", pages: {} } });
  assert.equal(r.rev, 2);
  assert.equal(stat.sets, before + 1);
  assert.equal((await desk.rpc("lesson_teacher_update", { p_id: s.id, p_rev: 1, p_state: {} })).error, "CONFLICT");
  assert.equal(stat.unlocked, 0);
});

test("學生分頁帶座號自動登入、示範工具按鈕也排隊寫", async () => {
  const { tab, stat } = browser(), desk = tab(), s = await make(desk);
  const kid = tab(`?c=${s.code}&seat=2`, "/index.html");
  const poll = await desk.rpc("lesson_teacher_poll", { p_id: s.id });
  assert.equal(JSON.stringify(poll.devices.map(d => [d.seat, d.status])), '[[2,"active"]]');
  desk.ctx.T.sid = s.id;
  await desk.demo("login");
  assert.equal((await kid.rpc("lesson_teacher_poll", { p_id: s.id })).devices.length, 3);
  assert.equal(stat.unlocked, 0);
});

/* ---------- 照正式的規則回應 ---------- */
const plain = v => JSON.parse(JSON.stringify(v));
const GROUPS = { 1: 1, 2: 1, 3: 2 };
const open = state => ({ p_lesson: 12, p_label: "示範班", p_seats: 3, p_groups: GROUPS, p_reps: { "1-5": { 1: 1 }, "2-7a": { 1: 1 } }, p_state: { draftId: "d1", classKey: "K1", page: "2-7", focus: { off: true }, ...state } });

test("平板被老師登出：查詢回 revoked；存檔、送排序、抽卡都回 NOT_ACTIVE，沒有寫進去", async () => {
  const desk = openDemo(), s = await desk.call("lesson_create", open({ pages: { "1-5": { open: true }, "1-6": { open: true }, "2-7": { open: true } } }));
  const dev = { p_code: s.code, p_device: "平板一" };
  const tries = async () => [
    await desk.call("lesson_save", { ...dev, p_page: "1-6", p_kind: "p", p_part: null, p_value: { choice: "A" }, p_send: true, p_req: "a", p_slot: null }),
    await desk.call("lesson_sort_submit", { ...dev, p_order: [], p_desc: [], p_req: "b" }),
    await desk.call("lesson_draw_cards", { ...dev, p_swap: null, p_reason: null, p_req: "c" })
  ];
  assert.deepEqual((await tries()).map(r => r.error), Array(3).fill("NOT_ACTIVE"), "從來沒有登入過也一樣");
  await desk.call("lesson_join", { ...dev, p_seat: 1 });
  await desk.call("lesson_teacher_device", { p_id: s.id, p_device: "平板一", p_action: "logout" });
  assert.deepEqual((await tries()).map(r => r.error), Array(3).fill("NOT_ACTIVE"));
  const r = await desk.call("lesson_poll", dev);
  assert.deepEqual([r.ok, r.status, r.seat, "mine" in r], [true, "revoked", 1, false]);
  assert.deepEqual((await desk.call("lesson_teacher_poll", { p_id: s.id })).responses, []);
  assert.equal((await desk.call("lesson_save", { ...dev, p_code: "0" })).error, "NO_SESSION");
});

test("真的學生頁：老師在控制台登出這台，下一次查詢就回到選座號", async () => {
  const localStorage = new FakeStorage(), desk = openDemo({ localStorage });
  const s = await desk.call("lesson_create", { ...open({ page: "1-1d", pages: { "1-1d": { open: true } } }), p_lesson: 1 });
  // index.html 用行內程式載入示範模式，共用環境不跑行內程式，所以接在它後面那一支的最前面
  const html = read("index.html"), next = pageScripts("index.html").find(f => html.indexOf(`src="${f}`) > html.indexOf("js/demo.js"));
  const kid = createEnv({ page: "student", search: `?c=${s.code}&seat=2`, localStorage, realRpc: true,
    scripts: { transform: (f, src) => f === next ? read("js/demo.js") + "\n" + src : src },
    before(e) { Object.defineProperty(e.window.location, "hostname", { value: "localhost" }); } });
  await kid.tick(3000);
  assert.match(kid.text(), /第 1 組・2 號/);
  const [d] = (await desk.call("lesson_teacher_poll", { p_id: s.id })).devices;
  await desk.call("lesson_teacher_device", { p_id: s.id, p_device: d.device, p_action: "logout" });
  await kid.tick(3000);
  assert.match(kid.text(), /這台裝置已經被登出，請重新輸入座號/);
});

test("抽卡：同一次重送拿到同樣的卡、不多抽；換卡重送不會變成「已經換過」；不在手上的卡不能換", async () => {
  const desk = openDemo(), s = await desk.call("lesson_create", open({ pages: { "2-7": { open: true } } }));
  const dev = { p_code: s.code, p_device: "平板一" }, draw = (p_swap, p_req) => desk.call("lesson_draw_cards", { ...dev, p_swap, p_reason: p_swap ? "不適合" : null, p_req });
  await desk.call("lesson_join", { ...dev, p_seat: 1 });
  assert.equal((await draw(1, "r0")).ok, false, "還沒抽就換");
  const { cards } = await draw(null, "r1");
  assert.equal(new Set(cards).size, 2);
  assert.deepEqual((await draw(null, "r1")).cards, cards, "同一次重送");
  assert.deepEqual((await draw(null, "r2")).cards, cards, "再按一次也不會重抽");
  assert.equal((await draw([1, 2, 3, 4, 5, 6].find(n => !cards.includes(n)), "r3")).ok, false);
  const row = async () => (await desk.call("lesson_teacher_poll", { p_id: s.id })).responses.find(r => r.page === "2-7").data;
  assert.equal("swap" in await row(), false, "沒換成不能用掉機會");
  const swapped = await draw(cards[0], "r4");
  assert.equal(swapped.ok, true);
  assert.equal(swapped.cards.includes(cards[0]), false);
  assert.ok(swapped.cards.includes(cards[1]));
  assert.deepEqual(plain(await draw(cards[0], "r4")), plain(swapped), "換卡的回覆沒收到，再送一次");
  assert.equal((await draw(cards[1], "r5")).error, "NO_SWAP");
  assert.deepEqual((await row()).cards, swapped.cards);
});

test("老師登入裝置：看得到這台和別台；登出一台就消失，其他全部登出後只剩這台；只看清單不寫回", async () => {
  const localStorage = new FakeStorage(), desk = openDemo({ localStorage });
  const list = async () => (await desk.call("lesson_teacher_tokens_list", {})).items, out = p_id => desk.call("lesson_teacher_tokens_revoke", { p_id });
  const first = await list();
  assert.deepEqual(first.map(x => x.me), [true, false, false]);
  for (const x of first) assert.ok(x.id && x.label && x.created_ms <= desk.now() && x.seen_ms <= desk.now(), JSON.stringify(x));
  assert.equal(localStorage.getJSON("pdc-demo-db")?.others, undefined);
  assert.deepEqual(await out(first[1].id), { ok: true, count: 1 });
  assert.deepEqual((await list()).map(x => x.id), [first[0].id, first[2].id]);
  assert.deepEqual(await out("沒有這台"), { ok: true, count: 0 });
  assert.deepEqual(await out(null), { ok: true, count: 1 });
  assert.deepEqual((await list()).map(x => x.me), [true]);
  // 登出這台之後重新登入：清單上是新的名稱
  assert.equal((await out(first[0].id)).count, 1);
  await desk.call("lesson_teacher_login", { p_pin: "13572468", p_label: "Mac・Chrome", p_shared: true });
  assert.deepEqual((await list()).map(x => [x.label, x.shared, x.me]), [["Mac・Chrome", true, true]]);
});

test("老師 PIN：太短、同一個數字會被擋；改成功時其他裝置登出；用短的 PIN 登入會提醒", async () => {
  const desk = openDemo(), set = p_new => desk.call("lesson_teacher_set_pin", { p_new });
  assert.equal((await set("1357")).error, "SHORT");
  assert.equal((await set("")).error, "SHORT");
  assert.equal((await set("77777777")).error, "WEAK");
  assert.equal((await desk.call("lesson_teacher_tokens_list", {})).items.length, 3, "沒改成就不登出別台");
  assert.deepEqual(await set("13572468"), { ok: true, revoked: 2 });
  assert.equal((await desk.call("lesson_teacher_tokens_list", {})).items.length, 1);
  assert.equal((await desk.call("lesson_teacher_login", { p_pin: "1234" })).weak, true);
  assert.equal((await desk.call("lesson_teacher_login", { p_pin: "13572468" })).weak, false);
});

test("班級固定網址：找得到就連同第幾節、班級名稱一起回；沒有在上課只回空的代碼", async () => {
  const desk = openDemo(), s = await desk.call("lesson_create", open({ pages: {} })), find = () => desk.call("lesson_find", { p_key: "K1" });
  assert.deepEqual(await find(), { ok: true, code: s.code, lesson: 12, label: "示範班" });
  await desk.call("lesson_teacher_close", { p_id: s.id, p_active: false });
  assert.deepEqual(await find(), { ok: true, code: null });
});
