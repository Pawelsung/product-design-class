/* 工具：能源分類快打 Energy Sort（第 1 節）
   每張卡分兩步：先點「初級／次級」，初級再點「再生／非再生」，最後落進簡報 p.15 的格子。
   答對就念出一句英文。主關卡全部做完算一局：一次就對的張數＝分數，取最佳成績（同分比時間）。
   學生資料（個人）：{ best: { score, total, ms }, tries, challenge: { score, total } }，有更好的成績才送出。 */
(function () {
  const G = toolLocal({}); // 每一頁的遊戲進度（只在這台平板）
  function newGame(p, challenge) {
    const cards = p.cards.filter(c => !!c.challenge === !!challenge);
    return { challenge: !!challenge, order: TT.shuffle(cards.map(c => c.id)), i: 0, step: "pn", clean: true, score: 0, placed: [], start: Date.now(), msg: null, done: false };
  }
  const card = (p, id) => p.cards.find(c => c.id === id);
  const cell = c => !c.primary ? "sec" : c.renewable ? "pr" : "pn";
  const fmtS = ms => (ms / 1000).toFixed(1) + " 秒";
  /* 活動說明：課程給 rulesHTML（網頁版四格圖＋規則）就用它；否則退回原簡報圖 */
  const rulesBox = (p, big) => p.rulesHTML
    ? `<div class="es-rules es-rules-html${big ? " big" : ""}">${p.rulesHTML}</div>`
    : `<img class="es-rules" src="${TT.slide(p.rulesSlide)}" alt="能源分類的活動說明與分類表">`;

  function board(p, g) {
    const chips = k => g.placed.filter(id => cell(card(p, id)) === k).map(id => { const c = card(p, id); return `<span class="es-chip">${c.icon} ${esc(c.en)}</span>`; }).join("");
    return `<div class="es-board">
      <div class="es-h"></div><div class="es-h">${TT.bi("Renewable", "再生")}</div><div class="es-h">${TT.bi("Non-renewable", "非再生")}</div>
      <div class="es-h side">${TT.bi("Primary", "初級")}</div><div class="es-cell">${chips("pr")}</div><div class="es-cell">${chips("pn")}</div>
      <div class="es-h side">${TT.bi("Secondary", "次級")}</div><div class="es-cell wide">${chips("sec")}</div>
    </div>`;
  }

  registerTool("energysort", {
    answerable: true,
    /* 計分：主關最佳成績／主關張數。張數從教材算，挑戰關只寫進備註 */
    score(p, { data }) {
      if (!data.best) return null;
      const extra = p.cards.filter(c => c.challenge).length;
      return { got: data.best.score, max: p.cards.length - extra, note: extra && data.challenge?.score != null ? `挑戰關 ${data.challenge.score}/${extra}` : "" };
    },
    student(p, api) {
      const mine = api.val(p) || {}, open = api.isOpen(p);
      let g = G[p.id];
      const best = mine.best ? `<div class="es-best">最佳成績 Best：<b>${mine.best.score} / ${mine.best.total}</b>（${fmtS(mine.best.ms)}）・玩了 ${mine.tries || 0} 次${mine.challenge ? `・挑戰關 ${mine.challenge.score} / ${mine.challenge.total}` : ""}</div>` : "";
      if (!g) return `${best}<div class="es-intro">${rulesBox(p)}<button class="btn primary block" data-act="tool" data-op="start" ${open ? "" : "disabled"}>開始 Start</button>${p.cards.some(c => c.challenge) && mine.best ? `<button class="btn block" data-act="tool" data-op="challenge" ${open ? "" : "disabled"}>挑戰關 Challenge（${p.cards.filter(c => c.challenge).length} 張）</button>` : ""}</div>${statusBoxSafe(api, p)}`;
      if (g.done) {
        return `<div class="es-done"><h2>${g.challenge ? "挑戰關完成！" : "完成！"} ${g.score} / ${g.order.length}</h2><p class="muted">${g.challenge ? "" : "用時 " + fmtS(g.ms) + "・"}一次就對的張數就是分數</p>${board(p, g)}${best}
          <div class="row"><button class="btn primary" data-act="tool" data-op="start" ${open ? "" : "disabled"}>再玩一次 Play again</button>${!g.challenge && p.cards.some(c => c.challenge) ? `<button class="btn" data-act="tool" data-op="challenge" ${open ? "" : "disabled"}>挑戰關 Challenge</button>` : ""}</div>${statusBoxSafe(api, p)}</div>`;
      }
      const c = card(p, g.order[g.i]);
      const q = g.step === "pn"
        ? `<p class="es-q">${TT.bi("Primary or secondary?", "初級還是次級？")}</p><div class="es-btns"><button class="btn" data-act="tool" data-op="ans" data-v="primary" ${open ? "" : "disabled"}>${TT.bi("Primary", "初級能源")}</button><button class="btn" data-act="tool" data-op="ans" data-v="secondary" ${open ? "" : "disabled"}>${TT.bi("Secondary", "次級能源")}</button></div>`
        : `<p class="es-q">${TT.bi("Renewable or non-renewable?", "再生還是非再生？")}</p><div class="es-btns"><button class="btn" data-act="tool" data-op="ans" data-v="renewable" ${open ? "" : "disabled"}>${TT.bi("Renewable", "再生能源")}</button><button class="btn" data-act="tool" data-op="ans" data-v="non" ${open ? "" : "disabled"}>${TT.bi("Non-renewable", "非再生能源")}</button></div>`;
      const msg = g.msg ? `<div class="banner ${g.msg.ok ? "ok" : "bad"} es-msg">${g.msg.ok ? `✓ ${esc(g.msg.en)}<br><span class="small">${esc(g.msg.zh)}</span>` : `再想想：${esc(g.msg.why)}`}</div>` : "";
      return `<div class="es-top"><span>${g.challenge ? "挑戰關" : "主關"} ${g.i + 1} / ${g.order.length}</span><span>一次就對 ${g.score}</span></div>
        <div class="es-card"><span class="ic">${c.icon}</span>${TT.bi(c.en, c.zh, "big")}</div>${q}${msg}${board(p, g)}`;
    },
    async studentClick(p, el, api) {
      const op = el.dataset.op;
      if (op === "start" || op === "challenge") { G[p.id] = newGame(p, op === "challenge"); api.render(true); return; }
      const g = G[p.id]; if (!g || g.done || op !== "ans") return;
      const c = card(p, g.order[g.i]), v = el.dataset.v;
      const right = g.step === "pn" ? (v === "primary") === c.primary : (v === "renewable") === !!c.renewable;
      if (!right) { g.clean = false; g.msg = { ok: false, why: c.why }; api.render(true); return; }
      if (g.step === "pn" && c.primary) { g.step = "rn"; g.msg = null; api.render(true); return; }
      // 這張完成
      const s = energySentence(c);
      TT.speak(s.en);
      if (g.clean) g.score++;
      g.placed.push(c.id); g.msg = { ok: true, en: s.en, zh: s.zh };
      g.i++; g.step = "pn"; g.clean = true;
      if (g.i >= g.order.length) {
        g.done = true; g.ms = Date.now() - g.start;
        const mine = Object.assign({}, api.val(p) || {});
        mine.tries = (mine.tries || 0) + (g.challenge ? 0 : 1);
        let better = false;
        if (g.challenge) { if (!mine.challenge || g.score > mine.challenge.score) { mine.challenge = { score: g.score, total: g.order.length }; better = true; } }
        else if (!mine.best || g.score > mine.best.score || (g.score === mine.best.score && g.ms < mine.best.ms)) { mine.best = { score: g.score, total: g.order.length, ms: g.ms }; better = true; }
        api.setVal(p, null, mine);
        if (better || !g.challenge) await api.save(p, null, true);
      }
      api.render(true);
    },
    screen(p, x, api) {
      const rows = api.people(p.id).filter(r => r.sent && r.sent.best);
      const total = (p.cards.filter(c => !c.challenge)).length;
      const board = TT.rankBoard(TT.groupAvg(rows, api.groupsMap(), r => r.sent.best.score), "/ " + total);
      return `<div class="es-sc">${rulesBox(p, true)}<div class="es-sc-side"><div class="sc-hint">各組平均最佳成績（一次就對的張數）・已完成 ${rows.length} / ${api.T.session.seats} 人</div>${board}</div></div>`;
    },
    dock(p, x) {
      if (x.open) return "";
      return `<button data-act="tool" data-op="go10">開始作答＋倒數 ${p.minutes || 10} 分鐘</button>`;
    },
    async teacherClick(p, el, api) {
      if (el.dataset.op === "go10") await api.patchState(s => { const x = api.pg(s, p.id); x.open = true; x.ended = false; x.openedAt = x.openedAt || Clock.now(); const sec = (p.minutes || 10) * 60; s.timer = { end: Clock.now() + sec * 1000, total: sec }; });
    },
    demo(p) { const total = p.cards.filter(c => !c.challenge).length, score = Math.max(4, total - Math.floor(Math.random() * 6)); return { best: { score, total, ms: 90000 + Math.floor(Math.random() * 120000) }, tries: 1 + Math.floor(Math.random() * 3) }; },
    summary(p, d) { return d.best ? `最佳 ${d.best.score}/${d.best.total}（${(d.best.ms / 1000).toFixed(1)} 秒）・玩了 ${d.tries || 0} 次${d.challenge ? `・挑戰關 ${d.challenge.score}/${d.challenge.total}` : ""}` : ""; },
    css: `
.es-intro, .es-done { display: grid; gap: 10px; }
.es-best { background: var(--gold-soft); border-radius: 12px; padding: 10px 12px; margin-bottom: 10px; }
.es-top { display: flex; justify-content: space-between; color: var(--muted); font-family: var(--mono); margin-bottom: 8px; }
.es-card { display: flex; align-items: center; gap: 14px; background: var(--white); border: 2px solid var(--green); border-radius: 16px; padding: 16px 18px; }
.es-card .ic { font-size: 2.6rem; }
.es-card .bi.big .en { font-size: 1.5rem; }
.es-q { margin: 14px 0 8px; font-size: 1.05rem; }
.es-btns { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.es-btns .btn { padding: 16px 10px; font-size: 1.05rem; background: var(--white); border: 2px solid var(--line); }
.es-msg { margin-top: 10px; }
.es-board { display: grid; grid-template-columns: auto 1fr 1fr; gap: 6px; margin-top: 14px; }
.es-h { text-align: center; padding: 4px; color: var(--muted); }
.es-h.side { display: flex; align-items: center; }
.es-cell { min-height: 56px; background: var(--card); border-radius: 10px; padding: 6px; display: flex; flex-wrap: wrap; gap: 4px; align-content: flex-start; }
.es-cell.wide { grid-column: span 2; }
.es-chip { background: var(--white); border-radius: 999px; padding: 2px 8px; font-size: .85rem; border: 1px solid var(--line); }
.es-sc { display: grid; grid-template-columns: 1fr 1fr; gap: calc(2 * var(--u)); flex: 1; min-height: 0; align-items: start; }
.es-rules { width: 100%; border-radius: calc(.6 * var(--u)); }
.es-sc-side { display: grid; gap: calc(1 * var(--u)); }
.es-rules-html { background: var(--white); border: 1px solid var(--line); border-radius: 12px; padding: 12px; font-size: .9rem; }
.es-rules-html.big { font-size: calc(1.5 * var(--u)); border-radius: calc(1.2 * var(--u)); padding: calc(1.6 * var(--u)); }
.es-rules-html .es-score { margin: .8em 0 0; display: flex; flex-wrap: wrap; gap: .4em .8em; color: var(--muted); }
.es-rules-html .es-score b { color: var(--green); }
`
  });
  function statusBoxSafe(api, p) { return api.statusBox ? api.statusBox(p) : ""; }
})();
