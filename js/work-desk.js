/* 控制台「我的班級 → 作業」：一整份 Karel 作業，一題一題開放給這一班。
   每題一列：開放／關閉、截止時間、誰過了誰還沒；點開看程式。另外可以印每個座號的作業卡（QR Code＋任務碼）、單獨換一張卡。
   資料庫函式：lesson_teacher_work、_set、_code、_keys。開放狀態跟著班級，不用先開課。 */
const WorkDesk = {
  ID: "karel-1", TITLE: "Karel 作業一", LESSON: [8105, 8106, 8107, 8108],
  S: null,   // { c：班級, data, err, busy, open：看程式的那一題, code：{ 頁面: 每個人的程式 }, pick：{ 頁面: 選了還沒存的截止時間 }, renew }
  // 入口在 Karel 課自己的控制台（「資料」分頁，第 1–8 節都有）：作業跟著課走，不在班級清單另外判斷哪一班該有（老師 2026-12-30）
  entry(session) {
    const key = session?.state?.classKey; if (!WorkDesk.karel(session?.lesson) || !key) return "";
    return `<div class="t-sec"><h3>${WorkDesk.TITLE}</h3><p>四題，一題一題開放給這一班。學生回家和上課寫的是同一份程式。</p><div class="row"><a class="btn" target="_blank" rel="noopener" href="teacher.html?w=${encodeURIComponent(key)}">開放題目、看進度、印作業卡</a></div></div>`;
  },
  karel: n => n >= 8101 && n <= 8108,
  title: page => lessonInfo(8100 + +page[2]).pages[0].title,
  // 登入過期就回登入畫面；離開這個畫面以後才回來的回應不要了
  async call(fn, more) {
    const S = WorkDesk.S, r = await rpc(fn, Object.assign({ p_token: T.token, p_class_key: S.c.class_key, p_work: WorkDesk.ID }, more));
    if (S !== WorkDesk.S) return null;
    if (r && r.error === "TEACHER_AUTH") { logout(); return null; }
    return r || { ok: false, error: "NETWORK" };
  },
  when: ms => new Date(ms).toLocaleString("zh-TW", { month: "numeric", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }),
  // <input type="datetime-local"> 用這台裝置的時間
  local(ms) { const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); },
  open(c) { WorkDesk.S = { c, data: null, err: "", busy: false, code: {}, pick: {} }; T.work = true; render(true); window.scrollTo(0, 0); return WorkDesk.load(); },
  close() { WorkDesk.S = null; T.work = false; render(true); },
  async load() {
    const S = WorkDesk.S, r = await WorkDesk.call("lesson_teacher_work"); if (!r) return;
    if (r.ok) { Clock.sync(r.now); S.data = r; S.err = ""; }
    else S.err = r.error === "NETWORK" ? "連不上網路，請再試一次。" : r.error === "NO_CLASS" ? "找不到這個班級，請回班級清單重新整理。" : "作業功能還沒有啟用。";
    render(true);
  },
  async set(page, open, until) {
    const S = WorkDesk.S; if (S.busy) return; S.busy = true; render(true);
    const was = S.data.items.find(x => x.page === page).gate, r = await WorkDesk.call("lesson_teacher_work_set", { p_page: page, p_open: open, p_until: until });
    if (!r) return;
    S.busy = false;
    if (r.ok) {
      Object.assign(S.data.items.find(x => x.page === page), { gate: r.gate, open, until: r.until }); delete S.pick[page];
      const t = `「${WorkDesk.title(page)}」`;
      toast(r.gate !== was ? t + (r.gate === "open" ? "學生可以寫了。" : "學生現在只能看。") : t + (until ? WorkDesk.when(until) + " 截止。" : "沒有截止時間。"));
    } else toast(r.error === "BAD_INPUT" ? "截止時間不對，請重新選（最晚到 200 天後）。" : "沒有成功，請再按一次。");
    render(true);
    // 「先關閉」按完就換成「重新開放」：用鍵盤的人停在同一個位置
    if (document.activeElement === document.body) { const b = document.querySelector(`[data-wd="${r.gate === "open" ? "shut" : "go"}"][data-page="${page}"]`); if (b) b.focus({ preventScroll: true }); }
  },
  // 讀畫面上選的截止時間：沒動過就用原本的。回傳 undefined 是選得不對，已經提醒過了
  picked(x) {
    const v = WorkDesk.S.pick[x.page]; if (v === undefined) return x.until && x.until > Clock.now() ? x.until : null;
    const ms = v ? new Date(v).getTime() : NaN;
    if (ms > Clock.now()) return ms;
    toast(v ? "截止時間要選現在以後。要馬上停止，請按「先關閉」。" : "日期和時間都要選。不要截止時間的話，請按「不設截止」。");
  },
  async toggleCode(page) {
    const S = WorkDesk.S; if (S.open === page) { S.open = null; return render(true); }
    S.open = page; delete S.code[page]; render(true);
    const r = await WorkDesk.call("lesson_teacher_work_code", { p_page: page }); if (!r) return;
    S.code[page] = r.ok ? r.rows : []; if (!r.ok) toast("程式沒有讀到，請再按一次。");
    render(true);
  },

  /* ---------- 畫面 ---------- */
  groups(x) {
    const by = { pass: [], fail: [], draft: [], none: [] }, got = Object.fromEntries(x.seats.map(s => [s.seat, s]));
    WorkDesk.S.data.roster.map(Number).sort((a, b) => a - b).forEach(n => { const s = got[n]; by[!s ? "none" : s.state === "none" ? "draft" : s.state].push(n); });
    return by;
  },
  row(x, i) {
    const S = WorkDesk.S, by = WorkDesk.groups(x), open = x.gate === "open", late = x.gate === "closed" && x.open, pick = S.pick[x.page], d = S.busy ? "disabled" : "";
    const chip = open ? '<span class="chip ok">學生可以寫</span>' : x.gate === "locked" ? '<span class="chip">還沒開放</span>' : `<span class="chip warn">${late ? "已截止，只能看" : "已關閉，只能看"}</span>`;
    const names = a => a.join("、") + " 號", line = (cls, t, a) => !a.length ? "" : `<p><span class="chip ${cls}">${t} ${a.length} 人</span> ${names(a)}</p>`;
    const bonus = x.seats.filter(s => Object.values(s.extra || {}).some(r => /^([1-9]\d*) \/ \1 通過/.test(r || ""))).map(s => s.seat);
    return `<section class="t-sec wd-item"><h3>第 ${i + 1} 題　${esc(WorkDesk.title(x.page))}　${chip}</h3>
      <div class="row">${open ? `<button class="btn stop" data-wd="shut" data-page="${x.page}" ${d}>先關閉</button>` : `<button class="btn primary" data-wd="go" data-page="${x.page}" ${d}>${x.gate === "locked" ? "開放給學生寫" : "重新開放"}</button>`}
        <label>截止時間 <input type="datetime-local" id="wd-until-${x.page}" data-wd-until="${x.page}" value="${pick !== undefined ? pick : x.until ? WorkDesk.local(x.until) : ""}" ${d}></label>${x.gate === "locked" ? "" : `<button class="btn primary" data-wd="until" data-page="${x.page}" ${d} ${pick === undefined ? "hidden" : ""}>儲存截止時間</button>`}${x.until || pick ? `<button class="btn ghost" data-wd="nolimit" data-page="${x.page}" ${d}>不設截止</button>` : `<span class="small muted">${x.gate === "locked" ? "可以先選好截止時間，再按開放。沒有選，就一直開放" : "沒有設定，就一直開放"}</span>`}</div>
      ${x.gate === "locked" && !x.seats.length ? "" : `<div class="wd-sum">${line("ok", "通過", by.pass)}${line("warn", "交了還沒過", by.fail)}${line("", "寫了還沒交", by.draft)}${line("", "還沒寫", by.none)}${line("ok", "挑戰題有通過", bonus)}</div>
      <button class="btn ghost" data-wd="code" data-page="${x.page}" aria-expanded="${S.open === x.page}">${S.open === x.page ? "收起程式" : "看學生的程式"}</button>${S.open === x.page ? WorkDesk.codes(x.page) : ""}`}</section>`;
  },
  codes(page) {
    const rows = WorkDesk.S.code[page]; if (!rows) return '<p class="muted" role="status">讀取中…</p>';
    if (!rows.length) return '<p class="muted">還沒有人寫。</p>';
    const NAME = { c1: "挑戰一", c2: "挑戰二", c3: "挑戰三", c4: "挑戰四" };
    return rows.map(r => {
      const s = r.sent, v = s || r.data || {}, extra = Object.entries((s && s.extra) || {}).filter(([, e]) => e && e.at);
      return `<details class="box" id="wd-${page}-${r.seat}"><summary>${r.seat} 號 · ${s ? esc(s.result || "") : "還沒交"}${extra.map(([id, e]) => ` · ${NAME[id]} ${esc(e.result || "")}`).join("")}</summary>
        <p class="small muted">${s ? "繳交時間 " + esc(WorkDesk.when(r.sent_ms)) : "這是還沒交的草稿"}</p><pre class="wd-code">${esc(v.code || "")}</pre>${extra.map(([id, e]) => `<p><b>${NAME[id]}</b> · ${esc(e.result || "")}</p><pre class="wd-code">${esc(e.code || "")}</pre>`).join("")}</details>`;
    }).join("");
  },
  view() {
    const S = WorkDesk.S, c = S.c;
    let h = `<h2>${esc(c.label)}｜${WorkDesk.TITLE}</h2><section class="t-sec"><p class="muted">一整份作業，四題。開放哪一題，這一班的學生就能寫哪一題，在家、在學校都是同一份程式。</p><div class="row"><button class="btn ghost" data-wd="back">回班級清單</button><button class="btn ghost" data-wd="reload" ${S.busy ? "disabled" : ""}>更新進度</button></div></section>`;
    if (S.err) return h + `<div class="banner bad" role="alert">${esc(S.err)}</div>`;
    if (!S.data) return h + '<p class="muted" role="status">讀取中…</p>';
    return h + S.data.items.map(WorkDesk.row).join("") + `<section class="t-sec"><h3>作業卡</h3><p>每個座號一張，上面有自己的 QR Code 和任務碼，整份作業都用同一張。請剪下來貼在聯絡簿上。上課時，學生的平板上也看得到。</p>
      <div class="row"><button class="btn primary" data-wd="print" ${S.busy ? "disabled" : ""}>列印全班作業卡</button></div>
      <div class="row"><label>卡片被別人看到了，幫 <select id="wd-renew" data-wd-renew>${S.data.roster.map(n => `<option value="${n}" ${+S.renew === +n ? "selected" : ""}>${n} 號</option>`).join("")}</select></label><button class="btn ghost" data-wd="renew" ${S.busy ? "disabled" : ""}>換一張新卡</button></div><p class="small muted">換卡以後，舊的 QR Code 和任務碼馬上不能用。程式都還在。</p></section>`;
  },

  /* ---------- 作業卡 ---------- */
  url: () => new URL("hw.html", location.href).href.split(/[?#]/)[0],
  async print(renew) {
    const S = WorkDesk.S; if (S.busy) return; S.busy = true; render(true);
    const r = await WorkDesk.call("lesson_teacher_work_keys", { p_renew: renew || null }); if (!r) return;
    S.busy = false; render(true);
    if (!r.ok) return toast("沒有成功，請再按一次。");
    const list = renew ? r.list.filter(x => x.seat === renew) : r.list, url = WorkDesk.url(), show = url.replace(/^https?:\/\//, "");
    const svg = key => { const q = qrcode(0, "M"); q.addData(url + "#k=" + encodeURIComponent(key)); q.make(); return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); };
    document.getElementById("wd-frame")?.remove();
    const frame = document.createElement("iframe"); frame.id = "wd-frame"; frame.title = "作業卡"; frame.style.cssText = "position:fixed;width:0;height:0;border:0"; document.body.appendChild(frame);
    const fonts = [...document.querySelectorAll('link[rel="stylesheet"][href^="https://"]')].map(l => l.outerHTML).join("");
    // 一張 A4 放 10 張，沿虛線剪開
    const card = x => `<div class="c">${svg(x.key)}<div><b>${esc(r.label)}　${x.seat} 號</b><span>${WorkDesk.TITLE}</span><span>掃 QR Code，或打開<br>${esc(show)}</span><span>任務碼</span><code>${esc(x.code.slice(0, 4))} ${esc(x.code.slice(4))}</code><small>這是你自己的卡，不要給別人。</small></div></div>`;
    const d = frame.contentDocument; d.open();
    d.write(`<!doctype html><html lang="zh-Hant-TW"><meta charset="utf-8"><title>${esc(r.label)} ${WorkDesk.TITLE} 作業卡</title>${fonts}<style>@page{size:A4;margin:10mm}*{box-sizing:border-box}body{margin:0;font-family:${getComputedStyle(document.body).fontFamily.replace(/"/g, "'")};color:#123d30}.s{display:grid;grid-template-columns:95mm 95mm;grid-auto-rows:55mm;break-after:page}.s:last-child{break-after:auto}.c{border:.2mm dashed #999;padding:4mm;display:flex;gap:4mm;align-items:center}.c svg{width:36mm;height:36mm;flex:none}.c div{display:grid;gap:.6mm;min-width:0}b{font-size:13pt}span{font-size:8.5pt;line-height:1.35;overflow-wrap:anywhere}code{font:700 15pt/1.2 "JetBrains Mono",monospace;letter-spacing:.06em}small{font-size:7.5pt}</style>`);
    for (let i = 0; i < list.length; i += 10) d.write(`<div class="s">${list.slice(i, i + 10).map(card).join("")}</div>`);
    d.close();
    try { await Promise.race([d.fonts.ready, new Promise(ok => setTimeout(ok, 3000))]); } catch (e) {}
    frame.contentWindow.focus(); frame.contentWindow.print();
    toast(renew ? `${renew} 號的新卡準備好了，舊的已經不能用。` : "已開啟列印視窗。");
  }
};
document.addEventListener("click", e => {
  const t = e.target.closest("[data-wd]"); if (!t || t.disabled) return;
  const act = t.dataset.wd, page = t.dataset.page;
  if (!WorkDesk.S) return;
  const x = page && WorkDesk.S.data && WorkDesk.S.data.items.find(i => i.page === page);
  if (act === "back") return WorkDesk.close();
  if (act === "reload") { WorkDesk.S.data = null; render(true); return WorkDesk.load(); }
  if (act === "go" || act === "until") { const ms = WorkDesk.picked(x); return ms === undefined ? undefined : WorkDesk.set(page, act === "go" || x.open, ms); }
  if (act === "shut") return WorkDesk.set(page, false, x.until);
  if (act === "nolimit") { if (x.gate === "locked") { delete WorkDesk.S.pick[page]; return render(true); } return WorkDesk.set(page, x.open, null); }
  if (act === "code") return WorkDesk.toggleCode(page);
  if (act === "print") return WorkDesk.print();
  if (act === "renew") {
    // 和「移除班級」一樣，再按一次才算
    if (t.dataset.confirm !== "1") { t.dataset.confirm = "1"; t.textContent = "確定換卡？舊的會失效"; setTimeout(() => { if (t.isConnected) { t.dataset.confirm = ""; t.textContent = "換一張新卡"; } }, 3000); return; }
    return WorkDesk.print(+document.getElementById("wd-renew").value);
  }
});
document.addEventListener("change", e => { if (WorkDesk.S && e.target.matches("[data-wd-renew]")) WorkDesk.S.renew = +e.target.value; });
// 選截止時間只先記著，按「儲存截止時間」才存：用鍵盤打年份時，打到一半的日期不會被當成答案。這裡不重畫，游標才不會跳走
document.addEventListener("input", e => {
  const page = WorkDesk.S && e.target.dataset && e.target.dataset.wdUntil; if (!page) return;
  WorkDesk.S.pick[page] = e.target.value;
  const b = document.querySelector(`[data-wd="until"][data-page="${page}"]`); if (b) b.hidden = false;
});
