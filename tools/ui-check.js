/* 開發用：全課程畫面檢查（只在本機示範模式用，不會連到正式資料庫、不會上線）。

   三種畫面都檢查：投影（teacher.html?mode=screen）、老師控制台（teacher.html）、學生平板（index.html）。
   每一堂課、每一頁、每個狀態（還沒開始、作答中、結束、公布、逐張揭曉…）都用示範資料畫一次，找出：
     重疊   不同元素的文字疊在一起（例如封面「今天要做的事」壓到座號格）
     超出   東西跑出畫面（投影：上下左右；平板／手機：左右，會出現橫向捲軸）
     溢出   內容超出外框，蓋到旁邊的東西（只算有文字的）
     切字   overflow:hidden 的框把文字切掉，或自動分頁框（data-pager）裡單獨一項就比框大（輪播的每一批都量）
     小字   投影：換算成 16:9 簡報低於 18pt；平板低於 13px；手機低於 12px
     點擊   平板／手機的按鈕小於 24px（WCAG 2.2 最小點擊範圍）

   用法（Claude Code 的內建瀏覽器或一般瀏覽器的主控台都可以）：
     1. 本機開 http://localhost:PORT/teacher.html（示範模式），載入本檔：
          await import("/tools/ui-check.js?" + Date.now())   或   eval(await (await fetch("/tools/ui-check.js")).text())
     2. await UICheck.prepare()           建立每一堂課的示範課堂、全班登入、每頁模擬作答；回傳 { 課號: { id, code } }
     3. 投影：開 teacher.html?s=課堂id&mode=screen，視窗設成 1920×1080 等，載入本檔後 await UICheck.runTeacher("screen")
        控制台：開 teacher.html?s=課堂id，視窗設成 390×844，await UICheck.runTeacher("console")
        學生：開 index.html?c=代碼&seat=1，視窗設成 1366×768，await UICheck.runStudent()
        只跑某幾頁：runTeacher("screen", { only: "e1-" })
        全部課一次跑：UICheck.runTeacherAll("screen", ids, { only })、UICheck.runStudentAll(ids)（ids 是 prepare 的回傳）
     4. 回傳 { ok, bad: [{ where, page, state, issues }] }；UICheck.summary(結果, "1920x1080") 合併成一題一行。
        UICheck.show(ids, 課號, 頁id, 狀態名, 第幾批) 把某個狀態畫出來（截圖對照用），回傳那個畫面的問題清單。
       最快的跑法（無頭 Chrome，各堂課、各尺寸平行跑，不用自己開分頁）：
        node tools/ui-check-run.cjs            全部；參數見該檔開頭
   判讀：收合的 <details> 裡面、刻意用「…」截斷的字、手機上釘住的按鈕列和捲動內容交疊都不算；
           按鈕列蓋住內容只在「捲到最底還蓋住」時才回報（蓋住）。 */
