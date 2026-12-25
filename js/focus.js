/* 離開提醒：學生離開課堂網頁時，老師手機和投影看得到是誰、離開多久；下課後可以看紀錄。
   規劃書：docs/focus-alert-plan.md；資料庫：db/focus_alert.sql（lesson_focus、lesson_teacher_focus）

   老師的設定存在課堂狀態 state.focus：
     off：true＝整堂課關閉
     show：投影顯示 "off" 不顯示／"count" 只顯示人數（預設）／"seat" 顯示座號
     free：{ 頁面編號: true }＝這一頁可以離開（例如查資料），照樣記錄，但不提醒

   離開的方式（kind）：hidden 切到別的畫面、blur 點了別的視窗（例如 Gemini 側邊欄）、
     gemini 從課程的「開啟 Gemini」按鈕離開、link 從課程裡的其他連結離開（例如 YouTube）。
   gemini、可以離開的頁面不提醒；link 超過 3 分鐘才算離開；離開不到 5 秒不算。 */
const FOCUS_GRACE = 5000;     // 離開不到 5 秒不算
const FOCUS_OFFLINE = 45000;  // 平板超過 45 秒沒連線，又沒有離開紀錄：當作斷線
const FOCUS_KIND = { hidden: "切到別的畫面", blur: "點了別的視窗", gemini: "用 Gemini", link: "開課程連結" };
const FOCUS_SHOW = [["off", "不顯示"], ["count", "只顯示人數"], ["seat", "顯示座號"]];

function focusConf(state) {
  const f = (state && state.focus) || {};
  return { off: !!f.off, show: ["off", "count", "seat"].includes(f.show) ? f.show : "count", free: f.free || {} };
}
const focusFree = (state, page) => !!focusConf(state).free[page];
const FOCUS_LINK_MAX = 180000; // 開課程連結（例如 YouTube）超過 3 分鐘就當作離開
// 離開 ms 毫秒算不算「離開」：可以離開的頁、用 Gemini 不算；開課程連結超過 3 分鐘算
function focusCounts(a, ms) {
  if (a.free) return false;
  if (a.kind === "hidden" || a.kind === "blur") return true;
  return a.kind === "link" && ms >= FOCUS_LINK_MAX;
}
// 老師要注意的：算離開，而且已經超過 5 秒
const focusBad = (a, now) => now - a.since_ms >= FOCUS_GRACE && focusCounts(a, now - a.since_ms);
const focusAllowed = (a, ms) => !focusCounts(a, ms);
function fmtAway(sec) {
  sec = Math.max(0, Math.round(sec));
  if (sec < 60) return sec + " 秒";
  const m = Math.floor(sec / 60), s = sec % 60;
  return m + " 分" + (s ? " " + s + " 秒" : "");
}

/* 頁面要關掉時也送得出去的請求（keepalive，只在 pagehide 用，盡力而為）；示範模式走假資料庫 */
function rpcKeep(fn, args) {
  if (window.DEMO) return rpc(fn, args);
  try {
    return fetch(`${SB_URL}/rest/v1/rpc/${fn}`, {
      method: "POST", keepalive: true,
      headers: { apikey: SB_KEY, "Content-Type": "application/json" },
      body: JSON.stringify(args || {})
    }).then(r => r.json()).catch(() => null);
  } catch (e) { return Promise.resolve(null); }
}

