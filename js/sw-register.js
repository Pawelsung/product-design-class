/* 啟用離線快取（sw.js），並在有新版本時提示重新整理 */
(function () {
  if (!("serviceWorker" in navigator)) return;
  const sw = navigator.serviceWorker;

  // 本機預覽不用離線快取，改了檔案重新整理就看得到；之前留下的快取一併清掉
  if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) {
    sw.getRegistrations().then(rs => rs.forEach(r => r.unregister())).catch(() => {});
    if (window.caches) caches.keys().then(ks => ks.filter(k => k.startsWith("pdc-")).forEach(k => caches.delete(k))).catch(() => {});
    return;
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
