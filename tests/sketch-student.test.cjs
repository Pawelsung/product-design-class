/* 學生頁的手寫畫板（js/tools/sketch.js）：送出流程、請求編號、草稿鍵隔離、作答值不含圖檔、臨時畫板的換頁。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const SK = require("../js/sketch.js");
const SKT = require("../js/tools/sketch.js");
const ROOT = path.join(__dirname, "..");

const stroke = (x = 1) => ({ t: "pen", c: "#000", z: 8, p: [x, 1, 50, 60] });
function docWith(...strokes) { const d = SK.newDoc(); d.strokes.push(...strokes); return d; }
/* 假的後端：記下每一次呼叫 */
function rig(over = {}) {
  const log = { exportSet: 0, uploads: [], saves: [] };
  let n = 0, open = true, version = 0;
  const seen = new Map();
  const d = {
    st: { rq: null, up: null, dropped: false }, cur: null, text: "", doc: null,
    make: () => "req-" + (++n), isOpen: () => open,
    exportSet: async () => { log.exportSet++; return { w: 2048, h: 1536, images: { thumb: "T", mid: "M", full: "F" } }; },
    upload: async a => { log.uploads.push(a.req); if (d.fail) return { ok: false, error: d.fail }; if (!seen.has(a.req)) seen.set(a.req, ++version); return { ok: true, v: seen.get(a.req) }; },
    save: async value => { log.saves.push(value); if (d.saveFails) return false; d.cur = value.sk; return true; }
  };
  return Object.assign(d, over, { log, close() { open = false; } });
}

test("只寫字：不合成圖、不呼叫上傳，照原本的路存", async () => {
  const d = rig({ text: "  機翼要寬一點  " });
  const r = await SKT.submit(d);
  assert.equal(r.ok, true); assert.equal(r.uploaded, false);
  assert.equal(d.log.exportSet, 0); assert.deepEqual(d.log.uploads, []);
  assert.deepEqual(d.log.saves, [{ text: "機翼要寬一點", sk: null }]);
});

test("什麼都沒有不能送；老師收件後不上傳也不存", async () => {
  const a = rig();
  assert.deepEqual(await SKT.submit(a), { ok: false, error: "EMPTY", uploaded: false });
  const b = rig({ doc: docWith(stroke()), text: "有寫" }); b.close();
  assert.equal((await SKT.submit(b)).error, "CLOSED");
  assert.deepEqual([b.log.exportSet, b.log.uploads.length, b.log.saves.length], [0, 0, 0]);
});

test("有手寫：先上傳拿到版本，作答值才帶 sk；上傳失敗就不存、不算交出去", async () => {
  const d = rig({ doc: docWith(stroke()), text: "看圖" });
  d.fail = "NETWORK";
  const bad = await SKT.submit(d);
  assert.deepEqual([bad.ok, bad.error, bad.uploaded], [false, "NETWORK", false]);
  assert.deepEqual(d.log.saves, [], "上傳失敗不能只交文字");
  assert.equal(d.st.up, null);
  d.fail = null;
  const ok = await SKT.submit(d);
  assert.equal(ok.ok, true);
  assert.deepEqual(d.log.saves, [{ text: "看圖", sk: { v: 1, w: 2048, h: 1536 } }]);
  assert.deepEqual(d.log.uploads, ["req-1", "req-1"], "同一份內容重試沿用同一個 req");
});

test("req：內容沒變沿用，筆跡改了才換新的；重交後版本加一", async () => {
  const d = rig({ doc: docWith(stroke()) });
  await SKT.submit(d);
  d.doc = docWith(stroke(), stroke(9));
  const r = await SKT.submit(d);
  assert.deepEqual(d.log.uploads, ["req-1", "req-2"]);
  assert.equal(r.value.sk.v, 2);
  const a = SKT.reqFor(null, "s1", () => "x"), b = SKT.reqFor(a, "s1", () => "y"), c = SKT.reqFor(b, "s2", () => "z");
  assert.deepEqual([a.req, b.req, c.req], ["x", "x", "z"]);
});

test("圖已經傳上去、只是文字那一段沒存成：再按一次不重傳，也不多一版", async () => {
  const d = rig({ doc: docWith(stroke()), text: "a" });
  d.saveFails = true;
  const r1 = await SKT.submit(d);
  assert.deepEqual([r1.ok, r1.error, r1.uploaded], [false, "SAVE", true]);
  d.saveFails = false;
  const r2 = await SKT.submit(d);
  assert.equal(r2.ok, true); assert.equal(r2.uploaded, false);
  assert.equal(d.log.uploads.length, 1);
  assert.equal(r2.value.sk.v, 1);
  // 只改文字再交：圖沒變，不上傳
  d.text = "b"; await SKT.submit(d);
  assert.equal(d.log.uploads.length, 1);
  assert.deepEqual(d.log.saves.at(-1), { text: "b", sk: { v: 1, w: 2048, h: 1536 } });
});