/* ---------- 學生端 ---------- */
const FocusStudent = {
  api: null, away: null, via: null, viaAt: 0, quiet: 0, synced: null,
  // 回報排隊：一次只送一個，送完再比對「現在的狀態」和「伺服器確認過的狀態」，不一樣就再送；失敗就稍後重試
  done: null, busy: false, fails: 0, retryT: null,
  /* api：ok() 已登入上課中、state() 課堂狀態、page() 現在這一頁、code() 課堂代碼、device() 平板代號 */
  init(api) {
    this.api = api;
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.leave("hidden");
      else { this.back(); setTimeout(() => this.back(), 600); }
    });
    // 關掉分頁：一般的請求可能來不及送，另外用 keepalive 補送一次
    window.addEventListener("pagehide", () => { this.leave("hidden"); if (this.away) rpcKeep("lesson_focus", this.args()); });
    // 等一下再判斷：切分頁時也會先收到 blur，這時頁面已經看不見，交給上面處理
    window.addEventListener("blur", () => setTimeout(() => this.onBlur(), 300));
    window.addEventListener("focus", () => this.back());
    // 從課程裡的連結離開：Gemini 不算離開；其他連結（例如 YouTube）3 分鐘內不算
    document.addEventListener("click", e => {
      const a = e.target.closest && e.target.closest('a[target="_blank"]');
      if (!a) return;
      this.via = /^https:\/\/(gemini|classroom)\.google\.com\//.test(a.href) ? "gemini" : "link";
      this.viaAt = Date.now();
    }, true);
    // 我們自己跳出的確認視窗、麥克風權限詢問，也會讓頁面暫時失去焦點，不算離開
    ["confirm", "alert", "prompt"].forEach(k => {
      const f = window[k]; if (typeof f !== "function") return;
      window[k] = (...args) => { this.quiet = Infinity; try { return f.apply(window, args); } finally { this.quiet = Date.now() + 800; } };
    });
    const md = navigator.mediaDevices;
    if (md && md.getUserMedia) {
      const g = md.getUserMedia.bind(md);
      md.getUserMedia = (...args) => { this.quiet = Infinity; return g(...args).finally(() => { this.quiet = Date.now() + 800; }); };
    }
  },
  on() { const a = this.api; return !!(a && a.ok() && !focusConf(a.state()).off); },
  key() { return this.away ? "away@" + this.away.at : "back"; },
  args() {
    const a = this.api, w = this.away;
    return { p_code: a.code(), p_device: a.device(), p_away: !!w, p_kind: w ? w.kind : null, p_page: w ? w.page : null, p_free: !!(w && w.free) };
  },
  push() {
    if (this.busy || !this.api) return;
    const key = this.key();
    if (key === this.done) return;
    this.busy = true; clearTimeout(this.retryT);
    rpc("lesson_focus", this.args()).then(r => {
      this.busy = false;
      // 只有網路斷線才重試；課堂結束、平板被登出、伺服器錯誤（例如資料庫還沒更新）再送也沒用，當作完成
      if (!r || r.ok || r.error !== "NETWORK") { this.done = key; this.fails = 0; this.push(); }
      else this.retryT = setTimeout(() => this.push(), retryDelay(++this.fails));
    });
  },
  onBlur() {
    if (document.hidden || document.hasFocus()) return;
    const el = document.activeElement;
    if (el && el.tagName === "IFRAME") return; // 點了頁面裡嵌入的影片
    if (Date.now() < this.quiet) return;
    this.leave("blur");
  },
  leave(kind) {
    if (this.away || !this.on()) return;
    if (this.via && Date.now() - this.viaAt < 4000) kind = this.via;
    this.via = null;
    const a = this.api, page = a.page(), free = focusFree(a.state(), page);
    this.away = { kind, page, free, at: Date.now() };
    this.push();
  },
  back() {
    const w = this.away;
    if (!w || document.hidden || !document.hasFocus()) return;
    this.away = null;
    this.push();
    const ms = Date.now() - w.at;
    const free = w.free || focusFree(this.api.state(), w.page); // 離開期間老師打開「這頁可以離開」也不跳提示
    if (ms >= FOCUS_GRACE && focusCounts({ kind: w.kind, free }, ms)) this.notice(ms / 1000);
  },
  /* 每次輪詢成功後呼叫：核對伺服器上的狀態（回報失敗、亂序都會在這裡補回來）。
     剛打開網頁（例如關掉分頁又回來、重新登入）時，順便結束上一次留下的離開紀錄 */
  sync() {
    if (!this.on()) { this.synced = null; this.done = null; return; }
    const key = this.api.code() + "|" + this.api.device();
    if (this.synced !== key) {
      this.synced = key; this.done = null;
      if (document.hidden) this.leave("hidden");
      else if (!document.hasFocus()) this.leave("blur");
    }
    this.push();
  },
  /* 學生畫面上方的一行說明 */
  note() {
    if (!this.on()) return "";
    const a = this.api;
    return focusFree(a.state(), a.page())
      ? `<div class="focus-note free">這一頁老師允許離開去查資料</div>`
      : `<div class="focus-note">專注模式：離開這個頁面，老師會看到</div>`;
  },
  /* 回來時的提示：要按「我知道了」才能繼續 */
  notice(sec) {
    document.querySelectorAll(".focus-back").forEach(n => n.remove());
    const d = document.createElement("div");
    d.className = "focus-back"; d.setAttribute("role", "alertdialog"); d.setAttribute("aria-modal", "true"); d.setAttribute("aria-labelledby", "focus-back-t");
    d.innerHTML = `<div class="focus-back-box"><b id="focus-back-t">你剛剛離開課堂頁面 ${esc(fmtAway(sec))}</b><p>老師那邊看得到你離開了多久。上課時請留在這個頁面。</p><button class="btn primary block" type="button">我知道了</button></div>`;
    const btn = d.querySelector("button");
    btn.addEventListener("click", () => d.remove());
    document.body.appendChild(d);
    btn.focus();
  }
};

