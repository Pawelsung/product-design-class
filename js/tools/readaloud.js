/* 工具：例句朗讀 Read Aloud（第 1 節，簡報 p.19）
   學生：點詞塊依序排成句子（點錯只會輕輕抖一下，不扣分）→ 排好出現中文、🔊 聽示範 → 🎤 錄自己念（只存在這台平板）→ 下一句。
         三句都排好就自動送出。
   老師：各組派一位上台朗讀，控制台用三色計分（黃 +1、綠 +2、粉 +3，自願加讀 ×2），可以復原上一筆。
   學生資料（個人）：{ done: [句子 id], tries: { 句子 id: 點錯次數 } }
   課堂狀態：x.scores = { 組別: [ { c: "y"|"g"|"p", vol: true|false } ] }、x.hist = [組別...]（復原用）、x.vol = 下一筆要不要 ×2 */
(function () {
  const PTS = { y: 1, g: 2, p: 3 };
  const CNAME = { y: "黃", g: "綠", p: "粉" };
  const G = toolLocal({});     // 每一頁的排句進度（只在這台平板）：{ cur, s: { 句子 id: { used: [k], miss } } }
  const REC = toolLocal({});   // 錄音機：key = 頁面 id + 句子 id
  const URLS = toolLocal({});  // 錄好的聲音（blob 網址，只在這台平板）
  let recKey = null, recTimer = null;
  toolLocal(() => { clearTimeout(recTimer); recKey = null; });

  const entryPts = e => (PTS[e.c] || 0) * (e.vol ? 2 : 1);
  const groupTotal = list => (list || []).reduce((s, e) => s + entryPts(e), 0);

  /* 固定的打亂順序：同一個座號每次看到的一樣（畫面字串才穩定），而且不會剛好是正確順序 */
  function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function bankOrder(sen, seat) {
    const idx = sen.tiles.map((_, k) => k);
    const ord = idx.slice().sort((a, b) => hash(seat + sen.id + a) - hash(seat + sen.id + b) || a - b);
    if (ord.every((k, i) => k === i) && ord.length > 1) ord.push(ord.shift());
    return ord;
  }
  function gs(p) { return G[p.id] || (G[p.id] = { cur: 0, s: {} }); }
  function senState(p, id) { const g = gs(p); return g.s[id] || (g.s[id] = { used: [], miss: 0 }); }

  function recBox(key, open) {
    const url = URLS[key], on = recKey === key;
    return `<div class="ra-rec">
      ${on ? `<button class="btn ra-stop" data-act="tool" data-op="recstop" data-k="${esc(key)}">⏹ ${TT.bi("Stop", "停止錄音")}</button><span class="ra-dot">● 錄音中 Recording…</span>`
        : `<button class="btn" data-act="tool" data-op="rec" data-k="${esc(key)}" ${open && !recKey ? "" : "disabled"}>🎤 ${TT.bi(url ? "Record again" : "Record", url ? "再錄一次" : "錄自己念")}</button>`}
      ${url && !on ? `<audio class="ra-audio" controls aria-label="我的錄音" src="${esc(url)}"></audio>` : ""}
    </div>`;
  }

  registerTool("readaloud", {
    answerable: true,
    student(p, api) {
      const list = p.sentences || [], mine = api.val(p) || {}, done = mine.done || [], open = api.isOpen(p);
      const g = gs(p); if (g.cur >= list.length) g.cur = 0;
      const sen = list[g.cur]; if (!sen) return "";
      const st = senState(p, sen.id), seat = String(api.S.seat || 0);
      const full = st.used.length >= sen.tiles.length || (done.includes(sen.id) && !st.redo);
      const tabs = `<div class="ra-tabs" role="group" aria-label="選一句">${list.map((s, i) => `<button data-act="tool" data-op="go" data-i="${i}" aria-pressed="${i === g.cur}" aria-label="第 ${i + 1} 句${done.includes(s.id) ? "，已完成" : ""}">${done.includes(s.id) ? "✓" : i + 1}</button>`).join("")}<span class="small muted">完成 ${done.length} / ${list.length} 句</span></div>`;
      const placed = full ? sen.tiles : st.used.map(k => sen.tiles[k]);
      const line = `<div class="ra-line ${full ? "full" : ""}">${placed.map(t => `<span class="ra-tile on">${esc(t)}</span>`).join("")}${full ? "" : sen.tiles.slice(placed.length).map(() => `<span class="ra-slot"></span>`).join("")}</div>`;
      let body;
      if (!full) {
        body = `<p class="ra-q">${TT.bi("Tap the words in order.", "依照順序點詞塊，排成句子")}</p>
          <div class="ra-bank">${bankOrder(sen, seat).map(k => st.used.includes(k) ? `<span class="ra-tile ghost">${esc(sen.tiles[k])}</span>`
            : `<button class="ra-tile" data-act="tool" data-op="tile" data-k="${k}" ${open ? "" : "disabled"}>${esc(sen.tiles[k])}</button>`).join("")}</div>`;
      } else {
        const next = list.findIndex((s, i) => i > g.cur && !done.includes(s.id));
        const nextI = next >= 0 ? next : list.findIndex(s => !done.includes(s.id));
        body = `<div class="ra-zh">${esc(sen.zh)}</div>
          <div class="ra-acts">${TT.speakBtn(sen.en, "Listen 聽示範")}</div>
          ${recBox(p.id + ":" + sen.id, open)}
          <div class="row">${nextI >= 0 && nextI !== g.cur ? `<button class="btn primary" data-act="tool" data-op="go" data-i="${nextI}">${TT.bi("Next", "下一句")} ▶</button>` : ""}
          <button class="btn sm ghost" data-act="tool" data-op="redo" ${open ? "" : "disabled"}>↺ 再排一次 Again</button></div>`;
      }
      const all = done.length >= list.length ? `<div class="banner ok">✓ 三句都完成了！可以再聽、再錄，準備上台念。<br><span class="small">All done! Practice and get ready to read on stage.</span></div>` : "";
      return `${tabs}<div class="ra-card">${line}${body}</div>${all}${api.statusBox ? api.statusBox(p) : ""}`;
    },
    async studentClick(p, el, api) {
      const op = el.dataset.op, list = p.sentences || [], g = gs(p);
      if (op === "go") { g.cur = +el.dataset.i || 0; api.render(true); return; }
      const sen = list[g.cur]; if (!sen) return;
      const st = senState(p, sen.id);
      // 老師收件後，畫面還沒換成鎖住的樣子前點到詞塊或「再排一次」：不算
      if ((op === "tile" || op === "redo") && !api.isOpen(p)) { api.render(true); return; }
      if (op === "redo") { g.s[sen.id] = { used: [], miss: 0, redo: true }; api.render(true); return; }
      if (op === "tile") {
        const k = +el.dataset.k, need = sen.tiles[st.used.length];
        if (st.used.includes(k)) return;
        if (sen.tiles[k] !== need) {
          st.miss++;
          el.classList.remove("ra-shake"); void el.offsetWidth; el.classList.add("ra-shake");
          return;
        }
        st.used.push(k);
        if (st.used.length >= sen.tiles.length) {
          TT.speak(sen.en);
          const mine = Object.assign({ done: [], tries: {} }, api.val(p) || {});
          mine.done = (mine.done || []).slice(); mine.tries = Object.assign({}, mine.tries || {});
          if (!mine.done.includes(sen.id)) {
            mine.done.push(sen.id); mine.tries[sen.id] = st.miss;
            api.setVal(p, null, mine);
            if (list.every(s => mine.done.includes(s.id))) { api.render(true); await api.save(p, null, true); }
            else api.queueDraft(p, null);
          }
        }
        api.render(true); return;
      }
      if (op === "rec") {
        const key = el.dataset.k;
        const r = REC[key] || (REC[key] = TT.recorder());
        try { await r.start(); } catch (e) { api.toast("這台平板不能錄音（沒有麥克風或沒有允許）。可以先跟著 🔊 念。"); return; }
        recKey = key; clearTimeout(recTimer);
        recTimer = setTimeout(async () => { if (recKey === key) { URLS[key] = await r.stop(); recKey = null; api.render(true); } }, 15000);
        api.render(true); return;
      }
      if (op === "recstop") {
        const key = el.dataset.k, r = REC[key]; clearTimeout(recTimer);
        if (r) URLS[key] = await r.stop();
        recKey = null; api.render(true); return;
      }
    },
    screen(p, x, api) {
      const list = p.sentences || [], scores = x.scores || {};
      const rows = api.gids().map(g => { const l = scores[g] || []; return { g, score: groupTotal(l), note: l.length ? `${l.length} 次` : "" }; });
      const n = api.people(p.id).filter(r => r.sent && (r.sent.done || []).length >= list.length).length;
      return `<div class="ra-sc">
        <div class="ra-sc-list">${list.map((s, i) => `<button class="ra-sc-s" data-act="toolsay" data-text="${esc(s.en)}"><span class="no">${i + 1}</span><span class="tx"><b>${esc(s.en)}</b><span>${esc(s.zh)}</span></span><span class="spk">🔊</span></button>`).join("")}
          <div class="sc-hint">三句都排好：<b>${n}</b> / ${api.T.session.seats} 人・點句子可以播放示範</div></div>
        <div class="ra-sc-side"><div class="ra-legend"><span class="c y">黃 +1</span><span class="c g">綠 +2</span><span class="c p">粉 +3</span><span class="c v">自願 ×2</span></div>
          ${TT.rankBoard(rows, "分")}</div>
      </div>`;
    },
    controls(p, x, api) {
      const scores = x.scores || {}, hist = x.hist || [];
      const chip = e => `<span class="ra-mini ${e.c}">${PTS[e.c] * (e.vol ? 2 : 1)}</span>`;
      return `<div class="t-sec ra-t"><h3>上台朗讀計分（黃 +1・綠 +2・粉 +3）</h3>
        <button class="btn ${x.vol ? "gold" : ""}" data-act="tool" data-op="vol" aria-pressed="${!!x.vol}">自願加讀 ×2：${x.vol ? "開（下一筆加倍）" : "關"}</button>
        ${api.gids().map(g => { const l = scores[g] || []; return `<div class="ra-t-row"><b>第 ${g} 組</b>
          <button class="ra-cb y" data-act="tool" data-op="add" data-g="${g}" data-c="y">黃 +${x.vol ? 2 : 1}</button>
          <button class="ra-cb g" data-act="tool" data-op="add" data-g="${g}" data-c="g">綠 +${x.vol ? 4 : 2}</button>
          <button class="ra-cb p" data-act="tool" data-op="add" data-g="${g}" data-c="p">粉 +${x.vol ? 6 : 3}</button>
          <span class="ra-t-sum">${groupTotal(l)} 分</span><span class="ra-t-log">${l.map(chip).join("")}</span></div>`; }).join("")}
        <div class="row"><button class="btn sm ghost" data-act="tool" data-op="undo" ${hist.length ? "" : "disabled"}>↶ 復原上一筆${hist.length ? `（第 ${esc(String(hist[hist.length - 1]))} 組）` : ""}</button></div></div>`;
    },
    async teacherClick(p, el, api) {
      const op = el.dataset.op;
      if (op === "vol") await api.patchState(s => { const x = api.pg(s, p.id); x.vol = !x.vol; });
      if (op === "add") {
        const g = el.dataset.g, c = el.dataset.c; if (!PTS[c]) return;
        await api.patchState(s => { const x = api.pg(s, p.id); x.scores = x.scores || {}; x.hist = x.hist || []; (x.scores[g] = x.scores[g] || []).push({ c, vol: !!x.vol }); x.hist.push(g); x.vol = false; });
        api.toast(`第 ${g} 組 ${CNAME[c]} +${PTS[c]}`);
      }
      if (op === "undo") await api.patchState(s => { const x = api.pg(s, p.id); const h = x.hist || []; const g = h.pop(); if (g != null && x.scores && x.scores[g]) x.scores[g].pop(); });
    },
    demo(p) {
      const list = p.sentences || [], k = Math.random() < .85 ? list.length : Math.max(1, list.length - 1);
      const done = list.slice(0, k).map(s => s.id), tries = {};
      done.forEach(id => { tries[id] = Math.random() < .6 ? 0 : 1 + Math.floor(Math.random() * 3); });
      return { done, tries };
    },
    /* 排句子沒有對錯分數（點錯不扣分），有沒有完成看「已交」就好 */
    score() { return null; },
    /* 老師給的組別朗讀分沒有滿分，不能混進得分率：另外列一欄，不加進合計。這一組還沒有分數就回 null */
    scoreExtra(p, { x, g }) { const l = (x.scores || {})[g] || []; return l.length ? { label: "口說加分", value: groupTotal(l) } : null; },
    summary(p, d) {
      const done = d.done || [], total = (p.sentences || []).length;
      if (!done.length) return "";
      const miss = done.reduce((s, id) => s + ((d.tries || {})[id] || 0), 0);
      return `排好 ${done.length}/${total} 句・點錯 ${miss} 次`;
    },
    css: `
.ra-tabs { display: flex; gap: 6px; align-items: center; margin-bottom: 10px; }
.ra-tabs button { width: 40px; height: 40px; border-radius: 50%; border: 2px solid var(--line); background: var(--white); font-weight: 700; }
.ra-tabs button[aria-pressed="true"] { border-color: var(--green); background: var(--green); color: #fff; }
.ra-tabs .small { margin-left: auto; }
.ra-card { background: var(--white); border: 2px solid var(--green); border-radius: 16px; padding: 14px; display: grid; gap: 12px; }
.ra-line { display: flex; flex-wrap: wrap; gap: 6px; min-height: 52px; padding: 8px; background: var(--card); border-radius: 12px; align-items: center; }
.ra-line.full { background: var(--ok-soft); }
.ra-slot { width: 64px; height: 40px; border: 2px dashed var(--line); border-radius: 10px; }
.ra-tile { border: 2px solid var(--green-2); background: var(--white); color: var(--ink); border-radius: 10px; padding: 8px 14px; font-size: 1.1rem; font-weight: 700; min-height: 44px; }
.ra-tile.on { background: var(--green); border-color: var(--green); color: #fff; animation: ra-pop .25s ease-out; }
.ra-tile.ghost { visibility: hidden; }
.ra-tile:disabled { opacity: .5; }
.ra-bank { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; }
.ra-q { margin: 0; }
.ra-shake { animation: ra-shake .35s; border-color: var(--red); }
@keyframes ra-shake { 0%, 100% { transform: translateX(0); } 25% { transform: translateX(-6px); } 75% { transform: translateX(6px); } }
@keyframes ra-pop { from { transform: scale(.8); } to { transform: scale(1); } }
.ra-zh { font-size: 1.1rem; color: var(--muted); }
.ra-acts { display: flex; gap: 8px; }
.ra-rec { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
.ra-stop { background: var(--red); color: #fff; border-color: var(--red); }
.ra-dot { color: var(--red); font-weight: 700; animation: ra-blink 1s infinite; }
@keyframes ra-blink { 50% { opacity: .35; } }
.ra-audio { height: 40px; max-width: 100%; }
.ra-sc { display: grid; grid-template-columns: 1.25fr 1fr; gap: calc(2 * var(--u)); flex: 1; min-height: 0; align-items: start; }
.ra-sc-list { display: grid; gap: calc(1 * var(--u)); }
.ra-sc-s { display: grid; grid-template-columns: calc(3.6 * var(--u)) 1fr auto; gap: calc(1.2 * var(--u)); align-items: center; text-align: left; background: var(--white); border: 2px solid var(--line); border-radius: calc(1 * var(--u)); padding: calc(1.2 * var(--u)) calc(1.6 * var(--u)); }
.ra-sc-s .no { width: calc(3.2 * var(--u)); height: calc(3.2 * var(--u)); border-radius: 50%; background: var(--green); color: #fff; display: grid; place-items: center; font-weight: 700; font-size: calc(1.6 * var(--u)); }
.ra-sc-s .tx { display: grid; }
.ra-sc-s b { font-size: max(calc(2.1 * var(--u)), var(--f18, 0px)); line-height: 1.25; }
.ra-sc-s .tx span { font-size: calc(1.4 * var(--u)); color: var(--muted); }
.ra-sc-s .spk { font-size: max(calc(2 * var(--u)), var(--f18, 0px)); }
.ra-sc-side { display: grid; gap: calc(1.2 * var(--u)); }
.ra-legend { display: flex; gap: calc(.8 * var(--u)); flex-wrap: wrap; }
.ra-legend .c { border-radius: 999px; padding: calc(.3 * var(--u)) calc(1 * var(--u)); font-weight: 700; font-size: calc(1.3 * var(--u)); color: #fff; }
.ra-legend .y, .ra-cb.y, .ra-mini.y { background: var(--c-yellow); }
.ra-legend .g, .ra-cb.g, .ra-mini.g { background: var(--c-green); }
.ra-legend .p, .ra-cb.p, .ra-mini.p { background: #D9709A; }
.ra-legend .v { background: var(--blue); }
.ra-t-row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; padding: 4px 0; border-bottom: 1px solid var(--line); }
.ra-t-row > b { width: 4.2em; }
.ra-cb { border: 0; color: #fff; font-weight: 700; border-radius: 10px; padding: 10px 12px; min-width: 64px; }
.ra-cb:active { filter: brightness(.85); }
.ra-t-sum { font-family: var(--mono); font-weight: 700; margin-left: 4px; }
.ra-t-log { display: flex; gap: 3px; flex-wrap: wrap; }
.ra-mini { color: #fff; border-radius: 6px; font-size: .75rem; padding: 0 5px; font-family: var(--mono); }
`
  });
})();
