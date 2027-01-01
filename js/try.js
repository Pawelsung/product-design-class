/* 備課試上：只有 try.html（老師）和 try-student.html（學生）會載入，正式的兩頁不載。
   和正式頁用同一套程式，但資料庫換成示範模式的假資料庫（js/demo.js），資料只存在這台電腦的瀏覽器：
   學生進不來、不列入學習紀錄、正式資料庫不會被寫入。
   載入順序：js/common.js 之後、js/demo.js 之前（這支要先留住真的 rpc、把儲存空間隔開）。

   只有老師頁會讀正式資料庫，而且只讀三樣：課堂清單（確認已登入）、班級名單（複製成試上班級）、老師限定資料（提詞、答案）。
   入場檢查是避免誤用，不是資安機制；答案與提詞要有效的老師登入才讀得到，這一點由資料庫把關。

   window.TRY 給 js/demo.js 用（其他檔只用它判斷「現在是不是試上」）：
     role "teacher"／"student"、key 假資料庫的鍵名
     gate()   入場檢查：老師頁確認已登入才完成（學生頁立刻完成）。第一次呼叫才開始，所以 js/demo.js 沒載到時一次都不會連線
     classes  從真名單複製的試上班級（讀不到就是空的，demo.js 會用 28 人的班）
     priv()   老師限定資料；還沒拿到回 null
     here(raw) 每次讀寫假資料庫前問一次：這個分頁還能不能繼續（raw 是現在存的內容）。回 false 就什麼都不要做
     stopped()、NEVER  這個分頁停住了沒；停住之後 rpc 一律不再回應（回 NEVER）
     full()   存不下了，提示一次
     end()    結束試上，回老師頁；restart() 清空，重新開始

   這支或 js/demo.js 沒載到時：連線由 js/common.js 擋住，畫面由兩張試上網頁裡的一小段程式蓋住。 */
