/* 示範模式的課後函式（js/demo.js 的 lesson_pass_*）：老師開放、學生用鑰匙打開、補寫，老師看得到。
   同一個瀏覽器的老師分頁和課後頁共用一份資料，照本機預覽的樣子跑。正式資料庫的規則另外有 SQL 測試（不上傳）。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { createEnv, FakeStorage, DEFAULT_NOW, read } = require("./helpers/env.cjs");

const plain = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
const DAY = 86400000, WRITE = ["1-1d", "1-6", "1-9"];

/* 一台本機預覽的電腦：open() 開一個分頁，資料共用；時間一起往前走 */
function computer() {
  const localStorage = new FakeStorage(); let now = DEFAULT_NOW;
  const open = (page = "teacher", search = "") => {
    const env = createEnv({
      page, search, localStorage, now, scripts: { until: "js/course-loader.js" },
      before(e) { Object.defineProperty(e.window.location, "hostname", { value: "localhost" }); }
    });
    env.load("js/demo.js");
    if (page === "student") env.load("js/pass.js");
    env.call = async (fn, args) => {
      if (env.now() < now) await env.tick(now - env.now());
      const waiting = env.run("rpc")(fn, args);
      await env.tick(60); now = Math.max(now, env.now()); // 示範模式每次回應前會等一下
      return plain(await waiting);
    };
    return env;
  };
  return { open, wait(ms) { now += ms; } };
}
/* 一堂課：1、2 號第 1 組，3、4 號第 2 組；4 號缺席 */
async function lesson(o = {}) {
  const pc = computer(), desk = pc.open();
  const state = { draftId: "d1", classKey: "K1", page: "1-9", roster: [1, 2, 3, 4], absent: [4], baseGroups: { 1: 1, 2: 1, 3: 2, 4: 2 }, focus: { free: {} }, products: { 2: "水壺" },
    pages: { "1-6": { at: 1, open: false, ended: true, published: true, answer: "A", why: "因為" }, "1-9": { at: 2, open: false, ended: true }, "1-7": { at: 2, ended: true, scores: { 1: 5 } } }, ...o.state };
  const s = await desk.call("lesson_create", { p_lesson: 1, p_label: "示範班", p_seats: 3, p_groups: { 1: 1, 2: 1, 3: 2 }, p_state: state });
  const session = async () => (await desk.call("lesson_teacher_poll", { p_id: s.id })).session;
  const t = {
    pc, desk, id: s.id, code: s.code, session,
    async patch(fn) { const x = await session(); fn(x.state); return desk.call("lesson_teacher_update", { p_id: s.id, p_rev: x.rev, p_state: x.state }); },
    release: (days = 7) => t.patch(st => { st.makeup = { at: desk.now(), until: desk.now() + days * DAY, pages: WRITE, review: true }; }),
    keys: async (...seats) => (await desk.call("lesson_teacher_pass_issue", { p_id: s.id, p_seats: seats })).list,
    key: async seat => (await t.keys(seat))[0].key,
    end: () => desk.call("lesson_teacher_close", { p_id: s.id, p_active: false }),
    openKey: key => desk.call("lesson_pass_open", { p_key: key, p_code: null, p_client: null }),
    // 手上那一份的時間（p_seen）：和課後頁一樣，從打開的回應裡拿
    seen: async (key, page) => (((await t.openKey(key)).mine || []).find(r => r.page === page) || {}).updated_ms ?? null,
    save: async (key, page, value, more) => desk.call("lesson_pass_save", { p_key: key, p_page: page, p_part: null, p_value: value, p_send: true, p_req: null, p_seen: await t.seen(key, page), ...more }),
    responses: async () => (await desk.call("lesson_teacher_poll", { p_id: s.id })).responses
  };
  return t;
}