test("拿掉手寫再交：sk 變成 null；原稿不在這台時保留已交的那一版", async () => {
  const sk = { v: 3, w: 2048, h: 1536 };
  assert.deepEqual(SKT.plan({ sig: "", up: null, dropped: true, cur: sk }), { upload: false, sk: null });
  assert.deepEqual(SKT.plan({ sig: "", up: null, dropped: false, cur: sk }), { upload: false, sk });
  assert.equal(SKT.plan({ sig: "s", up: { sig: "old", sk }, dropped: false, cur: sk }).upload, true);
  assert.equal(SKT.drawDirty({ sig: "s", up: { sig: "s", sk }, cur: sk }), false);
  assert.equal(SKT.drawDirty({ sig: "s2", up: { sig: "s", sk }, cur: sk }), true);
  assert.equal(SKT.drawDirty({ sig: "s", up: null, cur: null }), true);
  assert.equal(SKT.drawDirty({ sig: "", dropped: true, cur: sk }), true);
  assert.equal(SKT.drawDirty({ sig: "", dropped: false, cur: sk }), false);
});

test("作答值只有文字和版本資訊，不含圖檔、筆跡", () => {
  const v = SKT.answer(" hi ", { v: 2, w: 2048, h: 1536, images: { full: "data:image/webp;base64,AAAA" }, doc: docWith(stroke()), url: "blob:x" });
  assert.deepEqual(v, { text: "hi", sk: { v: 2, w: 2048, h: 1536 } });
  assert.deepEqual(SKT.answer("x", null), { text: "x", sk: null });
  assert.deepEqual(SKT.answer(null, { v: 0 }), { text: "", sk: null });
  assert.ok(JSON.stringify(v).length < 80);
  // 程式裡存進 localStorage 的只有請求編號和指紋
  const src = fs.readFileSync(path.join(ROOT, "js/tools/sketch.js"), "utf8");
  assert.deepEqual([...src.matchAll(/LS\.set\(([^)]*)\)/g)].map(m => m[1]), ['"skreq:" + m.k, { rq: m.rq, up: m.up }']);
  assert.doesNotMatch(src.replace(/\/\*[\s\S]*?\*\//g, ""), /toDataURL|readAsDataURL|localStorage/);
});

test("指紋：空白是空字串，筆跡或照片一動就不同", () => {
  assert.equal(SKT.sig(null), ""); assert.equal(SKT.sig(SK.newDoc()), "");
  const a = docWith(stroke()), b = docWith(stroke()), c = docWith(stroke(2));
  assert.equal(SKT.sig(a), SKT.sig(b));
  assert.notEqual(SKT.sig(a), SKT.sig(c));
  const d = docWith(stroke()); d.imgs.push(SK.placeImage(d, "k1", 800, 600));
  assert.notEqual(SKT.sig(a), SKT.sig(d));
});

test("草稿鍵：換座號、換課堂、換題、重設、另一次臨時活動、換代表，都讀不到別人的", () => {
  const page = { id: "r12-draw", type: "sketch" };
  const base = { code: "1234", sessionId: "ses-a", resetAt: 0, pageResetAt: 0, page, seat: 12, group: 3 };
  const key = o => SK.draftKey(SKT.draftArgs(Object.assign({}, base, o)));
  const k = key({});
  assert.ok(k);
  for (const o of [{ seat: 13 }, { code: "5678" }, { sessionId: "ses-b" }, { resetAt: 5 }, { pageResetAt: 5 }, { page: { id: "r12-x", type: "sketch" } }])
    assert.notEqual(key(o), k, JSON.stringify(o));
  assert.equal(key({ group: 4 }), k, "個人題和組別無關");
  const a1 = { id: "sk-1", type: "sketch", adhoc: true }, a2 = { id: "sk-2", type: "sketch", adhoc: true };
  assert.notEqual(key({ page: a1 }), key({ page: a2 }), "連開兩次臨時活動互不覆寫");
  assert.notEqual(key({ page: a1 }), k);
  const g = { id: "g-draw", type: "sketch", scope: "g", slot: "g-draw" };
  assert.notEqual(key({ page: g, seat: 12 }), key({ page: g, seat: 13 }), "換送出代表");
  assert.notEqual(key({ page: g, group: 3 }), key({ page: g, group: 4 }));
  assert.equal(SKT.draftArgs(Object.assign({}, base, { seat: null })), null, "沒登入不給鍵");
  assert.equal(SKT.draftArgs(Object.assign({}, base, { sessionId: undefined })), null, "課堂沒有編號不存草稿");
});

test("交過的那一張拿不回來：說明不用重交、可以重新整理再看，不再借用「沒有交出去」的送出錯誤", () => {
  assert.equal(SKT.FETCH_FAIL, "這一張現在載不出來。它已經交給老師了，不用重交；等一下重新整理這一頁再看，還是不行就舉手找老師。");
  const src = fs.readFileSync(path.join(ROOT, "js/tools/sketch.js"), "utf8");
  const body = src.slice(src.indexOf("function fetchMine("), src.indexOf("function view("));
  assert.match(body, /m\.remoteErr = FETCH_FAIL;/);
  assert.doesNotMatch(body, /errText/, "送出用的錯誤說明（…再按一次送出）不適用在取回");
});

test("學生頁的畫板登入後才載（清單在 js/course-loader.js）；樣式不另外指定字體", () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8"), loader = fs.readFileSync(path.join(ROOT, "js/course-loader.js"), "utf8");
  assert.doesNotMatch(html, /sketch/, "畫板的程式和樣式不放在一開頁就載的清單裡");
  // 順序：畫板本體 → 收發 → 工具（工具登記時要用到前兩支）
  assert.match(loader, /const SKETCH = \{ styles: \["\.\.\/css\/sketch\.css"\], scripts: \["sketch\.js", "sketch-api\.js"\], tool: "tools\/sketch\.js" \};/);
  for (const f of ["css/sketch.css", "js/sketch.js", "js/sketch-api.js", "js/tools/sketch.js"]) assert.ok(fs.existsSync(path.join(ROOT, f)), f);
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, "js/tools/sketch.js"), "utf8"), /font-family/);
  // 作品圖不進公用快取：離線快取只收 http(s) 的 GET
  assert.match(fs.readFileSync(path.join(ROOT, "sw.js"), "utf8"), /const isAsset = u => \/\^https\?:\$\/\.test\(u\.protocol\)/);
});

