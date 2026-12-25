/* 工具：競賽計分板 Contest Board（第 6 節）
   學生不用作答。老師在控制台逐組登錄：受風距離（120/90/60/30/不轉）、行進距離 cm 與秒數（自動算速度、換算等第）、
   車體結構與風扇設計 A–E。四項等第 A=5…E=1 加總成總分。
   課堂狀態：state.pages[頁面].scores = { 組別: { wind, dist, time, body, fan } }
     wind：120|90|60|30|0（cm，0＝不轉）；dist：cm；time：秒；body、fan："A"–"E"
   有帶入第 5 節的扇葉設計（state.fan[組別].predictDist / predictSpeed）時，投影多一欄「預測 vs 實際」，猜得最準的組標 🎯。 */
(function () {
  const PTS = { A: 5, B: 4, C: 3, D: 2, E: 1 };
  const LETTERS = ["A", "B", "C", "D", "E"];
  const ITEMS = [["wind", "Wind", "受風距離"], ["speed", "Speed", "行進速度"], ["body", "Body", "車體結構"], ["fan", "Fan", "風扇設計"]];
  let sel = null; // 控制台目前登錄哪一組（只在這台）

  const R = p => p.rubric || CONTEST_RUBRIC;
  const speedOf = s => s && +s.dist > 0 && +s.time > 0 ? Math.round(s.dist / s.time * 10) / 10 : null;
  function windGrade(p, s) { if (!s || s.wind == null) return null; const l = R(p).wind.levels.find(l => +s.wind >= l[2]); return l ? l[0] : "E"; }
  function speedGrade(p, s) { const v = speedOf(s); if (v == null) return null; const l = R(p).speed.levels.find(l => v >= l[2]); return l ? l[0] : "E"; }
  function grades(p, s) { return { wind: windGrade(p, s), speed: speedGrade(p, s), body: s && s.body || null, fan: s && s.fan || null }; }
  function total(p, s) { const g = grades(p, s); return ITEMS.reduce((t, [k]) => t + (g[k] ? PTS[g[k]] : 0), 0); }
  /* 有沒有登錄過：清空過的 {}、存成空白的都不算 */
  const hasScore = s => !!s && Object.keys(s).some(k => s[k] != null && s[k] !== "");
  /* 排名：總分高的在前，同分比速度；完全沒登錄的組排最後、不給名次 */
  function ranking(p, scores, G) {
    const rows = G.map(g => { const s = scores[g] || null; return { g, s, total: total(p, s), speed: speedOf(s), has: hasScore(s) }; });
    rows.sort((a, b) => (b.has - a.has) || (b.total - a.total) || ((b.speed || 0) - (a.speed || 0)) || a.g - b.g);
    let rank = 0, prev = null;
    rows.forEach((r, i) => { if (!r.has) { r.rank = null; return; } const key = r.total + "|" + (r.speed || 0); if (key !== prev) rank = i + 1; prev = key; r.rank = rank; });
    return rows;
  }
  /* 預測 vs 實際：速度誤差（相對）＋受風距離誤差（/120），加總最小的組最準 */
  function predError(fan, s) {
    if (!fan || !s) return null;
    const v = speedOf(s); let e = 0, n = 0;
    if (+fan.predictSpeed > 0 && v != null) { e += Math.abs(fan.predictSpeed - v) / Math.max(v, 1); n++; }
    if (fan.predictDist && s.wind != null) { e += Math.abs(fan.predictDist - s.wind) / 120; n++; }
    return n === 2 ? e : null;
  }
  const windTxt = w => w == null ? "—" : +w === 0 ? "不轉" : w + " cm";
  const gradeChip = (g, extra) => g ? `<span class="ct-g g${g}">${g}</span>${extra ? `<small>${esc(extra)}</small>` : ""}` : `<span class="ct-g none">—</span>`;
  const medal = r => r === 1 ? "🥇" : r === 2 ? "🥈" : r === 3 ? "🥉" : r ? String(r) : "";
  const fanOf = (state, g) => state && state.fan && state.fan[g] || null;
  function demoScores(G) {
    const pick = a => a[Math.floor(Math.random() * a.length)], out = {};
    G.forEach(g => { const time = pick([8, 10, 12, 15, 20]); out[g] = { wind: pick([120, 90, 90, 60, 30, 0]), dist: pick([60, 80, 100, 120, 150]), time, body: pick(["A", "B", "B", "C", "D"]), fan: pick(["A", "B", "C", "C", "D"]) }; });
    return out;
  }

  registerTool("contest", {
    student(p, api) {
      const scores = api.ps(p).scores || {}, my = api.S.group, G = Object.keys(groupSeats(api.S.session.groups || {})).map(Number).sort((a, b) => a - b);
      const rows = ranking(p, scores, G), me = rows.find(r => r.g === my), s = scores[my] || null, gr = grades(p, s), v = speedOf(s);
      const card = me && me.has
        ? `<div class="ct-me"><div class="ct-me-h"><b>第 ${my} 組</b><span class="ct-rank">${medal(me.rank)} 第 ${me.rank} 名 / ${rows.filter(r => r.has).length} 組</span><span class="ct-total">${me.total}<small> / 20</small></span></div>
           <div class="ct-me-g">
             <div>${TT.bi("Wind", "受風距離")}${gradeChip(gr.wind, windTxt(s.wind))}</div>
             <div>${TT.bi("Speed", "行進速度")}${gradeChip(gr.speed, v != null ? `${s.dist} cm ÷ ${s.time} 秒 = ${v} cm/s` : "")}</div>
             <div>${TT.bi("Body", "車體結構")}${gradeChip(gr.body)}</div>
             <div>${TT.bi("Fan", "風扇設計")}${gradeChip(gr.fan)}</div></div></div>`
        : `<div class="banner wait">${TT.bi("Waiting for your test…", "老師還沒登錄你們組的成績，測完就會出現在這裡。")}</div>`;
      const others = rows.filter(r => r.has && r.g !== my);
      const list = others.length ? `<div class="ct-others"><b>${TT.bi("Ranking", "其他組名次")}</b>${others.map(r => `<span>${medal(r.rank)} 第 ${r.g} 組</span>`).join("")}</div>` : "";
      const rub = R(p);
      const table = `<table class="ct-rub"><thead><tr><th></th>${ITEMS.map(([k, en, zh]) => `<th>${TT.bi(en, zh)}</th>`).join("")}</tr></thead><tbody>${LETTERS.map((L, i) => `<tr><th>${L}<small>${PTS[L]} 分</small></th>${ITEMS.map(([k]) => `<td class="${gr[k] === L ? "hit" : ""}">${esc(rub[k].levels[i][1])}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
      return `<div class="ct">${card}${list}<h3 class="ct-h">${TT.bi("Scoring rubric", "評分標準（你們組的等第會亮起來）")}</h3><div class="ct-rub-wrap">${table}</div></div>`;
    },
    screen(p, x, api) {
      const scores = x.scores || {}, G = api.gids(), state = api.st(), hasFan = !!state.fan && Object.keys(state.fan).length > 0;
      const rows = ranking(p, scores, G);
      let best = null, bestE = Infinity;
      if (hasFan) rows.forEach(r => { const e = predError(fanOf(state, r.g), r.s); if (e != null && e < bestE) { bestE = e; best = r.g; } });
      const maxT = 20;
      const trs = rows.map(r => {
        const s = r.s || {}, gr = grades(p, r.s), v = r.speed, fan = fanOf(state, r.g);
        const pred = hasFan ? `<td class="ct-pred">${fan ? `<span>${fan.predictDist ? fan.predictDist + " cm" : "?"} → <b>${windTxt(s.wind)}</b></span><span>${+fan.predictSpeed > 0 ? fan.predictSpeed : "?"} → <b>${v != null ? v : "—"}</b> cm/s</span>` : `<span class="muted">沒有預測</span>`}${best === r.g ? `<em>🎯 最準</em>` : ""}</td>` : "";
        return `<tr class="${r.rank === 1 ? "top" : ""} ${r.has ? "" : "wait"}"><td class="ct-rk">${medal(r.rank) || "—"}</td><td class="ct-gn">第 ${r.g} 組</td>
          <td>${gradeChip(gr.wind, s.wind != null ? windTxt(s.wind) : "")}</td><td>${gradeChip(gr.speed, v != null ? v + " cm/s" : "")}</td><td>${gradeChip(gr.body)}</td><td>${gradeChip(gr.fan)}</td>
          <td><div class="ct-tot"><div class="ct-bar"><b style="width:${r.total / maxT * 100}%"></b></div><span>${r.has ? r.total : "—"}</span></div></td>${pred}</tr>`;
      });
      const done = rows.filter(r => r.has).length;
      // 分成上下兩張同欄寬的表：放得下就接成一張（第二張表頭收起來），放不下（4:3）就由 data-pager 輪播，字才能維持 18pt
      const half = Math.ceil(trs.length / 2);
      const colgroup = `<colgroup>${(hasFan ? [5, 9, 13, 15, 7, 6, 12, 33] : [7, 14, 19, 22, 10, 10, 18]).map(w => `<col style="width:${w}%">`).join("")}</colgroup>`;
      return `<div class="sc-hint">四項等第 A＝5 分 … E＝1 分，滿分 20・已登錄 ${done} / ${G.length} 組${hasFan ? "・右欄對照第 5 節的預測，🎯＝猜得最準" : ""}</div>
        <div class="ct-pages" data-pager>${[trs.slice(0, half), trs.slice(half)].filter(a => a.length).map(a => `<table class="ct-board ${hasFan ? "wide" : ""}">${colgroup}<thead><tr><th>名次</th><th>組別</th><th>${TT.bi("Wind", "受風")}</th><th>${TT.bi("Speed", "速度")}</th><th>${TT.bi("Body", "車體")}</th><th>${TT.bi("Fan", "風扇")}</th><th>${TT.bi("Total", "總分")}</th>${hasFan ? `<th>${TT.bi("Predict → Actual", "預測 → 實際")}</th>` : ""}</tr></thead><tbody>${a.join("")}</tbody></table>`).join("")}</div>`;
    },
    controls(p, x, api) {
      const scores = x.scores || {}, G = api.gids();
      if (sel == null || !G.includes(sel)) sel = G[0];
      const s = scores[sel] || {}, gr = grades(p, s), v = speedOf(s);
      const btns = (op, list, cur) => list.map(([val, label]) => `<button class="btn ${String(cur) === String(val) ? "primary" : ""}" data-act="tool" data-op="${op}" data-v="${val}" aria-pressed="${String(cur) === String(val)}">${label}</button>`).join("");
      const tabs = G.map(g => { const t = total(p, scores[g]); return `<button class="btn sm ${g === sel ? "primary" : ""}" data-act="tool" data-op="sel" data-v="${g}" aria-pressed="${g === sel}">第 ${g} 組${scores[g] ? `・${t}` : ""}</button>`; }).join("");
      return `<div class="t-sec ct-ctl"><h3>登錄成績：第 ${sel} 組（總分 ${total(p, s)} / 20）</h3>
        <div class="row ct-tabs" role="group" aria-label="登錄哪一組">${tabs}</div>
        <div class="ct-f"><b>受風距離</b>${gradeChip(gr.wind)}<div class="row" role="group" aria-label="受風距離">${btns("wind", [[120, "120 cm"], [90, "90 cm"], [60, "60 cm"], [30, "30 cm"], [0, "不轉"]], s.wind)}</div></div>
        <div class="ct-f"><b>行進速度</b>${gradeChip(gr.speed, v != null ? v + " cm/s" : "")}<div class="row"><label>距離 <input id="ct-dist" type="number" min="0" step="1" inputmode="decimal" value="${s.dist != null ? s.dist : ""}" style="width:90px"> cm</label><label>時間 <input id="ct-time" type="number" min="0" step="0.1" inputmode="decimal" value="${s.time != null ? s.time : ""}" style="width:90px"> 秒</label><button class="btn primary" data-act="tool" data-op="run">儲存距離與秒數</button></div></div>
        <div class="ct-f"><b>車體結構</b>${gradeChip(gr.body)}<div class="row" role="group" aria-label="車體結構等第">${btns("body", LETTERS.map(L => [L, L]), s.body)}</div></div>
        <div class="ct-f"><b>風扇設計</b>${gradeChip(gr.fan)}<div class="row" role="group" aria-label="風扇設計等第">${btns("fan", LETTERS.map(L => [L, L]), s.fan)}</div></div>
        <div class="row"><button class="btn ghost sm" data-act="tool" data-op="clear">清除第 ${sel} 組成績</button>${typeof window !== "undefined" && window.DEMO_TOOLS ? `<button class="btn gold sm" data-act="tool" data-op="demo">填入示範成績（全部組）</button>` : ""}</div>
        <p class="small muted">速度＝距離 ÷ 秒數，自動換算等第（10 以上 A、8–10 B、6–8 C、4–6 D、4 以下 E）。學生平板看得到自己組的成績，其他組只看到名次。</p></div>`;
    },
    async teacherClick(p, el, api) {
      const op = el.dataset.op, v = el.dataset.v;
      if (op === "sel") { sel = +v; api.render(true); return; }
      const g = sel; if (g == null) return;
      if (op === "demo") { const d = demoScores(api.gids()); await api.patchState(s => { const x = api.pg(s, p.id); x.scores = d; }); return; }
      let patch;
      if (op === "wind") patch = { wind: +v };
      else if (op === "body" || op === "fan") patch = { [op]: v };
      else if (op === "run") {
        const d = document.getElementById("ct-dist"), t = document.getElementById("ct-time");
        const dist = d && d.value !== "" ? +d.value : null, time = t && t.value !== "" ? +t.value : null;
        if ((dist != null && !(dist >= 0)) || (time != null && !(time > 0))) { api.toast("請輸入正確的距離和秒數"); return; }
        patch = { dist, time };
      } else if (op !== "clear") return;
      await api.patchState(s => { const x = api.pg(s, p.id); x.scores = x.scores || {}; if (op === "clear") delete x.scores[g]; else x.scores[g] = Object.assign({}, x.scores[g] || {}, patch); });
    },
    /* 學生不作答，所以「模擬全班作答」按鈕通常不會出現；示範模式請用控制台的「填入示範成績」。
       若被呼叫，就把這一組的範例成績直接寫進傳進來的課堂狀態（不產生學生作答列） */
    demo(p, o) {
      if (o && o.state && o.g) { const st = o.state; st.pages = st.pages || {}; const x = st.pages[p.id] = st.pages[p.id] || {}; x.scores = x.scores || {}; if (!x.scores[o.g]) x.scores[o.g] = demoScores([o.g])[o.g]; }
      return null;
    },
    /* 計分：老師登錄的四項等第加總／20。成績在課堂狀態裡、算在組上，但頁面沒有寫 scope: "g"，所以要寫 scoreBy */
    scoreBy: "g",
    score(p, { x, g }) {
      const s = (x.scores || {})[g]; if (!hasScore(s)) return null;
      const gr = grades(p, s), left = ITEMS.filter(([k]) => !gr[k]).length;
      return { got: total(p, s), max: ITEMS.length * PTS.A, note: left ? `還有 ${left} 項沒登錄` : "", partial: left > 0 };
    },
    summary(p, d) { return ""; },
    css: `
.ct { display: grid; gap: 12px; }
.ct-me { background: var(--white); border: 2px solid var(--green); border-radius: 16px; padding: 12px 14px; display: grid; gap: 10px; }
.ct-me-h { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.ct-me-h b { font-size: 1.2rem; }
.ct-rank { background: var(--gold-soft); border-radius: 999px; padding: 3px 10px; font-weight: 700; }
.ct-total { margin-left: auto; font: 700 2rem var(--mono); color: var(--green); }
.ct-total small { font-size: .9rem; color: var(--muted); }
.ct-me-g { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 8px; }
.ct-me-g > div { background: var(--card); border-radius: 12px; padding: 8px 10px; display: flex; flex-direction: column; align-items: flex-start; gap: 4px; }
.ct-g { display: inline-grid; place-items: center; min-width: 2em; height: 2em; border-radius: 10px; font: 700 1.1rem var(--mono); color: #fff; background: var(--muted); padding: 0 .3em; }
.ct-g.gA { background: var(--ok); } .ct-g.gB { background: var(--green-2); } .ct-g.gC { background: var(--gold); color: #3B2600; } .ct-g.gD { background: #D9875A; } .ct-g.gE { background: var(--red); }
.ct-g.none { background: var(--line); color: var(--muted); }
.ct-g + small { color: var(--muted); font-size: .8rem; }
.ct-others { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.ct-others > span { background: var(--card); border-radius: 999px; padding: 3px 10px; }
.ct-h { margin: 6px 0 0; font-size: 1rem; }
.ct-rub-wrap { overflow-x: auto; }
.ct-rub { border-collapse: separate; border-spacing: 4px; width: 100%; min-width: 560px; font-size: .85rem; }
.ct-rub th { text-align: left; vertical-align: bottom; }
.ct-rub tbody th { font: 700 1.1rem var(--mono); color: var(--green); vertical-align: middle; }
.ct-rub tbody th small { display: block; font: 400 .82rem var(--font); color: var(--muted); }
.ct-rub td { background: var(--white); border: 1px solid var(--line); border-radius: 8px; padding: 6px 8px; vertical-align: top; }
.ct-rub td.hit { background: var(--gold-soft); border: 2px solid var(--gold); font-weight: 700; }
.ct .bi .zh { font-size: max(.85em, 13px); }
.ct-pages { display: flex; flex-direction: column; min-height: 0; }
.ct-pages:not([data-pages="2"]) > .ct-board + .ct-board thead { display: none; }
.ct-board { width: 100%; table-layout: fixed; border-collapse: separate; border-spacing: 0 calc(.45 * var(--u)); font-size: calc(1.65 * var(--u)); }
.ct-board th { text-align: left; color: var(--muted); font-weight: 500; font-size: calc(1.1 * var(--u)); padding: 0 calc(.5 * var(--u)); }
.ct-board td { background: var(--white); padding: calc(.5 * var(--u)); vertical-align: middle; white-space: nowrap; }
.ct-board td.ct-pred { white-space: normal; }
.ct-board td:first-child { border-radius: calc(.8 * var(--u)) 0 0 calc(.8 * var(--u)); } .ct-board td:last-child { border-radius: 0 calc(.8 * var(--u)) calc(.8 * var(--u)) 0; }
.ct-board tr.top td { background: var(--gold-soft); }
.ct-board tr.wait td { background: var(--card); color: var(--muted); }
.ct-board .ct-g { font-size: calc(1.8 * var(--u)); border-radius: calc(.6 * var(--u)); }
.ct-board .ct-g + small { font-size: max(calc(1 * var(--u)), var(--f18, 0px)); margin-left: calc(.4 * var(--u)); }
.ct-rk { font-size: max(calc(2 * var(--u)), var(--f18, 0px)); text-align: center; width: calc(4 * var(--u)); font-family: var(--mono); }
.ct-gn { font-weight: 700; white-space: nowrap; }
.ct-tot { display: flex; align-items: center; gap: calc(.6 * var(--u)); }
.ct-tot span { font: 700 max(calc(2 * var(--u)), var(--f18, 0px)) var(--mono); color: var(--green); min-width: calc(2.6 * var(--u)); text-align: right; }
.ct-bar { flex: 1; height: calc(1.1 * var(--u)); background: var(--card); border-radius: 999px; overflow: hidden; }
.ct-bar b { display: block; height: 100%; background: var(--green-2); border-radius: 999px; transition: width .6s; }
.ct-board tr.top .ct-bar b { background: var(--gold); }
.ct-pred { font-size: max(calc(1.25 * var(--u)), var(--f18, 0px)); }
.ct-pred span { display: inline-block; white-space: nowrap; margin-right: .7em; }
.ct-pred em { display: inline-block; white-space: nowrap; font-style: normal; font-weight: 700; color: var(--red); }
@media (max-aspect-ratio: 3/2) {
  .ct-board.wide col:nth-child(2) { width: 11% !important; }
  .ct-board.wide col:nth-child(3) { width: 15% !important; }
  .ct-board.wide col:nth-child(4) { width: 18.5% !important; }
  .ct-board.wide col:nth-child(5), .ct-board.wide col:nth-child(6) { width: 7% !important; }
  .ct-board.wide col:nth-child(7) { width: 10% !important; }
  .ct-board.wide col:nth-child(8) { width: 26.5% !important; }
  body.screen .sc .ct-board .ct-g { min-width: 1.5em; padding: 0 .15em; }
  body.screen .sc .ct-board th, body.screen .sc .ct-board td { padding-inline: calc(.35 * var(--u)); }
}
.ct-ctl .ct-f { display: grid; grid-template-columns: 5.5em auto 1fr; gap: 8px; align-items: center; padding: 6px 0; border-top: 1px solid var(--line); }
.ct-ctl .ct-f .ct-g + small { display: none; }
.ct-ctl .ct-f .row { gap: 6px; flex-wrap: wrap; }
.ct-ctl .ct-tabs { gap: 6px; flex-wrap: wrap; margin-bottom: 6px; }
`
  });
})();
