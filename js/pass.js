/* 課後頁（缺席補課、課後回看）：學生用老師給的連結 index.html#p=鑰匙 打開，不用登入。只有學生頁載入。
   要載在示範模式（js/demo.js）之後、js/student.js 之前：示範模式會整個換掉 rpc，這裡要包在它外面。

   PASS 是 null 代表平常上課：rpc 沒有被包住，其他程式都照原本的走。開關關著時（makeupOn("pass")），
   網址有 #p= 也當作沒看到，和現在一模一樣。

   有鑰匙時把 rpc 包一層，讓 student.js 照平常的方式輪詢和存檔，不必知道自己不在課堂上：
     lesson_poll    → lesson_pass_open。30 秒內不重抓；翻頁只換 state.page，不連線；存過檔就重抓
     lesson_save    → lesson_pass_save（只收個人作答）
     lesson_poll_v2 → SERVER（退回 lesson_poll）；lesson_focus → 當作成功，不送出；其他一律 READ_ONLY，不送出

   lesson_pass_open(p_key, p_code, p_client) 的回應：外形和 lesson_poll 一樣，另外有
     until     補交截止時間（毫秒）；過了就全部只能看
     writable  老師開放補寫的頁代號
     pages     上課教過的頁代號；null＝整節都給看；空的＝舊課堂沒有記，改用「上到哪一頁為止」
     absent    那天是不是缺席
   lesson_pass_save 的 p_seen 是手上那一份的時間（mine 的 updated_ms，還沒有作答是 null）。和伺服器上的對不上，代表別的地方改過：
   回 STALE 和現在的那一筆 row，不會存進去。存好了回新的 updated_ms

   PASS.info()    { seat, group, lesson, label, absent, until, closed 已截止, page 現在這一頁, writable 現在還能寫的頁, sent 已交的頁 }，還沒抓到是 null
   PASS.pages()   看得到的頁代號，照課程順序
   PASS.go(id)    翻到那一頁，之後要 await poll() 畫面才會換；不在清單裡的頁回 false
   PASS.refresh() 下一次輪詢一定重抓 */
