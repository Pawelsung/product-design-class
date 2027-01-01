/* 收票後補交、缺席補課、課後回看的共用規則（js/makeup.js），以及課後頁的骨架（js/pass.js）。
   這兩支只有判斷，沒有畫面；最重要的是正式網站的開關預設關著，載進來也不會改變任何事。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { createEnv, pageScripts, read } = require("./helpers/env.cjs");

const plain = v => JSON.parse(JSON.stringify(v)); // 分頁裡的物件換成一般物件，才能 deepEqual
const host = (hostname, page = "student") => createEnv({ page, scripts: { until: "js/makeup.js" }, before(e) { Object.defineProperty(e.window.location, "hostname", { value: hostname }); } });

/* 共用程式＋所有課程的教材與工具，不載 student.js（不登入、不連線） */
let cached;
function base() {
  if (cached) return cached;
  const env = createEnv({ page: "student", scripts: { skip: ["js/student.js"] } });
  env.loadAllCourses();
  const LESSONS = env.run("LESSONS");
  const page = (n, id) => { const p = LESSONS[n].pages.find(x => x.id === id); assert.ok(p, `第 ${n} 節沒有 ${id}`); return p; };
  const all = Object.entries(LESSONS).flatMap(([n, L]) => L.pages.map(p => ({ n: +n, p })));
  return cached = { env, LESSONS, page, all, ofType: type => all.filter(x => x.p.type === type).map(x => x.p) };
}
const fn = name => base().env.run(name);

/* ---------- 開關 ---------- */
test("正式網站：兩個開關預設都是關的", () => {
  for (const page of ["student", "teacher"]) {
    const env = createEnv({ page, scripts: { until: "js/makeup.js" } });
    assert.deepEqual(plain(env.run("MAKEUP")), { late: false, pass: false });
    for (const k of ["late", "pass"]) assert.equal(env.run("makeupOn")(k), false, page + " " + k);
  }
});

test("正式網站就算把示範模式打開（window.DEMO），開關還是關的；名字裡有 localhost 的別的網站也不算", () => {
  for (const hostname of ["class.test", "localhost.example.com", "my-localhost"]) {
    const env = host(hostname); env.window.DEMO = true;
    for (const k of ["late", "pass"]) assert.equal(env.run("makeupOn")(k), false, hostname + " " + k);
  }
});

test("本機的示範模式才自動打開；備課試上（window.TRY）不管在哪裡都不開", () => {
  for (const hostname of ["localhost", "127.0.0.1", "[::1]"]) {
    const env = host(hostname, "teacher"), on = () => ["late", "pass"].map(k => env.run("makeupOn")(k));
    assert.deepEqual(on(), [false, false], hostname + " 但不是示範模式");
    env.window.DEMO = true; // 示範模式比 makeup.js 晚載入，所以要每次呼叫才判斷
    assert.deepEqual(on(), [true, true], hostname);
    env.window.TRY = {};
    assert.deepEqual(on(), [false, false], hostname + " 的備課試上");
  }
});

test("開關可以一個一個打開，互不影響", () => {
  const env = host("class.test");
  env.run("MAKEUP.late = true");
  assert.deepEqual(["late", "pass"].map(k => env.run("makeupOn")(k)), [true, false]);
});

/* ---------- 載入 ---------- */
test("makeup.js 四頁都載、排在 tools.js 後面；pass.js 只有學生的兩頁載，排在示範模式之後、student.js 之前", () => {
  for (const file of ["index.html", "teacher.html", "try.html", "try-student.html"]) {
    const list = pageScripts(file), at = f => list.indexOf(f);
    assert.equal(at("js/makeup.js"), at("js/tools.js") + 1, file);
    const student = at("js/student.js") >= 0;
    assert.equal(at("js/pass.js") >= 0, student, file);
    if (student) assert.ok(at("js/pass.js") > at("js/demo.js") && at("js/pass.js") < at("js/student.js"), file);
  }
  const html = read("index.html");
  assert.ok(html.indexOf("js/demo.js") < html.indexOf('src="js/pass.js'), "正式頁的示範模式是寫在行內的，也要排在前面");
});

