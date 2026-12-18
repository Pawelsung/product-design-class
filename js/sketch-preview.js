/* 手寫畫板的獨立預覽（sketch-preview.html）。全部是假資料，存在這個瀏覽器分頁裡，不連資料庫。
   沒帶 ?view= 是外殼：把學生平板、老師手機、投影三個畫面放在一起，三個畫面共用同一份假資料。
   ?view=student 是學生作答區（文字＋手寫入口＋縮圖預覽＋送出）；?view=teacher、?view=screen 交給 js/sketch-wall.js。 */
(function () {
  const app = document.getElementById("app"), view = new URLSearchParams(location.search).get("view");
  const VIEWS = [["student", "學生平板"], ["teacher", "老師手機"], ["screen", "投影"]];
  function addCss(href) { return new Promise(res => { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = href; l.onload = l.onerror = res; document.head.appendChild(l); }); }
  function toast(msg) { const d = document.createElement("div"); d.className = "toast"; d.setAttribute("role", "status"); d.textContent = msg; document.body.appendChild(d); setTimeout(() => d.remove(), 2600); }

  /* ---------- 外殼 ---------- */
  function shell() {
    let tab = "all";
    SKDEMO.store(); // 先在外殼建好，三個畫面共用
    app.innerHTML = `<div class="skp-shell"><h1>手寫畫板預覽</h1>
      <div class="banner info">這一頁全部是假資料（虛構的座號和作品），只存在這個分頁裡，重新整理就還原。正式的學生頁、控制台和投影都還沒有改。</div>
      <div class="pillset" role="group" aria-label="要看哪個畫面"><button data-tab="all" aria-pressed="true">三個一起看</button>${VIEWS.map(([v, t]) => `<button data-tab="${v}" aria-pressed="false">${t}</button>`).join("")}</div>
      <div class="skp-frames all">${VIEWS.map(([v, t]) => `<figure class="skp-f-${v}"><figcaption>${t}<a href="?view=${v}" target="_blank" rel="noopener">單獨開啟</a></figcaption><iframe src="?view=${v}" title="${t}預覽" allow="camera"></iframe></figure>`).join("")}</div></div>`;
    app.addEventListener("click", e => {
      const b = e.target.closest("[data-tab]"); if (!b) return;
      tab = b.dataset.tab;
      app.querySelectorAll("[data-tab]").forEach(x => x.setAttribute("aria-pressed", x.dataset.tab === tab));
      app.querySelector(".skp-frames").classList.toggle("all", tab === "all");
      VIEWS.forEach(([v]) => { app.querySelector(".skp-f-" + v).hidden = tab !== "all" && tab !== v; });
    });
  }

  /* ---------- 學生作答區 ---------- */
  function student() {
    const store = SKDEMO.store(), SEATS = [7, 8];
    const S = { seat: SEATS[0], by: {}, busy: false, open: store.state().open };
    const me = () => S.by[S.seat] || (S.by[S.seat] = { text: "", doc: null, assets: new Map(), pre: null, sent: 0, dirty: false, err: "" });
    const key = () => SK.draftKey({ session: "preview", owner: "s" + S.seat, page: store.state().activity.id });
    const name = seat => (store.state().seats.find(x => x.seat === seat) || {}).name || "";
    async function preview(m, bitmaps) {
      if (m.pre) { URL.revokeObjectURL(m.pre); m.pre = null; }
      if (SK.isEmpty(m.doc)) return;
      const bms = bitmaps || await SK.loadBitmaps(m.doc, m.assets);
      m.pre = URL.createObjectURL(await SK.toBlob(SK.renderDoc(m.doc, bms, SK.SIZES.mid), .85));
    }
    function status(m) {
      if (S.busy) return "送出中…";
      if (m.err) return `<span class="dirty">${esc(m.err)}</span>`;
      if (m.sent && !m.dirty) return `<span class="sent">✓ 已送出（第 ${m.sent} 次）</span>`;
      if (m.sent) return `<span class="dirty">改過了，還沒重新送出</span>`;
      return "還沒送出";
    }
    function render() {
      const st = store.state(), m = me(), has = !SK.isEmpty(m.doc), can = st.open && !S.busy && (m.text.trim() || has) && (!m.sent || m.dirty);
      app.innerHTML = `<div class="st-top"><span class="who">座號 <b>${String(S.seat).padStart(2, "0")}</b></span><span class="tag">${esc(name(S.seat))}</span><span class="tag">預覽</span></div>
        <div class="st-main">
          <div class="row"><span class="small muted">共用平板換人試試看：</span><div class="pillset" role="group" aria-label="換座號">${SEATS.map(s => `<button data-act="seat" data-v="${s}" aria-pressed="${s === S.seat}">座號 ${s}</button>`).join("")}</div></div>
          <div class="st-head"><span class="pg"><b>預覽</b>圖文作答</span><h1>${esc(st.activity.title)}</h1></div>
          <p>${esc(st.activity.prompt)}</p>
          ${st.open ? "" : `<div class="banner wait">老師已經結束收件，現在不能送出。你寫的內容還留在這台平板上。</div>`}
          <div><label class="lab" for="skp-text">用文字回答（可以不寫）</label><textarea id="skp-text" maxlength="300" placeholder="可以只寫字、只手寫、只交照片，或都交">${esc(m.text)}</textarea></div>
          <div class="sk-slot"><span class="lab">手寫或照片（可以不交）</span>
            ${has && m.pre ? `<button class="sk-pre" data-act="edit" aria-label="打開畫板繼續編輯"><img src="${m.pre}" alt="你的手寫預覽"></button>
              <div class="row"><button class="btn" data-act="edit">繼續編輯</button><button class="btn ghost" data-act="drop">拿掉手寫</button></div>`
              : `<div class="row"><button class="btn" data-act="edit">打開畫板手寫或加照片</button></div>`}</div>
          <div class="row"><button class="btn go" data-act="send" ${can ? "" : "disabled"}>${m.sent ? "重新送出" : "送出"}</button><div class="status-line" role="status">${status(m)}</div></div>
        </div>`;
    }
    function touch() { // 只更新送出按鈕和狀態，不重畫輸入框（打字不會被打斷）
      const m = me(), b = app.querySelector('[data-act="send"]'), s = app.querySelector(".status-line");
      if (b) b.disabled = !(store.state().open && !S.busy && (m.text.trim() || !SK.isEmpty(m.doc)) && (!m.sent || m.dirty));
      if (s) s.innerHTML = status(m);
    }
    async function loadSeat() {
      const m = me();
      if (!m.loaded) { m.loaded = true; try { const d = await SK.drafts.load(key()); if (d && !SK.isEmpty(d.doc)) { m.doc = d.doc; m.assets = d.assets; await preview(m); } } catch (e) { /* 沒有草稿功能就從空白開始 */ } }
      render();
    }
    app.addEventListener("input", e => { if (e.target.id === "skp-text") { const m = me(); m.text = e.target.value; m.dirty = true; m.err = ""; touch(); } });
    app.addEventListener("click", async e => {
      const b = e.target.closest("[data-act]"); if (!b || b.disabled) return;
      const act = b.dataset.act, m = me();
      if (act === "seat") { S.seat = +b.dataset.v; loadSeat(); return; }
      if (act === "edit") {
        SK.open({ doc: m.doc, assets: m.assets, draftKey: key(), title: store.state().activity.title,
          onDone: async (doc, assets, bitmaps) => { m.doc = doc; m.assets = assets; m.dirty = true; m.err = ""; await preview(m, bitmaps); render(); } });
        return;
      }
      if (act === "drop") { m.doc = null; m.assets = new Map(); m.dirty = true; await preview(m); SK.drafts.remove(key()).catch(() => {}); render(); return; }
      if (act === "send") {
        S.busy = true; m.err = ""; touch();
        try {
          const has = !SK.isEmpty(m.doc), out = has ? await SK.exportSet(m.doc, m.assets) : null;
          store.submit(S.seat, { text: m.text.trim(), w: out ? out.w : 0, h: out ? out.h : 0, images: out ? out.images : null });
          m.sent++; m.dirty = false; toast("送出了，老師那邊看得到。");
        } catch (err) { m.err = (err && err.message) || "沒有送出，請再按一次。"; }
        S.busy = false; render();
      }
    });
    store.subscribe(() => { const o = store.state().open; if (o !== S.open) { S.open = o; render(); } });
    loadSeat();
  }

  if (!view) shell();
  else if (view === "student") student();
  else if (view === "teacher") addCss("css/teacher-notebook.css").then(() => SKWALL.mountTeacher(app, SKDEMO.store()));
  else if (view === "screen") { document.body.classList.add("screen"); addCss("css/projection.css").then(() => SKWALL.mountScreen(app, SKDEMO.store())); }
})();