test("全流程：一人缺席 → 下課 → 老師開放 → 缺席的人用連結打開、補交一頁 → 老師看得到，而且算補交", async () => {
  const t = await lesson(); await t.end();
  const [k] = await t.keys(4); await t.release();
  const kid = t.pc.open("student", "#p=" + k.key);
  assert.ok(kid.run("PASS"), "本機示範模式：開關自動是開的");
  const first = await kid.call("lesson_poll");
  assert.deepEqual([first.status, first.seat, first.group, first.absent], ["active", 4, 2, true]);
  assert.deepEqual(plain(kid.run("PASS").pages()), ["1-0", "1-6", "1-7", "1-9"], "登入頁加上教過的頁");
  assert.deepEqual(plain(kid.run("PASS").info().writable), ["1-6", "1-9"]);
  assert.equal(JSON.stringify(first).includes("因為"), false, "還沒交，看不到答案");
  const saved = await kid.call("lesson_save", { p_page: "1-6", p_kind: "p", p_part: null, p_value: { choice: "B" }, p_send: true, p_req: "r1" });
  assert.equal(saved.ok, true);
  const after = await kid.call("lesson_poll");
  assert.equal(after.session.state.pages["1-6"].answer, "A");
  assert.equal(after.session.state.pages["1-6"].open, false, "看過答案就鎖住");
  const row = (await t.responses()).find(r => r.page === "1-6");
  assert.deepEqual([row.owner, row.sent, row.by], ["p4", { choice: "B" }, 4]);
  assert.equal(t.desk.run("isLate")((await t.session()).state, "1-6", row), true);
});

test("領鑰匙：缺席的人也有，重領還是同一把；每個人、每堂課都不一樣；不用先開放", async () => {
  const t = await lesson(), a = await t.keys(1, 2, 3, 4);
  assert.deepEqual(a.map(x => x.seat), [1, 2, 3, 4]);
  for (const x of a) { assert.match(x.key, /^[0-9a-f]{24}$/); assert.match(x.code, /^[A-HJKMNP-Z2-9]{8}$/); }
  assert.deepEqual(await t.keys(4, 1), [a[3], a[0]]);
  const other = await t.desk.call("lesson_create", { p_lesson: 1, p_label: "別班", p_seats: 1, p_groups: { 1: 1 }, p_state: { pages: {} } });
  const b = (await t.desk.call("lesson_teacher_pass_issue", { p_id: other.id, p_seats: [1] })).list;
  assert.equal(new Set([...a, ...b].map(x => x.key)).size, 5);
  assert.equal(new Set([...a, ...b].map(x => x.code)).size, 5);
});

test("領鑰匙：不在名單的座號、空的或太多、找不到或封存的課堂都不給", async () => {
  const t = await lesson(), ask = (p_seats, p_id = t.id) => t.desk.call("lesson_teacher_pass_issue", { p_id, p_seats });
  assert.equal((await ask([1, 9])).error, "BAD_SEAT");
  for (const bad of [[], null, Array(61).fill(1)]) assert.equal((await ask(bad)).error, "BAD_INPUT");
  assert.equal((await ask([1], "沒有")).error, "NO_SESSION");
  await t.desk.call("lesson_teacher_archive", { p_id: t.id });
  assert.equal((await ask([1])).error, "ARCHIVED");
});

test("打開：沒開放、關閉、封存、亂打的鑰匙都說找不到；任務碼大小寫和空格不影響", async () => {
  const t = await lesson(), [k] = await t.keys(3), err = async key => (await t.openKey(key)).error;
  assert.equal(await err(k.key), "NOT_FOUND", "還沒開放");
  await t.release();
  assert.equal((await t.openKey(k.key)).ok, true);
  for (const bad of ["亂打", "", null, undefined]) assert.equal(await err(bad), "NOT_FOUND");
  const byCode = await t.desk.call("lesson_pass_open", { p_key: null, p_code: " " + k.code.slice(0, 4).toLowerCase() + " " + k.code.slice(4) });
  assert.deepEqual([byCode.seat, byCode.key], [3, k.key]);
  await t.patch(st => { st.makeup.review = false; }); assert.equal(await err(k.key), "NOT_FOUND");
  await t.patch(st => { st.makeup.review = true; }); assert.equal((await t.openKey(k.key)).ok, true);
  await t.desk.call("lesson_teacher_archive", { p_id: t.id }); assert.equal(await err(k.key), "NOT_FOUND");
  assert.equal((await t.save(k.key, "1-6", {})).error, "NOT_FOUND");
});

