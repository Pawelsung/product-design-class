/* 投影的「學生畫面」：不能把任何人的作答傳進去，也不能連線或動到這台電腦存的東西 */
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

function teacherSide() {
  const c = { console, pstate: (s, id) => (s.pages || {})[id] || {}, answerable: p => p.type !== "info", sessionSeatNumbers: s => Object.keys(s.groups).map(Number) };
  return vm.runInNewContext(read("js/student-view.js") + "\nStudentView", c);
}
test("傳給學生畫面的資料不含作答、分享、比分、點名和分組", () => {
  const p = { id: "a", type: "form" };
  const out = teacherSide().payload({ lesson: 1, class_label: "八年一班", rev: 3, code: "1234", groups: { 1: 1, 2: 1 }, reps: { a: { 1: 2 } },
    state: { page: "a", draftId: "d", pick: { seat: 2 }, products: { 1: "作答-產品" }, hold: { 1: "b" }, roster: [1, 2],
      pages: { a: { step: 2, published: true, ended: true, share: { 1: "作答-分享" }, now: { d: "作答-發表" }, scores: { 1: 9 }, klHash: "x" }, b: { open: true, share: "作答-別頁" } } } }, p);
  assert.doesNotMatch(JSON.stringify(out), /作答-|pick|scores|klHash|roster|draftId|reps|"b"/);
  assert.deepEqual(JSON.parse(JSON.stringify(out.state.pages)), { a: { step: 2, open: true, openedAt: 0 } });
});

function previewSide(search, embedded) {
  const store = new Map([["lesson-device", "real"]]), sent = [], on = {}, parent = { postMessage: m => sent.push(m) };
  const c = { console, URLSearchParams, Date, JSON, Math, location: { search, origin: "https://x" }, CLASSROOM_SYNC: { stream: "s" }, net: 0,
    LS: { get: (k, d) => store.has(k) ? store.get(k) : d, set: (k, v) => store.set(k, v), del: k => store.delete(k) },
    pageById: (l, id) => c.LESSONS[l].pages.find(p => p.id === id), LESSONS: { 1: { pages: [{ id: "in", type: "login" }, { id: "a", type: "form", slot: "a" }] } },
    FocusStudent: { leave() { c.net++; } }, toast() {}, S: {}, addEventListener: (k, f) => { on[k] = f; },
    document: { createElement: () => ({}), head: { appendChild() {} } } };
  c.window = c; c.parent = embedded ? parent : c;
  vm.createContext(c);
  vm.runInContext("async function rpc() { net++; } function rpcKeep() { net++; }\n" + read("js/student-preview.js"), c);
  const show = page => on.message({ source: parent, origin: "https://x", data: { type: "pdc-student-view", session: { lesson: 1, label: "班", rev: 1, validSeats: [5, 6], state: { page, pages: {} } } } });
  return { c, store, sent, show, on };
}
test("示範的送出只留在記憶體，不連線、不改這台存的資料", async () => {
  const { c, store, sent, show } = previewSide("?preview=1", true);
  assert.equal(sent[0].type, "pdc-student-view-ready");
  show("a");
  let r = await c.rpc("lesson_poll", {});
  assert.equal(r.status, "active"); assert.equal(r.mine.length, 0); assert.equal(r.session.reps.a[1], r.seat);
  assert.equal((await c.rpc("lesson_save", { p_page: "a", p_value: { t: "示範" }, p_send: true })).ok, true);
  r = await c.rpc("lesson_poll", {});
  assert.equal(r.mine[0].sent.t, "示範");
  c.LS.set("lesson-device", "fake"); c.FocusStudent.leave("blur"); await c.rpcKeep("lesson_focus", {});
  assert.equal(store.get("lesson-device"), "real"); assert.equal(c.net, 0);
});
test("登入頁先看到輸入座號，按登入才進去；換到下一頁就直接看上課畫面", async () => {
  const { c, show } = previewSide("?preview=1", true);
  show("in");
  assert.equal((await c.rpc("lesson_poll", {})).status, "none");
  assert.equal((await c.rpc("lesson_join", { p_seat: 9 })).error, "BAD_SEAT");
  await c.rpc("lesson_join", { p_seat: 6 });
  assert.equal((await c.rpc("lesson_poll", {})).seat, 6);
  const b = previewSide("?preview=1", true); b.show("a");
  assert.equal((await b.c.rpc("lesson_poll", {})).status, "active");
});
test("不是投影嵌進去的就是一般學生頁；別的來源傳來的資料不理", async () => {
  for (const [q, e] of [["?preview=1", false], ["?c=1234", true]]) { const { c } = previewSide(q, e); await c.rpc("x"); assert.equal(c.net, 1); }
  const { on, c } = previewSide("?preview=1", true);
  on.message({ source: {}, origin: "https://x", data: { type: "pdc-student-view", session: {} } });
  const r = await Promise.race([c.rpc("lesson_poll", {}), new Promise(r => setTimeout(() => r("等待"), 30))]);
  assert.equal(r, "等待");
});

