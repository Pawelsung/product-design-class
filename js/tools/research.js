/* 獨立研究課程的頁面工具（中文課，不念英文）。課程內容在 js/courses/g7-research*.js。
   rslides 講解頁：p.cards = [{ h, big, sub, lines: [..], reveal: true, table: { cols, rows }, note }]，老師按「下一步」一段一段揭曉。
   rquiz   自學頁／判斷頁／投票頁（個人）：p.read = [段落]、p.items = [{ q, options, ans（第幾個，從 0 起，可省）, why }]。
           p.instant：送出後馬上看到對錯（自學頁）；否則老師按「公布」才看到。資料 { a: { 題號: 選項 }, done }。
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
  const roNote = (p, api) => p.scope === "g" && api.isOpen(p) && !api.iAmRep(p.slot) ? `<div class="banner info">這一頁由 ${api.repSeat(p.slot) || "代表"} 號填寫和送出，你的畫面會跟著更新。把想法說給他聽。</div>` : p.scope === "g" && api.isOpen(p) ? `<div class="banner rep"><b>這一頁由你填寫、送出。</b>先問組員的想法，大家同意再送出。</div>` : "";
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
    return `<svg class="rs-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(v.title || "圖表")}"><rect width="${W}" height="${H}" fill="#fff"/>
      <text x="${W / 2}" y="24" text-anchor="middle" font-size="16" font-weight="700" fill="${has(v.title) ? "#111" : "#B33"}">${esc(has(v.title) ? cut(v.title, 30) : "（還沒有標題）")}</text>${g}
      <line x1="${L}" x2="${L}" y1="${T}" y2="${T + ph}" stroke="#333"/><line x1="${L}" x2="${W - R}" y1="${T + ph}" y2="${T + ph}" stroke="#333"/>${marks}${labs}
      <text x="${L + pw / 2}" y="${H - 24}" text-anchor="middle" font-size="13" fill="${has(v.x) ? "#111" : "#B33"}">${esc(has(v.x) ? cut(v.x, 20) : "（橫軸名稱）")}</text>
      <text transform="translate(16 ${T + ph / 2}) rotate(-90)" text-anchor="middle" font-size="13" fill="${has(v.y) ? "#111" : "#B33"}">${esc(has(v.y) ? cut(v.y, 20) : "（縱軸名稱和單位）")}</text>
      <text x="${W - R}" y="${H - 6}" text-anchor="end" font-size="11" fill="#555">每個條件 ${ns} 次的平均</text></svg>`;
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

  /* ================= rslides 講解頁 ================= */
  const revs = c => c.icons ? c.icons.length : c.reveal && c.lines ? c.lines.length : 0;
  const FL = new WeakMap();
  const flat = p => { if (!FL.has(p)) { const a = []; p.cards.forEach((c, i) => { for (let r = 0; r <= revs(c); r++) a.push([i, r]); }); FL.set(p, a); } return FL.get(p); };
  const at = (p, s) => { const a = flat(p); return a[Math.max(0, Math.min(a.length - 1, s || 0))]; };

  /* 圖示（照老師簡報的白色剪影風格重畫） */
  const MAN = `<circle cx="50" cy="12" r="9.5"/><rect x="29" y="24" width="42" height="12" rx="6"/><rect x="29" y="24" width="8" height="36" rx="4"/><rect x="63" y="24" width="8" height="36" rx="4"/><rect x="39" y="24" width="22" height="40" rx="3"/><rect x="39" y="56" width="10" height="42" rx="5"/><rect x="51" y="56" width="10" height="42" rx="5"/>`;
  const WOMAN = `<circle cx="50" cy="12" r="9.5"/><path d="M42 24h16l13 44H29z" stroke-width="4" stroke-linejoin="round"/><path d="M41 27L30 56M59 27l11 29" stroke-width="7" fill="none"/><rect x="40" y="66" width="9" height="32" rx="4.5"/><rect x="51" y="66" width="9" height="32" rx="4.5"/>`;
  const WALK = `<circle cx="52" cy="12" r="9.5"/><path d="M52 30L47 58" stroke-width="17" fill="none"/><path d="M47 58L34 76L30 95M48 58L62 76L68 95" stroke-width="9" fill="none" stroke-linejoin="round"/><path d="M50 29L34 42L26 46M56 29L70 38L72 54" stroke-width="7" fill="none" stroke-linejoin="round"/>`;
  const svg = (w, body) => `<svg viewBox="0 0 ${w} 100" fill="#fff" stroke="#fff" stroke-width="0" stroke-linecap="round" aria-hidden="true">${body}</svg>`;
  const RS_ICONS = {
    one: svg(100, MAN),
    two: svg(190, `<g>${WOMAN}</g><g transform="translate(90 0)">${MAN}</g>`),
    three: svg(290, `<g>${WALK}</g><g transform="translate(95 0)">${MAN}</g><g transform="translate(290 0) scale(-1 1)">${WALK}</g>`),
    idea: svg(100, `<path d="M50 4C30 4 18 20 18 36c0 16 12 22 16 42h32c4-20 16-26 16-42C82 20 70 4 50 4z"/><rect x="36" y="81" width="28" height="5" rx="2.5"/><rect x="38" y="88" width="24" height="5" rx="2.5"/><rect x="44" y="94" width="12" height="4" rx="2"/><g fill="#111" stroke="none"><circle cx="38" cy="32" r="9"/><circle cx="50" cy="28" r="10"/><circle cx="62" cy="32" r="9"/><circle cx="42" cy="42" r="8"/><circle cx="56" cy="42" r="9"/><rect x="44" y="46" width="7" height="10" rx="3"/></g><path d="M33 33q6-5 11 0t10-1M48 22q4 5-1 9M56 34q6-3 10 2M38 43q6 3 11-1M54 46q5 2 9-3" stroke="#fff" stroke-width="1.6" fill="none"/>`),
    book: svg(130, `<path d="M6 30Q32 26 50 42V92Q32 78 6 80z"/><path d="M98 30Q72 26 54 42V92Q72 78 98 80z"/><path d="M76 62L122 12" stroke="#F0B840" stroke-width="8" stroke-linecap="butt" fill="none"/><path d="M70 69l3-10 6 6z" fill="#F0B840" stroke="#F0B840" stroke-width="1"/><path d="M112 23l6 6" stroke="#222" stroke-width="2"/>`),
    search: svg(100, `<circle cx="40" cy="40" r="29" fill="none" stroke-width="9"/><path d="M61 62L88 94" stroke-width="12" fill="none"/>`),
    scope: svg(100, `<path d="M34 6L42 4L60 52L48 56z"/><path d="M57 30C86 40 88 74 62 86" stroke-width="9" fill="none" stroke-linecap="butt"/><rect x="34" y="58" width="40" height="7" rx="2" transform="rotate(-16 54 61)"/><path d="M40 72l34-10" stroke-width="7" fill="none"/><path d="M20 98l5-13h52l5 13z"/><circle cx="50" cy="70" r="3" fill="#111" stroke="none"/>`),
    trophy: svg(100, `<path d="M28 8h44c0 32-8 46-22 50C36 54 28 40 28 8z"/><path d="M30 14C10 12 10 38 34 46M70 14c20-2 20 24-4 32" stroke-width="5" fill="none"/><rect x="45" y="56" width="10" height="20"/><rect x="36" y="74" width="28" height="9"/><path d="M26 96l6-12h36l6 12z"/>`),
    mind: svg(100, `<path d="M26 98C32 80 16 70 16 44C16 18 36 4 56 4c20 0 30 16 30 34l9 17-9 4v12c0 9-8 9-16 9l-2 18z"/><g fill="none" stroke="#7ED957" stroke-width="2.6"><ellipse cx="52" cy="40" rx="22" ry="8"/><ellipse cx="52" cy="40" rx="22" ry="8" transform="rotate(60 52 40)"/><ellipse cx="52" cy="40" rx="22" ry="8" transform="rotate(120 52 40)"/></g><circle cx="52" cy="40" r="3.2" fill="#7ED957" stroke="none"/>`)
  };
  function cardHTML(c, r) {
    let h = c.h ? `<h2 class="rsl-h">${esc(c.h)}</h2>` : "";
    if (c.big) h += `<p class="rsl-big">${esc(c.big)}</p>`;
    if (c.sub) h += `<p class="rsl-sub">${esc(c.sub)}</p>`;
    if (c.lines) h += `<ul class="rsl-ul">${c.lines.map((l, i) => `<li class="${!c.reveal || i < r ? "on" : ""}">${esc(l)}</li>`).join("")}</ul>`;
    if (c.icons) {
      const one = (o, i) => `<span class="${i < r ? "on" : ""}${i === r - 1 ? " now" : ""}">${RS_ICONS[o.svg] || esc(o.ic || "")}</span>`;
      let k = 0; const rows = (c.rows || [c.icons.length]).map(n => `<div>${c.icons.slice(k, k += n).map((o, j) => one(o, k - n + j)).join("")}</div>`).join("");
      h += `<div class="rsl-ic">${rows}</div><p class="rsl-icq">${r ? esc(c.icons[r - 1].q) : "&nbsp;"}</p>`;
    }
    if (c.table) h += `<table class="rs-tb rsl-tb"><thead><tr>${c.table.cols.map(x => `<th>${esc(x)}</th>`).join("")}</tr></thead><tbody>${c.table.rows.map(row => `<tr>${row.map(x => `<td>${esc(x)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
    return h;
  }
  registerTool("rslides", {
    steps(p, x) {
      const a = flat(p), n = Math.min(a.length - 1, x.step || 0), [ci, r] = a[n], c = p.cards[ci], more = r < revs(c);
      return { total: a.length - 1, label: more ? "揭曉下一段" : "下一張", hint: `第 ${ci + 1}／${p.cards.length} 張${c.h ? "：" + c.h : ""}。${c.note ? "提示：" + c.note : ""}` };
    },
    student(p, api) { const [ci, r] = at(p, api.ps(p).step); return `<div class="rsl rsl-s">${cardHTML(p.cards[ci], r)}</div><p class="small muted">跟著投影看，老師會換下一步。</p>`; },
    screen(p, x) { const [ci, r] = at(p, x.step); return `<div class="rsl rsl-sc">${cardHTML(p.cards[ci], r)}<div class="rsl-dots">${p.cards.map((c, i) => `<i class="${i === ci ? "on" : ""}"></i>`).join("")}</div></div>`; },
    css: `
.rsl-h { font-size: 1.25rem; margin: 0 0 8px; }
.rsl-big { font-size: 1.35rem; font-weight: 800; color: var(--green); margin: 6px 0; }
.rsl-sub { color: var(--muted); margin: 4px 0; }
.rsl-ul { margin: 6px 0; padding-left: 1.3em; display: grid; gap: 6px; }
.rsl-ul li { visibility: hidden; } .rsl-ul li.on { visibility: visible; }
.rsl-ic { display: grid; gap: 14px; margin: 8px 0; padding: 16px 10px; border-radius: 14px; background: linear-gradient(#000, #3a3a3a); }
.rsl-ic > div { display: flex; justify-content: space-around; align-items: center; }
.rsl-ic span { visibility: hidden; display: flex; padding: 5px 8px; border-radius: 10px; color: #fff; font-size: 2rem; } .rsl-ic span.on { visibility: visible; } .rsl-ic span.now { outline: 3px solid #F0B840; }
.rsl-ic svg { height: 64px; width: auto; display: block; }
.rsl-icq { font-size: 1.15rem; font-weight: 800; color: var(--green); min-height: 1.6em; margin: 6px 0; }
.rsl-sc .rsl-ic { gap: calc(1.6 * var(--u)); margin: 0; padding: calc(1.6 * var(--u)) calc(2 * var(--u)); border-radius: calc(1.4 * var(--u)); }
.rsl-sc .rsl-ic span { padding: calc(.6 * var(--u)) calc(1 * var(--u)); border-radius: calc(1 * var(--u)); outline-width: calc(.4 * var(--u)); font-size: calc(6 * var(--u)); } .rsl-sc .rsl-ic svg { height: calc(7.4 * var(--u)); }
.rsl-sc .rsl-icq { font-size: calc(3.4 * var(--u)); min-height: 1.5em; margin: 0; }
.rsl-sc { flex: 1; display: flex; flex-direction: column; justify-content: center; gap: calc(1 * var(--u)); padding: 0 calc(3 * var(--u)); min-height: 0; position: relative; }
.rsl-sc .rsl-h { font-size: calc(3.6 * var(--u)); margin: 0; }
.rsl-sc .rsl-big { font-size: calc(4.4 * var(--u)); line-height: 1.35; margin: 0; }
.rsl-sc .rsl-sub { font-size: calc(2.4 * var(--u)); }
.rsl-sc .rsl-ul { font-size: calc(2.6 * var(--u)); gap: calc(1 * var(--u)); line-height: 1.45; }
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
/* 投影 */
.rs-sc { flex: 1; min-height: 0; overflow: hidden; display: flex; flex-direction: column; gap: calc(.8 * var(--u)); font-size: calc(1.5 * var(--u)); }
.rs-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(calc(26 * var(--u)), 1fr)); gap: calc(.8 * var(--u)); align-content: start; overflow: hidden; }
.rs-grid.fill { flex: 1; min-height: 0; grid-auto-rows: minmax(0, 1fr); }
.rs-chips { display: flex; flex-wrap: wrap; gap: calc(.5 * var(--u)); align-content: flex-start; overflow: hidden; } .rs-chips span { background: var(--white); border: 2px solid var(--line); border-radius: calc(.6 * var(--u)); padding: calc(.2 * var(--u)) calc(.8 * var(--u)); font-size: calc(1.6 * var(--u)); }
.rs-card { background: var(--white); border: 2px solid var(--line); border-radius: calc(.8 * var(--u)); padding: calc(.6 * var(--u)) calc(.9 * var(--u)); overflow: hidden; } .rs-card.sent { border-color: var(--ok); }
.rs-card > h4 { margin: 0 0 calc(.3 * var(--u)); font-size: calc(1.5 * var(--u)); color: var(--green); }
.rs-card .rs-tb { font-size: calc(1.2 * var(--u)); } .rs-card .rs-tb th, .rs-card .rs-tb td { padding: calc(.2 * var(--u)) calc(.5 * var(--u)); }
.rs-bars { display: grid; gap: calc(.5 * var(--u)); } .rs-bar { display: grid; grid-template-columns: calc(30 * var(--u)) 1fr; gap: calc(1 * var(--u)); align-items: center; }
.rs-bar .tr { display: flex; height: calc(2.6 * var(--u)); border-radius: calc(.5 * var(--u)); overflow: hidden; background: var(--card); } .rs-bar .tr i { display: flex; align-items: center; justify-content: center; color: #fff; font-style: normal; font-size: calc(1.2 * var(--u)); background: #7A8C99; border-right: 1px solid #fff; white-space: nowrap; overflow: hidden; } .rs-bar .tr i.ok { background: var(--ok); }
.rs-nums { display: flex; flex-wrap: wrap; gap: calc(.6 * var(--u)); } .rs-nums span { background: var(--white); border: 2px solid var(--line); border-radius: calc(.6 * var(--u)); padding: calc(.3 * var(--u)) calc(1 * var(--u)); font-size: calc(2.2 * var(--u)); font-weight: 700; }
.rs-lights { display: flex; flex-wrap: wrap; gap: calc(1 * var(--u)); } .rs-lights span { border-radius: calc(.8 * var(--u)); padding: calc(.8 * var(--u)) calc(1.6 * var(--u)); font-size: calc(2 * var(--u)); font-weight: 700; background: var(--card); } .rs-lights span.ok { background: var(--ok-soft); color: var(--ok-ink); } .rs-lights span.no { background: var(--gold-soft); }
.rs-now { font-size: calc(3 * var(--u)); font-weight: 800; color: var(--green); }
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
      h += p.items.map((it, i) => `<div class="rs-q"><p style="margin:0 0 6px"><b>${p.items.length > 1 ? i + 1 + ". " : ""}${esc(it.q)}</b></p><div class="pillset">${it.options.map((o, k) => `<button data-act="tool" data-op="ans" data-i="${i}" data-v="${k}" aria-pressed="${a[i] === k}" class="${shown && it.ans != null ? (k === it.ans ? "right" : a[i] === k ? "wrong" : "") : ""}" ${ed && !(p.instant && sent) ? "" : "disabled"}>${shown && it.ans === k ? "✓ " : ""}${esc(o)}</button>`).join("")}</div>${shown && it.why ? `<p class="small" style="margin:6px 0 0">${esc(it.why)}</p>` : ""}</div>`).join("");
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
      const bars = p.items.map((it, i) => {
        const cnt = it.options.map((o, k) => rows.filter(r => ((r.sent || {}).a || {})[i] === k).length);
        return `<div class="rs-bar"><span>${p.items.length > 1 ? i + 1 + ". " : ""}${esc(cut(it.q, 34))}</span><div class="tr">${cnt.map((c, k) => c ? `<i class="${x.published && it.ans === k ? "ok" : ""}" style="flex:${c}">${esc(cut(it.options[k], 8))} ${c}</i>` : "").join("")}</div></div>`;
      }).join("");
      return `<div class="rs-sc"><div class="sc-hint">${p.instant ? "自學頁：各自讀、各自答，不用等別人。" : "每個人自己選。"}已送出 ${N} 人${x.published ? "・綠色是答案" : ""}</div><div class="rs-bars">${bars}</div></div>`;
    },
    progress(p, api) {
      const rows = api.people(p.id).filter(r => r.sent), N = rows.length;
      if (!N) return `<p class="small muted">還沒有人送出。</p>`;
      return `<div class="t-list">${p.items.map((it, i) => it.ans == null ? "" : `<div class="small">${i + 1}. ${esc(cut(it.q, 26))}　<b>${Math.round(100 * rows.filter(r => ((r.sent || {}).a || {})[i] === it.ans).length / N)}%</b> 答對</div>`).join("")}</div><p class="small muted">已送出 ${N} 人。答對率最低的那一題先講。</p>`;
    },
    controls(p) { return pdfCtl(p); },
    teacherClick(p, el, api) { commonTeacherClick(p, el, api); },
    summary(p, d) { const a = (d && d.a) || {}; return p.items.map((it, i) => a[i] != null ? it.options[a[i]] : "").join("｜"); },
    demo(p) { const a = {}; p.items.forEach((it, i) => { a[i] = it.ans != null && Math.random() < 0.7 ? it.ans : Math.floor(Math.random() * it.options.length); }); return { a, done: true }; }
  });

  /* ================= rform 表單頁 ================= */
  const fid = (p, key, i, j) => `rs-${p.id}-${key}${i != null ? "-" + i : ""}${j != null ? "-" + j : ""}`.replace(/[^\w-]/g, "_");
  function fieldHTML(p, f, key, v, ed) {
    const at = `data-rk="${esc(key)}" ${ed ? "" : "disabled"}`, ph = `placeholder="${esc(f.placeholder || "")}"`;
    let h = `<div class="rs-f"><label class="lab" for="${fid(p, key)}">${esc(f.label)}${f.opt ? `<span class="small muted">（可不填）</span>` : ""}</label>${f.hint ? `<span class="rs-hint">${esc(f.hint)}</span>` : ""}`;
    if (f.kind === "long") h += `<textarea id="${fid(p, key)}" rows="${f.rows || 3}" maxlength="${f.max || 300}" ${ph} ${at}>${esc(v || "")}</textarea>`;
    else if (f.kind === "num") h += `<input id="${fid(p, key)}" type="number" inputmode="decimal" step="any" ${ph} ${at} data-num="1" value="${v != null ? esc(v) : ""}" style="max-width:180px">`;
    else if (f.kind === "list") h += Array.from({ length: f.n || 3 }, (_, i) => `<input id="${fid(p, key, i)}" type="text" maxlength="${f.max || 80}" placeholder="${esc((f.placeholders || [])[i] || `${i + 1}.`)}" ${at} data-ri="${i}" value="${esc((v || [])[i] || "")}">`).join("");
    else if (f.kind === "table") h += `<table class="rs-tb"><thead><tr>${f.cols.map(c => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${Array.from({ length: f.rows || 3 }, (_, i) => `<tr>${f.cols.map((c, j) => `<td><input id="${fid(p, key, i, j)}" type="text" maxlength="80" ${at} data-ri="${i}" data-rc="${j}" value="${esc(((v || [])[i] || [])[j] || "")}" aria-label="${esc(c)} 第 ${i + 1} 列"></td>`).join("")}</tr>`).join("")}</tbody></table>`;
    else if (f.kind === "choice") h += `<div class="pillset">${f.options.map(o => `<button data-act="tool" data-op="pick" data-k="${esc(key)}" data-v="${esc(o)}" aria-pressed="${v === o}" ${ed ? "" : "disabled"}>${esc(o)}</button>`).join("")}</div>`;
    else if (f.kind === "check") h += `<div class="stack">${f.options.map(o => `<button class="btn ghost" style="text-align:left" data-act="tool" data-op="tick" data-k="${esc(key)}" data-v="${esc(o)}" aria-pressed="${(v || []).includes(o)}" ${ed ? "" : "disabled"}>${(v || []).includes(o) ? "☑" : "☐"} ${esc(o)}</button>`).join("")}</div>`;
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
  registerTool("rform", {
    answerable: true,
    student(p, api) {
      const v = api.val(p) || {}, ed = edOf(p, api), x = api.ps(p);
      let h = roNote(p, api) + (p.lead ? `<div class="soft small" style="margin-bottom:10px">${esc(p.lead)}</div>` : "") + (p.read ? `<div class="rs-read">${p.read.map(t => `<p>${esc(t)}</p>`).join("")}</div>` : "") + ctxHTML(p, api);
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
        return `<div class="rs-sc"><div class="sc-hint">${p.peer ? (x.share ? "各組看到別組的作答了，寫完送出。" : "等老師按「發下各組作答」。") : "各組送出後會出現在這裡。"}</div><div class="rs-grid fill">${api.gids().map(g => { const r = api.group(p.id, g) || {}, d = r.sent || r.data; return `<div class="rs-card ${r.sent ? "sent" : ""}"><h4>第 ${g} 組${r.sent ? "" : "（填寫中）"}</h4>${r.hidden ? "" : sumHTML(p, d)}</div>`; }).join("")}</div></div>`;
      }
      const rows = api.people(p.id).filter(r => r.sent && !r.hidden);
      if (p.screen === "numbers") {
        const k = p.fields[0].key, vs = rows.map(r => r.sent[k]).filter(v => typeof v === "number").sort((a, b) => a - b);
        return `<div class="rs-sc"><div class="sc-hint">同一個東西，全班量到的數字（由小到大）。已送出 ${vs.length} 人${vs.length ? `・最小 ${vs[0]}・最大 ${vs[vs.length - 1]}・相差 ${r1(vs[vs.length - 1] - vs[0])}` : ""}</div><div class="rs-nums">${vs.map(v => `<span>${v}</span>`).join("")}</div></div>`;
      }
      const f0 = p.peer ? null : p.fields[0];
      if (f0 && f0.kind === "list") { const all = rows.flatMap(r => (r.sent[f0.key] || []).filter(has)); return `<div class="rs-sc"><div class="sc-hint">不顯示座號。已送出 ${rows.length} 人，共 ${all.length} 條</div><div class="rs-chips">${all.slice(0, 60).map(t => `<span>${esc(cut(t, 30))}</span>`).join("")}</div></div>`; }
      return `<div class="rs-sc"><div class="sc-hint">不顯示座號。已送出 ${rows.length} 人</div><div class="rs-grid">${rows.slice(0, 18).map(r => `<div class="rs-card sent">${f0 ? fieldSum(f0, r.sent[f0.key]) : sumHTML(p, r.sent)}</div>`).join("")}</div></div>`;
    },
    controls(p, x, api) {
      let h = "";
      if (p.peer) h += `<div class="t-sec"><h3>互看</h3><div class="row"><button class="btn ${x.share ? "" : "primary"}" data-act="tool" data-op="share">${x.share ? "重新發下各組作答" : "發下各組作答"}</button></div><p class="small muted">把各組在「${esc((pageDef(p.peer.from) || {}).title || "")}」的作答發到平板，每${p.scope === "g" ? "組" : "人"}會看到後面 ${p.peer.n || 1} 組的。先按這個，再按「開始作答」。</p></div>`;
      if (p.verdict) {
        const vd = x.verdict || {};
        h += `<div class="t-sec"><h3>逐組檢核</h3>${api.gids().map(g => { const d = (api.group(p.id, g) || {}).data, v = vd[g]; return `<details class="box" id="d-rsv-${p.id}-${g}"><summary>第 ${g} 組　${v ? (v.ok ? "✓ 通過" : "再檢查") : "還沒看"}</summary><div class="stack" style="margin-top:8px">${sumHTML(p, d) || `<p class="small muted">還沒填。</p>`}<input id="rsv-${p.id}-${g}" type="text" maxlength="120" placeholder="評語（可不寫）" value="${esc((v && v.note) || "")}"><div class="row"><button class="btn go sm" data-act="tool" data-op="ok" data-g="${g}">通過</button><button class="btn gold sm" data-act="tool" data-op="no" data-g="${g}">再檢查</button></div></div></details>`; }).join("")}</div>`;
      }
      return h + pdfCtl(p);
    },
    async teacherClick(p, el, api) {
      if (commonTeacherClick(p, el, api)) return;
      const op = el.dataset.op;
      if (op === "share") { const sh = {}; api.gids().forEach(g => { sh[g] = grpData(api, p.peer.from, g) || {}; }); await api.patchState(s => { api.pg(s, p.id).share = sh; }); api.toast("已發下各組作答"); }
      else if (op === "ok" || op === "no") { const g = el.dataset.g, inp = document.getElementById(`rsv-${p.id}-${g}`), note = inp ? cut(inp.value, 120) : ""; await api.patchState(s => { const x = api.pg(s, p.id); x.verdict = x.verdict || {}; x.verdict[g] = { ok: op === "ok", note, t: Clock.now() }; }); }
    },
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
  const UI = {};
  registerTool("rdata", {
    answerable: true,
    student(p, api) {
      const v = dataOf(p, api), ed = edOf(p, api), n = v.trials.length, unit = p.unit || "公分", ui = UI[p.id] || (UI[p.id] = { c: 0 });
      let h = roNote(p, api) + (p.lead ? `<div class="soft small" style="margin-bottom:10px">${esc(p.lead)}</div>` : "");
      if (!n && !p.readonly) h += `<div class="rs-f"><label class="lab">我們要比較的條件（開始記錄後就不能改）</label>${v.conds.map((c, i) => `<input id="${fid(p, "cond", i)}" type="text" maxlength="20" data-cond="${i}" placeholder="條件 ${i + 1}，例如 ${["0 個迴紋針", "1 個迴紋針", "2 個迴紋針", "3 個迴紋針", ""][i] || ""}" value="${esc(c)}" ${ed ? "" : "disabled"}>`).join("")}<div class="row"><button class="btn ghost sm" data-act="tool" data-op="addc" ${ed && v.conds.length < 5 ? "" : "disabled"}>＋ 多一個條件</button><button class="btn ghost sm" data-act="tool" data-op="delc" ${ed && v.conds.length > 2 ? "" : "disabled"}>－ 少一個條件</button></div></div>`;
      const named = v.conds.every(has);
      if (!p.readonly) {
        h += `<div class="rs-q"><p style="margin:0 0 6px"><b>記一筆</b>　先選條件，量完馬上輸入，再丟下一次。</p><div class="pillset">${v.conds.map((c, i) => `<button data-act="tool" data-op="selc" data-v="${i}" aria-pressed="${ui.c === i}" ${ed && named ? "" : "disabled"}>${esc(c || `條件 ${i + 1}`)}（${v.trials.filter(t => t.c === i).length}／${p.per || 5}）</button>`).join("")}</div>
          <div class="row" style="margin-top:8px"><input id="${fid(p, "val")}" type="number" inputmode="decimal" step="any" min="0" placeholder="距離" style="max-width:130px" ${ed && named ? "" : "disabled"}> ${esc(unit)}<input id="${fid(p, "note")}" type="text" maxlength="60" placeholder="備註：有怪事寫這裡（撞到牆、手滑…）" style="flex:1;min-width:160px" ${ed && named ? "" : "disabled"}><button class="btn go" data-act="tool" data-op="add" ${ed && named ? "" : "disabled"}>記下這一筆</button></div>
          <p class="small muted" style="margin:6px 0 0">記下去的數字不能刪、不能改。寫錯或有狀況，在下面那一筆加註。</p></div>`;
      }
      h += v.conds.map((c, i) => { const ts = v.trials.map((t, k) => [t, k]).filter(([t]) => t.c === i); return `<div class="rs-q"><b>${esc(c || `條件 ${i + 1}`)}</b>　${ts.length} 次<div class="stack" style="margin-top:6px">${ts.map(([t, k], q) => `<div class="row"><span class="${t.x ? "rs-x" : ""}" style="min-width:150px">第 ${q + 1} 次　<b>${r1(t.v)}</b> ${esc(unit)}</span><span class="small" style="flex:1">${t.n ? esc(t.n) : ""}${t.x ? `　<b>不採用：</b>${esc(t.x)}` : ""}</span>${ed ? `<input id="${fid(p, "rn", k)}" type="text" maxlength="60" placeholder="${p.exclude ? "加註，或寫不採用的理由" : "加註"}" style="max-width:220px"><button class="btn ghost sm" data-act="tool" data-op="note" data-i="${k}">加註</button>${p.exclude ? `<button class="btn ghost sm" data-act="tool" data-op="${t.x ? "inc" : "exc"}" data-i="${k}">${t.x ? "改回採用" : "不採用"}</button>` : ""}` : ""}</div>`).join("") || `<span class="small muted">還沒有資料</span>`}</div></div>`; }).join("");
      if (p.stats && n) {
        const ex = v.trials.some(t => t.x), st = statsOf(v, ex), s0 = st.find(s => s.n);
        if (p.calc && s0 && !(v.calc && v.calc.ok)) h += `<div class="rs-q"><b>先自己算：</b>「${esc(s0.name)}」的平均是多少？（把這個條件每一次的數字加起來，除以次數，四捨五入到整數）<div class="row" style="margin-top:6px"><input id="${fid(p, "calc")}" type="number" inputmode="decimal" step="any" style="max-width:130px" ${ed ? "" : "disabled"}> ${esc(unit)}<button class="btn primary" data-act="tool" data-op="calc" ${ed ? "" : "disabled"}>對答案</button></div>${v.calc && !v.calc.ok ? `<p class="small" style="color:var(--red-ink)">你們算的是 ${esc(v.calc.v)}，不太對。檢查有沒有漏加、有沒有除以次數，再算一次。</p>` : ""}</div>`;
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
      return `<div class="rs-sc"><div class="sc-hint">${p.readonly ? "各組整理中。" : `每個條件 ${per} 次。先寫再丟下一次；數字記下去就不能刪。`}</div><div class="rs-grid">${cards}</div></div>`;
    },
    progress(p, api) { const per = p.per || 5; return `<div class="t-list">${api.gids().map(g => { const d = grpData(api, p.id, g) || {}, st = statsOf(d); return `<div class="small">第 ${g} 組　${st.map(s => `${esc(cut(s.name, 6))} ${s.all}/${per}`).join("・") || "還沒開始"}${(d.trials || []).some(t => t.n) ? "　📝 有備註" : ""}</div>`; }).join("")}</div>`; },
    controls(p) { return pdfCtl(p); },
    teacherClick(p, el, api) { commonTeacherClick(p, el, api); },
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
      h += `<div class="rs-f"><label class="lab">1. 我們要畫哪一種圖？</label><div class="pillset">${[["bar", "長條圖"], ["line", "折線圖"]].map(([k, l]) => `<button data-act="tool" data-op="type" data-v="${k}" aria-pressed="${v.type === k}" ${ed ? "" : "disabled"}>${l}</button>`).join("")}</div></div>`;
      h += fieldHTML(p, { kind: "text", label: "為什麼選這一種？", max: 80 }, "why", v.why, ed);
      h += fieldHTML(p, { kind: "text", label: "2. 標題", placeholder: "例如：迴紋針數量對紙飛機飛行距離的影響", max: 40 }, "title", v.title, ed);
      h += `<div class="row">${fieldHTML(p, { kind: "text", label: "橫軸名稱", placeholder: "例如：迴紋針數量（個）", max: 24 }, "x", v.x, ed)}${fieldHTML(p, { kind: "text", label: "縱軸名稱和單位", placeholder: "例如：平均飛行距離（公分）", max: 24 }, "y", v.y, ed)}</div>`;
      h += `<div id="rs-chart-${p.id}">${v.type ? chartSVG(snap, v) : `<div class="soft small">先選圖的種類。</div>`}</div><p class="small muted">改了標題或軸名稱，按「更新圖」就會看到。</p><div class="row"><button class="btn sm" data-act="tool" data-op="redraw">更新圖</button></div>`;
      h += `<div class="rs-f" style="margin-top:10px"><label class="lab">3. 對照自己的圖，做到的打勾</label><div class="stack">${CHECKS.map((c, i) => `<button class="btn ghost" style="text-align:left" data-act="tool" data-op="chk" data-v="${i}" aria-pressed="${!!v.checks[i]}" ${ed ? "" : "disabled"}>${v.checks[i] ? "☑" : "☐"} ${esc(c)}</button>`).join("")}</div></div>`;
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
      return `<div class="rs-sc"><div class="sc-hint">各組的圖。縱軸都從 0 開始，才能互相比。</div><div class="rs-grid">${api.gids().map(g => { const r = api.group(p.id, g) || {}, d = r.sent || r.data || {}; return `<div class="rs-card ${r.sent ? "sent" : ""}"><h4>第 ${g} 組${r.sent ? "" : "（製作中）"}</h4>${d.type && d.snap ? chartSVG(d.snap, d) : ""}</div>`; }).join("")}</div></div>`;
    },
    controls(p) { return pdfCtl(p); },
    teacherClick(p, el, api) { commonTeacherClick(p, el, api); },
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
      if (p.rubric) h += p.rubric.map((r, i) => `<div class="rs-f"><label class="lab">${esc(r)}</label><div class="pillset">${[1, 2, 3, 4].map(n => `<button data-act="tool" data-op="rub" data-i="${i}" data-v="${n}" aria-pressed="${(o.r || [])[i] === n}" ${ed ? "" : "disabled"}>${n}</button>`).join("")}<span class="small muted">1 還沒做到　4 做得很清楚</span></div></div>`).join("");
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
      if (x.showFb && fb) return `<div class="rs-sc"><p class="rs-now">給第 ${esc(now)} 組的回饋</p><div class="rs-grid">${fb.slice(0, 16).map(o => `<div class="rs-card sent">👍 ${esc(o.good || "")}<br>❓ ${esc(o.ask || "")}</div>`).join("")}</div></div>`;
      const cur = x.cur || {};
      return `<div class="rs-sc"><p class="rs-now">第 ${esc(now)} 組報告${p.limit ? `　<span style="font-size:.6em;color:var(--muted)">${esc(p.limit)}</span>` : ""}</p><div class="rs-grid fill">${(p.from || []).map(id => { const pd = pageDef(id), s = sumHTML(pd, cur[id]); return s ? `<div class="rs-card"${(p.from || []).length === 1 ? ` style="columns:2"` : ""}><h4>${esc(pd.title)}</h4>${s}</div>` : ""; }).join("")}</div></div>`;
    },
    progress(p, api) { const now = api.PS(p.id).now; if (!now) return `<p class="small muted">還沒有組上台。</p>`; const n = api.people(p.id).filter(r => has((((r.sent || r.data) || {})[now] || {}).good)).length; return `<p class="small">第 ${esc(now)} 組：已收到 ${n} 則回饋。</p>`; },
    controls(p, x, api) {
      const done = x.done || [];
      return `<div class="t-sec"><h3>輪到哪一組</h3><div class="row">${api.gids().map(g => `<button class="btn sm ${String(x.now) === String(g) ? "primary" : done.includes(String(g)) ? "ghost" : ""}" data-act="tool" data-op="now" data-g="${g}">第 ${g} 組${done.includes(String(g)) ? " ✓" : ""}</button>`).join("")}</div>
        <div class="row"><button class="btn sm gold" data-act="tool" data-op="fb" ${x.now ? "" : "disabled"}>${x.showFb ? "投影回到這組的作答" : "收回饋：顯示在投影並發給這一組"}</button></div>
        <p class="small muted">點組別，投影就換成那一組的作答，其他人的平板出現回饋欄。要計時可以用下方的「倒數計時」。</p></div>` + pdfCtl(p);
    },
    async teacherClick(p, el, api) {
      if (commonTeacherClick(p, el, api)) return;
      const op = el.dataset.op, x0 = api.PS(p.id);
      if (op === "now") { const g = String(el.dataset.g), cur = {}; (p.from || []).forEach(id => { cur[id] = grpData(api, id, g) || null; }); await api.patchState(s => { const x = api.pg(s, p.id); if (x.now && String(x.now) !== g) x.done = [...new Set([...(x.done || []), String(x.now)])]; x.now = g; x.cur = cur; x.showFb = false; }); }
      else if (op === "fb" && x0.now) { if (typeof refresh === "function") await refresh(); /* 先抓最新的回饋 */ const g = String(x0.now), list = api.people(p.id).filter(r => !r.hidden).map(r => ((r.sent || r.data) || {})[g]).filter(o => o && has(o.good)).map(o => ({ good: o.good, ask: o.ask, r: o.r })); await api.patchState(s => { const x = api.pg(s, p.id); x.fbs = x.fbs || {}; x.fbs[g] = list; x.showFb = !x.showFb; }); }
    },
    summary(p, d) { return d ? Object.entries(d).map(([g, o]) => `第${g}組 優:${o.good || ""} 問:${o.ask || ""}${o.r ? " 分:" + o.r.join("/") : ""}`).join("；") : ""; },
    demo(p, { state }) { const now = state && state.pages && state.pages[p.id] && state.pages[p.id].now || 1; return { [now]: { good: "圖的標題很清楚", ask: "第三次為什麼特別低？", r: [3, 4, 3] } }; }
  });

  if (typeof window !== "undefined") window.RS = { statsOf, chartSVG, sumHTML, targets, snapOf, pageDef };
  else if (typeof globalThis !== "undefined") globalThis.RS = { statsOf, chartSVG, sumHTML, targets, snapOf, pageDef };
})();