test("打開只回自己的：看不到別人的作答、名單、缺席、分數；有出席才看得到同組的作答", async () => {
  const t = await lesson(); await t.release();
  const write = (p_page, p_owner, x) => t.desk.call("lesson_teacher_write", { p_id: t.id, p_page, p_owner, p_value: { x }, p_set_sent: true });
  await write("1-9", "p3", "三號寫的"); await write("1-9", "p4", "四號寫的"); await write("1-8", "g2", "二組寫的"); await write("1-8", "g1", "一組寫的");
  const here = await t.openKey(await t.key(3)), away = await t.openKey(await t.key(4));
  assert.deepEqual(here.mine.map(r => r.data.x), ["三號寫的"]);
  assert.deepEqual(here.grp.map(r => r.data.x), ["二組寫的"]);
  assert.deepEqual([away.mine.map(r => r.data.x), away.grp, away.group, away.absent], [["四號寫的"], [], 2, true]);
  assert.deepEqual(Object.keys(here.session.state).sort(), ["classKey", "draftId", "makeup", "page", "pages", "products"]);
  assert.deepEqual(here.session.state.makeup, { until: here.until });
  assert.deepEqual(here.session.groups, { 3: 2 });
  assert.equal("scores" in here.session.state.pages["1-7"], false);
});

test("答案：交出前回傳的內容裡找不到，只存草稿也不算交；交出後才有，而且不能再改", async () => {
  const t = await lesson(); await t.release();
  const key = await t.key(3), page = async () => (await t.openKey(key)).session.state.pages["1-6"];
  assert.deepEqual(await page(), { at: 1, open: false, ended: true });
  assert.equal((await t.save(key, "1-6", { choice: "B" }, { p_send: false })).ok, true);
  assert.equal("answer" in await page(), false);
  assert.equal((await t.save(key, "1-6", { choice: "B" })).ok, true);
  assert.deepEqual(await page(), { at: 1, open: false, ended: true, published: true, answer: "A", why: "因為" });
  assert.equal((await t.save(key, "1-6", { choice: "A" })).error, "READ_ONLY");
  assert.deepEqual((await t.responses()).find(r => r.page === "1-6").sent, { choice: "B" });
  // 沒有公布的頁交了還能改
  assert.equal((await t.save(key, "1-9", { a: 1 })).ok, true);
  assert.equal((await t.save(key, "1-9", { a: 2 })).ok, true);
});

test("存檔：過期、不在清單、課堂正開著那一頁，各回對的錯誤，都沒有寫進去", async () => {
  const t = await lesson(); await t.release(1); const key = await t.key(3), err = async (page, v = { a: 1 }) => (await t.save(key, page, v)).error;
  assert.equal(await err("1-7"), "CLOSED", "不在清單");
  await t.patch(st => { st.pages["1-9"].open = true; });
  assert.equal(await err("1-9"), "IN_CLASS");
  assert.equal(await err("1-6", null), "TOO_LARGE");
  assert.equal(await err("1-6", [1]), "TOO_LARGE");
  assert.equal((await t.save("亂打", "1-6", {})).error, "NOT_FOUND");
  t.pc.wait(DAY);
  assert.equal(await err("1-6"), "CLOSED", "過期");
  assert.deepEqual(await t.responses(), []);
  await t.patch(st => { st.makeup.until += DAY; });
  await t.end();
  assert.equal(await err("1-9"), undefined, "延長之後可以；已經下課就不管那一頁當時有沒有開著");
});

