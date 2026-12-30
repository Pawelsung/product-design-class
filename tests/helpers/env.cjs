/* 共用的測試環境：一個假的瀏覽器分頁，載入網站真正的程式來跑。
   各測試檔不用再自己刻 document、localStorage、計時器，也不用寫死要載入哪幾支 js。

   ── 最常用：開一間假的課堂，學生和老師各開一個分頁 ──────────────────────────
     const { classroom, openStudent, openTeacher } = require("./helpers/env.cjs");

     const room = classroom({ lesson: 801, page: "e1-sort", pageState: { open: true }, seats: 6 });
     const s = await openStudent({ room, seat: 3 });        // 已登入 3 號，畫面已經畫好
     await s.click({ text: "開始 Start" });                 // 點畫面上真的存在的按鈕
     assert.match(s.text(), /主關 1/);                      // 畫面上看得到的文字
     s.rpc.last("lesson_save").p_value                      // 最後一次送出的內容
     const t = await openTeacher({ room });                 // 同一間課堂的老師控制台（mode: "screen" 是投影）
     assert.match(t.text(), /已完成 1/);

   ── 只要環境，自己決定載什麼 ──────────────────────────────────────────────
     const { createEnv } = require("./helpers/env.cjs");
     const env = createEnv({ page: "student", scripts: { until: "js/common.js" } });
     env.run("fmtLeft(75)")                                 // 在那個分頁裡執行一段程式，拿回結果

   createEnv(選項)：
     page          "student"（index.html，預設）、"teacher"、"screen"（teacher.html?mode=screen），或其他 html 檔名
     search        網址的 ?…（例如 "?c=1234"）
     scripts       要載哪些程式。清單一律從 html 裡的 <script src> 依序讀出來：
                     until: "js/common.js"    只載到這一支（含）
                     skip: ["js/focus.js", /sketch/]   不載
                     extra: ["js/tools/arcade.js"]     排在最後追加
                     transform(file, src)     載入前改寫原始碼（回傳新的字串）
                     all: true                連 js/vendor/ 和 js/sw-register.js 也載（預設略過）
                   scripts: false 表示一支都不載
     now           一開始的時間（毫秒），預設 2026-01-05 10:00（台北）。時間只有 tick() 會讓它往前
     localStorage / sessionStorage   一開始的內容：{ 鍵: 值 }，值照網站 LS.set 的方式存成 JSON；也可以傳另一個 env 的 env.storage.local 共用
     random        數字或函式：固定 Math.random
     before(env)   載入程式之前先執行（設定 rpc 回應要放這裡，因為 student.js、teacher.js 一載入就會連線）
     console       "print" 時 console 照常印出；預設記在 env.logs，而且 console.error 會直接丟錯
                   （網站只在「接住了不該發生的例外」時才 console.error，測試裡要馬上看到）

   env 上有：
     run(程式字串)            在分頁裡執行，回傳結果。const／let 宣告的全域（S、T、LESSONS…）也拿得到
     $(選擇器) / $$(選擇器)   找元素（找不到回 null／[]）
     text(目標 = "#app")      畫面上看得到的文字（空白收成一格，hidden 的不算）
     html(目標 = "#app")      innerHTML
     button(文字)             找按鈕（文字完全一樣的優先）
     click(目標)              點一下，等處理完。目標：選擇器、元素，或 { text: "按鈕文字" }。找不到或按鈕是 disabled 會丟錯
                              （傳自己用 document.createElement 做的元素也可以，會暫時掛到畫面上再點）
     type(目標, 文字)         在輸入框打字（focus → 設 value → input 事件）
     choose(目標, 值)         下拉選單選一項（input + change 事件）
     check(目標, 要不要勾)    勾選框／單選鈕
     key(目標, "Enter")       按鍵（keydown、keyup）
     blur()                   離開輸入框（學生頁打字時不重畫，離開才補畫）
     act(act, v, 選項)        直接送一個 data-act 的點擊，畫面上不必真的有那顆按鈕（舊測試搬過來用；新測試請用 click）
     flush()                  等所有已經排好的非同步工作做完
     tick(毫秒)               時間往前走，到期的 setTimeout／setInterval 依序執行（只有這一個分頁；同一間課堂開了好幾個分頁時用 room.tick）
     now()                    現在的假時間
     timers.pending() / timers.count(延遲) / timers.fire(延遲)   看排了哪些計時器、直接觸發某一個（時間不動）
     rpc.on(名稱, 回應)       固定回應；回應可以是資料，或 (args) => 資料／Promise
     rpc.once(名稱, ...回應)  只用一次，排在 on 前面
     rpc.queue(...回應)       不分名稱，照呼叫順序一個一個回
     rpc.calls / rpc.of(名稱) / rpc.last(名稱) / rpc.names()   記下來的呼叫（參數已轉成一般物件，可以直接 deepEqual）
     rpc.fallback(回應)       沒有設定的呼叫怎麼回（預設丟錯：未預期的 RPC）
     fetch.on(網址片段或正規式, 內容, { status }) / fetch.calls   js 直接用 fetch 的地方；沒設定的網址當成斷網
                              （rpc 預設整支換成替身，不經過 fetch；createEnv 的 realRpc: true 才會用網站真的 rpc()）
     storage.local / storage.session    getJSON(k)、setJSON(k, v)、getItem、setItem、keys()
     toasts()                 畫面上的提示訊息
     setOnline(布林) / setHidden(布林)  斷網、切到背景（會送出對應的事件）
     location                 href、search…；location.reloads 是重新整理的次數，location.navigations 是程式要換去的網址（照原樣記，不會真的換頁）
     dialogs                  alert／confirm／prompt 的紀錄；confirmAnswer、promptAnswer 決定回什麼
     load(檔案) / loadLesson(節次)      另外載一支 js／照網站的方式（CourseLoader）載入某一節的教材和工具（要 await）
     loadAllCourses()         一次載入所有課程的教材和工具（清單來自 COURSE_BUNDLES，同步）
     scripts                  實際載入的檔案（照順序）
     styles                   網站動態加上的樣式檔（<link rel="stylesheet">，照順序；網頁裡原本寫的不算）
     document / window / context / selection / logs / spoken（念出來的英文）/ clipboard（複製的文字）/ images

   classroom(選項)：假的課堂伺服器（只在記憶體裡）。
     lesson、page、pageState（這一頁的狀態，預設 { open: true }）、seats（預設 6）、groups（{ 座號: 組別 }，預設每 3 人一組）、
     state（併進課堂狀態；state.pages 會和 page／pageState 那一頁合併，同一頁以 state.pages 為準）、now（伺服器一開始的時間）、responses（一開始就有的作答）、priv（老師限定的資料）、code、id、label
     room.session / room.responses / room.devices    直接改就會反映在下一次輪詢
     room.answer("p3", 頁, 資料, { sent: true })      塞一筆作答（owner："p座號" 或 "g組別"）
     room.setPage(頁, 狀態) / room.patch(state => …)   老師換頁、改狀態（版號加一）
     room.join(裝置, 座號) / room.row(頁, owner) / room.attach(env)
     await room.tick(毫秒)                            伺服器和所有接上的分頁一起往前走，各分頁到期的計時器照時間先後執行
     room.now()                                       伺服器現在的時間。只 tick 其中一個分頁時，伺服器跟著走在最前面的分頁，其他分頁會落後
     回應的欄位照正式的來，不多給：學生的 lesson_poll 沒有課堂 id，作答也沒有 owner、hidden、updated_ms；老師的作答沒有 by。
     學生頁靠狀態裡的 draftId（正式的課堂開課時就會寫入）認出是哪一堂課，才會把草稿留在平板；
     測試沒寫 draftId 時，給學生的回應會自動補上課堂 id。要測沒有 draftId 的舊課堂，用 state: { draftId: undefined }。
   openStudent({ room, seat, join = true, ...createEnv 選項 })、openTeacher({ room, mode = "console", ...createEnv 選項 })
     開好分頁、接上課堂、等第一個畫面畫完，回傳 env（env.room 是那間課堂）。分頁的時間從課堂現在的時間開始（除非自己傳 now）。 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const { Document, addListener, removeListener, visibleText } = require("./dom.cjs");

const ROOT = path.join(__dirname, "..", "..");
const ORIGIN = "https://class.test";
const DEFAULT_NOW = Date.UTC(2026, 0, 5, 2, 0, 0);
const NETWORK = Object.freeze({ ok: false, error: "NETWORK" });
const read = file => fs.readFileSync(path.join(ROOT, file), "utf8");
const plain = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
function deferred() { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; }

/* html 檔裡依序出現的 <script src>（去掉 ?v=…）。行內 <script> 整段略過，裡面用 document.write 寫的不算。 */
function pageScripts(htmlFile) {
  const out = [];
  for (const m of read(htmlFile).matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    const src = /\bsrc\s*=\s*"([^"]+)"/.exec(m[1]);
    if (src) out.push(src[1].replace(/[?#].*$/, ""));
  }
  return out;
}
/* 主檔和從它拆出來的檔，照網頁載入的順序：pageParts("teacher") → [..., "js/teacher.js"]。
   自己組環境的測試用這個，之後再拆檔就不必一個一個改清單。
   js/student-preview.js 不算：它是投影「學生畫面」用的假連線，不是從 student.js 拆出來的 */
const PART_OF = { teacher: /^js\/teacher(-[\w-]+)?\.js$/, student: /^js\/student(-(?!preview\.)[\w-]+)?\.js$/ };
const pageParts = side => pageScripts(side === "teacher" ? "teacher.html" : "index.html").filter(f => PART_OF[side].test(f));
/* 只要檔名（不含 js/ 和 .js），給自己組路徑的測試用 */
const partNames = side => pageParts(side).map(f => path.basename(f, ".js"));
/* 上面那些檔合起來的原始碼文字 */
const partsSource = side => pageParts(side).map(read).join("\n");
const htmlOf = page => page === "student" ? "index.html" : page === "teacher" || page === "screen" ? "teacher.html" : page;

class FakeStorage {
  constructor(init) { this.data = new Map(); for (const [k, v] of Object.entries(init || {})) this.setJSON(k, v); }
  get length() { return this.data.size; }
  key(i) { return [...this.data.keys()][i] ?? null; }
  getItem(k) { return this.data.has(String(k)) ? this.data.get(String(k)) : null; }
  setItem(k, v) { if (this.full) throw new Error("QuotaExceededError"); this.data.set(String(k), String(v)); }
  removeItem(k) { this.data.delete(String(k)); }
  clear() { this.data.clear(); }
  keys() { return [...this.data.keys()]; }
  getJSON(k) { const v = this.getItem(k); return v === null ? null : JSON.parse(v); }
  setJSON(k, v) { this.data.set(String(k), JSON.stringify(v)); }
}

function createEnv(o = {}) {
  const page = o.page || "student", htmlFile = htmlOf(page);
  const env = { page, logs: [], dialogs: [], spoken: [], clipboard: [], images: [], scripts: [], styles: [], confirmAnswer: true, promptAnswer: null };
  let jobs = 0; // 還沒做完的「真的」非同步工作（動態載入的 <script>）
  const jobErrors = []; // 動態載入時丟出來的錯，留到下一次 flush() 再丟，測試才接得到

  /* ---------- 時間與計時器 ---------- */
  const clock = { now: o.now ?? DEFAULT_NOW, seq: 0, list: new Map() };
  const addTimer = (fn, delay, repeat, args) => {
    if (typeof fn !== "function") return 0;
    const id = ++clock.seq, ms = Math.max(0, +delay || 0);
    clock.list.set(id, { id, fn, args, delay: ms, at: clock.now + ms, repeat });
    return id;
  };
  const runTimer = t => {
    if (t.repeat) t.at = clock.now + Math.max(1, t.delay); else clock.list.delete(t.id);
    return t.fn(...t.args);
  };
  const nextDue = limit => { let best = null; for (const t of clock.list.values()) if (t.at <= limit && (!best || t.at < best.at || (t.at === best.at && t.id < best.id))) best = t; return best; };
  // 時間每次往前走都通知（課堂的時鐘靠這個跟上，見 classroom 的 room.attach）
  const watchers = [];
  const setNow = ms => { clock.now = ms; for (const fn of watchers) fn(ms); };
  env.now = () => clock.now;
  // 給 room.tick() 用的：一次推進好幾個分頁時，要能看每個分頁下一個到期的計時器、把時間直接撥到某一刻
  env.clock = {
    watch(fn) { if (!watchers.includes(fn)) watchers.push(fn); },
    advance(to) { if (to > clock.now) setNow(to); },
    next: limit => nextDue(limit),
    run: t => runTimer(t)
  };
  env.timers = {
    pending: () => [...clock.list.values()].map(t => ({ id: t.id, delay: t.delay, at: t.at, repeat: t.repeat })),
    count: delay => [...clock.list.values()].filter(t => t.delay === delay).length,
    fire(delay) {
      const t = [...clock.list.values()].find(x => x.delay === delay);
      assert.ok(t, "沒有 " + delay + " 毫秒的計時器");
      return runTimer(t);
    }
  };
  env.flush = async () => {
    for (let i = 0; i < 3 || jobs > 0; i++) {
      if (i > 500) throw new Error("flush() 等不到動態載入的程式結束");
      await new Promise(resolve => setImmediate(resolve));
      if (jobErrors.length) throw jobErrors.shift();
    }
  };
  env.tick = async (ms = 0) => {
    const end = clock.now + ms;
    for (let n = 0; ; n++) {
      if (n > 100000) throw new Error("tick() 裡的計時器跑不完，可能有 setTimeout(…, 0) 一直重排");
      await env.flush();
      const t = nextDue(end);
      if (!t) break;
      setNow(Math.max(clock.now, t.at));
      runTimer(t);
    }
    setNow(end);
    await env.flush();
  };

  /* ---------- 網址 ---------- */
  const url = new URL(ORIGIN + "/" + htmlFile + (o.search ?? (page === "screen" ? "?mode=screen" : "")));
  const location = {
    reloads: 0, navigations: [],
    get href() { return url.href; }, set href(v) { this.navigations.push(String(v)); },
    get origin() { return url.origin; }, get protocol() { return url.protocol; }, get host() { return url.host; },
    get hostname() { return url.hostname; }, get pathname() { return url.pathname; }, get search() { return url.search; }, get hash() { return url.hash; },
    reload() { this.reloads++; }, replace(v) { this.navigations.push(String(v)); }, assign(v) { this.navigations.push(String(v)); },
    toString() { return url.href; }
  };
  env.location = location;

  /* ---------- 儲存 ---------- */
  const storageOf = v => v instanceof FakeStorage ? v : new FakeStorage(v);
  env.storage = { local: storageOf(o.localStorage), session: storageOf(o.sessionStorage) };

  /* ---------- 全域物件（window 就是全域本身） ---------- */
  const record = level => (...args) => { env.logs.push({ level, args }); };
  const fakeConsole = o.console === "print" ? console : {
    log: record("log"), info: record("info"), debug: record("debug"), warn: record("warn"),
    error(...args) {
      env.logs.push({ level: "error", args });
      const first = args[0];
      throw first instanceof Error || (first && first.stack) ? first : new Error("console.error：" + args.map(String).join(" "));
    }
  };
  const sandbox = {
    console: fakeConsole, URL, URLSearchParams, Blob, TextEncoder, TextDecoder, AbortController, structuredClone, atob, btoa,
    crypto: globalThis.crypto, queueMicrotask,
    location, localStorage: env.storage.local, sessionStorage: env.storage.session,
    setTimeout: (fn, ms, ...args) => addTimer(fn, ms, false, args),
    setInterval: (fn, ms, ...args) => addTimer(fn, ms, true, args),
    clearTimeout: id => { clock.list.delete(id); }, clearInterval: id => { clock.list.delete(id); },
    requestAnimationFrame: fn => addTimer(() => fn(clock.now - DEFAULT_NOW), 16, false, []),
    cancelAnimationFrame: id => { clock.list.delete(id); },
    performance: { now: () => clock.now - (o.now ?? DEFAULT_NOW), mark() {}, measure() {} },
    navigator: {
      onLine: true, userAgent: "Mozilla/5.0 (X11; CrOS x86_64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36", language: "zh-TW", maxTouchPoints: 0,
      clipboard: { writeText: async text => { env.clipboard.push(String(text)); } }, vibrate() { return true; }
    },
    __listeners: [],
    addEventListener(type, fn, opts) { addListener(sandbox.__listeners, type, fn, opts); },
    removeEventListener(type, fn, opts) { removeListener(sandbox.__listeners, type, fn, opts); },
    scrollY: 0, scrollX: 0, innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1,
    scrollTo(x, y) { sandbox.scrollX = typeof x === "object" ? x.left || 0 : x || 0; sandbox.scrollY = typeof x === "object" ? x.top || 0 : y || 0; },
    alert: message => { env.dialogs.push({ type: "alert", message: String(message) }); },
    confirm: message => { env.dialogs.push({ type: "confirm", message: String(message) }); return !!env.confirmAnswer; },
    prompt: message => { env.dialogs.push({ type: "prompt", message: String(message) }); return env.promptAnswer; },
    open: (href, target) => { env.dialogs.push({ type: "open", message: String(href || ""), target }); return { document: { write() {}, close() {}, body: {} }, close() {}, focus() {}, location: { replace() {} } }; },
    matchMedia: query => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }),
    getComputedStyle: () => ({ fontFamily: "", getPropertyValue: () => "" }),
    getSelection: () => selection,
    history: { replaceState() {}, pushState() {}, back() {}, state: null },
    Image: class { constructor() { this.onload = this.onerror = null; } get src() { return this._src || ""; } set src(v) { this._src = String(v); env.images.push(this._src); } },
    Audio: class { constructor(src) { this.src = src || ""; this.paused = true; } play() { this.paused = false; return Promise.resolve(); } pause() { this.paused = true; } addEventListener() {} },
    MutationObserver: class { constructor(fn) { this.fn = fn; } observe() {} disconnect() {} takeRecords() { return []; } },
    IntersectionObserver: class { constructor(fn) { this.fn = fn; } observe() {} unobserve() {} disconnect() {} },
    ResizeObserver: class { constructor(fn) { this.fn = fn; } observe() {} unobserve() {} disconnect() {} },
    SpeechSynthesisUtterance: class { constructor(text) { this.text = text; } },
    speechSynthesis: { getVoices: () => [], speak(u) { env.spoken.push(u.text); }, cancel() {}, addEventListener() {}, speaking: false }
  };
  const selection = { ranges: [], removeAllRanges() { this.ranges = []; }, addRange(r) { this.ranges.push(r); }, toString: () => "" };
  sandbox.window = sandbox.self = sandbox.top = sandbox.parent = sandbox;
  const doc = new Document(sandbox);
  sandbox.document = doc;
  const context = vm.createContext(sandbox);
  const run = code => vm.runInContext(code, context);
  Object.assign(env, { context, window: sandbox, document: doc, run, selection });
  // 這個分頁的 Date 跟著假時間走
  run("(clock => { const Real = Date; globalThis.Date = class Date extends Real { constructor(...a) { if (a.length) super(...a); else super(clock()); } static now() { return clock(); } }; })")(() => clock.now);
  if (o.random !== undefined) { const f = typeof o.random === "function" ? o.random : () => o.random; run("f => { Math.random = f; }")(f); }

  /* ---------- 頁面本身：html 的 <body>（去掉 <script>） ---------- */
  if (fs.existsSync(path.join(ROOT, htmlFile))) {
    const html = read(htmlFile);
    const tag = /<html\b([^>]*)>/i.exec(html), body = /<body\b[^>]*>([\s\S]*)<\/body>/i.exec(html);
    if (tag) for (const a of tag[1].matchAll(/([\w-]+)="([^"]*)"/g)) doc.documentElement.setAttribute(a[1], a[2]);
    doc.body.innerHTML = body ? body[1].replace(/<script\b[\s\S]*?<\/script>/g, "") : "";
  }

  /* ---------- 假的 rpc 與 fetch ---------- */
  env.rpc = makeRpc(run);
  env.fetch = makeFetch(run);
  sandbox.fetch = env.fetch.impl;
  let rpcInstalled = false;
  const installRpc = () => {
    if (rpcInstalled || o.realRpc || typeof sandbox.rpc !== "function") return;
    sandbox.rpc = env.rpc.impl; rpcInstalled = true;
  };

  /* ---------- 載入程式 ---------- */
  const so = o.scripts === false ? null : o.scripts || {};
  env.load = file => {
    let src = read(file);
    if (so && so.transform) src = so.transform(file, src) ?? src;
    doc.currentScript = { src: ORIGIN + "/" + file + "?v=test", dataset: {}, getAttribute: () => null };
    try { vm.runInContext(src, context, { filename: path.join(ROOT, file) }); } finally { doc.currentScript = null; }
    env.scripts.push(file);
    installRpc();
  };
  // 網站用 document.head.appendChild(<script>) 動態載入教材：照樣從磁碟讀來執行，下一輪才觸發 onload
  // 動態加的樣式（<link rel="stylesheet">，學生頁的畫板樣式）：檔案在就觸發 onload，記在 env.styles，不會真的套用
  doc.onInsert = el => {
    if (el.localName === "link" && el.rel === "stylesheet" && el.href) {
      const target = new URL(el.href, url), file = decodeURIComponent(target.pathname.slice(1));
      jobs++;
      setImmediate(() => {
        try {
          if (target.origin !== ORIGIN || !fs.existsSync(path.join(ROOT, file))) { if (el.onerror) el.onerror({ type: "error", target: el }); return; }
          env.styles.push(file);
          if (el.onload) el.onload({ type: "load", target: el });
        } catch (error) { jobErrors.push(error); } finally { jobs--; }
      });
      return;
    }
    if (el.localName !== "script" || !el.src) return;
    const target = new URL(el.src, url);
    const file = decodeURIComponent(target.pathname.slice(1));
    jobs++;
    setImmediate(() => {
      try {
        if (target.origin !== ORIGIN || !fs.existsSync(path.join(ROOT, file))) { if (el.onerror) el.onerror({ type: "error", target: el }); return; }
        env.load(file);
        if (el.onload) el.onload({ type: "load", target: el });
      } catch (error) { jobErrors.push(error); } finally { jobs--; }
    });
  };
  // 一次把所有課程的教材和工具都載進來（照 js/course-index.js 的 COURSE_BUNDLES，不經過 CourseLoader，所以不用等）
  env.loadAllCourses = () => {
    const files = new Set(Object.values(run("COURSE_BUNDLES")).flatMap(b => [...b.scripts]));
    for (const file of files) if (!env.scripts.includes("js/" + file)) env.load("js/" + file);
  };
  env.loadLesson = async n => {
    const done = await run("CourseLoader.ensure")(n);
    assert.ok(done, "第 " + n + " 節的教材載不進來");
    await env.flush();
  };
  if (o.before) o.before(env);
  if (so) {
    let list = pageScripts(htmlFile);
    if (so.until) {
      const at = list.indexOf(so.until);
      assert.ok(at >= 0, htmlFile + " 沒有載入 " + so.until + "（scripts.until）");
      list = list.slice(0, at + 1);
    }
    const skip = [...(so.all ? [] : [/^js\/vendor\//, "js/sw-register.js"]), ...(so.skip || [])];
    list = list.filter(file => !skip.some(rule => rule instanceof RegExp ? rule.test(file) : rule === file));
    for (const file of [...list, ...(so.extra || [])]) env.load(file);
  }

  /* ---------- 找元素、看畫面 ---------- */
  env.$ = sel => doc.querySelector(sel);
  env.$$ = sel => doc.querySelectorAll(sel);
  const screenNow = () => { const t = visibleText(doc.body); return t.length > 400 ? t.slice(0, 400) + "…" : t; };
  env.button = text => {
    const all = doc.body.querySelectorAll("button, a, summary, label, [data-act], [role=button]").filter(el => !el.closest("[hidden]"));
    const hit = all.find(el => visibleText(el) === text) || all.find(el => visibleText(el).includes(text));
    if (!hit) throw new Error(`畫面上找不到按鈕「${text}」。現在畫面：${screenNow()}`);
    return hit;
  };
  const find = target => {
    if (target && target.nodeType === 1) return target;
    if (typeof target === "string") { const el = doc.querySelector(target); if (!el) throw new Error(`畫面上找不到 ${target}。現在畫面：${screenNow()}`); return el; }
    if (target && typeof target.text === "string") return env.button(target.text);
    throw new Error("目標要是選擇器、元素，或 { text: \"按鈕文字\" }");
  };
  env.text = (target = "#app") => visibleText(find(target));
  env.html = (target = "#app") => find(target).innerHTML;
  env.toasts = () => doc.body.querySelectorAll(".toast").map(el => el.textContent);

  /* ---------- 操作 ---------- */
  const settle = async out => { await Promise.all(out.results); await env.flush(); };
  env.click = async (target, init) => {
    const el = find(target);
    if (el.disabled || el.closest("button[disabled], fieldset[disabled]")) throw new Error(`這顆按鈕現在是 disabled，真的瀏覽器點了不會有反應：${el.outerHTML.slice(0, 200)}`);
    // 測試自己做出來、還沒放進畫面的元素：先暫時掛上去，事件才傳得到 document
    const loose = !el.isConnected;
    if (loose) doc.body.appendChild(el);
    let out;
    try { out = doc._click(el, init); } finally { if (loose) el.remove(); }
    await settle(out);
  };
  env.type = async (target, value, init) => {
    const el = find(target);
    if (el.disabled) throw new Error("這個欄位是 disabled，打不了字：" + el.outerHTML.slice(0, 200));
    el.focus(); el.value = value;
    await settle(doc._dispatch(el, Object.assign({ type: "input", inputType: "insertText" }, init)));
  };
  env.choose = async (target, value) => {
    const el = find(target);
    if (el.localName === "select" && !el.querySelectorAll("option").some(opt => opt.value === String(value))) throw new Error(`下拉選單沒有「${value}」這個選項：${el.outerHTML.slice(0, 300)}`);
    el.value = value;
    const a = doc._dispatch(el, { type: "input" }), b = doc._dispatch(el, { type: "change" });
    await settle({ results: [...a.results, ...b.results] });
  };
  env.check = async (target, on = true) => { const el = find(target); if (el.checked !== !!on) await env.click(el); };
  env.key = async (target, key, init) => {
    const el = find(target);
    const a = doc._dispatch(el, Object.assign({ type: "keydown", key }, init)), b = doc._dispatch(el, Object.assign({ type: "keyup", key }, init));
    await settle({ results: [...a.results, ...b.results] });
  };
  env.blur = async () => { doc._focus(null); await env.flush(); };
  env.act = async (act, v, opt = {}) => {
    const el = doc.createElement(opt.tag || "button");
    el.dataset.act = act;
    if (v !== undefined && v !== null) el.dataset.v = v;
    for (const [k, value] of Object.entries(opt.data || {})) if (value !== undefined && value !== null) el.dataset[k] = value;
    let holder = el;
    if (opt.within) { // 只支援 ".class" 或 "#id"：包一層符合的外框
      holder = doc.createElement("div");
      if (opt.within[0] === "#") holder.id = opt.within.slice(1); else holder.className = opt.within.replace(/^\./, "");
      holder.appendChild(el);
    }
    doc.body.appendChild(holder);
    let out;
    try { out = doc._dispatch(el, { type: "click", button: 0 }); } finally { holder.remove(); }
    await settle(out);
  };
  const fire = (target, type, init) => doc._dispatch(target, Object.assign({ type }, init)).results;
  env.fire = async (target, type, init) => { await settle({ results: fire(typeof target === "string" ? find(target) : target, type, init) }); };
  env.setOnline = async on => { sandbox.navigator.onLine = !!on; await settle({ results: fire(sandbox, on ? "online" : "offline") }); };
  env.setHidden = async hidden => {
    doc._hidden = !!hidden;
    await settle({ results: [...fire(doc, "visibilitychange"), ...fire(sandbox, hidden ? "blur" : "focus", { bubbles: false })] });
  };
  return env;
}

/* rpc 的替身。回應的優先順序：once（指定名稱、只用一次）→ queue（不分名稱）→ on（固定）→ fallback。 */
function makeRpc(run) {
  const fixed = new Map(), single = new Map(), any = [];
  let fallback = (args, fn) => { throw new assert.AssertionError({ message: "未預期的 RPC " + fn + "（用 env.rpc.on／once／queue 設定回應）" }); };
  const toPage = run("v => v === undefined ? undefined : JSON.parse(v)");
  const api = {
    calls: [],
    on(fn, reply) { fixed.set(fn, reply); return api; },
    off(fn) { fixed.delete(fn); single.delete(fn); return api; },
    once(fn, ...replies) { single.set(fn, [...(single.get(fn) || []), ...replies]); return api; },
    queue(...replies) { any.push(...replies); return api; },
    get queued() { return any.length; },
    fallback(reply) { fallback = reply; return api; },
    of: fn => api.calls.filter(c => c.fn === fn).map(c => c.args),
    last: fn => api.of(fn).at(-1),
    names: () => api.calls.map(c => c.fn),
    clear() { api.calls.length = 0; return api; }
  };
  const call = async (fn, rawArgs) => {
    const args = plain(rawArgs) ?? {};
    api.calls.push({ fn, args });
    const q = single.get(fn);
    let reply = q && q.length ? q.shift() : any.length ? any.shift() : fixed.has(fn) ? fixed.get(fn) : fallback;
    if (typeof reply === "function") reply = reply(args, fn);
    reply = await reply; // 回應可以是 Promise：測試決定什麼時候才回
    return toPage(reply === undefined ? undefined : JSON.stringify(reply)); // 像真的回應一樣，每次都是那個分頁裡的新物件
  };
  api.impl = run("impl => async function rpc(fn, args) { return impl(fn, args); }")(call);
  return api;
}

/* fetch 的替身：沒有設定的網址一律當成連不上（丟 TypeError），和斷網一樣。
   on(網址片段或正規式, 內容, { status = 200, headers })：內容是字串就原樣回，其他轉成 JSON；也可以是 (url, init) => 內容。 */
function makeFetch(run) {
  const rules = [];
  const api = {
    calls: [],
    on(match, body, opts = {}) { rules.unshift({ match, body, opts }); return api; },
    clear() { api.calls.length = 0; return api; }
  };
  const impl = async (input, init = {}) => {
    const url = String(input && input.url || input);
    let sent = init.body;
    try { if (typeof sent === "string") sent = JSON.parse(sent); } catch (e) { /* 不是 JSON 就原樣記 */ }
    api.calls.push({ url, method: init.method || "GET", headers: plain(init.headers) || {}, body: sent });
    const rule = rules.find(r => r.match instanceof RegExp ? r.match.test(url) : url.includes(r.match));
    if (!rule) throw new TypeError("Failed to fetch");
    const body = typeof rule.body === "function" ? await rule.body(url, init) : rule.body;
    if (body instanceof Error) throw body;
    const status = rule.opts.status ?? 200, text = typeof body === "string" ? body : JSON.stringify(body ?? null), headers = rule.opts.headers || {};
    return {
      ok: status >= 200 && status < 300, status, url,
      headers: { get: k => headers[k] ?? headers[String(k).toLowerCase()] ?? null },
      text: async () => text, json: async () => JSON.parse(text), blob: async () => new Blob([text]), arrayBuffer: async () => new TextEncoder().encode(text).buffer
    };
  };
  api.impl = run("impl => function fetch(input, init) { return (async () => impl(input, init))(); }")(impl);
  return api;
}

/* ---------- 假的課堂伺服器 ---------- */
function classroom(o = {}) {
  const seats = o.seats ?? 6;
  const groups = o.groups || Object.fromEntries(Array.from({ length: seats }, (_, i) => [i + 1, Math.floor(i / 3) + 1]));
  // page／pageState 產生的那一頁，和 state.pages 合併；兩邊都有同一頁時用 state.pages 的
  const pages = {};
  if (o.page) pages[o.page] = o.pageState || { open: true };
  Object.assign(pages, o.state && o.state.pages);
  const room = {
    token: o.token || "teacher-token",
    session: {
      id: o.id || "session-test", code: o.code || "1234", lesson: o.lesson ?? 1, class_label: o.label || "測試班",
      seats, groups, reps: o.reps || {}, ai_ops: o.ai || {}, active: true, rev: 1, created_at: "2026-01-05T02:00:00.000Z",
      state: Object.assign({ focus: { off: true }, page: o.page }, o.state, { pages })
    },
    responses: plain(o.responses || []), devices: [], priv: o.priv || {}, courseNames: {}, notes: {}, envs: []
  };
  const { session } = room;
  /* 伺服器時間由課堂自己拿著：一開始是 now（預設和分頁一樣），之後只會往前。
     接上的分頁時間往前走（env.tick）時跟到最前面的那一個；room.tick() 則是所有分頁一起走。 */
  let time = o.now ?? DEFAULT_NOW;
  const now = () => time;
  const follow = ms => { if (ms > time) time = ms; };
  room.now = now;
  room.tick = async (ms = 0) => {
    const end = time + ms, envs = room.envs;
    const flushAll = () => Promise.all(envs.map(e => e.flush()));
    const sync = to => { follow(to); for (const e of envs) e.clock.advance(to); };
    sync(time); // 落後的分頁先對到伺服器時間；它們過期的計時器下面會最先執行
    for (let n = 0; ; n++) {
      if (n > 100000) throw new Error("room.tick() 裡的計時器跑不完，可能有 setTimeout(…, 0) 一直重排");
      await flushAll();
      // 所有分頁裡最早到期的那一個；同一刻到期的照接上課堂的順序
      let best = null, owner = null;
      for (const e of envs) { const t = e.clock.next(end); if (t && (!best || t.at < best.at)) { best = t; owner = e; } }
      if (!best) break;
      sync(best.at);
      owner.clock.run(best);
    }
    sync(end);
    await flushAll();
  };
  room.join = (device, seat, status = "active") => {
    let d = room.devices.find(x => x.device === device);
    if (!d) { d = { device, created_ms: now() }; room.devices.push(d); }
    Object.assign(d, { seat, status, seen_ms: now() });
    return d;
  };
  room.row = (page, owner, create) => {
    let r = room.responses.find(x => x.page === page && x.owner === owner);
    if (!r && create) { r = { page, owner, data: {} }; room.responses.push(r); }
    return r || null;
  };
  room.answer = (owner, page, data, { sent = true } = {}) => {
    const r = room.row(page, owner, true);
    r.data = plain(data);
    if (sent) { r.sent = plain(data); r.sent_ms = now(); }
    return r;
  };
  room.patch = fn => { fn(session.state); session.rev++; return room; };
  room.setPage = (page, pageState) => room.patch(state => {
    state.page = page;
    state.pages = state.pages || {};
    if (pageState) state.pages[page] = pageState; else state.pages[page] = state.pages[page] || {};
  });
  /* 作答給老師和給學生的欄位不同；學生自己的（mine）和小組的（grp）也差一個 by（最後是誰改的） */
  const forTeacher = r => ({ page: r.page, owner: r.owner, data: r.data, sent: r.sent, sent_ms: r.sent_ms, attempts: r.attempts, hidden: r.hidden, updated_ms: r.updated_ms });
  const forStudent = r => ({ page: r.page, data: r.data, sent: r.sent, sent_ms: r.sent_ms, attempts: r.attempts });
  const forGroup = r => Object.assign(forStudent(r), { by: r.updated_by });
  const student = a => {
    if (a.p_code !== session.code || !session.active) return { err: "NO_SESSION" };
    const d = room.devices.find(x => x.device === a.p_device);
    if (!d || d.status !== "active") return { err: "NOT_ACTIVE", d };
    return { d, seat: d.seat, g: +session.groups[d.seat] };
  };
  const teacher = fn => a => a.p_token !== room.token ? { ok: false, error: "TEACHER_AUTH" } : fn(a);
  const mine = fn => a => a.p_id !== session.id ? { ok: false, error: "NO_SESSION" } : fn(a);
  room.handlers = {
    lesson_poll(a) {
      const c = student(a);
      if (c.err === "NO_SESSION") return { ok: false, error: "NO_SESSION" };
      const valid = Object.keys(session.groups).map(Number).sort((x, y) => x - y);
      if (c.err) return { ok: true, now: now(), status: c.d ? c.d.status : "none", seat: c.d && c.d.seat, session: { lesson: session.lesson, label: session.class_label, seats: session.seats, validSeats: valid } };
      c.d.seen_ms = now();
      return {
        ok: true, now: now(), status: "active", seat: c.seat, group: c.g,
        session: { lesson: session.lesson, label: session.class_label, seats: session.seats, groups: session.groups, reps: session.reps, ai_ops: session.ai_ops, state: Object.assign({ draftId: session.id }, session.state), rev: session.rev },
        mine: room.responses.filter(r => r.owner === "p" + c.seat).map(forStudent), grp: room.responses.filter(r => r.owner === "g" + c.g).map(forGroup), voices: []
      };
    },
    lesson_join(a) {
      if (a.p_code !== session.code || !session.active) return { ok: false, error: "NO_SESSION" };
      if (!(String(a.p_seat) in session.groups)) return { ok: false, error: "BAD_SEAT" };
      room.join(a.p_device, a.p_seat);
      return { ok: true, status: "active", seat: a.p_seat };
    },
    lesson_save(a) {
      const c = student(a); if (c.err) return { ok: false, error: c.err };
      const r = room.row(a.p_page, a.p_kind === "g" ? "g" + c.g : "p" + c.seat, true);
      if (a.p_req && r.last_req === a.p_req) return { ok: true, dup: true, sent_ms: r.sent_ms };
      r.data = a.p_part ? Object.assign({}, r.data, { [a.p_part]: a.p_value }) : (a.p_value || {});
      if (a.p_send) { r.sent = plain(r.data); r.sent_ms = now(); }
      r.updated_ms = now(); r.updated_by = c.seat; r.last_req = a.p_req;
      return { ok: true, sent_ms: r.sent_ms };
    },
    lesson_focus: () => ({ ok: true }),
    lesson_find: () => session.active ? { ok: true, code: session.code, lesson: session.lesson, label: session.class_label } : { ok: true, code: null },
    lesson_teacher_login: () => ({ ok: true, token: room.token }),
    lesson_teacher_sessions: teacher(() => [{ id: session.id, code: session.code, lesson: session.lesson, label: session.class_label, created_at: session.created_at, active: session.active, classKey: session.state.classKey, profileId: session.state.profileId }]),
    lesson_course_names: teacher(() => ({ ok: true, names: room.courseNames })),
    lesson_classes: teacher(() => []),
    lesson_teacher_tokens_list: teacher(() => ({ ok: true, items: [] })),
    lesson_teacher_poll: teacher(mine(a => ({
      ok: true, now: now(), session,
      devices: room.devices.map(d => ({ device: d.device, seat: d.seat, status: d.status, created_ms: d.created_ms, seen_ms: d.seen_ms })),
      responses: room.responses.map(forTeacher), private: a.p_with_private ? Object.assign({}, room.priv, { my_notes: room.notes }) : null
    }))),
    lesson_teacher_update: teacher(mine(a => {
      if (a.p_rev != null && session.rev !== a.p_rev) return { ok: false, error: "CONFLICT" };
      if (a.p_state) session.state = a.p_state;
      if (a.p_reps) session.reps = a.p_reps;
      if (a.p_ai) session.ai_ops = a.p_ai;
      if (a.p_groups) session.groups = a.p_groups;
      session.rev++;
      return { ok: true, rev: session.rev };
    })),
    lesson_teacher_write: teacher(mine(a => {
      const r = room.row(a.p_page, a.p_owner, true);
      if (a.p_value != null) r.data = a.p_part ? Object.assign({}, r.data, { [a.p_part]: a.p_value }) : a.p_value;
      if (a.p_set_sent) { r.sent = plain(r.data); r.sent_ms = now(); }
      if (a.p_hidden != null) r.hidden = a.p_hidden;
      r.updated_ms = now(); r.updated_by = 0;
      return { ok: true };
    })),
    // 這間假課堂是這個班唯一的一堂：上課中本來就接在這一堂，不會改接（claimed），也不會有人在別堂
    lesson_teacher_live: teacher(mine(() => {
      const key = session.state.classKey, on = session.active;
      if (!key) return { ok: true, key: null, active: on };
      return { ok: true, key, active: on, claimed: false, mine: on, code: on ? session.code : null, lesson: on ? session.lesson : null, label: on ? session.class_label : null, busy: false, online: 0 };
    })),
    lesson_teacher_focus: teacher(a => ({ ok: true, now: now(), class_end_ms: null, away: [], log: a.p_log ? [] : null })),
    lesson_teacher_set_notes: teacher(a => { if (a.p_lines) room.notes[a.p_page] = a.p_lines; else delete room.notes[a.p_page]; return { ok: true, notes: room.notes }; })
  };
  room.attach = env => {
    if (!room.envs.includes(env)) room.envs.push(env);
    env.room = room;
    follow(env.now()); env.clock.watch(follow);
    // 每次都從 room.handlers 找，測試可以直接換掉其中一個
    for (const name of Object.keys(room.handlers)) env.rpc.on(name, args => room.handlers[name](args));
    return room;
  };
  return room;
}

const ENV_KEYS = ["room", "seat", "join", "device", "mode", "lesson", "page", "pageState", "seats", "groups", "state", "responses", "priv", "code", "id", "label", "reps", "ai", "token"];
const envOptions = o => Object.fromEntries(Object.entries(o).filter(([k]) => !ENV_KEYS.includes(k)));

/* 學生平板：已經用 seat 號登入（join: false 就停在選座號的畫面），等第一個畫面畫完才回來 */
async function openStudent(o = {}) {
  const room = o.room || classroom(o);
  const device = o.device || "device-" + (o.seat ?? "new");
  if (o.seat && o.join !== false) room.join(device, o.seat);
  const env = createEnv(Object.assign({}, envOptions(o), {
    page: "student", search: o.search ?? "?c=" + room.session.code, now: o.now ?? room.now(),
    localStorage: o.localStorage instanceof FakeStorage ? o.localStorage : Object.assign({ "lesson-device": device }, o.localStorage),
    // Karel 的登入頁、實作頁會問這一班有沒有作業：預設沒有（要測作業的自己設定回應）
    before(e) { room.attach(e); e.rpc.on("lesson_work_issue", { ok: false, error: "NO_CLASS" }); if (o.before) o.before(e); }
  }));
  await env.flush();
  return env;
}
/* 老師：mode "console"（控制台，預設）或 "screen"（投影）。已經登入、已經進到 room 這堂課 */
async function openTeacher(o = {}) {
  const room = o.room || classroom(o);
  const screen = o.mode === "screen";
  const env = createEnv(Object.assign({}, envOptions(o), {
    page: screen ? "screen" : "teacher", search: o.search ?? "?s=" + encodeURIComponent(room.session.id) + (screen ? "&mode=screen" : ""), now: o.now ?? room.now(),
    localStorage: o.localStorage instanceof FakeStorage ? o.localStorage : Object.assign({ "lesson-teacher-token": room.token }, o.localStorage),
    before(e) { room.attach(e); if (o.before) o.before(e); }
  }));
  await env.flush();
  return env;
}

module.exports = { createEnv, classroom, openStudent, openTeacher, pageScripts, pageParts, partNames, partsSource, read, deferred, FakeStorage, NETWORK, ROOT, DEFAULT_NOW };