(function () {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const isScreen = () => document.body.classList.contains("screen");

  // 量測時關掉動畫，量到的才是最後的位置
  if (!document.getElementById("uicheck-style")) {
    const st = document.createElement("style"); st.id = "uicheck-style";
    st.textContent = "*,*::before,*::after{animation:none!important;transition:none!important}";
    document.head.appendChild(st);
  }

  /* ---------- 量測 ---------- */
  const SKIP = ".demo-badge, .demo-box, .toast, [hidden], [aria-hidden=true], svg, #netbar, .sc-overlay[hidden], script, style, noscript";
  const label = el => {
    const c = (el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).slice(0, 2).join(".") : "") || el.tagName.toLowerCase();
    const p = el.parentElement, pc = p && p.className && typeof p.className === "string" ? "." + p.className.trim().split(/\s+/)[0] : p ? p.tagName.toLowerCase() : "";
    return pc + ">" + c;
  };
  const txt = el => (el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 18);
  const visible = el => {
    if (!el.getClientRects().length || el.closest(SKIP)) return false;
    // 收合的 <details> 裡面（標題列 summary 以外）看不到
    // 收合區塊可能一層包一層，每一層都要看
    for (let d = el.parentElement && el.parentElement.closest("details:not([open])"); d; d = d.parentElement && d.parentElement.closest("details:not([open])")) {
      if (![...d.children].some(c => c.tagName === "SUMMARY" && c.contains(el))) return false;
    }
    const cs = getComputedStyle(el);
    return cs.visibility !== "hidden" && +cs.opacity > 0.05 && cs.color !== "rgba(0, 0, 0, 0)";
  };
  // 這個元素在不在某個會捲動或分頁的容器裡（裡面超出不算錯）
  const inScroller = el => {
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      if (a.matches("[data-pager], .clip, .clip2, .meme-crop")) return true;
      const o = getComputedStyle(a); if (/(auto|scroll)/.test(o.overflowY + o.overflowX)) return true;
    }
    return false;
  };
  // 外層刻意用「…」截斷的單行字：超出的部分看不到，不算超出畫面
  const inEllipsis = el => { for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) { const o = getComputedStyle(a); if (o.textOverflow === "ellipsis" && o.overflowX !== "visible") return true; } return false; };
  function textRects(root) {
    const out = [], tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (tw.nextNode()) {
      const n = tw.currentNode; if (!n.nodeValue.trim()) continue;
      const el = n.parentElement; if (!el || !visible(el)) continue;
      const rg = document.createRange(); rg.selectNodeContents(n);
      const fs = parseFloat(getComputedStyle(el).fontSize) * (el.currentCSSZoom || 1);   // 分頁框會用 zoom 縮小單張卡片，字級要算縮小後的
      // 文字框含行距；只取中間約 0.8em 高的字形部分，行距很緊的上下兩行才不會被誤判為重疊
      // 被 overflow 裁掉（例如「…」省略）的部分看不到，不算
      const clips = [];
      for (let a = el; a && a !== document.body; a = a.parentElement) { const o = getComputedStyle(a); if (o.overflowX !== "visible" || o.overflowY !== "visible") clips.push(a.getBoundingClientRect()); }
      for (const r0 of rg.getClientRects()) if (r0.width > 1 && r0.height > 1) {
        const cut = Math.max(0, (r0.height - fs * 0.8) / 2);
        const r = { left: r0.left, right: r0.right, top: r0.top + cut, bottom: r0.bottom - cut };
        clips.forEach(c => { r.left = Math.max(r.left, c.left); r.right = Math.min(r.right, c.right); r.top = Math.max(r.top, c.top); r.bottom = Math.min(r.bottom, c.bottom); });
        if (r.right - r.left > 1 && r.bottom - r.top > 1) out.push({ el, fs, r });
      }
    }
    return out;
  }
  const hit = (a, b, pad) => a.left < b.right - pad && b.left < a.right - pad && a.top < b.bottom - pad && b.top < a.bottom - pad;
  // 兩段文字是不是本來就疊在一起設計的（同一個元素、祖孫關係、或刻意疊放的徽章）
  const related = (a, b) => a === b || a.contains(b) || b.contains(a);
  // 往上找浮動（absolute／fixed／sticky）的祖先；量測範圍的根（投影的 .sc 本身是 fixed）不算
  let ROOT = document.body;
  const layered = el => { for (let a = el; a && a !== ROOT && a !== document.body; a = a.parentElement) { const p = getComputedStyle(a).position; if (p === "absolute" || p === "fixed" || p === "sticky") return a; } return null; };

  // 釘在畫面上的（fixed／sticky）祖先：手機、平板上捲動時內容本來就會從底下經過
  const pinned = el => { for (let a = el; a && a !== document.body; a = a.parentElement) { const p = getComputedStyle(a).position; if (p === "fixed" || p === "sticky") return a; } return null; };

  /* 投影上放不下的清單會自動輪播，畫面上一次只有一批：每一批都翻出來量，問題合在一起，最後翻回原來那一批。
     PAGER、runPagers 是 js/teacher-screen.js 的全域；t 設成 1000 再用 true 呼叫，就只是照 idx 重畫，不會自己往下翻。 */
  function flipTo(idx) { const t = PAGER.t; PAGER.idx = idx; PAGER.t = 1000; runPagers(true); PAGER.t = t; }
  function measure(kind) {
    kind = kind || (isScreen() ? "screen" : document.querySelector("#app .t-wrap, #app .t-head") ? "console" : "student");
    const boxes = kind === "screen" && typeof runPagers === "function" ? [...document.querySelectorAll(".sc [data-pager]")] : [];
    const batches = Math.max(1, ...boxes.map(b => b.dataset.pager === "tail" ? 1 : +b.dataset.pages || 1));
    if (batches < 2) return measureNow(kind);
    const now = PAGER.idx, issues = [];
    try {
      for (let n = 0; n < batches; n++) {
        flipTo(Object.fromEntries(boxes.map((_, i) => [i, n])));
        measureNow(kind).forEach(x => { if (!issues.some(i => i.type === x.type && i.msg === x.msg)) issues.push(x); });
      }
    } finally { flipTo(now); }
    return issues;
  }
  function measureNow(kind) {
    const root = kind === "screen" ? document.querySelector(".sc") || document.body : document.getElementById("app") || document.body;
    ROOT = root;
    const W = innerWidth, H = innerHeight, issues = [];
    const add = (type, msg) => { if (!issues.some(i => i.type === type && i.msg === msg)) issues.push({ type, msg }); };
    const tr = textRects(root);

    // 重疊：不同元素的文字框互相壓到
    for (let i = 0; i < tr.length; i++) for (let j = i + 1; j < tr.length; j++) {
      const A = tr[i], B = tr[j];
      if (related(A.el, B.el) || !hit(A.r, B.r, 2)) continue;
      const la = layered(A.el), lb = layered(B.el);
      if (la && la === lb) continue;            // 同一個浮動徽章裡面
      if (kind !== "screen" && pinned(A.el) !== pinned(B.el)) continue;  // 釘住的按鈕列和捲動中的內容
      if (inScroller(A.el) !== inScroller(B.el)) { /* 一個在捲動區裡被蓋住也算 */ }
      add("重疊", `${label(A.el)}「${txt(A.el)}」× ${label(B.el)}`);
    }

    // 重疊：文字被別的色塊（有底色或框線的元素，例如座號格）壓到，或壓到別人的色塊
    const boxes = [];
    root.querySelectorAll("*").forEach(el => {
      if (!visible(el)) return;
      const cs = getComputedStyle(el), r = el.getBoundingClientRect();
      if (r.width * r.height > W * H * 0.4 || r.width < 4 || r.height < 4) return;
      const bg = cs.backgroundColor.match(/[\d.]+/g), alpha = bg ? (bg.length > 3 ? +bg[3] : 1) : 0;
      if (alpha > 0.15 || cs.backgroundImage !== "none" || parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth) > 0) boxes.push({ el, r });
    });
    for (const A of tr) for (const B of boxes) {
      if (related(A.el, B.el) || !hit(A.r, B.r, 2)) continue;
      const la = layered(A.el), lb = layered(B.el);
      if (la && la === lb) continue;
      if (kind !== "screen" && pinned(A.el) !== pinned(B.el)) continue;
      add("重疊", `${label(A.el)}「${txt(A.el)}」壓到 ${label(B.el)} 的色塊`);
    }

    // 被蓋住：捲到最底，內容還是被釘住的按鈕列擋住（頁面底部留白不夠）
    if (kind !== "screen") {
      const bars = [...root.querySelectorAll("*")].filter(el => visible(el) && getComputedStyle(el).position === "fixed" && el.getBoundingClientRect().height < H * 0.5);
      if (bars.length) {
        const y0 = scrollY; scrollTo(0, document.documentElement.scrollHeight);
        const br = bars.map(b => ({ b, r: b.getBoundingClientRect() }));
        for (const A of textRects(root)) {
          if (pinned(A.el)) continue;
          const B = br.find(x => !x.b.contains(A.el) && hit(A.r, x.r, 2));
          if (B) add("蓋住", `捲到最底，${label(A.el)}「${txt(A.el)}」還被 ${label(B.b)} 蓋住`);
        }
        scrollTo(0, y0);
      }
    }

    // 超出畫面
    root.querySelectorAll("*").forEach(el => {
      if (!visible(el) || inScroller(el) || inEllipsis(el)) return;
      const r = el.getBoundingClientRect(); if (!r.width || !r.height) return;
      if (r.right > W + 1.5 || r.left < -1.5) add("超出", `${label(el)} 左右超出 ${Math.round(Math.max(r.right - W, -r.left))}px「${txt(el)}」`);
      if (kind === "screen" && (r.bottom > H + 1.5 || r.top < -1.5)) add("超出", `${label(el)} 上下超出 ${Math.round(Math.max(r.bottom - H, -r.top))}px「${txt(el)}」`);
    });
    if (kind !== "screen" && document.documentElement.scrollWidth > W + 1) add("超出", `整頁有橫向捲軸（寬 ${document.documentElement.scrollWidth}px > ${W}px）`);

    // 溢出：有文字的元素超出外框（外框沒有捲動、沒有刻意裁切）
    root.querySelectorAll("*").forEach(el => {
      if (!visible(el) || !txt(el) || inScroller(el) || layered(el)) return;
      const p = el.parentElement; if (!p || p === document.body || !visible(p)) return;
      const r = el.getBoundingClientRect(), pr = p.getBoundingClientRect();
      const d = Math.max(r.bottom - pr.bottom, r.right - pr.right);
      if (d > 8 && getComputedStyle(p).overflow === "visible" && getComputedStyle(p).display !== "inline") add("溢出", `${label(el)} 超出 ${label(p)} ${Math.round(d)}px「${txt(el)}」`);
    });

    // 切字：overflow:hidden 的框裡面文字被切掉
    root.querySelectorAll("*").forEach(el => {
      if (!visible(el) || el.matches("[data-pager], .clip, .clip2, .sc, .meme-crop, img") || inScroller(el)) return;
      const o = getComputedStyle(el); if (!/(hidden|clip)/.test(o.overflowY + o.overflowX)) return;
      if (o.textOverflow === "ellipsis" || +o.webkitLineClamp > 0) return;   // 刻意用「…」截斷
      if ((el.scrollHeight > el.clientHeight + 3 || el.scrollWidth > el.clientWidth + 3) && txt(el)) add("切字", `${label(el)} 內容被切 ${Math.max(el.scrollHeight - el.clientHeight, el.scrollWidth - el.clientWidth)}px「${txt(el)}」`);
    });

    // 自動分頁框：輪播會把放不下的項目換到下一批，但單獨一項就比框高（或寬）時，還是會被切掉
    root.querySelectorAll("[data-pager]").forEach(box => {
      if (!visible(box)) return;
      const b = box.getBoundingClientRect();
      [...box.children].forEach(c => {
        if (!visible(c) || !txt(c) || getComputedStyle(c).position === "absolute") return;
        const r = c.getBoundingClientRect(), d = Math.max(r.bottom - b.bottom, r.right - b.right);
        if (d > 3) add("切字", `${label(c)} 比分頁框大 ${Math.round(d)}px「${txt(c)}」`);
      });
    });

    // 小字
    const small = {};
    tr.forEach(({ el, fs }) => {
      if (el.closest(".sc-foot, .qr, .seatgrid-t, .sc-seats, .cv-seats .sc-seats")) return;
      const v = kind === "screen" ? fs / H * 540 : fs, lim = kind === "screen" ? 17.9 : kind === "student" ? 13 : 12;
      if (v < lim) { const k = label(el); small[k] = Math.min(small[k] || 99, Math.round(v * 10) / 10); }
    });
    Object.entries(small).forEach(([k, v]) => add("小字", `${k} ${v}${kind === "screen" ? "pt" : "px"}`));

    // 點擊範圍（平板、手機）
    if (kind !== "screen") root.querySelectorAll("button, a[href], input:not([type=hidden]), select, textarea, [data-act]").forEach(el => {
      if (!visible(el) || el.disabled) return;
      // 包在 <label> 裡的勾選框、單選鈕：整行文字都能點，量 label
      const lab = el.matches("input[type=checkbox], input[type=radio]") && el.closest("label");
      const r = (lab || el).getBoundingClientRect();
      if ((r.height < 24 || r.width < 24) && !el.closest("p, li, .small")) add("點擊", `${label(el)} 只有 ${Math.round(r.width)}×${Math.round(r.height)}px「${txt(el) || el.getAttribute("aria-label") || ""}」`);
    });
    return issues;
  }

  /* ---------- 每一頁要畫哪些狀態 ---------- */
  function steps(p) {
    const tool = typeof toolOf === "function" && toolOf(p);
    if (tool && tool.steps) { const r = tool.steps(p, {}); return (r && r.total) || 0; }   // 外掛的講解頁：每一張卡都看
    if (p.slides) return p.slides.length - 1;
    if (p.type === "reveal" && p.rows) return p.rows.length;
    if (p.intro3) return p.intro3.length + (p.lines || []).length;
    if (p.story) return p.lines.length - 1;
    if (p.pair) return p.pair.length + (p.imgFirst ? 1 : 0);
    if (p.lines) return p.lines.length;
    return 0;
  }
  function states(p) {
    const tool = typeof toolOf === "function" && toolOf(p);
    const ans = typeof answerable === "function" && answerable(p);
    const s = [["還沒開始", {}]];
    if (ans) { s.push(["作答中", { open: true, openedAt: Date.now() - 60000 }]); s.push(["結束作答", { open: false, ended: true }]); }
    const pub = ["vote", "sort", "judge", "tricolor"].includes(p.type) || (tool && tool.publish);
    if (pub) s.push(["公布", { published: true, ended: true, answer: p.options && p.options[1], why: "示範：公布的說明文字。", answers: p.rows && p.type === "judge" ? p.rows.map((_, i) => ({ v: ["對", "錯", "籠統"][i % 3], to: "概念發展", why: "示範說明" })) : undefined }]);
    const n = steps(p);
    for (let i = 1; i <= n; i++) if (n <= 12 || (tool && tool.steps) || i === 1 || i === n || i % 3 === 0) s.push(["第 " + i + " 步", { step: i, open: ans || undefined }]);
    if (p.type === "glove") { s.push(["重來", { round: 1, phase: "reset", ended: true }]); s.push(["第二輪公布", { round: 2, phase: "r2", ended: true, published: true }]); }
    if (p.panels) s.push(["第二格", { open: true, panel: 1 }]);
    if (p.revealImg) s.push(["揭曉圖", { open: true, reveal2: true }]);
    if (p.type === "form" || p.type === "pickone") s.push(["聚焦", { open: true, focus: 2 }]);
    if (p.type === "cards") s.push(["第二段", { open: true, seg: 2 }]);
    if (tool) {   // 外掛常用的額外狀態：聚焦某一組、示範、公布後
      if (/x\.focus/.test(String(tool.screen))) s.push(["聚焦第 2 組", { open: true, focus: 2 }]);
      if (/x\.demo/.test(String(tool.screen))) s.push(["示範", { open: true, demo: true }]);
    }
    return s;
  }

  /* ---------- 準備示範資料 ---------- */
  async function prepare(opt) {
    opt = opt || {};
    const out = {}, groups = {};
    for (let i = 1; i <= 30; i++) groups[i] = Math.min(8, Math.ceil(i / 4));   // 30 人 8 組，最滿的情況
    for (const k of Object.keys(LESSON_BUNDLE).map(Number)) {
      if (opt.only && !opt.only.includes(k)) continue;
      if (!await CourseLoader.ensure(k)) throw new Error("教材載入失敗 " + k);
      const L = LESSONS[k], roles = buildRoles(groups, k);
      const r = await rpc("lesson_create", { p_token: "demo", p_lesson: k, p_label: "九年 16 班", p_seats: 30, p_groups: groups, p_reps: roles.reps, p_ai: roles.ai,
        p_state: { page: L.pages[0].id, pages: {}, classKey: "UICHECK" + k, products: { 1: "水壺", 2: "書包", 3: "遊戲手把", 4: "雨傘", 5: "鉛筆盒", 6: "耳機", 7: "水壺", 8: "書包" } } });
      window.DEMO_SIM.fill(r.id);
      out[k] = { id: r.id, code: r.code, title: L.title };
    }
    return out;
  }

  /* ---------- 把某個狀態畫出來 ---------- */
  async function setState(sid, pageId, ps) {
    const r = await rpc("lesson_teacher_poll", { p_token: "demo", p_id: sid, p_with_private: false });
    const st = JSON.parse(JSON.stringify(r.session.state || {}));
    st.page = pageId; st.pages = st.pages || {}; st.pages[pageId] = JSON.parse(JSON.stringify(ps || {}));
    await rpc("lesson_teacher_update", { p_token: "demo", p_id: sid, p_rev: null, p_state: st });
  }
  async function showTeacher(pageId, ps, tab) {
    await setState(T.sid, pageId, ps);
    if (tab) T.tab = tab;
    await refresh(true); clearTimeout(pollT);   // 檢查時停掉輪詢（pollT 是 teacher.js 的全域）
    render(true); await sleep(80);
  }

  async function runTeacher(kind, opt) {
    opt = opt || {};
    const want = kind === "screen";
    T.mode = want ? "screen" : "console"; T.phase = T.mode; document.body.classList.toggle("screen", want);
    const L = LESSONS[T.session.lesson], bad = []; let ok = 0;
    for (const p of L.pages) {
      if (opt.only && !p.id.startsWith(opt.only)) continue;
      // 控制台多看一個狀態：投影有分頁時，底部會多一列翻頁按鈕
      const list = states(p).concat(want ? [] : [["投影分頁", { open: typeof answerable === "function" && answerable(p), paged: true, pager: { hold: true, move: 0 } }]]);
      for (const [name, ps] of list) {
        let issues;
        try { await showTeacher(p.id, ps, "class"); issues = measure(kind); } catch (e) { issues = [{ type: "錯誤", msg: e.message }]; }
        if (issues.length) bad.push({ where: kind, lesson: T.session.lesson, page: p.id, state: name, issues }); else ok++;
      }
    }
    if (!want) for (const tab of ["groups", "login", "data"]) {   // 控制台其他分頁
      await showTeacher(L.pages[0].id, {}, tab);
      const issues = measure("console"); if (issues.length) bad.push({ where: "console", lesson: T.session.lesson, page: "分頁:" + tab, state: "", issues }); else ok++;
      T.tab = "class";
    }
    return { ok, bad };
  }

  /* 學生：同一台平板依序看每一頁。小組頁看兩次（代表／一般組員）；作答中也看「自己還沒作答」的空白表單 */
  async function runStudent(opt) {
    opt = opt || {};
    clearTimeout(pollTimer); schedule = () => {};   // student.js 的全域
    const dbKey = "pdc-demo-db", dev = LS.get("lesson-device", null);
    const db0 = JSON.parse(localStorage.getItem(dbKey)), s0 = db0.sessions.find(x => x.code === CODE && x.active);
    const L = LESSONS[s0.lesson], bad = []; let ok = 0;
    const asSeat = (seat, clearMine, page) => {
      const db = JSON.parse(localStorage.getItem(dbKey));
      db.devices.forEach(d => { if (d.session_id === s0.id && d.seat === seat && d.device !== dev && d.status === "active") d.status = "revoked"; });
      const d = db.devices.find(x => x.session_id === s0.id && x.device === dev); d.seat = seat; d.status = "active";
      if (clearMine) db.responses = db.responses.filter(r => !(r.session_id === s0.id && r.page === page && (r.owner === "p" + seat || r.owner === "g" + s0.groups[seat])));
      localStorage.setItem(dbKey, JSON.stringify(db));
    };
    const snapshot = localStorage.getItem(dbKey);
    for (const p of L.pages) {
      if (opt.only && !p.id.startsWith(opt.only)) continue;
      const rep = p.scope === "g" ? (s0.reps[p.slot] || {})[1] || (s0.ai_ops || {})[1] || 1 : 1;
      const who = p.scope === "g" ? [["代表", rep], ["組員", Object.keys(s0.groups).map(Number).find(x => +s0.groups[x] === 1 && x !== rep)]] : [["", 1]];
      for (const [name, ps] of states(p)) for (const [role, seat] of who) for (const fresh of ps.open ? [false, true] : [false]) {
        localStorage.setItem(dbKey, snapshot);
        asSeat(seat, fresh, p.id);
        await setState(s0.id, p.id, ps);
        let issues;
        try { clearStudent(); S.phase = "loading"; await poll(); clearTimeout(pollTimer); render(true); await sleep(80); issues = measure("student"); } catch (e) { issues = [{ type: "錯誤", msg: e.message }]; }
        const st = name + (role ? "・" + role : "") + (fresh ? "・空白表單" : "");
        if (issues.length) bad.push({ where: "student", lesson: s0.lesson, page: p.id, state: st, issues }); else ok++;
      }
    }
    localStorage.setItem(dbKey, snapshot);
    return { ok, bad };
  }

  /* 一個分頁依序跑很多堂課：ids = UICheck.prepare() 的結果 */
  async function runTeacherAll(kind, ids, opt) {
    const all = { ok: 0, bad: [] };
    for (const k of Object.keys(ids)) {
      if (opt && opt.lessons && !opt.lessons.includes(+k)) continue;
      T.sid = ids[k].id; T.session = null; T.tab = "class";
      await refresh(true);
      const r = await runTeacher(kind, opt); all.ok += r.ok; all.bad.push(...r.bad);
    }
    return all;
  }
  async function runStudentAll(ids, opt) {
    const all = { ok: 0, bad: [] }, dev = LS.get("lesson-device", null);
    for (const k of Object.keys(ids)) {
      if (opt && opt.lessons && !opt.lessons.includes(+k)) continue;
      CODE = ids[k].code; KEY = "";
      await rpc("lesson_join", { p_code: CODE, p_seat: 1, p_device: dev });
      const r = await runStudent(opt); all.ok += r.ok; all.bad.push(...r.bad);
    }
    return all;
  }
  /* 同一種問題在同一頁的很多個狀態都出現時，合併成一行 */
  function summary(res, size) {
    const m = new Map();
    res.bad.forEach(b => b.issues.forEach(i => {
      const k = [b.where, b.lesson, b.page, i.type, i.msg].join("|");
      if (!m.has(k)) m.set(k, { size, where: b.where, lesson: b.lesson, page: b.page, type: i.type, msg: i.msg, states: [] });
      m.get(k).states.push(b.state);
    }));
    return [...m.values()];
  }

  /* 把結果整理成一行一個問題，方便貼進報告 */
  function report(res, size) {
    const lines = [];
    res.bad.forEach(b => b.issues.forEach(i => lines.push([size || "", b.where, b.lesson, b.page, b.state, i.type, i.msg].join("\t"))));
    return { ok: res.ok, badStates: res.bad.length, lines };
  }

  /* 把某堂課某一頁的某個狀態畫出來（截圖對照用）；batch 是輪播的第幾批，從 1 算，不寫就是第 1 批 */
  async function show(ids, lesson, pageId, stateName, batch) {
    if (T.sid !== ids[lesson].id) { T.sid = ids[lesson].id; T.session = null; await refresh(true); }
    const p = pageById(+lesson, pageId), st = states(p).find(x => x[0] === (stateName || "還沒開始")) || states(p)[0];
    await showTeacher(pageId, st[1], "class");
    if (batch) flipTo(Object.fromEntries([...document.querySelectorAll(".sc [data-pager]")].map((_, i) => [i, batch - 1])));
    return measure();
  }
  window.UICheck = { show, measure, states, prepare, runTeacher, runStudent, runTeacherAll, runStudentAll, report, summary, showTeacher, setState };
})();