test("留著補交的頁一直開著：老師換到別頁之後，課堂還沒結束也收；老師翻回去、或把某一組停在那一頁才不收", async () => {
  const t = await lesson({ state: { page: "1-8" } }); await t.release(); const key = await t.key(4), err = async () => (await t.save(key, "1-9", { a: 1 })).error;
  await t.patch(st => { st.pages["1-9"] = { at: 2, open: true, late: true, lateAt: 5 }; });
  assert.equal(await err(), undefined);
  await t.patch(st => { st.page = "1-9"; }); assert.equal(await err(), "IN_CLASS");
  await t.patch(st => { st.page = "1-8"; st.hold = { 1: "1-9" }; }); assert.equal(await err(), "IN_CLASS");
  await t.patch(st => { st.hold = { 1: "1-7" }; }); assert.equal(await err(), undefined);
});

test("手上那一份舊了：不存，回現在的那一筆；用新的時間再送就收。存好了回的時間和打開時拿到的一樣", async () => {
  const t = await lesson(); await t.release(); const key = await t.key(3), old = await t.save(key, "1-9", { a: "一" });
  assert.equal(old.updated_ms, await t.seen(key, "1-9"));
  t.pc.wait(1000); await t.save(key, "1-9", { a: "二" });
  for (const p_seen of [old.updated_ms, null, undefined]) {
    const r = await t.save(key, "1-9", { a: "舊的" }, { p_seen });
    assert.deepEqual([r.ok, r.error, r.row.data, r.row.sent, r.row.updated_ms], [false, "STALE", { a: "二" }, { a: "二" }, await t.seen(key, "1-9")]);
  }
  assert.deepEqual((await t.responses())[0].sent, { a: "二" });
  assert.deepEqual([(await t.save(key, "1-6", { a: 1 }, { p_seen: 5 })).error, (await t.responses()).length], ["STALE", 1], "以為有作答、其實老師重設過了");
  assert.equal((await t.save(key, "1-9", { a: "三" })).ok, true);
});

test("同一次送出重送（回覆沒收到）：算成功、只寫一次，就算答案已經公布、頁已經鎖住", async () => {
  const t = await lesson(); await t.release(); const key = await t.key(3);
  const a = await t.save(key, "1-6", { choice: "B" }, { p_req: "r1" }), b = await t.save(key, "1-6", { choice: "B" }, { p_req: "r1" });
  assert.deepEqual([b.ok, b.dup, b.sent_ms], [true, true, a.sent_ms]);
  assert.equal((await t.save(key, "1-6", { choice: "A" }, { p_req: "r2" })).error, "READ_ONLY");
});

test("分欄位存檔只改那一欄", async () => {
  const t = await lesson(); await t.release(); const key = await t.key(3);
  await t.save(key, "1-9", { a: 1, b: 1 }); await t.save(key, "1-9", 2, { p_part: "b", p_send: false });
  const r = (await t.responses())[0];
  assert.deepEqual([r.data, r.sent], [{ a: 1, b: 2 }, { a: 1, b: 1 }]);
});

test("只列教過的頁；老師勾整節時回 null", async () => {
  const t = await lesson(); await t.release(); const key = await t.key(3);
  assert.deepEqual((await t.openKey(key)).pages, ["1-6", "1-9", "1-7"]);
  await t.patch(st => { st.makeup.all = true; });
  assert.equal((await t.openKey(key)).pages, null);
});

test("平板自己領：登入的平板才行，而且要老師開放了；和老師發的是同一把", async () => {
  const t = await lesson(), issue = dev => t.desk.call("lesson_pass_issue", { p_code: t.code, p_device: dev });
  assert.equal((await issue("平板")).error, "NO_DEVICE");
  await t.desk.call("lesson_join", { p_code: t.code, p_seat: 3, p_device: "平板" });
  assert.equal((await issue("平板")).error, "NOT_OPEN");
  await t.release();
  const r = await issue("平板");
  assert.deepEqual([r.ok, r.key], [true, await t.key(3)]);
  assert.equal(r.until, (await t.session()).state.makeup.until);
});

