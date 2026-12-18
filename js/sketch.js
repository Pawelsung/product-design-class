/* 共用畫板：學生全螢幕手寫、加照片、在照片上標註。既有題目和臨時活動都用這一個。
   一件作品（doc）＝一張固定比例的紙＋照片（有順序、位置、縮放、旋轉）＋筆跡（永遠在照片上面）。
     doc = { v: 1, w, h, imgs: [ { id, key, w, h, x, y, s, r } ], strokes: [ { t: "pen"|"hl"|"er", c, z, p: [x, y, x, y, …] } ] }
     imgs 的 x、y 是照片中心在紙上的位置，s 是縮放，r 是旋轉（弧度）；key 對到 assets（Map：key → Blob）。
   筆跡存座標不存點陣圖，所以回來可以再改；橡皮擦只擦筆跡，不會擦掉照片。
   送出時用 SK.exportSet 合成三張圖：縮圖 320、預覽 800、清晰版 2048（長邊）。
   草稿用 SK.drafts 存在這台平板的 IndexedDB，鍵含課堂、身分、題目、欄位、活動，換人就讀不到上一位的。
   用法：SK.open({ doc, assets, draftKey, title, onDone(doc, assets), onCancel() }) */
(function (root) {
  const PAGE = { w: 1600, h: 1200 };
  const SIZES = { thumb: 320, mid: 800, full: 2048 };
  const MAX_IMGS = 6, IMG_MAX = 2048, MIN_GAP = 1.5;
  /* 筆頭粗細（紙上的單位，紙寬 1600）：最小、最大、一開始、拉桿每格 */
  const WIDTHS = { pen: { min: 2, max: 40, start: 8, step: 2 }, hl: { min: 10, max: 100, start: 40, step: 5 }, er: { min: 10, max: 200, start: 50, step: 10 } };

  /* ---------- 純邏輯（Node 也能測） ---------- */
  /* 長邊縮到 max 以內，維持比例；比 max 小的不放大 */
  function fit(w, h, max) {
    const m = Math.max(w, h);
    if (!(m > 0) || !(max > 0)) return { w: 0, h: 0 };
    const k = Math.min(1, max / m);
    return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
  }
  /* 輸出尺寸：紙是向量畫的，直接畫成長邊 max */
  function outSize(doc, max) { const k = max / Math.max(doc.w, doc.h); return { w: Math.round(doc.w * k), h: Math.round(doc.h * k), k }; }
  /* 草稿鍵：課堂｜身分（s7＝座號 7、g2＝第 2 組）｜題目｜欄位｜活動。少了課堂、身分或題目就不給鍵（不存）。 */
  function draftKey(o) {
    if (!o || !o.session || !o.owner || !o.page) return null;
    return ["sk", o.session, o.owner, o.page, o.part || "", o.activity || ""].map(v => encodeURIComponent(String(v))).join("|");
  }
  function newDoc(w, h) { return { v: 1, w: w || PAGE.w, h: h || PAGE.h, imgs: [], strokes: [] }; }
  function isEmpty(doc) { return !doc || (!doc.imgs.length && !doc.strokes.length); }
  function cloneDoc(doc) { return { v: 1, w: doc.w, h: doc.h, imgs: doc.imgs.map(i => Object.assign({}, i)), strokes: doc.strokes.map(s => ({ t: s.t, c: s.c, z: s.z, p: s.p.slice() })) }; }
  /* 復原／重做：改之前先 mark。筆跡畫完就不再改，所以只複製陣列本身。 */
  function snap(doc) { return { imgs: doc.imgs.map(i => Object.assign({}, i)), strokes: doc.strokes.slice() }; }
  function History() { this.past = []; this.future = []; }
  History.prototype.mark = function (doc) { this.past.push(snap(doc)); if (this.past.length > 80) this.past.shift(); this.future = []; };
  History.prototype.undo = function (doc) { if (!this.past.length) return false; this.future.push(snap(doc)); Object.assign(doc, this.past.pop()); return true; };
  History.prototype.redo = function (doc) { if (!this.future.length) return false; this.past.push(snap(doc)); Object.assign(doc, this.future.pop()); return true; };
  /* 下筆時太密的點不存 */
  function addPoint(p, x, y) {
    const n = p.length;
    if (n >= 2 && Math.hypot(x - p[n - 2], y - p[n - 1]) < MIN_GAP) return false;
    p.push(Math.round(x * 10) / 10, Math.round(y * 10) / 10); return true;
  }
  /* 紙上的點 → 照片自己的座標（中心為 0,0） */
  function toLocal(im, x, y) {
    const dx = x - im.x, dy = y - im.y, c = Math.cos(-im.r), s = Math.sin(-im.r);
    return { x: (dx * c - dy * s) / im.s, y: (dx * s + dy * c) / im.s };
  }
  function hitImage(doc, x, y) {
    for (let i = doc.imgs.length - 1; i >= 0; i--) {
      const im = doc.imgs[i], q = toLocal(im, x, y);
      if (Math.abs(q.x) <= im.w / 2 && Math.abs(q.y) <= im.h / 2) return im;
    }
    return null;
  }
  /* 新照片放進紙裡：置中，最多佔紙的六成，小圖不放大；多張時稍微錯開 */
  function placeImage(doc, key, w, h) {
    const s = Math.min(1, doc.w * .6 / w, doc.h * .6 / h), n = doc.imgs.length;
    return { id: "i" + Date.now().toString(36) + n, key, w, h, x: doc.w / 2 + n * 40, y: doc.h / 2 + n * 40, s, r: 0 };
  }
  function clampScale(doc, im, s) {
    const min = 60 / Math.max(im.w, im.h), max = Math.max(doc.w, doc.h) * 2 / Math.max(im.w, im.h);
    return Math.min(max, Math.max(min, s));
  }
  /* 轉到接近 0／90／180／270 度時吸過去 */
  function snapAngle(r) {
    const q = Math.PI / 2, n = Math.round(r / q) * q;
    return Math.abs(r - n) < .07 ? n : r;
  }

  /* ---------- 畫 ---------- */
  function drawStroke(ctx, s) {
    const p = s.p; if (!p || p.length < 2) return;
    ctx.save(); ctx.lineCap = ctx.lineJoin = "round"; ctx.lineWidth = s.z;
    if (s.t === "er") { ctx.globalCompositeOperation = "destination-out"; ctx.strokeStyle = "#000"; }
    else { ctx.strokeStyle = s.c; if (s.t === "hl") ctx.globalAlpha = .35; }
    ctx.beginPath(); ctx.moveTo(p[0], p[1]);
    if (p.length === 2) ctx.lineTo(p[0] + .01, p[1]);
    for (let i = 2; i < p.length - 2; i += 2) ctx.quadraticCurveTo(p[i], p[i + 1], (p[i] + p[i + 2]) / 2, (p[i + 1] + p[i + 3]) / 2);
    if (p.length >= 4) ctx.lineTo(p[p.length - 2], p[p.length - 1]);
    ctx.stroke(); ctx.restore();
  }
  function drawImages(ctx, doc, bitmaps) {
    doc.imgs.forEach(im => {
      const bm = bitmaps && bitmaps.get(im.key);
      ctx.save(); ctx.translate(im.x, im.y); ctx.rotate(im.r); ctx.scale(im.s, im.s);
      if (bm) ctx.drawImage(bm, -im.w / 2, -im.h / 2, im.w, im.h);
      else { ctx.fillStyle = "#ddd"; ctx.fillRect(-im.w / 2, -im.h / 2, im.w, im.h); }
      ctx.restore();
    });
  }
  function makeCanvas(w, h) { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  /* 整件作品畫到一張新畫布（長邊 max） */
  function renderDoc(doc, bitmaps, max) {
    const o = outSize(doc, max), cv = makeCanvas(o.w, o.h), ctx = cv.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, o.w, o.h);
    ctx.save(); ctx.scale(o.k, o.k); drawImages(ctx, doc, bitmaps); ctx.restore();
    const ink = makeCanvas(o.w, o.h), ic = ink.getContext("2d");
    ic.scale(o.k, o.k); doc.strokes.forEach(s => drawStroke(ic, s));
    ctx.drawImage(ink, 0, 0);
    return cv;
  }
  let webpOK = null;
  function outType() {
    if (webpOK == null) { try { webpOK = makeCanvas(1, 1).toDataURL("image/webp").indexOf("data:image/webp") === 0; } catch (e) { webpOK = false; } }
    return webpOK ? "image/webp" : "image/jpeg";
  }
  function toBlob(cv, q) { return new Promise((res, rej) => cv.toBlob(b => b ? res(b) : rej(new Error("這台裝置沒辦法把畫面轉成圖片。")), outType(), q)); }
  async function loadBitmap(blob) {
    if (root.createImageBitmap) { try { return await createImageBitmap(blob, { imageOrientation: "from-image" }); } catch (e) { /* 換下面的方式 */ } }
    return new Promise((res, rej) => {
      const u = URL.createObjectURL(blob), im = new Image();
      im.onload = () => { URL.revokeObjectURL(u); res(im); };
      im.onerror = () => { URL.revokeObjectURL(u); rej(new Error("這個檔案打不開，可能不是圖片。")); };
      im.src = u;
    });
  }
  async function loadBitmaps(doc, assets) {
    const m = new Map();
    for (const im of doc.imgs) if (!m.has(im.key) && assets && assets.get(im.key)) { try { m.set(im.key, await loadBitmap(assets.get(im.key))); } catch (e) { /* 少一張就畫灰底 */ } }
    return m;
  }
  /* 合成三種尺寸。只有手寫也會有縮圖。 */
  async function exportSet(doc, assets, bitmaps) {
    const bms = bitmaps || await loadBitmaps(doc, assets), out = {}, full = outSize(doc, SIZES.full);
    for (const k of Object.keys(SIZES)) out[k] = await toBlob(renderDoc(doc, bms, SIZES[k]), k === "thumb" ? .7 : .85);
    return { images: out, w: full.w, h: full.h };
  }
  /* 照片進來先轉正、縮到長邊 2048 以內再存，不留相機原檔 */
  async function importImage(file) {
    if (!file || !/^image\//.test(file.type || "")) throw new Error("這個檔案不是圖片，沒有加入。");
    const bm = await loadBitmap(file), o = fit(bm.width, bm.height, IMG_MAX), cv = makeCanvas(o.w, o.h);
    cv.getContext("2d").drawImage(bm, 0, 0, o.w, o.h);
    const blob = await toBlob(cv, .85);
    return { blob, w: o.w, h: o.h, bitmap: await loadBitmap(blob) };
  }

  /* ---------- 這台平板上的草稿（IndexedDB） ---------- */
  const drafts = {
    _db: null,
    open() {
      if (this._db) return this._db;
      return this._db = new Promise((res, rej) => {
        if (!root.indexedDB) return rej(new Error("這個瀏覽器不能存草稿。"));
        const r = indexedDB.open("pdc-sketch", 1);
        r.onupgradeneeded = () => r.result.createObjectStore("drafts");
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
      });
    },
    async _tx(mode, fn) {
      const db = await this.open();
      return new Promise((res, rej) => { const t = db.transaction("drafts", mode), q = fn(t.objectStore("drafts")); t.oncomplete = () => res(q && q.result); t.onerror = t.onabort = () => rej(t.error); });
    },
    async save(key, doc, assets) {
      if (!key) return;
      const used = new Set(doc.imgs.map(i => i.key));
      await this._tx("readwrite", s => s.put({ doc: cloneDoc(doc), assets: [...(assets || [])].filter(([k]) => used.has(k)), at: Date.now() }, key));
    },
    async load(key) {
      if (!key) return null;
      const v = await this._tx("readonly", s => s.get(key));
      return v ? { doc: v.doc, assets: new Map(v.assets || []), at: v.at } : null;
    },
    async remove(key) { if (key) await this._tx("readwrite", s => s.delete(key)); }
  };

  /* ---------- 全螢幕編輯器 ---------- */
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const MODES = [["pen", "筆"], ["hl", "螢光筆"], ["er", "橡皮擦"], ["move", "移動照片"]];
  const INKS = [["--ink", "黑"], ["--c-red", "紅"], ["--blue", "藍"], ["--c-green", "綠"], ["--c-yellow", "黃"], ["--white", "白"]];
  let current = null;

  function open(opts) {
    if (current) current.close(false);
    const o = opts || {}, doc = o.doc ? cloneDoc(o.doc) : newDoc(), assets = new Map(o.assets || []), original = { doc: cloneDoc(doc), assets: new Map(assets) };
    const hist = new History(), bitmaps = new Map(), css = getComputedStyle(document.documentElement);
    const inks = INKS.map(([v, name]) => ({ c: (css.getPropertyValue(v) || "").trim() || "#1E2B25", name }));
    const st = { mode: "pen", color: inks[0].c, custom: "", z: { pen: WIDTHS.pen.start, hl: WIDTHS.hl.start, er: WIDTHS.er.start }, sel: null, view: { k: 1, cx: doc.w / 2, cy: doc.h / 2 }, stroke: null, drag: null, penSeen: false, changed: false };
    const INK = Math.min(2, (root.devicePixelRatio || 1) > 1 ? 1.5 : 1);
    const inkBase = makeCanvas(doc.w * INK, doc.h * INK), inkLive = makeCanvas(doc.w * INK, doc.h * INK);
    const prevFocus = document.activeElement;

    const el = document.createElement("div");
    el.className = "sk-full"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", o.title || "手寫畫板");
    el.innerHTML = `<header class="sk-bar"><button class="btn ghost" data-sk="cancel">取消</button><b class="sk-title">${esc(o.title || "手寫畫板")}</b><button class="btn primary" data-sk="done">完成</button></header>
      <div class="sk-stage"><canvas class="sk-cv" aria-label="畫板：用手指、觸控筆或滑鼠書寫"></canvas><p class="sk-hint">用手指、觸控筆或滑鼠在這裡寫</p><i class="sk-cur" hidden aria-hidden="true"></i><div class="sk-status" role="status" aria-live="polite"></div></div>
      <div class="sk-sel" hidden><span class="small muted">這張照片：</span><button class="btn sm" data-sk="img" data-v="smaller">縮小</button><button class="btn sm" data-sk="img" data-v="bigger">放大</button><button class="btn sm" data-sk="img" data-v="left">向左轉</button><button class="btn sm" data-sk="img" data-v="right">向右轉</button><button class="btn sm" data-sk="img" data-v="front">移到最上面</button><button class="btn sm stop" data-sk="img" data-v="del">拿掉照片</button></div>
      <footer class="sk-tools">
        <div class="sk-grp sk-modes" role="group" aria-label="工具">${MODES.map(([m, t]) => `<button data-sk="mode" data-v="${m}" aria-pressed="false">${t}</button>`).join("")}</div>
        <div class="sk-grp sk-inks" role="group" aria-label="顏色">${inks.map((k, i) => `<button class="sk-ink" data-sk="color" data-v="${i}" aria-pressed="false" aria-label="${k.name}色" style="--sk-c:${esc(k.c)}"></button>`).join("")}<label class="sk-ink sk-pick" title="自己選顏色"><span>自選</span><input type="color" data-sk-color value="#7a3fc4" aria-label="自己選顏色"></label></div>
        <div class="sk-grp sk-sizes"><label for="sk-z">粗細</label><input id="sk-z" class="sk-range" type="range" list="sk-z-ticks" data-sk-z><datalist id="sk-z-ticks"></datalist><output class="sk-zv mono" for="sk-z"></output><span class="sk-dotbox" aria-hidden="true"><i class="sk-dot"></i></span></div>
        <div class="sk-grp"><button data-sk="undo">復原</button><button data-sk="redo">重做</button></div>
        <div class="sk-grp"><button data-sk="file" data-v="camera">拍照</button><button data-sk="file" data-v="album">加照片</button></div>
        <div class="sk-grp" role="group" aria-label="畫面大小"><button data-sk="zoom" data-v="out">縮小畫面</button><button data-sk="zoom" data-v="in">放大畫面</button><button data-sk="zoom" data-v="fit">看整頁</button></div>
        <div class="sk-grp"><button data-sk="clear">全部清掉</button></div>
      </footer>
      <input type="file" accept="image/*" capture="environment" hidden data-sk-file="camera"><input type="file" accept="image/*" multiple hidden data-sk-file="album">`;
    document.body.appendChild(el);
    document.documentElement.classList.add("sk-lock");
    const $ = s => el.querySelector(s), cv = $(".sk-cv"), stage = $(".sk-stage"), ctx = cv.getContext("2d");

    /* 畫面座標 ↔ 紙上座標 */
    let SW = 1, SH = 1, dpr = 1;
    const fitK = () => Math.min((SW - 24) / doc.w, (SH - 24) / doc.h);
    const scale = () => Math.max(.01, fitK() * st.view.k);
    function toPage(e) { const r = cv.getBoundingClientRect(), k = scale(); return { x: st.view.cx + (e.clientX - r.left - SW / 2) / k, y: st.view.cy + (e.clientY - r.top - SH / 2) / k, sx: e.clientX - r.left, sy: e.clientY - r.top }; }
    function toScreen(x, y) { const k = scale(); return { x: SW / 2 + (x - st.view.cx) * k, y: SH / 2 + (y - st.view.cy) * k }; }
    function clampView() {
      const v = st.view; v.k = Math.min(6, Math.max(1, v.k));
      const k = scale(), hw = SW / 2 / k, hh = SH / 2 / k;
      v.cx = hw >= doc.w / 2 ? doc.w / 2 : Math.min(doc.w - hw, Math.max(hw, v.cx));
      v.cy = hh >= doc.h / 2 ? doc.h / 2 : Math.min(doc.h - hh, Math.max(hh, v.cy));
    }
    function resize() {
      const r = stage.getBoundingClientRect(); dpr = root.devicePixelRatio || 1;
      SW = Math.max(50, r.width); SH = Math.max(50, r.height);
      cv.width = Math.round(SW * dpr); cv.height = Math.round(SH * dpr); cv.style.width = SW + "px"; cv.style.height = SH + "px";
      clampView(); paint();
    }
    function rebuildInk() { const c = inkBase.getContext("2d"); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, inkBase.width, inkBase.height); c.setTransform(INK, 0, 0, INK, 0, 0); doc.strokes.forEach(s => drawStroke(c, s)); }
    const selImg = () => doc.imgs.find(i => i.id === st.sel) || null;
    /* 選到的照片：四個角（等比縮放）和上面一個旋轉點，回傳畫面座標 */
    function handles(im) {
      const c = Math.cos(im.r), s = Math.sin(im.r), hw = im.w / 2 * im.s, hh = im.h / 2 * im.s, k = scale();
      const at = (x, y) => toScreen(im.x + x * c - y * s, im.y + x * s + y * c);
      return { corners: [at(-hw, -hh), at(hw, -hh), at(hw, hh), at(-hw, hh)], rot: at(0, -hh - 34 / k), top: at(0, -hh) };
    }
    let raf = 0;
    function paint() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; paintNow(); }); }
    function paintNow() {
      const k = scale(), o = toScreen(0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, SW, SH);
      ctx.save(); ctx.shadowColor = "rgba(0,0,0,.18)"; ctx.shadowBlur = 10; ctx.fillStyle = "#fff"; ctx.fillRect(o.x, o.y, doc.w * k, doc.h * k); ctx.restore();
      ctx.save(); ctx.beginPath(); ctx.rect(o.x, o.y, doc.w * k, doc.h * k); ctx.clip();
      ctx.translate(o.x, o.y); ctx.scale(k, k); drawImages(ctx, doc, bitmaps); ctx.restore();
      let ink = inkBase;
      if (st.stroke) { const c = inkLive.getContext("2d"); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, inkLive.width, inkLive.height); c.drawImage(inkBase, 0, 0); c.setTransform(INK, 0, 0, INK, 0, 0); drawStroke(c, st.stroke); ink = inkLive; }
      ctx.drawImage(ink, o.x, o.y, doc.w * k, doc.h * k);
      const im = st.mode === "move" && selImg();
      if (im) {
        const h = handles(im);
        ctx.save(); ctx.strokeStyle = inks[2].c; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
        ctx.beginPath(); h.corners.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.closePath(); ctx.stroke();
        ctx.setLineDash([]); ctx.beginPath(); ctx.moveTo(h.top.x, h.top.y); ctx.lineTo(h.rot.x, h.rot.y); ctx.stroke();
        ctx.fillStyle = "#fff"; h.corners.concat([h.rot]).forEach(p => { ctx.beginPath(); ctx.arc(p.x, p.y, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); });
        ctx.restore();
      }
    }
    function ui() {
      el.querySelectorAll('[data-sk="mode"]').forEach(b => b.setAttribute("aria-pressed", b.dataset.v === st.mode));
      el.querySelectorAll('[data-sk="color"]').forEach(b => b.setAttribute("aria-pressed", inks[+b.dataset.v].c === st.color));
      const pick = $(".sk-pick"); pick.classList.toggle("on", !!st.custom && st.custom === st.color); pick.style.setProperty("--sk-c", st.custom || "transparent");
      const W = WIDTHS[st.mode], rg = $("[data-sk-z]");
      if (W) {
        rg.min = W.min; rg.max = W.max; rg.step = W.step; rg.value = st.z[st.mode];
        $("#sk-z-ticks").innerHTML = [0, .25, .5, .75, 1].map(f => `<option value="${Math.round((W.min + (W.max - W.min) * f) / W.step) * W.step}"></option>`).join("");
        $(".sk-zv").textContent = st.z[st.mode];
        const dot = $(".sk-dot"), d = Math.max(3, Math.min(40, st.z[st.mode] * scale()));
        dot.style.width = dot.style.height = d + "px"; dot.style.background = st.mode === "er" ? "transparent" : st.color; dot.classList.toggle("er", st.mode === "er"); dot.style.opacity = st.mode === "hl" ? .45 : 1;
      }
      rg.disabled = !W; cursor();
      $('[data-sk="undo"]').disabled = !hist.past.length; $('[data-sk="redo"]').disabled = !hist.future.length;
      $('[data-sk="clear"]').disabled = isEmpty(doc);
      $(".sk-inks").classList.toggle("off", st.mode === "er" || st.mode === "move");
      $(".sk-sizes").classList.toggle("off", st.mode === "move");
      $(".sk-sel").hidden = !(st.mode === "move" && selImg());
      $(".sk-hint").hidden = !isEmpty(doc) || !!st.stroke;
      $(".sk-hint").textContent = st.mode === "move" ? "還沒有照片。按下面的「拍照」或「加照片」" : "用手指、觸控筆或滑鼠在這裡寫";
      cv.dataset.mode = st.mode;
    }
    /* 筆頭圓點：跟著游標或筆尖走，大小就是下筆的粗細（跟著畫面放大縮小） */
    let curAt = null, curT = 0;
    function cursor(at) {
      const c = $(".sk-cur"); if (at !== undefined) curAt = at;
      if (!curAt || !WIDTHS[st.mode]) { c.hidden = true; return; }
      const d = Math.max(4, st.z[st.mode] * scale());
      c.hidden = false; c.style.width = c.style.height = d + "px"; c.style.left = curAt.x + "px"; c.style.top = curAt.y + "px";
      c.style.setProperty("--sk-c", st.mode === "er" ? "transparent" : st.color); c.dataset.mode = st.mode;
    }
    function cursorPeek() { cursor({ x: SW / 2, y: SH / 2 }); clearTimeout(curT); curT = setTimeout(() => cursor(null), 1200); } // 調粗細時在畫面中間亮一下
    let sayT = 0;
    function say(msg, keep) { const s = $(".sk-status"); s.textContent = msg || ""; clearTimeout(sayT); if (msg && !keep) sayT = setTimeout(() => { s.textContent = ""; }, 3200); }
    let saveT = 0;
    function changed() {
      st.changed = true; ui(); paint();
      if (o.draftKey) { clearTimeout(saveT); saveT = setTimeout(() => drafts.save(o.draftKey, doc, assets).catch(() => say("草稿沒有存到這台裝置，完成後請記得送出。")), 600); }
    }
    function before() { hist.mark(doc); }

    /* ----- 指標：一指（或筆、滑鼠）畫或拖，兩指縮放／移動 ----- */
    const pts = new Map(); let gest = null;
    function cancelSingle() {
      if (st.stroke) st.stroke = null;
      if (st.drag && st.drag.undoOnCancel) { hist.undo(doc); hist.future.pop(); }
      st.drag = null;
    }
    function startGesture() {
      const [a, b] = [...pts.values()], im = st.mode === "move" && selImg();
      cancelSingle();
      const mid = { x: (a.sx + b.sx) / 2, y: (a.sy + b.sy) / 2 };
      gest = { d: Math.hypot(a.sx - b.sx, a.sy - b.sy) || 1, ang: Math.atan2(b.sy - a.sy, b.sx - a.sx), mid, k0: st.view.k, im: im ? Object.assign({}, im) : null, id: im && im.id, marked: false,
        anchor: { x: st.view.cx + (mid.x - SW / 2) / scale(), y: st.view.cy + (mid.y - SH / 2) / scale() } };
    }
    function moveGesture() {
      const [a, b] = [...pts.values()], d = Math.hypot(a.sx - b.sx, a.sy - b.sy) || 1, ang = Math.atan2(b.sy - a.sy, b.sx - a.sx), mid = { x: (a.sx + b.sx) / 2, y: (a.sy + b.sy) / 2 };
      const im = gest.id && doc.imgs.find(i => i.id === gest.id);
      if (im) {
        if (!gest.marked) { before(); gest.marked = true; }
        const k = scale();
        im.s = clampScale(doc, im, gest.im.s * d / gest.d); im.r = snapAngle(gest.im.r + ang - gest.ang);
        im.x = gest.im.x + (mid.x - gest.mid.x) / k; im.y = gest.im.y + (mid.y - gest.mid.y) / k;
      } else {
        st.view.k = Math.min(6, Math.max(1, gest.k0 * d / gest.d));
        const k = scale(); st.view.cx = gest.anchor.x - (mid.x - SW / 2) / k; st.view.cy = gest.anchor.y - (mid.y - SH / 2) / k; clampView();
      }
      paint();
    }
    function down(e) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (x) { /* 沒差 */ }
      const p = toPage(e); pts.set(e.pointerId, p);
      if (e.pointerType === "pen") st.penSeen = true;
      if (pts.size === 2) { startGesture(); return; }
      if (pts.size > 2) return;
      if (st.mode === "move") {
        const cur = selImg();
        if (cur) {
          const h = handles(cur), near = q => Math.hypot(q.x - p.sx, q.y - p.sy) < 24;
          if (near(h.rot)) { before(); st.drag = { kind: "rot", id: cur.id, r0: cur.r, a0: Math.atan2(p.y - cur.y, p.x - cur.x), undoOnCancel: true }; return; }
          if (h.corners.some(near)) { before(); st.drag = { kind: "scale", id: cur.id, s0: cur.s, d0: Math.hypot(p.x - cur.x, p.y - cur.y) || 1, undoOnCancel: true }; return; }
        }
        const im = hitImage(doc, p.x, p.y);
        st.sel = im ? im.id : null;
        if (im) { before(); st.drag = { kind: "img", id: im.id, x0: im.x, y0: im.y, px: p.x, py: p.y, undoOnCancel: true }; }
        else st.drag = { kind: "pan", cx: st.view.cx, cy: st.view.cy, sx: p.sx, sy: p.sy };
        ui(); paint(); return;
      }
      /* 用過觸控筆之後，手指只用來移動畫面，手掌碰到才不會亂畫 */
      if (st.penSeen && e.pointerType === "touch") { st.drag = { kind: "pan", cx: st.view.cx, cy: st.view.cy, sx: p.sx, sy: p.sy }; return; }
      st.stroke = { t: st.mode, c: st.color, z: st.z[st.mode], p: [] };
      addPoint(st.stroke.p, p.x, p.y); ui(); paint();
    }
    function move(e) {
      if (pts.size < 2) { const r = cv.getBoundingClientRect(); clearTimeout(curT); cursor({ x: e.clientX - r.left, y: e.clientY - r.top }); }
      if (!pts.has(e.pointerId)) return;
      e.preventDefault();
      const list = e.getCoalescedEvents && st.stroke ? e.getCoalescedEvents() : null, p = toPage(e); pts.set(e.pointerId, p);
      if (gest) { if (pts.size >= 2) moveGesture(); return; }
      if (st.stroke) { (list && list.length ? list.map(toPage) : [p]).forEach(q => addPoint(st.stroke.p, q.x, q.y)); paint(); return; }
      const d = st.drag; if (!d) return;
      const im = d.id && doc.imgs.find(i => i.id === d.id);
      if (d.kind === "pan") { const k = scale(); st.view.cx = d.cx - (p.sx - d.sx) / k; st.view.cy = d.cy - (p.sy - d.sy) / k; clampView(); }
      else if (!im) return;
      else if (d.kind === "img") { im.x = Math.min(doc.w, Math.max(0, d.x0 + p.x - d.px)); im.y = Math.min(doc.h, Math.max(0, d.y0 + p.y - d.py)); d.moved = true; }
      else if (d.kind === "scale") { im.s = clampScale(doc, im, d.s0 * Math.hypot(p.x - im.x, p.y - im.y) / d.d0); d.moved = true; }
      else if (d.kind === "rot") { im.r = snapAngle(d.r0 + Math.atan2(p.y - im.y, p.x - im.x) - d.a0); d.moved = true; }
      paint();
    }
    function up(e) {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      if (gest) { if (pts.size < 2) { const m = gest.marked; gest = null; pts.clear(); if (m) changed(); } return; }
      if (st.stroke) {
        const s = st.stroke; st.stroke = null;
        if (e.type === "pointercancel") { ui(); paint(); return; }
        before(); doc.strokes.push(s);
        const c = inkBase.getContext("2d"); c.setTransform(INK, 0, 0, INK, 0, 0); drawStroke(c, s);
        changed(); return;
      }
      const d = st.drag; st.drag = null;
      if (d && d.undoOnCancel) { if (d.moved) changed(); else { hist.undo(doc); hist.future.pop(); ui(); paint(); } }
    }
    cv.addEventListener("pointerdown", down); cv.addEventListener("pointermove", move);
    cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
    cv.addEventListener("pointerleave", () => cursor(null));
    cv.addEventListener("pointerup", e => { if (e.pointerType !== "mouse") cursor(null); });
    $("[data-sk-z]").addEventListener("input", e => { if (WIDTHS[st.mode]) { st.z[st.mode] = +e.target.value; ui(); cursorPeek(); } });
    $("[data-sk-color]").addEventListener("input", e => { st.custom = st.color = e.target.value; if (st.mode === "er" || st.mode === "move") st.mode = "pen"; ui(); paint(); });
    $("[data-sk-color]").addEventListener("click", e => { if (st.custom && st.color !== st.custom) { st.color = st.custom; if (st.mode === "er" || st.mode === "move") st.mode = "pen"; ui(); } });
    cv.addEventListener("wheel", e => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15); }, { passive: false });

    function zoom(f) { st.view.k = f === 0 ? 1 : st.view.k * f; if (f === 0) { st.view.cx = doc.w / 2; st.view.cy = doc.h / 2; } clampView(); paint(); ui(); }
    async function addFiles(files) {
      let added = 0;
      for (const f of files) {
        if (doc.imgs.length >= MAX_IMGS) { say(`一件作品最多 ${MAX_IMGS} 張照片。`); break; }
        say("正在加入照片…", true);
        try {
          const r = await importImage(f), key = "a" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
          before(); assets.set(key, r.blob); bitmaps.set(key, r.bitmap);
          const im = placeImage(doc, key, r.w, r.h); doc.imgs.push(im); st.sel = im.id; added++;
        } catch (e) { say(e.message || "這張照片沒有加入。"); }
      }
      if (added) { st.mode = "move"; say(`加了 ${added} 張照片。拖著移動，拉四個角改大小。`); changed(); }
    }
    function imgOp(v) {
      const im = selImg(); if (!im) return;
      before();
      if (v === "smaller") im.s = clampScale(doc, im, im.s / 1.2);
      if (v === "bigger") im.s = clampScale(doc, im, im.s * 1.2);
      if (v === "left") im.r = snapAngle(im.r - Math.PI / 2);
      if (v === "right") im.r = snapAngle(im.r + Math.PI / 2);
      if (v === "front") { doc.imgs = doc.imgs.filter(i => i !== im).concat([im]); }
      if (v === "del") { doc.imgs = doc.imgs.filter(i => i !== im); st.sel = null; }
      changed();
    }
    function undoRedo(redo) { if (redo ? hist.redo(doc) : hist.undo(doc)) { if (!selImg()) st.sel = null; rebuildInk(); changed(); } }
    el.addEventListener("click", e => {
      const b = e.target.closest("[data-sk]"); if (!b || b.disabled) return;
      const k = b.dataset.sk, v = b.dataset.v;
      if (k === "mode") { st.mode = v; if (v !== "move") st.sel = null; else if (!st.sel && doc.imgs.length) st.sel = doc.imgs[doc.imgs.length - 1].id; ui(); paint(); }
      else if (k === "color") { st.color = inks[+v].c; if (st.mode === "er" || st.mode === "move") st.mode = "pen"; ui(); paint(); }
      else if (k === "undo") undoRedo(false);
      else if (k === "redo") undoRedo(true);
      else if (k === "file") el.querySelector(`[data-sk-file="${v}"]`).click();
      else if (k === "zoom") zoom(v === "in" ? 1.4 : v === "out" ? 1 / 1.4 : 0);
      else if (k === "img") imgOp(v);
      else if (k === "clear") { before(); doc.imgs = []; doc.strokes = []; st.sel = null; rebuildInk(); say("全部清掉了。按「復原」可以拿回來。"); changed(); }
      else if (k === "done") api.close(true);
      else if (k === "cancel") api.close(false);
    });
    el.querySelectorAll("[data-sk-file]").forEach(inp => inp.addEventListener("change", () => { const fs = [...inp.files]; inp.value = ""; addFiles(fs); }));
    function key(e) {
      if (e.key === "Escape") { e.preventDefault(); api.close(true); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); undoRedo(e.shiftKey); return; }
      if (e.key === "Tab") { // 焦點留在畫板裡
        const f = [...el.querySelectorAll("button:not(:disabled)")].filter(b => b.offsetParent), i = f.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
      }
    }
    document.addEventListener("keydown", key, true);
    const ro = root.ResizeObserver ? new ResizeObserver(resize) : null;
    if (ro) ro.observe(stage); else root.addEventListener("resize", resize);

    const api = {
      el, doc, assets,
      close(keep) {
        if (current !== api) return;
        current = null; clearTimeout(saveT); cancelAnimationFrame(raf);
        document.removeEventListener("keydown", key, true); if (ro) ro.disconnect(); else root.removeEventListener("resize", resize);
        el.remove(); document.documentElement.classList.remove("sk-lock");
        if (prevFocus && prevFocus.focus && document.contains(prevFocus)) prevFocus.focus();
        if (keep) { if (o.draftKey) drafts.save(o.draftKey, doc, assets).catch(() => {}); if (o.onDone) o.onDone(cloneDoc(doc), new Map(assets), bitmaps); }
        else { if (o.draftKey && st.changed) drafts.save(o.draftKey, original.doc, original.assets).catch(() => {}); if (o.onCancel) o.onCancel(); }
      }
    };
    current = api;
    ui(); resize(); $('[data-sk="done"]').focus();
    loadBitmaps(doc, assets).then(m => { m.forEach((v, k) => bitmaps.set(k, v)); rebuildInk(); paint(); });
    rebuildInk();
    return api;
  }

  const SK = { PAGE, SIZES, MAX_IMGS, WIDTHS, fit, outSize, draftKey, newDoc, isEmpty, cloneDoc, History, addPoint, toLocal, hitImage, placeImage, clampScale, snapAngle,
    drawStroke, renderDoc, exportSet, importImage, loadBitmaps, toBlob, drafts, open, get current() { return current; } };
  if (typeof module !== "undefined" && module.exports) module.exports = SK;
  root.SK = SK;
})(typeof window !== "undefined" ? window : globalThis);
