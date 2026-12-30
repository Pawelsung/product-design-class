// Karel Lab 視窗（js/tools/karel.js）的兩件事：
// 一、老師收件、換頁、重設讓 Lab 被動關掉時，用 toast 說明原因；學生自己關的不提示；「已經存起來了」只在真的存到時才說。
// 二、進到 Karel 課、還沒開 Lab 時，在背景把 Python 執行環境等大檔一個一個抓進離線快取；抓過的不再抓。
// 這個檔案不能出現任何一題的解法。
const test = require("node:test");
const assert = require("node:assert");
const vm = require("vm"), fs = require("fs"), path = require("path");
const root = path.join(__dirname, "../");
const SRC = fs.readFileSync(root + "js/tools/karel.js", "utf8");
const tick = () => new Promise(r => setImmediate(r));
const settle = async () => { for (let i = 0; i < 30; i++) await tick(); };

/* ---------- 一、被動關閉的說明 ---------- */

// 假的學生頁：一位學生、一頁 Karel 題。onPage＝這一頁還在畫面上；mutate() 模擬課堂重畫（MutationObserver 觸發）
function page(o = {}) {
  const toasts = [], listeners = [], observers = [];
  const frame = { contentWindow: { postMessage() {} }, contentDocument: { body: { style: {} } } };
  const button = {}, status = {};
  const box = { querySelector: s => s === "iframe" ? frame : s === "span" ? status : button, remove() { box.removed = true; }, showModal() {} };
  const st = { onPage: true, open: true, row: null, local: null, saves: 0 };
  const S = { phase: "active", seat: 7, session: { state: { draftId: "d1", resetAt: 0 } } };
  const pstate = { resetAt: 0 };
  const P = { id: "k1", type: "karel", task: "t", question: "題目" };
  const api = {
    S, toast: m => toasts.push(m), isOpen: () => st.open, ps: () => pstate,
    server: () => st.row, val: () => st.local, setVal: (p, part, v) => { st.local = v; },
    queueDraft() {}, statusBox: () => "",
    // 繳交：照資料庫的做法，整包變成已繳交
    save: async () => { st.saves++; st.row = { data: st.local, sent: JSON.parse(JSON.stringify(st.local)), sent_ms: 1 }; }
  };
  if (o.teacher) { delete api.S; api.T = { session: { id: "s1" } }; }
  let tool; const locals = [];
  const ctx = vm.createContext({
    TextEncoder, console, JSON, Date,
    MutationObserver: class { constructor(f) { this.f = f; observers.push(this); } observe() { this.on = true; } disconnect() { this.on = false; } },
    getComputedStyle: () => ({ fontFamily: "" }),
    document: { getElementById: () => ({}), querySelector: () => st.onPage ? {} : null, createElement: () => { box.removed = false; return box; }, body: { appendChild() {} } },
    location: { origin: "https://school.test" },
    window: { addEventListener: (t, f) => { if (t === "message") listeners.push(f); } },
    registerTool: (name, def) => { tool = def; }, toolLocal: f => { locals.push(f); return f; }, esc: s => String(s)
  });
  vm.runInContext(SRC, ctx);
  const send = data => listeners[0]({ origin: "https://school.test", source: frame.contentWindow, data });
  return {
    P, S, st, pstate, api, toasts, box, button, tool, send,
    open: () => tool.studentClick(P, { dataset: { op: "start" } }, api),
    notes: () => tool.studentClick(P, { dataset: { op: "notes" } }, api),
    demo: () => tool.teacherClick(P, { dataset: { op: "demo" } }, api),
    mutate: () => observers.filter(x => x.on).forEach(x => x.f()),
    // 照 js/tools.js 的 clearToolLocal()：函式就叫用，物件就清空
    switchUser: () => locals.forEach(o => { if (typeof o === "function") o(); else Object.keys(o).forEach(k => delete o[k]); })
  };
}
// Lab 傳來一次草稿；synced＝課堂已經把這一份存到平台上
async function typed(w, code, synced) {
  await w.send({ kind: "draft", code });
  if (synced) w.st.row = { data: JSON.parse(JSON.stringify(w.st.local)), sent: w.st.row && w.st.row.sent };
}