test("下次上課提醒：同一班較早的課堂還有沒交的才列；交完、過期、關閉、別班、封存都不列", async () => {
  const t = await lesson(); await t.release(); await t.end(); t.pc.wait(1000);
  const next = async key => { const s = await t.desk.call("lesson_create", { p_lesson: 2, p_label: "示範班", p_seats: 4, p_groups: { 3: 2, 4: 2, 5: 1 }, p_state: { classKey: key, pages: {} } }); return async seat => { const p_device = key + seat; await t.desk.call("lesson_join", { p_code: s.code, p_seat: seat, p_device }); return (await t.desk.call("lesson_pass_pending", { p_code: s.code, p_device })).list; }; };
  const ask = await next("K1"), key = await t.key(4), [item] = await ask(4);
  assert.deepEqual([item.lesson, item.page, item.left, item.key], [1, "*", 3, key], "上次缺席的人也要提醒");
  assert.deepEqual(await ask(5), [], "上一節不在這個班");
  assert.deepEqual(await (await next("K2"))(4), []);
  t.pc.wait(1000); const later = await next("K1"); assert.equal((await later(4)).length, 1);
  const newest = (await t.desk.call("lesson_teacher_sessions"))[0];
  await t.desk.call("lesson_teacher_update", { p_id: newest.id, p_state: { classKey: "K1", pages: {}, makeup: { at: 1, until: 9e15, pages: ["2-4"], review: true } } });
  assert.deepEqual((await ask(4)).map(x => x.lesson), [1], "比現在這一堂晚開的不列");
  await t.save(key, "1-6", { choice: "A" }); assert.equal((await ask(4))[0].left, 2);
  for (const p of ["1-1d", "1-9"]) await t.save(key, p, { choice: "A" });
  assert.deepEqual(await ask(4), []);
  assert.equal((await ask(3)).length, 1);
  await t.patch(st => { st.makeup.review = false; }); assert.deepEqual(await ask(3), []);
  await t.patch(st => { st.makeup.review = true; }); assert.equal((await ask(3)).length, 1);
  t.pc.wait(7 * DAY); assert.deepEqual(await ask(3), []);
  await t.patch(st => { st.makeup.until += 9 * DAY; }); assert.equal((await ask(3)).length, 1);
  await t.desk.call("lesson_teacher_archive", { p_id: t.id }); assert.deepEqual(await ask(3), []);
});

/* ---------- 同一個連結開在好幾個地方 ----------
   整個學生頁加示範資料庫一起跑。device() 是另一台裝置：課堂資料共用，草稿各存各的；不給就是同一支手機的另一個分頁 */
