/* 學生作業頁：一整份作業、一題一題開放。用自己的連結（#k=鑰匙）或 8 碼任務碼打開，不用登入。
   清單 → 說明（karel/notes.html）和 Karel Lab（karel/index.html）。兩個都和課堂用同一份檔案、同一套訊息，
   要存的那一包怎麼組也沿用課堂的 TOOLS.karel.receive，所以課堂和回家寫的是同一份程式。
   鑰匙只放在網址 # 後面，不會送進網站的紀錄，也不存在這台裝置。 */
(() => {
  const app = document.getElementById("app"), K = TOOLS.karel;
  const TITLE = { "karel-1": "Karel 作業一" };
  const H = { key: null, info: null, page: null, cur: null, tab: "notes", dirty: false, saving: null, sending: false, fails: 0, timer: null, msg: "", input: "" };
  const client = LS.get("hwClient", null) || (() => { const id = uid(); LS.set("hwClient", id); return id; })();
  const ERR = {
    NOT_FOUND: "找不到這份作業。請確認任務碼有沒有抄錯，或回學校看平板上的任務碼。",
    LOCKED: "輸錯太多次，請過 15 分鐘再試。",
    BAD_INPUT: "任務碼是 8 個英文字母或數字。",
    NETWORK: "連不上網路，請檢查網路後再試一次。"
  };
  const SHUT = "這一題已經關閉，改的地方不會存", GONE = "這張作業卡已經換新，這裡不能再存。請用新的任務碼打開";
  const hashKey = () => new URLSearchParams(location.hash.slice(1)).get("k");
  const when = ms => new Date(ms).toLocaleString("zh-TW", { month: "numeric", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false });
  const home = () => H.info.items;
  const item = page => home().find(x => x.page === page);
  // 給 TOOLS.karel 用的頁面資料：題號照頁面代號（kl5-1 是第 5 節），挑戰題數照 karel/course.js
  const pageOf = page => { const task = +page.slice(2, -2) - 1, l = lessons[task]; return { id: page, type: "karel", task, title: l.title, goal: l.goal, challenges: (l.extra || []).length }; };
  const plain = s => String(s).replace(/[\s-]/g, "");

  /* ---------- 任務碼 ---------- */
  function codeView() {
    document.body.classList.remove("hw-work");
    app.innerHTML = `<div class="st-main"><div class="login-box"><h1>Karel 作業</h1>
      <label class="lab" for="hw-code">輸入你的任務碼（8 碼）</label>
      <input type="text" id="hw-code" class="hw-code" maxlength="9" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${esc(H.input)}"${H.msg ? ' aria-describedby="hw-err"' : ""}>
      ${H.msg ? `<div class="banner bad" id="hw-err" role="alert">${esc(H.msg)}</div>` : ""}
      <button class="btn primary block" id="hw-go">打開作業</button>
      <p class="muted small">任務碼在作業卡上，上課時平板上也看得到。用手機的話，掃作業卡的 QR code 就好。</p></div></div>`;
    const input = document.getElementById("hw-code"), go = document.getElementById("hw-go");
    const ready = () => { go.disabled = plain(input.value).length !== 8; };
    input.oninput = () => { H.input = input.value; ready(); };
    input.onkeydown = e => { if (e.key === "Enter" && !go.disabled) go.click(); };
    go.onclick = () => open(null, plain(input.value));
    ready();
    if (H.msg) input.focus();
  }

  async function load(key, code) {
    const r = await rpc("lesson_work_open", { p_key: key, p_code: code, p_client: client });
    if (r && r.ok) { Clock.sync(r.now); H.info = r; H.key = key || r.key; }
    return r;
  }
  async function open(key, code) {
    app.innerHTML = `<div class="st-main"><p class="muted" role="status">打開中…</p></div>`;
    const r = await load(key, code), err = r && r.error;
    if (!r || !r.ok) {
      // 連不上網路時留著鑰匙，按一下就能再試；鑰匙真的不對才改用任務碼
      if (key && err !== "NOT_FOUND") return retryView(key);
      H.msg = ERR[err] || ERR.NETWORK;
      if (key) history.replaceState(null, "", location.pathname + location.search);
      return codeView();
    }
    H.msg = ""; H.input = "";
    // 用任務碼打開的，把鑰匙放回網址，重新整理或加到主畫面都能直接回來
    history.replaceState({ page: null }, "", location.pathname + location.search + "#k=" + encodeURIComponent(H.key));
    listView();
  }
  function retryView(key) {
    app.innerHTML = `<div class="st-main"><div class="login-box"><h1>Karel 作業</h1><div class="banner bad" role="alert">${esc(ERR.NETWORK)}</div><button class="btn primary block" id="hw-retry">再試一次</button></div></div>`;
    document.getElementById("hw-retry").onclick = () => open(key, null);
  }

  /* ---------- 四題清單 ---------- */
  function listView() {
    clearInterval(H.clock); H.page = null; H.frames = null;
    document.body.classList.remove("hw-work");
    const list = home(), pass = list.filter(x => x.state === "pass").length;
    app.innerHTML = `<div class="st-top"><span class="who">${esc(H.info.label || "")}・<b>${esc(H.info.seat)} 號</b></span></div>
      <div class="st-main"><div class="st-head"><h1>${esc(TITLE[H.info.work] || "Karel 作業")}</h1>
        <span class="muted">一共 ${list.length} 題，你通過了 ${pass} 題。老師開放哪一題，就可以寫哪一題。課堂上寫的和這裡是同一份程式。</span></div>
      <div class="hw-list">${list.map(card).join("")}</div></div>`;
    window.scrollTo(0, 0);
    app.querySelectorAll("[data-go]").forEach(b => { b.onclick = () => go(b.dataset.go, b.dataset.tab); });
  }
  function card(x, i) {
    const p = pageOf(x.page), n = i + 1;
    if (x.gate === "locked") return `<article class="card hw-item locked"><span class="num">${n}</span><h2>${esc(p.title)}</h2><p>還沒開放。</p></article>`;
    const open = x.gate === "open";
    const mark = x.state === "pass" ? '<span class="chip ok">通過了</span>' : x.state === "fail" ? '<span class="chip warn">交了，還沒過</span>' : x.draft ? '<span class="chip warn">寫了，還沒交</span>' : '<span class="chip">還沒寫</span>';
    // 挑戰題做到哪裡：基本題通過才打開
    const ids = K.ids(p).slice(1), done = ids.filter(id => /^([1-9]\d*) \/ \1 通過/.test((K.sentOf(x.sent, id) || {}).result || "")).length;
    const more = x.state !== "pass" ? "" : done === ids.length ? `挑戰題也都通過了。` : `挑戰題打開了，通過 ${done} / ${ids.length} 題。`;
    const note = x.state === "pass" && x.draft ? "有修改還沒交。" : "";
    return `<article class="card hw-item"><span class="num">${n}</span><h2>${esc(p.title)}${mark}</h2>
      <p>${esc(p.goal)}</p>
      <p class="muted">${open ? x.until ? `<b>${esc(when(x.until))}</b> 截止，截止前可以一直改、一直交。` : "沒有截止時間。" : (x.until && x.until <= Clock.now() ? "已經截止" : "老師先關起來了") + "，只能看，不能再交。"}${more || note ? `<br>${more}${note}` : ""}</p>
      <div class="row"><button class="btn sm" data-go="${x.page}" data-tab="notes">看題目說明</button><button class="btn sm primary" data-go="${x.page}" data-tab="lab">${!open ? "看我的程式" : x.data ? "接著寫" : "開始寫程式"}</button></div></article>`;
  }

  /* ---------- 說明＋Karel Lab ---------- */
  function go(page, tab) {
    history.pushState({ page, tab }, "", location.href);
    workView(page, tab);
  }
  function workView(page, tab) {
    const x = item(page), p = pageOf(page), open = x.gate === "open";
    Object.assign(H, { page, p, cur: x.data, row: { data: x.data, sent: x.sent, sent_ms: x.sent_ms }, dirty: false, fails: 0, frames: {}, closed: !open, why: "" });
    document.body.classList.add("hw-work");
    app.innerHTML = `<div class="st-top"><button class="btn sm" id="hw-back">← 四題清單</button><b>第 ${home().indexOf(x) + 1} 題 ${esc(p.title)}</b>
        <div class="hw-tabs" role="group" aria-label="切換"><button data-tab="notes">題目說明</button><button data-tab="lab">寫程式</button></div>
        <span class="${open ? "tag me" : "tag"}" id="hw-until">${!open ? "已關閉，只能看" : x.until ? esc(when(x.until)) + " 截止" : "沒有截止時間"}</span>
        <span class="muted small" id="hw-status" role="status"></span></div>
      ${open && !LS.get("hwLoaded", false) ? '<div class="banner wait" id="hw-first" hidden><b>第一次打開要下載約 10 MB</b>　建議用 Wi‑Fi。下載一次之後就會很快。</div>' : ""}`;
    document.getElementById("hw-back").onclick = back;
    app.querySelectorAll(".hw-tabs button").forEach(b => { b.onclick = () => show(b.dataset.tab); });
    show(tab || "notes");
  }
  function show(tab) {
    H.tab = tab;
    app.querySelectorAll(".hw-tabs button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.tab === tab)));
    // 兩個都留著不關：回頭看說明再切回來，Lab 的程式和測試結果都還在
    if (!H.frames[tab]) {
      const f = document.createElement("iframe");
      f.className = "hw-frame"; f.title = tab === "lab" ? "Karel Lab" : "題目說明";
      f.src = tab === "lab" ? "karel/index.html" : "karel/notes.html?task=" + H.p.task + "&at=task";
      app.appendChild(f); H.frames[tab] = f;
    }
    for (const k in H.frames) H.frames[k].hidden = k !== tab;
    const first = document.getElementById("hw-first"); if (first) first.hidden = tab !== "lab";
  }
  // 手上的都存好才離開：等送出中的那一次，再存最後改的地方（前一份草稿還在路上時，要存兩次才會是最新的）
  async function settle() {
    if (H.sending) await H.sendDone;
    for (let i = 0; i < 3 && H.dirty && !H.closed; i++) { status("正在存草稿…"); await flush(); }
    return !H.dirty || H.closed;
  }
  // 「← 四題清單」和瀏覽器的返回走同一條路：沒存到就先問，選留下就回到原本的畫面
  const back = () => history.back();
  window.addEventListener("popstate", async e => {
    if (!H.info || H.leaving || (hashKey() && hashKey() !== H.key)) return;   // 換了別人的連結由 hashchange 處理
    if (H.hold) { H.hold = false; return; }
    const s = e.state || {};
    if (H.page) {
      H.leaving = true; const ok = await settle(); H.leaving = false;
      if (!ok && !confirm("最後改的地方還沒存到（網路不穩）。要離開嗎？")) { H.hold = true; history.forward(); return; }
    }
    if (s.page && item(s.page)) return workView(s.page, s.tab);
    H.dirty = false; clearTimeout(H.timer);
    await load(H.key, null);   // 讀不到就先顯示上次的狀態
    listView();
  });
  // 同一個分頁貼上另一張卡的連結：整頁重來，才不會寫到前一位的作業
  window.addEventListener("hashchange", () => { if (hashKey() && hashKey() !== H.key) location.reload(); });
  window.addEventListener("beforeunload", e => { if (H.page && H.dirty && !H.closed) e.preventDefault(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden && H.dirty) flush(); });

  const status = t => { const s = document.getElementById("hw-status"); if (s) s.textContent = t; };
  const post = m => H.frames && H.frames.lab && H.frames.lab.contentWindow.postMessage(m, location.origin);

  window.addEventListener("message", e => {
    if (e.origin !== location.origin || !H.frames || !e.data) return;
    if (H.frames.notes && e.source === H.frames.notes.contentWindow) {
      if (e.data.kind === "notesReady" && H.row.sent) e.source.postMessage({ kind: "review", code: H.row.sent.code, result: H.row.sent.result }, location.origin);
      return;
    }
    if (H.frames.lab && e.source === H.frames.lab.contentWindow) fromLab(e.data);
  });

  function fromLab(data) {
    if (data.kind === "ready") {
      LS.set("hwLoaded", true);
      document.getElementById("hw-first")?.remove();
      H.frames.lab.contentDocument.body.style.fontFamily = getComputedStyle(document.body).fontFamily;
      // 每一題的草稿和已繳交的結果，Lab 靠它決定哪幾題打開。截止後用示範模式打開：可以跑，不能交
      const work = Object.fromEntries(K.ids(H.p).map(id => { const s = K.sentOf(H.row.sent, id); return [id, { code: K.draftOf(H.cur, id), sent: s ? { code: s.code, result: String(s.result || "") } : null }]; }));
      return post({ kind: "init", demo: H.closed, task: H.p.task, code: K.draftOf(H.cur, "base"), work });
    }
    if (!["draft", "send"].includes(data.kind) || H.sending) return;
    // 寫到一半被關閉：Lab 的繳交鈕還在，按了要有回答，不能一直停在「送出中」
    if (H.closed) { status(H.why || SHUT); return data.kind === "send" ? post({ kind: "ack", id: data.id, message: H.why === GONE ? "沒有交出去。" + GONE : "這一題已經關閉，沒有交出去", ok: false, sent: true }) : undefined; }
    const got = K.receive(H.p, H.row, H.cur, data, Clock.now());
    if (!got) return;
    if (got.error) { status(got.error); return post({ kind: "ack", id: got.id, message: got.error, ok: false, sent: data.kind === "send" }); }
    H.cur = got.value;
    if (data.kind === "send") { H.sendDone = submit(got); return; }
    H.dirty = true; status("編輯中");
    clearTimeout(H.timer); H.timer = setTimeout(flush, 1000);   // 停手 1 秒才存
  }

  // 存草稿：一次只送一個；沒存到就隔幾秒自動再試，直到存好
  function flush() {
    clearTimeout(H.timer);
    if (!H.dirty || H.sending) return Promise.resolve();
    if (H.saving) return H.saving;
    const value = H.cur, page = H.page;
    H.saving = rpc("lesson_work_save", { p_key: H.key, p_page: page, p_value: value, p_send: false, p_req: uid() }).then(r => {
      H.saving = null;
      if (page !== H.page) return;
      if (r && r.ok) {
        H.fails = 0; H.row.data = value; Object.assign(item(page), { data: value, draft: true });   // 清單那一份也更新：回清單時讀不到網路，再打開還是最新的
        if (value === H.cur) { H.dirty = false; status("草稿已存"); } else H.timer = setTimeout(flush, 1000);
      } else if (r && ["CLOSED", "LOCKED"].includes(r.error)) onClosed();
      else if (r && r.error === "NOT_FOUND") onClosed(GONE);
      else if (r && r.error === "TOO_LARGE") status("程式太長，存不進去");
      else { status("網路不穩，草稿還沒存到，會自動再試"); H.timer = setTimeout(flush, retryDelay(++H.fails)); }
    });
    return H.saving;
  }

  async function submit(got) {
    const value = got.value, page = H.page;
    H.sending = true; clearTimeout(H.timer);
    post({ kind: "busy" }); status("正在送出…");
    if (H.saving) await H.saving;   // 前一份草稿先到，才不會晚到蓋掉繳交的
    clearTimeout(H.timer);
    const r = await rpc("lesson_work_save", { p_key: H.key, p_page: page, p_value: value, p_send: true, p_req: uid() });
    H.sending = false;
    if (page !== H.page) return;
    const ack = (ok, message) => { status(message); post({ kind: "ack", id: got.id, message, ok, sent: true }); };
    if (r && r.ok) {
      H.row = { data: value, sent: value, sent_ms: r.sent_ms }; H.dirty = false;
      Object.assign(item(page), H.row, { draft: false, state: /^([1-9]\d*) \/ \1 通過/.test(value.result || "") ? "pass" : "fail" });
      return ack(true, "已繳交 · " + got.result);
    }
    H.dirty = true;
    if (r && ["CLOSED", "LOCKED"].includes(r.error)) { ack(false, "這一題已經關閉，沒有交出去"); return onClosed(); }
    if (r && r.error === "NOT_FOUND") { ack(false, "沒有交出去。" + GONE); return onClosed(GONE); }
    ack(false, "沒有交出去，請檢查網路，再按一次「繳交作業」");
    H.timer = setTimeout(flush, 3000);
  }

  // 寫到一半截止或老師關掉：說清楚，畫面留著讓學生看得到自己的程式
  function onClosed(why) {
    Object.assign(H, { closed: true, dirty: false, why: why || SHUT }); clearTimeout(H.timer);
    const t = document.getElementById("hw-until"); if (t) { t.className = "tag"; t.textContent = "已關閉，只能看"; }
    status(H.why);
  }

  const key = hashKey();
  if (key) open(key, null); else codeView();
})();
