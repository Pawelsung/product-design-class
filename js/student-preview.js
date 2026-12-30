/* 投影「學生畫面」、控制台「看他的畫面」裡的那一頁（老師端在 js/student-view.js）。
   只有被投影用 index.html?preview=1 嵌進去時才生效；直接打開這個網址就是一般的學生頁。
   這裡把「連線」和「存檔」整個換成記憶體裡的假資料：不登入、不送出、不占座號、不留草稿，關掉就沒了。
   要排在 student.js 前面、其他檔案（含 demo.js）後面載入。 */
(() => {
  if (window.parent === window || !new URLSearchParams(location.search).has("preview")) return;
  let data = null, watch = null, code = null, seat = 0, rows = [], wake = null;
  const ready = new Promise(r => { wake = r; });
  const clone = v => v == null ? v : JSON.parse(JSON.stringify(v));
  const onLogin = () => (pageById(data.lesson, data.state.page) || {}).type === "login" && !data.state.sketch;

  /* 示範的這一組：自己加三個座號，每一題都由自己送出，按鈕才都按得到；第 2 組是互評用的隔壁組 */
  function session() {
    const seats = data.validSeats, others = seats.filter(n => n !== seat), groups = { [seat]: 1 }, reps = {}, state = clone(data.state);
    others.slice(0, 7).forEach((n, i) => { groups[n] = i < 3 ? 1 : 2; });
    const pages = (LESSONS[data.lesson] || {}).pages || [], cur = pages.find(p => p.id === state.page) || {}, x = state.pages[cur.id];
    pages.forEach(p => [p.slot, p.slot2].forEach(k => { if (k) reps[k] = { 1: seat }; }));
    if (cur.type === "glove" && x) x.ops = { 1: { 1: seat }, 2: { 1: seat } };
    // 要先有產品才能寫的題目，用一個假名字代替（自己選產品的那兩頁照樣讓老師示範選）
    if (cur.id !== "2-6" && !pages.some(p => p.id === "1-8")) state.products = { 1: "示範產品", 2: "示範產品" };
    return { lesson: data.lesson, label: data.label, seats: seats.length, rev: data.rev, state, groups, reps, ai_ops: { 1: seat } };
  }
  function row(page) {
    let r = rows.find(x => x.page === page);
    if (!r) { r = { page, owner: "", data: {}, sent: null, sent_ms: null, attempts: null, hidden: false }; rows.push(r); }
    return r;
  }
  const H = {
    lesson_find: () => ({ ok: true, code: null }),
    lesson_focus: () => ({ ok: true }),
    lesson_join: a => {
      if (!data.validSeats.includes(+a.p_seat)) return { ok: false, error: "BAD_SEAT" };
      seat = +a.p_seat; return { ok: true, status: "active", seat };
    },
    lesson_poll: async () => {
      if (typeof CourseLoader !== "undefined") await CourseLoader.ensure(data.lesson); // 要先有教材，才知道是不是登入頁、哪幾題由代表送出
      if (!seat && !onLogin()) seat = data.validSeats[0] || 1; // 不在登入頁就直接看上課畫面
      const base = { ok: true, now: Date.now() };
      if (!seat) return Object.assign(base, { status: "none", session: { lesson: data.lesson, label: data.label, seats: data.validSeats.length, validSeats: data.validSeats } });
      return Object.assign(base, { status: "active", seat, group: 1, session: clone(session()), mine: clone(rows), grp: clone(rows), voices: [] });
    },
    lesson_save: a => {
      const r = row(a.p_page), v = clone(a.p_value);
      r.data = a.p_part ? Object.assign({}, r.data, { [a.p_part]: v }) : v || {};
      if (a.p_send) { r.sent = clone(r.data); r.sent_ms = Date.now(); }
      return { ok: true, sent_ms: r.sent_ms };
    },
    lesson_sort_submit: () => { toast("示範畫面不會批改，也不會用掉機會。"); return { ok: true }; },
    lesson_draw_cards: a => {
      const r = row("2-7"), d = r.data, all = [1, 2, 3, 4, 5, 6];
      if (a.p_swap == null) { if (!d.cards) d.cards = seededShuffle(all, uid()).slice(0, 2); }
      else { const to = all.find(x => !d.cards.includes(x)); d.cards = d.cards.map(x => x === a.p_swap ? to : x); d.swap = { from: a.p_swap, to, reason: a.p_reason || "" }; }
      return { ok: true, cards: d.cards };
    }
  };
  /* 看某一位學生：只回控制台給的那一份，其他一律不收 */
  const W = {
    lesson_find: () => ({ ok: true, code: watch.error === "NO_SESSION" ? null : code }),
    lesson_poll: () => Object.assign({ now: Clock.now() }, clone(watch)),
    lesson_focus: () => ({ ok: true })
  };
  rpc = async (fn, args) => { await ready; if (watch) return W[fn] ? W[fn]() : { ok: false, error: "CLOSED" }; const h = H[fn]; return h ? h(args || {}) : { ok: false, error: "SERVER" }; };
  rpcKeep = rpc;
  CLASSROOM_SYNC.stream = "";

  /* 不碰這台電腦存的登入、草稿和畫板 */
  const mem = new Map();
  LS.get = (k, d) => mem.has(k) ? clone(mem.get(k)) : d;
  LS.set = (k, v) => { mem.set(k, clone(v)); };
  LS.del = k => { mem.delete(k); };
  /* 畫板程式登入後才在背景載入（js/course-loader.js 的 ensureSketch）：一載好就換掉，趕在學生頁開始用它之前 */
  const fakeSketch = () => {
    if (typeof SK !== "undefined" && SK.drafts) Object.assign(SK.drafts, { save: async () => {}, load: async () => null, remove: async () => {} });
    if (typeof SKAPI !== "undefined") {
      const pics = new Map();
      SKAPI.upload = async a => { const v = pics.size + 1; pics.set(a.page + "|" + v, a.images); return { ok: true, v }; };
      const asks = new Map(); let n = 0;
      addEventListener("message", e => {
        if (e.source !== window.parent || e.origin !== location.origin || e.data?.type !== "pdc-student-view-image" || !asks.has(e.data.id)) return;
        const [ok, no] = asks.get(e.data.id); asks.delete(e.data.id);
        e.data.url ? ok(e.data.url) : no(new Error(e.data.error));
      });
      SKAPI.image = async q => { if (watch) return new Promise((ok, no) => { asks.set(++n, [ok, no]); window.parent.postMessage({ type: "pdc-student-view-image", id: n, page: q.page, kind: q.kind, v: q.v }, location.origin); }); const p = pics.get(q.page + "|" + q.v); if (!p) throw new Error("NOT_FOUND"); return URL.createObjectURL(p[q.size] || p.mid); };
      SKAPI.history = async () => ({ ok: true, versions: [] });
    }
  };
  if (typeof SKAPI !== "undefined") fakeSketch();
  else if (typeof CourseLoader !== "undefined" && CourseLoader.ensureSketch) {
    const load = CourseLoader.ensureSketch; let done = false;
    CourseLoader.ensureSketch = async () => { const ok = await load(); if (ok && !done) { done = true; fakeSketch(); } return ok; };
  }
  // 老師點到示範以外的地方不算離開
  FocusStudent.leave = () => {};
  const css = document.createElement("style"); css.textContent = "#sw-update{display:none!important}"; document.head.appendChild(css);

  /* 看某一位學生時只能捲動、展開說明：擋在最前面，學生頁和工具都收不到 */
  const scrolls = ["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", "Tab", "Escape"];
  ["pointerdown", "mousedown", "touchstart", "click", "dblclick", "keydown", "beforeinput", "input", "change", "paste", "drop", "submit"].forEach(k => addEventListener(k, e => {
    if (!watch || (k === "keydown" && scrolls.includes(e.key))) return;
    const t = e.target;
    if (t === document.documentElement || (t.closest && t.closest("summary"))) return;
    e.stopImmediatePropagation();
    if (k !== "touchstart" && k !== "pointerdown") e.preventDefault(); // 手機還要能用手指捲動
  }, { capture: true, passive: false }));

  addEventListener("message", e => {
    if (e.source !== window.parent || e.origin !== location.origin || !e.data || e.data.type !== "pdc-student-view") return;
    data = e.data.session; watch = e.data.watch || null; code = e.data.code;
    if (watch && typeof S !== "undefined") S.local = {}; // 不留上一份，學生改了什麼就顯示什麼
    wake();
    if (typeof poll === "function" && S.session) poll();
  });
  window.parent.postMessage({ type: "pdc-student-view-ready" }, location.origin);
})();
