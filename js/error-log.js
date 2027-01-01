/* 線上錯誤記錄：把沒被處理的程式錯誤、伺服器回的錯誤細節，記在這台裝置最近 50 筆。
   只存在這台裝置的 localStorage，不上傳到任何地方。
   不記學生姓名、作答內容、登入碼、金鑰；訊息截短、網址去掉問號後面的參數。
   伺服器回的訊息與非 Error 的 Promise 理由可能夾帶資料內容，所以只留第一行，括號、引號、大括號裡的字一律遮掉。
   這支程式要最早載入，而且本身不能丟錯、不能影響原本流程，所以每個入口都包 try/catch。 */
const ERRLOG = (function () {
  const KEY = "pdc-errlog:v1";      // localStorage 的鍵名（專屬前綴 pdc-errlog:）
  const MAX = 50;                   // 最多留幾筆，滿了丟最舊的
  const CUT = 300;                  // 訊息、堆疊最多幾個字
  const MERGE_MS = 60000;           // 同一則錯誤在這段時間內重複出現，只加次數不新增
  const KINDS = /^[a-z][a-z0-9_-]{0,19}$/;

  // 程式版本：這支程式自己的 ?v=
  let VER = "";
  try { VER = ((document.currentScript && document.currentScript.src || "").match(/[?&]v=([\w.-]+)/) || [])[1] || ""; } catch (e) {}

  let mem = [];          // localStorage 不能用時，至少這次開著的期間還查得到
  let lsBroken = false;

  /* 去掉可能洩漏資料的部分：網址的參數（學生網址帶課堂代碼）、看起來像金鑰或裝置憑證的字串 */
  function scrub(s) {
    return String(s)
      .replace(/((?:https?|file|blob):\/\/[^\s?#)'"]+)[?#][^\s)'"]*?((?::\d+){0,2})(?=[\s)'"]|$)/g, "$1$2")
      .replace(/([?&][\w-]+)=[^\s&#)'"]+/g, "$1=…")
      .replace(/(?:data|blob):[^\s)'"]+/g, m => m.slice(0, 5) + "…")
      .replace(/eyJ[\w-]{8,}\.[\w-]+\.[\w-]+/g, "[已遮蔽]")
      .replace(/sb_[a-z]+_[\w-]{8,}/g, "[已遮蔽]")
      .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "[已遮蔽]");
  }
  function cut(v) {
    if (v === undefined || v === null) return "";
    let s; try { s = scrub(v); } catch (e) { return ""; }
    return s.length > CUT ? s.slice(0, CUT) + "…" : s;
  }
  /* 內容可能夾帶資料的訊息（伺服器錯誤、字串型的 Promise 理由）：只留第一行，括號、引號、大括號裡的字遮掉 */
  function redact(v) {
    if (v === undefined || v === null) return "";
    let s; try { s = String(v).split(/\r?\n/)[0]; } catch (e) { return ""; }
    s = s.replace(/\{.*\}/g, "{…}").replace(/\[.*\]/g, "[…]").replace(/\([^)]*\)/g, "(…)")
      .replace(/"[^"]*"/g, '"…"').replace(/'[^']*'/g, "'…'").replace(/「[^」]*」/g, "「…」").replace(/“[^”]*”/g, "“…”");
    return cut(s).slice(0, 120);
  }
  // 來源檔只留路徑（不含網域、不含參數）
  function file(v) {
    if (!v) return "";
    let s; try { s = String(v); } catch (e) { return ""; }
    if (/^(data|blob):/i.test(s)) return s.slice(0, 5);   // 圖片內容不記，只記種類
    s = s.split(/[?#]/)[0];
    try { if (location.origin && s.indexOf(location.origin) === 0) s = s.slice(location.origin.length); } catch (e) {}
    return s.slice(0, 200);
  }
  const num = v => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0; };

  /* 這一頁是學生頁、控制台還是投影；備課試上（try.html、try-student.html）另外標 try: true，才不會和真的上課混在一起。
     目前課堂頁面代號與座號（拿得到才記）。
     S、T 是 student.js、teacher.js 的全域狀態，還沒載入時讀它會丟錯，所以分開包起來。 */
  function where() {
    const w = { view: "student" };
    try {
      if (/\/try(-student)?\.html$/.test(location.pathname)) w.try = true;
      if (/(teacher|\/try)\.html$/.test(location.pathname)) w.view = /[?&]mode=screen(&|$)/.test(location.search) ? "screen" : "console";
    } catch (e) {}
    let ses = null;
    try { if (w.view === "student") { ses = S.session; const seat = num(S.seat); if (seat && seat < 100) w.seat = seat; } } catch (e) {}
    try { if (w.view !== "student") ses = T.session; } catch (e) {}
    try {
      if (ses) {
        const lesson = ses.lesson, page = ses.state && ses.state.page;
        if (typeof lesson === "number" || typeof lesson === "string") w.lesson = String(lesson).slice(0, 20);
        if (typeof page === "string") w.page = page.slice(0, 20);
      }
    } catch (e) {}
    return w;
  }

  function load() {
    if (lsBroken) return mem;
    try {
      const raw = localStorage.getItem(KEY);
      if (raw === null) return [];   // 別的分頁清空了，就照清空的算
      const list = JSON.parse(raw);
      return Array.isArray(list) ? list.filter(x => x && typeof x === "object") : [];
    } catch (e) { return mem; }
  }
  function save(list) {
    mem = list;
    try { localStorage.setItem(KEY, JSON.stringify(list)); lsBroken = false; } catch (e) { lsBroken = true; }
  }

  /* 記一筆。kind：error（程式錯誤）、promise（沒接住的 Promise）、resource（檔案載入失敗）、server（伺服器錯誤）或呼叫的人自訂。
     info 只取 message、source、line、col、stack、fn 這幾欄，其他欄位一律不存。
     kind 是 server，或 info.raw 為真時，訊息當成可能夾帶資料，走 redact。 */
  function add(kind, info) {
    try {
      info = info && typeof info === "object" ? info : { message: info };
      if (kind === "server") info = Object.assign({}, info, { raw: true });
      const now = Date.now();
      const e = { t: now, kind: KINDS.test(kind) ? kind : "other", msg: info.raw ? redact(info.message) : cut(info.message) };
      const src = file(info.source), line = num(info.line), col = num(info.col), stack = cut(info.stack), fn = cut(info.fn).slice(0, 60);
      if (src) e.src = src;
      if (line) e.line = line;
      if (col) e.col = col;
      if (stack && stack !== e.msg) e.stack = stack;
      if (fn) e.fn = fn;
      Object.assign(e, where());
      if (VER) e.ver = VER;
      e.n = 1;

      const list = load().slice();
      const same = x => x.kind === e.kind && x.msg === e.msg && (x.src || "") === (e.src || "") && (x.line || 0) === (e.line || 0) && (x.fn || "") === (e.fn || "") && !!x.try === !!e.try;
      for (let i = list.length - 1; i >= 0; i--) {
        const x = list[i];
        if (same(x) && now - (x.last || x.t || 0) < MERGE_MS) {
          list[i] = Object.assign({}, x, { n: (x.n || 1) + 1, last: now });
          save(list);
          return;
        }
      }
      list.push(e);
      save(list.slice(-MAX));
    } catch (err) {}
  }

  function list() { try { return load().map(x => Object.assign({}, x)); } catch (e) { return []; } }
  function clear() {
    mem = [];
    try { localStorage.removeItem(KEY); } catch (e) {}
  }
  /* 給之後的下載入口用：回傳純文字 */
  function text() {
    try {
      const VIEW = { student: "學生頁", console: "控制台", screen: "投影" };
      const when = ms => { try { return new Date(ms).toISOString(); } catch (e) { return ""; } };
      const rows = load();
      const out = [`錯誤記錄（只存在這台裝置）　共 ${rows.length} 筆　匯出時間 ${when(Date.now())}`];
      rows.forEach((x, i) => {
        const head = [`#${i + 1}`, when(x.t), x.kind, VIEW[x.view] || x.view || ""];
        if (x.try) head.push("備課試上");
        if (x.lesson) head.push(`課程 ${x.lesson}`);
        if (x.page) head.push(`頁面 ${x.page}`);
        if (x.seat) head.push(`座號 ${x.seat}`);
        if (x.ver) head.push(`版本 ${x.ver}`);
        if (x.n > 1) head.push(`共 ${x.n} 次，最後一次 ${when(x.last)}`);
        out.push("", head.filter(Boolean).join("｜"));
        out.push("  " + (x.fn ? x.fn + "：" : "") + (x.msg || "（沒有訊息）"));
        if (x.src) out.push("  位置：" + x.src + (x.line ? ":" + x.line + (x.col ? ":" + x.col : "") : ""));
        if (x.stack) out.push("  " + String(x.stack).replace(/\n\s*/g, "\n  "));
      });
      return out.join("\n") + "\n";
    } catch (e) { return ""; }
  }

  /* 攔沒被處理的錯誤。用 capture 才收得到程式檔、圖片載入失敗（那種事件不會往上傳到 window）。 */
  try {
    window.addEventListener("error", ev => {
      try {
        const el = ev && ev.target;
        if (el && el !== window && el.tagName) {
          add("resource", { message: "載入失敗 " + String(el.tagName).toLowerCase(), source: el.src || el.href || "" });
          return;
        }
        const err = ev && ev.error;
        add("error", { message: (ev && ev.message) || (err && err.message) || "", source: ev && ev.filename, line: ev && ev.lineno, col: ev && ev.colno, stack: err && err.stack });
      } catch (e) {}
    }, true);
    window.addEventListener("unhandledrejection", ev => {
      try {
        const r = ev && ev.reason;
        const isErr = r && typeof r === "object" && r.message !== undefined;
        add("promise", { message: isErr ? r.message : r, stack: r && r.stack, raw: !isErr });
      } catch (e) {}
    });
  } catch (e) {}

  return { add, list, clear, text };
})();