async function away(o) {
  const t = await lesson({ state: { page: "1-8" }, ...o }); await t.end(); await t.release();
  const key = await t.key(4), tabs = [], shared = t.desk.storage.local;
  let now = t.desk.now() + 1000;
  const adv = async ms => { for (const end = now + ms; now < end;) { now = Math.min(end, now + 50); for (const e of tabs) if (e.now() < now) await e.tick(now - e.now()); } };
  const device = () => {
    const own = new FakeStorage(), get = own.getItem.bind(own), set = own.setItem.bind(own), db = k => k.startsWith("pdc-demo");
    own.getItem = k => db(k) ? shared.getItem(k) : get(k); own.setItem = (k, v) => db(k) ? shared.setItem(k, v) : set(k, v);
    return own;
  };
  const open = async (localStorage = shared) => {
    const e = createEnv({
      page: "student", search: "#p=" + key, localStorage, now,
      scripts: { transform: (file, src) => file === "js/pass.js" ? read("js/demo.js") + "\n" + src : src },
      before(x) { Object.defineProperty(x.window.location, "hostname", { value: "localhost" }); }
    });
    // 數存檔次數；off 是 true 時照樣存進去，但回覆收不到
    const real = e.run("rpc"); e.saves = 0; e.off = false;
    e.window.rpc = e.run("(f, real) => async (fn, a) => f(fn, await real(fn, a))")((fn, r) => { if (fn !== "lesson_save") return r; e.saves++; return e.off ? e.run("({ ok: false, error: 'NETWORK' })") : r; }, real);
    tabs.push(e); await adv(500);
    e.press = async target => { const job = e.click(target); await adv(500); await job; };
    e.close = () => tabs.splice(tabs.indexOf(e), 1);
    for (let i = 0; i < 9 && e.run("effPageId()") !== "1-9"; i++) await e.press({ text: "下一頁" });
    e.box = n => e.$("#fb-" + n).value;
    e.write = async (n, text) => { await e.type("#fb-" + n, text); await adv(1200); await e.blur(); await adv(300); };
    return e;
  };
  return { t, key, adv, device, open, row: () => { const r = JSON.parse(shared.getItem("pdc-demo-db")).responses.find(x => x.page === "1-9" && x.owner === "p4"); return r && { data: r.data, sent: r.sent }; } };
}
const CLASH = /這一頁在別的地方改過/;

test("手機先開著、電腦寫了一段：手機沒改過就自己換成新的，接著寫不會蓋掉電腦寫的", async () => {
  const c = await away(), phone = await c.open(c.device()), home = await c.open(c.device());
  await home.write(0, "在電腦寫了很長的一段"); home.close();
  assert.equal(phone.box(0), "");
  await c.adv(31000);
  assert.equal(phone.box(0), "在電腦寫了很長的一段"); assert.doesNotMatch(phone.text(), CLASH);
  await phone.write(1, "手機寫第二題");
  assert.deepEqual(c.row().data, { a: ["在電腦寫了很長的一段", "手機寫第二題"] });
});

test("同一支手機開了兩個分頁：一邊送出後，另一邊也變成已送出，不會說「有修改還沒送出」", async () => {
  const c = await away(), a = await c.open(), b = await c.open();
  await b.write(0, "答一"); await b.write(1, "答二"); await b.press({ text: "送出回饋" });
  await c.adv(31000);
  assert.deepEqual([a.box(0), a.box(1)], ["答一", "答二"]);
  assert.match(a.text(".status-line"), /已送出 ✓/); assert.doesNotMatch(a.text(".status-line"), /有修改/);
});

test("還沒換成新的就先打字：不存、不送出，請學生選要留哪一份；選之前再打字也不送", async () => {
  const c = await away(), phone = await c.open(c.device()), home = await c.open(c.device());
  await home.write(0, "電腦一"); await home.write(1, "電腦二"); await home.press({ text: "送出回饋" });
  await phone.write(0, "手機一");
  assert.match(phone.text(".st-main .banner.bad"), CLASH); assert.match(phone.text(".status-line"), /還沒有存上去/);
  const n = phone.saves;
  await phone.write(1, "手機二"); await phone.press({ text: "送出回饋" }); await c.adv(31000);
  assert.equal(phone.saves, n); assert.match(phone.text(".st-main .banner.bad"), CLASH);
  assert.deepEqual([phone.box(0), phone.box(1)], ["手機一", "手機二"], "這裡寫的還在畫面上");
  assert.deepEqual(c.row(), { data: { a: ["電腦一", "電腦二"] }, sent: { a: ["電腦一", "電腦二"] } });
});

test("打字的那一刻剛好抓到另一邊的新內容：還是算衝突，不會拿新的時間去存舊的內容", async () => {
  const c = await away(), phone = await c.open(c.device()), home = await c.open(c.device());
  await home.write(0, "電腦一");
  await phone.type("#fb-0", "手機一");
  phone.run("PASS.refresh(); poll()"); await c.adv(3000); await phone.blur(); await c.adv(300);
  assert.match(phone.text(".st-main .banner.bad"), CLASH); assert.deepEqual(c.row().data, { a: ["電腦一"] });
});