test("老師收件：Lab 關掉並說明原因；程式已經存到平台上才說「已經存起來了」", async () => {
  const w = page(); w.open();
  await typed(w, "# 第一版", true);
  w.mutate(); assert.strictEqual(w.box.removed, false, "還在作答中，重畫不會關掉 Lab"); assert.deepStrictEqual(w.toasts, []);
  w.st.open = false; w.mutate();
  assert.strictEqual(w.box.removed, true, "Lab 關掉");
  assert.deepStrictEqual(w.toasts, ["老師已經收件。你寫的程式已經存起來了。"]);
  w.mutate(); assert.strictEqual(w.toasts.length, 1, "關掉之後不會重複提示");
});

test("老師收件時最後改的還沒存到平台上：照實說可能還沒存到，不說已經存起來了", async () => {
  const w = page(); w.open();
  await typed(w, "# 第一版", true);
  await typed(w, "# 第一版，又多打了幾個字", false);
  w.st.open = false; w.mutate();
  assert.deepStrictEqual(w.toasts, ["老師已經收件。最後改的地方可能還沒存到，之前存好的還在。"]);
  // 平台上完全沒有這一頁的資料也一樣
  const n = page(); n.open(); await typed(n, "# 只打了一點", false);
  n.st.open = false; n.mutate();
  assert.deepStrictEqual(n.toasts, ["老師已經收件。最後改的地方可能還沒存到，之前存好的還在。"]);
});

test("平台存回來的資料欄位順序不同（資料庫會重排）也算同一份", async () => {
  const w = page(); w.open();
  await w.send({ kind: "send", code: "# 交出去的", result: "1 / 1 通過" });
  await typed(w, "# 交了之後又改", false);
  const d = w.st.local; // {code, result, at, draft}
  w.st.row = { data: { at: d.at, draft: d.draft, result: d.result, code: d.code }, sent: w.st.row.sent };
  w.st.open = false; w.mutate();
  assert.deepStrictEqual(w.toasts, ["老師已經收件。你寫的程式已經存起來了。"]);
});

test("繳交成功後老師收件：說已經存起來了", async () => {
  const w = page(); w.open();
  await w.send({ kind: "send", code: "# 交出去的", result: "1 / 1 通過" });
  assert.strictEqual(w.st.saves, 1);
  w.st.open = false; w.mutate();
  assert.deepStrictEqual(w.toasts, ["老師已經收件。你寫的程式已經存起來了。"]);
});

test("開了 Lab 沒改任何東西就被收件：只說明原因，不提存檔", () => {
  const w = page(); w.open();
  w.st.open = false; w.mutate();
  assert.deepStrictEqual(w.toasts, ["老師已經收件，Karel Lab 先關起來。"]);
});

test("老師換頁：說明是換頁；存檔的說法照實際情況", async () => {
  const a = page(); a.open(); await typed(a, "# 寫好了", true);
  a.st.onPage = false; a.mutate();
  assert.strictEqual(a.box.removed, true);
  assert.deepStrictEqual(a.toasts, ["老師換頁了。你寫的程式已經存起來了。"]);
  const b = page(); b.open(); await typed(b, "# 還在打", false);
  b.st.onPage = false; b.mutate();
  assert.deepStrictEqual(b.toasts, ["老師換頁了。最後改的地方可能還沒存到，之前存好的還在。"]);
  const c = page(); c.open();
  c.st.onPage = false; c.mutate();
  assert.deepStrictEqual(c.toasts, ["老師換頁了，Karel Lab 先關起來。"]);
});

test("老師重設作答（整堂或這一頁）：說明是重設，不說程式已經存起來", async () => {
  const a = page(); a.open(); await typed(a, "# 寫好了", true);
  a.pstate.resetAt = 5; a.mutate();
  assert.strictEqual(a.box.removed, true);
  assert.deepStrictEqual(a.toasts, ["老師重設了作答，Karel Lab 先關起來。"]);
  const b = page(); b.open(); await typed(b, "# 寫好了", true);
  b.S.session.state.resetAt = 9; b.st.onPage = false; b.mutate();
  assert.deepStrictEqual(b.toasts, ["老師重設了作答，Karel Lab 先關起來。"]);
});

