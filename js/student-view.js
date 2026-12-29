/* 投影的「學生畫面」：跳出目前這一頁的空白學生頁，老師可以點、可以打字示範，什麼都不會存。
   學生頁那一端在 js/student-preview.js。這裡只傳課程、頁面和開放步驟，不傳任何人的作答。 */
const StudentView = {
  dlg: null, frame: null, ready: false, last: "",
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
  open() {
    if (this.dlg || !T.session) return;
    const d = this.dlg = document.createElement("dialog");
    d.className = "stview"; d.setAttribute("aria-labelledby", "stview-t");
    d.innerHTML = `<header><b id="stview-t">學生畫面</b><span>示範用：按的、寫的都不會存</span><button type="button" data-sv="reset">清空重來</button><button type="button" data-sv="close">關閉</button></header><div class="stview-stage"></div>`;
    d.addEventListener("click", e => { const b = e.target.closest("[data-sv]"); if (!b) return; if (b.dataset.sv === "close") d.close(); else this.load(); });
    d.addEventListener("close", () => { d.remove(); this.dlg = this.frame = null; this.ready = false; this.last = ""; });
    document.body.appendChild(d); d.showModal();
    this.load();
  },
  load() {
    this.ready = false; this.last = "";
    const f = this.frame = document.createElement("iframe");
    f.title = "空白的學生頁"; f.allow = "microphone; camera; clipboard-write; autoplay";
    f.src = "index.html?preview=1&c=" + encodeURIComponent(T.session.code);
    this.dlg.querySelector(".stview-stage").replaceChildren(f);
    this.fit();
  },
  fit() {
    if (!this.frame) return;
    const box = this.frame.parentElement, k = box.clientWidth / this.WIDTH;
    Object.assign(this.frame.style, { width: this.WIDTH + "px", height: box.clientHeight / k + "px", transform: `scale(${k})` });
  },
  /* 投影每次更新都叫一次：老師換頁、換步驟，學生畫面跟著換 */
  sync() {
    if (!this.dlg) return;
    if (!T.session) { this.dlg.close(); return; }
    if (!this.ready) return;
    const session = this.payload(T.session, curP()), key = JSON.stringify(Object.assign({}, session, { rev: 0 }));
    if (key === this.last) return;
    this.last = key;
    this.frame.contentWindow.postMessage({ type: "pdc-student-view", session }, location.origin);
  }
};
if (typeof document !== "undefined") {
  document.addEventListener("click", e => { if (e.target.closest("[data-student-view]")) StudentView.open(); });
  addEventListener("resize", () => StudentView.fit());
  addEventListener("message", e => {
    if (e.origin !== location.origin || !StudentView.frame || e.source !== StudentView.frame.contentWindow || e.data?.type !== "pdc-student-view-ready") return;
    StudentView.ready = true; StudentView.last = ""; StudentView.sync();
  });
}