/* ---------- 老師端（控制台、投影） ---------- */
const FocusTeacher = {
  buzzed: new Set(),
  /* 老師輪詢時一起抓；讀不到（例如資料庫還沒更新）就當作沒人離開 */
  apply(r) {
    T.away = r && r.ok && Array.isArray(r.away) ? r.away : [];
    this.buzz();
  },
  /* 多久抓一次：控制台約 3 秒（紅框、標頭、震動最多慢這麼久），投影只要頁尾人數，約 5 秒。
     老師端主要輪詢每次都會叫 poll()，時間還沒到或上一趟還沒回來就不發；
     換了一堂課就重新算；回來得比較晚的舊回應（序號不是最新）不能蓋掉新的。 */
  pollAt: 0, pollBusy: false, pollSeq: 0, pollFor: null,
  every() { return T.mode === "screen" ? 5000 : 3000; },
  poll(token, sid) {
    const now = Date.now(), who = token + "/" + sid;
    if (this.pollFor !== who) { this.pollFor = who; this.pollAt = 0; this.pollBusy = false; }
    // 上一趟超過 15 秒沒回來（連線逾時是 12 秒）就當它不會回來了
    if (this.pollBusy && now - this.pollAt < 15000) return false;
    if (now - this.pollAt < this.every()) return false;
    const seq = ++this.pollSeq;
    this.pollBusy = true; this.pollAt = now;
    const done = f => {
      if (seq !== this.pollSeq) return;
      this.pollBusy = false;
      if (this.pollFor !== who || !canPoll(token, sid) || !T.session) return;
      this.apply(f); render();
    };
    Promise.resolve(rpc("lesson_teacher_focus", { p_token: token, p_id: sid })).then(done, () => done(null));
    return true;
  },
  /* 老師離開後才打開「這頁可以離開」，也一起算允許 */
  /* 按了「結束這堂課」：學生關機後留下的離開紀錄不再顯示（資料分頁的離開紀錄照樣保留） */
  ended() { return !!(T.session && T.session.active === false); },
  list() { if (this.ended()) return []; const c = focusConf(st()); return (T.away || []).map(a => Object.assign({}, a, { free: a.free || !!c.free[a.page] })); },
  bad() { return focusConf(st()).off ? [] : this.list().filter(a => focusBad(a, Clock.now())); },
  /* 新出現的離開：Android 手機震動一下（iPhone 的瀏覽器不支援震動） */
  buzz() {
    if (T.mode !== "console") return;
    const keys = new Set(this.bad().map(a => a.seat + "@" + a.since_ms));
    const fresh = [...keys].some(k => !this.buzzed.has(k));
    this.buzzed = keys;
    if (fresh && navigator.vibrate) try { navigator.vibrate([200, 100, 200]); } catch (e) {}
  },
  offline() {
    if (this.ended()) return [];
    const now = Clock.now(), seats = sessionSeatNumbers(T.session), away = new Set((T.away || []).map(a => a.seat));
    return [...new Set(T.devices.filter(d => d.status === "active" && seats.includes(d.seat) && !away.has(d.seat) && d.seen_ms && now - d.seen_ms > FOCUS_OFFLINE).map(d => d.seat))].sort((a, b) => a - b);
  },
  /* 控制台標頭（往下捲也一直看得到）：紅色小標「離開 2 人」 */
  badge() {
    if (!T.session) return "";
    const n = new Set(this.bad().map(a => a.seat)).size;
    return n ? `<span class="t-away" role="status">離開 ${n} 人</span>` : "";
  },
  /* 控制台最上面：紅色＝離開中；灰色＝允許的離開、斷線。秒數由 renderLive 每半秒更新 */
  alert() {
    if (!T.session || focusConf(st()).off) return "";
    const now = Clock.now(), list = this.list().sort((a, b) => a.seat - b.seat);
    const bad = list.filter(a => focusBad(a, now)), ok = list.filter(a => focusAllowed(a, now - a.since_ms) && now - a.since_ms >= FOCUS_GRACE);
    const off = this.offline();
    if (!bad.length && !ok.length && !off.length) return "";
    const who = a => `<b>${esc(a.seat)} 號</b>（<span data-away="${esc(a.since_ms)}"></span>）`;
    let h = "";
    if (bad.length) h += `<div class="t-alert focus-alert" role="status"><b>離開課堂頁面：${new Set(bad.map(a => a.seat)).size} 人</b><span>${bad.map(who).join("、")}</span><span class="small">${[...new Set(bad.map(a => FOCUS_KIND[a.kind]))].join("、")}。學生回來時會看到自己離開了多久。</span></div>`;
    const soft = [];
    if (ok.length) soft.push(`允許的離開：${ok.map(a => `${esc(a.seat)} 號${a.kind === "gemini" ? "用 Gemini" : a.kind === "link" ? "開課程連結" : "查資料"}（<span data-away="${esc(a.since_ms)}"></span>）`).join("、")}`);
    if (off.length) soft.push(off.length > 8 ? `斷線：${off.slice(0, 6).map(s => s + " 號").join("、")}等 ${off.length} 台` : `斷線：${off.map(s => s + " 號").join("、")}`);
    if (soft.length) h += `<div class="focus-soft small">${soft.join("<br>")}</div>`;
    return h;
  },
  /* 「上課」分頁裡的設定 */
  settings(p) {
    const c = focusConf(st());
    if (c.off) return `<div class="t-sec"><h3>離開提醒</h3><p class="small muted">這堂課的離開提醒已關閉，學生離開頁面不會記錄。</p><button class="btn" data-act="focusoff" data-v="0">打開離開提醒</button></div>`;
    const free = !!c.free[p.id];
    return `<div class="t-sec"><h3>離開提醒</h3>
      <label class="row small focus-free"><input type="checkbox" data-act="focusfree" ${free ? "checked" : ""}> 這一頁可以離開（例如讓學生查資料）</label>
      <p class="small muted">${free ? "這一頁學生離開不會提醒，但照樣記錄。" : "學生離開超過 5 秒，最上面會出現紅色提示。按課程裡的「開啟 Gemini」或影片連結離開不算。"}</p>
      <div class="small">投影上顯示誰離開</div>
      <div class="pillset" role="group" aria-label="投影上顯示誰離開">${FOCUS_SHOW.map(([k, l]) => `<button data-act="focusshow" data-v="${k}" aria-pressed="${c.show === k}">${l}</button>`).join("")}</div>
      <details id="d-focusoff"><summary class="small">整堂課關閉離開提醒</summary><div class="stack" style="margin-top:6px"><p class="small muted">關閉後學生畫面不再顯示專注模式，離開也不會記錄。</p><button class="btn ghost" data-act="focusoff" data-v="1">關閉這堂課的離開提醒</button></div></details></div>`;
  },
  /* 投影：放在最下面一列的中間，不擋上課內容 */
  screen() {
    if (!T.session) return "";
    const c = focusConf(st());
    if (c.off || c.show === "off") return "";
    const seats = [...new Set(this.bad().map(a => a.seat))].sort((a, b) => a - b);
    if (!seats.length) return "";
    return `<span class="sc-away">${c.show === "seat" ? `離開課堂頁面：${seats.join("、")} 號` : `${seats.length} 人離開課堂頁面`}</span>`;
  },
  /* 「資料」分頁：下課後的離開紀錄 */
  async loadLog() {
    T.focusLogBusy = true; render(true);
    const r = await rpc("lesson_teacher_focus", { p_token: T.token, p_id: T.sid, p_log: true });
    T.focusLogBusy = false;
    if (r && r.ok) { T.focusLog = r.log || []; T.focusLogAt = Clock.now(); T.focusLogEnd = r.class_end_ms || null; T.focusLogSid = T.sid; }
    else toast("讀不到離開紀錄，請再按一次");
    render(true);
  },
  rows() {
    // 還沒回來的：算到這堂課最後還有平板連線的時間（下課後再讀也不會一直加），最多算到讀取的時間
    const end = Math.min(T.focusLogAt || Clock.now(), T.focusLogEnd || Infinity);
    return (T.focusLog || []).map(f => ({ ...f, open: !f.end_ms, secs: Math.max(0, Math.round(((f.end_ms || end) - f.since_ms) / 1000)) }));
  },
  record() {
    const has = T.focusLog && T.focusLogSid === T.sid;
    if (!has) return `<button class="btn" data-act="focuslog" ${T.focusLogBusy ? "disabled" : ""}>${T.focusLogBusy ? "讀取中…" : "讀取離開紀錄"}</button><p class="small muted">每個學生離開幾次、共多久、在哪一頁。離開不到 5 秒的不算。</p>`;
    const rows = this.rows(), by = {};
    rows.forEach(f => {
      const x = by[f.seat] = by[f.seat] || { seat: f.seat, n: 0, secs: 0, okN: 0, okSecs: 0, open: false, items: [] };
      if (focusAllowed(f, f.secs * 1000)) { x.okN++; x.okSecs += f.secs; } else { x.n++; x.secs += f.secs; if (f.open) x.open = true; }
      x.items.push(f);
    });
    const list = Object.values(by).sort((a, b) => b.secs - a.secs || a.seat - b.seat);
    const item = f => `<li>${fmtClock(f.since_ms)}　${esc(f.page)}　${esc(FOCUS_KIND[f.kind] || f.kind)}${f.free ? "（可以離開的頁）" : ""}　${f.open ? "還沒回來" : fmtAway(f.secs)}</li>`;
    const body = list.length ? `<div class="t-list">${list.map(x => `<div class="it focus-rec"><details id="d-frec-${x.seat}"><summary><b>${x.seat} 號</b>　${x.n ? `離開 ${x.n} 次・共 ${fmtAway(x.secs)}${x.open ? `・<span class="chip bad">還沒回來</span>` : ""}` : `<span class="muted">沒有離開</span>`}${x.okN ? `<span class="small muted">　允許的離開 ${x.okN} 次・${fmtAway(x.okSecs)}</span>` : ""}</summary><ul class="small">${x.items.map(item).join("")}</ul></details></div>`).join("")}</div>`
      : `<p class="small muted">這堂課沒有人離開課堂頁面超過 5 秒。</p>`;
    return `${body}<p class="small muted">讀取時間 ${fmtClock(T.focusLogAt)}。點座號看每一次的時間和頁面。</p>
      <div class="row"><button class="btn ghost" data-act="focuslog">重新讀取</button><button class="btn" data-act="focuscsv" ${rows.length ? "" : "disabled"}>下載離開紀錄（CSV）</button></div>`;
  },
  csv() {
    const out = [["座號", "開始時間", "回來時間", "離開秒數", "頁", "離開方式", "是否允許"]];
    this.rows().sort((a, b) => a.seat - b.seat || a.since_ms - b.since_ms).forEach(f => out.push([
      f.seat + " 號", new Date(f.since_ms).toLocaleString("zh-TW"), f.open ? "還沒回來" : new Date(f.end_ms).toLocaleString("zh-TW"),
      f.secs, f.page, FOCUS_KIND[f.kind] || f.kind, focusAllowed(f, f.secs * 1000) ? (f.free ? "可以離開的頁" : "課程連結") : "否"]));
    const csv = "﻿" + out.map(r => r.map(csvEscape).join(",")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `${lessonName(T.session.lesson).replace(/\s/g, "")}_${T.session.code}_離開紀錄.csv`;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
};
