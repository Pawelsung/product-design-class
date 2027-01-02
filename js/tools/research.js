/* 獨立研究課程的頁面工具（中文課，不念英文）。課程內容在 js/courses/g7-research*.js。
   rslides 講解頁：p.cards = [{ h, big, sub, lines: [..], reveal: true, table: { cols, rows }, note }]，老師按「下一步」一段一段揭曉。
           code: "…" 顯示一段程式（保留縮排）；art: 課程編號 放那一節的封面插圖，或 "kw-…" 放講解用的示意圖（都在 js/art.js；有表格的卡，投影上的圖會縮小一點）；fig: "<svg…>" 放教材檔自己寫的圖。兩種都是黑板底。
   rquiz   自學頁／判斷頁／投票頁（個人）：p.read = [段落]、p.items = [{ q, code（可省，題目下方的程式）, options, ans（第幾個，從 0 起，可省）, why }]。
           p.instant：送出後馬上看到對錯（自學頁）；否則老師按「公布」才看到。資料 { a: { 題號: 選項 }, done }。
   題目和出場券的欄位都可以附 map（格子圖）、art、fig、code、codes，見 askHTML。p.mycode: "kl1-1" 會先列出學生在那一頁寫的 Karel 程式。
   rform   表單頁（個人，或小組 scope "g"）：p.fields = [{ key, kind, label, ... }]
           kind：text、long、num、link、list（n 條）、table（cols、rows 列）、choice（options）、check（options，可複選）。opt: true 可不填。
           p.private 不上投影；p.read = [段落] 放在題目上方的閱讀文字；p.show = [頁面代號] 把本組在別頁（或前幾堂帶入）的作答顯示在上方；
           p.peer = { from, n } 互看：老師按「發下各組作答」後，每組（或每人）看到後面 n 組在 from 頁的作答再填欄位，欄位存成 key@組別；
           p.got = 互看頁代號：把前一堂別組寫給本組的意見顯示在上方；
           p.verdict 檢核：老師在控制台逐組按通過／再檢查並寫評語（存在頁面狀態 verdict[組]）；p.pdf 學生可列印自己的學習單。
   rdata   資料表（小組）：一次記一筆、送出後不能刪，只能加註或（p.exclude）標成不採用並寫理由。
           p.per 每個條件預計幾次、p.unit 單位、p.condsFrom 帶入計畫頁的條件、p.seed 接續前一堂的資料頁、
           p.readonly 不再新增、p.stats 顯示平均／最大／最小、p.calc 先自己算一個平均再對答案。資料 { conds, trials: [{ c, v, n, t, x }], calc }。
   rchart  圖表頁（小組）：p.from 資料頁。選長條圖或折線圖、填標題和軸名稱、勾五項檢查；圖用平均值畫，縱軸從 0 開始。
   rshow   發表頁：老師點「輪到第幾組」，投影顯示那一組在 p.from 各頁的作答，其他人在平板給一個優點、一個問題（p.rubric 再加評分）。
           p.report = [頁面代號] 可輸出各組小報告 PDF。
   跨堂帶入：LESSONS[n].importFrom = { lesson, key: "rs", all: true }，開課時把上一堂各組的作答放進 state.rs[組][頁面代號]。 */