(function () {
  const role = document.documentElement.dataset.try;
  if (role !== "teacher" && role !== "student") return;

  const KEY = "pdc-try-db", PRE = "pdc-try:", TOKEN = "lesson-teacher-token";
  const KEEP_MS = 7 * 86400000;      // 超過 7 天沒用，下次進來先清掉
  const PRIVATE_RETRY_MS = 10000;    // 老師限定資料讀不到時，隔多久再試
  const NEVER = new Promise(() => {});
  const sleep = ms => new Promise(done => setTimeout(done, ms));
  const fromLocal = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  // 本機開發不用登入（?demo=0 是要連正式資料庫，照樣檢查）
  const dev = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) && fromLocal("pdc-demo") !== "0";

  let stopped = false;   // 這個分頁不再動作：沒登入、按了結束，或試上資料被別的分頁清掉
  let seen = false;      // 這個分頁看過試上資料。之後不見了就是被清掉，不能再生一份出來
  /* 老師限定資料，整份只放在記憶體；null＝還沒拿到。
     例外：按「公布」、「模擬全班作答」時，那一頁的部分答案會寫進試上資料（KEY），結束試上或 7 天到期才清掉，所以公用電腦用完要按「結束試上」。 */
  let priv = null;
  let fullTold = false;

  /* ---------- 真的老師登入：只留在這支程式裡，不放到 window ---------- */
  function realToken() {
    try { const v = JSON.parse(sessionStorage.getItem(TOKEN)); if (v) return v; } catch (e) {}
    try { return JSON.parse(fromLocal(TOKEN)); } catch (e) { return null; }
  }
  const token = role === "teacher" ? realToken() : null;

  /* ---------- 隔開儲存空間：網站經過 LS 存的東西一律加 pdc-try: 前綴，不會碰到正式頁的草稿、上次第幾節、登入 ----------
     登入憑證固定回 "demo"、寫了也不存：假資料庫不看它，真的那一份不能被蓋掉。停住之後不再寫，結束時才清得乾淨。 */
  const raw = { get: LS.get, set: LS.set, del: LS.del, keys: LS.keys };
  LS.get = (k, d) => k === TOKEN ? "demo" : raw.get(PRE + k, d);
  LS.set = (k, v) => { if (k !== TOKEN && !stopped) raw.set(PRE + k, v); };
  LS.del = k => { if (k !== TOKEN) raw.del(PRE + k); };
  LS.keys = () => raw.keys().filter(k => k.startsWith(PRE)).map(k => k.slice(PRE.length));

  /* ---------- 正式資料庫：只讀三樣，參數固定由這裡組 ---------- */
  const realRpc = rpc;
  const READ_ONLY = ["lesson_teacher_sessions", "lesson_classes", "lesson_teacher_poll"];
  const readSessions = () => realRpc("lesson_teacher_sessions", { p_token: token });
  const readClasses = () => realRpc("lesson_classes", { p_token: token });
  // 只留老師限定資料，其他（含學生作答）不留
  const readPrivate = async id => {
    const r = await realRpc("lesson_teacher_poll", { p_token: token, p_id: id, p_with_private: true });
    return r && r.ok !== false && r.session ? { ok: true, priv: r.private || {} } : { ok: false, error: r && r.error };
  };

  /* 第二道防線：以後加的功能就算忘了處理示範模式、直接連線，也寫不進正式資料庫。
     學生試上頁一支都不放行；老師頁只放行上面三支。 */
  const realFetch = window.fetch;
  window.fetch = function (input, init) {
    let u = null; try { u = new URL(String(input && input.url || input), location.href); } catch (e) {}
    if (!u || u.origin !== new URL(SB_URL).origin) return realFetch.call(window, input, init);
    const fn = u.pathname.replace(/^\/rest\/v1\/rpc\//, "");
    if (role === "teacher" && READ_ONLY.includes(fn)) return realFetch.call(window, input, init);
    try { if (typeof ERRLOG !== "undefined") ERRLOG.add("try", { fn: fn.slice(0, 60), message: "試上擋下一個連到正式資料庫的請求" }); } catch (e) {}
    return Promise.reject(new TypeError("試上不連正式資料庫"));
  };

  /* ---------- 畫面：蓋滿整頁的提示、短訊息 ---------- */
  // 不能寫進 #app：js/teacher.js 會重畫把它蓋掉。
  // 按到一半停住時 body 會一直留著 busy（css 會讓所有 .btn 按不動），這顆連結是唯一的出口，所以另外寫明可以按
  function cover(text, link) {
    let el = document.getElementById("try-cover");
    if (!el) {
      el = document.createElement("div"); el.id = "try-cover";
      el.setAttribute("role", "alert");
      el.style.cssText = "position:fixed;inset:0;z-index:80;overflow:auto;background:var(--bg)";
      document.body.appendChild(el);
    }
    el.innerHTML = `<div class="${role === "teacher" ? "t-wrap" : "st-main"}" style="padding-top:40px"><div class="banner wait">${esc(text)}</div>${link ? `<a class="btn primary block" href="${esc(link[0])}" style="text-decoration:none;text-align:center;opacity:1;pointer-events:auto">${esc(link[1])}</a>` : ""}</div>`;
  }
  function uncover() { const el = document.getElementById("try-cover"); if (el) el.remove(); }
  // toast 在 teacher.js／student.js，比這支晚載入
  function say(msg) {
    if (typeof toast === "function") toast(msg);
    else addEventListener("load", () => toast(msg), { once: true });
  }

  /* ---------- 入場（老師頁） ---------- */
  function askLogin() {
    stopped = true;
    cover("請先在老師頁登入，再回來試上。", ["teacher.html", "到老師頁登入"]);
    return NEVER;
  }
  async function enter() {
    if (dev) { priv = window.DEMO_PRIVATE || {}; touch(); return; }
    if (!token) return askLogin();
    let list;
    for (let fails = 1; ; fails++) {
      list = await readSessions();
      if (Array.isArray(list)) break;
      if (list && list.error === "TEACHER_AUTH") return askLogin();
      cover("連不上，重試中…");
      await sleep(retryDelay(fails));
    }
    // 名單只在建立試上資料時用得到；之後換頁不必再抓，正式名單改了要「清空，重新開始」才會跟上
    if (fromLocal(KEY) === null) TRY.classes = await copyClasses();
    uncover(); touch();
    loadPrivate(list); // 不等它：還沒拿到時畫面會寫「正在讀取提詞…」，其他都能先用
  }
  /* 試上班級：id 和班級代號都是新的，和真的班級完全接不起來。
     照順序編號、不用亂數：還沒開過課時資料庫是空的，同時開著的兩個清單各抓各的名單，編號要一樣才不會存成兩個班 */
  async function copyClasses() {
    let r = await readClasses();
    if (!Array.isArray(r)) { await sleep(1000); r = await readClasses(); }
    if (!Array.isArray(r)) { say("讀不到班級名單，先用 28 人的試上班"); return []; }
    return r.filter(c => c && !c.archived_at && Array.isArray(c.roster) && c.roster.length).map((c, i) => ({
      id: `try-${i + 1}`, class_key: `TRY${String(i + 1).padStart(3, "0")}`, label: `${c.label || ""}（試上）`, grade: c.grade, class_no: c.class_no, max_seat: c.max_seat,
      roster: c.roster, groups: c.groups || {}, rev: 1, updated_at: new Date().toISOString()
    }));
  }
  async function loadPrivate(sessions) {
    const list = sessions.filter(s => s && s.id).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    while (list.length && !stopped) {
      const r = await readPrivate(list[0].id);
      if (r.ok) { priv = r.priv; return; }
      if (r.error === "TEACHER_AUTH") { priv = {}; say("老師登入過期了，試上看不到提詞和答案。請回老師頁重新登入"); return; }
      if (r.error === "NO_SESSION") list.shift(); else await sleep(PRIVATE_RETRY_MS);
    }
    if (stopped) return;
    priv = {};
    if (!LS.get("no-private-told", false)) { LS.set("no-private-told", true); say("還沒有開過課，試上看不到提詞和答案"); }
  }

  /* ---------- 結束與清空 ---------- */
  function touch() { LS.set("touched", Date.now()); }
  // 每一堂的代號（state.draftId），畫板草稿靠它認是哪一堂
  function draftIds() {
    try { return JSON.parse(localStorage.getItem(KEY)).sessions.map(s => s.state && s.state.draftId).filter(Boolean); } catch (e) { return []; }
  }
  function clearStorage() {
    try { localStorage.removeItem(KEY); } catch (e) {}
    raw.keys().filter(k => k.startsWith(PRE)).forEach(k => raw.del(k));
    try { sessionStorage.removeItem("lesson-device"); } catch (e) {}
  }
  /* 開 IndexedDB 做一件事就關掉。沒有這個資料庫時要照原本的程式（js/sketch-api.js、js/sketch.js）建好物件倉，
     不然會留下一個空的，之後正式的學生頁存草稿會失敗。不用 deleteDatabase：別的分頁開著時會卡住。 */
  async function withStore(name, store, fn) {
    const db = await new Promise((done, fail) => {
      const q = indexedDB.open(name, 1);
      q.onupgradeneeded = () => q.result.createObjectStore(store);
      q.onsuccess = () => done(q.result); q.onerror = q.onblocked = () => fail(q.error);
    });
    try {
      await new Promise((done, fail) => { const t = db.transaction(store, "readwrite"); t.oncomplete = done; t.onerror = t.onabort = () => fail(t.error); fn(t.objectStore(store)); });
    } finally { db.close(); }
  }
  /* 畫板草稿庫和正式的學生頁共用，只刪試上那幾堂的。鍵的第二段是「代碼/課堂代號/…」（js/tools/sketch.js 的 draftArgs） */
  function isTryDraft(key, ids) {
    try { const part = String(key).split("|"); return part[0] === "sk" && ids.includes(decodeURIComponent(part[1]).split("/")[1]); } catch (e) { return false; }
  }
  /* 試上交的圖和本機示範模式（localhost）放在同一個圖庫（js/sketch-api.js 的 pdc-sketch-demo），鍵只有題目和座號，分不出是哪一邊的，
     所以在本機結束試上，示範模式交過的圖也會一起清掉。只影響開發：正式頁不用這個圖庫，正式網站上也沒有示範模式。 */
  async function clearSketch(ids) {
    if (typeof indexedDB === "undefined") return;
    const work = [
      withStore("pdc-sketch-demo", "f", s => { s.clear(); }),
      withStore("pdc-sketch", "drafts", s => { const q = s.getAllKeys(); q.onsuccess = () => q.result.filter(k => isTryDraft(k, ids)).forEach(k => s.delete(k)); })
    ];
    await Promise.race([Promise.allSettled(work), sleep(2000)]); // 清不掉就算了，不擋老師離開
  }
  async function finish(url, question) {
    if (stopped || !confirm(question)) return;
    stopped = true;
    let ids = [];
    const clear = () => { ids = draftIds(); clearStorage(); };
    // 和 js/demo.js 的讀寫排同一條隊，別的分頁寫到一半時不會又把資料存回來
    if (navigator.locks) await navigator.locks.request(KEY, clear); else clear();
    // 之後按瀏覽器的「上一頁」，這一頁會原樣還原但已經停住，所以換頁前先蓋上說明
    coverOver();
    await clearSketch(ids);
    location.href = url;
  }
  function coverOver() { cover("試上已經結束或重新開始，可以關掉這個分頁。", role === "teacher" ? ["try.html", "再開一次試上"] : null); }
  function over() {
    if (stopped) return;
    stopped = true;
    coverOver();
  }
  addEventListener("storage", e => { if (seen && (e.key === null || e.key === KEY && e.newValue === null)) over(); });
  // 按「上一頁」還原的分頁收不到離開期間的 storage 事件，回來時自己看一次
  addEventListener("pageshow", e => { if (e.persisted && seen && fromLocal(KEY) === null) over(); });

  // 太久沒用：先清掉再開始
  const last = LS.get("touched", null);
  if (Number.isFinite(last) && Date.now() - last > KEEP_MS) { const ids = draftIds(); clearStorage(); clearSketch(ids).catch(() => {}); }

  /* ---------- 不該在試上做的按鈕：搶在網站自己的處理之前攔下來 ---------- */
  const BLOCKED = [
    ["[data-act=setpin]", "試上不能改 PIN，請回老師頁再改"],
    ["[data-act=tokrevoke]", "試上不能登出其他裝置，請回老師頁再做"],
    ["[data-act=skdrive]", "試上不能設定雲端硬碟，請回老師頁再做"],
    ["[data-act=classqr], [data-cm=qr]", "試上的班級沒有桌卡（學生掃了進不來），請回老師頁再印"],
    ["[data-cm=saveqr]", "試上的班級沒有桌卡，請改按「儲存班級名單與分組」"],
    ["[data-act=savegemini]", "試上不能存 Gemini 連結，請回老師頁再設定"]
  ];
  document.addEventListener("click", e => {
    const hit = q => e.target.closest && e.target.closest(q);
    const no = BLOCKED.find(([q]) => hit(q)), out = !no && hit("[data-act=logout]");
    if (!no && !out) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (no) say(no[1]); else TRY.end(); // 登出會刪掉真的老師登入，試上改成「結束試上」
  }, true);

  let gate = null;
  const TRY = window.TRY = {
    role, key: KEY, classes: [], NEVER,
    gate: () => gate || (gate = role === "teacher" ? enter() : Promise.resolve()),
    priv: () => priv,
    stopped: () => stopped,
    here(now) {
      if (stopped) return false;
      if (now !== null) seen = true;
      else if (seen) { over(); return false; }
      return true;
    },
    full() { if (fullTold) return; fullTold = true; say("這台電腦的瀏覽器空間滿了，試上存不進去。請按「結束試上」清掉再試"); },
    end: () => finish("teacher.html", "結束試上？試上的課堂、作答、畫的圖都會清掉，回到老師頁。"),
    restart: () => finish(location.pathname, "清空試上的課堂和作答，重新開始？班級名單會重新抓一次。")
  };
  if (role === "student" && fromLocal(KEY) !== null) touch();
})();