test("選「換成另一份」：畫面換成另一邊寫的，之後照常存；選「留這裡寫的」：存成草稿，按送出才換掉已送出的", async () => {
  for (const keep of [false, true]) {
    const c = await away(), store = c.device(), phone = await c.open(store), home = await c.open(c.device());
    await home.write(0, "電腦一"); await home.write(1, "電腦二"); await home.press({ text: "送出回饋" }); home.close();
    await phone.write(0, "手機一");
    await phone.press({ text: keep ? "留這裡寫的" : "換成另一份" });
    assert.doesNotMatch(phone.text(), CLASH);
    assert.equal(phone.box(0), keep ? "手機一" : "電腦一");
    assert.deepEqual(c.row(), { data: { a: keep ? ["手機一"] : ["電腦一", "電腦二"] }, sent: { a: ["電腦一", "電腦二"] } });
    assert.deepEqual(store.keys().filter(k => k.startsWith("pending:")), [], "沒有留下會再跳出來的草稿");
    await phone.write(1, "手機二"); await phone.press({ text: "送出回饋" });
    assert.deepEqual(c.row().sent, { a: [keep ? "手機一" : "電腦一", "手機二"] });
  }
});

test("有衝突、還沒選就關掉：重新打開兩份都還在，再問一次", async () => {
  const c = await away(), store = c.device(), phone = await c.open(store), home = await c.open(c.device());
  await home.write(0, "電腦一"); await phone.write(0, "手機一"); await c.adv(31000);
  await phone.write(0, "手機一改"); phone.close(); // 這時手機已經拿到電腦寫的，還是不能把它當成自己的起點
  const again = await c.open(store);
  assert.match(again.text(".st-main .banner.bad"), CLASH); assert.equal(again.box(0), "手機一改");
  assert.deepEqual(c.row().data, { a: ["電腦一"] });
  await again.press({ text: "換成另一份" });
  assert.equal(again.box(0), "電腦一");
});

test("其實有存到、只是沒收到回覆：之後自己接著存，不會誤說別的地方改過；一直打字、連按送出也不會", async () => {
  const c = await away(), s = await c.open();
  await s.write(0, "一"); await s.write(0, "一二"); await s.write(1, "三"); assert.equal(s.saves, 3, "平常每次只送一次");
  await s.write(1, "");
  s.off = true; await s.write(0, "第一"); assert.deepEqual(c.row().data, { a: ["第一", ""] });
  s.off = false; await s.write(0, "第一句"); await c.adv(20000);
  assert.deepEqual(c.row().data, { a: ["第一句", ""] }); assert.doesNotMatch(s.text(), CLASH);
  await s.type("#fb-1", "二"); await c.adv(930); await s.type("#fb-1", "二二"); await c.adv(30); // 前一次還在存，又打了字
  await s.press({ text: "送出回饋" }); await c.adv(3000);
  assert.deepEqual(c.row().sent, { a: ["第一句", "二二"] }); assert.doesNotMatch(s.text(), CLASH);
});

test("老師只動了別的欄位（例如把作答隱藏）：內容沒變就照常存，不用問學生", async () => {
  const c = await away(), first = await c.open();
  await first.write(0, "第一"); first.close();
  const s = await c.open(); // 重新打開的：這一頁還沒存過東西
  const job = c.t.desk.run("rpc")("lesson_teacher_write", { p_id: c.t.id, p_page: "1-9", p_owner: "p4", p_hidden: true });
  await c.t.desk.tick(s.now() - c.t.desk.now() + 60); await job;
  await s.write(0, "第一句");
  assert.deepEqual(c.row().data, { a: ["第一句"] }); assert.doesNotMatch(s.text(), CLASH);
});
