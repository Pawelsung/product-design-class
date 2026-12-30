/* 投影的「學生畫面」：跳出目前這一頁的空白學生頁，老師可以點、可以打字示範，什麼都不會存。
   學生頁那一端在 js/student-preview.js。這裡只傳課程、頁面和開放步驟，不傳任何人的作答。

   控制台的「看他的畫面」（點座號的選單裡）用同一個視窗：顯示那位學生的頁面和已經存到平台的作答，只能看。
   資料是控制台本來就有的那一份（T.session、T.responses、T.devices），照 lesson_poll 的樣子整理，不另外連線。 */
const StudentView = {
  dlg: null, frame: null, ready: false, last: "", seat: 0, sid: null,
  WIDTH: 1280, // 照 Chromebook 的寬度排版，再整個放大到投影的大小
  // 學生頁排版用得到、又不含作答的頁面狀態；沒列在這裡的（各組分享、比分、點名、發表…）一律不傳
  KEEP: ["seg", "step", "title", "prompt", "panel", "rules", "vol"],
  button() { return `<button type="button" class="sc-stview" data-student-view>學生畫面</button>`; },
  payload(session, p) {
    const s = session.state || {}, x = pstate(s, p.id), page = {};
    this.KEEP.forEach(k => { if (x[k] !== undefined) page[k] = x[k]; });
    // 一律給「可以作答」的樣子：還沒按開始、已經收回來，老師都能示範要按哪裡
    if (answerable(p)) { page.open = true; page.openedAt = x.openedAt || 0; }
    const state = { page: s.page, pages: { [p.id]: page } };
    ["sketch", "timer", "geminiUrl", "focus"].forEach(k => { if (s[k] !== undefined) state[k] = s[k]; });
    return { lesson: session.lesson, label: session.class_label, rev: session.rev, validSeats: sessionSeatNumbers(session), state };
  },
  /* 這位學生的平板跟平台要資料時會拿到的那一份；device 是他的平板，沒登入就是 null */
  watch(session, responses, devices, seat) {
    if (!session.active) return { ok: false, error: "NO_SESSION" };
    const mineDev = devices.filter(d => d.seat === seat && d.status !== "revoked");
    const dev = mineDev.find(d => d.status === "active") || mineDev[0], g = +(session.groups || {})[seat];
    if (!dev || dev.status !== "active" || !g) return { ok: true, status: dev ? dev.status : "none", seat,
      session: { lesson: session.lesson, label: session.class_label, seats: session.seats, validSeats: sessionSeatNumbers(session) } };
    const rows = owner => responses.filter(r => r.owner === owner).map(r => ({ page: r.page, data: r.data, sent: r.sent, sent_ms: r.sent_ms, attempts: r.attempts }));
    const voices = responses.filter(r => r.page === "2-6" && !r.hidden && r.owner[0] === "p" && +session.groups[r.owner.slice(1)] === g).map(r => r.sent || r.data).filter(v => v && Object.keys(v).length);
    return { ok: true, status: "active", seat, group: g, mine: rows("p" + seat), grp: rows("g" + g), voices,
      session: { lesson: session.lesson, label: session.class_label, seats: session.seats, groups: session.groups, reps: session.reps, ai_ops: session.ai_ops, state: session.state, rev: session.rev } };
  },
  /* 視窗上方那一行：平板現在有沒有連著 */
  linkText(devices, seat, now) {
    const d = devices.find(x => x.seat === seat && x.status === "active");
    if (!d) return "平板還沒登入";
    const ms = now - d.seen_ms;
    return ms < FOCUS_OFFLINE ? "平板連線中" : `平板 ${fmtAway(ms / 1000)}沒連線，畫面可能停在之前`;
  },
  open(seat) {
    if (this.dlg || !T.session) return;
    this.seat = seat || 0; this.sid = T.sid;
    const d = this.dlg = document.createElement("dialog");
    d.className = "stview"; d.setAttribute("aria-labelledby", "stview-t");
    d.innerHTML = `<header><b id="stview-t">${this.seat ? `${this.seat} 號的畫面` : "學生畫面"}</b><span data-sv-note>${this.seat ? "" : "示範用：按的、寫的都不會存"}</span>${this.seat ? "" : `<button type="button" data-sv="reset">清空重來</button>`}<button type="button" data-sv="close">關閉</button></header><div class="stview-stage"></div>`;
    d.addEventListener("click", e => { const b = e.target.closest("[data-sv]"); if (!b) return; if (b.dataset.sv === "close") d.close(); else this.load(); });
    d.addEventListener("close", () => { d.remove(); this.dlg = this.frame = null; this.ready = false; this.last = ""; });
    document.body.appendChild(d); d.showModal();
    this.load();
  },
  load() {
    this.ready = false; this.last = "";
    const f = this.frame = document.createElement("iframe");
    f.title = "空白的學生頁"; f.allow = "microphone; camera; clipboard-write; autoplay";
    const key = this.seat && st().classKey; // 用班級連結進來的樣子：課堂結束後也會停在「等老師開課」
    f.src = "index.html?preview=1&" + (key ? "k=" + encodeURIComponent(key) : "c=" + encodeURIComponent(T.session.code));
    this.dlg.querySelector(".stview-stage").replaceChildren(f);
    this.fit();
  },
  fit() {
    if (!this.frame) return;
    const box = this.frame.parentElement, k = this.seat && box.clientWidth < 700 ? 1 : box.clientWidth / this.WIDTH; // 老師用手機看時不縮小，字才看得清楚
    Object.assign(this.frame.style, { width: box.clientWidth / k + "px", height: box.clientHeight / k + "px", transform: `scale(${k})` });
  },
  /* 投影每次更新都叫一次：老師換頁、換步驟，學生畫面跟著換 */
  sync() {
    if (!this.dlg) return;
    if (!T.session || T.sid !== this.sid) { this.dlg.close(); return; }
    if (this.seat) this.dlg.querySelector("[data-sv-note]").textContent = `只能看，不能改・${!T.session.active ? "這堂課已經結束" : T.net ? this.linkText(T.devices, this.seat, Clock.now()) : "控制台網路中斷"}`;
    if (!this.ready) return;
    if (this.seat) {
      const watch = this.watch(T.session, T.responses, T.devices, this.seat), key = JSON.stringify(watch);
      if (key === this.last) return;
      this.last = key;
      this.frame.contentWindow.postMessage({ type: "pdc-student-view", code: T.session.code, watch }, location.origin);
      return;
    }
    const session = this.payload(T.session, curP()), key = JSON.stringify(Object.assign({}, session, { rev: 0 }));
    if (key === this.last) return;
    this.last = key;
    this.frame.contentWindow.postMessage({ type: "pdc-student-view", session }, location.origin);
  }
};
if (typeof document !== "undefined") {
  document.addEventListener("click", e => { 
    const b = e.target.closest("[data-student-view]"); if (!b) return;
    const n = T.mode === "screen" ? 0 : +b.dataset.studentView; // 投影只給空白頁，不會打開某個學生的
    if (n) dismissSheet();
    StudentView.open(n);
  });
  addEventListener("resize", () => StudentView.fit());
  addEventListener("message", e => {
    if (e.origin !== location.origin || !StudentView.frame || e.source !== StudentView.frame.contentWindow) return;
    const m = e.data || {};
    // 手寫作品的圖要用老師的權限拿：由這邊拿好，只把圖片網址交過去，權限不外傳
    if (m.type === "pdc-student-view-image" && StudentView.seat) {
      const owner = m.kind === "g" ? "g" + groupsMap()[StudentView.seat] : "p" + StudentView.seat, to = e.source;
      SKAPI.image({ page: String(m.page), owner, v: m.v, size: "mid" }, { session: T.sid, token: T.token })
        .then(url => ({ url }), err => ({ error: String(err && err.message || "SERVER") }))
        .then(r => to.postMessage(Object.assign({ type: "pdc-student-view-image", id: m.id }, r), location.origin));
      return;
    }
    if (m.type !== "pdc-student-view-ready") return;
    StudentView.ready = true; StudentView.last = ""; StudentView.sync();
  });
}
