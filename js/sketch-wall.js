/* 課堂手寫畫板｜老師手機的作品牆、投影畫面（M1 獨立預覽）。
   資料全部跟 store 拿（js/sketch-demo.js 的模擬儲存）；這裡只管畫面。
   省流量的做法：作品牆只載縮圖，點開才載預覽，按「看清晰版」或投影單張才載清晰版；
   別人交件時只補新的那一張，已經載好的圖不重設。 */
(function (root) {
  "use strict";

  /* 預覽頁會先載 js/common.js 的 esc；沒有的話用這個備援 */
  const E = typeof esc === "function" ? esc : s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const rulesOf = () => (typeof SKDEMO !== "undefined" ? SKDEMO.rules : root.SKDEMO.rules);
  const kb = n => { const k = (n || 0) / 1024; return (k > 0 && k < 10 ? k.toFixed(1) : String(Math.round(k))) + " KB"; };
  const seatOf = id => +((/^s(\d+)v/.exec(String(id)) || [])[1] || 0);
  const clock = ms => { const d = new Date(ms); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };

  /* 內容沒變就不動，避免圖片閃爍；有變的話，盡量把鍵盤焦點放回同一顆按鈕 */
  function put(el, html) {
    if (!el || el.__html === html) return false;
    const act = el.ownerDocument.activeElement;
    let key = "";
    if (act && act !== el && el.contains(act) && act.dataset && act.dataset.op) key = `[data-op="${act.dataset.op}"]` + (act.dataset.id ? `[data-id="${act.dataset.id}"]` : "");
    el.innerHTML = html; el.__html = html;
    if (key) { const again = el.querySelector(key); if (again) again.focus({ preventScroll: true }); }
    return true;
  }
  /* 畫面有很多次變動時，合併成一次重畫 */
  function batch(fn) {
    let t = 0;
    return () => { if (t) return; t = setTimeout(() => { t = 0; fn(); }, 16); };
  }
  /* 圖片載好、載不出來的提示（load 事件不會往上傳，所以用攔截的方式聽） */
  function watchImages(rootEl) {
    const mark = (e, ok) => {
      const img = e.target;
      if (!img || img.tagName !== "IMG") return;
      const frame = img.closest(".skw-frame");
      if (!frame) return;
      frame.classList.toggle("is-in", ok); frame.classList.toggle("is-bad", !ok);
      const wait = frame.querySelector(".skw-wait");
      if (wait && !ok) wait.textContent = "圖片載不出來，關掉再點一次試試";
    };
    rootEl.addEventListener("load", e => mark(e, true), true);
    rootEl.addEventListener("error", e => mark(e, false), true);
  }
  /* 一張圖的框：lazyKey 有給＝先不載，捲到看得見才載；src 和 lazyKey 都沒有＝這一份沒有圖 */
  function frame(cls, src, alt, w, h, lazyKey) {
    const img = lazyKey ? `<img data-skw-img="${E(lazyKey)}" alt="${E(alt)}" loading="lazy"` : src ? `<img src="${E(src)}" alt="${E(alt)}"` : "";
    return `<span class="skw-frame ${cls}">${img ? img + (w && h ? ` width="${+w}" height="${+h}"` : "") + ' decoding="async">' : ""}<span class="skw-wait"${img ? ' aria-hidden="true"' : ""}>${img ? "載入中…" : "這一份沒有圖"}</span></span>`;
  }

  /* ════════ 老師手機：作品牆 ════════ */
  function mountTeacher(rootEl, store) {
    const R = rulesOf(), doc = rootEl.ownerDocument;
    const ui = { sel: false, picked: [], view: null, compare: null, confirm: null, missOpen: false, armReset: 0, back: "" };
    rootEl.innerHTML = `<div class="skw skw-teacher">
      <div class="skw-main" data-part="main">
        <header class="skw-head" data-part="head"></header>
        <section class="skw-status" data-part="status" aria-live="polite"></section>
        <section class="skw-sec" data-part="ctrl" aria-label="收件與匿名"></section>
        <section class="skw-sec" data-part="pub" aria-label="投影"></section>
        <section class="skw-sec" data-part="miss" aria-label="還沒交的人"></section>
        <section class="skw-wall" aria-label="作品牆">
          <div class="skw-bar" data-part="bar"></div>
          <div data-part="empty"></div>
          <ul class="skw-grid" data-part="grid"></ul>
        </section>
        <section class="skw-sec skw-demo" data-part="demo" aria-label="示範用"></section>
        <footer class="skw-net" data-part="net"></footer>
      </div>
      <div data-part="over"></div>
      <div class="toast" data-part="toast" role="status" hidden></div>
    </div>`;
    const part = {};
    rootEl.querySelectorAll("[data-part]").forEach(n => { part[n.dataset.part] = n; });
    watchImages(rootEl);

    /* 縮圖看得到才載：沒捲到的不佔流量 */
    const loadImg = img => {
      if (img.getAttribute("src")) return;
      const [id, size] = img.dataset.skwImg.split("|"), u = store.url(id, size);
      if (u) img.src = u;
      else { const f = img.closest(".skw-frame"), w = f && f.querySelector(".skw-wait"); if (w) w.textContent = "這一份沒有圖"; }
    };
    const View = doc.defaultView || root;
    const io = View.IntersectionObserver ? new View.IntersectionObserver(list => {
      list.forEach(en => { if (en.isIntersecting) { io.unobserve(en.target); loadImg(en.target); } });
    }, { rootMargin: "240px 0px" }) : null;
    const lazy = scope => scope.querySelectorAll("img[data-skw-img]:not([src])").forEach(img => { if (img.__seen) return; img.__seen = true; io ? io.observe(img) : loadImg(img); });

    let toastTimer = 0;
    function toast(msg) {
      part.toast.textContent = msg; part.toast.hidden = false;
      clearTimeout(toastTimer); toastTimer = setTimeout(() => { part.toast.hidden = true; }, 2800);
    }
    const B = (op, text, cls, extra) => `<button type="button" class="btn ${cls || ""}" data-act="skw" data-op="${op}"${extra || ""}>${text}</button>`;
    const nameOf = (st, w) => R.label(w, R.seatInfo(st, w.seat), false);
    const names = (st, list) => list.map(w => nameOf(st, w)).join("、");

    function draw() {
      if (!rootEl.isConnected) return destroy();
      const st = store.state(), works = st.works, miss = R.missing(st), absent = R.absent(st), need = R.expected(st), shown = R.screenWorks(st);
      const ids = new Set(works.map(w => w.id));
      ui.picked = ui.picked.filter(id => ids.has(id));

      put(part.head, `<p class="skw-kicker">手寫作品</p><h1>${E(st.activity.title)}</h1><p class="skw-prompt">${E(st.activity.prompt)}</p>`);

      put(part.status, `<div class="skw-count"><b>${works.length}</b><span>/ ${need} 人已交</span>
          <span class="chip ${st.open ? "ok" : "bad"}">${st.open ? "收件中" : "已結束收件"}</span></div>
        <div class="skw-meter" role="img" aria-label="已交 ${works.length} 人，應交 ${need} 人"><i style="width:${need ? Math.min(100, works.length / need * 100) : 0}%"></i></div>`);

      put(part.ctrl, `<div class="skw-row"><div><b>收件</b><div class="skw-note">${st.open ? "學生現在可以交，也可以重交。" : "已經結束。學生再按送出會看到「老師已經結束收件」，不會交進來。"}</div></div>
          ${st.open ? B("close", "結束收件", "stop") : B("open", "重新開放收件", "go")}</div>
        ${!st.open && st.late.length ? `<div class="banner wait">結束後還有 ${st.late.length} 人想交（${E(st.late.slice().sort((a, b) => a - b).map(s => s + " 號").join("、"))}），都沒有收進來。要收的話請重新開放收件。</div>` : ""}
        <div class="skw-row"><div><b id="skw-anon-l">匿名展示</b><div class="skw-note">投影上不顯示姓名和座號；這支手機還是看得到是誰的。</div></div>
          <button type="button" class="skw-switch" role="switch" aria-checked="${st.anon}" aria-labelledby="skw-anon-l" data-act="skw" data-op="anon"><span>${st.anon ? "開" : "關"}</span></button></div>
        ${st.anon ? `<div class="banner wait">提醒：圖裡手寫的姓名還是看得到，公布前先看一眼。</div>` : ""}`);

      /* 投影：兩種投放方式。投影上有東西時不能換方式（要先撤下），投影才不會卡在中間 */
      const onAir = st.wall || shown.length > 0, zoomed = R.screenZoom(st), wallMode = st.mode === "wall";
      const pill = (m, text) => `<button type="button" data-act="skw" data-op="mode" data-id="${m}" aria-pressed="${st.mode === m}"${onAir && st.mode !== m ? " disabled" : ""}>${text}</button>`;
      let pub = `<h2 id="skw-pub-h">投影</h2><div class="pillset skw-modes" role="group" aria-label="投放方式">${pill("pick", "挑幾張")}${pill("wall", "全班作品牆")}</div>
        <p class="skw-note">${wallMode ? "一次把已交的全部放上投影。公布之後才交、或重交的會自動補上，不用再按一次（「挑幾張」則是固定在你公布當下那一版）。" : "選 1～4 張公布。投影固定顯示你公布當下那一版，學生重交也不會換（「全班作品牆」則會自動補上新交的）。"}${onAir ? "　投影中不能換方式，要先撤下。" : ""}</p>`;
      if (st.wall) {
        pub += `<div class="skw-row skw-onair"><div><b>投影正在顯示全班作品牆</b><div class="skw-note">${works.length} 張${st.anon ? "（投影上是匿名的）" : ""}・新交的會自動補上</div></div>${B("unpub", "撤下", "stop")}</div>
          ${zoomed ? `<div class="skw-row skw-zoomed"><div><b>投影正在放大 ${E(nameOf(st, zoomed))}</b>${st.anon ? `<div class="skw-note">投影上寫的是「${E(R.wallLabel(zoomed, null, true))}」</div>` : ""}</div>${B("unzoom", "回到整面牆", "")}</div>`
            : `<p class="skw-note">要在投影上放大某一張：在下面的作品牆點開那一張，再按「在投影上放大這一張」。也可以直接在投影那台電腦上點。</p>`}`;
      } else if (wallMode) {
        pub += `<div class="skw-row"><div><b>投影還沒公布</b><div class="skw-note">全班現在只看得到「已收到幾份」，看不到任何作品。</div></div></div>
          ${B("askwall", `公布全班作品牆（${works.length} 張）`, "primary block", works.length ? "" : " disabled")}${works.length ? "" : `<p class="skw-note">還沒有人交，沒有作品可以公布。</p>`}`;
      } else if (shown.length) {
        pub += `<div class="skw-row skw-onair"><div><b>投影正在顯示 ${shown.length} 張</b><div class="skw-note">${E(names(st, shown))}${st.anon ? "（投影上是匿名的）" : ""}</div>
            ${shown.some(w => !ids.has(w.id)) ? `<div class="skw-note">有人公布後又重交了；投影上還是你公布的那一版。</div>` : ""}</div>${B("unpub", "撤下", "stop")}</div>`;
      } else {
        pub += `<div class="skw-row"><div><b>投影還沒公布</b><div class="skw-note">全班現在只看得到「已收到幾份」，看不到任何作品。要公布：在作品牆按「選取」，挑 1～4 張。</div></div></div>`;
      }
      put(part.pub, pub);

      put(part.miss, `${miss.length
          ? `<button type="button" class="skw-fold" aria-expanded="${ui.missOpen}" data-act="skw" data-op="miss"><b>還沒交 ${miss.length} 人</b><span>${ui.missOpen ? "收起來" : "看名單"}</span></button>
             ${ui.missOpen ? `<ul class="skw-seats">${miss.map(s => `<li class="wait"><b>${s.seat}</b> ${E(s.name)}</li>`).join("")}</ul>` : ""}`
          : `<p class="skw-allin"><b>${works.length ? "全部交齊了" : "還沒有應交的人"}</b></p>`}
        ${absent.length ? `<div class="skw-absent"><span>缺席 ${absent.length} 人（不算在應交人數裡）</span><ul class="skw-seats">${absent.map(s => `<li class="off"><b>${s.seat}</b> ${E(s.name)}</li>`).join("")}</ul></div>` : ""}`);

      const n = ui.picked.length;
      put(part.bar, ui.sel
        ? `<div class="skw-bar-top"><b aria-live="polite">已選 ${n} 張</b><span class="skw-note">${wallMode ? "比較要 2～4 張" : "比較要 2～4 張，公布 1～4 張"}</span></div>
           <div class="skw-bar-acts">${B("cmp", "並排比較", "", R.canCompare(ui.picked) ? "" : " disabled")}${wallMode ? "" : B("pub", "公布到投影", "primary", n >= 1 && n <= 4 ? "" : " disabled")}${B("cancel", "取消", "ghost")}</div>`
        : `<div class="skw-bar-top"><h2>作品牆<span class="skw-note">　${works.length} 張・點一張可以放大</span></h2>${works.length ? B("sel", "選取", "") : ""}</div>`);

      put(part.empty, works.length ? "" : `<div class="skw-empty"><b>還沒有人交</b><p>${st.open ? "學生按「送出」後，作品會一張一張出現在這裡。" : "已經結束收件，而且沒有收到任何作品。"}</p></div>`);

      /* 作品牆：照交件順序排，只增減有變的那幾張，已經載好的縮圖不動 */
      const grid = part.grid, have = new Map();
      Array.from(grid.children).forEach(li => { if (ids.has(li.dataset.id)) have.set(li.dataset.id, li); else li.remove(); });
      works.forEach((w, i) => {
        let li = have.get(w.id);
        if (!li) {
          const box = SKDEMO.fit(w.w, w.h, SKDEMO.SIZES.thumb);
          li = doc.createElement("li"); li.dataset.id = w.id;
          li.innerHTML = `<button type="button" class="skw-tile" data-act="skw" data-op="tile" data-id="${E(w.id)}">${frame("skw-thumb", "", "", box.w, box.h, w.id + "|thumb")}<span class="skw-cap"></span></button>`;
        }
        if (grid.children[i] !== li) grid.insertBefore(li, grid.children[i] || null);
        const btn = li.firstElementChild, img = li.querySelector("img"), on = ui.picked.indexOf(w.id), k = st.wall ? -1 : shown.findIndex(x => x.seat === w.seat);
        const alt = st.anon ? R.label(w, null, true) : nameOf(st, w) + "的作品";
        if (img.alt !== alt) img.alt = alt;
        btn.classList.toggle("is-picked", on >= 0);
        if (ui.sel) btn.setAttribute("aria-pressed", String(on >= 0)); else btn.removeAttribute("aria-pressed");
        put(li.querySelector(".skw-cap"), `<span class="skw-who"><b>${w.seat} 號</b> ${E((R.seatInfo(st, w.seat) || {}).name || "")}</span>
          ${w.ver > 1 ? `<span class="chip">第 ${w.ver} 版</span>` : ""}${k >= 0 ? `<span class="chip dark">投影中${st.anon ? "・" + E(R.label(w, null, true, k)) : ""}</span>` : ""}${zoomed && zoomed.seat === w.seat ? `<span class="chip dark">投影放大中</span>` : ""}
          ${ui.sel ? `<span class="skw-tick" aria-hidden="true">${on >= 0 ? on + 1 : ""}</span>` : ""}`);
      });
      lazy(grid);

      const fresh = Date.now() < ui.armReset;
      put(part.demo, `<h2>示範用</h2><p class="skw-note">這一頁是預覽，學生和作品都是虛構的，重新整理就清空。</p>
        <div class="skw-bar-acts">${st.simulating ? B("simstop", "停止模擬", "") : B("sim", "模擬全班交件", "", st.open && miss.length ? "" : " disabled")}${B("wipe", fresh ? "再按一次確定清空" : "清空示範資料", fresh ? "stop" : "ghost")}</div>
        ${st.simulating ? `<p class="skw-note" role="status">虛構的學生正在一張一張交…</p>` : !st.open ? `<p class="skw-note">已經結束收件，要先重新開放才能模擬。</p>` : !miss.length ? `<p class="skw-note">大家都交了。</p>` : ""}`);

      const row = (k, name) => `<li>${name} <b class="mono">${st.net[k].n}</b> 次・<span class="mono">${kb(st.net[k].bytes)}</span></li>`;
      put(part.net, `<div class="skw-net-top"><b>流量</b>${B("netreset", "重新計算", "ghost sm")}</div>
        <ul>${row("thumb", "縮圖")}${row("mid", "預覽")}${row("full", "清晰版")}</ul>
        <p class="skw-note">作品牆只載縮圖；點開才載預覽，按「看清晰版」或投影單張才載清晰版。同一張載過就不會再算。</p>`);

      drawOver(st, works);
    }

    /* 放大、並排、公布前確認，都蓋在作品牆上面 */
    function drawOver(st, works) {
      const kind = ui.confirm ? "confirm" : ui.view ? "view" : ui.compare ? "cmp" : "";
      const over = part.over;
      if (over.__kind !== kind) {
        over.__kind = kind; over.__html = null;
        over.innerHTML = !kind ? "" : `<div class="skw-over skw-is-${kind}" role="${kind === "confirm" ? "alertdialog" : "dialog"}" aria-modal="true" aria-labelledby="skw-ot" tabindex="-1">
          <div class="skw-over-top" data-vp="top"></div><div data-vp="stage"></div><div data-vp="info"></div><div class="skw-over-acts" data-vp="acts"></div><div data-vp="more"></div></div>`;
        part.main.inert = !!kind;
        if (kind) part.main.setAttribute("aria-hidden", "true"); else part.main.removeAttribute("aria-hidden");
        if (kind) setTimeout(() => { const first = over.querySelector(kind === "confirm" ? '[data-op="no"]' : '[data-op="back"]') || over.firstElementChild; if (first) first.focus(); }, 0);
        else if (ui.back) { const b = part.grid.querySelector(`button[data-id="${ui.back}"]`) || part.bar.querySelector("button"); if (b) b.focus(); ui.back = ""; }
      }
      if (!kind) return;
      const vp = {};
      over.querySelectorAll("[data-vp]").forEach(n => { vp[n.dataset.vp] = n; });
      const byId = id => works.find(w => w.id === id) || st.publishedWorks.find(w => w.id === id);

      if (kind === "confirm" && ui.confirm === "wall") {
        put(vp.top, `<h2 id="skw-ot">要公布全班作品牆嗎？</h2>`);
        put(vp.stage, "");
        put(vp.info, `<p>全班都會在投影上看到已交的 <b>${works.length} 張</b>。</p>
          <p class="skw-note">之後才交、或重交的會自動補上牆，你不會先看過。不放心的話，先結束收件再公布。</p>
          <div class="banner ${st.anon ? "wait" : "info"}">${st.anon ? "匿名展示開著：投影不顯示姓名和座號。圖裡手寫的姓名還是看得到，公布前先看一眼。" : "現在會顯示姓名和座號。不想顯示的話，先按「先不要」，回去打開「匿名展示」。"}</div>`);
        put(vp.acts, B("yes", "確定公布", "primary block") + B("no", "先不要", "block"));
        put(vp.more, "");
        return;
      }
      if (kind === "confirm") {
        const list = ui.confirm.map(byId).filter(Boolean);
        put(vp.top, `<h2 id="skw-ot">要公布到投影嗎？</h2>`);
        put(vp.stage, `<div class="skw-mini n-${list.length}">${list.map(w => frame("skw-thumb", store.url(w.id, "thumb"), st.anon ? R.label(w, null, true) : nameOf(st, w) + "的作品")).join("")}</div>`);
        put(vp.info, `<p>全班都會看到這 ${list.length} 張：<b>${E(names(st, list))}</b></p>
          ${st.published.length ? `<p class="skw-note">會換掉投影上原本的 ${st.published.length} 張。</p>` : ""}
          <div class="banner ${st.anon ? "wait" : "info"}">${st.anon ? "匿名展示開著：投影不顯示姓名和座號。圖裡手寫的姓名還是看得到，公布前先看一眼。" : "現在會顯示姓名和座號。不想顯示的話，先按「先不要」，回去打開「匿名展示」。"}</div>`);
        put(vp.acts, B("yes", "確定公布", "primary block") + B("no", "先不要", "block"));
        put(vp.more, "");
        return;
      }

      if (kind === "cmp") {
        const list = ui.compare.map(byId).filter(Boolean);
        if (list.length < 2) { ui.compare = null; return drawOver(st, works); }
        put(vp.top, `${B("back", "‹ 回作品牆", "ghost")}<h2 id="skw-ot">並排比較 ${list.length} 張</h2>`);
        put(vp.stage, `<div class="skw-cmp n-${list.length}">${list.map(w => `<figure>${frame("skw-cmp-img", store.url(w.id, "mid"), st.anon ? R.label(w, null, true) : nameOf(st, w) + "的作品")}<figcaption><b>${w.seat} 號</b> ${E((R.seatInfo(st, w.seat) || {}).name || "")}${w.text ? `<span class="skw-note">「${E(w.text)}」</span>` : ""}</figcaption></figure>`).join("")}</div>`);
        put(vp.info, "");
        put(vp.acts, st.mode === "wall" ? "" : B("pubcmp", `把這 ${list.length} 張公布到投影`, "primary block"));
        put(vp.more, "");
        return;
      }

      /* 單張放大 */
      const seat = seatOf(ui.view.id), hist = store.history(seat), w = hist.find(x => x.id === ui.view.id);
      if (!w) { ui.view = null; return drawOver(st, works); }
      const at = works.findIndex(x => x.seat === seat), newest = hist[hist.length - 1], size = ui.view.hd ? "full" : "mid";
      put(vp.top, `${B("back", "‹ 回作品牆", "ghost")}<h2 id="skw-ot">${E(nameOf(st, w))}</h2><span class="skw-note">${at + 1} / ${works.length}</span>`);
      put(vp.stage, `<div class="skw-stage-wrap ${ui.view.hd ? "is-hd" : ""}">${frame("skw-stage", store.url(w.id, size), st.anon ? R.label(w, null, true) : nameOf(st, w) + "的作品", ui.view.hd ? w.w : 0, ui.view.hd ? w.h : 0)}</div>
        ${ui.view.hd ? `<p class="skw-note">這是清晰版（${kb(w.bytes.full)}），可以用手指拖著看細節。</p>` : ""}`);
      put(vp.info, `<p class="skw-meta">第 ${w.ver} 版・${clock(w.at)} 交${w.id !== newest.id ? `　<span class="chip warn">舊版，最新是第 ${newest.ver} 版</span>` : ""}</p>
        ${w.text ? `<p class="skw-text">「${E(w.text)}」</p>` : ""}`);
      put(vp.acts, `<div class="skw-two">${B("prev", "‹ 上一張", "", at > 0 ? "" : " disabled")}${B("next", "下一張 ›", "", at >= 0 && at < works.length - 1 ? "" : " disabled")}</div>
        <div class="skw-two">${B("hd", ui.view.hd ? "看一般大小" : "看清晰版", "", ` aria-pressed="${!!ui.view.hd}"`)}${B("dl", "下載清晰版", "")}</div>
        ${w.id !== newest.id ? "" : st.wall
          ? (st.zoom === w.id ? `<div class="banner ok">投影正在放大這一張。</div>${B("unzoom", "投影回到整面牆", "block")}` : B("zoom", "在投影上放大這一張", "primary block", ` data-id="${E(w.id)}"`))
          : st.mode === "wall" ? `<p class="skw-note">公布全班作品牆之後，這裡可以讓投影放大這一張。</p>` : B("pub1", "只公布這一張到投影", "primary block")}`);
      put(vp.more, hist.length > 1 ? `<h3>這位學生交過 ${hist.length} 版</h3><div class="pillset">${hist.map(x => `<button type="button" data-act="skw" data-op="ver" data-id="${E(x.id)}" aria-pressed="${x.id === w.id}">第 ${x.ver} 版・${clock(x.at)}</button>`).join("")}</div>` : "");
    }

    function closeOver() {
      if (ui.confirm) { ui.confirm = null; return; }
      if (ui.view) { ui.back = (store.state().works.find(w => w.seat === seatOf(ui.view.id)) || {}).id || ""; ui.view = null; return; }
      ui.compare = null;
    }
    function step(d) {
      const works = store.state().works, at = works.findIndex(w => w.seat === seatOf(ui.view.id)), to = works[at + d];
      if (to) ui.view = { id: to.id, hd: false };
    }
    function download(id) {
      const w = store.history(seatOf(id)).find(x => x.id === id), u = store.url(id, "full");
      if (!w || !u) return toast("這一份沒有清晰版可以下載。");
      const a = doc.createElement("a");
      a.href = u; a.download = `手寫作品-${String(w.seat).padStart(2, "0")}號-第${w.ver}版.${w.ext || "webp"}`;
      doc.body.appendChild(a); a.click(); a.remove();
      toast("已經開始下載清晰版。");
    }

    const ops = {
      close() { store.setOpen(false); toast("已結束收件。"); },
      open() { store.setOpen(true); toast("重新開放收件了。"); },
      anon() { store.setAnon(!store.state().anon); },
      miss() { ui.missOpen = !ui.missOpen; },
      sel() { ui.sel = true; ui.picked = []; },
      cancel() { ui.sel = false; ui.picked = []; },
      tile(id) {
        if (!ui.sel) { ui.view = { id, hd: false }; return; }
        const i = ui.picked.indexOf(id);
        if (i >= 0) ui.picked.splice(i, 1);
        else if (ui.picked.length >= 4) toast("最多選 4 張。先點掉一張再選。");
        else ui.picked.push(id);
      },
      cmp() { if (R.canCompare(ui.picked)) ui.compare = ui.picked.slice(); },
      pub() { ui.confirm = ui.picked.slice(); },
      pubcmp() { ui.confirm = ui.compare.slice(); },
      pub1() { ui.confirm = [ui.view.id]; },
      mode(m) { if (m === store.state().mode) return; store.setMode(m); ui.sel = false; ui.picked = []; },
      askwall() { ui.confirm = "wall"; },
      zoom(id) { store.zoom(id); toast("投影放大這一張了。"); },
      unzoom() { store.zoom(null); },
      yes() {
        if (ui.confirm === "wall") { store.publishWall(); ui.confirm = null; toast("全班作品牆已經公布到投影。"); return; }
        const n = ui.confirm.length;
        store.publish(ui.confirm);
        ui.confirm = null; ui.view = null; ui.compare = null; ui.sel = false; ui.picked = [];
        toast(`已公布 ${n} 張到投影。`);
      },
      no() { ui.confirm = null; },
      unpub() { store.unpublish(); toast("已從投影撤下。"); },
      back() { closeOver(); },
      prev() { step(-1); },
      next() { step(1); },
      hd() { ui.view.hd = !ui.view.hd; },
      dl() { download(ui.view.id); },
      ver(id) { ui.view = { id, hd: false }; },
      sim() { store.simulate(null, 650).catch(e => toast(e.message)); },
      simstop() { store.stopSimulate(); },
      wipe() {
        if (Date.now() < ui.armReset) { ui.armReset = 0; ui.sel = false; ui.picked = []; store.reset(); toast("示範資料清空了。"); }
        else { ui.armReset = Date.now() + 4000; setTimeout(redraw, 4100); }
      },
      netreset() { store.resetNet(); }
    };
    const redraw = batch(draw);
    function onClick(e) {
      const t = e.target.closest('[data-act="skw"]');
      if (!t || !rootEl.contains(t) || t.disabled) return;
      const fn = ops[t.dataset.op];
      if (!fn) return;
      try { fn(t.dataset.id); } catch (err) { toast(err && err.message ? err.message : "沒有成功，請再試一次。"); }
      draw();
    }
    function onKey(e) {
      if (!ui.confirm && !ui.view && !ui.compare) return;
      if (e.key === "Escape") { e.preventDefault(); closeOver(); draw(); }
      else if (ui.view && !ui.confirm && (e.key === "ArrowLeft" || e.key === "ArrowRight")) { step(e.key === "ArrowLeft" ? -1 : 1); draw(); }
    }
    rootEl.addEventListener("click", onClick);
    rootEl.addEventListener("keydown", onKey);
    const off = store.subscribe(redraw);
    function destroy() { off(); if (io) io.disconnect(); rootEl.removeEventListener("click", onClick); rootEl.removeEventListener("keydown", onKey); }
    draw();
    return { destroy, redraw: draw };
  }

  /* ════════ 投影 ════════ */
  function mountScreen(rootEl, store) {
    const R = rulesOf();
    rootEl.innerHTML = `<div class="sc skw-sc"><div class="sc-top" data-part="top"></div><div class="sc-sub" data-part="sub"></div><div class="sc-body" data-part="body"></div><div class="sc-foot" data-part="foot"></div></div>`;
    const part = {};
    rootEl.querySelectorAll("[data-part]").forEach(n => { part[n.dataset.part] = n; });
    watchImages(rootEl);

    const doc = rootEl.ownerDocument, view = doc.defaultView || root;
    let kind = "", mine = "", lastSeat = 0;

    /* 整面牆：幾張都要一頁放得下、每張盡量大。試每一種欄數，挑圖最大的那種 */
    function layout(ul, n) {
      const box = ul.getBoundingClientRect(), W = box.width || 1200, H = box.height || 520, gap = Math.max(4, W * .008);
      let best = { c: 1, r: Math.max(1, n), iw: 0, fs: 12 };
      for (let c = 1; c <= Math.max(1, n); c++) {
        const r = Math.ceil(n / c), cw = (W - gap * (c - 1)) / c, fs = Math.max(11, Math.min(cw * .1, H * .05)), ch = (H - gap * (r - 1)) / r - fs * 1.6;
        if (ch <= 0) continue;
        const iw = Math.min(cw, ch * 4 / 3);
        if (iw > best.iw) best = { c, r, iw, fs };
      }
      ul.style.gridTemplateColumns = `repeat(${best.c}, minmax(0, 1fr))`;
      ul.style.gridTemplateRows = `repeat(${best.r}, minmax(0, 1fr))`;
      ul.style.gap = gap + "px"; ul.style.fontSize = best.fs + "px";
    }

    /* 全班作品牆：每個座號一格、位置固定；只補新的、只換重交的那一張，其他已經載好的圖不動 */
    function drawWall(st, shown) {
      if (kind !== "wall") {
        kind = "wall"; part.body.__html = null;
        part.body.innerHTML = `<div class="skw-sc-wallbox"><ul class="skw-sc-wall" aria-label="全班作品牆"></ul><div class="skw-sc-zoom" hidden></div></div>`;
      }
      const ul = part.body.querySelector(".skw-sc-wall"), zoomEl = part.body.querySelector(".skw-sc-zoom"), have = new Map();
      const seats = new Set(shown.map(w => String(w.seat)));
      Array.from(ul.children).forEach(li => { if (seats.has(li.dataset.seat)) have.set(li.dataset.seat, li); else li.remove(); });
      shown.forEach((w, i) => {
        const label = R.wallLabel(w, R.seatInfo(st, w.seat), st.anon), alt = st.anon ? label : label + "的作品";
        let li = have.get(String(w.seat));
        if (!li) {
          li = doc.createElement("li"); li.dataset.seat = w.seat;
          li.innerHTML = `<button type="button" class="skw-sc-tile" data-act="skw" data-op="zoom" data-id="">${frame("skw-sc-thumb", "", "", 0, 0, "x")}<span class="skw-sc-tag"></span></button>`;
        }
        if (ul.children[i] !== li) ul.insertBefore(li, ul.children[i] || null);
        const btn = li.firstElementChild, img = li.querySelector("img");
        if (btn.dataset.id !== w.id) {   // 新的一格，或這個座號重交了：只有這時候才換圖（牆上只用縮圖）
          btn.dataset.id = w.id; img.removeAttribute("loading");
          li.querySelector(".skw-frame").classList.remove("is-in", "is-bad");
          img.src = store.url(w.id, "thumb");
        }
        if (img.alt !== alt) img.alt = alt;
        put(li.querySelector(".skw-sc-tag"), E(label));
      });
      if (ul.__n !== shown.length || ul.__size !== view.innerWidth + "x" + view.innerHeight) { ul.__n = shown.length; ul.__size = view.innerWidth + "x" + view.innerHeight; layout(ul, shown.length); }

      /* 放大：蓋在牆上面，牆留著不重載；放大的那一張才載清晰版 */
      const z = R.screenZoom(st);
      zoomEl.hidden = !z; ul.inert = !!z;
      if (z) {
        const label = R.wallLabel(z, R.seatInfo(st, z.seat), st.anon);
        lastSeat = z.seat;
        put(zoomEl, `<button type="button" class="skw-sc-zoomimg" data-act="skw" data-op="unzoom" aria-label="${E(label)}，點一下回到整面牆">${frame("skw-sc-img", store.url(z.id, "full"), "")}</button>
          <div class="skw-sc-zoombar"><span class="skw-sc-zlabel">${E(label)}</span><button type="button" class="btn" data-act="skw" data-op="unzoom">回到整面牆</button></div>`);
        if (mine === "zoom") { const b = zoomEl.querySelector(".skw-sc-zoombar button"); if (b) b.focus(); }
      } else {
        put(zoomEl, "");
        if (mine === "unzoom" && lastSeat) { const b = ul.querySelector(`li[data-seat="${lastSeat}"] button`); if (b) b.focus(); }
      }
      mine = "";
    }

    function draw() {
      if (!rootEl.isConnected) return destroy();
      const st = store.state(), got = st.works.length, need = R.expected(st), shown = R.screenWorks(st);
      put(part.top, `<h1>${E(st.activity.title)}</h1><span class="sc-state ${st.open ? "live" : ""}">${st.open ? "收件中" : "已結束收件"}</span><span class="skw-sc-n" aria-live="polite">已收到 ${got} / ${need} 份</span>`);
      put(part.sub, E(st.activity.prompt));
      if (st.wall && shown.length) drawWall(st, shown);
      else if (!shown.length) {
        kind = "wait";
        /* 公布前：只有進度，任何作品都不顯示 */
        put(part.body, `<div class="skw-sc-wait">
          <div class="skw-sc-big"><b>${got}</b><span>/ ${need} 份</span></div>
          <div class="skw-sc-meter" role="img" aria-label="已收到 ${got} 份，應交 ${need} 份"><i style="width:${need ? Math.min(100, got / need * 100) : 0}%"></i></div>
          <div class="sc-hint">${got ? (st.open ? "收到了，等老師公布。還沒交的同學可以繼續畫。" : "已經結束收件，等老師公布。") : st.open ? "還沒有人交。畫好按「送出」，這裡會顯示收到幾份。" : "已經結束收件，沒有收到作品。"}</div>
        </div>`);
      } else {
        kind = "show";
        /* 挑幾張：1 張用清晰版放大，2～4 張並排用預覽；匿名時不出現姓名、座號（alt 也一樣） */
        const size = shown.length === 1 ? "full" : "mid";
        put(part.body, `<div class="skw-sc-show n-${shown.length}">${shown.map((w, i) => {
          const label = R.label(w, R.seatInfo(st, w.seat), st.anon, i);
          return `<figure class="skw-sc-fig">${frame("skw-sc-img", store.url(w.id, size), st.anon ? label : label + "的作品")}<figcaption>${E(label)}</figcaption></figure>`;
        }).join("")}</div>`);
      }
      put(part.foot, `<span>課堂手寫畫板</span><span>${st.wall && shown.length ? (R.screenZoom(st) ? "點圖或按 Esc 回到整面牆" : "全班作品牆・點一張可以放大") + (st.anon ? "・匿名展示" : "") : shown.length ? (st.anon ? "匿名展示" : "老師公布的作品") : "等老師公布"}</span>`);
    }
    function onClick(e) {
      const t = e.target.closest('[data-act="skw"]');
      if (!t || !rootEl.contains(t)) return;
      mine = t.dataset.op;
      try { store.zoom(mine === "zoom" ? t.dataset.id : null); } catch (err) { /* 剛好被撤下就不用理 */ }
      draw();
    }
    function onKey(e) { if (e.key === "Escape" && store.state().zoom) { mine = "unzoom"; store.zoom(null); draw(); } }
    const redraw = batch(draw), off = store.subscribe(redraw);
    rootEl.addEventListener("click", onClick);
    doc.addEventListener("keydown", onKey);
    view.addEventListener("resize", redraw);
    function destroy() { off(); rootEl.removeEventListener("click", onClick); doc.removeEventListener("keydown", onKey); view.removeEventListener("resize", redraw); }
    draw();
    return { destroy, redraw: draw };
  }

  const SKWALL = { mountTeacher, mountScreen };
  root.SKWALL = SKWALL;
  if (typeof module !== "undefined" && module.exports) module.exports = SKWALL;
})(typeof window !== "undefined" ? window : globalThis);