test("平常上課（網址沒有 #p=）：PASS 是 null，連線與存檔的函式都沒有被換掉", () => {
  const env = createEnv({ page: "student", scripts: { until: "js/course-loader.js", skip: ["js/makeup.js"] } });
  const before = env.run("[rpc, fetch, LS.get, LS.set, LS.del, LS.keys]");
  env.load("js/makeup.js"); env.load("js/pass.js");
  assert.equal(env.run("PASS"), null);
  const after = env.run("[rpc, fetch, LS.get, LS.set, LS.del, LS.keys]");
  before.forEach((f, i) => assert.equal(after[i], f));
  assert.equal(env.fetch.calls.length, 0);
});

/* ---------- 收票後補交 ---------- */
test("能不能留著補交：投票、個人表單、小組表單可以；即時的、要老師主持的、已公布的、不用作答的不行", () => {
  const { page, all, ofType } = base(), ok = fn("lateAllowed"), answerable = fn("answerable");
  assert.equal(ok(page(1, "1-6")), true, "投票");
  assert.equal(ok(page(7011, "r11-before")), true, "個人表單");
  assert.equal(ok(page(1, "1-8")), true, "小組表單");
  assert.equal(ok(page(1, "1-6"), { open: true }), true);
  assert.equal(ok(page(1, "1-6"), { ended: true, published: true }), false, "已公布答案");
  for (const type of ["sort", "glove", "contest", "rshow", "showtime", "arcade", "cards", "voice", "wall", "qwall", "sketch"]) {
    assert.ok(ofType(type).length, "教材裡沒有 " + type);
    for (const p of ofType(type)) assert.equal(ok(p), false, `${type} ${p.id}`);
  }
  // 畫板程式載好之後 answerable() 會變成「要作答」，還是不行
  for (const p of ofType("sketch")) assert.equal(ok({ ...p, adhoc: true, type: "vote" }), false, "臨時開的頁");
  assert.equal(ok({ ...page(8105, "kl5-1"), homework: true }), false, "課後任務有自己的截止時間");
  for (const { n, p } of all) if (!answerable(p) && !p.linger) assert.equal(ok(p), false, `${n} ${p.id} 不用作答`);
  assert.equal(ok(null), false);
});

test("2-8 一律可以留著補交（維持現況）", () => {
  const { page } = base(), ok = fn("lateAllowed");
  for (const n of [2, 12]) { assert.equal(ok(page(n, "2-8")), true); assert.equal(ok(page(n, "2-8"), { published: true }), true); }
});

test("補交中的頁：要還開著，而且是 2-8 或老師選了保留補交；照課程順序", () => {
  const env = createEnv({ page: "student", scripts: { skip: ["js/student.js"] } });
  env.loadAllCourses();
  const L = env.run("LESSONS")[2], ids = pages => plain(env.run("latePages")(L, { pages }).map(p => p.id));
  const pages = { "2-13": { open: true, late: true }, "2-8": { open: true }, "2-12": { open: true }, "2-9a": { late: true, ended: true } };
  assert.deepEqual(ids(pages), ["2-8"], "開關關著：只看 2-8，和原本一樣");
  env.run("MAKEUP.late = true");
  assert.deepEqual(ids(pages), ["2-8", "2-13"], "只是開著的（2-12）和已經收件的（2-9a）都不算");
  assert.deepEqual(ids({ "2-8": { open: false } }), []);
  assert.deepEqual(ids(undefined), []);
});

test("交完了沒：2-8 要送出而且交給 AI 操作員，其他頁送出就算；只有草稿不算", () => {
  const { page } = base(), done = fn("lateDone"), ai = page(2, "2-8"), vote = page(1, "1-6");
  const sent = { x: 1 };
  assert.equal(done(ai, { data: { ai: { handed: true } }, sent }), true);
  assert.equal(done(ai, { data: { ai: { handed: true } }, sent: null }), false);
  assert.equal(done(ai, { data: { ai: { handed: false } }, sent }), false);
  assert.equal(done(ai, { data: {}, sent }), false);
  assert.equal(done(ai, { data: null, sent }), false);
  assert.equal(done(vote, { data: sent, sent }), true);
  assert.equal(done(vote, { data: sent, sent: null }), false);
  assert.equal(done(vote, undefined), false);
});

test("是不是補交：比老師換頁的時間晚才算，剛好同時不算；沒有換頁時間就看開放補課的時間", () => {
  const late = fn("isLate"), at = sent_ms => ({ sent_ms });
  const state = { pages: { a: { lateAt: 1000 }, b: {} }, makeup: { at: 5000 } };
  assert.deepEqual([999, 1000, 1001].map(t => late(state, "a", at(t))), [false, false, true]);
  assert.deepEqual([1001, 5000, 5001].map(t => late(state, "b", at(t))), [false, false, true]);
  assert.equal(late(state, "沒開過的頁", at(5001)), true);
  assert.equal(late({ pages: { a: {} } }, "a", at(9e15)), false, "兩個時間都沒有");
  for (const none of [undefined, null, {}, at(null)]) assert.equal(late(state, "a", none), false, "沒送出");
  assert.equal(late(undefined, "a", at(1)), false);
});

