/* 講解頁（type: "lesson"）：取代原本的簡報截圖。一頁講解 = 一組「卡」，一張卡 = 投影的一個畫面。
   老師按「下一步」（或投影上按 →／PageDown／簡報筆）：同一張卡裡的內容一段一段揭曉，揭曉完才換到下一張卡。

   p.cards = [卡, ...]。每張卡都有 kind，其餘欄位依 kind 而定；中英文一律寫成 { en, zh }（zh 可省略）。
   共用欄位（每種卡都可以加）：
     head: { en, zh }          卡的標題（大字）
     say:  [{ en, zh }, ...]   這張卡要練的英文句子：學生平板可以點 🔊 聽；投影右下角也有 🔊
     note: "..."               只在老師控制台顯示的提示（怎麼帶、要問什麼）

   kind：
     cover    { num: "01", en, zh, sub }                                節的封面
     points   { items: [{ icon, en, zh }], reveal: true }               條列（reveal: 一條一條揭曉）
     big      { icon, en, zh }                                          一句重點，置中大字
     vs       { left: { icon, en, zh, lines: [{en,zh}] }, right: {…}, reveal: true }
                                                                        左右對照；reveal: 先出兩個標題，再一起揭曉說明
     flow     { items: [{ icon, en, zh }], reveal: true }               A → B → C 流程
     quiz     { options: ["Primary", "Secondary"], items: [{ icon, en, zh, ans: "Primary", say: {en,zh} }] }
                                                                        先問再揭曉：每按一次揭曉一題的答案（並念出 say）
     youtube  { yt: "影片 ID", start: 秒, end: 秒, cc: true, ask: [{en,zh}], music: true, noembed: true, label }
                                                                        投影上直接播放這一段；noembed：上傳者不允許嵌入，只給開啟按鈕
     photo    { src: "img/…", steps: [{ en, zh }], caption: {en,zh}, table: { cols: [..], rows: [[..]] } }
                                                                        照片在左、步驟（或材料表）在右
     gallery  { items: [{ src, en, zh }] }                              2–4 張照片並排
     table    { cols: [{en,zh}|"..."], rows: [["..", ".."]] }           表格
     html     { html: "…", reveal: n }                                  自訂內容（SVG 圖解等）。要逐步出現的元素加
                                                                        class="ls-r" data-r="1…n"，第 k 步出現 data-r=k 的元素
     end      { en: "That's All for Today.", zh }                       收尾
*/
(function () {
  const bi = (o, cls) => o ? TT.bi(o.en, o.zh, cls) : "";
  const spk = (o, cls) => o && o.en ? `<button class="ls-spk ${cls || ""}" data-act="toolsay" data-text="${esc(o.en)}" aria-label="播放：${esc(o.en)}" title="播放英文">🔊</button>` : "";
  const ytThumb = id => `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`;
  const ytWatch = c => `https://www.youtube.com/watch?v=${encodeURIComponent(c.yt)}${c.start ? `&t=${c.start}s` : ""}`;
  const ytAlt = c => `影片：${c.label || (c.head && (c.head.zh || c.head.en)) || "YouTube"}`;
  const mmss = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  const seg = c => c.start || c.end ? `${mmss(c.start || 0)}${c.end ? `–${mmss(c.end)}` : " 起"}` : "全片";

  /* 每種卡有幾個揭曉步驟（不含「出現這張卡」本身） */
  function reveals(c) {
    switch (c.kind) {
      case "points": case "flow": return c.reveal ? c.items.length : 0;
      case "vs": return c.reveal ? 1 : 0;
      case "quiz": return c.items.length;
      case "html": return c.reveal || 0;
      default: return 0;
    }
  }
  /* 把整頁攤平成步驟：第 n 步 = [第幾張卡, 揭曉到第幾段] */
  const FLAT = new WeakMap();
  function flat(p) {
    if (!FLAT.has(p)) { const a = []; p.cards.forEach((c, ci) => { for (let r = 0; r <= reveals(c); r++) a.push([ci, r]); }); FLAT.set(p, a); }
    return FLAT.get(p);
  }
  function at(p, step) { const a = flat(p); return a[Math.max(0, Math.min(a.length - 1, step || 0))]; }
  const cardTitle = c => (c.kind === "youtube" ? `▶ ${(c.head && c.head.en) || c.label || "影片"}` : "")
    || (c.head && (c.head.en || c.head.zh))
    || (c.kind === "cover" ? `${c.num ? c.num + " " : ""}${c.en}` : c.kind === "vs" ? `${c.left.en} vs. ${c.right.en}`
      : c.kind === "points" || c.kind === "flow" || c.kind === "quiz" || c.kind === "gallery" ? (c.items[0] && c.items[0].en) || c.kind
      : c.kind === "photo" ? (c.caption && c.caption.en) || (c.steps && c.steps[0] && c.steps[0].en) || "Photo" : c.en || c.kind);

  /* ---------- 投影 ---------- */
  const on = (k, r) => k <= r ? ` on${k === r ? " fresh" : ""}` : "";
  function screenCard(c, r, isScreen, pageTitle) {
    const dupHead = c.head && pageTitle && c.head.en && String(pageTitle).startsWith(c.head.en);
    const head = c.head && !dupHead ? `<h2 class="ls-head">${esc(c.head.en || "")}${c.head.zh ? `<small>${esc(c.head.zh)}</small>` : ""}</h2>` : "";
    let body = "";
    switch (c.kind) {
      case "cover":
        return `<div class="ls-cover">${c.num ? `<div class="ls-num">${esc(c.num)}</div>` : ""}<div class="ls-cover-t"><h2>${esc(c.en)}</h2>${c.zh ? `<p class="zh">${esc(c.zh)}</p>` : ""}${c.sub ? `<p class="sub">${esc(c.sub)}</p>` : ""}</div>${hills()}</div>`;
      case "end":
        return `<div class="ls-cover ls-endc"><div class="ls-cover-t"><h2>${esc(c.en || "That's All for Today.")}</h2>${c.zh ? `<p class="zh">${esc(c.zh)}</p>` : ""}</div>${hills()}</div>`;
      case "points":
        body = `<ul class="ls-points">${c.items.map((it, i) => `<li class="ls-r${c.reveal ? on(i + 1, r) : " on"}">${it.icon ? `<span class="ic">${it.icon}</span>` : ""}<span class="tx">${bi(it)}</span>${spk(it)}</li>`).join("")}</ul>`; break;
      case "big":
        body = `<div class="ls-big">${c.icon ? `<div class="ic">${c.icon}</div>` : ""}<p class="en">${esc(c.en)}${spk(c)}</p>${c.zh ? `<p class="zh">${esc(c.zh)}</p>` : ""}</div>`; break;
      case "vs": {
        const side = (s, cls) => `<div class="ls-side ${cls}">${s.icon ? `<div class="ic">${s.icon}</div>` : ""}<h3>${esc(s.en)}</h3>${s.zh ? `<p class="zh">${esc(s.zh)}</p>` : ""}${(s.lines || []).map(l => `<p class="ln ls-r${c.reveal ? on(1, r) : " on"}">${bi(l)}${spk(l)}</p>`).join("")}</div>`;
        body = `<div class="ls-vs">${side(c.left, "a")}<div class="ls-vsmark">VS.</div>${side(c.right, "b")}</div>`; break;
      }
      case "flow":
        body = `<div class="ls-flow">${c.items.map((it, i) => `${i ? `<span class="arr ls-r${c.reveal ? on(i + 1, r) : " on"}">→</span>` : ""}<div class="node ls-r${c.reveal ? on(i + 1, r) : " on"}">${it.icon ? `<div class="ic">${it.icon}</div>` : ""}${bi(it)}</div>`).join("")}</div>`; break;
      case "quiz":
        body = `<div class="ls-quiz">${c.items.map((it, i) => { const shown = i + 1 <= r; return `<div class="q ${shown ? "done" + (i + 1 === r ? " fresh" : "") : ""}"><div class="ic">${it.icon || ""}</div><div class="nm">${bi(it)}</div><div class="ans">${shown ? `<b class="tag t${(c.options || []).indexOf(it.ans)}">${esc(it.ans)}</b>${it.say ? `<span class="say">${esc(it.say.en)}${spk(it.say)}</span>` : ""}` : `<span class="opts">${(c.options || []).map(o => esc(o)).join(" <i>or</i> ")} ?</span>`}</div></div>`; }).join("")}</div>`; break;
      case "youtube":
        body = `<div class="ls-yt">${c.noembed || !isScreen
          ? `<a class="ls-yt-thumb" href="${esc(ytWatch(c))}" target="_blank" rel="noopener"><img src="${esc(ytThumb(c.yt))}" alt="${esc(ytAlt(c))}"><span class="play">▶</span>${c.noembed ? `<span class="why">這支影片的上傳者不允許嵌入，按這裡在 YouTube 開啟</span>` : ""}</a>`
          : `<div class="ls-yt-slot" data-yt="${esc(c.yt)}"><img src="${esc(ytThumb(c.yt))}" alt="${esc(ytAlt(c))}"></div>`}
          ${(c.ask || []).length ? `<div class="ls-ask">${c.music ? `<div class="note">♪</div>` : ""}${c.ask.map(a => `<p>${bi(a)}${spk(a)}</p>`).join("")}</div>` : ""}</div>`; break;
      case "photo":
        body = `<div class="ls-photo"><figure><img src="${esc(c.src)}" alt="${esc((c.caption && c.caption.zh) || "")}">${c.caption ? `<figcaption>${bi(c.caption)}</figcaption>` : ""}</figure>${c.steps || c.table ? `<div class="side">${c.steps ? `<ol class="ls-steps">${c.steps.map(s => `<li>${bi(s)}${spk(s)}</li>`).join("")}</ol>` : ""}${c.table ? table(c.table) : ""}</div>` : ""}</div>`; break;
      case "gallery":
        body = `<div class="ls-gallery n${c.items.length}">${c.items.map(it => `<figure><img src="${esc(it.src)}" alt="${esc(it.zh || "")}">${it.en || it.zh ? `<figcaption>${bi(it)}</figcaption>` : ""}</figure>`).join("")}</div>`; break;
      case "table":
        body = table(c); break;
      case "html":
        body = `<div class="ls-html">${String(c.html).replace(/class="ls-r" data-r="(\d+)"/g, (m, k) => `class="ls-r${on(+k, r)}" data-r="${k}"`)}</div>`; break;
    }
    return `<div class="ls-card ls-k-${c.kind}">${head}<div class="ls-body">${body}</div></div>`;
  }
  function table(t) {
    const cell = v => typeof v === "object" && v ? bi(v) : esc(String(v));
    return `<table class="ls-table">${t.cols ? `<thead><tr>${t.cols.map(v => `<th>${cell(v)}</th>`).join("")}</tr></thead>` : ""}<tbody>${t.rows.map(row => `<tr>${row.map(v => `<td>${cell(v)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  }
  /* 封面底部的山丘與風車（取代原簡報範本的插圖） */
  function hills() {
    return `<svg class="ls-hills" viewBox="0 0 1200 220" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 150 C200 70 380 90 560 140 C760 195 960 90 1200 120 L1200 220 L0 220Z" fill="#BFD9C6"/>
      <path d="M0 185 C240 130 470 160 700 190 C900 215 1060 160 1200 170 L1200 220 L0 220Z" fill="#7FB394"/>
      <g class="ls-mill" transform="translate(930 52)"><line x1="0" y1="0" x2="0" y2="90" stroke="#fff" stroke-width="5"/><g class="bl"><path d="M0 0 L-6 -46 L6 -46Z M0 0 L42 20 L36 30Z M0 0 L-36 30 L-42 20Z" fill="#fff"/></g><circle r="6" fill="#fff"/></g>
      <g class="ls-mill s" transform="translate(1040 78) scale(.7)"><line x1="0" y1="0" x2="0" y2="90" stroke="#fff" stroke-width="5"/><g class="bl"><path d="M0 0 L-6 -46 L6 -46Z M0 0 L42 20 L36 30Z M0 0 L-36 30 L-42 20Z" fill="#fff"/></g><circle r="6" fill="#fff"/></g>
    </svg>`;
  }

  /* ---------- 投影上的 YouTube：放在畫面上方一層，投影重畫時不會從頭播 ---------- */
  const YT = { el: null, key: "", cmd: 0, timer: 0, card: null, failed: {} };
  function ytSrc(c) {
    const q = new URLSearchParams({ rel: "0", modestbranding: "1", playsinline: "1", enablejsapi: "1", hl: "zh-TW" });
    if (c.start) q.set("start", String(c.start));
    if (c.end) q.set("end", String(c.end));
    if (c.cc) q.set("cc_load_policy", "1");
    try { q.set("origin", location.origin); } catch (e) {}
    return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(c.yt)}?${q}`;
  }
  function ytClear() { if (YT.el) { YT.el.remove(); YT.el = null; YT.key = ""; YT.card = null; } }
  function ytPlace() {
    const slot = document.querySelector(".ls-yt-slot");
    if (!slot || !YT.el) return ytClear();
    const r = slot.getBoundingClientRect();
    Object.assign(YT.el.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" });
  }
  /* 影片擁有者不允許在別的網站播放（錯誤 101／150／153 等）：改成縮圖＋「在 YouTube 開啟」，直接跳到開始秒數 */
  function ytFallback(c) {
    const a = document.createElement("a");
    a.className = "ls-yt-fail"; a.href = ytWatch(c); a.target = "_blank"; a.rel = "noopener";
    a.innerHTML = `<img src="${esc(ytThumb(c.yt))}" alt="${esc(ytAlt(c))}"><span class="play">▶</span><span class="why">這支影片不能在網站裡播放，按這裡在 YouTube 開啟${c.start ? `（從 ${mmss(c.start)} 開始）` : ""}</span>`;
    return a;
  }
  function ytMount(c) {
    const key = `${c.yt}:${c.start || 0}:${c.end || ""}`;
    if (YT.key !== key) {
      ytClear();
      let el;
      if (YT.failed[c.yt]) el = ytFallback(c);
      else {
        el = document.createElement("iframe");
        el.className = "ls-yt-frame"; el.src = ytSrc(c); el.title = c.label || "YouTube";
        el.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen"; el.allowFullscreen = true;
        el.referrerPolicy = "strict-origin-when-cross-origin";
        // 跟播放器要狀態回報（onError 才收得到）
        el.addEventListener("load", () => { let n = 0; const ping = () => { if (YT.el !== el || ++n > 20) return clearInterval(t); try { el.contentWindow.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*"); } catch (e) {} }; const t = setInterval(ping, 500); ping(); });
      }
      el.classList.add("ls-yt-layer");
      document.body.appendChild(el); YT.el = el; YT.key = key; YT.card = c;
    }
    ytPlace();
    if (!YT.timer) YT.timer = setInterval(() => { if (!document.querySelector(".ls-yt-slot")) { ytClear(); clearInterval(YT.timer); YT.timer = 0; } else ytPlace(); }, 400);
  }
  if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("message", e => {
    if (!YT.el || YT.el.tagName !== "IFRAME" || e.source !== YT.el.contentWindow) return;
    let d; try { d = typeof e.data === "string" ? JSON.parse(e.data) : e.data; } catch (_) { return; }
    if (!d || d.event !== "onError") return;
    const c = YT.card; if (!c) return;
    YT.failed[c.yt] = d.info || true;
    const k = YT.key; ytClear(); ytMount(c); YT.key = k;
  });
  function ytCommand(cmd) {
    if (!YT.el || YT.el.tagName !== "IFRAME" || !YT.el.contentWindow) return;
    const send = (func, args) => YT.el.contentWindow.postMessage(JSON.stringify({ event: "command", func, args: args || [] }), "*");
    if (cmd === "restart") { send("seekTo", [YT.key.split(":")[1] * 1 || 0, true]); send("playVideo"); }
    else send(cmd === "pause" ? "pauseVideo" : "playVideo");
  }

  /* 學生平板上的一張卡，揭曉到第 r 段 */
  function studentCard(c, r) {
    let h = c.head ? `<h2 class="ls-s-head">${bi(c.head)}</h2>` : "";
    const line = (o, shown) => shown === false ? "" : `<div class="ls-s-line">${TT.speakBtn(o.en, "")}<span>${bi(o)}</span></div>`;
    switch (c.kind) {
      case "cover": case "end": h += `<div class="ls-s-cover">${c.num ? `<b>${esc(c.num)}</b>` : ""}${bi(c)}</div>`; break;
      case "points": h += c.items.map((it, i) => line(it, !c.reveal || i + 1 <= r)).join(""); break;
      case "big": h += line(c); break;
      case "vs": h += [c.left, c.right].map(s => `<div class="ls-s-side"><h3>${s.icon || ""} ${bi(s)}</h3>${(s.lines || []).map(l => line(l, !c.reveal || r >= 1)).join("")}</div>`).join(""); break;
      case "flow": h += `<div class="ls-s-flow">${c.items.filter((it, i) => !c.reveal || i + 1 <= r).map(it => `<span>${it.icon || ""} ${bi(it)}</span>`).join("<i>→</i>")}</div>`; break;
      case "quiz": h += c.items.map((it, i) => `<div class="ls-s-q"><span class="ic">${it.icon || ""}</span>${bi(it)}<b>${i + 1 <= r ? esc(it.ans) : "?"}</b></div>${i + 1 <= r && it.say ? line(it.say) : ""}`).join(""); break;
      case "youtube": h += `<p class="ls-s-watch">📺 ${TT.bi("Watch the video on the screen.", "看投影上的影片")}</p>${(c.ask || []).map(a => line(a)).join("")}`; break;
      case "photo": h += `<img class="ls-s-img" src="${esc(c.src)}"${imgSize(c.src)} loading="lazy" decoding="async" alt="${esc((c.caption && c.caption.zh) || "")}">${(c.steps || []).map(s => line(s)).join("")}${c.table ? table(c.table) : ""}`; break;
      case "gallery": h += c.items.map(it => `<figure class="ls-s-fig"><img class="ls-s-img" src="${esc(it.src)}"${imgSize(it.src)} loading="lazy" decoding="async" alt="${esc(it.zh || "")}">${it.en || it.zh ? `<figcaption>${bi(it)}</figcaption>` : ""}</figure>`).join(""); break;
      case "table": h += table(c); break;
      case "html": h += c.student ? c.student : `<p class="small muted">看投影上的圖。</p>`; break;
    }
    if (c.say) h += `<div class="ls-s-say"><span class="small muted">Say it 跟著說</span>${c.say.map(s => line(s)).join("")}</div>`;
    return `<div class="ls-s">${h}</div>`;
  }

  registerTool("lesson", {
    steps(p, x) {
      const a = flat(p), n = Math.min(a.length - 1, x.step || 0), [ci, r] = a[n];
      const c = p.cards[ci], more = r < reveals(c);
      const next = a[n + 1] ? p.cards[a[n + 1][0]] : null;
      return {
        total: a.length - 1,
        label: more ? (c.kind === "quiz" ? "揭曉答案" : "揭曉下一段") : "下一張",
        hint: `第 ${ci + 1}／${p.cards.length} 張：${cardTitle(c)}。${more ? "按「揭曉下一段」" : next ? `下一張是「${cardTitle(next)}」` : ""}（投影上也可以按 → 或簡報筆）`
      };
    },
    student(p, api) {
      // 課後頁沒有老師換下一張：整頁的卡依序排下來，全部揭曉
      if (api.solo) return `${p.cards.map(c => studentCard(c, reveals(c))).join("")}<p class="small muted">這是上課講過的內容。</p>`;
      const [ci, r] = at(p, api.ps(p).step);
      return `${studentCard(p.cards[ci], r)}<p class="small muted">跟著投影看，老師會換下一步。</p>`;
    },
    screen(p, x, api) {
      const [ci, r] = at(p, x.step), c = p.cards[ci];
      const dots = p.cards.length > 1 ? `<div class="ls-dots">${p.cards.map((k, i) => `<i class="${i < ci ? "past" : i === ci ? "now" : ""}"></i>`).join("")}</div>` : "";
      return `<div class="ls-wrap" data-card="${ci}">${screenCard(c, r, !!(api && api.isScreen), p.title)}${c.say ? `<div class="ls-say">${c.say.map(s => `<span>${esc(s.en)}${spk(s)}</span>`).join("")}</div>` : ""}${dots}</div>`;
    },
    screenMount(p, x, api) {
      const [ci] = at(p, x.step), c = p.cards[ci];
      if (c.kind === "youtube" && !c.noembed && api && api.isScreen) {
        ytMount(c);
        if (x.yt && x.yt.t !== YT.cmd) { YT.cmd = x.yt.t; setTimeout(() => ytCommand(x.yt.cmd), YT.el && YT.el.dataset.ready ? 0 : 1500); if (YT.el) YT.el.dataset.ready = "1"; }
      } else ytClear();
      // 剛揭曉的內容順便念出來（quiz 的答案句）
      const [, r] = at(p, x.step);
      if (api && api.isScreen && c.kind === "quiz" && r > 0 && c.autoSay !== false) {
        const key = `${p.id}:${x.step}`; if (YT.said !== key) { YT.said = key; const it = c.items[r - 1]; if (it && it.say) TT.speak(it.say.en); }
      }
    },
    dock(p, x) {
      const a = flat(p), c = p.cards[a[Math.min(a.length - 1, x.step || 0)][0]];
      return c.kind === "youtube" && !c.noembed ? { name: "控制影片", html: `<span>影片</span><button data-act="tool" data-op="yt" data-cmd="play">▶ 播放</button><button data-act="tool" data-op="yt" data-cmd="pause">⏸ 暫停</button><button data-act="tool" data-op="yt" data-cmd="restart">⟲ 從頭</button>` } : "";
    },
    controls(p, x, api) {
      const a = flat(p), n = Math.min(a.length - 1, x.step || 0), [ci] = a[n], c = p.cards[ci];
      const first = k => a.findIndex(s => s[0] === k);
      let h = `<div class="t-sec"><h3>講解卡 ${ci + 1} / ${p.cards.length}</h3>
        <div class="ls-t-cards" role="group" aria-label="講解卡">${p.cards.map((k, i) => `<button data-act="step" data-v="${first(i)}" aria-pressed="${i === ci}"><span class="n">${i + 1}</span>${esc(cardTitle(k))}</button>`).join("")}</div>`;
      if (c.note) h += `<p class="ls-t-note">💡 ${esc(c.note)}</p>`;
      if (c.kind === "youtube") {
        h += c.noembed
          ? `<p class="small">這支影片不能嵌入。<a href="${esc(ytWatch(c))}" target="_blank" rel="noopener">在 YouTube 開啟</a>（${seg(c)}）</p>`
          : `<p class="small muted">投影上播不出來時（影片擁有者不允許在別的網站播放），投影會自動改成「在 YouTube 開啟」。備用：<a href="${esc(ytWatch(c))}" target="_blank" rel="noopener">在這台開 YouTube</a></p>`;
      }
      return h + `</div>`;
    },
    teacherClick(p, el, api) {
      if (el.dataset.op === "yt") api.patchState(s => { api.pg(s, p.id).yt = { cmd: el.dataset.cmd, t: Date.now() }; });
    },
    css: `
.ls-wrap { flex: 1; min-height: 0; display: flex; flex-direction: column; position: relative; }
.ls-card { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: calc(1.6 * var(--u)); }
.ls-head { font-size: calc(3.4 * var(--u)); color: var(--green); line-height: 1.2; margin: 0; }
.ls-head small { display: block; font-size: .55em; color: var(--muted); font-weight: 500; margin-top: calc(.3 * var(--u)); }
.ls-body { flex: 1; min-height: 0; display: flex; flex-direction: column; justify-content: center; }
.ls-spk { border: 0; background: var(--chip); border-radius: 999px; font-size: calc(1.3 * var(--u)); width: calc(2.6 * var(--u)); height: calc(2.6 * var(--u)); margin-left: calc(.8 * var(--u)); vertical-align: middle; cursor: pointer; flex: none; }
.ls-r { opacity: .0; transform: translateY(calc(.8 * var(--u))); transition: opacity .35s, transform .35s; }
.ls-r.on { opacity: 1; transform: none; }
.ls-r.fresh { animation: ls-in .5s ease-out; }
@keyframes ls-in { from { opacity: 0; transform: translateY(calc(1.2 * var(--u))); } to { opacity: 1; transform: none; } }
.ls-dots { display: flex; gap: calc(.5 * var(--u)); justify-content: center; padding-top: calc(.8 * var(--u)); }
.ls-dots i { width: calc(.8 * var(--u)); height: calc(.8 * var(--u)); border-radius: 50%; background: var(--line); }
.ls-dots i.past { background: var(--green-2); }
.ls-dots i.now { background: var(--gold); width: calc(2 * var(--u)); border-radius: 999px; }
.ls-say { display: flex; flex-wrap: wrap; gap: calc(1 * var(--u)); justify-content: flex-end; color: var(--muted); font-size: calc(1.4 * var(--u)); }
/* 封面 */
.ls-cover { flex: 1; position: relative; border-radius: calc(1.6 * var(--u)); background: linear-gradient(180deg, #F3F8F4, #E3F0E7); overflow: hidden; display: flex; align-items: center; padding: 0 calc(6 * var(--u)); gap: calc(3 * var(--u)); }
.ls-num { font-family: var(--mono); font-weight: 700; font-size: calc(11 * var(--u)); color: var(--gold); line-height: 1; z-index: 1; }
.ls-cover-t { z-index: 1; margin-bottom: calc(6 * var(--u)); }
.ls-cover h2 { font-size: calc(6 * var(--u)); color: var(--green); margin: 0; line-height: 1.1; }
.ls-cover .zh { font-size: calc(2.6 * var(--u)); color: var(--green-2); margin: calc(1 * var(--u)) 0 0; }
.ls-cover .sub { font-size: max(calc(1.8 * var(--u)), var(--f18, 0px)); color: var(--muted); margin: calc(1.2 * var(--u)) 0 0; }
.ls-endc { justify-content: center; text-align: center; }
.ls-hills { position: absolute; left: 0; right: 0; bottom: 0; width: 100%; height: 38%; }
.ls-mill .bl { animation: ls-spin 6s linear infinite; transform-origin: 0 0; }
.ls-mill.s .bl { animation-duration: 4s; }
@keyframes ls-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .ls-mill .bl, .ls-r.fresh { animation: none; } }
/* 條列 */
.ls-points { list-style: none; margin: 0; padding: 0; display: grid; gap: calc(1.4 * var(--u)); }
.ls-points li { display: flex; align-items: center; gap: calc(1.6 * var(--u)); background: var(--white); border: 1px solid var(--line); border-radius: calc(1.2 * var(--u)); padding: calc(1.2 * var(--u)) calc(2 * var(--u)); font-size: max(calc(2.4 * var(--u)), var(--f18, 0px)); }
.ls-points .ic { font-size: calc(3.4 * var(--u)); width: calc(4.4 * var(--u)); text-align: center; }
.ls-points .tx { flex: 1; }
/* 重點句 */
.ls-big { text-align: center; }
.ls-big .ic { font-size: calc(7 * var(--u)); }
.ls-big .en { font-size: calc(4.2 * var(--u)); font-weight: 700; color: var(--green); margin: calc(1 * var(--u)) 0; line-height: 1.25; }
.ls-big .zh { font-size: max(calc(2.4 * var(--u)), var(--f18, 0px)); color: var(--muted); margin: 0; }
/* 左右對照 */
.ls-vs { display: grid; grid-template-columns: 1fr auto 1fr; gap: calc(2 * var(--u)); align-items: stretch; }
.ls-side { border-radius: calc(1.6 * var(--u)); padding: calc(2.4 * var(--u)); text-align: center; display: flex; flex-direction: column; gap: calc(1 * var(--u)); justify-content: center; }
.ls-side.a { background: var(--ok-soft); }
.ls-side.b { background: var(--gold-soft); }
.ls-side .ic { font-size: calc(6 * var(--u)); line-height: 1.1; }
.ls-side h3 { font-size: calc(3.6 * var(--u)); margin: 0; color: var(--green); }
.ls-side.b h3 { color: #8A5F0B; }
.ls-side .zh { font-size: max(calc(2.2 * var(--u)), var(--f18, 0px)); color: var(--muted); margin: 0; }
.ls-side .ln { font-size: max(calc(2.2 * var(--u)), var(--f18, 0px)); margin: calc(.6 * var(--u)) 0 0; background: rgba(255,255,255,.7); border-radius: calc(1 * var(--u)); padding: calc(.8 * var(--u)); }
.ls-vsmark { align-self: center; font-weight: 800; font-size: calc(3 * var(--u)); color: var(--red); }
/* 流程 */
.ls-flow { display: flex; align-items: center; justify-content: center; gap: calc(1.2 * var(--u)); flex-wrap: wrap; }
.ls-flow .node { background: var(--white); border: calc(.25 * var(--u)) solid var(--green-2); border-radius: calc(1.4 * var(--u)); padding: calc(1.6 * var(--u)) calc(2 * var(--u)); text-align: center; font-size: max(calc(2.3 * var(--u)), var(--f18, 0px)); min-width: calc(14 * var(--u)); }
.ls-flow .node .ic { font-size: calc(5 * var(--u)); }
.ls-flow .arr { font-size: calc(4 * var(--u)); color: var(--gold); font-weight: 800; }
/* 問答 */
.ls-quiz { display: grid; gap: calc(.9 * var(--u)); }
.ls-quiz .q { display: grid; grid-template-columns: calc(5 * var(--u)) minmax(0, 1fr) minmax(0, 1.6fr); align-items: center; gap: calc(1.6 * var(--u)); background: var(--white); border: 1px solid var(--line); border-radius: calc(1.2 * var(--u)); padding: calc(.6 * var(--u)) calc(2 * var(--u)); font-size: max(calc(2.1 * var(--u)), var(--f18, 0px)); }
.ls-quiz .q .ic { font-size: calc(3 * var(--u)); text-align: center; }
.ls-quiz .opts { color: var(--muted); }
.ls-quiz .opts i { font-style: normal; font-size: max(.8em, var(--f18, 0px)); }
.ls-quiz .tag { display: inline-block; border-radius: 999px; padding: calc(.2 * var(--u)) calc(1.4 * var(--u)); color: #fff; background: var(--green-2); margin-right: calc(1 * var(--u)); }
.ls-quiz .tag.t1 { background: var(--c-yellow); color: #3B2600; }
.ls-quiz .say { font-size: max(.8em, var(--f18, 0px)); color: var(--ink); }
.ls-quiz .q.fresh { animation: ls-in .5s ease-out; box-shadow: 0 0 0 calc(.3 * var(--u)) var(--gold); }
/* 影片 */
.ls-yt { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 2.2fr) minmax(0, 1fr); gap: calc(2 * var(--u)); align-items: center; }
.ls-yt:not(:has(.ls-ask)) { grid-template-columns: 1fr; justify-items: center; }
.ls-yt-slot, .ls-yt-thumb { position: relative; width: 100%; max-height: 100%; aspect-ratio: 16 / 9; background: #000; border-radius: calc(1 * var(--u)); overflow: hidden; display: block; }
.ls-yt-slot img, .ls-yt-thumb img { display: block; width: 100%; height: 100%; object-fit: cover; opacity: .6; }
.ls-yt-thumb .play { position: absolute; inset: 0; display: grid; place-items: center; font-size: calc(6 * var(--u)); color: #fff; }
.ls-yt-thumb .why { position: absolute; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,.7); color: #fff; padding: calc(.8 * var(--u)); font-size: max(calc(1.4 * var(--u)), var(--f18, 0px)); text-align: center; }
.ls-yt-layer { position: fixed; border: 0; border-radius: calc(1 * var(--u)); z-index: 40; background: #000; overflow: hidden; }
.ls-yt-fail { display: block; text-decoration: none; }
.ls-yt-fail img { width: 100%; height: 100%; object-fit: cover; opacity: .55; }
.ls-yt-fail .play { position: absolute; inset: 0; display: grid; place-items: center; font-size: calc(7 * var(--u)); color: #fff; }
.ls-yt-fail .why { position: absolute; left: 0; right: 0; bottom: 0; background: var(--red); color: #fff; padding: calc(1 * var(--u)); font-size: max(calc(1.6 * var(--u)), var(--f18, 0px)); font-weight: 700; text-align: center; }
.ls-ask { display: grid; gap: calc(1.4 * var(--u)); font-size: max(calc(2.4 * var(--u)), var(--f18, 0px)); }
.ls-ask p { margin: 0; background: var(--gold-soft); border-radius: calc(1.2 * var(--u)); padding: calc(1.4 * var(--u)); }
.ls-ask .note { font-size: calc(6 * var(--u)); color: var(--gold); text-align: center; animation: ls-bob 1.2s ease-in-out infinite alternate; }
@keyframes ls-bob { to { transform: translateY(calc(-.8 * var(--u))) rotate(-8deg); } }
/* 照片 */
.ls-photo { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: calc(2.4 * var(--u)); align-items: center; }
.ls-photo:not(:has(.side)) { grid-template-columns: 1fr; justify-items: center; }
.ls-photo figure, .ls-gallery figure { margin: 0; min-height: 0; display: flex; flex-direction: column; align-items: center; gap: calc(.6 * var(--u)); }
.ls-photo img { max-width: 100%; max-height: calc(34 * var(--u)); border-radius: calc(1.2 * var(--u)); object-fit: contain; box-shadow: 0 calc(.3 * var(--u)) calc(1.2 * var(--u)) rgba(0,0,0,.15); }
.ls-photo figcaption, .ls-gallery figcaption { font-size: max(calc(1.8 * var(--u)), var(--f18, 0px)); text-align: center; }
.ls-steps { margin: 0; padding-left: calc(3 * var(--u)); display: grid; gap: calc(1.2 * var(--u)); font-size: max(calc(2.2 * var(--u)), var(--f18, 0px)); }
.ls-steps li::marker { color: var(--red); font-weight: 800; }
.ls-gallery { display: grid; gap: calc(1.6 * var(--u)); align-items: center; }
.ls-gallery.n2 { grid-template-columns: 1fr 1fr; } .ls-gallery.n3 { grid-template-columns: repeat(3, 1fr); } .ls-gallery.n4 { grid-template-columns: repeat(4, 1fr); }
.ls-gallery img { width: 100%; max-height: calc(48 * var(--u)); object-fit: contain; border-radius: calc(1 * var(--u)); }
/* 表格 */
.ls-table { border-collapse: collapse; width: 100%; font-size: max(calc(2 * var(--u)), var(--f18, 0px)); background: var(--white); }
.ls-table th { background: var(--green); color: #fff; text-align: left; }
.ls-table th, .ls-table td { padding: calc(.8 * var(--u)) calc(1.2 * var(--u)); border: 1px solid var(--line); }
.ls-table th .bi .zh { color: #CFE3D7; }
.ls-html { flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; }
.ls-html svg { max-width: 100%; max-height: 100%; }
/* 學生平板 */
.ls-s { display: grid; gap: 10px; margin-bottom: 10px; }
.ls-s-head { font-size: 1.25rem; margin: 0; color: var(--green); }
.ls-s-cover { background: var(--card); border-radius: 14px; padding: 18px; font-size: 1.3rem; display: flex; gap: 12px; align-items: center; }
.ls-s-cover b { font-family: var(--mono); color: var(--gold); font-size: 2rem; }
.ls-s-line { display: flex; gap: 10px; align-items: center; background: var(--white); border: 1px solid var(--line); border-radius: 12px; padding: 8px 12px; }
.ls-s-side { background: var(--card); border-radius: 12px; padding: 10px; display: grid; gap: 6px; }
.ls-s-side h3 { margin: 0; font-size: 1.05rem; }
.ls-s-flow { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.ls-s-flow span { background: var(--white); border: 1px solid var(--line); border-radius: 10px; padding: 6px 10px; }
.ls-s-q { display: flex; gap: 10px; align-items: center; background: var(--white); border: 1px solid var(--line); border-radius: 12px; padding: 8px 12px; }
.ls-s-q .ic { font-size: 1.6rem; }
.ls-s-q b { margin-left: auto; color: var(--green); }
.ls-s-img { width: 100%; height: auto; border-radius: 12px; display: block; }
.ls-s-fig { margin: 0; }
.ls-s-watch { background: var(--gold-soft); border-radius: 12px; padding: 10px 12px; margin: 0; }
.ls-s-say { display: grid; gap: 6px; border-top: 1px dashed var(--line); padding-top: 8px; }
.ls-s .bi .en { font-size: max(1em, 13px); }
.ls-s .bi .zh { font-size: max(.85em, 13px); }
/* 老師控制台 */
.ls-t-cards { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.ls-t-cards button { border: 1px solid var(--line); background: var(--white); border-radius: 8px; padding: 4px 8px; font-size: .85rem; max-width: 16em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ls-t-cards button[aria-pressed="true"] { background: var(--green); color: #fff; border-color: var(--green); }
.ls-t-cards .n { font-family: var(--mono); opacity: .7; margin-right: 4px; }
.ls-t-note { background: var(--gold-soft); border-radius: 10px; padding: 8px 10px; margin: 8px 0 0; font-size: .9rem; }
`
  });
})();