(function () {
  const clone = o => JSON.parse(JSON.stringify(o ?? null));
  const has = v => v != null && String(v).trim() !== "";
  const cut = (s, n) => String(s ?? "").slice(0, n || 300);
  let PD = null;
  function pageDef(id) {
    if (!PD) { PD = {}; Object.values(LESSONS).forEach(L => (L.pages || []).forEach(p => { if (TOOLS[p.type] && String(p.type)[0] === "r") PD[p.id] = p; })); }
    return PD[id] || null;
  }
  const edOf = (p, api) => api.isOpen(p) && (p.scope !== "g" || api.iAmRep(p.slot));
  const roNote = (p, api) => p.scope === "g" && api.isOpen(p) && !api.iAmRep(p.slot) ? `<div class="banner info">這一頁由${api.repName(api.repSeat(p.slot))}填寫和送出，你的畫面會跟著更新。把想法說給他聽。</div>` : p.scope === "g" && api.isOpen(p) ? `<div class="banner rep"><b>這一頁由你填寫、送出。</b>先問組員的想法，大家同意再送出。</div>` : "";
  const waitNote = (p, api) => api.isOpen(p) ? "" : `<div class="banner wait">${api.ps(p).ended ? "作答已結束。" : "等老師開始作答。"}</div>`;
  /* 學生端：本組（或自己）在另一頁的作答；這堂沒有就找前幾堂帶入的 */
  function myData(api, id) {
    const pd = pageDef(id), S = api.S, list = pd && pd.scope === "g" ? S.grp : S.mine;
    const r = (list || []).find(x => x.page === id), d = r && (r.sent || r.data);
    if (d && JSON.stringify(d) !== "{}") return d;
    const rs = (S.session.state || {}).rs || {};
    const old = (rs[S.group] || {})[id] || null;
    return old || (pd && pd.type === "rdata" && pd.seed ? myData(api, pd.seed) : null); // 資料表這堂沒動過：往前一堂的資料表找
  }
  /* 老師端：某一組在某頁的作答 */
  function grpData(api, id, g) {
    const r = api.group(id, g), d = r && (r.sent || r.data);
    if (d && JSON.stringify(d) !== "{}") return d;
    const old = (((api.st() || {}).rs || {})[g] || {})[id] || null, pd = pageDef(id);
    return old || (pd && pd.type === "rdata" && pd.seed ? grpData(api, pd.seed, g) : null);
  }
  const targets = (gids, g, n) => { const a = gids.map(Number), i = a.indexOf(+g); if (i < 0) return a.slice(0, n); const out = []; for (let k = 1; k <= Math.min(n, a.length - 1); k++) out.push(a[(i + k) % a.length]); return out; };

  /* ---------- 統計與圖 ---------- */
  function statsOf(d, ex) {
    const conds = (d && d.conds) || [], T = (d && d.trials) || [];
    return conds.map((name, c) => {
      const vs = T.filter(t => t.c === c && typeof t.v === "number" && !(ex && t.x)).map(t => t.v);
      const n = vs.length, mean = n ? vs.reduce((a, b) => a + b, 0) / n : null;
      return { name, n, mean, max: n ? Math.max(...vs) : null, min: n ? Math.min(...vs) : null, all: T.filter(t => t.c === c).length };
    });
  }
  const r1 = v => v == null ? "—" : String(Math.round(v * 10) / 10);
  const r0 = v => v == null ? "—" : String(Math.round(v)); // 平均取到整數：量的時候也只量到整數
  function statsTable(d, unit, ex) {
    const st = statsOf(d, ex);
    return `<table class="rs-tb"><thead><tr><th>條件</th><th>次數</th><th>平均</th><th>最大</th><th>最小</th><th>最大−最小</th></tr></thead><tbody>${st.map(s => `<tr><td>${esc(s.name)}</td><td>${s.n}</td><td><b>${r0(s.mean)}</b></td><td>${r1(s.max)}</td><td>${r1(s.min)}</td><td>${s.n ? r1(s.max - s.min) : "—"}</td></tr>`).join("")}</tbody></table><p class="small muted">單位：${esc(unit || "公分")}${ex ? "（不含標成「不採用」的資料）" : ""}</p>`;
  }
  function rawTable(d) {
    const conds = (d && d.conds) || [], T = (d && d.trials) || [];
    const rows = conds.map((name, c) => { const ts = T.filter(t => t.c === c); return `<tr><td>${esc(name)}</td><td>${ts.map(t => `<span class="${t.x ? "rs-x" : ""}">${r1(t.v)}</span>`).join("、") || "—"}</td><td>${ts.filter(t => t.n || t.x).map(t => `${r1(t.v)}：${esc(t.n || "")}${t.x ? `（不採用：${esc(t.x)}）` : ""}`).join("；")}</td></tr>`; }).join("");
    return `<table class="rs-tb"><thead><tr><th>條件</th><th>每一次的結果</th><th>備註</th></tr></thead><tbody>${rows}</tbody></table>`;
  }
  const snapOf = (d, ex, unit) => ({ conds: statsOf(d, ex).map(s => s.name), means: statsOf(d, ex).map(s => s.mean), ns: statsOf(d, ex).map(s => s.n), unit: unit || "公分" });
  function chartSVG(snap, v) {
    if (!snap || !snap.conds || !snap.conds.length) return `<div class="soft small">還沒有資料可以畫圖。</div>`;
    const W = 520, H = 320, L = 62, R = 16, T = 44, B = 62, pw = W - L - R, ph = H - T - B;
    const ms = snap.means.map(m => m || 0), top0 = Math.max(1, ...ms), mag = Math.pow(10, Math.floor(Math.log10(top0)));
    const step = [1, 2, 2.5, 5, 10].map(k => k * mag / 2).find(s => top0 / s <= 6) || mag * 5, top = Math.ceil(top0 / step) * step;
    const y = m => T + ph - (m / top) * ph, n = ms.length, bw = pw / n;
    let g = "";
    for (let t = 0; t <= top + 1e-9; t += step) g += `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" stroke="#D9D4C7" stroke-width="1"/><text x="${L - 6}" y="${y(t) + 4}" text-anchor="end" font-size="12" fill="#555">${Math.round(t * 10) / 10}</text>`;
    const xs = ms.map((m, i) => L + bw * i + bw / 2);
    const marks = v.type === "line"
      ? `<polyline fill="none" stroke="#1F6F54" stroke-width="3" points="${xs.map((x, i) => `${x},${y(ms[i])}`).join(" ")}"/>${xs.map((x, i) => `<circle cx="${x}" cy="${y(ms[i])}" r="5" fill="#1F6F54"/>`).join("")}`
      : xs.map((x, i) => `<rect x="${x - bw * 0.3}" y="${y(ms[i])}" width="${bw * 0.6}" height="${T + ph - y(ms[i])}" fill="#1F6F54" rx="3"/>`).join("");
    const labs = xs.map((x, i) => `<text x="${x}" y="${y(ms[i]) - 7}" text-anchor="middle" font-size="12" font-weight="700" fill="#222">${r0(snap.means[i])}</text><text x="${x}" y="${H - B + 18}" text-anchor="middle" font-size="12" fill="#222">${esc(cut(snap.conds[i], 8))}</text>`).join("");
    const ns = [...new Set(snap.ns)].join("、");
    return `<svg class="rs-chart" data-c="${esc(JSON.stringify({ s: snap, v: { type: v.type, title: v.title, x: v.x, y: v.y } }))}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(v.title || "圖表")}"><rect width="${W}" height="${H}" fill="#fff"/>
      <text x="${W / 2}" y="24" text-anchor="middle" font-size="16" font-weight="700" fill="${has(v.title) ? "#111" : "#B33"}">${esc(has(v.title) ? cut(v.title, 30) : "（還沒有標題）")}</text>${g}
      <line x1="${L}" x2="${L}" y1="${T}" y2="${T + ph}" stroke="#333"/><line x1="${L}" x2="${W - R}" y1="${T + ph}" y2="${T + ph}" stroke="#333"/>${marks}${labs}
      <text x="${L + pw / 2}" y="${H - 24}" text-anchor="middle" font-size="13" fill="${has(v.x) ? "#111" : "#B33"}">${esc(has(v.x) ? cut(v.x, 20) : "（橫軸名稱）")}</text>
      <text transform="translate(16 ${T + ph / 2}) rotate(-90)" text-anchor="middle" font-size="13" fill="${has(v.y) ? "#111" : "#B33"}">${esc(has(v.y) ? cut(v.y, 20) : "（縱軸名稱和單位）")}</text>
      <text x="${W - R}" y="${H - 6}" text-anchor="end" font-size="11" fill="#555">每個條件 ${ns} 次的平均</text></svg>`;
  }
  /* 投影用的大字版：照放圖的實際像素大小畫，字就是 fs（18pt 以上）；長的標題、條件名稱換行，不截字 */
  const chW = c => c.charCodeAt(0) > 0x2E7F ? 1 : 0.6;
  function wrap(s, max) { // max：一行幾個全形字；優先在空格、左括號前換行，行首不放標點
    const out = []; let line = [...String(s ?? "")];
    const fit = a => { let w = 0, i = 0; while (i < a.length && w + chW(a[i]) <= max) w += chW(a[i++]); return Math.max(1, i); };
    while (fit(line) < line.length) {
      let n = fit(line);
      const at = Math.max(line.lastIndexOf(" ", n), line.lastIndexOf("（", n));
      if (at > n * 0.3) n = at; else while (n > 1 && "，。、：；？！）」%".includes(line[n])) n--;
      out.push(line.slice(0, n).join("").trim()); line = line.slice(n);
      while (line[0] === " ") line.shift();
    }
    out.push(line.join(""));
    return out;
  }
  function bigChart(snap, v, W, H, fs) {
    const lh = fs * 1.2, ms = snap.means.map(m => m || 0), n = ms.length;
    const title = wrap(has(v.title) ? v.title : "（還沒有標題）", W / fs - 0.5);
    const yName = wrap(has(v.y) ? v.y : "（縱軸名稱和單位）", Math.max(6, (H - lh * title.length) / fs - 1));
    const top0 = Math.max(1, ...ms), mag = Math.pow(10, Math.floor(Math.log10(top0)));
    const L = lh * yName.length + fs * 0.62 * String(Math.round(top0)).length + fs * 1.4, R = fs * 0.5, bw = (W - L - R) / n;
    const cats = snap.conds.map(c => wrap(c, Math.max(2, bw / fs - 0.2))), cl = Math.max(1, ...cats.map(c => c.length));
    const T = lh * title.length + lh * 1.2, B = lh * (cl + 2) + fs * 0.4, ph = Math.max(fs * 4, H - T - B); H = T + B + ph;
    const step = [1, 2, 2.5, 5, 10].map(k => k * mag / 2).find(s => top0 / s <= Math.max(2, Math.min(6, Math.floor(ph / lh)))) || mag * 5, top = Math.ceil(top0 / step) * step;
    const y = m => T + ph - (m / top) * ph, xs = ms.map((m, i) => L + bw * i + bw / 2);
    const text = (x, yy, s, more) => `<text x="${x}" y="${yy}" font-size="${fs}" ${more || 'text-anchor="middle" fill="#222"'}>${esc(s)}</text>`;
    let g = "";
    for (let t = 0; t <= top + 1e-9; t += step) g += `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" stroke="#D9D4C7" stroke-width="1"/>` + text(L - fs * 0.3, y(t) + fs * 0.35, Math.round(t * 10) / 10, 'text-anchor="end" fill="#555"');
    g += v.type === "line"
      ? `<polyline fill="none" stroke="#1F6F54" stroke-width="${fs * 0.2}" points="${xs.map((x, i) => `${x},${y(ms[i])}`).join(" ")}"/>${xs.map((x, i) => `<circle cx="${x}" cy="${y(ms[i])}" r="${fs * 0.3}" fill="#1F6F54"/>`).join("")}`
      : xs.map((x, i) => `<rect x="${x - bw * 0.3}" y="${y(ms[i])}" width="${bw * 0.6}" height="${T + ph - y(ms[i])}" fill="#1F6F54" rx="4"/>`).join("");
    g += xs.map((x, i) => text(x, y(ms[i]) - fs * 0.45, r0(snap.means[i]), 'text-anchor="middle" font-weight="700" fill="#222"') + cats[i].map((c, k) => text(x, T + ph + lh * (k + 1), c)).join("")).join("");
    const red = ok => `text-anchor="middle" fill="${ok ? "#111" : "#B33"}"`;
    g += title.map((t, k) => text(W / 2, lh * (k + 1), t, `font-weight="700" ${red(has(v.title))}`)).join("");
    g += wrap(has(v.x) ? v.x : "（橫軸名稱）", W / fs - 0.5).slice(0, 1).map(t => text(L + (W - L - R) / 2, T + ph + lh * (cl + 1) + fs * 0.1, t, red(has(v.x)))).join("");
    g += yName.map((t, k) => `<text transform="translate(${lh * (k + 0.85)} ${(lh * title.length + H - lh) / 2}) rotate(-90)" font-size="${fs}" ${red(has(v.y))}>${esc(t)}</text>`).join("");
    g += text(W - R, H - fs * 0.3, `每個條件 ${[...new Set(snap.ns)].join("、")} 次的平均`, 'text-anchor="end" fill="#555"');
    return `<svg class="rs-chart" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(v.title || "圖表")}"><rect width="${W}" height="${H}" fill="#fff"/><line x1="${L}" x2="${L}" y1="${T}" y2="${T + ph}" stroke="#333"/><line x1="${L}" x2="${W - R}" y1="${T + ph}" y2="${T + ph}" stroke="#333"/>${g}</svg>`;
  }
  const CHECKS = ["標題說出「什麼」對「什麼」的影響", "橫軸和縱軸都有名稱", "有寫單位", "縱軸從 0 開始", "圖下說明每個條件做幾次、畫的是平均"];

  /* ---------- 作答摘要（投影、互看、發表、PDF 共用） ---------- */
  function fieldSum(f, v) {
    if (f.kind === "list") { const a = (v || []).filter(has); return a.length ? `<ol>${a.map(x => `<li>${esc(x)}</li>`).join("")}</ol>` : ""; }
    if (f.kind === "table") { const rows = (v || []).filter(r => (r || []).some(has)); return rows.length ? `<table class="rs-tb"><thead><tr>${f.cols.map(c => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr>${f.cols.map((c, i) => `<td>${esc(r[i] || "")}</td>`).join("")}</tr>`).join("")}</tbody></table>` : ""; }
    if (f.kind === "check") { const a = (v || []); return a.length ? a.map(x => `☑ ${esc(x)}`).join("　") : ""; }
    if (f.kind === "link") return has(v) ? `<span class="rs-link">${esc(v)}</span>` : "";
    return has(v) ? esc(v) : "";
  }
  function sumHTML(pd, d) {
    if (!pd || !d) return "";
    if (pd.type === "rdata") return rawTable(d) + ((d.trials || []).length ? statsTable(d, pd.unit, (d.trials || []).some(t => t.x)) : "");
    if (pd.type === "rchart") return chartSVG(d.snap, d) + `<p class="small">五項檢查：${CHECKS.map((c, i) => `${(d.checks || [])[i] ? "☑" : "☐"} ${esc(c)}`).join("　")}</p>`;
    if (pd.type === "rquiz") return pd.items.map((it, i) => { const a = (d.a || {})[i]; return `<p>${i + 1}. ${esc(it.q)}　<b>${a != null ? esc(it.options[a]) : "（沒答）"}</b>${it.ans != null && a != null ? (a === it.ans ? " ✓" : ` ✗（${esc(it.options[it.ans])}）`) : ""}</p>`; }).join("");
    if (pd.type === "rshow") return Object.entries(d).map(([g, o]) => `<p>給第 ${esc(g)} 組　優點：${esc(o.good || "")}　問題：${esc(o.ask || "")}${o.r ? `　評分：${o.r.join("／")}` : ""}</p>`).join("");
    if (pd.type !== "rform") return "";
    const keys = Object.keys(d);
    return pd.fields.map(f => {
      if (pd.peer) return keys.filter(k => k.startsWith(f.key + "@")).map(k => { const s = fieldSum(f, d[k]); return s ? `<div class="rs-sum"><b>${esc(f.label)}（給第 ${esc(k.split("@")[1])} 組）</b><div>${s}</div></div>` : ""; }).join("");
      const s = fieldSum(f, d[f.key]); return s ? `<div class="rs-sum"><b>${esc(f.label)}</b><div>${s}</div></div>` : "";
    }).join("");
  }
  const txt = h => String(h || "").replace(/<\/(p|div|li|tr|h\d)>/g, "；").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").replace(/(；\s*)+/g, "；").trim();

  /* ---------- PDF（開新視窗用瀏覽器列印，可存成 PDF） ---------- */
  const PRINT_CSS = `body{font-family:"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif;color:#111;margin:18mm 16mm;font-size:11pt;line-height:1.6}h1{font-size:16pt;margin:0 0 2mm}h2{font-size:12.5pt;margin:6mm 0 1.5mm;border-bottom:1px solid #999;padding-bottom:1mm}h3{font-size:11pt;margin:3mm 0 1mm}.m{color:#555;font-size:9.5pt}section{page-break-after:always}section:last-child{page-break-after:auto}table{border-collapse:collapse;margin:1.5mm 0;width:100%}th,td{border:1px solid #888;padding:1mm 2mm;text-align:left;font-size:10pt;vertical-align:top}th{background:#eee}ol{margin:0;padding-left:1.4em}.rs-sum{margin:1mm 0}.rs-sum b{display:block;font-size:10pt;color:#333}.rs-x{text-decoration:line-through;color:#888}svg{max-width:120mm;display:block}.who{margin:1mm 0 1mm 4mm;padding-left:3mm;border-left:2px solid #bbb}.bar{position:fixed;top:0;left:0;right:0;background:#1F6F54;color:#fff;padding:8px 14px;font-size:14px}.bar button{margin-left:12px;font-size:14px;padding:4px 12px}@media print{.bar{display:none}body{margin:0}}`;
  function openPrint(title, body) {
    const w = window.open("", "_blank");
    if (!w) return false;
    w.document.write(`<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${PRINT_CSS}</style></head><body><div class="bar">${esc(title)}<button onclick="print()">列印／存成 PDF</button></div><div style="height:44px" class="bar-sp"></div>${body}</body></html>`);
    w.document.close();
    return true;
  }
  const rPages = L => L.pages.filter(p => TOOLS[p.type] && TOOLS[p.type].answerable && String(p.type)[0] === "r");
  function teacherPDF(api, ids) {
    const L = LESSONS[api.T.session.lesson], label = api.T.session.class_label || "", G = groupSeats(api.groupsMap());
    const pages = ids ? ids.map(pageDef).filter(Boolean) : rPages(L);
    let body = "";
    api.gids().forEach(g => {
      body += `<section><h1>${esc(label)}　第 ${g} 組　${esc(ids ? "研究小報告" : "學習紀錄")}</h1><p class="m">${esc(L.title)}｜${todayZh()}｜組員座號：${(G[g] || []).join("、")}</p>`;
      pages.forEach(p => {
        if (p.scope === "g") {
          const d = grpData(api, p.id, g), s = sumHTML(p, d); if (!s) return;
          body += `<h2>${esc(p.title)}</h2>${s}`;
          const vd = (api.PS(p.id).verdict || {})[g]; if (vd) body += `<p class="m">老師檢核（${fmtClock(vd.t)}）：${vd.ok ? "通過" : "再檢查"}${vd.note ? "　" + esc(vd.note) : ""}</p>`;
        } else if (!ids) {
          const list = (G[g] || []).map(s => { const r = api.people(p.id).find(x => x.owner === "p" + s); return { s, h: r ? sumHTML(p, r.sent || r.data) : "" }; }).filter(o => o.h);
          if (list.length) body += `<h2>${esc(p.title)}<span class="m">（個人）</span></h2>${list.map(o => `<div class="who"><b>${o.s} 號</b>${o.h}</div>`).join("")}`;
        }
      });
      body += `</section>`;
    });
    if (!openPrint(`${label} ${L.title}`, body)) api.toast("瀏覽器擋住了新視窗，請允許彈出視窗後再按一次");
  }
  function studentPDF(api) {
    const S = api.S, L = LESSONS[S.session.lesson];
    let body = `<section><h1>${esc(L.title)}　我的學習單</h1><p class="m">${esc(S.session.class_label || "")}｜${todayZh()}｜座號 ${S.seat}｜第 ${S.group} 組</p>`;
    rPages(L).forEach(p => { const s = sumHTML(p, myData(api, p.id)); if (s) body += `<h2>${esc(p.title)}${p.scope === "g" ? `<span class="m">（小組）</span>` : ""}</h2>${s}`; });
    if (!openPrint(`${L.title} 座號${S.seat}`, body + `</section>`)) api.toast("瀏覽器擋住了新視窗，請允許彈出視窗後再按一次");
  }
  const pdfCtl = p => `<details class="box" id="d-rspdf-${p.id}"><summary>輸出 PDF</summary><div class="row" style="margin-top:8px"><button class="btn sm" data-act="tool" data-op="pdf">這堂課各組的學習紀錄</button>${p.report ? `<button class="btn sm primary" data-act="tool" data-op="report">各組研究小報告</button>` : ""}</div><p class="small muted">會開一個新視窗，按「列印／存成 PDF」。一組一頁。</p></details>`;
  function commonTeacherClick(p, el, api) {
    if (el.dataset.op === "pdf") { teacherPDF(api); return true; }
    if (el.dataset.op === "report") { teacherPDF(api, p.report); return true; }
    return false;
  }

  /* ---------- 投影版面：字最小 18pt，放不下的卡片加寬、再拆成幾張，交給 data-pager 輪播 ---------- */
  const ORIG = new WeakMap();
  /* 一題就比框還高（超過的部分看不到）時才動：先把圖和程式並排，再不行就上下排、把圖縮到剛好放得下。
     只縮圖，字不縮；圖並排時最小七成、上下排時最小六成，再小就看不清楚，維持原本的排法。 */
  function fitBar(bar, limit) {
    const svg = bar.querySelector(".rsl-fig svg"); if (!svg || bar.offsetHeight <= limit) return;
    const width = () => svg.getBoundingClientRect().width, wide = bar.classList.contains("wide");
    if (bar.querySelector(".rsl-code")) {
      bar.classList.remove("wide");
      const w = width(); bar.classList.add("side");
      if (bar.offsetHeight <= limit && width() >= w * .7) return;
      bar.classList.remove("side");
    }
    bar.classList.add("wide");
    const w = width();
    for (let k = 95; k >= 60; k -= 5) { svg.style.width = w * k / 100 + "px"; if (bar.offsetHeight <= limit) return; }
    svg.style.width = ""; bar.classList.toggle("wide", wide);
  }
  function fitScreen() {
    const box = document.querySelector(".rs-sc [data-pager]"); if (!box) return;
    if (ORIG.has(box)) box.innerHTML = ORIG.get(box);
    box.classList.remove("two");
    // 先把分頁器藏起來的項目全部放回來，才量得到高度
    box.querySelectorAll(":scope > .pg-dots").forEach(d => d.remove());
    [...box.children].forEach(c => { c.hidden = false; c.removeAttribute("data-pager-hidden"); c.classList.remove("pg-in"); });
    if (!ORIG.has(box)) ORIG.set(box, box.innerHTML);
    box.style.alignItems = "start"; // 量每張卡自己的高度
    const fs = parseFloat(getComputedStyle(box).fontSize), room = box.clientHeight - fs * 1.7;
    const cards = [...box.querySelectorAll(":scope > .rs-card")];
    // 圖表照實際大小重畫
    cards.forEach(card => card.querySelectorAll("svg.rs-chart[data-c]").forEach(svg => {
      const d = JSON.parse(svg.dataset.c), head = card.querySelector("h4"), W = Math.floor(svg.getBoundingClientRect().width) - 2;
      const H = Math.floor(Math.min(room - (head ? head.offsetHeight : 0) - fs * 1.2, W * 0.75));
      if (W > 0 && H > 0) svg.outerHTML = bigChart(d.s, d.v, W, H, fs);
    }));
    cards.forEach(card => {
      if (card.offsetHeight <= room) return;
      card.classList.add("wide");
      if (card.offsetHeight <= room) return;
      const head = card.querySelector(":scope > h4"), blocks = [...card.children].filter(c => c !== head), parts = [card];
      blocks.forEach(b => b.remove());
      blocks.forEach(b => {
        let cur = parts[parts.length - 1];
        cur.appendChild(b);
        if (cur.offsetHeight > room && cur.children.length > (head ? 2 : 1)) {
          const next = cur.cloneNode(false); if (head) next.appendChild(head.cloneNode(true));
          cur.after(next); next.appendChild(b); parts.push(next);
        }
      });
      if (head && parts.length > 1) parts.forEach((c, i) => c.querySelector("h4").append(`（${i + 1}／${parts.length}）`));
    });
    // 自學頁／投票頁：一頁放不下、又沒有程式時，看看「兩欄並列」會不會比較短
    if (box.matches(".rs-bars") && !box.querySelector(".rsl-code") && box.scrollHeight > box.clientHeight + 1) {
      const h = box.scrollHeight; box.classList.add("two");
      // 並列後一題只剩半寬，單獨一題就比框高的話，分頁也救不了：不並列
      if (box.scrollHeight >= h || [...box.children].some(bar => bar.offsetHeight > box.clientHeight + 1)) box.classList.remove("two");
    }
    // 一題就比框高時，題目和選項改成上下排
    box.querySelectorAll(":scope > .rs-bar").forEach(bar => {
      if (bar.offsetHeight <= room) return;
      const h = bar.offsetHeight; bar.classList.add("wide");
      if (bar.offsetHeight >= h) bar.classList.remove("wide");
    });
    if (box.matches(".rs-bars")) [...box.children].forEach(bar => fitBar(bar, box.clientHeight + 1));
    box.style.alignItems = "";
    if (typeof runPagers === "function") runPagers();
  }
  if (typeof addEventListener === "function") { // 測試環境沒有瀏覽器，載入時不能直接呼叫
    addEventListener("resize", () => fitScreen());
    if (typeof document !== "undefined" && document.fonts && document.fonts.addEventListener) document.fonts.addEventListener("loadingdone", () => fitScreen());
  }

  /* ---------- 題目附的圖和程式（講解卡、題目、出場券共用） ----------
     map: {…} 照 js/art.js 的 karelMap 畫格子圖；art 是 js/art.js 裡畫好的圖；fig 是教材檔自己寫的 SVG。
     code 是一段程式；codes: [{ t: "寫法 A", code }, …] 幾段並排比較。 */
  function figHTML(c, cls = "") {
    if (c.map && typeof karelMap === "function") return `<div class="rsl-fig map">${karelMap(c.map)}</div>`;
    const fig = c.fig || (c.art && typeof ART !== "undefined" && ART[c.art]);
    return fig ? `<div class="rsl-fig${cls}">${fig}</div>` : "";
  }
  const codeHTML = c => (c.code ? `<pre class="rsl-code">${esc(c.code)}</pre>` : "") +
    (c.codes ? `<div class="rs-codes">${c.codes.map(k => `<div><b>${esc(k.t)}</b><pre class="rsl-code">${esc(k.code)}</pre></div>`).join("")}</div>` : "");
  const askHTML = c => figHTML(c) + codeHTML(c);

  /* ================= rslides 講解頁 ================= */
  const revs = c => c.reveal && c.lines ? c.lines.length : 0;
  const FL = new WeakMap();
  const flat = p => { if (!FL.has(p)) { const a = []; p.cards.forEach((c, i) => { for (let r = 0; r <= revs(c); r++) a.push([i, r]); }); FL.set(p, a); } return FL.get(p); };
  const at = (p, s) => { const a = flat(p); return a[Math.max(0, Math.min(a.length - 1, s || 0))]; };
  function cardHTML(c, r) {
    let h = c.h ? `<h2 class="rsl-h">${esc(c.h)}</h2>` : "";
    if (c.big) h += `<p class="rsl-big">${esc(c.big)}</p>`;
    if (c.sub) h += `<p class="rsl-sub">${esc(c.sub)}</p>`;
    h += figHTML(c, c.table ? " sm" : "");
    if (c.code) h += `<pre class="rsl-code${c.code.split("\n").length > 7 ? " long" : ""}">${esc(c.code)}</pre>`;
    if (c.lines) h += `<ul class="rsl-ul">${c.lines.map((l, i) => `<li class="${!c.reveal || i < r ? "on" : ""}">${esc(l)}</li>`).join("")}</ul>`;
    if (c.table) h += `<table class="rs-tb rsl-tb"><thead><tr>${c.table.cols.map(x => `<th>${esc(x)}</th>`).join("")}</tr></thead><tbody>${c.table.rows.map(row => `<tr>${row.map(x => `<td>${esc(x)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
    return h;
  }
  registerTool("rslides", {
    steps(p, x) {
      const a = flat(p), n = Math.min(a.length - 1, x.step || 0), [ci, r] = a[n], c = p.cards[ci], more = r < revs(c);
      return { total: a.length - 1, label: more ? "揭曉下一段" : "下一張", hint: `第 ${ci + 1}／${p.cards.length} 張${c.h ? "：" + c.h : ""}。${c.note ? "提示：" + c.note : ""}` };
    },
    student(p, api) {
      if (api.solo) return `${p.cards.map(c => `<div class="rsl rsl-s">${cardHTML(c, revs(c))}</div>`).join("")}<p class="small muted">這是上課講過的內容。</p>`;
      const [ci, r] = at(p, api.ps(p).step); return `<div class="rsl rsl-s">${cardHTML(p.cards[ci], r)}</div><p class="small muted">跟著投影看，老師會換下一步。</p>`;
    },
    screen(p, x) { const [ci, r] = at(p, x.step); return `<div class="rsl rsl-sc">${cardHTML(p.cards[ci], r)}<div class="rsl-dots">${p.cards.map((c, i) => `<i class="${i === ci ? "on" : ""}"></i>`).join("")}</div></div>`; },
    css: `
.rsl-h { font-size: 1.25rem; margin: 0 0 8px; }
.rsl-big { font-size: 1.35rem; font-weight: 800; color: var(--green); margin: 6px 0; }
.rsl-sub { color: var(--muted); margin: 4px 0; }
.rsl-ul { margin: 6px 0; padding-left: 1.3em; display: grid; gap: 6px; }
.rsl-ul li { visibility: hidden; } .rsl-ul li.on { visibility: visible; }
.rsl-code { font-family: var(--mono); font-size: .95rem; line-height: 1.6; white-space: pre; overflow-x: auto; background: var(--white); border: 1px solid var(--line); border-left: 4px solid var(--green); border-radius: 10px; padding: 10px 14px; margin: 6px 0; }
.rsl-fig { background: var(--board); border-radius: 12px; padding: 10px; margin: 6px 0; } .rsl-fig svg { display: block; width: 100%; height: auto; }
.rsl-fig.map { width: fit-content; max-width: 100%; box-sizing: border-box; } .rsl-fig.map svg { width: calc(var(--w) * 1em); max-width: 100%; }
.rs-codes { display: flex; flex-wrap: wrap; gap: 4px 12px; margin: 6px 0; } .rs-codes .rsl-code { margin: 2px 0 0; }
.rsl-sc { flex: 1; display: flex; flex-direction: column; justify-content: center; gap: calc(1 * var(--u)); padding: 0 calc(3 * var(--u)); min-height: 0; position: relative; }
.rsl-sc .rsl-h { font-size: calc(3.6 * var(--u)); margin: 0; }
.rsl-sc .rsl-big { font-size: calc(4.4 * var(--u)); line-height: 1.35; margin: 0; }
.rsl-sc .rsl-sub { font-size: calc(2.4 * var(--u)); }
.rsl-sc .rsl-ul { font-size: calc(2.6 * var(--u)); gap: calc(1 * var(--u)); line-height: 1.45; }
.rsl-sc .rsl-code { font-size: calc(2.4 * var(--u)); line-height: 1.5; padding: calc(1.2 * var(--u)) calc(1.8 * var(--u)); align-self: flex-start; min-width: 50%; margin: 0; }
.rsl-sc .rsl-code.long { font-size: calc(1.8 * var(--u)); line-height: 1.4; padding: calc(.9 * var(--u)) calc(1.8 * var(--u)); }
.rsl-sc .rsl-fig { align-self: flex-start; width: min(100%, calc(52 * var(--u))); padding: calc(.8 * var(--u)); margin: 0; }
.rsl-sc .rsl-fig.map { width: fit-content; font-size: calc(2.8 * var(--u)); }
.rsl-sc .rsl-fig.sm { width: min(100%, calc(40 * var(--u))); }
.rsl-sc .rsl-tb { font-size: calc(2 * var(--u)); }
.rsl-sc .rsl-tb th, .rsl-sc .rsl-tb td { padding: calc(.6 * var(--u)) calc(1 * var(--u)); }
.rsl-dots { position: absolute; bottom: 0; left: calc(3 * var(--u)); display: flex; gap: calc(.5 * var(--u)); }
.rsl-dots i { width: calc(1 * var(--u)); height: calc(1 * var(--u)); border-radius: 50%; background: var(--card); } .rsl-dots i.on { background: var(--green); }
.rs-tb { border-collapse: collapse; width: 100%; background: var(--white); }
.rs-tb th, .rs-tb td { border: 1px solid var(--line); padding: 5px 8px; text-align: left; vertical-align: top; }
.rs-tb th { background: var(--card); font-size: .9em; }
.rs-x { text-decoration: line-through; color: var(--muted); }
.rs-sum { margin: 4px 0; } .rs-sum > b { display: block; font-size: .85em; color: var(--muted); font-weight: 600; } .rs-sum ol { margin: 0; padding-left: 1.3em; }
.rs-link { word-break: break-all; }
.rs-chart { width: 100%; max-width: 560px; height: auto; border: 1px solid var(--line); border-radius: 10px; display: block; }
.rs-f { display: grid; gap: 4px; margin-bottom: 12px; } .rs-f input[type=text], .rs-f input[type=number], .rs-f input[type=url], .rs-f textarea { width: 100%; }
.rs-hint { font-size: .85rem; color: var(--muted); }
.rs-ctx { border-left: 4px solid var(--green); background: var(--card); border-radius: 8px; padding: 8px 12px; margin-bottom: 12px; } .rs-ctx > h4 { margin: 0 0 4px; font-size: .9rem; color: var(--muted); }
.rs-q { background: var(--white); border: 1px solid var(--line); border-radius: 12px; padding: 10px 12px; margin-bottom: 10px; }
.rs-q .pillset button.right { border-color: var(--ok); background: var(--ok-soft); color: var(--ok-ink); font-weight: 700; }
.rs-q .pillset button.wrong { border-color: var(--red); background: var(--red-soft); color: var(--red-ink); }
.rs-read { background: var(--card); border-radius: 12px; padding: 12px 14px; margin-bottom: 12px; line-height: 1.75; } .rs-read p { margin: 0 0 8px; } .rs-read p:last-child { margin: 0; }
.rs-trials { display: flex; flex-wrap: wrap; gap: 6px; } .rs-trials span { background: var(--card); border-radius: 8px; padding: 2px 8px; }
/* 投影：內容一律 18pt 以上（var(--f18)） */
.rs-sc { flex: 1; min-height: 0; overflow: hidden; display: flex; flex-direction: column; gap: calc(.8 * var(--u)); font-size: var(--f18); line-height: 1.35; }
.rs-sc > * { flex: none; }
.rs-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: calc(.8 * var(--u)); align-content: start; overflow: hidden; }
.rs-chips { display: flex; flex-wrap: wrap; gap: calc(.5 * var(--u)); align-content: flex-start; overflow: hidden; } .rs-chips > span { background: var(--white); border: 2px solid var(--line); border-radius: calc(.6 * var(--u)); padding: calc(.2 * var(--u)) calc(.8 * var(--u)); max-width: 100%; box-sizing: border-box; overflow-wrap: anywhere; }
.rs-card { background: var(--white); border: 2px solid var(--line); border-radius: calc(.8 * var(--u)); padding: .25em .5em; min-width: 0; overflow-wrap: anywhere; } .rs-card.sent { border-color: var(--ok); }
.rs-card.wide { grid-column: 1 / -1; columns: 2; column-gap: 1.2em; }
.rs-card > h4 { column-span: all; margin: 0 0 .1em; font-size: 1em; color: var(--green); }
.rs-card p { margin: .1em 0; }
.rs-sc .small { font-size: 1em; }
.rs-sc .rs-sum { margin: .1em 0; } .rs-sc .rs-sum > b { display: inline; margin-right: .5em; font-size: 1em; } .rs-sc .rs-sum > div { display: inline; } .rs-sc .rs-sum > div:has(> ol, > table) { display: block; }
.rs-card .rs-tb, .rs-card li { break-inside: avoid; } .rs-card .rs-sum > b:has(+ div > :is(ol, table)) { display: block; break-after: avoid; } .rs-card .rs-tb th { font-size: 1em; } .rs-card .rs-tb th, .rs-card .rs-tb td { padding: 0 .3em; }
.rs-sc .rs-chart { max-width: none; margin: 0 auto; }
.rs-bars { display: grid; gap: .5em; } .rs-bar { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 6fr); gap: 1em; align-items: start; border-top: 1px solid var(--line); padding-top: .4em; } .rs-bar:first-child { border-top: 0; padding-top: 0; }
body.screen .sc .rs-bar.wide { grid-template-columns: minmax(0, 1fr); gap: .3em; }
.rs-bars.two { grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 1.2em; } body.screen .sc .rs-bars.two .rs-bar { grid-template-columns: minmax(0, 1fr); gap: .25em; align-content: start; } .rs-bars.two .rs-bar:nth-child(2) { border-top: 0; padding-top: 0; }
.rs-bar .q > span { display: block; font-weight: 700; line-height: 1.35; } .rs-bar .q .rsl-code { font-size: 1em; line-height: 1.3; padding: .2em .6em; margin: .25em 0 0; min-width: 0; }
.rs-bar .rsl-fig { margin: .25em 0 0; padding: .3em .4em; border-radius: .4em; } .rs-bar .rs-codes { margin: .25em 0 0; gap: .2em .6em; } .rs-bar .rs-codes .rsl-code { margin: 0; }
body.screen .sc .rs-bar.side .q { display: grid; grid-template-columns: minmax(0, 1fr) max-content; column-gap: .5em; align-items: start; } .rs-bar.side .q > span { grid-column: 1 / -1; } .rs-bar.side .q .rs-codes { flex-direction: column; flex-wrap: nowrap; }
.rs-bar .tr { display: flex; flex-wrap: wrap; gap: .25em; } .rs-bar .tr i { display: inline-flex; align-items: baseline; gap: .4em; color: #fff; font-style: normal; line-height: 1.35; background: #7A8C99; border-radius: .4em; padding: .1em .55em; } .rs-bar .tr i b { font-weight: 800; white-space: nowrap; border-left: 1px solid currentColor; padding-left: .4em; } .rs-bar .tr i.zero { background: var(--card); color: var(--muted); } .rs-bar .tr i.ok { background: var(--ok); color: #fff; }
.rs-bar .why { margin: .25em 0 0; line-height: 1.35; color: var(--muted); }
.rs-quiz .sc-hint, .rs-sc .sc-hint { font-size: 1em; }
.rs-key { border-top: 1px solid var(--line); padding: 10px 0; } .rs-key > p { margin: 0 0 6px; } .rs-key ul { list-style: none; margin: 6px 0; padding: 0; display: grid; gap: 4px; } .rs-key li { display: flex; justify-content: space-between; gap: 12px; padding: 4px 8px; border-radius: 8px; } .rs-key li.key { background: var(--ok-soft); color: var(--ok-ink); font-weight: 700; } .rs-key .who { flex: none; max-width: 60%; text-align: right; font-weight: 400; font-size: .9em; }
.rs-ans { display: grid; grid-template-columns: 3.2em minmax(0, 1fr); gap: 8px; border-top: 1px solid var(--line); padding: 8px 0; } .rs-ans .rs-sum { margin: 0 0 4px; }
.rs-nums { display: flex; flex-wrap: wrap; gap: calc(.6 * var(--u)); } .rs-nums span { background: var(--white); border: 2px solid var(--line); border-radius: calc(.6 * var(--u)); padding: calc(.3 * var(--u)) calc(1 * var(--u)); font-size: max(calc(2.2 * var(--u)), var(--f18)); font-weight: 700; }
.rs-lights { display: flex; flex-wrap: wrap; gap: calc(1 * var(--u)); } .rs-lights span { border-radius: calc(.8 * var(--u)); padding: calc(.8 * var(--u)) calc(1.6 * var(--u)); font-size: max(calc(2 * var(--u)), var(--f18)); font-weight: 700; background: var(--card); } .rs-lights span.ok { background: var(--ok-soft); color: var(--ok-ink); } .rs-lights span.no { background: var(--gold-soft); }
.rs-now { font-size: max(calc(3 * var(--u)), var(--f24)); font-weight: 800; color: var(--green); margin: 0; }
.rs-now span { font-size: var(--f18); color: var(--muted); }
/* 講解頁在 4:3 投影也不低於 18pt */
.rsl-sc .rsl-sub { font-size: max(calc(2.4 * var(--u)), var(--f18)); }
.rsl-sc .rsl-ul { font-size: max(calc(2.6 * var(--u)), var(--f18)); }
.rsl-sc .rsl-tb { font-size: var(--f18); } .rsl-sc .rsl-tb th { font-size: 1em; }
.rsl-sc .rsl-code { font-size: max(calc(2.4 * var(--u)), var(--f18)); }
.rsl-sc .rsl-code.long { font-size: var(--f18); line-height: 1.3; padding-block: calc(.5 * var(--u)); }
`
  });

  /* ================= rquiz 自學頁／判斷頁／投票頁 ================= */
  registerTool("rquiz", {
    answerable: true, publish: true,
    student(p, api) {
      const v = api.val(p) || {}, a = v.a || {}, ed = api.isOpen(p), sent = !!(api.server(p) || {}).sent;
      const shown = (p.instant && sent) || api.ps(p).published;
      let h = p.lead ? `<div class="soft small" style="margin-bottom:10px">${esc(p.lead)}</div>` : "";
      if (p.read) h += `<div class="rs-read">${p.read.map(t => `<p>${esc(t)}</p>`).join("")}</div>`;
      h += p.items.map((it, i) => `<div class="rs-q"><p id="${fid(p, "q", i)}" style="margin:0 0 6px"><b>${p.items.length > 1 ? i + 1 + ". " : ""}${esc(it.q)}</b></p>${askHTML(it)}<div class="pillset" role="group" aria-labelledby="${fid(p, "q", i)}">${it.options.map((o, k) => `<button data-act="tool" data-op="ans" data-i="${i}" data-v="${k}" aria-pressed="${a[i] === k}" class="${shown && it.ans != null ? (k === it.ans ? "right" : a[i] === k ? "wrong" : "") : ""}" ${ed && !(p.instant && sent) ? "" : "disabled"}>${shown && it.ans === k ? "✓ " : ""}${esc(o)}</button>`).join("")}</div>${shown && it.why ? `<p class="small" style="margin:6px 0 0">${esc(it.why)}</p>` : ""}</div>`).join("");
      const all = p.items.every((it, i) => a[i] != null);
      if (!(p.instant && sent)) h += `<div class="row"><button class="btn primary" data-act="tool" data-op="send" ${ed && all ? "" : "disabled"}>送出</button>${api.statusBox(p)}</div>`;
      else { const n = p.items.filter(it => it.ans != null).length, ok = p.items.filter((it, i) => it.ans != null && a[i] === it.ans).length; h += `<div class="banner ${ok === n ? "ok" : "info"}">答對 ${ok}／${n} 題。${ok === n ? "" : "看一下錯的那一題下面的說明，等一下老師會講。"}${p.extra ? "　先做完的人：" + esc(p.extra) : ""}</div>`; }
      return h + waitNote(p, api);
    },
    async studentClick(p, el, api) {
      if (!api.isOpen(p)) return;
      const v = Object.assign({ a: {} }, clone(api.val(p)) || {}), op = el.dataset.op;
      if (p.instant && (api.server(p) || {}).sent) return;
      if (op === "ans") { v.a = Object.assign({}, v.a); v.a[+el.dataset.i] = +el.dataset.v; api.setVal(p, null, v); api.queueDraft(p, null); api.render(true); }
      else if (op === "send") { if (!p.items.every((it, i) => v.a[i] != null)) return api.toast("還有題目沒選"); v.done = true; api.setVal(p, null, v); await api.save(p, null, true); api.render(true); }
    },
    screen(p, x, api) {
      const rows = api.people(p.id).filter(r => r.sent && !r.hidden), N = rows.length;
      // 題目、程式和選項都完整顯示（不截字）；一頁放不下時自動分頁輪播，字不縮到 18pt 以下
      const bars = p.items.map((it, i) => {
        const cnt = it.options.map((o, k) => rows.filter(r => ((r.sent || {}).a || {})[i] === k).length);
        const key = x.published && it.ans != null;
        return `<div class="rs-bar"><div class="q"><span>${p.items.length > 1 ? i + 1 + ". " : ""}${esc(it.q)}</span>${askHTML(it)}</div><div class="a"><div class="tr">${it.options.map((o, k) => `<i class="${key && it.ans === k ? "ok" : cnt[k] ? "" : "zero"}">${key && it.ans === k ? "✓ " : ""}${esc(o)}<b>${cnt[k]} 人</b></i>`).join("")}</div>${key && it.why ? `<p class="why">${esc(it.why)}</p>` : ""}</div></div>`;
      }).join("");
      return `<div class="rs-sc rs-quiz"><div class="sc-hint">${p.instant ? "自學頁：各自讀、各自答，不用等別人。" : "每個人自己選。"}已送出 ${N} 人${x.published ? "・綠色是答案" : ""}</div><div class="rs-bars" data-pager>${bars}</div></div>`;
    },
    screenMount: fitScreen,
    progress(p, api) {
      const rows = api.people(p.id).filter(r => r.sent), N = rows.length;
      if (!N) return `<p class="small muted">還沒有人送出。</p>`;
      return `<div class="t-list">${p.items.map((it, i) => it.ans == null ? "" : `<div class="small">${i + 1}. ${esc(cut(it.q, 26))}　<b>${Math.round(100 * rows.filter(r => ((r.sent || {}).a || {})[i] === it.ans).length / N)}%</b> 答對</div>`).join("")}</div><p class="small muted">已送出 ${N} 人。答對率最低的那一題先講。</p>`;
    },
    controls(p, x, api) {
      const rows = api.people(p.id).filter(r => r.sent), seat = r => +r.owner.slice(1);
      const items = p.items.map((it, i) => {
        const opts = it.options.map((o, k) => {
          const who = rows.filter(r => ((r.sent || {}).a || {})[i] === k).map(seat).sort((m, n) => m - n);
          return `<li class="${it.ans === k ? "key" : ""}"><span>${it.ans === k ? "✓ " : ""}${esc(o)}</span><span class="who">${who.length ? `${who.length} 人：${who.join("、")} 號` : "0 人"}</span></li>`;
        }).join("");
        return `<div class="rs-key"><p><b>${p.items.length > 1 ? i + 1 + ". " : ""}${esc(it.q)}</b></p>${codeHTML(it)}<ul>${opts}</ul>${it.why ? `<p class="small muted">${esc(it.why)}</p>` : ""}</div>`;
      }).join("");
      return `<div class="t-sec"><h3>答案與作答</h3><p class="small muted">只有控制台看得到。已送出 ${rows.length} 人${p.items.some(it => it.ans != null) ? "，打勾的是正確答案" : ""}。</p>${items}</div>` + pdfCtl(p);
    },
    teacherClick(p, el, api) { commonTeacherClick(p, el, api); },
    /* 計分：答對的題數／有答案的題數。整頁都沒有答案（純投票）就不計分 */
    score(p, { data }) {
      const n = p.items.filter(it => it.ans != null).length;
      return n && data.a ? { got: p.items.filter((it, i) => it.ans != null && data.a[i] === it.ans).length, max: n } : null;
    },
    detail: sumHTML,
    summary(p, d) { const a = (d && d.a) || {}; return p.items.map((it, i) => a[i] != null ? it.options[a[i]] : "").join("｜"); },
    demo(p) { const a = {}; p.items.forEach((it, i) => { a[i] = it.ans != null && Math.random() < 0.7 ? it.ans : Math.floor(Math.random() * it.options.length); }); return { a, done: true }; }
  });

  /* ================= rform 表單頁 ================= */
  const fid = (p, key, i, j) => `rs-${p.id}-${key}${i != null ? "-" + i : ""}${j != null ? "-" + j : ""}`.replace(/[^\w-]/g, "_");
  function fieldHTML(p, f, key, v, ed) {
    const at = `data-rk="${esc(key)}" ${ed ? "" : "disabled"}`, ph = `placeholder="${esc(f.placeholder || "")}"`;
    // 只有一個欄位的，標籤用 for 指過去；好幾格、一排按鈕的，標籤當整組的名稱
    const one = !["list", "table", "choice", "check"].includes(f.kind), lab = fid(p, key) + "-lab", group = `role="group" aria-labelledby="${lab}"`;
    let h = `<div class="rs-f"><label class="lab" ${one ? `for="${fid(p, key)}"` : `id="${lab}"`}>${esc(f.label)}${f.opt ? `<span class="small muted">（可不填）</span>` : ""}</label>${f.hint ? `<span class="rs-hint">${esc(f.hint)}</span>` : ""}${askHTML(f)}`;
    if (f.kind === "long") h += `<textarea id="${fid(p, key)}" rows="${f.rows || 3}" maxlength="${f.max || 300}" ${ph} ${at}>${esc(v || "")}</textarea>`;
    else if (f.kind === "num") h += `<input id="${fid(p, key)}" type="number" inputmode="decimal" step="any" ${ph} ${at} data-num="1" value="${v != null ? esc(v) : ""}" style="max-width:180px">`;
    else if (f.kind === "list") h += Array.from({ length: f.n || 3 }, (_, i) => `<input id="${fid(p, key, i)}" type="text" maxlength="${f.max || 80}" placeholder="${esc((f.placeholders || [])[i] || `${i + 1}.`)}" ${at} data-ri="${i}" value="${esc((v || [])[i] || "")}" aria-label="${esc(f.label)} 第 ${i + 1} 格">`).join("");
    else if (f.kind === "table") h += `<table class="rs-tb" aria-labelledby="${lab}"><thead><tr>${f.cols.map(c => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${Array.from({ length: f.rows || 3 }, (_, i) => `<tr>${f.cols.map((c, j) => `<td><input id="${fid(p, key, i, j)}" type="text" maxlength="80" ${at} data-ri="${i}" data-rc="${j}" value="${esc(((v || [])[i] || [])[j] || "")}" aria-label="${esc(c)} 第 ${i + 1} 列"></td>`).join("")}</tr>`).join("")}</tbody></table>`;
    else if (f.kind === "choice") h += `<div class="pillset" ${group}>${f.options.map(o => `<button data-act="tool" data-op="pick" data-k="${esc(key)}" data-v="${esc(o)}" aria-pressed="${v === o}" ${ed ? "" : "disabled"}>${esc(o)}</button>`).join("")}</div>`;
    else if (f.kind === "check") h += `<div class="stack" ${group}>${f.options.map(o => `<button class="btn ghost" style="text-align:left" data-act="tool" data-op="tick" data-k="${esc(key)}" data-v="${esc(o)}" aria-pressed="${(v || []).includes(o)}" ${ed ? "" : "disabled"}>${(v || []).includes(o) ? "☑" : "☐"} ${esc(o)}</button>`).join("")}</div>`;
    else h += `<input id="${fid(p, key)}" type="${f.kind === "link" ? "url" : "text"}" maxlength="${f.max || (f.kind === "link" ? 300 : 120)}" ${ph} ${at} value="${esc(v || "")}">`;
    return h + `</div>`;
  }
  const filled = (f, v) => f.opt || (f.kind === "list" ? (v || []).filter(has).length >= (f.min || 1) : f.kind === "table" ? (v || []).some(r => (r || []).some(has)) : f.kind === "check" ? (f.all ? f.options.every(o => (v || []).includes(o)) : (v || []).length > 0) : has(v));
  const formKeys = (p, api) => { if (!p.peer) return p.fields.map(f => [f, f.key, null]); const sh = api.ps(p).share || {}; return targets(Object.keys(sh), api.S.group, p.peer.n || 1).flatMap(g => p.fields.map(f => [f, f.key + "@" + g, g])); };
  function gotHTML(p, api) {
    if (!p.got) return "";
    const pd = pageDef(p.got), rs = (api.S.session.state || {}).rs || {}, me = String(api.S.group);
    const out = Object.keys(rs).filter(g => g !== me).map(g => { const d = rs[g][p.got] || {}, m = {}; Object.keys(d).forEach(k => { if (k.endsWith("@" + me)) m[k.split("@")[0]] = d[k]; }); const s = pd ? pd.fields.map(f => { const t = fieldSum(f, m[f.key]); return t ? `<div class="rs-sum"><b>${esc(f.label)}</b><div>${t}</div></div>` : ""; }).join("") : ""; return s ? `<div class="rs-ctx"><h4>第 ${esc(g)} 組給我們的意見</h4>${s}</div>` : ""; }).join("");
    return out || `<div class="soft small" style="margin-bottom:10px">上一堂沒有別組寫給你們的意見（或開課時沒有帶入上一堂的作答）。</div>`;
  }
  function ctxHTML(p, api) {
    return gotHTML(p, api) + (p.show || []).map(id => { const pd = pageDef(id), s = sumHTML(pd, myData(api, id)); return s ? `<div class="rs-ctx"><h4>${p.scope === "g" || (pd && pd.scope === "g") ? "我們" : "我"}在「${esc(pd.title)}」寫的</h4>${s}</div>` : ""; }).join("");
  }
  // 出場券問到自己的程式時（p.mycode 是那一節實作頁的代號），把學生自己寫的放在題目上面，不用回想
  function mycodeHTML(p, api) {
    if (!p.mycode || !TOOLS.karel) return "";
    const r = (api.S.mine || []).find(x => x.page === p.mycode), code = r && TOOLS.karel.draftOf(r.data || r.sent, "base");
    return `<div class="rs-ctx rs-mycode"><h4>我今天寫的程式</h4>${has(code) ? `<pre class="rsl-code">${esc(code)}</pre>` : `<p class="small muted">你還沒有開始寫程式。照你的想法回答就可以。</p>`}</div>`;
  }
  registerTool("rform", {
    answerable: true,
    student(p, api) {
      const v = api.val(p) || {}, ed = edOf(p, api), x = api.ps(p);
      let h = roNote(p, api) + (p.lead ? `<div class="soft small" style="margin-bottom:10px">${esc(p.lead)}</div>` : "") + (p.read ? `<div class="rs-read">${p.read.map(t => `<p>${esc(t)}</p>`).join("")}</div>` : "") + ctxHTML(p, api) + mycodeHTML(p, api);
      const vd = p.verdict && (x.verdict || {})[api.S.group];
      if (vd) h += `<div class="banner ${vd.ok ? "ok" : "wait"}">老師檢核（${fmtClock(vd.t)}）：${vd.ok ? "通過，可以開始。" : "請再檢查。"}${vd.note ? "　" + esc(vd.note) : ""}</div>`;
      if (p.peer) {
        const sh = x.share, pd = pageDef(p.peer.from);
        if (!sh) return h + `<div class="banner wait">等老師發下別組的作答。</div>`;
        const tg = targets(Object.keys(sh), api.S.group, p.peer.n || 1);
        h += tg.map(g => `<div class="rs-ctx"><h4>第 ${g} 組在「${esc(pd.title)}」的作答</h4>${sumHTML(pd, sh[g]) || `<p class="small muted">這一組還沒有作答。</p>`}</div>${p.fields.map(f => fieldHTML(p, f, f.key + "@" + g, v[f.key + "@" + g], ed)).join("")}`).join("");
      } else h += p.fields.map(f => fieldHTML(p, f, f.key, v[f.key], ed)).join("");
      h += `<div class="row"><button class="btn primary" data-act="tool" data-op="send" ${ed ? "" : "disabled"}>送出</button>${api.statusBox(p)}${p.pdf ? `<button class="btn ghost sm" data-act="tool" data-op="mypdf">列印／存成 PDF：我這堂課的學習單</button>` : ""}</div>`;
      if (p.private) h += `<p class="small muted">這一頁只有老師看得到，不會放上投影。</p>`;
      return h + waitNote(p, api);
    },
    studentMount(p, api) {
      if (!edOf(p, api)) return;
      document.querySelectorAll("[data-rk]").forEach(el => {
        if (el.tagName === "BUTTON") return;
        el.oninput = () => {
          const d = clone(api.val(p)) || {}, k = el.dataset.rk, i = el.dataset.ri, j = el.dataset.rc;
          if (j != null) { const t = Array.isArray(d[k]) ? d[k] : []; t[+i] = Array.isArray(t[+i]) ? t[+i] : []; t[+i][+j] = el.value; for (let q = 0; q < t.length; q++) if (!t[q]) t[q] = []; d[k] = t; }
          else if (i != null) { const a = Array.isArray(d[k]) ? d[k] : []; a[+i] = el.value; for (let q = 0; q < a.length; q++) if (a[q] == null) a[q] = ""; d[k] = a; }
          else d[k] = el.dataset.num ? (el.value === "" ? null : +el.value) : el.value;
          api.setVal(p, null, d); api.queueDraft(p, null);
        };
      });
    },
    async studentClick(p, el, api) {
      const op = el.dataset.op;
      if (op === "mypdf") return studentPDF(api);
      if (!edOf(p, api)) return;
      const d = clone(api.val(p)) || {};
      if (op === "pick") { d[el.dataset.k] = el.dataset.v; api.setVal(p, null, d); api.queueDraft(p, null); api.render(true); }
      else if (op === "tick") { const a = (d[el.dataset.k] || []).slice(), i = a.indexOf(el.dataset.v); if (i < 0) a.push(el.dataset.v); else a.splice(i, 1); d[el.dataset.k] = a; api.setVal(p, null, d); api.queueDraft(p, null); api.render(true); }
      else if (op === "send") {
        const miss = formKeys(p, api).filter(([f, k]) => !filled(f, d[k]));
        if (miss.length) return api.toast(`還沒填：${miss[0][0].label}`);
        await api.save(p, null, true); api.render(true);
      }
    },
    screen(p, x, api) {
      if (p.private) { const n = api.people(p.id).filter(r => r.sent).length; return `<div class="rs-sc"><div class="sc-hint">這一頁每個人自己寫，不會顯示在投影上。已送出 ${n} 人</div>${p.screenText ? `<p class="rs-now">${esc(p.screenText)}</p>` : ""}</div>`; }
      if (p.verdict) {
        const vd = x.verdict || {};
        return `<div class="rs-sc"><div class="sc-hint">各組填完、老師看過才開始。</div><div class="rs-lights">${api.gids().map(g => { const sent = (api.group(p.id, g) || {}).sent, v = vd[g]; return `<span class="${v ? (v.ok ? "ok" : "no") : ""}">第 ${g} 組　${v ? (v.ok ? "✓ 通過" : "再檢查") : sent ? "等老師看" : "填寫中"}</span>`; }).join("")}</div></div>`;
      }
      if (p.scope === "g") {
        const pd = p.peer ? null : p;
        return `<div class="rs-sc"><div class="sc-hint">${p.peer ? (x.share ? "各組看到別組的作答了，寫完送出。" : "等老師按「發下各組作答」。") : "各組送出後會出現在這裡。"}</div><div class="rs-grid" data-pager>${api.gids().map(g => { const r = api.group(p.id, g) || {}, d = r.sent || r.data; return `<div class="rs-card ${r.sent ? "sent" : ""}"><h4>第 ${g} 組${r.sent ? "" : "（填寫中）"}</h4>${r.hidden ? "" : sumHTML(p, d)}</div>`; }).join("")}</div></div>`;
      }
      const rows = api.people(p.id).filter(r => r.sent && !r.hidden);
      if (p.screen === "numbers") {
        const k = p.fields[0].key, vs = rows.map(r => r.sent[k]).filter(v => typeof v === "number").sort((a, b) => a - b);
        return `<div class="rs-sc"><div class="sc-hint">同一個東西，全班量到的數字（由小到大）。已送出 ${vs.length} 人${vs.length ? `・最小 ${vs[0]}・最大 ${vs[vs.length - 1]}・相差 ${r1(vs[vs.length - 1] - vs[0])}` : ""}</div><div class="rs-nums">${vs.map(v => `<span>${v}</span>`).join("")}</div></div>`;
      }
      const f0 = p.peer ? null : p.fields[0];
      if (f0 && f0.kind === "list") { const all = rows.flatMap(r => (r.sent[f0.key] || []).filter(has)); return `<div class="rs-sc"><div class="sc-hint">不顯示座號。已送出 ${rows.length} 人，共 ${all.length} 條</div><div class="rs-chips" data-pager>${all.map(t => `<span>${esc(t)}</span>`).join("")}</div></div>`; }
      return `<div class="rs-sc"><div class="sc-hint">不顯示座號。已送出 ${rows.length} 人</div><div class="rs-grid" data-pager>${rows.map(r => `<div class="rs-card sent">${f0 ? fieldSum(f0, r.sent[f0.key]) : sumHTML(p, r.sent)}</div>`).join("")}</div></div>`;
    },
    screenMount: fitScreen,
    dock(p, x) { return p.peer ? `<button class="${x.share ? "" : "main"}" data-act="tool" data-op="share">${x.share ? "重新發下各組作答" : "發下各組作答"}</button>` : ""; },
    controls(p, x, api) {
      let h = "";
      if (p.peer) h += `<div class="t-sec"><h3>互看</h3><p class="small muted">把各組在「${esc((pageDef(p.peer.from) || {}).title || "")}」的作答發到平板，每${p.scope === "g" ? "組" : "人"}會看到後面 ${p.peer.n || 1} 組的。先按底部的「發下各組作答」，再按「開始作答」。</p></div>`;
      if (p.verdict) {
        const vd = x.verdict || {};
        h += `<div class="t-sec"><h3>逐組檢核</h3>${api.gids().map(g => { const d = (api.group(p.id, g) || {}).data, v = vd[g]; return `<details class="box" id="d-rsv-${p.id}-${g}"><summary>第 ${g} 組　${v ? (v.ok ? "✓ 通過" : "再檢查") : "還沒看"}</summary><div class="stack" style="margin-top:8px">${sumHTML(p, d) || `<p class="small muted">還沒填。</p>`}<input id="rsv-${p.id}-${g}" type="text" maxlength="120" placeholder="評語（可不寫）" aria-label="給第 ${g} 組的評語" value="${esc((v && v.note) || "")}"><div class="row"><button class="btn go sm" data-act="tool" data-op="ok" data-g="${g}">通過</button><button class="btn gold sm" data-act="tool" data-op="no" data-g="${g}">再檢查</button></div></div></details>`; }).join("")}</div>`;
      }
      if (p.scope !== "g" && !p.peer && !p.verdict) {
        const rows = api.people(p.id).filter(r => r.sent).sort((m, n) => +m.owner.slice(1) - +n.owner.slice(1));
        h += `<div class="t-sec"><h3>每個人的作答</h3><p class="small muted">只有控制台看得到。已送出 ${rows.length} 人。</p>${rows.map(r => `<div class="rs-ans"><b>${+r.owner.slice(1)} 號</b><div>${sumHTML(p, r.sent)}</div></div>`).join("") || `<p class="small muted">還沒有人送出。</p>`}</div>`;
      }
      return h + pdfCtl(p);
    },
    async teacherClick(p, el, api) {
      if (commonTeacherClick(p, el, api)) return;
      const op = el.dataset.op;
      if (op === "share") { const sh = {}; api.gids().forEach(g => { sh[g] = grpData(api, p.peer.from, g) || {}; }); await api.patchState(s => { api.pg(s, p.id).share = sh; }); api.toast("已發下各組作答"); }
      else if (op === "ok" || op === "no") { const g = el.dataset.g, inp = document.getElementById(`rsv-${p.id}-${g}`), note = inp ? cut(inp.value, 120) : ""; await api.patchState(s => { const x = api.pg(s, p.id); x.verdict = x.verdict || {}; x.verdict[g] = { ok: op === "ok", note, t: Clock.now() }; }); }
    },
    detail: sumHTML,
    summary(p, d) { return d ? txt(sumHTML(p, d)) : ""; },
    demo(p, { g, state }) {
      const d = {}, sh = p.peer ? ((state && state.pages && state.pages[p.id]) || {}).share : null;
      if (p.peer && !sh) return null; // 還沒發下各組作答
      const keys = f => p.peer ? targets(Object.keys(sh), g, p.peer.n || 1).map(t => f.key + "@" + t) : [f.key];
      p.fields.forEach(f => keys(f).forEach(k => { d[k] = f.kind === "list" ? Array.from({ length: f.n || 3 }, (_, i) => `示範 ${i + 1}`) : f.kind === "table" ? [f.cols.map(c => "示範")] : f.kind === "choice" ? f.options[0] : f.kind === "check" ? f.options.slice() : f.kind === "num" ? 195 + Math.floor(Math.random() * 12) : f.kind === "link" ? "https://drive.google.com/" : `示範作答${g ? "（第 " + g + " 組）" : ""}`; }));
      return d;
    }
  });

  /* ================= rdata 資料表 ================= */
  function dataOf(p, api) {
    let v = clone(api.val(p)) || {};
    if (!v.conds && p.seed) { const s = myData(api, p.seed); if (s && s.conds) v = clone(s); }
    if (!v.conds && p.condsFrom) { const plan = myData(api, p.condsFrom), lv = plan && (plan.levels || []).filter(has); if (lv && lv.length) v.conds = lv.slice(0, 5); }
    v.conds = v.conds || ["", "", ""]; v.trials = v.trials || [];
    return v;
  }
  const UI = toolLocal({});
  registerTool("rdata", {
    answerable: true,
    student(p, api) {
      const v = dataOf(p, api), ed = edOf(p, api), n = v.trials.length, unit = p.unit || "公分", ui = UI[p.id] || (UI[p.id] = { c: 0 });
      let h = roNote(p, api) + (p.lead ? `<div class="soft small" style="margin-bottom:10px">${esc(p.lead)}</div>` : "");
      if (!n && !p.readonly) h += `<div class="rs-f"><label class="lab" id="${fid(p, "cond")}-lab">我們要比較的條件（開始記錄後就不能改）</label>${v.conds.map((c, i) => `<input id="${fid(p, "cond", i)}" type="text" maxlength="20" data-cond="${i}" aria-label="要比較的條件 ${i + 1}" placeholder="條件 ${i + 1}，例如 ${["0 個迴紋針", "1 個迴紋針", "2 個迴紋針", "3 個迴紋針", ""][i] || ""}" value="${esc(c)}" ${ed ? "" : "disabled"}>`).join("")}<div class="row"><button class="btn ghost sm" data-act="tool" data-op="addc" ${ed && v.conds.length < 5 ? "" : "disabled"}>＋ 多一個條件</button><button class="btn ghost sm" data-act="tool" data-op="delc" ${ed && v.conds.length > 2 ? "" : "disabled"}>－ 少一個條件</button></div></div>`;
      const named = v.conds.every(has);
      if (!p.readonly) {
        h += `<div class="rs-q"><p style="margin:0 0 6px"><b>記一筆</b>　先選條件，量完馬上輸入，再丟下一次。</p><div class="pillset" role="group" aria-label="這一筆的條件">${v.conds.map((c, i) => `<button data-act="tool" data-op="selc" data-v="${i}" aria-pressed="${ui.c === i}" ${ed && named ? "" : "disabled"}>${esc(c || `條件 ${i + 1}`)}（${v.trials.filter(t => t.c === i).length}／${p.per || 5}）</button>`).join("")}</div>
          <div class="row" style="margin-top:8px"><input id="${fid(p, "val")}" type="number" inputmode="decimal" step="any" min="0" aria-label="距離（${esc(unit)}）" placeholder="距離" style="max-width:130px" ${ed && named ? "" : "disabled"}> ${esc(unit)}<input id="${fid(p, "note")}" type="text" maxlength="60" aria-label="這一筆的備註" placeholder="備註：有怪事寫這裡（撞到牆、手滑…）" style="flex:1;min-width:160px" ${ed && named ? "" : "disabled"}><button class="btn go" data-act="tool" data-op="add" ${ed && named ? "" : "disabled"}>記下這一筆</button></div>
          <p class="small muted" style="margin:6px 0 0">記下去的數字不能刪、不能改。寫錯或有狀況，在下面那一筆加註。</p></div>`;
      }
      h += v.conds.map((c, i) => { const ts = v.trials.map((t, k) => [t, k]).filter(([t]) => t.c === i); return `<div class="rs-q"><b>${esc(c || `條件 ${i + 1}`)}</b>　${ts.length} 次<div class="stack" style="margin-top:6px">${ts.map(([t, k], q) => `<div class="row"><span class="${t.x ? "rs-x" : ""}" style="min-width:150px">第 ${q + 1} 次　<b>${r1(t.v)}</b> ${esc(unit)}</span><span class="small" style="flex:1">${t.n ? esc(t.n) : ""}${t.x ? `　<b>不採用：</b>${esc(t.x)}` : ""}</span>${ed ? `<input id="${fid(p, "rn", k)}" type="text" maxlength="60" aria-label="${esc(c || `條件 ${i + 1}`)} 第 ${q + 1} 次的加註" placeholder="${p.exclude ? "加註，或寫不採用的理由" : "加註"}" style="max-width:220px"><button class="btn ghost sm" data-act="tool" data-op="note" data-i="${k}">加註</button>${p.exclude ? `<button class="btn ghost sm" data-act="tool" data-op="${t.x ? "inc" : "exc"}" data-i="${k}">${t.x ? "改回採用" : "不採用"}</button>` : ""}` : ""}</div>`).join("") || `<span class="small muted">還沒有資料</span>`}</div></div>`; }).join("");
      if (p.stats && n) {
        const ex = v.trials.some(t => t.x), st = statsOf(v, ex), s0 = st.find(s => s.n);
        if (p.calc && s0 && !(v.calc && v.calc.ok)) h += `<div class="rs-q"><b>先自己算：</b>「${esc(s0.name)}」的平均是多少？（把這個條件每一次的數字加起來，除以次數，四捨五入到整數）<div class="row" style="margin-top:6px"><input id="${fid(p, "calc")}" type="number" inputmode="decimal" step="any" aria-label="「${esc(s0.name)}」的平均（${esc(unit)}）" style="max-width:130px" ${ed ? "" : "disabled"}> ${esc(unit)}<button class="btn primary" data-act="tool" data-op="calc" ${ed ? "" : "disabled"}>對答案</button></div>${v.calc && !v.calc.ok ? `<p class="small" style="color:var(--red-ink)">你們算的是 ${esc(v.calc.v)}，不太對。檢查有沒有漏加、有沒有除以次數，再算一次。</p>` : ""}</div>`;
        else h += `<h3 style="margin:10px 0 6px">資料摘要表</h3>${statsTable(v, unit, ex)}${ex ? `<details><summary class="small">看全部資料都採用時的結果</summary>${statsTable(v, unit, false)}</details>` : ""}`;
      }
      if (p.readonly || n) h += `<div class="row">${p.readonly ? `<button class="btn primary" data-act="tool" data-op="send" ${ed ? "" : "disabled"}>送出</button>` : ""}${api.statusBox(p)}</div>`;
      return h + waitNote(p, api);
    },
    studentMount(p, api) {
      if (!edOf(p, api)) return;
      document.querySelectorAll("[data-cond]").forEach(el => { el.oninput = () => { const v = dataOf(p, api); v.conds[+el.dataset.cond] = cut(el.value, 20); api.setVal(p, null, v); api.queueDraft(p, null); }; });
    },
    async studentClick(p, el, api) {
      if (!edOf(p, api)) return;
      const op = el.dataset.op, v = dataOf(p, api), ui = UI[p.id] || (UI[p.id] = { c: 0 }), get = id => document.getElementById(id);
      if (op === "selc") { ui.c = +el.dataset.v; api.render(true); return; }
      if (op === "addc" || op === "delc") { if (v.trials.length) return; if (op === "addc") v.conds.push(""); else v.conds.pop(); api.setVal(p, null, v); api.queueDraft(p, null); api.render(true); return; }
      if (op === "add") {
        const inp = get(fid(p, "val")), note = get(fid(p, "note")), num = inp && inp.value !== "" ? +inp.value : NaN;
        if (!(num >= 0)) return api.toast("先輸入量到的數字");
        if (!v.conds.every(has)) return api.toast("先把每個條件的名稱填好");
        v.trials.push({ c: Math.min(ui.c, v.conds.length - 1), v: num, n: note ? cut(note.value, 60) : "", t: Clock.now() });
        el.disabled = true; api.setVal(p, null, v); api.render(true); await api.save(p, null, true); return;
      }
      const k = +el.dataset.i, t = v.trials[k];
      if (op === "note" || op === "exc") {
        const inp = get(fid(p, "rn", k)), s = inp ? cut(inp.value, 60).trim() : "";
        if (!t) return;
        if (!s) return api.toast(op === "exc" ? "不採用一定要寫理由，而且理由要是當時記下的狀況" : "先寫要加註的內容");
        if (op === "note") t.n = t.n ? t.n + "；" + s : s; else t.x = s;
      } else if (op === "inc") { if (t) delete t.x; }
      else if (op === "calc") {
        const inp = get(fid(p, "calc")), num = inp && inp.value !== "" ? +inp.value : NaN, s0 = statsOf(v, v.trials.some(q => q.x)).find(s => s.n);
        if (isNaN(num) || !s0) return api.toast("先輸入你們算的平均");
        v.calc = { v: num, ok: Math.abs(num - s0.mean) <= 1 };
      } else if (op !== "send") return;
      api.setVal(p, null, v); api.render(true); await api.save(p, null, true);
    },
    screen(p, x, api) {
      const per = p.per || 5;
      const cards = api.gids().map(g => { const d = grpData(api, p.id, g) || {}, st = statsOf(d, (d.trials || []).some(t => t.x)); const tot = (d.trials || []).length;
        return `<div class="rs-card ${st.length && st.every(s => s.all >= per) ? "sent" : ""}"><h4>第 ${g} 組　共 ${tot} 筆</h4>${st.length ? `<table class="rs-tb"><tbody>${st.map(s => `<tr><td>${esc(s.name || "（還沒填）")}</td><td>${"●".repeat(Math.min(s.all, 12))}${"○".repeat(Math.max(0, per - s.all))}</td>${p.stats ? `<td>平均 <b>${r0(s.mean)}</b></td>` : ""}</tr>`).join("")}</tbody></table>` : `<span class="small muted">還沒開始</span>`}</div>`; }).join("");
      return `<div class="rs-sc"><div class="sc-hint">${p.readonly ? "各組整理中。" : `每個條件 ${per} 次。先寫再丟下一次；數字記下去就不能刪。`}</div><div class="rs-grid" data-pager>${cards}</div></div>`;
    },
    screenMount: fitScreen,
    progress(p, api) { const per = p.per || 5; return `<div class="t-list">${api.gids().map(g => { const d = grpData(api, p.id, g) || {}, st = statsOf(d); return `<div class="small">第 ${g} 組　${st.map(s => `${esc(cut(s.name, 6))} ${s.all}/${per}`).join("・") || "還沒開始"}${(d.trials || []).some(t => t.n) ? "　📝 有備註" : ""}</div>`; }).join("")}</div>`; },
    controls(p) { return pdfCtl(p); },
    teacherClick(p, el, api) { commonTeacherClick(p, el, api); },
    detail: sumHTML,
    summary(p, d) { if (!d || !d.conds) return ""; const ex = (d.trials || []).some(t => t.x); return statsOf(d, ex).map(s => `${s.name}：${(d.trials || []).filter(t => t.c === d.conds.indexOf(s.name)).map(t => t.v + (t.x ? "(不採用)" : "")).join(" ")}／平均 ${r0(s.mean)}`).join("；"); },
    demo(p, { g }) {
      const conds = ["0 個迴紋針", "1 個迴紋針", "2 個迴紋針", "3 個迴紋針"], base = [350, 410, 380, 300], trials = [];
      conds.forEach((c, i) => { for (let k = 0; k < (p.per || 5); k++) trials.push({ c: i, v: Math.round(base[i] + (Math.random() - 0.5) * 120 + (g || 1) * 5), n: k === 2 && i === 3 ? "撞到書包" : "", t: Clock.now() }); });
      return { conds, trials };
    }
  });

  /* ================= rchart 圖表頁 ================= */
  registerTool("rchart", {
    answerable: true,
    student(p, api) {
      const v = Object.assign({ type: "", checks: [] }, api.val(p) || {}), ed = edOf(p, api), src = myData(api, p.from), pd = pageDef(p.from) || {};
      const snap = src ? snapOf(src, (src.trials || []).some(t => t.x), pd.unit) : v.snap;
      let h = roNote(p, api) + (p.lead ? `<div class="soft small" style="margin-bottom:10px">${esc(p.lead)}</div>` : "");
      if (!snap || !snap.conds.length) return h + `<div class="banner wait">找不到你們的資料表。請老師確認開課時有選「帶入上一堂的作答」。</div>`;
      h += `<div class="rs-f"><label class="lab" id="${fid(p, "type")}-lab">1. 我們要畫哪一種圖？</label><div class="pillset" role="group" aria-labelledby="${fid(p, "type")}-lab">${[["bar", "長條圖"], ["line", "折線圖"]].map(([k, l]) => `<button data-act="tool" data-op="type" data-v="${k}" aria-pressed="${v.type === k}" ${ed ? "" : "disabled"}>${l}</button>`).join("")}</div></div>`;
      h += fieldHTML(p, { kind: "text", label: "為什麼選這一種？", max: 80 }, "why", v.why, ed);
      h += fieldHTML(p, { kind: "text", label: "2. 標題", placeholder: "例如：迴紋針數量對紙飛機飛行距離的影響", max: 40 }, "title", v.title, ed);
      h += `<div class="row">${fieldHTML(p, { kind: "text", label: "橫軸名稱", placeholder: "例如：迴紋針數量（個）", max: 24 }, "x", v.x, ed)}${fieldHTML(p, { kind: "text", label: "縱軸名稱和單位", placeholder: "例如：平均飛行距離（公分）", max: 24 }, "y", v.y, ed)}</div>`;
      h += `<div id="rs-chart-${p.id}">${v.type ? chartSVG(snap, v) : `<div class="soft small">先選圖的種類。</div>`}</div><p class="small muted">改了標題或軸名稱，按「更新圖」就會看到。</p><div class="row"><button class="btn sm" data-act="tool" data-op="redraw">更新圖</button></div>`;
      h += `<div class="rs-f" style="margin-top:10px"><label class="lab" id="${fid(p, "chk")}-lab">3. 對照自己的圖，做到的打勾</label><div class="stack" role="group" aria-labelledby="${fid(p, "chk")}-lab">${CHECKS.map((c, i) => `<button class="btn ghost" style="text-align:left" data-act="tool" data-op="chk" data-v="${i}" aria-pressed="${!!v.checks[i]}" ${ed ? "" : "disabled"}>${v.checks[i] ? "☑" : "☐"} ${esc(c)}</button>`).join("")}</div></div>`;
      h += `<div class="row"><button class="btn primary" data-act="tool" data-op="send" ${ed ? "" : "disabled"}>送出</button>${api.statusBox(p)}</div>`;
      return h + waitNote(p, api);
    },
    studentMount(p, api) {
      if (!edOf(p, api)) return;
      document.querySelectorAll("[data-rk]").forEach(el => { el.oninput = () => { const d = clone(api.val(p)) || {}; d[el.dataset.rk] = el.value; api.setVal(p, null, d); api.queueDraft(p, null); }; });
    },
    async studentClick(p, el, api) {
      if (!edOf(p, api)) return;
      const op = el.dataset.op, d = Object.assign({ checks: [] }, clone(api.val(p)) || {}), src = myData(api, p.from), pd = pageDef(p.from) || {};
      if (src) d.snap = snapOf(src, (src.trials || []).some(t => t.x), pd.unit);
      if (op === "type") d.type = el.dataset.v;
      else if (op === "chk") { d.checks = (d.checks || []).slice(); d.checks[+el.dataset.v] = !d.checks[+el.dataset.v]; }
      else if (op === "send") { if (!d.type || !has(d.title) || !has(d.x) || !has(d.y)) return api.toast("圖的種類、標題和兩個軸的名稱都要有"); api.setVal(p, null, d); await api.save(p, null, true); api.render(true); return; }
      else if (op !== "redraw") return;
      api.setVal(p, null, d); api.queueDraft(p, null); api.render(true);
    },
    screen(p, x, api) {
      return `<div class="rs-sc"><div class="sc-hint">各組的圖。縱軸都從 0 開始，才能互相比。</div><div class="rs-grid" data-pager>${api.gids().map(g => { const r = api.group(p.id, g) || {}, d = r.sent || r.data || {}; return `<div class="rs-card ${r.sent ? "sent" : ""}"><h4>第 ${g} 組${r.sent ? "" : "（製作中）"}</h4>${d.type && d.snap ? chartSVG(d.snap, d) : ""}</div>`; }).join("")}</div></div>`;
    },
    screenMount: fitScreen,
    controls(p) { return pdfCtl(p); },
    teacherClick(p, el, api) { commonTeacherClick(p, el, api); },
    detail: sumHTML,
    summary(p, d) { return d && d.type ? `${d.type === "line" ? "折線圖" : "長條圖"}｜${d.title || ""}｜橫軸 ${d.x || ""}｜縱軸 ${d.y || ""}｜檢查 ${(d.checks || []).filter(Boolean).length}/5｜理由：${d.why || ""}` : ""; },
    demo(p, { g }) { return { type: "line", why: "迴紋針數量有大小順序", title: "迴紋針數量對紙飛機飛行距離的影響", x: "迴紋針數量（個）", y: "平均飛行距離（公分）", checks: [true, true, true, true, false], snap: { conds: ["0 個", "1 個", "2 個", "3 個"], means: [352 + g * 3, 408, 377, 301], ns: [5, 5, 5, 5], unit: "公分" } }; }
  });

  /* ================= rshow 發表頁 ================= */
  registerTool("rshow", {
    answerable: true,
    student(p, api) {
      const x = api.ps(p), now = x.now, me = String(api.S.group), v = api.val(p) || {};
      let h = p.lead ? `<div class="soft small" style="margin-bottom:10px">${esc(p.lead)}</div>` : "";
      if (!now) return h + `<div class="banner wait">等老師點第一組上台。</div>`;
      if (String(now) === me) {
        h += `<div class="banner rep"><b>輪到你們上台。</b>投影上是你們的作答，${esc(p.limit || "照順序說")}。</div>`;
        const fb = (x.fbs || {})[me];
        if (fb) h += `<div class="rs-ctx"><h4>同學給你們的回饋</h4>${fb.map(o => `<p style="margin:4px 0">👍 ${esc(o.good || "")}<br>❓ ${esc(o.ask || "")}</p>`).join("") || `<p class="small muted">還沒有回饋。</p>`}</div>`;
        return h;
      }
      const o = v[now] || {}, ed = api.isOpen(p);
      h += `<p class="rs-now" style="font-size:1.2rem">現在報告：第 ${esc(now)} 組</p>`;
      h += `<div class="rs-f"><label class="lab" for="${fid(p, "good")}">一個具體的優點</label><input id="${fid(p, "good")}" type="text" maxlength="80" data-fb="good" placeholder="寫看得到、聽得到的事，不寫「很好」" value="${esc(o.good || "")}" ${ed ? "" : "disabled"}></div>`;
      h += `<div class="rs-f"><label class="lab" for="${fid(p, "ask")}">一個想問他們的問題</label><input id="${fid(p, "ask")}" type="text" maxlength="80" data-fb="ask" value="${esc(o.ask || "")}" ${ed ? "" : "disabled"}></div>`;
      if (p.rubric) h += p.rubric.map((r, i) => `<div class="rs-f"><label class="lab" id="${fid(p, "rub", i)}-lab">${esc(r)}</label><div class="pillset" role="group" aria-labelledby="${fid(p, "rub", i)}-lab">${[1, 2, 3, 4].map(n => `<button data-act="tool" data-op="rub" data-i="${i}" data-v="${n}" aria-pressed="${(o.r || [])[i] === n}" ${ed ? "" : "disabled"}>${n}</button>`).join("")}<span class="small muted">1 還沒做到　4 做得很清楚</span></div></div>`).join("");
      h += `<div class="row"><button class="btn primary" data-act="tool" data-op="send" ${ed ? "" : "disabled"}>送出給第 ${esc(now)} 組的回饋</button>${api.statusBox(p)}</div>`;
      const done = Object.keys(v).filter(g => has((v[g] || {}).good));
      if (done.length) h += `<p class="small muted">已經給過回饋的組：${done.map(esc).join("、")}</p>`;
      return h + waitNote(p, api);
    },
    studentMount(p, api) {
      const now = api.ps(p).now; if (!now || !api.isOpen(p)) return;
      document.querySelectorAll("[data-fb]").forEach(el => { el.oninput = () => { const d = clone(api.val(p)) || {}; d[now] = Object.assign({}, d[now], { [el.dataset.fb]: cut(el.value, 80) }); api.setVal(p, null, d); api.queueDraft(p, null); }; });
    },
    async studentClick(p, el, api) {
      const now = api.ps(p).now; if (!now || !api.isOpen(p)) return;
      const d = clone(api.val(p)) || {}, o = Object.assign({}, d[now]), op = el.dataset.op;
      if (op === "rub") { o.r = (o.r || []).slice(); o.r[+el.dataset.i] = +el.dataset.v; d[now] = o; api.setVal(p, null, d); api.queueDraft(p, null); api.render(true); }
      else if (op === "send") { if (!has(o.good) || !has(o.ask)) return api.toast("優點和問題都要寫"); await api.save(p, null, true); api.render(true); }
    },
    screen(p, x, api) {
      const now = x.now;
      if (!now) return `<div class="rs-sc"><p class="rs-now">等一下每組上台${esc(p.limit ? "，" + p.limit : "")}。</p><div class="sc-hint">台下的人每一組都要給一個優點、一個問題。</div></div>`;
      const fb = (x.fbs || {})[now];
      if (x.showFb && fb) return `<div class="rs-sc"><p class="rs-now">給第 ${esc(now)} 組的回饋</p><div class="rs-grid" data-pager>${fb.map(o => `<div class="rs-card sent">👍 ${esc(o.good || "")}<br>❓ ${esc(o.ask || "")}</div>`).join("")}</div></div>`;
      const cur = x.cur || {};
      return `<div class="rs-sc"><p class="rs-now">第 ${esc(now)} 組報告${p.limit ? `　<span>${esc(p.limit)}</span>` : ""}</p><div class="rs-grid" data-pager>${(p.from || []).map(id => { const pd = pageDef(id), s = sumHTML(pd, cur[id]); return s ? `<div class="rs-card${(p.from || []).length === 1 ? " wide" : ""}"><h4>${esc(pd.title)}</h4>${s}</div>` : ""; }).join("")}</div></div>`;
    },
    screenMount: fitScreen,
    // 每輪到一組，台下的人都要給一次回饋；正在報告的那一組不用
    tally(p, api) {
      const now = api.PS(p.id).now; if (!now) return { all: [], done: [], empty: "還沒有組上台" };
      return { all: api.seats().filter(s => String(api.seatGroup(s)) !== String(now)), done: api.people(p.id).filter(r => has((((r.sent || r.data) || {})[now] || {}).good)).map(r => +r.owner.slice(1)), empty: "沒有台下的人" };
    },
    progress(p, api) { const now = api.PS(p.id).now; if (!now) return `<p class="small muted">還沒有組上台。</p>`; const n = api.people(p.id).filter(r => has((((r.sent || r.data) || {})[now] || {}).good)).length; return `<p class="small">第 ${esc(now)} 組：已收到 ${n} 則回饋。</p>`; },
    dock(p, x, api) {
      const done = x.done || [];
      return [{ name: "哪一組上台", html: `<span>上台</span>` + api.gids().map(g => `<button data-act="tool" data-op="now" data-g="${g}" aria-pressed="${String(x.now) === String(g)}">${g} 組${done.includes(String(g)) ? " ✓" : ""}</button>`).join("") },
        `<button data-act="tool" data-op="fb" ${x.now ? "" : "disabled"}>${x.showFb ? "投影回到這組的作答" : "收回饋並投影"}</button>`];
    },
    controls(p) {
      return `<p class="small muted">點底部的組別，投影就換成那一組的作答，其他人的平板出現回饋欄。「收回饋並投影」會顯示在投影，也發給這一組。</p>` + pdfCtl(p);
    },
    async teacherClick(p, el, api) {
      if (commonTeacherClick(p, el, api)) return;
      const op = el.dataset.op, x0 = api.PS(p.id);
      if (op === "now") { const g = String(el.dataset.g), cur = {}; (p.from || []).forEach(id => { cur[id] = grpData(api, id, g) || null; }); await api.patchState(s => { const x = api.pg(s, p.id); if (x.now && String(x.now) !== g) x.done = [...new Set([...(x.done || []), String(x.now)])]; x.now = g; x.cur = cur; x.showFb = false; }); }
      else if (op === "fb" && x0.now) { if (typeof refresh === "function") await refresh(); /* 先抓最新的回饋 */ const g = String(x0.now), list = api.people(p.id).filter(r => !r.hidden).map(r => ((r.sent || r.data) || {})[g]).filter(o => o && has(o.good)).map(o => ({ good: o.good, ask: o.ask, r: o.r })); await api.patchState(s => { const x = api.pg(s, p.id); x.fbs = x.fbs || {}; x.fbs[g] = list; x.showFb = !x.showFb; }); }
    },
    detail: sumHTML,
    summary(p, d) { return d ? Object.entries(d).map(([g, o]) => `第${g}組 優:${o.good || ""} 問:${o.ask || ""}${o.r ? " 分:" + o.r.join("/") : ""}`).join("；") : ""; },
    demo(p, { state }) { const now = state && state.pages && state.pages[p.id] && state.pages[p.id].now || 1; return { [now]: { good: "圖的標題很清楚", ask: "第三次為什麼特別低？", r: [3, 4, 3] } }; }
  });

  if (typeof window !== "undefined") window.RS = { statsOf, chartSVG, sumHTML, targets, snapOf, pageDef };
  else if (typeof globalThis !== "undefined") globalThis.RS = { statsOf, chartSVG, sumHTML, targets, snapOf, pageDef };
})();