/* 控制台的「看他的畫面」 */
const SES = { active: true, lesson: 1, class_label: "班", seats: 3, rev: 4, code: "1234", groups: { 1: 1, 2: 1, 3: 2 }, reps: {}, ai_ops: {}, state: { page: "a" } };
const R = (page, owner, t) => ({ page, owner, data: { t }, sent: null, sent_ms: null, attempts: null, hidden: false });
test("看某一位學生：只有他自己和他那一組的作答", () => {
  const V = teacherSide(), rows = [R("a", "p1", "一號"), R("a", "p2", "二號"), R("a", "p3", "三號"), R("a", "g1", "一組"), R("a", "g2", "二組")];
  const w = V.watch(SES, rows, [{ seat: 1, status: "active" }], 1);
  assert.equal(w.status, "active"); assert.equal(w.group, 1);
  const s = JSON.stringify(w); assert.match(s, /一號/); assert.match(s, /一組/); assert.doesNotMatch(s, /二號|三號|二組|1234/);
  assert.equal(V.watch(SES, rows, [], 1).status, "none");
  assert.equal(V.watch(SES, rows, [{ seat: 1, status: "pending" }], 1).status, "pending");
  assert.equal(V.watch(SES, rows, [{ seat: 1, status: "revoked" }], 1).status, "none");
  assert.equal(V.watch(Object.assign({}, SES, { active: false }), rows, [], 1).error, "NO_SESSION");
});
test("看某一位學生：送出、登入、點按都不收；課堂關閉後找不到課", async () => {
  const { c, on } = previewSide("?preview=1", true); c.Clock = { now: () => 9 };
  const send = watch => on.message({ source: c.parent, origin: "https://x", data: { type: "pdc-student-view", code: "1234", watch } });
  send({ ok: true, status: "active", mine: [] });
  for (const f of ["lesson_save", "lesson_join", "lesson_draw_cards", "lesson_sort_submit"]) assert.equal((await c.rpc(f, { p_page: "a", p_value: {} })).error, "CLOSED");
  assert.equal((await c.rpc("lesson_poll")).mine.length, 0); assert.equal((await c.rpc("lesson_find")).code, "1234"); assert.equal(c.net, 0);
  const hit = []; const e = (type, key) => ({ type, key, target: {}, preventDefault: () => hit.push("擋"), stopImmediatePropagation: () => hit.push("停") });
  on.click(e("click")); on.input(e("input")); assert.deepEqual(hit, ["停", "擋", "停", "擋"]);
  on.keydown(e("keydown", "PageDown")); assert.equal(hit.length, 4);
  send({ ok: false, error: "NO_SESSION" }); assert.equal((await c.rpc("lesson_find")).code, null);
});
test("畫板程式是登入後才載的：載好以後，示範畫的圖還是不上傳、不留草稿；一般的學生頁照常連線", async () => {
  const { createEnv } = require("./helpers/env.cjs");
  const open = async (search, embedded) => {
    const env = createEnv({ page: "student", search, before(e) {
      if (embedded) Object.defineProperty(e.window, "parent", { value: { postMessage() {} } });
      e.rpc.fallback({ ok: false, error: "NO_SESSION" });
    } });
    assert.equal(env.run("typeof SKAPI"), "undefined", "一開頁還沒有畫板程式");
    const done = env.run("CourseLoader.ensureSketch()"); await env.flush(); assert.equal(await done, true);
    return env;
  };
  const up = env => env.run("SKAPI.upload")({ code: "1234", device: "d", page: "a", images: { full: "x" } });
  const demo = await open("?preview=1", true), before = demo.fetch.calls.length;
  assert.equal((await up(demo)).ok, true);
  await demo.run("SK.drafts.save")("k", { strokes: [1] }); assert.equal(await demo.run("SK.drafts.load")("k"), null);
  assert.equal(demo.fetch.calls.length, before, "示範的圖不能送出去");
  assert.deepEqual(demo.rpc.names(), []);
  // 不是嵌進投影的就是真的學生頁，上傳要是原本那一支
  const kid = await open("?preview=1", false), code = env => String(env.run("SKAPI.upload"));
  assert.match(code(kid), /"\/upload"/); assert.doesNotMatch(code(demo), /"\/upload"/);
});
test("Karel 的格子圖每次畫出來都一樣：學生頁和投影靠「HTML 沒變」決定不重畫，編號會變的話每次更新都會整頁閃一下", () => {
  const { createEnv } = require("./helpers/env.cjs"), env = createEnv({ page: "teacher" }), map = env.run("karelMap");
  const a = { w: 4, h: 3, k: [1, 1, "E"], b: [[2, 2]] }, b = { ...a, b: [[3, 2]] };
  assert.equal(map(a), map(a)); assert.equal(map({ maps: [a, b] }), map({ maps: [a, b] }));
  const id = html => /<filter id="(\w+)"/.exec(html)[1];
  assert.notEqual(id(map(a)), id(map(b)), "不同的圖編號不同，同一頁放兩張才不會互相影響");
});
