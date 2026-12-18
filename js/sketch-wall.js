/* 課堂手寫畫板｜老師手機的作品牆、投影畫面。
   畫面（mountTeacher、mountScreen）的資料全部跟 store 拿：
     獨立預覽頁用 js/sketch-demo.js 的模擬儲存；控制台與投影用這個檔後半的 liveStore（接課堂的真實資料和 js/sketch-api.js）。
   後半另外有：SKWALL.live（純邏輯，Node 測得到）、SKWALL.tool（給 registerTool("sketch") 的老師端）、SKWALL.drive（Google 雲端硬碟連結）。
   省流量的做法：作品牆只載縮圖，點開才載預覽，按「看清晰版」或投影單張才載清晰版；
   別人交件時只補新的那一張，已經載好的圖不重設。 */
(function (root) {
  "use strict";

  /* 預覽頁會先載 js/common.js 的 esc；沒有的話用這個備援 */
  const E = typeof esc === "function" ? esc : s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const rulesOf = () => (typeof SKDEMO !== "undefined" ? SKDEMO.rules : root.SKDEMO.rules);
  const kb = n => { const k = (n || 0) / 1024; return (k > 0 && k < 10 ? k.toFixed(1) : String(Math.round(k))) + " KB"; };
  /* 作品編號 → 座號或組別：預覽頁是 s07v2，課堂上是 p7v2（7 號）、g2v1（第 2 組） */
  const seatOf = id => +((/^[a-z]?(\d+)v/.exec(String(id)) || [])[1] || 0);
  const whoOf = (st, seat) => (st && st.unit === "g" ? "第 " + seat + " 組" : seat + " 號");
  const unitOf = st => (st && st.unit === "g" ? "組" : "人");
  const K = (w, size) => `${w.id}|${size}`;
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
      if (wait && !ok) wait.textContent = "圖片載不出來，等一下會再試";
      if (!ok) img.__again = true;
    };
    rootEl.addEventListener("load", e => mark(e, true), true);
    rootEl.addEventListener("error", e => mark(e, false), true);
  }
  /* 一張圖的框。key＝「作品編號|尺寸」，圖晚一點才掛上去（見 show、hydrate）；lazy＝捲到看得見才載。
     key 空的＝這一份沒有圖（只交文字）：框裡改放他寫的字。 */
  const textCard = text => (text ? `<q>${E(text)}</q>` : "") + "<small>這一份沒有圖</small>";
  function frame(cls, key, alt, w, h, lazy, text) {
    const img = key ? `<img data-skw-img="${E(key)}" alt="${E(alt)}"${lazy ? ' loading="lazy" data-skw-lazy="1"' : ""}${w && h ? ` width="${+w}" height="${+h}"` : ""} decoding="async">` : "";
    return `<span class="skw-frame ${cls}${img ? "" : " is-text"}">${img}<span class="skw-wait"${img ? ' aria-hidden="true"' : ""}>${img ? "載入中…" : textCard(text)}</span></span>`;
  }
  /* 把圖掛上去。v 可以是網址，也可以是「等一下才拿到網址」的 Promise（課堂上要先跟後端要圖）。
     同一格換了別張圖（重交）時，舊圖先留著，新的到了才換。 */
  function show(img, v) {
    if (!img) return;
    const key = img.dataset.skwImg || "", f = img.closest(".skw-frame"), wait = f && f.querySelector(".skw-wait");
    const bad = msg => { if (f) f.classList.add("is-bad"); if (wait) wait.textContent = msg; };
    const set = u => {
      if (!u) return bad("這一份沒有圖");
      if (f) f.classList.remove("is-bad");
      img.__shown = key; if (img.getAttribute("src") !== u) img.src = u;
    };
    if (v && typeof v.then === "function") {
      img.__want = key;
      v.then(u => { if (img.__want === key) { img.__want = ""; set(u); } },
        () => { if (img.__want === key) { img.__want = ""; img.__again = true; bad("圖片載不出來，等一下會再試"); } });
    } else { img.__want = ""; set(v); }
  }
  const pic = img => ({ set src(v) { show(img, v); } });
  const loadImg = (img, store) => {
    const key = img.dataset.skwImg || "", cut = key.lastIndexOf("|");
    if (cut < 1) return;
    if (img.__again) { img.__again = false; img.__shown = ""; }
    else if (img.__shown === key || img.__want === key) return;
    pic(img).src = store.url(key.slice(0, cut), key.slice(cut + 1));
  };
  /* 畫面重畫之後：把還沒掛圖的（不是「捲到才載」的那些）掛上去；之前失敗的再試一次 */
  function hydrate(scope, store) {
    scope.querySelectorAll("img[data-skw-img]:not([data-skw-lazy])").forEach(img => loadImg(img, store));
  }

  /* ════════ 老師手機：作品牆 ════════ */
  /* opt.embed：放進老師控制台的「活動操作」裡。標題、已交人數、收件開關控制台本來就有，這裡不重複；
     整個控制台重畫時這一塊會被拿下來再放回去，所以不在這時候把自己收掉。 */
  function mountTeacher(rootEl, store, opt) {
    opt = opt || {};
    const R = rulesOf(), doc = rootEl.ownerDocument;
    const ui = { sel: false, picked: [], view: null, compare: null, confirm: null, missOpen: false, armReset: 0, back: "" };
    rootEl.innerHTML = `<div class="skw skw-teacher${opt.embed ? " skw-embed" : ""}">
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
    const View = doc.defaultView || root;
    const io = View.IntersectionObserver ? new View.IntersectionObserver(list => {
      list.forEach(en => { if (en.isIntersecting) { io.unobserve(en.target); loadImg(en.target, store); } });
    }, { rootMargin: "240px 0px" }) : null;
    const lazy = scope => scope.querySelectorAll("img[data-skw-lazy]").forEach(img => {
      if (img.__again) return loadImg(img, store);   // 上次沒載成功
      if (img.__seen) return;
      img.__seen = true; io ? io.observe(img) : loadImg(img, store);
    });

    let toastTimer = 0;
    function toast(msg) {
      part.toast.textContent = msg; part.toast.hidden = false;
      clearTimeout(toastTimer); toastTimer = setTimeout(() => { part.toast.hidden = true; }, 2800);
    }
    const B = (op, text, cls, extra) => `<button type="button" class="btn ${cls || ""}" data-act="skw" data-op="${op}"${extra || ""}>${text}</button>`;
    const nameOf = (st, w) => R.label(w, R.seatInfo(st, w.seat), false);
    const names = (st, list) => list.map(w => nameOf(st, w)).join("、");
    const errText = err => (err && err.message ? err.message : "沒有成功，請再試一次。");
    /* 存的動作在課堂上要等伺服器回應（回傳 Promise；false＝沒有存成功，原因控制台會自己說）；預覽頁是當下就好 */
    function after(r, okMsg) {
      if (r && typeof r.then === "function") { r.then(ok => { if (ok !== false && okMsg) toast(okMsg); draw(); }, err => { toast(errText(err)); draw(); }); return; }
      if (r !== false && okMsg) toast(okMsg);
    }

    function draw() {
      if (!rootEl.isConnected) return opt.embed ? undefined : destroy();
      const st = store.state(), works = st.works, miss = R.missing(st), absent = R.absent(st), need = R.expected(st), shown = R.screenWorks(st);
      const ids = new Set(works.map(w => w.id)), unit = unitOf(st), late = st.late || [];
      ui.picked = ui.picked.filter(id => ids.has(id));

      put(part.head, opt.embed ? (st.activity.prompt ? `<p class="skw-prompt">${E(st.activity.prompt)}</p>` : "")
        : `<p class="skw-kicker">手寫作品</p><h1>${E(st.activity.title)}</h1><p class="skw-prompt">${E(st.activity.prompt)}</p>`);

      put(part.status, opt.embed ? "" : `<div class="skw-count"><b>${works.length}</b><span>/ ${need} ${unit}已交</span>
          <span class="chip ${st.open ? "ok" : "bad"}">${st.open ? "收件中" : "已結束收件"}</span></div>
        <div class="skw-meter" role="img" aria-label="已交 ${works.length} ${unit}，應交 ${need} ${unit}"><i style="width:${need ? Math.min(100, works.length / need * 100) : 0}%"></i></div>`);

      put(part.ctrl, `${opt.embed ? "" : `<div class="skw-row"><div><b>收件</b><div class="skw-note">${st.open ? "學生現在可以交，也可以重交。" : "已經結束。學生再按送出會看到「老師已經結束收件」，不會交進來。"}</div></div>
          ${st.open ? B("close", "結束收件", "stop") : B("open", "重新開放收件", "go")}</div>
        ${!st.open && late.length ? `<div class="banner wait">結束後還有 ${late.length} 人想交（${E(late.slice().sort((a, b) => a - b).map(s => s + " 號").join("、"))}），都沒有收進來。要收的話請重新開放收件。</div>` : ""}`}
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
          ? `<button type="button" class="skw-fold" aria-expanded="${ui.missOpen}" data-act="skw" data-op="miss"><b>還沒交 ${miss.length} ${unit}</b><span>${ui.missOpen ? "收起來" : "看名單"}</span></button>
             ${ui.missOpen ? `<ul class="skw-seats">${miss.map(s => `<li class="wait"><b>${st.unit === "g" ? E(whoOf(st, s.seat)) : s.seat}</b> ${E(s.name)}</li>`).join("")}</ul>` : ""}`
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
          li.innerHTML = `<button type="button" class="skw-tile" data-act="skw" data-op="tile" data-id="${E(w.id)}">${frame("skw-thumb", w.noimg ? "" : w.id + "|thumb", "", box.w, box.h, true, w.text)}<span class="skw-cap"></span></button>`;
        }
        if (grid.children[i] !== li) grid.insertBefore(li, grid.children[i] || null);
        const btn = li.firstElementChild, img = li.querySelector("img"), on = ui.picked.indexOf(w.id), k = st.wall ? -1 : shown.findIndex(x => x.seat === w.seat);
        const alt = st.anon ? R.label(w, null, true) : nameOf(st, w) + "的作品";
        if (img) { if (img.alt !== alt) img.alt = alt; }
        else put(li.querySelector(".skw-wait"), textCard(w.text));   // 只交文字的：字改了要跟著換
        btn.classList.toggle("is-picked", on >= 0);
        if (ui.sel) btn.setAttribute("aria-pressed", String(on >= 0)); else btn.removeAttribute("aria-pressed");
        put(li.querySelector(".skw-cap"), `<span class="skw-who"><b>${E(whoOf(st, w.seat))}</b> ${E((R.seatInfo(st, w.seat) || {}).name || "")}</span>
          ${w.ver > 1 ? `<span class="chip">第 ${w.ver} 版</span>` : ""}${k >= 0 ? `<span class="chip dark">投影中${st.anon ? "・" + E(R.label(w, null, true, k)) : ""}</span>` : ""}${zoomed && zoomed.seat === w.seat ? `<span class="chip dark">投影放大中</span>` : ""}
          ${ui.sel ? `<span class="skw-tick" aria-hidden="true">${on >= 0 ? on + 1 : ""}</span>` : ""}`);
      });
      lazy(grid);

      /* 示範用的按鈕、流量統計：store 有提供才出現（正式上課的 store 沒有） */
      const fresh = Date.now() < ui.armReset, canSim = typeof store.simulate === "function", canWipe = typeof store.reset === "function";
      part.demo.hidden = !canSim;
      put(part.demo, !canSim ? "" : `<h2>示範用</h2><p class="skw-note">${canWipe ? "這一頁是預覽，學生和作品都是虛構的，重新整理就清空。" : "只有本機示範模式才有這一區：讓虛構的學生各交一張圖。正式上課不會出現。"}</p>
        <div class="skw-bar-acts">${st.simulating ? B("simstop", "停止模擬", "") : B("sim", "模擬全班交件", "", st.open && miss.length ? "" : " disabled")}${canWipe ? B("wipe", fresh ? "再按一次確定清空" : "清空示範資料", fresh ? "stop" : "ghost") : ""}</div>
        ${st.simulating ? `<p class="skw-note" role="status">虛構的學生正在一張一張交…</p>` : !st.open ? `<p class="skw-note">已經結束收件，要先重新開放才能模擬。</p>` : !miss.length ? `<p class="skw-note">大家都交了。</p>` : ""}`);

      part.net.hidden = !st.net;
      const row = (k, name) => `<li>${name} <b class="mono">${st.net[k].n}</b> 次・<span class="mono">${kb(st.net[k].bytes)}</span></li>`;
      put(part.net, !st.net ? "" : `<div class="skw-net-top"><b>流量</b>${B("netreset", "重新計算", "ghost sm")}</div>
        <ul>${row("thumb", "縮圖")}${row("mid", "預覽")}${row("full", "清晰版")}</ul>
        <p class="skw-note">作品牆只載縮圖；點開才載預覽，按「看清晰版」或投影單張才載清晰版。同一張載過就不會再算。</p>`);

      drawOver(st, works);
      hydrate(rootEl, store);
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
        put(vp.stage, `<div class="skw-mini n-${list.length}">${list.map(w => frame("skw-thumb", w.noimg ? "" : K(w, "thumb"), st.anon ? R.label(w, null, true) : nameOf(st, w) + "的作品", 0, 0, false, w.text)).join("")}</div>`);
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
        put(vp.stage, `<div class="skw-cmp n-${list.length}">${list.map(w => `<figure>${frame("skw-cmp-img", w.noimg ? "" : K(w, "mid"), st.anon ? R.label(w, null, true) : nameOf(st, w) + "的作品")}<figcaption><b>${E(whoOf(st, w.seat))}</b> ${E((R.seatInfo(st, w.seat) || {}).name || "")}${w.text ? `<span class="skw-note">「${E(w.text)}」</span>` : ""}</figcaption></figure>`).join("")}</div>`);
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
      const hd = ui.view.hd && !w.noimg;
      put(vp.stage, `<div class="skw-stage-wrap ${hd ? "is-hd" : ""}">${frame("skw-stage", w.noimg ? "" : K(w, size), st.anon ? R.label(w, null, true) : nameOf(st, w) + "的作品", hd ? w.w : 0, hd ? w.h : 0)}</div>
        ${hd ? `<p class="skw-note">這是清晰版${w.bytes && w.bytes.full ? `（${kb(w.bytes.full)}）` : ""}，可以用手指拖著看細節。</p>` : ""}`);
      put(vp.info, `<p class="skw-meta">${w.noimg ? "只交文字" : `第 ${w.ver} 版`}${w.at ? `・${clock(w.at)} 交` : ""}${w.id !== newest.id ? `　<span class="chip warn">舊版，最新是第 ${newest.ver} 版</span>` : ""}</p>
        ${w.text ? `<p class="skw-text">「${E(w.text)}」</p>` : ""}`);
      put(vp.acts, `<div class="skw-two">${B("prev", "‹ 上一張", "", at > 0 ? "" : " disabled")}${B("next", "下一張 ›", "", at >= 0 && at < works.length - 1 ? "" : " disabled")}</div>
        ${w.noimg ? "" : `<div class="skw-two">${B("hd", ui.view.hd ? "看一般大小" : "看清晰版", "", ` aria-pressed="${!!ui.view.hd}"`)}${B("dl", "下載清晰版", "")}</div>`}
        ${w.id !== newest.id ? "" : st.wall
          ? (st.zoom === w.id ? `<div class="banner ok">投影正在放大這一張。</div>${B("unzoom", "投影回到整面牆", "block")}` : B("zoom", "在投影上放大這一張", "primary block", ` data-id="${E(w.id)}"`))
          : st.mode === "wall" ? `<p class="skw-note">公布全班作品牆之後，這裡可以讓投影放大這一張。</p>` : B("pub1", "只公布這一張到投影", "primary block")}`);
      put(vp.more, hist.length > 1 ? `<h3>${st.unit === "g" ? "這一組" : "這位學生"}交過 ${hist.length} 版</h3><div class="pillset">${hist.map(x => `<button type="button" data-act="skw" data-op="ver" data-id="${E(x.id)}" aria-pressed="${x.id === w.id}">${x.noimg ? "只交文字" : `第 ${x.ver} 版`}${x.at ? "・" + clock(x.at) : ""}</button>`).join("")}</div>` : "");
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
      const st = store.state(), w = store.history(seatOf(id)).find(x => x.id === id);
      if (!w || w.noimg) return toast("這一份沒有清晰版可以下載。");
      Promise.resolve().then(() => store.url(id, "full")).then(u => {
        if (!u) return toast("這一份沒有清晰版可以下載。");
        const a = doc.createElement("a");
        a.href = u; a.download = `手寫作品-${st.unit === "g" ? "第" + w.seat + "組" : String(w.seat).padStart(2, "0") + "號"}-第${w.ver}版.${w.ext || "webp"}`;
        doc.body.appendChild(a); a.click(); a.remove();
        toast("已經開始下載清晰版。");
      }, () => toast("清晰版載不出來，等一下再按一次。"));
    }

    const ops = {
      close() { after(store.setOpen(false), "已結束收件。"); },
      open() { after(store.setOpen(true), "重新開放收件了。"); },
      anon() { after(store.setAnon(!store.state().anon)); },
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
      mode(m) { if (m === store.state().mode) return; const r = store.setMode(m); ui.sel = false; ui.picked = []; after(r); },
      askwall() { ui.confirm = "wall"; },
      zoom(id) { after(store.zoom(id), "投影放大這一張了。"); },
      unzoom() { after(store.zoom(null)); },
      yes() {
        if (ui.confirm === "wall") { const r = store.publishWall(); ui.confirm = null; after(r, "全班作品牆已經公布到投影。"); return; }
        const n = ui.confirm.length;
        const r = store.publish(ui.confirm);
        ui.confirm = null; ui.view = null; ui.compare = null; ui.sel = false; ui.picked = [];
        after(r, `已公布 ${n} 張到投影。`);
      },
      no() { ui.confirm = null; },
      unpub() { after(store.unpublish(), "已從投影撤下。"); },
      back() { closeOver(); },
      prev() { step(-1); },
      next() { step(1); },
      hd() { ui.view.hd = !ui.view.hd; },
      dl() { download(ui.view.id); },
      ver(id) { ui.view = { id, hd: false }; },
      sim() { Promise.resolve(store.simulate(null, 650)).catch(e => toast(errText(e))); },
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
      try { fn(t.dataset.id); } catch (err) { toast(errText(err)); }
      draw();
    }
    /* 控制台底部固定列的按鈕也能叫這裡的動作（例如「公布全班作品牆」先跳確認） */
    function op(name, id) {
      if (!ops[name]) return;
      try { ops[name](id); } catch (err) { toast(errText(err)); }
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
    return { destroy, redraw: draw, op, toast };
  }

  /* ════════ 投影 ════════ */
  /* opt.embed：放進投影畫面原本的版面裡（頁名、狀態、頁尾都是投影自己的），這裡只畫題目、收到幾份和作品 */
  function mountScreen(rootEl, store, opt) {
    opt = opt || {};
    const R = rulesOf();
    rootEl.innerHTML = opt.embed
      ? `<div class="skw-sc skw-sc-embed"><div class="skw-sc-line"><span class="skw-sc-ask" data-part="sub"></span><span data-part="top"></span></div><div class="skw-sc-body" data-part="body"></div><div class="skw-sc-tip" data-part="foot"></div></div>`
      : `<div class="sc skw-sc"><div class="sc-top" data-part="top"></div><div class="sc-sub" data-part="sub"></div><div class="sc-body" data-part="body"></div><div class="sc-foot" data-part="foot"></div></div>`;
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
          li.innerHTML = `<button type="button" class="skw-sc-tile" data-act="skw" data-op="zoom" data-id="">${frame("skw-sc-thumb", "-", "", 0, 0, true)}<span class="skw-sc-tag"></span></button>`;
          li.querySelector("img").removeAttribute("loading");
        }
        if (ul.children[i] !== li) ul.insertBefore(li, ul.children[i] || null);
        const btn = li.firstElementChild, el = li.querySelector("img"), img = pic(el), box = li.querySelector(".skw-frame");
        if (btn.dataset.id !== w.id || (el.__again && !w.noimg)) {   // 新的一格、這個座號重交了，或上次沒載成功：只有這時候才換圖（牆上只用縮圖）
          btn.dataset.id = w.id; el.__again = false;
          box.classList.toggle("is-text", !!w.noimg);
          if (w.noimg) { el.dataset.skwImg = ""; el.__shown = ""; el.__want = ""; el.removeAttribute("src"); box.classList.remove("is-in", "is-bad"); }
          else { el.dataset.skwImg = K(w, "thumb"); img.src = store.url(w.id, "thumb"); }
        }
        if (w.noimg) put(li.querySelector(".skw-wait"), textCard(w.text));
        if (el.alt !== alt) el.alt = alt;
        put(li.querySelector(".skw-sc-tag"), E(label));
      });
      if (ul.__n !== shown.length || ul.__size !== view.innerWidth + "x" + view.innerHeight) { ul.__n = shown.length; ul.__size = view.innerWidth + "x" + view.innerHeight; layout(ul, shown.length); }

      /* 放大：蓋在牆上面，牆留著不重載；放大的那一張才載清晰版 */
      const z = R.screenZoom(st);
      zoomEl.hidden = !z; ul.inert = !!z;
      if (z) {
        const label = R.wallLabel(z, R.seatInfo(st, z.seat), st.anon);
        lastSeat = z.seat;
        put(zoomEl, `<button type="button" class="skw-sc-zoomimg" data-act="skw" data-op="unzoom" aria-label="${E(label)}，點一下回到整面牆">${frame("skw-sc-img", z.noimg ? "" : K(z, "full"), "", 0, 0, true, z.text)}</button>
          <div class="skw-sc-zoombar"><span class="skw-sc-zlabel">${E(label)}</span><button type="button" class="btn" data-act="skw" data-op="unzoom">回到整面牆</button></div>`);
        const zi = zoomEl.querySelector("img");   // 放大的這一張才載清晰版
        if (zi) { zi.removeAttribute("loading"); if (zi.__shown !== K(z, "full") && zi.__want !== K(z, "full")) pic(zi).src = store.url(z.id, "full"); }
        if (mine === "zoom") { const b = zoomEl.querySelector(".skw-sc-zoombar button"); if (b) b.focus(); }
      } else {
        put(zoomEl, "");
        if (mine === "unzoom" && lastSeat) { const b = ul.querySelector(`li[data-seat="${lastSeat}"] button`); if (b) b.focus(); }
      }
      mine = "";
    }

    function draw() {
      if (!rootEl.isConnected) return opt.embed ? undefined : destroy();
      const st = store.state(), got = st.works.length, need = R.expected(st), shown = R.screenWorks(st);
      put(part.top, `${opt.embed ? "" : `<h1>${E(st.activity.title)}</h1><span class="sc-state ${st.open ? "live" : ""}">${st.open ? "收件中" : "已結束收件"}</span>`}<span class="skw-sc-n" aria-live="polite">已收到 ${got} / ${need} 份</span>`);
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
          return `<figure class="skw-sc-fig">${frame("skw-sc-img", w.noimg ? "" : K(w, size), st.anon ? label : label + "的作品", 0, 0, false, w.text)}<figcaption>${E(label)}</figcaption></figure>`;
        }).join("")}</div>`);
      }
      hydrate(part.body, store);
      put(part.foot, `${opt.embed ? "" : "<span>課堂手寫畫板</span>"}<span>${st.wall && shown.length ? (R.screenZoom(st) ? "點圖或按 Esc 回到整面牆" : "全班作品牆・點一張可以放大") + (st.anon ? "・匿名展示" : "") : shown.length ? (st.anon ? "匿名展示" : "老師公布的作品") : "等老師公布"}</span>`);
    }
    function onClick(e) {
      const t = e.target.closest('[data-act="skw"]');
      if (!t || !rootEl.contains(t)) return;
      mine = t.dataset.op;
      const done = () => { if (rootEl.isConnected) draw(); };
      try { Promise.resolve(store.zoom(mine === "zoom" ? t.dataset.id : null)).then(done, done); } catch (err) { /* 剛好被撤下就不用理 */ }
      draw();
    }
    function onKey(e) { if (e.key === "Escape" && rootEl.isConnected && store.state().zoom) { mine = "unzoom"; try { store.zoom(null); } catch (err) {} draw(); } }
    const redraw = batch(draw), off = store.subscribe(redraw);
    rootEl.addEventListener("click", onClick);
    doc.addEventListener("keydown", onKey);
    view.addEventListener("resize", redraw);
    function destroy() { off(); rootEl.removeEventListener("click", onClick); doc.removeEventListener("keydown", onKey); view.removeEventListener("resize", redraw); }
    draw();
    return { destroy, redraw: draw };
  }

  /* ════════ 接課堂的真實資料 ════════
     作答資料（輪詢來的）裡，一份已交的作品長這樣：{ owner: "p7" 或 "g2", sent: { text, sk: { v, w, h } | null }, sent_ms }
     這一頁的課堂狀態 x = state.pages[id]：沿用 open／ended／published，另外有
       x.sk = { mode: "pick"|"wall", shown: [{ owner, v }], zoom: owner|null, anon, order: [owner…] }
     order＝牆上的固定順序（先交的在前）。資料庫只記「最後一次送出的時間」，重交會變，所以公布作品牆時把順序存下來，
     之後才交的由控制台補在後面；還沒存到的，照最後送出時間排在已存的後面。 */

  /* ───── 純邏輯（不碰畫面、不連網路；tests/sketch-teacher.test.cjs 測這裡） ───── */
  const ADHOC = /^sk-\d+$/;
  const live = {
    ownerNo: owner => +String(owner == null ? "" : owner).slice(1) || 0,
    workId: (owner, v) => String(owner) + "v" + (+v || 0),
    /* 作品編號 → { owner, v }；v 是 0＝只交文字、沒有圖 */
    parseId(id) { const m = /^([pg]\d+)v(\d+)$/.exec(String(id)); return m ? { owner: m[1], v: +m[2] } : null; },
    /* 把 x.sk 補齊、整理成固定的樣子（舊資料或缺欄位都不會壞） */
    sk(x) {
      const k = (x && x.sk) || {};
      return {
        mode: k.mode === "wall" ? "wall" : "pick",
        shown: (Array.isArray(k.shown) ? k.shown : []).filter(s => s && /^[pg]\d+$/.test(String(s.owner))).slice(0, 4).map(s => ({ owner: String(s.owner), v: +s.v || 0 })),
        zoom: k.zoom && /^[pg]\d+$/.test(String(k.zoom)) ? String(k.zoom) : null,
        anon: !!k.anon,
        order: (Array.isArray(k.order) ? k.order : []).map(String).filter((o, i, a) => /^[pg]\d+$/.test(o) && a.indexOf(o) === i)
      };
    },
    /* 作答資料 → 牆上的清單（每人或每組最新的一份；照最後送出的時間排，重交的會排到後面） */
    works(rows, kind) {
      kind = kind === "g" ? "g" : "p";
      return (rows || []).filter(r => r && r.sent && String(r.owner)[0] === kind).map(r => {
        const d = r.sent || {}, sk = d.sk && +d.sk.v > 0 ? d.sk : null, owner = String(r.owner);
        return { id: live.workId(owner, sk ? sk.v : 0), owner, kind, seat: live.ownerNo(owner), ver: sk ? +sk.v : 0, at: +r.sent_ms || 0,
          text: String(d.text || ""), w: sk ? +sk.w || 0 : 0, h: sk ? +sk.h || 0 : 0, noimg: !sk };
      }).sort((a, b) => a.at - b.at || a.seat - b.seat);
    },
    /* 牆上的固定順序：存過的照存的；還沒存到的照最後送出時間排在後面 */
    order(works, saved) {
      const out = (saved || []).slice(), have = new Set(out);
      (works || []).slice().sort((a, b) => a.at - b.at || a.seat - b.seat).forEach(w => { if (!have.has(w.owner)) { have.add(w.owner); out.push(w.owner); } });
      return out;
    },
    /* 還沒存進固定順序的人（照會被排進去的順序） */
    unlisted(works, saved) { const have = new Set(saved || []); return live.order(works, saved).filter(o => !have.has(o)); },
    /* 課堂資料 → 作品牆畫面要的那一包（和 js/sketch-demo.js 的 state() 同一個長相）
       o = { page: { id, title, prompt, scope }, x, rows, seats: [應交的座號或組別], absent: [缺席座號] } */
    snapshot(o) {
      const page = o.page || {}, x = o.x || {}, k = live.sk(x), kind = page.scope === "g" ? "g" : "p";
      const list = live.works(o.rows, kind), order = live.order(list, k.order);
      list.forEach((w, i) => { w.rank = order.indexOf(w.owner); w.order = i + 1; });
      const mine = new Map(list.map(w => [w.owner, w]));
      /* 「挑幾張」公布的是當下那一版：之後重交，投影還是原本那一版 */
      const pinned = k.shown.map(s => {
        const w = mine.get(s.owner);
        if (w && w.ver === s.v) return w;
        return { id: live.workId(s.owner, s.v), owner: s.owner, kind, seat: live.ownerNo(s.owner), ver: s.v, rank: order.indexOf(s.owner), order: 0, at: 0, text: "", w: 0, h: 0, noimg: !s.v, old: true };
      });
      const pick = !!x.published && k.mode === "pick", wall = !!x.published && k.mode === "wall";
      const zoomed = wall && k.zoom ? mine.get(k.zoom) : null;
      const seats = (o.seats || []).map(Number), absent = (o.absent || []).map(Number).filter(n => !seats.includes(n));
      return {
        activity: { id: page.id || "", title: page.title || "手寫畫板", prompt: page.prompt || "" },
        unit: kind, open: !!x.open, anon: k.anon,
        published: pick ? pinned.map(w => w.id) : [], publishedWorks: pick ? pinned : [],
        seats: seats.map(n => ({ seat: n, name: "", absent: false })).concat(absent.map(n => ({ seat: n, name: "", absent: true }))).sort((a, b) => a.seat - b.seat),
        works: list, mode: k.mode, wall, zoom: zoomed ? zoomed.id : null,
        late: [], net: null, simulating: false
      };
    },
    /* ── 改這一頁的課堂狀態（x＝state.pages[id]，直接改） ── */
    setOpen(x, on, now) {
      if (on) { x.open = true; x.ended = false; x.openedAt = x.openedAt || now || Date.now(); }
      else { x.open = false; x.ended = true; }
      return x;
    },
    setAnon(x, on) { x.sk = Object.assign(live.sk(x), { anon: !!on }); return x; },
    /* 公布挑的那幾張（1～4 張），固定當下的版本 */
    publish(x, shown) {
      const list = live.sk({ sk: { shown } }).shown;
      if (!list.length) throw new Error("先選好要公布的作品（1～4 張）。");
      x.sk = Object.assign(live.sk(x), { mode: "pick", shown: list, zoom: null });
      x.published = true; return x;
    },
    /* 公布全班作品牆：order＝當下的順序，存起來之後位置和匿名代號就固定 */
    publishWall(x, order) {
      const k = live.sk(x);
      x.sk = Object.assign(k, { mode: "wall", shown: [], zoom: null, order: live.sk({ sk: { order: k.order.concat(order || []) } }).order });
      x.published = true; return x;
    },
    unpublish(x) { x.sk = Object.assign(live.sk(x), { shown: [], zoom: null }); x.published = false; return x; },
    /* 換投放方式：投影上有東西的話一律先撤下 */
    setMode(x, m) { x.sk = Object.assign(live.sk(x), { mode: m === "wall" ? "wall" : "pick", shown: [], zoom: null }); x.published = false; return x; },
    zoom(x, owner) { x.sk = Object.assign(live.sk(x), { zoom: owner || null }); return x; },
    /* 後來才交的人補進固定順序（只會加在後面，已經排好的不動） */
    addOrder(x, owners) { const k = live.sk(x); x.sk = Object.assign(k, { order: live.sk({ sk: { order: k.order.concat(owners || []) } }).order }); return x; },

    /* ── 臨時畫板（s＝整堂課的 state） ──
       開：s.sketch = "sk-時間數字"，並建立 s.pages[那個編號]；原本那一頁（s.page、s.pages[原頁]、計時…）完全不動。
       關：把 s.sketch 清掉；s.pages[編號] 留著當歷程。 */
    isAdhoc: id => typeof id === "string" && ADHOC.test(id),
    adhocOpen(s, o) {
      o = o || {};
      s.pages = s.pages || {};
      if (live.isAdhoc(s.sketch) && s.pages[s.sketch]) live.setOpen(s.pages[s.sketch], false);   // 上一個還開著：先收件，兩個不會同時收
      let n = Math.floor(+o.now || Date.now());
      while (s.pages["sk-" + n]) n++;   // 編號一定是新的，不會蓋到之前的
      const id = "sk-" + n;
      s.pages[id] = { open: true, openedAt: Math.floor(+o.now || Date.now()), title: String(o.title || "").trim().slice(0, 40) || "手寫畫板",
        prompt: String(o.prompt || "").trim().slice(0, 200), from: s.page || null, sk: live.sk(null) };
      s.sketch = id;
      return id;
    },
    adhocClose(s) {
      const id = s.sketch;
      if (live.isAdhoc(id) && s.pages && s.pages[id]) live.setOpen(s.pages[id], false);
      s.sketch = null;
      return id || null;
    },
    /* 把之前開過的再拿出來看（不會重新收件） */
    adhocShow(s, id) {
      if (!live.isAdhoc(id) || !(s.pages && s.pages[id])) return false;
      if (live.isAdhoc(s.sketch) && s.sketch !== id && s.pages[s.sketch]) live.setOpen(s.pages[s.sketch], false);
      s.sketch = id; return true;
    },
    /* 現在開著的臨時畫板，當成一頁來用；沒有就回 null */
    adhocPage(s) {
      const id = s && s.sketch;
      if (!live.isAdhoc(id)) return null;
      const x = (s.pages && s.pages[id]) || {};
      return { id, type: "sketch", adhoc: true, time: "", title: x.title || "手寫畫板", prompt: x.prompt || "", from: x.from || null };
    },
    /* 這堂課開過的臨時畫板，新的在前 */
    adhocList(s) {
      return Object.keys((s && s.pages) || {}).filter(live.isAdhoc).map(id => ({ id, title: s.pages[id].title || "手寫畫板", at: +s.pages[id].openedAt || +id.slice(3), on: s.sketch === id, from: s.pages[id].from || null }))
        .sort((a, b) => b.at - a.at || +b.id.slice(3) - +a.id.slice(3));
    }
  };

  /* ───── 課堂的 store：介面和 SKDEMO.createStore() 一樣，mountTeacher／mountScreen 直接用 ─────
     api＝老師端的 TAPI（js/teacher.js）；page＝這一頁的定義。資料變了要呼叫 refresh()（控制台每次輪詢後會叫）。 */
  function liveStore(api, page) {
    const R = rulesOf(), subs = new Set();
    const urls = new Map(), pending = new Map(), failed = new Map(), hist = new Map();
    let snap = null, sig = "", sim = null, orderAt = 0;
    const kind = () => (page.scope === "g" ? "g" : "p");
    const auth = () => ({ token: api.T.token, session: api.T.sid });
    const notify = () => { for (const fn of Array.from(subs)) { try { fn(); } catch (e) { if (typeof console !== "undefined") console.error(e); } } };

    function read() {
      const g = kind() === "g", st = api.st(), seats = g ? api.gids().map(Number) : api.seats().map(Number);
      const rows = g ? seats.map(n => api.group(page.id, n)).filter(Boolean) : api.people(page.id);
      const s = live.snapshot({ page, x: api.PS(page.id), rows, seats, absent: g ? [] : (st.roster || []) });
      s.simulating = !!sim;
      return s;
    }
    function refresh() {
      const next = read(), key = JSON.stringify(next);
      if (key === sig) return false;
      snap = next; sig = key; notify();
      return true;
    }
    function state() { if (!snap) { snap = read(); sig = JSON.stringify(snap); } return snap; }

    /* 圖：同一張只跟後端要一次（SKAPI 自己也有快取）；拿到之前回傳 Promise，拿到之後直接給網址 */
    function url(workId, size) {
      const o = live.parseId(workId);
      if (!o || !o.v || typeof SKAPI === "undefined") return "";
      const key = workId + "|" + size;
      if (urls.has(key)) return urls.get(key);
      if (pending.has(key)) return pending.get(key);
      if (Date.now() - (failed.get(key) || 0) < 8000) return Promise.reject(new Error("WAIT"));   // 剛失敗過：先等一下，不要每秒重試
      const p = SKAPI.image({ page: page.id, owner: o.owner, v: o.v, size }, auth())
        .then(u => { pending.delete(key); urls.set(key, u); return u; }, e => { pending.delete(key); failed.set(key, Date.now()); throw e; });
      pending.set(key, p);
      return p;
    }
    /* 這個人（或這一組）歷次交的版本。先給現在這一版，歷程查到了再補上 */
    function history(seat) {
      const owner = kind() + (+seat), now = state().works.find(w => w.owner === owner), tag = now ? now.id : "";
      let h = hist.get(owner);
      if ((!h || h.tag !== tag) && typeof SKAPI !== "undefined") {
        h = { tag, list: h ? h.list : [] }; hist.set(owner, h);
        Promise.resolve().then(() => SKAPI.history({ page: page.id, owner }, auth())).then(r => {
          if (hist.get(owner) !== h || !r || !r.ok) return;
          h.list = (r.versions || []).map(v => ({ id: live.workId(owner, v.v), owner, kind: kind(), seat: +seat, ver: +v.v, at: +v.ms || 0, text: "", w: +v.w || 0, h: +v.h || 0, noimg: false }));
          notify();
        }, () => {});
      }
      const list = ((h && h.list) || []).filter(v => !now || v.id !== now.id).sort((a, b) => a.ver - b.ver);
      if (now) list.push(now);
      return list;
    }

    /* 寫回課堂狀態。上一個動作還在存的時候先不寫（控制台同一時間只存一件事） */
    function write(fn) {
      if (api.T.busy) { api.toast("上一個動作還在存，請再按一次"); return Promise.resolve(false); }
      return Promise.resolve(api.patchState(s => { fn(api.pg(s, page.id), s); })).then(ok => { refresh(); return !!ok; });
    }
    const owners = ids => R.uniq(ids).map(live.parseId).filter(Boolean);
    function publish(ids) {
      const why = R.publishProblem(ids, state());
      if (why) throw new Error(why);
      const shown = owners(ids);
      return write(x => live.publish(x, shown));
    }
    function publishWall() {
      const st = state();
      if (!st.works.length) throw new Error("還沒有人交，沒有作品可以公布。");
      const order = live.order(st.works, live.sk(api.PS(page.id)).order);
      return write(x => live.publishWall(x, order));
    }
    function zoom(workId) {
      if (workId === null || workId === undefined || workId === "") { return state().zoom ? write(x => live.zoom(x, null)) : Promise.resolve(true); }
      if (!state().wall) throw new Error("要先公布全班作品牆，才能在投影上放大。");
      const o = live.parseId(workId);
      if (!o || !state().works.some(w => w.owner === o.owner)) throw new Error("這張作品找不到了，請回作品牆重新點一次。");
      return write(x => live.zoom(x, o.owner));
    }
    /* 作品牆公布中：後來才交的人補進固定順序。幾秒最多存一次；正在存別的就等下一輪 */
    function keepOrder() {
      const st = state();
      if (!st.wall || api.T.busy || Date.now() - orderAt < 4000) return;
      const add = live.unlisted(st.works, live.sk(api.PS(page.id)).order);
      if (!add.length) return;
      orderAt = Date.now();
      api.patchState(s => { live.addOrder(api.pg(s, page.id), add); });
    }

    const store = {
      state, subscribe(fn) { subs.add(fn); return () => { subs.delete(fn); }; }, history, url, refresh, keepOrder,
      setPage(p) { page = p; },
      setOpen: on => write(x => live.setOpen(x, !!on, typeof Clock !== "undefined" ? Clock.now() : Date.now())),
      setAnon: on => write(x => live.setAnon(x, !!on)),
      publish, publishWall, zoom,
      unpublish: () => write(x => live.unpublish(x)),
      setMode: m => write(x => live.setMode(x, m))
    };

    /* 本機示範模式才有：讓虛構的學生各交一張圖（圖存在這台電腦，作答寫進示範用的假資料庫） */
    if (typeof window !== "undefined" && window.DEMO && typeof SKDEMO !== "undefined" && typeof SKAPI !== "undefined") {
      store.stopSimulate = () => { if (sim) { sim.stop = true; sim = null; refresh() || notify(); } };
      store.simulate = async (n, gap) => {
        store.stopSimulate();
        const st = state();
        if (!st.open) throw new Error("已經結束收件，要先重新開放收件才能模擬交件。");
        const job = sim = { stop: false }, seats = R.missing(st).map(s => s.seat).sort(() => Math.random() - .5);
        refresh() || notify();
        let done = 0;
        for (const seat of seats.slice(0, n == null ? seats.length : n)) {
          if (job.stop || !api.PS(page.id).open) break;
          const owner = kind() + seat, art = await SKDEMO.demoArt(seat, 1, null);
          const up = await SKAPI.upload({ page: page.id, kind: kind(), seat, group: seat, req: "demo-" + owner + "-" + Date.now(), w: art.w, h: art.h, images: art.images });
          if (job.stop) break;
          if (!up || !up.ok) throw new Error("示範圖沒有存成功。");
          await api.teacherWrite(page.id, owner, null, { text: art.text, sk: { v: up.v, w: art.w, h: art.h } }, { p_set_sent: true });
          done++;
          await new Promise(res => setTimeout(res, gap == null ? 500 : gap));
        }
        if (sim === job) { sim = null; refresh() || notify(); }
        return done;
      };
    }
    return store;
  }

  /* ───── Google 雲端硬碟的連結狀態（作品圖存在老師的雲端硬碟） ───── */
  const drive = {
    r: null, at: 0, busy: false,
    /* 問一次狀態（一分鐘內問過就不再問）；問到了請控制台重畫 */
    check(api, force) {
      if (typeof SKAPI === "undefined" || drive.busy || (!force && Date.now() - drive.at < 60000)) return;
      drive.busy = true; drive.at = Date.now();
      Promise.resolve().then(() => SKAPI.drive.status(api.T.token)).then(r => r, () => ({ ok: false, error: "NETWORK" })).then(r => {
        const before = JSON.stringify(drive.r);
        drive.busy = false; drive.r = r || { ok: false, error: "NETWORK" };
        if (before !== JSON.stringify(drive.r)) api.render();
      });
    },
    /* "wait" 還在問、"ok" 已連結、"none" 還沒連結、"broken" 要重新連結、"off" 後端還沒開通、"error" 問不到 */
    kind() {
      const r = drive.r;
      if (!r) return "wait";
      if (r.broken || r.error === "DRIVE_AUTH") return "broken";
      if (!r.ok) return r.error === "NO_BACKEND" ? "off" : r.error === "NO_DRIVE" ? "none" : "error";
      return r.connected ? "ok" : "none";
    },
    /* 開畫板、收件時的提醒：沒連結的話，學生交圖會失敗 */
    warn(api) {
      drive.check(api);
      const k = drive.kind(), go = `<button class="btn sm" data-act="tab" data-v="data">到「資料」分頁處理</button>`;
      if (k === "none") return `<div class="banner bad skw-drive-warn"><b>還沒連結 Google 雲端硬碟</b><span>學生交的手寫和照片會存不進去（只寫字的不受影響）。</span>${go}</div>`;
      if (k === "broken") return `<div class="banner bad skw-drive-warn"><b>Google 雲端硬碟要重新連結</b><span>連結失效了，學生交的手寫和照片會存不進去（只寫字的不受影響）。</span>${go}</div>`;
      if (k === "off") return `<div class="banner bad skw-drive-warn"><b>存放作品的服務還沒開通</b><span>學生現在交不了手寫和照片（只寫字的不受影響）。</span></div>`;
      if (k === "error") return `<div class="banner wait skw-drive-warn"><b>查不到 Google 雲端硬碟的連結狀態</b><span>可能是網路不穩。學生交圖如果失敗，到「資料」分頁看一下。</span></div>`;
      return "";
    },
    /* 「資料」分頁裡的那一區 */
    panel(api) {
      drive.check(api);
      const k = drive.kind(), r = drive.r || {}, B = (v, text, cls) => `<button class="btn ${cls || ""}" data-act="skdrive" data-v="${v}">${text}</button>`;
      let h = `<div class="t-sec skw-drive"><h3>手寫作品存在哪裡（Google 雲端硬碟）</h3>`;
      if (k === "wait") h += `<p class="small muted" role="status">正在確認連結狀態…</p>`;
      else if (k === "ok") h += `<p><span class="chip ok">已連結</span>　${E(r.email || "")}${r.folder ? `<br><span class="small muted">資料夾：${E(r.folder)}</span>` : ""}</p>
        <p class="small muted">學生交的手寫和照片會存進這個雲端硬碟，學生不用登入 Google。</p>
        <div class="row">${B("disconnect", "中斷連結", "ghost")}${B("check", "重新確認", "ghost")}</div>`;
      else if (k === "none") h += `<div class="banner wait">還沒連結。沒連結的時候，學生交的手寫和照片會存不進去（只寫字的不受影響）。</div>
        <div class="row">${B("connect", "連結 Google 雲端硬碟", "primary")}${B("check", "重新確認", "ghost")}</div>
        <p class="small muted">會帶你到 Google 的同意畫面，同意後自動回到這裡。一學期連結一次就好。</p>`;
      else if (k === "broken") h += `<div class="banner bad">連結失效了，要重新連結。${r.email ? `原本連的是 ${E(r.email)}。` : ""}重新連結之前，學生交的手寫和照片會存不進去。</div>
        <div class="row">${B("connect", "重新連結 Google 雲端硬碟", "primary")}${B("disconnect", "中斷連結", "ghost")}${B("check", "重新確認", "ghost")}</div>`;
      else if (k === "off") h += `<div class="banner wait">存放作品的服務還沒開通，現在還不能連結。</div><div class="row">${B("check", "重新確認", "ghost")}</div>`;
      else h += `<div class="banner wait">查不到連結狀態，可能是網路不穩。</div><div class="row">${B("check", "重新確認", "ghost")}</div>`;
      return h + `</div>`;
    },
    async click(el, api) {
      const v = el.dataset.v, token = api.T.token;
      if (v === "check") { drive.r = null; api.render(true); drive.check(api, true); return; }
      if (v === "connect") {
        el.disabled = true;
        const r = await SKAPI.drive.connect(token);
        if (r && r.ok && /^https:\/\//.test(r.url || "")) { location.href = r.url; return; }
        el.disabled = false;
        api.toast(r && r.error === "DEMO" ? "示範模式不用連結，作品存在這台電腦" : "沒有成功，請再按一次（" + ((r && r.error) || "網路") + "）");
        return;
      }
      if (v === "disconnect") {
        // 先確認一次：中斷之後學生就交不了圖
        if (el.dataset.confirm !== "1") { const old = el.textContent; el.dataset.confirm = "1"; el.textContent = "再按一次確定中斷"; setTimeout(() => { el.dataset.confirm = ""; el.textContent = old; }, 4000); return; }
        el.disabled = true;
        const r = await SKAPI.drive.disconnect(token);
        api.toast(r && r.ok ? "已中斷連結。已經存進雲端硬碟的作品不會刪掉" : "沒有成功，請再按一次");
        drive.r = null; drive.check(api, true); api.render(true);
      }
    }
  };

  /* ───── 給 registerTool("sketch", …) 的老師端：控制台的作品牆、底部固定列、投影 ─────
     js/tools/sketch.js 用 Object.assign({ 學生端… }, SKWALL.tool) 接起來。
     控制台和投影每秒重畫一次字串，作品牆是自己管 DOM 的元件，所以這裡只留一個空位（data-skw-host），
     真正的牆放在 live() 裡接上去：整頁重畫時把同一塊搬回來，縮圖不重載、捲到哪裡也不會跑掉。 */
  const mounts = {};
  const hostOf = kind => (typeof document === "undefined" ? null : document.querySelector(`[data-skw-host][data-skw-kind="${kind}"]`));
  function wallOf(p) { const m = mounts.teacher; return m && m.id === p.id && m.root.isConnected ? m : null; }
  function stateOf(p, api) {
    const g = p.scope === "g", seats = g ? api.gids() : api.seats();
    return live.snapshot({ page: p, x: api.PS(p.id), rows: g ? seats.map(n => api.group(p.id, n)).filter(Boolean) : api.people(p.id), seats, absent: g ? [] : (api.st().roster || []) });
  }
  const tool = {
    answerable: true,
    publish: false,              // 公布不走底部的「公布結果」：要先選「挑幾張」或「全班作品牆」，按鈕在作品牆和底部那一列
    reopenKeepsPublished: true,  // 重新開放收件時，投影上公布的作品不用撤下（作品牆可以邊收邊補）
    tally(p, api) {
      const g = p.scope === "g", all = (g ? api.gids() : api.seats()).map(Number);
      const done = (g ? all.filter(n => (api.group(p.id, n) || {}).sent) : api.people(p.id).filter(r => r.sent).map(r => +r.owner.slice(1))).filter(n => all.includes(n));
      return { all, done, empty: g ? "尚未分組" : "還沒有學生" };
    },
    screen(p) { return `<div class="skw-host skw-host-sc" data-skw-host="${E(p.id)}" data-skw-kind="screen"></div>`; },
    controls(p, x, api) {
      return `<div class="t-sec skw-console">${drive.warn(api)}<div class="skw-host" data-skw-host="${E(p.id)}" data-skw-kind="teacher"></div></div>`;
    },
    /* 底部固定列：投影上現在放什麼、公布、撤下、匿名 */
    dock(p, x, api) {
      const st = stateOf(p, api), R = rulesOf(), shown = R.screenWorks(st), zoomed = R.screenZoom(st), n = st.works.length;
      const b = (op, text, o) => `<button data-act="tool" data-op="${op}"${o && o.main ? ' class="main"' : ""}${o && o.off ? " disabled" : ""}${o && o.on !== undefined ? ` aria-pressed="${!!o.on}"` : ""}${o && o.aria ? ` aria-label="${E(o.aria)}"` : ""}>${text}</button>`;
      let r;
      if (st.wall) r = zoomed ? `<span>投影放大中</span>${b("unzoom", "回整面牆", { main: true })}${b("unpub", "撤下")}` : `<span>投影：作品牆</span>${b("unpub", "撤下")}`;
      else if (shown.length) r = `<span>投影：${shown.length} 張</span>${b("unpub", "撤下")}`;
      else if (st.mode === "wall") r = b("askwall", `公布作品牆（${n} 張）`, { main: true, off: !n });
      else r = b("pickgo", "挑作品公布", { main: true, off: !n });
      return r + b("anon", st.anon ? "匿名：開" : "匿名：關", { on: st.anon, aria: "匿名展示，投影上不顯示姓名和座號" });
    },
    async teacherClick(p, el, api) {
      const op = el.dataset.op, h = hostOf("teacher"), box = h && h.closest("details");
      if (box && !box.open && (op === "askwall" || op === "pickgo")) { box.open = true; tool.live(p, api.PS(p.id), api); }
      const m = wallOf(p);
      if (!m) return;
      if (op === "pickgo") { m.handle.op("sel"); const bar = m.root.querySelector(".skw-wall"); if (bar) bar.scrollIntoView({ block: "start", behavior: "smooth" }); return; }
      m.handle.op(op === "askwall" ? "askwall" : op === "unpub" ? "unpub" : op === "unzoom" ? "unzoom" : op === "anon" ? "anon" : "");
    },
    /* 每次控制台、投影重畫或輪詢之後呼叫：把牆接上去、餵最新資料 */
    live(p, x, api) {
      const kind = api.isScreen ? "screen" : "teacher", h = hostOf(kind);
      let m = mounts[kind];
      if (m && m.id !== p.id) { m.handle.destroy(); m.root.remove(); m = mounts[kind] = null; }   // 換到另一題（或另一次臨時畫板）
      if (!h) return;   // 現在這個畫面沒有作品牆（例如切到「分組」分頁）：留著，回來再接上
      if (!m) {
        const el = document.createElement("div");
        el.className = "skw-root";
        h.appendChild(el);
        const store = liveStore(api, p);
        m = mounts[kind] = { id: p.id, root: el, store };
        m.handle = (kind === "screen" ? mountScreen : mountTeacher)(el, store, { embed: true });
      } else {
        m.store.setPage(p);
        if (m.root.parentNode !== h) { h.appendChild(m.root); m.handle.redraw(); }
      }
      m.store.refresh();
      if (kind === "teacher") { m.store.keepOrder(); if (x.open) drive.check(api); }
    }
  };

  const SKWALL = { mountTeacher, mountScreen, live, liveStore, drive, tool };
  root.SKWALL = SKWALL;
  if (typeof module !== "undefined" && module.exports) module.exports = SKWALL;
})(typeof window !== "undefined" ? window : globalThis);