const PASS = (() => {
  const m = /^#p=([^&]+)/.exec(location.hash || "");
  if (!m || !makeupOn("pass")) return null;
  let key = m[1];
  try { key = decodeURIComponent(key); } catch (e) { /* 網址被截斷：照原樣送，伺服器會說找不到 */ }

  const KEEP_MS = 30000;
  const send = rpc; // 正式的連線，或示範模式換過的那一支
  const fail = error => ({ ok: false, error });
  const copy = v => JSON.parse(JSON.stringify(v));
  let snap = null, gotAt = 0, stale = true, version = 0; // 最近一次的回應、什麼時候收到、要不要重抓
  let page = null; // 學生自己翻到的頁；null＝第一頁

  function refresh() { version++; stale = true; }
  // 伺服器現在的時間：回應裡的時間加上收到之後經過的時間
  function serverNow() { return (+snap.now || gotAt) + Math.max(0, Date.now() - gotAt); }
  function lesson() { return snap && LESSONS[snap.session.lesson]; }

  /* 要不要重抓、抓到的能不能用。沒問題回 null，有問題回錯誤 */
  async function load() {
    const age = Date.now() - gotAt;
    if (!stale && age >= 0 && age < KEEP_MS) return null; // 平板的時鐘被往回調時 age 是負的，重抓
    const v = version;
    const r = await send("lesson_pass_open", { p_key: key, p_code: null, p_client: null });
    if (r && r.ok === false) return fail(r.error === "NO_SESSION" || r.error === "NOT_ACTIVE" ? "NOT_FOUND" : r.error || "SERVER");
    if (!r || !r.ok || !r.session || !r.session.state || !r.seat) return fail("NETWORK"); // 不完整的回應（例如無線網路的登入頁）：再試
    snap = r; gotAt = Date.now();
    stale = v !== version; // 查詢途中存過檔：這一份可能是舊的，先用，下次重抓
    return null;
  }

  /* 看得到的頁和每一頁的狀態。教材要先載好 */
  function listPages() {
    const L = lesson(); if (!L) return [];
    const all = L.pages, { pages, session: { state } } = snap;
    let shown = all;
    if (Array.isArray(pages) && pages.length) shown = all.filter((p, i) => !i || pages.includes(p.id)); // 第一頁（登入頁）不會有紀錄，一定算
    else if (pages !== null) { const at = all.findIndex(p => p.id === state.page); if (at >= 0) shown = all.slice(0, at + 1); }
    const now = serverNow(), closed = !(+snap.until > now), writable = snap.writable || [];
    const here = shown.find(p => p.id === page) || shown[0];
    return shown.map(p => {
      const write = passKind(p) === "write", row = (snap.mine || []).find(r => r.page === p.id), sent = !!(row && row.sent);
      const locked = sent && !!pstate(state, p.id).published; // 看過答案就不能再改
      return { id: p.id, open: write && !closed && !locked && writable.includes(p.id), sent, current: p === here };
    });
  }

  // 投影逐段揭曉的內容全部打開要設成第幾段。沒有分段的頁，學生頁都是 slice 或比大小，給大一點的數字就好
  function lastStep(p) {
    const tool = toolOf(p), s = tool && tool.steps ? tool.steps(p, {}) : null;
    return s ? s.total : 999;
  }

  /* 把課堂的狀態改成「一個人在家看」：現在這一頁由學生自己決定，只有能補寫的頁是開的 */
  function adapt() {
    const r = copy(snap), s = r.session, list = listPages(), info = Object.fromEntries(list.map(x => [x.id, x]));
    const old = s.state.pages || {}, pages = {};
    for (const p of lesson().pages) {
      const x = pages[p.id] = old[p.id] || {}, i = info[p.id];
      // 上課留下的即時狀態：留著會卡在觀戰、倒數或別組上台的畫面
      for (const k of ["late", "duel", "now", "scores"]) delete x[k];
      x.open = !!(i && i.open); x.ended = !x.open;
      if (passKind(p) !== "write" || (i && i.sent)) { x.step = lastStep(p); x.reveal2 = true; continue; }
      // 還沒交：老師最後才揭曉的內容、答案都不能先看到（答案伺服器也會拿掉，這裡再擋一次）
      x.step = (p.intro3 || []).length;
      for (const k of ["reveal2", "published", "answer", "answers", "why"]) delete x[k];
    }
    s.state.pages = pages;
    for (const k of ["timer", "pick", "sketch", "hold"]) delete s.state[k];
    s.state.focus = { off: true }; // 離開提醒有一條路直接用 fetch，不經過 rpc，要從這裡關
    s.state.page = list.find(x => x.current).id;
    s.groups = s.groups || {}; s.reps = s.reps || {}; s.ai_ops = s.ai_ops || {};
    // 沒有組別學生頁會當成壞掉的回應一直重試；缺席又找不到原本組別的人先算第 1 組
    return Object.assign(r, { status: "active", now: serverNow(), group: +r.group || 1, mine: r.mine || [], grp: r.grp || [], voices: r.voices || [] });
  }

  async function poll() {
    const err = await load(); if (err) return err;
    const n = snap.session.lesson;
    // 要先有教材才知道哪些頁能寫。載不到就當成連線問題，學生頁會自己再試，已經抓到的回應不會重抓
    if (!CourseLoader.ready(n) && !await CourseLoader.ensure(n)) return fail("NETWORK");
    return adapt();
  }

  async function save(a) {
    if (a.p_kind !== "p") return fail("READ_ONLY");
    const r = await send("lesson_pass_save", { p_key: key, p_page: a.p_page, p_part: a.p_part, p_value: a.p_value, p_send: a.p_send, p_req: a.p_req, p_seen: a.p_seen ?? null });
    refresh(); // 存進去了，或伺服器說不能存（已截止、老師正在上、別的地方改過）；斷線時也不知道有沒有存到，都要重抓
    return r;
  }

  rpc = async function (fn, args) {
    if (fn === "lesson_poll") return poll();
    if (fn === "lesson_save") return save(args || {});
    if (fn === "lesson_poll_v2") return fail("SERVER");
    if (fn === "lesson_focus") return { ok: true };
    return fail("READ_ONLY");
  };

  return {
    key, refresh,
    pages: () => listPages().map(p => p.id),
    go(id) { if (!listPages().some(p => p.id === id)) return false; page = id; return true; },
    info() {
      if (!snap) return null;
      const list = listPages(), here = list.find(p => p.current), ids = k => list.filter(p => p[k]).map(p => p.id);
      return { seat: snap.seat, group: +snap.group || 1, lesson: snap.session.lesson, label: snap.session.label || "", absent: !!snap.absent,
        until: +snap.until || null, closed: !(+snap.until > serverNow()), page: here ? here.id : null, writable: ids("open"), sent: ids("sent") };
    }
  };
})();