/* ---------- 臨時畫板：直接載入學生端 ---------- */
function tablet() {
  const store = new Map(), timers = new Map(), replies = [], events = {};
  const app = { contains: () => true };
  const document = { hasFocus: () => true, getElementById: id => id === "app" ? app : null, addEventListener: (n, cb) => { (events[n] ||= []).push(cb); },
    querySelector: () => null, querySelectorAll: () => [], createElement: () => ({ querySelectorAll: () => [] }) };
  const context = vm.createContext({ document, URLSearchParams, location: { search: "" }, Image: class {}, navigator: {}, window: { scrollTo() {}, addEventListener() {} }, ART: {},
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) },
    setInterval() {}, clearTimeout: id => timers.delete(id), setTimeout: (cb, ms) => { timers.set(cb, ms); return cb; } });
  const run = src => vm.runInContext(src, context);
  for (const f of ["content", "catalog", "common", "tools", "makeup", "focus"]) run(fs.readFileSync(path.join(ROOT, "js", f + ".js"), "utf8"));
  run('registerTool("sketch", { answerable: true, student: p => "[畫板:" + p.id + ":" + p.title + ":" + p.prompt + "]" })');
  for (const f of require("./helpers/env.cjs").pageParts("student")) run(fs.readFileSync(path.join(ROOT, f), "utf8"));
  context.rpc = () => replies.shift();
  run('CODE = "1234"');
  return { app, run, poll(r) { replies.push(r); return run("poll()"); }, type(value) { events.input.forEach(cb => cb({ target: { dataset: { bind: "wall" }, value } })); } };
}
function reply(state) {
  return { ok: true, status: "active", seat: 1, group: 1, session: { id: "lesson-a", lesson: 1, seats: 3, state: Object.assign({ focus: { off: true }, page: "1-2", pages: { "1-2": { open: true } } }, state) } };
}

test("臨時畫板：開著時改看畫板，關掉回原頁，原頁打到一半的字還在；連開兩次是兩頁", async () => {
  const t = tablet();
  await t.poll(reply());
  t.type("原本那一頁寫到一半");
  assert.equal(t.run("effPageId()"), "1-2");
  const pages = extra => Object.assign({ "1-2": { open: true } }, extra);
  await t.poll(reply({ sketch: "sk-101", pages: pages({ "sk-101": { open: true, title: "畫電路", prompt: "畫出來" } }) }));
  assert.equal(t.run("effPageId()"), "sk-101");
  assert.match(t.app.innerHTML, /\[畫板:sk-101:畫電路:畫出來\]/);
  assert.doesNotMatch(t.app.innerHTML, /sk-101<\/b>/, "題號那一格不顯示內部編號");
  assert.equal(t.run("JSON.stringify([curPage().type, curPage().adhoc, curPage().scope || null])"), '["sketch",true,null]');
  assert.equal(t.run("curPage() === curPage()"), true, "同一個活動每次拿到同一個頁面物件");
  await t.poll(reply({ sketch: "sk-102", pages: pages({ "sk-101": { ended: true }, "sk-102": { open: true, title: "第二次" } }) }));
  assert.match(t.app.innerHTML, /\[畫板:sk-102:第二次:\]/);
  assert.notEqual(t.run('dkey({ id: "sk-101" })'), t.run('dkey({ id: "sk-102" })'));
  await t.poll(reply({ sketch: null, pages: pages({ "sk-101": { ended: true }, "sk-102": { ended: true } }) }));
  assert.equal(t.run("effPageId()"), "1-2");
  assert.equal(t.run("val(curPage()).text"), "原本那一頁寫到一半");
  assert.match(t.app.innerHTML, /原本那一頁寫到一半/);
  // 不合格式的編號不理它
  await t.poll(reply({ sketch: "1-3" }));
  assert.equal(t.run("effPageId()"), "1-2");
});
