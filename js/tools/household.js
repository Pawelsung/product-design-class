/* 工具：家電能量轉換 Household Energy（第 2 節）
   學生：6 張家電卡，一次一張：先選輸入（Electricity／Chemical energy），再從 3 個輸出選一個（順序固定）。
         選錯給提示、可以重選；選對自動組成句子（句型「家電 converts 輸入 into 輸出」）＋中文，🔊 聽、🎤 錄（錄音只存在平板）。
         6 張都完成自動送出。
   投影：6 種家電的全班一次就對比率，標出最多人選錯的一台；點一台放大句子，讓各組代表上台念（x.focus）。
   學生資料（個人）：{ answers: { 家電 id: { input, output, ok, tries } } }　ok = 一次就對（沒有選錯過）、tries = 選錯次數
   活動說明：p.rulesHTML（網頁版說明）；沒有的話退回 p.rulesSlide（原簡報圖）。學生還沒完成任何一台時放在最上面，之後收進「活動說明」；
         投影在還沒有人作答時先顯示說明，老師可以在控制台切換「活動說明／作答統計」（x.rules）。
   課堂狀態：x.focus = 放大的家電 id；x.rules = true／false 投影顯示活動說明（沒設定 = 還沒有人作答時顯示） */
(function () {
  const H = toolLocal({});     // 這台平板的進度：{ cur, s: { id: { input, output, tries, msg } } }
  const REC = toolLocal({}), URLS = toolLocal({});
  let recKey = null, recTimer = null;
  toolLocal(() => { clearTimeout(recTimer); recKey = null; });

  const plainEn = it => it.en.replace(/\s*\(.*?\)\s*/g, "").trim();
  const plainZh = it => it.zh.replace(/\s*（.*?）\s*/g, "").trim();
  const article = w => (/^[aeiou]/i.test(w) ? "an " : "a ") + w.toLowerCase();
  /* 句子：A hair dryer converts electricity into heat and motion. */
  const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
  function sentence(p, it) {
    const inp = (p.inputs || []).find(x => x.en === it.input) || { en: it.input, zh: it.input };
    return {
      en: `${cap(article(plainEn(it)))} converts ${inp.en.toLowerCase()} into ${it.output.en}.`,
      zh: `${plainZh(it)}把${inp.zh}轉換成${it.output.zh}。`,
      html: `${esc(cap(article(plainEn(it))))} converts <span class="hh-in">${esc(inp.en.toLowerCase())}</span> into <span class="hh-out">${esc(it.output.en)}</span>.`
    };
  }
  function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  /* 輸出的 3 個選項：用家電 id 決定固定的順序（不會每次重畫就亂跳） */
  const outOpts = it => [it.output].concat(it.wrong || []).slice().sort((a, b) => hash(it.id + a.en) - hash(it.id + b.en));
  const inIcon = en => /chem/i.test(en) ? "🧪" : "⚡";
  /* 活動說明：課程給 rulesHTML（網頁版說明）就用它；否則退回原簡報圖（rulesSlide）；都沒有就不顯示 */
  const hasRules = p => !!(p.rulesHTML || p.rulesSlide);
  const rulesBox = (p, big) => p.rulesHTML
    ? `<div class="hh-rules hh-rules-html${big ? " big" : ""}">${p.rulesHTML}</div>`
    : p.rulesSlide ? `<img class="hh-rules${big ? " big" : ""}" src="${TT.slide(p.rulesSlide)}" alt="${esc(p.title ? p.title + "：" : "")}活動說明">` : "";
  const gs = p => H[p.id] || (H[p.id] = { cur: 0, s: {} });
  const st = (p, id) => { const g = gs(p); return g.s[id] || (g.s[id] = { input: null, output: null, tries: 0, msg: null }); };

  function recBox(key, open) {
    const url = URLS[key], on = recKey === key;
    return `<div class="hh-rec">
      ${on ? `<button class="btn hh-stop" data-act="tool" data-op="recstop" data-k="${esc(key)}">⏹ ${TT.bi("Stop", "停止錄音")}</button><span class="hh-dot">● 錄音中 Recording…</span>`
        : `<button class="btn" data-act="tool" data-op="rec" data-k="${esc(key)}" ${open && !recKey ? "" : "disabled"}>🎤 ${TT.bi(url ? "Record again" : "Record", url ? "再錄一次" : "錄自己念")}</button>`}
      ${url && !on ? `<audio class="hh-audio" controls aria-label="我的錄音" src="${esc(url)}"></audio>` : ""}
    </div>`;
  }
  function stats(p, api) {
    const rows = api.people(p.id).map(r => (r.data || r.sent || {}).answers || {});
    const out = {};
    (p.items || []).forEach(it => { const a = rows.map(x => x[it.id]).filter(Boolean); out[it.id] = { n: a.length, ok: a.filter(x => x.ok).length }; });
    return out;
  }

  /* 投影要不要顯示活動說明：老師切換過就照老師的；沒切換過 = 還沒有人作答時顯示 */
  function showRules(p, x, api) {
    if (!hasRules(p)) return false;
    if (typeof x.rules === "boolean") return x.rules;
    const S = stats(p, api);
    return !(p.items || []).some(it => S[it.id].n);
  }

  registerTool("household", {
    answerable: true,
    student(p, api) {
      const items = p.items || [], inputs = p.inputs || [], mine = api.val(p) || {}, ans = mine.answers || {}, open = api.isOpen(p), g = gs(p);
      if (g.cur >= items.length) g.cur = 0;
      const it = items[g.cur]; if (!it) return "";
      const s = st(p, it.id), saved = ans[it.id];
      const inputOk = saved || s.input === it.input, done = !!saved || s.output === it.output.en;
      const nDone = items.filter(x => ans[x.id]).length;
      const strip = `<div class="hh-strip" role="group" aria-label="選一台家電">${items.map((x, i) => `<button data-act="tool" data-op="go" data-i="${i}" aria-pressed="${i === g.cur}" class="${ans[x.id] ? "ok" : ""}" aria-label="${esc(x.zh)}${ans[x.id] ? "，已完成" : ""}">${x.icon}${ans[x.id] ? `<i>✓</i>` : ""}</button>`).join("")}<span class="small muted">${nDone} / ${items.length}</span></div>`;
      const inObj = inputOk ? inputs.find(x => x.en === it.input) || { en: it.input, zh: "" } : null;
      const flow = `<div class="hh-flow"><span class="hh-box ${inputOk ? "in" : ""}">${inputOk ? `${inIcon(inObj.en)} ${TT.bi(inObj.en, inObj.zh)}` : "？"}</span><span class="hh-arr">➜</span><span class="hh-dev">${it.icon}</span><span class="hh-arr">➜</span><span class="hh-box ${done ? "out" : ""}">${done ? TT.bi(it.output.en, it.output.zh) : "？"}</span></div>`;
      let body = "";
      if (!inputOk) {
        body = `<p class="hh-q">${TT.bi("What goes in?", "① 輸入的能量是什麼？")}</p><div class="hh-opts two">${inputs.map(x => `<button class="hh-opt ${s.input === x.en ? "bad" : ""}" data-act="tool" data-op="in" data-v="${esc(x.en)}" ${open ? "" : "disabled"}>${inIcon(x.en)} ${TT.bi(x.en, x.zh)}</button>`).join("")}</div>`;
      } else if (!done) {
        body = `<p class="hh-q">${TT.bi("What comes out?", "② 轉換成什麼？")}</p><div class="hh-opts">${outOpts(it).map(o => `<button class="hh-opt ${s.output === o.en ? "bad" : ""}" data-act="tool" data-op="out" data-v="${esc(o.en)}" ${open ? "" : "disabled"}>${TT.bi(o.en, o.zh)}</button>`).join("")}</div>`;
      } else {
        const sen = sentence(p, it);
        const next = items.findIndex((x, i) => i > g.cur && !ans[x.id]), nextI = next >= 0 ? next : items.findIndex(x => !ans[x.id]);
        body = `<div class="hh-sen"><div class="en">${sen.html}</div><div class="zh">${esc(sen.zh)}</div></div>
          <div class="row">${TT.speakBtn(sen.en, "Listen 聽")}</div>${recBox(p.id + ":" + it.id, open)}
          ${nextI >= 0 && nextI !== g.cur ? `<button class="btn primary block" data-act="tool" data-op="go" data-i="${nextI}">${TT.bi("Next", "下一台")} ▶</button>` : ""}`;
      }
      const msg = s.msg && !done ? `<div class="banner bad hh-msg">${esc(s.msg)}</div>` : "";
      const all = nDone >= items.length ? `<div class="banner ok">✓ 6 台都完成了！練習念句子，準備上台。<br><span class="small">All done! Practice the sentences.</span></div>` : "";
      const rules = !hasRules(p) ? "" : nDone ? `<details class="hh-rules-d"><summary>活動說明 Rules</summary>${rulesBox(p)}</details>` : rulesBox(p);
      return `${rules}${strip}<div class="hh-card"><div class="hh-name">${TT.bi(it.en, it.zh, "big")}</div>${flow}${body}${msg}</div>${all}${api.statusBox ? api.statusBox(p) : ""}`;
    },
    async studentClick(p, el, api) {
      const op = el.dataset.op, items = p.items || [], g = gs(p);
      if (op === "go") { g.cur = +el.dataset.i || 0; api.render(true); return; }
      const it = items[g.cur]; if (!it) return;
      const s = st(p, it.id), zh = plainZh(it);
      // 老師收件後，畫面還沒換成鎖住的樣子前點到選項：不算
      if ((op === "in" || op === "out") && !api.isOpen(p)) { api.render(true); return; }
      if (op === "in") {
        s.input = el.dataset.v;
        if (s.input !== it.input) { s.tries++; s.msg = it.input === "Electricity" ? `再想想：${zh}要插電才能用喔！` : `再想想：${zh}不用插電，它用的是電池或燃料裡儲存的能量。`; }
        else s.msg = null;
        api.render(true); return;
      }
      if (op === "out") {
        s.output = el.dataset.v;
        if (s.output !== it.output.en) {
          s.tries++; const w = (it.wrong || []).find(o => o.en === s.output);
          s.msg = `再想想：${zh}用的時候，主要不是產生「${w ? w.zh : s.output}」。你會看到光、感覺到熱、看到東西轉動，還是變冷？`;
          api.render(true); return;
        }
        s.msg = null;
        const sen = sentence(p, it); TT.speak(sen.en);
        const mine = Object.assign({}, api.val(p) || {}); mine.answers = Object.assign({}, mine.answers || {});
        if (!mine.answers[it.id]) {
          mine.answers[it.id] = { input: it.input, output: it.output.en, ok: s.tries === 0, tries: s.tries };
          api.setVal(p, null, mine);
          if (items.every(x => mine.answers[x.id])) { api.render(true); await api.save(p, null, true); }
          else api.queueDraft(p, null);
        }
        api.render(true); return;
      }
      if (op === "rec") {
        const key = el.dataset.k, r = REC[key] || (REC[key] = TT.recorder());
        try { await r.start(); } catch (e) { api.toast("這台平板不能錄音（沒有麥克風或沒有允許）。可以先跟著 🔊 念。"); return; }
        recKey = key; clearTimeout(recTimer);
        recTimer = setTimeout(async () => { if (recKey === key) { URLS[key] = await r.stop(); recKey = null; api.render(true); } }, 15000);
        api.render(true); return;
      }
      if (op === "recstop") {
        const key = el.dataset.k, r = REC[key]; clearTimeout(recTimer);
        if (r) URLS[key] = await r.stop();
        recKey = null; api.render(true);
      }
    },
    screen(p, x, api) {
      const items = p.items || [], S = stats(p, api);
      const doneN = api.people(p.id).filter(r => r.sent && Object.keys(r.sent.answers || {}).length >= items.length).length;
      const rate = id => S[id].n ? S[id].ok / S[id].n : null;
      let worst = null; items.forEach(it => { const r = rate(it.id); if (r !== null && r < 1 && (worst === null || r < rate(worst))) worst = it.id; });
      const f = x.focus && items.find(it => it.id === x.focus);
      if (f) {
        const sen = sentence(p, f), r = rate(f.id);
        return `<div class="hh-focus"><div class="hh-f-head"><span class="hh-f-ic">${f.icon}</span><span class="hh-f-name">${TT.bi(f.en, f.zh)}</span></div>
          <button class="hh-f-sen" data-act="toolsay" data-text="${esc(sen.en)}"><span class="en">${sen.html}</span><span class="zh">${esc(sen.zh)}</span><span class="spk">🔊</span></button>
          <div class="hh-f-foot"><div class="sc-hint">Each group sends one representative to read. 各組派一位代表上台念${r !== null ? `・全班一次就對 ${Math.round(r * 100)}%` : ""}</div>
          <button class="btn sm" data-act="tool" data-op="focus" data-id="">← 回到全部 Back</button></div></div>`;
      }
      if (showRules(p, x, api)) return `<div class="hh-sc">${rulesBox(p, true)}<div class="sc-hint">全部完成 <b>${doneN}</b> / ${api.T.session.seats} 人・學生開始作答後，投影會自動換成作答統計（控制台也可以切換）</div></div>`;
      return `<div class="hh-sc"><div class="sc-hint">一次就選對的比率・全部完成 <b>${doneN}</b> / ${api.T.session.seats} 人・點一台家電放大句子</div>
        <div class="hh-grid">${items.map(it => { const r = rate(it.id); return `<button class="hh-tile ${worst === it.id ? "worst" : ""}" data-act="tool" data-op="focus" data-id="${esc(it.id)}">
          ${worst === it.id ? `<span class="hh-badge">最多人選錯 Most missed</span>` : ""}<span class="ic">${it.icon}</span>${TT.bi(plainEn(it), plainZh(it))}
          <span class="pct">${r === null ? "—" : Math.round(r * 100) + "%"}</span><span class="bar"><span style="width:${r === null ? 0 : r * 100}%"></span></span><span class="n">${S[it.id].n} 人作答</span></button>`; }).join("")}</div></div>`;
    },
    dock(p, x, api) {
      if (!hasRules(p)) return "";
      const on = api && api.people ? showRules(p, x, api) : !!x.rules;
      return { name: "投影顯示什麼", html: `<button data-act="tool" data-op="rules" data-v="1" aria-pressed="${on && !x.focus}">📋 活動說明</button><button data-act="tool" data-op="rules" data-v="0" aria-pressed="${!on && !x.focus}">📊 作答統計</button>` };
    },
    controls(p, x) {
      return `<div class="t-sec"><h3>放大一台家電到投影（代表上台念；再按一次收回）</h3><div class="pillset" role="group" aria-label="放大哪一台家電到投影">${(p.items || []).map(it => `<button data-act="tool" data-op="focus" data-id="${esc(it.id)}" aria-pressed="${x.focus === it.id}">${it.icon} ${esc(plainZh(it))}</button>`).join("")}</div></div>`;
    },
    async teacherClick(p, el, api) {
      if (el.dataset.op === "focus") { const id = el.dataset.id || null; await api.patchState(s => { const x = api.pg(s, p.id); x.focus = id && x.focus !== id ? id : null; }); }
      if (el.dataset.op === "rules") { const v = el.dataset.v === "1"; await api.patchState(s => { const x = api.pg(s, p.id); x.rules = v; x.focus = null; }); }
    },
    demo(p) {
      const answers = {};
      (p.items || []).forEach(it => { const ok = Math.random() < (it.id === "fridge" || it.id === "dryer" ? .45 : .8); answers[it.id] = { input: it.input, output: it.output.en, ok, tries: ok ? 0 : 1 + Math.floor(Math.random() * 2) }; });
      return { answers };
    },
    /* 計分：一次就對的台數／教材的台數 */
    score(p, { data }) {
      const a = data.answers || {}, items = p.items || [], done = items.filter(it => a[it.id]);
      return done.length ? { got: done.filter(it => a[it.id].ok).length, max: items.length, note: done.length < items.length ? `只完成 ${done.length} 台` : "", partial: done.length < items.length } : null;
    },
    summary(p, d) {
      const a = d.answers || {}, items = p.items || [], done = items.filter(it => a[it.id]);
      if (!done.length) return "";
      const miss = done.filter(it => !a[it.id].ok).map(it => plainZh(it));
      return `完成 ${done.length}/${items.length}・一次就對 ${done.length - miss.length}${miss.length ? `・選錯過：${miss.join("、")}` : ""}`;
    },
    css: `
.hh-strip { display: flex; gap: 6px; align-items: center; margin-bottom: 10px; flex-wrap: wrap; }
.hh-strip button { position: relative; width: 44px; height: 44px; border-radius: 12px; border: 2px solid var(--line); background: var(--white); font-size: 1.4rem; }
.hh-strip button[aria-pressed="true"] { border-color: var(--green); box-shadow: 0 0 0 2px var(--chip); }
.hh-strip button.ok { background: var(--ok-soft); }
.hh-strip button i { position: absolute; right: -4px; bottom: -4px; font-style: normal; font-size: .82rem; background: var(--ok); color: #fff; border-radius: 50%; width: 18px; height: 18px; line-height: 18px; }
.hh-strip .small { margin-left: auto; }
.hh-card { background: var(--white); border: 2px solid var(--green); border-radius: 16px; padding: 14px; display: grid; gap: 12px; }
.hh-name .bi.big .en { font-size: 1.4rem; }
.hh-flow { display: grid; grid-template-columns: 1fr auto auto auto 1fr; gap: 6px; align-items: center; }
.hh-box { min-height: 54px; border: 2px dashed var(--line); border-radius: 12px; display: flex; align-items: center; justify-content: center; text-align: center; gap: 4px; padding: 4px 6px; color: var(--muted); font-size: .92rem; }
.hh-box.in { border-style: solid; border-color: var(--blue); background: var(--blue-soft); color: var(--ink); }
.hh-box.out { border-style: solid; border-color: var(--gold); background: var(--gold-soft); color: var(--ink); animation: hh-pop .3s ease-out; }
.hh-dev { font-size: 2.4rem; }
.hh-arr { color: var(--muted); font-weight: 700; }
.hh-q { margin: 0; font-size: 1.05rem; }
.hh-opts { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.hh-opts.two { grid-template-columns: 1fr 1fr; }
.hh-opt { border: 2px solid var(--line); background: var(--white); border-radius: 12px; padding: 14px 8px; min-height: 60px; display: flex; gap: 6px; align-items: center; justify-content: center; text-align: center; color: var(--ink); }
.hh-opt:not(:disabled):hover { border-color: var(--green); }
.hh-opt.bad { border-color: var(--red); background: var(--red-soft); animation: hh-shake .35s; }
.hh-opt:disabled { opacity: .55; }
@keyframes hh-shake { 0%, 100% { transform: translateX(0); } 25% { transform: translateX(-5px); } 75% { transform: translateX(5px); } }
@keyframes hh-pop { from { transform: scale(.85); } to { transform: scale(1); } }
.hh-msg { margin: 0; }
.hh-sen { background: var(--card); border-radius: 12px; padding: 12px; }
.hh-sen .en { font-size: 1.2rem; font-weight: 700; }
.hh-sen .zh { color: var(--muted); }
.hh-in { color: var(--blue); }
.hh-out { color: #9A6B00; }
.hh-rec { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
.hh-stop { background: var(--red); color: #fff; border-color: var(--red); }
.hh-dot { color: var(--red); font-weight: 700; animation: hh-blink 1s infinite; }
@keyframes hh-blink { 50% { opacity: .35; } }
.hh-audio { height: 40px; max-width: 100%; }
.hh-card .bi .zh { font-size: max(.85em, 13px); }
.hh-sc { display: flex; flex-direction: column; gap: calc(1 * var(--u)); flex: 1; min-height: 0; }
.hh-grid { display: grid; grid-template-columns: repeat(3, 1fr); grid-template-rows: repeat(2, minmax(0, 1fr)); gap: calc(1 * var(--u)); flex: 1; min-height: 0; }
.hh-tile { position: relative; display: grid; grid-template-columns: 1fr auto auto 1fr; align-content: center; justify-items: center; align-items: center; gap: calc(.3 * var(--u)) calc(.5 * var(--u)); line-height: 1.25; background: var(--white); border: 2px solid var(--line); border-radius: calc(1.2 * var(--u)); padding: calc(.6 * var(--u)) calc(.3 * var(--u)); font-size: max(calc(1.5 * var(--u)), var(--f18, 0px)); color: var(--ink); }
.hh-tile .ic { grid-column: 2; font-size: calc(3.2 * var(--u)); line-height: 1; }
.hh-tile .ic + .bi { grid-column: 3; }
.hh-tile .pct { grid-column: 1 / -1; font-family: var(--mono); font-weight: 700; font-size: max(calc(2.3 * var(--u)), var(--f21, 0px)); color: var(--ok-ink); }
.hh-tile .bar { grid-column: 1 / -1; justify-self: stretch; margin: 0 8%; height: calc(1 * var(--u)); background: var(--card); border-radius: 999px; overflow: hidden; }
.hh-tile .bar span { display: block; height: 100%; background: var(--green-2); border-radius: 999px; transition: width .4s; }
.hh-tile .n { grid-column: 1 / -1; color: var(--muted); font-size: max(calc(1.2 * var(--u)), var(--f18, 0px)); }
.hh-tile.worst { border-color: var(--red); background: var(--red-soft); }
.hh-tile.worst .pct { color: var(--red-ink); }
.hh-tile.worst .bar span { background: var(--red); }
.hh-badge { grid-column: 1 / -1; text-align: center; line-height: 1.2; background: var(--red); color: #fff; border-radius: 999px; padding: calc(.2 * var(--u)) calc(.5 * var(--u)); font-size: max(calc(1.1 * var(--u)), var(--f18, 0px)); font-weight: 700; }
.hh-focus { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: calc(1.2 * var(--u)); flex: 1; min-height: 0; text-align: center; }
.hh-f-head { display: flex; align-items: center; gap: calc(1.4 * var(--u)); }
.hh-f-ic { font-size: calc(6.5 * var(--u)); line-height: 1; }
.hh-f-name { font-size: max(calc(2.2 * var(--u)), var(--f18, 0px)); text-align: left; }
.hh-f-foot { display: flex; align-items: center; gap: calc(1 * var(--u)); }
.hh-f-sen { display: grid; gap: calc(.6 * var(--u)); background: var(--white); border: 2px solid var(--green); border-radius: calc(1.4 * var(--u)); padding: calc(1.6 * var(--u)) calc(3 * var(--u)); color: var(--ink); max-width: 92%; }
.hh-f-sen .en { font-size: calc(3.4 * var(--u)); font-weight: 700; line-height: 1.25; }
.hh-f-sen .zh { font-size: max(calc(2 * var(--u)), var(--f18, 0px)); color: var(--muted); }
.hh-f-sen .spk { font-size: max(calc(2 * var(--u)), var(--f18, 0px)); }
.hh-tile .bi .zh { font-size: max(.85em, var(--f18, 0px)); }
.hh-f-name .bi .zh { font-size: max(.85em, var(--f18, 0px)); }
.hh-f-foot .btn { font-size: var(--f18, .85rem); }
.hh-rules { width: 100%; border-radius: 12px; display: block; margin-bottom: 10px; }
.hh-rules-html { background: var(--white); border: 1px solid var(--line); padding: 12px 14px; font-size: .95rem; }
.hh-rules-html.big { flex: 1; min-height: 0; margin: 0; display: flex; flex-direction: column; justify-content: center; font-size: max(calc(2.4 * var(--u)), var(--f18, 0px)); border-radius: calc(1.2 * var(--u)); padding: calc(2 * var(--u)) calc(3 * var(--u)); }
img.hh-rules.big { flex: 1; min-height: 0; object-fit: contain; margin: 0; }
.hh-rules-d { margin-bottom: 10px; }
.hh-rules-d summary { cursor: pointer; font-weight: 700; color: var(--green); }
.hh-rules-d .hh-rules { margin: 8px 0 0; }
`
  });
})();