test("學生自己按「返回課堂」、按 Esc 關掉：不提示", async () => {
  const w = page(); w.open(); await typed(w, "# 寫到一半", false);
  w.button.onclick({ type: "click" });
  assert.strictEqual(w.box.removed, true); assert.deepStrictEqual(w.toasts, []);
  w.open(); w.box.oncancel({ type: "cancel" });
  assert.strictEqual(w.box.removed, true); assert.deepStrictEqual(w.toasts, []);
  // 老師剛收件、畫面還沒重畫的那一瞬間自己按返回，也算自己關的
  w.open(); w.st.open = false; w.button.onclick({ type: "click" });
  assert.strictEqual(w.box.removed, true); assert.deepStrictEqual(w.toasts, []);
  w.st.open = true; w.open(); w.st.open = false; w.box.oncancel({ type: "cancel" });
  assert.deepStrictEqual(w.toasts, []);
  w.st.open = true;
  // 關掉之後老師才收件：Lab 已經不在了，也不提示
  w.st.open = false; w.mutate();
  assert.deepStrictEqual(w.toasts, []);
});

test("換人登入、課堂結束或被登出造成的關閉：不提示（那些畫面自己有說明）", async () => {
  const a = page(); a.open(); await typed(a, "# x", true);
  a.switchUser();
  assert.strictEqual(a.box.removed, true); assert.deepStrictEqual(a.toasts, []);
  const b = page(); b.open(); await typed(b, "# x", true);
  b.S.seat = 8; b.mutate();
  assert.strictEqual(b.box.removed, true); assert.deepStrictEqual(b.toasts, [], "座號換了不提示");
  const c = page(); c.open(); await typed(c, "# x", true);
  c.S.phase = "waitclass"; c.st.onPage = false; c.mutate();
  assert.strictEqual(c.box.removed, true); assert.deepStrictEqual(c.toasts, [], "不在上課中不提示");
});

test("互動講義：換頁被關掉時說明；收件不會關講義", () => {
  const w = page(); w.notes();
  w.st.open = false; w.mutate();
  assert.strictEqual(w.box.removed, false, "收件後講義還開著"); assert.deepStrictEqual(w.toasts, []);
  w.st.onPage = false; w.mutate();
  assert.strictEqual(w.box.removed, true);
  assert.deepStrictEqual(w.toasts, ["老師換頁了，互動講義先關起來。"]);
});

test("老師的示範視窗被關掉：不提示", async () => {
  const w = page({ teacher: true }); await w.demo();
  w.st.onPage = false; w.mutate();
  assert.strictEqual(w.box.removed, true); assert.deepStrictEqual(w.toasts, []);
});

/* ---------- 二、背景預抓 ---------- */

const BASE = "https://school.test/class/";
const V = "?v=20260102-3";
const OWN = ["app.js", "course.js", "class.css", "style.css", "worker.js", "engine.py", "worlds.json"];   // Lab 自己的小檔，都帶版本號
const SMALL = ["index.html", ...OWN.map(f => f + V)].map(f => "karel/" + f);
const WARM = ["codemirror/lib/codemirror.css", "codemirror/mode/python/python.js", "codemirror/lib/codemirror.js",
  "pyodide/pyodide.js", "pyodide/pyodide-lock.json", "pyodide/pyodide.asm.js", "pyodide/python_stdlib.zip", "pyodide/pyodide.asm.wasm"].map(f => BASE + "karel/" + f);

