/* 工具：手寫畫板作答（type: "sketch"）。課程裡的畫板題和老師臨時開的畫板（state.sketch）都用這一個。
   頁面定義：{ id, type: "sketch", title, prompt, scope?: "g", slot?, max? }（小組題只有送出代表能交）
   學生：文字框＋「打開畫板手寫或加照片」＋縮圖預覽＋送出。可以只寫字、只手寫、只交照片，或都交。
   作答值（整份，不分欄位）＝ { text, sk: { v, w, h } | null }。sk.v 是 SKAPI.upload 回來的版本號。
     圖檔、筆跡不放進作答值、localStorage 或輪詢：筆跡和照片只存在這台裝置的 IndexedDB（SK.drafts），圖交給 SKAPI。
   送出：有手寫或照片 → SK.exportSet → SKAPI.upload 成功拿到版本號 → 寫進作答值 → 原本的 api.save。
     上傳失敗就不算交出去：留著草稿和上一版，可以再按一次（同一份內容沿用同一個 req）。純文字不呼叫 upload。
   老師端（投影、控制台、作品牆）寫在 js/sketch-wall.js 的 SKWALL.tool，這個檔只管學生端。 */
(function (root) {
  /* ---------- 純邏輯（Node 也能測：tests/sketch-student.test.cjs） ---------- */
  /* 內容指紋：筆跡或照片一改就不同。只是一小段字，不含圖。 */
  function sig(doc) {
    if (!doc || (!(doc.imgs || []).length && !(doc.strokes || []).length)) return "";
    const s = JSON.stringify([doc.w, doc.h, doc.imgs, doc.strokes]);
    let a = 0, b = 0;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = (Math.imul(a, 31) + c) | 0; b = (Math.imul(b, 131) + c) | 0; }
    return s.length + ":" + a + ":" + b;
  }
  /* 上傳用的請求編號：同一份內容重試沿用同一個，內容改過才換新的 */
  function reqFor(prev, s, make) { return prev && prev.req && prev.sig === s ? { req: prev.req, sig: s } : { req: make(), sig: s }; }
  /* 作答值只留文字和圖的版本資訊，其他一律不帶 */
  function cleanSk(sk) { return sk && sk.v > 0 ? { v: +sk.v, w: +sk.w || 0, h: +sk.h || 0 } : null; }
  function answer(text, sk) { return { text: String(text == null ? "" : text).trim(), sk: cleanSk(sk) }; }
  /* 這次送出要不要上傳，以及不用上傳時作答值裡的 sk 是什麼。
     o = { sig: 目前手寫的指紋（空字串＝沒有手寫）, up: 上次上傳成功的 { sig, sk }, dropped: 學生按了「拿掉手寫」, cur: 目前作答值裡的 sk } */
  function plan(o) {
    if (o.sig) return o.up && o.up.sig === o.sig && cleanSk(o.up.sk) ? { upload: false, sk: cleanSk(o.up.sk) } : { upload: true, sk: null };
    return { upload: false, sk: o.dropped ? null : cleanSk(o.cur) };
  }
  /* 手寫是不是還沒交：和作答值裡記的那一版不一樣 */
  function drawDirty(o) {
    const cur = cleanSk(o.cur);
    if (o.sig) return !(o.up && o.up.sig === o.sig && cur && cleanSk(o.up.sk) && cur.v === o.up.sk.v);
    return !!(o.dropped && cur);
  }
  const skv = v => (v && v.sk && v.sk.v) || 0;
  function sameAnswer(a, b) { return !!a && !!b && String(a.text || "").trim() === String(b.text || "").trim() && skv(a) === skv(b); }
  /* 草稿鍵要用的身分：個人題是座號；小組題是「第幾組＋送出代表的座號」，換代表就讀不到上一位的 */
  function ownerOf(p, seat, group) { return p && p.scope === "g" ? (group && seat ? "g" + group + "s" + seat : "") : (seat ? "s" + seat : ""); }
  /* 草稿鍵的各段：課堂（代碼＋課堂編號＋重設時間）、身分、題目、活動（臨時畫板的編號） */
  function draftArgs(o) {
    if (!o || !o.code || !o.sessionId || !o.page) return null;
    const owner = ownerOf(o.page, o.seat, o.group); if (!owner) return null;
    return { session: [o.code, o.sessionId, o.resetAt || 0, o.pageResetAt || 0].join("/"), owner, page: o.page.id, part: "", activity: o.page.adhoc ? o.page.id : "" };
  }
  /* 送出一次（不碰畫面）。d = { text, doc, st: { rq, up, dropped }, cur, make, exportSet, upload, save, isOpen }
     回傳 { ok, error?, uploaded, value? }；st.rq、st.up 會更新，下一次重試接著用。 */
  async function submit(d) {
    const st = d.st, s = sig(d.doc), pl = plan({ sig: s, up: st.up, dropped: st.dropped, cur: d.cur });
    const text = String(d.text == null ? "" : d.text).trim();
    if (!text && !pl.upload && !pl.sk) return { ok: false, error: "EMPTY", uploaded: false };
    if (!d.isOpen()) return { ok: false, error: "CLOSED", uploaded: false };
    let sk = pl.sk;
    if (pl.upload) {
      st.rq = reqFor(st.rq, s, d.make);
      let out;
      try { out = await d.exportSet(d.doc); } catch (e) { return { ok: false, error: "BAD_IMAGE", uploaded: false }; }
      let r;
      try { r = await d.upload({ req: st.rq.req, w: out.w, h: out.h, images: out.images, doc: d.doc }); } catch (e) { r = null; }
      if (!r || !r.ok || !(r.v > 0)) return { ok: false, error: (r && r.error) || "NETWORK", uploaded: false };
      sk = { v: r.v, w: out.w, h: out.h };
      st.up = { sig: s, sk };
    }
    const value = answer(text, sk);
    const saved = await d.save(value);
    return saved ? { ok: true, uploaded: pl.upload, value } : { ok: false, error: d.isOpen() ? "SAVE" : "CLOSED", uploaded: pl.upload, value };
  }
  /* 交過的那一張拿不回來：圖已經在老師那邊，學生不用重交；重新整理會再拿一次 */
  const FETCH_FAIL = "這一張現在載不出來。它已經交給老師了，不用重交；等一下重新整理這一頁再看，還是不行就舉手找老師。";
  const SKT = { sig, reqFor, answer, plan, drawDirty, sameAnswer, ownerOf, draftArgs, submit, FETCH_FAIL };
  if (typeof module !== "undefined" && module.exports) module.exports = SKT;
  root.SKT = SKT;
  if (typeof registerTool !== "function" || typeof document === "undefined") return;

  /* ---------- 這台裝置上的畫面狀態（換人登入時整個清掉） ---------- */
  const G = {}; // 草稿鍵 → { doc, assets, sig, pre, loaded, up, rq, dropped, busy, err, remote, remoteV, remoteErr }
  let watch = null;
  function closeEditor(keep) { clearInterval(watch); watch = null; if (SK.current) SK.current.close(keep); }
  toolLocal(() => {
    Object.keys(G).forEach(k => { if (G[k].pre) URL.revokeObjectURL(G[k].pre); delete G[k]; });
    closeEditor(true); // 還開著的畫板先存回原本那個人的草稿再關掉
    SKAPI.forget();
  });
  const code = () => (typeof CODE !== "undefined" ? CODE : "");
  const device = () => (typeof DEVICE !== "undefined" ? DEVICE : "");
  function keyOf(p, api) {
    const S = api.S, s = S.session || {}, st = s.state || {};
    const a = draftArgs({ code: code(), sessionId: s.id || st.draftId, resetAt: st.resetAt, pageResetAt: api.ps(p).resetAt, page: p, seat: S.seat, group: S.group });
    // 課堂沒有編號時不存草稿（四碼代碼會重複使用），只留在這次登入的記憶體裡
    return a ? SK.draftKey(a) : ["mem", code(), ownerOf(p, S.seat, S.group), p.id].join("|");
  }
  const stored = k => k.indexOf("mem|") !== 0;
  function local(p, api) { const k = keyOf(p, api); return G[k] || (G[k] = { k, doc: null, assets: new Map(), sig: "", pre: null, loaded: false, up: null, rq: null, dropped: false, busy: "", err: "" }); }
  const alive = m => G[m.k] === m;
  const canEdit = (p, api) => api.isOpen(p) && (p.scope !== "g" || api.iAmRep(p.slot));
  const auth = api => ({ code: code(), device: device(), seat: api.S.seat, group: api.S.group });
  function remember(m) { if (!stored(m.k)) return; if (m.rq || m.up) LS.set("skreq:" + m.k, { rq: m.rq, up: m.up }); else LS.del("skreq:" + m.k); }

  async function preview(m, bitmaps) {
    if (m.pre) { URL.revokeObjectURL(m.pre); m.pre = null; }
    if (SK.isEmpty(m.doc)) return;
    const doc = m.doc, bms = bitmaps || await SK.loadBitmaps(doc, m.assets);
    const blob = await SK.toBlob(SK.renderDoc(doc, bms, SK.SIZES.mid), .85);
    if (alive(m) && m.doc === doc) m.pre = URL.createObjectURL(blob);
  }
  async function load(m, api) {
    m.loaded = "loading";
    try {
      const d = stored(m.k) ? await SK.drafts.load(m.k) : null;
      if (!alive(m)) return;
      if (d && !SK.isEmpty(d.doc) && SK.isEmpty(m.doc)) { m.doc = d.doc; m.assets = d.assets; m.sig = sig(m.doc); await preview(m); }
      const r = stored(m.k) ? LS.get("skreq:" + m.k, null) : null;
      if (r && typeof r === "object") { m.rq = m.rq || r.rq || null; m.up = m.up || r.up || null; }
    } catch (e) { /* 這台不能存草稿就從空白開始 */ }
    if (!alive(m)) return;
    m.loaded = true; api.render(true);
  }
  /* 原稿不在這台裝置上（例如換了一台）：把自己交過的那張圖拿回來看 */
  function fetchMine(p, m, sk, api) {
    if (m.remoteV === sk.v) return;
    m.remoteV = sk.v; m.remote = null; m.remoteErr = "";
    SKAPI.image({ page: p.id, kind: p.scope === "g" ? "g" : "p", v: sk.v, size: "mid" }, auth(api))
      .then(u => { if (alive(m) && m.remoteV === sk.v) { m.remote = u; api.render(true); } },
        e => { if (alive(m) && m.remoteV === sk.v) { m.remoteErr = FETCH_FAIL; api.render(true); } });
  }

  function view(p, api) {
    const m = local(p, api), ed = canEdit(p, api), v = api.val(p) || {}, row = api.server(p), sent = row && row.sent_ms ? row.sent : null;
    const cur = v.sk || null, has = !SK.isEmpty(m.doc);
    const dirty = drawDirty({ sig: m.sig, up: m.up, dropped: m.dropped, cur });
    const showSk = !has && !m.dropped ? cur : null;
    const something = !!String(v.text || "").trim() || has || !!showSk;
    const changed = dirty || !sent || !sameAnswer(v, sent);
    return { m, ed, v, sent, cur, has, dirty, showSk, can: ed && !m.busy && m.loaded === true && something && changed };
  }
  function statusLine(p, api, o) {
    const m = o.m;
    if (m.busy) return `<div class="status-line" role="status"><span>${esc(m.busy)}</span></div>`;
    if (m.err) return `<div class="status-line" role="status"><span class="dirty">${esc(m.err)}</span></div>`;
    if (o.dirty && o.ed) return `<div class="status-line" role="status"><span class="dirty">${o.sent ? "手寫改過了，還沒重新送出" : "手寫還沒送出，按「送出」才會交給老師"}</span></div>`;
    return api.statusBox(p);
  }
  function slotHTML(p, api, o) {
    const m = o.m, btn = (op, t, cls) => `<button class="btn ${cls || ""}" data-act="tool" data-op="${op}" ${m.busy ? "disabled" : ""}>${t}</button>`;
    if (m.loaded !== true) return `<p class="small muted">讀取這台裝置上的草稿…</p>`;
    if (o.has) {
      const pic = m.pre ? `<img src="${m.pre}" alt="你的手寫預覽">` : `<span class="skt-wait">預覽準備中…</span>`;
      if (!o.ed) return `<div class="sk-pre skt-ro">${pic}</div>${o.dirty ? `<p class="small skt-warn">這一張還沒有交給老師，只留在這台裝置上。</p>` : ""}`;
      return `<button class="sk-pre" data-act="tool" data-op="edit" aria-label="打開畫板繼續編輯" ${m.busy ? "disabled" : ""}>${pic}</button>
        <div class="row">${btn("edit", "繼續編輯")}${btn("drop", "拿掉手寫", "ghost")}</div>`;
    }
    if (o.showSk) {
      const pic = m.remote && m.remoteV === o.showSk.v ? `<img src="${m.remote}" alt="你交出去的手寫">` : `<span class="skt-wait">${m.remoteErr ? esc(m.remoteErr) : "載入你交出去的那一張…"}</span>`;
      return `<div class="sk-pre skt-ro">${pic}</div>${o.ed ? `<p class="small muted">這一張已經交給老師了。原稿不在這台裝置上，要改的話請重新畫一張。</p>
        <div class="row">${btn("edit", "重新畫一張")}${btn("drop", "拿掉手寫", "ghost")}</div>` : ""}`;
    }
    return o.ed ? `<div class="row">${btn("edit", "打開畫板手寫或加照片")}</div>` : `<p class="small muted">沒有交手寫或照片。</p>`;
  }

  async function send(p, api) {
    const m = local(p, api), o = view(p, api);
    if (m.busy || m.loaded !== true) return;
    if (!o.ed) { api.toast(api.isOpen(p) ? SKAPI.errText("NOT_REP") : SKAPI.errText("CLOSED")); return; }
    const box = document.getElementById("skt-text"), text = box ? box.value : (o.v.text || "");
    const st = { rq: m.rq, up: m.up, dropped: m.dropped }, doc = m.doc, assets = m.assets, grp = p.scope === "g";
    m.err = ""; m.busy = o.has && plan({ sig: m.sig, up: m.up, dropped: m.dropped, cur: o.cur }).upload ? "正在把手寫交給老師…" : "送出中…";
    api.render(true);
    const r = await submit({
      text, doc, st, cur: o.cur, make: uid, isOpen: () => alive(m) && canEdit(p, api),
      exportSet: d => SK.exportSet(d, assets),
      upload: a => { m.rq = st.rq; remember(m); return SKAPI.upload(Object.assign(a, { code: code(), device: device(), page: p.id, kind: grp ? "g" : "p", slot: grp ? p.slot || null : null, seat: api.S.seat, group: api.S.group })); },
      save: async value => {
        if (!alive(m)) return false;
        m.up = st.up; remember(m);
        api.setVal(p, null, value);
        await api.save(p, null, true);
        const row = alive(m) && api.server(p);
        return !!(row && row.sent_ms && sameAnswer(row.sent, value));
      }
    });
    if (!alive(m)) return; // 中途換人了：這一份不算，也不動新的人的畫面
    m.rq = st.rq; m.up = st.up; remember(m);
    m.busy = "";
    if (r.ok) api.toast("送出了，老師那邊看得到。");
    else if (r.error === "EMPTY") api.toast("先寫字、手寫或加一張照片，再按送出。");
    else if (r.error !== "SAVE") m.err = SKAPI.errText(r.error); // SAVE：文字那一段沒存進去，原本的狀態列會說明原因
    api.render(true);
  }

  function openEditor(p, api) {
    const m = local(p, api);
    if (m.busy || !canEdit(p, api)) return;
    SK.open({
      doc: m.doc, assets: m.assets, draftKey: stored(m.k) ? m.k : null, title: p.title || "手寫畫板",
      onDone: async (doc, assets, bitmaps) => {
        clearInterval(watch); watch = null;
        if (!alive(m)) return;
        const empty = SK.isEmpty(doc), s = sig(doc);
        if (s !== m.sig) m.err = "";
        if (empty && !SK.isEmpty(m.doc)) m.dropped = true; else if (!empty) m.dropped = false;
        m.doc = empty ? null : doc; m.assets = empty ? new Map() : assets; m.sig = s;
        if (empty && stored(m.k)) SK.drafts.remove(m.k).catch(() => {});
        try { await preview(m, bitmaps); } catch (e) { /* 預覽畫不出來不影響送出 */ }
        if (alive(m)) api.render(true);
      },
      onCancel: () => { clearInterval(watch); watch = null; }
    });
    /* 畫到一半老師收件或換頁：把畫的存起來、關掉畫板，回到作答區看提示 */
    clearInterval(watch);
    watch = setInterval(() => {
      const here = api.S.phase === "active" && alive(m) && (typeof effPageId !== "function" || effPageId() === p.id);
      if (here && canEdit(p, api)) return;
      const closed = here && !api.isOpen(p);
      closeEditor(true);
      if (api.S.phase === "active") api.toast(closed ? "老師已經收件。你畫的還留在這台裝置上。" : "老師換頁了。你畫的還留在這台裝置上。");
    }, 500);
  }

  registerTool("sketch", Object.assign({
    answerable: true,
    publish: true,
    student(p, api) {
      const o = view(p, api), grp = p.scope === "g", rep = grp && api.repSeat(p.slot), max = p.max || 300;
      const note = !grp ? "" : api.iAmRep(p.slot) ? `<div class="banner rep"><b>這一題由你操作、送出</b>　先問問組員的想法，大家同意再按送出。</div>`
        : `<div class="banner info"><b>你是組員：</b>這一題由 ${rep || "送出代表"} 號操作、送出，畫面顯示的是他寫的內容。</div>`;
      const lost = !api.isOpen(p) && (api.ps(p).ended || api.ps(p).published) && o.dirty && (!grp || api.iAmRep(p.slot))
        ? `<div class="banner bad skt-lost">老師已經收件，你後來改的手寫沒有交出去。畫的內容還留在這台裝置上。</div>` : "";
      return `${p.prompt ? `<p class="skt-prompt">${esc(p.prompt)}</p>` : ""}${note}${lost}
        <div class="skt-field"><label class="lab"${o.ed ? ` for="skt-text"` : ""}>用文字回答（可以不寫）</label>${o.ed
          ? `<textarea id="skt-text" maxlength="${max}" placeholder="可以只寫字、只手寫、只交照片，或都交">${esc(o.v.text || "")}</textarea>`
          : `<div class="ro-field ${o.v.text ? "" : "empty"}">${esc(o.v.text || "沒有寫文字。")}</div>`}</div>
        <div class="sk-slot skt-slot"><span class="lab">手寫或照片（可以不交）</span>${slotHTML(p, api, o)}</div>
        <div class="row skt-send"><button class="btn primary" data-act="tool" data-op="send" ${o.can ? "" : "disabled"}>${o.sent ? "重新送出" : "送出"}</button>${statusLine(p, api, o)}</div>`;
    },
    async studentClick(p, el, api) {
      const op = el.dataset.op, m = local(p, api);
      if (op === "edit") return openEditor(p, api);
      if (op === "send") return send(p, api);
      if (op === "drop") {
        if (m.busy || !canEdit(p, api)) return;
        if (m.pre) { URL.revokeObjectURL(m.pre); m.pre = null; }
        m.doc = null; m.assets = new Map(); m.sig = ""; m.dropped = true; m.err = "";
        if (stored(m.k)) SK.drafts.remove(m.k).catch(() => {});
        api.render(true);
      }
    },
    studentMount(p, api) {
      const m = local(p, api);
      if (!m.loaded) load(m, api);
      const o = view(p, api);
      if (m.loaded === true && o.showSk) fetchMine(p, m, o.showSk, api);
      const box = document.getElementById("skt-text"); if (!box) return;
      box.addEventListener("input", () => {
        if (!canEdit(p, api)) return;
        const v = Object.assign({}, api.val(p) || {}); v.text = box.value; if (!("sk" in v)) v.sk = null;
        api.setVal(p, null, v); api.queueDraft(p, null);
        if (m.err) { m.err = ""; api.render(); }
        const b = document.querySelector('.skt-send [data-op="send"]'); if (b) b.disabled = !view(p, api).can; // 打字時不重畫整頁，只更新送出按鈕
      });
    },
    demo(p, o) {
      const lines = ["我覺得機翼要寬一點才飛得遠。", "先摺對稱，再把機頭壓尖。", "我們量三次取中間的那一次。", "尾巴往上摺一點比較穩。", "丟的時候手要平平地往前送。"];
      return { text: lines[(((o && (o.seat || o.g)) || 0)) % lines.length], sk: null };
    },
    summary(p, d) {
      const t = String((d && d.text) || "").trim(), sk = d && d.sk;
      return [t, sk && sk.v ? `（有手寫或照片，第 ${sk.v} 版）` : ""].filter(Boolean).join(" ");
    },
    css: `
.skt-prompt { margin: 0; font-size: 1.05rem; line-height: 1.6; }
.skt-field { display: flex; flex-direction: column; gap: 6px; }
.skt-field textarea { min-height: 96px; }
.skt-slot .btn, .skt-send .btn { min-height: 48px; }
.skt-slot > .lab { font-weight: 700; font-size: .95rem; color: var(--ink); }
.skt-slot .sk-pre { max-width: min(520px, 62vh); }
.skt-slot .sk-pre.skt-ro { cursor: default; }
.skt-slot .sk-pre:disabled { opacity: .6; }
.skt-wait { display: flex; align-items: center; justify-content: center; min-height: 120px; padding: 12px; color: var(--muted); text-align: center; }
.skt-warn { color: var(--red-ink); font-weight: 700; margin: 0; }
.skt-send .btn { min-width: 120px; }
.skt-send .status-line { flex: 1; min-width: 200px; }
`
  }, (typeof SKWALL !== "undefined" && SKWALL.tool) || {}));
})(typeof window !== "undefined" ? window : globalThis);
