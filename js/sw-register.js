/* 啟用離線快取（sw.js），並在有新版本時提示重新整理。
   投影：自動重新整理。學生頁：登入前、等開課時自動重新整理，上課中出現提示按鈕。老師控制台：只出現提示按鈕。 */
(function () {
  if (!("serviceWorker" in navigator)) return;
  const sw = navigator.serviceWorker;

  // 本機預覽不用離線快取，改了檔案重新整理就看得到；之前留下的快取一併清掉
  if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) {
    sw.getRegistrations().then(rs => rs.forEach(r => r.unregister())).catch(() => {});
    if (window.caches) caches.keys().then(ks => ks.filter(k => k.startsWith("pdc-")).forEach(k => caches.delete(k))).catch(() => {});
    return;
  }

  // 這一頁目前的版本號（自己這支程式網址上的 ?v=）。要在載入當下讀，之後就讀不到了
  const VERSION = (/[?&]v=([^&#]+)/.exec((document.currentScript && document.currentScript.src) || "") || [])[1] || "";

  // 學生頁現在自動重新整理會不會打斷學生？只有「還沒登入、還在等」而且沒有打到一半的字才算安全。
  // 學生頁的狀態在 js/student.js 的 S；讀不到（老師控制台、其他頁）一律當成不安全，維持按鈕提示
  function studentIdle() {
    try {
      if (typeof S === "undefined" || !S || typeof S.phase !== "string") return false;
      // code＝輸入課堂代碼、loading＝連線中、waitclass＝等老師開課、seat＝選座號。等老師確認（pending）與上課中（active）不動
      if (!["code", "loading", "waitclass", "seat"].includes(S.phase)) return false;
      if (S.seatInput || S.codeInput) return false;
      if (S.local && Object.keys(S.local).length) return false; // 還沒送出的草稿
      const a = document.activeElement;
      if (a && a.isContentEditable) return false;
      for (const el of document.querySelectorAll("input, textarea")) {
        if (!/^(hidden|checkbox|radio|button|submit|reset)$/.test(el.type || "") && el.value) return false;
      }
      return true;
    } catch (err) { return false; }
  }
  // 同一個版本只自動重新整理一次：重新整理後如果還是同一版又收到通知，就改成按鈕，不會一直重來
  function autoReloadOnce() {
    try {
      if (!VERSION || sessionStorage.getItem("pdc-auto-reload") === VERSION) return false;
      // 剛上線時主機可能新舊版輪流回：一分鐘內最多自動一次，這個分頁總共最多兩次，其餘改成按鈕
      const last = Number(sessionStorage.getItem("pdc-auto-reload-at")) || 0, times = Number(sessionStorage.getItem("pdc-auto-reload-n")) || 0;
      if (Date.now() - last < 60000 || times >= 2) return false;
      sessionStorage.setItem("pdc-auto-reload", VERSION);
      sessionStorage.setItem("pdc-auto-reload-at", String(Date.now()));
      sessionStorage.setItem("pdc-auto-reload-n", String(times + 1));
      if (sessionStorage.getItem("pdc-auto-reload") !== VERSION) return false;
    } catch (err) { return false; }
    location.reload();
    return true;
  }

  sw.addEventListener("message", e => {
    if (!e.data || e.data.type !== "pdc-update") return;
    // 投影畫面沒有人會去點提示：直接重新整理換成新版（剛打開時就會收到，不會打斷上課）。
    // 一分鐘內只自動重新整理一次，避免一直重來
    if (document.body.classList.contains("screen")) {
      let last = 0; try { last = +sessionStorage.getItem("pdc-screen-reload") || 0; } catch (e) {}
      if (Date.now() - last < 60000) return;
      try { sessionStorage.setItem("pdc-screen-reload", String(Date.now())); } catch (e) {}
      location.reload();
      return;
    }
    // 學生頁還在登入前或等開課：直接換新版，學生不用自己點。上課中、老師控制台維持下面的按鈕
    if (studentIdle() && autoReloadOnce()) return;
    if (document.getElementById("sw-update")) return;
    const b = document.createElement("button");
    b.id = "sw-update"; b.type = "button"; b.className = "toast";
    b.style.cssText = "border:0;font-family:inherit;cursor:pointer";
    b.textContent = "有新版本，點這裡更新";
    b.addEventListener("click", () => location.reload());
    document.body.appendChild(b);
  });

  window.addEventListener("load", () => {
    sw.register("sw.js").then(() => sw.ready).then(reg => {
      if (!reg.active) return;
      const urls = [location.href.split(/[?#]/)[0]].concat(performance.getEntriesByType("resource").map(r => r.name));
      reg.active.postMessage({ type: "pdc-precache", urls });
    }).catch(() => {});
  });
})();
