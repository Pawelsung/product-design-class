/* 工具：Show Time 提詞卡（第 6 節，小組頁 scope "g"、slot "e6-show"、p.contestPage = "e6-race"）
   簡報的 10 個句型，核心 4 句預設勾選，其他可以加入。空格自動帶入：
     扇葉片數、材料 ← state.fan[本組]（第 6 節開課時帶入的第 5 節扇葉設計）
     行進距離、秒數 ← state.pages[p.contestPage].scores[本組]（競賽計分板）
   括號選項用按鈕選；其他空格用短文字輸入（自動帶入的空格也可以改）。
   每句 🔊、全部連續播放；「提詞模式」全螢幕大字一次一句；🎤 錄一段練習（只存在這台平板）。
   小組資料：{ on: [句子代號], fill: { "代號.空格序": 文字 }, lines: [{ k, text }] }
     on、fill 是編輯狀態；lines 是送出時組好的講稿（投影會用 on/fill＋最新的帶入資料重新組句，CSV 用 lines）。
   投影：老師在控制台選一組（x.focus＝組別）→ 大字提詞，x.line＝第幾句；沒選組時左邊是任務說明與核心句型（取代簡報 p.119–120），右邊是各組是否已送出。 */
(function () {
  /* 句型：parts 裡字串是固定文字，物件是空格：{ t:"text", auto } 文字輸入；{ t:"pick", opts } 按鈕選 */
  const LINES = [
    { k: "car", core: true, zh: "這是我的逆風車。", parts: ["This is my headwind car."] },
    { k: "made", zh: "我用＿和＿做車子。", parts: ["I made it with ", { t: "text", ph: "wood" }, " and ", { t: "text", ph: "glue" }, "."] },
    { k: "blades", core: true, zh: "扇葉有＿片。", parts: ["The fan has ", { t: "text", auto: "blades", ph: "4", w: 3 }, " blades."] },
    { k: "fanmat", core: true, zh: "扇葉是用＿做的。", parts: ["I made the fan with ", { t: "text", auto: "material", ph: "PP board" }, "."] },
    { k: "wind", zh: "風吹來時，我的車（往前／慢慢／很快）走。", parts: ["When the wind blows, my car goes ", { t: "pick", opts: [["forward", "往前"], ["slowly", "慢慢地"], ["fast", "很快"]] }, "."] },
    { k: "helps", zh: "扇葉幫助車子逆風前進。", parts: ["The fan helps the car move against the wind."] },
    { k: "result", core: true, zh: "我的車在＿秒內走了＿公分。", parts: ["My car went ", { t: "text", auto: "dist", ph: "100", w: 4 }, " cm in ", { t: "text", auto: "time", ph: "10", w: 4 }, " seconds."] },
    { k: "can", zh: "它可以（直直走／爬坡／順順轉彎）。", parts: ["It can ", { t: "pick", opts: [["go straight", "直直走"], ["climb", "爬坡"], ["turn smoothly", "順順轉彎"]] }, "."] },
    { k: "feel", zh: "我對我的車感到（開心／驕傲／興奮）。", parts: ["I feel ", { t: "pick", opts: [["happy", "開心"], ["proud", "驕傲"], ["excited", "興奮"]] }, " about my car."] },
    { k: "better", zh: "我可以改（扇葉／齒輪／車身）讓它更好。", parts: ["I can make it better by changing the ", { t: "pick", opts: [["fan", "扇葉"], ["gear", "齒輪"], ["body", "車身"]] }, "."] }
  ];
  const CORE = LINES.filter(l => l.core).map(l => l.k);
  const lineOf = k => LINES.find(l => l.k === k);

  /* 自動帶入的資料：從課堂狀態讀本組的扇葉設計與競賽成績 */
  function autoData(state, p, g) {
    const fan = state && state.fan && state.fan[g] || {}, race = state && state.pages && state.pages[p.contestPage] && state.pages[p.contestPage].scores && state.pages[p.contestPage].scores[g] || {};
    const a = {};
    if (fan.number != null) a.blades = String(fan.number);
    if (fan.material) a.material = String(fan.material);
    if (race.dist != null && race.dist !== "") a.dist = String(race.dist);
    if (race.time != null && race.time !== "") a.time = String(race.time);
    return a;
  }
  const onList = d => Array.isArray(d.on) ? LINES.filter(l => d.on.includes(l.k)).map(l => l.k) : CORE.slice();
  /* 一個空格現在的值：自己填的優先，沒填就用自動帶入 */
  function blankVal(d, auto, k, i, part) {
    const f = d.fill && d.fill[k + "." + i];
    if (f != null && String(f).trim() !== "") return { v: String(f).trim(), auto: false };
    if (part.auto && auto[part.auto]) return { v: auto[part.auto], auto: true };
    return { v: "", auto: false };
  }
  function compose(d, auto, k) {
    let ok = true;
    const text = lineOf(k).parts.map((part, i) => {
      if (typeof part === "string") return part;
      const b = blankVal(d, auto, k, i, part);
      if (!b.v) { ok = false; return part.t === "pick" ? "(" + part.opts.map(o => o[0]).join("/") + ")" : "___"; }
      return b.v;
    }).join("");
    return { text, ok };
  }
  const script = (d, auto) => onList(d).map(k => ({ k, text: compose(d, auto, k).text }));

  /* ---------- 念句子：連續播放時一句一句排進語音佇列 ---------- */
  function voice() { return TT.pickVoice("en-US"); }
  function speakAll(texts, onStart) {
    try {
      speechSynthesis.cancel(); const v = voice();
      texts.forEach((t, i) => { const u = new SpeechSynthesisUtterance(t); u.lang = "en-US"; u.rate = 0.85; if (v) u.voice = v; if (onStart) u.onstart = () => onStart(i); speechSynthesis.speak(u); });
    } catch (e) { /* 沒有語音就安靜略過 */ }
  }

  /* 老師端：某一組的講稿（優先用送出的版本；有 on/fill 就用最新的帶入資料重新組句） */
  function groupLines(p, api, g) { const r = api.group(p.id, g), d = r && (r.sent || r.data); if (!d) return []; return (Array.isArray(d.on) ? script(d, autoData(api.st(), p, g)) : d.lines) || []; }

  const L = toolLocal({}); // 每頁只在這台平板的狀態：{ prompt: null|句序, rec, recUrl, recording }
  const loc = p => L[p.id] = L[p.id] || { prompt: null, rec: null, recUrl: null, recording: false };
  const myState = api => api.S.session.state || {};

  function recBox(p) {
    const l = loc(p);
    return `<div class="stm-rec">${l.recording ? `<button class="btn stop" data-act="tool" data-op="recstop">⏹ ${TT.bi("Stop", "停止錄音")}</button><span class="stm-dot">● 錄音中</span>` : `<button class="btn" data-act="tool" data-op="rec">🎤 ${TT.bi("Record", "錄一段練習")}</button>`}${l.recUrl && !l.recording ? `<audio controls aria-label="我的錄音" src="${esc(l.recUrl)}"></audio>` : ""}</div>`;
  }

  registerTool("showtime", {
    answerable: true,
    student(p, api) {
      const d = api.val(p) || {}, ed = api.isOpen(p) && api.iAmRep(p.slot), dis = ed ? "" : "disabled", l = loc(p);
      const g = api.S.group, auto = autoData(myState(api), p, g), on = onList(d), lines = script(d, auto);
      const x = api.ps(p);
      // 提詞模式：全螢幕大字，一次一句，點一下下一句
      if (l.prompt != null) {
        const i = Math.min(l.prompt, lines.length), done = i >= lines.length;
        return `<div class="stm-prompt" data-act="tool" data-op="pnext">
          <div class="stm-ptop"><button class="btn sm" data-act="tool" data-op="pclose">✕ ${TT.bi("Close", "關閉")}</button><span>${done ? "完成" : `${i + 1} / ${lines.length}`}</span><button class="btn sm" data-act="tool" data-op="pprev" ${i > 0 ? "" : "disabled"}>◀ ${TT.bi("Back", "上一句")}</button></div>
          <div class="stm-pline">${done ? `<b>🎉 Great job!</b><span>講完了！點一下回到講稿</span>` : `<b>${esc(lines[i].text)}</b><span>${esc(lineOf(lines[i].k).zh)}</span>`}</div>
          <div class="stm-pnext">${!done && lines[i + 1] ? `Next：${esc(lines[i + 1].text)}` : ""}</div>
          <div class="stm-pfoot">${recBox(p)}<span class="small">點畫面任何地方 → 下一句</span></div></div>`;
      }
      const autoNote = [auto.blades && `扇葉 ${auto.blades} 片`, auto.material && `材料 ${auto.material}`, auto.dist && `${auto.dist} cm`, auto.time && `${auto.time} 秒`].filter(Boolean);
      const cards = LINES.map(line => {
        const isOn = on.includes(line.k), c = compose(d, auto, line.k);
        const blanks = line.parts.map((part, i) => typeof part === "string" || part.t === "pick" ? -1 : i).filter(i => i >= 0);
        const body = line.parts.map((part, i) => {
          if (typeof part === "string") return `<span>${esc(part)}</span>`;
          const b = blankVal(d, auto, line.k, i, part);
          if (part.t === "pick") return `<span class="stm-picks" role="group" aria-label="選一個填進這一句">${part.opts.map(([en, zh]) => `<button data-act="tool" data-op="pick" data-k="${line.k}" data-i="${i}" data-v="${esc(en)}" aria-pressed="${b.v === en}" ${isOn ? dis : "disabled"}>${TT.bi(en, zh)}</button>`).join("")}</span>`;
          return `<input class="stm-in ${b.auto ? "auto" : ""}" id="stm-${line.k}-${i}" data-k="${line.k}" data-i="${i}" type="text" maxlength="24" size="${Math.max(part.w || 7, b.v.length + 1)}" placeholder="${esc(part.ph || "")}" value="${esc(b.v)}" ${isOn ? dis : "disabled"} aria-label="${esc(line.zh)}第 ${blanks.indexOf(i) + 1} 個空格">${b.auto ? `<span class="stm-auto" title="自動帶入">✓</span>` : ""}`;
        }).join("");
        return `<div class="stm-card ${isOn ? "on" : ""} ${isOn && !c.ok ? "todo" : ""}">
          <button class="stm-tog" data-act="tool" data-op="tog" data-k="${line.k}" aria-pressed="${isOn}" aria-label="放進講稿：${esc(line.zh)}" ${dis}>${isOn ? "✓" : "+"}</button>
          <div class="stm-txt"><div class="stm-en">${body}</div><div class="stm-zh">${esc(line.zh)}${line.core ? `<span class="stm-core">核心</span>` : ""}</div></div>
          <button class="btn sm" data-act="tool" data-op="say" data-k="${line.k}" aria-label="播放這一句">🔊</button></div>`;
      }).join("");
      const todo = lines.filter(x => !compose(d, auto, x.k).ok).length;
      return `<div class="stm">
        ${x.focus === g ? `<div class="banner ok">📽 投影正在顯示你們組的講稿（第 ${(x.line || 0) + 1} 句），代表上台照著講！</div>` : ""}
        <div class="banner info small">${autoNote.length ? `已自動帶入（打勾 ✓ 的格子）：${esc(autoNote.join("・"))}，可以再改。` : "還沒有帶入的資料，空格請自己填。"}</div>
        <div class="stm-list">${cards}</div>
        <div class="stm-bar">
          <button class="btn" data-act="tool" data-op="all" ${lines.length ? "" : "disabled"}>▶ ${TT.bi("Play all", "全部播放")}</button>
          <button class="btn gold" data-act="tool" data-op="prompt" ${lines.length ? "" : "disabled"}>📜 ${TT.bi("Prompter", "提詞模式")}</button>
          ${recBox(p)}
        </div>
        <div class="stm-send"><button class="btn primary" data-act="tool" data-op="send" ${ed && lines.length && !todo ? "" : "disabled"}>${TT.bi("Send script", "送出講稿")}</button>${ed && todo ? `<span class="small muted">還有 ${todo} 句有空格沒填</span>` : ""}${api.statusBox(p)}</div>
      </div>`;
    },
    studentMount(p, api) {
      // 提詞模式裡按錄音播放器，不要被當成「點畫面 → 下一句」
      document.querySelectorAll(".stm-prompt audio").forEach(a => { a.onclick = e => e.stopPropagation(); });
      if (!(api.isOpen(p) && api.iAmRep(p.slot))) return;
      document.querySelectorAll(".stm .stm-in").forEach(el => {
        el.oninput = () => {
          const d = Object.assign({}, api.val(p) || {}); d.fill = Object.assign({}, d.fill || {}); d.fill[el.dataset.k + "." + el.dataset.i] = el.value.slice(0, 24);
          el.size = Math.max(4, el.value.length + 1); el.classList.remove("auto"); const tick = el.nextElementSibling; if (tick && tick.classList.contains("stm-auto")) tick.remove();
          d.lines = script(d, autoData(myState(api), p, api.S.group));
          api.setVal(p, null, d); api.queueDraft(p, null);
        };
      });
    },
    async studentClick(p, el, api) {
      const op = el.dataset.op, l = loc(p), auto = autoData(myState(api), p, api.S.group);
      const d0 = api.val(p) || {};
      if (op === "say") { const k = el.dataset.k; TT.speak(compose(d0, auto, k).text); return; }
      if (op === "all") { speakAll(script(d0, auto).map(x => x.text)); return; }
      if (op === "prompt") { l.prompt = 0; try { if (document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {}); } catch (e) {} api.render(true); return; }
      if (op === "pnext" || op === "pprev" || op === "pclose") {
        const n = script(d0, auto).length;
        if (op === "pclose" || (op === "pnext" && l.prompt >= n)) { l.prompt = null; try { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); } catch (e) {} }
        else l.prompt = Math.max(0, l.prompt + (op === "pnext" ? 1 : -1));
        api.render(true); return;
      }
      if (op === "rec") {
        try { l.rec = l.rec || TT.recorder(); await l.rec.start(); l.recording = true; }
        catch (e) { api.toast("這台平板不能錄音（沒有麥克風或沒有允許）"); l.recording = false; }
        api.render(true); return;
      }
      if (op === "recstop") { if (l.rec) l.recUrl = await l.rec.stop(); l.recording = false; api.render(true); return; }
      if (!(api.isOpen(p) && api.iAmRep(p.slot))) return;
      const d = Object.assign({}, d0); d.fill = Object.assign({}, d.fill || {});
      // 先把輸入框裡的字收進來（打字時畫面不重畫）
      document.querySelectorAll(".stm .stm-in").forEach(inp => { if (!inp.disabled && !inp.classList.contains("auto")) d.fill[inp.dataset.k + "." + inp.dataset.i] = inp.value.slice(0, 24); });
      if (op === "tog") { const on = onList(d), k = el.dataset.k; d.on = on.includes(k) ? on.filter(x => x !== k) : on.concat(k); }
      else if (op === "pick") { const key = el.dataset.k + "." + el.dataset.i; d.fill[key] = d.fill[key] === el.dataset.v ? "" : el.dataset.v; }
      d.on = onList(d); d.lines = script(d, auto);
      api.setVal(p, null, d);
      if (op === "send") { if (!d.lines.length || d.lines.some(x => !compose(d, auto, x.k).ok)) return api.toast("還有空格沒填"); await api.save(p, null, true); return; }
      api.queueDraft(p, null); api.render(true);
    },
    screen(p, x, api) {
      const G = api.gids(), linesOf = g => groupLines(p, api, g);
      if (x.focus && G.includes(+x.focus)) {
        const g = +x.focus, lines = linesOf(g), i = Math.min(x.line || 0, Math.max(0, lines.length - 1));
        if (!lines.length) return `<div class="stm-sc-big muted">第 ${g} 組還沒有講稿</div>`;
        const cur = lines[i], ln = lineOf(cur.k);
        return `<div class="stm-sc-focus"><div class="stm-sc-h"><b>第 ${g} 組 Show Time</b><span class="stm-dots">${lines.map((_, k) => `<i class="${k < i ? "done" : k === i ? "now" : ""}"></i>`).join("")}</span><span>${i + 1} / ${lines.length}</span></div>
          <div class="stm-sc-prev">${i > 0 ? esc(lines[i - 1].text) : ""}</div>
          <div class="stm-sc-line"><b>${esc(cur.text)}</b><span>${ln ? esc(ln.zh) : ""}</span></div>
          <div class="stm-sc-next">${lines[i + 1] ? "Next：" + esc(lines[i + 1].text) : "🎉 最後一句"}</div>
          <div class="stm-sc-btns"><button class="btn" data-act="tool" data-op="prev" ${i > 0 ? "" : "disabled"}>◀ 上一句</button><button class="btn primary" data-act="tool" data-op="next" ${i < lines.length - 1 ? "" : "disabled"}>下一句 ▶</button></div></div>`;
      }
      const cards = G.map(g => { const r = api.group(p.id, g), n = linesOf(g).length; return `<div class="stm-sc-g ${r && r.sent ? "ok" : ""}"><b>第 ${g} 組</b>${r && r.sent ? `<span class="sc-tag ok">已送出・${n} 句</span>` : r && r.data && Object.keys(r.data).length ? `<span class="sc-tag y">編寫中</span>` : `<span class="sc-tag">還沒開始</span>`}</div>`; }).join("");
      const sentN = G.filter(g => (api.group(p.id, g) || {}).sent).length;
      // 左邊：Show Time 的任務說明（簡報 p.119–120）＋核心句型；學生直接在平板的這一頁填句型，不用掃 QR code
      const intro = `<div class="stm-sc-intro"><h2>🎬 Show Time</h2>
        <p class="stm-sc-task">${TT.bi("Use these sentence patterns to introduce your car and record a short video.", "用這些句型介紹你的車子，並錄製一段短影片。")}</p>
        <p class="stm-sc-tip">📱 ${TT.bi("Look at your Chromebook: the Show Time page is open.", "看你的 Chromebook：Show Time 這一頁已經打開了")}</p>
        <ol class="stm-sc-core">${CORE.map(k => `<li>${esc(compose({}, {}, k).text)}</li>`).join("")}</ol>
        <p class="stm-sc-flow">✏️ 填空 → 🔊 練習 → 🎤 錄一段 → 📤 送出講稿</p></div>`;
      return `<div class="stm-sc">${intro}<div class="stm-sc-side"><div class="sc-hint">練習好由代表送出講稿；老師選一組，投影就變成大字提詞。已送出 ${sentN} / ${G.length} 組</div><div class="stm-sc-grid">${cards}</div></div></div>`;
    },
    dock(p, x, api) {
      const f = x.focus ? +x.focus : null;
      return [{ name: "投影顯示哪一組的講稿", html: api.gids().map(g => { const r = api.group(p.id, g); return `<button data-act="tool" data-op="focus" data-v="${g}" aria-pressed="${f === g}">${g} 組${r && r.sent ? " ✓" : ""}</button>`; }).join("") + `<button data-act="tool" data-op="focus" data-v="">總覽</button>` }]
        .concat(f ? { name: "提詞換句", html: `<button data-act="tool" data-op="prev">上一句</button><button class="main" data-act="tool" data-op="next">下一句（第 ${(x.line || 0) + 1} 句）</button>` } : []);
    },
    async teacherClick(p, el, api) {
      const op = el.dataset.op;
      if (op === "focus") { const v = el.dataset.v; await api.patchState(s => { const x = api.pg(s, p.id); x.focus = v ? +v : null; x.line = 0; }); return; }
      if (op === "next" || op === "prev") {
        const f = api.PS(p.id).focus, n = f ? groupLines(p, api, +f).length : 0;
        await api.patchState(s => { const x = api.pg(s, p.id); x.line = Math.max(0, Math.min(n - 1, (x.line || 0) + (op === "next" ? 1 : -1))); });
      }
    },
    demo(p, o) {
      const g = o && o.g, auto = autoData(o && o.state, p, g), pick = a => a[Math.floor(Math.random() * a.length)];
      const fill = {};
      if (!auto.blades) fill["blades.1"] = String(pick([2, 4, 6]));
      if (!auto.material) fill["fanmat.1"] = pick(["PP board", "card paper", "plastic bottle"]);
      if (!auto.dist) fill["result.1"] = String(pick([80, 100, 120, 150]));
      if (!auto.time) fill["result.3"] = String(pick([8, 10, 12, 15]));
      fill["feel.1"] = pick(["happy", "proud", "excited"]);
      const d = { on: CORE.concat("feel"), fill };
      d.on = onList(d); d.lines = script(d, auto);
      return d;
    },
    summary(p, d) { return d && Array.isArray(d.lines) ? d.lines.map(x => x.text).join(" / ") : ""; },
    css: `
.stm { display: grid; gap: 12px; }
.stm-list { display: grid; gap: 8px; }
.stm-card { display: grid; grid-template-columns: auto 1fr auto; gap: 10px; align-items: center; background: var(--card); border: 2px solid transparent; border-radius: 14px; padding: 8px 10px; opacity: .7; }
.stm-card.on { background: var(--white); border-color: var(--line); opacity: 1; }
.stm-card.on.todo { border-color: var(--gold); }
.stm-tog { width: 38px; height: 38px; border-radius: 50%; border: 2px solid var(--line); background: var(--white); font-weight: 700; font-size: 1.1rem; color: var(--muted); }
.stm-tog[aria-pressed="true"] { background: var(--green); border-color: var(--green); color: #fff; }
.stm-en { font-size: 1.08rem; font-weight: 700; line-height: 2.1; display: flex; flex-wrap: wrap; align-items: center; column-gap: 4px; }
.stm-zh { color: var(--muted); font-size: .88rem; }
.stm-core { margin-left: 6px; background: var(--gold-soft); color: #8A5F0B; border-radius: 999px; padding: 0 8px; font-size: .82rem; }
.stm input.stm-in { font: inherit; font-weight: 700; width: auto; min-width: 0; max-width: 12em; height: auto; line-height: 1.5; border: 0; border-bottom: 2px dashed var(--green-2); background: var(--gold-soft); border-radius: 6px 6px 0 0; padding: 0 6px; color: var(--ink); box-shadow: none; }
.stm input.stm-in.auto { background: var(--ok-soft); border-bottom-style: solid; }
.stm input.stm-in:disabled { color: var(--ink); opacity: 1; }
.stm .stm-card:not(.on) input.stm-in { background: transparent; }
.stm-auto { color: var(--ok); font-size: .8rem; margin-left: -2px; }
.stm-picks { display: inline-flex; gap: 4px; flex-wrap: wrap; }
.stm-picks button { border: 2px solid var(--line); background: var(--white); border-radius: 10px; padding: 2px 8px; line-height: 1.2; font-size: .9rem; min-height: 24px; color: var(--ink); }
.stm-picks button[aria-pressed="true"] { border-color: var(--green); background: var(--green); color: #fff; }
.stm-picks button[aria-pressed="true"] .zh { color: #DCEAE1; }
.stm .bi .zh { font-size: max(.85em, 13px); }
.stm-bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.stm-rec { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.stm-rec audio { height: 36px; }
.stm-dot { color: var(--red); font-weight: 700; animation: stm-blink 1s steps(2) infinite; }
@keyframes stm-blink { 50% { opacity: .3; } }
.stm-send { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
.stm-prompt { position: fixed; inset: 0; z-index: 900; background: #10201A; color: #fff; display: flex; flex-direction: column; padding: 16px 20px; cursor: pointer; }
.stm-ptop { display: flex; justify-content: space-between; align-items: center; gap: 10px; font-family: var(--mono); color: #B9CFC3; }
.stm-pline { flex: 1; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; gap: 14px; }
.stm-pline b { font-size: clamp(1.8rem, 6vw, 3.6rem); line-height: 1.25; }
.stm-pline span { font-size: clamp(1rem, 2.6vw, 1.4rem); color: #B9CFC3; }
.stm-pnext { text-align: center; color: #7F998C; min-height: 1.5em; }
.stm-pfoot { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; color: #7F998C; margin-top: 10px; }
.stm-prompt .bi .zh { color: inherit; opacity: .8; }
.stm-sc { display: grid; grid-template-columns: 1.1fr 1fr; gap: calc(2 * var(--u)); flex: 1; min-height: 0; align-items: start; }
.stm-sc .bi .zh { font-size: max(.85em, var(--f18, 0px)); }
.stm-sc-intro { background: var(--white); border: 1px solid var(--line); border-radius: calc(1.2 * var(--u)); padding: calc(1.2 * var(--u)) calc(2.2 * var(--u)); display: grid; gap: calc(.8 * var(--u)); }
.stm-sc-intro h2 { margin: 0; font-size: calc(3.4 * var(--u)); color: var(--red); line-height: 1.1; }
.stm-sc-task { margin: 0; font-size: calc(2.3 * var(--u)); }
.stm-sc-tip { margin: 0; background: var(--gold-soft); border-radius: calc(1 * var(--u)); padding: calc(.8 * var(--u)) calc(1.2 * var(--u)); font-size: max(calc(1.8 * var(--u)), var(--f18, 0px)); display: flex; gap: calc(.8 * var(--u)); align-items: center; }
.stm-sc-core { margin: 0; padding-left: calc(2.6 * var(--u)); display: grid; gap: calc(.5 * var(--u)); font-size: max(calc(2 * var(--u)), var(--f18, 0px)); font-weight: 700; color: var(--green); }
.stm-sc-flow { margin: 0; color: var(--muted); font-size: max(calc(1.6 * var(--u)), var(--f18, 0px)); }
.stm-sc-side { display: grid; gap: calc(1 * var(--u)); }
.stm-sc-grid { display: grid; grid-template-columns: 1fr 1fr; gap: calc(.8 * var(--u)); }
.stm-sc-g { background: var(--white); border: 2px solid var(--line); border-radius: calc(.8 * var(--u)); padding: calc(.8 * var(--u)) calc(1 * var(--u)); display: flex; justify-content: space-between; align-items: center; font-size: max(calc(1.5 * var(--u)), var(--f18, 0px)); }
.stm-sc-g.ok { border-color: var(--ok); }
.stm-sc-g b { white-space: nowrap; }
.stm-sc-g .sc-tag { font-size: calc(1.1 * var(--u)); }
@media (max-aspect-ratio: 3/2) {
  .stm-sc { grid-template-columns: 1.75fr 1fr; gap: calc(1.4 * var(--u)); }
  .stm-sc-grid { grid-template-columns: 1fr; gap: calc(.4 * var(--u)); }
  .stm-sc-g { padding: calc(.2 * var(--u)) calc(.8 * var(--u)); }
  .stm-sc-intro { padding: calc(.6 * var(--u)) calc(1.4 * var(--u)); gap: calc(.4 * var(--u)); }
  .stm-sc-intro h2 { font-size: var(--f24, calc(2.6 * var(--u))); }
  .stm-sc-task { font-size: var(--f18, calc(2 * var(--u))); }
  .stm-sc-tip { padding: calc(.4 * var(--u)) calc(.8 * var(--u)); line-height: 1.2; }
  .stm-sc-core { gap: 0; }
}
.stm-sc-big { margin: auto; font-size: calc(3 * var(--u)); }
.stm-sc-focus { flex: 1; min-height: 0; display: flex; flex-direction: column; background: #10201A; color: #fff; border-radius: calc(1.2 * var(--u)); padding: calc(1.4 * var(--u)) calc(2.4 * var(--u)); }
.stm-sc-h { display: flex; align-items: center; gap: calc(1.4 * var(--u)); font-size: max(calc(1.6 * var(--u)), var(--f18, 0px)); color: #B9CFC3; }
.stm-sc-h b { color: var(--gold); }
.stm-dots { display: flex; gap: calc(.5 * var(--u)); margin-left: auto; }
.stm-dots i { width: calc(1 * var(--u)); height: calc(1 * var(--u)); border-radius: 50%; background: #3A5248; }
.stm-dots i.done { background: #7F998C; } .stm-dots i.now { background: var(--gold); }
.stm-sc-prev, .stm-sc-next { font-size: max(calc(1.8 * var(--u)), var(--f18, 0px)); color: #6F897C; text-align: center; min-height: 1.4em; }
.stm-sc-line { flex: 1; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; gap: calc(1.2 * var(--u)); }
.stm-sc-line b { font-size: calc(5.2 * var(--u)); line-height: 1.2; }
.stm-sc-line span { font-size: max(calc(2.2 * var(--u)), var(--f18, 0px)); color: #B9CFC3; }
.stm-sc-btns { display: flex; justify-content: center; gap: calc(1 * var(--u)); margin-top: calc(.8 * var(--u)); }
.stm-sc-btns .btn { font-size: max(calc(1.3 * var(--u)), var(--f18, 0px)); padding: calc(.5 * var(--u)) calc(1.4 * var(--u)); }
`
  });
})();
