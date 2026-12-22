/* 示範模式：控制台、投影、學生分頁共用同一份資料。每次讀寫都要排隊，只是讀的輪詢不能寫回，
   不然慢一步的分頁會用舊資料蓋掉別人剛寫的，控制台會一直衝突。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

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
