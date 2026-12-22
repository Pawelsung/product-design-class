/* 課後任務：學生回家用自己的連結（#k=鑰匙）或 8 碼任務碼打開，在 Karel Lab 寫、存草稿、繳交。
   Lab 和課堂用同一個 karel/index.html、同一套訊息（ready → init，draft／send → ack）；
   要存的那一包怎麼組，沿用課堂的 TOOLS.karel.receive（課後任務那一題在最外層，加分題在 extra 的 b1～b4）。
   鑰匙只放在網址 # 後面，不會送到網站的伺服器紀錄。 */
(() => {
  const app = document.getElementById("app");
  const K = TOOLS.karel;
  const H = { key: null, info: null, row: null, cur: null, frame: null, sending: false, draftTimer: null, msg: "", input: "" };
  const client = LS.get("hwClient", null) || (() => { const id = uid(); LS.set("hwClient", id); return id; })();
  const ERR = {
    NOT_FOUND: "找不到這個課後任務。請確認任務碼有沒有抄錯，或回學校看你平板上的任務碼。",
    LOCKED: "輸錯太多次，請過 15 分鐘再試。",
    NETWORK: "連不上網路，請檢查網路後再試一次。",
    BAD_INPUT: "任務碼是 8 個英文字母或數字。"
  };
  const when = ms => new Date(ms).toLocaleString("zh-TW", { month: "numeric", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false });
  // 這一題（課後任務頁）：題目資料在 karel/course.js 的 homework，加分題數也照它
  const pageOf = info => {
    const task = Number(info.lesson) - 8101, hw = typeof lessons !== "undefined" && lessons[task] && lessons[task].homework;
    return hw && info.page === "kl" + (task + 1) + "-hw" ? { id: info.page, type: "karel", homework: true, task, bonus: hw.bonus || 0, hw } : null;
  };
  const closed = () => !H.info || H.info.until == null || H.info.now >= H.info.until;

  function codeView() {
    app.innerHTML = `<div class="st-main"><div class="login-box"><h1>Karel 課後任務</h1>
      <label class="lab" for="hw-code">輸入平板上的任務碼（8 碼）</label>
      <input type="text" id="hw-code" class="hw-code" maxlength="9" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${esc(H.input)}">
      ${H.msg ? `<div class="banner bad" role="alert">${esc(H.msg)}</div>` : ""}
      <button class="btn primary block" id="hw-go">打開</button>
      <p class="muted small">用手機的話，掃平板上的 QR code 就好。</p></div></div>`;
    const input = document.getElementById("hw-code"), go = document.getElementById("hw-go");
    const ready = () => { go.disabled = input.value.replace(/\s/g, "").length !== 8; };
    input.oninput = () => { H.input = input.value; ready(); };
    input.onkeydown = e => { if (e.key === "Enter" && !go.disabled) go.click(); };
    go.onclick = () => open(null, input.value.replace(/\s/g, ""));
    ready();
    if (H.msg) input.focus();   // 輸錯了直接改
  }

  async function open(key, code) {
    app.innerHTML = `<div class="st-main"><p class="muted">打開中…</p></div>`;
    const r = await rpc("lesson_hw_open", { p_key: key, p_code: code, p_client: client });
    if (!r || !r.ok) {
      if (key) { H.msg = ERR[r && r.error] || ERR.NETWORK; history.replaceState(null, "", location.pathname); }
      else H.msg = ERR[r && r.error] || ERR.NETWORK;
      return codeView();
    }
    H.key = key || r.key;
    // 用任務碼打開的，把鑰匙放回網址，重新整理或加到主畫面都能直接回來
    if (!key) history.replaceState(null, "", location.pathname + "#k=" + encodeURIComponent(H.key));
    H.info = r;
    H.row = { data: r.data, sent: r.sent, sent_ms: r.sent_ms };
    H.cur = r.data;
    const p = pageOf(r);
    if (!p) { H.msg = "這個課後任務的題目還沒更新，請重新整理。"; return codeView(); }
    labView(p);
  }

  function labView(p) {
    document.body.classList.add("hw-lab");
    const info = H.info, first = !LS.get("hwLoaded", false);
    app.innerHTML = `<div class="st-top"><span class="who">${esc(info.label || "")}・<b>${esc(info.seat)} 號</b></span>
        <span class="tag">第 ${p.task + 1} 節課後任務</span>
        <span class="${closed() ? "tag" : "tag me"}" id="hw-until">${closed() ? "已截止" : "截止：" + esc(when(info.until))}</span>
        <span class="muted small" id="hw-status" role="status"></span></div>
      ${closed() ? `<div class="banner info">已經截止了，只能看、不能再交。</div>`
        : first ? `<div class="banner wait" id="hw-first"><b>第一次打開要下載約 10 MB</b>　建議用 Wi‑Fi，下載一次之後就會很快。</div>` : ""}
      <iframe class="hw-frame" title="Karel 程式實驗室" src="karel/index.html"></iframe>`;
    H.frame = app.querySelector("iframe");
    window.onmessage = e => receive(p, e);
  }

  const status = t => { const s = document.getElementById("hw-status"); if (s) s.textContent = t; };
  const post = m => H.frame && H.frame.contentWindow.postMessage(m, location.origin);

  async function receive(p, e) {
    if (!H.frame || e.origin !== location.origin || e.source !== H.frame.contentWindow || !e.data) return;
    const { kind } = e.data;
    if (kind === "ready") {
      LS.set("hwLoaded", true);
      document.getElementById("hw-first")?.remove();
      H.frame.contentDocument.body.style.fontFamily = getComputedStyle(document.body).fontFamily;
      const list = K.ids(p), init = { kind: "init", demo: closed(), homework: true, task: p.task, code: K.draftOf(H.cur, "base") };
      // 有加分題才給 work：每一題的草稿和已繳交的結果，Lab 靠它決定哪幾題打開
      if (list.length > 1) init.work = Object.fromEntries(list.map(id => { const s = K.sentOf(H.row.sent, id); return [id, { code: K.draftOf(H.cur, id), sent: s ? { code: s.code, result: String(s.result || "") } : null }]; }));
      post(init);
      return;
    }
    if (H.sending || closed() || !["draft", "send"].includes(kind)) return;
    const send = kind === "send", got = K.receive(p, H.row, H.cur, e.data, Date.now());
    if (!got) return;
    const ack = (ok, message) => { status(message); post({ kind: "ack", id: got.id, message, ok, sent: send }); };
    if (got.error) return ack(false, got.error);
    H.cur = got.value;
    clearTimeout(H.draftTimer);
    if (!send) {
      status("編輯中");
      // 停手 1 秒才存草稿
      H.draftTimer = setTimeout(async () => {
        const r = await rpc("lesson_hw_save", { p_key: H.key, p_value: H.cur, p_send: false, p_req: null });
        if (r && r.ok) { H.row.data = H.cur; status("草稿已存"); }
        else if (r && r.error === "CLOSED") onClosed();
        else status("草稿沒存到，網路恢復後再改一下就會存");
      }, 1000);
      return;
    }
    H.sending = true;
    post({ kind: "busy" });
    status("正在送出…");
    try {
      const value = got.value, r = await rpc("lesson_hw_save", { p_key: H.key, p_value: value, p_send: true, p_req: uid() });
      if (r && r.ok) {
        H.row = { data: value, sent: value, sent_ms: r.sent_ms };
        ack(true, "已繳交 · " + (K.ids(p).length > 1 ? (got.id === "base" ? "課後任務" : "加分" + "一二三四"[+got.id.slice(1) - 1]) + " " : "") + got.result);
      } else if (r && r.error === "CLOSED") { ack(false, "已經截止，沒有交出去"); onClosed(); }
      else ack(false, "沒有送出去，請再按一次「繳交作業」");
    } catch (err) { ack(false, "沒有送出去，請再按一次「繳交作業」"); }
    finally { H.sending = false; }
  }

  // 寫到一半截止了：重新打開，Lab 變成只能看
  function onClosed() {
    status("已經截止");
    setTimeout(() => open(H.key, null), 1500);
  }

  const key = new URLSearchParams(location.hash.slice(1)).get("k");
  if (key) open(key, null); else codeView();
})();