// 載入 karel.js，記下它發了哪些請求。o：controller（sw.js 已經接手）、cached（快取裡已有的網址）、idle（有沒有 requestIdleCallback）、fail（哪個網址抓不到）
function loadPage(o = {}) {
  const calls = [], idle = [], timers = [], swListeners = {}, bodies = [];
  let flying = 0, maxFlying = 0;
  const cached = new Set(o.cached || []);
  const nav = o.noSW ? {} : { serviceWorker: { controller: o.controller === false ? null : {}, addEventListener: (t, f, opt) => { swListeners[t] = { f, opt }; } } };
  if (o.saveData) nav.connection = { saveData: true };
  const sandbox = {
    TextEncoder, console, URL, JSON,
    MutationObserver: class { observe() {} disconnect() {} },
    document: { getElementById: () => ({}), querySelector: () => ({}), createElement: () => ({ querySelector: () => ({}), remove() {}, showModal() {} }), body: { appendChild() {} } },
    location: { origin: "https://school.test", protocol: o.protocol || "https:", href: BASE + (o.page || "index.html") + "?code=ABCD", pathname: "/class/" + (o.page || "index.html") },
    window: { addEventListener() {} }, navigator: nav,
    fetch: url => {
      calls.push(String(url));
      if (url === "karel/index.html") return Promise.resolve({ ok: true, text: async () => `<script defer src="./app.js${V}"></script>` });
      if (!/^https:/.test(url)) return Promise.reject(new Error("小檔的請求在這裡不重要"));
      if (o.fail && url.endsWith(o.fail)) return o.fail404 ? Promise.resolve({ ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) }) : Promise.reject(new TypeError("Failed to fetch"));
      flying++; maxFlying = Math.max(maxFlying, flying);
      // 內容讀完才算這一個抓完
      return Promise.resolve({ ok: true, arrayBuffer: () => new Promise(done => bodies.push(() => { flying--; cached.add(url); done(new ArrayBuffer(0)); })) });
    },
    setTimeout: (f, ms) => { timers.push({ f, ms }); return timers.length; },
    registerTool: (n, def) => { sandbox.tool = def; }, toolLocal: f => f, esc: s => String(s)
  };
  if (!o.noCaches) sandbox.caches = { match: async url => cached.has(url) ? {} : undefined };
  if (o.idle !== false) sandbox.requestIdleCallback = (f, opt) => { idle.push({ f, opt }); };
  vm.runInContext(SRC, vm.createContext(sandbox));
  const warmCalls = () => calls.filter(u => /^https:/.test(u));
  // 讓排好的下載一個一個做完
  const drain = async () => { for (let i = 0; i < 40; i++) { await settle(); const b = bodies.shift(); if (b) b(); } await settle(); };
  return { calls, warmCalls, idle, timers, swListeners, bodies, drain, sandbox, get maxFlying() { return maxFlying; } };
}

test("預抓：載入當下只問 Lab 的網頁和它的小檔（照網頁寫的版本號），大檔等頁面閒下來才開始", async () => {
  const w = loadPage();
  await settle();
  assert.deepStrictEqual(w.calls, SMALL, "載入當下的請求");
  assert.strictEqual(w.idle.length, 1, "排了一次 requestIdleCallback"); assert.strictEqual(w.timers.length, 0);
  w.idle[0].f(); await w.drain();
  assert.deepStrictEqual(w.warmCalls(), WARM, "照順序抓：小的先，最大的 wasm 最後");
  assert.strictEqual(w.maxFlying, 1, "同一時間只有一個下載");
});

test("預抓：一個抓完才抓下一個", async () => {
  const w = loadPage(); w.idle[0].f(); await settle();
  assert.deepStrictEqual(w.warmCalls(), WARM.slice(0, 1), "第一個還沒讀完，不會開第二個");
  w.bodies.shift()(); await settle();
  assert.deepStrictEqual(w.warmCalls(), WARM.slice(0, 2));
});

test("預抓：沒有 requestIdleCallback（舊 iPad）改用 setTimeout 延後", async () => {
  const w = loadPage({ idle: false });
  assert.strictEqual(w.timers.length, 1); assert.ok(w.timers[0].ms >= 1000, "至少延後一秒");
  assert.deepStrictEqual(w.warmCalls(), []);
  w.timers[0].f(); await w.drain();
  assert.deepStrictEqual(w.warmCalls(), WARM);
});

test("預抓：這台裝置的快取裡已經有的不再抓；全部都有就一個請求也不發", async () => {
  const some = loadPage({ cached: WARM.filter(u => /pyodide/.test(u)) });
  some.idle[0].f(); await some.drain();
  assert.deepStrictEqual(some.warmCalls(), WARM.filter(u => !/pyodide/.test(u)), "只抓還沒有的");
  const all = loadPage({ cached: WARM });
  all.idle[0].f(); await all.drain();
  assert.deepStrictEqual(all.warmCalls(), [], "已經抓過：不再下載那 14 MB");
});

