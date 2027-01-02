/* 工具：電費猜猜看 Which Costs More?（第 2 節）
   學生：① 猜：兩個電器比一比，先猜哪個電費高，再用電池充電動畫揭曉（1 顆電池＝1 度＝1000 W × 1 小時，每度 p.rate 元）。
         ② 算我家：輸入作業查到的自家電器名稱、瓦數、每天幾小時，即時算出每天、每月（30 天）的度數和電費。
   投影：先只顯示每題有幾人猜過；老師按「公布」後揭曉答案、猜對率，和全班「最耗電的家電」排行（依每月電費）。
   學生資料（個人）：{ guesses: [ { i, pick: "a"|"b", ok } ], mine: { name, w, h, kwh, cost } }
     mine.kwh、mine.cost 是「每天」的度數和電費；每月 = ×30。 */
(function () {
  const DAYS = 30, MAXBAT = 10;
  const G = toolLocal({}); // 這台平板的畫面進度：{ tab: "guess"|"mine", i }
  const num = v => Math.round(v * 100) / 100;
  const fmt = v => String(num(v));
  const kwhOf = (w, h) => w * h / 1000;
  const article = en => (/^[aeiou]/i.test(en) ? "An " : "A ") + en.toLowerCase();
  const say = (it, rate) => { const k = kwhOf(it.w, it.h); return `${article(it.en)} uses ${fmt(k)} kWh. It costs ${fmt(k * rate)} dollars.`; };
  const gs = p => G[p.id] || (G[p.id] = { tab: "guess", i: null });
  const rateOf = p => p.rate || (typeof BILL_RATE !== "undefined" ? BILL_RATE : 2);

  /* 電池：1 顆 = 1 度。超過 MAXBAT 顆就畫 1 顆＋倍數 */
  function batteries(kwh, delay) {
    const d0 = delay || 0;
    if (kwh > MAXBAT) return `<div class="eb-bats"><span class="eb-bat"><span class="fill" style="--w:100%;animation-delay:${d0}s"></span></span><b class="eb-x">× ${fmt(kwh)}</b></div>`;
    const n = Math.max(1, Math.ceil(kwh - 1e-9));
    return `<div class="eb-bats">${Array.from({ length: n }, (_, i) => { const f = Math.min(1, Math.max(0, kwh - i)); return `<span class="eb-bat"><span class="fill" style="--w:${Math.round(f * 100)}%;animation-delay:${(d0 + i * .3).toFixed(2)}s"></span></span>`; }).join("")}</div>`;
  }
  function calcBox(it, rate, delay) {
    const k = kwhOf(it.w, it.h);
    return `<div class="eb-calc">${batteries(k, delay)}
      <div class="eb-eq mono">${fmt(it.w)} W × ${fmt(it.h)} h ÷ 1000 = <b>${fmt(k)} 度 kWh</b></div>
      <div class="eb-eq mono">${fmt(k)} 度 × ${fmt(rate)} 元 = <b class="eb-cost">${fmt(k * rate)} 元</b></div></div>`;
  }
  function appCard(it, side, pick, reveal, rate, open) {
    const inner = `<span class="ic">${it.icon}</span>${TT.bi(it.en, it.zh)}<span class="eb-spec mono">${fmt(it.w)} W × ${fmt(it.h)} h</span>`;
    if (!reveal) return `<button class="eb-app" data-act="tool" data-op="pick" data-v="${side}" ${open ? "" : "disabled"}>${inner}</button>`;
    return `<div class="eb-app shown ${pick === side ? "mine" : ""}">${inner}${calcBox(it, rate, side === "b" ? .2 : 0)}
      <div class="eb-say">${TT.speakBtn(say(it, rate), "")}<span>${esc(say(it, rate))}</span></div>${pick === side ? `<span class="eb-tag">你選的 Your pick</span>` : ""}</div>`;
  }
  function mineValid(m) { return m && m.w > 0 && m.h > 0 && m.h <= 24 && m.w <= 20000; }
  function mineResult(m, rate) {
    if (!mineValid(m)) return `<p class="muted small">填好瓦數和時數，就會算出來。Fill in W and hours.</p>${m && m.h > 24 ? `<div class="banner bad">一天最多 24 小時喔！</div>` : ""}${m && m.w > 20000 ? `<div class="banner bad">瓦數太大了，再檢查一下標籤。</div>` : ""}`;
    const k = kwhOf(m.w, m.h), name = m.name || "我的電器";
    return `<div class="eb-mine-res">
      <div class="eb-res-h">每天 Per day</div>${calcBox(m, rate, 0)}
      <div class="eb-month"><span>每月（${DAYS} 天）Per month</span><b class="mono">${fmt(k * DAYS)} 度・${fmt(k * DAYS * rate)} 元</b></div>
      <p class="small muted">${esc(name)}：一天用 ${fmt(k)} 度，一個月要付 ${fmt(k * DAYS * rate)} 元。</p></div>`;
  }
  function readMine(rate) {
    const g = id => (document.getElementById(id) || {}).value || "";
    const w = parseFloat(g("eb-w")), h = parseFloat(g("eb-h"));
    const m = { name: g("eb-name").trim().slice(0, 30), w: isFinite(w) ? w : 0, h: isFinite(h) ? h : 0 };
    // 電費用沒四捨五入的度數算，和畫面上的算式同一個數字
    const k = mineValid(m) ? kwhOf(m.w, m.h) : 0; m.kwh = num(k); m.cost = num(k * rate);
    return m;
  }

  registerTool("elecbill", {
    answerable: true,
    publish: true,
    student(p, api) {
      const pairs = p.pairs || [], rate = rateOf(p), mine = api.val(p) || {}, guesses = mine.guesses || [], open = api.isOpen(p), g = gs(p);
      const tabs = `<div class="eb-tabs" role="group" aria-label="猜猜看或算我家"><button data-act="tool" data-op="tab" data-v="guess" aria-pressed="${g.tab === "guess"}">① ${TT.bi("Guess", "猜猜看")}</button><button data-act="tool" data-op="tab" data-v="mine" aria-pressed="${g.tab === "mine"}">② ${TT.bi("My home", "算我家")}</button></div>`;
      const rule = `<div class="eb-rule">🔋 1 顆電池 = <b>1 度</b>（1 kWh）= 1000 W × 1 小時・每度 <b>${fmt(rate)} 元</b></div>`;
      if (g.tab === "mine") {
        const m = mine.mine || {};
        return `${tabs}${rule}<div class="eb-form">
          <label for="eb-name">${TT.bi("Appliance", "電器名稱")}</label><input id="eb-name" type="text" maxlength="30" placeholder="例如：冷氣、電腦" value="${esc(m.name || "")}" ${open ? "" : "disabled"}>
          <div class="eb-2"><div><label for="eb-w">${TT.bi("Power (W)", "功率（瓦）")}</label><input id="eb-w" type="text" inputmode="decimal" placeholder="例如 900" value="${m.w ? esc(String(m.w)) : ""}" ${open ? "" : "disabled"}></div>
          <div><label for="eb-h">${TT.bi("Hours a day", "每天用幾小時")}</label><input id="eb-h" type="text" inputmode="decimal" placeholder="例如 4" value="${m.h ? esc(String(m.h)) : ""}" ${open ? "" : "disabled"}></div></div>
        </div><div id="eb-res">${mineResult(m, rate)}</div>
        <button class="btn primary block" data-act="tool" data-op="send" ${open && mineValid(m) && m.name ? "" : "disabled"}>送出 Submit</button>
        <p class="small muted">${guesses.length < pairs.length ? `① 還有 ${pairs.length - guesses.length} 題沒猜。` : `① 猜對 ${guesses.filter(x => x.ok).length} / ${pairs.length}。`}送出後，你的電器會出現在全班的耗電排行。</p>${api.statusBox ? api.statusBox(p) : ""}`;
      }
      // ① 猜
      let i = g.i; if (i == null || i >= pairs.length) { i = pairs.findIndex((_, k) => !guesses.some(x => x.i === k)); if (i < 0) i = pairs.length; }
      const dots = `<div class="eb-dots" role="group" aria-label="跳到第幾題">${pairs.map((_, k) => { const x = guesses.find(y => y.i === k); return `<button data-act="tool" data-op="q" data-i="${k}" aria-pressed="${k === i}" class="${x ? (x.ok ? "ok" : "bad") : ""}" aria-label="第 ${k + 1} 題${x ? (x.ok ? "，猜對了" : "，沒猜對") : ""}">${x ? (x.ok ? "✓" : "✗") : k + 1}</button>`; }).join("")}<button data-act="tool" data-op="q" data-i="${pairs.length}" aria-pressed="${i >= pairs.length}" aria-label="看結果">★</button></div>`;
      if (i >= pairs.length) {
        const ok = guesses.filter(x => x.ok).length;
        return `${tabs}${dots}<div class="eb-end"><h2>猜對 ${ok} / ${pairs.length}！</h2><p>${TT.bi("Now check your own appliance at home.", "接下來算算看你家的電器要多少電費")}</p>
          <button class="btn primary block" data-act="tool" data-op="tab" data-v="mine">② 算我家 My home ▶</button></div>`;
      }
      const pr = pairs[i], x = guesses.find(y => y.i === i);
      const ka = kwhOf(pr.a.w, pr.a.h), kb = kwhOf(pr.b.w, pr.b.h);
      const win = ka === kb ? null : ka > kb ? "a" : "b";
      const res = x ? `<div class="banner ${x.ok ? "ok" : "bad"} eb-msg">${x.ok ? "✓ 猜對了！Right!" : "✗ 差一點！Not this time."} ${win ? `<b>${esc(pr[win].zh)}</b>比較貴。` : "一樣貴！"}<br><span class="small">${win && pr[win].w < pr[win === "a" ? "b" : "a"].w ? "瓦數比較小，但是用得比較久！電費要看「瓦數 × 時數」。" : "電費要看「瓦數 × 時數」。"}</span></div>` : "";
      return `${tabs}${rule}${dots}<p class="eb-q">${TT.bi("Which costs more?", "哪一個電費比較高？點一下來猜")}</p>
        <div class="eb-pair">${appCard(pr.a, "a", x && x.pick, !!x, rate, open)}<span class="eb-vs">VS</span>${appCard(pr.b, "b", x && x.pick, !!x, rate, open)}</div>
        ${res}${x ? `<button class="btn primary block" data-act="tool" data-op="q" data-i="${i + 1}">${i + 1 < pairs.length ? "下一題 Next ▶" : "看結果 Result ▶"}</button>` : ""}`;
    },
    async studentClick(p, el, api) {
      const op = el.dataset.op, g = gs(p), pairs = p.pairs || [], rate = rateOf(p);
      if (op === "tab") { if (g.tab === "mine") { const v = Object.assign({}, api.val(p) || {}); v.mine = readMine(rate); api.setVal(p, null, v); } g.tab = el.dataset.v; api.render(true); window.scrollTo(0, 0); return; }
      if (op === "q") { g.i = +el.dataset.i; api.render(true); return; }
      if (op === "pick") {
        const v = Object.assign({}, api.val(p) || {}), guesses = (v.guesses || []).slice();
        // 和畫面用同一個規則找題號：沒指定，或指到結果頁（★）但還有題目沒猜，就是第一題沒猜的
        const i = g.i == null || g.i >= pairs.length ? pairs.findIndex((_, k) => !guesses.some(x => x.i === k)) : g.i, pr = pairs[i];
        if (!pr || guesses.some(x => x.i === i)) return;
        const ka = kwhOf(pr.a.w, pr.a.h), kb = kwhOf(pr.b.w, pr.b.h), pick = el.dataset.v;
        const ok = ka === kb || (pick === "a" ? ka > kb : kb > ka);
        guesses.push({ i, pick, ok }); v.guesses = guesses; g.i = i;
        api.setVal(p, null, v); api.queueDraft(p, null); api.render(true);
        const win = ka >= kb ? pr.a : pr.b; setTimeout(() => TT.speak(say(win, rate)), 900);
        return;
      }
      if (op === "send") {
        const v = Object.assign({}, api.val(p) || {}); v.mine = readMine(rate); v.guesses = v.guesses || [];
        if (!mineValid(v.mine) || !v.mine.name) { api.toast("請填電器名稱、瓦數和每天幾小時。"); return; }
        api.setVal(p, null, v); await api.save(p, null, true); api.render(true);
      }
    },
    studentMount(p, api) {
      const box = document.getElementById("eb-res"); if (!box) return;
      const rate = rateOf(p);
      let t = null;
      ["eb-name", "eb-w", "eb-h"].forEach(id => {
        const inp = document.getElementById(id); if (!inp) return;
        inp.addEventListener("input", () => {
          const v = Object.assign({}, api.val(p) || {}); v.mine = readMine(rate);
          api.setVal(p, null, v); api.queueDraft(p, null);
          const btn = document.querySelector('[data-op="send"]'); if (btn) btn.disabled = !(api.isOpen(p) && mineValid(v.mine) && v.mine.name);
          clearTimeout(t); t = setTimeout(() => { box.innerHTML = mineResult(v.mine, rate); }, 350);
        });
      });
    },
    screen(p, x, api) {
      const pairs = p.pairs || [], rate = rateOf(p), rows = api.people(p.id).map(r => ({ r, d: r.data || r.sent || {} }));
      const pub = !!x.published;
      const qs = pairs.map((pr, i) => {
        const gl = rows.map(o => (o.d.guesses || []).find(y => y.i === i)).filter(Boolean);
        const ok = gl.filter(y => y.ok).length, ka = kwhOf(pr.a.w, pr.a.h), kb = kwhOf(pr.b.w, pr.b.h);
        const side = (it, win) => `<span class="eb-sq-app ${pub && win ? "win" : ""}"><span class="ic">${it.icon}</span><b>${esc(it.zh)}</b><span class="mono">${fmt(it.w)}W×${fmt(it.h)}h</span>${pub ? `<span class="mono k">${fmt(kwhOf(it.w, it.h) * rate)} 元</span>` : ""}</span>`;
        return `<div class="eb-sq">${side(pr.a, ka >= kb)}<span class="vs">vs</span>${side(pr.b, kb >= ka)}<span class="eb-sq-r">${pub ? `猜對 <b>${gl.length ? Math.round(ok / gl.length * 100) : 0}%</b>` : `${gl.length} 人猜過`}</span></div>`;
      }).join("");
      const list = rows.map(o => o.r.sent && o.r.sent.mine).filter(mineValid).map(m => ({ m, month: kwhOf(m.w, m.h) * DAYS })).sort((a, b) => b.month - a.month);
      const max = Math.max(1e-9, ...list.map(o => o.month));
      const rank = !pub ? `<div class="eb-wait">🔋<b>最耗電的家電排行</b><span>已收到 ${list.length} / ${api.T.session.seats} 人・等老師公布</span></div>`
        : list.length ? `<div class="eb-rank">${list.slice(0, 8).map((o, k) => `<div class="eb-rr ${k === 0 ? "top" : ""}"><span class="n">${k + 1}</span><b class="nm">${esc(o.m.name || "電器")}</b><span class="mono sp">${fmt(o.m.w)}W×${fmt(o.m.h)}h</span><div class="track"><div class="fill" style="width:${o.month / max * 100}%"></div></div><span class="mono v">${fmt(o.month * rate)} 元</span></div>`).join("")}</div><div class="sc-hint">每月（${DAYS} 天）電費・共 ${list.length} 筆</div>`
        : `<div class="eb-wait">還沒有人送出自己家的電器。</div>`;
      return `<div class="eb-sc"><div class="eb-sc-l"><div class="sc-hint">🔋 1 度 = 1000 W × 1 h・每度 ${fmt(rate)} 元</div>${qs}</div><div class="eb-sc-r"><h3 class="eb-sc-h">最耗電的家電 Top appliances</h3>${rank}</div></div>`;
    },
    controls(p, x) {
      return `<div class="t-sec"><h3>投影</h3><p class="small muted">結束作答後按「公布結果」：投影揭曉三題答案、猜對率和全班耗電排行。公布前只顯示猜過的人數。</p></div>`;
    },
    demo(p, o) {
      const pairs = p.pairs || [], rate = rateOf(p);
      const guesses = pairs.map((pr, i) => { const ka = kwhOf(pr.a.w, pr.a.h), kb = kwhOf(pr.b.w, pr.b.h), right = ka >= kb ? "a" : "b"; const pick = Math.random() < .6 ? right : (right === "a" ? "b" : "a"); return { i, pick, ok: pick === right || ka === kb }; });
      const homes = [["冷氣", 900, 6], ["電腦", 300, 3], ["電視", 120, 4], ["冰箱", 150, 24], ["吹風機", 1200, .2], ["電鍋", 800, 1], ["洗衣機", 500, 1], ["電暖器", 1500, 2], ["電燈", 20, 6], ["微波爐", 1000, .3]];
      const [name, w, h] = homes[((o && o.seat) || 0) % homes.length];
      return { guesses, mine: { name, w, h, kwh: num(kwhOf(w, h)), cost: num(kwhOf(w, h) * rate) } };
    },
    /* 計分：猜對的題數／教材的題數。送出的是「算我家」，所以可能還沒猜完：沒猜的不算對，備註寫只猜幾題；完全沒猜不計分。
       猜題沒有送出鈕，猜了就不能改；送出後才回頭補猜的題只存在草稿（row.data），也要算，和投影的猜對率一致。 */
    score(p, { data, row }) {
      const all = [].concat(data.guesses || [], row?.data?.guesses || []);
      const pairs = p.pairs || [], g = pairs.map((_, i) => all.find(y => y?.i === i)).filter(Boolean), left = g.length < pairs.length;
      return g.length ? { got: g.filter(y => y.ok).length, max: pairs.length, note: left ? `只猜 ${g.length} 題` : "", partial: left } : null;
    },
    summary(p, d) {
      const g = d.guesses || [], m = d.mine;
      const a = g.length ? `猜對 ${g.filter(x => x.ok).length}/${g.length}` : "";
      const b = mineValid(m) ? `${m.name || "電器"} ${m.w}W×${m.h}h：每天 ${m.kwh} 度 ${m.cost} 元，每月 ${num(m.kwh * DAYS)} 度 ${num(m.cost * DAYS)} 元` : "";
      return [a, b].filter(Boolean).join("・");
    },
    css: `
.eb-tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 10px; }
.eb-tabs button { border: 2px solid var(--line); background: var(--white); border-radius: 12px; padding: 8px; display: flex; gap: 6px; align-items: center; justify-content: center; }
.eb-tabs button[aria-pressed="true"] { border-color: var(--green); background: var(--chip); }
.eb-rule { background: var(--gold-soft); border-radius: 10px; padding: 8px 12px; font-size: .92rem; margin-bottom: 10px; }
.eb-dots { display: flex; gap: 6px; margin-bottom: 8px; }
.eb-dots button { width: 38px; height: 38px; border-radius: 50%; border: 2px solid var(--line); background: var(--white); font-weight: 700; }
.eb-dots button[aria-pressed="true"] { border-color: var(--green); }
.eb-dots button.ok { background: var(--ok-soft); color: var(--ok-ink); }
.eb-dots button.bad { background: var(--red-soft); color: var(--red-ink); }
.eb-q { margin: 6px 0 8px; font-size: 1.05rem; }
.eb-pair { display: grid; grid-template-columns: 1fr auto 1fr; gap: 8px; align-items: stretch; }
.eb-vs { align-self: center; font-weight: 800; color: var(--muted); }
.eb-app { position: relative; display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center; background: var(--white); border: 2px solid var(--line); border-radius: 16px; padding: 14px 8px; color: var(--ink); }
button.eb-app:not(:disabled):hover { border-color: var(--green); }
button.eb-app:disabled { opacity: .6; }
.eb-app .ic { font-size: 2.6rem; line-height: 1; }
.eb-app.mine { border-color: var(--blue); box-shadow: 0 0 0 3px var(--blue-soft); }
.eb-spec { background: var(--card); border-radius: 999px; padding: 2px 10px; font-size: .9rem; }
.eb-tag { position: absolute; top: -10px; right: 8px; background: var(--blue); color: #fff; border-radius: 999px; font-size: .72rem; padding: 1px 8px; }
.eb-calc { display: grid; gap: 4px; justify-items: center; width: 100%; }
.eb-bats { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; align-items: center; min-height: 34px; }
.eb-bat { position: relative; width: 26px; height: 40px; border: 3px solid var(--green); border-radius: 5px; background: var(--white); overflow: hidden; display: inline-block; }
.eb-bat::before { content: ""; position: absolute; top: -1px; left: 50%; transform: translateX(-50%); width: 10px; height: 3px; background: var(--green); }
.eb-bat .fill { position: absolute; left: 0; right: 0; bottom: 0; height: var(--w); background: linear-gradient(#7BD389, #2E8B57); animation: eb-fill .7s ease-out backwards; }
@keyframes eb-fill { from { height: 0; } }
.eb-x { font-family: var(--mono); font-size: 1.1rem; }
.eb-eq { font-size: .85rem; }
.eb-cost { color: var(--red-ink); font-size: 1.05rem; }
.eb-say { display: flex; gap: 6px; align-items: center; font-size: .85rem; text-align: left; }
.eb-msg { margin: 10px 0; }
.eb-end { display: grid; gap: 10px; text-align: center; padding: 10px 0; }
.eb-form { display: grid; gap: 6px; }
.eb-form label { font-size: .9rem; }
.eb-form input { width: 100%; padding: 10px 12px; border: 2px solid var(--line); border-radius: 10px; font-size: 1.1rem; background: var(--white); }
.eb-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
#eb-res { margin: 12px 0; }
.eb-mine-res { background: var(--white); border: 2px solid var(--green); border-radius: 16px; padding: 12px; display: grid; gap: 8px; }
.eb-res-h { font-weight: 700; color: var(--muted); }
.eb-month { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 6px; background: var(--gold-soft); border-radius: 10px; padding: 8px 12px; }
.eb-month b { font-size: 1.15rem; color: var(--red-ink); }
.eb-sc { display: grid; grid-template-columns: 1fr 1fr; gap: calc(2 * var(--u)); flex: 1; min-height: 0; align-items: start; }
.eb-sc-l, .eb-sc-r { display: grid; gap: calc(1 * var(--u)); }
.eb-sc-h { font-size: max(calc(1.8 * var(--u)), var(--f18, 0px)); }
.eb-sq { display: grid; grid-template-columns: 1fr auto 1fr auto; gap: calc(.8 * var(--u)); align-items: center; background: var(--white); border: 1px solid var(--line); border-radius: calc(1 * var(--u)); padding: calc(.8 * var(--u)) calc(1.2 * var(--u)); }
.eb-sq .vs { color: var(--muted); font-size: calc(1.3 * var(--u)); }
.eb-sq-app { display: grid; grid-template-columns: auto 1fr; column-gap: calc(.6 * var(--u)); align-items: center; font-size: calc(1.3 * var(--u)); border-radius: calc(.6 * var(--u)); padding: calc(.3 * var(--u)) calc(.6 * var(--u)); }
.eb-sq-app .ic { grid-row: span 3; font-size: calc(2.6 * var(--u)); }
.eb-sq-app b { font-size: calc(1.6 * var(--u)); }
.eb-sq-app .k { color: var(--red-ink); font-weight: 700; }
.eb-sq-app.win { background: var(--gold-soft); outline: 2px solid var(--gold); }
.eb-sq-r { font-size: calc(1.4 * var(--u)); text-align: right; white-space: nowrap; }
.eb-sq-r b { font-size: max(calc(2 * var(--u)), var(--f18, 0px)); display: block; color: var(--ok-ink); }
/* 4:3 投影比較窄：左欄放寬，卡片和排行榜縮留白，數字不折行 */
.eb-sq-app .mono { white-space: nowrap; }
@media (max-aspect-ratio: 3/2) {
  .eb-sc { grid-template-columns: 1.2fr 1fr; gap: calc(1.4 * var(--u)); }
  .eb-sc-l, .eb-sc-r { gap: calc(.7 * var(--u)); }
  .eb-sq { gap: calc(.4 * var(--u)); padding: calc(.3 * var(--u)) calc(.6 * var(--u)); line-height: 1.25; }
  .eb-sq-app { column-gap: calc(.3 * var(--u)); padding: calc(.2 * var(--u)) calc(.4 * var(--u)); }
  .eb-rr { gap: calc(.5 * var(--u)); }
}
.eb-wait { display: grid; gap: calc(.6 * var(--u)); place-items: center; text-align: center; background: var(--card); border-radius: calc(1 * var(--u)); padding: calc(3 * var(--u)); font-size: calc(1.6 * var(--u)); }
.eb-wait b { font-size: max(calc(2.2 * var(--u)), var(--f18, 0px)); }
.eb-rank { display: grid; gap: calc(.5 * var(--u)); }
.eb-rr { display: grid; grid-template-columns: max(calc(2.2 * var(--u)), 1.2em) max(calc(8 * var(--u)), 4.2em) max(calc(8.5 * var(--u)), 5em) 1fr auto; gap: calc(.8 * var(--u)); align-items: center; font-size: max(calc(1.4 * var(--u)), var(--f18, 0px)); }
.eb-rr .n { font-family: var(--mono); color: var(--muted); }
.eb-rr .nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.eb-rr .sp { color: var(--muted); font-size: max(.85em, var(--f18, 0px)); white-space: nowrap; }
.eb-rr .track { background: var(--card); border-radius: 999px; height: calc(1.3 * var(--u)); overflow: hidden; }
.eb-rr .fill { background: var(--green-2); height: 100%; border-radius: 999px; }
.eb-rr.top .fill { background: var(--red); }
.eb-rr .v { font-weight: 700; white-space: nowrap; }
`
  });
})();
