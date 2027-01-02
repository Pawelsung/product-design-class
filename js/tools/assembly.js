/* 工具：組裝闖關 Assembly Quest（第 4 節，小組頁 scope "g"）
   平板顯示目前這一步：老師實拍照片（步驟的 photo；沒有就退回簡報原圖）＋英文步驟＋中文＋🔊。這一題的送出代表按「Done 完成這一步」進到下一步（也可以「上一步」回去改），
   其他組員唯讀看到同一個進度。全部完成後顯示句型 p.say 讓學生練說。
   小組資料：{ done: [步驟 id...], at: { 步驟 id: 完成時間 } }，每按一次就送出。
   投影：各組進度賽跑（每步一格＋目前在做哪一步），最先完成的組顯示 🏆；卡在同一步超過 5 分鐘標黃色提醒老師。 */
(function () {
  const STUCK = 5 * 60 * 1000;
  const fill3 = { en: ["build the car body", "to install the gears", "test the car"], zh: ["組裝車體", "安裝齒輪", "測試車子"] };
  function fillSay(say) {   // 句型的範例答案（有 3 個空格才自動帶入）
    const pe = say.en.split("___"), pz = say.zh.split("＿");
    return {
      en: pe.length === 4 ? pe.map((s, i) => s + (fill3.en[i] || "")).join("") : say.en,
      zh: pz.length === 4 ? pz.map((s, i) => s + (fill3.zh[i] || "")).join("") : say.zh
    };
  }
  const doneOf = d => (d && Array.isArray(d.done) ? d.done : []);
  const stepImg = s => s.photo || TT.slide(s.slide);   // 老師實拍照片優先，沒有才用簡報截圖

  registerTool("assembly", {
    answerable: true,
    student(p, api) {
      const v = api.val(p) || {}, done = doneOf(v), n = p.steps.length, k = Math.min(done.length, n);
      const ed = api.isOpen(p) && api.iAmRep(p.slot), rep = api.repSeat(p.slot);
      const dots = `<div class="as-dots" role="img" aria-label="進度 ${k} / ${n}">${p.steps.map((s, i) => `<i class="${i < k ? "on" : i === k ? "now" : ""}"></i>`).join("")}</div>`;
      const ro = ed ? "" : `<p class="small muted as-ro">${api.isOpen(p) ? `由${api.repName(rep)}按完成，畫面會自動跟著換。` : ""}</p>`;
      if (k >= n) {
        const ex = fillSay(p.say);
        return `${dots}<div class="as-finish"><h2>🎉 All steps done! 全部完成</h2>
          <p>${TT.bi("Tell your steps in English.", "用英文說出你們的組裝步驟")}</p>
          <div class="as-say"><div class="row">${TT.speakBtn(p.say.en.replace(/_+/g, "blank"), "")}${TT.bi(p.say.en, p.say.zh)}</div></div>
          <div class="as-say ex"><span class="small muted">範例 Example</span><div class="row">${TT.speakBtn(ex.en, "")}${TT.bi(ex.en, ex.zh)}</div></div>
          <ol class="as-recap">${p.steps.map(s => `<li><b>${esc(s.part)}</b>　${esc(s.en)}</li>`).join("")}</ol>
          ${ed ? `<button class="btn ghost" data-act="tool" data-op="back">← 上一步 Back</button>` : ""}${ro}${api.statusBox(p)}</div>`;
      }
      const s = p.steps[k];
      return `${dots}<div class="as-head"><span class="as-no">Step ${k + 1} / ${n}</span><span class="as-part">${esc(s.part)}</span></div>
        <div class="as-split"><img class="as-img" src="${esc(stepImg(s))}"${imgSize(stepImg(s))} decoding="async" alt="步驟 ${k + 1} 照片：${esc(s.zh)}"><div>
        <div class="as-text"><div class="row">${TT.speakBtn(s.en, "")}<span class="as-en">${esc(s.en)}</span></div><div class="as-zh">${esc(s.zh)}</div></div>
        <div class="as-btns"><button class="btn ghost" data-act="tool" data-op="back" ${ed && k > 0 ? "" : "disabled"}>← 上一步 Back</button><button class="btn go" data-act="tool" data-op="done" ${ed ? "" : "disabled"}>✓ Done 完成這一步</button></div>${ro}${api.statusBox(p)}</div></div>`;
    },
    async studentClick(p, el, api) {
      if (!api.isOpen(p) || !api.iAmRep(p.slot)) return;
      const op = el.dataset.op, v = api.val(p) || {}, done = doneOf(v).slice(), at = Object.assign({}, v.at || {});
      if (op === "done") {
        const s = p.steps[done.length]; if (!s) return;
        done.push(s.id); at[s.id] = Clock.now();
        if (done.length >= p.steps.length) TT.speak("All steps done! Great job!");
      } else if (op === "back") {
        const id = done.pop(); if (!id) return; delete at[id];
      } else return;
      el.disabled = true;
      api.setVal(p, null, { done, at });
      api.render(true);
      await api.save(p, null, true);
    },
    studentMount(p, api) {   // 先載入下一張圖，換步驟不用等
      const s = p.steps[doneOf(api.val(p)).length + 1]; if (s) { const im = new Image(); im.src = stepImg(s); }
    },
    screen(p, x, api) {
      const n = p.steps.length, now = Clock.now();
      const rows = api.gids().map(g => {
        const r = api.group(p.id, g), d = (r && (r.data || r.sent)) || {}, done = doneOf(d), k = Math.min(done.length, n);
        const times = Object.values(d.at || {}).filter(t => typeof t === "number");
        const lastT = times.length ? Math.max(...times) : (x.openedAt || null);
        const fin = k >= n ? (d.at || {})[p.steps[n - 1].id] || lastT : null;
        const stuck = x.open && k < n && lastT && now - lastT > STUCK ? Math.floor((now - lastT) / 60000) : 0;
        return { g, k, fin, stuck };
      });
      const first = rows.filter(r => r.fin).sort((a, b) => a.fin - b.fin)[0];
      const doneN = rows.filter(r => r.k >= n).length;
      return `<div class="as-sc"><div class="sc-hint">每完成一步，代表按「完成」・已完成 ${doneN} / ${rows.length} 組${rows.some(r => r.stuck) ? "・<b class=\"as-warn\">黃色＝同一步超過 5 分鐘</b>" : ""}</div>
        ${rows.map(r => { const s = p.steps[r.k]; return `<div class="as-row ${r.stuck ? "stuck" : ""} ${first && first.g === r.g ? "first" : ""} ${r.k >= n ? "fin" : ""}">
          <b class="as-g">第 ${r.g} 組</b>
          <div class="as-track">${p.steps.map((st, i) => `<i class="${i < r.k ? "on" : i === r.k ? "now" : ""} ${st.part.startsWith("Transmission") ? "t" : ""}"></i>`).join("")}</div>
          <span class="as-now">${r.stuck ? `<em>卡 ${r.stuck} 分</em>` : ""}${r.k >= n ? (first && first.g === r.g ? "🏆 第一個完成！" : "✓ 完成") : `<b>${r.k + 1}.</b> ${esc(s.part)}・${esc(s.zh)}`}</span></div>`; }).join("")}
        <div class="as-legend"><span><i class="on"></i>車體 Car body</span><span><i class="on t"></i>傳動 Transmission / Test</span></div></div>`;
    },
    progress(p, api) {
      const n = p.steps.length;
      return `<div class="as-prog">${api.gids().map(g => { const r = api.group(p.id, g), k = Math.min(doneOf(r && r.data).length, n); return `<span class="${k >= n ? "fin" : ""}">第 ${g} 組 <b>${k}/${n}</b></span>`; }).join("")}</div>`;
    },
    demo(p) {
      const k = Math.floor(Math.random() * (p.steps.length + 1)), t0 = Clock.now() - 25 * 60000, done = p.steps.slice(0, k).map(s => s.id), at = {};
      done.forEach((id, i) => { at[id] = t0 + (i + 1) * (90000 + Math.floor(Math.random() * 60000)); });
      return { done, at };
    },
    /* 計分：完成的步數／教材的步數（全組同分） */
    score(p, { data }) { return Array.isArray(data.done) ? { got: p.steps.filter(s => data.done.includes(s.id)).length, max: p.steps.length } : null; },
    summary(p, d) {
      const done = doneOf(d), n = p.steps.length;
      if (!done.length) return "";
      const last = p.steps.find(s => s.id === done[done.length - 1]);
      return done.length >= n ? `全部完成 ${n}/${n}（${fmtClock((d.at || {})[done[done.length - 1]])}）` : `完成 ${done.length}/${n}・做到：${last ? last.part + " " + last.zh : ""}`;
    },
    css: `
.as-dots { display: flex; gap: 4px; margin-bottom: 10px; }
.as-dots i { flex: 1; height: 8px; border-radius: 999px; background: var(--card); }
.as-dots i.on { background: var(--ok); }
.as-dots i.now { background: var(--gold); }
.as-head { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 6px; }
.as-no { font-family: var(--mono); font-weight: 800; font-size: 1.2rem; color: var(--green); }
.as-part { color: var(--muted); }
.as-img { width: 100%; height: auto; border-radius: 12px; border: 1px solid var(--line); background: #fff; display: block; }
.as-text { background: var(--white); border: 1px solid var(--line); border-radius: 12px; padding: 10px 12px; margin-top: 10px; }
@media (min-width: 760px) { .as-split { display: grid; grid-template-columns: 1.4fr 1fr; gap: 14px; align-items: start; } .as-split .as-text { margin-top: 0; } .as-split .as-btns { grid-template-columns: 1fr; } .as-split .as-btns .btn.go { order: -1; } }
.as-en { font-weight: 700; font-size: 1.08rem; }
.as-zh { color: var(--muted); margin-top: 4px; }
.as-btns { display: grid; grid-template-columns: 1fr 2fr; gap: 10px; margin-top: 12px; }
.as-btns .btn.go { padding: 16px; font-size: 1.1rem; }
.as-ro { margin: 6px 0 0; }
.as-finish { display: grid; gap: 10px; }
.as-say { background: var(--gold-soft); border-radius: 12px; padding: 10px 12px; }
.as-say.ex { background: var(--white); border: 1px solid var(--line); }
.as-recap { margin: 0; padding-left: 1.4em; font-size: .9rem; color: var(--muted); }
/* 投影 */
.as-sc { display: grid; gap: calc(.7 * var(--u)); align-content: start; flex: 1; min-height: 0; }
.as-warn { color: #8A6410; }
.as-row { display: grid; grid-template-columns: max(calc(7 * var(--u)), 3.8em) minmax(0, 1.2fr) minmax(0, 1fr); gap: calc(1.2 * var(--u)); align-items: center; background: var(--white); border: 2px solid var(--line); border-radius: calc(.8 * var(--u)); padding: calc(.7 * var(--u)) calc(1 * var(--u)); font-size: max(calc(1.6 * var(--u)), var(--f18, 0px)); }
@media (max-aspect-ratio: 3/2) {
  body.screen .sc .as-sc .as-row { grid-template-columns: max(calc(7 * var(--u)), 3.8em) minmax(0, 1fr) minmax(0, 1.4fr); padding-block: .06em; line-height: 1.25; }
}
.as-row.stuck { background: var(--gold-soft); border-color: var(--gold); }
.as-row.fin { border-color: var(--ok); }
.as-row.first { background: var(--gold-soft); border-color: var(--gold); }
.as-g { font-size: max(calc(1.7 * var(--u)), var(--f18, 0px)); white-space: nowrap; }
.as-track { display: flex; gap: calc(.3 * var(--u)); }
.as-track i, .as-legend i { flex: 1; height: calc(2 * var(--u)); border-radius: calc(.3 * var(--u)); background: var(--card); }
.as-track i.on, .as-legend i.on { background: var(--green-2); }
.as-track i.on.t, .as-legend i.on.t { background: var(--blue); }
.as-track i.now { background: var(--gold); }
.as-now { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.as-now em { font-style: normal; background: var(--gold); color: #3B2600; border-radius: 999px; padding: 0 calc(.6 * var(--u)); margin-right: calc(.6 * var(--u)); font-weight: 700; }
.as-legend { display: flex; gap: calc(2 * var(--u)); font-size: max(calc(1.2 * var(--u)), var(--f18, 0px)); color: var(--muted); }
.as-legend span { display: flex; align-items: center; gap: calc(.5 * var(--u)); }
.as-legend i { display: inline-block; width: calc(2 * var(--u)); flex: none; }
.as-prog { display: flex; flex-wrap: wrap; gap: 6px; }
.as-prog span { background: var(--card); border-radius: 999px; padding: 4px 10px; }
.as-prog span.fin { background: var(--ok-soft); color: var(--ok-ink); }
`
  });
})();