test("預抓：抓不到（斷網或回錯誤）就安靜停下，不往下抓、不丟錯誤", async () => {
  for (const fail404 of [false, true]) {
    const w = loadPage({ fail: "codemirror/lib/codemirror.css", fail404 });
    w.idle[0].f(); await w.drain();
    assert.deepStrictEqual(w.warmCalls(), WARM.slice(0, 1), "停在抓不到的那一個");
  }
});

test("預抓：sw.js 還沒接手這一頁時先等，接手後才開始；本機預覽（永遠不會接手）就不抓", async () => {
  const w = loadPage({ controller: false });
  assert.strictEqual(w.idle.length, 0, "還沒排");
  assert.ok(w.swListeners.controllerchange, "等 controllerchange"); assert.strictEqual(w.swListeners.controllerchange.opt.once, true, "只聽一次");
  await settle(); assert.deepStrictEqual(w.warmCalls(), []);
  w.swListeners.controllerchange.f(); assert.strictEqual(w.idle.length, 1);
  w.idle[0].f(); await w.drain();
  assert.deepStrictEqual(w.warmCalls(), WARM);
});

test("預抓：沒有離線快取、沒有 service worker、開了省流量、用 file: 開、或是作業頁（在家用手機開），都不抓", async () => {
  for (const o of [{ noCaches: true }, { noSW: true }, { saveData: true }, { protocol: "file:" }, { page: "hw.html" }]) {
    const w = loadPage(o);
    assert.strictEqual(w.idle.length + w.timers.length, 0, JSON.stringify(o) + " 不排預抓");
    await settle(); assert.deepStrictEqual(w.warmCalls(), []);
  }
});

test("預抓到一半學生開了 Lab：停下來，不和 Lab 同時下載同一個檔", async () => {
  const w = loadPage(); w.idle[0].f(); await settle();
  assert.strictEqual(w.warmCalls().length, 1);
  const api = { S: { phase: "active", seat: 1, session: { state: {} } }, isOpen: () => true, ps: () => ({}) };
  w.sandbox.tool.studentClick({ id: "k1", task: "t" }, { dataset: { op: "start" } }, api);
  await w.drain();
  assert.strictEqual(w.warmCalls().length, 1, "Lab 開了之後不再往下抓");
});

test("預抓的清單和 Lab 實際會載入的檔對得上，而且檔案都在", () => {
  const html = fs.readFileSync(root + "karel/index.html", "utf8");
  const used = [...html.matchAll(/(?:href|src)="\.\/((?:codemirror|pyodide)[^"]+)"/g)].map(m => m[1]);
  assert.ok(used.length >= 3, "index.html 裡找得到編輯器的檔");
  const own = [...html.matchAll(/(?:href|src)="\.\/([\w.-]+\.(?:js|css))\?v=/g)].map(m => m[1]);
  assert.ok(own.length >= 4); for (const f of own) assert.ok(OWN.includes(f), "Lab 用到的 " + f + " 在小檔清單裡");
  for (const f of OWN) assert.ok(fs.existsSync(root + "karel/" + f), "karel/" + f + " 存在");
  const list = WARM.map(u => u.slice((BASE + "karel/").length));
  for (const f of used) assert.ok(list.includes(f), "Lab 用到的 " + f + " 在預抓清單裡");
  for (const f of list) assert.ok(fs.existsSync(root + "karel/" + f), "karel/" + f + " 存在");
  assert.match(fs.readFileSync(root + "karel/worker.js", "utf8"), /importScripts\('\.\/pyodide\/pyodide\.js'\)/, "worker 從 karel/pyodide 載入 Python");
  assert.match(fs.readFileSync(root + "karel/app.js", "utf8"), /fetch\('\.\/worlds\.json'\+version\)/, "Lab 會讀 worlds.json");
  // 大檔要被 sw.js 當成固定內容，否則每次開 Lab 都會在背景重抓一次
  const sw = fs.readFileSync(root + "sw.js", "utf8");
  assert.match(sw, /PINNED_LOCAL = \/\\\/karel\\\/\(pyodide\|codemirror\)\\\/\//, "sw.js 把 karel/pyodide、karel/codemirror 當成固定內容");
});