/* ---------- 課後頁 ---------- */
test("所有課程每一頁都分得出課後能不能寫；小組題、課後任務、即時的頁不會被判成可寫", () => {
  const { all } = base(), kind = fn("passKind"), answerable = fn("answerable"), count = { write: 0, read: 0, skip: 0 };
  for (const { n, p } of all) {
    const k = kind(p), where = `${n} ${p.id}（${p.type}）`;
    assert.ok(k in count, where + "：" + k);
    count[k]++;
    if (p.scope === "g") assert.equal(k, "skip", where);
    if (k === "write") assert.ok(answerable(p), where + " 不用作答，不能判成可寫");
    if (k === "read") assert.ok(!answerable(p), where + " 要作答，不能只說是講解");
    assert.equal(kind({ ...p, homework: true }), "skip", where + " 當成課後任務");
  }
  assert.ok(count.write && count.read && count.skip, JSON.stringify(count));
});

test("課後頁分類：個人作答可以寫、講解只能看；要全班一起做、要看別組或當場資料的只給說明", () => {
  const { page, ofType } = base(), kind = fn("passKind");
  for (const [n, id] of [[1, "1-6"], [1, "1-9"], [7011, "r11-vote"], [7011, "r11-before"], [8101, "kl1-1"], [801, "e1-sort"]]) assert.equal(kind(page(n, id)), "write", id);
  for (const [n, id] of [[1, "1-0"], [1, "1-4"], [7011, "r11-what"], [801, "e1-prep"]]) assert.equal(kind(page(n, id)), "read", id);
  for (const type of ["roles", "contest", "wall", "voice", "arcade", "rshow", "sketch"]) for (const p of ofType(type)) assert.equal(kind(p), "skip", p.id);
  const form = page(7011, "r11-before");
  for (const key of ["peer", "verdict", "got"]) assert.equal(kind({ ...form, [key]: true }), "skip", key);
  const by = {};
  for (const p of ofType("tricolor")) (by[p.evidence.kind] ||= new Set()).add(kind(p));
  assert.deepEqual([...by.text], ["write"], "證據寫在題目裡");
  assert.deepEqual([...by.glove, ...by.wall], ["skip", "skip"], "證據是本班當場的結果");
});

test("開放補寫的頁：就是判成可寫的那些，照課程順序", () => {
  const { LESSONS, page } = base(), pages = fn("makeupPages"), kind = fn("passKind");
  for (const [n, L] of Object.entries(LESSONS)) assert.deepEqual(plain(pages(L)), plain(L.pages.filter(p => kind(p) === "write").map(p => p.id)), n);
  const list = plain(pages(LESSONS[2]));
  assert.ok(list.includes("2-13") && !list.includes("2-8") && !list.includes(page(2, "2-1").id));
  assert.deepEqual(plain(pages(undefined)), []);
});

test("名單：缺席的人也在裡面，帶著原本的組別；舊課堂沒有名單就用出席的人", () => {
  const roster = s => plain(fn("makeupRoster")(s));
  const session = { groups: { 1: 1, 10: 2, 2: 1 }, state: { roster: [1, 2, 3, 10, 11], absent: [3, 11], baseGroups: { 1: 9, 2: 1, 3: 2, 10: 2 } } };
  assert.deepEqual(roster(session), [
    { seat: 1, absent: false, g: 1 }, // 上課中換過組，以現在的為準
    { seat: 2, absent: false, g: 1 },
    { seat: 3, absent: true, g: 2 },
    { seat: 10, absent: false, g: 2 },
    { seat: 11, absent: true, g: null } // 哪裡都找不到組別
  ]);
  assert.deepEqual(roster({ groups: { 2: 1, 1: 1 }, state: {} }), [{ seat: 1, absent: false, g: 1 }, { seat: 2, absent: false, g: 1 }]);
  assert.deepEqual(roster({ groups: { 1: 1, 4: 2 }, state: { roster: ["1"] } }).map(x => x.seat), [1, 4], "後來才加進來的人也要在");
});
