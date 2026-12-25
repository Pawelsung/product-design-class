/* 工具：能量接力 Energy Arcade（第 3 節）
   每題給一個初級能源，先選「轉換裝置」（3 選 1），再選「次級能源」（3 選 1），接成一條鏈，答對就念出一句英文。
   單人：一局 p.perRound 題、p.seconds 秒、p.lives 條命；答錯扣一條命（留在同一題）。接好的鏈數＝分數，取最佳成績（同分比時間）。
   對戰：老師在控制台選兩個座號 → 課堂狀態 x.duel = { a, b, start, n, id }。兩人的平板用 duel.id 當種子，題目、選項順序都一樣；
         對戰不扣命，答錯鎖 2 秒。每接好一條就存草稿 part "duel"：{ id, done, ok, ms }，投影顯示兩條進度條賽跑，先接完的人獲勝。
   學生資料（個人）：{ best: { score, ms }, tries, duel: { id, done, ok, ms, n } } */
(function () {
  const G = toolLocal({});        // 單人遊戲（每頁一份，只在這台平板）
  const D = toolLocal({});        // 對戰遊戲（key = duel.id）
  let tick = null, stick = null;
  const PICK = { a: null, b: null };  // 老師控制台下拉選單目前選的座號

  const fmtS = ms => (ms / 1000).toFixed(1) + " 秒";
  function sentence(it) {
    const s = it.src.en.toLowerCase(), o = it.out.en.toLowerCase();
    if (/^fermentation$/i.test(it.conv.en)) return { en: `Fermentation turns ${s} into ${o}.`, zh: `${it.src.zh}經過${it.conv.zh}，變成${it.out.zh}。` };
    return { en: `${/^[aeiou]/i.test(it.conv.en) ? "An" : "A"} ${it.conv.en.toLowerCase()} converts ${s} into ${o}.`, zh: `${it.conv.zh}把${it.src.zh}轉換成${it.out.zh}。` };
  }
  const uniq = arr => arr.filter((x, i) => arr.findIndex(y => y.en === x.en) === i);
  // 正確答案＋從其他題的答案（去重）抽 2 個
  function options(p, it, kind, sh1, sh2) {
    const others = uniq(p.items.map(x => x[kind])).filter(x => x.en !== it[kind].en);
    return sh2([it[kind]].concat(sh1(others).slice(0, 2)));
  }
  function setQ(p, g) {
    const it = p.items[g.order[g.i]];
    const sh = k => g.duel ? (a => seededShuffle(a, g.duel.id + ":" + g.i + ":" + k)) : TT.shuffle;
    g.stage = "conv"; g.chosen = null; g.clean = true;
    g.convOpts = options(p, it, "conv", sh("c1"), sh("c2"));
    g.outOpts = options(p, it, "out", sh("o1"), sh("o2"));
  }
  function newGame(p, duel, saved) {
    const idx = p.items.map((_, i) => i);
    const n = duel ? Math.min(duel.n || idx.length, idx.length) : Math.min(p.perRound || idx.length, idx.length);
    const order = (duel ? seededShuffle(idx, duel.id) : TT.shuffle(idx)).slice(0, n);
    const g = { duel: duel ? { id: duel.id, start: duel.start, n } : null, order, i: 0, lives: p.lives || 3, score: 0, ok: 0, trail: [], msg: null, done: false, locked: false, start: Date.now(), deadline: Date.now() + (p.seconds || 60) * 1000 };
    if (duel && saved && saved.id === duel.id) {   // 重新整理後接著做
      g.i = g.score = Math.min(saved.done || 0, n); g.ok = saved.ok || 0; g.trail = order.slice(0, g.i).map(k => p.items[k]);
      if (g.i >= n) { g.done = true; g.ms = saved.ms; }
    }
    if (!g.done) setQ(p, g);
    return g;
  }
  const inDuel = (duel, seat) => !!(duel && duel.id && (+duel.a === seat || +duel.b === seat));

  /* ---------- 學生畫面 ---------- */
  const chainHTML = it => `<span class="arc-mini">${it.src.icon} ${esc(it.src.en)} → ${esc(it.conv.en)} → ${esc(it.out.en)}</span>`;
  function playView(p, api, g) {
    const it = p.items[g.order[g.i]], open = api.isOpen(p), dis = !open || g.locked ? "disabled" : "";
    const top = g.duel
      ? `<span>第 ${g.i + 1} / ${g.order.length} 題</span><span id="arc-time" class="arc-time">⏱</span><span>一次就對 ${g.ok}</span>`
      : `<span class="arc-lives" role="img" aria-label="剩 ${g.lives} 條命">${"❤️".repeat(g.lives)}${"🤍".repeat(Math.max(0, (p.lives || 3) - g.lives))}</span><span id="arc-time" class="arc-time">⏱</span><span>${g.score} / ${g.order.length}</span>`;
    const bar = g.duel ? "" : `<div class="arc-tbar"><i id="arc-tbar"></i></div>`;
    const node = (o, cls) => o ? `<div class="arc-node ${cls || ""}">${TT.bi(o.en, o.zh)}</div>` : `<div class="arc-node empty ${cls || ""}">?</div>`;
    const chain = `<div class="arc-chain"><div class="arc-node src"><span class="ic">${it.src.icon}</span>${TT.bi(it.src.en, it.src.zh)}</div><span class="arr">→</span>${node(g.chosen, g.stage === "conv" ? "now" : "")}<span class="arr">→</span>${node(null, g.stage === "out" ? "now" : "")}</div>`;
    const opts = g.stage === "conv" ? g.convOpts : g.outOpts;
    const q = `<p class="arc-q">${g.stage === "conv" ? TT.bi("Which one converts it?", "① 用什麼裝置轉換？") : TT.bi("What energy comes out?", "② 變成什麼次級能源？")}</p>
      <div class="arc-opts">${opts.map((o, k) => `<button class="btn arc-opt" data-act="tool" data-op="ans" data-k="${k}" ${dis}>${TT.bi(o.en, o.zh)}</button>`).join("")}</div>`;
    const m = g.msg;
    const msg = !m ? "" : m.ok ? `<div class="banner ok arc-msg"><div class="row">${TT.speakBtn(m.en, "")}<span>✓ ${esc(m.en)}<br><span class="small">${esc(m.zh)}</span></span></div></div>` : `<div class="banner bad arc-msg">${esc(m.text)}</div>`;
    return `<div class="arc-top">${top}</div>${bar}${chain}${q}${msg}${g.trail.length ? `<div class="arc-trail">${g.trail.map(chainHTML).join("")}</div>` : ""}`;
  }
  function bestLine(p, mine) {
    return mine.best ? `<div class="arc-best">最佳成績 Best：<b>${mine.best.score} / ${Math.min(p.perRound || p.items.length, p.items.length)}</b>（${fmtS(mine.best.ms)}）・玩了 ${mine.tries || 0} 次</div>` : "";
  }
  function duelView(p, api, duel) {
    const seat = api.S.seat, opp = +duel.a === seat ? duel.b : duel.a, g = D[duel.id];
    const head = `<div class="arc-duelhead">⚔️ ${TT.bi("Duel", "對戰")}<b>${seat} 號 vs ${opp} 號</b></div>`;
    if (!g) return `${head}<div class="arc-ready"><div class="arc-count" id="arc-count">3</div>${TT.bi("Get ready!", "準備好，倒數完就開始")}</div>`;
    if (g.done) return `${head}<div class="arc-done"><h2>🏁 Finished! 完成 ${g.score} / ${g.order.length}</h2><p>用時 <b>${fmtS(g.ms || 0)}</b>・一次就對 ${g.ok} 題</p><p class="muted">${TT.bi("Look at the screen!", "看投影，誰先完成？")}</p><div class="arc-trail">${g.trail.map(chainHTML).join("")}</div></div>`;
    return head + playView(p, api, g);
  }

  async function saveDuel(p, api, g) {
    api.setVal(p, "duel", { id: g.duel.id, done: g.score, ok: g.ok, ms: g.done ? g.ms : null, n: g.order.length });
    await api.save(p, "duel", false);
  }
  async function finish(p, api, g) {
    if (g.finishing) return; g.finishing = true;
    clearInterval(tick); tick = null;
    g.done = true; g.locked = false;
    if (g.duel) { g.ms = Clock.now() - g.duel.start; api.render(true); await saveDuel(p, api, g); return; }
    g.ms = Math.min(Date.now() - g.start, (p.seconds || 60) * 1000);
    api.render(true);
    const mine = Object.assign({}, api.val(p) || {});
    mine.tries = (mine.tries || 0) + 1;
    if (!mine.best || g.score > mine.best.score || (g.score === mine.best.score && g.ms < mine.best.ms)) mine.best = { score: g.score, ms: g.ms };
    const dv = api.val(p, "duel"); if (dv && dv.id) mine.duel = dv; // 別把對戰紀錄蓋掉
    api.setVal(p, null, mine);
    await api.save(p, null, true);
  }

  registerTool("arcade", {
    answerable: true,
    student(p, api) {
      const duel = api.ps(p).duel, seat = api.S.seat, open = api.isOpen(p), mine = api.val(p) || {};
      if (inDuel(duel, seat)) { delete G[p.id]; return duelView(p, api, duel); }
      if (duel && duel.id) { delete G[p.id]; return `<div class="arc-watch"><div class="ic">👀</div><h2>${TT.bi("Watching the duel", "觀戰中")}</h2><p><b>${esc(String(duel.a))} 號 vs ${esc(String(duel.b))} 號</b></p><p class="muted">看投影的進度賽跑，幫他們加油！</p></div>${bestLine(p, mine)}`; }
      const g = G[p.id];
      if (!g) {
        const ex = p.items[0], s = sentence(ex);
        return `${bestLine(p, mine)}<div class="arc-intro">
          <p class="arc-rule">${TT.bi("Primary energy → Converter → Secondary energy", "初級能源 → 轉換裝置 → 次級能源")}</p>
          <div class="arc-chain demo"><div class="arc-node src"><span class="ic">${ex.src.icon}</span>${TT.bi(ex.src.en, ex.src.zh)}</div><span class="arr">→</span><div class="arc-node">${TT.bi(ex.conv.en, ex.conv.zh)}</div><span class="arr">→</span><div class="arc-node">${TT.bi(ex.out.en, ex.out.zh)}</div></div>
          <div class="row">${TT.speakBtn(s.en, "")}<span>${TT.bi(s.en, s.zh)}</span></div>
          <p class="muted small">${p.seconds || 60} 秒・${p.lives || 3} 條命・每局 ${Math.min(p.perRound || p.items.length, p.items.length)} 題。答錯扣一條命。</p>
          <button class="btn primary block" data-act="tool" data-op="start" ${open ? "" : "disabled"}>開始 Start</button></div>${api.statusBox(p)}`;
      }
      if (g.done) {
        const why = g.score >= g.order.length ? "All done! 全部接完" : g.lives <= 0 ? "Game over 命用完了" : "Time's up! 時間到";
        return `<div class="arc-done"><h2>${why}　${g.score} / ${g.order.length}</h2><p class="muted">用時 ${fmtS(g.ms)}・一次就對 ${g.ok} 題</p>${bestLine(p, mine)}
          <div class="arc-trail">${g.trail.map(chainHTML).join("")}</div>
          <button class="btn primary block" data-act="tool" data-op="start" ${open ? "" : "disabled"}>再玩一次 Play again</button>${api.statusBox(p)}</div>`;
      }
      return playView(p, api, g);
    },
    async studentClick(p, el, api) {
      const op = el.dataset.op, duel = api.ps(p).duel, dueling = inDuel(duel, api.S.seat);
      if (op === "start") { if (dueling || (duel && duel.id)) return; G[p.id] = newGame(p, null); api.render(true); return; }
      if (op !== "ans") return;
      const g = dueling ? D[duel.id] : G[p.id];
      if (!g || g.done || g.locked) return;
      if (!g.duel && Date.now() > g.deadline) { await finish(p, api, g); return; }
      const it = p.items[g.order[g.i]], o = (g.stage === "conv" ? g.convOpts : g.outOpts)[+el.dataset.k];
      if (!o) return;
      if (o.en !== it[g.stage].en) {
        g.clean = false;
        if (g.duel) {
          g.locked = true; g.msg = { ok: false, text: `${o.en} 不對！等 2 秒再選 Wait 2 seconds` };
          setTimeout(() => { g.locked = false; if (g.msg && !g.msg.ok) g.msg = null; api.render(true); }, 2000);
        } else {
          g.lives--; g.msg = { ok: false, text: `${o.en} 不對，再想想！Try again（-1 ❤️）` };
          if (g.lives <= 0) { await finish(p, api, g); return; }
        }
        api.render(true); return;
      }
      if (g.stage === "conv") { g.chosen = o; g.stage = "out"; g.msg = null; api.render(true); return; }
      // 這條鏈接好了
      const s = sentence(it); TT.speak(s.en);
      g.score++; if (g.clean) g.ok++;
      g.trail.push(it); g.msg = { ok: true, en: s.en, zh: s.zh }; g.i++;
      if (g.i >= g.order.length) { await finish(p, api, g); return; }
      setQ(p, g);
      api.render(true);
      if (g.duel) await saveDuel(p, api, g);
    },
    studentMount(p, api) {
      clearInterval(tick); tick = null;
      const duel = api.ps(p).duel;
      if (inDuel(duel, api.S.seat)) {
        if (!D[duel.id]) {
          const wait = () => {
            const left = duel.start - Clock.now();
            if (left <= 0) { clearInterval(tick); tick = null; D[duel.id] = newGame(p, duel, api.val(p, "duel")); api.render(true); return; }
            const el = document.getElementById("arc-count"); if (el) el.textContent = Math.ceil(left / 1000);
          };
          wait(); if (!D[duel.id]) tick = setInterval(wait, 200);
          return;
        }
        const g = D[duel.id]; if (g.done) return;
        const upd = () => { const el = document.getElementById("arc-time"); if (!el) { clearInterval(tick); tick = null; return; } el.textContent = "⏱ " + fmtS(Math.max(0, Clock.now() - g.duel.start)); };
        upd(); tick = setInterval(upd, 200);
        return;
      }
      const g = G[p.id]; if (!g || g.done) return;
      const total = (p.seconds || 60) * 1000;
      const upd = () => {
        const el = document.getElementById("arc-time"); if (!el) { clearInterval(tick); tick = null; return; }
        const left = g.deadline - Date.now();
        el.textContent = "⏱ " + Math.max(0, Math.ceil(left / 1000)) + " s";
        el.classList.toggle("low", left <= 10000);
        const b = document.getElementById("arc-tbar"); if (b) b.style.width = Math.max(0, left / total * 100) + "%";
        if (left <= 0) finish(p, api, g);
      };
      upd(); if (!g.done) tick = setInterval(upd, 250);
    },

    /* ---------- 投影 ---------- */
    screen(p, x, api) {
      const d = x.duel, gm = api.groupsMap(), n = Math.min(p.perRound || p.items.length, p.items.length);
      if (d && d.id) {
        const rows = api.people(p.id);
        const lane = seat => {
          const r = rows.find(r => r.owner === "p" + seat), dd = r && r.data && r.data.duel && r.data.duel.id === d.id ? r.data.duel : null;
          return { seat: +seat, g: gm[seat], done: dd ? dd.done || 0 : 0, ok: dd ? dd.ok || 0 : 0, ms: dd && dd.done >= d.n && typeof dd.ms === "number" ? dd.ms : null };
        };
        const L = [lane(d.a), lane(d.b)], win = L.filter(l => l.ms !== null).sort((a, b) => a.ms - b.ms)[0];
        if (Clock.now() < d.start) return `<div class="arc-sc-duel"><div class="arc-sc-vs"><b>${d.a} 號</b><span>VS</span><b>${d.b} 號</b></div><div class="arc-sc-count" id="arc-sc-count">3</div></div>`;
        return `<div class="arc-sc-duel">
          ${win ? `<div class="arc-sc-win">🏆 ${win.seat} 號獲勝！Winner!<span>第 ${win.g} 組・${fmtS(win.ms)}</span></div>` : `<div class="sc-hint">⚔️ 對戰中 Duel：先接完 ${d.n} 題的人獲勝（答錯要等 2 秒）</div>`}
          ${L.map((l, k) => `<div class="arc-lane ${win && win.seat === l.seat ? "win" : ""} c${k}"><div class="arc-who"><b>${l.seat} 號</b><span>第 ${l.g || "?"} 組</span></div>
            <div class="arc-track">${Array.from({ length: d.n }, (_, i) => `<i class="${i < l.done ? "on" : ""}"></i>`).join("")}<span class="arc-car" style="left:calc(${l.done / d.n * 100}% - ${(l.done / d.n * 3.2).toFixed(2)} * var(--u))">${k ? "🚙" : "🏎️"}</span></div>
            <div class="arc-num">${l.done}/${d.n}<span>一次就對 ${l.ok}${l.ms !== null ? "・" + fmtS(l.ms) : ""}</span></div></div>`).join("")}
        </div>`;
      }
      const rows = api.people(p.id).filter(r => r.sent && r.sent.best);
      const top = rows.slice().sort((a, b) => b.sent.best.score - a.sent.best.score || a.sent.best.ms - b.sent.best.ms).slice(0, 5);
      const ex = p.items.slice(0, 3);
      return `<div class="arc-sc">
        <div class="arc-sc-left"><div class="arc-sc-rule">${TT.bi("Primary energy → Converter → Secondary energy", "初級能源 → 轉換裝置 → 次級能源")}</div>
          ${ex.map(it => `<div class="arc-sc-chain"><span>${it.src.icon} ${TT.bi(it.src.en, it.src.zh)}</span><i>→</i><span>${TT.bi(it.conv.en, it.conv.zh)}</span><i>→</i><span>${TT.bi(it.out.en, it.out.zh)}</span></div>`).join("")}</div>
        <div class="arc-sc-right"><div class="sc-hint">各組平均最佳成績・已玩 ${rows.length} / ${api.T.session.seats} 人</div>${TT.rankBoard(TT.groupAvg(rows, gm, r => r.sent.best.score), "/ " + n)}</div>
        ${top.length ? `<div class="arc-sc-top"><b>個人最佳 Top 5</b>${top.map((r, i) => `<span>${i + 1}. ${esc(r.owner.slice(1))} 號　${r.sent.best.score}/${n}　${fmtS(r.sent.best.ms)}</span>`).join("")}</div>` : ""}
      </div>`;
    },
    screenMount(p, x) {
      clearInterval(stick); stick = null;
      const d = x.duel; if (!d || !d.id || Clock.now() >= d.start) return;
      const upd = () => { const el = document.getElementById("arc-sc-count"); if (!el) { clearInterval(stick); stick = null; return; } const left = d.start - Clock.now(); el.textContent = left > 0 ? Math.ceil(left / 1000) : "GO!"; };
      upd(); stick = setInterval(upd, 200);
    },

    /* ---------- 老師控制台 ---------- */
    controls(p, x, api) {
      const seats = api.seats(), gm = api.groupsMap(), d = x.duel;
      if (d && d.id) return `<div class="t-sec"><h3>對戰 Duel 進行中</h3><p><b>${d.a} 號</b>（第 ${gm[d.a] || "?"} 組） vs <b>${d.b} 號</b>（第 ${gm[d.b] || "?"} 組）・${d.n} 題</p><button class="btn stop" data-act="tool" data-op="duelEnd">結束對戰</button></div>`;
      if (!seats.includes(PICK.a)) PICK.a = seats[0];
      if (!seats.includes(PICK.b) || PICK.b === PICK.a) PICK.b = seats.find(s => s !== PICK.a && gm[s] !== gm[PICK.a]) || seats.find(s => s !== PICK.a);
      const sel = (id, v) => `<select id="${id}" class="arc-sel" aria-label="選座號">${seats.map(s => `<option value="${s}" ${s === v ? "selected" : ""}>${s} 號（第 ${gm[s] || "?"} 組）</option>`).join("")}</select>`;
      return `<div class="t-sec"><h3>對戰 Duel</h3><div class="row">${sel("arc-da", PICK.a)}<b>vs</b>${sel("arc-db", PICK.b)}<button class="btn go" data-act="tool" data-op="duelStart">開始對戰</button></div>
        <p class="small muted">按下後 3 秒開始：兩位同學的平板自動進入對戰（同一組題目），其他人看到「觀戰中」，投影顯示兩條進度條賽跑。也會自動開始作答。</p></div>`;
    },
    async teacherClick(p, el, api) {
      const op = el.dataset.op;
      if (op === "duelStart") {
        const a = +((document.getElementById("arc-da") || {}).value || PICK.a), b = +((document.getElementById("arc-db") || {}).value || PICK.b);
        if (!a || !b || a === b) { api.toast("請選兩個不同的座號"); return; }
        PICK.a = a; PICK.b = b;
        await api.patchState(s => { const x = api.pg(s, p.id); x.open = true; x.ended = false; x.openedAt = x.openedAt || Clock.now(); x.duel = { a, b, start: Clock.now() + 3000, n: Math.min(p.perRound || p.items.length, p.items.length), id: Math.random().toString(36).slice(2, 10) }; });
      }
      if (op === "duelEnd") await api.patchState(s => { delete api.pg(s, p.id).duel; });
    },
    demo(p, { seat }) {
      const n = Math.min(p.perRound || p.items.length, p.items.length), score = Math.max(2, n - Math.floor(Math.random() * 5));
      return { best: { score, ms: score >= n ? 25000 + Math.floor(Math.random() * 35000) : 60000 }, tries: 1 + Math.floor(Math.random() * 4) };
    },
    /* 計分：單人最佳成績／一局的題數。只打過對戰、沒有單人成績的不計分 */
    score(p, { data }) { return data.best ? { got: data.best.score, max: Math.min(p.perRound || p.items.length, p.items.length) } : null; },
    summary(p, d) {
      const n = Math.min(p.perRound || p.items.length, p.items.length);
      return [d.best ? `最佳 ${d.best.score}/${n}（${(d.best.ms / 1000).toFixed(1)} 秒）・玩了 ${d.tries || 0} 次` : "", d.duel ? `對戰 ${d.duel.done}/${d.duel.n || n}${typeof d.duel.ms === "number" ? `（${(d.duel.ms / 1000).toFixed(1)} 秒）` : ""}` : ""].filter(Boolean).join("・");
    },
    css: `
.arc-best { background: var(--gold-soft); border-radius: 12px; padding: 10px 12px; margin-bottom: 10px; }
.arc-intro, .arc-done { display: grid; gap: 10px; }
.arc-rule { margin: 0; font-size: 1.05rem; }
.arc-top { display: flex; justify-content: space-between; align-items: center; font-family: var(--mono); color: var(--muted); margin-bottom: 6px; }
.arc-lives { letter-spacing: 2px; }
.arc-time { font-weight: 700; color: var(--ink); }
.arc-time.low { color: var(--red); }
.arc-tbar { height: 6px; background: var(--card); border-radius: 999px; overflow: hidden; margin-bottom: 10px; }
.arc-tbar i { display: block; height: 100%; width: 100%; background: var(--gold); transition: width .25s linear; }
.arc-chain { display: grid; grid-template-columns: 1fr auto 1fr auto 1fr; gap: 6px; align-items: stretch; }
.arc-chain .arr { align-self: center; font-size: 1.4rem; color: var(--muted); }
.arc-node { background: var(--white); border: 2px solid var(--line); border-radius: 14px; padding: 10px 8px; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; min-height: 84px; }
.arc-node.src { border-color: var(--green); }
.arc-node .ic { font-size: 2.2rem; line-height: 1.1; }
.arc-node.empty { border-style: dashed; color: var(--muted); font-size: 1.6rem; font-weight: 700; background: var(--card); }
.arc-node.now { border-color: var(--gold); background: var(--gold-soft); animation: arc-pulse 1.2s ease-in-out infinite; }
@keyframes arc-pulse { 50% { box-shadow: 0 0 0 4px rgba(227,181,68,.35); } }
.arc-q { margin: 14px 0 8px; font-size: 1.05rem; }
.arc-opts { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.arc-opt { background: var(--white); border: 2px solid var(--line); padding: 14px 6px; min-height: 64px; }
.arc-msg { margin-top: 10px; }
.arc-trail { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 12px; }
.arc-mini { background: var(--ok-soft); color: var(--ok-ink); border-radius: 999px; padding: 2px 10px; font-size: .82rem; }
.arc-duelhead { display: flex; gap: 12px; align-items: center; background: var(--blue-soft); border-radius: 12px; padding: 8px 12px; margin-bottom: 10px; font-size: 1.05rem; }
.arc-ready, .arc-watch { text-align: center; display: grid; gap: 8px; justify-items: center; padding: 20px 0; }
.arc-count { font-size: 5rem; font-weight: 800; font-family: var(--mono); color: var(--green); line-height: 1; }
.arc-watch .ic { font-size: 3rem; }
.arc-sel { padding: 8px; border-radius: 10px; border: 1px solid var(--line); background: var(--white); }
@media (max-width: 520px) { .arc-opts { grid-template-columns: 1fr; } .arc-chain { grid-template-columns: 1fr; } .arc-chain .arr { transform: rotate(90deg); justify-self: center; } }
/* 投影 */
.arc-sc { display: grid; grid-template-columns: 1.1fr 1fr; gap: calc(2 * var(--u)); flex: 1; min-height: 0; align-items: start; align-content: start; }
.arc-sc-left, .arc-sc-right { display: grid; gap: calc(1 * var(--u)); }
.arc-sc-rule { font-size: calc(1.8 * var(--u)); background: var(--gold-soft); border-radius: calc(.8 * var(--u)); padding: calc(.8 * var(--u)) calc(1.2 * var(--u)); }
.arc-sc-chain { display: grid; grid-template-columns: 1fr auto 1fr auto 1fr; gap: calc(.6 * var(--u)); align-items: center; font-size: calc(1.5 * var(--u)); }
.arc-sc-chain > span { display: flex; align-items: center; gap: calc(.5 * var(--u)); background: var(--white); border: 1px solid var(--line); border-radius: calc(.6 * var(--u)); padding: calc(.4 * var(--u)) calc(.8 * var(--u)); }
.arc-sc-chain i { font-style: normal; color: var(--muted); }
.arc-sc-top { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 0 calc(2 * var(--u)); font-size: max(calc(1.4 * var(--u)), var(--f18, 0px)); font-family: var(--mono); background: var(--card); border-radius: calc(.6 * var(--u)); padding: calc(.8 * var(--u)) calc(1.2 * var(--u)); }
@media (max-aspect-ratio: 3/2) {
  .arc-sc { grid-template-columns: 1.45fr 1fr; gap: calc(.8 * var(--u)) calc(1.6 * var(--u)); }
  .arc-sc-left, .arc-sc-right { gap: calc(.6 * var(--u)); }
  .arc-sc-rule { padding: calc(.3 * var(--u)) calc(.8 * var(--u)); line-height: 1.2; }
  .arc-sc-chain { gap: calc(.3 * var(--u)); line-height: 1.2; }
  .arc-sc-chain > span { gap: calc(.3 * var(--u)); padding: calc(.2 * var(--u)) calc(.4 * var(--u)); }
  .arc-sc-top { padding-block: calc(.4 * var(--u)); line-height: 1.25; }
}
.arc-sc-duel { flex: 1; display: flex; flex-direction: column; justify-content: center; gap: calc(2.4 * var(--u)); }
.arc-sc-vs { display: flex; justify-content: center; gap: calc(4 * var(--u)); align-items: center; font-size: calc(4 * var(--u)); }
.arc-sc-vs span { color: var(--red); font-weight: 800; }
.arc-sc-count { text-align: center; font-size: calc(12 * var(--u)); font-weight: 800; font-family: var(--mono); color: var(--green); line-height: 1; }
.arc-sc-win { text-align: center; font-size: calc(4 * var(--u)); font-weight: 800; color: #6B4A00; background: var(--gold-soft); border: 3px solid var(--gold); border-radius: calc(1 * var(--u)); padding: calc(1 * var(--u)); display: flex; flex-direction: column; }
.arc-sc-win span { font-size: max(calc(1.6 * var(--u)), var(--f18, 0px)); font-weight: 500; color: var(--muted); }
.arc-lane { display: grid; grid-template-columns: calc(10 * var(--u)) 1fr calc(14 * var(--u)); gap: calc(1.4 * var(--u)); align-items: center; background: var(--white); border: 2px solid var(--line); border-radius: calc(1 * var(--u)); padding: calc(1.4 * var(--u)); }
.arc-lane.win { border-color: var(--gold); background: var(--gold-soft); }
.arc-who { display: flex; flex-direction: column; }
.arc-who b { font-size: calc(3 * var(--u)); }
.arc-who span, .arc-num span { color: var(--muted); font-size: max(calc(1.3 * var(--u)), var(--f18, 0px)); font-weight: 400; }
.arc-track { position: relative; display: flex; gap: calc(.4 * var(--u)); height: calc(3.6 * var(--u)); align-items: center; }
.arc-track i { flex: 1; height: calc(2 * var(--u)); background: var(--card); border-radius: calc(.4 * var(--u)); transition: background .3s; }
.arc-lane.c0 .arc-track i.on { background: var(--green-2); }
.arc-lane.c1 .arc-track i.on { background: var(--blue); }
.arc-car { position: absolute; top: calc(-1.4 * var(--u)); font-size: calc(3 * var(--u)); transition: left .5s ease-out; }
.arc-num { font-family: var(--mono); font-size: calc(3 * var(--u)); font-weight: 800; display: flex; flex-direction: column; }
`
  });
  // 控制台的下拉選單：記住老師選的座號（控制台重畫時不會跳回去）
  if (typeof document !== "undefined") document.addEventListener("change", e => {
    if (e.target.id === "arc-da") PICK.a = +e.target.value;
    if (e.target.id === "arc-db") PICK.b = +e.target.value;
  });
})();
